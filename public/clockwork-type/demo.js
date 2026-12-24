// A clock with a blue front. Live text cuts the windows in it, and behind them is one train of gears that all turn together.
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
const canvas = $('clock'), page = $('page'), words = $('words'), speed = $('speed'), wind = $('wind');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 480, REST = 50, TICK = 0.25, TOOTH = 0.86, MOST = 520;      // where the controls start, seconds until it rests, seconds for a tick, the size of a gear for each tooth it has, and room for gears

// #region gears
/** Fill a space with gears that all mesh. Every one but the first touches the one that turns it. */
export function train(W, H, { most = 24, least = 9, seed = 5, edge = 12 } = {}) {
  let n = seed; const some = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, first = 17, gears = [{ x: W * 0.5, y: H * 0.5, n: first, r: first * TOOTH, by: -1, ratio: 1, from: 0 }];
  const fits = (x, y, r, but) => x > -edge && y > -edge && x < W + edge && y < H + edge && gears.every((g, i) => i === but || Math.hypot(g.x - x, g.y - y) > g.r + r + 3.1);
  // Two teeth can't be in the same place, so where they meet a tooth of one has to be at a gap in the other.
  const add = (i, a, teeth) => { const g = gears[i], r = teeth * TOOTH, x = g.x + Math.cos(a) * (g.r + r), y = g.y + Math.sin(a) * (g.r + r); if (!fits(x, y, r, i)) return false; gears.push({ x, y, n: teeth, r, by: i, ratio: -g.ratio * g.n / teeth, from: a + Math.PI - (Math.PI - g.n * (a - g.from)) / teeth }); return true; };
  // The big ones go in first, and then smaller and smaller ones in what's left.
  for (const [top, tries] of [[most, 9], [most * 0.75, 12], [most * 0.55, 18], [least + 2, 26], [least, 34]]) for (let i = 0; i < gears.length; i++) for (let k = 0; k < tries; k++) add(i, some() * Math.PI * 2, Math.max(least, Math.round(top * (0.72 + 0.28 * some()))));
  return gears;
}
// #endregion gears

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
const OPEN = 'uniform sampler2D uOld, uInk; uniform float uGo; void main() { float a = texture(uOld, vUv).x, to = clamp(texture(uInk, vUv).x, -40.0, 60.0); outColor = vec4(mix(a, to, uGo), 0, 0, 1); }';

// #region metal
const GEAR_VERTEX = `#version 300 es
in vec4 aGear; in vec4 aLook; uniform vec2 uSize; uniform vec3 uShadow; out vec2 vAt; flat out vec4 vGear; flat out vec4 vLook;
void main() { float r = aGear.z + (uShadow.z > 0.0 ? 7.0 : 3.0); vAt = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * r; vGear = aGear; vLook = aLook; gl_Position = vec4((aGear.xy + vAt + uShadow.xy) / uSize * 2.0 - 1.0, 0, 1); }`;
const GEAR = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; in vec2 vAt; flat in vec4 vGear; flat in vec4 vLook; uniform sampler2D uOpen; uniform vec2 uSize; uniform vec3 uShadow; uniform float uSharp; out vec4 outColor;
${COMMON}
float R, N, kind;
// How far it is to the edge of the metal: teeth on the outside, a rim, some spokes, and a middle. Less than 0 is metal.
float metal(vec2 p) {
  float l = length(p), a = atan(p.y, p.x) - vGear.w, d = l - R - 1.45 * clamp(cos(a * N) * 1.9, -1.0, 1.0); if (R < 9.5) return d;
  if (R < 13.5) { float s = 6.2832 / 5.0, b = (fract(a / s) - 0.5) * s; return max(d, R * 0.19 - length(l * vec2(cos(b), sin(b)) - vec2(R * 0.56, 0))); }
  float many = R < 17.5 ? 4.0 : 5.0, s = 6.2832 / many, b = abs((fract(a / s + 0.5) - 0.5) * s), spoke = l * sin(min(b, 1.5)) - R * (0.060 + 0.045 * (1.0 - l / R)) , gap = max(max(l - R * 0.72, R * 0.29 - l), -spoke); return max(d, -gap);
}
void main() {
  // Most of every gear's behind the front, so stop here if this bit is.
  if (texture(uOpen, gl_FragCoord.xy / (uSize * uSharp)).x > 2.0) discard;
  R = vGear.z; N = vLook.x; kind = vLook.y; vec2 p = vAt; float d = metal(p); if (uShadow.z > 0.0) { outColor = vec4(0, 0, 0, smoothstep(3.6, -2.6, d) * uShadow.z); return; } float a = smoothstep(0.5 / uSharp, -0.5 / uSharp, d); if (a <= 0.0) discard;
  vec2 slope = vec2(metal(p + vec2(0.5, 0)) - d, metal(p + vec2(0, 0.5)) - d) * 2.0; float l = length(p), way = atan(p.y, p.x), rub = noise(vec2(l * 3.2, 3.0 + R));
  // Brushed metal has a bright band across it, on both sides of the middle, and that doesn't turn with the gear.
  float band = pow(abs(cos(way - 0.85 + 0.12 * (rub - 0.5) + vLook.z)), 7.0) + 0.45 * pow(abs(cos(way + 0.70 + vLook.z)), 11.0); vec3 tone = kind < 0.5 ? vec3(0.96, 0.67, 0.27) : kind < 1.5 ? vec3(0.93, 0.52, 0.36) : vec3(0.72, 0.76, 0.80);
  vec3 c = tone * (0.50 + 0.10 * rub + 0.74 * band); c += tone * smoothstep(1.5, 0.1, -d) * dot(slope, normalize(vec2(-0.6, -0.8))) * 0.55; c *= 1.0 - 0.45 * smoothstep(0.75, 0.0, abs(l - R * 0.80)) * step(9.5, R); c *= mix(0.58, 1.0, vLook.w);
  // The axle: a ruby in a gold cup on some of them, or a steel pin.
  float h = max(2.3, R * 0.19); vec2 q = p / h; float m = length(q); if (m < 1.0) { if (fract(vLook.z * 7.7) > 0.45) { vec3 ruby = mix(vec3(0.55, 0.01, 0.10), vec3(1.0, 0.24, 0.34), smoothstep(-0.7, 0.9, dot(q, vec2(0.6, 0.8)))); ruby += smoothstep(0.32, 0.12, length(q - vec2(-0.30, -0.36))) * 0.9; c = mix(vec3(1.0, 0.80, 0.42) * (0.7 + 0.5 * dot(q, vec2(-0.6, -0.8))), ruby, smoothstep(0.80, 0.70, m)); } else c = vec3(0.75, 0.78, 0.84) * (0.55 + 0.45 * dot(q, vec2(-0.6, -0.8))) + 0.5 * smoothstep(0.5, 0.1, length(q + vec2(0.25, 0.3))); c *= mix(0.5, 1.0, vLook.w); }
  outColor = vec4(c / (1.0 + max(c - 0.85, 0.0) * 0.6) * a, a);
}`;
// #endregion metal

// #region front
// The front's drawn when the words change, and kept. Where there's a window it's see-through.
const FRONT = COMMON + `
uniform sampler2D uOpen; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize, e = 1.2 / uSize; float d = texture(uOpen, vUv).x;
  // Blue enamel over a pattern that was cut with a lathe. Each ring of it's a wave, and the next one's half a wave round.
  vec2 q = p - vec2(uSize.x * 0.5, ${BASE / 2}.0); float l = length(q), a = atan(q.y, q.x), ring = l / 7.0, i = floor(ring), wave = cos(a * 72.0 + 3.1416 * mod(i, 2.0)), cut = abs(fract(ring + 0.22 * wave) - 0.5) * 2.0, sun = pow(abs(cos(a - 0.9)), 3.0) + 0.6 * pow(abs(cos(a + 0.75)), 5.0);
  vec3 c = mix(vec3(0.010, 0.030, 0.125), vec3(0.045, 0.165, 0.46), 0.22 + 0.50 * sun) * (0.74 + 0.42 * cut); c += vec3(0.35, 0.55, 1.0) * pow(abs(cut), 6.0) * 0.07 * (0.4 + sun); c *= 1.0 - 0.35 * smoothstep(7.0, 2.0, d);
  float g = (texture(uOpen, vUv + vec2(e.x, 0)).x - texture(uOpen, vUv - vec2(e.x, 0)).x) * -0.6 + (texture(uOpen, vUv + vec2(0, e.y)).x - texture(uOpen, vUv - vec2(0, e.y)).x) * -0.8; g *= 0.42;
  // A gold rim round every window. It's round, so one side of it's bright and then the other.
  float t = d / 3.4, tilt = clamp(t * 2.0 - 1.0, -1.0, 1.0) * g; vec3 gold = vec3(1.0, 0.78, 0.40) * (0.56 + 0.62 * max(0.0, tilt) + 1.1 * pow(max(0.0, tilt), 6.0) + 0.16 * sun); c = mix(c, gold, smoothstep(3.7, 3.1, d));
  // The outside edge, and four screws.
  vec2 k = abs(p - uSize * 0.5) - uSize * 0.5 + 9.0; float r = length(max(k + 12.0, 0.0)) - 12.0, o = abs(r) - 1.6; vec2 way = normalize(p - uSize * 0.5); c = mix(c, vec3(1.0, 0.76, 0.38) * (0.50 + 0.45 * dot(way, vec2(-0.6, -0.8)) * sign(r)), smoothstep(0.7, -0.2, o)); vec2 s = abs(p - vec2(uSize.x * 0.5, ${BASE / 2}.0)) - vec2(uSize.x * 0.5 - 26.0, ${BASE / 2 - 26}.0); float m = length(s) / 7.0; if (m < 1.35) { float an = hash(step(0.5, vUv) + 3.0) * 3.0, slot = abs(s.x * cos(an) + s.y * sin(an)); vec2 f = p - vec2(uSize.x * 0.5, ${BASE / 2}.0) - (vec2(uSize.x * 0.5 - 26.0, ${BASE / 2 - 26}.0)) * sign(p - vec2(uSize.x * 0.5, ${BASE / 2}.0)); vec3 steel = vec3(0.95, 0.74, 0.40) * (0.50 + 0.30 * dot(f / 7.0, vec2(-0.6, -0.8)) + 0.45 * pow(abs(cos(atan(f.y, f.x) - 0.9)), 6.0)); steel *= 1.0 - 0.75 * smoothstep(1.2, 0.6, slot); c = mix(c * (1.0 - 0.5 * smoothstep(1.35, 1.0, m)), steel, smoothstep(1.03, 0.95, m)); }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0 - smoothstep(0.35, -0.35, d));
}`;
const LOOK = `
uniform sampler2D uWorks, uOpen, uFront; uniform vec2 uSize; uniform vec3 uCaret;
void main() {
  vec2 p = vUv * uSize; vec4 f = texture(uFront, vUv); vec3 c = f.rgb;
  // The front's thick, so it leaves a shadow on the gears, mostly from the top and left.
  if (f.a < 1.0) { vec3 inside = texture(uWorks, vUv).rgb; inside *= 1.32 - 0.92 * smoothstep(-8.0, 2.0, texture(uOpen, (p - vec2(4.5, 6.5)) / uSize).x); inside *= 1.0 - 0.35 * smoothstep(-5.0, 0.0, texture(uOpen, vUv).x); c = mix(inside, c, f.a); }
  if (uCaret.z > 0.0) { vec2 b = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.4, uCaret.z * 0.5); c = mix(c, vec3(1.0, 0.93, 0.75), smoothstep(1.2, 0.0, length(max(b, 0.0)))); }
  outColor = vec4(c, 1);
}`;
// #endregion front

// #region run
let calm = 0, settle = 0, edited = true, turn = 0, spin = 0, beat = 0, hand = null, front = [], back = [];
const place = (g, i, shade) => [g.x, g.y, g.r, g.from + g.ratio * turn, g.n, [0, 2, 0, 1, 0, 2, 1][(i * 5) % 7], (i * 0.61803) % 1, shade];
const scene = pageScene(canvas, page, {
  name: 'clockwork-type', status: $('status'), onPlain: () => { wind.hidden = true; },
  setup({ sim, W, H, w }) {
    front = train(W, BASE); back = train(W, BASE, { most: 44, least: 22, seed: 77, edge: 30 }); const k = { ink: new InkDistance(sim, W, H, 1.5, 1), finish: new SharpFinish(sim, W, H, w, 1.9), open: sim.pair(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba16f'), gears: new Instances(sim, GEAR_VERTEX, GEAR, { aGear: 4, aLook: 4 }, MOST), pOpen: sim.program(OPEN), front: sim.program(FRONT), look: sim.program(LOOK), fresh: true }; k.face = sim.target(k.finish.scene.w, k.finish.scene.h); k.works = sim.target(k.finish.scene.w, k.finish.scene.h); edited = true;
    k.free = () => { k.ink.free(); k.finish.free(); k.gears.free(); sim.free(k.open, k.works, k.face); for (const p of [k.pOpen, k.front, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (settle > 0) settle = Math.max(0, settle - dt); if (edited) { edited = false; settle = 1.6; k.ink.update(tex); }
    if (settle > -0.5 || k.fresh) { const uGo = still || k.fresh || settle <= 0 ? 1 : 1 - Math.exp(-dt * 7); sim.run(k.pOpen, k.open.write, { uOld: k.open.read, uInk: k.ink.map, uGo }); k.open.swap(); sim.run(k.front, k.face, { uOpen: k.open.read, uSize }); k.fresh = false; if (settle <= 0) settle = -1; }
    // It goes a bit at a time, like a clock. A push from a hand carries on by itself and slows down.
    if (hand) { spin += (hand.by / Math.max(dt, 0.008) - spin) * (1 - Math.exp(-dt * 18)); turn += hand.by; hand.by = 0; } else if (!still) { const go = (b) => { const f = b - Math.floor(b), t = Math.min(1, f / 0.42); return Math.floor(b) + t * t * (3 - 2 * t); }, was = go(beat); beat += dt / TICK; turn += (go(beat) - was) * speed.valueAsNumber / 100 * 0.42; turn += spin * dt; spin *= Math.exp(-dt * 0.85); }
    const all = [...back.map((g, i) => place(g, i, 0)), ...front.map((g, i) => place(g, i, 1))].slice(0, MOST); all.forEach((v, i) => k.gears.data.set(v, i * 8)); const gl = sim.gl, uSharp = k.works.w / W, part = (from, to, uShadow) => { const { data, stride } = k.gears, keep = data; k.gears.data = data.subarray(from * stride); k.gears.draw(k.works, to - from, { uSize, uSharp, uShadow, uOpen: k.open.read }); k.gears.data = keep; };
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.works.fbo); gl.clearColor(0.15, 0.085, 0.055, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0, 0, 0, 0); const b = back.length; part(0, b, [3, 5, 0.42]); part(0, b, [0, 0, 0]); part(b, all.length, [4, 6, 0.50]); part(b, all.length, [0, 0, 0]);
    k.finish.run(k.look, { uFront: k.face, uWorks: k.works, uOpen: k.open.read, uSize, uCaret: caretBox(canvas, words) }, { page: tex, from: BASE + 2 });
    return !!hand || !still && (calm < REST || settle >= 0 || Math.abs(spin) > 0.05);
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const p = at(e); let best = null, far = 1e9; for (const g of front) { const d = Math.hypot(g.x - p[0], g.y - p[1]) - g.r; if (d < far) { far = d; best = g; } } if (best && p[1] < BASE) { hand = { gear: best, at: p, by: 0 }; spin = 0; wake(); } });
// Your finger pushes the rim of the gear that it's on, and since they all mesh, that one turns the rest.
addEventListener('pointermove', (e) => { if (!hand) return; const p = at(e), g = hand.gear; let near = g, far = Math.hypot(g.x - p[0], g.y - p[1]) - g.r; for (const o of front) { const d = Math.hypot(o.x - p[0], o.y - p[1]) - o.r; if (d < far - 2) { far = d; near = o; } } hand.gear = near; const rx = p[0] - near.x, ry = p[1] - near.y, r2 = Math.max(rx * rx + ry * ry, near.r * near.r * 0.35); hand.by += (rx * (p[1] - hand.at[1]) - ry * (p[0] - hand.at[0])) / r2 / near.ratio; hand.by = Math.max(-1.5, Math.min(1.5, hand.by)); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (hand) { hand = null; spin = Math.max(-9, Math.min(9, spin)); wake(); } });
fitType(words, { most: 132, least: 52, room: () => 384, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the front, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (!reduced.matches) spin = Math.min(9, Math.max(spin, 0) + 5.5); wake(); });
// #endregion hand
window.__clock = { get frames() { return scene.frames; }, get many() { return [front.length, back.length]; }, get turn() { return turn; }, set calm(v) { calm = v; spin = 0; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Every gear meshes with the one that turns it', expect: 'pass', why: 'Make a train of gears in plain script, turn it by an odd amount, and look at the place where each pair meets: a tooth on one side has to be at a gap on the other',
    run: async () => { const g = train(300, 300); let worst = 0; for (const o of g) { if (o.by < 0) continue; const p = g[o.by], a = Math.atan2(o.y - p.y, o.x - p.x), t = 1.234, one = Math.cos(p.n * (a - p.from - p.ratio * t)), two = Math.cos(o.n * (a + Math.PI - o.from - o.ratio * t)); worst = Math.max(worst, Math.abs(one + two)); } return need(worst < 1e-3, `${g.length} gears, and the worst pair's out by ${worst.toFixed(6)} of a tooth's height.`); } },
  { name: 'No other gears touch', expect: 'pass', why: 'Measure the space between every pair in the same train that isn\'t meant to mesh',
    run: async () => { const g = train(300, 300); let least = 1e9; g.forEach((a, i) => g.forEach((b, j) => { if (j > i && a.by !== j && b.by !== i) least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r); })); return need(least > 2.9, `The closest two are ${least.toFixed(1)} px apart, and their teeth need 2.9.`); } },
];
runTests($('tests'), supported ? tests : []);
