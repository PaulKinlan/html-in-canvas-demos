// Draw a circle on a page to open a portal to another one. The article and the other page are HTML drawn by
// a 2D canvas. With drawing on, a traced path that closes on itself and keeps a steady radius opens a ring
// of sparks there, and the other page is drawn inside it. The other page is a card sized to the circle and
// cut to a circle with clip-path, so only the circle takes its taps.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), page = $('page'), other = $('other'), draw = $('draw'), say = $('say'), status = $('status');
const OPEN_MS = 700;

// #region gesture
// A path is a circle if it ends near where it started, turns through most of a full turn about its centre,
// and its points sit at a steady distance from that centre.
function asCircle(pts) {
  if (pts.length < 12) return null;
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const rs = pts.map((p) => Math.hypot(p.x - cx, p.y - cy)), r = rs.reduce((s, v) => s + v, 0) / rs.length;
  const spread = Math.sqrt(rs.reduce((s, v) => s + (v - r) ** 2, 0) / rs.length) / r;
  let turn = 0;
  for (let i = 1; i < pts.length; i++) {
    let d = Math.atan2(pts[i].y - cy, pts[i].x - cx) - Math.atan2(pts[i - 1].y - cy, pts[i - 1].x - cx);
    if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; turn += d;
  }
  const gap = Math.hypot(pts[0].x - pts.at(-1).x, pts[0].y - pts.at(-1).y);
  return r > 40 && spread < 0.28 && Math.abs(turn) > Math.PI * 1.6 && gap < r * 1.1 ? { x: cx, y: cy, r: Math.min(r, 150), spread, turn } : null;
}
// #endregion gesture

// #region portal
// The ring's sparks, the trail being drawn, and the portal's place and opening time.
const portal = { x: 0, y: 0, r: 0, t0: 0, open: false };
let trail = [], sparks = [];
function openAt(c) {
  portal.x = c.x; portal.y = c.y; portal.r = c.r; portal.t0 = performance.now(); portal.open = true;
  const d = Math.round(c.r * 2);
  other.style.width = other.style.height = d + 'px';         // the card is sized to the circle's square
  other.inert = false;
  say.value = 'Portal open. The other page works through it.';
  navigator.vibrate?.(20);
}
function closePortal() {
  portal.open = false; other.inert = true; say.value = 'Portal closed.';
  stage.request();
}
// #endregion portal

// #region paint
const stage = mount(bench, (ctx, w, h, now) => {
  put(ctx, page, 0, 0, w, page.offsetHeight);
  let busy = false;
  if (portal.open) {
    const p = reducedMotion() ? 1 : clamp((now - portal.t0) / OPEN_MS), e = 1 - (1 - p) ** 3, r = portal.r * e;
    if (p < 1) busy = true;
    // The other page, inside the circle, drawn at the circle's square. Its clip-path makes the hit match.
    const d = other.offsetWidth;
    ctx.save(); ctx.beginPath(); ctx.arc(portal.x, portal.y, Math.max(0.5, r), 0, Math.PI * 2); ctx.clip();
    put(ctx, other, portal.x - d / 2, portal.y - d / 2, d, d);
    ctx.restore();
    // Sparks thrown off the rim, tangentially, and a glowing rim.
    for (let i = 0; i < 6; i++) { const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 3; sparks.push({ x: portal.x + Math.cos(a) * r, y: portal.y + Math.sin(a) * r, vx: -Math.sin(a) * sp + Math.cos(a) * 0.6, vy: Math.cos(a) * sp + Math.sin(a) * 0.6 + 0.4, life: 1 }); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) { ctx.strokeStyle = `rgba(255,${150 + k * 40},40,${0.55 - k * 0.15})`; ctx.lineWidth = 7 - k * 2.5; ctx.beginPath(); ctx.arc(portal.x, portal.y, r + Math.sin(now / 90 + k) * 1.5, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    busy = true;
  } else park(bench, other);
  // The trail while drawing, as sparks too.
  if (trail.length) { for (const t of trail.slice(-3)) sparks.push({ x: t.x, y: t.y, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, life: 0.8 }); busy = true; }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  sparks = sparks.filter((s) => (s.life -= 0.035) > 0);
  for (const s of sparks) {
    s.x += s.vx; s.y += s.vy; s.vy += 0.05;
    ctx.strokeStyle = `rgba(255,${170 + 60 * s.life | 0},60,${s.life})`; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 2.5, s.y - s.vy * 2.5); ctx.stroke();
  }
  if (trail.length > 1) { ctx.strokeStyle = 'rgba(255,170,60,0.8)'; ctx.lineWidth = 3; ctx.beginPath(); trail.forEach((t, i) => i ? ctx.lineTo(t.x, t.y) : ctx.moveTo(t.x, t.y)); ctx.stroke(); }
  ctx.restore();
  return busy || sparks.length > 0;
});
// #endregion paint

// #region input
// Drawing is a mode, so that a drag still scrolls the page when it's off. With it on, the article has
// touch-action: none (the canvas reads touch-action from the drawn element under the finger).
draw.addEventListener('change', () => { page.classList.toggle('drawing', draw.checked); say.value = draw.checked ? 'Drawing is on. Trace a circle over the article.' : 'Drawing is off.'; });
page.addEventListener('pointerdown', (e) => {
  if (!draw.checked) return;
  const r = bench.getBoundingClientRect(); trail = [{ x: e.clientX - r.left, y: e.clientY - r.top }];
  page.setPointerCapture?.(e.pointerId);
});
page.addEventListener('pointermove', (e) => {
  if (!trail.length) return;
  const r = bench.getBoundingClientRect(); trail.push({ x: e.clientX - r.left, y: e.clientY - r.top }); stage.request();
});
const finish = () => {
  if (!trail.length) return;
  const c = asCircle(trail); trail = [];
  if (c) openAt(c); else say.value = 'That wasn\'t round enough. Try a full circle, ending where you started.';
  stage.request();
};
page.addEventListener('pointerup', finish); page.addEventListener('pointercancel', finish);
$('close').addEventListener('click', closePortal);
other.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePortal(); });
const WEATHER = { Reykjavík: ['2°', 'Sleet, wind from the north', '#3d5a80'], Lisbon: ['17°', 'Sunny spells', '#e09f3e'], Kyoto: ['9°', 'Clear and cold', '#9e2a2b'] };
$('place').addEventListener('change', () => {
  const [t, d, c] = WEATHER[$('place').value]; $('temp').textContent = t; $('desc').textContent = d; other.style.setProperty('--sky', c);
});
$('alert').addEventListener('click', () => { say.value = `You'll hear about ${$('place').value}.`; $('alert').setAttribute('aria-pressed', 'true'); });
// A button in the article, to show the article still takes taps outside the circle.
$('like').addEventListener('click', () => { const on = $('like').getAttribute('aria-pressed') !== 'true'; $('like').setAttribute('aria-pressed', String(on)); say.value = on ? 'Saved the article.' : 'Unsaved the article.'; });
// #endregion input

if (stage.plain) { other.inert = false; status.textContent = 'Without the API both pages are plain HTML, one after the other.'; }
window.__portal = { portal, openAt, asCircle };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = (cp) => `<div id="fb" drawable style="width:240px;height:140px;background:#eee"></div><button id="fo" drawable style="all:revert;width:100px;height:100px;border:0;background:#08f;${cp}"></button>`;
const probe = async (cp) => {
  const f = fixtureCanvas(testStage(), FIX(cp), 240, 140), back = f.cv.querySelector('#fb'), o = f.cv.querySelector('#fo');
  await frame(); await frame();
  await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(back, 0, 0, 240, 140); f.ctx.save(); f.ctx.beginPath(); f.ctx.arc(120, 70, 50, 0, Math.PI * 2); f.ctx.clip(); f.ctx.drawElementImage(o, 70, 20, 100, 100); f.ctx.restore(); });
  await frame(); o.toggleAttribute('data-x');
  const r = f.cv.getBoundingClientRect();
  return { corner: document.elementFromPoint(r.left + 74, r.top + 24), middle: document.elementFromPoint(r.left + 120, r.top + 70), back, o };
};
const tests = [
  { name: 'With only a canvas clip, the square corners of the portal card take taps', expect: 'pass', why: 'Draw a square button clipped to a circle and hit test a corner outside the circle',
    run: async () => { const { corner, o } = await probe(''); return need(corner === o, `Hit in a corner, outside the circle: ${name(corner)}.`); } },
  { name: 'clip-path: circle() on the card gives the corner back to the page under it', expect: 'pass', why: 'Same draw with clip-path: circle(50%) on the button',
    run: async () => { const { corner, middle, back, o } = await probe('clip-path:circle(50%)'); return need(corner === back && middle === o, `Corner: ${name(corner)}. Middle: ${name(middle)}.`); } },
];
runTests($('tests'), supported ? tests : []);
