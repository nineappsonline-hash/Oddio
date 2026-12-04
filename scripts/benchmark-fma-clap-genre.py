#!/usr/bin/env python3
"""Oddio CLAP real-audio genre benchmark on exactly the previous FMA artist cohort.

Non-production: all recording rights are metadata assertions; verify provenance
before commercial release. Never publish model without sufficient artist-disjoint
multi-genre evidence. No raw music or trained embeddings are archived.
"""
import collections,hashlib,json,os,pathlib,random,subprocess,tempfile,time,urllib.parse,urllib.request
import numpy as np
import torch
from transformers import ClapModel, ClapProcessor
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.model_selection import GroupKFold

ROOT=pathlib.Path("artifacts/oddio-clap-five-genres")
ROOT.mkdir(parents=True,exist_ok=True)
MANIFEST=pathlib.Path("fma-licensed-manifest/genre-candidates.json")
DATASET="benjamin-paine/free-music-archive-small"
API="https://datasets-server.huggingface.co"
MODEL_ID="laion/clap-htsat-fused"
REVISION="365dea6ef167def6676140ed93bbc43f84dabb28"
GENRES=("Electronic","Hip-Hop","Experimental","Rock","Folk")
torch.set_num_threads(2)

def request(url,limit=4*1024*1024):
    req=urllib.request.Request(url,headers={"User-Agent":"Oddio-MusicNN-Rights-Safe-Evaluation/1.0"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req,timeout=50) as response:
                body=response.read(limit+1)
            if len(body)>limit:raise RuntimeError("Asset exceeded limit")
            return body
        except Exception as exc:
            if attempt==3:raise
            time.sleep(2*(attempt+1) if "429" not in str(exc) else 12*(attempt+1))
def api(endpoint,params):
    return json.loads(request(API+endpoint+"?"+urllib.parse.urlencode(params),5*1024*1024))

if not MANIFEST.exists():raise SystemExit("License manifest artifact missing")
candidates=json.loads(MANIFEST.read_text())
if not isinstance(candidates,list) or len(candidates)<150:raise RuntimeError("Missing vetted license candidates")
# Genre labels may be multi-valued. Keep unambiguous labels for this benchmark.
pools={}
for genre in GENRES:
    items=[row for row in candidates if genre in row["genres"] and
       not any(other in row["genres"] for other in GENRES if other!=genre)]
    groups=collections.defaultdict(list)
    for row in items:
        if not row["license"].startswith(("CC-BY ","CC0 ")):continue
        groups[row["artistKey"]].append(row)
    if len(groups)<7:raise RuntimeError("Insufficient artists for "+genre)
    pools[genre]=groups
# Make globally disjoint artist sets; a multi-genre artist must not leak
# into evaluation set via another genre.
all_groups=collections.defaultdict(set)
for genre,group in pools.items():
    for artist in group:all_groups[artist].add(genre)
rng=random.Random(20261206)
old_cohort_artists={r["artistKey"] for r in candidates if r["offset"]<3000}
test_artist_set=set()
for genre in GENRES:
    artists=sorted(pools[genre],key=lambda a:a)
    # Holdout must be truly new: no appearance in earlier 3k-row experiments,
    # nor in the training cohort for any other target genre.
    fresh=[a for a in artists if a not in old_cohort_artists and
           a not in test_artist_set and len(all_groups[a])==1]
    # Prefer genuinely new artists; if not enough, report that the cohort
    # is exploratory instead of weakening separation silently.
    if len(fresh)<2:
        raise RuntimeError("Insufficient newly discovered independent artists for "+genre+
                           ": "+str(len(fresh)))
    rng.shuffle(fresh)
    test_artist_set.update(fresh[:2])
selected=[]
for genre,group in pools.items():
    training=[artist for artist in sorted(group) if artist not in test_artist_set]
    testing=[artist for artist in sorted(group) if artist in test_artist_set]
    if len(training)<5 or len(testing)<2:raise RuntimeError("Leakage / inadequate artists")
    rng.shuffle(training);rng.shuffle(testing)
    # Limit dominance by one artist, prefer 2 from 4 different artists.
    n_train=0
    for artist in training:
        options=group[artist][:]
        rng.shuffle(options)
        for row in options[:2]:
            selected.append((row,genre,"train"));n_train+=1
        if n_train>=16:break
    n_test=0
    for artist in testing:
        options=group[artist][:]
        rng.shuffle(options)
        for row in options[:1]:
            selected.append((row,genre,"test"));n_test+=1
    if n_train<8 or n_test<2:raise RuntimeError("Insufficient track coverage "+genre)
selected.sort(key=lambda x:(x[2],x[1],x[0]["offset"]))
train_artists={r["artistKey"] for r,g,split in selected if split=="train"}
test_artists={r["artistKey"] for r,g,split in selected if split=="test"}
if train_artists & test_artists:raise RuntimeError("ARTIST LEAKAGE")
if test_artists & old_cohort_artists:raise RuntimeError("TEST ARTISTS WERE USED IN PREVIOUS EXPERIMENTS")

print("Dataset candidate labels / artists:",[(g,len(pools[g])) for g in GENRES],flush=True)
print("Selected",len(selected),"independent artists",len(train_artists),len(test_artists),flush=True)

model=ClapModel.from_pretrained(MODEL_ID,revision=REVISION).eval()
processor=ClapProcessor.from_pretrained(MODEL_ID,revision=REVISION)
extract_js="""import fs from 'node:fs';
import {analyzePcm16} from './workers/media/src/music-features.mjs';
import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';
const pcm=fs.readFileSync(process.argv[1]);
process.stdout.write(JSON.stringify(extractAudioDescriptor(pcm,11025,analyzePcm16(pcm,11025))));"""
features=[]
for i,(row,genre,split) in enumerate(selected):
    # Re-query exact row and confirm per-record permissions & genre.
    result=api("/rows",{"dataset":DATASET,"config":"default",
       "split":"train","offset":row["offset"],"length":1})["rows"]
    if len(result)!=1 or result[0]["row_idx"]!=row["offset"]:raise RuntimeError("Dataset locator mismatch")
    src=result[0]["row"]
    if (src.get("artist") or "").strip().casefold()!=row["artistKey"]:raise RuntimeError("Artist ID mismatched")
    if src.get("allow_commercial_use")!=1 or src.get("allow_derivatives")!=1:
        raise RuntimeError("Track rights changed; abort")
    audio=src.get("audio")
    if not isinstance(audio,list) or not audio or not isinstance(audio[0],dict):raise RuntimeError("Audio URL absent")
    src_url=audio[0].get("src")
    if not isinstance(src_url,str) or not src_url.startswith("https://datasets-server.huggingface.co/cached-assets/"):
        raise RuntimeError("Unexpected media host")
    raw=request(src_url,12*1024*1024)
    if len(raw)<4000:raise RuntimeError("Truncated audio")
    with tempfile.TemporaryDirectory(prefix="oddio-fma-genre-") as temp:
        mp3=pathlib.Path(temp)/"track.mp3";mp3.write_bytes(raw)
        pcm=subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-i",str(mp3),
             "-t","28","-ac","1","-ar","11025","-f","s16le","pipe:1"],
             capture_output=True,check=True,timeout=35).stdout
        pcmfile=pathlib.Path(temp)/"clip.pcm";pcmfile.write_bytes(pcm)
        info=json.loads(subprocess.run(["node","--input-type=module","-e",extract_js,str(pcmfile)],
             capture_output=True,check=True,text=True,timeout=35).stdout)
        if not info:raise RuntimeError("Invalid audio sample")
        # Compare the audio understanding capacity of Apache-2 CLAP against DSP
        # on the same artists/genre splits. CLAP uses a 10s window by design.
        decoded=subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-i",str(mp3),
            "-t","10","-ac","1","-ar","48000","-f","f32le","pipe:1"],
            capture_output=True,check=True,timeout=35).stdout
        clip=np.frombuffer(decoded,dtype="<f4").copy()
        if clip.size<8*48000:raise RuntimeError("Incomplete CLAP music excerpt")
        clip=np.nan_to_num(clip,nan=0.0,posinf=0.0,neginf=0.0)
        with torch.inference_mode():
            encoded=processor(audios=clip,sampling_rate=48000,return_tensors="pt")
            emb=model.get_audio_features(**encoded)
        if hasattr(emb,"pooler_output"):emb=emb.pooler_output
        if isinstance(emb,torch.Tensor):emb=emb.detach().cpu().numpy()
        emb=np.asarray(emb,dtype=float).ravel()
        if len(emb)<16 or not np.isfinite(emb).all():raise RuntimeError("Corrupt embedding")
        emb/=np.linalg.norm(emb)+1e-12
    features.append({"id":str(row["offset"]),"artist":row["artistKey"],"genre":genre,
       "split":split,"dsp":info["values"],"embedding":emb.tolist(),
       "audioSha256":hashlib.sha256(raw).hexdigest()})
    if (i+1)%5==0:print("Extracted",i+1,"/",len(selected),flush=True)

train=[x for x in features if x["split"]=="train"]
test=[x for x in features if x["split"]=="test"]
def scores(query,reference,kind,k):
    a=np.asarray([x["embedding"] if kind=="clap" else x["dsp"] for x in reference])
    b=np.asarray(query["embedding"] if kind=="musicnn" else query["dsp"])
    if kind=="musicnn":dist=1-a@b
    else:
        widths=np.maximum(.04,np.percentile(a,90,axis=0)-np.percentile(a,10,axis=0))
        dist=np.sqrt(np.mean(((a-b)/widths)**2,axis=1))
    votes=collections.defaultdict(float)
    artist_seen=set()
    picked=0
    for idx in np.argsort(dist):
        artist=reference[idx]["artist"]
        if artist in artist_seen:continue
        artist_seen.add(artist)
        votes[reference[idx]["genre"]]+=1/max(.05,float(dist[idx]))
        picked+=1
        if picked>=k:break
    values=sorted(votes.items(),key=lambda item:-item[1])
    return values[0][0],values[0][1]/sum(votes.values())
def assess(items,reference,kind,k,min_share,exclude_artist=False):
    result=[]
    for item in items:
        ref=[r for r in reference if not exclude_artist or r["artist"]!=item["artist"]]
        if len(ref)<k:raise RuntimeError("Not enough non-leaking neighbors")
        genre,confidence=scores(item,ref,kind,k)
        accepted=genre if confidence>=min_share else None
        result.append({"id":item["id"],"actual":item["genre"],"prediction":accepted,
            "candidate":genre,"voteShare":round(confidence,3)})
    return result
def summary(predictions):
    accepted=[x for x in predictions if x["prediction"] is not None]
    hits=sum(x["prediction"]==x["actual"] for x in accepted)
    return {"total":len(predictions),"covered":len(accepted),"correct":hits,
        "coverage":len(accepted)/len(predictions),
        "precision":hits/len(accepted) if accepted else None,
        "accuracyAll":hits/len(predictions),
        "perGenre":{g:{"total":sum(x["actual"]==g for x in predictions),
            "correct":sum(x["actual"]==g and x["prediction"]==g for x in predictions)} for g in GENRES}}
report={"researchOnly":True,"productionApproved":False,"cohort":"five_genres_fma_independent_artists_exploratory",
  "recordingLicense":"Per-track CC BY or CC0, commercial and derivative reuse flags",
  "modelCardLicense":"CLAP checkpoint Apache-2.0 on model card; verify upstream data rights separately",
  "training":len(train),"holdout":len(test),"trainingArtists":len(train_artists),
  "testArtists":len(test_artists),"genres":GENRES,
  "dataPolicy":"same artist-disjoint 88-recording selection as prior MusicNN trial; holdout previously examined, not fresh blind test"}
for kind in ["dsp","clap"]:
    configs=[(k,t) for k in [3,5,7] for t in [.35,.45,.55,.65]]
    candidate=[]
    for k,t in configs:
        cv=assess(train,train,kind,k,t,exclude_artist=True)
        stats=summary(cv)
        # Abstentions count as incorrect, so precision alone cannot win by refusing everything.
        score=stats["accuracyAll"]
        candidate.append((score,stats["coverage"],k,t,stats))
    candidate.sort(key=lambda p:(-p[0],-p[1],p[2],p[3]))
    _,_,k,t,validation=candidate[0]
    final=summary(assess(test,train,kind,k,t))
    report[kind]={"selected":{"neighbors":k,"minVoteShare":t},
       "artistExcludedTrainingValidation":validation,
       "newIndependentArtistHoldout":final}
(ROOT/"comparison-report.json").write_text(json.dumps(report,indent=2))
print("MULTIGENRE_EVALUATION:",json.dumps(report,indent=2),flush=True)


# Supervised linear probes learn global genre boundaries from multiple artists,
# unlike k=1 which falsely reports 100% neighbor-vote confidence.
def fit_linear(reference,kind,C):
    x=np.array([r["embedding"] if kind=="musicnn" else r["dsp"] for r in reference])
    y=np.array([r["genre"] for r in reference])
    if len(set(y))!=len(GENRES):return None
    model=make_pipeline(StandardScaler(),LogisticRegression(
        C=C,max_iter=600,class_weight="balanced",random_state=2026))
    model.fit(x,y)
    return model
def linear_predictions(items,reference,kind,C,minimum,exclude_artist=False):
    rows=[]
    for item in items:
        ref=[r for r in reference if not exclude_artist or r["artist"]!=item["artist"]]
        model=fit_linear(ref,kind,C)
        if model is None:raise RuntimeError("Training fold is missing a genre")
        v=np.array(item["embedding"] if kind=="musicnn" else item["dsp"]).reshape(1,-1)
        predicted=model.predict_proba(v)[0]
        index=int(np.argmax(predicted))
        candidate=str(model.classes_[index])
        confidence=float(predicted[index])
        rows.append({"id":item["id"],"actual":item["genre"],
            "prediction":candidate if confidence>=minimum else None,
            "candidate":candidate,"voteShare":round(confidence,3)})
    return rows
# GroupKFold uses completely independent artists in each validation fold.
# Fit once per fold/C, then evaluate every threshold from its cached scores:
# don't retrain once per song/threshold, which is expensive and unnecessary.
for kind in ("dsp","clap"):
    best=None
    groups=[r["artist"] for r in train]
    splits=list(GroupKFold(n_splits=4).split(train,groups=groups))
    for C in (.01,.1,1.0):
        raw_predictions=[]
        for fit_indices,validation_indices in splits:
            fitted=[train[i] for i in fit_indices]
            validation=[train[i] for i in validation_indices]
            clf=fit_linear(fitted,kind,C)
            if clf is None:raise RuntimeError("Artist-disjoint fold lacks a genre")
            x=np.asarray([r["embedding"] if kind=="musicnn" else r["dsp"] for r in validation])
            probs=clf.predict_proba(x)
            for row,p in zip(validation,probs):
                index=int(np.argmax(p))
                raw_predictions.append({"id":row["id"],"actual":row["genre"],
                  "candidate":str(clf.classes_[index]),"probability":float(p[index])})
        for minimum in (.2,.3,.4,.5):
            predictions=[{"id":p["id"],"actual":p["actual"],
                "prediction":p["candidate"] if p["probability"]>=minimum else None}
                for p in raw_predictions]
            cv=summary(predictions)
            macro=sum(cv["perGenre"][g]["correct"]/max(1,cv["perGenre"][g]["total"])
                for g in GENRES)/len(GENRES)
            score=macro*.8+cv["accuracyAll"]*.2
            key=(score,cv["coverage"],-C,-minimum)
            if best is None or key>best[0]:best=(key,C,minimum,cv)
    _,C,minimum,validation=best
    final=summary(linear_predictions(test,train,kind,C,minimum))
    report["linear_"+kind]={
        "selectedOnTrainingArtistsOnly":{"regularizationC":C,
            "minProbability":minimum,"crossValidation":"4-fold artist-disjoint"},
        "artistExcludedTrainingValidation":validation,
        "newIndependentArtistHoldout":final}
# IMPORTANT: This test cohort was already inspected for the kNN baseline.
# It is NOT an untouched holdout for the new linear probe; we require
# a new independent, artist-separated cohort before production approval.
report["holdoutPolicy"]="New artists from FMA rows 3000+, never appeared in the prior 3000-row experiments. No tuning on this holdout."
report["audioProtocol"]="DSP uses first 28 seconds; CLAP uses first 10 seconds due to encoder input length. Comparative score is exploratory."
report["checkpoint"]=MODEL_ID
report["checkpointRevision"]=REVISION
report["productionBlock"]="A small 3-genre, short-audio test is not production approval. Rights and real-world Arabic music are not yet verified."
(ROOT/"comparison-report.json").write_text(json.dumps(report,indent=2))
print("SUPERVISED_MULTIGENRE:",json.dumps(report,indent=2),flush=True)
