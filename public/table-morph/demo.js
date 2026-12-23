// A table that turns into a chart and then a map while you keep using it. Each row of the table is a real
// element drawn by a 2D canvas. The morph moves, turns and scales the rows with the canvas transform, so their
// hit boxes go with them, and the number inputs can be typed into at any point of the morph.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, smooth, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
import { COAST } from './coast.js';
banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('tm-stage'), slider = $('tm-t'), say = $('tm-say'), status = $('tm-status');
const rows = [...stageEl.querySelectorAll('.tm-row')];
const head = $('tm-head');

// #region data
// Where each city is, and which side of its dot the row sits on in the map.
const CITIES = {
  Aberdeen: { lon: -2.09, lat: 57.15, side: 'l' },
  Glasgow: { lon: -4.25, lat: 55.86, side: 'l' },
  Belfast: { lon: -5.93, lat: 54.6, side: 'b' },
  Manchester: { lon: -2.24, lat: 53.48, side: 'l' },
  Cardiff: { lon: -3.18, lat: 51.48, side: 'l' },
  London: { lon: -0.13, lat: 51.51, side: 'b' },
};
const votes = (row) => Math.max(0, Number(row.querySelector('input[type=number]').value) || 0);
const counted = (row) => row.querySelector('input[type=checkbox]').checked;
const cityOf = (row) => row.dataset.city;
// #endregion data

// #region poses
// A pose is where a row is drawn (centre, turn, scale) and the shape of its bar (a rounded box). Each of the
// three views gives one pose per row; the morph blends between neighbouring views.
const ROW_W = 232, ROW_H = 40;
function project(w, h) {
  // Equirectangular, squashed by cos(54.5°), fitted into the stage under the title.
  const lon0 = -10.6, lon1 = 2.1, lat0 = 49.8, lat1 = 59.0, k = Math.cos((54.5 * Math.PI) / 180);
  const top = 62, pad = 10, aw = w - pad * 2, ah = h - top - pad;
  const s = Math.min(aw / ((lon1 - lon0) * k), ah / (lat1 - lat0));
  const ox = pad + (aw - (lon1 - lon0) * k * s) / 2, oy = top + (ah - (lat1 - lat0) * s) / 2;
  return (lon, lat) => [ox + (lon - lon0) * k * s, oy + (lat1 - lat) * s];
}
function poses(view, w, h, max) {
  return rows.map((row, i) => {
    const v = votes(row), on = counted(row), f = max ? Math.min(1, v / max) : 0;
    if (view === 0) {
      // Table: rows stacked, a data bar behind the right-hand part of each row.
      const x = w / 2, y = 84 + i * (ROW_H + 8);
      const bw = (ROW_W - 112) * f;
      return { x, y, rot: 0, s: 1, bar: { x: x + ROW_W / 2 - 4 - bw, y: y - ROW_H / 2 + 4, w: bw, h: ROW_H - 8, r: 6 } };
    }
    if (view === 1) {
      // Column chart: each row turned a quarter to read upwards under its column.
      const pad = 14, col = (w - pad * 2) / rows.length, cx = pad + col * (i + 0.5), s = 0.86;
      const y = h - 10 - (ROW_W * s) / 2, base = h - 14 - ROW_W * s, top = 96;
      const bh = (base - top) * f, bw = Math.min(col * 0.62, 44);
      return { x: cx, y, rot: -Math.PI / 2, s, bar: { x: cx - bw / 2, y: base - bh, w: bw, h: bh, r: 6 } };
    }
    // Map: a dot sized by votes at the city, with the row shrunk beside it.
    const [px, py] = project(w, h)(CITIES[cityOf(row)].lon, CITIES[cityOf(row)].lat);
    const r = 4 + Math.sqrt(f) * 13, s = 0.52, half = (ROW_W * s) / 2, side = CITIES[cityOf(row)].side;
    const x = clamp(side === 'r' ? px + r + 4 + half : side === 'l' ? px - r - 4 - half : px, half + 6, w - half - 6);
    const y = side === 'b' ? py + r + 4 + (ROW_H * s) / 2 : py;
    return { x, y, rot: 0, s, on, bar: { x: px - r, y: py - r, w: r * 2, h: r * 2, r } };
  });
}
const mix = (a, b, t) => ({
  x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), rot: lerp(a.rot, b.rot, t), s: lerp(a.s, b.s, t),
  bar: { x: lerp(a.bar.x, b.bar.x, t), y: lerp(a.bar.y, b.bar.y, t), w: lerp(a.bar.w, b.bar.w, t), h: lerp(a.bar.h, b.bar.h, t), r: lerp(a.bar.r, b.bar.r, t) },
});
// #endregion poses

// #region morph
// t runs from 0 (table) through 1 (chart) to 2 (map). Each row starts its move a little after the one before,
// so the rows peel off one at a time.
let t = 0, target = 0, vel = 0, shownMax = 0;
const STAGGER = 0.07;
function rowT(i) {
  const span = 1 - STAGGER * (rows.length - 1);
  // The spring can overshoot past 0 or 2 by a little, so clamp before picking the step.
  const tt = clamp(t, 0, 2), seg = Math.min(1, Math.floor(tt)), local = tt - seg;
  const lt = clamp((local - STAGGER * i) / span);
  return { seg, k: smooth(lt) };
}
// #endregion morph

// #region paint
const stage = mount(stageEl, (ctx, w, h, now) => {
  // Settle towards the target view with a spring unless someone is holding it.
  let busy = false;
  if (!holding && target !== null) {
    if (reducedMotion()) t = target, vel = 0;
    else { vel = (vel + (target - t) * 0.06) * 0.78; t += vel; }
    if (Math.abs(target - t) < 0.0005 && Math.abs(vel) < 0.0005) t = target, vel = 0; else busy = true;
    slider.value = t.toFixed(3);
  }
  // The scale is the largest ticked value; with nothing ticked, the largest of all, so bars never pass the top.
  const ticked = rows.filter(counted), max = Math.max(1, ...(ticked.length ? ticked : rows).map(votes));
  shownMax = shownMax ? lerp(shownMax, max, 0.2) : max;
  if (Math.abs(shownMax - max) > 0.5) busy = true; else shownMax = max;

  ctx.fillStyle = '#f4efe6'; ctx.fillRect(0, 0, w, h);
  const p = [0, 1, 2].map((v) => poses(v, w, h, shownMax));
  const chartAmt = t <= 1 ? smooth(t) : 1 - smooth(t - 1), mapAmt = smooth(clamp(t - 1));
  const tableAmt = 1 - smooth(clamp(t));

  // The map underneath fades in over the second half.
  if (mapAmt > 0.01) {
    const pr = project(w, h);
    ctx.save(); ctx.globalAlpha = mapAmt; ctx.fillStyle = '#e2d8c3'; ctx.strokeStyle = '#b9a98a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(0, 58, w, h - 58); ctx.clip();     // keep Shetland out of the title
    for (const ring of COAST) { ctx.beginPath(); ring.forEach(([lo, la], j) => { const [x, y] = pr(lo, la); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }
  // Table card and chart axis.
  if (tableAmt > 0.01) {
    ctx.save(); ctx.globalAlpha = tableAmt; ctx.fillStyle = '#fffdf8'; ctx.strokeStyle = '#d8cdb8';
    const x0 = w / 2 - ROW_W / 2 - 10, y0 = 50;
    ctx.beginPath(); ctx.roundRect(x0, y0, ROW_W + 20, rows.length * (ROW_H + 8) + 22, 14); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (chartAmt > 0.01) {
    const base = p[1][0].bar.y + p[1][0].bar.h;
    ctx.save(); ctx.globalAlpha = chartAmt; ctx.strokeStyle = '#8a7c66'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(10, base + 0.5); ctx.lineTo(w - 10, base + 0.5); ctx.stroke();
    ctx.setLineDash([3, 5]); ctx.strokeStyle = '#cbbfa8';
    for (let g = 1; g <= 3; g++) { const y = base - (base - 96) * (g / 3); ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(w - 10, y); ctx.stroke(); }
    ctx.restore();
  }

  // Bars, then rows on top of them.
  const drawn = rows.map((row, i) => {
    const { seg, k } = rowT(i), q = mix(p[seg][i], p[seg + 1][i], k);
    return { row, q, on: counted(row) };
  });
  for (const { row, q, on } of drawn) {
    if (q.bar.w < 0.5 || q.bar.h < 0.5) continue;
    ctx.fillStyle = on ? '#d9482b' : 'rgba(120,110,95,0.35)';
    ctx.beginPath(); ctx.roundRect(q.bar.x, q.bar.y, q.bar.w, q.bar.h, Math.min(q.bar.r, q.bar.w / 2, q.bar.h / 2)); ctx.fill();
    if (chartAmt > 0.2) {
      ctx.save(); ctx.globalAlpha = chartAmt; ctx.fillStyle = '#5b2516'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(votes(row)), q.bar.x + q.bar.w / 2, q.bar.y - 6); ctx.restore();
    }
  }
  for (const { row, q } of drawn) {
    ctx.save();
    ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.scale(q.s, q.s);
    // A soft shadow while a row is in flight, so it reads as lifted off the page.
    const flight = Math.sin(Math.PI * (t % 1));
    if (flight > 0.02 && !reducedMotion()) { ctx.shadowColor = 'rgba(60,40,20,0.28)'; ctx.shadowBlur = 18 * flight; ctx.shadowOffsetY = 8 * flight; }
    put(ctx, row, -ROW_W / 2, -ROW_H / 2, ROW_W, ROW_H);
    ctx.restore();
  }
  put(ctx, head, 12, 10, w - 24, head.offsetHeight);
  return busy || holding;
});
// #endregion paint

// #region input
// The slider holds the morph at any point. The buttons spring to a view. A sideways drag on the empty part of
// the stage grabs the morph wherever it is and pushes it either way; letting go springs to the nearest view.
let holding = false, grab = null;
slider.addEventListener('input', () => { target = null; t = Number(slider.value); vel = 0; stage.request(); });
slider.addEventListener('change', () => { target = Number(slider.value); });
for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => { target = Number(b.dataset.view); stage.request(); });
stageEl.addEventListener('pointerdown', (e) => {
  if (e.target !== stageEl) return;                     // a press on a row goes to the row
  grab = { x: e.clientX, t, id: e.pointerId, last: e.clientX, v: 0 };
});
stageEl.addEventListener('pointermove', (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  if (!holding && Math.abs(e.clientX - grab.x) < 8) return;
  if (!holding) { holding = true; stageEl.setPointerCapture(e.pointerId); }
  const dt = -(e.clientX - grab.x) / stageEl.clientWidth * 2.2;
  grab.v = -(e.clientX - grab.last) / stageEl.clientWidth * 2.2; grab.last = e.clientX;
  t = clamp(grab.t + dt, 0, 2); slider.value = t.toFixed(3); stage.request();
});
const letGo = (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  if (holding) { target = clamp(Math.round(t + grab.v * 6), 0, 2); vel = grab.v; }
  holding = false; grab = null; stage.request();
};
stageEl.addEventListener('pointerup', letGo);
stageEl.addEventListener('pointercancel', letGo);
stageEl.addEventListener('input', (e) => {
  const row = e.target.closest('.tm-row');
  say.value = `${cityOf(row)}: ${votes(row)} votes${counted(row) ? '' : ', not counted'}. Morph at ${t.toFixed(2)}.`;
  stage.request();
});
stageEl.addEventListener('change', () => stage.request());
// #endregion input

if (stage.plain) status.textContent = 'Without the API the rows are a plain list and there is no chart or map.';
window.__morph = { get t() { return t; }, set t(v) { t = v; target = null; stage.request(); }, rows };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const FIX = '<div id="fr" drawable style="width:200px;height:40px;display:flex;align-items:center;gap:8px;background:#fff;font:15px system-ui"><span id="fs">Leeds</span><input id="fn" type="number" value="12" style="width:70px;font:15px system-ui"></div>';
// Draw the fixture row turned by `deg` about its centre at (cx, cy), and return the matrix used.
async function drawTurned(f, deg, cx = 120, cy = 130) {
  const r = f.cv.querySelector('#fr'), m = new DOMMatrix().translate(cx, cy).rotate(deg).translate(-100, -20);
  await frame(); await frame();
  await new Promise((res) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(r, 0, 0, 200, 40); res(); }, { once: true }); f.cv.requestPaint(); });
  await frame(); r.toggleAttribute('data-x');
  return m;
}
// getBoundingClientRect() of a drawn element returns its drawn box (turned here), so local places come from
// offsetLeft and offsetTop, which stay in the element's own layout.
const at = (f, m, el) => {
  const c = f.cv.getBoundingClientRect();
  const p = m.transformPoint(new DOMPoint(el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2));
  return [c.left + p.x, c.top + p.y];
};
const tests = [
  { name: 'A number input in a row turned 90° takes the press at its drawn place', expect: 'pass', why: 'Draw the row turned by -90° and hit test the middle of the input',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 260), m = await drawTurned(f, -90), n = f.cv.querySelector('#fn');
      const hit = document.elementFromPoint(...at(f, m, n));
      return need(hit === n, `Hit at the turned input: ${name(hit)}.`);
    } },
  { name: 'Halfway through the turn (45°) the input still takes the press', expect: 'pass', why: 'The same row at -45°, scaled 0.8',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 260), r = f.cv.querySelector('#fr'), n = f.cv.querySelector('#fn');
      const m = new DOMMatrix().translate(120, 130).rotate(-45).scale(0.8).translate(-100, -20);
      await frame(); await frame();
      await new Promise((res) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(r, 0, 0, 200, 40); res(); }, { once: true }); f.cv.requestPaint(); });
      await frame(); r.toggleAttribute('data-x');
      const hit = document.elementFromPoint(...at(f, m, n));
      return need(hit === n, `Hit at the input drawn at -45° and 0.8 scale: ${name(hit)}.`);
    } },
  { name: 'Focus and the typed value survive the row being redrawn at a new angle every frame', expect: 'pass', why: 'Focus the input, type, then redraw the row at 20 angles; check activeElement, value and selection',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 260), n = f.cv.querySelector('#fn'), r = f.cv.querySelector('#fr');
      await drawTurned(f, 0);
      n.focus({ preventScroll: true }); n.value = '345';
      for (let a = 0; a < 20; a++) await new Promise((res) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(new DOMMatrix().translate(120, 130).rotate(-a * 4.5).translate(-100, -20)); f.ctx.drawElementImage(r, 0, 0, 200, 40); res(); }, { once: true }); f.cv.requestPaint(); });
      const kept = document.activeElement === n, ok = kept && n.value === '345';
      n.blur();
      return need(ok, `After 20 redraws: focus ${kept ? 'was' : 'was not'} kept, value ${n.value}.`);
    } },
  { name: 'caretPositionFromPoint() at a point on the turned row finds the text drawn there', expect: 'pass', why: 'Map a point over the second letter of "Leeds" through the -90° matrix and ask for the caret position',
    run: async () => {
      // Measure the letter with the row drawn unturned at 0, 0 (drawn box = layout box), then turn it.
      const f = fixtureCanvas(testStage(), FIX, 240, 260), s = f.cv.querySelector('#fs');
      await drawTurned(f, 0, 100, 20);
      const rg = document.createRange(); rg.setStart(s.firstChild, 1); rg.setEnd(s.firstChild, 2);
      const c = f.cv.getBoundingClientRect(), b = rg.getBoundingClientRect();
      const lx = b.left - c.left + b.width * 0.3, ly = b.top - c.top + b.height / 2;
      const m = await drawTurned(f, -90), p = m.transformPoint(new DOMPoint(lx, ly));
      const cp = document.caretPositionFromPoint?.(c.left + p.x, c.top + p.y);
      const where = cp ? `${cp.offsetNode.nodeName} "${cp.offsetNode.textContent}" offset ${cp.offset}` : 'no caretPositionFromPoint';
      return need(cp && cp.offsetNode === s.firstChild && cp.offset >= 1 && cp.offset <= 2, `Caret position: ${where}.`);
    } },
  { name: 'getBoundingClientRect() of a turned row gives the box round its drawn picture, not its layout box', expect: 'pass', why: 'Draw the 200 by 40 row turned -90° and compare its rect with offsetWidth and offsetHeight',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 260), r = f.cv.querySelector('#fr');
      await drawTurned(f, -90);
      const b = r.getBoundingClientRect();
      return need(Math.abs(b.width - 40) < 2 && Math.abs(b.height - 200) < 2, `Rect ${b.width.toFixed(1)} by ${b.height.toFixed(1)}; layout ${r.offsetWidth} by ${r.offsetHeight}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
