// A pond seen from above. Live text is stepping stones, and koi find their way round it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { Instances } from '/lib/instances.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('pond'), page = $('page'), words = $('words'), many = $('many'), feed = $('feed');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 486, REST = 50, STEP = 1 / 60, MOST = 14, CELL = 6, PADS = 7;      // where the controls start, seconds until it rests, one step of the water, how many fish, squares on the fishes' map, and lily pads

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }`;
// How far it is from the stones, on its way from the old words to the new ones.
const RISE = 'uniform sampler2D uOld, uInk; uniform float uGo; void main() { vec2 a = texture(uOld, vUv).xy; float to = clamp(texture(uInk, vUv).x, -60.0, 200.0), d = mix(a.x, to, uGo); outColor = vec4(d, a.x - d, 0, 1); }';
// #region water
const WATER = `
uniform sampler2D uOld, uShape; uniform vec2 uSize, uCell, uFrom, uTo; uniform float uPoke; uniform vec4 uDrop[8];
float sq(float x) { return x * x; }
float line(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, w = b - a; return length(q - w * clamp(dot(q, w) / max(dot(w, w), 0.01), 0.0, 1.0)); }
void main() {
  vec4 o = texture(uOld, vUv); vec2 p = vUv * uSize; float h = o.x, sum = 0.0; const vec2 way[4] = vec2[4](vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1));
  // A stone, or the edge of the pond, sends a wave back: it looks like water at the same height as here.
  for (int i = 0; i < 4; i++) { vec2 at = vUv + way[i] * uCell; sum += (texture(uShape, at).x < 1.0 || at != clamp(at, 0.0, 1.0)) ? h : texture(uOld, at).x; }
  float v = (o.y + (sum * 0.25 - h) * 1.1) * 0.988; h = (h + v) * 0.9985; vec2 s = texture(uShape, vUv).xy;
  if (uPoke > 0.0) h -= 0.30 * uPoke * exp(-sq(line(p, uFrom, uTo) / 8.0)); for (int i = 0; i < 8; i++) if (uDrop[i].z > 0.0) h -= uDrop[i].z * exp(-dot(p - uDrop[i].xy, p - uDrop[i].xy) / 40.0);
  // Stones that come up or go down push the water.
  h += clamp(s.y, -3.0, 3.0) * 0.03 * smoothstep(26.0, 0.0, abs(s.x)); if (s.x < 0.0) { h = 0.0; v = 0.0; } outColor = vec4(clamp(h, -2.0, 2.0), clamp(v, -1.0, 1.0), 0, 1);
}`;
// #endregion water
const BED = COMMON + `
uniform vec2 uSize; void main() {
  vec2 p = vUv * uSize; vec3 c = vec3(0.17, 0.185, 0.13) * (0.7 + 0.6 * fbm(p * 0.02)); float edge = 1.0;
  for (int n = 0; n < 3; n++) { float size = n == 0 ? 11.0 : n == 1 ? 19.0 : 34.0; vec2 g = p / size + float(n) * 40.0, i0 = floor(g); float best = 9.0; vec2 id = vec2(0), way = vec2(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 i = i0 + vec2(x, y); float r = hash(i + 5.0); if (r < (n == 0 ? 0.1 : n == 1 ? 0.45 : 0.72)) continue; vec2 q = g - i - 0.25 - 0.5 * vec2(hash(i + 1.0), hash(i + 2.0)); float an = r * 30.0; q = mat2(cos(an), sin(an), -sin(an), cos(an)) * q; q.y *= 1.35; float d = length(q) / (0.36 + 0.20 * hash(i + 3.0)); if (d < best) { best = d; id = i; way = q; } }
    vec3 tone = mix(vec3(0.24, 0.24, 0.20), mix(vec3(0.46, 0.41, 0.32), vec3(0.30, 0.34, 0.33), hash(id + 9.0)), hash(id + 11.0)) * (0.75 + 0.5 * noise(p * 0.6)); float l = 0.62 + 0.5 * sqrt(max(0.0, 1.0 - best * best)); c = mix(c * mix(0.55, 1.0, smoothstep(0.9, 1.35, best)), tone * l, smoothstep(1.0, 0.9, best)); }
  outColor = vec4(c, 1);
}`;
const GROWN = COMMON + `
uniform vec2 uSize; void main() {      // the top of the stones, all of it, whether there's a letter there or not
  vec2 p = vUv * uSize; float n = fbm(p * 0.045), f = fbm(p * 0.23 + 9.0), g = noise(p * 1.5); vec3 c = mix(vec3(0.36, 0.38, 0.40), vec3(0.60, 0.60, 0.57), n * 0.8 + f * 0.35) * (0.84 + 0.26 * g); c *= 1.0 - 0.35 * smoothstep(0.035, 0.0, abs(fbm(p * 0.018 + 4.0) - 0.5)); c = mix(c, vec3(0.74, 0.72, 0.58), smoothstep(0.66, 0.72, fbm(p * 0.10 + 30.0)) * 0.6);
  float moss = smoothstep(0.40, 0.62, fbm(p * 0.032 + 60.0) + 0.16 * (noise(p * 0.55) - 0.5)); outColor = vec4(c, moss);
}`;

// #region koi
const KOI_VERTEX = `#version 300 es
in vec4 aBody; in vec4 aLook; uniform vec2 uSize; uniform vec3 uShadow; out vec2 vAt; flat out vec4 vLook; flat out float vLong;
void main() { vec2 q = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * vec2(0.62, 0.42) * aBody.w; vAt = q / aBody.w; vLook = aLook; vLong = aBody.w; vec2 p = aBody.xy + vec2(q.x * cos(aBody.z) - q.y * sin(aBody.z), q.x * sin(aBody.z) + q.y * cos(aBody.z)) + uShadow.xy; gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); }`;
const KOI = `#version 300 es
precision highp float; precision highp int; in vec2 vAt; flat in vec4 vLook; flat in float vLong; uniform vec3 uShadow; out vec4 outColor;
${COMMON}
float sq(float x) { return x * x; }
float leaf(vec2 p, vec2 a, vec2 b, float r) { vec2 w = b - a, q = p - a; float t = clamp(dot(q, w) / dot(w, w), 0.0, 1.0); return length(q - w * t) - r * sqrt(max(0.0, 4.0 * t * (1.0 - t))) * (0.7 + 0.6 * t); }
void main() {
  // u goes from the nose at 0 to the end of the tail at 1. The body's a wave that gets wider towards the tail.
  vec2 p = vAt; float u = 0.5 - p.x, bend = (0.015 + 0.085 * u * u) * sin(u * 5.2 - vLook.x) - vLook.y * (u - 0.35) * (u - 0.35) * sign(u - 0.35) * 0.0 + vLook.y * (u - 0.3) * (u - 0.3) * 0.9; p.y -= bend; float blur = (uShadow.z > 0.0 ? 5.0 : 0.8) / vLong, seed = vLook.z;
  float b = clamp(u / 0.76, 0.0, 1.0), half1 = 0.118 * pow(b, 0.42) * pow(1.0 - b * 0.86, 0.72) * 1.35; float body = u < 0.0 ? length(p - vec2(0.5, 0)) : abs(p.y) - half1; if (u > 0.76) body = max(body, u - 0.76);
  // The tail's a thin fan with a notch in it. The side fins paddle a bit.
  float t = clamp((u - 0.70) / 0.30, 0.0, 1.0), tail = max(abs(p.y) - (0.020 + 0.115 * sqrt(t) * (0.55 + 0.45 * t)), max(0.70 - u, u - 1.0 + 0.09 * smoothstep(0.10, 0.0, abs(p.y)))); float side = 0.10 * sin(vLook.x * 0.5); vec2 m = vec2(p.x, abs(p.y)); float fins = min(leaf(m, vec2(0.24, 0.085), vec2(0.13 + side * 0.4, 0.225), 0.048), leaf(m, vec2(-0.08, 0.075), vec2(-0.16, 0.150), 0.027));
  float solid = smoothstep(blur, -blur, body), thin = max(smoothstep(blur, -blur, tail), smoothstep(blur, -blur, fins)); if (uShadow.z > 0.0) { outColor = vec4(0, 0, 0, max(solid, thin * 0.6) * uShadow.z); return; } if (max(solid, thin) < 0.004) discard;
  // Every koi has its own patches: white, orange or gold, and some have black as well.
  vec3 white = vec3(0.97, 0.94, 0.88), warm = mix(vec3(0.95, 0.24, 0.05), vec3(1.0, 0.55, 0.08), fract(seed * 7.3)); vec2 q = vec2(u, p.y) * vec2(6.0, 7.5) + seed * 90.0; float kind = fract(seed * 13.7), patch1 = smoothstep(0.46, 0.52, fbm(q) + (kind > 0.72 ? 0.5 : 0.02)), ink = kind < 0.42 ? smoothstep(0.60, 0.64, fbm(q * 1.4 + 40.0)) : 0.0;
  vec3 c = mix(white, warm, patch1); c = mix(c, vec3(0.06, 0.06, 0.09), ink); float r = clamp(p.y / max(half1, 0.01), -1.0, 1.0), high = sqrt(max(0.0, 1.0 - r * r)); vec2 s = vec2(u * vLong * 0.62, p.y * vLong * 0.62); s.x += 0.5 * mod(floor(s.y), 2.0); float scale = length(fract(s) - vec2(0.3, 0.5));
  c *= 0.50 + 0.56 * high; c *= 1.0 - 0.13 * smoothstep(0.35, 0.65, scale) * smoothstep(0.16, 0.26, u); c += vec3(1.0, 0.97, 0.9) * exp(-sq((r + 0.25) / 0.20)) * 0.16; c = mix(c, c * 0.72, smoothstep(0.018, 0.0, abs(p.y)) * smoothstep(0.25, 0.32, u) * smoothstep(0.62, 0.5, u)); c = mix(c, vec3(0.03), smoothstep(0.017, 0.010, length(vec2(u - 0.075, abs(p.y) - 0.060))));
  vec3 f = mix(white, warm, 0.35 + 0.3 * patch1) * (0.72 + 0.30 * sin(atan(p.y, u - 0.6) * 46.0) * 0.5); vec4 o = vec4(f, 1.0) * thin * 0.82; o = vec4(c, 1.0) * solid + o * (1.0 - solid); outColor = o;
}`;
/** Turn a fish towards where it would like to go, away from stones and the others. `far` says how far a place is from a stone, and which way is out. */
export function steer(f, dt, { W, H, far, food = [], others = [], scare = null }) {
  let x = Math.cos(f.turn) * 0.8, y = Math.sin(f.turn) * 0.8; f.mind += dt * (0.5 + f.seed); x += 0.6 * Math.cos(f.mind * 1.3 + f.seed * 40); y += 0.6 * Math.sin(f.mind * 0.9 + f.seed * 70);
  // It looks at its nose and a bit further on.
  for (const [ahead, k] of [[f.long * 0.55, 1.6], [f.long * 1.15, 0.9]]) { const px = f.x + Math.cos(f.turn) * ahead, py = f.y + Math.sin(f.turn) * ahead, [d, ox, oy] = far(px, py), near = Math.max(0, 1 - d / 26); x += ox * near * 2.6 * k; y += oy * near * 2.6 * k; for (const [v, size, set] of [[px, W, 0], [py, H, 1]]) { const push = Math.max(0, 1 - v / 34) - Math.max(0, 1 - (size - v) / 34); if (set) y += push * 2.4 * k; else x += push * 2.4 * k; } }
  for (const o of others) if (o !== f) { const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy) || 1; if (d < 46) { x += dx / d * (1 - d / 46) * 1.5; y += dy / d * (1 - d / 46) * 1.5; } }
  let want = 26 + 12 * f.seed, best = 1e9, meal = null; for (const g of food) { const d = Math.hypot(g.x - f.x, g.y - f.y); if (d < best && d < 260) { best = d; meal = g; } } if (meal) { x += (meal.x - f.x) / best * 3.2; y += (meal.y - f.y) / best * 3.2; want = 85; }
  if (scare) { const dx = f.x - scare.x, dy = f.y - scare.y, d = Math.hypot(dx, dy) || 1; if (d < 90) { x += dx / d * 4; y += dy / d * 4; f.rush = 1; } } f.rush = Math.max(0, f.rush - dt * 0.8); want += 130 * f.rush;
  const to = Math.atan2(y, x) - f.turn, by = Math.atan2(Math.sin(to), Math.cos(to)), rate = Math.max(-2.6, Math.min(2.6, by * 2.4)) * (1 + f.rush); f.rate += (rate - f.rate) * (1 - Math.exp(-dt * 6)); f.turn += f.rate * dt; f.go += (want - f.go) * (1 - Math.exp(-dt * 2.2)); f.x += Math.cos(f.turn) * f.go * dt; f.y += Math.sin(f.turn) * f.go * dt; f.beat += dt * (2.2 + f.go * 0.085); f.x = Math.max(4, Math.min(W - 4, f.x)); f.y = Math.max(4, Math.min(H - 4, f.y)); return meal && Math.hypot(meal.x - f.x - Math.cos(f.turn) * f.long * 0.5, meal.y - f.y - Math.sin(f.turn) * f.long * 0.5) < 11 ? meal : null;
}
// #endregion koi

// #region pads
// Lily pads and food. Each is one square, drawn into the same picture, and the pads leave their shade in another one.
const PAD_VERTEX = `#version 300 es
in vec4 aPad; in vec2 aKind; uniform vec2 uSize; uniform float uClock; uniform vec3 uShadow; out vec2 vAt; flat out vec4 vPad; flat out vec2 vKind;
void main() { float r = aPad.z; vAt = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * (r * 1.06 + (uShadow.z > 0.0 ? 8.0 : 1.0)); vPad = aPad; vKind = aKind; vec2 sway = aKind.x < 0.5 ? vec2(0) : 1.4 * vec2(sin(uClock * 0.5 + aPad.w), cos(uClock * 0.4 + aPad.w * 2.0)); gl_Position = vec4((aPad.xy + sway + vAt + uShadow.xy) / uSize * 2.0 - 1.0, 0, 1); }`;
const PAD = `#version 300 es
precision highp float; precision highp int; in vec2 vAt; flat in vec4 vPad; flat in vec2 vKind; uniform float uClock; uniform vec3 uShadow; out vec4 outColor;
${COMMON}
void main() {
  vec2 q = vAt; float r = vPad.z, l0 = length(q); if (vKind.x < 0.5) { float a = smoothstep(2.9, 2.0, l0); outColor = vec4(vec3(0.50, 0.27, 0.10) * (1.1 - 0.12 * q.y) * a, a); return; }
  // How far out you are, and the notch.
  float an = atan(q.y, q.x) - vPad.w - 0.08 * sin(uClock * 0.3 + vPad.w); an = atan(sin(an), cos(an)); float k = max(l0 - r * (1.0 + 0.025 * sin(an * 9.0)), l0 > 2.0 ? (0.20 - abs(an)) * l0 : -1.0); if (uShadow.z > 0.0) { outColor = vec4(0, 0, 0, uShadow.z * smoothstep(7.0, -7.0, k)); return; }
  float l = l0 / r, vein = smoothstep(0.10, 0.0, abs(fract(an * 11.0 / 6.2832) - 0.5) * l) * smoothstep(1.0, 0.7, l); vec3 g = mix(vec3(0.13, 0.36, 0.13), vec3(0.36, 0.58, 0.20), 0.45 * hash(vPad.zw) + 0.4 * l + 0.18 * noise(q * 0.3 + 40.0)); g += vec3(0.16, 0.18, 0.07) * vein; g *= 0.94 + 0.24 * dot(normalize(q + 0.01), vec2(-0.6, -0.8)) * l; g = mix(g, vec3(0.50, 0.30, 0.16), smoothstep(0.93, 1.0, l) * 0.6); float a = smoothstep(0.7, -0.5, k); vec3 c = g;
  if (vKind.y > 0.5) { vec2 f = q - vec2(r * 0.18, -r * 0.16); float d = length(f), t = atan(f.y, f.x), R0 = r * 0.52; c *= 1.0 - 0.4 * smoothstep(R0 * 1.15, R0 * 0.6, length(f - vec2(3, 5))); for (int m = 0; m < 3; m++) { float R = R0 * (1.0 - 0.27 * float(m)), petals = 8.0 - float(m), w = abs(fract(t * petals / 6.2832 + 0.35 * float(m)) - 0.5) * 2.0, reach = R * (1.0 - 0.50 * pow(w, 2.2)), on = smoothstep(0.6, -0.5, d - reach); c = mix(c, mix(vec3(1.0, 0.92, 0.95), vec3(0.95, 0.42, 0.62), smoothstep(R * 0.35, R, d) * (0.9 - 0.25 * float(m))) * (1.0 - 0.28 * w), on); a = max(a, on); } c = mix(c, vec3(1.0, 0.80, 0.22) * (0.8 + 0.3 * hash(floor(f * 1.4))), smoothstep(3.6, 2.8, d)); }
  outColor = vec4(c * a, a);
}`;
// #endregion pads
// Shade from the stones, and the net of light, in a small picture.
const LIGHT = `
uniform sampler2D uShape; uniform vec2 uSize; uniform float uClock;
// Light that the waves gather into bright lines on the bottom.
float net(vec2 p) { vec2 q = p * 0.034; float t = uClock * 0.35, a = 1.0; for (int i = 0; i < 3; i++) { q += 0.55 * vec2(sin(q.y * 1.7 + t + float(i) * 2.0), cos(q.x * 1.5 - t * 0.8 + float(i))); a = min(a, abs(sin(q.x + 0.6 * q.y + float(i) * 1.3)) + 0.05); q = q.yx * 1.25 + 3.0; } return pow(1.0 - clamp(a, 0.0, 1.0), 9.0); }
void main() { vec2 p = vUv * uSize; outColor = vec4(net(p), 0, 0, smoothstep(16.0, -14.0, texture(uShape, (p - vec2(12, 20)) / uSize).x) * 0.62); }`;
const SKY = COMMON + 'uniform vec2 uSize; void main() { outColor = vec4(smoothstep(0.42, 0.80, fbm(vUv * uSize * 0.0084 + vec2(0, 3)))); }';
// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uShape, uWater, uFish, uBed, uStone, uLight, uSky, uTops; uniform vec2 uSize; uniform vec3 uCaret; uniform float uClock; 
void main() {
  vec2 p = vUv * uSize, e = 1.6 / uSize; float hx = texture(uWater, vUv + vec2(e.x, 0)).x - texture(uWater, vUv - vec2(e.x, 0)).x, hy = texture(uWater, vUv + vec2(0, e.y)).x - texture(uWater, vUv - vec2(0, e.y)).x; vec2 slope = 2.4 * vec2(hx, hy) + 0.05 * (vec2(noise(p * 0.05 + uClock * 0.35), noise(p * 0.05 + 40.0 - uClock * 0.3)) - 0.5);
  float d = texture(uShape, vUv).x, side = texture(uShape, (p - vec2(0, 9.0)) / uSize).x; vec2 bent = p + slope * 34.0; vec3 c = texture(uBed, bent / uSize).rgb * 1.45;
  // Under the water: shade from the stones and pads, the net of light, then the fish.
  vec4 under = texture(uLight, (bent + slope * 20.0) / uSize); float dark = under.a, light = under.r; c *= 1.0 - dark; c += vec3(0.72, 0.90, 0.58) * light * 0.62 * (1.0 - dark);
  c = mix(c, vec3(0.055, 0.235, 0.190), 0.46); vec4 fish = texture(uFish, bent / uSize); c = c * (1.0 - fish.a) + fish.rgb * (1.02 + 0.45 * light * (1.0 - dark)) * (1.0 - 0.5 * dark) * vec3(0.90, 1.0, 0.93);
  // On top of it: the sky, with a few clouds, and the sun on the waves.
  vec3 n = normalize(vec3(-slope * 2.6, 1.0)); float cloud = texture(uSky, 0.15 + 0.7 * vUv + n.xy * 0.25 + 0.14 * vec2(sin(uClock * 0.03), cos(uClock * 0.023))).r; vec3 sky = mix(vec3(0.20, 0.38, 0.52), vec3(0.88, 0.94, 0.95), cloud); c = mix(c, sky, 0.10 + 0.16 * cloud * (1.0 - vUv.y * 0.6) + 0.5 * clamp(dot(slope, vec2(-0.8, -1.0)), 0.0, 0.8)); float sun = max(dot(n, normalize(vec3(-0.36, -0.50, 0.80))), 0.0); c += vec3(1.0, 0.96, 0.85) * pow(sun, 60.0) * 0.8;
  // Water is a bit brighter where it touches a stone.
  c = mix(c, vec3(0.75, 0.90, 0.86), smoothstep(2.4, 0.4, abs(min(d, side) - 1.6)) * 0.30);
  vec4 tops = texture(uTops, vUv + slope * 4.0 / uSize);
  // The stones: a wet side towards you, and a top with moss on it.
  if (side < 0.8 || d < 0.8) { float edge = clamp(-d, 0.0, 40.0); vec4 s = texture(uStone, vUv); vec3 wall = s.rgb * mix(0.20, 0.46, smoothstep(0.0, 9.0, -side)) * vec3(0.86, 1.0, 0.94); c = mix(c, wall, smoothstep(0.8, -0.6, side) * step(0.0, d)); vec2 g = vec2(texture(uShape, vUv + vec2(e.x, 0)).x - texture(uShape, vUv - vec2(e.x, 0)).x, texture(uShape, vUv + vec2(0, e.y)).x - texture(uShape, vUv - vec2(0, e.y)).x); g = length(g) > 0.01 ? normalize(g) : vec2(0); float lit = dot(g, vec2(-0.58, -0.80)) * smoothstep(6.0, 0.5, edge); float moss = s.a * (0.55 + 0.45 * smoothstep(10.0, 1.0, edge)), tuft = noise(p * 0.9) * 0.6 + noise(p * 2.1) * 0.4; vec3 top = mix(s.rgb * vec3(0.98, 0.98, 0.95), mix(vec3(0.13, 0.27, 0.07), vec3(0.47, 0.60, 0.17), tuft), moss * 0.9) * (1.14 + 0.46 * lit); c = mix(c, top, smoothstep(0.7, -0.6, d)); }
  c = c * (1.0 - tops.a) + tops.rgb;
  if (uCaret.z > 0.0) { vec2 k = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.3, uCaret.z * 0.5); c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(1.2, 0.0, length(max(k, 0.0)))); }
  if (p.y > ${BASE - 6}.0) c *= 1.0 - 0.45 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a; c *= 1.06 - 0.5 * dot(vUv - 0.5, vUv - 0.5) * 1.4; c = c / (1.0 + max(c - 0.8, 0.0) * 0.6); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, settle = 0, owed = 0, edited = true, hand = null, scare = null, map = null, fish = [], food = [], pads = [], drops = [];
const MAP = `uniform sampler2D uInk; void main() { vec4 s = texture(uInk, vUv); outColor = vec4(clamp((s.x + 20.0) / 120.0, 0.0, 1.0), s.yz * 0.5 + 0.5, 1); }`;
/** How far a place is from a stone, and which way is out. */
const far = (x, y) => { const c = Math.max(0, Math.min(map.w - 1, Math.floor(x / CELL))), r = Math.max(0, Math.min(map.h - 1, Math.floor(y / CELL))), i = (r * map.w + c) * 4, d = map.px; return [d[i] / 255 * 120 - 20, d[i + 1] / 127.5 - 1, d[i + 2] / 127.5 - 1]; };
/** Pads float where there's room for them. The ones that still fit stay where they are. */
function float(W) { pads = pads.filter((p) => far(p.x, p.y)[0] > p.r + 3); for (let i = 0; i < 500 && pads.length < PADS; i++) { const r = 15 + Math.random() * 15, x = Math.random() * W, y = 6 + Math.random() * (BASE - 30); if (far(x, y)[0] > r + 5 && far(x, y)[0] < r + 90 && pads.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r - 1)) pads.push({ x, y, r, turn: Math.random() * 6.28 }); } pads.sort((a, b) => b.r - a.r); }
const drop = (x, y, n = 5) => { for (let i = 0; i < n && food.length < 24; i++) { const a = Math.random() * 6.28, l = Math.random() * 20; food.push({ x: Math.max(8, Math.min(canvas.clientWidth - 8, x + Math.cos(a) * l)), y: Math.max(8, Math.min(BASE - 16, y + Math.sin(a) * l)), age: -Math.random() * 0.3 }); } };
const scene = pageScene(canvas, page, {
  name: 'koi-pond', status: $('status'), onPlain: () => { feed.hidden = true; },
  setup({ sim, W, H, w }) {
    const n = (f) => [Math.round(W * f), Math.round(H * f)], k = { ink: new InkDistance(sim, W, H, 1.5, 1), finish: new SharpFinish(sim, W, H, w, 1.9), shape: sim.pair(...n(1), 'rgba16f'), water: sim.pair(...n(0.5), 'rgba16f'), fish: sim.target(...n(1.9)), tops: sim.target(...n(1.9)), light: sim.target(...n(0.7)), sky: sim.target(...n(0.4)), pads: new Instances(sim, PAD_VERTEX, PAD, { aPad: 4, aKind: 2 }, PADS + 24), bed: sim.target(...n(1.5)), stone: sim.target(...n(1.5)), map: sim.target(Math.ceil(W / CELL), Math.ceil(H / CELL)), koi: new Instances(sim, KOI_VERTEX, KOI, { aBody: 4, aLook: 4 }, MOST), fresh: true }; for (const [name, f] of Object.entries({ pRise: RISE, pWater: WATER, pMap: MAP, pLight: LIGHT, pLook: LOOK })) k[name] = sim.program(f); for (const [f, to] of [[BED, k.bed], [GROWN, k.stone], [SKY, k.sky]]) { const once = sim.program(f); sim.run(once, to, { uSize: [W, H] }); sim.gl.deleteProgram(once.p); } edited = true; pads = [];
    k.free = () => { k.ink.free(); k.finish.free(); k.koi.free(); k.pads.free(); sim.free(k.shape, k.water, k.fish, k.bed, k.stone, k.map, k.tops, k.light, k.sky); for (const p of [k.pRise, k.pWater, k.pMap, k.pLight, k.pLook]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; settle -= dt;
    if (edited) { edited = false; settle = 3; k.ink.update(tex); sim.run(k.pMap, k.map, { uInk: k.ink.map }); map = { px: sim.read(k.map), w: k.map.w, h: k.map.h }; float(W); }
    const go = still || k.fresh ? 1 : 1 - Math.exp(-dt * 5); sim.run(k.pRise, k.shape.write, { uOld: k.shape.read, uInk: k.ink.map, uGo: go }); k.shape.swap(); if (k.fresh) { sim.run(k.pRise, k.shape.write, { uOld: k.shape.read, uInk: k.ink.map, uGo: 1 }); k.shape.swap(); } k.fresh = false;
    const want = Math.round(1 + (MOST - 1) * many.valueAsNumber / 100); while (fish.length < want) { const seed = (fish.length * 0.61803 + 0.21) % 1; let x = 40, y = 40; for (let i = 0; i < 60; i++) { x = 30 + Math.random() * (W - 60); y = 30 + Math.random() * (BASE - 70); if (far(x, y)[0] > 14) break; } fish.push({ x, y, seed, turn: Math.random() * 6.28, rate: 0, go: 20, rush: 0, mind: seed * 50, beat: seed * 9, long: 58 + 34 * ((seed * 5.3) % 1) }); } fish.length = want;
    if (!still) { clock += dt; owed = Math.min(owed + dt, STEP * 6); }
    const from = hand?.path[0] ?? hand?.at ?? [0, 0]; if (hand) hand.path.length = 0; let first = true; for (; owed >= STEP; owed -= STEP) {
      for (const g of food) { const was = g.age; g.age += STEP; if (was < 0 && g.age >= 0) drops.push([g.x, g.y, 0.3, 0]); } const out = { W, H: BASE - 6, far, food: food.filter((g) => g.age > 0), others: fish, scare }; for (const f of fish) { const meal = steer(f, STEP, out); if (meal && food.includes(meal)) { food.splice(food.indexOf(meal), 1); out.food = out.food.filter((g) => g !== meal); drops.push([meal.x, meal.y, 0.4, 0]); } } scare = null;
      const now = drops.splice(0, 8); sim.run(k.pWater, k.water.write, { uOld: k.water.read, uShape: k.shape.read, uSize, uCell: [1 / k.water.w, 1 / k.water.h], uFrom: from, uTo: hand?.at ?? [0, 0], uPoke: hand && first ? 1 : 0, 'uDrop[0]': { list: Array.from({ length: 8 }, (_, i) => now[i] ?? [0, 0, 0, 0]).flat(), size: 4 } }); k.water.swap(); first = false;
    }
    fish.forEach((f, i) => k.koi.data.set([f.x, f.y, f.turn, f.long, f.beat, Math.max(-1.2, Math.min(1.2, -f.rate * 0.45)), f.seed, 0], i * 8)); const gl = sim.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, k.fish.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); k.koi.draw(k.fish, fish.length, { uSize, uShadow: [9, 15, 0.42] }); k.koi.draw(k.fish, fish.length, { uSize, uShadow: [0, 0, 0] });
    [...pads.map((p, i) => [p.x, p.y, p.r, p.turn, 1, i < 2 ? 1 : 0]), ...food.map((g) => [g.x, g.y, g.age > 0 ? 3 : 0, 0, 0, 0])].forEach((v, i) => k.pads.data.set(v, i * 6)); sim.run(k.pLight, k.light, { uShape: k.shape.read, uSize, uClock: clock }); k.pads.draw(k.light, pads.length, { uSize, uClock: clock, uShadow: [12, 20, 0.55] }); gl.bindFramebuffer(gl.FRAMEBUFFER, k.tops.fbo); gl.clear(gl.COLOR_BUFFER_BIT); k.pads.draw(k.tops, pads.length + food.length, { uSize, uClock: clock, uShadow: [0, 0, 0] });
    k.finish.run(k.pLook, { uPage: tex, uShape: k.shape.read, uWater: k.water.read, uFish: k.fish, uBed: k.bed, uStone: k.stone, uLight: k.light, uSky: k.sky, uTops: k.tops, uSize, uCaret: caretBox(canvas, words), uClock: clock }, { page: tex, from: BASE - 2 });
    return !still && (calm < REST || settle > 0 || !!hand);
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const p = place(e); hand = { at: p, path: [], from: p, far: 0 }; wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; const p = place(e); hand.path.push(hand.at); hand.far += Math.hypot(p[0] - hand.at[0], p[1] - hand.at[1]); hand.at = p; if (hand.far > 14) scare = { x: p[0], y: p[1] }; wake(); });
// A tap drops some food in. A drag stirs the water, and they don't like that.
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; if (t === 'pointerup' && hand.far < 10 && !reduced.matches && (!map || far(...hand.at)[0] > 2)) drop(...hand.at); const h = hand; setTimeout(() => { if (hand === h) hand = null; }, 40); wake(); });
fitType(words, { most: 122, least: 50, room: () => 372, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the pond, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (map && !reduced.matches) for (let i = 0, n = 0; i < 200 && n < 3; i++) { const x = 30 + Math.random() * (canvas.clientWidth - 60), y = 24 + Math.random() * (BASE - 60); if (far(x, y)[0] > 16) { drop(x, y, 6); n++; } } wake(); });
// #endregion hand
window.__pond = { get frames() { return scene.frames; }, get fish() { return fish; }, get food() { return food.length; }, far: (x, y) => far(x, y), set calm(v) { calm = v; settle = 0; } };

// ---------------------------------------------------------------- live checks
const swim = (secs, extra) => { const ring = (x, y) => { const dx = x - 200, dy = y - 200, l = Math.hypot(dx, dy) || 1; return [l - 70, dx / l, dy / l]; }, f = { x: 60, y: 200, turn: 0, rate: 0, go: 20, rush: 0, mind: 0, beat: 0, seed: 0.4, long: 70 }; let least = 1e9, meal = 0; for (let i = 0; i < secs * 60; i++) { if (steer(f, 1 / 60, { W: 400, H: 400, far: ring, ...extra }) && !meal) meal = i / 60; least = Math.min(least, ring(f.x, f.y)[0]); } return { least, meal }; };
const tests = [
  { name: 'A fish goes round a stone', expect: 'pass', why: 'Aim one straight at a round stone in plain script, let it swim for a minute, and see how close its middle gets', run: async () => { const { least } = swim(60, {}); return need(least > 0, `The closest it got was ${least.toFixed(0)} px from the edge.`); } },
  { name: 'It finds food on the far side', expect: 'pass', why: 'Put some food behind the same stone, and time how long the fish takes to get to it', run: async () => { const { meal } = swim(40, { food: [{ x: 340, y: 200 }] }); return need(meal > 0, `It ate it after ${meal.toFixed(1)} seconds.`); } },
];
runTests($('tests'), supported ? tests : []);
