// Words made of cloud. The heading's ink says where cloud can be, a block of noise makes it lumpy, and every
// pixel takes a walk through it to see how much sun comes out. Type and the letters billow up.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('day'), page = $('page'), hour = $('hour'), rain = $('rain');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 40, LAND = 420;                    // seconds before it holds still, and where the fields start

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
`;
// #region noise
// A block of lumps, 64 on each side, that joins up with itself. It's 8 by 8 slices in one flat texture. Red is
// round lumps of three sizes, like the top of a cauliflower. Green is finer ones for the edges.
const LUMPS = COMMON + `
float ball(vec3 p, float n) { vec3 i = floor(p), f = fract(p); float d = 1.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), c = mod(i + o, n); float s = c.z * 37.0 + n * 101.0; vec3 r = o + vec3(hash(c.xy + s), hash(c.yx + s + 17.0), hash(c.xy + s + 53.0)) - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
void main() {
  vec2 at = gl_FragCoord.xy, tile = floor(at / 64.0); vec3 p = vec3(mod(at, 64.0), tile.y * 8.0 + tile.x + 0.5) / 64.0;
  outColor = vec4(ball(p * 4.0, 4.0) * 0.60 + ball(p * 8.0, 8.0) * 0.28 + ball(p * 16.0, 16.0) * 0.12, ball(p * 12.0, 12.0) * 0.6 + ball(p * 24.0, 24.0) * 0.4, 0, 1);
}`;
const READ = `
uniform sampler2D uLumps;
vec2 slice(vec2 p, float z) { z = mod(z, 64.0); vec2 tile = vec2(mod(z, 8.0), floor(z / 8.0)); return texture(uLumps, (tile * 64.0 + clamp(p, 0.5, 63.5)) / 512.0).rg; }
vec2 lumps(vec3 p) { p = fract(p) * 64.0; float z = p.z - 0.5, i = floor(z); return mix(slice(p.xy, i), slice(p.xy, i + 1.0), z - i); }
`;
// #endregion noise

// Eases from the last map of the words to the new one, and keeps the gaps that a finger blew.
const EASE = `
uniform sampler2D uOld, uNew; uniform vec2 uSize, uHand, uHand2; uniform float uBy, uFill, uBlow, uThin;
void main() {
  vec2 p = vUv * uSize; vec4 o = texture(uOld, vUv); float d = min(texture(uNew, vUv).x + uThin, 60.0);     // small letters get less cloud, so their holes stay open
  if (p.y > ${LAND + 50}.0) d = 60.0;
  vec2 ab = uHand2 - uHand, ap = p - uHand; float along = clamp(dot(ap, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0), l = length(ap - ab * along), gap = max(o.y * uFill, uBlow * exp(-l * l / 520.0)); outColor = vec4(mix(o.x, d, uBy), gap, 0, 1);
}`;
// #region cloud
const CLOUD = COMMON + READ + `
uniform sampler2D uMap; uniform vec2 uSize; uniform vec3 uSun; uniform vec3 uWarm, uSky; uniform float uClock, uWet;
float thick(vec3 p, bool fine) {
  vec2 m = texture(uMap, p.xy / uSize).xy; if (m.x > 26.0) return 0.0;
  // Fat in the middle of a stroke, and nothing at all a few pixels past its edge. The bottoms are flatter than the tops.
  float room = 13.0 - m.x - m.y * 46.0, body = (room - abs(p.z) * 0.62) / 15.0; if (body < -0.05) return 0.0; vec3 q = vec3(p.x + uClock * 2.6, p.y + uClock * 0.8, p.z + uClock * 3.2); float big = lumps(q / 118.0).r, bite = 1.0 - big;
  if (fine) bite += (1.0 - lumps(q / 47.0 + 0.3).g) * 0.42; else bite += 0.21;
  return clamp((body * 1.25 - (bite - 0.52) * 1.75) * 1.8, 0.0, 1.0);
}
void main() {
  vec2 p = vUv * uSize; vec2 m = texture(uMap, vUv).xy; if (m.x > 26.0) { outColor = vec4(0); return; }
  float n = 22.0, len = 62.0 / n, left = 1.0, z = 31.0 - len * hash(gl_FragCoord.xy); vec3 sum = vec3(0);
  for (int i = 0; i < 22; i++) {
    vec3 at = vec3(p, z); float k = thick(at, true);
    if (k > 0.01) {
      vec3 to = normalize(vec3(uSun.xy - p, uSun.z)); float shade = 0.0, far = 4.0; for (int j = 0; j < 4; j++) { shade += thick(at + to * far, false) * (5.0 + float(j) * 3.0); far += 5.0 + float(j) * 4.0; }
      // Light goes forward through a cloud, so its edges shine on the side where the sun is. It bounces about in there too.
      float near = exp(-length(uSun.xy - p) / 150.0), sun = exp(-shade * 0.115) * 0.70 + exp(-shade * 0.026) * 0.27, dust = 1.0 - exp(-k * 5.0), top = 0.5 - 0.5 * clamp((p.y - 190.0) / 220.0, -1.0, 1.0);
      vec3 light = uWarm * sun * (0.88 + 0.7 * near) * (0.55 + 0.45 * dust) + uSky * (0.42 + 0.22 * top) * exp(-shade * 0.012); light *= mix(1.0, 0.42, uWet); float a = 1.0 - exp(-k * len * 0.19); sum += light * a * left; left *= 1.0 - a; if (left < 0.02) break;
    }
    z -= len;
  }
  outColor = vec4(sum, 1.0 - left);
}`;
// #endregion cloud
// #region look
// The fields don't move, so they're drawn once: going away from you, with hedges round them. The last number is 1
// for a field, a half for the hills a long way off, and nothing for the sky.
const FIELDS = COMMON + `
uniform vec2 uSize;
void main() {
  vec2 p = vec2(vUv.x * uSize.x, mix(${LAND - 26}.0, uSize.y, vUv.y)); vec3 c = vec3(0); float kind1 = 0.0;
  float hill = ${LAND}.0 - 10.0 * noise(vec2(p.x * 0.011, 2.0)) - 7.0 * noise(vec2(p.x * 0.027, 5.0)), hill2 = ${LAND}.0 + 3.0 - 9.0 * noise(vec2(p.x * 0.016 + 9.0, 8.0)); kind1 = 0.5 * smoothstep(-0.7, 0.7, p.y - hill);
  if (p.y > hill2) {
    float low = p.y - hill2 + 5.0, z = 2300.0 / low, x = (p.x - uSize.x * 0.5) * z / 90.0; vec2 g = vec2(x * 0.34 + z * 0.050, z * 0.085 + x * 0.05); g += 0.5 * vec2(noise(g * 0.8), noise(g * 0.8 + 7.0)); vec2 f = floor(g), q = fract(g); float kind = hash(f), rows = 0.5 + 0.5 * sin((kind > 0.5 ? q.x : q.y) * 90.0), edge = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)), clear = exp(-z / 60.0);
    vec3 grass = kind < 0.35 ? vec3(0.25, 0.38, 0.17) : kind < 0.6 ? vec3(0.37, 0.46, 0.22) : kind < 0.82 ? vec3(0.62, 0.56, 0.30) : vec3(0.36, 0.33, 0.20); grass *= 0.92 + 0.10 * rows * clear + 0.14 * noise(p * vec2(0.6, 1.1)); c = mix(vec3(0.09, 0.16, 0.09), grass, smoothstep(0.02, 0.05, edge + 0.03 * noise(g * 24.0))); kind1 = 1.0;
  }
  outColor = vec4(c, kind1);
}`;
// High thin cloud, a long way up. It's soft, so it's worked out at half size.
const WISPS = COMMON + `
uniform vec2 uSize; uniform float uClock;
void main() { vec2 p = vUv * uSize; outColor = vec4(vec3(smoothstep(0.42, 0.85, fbm(vec2(p.x * 0.006 + uClock * 0.010 + fbm(p * 0.012) * 1.2, p.y * 0.022)))), 1); }`;
const LOOK = COMMON + `
uniform sampler2D uPage, uCloud, uMap, uFields, uWisps; uniform vec2 uSize; uniform vec3 uSun, uWarm, uSky, uLow; uniform float uClock, uWet, uUp;
void main() {
  vec2 p = vUv * uSize; float down = clamp(p.y / ${LAND}.0, 0.0, 1.0), top = ${LAND - 26}.0; vec3 c = vec3(0); vec4 field = p.y > top ? texture(uFields, vec2(vUv.x, (p.y - top) / (uSize.y - top))) : vec4(0);
  if (field.a < 0.99) {
    c = mix(uSky * 0.72, uLow, pow(down, 1.7)); float far = length(p - uSun.xy), wisp = texture(uWisps, vUv).r;
    c = mix(c, uLow * 0.6 + uWarm * 0.45, wisp * 0.50 * (0.4 + 0.6 * down)); c += uWarm * (exp(-far / 26.0) * 0.55 + exp(-far / 130.0) * 0.26) * (1.0 - uWet * 0.8); c = mix(c, vec3(1.0, 0.97, 0.88) * (0.9 + 0.3 * uWarm), smoothstep(19.0, 16.5, far) * (1.0 - uWet * 0.92)); c = mix(c, vec3(dot(c, vec3(0.32))) * vec3(0.80, 0.90, 1.0), uWet * 0.75);
    // The clouds go in here, before the hills, so a word that's too long goes down behind them.
    vec4 k = texture(uCloud, vUv); c = c * (1.0 - k.a) + k.rgb; vec3 back = mix(vec3(0.16, 0.27, 0.30), uLow, 0.45); c = mix(c, back * (0.55 + 0.46 * uUp) + uLow * 0.08, smoothstep(0.05, 0.45, field.a));
  }
  if (field.a > 0.5) {
    // The words are overhead, so their shadows lie on the grass.
    float low = p.y - ${LAND - 2}.0; vec2 over = vec2(uSize.x * 0.5 + (p.x - uSize.x * 0.5) * (0.62 + 20.0 / (low + 16.0)) + (uSize.x * 0.5 - uSun.x) * 0.25, 330.0 - (low - 6.0) * 1.72); float dark = over.y > 30.0 && over.y < 350.0 ? smoothstep(13.0, -6.0, texture(uMap, over / uSize).x) : 0.0;
    vec3 land = field.rgb / max(field.a, 0.5) * (uWarm * 0.80 * (1.0 - 0.62 * max(dark, uWet)) + uSky * 0.38); land = mix(land, uLow * 0.8, exp(-max(low, 0.0) / 26.0) * 0.75); c = mix(c, land, smoothstep(0.55, 0.95, field.a));
  }
  // Rain comes down from wherever there's cloud above.
  if (uWet > 0.0) { float under = 0.0; for (int i = 0; i < 7; i++) { vec2 up = p - vec2(float(i) * -2.0, 14.0 + float(i) * 52.0); if (up.y > 0.0 && up.y < ${LAND}.0) under += texture(uCloud, up / uSize).a; } vec2 q = vec2(p.x + p.y * 0.05, p.y); float drops = 0.0; for (int i = 0; i < 3; i++) { float k = float(i), wide = 4.0 + 2.5 * k, col = floor(q.x / wide), r = hash(vec2(col, k)), y = fract(q.y / (150.0 + 60.0 * r) - uClock * (1.5 + r + 0.5 * k) + r * 7.0); drops += smoothstep(0.80, 1.0, y) * step(y, 0.995) * smoothstep(0.55, 0.1, abs(fract(q.x / wide) - 0.5)) * step(0.35, r) * (0.55 - 0.12 * k); } c = mix(c, uLow * 0.55 + 0.25, clamp(under * 0.42, 0.0, 1.0) * uWet * (0.20 + drops * 0.95)); }
  if (p.y > ${LAND + 60}.0) { vec4 t = texture(uPage, vUv); c *= 1.0 - 0.38 * texture(uPage, (p - vec2(0, 4.0)) / uSize).a * (1.0 - t.a); c = mix(c, t.rgb / max(t.a, 0.01) * mix(vec3(1), uWarm, 0.18), t.a * 0.96); }
  c = c / (1.0 + max(c - 0.75, 0.0) * 0.55); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion look

// #region run
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** What the light is like: the sun goes over from left to right, and it's warmer when it's low. */
export function light(t, W) { const a = Math.PI * (0.06 + 0.88 * t), up = Math.sin(a), low = Math.max(0, 1 - up * 1.35) ** 1.2; return { sun: [W * (0.5 - 0.45 * Math.cos(a)), 392 - 350 * up, 105], warm: mix3([1.06, 1.0, 0.92], [1.35, 0.60, 0.26], low), sky: mix3([0.36, 0.60, 0.92], [0.30, 0.30, 0.56], low), horizon: mix3([0.74, 0.87, 0.97], [1.0, 0.60, 0.40], low), up }; }
let clock = 4, calm = 0, wet = 0, raining = false, easing = 0, first = true, hand = null, blow = 0, gaps = 0, sunAt = hour.valueAsNumber / 100;
const scene = pageScene(canvas, page, {
  name: 'cloud-type', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const k = { ink: new InkDistance(sim, W, H, 0.75, 1), ease: sim.program(EASE), cloud: sim.program(CLOUD), look: sim.program(LOOK), map: sim.pair(Math.round(W * 0.75), Math.round(H * 0.75), 'rgba16f'), wisp: sim.program(WISPS), out: sim.target(Math.round(W * 0.7), Math.round(H * 0.7), 'rgba16f'), fields: sim.target(w, Math.round((H - LAND + 26) * h / H)), wisps: sim.target(Math.round(W / 2), Math.round(H / 2)), lumps: sim.target(512, 512) };
    for (const [f, to] of [[LUMPS, k.lumps], [FIELDS, k.fields]]) { const p = sim.program(f); sim.run(p, to, { uSize: [W, H] }); sim.gl.deleteProgram(p.p); } first = true;
    k.free = () => { k.ink.free(); sim.free(k.map, k.out, k.lumps, k.fields, k.wisps); for (const p of [k.ease, k.cloud, k.look, k.wisp]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (!still) clock += dt; if (changed || first) { k.ink.update(tex); easing = 3; }
    const goal = raining ? 1 : 0; wet += (goal - wet) * (still ? 1 : 1 - Math.exp(-dt * 1.6)); if (Math.abs(goal - wet) < 0.004) wet = goal; const to = hour.valueAsNumber / 100; sunAt += (to - sunAt) * (still ? 1 : 1 - Math.exp(-dt * 7));
    easing = Math.max(0, easing - dt); gaps = blow > 0 ? 6 : Math.max(0, gaps - dt); const h = hand ?? [-999, -999, -999, -999];
    if (easing > 0 || gaps > 0 || first) { sim.run(k.ease, k.map.write, { uOld: k.map.read, uNew: k.ink.map, uSize, uHand: [h[0], h[1]], uHand2: [h[2], h[3]], uBy: first || still ? 1 : 1 - Math.exp(-dt * 3.2), uFill: Math.exp(-dt * 0.75), uBlow: blow, uThin: 8 * (1 - parseFloat(getComputedStyle($('words')).fontSize) / 128) }); k.map.swap(); } first = false; blow = 0; if (hand) hand = [h[2], h[3], h[2], h[3]];
    const l = light(sunAt, W), all = { uSize, uMap: k.map.read, uSun: l.sun, uWarm: l.warm, uSky: l.sky, uLow: l.horizon, uUp: l.up, uClock: clock, uWet: wet };
    sim.run(k.cloud, k.out, { ...all, uLumps: k.lumps }); sim.run(k.wisp, k.wisps, { uSize, uClock: clock }); sim.run(k.look, null, { ...all, uFields: k.fields, uWisps: k.wisps, uPage: tex, uCloud: k.out });
    return (!still && calm < REST) || easing > 0 && !still || gaps > 0 || wet !== goal || Math.abs(to - sunAt) > 0.001;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
let from = null;
dragDraws(canvas);
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button') && document.activeElement !== $('words')) { from = at(e); hand = null; } });
addEventListener('pointermove', (e) => { if (!from) return; const p = at(e); if (!hand && Math.hypot(p[0] - from[0], p[1] - from[1]) < 6) return; hand = hand && blow ? [hand[0], hand[1], ...p] : [...(hand ? [hand[2], hand[3]] : from), ...p]; blow = 1; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { from = null; });
// The last line can go some of the way down behind the hills, but not all of it.
fitType($('words'), { most: 128, least: 44, room: (px) => 364 + px * 0.45, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit here, so the end is hidden.' : ''; } });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); raining = !raining; rain.textContent = raining ? 'Stop the rain' : 'Make it rain'; wake(); });
// #endregion hand
window.__day = { get frames() { return scene.frames; }, get wet() { return wet; }, get gaps() { return gaps; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Half way between two words is still a shape', expect: 'pass', why: 'Make distance maps of two bars in plain script, mix them half and half, and see how wide the part inside is',
    run: async () => { const bar = (a, b) => Array.from({ length: 200 }, (_, x) => Math.max(a - x, x - b)), A = bar(40, 80), B = bar(60, 140), mid = A.map((v, i) => (v + B[i]) / 2), inside = mid.filter((v) => v <= 0).length; return need(inside > 50 && inside < 70, `The bars are 41 and 81 px wide, and the one in between is ${inside}. It has a hard edge, so it grows and doesn't fade.`); } },
  { name: 'The sun is highest in the middle of the day', expect: 'pass', why: 'Ask the page where the sun is at 101 times from morning to evening',
    run: async () => { const y = Array.from({ length: 101 }, (_, i) => light(i / 100, 380).sun[1]), top = y.indexOf(Math.min(...y)); return need(top === 50 && y[0] > 300 && y[100] > 300, `Highest at ${top} of 100, ${Math.round(y[50])} px from the top. It starts at ${Math.round(y[0])} and ends at ${Math.round(y[100])}, just over the fields.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Look</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Down'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
