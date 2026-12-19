# Oddio: Offline acoustic Genre + Mood classifier (v2)

## State

The audio feature extractor, training script, held-out evaluation, production
feature pipeline, and artist-approval UI are implemented. **No model has been
trained, evaluated, approved, or enabled for production yet.** Until the release
gates pass, the worker returns no acoustic suggestion and a user can still
choose Genre/Mood manually.

The v2 system deliberately does not infer musical style from BPM alone and does
not confuse fingerprint similarity with genre similarity.

## Architecture

1. After a track is uploaded, the existing media worker decodes up to 90 seconds
   to bounded mono PCM using the already-installed FFmpeg executable.
2. `audio-descriptor.mjs` calculates a 14-value acoustic descriptor covering
   dynamics, spectral balance/brightness, rhythmic pulse and timbre.
3. `acoustic-tag-classifier.mjs` ranks independent, consented reviewed examples
   from a local model file. It declines uncertain results.
4. Only if a **separate artist-disjoint holdout** passes every genre and mood
   quality gate does the worker create a private suggestion.
5. Suggestions go to `audio_tag_suggestions` (service role only), not public
   track metadata. The artist reviews the proposed Genre/Mood in My Tracks and
   explicitly accepts. No proposal overwrites labels automatically.

## Building a model with owned or licensed audio

Dataset input is a JSON array with one record per local audio file. Every row
must contain these fields:

```json
{
  "id": "unique-track-id",
  "artistId": "artist-identifier",
  "audioPath": "./permissioned-audio/track.mp3",
  "genreSlug": "electronic",
  "moodSlugs": ["energetic"],
  "consent": true,
  "artistReviewed": true,
  "rightsBasis": "original_creator",
  "consentScope": "local_audio_feature_training",
  "consentRef": "permission-record-2026-001",
  "consentedAt": "2026-12-01T10:00:00Z"
}
```

Use at least 8 reviewed examples from 5 independent artists for **each**
Genre in the training cohort. The holdout must contain at least 4 tracks
from 4 **new** artists per Genre, and cover every trained Genre. Choose moods
that exist in the Oddio active Mood catalog. Do not use arbitrary artist
uploads as training data: training permission must be explicit and documented.

Training example (run on a trusted local machine with FFmpeg):

```bash
node scripts/train-acoustic-tags.mjs /private/training.json \
  --holdout /private/holdout.json \
  --output /private/oddio-acoustic-model-v2.json
```

Training fails without licensed/consented material or if artist-disjoint test
quality is inadequate. The model file is written with mode 0600 and `wx` so
it cannot overwrite a file. No audio is transmitted off-machine, although the
model does contain per-track descriptors and pseudonymous artist IDs. Protect
it as private model data.

## Release gates

- independent artist-disjoint holdout and no repeated track IDs
- > = 65% overall coverage (abstentions counted against coverage)
- > = 80% genre precision and >= 70% macro recall
- > = 50% recall **for each Genre**
- > = 70% mood precision and >= 60% mood recall
- nearest-neighbor consensus requires 3 separate artists; weak/out-of-domain
  matches return null

The synthetic unit tests prove software behavior only. They do **not** measure
real-world accuracy.

## Production enablement (only after passing gates)

1. Apply migration `20261204130000_acoustic_genre_mood_suggestions.sql`
   on the live Supabase project.
2. Supply the verified model file to the media-worker host through a secure,
   private filesystem mount.
3. Configure `ODDIO_ACOUSTIC_MODEL_PATH` to the file's absolute path on the
   **media worker**, not the Cloudflare Worker or browser. Do not commit the
   model or permission records.
4. Ensure the existing media-transcode queue worker is running.
5. Upload a consented test track and check the private suggestion, artist
   approval and genre/mood update. Check that unrecognized tracks abstain.

The alternative legacy fingerprint classifier remains compatible with older
validated models. The audio classification pipeline does not require a paid
API, but hosting a constantly running FFmpeg media worker may consume normal
infrastructure resources.

## UX expectations

The track upload form still asks the artist for a Genre until there is a
validated model. After the song has been processed, the artist may receive
a Genre + Mood proposal on the **My Tracks** screen and accept it. We do not
silently change a genre, invent a mood, or bypass moderation.
