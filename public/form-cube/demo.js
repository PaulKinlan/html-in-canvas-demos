// A cube of six forms. 54 buttons are the stickers of a puzzle cube, drawn by a 2D canvas. Turn a layer and the
// buttons go with it, still pressable; after each turn they move into the fieldset of the face they're on.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park, reducedMotion, smooth } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
import { testStage } from '/shared/support.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('cube');

// #region cube
// World axes: x to the right, y up, z towards you. Every little cube sits at whole numbers from -1 to 1,
// and a face of the big cube is at 1.5. A face has a normal and two directions in it, "right" and "down",
// as you'd see it from outside with the top face above the front.
const FACES = {
  U: { n: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1], name: 'top' },
  D: { n: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1], name: 'bottom' },
  F: { n: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0], name: 'front' },
  B: { n: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0], name: 'back' },
  R: { n: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0], name: 'right' },
  L: { n: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0], name: 'left' },
};
// Each face starts as one form. Opposite faces get the opposite colours of the usual cube.
const FORMS = {
  U: { form: 'keypad', labels: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] },
  D: { form: 'notes', labels: ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C', 'D'] },
  F: { form: 'moves', labels: ['U', 'R', 'F', 'L', 'D', 'B', 'undo', 'mix', 'open'] },
  B: { form: 'view', labels: ['↖', '↑', '↗', '←', '●', '→', '↙', '↓', '↘'] },
  R: { form: 'style', labels: ['B', 'I', 'U', 'S', 'Aa', 'Ser', 'Mono', 'Mark', 'Big'] },
  L: { form: 'lights', labels: ['○', '○', '○', '○', '○', '○', '○', '○', '○'] },
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Turn v about axis k (0 x, 1 y, 2 z) by angle t, right-handed. */
function rot(v, k, t) {
  const c = Math.cos(t), s = Math.sin(t), [x, y, z] = v;
  if (k === 0) return [x, y * c - z * s, y * s + z * c];
  if (k === 1) return [z * s + x * c, y, z * c - x * s];
  return [x * c - y * s, x * s + y * c, z];
}
const whole = (v) => v.map((x) => Math.round(x) + 0);
const faceOf = (n) => Object.keys(FACES).find((f) => dot(FACES[f].n, n) > 0.5);

// The 54 stickers. Each has its little cube (p), which way it faces (n) and its own right and down.
const stickers = [];
for (const [f, face] of Object.entries(FACES)) {
  const fs = canvas.querySelector(`fieldset[data-face=${f}]`);
  FORMS[f].labels.forEach((label, i) => {
    const col = i % 3, row = Math.floor(i / 3), form = FORMS[f].form;
    const el = Object.assign(document.createElement('button'), { type: 'button', className: 'st' });
    el.setAttribute('drawable', ''); el.dataset.form = form; el.dataset.label = label;
    el.innerHTML = `<b></b><small></small>`; el.querySelector('b').textContent = label; el.querySelector('small').textContent = form;
    el.setAttribute('aria-label', `${form === 'lights' ? `light ${i + 1}` : label}, ${form}`);
    if (form === 'lights' || form === 'style') el.setAttribute('aria-pressed', 'false');
    fs.append(el);
    stickers.push({ el, form, home: f, index: i, p: add(add(face.n, face.right, col - 1), face.down, row - 1), n: face.n, e1: face.right, e2: face.down });
  });
}

/** A quarter turn (q = 1 or -1, right-handed) of the layer at `layer` on axis k, applied to the state. */
function quarter(state, k, layer, q) {
  for (const s of state) if (Math.round(s.p[k]) === layer) for (const key of ['p', 'n', 'e1', 'e2']) s[key] = whole(rot(s[key], k, q * Math.PI / 2));
}
/** The clockwise turn of a face, as you look at it: about its own axis, by minus a quarter. */
const faceTurn = (f, q = 1) => { const n = FACES[f].n, k = n.findIndex((x) => x !== 0); return { k, layer: n[k], q: -q * n[k] }; };
const solved = (state) => Object.keys(FACES).every((f) => new Set(state.filter((s) => faceOf(s.n) === f).map((s) => s.form)).size === 1);
// #endregion cube

// #region draw
let yaw = -0.62, pitch = 0.5, goalView = null;       // the view: a turn about y, then a tilt about x
let turn = null;                                      // { k, layer, angle, goal, from, start, ms, q }
let open = 0, openGoal = 0;                           // 0 is the cube, 1 is the flat cross
const queue = [];
let wasMoving = false;
const LIGHT = (() => { const l = [-0.45, 0.75, 0.55], m = Math.hypot(...l); return l.map((x) => x / m); })();
const view = (v, t = open) => { const e = smooth(t), y = yaw * (1 - e), x = pitch * (1 - e); return rot(rot(v, 1, y), 0, x); };

// How each face is hinged when the cube opens: front stays, the others fold down onto its plane, and the
// back is hinged to the right face. Each step is a rotation about an edge of the cube.
const HINGES = {
  F: [], U: [[0, [0, 1.5, 1.5], 1]], D: [[0, [0, -1.5, 1.5], -1]], R: [[1, [1.5, 0, 1.5], -1]], L: [[1, [-1.5, 0, 1.5], 1]],
  B: [[1, [1.5, 0, -1.5], -1], [1, [1.5, 0, 1.5], -1]],
};
function unfold(f, pt, isVec) {
  const a = smooth(open) * Math.PI / 2;
  for (const [k, h, sign] of HINGES[f]) pt = isVec ? rot(pt, k, sign * a) : add(rot(add(pt, h, -1), k, sign * a), h);
  return isVec ? pt : add(pt, [-1.5 * smooth(open), 0, 0]);
}

/** Points on the screen, in CSS pixels. */
let cx = 0, cy = 0, unit = 1;
const P = (v) => { const q = view(v); return [cx + q[0] * unit, cy - q[1] * unit]; };
const PV = (v) => { const q = view(v); return [q[0] * unit, -q[1] * unit]; };
/** Set the transform that maps a w by h box onto the square at c with sides e1 and e2. False if it's edge on. */
function quad(ctx, c, e1, e2, w, h) {
  const a = PV(e1), b = PV(e2), o = P(add(add(c, e1, -0.5), e2, -0.5));
  if (Math.abs(a[0] * b[1] - a[1] * b[0]) < 4) return false;
  ctx.transform(a[0] / w, a[1] / w, b[0] / h, b[1] / h, o[0], o[1]);
  return true;
}
const facing = (n) => view(n)[2];
const lit = (n) => Math.max(0, dot(view(n), LIGHT));

// One item for each face of each little cube: its body and, if it has one, the button on it.
function sticker(ctx, s, c, n, e1, e2) {
  const el = s.el, w = el.offsetWidth, h = el.offsetHeight, k = 0.88;
  ctx.save();
  if (!quad(ctx, c, e1.map((x) => x * k), e2.map((x) => x * k), w, h)) { ctx.restore(); park(canvas, el); return; }
  put(ctx, el, 0, 0, w, h);
  // Light and a little shine, laid over the picture. Filling a path doesn't move the hit box.
  ctx.fillStyle = `rgba(0,0,0,${0.42 * (1 - lit(n))})`; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 12); ctx.fill();
  const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,0.20)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}
function plate(ctx, c, n, e1, e2, size, round) {
  ctx.save();
  if (quad(ctx, c, e1.map((x) => x * size), e2.map((x) => x * size), 1, 1)) { const v = Math.round(14 + 34 * lit(n)); ctx.fillStyle = `rgb(${v},${v},${v + 4})`; ctx.beginPath(); ctx.roundRect(0, 0, 1, 1, round); ctx.fill(); }
  ctx.restore();
}

function paintCube(ctx) {
  const dir = [0, 0, 1].map((_, i) => view([0, 1, 2].map((j) => +(i === j)))[2]);   // where the camera is, in world axes
  const cubies = new Map();
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) cubies.set(`${x},${y},${z}`, { p: [x, y, z], stickers: [] });
  for (const s of stickers) cubies.get(s.p.join(',')).stickers.push(s);
  const moving = (p) => turn && Math.round(p[turn.k]) === turn.layer;
  const turned = (v, p) => (moving(p) ? rot(v, turn.k, turn.angle) : v);
  const list = [...cubies.values()].map((c) => {
    const centre = turned(c.p, c.p);
    // Layers are drawn far to near across the turning axis, then each little cube far to near.
    const slab = turn ? (moving(c.p) ? turn.layer : c.p[turn.k]) * Math.sign(dir[turn.k] || 1) : 0;
    return { c, centre, slab, depth: view(centre)[2] };
  }).sort((a, b) => a.slab - b.slab || a.depth - b.depth);
  for (const { c } of list) {
    for (const k of [0, 1, 2]) for (const sgn of [-1, 1]) {
      const d = [0, 0, 0]; d[k] = sgn; const n = turned(d, c.p);
      if (facing(n) <= 0.01) continue;
      const e1 = turned(k === 0 ? [0, 0, 1] : [1, 0, 0], c.p), e2 = turned(k === 1 ? [0, 0, 1] : [0, 1, 0], c.p), centre = add(turned(c.p, c.p), n, 0.5);
      plate(ctx, centre, n, e1, e2, 0.98, 0.1);
      const s = c.stickers.find((s) => dot(s.n, d) > 0.5);
      if (s) sticker(ctx, s, centre, n, turned(s.e1, c.p), turned(s.e2, c.p));
    }
  }
  for (const s of stickers) if (facing(turned(s.n, s.p)) <= 0.01) park(canvas, s.el);
}

function paintOpen(ctx) {
  const faces = Object.keys(FACES).map((f) => {
    const F = FACES[f], centre = unfold(f, F.n.map((x) => x * 1.5)), n = unfold(f, F.n, true);
    return { f, F, centre, n, depth: view(centre)[2] };
  }).sort((a, b) => a.depth - b.depth);
  for (const { f, F, centre, n } of faces) {
    const mine = stickers.filter((s) => faceOf(s.n) === f);
    if (facing(n) <= 0.01) { for (const s of mine) park(canvas, s.el); continue; }
    plate(ctx, centre, n, unfold(f, F.right, true), unfold(f, F.down, true), 3.08, 0.05);
    for (const s of mine) sticker(ctx, s, unfold(f, add(s.p, s.n, 0.5)), n, unfold(f, s.e1, true), unfold(f, s.e2, true));
  }
}

const stage = mount(canvas, (ctx, W, H, now) => {
  step(now);
  // The cube's width on screen is at most 3 x 1.73 units. The cross is 12 by 9.
  const cubeUnit = Math.min(W / 5.6, H / 5.4, 120), netUnit = Math.min((W - 16) / 12.3, (H - 16) / 9.3);
  unit = cubeUnit + (netUnit - cubeUnit) * smooth(open); cx = W / 2; cy = H / 2 + 6 * (1 - smooth(open));
  // A soft shadow under the cube.
  if (open < 1) { ctx.save(); ctx.globalAlpha = 1 - smooth(open); const g = ctx.createRadialGradient(cx, cy + unit * 2.45, 0, cx, cy + unit * 2.45, unit * 2.6); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.setTransform(ctx.getTransform().translate(cx, cy + unit * 2.45).scale(1, 0.28).translate(-cx, -cy - unit * 2.45)); ctx.fillRect(cx - unit * 3, cy, unit * 6, unit * 5); ctx.restore(); }
  if (open > 0) paintOpen(ctx); else paintCube(ctx);
  const moving = !!(turn || queue.length || open !== openGoal || goalView || drag);
  // The browser remembers which element was under the last point it was asked about, even after that element
  // is drawn somewhere else. Any attribute change makes it forget, so make one on each frame that moved.
  if (moving || wasMoving) canvas.toggleAttribute('data-moved');
  wasMoving = moving;
  return moving;
});
// #endregion draw

// #region turn
let last = 0;
const history = [];
let mixed = false;   // set by any turn, cleared when the cube is back together
/** Move time on: the turn in progress, opening and closing, and the view easing towards where it's asked to go. */
function step(now) {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
  if (open !== openGoal) { open = Math.max(0, Math.min(1, open + Math.sign(openGoal - open) * dt / (reducedMotion() ? 0.01 : 0.9))); if (open === openGoal) settled(); }
  if (goalView && !drag) { const k = Math.min(1, dt * 7); yaw += (goalView[0] - yaw) * k; pitch += (goalView[1] - pitch) * k; if (Math.abs(goalView[0] - yaw) + Math.abs(goalView[1] - pitch) < 0.002) goalView = null; }
  if (turn && turn.goal !== undefined) {
    const t = reducedMotion() ? 1 : Math.min(1, (now - turn.start) / turn.ms);
    turn.angle = turn.from + (turn.goal - turn.from) * smooth(t);
    if (t >= 1) finish();
  }
  if (wantBack && !turn && !drag) putBack();
  if (!turn && !drag && queue.length && open === openGoal) next();
}
function next() {
  const m = queue.shift();
  if (m.open !== undefined) { setOpen(m.open); return; }
  if (open > 0) { queue.unshift(m); setOpen(false); return; }
  turn = { k: m.k, layer: m.layer, angle: 0, from: 0, goal: m.q * Math.PI / 2, start: performance.now(), ms: m.ms ?? 280, record: m.record !== false };
}
function finish() {
  const q = Math.round(turn.goal / (Math.PI / 2));
  if (q) { quarter(stickers, turn.k, turn.layer, Math.sign(q)); if (Math.abs(q) === 2) quarter(stickers, turn.k, turn.layer, Math.sign(q)); if (turn.record) history.push({ k: turn.k, layer: turn.layer, q }); mixed = true; regroup(); }
  turn = null;
  if (q && mixed && solved(stickers) && !queue.length) { mixed = false; say('It’s back together. Opening it out so you can see the six forms.'); setTimeout(() => queue.push({ open: true }) && stage.request(), 500); }
}
function settled() { $('open').setAttribute('aria-pressed', String(openGoal === 1)); $('open').textContent = openGoal ? 'Fold it up' : 'Open it out'; }
function setOpen(on) { openGoal = on ? 1 : 0; stage.request(); }
const play = (moves) => { queue.push(...moves); stage.request(); };

// After a turn, every button goes into the fieldset of the face it's on, in reading order. moveBefore() keeps
// focus and state, where insertBefore() would take focus away from a button that has it.
function regroup() {
  for (const [f, F] of Object.entries(FACES)) {
    const fs = canvas.querySelector(`fieldset[data-face=${f}]`);
    const mine = stickers.filter((s) => faceOf(s.n) === f).map((s) => ({ s, at: (dot(s.p, F.down) + 1) * 3 + dot(s.p, F.right) + 1 })).sort((a, b) => a.at - b.at);
    mine.forEach(({ s, at }, i) => {
      const there = fs.querySelectorAll('.st')[i] ?? null;
      if (there !== s.el) (fs.moveBefore ?? fs.insertBefore).call(fs, s.el, there);
      // Where it is now, in the DOM, for anyone inspecting it.
      s.el.dataset.at = `${f}${at}`;
    });
  }
}

// Dragging. On a button: turn one of the two layers through it, whichever moves the way the finger does.
// Anywhere else: turn the whole cube round.
let drag = null, swallow = false;
canvas.addEventListener('pointerdown', (e) => {
  if (drag || e.button > 0) return;
  const s = stickers.find((s) => s.el === e.target.closest?.('.st'));
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, s: open === 0 && !turn && !queue.length ? s : null, onButton: !!s, mode: null, yaw, pitch };
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.mode) {
    if (Math.hypot(dx, dy) < 9) return;
    if (drag.s) {
      const s = drag.s, c = add(s.p, s.n, 0.5);
      // How a small turn about each axis would move this button on the screen.
      const options = [0, 1, 2].filter((k) => s.n[k] === 0).map((k) => { const a = [0, 0, 0]; a[k] = 1; const v = PV(cross(a, c)); return { k, v, fit: Math.abs(dx * v[0] + dy * v[1]) / Math.hypot(...v) }; });
      const best = options.sort((a, b) => b.fit - a.fit)[0];
      drag.mode = 'layer'; drag.v = best.v; turn = { k: best.k, layer: Math.round(s.p[best.k]), angle: 0, record: true };
    } else if (drag.onButton || open > 0) { drag = null; return; } else drag.mode = 'orbit';
    canvas.setPointerCapture(e.pointerId); goalView = null;
  }
  if (drag.mode === 'layer') { const v = drag.v; turn.angle = Math.max(-2.2, Math.min(2.2, (dx * v[0] + dy * v[1]) / (v[0] * v[0] + v[1] * v[1]))); }
  else { yaw = drag.yaw + dx * 0.012; pitch = Math.max(-1.3, Math.min(1.3, drag.pitch + dy * 0.012)); }
  stage.request();
});
const end = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.mode) swallow = true;
  if (drag.mode === 'layer') { const q = Math.round(turn.angle / (Math.PI / 2)); Object.assign(turn, { from: turn.angle, goal: q * Math.PI / 2, start: performance.now(), ms: 220 }); }
  drag = null; stage.request();
};
canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
// A drag that ends on a button would also click it. Swallow that click.
canvas.addEventListener('click', (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); } swallow = false; }, true);
canvas.addEventListener('pointerdown', () => { swallow = false; }, true);

// Tab to a button on a face you can't see and the cube turns to show it.
canvas.addEventListener('focusin', (e) => {
  const s = stickers.find((s) => s.el === e.target); if (!s || open > 0 || facing(s.n) > 0.3) return;
  const [x, y, z] = s.n; goalView = y ? [-0.62, y > 0 ? 0.95 : -0.95] : [Math.atan2(-x, z) + 0.5, 0.35]; stage.request();
});

function mix() {
  const out = []; let prev = -1;
  for (let i = 0; i < 22; i++) { let k; do k = Math.floor(Math.random() * 3); while (k === prev); prev = k; out.push({ k, layer: [-1, 1][Math.floor(Math.random() * 2)], q: Math.random() < 0.5 ? 1 : -1, ms: 110 }); }
  play(out);
}
// A mix that's still waiting its turn would run before the moves that undo it, and then nothing would line up. So drop
// those, keep any undo that's waiting (it's out of the history already), and let a turn that's under way finish first.
let wantBack = false;
const putBack = () => { const undos = queue.filter((m) => m.record === false); queue.length = 0; queue.push(...undos); if (turn) { wantBack = true; stage.request(); return; } wantBack = false; const back = history.splice(0).reverse().map((m) => ({ k: m.k, layer: m.layer, q: -m.q, ms: 120, record: false })); play(back); };
$('mix').addEventListener('click', mix);
$('solve').addEventListener('click', putBack);
$('open').addEventListener('click', () => play([{ open: openGoal === 0 }]));
for (const f of 'URFLDB') for (const q of [1, -1]) {
  const b = Object.assign(document.createElement('button'), { textContent: q > 0 ? f : `${f}′`, title: `Turn the ${FACES[f].name} face ${q > 0 ? 'clockwise' : 'anticlockwise'}` });
  b.addEventListener('click', () => play([faceTurn(f, q)])); $('turns').append(b);
}
// #endregion turn

// #region forms
const say = (t) => { $('status').textContent = t; };
let audio = null, dialled = '';
const styles = new Set();
function note(i) {
  audio ??= new AudioContext();
  const f = 261.63 * 2 ** ([0, 2, 4, 5, 7, 9, 11, 12, 14][i] / 12), t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 1.2);
}
function sample() {
  const el = $('sample'), on = (k) => styles.has(k);
  Object.assign(el.style, { fontWeight: on('B') ? '800' : '', fontStyle: on('I') ? 'italic' : '', textDecoration: [on('U') && 'underline', on('S') && 'line-through'].filter(Boolean).join(' '), textTransform: on('Aa') ? 'uppercase' : '', fontFamily: on('Mono') ? 'var(--mono)' : on('Ser') ? 'Georgia, serif' : '', background: on('Mark') ? '#ffe36e' : '', color: on('Mark') ? '#000' : '', fontSize: on('Big') ? '18px' : '' });
}
const ACT = {
  keypad: (s) => { dialled = (dialled + s.el.dataset.label).slice(-16); $('dialled').textContent = `Dialled: ${dialled}`; },
  notes: (s) => note(s.index),
  style: (s) => { const k = s.el.dataset.label, on = !styles.has(k); on ? styles.add(k) : styles.delete(k); s.el.setAttribute('aria-pressed', String(on)); sample(); },
  lights: (s) => { const on = s.el.getAttribute('aria-pressed') !== 'true'; s.el.setAttribute('aria-pressed', String(on)); s.el.querySelector('b').textContent = on ? '●' : '○'; $('lit').textContent = `Lights on: ${stickers.filter((x) => x.form === 'lights' && x.el.getAttribute('aria-pressed') === 'true').length} of 9`; },
  view: (s) => { const i = s.index; if (i === 4) goalView = [-0.62, 0.5]; else { const dx = (i % 3) - 1, dy = Math.floor(i / 3) - 1; goalView = [yaw + dx * 0.5, Math.max(-1.3, Math.min(1.3, pitch + dy * 0.4))]; } stage.request(); },
  moves: (s) => { const l = s.el.dataset.label; if (l === 'undo') { if (turn?.record || queue.some((m) => m.k !== undefined && m.record !== false)) return; const m = history.pop(); if (m) play([{ ...m, q: -m.q, record: false }]); } else if (l === 'mix') mix(); else if (l === 'open') play([{ open: true }]); else play([faceTurn(l)]); },
};
for (const s of stickers) s.el.addEventListener('click', () => {
  ACT[s.form](s);
  say(`${s.el.getAttribute('aria-label')}, pressed on the ${FACES[faceOf(s.n)].name} face.`);
});
// #endregion forms
regroup();
window.__cube = { stickers, solved: () => solved(stickers), get turn() { return turn; }, get open() { return open; }, history, play, faceTurn, quarter, view: () => [yaw, pitch] };

// ---------------------------------------------------------------- live checks
async function fixture(html, w = 300, h = 220) {
  const f = fixtureCanvas(testStage(), html, w, h);
  f.redraw = (draw) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (x, y) => { const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y); };
  await tick(); await tick();
  return f;
}
const BTN = '<fieldset style="all:revert;position:absolute;left:0;top:0;margin:0;padding:0;border:0"><button drawable id="fx" style="all:revert;display:block;width:80px;height:80px;margin:0;border:0;background:#c8102e;color:#fff;font:700 30px system-ui">7</button></fieldset>';
const tests = [
  { name: 'A button drawn as a parallelogram takes presses inside it', expect: 'pass', why: 'Draw a button in a fieldset through a skewed transform, then ask which element is under three points',
    run: async () => {
      const f = await fixture(BTN), b = f.cv.querySelector('#fx'), M = new DOMMatrix([0.9, 0.35, -0.55, 0.75, 150, 40]);
      await f.redraw((ctx) => { ctx.setTransform(M); ctx.drawElementImage(b, 0, 0, 80, 80); }); await tick();
      const mid = M.transformPoint(new DOMPoint(40, 40)), corner = M.transformPoint(new DOMPoint(76, 76));
      const inMid = f.at(mid.x, mid.y) === b, inCorner = f.at(corner.x, corner.y) === b, inLayout = f.at(8, 8) === b;
      return need(inMid && inCorner && !inLayout, `Middle of the drawn shape: ${inMid ? 'the button' : 'not the button'}. Near its far corner: ${inCorner ? 'the button' : 'not the button'}. Its layout box, where nothing is drawn: ${inLayout ? 'the button' : 'not the button'}.`);
    } },
  { name: 'The hit box goes round with the layer, frame by frame', expect: 'pass', why: 'Draw the button at 0°, then turned 40° about a point, and ask what is under a point only the first covered and one only the second covers',
    run: async () => {
      const f = await fixture(BTN), b = f.cv.querySelector('#fx'), A = new DOMMatrix().translate(110, 60), Bm = new DOMMatrix().translate(150, 110).rotate(40).translate(-40, -40);
      await f.redraw((ctx) => { ctx.setTransform(A); ctx.drawElementImage(b, 0, 0, 80, 80); }); await tick();
      const old = A.transformPoint(new DOMPoint(4, 4)), first = f.at(old.x, old.y) === b;
      await f.redraw((ctx) => { ctx.setTransform(Bm); ctx.drawElementImage(b, 0, 0, 80, 80); }); await tick();
      const now = Bm.transformPoint(new DOMPoint(70, 70)), moved = f.at(now.x, now.y) === b, stale = f.at(old.x, old.y) === b;
      f.cv.toggleAttribute('data-hit'); const afterCanvas = f.at(old.x, old.y) === b;
      b.toggleAttribute('data-hit'); const after = f.at(old.x, old.y) === b;
      return need(first && moved && !afterCanvas && !after, `Before: ${first ? 'pressed' : 'missed'}. New place after the turn: ${moved ? 'the button' : 'not the button'}. The old corner straight after the draw: ${stale ? 'still the button (a remembered answer)' : 'not the button'}; after an attribute change on the canvas: ${afterCanvas ? 'still the button' : 'not the button'}; on the button: ${after ? 'still the button' : 'not the button'}.`);
    } },
  { name: 'A button facing away takes no presses', expect: 'pass', why: 'Draw the button, then stop drawing it and shrink its hit box to a point with updateElementGeometry(), as the cube does for the back faces',
    run: async () => {
      const f = await fixture(BTN), b = f.cv.querySelector('#fx');
      await f.redraw((ctx) => { ctx.drawElementImage(b, 60, 50, 80, 80); }); await tick();
      const before = f.at(100, 90) === b;
      await f.redraw(() => { park(f.cv, b, 5, 5); }); await tick(); b.toggleAttribute('data-hit');
      const after = f.at(100, 90);
      return need(before && after !== b, `Drawn: ${before ? 'the button' : 'not the button'}. Not drawn and shrunk: ${after === b ? 'still the button' : after === f.cv ? 'the canvas' : after?.tagName ?? 'nothing'}.`);
    } },
  { name: 'moveBefore() takes a focused button to another fieldset and it keeps focus', expect: 'pass', why: 'Focus a drawable button, move it into a second fieldset with moveBefore(), then the same with insertBefore(), and draw it after each',
    run: async () => {
      if (!Element.prototype.moveBefore) return need(false, 'This browser has no moveBefore().');
      const f = await fixture(BTN + '<fieldset id="fx2" style="all:revert;position:absolute;left:100px;top:0;margin:0;padding:0;border:0"></fieldset>'), b = f.cv.querySelector('#fx'), to = f.cv.querySelector('#fx2'), back = f.cv.querySelector('fieldset');
      await f.redraw((ctx) => ctx.drawElementImage(b, 0, 0, 80, 80));
      b.focus({ preventScroll: true }); to.moveBefore(b, null); const kept = document.activeElement === b, inside = to.elements[0] === b;
      let drew = true; await f.redraw((ctx) => { try { ctx.drawElementImage(b, 0, 0, 80, 80); } catch { drew = false; } });
      back.insertBefore(b, null); const keptInsert = document.activeElement === b; b.blur();
      return need(kept && inside && drew, `After moveBefore(): focus ${kept ? 'kept' : 'lost'}, ${inside ? 'listed in the new fieldset' : 'not in the new fieldset'}, ${drew ? 'drawn' : 'not drawn'}. After insertBefore(): focus ${keptInsert ? 'kept' : 'lost'}.`);
    } },
  { name: 'Mixing and then undoing every move puts every button back', expect: 'pass', why: 'In plain script, on a copy of the cube: four quarter turns of each layer, then 40 random turns and the same turns backwards',
    run: async () => {
      const copy = () => stickers.map((s) => ({ ...s, p: [...s.p], n: [...s.n], e1: [...s.e1], e2: [...s.e2] })), same = (a, b) => a.every((s, i) => ['p', 'n', 'e1', 'e2'].every((k) => s[k].join() === b[i][k].join()));
      const start = copy(), a = copy(); let four = true;
      for (const k of [0, 1, 2]) for (const layer of [-1, 0, 1]) { for (let i = 0; i < 4; i++) quarter(a, k, layer, 1); four &&= same(a, start); }
      const moves = Array.from({ length: 40 }, () => ({ k: Math.floor(Math.random() * 3), layer: Math.floor(Math.random() * 3) - 1, q: Math.random() < 0.5 ? 1 : -1 }));
      for (const m of moves) quarter(a, m.k, m.layer, m.q); const mixed = !solved(a);
      for (const m of [...moves].reverse()) quarter(a, m.k, m.layer, -m.q);
      return need(four && mixed && same(a, start) && solved(a), `Four quarter turns of each of the 9 layers: ${four ? 'back where it started' : 'not back'}. 40 random turns ${mixed ? 'mixed it' : 'did not mix it'}, and undoing them ${same(a, start) ? 'put all 54 back' : 'did not put them back'}.`);
    } },
];
runTests($('tests'), tests);
