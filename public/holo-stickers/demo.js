// Stickers made of buttons that peel off and stick back down. Each sticker is a <button> drawn by a 2D canvas.
// Grabbing near its edge starts a peel: the fold line is halfway between where you grabbed and where the
// pointer is now. The part past the fold is drawn as the sticker's white backing, reflected across the line.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), say = $('say'), status = $('status');
const EDGE = 20;                                             // how close to the edge a grab starts a peel

// #region model
// Each sticker has a place (x, y: its centre), a turn, a z order, and a peel: the grab point g and the
// pull point p, both in the sticker's own coordinates. `lift` is 0 flat to 1 off the lid.
const stickers = [...bench.querySelectorAll('.sticker')].map((el, i) => ({
  el, i, z: i, shape: el.dataset.shape, holo: el.hasAttribute('data-holo'), clear: el.hasAttribute('data-clear'),
  x: Number(el.dataset.x), y: Number(el.dataset.y), turn: Number(el.dataset.turn) * Math.PI / 180,
  g: null, p: null, lift: 0, held: false, back: 0,
}));
let light = { x: 0.3, y: 0.2 };                              // where the light is, for the holo shine
const local = (s, x, y) => {                                 // canvas point to the sticker's own coordinates
  const w = s.el.offsetWidth, h = s.el.offsetHeight, c = Math.cos(-s.turn), n = Math.sin(-s.turn), dx = x - s.x, dy = y - s.y;
  return { x: dx * c - dy * n + w / 2, y: dx * n + dy * c + h / 2 };
};
// How far the peel has gone: 1 when the fold line has passed the far side of the sticker.
function peeled(s) {
  if (!s.g || !s.p) return 0;
  const dx = s.p.x - s.g.x, dy = s.p.y - s.g.y, d = Math.hypot(dx, dy);
  if (d < 1) return 0;
  const nx = dx / d, ny = dy / d, w = s.el.offsetWidth, h = s.el.offsetHeight;
  const far = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => (x - s.g.x) * nx + (y - s.g.y) * ny));
  return clamp((d / 2) / Math.max(far, 1));
}
function toTop(s) { const top = Math.max(...stickers.map((t) => t.z)); if (s.z !== top) { s.z = top + 1; } }
// #endregion model

// #region paint
function shape(ctx, s, w, h) {
  ctx.beginPath();
  if (s.shape === 'circle') ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else ctx.roundRect(0, 0, w, h, s.shape === 'pill' ? h / 2 : 14);
}
// A half-plane as a big polygon: the side of the line through m, normal n, that n points to.
function halfPlane(ctx, m, n) {
  const tx = -n.y, ty = n.x, L = 4000;
  ctx.beginPath();
  ctx.moveTo(m.x + tx * L, m.y + ty * L); ctx.lineTo(m.x + tx * L + n.x * L, m.y + ty * L + n.y * L);
  ctx.lineTo(m.x - tx * L + n.x * L, m.y - ty * L + n.y * L); ctx.lineTo(m.x - tx * L, m.y - ty * L); ctx.closePath();
}
// Reflection across the line through m with unit normal n: X - 2((X - m).n) n.
export function reflect(m, n) {
  const k = 2 * (m.x * n.x + m.y * n.y);
  return new DOMMatrix([1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.y, 1 - 2 * n.y * n.y, k * n.x, k * n.y]);
}
function holo(ctx, s, w, h) {
  // A rainbow sheen whose centre moves with the light and the sticker's turn.
  const cx = w * (0.5 + (light.x - 0.5) * 1.4) , cy = h * (0.5 + (light.y - 0.5) * 1.4);
  const g = ctx.createConicGradient(s.turn * 2 + light.x * 4, cx, cy);
  ['#ff5ec4', '#ffe45e', '#5effa0', '#5ed0ff', '#b05eff', '#ff5ec4'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
  ctx.save(); shape(ctx, s, w, h); ctx.clip();
  ctx.globalCompositeOperation = 'color-dodge'; ctx.globalAlpha = 0.45; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.35;
  const band = ctx.createLinearGradient(w * (light.x - 0.3), 0, w * (light.x + 0.3), h);
  band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,0.9)'); band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band; ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
function drawSticker(ctx, s) {
  const w = s.el.offsetWidth, h = s.el.offsetHeight, k = peeled(s), lift = s.lift;
  ctx.save();
  ctx.translate(s.x, s.y + (s.held ? -lift * 6 : 0)); ctx.rotate(s.turn); ctx.scale(1 + lift * 0.06, 1 + lift * 0.06); ctx.translate(-w / 2, -h / 2);
  // The shadow: tight when flat, wide and soft when held.
  ctx.save();
  ctx.shadowColor = `rgba(20,15,30,${0.28 + lift * 0.2})`; ctx.shadowBlur = 3 + lift * 22; ctx.shadowOffsetY = 1 + lift * 14;
  if (!s.g || k <= 0) { shape(ctx, s, w, h); ctx.fillStyle = s.clear ? 'rgba(255,255,255,0.25)' : '#fff'; ctx.fill(); }
  ctx.restore();
  if (!s.g || k <= 0) {
    put(ctx, s.el, 0, 0, w, h);
    if (s.holo) holo(ctx, s, w, h);
  } else {
    const dx = s.p.x - s.g.x, dy = s.p.y - s.g.y, d = Math.hypot(dx, dy), n = { x: dx / d, y: dy / d };
    const m = { x: (s.g.x + s.p.x) / 2, y: (s.g.y + s.p.y) / 2 };
    // The part still stuck down: the sticker on the far side of the fold.
    ctx.save(); halfPlane(ctx, m, n); ctx.clip();
    ctx.save(); ctx.shadowColor = 'rgba(20,15,30,0.28)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1; shape(ctx, s, w, h); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
    put(ctx, s.el, 0, 0, w, h);
    if (s.holo) holo(ctx, s, w, h);
    // Where the sticker has come away, the lid shows a faint mark.
    ctx.restore();
    ctx.save(); halfPlane(ctx, m, { x: -n.x, y: -n.y }); ctx.clip(); shape(ctx, s, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill(); ctx.restore();
    // The flap: the grabbed part reflected across the fold, showing the white backing.
    ctx.save();
    ctx.setTransform(ctx.getTransform().multiply(reflect(m, n)));
    halfPlane(ctx, m, { x: -n.x, y: -n.y }); ctx.clip();
    ctx.save(); ctx.shadowColor = 'rgba(20,15,30,0.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetX = n.x * -4; ctx.shadowOffsetY = 6;
    shape(ctx, s, w, h); ctx.fillStyle = '#f7f5f0'; ctx.fill(); ctx.restore();
    // The print shows through the backing a little, mirrored.
    ctx.globalAlpha = 0.08; put(ctx, s.el, 0, 0, w, h); ctx.globalAlpha = 1;
    // Shade the flap darker near the fold, like a curl.
    const sh = ctx.createLinearGradient(m.x, m.y, m.x - n.x * 40, m.y - n.y * 40);
    sh.addColorStop(0, 'rgba(0,0,0,0.22)'); sh.addColorStop(0.35, 'rgba(0,0,0,0.04)'); sh.addColorStop(1, 'rgba(255,255,255,0.15)');
    shape(ctx, s, w, h); ctx.fillStyle = sh; ctx.fill();
    ctx.restore();
    // The button's hit box goes over the whole sticker, so the drag that started on it carries on.
    ctx.save(); ctx.globalAlpha = 0; put(ctx, s.el, 0, 0, w, h); ctx.restore();
  }
  if (s.el.matches(':focus-visible')) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]); shape(ctx, s, w, h); ctx.stroke(); }
  ctx.restore();
}
let lastPaint = 0;
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  // The lid: brushed aluminium.
  const lid = ctx.createLinearGradient(0, 0, w, h);
  lid.addColorStop(0, '#c9ccd2'); lid.addColorStop(0.5, '#e4e6ea'); lid.addColorStop(1, '#b9bcc3');
  ctx.fillStyle = lid; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; for (let x = 0; x < w; x += 2) ctx.fillRect(x, 0, 1, h);
  let again = false;
  for (const s of stickers) {
    // A let-go peel springs back flat; a lift settles.
    if (!s.held && s.g) { s.p.x += (s.g.x - s.p.x) * (1 - Math.exp(-dt * 16)); s.p.y += (s.g.y - s.p.y) * (1 - Math.exp(-dt * 16)); if (Math.hypot(s.p.x - s.g.x, s.p.y - s.g.y) < 0.5) s.g = s.p = null; again = true; }
    const target = s.held && s.mode === 'lift' ? 1 : 0;
    s.lift += (target - s.lift) * (reducedMotion() ? 1 : 1 - Math.exp(-dt * 14));
    if (Math.abs(target - s.lift) > 0.003) again = true; else s.lift = target;
  }
  for (const s of [...stickers].sort((a, b) => a.z - b.z)) drawSticker(ctx, s);
  return again;
});
// #endregion paint

// #region input
let drag = null;
const at = (e) => { const b = bench.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
bench.addEventListener('pointermove', (e) => {
  const p = at(e); light = { x: clamp(p.x / bench.clientWidth), y: clamp(p.y / bench.clientHeight) };
  if (!drag || drag.id !== e.pointerId) { if (stickers.some((s) => s.holo)) stage.request(); return; }
  const s = drag.s;
  if (s.mode === 'peel') {
    s.p = local(s, p.x, p.y);
    if (peeled(s) > 0.62) {                                  // far enough: it comes off
      s.mode = 'lift'; s.g = s.p = null; drag.off = { x: s.x - p.x, y: s.y - p.y };
      say.value = `${s.el.getAttribute('aria-label')} is off. Move it and let go to stick it down.`;
    }
  } else if (s.mode === 'lift') { s.x = p.x + drag.off.x; s.y = p.y + drag.off.y; }
  stage.request();
});
for (const s of stickers) {
  s.el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    s.el.setPointerCapture?.(e.pointerId);
    const p = at(e), q = local(s, p.x, p.y), w = s.el.offsetWidth, h = s.el.offsetHeight;
    const edge = Math.min(q.x, q.y, w - q.x, h - q.y) < EDGE;
    toTop(s); s.held = true;
    if (edge) { s.mode = 'peel'; s.g = { x: clamp(q.x, 0, w), y: clamp(q.y, 0, h) }; s.p = { ...s.g }; }
    else { s.mode = 'lift'; s.g = s.p = null; }
    drag = { s, id: e.pointerId, off: { x: s.x - p.x, y: s.y - p.y } };
    stage.request();
  });
  const up = () => {
    if (drag?.s !== s) return;
    if (s.mode === 'lift') say.value = `${s.el.getAttribute('aria-label')} stuck down.`;
    s.held = false; s.mode = null; drag = null;
    s.x = clamp(s.x, 30, bench.clientWidth - 30); s.y = clamp(s.y, 30, bench.clientHeight - 30);
    stage.request();
  };
  s.el.addEventListener('pointerup', up); s.el.addEventListener('pointercancel', up);
  // Keyboard: Enter or Space lifts and sticks, the arrows move a lifted sticker, Escape sticks it where it is.
  s.el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      s.held = !s.held; s.mode = s.held ? 'lift' : null; toTop(s);
      s.el.setAttribute('aria-pressed', String(s.held));
      say.value = s.held ? `${s.el.getAttribute('aria-label')} is off. Arrow keys move it, Enter sticks it down.` : `${s.el.getAttribute('aria-label')} stuck down.`;
    } else if (s.held && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 30 : 10;
      s.x = clamp(s.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0), 30, bench.clientWidth - 30);
      s.y = clamp(s.y + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0), 30, bench.clientHeight - 30);
    } else if (e.key === 'Escape' && s.held) { s.held = false; s.mode = null; s.el.setAttribute('aria-pressed', 'false'); }
    stage.request();
  });
  s.el.addEventListener('focus', () => stage.request()); s.el.addEventListener('blur', () => stage.request());
}
// #endregion input

if (stage.plain) status.textContent = 'Without the API the stickers are plain buttons in a row.';
window.__stickers = { stickers, local, peeled };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
function readCopy(cv) {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0);
  const k = cv.width / cv.clientWidth;
  return (x, y) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data];
}
const FIX = '<button id="fs" drawable style="all:revert;display:block;width:100px;height:100px;border:0;padding:0;background:linear-gradient(90deg,#d00 50%,#00d 50%)"></button>';
const tests = [
  { name: 'An element drawn under a reflection is mirrored', expect: 'pass', why: 'Draw a red-left, blue-right button under the reflection across x = 100 and read its left and right halves',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 120), b = f.cv.querySelector('#fs');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.setTransform(reflect({ x: 100, y: 0 }, { x: 1, y: 0 })); f.ctx.drawElementImage(b, 0, 10, 100, 100); });
      await frame();
      const at = readCopy(f.cv), left = at(125, 60), right = at(175, 60);
      return need(left[2] > 150 && right[0] > 150, `Left half of the mirror: rgb(${left.slice(0, 3)}). Right half: rgb(${right.slice(0, 3)}).`);
    } },
  { name: 'A mirrored draw keeps the hit box on the mirrored picture', expect: 'pass', why: 'Hit test where the reflected button is drawn and where the original would be',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 120), b = f.cv.querySelector('#fs');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.setTransform(reflect({ x: 100, y: 0 }, { x: 1, y: 0 })); f.ctx.drawElementImage(b, 0, 10, 100, 100); });
      await frame(); b.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), mirror = document.elementFromPoint(r.left + 150, r.top + 60), orig = document.elementFromPoint(r.left + 50, r.top + 60);
      return need(mirror === b && orig !== b, `Over the mirror: ${name(mirror)}. Where it would be unmirrored: ${name(orig)}.`);
    } },
  { name: 'A clip to one side of a fold line, then the hit box redrawn whole with no alpha', expect: 'pass', why: 'Draw the button clipped to its right half, then again with no alpha unclipped, and hit test the left half',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 120), b = f.cv.querySelector('#fs');
      await frame(); await frame();
      await paintOnce(f.cv, () => {
        f.ctx.reset(); f.ctx.save(); halfPlane(f.ctx, { x: 60, y: 0 }, { x: 1, y: 0 }); f.ctx.clip(); f.ctx.drawElementImage(b, 10, 10, 100, 100); f.ctx.restore();
        f.ctx.globalAlpha = 0; f.ctx.drawElementImage(b, 10, 10, 100, 100);
      });
      await frame(); b.toggleAttribute('data-x');
      const at = readCopy(f.cv), leftInk = at(30, 60)[3], r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 30, r.top + 60);
      return need(leftInk < 10 && hit === b, `Alpha on the left of the fold: ${leftInk}. Hit there: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
