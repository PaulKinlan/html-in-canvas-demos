// Pages inside full stops. Each page ends in a full stop that holds the next page, and the last one
// holds the first. drawElementImage() draws from the element's own display list, so the text is as sharp
// at 30 times its size as at one. Only the two or three pages in sight are drawn.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park } from '/lib/stage-2d.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('deep'), pages = [...canvas.children], N = pages.length, fall = $('fall');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TURN = [0.5, -1.2, 0.9, 2.4, -0.7];                       // how far each page is turned inside its stop

// #region geometry
let W = 0, H = 0, step = [];
function measure() {
  W = canvas.clientWidth; H = canvas.clientHeight;
  step = pages.map((page, i) => {
    const stop = page.querySelector('.stop');
    let x = stop.offsetWidth / 2, y = stop.offsetHeight / 2;
    for (let e = stop; e && e !== page; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    // The stop's circle goes round the whole of the next page, corners and all.
    // It's a little over the button's own size, which hides the button's edge where layout rounded it.
    const r = stop.offsetWidth / 2 + 0.9, s = r / (Math.hypot(W, H) / 2);
    const inner = new DOMMatrix().translate(x, y).rotate(TURN[i] * 180 / Math.PI).scale(s, s).translate(-W / 2, -H / 2);
    // Going in is one turn-and-zoom about a point that doesn't move. Solve inner * F = F for it.
    const { a, b, c, d, e, f } = inner, det = (1 - a) * (1 - d) - b * c;
    return { x, y, r, s, inner, fx: ((1 - d) * e + c * f) / det, fy: (b * e + (1 - a) * f) / det, turn: TURN[i], colour: getComputedStyle(stop).backgroundColor };
  });
}
/** The camera part of the way (t, 0 to 1) from page i to the page in its stop. */
function camera(i, t) {
  const p = step[i], k = Math.pow(1 / p.s, t);
  return new DOMMatrix().translate(p.fx, p.fy).rotate(-p.turn * t * 180 / Math.PI).scale(k, k).translate(-p.fx, -p.fy);
}
// #endregion geometry

// #region draw
let pos = 0, drew = 0;
const wrap = (i) => ((i % N) + N) % N;
function draw(ctx, dpr) {
  const level = Math.floor(pos), t = pos - level;
  let i = wrap(level), m = camera(i, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = getComputedStyle(pages[i]).backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drew = 0;
  const drawnNow = new Set();
  for (let depth = 0; depth < 4; depth++) {
    const p = step[i], view = new DOMMatrix().scale(dpr, dpr).multiply(m), scale = Math.hypot(m.a, m.b);
    if (W * scale < 1.5) break;                                  // too small to see
    ctx.setTransform(view);
    if (!within(m, p)) { put(ctx, pages[i], 0, 0, W, H); drawnNow.add(pages[i]); drew++; }
    // The stop is filled again by the canvas, so its edge is a true circle at any size.
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    m = m.multiply(p.inner);
    i = wrap(i + 1);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const page of pages) if (!drawnNow.has(page)) park(canvas, page);   // nothing to press where nothing is drawn
}
/** True once the stop covers the whole canvas, when the page round it can't be seen. */
function within(m, p) {
  const c = m.transformPoint({ x: p.x, y: p.y }), r = p.r * Math.hypot(m.a, m.b);
  return [[0, 0], [W, 0], [0, H], [W, H]].every(([x, y]) => Math.hypot(x - c.x, y - c.y) < r);
}
// #endregion draw

// #region travel
let trip = null, last = 0, held = 0, active = 0, steps = 0, reported = false;
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function go(by) {
  const to = Math.round(trip ? trip.to + by : by > 0 ? Math.floor(pos + 1e-6) + by : Math.ceil(pos - 1e-6) + by);
  if (reduced.matches) { pos = to; trip = null; } else trip = { from: pos, to, t0: performance.now(), ms: 2300 * Math.max(0.6, Math.sqrt(Math.abs(to - pos))) };
  fall.checked = false;
  stage.request();
}
const stage = mount(canvas, (ctx, w, h, now) => {
  const dpr = canvas.width / w;
  if (w !== W || h !== H) measure();
  const dt = last ? Math.min(0.25, (now - last) / 1000) : 0; last = now;
  if (trip) { const t = Math.min(1, (now - trip.t0) / trip.ms); pos = trip.from + (trip.to - trip.from) * ease(t); if (t >= 1) { pos = trip.to; trip = null; } }
  else if (fall.checked && !held) pos += dt * 0.21;
  draw(ctx, dpr);
  current();
  const more = !!trip || (fall.checked && !held);
  if (dt) { active += dt; steps++; }
  if (active > 2.5 && !reported) { reported = true; window.__gfx?.report?.('full-stop-perf', `${(steps / active).toFixed(0)} paints a second while it moves`, { w: canvas.width, h: canvas.height, fps: steps / active }); }
  if (!more) last = 0;
  return more;
});
let shown = -1;
function current() {                                              // only the page you're on can be focused
  const now = wrap(Math.round(pos));
  if (now === shown) return;
  shown = now;
  pages.forEach((p, i) => { p.inert = i !== now; });
  $('where').textContent = `Page ${now + 1} of ${N}, ${Math.round(pos) === 0 ? 'where you came in' : `${Math.abs(Math.round(pos))} ${Math.abs(Math.round(pos)) === 1 ? 'stop' : 'stops'} ${pos > 0 ? 'down' : 'up'}`}`;
}
// #endregion travel

// #region input
canvas.addEventListener('click', (e) => { if (e.target.closest?.('.stop')) go(1); });
$('in').addEventListener('click', () => go(1));
$('out').addEventListener('click', () => go(-1));
fall.addEventListener('change', () => { trip = null; stage.request(); });
// Two fingers, or a pinch on a trackpad, move the camera by hand. One finger scrolls the page as usual.
const fingers = new Map();
let pinch = null;
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
function nudge(ratio) { trip = null; pos += Math.log(ratio) / Math.log(1 / step[wrap(Math.floor(pos))].s); stage.request(); }
canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 2) { pinch = spread(); held = 1; } });
canvas.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 2 && pinch) { const now = spread(); if (now > 10) nudge(now / pinch); pinch = now; }
});
for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => { fingers.delete(e.pointerId); if (fingers.size < 2) { pinch = null; if (held) { held = 0; stage.request(); } } });
canvas.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); nudge(Math.exp(-e.deltaY * 0.012)); }, { passive: false });
// #endregion input

// The pages' own controls.
const loud = $('loud'), voice = $('voice');
loud?.addEventListener('input', () => { voice.style.fontWeight = loud.value; voice.style.letterSpacing = `${(loud.value - 500) / -9000}em`; });
const list = $('list'), left = $('left');
list?.addEventListener('change', () => { const n = list.querySelectorAll('input:not(:checked)').length; left.value = n ? `${n} to go` : 'All of them. Now look at the full stop'; });
if (stage.plain) { document.querySelector('.actions').hidden = true; }
window.__stop = { go, get pos() { return pos; }, set pos(v) { trip = null; pos = v; stage.request(); }, get drew() { return drew; }, step: () => step };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Text drawn at 30 times its size has a hard edge', expect: 'pass', why: 'Draw a 10 px "I" at 30x and measure how many pixels its left edge takes to go from paper to ink. A stretched picture would take about 30.',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:20px;height:14px;background:#fff;color:#000;font:bold 10px/14px Arial,sans-serif">I</div>', 300, 200, (g) => { g.ctx.setTransform(30, 0, 0, 30, 0, -120); g.ctx.drawElementImage(g.el, 0, 0, 20, 14); });
      const { data, width } = pixels(f), y = 90; let first = -1, full = -1;
      for (let x = 0; x < width; x++) { const v = data[(y * width + x) * 4]; if (first < 0 && v < 245) first = x; if (first >= 0 && v < 10) { full = x; break; } }
      return need(full >= 0 && full - first <= 4, `The edge starts at ${first} px and is black at ${full} px, ${full - first} px wide.`);
    } },
  { name: 'A button inside a turned, shrunken page is hit where it is drawn', expect: 'pass', why: 'Draw a page at 0.4 of its size, turned by 0.9 radians, and hit test the middle of its button',
    run: async () => {
      const m = new DOMMatrix().translate(120, 30).rotate(51.6).scale(0.4);
      const f = await drawn('<div drawable style="margin:0;width:300px;height:200px;background:#fff"><button type="button" style="all:revert;position:absolute;left:100px;top:80px;width:100px;height:40px">x</button></div>', 300, 200, (g) => { g.ctx.setTransform(m); g.ctx.drawElementImage(g.el, 0, 0, 300, 200); });
      const b = f.el.firstChild, p = m.transformPoint({ x: b.offsetLeft + 50, y: b.offsetTop + 20 }), r = f.cv.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + p.x, r.top + p.y);
      return need(hit === b, `At ${p.x.toFixed(0)}, ${p.y.toFixed(0)} the hit is ${hit?.localName}.`);
    } },
];
runTests($('tests'), stage.plain ? [] : tests);
