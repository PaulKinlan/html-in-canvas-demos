// Birds perched on a row of links that scatter when you come close. The links are HTML drawn by a 2D canvas.
// Perches are the tops of single letters, found with a Range in each link and moved to where the canvas
// draws that link. A link with birds on it is drawn a little lower, springing back when they leave.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), say = $('say'), status = $('status');
const links = [...bench.querySelectorAll('a')], GAP = 22;
const LOOK = 110, FLEE = 60, SAG = 2.2;

// #region perches
// Each letter of each link is a possible perch: its top centre, relative to the link's own box.
function perchesOf(a) {
  const text = a.firstChild, ar = a.getBoundingClientRect(), out = [];
  const range = document.createRange();
  for (let i = 0; i < text.length; i++) {
    if (!/\S/.test(text.data[i])) continue;
    range.setStart(text, i); range.setEnd(text, i + 1);
    const r = range.getBoundingClientRect();
    out.push({ link: a, x: r.left - ar.left + r.width / 2, y: r.top - ar.top + r.height * 0.2 });
  }
  return out;
}
let perches = [];
const sag = new Map(links.map((a) => [a, { y: 0, v: 0 }]));
// The canvas lays the links out in a row itself, centred, with a gap for a dot between each pair.
const rowX = new Map();
let navY = 0;
function layoutRow(w) {
  const total = links.reduce((s, a) => s + a.offsetWidth, 0) + GAP * (links.length - 1);
  let x = Math.round((w - total) / 2);
  for (const a of links) { rowX.set(a, x); x += a.offsetWidth + GAP; }
}
function linkAt(a) { return { x: rowX.get(a), y: navY + sag.get(a).y }; }
// #endregion perches

// #region birds
// A bird sits, looks, flies off along a curve and comes back to a free perch after a rest.
const birds = Array.from({ length: 6 }, (_, i) => ({ i, perch: null, state: 'away', x: 0, y: 0, vx: 0, vy: 0, t: 0, back: 300 + i * 500, look: 0, face: 1, flap: Math.random() * 6 }));
function freePerch() {
  const used = new Set(birds.map((b) => b.perch));
  const free = perches.filter((p) => !used.has(p) && !birds.some((b) => b.perch && b.perch.link === p.link && Math.abs(b.perch.x - p.x) < 16));
  return free[Math.floor(Math.random() * free.length)] ?? null;
}
function drawBird(ctx, b, now) {
  ctx.save(); ctx.translate(b.x, b.y); ctx.scale(b.face, 1);
  const flying = b.state !== 'sit', wing = flying ? Math.sin(now / 45 + b.flap) : 0;
  ctx.fillStyle = '#2f6fb3';
  ctx.beginPath(); ctx.ellipse(0, -7, 8, 5.5, -0.2, 0, Math.PI * 2); ctx.fill();               // body
  ctx.beginPath(); ctx.arc(6, -12 - b.look * 2, 4, 0, Math.PI * 2); ctx.fill();                  // head
  ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(-14, -11 + wing * 2); ctx.lineTo(-13, -5); ctx.fill();   // tail
  ctx.fillStyle = '#e8a33d'; ctx.beginPath(); ctx.moveTo(9.5, -12.5 - b.look * 2); ctx.lineTo(13.5, -11.5 - b.look * 3); ctx.lineTo(9.5, -10.5 - b.look * 2); ctx.fill();  // beak
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(7, -13 - b.look * 2, 1.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#245a93'; ctx.beginPath();                                                    // wing
  ctx.moveTo(-3, -9); ctx.quadraticCurveTo(2, -9 - (flying ? 14 * wing : 2), 6, -8); ctx.closePath(); ctx.fill();
  if (!flying) { ctx.strokeStyle = '#555'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-1, -2); ctx.lineTo(-1, 0); ctx.moveTo(2, -2); ctx.lineTo(2, 0); ctx.stroke(); }
  ctx.restore();
}
// #endregion birds

// #region paint
let pointer = null, last = 0;
const stage = mount(bench, (ctx, w, h, now) => {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  layoutRow(w); navY = Math.round(h * 0.58 - links[0].offsetHeight / 2);
  if (!perches.length) perches = links.flatMap(perchesOf);
  ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, w, h);
  // A wire for atmosphere, and the links, each lowered by its sag spring.
  for (const a of links) {
    const s = sag.get(a), load = birds.filter((b) => b.state === 'sit' && b.perch.link === a).length;
    s.v += ((load * SAG - s.y) * 180 - s.v * 14) * dt; s.y += s.v * dt;
    const p = linkAt(a); put(ctx, a, p.x, p.y, a.offsetWidth, a.offsetHeight);
  }
  ctx.fillStyle = '#b5b5b5';
  for (let i = 1; i < links.length; i++) { ctx.beginPath(); ctx.arc(rowX.get(links[i]) - GAP / 2, navY + links[0].offsetHeight / 2, 2, 0, Math.PI * 2); ctx.fill(); }
  // Birds.
  let busy = links.some((a) => Math.abs(sag.get(a).v) > 0.05);
  for (const b of birds) {
    if (b.state === 'away') {
      b.back -= dt * 1000; busy = true;
      if (b.back <= 0) { const p = freePerch(); if (p) { b.perch = p; b.state = 'land'; b.x = Math.random() < 0.5 ? -20 : w + 20; b.y = 20 + Math.random() * 60; } else b.back = 800; }
      continue;
    }
    if (b.state === 'land') {
      const t = linkAt(b.perch.link), tx = t.x + b.perch.x, ty = t.y + b.perch.y;
      b.face = tx > b.x ? 1 : -1; b.x = lerp(b.x, tx, reducedMotion() ? 1 : 0.06); b.y = lerp(b.y, ty, reducedMotion() ? 1 : 0.06); busy = true;
      if (Math.hypot(tx - b.x, ty - b.y) < 1.5) { b.state = 'sit'; b.x = tx; b.y = ty; }
    } else if (b.state === 'sit') {
      const t = linkAt(b.perch.link); b.x = t.x + b.perch.x; b.y = t.y + b.perch.y;
      const d = pointer ? Math.hypot(pointer.x - b.x, pointer.y - b.y) : Infinity;
      b.look = lerp(b.look, d < LOOK ? 1 : 0, 0.2); if (Math.abs(b.look - (d < LOOK ? 1 : 0)) > 0.02) busy = true;
      if (d < LOOK) b.face = pointer.x > b.x ? -1 : 1;                                             // face away, ready to go
      if (d < FLEE) scare(b, pointer);
    } else if (b.state === 'flee') {
      b.vy -= 260 * dt; b.x += b.vx * dt; b.y += b.vy * dt; busy = true;
      if (b.y < -30 || b.x < -30 || b.x > w + 30) { b.state = 'away'; b.perch = null; b.back = 1500 + Math.random() * 2500; }
    }
    drawBird(ctx, b, now);
  }
  return busy;
});
function scare(b, from) {
  b.state = 'flee'; b.vx = (b.x - from.x >= 0 ? 1 : -1) * (120 + Math.random() * 80); b.vy = -80 - Math.random() * 60; b.face = Math.sign(b.vx);
  b.perch = null; navigator.vibrate?.(5);
}
// #endregion paint

// #region input
bench.addEventListener('pointermove', (e) => { const r = bench.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; stage.request(); });
bench.addEventListener('pointerleave', () => { pointer = null; stage.request(); });
// A tap with no hover first (a finger) scares everything near it, then the link does what links do.
bench.addEventListener('pointerdown', (e) => {
  const r = bench.getBoundingClientRect(), at = { x: e.clientX - r.left, y: e.clientY - r.top };
  let n = 0; for (const b of birds) if (b.state === 'sit' && Math.hypot(at.x - b.x, at.y - b.y) < FLEE * 1.6) { scare(b, at); n++; }
  if (n) say.value = `${n} bird${n > 1 ? 's' : ''} flew off.`;
  stage.request();
});
new ResizeObserver(() => { perches = []; for (const b of birds) if (b.state !== 'away') { b.state = 'away'; b.perch = null; b.back = 400; } stage.request(); }).observe(links[2]);
// #endregion input

if (stage.plain) status.textContent = 'Without the API the links are a plain row and there are no birds.';
window.__birds = { birds, get perches() { return perches; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<a id="fa" drawable href="#" style="display:inline-block;font:700 40px/1 system-ui;color:#000;background:#fff;text-decoration:none">l.l</a>';
const tests = [
  { name: 'A Range over one letter, plus the draw offset, finds the drawn letter', expect: 'pass', why: 'Draw "l.l" at 60, 30; take the first letter\'s box from a Range, move it by the draw offset, and read the pixel in its middle',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 110), a = f.cv.querySelector('#fa');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(a, 60, 30, a.offsetWidth, a.offsetHeight); });
      await frame();
      const rg = document.createRange(); rg.setStart(a.firstChild, 0); rg.setEnd(a.firstChild, 1);
      const lr = rg.getBoundingClientRect(), ar = a.getBoundingClientRect();
      const x = 60 + lr.left - ar.left + lr.width / 2, y = 30 + lr.top - ar.top + lr.height / 2, k = f.cv.width / 220;
      const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const d = g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
      return need(d[3] > 200 && d[0] < 80, `Pixel at the letter's computed middle (${x.toFixed(1)}, ${y.toFixed(1)}): rgba(${d.join(', ')}).`);
    } },
  { name: 'A Range in a drawn element moves with the draw, and so does the element\'s box', expect: 'pass', why: 'Read the letter\'s Range box and the link\'s box, draw the link 100 px further right, read both again',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 110), a = f.cv.querySelector('#fa');
      await frame(); await frame();
      const rg = document.createRange(); rg.setStart(a.firstChild, 0); rg.setEnd(a.firstChild, 1);
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(a, 0, 30, a.offsetWidth, a.offsetHeight); });
      await frame(); const x1 = rg.getBoundingClientRect().left, e1 = a.getBoundingClientRect().left;
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(a, 100, 30, a.offsetWidth, a.offsetHeight); });
      await frame(); const x2 = rg.getBoundingClientRect().left, e2 = a.getBoundingClientRect().left;
      return need(Math.abs(x2 - x1 - 100) < 1 && Math.abs(e2 - e1 - 100) < 1, `Letter left moved by ${(x2 - x1).toFixed(1)} px, the link's box by ${(e2 - e1).toFixed(1)} px.`);
    } },
];
runTests($('tests'), supported ? tests : []);
