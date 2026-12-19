// A tip receipt that throws banknotes. The receipt and two banknote faces are HTML drawn by a 2D canvas. The
// faces are drawn once each into a corner, copied into a plain canvas, and every flying note is a drawImage()
// of that copy, squashed sideways as it turns so it shows its front or its back.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), card = $('receipt'), front = $('note-front'), back = $('note-back'), amount = $('amount'), again = $('again'), say = $('say'), status = $('status');
const G = 900, MAXN = 80;

// #region notes
// Each flying note: place, velocity, turn about its long axis (flip) and about the screen (spin), a flutter phase.
let notes = [], sprite = document.createElement('canvas'), sctx = sprite.getContext('2d'), spriteKey = '';
function toss(n) {
  const b = layout.btn;
  for (let i = 0; i < n; i++) {
    if (notes.length >= MAXN) notes.shift();
    notes.push({
      x: b.x + Math.random() * b.w, y: b.y, vx: (Math.random() - 0.5) * 420, vy: -520 - Math.random() * 380,
      flip: Math.random() * Math.PI * 2, vflip: (Math.random() - 0.5) * 16, spin: (Math.random() - 0.5) * 1.2, vspin: (Math.random() - 0.5) * 5,
      ph: Math.random() * 6, rest: false, life: 0,
    });
  }
}
function step(n, dt, floor) {
  if (n.rest) { n.life += dt; return n.life < 6; }
  // Gravity, air drag that grows as the note turns flat to the fall, and a sideways flutter.
  const flat = Math.abs(Math.cos(n.flip));
  n.vy += G * dt; n.vy *= Math.exp(-dt * (0.6 + flat * 2.4)); n.vx *= Math.exp(-dt * 1.2);
  n.ph += dt * 6; n.x += (n.vx + Math.sin(n.ph) * 60 * flat) * dt; n.y += n.vy * dt;
  n.flip += n.vflip * dt; n.spin += n.vspin * dt;
  if (n.y > floor) { n.y = floor - Math.random() * 6; n.rest = true; n.flip = Math.random() < 0.5 ? 0 : Math.PI; n.vspin = 0; }
  return true;
}
// #endregion notes

// #region paint
let layout = null, lastPaint = 0, run = null;
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  const dpr = bench.width / bench.clientWidth || 1, nw = front.offsetWidth, nh = front.offsetHeight;
  // 1. The two faces, drawn once into the corner and copied into the sprite canvas, when they've changed.
  const key = amount.value + '/' + dpr + '/' + nw;
  if (key !== spriteKey) {
    sprite.width = Math.ceil(nw * dpr * 2 + 2); sprite.height = Math.ceil(nh * dpr);
    ctx.clearRect(0, 0, nw * 2 + 4, nh + 2);
    if (put(ctx, front, 0, 0, nw, nh) && put(ctx, back, nw + 2, 0, nw, nh)) {
      sctx.clearRect(0, 0, sprite.width, sprite.height);
      sctx.drawImage(bench, 0, 0, nw * dpr, nh * dpr, 0, 0, nw * dpr, nh * dpr);
      sctx.drawImage(bench, (nw + 2) * dpr, 0, nw * dpr, nh * dpr, nw * dpr + 2, 0, nw * dpr, nh * dpr);
      spriteKey = key;
    }
    park(bench, front); park(bench, back);
  }
  // 2. The counter and the receipt, over the corner.
  ctx.fillStyle = '#efeae1'; ctx.fillRect(0, 0, w, h);
  const cw = card.offsetWidth, ch = card.offsetHeight, cx = Math.round((w - cw) / 2), cy = 18;
  ctx.save(); ctx.shadowColor = 'rgba(40,30,20,0.16)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 16); ctx.fill(); ctx.restore();
  put(ctx, card, cx, cy, cw, ch);
  layout = { btn: { x: cx + again.offsetLeft, y: cy + again.offsetTop, w: again.offsetWidth } };
  // 3. The notes, as copies of the sprite.
  const floor = h - 14;
  notes = notes.filter((n) => step(n, reducedMotion() ? 1 : dt, floor));
  for (const n of notes) {
    const c = Math.cos(n.flip), face = c >= 0 ? 0 : 1;
    ctx.save();
    ctx.globalAlpha = n.rest ? clamp(1 - (n.life - 4) / 2) : 1;
    ctx.translate(n.x, n.y); ctx.rotate(n.spin); ctx.scale(Math.max(0.06, Math.abs(c)), 1);
    ctx.drawImage(sprite, face * (nw * dpr + 2), 0, nw * dpr, nh * dpr, -nw / 2, -nh / 2, nw, nh);
    ctx.restore();
  }
  if (run) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; if (!notes.some((n) => !n.rest)) end(); }
  return notes.length > 0;
});
// #endregion paint

// #region input
const VALUE = { 5: '£5', 10: '£10', 20: '£20' };
function update() {
  const v = amount.value;
  for (const el of [front, back]) el.dataset.value = v;
  $('note-amt').textContent = VALUE[v]; $('back-amt').textContent = VALUE[v];
  $('total').value = VALUE[v];
  stage.request();
}
amount.addEventListener('change', () => { update(); say.value = `Amount ${VALUE[amount.value]}.`; });
again.addEventListener('click', () => {
  if (!layout) return;
  const n = Number(amount.value) / 5 * 3 + 3;
  toss(reducedMotion() ? 0 : n); begin();
  say.value = `Sent another ${VALUE[amount.value]} to @maker, with your note.`;
  stage.request();
});
$('share').addEventListener('click', () => { say.value = 'Receipt link copied.'; navigator.clipboard?.writeText(location.href).catch(() => {}); });
// #endregion input

function begin() { const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0 }; }
function end() {
  if (!run) return;
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last toss: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms.`;
    window.__gfx?.report?.('note-toss', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap) });
  }
  run = null;
}
update();
if (stage.plain) status.textContent = 'Without the API the receipt is plain HTML and the button still sends another tip.';
window.__toss = { get notes() { return notes; }, toss, sprite };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const NOTE = '<div id="fn" drawable style="width:80px;height:40px;background:linear-gradient(90deg,#2a6,#fc3);font:700 16px monospace;color:#123;display:grid;place-items:center">£5</div>';
const tests = [
  { name: 'A copy into a plain canvas matches the drawn element', expect: 'pass', why: 'Draw a note, copy it with drawImage() into a plain canvas, draw the copy beside it, and compare the two pixel by pixel',
    run: async () => {
      const f = fixtureCanvas(testStage(), NOTE, 200, 50), el = f.cv.querySelector('#fn');
      await frame(); await frame();
      const dpr = f.cv.width / f.cv.clientWidth || 1, sp = document.createElement('canvas'); sp.width = 80 * dpr; sp.height = 40 * dpr;
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 0, 0, 80, 40); sp.getContext('2d').drawImage(f.cv, 0, 0, 80 * dpr, 40 * dpr, 0, 0, 80 * dpr, 40 * dpr); f.ctx.drawImage(sp, 0, 0, 80 * dpr, 40 * dpr, 100, 0, 80, 40); });
      await frame();
      const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const a = g.getImageData(0, 0, 80 * dpr, 40 * dpr).data, b = g.getImageData(100 * dpr, 0, 80 * dpr, 40 * dpr).data;
      let diff = 0; for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - b[i]);
      return need(diff / a.length < 1, `Mean difference per channel: ${(diff / a.length).toFixed(2)} of 255.`);
    } },
];
runTests($('tests'), supported ? tests : []);
