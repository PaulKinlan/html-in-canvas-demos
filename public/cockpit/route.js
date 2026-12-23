// The island: where the road goes, how high the ground is, and what's along the way.
// The road runs clockwise round the island, so the sea is always on the left and the hills are on the right.

// #region noise
/** Whole-number hash, 0 to 1. It gives the same answer on every machine. */
export function hash(x, y = 0, z = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const ease = (t) => t * t * (3 - 2 * t);
/** Smooth noise. With `wrap`, it repeats after that many cells, so a texture made from it tiles. */
export function noise(x, y, seed = 0, wrap = 0) {
  const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j), m = (a) => (wrap ? ((a % wrap) + wrap) % wrap : a);
  const a = hash(m(i), m(j), seed), b = hash(m(i + 1), m(j), seed), c = hash(m(i), m(j + 1), seed), d = hash(m(i + 1), m(j + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, seed = 0, octaves = 4, wrap = 0) {
  let sum = 0, k = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) { sum += k * noise(x, y, seed + i, wrap); total += k; x *= 2; y *= 2; wrap *= 2; k /= 2; }
  return sum / total;
}
// #endregion noise

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const step = (a, b, v) => ease(clamp((v - a) / (b - a)));
export const mix = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const bump = (a, at, wide) => { const d = ((a - at + Math.PI * 3) % TAU) - Math.PI; return Math.exp(-d * d / (wide * wide)); };

// #region route
const TUNNEL = 2.15, BRIDGE = 3.95, VILLAGE = 5.45;
/** How far the road is from the middle of the island, for a compass angle. */
const ring = (a) => 470 + 60 * Math.sin(2 * a + 0.6) + 38 * Math.sin(3 * a + 2) + 18 * Math.sin(5 * a + 1) + 11 * Math.sin(9 * a);
const shore = (a) => ring(a) + 62 + 26 * Math.sin(4 * a + 1) + 12 * Math.sin(11 * a) + 70 * bump(a, TUNNEL, 0.16) - 175 * bump(a, BRIDGE, 0.17);
/** The height of the ground before anyone built a road on it. */
export function ground(x, z, bare = false) {
  const a = Math.atan2(x, -z), r = Math.hypot(x, z), d = (bare ? ring(a) + 60 : shore(a)) - r + 14 * (fbm(x / 40, z / 40, 3, 2) - 0.5);
  let h = d < 0 ? Math.max(-9, d * 0.3) : Math.min(d * 0.42, 6) + 5 * step(10, 60, d) * fbm(x / 60, z / 60, 9, 3) + 120 * step(70, 400, d) * Math.pow(fbm(x / 170, z / 170, 21, 4), 1.6);
  if (!bare) h += 44 * bump(a, TUNNEL, 0.115) * step(2, 34, d) * (0.75 + 0.5 * fbm(x / 30, z / 30, 5, 3));
  return h;
}

/** The road, cut into equal steps, with everything the car and the scenery need to know at each. */
export function makeRoute(count = 1200) {
  const N = 4096, px = [], pz = [], len = [0];
  for (let i = 0; i <= N; i++) { const a = i / N * TAU, r = ring(a); px.push(Math.sin(a) * r); pz.push(-Math.cos(a) * r); if (i) len.push(len[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1])); }
  const length = len[N], gap = length / count, x = new Float32Array(count), y = new Float32Array(count), z = new Float32Array(count), angle = new Float32Array(count);
  for (let i = 0, j = 0; i < count; i++) { const s = i * gap; while (len[j + 1] < s) j++; const t = (s - len[j]) / (len[j + 1] - len[j]); x[i] = mix(px[j], px[j + 1], t); z[i] = mix(pz[j], pz[j + 1], t); angle[i] = (j + t) / N * TAU; }
  const at = (i) => ((i % count) + count) % count;
  let h = Array.from(x, (_, i) => Math.max(4.5, ground(x[i], z[i], true)) + 13 * bump(angle[i], BRIDGE, 0.3) + 3 * bump(angle[i], TUNNEL, 0.3) + 2.2 * Math.sin(i * gap / 31));
  for (let pass = 0; pass < 4; pass++) { const w = 9, old = h; h = old.map((_, i) => { let sum = 0; for (let k = -w; k <= w; k++) sum += old[at(i + k)]; return sum / (2 * w + 1); }); }
  y.set(h);
  // Direction, bend and slope.
  const hx = new Float32Array(count), hz = new Float32Array(count), bend = new Float32Array(count), slope = new Float32Array(count), zone = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { const a = at(i - 1), b = at(i + 1), dx = x[b] - x[a], dz = z[b] - z[a], d = Math.hypot(dx, dz); hx[i] = dx / d; hz[i] = dz / d; slope[i] = (y[b] - y[a]) / d; }
  for (let i = 0; i < count; i++) { let sum = 0; for (let k = -4; k <= 4; k++) { const a = at(i + k - 1), b = at(i + k + 1); sum += (hx[a] * hz[b] - hz[a] * hx[b]) / (2 * gap); } bend[i] = sum / 9; }
  // The tunnel is where the headland is well above the road, the bridge is where the road is well above the ground.
  for (let i = 0; i < count; i++) {
    const over = ground(x[i], z[i]) - y[i];
    zone[i * 3] = step(0.62, 0.5, Math.abs(((angle[i] - VILLAGE + Math.PI * 3) % TAU) - Math.PI) / 0.62);
    zone[i * 3 + 1] = over > 9 && bump(angle[i], TUNNEL, 0.3) > 0.1 ? 1 : 0;
    zone[i * 3 + 2] = over < -5 && bump(angle[i], BRIDGE, 0.4) > 0.1 ? 1 : 0;
  }
  const span = (k) => { let a = -1, b = -1; for (let i = 0; i < count; i++) if (zone[i * 3 + k]) { if (a < 0) a = i; b = i; } return [a, b]; };
  const route = { count, gap, length, x, y, z, hx, hz, bend, slope, zone, at, tunnel: span(1), bridge: span(2) };
  /** Everything at a distance along the road. `side` is metres to the right of the middle. */
  route.sample = (s, side = 0, out = {}) => {
    const f = ((s / gap) % count + count) % count, i = Math.floor(f), j = at(i + 1), t = f - i, l = (q) => q[i] + (q[j] - q[i]) * t;
    out.hx = l(hx); out.hz = l(hz); const d = Math.hypot(out.hx, out.hz); out.hx /= d; out.hz /= d;
    out.x = l(x) - out.hz * side; out.z = l(z) + out.hx * side; out.y = l(y); out.bend = l(bend); out.slope = l(slope);
    out.village = zone[i * 3] + (zone[j * 3] - zone[i * 3]) * t; out.tunnel = zone[i * 3 + 1]; out.bridge = zone[i * 3 + 2];
    return out;
  };
  return route;
}
// #endregion route
