#!/usr/bin/env python3
"""Oddio research: genre test for music-specialized MusicNN embeddings vs DSP.
Licenses checked per track. No models get deployed and raw audio is not saved.
"""
import csv,io,json,os,pathlib,subprocess,tempfile,urllib.parse,urllib.request
import numpy as np
import torch
from transformers import AutoModel

ROOT=pathlib.Path("artifacts/oddio-musicnn-genre");ROOT.mkdir(parents=True,exist_ok=True)
BASE="https://huggingface.co/datasets/gclef-cmu/freetzan/resolve/main/"
MODEL_ID="oriyonay/musicnn-pytorch"
GENRES=("hiphop","classical")
def get(path,limit):
 req=urllib.request.Request(BASE+urllib.parse.quote(path,safe="/"),
   headers={"User-Agent":"Oddio-MusicNN-Genre-Research/1.0"})
 with urllib.request.urlopen(req,timeout=50) as response:out=response.read(limit+1)
 if len(out)>limit:raise ValueError("Oversized asset")
 return out
def allowed(r):
 license_url=r["license_url"].lower()
 return (r["commercial_ok"].strip().lower()=="true" and
         r["derivatives_ok"].strip().lower()=="true" and
         ("/licenses/by/" in license_url or "/publicdomain/zero/" in license_url))
all_rows=list(csv.DictReader(io.StringIO(get("metadata.csv",5*1024*1024).decode("utf-8-sig"))))
safe=[r for r in all_rows if allowed(r) and r["genre"] in GENRES]
selected=[]
for g in GENRES:
 for split,n in (("train",8),("test",2)):
  rows=[x for x in safe if x["genre"]==g and x["split"]==split]
  if len(rows)<n:raise RuntimeError("Insufficient licensed examples for "+g+" / "+split)
  seen=set()
  for item in rows:
   if item["artist_id"] in seen:continue
   seen.add(item["artist_id"])
   selected.append(item)
   if len(seen)>=n:break
  if len(seen)<n:raise RuntimeError("Not enough independent artists: "+g)
train_artists={r["artist_id"] for r in selected if r["split"]=="train"}
test_artists={r["artist_id"] for r in selected if r["split"]=="test"}
if train_artists & test_artists:raise RuntimeError("Artist leakage")
print("Loading MusicNN custom model in isolated GitHub runner without secrets",flush=True)
# This checkpoint advertises Apache-2.0, but upstream-weight provenance must
# still be reviewed before any commercial deployment.
model=AutoModel.from_pretrained(MODEL_ID,trust_remote_code=True)
model.eval()
torch.set_num_threads(2)
extract_js="""
import fs from 'node:fs';
import {analyzePcm16} from './workers/media/src/music-features.mjs';
import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';
const pcm=fs.readFileSync(process.argv[1]);
process.stdout.write(JSON.stringify(extractAudioDescriptor(pcm,11025,analyzePcm16(pcm,11025))));
"""
results=[]
for i,row in enumerate(selected):
 raw=get(row["path"],3*1024*1024)
 with tempfile.TemporaryDirectory(prefix="oddio-musicnn-") as temp:
  mp3=pathlib.Path(temp)/"sample.mp3";mp3.write_bytes(raw)
  pcm=subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-i",str(mp3),
       "-t","30","-ac","1","-ar","11025","-f","s16le","pipe:1"],
       check=True,capture_output=True,timeout=30).stdout
  path=pathlib.Path(temp)/"sample.pcm";path.write_bytes(pcm)
  dsp=json.loads(subprocess.run(["node","--input-type=module","-e",extract_js,str(path)],
       check=True,capture_output=True,text=True,timeout=35).stdout)
  if not dsp:raise ValueError("Empty DSP data")
  with torch.inference_mode():
   embedding=model.extract_embeddings(str(mp3),layer="penultimate",pool="mean")
  if isinstance(embedding,torch.Tensor):embedding=embedding.detach().cpu().numpy()
  emb=np.asarray(embedding,dtype=np.float64).reshape(-1)
  if emb.size<16 or not np.isfinite(emb).all():raise ValueError("Invalid musicnn embedding")
  emb=emb/(np.linalg.norm(emb)+1e-12)
  results.append({"id":row["track_id"],"artist":row["artist_id"],"genre":row["genre"],
        "split":row["split"],"descriptor":dsp["values"],"embedding":emb.tolist(),
        "license":row["license"],"source":row["track_url"]})
  print("Analyzed",i+1,"/",len(selected),row["genre"],row["split"],flush=True)

# Select k using leave-one-artist-out TRAIN-only, never tune from final test.
train=[r for r in results if r["split"]=="train"]
test=[r for r in results if r["split"]=="test"]
def predict(row,examples,kind,k):
 ref=np.array([r["embedding"] if kind=="musicnn" else r["descriptor"] for r in examples])
 q=np.array(row["embedding"] if kind=="musicnn" else row["descriptor"])
 if kind=="musicnn":distance=1-ref@q
 else:
  scale=np.maximum(.04,np.percentile(ref,90,axis=0)-np.percentile(ref,10,axis=0))
  distance=np.sqrt(np.mean(((ref-q)/scale)**2,axis=1))
 closest=np.argsort(distance)[:k]
 votes={}
 for idx in closest:
  value=examples[idx]["genre"]
  votes[value]=votes.get(value,0)+1/max(.05,float(distance[idx]))
 return max(votes,key=votes.get)
report={"researchOnly":True,"productionApproved":False,"training":len(train),
 "heldout":len(test),"genres":list(GENRES),
 "license":"Per-track filtered CC BY/CC0 + explicit commercial/derivative permissions",
 "checkpoint":MODEL_ID,"checkpointCardLicense":"Apache-2.0",
 "checkpointProvenance":"NOT fully cleared for commercial deployment",
 "artistDisjoint":True}
for kind in ("dsp","musicnn"):
 winner=None
 for k in (1,3,5):
  hits=sum(predict(r,[x for x in train if x["artist"]!=r["artist"]],kind,k)==r["genre"]
           for r in train)
  if winner is None or hits>winner[0]:winner=(hits,k)
 hits=sum(predict(r,train,kind,winner[1])==r["genre"] for r in test)
 report[kind]={"trainCrossValidationCorrect":winner[0],"chosenK":winner[1],
         "holdoutCorrect":hits,"holdoutSize":len(test),
         "holdoutAccuracy":hits/len(test)}
(ROOT/"comparison-report.json").write_text(json.dumps(report,indent=2))
print("MUSICNN_RESEARCH:",json.dumps(report,indent=2),flush=True)
