// Depth as hierarchy. Each level of a settings app is its own drawable element. Opening a row pushes the
// current level back into the distance and brings the next one in from the front. The levels behind stay live:
// their headers hold real controls (a search box, a brightness slider, a night light switch) that still work at
// their smaller size, and a tap on a level behind brings it forward again.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('dh-desk'), say = $('dh-say');
const levels = [...desk.querySelectorAll('.dh-level')];
const byName = Object.fromEntries(levels.map((el) => [el.dataset.level, el]));

// #region depth
// Where a level at depth z sits: each step back is 0.82 times the size and 74 px higher, so every level behind
// shows its header above the one in front. A level coming in starts at z = -1, bigger and see-through.
const STEP = 74, SHRINK = 0.82;
function at(z, w) {
  const s = SHRINK ** z, cw = levels[0].offsetWidth;
  return { s, x: (w - cw * s) / 2, y: 18 + STEP * 3 - STEP * z, a: z < 0 ? clamp(1 + z) : 1 };
}
// The open path, front last, and each level's animated depth.
const path = ['settings'];
const z = new Map([[byName.settings, 0]]);
let leaving = [];
const parked = new Set();
function target(el) { const i = path.indexOf(el.dataset.level); return i < 0 ? -1 : path.length - 1 - i; }
function settle(el) { for (const l of levels) l.inert = !path.includes(l.dataset.level); }
// #endregion depth

// #region navigation
function open(name) {
  const el = byName[name]; if (!el || path.includes(name)) return;
  // A level still flying out can be opened again: it turns round from where it is.
  const wasLeaving = leaving.includes(el); leaving = leaving.filter((l) => l !== el);
  path.push(name); if (!wasLeaving || !z.has(el)) z.set(el, -1); settle(); stage.request();
  say.value = `Opened ${el.querySelector('h2').textContent}. ${path.length - 1} level${path.length > 2 ? 's' : ''} behind, still live.`;
}
function popTo(name) {
  const i = path.indexOf(name); if (i < 0 || i === path.length - 1) return;
  for (const gone of path.splice(i + 1)) leaving.push(byName[gone]);
  settle(); stage.request();
  say.value = `Back to ${byName[name].querySelector('h2').textContent}.`;
}
desk.addEventListener('click', (e) => {
  const lvl = e.target.closest?.('.dh-level'); if (!lvl) return;
  const row = e.target.closest('[data-open]');
  if (row && lvl.dataset.level === path.at(-1)) { open(row.dataset.open); return; }
  // A tap on the title of a level behind, or on its paper, brings it forward. The title is a button because
  // a phone's touch adjustment moves a tap on plain text near a control onto the control.
  if (!e.target.closest('.dh-title') && e.target.closest('input, select, button, label, textarea')) return;
  popTo(lvl.dataset.level);
});
$('dh-back').addEventListener('click', () => path.length > 1 && popTo(path.at(-2)));
// #endregion navigation

// #region pull
// Pull the front level down by its handle to drop it towards you, which goes back up a level. The handle has
// touch-action: none, so the pull doesn't scroll the page.
let pull = null;
desk.addEventListener('pointerdown', (e) => {
  if (!e.target.closest?.('.dh-grab') || path.length < 2 || e.target.closest('.dh-level').dataset.level !== path.at(-1)) return;
  pull = { id: e.pointerId, y0: e.clientY, k: 0 }; desk.setPointerCapture(e.pointerId); e.preventDefault();
}, { capture: true });
desk.addEventListener('pointermove', (e) => { if (pull && e.pointerId === pull.id) { pull.k = clamp((e.clientY - pull.y0) / 220); stage.request(); } });
const endPull = (e) => {
  if (!pull || e.pointerId !== pull.id) return;
  const k = pull.k; pull = null;
  if (k > 0.35) { z.set(byName[path.at(-1)], -k); popTo(path.at(-2)); } else stage.request();
};
desk.addEventListener('pointerup', endPull);
desk.addEventListener('pointercancel', endPull);
// #endregion pull

// #region paint
// Back to front. Levels behind are darker and a little blurred, which ctx.filter does to the draw without
// moving its hit region. The settings themselves act on the whole picture: brightness, night light warmth and
// the dark theme are drawn over every level, so a change made far back shows on the level in front.
const val = (id) => $(id);
const stage = mount(desk, (ctx, w, h) => {
  let busy = false;
  for (const el of levels) {
    if (!z.has(el)) continue;
    const want = leaving.includes(el) ? -1.2 : target(el) - (pull && el.dataset.level === path.at(-1) ? pull.k : 0);
    const cur = z.get(el), next = reducedMotion() ? want : lerp(cur, want, 0.2);
    z.set(el, Math.abs(next - want) < 0.003 ? want : next);
    if (z.get(el) !== want) busy = true;
  }
  for (const el of leaving) if (z.get(el) <= -1.19) z.delete(el);
  leaving = leaving.filter((el) => z.has(el));
  // Park a closed level once. Parking moves its hit region, which raises another paint, so parking every
  // paint would keep the canvas painting at rest.
  for (const el of levels) if (!z.has(el) && !parked.has(el)) { park(desk, el); parked.add(el); } else if (z.has(el)) parked.delete(el);

  const dark = val('dh-dark').checked;
  ctx.fillStyle = dark ? '#0e1116' : '#c9d3dd'; ctx.fillRect(0, 0, w, h);
  // Lines into the distance, so the levels read as a stack going back.
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)'; ctx.lineWidth = 1;
  const vy = at(6, w).y; for (let i = 0; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(w / 2, vy); ctx.lineTo((i / 8) * w, h); ctx.stroke(); }
  const order = [...z.keys()].sort((a, b) => z.get(b) - z.get(a));
  for (const el of order) {
    const d = z.get(el), p = at(d, w), cw = el.offsetWidth, ch = el.offsetHeight;
    ctx.save(); ctx.globalAlpha = p.a; ctx.translate(p.x, p.y); ctx.scale(p.s, p.s);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    ctx.fillStyle = dark ? '#1b2129' : '#fbfaf7'; ctx.beginPath(); ctx.roundRect(0, 0, cw, ch, 16); ctx.fill(); ctx.shadowColor = 'transparent';
    if (d > 0.05) ctx.filter = `blur(${(d * 0.45).toFixed(2)}px)`;
    put(ctx, el, 0, 0, cw, ch);
    ctx.filter = 'none';
    if (d > 0.05) { ctx.fillStyle = `rgba(${dark ? '0,0,0' : '40,52,66'},${Math.min(0.45, d * 0.14)})`; ctx.beginPath(); ctx.roundRect(0, 0, cw, ch, 16); ctx.fill(); }
    ctx.restore();
  }
  // The settings, applied to everything drawn.
  const night = val('dh-night').checked ? +val('dh-warm').value / 100 : 0, bright = +val('dh-bright').value / 100;
  if (night) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgb(255,${Math.round(255 - 70 * night)},${Math.round(255 - 150 * night)})`; ctx.fillRect(0, 0, w, h); ctx.restore(); }
  if (bright < 1) { ctx.fillStyle = `rgba(0,0,0,${((1 - bright) * 0.65).toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
  return busy;
});
// #endregion paint

// #region settings
// Ordinary controls. Search filters the top level's rows; the schedule's choice shows or hides its times.
$('dh-search').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  for (const r of byName.settings.querySelectorAll('[data-open], .dh-row')) r.hidden = !!q && !r.textContent.toLowerCase().includes(q);
});
for (const r of desk.querySelectorAll('input[name=dh-when]')) r.addEventListener('change', () => { $('dh-times').hidden = $('dh-custom').checked === false; });
desk.addEventListener('input', (e) => {
  const lvl = e.target.closest('.dh-level'), depth = path.length - 1 - path.indexOf(lvl.dataset.level);
  if (e.target.type === 'range') say.value = `${e.target.labels?.[0]?.textContent.trim() || e.target.name} ${e.target.value}%, set from ${depth ? `${depth} level${depth > 1 ? 's' : ''} back` : 'the front level'}.`;
  stage.request();
});
desk.addEventListener('change', () => { desk.classList.toggle('dh-dark', $('dh-dark').checked); stage.request(); });
// #endregion settings

settle();
if (stage.plain) $('dh-status').textContent = 'Without the API the levels are plain sections, one under another.';
window.__depth = { path, z, at, levels, byName, open, popTo };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<div id="fa" drawable style="width:160px;height:120px;background:#ddd"><input id="fr" type="range" style="width:140px;margin:6px"></div>'
  + '<div id="fb" drawable style="width:160px;height:120px;background:#bbb"></div>';
const tests = [
  { name: 'A level drawn behind at 0.67 takes a press on its control where that is drawn', expect: 'pass', why: 'Draw one element scaled 0.67 near the top and a second one over its lower part, then hit test the slider and the overlap',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 200), a = f.cv.querySelector('#fa'), b = f.cv.querySelector('#fb'), r = f.cv.querySelector('#fr');
      await frame();
      await paintWith(f.cv, () => { const c = f.ctx; c.reset(); c.save(); c.translate(30, 4); c.scale(0.67, 0.67); c.drawElementImage(a, 0, 0, 160, 120); c.restore(); c.drawElementImage(b, 30, 40, 160, 120); });
      await frame(); a.toggleAttribute('data-x'); b.toggleAttribute('data-x');
      const q = f.cv.getBoundingClientRect(), sx = q.left + 30 + (6 + 70) * 0.67, sy = q.top + 4 + (6 + r.offsetHeight / 2) * 0.67;
      const top = document.elementFromPoint(sx, sy), over = document.elementFromPoint(q.left + 60, q.top + 70);
      return need(top === r && over === b, `At the drawn slider: ${top?.id || top?.localName}. Where the front one covers the back: ${over?.id || over?.localName}.`);
    } },
  { name: 'A blur filter on the draw of a level behind leaves its hit region where it is drawn', expect: 'pass', why: 'Draw the element with blur(2px) at x 40 and hit test inside it and just outside it',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 200), a = f.cv.querySelector('#fa');
      await frame();
      await paintWith(f.cv, () => { const c = f.ctx; c.reset(); c.filter = 'blur(2px)'; c.drawElementImage(a, 40, 20, 160, 120); c.filter = 'none'; });
      await frame(); a.toggleAttribute('data-x');
      const q = f.cv.getBoundingClientRect(), inside = document.elementFromPoint(q.left + 100, q.top + 100), out = document.elementFromPoint(q.left + 30, q.top + 100);
      return need(inside === a && out !== a, `Inside: ${inside?.id || inside?.localName}. Outside: ${out?.id || out?.localName}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
