import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
import { Sand, shade } from './sand.js';
banner();

const $ = (id) => document.getElementById(id);
const tray = $('tray'), bed = $('bed'), summon = $('summon'), said = $('said'), status = $('status'), clearOut = $('clear');
const CELL = 2;                 // CSS pixels for one cell of sand
const FRAME = 26;               // the wooden frame round the tray, where a finger scrolls the page
let sand = null, img = null, layer = null, lc = null;
let btn = { x: 0, y: 0, w: 0, h: 0 }, cells = null;
let brushing = null, wind = 0, blast = null, glow = 0, last = 0, still = 0;
let run = null;

// #region bed
// A bed of sand the size of the tray, one cell for every 2 by 2 CSS pixels, with the button buried in it.
function makeBed(w, h) {
  const cols = Math.ceil((w - FRAME * 2) / CELL), rows = Math.ceil((h - FRAME * 2) / CELL);
  if (sand && sand.cols === cols && sand.rows === rows) return;
  sand = new Sand(cols, rows);
  layer = document.createElement('canvas');                 // a plain canvas: the sand is put here, then drawn scaled up
  layer.width = cols; layer.height = rows;
  lc = layer.getContext('2d');
  img = lc.createImageData(cols, rows);
  placeButton(w, h);
  sand.bury(cells, 1.3);
  for (let i = 0; i < 30; i++) sand.settle(1);
  summon.inert = true;
}
function placeButton(w, h) {
  const bw = summon.offsetWidth, bh = summon.offsetHeight;
  btn = { x: Math.round((w - bw) / 2), y: Math.round((h - bh) / 2), w: bw, h: bh };
  // The same rectangle in cells, shrunk a little: the lettering is what has to be clear, not the corners.
  cells = { x0: Math.round((btn.x - FRAME + 18) / CELL), y0: Math.round((btn.y - FRAME + 12) / CELL), x1: Math.round((btn.x - FRAME + bw - 18) / CELL), y1: Math.round((btn.y - FRAME + bh - 12) / CELL) };
}
// #endregion bed

// #region paint
const stage = mount(tray, (ctx, w, h, now) => {
  const gap = last ? now - last : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; last = now;
  makeBed(w, h);
  placeButton(w, h);
  let moving = !!brushing;

  if (wind > 0) { sand.blow(reducedMotion() ? 1 : 0.05); wind -= dt; moving = true; }
  if (blast) {
    blast.t += dt / 0.9;
    sand.blast((btn.x + btn.w / 2 - FRAME) / CELL, (btn.y + btn.h / 2 - FRAME) / CELL, Math.min(1, blast.t));
    if (blast.t >= 1) blast = null;
    moving = true;
  }
  const moved = sand.settle(2);
  if (moved > 0.02) moving = true;

  // The tray: a wooden frame, and stone under the sand.
  ctx.fillStyle = '#6b4a2e'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let x = 0; x < w; x += 9) ctx.fillRect(x, 0, 1, h);
  ctx.fillStyle = '#3a2d22'; ctx.fillRect(FRAME, FRAME, w - FRAME * 2, h - FRAME * 2);

  // The bed takes the brush everywhere inside the frame. It is drawn with no alpha, so it has a hit box and no pixels.
  hitOnly(ctx, bed, FRAME, FRAME, w - FRAME * 2, h - FRAME * 2);

  // The button, under the sand. Once it is pressed it glows from behind.
  glow = clamp(glow + (summon.dataset.summoned ? dt : -dt) * 1.5);
  if (glow > 0) {
    const g = ctx.createRadialGradient(btn.x + btn.w / 2, btn.y + btn.h / 2, 10, btn.x + btn.w / 2, btn.y + btn.h / 2, btn.w * 0.9);
    g.addColorStop(0, `rgba(255,190,90,${0.75 * glow})`); g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g; ctx.fillRect(FRAME, FRAME, w - FRAME * 2, h - FRAME * 2);
    if (summon.dataset.summoned && glow < 1) moving = true;
  }
  put(ctx, summon, btn.x, btn.y, btn.w, btn.h);

  // The sand over everything inside the frame.
  if (sand.dirty) { shade(sand, img, 0); lc.putImageData(img, 0, 0); }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, FRAME, FRAME, sand.cols * CELL, sand.rows * CELL);

  // The frame again on top, so sand never spills over it, with a lip of shadow.
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.rect(FRAME, FRAME, w - FRAME * 2, h - FRAME * 2); ctx.clip('evenodd');
  ctx.fillStyle = '#6b4a2e'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let x = 0; x < w; x += 9) ctx.fillRect(x, 0, 1, h);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3; ctx.strokeRect(FRAME - 1.5, FRAME - 1.5, w - FRAME * 2 + 3, h - FRAME * 2 + 3);

  if (brushing) {
    ctx.strokeStyle = 'rgba(255,245,220,0.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(brushing.x, brushing.y, brushing.r * CELL, 0, Math.PI * 2); ctx.stroke();
  }

  uncover();
  if (run && brushing) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; }
  if (!moving) still++; else still = 0;
  return moving || still < 2;
});
// #endregion paint

// #region uncover
// The button can be pressed once most of its lettering is clear. Until then it is inert: presses go through
// it to the bed, and it can't take focus. Burying it again makes it inert again.
function uncover() {
  const c = sand.cover(cells, 0.3);
  clearOut.value = `${Math.round(c * 100)}% of the lettering is clear`;
  if (summon.inert && c > 0.55) {
    summon.inert = false;
    said.textContent = 'The button is clear. You can press it now.';
  } else if (!summon.inert && c < 0.3 && !summon.dataset.summoned) {
    summon.inert = true;
    said.textContent = 'The button is buried again.';
  }
}
// #endregion uncover

// #region brush
const point = (e) => { const r = tray.getBoundingClientRect(); return { x: e.clientX - r.left - tray.clientLeft, y: e.clientY - r.top - tray.clientTop }; };
bed.addEventListener('pointerdown', (e) => {
  bed.setPointerCapture(e.pointerId);
  const p = point(e);
  brushing = { x: p.x, y: p.y, r: e.pointerType === 'touch' ? 15 : 12, id: e.pointerId };
  // Paints while brushing, added up over strokes and sent once there are 3 seconds of them.
  const now = performance.now();
  if (!run) run = { ms: 0, paints: 0, gap: 0, strokes: 0 };
  run.began = now; run.last = now;
  stage.request();
});
bed.addEventListener('pointermove', (e) => {
  if (!brushing || e.pointerId !== brushing.id) return;
  // Every point the browser saw since the last event, so a quick flick still brushes the whole way.
  for (const ev of e.getCoalescedEvents?.() ?? [e]) {
    const p = point(ev), dx = p.x - brushing.x, dy = p.y - brushing.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / CELL));
    for (let i = 1; i <= n; i++) {
      const x = brushing.x + dx * i / n, y = brushing.y + dy * i / n;
      sand.brush((x - FRAME) / CELL, (y - FRAME) / CELL, dx, dy, brushing.r, 0.6);
      run.strokes++;
    }
    brushing.x = p.x; brushing.y = p.y;
  }
  stage.request();
});
function lift(e) {
  if (!brushing || e.pointerId !== brushing.id) return;
  brushing = null;
  if (run) {
    run.ms += run.last - run.began;
    if (run.ms > 3000) {
      const rate = Math.round(run.paints / run.ms * 1000);
      status.textContent = `${run.paints} paints in ${(run.ms / 1000).toFixed(1)} s of brushing (${rate} a second), longest gap ${Math.round(run.gap)} ms, ${sand.cols} by ${sand.rows} cells of sand.`;
      window.__gfx?.report?.('sand-button', status.textContent, { paints: run.paints, ms: Math.round(run.ms), rate, longest: Math.round(run.gap), strokes: run.strokes, cells: sand.cols * sand.rows, scale: +(tray.width / tray.clientWidth).toFixed(2) });
      run = null;
    }
  }
  stage.request();
}
bed.addEventListener('pointerup', lift);
bed.addEventListener('pointercancel', lift);
// #endregion brush

// #region press
summon.addEventListener('click', () => {
  if (summon.dataset.summoned) {
    delete summon.dataset.summoned;
    summon.textContent = 'Summon';
    said.textContent = 'Put to sleep.';
  } else {
    summon.dataset.summoned = '';
    summon.textContent = 'Summoned';
    said.textContent = 'Summoned. The sand is blown off the tray.';
    blast = { t: reducedMotion() ? 1 : 0 };
  }
  stage.request();
});
$('blow').addEventListener('click', () => { wind = reducedMotion() ? 0.05 : 1.6; said.textContent = 'Blowing the sand away.'; stage.request(); });
$('bury').addEventListener('click', () => {
  delete summon.dataset.summoned; summon.textContent = 'Summon';
  sand.bury(cells, 1.3); for (let i = 0; i < 10; i++) sand.settle(1);
  uncover(); said.textContent = 'Buried.'; stage.request();
});
// #endregion press

if (stage.plain) { summon.inert = false; status.textContent = 'Without the API there is no sand. The button is a plain button.'; }
window.__sand = { get sand() { return sand; }, get btn() { return btn; }, get cells() { return cells; }, frame: FRAME, cell: CELL };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const sayEl = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const HTML = '<div id="sb" drawable style="width:200px;height:120px"></div><button id="sa" drawable style="all:revert;box-sizing:border-box;width:120px;height:50px;border:0;background:rgb(240,200,40)">A</button>';
async function fixture() {
  const f = fixtureCanvas(testStage(), HTML, 220, 140);
  f.a = f.cv.querySelector('#sa'); f.b = f.cv.querySelector('#sb');
  await frame(); await frame();
  return f;
}
async function paintOnce(f, draw) {
  await new Promise((resolve) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); resolve(); }, { once: true }); f.cv.requestPaint(); });
  await frame();
  f.a.toggleAttribute('data-x'); f.b.toggleAttribute('data-x');
}
const pointIn = (f, x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
// One read, from a plain copy of the canvas, never from the drawable canvas itself.
function inkOf(cv, x, y, w, h) {
  const k = cv.width / cv.clientWidth, c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(cv, x * k, y * k, c.width, c.height, 0, 0, c.width, c.height);
  const d = cx.getImageData(0, 0, c.width, c.height).data;
  let r = 0, g = 0, b = 0, n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  return [r / n, g / n, b / n].map(Math.round);
}
const tests = [
  { name: 'Sand painted over a drawn button does not stop a press', expect: 'pass', why: 'Draw the button, fill a rectangle of sand colour over it, and hit test the middle',
    run: async () => {
      const f = await fixture();
      await paintOnce(f, (c) => { c.drawElementImage(f.a, 40, 40, 120, 50); c.fillStyle = 'rgb(214,176,118)'; c.fillRect(20, 20, 180, 100); });
      const hit = pointIn(f, 100, 65);
      return need(hit === f.a, `elementFromPoint() under the sand returned ${sayEl(hit)}. Paint doesn't block input, so the page has to make the button inert itself.`);
    } },
  { name: 'An inert drawn button lets the press through to the element drawn under it', expect: 'pass', why: 'Draw the bed with alpha 0, then the inert button over it, and hit test the button',
    run: async () => {
      const f = await fixture();
      f.a.inert = true;
      await paintOnce(f, (c) => { c.save(); c.globalAlpha = 0; c.drawElementImage(f.b, 10, 10, 200, 120); c.restore(); c.drawElementImage(f.a, 40, 40, 120, 50); });
      const hit = pointIn(f, 100, 65);
      return need(hit === f.b, `With the button inert, elementFromPoint() returned ${sayEl(hit)}.`);
    } },
  { name: 'inert does not change the picture of the button', expect: 'pass', why: 'Draw the button once, make it inert, draw it again, and read the average colour of the second picture from a plain copy',
    run: async () => {
      const f = await fixture();
      await paintOnce(f, (c) => { c.drawElementImage(f.a, 0, 0, 120, 50); });
      f.a.inert = true; await frame(); await frame();
      await paintOnce(f, (c) => { c.drawElementImage(f.a, 0, 0, 120, 50); });
      const a = inkOf(f.cv, 0, 0, 120, 50);
      return need(a[0] > 200 && a[1] > 160 && a[2] < 120, `Average colour of the inert button's picture: rgb(${a.join(', ')}). It is the same yellow.`);
    } },
  { name: 'A brush stroke moves sand but keeps all of it', expect: 'pass', why: 'Brush across a bed of 80 by 60 cells 40 times and settle it, then compare the totals',
    run: async () => {
      const s = new Sand(80, 60), before = s.total();
      for (let i = 0; i < 40; i++) s.brush(20 + i, 30, 1, 0, 8);
      for (let i = 0; i < 10; i++) s.settle(1);
      const after = s.total(), diff = Math.abs(after - before) / before;
      return need(diff < 1e-4, `${before.toFixed(2)} grain depths before, ${after.toFixed(2)} after (${(diff * 100).toFixed(4)}% difference).`);
    } },
];
runTests($('tests'), supported ? tests : []);
