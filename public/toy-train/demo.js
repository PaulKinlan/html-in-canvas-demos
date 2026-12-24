// A toy train that runs round live text on a snowy night. The words are a row of houses, and the railway is a line
// that keeps the same distance from them all the way round.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { SparkQuads } from '/lib/spark-quads.js';
import { outlines } from '/lib/ink-outline.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('town'), page = $('page'), words = $('words'), speed = $('speed'), whistle = $('whistle');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 476, REST = 60, TALL = 25, TILT = 0.72, AWAY = 27, TREES = 16, PUFFS = 14;      // where the controls start, seconds until it rests, how tall the houses are, how much you see of a wall, and how far off the track is
const CARS = [[27, 6, 0], [20, 5.6, 1], [20, 5.6, 2], [20, 5.6, 3], [20, 5.6, 4]], GAP = 5;     // length, half the width, colour

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
const vec2 MOON = vec2(-0.62, -0.46);
`;
const EASE = `uniform sampler2D uOld, uNew; uniform vec2 uSize; uniform float uBy; void main() { float d = clamp(texture(uNew, vUv).x, -40.0, 90.0); if (vUv.y * uSize.y > ${BASE - 30}.0) d = 90.0; outColor = vec4(mix(texture(uOld, vUv).x, d, uBy), 0, 0, 1); }`;

// How high the trees are at each place, and which one it is. Everything after this only has to look it up.
const WOOD = `uniform vec2 uSize; uniform vec4 uTree[${TREES}];
float tree(vec2 p, out float id) { float h = -1.0; id = 0.0; for (int i = 0; i < ${TREES}; i++) { vec4 t = uTree[i]; if (t.z <= 0.0) continue; vec2 q = p - t.xy; float l = length(q); if (l > t.z) continue; float k = 1.0 - l / t.z, step1 = k * 3.4; float s = t.w * (floor(step1) + smoothstep(0.0, 0.8, fract(step1)) * 0.9 + 0.1) / 3.6; if (s > h) { h = s; id = float(i) + 1.0; } } return h; }
void main() { float id, h = tree(vUv * uSize, id); outColor = vec4(h, id, 0, 1); }`;
// #region town
// Everything that stays still: snow, houses, trees and the track. It's drawn again only when the words change. The alpha is how high up each place is.
const TOWN = COMMON + `
uniform sampler2D uMap, uTrack, uWood; uniform vec2 uSize; uniform float uTall; uniform vec4 uTree[${TREES}];
float ink(vec2 p) { return texture(uMap, p / uSize).x; }
float tree(vec2 p, out float id) { vec4 t = texture(uWood, p / uSize); id = floor(t.y + 0.5); return t.x; }
void main() {
  vec2 p = vUv * uSize; float z = 0.0, id = 0.0, kind = 0.0; vec2 g = p;
  // Look down from the south. A place that's higher up shows further up the page, so go down from the top until something's in the way.
  for (int i = 0; i <= 20; i++) { float h = uTall * 1.25 * (1.0 - float(i) / 20.0); vec2 q = p + vec2(0, h * ${TILT}); float n, t = tree(q, n); if (h <= uTall && ink(q) < 0.0) { kind = 1.0; z = h; g = q; break; } if (t > h && t > 0.0) { kind = 2.0; z = h; id = n; g = q; break; } }
  vec3 c;
  if (kind == 1.0) {
    float lo = z, hi = min(z + uTall * 1.25 / 20.0, uTall); for (int i = 0; i < 5; i++) { float m = (lo + hi) * 0.5; if (ink(p + vec2(0, m * ${TILT})) < 0.0) lo = m; else hi = m; } z = lo; g = p + vec2(0, z * ${TILT}); float d = ink(g); vec2 e = vec2(1.5, 0), n = vec2(ink(g + e.xy) - ink(g - e.xy), ink(g + e.yx) - ink(g - e.yx)); n /= max(length(n), 0.001);
    if (z > uTall - 0.8) { float round1 = smoothstep(-5.0, 0.0, d); c = vec3(0.50, 0.60, 0.86) * (0.66 + 0.42 * round1 * dot(n, normalize(MOON)) + 0.10 * fbm(g * 0.12)) + vec3(0.035) * step(0.985, hash(floor(g * 1.6))); }
    else {
      // A wall, with windows in it. Which ones have a light on doesn't change.
      float along = g.x * abs(n.y) + g.y * abs(n.x), row = floor((z - 3.0) / 9.5), col = floor(along / 8.0); vec2 f = vec2(fract(along / 8.0) - 0.5, fract((z - 3.0) / 9.5) - 0.48); vec3 brick = mix(vec3(0.20, 0.085, 0.085), vec3(0.12, 0.10, 0.17), step(0.5, hash(vec2(floor(g.x / 58.0), floor(g.y / 90.0))))) * (0.8 + 0.3 * noise(vec2(along * 0.9, z * 1.6))); c = brick * (0.55 + 0.45 * max(0.0, dot(n, normalize(MOON)))) + brick * 0.35;
      float pane = step(abs(f.x), 0.24) * step(abs(f.y), 0.29); if (row < 2.0 && z > 3.0 && pane > 0.5) { float on = step(0.30, hash(vec2(col, row + 7.0))); c = on * vec3(1.0, 0.64, 0.24) * (0.95 + 0.35 * hash(vec2(col, row))) * (abs(f.x) < 0.03 ? 0.45 : 1.0) + (1.0 - on) * vec3(0.05, 0.07, 0.13); } c = mix(c, vec3(0.62, 0.70, 0.92), smoothstep(uTall - 3.2 - 1.4 * noise(vec2(along * 0.35, 2.0)), uTall - 2.2, z));
    }
  } else if (kind == 2.0) { vec4 t = uTree[int(id) - 1]; vec2 q = g - t.xy; float k = fract((1.0 - length(q) / t.z) * 3.4), lit = 0.5 + 0.5 * dot(normalize(q + 0.01), normalize(MOON)); c = mix(vec3(0.030, 0.085, 0.085), vec3(0.48, 0.58, 0.82), smoothstep(0.45, 0.95, k + 0.35 * noise(g * 0.8) - 0.12)) * (0.45 + 0.65 * lit); }
  else {
    float d = ink(p), deep = fbm(p * 0.018), fine = fbm(p * 0.09); vec2 e = vec2(2.0, 0); float slope = fbm((p + e.xy) * 0.018) - deep, shade = 0.0; c = vec3(0.34, 0.42, 0.65) * (0.74 + 0.34 * deep + 0.10 * fine - slope * 2.2);
    // The moon's behind you to the left, so the shadows go down to the right.
    for (int i = 1; i <= 9; i++) { float h = uTall * float(i) / 9.0, n; vec2 q = p + MOON * h * 1.05; if (ink(q) < 0.0 || tree(q, n) > h) shade = 1.0; } vec3 t = texture(uTrack, vUv).rgb; c = mix(c, vec3(0.17, 0.18, 0.27) * (0.7 + 0.6 * noise(p * 1.4)), t.r * 0.72); c = mix(c, vec3(0.13, 0.075, 0.060), t.g * 0.92); c = mix(c, vec3(0.62, 0.66, 0.78), t.b); c *= 1.0 - 0.46 * shade; c += step(0.992, hash(floor(p * 1.7))) * 0.10 * (1.0 - shade);
    // The light that comes out of the windows lies on the snow in front.
    float front = smoothstep(0.0, 3.0, d) * exp(-d / 13.0) * smoothstep(0.0, -9.0, ink(p - vec2(0, d + 9.0))); c += vec3(0.95, 0.50, 0.15) * front * 0.62;
  }
  outColor = vec4(c, z / 40.0);
}`;
// #endregion town

const SOFT = `uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 9.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }`;
// Where a finger's been in the snow. It fills up again as more comes down.
const TREAD = `uniform sampler2D uOld; uniform vec2 uSize, uFrom, uTo; uniform float uOn, uDt; void main() { vec2 p = vUv * uSize, a = p - uFrom, b = uTo - uFrom; float l = length(a - b * clamp(dot(a, b) / max(dot(b, b), 0.01), 0.0, 1.0)); outColor = vec4(max(texture(uOld, vUv).x * exp(-uDt * 0.035), uOn * smoothstep(10.0, 5.0, l)), 0, 0, 1); }`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uTown, uBulbs, uHalo, uTread; uniform vec2 uSize; uniform vec4 uCar[${CARS.length}], uPuff[${PUFFS}]; uniform vec3 uCaret; uniform float uClock, uTrain, uRoof;
vec3 paint(int i) { return i == 0 ? vec3(0.80, 0.07, 0.07) : i == 1 ? vec3(0.08, 0.42, 0.22) : i == 2 ? vec3(0.92, 0.62, 0.10) : i == 3 ? vec3(0.12, 0.30, 0.74) : vec3(0.62, 0.10, 0.36); }
// Where a line of sight goes into a box. It gives the height, or -1.
float box(vec2 o, vec2 d, vec2 mid, vec2 half1, float low, float high, inout float best, out vec3 n) {
  n = vec3(0); vec2 i = vec2(1) / (abs(d) + 1e-4) * sign(d + 1e-5), a = (mid - half1 - o) * i, b = (mid + half1 - o) * i, near = min(a, b), far = max(a, b); float top = min(min(far.x, far.y), high), bottom = max(max(near.x, near.y), low); if (top < bottom || top <= best) return -1.0; best = top; n = top > high - 0.001 ? vec3(0, 0, 1) : far.x < far.y ? vec3(sign(d.x), 0, 0) : vec3(0, sign(d.y), 0); return top;
}
void main() {
  vec2 p = vUv * uSize; vec4 town = texture(uTown, vUv); vec3 c = town.rgb; float z = town.a * 40.0, tread = texture(uTread, vUv).x; vec2 e = 1.2 / uSize;
  if (z < 0.5) { float gx = texture(uTread, vUv + vec2(e.x, 0)).x - texture(uTread, vUv - vec2(e.x, 0)).x, gy = texture(uTread, vUv + vec2(0, e.y)).x - texture(uTread, vUv - vec2(0, e.y)).x; c *= 1.0 - 0.20 * tread; c += vec3(0.34, 0.42, 0.66) * clamp(dot(vec2(gx, gy), MOON) * -1.1, -0.35, 0.45); }
  vec3 warm = vec3(0); 
  if (uTrain > 0.5) {
    vec4 loco = uCar[0]; vec2 g = p + vec2(0, z * ${TILT}), nose = loco.xy + loco.zw * 13.0, q = g - nose; float ahead = dot(q, loco.zw), side = dot(q, vec2(-loco.w, loco.z)); if (ahead > 0.0) warm = vec3(1.0, 0.82, 0.50) * smoothstep(0.52, 0.20, abs(side) / (ahead + 5.0)) * exp(-ahead / 52.0) * (z > 20.0 ? 0.1 : 1.0) * 1.15;
    c += c * warm * 2.6 + warm * 0.10; float best = -1.0; vec3 hit = c; bool on = false;
    for (int i = 0; i < ${CARS.length}; i++) {
      vec4 car = uCar[i]; vec2 r = p - car.xy; if (dot(r, r) > 1500.0) continue; vec2 o = vec2(dot(r, car.zw), dot(r, vec2(-car.w, car.z))), d = vec2(${TILT} * car.w, ${TILT} * car.z); float len = i == 0 ? 13.5 : 10.0; vec3 n, w = paint(i), m = vec3(0), use = vec3(0); float h = best;
      // The shadow of the car on the snow.
      if (z < 1.0) { vec2 s = o + vec2(dot(MOON, car.zw), dot(MOON, vec2(-car.w, car.z))) * 7.0, k = abs(s) - vec2(len, 5.5); c *= 1.0 - 0.45 * smoothstep(2.5, -1.5, max(k.x, k.y)); if (!on) hit = c; }
      if (i == 0) {
        if (box(o, d, vec2(0, 0), vec2(13.5, 5.4), 1.0, 5.0, h, n) > 0.0) { m = vec3(0.05, 0.05, 0.07); use = n; } if (box(o, d, vec2(4.0, 0), vec2(9.0, 4.2), 5.0, 12.0, h, n) > 0.0) { m = w; use = normalize(n + vec3(0, dot(o + d * h, vec2(0, 1)) * 0.20, 0.3)); if (abs(fract((o.x + d.x * h) / 5.0) - 0.5) < 0.08) m = vec3(0.95, 0.72, 0.25); }
        if (box(o, d, vec2(-9.0, 0), vec2(4.8, 5.6), 5.0, 16.5, h, n) > 0.0) { m = w * 0.85; use = n; vec2 f = o + d * h; if (n.z < 0.5 && h > 9.5 && h < 14.0 && (abs(n.y) > 0.5 ? abs(f.x + 9.0) < 2.8 : abs(f.y) < 3.4)) { m = vec3(3.0, 1.9, 0.8); } else if (n.z > 0.5) m = vec3(0.60, 0.68, 0.90); }
        if (box(o, d, vec2(9.0, 0), vec2(1.7, 1.7), 12.0, 18.0, h, n) > 0.0) { m = vec3(0.06, 0.06, 0.08); use = n; } if (box(o, d, vec2(13.6, 0), vec2(0.9, 1.8), 6.5, 10.0, h, n) > 0.0) { m = vec3(5.0, 4.0, 2.2); use = n; }
      } else {
        if (box(o, d, vec2(0, 0), vec2(10.0, 4.6), 1.0, 3.5, h, n) > 0.0) { m = vec3(0.05, 0.05, 0.07); use = n; } if (box(o, d, vec2(0, 0), vec2(9.6, 5.6), 3.5, 9.0, h, n) > 0.0) { m = w; use = n; vec2 f = o + d * h; if (n.z > 0.5) m = w * 0.35; else if (abs(h - 7.8) < 0.5) m = vec3(0.95, 0.80, 0.45); }
        // Presents, with a ribbon on.
        for (int k = 0; k < 2; k++) { vec2 at = vec2(k == 0 ? -4.4 : 4.2, k == 0 ? 0.5 : -0.4); float tall = k == 0 ? 14.5 : 12.5; if (box(o, d, at, vec2(3.6, 3.7), 8.0, tall, h, n) > 0.0) { vec2 f = abs(o + d * h - at); m = paint((i + k * 2 + 1) % 5) * 1.15; if (min(f.x, n.z > 0.5 ? f.y : f.x) < 0.75 || (n.x != 0.0 && f.y < 0.75)) m = vec3(1.0, 0.95, 0.85); use = n; } }
      }
      if (h > best && h > z - 0.8 && h > 0.0) { best = h; on = true; vec2 wn = car.zw * use.x + vec2(-car.w, car.z) * use.y; float lit = 0.34 + 0.62 * max(0.0, dot(normalize(vec3(wn, use.z)), normalize(vec3(MOON, 0.75)))) + 0.22 * max(0.0, wn.y); hit = m * mix(vec3(0.62, 0.74, 1.12), vec3(1.0, 0.85, 0.65), 0.35) * lit * 1.25; if (m.x > 2.0) hit = m * 0.42; }
    }
    c = hit; if (on) z = max(z, best); c += vec3(1.0, 0.75, 0.40) * exp(-length(p - nose + vec2(0, 6.0)) / 7.0) * 0.75;
  }
  // The bulbs along the roofs, each one going up and down slowly in its own time.
  vec4 b = texture(uBulbs, vUv); c += b.rgb * (0.78 + 0.22 * sin(uClock * 1.4 + b.a * 40.0)); c += texture(uHalo, vUv).rgb * (0.65 + 0.8 * c);
  if (uTrain > 0.5) for (int i = 0; i < ${PUFFS}; i++) { vec4 s = uPuff[i]; if (s.w <= 0.0) continue; vec2 q = p - s.xy; float l = length(q) / s.z; if (l > 1.3) continue; float k = smoothstep(1.15, 0.2, l + 0.55 * (fbm(q * 0.13 + float(i) * 7.0) - 0.45)); vec3 steam = vec3(0.56, 0.64, 0.88) * (0.75 - 0.35 * dot(q / s.z, normalize(vec2(0.62, 0.46)))) + vec3(0.6, 0.35, 0.12) * smoothstep(0.55, 1.0, s.w); c = mix(c, steam, min(k * s.w * 1.15, 0.92)); }
  // Three sheets of falling snow.
  for (int k = 0; k < 3; k++) { float n = float(k), size = 34.0 + 20.0 * n; vec2 q = p + vec2(sin(uClock * 0.5 + n * 2.0 + p.y * 0.01) * 12.0 - uClock * 7.0 * n, -uClock * (24.0 + 15.0 * n)), i = floor(q / size); vec2 at = 0.2 + 0.6 * vec2(hash(i + n * 31.0), hash(i + 17.0 + n * 9.0)); c += vec3(0.75, 0.82, 1.0) * smoothstep(1.5 + 0.5 * n, 0.4, length((fract(q / size) - at) * size)) * (0.30 + 0.15 * n); }
  if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5 - uRoof)) - vec2(1.2, uCaret.z * 0.5); c = mix(c, vec3(1.0, 0.85, 0.5), smoothstep(1.2, 0.0, length(max(q, 0.0)))); }
  if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.45 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a;
  c *= 1.06 - 0.55 * dot(vUv - 0.5, vUv - 0.5) * 1.4; c = c / (1.0 + max(c - 0.75, 0.0) * 0.5); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 150.0, 1);
}`;
// #endregion look

// #region track
/** The way round: a closed line with a point about every pixel, smoothed so that a train can get round the corners. */
export function railway(grid, w, h, smooth = 14) {
  const loop = outlines(grid, w, h).loops.sort((a, b) => b.length - a.length)[0]; if (!loop || loop.length < 200) return null; let pts = loop.points.slice(0, -1); const n = pts.length;
  for (let k = 0; k < 2; k++) { const sum = [0, 0], out = []; for (let j = -smooth; j <= smooth; j++) { const p = pts[(j + n) % n]; sum[0] += p[0]; sum[1] += p[1]; } for (let i = 0; i < n; i++) { out.push([sum[0] / (2 * smooth + 1), sum[1] / (2 * smooth + 1)]); const a = pts[(i + smooth + 1) % n], b = pts[(i - smooth + n) % n]; sum[0] += a[0] - b[0]; sum[1] += a[1] - b[1]; } pts = out; }
  const far = [0]; for (let i = 1; i <= n; i++) far.push(far[i - 1] + Math.hypot(pts[i % n][0] - pts[i - 1][0], pts[i % n][1] - pts[i - 1][1])); return { pts, far, length: far[n] };
}
/** Fill in short gaps, up and down and then across, so two lines of text get one track and not one each. */
export function join(grid, w, h, most = 46) {
  for (const [n, m, one, next] of [[w, h, 1, w], [h, w, w, 1]]) for (let i = 0; i < n; i++) { let last = -1; for (let j = 0; j < m; j++) { const c = i * one + j * next; if (!grid[c]) continue; if (last >= 0 && j - last > 1 && j - last <= most) for (let g = last + 1; g < j; g++) grid[i * one + g * next] = 1; last = j; } } return grid;
}
/** The place on the line at a distance from its start. */
export function along(line, s) { s = ((s % line.length) + line.length) % line.length; let lo = 0, hi = line.far.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line.far[m] <= s) lo = m; else hi = m; } const a = line.pts[lo], b = line.pts[(lo + 1) % line.pts.length], k = (s - line.far[lo]) / Math.max(1e-6, line.far[hi] - line.far[lo]); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
// #endregion track

const AREA = `uniform sampler2D uInk; uniform vec2 uSize; void main() { float d = vUv.y * uSize.y < ${BASE - 30}.0 ? texture(uInk, vUv).x : 99.0; outColor = vec4(d < 0.0 ? 1.0 : 0.0, d < ${AWAY}.0 ? 1.0 : 0.0, d < ${AWAY + 24}.0 ? 1.0 : 0.0, 1); }`;
// #region run
let clock = 0, calm = 0, edited = true, easing = 0, line = null, at = 0, pace = 0, hurry = 0, puffs = [], owed = 0, trees = [], hand = null; const plate = document.createElement('canvas');
function plan(sim, k, W, H) {
  sim.run(k.area, k.grid, { uInk: k.ink.map, uSize: [W, H] }); const w = k.grid.w, h = k.grid.h, raw = sim.read(k.grid), pick = (c) => { const g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = raw[i * 4 + c] > 127 ? 1 : 0; return g; };
  // Carry on from the nearest place on the new line.
  const was = line && along(line, at); line = railway(join(pick(1), w, h), w, h); if (line && was) { let best = 1e9; line.pts.forEach((p, i) => { const l = Math.hypot(p[0] - was[0], p[1] - was[1]); if (l < best) { best = l; at = line.far[i]; } }); }
  // The track's three strokes with dashes, one in each colour channel, on an ordinary 2D canvas.
  plate.width = w * 2; plate.height = h * 2; const c = plate.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, w * 2, h * 2); if (line) { c.scale(2, 2); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round'; const path = new Path2D(); line.pts.forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p))); path.closePath(); const draw = (wide, colour, dash = []) => { c.lineWidth = wide; c.strokeStyle = colour; c.setLineDash(dash); c.stroke(path); }; draw(17, '#f00'); const n = Math.round(line.length / 6); draw(12, '#0f0', [2.3, line.length / n - 2.3]); draw(8.4, '#00f'); c.globalCompositeOperation = 'multiply'; draw(6, '#ff0'); }
  const gl = sim.gl; gl.bindTexture(gl.TEXTURE_2D, k.track.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, plate);
  // Trees go where there's room. The same places get tried each time, so they don't jump about when you type.
  const busy = pick(2); trees = []; let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; for (let i = 0; i < 400 && trees.length < TREES; i++) { const x = rand() * w, y = 26 + rand() * (BASE - 46), r = 9 + rand() * 6; if (!busy[Math.floor(y) * w + Math.floor(x)] && !trees.some((t) => Math.hypot(t[0] - x, (t[1] - y) * 1.3) < t[2] + r)) trees.push([x, y, r, r * 1.9]); }
  // A bulb every 9 px along the edge of each roof.
  const tints = [[1, 0.25, 0.15], [1, 0.72, 0.2], [0.25, 0.9, 0.35], [0.3, 0.55, 1], [1, 0.4, 0.8]], bulbs = []; for (const o of outlines(pick(0), w, h).loops) { let far = 0, n = 0; for (let i = 1; i < o.points.length; i++) { far += Math.hypot(o.points[i][0] - o.points[i - 1][0], o.points[i][1] - o.points[i - 1][1]); if (far > 9) { far = 0; const [x, y] = o.points[i], t = tints[n++ % 5]; bulbs.push([x - 0.3, y - tall() * TILT, x + 0.3, y - tall() * TILT, 2.6, ...t.map((v) => v * 2.4)]); } } } k.lights = bulbs;
}
// Small letters get lower houses.
const tall = () => TALL * Math.max(0.5, Math.min(1, parseFloat(getComputedStyle(words).fontSize) / 96));
const scene = pageScene(canvas, page, {
  name: 'toy-train', status: $('status'), onPlain: () => { whistle.hidden = true; },
  setup({ sim, W, H, w }) {
    const by = Math.min(1.9, w / W), gw = Math.round(W), gh = Math.round(H), k = { ink: new InkDistance(sim, W, H, 1.5, 1), area: sim.program(AREA), ease: sim.program(EASE), fell: sim.program(WOOD), town: sim.program(TOWN), soft: sim.program(SOFT), tread: sim.program(TREAD), look: sim.program(LOOK), grid: sim.target(gw, gh), track: sim.target(gw * 2, gh * 2), wood: sim.target(gw * 2, gh * 2, 'rgba16f', 'nearest'), shape: sim.pair(Math.round(W * 1.25), Math.round(H * 1.25), 'rgba16f'), still: sim.target(Math.round(W * by), Math.round(H * by), 'rgba16f'), bulbs: sim.target(gw * 2, gh * 2, 'rgba16f'), halo: sim.pair(Math.round(W / 4), Math.round(H / 4), 'rgba16f'), snow: sim.pair(gw, gh, 'rgba16f'), quads: new SparkQuads(sim, 900), finish: new SharpFinish(sim, W, H, w, 1.9), first: true }; edited = true; line = null;
    k.free = () => { k.ink.free(); k.finish.free(); k.quads.free(); sim.free(k.grid, k.track, k.wood, k.shape, k.still, k.bulbs, k.halo, k.snow); for (const p of [k.area, k.fell, k.ease, k.town, k.soft, k.tread, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (!still) clock += dt; hurry = Math.max(0, hurry - dt);
    if (edited) { edited = false; k.ink.update(tex); plan(sim, k, W, H); easing = 1.1; sim.run(k.fell, k.wood, { uSize, 'uTree[0]': { list: Array.from({ length: TREES }, (_, i) => trees[i] ?? [0, 0, 0, 0]).flat(), size: 4 } }); const gl = sim.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, k.bulbs.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); k.quads.draw(k.bulbs, k.lights, W, H); sim.run(k.soft, k.halo.write, { uFrom: k.bulbs, uStep: [0.9 / k.halo.w, 0] }); k.halo.swap(); sim.run(k.soft, k.halo.write, { uFrom: k.halo.read, uStep: [0, 0.9 / k.halo.h] }); k.halo.swap(); }
    if (easing > 0) { sim.run(k.ease, k.shape.write, { uOld: k.shape.read, uNew: k.ink.map, uSize, uBy: k.first || still || easing - dt <= 0 ? 1 : 1 - Math.exp(-dt * 6) }); k.shape.swap(); k.first = false; easing = still ? 0 : easing - dt; sim.run(k.town, k.still, { uMap: k.shape.read, uTrack: k.track, uWood: k.wood, uSize, uTall: tall(), 'uTree[0]': { list: Array.from({ length: TREES }, (_, i) => trees[i] ?? [0, 0, 0, 0]).flat(), size: 4 } }); }
    const from = hand?.path[0] ?? hand?.at ?? [0, 0]; if (hand || k.trodden > 0) { sim.run(k.tread, k.snow.write, { uOld: k.snow.read, uSize, uFrom: from, uTo: hand?.at ?? [0, 0], uOn: hand ? 1 : 0, uDt: dt }); k.snow.swap(); k.trodden = hand ? 60 : k.trodden - dt; if (hand) hand.path.length = 0; }
    const want = still ? 0 : 6 + speed.valueAsNumber * 1.15 + (hurry > 0 ? 60 : 0); pace += (want - pace) * (1 - Math.exp(-dt * 1.2)); at += pace * Math.min(dt, 0.2);
    // A car sits on two places on the line, so it cuts across the corners like a real one.
    const cars = []; let back = 0; if (line) for (const [long] of CARS) { const a = along(line, at - back - long * 0.2), b = along(line, at - back - long * 0.8), l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; cars.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[0] - b[0]) / l, (a[1] - b[1]) / l); back += long + GAP; } else cars.push(...new Array(CARS.length * 4).fill(0));
    if (line && !still) { owed += dt * (0.8 + pace * 0.032 + (hurry > 0 ? 5 : 0)); if (owed > 1) { owed = Math.min(owed - 1, 1); if (puffs.length < PUFFS) puffs.push({ x: cars[0] + cars[2] * 9, y: cars[1] + cars[3] * 9 - 18 * TILT, t: 0, big: hurry > 0 ? 1.5 : 1 }); } } for (const s of puffs) { s.t += dt; s.x += dt * 7; s.y -= dt * 17 * Math.exp(-s.t * 0.5); } puffs = puffs.filter((s) => s.t < 2.6);
    k.finish.run(k.look, { uPage: tex, uTown: k.still, uBulbs: k.bulbs, uHalo: k.halo.read, uTread: k.snow.read, uSize, uCaret: caretBox(canvas, words), uClock: clock, uTrain: line ? 1 : 0, uRoof: tall() * TILT, 'uCar[0]': { list: cars, size: 4 }, 'uPuff[0]': { list: Array.from({ length: PUFFS }, (_, i) => { const s = puffs[i]; return s ? [s.x, s.y, (4 + 9 * Math.sqrt(s.t)) * s.big, Math.max(0, 1 - s.t / 2.6) * Math.min(1, s.t * 8)] : [0, 0, 1, 0]; }).flat(), size: 4 } }, { page: tex, from: BASE - 4 });
    return !still && calm < REST || easing > 0 || !!hand;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button') && document.activeElement !== words) down = place(e); });
addEventListener('pointermove', (e) => { if (!down) return; const p = place(e); if (!hand) { if (Math.hypot(p[0] - down[0], p[1] - down[1]) < 5) return; hand = { at: down, path: [] }; } hand.path.push(hand.at); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { down = null; if (hand) { hand = null; wake(); } });
fitType(words, { most: 116, least: 46, room: () => 356, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the town, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); hurry = 3.5; owed = 1; wake(); });
// #endregion hand
window.__town = { get frames() { return scene.frames; }, get line() { return line?.length; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const block = () => { const g = new Uint8Array(200 * 120); for (let y = 20; y < 100; y++) g.fill(1, y * 200 + 20, y * 200 + 180); return g; };
const tests = [
  { name: 'The track joins up', expect: 'pass', why: 'Lay a track round a block 160 by 80 in plain script, and go once round it a pixel at a time',
    run: async () => { const l = railway(block(), 200, 120); let most = 0, last = along(l, 0); for (let s = 1; s <= l.length + 1; s++) { const p = along(l, s); most = Math.max(most, Math.hypot(p[0] - last[0], p[1] - last[1])); last = p; } return need(most < 1.05, `It's ${l.length.toFixed(0)} px round, and the longest step was ${most.toFixed(2)} px.`); } },
  { name: 'The corners are gentle enough', expect: 'pass', why: 'Find the tightest bend on the same track, over the length of a carriage',
    run: async () => { const l = railway(block(), 200, 120); let most = 0; for (let s = 0; s < l.length; s += 2) { const [a, b, c] = [0, 10, 20].map((d) => along(l, s + d)), t = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); most = Math.max(most, Math.min(t, 6.2832 - t)); } return need(most < 1.1, `The tightest one turns ${(most * 57.3).toFixed(0)} degrees over 20 px.`); } },
];
runTests($('tests'), supported ? tests : []);
