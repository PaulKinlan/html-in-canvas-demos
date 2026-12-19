// A required checkbox you tick by sliding a puzzle piece home. The form, its required checkbox, the postcard
// and the slider are HTML drawn by one 2D canvas. The piece is a second draw of the postcard, clipped to a
// jigsaw path and moved by a native range. The checkbox's click is cancelled until the piece is home.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), form = $('signup'), human = $('human'), scene = $('scene'), slide = $('slide'), hint = $('hint'), send = $('send'), say = $('say'), status = $('status');
const PIECE = 46, EXPIRES = 30000;

// #region model
// closed, open (the panel is showing), done (verified). `open` animates 0 to 1. `shake` is a wrong answer.
const s = { mode: 'closed', open: 0, shake: 0, slot: { x: 0.68, y: 0.38 }, verifiedAt: 0, piece: 0 };
function newSlot() { s.slot = { x: 0.5 + Math.random() * 0.36, y: 0.22 + Math.random() * 0.4 }; slide.value = '0'; }
function openPanel() {
  if (s.mode !== 'closed') return;
  newSlot(); s.mode = 'open'; human.setAttribute('aria-expanded', 'true');
  hint.textContent = 'Slide the piece into the gap';
  say.value = 'Slide the piece into the gap in the picture, with the slider under it.';
  stage.request();
}
// Where the piece is (its left edge in the postcard's own pixels), from the range.
function pieceX(sw) { return 6 + (Number(slide.value) / 1000) * (sw - PIECE - 12); }
function verify() {
  if (s.mode !== 'open') return;
  const sw = scene.offsetWidth, off = pieceX(sw) - s.slot.x * (sw - PIECE);
  if (Math.abs(off) <= 5) {
    s.mode = 'done'; s.verifiedAt = performance.now();
    human.checked = true; human.setAttribute('aria-expanded', 'false');
    hint.textContent = 'Verified';
    say.value = 'Verified. You can send the form now.';
    setTimeout(expire, EXPIRES);
  } else {
    s.shake = 1;
    hint.textContent = off < 0 ? 'Not far enough. Try again' : 'Too far. Try again';
    say.value = hint.textContent + '.';
    setTimeout(() => { if (s.mode === 'open') { slide.value = '0'; stage.request(); } }, 420);
  }
  stage.request();
}
// Like the real thing, a tick doesn't last for ever.
function expire() {
  if (s.mode !== 'done' || performance.now() - s.verifiedAt < EXPIRES - 50) return;
  s.mode = 'closed'; human.checked = false;
  say.value = 'Verification expired. Tick the box again.';
  stage.request();
}
// #endregion model

// #region paint
let lastPaint = 0, sizedFor = '';
// A jigsaw piece: a square with a tab on the right and a tab on top.
function jigsaw(ctx, x, y, w) {
  const t = w * 0.2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.38, y); ctx.arc(x + w / 2, y, t, Math.PI * 0.8, Math.PI * 0.2, false); ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + w * 0.38); ctx.arc(x + w, y + w / 2, t, -Math.PI * 0.3, Math.PI * 0.3, false); ctx.lineTo(x + w, y + w);
  ctx.lineTo(x, y + w); ctx.closePath();
}
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  const target = s.mode === 'open' ? 1 : 0;
  s.open += (target - s.open) * (reducedMotion() ? 1 : 1 - Math.exp(-dt * 14));
  if (Math.abs(target - s.open) < 0.002) s.open = target;
  s.shake = Math.max(0, s.shake - dt * 2.4);
  // The page behind and the form card.
  ctx.fillStyle = '#f3efe8'; ctx.fillRect(0, 0, w, h);
  const cw = Math.min(w - 24, 400), cx = (w - cw) / 2, top = 14;
  const head = $('formhead'), email = $('email'), row = $('humanrow');
  // Sizes follow the card. Set them only when they change: each write lays the form out again.
  const key = cw + 'x' + scene.offsetWidth;
  if (key !== sizedFor) {
    sizedFor = key;
    for (const el of [email, send, row, head]) el.style.width = (cw - 40) + 'px';
    slide.style.width = hint.style.width = scene.offsetWidth + 'px';
  }
  const panelH = (scene.offsetHeight + slide.offsetHeight + hint.offsetHeight + 34) * s.open;
  const cardH = 20 + head.offsetHeight + 12 + email.offsetHeight + 12 + row.offsetHeight + panelH + 14 + send.offsetHeight + 20;
  ctx.save(); ctx.shadowColor = 'rgba(60,40,20,0.14)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(cx, top, cw, cardH, 18); ctx.fill(); ctx.restore();
  let y = top + 20;
  put(ctx, head, cx + 20, y); y += head.offsetHeight + 12;
  put(ctx, email, cx + 20, y, cw - 40, email.offsetHeight); y += email.offsetHeight + 12;
  put(ctx, row, cx + 20, y, row.offsetWidth, row.offsetHeight); y += row.offsetHeight;
  // The puzzle panel opens under the checkbox.
  if (s.open > 0.01) {
    ctx.save();
    ctx.beginPath(); ctx.rect(cx, y, cw, panelH); ctx.clip();
    const py = y + 14 - (1 - s.open) * 30, sw = scene.offsetWidth, sh = scene.offsetHeight, sx = cx + (cw - sw) / 2;
    ctx.globalAlpha = s.open;
    put(ctx, scene, sx, py, sw, sh);
    // The gap: the same square darkened, with a light edge.
    const gx = sx + s.slot.x * (sw - PIECE), gy = py + s.slot.y * (sh - PIECE);
    ctx.save(); jigsaw(ctx, gx, gy, PIECE); ctx.fillStyle = 'rgba(10,14,30,0.55)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    // The piece: the postcard drawn again, clipped to the piece's shape at the gap, then moved along.
    const shake = Math.sin(s.shake * 26) * 7 * s.shake, px = sx + pieceX(sw) + shake, dx = px - gx;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
    jigsaw(ctx, px, gy, PIECE); ctx.fillStyle = '#000'; ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(dx, 0); jigsaw(ctx, gx, gy, PIECE); ctx.clip();
    put(ctx, scene, sx, py, sw, sh);
    ctx.restore();
    ctx.save(); jigsaw(ctx, px, gy, PIECE); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    put(ctx, slide, sx, py + sh + 10, sw, slide.offsetHeight);
    put(ctx, hint, sx, py + sh + 14 + slide.offsetHeight, hint.offsetWidth, hint.offsetHeight);
    ctx.restore();
  } else { park(bench, scene); park(bench, slide); park(bench, hint); }
  y += panelH + 14;
  put(ctx, send, cx + 20, y, cw - 40, send.offsetHeight);
  return s.open !== target || s.shake > 0;
});
// #endregion paint

// #region input
// The checkbox can't be ticked by hand: its click is cancelled and opens the puzzle instead.
human.addEventListener('click', (e) => {
  if (s.mode === 'done') return;                         // unticking a verified box is allowed
  e.preventDefault();
  if (s.mode === 'closed') openPanel(); else { s.mode = 'closed'; human.setAttribute('aria-expanded', 'false'); stage.request(); }
});
human.addEventListener('change', () => { if (!human.checked && s.mode === 'done') { s.mode = 'closed'; stage.request(); } });
slide.addEventListener('input', () => { s.shake = 0; stage.request(); });
// A pointer lets go: check. The keys: check on Enter, or when the keys have been still for a second.
let pressed = false, still = 0;
slide.addEventListener('pointerdown', () => { pressed = true; });
slide.addEventListener('pointerup', () => { if (pressed) { pressed = false; verify(); } });
slide.addEventListener('keydown', (e) => {
  clearTimeout(still);
  if (e.key === 'Enter') { e.preventDefault(); verify(); return; }
  still = setTimeout(verify, 1000);
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  say.value = form.checkValidity() ? `Sent. Welcome, ${$('email').value}.` : (human.validity.valueMissing ? 'Tick the box first: slide the piece into the gap.' : 'Check your email address.');
});
// #endregion input

if (stage.plain) { status.textContent = 'Without the API this is a plain form. The checkbox ticks normally.'; }
window.__captcha = { s, slide, verify, pieceX, scene };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
function readCopy(cv) {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0);
  const k = cv.width / cv.clientWidth;
  return (x, y) => g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
}
const tests = [
  { name: 'A draw clipped to a jigsaw path puts nothing outside the path', expect: 'pass', why: 'Draw a solid red div clipped to a 46 px piece; read a point in the tab, in the square, and just outside the square without a tab',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div id="fd" drawable style="width:120px;height:120px;background:#f00"></div>', 140, 140), d = f.cv.querySelector('#fd');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.save(); jigsaw(f.ctx, 40, 40, PIECE); f.ctx.clip(); f.ctx.drawElementImage(d, 0, 0, 120, 120); f.ctx.restore(); });
      await frame();
      const at = readCopy(f.cv), tab = at(40 + PIECE + 6, 40 + PIECE / 2), inside = at(60, 70), outside = at(40 + PIECE + 6, 40 + PIECE - 3);
      return need(tab[3] > 200 && inside[3] > 200 && outside[3] < 20, `Alpha in the right tab: ${tab[3]}. In the square: ${inside[3]}. Beside the square below the tab: ${outside[3]}.`);
    } },
  { name: 'A required checkbox whose click is cancelled keeps the form invalid', expect: 'pass', why: 'Click a required checkbox whose click listener calls preventDefault(), then read checked and checkValidity()',
    run: async () => {
      const fm = document.createElement('form'); fm.innerHTML = '<input type="checkbox" required>'; testStage().append(fm);
      const cb = fm.firstChild; cb.addEventListener('click', (e) => e.preventDefault());
      cb.click(); const after = cb.checked, valid = fm.checkValidity();
      cb.checked = true; const later = fm.checkValidity();
      fm.remove();
      return need(!after && !valid && later, `After the click: checked ${after}, form valid ${valid}. Set from script: form valid ${later}.`);
    } },
  { name: 'The piece and the gap show the same pixels when the piece is home', expect: 'pass', why: 'Draw a striped div, then the same div clipped to a piece at the same place; compare the two draws pixel by pixel in the square',
    run: async () => {
      const html = '<div id="fs" drawable style="width:120px;height:120px;background:repeating-linear-gradient(45deg,#036 0 6px,#fc0 6px 12px)"></div>';
      const a = fixtureCanvas(testStage(), html, 140, 140), b = fixtureCanvas(testStage(), html, 140, 140);
      const da = a.cv.querySelector('#fs'), db = b.cv.querySelector('#fs');
      await frame(); await frame();
      await paintOnce(a.cv, () => { a.ctx.reset(); a.ctx.drawElementImage(da, 0, 0, 120, 120); });
      await paintOnce(b.cv, () => { b.ctx.reset(); b.ctx.save(); jigsaw(b.ctx, 30, 30, PIECE); b.ctx.clip(); b.ctx.drawElementImage(db, 0, 0, 120, 120); b.ctx.restore(); });
      await frame();
      const ra = readCopy(a.cv), rb = readCopy(b.cv);
      let diff = 0, n = 0;
      for (let y = 40; y < 30 + PIECE - 6; y += 3) for (let x = 36; x < 30 + PIECE - 6; x += 3) { const p = ra(x, y), q = rb(x, y); diff += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); n++; }
      return need(diff / n < 6, `Mean difference over ${n} points: ${(diff / n).toFixed(1)} of 765.`);
    } },
];
runTests($('tests'), supported ? tests : []);
