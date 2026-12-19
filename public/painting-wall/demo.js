// A wall of paintings you zoom into. Each painting is a <figure> with an SVG made of brushstrokes and a caption
// with a button. A 2D canvas draws the wall under one matrix, so every caption and button keeps its hit box.
// Zoom in far enough and you see the bristles of one stroke: in a 2D canvas the picture is drawn again at
// the size it's drawn at, so it stays sharp.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), sort = $('sort'), zoomIn = $('zoom'), say = $('say'), status = $('status'), sharpBox = $('sharp');
const figs = [...bench.querySelectorAll('figure')];
const CELL_W = 200, CELL_H = 270;

// #region strokes
// A small seeded random, so each painting is the same every visit.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// One brushstroke is a few bristles: thin curves side by side, each a little lighter or darker.
function stroke(r, x, y, len, angle, width, hue, sat, light, curve) {
  const out = [], bristles = 5, dx = Math.cos(angle), dy = Math.sin(angle), nx = -dy, ny = dx;
  for (let b = 0; b < bristles; b++) {
    const off = (b / (bristles - 1) - 0.5) * width, l = clamp(light + (r() - 0.5) * 14, 4, 96);
    const sx = x + nx * off, sy = y + ny * off, ex = sx + dx * len * (0.8 + r() * 0.25), ey = sy + dy * len * (0.8 + r() * 0.25);
    const cx = (sx + ex) / 2 + nx * curve * len, cy = (sy + ey) / 2 + ny * curve * len;
    out.push(`<path d="M${sx.toFixed(1)} ${sy.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="hsl(${hue} ${sat}% ${l}%)" stroke-width="${(width / bristles * (0.9 + r() * 0.8)).toFixed(2)}" stroke-linecap="round" fill="none" opacity="${(0.7 + r() * 0.3).toFixed(2)}"/>`);
  }
  return out.join('');
}
// Five ways of painting, one for each period on the wall.
const STYLES = {
  old: (r) => { let s = `<rect width="100" height="120" fill="hsl(28 40% 14%)"/>`; for (let i = 0; i < 70; i++) s += stroke(r, r() * 100, r() * 120, 18, r() * 6.3, 5, 26, 40, 10 + r() * 10, 0.1); for (let i = 0; i < 120; i++) { const a = r() * 6.3, d = r() * 26; s += stroke(r, 50 + Math.cos(a) * d * 0.7, 52 + Math.sin(a) * d, 6 + r() * 8, r() * 6.3, 3.5, 24 + r() * 14, 45, 30 + (26 - d) * 1.6, 0.1); } for (let i = 0; i < 40; i++) s += stroke(r, r() * 100, 80 + r() * 40, 14, -0.2 + r() * 0.4, 4, 20, 35, 12 + r() * 10, 0.05); return s; },
  impression: (r) => { let s = `<rect width="100" height="120" fill="hsl(200 40% 70%)"/>`; for (let i = 0; i < 320; i++) { const y = r() * 120, sky = y < 55; s += stroke(r, r() * 100, y, 5 + r() * 4, -0.3 + r() * 0.6, 2.6, sky ? 190 + r() * 40 : 80 + r() * 60, 45, sky ? 70 + r() * 18 : 40 + r() * 30, 0.15); } for (let i = 0; i < 18; i++) s += stroke(r, 30 + r() * 40, 60 + r() * 30, 4, r() * 6.3, 2.4, 345 + r() * 30, 70, 62, 0.2); return s; },
  swirl: (r) => { let s = `<rect width="100" height="120" fill="hsl(225 55% 22%)"/>`; for (let i = 0; i < 90; i++) s += stroke(r, r() * 100, r() * 120, 14, r() * 6.3, 4, 222, 50, 18 + r() * 14, 0.3); for (let i = 0; i < 220; i++) { const cx = r() < 0.3 ? 72 : 50, cy = r() < 0.3 ? 22 : 60, a = r() * 6.3, d = 6 + r() * 40; s += stroke(r, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 9 + r() * 7, a + 1.57, 3.2, r() < 0.25 ? 48 : 215 + r() * 25, 60, r() < 0.25 ? 62 : 35 + r() * 25, 0.35); } return s; },
  modern: (r) => { let s = `<rect width="100" height="120" fill="hsl(40 30% 90%)"/>`; const blocks = [[8, 10, 40, 50, 0], [52, 10, 40, 28, 220], [52, 42, 40, 68, 50], [8, 64, 40, 46, 0]]; for (const [x, y, w, h, hue] of blocks) for (let k = 0; k < 10; k++) s += stroke(r, x + 2, y + 2 + k * h / 10, w - 4, 0.02 * (r() - 0.5), h / 10 + 1, hue, hue === 0 ? 75 : 70, hue === 220 ? 40 : 52, 0.02); for (let i = 0; i < 6; i++) s += stroke(r, r() * 90, r() * 110, 30, r() < 0.5 ? 0 : 1.57, 2.2, 0, 0, 8, 0); return s; },
  gesture: (r) => { let s = `<rect width="100" height="120" fill="hsl(${r() * 360} 20% 92%)"/>`; for (let i = 0; i < 44; i++) s += stroke(r, r() * 100, r() * 120, 30 + r() * 50, r() * 6.3, 4 + r() * 7, r() * 360, 60 + r() * 30, 30 + r() * 40, (r() - 0.5) * 0.6); return s; },
};
const PERIODS = { old: 'Old masters', impression: 'Impressionism', swirl: 'Post-impressionism', modern: 'Modernism', gesture: 'Abstract expressionism' };
for (const [i, f] of figs.entries()) {
  const r = rng(i * 7919 + 17);
  f.querySelector('.art').innerHTML = `<svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${STYLES[f.dataset.period](r)}</svg>`;
  f.dataset.hue = String(Math.round(r() * 360));
}
// #endregion strokes

// #region wall
// The wall is a grid in its own space. The view is a scale and an offset into it.
const view = { s: 0.55, x: 20, y: 20, goal: null }, slots = new Map();
let lastPaint = 0, W = 0, H = 0;
function arrange(animate = true) {
  const key = sort.value;
  const order = [...figs].sort((a, b) => key === 'year' ? a.dataset.year - b.dataset.year : key === 'colour' ? a.dataset.hue - b.dataset.hue : Object.keys(PERIODS).indexOf(a.dataset.period) - Object.keys(PERIODS).indexOf(b.dataset.period) || a.dataset.year - b.dataset.year);
  const cols = key === 'period' ? 0 : 5;
  let col = 0, row = 0, last = null;
  for (const f of order) {
    if (key === 'period') { if (last && f.dataset.period !== last) { col++; row = 0; } last = f.dataset.period; }
    else { col = order.indexOf(f) % cols; row = Math.floor(order.indexOf(f) / cols); }
    const to = { x: col * CELL_W, y: row * CELL_H };
    const s = slots.get(f);
    if (!s || !animate || reducedMotion()) slots.set(f, { x: to.x, y: to.y, fx: to.x, fy: to.y, t: 1 });
    else slots.set(f, { x: s.x, y: s.y, fx: s.x, fy: s.y, tx: to.x, ty: to.y, t: 0 });
    if (key === 'period') row++;
  }
  for (const s of slots.values()) if (s.tx === undefined) { s.tx = s.x; s.ty = s.y; }
}
const toScreen = (x, y) => ({ x: x * view.s + view.x, y: y * view.s + view.y });
const toWall = (x, y) => ({ x: (x - view.x) / view.s, y: (y - view.y) / view.s });
function zoomAbout(px, py, s) {
  s = clamp(s, 0.25, 9);
  const w = toWall(px, py);
  view.s = s; view.x = px - w.x * s; view.y = py - w.y * s;
  zoomIn.value = String(Math.log2(s));
}
function lookAt(f) {
  const s = slots.get(f), target = Math.min(W / (CELL_W - 20), H / (CELL_H - 10)) * 0.95;
  view.goal = { s: target, x: W / 2 - (s.tx + CELL_W / 2 - 10) * target, y: H / 2 - (s.ty + CELL_H / 2 - 10) * target, t: 0, from: { ...view } };
  say.value = `${f.querySelector('figcaption b').textContent}, ${f.dataset.year}.`;
}
// #endregion wall


// #region paint
const stage = mount(bench, (ctx, w, h, now) => {
  W = w; H = h;
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  let again = false;
  if (view.goal) {
    const g = view.goal; g.t = reducedMotion() ? 1 : Math.min(1, g.t + dt / 0.7); const e = 1 - (1 - g.t) ** 3;
    view.s = lerp(g.from.s, g.s, e); view.x = lerp(g.from.x, g.x, e); view.y = lerp(g.from.y, g.y, e);
    zoomIn.value = String(Math.log2(view.s));
    if (g.t >= 1) view.goal = null; else again = true;
  }
  // The wall: a warm plaster colour with a faint light from above.
  const bg = ctx.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#ece6da'); bg.addColorStop(1, '#d8d0c0');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  let drawn = 0;
  for (const f of figs) {
    const s = slots.get(f);
    if (s.t < 1) { s.t = Math.min(1, s.t + dt / 0.8); const e = s.t * s.t * (3 - 2 * s.t); s.x = lerp(s.fx, s.tx, e); s.y = lerp(s.fy, s.ty, e); again = true; }
    const p = toScreen(s.x + 10, s.y + 10), fw = (CELL_W - 20) * view.s, fh = (CELL_H - 20) * view.s;
    const onScreen = p.x < w && p.y < h && p.x + fw > 0 && p.y + fh > 0;
    if (!onScreen) { park(bench, f); continue; }
    // A soft shadow, then the painting at the size of its cell.
    ctx.fillStyle = 'rgba(60,40,20,0.18)'; ctx.fillRect(p.x + 4 * view.s, p.y + 6 * view.s, fw, fh);
    put(ctx, f, p.x, p.y, fw, fh); drawn++;
  }
  sharpBox.textContent = `Drawn at ${view.s.toFixed(2)} times their size. ${drawn} of ${figs.length} paintings on screen.`;
  return again;
});
// #endregion paint

// #region input
// Drag to move the wall, pinch or use the wheel to zoom, tap a painting to walk up to it.
const pointers = new Map(); let pinch = null, moved = 0, downAt = null;
const local = (e) => { const r = bench.getBoundingClientRect(); return { x: e.clientX - r.left - bench.clientLeft, y: e.clientY - r.top - bench.clientTop }; };
bench.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;           // the Look closer buttons take their own presses
  pointers.set(e.pointerId, local(e)); moved = 0; downAt = e.target.closest('figure');
  bench.setPointerCapture(e.pointerId); view.goal = null;
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.s }; }
});
bench.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const p = local(e), q = pointers.get(e.pointerId);
  pointers.set(e.pointerId, p);
  if (pointers.size === 1) { view.x += p.x - q.x; view.y += p.y - q.y; moved += Math.abs(p.x - q.x) + Math.abs(p.y - q.y); }
  else if (pinch) { const [a, b] = [...pointers.values()]; zoomAbout((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); moved = 99; }
  stage.request();
});
const lift = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  if (pointers.size < 2) pinch = null;
  if (!pointers.size && moved < 6 && downAt) lookAt(downAt);
  stage.request();
};
bench.addEventListener('pointerup', lift); bench.addEventListener('pointercancel', lift);
bench.addEventListener('wheel', (e) => { e.preventDefault(); const p = local(e); view.goal = null; zoomAbout(p.x, p.y, view.s * Math.exp(-e.deltaY * 0.0015)); stage.request(); }, { passive: false });
zoomIn.addEventListener('input', () => { view.goal = null; zoomAbout(W / 2, H / 2, 2 ** Number(zoomIn.value)); stage.request(); });
sort.addEventListener('change', () => { arrange(true); say.value = `Sorted by ${sort.selectedOptions[0].textContent.toLowerCase()}.`; stage.request(); });
for (const f of figs) f.querySelector('button').addEventListener('click', () => { lookAt(f); stage.request(); });
$('whole').addEventListener('click', () => { view.goal = { s: 0.55, x: 20, y: 20, t: 0, from: { ...view } }; say.value = 'The whole wall.'; stage.request(); });
// #endregion input

arrange(false);
zoomIn.value = String(Math.log2(view.s));
if (stage.plain) status.textContent = 'Without the API the paintings are a plain list of figures.';
window.__wall = { view, slots, lookAt, zoomAbout };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
// A black circle on white. Its edge is smoothed over about one pixel of the picture. Drawn 6 times larger, how many device pixels does the change from dark to light take?
const EDGE = '<div id="fe" drawable style="width:20px;height:20px;background:#fff"><div style="width:14px;height:14px;margin:3px;border-radius:50%;background:#000"></div></div>';
async function edgeWidth(how) {
  const f = fixtureCanvas(testStage(), EDGE, 160, 130), el = f.cv.querySelector('#fe');
  await frame(); await frame();
  await new Promise((r) => { f.cv.addEventListener('paint', () => {
    f.ctx.reset();
    if (how === 'pixels') {
      // The control: the same circle as pixels in a plain 20 by 20 canvas, stretched by drawImage().
      const px = document.createElement('canvas'); px.width = px.height = Math.round(20 * devicePixelRatio);
      const g = px.getContext('2d'); g.scale(devicePixelRatio, devicePixelRatio); g.fillStyle = '#fff'; g.fillRect(0, 0, 20, 20); g.fillStyle = '#000'; g.beginPath(); g.arc(10, 10, 7, 0, 7); g.fill();
      f.ctx.drawImage(px, 10, 10, 120, 120);
    } else if (how === 'snapshot') { const pic = f.cv.captureElementImage(el); f.ctx.drawElementImage(pic, 10, 10, 120, 120); pic.close?.(); }
    else f.ctx.drawElementImage(el, 10, 10, 120, 120);
    r();
  }, { once: true }); f.cv.requestPaint(); });
  await frame();
  const copy = document.createElement('canvas'); copy.width = f.cv.width; copy.height = f.cv.height;
  const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
  const k = f.cv.width / 160, row = g.getImageData(0, Math.round(70 * k), copy.width, 1).data;
  let grey = 0;
  for (let x = Math.round(10 * k); x < Math.round(130 * k); x++) { const v = row[x * 4]; if (v > 25 && v < 230) grey++; }
  return grey / 2;
}
const tests = [
  { name: 'An element drawn 6 times larger stays sharp', expect: 'pass', why: 'Draw a 20 px black circle on white into 120 px, and count the grey device pixels at each edge across the middle row',
    run: async () => { const px = await edgeWidth('element'); return need(px <= 2 * Math.ceil(devicePixelRatio), `Each edge is ${px} device pixels wide, so the picture was drawn again at the larger size.`); } },
  { name: 'A captured ElementImage drawn 6 times larger stays sharp too', expect: 'pass', why: 'The same, but draw a picture taken with captureElementImage() in the same paint',
    run: async () => { const px = await edgeWidth('snapshot'); return need(px <= 2 * Math.ceil(devicePixelRatio), `Each edge is ${px} device pixels wide.`); } },
  { name: 'The same circle as pixels, stretched 6 times, is soft', expect: 'pass', why: 'The control for the two checks above: a 20 px plain canvas with the circle, drawn into 120 px with drawImage()',
    run: async () => { const px = await edgeWidth('pixels'); return need(px > 2 * Math.ceil(devicePixelRatio), `Each edge is ${px} device pixels wide.`); } },
  { name: 'A caption button keeps its hit box when the wall is scaled', expect: 'pass', why: 'Draw a 100 px figure with a button at its foot under scale 1.8, and hit test the drawn button',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<figure id="ff" drawable style="margin:0;width:100px;height:100px;background:#ddd;position:relative"><button id="fb" style="all:revert;position:absolute;left:10px;bottom:6px;width:60px;height:20px">Look</button></figure>', 220, 200);
      const fig = f.cv.querySelector('#ff'), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(1.8, 0, 0, 1.8, 10, 5); f.ctx.drawElementImage(fig, 0, 0, 100, 100); r(); }, { once: true }); f.cv.requestPaint(); });
      await frame(); fig.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), x = r.left + 10 + 1.8 * 40, y = r.top + 5 + 1.8 * 84;
      const hit = document.elementFromPoint(x, y);
      return need(hit === b, `At the drawn button: ${hit ? '<' + hit.localName + (hit.id ? '#' + hit.id : '') + '>' : 'nothing'}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
