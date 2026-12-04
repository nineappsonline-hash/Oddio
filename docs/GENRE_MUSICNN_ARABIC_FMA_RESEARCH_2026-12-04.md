# Oddio — music-specialized Genre embeddings and real-music dataset audit (2026-12-04)

**Status: research only. Production model NOT trained, approved, enabled or deployed.**

## Completed empirical genre test (licensed real music)

Using source `gclef-cmu/freetzan` with individual commercial and derivative permission
and either CC-BY or CC0 source URLs, evaluated **MusicNN** embeddings
against Oddio's 14-value acoustic DSP descriptor:

| Metric | DSP | MusicNN |
|---|---:|---:|
| Training tracks | 16 | 16 |
| Artist-disjoint heldout tracks | 4 | 4 |
| Classes | Hip-Hop / Classical | Hip-Hop / Classical |
| Training-only leave-one-artist-out CV | 14/16 | 14/16 |
| Final holdout correct | 2/4 | 4/4 |
| Final holdout accuracy | 50% | 100% |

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
