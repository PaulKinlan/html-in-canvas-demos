// Eight letters and one tube. The browser's scheduler decides which goes up first.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('post'), page = $('page'), send = $('send'), say = $('say'), rack = [...$('rack').children], reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region tasks
// Every letter's a task with a controller of its own, so its priority can change until it runs.
const LEVELS = ['user-blocking', 'user-visible', 'background'], CAN = 'scheduler' in globalThis && 'TaskController' in globalThis;
export function postAll(controllers) { const ran = []; return Promise.all(controllers.map((c, i) => scheduler.postTask(() => { ran.push(i); }, { signal: c.signal }))).then(() => ran); }
const letters = [...page.querySelectorAll('#tray button')].map((el, i) => ({ el, i, name: el.textContent, level: LEVELS.indexOf(el.dataset.level), ctl: null, place: -1, t: 0, felt: LEVELS.indexOf(el.dataset.level) }));
function label(l) { l.el.setAttribute('aria-label', `${l.name}, ${LEVELS[l.level]}`); }
function ready() { for (const l of letters) { l.ctl = CAN ? new TaskController({ priority: LEVELS[l.level] }) : null; l.place = -1; l.t = 0; l.el.disabled = false; label(l); } for (const li of rack) li.lastElementChild.textContent = ''; }
let phase = 'tray', start = 0;
for (const l of letters) l.el.addEventListener('click', () => { if (phase !== 'tray') return; l.level = (l.level + 1) % 3; l.ctl?.setPriority(LEVELS[l.level]); label(l); tell(`${l.name} is ${LEVELS[l.level]}`); });
send.addEventListener('click', async () => {
  if (phase === 'rack') { phase = 'tray'; ready(); send.textContent = 'Send them all'; tell('Tap a letter to change its priority'); return; } if (phase !== 'tray') return; if (!CAN) { tell('This browser has no scheduler.postTask()'); return; }
  phase = 'busy'; const order = await postAll(letters.map((l) => l.ctl)); order.forEach((i, n) => { letters[i].place = n; letters[i].el.disabled = true; }); phase = 'fly'; start = clock; send.setAttribute('aria-disabled', 'true'); tell('Up they go'); if (reduced.matches) land();
});
function land() { phase = 'rack'; const by = [...letters].sort((a, b) => a.place - b.place); by.forEach((l, n) => { l.t = 9; rack[n].lastElementChild.textContent = l.name; }); send.removeAttribute('aria-disabled'); send.textContent = 'Bring them back'; const first = by[0], nth = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']; tell(first.i ? `${first.name} was posted ${nth[first.i]} and got there first` : `${first.name} was posted first and got there first`); }
$('mix').addEventListener('click', () => { if (phase !== 'tray') return; for (const l of letters) { l.level = Math.floor(Math.random() * 3); l.ctl?.setPriority(LEVELS[l.level]); label(l); } tell('All mixed up'); });
function tell(text) { if (say.textContent !== text) say.textContent = text; wake(); } page.addEventListener('submit', (e) => e.preventDefault());
// #endregion tasks

// #region route
// The tube's straight lines and quarter turns, measured along from its mouth. Both ends carry on a little way past the glass.
const PAST = 64, R = 37;
export function route(W) {
  const l = 44, r = W - 44, m = W / 2, pts = [[l, 446 + PAST], [l, 370], [r, 370], [r, 296], [l, 296], [l, 222], [m, 222], [m, 160 - PAST]], parts = []; let s = -PAST, from = pts[0];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], last = i === pts.length - 1, to = last ? b : [b[0] - d[0] * R, b[1] - d[1] * R], len = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]); parts.push({ line: [...from, ...d], len, s }); s += len; if (last) break; const c = pts[i + 1], e = [Math.sign(c[0] - b[0]), Math.sign(c[1] - b[1])]; const mid = [to[0] + e[0] * R, to[1] + e[1] * R], turn = d[0] * e[1] - d[1] * e[0]; parts.push({ arc: [...mid, Math.atan2(to[1] - mid[1], to[0] - mid[0]), turn], len: R * Math.PI / 2, s }); s += R * Math.PI / 2; from = [b[0] + e[0] * R, b[1] + e[1] * R]; }
  return { parts, end: s - PAST, mouth: [l, 446], out: [m, 160] };
}
// #endregion route

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 brass(float v, float n) { float k = 0.30 + 0.75 * pow(max(0.0, 1.0 - abs(v + 0.38) * 1.5), 1.5) + 0.32 * pow(max(0.0, 1.0 - abs(v - 0.72) * 3.0), 2.0) + 0.22 * (1.0 - v * v); return mix(vec3(0.30, 0.17, 0.05), vec3(1.0, 0.80, 0.42), k * 0.80) * (0.92 + 0.16 * n); }`;

// #region tube
// Where a point is along the tube (x) and across it (y), going by one piece of it.
const PIECE = `
uniform vec4 uPart[13], uMore[13];
vec2 piece(vec2 p, int i) { vec4 a = uPart[i], b = uMore[i]; vec2 q = p - a.xy; if (b.x < 0.5) return vec2(b.z + dot(q, a.zw), dot(q, vec2(-a.w, a.z))); float t = atan(q.y, q.x) - a.z; t = mod(t * a.w + 3.14159, 6.28318) - 3.14159; return vec2(b.z + t * ${R}.0, (${R}.0 - length(q)) * a.w); }`;
// Which piece each pixel's nearest to. Drawn once, so a capsule can bend round the corners.
const MAP = PIECE + `
uniform vec2 uSize;
void main() { vec2 p = vUv * uSize; vec4 best = vec4(-9999.0, 99.0, 99.0, -1.0); for (int i = 0; i < 13; i++) { vec2 m = piece(p, i); vec4 b = uMore[i]; float on = m.x - b.z; if (on < -0.01 || on > b.y + 0.01) continue; if (abs(m.y) < abs(best.y)) best = vec4(m, b.x < 0.5 && b.y > 90.0 ? min(on, b.y - on) : 99.0, float(i)); } outColor = best; }`;
// #endregion tube

// #region room
const ROOM = COMMON + `
uniform sampler2D uMap; uniform vec2 uSize, uCell; uniform float uLow, uEnd, uFront; uniform vec4 uRows;
void main() { vec2 p = vUv * uSize; vec2 m = textureLod(uMap, vUv, 0.0).xy; float ad = abs(m.y), on = step(0.0, m.x) * step(m.x, uEnd);
  // Brass collars where the tube's held to the wall, and one round each end.
  float near = min(abs(textureLod(uMap, vUv, 0.0).z - 7.0), min(abs(m.x), abs(uEnd - m.x)) * 0.65); if (m.x < 70.0 || m.x > uEnd - 56.0) near = min(abs(m.x), abs(uEnd - m.x)) * 0.65; float collar = on * step(near, 6.5) * step(ad, 23.0), lip = smoothstep(6.5, 5.5, near);
  if (uFront > 0.5) { vec4 o = vec4(0); if (on > 0.5 && ad < 20.0) { float v = m.y / 20.0; float shine = 0.55 * smoothstep(0.13, 0.0, abs(v + 0.60)) + 0.16 * smoothstep(0.10, 0.0, abs(v - 0.70)) + 0.10 * smoothstep(0.3, 0.0, abs(v + 0.35)); float rim = smoothstep(0.80, 1.0, abs(v)); o = vec4(vec3(0.75, 0.92, 0.90) * (shine + 0.38 * rim), 0.10 + 0.45 * rim) * smoothstep(20.0, 19.0, ad); } if (collar > 0.5) { float v = m.y / 23.0; vec3 b = brass(v, noise(p * 0.8)); b *= 1.0 - 0.45 * smoothstep(3.0, 6.5, near) + 0.4 * smoothstep(1.2, 0.2, abs(near - 4.0)); o = vec4(b, 1); } outColor = o; return; }
  // Glazed tiles, laid like bricks, cream above and green below.
  vec2 g = p / vec2(58.0, 29.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 id = floor(g), f = (fract(g) - 0.5) * vec2(58.0, 29.0); float e = -box(f, vec2(28.0, 13.5), 2.5); float up = step(p.y, 145.0), trim = step(abs(p.y - 145.0), 14.5); vec3 c = mix(vec3(0.045, 0.235, 0.185), vec3(0.075, 0.32, 0.25), hash(id)); c = mix(c, mix(vec3(0.80, 0.76, 0.63), vec3(0.90, 0.86, 0.74), hash(id)), up * (1.0 - trim)); vec2 n = 0.55 * smoothstep(4.0, 0.0, e) * vec2(abs(f.x) > 28.0 - 4.0 ? sign(f.x) : 0.0, abs(f.y) > 13.5 - 4.0 ? sign(f.y) : 0.0) + 0.05 * (vec2(noise(p * 0.07 + id), noise(p * 0.07 + 50.0 + id)) - 0.5); c *= 0.94 - 0.55 * dot(n, vec2(0.35, 0.9)); vec2 lamp = p + n * 90.0 - vec2(uSize.x * 0.72, 30.0); c += 0.24 * exp(-dot(lamp, lamp) / 9000.0); c = mix(mix(vec3(0.02, 0.09, 0.07), vec3(0.50, 0.46, 0.37), up * (1.0 - trim)), c, smoothstep(-0.6, 0.5, e)); c *= 1.10 - 0.42 * length((p - vec2(uSize.x * 0.6, 120.0)) / vec2(uSize.x, 560.0));
  vec2 sm = textureLod(uMap, (p - vec2(9.0, 13.0)) / uSize, 0.0).xy; c *= 1.0 - 0.42 * smoothstep(24.0, 14.0, abs(sm.y)) * step(0.0, sm.x) * step(sm.x, uEnd); if (on > 0.5 && ad < 20.0) { float v = m.y / 20.0; c = c * 0.50 + vec3(0.01, 0.045, 0.045) + 0.05 * (1.0 - v * v); }
  // Two mahogany racks with felt at the back of each hole.
  for (int k = 0; k < 2; k++) { float top = k == 0 ? uRows.x : uRows.z, bottom = (k == 0 ? uRows.y : uRows.w) + uCell.y; vec2 mid = vec2(uSize.x * 0.5, 0.5 * (top + bottom)), half_ = vec2(uSize.x * 0.5 - 3.0, 0.5 * (bottom - top) + 7.0); float sh = box(p - mid - vec2(4, 9), half_, 6.0); c *= 1.0 - 0.45 * smoothstep(10.0, -4.0, sh); float d = box(p - mid, half_, 6.0); if (d < 0.0) { float grain = fbm(vec2(p.x * 0.018, p.y * 0.55 + 3.0 * noise(p * 0.014))); c = mix(vec3(0.20, 0.065, 0.035), vec3(0.50, 0.215, 0.11), grain) * (1.0 + 0.35 * smoothstep(-3.0, -0.5, d) * (p.y < mid.y ? 1.0 : -0.8)); float w = uSize.x / 4.0; vec2 q = vec2(mod(p.x, w) - 0.5 * w, p.y - (p.y < mid.y ? top : bottom - uCell.y) - 0.5 * uCell.y); float h = box(q, vec2(0.5 * w - 4.0, 0.5 * uCell.y), 9.0); if (h < 0.0) { c = (k == 0 ? vec3(0.055, 0.12, 0.095) : vec3(0.13, 0.05, 0.045)) * (0.75 + 0.4 * noise(p * 1.4)); c *= mix(0.30, 1.0, smoothstep(-11.0, 14.0, q.y + 0.5 * uCell.y - 6.0)); } else c *= 1.0 - 0.35 * smoothstep(2.0, 0.0, h) + 0.30 * smoothstep(1.5, 0.0, abs(h - 1.4)) * step(0.0, q.y); } }
  if (p.y > uLow) { float gr = fbm(vec2(p.x * 0.014, p.y * 0.5 + 3.0 * noise(p * 0.012) + 40.0)); c = mix(vec3(0.16, 0.05, 0.028), vec3(0.32, 0.125, 0.065), gr); c += 0.12 * smoothstep(2.0, 0.0, p.y - uLow); } outColor = vec4(c, 1); }`;
// #endregion room

// #region capsules
const LOOK = COMMON + PIECE + `
uniform sampler2D uPage, uRoom, uFrontTex, uMap; uniform vec2 uSize, uHalf; uniform vec4 uAt[8], uPose[8], uHome[8]; uniform float uLow, uSmall, uTray;
vec3 felt(float k) { vec3 r = vec3(0.80, 0.10, 0.08), y = vec3(0.95, 0.66, 0.10), b = vec3(0.13, 0.36, 0.72); return k < 1.0 ? mix(r, y, k) : mix(y, b, k - 1.0); }
// q is in the capsule's own pixels, with its middle at 0. The note inside is the button's own picture.
vec4 capsule(vec2 q, int i) { float d = box(q, uHalf, 9.0); if (d > 0.8) return vec4(0); float v = q.y / uHalf.y, ax = uHalf.x - abs(q.x), round_ = sqrt(max(0.0, 1.0 - v * v)); vec3 c; float n = noise(q * 0.9 + float(i) * 9.0); if (ax < 7.5) { c = felt(uPose[i].w) * (0.42 + 0.72 * round_ - 0.28 * v) * (0.80 + 0.36 * noise(q * 2.1)); c *= 0.75 + 0.25 * smoothstep(0.0, 3.0, ax); } else if (ax < 12.0) { c = brass(v, n) * (1.0 - 0.5 * smoothstep(1.2, 0.0, min(ax - 7.5, 12.0 - ax))); } else { c = vec3(0.10, 0.12, 0.11); float pap = box(q, uHalf - vec2(13.5, 4.0), 2.0); if (pap < 0.5) { vec3 s = vec3(0.97, 0.92, 0.79) * (0.96 + 0.06 * n) * (0.66 + 0.40 * round_ - 0.10 * v); vec4 t = texture(uPage, (uHome[i].xy + q) / uSize); s = s * (1.0 - t.a) + t.rgb; c = mix(c, s, smoothstep(0.5, -0.5, pap)); } c += vec3(0.85, 1.0, 0.98) * (0.42 * smoothstep(0.12, 0.02, abs(v + 0.66)) + 0.12 * smoothstep(0.08, 0.0, abs(v - 0.78))); c = mix(c, vec3(0.55, 0.72, 0.70), 0.35 * smoothstep(0.84, 1.0, abs(v))); } return vec4(c, smoothstep(0.7, -0.6, d)); }
void main() { vec2 p = vUv * uSize; vec3 c = texture(uRoom, vUv).rgb; if (p.y < uLow) { if (p.y < uTray) { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; } vec4 near = textureLod(uMap, vUv, 0.0); vec2 m = near.w < 0.0 || abs(near.y) > 24.0 ? vec2(-9999.0) : piece(p, int(near.w + 0.5));
    for (int k = 0; k < 8; k++) { vec4 a = uAt[k], o = uPose[k]; vec2 q; if (o.z > 0.5) { if (abs(m.y) > 22.0 || abs(m.x - a.x) > uHalf.x) continue; q = vec2(m.x - a.x, m.y) / uSmall; } else { q = p - a.xy; if (max(abs(q.x), abs(q.y)) > uHalf.x + 12.0) continue; vec2 cs = vec2(cos(o.x), sin(o.x)); vec2 sh = q - vec2(3, 5) * (1.0 + 2.0 * o.y); sh = vec2(dot(sh, cs), dot(sh, vec2(-cs.y, cs.x))) / a.z; c *= 1.0 - 0.45 * smoothstep(4.0, -4.0, box(sh, uHalf, 9.0)); q = vec2(dot(q, cs), dot(q, vec2(-cs.y, cs.x))) / a.z; } vec4 t = capsule(q, k); c = mix(c, t.rgb, t.a); if (uHome[k].z > 0.5) c = mix(c, vec3(1.0, 0.95, 0.7), smoothstep(1.6, 0.8, abs(box(q, uHalf + 1.0, 9.0)))); }
    vec4 f = texture(uFrontTex, vUv); c = c * (1.0 - f.a) + f.rgb; }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1); }`;
// #endregion capsules

// #region run
let clock = 0, stirred = true; function wake() { stirred = true; scene?.wake(); }
const mid = (el) => { let x = el.offsetWidth / 2, y = el.offsetHeight / 2; for (let n = el; n && n !== page; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return [x, y]; }, ease = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t, IN = 0.42, OUT = 0.40, SPEED = 560, EVERY = 0.30;
/** Where a letter is, t seconds after it set off. */
function where(l, t, kit) { const home = mid(l.el), slot = l.place < 0 ? home : mid(rack[l.place]), road = (kit.way.end + PAST) / SPEED, small = kit.small, half = PAST / 2; if (t <= 0) return { at: [...home, 1, 0], pose: [0, 0, 0] }; if (t < IN) { const e = ease(t / IN), to = [kit.way.mouth[0], kit.way.mouth[1] + half]; return { at: [mix(home[0], to[0], e), mix(home[1], to[1], e), mix(1, small, e), 0], pose: [-Math.PI / 2 * e, Math.sin(e * 3.14), 0] }; } t -= IN; if (t < road) return { at: [t * SPEED - half, 0, 0, 0], pose: [0, 0, 1] }; t -= road; const e = Math.min(1, t / OUT), k = ease(e), from = [kit.way.out[0], kit.way.out[1] - half]; return { at: [mix(from[0], slot[0], k), mix(from[1], slot[1], k), mix(small, 1, k), 0], pose: [-Math.PI / 2 * (1 - k), Math.sin(k * 3.14), 0], done: e >= 1 }; }
const scene = pageScene(canvas, page, {
  name: 'post-tubes', status: $('status'),
  setup({ sim, W, H, w }) { const v4 = (a) => ({ size: 4, list: new Float32Array(a) }), low = page.querySelector('.low').offsetTop, way = route(W), cell = [W / 4, 44], half = [W / 8 - 7, 18], tops = [rack[0], rack[4], letters[0].el, letters[4].el].map((el) => mid(el)[1] - 22), s = [Math.round(W * 1.8), Math.round(H * 1.8)], k = { finish: new SharpFinish(sim, W, H, w, 2), look: sim.program(LOOK), map: sim.target(...s, 'rgba16f', 'nearest'), room: sim.target(...s, 'rgba8', 'linear'), front: sim.target(...s, 'rgba8', 'linear'), low, way, cell, half, small: Math.min(0.76, 31 / half[0]), tray: tops[2] - 6 };
    const p = sim.program(MAP), q = sim.program(ROOM); k.pieces = { uPart: v4(way.parts.flatMap((a) => a.line ?? a.arc)), uMore: v4(way.parts.flatMap((a) => [a.arc ? 1 : 0, a.len, a.s, 0])) }; sim.run(p, k.map, { uSize: [W, H], ...k.pieces }); for (const f of [0, 1]) sim.run(q, f ? k.front : k.room, { uMap: k.map, uSize: [W, H], uCell: cell, uLow: low, uEnd: way.end, uFront: f, uRows: tops }); sim.gl.deleteProgram(p.p); sim.gl.deleteProgram(q.p); k.free = () => { k.finish.free(); sim.free(k.map, k.room, k.front); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    clock += dt; const v4 = (a) => ({ size: 4, list: new Float32Array(a) }); let moving = phase === 'fly', all = true; const at = [], pose = [], home = [];
    for (const l of letters) { if (phase === 'fly') l.t = clock - start - l.place * EVERY; const w = where(l, l.t, k); all &&= !!w.done; l.felt = reduced.matches || Math.abs(l.level - l.felt) < 0.02 ? l.level : l.felt + (l.level - l.felt) * (1 - Math.exp(-dt * 12)); if (l.felt !== l.level) moving = true; at.push(...w.at); pose.push(...w.pose, l.felt); home.push(...mid(l.el), l.el.matches(':focus-visible') ? 1 : 0, 0); }
    if (phase === 'fly' && all) land();
    k.finish.run(k.look, { uPage: tex, uRoom: k.room, uFrontTex: k.front, uMap: k.map, ...k.pieces, uSize: [W, H], uHalf: k.half, uAt: v4(at), uPose: v4(pose), uHome: v4(home), uLow: k.low, uSmall: k.small, uTray: k.tray }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || moving;
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); ready();
// #endregion run
window.__post = { get frames() { return scene.frames; }, get phase() { return phase; }, letters };

// ---------------------------------------------------------------- live checks
const controls = (list) => list.map((n) => new TaskController({ priority: LEVELS[n] })), tests = [
  { name: 'Urgent tasks jump the queue', expect: 'pass', why: 'Post six tasks, the least urgent first, and note the order they run in', run: async () => { const posted = [2, 2, 1, 1, 0, 0], ran = await postAll(controls(posted)); return need(ran.join() === '4,5,2,3,0,1', `They ran in the order ${ran.map((i) => i + 1).join(', ')}.`); } },
  { name: 'A waiting task can be made urgent', expect: 'pass', why: 'Post three background tasks and move the last one up with setPriority()', run: async () => { const c = controls([2, 2, 2]), all = postAll(c); c[2].setPriority('user-blocking'); const ran = await all; return need(ran[0] === 2, `They ran in the order ${ran.map((i) => i + 1).join(', ')}.`); } },
  { name: 'A task can be called back', expect: 'pass', why: 'Abort a task before it runs', run: async () => { const c = new TaskController({ priority: 'background' }); let ran = false; const p = scheduler.postTask(() => { ran = true; }, { signal: c.signal }).then(() => 'ran', (e) => e.name); c.abort(); const how = await p; return need(!ran && how === 'AbortError', `It never ran, and its promise failed with ${how}.`); } },
  { name: 'The tube has no gaps', expect: 'pass', why: 'Add up the pieces of the route', run: () => { const w = route(412); let s = -PAST; const ok = w.parts.every((p) => { const good = Math.abs(p.s - s) < 0.01; s += p.len; return good && p.len >= 0; }); return need(ok && Math.abs(s - w.end - PAST) < 0.01, `${w.parts.length} pieces, ${Math.round(w.end)} px of glass.`); } },
];
runTests($('tests'), supported && CAN ? tests : []);
