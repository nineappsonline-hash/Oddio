#!/usr/bin/env python3
"""Audit FreeTZAN per-track licenses before fetching any training audio.
Produces a machine-readable allowlist; zero audio downloads during the audit.
"""
import collections,csv,io,json,urllib.request
from pathlib import Path

DATASET="gclef-cmu/freetzan"
REVISION="main"
URL=f"https://huggingface.co/datasets/{DATASET}/resolve/{REVISION}/metadata.csv"
HEADERS={"User-Agent":"Oddio-Licensing-Audit/1.0"}
req=urllib.request.Request(URL,headers=HEADERS)
with urllib.request.urlopen(req,timeout=60) as response:
    raw=response.read(4*1024*1024).decode("utf-8-sig")
rows=list(csv.DictReader(io.StringIO(raw)))
if not rows:raise SystemExit("No metadata downloaded")
required={"track_id","split","genre","artist_id","path","license","license_url","commercial_ok","derivatives_ok","track_url"}
if not required.issubset(rows[0]):raise SystemExit("Unexpected metadata columns: "+str(set(rows[0])))
def truth(s):return str(s).strip().lower() in ("true","1","yes")
def allowed(r):
    source=r["license_url"].lower()
    # Filter out NC and ND, and require a direct public license grant.
    return (truth(r["commercial_ok"]) and truth(r["derivatives_ok"]) and
      (("creativecommons.org/licenses/by/" in source) or
       ("creativecommons.org/publicdomain/zero/" in source) or
       ("creativecommons.org/publicdomain/mark/" in source)))
selected=[r for r in rows if allowed(r)]
counter=collections.Counter((r["split"],r["genre"]) for r in selected)
license_counter=collections.Counter(r["license"] for r in selected)
summary={"dataset":DATASET,"metadata_url":URL,"total":len(rows),
 "commercial_and_derivative_ok":len(selected),
 "splits_by_genre":{f"{split}/{genre}":n for (split,genre),n in sorted(counter.items())},
 "licenses":dict(license_counter),
 "distinct_artists":len({r["artist_id"] for r in selected}),
 "note":"Data source labels are noisy. Every track license must be verified. Not yet a trained classifier."}
out=Path("artifacts/oddio-acoustic-data")
out.mkdir(parents=True,exist_ok=True)
(out/"freetzan-license-audit.json").write_text(json.dumps(summary,indent=2,ensure_ascii=False))
(out/"commercial-allowlist.json").write_text(json.dumps(selected,indent=2,ensure_ascii=False))
print(json.dumps(summary,indent=2))
