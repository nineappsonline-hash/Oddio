#!/usr/bin/env python3
"""Plan a larger artist-independent, balanced genre evaluation WITHOUT audio.

This is exploratory metadata planning only: no rights claim, no model scores.
Per-track raw rights must be rechecked on each audio fetch.
"""
import collections,json,pathlib,random
SOURCE=pathlib.Path("fma-licensed-manifest/genre-candidates.json")
OUT=pathlib.Path("artifacts/oddio-fma-holdout-plan");OUT.mkdir(parents=True,exist_ok=True)
if not SOURCE.is_file():raise SystemExit("Rights candidate manifest missing")
rows=json.loads(SOURCE.read_text())
GENRES=("Electronic","Hip-Hop","Experimental","Rock","Folk")
pools=collections.defaultdict(lambda:collections.defaultdict(list))
for row in rows:
    labels=[g for g in GENRES if g in row.get("genres",[])]
    if len(labels)!=1 or not str(row.get("license","")).startswith(("CC-BY ","CC0 ")):continue
    artist=row.get("artistKey","")
    if not artist:continue
    pools[labels[0]][artist].append(row)
# Avoid any artist appearing in the train set for another target genre.
artist_genres=collections.defaultdict(set)
for genre,groups in pools.items():
    for artist in groups:artist_genres[artist].add(genre)
rng=random.Random(20261204)
heldout_artists=set()
holdout_counts={}
for genre in GENRES:
    viable=[a for a in sorted(pools[genre]) if len(artist_genres[a])==1]
    # 25% of independent artists, but at least three per genre if available.
    n=min(max(3,round(.25*len(viable))),max(0,len(viable)-5))
    if n<3:raise SystemExit(f"Too few distinct artists for {genre}: {len(viable)}")
    rng.shuffle(viable)
    heldout_artists.update(viable[:n])
    holdout_counts[genre]=n
train=[];test=[]
for genre in GENRES:
    for artist,group in pools[genre].items():
        if artist in heldout_artists:
            # One song from each independent artist to avoid confidence inflation.
            if artist_genres[artist]=={genre}:
                test.append({"id":str(group[0]["offset"]),"artist":artist,"genre":genre,
                    "offset":group[0]["offset"],"license":group[0]["license"]})
        else:
            # Diversify artist contribution: at most two tracks/artist.
            for song in group[:2]:
                train.append({"id":str(song["offset"]),"artist":artist,"genre":genre,
                    "offset":song["offset"],"license":song["license"]})
if {x["artist"] for x in train}&{x["artist"] for x in test}:
    raise SystemExit("Cross-genre artist leakage")
if {x["id"] for x in train}&{x["id"] for x in test}:
    raise SystemExit("Track leakage")
summary={"researchOnly":True,"releaseApproved":False,
 "source":"FMA commercial-rights metadata candidates, not verified ownership",
 "tracksInManifest":len(rows),"classes":list(GENRES),
 "trainTracks":len(train),"testTracks":len(test),
 "trainArtists":len({x["artist"] for x in train}),
 "testArtists":len({x["artist"] for x in test}),
 "trainGenreCounts":dict(collections.Counter(x["genre"] for x in train)),
 "testGenreCounts":dict(collections.Counter(x["genre"] for x in test)),
 "testArtistsByGenre":holdout_counts,
 "limitations":"Metadata-only. FMA labels noisy, artists may use aliases, no acoustic duplicate detection, no Arabic/mood data, rights require provenance."}
(OUT/"plan.json").write_text(json.dumps(summary,indent=2))
(OUT/"cohort.json").write_text(json.dumps({"train":train,"test":test},indent=2))
print("INDEPENDENT_COHORT_PLAN:",json.dumps(summary,indent=2),flush=True)
