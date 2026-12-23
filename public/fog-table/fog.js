// The map is 30 buttons in a 2D canvas with fog drawn over them. The number that thickens the fog over a
// square also decides whether the browser can reach its button.
import { banner, runTests, isBench } from '/shared/support.js';
import { mount, put, park, smooth, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, frame } from '/lib/check-kit.js';
import { COLS, ROWS, N, TURNS, STEPS, xy, far, PLACES, LAND, deal, move, act, endTurn, clue } from './rules.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('map'), here = $('here'), said = $('said');
const SQ = 92, GAP = 4, say = (t) => { said.textContent = t; }, buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
let g, who = 0, stage, k = 1, ox = 0, oy = 0;
const squares = Array.from({ length: N }, () => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sq'; b.setAttribute('drawable', ''); b.inert = true; here.before(b); return b; });
const thick = new Float32Array(N).fill(1);

const svg = (d) => `<svg viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
const ART = {
  heath: svg('<path d="M8 36q4-8 8 0M26 30q4-8 8 0M18 22q3-6 6 0" fill="none" stroke="#5f7439" stroke-width="3" stroke-linecap="round"/>'),
  wood: svg('<path d="M15 40v-8M33 42v-8" stroke="#5a3a1c" stroke-width="4"/><path d="M15 8 5 32h20zM33 12 23 36h20z" fill="#33592f"/>'),
  reeds: svg('<path d="M12 42V16M20 42V10M29 42V18M37 42V12" stroke="#6d6a2c" stroke-width="2.5"/><path d="M12 20v-8M20 14V6M29 22v-8M37 16V8" stroke="#6b3f1d" stroke-width="5" stroke-linecap="round"/>'),
  water: svg('<path d="M6 18q6-6 12 0t12 0 12 0M6 30q6-6 12 0t12 0 12 0" fill="none" stroke="#bfe3f0" stroke-width="3" stroke-linecap="round"/>'),
  boat: svg('<path d="M5 30h38l-6 11H11z" fill="#7a4a1f"/><path d="M23 6v22" stroke="#4a2c10" stroke-width="3"/><path d="M26 8q14 8 12 19H26z" fill="#c8452d"/>'),
  beacon: svg('<path d="M14 44 19 20h10l5 24z" fill="#8a8172"/><path d="M12 20h24v-5H12z" fill="#4b443a"/><path d="M17 15h14l-3-5h-8z" fill="#6a4a28"/>'),
  fire: svg('<path d="M14 44 19 22h10l5 22z" fill="#8a8172"/><path d="M12 22h24v-4H12z" fill="#4b443a"/><path d="M24 1q12 9 8 17H16q-3-7 3-10 3 3 3 5 5-4 2-12z" fill="#e2541a"/><path d="M24 9q5 5 3 9h-6q-1-4 3-9z" fill="#fff0a0"/>'),
  hut: svg('<path d="M9 22v20h30V22z" fill="#a5703b"/><path d="M4 25 24 7l20 18z" fill="#6d2f1c"/><path d="M20 42V30h8v12z" fill="#3d2412"/>'),
  wreck: svg('<path d="M5 28q18 18 38 4l-5 10H14z" fill="#6b5744"/><path d="M14 30 10 14M24 34l-1-22M34 33l5-16" stroke="#6b5744" stroke-width="4"/>'),
  sign: svg('<path d="M24 12v32" stroke="#5a3a1c" stroke-width="5"/><path d="M8 10h26l8 7-8 7H8z" fill="#c08a4a"/>'),
  tower: svg('<path d="M15 44V18h18v26z" fill="#8a8f98"/><path d="M12 18v-9h5v4h4V9h6v4h4V9h5v9z" fill="#676c75"/><path d="M21 34h6v10h-6z" fill="#33363c"/>'),
};

// #region squares
/** Write a square's button. Nothing about a square goes into the page until it has been seen. */
function write(i) {
  const b = squares[i], c = g.cells[i];
  if (!g.seen.has(i)) { if (b.dataset.key) { b.innerHTML = ''; b.className = 'sq'; b.removeAttribute('aria-label'); b.dataset.key = ''; } return; }
  const fire = c.place === 'beacon' && c.used, name = fire ? 'Lit beacon' : PLACES[c.place] ?? LAND[c.land], [x, y] = xy(i);
  const people = g.scouts.filter((s) => s.at === i).map((s) => s.name), murk = i === g.murk && g.sight.has(i), near = far(i, g.scouts[who].at) === 1 && g.scouts[who].left > 0 && c.land !== 'water' && !g.over;
  const label = `${name}, column ${x + 1}, row ${y + 1}.${people.length ? ` ${people.join(' and ')} here.` : ''}${murk ? ' The Murk is here.' : ''}`;
  const key = `${label}${near}${c.used}`; if (b.dataset.key === key) return;
  b.dataset.key = key; b.setAttribute('aria-label', label);
  b.className = `sq ${c.land}${c.place ? ' special' : ''}${fire ? ' lit' : ''}${near ? ' near' : ''}`;
  b.innerHTML = `${ART[fire ? 'fire' : c.place || c.land]}<span>${c.used && !fire ? `${name}, empty` : name}</span>`;
}
// #endregion squares
squares.forEach((b, i) => b.addEventListener('click', () => go(i)));
function go(i) {
  const s = g.scouts[who], o = g.scouts[1 - who];
  if (i === s.at) { if (o.at === i) choose(1 - who); else say(`${s.name} is there already.`); return; }
  if (i === o.at && !(s.left && far(i, s.at) === 1)) { choose(1 - who); return; }
  if (far(i, s.at) !== 1 && far(i, o.at) === 1 && o.left && g.cells[i].land !== 'water') who = 1 - who;      // the other one is nearer
  const t = move(g, who, i); say(t); buzz(/Murk/.test(t) ? [60, 40, 60] : 10); show();
}
function choose(n) { who = n; say(`${g.scouts[n].name} has ${g.scouts[n].left} ${g.scouts[n].left === 1 ? 'step' : 'steps'} left.`); show(); }

/** The panel at the bottom: where the scout is, and what can be done there. */
let hereKey = '';
function panel() {
  const s = g.scouts[who], c = g.cells[s.at], p = c.place, left = g.cells.filter((x) => x.place === 'beacon' && !x.used).length;
  const key = [who, s.at, c.used, g.oil, g.coins, g.over, left].join(); if (key === hereKey) return; hereKey = key;
  const had = here.contains(document.activeElement), box = here.querySelector('div');
  let title = `${s.name}: ${(p === 'beacon' && c.used ? 'lit beacon' : PLACES[p] ?? LAND[c.land]).toLowerCase()}`, text = `${g.oil} oil, ${g.coins} coins. ${left} ${left === 1 ? 'beacon' : 'beacons'} to light.`, html = '';
  if (g.over) { title = g.over === 'won' ? `You did it in ${g.turn} turns` : 'Too late'; text = g.over === 'won' ? 'All three beacons are burning.' : `You lit ${3 - left} of the three.`; html = '<button type="button" data-do="new">New map</button>'; }
  else if (p === 'beacon' && !c.used) html = `<button type="button" data-do="act"${g.oil < 2 ? ' disabled' : ''}>Light it</button>`;
  else if (p === 'wreck' && !c.used) html = '<button type="button" data-do="act">Search it</button>';
  else if (p === 'hut') html = g.coins ? `<select aria-label="How much oil">${Array.from({ length: g.coins }, (_, n) => `<option value="${n + 1}"${n + 1 === g.coins ? ' selected' : ''}>${n + 1} oil</option>`).join('')}</select><button type="button" data-do="act">Buy</button>` : '<button type="button" disabled>No coins</button>';
  else if (p === 'sign') text = `${clue(g, s.at)} You have ${g.oil} oil.`;
  else if (p === 'tower') text = `You can see further from up here. ${g.oil} oil, ${g.coins} coins.`;
  here.querySelector('h2').textContent = title[0].toUpperCase() + title.slice(1); here.querySelector('p').textContent = text; box.innerHTML = html; box.hidden = !html;
  if (had) (box.querySelector('button:enabled') ?? squares[s.at]).focus({ preventScroll: true });
}
here.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (!b) return; if (b.dataset.do === 'new') { start(); return; } const t = act(g, who, +(here.querySelector('select')?.value ?? 1)); say(t); buzz(g.over ? [30, 40, 30, 40, 120] : 15); show(); });
function show() {
  for (let i = 0; i < N; i++) write(i);
  panel(); ['ada', 'bo'].forEach((id, n) => { $(id).textContent = `${g.scouts[n].name}: ${g.scouts[n].left}`; $(id).setAttribute('aria-pressed', who === n); $(id).setAttribute('aria-label', `${g.scouts[n].name}, ${g.scouts[n].left} steps left`); });
  $('turn').textContent = `End turn ${Math.min(g.turn, TURNS)}/${TURNS}`; $('turn').disabled = !!g.over; stage?.request();
}
function start() { g = deal(); who = 0; thick.fill(1); squares.forEach((b, i) => { b.inert = true; b.ariaHidden = 'true'; b.dataset.key = 'x'; write(i); }); people.clear(); hereKey = ''; say('Tap a square next to Ada to walk there. A white edge means she can reach it.'); show(); }
$('ada').addEventListener('click', () => choose(0)); $('bo').addEventListener('click', () => choose(1));
$('turn').addEventListener('click', () => { const t = endTurn(g); if (g.scouts[who].left === 0) who = 1 - who; say(t); buzz(12); show(); });
$('again').addEventListener('click', start);
canvas.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key]; if (!d || e.target.matches('select')) return;
  e.preventDefault(); const at = g.scouts[who].at, to = at + d; if (to < 0 || to >= N || far(at, to) !== 1) return; go(to); requestAnimationFrame(() => squares[g.scouts[who].at].focus({ preventScroll: true }));
});
// A press on fog finds no button, so it lands on the canvas.
canvas.addEventListener('click', (e) => { if (e.target !== canvas) return; const r = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - r.left - ox) / k / (SQ + GAP)), y = Math.floor((e.clientY - r.top - oy) / k / (SQ + GAP)); if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return; say(g.seen.has(y * COLS + x) ? "You've been past there, but nobody can see it now." : "Nobody knows what's under there yet."); });

// #region reach
/** The fog over a square decides whether its button works. Over 0.4 it's inert, so no taps and no Tab. inert should
 *  take it out of the accessibility tree as well, but in Chromium 159 it doesn't for elements inside a canvas, so
 *  the square gets aria-hidden too. */
const CLEAR = 0.4;
function reach(i) { const off = thick[i] > CLEAR; if (squares[i].inert !== off) { squares[i].inert = off; squares[i].ariaHidden = off ? 'true' : null; changed = true; } return !off; }
/** What the page can really get at, asked of the browser and not of the game. */
function audit() {
  const box = canvas.getBoundingClientRect(), o = { hit: 0, live: 0, named: 0, wrong: 0 };
  squares.forEach((b, i) => { const [x, y] = xy(i), px = box.left + ox + (x * (SQ + GAP) + SQ / 2) * k, py = box.top + oy + (y * (SQ + GAP) + SQ / 2) * k, on = px > 0 && py > 0 && px < innerWidth && py < innerHeight, got = on && document.elementFromPoint(px, py), hit = !!got && b.contains(got); if (hit) o.hit++; if (!b.inert && b.ariaHidden !== 'true') o.live++; if (b.textContent || b.ariaLabel) o.named++; if (on && got && hit === b.inert) o.wrong++; });
  return o;
}
// #endregion reach

const people = new Map(); let last = 0, changed = true, told = 0, frames = 0, spent = 0, active = 0, sent = false;
// #region fog
const FW = COLS * 18 + 18, FH = ROWS * 18 + 18, misty = document.createElement('canvas'); misty.width = FW; misty.height = FH;
const mist = misty.getContext('2d'), picture = mist.createImageData(FW, FH), T = 64, table = Float32Array.from({ length: T * T }, () => Math.random());
function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), at = (p, q) => table[(p & 63) + (q & 63) * T]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }
/** The thickness at any point: the four nearest squares mixed together. Off the edge of the map it's thick. */
function mix(x, y) { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j), at = (p, q) => thick[Math.max(0, Math.min(COLS - 1, p)) + Math.max(0, Math.min(ROWS - 1, q)) * COLS]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }
function fog(ctx, t) {
  const d = picture.data; let n = 0;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++, n += 4) {
    const u = (x - 9) / 18 - 0.5, v = (y - 9) / 18 - 0.5;
    // Each layer is turned against the last, so that the noise doesn't line up with the squares.
    const a = noise(u * 0.9 + v * 0.5 + t * 0.12, v * 0.9 - u * 0.5 - t * 0.05), b = noise(u * 1.1 - v * 1.9 - t * 0.15 + 9, v * 1.1 + u * 1.9 + t * 0.08 + 30), e = noise(u * 4.1 + v * 1.7 + a * 1.5 + t * 0.2, v * 4.1 - u * 1.7 + b * 1.5 + 50);
    const m = mix(u + (a - 0.5) * 0.75, v + (b - 0.5) * 0.75), c = Math.min(1, Math.max(0, m * 1.12 + (a * 0.5 + b * 0.32 + e * 0.18 - 0.5) * 0.55 * m * (1.35 - m))), s = 132 + a * 44 + b * 34 + e * 22;
    d[n] = s; d[n + 1] = s + 9; d[n + 2] = s + 15; d[n + 3] = m > 0.97 ? 255 : 255 * c * c * (3 - 2 * c);
  }
  mist.putImageData(picture, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const w = SQ + GAP; ctx.drawImage(misty, -w / 2, -w / 2, FW / 18 * w, FH / 18 * w);
}
// #endregion fog
function draw(ctx, W, H, now) {
  const t0 = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60, t = now / 1000, w = SQ + GAP, tall = ROWS * w; last = now;
  const foot = 116; k = Math.min((W - 16) / (COLS * w - GAP), (H - 26) / (tall + foot * 0.98)); ox = (W - (COLS * w - GAP) * k) / 2; const slack = Math.max(0, H - 26 - tall * k - foot * Math.min((W - 16) / 360, 1.4)); oy = 10 + slack * 0.35;
  ctx.fillStyle = '#222b30'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.beginPath(); ctx.roundRect(ox - 4, oy - 4, (COLS * w - GAP) * k + 8, (tall - GAP) * k + 8, 10); ctx.clip(); ctx.translate(ox, oy); ctx.scale(k, k); ctx.fillStyle = '#3a4a3c'; ctx.fillRect(-20, -20, COLS * w + 40, tall + 40);
  for (let i = 0; i < N; i++) {
    const want = g.sight.has(i) ? 0 : g.seen.has(i) ? 0.62 : 1; thick[i] += (want - thick[i]) * (1 - Math.exp(-dt * 4.5)); if (Math.abs(want - thick[i]) < 0.004) thick[i] = want;
    const live = reach(i), [x, y] = xy(i); if (g.seen.has(i)) put(ctx, squares[i], x * w, y * w); if (!live || !g.seen.has(i)) park(canvas, squares[i], W / 2, H - 8);
  }
  const pt = (i) => xy(i).map((v) => v * w + SQ / 2);
  // The Murk is drawn only where somebody can see it. Its eyes show through the fog when it's close.
  const [mx, my] = pt(g.murk), m = glide('murk', mx, my, dt), near = Math.min(...g.scouts.map((s) => far(s.at, g.murk)));
  if (thick[g.murk] < 0.5) { ctx.globalAlpha = 1 - thick[g.murk]; murk(ctx, m, t); ctx.globalAlpha = 1; }
  g.scouts.forEach((s, n) => { const [x, y] = pt(s.at), both = g.scouts[0].at === g.scouts[1].at, p = glide(n, x + (both ? (n ? 20 : -20) : 0), y - 8, dt); person(ctx, p, n, n === who, t); });
  for (let i = 0; i < N; i++) if (g.cells[i].place === 'beacon' && g.cells[i].used) { const [x, y] = pt(i), q = ctx.createRadialGradient(x, y - 20, 4, x, y - 20, 150 + Math.sin(t * 7 + i) * 8); q.addColorStop(0, 'rgba(255,190,70,.5)'); q.addColorStop(1, 'rgba(255,170,50,0)'); ctx.fillStyle = q; ctx.fillRect(x - 170, y - 190, 340, 340); }
  fog(ctx, reducedMotion() ? 0 : t);
  if (near < 2.6 && !g.sight.has(g.murk) && !g.over) eyes(ctx, m, t, 0.5 + 0.25 * Math.sin(t * 2));
  ctx.restore();
  const s = Math.min((W - 16) / 360, (H - oy - tall * k - 8) / foot, 1.4); ctx.save(); ctx.translate((W - 360 * s) / 2, oy + tall * k + 6 + slack * 0.3); ctx.scale(s, s); put(ctx, here, 0, 0); ctx.restore();
  if (changed && now - told > 400) { changed = false; told = now; report(); }
  frames++; spent += performance.now() - t0; active += dt;
  if (active > 8 && !sent && !isBench) { sent = true; window.__gfx?.report?.('fog-table-perf', `${(frames / active).toFixed(0)} paints a second`, { fps: frames / active, ms: spent / frames, w: canvas.width, h: canvas.height }); }
  return !reducedMotion() || thick.some((v, i) => Math.abs(v - (g.sight.has(i) ? 0 : g.seen.has(i) ? 0.62 : 1)) > 0.003) || changed || m.moving;
}
function report() { requestAnimationFrame(() => { const a = audit(); $('reach').textContent = `${a.live} of ${N} squares can be reached with Tab or a screen reader. ${a.named} have a name in the page. Not seen yet, and blank: ${N - a.named}.${a.hit ? ` A tap would find ${a.hit}.` : ''}`; }); }
function glide(key, x, y, dt) { let p = people.get(key); if (!p) people.set(key, p = { x, y }); const q = 1 - Math.exp(-dt * 10); p.x += (x - p.x) * q; p.y += (y - p.y) * q; p.moving = Math.hypot(x - p.x, y - p.y) > 0.3; return p; }
function person(ctx, p, n, on, t) {
  ctx.save(); ctx.translate(p.x, p.y); ctx.fillStyle = 'rgba(20,30,20,.35)'; ctx.beginPath(); ctx.ellipse(0, 25, 15, 5, 0, 0, 7); ctx.fill();
  if (on) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 25, 19 + Math.sin(t * 4), 8, 0, 0, 7); ctx.stroke(); }
  ctx.fillStyle = n ? '#2a62b0' : '#c23b22'; ctx.beginPath(); ctx.moveTo(-14, 25); ctx.quadraticCurveTo(-11, -4, 0, -7); ctx.quadraticCurveTo(11, -4, 14, 25); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#e9b98c'; ctx.beginPath(); ctx.arc(0, -11, 9, 0, 7); ctx.fill(); ctx.fillStyle = n ? '#1c4378' : '#7f2212'; ctx.beginPath(); ctx.arc(0, -13, 9.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-13, -14, 26, 3.5);
  ctx.fillStyle = '#ffe58a'; ctx.beginPath(); ctx.arc(15, 8, 4.5, 0, 7); ctx.fill(); ctx.restore();
}
function eyes(ctx, p, t, a) { const shut = (t % 4.3) < 0.13 ? 0.12 : 1; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#ffef9a'; ctx.shadowColor = '#ff9d2e'; ctx.shadowBlur = 14; for (const x of [-9, 9]) { ctx.beginPath(); ctx.ellipse(p.x + x, p.y - 8, 4.5, 6 * shut, 0, 0, 7); ctx.fill(); } ctx.restore(); }
function murk(ctx, p, t) { ctx.save(); ctx.fillStyle = 'rgba(24,20,38,.88)'; ctx.beginPath(); for (let i = 0; i <= 26; i++) { const a = i / 26 * Math.PI * 2, r = 31 + Math.sin(a * 5 + t * 3) * 4 + Math.sin(a * 3 - t * 2) * 3; ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.95); } ctx.fill(); ctx.restore(); eyes(ctx, p, t, 1); }

stage = mount(canvas, draw);
start();
if (stage.plain) squares.forEach((b) => { b.inert = false; b.ariaHidden = null; });
window.__fog = { get g() { return g; }, squares, thick, audit, show, get ms() { return spent / frames; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Painting over a button does nothing to it', expect: 'pass', why: "Draw a button, fill the canvas over the top of it and ask what's there. This is why the fog has to do something more than hide it.",
    run: async () => { const f = await drawn('<button drawable style="all:unset;display:block;width:100px;height:60px;background:#fc0">Go</button>', 120, 70, (f) => { f.ctx.drawElementImage(f.el, 0, 0, 100, 60); f.ctx.fillStyle = '#889'; f.ctx.fillRect(0, 0, 120, 70); }); const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 40, r.top + 30); return need(!hit || hit === f.el, hit ? 'Covered completely, and the browser still finds the button.' : 'The fixture is off the screen, so there was nothing to hit.'); } },
  { name: 'inert takes a drawn button out of hit testing and out of focus', expect: 'pass', why: "The button keeps being drawn, so it's still there to look at.",
    run: async () => { const f = await drawn('<button drawable style="all:unset;display:block;width:100px;height:60px;background:#fc0">Go</button>', 120, 70); f.el.inert = true; await f.redraw(); await frame(); const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 40, r.top + 30), was = document.activeElement; f.el.focus({ preventScroll: true }); const took = document.activeElement !== was; return need(hit !== f.el && !took, `A tap lands on ${hit ? hit.localName : 'nothing, because the fixture is off the screen'}. focus() ${took ? 'worked' : 'did nothing'}.`); } },
  { name: "Squares nobody has seen aren't in the page", expect: 'pass', why: 'Compare the blank buttons with the squares the game says have been seen.',
    run: async () => { const blank = squares.filter((b) => !b.textContent && !b.ariaLabel).length; return need(blank === N - g.seen.size, `${blank} blank buttons, ${N - g.seen.size} squares not seen.`); } },
  { name: 'The browser and the fog agree', expect: 'pass', why: 'For every square on the screen, whatever is under its middle should be its button if it is clear, and not if it is fogged.',
    run: async () => { for (let n = 0; n < 20 && !audit().live; n++) await new Promise((r) => setTimeout(r, 100)); const a = audit(); if (!a.live) return "The map hasn't been on the screen yet, so the fog hasn't lifted anywhere. Run this again once you've seen it."; return need(!a.wrong, `${a.hit} can be tapped, ${a.live} are live, ${a.wrong} disagree.`); } },
];
runTests($('tests'), stage.plain ? [] : tests);
