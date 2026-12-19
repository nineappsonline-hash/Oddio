# Oddio Mood Classification — Real Audio Benchmark (2026-12-04)

## Status

**Research-only. NOT validated or enabled for production.**

Dataset: [AImoclips](https://github.com/HunRotation/AImoclips), CC BY 4.0.
Audio: 10-second AI-generated music with aggregated human valence/arousal ratings.
Target: four emotional quadrants: positive/negative × energetic/calm.
Genres are **not** trained by this mood benchmark.

## Independent generator holdout

Suno and Udio clips are **never** used to select model settings or fit model examples.
Four held-out clips per quadrant: 16 final test clips.

Training examples come from AudioLDM2, MusicGen, Mustango, StableAudio.
A leave-one-generator-out evaluation **within training generators** chooses the
number of neighbours, weighting, power and decision margin.
The final holdout is evaluated once, not used for tuning.

## Measured results

| Approach                                              | Training clips | Held-out clips | Classified | Correct | Accuracy on all holdout | Precision on classified |
| ----------------------------------------------------- | -------------: | -------------: | ---------: | ------: | ----------------------: | ----------------------: |
| Previous label-vote baseline, 72-training comparison  |             72 |             16 |          4 |       1 |                   6.25% |                     25% |
| Continuous human valence/arousal k-NN                 |             72 |             16 |         16 |       7 |                  43.75% |                  43.75% |
| Previous label-vote baseline, 120-training comparison |            120 |             16 |          4 |       0 |                      0% |                      0% |
| Continuous human valence/arousal k-NN                 |            120 |             16 |         16 |       8 |                     50% |                     50% |

The earlier pilot using 40-training samples recorded 1/16 classified and 1/16
correct; its 6.25% coverage must **not** be confused with the newer same-holdout
comparisons.

120-training trial: source-model-disjoint internal validation = 65/120
(54.17%) and final holdout = 8/16 (50%). Holdout per-class recall:

- positive + energetic: 2/4 (50%)
- positive + calm: 3/4 (75%)
- negative + energetic: 1/4 (25%)
- negative + calm: 2/4 (50%)

## Interpreting the results

**Do not deploy**: final holdout has only 16 cases and accuracy is far below
the required standards. The added 48 training examples improved by one correct
prediction, which is well within small-test sampling uncertainty. AImoclips
does not sufficiently represent Arabic vocal music, commercial masters or
full-length tracks. Human emotion ratings vary between listeners.

## Concrete next technical priorities

1. Collect a substantially larger licensed and **human-rated** corpus,
   especially diverse real-world Arabic and English tracks, without silently
   repurposing artists' uploads for model training.
2. Upgrade music representation beyond the compact 14-value acoustic descriptor:
   evaluate properly licensed pretrained audio embeddings offline, and compare
   under generator- and artist-disjoint holdout.
3. Predict continuous valence/arousal with calibrated uncertainty; abstain on
   unknown or borderline music. Evaluate both axes independently, plus class
   precision, recall and coverage.
4. Hold out a large untouched final benchmark, containing distinct artists and
   recording sources. Re-test all genres/moods and sources before enabling.
5. Publish only a validated model through the existing
   `ODDIO_ACOUSTIC_MODEL_PATH` safeguards and explicit artist review flow.

## Reproduce

- Source downloader/audio descriptor: `scripts/train-aimoclips-mood.py`
- Generator-disjoint evaluator: `scripts/evaluate-mood-descriptors.mjs`
- GitHub Actions workflow: `.github/workflows/aimoclips-mood-pilot.yml`
- 72-train benchmark: https://github.com/nineappsonline-hash/Oddio/actions/runs/47326459068
- 120-train benchmark: https://github.com/nineappsonline-hash/Oddio/actions/runs/47326719992

Research artifacts are stored as workflow artifacts (temporary retention);
raw music samples are downloaded during runs and not committed.
