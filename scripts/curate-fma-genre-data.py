#!/usr/bin/env python3
"""Curate commercially reusable FMA tracks without downloading music.
Resolve class labels using official HF dataset features. Verify EVERY recording
has a CC BY or CC0 license plus affirmative commercial and derivative flags.
Do not silently include CC-NC, ND, CC-BY-SA or custom licenses.
"""
import collections,json,pathlib,time,urllib.parse,urllib.request,sys
BASE="https://datasets-server.huggingface.co"
DATASET="benjamin-paine/free-music-archive-small"
OUT=pathlib.Path("artifacts/oddio-fma-curation");OUT.mkdir(parents=True,exist_ok=True)
def get(endpoint,params):
 url=BASE+endpoint+"?"+urllib.parse.urlencode(params)
 req=urllib.request.Request(url,headers={"User-Agent":"Oddio-Music-Rights-Gated-Curation/1.0"})
 for attempt in range(4):
  try:
   with urllib.request.urlopen(req,timeout=55) as r: return json.loads(r.read(18*1024*1024))
  except Exception as exc:
   if attempt==3:raise
   if "429" in str(exc):time.sleep(12*(attempt+1))
   else:time.sleep(1+attempt)
splits=get("/splits",{"dataset":DATASET})["splits"]
config=splits[0]["config"];split=splits[0]["split"]
features=get("/first-rows",{"dataset":DATASET,"config":config,"split":split})["features"]
mapping={x["name"]:x.get("type") for x in features}
license_names=mapping["license"]["names"]
genre_names=mapping["genres"]["feature"]["names"]
allowed_licenses={i for i,name in enumerate(license_names) if name.startswith("CC-BY ") or name.startswith("CC0 ")}
invalid_genres={"Field Recordings","Unclassifiable","Banter","Audio Collage","Sound Collage","Spoken","Speech"}
row_count=3000
metadata=[]
seen_indices=set()
for offset in range(0,row_count,100):
 page=get("/rows",{"dataset":DATASET,"config":config,"split":split,"offset":offset,"length":100})
 rows=page.get("rows") or []
 for item in rows:
  idx=item["row_idx"];row=item["row"]
  if idx in seen_indices:continue
  seen_indices.add(idx)
  if row.get("allow_commercial_use")!=1 or row.get("allow_derivatives")!=1:continue
  lic=row.get("license")
  if type(lic)!=int or lic not in allowed_licenses:continue
  genre_ids=row.get("genres") or []
  genres=[genre_names[id] for id in genre_ids if type(id)==int and 0<=id<len(genre_names) and genre_names[id] not in invalid_genres]
  if not genres:continue
  name=(row.get("artist") or "").strip()
  if not name:continue
  metadata.append({"offset":idx,"title":(row.get("title") or "")[:160],
       "artist":name,"artistKey":name.casefold(),"genres":genres,
       "license":license_names[lic], "source":(row.get("url") or "")[:350],
       "language":row.get("language") or "unknown"})
 if offset%500==0:print("Audited",offset,"rows; licensed musical candidates",len(metadata),flush=True)
 time.sleep(.35)
counter=collections.Counter(g for row in metadata for g in row["genres"])
artist_counter={g:len({row["artistKey"] for row in metadata if g in row["genres"]}) for g in counter}
summary={"dataset":DATASET,"auditedRows":len(seen_indices),"candidateTracks":len(metadata),
 "totalDatasetRowsApproximately":7920,"auditScope":"first_3000_rows_only",
 "licenseClasses":sorted([license_names[i] for i in allowed_licenses]),
 "genreCounts":dict(counter.most_common()),
 "genreDistinctArtistCounts":artist_counter,
 "qualifyingGenres":sorted([g for g,n in counter.items() if n>=15 and artist_counter[g]>=8]),
 "note":"Candidate recordings: verify original song ownership and per-track license provenance before commercial model release."}
(OUT/"licensed-musical-tracks.json").write_text(json.dumps(metadata,ensure_ascii=False,indent=2))
(OUT/"curation-summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print("FMA_CURATED:",json.dumps(summary,ensure_ascii=False,indent=2),flush=True)
if len(seen_indices)<2900:sys.exit("Incomplete limited-scope audit")
