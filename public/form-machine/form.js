// The form is the machine. machine.js says what the balls hit, and this file works the real control that was
// hit, listens for the person changing the same controls, and draws every control where the machine has it.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park } from '/lib/stage-2d.js';
import { need, drawn, frame } from '/lib/check-kit.js';
import { Machine, W, H, R, LINES, DIPS, PEGS, DAY, DOM, THUMB } from './machine.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('machine'), form = $('form'), who = $('who'), tick = $('by-window').querySelector('input'), range = $('appetite').querySelector('input');
const drinks = [...document.querySelectorAll('.drink')], days = [...document.querySelectorAll('.day')], ticket = $('ticket'), said = $('said');
const NAMES = ['Marmalade Jones', 'Otto Pickering', 'Dot Lumley', 'Fergus Bright', 'Nell Applegarth'];
const say = (t) => { said.textContent = t; };
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
let stage, name = NAMES[0], ends = [], typed = 0, yours = false, machineAt = false, started = false, booked = false, shown = 0, stuck = false;

// #region work
/** Run fn with a note that the machine is doing it, so that the listeners below can tell it from a person. */
const byMachine = (fn) => { machineAt = true; try { fn(); } finally { machineAt = false; } };
const works = {
  // The ball is over the text box. Type every letter that it has rolled past.
  name(x) {
    if (yours) return;
    let n = typed; while (n < name.length && x > ends[n]) n++;
    if (n === typed) return;
    typed = n;
    byMachine(() => { who.value = name.slice(0, n); who.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: name[n - 1] })); });
    if (n === name.length) byMachine(() => who.dispatchEvent(new Event('change', { bubbles: true })));
  },
  window() { if (chosen.window) { say('You set that box yourself, so the machine leaves it.'); return; } byMachine(() => tick.click()); say(tick.checked ? 'That ticked the box.' : 'That unticked the box.'); buzz(12); },
  hungry(v) {
    if (Math.abs(range.valueAsNumber - v * 100) < 0.25 && v < 0.999) return;
    if (range.valueAsNumber === 100 && v > 0.999) return;
    byMachine(() => { range.value = v > 0.999 ? 100 : v * 100; range.dispatchEvent(new Event('input', { bubbles: true })); });
  },
  drink(i) { if (chosen.drink) return; byMachine(() => drinks[i].querySelector('input').click()); say(`${drinks[i].querySelector('input').value}, then.`); buzz(10); },
  day(k) { if (chosen.day) { say('You picked a day already, so it keeps yours.'); return; } byMachine(() => days[k].querySelector('input').click()); say(`${days[k].querySelector('input').value} it is.`); buzz(15); },
  send() { buzz([20, 30, 40]); byMachine(() => $('book').click()); },
};
const done = {}, chosen = {};   // what the machine has hit, and what a person has set
const machine = new Machine((part, v) => { done[part] = true; works[part](v); });
// #endregion work

// #region you
who.addEventListener('input', () => { if (!machineAt) { yours = true; say("That's your name in there now. The machine won't type over it."); } });
range.addEventListener('input', () => {
  $('how').textContent = `${Math.round(range.value)}%`;
  if (machineAt) return;
  machine.thumb.x = THUMB.from + range.value / 100 * (THUMB.to - THUMB.from); machine.thumb.v = 0; wake();
});
// While your finger is on the thumb, it doesn't give when a ball hits it.
range.addEventListener('pointerdown', () => { machine.thumb.held = true; wake(); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { machine.thumb.held = false; });
drinks.forEach((el, i) => el.addEventListener('change', () => {
  if (machineAt) return;
  chosen.drink = true; machine.doms.forEach((d, k) => { d.pinned = k === i; if (k === i) d.down = false; });
  say(`${drinks[i].querySelector('input').value}. That domino is standing up for you, and it won't fall.`); wake();
}));
tick.addEventListener('change', () => { if (!machineAt) chosen.window = true; });
days.forEach((el) => el.addEventListener('change', () => { if (!machineAt) { chosen.day = done.day = true; say('Your day. The machine will leave it alone.'); } }));

// Pick up a ball: a press on the canvas or on a control within a finger's width of one.
let grab = null;
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left - ox) / k, (e.clientY - r.top - oy) / k]; };
const nearest = (x, y) => (booked ? null : machine.balls.map((b) => [Math.hypot(b.x - x, b.y - y), b]).filter(([d]) => d < 20).sort((a, b) => a[0] - b[0])[0]?.[1]);
canvas.addEventListener('touchstart', (e) => { if (nearest(...spot(e.changedTouches[0]))) e.preventDefault(); }, { passive: false, capture: true });
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = spot(e), b = nearest(x, y); if (!b) return;
  e.preventDefault(); e.stopPropagation(); canvas.setPointerCapture(e.pointerId); started = true; $('go').textContent = 'Nudge';
  if (b === machine.balls[0] && machine.stopper) machine.stopper = false;
  grab = { id: e.pointerId, b, x, y, t: e.timeStamp }; b.held = true; b.vx = b.vy = 0; b.on = {}; wake();
}, true);
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== grab?.id) return;
  const [x, y] = spot(e), dt = Math.max(0.004, (e.timeStamp - grab.t) / 1000), b = grab.b, lim = (v) => Math.max(-700, Math.min(700, v));
  b.vx = lim((x - grab.x) / dt); b.vy = lim((y - grab.y) / dt); b.x = Math.max(R + 4, Math.min(W - R - 4, x)); b.y = Math.max(R, Math.min(580, y)); Object.assign(grab, { x, y, t: e.timeStamp });
});
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => { if (e.pointerId === grab?.id) { if (e.timeStamp - grab.t > 80) grab.b.vx = grab.b.vy = 0; grab.b.held = false; grab = null; wake(); } });
// #endregion you

// #region send
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = new FormData(form, e.submitter), rows = [...data].map(([n, v]) => [n, n === 'hungry' ? `${Math.round(v)}%` : v]);
  if (!data.has('window')) rows.splice(1, 0, ['window', 'no']);
  $('booked').replaceChildren(...rows.flatMap(([n, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = n; b.textContent = v; return [a, b]; }));
  booked = true; ticket.inert = false; ticket.ariaHidden = null; $('go').textContent = 'Go again'; say('Booked. The ticket is what the form sent.'); wake();
});
// The browser won't send a form with a gap in it, whoever presses the button.
form.addEventListener('invalid', (e) => {
  e.preventDefault();
  const n = e.target.name; if (form.querySelector(':invalid[name]') !== e.target) return;
  say(n === 'name' ? "It won't send without a name. Type one, then press Book." : `It won't send without a ${n}. Press Nudge, or choose one.`);
}, true);
// #endregion send

function reset() {
  form.reset(); machine.reset(); for (const n of Object.keys(done)) delete done[n]; for (const n of Object.keys(chosen)) delete chosen[n];
  name = NAMES[Math.floor(Math.random() * NAMES.length)]; typed = 0; yours = started = booked = stuck = false; shown = 0; grab = null; ticket.inert = true; ticket.ariaHidden = 'true';
  $('how').textContent = '0%'; $('go').textContent = 'Let go'; say("The ball's on the top left."); measure(); wake();
}
/** Where each letter ends along the text box, so that the ball can type it as it goes past. */
function measure() { const g = document.createElement('canvas').getContext('2d'), s = getComputedStyle(who); g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; ends = [...name].map((_, i) => LINES.name[0] + 14 + g.measureText(name.slice(0, i + 1)).width); }
$('again').addEventListener('click', reset);
$('another').addEventListener('click', () => { const had = ticket.contains(document.activeElement); reset(); if (had) $('go').focus({ preventScroll: true }); });
$('go').addEventListener('click', () => {
  if (booked) reset();
  if (!started) { started = true; machine.go(); $('go').textContent = 'Nudge'; say('Off it goes.'); wake(); return; }
  if (machine.stopper) machine.go();
  // Drop another ball in at the first part that hasn't been worked.
  else if (!who.value) machine.drop(22, 40, 40); else if (!done.window && !tick.checked) machine.drop(340, 125, -20);
  else if (range.value < 99.5) machine.drop(20, 215, 60); else if (!form.elements.drink.value) machine.drop(352, 270, -40);
  else if (!done.day) machine.drop(20, 385, 40); else machine.drop(60 + Math.random() * 260, 560);
  stuck = false; say('Another ball.'); wake();
});

let k = 1, ox = 0, oy = 0, last = 0, frames = 0, spent = 0, active = 0, sent = false, wood = null;
function wake() { machine.quiet = 0; stage?.request(); }

// #region draw
/** Draw an element with its top left corner at x, y, turned by a. drawElementImage() moves the tap area too. */
function part(ctx, el, x, y, a = 0, dx = 0, dy = 0) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); put(ctx, el, dx, dy); ctx.restore(); }
const slope = ([x1, y1, x2, y2]) => Math.atan2(y2 - y1, x2 - x1);
function draw(ctx, cw, ch, now) {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60, t0 = performance.now(); last = now;
  machine.step(dt);
  shown += ((booked ? 1 : 0) - shown) * Math.min(1, dt * 7);
  k = Math.min(cw / W, ch / H); ox = (cw - W * k) / 2; oy = (ch - H * k) / 2;
  board(ctx, cw, ch); ctx.save(); ctx.translate(ox, oy); ctx.scale(k, k);
  scenery(ctx);
  const N = LINES.name, B = LINES.window, S = LINES.hungry;
  part(ctx, who, N[0], N[1], slope(N)); part(ctx, $('by-window'), B[0], B[1] + machine.plates.window * 5, slope(B)); part(ctx, $('appetite'), S[0], S[1], slope(S), 0, -28);
  machine.doms.forEach((d, i) => part(ctx, drinks[i], d.x, DOM.floor, -d.a, 0, -DOM.h));
  machine.flaps.forEach((f, i) => part(ctx, days[i], DAY.x(i) + 1, DAY.y, f.a));
  part(ctx, $('book'), LINES.send[0], LINES.send[1] + machine.plates.send * 6);
  balls(ctx);
  if (shown > 0.01) {
    const h = ticket.offsetHeight, y = 640 + (150 - 640) * shown;
    ctx.fillStyle = `rgba(43, 28, 16, ${0.45 * shown})`; ctx.fillRect(-ox / k, -oy / k, cw / k, ch / k);
    ctx.save(); ctx.translate(W / 2, y + h / 2); ctx.rotate(-0.03 * shown); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 24; put(ctx, ticket, -155, -h / 2); ctx.restore();
  } else park(canvas, ticket);
  ctx.restore();
  frames++; spent += performance.now() - t0; active += dt;
  if (active > 8 && !sent) { sent = true; window.__gfx?.report?.('form-machine-perf', `${(frames / active).toFixed(0)} paints a second`, { fps: frames / active, ms: spent / frames, w: canvas.width, h: canvas.height }); }
  const still = machine.quiet > 1.2;
  if (still && started && !booked && !stuck && !machine.stopper) { stuck = true; if (!/won't send/.test(said.textContent)) say("It's stopped. Press Nudge to drop another ball, or pick one up."); }
  if (still && Math.abs(shown - (booked ? 1 : 0)) < 0.004) { last = 0; return false; }
  return true;
}
// #endregion draw
function board(ctx, cw, ch) {
  if (!wood) { const c = document.createElement('canvas'); c.width = c.height = 20; const g = c.getContext('2d'); g.fillStyle = '#e3bd84'; g.fillRect(0, 0, 20, 20); g.fillStyle = 'rgba(94, 55, 20, .28)'; g.beginPath(); g.arc(10, 10, 1.9, 0, 7); g.fill(); g.fillStyle = 'rgba(255, 244, 214, .5)'; g.fillRect(9, 12, 2, 1); wood = ctx.createPattern(c, 'repeat'); }
  ctx.fillStyle = wood; ctx.fillRect(0, 0, cw, ch);
}
function beam(ctx, [x1, y1, x2, y2], thick = 8, color = '#7a4a1f') { ctx.save(); ctx.translate(x1, y1); ctx.rotate(Math.atan2(y2 - y1, x2 - x1)); const l = Math.hypot(x2 - x1, y2 - y1); ctx.fillStyle = 'rgba(60,30,5,.22)'; ctx.fillRect(4, 7, l, thick); ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(0, 0, l, thick, 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(1, 1, l - 2, 1.5); ctx.restore(); }
function scenery(ctx) {
  const shade = (x, y, w, h, a = 0) => { ctx.save(); ctx.translate(x + 4, y + 6); ctx.rotate(a); ctx.fillStyle = 'rgba(60,30,5,.22)'; ctx.fillRect(0, 0, w, h); ctx.restore(); };
  shade(LINES.name[0], LINES.name[1], 291, 38, slope(LINES.name)); shade(LINES.window[0], LINES.window[1], 311, 32, slope(LINES.window)); shade(4, 592, 372, 46);
  beam(ctx, LINES.ramp); beam(ctx, LINES.floor, 9); beam(ctx, LINES.chute, 7); beam(ctx, [314, 258, 327, 258], 7); beam(ctx, [4, 236, 40, 238.5], 6);
  ctx.fillStyle = '#7a4a1f'; ctx.fillRect(38, 347, 18, 42); ctx.fillStyle = '#5c3412'; ctx.fillRect(38, 347, 3, 42);
  for (let i = 1; i < DAY.n; i++) { ctx.fillStyle = '#7a4a1f'; ctx.fillRect(DAY.x(i) - 1.5, 498, 3, 24); }
  for (const [x, y] of PEGS) { ctx.fillStyle = 'rgba(60,30,5,.3)'; ctx.beginPath(); ctx.arc(x + 3, y + 4, 4.5, 0, 7); ctx.fill(); const g = ctx.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, 5); g.addColorStop(0, '#fff3c0'); g.addColorStop(1, '#b07a18'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); }
  if (machine.stopper) { ctx.fillStyle = '#c23b22'; ctx.beginPath(); ctx.roundRect(31, 34, 5, 32, 2); ctx.fill(); }
}
function balls(ctx) {
  for (const b of machine.balls) {
    ctx.fillStyle = 'rgba(40,20,5,.28)'; ctx.beginPath(); ctx.arc(b.x + 4, b.y + 5, R, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(b.x - 4, b.y - 5, 1, b.x, b.y, R); g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#c6ced6'); g.addColorStop(1, '#4c5661');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fill();
    if (b.held) { ctx.strokeStyle = '#1d4ed8'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.x, b.y, R + 5, 0, 7); ctx.stroke(); }
  }
}

stage = mount(canvas, draw);
if (stage.plain) { ticket.hidden = true; $('go').disabled = true; form.addEventListener('submit', () => { ticket.hidden = false; }); }
reset();
window.__machine = { machine, done, reset, works, form, get k() { return [k, ox, oy]; }, get ms() { return spent / frames; } };

// ---------------------------------------------------------------- live checks
const evs = (el, fn) => { const got = []; for (const n of ['click', 'input', 'change']) el.addEventListener(n, (e) => got.push(`${n} (${e.isTrusted ? 'trusted' : 'not trusted'})`)); fn(); return got.join(', '); };
const tests = [
  { name: 'The machine fills the form in and sends it', apart: true, timeout: 20000, expect: 'pass', why: 'Run the simulation at full speed ten times in a hidden copy of this page, with nobody touching it, and read the FormData.',
    run: async () => {
      const got = {}; let ok = 0, secs = 0;
      for (let n = 0; n < 10; n++) { reset(); machine.go(); started = true; let t = 0; while (!booked && t < 30) { machine.step(1 / 60); t += 1 / 60; } const d = Object.fromEntries(new FormData(form)); secs += t; if (booked && d.name === name && d.window === 'yes' && +d.hungry === 100 && d.drink === 'Soup' && d.day) ok++; got[d.day] = (got[d.day] ?? 0) + 1; }
      return need(ok === 10, `${ok} of 10 sent, after ${(secs / 10).toFixed(1)} s on average. Days: ${Object.entries(got).map((a) => a.join(' ')).join(', ')}.`);
    } },
  { name: 'With no name, the machine can press the button but the form stays put', apart: true, timeout: 20000, expect: 'pass', why: 'Empty the name after the ball has typed it, as you could, and let the machine go on to the button.',
    run: async () => { reset(); machine.go(); started = true; let t = 0; while (!done.send && t < 30) { machine.step(1 / 60); t += 1 / 60; if (done.window && who.value) { yours = true; who.value = ''; } } return need(done.send && !booked, `The button was pressed after ${t.toFixed(1)} s and the form ${booked ? 'was sent' : "wasn't sent"}. The page says: ${said.textContent}`); } },
  { name: 'click() on a drawn radio button does everything a tap does, except the click itself is not trusted', expect: 'pass', why: 'Listen to what the browser fires when a script calls click().',
    run: async () => { const f = await drawn('<label drawable><input type="radio" name="fm-check"> One</label>', 160, 40); const el = f.el.querySelector('input'), got = evs(el, () => el.click()); return need(el.checked && /change \(trusted\)/.test(got), got); } },
  { name: 'Setting a value from script fires nothing', expect: 'pass', why: "So for typing and sliding the machine has to send the events itself, and those aren't trusted.",
    run: async () => { const f = await drawn('<input drawable>', 200, 40); const got = evs(f.el, () => { f.el.value = 'M'; }); return need(!got, got || 'No input or change event.'); } },
  { name: "Script changes don't count as the person touching the field", expect: 'pass', why: ':user-invalid waits until somebody has used the field. Empty a required field from script, with events, and see.',
    run: async () => { const f = await drawn('<input drawable required value="M">', 200, 40); f.el.value = ''; f.el.dispatchEvent(new Event('input', { bubbles: true })); f.el.dispatchEvent(new Event('change', { bubbles: true })); await frame(); return need(f.el.matches(':invalid') && !f.el.matches(':user-invalid'), `:invalid ${f.el.matches(':invalid')}, :user-invalid ${f.el.matches(':user-invalid')}.`); } },
];
runTests($('tests'), stage.plain ? [] : tests);
