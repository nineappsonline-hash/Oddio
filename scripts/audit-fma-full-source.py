#!/usr/bin/env python3
"""Inspect commercial permissions and artist diversity on the FULL FMA dataset.
Metadata-only discovery, NO bulk audio downloads, no permission inference
from dataset-level licenses.
"""
import collections,json,pathlib,time,urllib.parse,urllib.request
API="https://datasets-server.huggingface.co"
DATASET="benjamin-paine/free-music-archive-full"
OUT=pathlib.Path("artifacts/oddio-fma-full-probe");OUT.mkdir(parents=True,exist_ok=True)
def fetch(endpoint,params):
  url=API+endpoint+"?"+urllib.parse.urlencode(params)
  for attempt in range(4):
    try:
      req=urllib.request.Request(url,headers={"User-Agent":"Oddio-FMA-Full-License-Audit/1.0"})
      with urllib.request.urlopen(req,timeout=40) as r:
        return json.loads(r.read(8*1024*1024))
    except Exception as e:
      if attempt==3:raise
      time.sleep(3*(attempt+1) if "429" not in str(e) else 18*(attempt+1))
report={"dataset":DATASET,"verifiedCommercialTracks":0,
  "candidateOnly":True,"audioDownloaded":False,"sourceMetadata":{},
  "estimatedFullGenreCountsNotClaimed":True}
try:
  splits=fetch("/splits",{"dataset":DATASET})["splits"]
  report["splits"]=[{"config":s.get("config"),"split":s.get("split"),"rows":s.get("num_rows")} for s in splits]
  config=splits[0]["config"];split=splits[0]["split"]
  info=fetch("/first-rows",{"dataset":DATASET,"config":config,"split":split})
  types={x["name"]:x["type"] for x in info["features"]}
  report["fields"]=list(types)
  licenses=types["license"]["names"]
  genres=types["genres"]["feature"]["names"]
  allowed={i for i,n in enumerate(licenses) if n.startswith("CC-BY ") or n.startswith("CC0 ")}
  samples=[]
  for offset in (0,5000,20000,45000,70000,100000):
    try:
      page=fetch("/rows",{"dataset":DATASET,"config":config,"split":split,
          "offset":offset,"length":10})
      samples.extend(page.get("rows",[]))
    except Exception as exc:
      report.setdefault("offsetErrors",[]).append({"offset":offset,"reason":str(exc)[:160]})
  genre_counter=collections.Counter();artist_groups=collections.defaultdict(set)
  qualifying=[]
  for item in samples:
    r=item["row"]
    lic=r.get("license")
    if type(lic)!=int or lic not in allowed or r.get("allow_commercial_use")!=1 or r.get("allow_derivatives")!=1:
      continue
    artist=(r.get("artist") or "").strip().casefold()
    labels=[genres[g] for g in r.get("genres") or []
      if type(g)==int and 0<=g<len(genres) and genres[g] not in ("Field Recordings","Unclassifiable")]
    if not artist or not labels:continue
    for g in labels:genre_counter[g]+=1;artist_groups[g].add(artist)
    qualifying.append({"index":item["row_idx"],"license":licenses[lic],"genres":labels,
       "artist":artist,"title":str(r.get("title",""))[:100]})
  report.update({"status":"sampled","sampledRows":len(samples),
   "candidateCount":len(qualifying),
   "genreCountsInSample":dict(genre_counter.most_common()),
   "artistDiversityInSample":{g:len(s) for g,s in artist_groups.items()},
   "candidates":qualifying,
   "rightsCaveat":"Individual original recording rights must be audited before commercial training."})
except Exception as exc:
  report.update({"status":"verification_failed","reason":type(exc).__name__+": "+str(exc)[:250]})
(OUT/"probe.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
print("FULL_FMA_PROBE:",json.dumps({k:v for k,v in report.items() if k!="candidates"},ensure_ascii=False,indent=2),flush=True)
if report["status"]!="sampled":raise SystemExit(1)
