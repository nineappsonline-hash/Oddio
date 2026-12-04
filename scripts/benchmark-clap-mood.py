#!/usr/bin/env python3
"""Oddio: REAL licensed pretrained CLAP embeddings vs 14-value DSP mood features.

Research only. AImoclips CC-BY-4.0, 10 second AI-generated music; the labels
are human-rated valence/arousal. Train/cross-validation uses AudioLDM2,
MusicGen, Mustango, StableAudio only. Suno/Udio entirely unseen holdout.
No audio or model committed, no production activation or user data.
"""
import csv,io,json,os,pathlib,random,subprocess,urllib.parse,urllib.request,hashlib
import numpy as np
import torch
from transformers import ClapModel, ClapProcessor

ROOT=pathlib.Path("artifacts/oddio-clap-benchmark");ROOT.mkdir(parents=True,exist_ok=True)
BASE="https://raw.githubusercontent.com/HunRotation/AImoclips/main/"
MODEL_ID="laion/clap-htsat-fused"
# Pinned revision for reproducibility. The Hugging Face model card declares Apache-2.0.
REVISION="365dea6ef167def6676140ed93bbc43f84dabb28"
TRAIN_MODELS={"MusicGen","Mustango","StableAudio","AudioLDM2"}
HOLD_MODELS={"Suno","Udio"}
LABELS=("positive_energetic","positive_calm","negative_energetic","negative_calm")
torch.set_num_threads(2)
def request(path,limit=2*1024*1024):
    req=urllib.request.Request(BASE+urllib.parse.quote(path,safe="/"),headers={"User-Agent":"Oddio-CLAP-Research/1.0"})
    with urllib.request.urlopen(req,timeout=45) as response: data=response.read(limit+1)
    if len(data)>limit:raise ValueError("Oversized asset: "+path)
    return data
def label(row):
    v=float(row["valence"]);a=float(row["arousal"])
    if min(abs(v-5),abs(a-5))<.55:return None
    return ("positive" if v>5 else "negative")+"_"+("energetic" if a>5 else "calm")
rows=list(csv.DictReader(io.StringIO(request("clips_metadata.csv").decode("utf-8-sig"))))
groups={k:[] for k in LABELS}
for row in rows:
    target=label(row)
    if target and row["model"] in TRAIN_MODELS|HOLD_MODELS and int(row["num_annotators"])>=4:
        groups[target].append(row)
rng=random.Random(7)
samples=[]
for group,items in groups.items():
    training=[row for row in items if row["model"] in TRAIN_MODELS]
    heldout=[row for row in items if row["model"] in HOLD_MODELS]
    rng.shuffle(training);rng.shuffle(heldout)
    if len(training)<12 or len(heldout)<4:raise ValueError("Insufficient samples: "+group)
    samples += [(row,"train") for row in training[:12]]
    samples += [(row,"holdout") for row in heldout[:4]]
print("Samples",len(samples),"training",len([s for s in samples if s[1]=="train"]),flush=True)

print("Loading pinned LAION CLAP weights on CPU",MODEL_ID,REVISION,flush=True)
model=ClapModel.from_pretrained(MODEL_ID,revision=REVISION).eval()
processor=ClapProcessor.from_pretrained(MODEL_ID,revision=REVISION)
def acoustic_descriptor(pcm):
    js="""import fs from 'node:fs';import {analyzePcm16} from './workers/media/src/music-features.mjs';import {extractAudioDescriptor} from './workers/media/src/audio-descriptor.mjs';const pcm=fs.readFileSync(process.argv[1]);process.stdout.write(JSON.stringify(extractAudioDescriptor(pcm,11025,analyzePcm16(pcm,11025))));"""
    temp=ROOT/"sample.pcm";temp.write_bytes(pcm)
    try:
        output=subprocess.run(["node","--input-type=module","-e",js,str(temp)],check=True,
            capture_output=True,text=True,timeout=15)
        obj=json.loads(output.stdout)
        if not obj:raise ValueError("No descriptor")
        return obj["values"]
    finally:temp.unlink(missing_ok=True)
def decode(raw,rate,format):
    p=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-loglevel","error","-i","pipe:0",
        "-map","0:a:0","-t","10","-ac","1","-ar",str(rate),"-f",format,"pipe:1"],
        input=raw,check=True,capture_output=True,timeout=30)
    return p.stdout
entries=[]
for index,(row,split) in enumerate(samples):
    fname=row["audio_file"].replace("_crop.wav",".wav")
    path="music_clips/"+row["model"]+"/"+fname
    raw=request(path)
    wav=decode(raw,48000,"f32le")
    audio=np.frombuffer(wav,dtype="<f4").copy()
    audio=np.nan_to_num(audio,nan=0,posinf=0,neginf=0)
    if len(audio)<48000*8:raise ValueError("Short audio")
    with torch.inference_mode():
        inp=processor(audios=audio,sampling_rate=48000,return_tensors="pt")
        embedding=model.get_audio_features(**inp)
        if hasattr(embedding,"pooler_output"):embedding=embedding.pooler_output
        if not isinstance(embedding,torch.Tensor):raise TypeError("Unexpected CLAP output type")
        embedding=embedding.detach().cpu().float().flatten().numpy()
    if not np.isfinite(embedding).all():raise ValueError("Nonfinite embedding")
    embed=embedding/np.maximum(np.linalg.norm(embedding),1e-12)
    pcm16=decode(raw,11025,"s16le")
    descriptor=acoustic_descriptor(pcm16)
    entries.append({"id":row["index"],"model":row["model"],"split":split,
        "label":label(row),"valence":float(row["valence"]),"arousal":float(row["arousal"]),
        "audioEmbedding":embed.round(6).tolist(),"descriptor":{"version":2,"sampleRate":11025,
           "analyzedSeconds":10,"values":descriptor},
        "attribution":"AImoclips (HunRotation), CC BY 4.0","audioSha256":hashlib.sha256(raw).hexdigest()})
    if (index+1)%8==0:print("Processed",index+1,"/",len(samples),"real audio clips",flush=True)
dataset={"source":"HunRotation/AImoclips","sourceLicense":"CC BY 4.0","checkpoint":MODEL_ID,
    "checkpointRevision":REVISION,"checkpointLicense":"Apache-2.0",
    "note":"Research only. Includes 10s AI-generated music with human valence/arousal ratings.",
    "train":[row for row in entries if row["split"]=="train"],
    "holdout":[row for row in entries if row["split"]=="holdout"]}
jsonpath=ROOT/"clap-descriptors.json"
jsonpath.write_text(json.dumps(dataset))
benchmark=subprocess.run(["node","scripts/compare-clap-mood.mjs",str(jsonpath)],
    text=True,capture_output=True,timeout=60,check=True)
report=json.loads(benchmark.stdout)
report.update({"model":MODEL_ID,"revision":REVISION,"checkpointLicense":"Apache-2.0",
   "dataLicense":"CC BY 4.0","data":"AImoclips 10-second music, human emotion ratings",
   "productionApproved":False,"train":len(dataset["train"]),"holdout":len(dataset["holdout"])})
(ROOT/"comparison-report.json").write_text(json.dumps(report,indent=2))
# Avoid archiving per-clip embeddings unless explicit dataset governance approval.
jsonpath.unlink(missing_ok=True)
print("CLAP_COMPARISON:",json.dumps(report,indent=2),flush=True)
