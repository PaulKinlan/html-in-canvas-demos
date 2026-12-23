// The DOM as the level. The HTML inside the canvas is read once, turned into rooms, doors and signs,
// and its own elements are hung on the walls. Links walk you through doors, forms open barred doors,
// and the same elements read in order are a text adventure.
import { banner, runTests, isBench, testStage } from '/shared/support.js';
import { clean, plan, mount, reachable, DIR_NAMES } from './level.js';
import { World, supported, SPACING, R, EYE, viewProj, hitMatrix, frameOf, ray, doorwayHit } from './world.js';
import { puzzles, solveLights } from './puzzles.js';
import { mirror } from './mirror.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('world'), status = $('where'), textView = $('text-view'), source = $('source');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 25;
// Where you stand: a step back from the middle of the room, so the back wall fits a narrow phone screen. A tap steps you up to the wall.
const BACK = -1.3, NEAR = 0.85; // seconds of torchlight after the last thing you did, then the picture holds still

// #region state
const game = {
  level: null, parts: [], room: null, html: '',
  cam: { eye: [0, EYE, 0], yaw: 0, pitch: -0.02, fov: 1.3 },
  yaw: 0, lean: BACK, leanGoal: BACK, walk: null, fade: 0,
  lifts: new Map(), open: new Set(), mode: 'world', focus: null,
};
let world = null, plainNote = '';
// #endregion state

const say = (text) => { status.textContent = text; };
const centre = (room) => [room.cell[0] * SPACING, EYE, room.cell[1] * SPACING];
const standAt = (room, yaw, lean) => { const c = centre(room); return [c[0] + Math.sin(yaw) * lean * 1.35, EYE, c[2] - Math.cos(yaw) * lean * 1.35]; };
const doorsOut = (room) => game.level.doors.filter((d) => d.from === room);
function describe(room) {
  const ways = doorsOut(room).map((d) => `${d.portal ? 'a portal' : DIR_NAMES[d.wall]} to ${d.to.name}${d.kind === 'form' && !game.open.has(d) ? ' (barred)' : ''}`);
  return `${room.name}. ${ways.length ? 'Ways out: ' + ways.join(', ') + '.' : 'No way out but back.'}`;
}

// #region load
/** Build a level from HTML: clean it, plan it, hang its elements in the canvas and build the stone. */
async function load(html) {
  const src = clean(html);
  const level = plan(src);
  if (!level.rooms.length) { say('That HTML has no <section> elements, so there are no rooms to build.'); return false; }
  for (const { el } of game.parts) world?.stage.forget(el);
  game.html = html;
  game.level = level;
  game.lifts = new Map(); game.open = new Set(); game.walk = null; game.lean = game.leanGoal = BACK;
  game.parts = mount(level, canvas);
  puzzles(canvas);
  for (const glass of canvas.querySelectorAll('canvas.mirror-glass')) mirror(glass);
  if (game.mode === 'text') { toText(); }
  enter(level.start, level.start.entry);
  // Two frames for the new children to lay out before their sizes are read.
  await tick(); await tick();
  if (world && game.mode === 'world') { world.build(level, game.parts); wake(); }
  say(describe(game.room) + (level.title ? '' : ''));
  return true;
}
// #endregion load

/** Stand in the middle of a room, looking at the wall you came in facing. */
function enter(room, wall) {
  game.room = room;
  arrive(room);
  game.yaw = game.cam.yaw = wall * Math.PI / 2;
  game.cam.eye = standAt(room, game.cam.yaw, game.lean);
  if (game.mode === 'text') showRoom();
}

/** On arriving in a room: only its videos play, and the mirror world is drawn the wrong way round. */
function arrive(room) {
  game.cam.flip = room.theme === 'mirror';
  for (const { el, room: r } of game.parts) for (const v of el.querySelectorAll?.('video') ?? []) {
    if (r === room) { v.muted = true; v.play?.().catch(() => {}); } else v.pause?.();
  }
}

// #region walk
/**
 * Walk through a door: turn to face it, go to it, along the corridor and into the middle of the next
 * room. A portal, or a room that isn't next door, is a fade to black and back.
 */
function go(door, to = door?.to) {
  if (!to || game.walk) return;
  if (game.mode === 'text' || !world) { enter(to, door && !door.portal ? door.wall : to.entry); say(describe(to)); return; }
  const from = game.cam.eye.slice(), mid = centre(game.room), turn = door && !door.portal ? door.wall * Math.PI / 2 : game.cam.yaw;
  const path = [];
  if (door && !door.portal && door.from === game.room) {
    const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][door.wall];
    path.push(from, [mid[0] + dx * (R - 0.4), EYE, mid[2] + dz * (R - 0.4)], [mid[0] + dx * (SPACING - R + 0.4), EYE, mid[2] + dz * (SPACING - R + 0.4)], standAt(to, turn, BACK));
  }
  game.walk = { door, to, path, turn, t: 0, portal: !path.length, start: game.cam.yaw, lean: game.lean };
  game.leanGoal = BACK;
  world.place(game.cam, game.room, true);
  say(`Going to ${to.name}…`);
  wake();
}

function step(dt) {
  const w = game.walk;
  if (!w) return;
  const fast = reduced.matches ? 4 : 1;
  w.t += dt * fast;
  if (w.portal) {
    // Fade out, move, fade in.
    if (w.t < 0.4) game.fade = w.t / 0.4;
    else { if (game.room !== w.to) enter(w.to, w.to.entry); game.fade = Math.max(0, 1 - (w.t - 0.4) / 0.4); }
    if (w.t >= 0.8) finishWalk();
    return;
  }
  const T0 = 0.45, legs = [0.5, 1.1, 0.7], total = T0 + legs.reduce((a, b) => a + b);
  const ease = (x) => x * x * (3 - 2 * x);
  if (w.t < T0) {
    const k = ease(w.t / T0), by = Math.atan2(Math.sin(w.turn - w.start), Math.cos(w.turn - w.start));
    game.cam.yaw = w.start + by * k; game.lean = w.lean * (1 - k);
    return;
  }
  let t = w.t - T0, i = 0;
  while (i < legs.length - 1 && t > legs[i]) { t -= legs[i]; i++; }
  const k = Math.min(1, t / legs[i]), a = w.path[i], b = w.path[i + 1], e = i === 0 ? k * k : i === legs.length - 1 ? 1 - (1 - k) * (1 - k) : k;
  game.cam.eye = [a[0] + (b[0] - a[0]) * e, EYE + Math.sin((w.t - T0) * 9) * 0.025, a[2] + (b[2] - a[2]) * e];
  game.cam.yaw = w.turn;
  if (w.t >= total) { game.room = w.to; finishWalk(); }
}

function finishWalk() {
  const { to, face } = game.walk;
  game.walk = null; game.fade = 0;
  game.room = to; game.yaw = game.cam.yaw; game.lean = game.leanGoal = BACK; game.cam.eye = standAt(to, game.cam.yaw, BACK);
  arrive(to);
  if (face != null) game.yaw = nearest(game.cam.yaw, face * Math.PI / 2);
  say(describe(to));
  settle();
  // Someone who walked by keyboard or screen reader carries on reading in the new room.
  if (lastInput === 'key') to.heading?.focus({ preventScroll: true });
}
// #endregion walk

// #region doors
canvas.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || !canvas.contains(a)) return;
  e.preventDefault();
  takeLink(a);
});
textView.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a) return;
  e.preventDefault();
  takeLink(a);
});
/** A link is a door when it is one, and otherwise the way to the room it names, through a door if there is one. */
function takeLink(a) {
  const id = a.getAttribute('href').slice(1);
  const to = game.level.rooms.find((r) => r.id === id || r.section.querySelector(`[id="${CSS.escape(id)}"]`) || game.parts.some((p) => p.room === r && p.el.id === id));
  const door = game.level.doors.find((d) => d.el === a) ?? doorsOut(game.room).find((d) => d.to === to && d.kind !== 'form');
  go(door ?? null, door?.to ?? to);
}
// A press on the button of a form that isn't valid never gets as far as submit: the browser shows its
// own message by the field instead. This says the same thing out loud.
for (const view of [canvas, textView]) view.addEventListener('invalid', () => say('The bars don\'t move. That isn\'t the answer.'), true);
for (const view of [canvas, textView]) view.addEventListener('submit', (e) => {
  const form = e.target;
  e.preventDefault();
  const door = game.level.doors.find((d) => d.el === form);
  if (!door) return;
  if (!form.checkValidity()) {
    say('The bars don\'t move. That isn\'t the answer.');
    form.reportValidity();
    return;
  }
  if (!game.open.has(door)) { game.open.add(door); game.lifts.set(door, 0); say('The bars go up.'); }
  if (game.mode === 'world' && world && !door.portal) {
    // Let the bars rise before walking through.
    const t0 = performance.now();
    const lift = () => { const k = Math.min(1, (performance.now() - t0) / 900); game.lifts.set(door, k * k * (3 - 2 * k)); wake(); if (k < 1) requestAnimationFrame(lift); else go(door); };
    lift();
  } else go(door);
});
for (const view of [canvas, textView]) view.addEventListener('solved', () => say('Solved. Something has changed on the wall.'));
// #endregion doors

// #region hand
let drag = null, lastInput = 'pointer', pressAt = -1e9;
addEventListener('keydown', () => { lastInput = 'key'; }, true);
addEventListener('pointerdown', () => { lastInput = 'pointer'; pressAt = performance.now(); }, true);
canvas.addEventListener('pointerdown', (e) => {
  // A press on an element is the element's. A press on the stone turns you.
  if (e.target !== canvas || game.walk) return;
  drag = { x: e.clientX, y: e.clientY, yaw: game.yaw, moved: false, id: e.pointerId };
});
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < 8) return;
  if (!drag.moved && Math.abs(e.clientY - drag.y) > Math.abs(dx)) { drag = null; return; } // a scroll
  drag.moved = true;
  game.yaw = drag.yaw - dx * 0.0065 * (game.cam.flip ? -1 : 1);
  world?.place(game.cam, game.room, true);
  wake();
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  // A tap in a doorway walks you through it. A tap anywhere else on the stone steps you up to the wall
  // you're facing, or back again.
  if (!drag.moved && type === 'pointerup') {
    const r = canvas.getBoundingClientRect(), nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((e.clientY - r.top) / r.height) * 2;
    const door = world && doorwayHit(game.room, ray(game.cam, r.width / r.height, nx, ny));
    if (door && (door.kind !== 'form' || game.open.has(door))) go(door);
    else if (door) say('The bars won\'t move. The form beside the door has to be answered first.');
    else { game.leanGoal = game.leanGoal === NEAR ? BACK : NEAR; missed(e, r); }
  }
  drag = null;
  settle();
});
canvas.addEventListener('focusin', (e) => {
  const el = e.target.closest?.('[data-room]');
  if (!el || game.mode !== 'world') return;
  const part = game.parts.find((p) => p.el === el);
  game.focus = el;
  wake();
  // Focus that came with a press stays put: turning now would move the control out from under the finger.
  if (!part || performance.now() - pressAt < 700) return;
  const wall = part.slot.wall;
  if (part.room !== game.room) { go(null, part.room); if (game.walk) game.walk.face = wall; return; }
  game.yaw = nearest(game.cam.yaw, wall * Math.PI / 2);
  settle();
});
canvas.addEventListener('focusout', () => { game.focus = null; wake(); });
/**
 * A tap that hit only the stone. If it was close to an element, the hit box and the picture disagree: send a
 * report (three at most) so a phone can tell me what it saw.
 */
let misses = 0;
function missed(e, r) {
  if (misses >= 3 || !world) return;
  const near = game.parts.filter((p) => p.room === game.room).map((p) => {
    const b = p.el.getBoundingClientRect();
    const dx = Math.max(b.left - e.clientX, 0, e.clientX - b.right), dy = Math.max(b.top - e.clientY, 0, e.clientY - b.bottom);
    return { kind: p.slot.kind, d: Math.hypot(dx, dy), box: [b.left - r.left, b.top - r.top, b.width, b.height].map(Math.round) };
  }).sort((a, b) => a.d - b.d)[0];
  if (!near || near.d > 24) return;
  misses++;
  window.__gfx?.report?.('dom-level-tap', `a tap ${near.d.toFixed(0)} px from a ${near.kind} reached the canvas`, { at: [e.clientX - r.left, e.clientY - r.top].map(Math.round), box: near.box, pointer: e.pointerType, dpr: devicePixelRatio, room: game.room.id });
}
const nearest = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
// #endregion hand

// #region loop
let calm = 0, last = 0, visible = false, queued = false, settleTimer = 0, painted = 0, frames = 0, active = 0, reported = false;
function wake() {
  calm = 0;
  if (!world || !visible || queued || game.mode !== 'world') return;
  queued = true;
  requestAnimationFrame(() => { queued = false; canvas.requestPaint(); });
}
/** After movement stops: put hit boxes where the elements now are, and clear Chromium's remembered hit test. */
function settle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    if (!world || game.walk || drag || game.mode !== 'world') return;
    if (world.place(game.cam, game.room, false)) for (const { el } of game.parts) el.toggleAttribute('data-hit');
  }, 60);
  wake();
}
function onPaint(e) {
  if (!world || world.stage.lost || game.mode !== 'world' || !game.level) return;
  const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  // Upload only what the paint event names. The first time round that's every piece.
  // Plus anything with no texture yet (a new level, or after the context came back).
  const changed = new Set(e.changedElements ?? []);
  for (const { el } of game.parts) if (!world.stage.has(el)) changed.add(el);
  let resized = false;
  for (const el of changed) {
    if (!el.hasAttribute?.('data-room')) continue;
    world.upload(el);
    const s = world.sizes?.get(el);
    if (s && (s.w !== el.offsetWidth || s.h !== el.offsetHeight)) resized = true;
  }
  if (resized) { world.build(game.level, game.parts); for (const { el } of game.parts) world.upload(el); settle(); }
  calm += dt;
  step(dt);
  // Turning and stepping in ease towards where you asked to be.
  const k = reduced.matches ? 1 : Math.min(1, dt * 9);
  if (!game.walk) {
    game.cam.yaw += (game.yaw - game.cam.yaw) * k;
    game.lean += (game.leanGoal - game.lean) * Math.min(1, dt * 5 + (reduced.matches ? 1 : 0));
    game.cam.eye = standAt(game.room, game.cam.yaw, game.lean);
  }
  const moving = !!game.walk || Math.abs(game.yaw - game.cam.yaw) > 0.002 || Math.abs(game.leanGoal - game.lean) > 0.002;
  world.render(game.cam, reduced.matches ? 0 : now / 1000, { fade: game.fade, lifts: liftsByDoor(), focus: game.focus });
  if (moving) world.place(game.cam, game.room, true); else if (painted++ === 0) settle();
  if (moving && !game.walk && Math.abs(game.yaw - game.cam.yaw) < 0.01 && Math.abs(game.leanGoal - game.lean) < 0.01) settle();
  frames++; if (dt) active += dt;
  if (!reported && active > 2.5) {
    reported = true;
    window.__gfx?.report?.('dom-level-perf', `${(frames / active).toFixed(0)} paints a second`, { w: canvas.width, h: canvas.height, fps: frames / active });
  }
  // Torches flicker for a while after you last did something, then the picture holds.
  if (moving || (calm < REST && !reduced.matches)) wake(); else last = 0;
  if (!moving && game._wasMoving) settle();
  game._wasMoving = moving;
}
const liftsByDoor = () => game.lifts;
// #endregion loop

// #region text
/** The same elements, out of the canvas, one room at a time: a text adventure. */
function toText() {
  game.mode = 'text';
  canvas.hidden = true;
  textView.hidden = false;
  for (const { el } of game.parts) textView.moveBefore ? textView.moveBefore(el, null) : textView.append(el);
  showRoom();
}
function toWorld() {
  game.mode = 'world';
  for (const { el } of game.parts) { el.hidden = false; canvas.moveBefore ? canvas.moveBefore(el, null) : canvas.append(el); }
  textView.hidden = true;
  canvas.hidden = false;
  enter(game.room, Math.round(game.cam.yaw / (Math.PI / 2)) & 3);
  requestAnimationFrame(() => requestAnimationFrame(() => { world?.build(game.level, game.parts); last = 0; painted = 0; wake(); }));
}
function showRoom() {
  for (const { el, room } of game.parts) el.hidden = room !== game.room;
}
// #endregion text

// ------------------------------------------------------------------ controls
$('as-text').addEventListener('click', (e) => {
  const text = game.mode === 'world';
  if (text) toText(); else toWorld();
  e.currentTarget.setAttribute('aria-pressed', String(text));
  e.currentTarget.textContent = text ? 'Back to the 3D view' : 'Read it as text';
  say(describe(game.room));
});
for (const b of document.querySelectorAll('[data-level]')) b.addEventListener('click', async () => {
  const name = b.dataset.level;
  const html = name === 'keep' ? KEEP : await (await fetch(`${name}.html`)).text();
  source.value = html.trim();
  for (const o of document.querySelectorAll('[data-level]')) o.setAttribute('aria-pressed', String(o === b));
  await load(html);
});
$('build').addEventListener('click', async () => {
  for (const o of document.querySelectorAll('[data-level]')) o.setAttribute('aria-pressed', 'false');
  await load(source.value);
});

// #region start
const KEEP = canvas.innerHTML;
source.value = KEEP.trim().replace(/\n {4}/g, '\n');
if (supported && !isBench) {
  try {
    world = new World(canvas, {
      onLost: () => say('The WebGL context was lost. Waiting for the browser to give it back.'),
      onRestored: () => { for (const { el } of game.parts) world.stage.forget(el); world.build(game.level, game.parts); say(describe(game.room)); painted = 0; wake(); },
    });
    canvas.addEventListener('paint', onPaint);
  } catch (err) {
    world = null;
    plainNote = `WebGL 2 didn't start (${err.message}), so this is the level as text.`;
    window.__gfx?.report?.('dom-level-error', String(err.message), {});
  }
} else if (!supported) plainNote = 'This browser has no HTML-in-canvas API for WebGL, so this is the level as text.';
await load(KEEP);
if (!world && !isBench) { toText(); $('as-text').disabled = true; say(plainNote + ' ' + describe(game.room)); }
// Start drawing only when the canvas is near the screen.
new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; if (visible) wake(); }, { rootMargin: '80px' }).observe(canvas);
window.__level = game;
/** For scripts that look at each room: stand in a room by its id. */
game.goto = (id) => { const r = game.level.rooms.find((x) => x.id === id); if (r) { enter(r, r.entry); settle(); } };
// #endregion start

// ------------------------------------------------------------------ live checks
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const tests = [
  { name: 'Every section is a room and every room is a section', expect: 'pass', why: 'Read the level\'s HTML again on its own and compare its sections with the rooms that were built',
    run: async () => {
      const src = clean(game.html), ids = [...src.querySelectorAll('section')].map((s) => s.id), rooms = game.level.rooms.map((r) => r.id);
      const cells = new Set(game.level.rooms.map((r) => r.cell.join(',')));
      return need(ids.length === rooms.length && ids.every((id, i) => id === rooms[i]) && cells.size === rooms.length, `${ids.length} sections, ${rooms.length} rooms, ${cells.size} different places on the grid.`);
    } },
  { name: 'Each doorway faces the room it goes to', expect: 'pass', why: 'For every door that isn\'t a portal, the room behind it must be one grid step in the direction of its wall',
    run: async () => {
      const real = game.level.doors.filter((d) => d.mounted && !d.portal), bad = real.filter((d) => d.to.cell[0] - d.from.cell[0] !== DIRS[d.wall][0] || d.to.cell[1] - d.from.cell[1] !== DIRS[d.wall][1]);
      const portals = game.level.doors.filter((d) => d.portal).length;
      return need(!bad.length, `${real.length} doorways all face the right way, and ${portals} link${portals === 1 ? ' is a portal' : 's are portals'} because the room is somewhere else.`);
    } },
  { name: 'Every room can be reached from the first', expect: 'pass', why: 'Follow every door and portal from the gatehouse',
    run: async () => { const seen = reachable(game.level); return need(seen.size === game.level.rooms.length, `${seen.size} of ${game.level.rooms.length} rooms reached.`); } },
  { name: 'Tabbing through the page goes through the rooms in order', expect: 'pass', why: 'List the elements in the canvas that take focus, in document order, and see which room each is in',
    run: async () => {
      const order = [...canvas.querySelectorAll('a[href], input, button, select, [tabindex]')].filter((el) => el.tabIndex >= 0).map((el) => +el.closest('[data-room]').dataset.room);
      const back = order.findIndex((r, i) => i && r < order[i - 1]);
      return need(back < 0, `${order.length} stops: rooms ${[...new Set(order)].map((r) => r + 1).join(', ')}.`);
    } },
  { name: 'Renaming a heading tells the canvas to redraw its sign', expect: 'pass', why: 'A heading in a small 2D canvas of its own; change its text and see which element the next paint event names',
    run: async () => {
      const f = await drawn('<h2 drawable style="margin:0;width:300px;font:700 28px Georgia">The library</h2>', 300, 60);
      const named = await namedBy(f, () => { f.el.textContent = 'The reading room'; });
      return need(named?.includes(f.el), named ? `The paint event named the ${named.map((e) => e.tagName.toLowerCase()).join(', ')}.` : 'No paint event named it.');
    } },
  { name: 'A press lands on a note hung at an angle on a wall', expect: 'pass', why: 'A button in a small canvas, given the same perspective matrix the game uses for a note on the east wall seen from the middle of the room, then elementFromPoint() at its drawn middle and just off its corner',
    run: async () => {
      const f = await drawn('<button drawable style="margin:0;width:200px;height:120px;font:20px system-ui">Press</button>', 300, 220);
      const room = { cell: [0, 0] }, slot = { wall: 1, s: 0, y: 1.5, w: 2.2, h: 1.4, kind: 'note' };
      const fr = frameOf(room, slot, 200, 120), cam = { eye: [0, EYE, 0], yaw: 1.2, pitch: -0.03, fov: 1.2 };
      const m = hitMatrix(viewProj(cam, 300 / 220), fr, 200, 120, 300, 220, cam.eye);
      if (!m) throw new Error('The note is off screen from there.');
      const unit = geometryUnit(f.cv, f.el, 200);
      f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().scale(unit, unit).multiply(m) });
      f.el.toggleAttribute('data-hit');
      await tick();
      const box = f.cv.getBoundingClientRect(), mid = m.transformPoint(new DOMPoint(100, 60)), off = m.transformPoint(new DOMPoint(-30, -30));
      const at = (p) => document.elementFromPoint(box.left + p.x / p.w, box.top + p.y / p.w);
      const hit = at(mid), miss = at(off);
      return need(hit === f.el && miss !== f.el, `At the middle: ${hit?.tagName.toLowerCase() ?? 'nothing'}. Off the corner: ${miss === f.el ? 'still the button' : 'not the button'}.`);
    } },
  { name: 'The level builder drops scripts, handlers and links that leave the page', expect: 'pass', why: 'Clean a section that has a script, an onclick, an iframe and an outside link',
    run: async () => {
      const d = clean('<section id="a"><h2 onclick="alert(1)">Hi</h2><script>alert(2)</script><iframe src="/"></iframe><a href="https://example.com">out</a><a href="#a">in</a></section>');
      const bad = d.querySelector('script, iframe, [onclick]'), out = d.querySelector('a[href^="http"]'), kept = d.querySelector('a[href="#a"]');
      return need(!bad && !out && kept, `Left: ${d.innerHTML.length} characters, ${d.querySelectorAll('a[href]').length} link with an href.`);
    } },
  { name: 'The second level, written by Claude, builds into a level', expect: 'pass', why: 'Fetch train.html, clean it and plan it without hanging it in the canvas',
    run: async () => {
      const lv = plan(clean(await (await fetch('train.html')).text())), seen = reachable(lv);
      return need(lv.rooms.length >= 4 && seen.size === lv.rooms.length, `${lv.rooms.length} rooms, ${lv.doors.length} doors, ${seen.size} reachable.`);
    } },
  { name: 'The cipher wheel works on a form that is not in any canvas', expect: 'pass', why: 'A copy of the library puzzle in the test area, wired by the same code; move its range to 3',
    run: async () => {
      const f = Object.assign(document.createElement('form'), { className: 'puzzle-cipher', innerHTML: '<code>HPEHU</code><input type="range" min="0" max="25" value="0"><output></output>' });
      testStage().append(f); puzzles(f.parentNode);
      const r = f.querySelector('input'); r.value = '3'; r.dispatchEvent(new Event('input', { bubbles: true }));
      const out = f.querySelector('output').value;
      return need(out === 'EMBER', `At 3 the output reads ${out}.`);
    } },
  { name: 'The lamp puzzle stops its form being sent until every lamp is lit', expect: 'pass', why: 'A copy of the crypt puzzle in the test area: check its validity, solve it by pressing the lamps a search finds, and check again',
    run: async () => {
      const start = [1, 0, 1, 1, 0, 0, 0, 0, 0];
      const f = Object.assign(document.createElement('form'), { className: 'puzzle-lights', innerHTML: start.map((on) => `<input type="checkbox"${on ? ' checked' : ''}>`).join('') + '<output hidden>7</output>' });
      testStage().append(f); puzzles(f.parentNode);
      const before = f.checkValidity(), boxes = [...f.querySelectorAll('input')], presses = solveLights(boxes.map((b) => b.checked));
      for (const i of presses) boxes[i].click();
      const after = f.checkValidity();
      return need(!before && after && !f.querySelector('output').hidden, `Valid before: ${before}. ${presses.length} presses (lamps ${presses.map((i) => i + 1).join(', ')}). Valid after: ${after}.`);
    } },
  { name: 'A press lands on a link drawn back to front', expect: 'pass', why: 'A link in a small 2D canvas drawn under scale(-1, 1), as the mirror draws it; elementFromPoint() where it is drawn and where it would be unflipped',
    run: async () => {
      const f = await drawn('<a drawable href="#x" style="display:block;margin:0;width:120px;height:40px;background:#ccd;font:18px Georgia">Step through</a>', 300, 60,
        (fx) => { fx.ctx.save(); fx.ctx.translate(300, 0); fx.ctx.scale(-1, 1); fx.ctx.drawElementImage(fx.el, 0, 0, 120, 40); fx.ctx.restore(); });
      await tick();
      const b = f.cv.getBoundingClientRect(), at = (x) => document.elementFromPoint(b.left + x, b.top + 20);
      const drawnAt = at(240), plainAt = at(60);
      return need(drawnAt === f.el && plainAt !== f.el, `On the right, where it's drawn: ${drawnAt === f.el ? 'the link' : drawnAt?.tagName}. On the left: ${plainAt === f.el ? 'the link' : 'not the link'}.`);
    } },
  { name: 'A tap in a doorway finds the door', expect: 'pass', why: 'From where you stand in the gatehouse, a ray at the middle of its doorway and a ray at the wall beside it',
    run: async () => {
      const gate = game.level.start, door = gate.doors[0], cam = { eye: [0, EYE, 1.75 * (door.wall === 0 ? 1 : -1)], yaw: door.wall * Math.PI / 2, pitch: -0.02, fov: 1.3 };
      const mid = doorwayHit(gate, ray(cam, 0.76, 0, -0.1)), side = doorwayHit(gate, ray(cam, 0.76, 0.8, -0.1));
      return need(mid === door && !side, `Middle: ${mid ? 'the door to ' + mid.to.name : 'nothing'}. Beside it: ${side ? 'a door' : 'the wall'}.`);
    } },
  { name: 'The pictures and the video have loaded', expect: 'pass', why: 'Each img in the level has a natural size, and each video has a frame to show',
    run: async () => {
      const imgs = [...document.querySelectorAll('#world img, #text-view img')], vids = [...document.querySelectorAll('#world video, #text-view video')];
      const t0 = performance.now();
      while (performance.now() - t0 < 4000 && !(imgs.every((i) => i.naturalWidth) && vids.every((v) => v.readyState >= 2))) await new Promise((r) => setTimeout(r, 100));
      const ok = imgs.filter((i) => i.naturalWidth).length, ready = vids.filter((v) => v.readyState >= 2).length;
      return need(ok === imgs.length && ready === vids.length, `${ok} of ${imgs.length} pictures, ${ready} of ${vids.length} videos.`);
    } },
  { name: 'Focusing an element in another room takes you to that room', expect: 'pass', apart: true, why: 'In a hidden copy of the page, focus each element in the canvas in turn and see which room the game says you are in',
    run: async () => {
      const els = [...canvas.querySelectorAll('a[href], input, button')];
      let right = 0;
      for (const el of els) { el.focus(); await tick(); await new Promise((r) => setTimeout(r, 30)); if (game.room.i === +el.closest('[data-room]').dataset.room) right++; }
      return need(right === els.length, `${right} of ${els.length} focused elements had you standing in their room.`);
    } },
];
runTests($('tests'), tests);
