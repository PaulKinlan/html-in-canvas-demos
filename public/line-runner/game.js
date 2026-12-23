// A platformer whose level is a live page. The ledges come from Range.getClientRects() on the page's own
// text, the solid blocks from its buttons and inputs, and they are measured again whenever a paint event
// says the page's picture changed. Landing on a button clicks it; the door is a text input.
import { banner, runTests } from '/shared/support.js';
import { mount, put, clamp } from '/lib/stage-2d.js';
import { need, drawn, namedBy } from '/lib/check-kit.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('stage'), level = $('level'), form = $('level-form'), door = $('door'), sw = $('switch');
const codeOut = $('code'), status = $('status'), stats = $('stats'), slow = $('slow'), show = $('show'), grow = $('grow');
const LW = 400, LH = 680, FLOOR = LH - 4, CODE = 'PAINT';
const RW = 12, RH = 26, G = 1400, JUMP = 520, RUN = 150, SPRING = Math.sqrt(2 * G * 215);
const PAPER = '#f3ecdd', INK = '#1d1a16', RED = '#d2452b';
const say = (text) => { status.textContent = text; };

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
    if (!t.data.length) continue;                         // spaces count: they join the words either side
    const el = t.parentElement;
    if (el.closest('button')) continue;                   // a button is a solid box, not a line
    if (getComputedStyle(el).visibility !== 'visible') continue;   // hidden text still has rects
    if (!ids.has(t)) ids.set(t, ++nextId);
    range.selectNodeContents(t);
    [...range.getClientRects()].forEach((r, i) => {
      if (r.width < 2) return;
      const b = box(r);                                  // 4 px of grace at each end, so a space between
      out.push({ ...b, x0: b.x0 - 4, x1: b.x1 + 4, y: b.y0 + 3, key: `${ids.get(t)}:${i}`, el, spring: !!el.closest('a') });
    });
  }
  ledges = out;
  solids = [...level.querySelectorAll('button, input')].map((el) => ({ ...box(el.getBoundingClientRect()), el, kind: el === door ? 'door' : el.type === 'checkbox' ? 'check' : 'button' }));
  // The doorway has a floor: the line either side carries on under it.
  const d = solids.find((s) => s.kind === 'door'), next = d && ledges.find((l) => Math.abs(l.x0 - d.x1) < 8 && l.y0 > d.y0);
  if (d) ledges.push({ x0: d.x0 - 2, x1: d.x1 + 2, y0: d.y1 - 25, y1: d.y1 - 4, y: next?.y ?? d.y1 - 22, key: 'doorway', el: door, spring: false });
  pickups = [...level.querySelectorAll('mark:not(.got)')].map((el) => ({ ...box(el.getBoundingClientRect()), el }));
  const ms = performance.now() - t0;
  builds++; buildMs += ms; lastBuild = ms;
}
/** A line made of the pieces of text that touch on the same row, for drawing the bend. */
function lineOf(l) {
  let x0 = l.x0, x1 = l.x1, y0 = l.y0, y1 = l.y1, grew = true;
  while (grew) {
    grew = false;
    for (const o of ledges) if (Math.abs(o.y0 - l.y0) < 3 && o.x1 > x0 - 6 && o.x0 < x1 + 6 && (o.x0 < x0 || o.x1 > x1)) { x0 = Math.min(x0, o.x0); x1 = Math.max(x1, o.x1); y0 = Math.min(y0, o.y0); y1 = Math.max(y1, o.y1); grew = true; }
  }
  return { x0, x1, y0, y1 };
}
// #endregion ledges

// #region rebuild
// A paint event that names the article means its picture changed: a letter typed, a word crossed out,
// the bridge shown. Measure again, and keep the runner on the line it was standing on.
canvas.addEventListener('paint', (e) => { if (e.changedElements?.length) dirty = true; });
function rebuild() {
  const on = P.ground;
  build();
  if (on?.ledge) {
    const same = ledges.find((l) => l.key === on.ledge.key);
    if (same) { P.x += same.x0 - on.ledge.x0; P.y = same.y; P.ground = { ledge: same }; } else P.ground = null;
  } else if (on?.solid) {
    const same = solids.find((s) => s.el === on.solid.el);
    if (same && !(same.kind === 'door' && door.classList.contains('open'))) { P.y = same.y0; P.ground = { solid: same }; } else P.ground = null;
  }
  stats.textContent = `${ledges.length} ledges, ${solids.length} solid boxes. Measured ${builds} times, last in ${lastBuild.toFixed(2)} ms.`;
}
// #endregion rebuild

// #region physics
const P = { x: 34, y: FLOOR, vx: 0, vy: 0, ground: { floor: true }, face: 1, coyote: 0, buffer: 0, phase: 0, squash: 0, sprung: false };
const keys = { left: false, right: false, jump: false, down: false };
let started = 0, finished = 0;
const solid = (s) => !(s.kind === 'door' && door.classList.contains('open'));
const blocks = (s) => solid(s) && s.kind !== 'check';      // a checkbox is stood on, never walked into
const across = (a0, a1, b0, b1) => a1 > b0 && a0 < b1;

function step(dt) {
  const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const target = dir * RUN, acc = P.ground ? 1600 : 800;
  P.vx += clamp(target - P.vx, -acc * dt, acc * dt);
  if (dir) P.face = dir;
  P.coyote = P.ground ? 0.09 : P.coyote - dt;
  P.buffer -= dt;
  if (P.buffer > 0 && P.coyote > 0) { P.vy = -JUMP; P.ground = null; P.coyote = 0; P.buffer = 0; P.sprung = false; dust(P.x, P.y, 4); }
  P.vy = Math.min(P.vy + G * dt, 900);
  P.dropT = (P.dropT ?? 0) - dt;
  if (keys.down && P.ground?.ledge) { P.drop = P.ground.ledge.key; P.dropT = 0.2; P.ground = null; }   // down drops through a line

  // Across. Solid boxes stop you from the side; lines don't.
  let nx = clamp(P.x + P.vx * dt, RW / 2, LW - RW / 2);
  for (const s of solids) {
    if (!blocks(s) || !across(P.y - RH, P.y - 0.5, s.y0, s.y1) || !across(nx - RW / 2, nx + RW / 2, s.x0, s.x1)) continue;
    nx = P.vx > 0 ? s.x0 - RW / 2 : s.x1 + RW / 2;
    P.vx = 0;
    if (s.kind === 'door') knock();
  }
  P.x = nx;

  // Down or up. A line holds you only if your feet come down onto it from above.
  const oy = P.y;
  let ny = oy + P.vy * dt, land = null;
  if (P.vy >= 0) {
    for (const l of ledges) if (!(P.dropT > 0 && P.drop === l.key) && across(P.x - RW / 2 + 2, P.x + RW / 2 - 2, l.x0, l.x1) && oy <= l.y + 0.5 && ny >= l.y && (!land || l.y < land.y)) land = { y: l.y, ledge: l };
    for (const s of solids) if (solid(s) && across(P.x - RW / 2 + 1, P.x + RW / 2 - 1, s.x0, s.x1) && oy <= s.y0 + 0.5 && ny >= s.y0 && (!land || s.y0 < land.y)) land = { y: s.y0, solid: s };
    if (ny >= FLOOR && (!land || FLOOR < land.y)) land = { y: FLOOR, floor: true };
  } else {
    // Jumping up through a line pushes its words apart for a moment.
    for (const l of ledges) if (across(P.x - RW / 2, P.x + RW / 2, l.x0, l.x1) && oy - RH / 2 > l.y && ny - RH / 2 <= l.y && !pierces.some((f) => f.key === l.key && f.t < 0.2)) pierces.push({ key: l.key, line: lineOf(l), x: P.x, t: 0 });
    for (const s of solids) if (blocks(s) && across(P.x - RW / 2, P.x + RW / 2, s.x0, s.x1) && oy - RH >= s.y1 - 0.5 && ny - RH < s.y1) {
      ny = s.y1 + RH; P.vy = 0;
      if (s.kind === 'button') bump(s);                    // hit a button from below and it's pressed
    }
    if (ny - RH < 0) { ny = RH; P.vy = 0; }
  }
  if (land) {
    const was = P.ground, impact = P.vy;
    ny = land.y; P.vy = 0;
    P.ground = land.ledge ? { ledge: land.ledge } : land.solid ? { solid: land.solid } : { floor: true };
    if (!was) landed(land, impact);
  } else P.ground = null;
  P.y = ny;

  const l = P.ground?.ledge;
  if (l?.spring) {                                         // a link throws you up, landed on or walked onto
    P.vy = -SPRING; P.ground = null; P.sprung = true;
    springFx = { t: 0, ...lineOf(l), x0: l.x0, x1: l.x1 };
    say('A link is a spring.');
  }
  if (P.ground && Math.abs(P.vx) > 8) P.phase += Math.abs(P.vx) * dt * 0.11;
  for (const m of pickups) if (!m.el.classList.contains('got') && across(P.x - RW / 2, P.x + RW / 2, m.x0, m.x1) && across(P.y - RH, P.y, m.y0, m.y1 + 4)) collect(m);
}

function landed(land, impact) {
  P.squash = Math.min(1, impact / 700);
  sag.v += impact / 260;
  if (impact > 300) dust(P.x, land.y, 6);
  if (land.solid) {
    pressBy(land.solid.el);                               // the same click a finger would make
  }
}

let runnerPress = false;
/** Press a control the way a finger would: click() it, or submit the form with it. */
function pressBy(el) {
  runnerPress = true;
  try { if (el.type === 'submit') form.requestSubmit(el); else el.click(); } finally { runnerPress = false; }
}
function bump(s) {
  pressBy(s.el);
  springFx = { t: 0, x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, up: true };
}

let knocked = 0;
function knock() {
  if (performance.now() - knocked < 2500) return;
  knocked = performance.now();
  say(door.value ? `The door doesn't open for "${door.value}".` : 'The door is shut. Tap it and type the code.');
}
// #endregion physics

// The page's own controls.
sw.addEventListener('click', () => {
  const on = sw.getAttribute('aria-pressed') !== 'true';
  sw.setAttribute('aria-pressed', on);
  level.classList.toggle('bridged', on);
  say(on ? 'The bridge is there now. It was laid out all along, just not visible.' : 'The bridge has gone.');
});
door.addEventListener('input', () => {
  const open = door.value.trim().toUpperCase() === CODE;
  if (open !== door.classList.contains('open')) say(open ? 'The door is open.' : 'The door has shut again.');
  door.classList.toggle('open', open);
});
grow.addEventListener('beforeinput', (e) => {
  if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); grow.blur(); return; }
  if (e.inputType.startsWith('insert') && grow.textContent.length >= 48) e.preventDefault();   // long enough to reach, short of the wall
});
// Enter (Go on a phone keyboard) in the door would submit the form through Finish. Close the keyboard instead.
door.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); door.blur(); } });
level.addEventListener('scroll', () => { level.scrollLeft = 0; level.scrollTop = 0; });   // a caret can scroll even a clipped box
slow.addEventListener('change', () => say(slow.checked ? 'Slow motion is on.' : 'Slow motion is off.'));
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (finished) return;
  const onIt = runnerPress;
  if (!onIt) { say("You pressed Finish yourself. It's a submit button, so it works, but the runner hasn't got there."); return; }
  finished = performance.now();
  const secs = started ? ((finished - started) / 1000).toFixed(1) : '0';
  say(`Finished in ${secs} seconds, with ${pickups.length ? 5 - pickups.length : 5} of 5 letters collected.`);
  burst(solids.find((s) => s.el === e.submitter), 12);
  stage.request();
});
$('again').addEventListener('click', () => {
  for (const m of level.querySelectorAll('mark.got')) m.classList.remove('got');
  if (sw.getAttribute('aria-pressed') === 'true') sw.click();
  door.value = ''; door.classList.remove('open');
  Object.assign(P, { x: 34, y: FLOOR, vx: 0, vy: 0, ground: { floor: true }, sprung: false });
  started = finished = 0; got.length = 0; codeOut.value = '_ _ _ _ _';
  say('Back at the bottom. Your typing is still there.');
  dirty = true; stage.request();
});
show.addEventListener('change', () => stage.request());

// #region pickups
const got = [];
function collect(m) {
  m.el.classList.add('got');
  got.push(m.el.dataset.l);
  codeOut.value = [...CODE].map((c) => (got.includes(c) ? c : '_')).join(' ');
  say(got.length === 5 ? `All five letters. The code is ${CODE}.` : `Collected ${m.el.dataset.l}. ${5 - got.length} to go.`);
  const at = codeOut.getBoundingClientRect(), base = level.getBoundingClientRect();
  burst(m, 8, { x: at.left - base.left + at.width / 2, y: at.top - base.top + at.height / 2 });
}
// #endregion pickups

// ---------------------------------------------------------------- effects
let fx = [], springFx = null, pierces = [];
const sag = { d: 0, v: 0 };
function dust(x, y, n) { for (let i = 0; i < n; i++) fx.push({ kind: 'dust', x, y, vx: (Math.random() - 0.5) * 90, vy: -Math.random() * 50, life: 0.45, t: 0 }); }
/** Copy a piece of the drawn page into a plain canvas and break it into pieces. */
let pendingBursts = [];
function burst(r, n, to) { if (r) pendingBursts.push({ r, n, to }); }
function cutPieces(b, s) {
  const pad = 2, sx = Math.floor((b.r.x0 - pad) * s), sy = Math.floor((b.r.y0 - pad) * s);
  const sw2 = Math.ceil((b.r.x1 - b.r.x0 + pad * 2) * s), sh = Math.ceil((b.r.y1 - b.r.y0 + pad * 2) * s);
  if (sw2 < 2 || sh < 2) return;
  const img = document.createElement('canvas');
  img.width = sw2; img.height = sh;
  img.getContext('2d').drawImage(canvas, sx, sy, sw2, sh, 0, 0, sw2, sh);
  const cols = b.n, rows = Math.max(2, Math.round(b.n * sh / sw2)), pw = sw2 / cols, ph = sh / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = b.r.x0 - pad + (i + 0.5) * pw / s, y = b.r.y0 - pad + (j + 0.5) * ph / s;
    fx.push({ kind: 'piece', img, sx: i * pw, sy: j * ph, sw: pw, sh: ph, w: pw / s, h: ph / s, x, y, x0: x, y0: y,
      vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 160, spin: (Math.random() - 0.5) * 12, a: 0, to: b.to, life: b.to ? 1.3 : 1.6, t: 0 });
  }
}
function updateFx(dt) {
  for (const f of fx) {
    f.t += dt;
    if (f.kind === 'piece' && f.to && f.t > 0.35) {        // home in on the door code
      const k = Math.min(1, (f.t - 0.35) / 0.8), e = k * k * (3 - 2 * k);
      f.hx ??= f.x; f.hy ??= f.y;
      f.x = f.hx + (f.to.x - f.hx) * e; f.y = f.hy + (f.to.y - f.hy) * e - Math.sin(e * Math.PI) * 60;
      f.a += f.spin * dt;
    } else { f.vy += 600 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a += (f.spin ?? 0) * dt; }
  }
  fx = fx.filter((f) => f.t < f.life);
  // The line you stand on is a spring too: a damped wobble on top of a steady sag.
  sag.v += (-(sag.d) * 180 - sag.v * 14) * dt;
  sag.d += sag.v * dt;
  P.squash = Math.max(0, P.squash - dt * 5);
  if (springFx && (springFx.t += dt) > 0.45) springFx = null;
  for (const f of pierces) f.t += dt;
  pierces = pierces.filter((f) => f.t < 0.5);
}

// #region draw
const copy = document.createElement('canvas');
const cctx = copy.getContext('2d');
function sizeCopy(w, h) { if (copy.width < w) copy.width = w; if (copy.height < h) copy.height = h; }
function draw(ctx, w, now) {
  const k = w / LW, s = k * (canvas.width / w);
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, canvas.height);
  ctx.save(); ctx.scale(k, k);
  put(ctx, level, 0, 0, LW, LH);                          // the page, and its hit regions, at 400 by 680
  ctx.restore();
  for (const b of pendingBursts) cutPieces(b, s);         // cut from the page as it was just drawn
  pendingBursts = [];
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const foot = bend(ctx, s);
  if (springFx) stretch(ctx, s, springFx);
  ctx.restore();
  ctx.save(); ctx.scale(k, k);
  for (const f of fx) drawFx(ctx, f);
  drawRunner(ctx, now, foot);
  if (show.checked) overlay(ctx);
  ctx.restore();
}
/** The line under the runner, copied out and drawn back in slices pushed down around the feet. */
function bend(ctx, s) {
  for (const f of pierces) warp(ctx, s, f.line, f.x, -7 * (1 - f.t / 0.5) ** 2, 16);
  const l = P.ground?.ledge;
  if (!l) return 0;
  const depth = Math.max(-2, Math.min(7, 2.2 + sag.d));
  return warp(ctx, s, lineOf(l), P.x, depth, 30);
}
/** Copy a strip of the drawn page into a plain canvas and draw it back in two-pixel slices, each moved
 *  down by a bell curve centred on cx. Returns how far the centre moved. */
function warp(ctx, s, line, cx, depth, width) {
  const x0 = line.x0 - 3, x1 = line.x1 + 3, y0 = line.y0 - 3, y1 = line.y1 + 3;
  const sx = Math.floor(x0 * s), sy = Math.floor(y0 * s), sw2 = Math.ceil((x1 - x0) * s), sh = Math.ceil((y1 - y0) * s);
  sizeCopy(sw2, sh);
  cctx.clearRect(0, 0, sw2, sh);
  cctx.drawImage(canvas, sx, sy, sw2, sh, 0, 0, sw2, sh);
  ctx.fillStyle = PAPER; ctx.fillRect(sx, sy, sw2, sh);
  const slice = Math.max(1, Math.round(s * 2));
  const dip = (x) => depth * Math.exp(-(((x - cx) / width) ** 2));
  for (let x = 0; x < sw2; x += slice) ctx.drawImage(copy, x, 0, slice, sh, sx + x, sy + dip((sx + x) / s) * s, slice, sh);
  return dip(cx);
}
/** The link stretches up and settles after it throws you. */
function stretch(ctx, s, f) {
  const x0 = f.x0 - 2, x1 = f.x1 + 2, y0 = f.y0 - 2, y1 = f.y1 + 4;
  const sx = Math.floor(x0 * s), sy = Math.floor(y0 * s), sw2 = Math.ceil((x1 - x0) * s), sh = Math.ceil((y1 - y0) * s);
  sizeCopy(sw2, sh);
  cctx.clearRect(0, 0, sw2, sh);
  cctx.drawImage(canvas, sx, sy, sw2, sh, 0, 0, sw2, sh);
  ctx.fillStyle = PAPER; ctx.fillRect(sx, sy, sw2, sh);
  const wave = Math.sin(Math.min(1, f.t / 0.45) * Math.PI);
  if (f.up) { ctx.drawImage(copy, 0, 0, sw2, sh, sx, sy - wave * 5 * s, sw2, sh); return; }   // a bumped button jumps
  const k = 1 + 1.4 * wave * (1 - f.t / 0.45 * 0.5);
  ctx.drawImage(copy, 0, 0, sw2, sh, sx, sy + sh - sh * k, sw2, sh * k);
}
function drawFx(ctx, f) {
  if (f.kind === 'dust') { ctx.globalAlpha = 1 - f.t / f.life; ctx.fillStyle = '#b5a888'; ctx.beginPath(); ctx.arc(f.x, f.y, 1.5 + f.t * 6, 0, 7); ctx.fill(); ctx.globalAlpha = 1; return; }
  ctx.save();
  ctx.globalAlpha = Math.min(1, (f.life - f.t) * 4);
  ctx.translate(f.x, f.y); ctx.rotate(f.a);
  ctx.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, -f.w / 2, -f.h / 2, f.w, f.h);
  ctx.restore();
}
/** The runner: a little ink figure with a red head and a scarf. */
function drawRunner(ctx, now, foot) {
  const air = !P.ground, sq = P.squash, stretchY = air ? 1 + clamp(-P.vy / 2400, -0.1, 0.18) : 1 - sq * 0.25;
  ctx.save();
  ctx.translate(P.x, P.y + foot);
  ctx.scale(P.face * (2 - stretchY) * 1.25, stretchY * 1.25);
  ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const run = !air && Math.abs(P.vx) > 8, a = Math.sin(P.phase * 2.2), b = Math.cos(P.phase * 2.2);
  const legs = air ? [[-3, -3], [4, -5]] : run ? [[a * 5, -Math.max(0, b) * 3], [-a * 5, -Math.max(0, -b) * 3]] : [[-2.5, 0], [2.5, 0]];
  ctx.beginPath();
  for (const [fx2, fy] of legs) { ctx.moveTo(0, -8); ctx.lineTo(fx2 * 0.6 + 1, -4 + fy * 0.5); ctx.lineTo(fx2, fy); }
  ctx.moveTo(0, -8); ctx.lineTo(0.8, -14.5);                                // body
  const arm = air ? -1 : run ? a : 0;
  ctx.moveTo(0.6, -13); ctx.lineTo(3 + arm * 3, -9.5 - (air ? 4 : 0));
  ctx.moveTo(0.6, -13); ctx.lineTo(-3 - arm * 3, -9.5 - (air ? 4 : 0));
  ctx.stroke();
  // scarf, trailing more the faster you go
  const len = 3 + Math.min(6, Math.abs(P.vx) / 25 + (air ? 3 : 0));
  ctx.strokeStyle = RED; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(1, -15);
  for (let i = 1; i <= 4; i++) ctx.lineTo(1 - i * len / 4 * 1.6, -15 + Math.sin(now / 70 + i * 1.3) * (0.6 + i * 0.35) + (air ? i * 0.6 * Math.sign(P.vy) : i * 0.4));
  ctx.stroke();
  ctx.fillStyle = RED; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(1.2, -18.4, 3.6, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(2.6, -18.9, 0.8, 0, 7); ctx.fill();   // eye
  ctx.restore();
}
function overlay(ctx) {
  ctx.lineWidth = 2;
  for (const l of ledges) { ctx.strokeStyle = l.spring ? '#18a058' : '#1b5fd1'; ctx.beginPath(); ctx.moveTo(l.x0, l.y); ctx.lineTo(l.x1, l.y); ctx.stroke(); }
  for (const s of solids) { ctx.strokeStyle = solid(s) ? RED : 'rgba(210,69,43,.35)'; ctx.setLineDash(solid(s) ? [] : [4, 3]); ctx.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0); }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#c89200';
  for (const m of pickups) if (!m.el.classList.contains('got')) ctx.strokeRect(m.x0 - 1, m.y0 - 1, m.x1 - m.x0 + 2, m.y1 - m.y0 + 2);
}
// #endregion draw

// ---------------------------------------------------------------- the loop
let last = 0, active = 0, frames = 0, reported = false, pad = null;
const stage = mount(canvas, (ctx, w, h, now) => {
  const dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60;
  last = now;
  if (dirty) { dirty = false; rebuild(); }
  pollPad();
  let t = dt * (slow.checked ? 0.35 : 1);
  while (t > 1e-6) { const d = Math.min(t, 1 / 120); step(d); t -= d; }
  updateFx(dt * (slow.checked ? 0.35 : 1));
  draw(ctx, w, now);
  const busy = keys.left || keys.right || keys.jump || !P.ground || pierces.length > 0 || Math.abs(P.vx) > 1 || fx.length > 0 || pendingBursts.length > 0 || Math.abs(sag.v) + Math.abs(sag.d) > 0.02 || !!springFx || !!pad;
  if (busy) { active += dt; frames++; } else last = 0;
  if (active > 4 && !reported) {
    reported = true;
    window.__gfx?.report?.('line-runner-perf', `${(frames / active).toFixed(0)} paints a second while running`, { fps: frames / active, w: canvas.width, h: canvas.height, builds, buildMs: buildMs / builds });
  }
  return busy;
});

// #region input
function press(k, on) {
  if (on && !started) started = performance.now();
  if (k === 'jump' && on && !keys.jump) P.buffer = 0.14;
  keys[k] = on;
  stage.request();
}
for (const b of $('pad').querySelectorAll('button')) {
  const k = b.dataset.key, off = () => { b.classList.remove('held'); press(k, false); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); b.classList.add('held'); press(k, true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) press(k, true); } });
  b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') press(k, false); });
}
let onScreen = false;
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ' ': 'jump', ArrowUp: 'jump', w: 'jump', W: 'jump', ArrowDown: 'down', s: 'down', S: 'down' };
const typing = (t) => !!t.closest?.('input:not([type=checkbox]), textarea, select, [contenteditable]');
addEventListener('keydown', (e) => {
  const k = KEYS[e.key];
  if (!k || !onScreen || typing(e.target) || e.target.closest?.('button, a, summary, label')) return;
  e.preventDefault();
  if (!e.repeat) press(k, true);
});
addEventListener('keyup', (e) => { const k = KEYS[e.key]; if (k && keys[k]) press(k, false); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
// A gamepad, if there is one: left stick or d-pad to run, the bottom face button to jump.
addEventListener('gamepadconnected', () => { pad = { jump: false }; say('Gamepad connected.'); stage.request(); });
addEventListener('gamepaddisconnected', () => { pad = null; });
function pollPad() {
  if (!pad) return;
  const gp = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (!gp) return;
  const x = gp.axes[0] ?? 0;
  keys.left = x < -0.4 || !!gp.buttons[14]?.pressed;
  keys.right = x > 0.4 || !!gp.buttons[15]?.pressed;
  const j = !!gp.buttons[0]?.pressed;
  if (j && !pad.jump) press('jump', true);
  keys.jump = j; pad.jump = j;
}
// #endregion input

if (stage.plain) { $('pad').hidden = true; document.querySelector('.actions').hidden = true; }
window.__runner = { P, keys, press, get ledges() { return ledges; }, get solids() { return solids; }, get builds() { return builds; }, build, step };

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
