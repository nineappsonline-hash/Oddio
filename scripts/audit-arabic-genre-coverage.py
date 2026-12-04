#!/usr/bin/env python3
"""Report Arabic-language and MENA genre coverage in rights-filtered FMA data.
Avoid misleading all 'Middle East' tracks as Arabic. No audio downloaded.
"""
import collections,json,pathlib
SRC=pathlib.Path("fma-licensed-manifest/genre-candidates.json")
if not SRC.is_file():raise SystemExit("Missing previously audited FMA manifest")
items=json.loads(SRC.read_text())
relevant={"Middle East","Arabic","Turkish","International"}
genres=collections.Counter();artists=collections.defaultdict(set)
locale=collections.Counter();candidate=[]
for row in items:
 labels=relevant.intersection(row.get("genres",[]))
 language=(row.get("language") or "").strip().casefold()
 if language in {"ar","ara","arabic","العربية"}:labels.add("arabic-language")
 if not labels:continue
 for g in labels:genres[g]+=1;artists[g].add(row.get("artistKey",""))
 locale[language or "unspecified"]+=1
 candidate.append({"id":row.get("offset"),"genres":row.get("genres"),
       "language":row.get("language"),"artist":row.get("artistKey"),
       "license":row.get("license")})
report={"source":"FMA small — previously CC BY/CC0 metadata filtered",
    "researchOnly":True,"arabicTrainingApproved":False,
    "candidateMenaTracks":len(candidate),"byGenre":dict(genres),
    "distinctArtistsByGenre":{key:len(value) for key,value in artists.items()},
    "languages":dict(locale),
    "limitation":"Regional genre != Arabic language. This corpus has no reliable Shaabi/Mahraganat/Arabic Pop reviewed labels. Artist permission and recording provenance not independently audited.",
    "decision":"Do not train or claim support for Arabic subgenres from FMA regional labels."}
out=pathlib.Path("artifacts/oddio-arabic-genre-coverage");out.mkdir(parents=True,exist_ok=True)
(out/"coverage.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
print("ARABIC_COVERAGE_AUDIT:",json.dumps(report,ensure_ascii=False,indent=2),flush=True)
