// Words written in plankton that glow when the water's stirred. The water is a flow on a grid, and the ink is where the plankton live.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { caretBox } from '/lib/caret-box.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('sea'), page = $('page'), words = $('words'), swell = $('swell'), fish = $('fish');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 476, REST = 45, STEP = 1 / 60, MOST = 12;          // where the controls start, seconds until it rests, one step of the water, and how many things can stir it at once

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region water
// x and y are the speed of the water in CSS pixels a second.
const FLOW = COMMON + `
uniform sampler2D uFlow; uniform vec2 uSize; uniform float uDt, uClock, uSwell, uWave[3]; uniform vec4 uStir[${MOST}], uPush[${MOST}];
void main() {
  vec2 p = vUv * uSize, v = texture(uFlow, vUv).xy; v = texture(uFlow, vUv - v * uDt / uSize).xy * exp(-uDt * 0.75);
  for (int i = 0; i < ${MOST}; i++) { vec4 s = uStir[i]; if (s.w <= 0.0) continue; vec2 a = p - s.xy, b = uPush[i].zw; float l = length(a - b * clamp(dot(a, b) / max(dot(b, b), 0.01), 0.0, 1.0)); v += (uPush[i].xy - v) * exp(-l * l / (s.z * s.z)) * min(1.0, uDt * s.w); }
  // Each wave's a bent line. It pushes the water forwards and then pulls it back, so the words don't get washed away.
  for (int i = 0; i < 3; i++) { float d = p.y - uWave[i] + 26.0 * sin(p.x * 0.011 + float(i) * 2.3) + 9.0 * sin(p.x * 0.037 + float(i) * 5.0 + uClock * 0.3); v += uDt * uSwell * exp(-d * d / 420.0) * (-d / 11.0) * vec2(sin(p.x * 0.05 + float(i) * 3.0) * 90.0, 430.0) * (0.8 + 0.4 * noise(p * 0.06 + float(i) * 9.0)); }
  v += uDt * 7.0 * (vec2(noise(p * 0.012 + uClock * 0.07), noise(p * 0.012 + 50.0 - uClock * 0.06)) - 0.5); vec2 edge = smoothstep(vec2(0), vec2(12), p) * smoothstep(vec2(0), vec2(12), uSize - p); outColor = vec4(v * min(edge.x, edge.y), 0, 1);
}`;
const PILE = `uniform sampler2D uFlow; uniform vec2 uCell; void main() { outColor = vec4(0.5 * (texture(uFlow, vUv + vec2(uCell.x, 0)).x - texture(uFlow, vUv - vec2(uCell.x, 0)).x + texture(uFlow, vUv + vec2(0, uCell.y)).y - texture(uFlow, vUv - vec2(0, uCell.y)).y), 0, 0, 1); }`;
const PRESS = `uniform sampler2D uPress, uPile; uniform vec2 uCell; void main() { outColor = vec4((texture(uPress, vUv + vec2(uCell.x, 0)).x + texture(uPress, vUv - vec2(uCell.x, 0)).x + texture(uPress, vUv + vec2(0, uCell.y)).x + texture(uPress, vUv - vec2(0, uCell.y)).x - texture(uPile, vUv).x) * 0.25, 0, 0, 1); }`;
const EVEN = `uniform sampler2D uPress, uFlow; uniform vec2 uCell; void main() { vec2 g = 0.5 * vec2(texture(uPress, vUv + vec2(uCell.x, 0)).x - texture(uPress, vUv - vec2(uCell.x, 0)).x, texture(uPress, vUv + vec2(0, uCell.y)).x - texture(uPress, vUv - vec2(0, uCell.y)).x); outColor = vec4(texture(uFlow, vUv).xy - g, 0, 1); }`;
// #endregion water
// #region plankton
// x is how many there are, y is how brightly they glow, z is how rested they are.
const LIVE = `
uniform sampler2D uOld, uFlow, uInk; uniform vec2 uSize, uCell; uniform float uDt, uFirst, uFine;
void main() {
  vec2 v = texture(uFlow, vUv).xy, back = vUv - v * uDt / uSize; vec3 o = texture(uOld, back).xyz; float home = vUv.y * uSize.y < ${BASE - 12}.0 ? smoothstep(2.4 * uFine, -3.0 * uFine, texture(uInk, vUv).x) : 0.0, want = 0.10 + home; if (uFirst > 0.5) o = vec3(want, 0.0, 1.0);
  vec2 a = texture(uFlow, vUv + vec2(uCell.x, 0)).xy - texture(uFlow, vUv - vec2(uCell.x, 0)).xy, b = texture(uFlow, vUv + vec2(0, uCell.y)).xy - texture(uFlow, vUv - vec2(0, uCell.y)).xy; float shake = length(vec4(a, b)) + length(v) * 0.045;
  o.x += (want - o.x) * (1.0 - exp(-uDt * (o.x < want ? 1.5 : 1.0))); float fire = smoothstep(0.7, 11.0, shake) * o.z; o.y = max(o.y * exp(-uDt * 1.55), fire); o.z = clamp(o.z + uDt * (0.34 - 1.1 * fire), 0.25, 1.0); outColor = vec4(o, 1);
}`;
// #endregion plankton
const SOFT = `uniform sampler2D uFrom; uniform vec2 uStep; uniform float uMul; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 10.0); vec4 t = texture(uFrom, vUv + uStep * float(i)); s += (uMul > 0.5 ? vec4(t.x * (t.y + 0.10)) : t) * k; w += k; } outColor = s / w; }`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uLive, uFlow, uHaze; uniform vec2 uSize; uniform vec3 uCaret; uniform float uClock; uniform vec4 uFish[4];
void main() {
  vec2 p = vUv * uSize, v = texture(uFlow, vUv).xy; vec4 o = texture(uLive, vUv); float haze = texture(uHaze, vUv).x;
  // The top of the water: small ripples that the moon catches.
  vec2 q = p * vec2(0.020, 0.034) + v * 0.004; float r1 = fbm(q + vec2(uClock * 0.06, -uClock * 0.11)), r2 = fbm(q * 2.3 + vec2(-uClock * 0.09, uClock * 0.07) + r1 * 1.4), deep = fbm(p * 0.006 + 3.0); vec3 c = mix(vec3(0.006, 0.026, 0.056), vec3(0.016, 0.075, 0.115), deep) + vec3(0.08, 0.17, 0.23) * smoothstep(0.50, 0.85, r2) * (0.35 + 0.65 * smoothstep(0.9, 0.0, vUv.y));
  c += vec3(0.50, 0.62, 0.72) * smoothstep(0.66, 0.80, r2 * 0.75 + r1 * 0.30) * exp(-(p.x - uSize.x * 0.72) * (p.x - uSize.x * 0.72) / 5200.0) * smoothstep(0.55, 0.0, vUv.y) * 0.60;
  // Fish are dark shapes under the light.
  float body = 0.0, halo = 0.0; for (int i = 0; i < 4; i++) { vec4 f = uFish[i]; if (f.z == 0.0 && f.w == 0.0) continue; vec2 a = p - f.xy; a = vec2(dot(a, f.zw), dot(a, vec2(-f.w, f.z))) / 1.55; a.y += 2.2 * sin(a.x * 0.16 + uClock * 11.0 + float(i)) * smoothstep(8.0, -18.0, a.x); float k = clamp((a.x + 19.0) / 32.0, 0.0, 1.0), wide = 5.2 * sqrt(k) * (1.0 - k * k * 0.75) + (a.x < -14.0 && a.x > -21.0 ? (-14.0 - a.x) * 0.75 : 0.0); float off = max(abs(a.y) - wide, max(-21.0 - a.x, a.x - 13.0)); body = max(body, smoothstep(0.5, -0.5, off)); halo = max(halo, exp(-max(off, 0.0) / 2.6)); }
  float glow = o.x * (o.y * 0.86 + 0.25 + 0.03 * sin(uClock * 0.8 + p.x * 0.02)), thread = 0.52 + 0.85 * smoothstep(0.30, 0.72, r2); vec3 light = mix(vec3(0.02, 0.32, 0.72), vec3(0.10, 0.86, 0.92), smoothstep(0.05, 0.55, glow)); c += light * glow * thread * 1.25 + vec3(0.62, 0.95, 0.90) * smoothstep(0.55, 1.05, glow * thread) * 0.55; c += vec3(0.02, 0.34, 0.52) * haze * 0.95;
  // Single ones that are brighter than the rest. They drift a bit with the water.
  for (int k = 0; k < 2; k++) { float size = k == 0 ? 6.5 : 11.0; vec2 s = (p - v * 0.05) / size + float(k) * 31.0, i = floor(s); float h = hash(i); vec2 at = 0.2 + 0.6 * vec2(hash(i + 7.0), hash(i + 19.0)); float dot1 = smoothstep(1.35, 0.2, length((fract(s) - at) * size)), blink = 0.5 + 0.5 * sin(uClock * (1.0 + 2.0 * h) + h * 60.0); c += vec3(0.55, 1.0, 0.95) * dot1 * step(0.45, h) * min(1.0, glow * 2.4 + o.y * 0.35) * (0.45 + 0.75 * blink); }
  c = mix(c, vec3(0.004, 0.02, 0.035), body * 0.88) + vec3(0.10, 0.75, 0.85) * halo * (1.0 - body) * 0.55; if (uCaret.z > 0.0) { vec2 k = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.2, uCaret.z * 0.5); c = mix(c, vec3(0.85, 1.0, 0.95), smoothstep(1.2, 0.0, length(max(k, 0.0)))); }
  if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.45 * texture(uPage, (p - vec2(0, 4.0)) / uSize).a;
  c *= 1.04 - 0.5 * dot(vUv - 0.5, vUv - 0.5) * 1.5; c = c / (1.0 + max(c - 0.75, 0.0) * 0.6); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 140.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, edited = true, owed = 0, hand = null, waves = [-60, -330, -9999], shoal = [], due = 4;
/** Where a fish is going: across the page, with a bend in it. It gives a place for any time from 0 to 1. */
export function path(W, H, random = Math.random) { const right = random() < 0.5, y0 = H * (0.12 + 0.76 * random()), y1 = H * (0.12 + 0.76 * random()), bend = (random() - 0.5) * H * 0.9; return (t) => [right ? -40 + (W + 80) * t : W + 40 - (W + 80) * t, y0 + (y1 - y0) * t + bend * t * (1 - t) * 2 + 10 * Math.sin(t * 14)]; }
const send = (n) => { for (let i = 0; i < n && shoal.length < 4; i++) shoal.push({ at: path(canvas.clientWidth, BASE - 20), t: -0.12 * i, fast: 0.26 + Math.random() * 0.12 }); };
const scene = pageScene(canvas, page, {
  name: 'glow-tide', status: $('status'), onPlain: () => { fish.hidden = true; },
  setup({ sim, W, H, w }) {
    const n = (f) => [Math.round(W * f), Math.round(H * f)], k = { ink: new InkDistance(sim, W, H, 1, 1), finish: new SharpFinish(sim, W, H, w, 1.9), flow: sim.pair(...n(0.34), 'rgba16f'), press: sim.pair(...n(0.34), 'rgba16f'), pile: sim.target(...n(0.34), 'rgba16f'), live: sim.pair(...n(0.8), 'rgba16f'), haze: sim.pair(...n(0.2), 'rgba16f'), fresh: true }; for (const [name, f] of Object.entries({ pFlow: FLOW, pPile: PILE, pPress: PRESS, pEven: EVEN, pLive: LIVE, pSoft: SOFT, pLook: LOOK })) k[name] = sim.program(f); edited = true;
    k.free = () => { k.ink.free(); k.finish.free(); sim.free(k.flow, k.press, k.pile, k.live, k.haze); for (const p of [k.pFlow, k.pPile, k.pPress, k.pEven, k.pLive, k.pSoft, k.pLook]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H], uCell = [1 / k.flow.w, 1 / k.flow.h]; calm += dt; if (edited) { edited = false; k.ink.update(tex); if (still) k.fresh = true; }
    if (!still) { clock += dt; due -= dt; if (due < 0 && calm < REST - 8) { due = 7 + Math.random() * 6; send(1 + Math.round(Math.random())); } }
    // The water takes steps of a sixtieth of a second, up to three in a frame.
    owed = Math.min(owed + (still ? 0 : dt), STEP * 3); let steps = Math.floor(owed / STEP + 0.01); owed -= steps * STEP; if (still && (hand || k.fresh)) steps = 1;
    const size = swell.valueAsNumber / 100, stir = [], push = []; for (const s of shoal) { const a = s.at(Math.max(0, s.t)), b = s.at(Math.max(0, s.t) + 0.01); s.t += dt * s.fast; const c = s.at(Math.max(0, s.t)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; s.x = c[0]; s.y = c[1]; s.dx = (b[0] - a[0]) / l; s.dy = (b[1] - a[1]) / l; if (s.t > 0) { stir.push([a[0], a[1], 8, 30]); push.push([s.dx * 95, s.dy * 95, c[0] - a[0], c[1] - a[1]]); } } shoal = shoal.filter((s) => s.t < 1);
    if (hand) { const pts = hand.path.splice(0); for (const [from, to] of pts.slice(-6)) { const l = Math.hypot(to[0] - from[0], to[1] - from[1]), fast = Math.min(420, l / Math.max(dt / pts.length, 0.008)) / (l || 1); stir.push([from[0], from[1], 17, 34]); push.push([(to[0] - from[0]) * fast, (to[1] - from[1]) * fast, to[0] - from[0], to[1] - from[1]]); } }
    const list = (a) => ({ list: Array.from({ length: MOST }, (_, i) => a[i] ?? [0, 0, 0, 0]).flat(), size: 4 });
    for (let i = 0; i < steps; i++) {
      waves = waves.map((y, n) => { const go = y + STEP * (52 + 6 * n); return go > H + 90 ? Math.min(...waves) - 230 - Math.random() * 130 : go; }); if (waves[2] < -9000) waves[2] = -600;
      sim.run(k.pFlow, k.flow.write, { uFlow: k.flow.read, uSize, uDt: STEP, uClock: clock, uSwell: still || calm > REST - 6 ? 0 : size * 1.5, 'uWave[0]': { list: waves, size: 1 }, 'uStir[0]': list(stir), 'uPush[0]': list(push) }); k.flow.swap(); sim.run(k.pPile, k.pile, { uFlow: k.flow.read, uCell });
      for (let j = 0; j < 10; j++) { sim.run(k.pPress, k.press.write, { uPress: k.press.read, uPile: k.pile, uCell }); k.press.swap(); } sim.run(k.pEven, k.flow.write, { uPress: k.press.read, uFlow: k.flow.read, uCell }); k.flow.swap();
      sim.run(k.pLive, k.live.write, { uOld: k.live.read, uFlow: k.flow.read, uInk: k.ink.map, uSize, uCell, uDt: STEP, uFirst: k.fresh ? 1 : 0, uFine: Math.max(0.4, parseFloat(getComputedStyle(words).fontSize) / 124) }); k.live.swap(); k.fresh = false;
    }
    sim.run(k.pSoft, k.haze.write, { uFrom: k.live.read, uStep: [1.3 / k.haze.w, 0], uMul: 1 }); k.haze.swap(); sim.run(k.pSoft, k.haze.write, { uFrom: k.haze.read, uStep: [0, 1.3 / k.haze.h], uMul: 0 }); k.haze.swap();
    k.finish.run(k.pLook, { uPage: tex, uLive: k.live.read, uFlow: k.flow.read, uHaze: k.haze.read, uSize, uCaret: caretBox(canvas, words), uClock: clock, 'uFish[0]': { list: Array.from({ length: 4 }, (_, i) => (shoal[i]?.t > 0 ? [shoal[i].x, shoal[i].y, shoal[i].dx, shoal[i].dy] : [0, 0, 0, 0])).flat(), size: 4 } }, { page: tex, from: BASE - 4 });
    return !still && (calm < REST || shoal.length > 0) || !!hand;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const p = place(e); hand = { at: p, path: [[[p[0] - 3, p[1] - 3], p]] }; wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; const p = place(e); hand.path.push([hand.at, p]); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (hand) { setTimeout(() => { hand = null; }, 40); wake(); } });
fitType(words, { most: 124, least: 50, room: () => 360, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the water, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (!reduced.matches) send(4); wake(); });
// #endregion hand
window.__sea = { get frames() { return scene.frames; }, set calm(v) { calm = v; if (v > REST) shoal = []; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Every fish goes right across', expect: 'pass', why: 'Make 200 paths with the page\'s own rule in plain script, and look at both ends of each one',
    run: async () => { let ok = 0; for (let i = 0; i < 200; i++) { const f = path(400, 450), a = f(0), b = f(1); if ((a[0] < 0 && b[0] > 400) || (a[0] > 400 && b[0] < 0)) ok++; } return need(ok === 200, `${ok} out of 200 start off one side and end off the other.`); } },
  { name: 'The ink says where the plankton live', expect: 'pass', why: 'Draw a heading with no background and count how much of its picture is ink',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:140px;height:100px;color:#000;text-align:center;font:900 90px/100px system-ui,sans-serif">ab</div>', 140, 100), im = pixels(f); let on = 0; for (let i = 3; i < im.data.length; i += 4) if (im.data[i] > 127) on++; const part = on / (im.width * im.height); return need(part > 0.1 && part < 0.7, `${(part * 100).toFixed(0)}% of it is ink, and the rest is see-through.`); } },
];
runTests($('tests'), supported ? tests : []);
