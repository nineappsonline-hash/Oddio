/**
 * Portable, bounded acoustic descriptor for independent music genre/mood
 * classification. Values describe sound, NOT a genre/mood verdict.
 * PCM must be mono signed 16-bit, 11025 Hz, decoded from the uploaded track.
 * No network, paid API, or native ML runtime required.
 */
const HZ = [90, 150, 250, 400, 650, 1000, 1600, 2500, 3900];
const FRAME = 1024;
const HOP = 512;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const AUDIO_DESCRIPTOR_NAMES = Object.freeze([
  'log_rms',
  'dynamic_range',
  'zero_crossing',
  'low_band',
  'low_mid_band',
  'mid_band',
  'high_mid_band',
  'high_band',
  'spectral_brightness',
  'spectral_spread',
  'spectral_flux',
  'beat_pulse_strength',
  'tempo_normalized',
  'active_fraction',
]);

export function extractAudioDescriptor(pcm, sampleRate = 11025, timing = null) {
  if (!Buffer.isBuffer(pcm) || pcm.length % 2 || sampleRate < 8000 || sampleRate > 48000)
    throw new Error('Expected bounded PCM16 mono audio');
  const count = pcm.length / 2;
  if (count < 8 * sampleRate || count > 100 * sampleRate) return null;
  const coeff = HZ.map((f) => 2 * Math.cos((2 * Math.PI * f) / sampleRate));
  const bands = Array(HZ.length).fill(0);
  const energies = [],
    brightness = [],
    spreads = [],
    fluxes = [];
  let prior = null,
    zcr = 0,
    live = 0,
    total = 0,
    frames = 0;
  let previous = 0;
  // Sample approximately one-second of speech/music across the entire track:
  // a uniform stride caps CPU regardless of full track length.
  const stride = Math.max(1, Math.ceil((count - FRAME) / HOP / 420));
  for (let start = 0; start + FRAME < count; start += HOP * stride) {
    const q1 = new Float64Array(coeff.length),
      q2 = new Float64Array(coeff.length);
    let energy = 0,
      crossings = 0,
      prev = 0;
    for (let i = 0; i < FRAME; i++) {
      const val = pcm.readInt16LE((start + i) * 2) / 32768;
      if (i && val < 0 !== prev < 0) crossings++;
      prev = val;
      const win = val * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
      energy += win * win;
      for (let k = 0; k < coeff.length; k++) {
        const q = win + coeff[k] * q1[k] - q2[k];
        q2[k] = q1[k];
        q1[k] = q;
      }
    }
    const power = coeff.map((c, k) =>
      Math.max(0, q1[k] ** 2 + q2[k] ** 2 - c * q1[k] * q2[k]),
    );
    const sum = power.reduce((a, b) => a + b, 0) + 1e-9;
    const norm = power.map((x) => x / sum);
    const bright = norm.reduce((a, v, k) => a + HZ[k] * v, 0) / HZ[HZ.length - 1];
    const spread = Math.sqrt(
      norm.reduce((a, v, k) => a + v * (HZ[k] / HZ[HZ.length - 1] - bright) ** 2, 0),
    );
    let flux = 0;
    if (prior)
      flux = Math.sqrt(
        norm.reduce((a, v, k) => a + (v - prior[k]) ** 2, 0) / norm.length,
      );
    prior = norm;
    norm.forEach((v, k) => (bands[k] += v));
    const level = Math.sqrt(energy / FRAME);
    energies.push(level);
    brightness.push(bright);
    spreads.push(spread);
    fluxes.push(flux);
    zcr += crossings / FRAME;
    total += level;
    live += level > 0.006 ? 1 : 0;
    frames++;
    previous = level;
  }
  if (frames < 20 || live < frames * 0.15) return null;
  energies.sort((a, b) => a - b);
  const percentile = (q) =>
    energies[Math.min(energies.length - 1, Math.floor(q * (energies.length - 1)))];
  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
  const band = (a, b) => bands.slice(a, b).reduce((x, y) => x + y, 0) / frames;
  const pulse = timing?.tempoConfidence ?? 0;
  const tempo = timing?.tempoBpm ?? 0;
  const values = [
    clamp((20 * Math.log10(Math.max(1e-8, avg(energies))) + 80) / 80, 0, 1),
    clamp((percentile(0.9) - percentile(0.1)) * 5, 0, 1),
    clamp((zcr / frames) * 5, 0, 1),
    band(0, 2),
    band(2, 4),
    band(4, 6),
    band(6, 8),
    band(8, 9),
    clamp(avg(brightness), 0, 1),
    clamp(avg(spreads), 0, 1),
    clamp(avg(fluxes) * 3, 0, 1),
    clamp(pulse, 0, 1),
    clamp(tempo / 220, 0, 1),
    live / frames,
  ];
  if (values.some((x) => !Number.isFinite(x))) return null;
  return {
    version: 2,
    sampleRate,
    analyzedSeconds: Math.round(count / sampleRate),
    values: values.map((x) => Math.round(x * 10000) / 10000),
  };
}
export function validAudioDescriptor(value) {
  return (
    value?.version === 2 &&
    Array.isArray(value.values) &&
    value.values.length === AUDIO_DESCRIPTOR_NAMES.length &&
    value.values.every(
      (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1,
    )
  );
}
