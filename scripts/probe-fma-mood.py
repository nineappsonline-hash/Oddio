#!/usr/bin/env python3
"""Inspect CC0 mood+genre dataset API metadata; no audio is downloaded."""
import json,urllib.parse,urllib.request
from pathlib import Path
BASE="https://datasets-server.huggingface.co"
samples=[]
try:
  req=urllib.request.Request(BASE+"/splits?dataset=Reubencf/fma-labeled",headers={"User-Agent":"Oddio-Licensed-Mood-Research/1.0"})
  with urllib.request.urlopen(req,timeout=30) as response:
    splits=json.loads(response.read(1024*1024))
  configs=splits.get("splits",[])
  config=configs[0].get("config","default") if configs else "default"
  split=configs[0].get("split","train") if configs else "train"
  print("Available splits:",json.dumps(configs)[:2500],flush=True)
except Exception as e:
  config="default";split="train";print("Split lookup error:",repr(e),flush=True)
for i in (0,100,1000,5000):
 params=urllib.parse.urlencode({"dataset":"Reubencf/fma-labeled","config":config,"split":split,"offset":i,"length":5})
 url=BASE+"/rows?"+params
 try:
  request=urllib.request.Request(url,headers={"User-Agent":"Oddio-Licensed-Mood-Research/1.0"})
  with urllib.request.urlopen(request,timeout=30) as response:
   payload=json.loads(response.read(1024*1024))
  for entry in payload.get("rows",[]):
   row=entry.get("row",{})
   samples.append({"offset":i,"id":row.get("id"),"license":row.get("license"),
     "genre":row.get("genre"),"moods":row.get("mood"),
     "artist":row.get("artist"),
     "audio":str(row.get("audio",""))[:450],"track_url":row.get("track_url")})
 except Exception as e:
  samples.append({"offset":i,"error":type(e).__name__,"msg":str(e)[:200],"config":config,"split":split})
out=Path("artifacts/oddio-acoustic-data");out.mkdir(parents=True,exist_ok=True)
(out/"fma-mood-probe.json").write_text(json.dumps(samples,indent=2))
print(json.dumps(samples,indent=2))
