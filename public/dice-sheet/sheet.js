// A character sheet drawn by a 2D canvas, with dice thrown across it. The sheet is a live form; the faces of
// the dice are HTML elements drawn into parallelograms. Where a die stops, a hit test finds the field.
import { banner, runTests } from '/shared/support.js';
import { mount, put } from '/lib/stage-2d.js';
import { need, drawn, namedBy, pixels, frame } from '/lib/check-kit.js';
import { Dice, turn, top, VALUES } from './dice.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('table'), form = $('form'), sheet = $('sheet'), said = $('said'), hero = $('hero'), cursed = $('cursed');
const W = 400, H = 580, SIZE = 40, SX = 8, SY = 8;            // the table, a die, and where the sheet lies
const say = (t) => { said.textContent = t; };
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

// ---------------------------------------------------------------- the fields and the faces
const STATS = [['Might', 'a wrestler'], ['Grace', 'a tightrope walker'], ['Grit', 'a lighthouse keeper'], ['Wits', 'a locksmith'], ['Heart', 'a midwife'], ['Luck', 'a gambler']];
$('stats').innerHTML = STATS.map(([n]) => `<label class="stat"><b>${n}</b><input type="number" name="${n.toLowerCase()}" required min="1" max="12" step="1" placeholder=" " inputmode="numeric" autocomplete="off"><small>empty</small></label>`).join('');
const stats = [...document.querySelectorAll('.stat')], inputs = stats.map((s) => s.querySelector('input'));
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const faces = ['bone', 'red'].map((c) => VALUES.map((v) => {
  const el = document.createElement('div');
  el.className = `face ${c}`; el.setAttribute('drawable', ''); el.setAttribute('aria-hidden', 'true');
  el.innerHTML = PIPS[v].map((p) => `<i style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></i>`).join('');
  canvas.append(el);
  return el;
}));

const dice = new Dice({ w: W, h: H, size: SIZE });
const TRAY = Array.from({ length: 8 }, (_, i) => [35.5 + i * 47, 522]);
TRAY.forEach(([x, y], i) => { dice.add(x, y, i % 2).field = null; });

// #region landing
/** The live field under a die: the browser's own hit test at the middle of the die. */
function fieldUnder(d) {
  const r = canvas.getBoundingClientRect(), k = r.width / W, x = r.left + d.p[0] * k, y = r.top + d.p[1] * k;
  const hit = document.elementFromPoint(x, y);
  if (hit) return { field: hit.closest?.('.stat') ?? null, how: 'hit test' };
  const inside = (el) => { const b = el.getBoundingClientRect(); return x >= b.left && x < b.right && y >= b.top && y < b.bottom; };
  return { field: stats.find(inside) ?? null, how: 'client rects' };   // that part of the canvas is off the screen
}
let how = '';
dice.onRest = (d, value) => {
  const { field, how: h } = fieldUnder(d);
  how = h;
  d.field = field; d.value = value;
  addUp(field);
  if (field) { field.classList.remove('landed'); void field.offsetWidth; field.classList.add('landed'); buzz(10); }
  if (!dice.busy) report();
};
dice.onWake = (d) => lift(d);
function lift(d) { const f = d.field; d.field = null; if (f) addUp(f); }
/** A field holds the sum of the dice on it. Setting value from script raises no event, so send one. */
function addUp(field) {
  if (!field) return;
  const on = dice.list.filter((d) => d.field === field), input = field.querySelector('input');
  input.value = on.length ? on.reduce((s, d) => s + d.value, 0) : '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
form.addEventListener('input', () => {
  stats.forEach((s, i) => {
    const v = inputs[i].validity, n = inputs[i].valueAsNumber;
    s.querySelector('small').textContent = v.valueMissing ? 'empty' : v.rangeOverflow ? 'over 12' : v.valid ? (n > 9 ? 'remarkable' : n > 5 ? 'solid' : 'shaky') : 'not a number';
  });
  const bad = inputs.filter((i) => !i.validity.valid);
  if (bad.length) { hero.textContent = bad.length === 6 ? 'Nobody yet.' : `${bad.length} ${bad.length > 1 ? 'fields' : 'field'} to go.`; return; }
  const best = inputs.reduce((a, b, i) => (b.valueAsNumber > inputs[a].valueAsNumber ? i : a), 0), worst = inputs.reduce((a, b, i) => (b.valueAsNumber < inputs[a].valueAsNumber ? i : a), 0);
  hero.textContent = `${cursed.checked ? 'A cursed ex' : 'Once '}${cursed.checked ? '-' : ''}${STATS[best][1].replace(/^a /, cursed.checked ? '' : 'a ')}, short on ${STATS[worst][0].toLowerCase()}.`;
});
function report() {
  const over = inputs.filter((i) => i.validity.rangeOverflow), off = dice.list.filter((d) => !d.field).length;
  say(over.length ? `${over.map((i) => i.closest('.stat').querySelector('b').textContent).join(' and ')} ${over.length > 1 ? 'have' : 'has'} too much. Drag a die off it.`
    : form.checkValidity() ? 'Every field is happy. Sign it.' : off === 8 ? 'All of them missed.' : `${inputs.filter((i) => i.validity.valueMissing).length} fields are still empty.`);
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (form.checkValidity()) { const d = new FormData(form); say(`Signed: ${d.get('name') || 'no name'}, ${hero.textContent.toLowerCase()} ${STATS.map(([n]) => `${n} ${d.get(n.toLowerCase())}`).join(', ')}.`); buzz([20, 30, 40]); }
  else report();
});
// #endregion landing

// A hard bounce on the checkbox presses it.
let ticked = 0;
dice.onHit = (d, speed) => {
  buzz(Math.min(12, speed / 60));
  const r = canvas.getBoundingClientRect(), k = r.width / W, b = cursed.getBoundingClientRect(), x = r.left + d.p[0] * k, y = r.top + d.p[1] * k, m = SIZE * k * 0.45;
  if (x > b.left - m && x < b.right + m && y > b.top - m && y < b.bottom + m && performance.now() - ticked > 400) { ticked = performance.now(); cursed.click(); }
};

// #region cube
const L = [-0.42, -0.5, 0.757];                               // where the light is
const FACES = [[0, 1, 1, 2], [0, -1, 1, 2], [1, 1, 0, 2], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 0, 1]];   // axis, side, and the two axes across
function drawDie(ctx, d) {
  const R = d.R, h = SIZE / 2, s = 1 + (d.p[2] - h) / 520;    // a die nearer the eye is drawn a little larger
  const col = (i) => [R[i * 3], R[i * 3 + 1], R[i * 3 + 2]];
  for (let f = 0; f < 6; f++) {
    const [a, side, b, c] = FACES[f], n = col(a).map((x) => x * side);
    if (n[2] <= 0.015) continue;                              // facing away
    const u = col(b), v = col(c), el = faces[d.set][f], w = el.offsetWidth || 60;
    ctx.save();
    // The face's own x and y run along two edges of the cube. Drop z and what's left is a 2D transform.
    ctx.translate(d.p[0], d.p[1]); ctx.scale(s, s);
    ctx.transform(u[0] * SIZE / w, u[1] * SIZE / w, v[0] * SIZE / w, v[1] * SIZE / w, (n[0] - u[0] - v[0]) * h, (n[1] - u[1] - v[1]) * h);
    const edge = 0.7 + 0.3 * Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    ctx.fillStyle = d.set ? `rgb(${150 * edge} ${26 * edge} ${40 * edge})` : `rgb(${222 * edge} ${208 * edge} ${176 * edge})`;
    ctx.beginPath(); ctx.roundRect(-0.5, -0.5, w + 1, w + 1, 7); ctx.fill();   // rounded corners would leave gaps between faces
    put(ctx, el, 0, 0, w, w);
    const dark = 1 - Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    ctx.fillStyle = `rgba(20,8,20,${Math.max(0, dark - 0.22) * 0.62})`;
    ctx.beginPath(); ctx.roundRect(0, 0, w, w, 7); ctx.fill();
    ctx.restore();
  }
}
function drawShadow(ctx, d) {
  const h = SIZE / 2, z = Math.max(0, d.p[2] - h);
  ctx.save();
  ctx.translate(d.p[0] + 4 + z * 0.34, d.p[1] + 5 + z * 0.42);
  // The outline of a cube seen from above, near enough: its three edges added up in each direction.
  for (const [grow, a] of [[1.12, 0.1], [1.04, 0.12], [0.96, 0.14]]) {
    ctx.fillStyle = `rgba(20,12,8,${a / (1 + z / 90)})`;
    const e = [0, 1, 2].map((i) => [d.R[i * 3] * h * grow * (1 + z / 300), d.R[i * 3 + 1] * h * grow * (1 + z / 300)]).map((q) => (q[1] < 0 || (q[1] === 0 && q[0] < 0) ? [-q[0], -q[1]] : q)).sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
    let x = -(e[0][0] + e[1][0] + e[2][0]), y = -(e[0][1] + e[1][1] + e[2][1]);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (const k of [1, -1]) for (const q of e) { x += 2 * k * q[0]; y += 2 * k * q[1]; ctx.lineTo(x, y); }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
// #endregion cube

// ---------------------------------------------------------------- the loop
let last = 0, frames = 0, active = 0, sent = false;
const stage = mount(canvas, (ctx, cw, ch, now) => {
  const dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60;
  last = now;
  carry(dt);
  dice.step(dt);
  const k = cw / W;
  ctx.scale(k, k);
  ctx.fillStyle = '#17352c'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.roundRect(SX + 3, SY + 5, 384, 452, 5); ctx.fill();
  ctx.fillStyle = '#10261f'; ctx.beginPath(); ctx.roundRect(8, 474, 384, 98, 10); ctx.fill();
  ctx.strokeStyle = '#b08d4a'; ctx.lineWidth = 1.5; ctx.stroke();
  put(ctx, sheet, SX, SY, 384, 452);
  const order = [...dice.list].sort((a, b) => a.p[2] - b.p[2]);
  for (const d of order) drawShadow(ctx, d);
  for (const d of order) drawDie(ctx, d);
  const busy = dice.busy || !!hand;
  if (busy) { active += dt; frames++; } else last = 0;
  if (active > 4 && !sent) { sent = true; window.__gfx?.report?.('dice-sheet-perf', `${(frames / active).toFixed(0)} paints a second while dice move`, { fps: frames / active, w: canvas.width, h: canvas.height, how }); }
  return busy;
});

// #region hands
let hand = null;                                              // { id, x, y, vx, vy, dice, moved }
const at = (e) => { const r = canvas.getBoundingClientRect(), k = r.width / W; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
const dieAt = (x, y) => dice.list.filter((d) => Math.hypot(d.p[0] - x, d.p[1] - y) < SIZE * 0.72).sort((a, b) => b.p[2] - a.p[2])[0];
const inTray = (d) => d.rest && d.p[1] > 474;
function carry(dt) {
  if (!hand?.moved) return;
  hand.dice.forEach((d, i) => {
    const a = i * 2.4 + performance.now() / 160, r = hand.dice.length > 1 ? 13 + i * 5 : 0;
    const goal = [hand.x + Math.cos(a) * r, hand.y + Math.sin(a) * r, 95 + (i % 3) * 22], e = 1 - Math.exp(-dt * 22);
    for (let k = 0; k < 3; k++) d.p[k] += (goal[k] - d.p[k]) * e;
    dice.tumble(d, dt);
  });
}
canvas.addEventListener('pointerdown', (e) => {
  if (hand) return;
  const [x, y] = at(e), d = dieAt(x, y);
  if (!d) return;
  // One die from the sheet, or everything in the tray.
  hand = { id: e.pointerId, x, y, vx: 0, vy: 0, t: performance.now(), first: d, dice: inTray(d) ? dice.list.filter(inTray) : [d], moved: false, sx: x, sy: y };
  canvas.setPointerCapture(e.pointerId);
}, true);
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== hand?.id) return;
  const [x, y] = at(e), now = performance.now(), dt = Math.max(4, now - hand.t) / 1000, k = Math.min(1, dt * 25);
  if (!hand.moved && Math.hypot(x - hand.sx, y - hand.sy) > 6) {
    hand.moved = true;
    for (const d of hand.dice) { lift(d); d.held = true; d.rest = false; }
    stage.request();
  }
  hand.vx += ((x - hand.x) / dt - hand.vx) * k; hand.vy += ((y - hand.y) / dt - hand.vy) * k;
  hand.x = x; hand.y = y; hand.t = now;
});
function letGo(e) {
  if (e.pointerId !== hand?.id) return;
  const g = hand, idle = performance.now() - g.t > 90;
  hand = null;
  if (!g.moved) { if (e.type === 'pointerup') hop(g.first); return; }
  const cap = (v) => Math.max(-1100, Math.min(1100, v)), vx = idle ? 0 : cap(g.vx), vy = idle ? 0 : cap(g.vy);
  for (const d of g.dice) { d.held = false; const spread = g.dice.length > 1 ? 220 : 40; dice.throw(d, vx * (0.75 + Math.random() * 0.4) + (Math.random() - 0.5) * spread, vy * (0.7 + Math.random() * 0.5) + (Math.random() - 0.5) * spread, 60); }
  say('');
  stage.request();
}
canvas.addEventListener('pointerup', letGo);
canvas.addEventListener('pointercancel', letGo);
// A finger or a mouse button on a die belongs to the die: no scrolling, and no focus for the field under it.
const overDie = (e) => { const p = e.touches?.[0] ?? e; return !!hand || !!dieAt(...at(p)); };
canvas.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && overDie(e)) e.preventDefault(); }, { passive: false, capture: true });
canvas.addEventListener('mousedown', (e) => { if (overDie(e)) e.preventDefault(); }, true);
canvas.addEventListener('click', (e) => { if (e.isTrusted && e.detail && dieAt(...at(e))) { e.preventDefault(); e.stopPropagation(); } }, true);
function hop(d) { lift(d); dice.throw(d, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90, 430); stage.request(); }
// #endregion hands

$('roll').addEventListener('click', () => {
  say('');
  dice.list.forEach((d, i) => { lift(d); const [x, y] = TRAY[i]; if (!inTray(d)) { d.p = [x, y, 60]; } dice.throw(d, (200 - d.p[0]) * 0.6 + (Math.random() - 0.5) * 420, -420 - Math.random() * 620, 220 + Math.random() * 160); });
  stage.request();
});
$('gather').addEventListener('click', () => {
  dice.list.forEach((d, i) => { lift(d); d.p = [...TRAY[i], SIZE / 2]; d.v = [0, 0, 0]; d.w = [0, 0, 0]; d.rest = true; d.held = false; dice.scramble(d, true); });
  say(''); stage.request();
});
if (stage.plain) $('roll').closest('.actions').hidden = true;
window.__dice = { dice, faces, fieldUnder, hop, get how() { return how; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A hit test goes through a drawn face to the input under it', expect: 'pass', why: 'Draw a number input, then a face with pointer-events: none on top of it, and ask elementFromPoint() what is there. Then let the face take the pointer and ask again.',
    run: async () => {
      const f = await drawn('<div drawable style="width:120px;height:80px;background:#fff"><input type="number" style="all:unset;display:block;width:120px;height:80px"></div><div drawable class="face red" id="t-face" style="width:60px;height:60px"></div>', 140, 100,
        (g) => { g.ctx.drawElementImage(g.el, 0, 0, 120, 80); const t = g.cv.querySelector('.face'); g.ctx.drawElementImage(t, 30, 10, 60, 60); });
      const r = f.cv.getBoundingClientRect(), ask = () => document.elementFromPoint(r.left + 60, r.top + 40);
      if (r.top < 0 || r.bottom > innerHeight) return need(true, 'The fixture is off the screen, so there was nothing to hit.');
      const through = ask(), face = f.cv.querySelector('.face');
      face.style.pointerEvents = 'auto'; await f.redraw(); await frame();
      const blocked = ask();
      return need(through?.localName === 'input' && blocked !== through, `With pointer-events: none the hit is the ${through?.localName}. With auto it is the ${blocked?.className || blocked?.localName}.`);
    } },
  { name: 'One element can be drawn many times in one paint, each with its own transform', expect: 'pass', why: 'Draw one red square nine times, turned and squashed, and look for red at the middle of each.',
    run: async () => {
      const f = await drawn('<div drawable style="width:30px;height:30px;background:#f00"></div>', 180, 180, (g) => { for (let i = 0; i < 9; i++) { g.ctx.save(); g.ctx.translate(30 + (i % 3) * 60, 30 + Math.floor(i / 3) * 60); g.ctx.transform(Math.cos(i), Math.sin(i), -0.5 * Math.sin(i), 0.5 * Math.cos(i), 0, 0); g.ctx.drawElementImage(g.el, -15, -15, 30, 30); g.ctx.restore(); } });
      const p = pixels(f), k = p.width / 180; let red = 0;
      for (let i = 0; i < 9; i++) { const o = (Math.round((30 + Math.floor(i / 3) * 60) * k) * p.width + Math.round((30 + (i % 3) * 60) * k)) * 4; if (p.data[o] > 200 && p.data[o + 1] < 60) red++; }
      return need(red === 9, `${red} of 9 are there.`);
    } },
  { name: 'A value set by the script restyles :invalid, and the next paint names the sheet', expect: 'pass', why: 'Put 13 in an input with max="12". No event is sent.',
    run: async () => {
      const f = await drawn('<div drawable style="width:120px;height:50px;background:#fff"><input class="t-over" type="number" min="1" max="12" value="5"><style>.t-over:invalid{background:#f00}</style></div>', 140, 60);
      const i = f.el.querySelector('input'), named = await namedBy(f, () => { i.value = 13; });
      return need(i.matches(':invalid') && i.validity.rangeOverflow && named?.includes(f.el), `rangeOverflow is ${i.validity.rangeOverflow}. The paint event named ${named ? named.map((e) => e.localName).join(', ') : 'nothing'}.`);
    } },
  { name: "The hit test and the client rects agree about the sheet's fields", expect: 'pass', why: 'Ask both which field is at the middle of each of the six fields. Fields off the screen are skipped.',
    run: async () => {
      let same = 0, tried = 0;
      for (const s of stats) {
        const b = s.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2, hit = document.elementFromPoint(x, y);
        if (!hit || !canvas.contains(hit)) continue;
        tried++; if (hit.closest('.stat') === s) same++;
      }
      return need(same === tried, tried ? `${same} of ${tried} agree.` : 'The sheet is off the screen, so there was nothing to hit.');
    } },
  { name: 'The dice are fair and always stop flat', expect: 'pass', why: 'Throw four dice 500 times with nothing drawn. The spread of the six numbers should be no wider than chance gives 999 times in 1,000.',
    run: async () => {
      const n = [0, 0, 0, 0, 0, 0]; let stuck = 0, longest = 0;
      for (let i = 0; i < 500; i++) {
        if (i % 25 === 0) await frame();
        const D = new Dice({ w: W, h: H, size: SIZE }), ds = [80, 140, 200, 260].map((x) => D.add(x, 520));
        for (const d of ds) D.throw(d, (Math.random() - 0.5) * 500, -300 - Math.random() * 600, 250);
        let t = 0;
        while (D.busy && t < 8) { D.step(1 / 60); t += 1 / 60; }
        longest = Math.max(longest, t);
        for (const d of ds) { const q = top(d); n[q.value - 1]++; if (q.flat < 0.999) stuck++; }
      }
      const e = 2000 / 6, chi = n.reduce((s, x) => s + (x - e) ** 2 / e, 0);
      return need(chi < 20.5 && !stuck, `1 to 6 came up ${n.join(', ')} times (chi-squared ${chi.toFixed(1)}, limit 20.5). ${stuck} stopped on an edge. The longest throw took ${longest.toFixed(1)} s.`);
    } },
];
runTests($('tests'), stage.plain ? [] : tests);
