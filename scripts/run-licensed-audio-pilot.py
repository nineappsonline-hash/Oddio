#!/usr/bin/env python3
"""Real-audio *research pilot* for Oddio acoustic descriptors.

Reads commercial-safe FreeTZAN MP3 samples and creator-provided FMA genre labels.
No consent is fabricated; NO MODEL RELEASE OR PRODUCTION ACTIVATION is allowed.
Mood labels are absent in this dataset: this script never invents any.
"""
import collections,csv,hashlib,io,json,os,pathlib,subprocess,sys,urllib.parse,urllib.request
BASE="https://huggingface.co/datasets/gclef-cmu/freetzan/resolve/main/"
ROOT=pathlib.Path("artifacts/oddio-acoustic-pilot")
ROOT.mkdir(parents=True,exist_ok=True)
def request(path,limit):
    url=BASE+urllib.parse.quote(path,safe="/")
    req=urllib.request.Request(url,headers={"User-Agent":"Oddio-License-Gated-Music-Research/1.0"})
    with urllib.request.urlopen(req,timeout=50) as response:
        data=response.read(limit+1)
    if len(data)>limit:raise ValueError("Oversized source: "+path)
    return data
def allowed(r):
    source=r["license_url"].lower()
    return (r["commercial_ok"].lower()=="true" and r["derivatives_ok"].lower()=="true"
        and ("creativecommons.org/licenses/by/" in source or
             "creativecommons.org/publicdomain/zero/" in source or
             "creativecommons.org/publicdomain/mark/" in source))
rows=list(csv.DictReader(io.StringIO(request("metadata.csv",5*1024*1024).decode("utf-8-sig"))))
safe=[r for r in rows if allowed(r)]
genres=["hiphop","classical"]
# Only dataset's existing artist-disjoint splits, never silently reshuffle test.
selected=[]
for genre in genres:
    train=[r for r in safe if r["genre"]==genre and r["split"]=="train"]
    test=[r for r in safe if r["genre"]==genre and r["split"]=="test"]
    if len(train)<8 or len(test)<2:
        raise SystemExit("Insufficient licensed/artist-disjoint examples for "+genre)
    # Prefer varied artists even where metadata contains multiple songs per artist.
    used=set()
    for record in train:
        if record["artist_id"] in used:continue
        selected.append(record);used.add(record["artist_id"])
        if len(used)==8:break
    if len(used)<5:raise SystemExit("Insufficient distinct artists")
    selected.extend(test[:2])
audit={"source":"gclef-cmu/freetzan","phase":"licensed-real-audio-pilot",
    "warning":"Genre metadata is uploader supplied and noisy; mood labels unavailable. No production model released.",
    "sample_count":len(selected),"samples":[],"status":"incomplete"}
out=ROOT/"audit-report.json"
out.write_text(json.dumps(audit,indent=2))
# The existing deterministic audio DSP is Node, so call it directly.
node_script="""
import fs from 'node:fs';
import {analyzePcm16} from './workers/media/src/music-features.mjs';
import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';
const buffer=fs.readFileSync(process.argv[1]);
const timing=analyzePcm16(buffer,11025);
const descriptor=extractAudioDescriptor(buffer,11025,timing);
if(!descriptor)process.exit(3);
process.stdout.write(JSON.stringify(descriptor));
"""
features=[]
for i,row in enumerate(selected):
    mp3=request(row["path"],3*1024*1024)
    if len(mp3)<1000:raise ValueError("Invalid MP3 "+row["path"])
    sha=hashlib.sha256(mp3).hexdigest()
    ff=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-loglevel","error",
       "-i","pipe:0","-map","0:a:0","-t","30","-ac","1","-ar","11025","-f","s16le","pipe:1"],
       input=mp3,capture_output=True,timeout=25,check=True)
    if len(ff.stdout)>11025*2*31:raise ValueError("Decoded audio exceeds 31s")
    raw=ROOT/f"sample-{i}.pcm"
    raw.write_bytes(ff.stdout)
    try:
       p=subprocess.run(["node","--input-type=module","-e",node_script,str(raw)],
          capture_output=True,text=True,timeout=25,check=True)
       descriptor=json.loads(p.stdout)
    finally:raw.unlink(missing_ok=True)
    features.append({"id":row["track_id"],"artistId":row["artist_id"],"genreSlug":row["genre"],
       "descriptor":descriptor,"split":row["split"],"source":row["track_url"],
       "license":row["license"],"license_url":row["license_url"],"sha256":sha})
    audit["samples"].append({"id":row["track_id"],"genre":row["genre"],"split":row["split"],
       "license":row["license"],"sha256":sha})
    print(f"Extracted real audio {i+1}/{len(selected)}: {row['genre']} {row['split']} {row['track_id']}",flush=True)
# No rights/artist-review flags are fabricated. The candidate is intentionally NOT
# passed to trainAcousticModel's release validator or saved as a deployable model.
# Research-only comparator measures how acoustic descriptors behave on unseen artists.
train=[{k:v for k,v in f.items() if k not in ("split","source","license","license_url","sha256")}
       | {"moodSlugs": []} for f in features if f["split"]=="train"]
test=[f for f in features if f["split"]=="test"]
inputpath=ROOT/"pilot-descriptors.json"
inputpath.write_text(json.dumps({"train":train,"test":test}))
# Save a reproducible experimental descriptor index, NOT a deployable model.
# Explicitly marked invalid for suggestAcousticTags() release gating.
candidate={
  "schemaVersion":2,
  "source":"freetzan-uploader-genre-research-only",
  "genreLabels":genres,
  "moodLabels":[],
  "examples":train,
  "trainingDiagnostics":{"realAudioTracks":len(train),"genreClasses":len(genres),"moodGroundTruth":False},
  "heldoutValidation":{"passed":False,"metrics":{"coverage":0,"precision":0,
     "macroRecall":0,"moodPrecision":0,"moodRecall":0}},
  "deploymentProhibited":True,
  "reason":"Limited artist-disjoint heldout set and missing independently reviewed mood ground truth."
}
(ROOT/"research-only-candidate.json").write_text(json.dumps(candidate,indent=2))
measure="""
import fs from 'node:fs';
import {predictAcousticTags} from './workers/media/src/acoustic-tag-classifier.mjs';
const data=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));
const model={schemaVersion:2,examples:data.train};
const results=data.test.map(item=>{
 const guess=predictAcousticTags(item.descriptor,model);
 return {trackId:item.id,genre:item.genreSlug,predicted:guess?.genreSlug??null,
   correct:guess?.genreSlug===item.genreSlug,abstained:!guess};
});
const covered=results.filter(r=>!r.abstained);
console.log(JSON.stringify({results,coverage:covered.length/results.length,
 accuracyOnCovered:covered.length?covered.filter(r=>r.correct).length/covered.length:null},null,2));
"""
p=subprocess.run(["node","--input-type=module","-e",measure,str(inputpath)],
    capture_output=True,text=True,check=True,timeout=20)
audit["pilot"]=json.loads(p.stdout)
audit["status"]="completed_research_only"
audit["rights"]="Individual license and source URLs retained in sample metadata; raw audio not retained."
audit["gates"]="Insufficient independent test examples for production release. Mood ground truth absent."
out.write_text(json.dumps(audit,indent=2))
inputpath.unlink(missing_ok=True)
print("RESEARCH PILOT:",json.dumps({k:v for k,v in audit.items() if k!="samples"},indent=2))
