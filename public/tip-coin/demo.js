// Hold to flip a coin into the tip button. The button, the coin and the charge meter are HTML: a <button>,
// a second <button> for the coin (two faces) and a native <meter> with low, high and optimum. A 2D canvas
// draws them. Hold the tip button to charge, let go to flick the coin; land it in the slot to leave a tip.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), tip = $('tip'), coin = $('coin'), heads = $('heads'), tails = $('tails'), meter = $('charge'), total = $('total'), say = $('say'), status = $('status');
const COINS = [{ name: '50p', value: 0.5, size: 54 }, { name: '£1', value: 1, size: 60 }, { name: '£2', value: 2, size: 66 }];
const G = 2600;                                    // gravity, in CSS pixels a second squared

// #region model
// The coin is at rest on the button, in the air, sinking into the slot, or falling off.
const c = { mode: 'rest', x: 0, y: 0, vx: 0, vy: 0, spin: 0, turn: 0, sink: 0, kind: COINS[1], away: 0 };
let charging = null, tilt = 0, tipped = 0, lastPaint = 0, layout = null, run = null;

function place(w, h) {
  const bw = tip.offsetWidth, bh = tip.offsetHeight;
  const bx = Math.round((w - bw) / 2), by = Math.round(h - bh - 34);
  const slot = $('slot'), sx = bx + slot.offsetLeft + slot.offsetWidth / 2;
  return { w, h, bx, by, bw, bh, rest: { x: bx + 34, y: by - c.kind.size / 2 + 4 }, slot: { x: sx, y: by + slot.offsetTop + 4, half: slot.offsetWidth / 2 + 6 } };
}
// The charge picks the coin and how hard it's flicked. 0.55 to 0.8 is the band the meter calls optimum.
function setCharge(k) {
  meter.value = k;
  const kind = COINS[k < 0.62 ? 0 : k < 0.72 ? 1 : 2];
  if (kind !== c.kind) { c.kind = kind; heads.textContent = kind.name; coin.style.setProperty('--size', kind.size + 'px'); }
}
function flick(k) {
  if (!layout || c.mode !== 'rest') return;
  const L = layout, dy = L.slot.y - L.rest.y;
  const vy = -(380 + 900 * k);
  const v7 = 380 + 900 * 0.68, T7 = (v7 + Math.sqrt(v7 * v7 + 2 * G * dy)) / G;   // flight time of a 0.68 flick
  c.vx = (L.slot.x - L.rest.x) / T7 * (k / 0.68);                 // 0.68 lands in the middle of the slot
  c.vy = vy; c.spin = 14 + 26 * k; c.mode = 'air'; c.turn = 0;
  coin.setAttribute('aria-label', 'Catch the coin');
  begin();
}
function step(dt) {
  const L = layout;
  tilt += ((charging ? -1 : 0) - tilt) * (1 - Math.exp(-dt * (charging ? 10 : 22)));
  if (charging) setCharge(clamp((performance.now() - charging.t0) / 1400));
  switch (c.mode) {
    case 'rest':
      c.x = L.rest.x; c.y = L.rest.y + tilt * -10; c.turn += (Math.round(c.turn / Math.PI) * Math.PI - c.turn) * (1 - Math.exp(-dt * 12));
      return !!charging || Math.abs(tilt) > 0.002;
    case 'air': {
      c.vy += G * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.turn += c.spin * dt;
      // On the way down, at the height of the slot: in, short or long.
      if (c.vy > 0 && c.y >= L.slot.y - 6) {
        const off = c.x - L.slot.x;
        if (Math.abs(off) <= L.slot.half) { c.mode = 'sink'; c.sink = 0; c.x = L.slot.x; }
        else if (c.x < L.bx + L.bw && c.x > L.bx) {
          // It hit the button beside the slot: bounce off.
          c.vy *= -0.38; c.vx = (off > 0 ? 1 : -1) * Math.max(120, Math.abs(c.vx)); c.y = L.slot.y - 6; c.spin *= 0.6; c.mode = 'bounce';
          say.value = off > 0 ? 'Too far. It bounced off the button.' : 'Too short. It bounced off the button.';
        }
      }
      return true;
    }
    case 'bounce':
      c.vy += G * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.turn += c.spin * dt;
      if (c.y > L.h + 80 || c.x < -80 || c.x > L.w + 80) home();
      return true;
    case 'sink':
      c.sink = Math.min(1, c.sink + dt * 3.2); c.turn += (Math.PI / 2 - (c.turn % Math.PI)) * 0.3;
      if (c.sink >= 1) {
        tipped += c.kind.value;
        total.value = '£' + tipped.toFixed(2);
        say.value = `${c.kind.name} in the slot. You've tipped £${tipped.toFixed(2)}.`;
        home();
      }
      return true;
  }
  return false;
}
function home() { c.mode = 'rest'; c.vx = c.vy = 0; c.sink = 0; c.turn = 0; coin.setAttribute('aria-label', 'Flick the coin'); end(); }
// #endregion model

// #region paint
function drawCoin(ctx, L) {
  const face = Math.cos(c.turn), front = face >= 0, el = front ? heads : tails, size = c.kind.size;
  const sy = Math.max(0.04, Math.abs(face));
  // Shadow on the button or the floor, smaller the higher the coin is.
  const floor = c.x > L.bx && c.x < L.bx + L.bw ? L.by + 4 : L.h - 18, lift = clamp((floor - c.y) / 300);
  ctx.fillStyle = `rgba(0,0,0,${0.22 * (1 - lift)})`;
  ctx.beginPath(); ctx.ellipse(c.x, floor, size * 0.45 * (1 - lift * 0.5), 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  if (c.mode === 'sink') { ctx.beginPath(); ctx.rect(0, 0, L.w, L.slot.y); ctx.clip(); }
  const y = c.y + (c.mode === 'sink' ? c.sink * size : 0);
  // The coin's edge: a darker ellipse behind the face, offset by its thickness.
  ctx.fillStyle = '#9b7a1c';
  ctx.beginPath(); ctx.ellipse(c.x, y + 4 * Math.sin(c.turn) * (front ? 1 : -1), size / 2, size / 2 * sy, 0, 0, Math.PI * 2); ctx.fill();
  const m = new DOMMatrix().translate(c.x, y).scale(1, sy).translate(-size / 2, -size / 2);
  ctx.setTransform(ctx.getTransform().multiply(m));
  put(ctx, el, 0, 0, size, size);
  ctx.restore();
  // The coin button takes the press where the face is drawn.
  ctx.save(); ctx.setTransform(ctx.getTransform().multiply(m)); ctx.globalAlpha = 0; put(ctx, coin, 0, 0, size, size); ctx.restore();
  park(bench, front ? tails : heads);
}
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  layout = place(w, h);
  const again = step(reducedMotion() && c.mode !== 'rest' ? 0.05 : dt);
  const L = layout;
  // A felt counter top.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#20343a'); bg.addColorStop(1, '#122025');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  // The meter rides above the button while you hold it.
  if (charging || meter.value > 0) {
    ctx.save(); ctx.globalAlpha = charging ? 1 : 0.5;
    put(ctx, meter, L.bx + (L.bw - meter.offsetWidth) / 2, L.by - 118, meter.offsetWidth, meter.offsetHeight);
    ctx.restore();
  } else park(bench, meter);
  // The button leans back about its right end while you hold it.
  const pivot = { x: L.bx + L.bw, y: L.by + L.bh };
  ctx.save();
  ctx.translate(pivot.x, pivot.y); ctx.rotate(tilt * 0.12); ctx.scale(1 + tilt * 0.02, 1 + tilt * 0.02); ctx.translate(-pivot.x, -pivot.y);
  if (c.mode === 'sink') drawCoin(ctx, L);        // behind the button, so it goes down into the slot
  put(ctx, tip, L.bx, L.by, L.bw, L.bh);
  ctx.restore();
  if (c.mode === 'rest') { const p = new DOMMatrix().translate(pivot.x, pivot.y).rotate(tilt * 0.12 * 180 / Math.PI).translate(-pivot.x, -pivot.y).transformPoint({ x: L.rest.x, y: L.rest.y }); c.x = p.x; c.y = p.y; }
  if (c.mode !== 'sink') drawCoin(ctx, L);
  if (run) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; }
  return again;
});
// #endregion paint

// #region input
// Hold to charge, let go to flick: with a pointer, or with Space or Enter held on the button.
function startCharge(e) { if (charging || c.mode !== 'rest') return; charging = { t0: performance.now(), by: e.type }; setCharge(0); stage.request(); }
function release() {
  if (!charging) return;
  const k = Number(meter.value); charging = null;
  if (k < 0.08) { say.value = 'Hold the button down, then let go.'; meter.value = 0; stage.request(); return; }
  flick(k); setTimeout(() => { if (!charging) meter.value = 0; }, 700); stage.request();
}
tip.addEventListener('pointerdown', (e) => { if (e.button === 0) { tip.setPointerCapture?.(e.pointerId); startCharge(e); } });
tip.addEventListener('pointerup', release);
tip.addEventListener('pointercancel', () => { charging = null; meter.value = 0; stage.request(); });
tip.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); startCharge(e); } });
tip.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
// A click with no press before it (a screen reader, or switch access) flicks with a good charge.
tip.addEventListener('click', (e) => { if (e.detail === 0 && !charging && c.mode === 'rest') { setCharge(0.68); flick(0.68); stage.request(); } });
tip.addEventListener('contextmenu', (e) => e.preventDefault());
coin.addEventListener('click', () => {
  if (c.mode === 'air' || c.mode === 'bounce') { say.value = 'Caught it. No tip that time.'; home(); }
  else if (c.mode === 'rest') { setCharge(0.3); flick(0.3); }
  stage.request();
});
// #endregion input

function begin() { const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0 }; }
function end() {
  if (!run) return;
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last flick: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms.`;
    window.__gfx?.report?.('tip-coin', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap) });
  }
  run = null;
}
if (stage.plain) status.textContent = 'Without the API the button, the coin and the meter are plain HTML. A click on the button still leaves a tip.';
if (stage.plain) tip.addEventListener('click', () => { tipped += 1; total.value = '£' + tipped.toFixed(2); say.value = `£1 tipped. Total £${tipped.toFixed(2)}.`; });
window.__tip = { c, get layout() { return layout; }, flick, setCharge };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
async function coinFixture(m) {
  const f = fixtureCanvas(testStage(), '<button id="fc" drawable style="all:revert;width:60px;height:60px;border-radius:50%;border:0;background:gold"></button>', 200, 120);
  const b = f.cv.querySelector('#fc');
  await frame(); await frame();
  await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(b, -30, -30, 60, 60); r(); }, { once: true }); f.cv.requestPaint(); });
  await frame(); b.toggleAttribute('data-x');
  const at = (x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
  return { f, b, at };
}
const tests = [
  { name: 'A coin drawn edge-on still takes a tap on its thin line', expect: 'pass', why: 'Draw a 60 px button scaled to 4% of its height, and hit test its middle and 6 px above it',
    run: async () => {
      const { b, at } = await coinFixture(new DOMMatrix().translate(100, 60).scale(1, 0.04));
      const mid = at(100, 60), above = at(100, 54);
      return need(mid === b && above !== b, `On the line: ${name(mid)}. 6 px above it: ${name(above)}.`);
    } },
  { name: 'A coin drawn upside down (negative scale) keeps its hit box', expect: 'pass', why: 'Draw the button under scale(1, -0.6) and rotate(25deg), and hit test inside the drawn ellipse',
    run: async () => {
      const m = new DOMMatrix().translate(100, 60).rotate(25).scale(1, -0.6);
      const { b, at } = await coinFixture(m);
      const p = m.transformPoint({ x: 0, y: 20 });
      const inside = at(p.x, p.y), outside = at(100, 105);
      return need(inside === b && outside !== b, `Inside the drawn coin: ${name(inside)}. Below it: ${name(outside)}.`);
    } },
  { name: 'A native meter shows a different colour in its optimum band', expect: 'pass', why: 'Draw <meter low=0.4 high=0.8 optimum=0.68> at 0.2 and at 0.7, copy each with drawImage() and compare the middle of the bar',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<meter id="fm" drawable min="0" max="1" low="0.4" high="0.8" optimum="0.68" style="width:160px;height:20px"></meter>', 200, 40);
      const m = f.cv.querySelector('#fm'), copy = document.createElement('canvas'), g = copy.getContext('2d', { willReadFrequently: true });
      copy.width = f.cv.width; copy.height = f.cv.height;
      const colourAt = async (v) => {
        m.value = v; await frame();
        await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(m, 0, 0, 160, 20); r(); }, { once: true }); f.cv.requestPaint(); });
        await frame();
        g.clearRect(0, 0, copy.width, copy.height); g.drawImage(f.cv, 0, 0);
        const d = g.getImageData(Math.round(10 * f.cv.width / 200), Math.round(10 * f.cv.height / 40), 1, 1).data;
        return [d[0], d[1], d[2]];
      };
      const low = await colourAt(0.2), good = await colourAt(0.7);
      const diff = Math.abs(low[0] - good[0]) + Math.abs(low[1] - good[1]) + Math.abs(low[2] - good[2]);
      return need(diff > 60, `At 0.2: rgb(${low}). At 0.7: rgb(${good}).`);
    } },
];
runTests($('tests'), supported ? tests : []);
