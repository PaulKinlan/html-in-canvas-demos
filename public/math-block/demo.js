// A MathML formula on the front of a block of plywood that's been cut to the shape of the formula. Drag a number and the wood changes.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { geometryUnit } from '/lib/surface.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('block'), page = $('page'), face = $('face'), nums = [...face.querySelectorAll('.num')], picks = [...page.querySelectorAll('input[name=shape]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region sums
// The same three formulas are here and in the shader. x and y go from -3 to 3 across the block.
export const SHAPES = {
  waves: (x, y, [a, b, c]) => a * Math.sin(b * x) * Math.cos(c * y),
  ripple: (x, y, [a, b]) => { const r = Math.hypot(x, y); return a * Math.cos(b * r) / (1 + r * r / 4); },
  peaks: (x, y, [a, b]) => a * x * y * Math.exp(-(x * x + y * y) / b),
};
const NAMES = Object.keys(SHAPES), GLSL = `
float shape(int k, vec2 p, vec3 n) {
  if (k == 0) return n.x * sin(n.y * p.x) * cos(n.z * p.y);
  if (k == 1) { float r = length(p); return n.x * cos(n.y * r) / (1.0 + r * r / 4.0); }
  return n.x * p.x * p.y * exp(-dot(p, p) / n.y);
}`;
// #endregion sums

// #region camera
const LOW = -1.09, SHELF = -0.55, TALL = 0.30, AWAY = 6.4;      // the bottom of the block, the top of the plain part, how high 1 is, and how far off you are
/** Where you're looking from. Everything's in one place here, so the picture and the hit box can't disagree. */
export function camera(yaw, W) {
  const tilt = 0.60, c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), F = [-s * ct, -c * ct, -st], R = [-c, s, 0], U = [-s * st, -c * st, ct], at = [0, 0, -0.30];
  return { eye: at.map((v, i) => v - F[i] * AWAY), F, R, U, zoom: W * 2.16, cx: W / 2, cy: 232 };
}
/** A matrix that lays a w by h element on one of the four sides. Side 0 is the one that faces you when yaw is 0. */
export function lay(cam, side, w, h) {
  const a = side * Math.PI / 2, out = [Math.sin(a), Math.cos(a), 0], along = [-Math.cos(a), Math.sin(a), 0], corner = out.map((v, i) => v - along[i] + (i === 2 ? SHELF : 0)), du = along.map((v) => v * 2 / w), dv = [0, 0, (LOW - SHELF) / h];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], go = (v) => { const z = dot(v, cam.F); return [dot(v, cam.R) * cam.zoom + z * cam.cx, -dot(v, cam.U) * cam.zoom + z * cam.cy, z]; }, A = go(du), B = go(dv), C = go(corner.map((v, i) => v - cam.eye[i]));
  return new DOMMatrix([A[0], A[1], 0, A[2], B[0], B[1], 0, B[2], 0, 0, 1, 0, C[0], C[1], 0, C[2]]);
}
/** The side that's nearest to facing you. */
export const facing = (yaw) => ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
// #endregion camera

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region carve
// The height of the wood at 256 by 256 places, done again only when a number changes. While you go from one formula to another it's a mix of the two.
const CARVE = GLSL + `
uniform int uFrom, uTo; uniform vec3 uA, uB; uniform float uMix;
float high(vec2 p) { return ${TALL.toFixed(2)} * mix(shape(uFrom, p, uA), shape(uTo, p, uB), uMix); }
void main() { vec2 p = vUv * 6.0 - 3.0; float e = 0.03, h = high(p), round_ = (high(p + vec2(0.35, 0)) + high(p - vec2(0.35, 0)) + high(p + vec2(0, 0.35)) + high(p - vec2(0, 0.35))) * 0.25; outColor = vec4(h, (high(p + vec2(e, 0)) - high(p - vec2(e, 0))) / (2.0 * e / 3.0), (high(p + vec2(0, e)) - high(p - vec2(0, e))) / (2.0 * e / 3.0), round_ - h); }`;
// #endregion carve

// #region wood
const WOOD = COMMON + `
uniform sampler2D uHigh, uFace, uPage; uniform vec2 uSize; uniform vec3 uEye, uF, uR, uU, uLens; uniform float uDrag;
const float LOW = ${LOW}, SHELF = ${SHELF}, TOP = 0.56, PLY = 0.052;
vec4 high(vec2 p) { return texture(uHigh, p * 0.5 + 0.5); }
// Thin sheets, glued so the grain goes one way and then the other. Where the wood's been cut at a slant, you see their edges as rings.
vec3 ply(vec3 p, vec3 n) {
  float k = floor(p.z / PLY), f = fract(p.z / PLY), turn = mod(k, 2.0); vec2 g = turn > 0.5 ? p.xy : p.yx; float grain = noise(vec2(g.x * 3.0 + k * 7.0, g.y * 46.0 + k * 3.0)) * 0.6 + noise(vec2(g.x * 9.0, g.y * 150.0)) * 0.4; if (n.z < 0.2) grain = turn > 0.5 ? grain : noise(vec2((p.x + p.y) * 120.0, p.z * 160.0));
  vec3 c = mix(vec3(0.94, 0.78, 0.55), vec3(0.62, 0.38, 0.19), turn * 0.72); c *= 0.84 + 0.26 * grain; return c * (1.0 - 0.42 * smoothstep(0.13, 0.02, min(f, 1.0 - f)));
}
vec3 plank(vec3 p, vec2 q) { float g = noise(vec2(q.x * 2.0 + 0.5 * noise(q * vec2(3.0, 9.0)), q.y * 26.0)), f = noise(vec2(q.x * 14.0, q.y * 190.0)); return mix(vec3(0.83, 0.60, 0.36), vec3(0.96, 0.80, 0.56), 0.65 * g + 0.35 * f); }
const vec3 SUN = vec3(-0.46, 0.38, 0.80);
float shade(vec3 p) { float s = 1.0; vec3 d = SUN * 0.075; for (int i = 1; i <= 7; i++) { vec3 q = p + d * float(i); if (max(abs(q.x), abs(q.y)) > 1.0 || q.z > TOP) break; s = min(s, 1.0 - smoothstep(-0.012, 0.05, high(q.xy).x - q.z)); } return s; }
float glint(vec3 n, vec3 d, float hard) { vec3 r = reflect(d, n); return pow(max(dot(r, normalize(SUN)), 0.0), hard); }
void main() {
  vec2 px = vUv * uSize; vec3 d = normalize(uF * uLens.x + uR * (px.x - uLens.y) - uU * (px.y - uLens.z)), sun = normalize(SUN);
  // The table's painted, and the block's shadow falls on it.
  vec3 c; { float t = (LOW - uEye.z) / d.z; vec2 g = (uEye + d * t).xy; vec2 b = abs(g - vec2(0.20, -0.17)) - 0.93; float off = length(max(b, 0.0)); vec2 b2 = abs(g) - 1.0; float touch = length(max(b2, 0.0)); c = vec3(0.17, 0.33, 0.33) * (0.93 + 0.10 * noise(g * 5.0) + 0.06 * noise(g * 90.0)); float far = dot(g, g); c *= 0.42 + 0.78 / (1.0 + far * 0.055); c *= (0.38 + 0.62 * smoothstep(0.0, 0.42, off)) * (0.55 + 0.45 * smoothstep(0.0, 0.16, touch)); }
  // Go into the box round the block, and then along until you're under the wood or under the resin.
  vec3 inv = 1.0 / d, lo = (vec3(-1, -1, LOW) - uEye) * inv, hi = (vec3(1, 1, TOP) - uEye) * inv, n1 = min(lo, hi), f1 = max(lo, hi); float t0 = max(n1.x, max(n1.y, n1.z)), t1 = min(f1.x, min(f1.y, f1.z));
  if (t0 < t1) {
    vec3 p = uEye + d * t0, wall = n1.x > n1.y ? vec3(-sign(d.x), 0, 0) : vec3(0, -sign(d.y), 0); bool side = max(n1.x, n1.y) > n1.z; float h = high(p.xy).x; vec3 col = vec3(-1), view = -d; float path = 0.0; bool wet = false; vec3 skin = vec3(0, 0, 1), first = p;
    if (side && p.z < h) {
      vec2 q = vec2(dot(p.xy, vec2(-wall.y, wall.x)), p.z); float light = 0.50 + 0.62 * max(dot(wall, sun), 0.0) + 0.18 * max(dot(wall, normalize(uEye)), 0.0);
      if (p.z < SHELF) { col = plank(p, q); vec2 e = vec2(q.x * 0.5 + 0.5, (SHELF - p.z) / (SHELF - LOW)); vec4 ink = texture(uFace, e); vec2 o = vec2(0.0016, 0.006); float cut = texture(uFace, e + o).a - texture(uFace, e - o).a; col = col * (1.0 - ink.a) + ink.rgb; col *= 1.0 + 0.30 * cut; col *= light * (1.0 - 0.35 * smoothstep(LOW + 0.06, LOW, p.z)); col *= 1.0 - 0.5 * smoothstep(0.010, 0.0, SHELF - p.z); }
      else { col = ply(p, wall) * light; col *= 1.0 - 0.5 * smoothstep(0.02, 0.0, h - p.z); }
      col += vec3(1.0, 0.93, 0.8) * glint(wall, d, 30.0) * 0.18; col *= 1.0 + 0.35 * smoothstep(0.985, 1.0, max(abs(q.x), 0.0));
    } else {
      if (side && p.z < 0.0) { wet = true; skin = wall; }
      float step_ = (t1 - t0) / 44.0, t = t0, was = t0; bool hit = false; for (int i = 0; i < 44; i++) { t += step_; vec3 q = uEye + d * t; if (!wet && q.z < 0.0) { wet = true; float w = t0; w = -uEye.z / d.z; first = uEye + d * w; } if (q.z < high(q.xy).x) { hit = true; break; } was = t; }
      if (hit) { for (int i = 0; i < 6; i++) { float m = (was + t) * 0.5; vec3 q = uEye + d * m; if (q.z < high(q.xy).x) t = m; else was = m; } p = uEye + d * t; if (skin.z > 0.5 && p.z > -0.004) wet = false; vec4 g = high(p.xy); vec3 n = normalize(vec3(-g.yz, 1.0)); col = ply(p, n); float sh = shade(p + n * 0.01), hollow = clamp(1.0 - max(g.w, 0.0) * 2.6, 0.45, 1.0) + min(-min(g.w, 0.0) * 0.7, 0.14); col *= (0.40 + 0.80 * max(dot(n, sun), 0.0) * (0.25 + 0.75 * sh)) * hollow; if (!wet) col += vec3(1.0, 0.94, 0.82) * glint(n, d, 34.0) * 0.30 * sh; }
      else if (wet) { p = uEye + d * t1; col = vec3(0.02, 0.10, 0.16); }
      if (wet && col.x >= 0.0) {
        // Resin lets less through the deeper it is, and red goes first. Its top's polished, so there's a window in it.
        path = max(0.0, length(p - first)); col *= exp(-path * vec3(7.5, 2.1, 1.15)); vec3 deep = vec3(0.00, 0.20, 0.34) * (0.55 + 0.45 * max(dot(skin, sun), 0.0)); col = mix(deep, col, exp(-path * 1.5)); float swirl = noise(first.xy * 3.0 + 1.6 * noise(first.xy * 5.0 + first.z * 4.0)); col += vec3(0.10, 0.34, 0.40) * smoothstep(0.55, 0.95, swirl) * 0.30 * (1.0 - exp(-path * 4.0)); float fres = 1.0 - max(dot(view, skin), 0.0); col += vec3(0.75, 0.90, 1.0) * fres * fres * fres * fres * 0.5; vec3 r = reflect(d, skin); if (skin.z > 0.5) { vec2 w = (r.xy / max(r.z, 0.2) - vec2(-0.55 * uR.x + 0.75 * uF.x, -0.55 * uR.y + 0.75 * uF.y)) / vec2(0.42, 0.42); col += vec3(0.9, 0.97, 1.0) * 0.17 * smoothstep(1.0, 0.8, max(abs(w.x), abs(w.y))) * smoothstep(0.03, 0.08, abs(w.x)) * smoothstep(0.03, 0.08, abs(w.y)); float shore = high(first.xy).x; col += vec3(0.5, 0.8, 0.85) * 0.25 * smoothstep(-0.016, 0.0, shore) * step(shore, 0.0); }
      }
    }
    if (col.x >= 0.0) c = col;
  }
  vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion wood

// #region numbers
const START = { waves: [1.2, 1.6, 1.1], ripple: [1.7, 3.2, 1], peaks: [1.4, 2.4, 1] };
const want = structuredClone(START); let shape = 'waves', from = 'waves', blend = 1, fresh = true;
const show = () => { for (const n of nums) { const v = want[n.dataset.of][+n.dataset.i]; n.textContent = v.toFixed(1); n.setAttribute('aria-valuenow', v.toFixed(1)); } for (const m of face.querySelectorAll('math')) m.toggleAttribute('hidden', m.dataset.shape !== shape); };
/** A number that stays inside its limits and has one decimal place. */
export const hold = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)) * 10) / 10;
const put = (n, v) => { want[n.dataset.of][+n.dataset.i] = hold(v, +n.getAttribute('aria-valuemin'), +n.getAttribute('aria-valuemax')); show(); wake(); };
let grip = null;
for (const n of nums) {
  n.addEventListener('pointerdown', (e) => { grip = { n, x: e.clientX, v: want[n.dataset.of][+n.dataset.i], id: e.pointerId }; n.setPointerCapture(e.pointerId); e.stopPropagation(); });
  n.addEventListener('pointermove', (e) => { if (grip?.n === n && grip.id === e.pointerId) put(n, grip.v + (e.clientX - grip.x) / 45); });
  for (const t of ['pointerup', 'pointercancel']) n.addEventListener(t, () => { grip = null; });
  n.addEventListener('keydown', (e) => { const by = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1, PageUp: 0.5, PageDown: -0.5 }[e.key]; if (!by) return; e.preventDefault(); put(n, want[n.dataset.of][+n.dataset.i] + by); });
}
for (const r of picks) r.addEventListener('change', () => { if (r.value === shape) return; from = shape; shape = r.value; blend = 0; show(); wake(); });
page.addEventListener('submit', (e) => e.preventDefault()); face.addEventListener('submit', (e) => e.preventDefault());
// #endregion numbers

// #region run
const live = structuredClone(START); let yaw = -0.30, spin = 0, aim = null, turning = null, facePic = null, stale = true, placed = '', moved = true;
const wake = () => { moved = true; scene.wake(); };
// A drag anywhere on the block turns it. Let go and it runs on, and then it settles with a side towards you, so that you can read it.
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.num, label')) return; turning = { x: e.clientX, y: e.clientY, yaw, id: e.pointerId, t: e.timeStamp, v: 0 }; aim = null; spin = 0; });
addEventListener('pointermove', (e) => { if (!turning || turning.id !== e.pointerId) return; const to = turning.yaw + (e.clientX - turning.x) * 0.0085, dt = Math.max(1, e.timeStamp - turning.t); turning.v = (to - yaw) / dt * 1000; turning.t = e.timeStamp; yaw = to; wake(); });
addEventListener('pointerup', (e) => { if (!turning || turning.id !== e.pointerId) return; spin = e.timeStamp - turning.t > 80 ? 0 : Math.max(-9, Math.min(9, turning.v)); settle(); }); addEventListener('pointercancel', (e) => { if (turning?.id === e.pointerId) { spin = 0; settle(); } });
function settle() { const q = Math.PI / 2, end = yaw + spin * 0.35, side = Math.round(end / q) * q; aim = side + Math.max(-0.38, Math.min(0.38, end - side)); turning = null; wake(); }
canvas.addEventListener('paint', (e) => { if (!e.changedElements || e.changedElements.includes(face)) stale = true; });
/** The hit box goes on the side that faces you, in perspective, once the block's still. */
function place(cam, W) { const k = facing(yaw), key = `${yaw.toFixed(4)} ${W}`; if (key === placed) return; placed = key; const set = (el, m) => { const q = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(m) }); }; set(page, new DOMMatrix()); set(face, lay(cam, k, face.offsetWidth, face.offsetHeight)); for (const el of [page, face]) el.toggleAttribute('data-hit'); }
const scene = pageScene(canvas, page, {
  name: 'math-block', status: $('status'), onPlain: () => { document.querySelector('.plain-fallback')?.prepend(face); },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2), wood: sim.program(WOOD), carve: sim.program(CARVE), high: sim.target(256, 256, 'rgba16f') }; k.free = () => { k.finish.free(); sim.free(k.high); for (const p of [k.wood, k.carve]) sim.gl.deleteProgram(p.p); }; facePic = null; stale = true; fresh = true; placed = ''; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches; let busy = false; if (stale || !facePic) { facePic = scene.stage.upload(face); stale = false; scene.stage.begin(); }
    for (const s of NAMES) for (let i = 0; i < 3; i++) { const to = want[s][i], now = live[s][i]; if (now === to) continue; const v = still ? to : now + (to - now) * (1 - Math.exp(-dt * 13)); live[s][i] = Math.abs(v - to) < 0.002 ? to : v; fresh = true; busy = true; }
    if (blend < 1) { blend = still ? 1 : Math.min(1, blend + dt / 0.9); fresh = busy = true; }
    if (aim !== null) { if (still) yaw = aim; else yaw += (aim - yaw) * (1 - Math.exp(-dt * 6)); if (Math.abs(aim - yaw) < 0.0008) { yaw = aim; aim = null; } else busy = true; }
    if (fresh) { sim.run(k.carve, k.high, { uFrom: { int: NAMES.indexOf(from) }, uTo: { int: NAMES.indexOf(shape) }, uA: live[from], uB: live[shape], uMix: blend * blend * (3 - 2 * blend) }); fresh = false; }
    const cam = camera(yaw, W); if (aim === null && !turning) place(cam, W);
    k.finish.run(k.wood, { uHigh: k.high, uFace: facePic, uPage: tex, uSize: [W, H], uEye: cam.eye, uF: cam.F, uR: cam.R, uU: cam.U, uLens: [cam.zoom, cam.cx, cam.cy] }, { page: tex, from: H + 1 });
    const more = moved; moved = false; return busy || more;
  },
});
show();
// #endregion run
window.__math = { get frames() { return scene.frames; }, get yaw() { return yaw; }, want, get shape() { return shape; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The hit box lies on the side it\'s drawn on', expect: 'pass', why: 'Take the corners of the face at 24 angles, work out where the camera puts them, and compare that with the matrix', run: async () => { let worst = 0; for (let i = 0; i < 24; i++) { const yaw = i * 0.27 - 3, cam = camera(yaw, 400), k = facing(yaw), m = lay(cam, k, 360, 83), a = k * Math.PI / 2; for (const [u, v] of [[0, 0], [360, 0], [0, 83], [360, 83]]) { const s = u / 180 - 1, p = [Math.sin(a) - Math.cos(a) * s, Math.cos(a) + Math.sin(a) * s, SHELF + (LOW - SHELF) * v / 83].map((c, j) => c - cam.eye[j]), dot = (b) => p[0] * b[0] + p[1] * b[1] + p[2] * b[2], z = dot(cam.F), x = cam.cx + dot(cam.R) / z * cam.zoom, y = cam.cy - dot(cam.U) / z * cam.zoom, q = m.transformPoint(new DOMPoint(u, v)); worst = Math.max(worst, Math.hypot(q.x / q.w - x, q.y / q.w - y)); } } return need(worst < 0.01, `The furthest out was ${worst.toFixed(5)} px.`); } },
  { name: 'The formulas do what they say', expect: 'pass', why: 'Work out each one at a place where the answer\'s easy: the top of a wave, the middle of the ripple, and an edge of the peaks', run: async () => { const a = SHAPES.waves(Math.PI / 2, 0, [2, 1, 1]), b = SHAPES.ripple(0, 0, [1.5, 3]), c = SHAPES.peaks(0, 2, [1, 2]); return need(Math.abs(a - 2) < 1e-9 && Math.abs(b - 1.5) < 1e-9 && c === 0, `${a.toFixed(1)}, ${b.toFixed(1)} and ${c.toFixed(1)}.`); } },
  { name: 'The wood\'s never cut deeper than the block', expect: 'pass', why: 'Turn every number up as far as it goes, and look for the highest and lowest places in each shape', run: async () => { let top = -9, low = 9; for (const s of NAMES) { const most = START[s].map((v, i) => +(nums.find((n) => n.dataset.of === s && +n.dataset.i === i)?.getAttribute('aria-valuemax') ?? v)); for (let y = -3; y <= 3; y += 0.1) for (let x = -3; x <= 3; x += 0.1) { const h = SHAPES[s](x, y, most) * TALL; top = Math.max(top, h); low = Math.min(low, h); } } return need(top < 0.56 && low > SHELF, `From ${low.toFixed(2)} to ${top.toFixed(2)}, and there's room from ${SHELF} to 0.56.`); } },
];
runTests($('tests'), supported ? tests : []);
