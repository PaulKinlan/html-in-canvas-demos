// An ice rink. The words are painted faintly under the ice. Skaters steer by the words' ink and their blades scratch
// the ice where there's a letter under them. Edit the words and a resurfacing machine clears the ice first.
import { banner, runTests } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('rink'), words = $('words'), many = $('many');
const say = (text) => { $('status').textContent = text; };
const STEP = 1 / 60, CELL = 3, TAU = Math.PI * 2;
const COATS = ['#c62f3b', '#1f7a4d', '#e0a21b', '#2f4fa8', '#8a3f9e', '#d9632b', '#24858c', '#b33a72', '#57702a', '#5b4a9c'];
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// #region ink
/** The letters as a map: `on(x, y)` says if there's ink there, and `todo` lists the 3 px squares still to be carved. */
function inkMap({ data, width, height }, k, x0 = 0, y0 = 0) {
  const w = Math.floor(width / k), h = Math.floor(height / k), gw = Math.ceil(w / CELL), gh = Math.ceil(h / CELL), cuts = new Uint8Array(gw * gh), todo = [];
  // The caret is in the picture too while you type. It's red and the words are navy, so red isn't ink.
  const dark = (i) => data[i + 3] > 120 && data[i] < 110;
  const on = (x, y) => { const i = Math.floor(x - x0), j = Math.floor(y - y0); return i >= 0 && j >= 0 && i < w && j < h && dark((Math.floor((j + 0.5) * k) * width + Math.floor((i + 0.5) * k)) * 4); };
  const cell = (x, y) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((y - y0) / CELL); return i >= 0 && j >= 0 && i < gw && j < gh ? j * gw + i : -1; };
  const middle = (c) => [x0 + ((c % gw) + 0.5) * CELL, y0 + (Math.floor(c / gw) + 0.5) * CELL];
  for (let c = 0; c < gw * gh; c++) if (on(...middle(c))) todo.push(c);
  return { on, cell, middle, cuts, todo, total: todo.length };
}
// #endregion ink

// #region skaters
const NEED = 2; // how many times a square is cut before it counts as carved
/** The next bit of letter for a skater: something just ahead if there is any, or else the easiest of 40 at random. */
function choose(s, ink) {
  let best = null, low = Infinity;
  for (const r of [9, 16, 25, 36]) for (let a = -1; a <= 1; a += 0.25) {
    const x = s.x + Math.cos(s.a + a) * r, y = s.y + Math.sin(s.a + a) * r, c = ink.cell(x, y), score = Math.abs(a) * 22 - r * 0.3 + Math.random() * 6;
    if (c >= 0 && ink.cuts[c] < NEED && ink.on(x, y) && score < low) { low = score; best = [x, y]; }
  }
  if (best) return best;
  for (let i = 0; i < 40 && ink.todo.length; i++) {
    const j = Math.floor(Math.random() * ink.todo.length), c = ink.todo[j];
    if (ink.cuts[c] >= NEED) { ink.todo[j] = ink.todo.at(-1); ink.todo.pop(); continue; }
    const [x, y] = ink.middle(c), score = Math.hypot(x - s.x, y - s.y) + Math.abs(angle(Math.atan2(y - s.y, x - s.x) - s.a)) * 34;
    if (score < low) { low = score; best = [x, y]; }
  }
  return best;
}
/** One step for one skater. They can only turn so fast, so they swing round in curves. `cut` is told where the blades went. */
function skate(s, goal, dt, ink, cut, slow = false) {
  const dx = goal[0] - s.x, dy = goal[1] - s.y, far = Math.hypot(dx, dy), off = angle(Math.atan2(dy, dx) - s.a);
  const want = slow ? clamp(far * 3, 26, 190) : s.top * (1 - 0.4 * Math.min(1, Math.abs(off)));
  s.v += (want - s.v) * Math.min(1, dt * 3.5);
  const most = (2.6 + 560 / Math.max(s.v, 24)) * dt, turn = clamp(off * dt * 9, -most, most);
  s.lean += (turn / dt - s.lean) * Math.min(1, dt * 8); s.stride += dt * (3.4 + s.v / 55);
  s.a += turn + Math.sin(s.stride) * 0.012;
  const x = s.x, y = s.y; s.x += Math.cos(s.a) * s.v * dt; s.y += Math.sin(s.a) * s.v * dt;
  if (cut) {
    // Two blades, in pieces short enough to stop at the edge of a letter.
    const n = Math.max(1, Math.ceil((s.v * dt) / 1.5)), nx = -Math.sin(s.a) * 1.5, ny = Math.cos(s.a) * 1.5;
    for (let i = 0; i < n; i++) for (const e of [-1, 1]) {
      const ax = x + ((s.x - x) * i) / n + nx * e, ay = y + ((s.y - y) * i) / n + ny * e, bx = x + ((s.x - x) * (i + 1)) / n + nx * e, by = y + ((s.y - y) * (i + 1)) / n + ny * e, deep = ink.on(bx, by), c = deep ? ink.cell(bx, by) : -1;
      cut(ax, ay, bx, by, deep);
      if (c >= 0 && c !== s.on[e]) { s.on[e] = c; if (ink.cuts[c] < 255) ink.cuts[c]++; }
    }
  }
  return far;
}
const skater = (x, y, i) => ({ x, y, a: -Math.PI / 2, v: 0, top: 165 + Math.random() * 60, lean: 0, stride: Math.random() * 6, on: {}, goal: null, age: 0, coat: COATS[i % COATS.length], hat: COATS[(i + 3) % COATS.length] });
/** Skate towards the letters until there's nearly nothing left to carve. */
function carve(s, dt, ink, cut) {
  s.age += dt;
  if (!s.goal || s.age > 1.6 || Math.hypot(s.goal[0] - s.x, s.goal[1] - s.y) < 6) { s.goal = choose(s, ink); s.age = 0; }
  if (s.goal) skate(s, s.goal, dt, ink, cut);
}
const left = (ink) => { let n = 0; for (const c of ink.todo) if (ink.cuts[c] < NEED) n++; return n; };
// #endregion skaters

// ---------------------------------------------------------------- the ice, and what's been cut into it
const ice = document.createElement('canvas'), cuts = document.createElement('canvas'), copy = document.createElement('canvas');
let ink = null, crew = [], phase = 'skate', fresh = true, wait = 0, clock = 0, checkIn = 0, began = 0, size = '';
const rinkBox = (W, H) => ({ x: 12, y: 12, w: W - 24, h: H - 74 });
const place = (W, H) => { const r = rinkBox(W, H); return [(W - words.offsetWidth) / 2, r.y + (r.h - words.offsetHeight) / 2]; };
function rounded(g, r, rad) { g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, rad); }
function makeIce(W, H, k) {
  for (const c of [ice, cuts]) { c.width = Math.ceil(W * k); c.height = Math.ceil(H * k); }
  const g = ice.getContext('2d'), r = rinkBox(W, H); g.scale(k, k);
  g.fillStyle = '#e9eef4'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(120,150,185,${0.05 + Math.random() * 0.08})`; g.beginPath(); g.ellipse(Math.random() * W, Math.random() * H, 3 + Math.random() * 14, 2 + Math.random() * 5, 0, 0, TAU); g.fill(); }
  g.save(); rounded(g, r, 54); g.clip();
  const f = g.createLinearGradient(0, r.y, W * 0.5, r.y + r.h); f.addColorStop(0, '#6fa6cc'); f.addColorStop(0.5, '#5790bb'); f.addColorStop(1, '#4479a6'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  // Light from the lamps round the rink lies on the ice, and old frost shows through it.
  for (const [x, y] of [[0.12, 0.1], [0.88, 0.14], [0.2, 0.9], [0.85, 0.86]]) { const l = g.createRadialGradient(W * x, r.y + r.h * y, 0, W * x, r.y + r.h * y, 120); l.addColorStop(0, 'rgba(255,226,170,.42)'); l.addColorStop(1, 'rgba(255,226,170,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H); }
  g.lineWidth = 0.6; for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.08})`; g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 20 + Math.random() * 120, Math.random() * TAU, Math.random() * TAU); g.stroke(); }
  g.restore();
  // The boards, with a gap at the bottom to get on and off.
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(W / 2 - 46, r.y + r.h - 12, 92, 24); g.clip('evenodd');
  g.shadowColor = 'rgba(20,40,70,.5)'; g.shadowBlur = 8; g.shadowOffsetY = 3; g.lineWidth = 8; g.strokeStyle = '#fbfaf6'; rounded(g, r, 54); g.stroke(); g.shadowColor = 'transparent'; g.lineWidth = 2; g.strokeStyle = '#c62f3b'; g.stroke(); g.restore();
}
/** A blade mark: white frost, with a thin dark edge beside it so that it looks cut. Deep where there's a letter. */
let pen = null;
function mark(ax, ay, bx, by, deep) {
  if (!deep && Math.random() < 0.35) return;
  if (deep) { pen.strokeStyle = 'rgba(28,66,108,.30)'; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(ax + 0.9, ay + 0.9); pen.lineTo(bx + 0.9, by + 0.9); pen.stroke(); }
  pen.strokeStyle = deep ? 'rgba(255,255,255,.82)' : 'rgba(255,255,255,.10)'; pen.lineWidth = deep ? 1.25 : 0.7;
  pen.beginPath(); pen.moveTo(ax, ay); pen.lineTo(bx, by); pen.stroke();
}

// #region machine
// The resurfacing machine goes up and down the rink in lanes and wipes the cuts behind it.
let machine = null;
function sendMachine(W, H) {
  const r = rinkBox(W, H), lanes = Math.ceil(r.h / 84), lane = r.h / lanes, path = [[-50, r.y + lane / 2]];
  for (let i = 0; i < lanes; i++) { const y = r.y + lane * (i + 0.5), out = i % 2 ? r.x + 34 : r.x + r.w - 34; path.push([out, y]); if (i < lanes - 1) path.push([out, y + lane]); }
  path.push([lanes % 2 ? W + 60 : -60, path.at(-1)[1]]);
  machine = { x: path[0][0], y: path[0][1], a: 0, next: 1, path, lane };
}
function driveMachine(dt) {
  const m = machine; let go = 460 * dt;
  while (go > 0 && m.next < m.path.length) {
    const [tx, ty] = m.path[m.next], d = Math.hypot(tx - m.x, ty - m.y), s = Math.min(go, d), x = m.x, y = m.y;
    if (d > 0) { m.want = Math.atan2(ty - y, tx - x); m.x += ((tx - x) * s) / d; m.y += ((ty - y) * s) / d; }
    pen.save(); pen.globalCompositeOperation = 'destination-out'; pen.lineCap = 'square'; pen.lineWidth = m.lane + 3; pen.beginPath(); pen.moveTo(x, y); pen.lineTo(m.x + 0.01, m.y); pen.stroke(); pen.restore();
    go -= s; if (d - s < 0.01) m.next++; if (!s) break;
  }
  m.a += angle((m.want ?? 0) - m.a) * Math.min(1, dt * 14);
  return m.next >= m.path.length;
}
function drawMachine(ctx) {
  const m = machine; ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.a);
  const wet = ctx.createLinearGradient(-130, 0, -20, 0); wet.addColorStop(0, 'rgba(210,238,255,0)'); wet.addColorStop(1, 'rgba(225,245,255,.55)'); ctx.fillStyle = wet; ctx.fillRect(-130, -m.lane / 2, 110, m.lane);
  ctx.shadowColor = 'rgba(15,35,65,.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#23303d'; ctx.fillRect(-32, -m.lane / 2 + 4, 12, m.lane - 8);
  ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.roundRect(-24, -21, 62, 42, 6); ctx.fill(); ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#c62f3b'; ctx.fillRect(-24, -21, 62, 5); ctx.fillRect(-24, 16, 62, 5);
  ctx.fillStyle = '#dfe9f1'; ctx.beginPath(); ctx.roundRect(8, -13, 25, 26, 4); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(20, 0, 9, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2b3b4b'; ctx.beginPath(); ctx.roundRect(-17, -11, 18, 22, 4); ctx.fill(); ctx.fillStyle = '#1f7a4d'; ctx.beginPath(); ctx.ellipse(-8, 0, 5, 8, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#e0a21b'; ctx.beginPath(); ctx.arc(-7, 0, 4.4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; for (const y of [-12, 12]) { ctx.beginPath(); ctx.arc(37, y, 2.4, 0, TAU); ctx.fill(); }
  ctx.restore();
}
// #endregion machine

// #region figure
/** A skater from above: legs that push out in turn, a coat, swinging arms, a scarf and a bobble hat. */
function drawSkater(ctx, s) {
  const p = Math.sin(s.stride), go = clamp(s.v / 90), lean = clamp(s.lean * 0.7, -4, 4);
  ctx.save(); ctx.translate(s.x, s.y); ctx.fillStyle = 'rgba(15,40,75,.28)'; ctx.beginPath(); ctx.ellipse(5, 7, 10, 7, 0.5, 0, TAU); ctx.fill();
  ctx.rotate(s.a); ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const push = Math.max(0, p * side) * go, fx = -2 - push * 11, fy = side * (3 + push * 6);
    ctx.strokeStyle = '#26303c'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(0, side * 2.6); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.strokeStyle = '#eef3f8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(fx - 4, fy + side * push); ctx.lineTo(fx + 5, fy - side * push); ctx.stroke();
    const sw = -p * side * go; ctx.strokeStyle = s.coat; ctx.lineWidth = 3.8; ctx.beginPath(); ctx.moveTo(1, side * 6 + lean); ctx.lineTo(1 + sw * 7, side * (11 - Math.abs(sw) * 1.5) + lean); ctx.stroke();
    ctx.fillStyle = '#f3e3cf'; ctx.beginPath(); ctx.arc(1 + sw * 8.5, side * (11.6 - Math.abs(sw) * 1.5) + lean, 1.8, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = s.hat; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, lean); ctx.quadraticCurveTo(-7, lean + p * 2, -7 - go * 8, lean + Math.sin(s.stride * 1.7) * 4); ctx.stroke();
  ctx.fillStyle = s.coat; ctx.beginPath(); ctx.ellipse(0, lean * 0.7, 5.6, 8.2, 0, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.ellipse(1.5, lean * 0.7 - 2.5, 2.6, 4, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f3d3b4'; ctx.beginPath(); ctx.arc(3.4, lean * 1.3, 4.1, 0, TAU); ctx.fill();
  ctx.fillStyle = s.hat; ctx.beginPath(); ctx.arc(2.2, lean * 1.3, 4.5, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(1.4, lean * 1.3, 1.9, 0, TAU); ctx.fill();
  ctx.restore();
}
// #endregion figure

// #region run
function read(ctx, W, H, k) {
  // The words alone on a clear canvas, copied out, and the copy read once. This happens after an edit, not every frame.
  const [x, y] = place(W, H).map((v) => Math.round(v * k) / k); ctx.clearRect(0, 0, W, H);
  if (!put(ctx, words, x, y)) return false;
  copy.width = Math.ceil(words.offsetWidth * k); copy.height = Math.ceil(words.offsetHeight * k);
  const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, Math.round(x * k), Math.round(y * k), copy.width, copy.height, 0, 0, copy.width, copy.height);
  ink = inkMap(g.getImageData(0, 0, copy.width, copy.height), k, x, y); ctx.clearRect(0, 0, W, H); fresh = false; return true;
}
const bench = (i, W, H) => [W / 2 + (i - (crew.length - 1) / 2) * Math.min(34, (W - 50) / crew.length), H - 30];
/** On and off the ice only through the gap in the boards. */
function through(s, goal, W, H) { const r = rinkBox(W, H), gate = r.y + r.h, inside = s.y < gate - 6, going = goal[1] < gate; return inside === going || Math.abs(s.y - gate) < 14 && Math.abs(s.x - W / 2) < 44 ? goal : [W / 2, inside ? gate + 8 : gate - 14]; }
function step(W, H) {
  clock += STEP; const off = phase !== 'skate';
  crew.forEach((s, i) => {
    if (off) {
      const b = bench(i, W, H); if (s.home) { s.v = 0; s.a += angle(-Math.PI / 2 - s.a) * 0.12; return; }
      if (skate(s, through(s, b, W, H), STEP, ink, null, true) < 5 && s.y > H - 44) { s.home = true; }
    } else {
      if (clock < s.go) return; s.home = false; const r = rinkBox(W, H);
      if (s.y > r.y + r.h - 8) skate(s, [W / 2, r.y + r.h - 30], STEP, ink, null); else carve(s, STEP, ink, mark);
      s.x = clamp(s.x, r.x + 12, r.x + r.w - 12); s.y = Math.max(s.y, r.y + 12);
    }
  });
  if (phase === 'clear' && (wait -= STEP) < 0) {
    if (!machine) { if (crew.every((s) => s.home || s.y > H - 62)) sendMachine(W, H); }
    else if (driveMachine(STEP)) { machine = null; begin(); }
  }
  if (phase === 'skate' && (checkIn -= STEP) < 0) { checkIn = 0.25; const n = left(ink); if (n <= ink.total * 0.03) { phase = 'rest'; say(ink.total ? `Carved in ${(clock - began).toFixed(0)} seconds by ${crew.length} skater${crew.length > 1 ? 's' : ''}. Tap the words to change them.` : 'Nothing to carve. Tap the ice and type.'); } }
}
function begin() { phase = 'skate'; began = clock; crew.forEach((s, i) => { s.go = clock + i * 0.22; s.goal = null; }); say('Carving.'); }
/** Clear the ice, then carve what the words say now. */
function again(delay = 0.1) { fresh = true; wait = delay; if (phase !== 'clear') { phase = 'clear'; for (const s of crew) s.home &&= s.y > canvas.clientHeight - 60; } say('Off the ice, please.'); stage.request(); }
let last = 0, owed = 0, frames = 0, spent = 0, sent = false;
const stage = mount(canvas, (ctx, W, H, now) => {
  const k = canvas.width / W, dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  if (size !== `${W} ${H} ${k}`) { size = `${W} ${H} ${k}`; makeIce(W, H, k); pen = cuts.getContext('2d'); pen.scale(k, k); pen.lineCap = 'round'; fresh = true; machine = null; crew = []; phase = 'skate'; }
  if (fresh && !(phase === 'clear' && machine) && !read(ctx, W, H, k)) return true;
  while (crew.length < many.valueAsNumber) { const i = crew.length, s = skater(W / 2, H - 30, i); s.home = true; s.go = clock + i * 0.22; crew.push(s); if (crew.length === many.valueAsNumber) crew.forEach((c, j) => { if (c.home) [c.x, c.y] = bench(j, W, H); }); }
  crew.length = many.valueAsNumber;
  if (reducedMotion()) { if (phase === 'clear') { pen.clearRect(0, 0, W, H); begin(); } for (let i = 0; i < 9000 && phase === 'skate'; i++) step(W, H); crew.forEach((s, i) => { [s.x, s.y] = bench(i, W, H); s.a = -Math.PI / 2; s.v = s.lean = 0; s.home = true; }); }
  else for (owed = Math.min(owed + dt, 0.05); owed >= STEP; owed -= STEP) step(W, H);
  ctx.drawImage(ice, 0, 0, W, H);
  // The words are painted under the ice. Drawing them puts their hit region there too, so they can be tapped and typed in.
  ctx.save(); ctx.globalAlpha = words.matches(':focus') ? 0.5 : 0.2; put(ctx, words, ...place(W, H).map((v) => Math.round(v * k) / k)); ctx.restore();
  ctx.drawImage(cuts, 0, 0, W, H);
  if (machine) { const r = rinkBox(W, H); ctx.save(); rounded(ctx, r, 54); ctx.clip(); drawMachine(ctx); ctx.restore(); }
  for (const s of [...crew].sort((a, b) => a.y - b.y)) drawSkater(ctx, s);
  const busy = phase !== 'rest' || crew.some((s) => !s.home || Math.abs(angle(s.a + Math.PI / 2)) > 0.02);
  if (busy && !sent) { frames++; spent += dt; if (spent > 4) { sent = true; window.__gfx?.report?.('ice-rink-perf', `${(frames / spent).toFixed(0)} paints a second with ${crew.length} skaters`, { W, H, fps: frames / spent }); } }
  if (!busy) last = owed = 0;
  return busy;
});
// #endregion run

/** Smaller type for longer words, so they stay on the ice. */
function fit() { let px = 76; const room = canvas.clientHeight - 120; do { words.style.fontSize = `${px}px`; px -= 4; } while (px > 22 && (words.offsetHeight > room || words.scrollWidth > words.clientWidth + 1)); }
words.addEventListener('input', () => { fit(); again(0.9); });
$('again').addEventListener('click', () => again());
many.addEventListener('input', () => { $('count').textContent = many.value; stage.request(); });
if (!stage.plain) { fit(); say('Carving.'); }
window.__rink = { get phase() { return phase; }, get ink() { return ink; }, get crew() { return crew; }, get machine() { return machine; }, get clock() { return clock; } };

// ---------------------------------------------------------------- live checks
const big = (text) => `<div drawable style="margin:0;width:240px;height:90px;color:#123;font:900 76px/90px system-ui,sans-serif">${text}</div>`;
const tests = [
  { name: 'Skaters steered by the ink carve the word', expect: 'pass', why: 'Read the ink of "HO" from a drawn element, let four skaters loose on it in plain script for at most 40 simulated seconds, and count the squares of ink they cut and the deep cuts that fell outside it',
    run: async () => {
      const f = await drawn(big('HO'), 240, 90), map = inkMap(pixels(f), f.cv.width / 240), team = [0, 1, 2, 3].map((i) => skater(30 + i * 50, 85, i)); let deep = 0, wrong = 0, t = 0;
      for (; t < 40 && left(map) > map.total * 0.03; t += STEP) for (const s of team) carve(s, STEP, map, (ax, ay, bx, by, d) => { if (d) { deep++; if (!map.on(bx, by)) wrong++; } });
      const done = 1 - left(map) / map.total; return need(map.total > 100 && done > 0.95 && !wrong, `${(done * 100).toFixed(0)}% of ${map.total} squares carved in ${t.toFixed(1)} s. ${deep} deep cuts, ${wrong} outside the letters.`);
    } },
  { name: 'Words drawn faintly still take the tap', expect: 'pass', why: 'Draw an element at a fifth of its strength, away from the corner, and ask elementFromPoint() for the place it was drawn',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:100px;height:40px;background:#123"></div>', 240, 120, (g) => { g.ctx.globalAlpha = 0.2; g.ctx.drawElementImage(g.el, 120, 60, 100, 40); }), r = f.cv.getBoundingClientRect(), at = document.elementFromPoint(r.left + 170, r.top + 80);
      return need(at === f.el, at === f.el ? 'The faint element got it.' : `Got ${at?.localName ?? 'nothing'}.`);
    } },
  { name: 'An edit raises a paint event that names the words', expect: 'pass', why: 'Change the text in a drawn element and read changedElements',
    run: async () => { const f = await drawn(big('HO'), 240, 90); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'HI'; }); return need(got?.includes(f.el), got ? `${got.length} element named, the one with the words.` : 'No paint event named it.'); } },
];
runTests($('tests'), supported ? tests : []);
