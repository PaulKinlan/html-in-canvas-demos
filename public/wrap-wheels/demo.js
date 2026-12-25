import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const clock = $('clock'), time = $('time'), shown = $('shown'), said = $('said'), status = $('status');
const ROW = 44;                       // CSS pixels for one row of a list
const VISIBLE = 4;                    // rows drawn above and below the middle one

// #region wheels
// A wheel: a list of every value (drawn, never hit tested), a spin button that takes the finger and the
// keyboard (hit tested, never seen), and a position that runs on past the last value and back to the first.
const wheels = [
  { list: $('hours'), spin: $('spin-h'), n: 24, pos: 7, v: 0, drag: null, wraps: 0 },
  { list: $('minutes'), spin: $('spin-m'), n: 60, pos: 30, v: 0, drag: null, wraps: 0 },
];
for (const w of wheels) w.list.replaceChildren(...Array.from({ length: w.n }, (_, i) => { const li = document.createElement('li'); li.textContent = String(i).padStart(2, '0'); return li; }));
export const wrap = (i, n) => ((i % n) + n) % n;
const value = (w) => wrap(Math.round(w.pos), w.n);

// The input type="time" holds the value. The wheels write it; nothing opens the system picker.
function write() {
  const [h, m] = wheels.map(value);
  time.value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  shown.value = time.value;
  for (const [i, w] of wheels.entries()) {
    w.spin.setAttribute('aria-valuenow', value(w));
    w.spin.setAttribute('aria-valuetext', `${value(w)} ${i ? 'minutes' : 'hours'}`);
  }
}
// #endregion wheels

// #region drum
// Each row is a piece of the list's picture, drawn squashed by the cosine of its angle round the drum.
// Rows are taken modulo the length of the list, so the row after 59 is 00.
let geom = [];
function drawWheel(ctx, w, x, cy, width) {
  const R = ROW * VISIBLE / 1.45;                       // the drum's radius, so four rows fill a quarter turn
  const base = Math.floor(w.pos), frac = w.pos - base;
  for (let k = -VISIBLE - 1; k <= VISIBLE + 1; k++) {
    const a = (k - frac) * ROW / R;                    // angle of this row from the front of the drum
    if (Math.abs(a) >= Math.PI / 2 - 0.02) continue;
    const i = wrap(base + k, w.n);
    const y0 = cy + Math.sin(a - ROW / R / 2) * R, y1 = cy + Math.sin(a + ROW / R / 2) * R;
    ctx.save();
    ctx.globalAlpha = Math.cos(a) ** 1.5;
    ctx.drawElementImage(w.list, 0, i * ROW, width, ROW, x, y0, width, y1 - y0);
    ctx.restore();
  }
  // Wrap marker: a thin line where the list starts again, so you can see the seam go past.
  const seam = wrap(-base, w.n) - frac;                  // rows from the middle to the row 00
  for (const s of [seam, seam - w.n]) {
    const a = (s - 0.5) * ROW / R;
    if (Math.abs(a) < Math.PI / 2 - 0.05) {
      ctx.fillStyle = `rgba(255,160,80,${0.6 * Math.cos(a)})`;
      ctx.fillRect(x + 8, cy + Math.sin(a) * R - 1, width - 16, 2);
    }
  }
  return R;
}
// #endregion drum

// #region paint
let last = 0;
const stage = mount(clock, (ctx, W, H, now) => {
  const gap = last ? now - last : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; last = now;
  let moving = false;
  for (const w of wheels) {
    if (w.drag) { moving = true; continue; }
    // Coast, then settle on the nearest row with a spring.
    if (Math.abs(w.v) > 0.3) { w.pos += w.v * dt; w.v *= Math.exp(-dt * 3.2); moving = true; }
    else {
      const target = Math.round(w.pos), d = target - w.pos;
      if (Math.abs(d) > 0.002 || Math.abs(w.v) > 0.01) { w.v += d * 180 * dt; w.v *= Math.exp(-dt * 18); w.pos += w.v * dt; moving = true; }
      else if (w.pos !== target) { w.pos = target; w.v = 0; write(); }
    }
  }
  const cy = H / 2, width = 92, gapX = 22, x0 = Math.round(W / 2 - width - gapX / 2);
  // The case.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b0d12'); g.addColorStop(0.5, '#1b2130'); g.addColorStop(1, '#0b0d12');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  geom = [];
  wheels.forEach((w, i) => {
    const x = x0 + i * (width + gapX);
    const R = drawWheel(ctx, w, x, cy, width);
    hitOnly(ctx, w.spin, x - 6, cy - R, width + 12, R * 2);
    geom.push({ x, y: cy - R, w: width, h: R * 2 });
    if (document.activeElement === w.spin && w.spin.matches(':focus-visible')) {
      ctx.strokeStyle = '#7fb2ff'; ctx.lineWidth = 2; ctx.strokeRect(x - 4, cy - R + 2, width + 8, R * 2 - 4);
    }
  });
  ctx.fillStyle = '#e9eef8'; ctx.font = '700 34px ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(':', W / 2, cy - 2);
  // Shading top and bottom, and a glass band across the middle row.
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(8,10,14,0.95)'); shade.addColorStop(0.32, 'rgba(8,10,14,0.15)'); shade.addColorStop(0.5, 'rgba(8,10,14,0)');
  shade.addColorStop(0.68, 'rgba(8,10,14,0.15)'); shade.addColorStop(1, 'rgba(8,10,14,0.95)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(x0 - 14, cy - ROW / 2, width * 2 + gapX + 28, ROW);
  ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x0 - 14, cy - ROW / 2, width * 2 + gapX + 28, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x0 - 14, cy + ROW / 2, width * 2 + gapX + 28, 1);
  return moving;
});
// #endregion paint

// #region input
for (const [i, w] of wheels.entries()) {
  const unit = i ? 'minute' : 'hour';
  w.spin.addEventListener('pointerdown', (e) => {
    w.spin.setPointerCapture(e.pointerId);
    w.drag = { y: e.clientY, pos: w.pos, t: performance.now(), samples: [] };
    w.v = 0; stage.request();
  });
  w.spin.addEventListener('pointermove', (e) => {
    if (!w.drag) return;
    const before = Math.floor(w.pos / w.n);
    w.pos = w.drag.pos - (e.clientY - w.drag.y) / ROW;
    if (Math.floor(w.pos / w.n) !== before) { w.wraps++; said.textContent = `The ${unit} wheel went round past ${i ? '59' : '23'}.`; }
    w.drag.samples.push([performance.now(), w.pos]); if (w.drag.samples.length > 6) w.drag.samples.shift();
    write(); stage.request();
  });
  const up = () => {
    if (!w.drag) return;
    const s = w.drag.samples, a = s[0], b = s.at(-1);
    w.v = a && b && b[0] - a[0] > 10 && performance.now() - b[0] < 80 ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0;
    if (reducedMotion()) w.v = 0;
    w.drag = null; stage.request();
  };
  w.spin.addEventListener('pointerup', up);
  w.spin.addEventListener('pointercancel', up);
  // Keys step one value, and step past the end back to the start, as the drum does.
  w.spin.addEventListener('keydown', (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1, PageUp: i ? -10 : -6, PageDown: i ? 10 : 6 }[e.key];
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); w.pos += (e.key === 'Home' ? 0 : w.n - 1) - value(w); }
    else if (step) { e.preventDefault(); w.pos = Math.round(w.pos) + step; }
    else return;
    w.v = 0; if (reducedMotion()) w.pos = Math.round(w.pos);
    write(); stage.request();
  });
  w.spin.addEventListener('focus', () => stage.request());
  w.spin.addEventListener('blur', () => stage.request());
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); said.textContent = `The form would send time=${time.value}.`; });
// #endregion input

write();
if (stage.plain) status.textContent = 'Without the API the wheels are two plain lists and two spin buttons. The arrow keys still wrap round.';
window.__wheels = { wheels, get geom() { return geom; }, write };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const sayEl = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
function average(cv, x, y, w, h) {
  const k = cv.width / cv.clientWidth, c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(cv, x * k, y * k, c.width, c.height, 0, 0, c.width, c.height);
  const d = cx.getImageData(0, 0, c.width, c.height).data; let r = 0, g = 0, b = 0, n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  return [r / n, g / n, b / n].map(Math.round);
}
const LIST = '<ol id="fl" drawable inert style="margin:0;padding:0;list-style:none;width:60px">' + ['rgb(220,30,30)', 'rgb(30,160,40)', 'rgb(30,60,220)'].map((c) => `<li style="height:20px;background:${c}"></li>`).join('') + '</ol><div id="fs" drawable tabindex="-1" style="width:60px;height:60px"></div>';
async function fixture() {
  const f = fixtureCanvas(testStage(), LIST, 200, 100);
  f.list = f.cv.querySelector('#fl'); f.spin = f.cv.querySelector('#fs');
  await frame(); await frame();
  return f;
}
async function paintOnce(f, draw) {
  await new Promise((resolve) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); resolve(); }, { once: true }); f.cv.requestPaint(); });
  await frame(); f.spin.toggleAttribute('data-x'); f.list.toggleAttribute('data-x');
}
const tests = [
  { name: 'A source rectangle draws one row of a tall list, squashed', expect: 'pass', why: 'Draw only the third row (blue) of a three-row list into a box half its height, and read the colour there from a plain copy',
    run: async () => {
      const f = await fixture();
      await paintOnce(f, (c) => c.drawElementImage(f.list, 0, 40, 60, 20, 10, 10, 60, 10));
      const a = average(f.cv, 14, 12, 52, 6);
      return need(a[2] > 150 && a[0] < 90, `Average colour in the squashed row: rgb(${a.join(', ')}).`);
    } },
  { name: 'The spin button drawn with no alpha takes the press over the drum', expect: 'pass', why: 'Draw the list, then the spin button over it with globalAlpha 0, and hit test the middle',
    run: async () => {
      const f = await fixture();
      await paintOnce(f, (c) => { c.drawElementImage(f.list, 100, 10, 60, 60); c.save(); c.globalAlpha = 0; c.drawElementImage(f.spin, 100, 10, 60, 60); c.restore(); });
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 130, r.top + 40);
      return need(hit === f.spin, `elementFromPoint() over the drum returned ${sayEl(hit)}.`);
    } },
  { name: 'Stepping past the last value comes back to the first', expect: 'pass', why: 'wrap(60, 60), wrap(-1, 60) and wrap(24, 24)',
    run: async () => need(wrap(60, 60) === 0 && wrap(-1, 60) === 59 && wrap(24, 24) === 0, `wrap(60, 60) = ${wrap(60, 60)}, wrap(-1, 60) = ${wrap(-1, 60)}, wrap(24, 24) = ${wrap(24, 24)}.`) },
  { name: 'The time input takes the value the wheels write', expect: 'pass', why: 'Set a separate input type="time" to 00:59 and read it back with valueAsNumber',
    run: async () => {
      const t = document.createElement('input'); t.type = 'time'; testStage().append(t);
      t.value = '00:59';
      return need(t.value === '00:59' && t.valueAsNumber === 59 * 60000, `value ${t.value}, valueAsNumber ${t.valueAsNumber}.`);
    } },
];
runTests($('tests'), supported ? tests : tests.slice(2));
