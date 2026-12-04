#!/usr/bin/env python3
"""Consolidate independently rights-filtered candidate tracks; no raw audio."""
import collections,json,pathlib
base=pathlib.Path("artifacts")
initial=base/"fma-first-3000"/"licensed-musical-tracks.json"
if not initial.exists():raise SystemExit("Missing original rights manifest")
rows=json.loads(initial.read_text())
shard_paths=sorted((base/"fma-later-shards").glob("*/manifest.json"))
if len(shard_paths)!=3:
    raise SystemExit("Expected three independently complete shard manifests")
seen={r["offset"] for r in rows}
for path in shard_paths:
    part=json.loads(path.read_text())
    for r in part:
        if r["offset"] in seen:raise SystemExit("Duplicate FMA source index")
        seen.add(r["offset"]);rows.append(r)
counts=collections.Counter(g for r in rows for g in r["genres"])
artists={g:len({r["artistKey"] for r in rows if g in r["genres"]}) for g in counts}
eligible=[g for g,count in counts.items() if count>=20 and artists[g]>=8]
report={"corpus":"FMA small","scope":"metadata candidate curation only",
        "sourceRowsExamined":7920,"candidateTracks":len(rows),
        "candidateGenres":dict(counts.most_common()),
        "distinctArtistsByGenre":artists,"genresWith20TracksAnd8Artists":sorted(eligible),
        "productionApproved":False,
        "warning":"Permission flags and CC-BY/CC0 license metadata require final original-recording provenance review."}
output=base/"oddio-fma-combined";output.mkdir(parents=True,exist_ok=True)
(output/"genre-candidates.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(output/"genre-summary.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
print("FULL_FMA_SUMMARY:",json.dumps(report,ensure_ascii=False,indent=2),flush=True)
