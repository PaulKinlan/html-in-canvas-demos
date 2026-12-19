// Glass numbers on a missing page. The page is an <article> with real links. The three digits of "404" are
// <button> elements. One WebGL 2 shader draws the article flat, then each digit as a slab of glass whose
// shape is the digit's own glyph: the article is bent through it. Drag a digit, or move it with the arrow keys.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('bench'), page = $('page'), status = $('status'), say = $('say');
const digits = [...canvas.querySelectorAll('.digit')];

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex;      // the element being drawn: the article, or a digit
uniform sampler2D uPage;     // the article, for the glass to bend
uniform vec2 uSize;
uniform int uMode;           // 0 the article, 1 a digit's shadow, 2 a digit's glass
uniform mat3 uToCss;         // a point in the quad (0..1) to CSS pixels in the canvas
uniform vec4 uPageRect;      // where the article is drawn, in CSS pixels
uniform float uBend, uLift;
in vec2 vUv;
out vec4 outColor;

// The glass is thickest in the middle of a stroke: the glyph's alpha, blurred.
float thick(vec2 uv) {
  vec2 px = 1.0 / uSize;
  float h = texture(uTex, uv).a * 0.16;
  for (int i = 0; i < 10; i++) {
    float a = float(i) * 0.6283;
    vec2 d = vec2(cos(a), sin(a)) * px;
    h += texture(uTex, uv + d * 5.0).a * 0.05 + texture(uTex, uv + d * 11.0).a * 0.034;
  }
  return h;
}
vec4 pageAt(vec2 css) { return texture(uPage, (css - uPageRect.xy) / uPageRect.zw); }

void main() {
  if (uMode == 0) { outColor = texture(uTex, vUv); return; }
  float h = thick(vUv);
  if (uMode == 1) { float s = smoothstep(0.06, 0.5, h) * 0.28 * uLift; outColor = vec4(0.0, 0.0, 0.0, s); return; }
  float edge = smoothstep(0.06, 0.3, h);
  if (edge < 0.004) discard;
  vec2 px = 1.0 / uSize;
  float hx = thick(vUv + vec2(px.x * 3.0, 0.0)) - thick(vUv - vec2(px.x * 3.0, 0.0));
  float hy = thick(vUv + vec2(0.0, px.y * 3.0)) - thick(vUv - vec2(0.0, px.y * 3.0));
  vec3 n = normalize(vec3(-hx * 4.0, -hy * 4.0, 1.0));
  vec2 css = (uToCss * vec3(vUv, 1.0)).xy;
  vec2 centre = (uToCss * vec3(0.5, 0.5, 1.0)).xy;
  // Refraction: bend by the slope, and magnify a little towards the middle of the digit.
  vec2 bend = n.xy * uBend + (centre - css) * 0.12;
  vec3 col;
  col.r = pageAt(css + bend * 1.06).r;
  col.g = pageAt(css + bend).g;
  col.b = pageAt(css + bend * 0.94).b;
  vec3 L = normalize(vec3(-0.5, -0.7, 0.6));
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 40.0);
  float fresnel = pow(1.0 - n.z, 1.6);
  // A faint frost, a sheen, a bright rim, and light caught along the lower edges.
  col = mix(col, vec3(1.0), 0.06) * vec3(0.97, 0.99, 1.03) + spec * 0.9 + fresnel * 0.4 + max(n.y, 0.0) * 0.18;
  // A dark line where the glass meets the page.
  col *= 1.0 - 0.3 * (1.0 - smoothstep(0.06, 0.16, h));
  outColor = vec4(col * edge, edge);
}`;
// #endregion shader

// #region model
// Each digit has a place, a velocity and a turn. A digit you drop keeps moving and bounces off the edges.
const state = digits.map((el, i) => ({ el, x: 0, y: 0, vx: 0, vy: 0, a: 0, held: null, placed: false, i }));
let unitKey = '', stage = null, pageTex = null, visible = false, queued = 0, last = 0, units = 1, geoKeys = new Map(), W = 0, H = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function home(w, h) {
  const total = digits.reduce((s, d) => s + d.offsetWidth, 0) - 24, top = Math.max(10, h * 0.1);
  let x = (w - total) / 2;
  for (const d of state) { d.x = x; d.y = top + (d.i === 1 ? 14 : 0); d.vx = d.vy = d.a = 0; d.placed = true; x += d.el.offsetWidth - 12; }
}
function step(dt) {
  let moving = false;
  for (const d of state) {
    if (d.held) { d.a += (clampA(d.vx * 0.0006) - d.a) * Math.min(1, dt * 10); moving = true; continue; }
    if (reduced.matches) { d.vx = d.vy = 0; d.a = 0; continue; }
    d.x += d.vx * dt; d.y += d.vy * dt;
    const k = Math.exp(-dt * 2.2); d.vx *= k; d.vy *= k;
    d.a += (0 - d.a) * Math.min(1, dt * 6);
    const w = d.el.offsetWidth, h = d.el.offsetHeight;
    if (d.x < -w * 0.3) { d.x = -w * 0.3; d.vx = Math.abs(d.vx) * 0.6; }
    if (d.x > W - w * 0.7) { d.x = W - w * 0.7; d.vx = -Math.abs(d.vx) * 0.6; }
    if (d.y < -h * 0.3) { d.y = -h * 0.3; d.vy = Math.abs(d.vy) * 0.6; }
    if (d.y > H - h * 0.7) { d.y = H - h * 0.7; d.vy = -Math.abs(d.vy) * 0.6; }
    if (Math.hypot(d.vx, d.vy) > 4 || Math.abs(d.a) > 0.002) moving = true;
  }
  return moving;
}
const clampA = (a) => Math.max(-0.35, Math.min(0.35, a));
// #endregion model

// #region draw
function cssMatrix(d) {
  const w = d.el.offsetWidth, h = d.el.offsetHeight;
  return new DOMMatrix().translate(d.x + w / 2, d.y + h / 2).rotate(d.a * 57.3).translate(-w / 2, -h / 2);
}
function clip(m, w, h) {
  // The unit square, scaled to the element, through m, into clip space. Column-major, for the vertex shader.
  const s = m.multiply(new DOMMatrix().scale(w, h)), cw = W || 1, ch = H || 1;
  return new Float32Array([2 * s.a / cw, -2 * s.b / ch, 0, 0, 2 * s.c / cw, -2 * s.d / ch, 0, 0, 0, 0, 1, 0, 2 * s.e / cw - 1, 1 - 2 * s.f / ch, 0, 1]);
}
function place(el, m) {
  // Move the hit box to where the element is drawn. Only when it changed.
  const key = `${m.a.toFixed(3)},${m.b.toFixed(3)},${m.e.toFixed(1)},${m.f.toFixed(1)},${units}`;
  if (geoKeys.get(el) === key) return;
  geoKeys.set(el, key);
  canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(units, units).multiply(m) });
  el.toggleAttribute('data-hit');
}
function paint(changed) {
  if (!stage || stage.lost) return;
  W = canvas.clientWidth; H = canvas.clientHeight;
  const now = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  if (!state[0].placed) home(W, H);
  const moving = step(dt);
  // geometryUnit() measures by placing the article, which puts it on top for input. Place the digits again after.
  const ukey = `${canvas.width}x${canvas.height}/${canvas.clientWidth}x${canvas.clientHeight}/${page.offsetWidth}`;
  if (ukey !== unitKey) { unitKey = ukey; geoKeys.clear(); }
  units = geometryUnit(canvas, page, page.offsetWidth);
  if (!stage.begin([0, 0, 0, 0])) return;
  if (!changed || changed.includes(page) || !pageTex) pageTex = stage.upload(page);
  for (const d of state) if (!changed || changed.includes(d.el) || !stage.has(d.el)) stage.upload(d.el);
  const pr = { x: 0, y: 0, w: page.offsetWidth, h: page.offsetHeight };
  stage.quad(page, ElementGL.rect(canvas, pr.x, pr.y, pr.w, pr.h), (gl, u) => gl.uniform1i(u('uMode'), 0));
  place(page, new DOMMatrix());
  const toPage = (gl, u) => {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pageTex.tex); gl.uniform1i(u('uPage'), 1);
    gl.uniform4f(u('uPageRect'), pr.x, pr.y, pr.w, pr.h);
  };
  // Shadows first, then the glass, in order, so a digit you pick up goes on top.
  const order = [...state].sort((a, b) => (a.held ? 1 : 0) - (b.held ? 1 : 0) || a.z - b.z);
  for (const d of order) {
    const m = cssMatrix(d), w = d.el.offsetWidth, h = d.el.offsetHeight, lift = d.held ? 1.6 : 1;
    stage.quad(d.el, clip(new DOMMatrix().translate(6 * lift, 12 * lift).multiply(m), w, h), (gl, u) => { gl.uniform1i(u('uMode'), 1); gl.uniform1f(u('uLift'), lift); });
  }
  for (const d of order) {
    const m = cssMatrix(d), w = d.el.offsetWidth, h = d.el.offsetHeight;
    stage.quad(d.el, clip(m, w, h), (gl, u) => {
      gl.uniform1i(u('uMode'), 2); gl.uniform1f(u('uBend'), d.held ? 30 : 24);
      const s = m.multiply(new DOMMatrix().scale(w, h));
      gl.uniformMatrix3fv(u('uToCss'), false, new Float32Array([s.a, s.b, 0, s.c, s.d, 0, s.e, s.f, 1]));
      toPage(gl, u);
    });
    place(d.el, m);
  }
  if (visible && !queued && moving) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); });
}
// #endregion draw

function plain(note) {
  const box = document.createElement('div'); box.className = 'stage plain-fallback';
  box.append(page, ...digits);
  canvas.replaceWith(box);
  status.textContent = note;
}
if (!glSupported) plain('This browser has no HTML-in-canvas API for WebGL. The page and the digits are plain HTML.');
else {
  try {
    stage = new ElementGL(canvas, {
      fragment: FRAGMENT,
      onLost: () => { status.textContent = 'The WebGL context was lost. Waiting for the browser to give it back.'; },
      onRestored: () => { status.textContent = ''; pageTex = null; geoKeys.clear(); },
    });
  } catch (e) { plain(`WebGL 2 didn't start (${e.message}). The page and the digits are plain HTML.`); }
}
if (stage) {
  canvas.addEventListener('paint', (e) => paint(e.changedElements));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) canvas.requestPaint(); }, { rootMargin: '200px' }).observe(canvas);
  new ResizeObserver(() => { geoKeys.clear(); for (const d of state) d.placed = false; canvas.requestPaint(); }).observe(canvas);
}

// #region input
let zTop = 0;
for (const d of state) {
  d.z = 0;
  const el = d.el;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture?.(e.pointerId);
    d.held = { id: e.pointerId, dx: e.clientX - d.x, dy: e.clientY - d.y, t: performance.now(), x: e.clientX, y: e.clientY };
    d.z = ++zTop; d.vx = d.vy = 0;
    canvas.requestPaint?.();
  });
  el.addEventListener('pointermove', (e) => {
    if (!d.held || d.held.id !== e.pointerId) return;
    const now = performance.now(), dt = Math.max(1, now - d.held.t) / 1000;
    d.vx = d.vx * 0.5 + (e.clientX - d.held.x) / dt * 0.5; d.vy = d.vy * 0.5 + (e.clientY - d.held.y) / dt * 0.5;
    d.held.t = now; d.held.x = e.clientX; d.held.y = e.clientY;
    d.x = e.clientX - d.held.dx; d.y = e.clientY - d.held.dy;
    canvas.requestPaint?.();
  });
  const drop = () => { if (!d.held) return; d.held = null; canvas.requestPaint?.(); };
  el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
  // Arrow keys move the focused digit; Shift moves it further. Escape puts all three back.
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 40 : 10, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (move) { e.preventDefault(); d.x += move[0]; d.y += move[1]; d.z = ++zTop; canvas.requestPaint?.(); say.value = `${el.textContent} moved.`; }
    if (e.key === 'Escape') { for (const s of state) s.placed = false; canvas.requestPaint?.(); say.value = 'The digits are back in place.'; }
  });
  el.addEventListener('click', (e) => { if (e.detail === 0) { d.vx = 380 * (Math.random() - 0.5) * 2; d.vy = -300; canvas.requestPaint?.(); } });
}
$('again').addEventListener('click', () => { for (const s of state) s.placed = false; canvas.requestPaint?.(); say.value = 'The digits are back in place.'; });
// #endregion input
window.__glass = { state };

// ---------------------------------------------------------------- live checks, on their own 2D fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
async function boxes() {
  const f = fixtureCanvas(testStage(), '<a id="fa" drawable href="#" style="display:block;width:200px;height:100px;background:#ddd">link</a><button id="fb" drawable style="all:revert;width:80px;height:80px">4</button>', 240, 140);
  f.a = f.cv.querySelector('#fa'); f.b = f.cv.querySelector('#fb');
  await frame(); await frame();
  f.unit = geometryUnit(f.cv, f.a, 200);
  f.at = (x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
  return f;
}
const tests = [
  { name: 'With no drawing at all, the element given its geometry last takes the overlap', expect: 'pass', why: 'Call updateElementGeometry() for the link, then the button over it, then the link again, and hit test the overlap each time',
    run: async () => {
      const f = await boxes(), u = (el, m) => { f.cv.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(f.unit, f.unit).multiply(m) }); el.toggleAttribute('data-x'); };
      u(f.a, new DOMMatrix()); u(f.b, new DOMMatrix().translate(60, 10));
      const first = f.at(100, 50);
      u(f.a, new DOMMatrix());
      const second = f.at(100, 50);
      return need(first === f.b && second === f.a, `Button placed last: ${name(first)}. Link placed again after it: ${name(second)}.`);
    } },
  { name: 'A turned digit has a turned hit box', expect: 'pass', why: 'Place an 80 px button rotated 30 degrees about its middle, and hit test a point inside the turned square and a corner of the flat one',
    run: async () => {
      const f = await boxes();
      const m = new DOMMatrix().translate(100, 60).rotate(30).translate(-40, -40);
      f.cv.updateElementGeometry(f.b, { canvasTransform: new DOMMatrix().scale(f.unit, f.unit).multiply(m) }); f.b.toggleAttribute('data-x');
      const inside = m.transformPoint({ x: 74, y: 40 }), flatCorner = { x: 62, y: 22 };
      const a = f.at(inside.x, inside.y), b = f.at(flatCorner.x, flatCorner.y);
      return need(a === f.b && b !== f.b, `Inside the turned square: ${name(a)}. At the flat corner: ${name(b)}.`);
    } },
];
runTests($('tests'), glSupported ? tests : []);
