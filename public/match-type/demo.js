// Live text made of matches. Light one and the fire goes from match to match until the word has burnt.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { Instances } from '/lib/instances.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('tray'), page = $('page'), words = $('words'), dry = $('dry'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 492, STEP = 1 / 60, MOST = 2600, LONG = 17, REACH = 19;      // where the controls start, one step of the fire, room for this many matches, how long one looks, and how far a flame reaches

// #region matches
const some = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** A place for every match: a grid of them wherever there's ink, each one a bit out of line. */
export function places(ink, gap, right, bottom) {
  const list = []; for (let r = 1; r * gap * 0.87 < bottom && list.length < MOST; r++) for (let c = 1; c * gap < right; c++) { const x = (c + (r & 1 ? 0.5 : 0)) * gap, y = r * gap * 0.87; if (ink(x, y) && list.length < MOST) list.push({ x: x + (some(c, r) - 0.5) * gap * 0.42, y: y + (some(r, c + 9) - 0.5) * gap * 0.36, tone: some(c + 5, r), bend: some(c, r + 77) * 2 - 1, life: 1.7 + 0.9 * some(c + 31, r + 3), age: -1, heat: 0, rise: 0, wait: 0 }); }
  return list;
}
/** The words move a bit when you type, so a match takes over from whichever old one was closest, burnt or burning. If there wasn't one it's new, and comes up. */
export function inherit(list, old, reach = 11) {
  const cell = new Map(), at = (x, y) => Math.floor(y / reach) * 999 + Math.floor(x / reach); for (const m of old) { const k = at(m.x, m.y); (cell.get(k) ?? cell.set(k, []).get(k)).push(m); }
  for (const m of list) { let best = null, far = reach; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const o of cell.get(at(m.x + u * reach, m.y + v * reach)) ?? []) { const d = Math.hypot(o.x - m.x, o.y - m.y); if (d < far) { far = d; best = o; } } if (best) Object.assign(m, { age: best.age < 0 ? -1 : best.age > best.life ? m.life + best.age - best.life : best.age / best.life * m.life, heat: best.heat, rise: best.rise, wait: best.wait }); else m.rise = -0.3 * m.tone; }
}
/** Which matches each one can light. A flame goes up, so it reaches further that way. */
export function neighbours(list) {
  const cell = new Map(), at = (x, y) => Math.floor(y / 30) * 999 + Math.floor(x / 30); list.forEach((m, i) => { const k = at(m.x, m.y); (cell.get(k) ?? cell.set(k, []).get(k)).push(i); });
  for (const m of list) { m.near = []; for (let v = -30; v <= 30; v += 30) for (let u = -30; u <= 30; u += 30) for (const j of cell.get(at(m.x + u, m.y + v)) ?? []) { const o = list[j], dy = o.y - m.y, d = Math.hypot(o.x - m.x, dy * (dy < 0 ? 0.55 : 1.1)); if (o !== m && d < REACH) m.near.push([o, 1 - d / REACH]); } }
}
/** One step. Burning matches warm up the ones they reach, and a match lights when it's hot enough. Gives back how many are still busy. */
export function burn(list, dt, keen) {
  let busy = 0; for (const m of list) if (m.age >= 0 && m.age < m.life) { if (m.age > 0.05) for (const [o, pull] of m.near) if (o.age < 0 && o.rise >= 1) o.heat += pull * keen * dt; }
  for (const m of list) { if (m.age >= 0) { m.age += dt; if (m.age < m.life + 1.6) busy++; } else if (m.heat >= 1) { m.age = 0; busy++; } else if (m.heat > 0) { m.heat = Math.max(0, m.heat - dt * 0.25); busy++; } } return busy;
}
/** The matches in groups that fire can get across, and the one furthest left in each. */
export function groups(list) { const seen = new Set(), out = []; for (const m of list) { if (seen.has(m)) continue; let left = m; const todo = [m]; seen.add(m); while (todo.length) { const a = todo.pop(); if (a.x < left.x) left = a; for (const [o] of a.near) if (!seen.has(o)) { seen.add(o); todo.push(o); } } out.push(left); } return out; }
// #endregion matches

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
const COPY = 'uniform sampler2D uPage; void main() { outColor = vec4(texture(uPage, vUv).a); }';

// #region fire
// One small picture of the air: how hot it is, and how much smoke's in it. Hot air goes up, and it pulls the air at its sides in.
const AIR = COMMON + `
uniform sampler2D uAir; uniform vec2 uSize; uniform float uTime, uDt;
void main() {
  vec2 p = vUv * uSize; float t = texture(uAir, vUv).r, l = texture(uAir, (p - vec2(6, 0)) / uSize).r, r = texture(uAir, (p + vec2(6, 0)) / uSize).r;
  vec2 q = vec2(p.x * 0.045, p.y * 0.030 + uTime * 1.5); float a = noise(q), b = noise(q * 2.3 + 40.0); vec2 v = vec2((a - 0.5) * 75.0 + (b - 0.5) * 60.0 + (r - l) * 34.0, -34.0 - 88.0 * min(t, 1.2));
  vec2 was = texture(uAir, (p - v * uDt) / uSize).rg; was.r = max(0.0, was.r - uDt * (0.55 + 1.35 * was.r)); was.g = max(0.0, was.g * (1.0 - 0.75 * uDt) - 0.02 * uDt); outColor = vec4(was * smoothstep(0.0, 0.03, vUv.y), 0, 1);
}`;
// Each flame, and each match that's just gone out, puts some of that into the air.
const PUFF = [`#version 300 es
in vec4 aPuff; uniform vec2 uSize; out vec2 vP; flat out vec2 vHow; void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vP = c; vHow = aPuff.zw; vec2 s = (aPuff.xy + c * vec2(5.0, 6.5)) / uSize * 2.0 - 1.0; gl_Position = vec4(s, 0, 1); }`, `#version 300 es
precision highp float; in vec2 vP; flat in vec2 vHow; out vec4 outColor; void main() { float a = smoothstep(1.0, 0.1, length(vP)) * 0.34 * min(1.0, vHow.x + vHow.y); outColor = vec4(vHow.x * a, vHow.y * a, 0, a); }`];
// The light it all gives off: the hot bits, blurred a lot.
const GLOW = 'uniform sampler2D uAir; uniform vec2 uSize; void main() { float s = 0.0, n = 0.0; for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) { vec2 o = vec2(x, y); float w = exp(-dot(o, o) * 0.13); s += min(texture(uAir, vUv + o * 17.0 / uSize).r, 1.1) * w; n += w; } outColor = vec4(s / n); }';
// #endregion fire

// #region match
const TRAY = COMMON + `
uniform vec2 uSize;
void main() { vec2 p = vUv * uSize; float g = noise(p * 0.9) * 0.5 + noise(p * vec2(0.09, 0.6)) * 0.5; vec3 c = vec3(0.19, 0.385, 0.39) * (0.90 + 0.20 * g); c *= 1.14 - 0.55 * length((vUv - vec2(0.42, 0.34)) * vec2(0.8, 0.95)); outColor = vec4(c, 1); }`;
const LIT = 'uniform sampler2D uTray, uGlow; uniform float uDim; void main() { vec3 c = texture(uTray, vUv).rgb; outColor = vec4(c * uDim + (c * vec3(5.0, 1.6, 0.5) + vec3(0.62, 0.20, 0.03)) * texture(uGlow, vUv).r, 1); }';
const VERTEX = `#version 300 es
precision highp float;
in vec4 aPlace, aBurn; uniform vec2 uSize; uniform float uShadow; out vec2 vAt; out vec2 vUv; flat out vec4 vBurn; flat out float vTone; const float LONG = ${LONG}.0;
// aPlace is where the head is, a tone, and how far it has come up. aBurn is how much of it has gone, how hot the tip is, the bend and a seed.
vec2 along(float s) { float over = max(0.0, s - (1.0 - 0.72 * aBurn.x)), z = s * LONG * aPlace.w; if (uShadow > 0.5) over = 0.0; vec2 up = vec2(aBurn.z * 1.4 * s, -z); up += vec2(aBurn.z * 9.0 * over, 5.0 * abs(aBurn.z) * over) * over; return uShadow > 0.5 ? vec2(-up.y * 0.72 + up.x, -up.y * 0.20) : up; }
void main() { float s = float(gl_VertexID / 2) / 8.0 * 1.16, side = float(gl_VertexID & 1) * 2.0 - 1.0; vec2 a = along(s), t = normalize(along(s + 0.04) - along(s - 0.04) + vec2(0, -1e-4)); vec2 p = aPlace.xy + vec2(0, LONG) + a + vec2(-t.y, t.x) * side * 4.0; vAt = vec2(side * 4.0, s * LONG); vUv = p / uSize; vBurn = aBurn; vTone = aPlace.z; gl_Position = vec4(aPlace.w <= 0.01 ? vec2(9) : vUv * 2.0 - 1.0, 0, 1); }`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; in vec2 vAt; in vec2 vUv; flat in vec4 vBurn; flat in float vTone; uniform sampler2D uGlow; uniform float uShadow, uDim; out vec4 outColor; const float LONG = ${LONG}.0;
${COMMON}
void main() {
  float x = vAt.x, y = vAt.y, gone = smoothstep(0.0, 0.10, vBurn.x), thin = mix(1.0, 0.72, smoothstep(0.0, 0.12, y / LONG - (1.0 - 0.72 * vBurn.x)) * gone);
  vec2 h = vec2(x, y - LONG + 1.0) / (vec2(2.55, 3.2) * mix(1.0, 0.82, gone)); float head = length(h), a1 = smoothstep(1.12, 0.88, head), a0 = smoothstep(1.55 * thin + 0.3, 1.55 * thin - 0.3, abs(x)) * step(y, LONG) * smoothstep(-0.1, 0.5, y), a = max(a0, a1);
  if (uShadow > 0.5) { outColor = vec4(0, 0, 0, a * 0.34); return; }
  // The stick's square, and turned so that you see two sides of it.
  float grain = noise(vec2(x * 1.6 + vTone * 50.0, y * 0.22 + vTone * 9.0)); vec3 wood = mix(vec3(0.80, 0.60, 0.36), vec3(0.98, 0.84, 0.60), grain) * mix(0.60, 1.06, smoothstep(0.55, 0.15, x)) * mix(0.42, 1.0, smoothstep(0.0, LONG * 0.8, y));
  float line = y / LONG - (1.0 - 0.72 * vBurn.x) + (grain - 0.5) * 0.10, black = smoothstep(-0.05, 0.03, line) * gone; vec3 coal = vec3(0.050, 0.045, 0.050) * (0.7 + 1.1 * grain) * mix(0.8, 1.7, smoothstep(0.5, -0.8, x)); wood = mix(wood * mix(1.0, 0.45, smoothstep(-0.22, -0.02, line) * gone), coal, black);
  vec3 n = vec3(h.x, -h.y, sqrt(max(0.0, 1.0 - dot(h, h)))), l = normalize(vec3(-0.45, -0.62, 0.65)); float lit = max(dot(n, l), 0.0); vec3 red = mix(vec3(0.80, 0.05, 0.12), vec3(1.0, 0.17, 0.13), vTone); red = red * (0.42 + 0.85 * lit) + vec3(1.0, 0.8, 0.75) * smoothstep(0.90, 0.99, lit) * 0.55;
  red = mix(red, vec3(0.055, 0.050, 0.055) * (0.6 + 2.0 * lit) * (0.7 + 0.8 * noise(h * 3.0 + vTone * 30.0)), gone); vec3 c = mix(wood, red, a1); c = c * uDim + c * vec3(5.5, 2.6, 0.9) * texture(uGlow, vUv).r;
  // Where it's burning it glows.
  c += vBurn.y * (vec3(1.5, 0.42, 0.05) * smoothstep(0.10, 0.0, abs(line)) * a0 + vec3(1.0, 0.25, 0.03) * a1 * (1.0 - 0.7 * vBurn.x)); outColor = vec4(min(c, 1.0) * a, a);
}`;
const LOOK = COMMON + `
uniform sampler2D uScene, uAir; uniform vec2 uSize; uniform vec3 uCaret; uniform float uTime;
void main() {
  vec2 p = vUv * uSize; vec4 air = texture(uAir, vUv); vec3 c;
  if (air.r + air.g < 0.004) c = texture(uScene, vUv).rgb; else {
  float n = noise(vec2(p.x * 0.13, p.y * 0.075 + uTime * 6.5)), m = noise(vec2(p.x * 0.30 + 7.0, p.y * 0.16 + uTime * 10.5));
  // The air's picture is small and soft, so the edges of the flames are cut here, with some noise that goes up with them.
  float t = air.r * (0.55 + 0.62 * n + 0.34 * m) - 0.07; c = texture(uScene, vUv + vec2(n - 0.5, m - 0.5) * min(air.r, 1.0) * 5.0 / uSize).rgb;
  float smoke = air.g * (0.6 + 0.7 * n); c = mix(c, vec3(0.62, 0.66, 0.68), min(0.62, smoke * 0.75)); vec3 fire = vec3(1.0, 0.24, 0.03) * smoothstep(0.02, 0.30, t) + vec3(0.12, 0.46, 0.04) * smoothstep(0.18, 0.55, t) + vec3(0.0, 0.24, 0.42) * smoothstep(0.52, 0.95, t); c = c * (1.0 - 0.72 * smoothstep(0.05, 0.6, t)) + fire * (0.90 + 0.12 * t); }
  if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.6, uCaret.z * 0.5); float d = length(max(q, 0.0)); c = mix(c, vec3(0.03, 0.07, 0.08), smoothstep(3.0, 1.0, d) * 0.7); c = mix(c, vec3(1), smoothstep(1.0, 0.2, d)); }
  c = c / (1.0 + max(c - 0.9, 0.0) * 0.5); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion match

// #region run
let list = [], edited = true, first = true, start = reduced.matches ? 0 : 1.6, owed = 0, time = 0, cool = 0, dim = 1, hand = null, tooLong = false, stirred = true;
const keen = () => 2.5 + dry.valueAsNumber * 0.10, lit = () => list.reduce((n, m) => n + (m.age >= 0 && !m.wait ? 1 : 0), 0);
const strike = (m) => { if (m && m.age < 0 && m.rise >= 1) m.age = 0; };
/** Put the matches where the ink is. */
function lay(sim, k, W) {
  const px = sim.read(k.ink), gap = Math.max(4.7, Math.min(6.6, parseFloat(getComputedStyle(words).fontSize) / 19)), old = list;
  list = places((x, y) => px[(Math.floor(y / 2) * k.ink.w + Math.floor(x / 2)) * 4 + 3] > 127, gap, W, BASE - 6); if (first) for (const m of list) m.rise = 1; else inherit(list, old); first = false; neighbours(list);
}
const scene = pageScene(canvas, page, {
  name: 'match-type', status: $('status'), onPlain: () => { go.hidden = true; },
  setup({ sim, W, H, w }) {
    const kind = sim.float ? 'rgba16f' : 'rgba8', small = [Math.round(W / 2.2), Math.round(H / 2.2)], k = { finish: new SharpFinish(sim, W, H, w, 2), ink: sim.target(Math.ceil(W / 2), Math.ceil(H / 2)), air: sim.pair(...small, kind), glow: sim.target(Math.round(W / 9), Math.round(H / 9), kind), puffs: new Instances(sim, ...PUFF, { aPuff: 4 }, MOST + 8), all: new Instances(sim, VERTEX, FRAGMENT, { aPlace: 4, aBurn: 4 }, MOST) };
    for (const [name, code] of Object.entries({ copy: COPY, step: AIR, blur: GLOW, tray: TRAY, light: LIT, look: LOOK })) k[name] = sim.program(code); k.wood = sim.target(k.finish.scene.w, k.finish.scene.h); k.shown = sim.target(k.wood.w, k.wood.h); sim.run(k.tray, k.wood, { uSize: [W, H] }); edited = true;
    k.free = () => { k.finish.free(); k.puffs.free(); k.all.free(); sim.free(k.ink, k.air, k.glow, k.wood, k.shown); for (const n of ['copy', 'step', 'blur', 'tray', 'light', 'look']) sim.gl.deleteProgram(k[n].p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; let busy = 0; if (edited) { edited = false; sim.run(k.copy, k.ink, { uPage: tex }); lay(sim, k, W); }
    if (start > 0 && (start -= dt) <= 0) { start = -1; if (!lit()) strike(groups(list).sort((a, b) => a.y * 2 + a.x - b.y * 2 - b.x)[0]); }
    if (hand) { for (const [a, b] of hand.path.splice(0)) touch(a, b); busy++; }
    for (const m of list) { if (m.wait > 0) { busy++; if ((m.wait -= dt) <= 0 || still) { m.wait = 0; m.age = -1; m.heat = 0; m.rise = 0; } } if (m.rise < 1) { m.rise = still ? 1 : Math.min(1, m.rise + dt * 3.2); busy++; } }
    owed = Math.min(owed + dt, 0.2); while (owed >= STEP) {
      owed -= STEP; time += STEP; const now = burn(list, STEP, keen()); if (still) { for (let i = 0; i < 6000 && burn(list, STEP, keen()); i++); continue; } if (now || hand) cool = 1.6; busy += now;
      let n = 0; const { data } = k.puffs, put = (...v) => { data.set(v, n * 4); n++; }; for (const m of list) { if (m.age < 0 || m.wait && m.age > m.life) continue; const f = m.age / m.life, y = m.y + LONG * 0.72 * Math.min(1, f) - 1; if (f < 1) put(m.x + m.bend, y, (0.72 + 0.75 * Math.exp(-m.age * 7) + 0.16 * Math.sin(time * 9 + m.tone * 60)) * Math.min(1, m.age * 14, (1 - f) * 5), 0); else if (m.age < m.life + 1.1 && m.tone > 0.45) put(m.x + m.bend * 2, m.y, 0, 0.30 * (1 - (m.age - m.life) / 1.1)); }
      if (hand?.down) for (let i = 0; i < 3; i++) put(hand.at[0], hand.at[1] - i * 4, 0.95, 0); if (cool > 0) { k.puffs.draw(k.air.read, n, { uSize }); sim.run(k.step, k.air.write, { uAir: k.air.read, uSize, uTime: time, uDt: STEP }); k.air.swap(); }
    }
    const flames = list.reduce((n, m) => n + (m.age >= 0 && m.age < m.life ? 1 : 0), 0), want = 1 - 0.42 * Math.min(1, flames / 70); dim += (want - dim) * (still ? 1 : 1 - Math.exp(-dt * 2.2)); cool -= dt; sim.run(k.blur, k.glow, { uAir: k.air.read, uSize });
    const { data } = k.all; list.forEach((m, i) => { const f = m.age < 0 ? 0 : Math.min(1, m.age / m.life), up = Math.max(0, m.rise), grow = up * (1 + 0.5 * Math.sin(up * 3.1416) * (1 - up)); data.set([m.x, m.y, m.tone, grow, f, m.age < 0 ? 0 : Math.max(0, Math.min(1, (m.life + 0.7 - m.age) * 2)), m.bend, 0], i * 8); });
    sim.run(k.light, k.finish.scene, { uTray: k.wood, uGlow: k.glow, uDim: dim }); for (const uShadow of [1, 0]) k.all.draw(k.finish.scene, list.length, { uSize, uGlow: k.glow, uDim: dim, uShadow }, { verts: 18 });
    const s = k.finish.scene; k.finish.scene = k.shown; k.finish.run(k.look, { uScene: s, uAir: k.air.read, uSize, uTime: time, uCaret: caretBox(canvas, words) }, { page: tex, from: BASE + 2 }); k.finish.scene = s;
    const gone = lit(), done = gone > list.length * 0.5, name = done ? 'Get new matches' : 'Light them'; if (go.textContent !== name) go.textContent = name; const more = busy > 0 || cool > 0 || start > 0 || Math.abs(want - dim) > 0.01 || stirred; stirred = false; if (!more) say(gone); return more;
  },
});
// #endregion run

// #region hand
const say = (gone = 0) => { $('status').textContent = tooLong ? 'That\'s more words than there are matches for, so the end is hidden.' : gone ? (gone === list.length ? `All ${gone} matches have burnt.` : `${gone} of ${list.length} matches have burnt.`) : ''; };
const wake = () => { stirred = true; scene.wake(); };
/** Your finger's a flame. It lights what it goes over, and a tap lights the match that's closest. */
function touch(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; let best = null, far = 24; for (const m of list) { const t = l2 ? Math.max(0, Math.min(1, ((m.x - a[0]) * dx + (m.y - a[1]) * dy) / l2)) : 0, d = Math.hypot(m.x - a[0] - dx * t, m.y - a[1] - dy * t); if (d < 9) strike(m); if (d < far) { far = d; best = m; } } if (!l2) strike(best);
}
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words && e.target === words) return; const p = place(e); hand = { at: p, path: [[p, p]], down: true }; start = -1; wake(); });
addEventListener('pointermove', (e) => { if (!hand?.down) return; const p = place(e); hand.path.push([hand.at, p]); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; const h = hand; h.down = false; setTimeout(() => { if (hand === h) hand = null; wake(); }, 120); });
fitType(words, { most: 150, least: 58, room: () => 384, short: (over) => { tooLong = over; say(); } });
page.addEventListener('input', (e) => { if (e.target === words) { edited = true; start = -1; } wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); start = -1; if (lit() > list.length * 0.5) { for (const m of list) if (m.age >= 0) m.wait = 0.02 + m.x * 0.0018 + m.tone * 0.12; $('status').textContent = ''; } else for (const m of groups(list.filter((m) => m.age < 0))) strike(m); wake(); });
// #endregion hand
window.__matches = { get frames() { return scene.frames; }, get list() { return list; }, get burnt() { return lit(); }, set calm(v) { hand = null; } };

// ---------------------------------------------------------------- live checks
const line = (gapAt = 0, gap = 0) => { const l = places((x, y) => y > 20 && y < 50, 6.6, 300, 80).filter((m) => !gap || m.x < gapAt || m.x > gapAt + gap); for (const m of l) m.rise = 1; neighbours(l); return l; };
const all = (l) => { l.reduce((a, b) => a.x < b.x ? a : b).age = 0; let t = 0; while (burn(l, STEP, 8) && t < 60) t += STEP; return { t, lit: l.filter((m) => m.age >= 0).length }; };
const tests = [
  { name: 'One match lights the whole strip', expect: 'pass', why: 'Stand a strip of matches 300 px long in plain script, light the one at the left, and step the fire until nothing\'s burning', run: async () => { const l = line(), r = all(l); return need(r.lit === l.length, `${r.lit} of ${l.length} burnt, in ${r.t.toFixed(1)} s.`); } },
  { name: 'It can\'t cross a wide gap', expect: 'pass', why: 'Do the same with 24 px of matches taken out of the middle. Only the left half should burn', run: async () => { const l = line(140, 24), r = all(l), left = l.filter((m) => m.x < 140).length; return need(r.lit === left && left < l.length, `${r.lit} burnt, and there are ${left} on the left of the gap and ${l.length - left} on the right.`); } },
  { name: 'Moving the words doesn\'t put the fire out', expect: 'pass', why: 'Light the strip, stop after two seconds, and lay it again 5 px further along, which is what happens when you type a letter', run: async () => { const l = line(); l.reduce((a, b) => a.x < b.x ? a : b).age = 0; for (let i = 0; i < 120; i++) burn(l, STEP, 8); const next = line().map((m) => ({ ...m, x: m.x + 5 })), count = (a) => a.filter((m) => m.age >= 0 && m.age < m.life).length; inherit(next, l); return need(count(l) > 10 && Math.abs(count(next) - count(l)) < count(l) * 0.2, `${count(l)} were burning before, and ${count(next)} after.`); } },
];
runTests($('tests'), supported ? tests : []);
