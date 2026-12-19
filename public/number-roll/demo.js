// Numbers that roll digit by digit. Each number is an <output> whose text is one <span> per character, written
// from Intl.NumberFormat. Before the text changes the page takes a picture of the output with
// captureElementImage(). Then each character cell is drawn twice, clipped: the old picture sliding out and the
// live output sliding in. Cells whose character didn't change are drawn still.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), say = $('say'), status = $('status');
const n = $('n'), cur = $('cur'), tickgo = $('tickgo');
const DUR = 520, STAGGER = 45;

// #region model
// One roller per output. `cells` are the character boxes now; `from` is the picture and boxes before the change.
const rollers = new Map();
function roller(out, format) { const r = { out, format, value: null, cells: [], from: null, t0: 0, dir: 1, colour: '' }; rollers.set(out.id, r); return r; }
const count = roller($('count'), (v) => new Intl.NumberFormat('en-GB').format(v));
const price = roller($('price'), (v) => new Intl.NumberFormat(cur.value === 'JPY' ? 'ja-JP' : 'en-GB', { style: 'currency', currency: cur.value }).format(v));
const tick = roller($('tick'), (v) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));

function measure(r) {
  return [...r.out.children].map((s) => ({ ch: s.textContent, x: s.offsetLeft, w: s.offsetWidth }));
}
// Set a new value: keep a picture of the old text, then write the new text one span per character.
function set(r, value, { animate = true } = {}) {
  const text = r.format(value);
  if (r.value !== null && animate && !reducedMotion() && text !== r.out.textContent) {
    r.from?.pic?.close?.();
    let pic = null;
    try { pic = bench.captureElementImage?.(r.out) ?? null; } catch {}
    r.from = pic ? { pic, cells: measure(r), w: r.out.offsetWidth, h: r.out.offsetHeight } : null;
    r.dir = value >= r.value ? 1 : -1; r.t0 = performance.now();
  }
  r.value = value;
  r.out.replaceChildren(...[...text].map((ch) => { const s = document.createElement('span'); s.textContent = ch; return s; }));
  r.out.setAttribute('aria-label', text);
  r.cells = measure(r);
  stage.request();
}
// #endregion model

// #region paint
const ease = (t) => { t = clamp(t); return 1 - Math.pow(1 - t, 3) * (1 + 2.2 * t * (1 - t)); };   // a little overshoot
let layout = null, lastShot = '';
function place(w, h) {
  const pad = 14, cardW = Math.min(w - pad * 2, 520), x0 = (w - cardW) / 2;
  const rowA = 14, rowC = rowA + 150 + 14, rowD = rowC + 108 + 14;
  return { pad, cardW, x0, rowA, rowC, rowD };
}
// Draw a roller right-aligned so its right edge is at `right`.
function drawRoller(ctx, r, right, top, now) {
  const w = r.out.offsetWidth, h = r.out.offsetHeight, x = right - w;
  const f = r.from, busy = f && now - r.t0 < DUR + STAGGER * Math.max(r.cells.length, f.cells.length);
  if (!busy) {
    if (f) { f.pic?.close?.(); r.from = null; }
    put(ctx, r.out, x, top, w, h);
    return false;
  }
  // Pair cells about the units digit (the last digit before the decimal point), so the units stay above the
  // units however long the number gets, and the old picture is placed so its units line up with the new ones.
  const aN = anchor(r.cells), aO = anchor(f.cells), an = r.cells[aN], ao = f.cells[aO];
  const xo = an && ao ? x + an.x + an.w - (ao.x + ao.w) : right - f.w;
  const lo = -Math.max(aN, aO), hi = Math.max(r.cells.length - 1 - aN, f.cells.length - 1 - aO);
  for (let k = hi; k >= lo; k--) {
    const nc = r.cells[aN + k], oc = f.cells[aO + k], i = hi - k;
    const t = ease((now - r.t0 - i * STAGGER) / DUR);
    const same = nc && oc && nc.ch === oc.ch && Math.abs((x + nc.x) - (xo + oc.x)) < 0.5;
    if (same) { clipDraw(ctx, r.out, x, top, w, h, x + nc.x, nc.w, 0, 1); continue; }
    const digit = /\d/.test(nc?.ch ?? '') && /\d/.test(oc?.ch ?? '');
    if (digit) {
      // Digits roll: the old one leaves upwards (or downwards) and the new one comes in behind it.
      clipDraw(ctx, f.pic, xo, top, f.w, f.h, xo + oc.x, oc.w, -r.dir * t * h * 0.9, 1 - t * 0.6, true);
      clipDraw(ctx, r.out, x, top, w, h, x + nc.x, nc.w, r.dir * (1 - t) * h * 0.9, 0.4 + t * 0.6);
    } else {
      // Anything else (a currency sign, a comma, a new place) crossfades where it is.
      if (oc) clipDraw(ctx, f.pic, xo, top, f.w, f.h, xo + oc.x, oc.w, 0, 1 - t, true);
      if (nc) clipDraw(ctx, r.out, x, top, w, h, x + nc.x, nc.w, 0, t);
    }
  }
  return true;
}
function anchor(cells) {
  let a = -1;
  for (let i = 0; i < cells.length; i++) { if (/\d/.test(cells[i].ch)) a = i; else if (cells[i].ch === '.' && a >= 0) break; }
  return a < 0 ? cells.length - 1 : a;
}
// Draw the whole element (or its picture) offset by dy, clipped to one character's column.
function clipDraw(ctx, src, x, y, w, h, cx, cw, dy, alpha, picture = false) {
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - 1, y, cw + 2, h); ctx.clip();
  ctx.globalAlpha = clamp(alpha);
  if (picture) ctx.drawElementImage(src, x, y + dy, w, h); else put(ctx, src, x, y + dy, w, h);
  ctx.restore();
}
// Keep a rolling number inside its card.
function inCard(ctx, x, y, w, h, fn) { ctx.save(); ctx.beginPath(); ctx.roundRect(x + 6, y, w - 12, h, 16); ctx.clip(); const r = fn(); ctx.restore(); return r; }
function card(ctx, x, y, w, h) {
  ctx.save(); ctx.shadowColor = 'rgba(20,30,60,0.12)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.restore();
}
const stage = mount(bench, (ctx, w, h, now) => {
  const L = layout = place(w, h);
  ctx.fillStyle = '#eef0f5'; ctx.fillRect(0, 0, w, h);
  let again = false;
  // The counter card: a label, the number, and a number input with buttons.
  card(ctx, L.x0, L.rowA, L.cardW, 150);
  put(ctx, $('countlabel'), L.x0 + 18, L.rowA + 16);
  again = inCard(ctx, L.x0, L.rowA, L.cardW, 150, () => drawRoller(ctx, count, L.x0 + L.cardW - 18, L.rowA + 30, now)) || again;
  const bar = $('countbar');
  put(ctx, bar, L.x0 + 18, L.rowA + 150 - 18 - bar.offsetHeight, bar.offsetWidth, bar.offsetHeight);
  // The price card: a label, the price and the currency select.
  card(ctx, L.x0, L.rowC, L.cardW, 108);
  put(ctx, $('pricelabel'), L.x0 + 18, L.rowC + 16);
  again = inCard(ctx, L.x0, L.rowC, L.cardW, 108, () => drawRoller(ctx, price, L.x0 + L.cardW - 18, L.rowC + 44, now)) || again;
  put(ctx, cur, L.x0 + 18, L.rowC + 58, cur.offsetWidth, cur.offsetHeight);
  // The ticker card.
  card(ctx, L.x0, L.rowD, L.cardW, 96);
  put(ctx, $('ticklabel'), L.x0 + 18, L.rowD + 16);
  again = inCard(ctx, L.x0, L.rowD, L.cardW, 96, () => drawRoller(ctx, tick, L.x0 + L.cardW - 18, L.rowD + 38, now)) || again;
  put(ctx, tickgo, L.x0 + 18, L.rowD + 50, tickgo.offsetWidth, tickgo.offsetHeight);
  return again;
});
// #endregion paint

// #region input
const clampN = (v) => clamp(Math.round(v), Number(n.min), Number(n.max));
n.addEventListener('input', () => { if (n.value !== '' && n.checkValidity()) set(count, clampN(Number(n.value))); });
n.addEventListener('change', () => { n.value = String(count.value); say.value = `Counter ${count.out.getAttribute('aria-label')}`; });
$('countbar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const v = b.id === 'rand' ? Math.floor(Math.random() * 99999) : count.value + Number(b.dataset.add);
  set(count, clampN(v)); n.value = String(count.value);
  say.value = `Counter ${count.out.getAttribute('aria-label')}`;
});
cur.addEventListener('change', () => { set(price, price.value); say.value = `Price ${price.out.getAttribute('aria-label')}`; });
// The ticker moves every 1.2 s while it's on screen and not paused. Up is green and down is red.
let timer = 0, seen = false;
function tickOnce() {
  const v = Math.max(1, tick.value + (Math.random() - 0.48) * 3.2);
  tick.out.classList.toggle('down', v < tick.value); tick.out.classList.toggle('up', v >= tick.value);
  set(tick, Math.round(v * 100) / 100);
}
function ticking() {
  clearInterval(timer);
  if (seen && tickgo.getAttribute('aria-pressed') === 'true' && !reducedMotion()) timer = setInterval(tickOnce, 1200);
}
tickgo.addEventListener('click', () => {
  const on = tickgo.getAttribute('aria-pressed') !== 'true';
  tickgo.setAttribute('aria-pressed', String(on)); tickgo.textContent = on ? 'Pause' : 'Play';
  ticking();
});
new IntersectionObserver(([e]) => { seen = e.isIntersecting; ticking(); }).observe(bench);
// #endregion input

set(count, 1234, { animate: false });
set(price, 1284.5, { animate: false });
set(tick, 182.4, { animate: false });
if (stage.plain) status.textContent = 'Without the API the outputs are plain HTML and change without rolling.';
window.__roll = { rollers, set, count, price, tick };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const OUT = '<output id="fo" drawable style="display:inline-block;font:700 40px/1 monospace;color:#000;background:#fff">1</output><button id="fb" drawable style="all:revert;width:80px;height:30px">B</button>';
function inkLeft(cv, x0, x1) {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0);
  const k = cv.width / cv.clientWidth, d = g.getImageData(Math.round(x0 * k), 0, Math.round((x1 - x0) * k), c.height).data;
  let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 80) dark++;
  return dark;
}
const tests = [
  { name: 'A picture taken before a change keeps the old text', expect: 'pass', why: 'Capture an output showing 1, change it to 1111, and draw the picture and the live output side by side; count dark pixels in each',
    run: async () => {
      const f = fixtureCanvas(testStage(), OUT, 360, 60), o = f.cv.querySelector('#fo');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(o, 0, 0, o.offsetWidth, o.offsetHeight); });
      const pic = f.cv.captureElementImage(o), pw = o.offsetWidth, ph = o.offsetHeight;
      o.textContent = '1111'; await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(pic, 0, 0, pw, ph); f.ctx.drawElementImage(o, 180, 0, o.offsetWidth, o.offsetHeight); });
      await frame(); pic.close?.();
      const old = inkLeft(f.cv, 0, 170), now = inkLeft(f.cv, 180, 350);
      return need(now > old * 2.5 && old > 0, `Dark pixels: picture ${old}, live ${now}.`);
    } },
  { name: 'Drawing a picture of an element moves the element\'s hit box to the picture', expect: 'pass', why: 'Draw a button at the left, then a picture of it from captureElementImage() at the right, and hit test both places',
    run: async () => {
      const f = fixtureCanvas(testStage(), OUT, 360, 60), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(b, 10, 10, 80, 30); });
      const pic = f.cv.captureElementImage(b);
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(b, 10, 10, 80, 30); f.ctx.drawElementImage(pic, 250, 10, 80, 30); });
      await frame(); pic.close?.(); b.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), left = document.elementFromPoint(r.left + 50, r.top + 25), right = document.elementFromPoint(r.left + 290, r.top + 25);
      return need(right === b && left !== b, `Where the button was drawn: ${name(left)}. Over its picture, drawn after: ${name(right)}.`);
    } },
  { name: 'A clipped draw of the whole output shows only one character\'s column', expect: 'pass', why: 'Draw an output reading 88 clipped to its second span, and count dark pixels over the first span',
    run: async () => {
      const f = fixtureCanvas(testStage(), OUT, 360, 60), o = f.cv.querySelector('#fo');
      o.innerHTML = '<span>8</span><span>8</span>'; await frame(); await frame();
      const s = o.children[1];
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.save(); f.ctx.beginPath(); f.ctx.rect(s.offsetLeft, 0, s.offsetWidth, 60); f.ctx.clip(); f.ctx.drawElementImage(o, 0, 0, o.offsetWidth, o.offsetHeight); f.ctx.restore(); });
      await frame();
      const first = inkLeft(f.cv, 0, s.offsetLeft - 1), second = inkLeft(f.cv, s.offsetLeft, s.offsetLeft + s.offsetWidth);
      return need(first === 0 && second > 20, `Dark pixels over the first 8: ${first}. Over the second: ${second}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
