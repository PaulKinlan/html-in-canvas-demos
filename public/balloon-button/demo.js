// A balloon that is a button. The balloon is a <button aria-pressed> with a neon label, tied to a string.
// Its picture is copied once into a plain canvas, then drawn as a fan of triangles over a soft body: a ring
// of points held in shape by springs and by the air inside it. A native range sets how much air there is.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
import { drawTriangle } from '/lib/paper-mesh.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), balloon = $('balloon'), air = $('air'), say = $('say'), status = $('status');
const copy = document.createElement('canvas'), pic = copy.getContext('2d');
const N = 28, LINKS = 14;

// #region body
// The ring's rest shape is the button's own ellipse. rest[i] is in the button's space (0..w, 0..h).
const body = { p: [], v: [], rest: [], w: 0, h: 0, area0: 1 };
const rope = { p: [], q: [], len: 0, total: 0 };
let grab = null, anchor = { x: 0, y: 0 }, lastPaint = 0, needCopy = true, run = null, W = 0, H = 0;

function build(w, h) {
  const bw = balloon.offsetWidth, bh = balloon.offsetHeight;
  body.w = bw; body.h = bh; body.p = []; body.v = []; body.rest = [];
  const ox = w / 2 - bw / 2, oy = h * 0.42 - bh / 2;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.PI / 2;            // point 0 is at the bottom, where the knot is
    const rx = bw / 2 + Math.cos(a) * bw / 2, ry = bh / 2 + Math.sin(a) * bh / 2;
    body.rest.push({ x: rx, y: ry }); body.p.push({ x: ox + rx, y: oy + ry }); body.v.push({ x: 0, y: 0 });
  }
  body.area0 = area(body.rest);
  anchor = { x: w / 2, y: h - 14 };
  const knot = body.p[0];
  rope.total = anchor.y - knot.y; rope.len = rope.total / LINKS;
  rope.p = []; rope.q = [];
  for (let i = 0; i <= LINKS; i++) { const t = i / LINKS, pt = { x: knot.x + (anchor.x - knot.x) * t, y: knot.y + (anchor.y - knot.y) * t }; rope.p.push(pt); rope.q.push({ ...pt }); }
}
function area(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a) / 2; }
const centre = (pts) => pts.reduce((c, p) => ({ x: c.x + p.x / pts.length, y: c.y + p.y / pts.length }), { x: 0, y: 0 });

// The best affine map from the rest shape to the current one: used to keep the shape, and for the hit box.
function fit() {
  const c = centre(body.p), r = centre(body.rest);
  let a = 0, b = 0, cc = 0, d = 0, s = 0, t = 0, u = 0;
  for (let i = 0; i < N; i++) {
    const px = body.p[i].x - c.x, py = body.p[i].y - c.y, qx = body.rest[i].x - r.x, qy = body.rest[i].y - r.y;
    a += px * qx; b += px * qy; cc += py * qx; d += py * qy; s += qx * qx; t += qx * qy; u += qy * qy;
  }
  const det = s * u - t * t || 1, i00 = u / det, i01 = -t / det, i11 = s / det;
  const m = { a: a * i00 + b * i01, c: a * i01 + b * i11, b: cc * i00 + d * i01, d: cc * i01 + d * i11 };
  return { ...m, e: c.x - (m.a * r.x + m.c * r.y), f: c.y - (m.b * r.x + m.d * r.y), cx: c.x, cy: c.y };
}

function step(dt) {
  const k = Number(air.value), A = area(body.p), push = (body.area0 * (0.55 + 0.6 * k) / A - 1) * 900;
  const M = fit();
  // Keep the shape: pull each point towards its rest place, turned by the rotation part of the best fit.
  const turn = Math.atan2(M.b - M.c, M.a + M.d), ra = Math.cos(turn), rb = Math.sin(turn), rc = -rb, rd = ra, sc = 1;
  const rc0 = centre(body.rest);
  for (let i = 0; i < N; i++) {
    const p = body.p[i], v = body.v[i], prev = body.p[(i + N - 1) % N], next = body.p[(i + 1) % N];
    const qx = body.rest[i].x - rc0.x, qy = body.rest[i].y - rc0.y;
    const goal = { x: M.cx + (ra * qx + rc * qy) * sc, y: M.cy + (rb * qx + rd * qy) * sc };
    let fx = (goal.x - p.x) * 60, fy = (goal.y - p.y) * 60;
    // Air pressure, along the outward normal.
    const nx = next.y - prev.y, ny = prev.x - next.x, nl = Math.hypot(nx, ny) || 1;
    fx += nx / nl * push; fy += ny / nl * push;
    fy -= 120;                                       // it floats: lift is upwards
    if (grab) { const near = Math.min(Math.abs(i - grab.i), N - Math.abs(i - grab.i)), w = Math.max(0, 1 - near / 4); if (w) { fx += (grab.x + grab.off[i].x - p.x) * 160 * w; fy += (grab.y + grab.off[i].y - p.y) * 160 * w; } }
    v.x = (v.x + fx * dt) * Math.exp(-dt * 3.2); v.y = (v.y + fy * dt) * Math.exp(-dt * 3.2);
  }
  for (let i = 0; i < N; i++) { body.p[i].x += body.v[i].x * dt; body.p[i].y += body.v[i].y * dt; }
  // Walls.
  for (const p of body.p) { if (p.x < 4) p.x = 4; if (p.x > W - 4) p.x = W - 4; if (p.y < 4) p.y = 4; if (p.y > H - 4) p.y = H - 4; }
  // The string can't stretch: if the knot is further from the anchor than its length, the whole balloon is
  // moved back, and its speed away from the anchor is taken off.
  const knot = body.p[0], dx = knot.x - anchor.x, dy = knot.y - anchor.y, dist = Math.hypot(dx, dy) || 1;
  if (dist > rope.total) {
    const ex = dx / dist * (dist - rope.total), ey = dy / dist * (dist - rope.total);
    for (let i = 0; i < N; i++) {
      body.p[i].x -= ex; body.p[i].y -= ey;
      const out = (body.v[i].x * dx + body.v[i].y * dy) / dist;
      if (out > 0) { body.v[i].x -= dx / dist * out; body.v[i].y -= dy / dist * out; }
    }
  }
  // The string itself: verlet links pinned at the knot and the anchor, sagging a little.
  rope.p[0].x = knot.x; rope.p[0].y = knot.y;
  for (let i = 1; i < LINKS; i++) { const p = rope.p[i], q = rope.q[i], vx = (p.x - q.x) * 0.96, vy = (p.y - q.y) * 0.96; q.x = p.x; q.y = p.y; p.x += vx; p.y += vy + 400 * dt * dt; }
  for (let it = 0; it < 10; it++) {
    rope.p[LINKS].x = anchor.x; rope.p[LINKS].y = anchor.y; rope.p[0].x = knot.x; rope.p[0].y = knot.y;
    for (let i = 0; i < LINKS; i++) {
      const a = rope.p[i], b = rope.p[i + 1], ddx = b.x - a.x, ddy = b.y - a.y, l = Math.hypot(ddx, ddy) || 1, e = (l - rope.len) / l / 2;
      if (i > 0) { a.x += ddx * e; a.y += ddy * e; }
      if (i + 1 < LINKS) { b.x -= ddx * e; b.y -= ddy * e; }
    }
  }
  let e = 0; for (const v of body.v) e += v.x * v.x + v.y * v.y;
  return e / N > 4 || !!grab;
}
// #endregion body

// #region paint
// Copy the button's picture into a plain canvas. Done in a paint, when the button changes.
function takeCopy(ctx, w, h) {
  if (!put(ctx, balloon, 0, 0, body.w, body.h)) return false;
  const k = bench.width / w, cw = Math.ceil(body.w * k), ch = Math.ceil(body.h * k);
  if (copy.width !== cw || copy.height !== ch) { copy.width = cw; copy.height = ch; }
  pic.clearRect(0, 0, cw, ch); pic.drawImage(bench, 0, 0, cw, ch, 0, 0, cw, ch);
  ctx.clearRect(0, 0, w, h);
  return true;
}
const stage = mount(bench, (ctx, w, h, now) => {
  if (w !== W || h !== H || !body.p.length) { W = w; H = h; build(w, h); needCopy = true; }
  if (needCopy) { if (!takeCopy(ctx, w, h)) return true; needCopy = false; }
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  let again = false;
  const sub = 3;
  for (let s = 0; s < sub; s++) again = step(reducedMotion() ? dt / sub * 0.4 : dt / sub) || again;
  // The night sky.
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#120a1e'); g.addColorStop(1, '#2a1030');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // The string.
  ctx.strokeStyle = 'rgba(255,190,210,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath();
  rope.p.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  ctx.fillStyle = '#ff9ab8'; ctx.beginPath(); ctx.arc(anchor.x, anchor.y, 4, 0, Math.PI * 2); ctx.fill();
  // The glow of the neon round the outline, then the picture as a fan of triangles from the middle.
  const c = centre(body.p), rc = centre(body.rest), k = bench.width / w;
  ctx.save();
  ctx.shadowColor = balloon.getAttribute('aria-pressed') === 'true' ? '#6bffb5' : '#ff2d55'; ctx.shadowBlur = 28;
  ctx.fillStyle = 'rgba(255,40,80,0.35)'; ctx.beginPath(); body.p.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill();
  ctx.restore();
  for (let i = 0; i < N; i++) {
    const a = body.p[i], b = body.p[(i + 1) % N], ra = body.rest[i], rb = body.rest[(i + 1) % N];
    drawTriangle(ctx, copy, k, rc.x, rc.y, ra.x, ra.y, rb.x, rb.y, c.x, c.y, a.x, a.y, b.x, b.y);
  }
  // A shine that moves with the body.
  const M = fit();
  ctx.save(); ctx.setTransform(ctx.getTransform().multiply(new DOMMatrix([M.a, M.b, M.c, M.d, M.e, M.f])));
  const sh = ctx.createRadialGradient(body.w * 0.32, body.h * 0.26, 2, body.w * 0.32, body.h * 0.26, body.w * 0.3);
  sh.addColorStop(0, 'rgba(255,255,255,0.55)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh; ctx.beginPath(); ctx.ellipse(body.w / 2, body.h / 2, body.w / 2, body.h / 2, 0, 0, Math.PI * 2); ctx.fill();
  // The button's hit box goes on the best affine fit of the body.
  hitOnly(ctx, balloon, 0, 0, body.w, body.h);
  ctx.restore();
  // The knot.
  const kn = body.p[0];
  ctx.fillStyle = '#d0143c'; ctx.beginPath(); ctx.moveTo(kn.x - 6, kn.y + 7); ctx.lineTo(kn.x + 6, kn.y + 7); ctx.lineTo(kn.x, kn.y - 2); ctx.closePath(); ctx.fill();
  if (run) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; if (!again) end(); }
  return again;
});
// #endregion paint

// #region input
// Drag any part of the balloon by the nearest point of its ring. A press that hardly moves is a click.
const local = (e) => { const r = bench.getBoundingClientRect(); return { x: e.clientX - r.left - bench.clientLeft, y: e.clientY - r.top - bench.clientTop }; };
let moved = 0;
balloon.addEventListener('pointerdown', (e) => {
  const p = local(e);
  let best = 0, bd = Infinity;
  body.p.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = i; } });
  grab = { i: best, x: p.x, y: p.y, id: e.pointerId, off: body.p.map((q) => ({ x: q.x - p.x, y: q.y - p.y })) }; moved = 0;
  balloon.setPointerCapture?.(e.pointerId); begin(); stage.request();
});
balloon.addEventListener('pointermove', (e) => { if (!grab || grab.id !== e.pointerId) return; const p = local(e); moved += Math.hypot(p.x - grab.x, p.y - grab.y); grab.x = p.x; grab.y = p.y; stage.request(); });
const drop = () => { grab = null; stage.request(); };
balloon.addEventListener('pointerup', drop); balloon.addEventListener('pointercancel', drop);
balloon.addEventListener('click', (e) => {
  if (e.detail && moved > 8) { e.preventDefault(); return; }       // that was a drag, not a press
  const on = balloon.getAttribute('aria-pressed') !== 'true';
  balloon.setAttribute('aria-pressed', String(on));
  $('word').textContent = on ? 'Going' : 'RSVP';
  say.value = on ? "You're going to the party." : "You're not going.";
  // A squeeze: push every point towards the middle, and let the air push back.
  const c = centre(body.p);
  for (let i = 0; i < N; i++) { body.v[i].x += (c.x - body.p[i].x) * 2.5; body.v[i].y += (c.y - body.p[i].y) * 2.5; }
  begin(); stage.request();
});
// The label changed, so the copy is out of date.
bench.addEventListener('paint', (e) => { if (e.changedElements?.includes(balloon)) needCopy = true; }, true);
balloon.addEventListener('keydown', (e) => {
  const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!nudge) return;
  e.preventDefault();
  for (const v of body.v) { v.x += nudge[0] * 260; v.y += nudge[1] * 260; }
  begin(); stage.request();
});
air.addEventListener('input', () => { say.value = `${Math.round(Number(air.value) * 100)}% air.`; begin(); stage.request(); });
// #endregion input

function begin() { if (run) return; const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0 }; }
function end() {
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last wobble: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms, ${N} triangles a paint.`;
    window.__gfx?.report?.('balloon-button', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap) });
  }
  run = null;
}
if (stage.plain) status.textContent = 'Without the API the balloon is a plain toggle button.';
window.__balloon = { body, rope, fit };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const BTN = '<button id="fb" drawable aria-pressed="false" style="all:revert;width:100px;height:120px;border:0;border-radius:50%;background:#e0204a;color:#fff">RSVP</button>';
async function fixture() {
  const f = fixtureCanvas(testStage(), BTN, 240, 200); f.b = f.cv.querySelector('#fb');
  await frame(); await frame();
  f.at = (x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
  f.paint = (draw) => new Promise((r) => { f.cv.addEventListener('paint', (e) => { f.ctx.reset(); draw(f.ctx, e); r(e); }, { once: true }); f.cv.requestPaint(); });
  return f;
}
const tests = [
  { name: 'An alpha-0 draw under a squash and a shear puts the hit box on the squashed balloon', expect: 'pass', why: 'Draw the button with no alpha under matrix(1.5, 0.2, 0.3, 0.6, 20, 40), and hit test the middle of the drawn shape and the top of the unsquashed one',
    run: async () => {
      const f = await fixture(), m = new DOMMatrix([1.5, 0.2, 0.3, 0.6, 20, 40]);
      await f.paint((c) => { c.setTransform(m); c.globalAlpha = 0; c.drawElementImage(f.b, 0, 0, 100, 120); });
      await frame(); f.b.toggleAttribute('data-x');
      const mid = m.transformPoint({ x: 50, y: 60 }), a = f.at(mid.x, mid.y), b = f.at(70, 30);
      return need(a === f.b && b !== f.b, `Middle of the squashed balloon: ${name(a)}. Where the top of the round one was: ${name(b)}.`);
    } },
  { name: 'A drawn button can be copied into a plain canvas in its paint event', expect: 'pass', why: 'Draw it, drawImage() the canvas into a plain canvas, clear, and read the middle of the copy',
    run: async () => {
      const f = await fixture(), cp = document.createElement('canvas'); cp.width = f.cv.width; cp.height = f.cv.height;
      const g = cp.getContext('2d', { willReadFrequently: true });
      await f.paint((c) => { c.drawElementImage(f.b, 0, 0, 100, 120); g.drawImage(f.cv, 0, 0); c.clearRect(0, 0, 240, 200); });
      const k = f.cv.width / 240, d = g.getImageData(Math.round(50 * k), Math.round(20 * k), 1, 1).data;
      return need(d[3] > 200 && d[0] > 180, `The copy at the top of the balloon: rgba(${d[0]}, ${d[1]}, ${d[2]}, ${d[3]}).`);
    } },
  { name: 'Pressing the balloon raises a paint event that names it', expect: 'pass', why: 'Change aria-pressed and the label of a drawn button and read changedElements on the next paint',
    run: async () => {
      const f = await fixture();
      await f.paint((c) => c.drawElementImage(f.b, 0, 0, 100, 120));
      const got = new Promise((r) => { f.cv.addEventListener('paint', (e) => r(e.changedElements ?? null), { once: true }); setTimeout(() => r(undefined), 800); });
      f.b.setAttribute('aria-pressed', 'true'); f.b.textContent = 'Going';
      const list = await got;
      return need(Array.isArray(list) && list.includes(f.b), list === undefined ? 'No paint event within 800 ms.' : `changedElements: ${(list ?? []).map(name).join(', ') || 'empty'}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
