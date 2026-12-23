// Pull a Christmas cracker. The paper is an HTML element. Two fingers pull its two ends apart until it bangs, and a
// crown, a joke and a toy fall out onto the table. They're inert in the air and live once they land.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, easeOut, back, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('table'), paper = $('paper'), crown = $('crown'), toy = $('toy'), joke = $('joke'), status = $('status'), sound = $('sound');
const inside = [crown, toy, joke];
const say = (text) => { status.textContent = text; };

const JOKES = [
  ['What do snowmen eat for breakfast?', 'Snowflakes.'],
  ['What do you call a man who claps at Christmas?', 'Santa Clause.'],
  ['Why did the turkey join the band?', 'Because it had the drumsticks.'],
  ['What do you get if you cross a snowman with a vampire?', 'Frostbite.'],
  ['Who hides in the bakery at Christmas?', 'A mince spy.'],
  ['How does Good King Wenceslas like his pizza?', 'Deep pan, crisp and even.'],
  ['What do angry mice send at Christmas?', 'Cross-mouse cards.'],
  ['Why are Christmas trees bad at knitting?', 'They keep dropping their needles.'],
  ['What does Father Christmas do in his garden?', 'Hoe, hoe, hoe.'],
  ['What do you call a cat on the beach at Christmas?', 'Sandy Claws.'],
  ['What do elves learn at school?', 'The elf-abet.'],
  ['What do you call an old snowman?', 'Water.'],
];
const PAPERS = ['', 'green', 'blue', 'gold'], HATS = ['#f06292', '#ffb300', '#7e57c2', '#26a69a', '#ef5350', '#42a5f5'], TOYS = ['top', 'die', 'whistle'];
let count = 0;

// #region tube
// The paper's picture, copied out of the canvas when it changes, and the two halves built from it.
const copy = document.createElement('canvas'), shade = document.createElement('canvas');
let dirty = true, halves = null, tearU = 0.5, tear = [], fibres = [];
shade.width = 1; shade.height = 64;
{
  const g = shade.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(0,0,0,.62)'); grad.addColorStop(0.12, 'rgba(0,0,0,.18)'); grad.addColorStop(0.27, 'rgba(255,255,255,.42)');
  grad.addColorStop(0.36, 'rgba(255,255,255,.06)'); grad.addColorStop(0.7, 'rgba(0,0,0,0)'); grad.addColorStop(0.9, 'rgba(0,0,0,.35)'); grad.addColorStop(1, 'rgba(0,0,0,.7)');
  g.fillStyle = grad; g.fillRect(0, 0, 1, 64);
}
const bump = (u, c, w) => Math.exp(-(((u - c) / w) ** 2));
/** How tall the tube is at a point along it, 0 to 1: pinched at the two crimps, a little flared at the ends. */
const profile = (u) => 1 - 0.46 * (bump(u, 0.2, 0.03) + bump(u, 0.8, 0.03)) + 0.08 * (bump(u, 0, 0.05) + bump(u, 1, 0.05));
const GRIP = [0.09, 0.91];

/** One half as a picture of its own, with the point you hold it by. */
function half(side, PW, PH, k) {
  // The half starts on a whole device pixel of the paper, so that the strips below line up with the pixels.
  const first = side ? Math.round((tearU - 0.03) * PW * k) : 0, u0 = first / k / PW, u1 = side ? 1 : tearU + 0.03, edge = Math.round(8 * k), pad = edge / k, w = (u1 - u0) * PW + pad * 2, h = PH * 1.2 + pad * 2, cy = h / 2;
  const cv = document.createElement('canvas'); cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
  const g = cv.getContext('2d'); g.scale(k, k);
  const X = (u) => (u - u0) * PW + pad;
  // Cut it out: pinked at the far end, the zigzag of the tear at the near one.
  g.beginPath();
  const pink = [];
  for (let y = -PH, i = 0; y <= PH; y += 4, i++) pink.push([side ? X(1) - (i % 2) * 4 : X(0) + (i % 2) * 4, cy + y]);
  const cut = tear.map(([dx, y]) => [X(tearU) + dx, cy + y]);
  const path = side ? [...cut, ...pink.reverse()] : [...pink, ...cut.reverse()];
  path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath(); g.clip();
  // The paper in strips, each as tall as the tube is there, then a strip of shading over each one.
  // Whole device pixels and no overlap: a doubled column of shading shows as a fine line.
  g.setTransform(1, 0, 0, 1, 0, 0);
  const wide = Math.max(1, Math.round(2 * k)), strips = [];
  for (let x = first; x < Math.min(copy.width, u1 * PW * k); x += wide) { const f = profile((x + wide / 2) / k / PW); strips.push([x, edge + x - first, f, PH * f * k]); }
  for (const [x, to, , t] of strips) g.drawImage(copy, x, 0, wide, PH * k, to, cy * k - t / 2, wide, t);
  g.globalCompositeOperation = 'source-atop';
  for (const [, to, f, t] of strips) { g.globalAlpha = clamp(0.85 + 1.2 * (1 - f)); g.drawImage(shade, to, cy * k - t / 2, wide, t); }
  return { cv, w, h, gx: X(GRIP[side]), gy: cy, cut: tear.map(([dx, y]) => [X(tearU) + dx - X(GRIP[side]), y]) };
}

/** Copy the paper's picture out of the canvas. Called in the paint event, so nobody sees it there. */
function capture(ctx, PW, PH) {
  if (!put(ctx, paper, 0, 0, PW, PH)) return false;
  const k = canvas.width / canvas.clientWidth;
  copy.width = Math.ceil(PW * k); copy.height = Math.ceil(PH * k);
  copy.getContext('2d').drawImage(canvas, 0, 0, copy.width, copy.height, 0, 0, copy.width, copy.height);
  ctx.clearRect(0, 0, PW + 2, PH + 2);
  park(canvas, paper);
  halves = [half(0, PW, PH, k), half(1, PW, PH, k)];
  dirty = false;
  return true;
}
// #endregion tube

// #region tug
// Each end is held by one pointer, or by nobody. Where it is, as an offset from where it rests.
const ends = [{ x: 0, y: 0, by: null, from: null }, { x: 0, y: 0, by: null, from: null }];
let phase = 'whole', stretch = 0, snapAt = 90, limit = 90, auto = 0, buzzed = 0;
/** Where each thing goes on the table, in CSS pixels. Every child of the canvas is laid out at 0, 0, so its place is decided here. */
const spot = (el, W = canvas.clientWidth) => el === paper ? [W * 0.08, 70] : el === crown ? [W * 0.05, 218] : el === toy ? [W * 0.94 - toy.offsetWidth, 210] : [W * 0.05, 362];
const box = () => { const [L, T] = spot(paper); return { L, T, PW: paper.offsetWidth, PH: paper.offsetHeight }; };
const restOf = (i, b) => [b.L + GRIP[i] * b.PW, b.T + b.PH / 2];
const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

canvas.addEventListener('pointerdown', (e) => {
  if (phase !== 'whole') return;
  const b = box(), [x, y] = local(e);
  if (Math.abs(y - (b.T + b.PH / 2)) > b.PH * 0.95) return;
  const u = (x - b.L) / b.PW, want = u < 0.38 ? 0 : u > 0.62 ? 1 : -1;
  if (want < 0 || ends[want].by !== null) return;
  const end = ends[want], [rx, ry] = restOf(want, b);
  end.by = e.pointerId; end.room = Math.max(0, (want ? innerWidth - e.clientX : e.clientX) - 6); end.from = [x - (rx + end.x), y - (ry + end.y)];
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  e.preventDefault();
  stage.request();
});
canvas.addEventListener('pointermove', (e) => {
  const end = ends.find((n) => n.by === e.pointerId);
  if (!end) return;
  const b = box(), i = ends.indexOf(end), [x, y] = local(e), [rx, ry] = restOf(i, b);
  end.x = x - end.from[0] - rx; end.y = clamp(y - end.from[1] - ry, -60, 60);
  stage.request();
});
const letGo = (e) => { for (const end of ends) if (end.by === e.pointerId) end.by = null; stage.request(); };
canvas.addEventListener('pointerup', letGo);
canvas.addEventListener('pointercancel', letGo);

/** Move the ends one frame on, and return where the two halves are held, the gap and how hard it's pulled. */
function pull(dt, b) {
  if (auto) { auto += dt; const s = 30 * auto * auto + 10 * auto; ends[0].x = -s / 2; ends[1].x = s / 2; ends[0].y = ends[1].y = 0; }
  for (const end of ends) if (end.by === null && !auto) { const f = Math.min(1, dt * 14); end.x -= end.x * f; end.y -= end.y * f; }
  const [ax, ay] = restOf(0, b), [bx, by] = restOf(1, b), p0 = [ax + ends[0].x, ay + ends[0].y], p1 = [bx + ends[1].x, by + ends[1].y];
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1, rest = bx - ax;
  stretch = len - rest;
  const dir = [dx / len, dy / len], mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
  // A finger that starts near the side of the screen can't go far, so the cracker needs no more pull than there's room for.
  const room = ends.reduce((sum, end) => sum + (end.by === null ? 0 : end.room), 0);
  limit = auto || !room ? snapAt : Math.min(snapAt, Math.max(10, room * 0.75));
  // The paper gives a little and the finger runs ahead of it.
  const gap = Math.max(0, stretch) * 0.5, reach = rest / 2 + gap / 2, tension = clamp(stretch / limit);
  const shake = tension * tension * 1.8, jit = () => (Math.random() - 0.5) * shake;
  const steps = Math.floor(tension * 3);
  if (steps > buzzed) { buzzed = steps; buzz(8); } else if (steps < buzzed) buzzed = steps;
  return { at: [[mid[0] - dir[0] * reach + jit(), mid[1] - dir[1] * reach + jit()], [mid[0] + dir[0] * reach + jit(), mid[1] + dir[1] * reach + jit()]], angle: Math.atan2(dy, dx), dir, gap, tension };
}
// #endregion tug

// #region bang
let pieces = [], smoke = [], sparks = [], flash = 0, bangAt = 0, perfFrames = 0, perfSent = false;
const puff = document.createElement('canvas');
{
  puff.width = puff.height = 64; const g = puff.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(225,220,210,1)'); r.addColorStop(0.5, 'rgba(200,195,188,.55)'); r.addColorStop(1, 'rgba(190,185,180,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
}
function snap(pose, b) {
  phase = 'snapped'; bangAt = performance.now(); perfFrames = 0;
  for (const end of ends) { end.by = null; end.x = end.y = 0; }
  auto = 0;
  const [p0, p1] = pose.at, still = reducedMotion(), kick = 300 + stretch * 1.5;
  const goal = [[restOf(0, b)[0] - 18, restOf(0, b)[1] + 14, -0.12], [restOf(1, b)[0] + 18, restOf(1, b)[1] + 10, 0.14]];
  pieces = [p0, p1].map((p, i) => {
    const s = i ? 1 : -1;
    return still ? { x: goal[i][0], y: goal[i][1], a: goal[i][2], vx: 0, vy: 0, va: 0, goal: goal[i] }
      : { x: p[0], y: p[1], a: pose.angle, vx: pose.dir[0] * kick * s, vy: pose.dir[1] * kick * s - 120, va: s * (2 + Math.random() * 2), goal: goal[i] };
  });
  const tx = (p0[0] + p1[0]) / 2, ty = (p0[1] + p1[1]) / 2;
  if (!still) {
    flash = 1;
    for (let i = 0; i < 38; i++) { const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 150; smoke.push({ x: tx + (Math.random() - 0.5) * 20, y: ty + (Math.random() - 0.5) * 16, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 30, r: 10 + Math.random() * 14, t: 0, life: 1.3 + Math.random() * 1.1 }); }
    for (let i = 0; i < 16; i++) { const a = Math.random() * Math.PI * 2, v = 180 + Math.random() * 260; sparks.push({ x: tx, y: ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.25 + Math.random() * 0.25 }); }
  }
  bang();
  buzz([45, 30, 20]);
  launch(tx, ty, still);
  say(`Bang${sound.checked && !ready() ? ' (no sound this time: a phone lets a page make sound only once a finger has been lifted, so pull another)' : ''}. The joke: ${joke.textContent.replace(/\?/, '? ')}`);
}
function movePieces(dt) {
  for (const p of pieces) {
    p.vx += ((p.goal[0] - p.x) * 26 - p.vx * 6) * dt; p.vy += ((p.goal[1] - p.y) * 26 - p.vy * 6) * dt; p.va += ((p.goal[2] - p.a) * 30 - p.va * 6) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
  }
  for (const s of smoke) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= Math.exp(-dt * 2.2); s.vy = s.vy * Math.exp(-dt * 2.2) - 14 * dt; s.r += 26 * dt; }
  for (const s of sparks) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 500 * dt; }
  smoke = smoke.filter((s) => s.t < s.life); sparks = sparks.filter((s) => s.t < s.life); flash = Math.max(0, flash - dt * 7);
}
function drawBang(ctx) {
  for (const s of smoke) { ctx.globalAlpha = 0.8 * (1 - s.t / s.life) ** 1.3; ctx.drawImage(puff, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2); }
  ctx.globalAlpha = 1; ctx.lineCap = 'round';
  for (const s of sparks) { const f = 1 - s.t / s.life; ctx.strokeStyle = `rgba(255,${180 + 60 * f | 0},90,${f})`; ctx.lineWidth = 2.2 * f + 0.5; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); ctx.stroke(); }
}

let ac = null;
// Web Audio only starts after the page has been activated, and on a phone a finger going down doesn't activate it:
// lifting it does. A cracker pulled straight after the page opens bangs before the first finger is lifted, so the
// sound came late on my phone. So the sound starts from the tick box or from any finger lifted, and a bang with no
// running sound is silent rather than late, and says so.
function audio() { if (!sound.checked) return null; try { ac ??= new AudioContext({ latencyHint: 'interactive' }); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } return ac; }
const ready = () => (audio()?.state === 'running' ? ac : null);
for (const t of ['pointerup', 'keydown']) addEventListener(t, () => { if (sound.checked) audio(); }, { capture: true });
sound.addEventListener('change', () => { if (sound.checked) audio(); else ac?.suspend(); });
/** navigator.vibrate() is refused before the page has been activated, so ask first. */
const buzz = (p) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(p); };
function bang() {
  const a = ready(); if (!a) return;
  const t = a.currentTime, n = a.createBufferSource(), buf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * 0.06));
  n.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 0.6;
  const g = a.createGain(); g.gain.setValueAtTime(1.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  n.connect(f).connect(g).connect(a.destination); n.start(t);
  const o = a.createOscillator(), og = a.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.2);
  og.gain.setValueAtTime(0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(og).connect(a.destination); o.start(t); o.stop(t + 0.3);
}
// #endregion bang

// #region contents
// Each thing flies from the tear to where its CSS puts it. It's inert until it gets there.
let flights = [];
function launch(x, y, still) {
  const big = tearU > 0.5 ? -1 : 1;
  flights = inside.map((el, i) => ({ el, x0: x + big * 20, y0: y, t: still ? 1 : -0.12 * i, dur: 0.85 + 0.18 * i, spin: (Math.random() - 0.5) * 9, lift: 90 + Math.random() * 60, landed: false }));
  if (still) for (const f of flights) land(f);
}
function land(f) { f.landed = true; f.el.inert = false; f.el.toggleAttribute('data-landed', true); }
function drawInside(ctx, dt) {
  for (const f of flights) {
    const el = f.el, w = el.offsetWidth, h = el.offsetHeight, [x1, y1] = spot(el);
    if (!f.landed) {
      f.t += dt / f.dur;
      if (f.t <= 0) { park(canvas, el); continue; }
      if (f.t >= 1) land(f);
    }
    if (f.landed) { drawToy(ctx, el, x1, y1, w, h, dt); continue; }
    // In the air: along an arc, turning over, growing from folded up to its full size.
    const t = f.t, e = easeOut(t), cx = lerp(f.x0, x1 + w / 2, e), cy = lerp(f.y0, y1 + h / 2, t) - f.lift * 4 * t * (1 - t), s = lerp(0.18, 1, back(t));
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(f.spin * (1 - e)); ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 10 * (1 - t) + 4;
    put(ctx, el, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}
// #endregion contents

// #region toys
// The toy is a button. What it does depends on what came out of the cracker.
let spin = 0, turn = 0, wobble = 0, tumble = 0;
toy.addEventListener('click', () => {
  const kind = toy.dataset.kind;
  if (kind === 'top') { spin = 22; say('The top is spinning.'); }
  if (kind === 'die') { tumble = 1; toy.textContent = String(1 + Math.floor(Math.random() * 6)); say(`The die rolled a ${toy.textContent}.`); }
  if (kind === 'whistle') { wobble = 1; whistle(); say('Peep.'); }
  stage.request();
});
function drawToy(ctx, el, x, y, w, h, dt) {
  if (el !== toy) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4; put(ctx, el, x, y, w, h); ctx.restore(); return; }
  spin *= Math.exp(-dt * 0.55); if (spin < 0.2) spin = 0; turn += spin * dt; wobble = Math.max(0, wobble - dt * 1.6); tumble = Math.max(0, tumble - dt * 1.8);
  const lean = spin ? Math.sin(turn * 0.35) * (3 / (1 + spin)) : 0, hop = -Math.abs(Math.sin(tumble * 9)) * 26 * tumble;
  ctx.save(); ctx.translate(x + w / 2 + lean, y + h / 2 + hop);
  ctx.rotate(turn + tumble * tumble * 7 + Math.sin(wobble * 40) * 0.08 * wobble);
  ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6 - hop * 0.2;
  put(ctx, el, -w / 2, -h / 2, w, h);
  ctx.restore();
}
function whistle() {
  const a = ready(); if (!a) return;
  const t = a.currentTime, o = a.createOscillator(), g = a.createGain(), v = a.createOscillator(), vg = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(2100, t + 0.35); o.frequency.exponentialRampToValueAtTime(1300, t + 0.8);
  v.frequency.value = 14; vg.gain.value = 40; v.connect(vg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  o.connect(g).connect(a.destination); o.start(t); v.start(t); o.stop(t + 0.95); v.stop(t + 0.95);
}
function fill() {
  const [q, a] = JOKES[count % JOKES.length], kind = TOYS[count % TOYS.length];
  joke.replaceChildren(Object.assign(document.createElement('b'), { textContent: q }), a);
  toy.dataset.kind = kind; toy.textContent = kind === 'die' ? '6' : kind === 'whistle' ? 'Blow' : '';
  toy.setAttribute('aria-label', kind === 'top' ? 'Spinning top, tap to spin it' : kind === 'die' ? 'Die, tap to roll it' : 'Whistle, tap to blow it');
  crown.textContent = '';
  crown.style.setProperty('--hat', HATS[count % HATS.length]);
  paper.className = `paper ${PAPERS[count % PAPERS.length]}`.trim();
  tearU = 0.5 + (Math.random() - 0.5) * 0.18; snapAt = 70 + Math.random() * 50;
  tear = []; for (let y = -70, i = 0; y <= 70; y += 7, i++) tear.push([(i % 2 ? 5 : -5) + (Math.random() - 0.5) * 3, y]);
  fibres = Array.from({ length: 9 }, () => ({ y: (Math.random() - 0.5) * 0.8, breaks: 0.25 + Math.random() * 0.7 }));
  auto = 0; for (const end of ends) { end.x = end.y = 0; end.by = null; }
  for (const el of inside) { el.inert = true; el.removeAttribute('data-landed'); }
  spin = turn = wobble = tumble = 0; flights = []; pieces = []; dirty = true; phase = 'whole';
}
// #endregion toys

// ---------------------------------------------------------------- the table, the frame and the buttons
let last = 0, bg = null, slide = 0;
function cloth(W, H) {
  const k = canvas.width / canvas.clientWidth, cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
  const g = cv.getContext('2d'); g.scale(k, k);
  const r = g.createRadialGradient(W * 0.5, H * 0.3, 10, W * 0.5, H * 0.45, Math.max(W, H) * 0.8);
  r.addColorStop(0, '#1d5a3f'); r.addColorStop(0.6, '#103a29'); r.addColorStop(1, '#071a12'); g.fillStyle = r; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.06; g.fillStyle = '#fff';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
  g.globalAlpha = 1;
  for (let i = 0; i < 26; i++) { const x = (i * 97.13 % 1) * 0 + ((i * 0.6180339) % 1) * W, y = ((i * 0.7548776) % 1) * H; g.fillStyle = i % 3 ? '#f2c14e' : '#e53935'; g.globalAlpha = 0.55; g.beginPath(); g.arc(x, y, 1.6 + (i % 4) * 0.5, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  return { cv, W, H };
}
function drawHalf(ctx, i, x, y, a, lift) {
  const s = halves[i];
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 10 + lift; ctx.shadowOffsetY = 6 + lift * 0.4;
  ctx.drawImage(s.cv, -s.gx, -s.gy, s.w, s.h);
  ctx.restore();
}
/** What shows in the gap while you pull: the snap strip and a few paper fibres still holding on. */
function drawGap(ctx, pose, b) {
  if (pose.gap < 0.5) return;
  const [p0, p1] = pose.at, [s0, s1] = halves, n = [-pose.dir[1], pose.dir[0]];
  const e0 = [p0[0] + pose.dir[0] * (s0.cut[0][0] + 2), p0[1] + pose.dir[1] * (s0.cut[0][0] + 2)], e1 = [p1[0] + pose.dir[0] * (s1.cut[0][0] - 2), p1[1] + pose.dir[1] * (s1.cut[0][0] - 2)];
  ctx.save();
  ctx.strokeStyle = '#efe3c4'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(...e0); ctx.lineTo(...e1); ctx.stroke();
  ctx.fillStyle = '#7a5230'; ctx.beginPath(); ctx.arc((e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2, 2.6, 0, Math.PI * 2); ctx.fill();
  for (const f of fibres) {
    if (pose.tension > f.breaks) continue;
    const off = f.y * b.PH;
    ctx.strokeStyle = `rgba(255,240,230,${0.8 - pose.tension * 0.6})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(e0[0] + n[0] * off, e0[1] + n[1] * off); ctx.quadraticCurveTo((e0[0] + e1[0]) / 2 + n[0] * (off + 3), (e0[1] + e1[1]) / 2 + n[1] * (off + 3), e1[0] + n[0] * off, e1[1] + n[1] * off); ctx.stroke();
  }
  ctx.restore();
}

const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  const b = box();
  if (dirty && !capture(ctx, b.PW, b.PH)) return true;
  if (!bg || bg.W !== W || bg.H !== H) bg = cloth(W, H);
  ctx.drawImage(bg.cv, 0, 0, W, H);
  if (slide) { slide = Math.max(0, slide - dt * 2.6); ctx.translate(W * slide * slide, 0); }
  let busy = !!slide;
  if (phase === 'whole') {
    const pose = pull(dt, b);
    drawGap(ctx, pose, b);
    const lift = ends.some((n) => n.by !== null) || auto ? 8 : 0;
    drawHalf(ctx, 0, ...pose.at[0], pose.angle, lift); drawHalf(ctx, 1, ...pose.at[1], pose.angle, lift);
    if (stretch >= limit) snap(pose, b);
    busy ||= ends.some((n) => n.by !== null || Math.abs(n.x) + Math.abs(n.y) > 0.3) || !!auto;
  }
  if (phase === 'snapped') {
    movePieces(dt);
    pieces.forEach((p, i) => drawHalf(ctx, i, p.x, p.y, p.a, 0));
    drawInside(ctx, dt);
    drawBang(ctx);
    if (flash) { const [p0, p1] = [pieces[0], pieces[1]], x = (p0.x + p1.x) / 2, y = (p0.y + p1.y) / 2, r = ctx.createRadialGradient(x, y, 0, x, y, 120); r.addColorStop(0, `rgba(255,250,220,${flash})`); r.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = r; ctx.fillRect(x - 120, y - 120, 240, 240); }
    busy ||= smoke.length > 0 || flights.some((f) => !f.landed) || pieces.some((p) => Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.va) > 0.5) || spin > 0 || wobble > 0 || tumble > 0;
    if (!perfSent && ++perfFrames && now - bangAt > 1500) { perfSent = true; window.__gfx?.report?.('cracker-perf', `${(perfFrames / ((now - bangAt) / 1000)).toFixed(0)} paints a second after the bang`, { W, H, frames: perfFrames }); }
  } else for (const el of inside) park(canvas, el);
  if (!busy) last = 0;
  return busy;
});
canvas.addEventListener('paint', (e) => { if (e.changedElements && [...e.changedElements].includes(paper)) dirty = true; });

$('pull').addEventListener('click', () => { audio(); if (phase === 'whole' && !auto) { auto = 0.001; say('Pulling…'); stage.request(); } });
$('again').addEventListener('click', () => { count++; fill(); slide = reducedMotion() ? 0 : 1; say('A new cracker. Pull it.'); stage.request(); });
fill();
if (stage.plain) for (const el of inside) el.inert = false;
window.__cracker = { spot, get phase() { return phase; }, get stretch() { return stretch; }, get snapAt() { return snapAt; }, get limit() { return limit; }, ends, get flights() { return flights; } };

// ---------------------------------------------------------------- live checks
const press = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true }));
const tests = [
  { name: 'Two touches on one canvas are two pointers', expect: 'pass', why: 'Send two touch pointers with different ids to a fixture canvas, move them apart and follow each one by its pointerId',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:240px;height:60px;background:#b3121f"></div>', 240, 60), held = new Map();
      f.cv.addEventListener('pointerdown', (e) => held.set(e.pointerId, [e.clientX]));
      f.cv.addEventListener('pointermove', (e) => held.get(e.pointerId)?.push(e.clientX));
      const r = f.cv.getBoundingClientRect(), y = r.top + 30;
      press(f.el, 'pointerdown', 11, r.left + 30, y); press(f.el, 'pointerdown', 12, r.left + 210, y);
      for (let i = 1; i <= 4; i++) { press(f.el, 'pointermove', 11, r.left + 30 - i * 5, y); press(f.el, 'pointermove', 12, r.left + 210 + i * 5, y); }
      const a = held.get(11), b = held.get(12);
      return need(a && b && a.at(-1) < a[0] && b.at(-1) > b[0], a && b ? `Two pointers, ${a.length} and ${b.length} positions. One went left ${a[0] - a.at(-1)} px, the other right ${b.at(-1) - b[0]} px.` : `${held.size} pointer${held.size === 1 ? '' : 's'} seen.`);
    } },
  { name: 'An inert element in the canvas takes no tap, and takes it once inert is off', expect: 'pass', why: 'Draw a button with inert, ask elementFromPoint() for its middle, take inert off and ask again',
    run: async () => {
      const f = await drawn('<button drawable inert style="all:revert;margin:0;width:160px;height:60px;border:0;background:#26a69a;font:20px system-ui">Toy</button>', 200, 80);
      const r = f.cv.getBoundingClientRect(), at = () => document.elementFromPoint(r.left + 80, r.top + 30);
      const before = at(); f.el.inert = false; await f.redraw(); await tick(); const after = at();
      return need(before !== f.el && after === f.el, `With inert: ${before === f.el ? 'the button' : before?.localName ?? 'nothing'}. Without: ${after === f.el ? 'the button' : after?.localName ?? 'nothing'}.`);
    } },
  { name: 'The canvas can be copied into a plain canvas in the paint event', expect: 'pass', why: 'Draw red paper, copy the canvas with drawImage() into a second canvas inside the same paint event, clear the first, and read the copy',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:120px;height:40px;background:rgb(200,20,30)"></div>', 120, 40), copy2 = document.createElement('canvas');
      copy2.width = f.cv.width; copy2.height = f.cv.height;
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(f.el, 0, 0, 120, 40); copy2.getContext('2d').drawImage(f.cv, 0, 0); f.ctx.clearRect(0, 0, 120, 40); r(); }, { once: true }); f.cv.requestPaint(); });
      const g = document.createElement('canvas'); g.width = copy2.width; g.height = copy2.height; const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(copy2, 0, 0);
      const [R, G, B, A] = c.getImageData(60, 20, 1, 1).data, left = pixels(f).data[(20 * f.cv.width + 60) * 4 + 3];
      return need(R > 180 && G < 60 && A > 200 && left === 0, `The copy is rgb(${R}, ${G}, ${B}) at ${A} alpha. The canvas itself is left with alpha ${left}.`);
    } },
  { name: 'Rolling the die raises a paint event for the die', expect: 'pass', why: 'Change the number on a drawn button and read changedElements',
    run: async () => {
      const f = await drawn('<button drawable style="all:revert;margin:0;width:80px;height:80px;font:40px system-ui">6</button>', 100, 100); await tick(); await tick();
      const got = await namedBy(f, () => { f.el.textContent = '3'; });
      return need(got?.includes(f.el), got ? `${got.length} element named, ${got.includes(f.el) ? 'the die' : 'not the die'}.` : 'No paint event named the die.');
    } },
  { name: 'The joke in a drawn element can be selected', expect: 'pass', why: 'Select the text of a drawn paragraph with a Range and read it back from the selection',
    run: async () => {
      const f = await drawn('<p drawable style="margin:0;width:260px;font:16px Georgia;user-select:text"><b>Who hides in the bakery?</b> A mince spy.</p>', 280, 60);
      const sel = getSelection(), saved = sel.rangeCount ? sel.getRangeAt(0) : null, r = document.createRange(); r.selectNodeContents(f.el);
      sel.removeAllRanges(); sel.addRange(r); const text = sel.toString(); sel.removeAllRanges(); if (saved) sel.addRange(saved);
      return need(text.includes('mince spy'), `The selection reads "${text}".`);
    } },
];
runTests($('tests'), supported ? tests : []);
