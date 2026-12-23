// A role-playing game's pause menu, drawn by a 2D canvas over a camp scene. Panels are drawable children
// pushed on a stack; only the top one is live. A gamepad and the arrow keys move real focus with the same
// function, and the canvas draws a hand at the focused control from its client rect.
import { banner, runTests, isBench } from '/shared/support.js';
import { mount, put, park } from '/lib/stage-2d.js';
import { need, drawn, namedBy, frame } from '/lib/check-kit.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('camp'), readout = $('readout'), prompts = $('prompts'), reopen = $('reopen');
const panels = [...canvas.querySelectorAll('.panel')];
const say = (t) => { readout.textContent = t; };

// ---------------------------------------------------------------- the camp, drawn once
const scene = document.createElement('canvas');
scene.width = 96; scene.height = 144;
function paintCamp(t = 0) {
  const g = scene.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 144);
  sky.addColorStop(0, '#0b0d26'); sky.addColorStop(0.55, '#26214a'); sky.addColorStop(1, '#1a1428');
  g.fillStyle = sky; g.fillRect(0, 0, 96, 144);
  g.fillStyle = '#e9e4ff';
  for (let i = 0; i < 40; i++) { const x = (i * 37) % 96, y = (i * 53) % 70; if ((i * 7 + Math.floor(t * 2)) % 11) g.fillRect(x, y, 1, 1); }
  g.fillStyle = '#f2ecd0'; g.beginPath(); g.arc(74, 20, 6, 0, 7); g.fill();
  g.fillStyle = '#26214a'; g.beginPath(); g.arc(71, 18, 6, 0, 7); g.fill();
  for (const [x, h, c] of [[-4, 52, '#141a2e'], [14, 60, '#18203a'], [30, 48, '#141a2e'], [52, 64, '#18203a'], [70, 50, '#141a2e'], [86, 58, '#18203a']]) {
    g.fillStyle = c; for (let y = 0; y < h; y += 4) { const w = 4 + y / 3; g.fillRect(x + 8 - w / 2, 120 - h + y, w, 4); }
  }
  g.fillStyle = '#1d2a22'; g.fillRect(0, 112, 96, 32);
  g.fillStyle = '#26382c'; for (let x = 0; x < 96; x += 3) g.fillRect(x, 111 + ((x * 7) % 3), 2, 2);
  // fire
  const f = 0.5 + 0.5 * Math.sin(t * 9);
  for (const [q, a] of [[34, 0.07], [26, 0.08], [18, 0.1], [11, 0.14]]) { g.fillStyle = `rgba(255,160,60,${a})`; g.beginPath(); g.ellipse(48, 124, q + f * 1.5, q * 0.7 + f, 0, 0, 7); g.fill(); }
  g.fillStyle = '#5a3a22'; g.fillRect(41, 127, 14, 2); g.fillRect(44, 125, 8, 2);
  g.fillStyle = '#ff7a2a'; g.fillRect(45, 117 - f, 6, 8 + f); g.fillStyle = '#ffd25a'; g.fillRect(47, 120 - f, 2, 5 + f);
  // the party round it
  const body = (x, y, hair, coat) => { g.fillStyle = coat; g.fillRect(x, y + 4, 6, 7); g.fillStyle = '#f0c9a0'; g.fillRect(x + 1, y, 4, 4); g.fillStyle = hair; g.fillRect(x + 1, y - 1, 4, 2); };
  body(30, 115, '#6b3e2a', '#34509b'); body(60, 114, '#d9a441', '#8b2f3c'); body(46, 130, '#1c1c1c', '#2f7a5a');
  g.fillStyle = '#d9cfb0'; g.fillRect(74, 120, 10, 6); g.fillStyle = '#9a8c6a'; g.fillRect(76, 117, 6, 3);   // tent
}
paintCamp();

// ---------------------------------------------------------------- items
const ITEMS = [
  ['potion', 'Red tonic', 4, 'Brings back 30 HP. Tastes of rust and honey.', 30, 'HP'],
  ['ether', 'Blue tonic', 2, 'Brings back 15 MP.', 15, 'MP'],
  ['herb', 'Marsh herb', 7, 'Cures a fever. Brings back 8 HP.', 8, 'HP'],
  ['bread', 'Hard bread', 3, 'Brings back 12 HP. It was soft on Tuesday.', 12, 'HP'],
  ['key', 'Ferry key', 1, "Wren's spare. It opens the boathouse, probably.", 0],
  ['map', 'River map', 1, 'Shows the fords. The far bank is mostly blank.', 0],
  ['feather', 'Heron quill', 1, 'Good for writing. Possibly for other things.', 0],
  ['stone', 'Glow stone', 2, 'Warm to touch. It hums at night.', 0],
];
const grid = $('item-grid');
grid.innerHTML = ITEMS.map(([icon, name, n], i) => `<button type="button" data-item="${i}" aria-label="${name}, ${n}"><svg aria-hidden="true"><use href="#i-${icon}"/></svg><small>×${n}</small></button>`).join('')
  + Array.from({ length: 8 }, () => '<button type="button" disabled aria-label="Empty"></button>').join('');
let picked = -1;
grid.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-item]');
  if (!b) return;
  const i = +b.dataset.item, it = ITEMS[i];
  const [, name, , about, gain, kind] = it, say = (t) => { $('item-about').textContent = t; };
  if (picked !== i || !gain) { picked = i; say(`${name}. ${about}${!gain ? '' : it[2] ? ' Press again to use it.' : ' None left.'}`); return; }
  if (!it[2]) { say(`${name}. None left.`); return; }
  // A second press uses it on whoever is lowest. Each member's first meter is HP and the second is MP.
  const low = [...document.querySelectorAll('#p-party .member')].map((m) => ({ m, bar: m.querySelectorAll('meter')[kind === 'HP' ? 0 : 1] })).sort((x, y) => x.bar.value / x.bar.max - y.bar.value / y.bar.max)[0];
  if (low.bar.value >= low.bar.max) { say(`Everyone has full ${kind}, so nobody needs one.`); return; }
  low.bar.value = Math.min(low.bar.max, low.bar.value + gain); it[2]--;
  b.querySelector('small').textContent = `×${it[2]}`; b.setAttribute('aria-label', `${name}, ${it[2]}`);
  say(`Used ${name}. ${low.m.querySelector('b').textContent} now has ${low.bar.value} ${kind}.${it[2] ? '' : ' That was the last one.'}`);
});

// ---------------------------------------------------------------- equipment
const PARTY = ['Ottoline', 'Bram', 'Sefa'], BASE = [[10, 18, 21], [16, 24, 12], [8, 12, 26]];
const WEAPONS = [['Ash staff', 2, 0, 0], ['Copper sword', 9, 2, -3], ['Reed bow', 6, -2, 5]];
const gear = [0, 0, 0];
let who = 0;
function showStats(preview) {
  const w = WEAPONS[preview], now = WEAPONS[gear[who]];
  ['atk', 'def', 'spd'].forEach((id, k) => {
    const v = BASE[who][k] + w[k + 1], d = v - (BASE[who][k] + now[k + 1]);
    $(id).value = v;
    $(`d-${id}`).value = d ? (d > 0 ? `+${d}` : `${d}`) : '';
    $(`d-${id}`).style.color = d < 0 ? '#ff8f8f' : '#9be29b';
  });
}
$('weapons').addEventListener('change', (e) => { gear[who] = +e.target.value; showStats(gear[who]); say(`${PARTY[who]} now holds the ${WEAPONS[gear[who]][0].toLowerCase()}.`); });
$('weapons').addEventListener('focusin', (e) => { if (e.target.name === 'weapon') showStats(+e.target.value); });
$('weapons').addEventListener('focusout', () => showStats(gear[who]));

// ---------------------------------------------------------------- talk
const REPLIES = [
  '"A man in a grey coat. Paid for a crossing he didn\'t take. Said he\'d wait for you on the far side."',
  '"Double of nothing is still nothing. The river doesn\'t care what you pay. Morning."',
  'Wren looks at the river too. After a while she says, "It goes down by dawn. It always does."',
];
let typing = 0;
$('say').addEventListener('click', () => {
  const v = +canvas.querySelector('input[name="say"]:checked').value, text = REPLIES[v], line = $('talk-line');
  clearInterval(typing);
  let n = 0;
  line.textContent = '';
  typing = setInterval(() => { line.textContent = text.slice(0, ++n); if (n >= text.length) clearInterval(typing); }, 22);
});

// #region save
// Pressing a slot copies the scene into a small plain canvas and reads it once. The picture goes in the slot.
const store = isBench ? new Map() : null;
function loadSlots() {
  for (const b of canvas.querySelectorAll('.save-slot')) {
    let s = null;
    try { s = JSON.parse((store ? store.get(b.dataset.slot) : localStorage.getItem(`rpg-menu-slot-${b.dataset.slot}`)) || 'null'); } catch {}
    if (s) fillSlot(b, s);
  }
}
function fillSlot(b, s) {
  let img = b.querySelector('img');
  if (!img) { img = document.createElement('img'); img.alt = ''; b.querySelector('.empty')?.replaceWith(img); }
  img.src = s.pic;
  b.querySelector('span').textContent = `${s.where}, ${s.time}`;
}
canvas.querySelector('#p-save').addEventListener('click', (e) => {
  const b = e.target.closest('.save-slot');
  if (!b) return;
  const small = document.createElement('canvas');
  small.width = 72; small.height = 48;
  const g = small.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(scene, 0, 72, 96, 64, 0, 0, 72, 48);
  const s = { pic: small.toDataURL('image/png'), where: 'River camp', time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) };
  try { store ? store.set(b.dataset.slot, JSON.stringify(s)) : localStorage.setItem(`rpg-menu-slot-${b.dataset.slot}`, JSON.stringify(s)); } catch {}
  fillSlot(b, s);
  say(`Saved to ${b.querySelector('b').textContent}.`);
});
loadSlots();
// #endregion save

// #region stack
/** Turn a panel off or on. In Chromium 159 inert doesn't take an element inside a canvas out of the accessibility
 *  tree, so it's hidden there with aria-hidden. See /fog-table/. */
const away = (el, off) => { el.inert = off; el.ariaHidden = off ? 'true' : null; };
// The stack of open panels. Only the top one is live; the others are inert, so focus can't reach them.
const stack = [];
let open = true;
const anim = new Map();                                       // panel -> 0..1, how far in it has slid
function push(id, opener) {
  const p = $(id);
  if (stack.includes(p)) return;
  stack.push(p);
  p.dataset.opener = opener?.id || '';
  opener && (p._opener = opener);
  anim.set(p, anim.get(p) ?? 0);
  sync();
  focusFirst(p);
}
function pop() {
  if (stack.length <= 1) { setOpen(false); return; }
  const p = stack.pop();
  sync();
  const back = p._opener && stack.at(-1).contains(p._opener) ? p._opener : null;
  back ? back.focus({ preventScroll: true }) : focusFirst(stack.at(-1));
}
function setOpen(v) {
  open = v;
  const had = canvas.contains(document.activeElement);
  stack.length = 0;
  if (v) stack.push($('p-root'));
  sync();                                                     // an inert element can't take focus, so this comes first
  if (v) focusFirst($('p-root')); else if (had) reopen.focus({ preventScroll: true });
  say(v ? 'Paused.' : 'The game is running. Press Menu, Escape or Start to pause.');
}
function sync() {
  for (const p of panels) away(p, p !== stack.at(-1));
  away(reopen, open);
  stage.request();
}
function focusFirst(p) {
  const f = p.querySelector('input:checked, button:not([disabled], .back), input:not([type=radio])');
  f?.focus({ preventScroll: true });
}
canvas.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]'), c = e.target.closest('[data-close]');
  if (o) {
    if (o.dataset.who) { who = +o.dataset.who; $('equip-title').textContent = `${PARTY[who]}'s equipment`; canvas.querySelector(`input[name="weapon"][value="${gear[who]}"]`).checked = true; showStats(gear[who]); }
    push(o.dataset.open, o);
  }
  if (c) setOpen(false);
  // Panels underneath are inert, so a tap on one lands on the canvas itself. That goes back too.
  if (e.target.closest('[data-back]') || (e.target === canvas && stack.length > 1)) pop();
});
reopen.addEventListener('click', () => setOpen(true));
// #endregion stack

// #region focus
// One function for the d-pad and the arrow keys: from the focused control, the nearest control in the
// top panel whose middle lies in that direction. Rects come from getBoundingClientRect(), which for a
// drawn element is where the canvas drew it.
function focusables(root) {
  return [...root.querySelectorAll('button:not([disabled]), input, select, textarea, [tabindex]')].filter((el) => !el.closest('[inert]') && el.offsetWidth);
}
const RING = { preventScroll: true, focusVisible: true };       // show the ring even if the last thing used was a finger
function move(dir) {
  const root = open ? stack.at(-1) : null;
  if (!root) { if (dir) reopen.focus(RING); return null; }
  const items = focusables(root), from = items.includes(document.activeElement) ? document.activeElement : null;
  if (!from) { items[0]?.focus(RING); return items[0]; }
  const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  let best = null, score = Infinity;
  for (const el of items) {
    if (el === from) continue;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2 - ax, y = r.top + r.height / 2 - ay;
    const along = x * dx + y * dy, across = Math.abs(x * dy - y * dx);
    if (along < 4) continue;
    const s = along + across * 2.5;
    if (s < score) { score = s; best = el; }
  }
  // Nothing that way: wrap round to the far end in that direction.
  if (!best) best = dy ? (dy > 0 ? items[0] : items.at(-1)) : null;
  best?.focus(RING);
  return best;
}
function activate() {
  const a = document.activeElement;
  if (!a || !canvas.contains(a)) return;
  a.click();                                                  // a radio is selected, a button pressed
}
addEventListener('keydown', (e) => {
  if (!onScreen) return;
  const inCanvas = canvas.contains(e.target), free = e.target === document.body || inCanvas;
  if (!free) return;
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  if (dir && inCanvas) { e.preventDefault(); move(dir); lastInput('keys'); }
  else if ((e.key === 'Escape' || e.key === 'Backspace') && (inCanvas || open)) { e.preventDefault(); open ? pop() : setOpen(true); lastInput('keys'); }
  else if (inCanvas && (e.key === 'Enter' || e.key === ' ')) lastInput('keys');
});
canvas.addEventListener('pointerdown', (e) => lastInput(e.pointerType === 'mouse' ? 'mouse' : 'touch'));
// #endregion focus

// #region gamepad
// The Gamepad API has no events for buttons, so it is polled once a frame while one is connected.
// Standard mapping: 0 A, 1 B, 4 LB, 5 RB, 9 Start, 12 to 15 the d-pad.
let pad = null, repeatAt = 0;
addEventListener('gamepadconnected', (e) => { pad = { prev: [], held: null }; say(`Gamepad connected: ${e.gamepad.id}.`); lastInput('pad'); stage.request(); });
addEventListener('gamepaddisconnected', () => { pad = null; lastInput('keys'); });
function pollPad(now) {
  if (!pad) return false;
  const gp = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (!gp) return true;
  const on = (i) => !!gp.buttons[i]?.pressed, down = (i) => on(i) && !pad.prev[i];
  const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
  const dir = on(12) || ay < -0.6 ? 'up' : on(13) || ay > 0.6 ? 'down' : on(14) || ax < -0.6 ? 'left' : on(15) || ax > 0.6 ? 'right' : null;
  if (dir && (dir !== pad.held || now > repeatAt)) { move(dir); repeatAt = now + (dir === pad.held ? 110 : 380); lastInput('pad'); }
  pad.held = dir;
  if (down(0)) { activate(); lastInput('pad'); }
  if (down(1)) { open ? pop() : null; lastInput('pad'); }
  if (down(9)) { setOpen(!open); lastInput('pad'); }
  if ((down(4) || down(5)) && open) {                          // shoulder buttons switch between top-level panels
    const tops = ['p-party', 'p-items', 'p-talk', 'p-save'], cur = tops.indexOf(stack[1]?.id);
    const next = tops[(cur + (down(5) ? 1 : -1) + tops.length) % tops.length];
    stack.length = 1; push(next, $('p-root').querySelector(`[data-open="${next}"]`));
  }
  pad.prev = gp.buttons.map((b) => b.pressed);
  return true;
}
// #endregion gamepad

// ---------------------------------------------------------------- prompts for whatever was used last
let input = '';
function lastInput(kind) {
  if (kind === input) return;
  input = kind;
  const k = (t) => `<kbd>${t}</kbd>`;
  prompts.innerHTML = kind === 'pad' ? `<span>${k('A')} Choose</span><span>${k('B')} Back</span><span>${k('LB')}${k('RB')} Switch</span><span>${k('Start')} Resume</span>`
    : kind === 'keys' ? `<span>${k('↑↓←→')} Move</span><span>${k('Enter')} Choose</span><span>${k('Esc')} Back</span>`
    : `<span>Tap to choose</span><span>Tap outside a panel to go back</span>`;
}
lastInput(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');

// #region draw
let onScreen = false, last = 0, t = 0;
const hand = { x: 0, y: 0, shown: 0, el: null };
const PLACES = (W, depth) => ({ x: 10 + depth * Math.min(24, (W - 300) / 3 + 6), y: 14 + depth * 30 });
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  t += dt;
  const live = pollPad(now);
  if (!open) paintCamp(t);                                    // the fire burns only while unpaused
  ctx.imageSmoothingEnabled = false;
  const s = Math.max(W / 96, H / 144);
  ctx.drawImage(scene, (W - 96 * s) / 2, H - 144 * s, 96 * s, 144 * s);
  ctx.imageSmoothingEnabled = true;
  let moving = false;
  if (open) { ctx.fillStyle = 'rgba(5, 6, 18, 0.45)'; ctx.fillRect(0, 0, W, H); }
  // The stack, bottom first. Each panel slides in from the right; the ones underneath are darkened.
  const drawnNow = new Set();
  stack.forEach((p, depth) => {
    const k = anim.get(p) ?? 1, goal = 1;
    const nk = k + (goal - k) * (1 - Math.exp(-dt * 16));
    anim.set(p, Math.abs(goal - nk) < 0.002 ? 1 : nk);
    if (anim.get(p) < 1) moving = true;
    const e = 1 - (1 - anim.get(p)) ** 3, at = PLACES(W, depth), x = at.x + (1 - e) * 60;
    ctx.save();
    ctx.globalAlpha = e;
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    put(ctx, p, x, at.y, p.offsetWidth, p.offsetHeight);
    ctx.restore();
    drawnNow.add(p);
    if (depth < stack.length - 1) { ctx.fillStyle = `rgba(5,6,18,${0.35 + 0.1 * (stack.length - 2 - depth)})`; ctx.fillRect(x, at.y, p.offsetWidth, p.offsetHeight); }
  });
  for (const p of panels) if (!drawnNow.has(p)) { park(canvas, p); anim.set(p, 0); }
  if (!open) put(ctx, reopen, W - reopen.offsetWidth - 12, 12, reopen.offsetWidth, reopen.offsetHeight); else park(canvas, reopen);
  put(ctx, prompts, 0, H - prompts.offsetHeight, W, prompts.offsetHeight);
  moving = drawHand(ctx, dt) || moving;
  return moving || live || !open;
});
/** A pointing hand next to whatever has focus, eased from where it was. */
function drawHand(ctx, dt) {
  const a = document.activeElement, cr = canvas.getBoundingClientRect();
  const ok = a && canvas.contains(a) && a !== canvas && !a.closest('[inert]');
  const target = ok ? (a.type === 'radio' ? a.closest('label') : a) : null;
  hand.shown += ((target ? 1 : 0) - hand.shown) * (1 - Math.exp(-dt * 14));
  if (target) {
    const r = target.getBoundingClientRect(), tx = r.left - cr.left - 6, ty = r.top - cr.top + r.height / 2;
    if (hand.el !== target && !hand.el) { hand.x = tx - 30; hand.y = ty; }
    hand.el = target;
    hand.x += (tx - hand.x) * (1 - Math.exp(-dt * 20)); hand.y += (ty - hand.y) * (1 - Math.exp(-dt * 20));
  } else hand.el = null;
  if (hand.shown < 0.02) return false;
  const bob = Math.sin(t * 7) * 2;
  ctx.save();
  ctx.globalAlpha = hand.shown;
  ctx.translate(Math.max(14, hand.x + bob), hand.y);
  ctx.fillStyle = '#fdf6e3'; ctx.strokeStyle = '#2a2140'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  ctx.beginPath();                                            // a gloved hand, pointing right
  ctx.moveTo(-18, -6); ctx.lineTo(-4, -6); ctx.lineTo(-4, -4); ctx.lineTo(6, -4); ctx.quadraticCurveTo(10, -4, 10, -1); ctx.quadraticCurveTo(10, 2, 6, 2);
  ctx.lineTo(-2, 2); ctx.lineTo(-2, 6); ctx.quadraticCurveTo(-2, 9, -6, 9); ctx.lineTo(-18, 9); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-8, 2); ctx.lineTo(-2, 2); ctx.moveTo(-9, 5.5); ctx.lineTo(-3, 5.5); ctx.stroke();
  ctx.restore();
  return Math.abs((hand.el ? 1 : 0) - hand.shown) > 0.01 || !!hand.el;
}
// #endregion draw

canvas.addEventListener('focusin', () => stage.request());
canvas.addEventListener('focusout', () => stage.request());
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
// Start paused, with nothing focused: focus moves only when someone uses the menu.
stack.push($('p-root')); anim.set($('p-root'), 1); sync();
setInterval(() => { const m = 12 * 60 + 8 + Math.floor(performance.now() / 60000); $('playtime').textContent = `Played ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }, 30000);
window.__rpg = { move, activate, push, pop, setOpen, get stack() { return stack.map((p) => p.id); }, lastInput };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A focus ring drawn outside the border box is not in the picture', expect: 'pass', why: 'Draw a button with a 4 px outline 4 px outside it, and with one inside it, and look at the pixels just outside the button.',
    run: async () => {
      const html = (off) => `<div drawable style="width:160px;height:80px;background:#fff;padding:20px;box-sizing:border-box"><button style="all:unset;display:block;width:120px;height:40px;background:#ddd;outline:4px solid #f00;outline-offset:${off}px"></button></div>`;
      const read = async (off) => { const f = await drawn(html(off), 180, 90); const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); const k = f.cv.width / 180; const d = g.getImageData(Math.round(17 * k), Math.round(40 * k), 1, 1).data; const i = g.getImageData(Math.round(22 * k), Math.round(40 * k), 1, 1).data; return { out: d[0] > 200 && d[1] < 80, inn: i[0] > 200 && i[1] < 80 }; };
      const outside = await read(4), inside = await read(-4);
      return need(!outside.out && inside.inn, `Outline 4 px outside: ${outside.out ? 'red in the picture' : 'not in the picture'}. Outline 4 px inside: ${inside.inn ? 'red in the picture' : 'missing'}.`);
    } },
  { name: "A drawn control's client rect follows the slide", expect: 'pass', why: 'The hand is placed from getBoundingClientRect(). Draw a panel 60 px right of its layout box and compare.',
    run: async () => {
      const f = await drawn('<div drawable style="width:120px;height:60px;background:#fff"><button style="all:revert;margin:10px">A</button></div>', 260, 80, (g) => g.ctx.drawElementImage(g.el, 60, 0, 120, 60));
      const b = f.el.querySelector('button'), x = b.getBoundingClientRect().left - f.cv.getBoundingClientRect().left;
      return need(Math.abs(x - (60 + b.offsetLeft)) < 2, `The button's rect starts ${x.toFixed(0)} px into the canvas; its layout offset is ${b.offsetLeft} and the panel was drawn 60 px across.`);
    } },
  { name: 'An image loading into a drawn slot raises a paint event naming the panel', expect: 'pass', why: 'The save picture. Set an img src inside a drawn element and wait for the paint event.',
    run: async () => {
      const f = await drawn('<div drawable style="width:120px;height:60px;background:#fff"><img width="72" height="48" alt=""></div>', 140, 70);
      const c = document.createElement('canvas'); c.width = 72; c.height = 48; c.getContext('2d').fillRect(0, 0, 72, 48);
      const named = await namedBy(f, () => { f.el.querySelector('img').src = c.toDataURL(); }, 1500);
      return need(!!named?.includes(f.el), `Named: ${named ? named.map((e) => e.localName).join(', ') : 'nothing'}.`);
    } },
  { name: 'The d-pad function moves real focus inside the drawn menu', apart: true, expect: 'pass', why: "Call the same move('down') the gamepad uses, twice, in a hidden copy of this page.",
    run: async () => {
      setOpen(true); await frame(); await frame();
      const first = document.activeElement?.textContent.trim().split(/\s/)[0];
      move('down'); await frame();
      const second = document.activeElement?.textContent.trim().split(/\s/)[0];
      return need(first === 'Party' && second === 'Items' && canvas.contains(document.activeElement), `Focus went from ${first} to ${second}.`);
    } },
  { name: 'Focus from script after no keyboard use matches :focus-visible', apart: true, expect: 'pass', why: 'A gamepad press is not a key press. Is the ring shown when the page moves focus for it?',
    run: async () => {
      setOpen(true); await frame();
      move('down'); await frame();
      const a = document.activeElement, v = a.matches(':focus-visible');
      let opt = 'not tried';
      try { a.blur(); a.focus({ preventScroll: true, focusVisible: true }); opt = a.matches(':focus-visible') ? 'matches' : 'does not match'; } catch (e) { opt = e.message; }
      return need(v, `After move(): ${v ? 'matches' : 'does not match'}. With focus({ focusVisible: true }): ${opt}.`);
    } },
  { name: 'A panel under the top one is out of reach of Tab', apart: true, expect: 'pass', why: 'Open Party, then Equipment, and see whether any control in Party can still be focused.',
    run: async () => {
      setOpen(true); push('p-party', document.querySelector('[data-open="p-party"]')); push('p-equip', document.querySelector('[data-open="p-equip"]')); await frame();
      const b = document.querySelector('#p-party button'); b.focus({ preventScroll: true });
      const reached = document.activeElement === b;
      return need(!reached && document.querySelector('#p-party').inert, `Party is ${document.querySelector('#p-party').inert ? 'inert' : 'not inert'}; focusing its first button ${reached ? 'worked' : 'did nothing'}.`);
    } },
];
runTests($('tests'), stage.plain ? [] : tests);
