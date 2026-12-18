# Oddio music-genre model research: expanded artist-disjoint evaluation

**Date:** 2026-12-04. **Status:** experimental; automatic classification NOT approved or active on production.

## Previous five-genre evaluation: complete

Rights-gated FMA metadata was used to download 88 actual recordings (78 training / 10 heldout) from independent artists, covering Electronic, Hip-Hop, Experimental, Rock and Folk.

| Model                                  | Correct on 10 heldout | Accuracy |
| -------------------------------------- | --------------------: | -------: |
| Oddio handcrafted 14-feature DSP kNN   |                  6/10 |      60% |
| MusicNN pretrained music embedding kNN |                  3/10 |      30% |
| DSP logistic regression                |                  3/10 |      30% |
| MusicNN logistic regression            |                  4/10 |      40% |

This evaluation is far too small to support release, and cannot be considered a fresh holdout after analysis.

Source: https://github.com/nineappsonline-hash/Oddio/actions/runs/47337019440

## Larger evaluation cohort: successfully planned

- 884 candidate records in the rights-filtered FMA small metadata manifest (NOT a legal guarantee of original sound recording rights).
- **112 training tracks from 76 training artists.**
- **27 heldout tracks from 27 other artists.**
- Per-genre test counts: Electronic 9, Hip-Hop 6, Experimental 6, Rock 3, Folk 3.
- Train/test artist overlap is prevented; exact source rows, permissions, license type, label and duplicate audio hash are re-verified in the real-audio pipeline.

Cohort plan and downloadable report:
https://github.com/nineappsonline-hash/Oddio/actions/runs/47339900210

## New real-audio tests

1. **CLAP vs DSP** on precisely the previous 88-recording cohort, for a paired exploratory embedding comparison. CLAP audio input is first 10s while DSP uses first 28s; this difference must be accounted for when interpreting accuracy. Checkpoint `laion/clap-htsat-fused` Apache-2.0 model card, pinned revision. New script `scripts/benchmark-fma-clap-genre.py`, workflow:
   https://github.com/nineappsonline-hash/Oddio/actions/runs/47339836069
2. **139-recording DSP regression** with grouped artist-disjoint five-fold cross-validation for C/threshold selection and a heldout set of 27 songs. Script `scripts/benchmark-fma-bigger-dsp.py`, workflow:
   https://github.com/nineappsonline-hash/Oddio/actions/runs/47340078156

**No inference scores should be presented as final until the GitHub Actions runs have completed successfully.**

## Verified Arabic source limitations

FMA's rights-filtered regional candidates yield 23 records, with 19 labels `Middle East` belonging to only one artist and unknown recording languages. FMA does not supply reliable human-reviewed labels for Shaabi, Mahraganat and Arabic Pop.

Arabic-specific candidate audit:
https://github.com/nineappsonline-hash/Oddio/actions/runs/47340188079

The YMGD source, for example, covers 1,150 expert-genre-labelled Yemeni music clips, but its recordings were collected from publicly available sources; the source license is **not sufficient by itself** to prove sound recording owners licensed every clip for commercial model training. Do not train on these files until recording-specific rights have been verified.

## Production and validity blockers

- Even 27 heldout recordings is far below the target of 30 per genre / 10 independent artists per genre for stringent release validation.
- FMA genre tags are noisy, may be multi-label and Artist ID is a string; artist alias/near-duplicate detection is not yet fully done.
- No reviewed Arabic song dataset with proved sound-recording rights and no real-world mood dataset meeting precision requirements.
- Checkpoint and any upstream pretrained weights require separate commercial-rights review.
- No production model weights or audio have been published, and no user uploads were used for training.
- Keep manual/artist-review classification and fail-closed model gates on Oddio until validation is complete.
