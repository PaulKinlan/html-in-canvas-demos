// Eight bars of music made from sums, so there's no sound file. A bar's 1.8 seconds, which is one turn of the record.
const TAU = Math.PI * 2, hz = (n) => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 65]], LEAD = [76, 0, 74, 72, 0, 69, 72, 0, 74, 0, 72, 69, 67, 0, 69, 0, 76, 0, 79, 76, 0, 74, 72, 74, 71, 0, 67, 71, 74, 0, 72, 71];
export function tune(rate, seconds) {
  const out = new Float32Array(Math.round(rate * seconds)), bar = seconds / 8, beat = bar / 4, n = out.length; let seed = 7; const noise = () => { seed = (seed * 48271) % 2147483647; return seed / 1073741823.5 - 1; };
  /** Add one note. Its end goes round to the start, so that the loop has no gap in it. */
  const add = (at, long, f) => { const from = Math.round(at * rate), len = Math.round(long * rate); for (let i = 0; i < len; i++) out[(from + i) % n] += f(i / rate, i / len); };
  for (let b = 0; b < 8; b++) {
    const c = CHORDS[b % 4], t = b * bar; for (const [j, k] of c.entries()) add(t + j * 0.012, bar * 0.98, (s, u) => 0.050 * Math.sin(TAU * hz(k) * s + 1.3 * Math.sin(TAU * hz(k) * s) * Math.exp(-s * 3)) * Math.min(1, s * 60) * Math.exp(-s * 1.1) * (1 - u) * (1 + 0.25 * Math.sin(TAU * 5 * s)));
    for (const [q, k] of [[0, 0], [1.5, 0], [2, 12], [3, 7]]) add(t + q * beat, beat * 0.9, (s, u) => 0.20 * Math.tanh(1.6 * Math.sin(TAU * hz(c[0] - 24 + k) * s)) * Math.min(1, s * 200) * (1 - u) ** 1.5);
    for (const q of [0, 2, 2.5]) add(t + q * beat, 0.22, (s, u) => 0.42 * Math.sin(TAU * (48 * s + 6 * (1 - Math.exp(-s * 34)))) * (1 - u) ** 2); for (const q of [1, 3]) add(t + q * beat, 0.16, (s, u) => 0.17 * noise() * (1 - u) ** 3 + 0.12 * Math.sin(TAU * 190 * s) * (1 - u) ** 4); let last = 0; for (let q = 0; q < 8; q++) add(t + (q / 2 + (q % 2) * 0.08) * beat, 0.05, (s, u) => { const v = noise(), h = v - last; last = v; return 0.055 * h * (1 - u) ** 3; });
    for (let q = 0; q < 8; q++) { const k = LEAD[(b % 4) * 8 + q]; if (k) add(t + q / 2 * beat, beat * 0.8, (s, u) => 0.085 * (Math.sin(TAU * hz(k) * s) + 0.3 * Math.sin(TAU * 2 * hz(k) * s)) * Math.min(1, s * 90) * (1 - u) ** 1.6); }
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.15); return out;
}
