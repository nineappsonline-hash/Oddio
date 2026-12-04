#!/usr/bin/env python3
"""Real-audio 5-genre DSP benchmark with 27 artist-disjoint heldout songs.

This is RESEARCH ONLY. The source cohort is derived from FMA metadata that
allows CC BY/CC0 commercial and derivative use, but ultimate sound recording
rights are not independently cleared. Source artists overlap with experiments
already inspected: this is not an untouched final release holdout.
"""
import collections,hashlib,json,pathlib,subprocess,tempfile,time,urllib.parse,urllib.request
import numpy as np
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression

ROOT=pathlib.Path("artifacts/oddio-dsp-expanded");ROOT.mkdir(parents=True,exist_ok=True)
PLAN=pathlib.Path("fma-split/cohort.json")
if not PLAN.exists():raise SystemExit("Missing audited artist-disjoint cohort artifact")
rows=json.loads(PLAN.read_text())
train_meta=rows["train"];hold_meta=rows["test"]
both=train_meta+hold_meta
classes=sorted({r["genre"] for r in both})
if len(classes)!=5:raise SystemExit("Expected five target genres")
if {r["artist"] for r in train_meta}&{r["artist"] for r in hold_meta}:raise SystemExit("Artist overlap")
if len(hold_meta)<25:raise SystemExit("Too few test examples")
DATASET="benjamin-paine/free-music-archive-small"
API="https://datasets-server.huggingface.co"
def fetch(url,limit=14*1024*1024):
 req=urllib.request.Request(url,headers={"User-Agent":"Oddio-Genre-Independent-Research/1.0"})
 for attempt in range(5):
  try:
   with urllib.request.urlopen(req,timeout=50) as response:out=response.read(limit+1)
   if len(out)>limit:raise RuntimeError("Oversized asset")
   return out
  except Exception as exc:
   if attempt==4:raise
   time.sleep(3*(attempt+1) if "429" not in str(exc) else 14*(attempt+1))
def query(params):
 return json.loads(fetch(API+"/rows?"+urllib.parse.urlencode(params),5*1024*1024))
# Resolve the official label enum; never trust a displayed manifest license by itself.
first=json.loads(fetch(API+"/first-rows?"+urllib.parse.urlencode(
 {"dataset":DATASET,"config":"default","split":"train"}),5*1024*1024))
schema={item["name"]:item["type"] for item in first["features"]}
license_names=schema["license"]["names"]
genre_names=schema["genres"]["feature"]["names"]
node_js="""import fs from 'node:fs';
import {analyzePcm16} from './workers/media/src/music-features.mjs';
import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';
const pcm=fs.readFileSync(process.argv[1]);
const f=extractAudioDescriptor(pcm,11025,analyzePcm16(pcm,11025));
if(!f)process.exit(3);
process.stdout.write(JSON.stringify(f.values));
"""
features=[]
for i,row in enumerate(both):
 result=query({"dataset":DATASET,"config":"default","split":"train",
   "offset":row["offset"],"length":1}).get("rows",[])
 if len(result)!=1 or result[0]["row_idx"]!=row["offset"]:raise RuntimeError("Source row mismatch")
 src=result[0]["row"]
 if (src.get("artist") or "").strip().casefold()!=row["artist"]:raise RuntimeError("Artist changed")
 if src.get("allow_commercial_use")!=1 or src.get("allow_derivatives")!=1:
  raise RuntimeError("No recording reuse permission")
 license_index=src.get("license")
 if type(license_index) is not int or license_index>=len(license_names):
  raise RuntimeError("Unknown license code")
 license_name=license_names[license_index]
 if not license_name.startswith(("CC-BY ","CC0 ")) or license_name!=row["license"]:
  raise RuntimeError("Source license is not approved")
 source_genres={genre_names[i] for i in (src.get("genres") or [])
                if type(i) is int and 0<=i<len(genre_names)}
 if row["genre"] not in source_genres:
  raise RuntimeError("Source genre label changed")
 audio=src.get("audio")
 if not isinstance(audio,list) or not audio or not isinstance(audio[0],dict):raise RuntimeError("Missing audio")
 url=audio[0].get("src","")
 if not url.startswith("https://datasets-server.huggingface.co/cached-assets/"):
  raise RuntimeError("Unexpected audio host")
 raw=fetch(url)
 if len(raw)<4000:raise RuntimeError("Truncated audio")
 with tempfile.TemporaryDirectory(prefix="oddio-dsp-") as temp:
  p=pathlib.Path(temp)/"clip.pcm"
  decoded=subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-i","pipe:0",
    "-t","28","-ac","1","-ar","11025","-f","s16le","pipe:1"],
     input=raw,capture_output=True,check=True,timeout=35).stdout
  p.write_bytes(decoded)
  js=subprocess.run(["node","--input-type=module","-e",node_js,str(p)],
    capture_output=True,text=True,check=True,timeout=25)
  descriptor=json.loads(js.stdout)
 features.append({"id":row["id"],"artist":row["artist"],"genre":row["genre"],
  "split":"train" if i<len(train_meta) else "test",
  "features":descriptor,"hash":hashlib.sha256(raw).hexdigest()})
 if (i+1)%10==0:print("DESCRIPTORS",i+1,"/",len(both),flush=True)

# Duplicate hashes, if present, are not independent test examples.
train=[f for f in features if f["split"]=="train"]
test=[f for f in features if f["split"]=="test"]
if {f["hash"] for f in train}&{f["hash"] for f in test}:raise RuntimeError("Acoustic recording duplicate hash")
def model_fit(rows,C):
 x=np.array([r["features"] for r in rows])
 y=[r["genre"] for r in rows]
 if len(set(y))<5:raise RuntimeError("Training fold lost one class")
 clf=make_pipeline(StandardScaler(),LogisticRegression(C=C,class_weight="balanced",
       max_iter=800,random_state=2026))
 clf.fit(x,y)
 return clf
def eval_pred(train,test,C,threshold):
 clf=model_fit(train,C)
 x=np.array([r["features"] for r in test])
 probs=clf.predict_proba(x)
 pred=[]
 for row,p in zip(test,probs):
  i=int(np.argmax(p)); confidence=float(p[i])
  pred.append({"id":row["id"],"actual":row["genre"],"artist":row["artist"],
   "predicted":str(clf.classes_[i]) if confidence>=threshold else None,
   "maxSoftmax":round(confidence,3)})
 return pred
def metrics(pred):
 covered=[r for r in pred if r["predicted"] is not None]
 hits=sum(r["predicted"]==r["actual"] for r in covered)
 return {"tracks":len(pred),"covered":len(covered),"correct":hits,
  "coverage":len(covered)/len(pred) if pred else 0,
  "precisionOnCovered":hits/len(covered) if covered else None,
  "accuracyWithAbstentionsWrong":hits/len(pred) if pred else 0,
  "perGenre":{genre:{"total":sum(r["actual"]==genre for r in pred),
   "correct":sum(r["actual"]==genre and r["predicted"]==genre for r in pred),
   "covered":sum(r["actual"]==genre and r["predicted"] is not None for r in pred)}
   for genre in classes}}
# Each CV fold excludes all tracks of every validation artist.
cv_splits=list(GroupKFold(n_splits=5).split(train,groups=[r["artist"] for r in train]))
best=None
for C in (.01,.1,1.0):
 for threshold in (.20,.30,.40,.50,.60):
  records=[]
  for fit,test_idx in cv_splits:
   fitset=[train[i] for i in fit];valset=[train[i] for i in test_idx]
   records+=eval_pred(fitset,valset,C,threshold)
  result=metrics(records)
  macro=sum(result["perGenre"][g]["correct"]/max(1,result["perGenre"][g]["total"]) for g in classes)/5
  score=.8*macro+.2*result["accuracyWithAbstentionsWrong"]
  key=(score,result["coverage"],-C,-threshold)
  if best is None or key>best[0]:best=(key,C,threshold,result)
_,C,threshold,cv=best
pred=eval_pred(train,test,C,threshold)
report={"researchOnly":True,"productionApproved":False,
 "dataset":DATASET,"classes":classes,
 "recordingMetadataCC_BY_or_CC0":True,
 "recordingOwnershipVerified":False,
 "model":"Oddio 14-feature DSP and regularized logistic regression",
 "trainingTracks":len(train),"testTracks":len(test),
 "trainingArtists":len({x["artist"] for x in train}),
 "testArtists":len({x["artist"] for x in test}),
 "selectedOnArtistDisjointCV":{"C":C,"threshold":threshold},
 "crossValidation":cv,"holdout":metrics(pred),
 "reusedTestRisk":"Artists may have featured in earlier exploratory FMA results. NOT a fresh release test.",
 "warnings":["Class labels unreviewed; no Arabic or human Mood labels.",
 "Logistic max-probability is NOT calibrated for release.",
 "Benchmark not deployable until recording rights, test size and per-class confidence pass."]}
(ROOT/"comparison-report.json").write_text(json.dumps(report,indent=2))
print("EXPANDED_DSP_EVALUATION:",json.dumps(report,indent=2),flush=True)
