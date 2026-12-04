#!/usr/bin/env python3
"""Train/evaluate the existing acoustic descriptor on real CC-BY4 music clips
and HUMAN valence/arousal ratings from AImoclips.
Non-production pilot: no artist approval fabricated, no genre labels inferred.
Holdout is source-model-disjoint to measure domain shift.
"""
import csv, io, json, pathlib, random, subprocess, urllib.parse, urllib.request
from collections import Counter
BASE="https://raw.githubusercontent.com/HunRotation/AImoclips/main/"
OUT=pathlib.Path("artifacts/oddio-aimoclips-mood");OUT.mkdir(parents=True,exist_ok=True)
def get(path,maxbytes=1000000):
  url=BASE+urllib.parse.quote(path,safe="/")
  request=urllib.request.Request(url,headers={"User-Agent":"Oddio-Acoustic-Mood-Research/1.0"})
  with urllib.request.urlopen(request,timeout=35) as resp:
    content=resp.read(maxbytes+1)
  if len(content)>maxbytes:raise ValueError("Audio too large: "+path)
  return content
metadata=list(csv.DictReader(io.StringIO(get("clips_metadata.csv").decode("utf-8-sig"))))
# Each audio is rated by multiple listeners. Use HUMAN rating quadrants, not
# prompts; do not train on borderline observations (5.0 +/- 0.55).
def human_quadrant(row):
  v=float(row["valence"]);a=float(row["arousal"])
  if min(abs(v-5),abs(a-5))<0.55:return None
  return ("positive" if v>5 else "negative")+"_"+("energetic" if a>5 else "calm")
def basename(row):
  name=row["audio_file"].replace("_crop.wav",".wav")
  return "music_clips/"+row["model"]+"/"+name
rows=[r for r in metadata if human_quadrant(r) and int(r["num_annotators"])>=4 and r["model"] in ("MusicGen","Mustango","StableAudio","AudioLDM2","Suno","Udio")]
groups={q:[] for q in ("positive_energetic","positive_calm","negative_energetic","negative_calm")}
for r in rows:groups[human_quadrant(r)].append(r)
# Avoid repeated music prompts and generation models leaking into holdout.
# Choose 3 generator models for training, 1 heldout for test.
training_models={"MusicGen","Mustango","StableAudio","AudioLDM2"}
holdout_models={"Suno","Udio"}
chosen=[]
rng=random.Random(7)
for label,records in groups.items():
  train=[r for r in records if r["model"] in training_models]
  test=[r for r in records if r["model"] in holdout_models]
  rng.shuffle(train);rng.shuffle(test)
  if len(train)<10 or len(test)<4:
    raise SystemExit(f"Insufficient human-rated clips {label}: {len(train)} train / {len(test)} holdout")
  chosen.extend([(r,label,"train") for r in train[:10]])
  chosen.extend([(r,label,"test") for r in test[:4]])
extract_js="""
import fs from 'node:fs';
import {analyzePcm16} from './workers/media/src/music-features.mjs';
import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';
const pcm=fs.readFileSync(process.argv[1]);
const features=analyzePcm16(pcm,11025);
const desc=extractAudioDescriptor(pcm,11025,features);
if(!desc)process.exit(3);
process.stdout.write(JSON.stringify(desc));
"""
items=[]
for i,(row,label,split) in enumerate(chosen):
  audio=get(basename(row),maxbytes=2*1024*1024)
  result=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-loglevel","error","-i","pipe:0",
    "-map","0:a:0","-t","10","-ar","11025","-ac","1","-f","s16le","pipe:1"],
    input=audio,check=True,timeout=25,capture_output=True)
  pcm=OUT/f"clip-{i}.pcm";pcm.write_bytes(result.stdout)
  try:
    p=subprocess.run(["node","--input-type=module","-e",extract_js,str(pcm)],
      check=True,capture_output=True,text=True,timeout=25)
    descriptor=json.loads(p.stdout)
  finally:pcm.unlink(missing_ok=True)
  items.append({"id":row["index"],"model":row["model"],"label":label,
    "split":split,"valence":float(row["valence"]),"arousal":float(row["arousal"]),
    "annotators":int(row["num_annotators"]),"descriptor":descriptor})
  if (i+1)%12==0:print(f"Analyzed {i+1}/{len(chosen)} real audio clips",flush=True)
candidate={"schemaVersion":2,"source":"AImoclips human-rated CC BY 4.0 research pilot",
 "license":"CC BY 4.0 https://creativecommons.org/licenses/by/4.0/",
 "attribution":"HunRotation/AImoclips, source https://github.com/HunRotation/AImoclips",
 "allowedForProduction":False,
 "genres":[],"mood_labels":list(groups),
 "train":[x for x in items if x["split"]=="train"],
 "holdout":[x for x in items if x["split"]=="test"],
 "note":"Human rating quadrants. AImoclips contains AI-generated 10-second music, not natural commercial recordings."}
# A production model requires a separate, bigger, independent test, approved labels
# and reviewed rights before release. These are pilot descriptors only.
(OUT/"experimental-descriptors.json").write_text(json.dumps(candidate,indent=2))
measure_js="""
import fs from 'node:fs';
const d=JSON.parse(fs.readFileSync(process.argv[1]));
const dist=(a,b)=>Math.sqrt(a.values.reduce((s,v,i)=>s+(v-b.values[i])**2,0)/a.values.length);
const predictions=d.holdout.map(row=>{
  const close=d.train.map(item=>({distance:dist(row.descriptor,item.descriptor),label:item.label}))
    .sort((a,b)=>a.distance-b.distance).slice(0,5);
  const votes={};for(const x of close)votes[x.label]=(votes[x.label]||0)+1/Math.max(.05,x.distance);
  const ranked=Object.entries(votes).sort((a,b)=>b[1]-a[1]);
  const best=ranked[0];const sum=ranked.reduce((n,r)=>n+r[1],0);
  const confidence=best[1]/sum;
  const predicted=confidence>=.65?best[0]:null;
  return {id:row.id,sourceModel:row.model,actual:row.label,predicted,confidence:+confidence.toFixed(3)};
});
const classified=predictions.filter(x=>x.predicted);
const right=classified.filter(x=>x.actual===x.predicted);
const n=predictions.length;
console.log(JSON.stringify({total:n,covered:classified.length,correct:right.length,
  coverage:classified.length/n,precisionOnCovered:classified.length?right.length/classified.length:null,
  classes:d.mood_labels,predictions},null,2));
"""
filepath=OUT/"experimental-descriptors.json"
p=subprocess.run(["node","--input-type=module","-e",measure_js,str(filepath)],capture_output=True,text=True,check=True,timeout=30)
report=json.loads(p.stdout)
report.update({"dataset":"HunRotation/AImoclips","license":"CC BY 4.0","train":len(candidate["train"]),
 "holdout":len(candidate["holdout"]),"generator_holdout_models":sorted(holdout_models),
 "productionApproved":False,"use":"non-production mood research only"})
(OUT/"mood-evaluation.json").write_text(json.dumps(report,indent=2))
print("MOOD_EVALUATION:",json.dumps({k:v for k,v in report.items() if k!="predictions"},indent=2),flush=True)
