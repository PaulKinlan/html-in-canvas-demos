// A prompt box that adds small working apps to a grid. Each app is a real form, a direct child of the canvas,
// drawn into its tile at about half size. An empty button drawn over each tile opens it, and the open app is
// drawn at full size in the middle, zooming from its tile. There's no model behind the prompt: it matches
// words to five apps I wrote, and says so.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), ask = $('ask'), prompt = $('prompt-text'), say = $('say'), status = $('status');
const PAD = 16, GAP = 12, BUILD_MS = 1300, ZOOM_MS = 380, ACROSS = 8;

// #region apps
// The five apps, each a <section> in the markup, and the words that pick each one.
const APPS = [
  { id: 'app-tip', words: ['tip', 'bill', 'split', 'restaurant', 'pay'] },
  { id: 'app-tea', words: ['tea', 'timer', 'brew', 'steep', 'minutes'] },
  { id: 'app-conv', words: ['convert', 'unit', 'km', 'miles', 'kg', 'pounds', 'celsius'] },
  { id: 'app-habit', words: ['habit', 'streak', 'week', 'daily', 'track'] },
  { id: 'app-dice', words: ['dice', 'roll', 'random', 'game'] },
].map((a) => ({ ...a, el: $(a.id), opener: null, built: false, t0: 0, cells: [] }));
for (const a of APPS) {
  a.el.inert = true;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'opener'; b.setAttribute('drawable', '');
  b.setAttribute('aria-label', 'Open ' + a.el.querySelector('h3').textContent);
  b.hidden = true; bench.append(b); a.opener = b;
  b.addEventListener('click', () => openApp(a));
}
const grid = [];                                      // the built apps, in the order they were made
function pick(text) {
  const w = text.toLowerCase();
  return APPS.find((a) => !a.built && a.words.some((k) => w.includes(k))) ?? null;
}
// #endregion apps

// #region build
// Building an app puts it in the next tile, with a fresh order for its cells to appear in.
function build(a, note) {
  a.built = true; a.t0 = performance.now(); grid.push(a);
  a.cells = Array.from({ length: ACROSS * ACROSS }, (_, i) => ({ i, v: Math.random() * 0.6 + (Math.abs((i % ACROSS) - 3.5) + Math.abs(Math.floor(i / ACROSS) - 3.5)) / 14 }));
  a.opener.hidden = false;
  say.value = note;
  stage.request();
}
ask.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!prompt.value.trim()) { say.value = 'Type what the app should do first.'; return; }
  const a = pick(prompt.value), next = APPS.find((x) => !x.built);
  if (!next) { say.value = 'All five apps I wrote are on the grid already.'; return; }
  if (a) build(a, `Built ${a.el.querySelector('h3').textContent} for "${prompt.value.trim()}".`);
  else build(next, `Nothing I wrote matches "${prompt.value.trim()}", so here's ${next.el.querySelector('h3').textContent} instead.`);
  prompt.value = '';
  if (!APPS.some((x) => !x.built)) ask.querySelector('button[type=submit]').disabled = true;
});
for (const chip of document.querySelectorAll('.chip')) chip.addEventListener('click', () => { prompt.value = chip.textContent; prompt.focus({ preventScroll: true }); });
// #endregion build

// #region paint
// Tiles two across. A tile being built shows its app in the cells that have appeared so far. The open app
// is drawn last, zooming between its tile and the middle of the canvas.
let open = null, zoom = { t: 0, goal: 0, t0: 0, from: 0 };
function tileRect(i, w) {
  const tw = (w - PAD * 2 - GAP) / 2, th = tw * (360 / 320);
  const top = PAD + ask.offsetHeight + 34;
  return { x: PAD + (i % 2) * (tw + GAP), y: top + Math.floor(i / 2) * (th + GAP), w: tw, h: th };
}
const stage = mount(bench, (ctx, w, h, now) => {
  let busy = false;
  ctx.fillStyle = '#ecebe7'; ctx.fillRect(0, 0, w, h);
  put(ctx, ask, PAD, PAD, w - PAD * 2, ask.offsetHeight);
  ctx.fillStyle = '#6d6a63'; ctx.font = '600 12px ui-monospace, Menlo, monospace';
  ctx.fillText(`YOUR APPS  ${grid.length} / ${APPS.length}`, PAD, PAD + ask.offsetHeight + 22);
  for (let i = 0; i < APPS.length; i++) {             // empty slots
    if (grid[i]) continue;
    const r = tileRect(i, w); ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.roundRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 16); ctx.stroke(); ctx.setLineDash([]);
  }
  grid.forEach((a, i) => {
    const r = tileRect(i, w), aw = a.el.offsetWidth, ah = a.el.offsetHeight;
    const p = reducedMotion() ? 1 : clamp((now - a.t0) / BUILD_MS);
    if (p < 1) busy = true;
    ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 16); ctx.clip();
    if (p < 1) {
      // Grey cells for what hasn't appeared yet, the app in the ones that have.
      const cw = r.w / ACROSS, chh = r.h / ACROSS;
      ctx.fillStyle = '#dcdad4'; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.beginPath();
      for (const c of a.cells) if (c.v < p * 1.6 - 0.15) ctx.rect(r.x + (c.i % ACROSS) * cw, r.y + Math.floor(c.i / ACROSS) * chh, cw + 0.5, chh + 0.5);
      ctx.clip();
    }
    if (a !== open) put(ctx, a.el, r.x, r.y, r.w, r.w * ah / aw);
    ctx.restore();
    if (p < 1) {                                       // shimmer on the cells that are about to appear
      const cw = r.w / ACROSS, chh = r.h / ACROSS;
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (const c of a.cells) if (c.v >= p * 1.6 - 0.15 && c.v < p * 1.6) ctx.fillRect(r.x + (c.i % ACROSS) * cw, r.y + Math.floor(c.i / ACROSS) * chh, cw, chh);
    }
    // The opener: an empty button over the whole tile, drawn last so it gets the tap rather than the tiny
    // controls under it. Parked while the tile is still appearing or another app is open.
    if (p >= 1 && !open) hitOnly(ctx, a.opener, r.x, r.y, r.w, r.h); else park(bench, a.opener);
  });
  if (open) {
    if (zoom.t !== zoom.goal) zoom.t = reducedMotion() ? zoom.goal : clamp(zoom.from + (zoom.goal - zoom.from) * ((now - zoom.t0) / ZOOM_MS));
    const e = 1 - Math.pow(1 - zoom.t, 3), from = tileRect(grid.indexOf(open), w);
    const aw = open.el.offsetWidth, ah = open.el.offsetHeight, s = Math.min(1, (w - 24) / aw);
    const to = { x: (w - aw * s) / 2, y: PAD + 20, w: aw * s, h: ah * s };
    ctx.fillStyle = `rgba(30,28,24,${0.45 * e})`; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.shadowColor = `rgba(0,0,0,${0.3 * e})`; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    const x = lerp(from.x, to.x, e), y = lerp(from.y, to.y, e), ww = lerp(from.w, to.w, e), hh = ww * ah / aw;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, y, ww, hh, 16); ctx.fill(); ctx.restore();
    put(ctx, open.el, x, y, ww, hh);
    if (zoom.t !== zoom.goal) busy = true;
    else if (zoom.goal === 0) { open.el.inert = true; const was = open; open = null; was.opener.focus({ preventScroll: true }); busy = true; }
  }
  // The prompt form is drawn but must not take taps while an app is open over it.
  if (open) park(bench, ask);
  return busy;
});
// #endregion paint

// #region input
function openApp(a) {
  if (open) return;
  open = a; a.el.inert = false;
  zoom = { t: 0, goal: 1, from: 0, t0: performance.now() };
  ask.inert = true;
  a.el.querySelector('.close').focus({ preventScroll: true });
  stage.request();
}
function closeApp() {
  if (!open || zoom.goal === 0) return;
  zoom = { t: zoom.t, goal: 0, from: zoom.t, t0: performance.now() };
  ask.inert = false;
  stage.request();
}
for (const a of APPS) a.el.querySelector('.close').addEventListener('click', closeApp);
bench.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeApp(); });

// What each app does. Each one is a few lines over its own native controls.
const tip = $('app-tip'), tipOut = () => {
  const bill = +tip.querySelector('[name=bill]').valueAsNumber || 0, pct = +tip.querySelector('[name=pct]').value, n = Math.max(1, +tip.querySelector('[name=people]').value || 1);
  tip.querySelector('[name=pctv]').value = pct + '%';
  tip.querySelector('[name=each]').value = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(bill * (1 + pct / 100) / n);
};
tip.addEventListener('input', tipOut); tipOut();

const tea = $('app-tea'); let brew = null;
tea.querySelector('.go').addEventListener('click', () => {
  const total = +tea.querySelector('select').value * 60, start = performance.now(), bar = tea.querySelector('progress'), out = tea.querySelector('output');
  clearInterval(brew); bar.max = total;
  const tick = () => {
    const left = Math.max(0, total - (performance.now() - start) / 1000);
    bar.value = total - left; out.value = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    if (left <= 0) { clearInterval(brew); out.value = 'Ready'; navigator.vibrate?.(200); }
  };
  tick(); brew = setInterval(tick, 250);
});

const conv = $('app-conv'), RATES = { 'km-mi': [0.621371, 'mi'], 'kg-lb': [2.20462, 'lb'], 'c-f': [null, '°F'] }, convOut = () => {
  const v = conv.querySelector('input').valueAsNumber || 0, [k, unit] = RATES[conv.querySelector('select').value];
  conv.querySelector('output').value = `${(k ? v * k : v * 9 / 5 + 32).toFixed(1)} ${unit}`;
};
conv.addEventListener('input', convOut); convOut();

const habit = $('app-habit'), habitOut = () => {
  const days = [...habit.querySelectorAll('input')].map((i) => i.checked);
  let run = 0; for (let i = days.length - 1; i >= 0 && days[i]; i--) run++;
  habit.querySelector('output').value = `${days.filter(Boolean).length} days, streak ${run}`;
};
habit.addEventListener('change', habitOut); habitOut();

const dice = $('app-dice'), FACES = '⚀⚁⚂⚃⚄⚅';
dice.querySelector('.go').addEventListener('click', () => {
  const n = +dice.querySelector('select').value, rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6));
  dice.querySelector('.faces').textContent = rolls.map((r) => FACES[r - 1]).join(' ');
  dice.querySelector('output').value = `Total ${rolls.reduce((s, r) => s + r, 0)}`;
});
// #endregion input

// The grid starts with one app, so there's something to open.
build(APPS[4], '');
if (stage.plain) { for (const a of APPS) a.el.inert = false; status.textContent = 'Without the API the apps are plain HTML in one column, all of them usable.'; }
window.__apps = { APPS, grid, openApp, closeApp, get open() { return open; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<div id="fa" drawable style="width:200px;height:200px;background:#fff"><input id="fi" style="margin:120px 0 0 100px;width:90px;height:60px;box-sizing:border-box"></div><button id="fo" drawable style="all:revert;width:10px;height:10px;padding:0;border:0"></button>';
const tests = [
  { name: 'A form drawn at half size takes taps at its scaled place', expect: 'pass', why: 'Draw a 200 px box at 100 px and hit test where its input lands at that scale',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 220), a = f.cv.querySelector('#fa'), i = f.cv.querySelector('#fi'), o = f.cv.querySelector('#fo');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(a, 0, 0, 100, 100); park(f.cv, o); });
      await frame(); a.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), small = document.elementFromPoint(r.left + 72, r.top + 75), full = document.elementFromPoint(r.left + 144, r.top + 150);
      return need(small === i && full !== i, `At the input's half-size place: ${name(small)}. At its full-size place: ${name(full)}.`);
    } },
  { name: 'An empty button drawn last at alpha 0 over the small form takes the tap', expect: 'pass', why: 'Same draw, then the button stretched over the whole tile with no alpha',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 220), a = f.cv.querySelector('#fa'), o = f.cv.querySelector('#fo');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(a, 0, 0, 100, 100); hitOnly(f.ctx, o, 0, 0, 100, 100); });
      await frame(); a.toggleAttribute('data-x'); o.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 72, r.top + 75);
      return need(hit === o, `At the input's half-size place: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
