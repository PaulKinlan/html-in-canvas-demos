// An invite button that opens into a form through a pixel mask. The button and the form are HTML drawn by a
// 2D canvas. Opening runs a mask over a grid of cells: each cell has a noise value, and as the reveal passes
// it the cell shows a lime band, then a blue band, then the form. Closing runs it backwards.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), open = $('invite'), panel = $('panel'), close = $('close'), email = $('inv-email'), say = $('say'), status = $('status');
const ACROSS = 22, DUR = 900, LEAD = '#d6ff3d', TRAIL = '#4f46e5', BAND = 0.07;

// #region mask
// Smooth noise over the cell grid, from a fresh seed each time, tilted so the reveal starts near the button.
let seed = 1, cells = [];
function rand(i) { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); }
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = (t) => t * t * (3 - 2 * t);
  const n = (a, b) => rand(a * 57 + b * 131);
  const top = n(xi, yi) + (n(xi + 1, yi) - n(xi, yi)) * s(fx), bot = n(xi, yi + 1) + (n(xi + 1, yi + 1) - n(xi, yi + 1)) * s(fx);
  return top + (bot - top) * s(fy);
}
function build(cols, rows, from) {
  seed = Math.random() * 1000;
  cells = [];
  let lo = Infinity, hi = -Infinity;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const d = Math.hypot((c + 0.5) / cols - from.x, (r + 0.5) / rows - from.y);
    const v = noise(c / 3.5, r / 3.5) * 0.55 + d * 0.75;   // noise plus distance from the button
    cells.push({ c, r, v }); lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  for (const k of cells) k.v = (k.v - lo) / (hi - lo);
}
// #endregion mask

// #region paint
// t runs 0 to 1 while opening and back to 0 while closing. Each cell is hidden, lime, blue or open.
const s = { t: 0, goal: 0, t0: 0, from: 0 };
let lastShown = false;
function rowRuns(ctx, x, y, cs, rows, test) {
  // One rectangle per run of neighbouring cells in a row, so the path has far fewer pieces than cells.
  ctx.beginPath();
  for (let r = 0; r < rows; r++) {
    let start = -1;
    for (let c = 0; c <= ACROSS; c++) {
      const on = c < ACROSS && test(cells[r * ACROSS + c]);
      if (on && start < 0) start = c;
      if (!on && start >= 0) { ctx.rect(x + start * cs, y + r * cs, (c - start) * cs + 0.5, cs + 0.5); start = -1; }
    }
  }
}
const stage = mount(bench, (ctx, w, h, now) => {
  if (s.t !== s.goal) s.t = reducedMotion() ? s.goal : clamp(s.from + (s.goal - s.from) * ((now - s.t0) / DUR));
  ctx.fillStyle = '#f2f0ea'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.05)'; for (let x = 0; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  const pw = panel.offsetWidth, ph = panel.offsetHeight, px = Math.round((w - pw) / 2), py = Math.round((h - ph) / 2);
  const cs = pw / ACROSS, rows = Math.ceil(ph / cs);
  const bw = open.offsetWidth, bh = open.offsetHeight, bx = Math.round((w - bw) / 2), by = Math.round((h - bh) / 2);
  const t = s.t * (1 + BAND * 2);                             // run past 1 so the bands clear the last cells
  if (s.t <= 0) {
    put(ctx, open, bx, by, bw, bh); park(bench, panel); park(bench, close);
  } else {
    // The button stays where no cell has reached yet.
    ctx.save(); rowRuns(ctx, px, py, cs, rows, (k) => k.v >= t); ctx.rect(0, 0, w, py); ctx.rect(0, py + rows * cs, w, h); ctx.rect(0, 0, px, h); ctx.rect(px + pw, 0, w, h);
    ctx.clip(); put(ctx, open, bx, by, bw, bh); ctx.restore();
    // The form, in the open cells.
    ctx.save(); rowRuns(ctx, px, py, cs, rows, (k) => k.v < t - BAND * 2); ctx.clip();
    ctx.save(); ctx.shadowColor = 'rgba(30,30,40,0.18)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8; ctx.fillStyle = '#fff'; ctx.fillRect(px, py, pw, ph); ctx.restore();
    put(ctx, panel, px, py, pw, ph);
    ctx.restore();
    // The two bands running ahead of it.
    ctx.fillStyle = TRAIL; rowRuns(ctx, px, py, cs, rows, (k) => k.v >= t - BAND * 2 && k.v < t - BAND); ctx.fill();
    ctx.fillStyle = LEAD; rowRuns(ctx, px, py, cs, rows, (k) => k.v >= t - BAND && k.v < t); ctx.fill();
    // Input: the button until it's covered, the form once it's whole.
    if (s.t >= 1) { park(bench, open); } else { park(bench, panel); }
  }
  const shown = s.t >= 1;
  if (shown && !lastShown) { panel.inert = false; email.focus({ preventScroll: true }); }
  lastShown = shown;
  return s.t !== s.goal;
});
// #endregion paint

// #region input
function run(goal) {
  if (goal === s.goal) return;
  if (goal === 1) {
    const w = bench.clientWidth, h = bench.clientHeight, pw = panel.offsetWidth, ph = panel.offsetHeight;
    const cs = pw / ACROSS, rows = Math.ceil(ph / cs);
    build(ACROSS, rows, { x: 0.5, y: 0.5 });
  }
  s.from = s.t; s.goal = goal; s.t0 = performance.now();
  open.setAttribute('aria-expanded', String(goal === 1));
  if (goal === 0) panel.inert = true;
  say.value = goal ? 'Invite form open.' : 'Invite form closed.';
  stage.request();
}
open.addEventListener('click', () => run(1));
close.addEventListener('click', () => { run(0); open.focus({ preventScroll: true }); });
panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { run(0); open.focus({ preventScroll: true }); } });
$('inv-form').addEventListener('submit', (e) => {
  e.preventDefault();
  say.value = `Invite sent to ${email.value} (${$('inv-role').selectedOptions[0].text.toLowerCase()}).`;
  email.value = ''; run(0); open.focus({ preventScroll: true });
});
$('copy').addEventListener('click', () => { say.value = 'Invite link copied.'; navigator.clipboard?.writeText(location.href).catch(() => {}); });
// #endregion input

if (stage.plain) { panel.inert = false; status.textContent = 'Without the API the button and the form are plain HTML.'; }
window.__mask = { s, run, get cells() { return cells; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<button id="fb" drawable style="all:revert;display:block;width:220px;height:110px;border:0;background:#c00"></button>';
const tests = [
  { name: 'A checkerboard clip of 242 cells draws the element only in its cells', expect: 'pass', why: 'Clip a red button to every other cell of a 22 by 11 grid and read one cell of each kind',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 130), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      await paintOnce(f.cv, () => {
        f.ctx.reset(); f.ctx.beginPath();
        for (let r = 0; r < 11; r++) for (let c = 0; c < 22; c++) if ((r + c) % 2 === 0) f.ctx.rect(c * 10, r * 10, 10, 10);
        f.ctx.clip(); f.ctx.drawElementImage(b, 0, 0, 220, 110);
      });
      await frame();
      const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const k = f.cv.width / 240, on = g.getImageData(Math.round(5 * k), Math.round(5 * k), 1, 1).data[3], off = g.getImageData(Math.round(15 * k), Math.round(5 * k), 1, 1).data[3];
      return need(on > 200 && off < 10, `Alpha in an open cell: ${on}. In a closed one: ${off}.`);
    } },
  { name: 'A clipped draw still gives the whole element its hit box', expect: 'pass', why: 'Draw the button clipped to its left 10 px, and hit test its right side',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 130), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.beginPath(); f.ctx.rect(0, 0, 10, 110); f.ctx.clip(); f.ctx.drawElementImage(b, 0, 0, 220, 110); });
      await frame(); b.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 200, r.top + 50);
      return need(hit === b, `Hit 190 px outside the clip: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
