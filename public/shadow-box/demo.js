// An evening paper cut into eight layers and stood in a deep box. Each layer is an element with a clip-path
// outline, drawn as a flat sheet by lib/paper-stage.js. Shadows only land where the layer behind is solid,
// and the hit boxes are stacked in the same order as the paper.
import { banner, runTests, testStage } from '/shared/support.js';
import { paperStage, viewProjection, hitMatrix, supported, len, sub } from '/lib/paper-stage.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('box'), DEG = Math.PI / 180, W0 = 300, H0 = 480, GAP = 30;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region cut
// The outlines. Every layer is 300 by 480, and its clip path is its paper: a ragged top edge, and for some
// a hole. evenodd makes a second shape inside the first into a hole.
let seed = 11;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const ridge = (from, to, step, top, depth) => {
  let d = `M0 ${H0} L0 ${top + rnd() * depth}`;
  for (let x = step; x < W0; x += step) d += ` L${x} ${(top + rnd() * depth).toFixed(1)}`;
  return d + ` L${W0} ${top + rnd() * depth} L${W0} ${H0} Z`;
};
const rolling = (top, depth) => {
  let d = `M0 ${H0} L0 ${top + depth * 0.6}`;
  for (let x = 0; x < W0; x += 60) d += ` Q${x + 30} ${(top + (rnd() - 0.2) * depth).toFixed(1)} ${x + 60} ${(top + depth * (0.4 + rnd() * 0.5)).toFixed(1)}`;
  return d + ` L${W0} ${H0} Z`;
};
function trees() {
  // A row of pines on a bank, and an arch cut through the bank so the bell behind it shows.
  let d = `M0 ${H0} L0 384`;
  for (let x = 0; x < W0;) { const w = 22 + rnd() * 16, top = 344 + rnd() * 22; d += ` L${x + w * 0.15} 384 L${x + w / 2} ${top.toFixed(1)} L${x + w * 0.85} 384`; x += w; }
  d += ` L${W0} 384 L${W0} ${H0} Z`;
  return d + ' M26 446 L26 410 A43 30 0 0 1 112 410 L112 446 Z';
}
function houses() {
  const house = (x0, x1, apex, wall) => `M${x0} 462 L${x0} ${wall} L${(x0 + x1) / 2} ${apex} L${x1} ${wall} L${x1} 462 Z`;
  return [house(122, 182, 344, 380), house(176, 244, 330, 372), house(238, 300, 350, 382)].join(' ');
}
function fence() {
  let d = `M0 ${H0} L0 462`;
  for (let x = 0; x <= W0; x += 15) d += ` L${x} 462 L${x} 454 L${x + 4} 449 L${x + 8} 454 L${x + 8} 462`;
  return d + ` L${W0} 462 L${W0} ${H0} Z`;
}
const sign = 'M54 162 L54 114 Q54 108 60 108 L70 108 L70 0 L72 0 L72 108 L228 108 L228 0 L230 0 L230 108 L240 108 Q246 108 246 114 L246 162 Q246 168 240 168 L60 168 Q54 168 54 162 Z';
const frame = 'M0 0 H340 V520 H0 Z M20 500 L20 170 A150 150 0 0 1 320 170 L320 500 Z';
const cut = (el, d) => { el.style.clipPath = `path(evenodd, "${d}")`; };
cut($('peaks'), ridge(0, W0, 24, 146, 56));
cut($('hills'), rolling(252, 30));
cut($('woods'), trees());
cut($('village'), houses());
cut($('fence'), fence());
cut($('sign'), sign);
cut($('frame'), frame);
cut($('ceiling'), 'M0 0 H300 V215 H0 Z M60 190 H240 V200 H60 Z');
// #endregion cut

// The village windows are checkboxes, and the headline counts them.
const windows = $('village').querySelector('fieldset');
for (let i = 0; i < 9; i++) {
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: [0, 4, 7].includes(i) });
  box.setAttribute('aria-label', `Window ${i + 1}`);
  windows.append(box);
}
const count = () => { const n = windows.querySelectorAll(':checked').length; $('lit').textContent = `${n} ${n === 1 ? 'is' : 'are'} on`; };
count();

// #region layers
const LAYERS = ['sky', 'peaks', 'hills', 'woods', 'village', 'fence', 'sign'].map((id) => $(id));
const layer = (i) => ({ o: [-W0 / 2, H0 / 2, -GAP * (LAYERS.length - i)], u: [W0, 0, 0], v: [0, -H0, 0] });
const frameItem = { el: $('frame'), o: [-170, 260, 4], u: [340, 0, 0], v: [0, -520, 0] };
const light = [-0.6, 0.55, 1];
const back = -GAP * LAYERS.length - 6, near = 0;
function order() {
  const items = [];
  // The box: two side walls and the ceiling with its slot.
  items.push({ el: $('wall'), o: [-W0 / 2, H0 / 2, back], u: [0, 0, near - back], v: [0, -H0, 0], shade: 0.7 });
  items.push({ el: $('wall'), o: [W0 / 2, H0 / 2, near], u: [0, 0, back - near], v: [0, -H0, 0], shade: 0.55 });
  items.push({ el: $('ceiling'), o: [-W0 / 2, H0 / 2, near], u: [W0, 0, 0], v: [0, 0, back - near], shade: 0.5 });
  const casters = [...LAYERS.map((el, i) => ({ el, ...layer(i) })), frameItem];
  for (let i = 0; i < LAYERS.length; i++) {
    const me = { el: LAYERS[i], ...layer(i), hit: true, stencil: i + 1, shade: 1 - (LAYERS.length - 1 - i) * 0.02 };
    items.push(me);
    // The shadows of the two layers in front, thrown onto this one, and only where it's paper.
    for (let k = i + 1; k <= Math.min(i + 2, casters.length - 1); k++) {
      items.push({ shadow: true, ...casters[k], plane: { o: me.o, n: [0, 0, 1] }, onto: i + 1, alpha: 0.34 / (1 + 0.5 * (k - i - 1)), soft: 1.6 + 0.9 * (k - i) });
    }
  }
  items.push(frameItem);
  return items;
}
// #endregion layers

// #region look
// The camera swings round the middle of the box. Tilt the phone, drag sideways on the frame, or move a mouse.
const camera = { eye: [0, 0, 820], at: [0, 0, -100], fov: 40 };
let yaw = 0, pitch = 0, yawTo = 0, pitchTo = 0, base = null, drag = null, idle = 0, sway = !reduced.matches;
function aim(W, H, dt) {
  idle += dt;
  if (sway && idle < 7) yawTo = 9 * Math.sin(idle * 0.9) * Math.min(1, idle);
  else if (sway) { sway = false; yawTo = 0; }
  const k = 1 - Math.exp(-dt * 6);
  yaw += (yawTo - yaw) * k; pitch += (pitchTo - pitch) * k;
  const D = 820, y = yaw * DEG, p = pitch * DEG;
  camera.eye = [camera.at[0] + D * Math.sin(y) * Math.cos(p), camera.at[1] + D * Math.sin(p), camera.at[2] + D * Math.cos(y) * Math.cos(p)];
  const dist = len(sub(camera.eye, camera.at));
  camera.fov = Math.max(2 * Math.atan(300 / dist) / DEG, 2 * Math.atan(Math.tan(Math.atan(186 / dist)) * H / W) / DEG);
  return Math.abs(yawTo - yaw) > 0.02 || Math.abs(pitchTo - pitch) > 0.02 || sway;
}
addEventListener('deviceorientation', (e) => {
  if (e.gamma == null || drag) return;
  base ??= { g: e.gamma, b: e.beta };
  sway = false;
  yawTo = Math.max(-16, Math.min(16, (e.gamma - base.g) * 0.6));
  pitchTo = Math.max(-12, Math.min(12, (e.beta - base.b) * -0.4));
  stage.wake();
});
canvas.addEventListener('pointerdown', (e) => { if (e.target === $('frame')) { drag = { x: e.clientX, from: yawTo, id: e.pointerId }; sway = false; } });
canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) { yawTo = Math.max(-18, Math.min(18, drag.from - (e.clientX - drag.x) * 0.15)); stage.wake(); return; }
  if (e.pointerType === 'mouse' && !drag) {
    const r = canvas.getBoundingClientRect();
    sway = false;
    yawTo = ((e.clientX - r.left) / r.width - 0.5) * -24; pitchTo = ((e.clientY - r.top) / r.height - 0.5) * 16;
    stage.wake();
  }
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (drag?.id === e.pointerId) drag = null; });
// #endregion look

const stage = paperStage(canvas, {
  camera, light, status: $('status'), name: 'shadow-box', shadowTaps: 1,
  frame({ dt, W, H }) { const moving = aim(W, H, dt); return { items: order(), more: moving }; },
});
stage.sheet($('wall'), $('ceiling'), ...LAYERS, $('frame'));

// #region controls
$('peaks').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-weather]');
  if (!b) return;
  $('sky').dataset.weather = b.dataset.weather;
  for (const o of $('peaks').querySelectorAll('button')) o.setAttribute('aria-pressed', String(o === b));
});
let rings = 0;
$('bell').addEventListener('click', () => { rings++; $('bell').textContent = rings === 1 ? 'Rung once' : `Rung ${rings} times`; });
windows.addEventListener('change', count);
$('post').addEventListener('submit', (e) => { e.preventDefault(); $('thanks').textContent = `Thanks. Tomorrow's goes to ${$('email').value}.`; });
// #endregion controls
window.__box = { stage, get yaw() { return yaw; }, set yaw(v) { yawTo = yaw = v; sway = false; stage.wake(); }, layer, LAYERS };

// ---------------------------------------------------------------- live checks
// The same three layers as the box, with the same camera and matrices, on a canvas of their own. Hit boxes
// don't need anything drawn, so the fixture is a 2D canvas with no GPU context.
async function bench(yawDeg) {
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable'); cv.setAttribute('layoutsubtree', '');
  cv.style.cssText = 'width:300px;height:330px;display:block';
  const sheet = (css, clip) => `<div drawable style="width:300px;height:480px;${css};clip-path:path(evenodd,'${clip}')"></div>`;
  cv.innerHTML = sheet('background:#566e9c', 'M0 0H300V480H0Z') + sheet('background:#3e5482', 'M0 480 L0 300 L300 300 L300 480 Z M26 446 L26 410 A43 30 0 0 1 112 410 L112 446 Z') + sheet('background:#22305a', 'M0 480 L0 455 L300 455 L300 480 Z');
  testStage().append(cv);
  cv.getContext('2d');
  await tick(); await tick();
  const els = [...cv.children], cam = { at: [0, 0, -100], fov: 52 }, D = 820;
  cam.eye = [D * Math.sin(yawDeg * DEG), 0, -100 + D * Math.cos(yawDeg * DEG)];
  const vp = viewProjection(cam, 300, 330), items = els.map((el, i) => ({ el, o: [-150, 240, -GAP * (3 - i)], u: [300, 0, 0], v: [0, -480, 0] }));
  for (const it of items) { cv.updateElementGeometry(it.el, { canvasTransform: new DOMMatrix(Array.from(hitMatrix(vp, it, 300, 330, 300, 480))) }); it.el.toggleAttribute('data-hit'); }
  const r = cv.getBoundingClientRect();
  const at = (i, x, y) => { const m = new DOMMatrix(Array.from(hitMatrix(vp, items[i], 300, 330, 300, 480))), p = m.transformPoint(new DOMPoint(x, y, 0, 1)); return document.elementFromPoint(r.left + p.x / p.w, r.top + p.y / p.w); };
  return { els, at };
}
const tests = [
  { name: 'A press in the gap in the trees reaches the layer behind', expect: 'pass', why: 'Three layers 30 pixels apart, like the hills, the woods and the fence. The woods have an arch cut in them. Press where the hills show through the arch, from straight on and from 12 degrees to each side',
    run: async () => { const out = []; for (const y of [0, -12, 12]) { const b = await bench(y); const got = b.at(0, 69, 432); out.push(`${y} degrees: ${got === b.els[0] ? 'hills' : got === b.els[1] ? 'woods' : got?.localName}`); if (got !== b.els[0]) throw new Error(out.join(', ')); testStage().replaceChildren(); } return out.join(', ') + '.'; } },
  { name: 'A solid layer in front blocks the one behind', expect: 'pass', why: 'Press where the woods are solid paper, and where the fence covers the woods. Each press should find the nearest layer that is there',
    run: async () => { const b = await bench(8); const woods = b.at(1, 200, 350), fenceHit = b.at(2, 200, 470); return need(woods === b.els[1] && fenceHit === b.els[2], `On the bank: ${woods === b.els[1] ? 'woods' : woods?.localName}. On the fence: ${fenceHit === b.els[2] ? 'fence' : fenceHit?.localName}.`); } },
  { name: 'Above the cut-out edge the press goes through', expect: 'pass', why: 'The woods only start at 300 pixels down. A press at 200 pixels down, on the woods plane, should go to the hills behind',
    run: async () => { const b = await bench(-6); const got = b.at(1, 150, 200); return need(got === b.els[0], `Found ${got === b.els[0] ? 'the hills' : got === b.els[1] ? 'the woods' : got?.localName}.`); } },
];
runTests($('tests'), tests);
