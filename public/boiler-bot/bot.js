// A boiler robot in a tunnel. The gauge and switches on its back, the hologram from its hand and the notices
// on the walls are live HTML, drawn as rectangles in a WebGL scene and hit tested by the browser.
import { banner, runTests } from '/shared/support.js';
import { supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { toPlain } from '/lib/stage-2d.js';
import { need, drawn, namedBy, frame } from '/lib/check-kit.js';
import { Scene, all, move, size, turnX, turnY, turnZ, at, camera, square, hitMatrix, project } from './gl.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('tunnel'), said = $('said'), steer = $('steer');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const say = (t) => { said.textContent = t; };
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
const FOV = 1.2, HALF = 2.9, HIGH = 3.1, DOOR = 0.85, GATES = [-7, -16, -25], END = -33, BACK = 3.2, RAIL = 2.5;

// ---------------------------------------------------------------- the game
const S = {};
function reset() {
  Object.assign(S, { x: 0, z: 0, yaw: 0, cam: 0, v: 0, turn: 0, phase: 0, steam: 3, lamp: 0, bag: false, bagT: 0, open: [0, 0, 0], done: [false, false, false], wheel: 3, rust: 100, oil: 2, oiling: 0, puff: 0, won: false, cheer: 0, tea: 0 });
  $('lamp').checked = false; $('tea').disabled = $('oil').disabled = false; $('oil-n').textContent = '2 cans';
  $('open-bag').setAttribute('aria-expanded', 'false'); $('wheel').textContent = 3; $('g3-bar').value = 100;
  for (const g of ['g1', 'g2', 'g3']) $(g).classList.remove('done');
  puffs.length = 0; say('Read the notice by the gate.');
}
const puffs = [], push = { x: 0, y: 0 };
function gate(i, text) { if (S.done[i]) return; S.done[i] = true; $(`g${i + 1}`).classList.add('done'); say(text); buzz([20, 40, 20]); }
const near = (z, d = 4) => Math.abs(S.z - z) < d;
$('lamp').addEventListener('change', (e) => { S.lamp = +e.target.checked; buzz(10); request(); });
const openBag = (on) => { S.bag = on; $('open-bag').setAttribute('aria-expanded', on); if (!on && $('bag').contains(document.activeElement)) $('open-bag').focus({ preventScroll: true }); request(); };
$('open-bag').addEventListener('click', () => { openBag(!S.bag); buzz(10); });
$('shut').addEventListener('click', () => openBag(false));
$('coal').addEventListener('click', () => { S.steam = Math.min(10, S.steam + 2.2); puff(5); buzz(15); say(S.steam > 9 ? 'That boiler is very full.' : 'Lovely. Hot coal.'); });
$('tea').addEventListener('click', () => { S.tea = 6; $('tea').disabled = true; say('Tea. Everything goes a bit faster.'); puff(3); });
$('oil').addEventListener('click', () => {
  if (!near(GATES[2], 3.4)) { say("Nothing here needs oil, so Kettle keeps it."); return; }
  S.oil--; S.oiling += 50; $('oil-n').textContent = S.oil ? '1 can' : 'empty'; $('oil').disabled = !S.oil; buzz(15);
});
for (const [id, d] of [['less', -1], ['more', 1]]) $(id).addEventListener('click', () => { if (S.done[1]) return; S.wheel = (S.wheel + d + 10) % 10; $('wheel').textContent = S.wheel; buzz(8); if (S.wheel === 7) gate(1, 'Seven. The second gate is open.'); request(); });
$('whistle').addEventListener('click', () => { S.cheer = 3; S.won = true; puff(20); buzz([60, 40, 200]); say('Toot.'); request(); });
$('again').addEventListener('click', () => { reset(); request(); });
const puff = (n) => { for (let i = 0; i < n; i++) puffs.push({ t: -i * 0.07, x: 0, y: 0, z: 0, born: false }); };

function step(dt) {
  const k = keys(), tx = push.x || k.x, ty = push.y || k.y;
  const cold = S.steam < 0.4 ? 0.35 : 1, fast = S.tea > 0 ? 1.5 : 1;
  S.tea = Math.max(0, S.tea - dt);
  S.v += (-ty * (ty > 0 ? 1.1 : 2.1) * cold * fast - S.v) * (1 - Math.exp(-dt * 6));
  S.turn += (tx * 1.9 - S.turn) * (1 - Math.exp(-dt * 9));
  if (Math.abs(S.v) < 0.005 && !ty) S.v = 0;
  if (Math.abs(S.turn) < 0.005 && !tx) S.turn = 0;
  S.yaw += S.turn * dt;
  let nx = S.x + Math.sin(S.yaw) * S.v * dt, nz = S.z - Math.cos(S.yaw) * S.v * dt;
  nx = clamp(nx, -HALF + 0.62, HALF - 0.62); nz = clamp(nz, END + 1.6, BACK - 1.6);
  // A rail across the floor stops the robot where both panels can still be read. It sinks when the gate opens.
  GATES.forEach((g, i) => { if (S.open[i] < 0.7 && S.z >= g + RAIL && nz < g + RAIL) nz = g + RAIL; });
  GATES.forEach((g, i) => {
    if (Math.abs(nz - g) > 0.62) return;
    if (Math.abs(nx) < DOOR - 0.38 && S.open[i] > 0.7) return;                       // through the doorway
    if (Math.abs(S.z - g) >= 0.62 - 1e-6) nz = g + Math.sign(S.z - g) * 0.62; else nx = clamp(nx, -DOOR + 0.39, DOOR - 0.39);
  });
  const went = Math.hypot(nx - S.x, nz - S.z);
  S.x = nx; S.z = nz; S.phase += went * 7 * Math.sign(S.v || 1);
  S.steam = Math.max(0, S.steam - went * 0.11);
  let d = S.yaw - S.cam; S.cam += d * (1 - Math.exp(-dt * 3.2));
  S.bagT = clamp(S.bagT + (S.bag ? dt : -dt) * 3.2);
  if (S.oiling > 0) { const o = Math.min(S.oiling, dt * 45); S.oiling -= o; S.rust = Math.max(0, S.rust - o); $('g3-bar').value = S.rust; if (S.rust < 0.5) gate(2, 'The rust gives way.'); }
  if (near(GATES[0], 4.5) && S.steam >= 6) gate(0, 'Six bar. The first gate is open.');
  // Put the bag away on reaching the wheel, or it can hang in front of it.
  const wheel = !S.done[1] && near(GATES[1], 3.6); if (wheel && !S.atWheel && S.bag) { openBag(false); say('Kettle puts the bag away to get at the wheel.'); } S.atWheel = wheel;
  S.done.forEach((v, i) => { S.open[i] = clamp(S.open[i] + (v ? dt : -dt) * 0.9); });
  S.cheer = Math.max(0, S.cheer - dt);
  S.puff += dt * (0.5 + Math.abs(S.v) * 1.6 + (S.steam > 9 ? 4 : 0) + (S.cheer > 0 ? 14 : 0));
  if (S.puff > 1) { S.puff = 0; puff(1); }
  // The gauges are HTML, so they're changed only when the difference would show.
  const m = $('steam'), s = Math.round(S.steam * 10) / 10;
  if (Math.abs(m.value - s) >= 0.1) m.value = s;
  if (!S.done[0] && Math.abs($('g1-bar').value - Math.min(6, s)) >= 0.1) $('g1-bar').value = Math.min(6, s);
}

// #region panels
const root = () => all(move(S.x, 0, S.z), turnY(-S.yaw));
/** The robot's body bobs and leans, and its back goes with it. */
const body = (t) => all(root(), move(0, Math.abs(Math.sin(S.phase)) * 0.035 + (S.cheer > 0 ? Math.abs(Math.sin(t * 9)) * 0.16 : 0), 0), turnZ(Math.sin(S.phase) * 0.045 - S.turn * 0.06), turnX(-S.v * 0.045));
const wall = (x, z, y = 1.62) => move(x, y, z);
const PANELS = [
  { el: $('n1'), wide: 1.22, where: () => wall(1.52, GATES[0] + 0.13) }, { el: $('g1'), wide: 1.15, where: () => wall(-1.52, GATES[0] + 0.15) },
  { el: $('n2'), wide: 1.25, chalk: true, where: () => wall(1.52, GATES[1] + 0.13) }, { el: $('g2'), wide: 1.2, where: () => wall(-1.52, GATES[1] + 0.15) },
  { el: $('n3'), wide: 1.22, where: () => wall(1.52, GATES[2] + 0.13) }, { el: $('g3'), wide: 1.15, where: () => wall(-1.52, GATES[2] + 0.15) },
  { el: $('end'), wide: 1.7, where: () => wall(0, END + 0.15, 1.75) },
  // The hologram hangs over the robot's right hand, clear of the gate controls on the left, and never keeps still.
  { el: $('bag'), wide: 0.98, holo: true, where: (t) => all(root(), move(0.17 + Math.sin(t * 0.9) * 0.03, 1.98 + Math.sin(t * 1.7) * 0.035, -0.12), turnY(Math.sin(t * 1.1) * 0.24), turnX(-0.06 + Math.sin(t * 0.8) * 0.05)) },
  { el: $('back'), wide: 0.8, back: true, where: (t) => all(body(t), move(0, 0.74, 0.475)) },
];
for (const p of PANELS) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; p.hit = null; p.key = ''; }
// #endregion panels

// #region robot
const BRASS = [0.72, 0.42, 0.16], DARK = [0.13, 0.12, 0.13], COPPER = [0.62, 0.24, 0.13], WOOL = [0.7, 0.07, 0.07], CREAM = [0.85, 0.78, 0.62];
function robot(sc, t) {
  const B = body(t), R = root(), swing = Math.sin(S.phase), put = (shape, m, c, mat = 3) => sc.draw(shape, m, c, mat);
  for (const [x, s] of [[-0.2, swing], [0.2, -swing]]) {
    const L = all(R, move(x, 0.36, 0), turnX(s * 0.55 * clamp(Math.abs(S.v) * 1.5)));
    put('tube', all(L, move(0, -0.14, 0), size(0.075, 0.3, 0.075)), DARK); put('ball', all(L, move(0, -0.3, -0.05), size(0.13, 0.08, 0.2)), COPPER);
  }
  put('tube', all(B, move(0, 0.68, 0), size(0.44, 0.52, 0.38)), BRASS);
  put('ball', all(B, move(0, 0.94, 0), size(0.44, 0.24, 0.38)), BRASS); put('ball', all(B, move(0, 0.42, 0), size(0.44, 0.15, 0.38)), COPPER);
  for (const y of [0.5, 0.9]) put('tube', all(B, move(0, y, 0), size(0.455, 0.035, 0.395)), COPPER);
  put('box', all(B, move(0, 0.74, 0.37), size(0.88, 0.77, 0.19)), DARK);                       // the backplate the controls are on
  for (const [x, y] of [[-0.41, 0.39], [0.41, 0.39], [-0.41, 1.09], [0.41, 1.09]]) put('ball', all(B, move(x, y, 0.465), size(0.03)), BRASS);
  const H = all(B, move(0, 1.2, -0.02), turnY(-S.turn * 0.25), turnX(S.cheer > 0 ? 0.3 : 0));
  put('ball', all(H, size(0.25, 0.23, 0.25)), BRASS);
  put('ball', all(H, move(0, 0.07, 0.01), size(0.268, 0.2, 0.268)), WOOL, 0); put('tube', all(H, move(0, 0.055, 0.005), size(0.275, 0.075, 0.275)), CREAM, 0); put('ball', all(H, move(0, 0.29, 0.02), size(0.08)), CREAM, 0);
  for (const x of [-0.1, 0.1]) sc.draw('ball', all(H, move(x, -0.04, -0.21), size(0.05)), S.lamp ? [1, 0.9, 0.6] : [0.45, 0.4, 0.3], 4);
  put('tube', all(B, move(0.33, 1.16, 0.12), size(0.065, 0.36, 0.065)), DARK); put('tube', all(B, move(0.33, 1.34, 0.12), size(0.085, 0.05, 0.085)), COPPER);
  // Arms. The right one comes up to hold out the hologram.
  const up = S.bagT * S.bagT * (3 - 2 * S.bagT);
  for (const [x, s, k] of [[-0.5, -swing, S.cheer > 0 ? 1 : 0], [0.5, swing, up]]) {
    const A = all(B, move(x, 0.93, 0), turnZ(Math.sign(x) * (0.16 + 0.5 * k)), turnX(s * 0.4 * (1 - k) + k * 2.1));
    put('ball', all(A, size(0.095)), COPPER); put('tube', all(A, move(0, -0.2, 0), size(0.055, 0.36, 0.055)), DARK); put('ball', all(A, move(0, -0.41, 0), size(0.085)), BRASS);
    if (x > 0) S.hand = at(A, 0, -0.5, 0);
  }
  S.stack = at(B, 0.33, 1.42, 0.12);
  S.head = at(H, 0, 0, -0.26);
}
// #endregion robot

function tunnel(sc) {
  const BRICK = [0.5, 0.3, 0.24], SLAB = [0.34, 0.36, 0.38], IRON = [0.24, 0.3, 0.35], mid = (BACK + END) / 2, long = BACK - END;
  sc.draw('box', all(move(0, -0.1, mid), size(HALF * 2, 0.2, long)), SLAB, 2); sc.draw('box', all(move(0, HIGH + 0.1, mid), size(HALF * 2, 0.2, long)), BRICK, 1);
  for (const x of [-1, 1]) {
    sc.draw('box', all(move(x * (HALF + 0.1), HIGH / 2, mid), size(0.2, HIGH, long)), BRICK, 1);
    sc.draw('tube', all(move(x * (HALF - 0.16), 2.72, mid), turnX(Math.PI / 2), size(0.09, long, 0.09)), COPPER, 3);
  }
  sc.draw('box', all(move(0, HIGH / 2, BACK + 0.1), size(HALF * 2, HIGH, 0.2)), BRICK, 1); sc.draw('box', all(move(0, HIGH / 2, END - 0.1), size(HALF * 2, HIGH, 0.2)), BRICK, 1);
  GATES.forEach((z, i) => {
    if (z > S.z + 6) return;
    const w = HALF - DOOR;
    for (const x of [-1, 1]) sc.draw('box', all(move(x * (DOOR + w / 2), HIGH / 2, z), size(w, HIGH, 0.2)), BRICK, 1);
    sc.draw('box', all(move(0, 2.65, z), size(DOOR * 2, 0.9, 0.2)), BRICK, 1);
    for (const x of [-1, 1]) sc.draw('box', all(move(x * (DOOR + 0.04), 1.1, z), size(0.12, 2.2, 0.3)), IRON, 3);
    if (S.open[i] < 0.98) for (const h of [0.16, 0.34]) sc.draw('tube', all(move(0, h - S.open[i] * 0.45, z + RAIL - 0.5), turnZ(Math.PI / 2), size(0.035, HALF * 2, 0.035)), [0.75, 0.5, 0.08], 3);
    const y = S.open[i] ** 2 * (3 - 2 * S.open[i]) * 2.15;
    if (y < 2.1) for (let k = -3; k <= 3; k++) sc.draw('tube', all(move(k * 0.24, 1.1 + y, z), size(0.035, 2.2, 0.035)), IRON, 3);
    if (y < 2.1) for (const h of [0.35, 1.7]) sc.draw('box', all(move(0, h + y, z), size(DOOR * 2, 0.08, 0.06)), IRON, 3);
  });
}
const WARM = [1, 0.62, 0.28], COLD = [0.5, 0.75, 1];
// The second stretch of tunnel has no lamps, so the chalk needs the robot's.
const LAMPS = [[-HALF + 0.3, 2.3, -4.6, WARM], [HALF - 0.3, 2.3, -4.6, WARM], [-HALF + 0.3, 2.3, 0.5, WARM], [-HALF + 0.3, 2.2, -14.6, [0.9, 0.2, 0.1]], [HALF - 0.3, 2.3, -20, COLD], [-HALF + 0.3, 2.3, -22.6, WARM], [HALF - 0.3, 2.3, -22.8, WARM], [-HALF + 0.3, 2.3, -30, WARM], [HALF - 0.3, 2.3, -30, WARM]];

// ---------------------------------------------------------------- the frame
let scene = null, visible = false, last = 0, unit = 1, unitKey = '', frames = 0, active = 0, sent = false, uploads = 0, spent = 0;
const request = () => canvas.requestPaint?.();
function paint(changed) {
  const t0 = performance.now(), now = t0, dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60, t = now / 1000;
  last = now;
  if (auto) auto(dt);
  step(dt);
  for (const p of PANELS) if (!scene.stage.has(p.el) || changed?.includes(p.el)) { try { scene.stage.upload(p.el); uploads++; } catch {} }
  const W = canvas.clientWidth, H = canvas.clientHeight, c = Math.cos(S.cam), s = Math.sin(S.cam);
  // Behind and above, looking a little ahead. The camera stays inside the walls.
  let ex = clamp(S.x - s * 2.2, -HALF + 0.14, HALF - 0.14), ez = clamp(S.z + c * 2.2, END + 0.2, BACK - 0.15);
  for (const g of GATES) if (S.z < g && ez > g - 0.2 && Math.abs(ex) > DOOR - 0.15) ez = g - 0.2; else if (S.z > g && ez < g + 0.2) ez = Math.max(ez, g + 0.2);
  const eye = [ex, 1.95, ez], look = [S.x + s * 1.2, 1.08, S.z - c * 1.2], vp = camera(eye, look, FOV, W / H), fwd = [Math.sin(S.yaw), -0.16, -Math.cos(S.yaw)];
  const lights = LAMPS.map(([x, y, z, color]) => ({ at: [x, y, z], power: 1.7, color })).sort((a, b) => Math.hypot(a.at[0] - S.x, a.at[2] - S.z) - Math.hypot(b.at[0] - S.x, b.at[2] - S.z)).slice(0, 4);
  const holo = PANELS.find((p) => p.holo), back = at(body(t), 0, 0.8, 1.3);
  lights.push({ at: at(holo.where(t), 0, -0.3, 0.3), power: 0.55 * S.bagT, color: [0.3, 0.9, 1] }, { at: back, power: 0.35, color: [1, 0.8, 0.6] });
  S.head ??= [S.x, 1.2, S.z];
  if (scene.begin(vp, eye, { at: S.head, to: fwd, on: S.lamp }, lights, t)) {
    tunnel(scene);
    for (const [x, y, z, color] of LAMPS) if (z < S.z + 5) { scene.draw('ball', all(move(x, y, z), size(0.09, 0.12, 0.09)), color.map((v) => v * 1.1), 4); scene.draw('tube', all(move(x, y + 0.16, z), size(0.1, 0.05, 0.1)), DARK, 3); }
    robot(scene, t);
    for (const p of PANELS) {
      p.model = square(p.where(t), p.wide, p.w, p.h);
      if (p.holo) continue;
      const lit = p.back ? 1 : clamp(0.35 + lights.slice(0, 4).reduce((q, l) => q + 1.6 / (1 + Math.hypot(l.at[0] - p.model[12], l.at[2] - p.model[14]) ** 2), 0), 0.35, 1);
      // Chalk shows only where the robot's lamp falls on it.
      p.fade = p.chalk ? S.lamp * clamp(1.6 - Math.hypot(S.x - 1.52, S.z - GATES[1]) / 7) : 1;
      if (p.fade > 0.01) scene.panel(p.el, p.model, { lit: p.chalk ? 1 : lit, fade: p.fade });
    }
    scene.solid(); scene.clear(true);
    if (S.bagT > 0.01) {
      const m = holo.model, h = S.hand, a = at(m, 0, 1, 0), b = at(m, 1, 1, 0);
      scene.draw('beam', new Float32Array([a[0] - h[0], a[1] - h[1], a[2] - h[2], 0, b[0] - h[0], b[1] - h[1], b[2] - h[2], 0, 0, 0, 1, 0, h[0], h[1], h[2], 1]), [0.35, 0.95, 1], 5, S.bagT);
      scene.panel(holo.el, m, { mode: 1, fade: S.bagT * 1.05 });
      scene.solid();
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const q = puffs[i]; q.t += dt;
      if (q.t < 0) continue;
      if (!q.born) { q.born = true; [q.x, q.y, q.z] = S.stack; q.vx = (Math.random() - 0.5) * 0.3; q.vz = (Math.random() - 0.5) * 0.3; }
      q.x += q.vx * dt; q.y += (0.75 - q.t * 0.25) * dt; q.z += q.vz * dt;
      if (q.t > 1.7) { puffs.splice(i, 1); continue; }
      scene.draw('ball', all(move(q.x, q.y, q.z), size(0.06 + q.t * 0.13)), [0.75, 0.78, 0.82], 6, 0.3 * (1 - q.t / 1.7));
    }
    scene.clear(false);
  }
  place(vp, eye, W, H);
  spent += performance.now() - t0; frames++; active += dt;
  if (active > 8 && !sent) { sent = true; window.__gfx?.report?.('boiler-bot-perf', `${(frames / active).toFixed(0)} paints a second`, { fps: frames / active, ms: spent / frames, uploads, w: canvas.width, h: canvas.height }); }
  if (visible && !document.hidden) request(); else last = 0;
}

// #region place
/** Tell the browser where each panel was drawn, so that taps, focus and client rects go there. */
function place(vp, eye, W, H) {
  const size = `${W}x${H}x${canvas.width}`;
  if (unitKey !== size) { unitKey = size; unit = geometryUnit(canvas, PANELS[0].el, PANELS[0].w); }
  for (const p of PANELS) {
    const far = Math.hypot(p.model[12] - S.x, p.model[14] - S.z) > 7.5 || (p.holo && S.bagT < 0.98) || p.fade < 0.3;
    p.hit = far ? null : hitMatrix(vp, p.model, p.w, p.h, W, H, eye);
    const live = !!p.hit;
    if (p.el.inert === live) { p.el.inert = !live; p.el.ariaHidden = live ? null : 'true'; }   // Tab and a screen reader reach only what can be seen
    if (!live) { if (p.key !== 'away') { p.key = 'away'; canvas.updateElementGeometry(p.el, { canvasTransform: new DOMMatrix().translate(W / 2, H / 2).scale(0.001) }); } continue; }
    const key = p.hit.join();
    if (key === p.key) continue;
    p.key = key;
    canvas.updateElementGeometry(p.el, { canvasTransform: new DOMMatrix().scale(unit, unit).multiply(new DOMMatrix(Array.from(p.hit))) });
  }
}
// #endregion place

// #region measure
let auto = null;
/** Walk in a circle with the bag open. In every frame, check that the browser finds each control where it was drawn. */
async function measure(count = 240) {
  const keep = { ...S }, out = { frames: 0, asked: 0, right: 0, off: 0, far: 0, moved: 0, wrong: {} };
  const was = new Map(), box0 = canvas.getBoundingClientRect();
  Object.assign(S, { x: -1, z: 0.4, yaw: 0, cam: 0, bag: true, bagT: 1, steam: 4 });
  auto = () => { push.x = 0.75; push.y = -0.45; };
  const controls = PANELS.flatMap((p) => [...p.el.querySelectorAll('button, input, meter')].map((el) => ({ p, el })));
  // The middle of a control in its panel, measured with the panel's own hit box, once.
  const local = (c) => { let x = c.el.offsetWidth / 2, y = c.el.offsetHeight / 2; for (let e = c.el; e && e !== c.p.el; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; if (e.offsetParent === c.p.el || !c.p.el.contains(e.offsetParent)) break; } return [x, y]; };
  for (const c of controls) c.mid = local(c);
  await new Promise((r) => setTimeout(r, 300));
  for (let i = 0; i < count; i++) {
    await new Promise((r) => requestAnimationFrame(r));
    const box = canvas.getBoundingClientRect(), live = PANELS.filter((p) => p.hit);
    out.frames++;
    for (const c of controls) {
      if (!c.p.hit) continue;
      const [x, y] = project(c.p.hit, ...c.mid);
      if (x < 2 || y < 2 || x > box.width - 2 || y > box.height - 2) continue;
      // Is a panel that comes later in the page over this point? Then that one should be hit instead.
      const over = live.slice(live.indexOf(c.p) + 1).some((q) => { const r = [[0, 0], [q.w, 0], [q.w, q.h], [0, q.h]].map(([a, b]) => project(q.hit, a, b)); return r.every(([ax, ay], n) => { const [bx, by] = r[(n + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= -2; }); });
      if (over) continue;
      const r = c.el.getBoundingClientRect(), hit = document.elementFromPoint(box.left + x, box.top + y);
      if (!hit) continue;
      out.asked++;
      if (hit === c.el || c.el.contains(hit)) out.right++; else out.wrong[`${c.el.id} got ${hit.id || hit.localName}`] = (out.wrong[`${c.el.id} got ${hit.id || hit.localName}`] ?? 0) + 1;
      out.off = Math.max(out.off, Math.hypot(r.left + r.width / 2 - box.left - x, r.top + r.height / 2 - box.top - y));
      const w = was.get(c.el); if (w) out.moved += Math.hypot(x - w[0], y - w[1]), out.far++;
      was.set(c.el, [x, y]);
    }
  }
  auto = null; push.x = push.y = 0;
  Object.assign(S, keep); openBag(keep.bag);
  out.moved /= out.far || 1;
  return out;
}
$('measure').addEventListener('click', async (e) => {
  e.target.disabled = true; $('measured').textContent = 'Walking.';
  canvas.scrollIntoView({ block: 'center' });
  const r = await measure();
  e.target.disabled = false;
  $('measured').textContent = `${r.right} of ${r.asked} right, over ${r.frames} frames. A control moved ${r.moved.toFixed(1)} pixels a frame on average.`;
  window.__gfx?.report?.('boiler-bot-hits', `${r.right} of ${r.asked} right in ${r.frames} frames`, { moved: r.moved, wrong: JSON.stringify(r.wrong) });
});
// #endregion measure

// ---------------------------------------------------------------- hands
let hold = null;
const knob = steer.querySelector('i');
steer.addEventListener('pointerdown', (e) => { e.preventDefault(); steer.setPointerCapture(e.pointerId); hold = { id: e.pointerId, x: e.clientX, y: e.clientY }; steer.classList.add('on'); drag(e); });
function drag(e) {
  const r = steer.getBoundingClientRect(), m = 40; let x = e.clientX - hold.x, y = e.clientY - hold.y; const l = Math.hypot(x, y);
  if (l > m * 1.7) { hold.x += x * (1 - m * 1.7 / l); hold.y += y * (1 - m * 1.7 / l); }
  const dead = (v) => (Math.abs(v) < 0.16 ? 0 : v);
  push.x = dead(clamp(x / m, -1, 1)); push.y = dead(clamp(y / m, -1, 1));
  knob.style.transform = `translate(${clamp(e.clientX - r.left, 28, r.width - 28)}px, ${clamp(e.clientY - r.top, 28, r.height - 28)}px)`;
}
steer.addEventListener('pointermove', (e) => { if (e.pointerId === hold?.id) drag(e); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) steer.addEventListener(n, (e) => { if (e.pointerId === hold?.id) { hold = null; push.x = push.y = 0; steer.classList.remove('on'); } });
const held = new Set();
addEventListener('keydown', (e) => { if (!/^Arrow/.test(e.key) || !visible || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('select, textarea, summary, nav, header, input:not(#lamp)')) return; e.preventDefault(); held.add(e.key); });
addEventListener('keyup', (e) => held.delete(e.key));
addEventListener('blur', () => held.clear());
function keys() {
  let x = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0), y = (held.has('ArrowDown') ? 1 : 0) - (held.has('ArrowUp') ? 1 : 0);
  const g = pad && [...navigator.getGamepads()].find(Boolean);
  if (g) { if (Math.abs(g.axes[0]) > 0.2) x = g.axes[0]; if (Math.abs(g.axes[1]) > 0.2) y = g.axes[1]; }
  return { x, y };
}
let pad = false;
addEventListener('gamepadconnected', () => { pad = true; });

// ---------------------------------------------------------------- start
reset();
const plain = (note) => { toPlain(canvas, note); steer.hidden = true; $('measure').disabled = true; };
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL. The panels are shown as plain HTML.');
else {
  try { scene = new Scene(canvas, { onLost: () => say('The WebGL context was lost. Waiting for the browser to give it back.'), onRestored: () => { say('The WebGL context came back.'); request(); } }); } catch (err) { plain(`WebGL 2 didn't start (${err.message}). The panels are shown as plain HTML.`); }
}
if (scene) {
  canvas.addEventListener('paint', (e) => paint(e.changedElements));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) request(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) request(); });
}
window.__bot = { S, PANELS, push, measure, project, get uploads() { return uploads; }, get frames() { return frames; }, get ms() { return spent / frames; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Hit boxes hold while the panels move and turn', apart: true, timeout: 12000, expect: 'pass', why: 'Walk in a circle for 60 frames in a hidden copy of this page and check every control in every frame.',
    run: async () => { request(); const r = await measure(60); return need(r.asked > 100 && r.right === r.asked, `${r.right} of ${r.asked} right over ${r.frames} frames, moving ${r.moved.toFixed(1)} px a frame.${r.right === r.asked ? '' : ` ${JSON.stringify(r.wrong)}`}`); } },
  { name: 'updateElementGeometry() takes a perspective matrix', expect: 'pass', why: 'Give a button a matrix that leans it away from you. A point inside its box but outside the leaning shape should miss.',
    run: async () => {
      const f = await drawn('<button drawable style="all:unset;display:block;width:120px;height:120px;background:#fc0"></button>', 160, 140);
      const m = new Float32Array([1, 0, 0, 0, 0.45, 1, 0, 0.0075, 0, 0, 1, 0, 10, 10, 0, 1]);   // the far edge is about half as wide
      const u = geometryUnit(f.cv, f.el, 120);
      f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().scale(u, u).multiply(new DOMMatrix(Array.from(m))) }); f.el.toggleAttribute('data-t'); await frame();
      const r = f.cv.getBoundingClientRect(), hit = (p) => document.elementFromPoint(r.left + p[0], r.top + p[1]) === f.el;
      if (!document.elementFromPoint(r.left + 40, r.top + 40)) return need(true, 'The fixture is off the screen, so there was nothing to hit.');
      const inside = [[8, 8], [112, 8], [112, 112], [8, 112]].map(([x, y]) => hit(project(m, x, y))), outside = [[-10, 112], [130, 112]].map(([x, y]) => hit(project(m, x, y)));
      return need(inside.every(Boolean) && !outside.some(Boolean), `${inside.filter(Boolean).length} of 4 points just inside the corners hit. ${outside.filter(Boolean).length} of 2 just outside hit.`);
    } },
  { name: 'A meter changed by the script names its panel in the next paint', expect: 'pass', why: "That's the only time the panel's texture is copied again.",
    run: async () => { const f = await drawn('<div drawable style="width:120px;height:40px;background:#fff"><meter max="10" value="2"></meter></div>', 140, 50); const named = await namedBy(f, () => { f.el.querySelector('meter').value = 8; }); return need(!!named?.includes(f.el), `Named: ${named ? named.map((e) => e.localName).join(', ') : 'nothing'}.`); } },
];
runTests($('tests'), scene ? tests : []);
