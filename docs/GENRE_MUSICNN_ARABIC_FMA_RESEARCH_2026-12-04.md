# Oddio — music-specialized Genre embeddings and real-music dataset audit (2026-12-04)

**Status: research only. Production model NOT trained, approved, enabled or deployed.**

## Completed empirical genre test (licensed real music)

Using source `gclef-cmu/freetzan` with individual commercial and derivative permission
and either CC-BY or CC0 source URLs, evaluated **MusicNN** embeddings
against Oddio's 14-value acoustic DSP descriptor:

| Metric                                |                 DSP |             MusicNN |
| ------------------------------------- | ------------------: | ------------------: |
| Training tracks                       |                  16 |                  16 |
| Artist-disjoint heldout tracks        |                   4 |                   4 |
| Classes                               | Hip-Hop / Classical | Hip-Hop / Classical |
| Training-only leave-one-artist-out CV |               14/16 |               14/16 |
| Final holdout correct                 |                 2/4 |                 4/4 |
| Final holdout accuracy                |                 50% |                100% |

**Caution:** 4/4 on two widely separated genres is not evidence of a general
100% genre classifier. More classes, thousands of rights-cleared recordings and
larger independent tests are necessary. MusicNN checkpoint card states Apache-2.0,
but the checkpoint contains converted weights from earlier upstream models.
Their underlying commercial permissions require further provenance review.

- Workflow: https://github.com/nineappsonline-hash/Oddio/actions/runs/47329429840
- Experiment: `scripts/benchmark-musicnn-genre.py`
- Workflow config: `.github/workflows/musicnn-genre-benchmark.yml`
- No audio or pretrained model weights are committed.

## FMA real music genre corpus — commercially eligible sample

FMA small contains approximately 8,000 audio tracks. Unlike the AImoclips
emotion benchmark, FMA consists of real music recordings and has genre and
artist labels.

The initial audit sampled 320 tracks across the full corpus and found **55
potential candidates** with positive integer-coded commercial and derivative
permissions. Important: this is **not** 55 fully cleared tracks. The source
publishes a per-track license enum, and a separate conservative curation
script is required to retain **only CC-BY or CC0** in addition to explicit
commercial/derivative flags.

The first attempt to scan all ~8,000 records stopped after ~3,000 records with
HTTP 429 rate limiting; at that point it had identified 220 conservatively
licensed musical candidates. The bounded **3,000-row rights audit completed successfully**. It found
**211 candidate musical tracks** after excluding CC-NC, CC-ND, share-alike,
custom licenses, field recordings and unclassifiable audio. Candidates are
distributed across Electronic (45), Hip-Hop (40), Experimental (26),
Techno (21), Experimental Pop (17), etc. **Artist diversity is very weak**:
Electronic and Hip-Hop each have only 7 distinct artists; Techno 1.
**No genre met the strict initial minimum of 8 artists and 15 tracks.**
This is a data-quality blocker, NOT a successful training corpus. Each
candidate also needs final recording-level rights verification.

- [Successful 3,000-row curation](https://github.com/nineappsonline-hash/Oddio/actions/runs/47330698282)
- 211-track candidate metadata saved in workflow artifacts for 14 days.

- Sampled source audit:
  https://github.com/nineappsonline-hash/Oddio/actions/runs/47329554956
- Curation script: `scripts/curate-fma-genre-data.py`
- Curation workflow: `.github/workflows/curate-fma-genre-data.yml`

## Arabic music source

YMGD is a 2026 Yemeni genre dataset (1,150 30-second tracks, 5 expert-labeled
genres) at https://doi.org/10.5281/zenodo.19543208.
The deposit metadata states CC-BY 4.0, but it consists of a ~6.34 GB ZIP of
pre-existing sound recordings. Before using it to build a commercial Oddio
model, verify that sound recording rights and training rights are actually
covered by the depositor's license grant. **Not downloaded or trained.**

- License probe: https://github.com/nineappsonline-hash/Oddio/actions/runs/47329504096
- Audit: `scripts/audit-arabic-music-rights.py`

## Next release gate (do not bypass)

1. Curate independently licensed songs with evidence for each recording,
   including Arabic and English music; exclude NC and ND recordings.
2. Split by original artist (and near duplicates), not by random audio slice.
3. Expand to all relevant Oddio genre classes, including similar Arabic genres.
4. Evaluate MusicNN vs DSP on a sufficiently large untouched test, with per-genre
   precision/recall and source language breakdown; perform training model
   permission audit.
5. Mood must pass **separate** human-labeled valence/arousal evaluations.
6. Keep artist review and abstention, do not overwrite tags automatically.

The website currently retains the manual genre/mood workflow and does not run
this experimental model on user uploads. The model comparison was performed
in isolated GitHub Actions with no production credentials.

## Expanded FMA audit — complete (7,916 actual source rows)

The original ~7,920-row count was an approximation; the dataset has **7,916**
accessible rows. We scanned the full range by three independently verified
shards, resolving license-class names from the source schema rather than
mistaking numeric class IDs for permission. Result: **884 candidate recordings**
whose metadata declares CC BY or CC0 and positive commercial + derivative flags.
No audio was downloaded for this full-corpus audit.

| Genre        | Candidate recordings | Distinct artists |
| ------------ | -------------------: | ---------------: |
| Hip-Hop      |                  169 |               24 |
| Electronic   |                  123 |               36 |
| Rap          |                  102 |               11 |
| Experimental |                   48 |               22 |
| Rock         |                   40 |               11 |
| Folk         |                   76 |               10 |

**Ten classes** had at least twenty candidate recordings and eight distinct
artists. Per-track provenance and original recording rights still require
independent validation before commercial model deployment.

- [Successful full-corpus audit](https://github.com/nineappsonline-hash/Oddio/actions/runs/47333050910)
- `scripts/curate-fma-shard.py` and `scripts/summarize-fma-shards.py`
- `.github/workflows/expand-fma-genre-corpus.yml`

## Expanded artist-disjoint acoustic experiment

We then used the larger candidate pool to run the pretrained MusicNN
embedding extractor and a supervised linear genre head, compared against
Oddio's compact DSP descriptor. Genres evaluated: Electronic, Hip-Hop,
Experimental.

**Important:** Artists selected for final evaluation are newly discovered
in the latter part of the FMA dataset; none are from the previous first-3,000
sample. Hyperparameters were selected on the training artists without looking
at the new evaluation cohort.

- Training tracks: **61** by **41** distinct artists.
- Test tracks: **13** by **9** other artists.
- Train-only leave-one-artist-out validation: DSP linear **36/61 = 59.0%**;
  MusicNN linear **43/61 = 70.5%**.
- Fresh test: DSP linear **5/13 = 38.5%**;
  MusicNN linear **6/13 = 46.2%**.

On the MusicNN linear holdout: Electronic **2/4**, Hip-Hop **1/5**,
Experimental **3/4**. Confidence and per-genre recall are inadequate for
auto-tagging on Oddio. The sample size is still too small to estimate
real-world genre reliability.

- [Completed expanded benchmark](https://github.com/nineappsonline-hash/Oddio/actions/runs/47333331915)
- `scripts/benchmark-fma-expanded.py`
- `.github/workflows/fma-expanded-benchmark.yml`

## Corrected evaluation weakness

The original nearest-neighbor experiment allowed **k=1**, which made the
neighbor vote-share confidence appear to be 100% even when the track was not
similar to the reference. We changed the comparison to k >= 3 and evaluated
supervised, class-balanced logistic regression. This removed an artificial
certainty mechanism, but **did not improve test accuracy enough**.

## Go/no-go decision — December 4, 2026

**NO-GO for production auto Genre/Mood tagging.** Neither the original model
nor the pretrained music embedding model has met the established accuracy and
coverage gates. Mood remains separately blocked by the AImoclips results and
lack of human-reviewed Arabic/English full-song labels.

The next technical bottleneck is a larger, genuinely genre-reviewed, rights
cleared corpus covering many artists and related genres, plus a **new**
artist-disjoint holdout. Reusing these thirteen test clips for further tuning
would bias any release estimate. MusicNN pretrained weight provenance must
also be fully licensed before any commercial deployment.

Do not scrape restricted recordings or infer a commercial grant from a CC
license on collection metadata alone. Current manual artist-selected Genre/Mood
remain the authoritative tags.

## FMA Full source feasibility (additional metadata-only research)

A larger source was identified, `benjamin-paine/free-music-archive-full`,
describing roughly 106,000 real music recordings. We attempted a metadata-only
rights audit without downloading copyrighted audio. The Hugging Face dataset
server returned **HTTP 501 Not Implemented** when requesting the feature
metadata for this large dataset; consequently **zero FMA Full tracks were
qualified, downloaded, or used for training**.

- [FMA Full source probe and explicit failure](https://github.com/nineappsonline-hash/Oddio/actions/runs/47334448708)
- `scripts/audit-fma-full-source.py`
- Future expansion requires a supported metadata export or an official
  license index, with per-track recording rights verification. A collection
  license does not automatically license underlying sound recordings.
