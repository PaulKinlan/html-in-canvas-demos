// Glass marbles poured over live text. The letters are wood, and the marbles land on them, roll along them and drop off.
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
const canvas = $('box'), page = $('page'), words = $('words'), tilt = $('tilt'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 492, STEP = 1 / 240, MANY = 90, CELL = 2, FINGER = 24;      // where the controls start, one step, how many marbles, px for each cell of the map, and how big a finger is

// #region roll
/** One step for all the marbles. `ground(x, y)` gives how far it is to the closest wood and which way is out: [d, x, y]. */
export function roll(list, dt, { gx = 0, gy = 1500, W = 380, floor = BASE - 4, ground = () => [99, 0, 0], finger = null } = {}) {
  const keep = 1 - 0.35 * dt; for (const m of list) { m.vx = (m.vx + gx * dt) * keep; m.vy = (m.vy + gy * dt) * keep; const v = Math.hypot(m.vx, m.vy); if (v > 1100) { m.vx *= 1100 / v; m.vy *= 1100 / v; } m.ox = m.x; m.oy = m.y; m.x += m.vx * dt; m.y += m.vy * dt; m.hit = 0; }
  // Push everything apart that's touching, a few times over. n is the way out, and it's kept for the bounce.
  const cell = 28, at = (x, y) => Math.floor(y / cell) * 64 + Math.floor(x / cell), touch = (m, nx, ny, by) => { m.x += nx * by; m.y += ny * by; m.hit = 1; m.nx = nx; m.ny = ny; };
  for (let k = 0; k < 3; k++) {
    const boxes = new Map(); for (const m of list) { const key = at(m.x, m.y), b = boxes.get(key); if (b) b.push(m); else boxes.set(key, [m]); }
    for (const m of list) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const o of boxes.get(at(m.x + u * cell, m.y + v * cell)) ?? []) { if (o.id <= m.id) continue; const dx = o.x - m.x, dy = o.y - m.y, d2 = dx * dx + dy * dy, r = m.r + o.r; if (d2 >= r * r || !d2) continue; const d = Math.sqrt(d2), by = (r - d) * 0.5, nx = dx / d, ny = dy / d; touch(m, -nx, -ny, by); touch(o, nx, ny, by); }
    for (const m of list) {
      const [d, nx, ny] = ground(m.x, m.y); if (d < m.r) touch(m, nx, ny, Math.min(m.r - d, 5)); if (m.x < m.r) touch(m, 1, 0, m.r - m.x); if (m.x > W - m.r) touch(m, -1, 0, m.x - W + m.r); if (m.y > floor - m.r) touch(m, 0, -1, m.y - floor + m.r);
      if (finger) { const dx = m.x - finger[0], dy = m.y - finger[1], l = Math.hypot(dx, dy) || 1; if (l < m.r + FINGER) touch(m, dx / l, dy / l, Math.min(m.r + FINGER - l, 6)); }
    }
  }
  let fast = 0; for (const m of list) {
    const vx = (m.x - m.ox) / dt, vy = (m.y - m.oy) / dt; if (m.hit) { const into = m.vx * m.nx + m.vy * m.ny, out = vx * m.nx + vy * m.ny; const up = into < -110 ? -into * 0.30 : Math.min(out, 60), add = up - out; m.vx = (vx + m.nx * add) * 0.9985; m.vy = (vy + m.ny * add) * 0.9985; } else { m.vx = vx; m.vy = vy; }
    // One that's barely moving and leaning on something stays where it is, or a pile would creep for ever.
    if (m.hit && Math.hypot(m.x - m.ox, m.y - m.oy) < 7 * dt) { m.x = m.ox; m.y = m.oy; m.vx *= 0.9; m.vy *= 0.9; } m.turn += (m.hit ? m.x - m.ox : m.vx * dt * 0.6) / m.r; fast = Math.max(fast, Math.hypot(m.x - m.ox, m.y - m.oy) / dt);
  }
  return fast;
}
// #endregion roll

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
// How far it is to the wood and which way, squeezed into bytes so that the script can read it.
const PACK = 'uniform sampler2D uInk; void main() { vec4 i = texture(uInk, vUv); outColor = vec4(clamp(i.x / 80.0 + 0.5, 0.0, 1.0), i.yz * 0.5 + 0.5, 1); }';

// #region wood
const WOOD = COMMON + `
uniform sampler2D uInk; uniform vec2 uSize; float far(vec2 p) { return p.y < ${BASE}.0 ? texture(uInk, p / uSize).x : 40.0; }
vec3 plank(vec2 p, vec3 a, vec3 b) { float w = noise(vec2(p.x * 0.012, p.y * 0.05)) * 3.0, ring = sin((p.y * 0.20 + w * 5.0 + noise(p * vec2(0.03, 0.4)) * 1.6)); return mix(a, b, 0.5 + 0.32 * ring + 0.30 * (noise(p * vec2(0.09, 2.2)) - 0.5)); }
void main() {
  vec2 p = vUv * uSize; float d = far(p); vec4 k = texture(uInk, vUv); vec3 back = plank(p.yx * 0.8 + 40.0, vec3(0.94, 0.89, 0.80), vec3(0.985, 0.955, 0.89)); back *= 1.05 - 0.30 * length((vUv - vec2(0.38, 0.26)) * vec2(0.7, 0.9));
  // The letters stand up off the back board, so they leave a long soft shadow.
  float dark = 0.0; for (int i = 1; i <= 6; i++) { float s = float(i) * 3.4; dark = max(dark, smoothstep(2.0 + s * 0.12, -1.0 - s * 0.12, far(p - vec2(0.62, 0.78) * s)) * (1.0 - float(i) * 0.09)); } back *= mix(vec3(1), vec3(0.62, 0.50, 0.46), dark);
  float t = p.y / 480.0; vec3 one = mix(vec3(0.82, 0.24, 0.16), vec3(0.93, 0.56, 0.16), smoothstep(0.15, 0.45, t)), two = mix(one, vec3(0.10, 0.44, 0.46), smoothstep(0.50, 0.85, t)), paint = plank(p, two * 0.86, two * 1.08);
  float side = dot(k.yz, vec2(-0.6, -0.8)), round = smoothstep(-5.0, -0.4, d); vec3 wood = paint * (1.0 + 0.42 * side * round) + vec3(1.0, 0.95, 0.85) * max(side, 0.0) * smoothstep(-3.6, -2.0, d) * smoothstep(-0.4, -1.8, d) * 0.40; vec3 c = mix(back, wood, smoothstep(0.35, -0.35, d));
  if (p.y > ${BASE - 4}.0) { vec2 q = p - vec2(0, ${BASE - 4}.0); c = plank(p + 200.0, vec3(0.50, 0.30, 0.18), vec3(0.64, 0.41, 0.25)); c *= 1.0 + 0.35 * smoothstep(4.0, 0.0, q.y); } outColor = vec4(c, 1);
}`;
// #endregion wood

// #region glass
const VERTEX = `#version 300 es
in vec4 aBall; in vec4 aLook; uniform vec2 uSize; uniform float uShadow; out vec2 vP; flat out vec4 vBall; flat out vec4 vLook; void main() { vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * (uShadow > 0.5 ? 1.7 : 1.1); vBall = aBall; vLook = aLook; gl_Position = vec4((aBall.xy + vP * aBall.z + uShadow * vec2(5.5, 7.0)) / uSize * 2.0 - 1.0, 0, 1); }`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; in vec2 vP; flat in vec4 vBall; flat in vec4 vLook; uniform sampler2D uWood; uniform vec2 uSize; uniform float uShadow; out vec4 outColor;
vec3 tone(float t) { return t < 0.5 ? vec3(0.05, 0.36, 0.95) : t < 1.5 ? vec3(0.95, 0.12, 0.20) : t < 2.5 ? vec3(0.02, 0.66, 0.42) : t < 3.5 ? vec3(1.0, 0.66, 0.05) : t < 4.5 ? vec3(0.56, 0.18, 0.86) : vec3(0.0, 0.70, 0.86); }
void main() {
  float l = length(vP); if (uShadow > 0.5) { float a = smoothstep(1.35, 0.55, l) * 0.42, ring = smoothstep(0.55, 0.0, length(vP - vec2(0.15, 0.2))) * 0.30; outColor = vec4(tone(vLook.x) * ring * 0.8, a * (1.0 - ring)); return; }
  float px = 1.0 / vBall.z, a = smoothstep(1.0 + 0.4 * px, 1.0 - 0.6 * px, l); if (a <= 0.0) discard; float z = sqrt(max(0.0, 1.0 - l * l)); vec3 n = vec3(vP, z);
  // Glass this round shows what's behind it upside down.
  vec2 back = (vBall.xy - vP * vBall.z * (0.9 + 1.5 * l * l)) / uSize; vec3 c = texture(uWood, back).rgb; vec3 hue = tone(vLook.x), hue2 = tone(mod(vLook.x + 2.0 + floor(vLook.y * 3.0), 6.0)); c = mix(c, c * (hue * 1.05 + 0.08), 0.86);
  // There's a twisted ribbon of colour in the middle, and it turns as the marble rolls.
  float k = cos(vBall.w), s = sin(vBall.w); vec2 q = mat2(k, -s, s, k) * vP * 1.12; q = mat2(cos(vLook.z), -sin(vLook.z), sin(vLook.z), cos(vLook.z)) * q; float bend = 0.36 * sin(q.x * 3.6 + vLook.w * 6.0), wide = 0.40 * sqrt(max(0.0, 1.0 - q.x * q.x * 1.25)), r1 = smoothstep(wide * 0.55 + 0.08, wide * 0.55 - 0.02, abs(q.y - bend)), r2 = smoothstep(wide * 0.42 + 0.08, wide * 0.42 - 0.02, abs(q.y + bend * 0.9)); float body = 0.72 + 0.5 * dot(n, normalize(vec3(-0.4, -0.6, 0.6)));
  c = mix(c, hue2 * 1.05 * body, r2 * 0.90); c = mix(c, mix(hue, vec3(1), 0.10 + 0.5 * smoothstep(0.05, 0.0, abs(q.y - bend) - 0.02)) * body, r1 * 0.95);
  // Dark at the rim, light coming out on the far side from the lamp, and the lamp itself.
  c *= mix(0.42, 1.0, smoothstep(0.02, 0.50, z)); c += (hue * 0.65 + 0.10) * smoothstep(0.35, 0.95, l) * smoothstep(0.15, 0.95, dot(vP, vec2(0.6, 0.8))) * 0.85; vec2 w = (vP - vec2(-0.36, -0.44)) * mat2(0.8, 0.6, -0.6, 0.8); c += vec3(1) * smoothstep(1.0, 0.72, max(abs(w.x) / 0.24, abs(w.y) / 0.155)) * 0.92; c += vec3(0.9, 0.95, 1.0) * smoothstep(0.86, 0.96, l) * smoothstep(0.2, 0.9, dot(vP, vec2(-0.6, -0.8))) * 0.35;
  outColor = vec4(min(c, 1.0) * a, a);
}`;
// #endregion glass
const LOOK = COMMON + `
uniform sampler2D uAll, uPage; uniform vec2 uSize; uniform vec3 uCaret;
void main() { vec2 p = vUv * uSize; vec3 c = texture(uAll, vUv).rgb; if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.6, uCaret.z * 0.5); float d = length(max(q, 0.0)); c = mix(c, vec3(1), smoothstep(3.0, 1.4, d)); c = mix(c, vec3(0.20, 0.08, 0.05), smoothstep(1.0, 0.2, d)); } if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.45 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1); }`;

// #region run
let list = [], map = null, edited = true, calm = 0, owed = 0, hand = null, still = 0, open = 0;
/** Put a marble above the box, to drop in when it's its turn. */
const above = (m, W, i) => Object.assign(m, { x: W * (0.24 + 0.05 * Math.sin(i * 0.7)) + ((i * 0.618) % 1) * W * 0.44, y: -20 - i * 13, vx: ((i * 0.37) % 1 - 0.5) * 60, vy: 240 });
const pour = (W) => { list = Array.from({ length: MANY }, (_, i) => above({ id: i, r: 8.2 + 3.6 * ((i * 0.7548) % 1), tone: i % 6, seed: (i * 0.5698) % 1, turn: i, hit: 0, nx: 0, ny: 0 }, W, i)); still = 0; };
const ground = (x, y) => { if (!map || y < 0 || y >= BASE - 2) return [99, 0, 0]; const i = Math.min(map.h - 1, Math.floor(y / CELL)) * map.w + Math.max(0, Math.min(map.w - 1, Math.floor(x / CELL))); return [map.d[i], map.x[i], map.y[i]]; };
const scene = pageScene(canvas, page, {
  name: 'marble-type', status: $('status'), onPlain: () => { go.hidden = true; },
  setup({ sim, W, H, w }) {
    const k = { ink: new InkDistance(sim, W, H, 1.5, 1), finish: new SharpFinish(sim, W, H, w, 2.1), balls: new Instances(sim, VERTEX, FRAGMENT, { aBall: 4, aLook: 4 }, MANY), far: sim.target(Math.round(W / CELL), Math.round(H / CELL)) }; k.wood = sim.target(k.finish.scene.w, k.finish.scene.h); k.all = sim.target(k.wood.w, k.wood.h);
    for (const [name, code] of Object.entries({ pack: PACK, plank: WOOD, look: LOOK, copy: 'uniform sampler2D uFrom; void main() { outColor = texture(uFrom, vUv); }' })) k[name] = sim.program(code); edited = true; if (!list.length) pour(W);
    k.free = () => { k.ink.free(); k.finish.free(); k.balls.free(); sim.free(k.far, k.wood, k.all); for (const n of ['pack', 'plank', 'look', 'copy']) sim.gl.deleteProgram(k[n].p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const uSize = [W, H]; calm += dt; if (edited) {
      edited = false; still = 0; k.ink.update(tex); sim.run(k.pack, k.far, { uInk: k.ink.map }); const px = sim.read(k.far), { w, h } = k.far; map = { w, h, d: new Float32Array(w * h), x: new Float32Array(w * h), y: new Float32Array(w * h) }; for (let i = 0; i < w * h; i++) { map.d[i] = (px[i * 4] / 255 - 0.5) * 80; const x = px[i * 4 + 1] / 127.5 - 1, y = px[i * 4 + 2] / 127.5 - 1, l = Math.hypot(x, y) || 1; map.x[i] = x / l; map.y[i] = y / l; } sim.run(k.plank, k.wood, { uInk: k.ink.map, uSize });
    }
    const a = (tilt.valueAsNumber - 50) / 50 * 0.75, how = { gx: Math.sin(a) * 1500, gy: Math.cos(a) * 1500, W, ground, floor: open > 0 ? 5000 : BASE - 4 }; let fast = 0; open = Math.max(0, open - dt);
    const go1 = (dt1) => { if (hand) { const f = hand.now, dx = hand.at[0] - f[0], dy = hand.at[1] - f[1], l = Math.hypot(dx, dy), by = Math.min(1, 1000 * dt1 / (l || 1)); f[0] += dx * by; f[1] += dy * by; } fast = roll(list, dt1, { ...how, finger: hand?.now }); let n = 0; for (const m of list) if (m.y > H + 30) above(m, W, 4 + n++ * 1.5); };
    if (reduced.matches && !hand) { open = 0; how.floor = BASE - 4; for (let i = 0; i < 240 * 9; i++) go1(STEP); still = 1; } else { owed = Math.min(owed + dt, 0.07); while (owed >= STEP) { owed -= STEP; go1(STEP); } still = fast < 9 && !open ? still + dt : 0; }
    list.forEach((m, i) => k.balls.data.set([m.x, m.y, m.r, m.turn, m.tone, m.seed, m.seed * 6.28, m.seed], i * 8)); sim.run(k.copy, k.all, { uFrom: k.wood }); for (const uShadow of [1, 0]) k.balls.draw(k.all, list.length, { uWood: k.wood, uSize, uShadow });
    k.finish.run(k.look, { uAll: k.all, uPage: tex, uSize, uCaret: caretBox(canvas, words) }, { page: tex, from: BASE + 2 }); return !!hand || open > 0 || still < 0.5 && calm < 40;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; still = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words && e.target === words) return; const p = place(e); hand = { at: p, now: [...p] }; wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; hand.at = place(e); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; const h = hand; setTimeout(() => { if (hand === h) hand = null; wake(); }, 60); });
tilt.addEventListener('input', wake);
fitType(words, { most: 150, least: 58, room: () => 348, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the box, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (reduced.matches) pour(canvas.clientWidth); else open = 1.3; wake(); });
// #endregion hand
window.__marbles = { get frames() { return scene.frames; }, get list() { return list; }, set calm(v) { calm = v; hand = null; } };

// ---------------------------------------------------------------- live checks
const some = (n, W) => Array.from({ length: n }, (_, i) => ({ id: i, r: 8 + (i % 4), x: 20 + (i * 37) % (W - 40), y: 40 + i * 6, vx: 0, vy: 0, turn: 0, hit: 0, nx: 0, ny: 0 }));
const tests = [
  { name: 'They pile up and stop', expect: 'pass', why: 'Drop 60 marbles in a box 200 px wide in plain script, wait eight seconds of their time, and measure how far into each other they are', run: async () => { const l = some(60, 200); let fast = 0; for (let i = 0; i < 1920; i++) fast = roll(l, STEP, { W: 200, floor: 400 }); let deep = 0; l.forEach((a, i) => l.forEach((b, j) => { if (j > i) deep = Math.max(deep, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)); })); return need(fast < 9 && deep < 1.5, `The fastest was doing ${fast.toFixed(1)} px a second, and the deepest overlap was ${deep.toFixed(2)} px.`); } },
  { name: 'They don\'t go through a letter', expect: 'pass', why: 'Drop the same marbles on a wooden bar 14 px thick that goes right across the box', run: async () => { const l = some(60, 200), ground = (x, y) => { const d = Math.abs(y - 420) - 7; return [d, 0, y < 420 ? -1 : 1]; }; for (let i = 0; i < 1920; i++) roll(l, STEP, { W: 200, floor: 600, ground }); const under = l.filter((m) => m.y > 420).length; return need(under === 0, `${under} of 60 got through.`); } },
];
runTests($('tests'), supported ? tests : []);
