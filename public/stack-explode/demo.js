// Exploded stacking contexts. The script reads the page's CSS, works out which elements start a stacking
// context and in what order the browser paints them, and lifts each one out into its own drawable layer.
// Drawn in that order with no gap the layers make the page again; pull them apart and every layer still works.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('stack'), status = $('status'), spread = $('spread');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (t) => { status.textContent = t; };

// #region contexts
// Why an element starts a stacking context, from its computed style. Null when it doesn't.
function why(el, cs, parentCs) {
  const pos = cs.position, z = cs.zIndex, flexItem = /flex|grid/.test(parentCs?.display ?? '');
  if (pos === 'fixed' || pos === 'sticky') return `position: ${pos}`;
  if (pos !== 'static' && z !== 'auto') return `position: ${pos}; z-index: ${z}`;
  if (flexItem && z !== 'auto') return `${parentCs.display} item with z-index: ${z}`;
  if (Number(cs.opacity) < 1) return `opacity: ${cs.opacity}`;
  if (cs.transform !== 'none') return 'transform';
  if (cs.filter !== 'none') return 'filter';
  if (cs.backdropFilter && cs.backdropFilter !== 'none') return 'backdrop-filter';
  if (cs.mixBlendMode !== 'normal') return `mix-blend-mode: ${cs.mixBlendMode}`;
  if (cs.isolation === 'isolate') return 'isolation: isolate';
  if (cs.clipPath !== 'none') return 'clip-path';
  if (/opacity|transform|filter/.test(cs.willChange)) return `will-change: ${cs.willChange}`;
  if (/paint|strict|content/.test(cs.contain)) return `contain: ${cs.contain}`;
  if (cs.perspective !== 'none') return 'perspective';
  return null;
}
/** The order the browser paints a context's layers in, flattened: negative z-index, the context itself, then
 *  z-index 0 and positioned elements in tree order, then positive z-index. A positioned element with z-index
 *  auto is a layer of its own, but the contexts inside it belong to the context around it. */
function paintOrder(root) {
  const layers = [];
  function visit(ctx) {
    const neg = [], zero = [], posi = [];
    (function walk(el) {
      for (const k of el.children) {
        const cs = getComputedStyle(k), reason = why(k, cs, getComputedStyle(el)), z = cs.zIndex === 'auto' ? 0 : Number(cs.zIndex);
        if (reason) { (z < 0 ? neg : z > 0 ? posi : zero).push({ el: k, z, reason, real: true }); continue; }
        if (cs.position !== 'static') zero.push({ el: k, z: 0, reason: `position: ${cs.position}, z-index auto`, real: false });
        walk(k);
      }
    })(ctx.el);
    const byZ = (a, b) => a.z - b.z;                     // sort() keeps tree order for equal z
    // A context paints its own background and border before its negative z-index layers and its content after
    // them, so when it has any, its background becomes a layer of its own underneath.
    if (neg.length) layers.push({ el: ctx.el, z: ctx.z, reason: 'the background under the negative z-index', backdrop: true });
    for (const c of neg.sort(byZ)) visit(c);
    layers.push(ctx);
    for (const c of zero) (c.real ? visit(c) : layers.push(c));
    for (const c of posi.sort(byZ)) visit(c);
  }
  visit({ el: root, z: 0, reason: 'the root of the page', real: true });
  return layers;
}
// #endregion contexts

// #region lift
// Each layer's place: its 2D matrix from its own pixels to the root's, made of offsets and the transforms of
// the layer and of every positioned ancestor. Measured before anything moves.
const INHERITED = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-transform', 'white-space', 'cursor'];
function own(el) {
  const cs = getComputedStyle(el);
  if (cs.transform === 'none') return new DOMMatrix();
  const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
  return new DOMMatrix().translate(ox, oy).multiply(new DOMMatrix(cs.transform)).translate(-ox, -oy);
}
function place(el, root) {
  if (el === root) return new DOMMatrix();
  const op = el.offsetParent;
  const base = op && op !== root && root.contains(op) ? place(op, root).translate(op.clientLeft, op.clientTop) : new DOMMatrix();
  return base.translate(el.offsetLeft, el.offsetTop).multiply(own(el));
}
/** The rectangle, in the root's pixels, that the ancestors' overflow clips a layer to. A layer moved out of
 *  its parent leaves that clip behind, so the shader puts it back. Ancestors with a transform are skipped. */
function clipOf(el, root) {
  let r = [-1e5, -1e5, 1e5, 1e5];
  for (let a = el.parentElement; a && (a === root || root.contains(a)); a = a.parentElement) {
    if (getComputedStyle(a).overflow === 'visible') continue;
    const m = place(a, root);
    if (!m.is2D || m.b || m.c) continue;
    const x = m.e + a.clientLeft, y = m.f + a.clientTop;
    r = [Math.max(r[0], x), Math.max(r[1], y), Math.min(r[2], x + a.clientWidth), Math.min(r[3], y + a.clientHeight)];
  }
  return r;
}
/** Move every layer but the root out into the canvas, and leave a hole of the same size where an in-flow one was. */
function lift(root, into) {
  const layers = paintOrder(root);
  const plan = layers.map((L) => {
    const cs = getComputedStyle(L.el), keep = {};
    for (const n of INHERITED) keep[n] = cs.getPropertyValue(n);
    return { ...L, m: place(L.el, root), w: L.el.offsetWidth, h: L.el.offsetHeight, cw: cs.width, ch: cs.height, sizing: cs.boxSizing, clip: clipOf(L.el, root), keep, flow: /static|relative|sticky/.test(cs.position) && cs.display !== 'none', margin: cs.margin, display: cs.display, flex: cs.flex };
  });
  const BOX = ['background-color', 'background-image', 'background-position', 'background-size', 'background-repeat', 'border-radius', 'box-shadow', 'border-style', 'border-width', 'border-color'];
  for (const L of plan) {
    if (L.backdrop) {                                    // a plain box with the context's background takes it over
      const cs = getComputedStyle(L.el), box = document.createElement('div');
      box.className = 'backdrop';
      for (const n of BOX) box.style.setProperty(n, cs.getPropertyValue(n));
      Object.assign(box.style, { position: 'absolute', left: '0', top: '0', boxSizing: 'border-box', width: `${L.w}px`, height: `${L.h}px`, pointerEvents: 'none' });
      Object.assign(L.el.style, { background: 'transparent', boxShadow: 'none', borderColor: 'transparent' });
      into.append(box);
      box.setAttribute('drawable', '');
      L.el = box;
      continue;
    }
    if (L.el === root) continue;
    const k = L.el;
    if (L.flow) {                                        // the hole keeps the rest of the page where it was
      const hole = document.createElement('div');
      hole.className = 'hole';
      Object.assign(hole.style, { width: `${L.w}px`, height: `${L.h}px`, margin: L.margin, display: L.display === 'inline' ? 'inline-block' : 'block', flex: L.flex, boxSizing: 'border-box' });
      k.before(hole);
    }
    for (const [n, v] of Object.entries(L.keep)) k.style.setProperty(n, v);
    // Its own transform goes into the layer's matrix, so the picture is the plain box.
    Object.assign(k.style, { position: 'absolute', left: '0', top: '0', right: 'auto', bottom: 'auto', margin: '0', boxSizing: L.sizing, width: L.cw, height: L.ch, transform: 'none', zIndex: 'auto' });
    (into.moveBefore ? into.moveBefore(k, null) : into.append(k));
    k.setAttribute('drawable', '');
  }
  return plan;
}
// #endregion lift

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
let W = 0, H = 0, AW = 360, AH = 640, basis = null;
const GAP = 72, DIST = 2400;
/** Orbit round the middle of the stack. As the layers come apart the camera drops below the page and turns a
 *  little, so the layers pile up the screen like sheets on a table. The scale fits the whole stack. */
function aim(yaw, pitch, s, n) {
  const mid = [AW / 2, -AH / 2, s * GAP * (n - 1) / 2], way = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], eye = add(mid, way, DIST);
  const ahead = unit(add(mid, eye, -1)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
  const see = new DOMMatrix([right[0], up[0], ahead[0], 0, right[1], up[1], ahead[1], 0, right[2], up[2], ahead[2], 0, -dot(right, eye), -dot(up, eye), -dot(ahead, eye), 1]);
  let fx = 0, fy = 0;
  for (const x of [0, AW]) for (const y of [0, -AH]) for (const z of [0, s * GAP * (n - 1)]) {
    const q = see.transformPoint(new DOMPoint(x, y, z));
    fx = Math.max(fx, Math.abs(q.x / q.z)); fy = Math.max(fy, Math.abs(q.y / q.z));
  }
  const K = Math.min(0.46 * W / fx, 0.45 * H / fy);
  basis = { eye, ahead, px: new DOMMatrix([K, 0, 0, 0, 0, -K, 0, 0, W / 2, H / 2, 0.5, 1, 0, 0, 1, 0]).multiply(see),
    clip: new DOMMatrix([2 * K / W, 0, 0, 0, 0, 2 * K / H, 0, 0, 0, 0, 1, 1, 0, 0, -20, 0]).multiply(see) };
}
/** A layer's pixels to world space: its 2D matrix, then lifted to its depth, with y turned to point up. */
function model(L, i, s) {
  const m = L.m;
  return new DOMMatrix([m.a, -m.b, 0, 0, m.c, -m.d, 0, 0, 0, 0, 1, 0, m.e, -m.f, i * s * GAP, 1]);
}
// #endregion camera

// #region draw
const VERT = `#version 300 es
in vec2 aPos; uniform mat4 uClip; uniform vec2 uSize; uniform mat3 uRoot; out vec2 vUv, vRoot;
void main() { vUv = aPos; vRoot = (uRoot * vec3(aPos * uSize, 1)).xy; gl_Position = uClip * vec4(aPos * uSize, 0, 1); }`;
const FRAG = `#version 300 es
precision highp float; in vec2 vUv, vRoot; out vec4 outColor;
uniform sampler2D uTex; uniform vec2 uSize; uniform vec3 uHue; uniform float uGlass, uAlpha; uniform vec4 uRect, uCut; uniform float uOut;
void main() {
  vec4 t = texture(uTex, uRect.xy + vUv * uRect.zw) * uAlpha;
  // The overflow clip the layer had in its old parent, in the root's pixels. What it hides shows faintly once
  // the layers part.
  vec2 o = step(uCut.xy, vRoot) * step(vRoot, uCut.zw);
  t *= mix(uOut, 1.0, o.x * o.y);
  vec2 d = min(vUv, 1.0 - vUv) * uSize;                 // pixels from the nearest edge
  float edge = 1.0 - smoothstep(1.0, 2.5, min(d.x, d.y));
  vec4 glass = vec4(uHue, 1) * (0.07 + 0.85 * edge) * uGlass;
  outColor = t + glass * (1.0 - t.a);
}`;
let stage = null, P = null, plan = [], labels = null, labelTex = null, visible = false, queued = false, placed = '';
let s = 0, yaw = 0, pitch = 0, target = 0, turn = 0, last = 0, frames = 0, active = 0, steps = 0, reported = false;
const hue = (i, n) => { const h = (i / Math.max(1, n - 1)) * 0.75 + 0.05, f = (k) => { const x = (k + h * 6) % 6; return Math.max(0, Math.min(1, Math.abs(x - 3) - 1)); }; return [f(0), f(4), f(2)]; };
function program(gl) {
  const make = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
  gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
  const at = new Map(), u = (nm) => { if (!at.has(nm)) at.set(nm, gl.getUniformLocation(p, nm)); return at.get(nm); };
  return { p, u };
}
// Each layer's number and element, written into a plain 2D canvas that is uploaded as a texture. The reasons
// go in the list under the canvas, where they can be read.
const LW = 256, LH = 40;
function paintLabels() {
  labels = document.createElement('canvas'); labels.width = LW; labels.height = LH * plan.length;
  const g = labels.getContext('2d'), mono = 'ui-monospace, Menlo, Consolas, monospace';
  g.font = `700 24px ${mono}`; g.textBaseline = 'middle';
  plan.forEach((L, i) => {
    const y = i * LH, [r, gg, b] = hue(i, plan.length).map((v) => Math.round(v * 255)), tag = `${i + 1} ${name(L)}`;
    const w = Math.min(LW, g.measureText(tag).width + 16);
    g.fillStyle = 'rgba(15,15,20,0.85)'; g.beginPath(); g.roundRect(0, y + 2, w, LH - 4, 8); g.fill();
    g.fillStyle = `rgb(${r},${gg},${b})`; g.fillText(tag, 8, y + LH / 2, LW - 16);
  });
  labels.dirty = true;
  const list = $('layers');
  list.replaceChildren(...plan.map((L, i) => {
    const li = document.createElement('li'), b = document.createElement('b');
    b.textContent = name(L); b.style.color = `rgb(${hue(i, plan.length).map((v) => Math.round(80 + v * 150)).join(',')})`;
    li.append(b, `: ${L.note ?? L.reason}`);
    return li;
  }));
}
const name = (L) => L.backdrop ? 'background' : `${L.el.localName}${L.el.classList.length ? `.${L.el.classList[0]}` : ''}`;
function draw(e) {
  if (!stage || stage.lost || !plan.length) return;
  const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  // A layer that has only just been moved in has no picture until the next paint, so it waits for that one.
  let waiting = false;
  for (const L of plan) {
    if (stage.has(L.el) && e.changedElements && !e.changedElements.includes(L.el)) continue;
    try { L.tex = stage.upload(L.el); } catch (err) { if (!/paint record/.test(err.message)) throw err; waiting = true; }
  }
  if (waiting) wake();
  if (!stage.begin([0.06, 0.06, 0.08, 1]) || !canvas.clientWidth) return;
  W = canvas.clientWidth; H = canvas.clientHeight;
  const gl = stage.gl;
  P ??= program(gl);
  if (!labelTex || labels.dirty) {
    labelTex ??= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, labelTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labels);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    labels.dirty = false;
  }
  // The spread follows the slider with a little lag, and the view turns as the layers come apart.
  const k = reduced.matches ? 1 : 1 - Math.exp(-dt * 7);
  s += (target - s) * (dt ? k : 1);
  if (Math.abs(target - s) < 0.001) s = target;
  yaw = turn - 0.16 * ease(Math.min(1, s)); pitch = -0.62 * ease(Math.min(1, s));
  aim(yaw, pitch, s, plan.length);
  gl.useProgram(P.p); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(P.u('uTex'), 0);
  // Back to front along the view, so a nearer layer covers a farther one whatever the angle.
  const order = plan.map((L, i) => ({ L, i, depth: -dot(add([AW / 2, -AH / 2, i * s * GAP], basis.eye, -1), basis.ahead) })).sort((a, b) => a.depth - b.depth);
  const glass = Math.min(1, s * 3);
  for (const { L, i } of order) {
    if (!L.tex) continue;
    const m = basis.clip.multiply(model(L, i, s));
    gl.uniformMatrix4fv(P.u('uClip'), false, m.toFloat32Array()); gl.uniform2f(P.u('uSize'), L.w, L.h);
    gl.uniform3fv(P.u('uHue'), hue(i, plan.length)); gl.uniform1f(P.u('uGlass'), glass); gl.uniform1f(P.u('uAlpha'), 1); gl.uniform4f(P.u('uRect'), 0, 0, 1, 1);
    const r = L.m, c = L.clip ?? [-1e5, -1e5, 1e5, 1e5];
    gl.uniformMatrix3fv(P.u('uRoot'), false, [r.a, r.b, 0, r.c, r.d, 0, r.e, r.f, 1]);
    gl.uniform4f(P.u('uCut'), c[0], c[1], c[2], c[3]); gl.uniform1f(P.u('uOut'), 0.22 * glass);
    gl.bindTexture(gl.TEXTURE_2D, L.tex.tex); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // The labels are flat on the screen, at the top left corner of each layer, drawn last so none is covered.
  if (glass > 0.01) {
    gl.uniform1f(P.u('uGlass'), 0); gl.uniform1f(P.u('uAlpha'), glass); gl.uniform4f(P.u('uCut'), -1e9, -1e9, 1e9, 1e9);
    gl.uniformMatrix3fv(P.u('uRoot'), false, [1, 0, 0, 0, 1, 0, 0, 0, 1]); gl.bindTexture(gl.TEXTURE_2D, labelTex);
    const lw = 128, lh = lw * LH / LW;
    for (const { L, i } of order) {
      const q = basis.px.multiply(model(L, i, s)).transformPoint(new DOMPoint(0, 0, 0, 1)), x = q.x / q.w, y = q.y / q.w - lh - 2;
      gl.uniformMatrix4fv(P.u('uClip'), false, new DOMMatrix([2 / W, 0, 0, 0, 0, -2 / H, 0, 0, 0, 0, 1, 0, 2 * x / W - 1, 1 - 2 * y / H, 0, 1]).toFloat32Array());
      gl.uniform2f(P.u('uSize'), lw, lh); gl.uniform4f(P.u('uRect'), 0, i / plan.length, 1, 1 / plan.length);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  hits(order);
  frames++;
  if (dt && s !== target) { steps++; active += dt; }
  if (!reported && active > 2) { reported = true; window.__gfx?.report?.('stack-explode-perf', `${(steps / active).toFixed(0)} paints a second while the layers move`, { w: canvas.width, h: canvas.height, fps: steps / active }); }
  if (s !== target) wake(); else last = 0;
}
// #endregion draw

// #region hits
// Every layer takes presses at any spread. In WebGL the element given its geometry last wins where hit boxes
// overlap, so the layers are placed back to front along the view, the same order they were drawn in.
function hits(order) {
  const key = `${W} ${H} ${s} ${yaw} ${plan.length}`;
  if (key === placed) return;
  placed = key;
  for (const { L, i } of order) {
    const q = geometryUnit(canvas, L.el, L.w);
    canvas.updateElementGeometry(L.el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(basis.px).multiply(model(L, i, s)) });
    L.el.toggleAttribute('data-hit');
  }
}
// #endregion hits

// #region run
function wake() {
  if (!visible || queued || !stage) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; canvas.requestPaint(); });
}
function describe() {
  const trapped = plan.find((L) => L.el.classList.contains('badge'));
  say(`${plan.length} layers. ${trapped ? `The badge has z-index: 9999 but is layer ${plan.indexOf(trapped) + 1}, under the header, because the card's transform traps it.` : ''}`);
}
const app = canvas.querySelector('.app');
function plain(note) { const d = Object.assign(document.createElement('div'), { className: 'plain-fallback' }); d.append(app); canvas.replaceWith(d); spread.disabled = true; say(note); stage = null; }
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so this is the page, not taken apart.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 outColor; void main() { outColor = vec4(0); }',
    onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); P = labelTex = null; },
    onRestored: () => { placed = ''; describe(); } });
  // The page is laid out first, and only then read and taken apart.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    plan = lift(app, canvas);
    const badge = plan.find((L) => L.el.classList.contains('badge'));
    if (badge) badge.note = `${badge.reason}, trapped in the card's transform`;
    paintLabels(); describe(); placed = ''; canvas.requestPaint();
  }));
  canvas.addEventListener('paint', (e) => { try { draw(e); } catch (err) { plain(`The layers didn't draw (${err.message}).`); window.__gfx?.report?.('stack-explode-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => { placed = ''; canvas.requestPaint(); }).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}).`); }
spread.addEventListener('input', () => { target = spread.valueAsNumber / 100; wake(); });
// A sideways drag on the background turns the stack.
let grab = null;
canvas.addEventListener('pointerdown', (e) => { if (s > 0.05 && !e.target.closest('button, input, a, select, textarea, label')) grab = { x: e.clientX, t: turn, id: e.pointerId }; });
canvas.addEventListener('pointermove', (e) => { if (grab?.id !== e.pointerId) return; turn = Math.max(-1.1, Math.min(1.1, grab.t + (e.clientX - grab.x) / W * 2.4)); placed = ''; canvas.requestPaint(); });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { grab = null; });
// #endregion run

// #region app
// The app itself: a sort menu, saves, a button that adds a trip and a toast that says so. None of them change
// the layout, because the layers were measured once.
const menu = app.querySelector('.sort-menu'), sortBtn = app.querySelector('.sort'), toast = app.querySelector('.toast');
let saved = 0;
canvas.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest?.('.sort')) { menu.classList.toggle('shut'); }
  else if (t.closest?.('.sort-item')) { sortBtn.textContent = `Sort: ${t.textContent}`; menu.classList.add('shut'); }
  else if (t.closest?.('.save')) { const b = t.closest('.save'); b.textContent = b.textContent === 'Save' ? 'Saved' : 'Save'; }
  else if (t.closest?.('.fab')) { saved++; toast.querySelector('.toast-text').textContent = `Added trip ${saved} to your list`; toast.classList.remove('shut'); }
  else if (t.closest?.('.toast-close')) { toast.classList.add('shut'); }
});
// #endregion app
window.__stack = { get plan() { return plan; }, get s() { return s; }, set target(v) { target = v; wake(); }, set turn(v) { turn = v; placed = ''; canvas.requestPaint(); }, get basis() { return basis; }, model, paintOrder, lift };

// ---------------------------------------------------------------- live checks
// A small page with a trapped z-index, a negative z-index and an opacity layer, for the checks below.
const MINI = `<div drawable class="mini" style="position:relative;width:200px;height:150px;background:#dde;overflow:hidden;font:14px system-ui">
  <div style="position:absolute;left:20px;top:10px;width:90px;height:90px;background:#e44;z-index:-1"></div>
  <p style="margin:0;padding:8px">In flow text</p>
  <div style="position:relative;margin:10px;height:60px;background:#4a4;transform:rotate(-6deg)"><span style="position:absolute;right:-10px;top:-6px;width:40px;height:24px;background:#fc0;z-index:9999"></span></div>
  <div style="position:absolute;left:60px;top:40px;width:80px;height:60px;background:#36c;opacity:.8;z-index:3"></div></div>`;
const tests = [
  { name: 'The paint order read from computed style puts a trapped z-index: 9999 under a z-index: 3', expect: 'pass', why: 'Run the same paintOrder() on a small page where the 9999 is inside a transformed box and a z-index: 3 box is its sibling\'s',
    run: async () => {
      const f = await drawn(MINI, 220, 160), order = paintOrder(f.el).map((L) => L.el.style.zIndex || L.reason.split(':')[0]);
      const at = (z) => order.findIndex((o) => o.startsWith(z));
      return need(order.length === 6 && at('-1') < at('the root of the page') && at('9999') < at('3'), `Order: ${order.join(', ')}.`);
    } },
  { name: 'Lifted layers drawn in that order with no gap make the page again', expect: 'pass', why: 'Draw the small page whole, lift its layers out with the same lift(), draw each one through its matrix in order, and compare the pixels',
    run: async () => {
      const f = await drawn(MINI, 220, 160), before = pixels(f).data.slice(), plan2 = lift(f.el, f.cv);
      await tick();
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); for (const L of plan2) { const m = L.m; f.ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f); f.ctx.drawElementImage(L.el, 0, 0, L.w, L.h); } f.ctx.resetTransform(); r(); }, { once: true }); f.cv.requestPaint(); });
      const after = pixels(f).data; let off = 0, n = 0;
      for (let i = 0; i < after.length; i += 4) { if (before[i + 3] < 200) continue; n++; if (Math.abs(after[i] - before[i]) + Math.abs(after[i + 1] - before[i + 1]) + Math.abs(after[i + 2] - before[i + 2]) > 90) off++; }
      return need(n > 1000 && off / n < 0.04, `${plan2.length} layers. ${off} of ${n} pixels differ by more than 90 (${(100 * off / Math.max(1, n)).toFixed(1)}%), mostly at the antialiased edges of the turned box.`);
    } },
  { name: 'A drawn element\'s picture includes its own transform, clipped to its box', expect: 'pass', why: 'Draw a 100 by 60 box with transform: translate(80px, 40px) rotate(20deg) and look at its top left and bottom right pixels',
    run: async () => {
      const f = await drawn('<div drawable style="width:100px;height:60px;background:#f00;transform:translate(80px,40px) rotate(20deg)"></div>', 120, 80);
      const { data, width } = pixels(f), a = (x, y) => data[(y * width + x) * 4 + 3];
      return need(a(5, 5) === 0 && a(95, 55) > 200, `Alpha at 5, 5: ${a(5, 5)}. At 95, 55: ${a(95, 55)}. So each lifted layer has transform: none and its transform goes in the layer's matrix.`);
    } },
];
runTests($('tests'), supported ? tests : []);
