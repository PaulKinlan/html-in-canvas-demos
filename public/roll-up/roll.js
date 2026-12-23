// A rubber band ball rolling over a mat covered in live controls. What it touches sticks to it and goes on
// working. The whole thing is one 2D canvas: every element, on the mat or on the ball, is one drawElementImage().
import { banner, runTests } from '/shared/support.js';
import { mount, put, park, clamp } from '/lib/stage-2d.js';
import { need, drawn, frame } from '/lib/check-kit.js';
import { rotate, place, out, into, unit, cross, bench, spread } from './ball.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('mat'), said = $('said'), steer = $('steer');
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
const BASE = 36, GROW = 0.05;

// #region pieces
// tag, class, html. Labels, buttons and small forms, all of them real.
const PIECES = [
  ['button', 'pink', 'Tap <b>0</b>'], ['button', 'sun', 'Me <b>0</b>'], ['button', 'lime', 'Too <b>0</b>'], ['button', 'sky', 'Go <b>0</b>'], ['button', 'plum', 'No <b>0</b>'], ['button', '', 'Yes <b>0</b>'],
  ['label', 'lime', '<input type="checkbox"> Tea'], ['label', '', '<input type="checkbox" checked> Milk'], ['label', 'sky', '<input type="checkbox"> Jam'], ['label', 'pink', '<input type="checkbox"> Bus'],
  ['label', 'sun', '<input type="radio" name="size"> S'], ['label', 'sun', '<input type="radio" name="size" checked> M'], ['label', 'sun', '<input type="radio" name="size"> L'],
  ['label', '', '<input type="color" value="#d1361f" aria-label="Red"> Ink'], ['label', '', '<input type="color" value="#2f8f5b" aria-label="Green"> Ink'],
  ['button', 'plum', 'Ring the bell <b>0</b>'], ['button', 'sky', 'Count sheep <b>0</b>'], ['button', 'pink', 'Water plant <b>0</b>'],
  ['label', '', 'Eggs <input type="number" value="6" min="0" max="24" style="width:70px">'], ['label', 'lime', 'Loud <input type="range" style="width:110px" value="70" aria-label="Loud">'],
  ['label', 'sun', 'Warm <input type="range" style="width:110px" value="30" aria-label="Warm">'], ['label', 'sky', '<input type="checkbox"> Remember me'],
  ['label', '', 'Fuel <meter min="0" max="10" low="3" value="2" style="width:100px"></meter>'], ['label', 'plum', 'Baking <progress max="100" value="40" style="width:100px"></progress>'],
  ['label', 'pink', '<select aria-label="Day"><option>Monday<option>Tuesday<option>Wednesday<option>Thursday</select>'],
  ['label', 'stack', 'Your name<input type="text" placeholder="Type here" style="width:170px" autocomplete="off">'], ['label', 'stack lime', 'Alarm<input type="time" value="07:30" style="width:130px">'],
  ['label', 'stack sky', 'Born on<input type="date" value="1999-04-01" style="width:160px">'],
  ['fieldset', 'stack sun', '<label><input type="radio" name="post" checked> First class</label><label><input type="radio" name="post"> Second class</label><label><input type="radio" name="post"> Pigeon</label>'],
  ['label', 'stack', 'Dear diary<textarea rows="3" style="width:200px">It rolled over me.</textarea>'],
  ['div', 'stack pink', '<span>One ticket to the seaside, there and back, sitting by the window.</span><button type="button" style="min-height:40px;font:inherit">Buy <b>0</b></button>'],
];
const pieces = PIECES.map(([tag, cls, html], i) => {
  const el = document.createElement(tag);
  el.className = `bit ${cls}`; el.innerHTML = html; el.setAttribute('drawable', '');
  if (tag === 'button') el.type = 'button';
  if (tag === 'div') el.style.width = '230px';
  canvas.append(el);
  return { el, i, w: 0, h: 0, x: 0, y: 0, a: 0, card: null, fly: null, parked: false, wobble: 0 };
});
canvas.addEventListener('click', (e) => { const b = e.target.closest('button')?.querySelector('b'); if (b) { b.textContent = +b.textContent + 1; buzz(8); } });
// #endregion pieces

// ---------------------------------------------------------------- laying the mat
const world = { w: 700, h: 700 };
function layOut() {
  for (const p of pieces) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; p.size = Math.hypot(p.w, p.h) / 2 * 0.62; }
  const down = [];
  // Smallest first, each at the nearest free place to the middle.
  for (const p of [...pieces].sort((a, b) => a.size - b.size)) {
    for (let k = 0; ; k++) {
      const r = 78 + 7 * Math.sqrt(k) * 1.6, t = k * 2.399963 + p.i, x = Math.cos(t) * r, y = Math.sin(t) * r * 1.15;
      if (down.some((q) => Math.abs(q.x - x) < (q.w + p.w) / 2 + 20 && Math.abs(q.y - y) < (q.h + p.h) / 2 + 20)) continue;
      if (Math.abs(x) - p.w / 2 < 50 && Math.abs(y) - p.h / 2 < 50) continue;   // the ball starts here
      Object.assign(p, { x, y, hx: x, hy: y, a: Math.sin(p.i * 7.3) * 0.16, ha: Math.sin(p.i * 7.3) * 0.16 }); down.push(p); break;
    }
  }
  world.w = Math.max(...down.map((p) => Math.abs(p.x) + p.w / 2)) + 70;
  world.h = Math.max(...down.map((p) => Math.abs(p.y) + p.h / 2)) + 70;
}

// ---------------------------------------------------------------- the ball
const ball = { x: 0, y: 0, vx: 0, vy: 0, r: BASE, goal: BASE, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], spin: null, squash: 0 };
const BANDS = spread(17).map((n, i) => ({ n, c: ['#d1361f', '#f2b632', '#3a9a5f', '#2f6fb7', '#e8e0cf', '#8b4aa0'][i % 6] }));
const push = { x: 0, y: 0 };
const on = () => pieces.filter((p) => p.card);
let bestCount = 0;

// #region pickup
function touch(p) {
  // The nearest point of the piece to the ball, in the piece's own directions.
  const c = Math.cos(p.a), s = Math.sin(p.a), dx = ball.x - p.x, dy = ball.y - p.y, lx = dx * c + dy * s, ly = -dx * s + dy * c;
  const qx = clamp(lx, -p.w / 2, p.w / 2), qy = clamp(ly, -p.h / 2, p.h / 2), gap = Math.hypot(lx - qx, ly - qy);
  if (gap >= ball.r * 0.94) return;
  if (p.size <= ball.r) { stick(p, qx * c - qy * s + p.x - ball.x, qx * s + qy * c + p.y - ball.y); return; }
  // Too big: the ball stops against it.
  const nx = gap ? ((lx - qx) * c - (ly - qy) * s) / gap : 1, ny = gap ? ((lx - qx) * s + (ly - qy) * c) / gap : 0, vn = ball.vx * nx + ball.vy * ny;
  ball.x += nx * (ball.r * 0.94 - gap); ball.y += ny * (ball.r * 0.94 - gap);
  if (vn < 0) { ball.vx -= nx * vn * 1.4; ball.vy -= ny * vn * 1.4; if (vn < -60) { p.wobble = 1; buzz(12); } }
}
/** Stick a piece to the ball at the point where they touched, remembered in the ball's own coordinates. */
function stick(p, dx, dy) {
  const d = Math.min(0.96, Math.hypot(dx, dy) / ball.r), l = Math.hypot(dx, dy) || 1;
  const n = unit([dx / l * d, dy / l * d, -Math.sqrt(1 - d * d)]);          // low on the side it rolled over
  const flat = [Math.cos(p.a), Math.sin(p.a), 0], k = flat[0] * n[0] + flat[1] * n[1];
  let u = [flat[0] - k * n[0], flat[1] - k * n[1], -k * n[2]];
  if (Math.hypot(...u) < 0.1) u = cross(n, [0, 0, 1]);
  p.card = { n: into(ball.R, n), u: into(ball.R, unit(u)) };
  p.stuck = 0;
  grow(); buzz(10); tell();
}
function grow() { ball.goal = Math.sqrt(BASE * BASE + GROW * on().reduce((s, p) => s + p.w * p.h, 0)); }
function shake() {
  const all = on();
  if (!all.length) return;
  for (const p of all) {
    const q = place(ball.R, p.card, ball.r, p.w, p.h), c = [ball.x + q.m[4] + (q.m[0] * p.w + q.m[2] * p.h) / 2, ball.y + q.m[5] + (q.m[1] * p.w + q.m[3] * p.h) / 2];
    p.fly = { t: -Math.random() * 0.25, x: c[0], y: c[1], turn: (Math.random() - 0.5) * 9 };
    p.card = null;
  }
  ball.goal = BASE; buzz([20, 40, 20, 40, 40]);
  said.textContent = `Shook off ${all.length}.`;
  stage.request();
}
// #endregion pickup
let told = 0;
function tell(force) {
  const now = performance.now();
  if (!force && now - told < 250) return;
  told = now;
  const all = on(), front = all.filter((p) => out(ball.R, p.card.n)[2] > 0.05).length;
  if (all.length === pieces.length) said.textContent = `That's all ${pieces.length}. Every one still works.`;
  else said.textContent = all.length ? `${all.length} of ${pieces.length} on the ball, ${front} facing you.` : 'Nothing on it yet.';
}

function step(dt) {
  const kx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), ky = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0), kl = Math.hypot(kx, ky) || 1;
  const top = 190 + ball.r * 1.6, ax = push.x || kx / kl, ay = push.y || ky / kl, e = 1 - Math.exp(-dt * (ax || ay ? 4 : 5));
  ball.vx += (ax * top - ball.vx) * e; ball.vy += (ay * top - ball.vy) * e;
  if (!ax && !ay && Math.hypot(ball.vx, ball.vy) < 3) ball.vx = ball.vy = 0;
  const x = clamp(ball.x + ball.vx * dt, -world.w + ball.r, world.w - ball.r), y = clamp(ball.y + ball.vy * dt, -world.h + ball.r, world.h - ball.r);
  const mx = x - ball.x, my = y - ball.y, far = Math.hypot(mx, my);
  if (far > 0.001) { rotate(ball.R, [-my, mx, 0], far / ball.r); ball.spin = null; }   // the top goes the way the ball goes
  if (!far && (x !== ball.x + ball.vx * dt)) ball.vx = ball.vy = 0;
  ball.x = x; ball.y = y;
  if (ball.spin && !drag) { const q = ball.spin; const a = q.left * (1 - Math.exp(-dt * 7)); rotate(ball.R, q.axis, a); q.left -= a; if (Math.abs(q.left) < 0.004) ball.spin = null; }
  ball.r += (ball.goal - ball.r) * (1 - Math.exp(-dt * 5));
  if (Math.abs(ball.goal - ball.r) < 0.05) ball.r = ball.goal;
  for (const p of pieces) {
    p.wobble = Math.max(0, p.wobble - dt * 2.5);
    if (p.card) { p.stuck = Math.min(1, p.stuck + dt * 5); continue; }
    if (p.fly) { p.fly.t += dt; if (p.fly.t >= 0.9) { p.fly = null; p.x = p.hx; p.y = p.hy; p.a = p.ha; } continue; }
    if (far > 0) touch(p);
  }
}

// #region draw
let cam = null, last = 0, frames = 0, active = 0, sent = false, spent = 0;
const stage = mount(canvas, (ctx, W, H, now) => {
  const t0 = performance.now(), dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60;
  last = now;
  pollPad();
  step(dt);
  const k = clamp(W / 360, 0.9, 1.5) * (BASE / ball.r) ** 0.34;
  cam ??= { x: ball.x, y: ball.y };
  const e = 1 - Math.exp(-dt * 7);
  cam.x += (ball.x + ball.vx * 0.18 - cam.x) * e; cam.y += (ball.y + ball.vy * 0.18 - cam.y) * e;
  ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-cam.x, -cam.y);
  const view = { x0: cam.x - W / 2 / k, x1: cam.x + W / 2 / k, y0: cam.y - H / 2 / k, y1: cam.y + H / 2 / k };
  drawMat(ctx, view, k);
  // Flat on the mat, if it's in view. Anything not drawn has its hit region put away.
  for (const p of pieces) {
    if (p.card || p.fly) continue;
    const reach = Math.hypot(p.w, p.h) / 2 + 6;
    if (p.x + reach < view.x0 || p.x - reach > view.x1 || p.y + reach < view.y0 || p.y - reach > view.y1) { hide(p); continue; }
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.a + Math.sin(p.wobble * 14) * p.wobble * 0.08);
    shadow(ctx, p, 2, 3, 0.3);
    show(ctx, p); ctx.restore();
  }
  drawBall(ctx);
  // On the ball: each one is drawn into a parallelogram, the highest last. Behind the ball means not drawn.
  const near = [];
  for (const p of pieces) if (p.card) { const q = place(ball.R, p.card, ball.r + 2, p.w, p.h); q.z > 0.04 ? near.push([q, p]) : hide(p); }
  near.sort((a, b) => a[0].z - b[0].z);
  for (const [q, p] of near) {
    ctx.save();
    ctx.translate(ball.x, ball.y); ctx.transform(...q.m); ctx.translate(p.w / 2, p.h / 2);
    shadow(ctx, p, 2, 3, 0.28);
    show(ctx, p);
    ctx.fillStyle = `rgba(16,20,40,${(1 - q.z) * 0.5})`; ctx.beginPath(); ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 9); ctx.fill();
    ctx.restore();
  }
  for (const p of pieces) if (p.fly) {
    const t = clamp(p.fly.t / 0.9), s = 1 + Math.sin(t * Math.PI) * 0.5, ease = t * (2 - t);
    ctx.save(); ctx.translate(p.fly.x + (p.hx - p.fly.x) * ease, p.fly.y + (p.hy - p.fly.y) * ease - Math.sin(t * Math.PI) * 40);
    ctx.rotate(p.ha + p.fly.turn * (1 - ease)); ctx.scale(s, s); shadow(ctx, p, 8 * (s - 1) * 4 + 2, 14 * (s - 1) * 4 + 3, 0.2); show(ctx, p); ctx.restore();
  }
  const moving = push.x || push.y || ball.vx || ball.vy, busy = !!(moving || keys.size || drag || ball.spin || ball.r !== ball.goal || pad || pieces.some((p) => p.fly || p.wobble) || Math.hypot(ball.x - cam.x, ball.y - cam.y) > 0.4);
  spent += performance.now() - t0;
  if (busy) { active += dt; frames++; if (moving) tell(); } else { last = 0; if (on().length) tell(true); }
  if (active > 6 && !sent && on().length > 5) { sent = true; window.__gfx?.report?.('roll-up-perf', `${(frames / active).toFixed(0)} paints a second with ${on().length} on the ball`, { fps: frames / active, ms: spent / frames, on: on().length, w: canvas.width, h: canvas.height }); }
  return busy;
});
function show(ctx, p) { put(ctx, p.el, -p.w / 2, -p.h / 2, p.w, p.h); p.parked = false; }
function hide(p) { if (!p.parked) { park(canvas, p.el); p.parked = true; } }
function shadow(ctx, p, x, y, a) { ctx.fillStyle = `rgba(6,20,32,${a})`; ctx.beginPath(); ctx.roundRect(-p.w / 2 + x, -p.h / 2 + y, p.w, p.h, 9); ctx.fill(); }
function drawMat(ctx, v, k) {
  ctx.fillStyle = '#123548'; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  ctx.fillStyle = '#1f5470'; ctx.beginPath(); ctx.roundRect(-world.w, -world.h, world.w * 2, world.h * 2, 26); ctx.fill();
  const x0 = Math.max(v.x0, -world.w + 20), x1 = Math.min(v.x1, world.w - 20), y0 = Math.max(v.y0, -world.h + 20), y1 = Math.min(v.y1, world.h - 20);
  for (const [gap, a, w] of [[25, 0.1, 1], [100, 0.32, 1.4]]) {
    ctx.strokeStyle = `rgba(200,232,245,${a})`; ctx.lineWidth = w / k; ctx.beginPath();
    for (let x = Math.ceil(x0 / gap) * gap; x <= x1; x += gap) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    for (let y = Math.ceil(y0 / gap) * gap; y <= y1; y += gap) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();
  }
}
/** A ball of rubber bands. Each band is a great circle, and the half that faces you is half an ellipse. */
function drawBall(ctx) {
  const r = ball.r;
  ctx.save(); ctx.translate(ball.x, ball.y);
  for (const [g, a] of [[1.1, 0.1], [1, 0.14], [0.9, 0.16]]) { ctx.fillStyle = `rgba(4,16,26,${a})`; ctx.beginPath(); ctx.ellipse(r * 0.2, r * 0.26, r * g, r * g, 0, 0, 7); ctx.fill(); }
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = '#7d2418'; ctx.fill(); ctx.save(); ctx.clip();
  for (const b of BANDS) {
    const n = out(ball.R, b.n), s = n[2] < 0 ? -1 : 1, tilt = Math.atan2(n[1] * s, n[0] * s) + Math.PI / 2;
    for (const [c, w] of [['rgba(20,10,20,.45)', 0.2], [b.c, 0.15]]) {
      ctx.strokeStyle = c; ctx.lineWidth = r * w; ctx.beginPath();
      ctx.ellipse(0, 0, r, Math.max(0.01, r * Math.abs(n[2])), tilt, 0, Math.PI); ctx.stroke();
    }
  }
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(10,6,30,.55)');
  ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore(); ctx.restore();
}
// #endregion draw

// #region focus
/** Turn the ball where it stands so that a card faces you. */
function face(p) {
  const n = out(ball.R, p.card.n);
  if (n[2] > 0.6) return;
  const axis = cross(n, [0, 0, 1]);
  ball.spin = { axis: Math.hypot(...axis) < 1e-4 ? [1, 0, 0] : axis, left: Math.acos(clamp(n[2], -1, 1)) };
  stage.request();
}
canvas.addEventListener('focusin', (e) => {
  const p = pieces.find((q) => q.el.contains(e.target));
  if (p?.card && !drag) face(p);
});
// #endregion focus

// ---------------------------------------------------------------- hands
let drag = null, swallow = false;
/** Where a pointer is, from the middle of the ball, in ball radiuses. */
function onBall(e) {
  const c = canvas.getBoundingClientRect(), k = clamp(c.width / 360, 0.9, 1.5) * (BASE / ball.r) ** 0.34;
  return { x: ((e.clientX - c.left - c.width / 2) / k + cam.x - ball.x) / ball.r, y: ((e.clientY - c.top - c.height / 2) / k + cam.y - ball.y) / ball.r };
}
const usesDrag = (el) => el.closest?.('input[type=range], input[type=text], input[type=number], textarea');
canvas.addEventListener('pointerdown', (e) => {
  swallow = false;
  if (drag || !cam || usesDrag(e.target)) return;
  const q = onBall(e);
  if (Math.hypot(q.x, q.y) < 1.15) drag = { id: e.pointerId, ...q, sx: e.clientX, sy: e.clientY, moved: false };
}, true);
addEventListener('pointermove', (e) => {
  if (e.pointerId !== drag?.id) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8) return;
  const q = onBall(e), dx = q.x - drag.x, dy = q.y - drag.y;
  drag.moved = true; ball.spin = null;
  rotate(ball.R, [-dy, dx, 0], Math.hypot(dx, dy) * 1.15);
  drag.x = q.x; drag.y = q.y;
  stage.request();
});
const drop = (e) => { if (e.pointerId === drag?.id) { swallow = drag.moved; drag = null; stage.request(); } };
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
// A drag that turned the ball is not a tap on what was under the finger, and it doesn't scroll the page.
canvas.addEventListener('click', (e) => { if (swallow && e.isTrusted) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true);
canvas.addEventListener('touchmove', (e) => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });

let stick0 = null;
const knob = steer.querySelector('i');
steer.addEventListener('pointerdown', (e) => {
  e.preventDefault(); steer.setPointerCapture(e.pointerId);
  if (canvas.contains(document.activeElement)) document.activeElement.blur();
  stick0 = { id: e.pointerId, x: e.clientX, y: e.clientY }; steer.classList.add('on'); moveKnob(e);
});
function moveKnob(e) {
  const r = steer.getBoundingClientRect(); let x = e.clientX - stick0.x, y = e.clientY - stick0.y; const l = Math.hypot(x, y), m = 44;
  if (l > m * 1.6) { stick0.x += x * (1 - m * 1.6 / l); stick0.y += y * (1 - m * 1.6 / l); }   // the middle follows a long drag, so turning back is quick
  push.x = l < 5 ? 0 : x / Math.max(l, m); push.y = l < 5 ? 0 : y / Math.max(l, m);
  knob.style.transform = `translate(${clamp(e.clientX - r.left, 28, r.width - 28)}px, ${clamp(e.clientY - r.top, 28, r.height - 28)}px)`;
  stage.request();
}
steer.addEventListener('pointermove', (e) => { if (e.pointerId === stick0?.id) moveKnob(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) steer.addEventListener(t, (e) => { if (e.pointerId === stick0?.id) { stick0 = null; push.x = push.y = 0; steer.classList.remove('on'); } });

const keys = new Set();
let onScreen = false;
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
addEventListener('keydown', (e) => {
  if (!/^Arrow/.test(e.key) || !onScreen || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea, summary, nav, header')) return;
  e.preventDefault(); keys.add(e.key); stage.request();
});
addEventListener('keyup', (e) => keys.delete(e.key));
addEventListener('blur', () => keys.clear());
let pad = false;
addEventListener('gamepadconnected', () => { pad = true; stage.request(); });
addEventListener('gamepaddisconnected', () => { pad = false; push.x = push.y = 0; });
function pollPad() {
  if (!pad || stick0) return;
  const g = [...navigator.getGamepads()].find(Boolean), x = g?.axes[0] ?? 0, y = g?.axes[1] ?? 0, l = Math.hypot(x, y);
  push.x = l > 0.15 ? x : 0; push.y = l > 0.15 ? y : 0;
}
$('shake').addEventListener('click', shake);
// Shaking the phone: three hard jolts inside a second.
let jolts = [];
addEventListener('devicemotion', (e) => {
  const a = e.acceleration;
  if (!onScreen || !a || Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) < 16) return;
  const now = performance.now();
  if (now - (jolts.at(-1) ?? -1e9) < 90) return;
  jolts = [...jolts.filter((t) => now - t < 1000), now];
  if (jolts.length >= 3) { jolts = []; shake(); }
});

$('measure').addEventListener('click', async (e) => {
  const rows = $('bench-rows'); e.target.disabled = true; rows.replaceChildren();
  const all = [];
  for (const n of [25, 50, 100, 200, 400]) {
    const r = await bench($('bench'), n); all.push(r);
    const tr = rows.insertRow();
    tr.innerHTML = `<td>${n} on the ball</td><td>${r.facing} drawn each frame. Drawing took ${r.ms.toFixed(1)} ms and a frame ${r.frame.toFixed(1)} ms. ${r.tried ? `The hit test was right for ${r.right} of ${r.tried}${r.close ? `, and ${r.close} more went to a neighbour less than two pixels away` : ''}.` : 'The hit test needs the ball on the screen.'}</td>`;
  }
  e.target.disabled = false;
  window.__gfx?.report?.('roll-up-bench', all.map((r) => `${r.count}: ${r.ms.toFixed(1)} ms, ${r.frame.toFixed(1)} ms a frame, ${r.right}+${r.close}/${r.tried}`).join('; '), {});
});

layOut();
stage.request();
document.fonts?.ready.then(() => { if (!on().length && !frames) { layOut(); stage.request(); } });
if (stage.plain) { steer.hidden = true; document.querySelector('.actions').hidden = true; }
window.__roll = { ball, pieces, push, world, shake, face, on };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Every button facing you on a turned ball of 100 is hit where it was drawn', expect: 'pass', why: 'Turn it for 10 frames, then ask elementFromPoint() at the middle of each one and compare with the last one drawn over that point.',
    run: async () => { const r = await bench((await import('/shared/support.js')).testStage(), 100, 10); return need(r.right + r.close === r.tried, r.tried ? `${r.right} of ${r.tried} right, ${r.facing} drawn a frame, ${r.ms.toFixed(1)} ms to draw.` : 'The fixture is off the screen, so there was nothing to hit.'); } },
  { name: 'An element that stops being drawn keeps its old hit region', expect: 'pass', why: "Draw a button, then paint without it. That's why the far side of the ball has to be put away.",
    run: async () => {
      let skip = false;
      const f = await drawn('<button drawable style="all:unset;display:block;width:80px;height:40px;background:#fc0"></button>', 120, 80, (g) => { if (!skip) g.ctx.drawElementImage(g.el, 30, 20, 80, 40); });
      const r = f.cv.getBoundingClientRect(), ask = () => document.elementFromPoint(r.left + 70, r.top + 42);
      const before = ask(); skip = true; await f.redraw(); await frame(); const after = ask();
      f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().translate(5, 5).scale(0.001) }); f.el.toggleAttribute('data-t'); await frame();
      const put = ask();
      if (!before) return need(true, 'The fixture is off the screen, so there was nothing to hit.');
      return need(after === f.el && put !== f.el, `Drawn: ${before === f.el ? 'hit' : 'missed'}. Not drawn: ${after === f.el ? 'still hit' : 'missed'}. Shrunk to a point: ${put === f.el ? 'still hit' : 'missed'}.`);
    } },
  { name: 'The mat can be cleared', expect: 'pass', why: 'Take the pieces smallest first and check that the ball is always big enough for the next one.',
    run: async () => {
      let area = 0; const stuck = [];
      for (const p of [...pieces].sort((a, b) => a.size - b.size)) { if (p.size > Math.sqrt(BASE * BASE + GROW * area)) stuck.push(p.el.textContent.trim().slice(0, 14)); area += p.w * p.h; }
      return need(!stuck.length, stuck.length ? `Too big for the ball: ${stuck.join(', ')}.` : `All ${pieces.length} fit in turn. The ball ends up ${(Math.sqrt(BASE * BASE + GROW * area) / BASE).toFixed(1)} times its first size.`);
    } },
];
runTests($('tests'), stage.plain ? [] : tests);
