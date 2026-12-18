# Oddio Genre Classification — Artist-Independent Consensus (2026-12-04)

**Research only. Genre/Mood acoustic models are NOT approved for live automatic publishing.**

## What was changed

1. The existing acoustic classifier now selects **at most one nearest track from
   each independent artist** to reduce false genre consensus from multiple near-
   duplicate tracks by one artist. This affects experimental v2 classifier
   suggestions only; it doesn't bypass the model's heldout quality gate.
2. Implemented regression test for same-artist duplicate tracks.
3. Added `scripts/genre-release-readiness.mjs` and CI tests; these calculate a
   95% Wilson lower confidence bound on heldout precision, require an
   artist-disjoint sample and check independently verified recording and model
   rights. A 4/4 pilot is explicitly rejected.
4. Added new FMA MusicNN vs DSP research benchmark using the independently
   audited **CC-BY/CC0 and commercially permitted** candidate manifest.
   The evaluation uses _one nearest track per artist_, at least 3 neighbors
   and thresholds selected without looking at the final test.

## Latest real-audio benchmark

Dataset: FMA / 24 actual recordings; 20 training recordings from **10
independent artists**, 4 test recordings from **4 other artists**.
Genre classes: Electronic and Hip-Hop.

| Method                                             | Correct / test |     Test coverage | Precision on covered | Total correct |
| -------------------------------------------------- | -------------: | ----------------: | -------------------: | ------------: |
| DSP with artist-independent neighbor agreement     |          1 / 4 |      50% (2 of 4) |         50% (1 of 2) |           25% |
| MusicNN with artist-independent neighbor agreement |      **3 / 4** | **100% (4 of 4)** |     **75% (3 of 4)** |       **75%** |

These numbers are only descriptive; with four unseen tracks, uncertainty is
far too large for operational use. In a separate **larger** FMA multi-genre
benchmark (61 training / 13 artist-disjoint test, three genres), MusicNN
was only 46.15% correct. This invalidates broad inference from small
two-genre pilots.

Further complications:

- Track-level license metadata is checked before downloads, but upstream
  commercial rights for converted MusicNN weights still require verification.
- Genre labels in FMA are noisy and the number of distinct artists is limited.
- These are **not** Arabic-music or Mood classification evaluations.
- The 4-track holdout has been inspected in several experiments, so cannot be
  called untouched for future model selection.

## Reproduce / inspect GitHub Actions

- FMA two-genre MusicNN vs DSP run (artist consensus):
  https://github.com/nineappsonline-hash/Oddio/actions/runs/47334982216
- Expanded 3-genre FMA run, more reliable reality check:
  https://github.com/nineappsonline-hash/Oddio/actions/runs/47333331915
- CI regression for permissioned acoustic model:
  https://github.com/nineappsonline-hash/Oddio/actions/runs/47335146533
- CI independent release gates:
  https://github.com/nineappsonline-hash/Oddio/actions/runs/47334154296

## Release decision

Keep the current manual genre/mood process and artist review workflow.
To consider a live suggestion-only beta, build independent artist- and
near-duplicate separated validation with **at least 4 genres, 30 test
tracks and 10 test artists per genre** and adequate confidence-bounded
precision and coverage. Test Arabic genres separately. The model must
abstain when uncertain. Do not auto-apply labels or claim calibrated
probabilities from uncalibrated kNN vote shares.

## Consent and source restrictions

No user uploads were taken for training. The research scripts process
per-track CC BY/CC0 FMA clips with commercial and derivative flags, and
do not archive raw MP3 or trained weights. Training on Oddio artist
uploads would require separate, explicit, informed training permission.
