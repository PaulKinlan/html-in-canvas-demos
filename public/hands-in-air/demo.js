// Hands in the air. A hand seen by the front camera casts a shadow across a drawn recipe card, and a pinch
// over a control presses it. The press is made from script, so the page compares it with a tap.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, namedBy } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('air'), card = canvas.querySelector('.recipe'), cover = $('cover'), status = $('status'), state = $('hand-state');
const say = (t) => { status.textContent = t; };

// #region hand
// 21 points in MediaPipe's order: wrist, then four for each of thumb, index, middle, ring and little finger.
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
/** An open right hand seen palm on, in units of its palm (wrist to the middle knuckle is 1), and a pinched one. */
const OPEN = [[0, 0], [-0.38, -0.18], [-0.66, -0.42], [-0.86, -0.66], [-1.02, -0.88], [-0.3, -0.92], [-0.36, -1.32], [-0.4, -1.58], [-0.42, -1.8], [0, -1], [0, -1.46], [0, -1.76], [0, -2], [0.26, -0.94], [0.3, -1.36], [0.32, -1.62], [0.33, -1.84], [0.5, -0.82], [0.6, -1.12], [0.66, -1.32], [0.7, -1.5]];
const PINCH = OPEN.map((p, i) => (i === 4 ? [-0.62, -1.18] : i === 8 ? [-0.58, -1.2] : i === 7 ? [-0.5, -1.36] : i === 3 ? [-0.8, -0.86] : p));
/** Whether a hand is pinching, with a gap between the two thresholds so it doesn't flicker. */
export function pinching(pts, was) {
  const palm = Math.hypot(pts[9][0] - pts[0][0], pts[9][1] - pts[0][1]) || 1, gap = Math.hypot(pts[4][0] - pts[8][0], pts[4][1] - pts[8][1]) / palm;
  return was ? gap < 0.5 : gap < 0.32;
}
const pointOf = (pts) => [(pts[4][0] + pts[8][0]) / 2, (pts[4][1] + pts[8][1]) / 2];
// #endregion hand

// #region press
// A press from the camera has to be made from script: pointer events, then click() for the control's own
// behaviour, and focus for a text field. None of it is trusted, and it gives the page no user activation.
// One Pincher per drawn root. update() follows the hand each frame; end() is called when the hand goes away:
// 'lift' (a finger lifted off the pretend hand) lets go and clicks, 'cancel' (pointercancel, or the camera lost
// the hand) lets go without a click.
class Pincher {
  pinch = false; pressed = null; last = null;
  constructor(root, cover, focus = true) { this.root = root; this.cover = cover; this.focus = focus; }
  at(x, y) {
    if (this.cover) this.cover.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    if (this.cover) this.cover.style.pointerEvents = '';
    return el && this.root.contains(el) ? el : null;
  }
  send(el, type, x, y, buttons) { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 77, pointerType: 'pen', isPrimary: true, button: 0, buttons })); }
  /** Feed the hand's points (in client pixels) for one frame. Returns the element pressed on a new pinch. */
  update(pts) {
    const [x, y] = pointOf(pts), was = this.pinch;
    this.last = [x, y];
    this.pinch = pinching(pts, was);
    if (this.pinch && !was) {
      const el = this.pressed = this.at(x, y);
      if (el) { this.send(el, 'pointerdown', x, y, 1); if (this.focus) el.closest('input, textarea, button, select')?.focus({ preventScroll: true }); }
      return el ?? false;
    }
    if (!this.pinch && was) this.#letGo(true);
    return null;
  }
  end(how) { if (this.pinch) { this.pinch = false; this.#letGo(how === 'lift'); } }
  #letGo(click) {
    const el = this.pressed, [x, y] = this.last; this.pressed = null;
    if (!el) return;
    this.send(el, click ? 'pointerup' : 'pointercancel', x, y, 0);
    if (click && this.at(x, y) === el) (el.closest('label, button, input, a') ?? el).click();   // only where it began
  }
}
const pincher = new Pincher(card, cover);
// #endregion press

// #region sources
// The hand comes from MediaPipe's hand landmarker, loaded on a tap, or from a pretend hand that follows a
// finger or the mouse.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
let landmarker = null, video = null, mode = 'none', hand = null, pinch = false, lastSeen = 0, trackMs = 0, detected = 0;
async function useCamera() {
  say('Loading the hand tracker (about 21 MB the first time) and asking for the camera…');
  try {
    const [, stream] = await Promise.all([
      import(`${MP}/vision_bundle.mjs`).then(async (m) => {
        const files = await m.FilesetResolver.forVisionTasks(`${MP}/wasm`);
        // The CPU route. It still opens a small WebGL context of its own (measured), the page's second.
        landmarker ??= await m.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 1 });
      }),
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }),
    ]);
    video ??= Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    video.srcObject = stream; await video.play();
    setMode('camera'); say('Hold a hand up in front of the screen. Pinch your thumb and finger over a button to press it.');
  } catch (e) { say(`The camera or the hand tracker didn't start (${e.name ?? 'Error'}: ${e.message}). The pretend hand still works.`); window.__gfx?.report?.('hands-in-air-start', String(e.message), {}); }
}
let lastVideoTime = -1;
function trackCamera(W, H) {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  const t = performance.now(), res = landmarker.detectForVideo(video, t);
  trackMs = trackMs * 0.9 + (performance.now() - t) * 0.1; detected++;
  const lm = res.landmarks?.[0];
  if (!lm) return;
  // Mirror it, so moving your hand right moves its shadow right, and cover fit the frame to the canvas.
  const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh);
  hand = lm.map((p) => [W / 2 - (p.x - 0.5) * vw * s, H / 2 + (p.y - 0.5) * vh * s]);
  lastSeen = performance.now();
}
// The pretend hand: it follows the pointer and pinches while the mouse is down, or when a finger holds still.
let fake = null, still = 0, fakeDown = false;
function fakeHand(x, y, amount) {
  const palm = Math.min(canvas.clientWidth, 420) * 0.2, pts = OPEN.map((p, i) => [p[0] + (PINCH[i][0] - p[0]) * amount, p[1] + (PINCH[i][1] - p[1]) * amount]);
  const [px, py] = pointOf(pts);
  return pts.map(([a, b]) => [x + (a - px) * palm, y + (b - py) * palm]);
}
cover.addEventListener('pointerdown', (e) => { fakeDown = e.pointerType === 'mouse'; fake = { x: e.offsetX, y: e.offsetY - (e.pointerType === 'mouse' ? 0 : 70), amount: fakeDown ? 1 : 0, touch: e.pointerType !== 'mouse', since: performance.now() }; wake(); });
cover.addEventListener('pointermove', (e) => {
  const y = e.offsetY - (e.pointerType === 'mouse' ? 0 : 70);
  if (fake && Math.hypot(e.offsetX - fake.x, y - fake.y) > 4) { fake.since = performance.now(); if (fake.touch) fake.amount = 0; }
  fake = { ...(fake ?? { amount: 0, since: performance.now(), touch: false }), x: e.offsetX, y };
  wake();
});
for (const t of ['pointerup', 'pointercancel']) cover.addEventListener(t, (e) => {
  // A lift lets go of the pinch where it is and presses; a cancelled touch lets go without pressing.
  pincher.end(t === 'pointerup' ? 'lift' : 'cancel'); pinch = false;
  fakeDown = false; if (fake) fake.amount = 0; if (e.pointerType !== 'mouse') fake = null; wake();
});
cover.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { fake = null; wake(); } });
function setMode(m) {
  pincher.end('cancel'); mode = m; cover.hidden = m !== 'pretend'; fake = null; hand = null; pinch = false;
  $('pretend').setAttribute('aria-pressed', String(m === 'pretend'));
  if (m !== 'camera' && video?.srcObject) { video.srcObject.getTracks().forEach((t) => t.stop()); video.srcObject = null; }
  wake();
}
// #endregion sources

// #region shader
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex; uniform vec2 uSize; uniform vec2 uHand[21]; uniform float uShow, uRadius, uLift, uPinch, uNow, uRing;
uniform vec2 uPoint, uRingAt;
const int BONES[42] = int[42](0,1, 1,2, 2,3, 3,4, 0,5, 5,6, 6,7, 7,8, 5,9, 9,10, 10,11, 11,12, 9,13, 13,14, 14,15, 15,16, 13,17, 0,17, 17,18, 18,19, 19,20);
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float cr(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
float tri(vec2 p, vec2 a, vec2 b, vec2 c) {           // distance to a triangle's edge, negative inside
  float d = min(min(seg(p, a, b), seg(p, b, c)), seg(p, c, a));
  float s1 = cr(b - a, p - a), s2 = cr(c - b, p - b), s3 = cr(a - c, p - c);
  bool inside = (s1 >= 0.0 && s2 >= 0.0 && s3 >= 0.0) || (s1 <= 0.0 && s2 <= 0.0 && s3 <= 0.0);
  return inside ? -d : d;
}
float handDist(vec2 p) {                               // distance to the hand's outline, negative inside
  float d = 1e5;
  for (int i = 0; i < 21; i++) {
    vec2 a = uHand[BONES[i * 2]], b = uHand[BONES[i * 2 + 1]];
    float w = (i < 4 ? 1.05 : 0.9) * uRadius * (BONES[i * 2 + 1] % 4 == 0 && BONES[i * 2 + 1] > 0 ? 0.8 : 1.0);
    d = min(d, seg(p, a, b) - w);
  }
  d = min(d, tri(p, uHand[0], uHand[5], uHand[9]) - uRadius * 0.6);
  d = min(d, tri(p, uHand[0], uHand[9], uHand[13]) - uRadius * 0.6);
  d = min(d, tri(p, uHand[0], uHand[13], uHand[17]) - uRadius * 0.6);
  d = min(d, tri(p, uHand[0], uHand[1], uHand[5]) - uRadius * 0.6);
  return d;
}
void main() {
  vec2 p = vUv * uSize;
  vec4 page = texture(uTex, vUv);
  vec3 c = page.rgb + (1.0 - page.a) * vec3(0.93, 0.9, 0.84);
  // A warm light from above the top left of the screen.
  c *= 0.9 + 0.14 * (1.0 - length((p - vec2(uSize.x * 0.2, -uSize.y * 0.2)) / uSize) * 0.6);
  if (uShow > 0.001) {
    // The shadow falls down and right of the hand, further and softer the higher the hand is held.
    vec2 off = vec2(0.5, 0.9) * (6.0 + uLift * 34.0);
    float blur = 1.5 + uLift * 9.0;
    float d = handDist(p - off);
    float shade = (1.0 - smoothstep(-blur, blur, d)) * (0.62 - uLift * 0.22) * uShow;
    c *= 1.0 - shade;
    // The pinch point: a ring that closes as the fingers meet.
    float r = mix(18.0, 6.0, uPinch), ring = abs(length(p - uPoint) - r) - 1.5;
    c = mix(c, uPinch > 0.99 ? vec3(0.85, 0.2, 0.1) : vec3(0.1, 0.1, 0.12), (1.0 - smoothstep(0.0, 1.2, ring)) * 0.85 * uShow);
  }
  float age = uNow - uRing;                             // a ripple where a press landed
  if (age >= 0.0 && age < 0.6) { float rr = abs(length(p - uRingAt) - age * 160.0) - 2.0; c = mix(c, vec3(0.85, 0.2, 0.1), (1.0 - smoothstep(0.0, 1.5, rr)) * (1.0 - age / 0.6)); }
  outColor = vec4(c, 1);
}`;
// #endregion shader

// #region draw
let stage = null, visible = false, queued = false, placed = '', show = 0, amount = 0, ringT = -9, ringAt = [0, 0], last = 0, frames = 0, active = 0, reported = false;
function wake() { if (!visible || queued || !stage) return; queued = true; requestAnimationFrame(() => { queued = false; canvas.requestPaint(); }); }
function draw(e) {
  if (!stage || stage.lost) return;
  if (!stage.has(card) || !e.changedElements || e.changedElements.includes(card)) {
    try { stage.upload(card); } catch (err) { if (!/paint record/.test(err.message)) throw err; wake(); return; }
  }
  const W = canvas.clientWidth, H = canvas.clientHeight, now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (mode === 'camera') trackCamera(W, H);
  if (mode === 'pretend' && fake) {
    if (fake.touch && now - fake.since > 350) fake.amount = Math.min(1, fake.amount + dt * 8);
    if (!fake.touch) fake.amount = fakeDown ? 1 : 0;
    hand = fakeHand(fake.x, fake.y, fake.amount); lastSeen = now;
  } else if (mode === 'pretend') hand = null;
  const live = hand && now - lastSeen < 400;
  show += ((live ? 1 : 0) - show) * (dt ? 1 - Math.exp(-dt * 10) : 1);
  let lift = 0.6, point = [0, 0];
  if (hand) {
    const palm = Math.hypot(hand[9][0] - hand[0][0], hand[9][1] - hand[0][1]), b = canvas.getBoundingClientRect();
    lift = Math.max(0, Math.min(1, 1.5 - palm / (Math.min(W, 420) * 0.2)));   // a bigger hand is nearer the screen
    point = pointOf(hand);
    if (live) {
      const el = pincher.update(hand.map(([x, y]) => [b.left + x, b.top + y]));
      if (el !== null) { ringT = now / 1000; ringAt = point; state.textContent = el ? `Pinched on ${el.localName}${el.className ? `.${el.className.split(' ')[0]}` : ''}.` : 'Pinched on nothing.'; }
    } else pincher.end('cancel');                      // the camera lost the hand mid pinch
    pinch = pincher.pinch;
    const gap = Math.hypot(hand[4][0] - hand[8][0], hand[4][1] - hand[8][1]) / (palm || 1);
    amount = pinch ? 1 : Math.max(0, Math.min(0.95, (0.9 - gap) / 0.6));
  }
  if (!stage.begin([0, 0, 0, 1])) return;
  const flat = new Float32Array(42);
  (hand ?? []).forEach((p, i) => { flat[i * 2] = p[0]; flat[i * 2 + 1] = p[1]; });
  const palm = hand ? Math.hypot(hand[9][0] - hand[0][0], hand[9][1] - hand[0][1]) : 60;
  stage.quad(card, ElementGL.rect(canvas, 0, 0, W, H), (g, u) => {
    g.uniform2fv(u('uHand'), flat); g.uniform1f(u('uShow'), hand ? show : 0); g.uniform1f(u('uRadius'), palm * 0.17);
    g.uniform1f(u('uLift'), lift); g.uniform1f(u('uPinch'), amount); g.uniform2f(u('uPoint'), ...point);
    g.uniform1f(u('uNow'), now / 1000); g.uniform1f(u('uRing'), ringT); g.uniform2f(u('uRingAt'), ...ringAt);
  });
  const key = `${W}x${H}/${canvas.width}`;
  if (key !== placed) { placed = key; const q = geometryUnit(canvas, card, W); canvas.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(q, q) }); card.toggleAttribute('data-hit'); }
  if (mode === 'camera' || (mode === 'pretend' && fake) || show > 0.01 || now / 1000 - ringT < 0.6) {
    wake();
    if (dt && mode === 'camera') { frames++; active += dt; }
    if (!reported && active > 3) { reported = true; window.__gfx?.report?.('hands-in-air-perf', `${(frames / active).toFixed(0)} frames a second, the hand tracker took ${trackMs.toFixed(0)} ms a frame`, { w: canvas.width, h: canvas.height, fps: frames / active, trackMs, detected }); }
  } else last = 0;
  if (mode === 'camera') state.textContent = live ? `${pinch ? 'Pinching' : 'Hand seen'}. The tracker takes ${trackMs.toFixed(0)} ms a frame.` : 'No hand in view.';
}
// #endregion draw

// #region run
function plain(note) { canvas.replaceWith(card); card.classList.add('plain'); say(note); stage = null; }
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so here is the recipe on its own.');
else try {
  stage = new ElementGL(canvas, { fragment: FRAG, onLost: () => say('The WebGL context was lost. Waiting for the browser to give it back.'), onRestored: () => { placed = ''; } });
  canvas.addEventListener('paint', (e) => { try { draw(e); } catch (err) { plain(`The page didn't draw (${err.message}).`); window.__gfx?.report?.('hands-in-air-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => { placed = ''; canvas.requestPaint(); }).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}).`); }
$('camera').addEventListener('click', useCamera);
$('pretend').addEventListener('click', () => setMode(mode === 'pretend' ? 'none' : 'pretend'));
// #endregion run

// #region recipe
// The recipe card: steps, a timer and the ingredients ticked off as you go.
const STEPS = ['Warm the milk with the cinnamon stick until it steams. Don\'t let it boil.', 'Whisk the egg yolks and sugar until pale, about two minutes.', 'Pour the warm milk onto the yolks slowly, whisking all the time.', 'Return it to the pan and stir over a low heat until it coats the spoon.', 'Strain, add the vanilla, and chill for an hour.'];
let step = 0, timer = 0, tick = null;
const stepText = card.querySelector('.step-text'), stepNo = card.querySelector('.step-no'), clock = card.querySelector('.clock'), timerBtn = card.querySelector('.timer');
function showStep() { stepText.textContent = STEPS[step]; stepNo.textContent = `Step ${step + 1} of ${STEPS.length}`; }
card.querySelector('.next').addEventListener('click', () => { step = Math.min(STEPS.length - 1, step + 1); showStep(); });
card.querySelector('.back').addEventListener('click', () => { step = Math.max(0, step - 1); showStep(); });
timerBtn.addEventListener('click', () => {
  if (tick) { clearInterval(tick); tick = null; timerBtn.textContent = 'Start 2:00'; return; }
  timer = 120; timerBtn.textContent = 'Stop';
  const show = () => { clock.textContent = `${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}`; };
  show(); tick = setInterval(() => { timer--; show(); if (timer <= 0) { clearInterval(tick); tick = null; timerBtn.textContent = 'Start 2:00'; clock.textContent = 'Done'; } }, 1000);
});
showStep();
// #endregion recipe

window.__hands = { pincher, pinching, fakeHand, setMode, get mode() { return mode; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A press made from script runs the control\'s own handler', expect: 'pass', why: 'Send pointerdown and pointerup to a drawn button at its middle, then click() it, and record what its listeners see',
    run: async () => {
      const f = await drawn('<button drawable type="button" style="all:revert;width:120px;height:40px">Next</button>', 200, 60);
      const seen = [];
      for (const t of ['pointerdown', 'pointerup', 'click']) f.el.addEventListener(t, (e) => seen.push(`${t}${e.isTrusted ? '' : ' (untrusted)'}`));
      const r = f.el.getBoundingClientRect(), x = r.left + 60, y = r.top + 20, hit = document.elementFromPoint(x, y) === f.el;
      f.el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerType: 'pen' })); f.el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerType: 'pen' })); f.el.click();
      return need(hit && seen.length === 3, `The hit test ${hit ? 'found' : 'missed'} the drawn button. Its listeners saw: ${seen.join(', ')}.`);
    } },
  { name: 'A press made from script counts as a user gesture', expect: 'fail', why: 'Read navigator.userActivation.isActive before and after a scripted click on a drawn button. A real tap sets it; things that need it (vibrate, fullscreen, a popup, the file picker) are refused without it',
    run: async () => {
      if (navigator.userActivation?.isActive) return 'Can\'t tell now: your tap on the page has already given it user activation. Run the checks again in a few seconds without tapping.';
      const f = await drawn('<button drawable type="button" style="all:revert;width:120px;height:40px">Go</button>', 200, 60);
      f.el.click();
      const after = navigator.userActivation?.isActive;
      return need(after, `isActive after the scripted click: ${after}. A pinch can't open the file picker or go full screen.`);
    } },
  { name: 'A scripted click on a drawn checkbox redraws it', expect: 'pass', why: 'click() a checkbox inside a drawn label and see which elements the next paint event names',
    run: async () => {
      const f = await drawn('<label drawable style="display:block;width:160px;font:15px system-ui"><input type="checkbox"> Eggs</label>', 200, 40);
      const box = f.el.querySelector('input'), named = await namedBy(f, () => box.click());
      return need(box.checked && named?.includes(f.el), `Checked: ${box.checked}. The paint event named ${named ? named.map((n) => n.localName).join(', ') : 'nothing'}.`);
    } },
  { name: 'A pinch lets go and presses when the finger lifts, and not when it is cancelled', expect: 'pass', why: 'Pinch a pretend hand over a drawn button with a Pincher, then end it with a lift; pinch again and end it with a cancel; count the clicks',
    run: async () => {
      const f = await drawn('<button drawable type="button" style="all:revert;width:120px;height:44px">Next</button>', 200, 60);
      let clicks = 0; f.el.addEventListener('click', () => clicks++);
      const r = f.el.getBoundingClientRect(), p = new Pincher(f.el, null, false), here = (shape) => { const [px, py] = pointOf(shape); return shape.map(([x, y]) => [r.left + 60 + (x - px) * 40, r.top + 22 + (y - py) * 40]); };
      const first = p.update(here(PINCH)) === f.el; p.end('lift'); const afterLift = clicks;
      p.update(here(OPEN)); p.update(here(PINCH)); p.end('cancel');
      return need(first && afterLift === 1 && clicks === 1 && !p.pinch, `Pinch pressed the button: ${first}. Clicks after the lift: ${afterLift}. After a second pinch that was cancelled: ${clicks}.`);
    } },
  { name: 'The pinch test lets go only when the fingers part well apart', expect: 'pass', why: 'Run pinching() on the open hand, the pinched hand and a hand 62% of the way between, starting from both states',
    run: async () => {
      const mid = OPEN.map((p, i) => [p[0] + (PINCH[i][0] - p[0]) * 0.62, p[1] + (PINCH[i][1] - p[1]) * 0.62]);
      const r = [pinching(OPEN, false), pinching(PINCH, false), pinching(mid, false), pinching(mid, true)];
      return need(!r[0] && r[1] && !r[2] && r[3], `Open: ${r[0]}. Pinched: ${r[1]}. 62% of the way, from open: ${r[2]}; from pinched: ${r[3]}.`);
    } },
];
runTests($('tests'), tests);
