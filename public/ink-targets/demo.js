// Content-shaped hit targets. Five big overlapping letters are five buttons, and only a letter's ink takes the
// press: tap where two boxes overlap and the letter whose ink is under your finger answers, tap the hole in an
// "o" and nothing does. Below, a word bent into a ring is one link, and the whole ring is its target, gaps and
// all, while the middle of the ring isn't.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('ink-desk'), ring = $('ink-ring'), say = $('ink-say');
const letters = [...desk.querySelectorAll('.ink-letter')];

// #region layout
// The letters overlap: each starts 58% of the way across the one before. Children of a drawable canvas are all
// laid out from its top left, so the page places them.
function layout(w) {
  const xs = []; let x = 0;
  for (const el of letters) { xs.push(x); x += el.offsetWidth * 0.58; }
  const total = x + letters.at(-1).offsetWidth * 0.42, x0 = (w - total) / 2;
  return { boxes: letters.map((el, i) => ({ el, x: x0 + xs[i], y: 22, w: el.offsetWidth, h: el.offsetHeight })), ring: { cx: w / 2, cy: 22 + letters[0].offsetHeight + 150, r: 108 } };
}
// #endregion layout

// #region masks
// Each letter's own picture, alone, copied into a plain canvas of its own with drawImage(): in one paint, the
// canvas is cleared, one letter is drawn, its box is copied, and so on, then the real picture is drawn over it,
// so nothing flashes. Pixels are read from these copies only when someone presses, never in the frame loop.
let masks = null, wantMasks = true, wantRing = true, ringCache = null;
function buildMasks(ctx, L, k) {
  masks = L.boxes.map((b) => {
    ctx.clearRect(0, 0, desk.clientWidth, desk.clientHeight);
    put(ctx, b.el, b.x, b.y, b.w, b.h);
    const c = document.createElement('canvas'); c.width = Math.ceil(b.w * k); c.height = Math.ceil(b.h * k);
    c.getContext('2d', { willReadFrequently: true }).drawImage(desk, Math.round(b.x * k), Math.round(b.y * k), c.width, c.height, 0, 0, c.width, c.height);
    return { c, k, data: null };
  });
}
function inkAt(i, b, x, y) {
  const m = masks?.[i]; if (!m) return false;
  m.data ??= m.c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, m.c.width, m.c.height).data;
  const px = Math.floor((x - b.x) * m.k), py = Math.floor((y - b.y) * m.k);
  if (px < 0 || py < 0 || px >= m.c.width || py >= m.c.height) return false;
  return m.data[(py * m.c.width + px) * 4 + 3] > 60;
}
// #endregion masks

// #region paint
const ripples = [];
let showBoxes = false, lastPress = null;
const scratch = document.createElement('canvas'), sctx = scratch.getContext('2d');
const stage = mount(desk, (ctx, w, h, now) => {
  const L = layout(w), k = ctx.getTransform().a;
  if (wantMasks) { wantMasks = false; buildMasks(ctx, L, k); }
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f6f1e7'; ctx.fillRect(0, 0, w, h);
  // The letters, first to last, so later letters' boxes lie over earlier ones, as their hit regions do.
  L.boxes.forEach((b, i) => {
    put(ctx, b.el, b.x, b.y, b.w, b.h);
    // A press sends a ripple across the letter, clipped to its ink with the mask.
    for (const r of ripples.filter((q) => q.i === i)) {
      const t = (now - r.t) / 700; if (t > 1) continue;
      const m = masks[i]; if (scratch.width !== m.c.width || scratch.height !== m.c.height) { scratch.width = m.c.width; scratch.height = m.c.height; }
      sctx.globalCompositeOperation = 'source-over'; sctx.clearRect(0, 0, scratch.width, scratch.height);
      const g = sctx.createRadialGradient((r.x - b.x) * k, (r.y - b.y) * k, 0, (r.x - b.x) * k, (r.y - b.y) * k, 260 * k * t + 1);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.75, `rgba(255,236,150,${0.9 * (1 - t)})`); g.addColorStop(1, 'rgba(255,236,150,0)');
      sctx.fillStyle = g; sctx.fillRect(0, 0, scratch.width, scratch.height);
      sctx.globalCompositeOperation = 'destination-in'; sctx.drawImage(m.c, 0, 0);
      ctx.drawImage(scratch, b.x, b.y, b.w, b.h);
    }
  });
  if (showBoxes || lastPress) {
    // The boxes the browser would hit test, and which one it would pick at the last press.
    ctx.save(); ctx.lineWidth = 1.5; ctx.font = '11px ui-monospace, Menlo, monospace';
    L.boxes.forEach((b, i) => {
      const boxPick = lastPress && lastPress.box === i, inkPick = lastPress && lastPress.ink === i;
      if (!showBoxes && !boxPick) return;
      ctx.strokeStyle = boxPick ? '#2563eb' : 'rgba(37,99,235,0.35)'; ctx.setLineDash(boxPick ? [] : [4, 3]); ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      if (boxPick) { ctx.fillStyle = '#2563eb'; ctx.fillText(inkPick ? 'box and ink agree' : 'the box says this one', b.x + 4, b.y + b.h - 6); }
    });
    if (lastPress) { ctx.setLineDash([]); ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(lastPress.x, lastPress.y, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // The ring: the link's picture cut into 3 px slices, each turned onto the circle. A source rectangle draw
  // moves the element's whole hit region to the slice, so after the slices the region is parked and the
  // page answers presses on the ring itself.
  const R = L.ring, tw = ring.offsetWidth, th = ring.offsetHeight, span = Math.PI * 2 * 0.94, a0 = -Math.PI / 2 - span / 2;
  // About 230 slices is a lot of draws for every frame of a ripple, so the bent link is drawn once, copied
  // into a plain canvas, and the copy is drawn after that, until a resize or a change of focus.
  const box = Math.ceil(R.r + th + 14), bx = R.cx - box, by = R.cy - box;
  if (wantRing || !ringCache) {
    wantRing = false;
    ctx.save(); ctx.beginPath(); ctx.rect(bx, by, box * 2, box * 2); ctx.clip(); ctx.clearRect(bx, by, box * 2, box * 2);
    ctx.fillStyle = 'rgba(194,65,12,0.07)'; ctx.beginPath(); ctx.arc(R.cx, R.cy, R.r + th / 2 + 10, 0, Math.PI * 2); ctx.arc(R.cx, R.cy, R.r - th / 2 - 10, 0, Math.PI * 2, true); ctx.fill();
    if (ring.matches(':focus-visible')) { ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(R.cx, R.cy, R.r + th / 2 + 10, 0, Math.PI * 2); ctx.stroke(); }
    for (let x = 0; x < tw; x += 3) {
      const a = a0 + ((x + 1.5) / tw) * span;
      ctx.save(); ctx.translate(R.cx, R.cy); ctx.rotate(a + Math.PI / 2); ctx.translate(0, -R.r);
      try { ctx.drawElementImage(ring, x, 0, Math.min(3, tw - x), th, -1.5, -th / 2, Math.min(3, tw - x) + 0.4, th); } catch {}
      ctx.restore();
    }
    ctx.restore();
    ringCache = document.createElement('canvas'); ringCache.width = Math.ceil(box * 2 * k); ringCache.height = ringCache.width;
    ringCache.getContext('2d').drawImage(desk, Math.round(bx * k), Math.round(by * k), ringCache.width, ringCache.height, 0, 0, ringCache.width, ringCache.height);
    park(desk, ring, R.cx, R.cy);
    ctx.fillStyle = '#f6f1e7'; ctx.fillRect(bx, by, box * 2, box * 2);
  }
  ctx.drawImage(ringCache, bx, by, box * 2, box * 2);
  if (ringHot) { ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R.cx, R.cy, R.r + th / 2 + 10, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(R.cx, R.cy, R.r - th / 2 - 10, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#7a6f5e'; ctx.font = '12px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
  ctx.fillText('the middle is not', R.cx, R.cy - 4); ctx.fillText('part of the link', R.cx, R.cy + 12);
  ctx.textAlign = 'start';
  return ripples.some((r) => now - r.t < 700);
});
// #endregion paint

// #region input
// A press goes to the letter whose ink is under it, searched from the top letter down, whatever box the
// browser picked. The browser's own click on the box is cancelled so it can't toggle the wrong letter.
let ringHot = false;
const pt = (e) => { const r = desk.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function onRing(p) {
  const R = layout(desk.clientWidth).ring, d = Math.hypot(p.x - R.cx, p.y - R.cy), th = ring.offsetHeight;
  return d > R.r - th / 2 - 10 && d < R.r + th / 2 + 10;
}
desk.addEventListener('pointerdown', (e) => {
  const p = pt(e), L = layout(desk.clientWidth);
  if (onRing(p)) { ringHot = true; stage.request(); return; }
  const boxPick = L.boxes.findLastIndex((b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h);
  if (boxPick < 0) return;
  let ink = -1; for (let i = L.boxes.length - 1; i >= 0; i--) if (inkAt(i, L.boxes[i], p.x, p.y)) { ink = i; break; }
  lastPress = { x: p.x, y: p.y, box: boxPick, ink };
  stage.request();
}, { capture: true });
desk.addEventListener('click', (e) => {
  const p = pt(e);
  if (e.target.closest?.('.ink-letter') && e.detail !== 0) {
    e.preventDefault(); e.stopPropagation();
    const lp = lastPress; if (!lp) return;
    if (lp.ink < 0) { say.value = `That was paper. The box of “${letters[lp.box].textContent}” is there, but no ink.`; return; }
    toggle(lp.ink, lp.x, lp.y);
    say.value = lp.ink === lp.box ? `“${letters[lp.ink].textContent}”: box and ink agree.` : `“${letters[lp.ink].textContent}” from its ink. The box on top belonged to “${letters[lp.box].textContent}”.`;
  } else if (onRing(p) && e.target === desk) { ring.click(); }
}, { capture: true });
addEventListener('pointerup', () => { if (ringHot) { ringHot = false; stage.request(); } });
function toggle(i, x, y) {
  const el = letters[i], on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', on); ripples.push({ i, x, y, t: performance.now() }); while (ripples.length > 8) ripples.shift();
  stage.request();
}
// The keyboard presses a letter through its own button, with the ripple from its middle.
for (const [i, el] of letters.entries()) el.addEventListener('click', (e) => {
  if (e.detail !== 0) return; const b = layout(desk.clientWidth).boxes[i]; toggle(i, b.x + b.w / 2, b.y + b.h / 2); say.value = `“${el.textContent}” pressed from the keyboard.`;
});
let visits = 0;
ring.addEventListener('click', (e) => { e.preventDefault(); visits++; say.value = `The ring link was followed (${visits}). Every part of the ring is the link, gaps included.`; });
ring.addEventListener('focus', () => { wantRing = true; stage.request(); }); ring.addEventListener('blur', () => { wantRing = true; stage.request(); });
$('ink-boxes').addEventListener('change', (e) => { showBoxes = e.target.checked; stage.request(); });
new ResizeObserver(() => { wantMasks = true; wantRing = true; stage.request(); }).observe(desk);
// #endregion input

if (stage.plain) $('ink-status').textContent = 'Without the API the letters are plain buttons with rectangular targets.';
window.__ink = { layout, letters, ring, get masks() { return masks; }, inkAt, get lastPress() { return lastPress; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<button id="fo" drawable style="all:unset;font:italic 700 120px/1 Georgia,serif;color:#000">o</button><button id="fl" drawable style="all:unset;font:italic 700 120px/1 Georgia,serif;color:#000">l</button>';
const tests = [
  { name: 'The hit region is the whole box: the hole in an "o" still hits the button', expect: 'pass', why: 'Draw a big "o" and hit test the middle of its counter, where there is no ink',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 140), o = f.cv.querySelector('#fo');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(o, 10, 5, o.offsetWidth, o.offsetHeight); });
      await frame(); o.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 10 + o.offsetWidth / 2, r.top + 5 + o.offsetHeight * 0.62);
      return need(hit === o, `At the hole: ${hit?.id || hit?.localName}. The page has to look at the ink itself.`);
    } },
  { name: 'Where two boxes overlap, the box drawn last takes the press, even on the other letter\'s ink', expect: 'pass', why: 'Draw "o" then "l" overlapping its right side, and hit test the overlap on the o\'s ink',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 140), o = f.cv.querySelector('#fo'), l = f.cv.querySelector('#fl');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(o, 10, 5, o.offsetWidth, o.offsetHeight); f.ctx.drawElementImage(l, 10 + o.offsetWidth * 0.6, 5, l.offsetWidth, l.offsetHeight); });
      await frame(); o.toggleAttribute('data-x'); l.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 10 + o.offsetWidth * 0.82, r.top + 5 + o.offsetHeight * 0.6);
      return need(hit === l, `In the overlap: ${hit?.id || hit?.localName}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
