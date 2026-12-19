// A grid of cards on the inside of a barrel. Each card is a <button> uploaded as a WebGL texture and drawn as a
// flat quad, tangent to a cylinder, with its own 4 by 4 perspective matrix. The same matrix, taken from clip
// space to canvas pixels, goes to updateElementGeometry(), so each card takes taps where it's drawn.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('bench'), say = $('say'), status = $('status');
const COLS = 12, ROWS = 3, CW = 150, CH = 112, GAP = 14;
const TITLES = ['Low Tide', 'North Light', 'Salt Road', 'Glass House', 'Slow Water', 'Field Day', 'Iron Bridge', 'Cold Snap', 'Long Shadow', 'Night Bus',
  'Blue Hour', 'Harbour', 'Dry Stone', 'Fog Bank', 'Paper Moon', 'Kite Hill', 'Green Room', 'Wet Paint', 'First Frost', 'High Street',
  'Sea Wall', 'Old Pier', 'Late Train', 'Copper Roof', 'Back Lane', 'Lighthouse', 'Rain Check', 'Open Field', 'Still Life', 'Last Ferry',
  'Red Kite', 'Hay Bale', 'Tin Shed', 'Moor Edge', 'Wild Garlic', 'Home Time'];

// #region cards
const cards = TITLES.map((t, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'card'; b.setAttribute('drawable', '');
  b.style.setProperty('--h', String((i * 47) % 360)); b.style.setProperty('--s', String(20 + (i * 13) % 60));
  b.innerHTML = `<span class="art"></span><b>${t}</b><small>No. ${String(i + 1).padStart(2, '0')}</small>`;
  b.setAttribute('aria-label', `${t}, number ${i + 1}`); b.tabIndex = i === 0 ? 0 : -1;
  canvas.append(b);
  return { b, i, col: i % COLS, row: Math.floor(i / COLS), push: 0 };
});
// #endregion cards

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform float uShade, uLit;
in vec2 vUv; out vec4 outColor;
void main() {
  vec2 p = vUv * uSize, q = abs(p - uSize * 0.5) - (uSize * 0.5 - 12.0);
  float d = length(max(q, 0.0)) - 12.0, a = clamp(0.5 - d, 0.0, 1.0);          // rounded corners
  vec4 c = texture(uTex, vUv);
  float v = 1.0 - 0.25 * pow(length(vUv - 0.5) * 1.3, 2.0);                     // a soft vignette
  outColor = vec4(c.rgb * uShade * v + uLit * 0.12, 1.0) * a * c.a;
}`;
// #endregion shader

// #region barrel
// The barrel's radius fits the columns round it. yaw turns the camera, which sits on the barrel's axis.
const R = COLS * (CW + GAP) / (Math.PI * 2);
let yaw = 0, vel = 0, target = null, selected = null, W = 0, H = 0, f = 300, units = 1, geoKeys = new Map();
const deg = (r) => r * 180 / Math.PI;
const colAngle = (c) => (c / COLS) * Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Clip space from camera space: x and y by the focal length, w = -z. The depth row keeps a constant so the
// whole matrix stays invertible, which updateElementGeometry() needs.
function projection() {
  return new DOMMatrix([2 * f / W, 0, 0, 0, 0, 2 * f / H, 0, 0, 0, 0, -0.5, -1, 0, 0, 1, 0]);
}
// The unit square (y down) to clip space, for one card.
function cardMatrix(c) {
  const a = colAngle(c.col) - yaw, y = (1 - c.row) * (CH + GAP);
  return projection()
    .rotate(0, -deg(a), 0)                                  // round the barrel
    .translate(0, y, -R + c.push * 70)                      // out to the wall (a chosen card comes forward)
    .translate(-CW / 2, CH / 2).scale(CW, -CH, 1);          // the unit square on the card's face
}
// Clip space to canvas CSS pixels, for the hit box.
const toCanvas = () => new DOMMatrix([W / 2, 0, 0, 0, 0, -H / 2, 0, 0, 0, 0, 1, 0, W / 2, H / 2, 0, 1]);
// #endregion barrel

// #region paint
let gl = null, visible = false, queued = 0, last = 0;
function place(c, m) {
  const key = m ? Array.from(m.toFloat32Array(), (v) => v.toFixed(4)).join() + units : 'parked';
  if (geoKeys.get(c.b) === key) return;
  geoKeys.set(c.b, key);
  const t = m ? new DOMMatrix().scale(units, units).multiply(toCanvas()).multiply(m).multiply(new DOMMatrix().scale(1 / c.b.offsetWidth, 1 / c.b.offsetHeight)) : new DOMMatrix().translate(W / 2, H / 2).scale(0.001);
  canvas.updateElementGeometry(c.b, { canvasTransform: t });
  c.b.toggleAttribute('data-hit');
}
function paint(changed) {
  if (!gl || gl.lost) return;
  W = canvas.clientWidth; H = canvas.clientHeight; f = Math.min(W, 560) * 0.72;
  const now = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  // Turn: a flick coasts, then the nearest column (or the chosen card) settles in the middle.
  let moving = false;
  if (!drag) {
    if (Math.abs(vel) > 0.05) { yaw += vel * dt; vel *= Math.exp(-dt * 3); moving = true; }
    else { vel = 0; const goal = target ?? Math.round(yaw / (Math.PI * 2 / COLS)) * (Math.PI * 2 / COLS); const d = wrap(goal - yaw); yaw += d * (1 - Math.exp(-dt * 9)); if (Math.abs(d) > 0.0005) moving = true; else if (target !== null) target = null; }
  }
  for (const c of cards) { const g = c === selected ? 1 : 0; c.push += (g - c.push) * (1 - Math.exp(-dt * 10)); if (Math.abs(g - c.push) > 0.002) moving = true; }
  units = geometryUnit(canvas, cards[0].b, cards[0].b.offsetWidth);
  if (!gl.begin([0.06, 0.06, 0.08, 1])) return;
  // Back of the view first: the cards furthest round to the sides, then towards the middle.
  const order = cards.map((c) => ({ c, a: wrap(colAngle(c.col) - yaw) })).sort((p, q) => Math.abs(q.a) - Math.abs(p.a) || p.c.push - q.c.push);
  for (const { c, a } of order) {
    if (Math.abs(a) > 1.25) { place(c, null); continue; }   // behind you or too far round: parked
    if (!changed || changed.includes(c.b) || !gl.has(c.b)) gl.upload(c.b);
    const m = cardMatrix(c), shade = 0.45 + 0.55 * Math.cos(a) ** 2;
    gl.quad(c.b, m.toFloat32Array(), (g, u) => { g.uniform1f(u('uShade'), shade); g.uniform1f(u('uLit'), c.push); });
    place(c, m);
  }
  if (visible && !queued && (moving || drag)) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); });
}
// #endregion paint

// #region input
// Drag or flick anywhere to turn. A tap on a card chooses it; a drag that starts on a card doesn't.
let drag = null, dragged = false;
canvas.addEventListener('pointerdown', (e) => {
  drag = { id: e.pointerId, x: e.clientX, t: performance.now(), moved: 0 }; dragged = false; vel = 0; target = null;
  canvas.setPointerCapture?.(e.pointerId);
  canvas.requestPaint();
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
  drag.moved += Math.abs(dx); if (drag.moved > 8) dragged = true;
  yaw -= dx / f; vel = vel * 0.4 + (-dx / f / dt) * 0.6;
  drag.x = e.clientX; drag.t = now; canvas.requestPaint();
});
const end = (e) => {
  if (drag?.id !== e.pointerId) return;
  const was = drag; drag = null;
  if (!dragged) {
    // A tap: the canvas has the pointer captured, so find the card under it the way the browser would.
    canvas.releasePointerCapture?.(e.pointerId);
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.card');
    if (hit) hit.click();
  }
  if (performance.now() - was.t > 80) vel = 0;
  canvas.requestPaint();
};
canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); yaw += (e.deltaX || e.deltaY) / f; target = null; canvas.requestPaint(); }, { passive: false });
function choose(c) {
  selected = selected === c ? null : c;
  target = colAngle(c.col);
  for (const o of cards) o.b.setAttribute('aria-pressed', String(o === selected));
  say.value = selected ? `${TITLES[c.i]} chosen.` : `${TITLES[c.i]} put back.`;
  canvas.requestPaint();
}
for (const c of cards) {
  c.b.addEventListener('click', () => choose(c));
  c.b.addEventListener('focus', () => { target = colAngle(c.col); canvas.requestPaint(); });
  c.b.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLS, ArrowUp: -COLS }[e.key];
    if (e.key === 'Escape' && selected) { choose(selected); return; }
    if (!step) return;
    e.preventDefault();
    const next = cards[(c.i + step + cards.length) % cards.length];
    c.b.tabIndex = -1; next.b.tabIndex = 0; next.b.focus({ preventScroll: true });
  });
}
// #endregion input

function plain(note) {
  const box = document.createElement('div'); box.className = 'barrel plain-fallback';
  box.append(...cards.map((c) => c.b));
  for (const c of cards) c.b.tabIndex = 0;
  canvas.replaceWith(box); status.textContent = note;
}
if (!glSupported) plain('This browser has no HTML-in-canvas API for WebGL. The cards are plain buttons in a grid.');
else {
  try {
    gl = new ElementGL(canvas, {
      fragment: FRAGMENT,
      onLost: () => { status.textContent = 'The WebGL context was lost. Waiting for the browser to give it back.'; },
      onRestored: () => { status.textContent = ''; geoKeys.clear(); },
    });
  } catch (e) { plain(`WebGL 2 didn't start (${e.message}). The cards are plain buttons in a grid.`); }
}
if (gl) {
  canvas.addEventListener('paint', (e) => paint(e.changedElements));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) canvas.requestPaint(); }, { rootMargin: '200px' }).observe(canvas);
  new ResizeObserver(() => { geoKeys.clear(); canvas.requestPaint(); }).observe(canvas);
}
window.__barrel = { cards, cardMatrix, toCanvas, get yaw() { return yaw; }, set yaw(v) { yaw = v; target = null; vel = 0; canvas.requestPaint(); } };

// ---------------------------------------------------------------- live checks, on their own 2D fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
function fixture() {
  const { cv } = fixtureCanvas(testStage(), '<button drawable style="all:revert;width:150px;height:112px">A</button>', 300, 200);
  return { cv, b: cv.querySelector('button') };
}
const tests = [
  { name: 'A card turned 20 degrees round the barrel is hit where its projection is', expect: 'pass', why: 'Give a button the projected matrix of a card 20 degrees to the right, and hit test the projected middle of the card and a point beside it',
    run: async () => {
      const { cv, b } = fixture(); await frame(); await frame();
      const Wf = 300, Hf = 200, ff = 220, Rr = 360, a = 20 * Math.PI / 180;
      const P = new DOMMatrix([2 * ff / Wf, 0, 0, 0, 0, 2 * ff / Hf, 0, 0, 0, 0, -0.5, -1, 0, 0, 1, 0]);
      const M = P.rotate(0, -20, 0).translate(0, 0, -Rr).translate(-75, 56).scale(150, -112, 1);
      const S = new DOMMatrix([Wf / 2, 0, 0, 0, 0, -Hf / 2, 0, 0, 0, 0, 1, 0, Wf / 2, Hf / 2, 0, 1]);
      const u = geometryUnit(cv, b, 150);
      cv.updateElementGeometry(b, { canvasTransform: new DOMMatrix().scale(u, u).multiply(S).multiply(M).multiply(new DOMMatrix().scale(1 / 150, 1 / 112)) });
      b.toggleAttribute('data-x'); await frame();
      const mid = S.multiply(M).transformPoint(new DOMPoint(0.5, 0.5, 0, 1)), mx = mid.x / mid.w, my = mid.y / mid.w;
      const r = cv.getBoundingClientRect(), on = document.elementFromPoint(r.left + mx, r.top + my), off = document.elementFromPoint(r.left + mx - 80, r.top + my);
      return need(on === b && off !== b, `Card middle at ${mx.toFixed(0)}, ${my.toFixed(0)}: ${name(on)}. 80 px to its left: ${name(off)}.`);
    } },
  { name: 'A projection with no constant in its depth row cannot be inverted', expect: 'pass', why: 'Compare isInvertible-style checks: the inverse of the projection with and without the constant',
    run: async () => {
      const withC = new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -0.5, -1, 0, 0, 1, 0]).inverse();
      const without = new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -0.5, -1, 0, 0, 0, 0]).inverse();
      const nan = (m) => Number.isNaN(m.m11);
      return need(!nan(withC) && nan(without), `Inverse with the constant: ${nan(withC) ? 'NaN' : 'finite'}. Without: ${nan(without) ? 'NaN' : 'finite'}.`);
    } },
];
runTests($('tests'), (glSupported && 'updateElementGeometry' in HTMLCanvasElement.prototype) ? tests : []);
