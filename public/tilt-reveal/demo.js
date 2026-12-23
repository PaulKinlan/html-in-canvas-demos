// Tilt to reveal. A music player card sits on top. Tilt the phone left and the card swings open like a door
// hinged on its right edge, showing an equaliser behind it; tilt right and it swings the other way, showing the
// queue. The controls behind are live while they show. Hold the phone level and the card swings shut.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('tr-desk'), top = $('tr-top'), eq = $('tr-eq'), queue = $('tr-queue'), say = $('tr-say');

// #region tilt
// The phone's roll (gamma) relative to how it was held when Tilt was turned on, with 4° that do nothing, gives a
// swing from -1 to 1. Without a sensor the slider under the desk stands in for it.
let tilt = 0, swing = 0, rest = null, sensor = false, readings = 0;
const slider = $('tr-tilt');
slider.addEventListener('input', () => { if (!sensor) { tilt = +slider.value / 100; stage.request(); } });
$('tr-use').addEventListener('click', async () => {
  if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission().catch(() => {});
  sensor = !sensor; rest = null; readings = 0; $('tr-use').setAttribute('aria-pressed', sensor);
  say.value = sensor ? 'Tilt on. Roll the phone left or right.' : 'Tilt off. Use the slider.';
  if (sensor) setTimeout(() => { if (!readings) say.value = 'No tilt readings came from this device. Use the slider.'; }, 1500);
  if (!sensor) { tilt = +slider.value / 100; } stage.request();
});
addEventListener('deviceorientation', (e) => {
  if (!sensor || e.gamma == null) return;
  if (!readings++) say.value = 'Tilt readings are coming in.';
  rest ??= e.gamma;
  const g = e.gamma - rest, dead = 4;
  tilt = clamp((Math.abs(g) < dead ? 0 : g - Math.sign(g) * dead) / 22, -1, 1);
  slider.value = Math.round(tilt * 100); stage.request();
});
// #endregion tilt

// #region door
// The top card turns about a vertical hinge. Seen in perspective its far edge shrinks, which a 2D matrix can't
// do, so its picture is drawn in 4 px slices, each scaled by its own depth. The hit region needs one matrix:
// after the slices, an invisible whole draw puts it on the box the slices cover.
const FOCAL = 700, MAX = 1.2;                       // radians at full tilt (about 69°)
function door(ctx, el, x, y, w, h, angle) {
  const dir = angle > 0 ? 1 : -1, th = Math.abs(angle), hx = dir > 0 ? x : x + w, cy = y + h / 2, cos = Math.cos(th), sin = Math.sin(th);
  const sx = (u) => { const p = FOCAL / (FOCAL + u * sin); return { p, x: hx + dir * u * cos * p }; };
  for (let u = 0; u < w; u += 4) {
    const a = sx(u), b = sx(Math.min(w, u + 4)), srcX = dir > 0 ? u : w - u - Math.min(4, w - u);
    const left = Math.min(a.x, b.x), width = Math.abs(b.x - a.x) + 0.6, hh = h * (a.p + b.p) / 2;
    try { ctx.drawElementImage(el, srcX, 0, Math.min(4, w - u), h, left, cy - hh / 2, width, hh); } catch {}
  }
  // Shade it darker towards the far edge, the way a turned card catches less light.
  const far = sx(w), g = ctx.createLinearGradient(hx, 0, far.x, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(0.5 * th / MAX).toFixed(3)})`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(hx, y); ctx.lineTo(far.x, cy - (h * far.p) / 2); ctx.lineTo(far.x, cy + (h * far.p) / 2); ctx.lineTo(hx, y + h); ctx.closePath(); ctx.fill();
  const bw = Math.abs(far.x - hx), bh = h * (1 + far.p) / 2;
  hitOnly(ctx, el, Math.min(hx, far.x), cy - bh / 2, Math.max(1, bw), bh);
  return { edge: far.x };
}
// #endregion door

// #region paint
let playing = false, pos = 0, lastT = 0;
const parked = new Set();
const stage = mount(desk, (ctx, w, h, now) => {
  const dt = lastT ? Math.min(100, now - lastT) : 0; lastT = now;
  const want = tilt * MAX; swing = reducedMotion() ? want : lerp(swing, want, 0.18); if (Math.abs(swing - want) < 0.002) swing = want;
  if (playing) { pos = (pos + (dt / 1000) * +$('tr-speed').value) % 214; $('tr-pos').value = pos; const tt = `${Math.floor(pos / 60)}:${String(Math.floor(pos % 60)).padStart(2, '0')}`; if ($('tr-time').textContent !== tt) $('tr-time').textContent = tt; }
  const cw = top.offsetWidth, ch = top.offsetHeight, x = Math.round((w - cw) / 2), y = Math.round((h - ch) / 2);
  const g = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w); g.addColorStop(0, '#2a2f45'); g.addColorStop(1, '#10121c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // The layer behind for this direction, with a little parallax: it moves the opposite way to the card.
  const back = swing < -0.01 ? eq : swing > 0.01 ? queue : null;
  // Park the other layer once when it goes. Parking moves a hit region, which raises another paint, so parking
  // in every paint kept the page painting 60 times a second at rest.
  for (const el of [eq, queue]) if (el !== back && !parked.has(el)) { park(desk, el); parked.add(el); }
  if (back) parked.delete(back);
  if (back) {
    const shift = -swing * 10;
    ctx.save(); ctx.fillStyle = '#1b1f30'; ctx.beginPath(); ctx.roundRect(x + shift - 4, y - 4, cw + 8, ch + 8, 18); ctx.fill(); ctx.restore();
    put(ctx, back, x + shift, y, cw, ch);
    ctx.fillStyle = `rgba(16,18,28,${(0.6 * (1 - Math.min(1, Math.abs(swing) / 0.5))).toFixed(3)})`; ctx.fillRect(x + shift, y, cw, ch);
  }
  // The card: flat when level, a door when tilted. Its shadow falls on the layer behind.
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 18 + Math.abs(swing) * 20; ctx.shadowOffsetX = swing * 14;
  if (Math.abs(swing) < 0.004) { ctx.fillStyle = '#f7f4ee'; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 16); ctx.fill(); ctx.restore(); put(ctx, top, x, y, cw, ch); }
  else { ctx.restore(); door(ctx, top, x, y, cw, ch, swing); }
  // The equaliser shapes the bars drawn on the card's picture area, so the layer behind is visibly live.
  // Written only when it changes: a text change inside a drawn element raises another paint.
  const line = `bass ${$('tr-bass').value} · mid ${$('tr-mid').value} · treble ${$('tr-treble').value}`;
  if ($('tr-eqline').textContent !== line) $('tr-eqline').textContent = line;
  return Math.abs(swing - want) > 0.002 || playing;
});
// #endregion paint

// #region player
// Ordinary controls. The bars on the card come from the equaliser behind it.
const bars = $('tr-bars');
function drawBars() {
  const c = bars.getContext('2d'), W = bars.width, H = bars.height, b = +$('tr-bass').value, m = +$('tr-mid').value, t = +$('tr-treble').value;
  c.clearRect(0, 0, W, H);
  for (let i = 0; i < 24; i++) {
    const f = i / 23, gain = f < 0.33 ? b : f < 0.66 ? m : t, v = (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7 + pos * 3))) * (gain / 10);
    c.fillStyle = `hsl(${20 + f * 30}, 85%, ${45 + gain * 2}%)`; c.fillRect(i * (W / 24) + 1, H - v * H, W / 24 - 2, v * H);
  }
}
setInterval(() => { if (playing) { drawBars(); stage.request(); } }, 120);
$('tr-play').addEventListener('click', (e) => { playing = !playing; e.currentTarget.textContent = playing ? 'Pause' : 'Play'; e.currentTarget.setAttribute('aria-pressed', playing); lastT = 0; stage.request(); });
$('tr-pos').addEventListener('input', (e) => { pos = +e.target.value; stage.request(); });
for (const id of ['tr-bass', 'tr-mid', 'tr-treble']) $(id).addEventListener('input', (e) => { drawBars(); say.value = `${e.target.getAttribute('aria-label')} ${e.target.value}, set behind the card.`; stage.request(); });
$('tr-speed').addEventListener('change', (e) => { say.value = `Speed ${e.target.value}×.`; stage.request(); });
queue.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-track]'); if (!b) return;
  $('tr-title').textContent = b.dataset.track; $('tr-artist').textContent = b.dataset.artist; pos = 0; $('tr-pos').value = 0;
  say.value = playing ? `Playing “${b.dataset.track}”, picked from behind the card.` : `“${b.dataset.track}” picked from behind the card. Press Play to start it.`; drawBars(); stage.request();
});
desk.addEventListener('input', () => stage.request());
drawBars();
// #endregion player

if (stage.plain) $('tr-status').textContent = 'Without the API the player, equaliser and queue are three plain panels.';
window.__tilt = { get swing() { return swing; }, set tilt(v) { tilt = v; stage.request(); }, top, eq, queue };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<div id="fb" drawable style="width:200px;height:100px;background:#ccc"><button id="fbb" style="margin:10px">Behind</button></div><div id="ft" drawable style="width:200px;height:100px;background:#fff"><button id="ftb" style="margin:10px 0 0 140px">Top</button></div>';
const tests = [
  { name: 'After source rectangle slices, an invisible whole draw puts the hit region back on the card', expect: 'pass', why: 'Draw the top card as 4 px slices squeezed to the right half, then a globalAlpha 0 whole draw over that half, and hit test its button',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 130), t = f.cv.querySelector('#ft'), tb = f.cv.querySelector('#ftb');
      await frame();
      await paintWith(f.cv, () => { const c = f.ctx; c.reset(); for (let u = 0; u < 200; u += 4) c.drawElementImage(t, u, 0, 4, 100, 120 + u / 2, 10, 2.3, 100); c.globalAlpha = 0; c.drawElementImage(t, 120, 10, 100, 100); c.globalAlpha = 1; });
      await frame(); t.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 120 + (tb.offsetLeft + tb.offsetWidth / 2) / 2, r.top + 10 + tb.offsetTop + tb.offsetHeight / 2);
      return need(hit === tb, `At the squeezed button: ${hit?.id || hit?.localName}.`);
    } },
  { name: 'With the top card swung aside, the layer behind takes presses where it shows', expect: 'pass', why: 'Draw the back layer, then the top card squeezed into the right half, and hit test the back layer\'s button on the left',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 130), b = f.cv.querySelector('#fb'), bb = f.cv.querySelector('#fbb'), t = f.cv.querySelector('#ft');
      await frame();
      await paintWith(f.cv, () => { const c = f.ctx; c.reset(); c.drawElementImage(b, 20, 10, 200, 100); c.drawElementImage(t, 140, 10, 80, 100); });
      await frame(); b.toggleAttribute('data-x'); t.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 20 + bb.offsetLeft + 10, r.top + 10 + bb.offsetTop + bb.offsetHeight / 2);
      return need(hit === bb, `At the back layer's button: ${hit?.id || hit?.localName}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
