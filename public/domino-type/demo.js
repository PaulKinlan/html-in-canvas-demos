// Hundreds of dominoes standing in rows. Live text is painted on their tops, and again, across all of them, on their faces.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { Instances, Smooth } from '/lib/instances.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('table'), page = $('page'), words = $('words'), stiff = $('stiff'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 492, REST = 25, STEP = 1 / 120;                                        // where the controls start, seconds until it rests, and one step of the falling
const GAP = 9, THICK = 4, HIGH = 21, DEEP = 17, ROW = 19, TOP = 50, SIDE = 20;      // sizes in px: from one domino to the next, the domino itself, from one row to the next, and the margins
const LEAN = [0.17, 0.5];                                                           // you're looking from the front, and a bit from the left

// #region falling
const RAD = Math.PI / 180, TIPS = Math.atan(THICK / HIGH), TOUCH = Math.asin((GAP - THICK) / HIGH), FLAT = 90 * RAD, REACH = 0.5 * TOUCH;
/** How far over the next domino has to be, when this one is at angle a and leans on it. */
export const pushes = (a) => { if (a <= TOUCH) return 0; const x = HIGH * Math.sin(a) - GAP, y = HIGH * Math.cos(a); return Math.min(FLAT, Math.max(0, Math.acos(Math.max(-1, -THICK / Math.hypot(x, y))) - Math.atan2(y, x))); };
/** The other way round: how far this one can go when the next one has stopped at angle b. */
export const stops = (b) => Math.min(FLAT, b + Math.asin((GAP * Math.cos(b) - THICK) / HIGH));
/** One row of dominoes, for one step. Angles are more than 0 to the right. */
export function fall(angle, speed, dt, most = 6) {
  const n = angle.length;
  for (let i = 0; i < n; i++) { const a = Math.abs(angle[i]), way = Math.sign(angle[i]) || 1; if (a > TIPS) speed[i] = way * Math.min(most, speed[i] * way + 60 * Math.sin(a - TIPS * 0.6) * dt); else speed[i] = (speed[i] - angle[i] * 260 * dt) * Math.exp(-dt * 7); angle[i] += speed[i] * dt; }
  // Whoever's leaning pushes the next one along, first to the right and then to the left. It can only go as fast as the next one gets out of the way.
  for (const way of [1, -1]) {
    const first = way > 0 ? 0 : n - 1, last = way > 0 ? n - 1 : 0;
    for (let i = first; i !== last; i += way) { const a = angle[i] * way; if (a <= TOUCH) continue; const j = i + way; if (angle[j] * way < -0.02) continue; const b = pushes(a); if (angle[j] * way < b) { const got = Math.min(b, angle[j] * way + most * dt); speed[j] = way * Math.max(speed[j] * way, Math.min(most, (got - angle[j] * way) / dt)); angle[j] = way * got; } }
    // Nobody can go through the next one. The one at the end of the row lies flat, and the rest lean on each other.
    for (let i = last; i !== first - way; i -= way) { const a = angle[i] * way, b = i === last ? 0 : angle[i + way] * way, room = i === last ? FLAT : b < 0 ? Math.max(REACH, TOUCH + b) : stops(b); if (a > room) { angle[i] = room * way; speed[i] = way * Math.min(speed[i] * way, i === last ? 0 : Math.max(0, speed[i + way] * way)); } }
  }
}
// #endregion falling

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
const COPY = 'uniform sampler2D uPage; void main() { outColor = vec4(texture(uPage, vUv).a); }';
const TABLE = COMMON + `
uniform vec2 uSize; uniform vec4 uField; float box(vec2 p, vec4 b, float r) { vec2 q = abs(p - 0.5 * (b.xy + b.zw)) - 0.5 * (b.zw - b.xy) + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() { vec2 p = vUv * uSize; float grain = noise(vec2(p.x * 0.012 + 2.0, p.y * 0.42)) * 0.6 + noise(vec2(p.x * 0.05, p.y * 1.7)) * 0.4, plank = floor(p.y / 82.0); vec3 c = mix(vec3(0.115, 0.075, 0.07), vec3(0.205, 0.135, 0.115), grain) * (0.86 + 0.24 * hash(vec2(plank, 3.0))); c *= 1.0 - 0.5 * smoothstep(1.3, 0.0, abs(fract(p.y / 82.0) - 0.5) * 82.0 - 40.0 + 1.0) * 0.0; c *= 1.0 - 0.72 * smoothstep(20.0, -8.0, box(p - vec2(7.0, 5.0), uField, 6.0)); c *= 1.12 - 0.5 * length((vUv - vec2(0.35, 0.3)) * vec2(0.8, 1.0)); outColor = vec4(c, 1); }`;

// #region domino
const VERTEX = `#version 300 es
precision highp float; precision highp sampler2D;
in vec4 aPlace; in vec4 aTurn; uniform sampler2D uNow, uWas; uniform vec2 uSize; uniform float uMix; out vec3 vAt; out vec2 vInk; out vec2 vSide; flat out vec4 vTurn; flat out vec3 vFace; flat out vec2 vHow;
const vec3 SIZE = vec3(${THICK}.0, ${DEEP}.0, ${HIGH}.0); const vec2 LEAN = vec2(${LEAN}); const float REST = ${stops(65 * RAD).toFixed(4)};
vec3 tilt(vec3 p, float a) { float e = a >= 0.0 ? SIZE.x * 0.5 : -SIZE.x * 0.5, s = sin(a), c = cos(a), x = p.x - e; return vec3(e + x * c + p.z * s, p.y, -x * s + p.z * c); }
vec2 seen(vec3 p) { return vec2(p.x + LEAN.x * p.z, p.y - LEAN.y * p.z); }
void main() {
  // Five sides of a box. Nobody ever sees the back.
  int side = gl_VertexID / 6, k = gl_VertexID % 6; vec2 c = vec2(k == 1 || k == 4 || k == 5 ? 1 : 0, k == 2 || k == 3 || k == 5 ? 1 : 0); if (k == 3) c = vec2(0, 1); if (k == 4) c = vec2(1, 0); vec3 p, n;
  if (side == 0) { p = vec3(0, c); n = vec3(-1, 0, 0); } else if (side == 1) { p = vec3(1, c); n = vec3(1, 0, 0); } else if (side == 2) { p = vec3(c, 1); n = vec3(0, 0, 1); } else if (side == 3) { p = vec3(c.x, 1, c.y); n = vec3(0, 1, 0); } else { p = vec3(c, 0); n = vec3(0, 0, -1); }
  vSide = side == 2 || side == 4 ? c * SIZE.xy : side == 3 ? c * SIZE.xz : c * SIZE.yz; p = (p - vec3(0.5, 0.5, 0)) * SIZE; float a = aTurn.x, r = aPlace.z, over = smoothstep(0.5, 1.0, abs(a));
  // The picture on a side is what you'd see there when it's come to rest, so it isn't stretched.
  vec3 still = side == 0 ? tilt(p, REST) : side == 1 ? tilt(p, -REST) : side == 2 ? mix(p, tilt(p, a < 0.0 ? -REST : REST), over) : p; vInk = (aPlace.xy + seen(still)) / uSize;
  // When the words change, the dominoes that have to change jump up and come down with the new paint.
  float when = clamp(uMix * 1.7 - r * 0.7, 0.0, 1.0), differs = 0.0; for (int i = -1; i <= 1; i++) { vec2 at = (aPlace.xy + seen(tilt(vec3(0, float(i) * 6.0, 15.0), a))) / uSize; differs = max(differs, abs(textureLod(uNow, at, 0.0).r - textureLod(uWas, at, 0.0).r)); }
  vec3 q = tilt(p, a); vAt = q; q.z += 13.0 * sin(3.1416 * when) * smoothstep(0.1, 0.6, differs); vec3 m = tilt(n * 100.0, a) - tilt(vec3(0), a); vFace = normalize(m); vTurn = aTurn; vHow = vec2(float(side), when);
  vec2 s = (aPlace.xy + seen(q)) / uSize * 2.0 - 1.0; gl_Position = vec4(s, 1.0 - (q.z + 4.0) / 40.0, 1);
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; in vec3 vAt; in vec2 vInk; in vec2 vSide; flat in vec4 vTurn; flat in vec3 vFace; flat in vec2 vHow; uniform sampler2D uNow, uWas; uniform vec2 uSize; out vec4 outColor;
${COMMON}
vec3 bands(float t, vec3 a, vec3 b, vec3 c, vec3 d) { t = clamp(t, 0.0, 1.0) * 3.0; return t < 1.0 ? mix(a, b, t) : t < 2.0 ? mix(b, c, t - 1.0) : mix(c, d, t - 2.0); }
// Does the domino next to this one get in the way of the lamp? Both are seen from the front here, so it's two lines crossing.
float shade(vec2 p, float from, float a) { vec2 l = normalize(vec2(-0.50, 0.86)), o = vec2(from + (a >= 0.0 ? 2.0 : -2.0), 0), d = vec2(sin(a), cos(a)) * ${HIGH}.0, w = o - p; float k = l.x * d.y - l.y * d.x; if (abs(k) < 1e-3) return 0.0; float t = (w.x * d.y - w.y * d.x) / k, s = (w.x * l.y - w.y * l.x) / k; return t > 0.02 && s > 0.0 ? smoothstep(1.0, 0.88, s) : 0.0; }
void main() {
  int side = int(vHow.x + 0.5); vec2 now = vec2(texture(uWas, vInk).r, texture(uNow, vInk).r); float ink = smoothstep(0.35, 0.65, mix(now.x, now.y, step(0.5, vHow.y))); if (vInk.y * uSize.y > ${BASE - 8}.0) ink = 0.0; vec2 p = vInk; float t = p.y * 1.12 + (p.x - 0.5) * 0.30 - 0.06; vec3 c;
  vec3 ivory = vec3(0.93, 0.90, 0.83) * (0.95 + 0.07 * vTurn.w);
  // Once it's over, the thin top edge would show as a stripe between two faces, so it takes on their colour.
  float over = side == 2 ? smoothstep(0.5, 1.0, abs(vTurn.x)) : 1.0; vec3 dusk = mix(bands(t, vec3(0.30, 0.12, 0.52), vec3(0.88, 0.16, 0.42), vec3(1.0, 0.45, 0.20), vec3(1.0, 0.76, 0.28)) * (0.95 + 0.09 * vTurn.w), vec3(1.0, 0.97, 0.90), ink), pool = 1.22 * mix(bands(t, vec3(0.05, 0.16, 0.40), vec3(0.03, 0.40, 0.62), vec3(0.10, 0.66, 0.66), vec3(0.62, 0.86, 0.60)) * (0.95 + 0.09 * vTurn.w), vec3(1.0, 0.90, 0.42), ink);
  if (side == 0) c = dusk; else if (side == 1) c = pool; else if (side == 2) c = mix(mix(ivory, vec3(0.78, 0.09, 0.17), ink), vTurn.x > 0.0 ? dusk : pool * 1.1, over); else c = ivory * 0.9;
  vec3 n = normalize(vFace), l = normalize(vec3(-0.48, -0.26, 0.84)); float lit = max(dot(n, l), 0.0), dark = max(shade(vAt.xz, -${GAP}.0, vTurn.y), side == 1 ? shade(vAt.xz, ${GAP}.0, vTurn.z) : 0.0);
  // Less light gets down between them.
  float deep = mix(0.40, 1.0, smoothstep(-2.0, 19.0, vAt.z + 12.0 * smoothstep(0.25, 0.9, abs(vTurn.x)))); float bright = (0.36 + 0.80 * lit * (1.0 - 0.62 * dark)) * deep;
  // The edges are rounded a little, so they catch the light.
  vec2 full = side == 2 || side == 4 ? vec2(${THICK}, ${DEEP}) : side == 3 ? vec2(${THICK}, ${HIGH}) : vec2(${DEEP}, ${HIGH}); vec2 e = min(vSide, full - vSide); float edge = min(e.x, e.y); c = c * bright + vec3(1.0, 0.95, 0.85) * smoothstep(0.9, 0.2, edge) * (0.05 + 0.22 * lit * (1.0 - dark)) * deep;
  vec3 h = normalize(l + normalize(vec3(-0.17, 0.5, 1.0))); c += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, h), 0.0), 40.0) * 0.20 * (1.0 - dark); outColor = vec4(c / (1.0 + max(c - 0.85, 0.0) * 0.6), 1);
}`;
// #endregion domino
const CARET = `uniform sampler2D uScene, uPage; uniform vec2 uSize; uniform vec3 uCaret; void main() { vec3 c = texture(uScene, vUv).rgb; vec2 p = vUv * uSize; if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.6, uCaret.z * 0.5); float d = length(max(q, 0.0)); c = mix(c, vec3(0.05, 0.03, 0.08), smoothstep(3.0, 1.0, d) * 0.8); c = mix(c, vec3(1), smoothstep(1.0, 0.2, d)); } if (p.y > ${BASE}.0) { c *= 1.0 - 0.45 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a; vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; } outColor = vec4(c, 1); }`;

// #region run
let calm = 0, busy = 0, owed = 0, mix = 1, edited = true, rows = [], kicks = [], start = reduced.matches ? 0 : 1.3, down = false, hand = null;
/** Stand a new table of dominoes up. The ones that were there already stay as they were. */
function lay(W) { const cols = Math.floor((W - SIDE * 2 - 8) / GAP), many = Math.floor((BASE - 8 - TOP) / ROW), left = (W - (cols - 1) * GAP) / 2 - 2; rows = Array.from({ length: many }, (_, r) => ({ y: TOP + ROW * (r + 0.5), x: left, angle: new Float32Array(cols), speed: new Float32Array(cols), rise: new Float32Array(cols), tone: Float32Array.from({ length: cols }, (_, i) => ((i * 7 + r * 13) * 0.61803) % 1) })); if (down || !start) for (const row of rows) row.angle.fill(stops(65 * RAD)); }
/** Give one a push. It has to go past the angle where it would drop back. */
const kick = (r, i, way) => { const row = rows[r]; if (row && i >= 0 && i < row.angle.length && !row.rise[i] && Math.abs(row.angle[i]) < TIPS) row.speed[i] = way * 6; };
const knock = () => { down = true; kicks = rows.map((_, r) => ({ r, i: 0, way: 1, t: Math.abs(r - rows.length * 0.45) * 0.055 })); };
const stand = () => { down = false; kicks = []; for (const [r, row] of rows.entries()) row.rise.forEach((_, i) => { row.rise[i] = 0.05 + i * 0.022 + r * 0.02; }); };
function step(dt) {
  for (const k of kicks) if ((k.t -= dt) <= 0) kick(k.r, k.i, k.way); kicks = kicks.filter((k) => k.t > 0); let moving = kicks.length;
  for (const row of rows) { let up = 0; for (let i = 0; i < row.rise.length; i++) if (row.rise[i]) { up++; if (row.rise[i] > dt) row.rise[i] -= dt; else { row.rise[i] = dt * 0.5; row.speed[i] = 0; row.angle[i] *= Math.exp(-dt * 13); if (Math.abs(row.angle[i]) < 0.012) row.angle[i] = row.rise[i] = 0; } } if (up) { moving++; continue; } fall(row.angle, row.speed, dt, 2.4 + 0.075 * stiff.valueAsNumber); if (row.speed.some((v) => Math.abs(v) > 0.03)) moving++; }
  return moving;
}
const scene = pageScene(canvas, page, {
  name: 'domino-type', status: $('status'), onPlain: () => { go.hidden = true; },
  setup({ sim, W, H, w }) {
    lay(W); const n = rows.length * rows[0].angle.length, k = { finish: new SharpFinish(sim, W, H, w, 1.9), all: new Instances(sim, VERTEX, FRAGMENT, { aPlace: 4, aTurn: 4 }, n), copy: sim.program(COPY), table: sim.program(TABLE), show: sim.program(CARET), ink: sim.pair(Math.round(W * 2), Math.round(H * 2)), fresh: true }; k.smooth = new Smooth(sim, k.finish.scene.w, k.finish.scene.h); edited = true;
    k.free = () => { k.finish.free(); k.all.free(); k.smooth.free(); sim.free(k.ink); for (const p of [k.copy, k.table, k.show]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (edited) { edited = false; k.ink.swap(); sim.run(k.copy, k.ink.read, { uPage: tex }); mix = k.fresh || still ? 1 : 0; if (k.fresh) sim.run(k.copy, k.ink.write, { uPage: tex }); k.fresh = false; }
    if (mix < 1) mix = Math.min(1, mix + dt / 0.6); if (start > 0 && (start -= dt) <= 0) { start = -1; if (!down) knock(); }
    if (hand) for (const [a, b] of hand.path.splice(0)) brush(a, b);
    owed = Math.min(owed + dt, 0.3); while (owed >= STEP) { owed -= STEP; busy = step(STEP); if (still) for (let i = 0; i < 700; i++) step(STEP); } { let n = 0, all = 0; for (const row of rows) for (let c = 0; c < row.angle.length; c++) { all++; if (Math.abs(row.angle[c]) > 0.3 && !row.rise[c]) n++; } if (n > all * 0.5) down = true; } go.textContent !== (down ? 'Stand them up' : 'Knock them over') && (go.textContent = down ? 'Stand them up' : 'Knock them over');
    const { data } = k.all; let i = 0; for (const row of rows) for (let c = 0; c < row.angle.length; c++) { data.set([row.x + c * GAP, row.y, row.tone[c], 0, row.angle[c], c ? row.angle[c - 1] : 1.5, row.angle[c + 1] ?? -1.5, row.tone[c]], i); i += 8; }
    const last = rows.at(-1); k.smooth.clear(); sim.run(k.table, k.smooth, { uSize, uField: [last.x - 4, TOP, last.x + last.angle.length * GAP, last.y + 9] }); k.all.draw(k.smooth, i / 8, { uNow: k.ink.read, uWas: k.ink.write, uSize, uMix: mix }, { verts: 30, solid: true }); k.smooth.into(k.finish.scene);
    sim.run(k.show, null, { uScene: k.finish.scene, uPage: tex, uSize, uCaret: caretBox(canvas, words) });
    return busy > 0 || mix < 1 || start > 0 || !!hand && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; busy = Math.max(busy, 1); scene.wake(); };
/** A finger went from a to b. Any domino near that line gets pushed the way it went, or away from it for a tap. */
function brush(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; for (let r = 0; r < rows.length; r++) { const row = rows[r], y = row.y - 6; if (y < Math.min(a[1], b[1]) - 26 || y > Math.max(a[1], b[1]) + 26) continue; const mid = Math.round(((a[0] + b[0]) / 2 - row.x) / GAP), wide = Math.ceil(Math.abs(dx) / 2 / GAP) + 3; for (let i = mid - wide; i <= mid + wide; i++) { const x = row.x + i * GAP, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0, ox = x - a[0] - dx * t, oy = y - a[1] - dy * t; if (Math.hypot(ox, oy) < 24) kick(r, i, Math.abs(dx) > 1.5 ? Math.sign(dx) : Math.sign(ox) || 1); } }
}
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words && e.target === words) return; const p = place(e); hand = { at: p, path: [[p, p]] }; start = -1; wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; const p = place(e); hand.path.push([hand.at, p]); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; const h = hand; setTimeout(() => { if (hand === h) hand = null; }, 400); wake(); });
fitType(words, { most: 128, least: 58, room: () => 392, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the dominoes, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); start = -1; if (down) stand(); else knock(); wake(); });
// #endregion hand
window.__row = { get frames() { return scene.frames; }, get rows() { return rows; }, set calm(v) { calm = v; hand = null; } };

// ---------------------------------------------------------------- live checks
const line = (n, first) => { const angle = new Float32Array(n), speed = new Float32Array(n); speed[first] = 6; return { angle, speed }; };
const tests = [
  { name: 'One push knocks a whole row over', expect: 'pass', why: 'Stand 40 dominoes in plain script, push the first one, and wait four seconds of their time',
    run: async () => { const { angle, speed } = line(40, 0); let at = 0; for (let i = 0; i < 480; i++) { fall(angle, speed, STEP); if (!at && angle[39] > 0.5) at = i * STEP; } const over = [...angle].filter((a) => a > 1).length; return need(over === 40, `${over} of 40 are over, and the last one went after ${at.toFixed(1)} s.`); } },
  { name: 'They lean on each other and don\'t go through', expect: 'pass', why: 'Do the same, and compare each one\'s angle with the furthest it could go before it was inside the next one',
    run: async () => { const { angle, speed } = line(40, 0); let worst = 0; for (let i = 0; i < 600; i++) { fall(angle, speed, STEP); for (let j = 0; j < 39; j++) worst = Math.max(worst, angle[j] - stops(angle[j + 1])); } return need(worst < 0.02, `They stopped at ${(angle[10] / RAD).toFixed(0)} degrees, and the most that one went into another was ${(worst / RAD).toFixed(1)} degrees.`); } },
];
runTests($('tests'), supported ? tests : []);
