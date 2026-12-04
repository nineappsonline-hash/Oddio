#!/usr/bin/env python3
"""Audit remaining FMA small metadata in small bounded shards, no audio downloads.

A dataset license does NOT clear every recording. Filter integer-coded license
enum to CC BY or CC0, and require commercial+derivative permission.
"""
import collections,json,os,pathlib,time,urllib.parse,urllib.request,sys
DATASET="benjamin-paine/free-music-archive-small"
API="https://datasets-server.huggingface.co"
START=int(os.environ.get("FMA_START","3000"))
END=int(os.environ.get("FMA_END","5000"))
if START<0 or END>7916 or START>=END or END-START>2200:
    raise SystemExit("Invalid bounded shard")
OUT=pathlib.Path("artifacts/fma-shard-"+str(START));OUT.mkdir(parents=True,exist_ok=True)
def fetch(path,params):
    url=API+path+"?"+urllib.parse.urlencode(params)
    for attempt in range(6):
        try:
            req=urllib.request.Request(url,headers={"User-Agent":"Oddio-Music-Research-License-Audit/1.0"})
            with urllib.request.urlopen(req,timeout=40) as r:
                return json.loads(r.read(15*1024*1024))
        except Exception as e:
            if attempt==5:raise
            time.sleep((12 if "429" in str(e) else 2)*(attempt+1))
splits=fetch("/splits",{"dataset":DATASET})["splits"]
config=splits[0]["config"];split=splits[0]["split"]
features=fetch("/first-rows",{"dataset":DATASET,"config":config,"split":split})["features"]
by_name={f["name"]:f["type"] for f in features}
licenses=by_name["license"]["names"]
genres=by_name["genres"]["feature"]["names"]
permitted={i for i,n in enumerate(licenses) if n.startswith("CC-BY ") or n.startswith("CC0 ")}
invalid={"Field Recordings","Unclassifiable","Banter","Audio Collage","Sound Collage","Spoken","Speech"}
tracks=[];seen=set()
for offset in range(START,END,100):
    batch=fetch("/rows",{"dataset":DATASET,"config":config,"split":split,
                         "offset":offset,"length":min(100,END-offset)})["rows"]
    for wrapped in batch:
        idx=wrapped["row_idx"];r=wrapped["row"]
        if idx in seen:raise RuntimeError("Duplicate source row")
        seen.add(idx)
        license_id=r.get("license")
        if (r.get("allow_commercial_use")!=1 or r.get("allow_derivatives")!=1 or
            type(license_id)!=int or license_id not in permitted):continue
        labels=[genres[g] for g in r.get("genres") or []
           if type(g)==int and 0<=g<len(genres) and genres[g] not in invalid]
        artist=(r.get("artist") or "").strip()
        if not labels or not artist:continue
        tracks.append({"offset":idx,"artist":artist,
          "artistKey":artist.casefold(),"title":(r.get("title") or "")[:160],
          "genres":labels,"license":licenses[license_id],
          "language":r.get("language") or "unknown"})
    if offset%500==START%500:
        print("SHARD_PROGRESS",START,offset,"reviewed",len(seen),"candidates",len(tracks),flush=True)
    time.sleep(.5)
if len(seen)!=END-START:raise RuntimeError("Missing rows in shard")
counts=collections.Counter(g for t in tracks for g in t["genres"])
summary={"dataset":DATASET,"start":START,"end":END,"reviewed":len(seen),
    "candidates":len(tracks),"genreCounts":dict(counts),
    "rightsLimit":"Candidate only; verify recording ownership and provenance before training commercially"}
(OUT/"manifest.json").write_text(json.dumps(tracks,ensure_ascii=False,indent=2))
(OUT/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print("SHARD_COMPLETED",json.dumps(summary,ensure_ascii=False),flush=True)
