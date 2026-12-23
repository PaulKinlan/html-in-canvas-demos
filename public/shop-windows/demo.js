// Four shop windows on one street, in one canvas with one WebGL context. Each window is a box 260 pixels deep, and
// the camera walks past, so you see round the corners of things. What moves in them is form controls: a slider, a
// list of buttons, a set of checkboxes and a details element, each with its own texture and its own hit box.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { SimGL } from '/lib/sim-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { art, dress } from './art.js';
import { BACKDROP, FACADE, LOOK, TRAIL } from './look.js';
import * as sound from './sound.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('street'), status = $('status'), shops = [...canvas.querySelectorAll('section')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (text) => { status.textContent = text; };
const PITCH = 350, FAR = 820, EYE = 150, DEEP = 260, FLOOR = 420, LEFT = 30, RIGHT = 320, TOP = 118;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mod = (a, n) => ((a % n) + n) % n, ease = (v, to, dt, k) => v + (to - v) * (1 - Math.exp(-dt * k));
for (let i = 0; i < 8; i++) $('band').insertAdjacentHTML('beforeend', `<input type="checkbox" class="soldier" aria-label="Drummer ${i + 1}" drawable${[0, 3, 4, 6].includes(i) ? ' checked' : ''}>`);
dress(canvas);

// #region camera
// World units are CSS pixels. The shop fronts are at z = 0, so they're drawn at their own size, and z goes into the shop.
let W = 380, H = 600, cam = PITCH / 2, camTo = cam, walking = 0;
/** The columns that take the unit square to the canvas in CSS pixels: a corner, and the two edges from it. */
const lens = ([px, py, pz], [ux, uy, uz], [vx, vy, vz]) => {
  const a = uz / FAR, b = vz / FAR, w = 1 + pz / FAR;
  return [W / 2 * a + ux, EYE * a + uy, a, W / 2 * b + vx, EYE * b + vy, b, W / 2 * w + px - cam, EYE * w + py - EYE, w];
};
const clip = new Float32Array(16);
function toClip(m) { for (let i = 0; i < 3; i++) { const o = i === 2 ? 12 : i * 4, x = m[i * 3], y = m[i * 3 + 1], w = m[i * 3 + 2]; clip[o] = 2 * x / W - w; clip[o + 1] = w - 2 * y / H; clip[o + 2] = 0; clip[o + 3] = w; } clip[10] = 1; return clip; }
/** The same corner and edges, given to the browser, so a press lands on the control where it's drawn. */
function press(el, m) {
  const w = el.offsetWidth, h = el.offsetHeight, unit = geometryUnit(canvas, el, w); if (!w) return;
  const d = new DOMMatrix([m[0] / w, m[1] / w, 0, m[2] / w, m[3] / h, m[4] / h, 0, m[5] / h, 0, 0, 1, 0, m[6], m[7], 0, m[8]]);
  canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(unit, unit).multiply(d) });
}
const AWAY = [0, 0, 0, 0, 0, 0, -9999, -9999, 1];
// #endregion camera

// #region draw
let stage = null, baked = null, trail = null, sim = null, trailStep = null;
const ZERO4 = [0, 0, 0, 0], ALL = [0, 0, 1, 1];
/** One quad of the street. */
function quad(kind, el, m, { crop = ALL, a = ZERO4, tint = [1, 1, 1], alpha = 1, show = [0, 1], tex = null } = {}) {
  stage.quad(el, toClip(m), (gl, u) => {
    gl.uniform1i(u('uKind'), kind); gl.uniform4fv(u('uCrop'), crop); gl.uniform4fv(u('uA'), a); gl.uniform3fv(u('uTint'), tint); gl.uniform1f(u('uAlpha'), alpha); gl.uniform2fv(u('uShow'), show);
    gl.uniform1i(u('uBaked'), 1); gl.uniform1i(u('uTrail'), 2); if (tex) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.tex); gl.activeTexture(gl.TEXTURE0); }
  });
}
/** Stand a figure on the floor: its shadow, a few slices of bare wood behind it for thickness, then its picture. */
function stand(el, x, z, w, h, { crop = ALL, turn = 0, face = 1, lift = 0, tint = [1, 1, 1], alpha = 1, show = [0, 1], thick = 5, shade = 0.5 } = {}) {
  const y = FLOOR - lift, c = Math.cos(turn), s = Math.sin(turn), U = [w * c * face, w * s * face, 0], V = [-h * s, h * c, 0], at = (d) => [x - U[0] / 2 - V[0], y - U[1] / 2 - V[1], z + d];
  if (shade) quad(2, el, lens([x - w * face / 2 + h * 0.2, y - 0.3, z + h * 0.42], [w * face, 0, 0], [-h * 0.2, 0, -h * 0.42]), { crop, a: [crop[2] * 0.05, crop[3] * 0.03, 0, 0].map((v, i) => i === 2 ? 0 : v), alpha: shade * alpha, show });
  for (let k = thick; k > 0; k--) quad(1, el, lens(at(k * 1.3), U, V), { crop, tint: [0.30, 0.19, 0.11], alpha, show });
  const m = lens(at(0), U, V); quad(0, el, m, { crop, tint, alpha, show }); return m;
}
const glow = (x, y, z, r, tint, soft = 2) => quad(3, $('tree'), lens([x - r, y - r, z], [2 * r, 0, 0], [0, 2 * r, 0]), { a: [soft, 0, 0, 0], tint });
// #endregion draw

// #region pond
// The slider's own picture has the skater at one point along it. That piece is cut out and drawn leaning, turning and
// going round in curves, while the slider's hit box stays across the pond, so a drag anywhere moves her.
const skater = $('skater'), she = { x: 20, seen: 20, v: 0, face: 1, phase: 0, spin: 0, at: null, z: 95, held: -9 };
function movePond(dt, now) {
  if (!reduced.matches && now - she.held > 3 && document.activeElement !== skater) skater.value = 50 + 47 * Math.sin(she.idle = (she.idle ?? -0.9) + dt * 0.5);
  else she.idle = Math.asin(clamp((+skater.value - 50) / 47, -1, 1));
  const to = +skater.value, old = she.x; she.x = reduced.matches ? to : ease(she.x, to, dt, 5); const dx = (she.x - old) * 2.16; she.v = ease(she.v, dx / Math.max(dt, 0.004), dt, 9);
  she.phase += Math.abs(dx) / 34; she.z = 100 + 46 * Math.sin(she.phase); if (Math.abs(she.v) > 7) she.face = ease(she.face, Math.sign(she.v), dt, 9); she.spin = Math.max(0, she.spin - dt * 1.1);
  if (now - she.held < 1 || she.spin) sound.skate(clamp(Math.abs(she.v) / 420, 0, 1)); else sound.skate(0);
  return Math.abs(to - she.x) > 0.05 || she.spin > 0;
}
function drawPond(x0) {
  const x = x0 + 67 + she.x * 2.16, spin = she.spin ? Math.cos((1 - (1 - she.spin) ** 2) * PI2 * 5) : 1, here = [x - x0 - LEFT, DEEP - she.z];
  if (!trail) trail = sim.pair(580, 520); if (she.at) { stage.gl.disable(stage.gl.SCISSOR_TEST); sim.run(trailStep, trail.write, { uOld: trail.read, uStroke: [...she.at, ...here], uFade: frames % 7 ? 0 : 1 / 255, uDown: Math.hypot(here[0] - she.at[0], here[1] - she.at[1]) > 0.05 ? 1 : 0 }); trail.swap(); resume(); stage.gl.enable(stage.gl.SCISSOR_TEST); } she.at = here;
  const gl = stage.gl; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, trail.read.tex); gl.activeTexture(gl.TEXTURE0);
  floor(x0, 0, baked.back[0]); const t = $('tree'); for (const [tx, z, s] of [[52, 238, 0.55], [92, 246, 0.42], [302, 236, 0.62], [262, 248, 0.40]]) stand(t, x0 + tx, z, 110 * s, 170 * s, { tint: [0.80, 0.84, 1.0], shade: 0.3 });
  const crop = [she.seen / 100 * 0.8, 0, 0.2, 1], lean = clamp(she.v * 0.0011, -0.3, 0.3), face = (Math.abs(she.face) < 0.12 ? 0.12 : she.face) * spin, h = 92;
  quad(1, skater, lens([x - 27 * face, FLOOR + h * 0.98, she.z], [54 * face, 0, 0], [0, -h, 0]), { crop, tint: [0.25, 0.12, 0.2], alpha: 0.20 }); // her reflection
  stand(skater, x, she.z, 54, h, { crop, turn: lean, face, lift: she.spin ? 5 * Math.sin(she.spin * Math.PI) : 0, shade: 0.35, thick: 4 });
  press(skater, lens([x0 + 40, FLOOR - 92, 100], [270, 0, 0], [0, 92, 0]));
  stand(t, x0 + 314, 26, 88, 136, { tint: [0.9, 0.92, 1.0] });
}
const PI2 = Math.PI * 2;
skater.addEventListener('input', () => { she.held = clock; wake(); });
$('twirl').addEventListener('click', () => { she.spin = 1; sound.twirl(); wake(); });
$('polish').addEventListener('click', () => { if (trail) { sim.free(trail); trail = null; } she.at = null; wake(); });
// #endregion pond

// #region railway
// Every wagon is a button in an ordered list. The front track runs one way, the back track the other, and between
// them the train is inside the walls.
const train = $('train'), LAP = 980, TRACKS = [70, 190], smoke = []; let run = 330, puff = 0, hurry = 0;
const wagons = () => [...train.querySelectorAll('button')];
/** Where a point on the loop is: x across the window, which track, and which way it's going. */
const along = (s) => (s = mod(s, LAP), s < 390 ? { x: -20 + s, z: TRACKS[0], way: 1 } : s >= 490 && s < 880 ? { x: 370 - (s - 490), z: TRACKS[1], way: -1 } : null);
function moveTrain(dt) {
  hurry = Math.max(0, hurry - dt * 0.6); if (!reduced.matches) run += dt * (58 + 90 * hurry);
  puff -= dt * (1 + hurry * 4); const e = along(run); if (e && puff < 0 && !reduced.matches && e.x > 34 && e.x < 316) { puff = 0.34; smoke.push({ x: e.x + 18 * e.way, y: FLOOR - 62, z: e.z, age: 0, way: e.way, k: Math.random() * 9 }); }
  for (const s of smoke) { s.age += dt; s.y -= dt * 26; s.x -= dt * 9 * s.way; } while (smoke[0]?.age > 1.7) smoke.shift();
  for (const w of wagons()) if (w.leaving) { w.leaving += dt * 1.6; if (w.leaving > 2) { const had = w === document.activeElement; stage.forget(w); w.parentElement.remove(); dirty.delete(w); if (had) wagons()[0].focus({ preventScroll: true }); } }
  return smoke.length > 0 || wagons().some((w) => w.leaving);
}
function drawTrain(x0) {
  floor(x0, 1, null, [DEEP - TRACKS[1], DEEP - TRACKS[0]]); const list = wagons().map((el, i) => ({ el, w: i ? 66 : 88, at: along(run - (i ? 11 + i * 68 : 0)), i }));
  const puffs = (z) => { for (const s of smoke) if (s.z === z) { const r = 7 + s.age * 13; quad(13, $('tree'), lens([x0 + s.x - r, s.y - r, s.z], [2 * r, 0, 0], [0, 2 * r, 0]), { a: [s.k, 0, 0, 0], tint: [0.95, 0.94, 0.96], alpha: 0.55 * (1 - s.age / 1.7) }); } };
  for (const side of [1, 0]) {
    for (const { el, w, at, i } of list) {
      if (!at) { if (side) press(el, AWAY); continue; } if ((at.z === TRACKS[1]) !== !!side) continue;
      const a = clamp((LEFT + 1 - at.x) / w + 0.5, 0, 1), b = clamp((RIGHT - 1 - at.x) / w + 0.5, 0, 1); if (b <= a) { press(el, AWAY); continue; } // the part of it that's out of the tunnel
      const flip = !i && at.way < 0, gone = el.leaving ? el.leaving - 1 : 0, m = stand(el, x0 + at.x, at.z, w, 60, { face: flip ? -1 : 1, show: flip ? [1 - b, 1 - a] : [a, b], lift: Math.abs(Math.sin(run * 0.13 + i * 1.7)) * 0.9 + gone * 60, turn: gone * 0.5, alpha: 1 - gone, shade: 0.45 * (1 - gone), thick: 6 }); if (!gone) press(el, m);
      if (!i && !flip) glow(x0 + at.x + 38, FLOOR - 27, at.z - 1, 20, [0.5, 0.4, 0.2]);
    }
    puffs(TRACKS[side]); if (side) { stand($('gifts'), x0 + 222, 150, 70, 51); stand($('xmas'), x0 + 172, 135, 104, 161); for (let k = 0; k < 6; k++) glow(x0 + 172 + [-14, 14, -26, 8, 34, -36][k], FLOOR - [122, 106, 78, 64, 40, 32][k], 134, 12, [0.42, 0.30, 0.12].map((v) => v * (0.6 + 0.4 * Math.sin(clock * 2.4 + k * 2.1)))); }
  }
}
train.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.className === 'engine') { hurry = 1; sound.whistle(); say('Toot toot.'); } else if (!b.leaving) { b.leaving = 1; sound.clank(); say(`${b.textContent} is off the train.`); } wake(); });
$('yard').addEventListener('submit', (e) => {
  e.preventDefault(); if (wagons().length > 6) return say('Six wagons is all it can pull. Tap one to take it off.');
  const li = document.createElement('li'), b = Object.assign(document.createElement('button'), { type: 'button', className: `w${wagons().length % 4}`, textContent: $('cargo').value }); b.toggleAttribute('drawable', true); li.append(b); train.append(li); dirty.add(b); shopOf.set(b, 1); $('cargo').value = ''; sound.clank(); say(`${b.textContent} is on the train.`); wake();
});
// #endregion railway

// #region band
// Eight checkboxes, one for each beat. A ticked one changes class when his beat comes, and that repaint is what you see.
const band = [...canvas.querySelectorAll('.soldier')], hop = band.map(() => 0); let beat = 0, last = -1;
function moveBand(dt) {
  if (!reduced.matches) beat += dt * $('tempo').value / 60 * 2; const now = Math.floor(beat) % 8;
  if (now !== last) { last = now; band.forEach((b, i) => b.classList.toggle('hit', i === now && b.checked)); if (band[now].checked) { hop[now] = 1; if ($('hear').checked && front() === 2) sound.drum(now); } } else if (beat % 1 > 0.5) band[now].classList.remove('hit');
  for (let i = 0; i < 8; i++) hop[i] = Math.max(0, hop[i] - dt * 5); return hop.some(Boolean);
}
function drawBand(x0) {
  floor(x0, 2); const t = $('tree');
  for (const row of [0, 1]) {
    if (row) { const y = FLOOR - 70; quad(16, t, lens([x0 + LEFT, y, 150], [290, 0, 0], [0, 70, 0]), { tint: [0.40, 0.07, 0.10] }); for (let k = 0; k < 4; k++) quad(17, t, lens([x0 + 41 + k * 70, y + 8, 149], [58, 0, 0], [0, 54, 0]), { tint: [0.52, 0.10, 0.13], a: [58, 54, 0, 0] }); }
    else quad(16, t, lens([x0 + LEFT, FLOOR - 70, DEEP], [290, 0, 0], [0, 0, -110]), { tint: [0.62, 0.38, 0.20] });
    for (let c = 0; c < 4; c++) { const i = row * 4 + c, j = Math.sin(hop[i] * Math.PI); press(band[i], stand(band[i], x0 + 66 + c * 73, row ? 72 : 190, 58, 100, { lift: (row ? 0 : 70) + 7 * j, turn: (c % 2 ? 1 : -1) * 0.05 * j, tint: band[i].checked ? [1, 1, 1] : [0.72, 0.70, 0.76], thick: 6 })); }
  }
  for (let i = 0; i < 8; i++) { const x = x0 + 48 + i * 36.3, lit = i === last && !reduced.matches ? 1 : 0.18; glow(x, FLOOR - 4, 14, 30, [0.9 * lit, 0.62 * lit, 0.25 * lit]); }
}
$('band').addEventListener('change', (e) => { const i = band.indexOf(e.target); hop[i] = 1; if (e.target.checked) sound.drum(i); wake(); });
$('hear').addEventListener('change', () => { sound.audio(); });
// #endregion band

// #region jack
// Turning the handle plays the tune a note at a time. At the last note the details element opens and its content comes
// out on a spring. Closing waits until he's back in the box, because closed content has no picture to draw.
const box = $('box'), jack = $('jack'), crank = $('crank'), spring = { y: 0, v: 0, sway: 0, sv: 0, lid: 0, shutting: false };
const TUNE = [60, 60, 62, 62, 64, 67, 64, 60, 55, 60, 60, 62, 62, 64, 60, 60, 60, 62, 62, 64, 67, 64, 60], POP = [69, 62, 65, 64, 60]; let turned = 0;
function pop(tune) { if (box.open) return; box.open = true; spring.shutting = false; spring.v = 9; spring.sv = 2.4; sound.boing(); if (tune) POP.forEach((n, i) => sound.pluck(n + 12, [0, 0.42, 0.66, 0.9, 1.14][i])); say('Pop!'); wake(); }
function putAway() { if (!box.open) return; if (reduced.matches) { box.open = false; spring.y = 0; } spring.shutting = true; crank.value = turned = 0; wake(); }
crank.addEventListener('input', () => { const v = +crank.value; if (box.open) { if (v < 24) putAway(); return; } if (v > turned) for (let k = turned; k < v && k < 23; k++) sound.pluck(TUNE[k] + 12, (k - turned) * 0.07); turned = v; if (v === 24) pop(true); wake(); });
box.firstElementChild.addEventListener('click', (e) => { e.preventDefault(); if (box.open) putAway(); else pop(false); });
function moveJack(dt) {
  if (reduced.matches) { spring.y = box.open ? 1 : 0; spring.lid = spring.y; return false; }
  for (let k = 0; k < 4; k++) { const d = dt / 4, to = box.open && !spring.shutting ? 1 : 0; spring.v += ((to - spring.y) * 90 - spring.v * (to ? 3.2 : 16)) * d; spring.y = Math.max(0, spring.y + spring.v * d); spring.sv += (-spring.sway * 34 - spring.sv * 1.3) * d; spring.sway += spring.sv * d; }
  if (spring.shutting && spring.y < 0.03) { spring.shutting = false; spring.y = spring.v = spring.sway = spring.sv = 0; box.open = false; sound.shut(); }
  spring.lid = ease(spring.lid, spring.y > 0.12 ? 1 : 0, dt, spring.y > 0.12 ? 22 : 12); return box.open ? Math.abs(spring.v) + Math.abs(spring.sv) > 0.01 : spring.lid > 0.01;
}
function drawJack(x0) {
  floor(x0, 3); const t = $('tree'), x = x0 + 108, top = FLOOR - 104, a = spring.lid * 1.95, wood = [0.12, 0.36, 0.54]; stand($('xmas'), x0 + 66, 215, 96, 148); stand($('gifts'), x0 + 276, 225, 86, 63); stand($('teddy'), x0 + 66, 110, 68, 79);
  const lid = () => quad(17, t, lens([x, top, 180], [128, 0, 0], [0, -100 * Math.sin(a), -100 * Math.cos(a)]), { tint: [0.66, 0.12, 0.17], a: [128, 100, 0, 0] });
  quad(2, box.firstElementChild, lens([x + 14, FLOOR - 0.3, 215], [128, 0, 0], [-14, 0, -130]), { alpha: 0.6 }); if (a > 1.2) lid();
  quad(16, t, lens([x, top, 180], [128, 0, 0], [0, 0, -100]), { tint: [0.05, 0.03, 0.04] }); quad(16, t, lens([x, top, 180], [0, 0, -100], [0, 104, 0]), { tint: wood }); quad(16, t, lens([x + 128, top, 80], [0, 0, 100], [0, 104, 0]), { tint: wood });
  if (box.open && stage.has(jack)) { const h = 24 + spring.y * 104, s = 0.35 + 0.65 * Math.min(1, spring.y), sw = spring.sway * 0.35, bx = x + 64 + Math.sin(sw) * h; quad(12, t, lens([x + 42 + Math.sin(sw) * h, FLOOR - 16 - h, 128], [44, 0, 0], [-Math.sin(sw) * h, h, 0]), { a: [h / 3, 0, 0, 0] }); const m = stand(jack, bx, 126, 128 * (0.8 + 0.2 * s), 141 * s, { lift: 10 + h, turn: sw * 1.5, shade: 0, thick: 6 }); press(jack, spring.shutting ? AWAY : m); }
  const f = lens([x, top, 80], [128, 0, 0], [0, 104, 0]); quad(0, box.firstElementChild, f); if (a <= 1.2) lid(); press(box.firstElementChild, f);
  quad(15, t, lens([x + 122, FLOOR - 84, 76], [60, 0, 0], [0, 60, 0]), { a: [crank.value / 24 * PI2 * 4 - 0.8, 0, 0, 0] });
}
// #endregion jack

// #region street
const paint = [[0.10, 0.22, 0.34], [0.10, 0.28, 0.19], [0.36, 0.08, 0.10], [0.27, 0.13, 0.36]], walls = [[0.42, 0.46, 0.66], [0.15, 0.33, 0.27], [0.50, 0.07, 0.11], [0.22, 0.19, 0.46]];
const scenes = [[movePond, drawPond], [moveTrain, drawTrain], [moveBand, drawBand], [moveJack, drawJack]];
const floor = (x0, type, tex, rails = [0, 0]) => quad(5, $('tree'), lens([x0 + LEFT, FLOOR, DEEP], [290, 0, 0], [0, 0, -DEEP]), { a: [type, ...rails, 0], tex: tex ?? baked.back[1] });
/** The street has no ends: each shop is drawn at whichever of its places is nearest to you. */
const placeOf = (i) => i * PITCH + Math.round((cam - (i + 0.5) * PITCH) / (4 * PITCH)) * 4 * PITCH;
const front = () => mod(Math.floor(cam / PITCH), 4), offBy = (i) => Math.abs(placeOf(i) + PITCH / 2 - cam), near = (i) => offBy(i) < (W + PITCH) / 2 + 12, glazed = (i) => offBy(i) < (W + RIGHT - LEFT) / 2 + 2;
function bake() {
  sim = new SimGL(stage.gl); trailStep = sim.program(TRAIL); trail = null; const d = Math.min(2, canvas.width / W), b = sim.program(BACKDROP), f = sim.program(FACADE); baked = { back: [], front: [] };
  for (let i = 0; i < 4; i++) { const k = sim.target(Math.round(290 * d), Math.round(300 * d)), s = sim.target(Math.round(350 * d), Math.round(505 * d)); sim.run(b, k, { uWhich: i }); sim.run(f, s, { uPaint: paint[i] }); baked.back.push(k); baked.front.push(s); }
}
/** SimGL leaves its own program and target bound. This puts the street's back. */
function resume() { const gl = stage.gl; gl.viewport(0, 0, canvas.width, canvas.height); gl.enable(gl.BLEND); gl.useProgram(mainProgram); gl.bindVertexArray(mainArray); }
let mainProgram = null, mainArray = null;
/** Draw what's behind the glass. Nothing outside the opening is drawn, or a deep window would show in the one beside it. */
function drawInside(i) {
  const x0 = placeOf(i), t = $('tree'), c = walls[i], tunnels = i === 1 ? [TRACKS[0] / DEEP, TRACKS[1] / DEEP, 0, 0] : ZERO4;
  quad(4, t, lens([x0 + LEFT, TOP - 40, DEEP], [290, 0, 0], [0, FLOOR - TOP + 40, 0]), { tex: baked.back[i] });
  quad(6, t, lens([x0 + LEFT, TOP, 0], [0, 0, DEEP], [0, 302, 0]), { tint: c, a: tunnels }); quad(6, t, lens([x0 + RIGHT, TOP, 0], [0, 0, DEEP], [0, 302, 0]), { tint: c.map((v) => v * 0.86), a: tunnels });
  scenes[i][1](x0);
  for (let k = 0; k < 7; k++) { const x = x0 + 52 + k * 41; glow(x, TOP + 12, 20, 46, [0.40, 0.28, 0.13], 2.4); glow(x, TOP + 12, 20, 7, [1.0, 0.9, 0.6], 0.8); }
  quad(7, t, lens([x0 + LEFT, TOP, 3], [290, 0, 0], [0, 302, 0]), { a: [(cam - x0 - PITCH / 2) / 300 - 0.32, 0, 0, 0] });
}
function drawFront(i) {
  const x0 = placeOf(i), t = $('tree');
  quad(4, t, lens([x0, 0, 0], [PITCH, 0, 0], [0, 505, 0]), { tex: baked.front[i] });
  for (let k = 0; k < 16; k++) { const x = x0 + 14 + k * 21.4, y = 118 + 11 * Math.sin(mod((x - x0 - 5) / 85, 1) * Math.PI), on = 0.65 + 0.35 * Math.sin(clock * 1.7 + k * 2.6), col = [[1, 0.25, 0.15], [1, 0.72, 0.25], [0.3, 0.8, 0.45], [0.35, 0.6, 1]][k % 4]; glow(x, y, -2, 13, col.map((v) => v * on * 0.55)); glow(x, y, -2, 4, col.map((v) => v * on + 0.25), 0.7); }
  const [sign, plate, cover] = ['.sign', '.plate', '.cover'].map((s) => shops[i].querySelector(s)), p = lens([x0 + 31, 436, 0], [288, 0, 0], [0, 54, 0]);
  quad(9, sign, lens([x0 + 15, 66, 0], [320, 0, 0], [0, 38, 0]), { a: [(cam - x0) / 260, 0, 0, 0] }); quad(10, plate, p); press(cover, lens([x0, 0, 0], [350, 0, 0], [0, 505, 0])); press(plate, p);
}
function drawStreet() {
  const t = $('tree'), S = W * 1.3 + 200; quad(8, t, lens([cam - S / 2, 505, 0], [S, 0, 0], [0, 0, -300]), { a: [cam, S, 0, 0] });
  const first = Math.floor((cam - W / 2 - 80) / PITCH), end = Math.ceil((cam + W / 2 + 80) / PITCH);
  for (let k = first; k <= end; k++) { const x = k * PITCH, who = mod(k, 4); if (who === 1) quad(0, $('child'), lens([x + 3, 522 - 88, -26], [36, 0, 0], [0, 88, 0]), { tint: [0.62, 0.62, 0.8] }); if (who === 3) quad(0, $('dog'), lens([x - 56, 528 - 38, -26], [48, 0, 0], [0, 38, 0]), { tint: [0.8, 0.72, 0.8] }); quad(14, t, lens([x - 30, 540 - 440, -46], [60, 0, 0], [0, 440, 0])); glow(x, 540 - 388, -47, 120, [0.50, 0.34, 0.15], 2.2); }
  if (!reduced.matches) stage.quad(t, ElementGL.rect(canvas, 0, 0, W, H), (gl, u) => { gl.uniform1i(u('uKind'), 11); gl.uniform4f(u('uA'), mod(cam, 65536), W, H, 0); gl.uniform1f(u('uAlpha'), 1); gl.uniform2f(u('uShow'), 0, 1); });
}
// #endregion street

// #region loop
// One paint event serves the whole street. An element is uploaded only when a paint event has named it and its
// window can be seen, so a drummer who repaints costs nothing while you're at the pond.
const shopOf = new Map(), dirty = new Set(), uploads = [0, 0, 0, 0, 0]; for (const el of canvas.querySelectorAll('[drawable]:not(.cover)')) { shopOf.set(el, shops.indexOf(el.closest('section'))); dirty.add(el); }
let clock = 0, lastPaint = 0, frames = 0, queued = false, seen = false, failed = false, fence = null, away = [0, 0, 0, 0], misses = 0; const perf = { t: 0, n: 0, js: 0, slow: 0, sent: false };
function wake() {
  if (queued || !seen || !stage || failed || stage.lost) return; queued = true;
  const go = () => requestAnimationFrame(() => { const gl = stage.gl; if (fence && !stage.lost && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - lastPaint < 3000) return void setTimeout(go, 6); if (fence) gl.deleteSync(fence); fence = null; queued = false; canvas.requestPaint(); }); go();
}
function plain(note) { failed = true; const div = Object.assign(document.createElement('div'), { className: 'street plain-fallback' }); dress(div); canvas.replaceWith(div); div.append(...canvas.childNodes); box.open = true; say(note); }
function onPaint(e) {
  if (failed || stage.lost) return; const start = performance.now(), dt = lastPaint ? Math.min(0.05, (start - lastPaint) / 1000) : 0, real = lastPaint ? (start - lastPaint) / 1000 : 0; lastPaint = start; clock += dt;
  for (const el of e.changedElements ?? shopOf.keys()) if (shopOf.has(el)) dirty.add(el);
  W = canvas.clientWidth; H = canvas.clientHeight; if (!W) return;
  const old = cam; if (!drag) cam = reduced.matches ? camTo : ease(cam, camTo, dt, 7); if (Math.abs(cam - camTo) < 0.1 && !drag) cam = camTo; walking = cam - old;
  const open = [0, 1, 2, 3].filter(near); let missed = false;
  for (const el of dirty) { const s = shopOf.get(el); if (s >= 0 && !open.includes(s) || el === jack && !box.open) continue; try { stage.upload(el); if (el === skater) she.seen = +skater.value; dirty.delete(el); uploads[s < 0 ? 4 : s]++; } catch (err) { missed = true; if (++misses > 60) throw err; } } // an element added this frame has no picture until the next one
  stage.begin([0.06, 0.08, 0.15, 1]); const gl = stage.gl; mainProgram = gl.getParameter(gl.CURRENT_PROGRAM); mainArray = gl.getParameter(gl.VERTEX_ARRAY_BINDING); if (!baked) { bake(); resume(); } gl.enable(gl.BLEND);
  let more = missed || cam !== camTo || !!drag;
  for (const i of open) { if (!glazed(i)) { drawFront(i); continue; } more = scenes[i][0](dt, clock) || more; const k = canvas.width / W; gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.round((W / 2 + placeOf(i) + LEFT - cam) * k), 0, Math.round(290 * k), canvas.height); drawInside(i); gl.disable(gl.SCISSOR_TEST); drawFront(i); }
  // Once a window has gone by, nothing in it can be pressed: 1 is the shop front showing without its glass, 2 is all of it gone.
  for (let i = 0; i < 4; i++) { const gone = glazed(i) ? 0 : open.includes(i) ? 1 : 2; if (gone > away[i]) { for (const el of shops[i].querySelectorAll('[drawable]')) if (gone === 2 || !el.matches('.sign, .plate, .cover')) press(el, AWAY); if (!i) { she.at = null; sound.skate(0); } } away[i] = gone; }
  drawStreet(); frames++; const js = performance.now() - start; if (real && real < 1) { perf.t += real; perf.n++; perf.js += js; perf.slow = Math.max(perf.slow, real); }
  if (perf.t > 3 && !perf.sent) { perf.sent = true; window.__gfx?.report?.('shop-windows-perf', `${(perf.n / perf.t).toFixed(0)} paints a second, ${(perf.js / perf.n).toFixed(1)} ms of script each`, { w: canvas.width, h: canvas.height, fps: perf.n / perf.t, ms: perf.js / perf.n, slowest: perf.slow * 1000, shops: open.length }); }
  if (more || !reduced.matches) { if (!fence) fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); wake(); } else lastPaint = 0;
}
// #endregion loop

// #region walk
// Drag anywhere that isn't a control to walk. The canvas takes the pointer once it has moved 8 px sideways, and the
// browser then gives the click to the canvas, so a wagon under your finger isn't pressed by a drag.
let drag = null, down = null;
const goTo = (i) => { const off = mod((i + 0.5) * PITCH - cam, 4 * PITCH); camTo = cam + (off > 2 * PITCH ? off - 4 * PITCH : off); wake(); };
canvas.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('input, [contenteditable]')) return; down = { id: e.pointerId, x: e.clientX, cam, t: e.timeStamp, v: 0, last: e.clientX }; });
canvas.addEventListener('pointermove', (e) => { if (!down || e.pointerId !== down.id) return; const dx = e.clientX - down.x; if (!drag && Math.abs(dx) > 8) { drag = down; canvas.setPointerCapture(e.pointerId); } if (!drag) return; const dt = Math.max(1, e.timeStamp - down.t); down.v = down.v * 0.7 + (e.clientX - down.last) / dt * 0.3; down.last = e.clientX; down.t = e.timeStamp; cam = camTo = down.cam - dx; wake(); });
const release = (e) => { if (!down || e.pointerId !== down.id) return; if (drag) { const v = e.type === 'pointercancel' || e.timeStamp - down.t > 90 ? 0 : down.v, base = Math.round(down.cam / PITCH - 0.5), i = clamp(Math.round((cam - v * 260) / PITCH - 0.5), base - 1, base + 1); camTo = (i + 0.5) * PITCH; } down = drag = null; wake(); };
canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
canvas.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); camTo += e.deltaX; clearTimeout(canvas.settle); canvas.settle = setTimeout(() => { camTo = (Math.round(camTo / PITCH - 0.5) + 0.5) * PITCH; wake(); }, 160); wake(); }, { passive: false });
canvas.addEventListener('focusin', (e) => { const i = shops.indexOf(e.target.closest('section')); if (i >= 0) goTo(i); });
document.querySelectorAll('.walk button').forEach((b, i) => b.addEventListener('click', () => goTo(i)));
canvas.addEventListener('input', wake); canvas.addEventListener('change', wake);
// #endregion walk

if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so this is the plain HTML.');
else {
  try { stage = new ElementGL(canvas, { fragment: LOOK, onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); baked = trail = fence = null; queued = false; }, onRestored: () => { say(''); for (const el of shopOf.keys()) if (el.isConnected) dirty.add(el); } }); } catch (err) { plain(`WebGL 2 didn't start (${err.message}). This is the plain HTML.`); window.__gfx?.report?.('shop-windows-error', String(err.message), {}); }
  if (!failed) {
    canvas.addEventListener('paint', (e) => { try { onPaint(e); } catch (err) { plain(`The street didn't start (${err.message}). This is the plain HTML.`); window.__gfx?.report?.('shop-windows-error', String(err.message), {}); } });
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; lastPaint = 0; if (seen) canvas.requestPaint(); else sound.skate(0); }, { rootMargin: '60px' }).observe(canvas); new ResizeObserver(() => { if (!failed) canvas.requestPaint(); }).observe(canvas);
  }
}
window.__shops = { get cam() { return cam; }, set cam(v) { cam = camTo = v; }, get camTo() { return camTo; }, uploads, spring, she, get frames() { return frames; }, goTo, wagons, along, get run() { return run; }, set run(v) { run = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A repaint in one window names that control and nothing else', expect: 'pass', why: 'Put a checkbox, a slider and a button, each drawable, in two sections of one canvas. Change the checkbox and read changedElements. The street uploads only what this names',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<section style="all:unset"><input type="checkbox" drawable style="all:revert;margin:0;width:40px;height:40px"><input type="range" drawable style="all:revert;margin:0;width:120px;height:40px"></section><section style="all:unset"><button drawable style="all:revert;margin:0;width:90px;height:40px">Teddy</button></section>', 300, 60), all = [...f.cv.querySelectorAll('[drawable]')];
      await tick(); await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); all.forEach((el, i) => f.ctx.drawElementImage(el, i * 95, 5, el.offsetWidth, el.offsetHeight)); r(); }, { once: true }); f.cv.requestPaint(); }); await tick(); await tick();
      const got = await namedBy(f, () => { all[0].checked = true; }); return need(got?.length === 1 && got[0] === all[0], got ? `${got.length} of 3 elements named: ${got.map((e) => e.type).join(', ')}.` : 'No paint event named anything.');
    } },
  { name: "A picture on a slider's thumb is in the slider's picture, at the thumb", expect: 'pass', why: 'Give a range input the skater as its thumb, set it to its top value, and count the pixels in the left half and the right half. The street cuts her out of this picture',
    run: async () => {
      const id = `t${Date.now()}`, f = await drawn(`<input type="range" id="${id}" value="100" drawable style="all:revert;appearance:none;margin:0;width:270px;height:92px;background:none">`, 270, 92), style = document.createElement('style');
      style.textContent = `#${id}::-webkit-slider-thumb { appearance: none; width: 54px; height: 92px; background: ${art.skater} no-repeat; } #${id}::-webkit-slider-runnable-track { height: 92px; background: none; }`; f.cv.after(style); await new Promise((r) => setTimeout(r, 250)); await f.redraw(); await tick();
      const { data, width } = pixels(f); style.remove(); let left = 0, right = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 128) (i >> 2) % width < width / 2 ? left++ : right++; return need(right > 500 && left === 0, `${left} pixels in the left half, ${right} in the right.`);
    } },
  { name: 'The content of a closed details element has no picture to draw', expect: 'pass', why: "Draw a drawable div inside a details element while it's open, then close it and try again. This is why Jack is back in his box before the element closes",
    run: async () => {
      const f = fixtureCanvas(testStage(), '<details open style="all:unset"><summary>Box</summary><div drawable style="margin:0;width:80px;height:40px;background:#c00"></div></details>', 100, 60), el = f.cv.querySelector('[drawable]'), box = el.parentElement;
      const draw = () => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); let threw = ''; try { f.ctx.drawElementImage(el, 0, 0, 80, 40); } catch (err) { threw = err.name; } r(threw); }, { once: true }); f.cv.requestPaint(); }), red = () => { const { data } = pixels(f); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 3] > 128) n++; return n; };
      await tick(); await tick(); await draw(); const open = red(); box.open = false; await tick(); await tick(); const threw = await draw(), shut = red(); return need(open > 1000 && shut === 0, `Open: ${open} pixels. Closed: ${shut} pixels${threw ? `, and the draw threw ${threw}` : ', and the draw threw nothing'}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
