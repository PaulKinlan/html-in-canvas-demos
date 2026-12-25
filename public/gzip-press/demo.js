// A hydraulic press that squashes text to the size CompressionStream gets it down to.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('press'), page = $('page'), sheet = $('sheet'), what = $('what'), push = $('push'), was = $('was'), now = $('now'), reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region squash
/** Put bytes through a compression or decompression stream and hand back what comes out. */
export async function through(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
const squash = (bytes) => through(bytes, new CompressionStream('deflate-raw')), spring = (bytes) => through(bytes, new DecompressionStream('deflate-raw'));
// #endregion squash

// #region sheets
const LAUGH = 'ha '.repeat(120).trim(), TYGER = 'Tyger Tyger, burning bright,\nIn the forests of the night;\nWhat immortal hand or eye,\nCould frame thy fearful symmetry?\n\nIn what distant deeps or skies,\nBurnt the fire of thine eyes?\nOn what wings dare he aspire?\nWhat the hand, dare seize the fire?\n\nAnd what shoulder, & what art,\nCould twist the sinews of thy heart?\nAnd when thy heart began to beat,\nWhat dread hand? & what dread feet?', DATA = JSON.stringify(['tea', 'milk', 'bread', 'eggs', 'jam', 'rice', 'soap', 'salt'].map((item, id) => ({ id, item, price: 1.5 + id, stock: true })));
// Random bytes aren't text, so each one's shown as a braille pattern. There are 256 of those, one for every byte.
const dots = (bytes) => Array.from(bytes, (b) => String.fromCodePoint(0x2800 + b)).join(''), letters = (s) => ({ bytes: new TextEncoder().encode(s), text: s });
const SHEETS = { laugh: () => letters(LAUGH), poem: () => letters(TYGER), data: () => letters(DATA), noise: () => { const bytes = crypto.getRandomValues(new Uint8Array(168)); return { bytes, text: dots(bytes) }; } };
let bytes, small, ratio = 1, job = 0;
async function load() { const mine = ++job, s = SHEETS[what.value](); sheet.className = what.value; sheet.textContent = s.text; bytes = s.bytes; small = null; was.textContent = `${bytes.length} bytes`; now.textContent = ' '; down = false; push.textContent = 'Press'; wake(); const z = await squash(bytes); if (mine !== job) return; small = z; ratio = z.length / bytes.length; }
async function toggle() { if (!small) return; const mine = job; if (!down) { down = true; now.textContent = `${small.length} bytes`; push.textContent = 'Let go'; wake(); return; }
  const back = await spring(small); if (mine !== job) return; const same = back.length === bytes.length && back.every((b, i) => b === bytes[i]); down = false; now.textContent = same ? 'All back' : 'Not the same'; push.textContent = 'Press'; wake(); }
// #endregion sheets

// #region folds
// The sheet is 18 pleats of different lengths. The top one gives way first, and none goes flatter than the compressed size.
const N = 18, cut = [0]; for (let i = 0; i < N; i++) cut.push(cut[i] + 0.7 + 0.6 * Math.abs(Math.sin(i * 12.9 + 1.7))); { const all = cut[N]; cut.forEach((v, i) => { cut[i] = v / all; }); }
/** How flat each pleat is when the whole sheet is `part` of its full height. */
export function pleats(part, least) { if (part >= 1) return Array(N).fill(part); const at = (f) => Array.from({ length: N }, (_, i) => { const x = Math.min(1, Math.max(0, (f * (N + 4) - i) / 4)); return 1 + (Math.min(least, part) - 1) * x * x * (3 - 2 * x); }), sum = (c) => c.reduce((n, v, i) => n + v * (cut[i + 1] - cut[i]), 0); let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (sum(at(m)) > part) a = m; else b = m; } return at(b); }
// #endregion folds

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 rod(float x) { x = clamp(x, -1.0, 1.0); return vec3(0.20, 0.215, 0.23) + vec3(0.72, 0.75, 0.78) * (0.55 * exp(-pow(abs(x + 0.42) * 4.2, 2.0)) + 0.95 * exp(-pow(abs(x + 0.40) * 13.0, 2.0)) + 0.22 * exp(-pow(abs(x - 0.68) * 5.0, 2.0))) - 0.13 * smoothstep(0.65, 1.0, abs(x)); }`;

// #region press
// The frame of the press keeps still, so it's drawn once.
const FRAME = COMMON + `
uniform vec2 uSize; uniform vec4 uSheet; uniform float uLow;
vec3 enamel(vec2 p, vec3 c) { float n = noise(p * 0.42), m = noise(p * 0.42 + vec2(0.7, 0.9)); return c * (0.94 + 0.35 * (n - m)) * (0.93 + 0.14 * noise(p * 0.03)); }
void part(inout vec3 c, vec2 p, vec4 r, float round, vec3 col) { float s = box(p - r.xy - vec2(5, 9), r.zw, round); c *= 1.0 - 0.6 * smoothstep(14.0, -4.0, s); float d = box(p - r.xy, r.zw, round); if (d > 0.0) return; vec2 e = vec2(box(p - r.xy + vec2(1, 0), r.zw, round) - d, box(p - r.xy + vec2(0, 1), r.zw, round) - d); c = enamel(p, col) * (1.05 - 0.25 * (p.y - r.y) / r.w * 0.5) + smoothstep(-4.0, -0.5, d) * dot(e, vec2(0.10, 0.22)); }
void bolt(inout vec3 c, vec2 p, vec2 at) { vec2 q = p - at; float l = length(q); c *= 1.0 - 0.5 * smoothstep(13.0, 7.0, length(q - vec2(2, 3))); if (l < 9.0) { float a = atan(q.y, q.x), h = 7.6 / cos(mod(a + 0.3, 1.0472) - 0.5236) * 0.94; c = vec3(0.55, 0.57, 0.58) * (0.8 - 0.045 * q.y); if (l < h) c = vec3(0.68, 0.70, 0.71) * (0.86 - 0.02 * (q.x + q.y)); if (abs(l - h) < 0.7) c *= 0.72; } }
void main() { vec2 p = vUv * uSize; float base = uSheet.y + uSheet.w, mid = uSize.x * 0.5; vec3 c = vec3(0.085, 0.095, 0.10) * (0.75 + 0.5 * noise(p * vec2(0.04, 0.02))); vec2 l = (p - vec2(mid, uSheet.y + uSheet.w * 0.45)) / vec2(uSize.x * 0.62, uSheet.w * 0.85); c += vec3(0.20, 0.16, 0.10) * exp(-dot(l, l) * 1.6);
  for (int i = 0; i < 2; i++) { float x = i == 0 ? 25.0 : uSize.x - 25.0; c *= 1.0 - 0.55 * smoothstep(30.0, 10.0, abs(p.x - x - 5.0)); if (abs(p.x - x) < 13.0) c = rod((p.x - x) / 13.0); }
  vec3 green = vec3(0.10, 0.34, 0.30); part(c, p, vec4(mid, 104.0, 46.0, 20.0), 6.0, green * 0.85); part(c, p, vec4(mid, 38.0, mid - 6.0, 52.0), 12.0, green); bolt(c, p, vec2(25, 66)); bolt(c, p, vec2(uSize.x - 25.0, 66)); bolt(c, p, vec2(25, 22)); bolt(c, p, vec2(uSize.x - 25.0, 22));
  // A plate with the maker's name goes under the page's own heading.
  { vec2 q = p - vec2(mid, 45); float d = box(q, vec2(min(128.0, mid - 48.0), 27.0), 5.0); c *= 1.0 - 0.5 * smoothstep(5.0, 0.0, d); if (d < 0.0) { c = vec3(0.80, 0.62, 0.30) * (0.80 + 0.18 * noise(vec2(p.x * 0.05, p.y * 2.2)) - 0.006 * q.y); if (abs(d + 4.0) < 0.7) c *= 0.55; } }
  if (p.y > base) { c = vec3(0.60, 0.62, 0.63) * (0.62 + 0.22 * noise(vec2(p.x * 0.025, p.y * 1.7))) * (1.12 - 0.35 * (p.y - base) / 20.0); if (p.y < base + 1.5) c = vec3(0.88, 0.89, 0.88); }
  if (p.y > base + 18.0) { c = enamel(p, green); float s = fract((p.x + p.y) / 34.0); if (p.y < base + 38.0) { c = mix(vec3(0.93, 0.68, 0.08), vec3(0.07), smoothstep(0.48, 0.52, s) * smoothstep(1.0, 0.97, s)); c *= 0.80 + 0.26 * noise(p * 0.11); c *= mix(1.0, 0.55, smoothstep(0.72, 0.80, noise(p * vec2(0.09, 0.30)))); } c *= 0.55 + 0.45 * smoothstep(base + 18.0, base + 23.0, p.y); }
  if (p.y > uLow) c = enamel(p, green * 0.92) * (1.1 - 0.35 * (p.y - uLow) / (uSize.y - uLow)); c *= 1.0 - 0.6 * smoothstep(2.0, 0.0, abs(p.y - uLow));
  outColor = vec4(c, 1); }`;
// #endregion press

// #region paper
// The ram, and the sheet with its pleats. A pleat that's part shut has one side facing the lamp and one facing the floor.
const LOOK = COMMON + `
uniform sampler2D uPage, uFrame; uniform vec2 uSize; uniform vec4 uSheet, uFold[${N}]; uniform float uRam, uTall, uShake, uLow, uHot;
void main() { vec2 p = vUv * uSize; if (p.y < uLow) p.y += uShake; float mid = uSize.x * 0.5, base = uSheet.y + uSheet.w; vec3 c = texture(uFrame, p / uSize).rgb; vec4 t = texture(uPage, vUv);
  float top = base - uTall, half_ = uSheet.z * 0.5, cx = uSheet.x + half_;
  // The sheet's shadow on the back of the press.
  if (p.y < base) { float d = box(p - vec2(cx + 9.0, (top + base) * 0.5 + 9.0), vec2(half_, uTall * 0.5), 4.0); c *= 1.0 - 0.60 * smoothstep(16.0, -8.0, d); } else if (p.y < base + 17.0) c *= 1.0 - 0.55 * smoothstep(12.0, -4.0, abs(p.x - cx - 4.0) - half_) * smoothstep(17.0, 0.0, p.y - base);
  if (p.y > top - 1.0 && p.y < base && abs(p.x - cx) < half_ + 34.0) { float y = clamp(p.y - top, 0.0, uTall - 0.01); vec4 f = uFold[${N - 1}]; float end = uTall, ends = 1.0; int k = ${N - 1};
    for (int i = 0; i < ${N}; i++) { float e = i == ${N - 1} ? uTall : uFold[min(i + 1, ${N - 1})].x; if (y < e) { f = uFold[i]; end = e; ends = i == ${N - 1} ? 1.0 : uFold[i + 1].y; k = i; break; } }
    float x = (y - f.x) / max(end - f.x, 1e-3), flat_ = clamp(f.z, 0.0, 1.0), tilt = sqrt(1.0 - flat_ * flat_), thick = end - f.x; float side = x < 0.5 ? -1.0 : 1.0, out_ = 1.0 - abs(x * 2.0 - 1.0); float j = hash(vec2(k, 3.0)) - 0.5;
    // The tip of a pleat is nearer, so it's wider. That's what makes the edge zigzag.
    float wide = 1.0 + tilt * (0.028 + 0.075 * out_ + 0.03 * j), sx = (p.x - cx - tilt * j * 5.0) / wide; if (abs(sx) < half_) { float s = mix(f.y, ends, x), step_ = (ends - f.y) / max(thick, 0.5) / 5.0; vec4 ink = vec4(0); for (int i = 0; i < 5; i++) ink += texture(uPage, vec2(cx + sx, uSheet.y + clamp(s + (float(i) - 2.0) * step_ * min(1.0, tilt * 4.0), 0.002, 0.998) * uSheet.w) / uSize) * 0.2;
      vec3 paper = vec3(0.955, 0.925, 0.85) * (0.955 + 0.07 * noise(vec2(sx * 0.7, s * uSheet.w * 0.7))); paper = paper * (1.0 - ink.a) + ink.rgb; float fine = smoothstep(2.0, 5.5, thick), crease = tilt * (0.14 * (noise(vec2(sx * 0.045 + float(k) * 7.0, side * 3.0 + s * 9.0)) - 0.5));
      float lit = 1.0 + side * -1.0 * tilt * mix(0.10, 0.34, fine) * (side > 0.0 ? 1.15 : 0.55) + crease; lit *= 1.0 - tilt * 0.42 * fine * smoothstep(0.30, 0.0, out_) - tilt * 0.13; lit += 0.20 * tilt * fine * smoothstep(0.16, 0.0, abs(x - 0.47)); lit *= 1.0 - 0.30 * smoothstep(half_ * 0.55, half_, abs(sx)) * tilt; lit *= 1.0 - 0.40 * smoothstep(20.0, 0.0, p.y - top) * smoothstep(26.0, 0.0, top - uRam); c = paper * lit * (1.03 - 0.10 * (p.x - cx) / half_ * 0.5); c += vec3(0.9, 0.22, 0.02) * uHot * tilt * (0.35 + 0.65 * hash(vec2(k, 9.0))) * 0.35; } }
  // The ram.
  float w = half_ + 26.0; vec2 r = p - vec2(mid, uRam - 19.0); if (p.y > 124.0 && p.y < uRam - 30.0) { c *= 1.0 - 0.45 * smoothstep(52.0, 24.0, abs(p.x - mid - 6.0)); if (abs(p.x - mid) < 31.0) c = rod((p.x - mid) / 31.0) * (0.55 + 0.45 * smoothstep(124.0, 144.0, p.y)); }
  if (p.y > 90.0) { float d = box(r - vec2(0, 5), vec2(w, 19.0), 4.0); if (p.y > uRam) c *= 1.0 - 0.38 * smoothstep(15.0, 0.0, d); d = box(r, vec2(w, 19.0), 4.0); if (d < 0.0) { c = vec3(0.62, 0.64, 0.65) * (0.66 + 0.26 * noise(vec2(p.x * 0.03, (p.y - uRam) * 1.8))) * (1.08 - 0.012 * r.y); c += 0.30 * smoothstep(1.6, 0.4, abs(r.y + 17.5)); c *= 1.0 - 0.35 * smoothstep(12.0, 19.0, r.y); if (abs(abs(r.x) - w + 16.0) < 5.0 && abs(r.y) < 5.0) c *= 0.42; } d = box(r + vec2(0, 25), vec2(48, 8), 3.0); if (d < 0.0 && p.y > 124.0) c = vec3(0.50, 0.52, 0.53) * (1.15 - 0.45 * abs(r.x) / 48.0) * (0.95 - 0.03 * (r.y + 25.0)); }
  bool onSheet = p.y > uSheet.y - 2.0 && p.y < base + 2.0; if (!onSheet) c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1); }`;
// #endregion paper

// #region run
let stirred = true, down = false, ram = 150, tall = 0, speed = 0, shake = 0, hot = 0, clock = 0; function wake() { stirred = true; scene?.wake(); }
const REST = 150;
const scene = pageScene(canvas, page, {
  name: 'gzip-press', status: $('status'),
  setup({ sim, W, H, w }) { const at = [sheet.offsetLeft, sheet.offsetTop, sheet.offsetWidth, sheet.offsetHeight], low = page.querySelector('.low').offsetTop, k = { finish: new SharpFinish(sim, W, H, w, 2.2), look: sim.program(LOOK), frame: sim.target(Math.round(W * 2), Math.round(H * 2), 'rgba8', 'linear'), at, low }, p = sim.program(FRAME); sim.run(p, k.frame, { uSize: [W, H], uSheet: at, uLow: low }); sim.gl.deleteProgram(p.p); if (!tall) tall = at[3]; k.free = () => { k.finish.free(); sim.free(k.frame); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const full = k.at[3], base = k.at[1] + full, goal = down ? base - full * ratio : REST; let left = dt; clock += dt; if (reduced.matches) { ram = goal; tall = down ? full * ratio : full; speed = 0; left = 0; }
    while (left > 1e-4) { const s = Math.min(left, 1 / 120); left -= s; if (down) { const touching = ram > base - full - 1, far = goal - ram; const v = touching ? Math.min(190, 16 + far * 2.6) : 240; const hit = far > 0.01 && ram + v * s >= goal; ram = Math.min(goal, ram + v * s); if (hit) shake = 5; if (touching && far > 1) hot = Math.min(1, hot + s * (1 - ratio) * 0.5); } else ram = Math.max(goal, ram - Math.min(620, 60 + (ram - goal) * 7) * s);
      speed += ((full - tall) * 210 - speed * 9) * s; tall += speed * s; if (tall > base - ram) { tall = base - ram; speed = Math.min(0, speed); } if (tall < full * ratio && ratio < 1) { tall = full * ratio; speed = Math.max(0, speed); } shake *= Math.exp(-s * 9); hot *= Math.exp(-s * (down && ram < goal ? 0 : 0.9)); }
    if (Math.abs(shake) < 0.04) shake = 0; if (hot < 0.01) hot = 0; const settled = Math.abs(ram - goal) < 0.05 && (down || (Math.abs(tall - full) < 0.05 && Math.abs(speed) < 0.5)); if (settled && !down) { tall = full; speed = 0; } if (settled && down) tall = Math.min(tall, base - ram);
    const c = pleats(tall / full, ratio), list = []; let y = 0; c.forEach((v, i) => { list.push(y, cut[i], v, 0); y += v * (cut[i + 1] - cut[i]) * full; });
    k.finish.run(k.look, { uPage: tex, uFrame: k.frame, uSize: [W, H], uSheet: k.at, uFold: { size: 4, list: new Float32Array(list) }, uRam: ram, uTall: tall, uShake: shake * Math.sin(clock * 75), uLow: k.low, uHot: hot }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || !settled || shake > 0 || hot > 0;
  },
});
what.addEventListener('change', load); push.addEventListener('click', toggle); page.addEventListener('submit', (e) => e.preventDefault()); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); load();
// #endregion run
window.__press = { get frames() { return scene.frames; }, get at() { return { ram, tall, ratio, small: small?.length, bytes: bytes?.length, down }; }, toggle };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The same thing over and over goes small', expect: 'pass', why: 'Squash 120 “ha”s and look for less than a twentieth', run: async () => { const a = new TextEncoder().encode(LAUGH), b = await squash(a); return need(b.length < a.length / 20, `${a.length} bytes went down to ${b.length}.`); } },
  { name: 'Random bytes don’t go smaller', expect: 'pass', why: 'Squash 168 random bytes and see that they come out a little bigger', run: async () => { const a = SHEETS.noise().bytes, b = await squash(a); return need(b.length > a.length, `${a.length} bytes came out as ${b.length}.`); } },
  { name: 'Nothing’s lost', expect: 'pass', why: 'Squash the poem, let it go and compare every letter', run: async () => { const s = new TextDecoder().decode(await spring(await squash(new TextEncoder().encode(TYGER)))); return need(s === TYGER, `${s.length} characters came back the same.`); } },
  { name: 'The pleats add up', expect: 'pass', why: 'Fold a sheet to six heights and add its pleats back together', run: async () => { let worst = 0; for (const h of [1, 0.9, 0.7, 0.5, 0.3, 0.2]) worst = Math.max(worst, Math.abs(pleats(h, 0.15).reduce((n, v, i) => n + v * (cut[i + 1] - cut[i]), 0) - h)); return need(worst < 0.001, `The worst was ${(worst * 100).toFixed(3)}% out.`); } },
];
runTests($('tests'), supported ? tests : []);
