// Walk into the DOM. Every element of a small page is a room, and its children hang on the back wall.
// Tap one to walk up to it, and tap it again to go in. Only the room you're standing in is live: its
// children are moved out of their parent into the canvas with moveBefore(), so each one is a direct
// child with its own picture and its own hit box. They go back into their parent when you leave.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('house'), status = $('status'), pathBar = $('path'), outBtn = $('out');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (t) => { status.textContent = t; };

// #region move
// Inherited properties are frozen onto a child before it leaves its parent, so it looks the same on the
// wall as it did inside. Its own rules have to match without the parent too, so the page's CSS uses one
// class per rule and no descendant selectors.
const INHERITED = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-transform', 'white-space', 'list-style-type', 'list-style-position', 'visibility', 'cursor'];
const saved = new Map();                                   // element -> what to put back
const frozen = new Map();                                  // a top-level element -> its style before it was emptied
/** An element's border box in layout pixels from the top left of the page, ignoring drawn transforms. */
function pos(el) {
  let x = 0, y = 0;
  for (let n = el; n; n = n.offsetParent) { x += n.offsetLeft + (n === el ? 0 : n.clientLeft); y += n.offsetTop + (n === el ? 0 : n.clientTop); }
  return { x, y };
}
function place(parent, el, before) {
  if (parent.moveBefore) { try { parent.moveBefore(el, before); return 'moveBefore'; } catch {} }
  parent.insertBefore(el, before); return 'insertBefore';
}
let lastMove = 'moveBefore', forms = 0;
/** Take an element's children out into the canvas. Returns where each one sat inside it. */
function open(el, into = canvas) {
  if (el === into) return [...into.children].map((k) => ({ el: k, x: 0, y: 0, w: k.offsetWidth, h: k.offsetHeight }));
  // A parent keeps its size once it's empty, so its picture still lines up with where its children sat.
  if (!saved.has(el) && !frozen.has(el)) { frozen.set(el, el.getAttribute('style')); Object.assign(el.style, { boxSizing: 'border-box', width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` }); }
  const kids = [...el.children], at = pos(el);
  // Measure everything before anything moves: one child leaving changes where its siblings are.
  const plan = kids.map((k) => {
    const cs = getComputedStyle(k), p = pos(k), keep = {};
    for (const name of INHERITED) keep[name] = cs.getPropertyValue(name);
    // A control that leaves its <form> loses its form owner, and with it submission and its radio group. The
    // form attribute keeps it, so every control under this child that still has an owner gets one.
    const owned = [k, ...k.querySelectorAll('input, button, select, textarea, fieldset, output')].filter((c) => c.form && !c.hasAttribute('form'));
    for (const c of owned) { c.form.id ||= `walk-form-${++forms}`; c.dataset.walkForm = c.form.id; }
    return { el: k, x: p.x - at.x, y: p.y - at.y, w: k.offsetWidth, h: k.offsetHeight, keep, display: cs.display === 'inline' ? 'inline-block' : cs.display, next: k.nextSibling, owned };
  });
  for (const p of plan) {
    const k = p.el;
    saved.set(k, { style: k.getAttribute('style'), next: p.next, parent: el, owned: p.owned });
    for (const c of p.owned) c.setAttribute('form', c.dataset.walkForm);
    for (const [name, v] of Object.entries(p.keep)) k.style.setProperty(name, v);
    Object.assign(k.style, { boxSizing: 'border-box', width: `${p.w}px`, height: `${p.h}px`, margin: '0', display: p.display, flex: 'none', position: 'relative', left: '0', top: '0' });
    lastMove = place(into, k, null);
    k.setAttribute('drawable', '');
    k.inert = false;
  }
  return plan;
}
/** Put them back, last first, each before the node that followed it. */
function close(el) {
  if (el === canvas) return;
  const kids = [...saved.entries()].filter(([, s]) => s.parent === el).map(([k]) => k);
  for (const k of kids.reverse()) {
    const s = saved.get(k);
    k.removeAttribute('drawable');
    k.inert = false;
    lastMove = place(el, k, s.next && s.next.parentNode === el ? s.next : null);
    if (s.style === null) k.removeAttribute('style'); else k.setAttribute('style', s.style);
    for (const c of s.owned) { c.removeAttribute('form'); delete c.dataset.walkForm; }
    saved.delete(k);
  }
  if (frozen.has(el)) { const s = frozen.get(el); if (s === null) el.removeAttribute('style'); else el.setAttribute('style', s); frozen.delete(el); }
}
// #endregion move

// #region room
// The room is a box. x runs across, y up from the floor, z towards you. The back wall is at z = -BACK.
const BACK = 3.2, FRONT = 1.8, PX = 1 / 230;              // PX: world units per CSS pixel
let RW = 3.2, RH = 2.4, EYE = [0, 1.25, 1.35];             // the room is shaped to the canvas
const tagOf = (el) => el === canvas ? '<canvas>' : `<${el.localName}${el.classList.length ? ` class="${el.classList[0]}"` : ''}>`;
const textOf = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).map((n) => `"${n.data.trim()}"`);
/** Where each child hangs: a grid on the back wall, sized to the room. */
function slots(n) {
  const cols = n <= 1 ? 1 : RW < RH * 0.95 ? (n <= 3 ? 1 : 2) : RW > 3.5 && n > 4 ? 3 : 2, rows = Math.ceil(n / cols);
  const cw = (RW - 0.36) / cols, ch = (RH - 0.42) / rows;
  return Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), c = i % cols;
    const x0 = -(inRow * cw) / 2;
    return { c: [x0 + cw * (c + 0.5), RH - 0.2 - ch * (r + 0.5) + 0.06, -BACK + 0.012], maxW: cw - 0.14, maxH: ch - 0.26 };
  });
}
function fit(el, slot) {
  const w = el.offsetWidth || 1, h = el.offsetHeight || 1, s = Math.min(slot.maxW / w, slot.maxH / h, PX * 1.9);
  return { c: slot.c, yaw: 0, w: w * s, h: h * s };
}
function tint(el) {
  if (el === canvas) return [0.95, 0.93, 0.89];            // the canvas is dark behind the room, but its room is plain
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    const m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
    if (m && (m[3] === undefined || Number(m[3]) > 0.5)) return m.slice(0, 3).map((v) => v / 255);
  }
  return [0.95, 0.93, 0.89];
}
let room = null;                                           // { el, kids, homes, tint }
function build(el, plan) {
  const kids = plan.map((p) => p.el), sl = slots(kids.length);
  for (const k of kids) { const m = getComputedStyle(k).backgroundColor.match(/[\d.]+/g); k.solid = !!m && (m[3] === undefined || Number(m[3]) > 0.5); }
  return { el, kids, plan, homes: kids.map((k, i) => fit(k, sl[i])), slots: sl, tint: tint(el), signs: null };
}
// #endregion room

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
let W = 0, H = 0, K = 1;
const overview = () => ({ eye: EYE, at: [0, EYE[1], -BACK], yaw: 0 });
/** How far away a panel of this size fills most of the view. */
const fill = (w, h) => Math.max(0.35, K * w / (0.88 * W), K * h / (0.8 * H));
const facing = (p) => ({ eye: add(p.c, [Math.sin(p.yaw), 0, Math.cos(p.yaw)], fill(p.w, p.h)), at: p.c, yaw: 0 });
let cam = overview(), basis = null;
function aim() {
  const look = [Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)], dist = Math.hypot(...add(cam.at, cam.eye, -1));
  const at = cam.yaw ? add(cam.eye, look, dist) : cam.at, ahead = unit(add(at, cam.eye, -1)), right = unit(cross(ahead, [0, 1, 0]));
  basis = { eye: cam.eye, ahead, right, up: cross(right, ahead) };
  const { eye, up } = basis;
  const see = new DOMMatrix([right[0], up[0], ahead[0], 0, right[1], up[1], ahead[1], 0, right[2], up[2], ahead[2], 0, -dot(right, eye), -dot(up, eye), -dot(ahead, eye), 1]);
  basis.px = new DOMMatrix([K, 0, 0, 0, 0, -K, 0, 0, W / 2, H / 2, 0.5, 1, 0, 0, 1, 0]).multiply(see);         // world -> canvas CSS pixels
  basis.clip = new DOMMatrix([2 * K / W, 0, 0, 0, 0, 2 * K / H, 0, 0, 0, 0, 1, 1, 0, 0, -0.1, 0]).multiply(see).toFloat32Array();   // world -> clip
}
/** The corners of a panel: top left, the whole width, the whole height. */
function corners(p) {
  const u = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)], o = add(add(p.c, u, -p.w / 2), [0, p.h / 2, 0]);
  return { o, U: u.map((v) => v * p.w), V: [0, -p.h, 0] };
}
// #endregion camera

// #region shaders
const VERT = `#version 300 es
in vec2 aPos; uniform mat4 uClip; uniform vec3 uO, uU, uV; uniform float uMirror;
out vec2 vUv; out vec3 vP;
void main() { vUv = aPos; vec3 p = uO + uU * aPos.x + uV * aPos.y; vP = p; p.y *= uMirror; gl_Position = uClip * vec4(p, 1); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int;
in vec2 vUv; in vec3 vP; out vec4 outColor;
// Whole-number hash: a phone GPU rounds fract() of big numbers differently per cell, and the noise gets seams.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// The walls, floor and ceiling. Lit by one panel in the ceiling, darker in the corners.
const WALL = `${HEAD}
uniform int uKind; uniform vec3 uTint, uBox; uniform float uLight;
void main() {
  vec3 p = vP, lamp = vec3(0, uBox.y - 0.02, -uBox.z * 0.45);
  float d = length(lamp - p), lit = 0.42 + 1.25 / (1.0 + d * d * 0.42);
  float corner = 1.0;
  corner *= 1.0 - 0.38 * exp(-(p.x + uBox.x * 0.5) * 5.0); corner *= 1.0 - 0.38 * exp(-(uBox.x * 0.5 - p.x) * 5.0);
  corner *= 1.0 - 0.42 * exp(-p.y * 5.0); corner *= 1.0 - 0.3 * exp(-(uBox.y - p.y) * 5.0); corner *= 1.0 - 0.38 * exp(-(p.z + uBox.z) * 5.0);
  corner /= uKind == 0 ? 0.62 : uKind == 1 ? 0.58 : 0.7;   // the plane a point lies on darkens it by this much everywhere
  vec3 base = mix(vec3(0.92, 0.90, 0.86), uTint, 0.62);
  vec3 col;
  if (uKind == 1) {                                     // boards
    float row = floor(p.z * 4.2), seam = smoothstep(0.0, 0.03, fract(p.z * 4.2)) * smoothstep(1.0, 0.97, fract(p.z * 4.2));
    float off = hash(vec2(row, 3.0)) * 3.0, end = smoothstep(0.0, 0.01, fract(p.x * 0.7 + off)) ;
    float grain = noise(vec2(p.x * 3.0 + off * 9.0, p.z * 60.0)) * 0.5 + noise(vec2(p.x * 22.0, p.z * 160.0)) * 0.25;
    col = mix(vec3(0.36, 0.25, 0.17), vec3(0.55, 0.40, 0.27), hash(vec2(row, floor(p.x * 0.7 + off))) * 0.6 + grain) * (0.55 + 0.45 * seam * end);
    col = mix(col, base * 0.5, 0.18);
  } else if (uKind == 2) {
    float panel = step(abs(p.x - lamp.x), 0.6) * step(abs(p.z - lamp.z), 0.45);
    col = base * 0.78 * (1.0 - 0.25 * smoothstep(0.7, 0.62, max(abs(p.x - lamp.x) - 0.6, abs(p.z - lamp.z) - 0.45) + 0.7)) + panel * vec3(1.25, 1.22, 1.15);
    lit = mix(lit * 0.8, 1.0, panel);
  } else {
    col = base * (0.95 + 0.06 * noise(p.xy * 9.0 + p.z * 7.0) + 0.03 * noise(p.xy * 60.0 + p.z));
    col *= 1.0 - 0.18 * smoothstep(0.24, 0.22, p.y);  // skirting board
  }
  col *= lit * corner * uLight;
  col = col / (1.0 + col * 0.35) * 1.2;                // soft roll-off, so the lamp doesn't burn out the ceiling
  col += (hash(gl_FragCoord.xy) - 0.5) / 200.0;
  outColor = vec4(pow(max(col, 0.0), vec3(0.95)), 1);
}`;
// A panel: an element's picture, its soft shadow on the wall, its frame if it's a door, or its reflection in the floor.
const PANEL = `${HEAD}
uniform sampler2D uTex; uniform int uMode; uniform float uAlpha; uniform vec2 uWorld; uniform vec4 uRect; uniform vec3 uFrame;
float box(vec2 q, vec2 b, float r) { vec2 d = abs(q) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
void main() {
  vec2 q = (vUv - 0.5) * uWorld;
  if (uMode == 1) { float m = 0.08, s = box(q - vec2(0.012, -0.03), uWorld * 0.5 - m, 0.02); outColor = vec4(0, 0, 0, 0.42 * uAlpha * (1.0 - smoothstep(-m * 0.4, m, s))); return; }
  if (uMode == 3) {                                     // a door frame round a panel you can go into
    float m = 0.05, s = box(q, uWorld * 0.5 - m, 0.0), wood = 0.85 + 0.15 * noise(vec2(q.x * 40.0 + q.y * 3.0, q.y * 40.0));
    // s is 0 at the panel's edge and m at the outside of the frame
    float edge = smoothstep(0.0, 0.004, s) * (1.0 - smoothstep(m - 0.004, m, s));
    vec3 c = uFrame * wood * (1.15 - 0.45 * smoothstep(0.0, m, s));
    outColor = vec4(c, 1) * edge * uAlpha; return;
  }
  vec4 t = texture(uTex, uRect.xy + vUv * uRect.zw);
  if (uMode == 2) t *= 0.32 * exp(-vP.y * 2.4);
  outColor = t * uAlpha;
}`;
// #endregion shaders

// #region signs
// Text that isn't an element can't be drawn by itself, so the room's sign and the captions come from a plain 2D
// canvas (never a drawable one) that is uploaded as a texture.
const atlas = document.createElement('canvas');
atlas.width = 1024; atlas.height = 1024;
const SIGN_H = 300, CAP_H = 76;
function paintSigns(r) {
  const g = atlas.getContext('2d'), mono = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  g.clearRect(0, 0, 1024, 1024);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const dark = r.tint.reduce((a, b) => a + b) / 3 < 0.45;
  g.fillStyle = dark ? 'rgba(255,248,235,0.85)' : 'rgba(40,28,18,0.82)';
  let size = 96; g.font = `700 ${size}px ${mono}`;
  const tag = tagOf(r.el);
  while (g.measureText(tag).width > 980 && size > 40) { size -= 6; g.font = `700 ${size}px ${mono}`; }
  g.fillText(tag, 512, 110);
  const words = textOf(r.el);
  g.font = `500 44px ${mono}`;
  g.fillText(r.kids.length ? `${r.kids.length} element${r.kids.length > 1 ? 's' : ''}${words.length ? `, and text ${words.join(' ').slice(0, 30)}` : ''}` : 'nothing inside', 512, 220, 990);
  r.kids.forEach((k, i) => {
    const y = SIGN_H + i * CAP_H, n = k.children.length;
    g.font = `600 40px ${mono}`;
    g.fillStyle = dark ? 'rgba(255,248,235,0.92)' : 'rgba(30,22,14,0.9)';
    g.fillText(`${tagOf(k)}${n ? ` · ${n} inside` : textOf(k).length ? ' · text' : ''}`, 512, y + CAP_H / 2, 1000);
  });
  r.signs = true; signsDirty = true;
}
let signsDirty = false;
// #endregion signs

// #region walk
// What's on screen is worked out from a few numbers that the animations move.
let walk = { look: -1, fly: null, light: 1 };              // fly: { dir, t, plane, from, kids }
let anims = [], timeScale = 1;                             // timeScale slows every animation, for testing
function animate(ms, step) {
  return new Promise((done) => { anims.push({ t0: 0, ms: reduced.matches ? 1 : ms * timeScale, step, done }); wake(); });
}
function camTo(to, ms = 900) {
  const from = { ...cam };
  return animate(ms, (t) => { const e = ease(t); cam = { eye: mix(from.eye, to.eye, e), at: mix(from.at, to.at, e), yaw: mix(from.yaw, to.yaw, e) }; });
}
/** Where an element's children sat inside it, as panels on a plane in front of you that fills the view. */
function plane(el, w, h, plan) {
  const d = fill(w, h), c = [cam.eye[0], cam.eye[1], cam.eye[2] - d], s = w / (el.offsetWidth || 1);
  const shell = { c, yaw: 0, w, h };
  const kids = plan.map((p) => ({ c: [c[0] + (p.x + p.w / 2) * s - w / 2, c[1] - (p.y + p.h / 2) * s + h / 2, c[2] + 0.002], yaw: 0, w: p.w * s, h: p.h * s }));
  return { shell, kids };
}
const trail = [];                                          // rooms above this one: { room, el, index }
let busy = false, queue = Promise.resolve();
const chain = (job) => { queue = queue.then(job).catch((e) => { say(`Something went wrong walking (${e.message}).`); window.__gfx?.report?.('walk-into-dom-error', String(e.message), {}); busy = hidden = false; wake(); }); return queue; };
function settleStatus() {
  const n = room.kids.length, up = trail.length;
  say(`Inside ${tagOf(room.el)}. ${n} live element${n === 1 ? '' : 's'} on the wall.${up ? ` ${up} room${up > 1 ? 's' : ''} above this one ${up > 1 ? 'are' : 'is'} kept, not drawn.` : ''}`);
  pathBar.replaceChildren(...[...trail.map((t) => t.el), room.el].map((el, i, all) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = tagOf(el);
    if (i === all.length - 1) b.setAttribute('aria-current', 'true'); else b.addEventListener('click', () => history.go(i - trail.length));
    return b;
  }));
  outBtn.disabled = !trail.length;
}
function lookAt(i) {
  if (busy) return;
  walk.look = i;
  return camTo(i < 0 ? overview() : facing(room.homes[i]), 700);
}
async function enter(i, push = true) {
  const el = room.kids[i];
  busy = true; hidden = true;
  if (walk.look !== i) { walk.look = i; await camTo(facing(room.homes[i]), 700); }
  const home = room.homes[i];
  trail.push({ room, el: room.el, index: i });
  const plan = open(el);
  room = build(el, plan); paintSigns(room);
  cam = overview();
  const flat = plane(el, home.w, home.h, plan);
  walk = { look: -1, fly: { t: 0, shell: flat.shell, from: flat.kids, el }, light: 0.25 };
  await animate(1300, (t) => { walk.fly.t = t; walk.light = mix(0.25, 1, ease(Math.min(1, t * 1.4))); });
  walk.fly = null; walk.light = 1; busy = hidden = false; wake();   // one more paint, to give the new room its hit boxes
  if (push) history.pushState({ walk: trail.map((s) => s.index) }, '');
  settleStatus();
}
async function leave() {
  if (!trail.length) return;
  busy = true; hidden = true;
  if (walk.look >= 0) { walk.look = -1; await camTo(overview(), 600); }
  const { room: above, index } = trail[trail.length - 1], el = room.el, plan = room.plan;
  const upHome = fit(el, slots(above.kids.length)[index]);
  const flat = plane(el, upHome.w, upHome.h, plan);
  walk = { look: -1, fly: { t: 1, shell: flat.shell, from: flat.kids, el }, light: 1 };
  await animate(1000, (t) => { walk.fly.t = 1 - t; walk.light = mix(1, 0.25, ease(t)); });
  close(el);
  trail.pop();
  room = build(above.el, above.plan); paintSigns(room);
  walk = { look: index, fly: null, light: 1 };
  cam = facing(room.homes[index]);
  await camTo(overview(), 800);
  walk.look = -1; busy = hidden = false; wake();
  settleStatus();
}
// #endregion walk

// #region draw
let stage = null, P = null, atlasTex = null, visible = false, queued = false, last = 0, hidden = false, placedKey = '';
let frames = 0, active = 0, steps = 0, reported = false, slowest = 0;
function program(gl, fs) {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const at = new Map(), u = (n) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n); };
  return { p, u };
}
function quad(gl, pr, c, set) {
  gl.uniform3fv(pr.u('uO'), c.o); gl.uniform3fv(pr.u('uU'), c.U); gl.uniform3fv(pr.u('uV'), c.V);
  set?.(pr.u); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
/** Where each live panel is this frame. */
function panels() {
  const f = walk.fly;
  return room.kids.map((el, i) => {
    const home = room.homes[i];
    if (!f) return { el, p: home, onWall: 1 };
    const n = room.kids.length, t = Math.max(0, Math.min(1, (f.t * (1 + 0.35 * (n - 1) / Math.max(1, n)) - 0.35 * i / Math.max(1, n)))), e = ease(t);
    const from = f.from[i], c = mix(from.c, home.c, e);
    c[1] += Math.sin(Math.PI * e) * 0.18; c[2] += Math.sin(Math.PI * e) * 0.25;
    return { el, p: { c, yaw: Math.sin(Math.PI * e) * (i % 2 ? -0.55 : 0.55), w: mix(from.w, home.w, e), h: mix(from.h, home.h, e) }, onWall: e };
  });
}
function draw(e) {
  if (!stage || stage.lost || !room) return;
  const now = performance.now(), dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
  last = now;
  const live = room.kids.concat(walk.fly ? [walk.fly.el] : []);
  for (const el of live) if (!stage.has(el) || !e.changedElements || e.changedElements.includes(el) || el.dirty) { el.tex = stage.upload(el); el.dirty = false; }
  if (!stage.begin([0.05, 0.04, 0.035, 1]) || !canvas.clientWidth) return;
  const gl = stage.gl;
  if (!P) P = { wall: program(gl, WALL), panel: program(gl, PANEL) };
  if (!atlasTex || signsDirty) {
    atlasTex ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    signsDirty = false;
  }
  for (const a of anims) { a.t0 ||= now; const t = Math.min(1, (now - a.t0) / a.ms); a.step(t); if (t >= 1) { a.finished = true; } }
  const finished = anims.filter((a) => a.finished); anims = anims.filter((a) => !a.finished);
  aim();

  // Walls first. Seen from inside a box they never overlap, so no depth buffer is needed.
  const w = P.wall; gl.useProgram(w.p);
  gl.uniformMatrix4fv(w.u('uClip'), false, basis.clip); gl.uniform1f(w.u('uMirror'), 1);
  gl.uniform3fv(w.u('uTint'), room.tint); gl.uniform3f(w.u('uBox'), RW, RH, BACK); gl.uniform1f(w.u('uLight'), walk.light);
  const x0 = -RW / 2, x1 = RW / 2, z0 = -BACK, z1 = FRONT;
  for (const [kind, o, U, V] of [[0, [x0, RH, z0], [RW, 0, 0], [0, -RH, 0]], [0, [x0, RH, z1], [0, 0, z0 - z1], [0, -RH, 0]], [0, [x1, RH, z0], [0, 0, z1 - z0], [0, -RH, 0]], [2, [x0, RH, z1], [RW, 0, 0], [0, 0, z0 - z1]], [1, [x0, 0, z0], [RW, 0, 0], [0, 0, z1 - z0]]]) {
    quad(gl, w, { o, U, V }, (u) => gl.uniform1i(u('uKind'), kind));
  }
  const pn = P.panel; gl.useProgram(pn.p);
  gl.uniformMatrix4fv(pn.u('uClip'), false, basis.clip); gl.uniform1i(pn.u('uTex'), 0); gl.activeTexture(gl.TEXTURE0);
  const set = (mode, alpha, p, rect = [0, 0, 1, 1], mirror = 1) => (u) => { gl.uniform1i(u('uMode'), mode); gl.uniform1f(u('uAlpha'), alpha); gl.uniform2f(u('uWorld'), p.w, p.h); gl.uniform4fv(u('uRect'), rect); gl.uniform1f(u('uMirror'), mirror); gl.uniform3f(u('uFrame'), 0.42, 0.28, 0.17); };
  // The room's name, painted on the floor.
  gl.bindTexture(gl.TEXTURE_2D, atlasTex);
  const sw = Math.min(2.7, RW - 0.3), sd = sw * SIGN_H / 1024;
  quad(gl, pn, { o: [-sw / 2, 0.004, -BACK + 0.1], U: [sw, 0, 0], V: [0, 0, sd] }, set(0, walk.light * 0.9, { w: sw, h: sd }, [0, 0, 1, SIGN_H / 1024]));
  const list = panels();
  // Reflections in the floor: the same panels mirrored below it, fading with depth.
  for (const { el, p } of list) if (el.tex) { gl.bindTexture(gl.TEXTURE_2D, el.tex.tex); quad(gl, pn, corners(p), set(2, walk.light, p, undefined, -1)); }
  // Shadows, door frames and captions for the panels on the wall.
  list.forEach(({ el, p, onWall }, i) => {
    const big = { ...p, w: p.w + 0.16, h: p.h + 0.16 };
    if (onWall > 0.01 && el.solid) quad(gl, pn, corners(big), set(1, onWall * 0.9 * walk.light, big));
    if (el.children.length && onWall > 0.01) { const fr = { ...p, c: add(p.c, [0, 0, 0.001]), w: p.w + 0.1, h: p.h + 0.1 }; quad(gl, pn, corners(fr), set(3, onWall, fr)); }
    if (onWall > 0.01) {
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      const cw = Math.min(room.slots[i].maxW + 0.1, 1.5), cap = { c: add(room.homes[i].c, [0, -room.homes[i].h / 2 - 0.1, 0.001]), yaw: 0, w: cw, h: cw * CAP_H / 1024 };
      quad(gl, pn, corners(cap), set(0, onWall * walk.light, cap, [0, (SIGN_H + i * CAP_H) / 1024, 1, CAP_H / 1024]));
    }
  });
  // The parent's own box, emptied, under its children while they leave it or come back.
  const f = walk.fly;
  if (f && f.el.tex) { gl.bindTexture(gl.TEXTURE_2D, f.el.tex.tex); quad(gl, pn, corners(f.shell), set(0, 1 - ease(Math.min(1, f.t * 1.6)), f.shell)); }
  // Panels, the farthest first.
  const depth = (p) => -dot(add(p.c, basis.eye, -1), basis.ahead);
  for (const { el, p } of [...list].sort((a, b) => depth(a.p) - depth(b.p))) if (el.tex) { gl.bindTexture(gl.TEXTURE_2D, el.tex.tex); quad(gl, pn, corners({ ...p, c: add(p.c, [0, 0, 0.002]) }), set(0, 1, p)); }

  hitBoxes();
  for (const a of finished) setTimeout(a.done);          // the next step moves elements, so not inside the paint event
  frames++;
  if (dt) { steps++; active += dt; slowest = Math.max(slowest, dt); }
  if (!reported && active > 2.5) { reported = true; const fps = steps / active; window.__gfx?.report?.('walk-into-dom-perf', `${fps.toFixed(0)} paints a second while walking`, { w: canvas.width, h: canvas.height, fps, slowest: slowest * 1000 }); }
  if (anims.length) wake(); else last = 0;
}
// #endregion draw

// #region hits
// Each live panel gets the same perspective matrix the shader drew it with, so a tap lands on what it's over.
// While anything flies, and for every element not in this room, the hit box is moved far away.
const away = new DOMMatrix().translate(-1e5, -1e5);
function hitBoxes() {
  const moving = anims.length > 0 || hidden, key = `${moving} ${W} ${H} ${cam.eye} ${cam.at} ${cam.yaw} ${room.el.localName} ${room.kids.length}`;
  if (key === placedKey) return;
  placedKey = key;
  for (const el of canvas.children) {
    const i = room.kids.indexOf(el);
    let m = away;
    if (i >= 0 && !moving) {
      const p = room.homes[i], { o, U, V } = corners({ ...p, c: add(p.c, [0, 0, 0.002]) }), w = el.offsetWidth || 1, h = el.offsetHeight || 1;
      const model = new DOMMatrix([U[0] / w, U[1] / w, U[2] / w, 0, V[0] / h, V[1] / h, V[2] / h, 0, 0, 0, 1, 0, o[0], o[1], o[2], 1]);
      const full = basis.px.multiply(model), q = geometryUnit(canvas, el, w);
      m = new DOMMatrix().scale(q, q).multiply(full);
    }
    el.inert = i < 0;
    canvas.updateElementGeometry(el, { canvasTransform: m });
    el.toggleAttribute('data-hit');                       // clears the remembered hit-test answer for this point
  }
}
// #endregion hits

// #region run
function wake() {
  if (!visible || queued || !stage) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; canvas.requestPaint(); });
}
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h || (w === W && h === H)) return;
  W = w; H = h;
  RW = Math.max(2.6, Math.min(4.4, 2.5 * W / H + 0.6));
  RH = Math.max(2.4, Math.min(3.6, RW * H / W * 0.85));
  EYE = [0, RH * 0.5, 1.35];
  K = Math.min(0.94 * W * (EYE[2] + BACK) / RW, 0.9 * H * (EYE[2] + BACK) / (RH + 0.3));
  if (room) { const s = slots(room.kids.length); room.slots = s; room.homes = room.kids.map((k, i) => fit(k, s[i])); if (!busy) cam = walk.look >= 0 ? facing(room.homes[walk.look]) : overview(); placedKey = ''; }
}
function plain(note) {
  const d = Object.assign(document.createElement('div'), { className: 'plain-fallback' });
  if (room) close(room.el);
  for (const t of [...trail].reverse()) close(t.el);
  d.append(...canvas.children); canvas.replaceWith(d); pathBar.hidden = outBtn.hidden = true; say(note); stage = null;
}
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so this is the page as plain HTML.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 outColor; void main() { outColor = vec4(0); }',
    onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); P = atlasTex = null; signsDirty = true; },
    onRestored: () => { for (const el of canvas.children) el.dirty = true; settleStatus(); } });
  resize();
  room = build(canvas, open(canvas)); paintSigns(room); settleStatus();
  // After a reload the history still remembers the rooms you were in, so walk straight back to them. Otherwise
  // the back button would walk in instead of out.
  const was = history.state?.walk;
  if (Array.isArray(was) && was.length) chain(async () => { timeScale = 0.001; try { for (const i of was) await enter(i, false); } finally { timeScale = 1; } });
  else history.replaceState({ ...(history.state ?? {}), walk: [] }, '');
  canvas.addEventListener('paint', (e) => { try { resize(); draw(e); } catch (err) { plain(`The room didn't draw (${err.message}). This is the plain page.`); window.__gfx?.report?.('walk-into-dom-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}). This is the plain page.`); }
// #endregion run

// #region input
// A tap on a panel walks up to it, and the controls in it don't react until you're facing it. Then they just
// work, and a tap on the panel itself goes in. A tap on the wall steps back. Links say where they'd go.
let down = null, swallow = false;
const control = (t) => t.closest?.('input, button, a, label, select, textarea, [contenteditable]');
const panelOf = (t) => room ? room.kids.findIndex((k) => k === t || k.contains(t)) : -1;
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, target: e.target };
  const i = panelOf(e.target);
  swallow = busy || (i >= 0 && walk.look !== i);
  if (swallow) e.preventDefault();                       // no focus, no mouse events
}, true);
canvas.addEventListener('click', (e) => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true);
canvas.addEventListener('pointerup', (e) => {
  if (!down || down.id !== e.pointerId) return;
  const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && performance.now() - down.t < 600, target = down.target;
  down = null;
  if (!tap || busy || !room) return;
  const i = panelOf(target);
  if (control(target) && walk.look === i) return;
  if (i < 0) { if (walk.look >= 0) chain(() => lookAt(-1)); return; }
  if (walk.look !== i) { chain(() => lookAt(i)); return; }
  if (room.kids[i].children.length) chain(() => enter(i));
  else say(`There's nothing inside ${tagOf(room.kids[i])} but text, so there's no room behind it.`);
});
canvas.addEventListener('click', (e) => { const a = e.target.closest?.('a'); if (a) { e.preventDefault(); say(`That link goes to ${a.getAttribute('href')}. It's live, but this page has nowhere to send it.`); } });
addEventListener('submit', (e) => { if (!e.target.classList?.contains('order')) return;   // the form may be a child of the canvas by now, not of the page
  e.preventDefault(); const f = e.target, d = new FormData(f); for (const b of f.elements) if (b.classList.contains('send')) b.textContent = 'Ordered'; say(`Ordered a ${d.get('loaf')} loaf${d.get('sliced') ? ', sliced,' : ''} for ${d.get('name') || 'nobody in particular'}.`); });
let kept = 0;
canvas.addEventListener('click', (e) => { if (e.target.closest?.('.keep')) { kept++; e.target.closest('.keep').textContent = `Kept: ${kept} loaf${kept > 1 ? 's' : ''}`; } });
for (const t of ['input', 'change', 'focusin', 'focusout']) canvas.addEventListener(t, wake);
outBtn.addEventListener('click', () => { if (trail.length && !busy) history.back(); });
// The back button steps out, and forward goes back in, one room at a time.
addEventListener('popstate', (e) => {
  const want = e.state?.walk;
  if (!Array.isArray(want) || !stage) return;
  chain(async () => {
    while (trail.length > want.length || trail.some((s, i) => s.index !== want[i])) await leave();
    while (trail.length < want.length) await enter(want[trail.length], false);
  });
});
// #endregion input
window.__walk = { set timeScale(v) { timeScale = v; }, get room() { return room; }, get busy() { return busy; }, get cam() { return cam; }, get trail() { return trail; }, get frames() { return frames; }, get move() { return lastMove; }, lookAt: (i) => chain(() => lookAt(i)), enter: (i) => chain(() => enter(i)), leave: () => chain(() => leave()), get basis() { return basis; }, corners, panels };

// ---------------------------------------------------------------- live checks
const DOC = `<div drawable class="f-doc" style="margin:0;width:220px;padding:10px;background:#fbe9c8;font:16px/1.3 system-ui;color:#3b2412">
  <h3 style="margin:0 0 8px;font:700 20px system-ui;color:#7a2e12">Rye</h3>
  <label style="display:block">Name <input style="width:120px" value="Ada"></label>
  <button type="button" style="all:revert;margin-top:8px">Keep</button></div>`;
const tests = [
  { name: 'A child moved out of a drawn element into the canvas keeps its state and can be drawn', expect: 'pass', why: 'Type into an input inside a drawable element, move its label into the canvas with moveBefore(), add drawable to it and draw it on its own',
    run: async () => {
      const f = await drawn(DOC, 320, 200), label = f.el.querySelector('label'), input = label.querySelector('input');
      input.value = 'Grace';
      if (!f.cv.moveBefore) return need(false, 'This browser has no moveBefore(), so a move would be a remove and an insert.');
      f.cv.moveBefore(label, null); label.setAttribute('drawable', '');
      await f.redraw(); await tick();
      const ok = f.cv.contains(label) && label.querySelector('input') === input && input.value === 'Grace';
      let drew = true; try { await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(label, 0, 0, label.offsetWidth, label.offsetHeight); r(); }, { once: true }); f.cv.requestPaint(); }); } catch { drew = false; }
      const { data } = pixels(f); let ink = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 100) ink++;
      return need(ok && drew && ink > 200, `Same input after the move: ${ok}, value "${input.value}". ${ink} pixels drawn from the label alone.`);
    } },
  { name: 'An emptied parent with its children drawn where they sat looks like the whole parent', expect: 'pass', why: 'Draw a drawable element whole, then move its children out, draw the empty parent and each child at its layout offset, and compare the two pictures',
    run: async () => {
      const f = await drawn(DOC, 260, 180);
      const before = pixels(f).data.slice();
      const plan = open(f.el, f.cv);                     // the same function the room uses
      await tick();
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(f.el, 0, 0, f.el.offsetWidth, f.el.offsetHeight); for (const p of plan) f.ctx.drawElementImage(p.el, p.x, p.y, p.w, p.h); r(); }, { once: true }); f.cv.requestPaint(); });
      close(f.el);
      const after = pixels(f).data; let off = 0, n = 0;
      for (let i = 0; i < after.length; i += 4) { const d = Math.abs(after[i] - before[i]) + Math.abs(after[i + 1] - before[i + 1]) + Math.abs(after[i + 2] - before[i + 2]); if (before[i + 3] > 0) { n++; if (d > 60) off++; } }
      return need(n > 1000 && off / n < 0.03, `${off} of ${n} pixels differ by more than 60 (${(100 * off / Math.max(1, n)).toFixed(1)}%).`);
    } },
  { name: 'A panel hung on the back wall in perspective takes a press where it is drawn', expect: 'pass', why: 'Give a button the room\'s camera matrix for a panel on the back wall and ask elementFromPoint() at its middle and beside it',
    run: async () => {
      const f = await drawn('<button drawable type="button" style="all:revert;margin:0;width:120px;height:60px">Press</button>', 320, 240), b = f.el;
      const was = { W, H, K, cam, basis }; W = 320; H = 240; K = 300; cam = overview(); aim();
      const p = { c: [0.4, 1.2, -BACK + 0.01], yaw: 0, w: 1.2, h: 0.6 }, { o, U, V } = corners(p);
      const full = basis.px.multiply(new DOMMatrix([U[0] / 120, U[1] / 120, U[2] / 120, 0, V[0] / 60, V[1] / 60, V[2] / 60, 0, 0, 0, 1, 0, o[0], o[1], o[2], 1]));
      ({ W, H, K, cam, basis } = was);
      const q = geometryUnit(f.cv, b, 120); f.cv.updateElementGeometry(b, { canvasTransform: new DOMMatrix().scale(q, q).multiply(full) }); b.toggleAttribute('data-x'); await tick();
      const mid = full.transformPoint(new DOMPoint(60, 30)), r = f.cv.getBoundingClientRect(), x = mid.x / mid.w, y = mid.y / mid.w;
      const on = document.elementFromPoint(r.left + x, r.top + y), off = document.elementFromPoint(r.left + x - 70, r.top + y);
      return need(on === b && off !== b, `Middle drawn at ${x.toFixed(0)}, ${y.toFixed(0)}: ${on?.localName ?? 'nothing'}. 70 px left: ${off?.localName ?? 'nothing'}.`);
    } },
  { name: 'An inert canvas child that isn\'t drawn takes no press at its layout box', expect: 'pass', why: 'Leave a drawable button undrawn and inert in a canvas, and ask elementFromPoint() at the place its layout box would be',
    run: async () => {
      const f = await drawn('<button drawable type="button" style="all:revert;margin:0;width:120px;height:60px">Press</button>', 200, 100, () => {}), b = f.el;
      b.inert = true; f.cv.updateElementGeometry(b, { canvasTransform: away }); b.toggleAttribute('data-x'); await tick();
      const r = f.cv.getBoundingClientRect(), at = document.elementFromPoint(r.left + 30, r.top + 20);
      return need(at !== b, `elementFromPoint() at the layout box: ${at?.localName ?? 'nothing'}${at === f.cv ? ' (the canvas)' : ''}.`);
    } },
  { name: 'A submit button moved out of its form keeps its form only through the form attribute', expect: 'pass', why: 'Move a submit button from a form into the canvas, read button.form, then set its form attribute to the form\'s id and read it again',
    run: async () => {
      const f = await drawn('<form drawable id="walk-check-form" style="margin:0;padding:8px;background:#eee"><button style="all:revert">Go</button></form>', 200, 80), b = f.el.querySelector('button');
      const inside = b.form === f.el;
      (f.cv.moveBefore ? f.cv.moveBefore(b, null) : f.cv.append(b));
      const out = b.form; b.setAttribute('form', 'walk-check-form'); const back = b.form === f.el;
      return need(inside && out === null && back, `Inside the form: ${inside}. Moved out: ${out === null ? 'no form' : out?.localName}. With form="walk-check-form": ${back}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
