// A tunnel book: five cards joined by paper bellows. The hole in each card is the box round the fieldsets on
// the cards behind it, taken from layout and cut again whenever one of them changes size.
import { banner, runTests, testStage } from '/shared/support.js';
import { paperStage, supported, len, sub } from '/lib/paper-stage.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('tunnel'), DEG = Math.PI / 180, CW = 340, CH = 460, FOLD = 44;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const cards = [0, 1, 2, 3, 4].map((i) => $(`t${i}`));
const pull = $('pull');

// #region holes
/** The box round some elements, in their card's own pixels. Every card is the same size and lines up, so it's the same box on every card. */
function box(els) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const el of els) { l = Math.min(l, el.offsetLeft); t = Math.min(t, el.offsetTop); r = Math.max(r, el.offsetLeft + el.offsetWidth); b = Math.max(b, el.offsetTop + el.offsetHeight); }
  return { l, t, r, b };
}
const own = (i) => i === 0 ? box([...cards[0].querySelectorAll('h2, p, .pull')]) : box([$(`f${i}`)]);
/** A rounded rectangle as path text, drawn the other way round from the card so evenodd makes it a hole. */
/** A hole with a leafy edge: bumps of paper into the hole all the way round, like a cut hedge. */
function leafy({ l, t, r, b }, bump = 7) {
  const side = (a, c) => { const n = Math.max(2, Math.round(Math.abs(c - a) / 22)); return [n, (c - a) / n]; };
  let [n, s] = side(l, r), d = `M${l} ${t}`;
  for (let i = 0; i < n; i++) d += ` Q${(l + s * (i + 0.5)).toFixed(1)} ${t + bump} ${(l + s * (i + 1)).toFixed(1)} ${t}`;
  [n, s] = side(t, b); for (let i = 0; i < n; i++) d += ` Q${r - bump} ${(t + s * (i + 0.5)).toFixed(1)} ${r} ${(t + s * (i + 1)).toFixed(1)}`;
  [n, s] = side(r, l); for (let i = 0; i < n; i++) d += ` Q${(r + s * (i + 0.5)).toFixed(1)} ${b - bump} ${(r + s * (i + 1)).toFixed(1)} ${b}`;
  [n, s] = side(b, t); for (let i = 0; i < n; i++) d += ` Q${l + bump} ${(b + s * (i + 0.5)).toFixed(1)} ${l} ${(b + s * (i + 1)).toFixed(1)}`;
  return d + ' Z';
}
const rounded = ({ l, t, r, b }, k) => `M${l + k} ${t} H${r - k} A${k} ${k} 0 0 1 ${r} ${t + k} V${b - k} A${k} ${k} 0 0 1 ${r - k} ${b} H${l + k} A${k} ${k} 0 0 1 ${l} ${b - k} V${t + k} A${k} ${k} 0 0 1 ${l + k} ${t} Z`;
export function holeFor(behind, mine, margin = 14) {
  const h = { l: behind.l - margin, t: behind.t - margin, r: behind.r + margin, b: behind.b + margin };
  // Keep the card's own fieldset whole: cut the hole back on whichever side loses it least.
  if (mine.l < h.r && mine.r > h.l && mine.t < h.b && mine.b > h.t) {
    const tries = [{ ...h, b: mine.t - 7 }, { ...h, t: mine.b + 7 }, { ...h, r: mine.l - 7 }, { ...h, l: mine.r + 7 }];
    const area = (q) => Math.max(0, q.r - q.l) * Math.max(0, q.b - q.t);
    Object.assign(h, tries.reduce((a, q) => (area(q) > area(a) ? q : a)));
  }
  h.l = Math.max(10, h.l); h.t = Math.max(10, h.t); h.r = Math.min(CW - 10, h.r); h.b = Math.min(CH - 10, h.b);
  return h;
}
let holes = [];
function cutHoles() {
  holes = [];
  for (let i = 0; i < 4; i++) {
    const behind = box([1, 2, 3, 4].filter((k) => k > i).map((k) => $(`f${k}`)));
    const h = holeFor(behind, own(i));
    holes.push(h);
    cards[i].style.clipPath = `path(evenodd, "M0 0 H${CW} V${CH} H0 Z ${leafy(h, 6 + i)}")`;
  }
}
cutHoles();
new ResizeObserver(cutHoles).observe($('f4'));
for (const i of [1, 2, 3]) new ResizeObserver(cutHoles).observe($(`f${i}`));
// #endregion holes

// #region bellows
// Between two cards a gap apart, each side has two panels FOLD long. Their shared fold sits out to the side by
// sqrt(FOLD² - (gap/2)²), and lies halfway between the cards in depth.
let spread = 0;
const gapNow = () => 1.5 + spread * (2 * FOLD - 4);
const z = (i) => -i * gapNow();
function bellows(k) {
  const g = gapNow(), out = Math.sqrt(Math.max(0, FOLD * FOLD - (g / 2) * (g / 2))), zf = (z(k) + z(k + 1)) / 2, panels = [];
  for (const s of [-1, 1]) {
    const x = s * CW / 2, xf = x + s * out;
    panels.push({ o: [x, CH / 2, z(k + 1)], to: [xf, CH / 2, zf] }, { o: [xf, CH / 2, zf], to: [x, CH / 2, z(k)] });
  }
  return panels.map(({ o, to }, n) => ({ el: $('bellows'), o, u: sub(to, o), v: [0, -CH, 0], shade: n % 2 ? 0.66 : 0.95 }));
}
// #endregion bellows

// #region order
const card = (i) => ({ el: cards[i], o: [-CW / 2, CH / 2, z(i)], u: [CW, 0, 0], v: [0, -CH, 0] });
function order() {
  const items = [];
  for (let i = 4; i >= 0; i--) {
    items.push({ ...card(i), hit: true, stencil: i + 1, shade: 1 - i * 0.04 });
    // The two cards in front throw shadows on this one, only where it's card and not hole.
    for (let k = i - 1; k >= Math.max(0, i - 2); k--) items.push({ shadow: true, ...card(k), plane: { o: card(i).o, n: [0, 0, 1] }, onto: i + 1, alpha: 0.3 / (i - k), soft: 3.5 + (i - k) });
    if (i > 0) items.push(...bellows(i - 1));
  }
  return items;
}
// #endregion order

const camera = { eye: [0, 40, 900], at: [0, 0, -80], fov: 40 };
let yaw = 10, yawTo = 10, pitch = 4, pitchTo = 4, base = null, drag = null;
const stage = paperStage(canvas, {
  camera, light: [-0.3, 0.8, 1], status: $('status'), name: 'tunnel-book',
  frame({ dt, W, H }) {
    const k = 1 - Math.exp(-dt * (reduced.matches ? 40 : 6));
    const want = pull.valueAsNumber / 100;
    spread += (want - spread) * k; yaw += (yawTo - yaw) * k; pitch += (pitchTo - pitch) * k;
    const D = 900, y = yaw * DEG, p = (6 + pitch) * DEG;
    camera.at = [0, 0, -2 * gapNow()];
    camera.eye = [camera.at[0] + D * Math.sin(y) * Math.cos(p), D * Math.sin(p), camera.at[2] + D * Math.cos(y) * Math.cos(p)];
    // Fit the front card, which is nearer the camera than the middle of the tunnel.
    const dist = len(sub(camera.eye, camera.at)) - 2 * gapNow();
    camera.fov = Math.max(2 * Math.atan(250 / dist) / DEG, 2 * Math.atan(Math.tan(Math.atan(206 / dist)) * H / W) / DEG);
    return { items: order(), more: Math.abs(want - spread) > 0.001 || Math.abs(yawTo - yaw) > 0.02 || Math.abs(pitchTo - pitch) > 0.02 };
  },
});
stage.sheet($('bellows'), ...cards);

// #region controls
// Tilt the phone, or drag sideways on a card where there's no control, to look into the tunnel at an angle.
addEventListener('deviceorientation', (e) => {
  if (e.gamma == null || drag) return;
  base ??= { g: e.gamma, b: e.beta };
  yawTo = Math.max(-20, Math.min(24, 10 + (e.gamma - base.g) * 0.7));
  pitchTo = Math.max(-8, Math.min(12, 4 + (e.beta - base.b) * -0.4));
  stage.wake();
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest('input, textarea, button, label, select')) return;
  drag = { x: e.clientX, from: yawTo, id: e.pointerId };
});
canvas.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) { yawTo = Math.max(-24, Math.min(24, drag.from - (e.clientX - drag.x) * 0.16)); stage.wake(); } });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (drag?.id === e.pointerId) drag = null; });
pull.addEventListener('input', () => stage.wake());
$('note').addEventListener('input', () => stage.wake());
$('rsvp').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData($('rsvp')), who = f.get('who')?.trim();
  const things = ['cake', 'lemonade', 'chairs'].filter((k) => f.get(k)).map((k) => ({ cake: 'cake', lemonade: 'squash', chairs: 'chairs' })[k]);
  $('sent').textContent = who ? `Sent. ${who}, ${f.get('when')}pm${things.length ? ', with ' + things.join(' and ') : ''}.` : 'Your name is on card 2, near the front.';
});
// The bellows open part way the first time the book comes into view.
new IntersectionObserver(([e], io) => { if (!e.isIntersecting) return; io.disconnect(); setTimeout(() => { if (pull.valueAsNumber === 0) { pull.value = 80; stage.wake(); } }, 600); }, { threshold: 0.5 }).observe(canvas);
// #endregion controls
window.__tunnel = { stage, get spread() { return spread; }, get holes() { return holes; }, card, set yaw(v) { yaw = yawTo = v; stage.wake(); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A hole cut from another element\'s layout follows it when it reflows', expect: 'pass', why: 'Two cards on a 2D canvas. The front one gets a hole the size of a box on the back one, from offsetLeft, offsetTop and its size. Then text is added to the box so it grows, and a ResizeObserver cuts the hole again. Press below the old hole before and after',
    run: async () => {
      const cv = document.createElement('canvas'); cv.setAttribute('content', 'drawable'); cv.setAttribute('layoutsubtree', ''); cv.style.cssText = 'width:200px;height:200px;display:block';
      cv.innerHTML = '<div drawable style="position:relative;width:200px;height:200px;background:#9c6"><p style="position:absolute;left:50px;top:40px;width:100px;margin:0;font:14px/20px serif;background:#fff">one line</p></div><div drawable style="width:200px;height:200px;background:#363"></div>';
      testStage().append(cv); cv.getContext('2d');
      const [back, front] = cv.children, inner = back.firstChild;
      const cut = () => { const h = { l: inner.offsetLeft - 6, t: inner.offsetTop - 6, r: inner.offsetLeft + inner.offsetWidth + 6, b: inner.offsetTop + inner.offsetHeight + 6 }; front.style.clipPath = `path(evenodd, "M0 0H200V200H0Z ${rounded(h, 4)}")`; };
      const watched = new Promise((r) => { let n = 0; new ResizeObserver(() => { cut(); if (++n === 2) r(); }).observe(inner); });
      await tick(); await tick();
      for (const el of [back, front]) { cv.updateElementGeometry(el, { canvasTransform: new DOMMatrix() }); el.toggleAttribute('data-hit'); }
      const r = cv.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.left + x, r.top + y);
      const before = at(100, 80), inHole = at(100, 50);
      inner.textContent = 'one line and then a second and a third';
      await watched; await tick(); front.toggleAttribute('data-hit');
      const after = at(100, 80);
      return need(inHole === inner && before === front && after === inner, `In the first hole: ${inHole === inner ? 'the box behind' : 'the front card'}. Below it before the edit: ${before === front ? 'the front card' : 'the box behind'}. After the box grew: ${after === inner ? 'the box behind' : 'the front card'}.`);
    } },
  { name: 'No hole cuts into its own card\'s fieldset', expect: 'pass', why: 'Work out every hole from the fieldsets as they are laid out now, and check none of them overlaps the fieldset on its own card',
    run: async () => { cutHoles(); const bad = holes.map((h, i) => { const m = own(i); return m.l < h.r && m.r > h.l && m.t < h.b && m.b > h.t ? i : -1; }).filter((i) => i >= 0); return need(!bad.length, bad.length ? `Holes ${bad.join(', ')} overlap their own card.` : `4 holes, none over its own card's fields: ${holes.map((h) => `${Math.round(h.r - h.l)}×${Math.round(h.b - h.t)}`).join(', ')}.`); } },
  { name: 'The bellows panels stay the same length at every spread', expect: 'pass', why: 'Paper does not stretch. Work out the panels from shut to fully open and measure them',
    run: async () => { const was = spread, lens = []; for (const s of [0, 0.25, 0.5, 1]) { spread = s; for (const p of bellows(1)) lens.push(len(p.u)); } spread = was; const worst = Math.max(...lens.map((l) => Math.abs(l - FOLD))); return need(worst < 1e-6, `${lens.length} panels, longest error ${worst.toExponential(1)} px.`); } },
];
runTests($('tests'), tests);
