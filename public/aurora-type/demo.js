// A form written in the northern lights. Every stroke is the foot of a curtain, and its light is smeared up the
// sky along lines that bend. A finger bends them more.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('sky'), page = $('page'), wind = $('wind');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 45, SHORE = 0.665;             // seconds before it holds still, and how far down the lake starts
const REACH = [16, 46, 120];                // how far up green, blue-green and crimson light fade, in CSS pixels

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
`;
// #region rays
// The feet of the curtains. The ink is broken up along x, a bit differently all the time, and that's what makes rays.
const FEET = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize, uStorm; uniform float uClock, uWind;
void main() {
  vec2 p = vUv * uSize; float ink = texture(uPage, vUv).a; if (ink == 0.0) { outColor = vec4(0, 0, 0, 1); return; } float x = p.x + 9.0 * sin(p.y * 0.02 + uClock * 0.4), fine = noise(vec2(x * 0.42 + uClock * 1.3, uClock * 0.9 + p.y * 0.01)), wide = noise(vec2(x * 0.045 - uClock * (0.25 + 0.5 * uWind), uClock * 0.22 + 4.0 + p.y * 0.012));
  float glow = (0.30 + 1.5 * pow(fine, 2.2)) * smoothstep(0.12, 0.75, wide) * (0.55 + 0.9 * uWind); float d = abs(p.x - uStorm.x) - uStorm.y * 420.0; if (uStorm.y > 0.0) glow *= 1.0 + 4.0 * exp(-d * d / 5000.0) * exp(-uStorm.y * 0.8); outColor = vec4(vec3(ink * glow * (vUv.y > 0.665 ? 0.30 : 1.0)), 1);
}`;
// Light goes up from every foot and fades. Adding a copy from 1 pixel below, then 2, then 4 and so on does the
// whole height in 8 passes. Each copy comes from a little to one side, so the rays lean and curl.
// How far they lean changes slowly over the sky, so it's worked out once a frame in a small picture (LEAN).
const LEAN = COMMON + `
uniform vec2 uSize, uHand, uShove; uniform float uClock, uWind;
void main() { vec2 p = vUv * uSize, d = p - uHand; outColor = vec4((noise(vec2(p.x * 0.011 + uClock * 0.10, p.y * 0.012 - uClock * 0.28)) - 0.5) * (0.95 + 0.7 * uWind) + 0.35 * sin(p.x * 0.021 + uClock * 0.5 + p.y * 0.017) + uShove.x * exp(-dot(d, d) / 9000.0), 0, 0, 1); }`;
const RISE = `
uniform sampler2D uFrom, uLean; uniform vec2 uSize; uniform vec3 uFade; uniform float uFar;
void main() {
  vec2 p = vUv * uSize, from = p + vec2(texture(uLean, vUv).r, 1.0) * uFar; float shore = uSize.y * ${SHORE}, in1 = step(from.y, p.y < shore ? shore : uSize.y);     // light from the lake stays in the lake
  outColor = vec4(texture(uFrom, vUv).rgb + texture(uFrom, from / uSize).rgb * uFade * in1, 1);
}`;
// #endregion rays

// #region look
const LIGHT = `
vec3 light(vec3 r) { return vec3(0.12, 1.0, 0.36) * r.r * 0.105 + vec3(0.04, 0.70, 0.50) * r.g * 0.034 + vec3(0.62, 0.08, 0.50) * r.b * (0.007 + 0.014 * uWind); }
`;
const CORE = `
// The letters themselves: the brightest part, with the rays running through them.
vec3 core(vec2 p) { float ray = noise(vec2((p.x + 5.0 * sin(p.y * 0.05 + uClock * 0.5)) * 0.30 + uClock * 0.9, uClock * 0.7)), slow = noise(vec2(p.x * 0.03 - uClock * 0.6, p.y * 0.01 + uClock * 0.2)); return mix(vec3(0.20, 0.95, 0.46), vec3(0.95, 1.0, 0.93), 0.45 + 0.55 * ray) * (0.72 + 0.5 * slow + 0.25 * ray); }
`;
// The mountains don't move, so they're worked out once: how snowy, and how much of the pixel, for the far and the near ones.
const TALL = 100;
const GROUND = COMMON + `
uniform vec2 uSize;
float ridge(float x, float s, float h) { return h * (0.35 + 0.9 * fbm(vec2(x * s, h))); }
void main() {
  float x = vUv.x * uSize.x, high = (1.0 - vUv.y) * ${TALL}.0; vec2 p = vec2(x, uSize.y * ${SHORE} - high); vec4 g;
  for (int i = 0; i < 2; i++) { float k = float(i), top = ridge(x + k * 300.0, 0.012 - 0.004 * k, 74.0 - 34.0 * k), e = ridge(x + 2.0 + k * 300.0, 0.012 - 0.004 * k, 74.0 - 34.0 * k) - top, snow = smoothstep(0.38, 0.62, fbm(p * vec2(0.055, 0.075) + k * 7.0) * 0.62 + high / 90.0); vec2 one = vec2(snow * (0.45 + 0.35 * clamp(-e * 0.6 + 0.5, 0.0, 1.0)), smoothstep(-0.7, 0.7, top - high)); if (i == 0) g.xy = one; else g.zw = one; }
  outColor = g;
}`;
// The light that falls on them, one row of pixels: a few points of the sky above each place.
const LIT = `
uniform sampler2D uRays; uniform float uWind;` + LIGHT + `
void main() { vec3 lit = vec3(0); for (int i = 0; i < 5; i++) lit += light(texture(uRays, vec2(clamp(vUv.x + (float(i) - 2.0) * 0.16, 0.02, 0.98), ${SHORE} * 0.52)).rgb) + light(texture(uRays, vec2(clamp(vUv.x + (float(i) - 2.0) * 0.2, 0.02, 0.98), ${SHORE} * 0.25)).rgb); outColor = vec4(lit * 0.30 + vec3(0.05, 0.09, 0.12), 1); }`;
// The sky by itself. It's all soft, so it doesn't need every pixel of the screen.
const SKY = COMMON + `
uniform sampler2D uRays, uPage; uniform vec2 uSize; uniform float uClock, uWind;` + LIGHT + CORE + `
// A faint curtain a long way off, so that the sky isn't empty.
vec3 distant(vec2 p) {
  vec3 c = vec3(0); for (int i = 0; i < 2; i++) { float k = float(i), foot = 168.0 + 70.0 * k + 34.0 * sin(p.x * 0.011 + uClock * 0.11 + k * 2.0) + 16.0 * sin(p.x * 0.027 - uClock * 0.17 + k), up = foot - p.y, ray = 0.35 + 0.65 * noise(vec2(p.x * 0.11 + up * 0.012 + uClock * 0.3, uClock * 0.3 + k * 9.0)), patch1 = smoothstep(0.25, 0.8, noise(vec2(p.x * 0.012 + uClock * 0.06, k * 5.0 + uClock * 0.05))); c += (vec3(0.05, 0.38, 0.20) * exp(-max(up, 0.0) / 60.0) + vec3(0.20, 0.05, 0.24) * exp(-max(up, 0.0) / 150.0) * smoothstep(0.0, 90.0, up)) * smoothstep(-7.0, 5.0, up) * ray * patch1; } return c * (0.55 + 0.6 * uWind);
}
void main() {
  vec2 at = vec2(vUv.x, vUv.y * ${SHORE}), p = at * uSize; float y = vUv.y; vec3 c = mix(vec3(0.006, 0.010, 0.030), vec3(0.020, 0.052, 0.080), y * y); vec2 g = p / 7.0, i = floor(g); float s = hash(i);
  if (s > 0.93) { float tw = 0.75 + 0.25 * sin(uClock * (1.0 + 3.0 * s) + s * 90.0); vec2 o = fract(g) - 0.5 - (vec2(hash(i + 3.0), hash(i + 8.0)) - 0.5) * 0.7; c += exp(-dot(o, o) * 60.0) * vec3(0.85, 0.92, 1.0) * tw * (0.25 + 0.9 * hash(i + 5.0)) * (1.0 - 0.6 * y); }
  c += distant(p) + light(texture(uRays, at).rgb); float a = texture(uPage, at).a; if (a > 0.0) c = mix(c, core(p), a * 0.45); outColor = vec4(c, 1);
}`;
// All of it together, at full size.
const LOOK = COMMON + `
uniform sampler2D uRays, uPage, uSky, uGround, uLit; uniform vec2 uSize; uniform float uClock, uWind;` + LIGHT + CORE + `
const float SHORE = ${SHORE};
vec3 view(vec2 p, vec3 lit) {
  float shore = uSize.y * SHORE; vec3 c = texture(uSky, vec2(p.x / uSize.x, p.y / shore)).rgb; if (shore - p.y > ${TALL}.0) return c;
  vec4 g = texture(uGround, vec2(p.x / uSize.x, 1.0 - (shore - p.y) / ${TALL}.0)); vec3 dark = vec3(0.010, 0.016, 0.026), pale = vec3(0.10, 0.15, 0.20); lit = 0.35 + lit * 3.4;
  return mix(mix(c, mix(dark, pale, g.x) * lit, g.y), mix(dark, pale, g.z) * lit * 0.45, g.w);
}
void main() {
  vec2 p = vUv * uSize; float shore = uSize.y * SHORE, a = texture(uPage, vUv).a; vec3 lit = texture(uLit, vec2(vUv.x, 0.5)).rgb, c;
  if (p.y < shore) { c = view(p, lit); if (a > 0.0) c = mix(c, core(p), a * 0.95); }
  else {
    // The lake turns it all over, stretches it and shakes it about.
    float low = p.y - shore, far = 1.0 / (1.0 + low * 0.03); vec2 w = vec2(noise(vec2(p.x * 0.05 * (0.4 + far), low * (0.10 + 0.5 * far) - uClock * 0.9)) - 0.5, noise(vec2(p.x * 0.022, low * (0.16 + 0.8 * far) + uClock * 0.7)) - 0.5); vec2 q = vec2(p.x + w.x * (4.0 + low * 0.10), shore - low * 1.55 + w.y * (6.0 + low * 0.34)); q.y = clamp(q.y, 1.0, shore - 0.5);
    c = vec3(0); for (int i = 0; i < 3; i++) c += view(q - vec2(0, float(i) * (3.0 + low * 0.10)), lit); c = c / 3.0 * mix(0.80, 0.42, smoothstep(0.0, 200.0, low)) + vec3(0.002, 0.006, 0.012); c += lit * 0.10 * exp(-low * 0.25); c += light(texture(uRays, vUv).rgb) * 0.8;
    c = mix(c, vec3(0.80, 1.0, 0.86) * 1.15, a * 0.95);
  }
  c = 1.0 - exp(-c * 1.75); outColor = vec4(pow(c, vec3(0.92)) + (hash(gl_FragCoord.xy + fract(uClock)) - 0.5) / 130.0, 1);
}`;
// #endregion look

// #region run
let clock = 6, calm = 0, storm = 0, stormX = 0, hand = [0, -999], shove = 0, blow = 0.5;
const scene = pageScene(canvas, page, {
  name: 'aurora-type', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const by = Math.min(1.6, w / W), k = { lean: sim.program(LEAN), feet: sim.program(FEET), rise: sim.program(RISE), sky: sim.program(SKY), lit: sim.program(LIT), look: sim.program(LOOK), rays: sim.pair(Math.round(W), Math.round(H), 'rgba16f'), way: sim.target(Math.ceil(W / 6), Math.ceil(H / 6), 'rgba16f'), above: sim.target(Math.round(W * by), Math.round(H * SHORE * by), 'rgba16f'), row: sim.target(Math.round(W), 1, 'rgba16f'), ground: sim.target(w, Math.round(TALL * w / W)) };
    const once = sim.program(GROUND); sim.run(once, k.ground, { uSize: [W, H] }); sim.gl.deleteProgram(once.p);
    k.free = () => { sim.free(k.rays, k.way, k.above, k.row, k.ground); for (const n of ['lean', 'feet', 'rise', 'sky', 'lit', 'look']) sim.gl.deleteProgram(k[n].p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const t = reduced.matches ? 0 : dt, want = wind.valueAsNumber / 100; calm += dt; clock += t * (0.6 + 1.1 * blow); blow += (want - blow) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 3)); shove *= Math.exp(-dt * 1.7); if (storm > 0) { storm += dt; if (storm > 6) storm = 0; }
    const uSize = [W, H], gust = Math.min(1.6, blow + (storm ? 1.1 * Math.exp(-storm * 0.7) : 0)), uStorm = [stormX, storm], base = { uSize, uClock: clock, uWind: gust };
    sim.run(k.feet, k.rays.write, { uPage: tex, uStorm, ...base }); k.rays.swap(); const fade = REACH.map((r) => Math.exp(-1 / (r * (0.62 + 0.75 * gust))));
    sim.run(k.lean, k.way, { uHand: hand, uShove: [shove, 0], ...base });
    for (let uFar = 1; uFar <= 128; uFar *= 2) { sim.run(k.rise, k.rays.write, { uFrom: k.rays.read, uLean: k.way, uSize, uFar, uFade: fade.map((v) => v ** uFar) }); k.rays.swap(); }
    const uRays = k.rays.read; sim.run(k.lit, k.row, { uRays, uWind: gust }); sim.run(k.sky, k.above, { uRays, uPage: tex, ...base });
    sim.run(k.look, null, { uRays, uPage: tex, uSky: k.above, uGround: k.ground, uLit: k.row, ...base });
    return !reduced.matches && (calm < REST || storm > 0) || Math.abs(want - blow) > 0.003;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(), at = [e.clientX - r.left, e.clientY - r.top]; if (hand[1] > -900) shove = Math.max(-2.4, Math.min(2.4, shove - (at[0] - hand[0]) * 0.05)); hand = at; wake(); });
canvas.addEventListener('pointerleave', () => { hand = [hand[0], -999]; });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); stormX = canvas.clientWidth / 2; storm = reduced.matches ? 0 : 0.01; wake(); });
// #endregion hand
window.__sky = { get frames() { return scene.frames; }, get clock() { return clock; }, get storm() { return storm; }, get shove() { return shove; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the curtains stand', expect: 'pass', why: 'Draw white text with no background, and count the columns of pixels with ink in them',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff;font:900 60px/70px system-ui">Up</div>', 240, 70), { data, width, height } = pixels(f); let feet = 0; for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) if (data[(y * width + x) * 4 + 3] > 128) { feet++; break; } return need(feet > 40 && feet < width * 0.7, `${feet} of ${width} columns have a foot in them.`); } },
  { name: 'Eight passes add up a whole column of light', expect: 'pass', why: 'Smear one column of 256 points in plain script, once by adding up every point below each one and once in eight doubling passes, and compare',
    run: async () => { const n = 256, fade = Math.exp(-1 / 46), feet = Array.from({ length: n }, (_, i) => (i * 73) % 97 < 9 ? 1 : 0), slow = feet.map((_, i) => { let s = 0; for (let j = i; j < n; j++) s += feet[j] * fade ** (j - i); return s; }); let a = feet.slice(); for (let far = 1; far <= 128; far *= 2) a = a.map((v, i) => v + (i + far < n ? a[i + far] * fade ** far : 0)); const off = Math.max(...a.map((v, i) => Math.abs(v - slow[i]))); return need(off < 1e-9, `The largest difference in 256 points is ${off.toExponential(1)}. Adding them one by one takes up to 255 steps for each point.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Northern</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Southern'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
