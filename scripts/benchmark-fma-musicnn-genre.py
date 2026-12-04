#!/usr/bin/env python3
"""Research-only real recording MusicNN-vs-DSP benchmark on independent FMA artists.

DO NOT DEPLOY: small sample, licenses not independently warranted, converted
MusicNN upstream-weight rights require verification. Artist-disjoint holdout,
tuning only on training data, genre-only; raw audio never archived.
"""
import collections, hashlib, json, pathlib, random, subprocess, tempfile, time, urllib.parse, urllib.request, urllib.error
import numpy as np
import torch
from transformers import AutoModel

ROOT=pathlib.Path("artifacts/oddio-fma-musicnn"); ROOT.mkdir(parents=True,exist_ok=True)
DATASET="benjamin-paine/free-music-archive-small"
BASE="https://datasets-server.huggingface.co"
TARGETS=("Electronic","Hip-Hop")
MODEL_ID="oriyonay/musicnn-pytorch"
SEED=20261204
def api(url, limit=14000000):
    req=urllib.request.Request(url,headers={"User-Agent":"Oddio-Licensed-Music-Research/1.0"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req,timeout=60) as response: payload=response.read(limit+1)
            if len(payload)>limit:raise ValueError("Source exceeded byte limit")
            return payload
        except urllib.error.HTTPError as exc:
            if exc.code not in (429,500,502,503) or attempt==3:raise
            time.sleep(10*(attempt+1))
def query(route, params):
    return json.loads(api(BASE+route+"?"+urllib.parse.urlencode(params)))
# Reuse rights-screened, annotated metadata from a successful dataset audit.
# Never infer artist diversity from sparse sampled API pages.
MANIFEST=pathlib.Path("fma-licensed-manifest/licensed-musical-tracks.json")
if not MANIFEST.exists():raise RuntimeError("Curated rights manifest is required")
candidates=json.loads(MANIFEST.read_text())
groups=collections.defaultdict(list)
for row in candidates:
    labels=[name for name in TARGETS if name in row.get("genres",[])]
    if len(labels)!=1:continue
    if not row.get("license","").startswith(("CC-BY ","CC0 ")):continue
    artist=row.get("artistKey","").strip()
    if not artist:continue
    groups[labels[0]].append({"id":str(row["offset"]),"offset":row["offset"],
       "artist":artist,"label":labels[0],"license":row["license"]})
selected=[]
for label in TARGETS:
    by_artist=collections.defaultdict(list)
    for item in groups[label]:by_artist[item["artist"]].append(item)
    if len(by_artist)<5:raise RuntimeError(f"Need 5 artists for {label}, found {len(by_artist)}")
    artist_names=sorted(by_artist)
    random.Random(SEED).shuffle(artist_names)
    test_artists=artist_names[:2]
    train_artists=artist_names[2:]
    # Cap artist dominance: no more than 3 songs per training artist.
    training=[]
    for artist in train_artists:
        training.extend(by_artist[artist][:3])
    if len(training)<8:raise RuntimeError("Too few tracks for "+label)
    selected.extend({**item,"split":"train"} for item in training[:18])
    selected.extend({**by_artist[artist][0],"split":"test"} for artist in test_artists)
train_ids={x["artist"] for x in selected if x["split"]=="train"}
test_ids={x["artist"] for x in selected if x["split"]=="test"}
if train_ids & test_ids:raise RuntimeError("Artist leakage")
print("Selected",len(selected),"clips across",len(train_ids),"train artists and",len(test_ids),"test artists",flush=True)

model=AutoModel.from_pretrained(MODEL_ID,trust_remote_code=True).eval()
torch.set_num_threads(2)
extract_js="""
import fs from 'node:fs';
import {analyzePcm16} from './workers/media/src/music-features.mjs';
import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';
const pcm=fs.readFileSync(process.argv[1]);
process.stdout.write(JSON.stringify(extractAudioDescriptor(pcm,11025,analyzePcm16(pcm,11025))));
"""
data=[]
for i,row in enumerate(selected):
    entry=query("/rows",{"dataset":DATASET,"config":"default",
        "split":"train","offset":row["offset"],"length":1})["rows"]
    if len(entry)!=1 or entry[0]["row_idx"]!=row["offset"]:
        raise RuntimeError("FMA recording locator mismatched")
    payload=entry[0]["row"]
    if payload.get("allow_commercial_use")!=1 or payload.get("allow_derivatives")!=1:
        raise RuntimeError("License metadata changed, abort")
    # Official FMA class IDs for CC-BY: 0-4, CC0: 30; also verify against
    # rights-reviewed manifest's displayed license before downloading.
    license_id=payload.get("license")
    if not (type(license_id) is int and license_id in (0,1,2,3,4,30)):
        raise RuntimeError("Source license cannot be used")
    items=payload.get("audio")
    if not isinstance(items,list) or not items or not isinstance(items[0],dict):
        raise RuntimeError("Missing media locator")
    source=items[0].get("src","")
    if not source.startswith("https://datasets-server.huggingface.co/cached-assets/"):
        raise RuntimeError("Unexpected media source")
    raw=api(source,12*1024*1024)
    if len(raw)<10000:raise ValueError("Invalid audio")
    with tempfile.TemporaryDirectory(prefix="oddio-fma-") as temp:
        p=pathlib.Path(temp)/"track.mp3";p.write_bytes(raw)
        out=subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-i",str(p),
           "-t","25","-ac","1","-ar","11025","-f","s16le","pipe:1"],
           capture_output=True,check=True,timeout=35).stdout
        pcm=pathlib.Path(temp)/"pcm";pcm.write_bytes(out)
        desc=json.loads(subprocess.run(["node","--input-type=module","-e",extract_js,str(pcm)],
             capture_output=True,text=True,check=True,timeout=30).stdout)
        if not desc:raise RuntimeError("Unusable audio")
        with torch.inference_mode(): emb=model.extract_embeddings(str(p),layer="penultimate",pool="mean")
        if isinstance(emb,torch.Tensor):emb=emb.detach().cpu().numpy()
        embed=np.asarray(emb,dtype=np.float64).reshape(-1)
        if not np.isfinite(embed).all() or len(embed)<16:raise ValueError("Invalid embedding")
        embed/=np.maximum(np.linalg.norm(embed),1e-12)
        data.append({"id":row["id"],"artist":row["artist"],"genre":row["label"],
          "split":row["split"],"descriptor":desc["values"],"embedding":embed.tolist(),
          "sha256":hashlib.sha256(raw).hexdigest(),"license":row["license"]})
    print("Acoustic feature extraction",i+1,"/",len(selected),row["label"],row["split"],flush=True)

train=[x for x in data if x["split"]=="train"]
holdout=[x for x in data if x["split"]=="test"]
if len(holdout)<4 or len({r["artist"] for r in holdout})<4:raise RuntimeError("Invalid holdout")
def neighbors(q,examples,method):
    ref=np.asarray([r["embedding"] if method=="musicnn" else r["descriptor"] for r in examples],dtype=float)
    vec=np.asarray(q["embedding"] if method=="musicnn" else q["descriptor"],dtype=float)
    if method=="musicnn":dist=1-ref@vec
    else:
        scale=np.maximum(.04,np.percentile(ref,90,axis=0)-np.percentile(ref,10,axis=0))
        dist=np.sqrt(np.mean(((ref-vec)/scale)**2,axis=1))
    return [(examples[i],float(dist[i])) for i in np.argsort(dist)]
def infer(q,examples,method,k,minimum_share):
    # One neighbour PER ARTIST: do not let an album of near-identical tracks
    # masquerade as independent agreement or produce fake 100% confidence.
    unique=[]
    seen=set()
    for item,d in neighbors(q,examples,method):
        if item["artist"] in seen:continue
        unique.append((item,d));seen.add(item["artist"])
        if len(unique)>=k:break
    if len(unique)<k:return None
    weights=collections.Counter()
    for item,d in unique:weights[item["genre"]]+=1/max(.06,d)
    candidate,votes=weights.most_common(1)[0]
    share=votes/sum(weights.values())
    # Share is only an uncalibrated vote agreement metric, not probability.
    return candidate if share>=minimum_share else None
report={"productionApproved":False,"researchOnly":True,"source":DATASET,
  "sourceLicense":"Per-track CC BY/CC0 plus affirmative commercial and derivative permission",
  "checkpoint":MODEL_ID,"checkpointUpstreamRightsApproved":False,
  "genreClasses":list(TARGETS),"trainCount":len(train),"testCount":len(holdout),
  "trainArtists":len(train_ids),"testArtists":len(test_ids),
  "warning":"Small holdout; no production accuracy claim. Voting consensus across separate artists, NOT calibrated probability."}
for method in ("dsp","musicnn"):
    ranked=[]
    for k in (3,5):
        for margin in (.55,.7,.85):
            validation=[]
            for row in train:
                examples=[x for x in train if x["artist"]!=row["artist"]]
                if len(examples)<k:continue
                value=infer(row,examples,method,k,margin)
                validation.append((value,row["genre"]))
            correct=sum(a==b for a,b in validation)
            covered=sum(a is not None for a,b in validation)
            ranked.append((correct/len(validation) if validation else 0,covered/len(validation) if validation else 0,k,margin))
    _,_,k,margin=max(ranked,key=lambda x:(x[0],x[1]))
    predictions=[{"trackId":r["id"],"actual":r["genre"],
          "predicted":infer(r,train,method,k,margin)} for r in holdout]
    covered=[r for r in predictions if r["predicted"] is not None]
    hits=sum(r["actual"]==r["predicted"] for r in covered)
    report[method]={"selectedK":k,"selectedShareThreshold":margin,
       "testCoverage":len(covered)/len(holdout),"testCorrect":hits,
       "testPrecision":hits/len(covered) if covered else None,
       "testOverallAccuracy":hits/len(holdout),"predictions":predictions}
(ROOT/"evaluation.json").write_text(json.dumps(report,indent=2))
print("FMA_MUSICNN_BENCHMARK:",json.dumps(report,indent=2),flush=True)
