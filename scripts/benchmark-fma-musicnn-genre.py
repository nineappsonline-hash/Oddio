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
splits=query("/splits",{"dataset":DATASET})["splits"]
config=splits[0]["config"];split=splits[0]["split"]
features={row["name"]:row["type"] for row in query("/first-rows",{"dataset":DATASET,"config":config,"split":split})["features"]}
g_names=features["genres"]["feature"]["names"]
l_names=features["license"]["names"]
target_ids={g_names.index(g):g for g in TARGETS}
licensed={i for i,v in enumerate(l_names) if v.startswith("CC-BY ") or v.startswith("CC0 ")}
# Pick from separated dataset locations to avoid artist/album runs and rate limits.
# This probes 24 pages * 25 = at most 600 different metadata rows.
offsets=[i*125 for i in range(24)]
candidates=[]
for n,offset in enumerate(offsets):
    page=query("/rows",{"dataset":DATASET,"config":config,"split":split,"offset":offset,"length":25})
    for entry in page.get("rows",[]):
        row=entry["row"]
        labels=[target_ids[i] for i in row.get("genres",[]) if i in target_ids]
        # Use a single unambiguous target label; reject tracks tagged as both.
        if len(labels)!=1 or row.get("allow_commercial_use")!=1 or row.get("allow_derivatives")!=1:continue
        if row.get("license") not in licensed:continue
        audio=row.get("audio")
        if not isinstance(audio,list) or not audio or not isinstance(audio[0],dict):continue
        src=audio[0].get("src")
        if not isinstance(src,str) or not src.startswith("https://datasets-server.huggingface.co/"):continue
        artist=(row.get("artist") or "").strip()
        if not artist:continue
        candidates.append({"id":str(entry["row_idx"]),"artist":artist.casefold(),"label":labels[0],
           "src":src,"license":l_names[row["license"]]})
    if n%6==0:print("Inspected pages",n+1,"candidates",len(candidates),flush=True)
    time.sleep(.4)
groups=collections.defaultdict(list)
for c in candidates:groups[c["label"]].append(c)
selected=[]
for label in TARGETS:
    artists=collections.defaultdict(list)
    for row in groups[label]:artists[row["artist"]].append(row)
    if len(artists)<5:raise RuntimeError(f"Need 5 artists for {label}, found {len(artists)}")
    rng=random.Random(SEED)
    artist_names=sorted(artists)
    rng.shuffle(artist_names)
    test_artists=artist_names[:2];train_artists=artist_names[2:]
    # At most 3 tracks per artist; don't reward artist duplicates.
    label_examples=[]
    for artist in train_artists:
        label_examples.extend(artists[artist][:3])
        if len(label_examples)>=12:break
    if len(label_examples)<8:raise RuntimeError("Not enough independent training examples: "+label)
    for c in label_examples: selected.append({**c,"split":"train"})
    for artist in test_artists:selected.append({**artists[artist][0],"split":"test"})
train_ids={x["artist"] for x in selected if x["split"]=="train"}
test_ids={x["artist"] for x in selected if x["split"]=="test"}
if train_ids & test_ids:raise RuntimeError("Artist leakage between splits")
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
    raw=api(row["src"],8*1024*1024)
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
    print("Acoustic feature extraction",i+1,"/",len(selected),row["genre"],row["split"],flush=True)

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
    nearby=neighbors(q,examples,method)[:k]
    weight=collections.Counter()
    for item,distance in nearby:weight[item["genre"]]+=1/max(.06,distance)
    winner,w=weight.most_common(1)[0]
    share=w/sum(weight.values())
    return winner if share>=minimum_share else None
report={"productionApproved":False,"researchOnly":True,"source":DATASET,
  "sourceLicense":"Per-track CC BY/CC0 plus affirmative commercial and derivative permission",
  "checkpoint":MODEL_ID,"checkpointUpstreamRightsApproved":False,
  "genreClasses":list(TARGETS),"trainCount":len(train),"testCount":len(holdout),
  "trainArtists":len(train_ids),"testArtists":len(test_ids),
  "warning":"Small holdout; no production accuracy claim."}
for method in ("dsp","musicnn"):
    ranked=[]
    for k in (1,3,5):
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
