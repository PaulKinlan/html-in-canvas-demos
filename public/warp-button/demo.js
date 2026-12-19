// A hold-to-jump button that fills with hyperspace. The booking card is HTML drawn once per frame by a 2D
// canvas. While the button is held, its area of the canvas is copied into a plain canvas and drawn back
// several times at growing scales with 'lighter', which smears the label outwards. Stars stream past and a
// halo spins round the pill. At full charge the card itself is pulled through the jump.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), deck = $('deck'), jump = $('jump'), charge = $('charge'), dest = $('dest'), say = $('say'), status = $('status');
const FILL_S = 1.6, DRAIN_S = 0.5, JUMP_MS = 1100, COPIES = 8;

// #region stars
// A fixed field of stars, each with a depth. They fly from the button's centre towards the viewer, faster
// as the charge rises.
const stars = Array.from({ length: 180 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), z: Math.random() }));
const s = { charge: 0, held: false, jumpAt: 0, last: 0 };
// #endregion stars

// #region copy
// One plain canvas, never drawable, holds a copy of part of the bench canvas from this same paint.
const copy = document.createElement('canvas'), cctx = copy.getContext('2d');
function grab(ctx, x, y, w, h) {
  const k = bench.width / bench.clientWidth;
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  if (copy.width !== W || copy.height !== H) { copy.width = W; copy.height = H; } else cctx.clearRect(0, 0, W, H);
  cctx.drawImage(bench, Math.round(x * k), Math.round(y * k), W, H, 0, 0, W, H);
}
function smear(ctx, x, y, w, h, amount, alpha) {
  // The copy drawn COPIES times, each a little bigger, about the same centre.
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 1; i <= COPIES; i++) {
    const sc = 1 + (i / COPIES) * amount;
    ctx.globalAlpha = alpha * (1 - i / (COPIES + 1));
    ctx.drawImage(copy, x + w / 2 - (w * sc) / 2, y + h / 2 - (h * sc) / 2, w * sc, h * sc);
  }
  ctx.restore();
}
// #endregion copy

// #region paint
const stage = mount(bench, (ctx, w, h, now) => {
  const dt = s.last ? (now - s.last) / 1000 : 0; s.last = now;
  const jumping = s.jumpAt ? clamp((now - s.jumpAt) / JUMP_MS) : 0;
  if (!s.jumpAt) s.charge = clamp(s.charge + (s.held ? dt / FILL_S : -dt / DRAIN_S));
  if (s.charge >= 1 && !s.jumpAt) startJump(now);
  charge.value = s.charge;
  const c = s.jumpAt ? 1 : s.charge, ease = c * c;
  const dw = deck.offsetWidth, dh = deck.offsetHeight, dx = Math.round((w - dw) / 2), dy = Math.round((h - dh) / 2);
  const bx = dx + jump.offsetLeft, by = dy + jump.offsetTop, bw = jump.offsetWidth, bh = jump.offsetHeight;
  const cx = bx + bw / 2, cy = by + bh / 2;

  // Space, and stars streaming from the button.
  ctx.fillStyle = '#05060d'; ctx.fillRect(0, 0, w, h);
  const speed = reducedMotion() ? 0 : 0.05 + ease * 1.8 + jumping * 3;
  ctx.lineCap = 'round';
  for (const st of stars) {
    st.z -= speed * dt; if (st.z <= 0.02) { st.z = 1; st.a = Math.random() * Math.PI * 2; st.r = Math.random(); }
    const reach = Math.hypot(w, h) * 0.6, d = (st.r * 0.9 + 0.1) * reach / (st.z * 4 + 0.2), tail = d * (1 - Math.min(1, speed * 0.25));
    const x1 = cx + Math.cos(st.a) * d, y1 = cy + Math.sin(st.a) * d, x0 = cx + Math.cos(st.a) * tail, y0 = cy + Math.sin(st.a) * tail;
    ctx.strokeStyle = `rgba(${170 + 60 * ease | 0},${200 + 40 * ease | 0},255,${clamp(1.2 - st.z)})`;
    ctx.lineWidth = 1 + (1 - st.z) * 1.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 + 0.1, y1); ctx.stroke();
  }

  // The card, drawn once. During the jump it's scaled up and faded, and a smear of it follows.
  if (jumping > 0) {
    const sc = 1 + jumping * jumping * 2.5, a = 1 - jumping;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    put(ctx, deck, dx, dy, dw, dh); ctx.restore();
    grab(ctx, 0, 0, w, h); smear(ctx, 0, 0, w, h, 0.6 * jumping, 0.35 * a);
    ctx.fillStyle = `rgba(200,225,255,${Math.max(0, 0.9 - jumping * 3)})`; ctx.fillRect(0, 0, w, h);   // the flash
    if (jumping >= 1) arrive();
  } else {
    put(ctx, deck, dx, dy, dw, dh);
    if (c > 0) {
      // Inside the pill: dark, a tunnel of streaks, then the label smeared outwards.
      grab(ctx, bx, by, bw, bh);
      ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.clip();
      ctx.fillStyle = `rgba(8,10,30,${0.85 * Math.min(1, c * 3)})`; ctx.fillRect(bx, by, bw, bh);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) {
        const a = i * 2.39996 + now / 900, len = (bw / 2) * (0.3 + ((i * 37 + now / (6 - 5 * ease)) % 100) / 100);
        ctx.strokeStyle = `rgba(120,170,255,${0.5 * ease})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * len * 0.3, cy + Math.sin(a) * len * 0.15); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.5); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(copy, bx, by, bw, bh);
      smear(ctx, bx, by, bw, bh, 0.15 + ease * 0.9, 0.3 + ease * 0.35);
      ctx.restore();
      ctx.strokeStyle = `rgba(160,200,255,${0.4 + ease * 0.6})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.stroke();
    }
  }
  // The halo: swirling arcs round the pill, wider and brighter with the charge, lighting the card too.
  if (c > 0 && jumping === 0) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const r = bw * 0.55 + i * 6 * (0.4 + ease), a0 = now / (500 - 300 * ease) + i * 1.7;
      ctx.strokeStyle = `rgba(${90 + i * 8},${140 + i * 5},255,${0.22 * ease * (1 - i / 14)})`; ctx.lineWidth = 3 + i * 0.6;
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * (bh / bw + 0.35), 0, a0, a0 + 1.4 + ease * 2); ctx.stroke();
    }
    ctx.restore();
  }

  return true;                                          // the stars always drift
});
// #endregion paint

// #region input
// Hold by pointer or by Space/Enter. A quick click only says to hold.
const PLACES = ['Lyra Station', 'Kepler Dock', 'Vega Orbital', 'Tau Ceti Gate'];
function hold(on) { if (s.jumpAt) return; s.held = on; if (on) navigator.vibrate?.(10); stage.request(); }
jump.addEventListener('pointerdown', (e) => { if (e.button === 0) hold(true); });
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) jump.addEventListener(t, () => hold(false));
jump.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(true); } });
jump.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') hold(false); });
jump.addEventListener('click', (e) => { e.preventDefault(); if (!s.jumpAt && s.charge < 0.2) say.value = 'Hold the button to charge the drive.'; });
jump.addEventListener('contextmenu', (e) => e.preventDefault());
function startJump(now) {
  s.jumpAt = now; s.held = false; navigator.vibrate?.([30, 40, 80]);
  say.value = `Jumping to ${dest.value} with ${$('crew').value} aboard.`;
}
function arrive() {
  s.jumpAt = 0; s.charge = 0;
  const here = dest.value, i = PLACES.indexOf(here);
  $('from').textContent = here;
  dest.value = PLACES[(i + 1) % PLACES.length];
  say.value = `Arrived at ${here}. Next stop: ${dest.value}.`;
}
// #endregion input

if (stage.plain) status.textContent = 'Without the API the card is plain HTML. Holding the button does nothing.';
window.__warp = { s };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<button id="fb" drawable style="all:revert;display:block;width:80px;height:40px;border:0;border-radius:20px;background:#2050ff;color:#fff">Go<progress id="fp" value="1" max="1" style="display:block;width:60px;height:6px;accent-color:#ff2020"></progress></button>';
const tests = [
  { name: 'Copies of the drawn button, scaled up with drawImage(), take no hit', expect: 'pass', why: 'Draw an 80 px button once, copy its area and draw the copy 3 times larger round it, then hit test inside the copy and outside the button',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 280, 160), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      await paintOnce(f.cv, () => {
        const k = f.cv.width / 280, c = document.createElement('canvas'); c.width = 80 * k; c.height = 40 * k;
        f.ctx.reset(); f.ctx.drawElementImage(b, 100, 60, 80, 40);
        c.getContext('2d').drawImage(f.cv, 100 * k, 60 * k, 80 * k, 40 * k, 0, 0, 80 * k, 40 * k);
        f.ctx.drawImage(c, 20, 20, 240, 120);
      });
      await frame(); b.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), inCopy = document.elementFromPoint(r.left + 40, r.top + 30), inButton = document.elementFromPoint(r.left + 140, r.top + 80);
      return need(inCopy !== b && (inButton === b || b.contains(inButton)), `Inside the big copy, outside the button: ${name(inCopy)}. On the button: ${name(inButton)}.`);
    } },
  { name: 'A progress bar inside a button is part of the button\'s picture', expect: 'pass', why: 'Draw the button with a full red progress bar in it and read one pixel of the bar from a copy',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 280, 160), b = f.cv.querySelector('#fb'), p = f.cv.querySelector('#fp');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(b, 0, 0, 80, 40); });
      await frame();
      const k = f.cv.width / 280, c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const br = b.getBoundingClientRect(), pr = p.getBoundingClientRect(), px = Math.round((pr.left - br.left + 30) * k), py = Math.round((pr.top - br.top + 3) * k), d = g.getImageData(px, py, 1, 1).data;
      return need(d[0] > 150 && d[2] < 120, `Pixel in the bar: rgb(${d[0]}, ${d[1]}, ${d[2]}).`);
    } },
];
runTests($('tests'), supported ? tests : []);
