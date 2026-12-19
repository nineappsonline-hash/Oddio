# Oddio: Pretrained CLAP vs handcrafted audio features (2026-12-04)

**Status: Research-only; do not enable on production.**

## What was actually run

- Pretrained checkpoint: `laion/clap-htsat-fused` pinned at `365dea6ef167def6676140ed93bbc43f84dabb28`, with Apache-2.0 model-card license.
- Dataset: [HunRotation/AImoclips](https://github.com/HunRotation/AImoclips), CC BY 4.0. The source is **short AI-generated music** with aggregated **human** valence/arousal ratings; this does not validate full-length Arabic or English songs.
- 64 real 10-second clips: **48 training**, **16 final holdout**.
- Training music generators: MusicGen, Mustango, StableAudio, AudioLDM2. Untouched final holdout generators: Suno, Udio.
- Four emotional quadrants: positive/negative x energetic/calm; not genre classification.
- Compare original 14-element acoustic descriptor against pretrained CLAP embeddings. Choose k/power/abstention and DSP/CLAP mixing ratio using only **leave-one-generator-out validation on the 48 training clips**.

## Results

| Model                     | Cross-generator validation (48 samples) | Final holdout correct (16 clips) | Final accuracy | Coverage |
| ------------------------- | --------------------------------------: | -------------------------------: | -------------: | -------: |
| DSP acoustic descriptor   |                          27/48 = 56.25% |                         **9/16** |     **56.25%** |     100% |
| CLAP pretrained embedding |                          28/48 = 58.33% |                             8/16 |         50.00% |     100% |
| 25% CLAP / 75% DSP        |                          26/48 = 54.17% |                             9/16 |         56.25% |     100% |
| 50% CLAP / 50% DSP        |                          28/48 = 58.33% |                             9/16 |         56.25% |     100% |
| 75% CLAP / 25% DSP        |                          28/48 = 58.33% |                             8/16 |         50.00% |     100% |

**Result:** No pretrained/combined model beat the much cheaper DSP baseline on the independent test. The statistical uncertainty is extremely large with only 16 held-out clips. **No accuracy claim for production use**, and **no automatic genre/mood classifications enabled**.

## Source code & reproducibility

- `scripts/benchmark-clap-mood.py`: downloads individual licensed AImoclips files, computes CLAP embedding on CPU and DSP features, deletes temporary PCM and research descriptors after reporting.
- `scripts/compare-clap-mood.mjs`: compares DSP, CLAP and 3 fixed late-fusion ratios; selects hyperparameters using training-only cross-generator validation.
- `.github/workflows/clap-mood-benchmark.yml`: GitHub Actions CPU experiment, no paid inference API.
- [Embeddings comparison workflow](https://github.com/nineappsonline-hash/Oddio/actions/runs/47327858770)
- [Combined-model experiment workflow](https://github.com/nineappsonline-hash/Oddio/actions/runs/47328179878)

## Production decision

Do **not** attach CLAP inference to the live upload or transcoding pipeline. It needs extra model hosting and CPU time, and delivers no demonstrated holdout benefit.

## Priorities to improve actual reliability

1. Assemble larger rights-reviewed real-world Arabic/English music datasets with independently annotated genre and valence/arousal. Never reuse artist uploads for training absent explicit consent.
2. Keep final artist-/generator-disjoint holdout much bigger than 16, with separate per-genre/per-mood precision and coverage metrics.
3. Compare properly licensed music-specialized embeddings with common model architecture and controlled tuning. Include runtime and memory cost.
4. Calibrate uncertainty and abstention in a **separate validation set**. Do not select by peeking at final test.
5. Deploy only through Oddio's previously designed artist-review workflow after passing production quality gates.

This experiment's license information applies to the model and the published dataset as described by their publishers; it is not a legal warranty for every upstream training recording.
