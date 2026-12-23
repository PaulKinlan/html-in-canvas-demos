// A platformer whose level is a live page. The ledges come from Range.getClientRects() on the page's own
// text, the solid blocks from its buttons and inputs, and they are measured again whenever a paint event
// says the page's picture changed. Landing on a button clicks it; the door is a text input.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park, clamp } from '/lib/stage-2d.js';
import { need, drawn, namedBy } from '/lib/check-kit.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('stage'), level = $('level'), form = $('level-form'), door = $('door'), sw = $('switch'), ferry = $('ferry');
const codeOut = $('code'), bubble = $('bubble'), win = $('win'), status = $('status'), stats = $('stats'), show = $('show'), grow = $('grow');
const LW = 400, LH = 1216, FLOOR = LH - 4, CODE = 'PAINT', LONGEST = 24;
const RW = 16, RH = 34, G = 1500, JUMP = 622, RUN = 175, SPRING = Math.sqrt(2 * G * 290);
const PAPER = '#f7f9fd', INK = '#1d2c66', RED = '#e8432e';
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

// #region ledges
let ledges = [], solids = [], pickups = [], builds = 0, buildMs = 0, lastBuild = 0, dirty = true;
const ids = new WeakMap();
let nextId = 0;
/** Measure the page: one ledge for each line of each text node, one solid box for each button and input. */
function build() {
  const t0 = performance.now();
  const base = level.getBoundingClientRect();
  const k = base.width / level.offsetWidth || 1;          // client rects follow the draw, so undo its scale
  const box = (r) => ({ x0: (r.left - base.left) / k, x1: (r.right - base.left) / k, y0: (r.top - base.top) / k, y1: (r.bottom - base.top) / k });
  const range = document.createRange(), out = [];
  const walk = document.createTreeWalker(level, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (!t.data.length) continue;                          // spaces count: they join the words either side
    const el = t.parentElement;
    if (el.closest('button')) continue;                    // a button is a solid box, not a line
    if (getComputedStyle(el).visibility !== 'visible') continue;   // hidden text still has rects
    if (!ids.has(t)) ids.set(t, ++nextId);
    range.selectNodeContents(t);
    [...range.getClientRects()].forEach((r, i) => {
      if (r.width < 2) return;
      const b = box(r);                                    // feet stand on the letters, with a little grace at each end
      out.push({ ...b, x0: b.x0 - 5, x1: b.x1 + 5, y: b.y0 + (b.y1 - b.y0) * 0.2, key: `${ids.get(t)}:${i}`, el, spring: !!el.closest('a') });
    });
  }
  solids = [...level.querySelectorAll('button, input:not([type=range])')].map((el) => ({ ...box(el.getBoundingClientRect()), el, kind: el === door ? 'door' : 'button' }));
  // The doorway has a floor: the line on its right carries on under it.
  const d = solids.find((s) => s.kind === 'door'), beside = out.find((l) => l.el === door.nextElementSibling);
  if (d) out.push({ x0: d.x0 - 30, x1: d.x1 + 30, y0: d.y1 - 30, y1: d.y1 - 4, y: beside?.y ?? d.y1 - 24, key: 'doorway', el: door });
  // The ferry's thumb. A range has no rect for it, so work it out from the value.
  const f = box(ferry.getBoundingClientRect()), T = 78, x0 = f.x0 + (f.x1 - f.x0 - T) * ferry.value / 100;
  out.push({ x0, x1: x0 + T, y0: (f.y0 + f.y1) / 2 - 15, y1: (f.y0 + f.y1) / 2 + 15, y: (f.y0 + f.y1) / 2 - 15, key: 'ferry', el: ferry });
  ledges = out;
  pickups = [...level.querySelectorAll('mark:not(.got)')].map((el) => ({ ...box(el.getBoundingClientRect()), el }));
  const ms = performance.now() - t0;
  builds++; buildMs += ms; lastBuild = ms;
}
/** The whole line a piece of text is part of, for drawing the bend. */
function lineOf(l) {
  let { x0, x1, y0, y1 } = l, grew = l.el !== ferry && l.el !== door;
  while (grew) {
    grew = false;
    for (const o of ledges) if (o.el !== ferry && o.el !== door && Math.abs(o.y0 - l.y0) < 3 && o.x1 > x0 - 4 && o.x0 < x1 + 4 && (o.x0 < x0 || o.x1 > x1)) { x0 = Math.min(x0, o.x0); x1 = Math.max(x1, o.x1); grew = true; }
  }
  return { x0, x1, y0, y1 };
}
// #endregion ledges

// #region rebuild
// A paint event that names the article means its picture changed: a letter typed, the slider dragged, a
// struck-out word gone. Measure again, and carry the runner with whatever he was standing on.
canvas.addEventListener('paint', (e) => { if (e.changedElements?.includes(level)) dirty = true; });
function rebuild() {
  const on = P.ground;
  build();
  if (on?.ledge && !won) {
    const same = ledges.find((l) => l.key === on.ledge.key);
    if (same) { P.x = clamp(P.x + same.x0 - on.ledge.x0, RW / 2, LW - RW / 2); P.y = same.y; P.ground = { ledge: same }; } else P.ground = null;
  } else if (on?.solid && !won) {
    const same = solids.find((s) => s.el === on.solid.el);
    if (same) { P.y = same.y0; P.ground = { solid: same }; } else P.ground = null;
  }
  stats.textContent = `${ledges.length} ledges and ${solids.length} solid boxes, measured ${builds} times, last in ${lastBuild.toFixed(2)} ms.`;
}
// #endregion rebuild

// #region physics
const START = { x: 40, y: 1150, vx: 0, vy: 0, ground: null, face: 1, coyote: 0, buffer: 0, dropT: 0, drop: null };
const P = { ...START, phase: 0, squash: 0 };
const keys = { left: false, right: false, down: false, jump: false };
let started = 0, won = null;
const open = () => door.classList.contains('open');
const solid = (s) => !(s.kind === 'door' && open());
const across = (a0, a1, b0, b1) => a1 > b0 && a0 < b1;

function step(dt) {
  const dir = won ? 0 : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (won) P.x += (LW / 2 - P.x) * Math.min(1, dt * 5);
  P.vx += clamp(dir * RUN - P.vx, -(P.ground ? 1800 : 1000) * dt, (P.ground ? 1800 : 1000) * dt);
  if (dir) P.face = dir;
  P.coyote = P.ground ? 0.1 : P.coyote - dt;
  P.buffer -= dt; P.dropT -= dt;
  if (P.buffer > 0 && P.coyote > 0 && !won) { P.vy = -JUMP; P.ground = null; P.coyote = 0; P.buffer = 0; dust(P.x, P.y, 4); }
  if (keys.down && P.ground?.ledge) { P.drop = P.ground.ledge.key; P.dropT = 0.25; P.ground = null; }   // down drops through a line
  P.vy = Math.min(P.vy + G * dt, 950);

  // Across. Solid boxes stop you from the side; lines don't.
  let nx = clamp(P.x + P.vx * dt, RW / 2, LW - RW / 2);
  const blocks = won ? [] : solids, stand = won ? [won] : ledges;
  for (const s of blocks) {
    if (!solid(s) || !across(P.y - RH + 1, P.y - 1, s.y0, s.y1) || !across(nx - RW / 2, nx + RW / 2, s.x0, s.x1)) continue;
    nx = P.x < (s.x0 + s.x1) / 2 ? s.x0 - RW / 2 : s.x1 + RW / 2;
    P.vx = 0;
    if (s.kind === 'door') knock();
  }
  P.x = nx;

  // Down or up. A line holds you only if your feet come down onto it from above.
  const oy = P.y;
  let ny = oy + P.vy * dt, land = null;
  if (P.vy >= 0) {
    const lift = P.coyote > -0.05 && P.dropT <= 0 ? 9 : 0.5;     // running over the gap between two words, he steps up onto the next
    for (const l of stand) if (!(P.dropT > 0 && P.drop === l.key) && across(P.x - RW / 2 + 3, P.x + RW / 2 - 3, l.x0, l.x1) && oy <= l.y + lift && ny >= l.y && (!land || l.y < land.y)) land = { y: l.y, ledge: l };
    for (const s of blocks) if (solid(s) && across(P.x - RW / 2 + 1, P.x + RW / 2 - 1, s.x0, s.x1) && oy <= s.y0 + 0.5 && ny >= s.y0 && (!land || s.y0 < land.y)) land = { y: s.y0, solid: s };
    if (ny >= FLOOR && (!land || FLOOR < land.y)) land = { y: FLOOR, floor: true };
  } else {
    // Jumping up through a line pushes its words apart for a moment.
    if (!won) for (const l of ledges) if (l.el !== ferry && l.el !== door && across(P.x - RW / 2, P.x + RW / 2, l.x0, l.x1) && oy - RH / 2 > l.y && ny - RH / 2 <= l.y) pierces.push({ line: lineOf(l), x: P.x, t: 0 });
    for (const s of blocks) if (solid(s) && across(P.x - RW / 2, P.x + RW / 2, s.x0, s.x1) && oy - RH >= s.y1 - 0.5 && ny - RH < s.y1) {
      ny = s.y1 + RH; P.vy = 0;
      if (s.kind === 'button') { pressBy(s.el); hop = { t: 0, ...s, up: true }; buzz(15); }   // hit a button from below and it's pressed
    }
    if (ny - RH < 0) { ny = RH; P.vy = 0; }
  }
  const was = P.ground, impact = P.vy;
  P.ground = land ? (land.ledge ? { ledge: land.ledge } : land.solid ? { solid: land.solid } : { floor: true }) : null;
  if (land) {
    ny = land.y; P.vy = 0;
    if (!was) { P.squash = Math.min(1, impact / 750); if (impact > 160) sag.v += impact / 200; if (impact > 320) dust(P.x, land.y, 6); if (land.solid) pressBy(land.solid.el); }
  }
  P.y = ny;

  const l = P.ground?.ledge;
  if (l?.spring) { P.vy = -SPRING; P.ground = null; hop = { t: 0, x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1 }; buzz(20); }   // a link throws you up
  if (l && !won) {
    const hint = l.el.closest('[data-hint]');
    if (hint && !hinted.has(hint) && !(hint.contains(door) && open())) { hinted.add(hint); say(hint.dataset.hint, 6); }
    const del = l.el.closest('del');
    if (del && !cracks.has(del)) cracks.set(del, 0);
  }
  if (P.ground && Math.abs(P.vx) > 8) P.phase += Math.abs(P.vx) * dt * 0.075;
  for (const m of pickups) if (!m.el.classList.contains('got') && across(P.x - RW / 2, P.x + RW / 2, m.x0, m.x1) && across(P.y - RH, P.y + 2, m.y0, m.y1)) collect(m);
  // Struck-out words fall a moment after you stand on them, and come back.
  for (const [el, t] of cracks) {
    const n = t + dt;
    cracks.set(el, n);
    if (t < 0.8 && n >= 0.8) { for (const q of ledges) if (q.el === el) cuts.push({ r: q, whole: true }); el.classList.add('gone'); buzz(8); }
    if (n > 2.8) { el.classList.remove('gone'); cracks.delete(el); }
  }
}
const hinted = new Set(), cracks = new Map();

let runnerPress = false;
/** Press a control the way a finger would: click() it, or submit the form with it. */
function pressBy(el) {
  runnerPress = true;
  try { if (el.type === 'submit') form.requestSubmit(el); else el.click(); } finally { runnerPress = false; }
}
let knocked = -1e9, knocks = 0;
function knock() {
  if (performance.now() - knocked < 1500) return;
  knocked = performance.now(); knocks++;
  say(knocks > 3 ? "It's a T. Tap the door and type it." : 'One letter short. Tap the door and type it.', 6);
}
// #endregion physics

// ---------------------------------------------------------------- what the page says, in a bubble by the runner
let stage = null, spoken = 0;                                 // spoken: seconds the bubble has left
function say(text, secs = 3.5) { bubble.textContent = text; status.textContent = text; spoken = secs; stage?.request(); }

// #region controls
sw.addEventListener('click', () => {
  const on = sw.getAttribute('aria-pressed') !== 'true';
  sw.setAttribute('aria-pressed', on);
  level.classList.toggle('bridged', on);
  say(on ? 'A bridge. It was there all along, hidden.' : 'And the bridge has gone.');
});
ferry.addEventListener('input', () => { begin(); stage.request(); });
// The door holds the letters you've found, so there's one left to type. A tap can put the caret in the middle
// of them, so with the other four in hand a T anywhere opens it. The whole word always does.
function tryDoor() {
  const typed = door.value.replace(/[^a-z]/gi, '').toUpperCase();
  const right = typed === CODE || (found().length === 4 && typed.includes('T'));
  if (right && !open()) { door.classList.add('open'); showCode(); door.value = CODE; door.blur(); say("That's it. The door is open."); buzz([20, 40, 20]); }
  else if (!right && open()) { door.classList.remove('open'); showCode(); }
}
door.addEventListener('input', tryDoor);
door.addEventListener('compositionend', tryDoor);
for (const t of ['focus', 'click']) door.addEventListener(t, () => { const n = door.value.length; door.setSelectionRange(n, n); });
// Enter (Done on a phone keyboard) closes the keyboard. In the door it would submit the form.
door.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); door.blur(); } });
grow.addEventListener('beforeinput', (e) => { if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); grow.blur(); } });
grow.addEventListener('click', () => { getSelection().selectAllChildren(grow); getSelection().collapseToEnd(); });
grow.addEventListener('input', () => {
  begin();
  if (grow.textContent.length > LONGEST) { grow.textContent = grow.textContent.slice(0, LONGEST); getSelection().selectAllChildren(grow); getSelection().collapseToEnd(); }
  if (grow.getBoundingClientRect().width / (level.getBoundingClientRect().width / LW) > 150) say('That should reach.');
});
// A tap near the door counts as a tap on it, and a link here is a spring and not a way off the page.
canvas.addEventListener('click', (e) => {
  if (e.target.closest?.('a')) { e.preventDefault(); say('Links are springs here. Run onto it.'); return; }
  if (e.target.closest?.('button, input, [contenteditable]')) return;
  const r = door.getBoundingClientRect();
  if (Math.abs(e.clientX - (r.left + r.right) / 2) < r.width * 1.3 && e.clientY > r.top && e.clientY < r.bottom + 16) door.focus();
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (won) return;
  if (!runnerPress) { say("Nice try. He has to press it himself."); return; }
  finish();
});
function reset() {
  for (const m of level.querySelectorAll('mark.got')) m.classList.remove('got');
  for (const d of level.querySelectorAll('del.gone')) d.classList.remove('gone');
  cracks.clear(); hinted.clear(); fx = [];
  sw.setAttribute('aria-pressed', 'false'); level.classList.remove('bridged');
  door.value = ''; door.classList.remove('open'); ferry.value = 0; grow.textContent = 'me';
  won = null; level.inert = false; win.inert = true; level.ariaHidden = null; win.ariaHidden = 'true'; winT = 0;
  Object.assign(P, START); cam = null; started = 0; knocks = 0; showCode();
  say('Right, then up.');
  dirty = true; stage.request();
}
$('again').addEventListener('click', reset);
$('replay').addEventListener('click', reset);
show.addEventListener('change', () => stage.request());
if (!document.fullscreenEnabled) $('full').hidden = true;
$('full').addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : $('play').requestFullscreen({ navigationUI: 'hide' }).catch((err) => say(`Full screen didn't start: ${err.message}`)); });
// #endregion controls

// ---------------------------------------------------------------- letters and the end
const found = () => [...level.querySelectorAll('mark.got')].map((m) => m.dataset.l);
function showCode() {
  const f = open() ? [...CODE] : found();
  [...codeOut.children].forEach((b, i) => { const c = f.includes(CODE[i]) ? CODE[i] : i === 4 ? '?' : ''; if (b.textContent !== c) b.textContent = c; b.className = f.includes(CODE[i]) ? 'on' : ''; });
}
function collect(m) {
  m.el.classList.add('got');
  cuts.push({ r: m, letter: CODE.indexOf(m.el.dataset.l) });
  showCode(); buzz(12);
  if (!open()) door.value = [...CODE].filter((c) => found().includes(c)).join('');
}
let winT = 0;
function finish() {
  const secs = started ? (performance.now() - started) / 1000 : 0;
  let best = Infinity;
  try { best = Math.min(+localStorage.getItem('line-runner-best') || Infinity, secs); localStorage.setItem('line-runner-best', best.toFixed(1)); } catch {}
  $('result').textContent = `That took ${secs.toFixed(1)} seconds.${best < secs ? ` Your best is ${(+best).toFixed(1)}.` : ''}`;
  status.textContent = `Finished. ${$('result').textContent}`;
  for (const l of ledges) if (l.el !== ferry && l.el !== door && l.x1 - l.x0 > 14) cuts.push({ r: l, whole: true });
  for (const s of solids) cuts.push({ r: s, whole: true });
  won = { x0: 60, x1: 340, y: 0, key: 'card', el: win };      // from here on he stands on the end card
  level.inert = true; win.inert = false; level.ariaHidden = 'true'; win.ariaHidden = null; spoken = 0; buzz([30, 50, 30, 50, 60]);
}

// ---------------------------------------------------------------- effects
let fx = [], hop = null, pierces = [], cuts = [];
const sag = { d: 0, v: 0 };
function dust(x, y, n) { for (let i = 0; i < n; i++) fx.push({ kind: 'dust', x, y, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 60, life: 0.45, t: 0 }); }
/** Copy a piece of the drawn page into a plain canvas: whole, to fall, or in bits, to fly to the letters. */
function cutOut(b, V) {
  const x0 = b.r.x0 - 2, y0 = b.r.y0 - 4, w = b.r.x1 - b.r.x0 + 4, h = b.r.y1 - b.r.y0 + 8;
  const [sx, sy] = V.px(x0, y0), pw = Math.ceil(w * V.s), ph = Math.ceil(h * V.s);
  if (sy > canvas.height || sy + ph < 0 || pw < 2) return;
  const img = document.createElement('canvas');
  img.width = pw; img.height = ph;
  img.getContext('2d').drawImage(canvas, sx, sy, pw, ph, 0, 0, pw, ph);
  const cols = b.whole ? 1 : 7, rows = b.whole ? 1 : 3;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    fx.push({ kind: 'piece', img, sx: i * pw / cols, sy: j * ph / rows, sw: pw / cols, sh: ph / rows, w: w / cols, h: h / rows, x: x0 + (i + 0.5) * w / cols, y: y0 + (j + 0.5) * h / rows,
      vx: (Math.random() - 0.5) * (b.whole ? 90 : 200), vy: b.whole ? (won ? -80 - Math.random() * 240 : 0) : -60 - Math.random() * 200, spin: (Math.random() - 0.5) * (b.whole ? 4 : 12), a: 0, letter: b.letter, life: b.whole ? 1.8 : 0.95, t: 0 });
  }
}
function updateFx(dt, V) {
  for (const f of fx) {
    f.t += dt;
    if (f.letter !== undefined && f.t > 0.25) {               // home in on the letter tile, which moves with the view
      const e = clamp((f.t - 0.25) / 0.6) ** 2, [tx, ty] = V.world(26 + f.letter * 32, 28);
      f.hx ??= f.x; f.hy ??= f.y;
      f.x = f.hx + (tx - f.hx) * e; f.y = f.hy + (ty - f.hy) * e;
    } else { f.vy += 700 * dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    f.a += (f.spin ?? 0) * dt;
  }
  fx = fx.filter((f) => f.t < f.life);
  // The line you stand on is a spring too: a damped wobble on top of a steady sag.
  sag.v += (-sag.d * 220 - sag.v * 13) * dt; sag.d += sag.v * dt;
  P.squash = Math.max(0, P.squash - dt * 5);
  if (hop && (hop.t += dt) > 0.45) hop = null;
  for (const f of pierces) f.t += dt;
  pierces = pierces.filter((f) => f.t < 0.5);
  spoken = Math.max(0, spoken - dt);
}

// #region draw
let cam = null;
/** The view: how the 400 wide page maps onto the canvas, with the camera following the runner up it. */
function view(W, H, dt) {
  const k = Math.min(W / LW, H / 380), vh = H / k, ox = (W - LW * k) / 2, dpr = canvas.width / W, s = k * dpr;
  const top = -56 / k, goal = clamp(P.y - vh * 0.6, top, Math.max(top, LH - vh));   // headroom for the letters
  if (cam === null) cam = goal;
  if (!won) cam += (goal - cam) * (1 - Math.exp(-dt * 6));
  if (Math.abs(goal - cam) < 0.3) cam = goal;
  cam = clamp(cam, top, Math.max(top, LH - vh));
  return { k, vh, ox, dpr, s, W, H, moving: !won && cam !== goal, px: (x, y) => [Math.round((x * k + ox) * dpr), Math.round((y - cam) * s)], world: (sx, sy) => [(sx - ox) / k, sy / k + cam] };
}
const copy = document.createElement('canvas');
const cctx = copy.getContext('2d');
function draw(ctx, V, now) {
  const { k, ox, W, H, dpr } = V;
  const toPage = () => { ctx.translate(ox, 0); ctx.scale(k, k); ctx.translate(0, -cam); };
  // 1. The page, see-through, with its hit regions. 2. Its bent lines. 3. The paper, slid in behind.
  ctx.save(); toPage();
  if (won) ctx.globalAlpha = 0;
  put(ctx, level, 0, 0, LW, LH);
  ctx.restore();
}
function drawRest(ctx, V, now, dt) {
  const { k, ox, W, H } = V;
  const toPage = () => { ctx.translate(ox, 0); ctx.scale(k, k); ctx.translate(0, -cam); };
  let foot = 0;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!won) {
    for (const f of pierces) warp(ctx, V, f.line, f.x, -9 * (1 - f.t / 0.5) ** 2, 20);
    const l = P.ground?.ledge;
    if (l && l.el !== ferry && l.el !== door) foot = warp(ctx, V, lineOf(l), P.x, clamp(3 + sag.d, -3, 9), 38);
    if (hop) stretch(ctx, V, hop);
  }
  ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'destination-over'; toPage(); paper(ctx, V); ctx.restore();
  ctx.save(); toPage();
  for (const f of fx) drawFx(ctx, f);
  ctx.restore();
  // The end card comes up under him.
  if (won) {
    winT = Math.min(1, winT + dt * 1.6);
    const e = 1 - (1 - winT) ** 3, cs = Math.min(1, W / 320), w = 280 * cs, h = win.offsetHeight * cs, y = H + (H * 0.42 - H) * e;
    ctx.save(); ctx.translate((W - w) / 2, y); ctx.scale(cs, cs); put(ctx, win, 0, 0, 280, win.offsetHeight); ctx.restore();
    won.y = y / k + cam;
    if (P.ground) P.y = won.y;
  } else park(canvas, win);
  ctx.save(); toPage();
  drawRunner(ctx, now, foot);
  if (show.checked && !won) overlay(ctx);
  ctx.restore();
  put(ctx, codeOut, 12, 12, codeOut.offsetWidth, codeOut.offsetHeight);
  drawBubble(ctx, V, foot);
}
/** Squared paper with a margin, behind everything. */
function paper(ctx, V) {
  const x0 = -V.ox / V.k, w = V.W / V.k, y0 = cam, h = V.vh, line = 1 / V.k;
  ctx.fillStyle = '#f4b6b0'; ctx.fillRect(4, y0, 1.6, h);
  ctx.fillStyle = '#d9e4f4';
  for (let y = Math.floor(y0 / 20) * 20; y < y0 + h; y += 20) ctx.fillRect(x0, y, w, line);
  for (let x = Math.ceil(x0 / 20) * 20; x < x0 + w; x += 20) ctx.fillRect(x, y0, line, h);
  ctx.fillStyle = PAPER; ctx.fillRect(x0, y0, w, h);
}
/** Copy a line out of the canvas and draw it back in thin slices, each moved down by a bell curve centred
 *  on cx. Returns how far the centre moved. */
function lift(ctx, V, r) {
  const [sx, sy] = V.px(r.x0 - 3, r.y0 - 5), w = Math.ceil((r.x1 - r.x0 + 6) * V.s), h = Math.ceil((r.y1 - r.y0 + 10) * V.s);
  if (copy.width < w) copy.width = w;
  if (copy.height < h) copy.height = h;
  cctx.clearRect(0, 0, copy.width, copy.height);
  cctx.drawImage(canvas, sx, sy, w, h, 0, 0, w, h);
  ctx.clearRect(sx, sy, w, h);
  return { sx, sy, w, h };
}
function warp(ctx, V, line, cx, depth, width) {
  const { sx, sy, w, h } = lift(ctx, V, line), slice = Math.max(1, Math.round(V.s * 1.5)), [mid] = V.px(cx, 0);
  for (let x = 0; x < w; x += slice) {
    const n = Math.min(slice, w - x), d = depth * Math.exp(-(((sx + x - mid) / V.s / width) ** 2));
    ctx.drawImage(copy, x, 0, n, h, sx + x, sy + d * V.s, n, h);
  }
  return depth;
}
/** A link stretches up when it throws you; a button you've hit jumps. */
function stretch(ctx, V, f) {
  const { sx, sy, w, h } = lift(ctx, V, f), wave = Math.sin(Math.min(1, f.t / 0.45) * Math.PI);
  if (f.up) { ctx.drawImage(copy, 0, 0, w, h, sx, sy - wave * 8 * V.s, w, h); return; }
  const k = 1 + 1.6 * wave * (1 - f.t);
  ctx.drawImage(copy, 0, 0, w, h, sx, sy + h - h * k, w, h * k);
}
function drawFx(ctx, f) {
  ctx.save();
  if (f.kind === 'dust') { ctx.globalAlpha = 1 - f.t / f.life; ctx.fillStyle = '#9fb2df'; ctx.beginPath(); ctx.arc(f.x, f.y, 2 + f.t * 8, 0, 7); ctx.fill(); }
  else { ctx.globalAlpha = clamp((f.life - f.t) * 4); ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, -f.w / 2, -f.h / 2, f.w, f.h); }
  ctx.restore();
}
/** The runner: a biro figure with a red scarf, outlined in paper so he reads over the words. */
function drawRunner(ctx, now, foot) {
  const air = !P.ground, up = air ? 1 + clamp(-P.vy / 2600, -0.1, 0.16) : 1 - P.squash * 0.25;
  const run = !air && Math.abs(P.vx) > 8, a = P.phase * 2.2;
  ctx.save();
  ctx.translate(P.x, P.y + foot);
  ctx.scale(P.face * (2 - up), up);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const limbs = new Path2D(), hipY = -13 + (run ? Math.abs(Math.sin(a)) * -1.5 : 0), neck = [run ? 2.5 : 0.8, hipY - 10];
  const leg = (p) => { const s = Math.sin(p), c = Math.cos(p); return air ? [s > 0 ? 6 : -5, s > 0 ? -5 : -2, 4] : run ? [s * 8, -Math.max(0, c) * 6, 3 + Math.max(0, c) * 3] : [s > 0 ? 3 : -3, 0, 1]; };
  for (const p of [a + 0.4, a + Math.PI + 0.4]) { const [fx2, fy, bend] = leg(p); limbs.moveTo(0, hipY); limbs.lineTo(fx2 * 0.5 + bend, (hipY + fy) / 2); limbs.lineTo(fx2, fy); }
  limbs.moveTo(0, hipY); limbs.lineTo(...neck);
  for (const p of [a, a + Math.PI]) { const s = run ? Math.sin(p) : p === a ? 0.6 : -0.6; limbs.moveTo(neck[0], neck[1] + 1.5); limbs.lineTo(neck[0] + s * 4 - 1, neck[1] + (air ? 0 : 6)); limbs.lineTo(neck[0] + s * 8 + 1, neck[1] + (air ? -5 : 7 - Math.abs(s) * 3)); }
  ctx.strokeStyle = PAPER; ctx.lineWidth = 7; ctx.stroke(limbs);
  ctx.beginPath(); ctx.arc(neck[0] + 1.5, neck[1] - 6, 7.6, 0, 7); ctx.fillStyle = PAPER; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(limbs);
  // The scarf trails further the faster he goes.
  const len = 5 + Math.min(12, Math.abs(P.vx) / 16 + (air ? 5 : 0));
  ctx.strokeStyle = RED; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(neck[0] + 3, neck[1] - 0.5); ctx.lineTo(neck[0] - 2, neck[1]);
  for (let i = 1; i <= 5; i++) ctx.lineTo(neck[0] - 2 - i * len / 5, neck[1] + Math.sin(now / 70 + i * 1.2) * i * 0.45 + (air ? i * 0.9 * -Math.sign(P.vy) * -1 : run ? 0 : i * 1.4));
  ctx.stroke();
  ctx.beginPath(); ctx.arc(neck[0] + 1.5, neck[1] - 6, 5.4, 0, 7);
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(neck[0] + 4, neck[1] - 6.6, 1.3, 0, 7); ctx.fill();
  ctx.restore();
}
/** The bubble is an HTML paragraph, drawn over his head and kept inside the view. */
function drawBubble(ctx, V, foot) {
  if (!spoken || won) return;
  const w = bubble.offsetWidth, h = bubble.offsetHeight, x = P.x * V.k + V.ox, top = (P.y + foot - RH - cam) * V.k;
  const bx = clamp(x - w / 2, 8, V.W - w - 8), above = top - h - 14 > 52 && P.y > 200,   // on the top row it goes underneath, clear of the door
    by = above ? top - h - 14 : (P.y - cam) * V.k + 40;
  ctx.save();
  ctx.globalAlpha = clamp(spoken * 4);
  ctx.fillStyle = INK; ctx.beginPath();
  if (above) { ctx.moveTo(x - 7, by + h - 2); ctx.lineTo(x + 7, by + h - 2); ctx.lineTo(x, by + h + 9); } else { ctx.moveTo(x - 7, by + 2); ctx.lineTo(x + 7, by + 2); ctx.lineTo(x, by - 9); }
  ctx.fill();
  put(ctx, bubble, bx, by, w, h);
  ctx.restore();
}
function overlay(ctx) {
  ctx.lineWidth = 2.5;
  for (const l of ledges) { ctx.strokeStyle = l.spring ? '#0b7a4b' : '#2f6bff'; ctx.beginPath(); ctx.moveTo(l.x0, l.y); ctx.lineTo(l.x1, l.y); ctx.stroke(); }
  ctx.strokeStyle = RED;
  for (const s of solids) { ctx.setLineDash(solid(s) ? [] : [5, 4]); ctx.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0); }
}
// #endregion draw

// ---------------------------------------------------------------- the loop
let last = 0, active = 0, frames = 0, reported = false, pad = null;
stage = mount(canvas, (ctx, W, H, now) => {
  const dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60;
  last = now;
  if (dirty) { dirty = false; rebuild(); }
  pollPad();
  for (let t = dt; t > 1e-6; t -= 1 / 120) step(Math.min(t, 1 / 120));
  const V = view(W, H, dt);
  updateFx(dt, V);
  draw(ctx, V, now);
  for (const b of cuts) cutOut(b, V);                       // cut from the page as it was just drawn
  if (cuts.length && won) dirty = false;
  cuts = [];
  drawRest(ctx, V, now, dt);
  const busy = keys.left || keys.right || keys.jump || !P.ground || Math.abs(P.vx) > 1 || V.moving || fx.length > 0 || cracks.size > 0 || pierces.length > 0 || Math.abs(sag.v) + Math.abs(sag.d) > 0.02 || !!hop || spoken > 0 || (won && winT < 1) || !!pad;
  if (busy) { active += dt; frames++; } else last = 0;
  if (active > 4 && !reported) {
    reported = true;
    window.__gfx?.report?.('line-runner-perf', `${(frames / active).toFixed(0)} paints a second while running`, { fps: frames / active, w: canvas.width, h: canvas.height, builds, buildMs: buildMs / builds });
  }
  return busy;
});
showCode();
say('Right, then up.', 6);

// #region input
function begin() { if (!started) started = performance.now(); }
function press(k, on) {
  if (keys[k] === on) return;
  if (on) { begin(); if (level.contains(document.activeElement)) document.activeElement.blur(); }   // puts the phone's keyboard away
  if (k === 'jump' && on) P.buffer = 0.14;
  keys[k] = on;
  $('pad').querySelector(`[data-key="${k}"]`)?.classList.toggle('held', on);
  stage.request();
}
// The buttons are one surface: each finger holds whichever button it is over, so a thumb can slide from
// left to right without lifting.
const fingers = new Map(), padBox = $('pad'), padKeys = [...padBox.querySelectorAll('button')];
const keyAt = (x) => padKeys.reduce((a, b) => { const d = (el) => { const r = el.getBoundingClientRect(); return Math.max(r.left - x, x - r.right, 0); }; return d(b) < d(a) ? b : a; }).dataset.key;
const hold = () => { const on = new Set(fingers.values()); for (const k in keys) press(k, on.has(k)); };
padBox.addEventListener('pointerdown', (e) => { e.preventDefault(); padBox.setPointerCapture(e.pointerId); fingers.set(e.pointerId, keyAt(e.clientX)); hold(); });
padBox.addEventListener('pointermove', (e) => {
  const was = fingers.get(e.pointerId);
  if (!was || was === 'jump') return;
  const k = keyAt(e.clientX);
  if (k !== was && k !== 'jump' && k !== 'down') { fingers.set(e.pointerId, k); hold(); }
});
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) padBox.addEventListener(t, (e) => { if (fingers.delete(e.pointerId)) hold(); });
padBox.addEventListener('contextmenu', (e) => e.preventDefault());
for (const b of padKeys) {
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(b.dataset.key, true); } });
  b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') press(b.dataset.key, false); });
}
let onScreen = false;
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ' ': 'jump', ArrowUp: 'jump', w: 'jump', W: 'jump', ArrowDown: 'down', s: 'down', S: 'down' };
addEventListener('keydown', (e) => {
  const k = KEYS[e.key];
  if (!k || !onScreen || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable], button, a, summary, label')) return;
  e.preventDefault();
  if (!e.repeat) press(k, true);
});
addEventListener('keyup', (e) => { const k = KEYS[e.key]; if (k && keys[k]) press(k, false); });
addEventListener('blur', () => { fingers.clear(); for (const k in keys) press(k, false); });
// A gamepad, if there is one: left stick or d-pad to run and drop, the bottom face button to jump.
addEventListener('gamepadconnected', () => { pad = {}; stage.request(); });
addEventListener('gamepaddisconnected', () => { pad = null; });
function pollPad() {
  const gp = pad && [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (!gp) return;
  const x = gp.axes[0] ?? 0, y = gp.axes[1] ?? 0, on = (i) => !!gp.buttons[i]?.pressed;
  const now = { left: x < -0.4 || on(14), right: x > 0.4 || on(15), down: y > 0.7 || on(13), jump: on(0) };
  for (const k in now) if (now[k] !== !!pad[k]) press(k, now[k]);
  Object.assign(pad, now);
}
// #endregion input

if (stage.plain) { padBox.hidden = true; document.querySelector('.actions').hidden = true; }
window.__runner = { P, keys, press, get ledges() { return ledges; }, get solids() { return solids; }, get builds() { return builds; }, get won() { return !!won; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A Range over text in a drawn element gives one rect per line', expect: 'pass', why: 'Wrap a sentence in a 120 px box inside a drawable canvas and ask a Range for its client rects.',
    run: async () => {
      const f = await drawn('<div drawable style="width:120px;font:16px/24px sans-serif;background:#fff;color:#000">one two three four five six seven eight</div>', 200, 120);
      const r = document.createRange(); r.selectNodeContents(f.el.firstChild);
      const rects = [...r.getClientRects()], tops = new Set(rects.map((x) => Math.round(x.top)));
      return need(tops.size >= 2 && tops.size === rects.length, `${rects.length} rects on ${tops.size} lines.`);
    } },
  { name: "A child's client rects follow where it was drawn", expect: 'pass', why: 'Draw a 100 by 40 element at twice its size at 60, 30, then ask for its getBoundingClientRect() and a Range over its text. The game divides by the scale to get back to layout units.',
    run: async () => {
      const f = await drawn('<div drawable style="width:100px;height:40px;background:#fff;font:16px sans-serif">word</div>', 300, 200, (g) => { g.ctx.setTransform(2, 0, 0, 2, 60, 30); g.ctx.drawElementImage(g.el, 0, 0, 100, 40); });
      const c = f.cv.getBoundingClientRect(), e = f.el.getBoundingClientRect();
      const r = document.createRange(); r.selectNodeContents(f.el.firstChild);
      const t = r.getBoundingClientRect(), dx = e.left - c.left, dy = e.top - c.top;
      return need(Math.abs(dx - 60) < 2 && Math.abs(dy - 30) < 2 && Math.abs(e.width - 200) < 2 && t.left - c.left >= 59, `The element's rect is at ${dx.toFixed(0)}, ${dy.toFixed(0)}, ${e.width.toFixed(0)} wide (offsetWidth ${f.el.offsetWidth}). The text's rect starts at ${(t.left - c.left).toFixed(0)} and is ${t.width.toFixed(0)} wide.`);
    } },
  { name: 'Typed text has new rects in the same task, and the next paint names it', expect: 'pass', why: 'Add words to an editable line, measure it straight away, then wait for the paint event.',
    run: async () => {
      const f = await drawn('<div drawable style="width:280px;font:16px/24px sans-serif;background:#fff;white-space:nowrap"><span contenteditable="plaintext-only">short</span></div>', 300, 50);
      const t = f.el.firstChild.firstChild, r = document.createRange();
      r.selectNodeContents(t); const w0 = r.getBoundingClientRect().width;
      let w1 = 0;
      const named = await namedBy(f, () => { t.data += ' and a lot longer'; r.selectNodeContents(t); w1 = r.getBoundingClientRect().width; });
      return need(w1 > w0 + 40 && !!named?.includes(f.el), `${w0.toFixed(0)} px became ${w1.toFixed(0)} px before the next frame. The paint event named ${named ? named.map((e) => e.localName).join(', ') : 'nothing'}.`);
    } },
  { name: 'A script click() on a drawn button changes its picture', expect: 'pass', why: 'This is how landing on the switch presses it. Click from script and wait for a paint event naming the element.',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px;height:50px;background:#fff"><button type="button" aria-pressed="false" style="all:revert;font:16px sans-serif">Switch</button></div>', 220, 60);
      const b = f.el.querySelector('button');
      b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.style.background = on ? '#6fcf7d' : ''; });
      const named = await namedBy(f, () => b.click());
      return need(b.getAttribute('aria-pressed') === 'true' && !!named?.includes(f.el), `aria-pressed is ${b.getAttribute('aria-pressed')}. The paint event named ${named ? named.map((e) => e.localName).join(', ') : 'nothing'}.`);
    } },
  { name: 'Text with visibility: hidden still has line rects', expect: 'pass', why: 'So a game has to check the computed style. The bridge relies on it.',
    run: async () => {
      const f = await drawn('<div drawable style="width:240px;font:16px sans-serif;background:#fff">a <span style="visibility:hidden">bridge of words</span></div>', 260, 40);
      const r = document.createRange(); r.selectNodeContents(f.el.querySelector('span').firstChild);
      const rects = [...r.getClientRects()];
      return need(rects.length > 0 && rects[0].width > 20, `${rects.length} rect, ${rects[0]?.width.toFixed(0)} px wide.`);
    } },
  { name: 'An input in vertical writing is drawn tall and takes a tap', expect: 'pass', why: 'The door. Draw an input with writing-mode: vertical-lr and hit test its middle.',
    run: async () => {
      const f = await drawn('<div drawable style="width:100px;height:120px;background:#fff"><input style="writing-mode:vertical-lr;width:30px;height:92px;margin:10px"></div>', 120, 130);
      const i = f.el.querySelector('input'), c = f.cv.getBoundingClientRect();
      const hit = document.elementFromPoint(c.left + 25, c.top + 56);
      return need(i.offsetHeight > i.offsetWidth * 2 && hit === i, `${i.offsetWidth} by ${i.offsetHeight}. The middle hits ${hit?.localName ?? 'nothing'}.`);
    } },
  { name: "Measuring all the game's ledges takes under 2 ms", expect: 'pass', why: "Measure the game's own page 40 times. Reading layout doesn't change the game.",
    run: async () => {
      const b0 = builds, ms0 = buildMs;
      for (let i = 0; i < 40; i++) build();
      const avg = (buildMs - ms0) / (builds - b0);
      builds = b0; buildMs = ms0;
      return need(avg < 2, `${avg.toFixed(3)} ms a time for ${ledges.length} ledges and ${solids.length} boxes.`);
    } },
];
runTests($('tests'), stage.plain ? [] : tests);
