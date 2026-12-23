// A star book: six leaves round a spine with a live tab panel in each gap. One panel at a time can be used.
import { banner, runTests, testStage } from '/shared/support.js';
import { paperStage, supported, viewProjection, hitMatrix, add, sub, mul, len } from '/lib/paper-stage.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('star'), DEG = Math.PI / 180;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const panels = [0, 1, 2, 3, 4, 5].map((i) => $(`p${i}`));
const tabs = [0, 1, 2, 3, 4, 5].map((i) => $(`t${i}`));
const R = 250, H = 290, PD = 162, PW = 170, PH = 226, AD = 214, AW = 220, AH = 62, BASE = 40;

// #region star
// Angles are in degrees round the spine, 0 towards the camera. Stall k's middle is at spin + 60k and its
// leaves are 30 degrees either side; the covers are the leaf before stall 0.
const dir = (a) => [Math.sin(a * DEG), 0, Math.cos(a * DEG)];
const wrap = (a) => ((a % 360) + 540) % 360 - 180;
/** A leaf standing on edge from the spine out along angle a. It shows its picture whichever side is towards the camera. */
function leaf(a, el, facingFrom) {
  const out = mul(dir(a), R), item = { el, o: [0, H, 0], u: out, v: [0, -H, 0], shade: 0.9 + 0.1 * Math.cos((a - 40) * DEG) };
  // From the other side, start the sheet at the outer edge and run it back to the spine, so it isn't mirrored.
  return facingFrom(item) ? item : { ...item, o: [out[0], H, out[2]], u: mul(out, -1), shade: item.shade * 0.85 };
}
/** A sheet across stall k at distance d from the spine, w by h, facing out of the star. */
function across(a, d, w, h, el, extra, lift = BASE) {
  const c = mul(dir(a), d), right = dir(a + 90);
  return { el, o: add(add(c, mul(right, -w / 2)), [0, lift + h, 0]), u: mul(right, w), v: [0, -h, 0], ...extra };
}
// #endregion star

// #region order
// Each leaf is a wall through the spine, so for any two things the leaf between them decides which is in
// front. Drawing by how far round from the camera an angle is (furthest first) respects every leaf.
function order(spin, facingFrom, camAngle) {
  const parts = [];
  for (let k = 0; k < 6; k++) {
    const a = spin + k * 60, front = Math.cos((a - camAngle) * DEG) > 0;
    const p = across(a, PD, PW, PH, panels[k], { hit: true, shade: 0.97 });
    const arch = across(a, AD, AW, AH, $('arch'), {}, 0);
    // In a stall that faces away the arch is nearer the camera than the panel; in one that faces it, further.
    const pair = [facingFrom(p) ? p : { ...p, side: 'paper', hit: false }, facingFrom(arch) ? arch : { ...arch, side: 'paper' }];
    parts.push({ a, items: front ? pair : pair.reverse() });
    parts.push({ a: a - 30, items: [leaf(a - 30, k === 0 ? $('cover') : $('leaf'), facingFrom)] });
  }
  parts.sort((x, y) => Math.abs(wrap(y.a - camAngle)) - Math.abs(wrap(x.a - camAngle)));
  const items = [{ el: $('mat'), o: [-260, 0, -260], u: [520, 0, 0], v: [0, 0, 520], stencil: 1 }];
  for (const { items: list } of parts) for (const it of list) if (it.el !== $('mat') && !it.shadow) items.push({ shadow: true, ...it, onto: 1, alpha: 0.22, soft: 3 });
  for (const { items: list } of parts) items.push(...list);
  return items;
}
// #endregion order

// #region tabs
// The selected tab's panel is the only one that isn't inert, so it's the only one in the focus order and
// the only one a press can reach. The tab list uses a roving tabindex and arrow keys.
let active = 0, spin = 0, spinTo = 0;
function select(k, { focus = false } = {}) {
  active = ((k % 6) + 6) % 6;
  tabs.forEach((t, i) => { t.setAttribute('aria-selected', String(i === active)); t.tabIndex = i === active ? 0 : -1; });
  // Turn the short way round. The new panel stays inert until the star has stopped: a tap on a stall at the
  // side would otherwise turn the star and then press whatever control in that stall was under the finger.
  spinTo = spin + wrap(-active * 60 - spin);
  panels.forEach((p, i) => { p.inert = i !== active || Math.abs(spinTo - spin) > 1; });
  if (focus) tabs[active].focus();
  stage.wake();
}
tabs.forEach((t, i) => t.addEventListener('click', () => select(i)));
document.querySelector('.turn').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (step) { e.preventDefault(); select(active + step, { focus: true }); }
  else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); select(e.key === 'Home' ? 0 : 5, { focus: true }); }
});
// #endregion tabs

// ---------------------------------------------------------------- the stage
const camera = { eye: [0, 330, 640], at: [0, 120, 0], fov: 40 };
let yaw = 0, yawTo = 0, base = null, drag = null, close = 0;
const stage = paperStage(canvas, {
  camera, light: [-0.45, 1, 0.35], status: $('status'), name: 'star-book',
  frame({ dt, W, H: CH }) {
    const k = 1 - Math.exp(-dt * (reduced.matches ? 40 : 7));
    if (!drag) spin += (spinTo - spin) * k;
    yaw += (yawTo - yaw) * k;
    // While the star turns the camera stands back to show all of it; once it settles it moves in on the front stall.
    const settled = !drag && Math.abs(spinTo - spin) < 2;
    if (settled && Math.abs(spinTo - spin) < 1 && panels[active].inert) panels[active].inert = false;
    close += ((settled ? 1 : 0) - close) * (1 - Math.exp(-dt * (reduced.matches ? 40 : settled ? 3 : 8)));
    const D = 1300 - close * 430, y = yaw * DEG, p = (38 - close * 22) * DEG;
    camera.at = [0, 110 + close * 20, close * 70];
    camera.eye = add(camera.at, [D * Math.sin(y) * Math.cos(p), D * Math.sin(p), D * Math.cos(y) * Math.cos(p)]);
    camera.fov = 2 * Math.atan(Math.max(1, (CH / W) * 0.92) * Math.tan(17 * DEG)) / DEG;
    return { items: order(spin, stage.facing, yaw), more: Math.abs(spinTo - spin) > 0.05 || Math.abs(yawTo - yaw) > 0.05 || Math.abs((settled ? 1 : 0) - close) > 0.002 };
  },
});
stage.sheet($('mat'), $('leaf'), $('cover'), $('arch'), ...panels);
select(0);

// Drag sideways where there's no control to turn the star; let go and it settles on the nearest stall.
// A tap on a stall that isn't at the front lands on the canvas (the panel is inert) and turns to it.
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest('input, textarea, select, button, label, output')) return;
  drag = { x: e.clientX, y: e.clientY, from: spin, id: e.pointerId, moved: 0 };
});
canvas.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  drag.moved = Math.max(drag.moved, Math.abs(e.clientX - drag.x));
  if (drag.moved > 6) { spin = spinTo = drag.from + (e.clientX - drag.x) * 0.45; stage.wake(); }
});
canvas.addEventListener('pointerup', (e) => {
  if (drag?.id !== e.pointerId) return;
  const d = drag; drag = null;
  if (d.moved > 6) { select(Math.round(-spin / 60)); return; }
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = -1, far = 90;
  for (let k = 0; k < 6; k++) {
    const p = across(spin + k * 60, PD, PW, PH, panels[k]);
    if (!stage.facing(p)) continue;
    const s = stage.toScreen(add(p.o, add(mul(p.u, 0.5), mul(p.v, 0.5))));
    const gap = s && Math.hypot(s[0] - x, s[1] - y);
    if (gap < far) { far = gap; best = k; }
  }
  if (best >= 0 && best !== active) select(best);
});
canvas.addEventListener('pointercancel', () => { drag = null; select(Math.round(-spin / 60)); });
addEventListener('deviceorientation', (e) => {
  if (e.gamma == null) return;
  base ??= e.gamma;
  yawTo = Math.max(-18, Math.min(18, (e.gamma - base) * 0.6));
  stage.wake();
});

// ---------------------------------------------------------------- what the six stalls do
const pies = $('pies');
const pieSum = () => { const n = Math.max(0, Math.min(24, pies.valueAsNumber || 0)); $('pieCost').value = n * 40 >= 100 ? `£${(n * 0.4).toFixed(2)}` : `${n * 40}p`; };
pies.addEventListener('input', pieSum);
// Out of range or not a number: put the box back to what's charged for.
pies.addEventListener('change', () => { const n = Math.max(0, Math.min(24, Math.round(pies.valueAsNumber || 0))); if (String(n) !== pies.value) pies.value = n; pieSum(); });
$('pieBtn').addEventListener('click', () => { pies.value = Math.min(24, (pies.valueAsNumber || 0) + 1); pieSum(); });
$('letter').addEventListener('input', (e) => { $('left').value = 120 - e.target.value.length; });
const glide = $('glide');
const skate = () => { $('skater').style.left = `calc(${glide.value}% - ${glide.value * 0.22}px)`; $('laps').value = `${glide.value}%`; };
glide.addEventListener('input', skate); skate();
const bulbs = [...$('p3').querySelectorAll('.bulbs i')];
const light = () => { for (const c of $('p3').querySelectorAll('input')) { const n = Number(c.dataset.bulb); bulbs[n].classList.toggle('on', c.checked); if (n === 3) bulbs[4].classList.toggle('on', c.checked); } };
$('p3').addEventListener('change', light); light();
const verses = ['The holly and the ivy, when they are both full grown', 'Deck the hall with boughs of holly', 'Good King Wenceslas looked out on the feast of Stephen'];
$('p4').addEventListener('change', (e) => { $('verse').firstChild.textContent = verses[e.target.value]; });
// The clock ticks once a second while the star is on screen, wherever its stall is.
let ticking = 0;
const clock = () => {
  const now = new Date(), xmas = new Date(now.getFullYear(), 11, 25);
  if (now >= xmas) xmas.setFullYear(now.getFullYear() + 1);
  const s = Math.floor((xmas - now) / 1000), days = Math.floor(s / 86400);
  $('clock').textContent = [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  $('days').textContent = days ? `and ${days} day${days === 1 ? '' : 's'}` : 'Tonight.';
};
clock();
new IntersectionObserver(([e]) => { clearInterval(ticking); if (e.isIntersecting) ticking = setInterval(clock, 1000); }).observe(canvas);
if (!supported) $('support').textContent = 'This browser has no HTML-in-canvas API for WebGL, so the star is shown as plain HTML.';
window.__star = { stage, select, order, get active() { return active; }, get spin() { return spin; }, set spin(v) { spin = spinTo = v; stage.wake(); }, set yaw(v) { yaw = yawTo = v; stage.wake(); } };

// ---------------------------------------------------------------- live checks
/** A 2D drawable canvas of its own on the test stage, with the given children. */
async function bench(html, w = 240, h = 120) {
  const cv = document.createElement('canvas'); cv.setAttribute('content', 'drawable'); cv.setAttribute('layoutsubtree', ''); cv.style.cssText = `width:${w}px;height:${h}px;display:block`;
  cv.innerHTML = html; testStage().append(cv); cv.getContext('2d');
  await tick(); await tick();
  return cv;
}
const tests = [
  { name: 'A press on an inert panel in a canvas reaches the canvas', expect: 'pass', why: 'Two drawable sections side by side with a button in each, hit boxes set, the second one inert. Press the middle of each section. (The checks never move focus on this page, so focus is tested by hand: Tab from the selected tab.)',
    run: async () => {
      const cv = await bench('<section drawable style="width:120px;height:120px;background:#eee"><button>a</button></section><section drawable inert style="width:120px;height:120px;background:#ccc"><button>b</button></section>');
      const [one, two] = cv.children;
      cv.updateElementGeometry(one, { canvasTransform: new DOMMatrix() }); cv.updateElementGeometry(two, { canvasTransform: new DOMMatrix().translate(120, 0) });
      one.toggleAttribute('data-hit'); two.toggleAttribute('data-hit');
      const r = cv.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.left + x, r.top + y);
      const pressLive = at(60, 100), pressDead = at(180, 100);
      return need(one.contains(pressLive) && pressDead === cv, `Press on the live panel: ${one.contains(pressLive) ? 'the panel' : pressLive?.tagName}. On the inert one: ${pressDead === cv ? 'the canvas' : pressDead?.tagName}.`);
    } },
  { name: 'One paint event names every panel that changed together', expect: 'pass', why: 'Six drawable panels on a 2D canvas. Change the text in all six at once and read changedElements in the next paint event',
    run: async () => {
      const cv = await bench(Array.from({ length: 6 }, (_, i) => `<div drawable style="width:40px;height:40px">${i}</div>`).join(''), 240, 40);
      await new Promise((r) => { cv.addEventListener('paint', r, { once: true }); cv.requestPaint(); });
      const seen = new Promise((r) => cv.addEventListener('paint', (e) => r(e.changedElements?.length ?? -1), { once: true }));
      [...cv.children].forEach((el, i) => { el.textContent = `${i}!`; });
      const n = await seen;
      return need(n === 6, `${n} of 6 panels named in one paint event.`);
    } },
  { name: 'At every angle the front stall is the one most square to the camera, and at most three panels face it', expect: 'pass', why: 'Turn the star through 360 degrees in 5 degree steps. For each angle, work out which panels face the camera from their hit matrices, and which stall is nearest the front',
    run: async () => {
      const W = 400, Hc = 432, vp = viewProjection({ eye: [0, 120 + 700 * Math.sin(19 * DEG), 700 * Math.cos(19 * DEG)], at: [0, 120, 0], fov: 40 }, W, Hc);
      const faces = (it) => { const m = hitMatrix(vp, it, W, Hc, PW, PH); return m[0] * m[5] - m[1] * m[4] > 0; };
      let most = 0, wrong = [];
      for (let s = 0; s < 360; s += 5) {
        const facing = [0, 1, 2, 3, 4, 5].filter((k) => faces(across(s + k * 60, PD, PW, PH, panels[k])));
        most = Math.max(most, facing.length);
        const front = ((Math.round(-s / 60) % 6) + 6) % 6;
        if (!facing.includes(front)) wrong.push(s);
      }
      return need(most <= 3 && !wrong.length, `72 angles. Most panels facing the camera at once: ${most}. Angles where the front stall didn't face it: ${wrong.length ? wrong.join(', ') : 'none'}.`);
    } },
];
runTests($('tests'), tests);
