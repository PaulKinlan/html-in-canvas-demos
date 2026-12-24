// Hands in the air. A recipe on a tablet propped on a kitchen worktop. A hand seen by the camera hovers over it,
// casts its shadow on the screen, and a pinch over a control presses it, leaving a floury fingerprint on the
// glass. The press is made from script, so the page compares it with a tap.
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
/** An open right hand seen palm on, in units of its palm (wrist to the middle knuckle is 1), and a pinched one. */
const OPEN = [[0, 0], [-0.38, -0.18], [-0.66, -0.42], [-0.86, -0.66], [-1.02, -0.88], [-0.3, -0.92], [-0.36, -1.32], [-0.4, -1.58], [-0.42, -1.8], [0, -1], [0, -1.46], [0, -1.76], [0, -2], [0.26, -0.94], [0.3, -1.36], [0.32, -1.62], [0.33, -1.84], [0.5, -0.82], [0.6, -1.12], [0.66, -1.32], [0.7, -1.5]];
const PINCH = OPEN.map((p, i) => (i === 4 ? [-0.62, -1.18] : i === 8 ? [-0.58, -1.2] : i === 7 ? [-0.5, -1.36] : i === 3 ? [-0.8, -0.86] : p));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0));
/** The hand's size: the longer of its palm's length and its knuckles' width. A hand turned towards the camera
 *  keeps one of them. */
const handSize = (pts) => Math.max(dist(pts[0], pts[9]), dist(pts[5], pts[17]) * 1.25) || 1;
/** The gap between the thumb and first finger tips as a share of the hand's size. The size is measured in 3D
 *  when the tracker gives depth, so a tilted hand keeps it; the gap is measured flat, because the tracker's depth
 *  for two tips that hide each other is its least certain number. */
export const gapOf = (pts) => Math.hypot(pts[4][0] - pts[8][0], pts[4][1] - pts[8][1]) / handSize(pts);
/** Whether a hand is pinching, with a gap between the two thresholds so it doesn't flicker. MediaPipe gave 0.13
 *  to 0.17 for three photos of thumb and finger touching and about 1.0 for open hands. */
export function pinching(pts, was) { const g = gapOf(pts); return was ? g < 0.5 : g < 0.4; }
const name = (el) => el ? `${el.localName}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}` : 'nothing';
const control = (el) => { const c = el.closest('label, button, input, select, textarea, a') ?? el; return c.control ?? c; };
const pointOf = (pts) => [(pts[4][0] + pts[8][0]) / 2, (pts[4][1] + pts[8][1]) / 2];
// #endregion hand

// #region press
// One Pincher per drawn root. update() follows the hand each frame. A pinch clicks as the fingers meet, on what is
// between them then. Clicking on release lost most real pinches: the hand drifts while it holds a pinch, and in
// your tests it was often lowered out of view before opening (drifts of 174 and 289 px), so nothing was clicked.
// The fingers then have to open past the second threshold (0.5) before the next pinch counts.
class Pincher {
  pinch = false; pressed = null; start = null; run = 0; gap = 1; minGap = 1; log = []; aim = null; locked = false;
  constructor(root, { cover = null, focus = true, frames = 1 } = {}) { Object.assign(this, { root, cover, focus, frames }); }
  at(x, y) {
    if (this.cover) this.cover.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    if (this.cover) this.cover.style.pointerEvents = '';
    return el && this.root.contains(el) ? el : null;
  }
  send(el, type, x, y, buttons) { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 77, pointerType: 'pen', isPrimary: true, button: 0, buttons })); }
  /** Feed the hand's points (in client pixels) for one frame. Returns the element clicked on a new pinch, false
   *  for a pinch on nothing, null otherwise. */
  update(pts) {
    const now = pinching(pts, this.pinch);
    this.gap = gapOf(pts); if (this.pinch) this.minGap = Math.min(this.minGap, this.gap);
    // Aim lock: the hand moves as the fingers close, so the point is held from when they start to close (gap
    // under 0.65) and the click goes there. Opening past 0.75 without a pinch lets the aim follow the hand again.
    if (!this.pinch) {
      if (!this.locked || this.gap > 0.75) { this.aim = pointOf(pts); this.locked = false; }
      if (this.gap < 0.65) this.locked = true;
    }
    const p = this.aim;
    this.run = now === this.pinch ? 0 : this.run + 1;   // a change has to hold for `frames` frames
    if (this.run < this.frames) return null;
    this.run = 0; this.pinch = now;
    if (!now) { this.locked = false; this.#letGo('opened'); return null; }
    this.start = p; this.minGap = this.gap;
    const el = this.pressed = this.at(...p);
    if (!el) { this.note('nothing under the pinch', null); return false; }
    this.send(el, 'pointerdown', ...p, 1);
    if (this.focus) el.closest('input, textarea, button, select')?.focus({ preventScroll: true });
    this.send(el, 'pointerup', ...p, 0);
    control(el).click(); this.onpress?.(...p, el);
    this.note('clicked', el);
    return el;
  }
  /** The hand went away mid pinch. */
  end() { if (this.pinch) { this.pinch = false; this.#letGo('hand lost'); } this.run = 0; this.locked = false; this.aim = null; }
  #letGo(how) { this.pressed = null; this.onrelease?.(how); }
  note(what, el) { this.log.push({ what, on: name(el), gap: +this.gap.toFixed(2) }); this.onnote?.(this.log.at(-1)); }
}
const pincher = new Pincher(card, { cover });
// #endregion press

// #region sources
// The hand comes from MediaPipe's hand landmarker, run in a worker and loaded on a tap, or from a pretend hand
// that follows a finger or the mouse.
let worker = null, busy = false, video = null, mode = 'none', hand = null, lastSeen = 0, trackMs = 0, detected = 0, route = '', fresh = false, missed = 0;
async function useCamera() {
  say('Loading the hand tracker (about 21 MB the first time) and asking for the camera…');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video ??= Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    video.srcObject = stream; await video.play();
    if (!worker) {
      worker = new Worker(new URL('hand-worker.js', import.meta.url));
      await new Promise((ok, fail) => {
        worker.onmessage = (e) => { if (e.data.type === 'ready') { route = e.data.route; ok(); } else if (e.data.type === 'error') fail(new Error(e.data.message)); };
        worker.onerror = (e) => fail(new Error(e.message || 'the worker failed to load'));
        worker.postMessage({ type: 'init' });
      });
      worker.onmessage = onHand;
    }
    setMode('camera');
    // Frames go to the tracker as the camera makes them, not from the drawing loop: with the camera on, the scene
    // is drawn only when the tracker has a new hand, so the phone's GPU is left for the tracker.
    const tick = () => { if (mode !== 'camera') return; sendFrame(); video.requestVideoFrameCallback(tick); };
    video.requestVideoFrameCallback(tick);
    say(`Hand tracker ready (MediaPipe, ${route} route, in a worker). Hold a hand up to the camera and pinch your thumb and first finger over a button.`);
  } catch (e) { say(`The camera or the hand tracker didn't start (${e.name ?? 'Error'}: ${e.message}). The pretend hand still works.`); window.__gfx?.report?.('hands-in-air-start', String(e.message), {}); }
}
let raw = null;
// The tracker's points shake by a few pixels from frame to frame. A One Euro filter (Casiez, Roussel and Vogel,
// 2012) smooths them a lot when the hand is still and little when it moves fast, so aiming is steadier without
// the hand lagging behind a quick move. Coordinates are 0 to 1 across the camera's frame.
const euro = { minCutoff: 1.2, beta: 6, dCutoff: 1 }, alpha = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
let filt = null, filtAt = 0;
function smooth(lm, t) {
  const dt = (t - filtAt) / 1000; filtAt = t;
  if (!filt || dt <= 0 || dt > 0.5) { filt = lm.map((p) => ({ x: p.slice(), dx: [0, 0, 0] })); return lm; }
  return filt.map((f, i) => f.x.map((prev, k) => {
    const v = lm[i][k], d = (v - prev) / dt;
    f.dx[k] += alpha(euro.dCutoff, dt) * (d - f.dx[k]);
    return (f.x[k] = prev + alpha(euro.minCutoff + euro.beta * Math.abs(f.dx[k]), dt) * (v - prev));
  }));
}
let times = null;
function onHand(e) {
  if (e.data.type === 'route') { route = e.data.route; times = e.data.times; say(`Hand tracker ready (MediaPipe, ${route} route, in a worker). Hold a hand up to the camera and pinch your thumb and first finger over a button.`); window.__gfx?.report?.('hands-in-air-route', `The tracker kept the ${route} route (${Object.entries(times).map(([k, v]) => `${k} ${typeof v === 'number' ? `${v.toFixed(0)} ms` : v}`).join(', ')})`, { route, ...times }); return; }
  busy = false;
  if (e.data.type === 'error') { say(`The hand tracker stopped (${e.data.message}).`); window.__gfx?.report?.('hands-in-air-error', e.data.message, {}); return; }
  trackMs = trackMs * 0.85 + e.data.ms * 0.15; detected++;
  if (e.data.lm) { raw = smooth(e.data.lm, performance.now()); lastSeen = performance.now(); missed = 0; } else missed++;
  fresh = true;
  wake();
}
async function sendFrame() {
  if (busy || !worker || !video || video.readyState < 2) return;
  busy = true;
  try { const bitmap = await createImageBitmap(video); worker.postMessage({ type: 'frame', bitmap, ts: performance.now() }, [bitmap]); } catch { busy = false; }
}
/** The camera's points on the canvas: mirrored, so your hand moves the way you see it, and cover fitted. */
function cameraHand(W, H) {
  if (!raw) return null;
  const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh);
  return raw.map(([x, y, z]) => [W / 2 - (x - 0.5) * vw * s, H / 2 + (y - 0.5) * vh * s, -z * vw * s]);
}
// The pretend hand: it follows the pointer and pinches while the mouse is down, or when a finger holds still.
let fake = null, fakeDown = false;
function fakeHand(x, y, amount) {
  const palm = Math.min(canvas.clientWidth, 460) * 0.2, pts = OPEN.map((p, i) => [p[0] + (PINCH[i][0] - p[0]) * amount, p[1] + (PINCH[i][1] - p[1]) * amount]);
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
  pincher.end(t === 'pointerup' ? 'lift' : 'cancel');
  fakeDown = false; if (fake) fake.amount = 0; if (e.pointerType !== 'mouse') fake = null; wake();
});
cover.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { pincher.end('cancel'); fake = null; wake(); } });
function setMode(m) {
  pincher.end('cancel'); filt = null; mode = m; camStart = null; reported = false; cover.hidden = m !== 'pretend'; fake = null; hand = null; raw = null;
  pincher.frames = m === 'camera' ? 2 : 1;
  $('pretend').setAttribute('aria-pressed', String(m === 'pretend'));
  if (m !== 'camera' && video?.srcObject) { video.srcObject.getTracks().forEach((t) => t.stop()); video.srcObject = null; }
  wake();
}
// #endregion sources

// #region scene
// One full-screen shader draws the kitchen, the tablet and the recipe on it (through the inverse of the
// tablet's homography), the hand's shadow, the hand itself and the fingerprints.
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex, uCam; uniform vec2 uView, uCard; uniform mat3 uInv;
uniform vec2 uHand[21]; uniform float uShow, uRadius, uLift, uPinch, uNow, uCamOn;
uniform vec4 uPrints[8]; uniform vec2 uTips[2]; uniform vec3 uAim;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
const int BONES[42] = int[42](0,1, 1,2, 2,3, 3,4, 0,5, 5,6, 6,7, 7,8, 5,9, 9,10, 10,11, 11,12, 9,13, 13,14, 14,15, 15,16, 13,17, 0,17, 17,18, 18,19, 19,20);
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float cr(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
float tri(vec2 p, vec2 a, vec2 b, vec2 c) {
  float d = min(min(seg(p, a, b), seg(p, b, c)), seg(p, c, a));
  float s1 = cr(b - a, p - a), s2 = cr(c - b, p - b), s3 = cr(a - c, p - c);
  return ((s1 >= 0.0 && s2 >= 0.0 && s3 >= 0.0) || (s1 <= 0.0 && s2 <= 0.0 && s3 <= 0.0)) ? -d : d;
}
float handDist(vec2 p) {
  float d = 1e5;
  for (int i = 0; i < 21; i++) {
    int j = BONES[i * 2 + 1];
    float w = uRadius * (i < 4 ? 1.05 : 0.92) * (j % 4 == 0 ? 0.82 : 1.0);
    d = min(d, seg(p, uHand[BONES[i * 2]], uHand[j]) - w);
  }
  d = min(d, tri(p, uHand[0], uHand[5], uHand[9]) - uRadius * 0.7);
  d = min(d, tri(p, uHand[0], uHand[9], uHand[13]) - uRadius * 0.7);
  d = min(d, tri(p, uHand[0], uHand[13], uHand[17]) - uRadius * 0.7);
  d = min(d, tri(p, uHand[0], uHand[1], uHand[5]) - uRadius * 0.7);
  return d;
}
float box(vec2 p, vec2 lo, vec2 hi, float r) { vec2 c = (lo + hi) * 0.5, h = (hi - lo) * 0.5 - r; vec2 q = abs(p - c) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = vUv * uView;                                  // CSS pixels, y down
  vec3 q = uInv * vec3(p, 1.0); vec2 uv = q.xy / q.z;    // where this pixel is on the recipe, in its pixels
  float edgeY = uView.y * 0.5;
  vec3 c;
  // The wall: white tiles in a brick bond, glazed, with light from a window on the left.
  if (p.y < edgeY) {
    vec2 t = p / vec2(46.0, 23.0); t.x += 0.5 * mod(floor(t.y), 2.0);
    vec2 f = fract(t), id = floor(t);
    float grout = smoothstep(0.0, 0.05, min(f.x, 1.0 - f.x) * 2.0) * smoothstep(0.0, 0.1, min(f.y, 1.0 - f.y) * 2.0);
    float glaze = 0.93 + 0.05 * hash(id) + 0.06 * smoothstep(0.7, 0.0, abs(f.y - 0.3));
    c = mix(vec3(0.62, 0.6, 0.57), vec3(0.95, 0.94, 0.91) * glaze, grout);
    c *= 0.72 + 0.4 * (1.0 - p.x / uView.x) * (0.8 + 0.2 * p.y / edgeY);
    c *= 0.86 + 0.14 * smoothstep(edgeY, edgeY - 40.0, p.y) ;
  } else {
    // The worktop: oak seen at a slant, with flour spilled on it.
    float z = 1.0 / ((p.y - edgeY) / uView.y + 0.08), x = (p.x - uView.x * 0.5) / uView.y * z;
    vec2 w = vec2(x * 3.0, z * 0.9);
    float grain = fbm(vec2(w.x * 0.7, w.y * 9.0)) * 0.6 + 0.4 * sin(w.y * 40.0 + fbm(w * 3.0) * 6.0);
    c = mix(vec3(0.46, 0.3, 0.17), vec3(0.66, 0.47, 0.29), grain);
    float flour = smoothstep(0.62, 0.7, fbm(w * 1.6 + 3.0)) * 0.8 + smoothstep(0.93, 0.99, hash(floor(p * 0.7))) * 0.4;
    c = mix(c, vec3(0.93, 0.91, 0.87), flour * smoothstep(edgeY, edgeY + 30.0, p.y));
    c *= 0.75 + 0.35 * (1.0 - p.x / uView.x);
    c *= mix(0.55, 1.0, smoothstep(edgeY, edgeY + 18.0, p.y));  // the shadow line under the wall
  }
  // The tablet: its shadow on the worktop, the bezel, then the screen.
  float bez = 22.0, rad = 26.0;
  float dt = box(uv, vec2(-bez), uCard + bez, rad);
  float shadowD = box(uv + vec2(-18.0, -26.0), vec2(-bez), uCard + bez, rad);
  c *= 1.0 - 0.55 * (1.0 - smoothstep(-10.0, 60.0, shadowD)) * step(edgeY, p.y + 200.0);
  if (dt < 0.0) {
    float rim = smoothstep(-3.0, 0.0, dt);
    vec3 body = mix(vec3(0.07, 0.07, 0.08), vec3(0.34, 0.34, 0.36), rim) + 0.05 * (1.0 - uv.y / uCard.y);
    c = body;
    float ds = box(uv, vec2(0), uCard, 8.0);
    if (ds < 0.0) {
      vec4 page = texture(uTex, clamp(uv / uCard, 0.0, 1.0));
      vec3 s = page.rgb + (1.0 - page.a) * vec3(0.98, 0.96, 0.92);
      // Floury fingerprints left on the glass by each press.
      for (int i = 0; i < 8; i++) {
        float age = uNow - uPrints[i].z; if (uPrints[i].w <= 0.0 || age < 0.0) continue;
        vec2 o = (uv - uPrints[i].xy) * vec2(1.0, 0.82); float r = length(o);
        float ridge = 0.5 + 0.5 * sin(r * 2.4 + 3.0 * noise(o * 0.25 + uPrints[i].w * 17.0));
        float m = (1.0 - smoothstep(8.0, 14.0, r)) * ridge * (0.55 + 0.45 * noise(o * 0.6 + uPrints[i].w * 5.0)) * min(1.0, age * 6.0);
        s = mix(s, s * 0.8, m * 0.6) + vec3(0.22) * m * smoothstep(0.6, 0.9, noise(o * 1.3 + 7.0));   // a greasy print, dusted with flour
      }
      // The glass: a sheen from the window, darker towards the bottom.
      s += vec3(0.07) * smoothstep(0.35, 0.0, abs(uv.x / uCard.x + uv.y / uCard.y * 0.6 - 0.45));
      c = s * (0.97 - 0.06 * uv.y / uCard.y);
    }
  }
  // The camera's view, small, in the top right, with the points it found.
  if (uCamOn > 0.5) {
    vec2 lo = vec2(uView.x - 112.0, 12.0), hi = lo + vec2(100.0, 75.0);
    float d = box(p, lo, hi, 10.0);
    if (d < 1.5) {
      vec2 cu = (p - lo) / (hi - lo);
      vec3 cam = texture(uCam, vec2(1.0 - cu.x, cu.y)).rgb;
      c = mix(c, d < -1.5 ? cam * 0.9 : vec3(1), smoothstep(1.5, 0.0, d));
      for (int i = 0; i < 21; i++) { vec2 h = lo + uHand[i] / uView * (hi - lo); c = mix(c, vec3(1.0, 0.75, 0.2), (1.0 - smoothstep(1.0, 2.0, length(p - h))) * uShow); }
    }
  }
  if (uShow > 0.001) {
    // The hand's shadow falls down and right, further and softer the higher the hand is held.
    float lift = uLift;
    vec2 off = vec2(0.55, 0.9) * (8.0 + lift * 40.0);
    float blur = 2.0 + lift * 10.0, ds = handDist(p - off);
    c *= 1.0 - (1.0 - smoothstep(-blur, blur, ds)) * (0.5 - lift * 0.18) * uShow;
    // The hand: a little flour-dusted and see-through, with a bright rim, so you can see what is under it.
    float d = handDist(p);
    float inside = 1.0 - smoothstep(-1.0, 1.0, d), rim = (1.0 - smoothstep(0.0, 2.0, abs(d + 2.0))) * inside;
    float dust = smoothstep(0.82, 0.95, hash(floor(p / 1.5))) * smoothstep(-uRadius, 0.0, d);
    vec3 skin = vec3(0.92, 0.72, 0.6);
    c = mix(c, mix(c, skin, 0.42) + dust * 0.35, inside * uShow);
    c = mix(c, vec3(1.0, 0.96, 0.9), rim * 0.75 * uShow);
    // The two fingertips that pinch, glowing, and a bridge between them as they close.
    vec2 a = uTips[0], b = uTips[1];
    float glow = exp(-pow(length(p - a) / 7.0, 2.0)) + exp(-pow(length(p - b) / 7.0, 2.0));
    vec3 tip = mix(vec3(1.0, 0.7, 0.2), vec3(0.95, 0.25, 0.12), step(0.99, uPinch));
    float bridge = (1.0 - smoothstep(1.5, 3.5, seg(p, a, b))) * smoothstep(0.4, 0.9, uPinch);
    c = mix(c, tip, clamp(glow * 0.9 + bridge * 0.8, 0.0, 1.0) * uShow);
  }
  // Where a pinch will land: a thin ring that follows the hand, a thicker one once the aim is held as the fingers
  // close, a filled dot while pinched.
  if (uAim.z > 0.0) {
    float r = length(p - uAim.xy), rad = uAim.z > 2.5 ? 0.0 : 11.0, w = uAim.z > 1.5 ? 2.6 : 1.3;
    float ring = uAim.z > 2.5 ? 1.0 - smoothstep(4.0, 6.0, r) : 1.0 - smoothstep(w - 0.8, w + 0.8, abs(r - rad));
    c = mix(c, uAim.z > 1.5 ? vec3(0.95, 0.3, 0.12) : vec3(1.0), ring * 0.9 * uShow);
  }
  vec2 v = vUv - 0.5; c *= 1.0 - 0.35 * dot(v, v);
  outColor = vec4(pow(c, vec3(0.95)), 1);
}`;
// #endregion scene

// #region tablet
// The recipe sits on a tablet leaning back on the worktop: a homography from the recipe's pixels to the screen.
// The same matrix draws it (inverted, in the shader) and is its hit box.
function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [x, y] = from[i], [u, v] = to[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  return [...b.map((v, i) => v / A[i][i]), 1];
}
const apply = (M, x, y) => { const w = M[6] * x + M[7] * y + M[8]; return [(M[0] * x + M[1] * y + M[2]) / w, (M[3] * x + M[4] * y + M[5]) / w]; };
function tablet(W, H) {
  const cw = card.offsetWidth, ch = card.offsetHeight, tw = Math.min(W * 0.8, H * 0.6), th = tw * ch / cw * 0.9, cx = W * 0.5, bottom = H * 0.92, inset = tw * 0.055;
  const quad = [[cx - tw / 2 + inset, bottom - th], [cx + tw / 2 - inset, bottom - th], [cx + tw / 2, bottom], [cx - tw / 2, bottom]];
  const rect = [[0, 0], [cw, 0], [cw, ch], [0, ch]];
  return { M: homography(rect, quad), inv: homography(quad, rect), cw, ch };
}
const asDOM = (M) => new DOMMatrix([M[0], M[3], 0, M[6], M[1], M[4], 0, M[7], 0, 0, 1, 0, M[2], M[5], 0, M[8]]);
// #endregion tablet

// #region draw
let stage = null, camTex = null, visible = false, queued = false, placed = '', show = 0, amount = 0, last = 0, draws = 0, camStart = null, reported = false, T = null;
const prints = new Float32Array(32); let printAt = 0;
pincher.onpress = (x, y) => {                          // a floury fingerprint where the press landed
  const b = canvas.getBoundingClientRect(), [u, v] = apply(T.inv, x - b.left, y - b.top);
  prints.set([u, v, performance.now() / 1000, 0.1 + Math.random()], printAt * 4); printAt = (printAt + 1) % 8;
};
// What the pinch test sees, on the page and in the site's reports: the gap between the fingertips as a share of
// the hand's size, the two thresholds, and what each pinch ended as. Numbers only; no picture leaves the page.
let said = '', shownAt = 0, sent = 0;
function readout(live) {
  const now = performance.now(); if (now - shownAt < 100) return; shownAt = now;
  const last = pincher.log.length && { what: pincher.log.slice(-3).map((l) => `${l.on}: ${l.what}`).reverse().join(' / ') };
  state.textContent = live
    ? `Gap ${pincher.gap.toFixed(2)} (pinch under 0.4, open over 0.5) · ${pincher.pinch ? `clicked ${name(pincher.pressed)}, open your fingers to pinch again` : 'ready to pinch'} · tracker ${route} ${trackMs.toFixed(0)} ms${last ? ` · last pinches: ${last.what}` : ''}`
    : `No hand in view${last ? ` · last pinches: ${last.what}` : ''}.`;
}
pincher.onnote = (n) => {
  if (mode !== 'camera' || sent >= 12) return; sent++;
  window.__gfx?.report?.('hands-in-air-pinch', `A pinch on ${n.on}: ${n.what} (gap ${n.gap})`, { ...n, trackMs, route, n: sent });
};
function wake() { if (!visible || queued || !stage) return; queued = true; requestAnimationFrame(() => { queued = false; canvas.requestPaint(); }); }
function draw(e) {
  if (!stage || stage.lost) return;
  if (!stage.has(card) || !e.changedElements || e.changedElements.includes(card)) {
    try { stage.upload(card); } catch (err) { if (!/paint record/.test(err.message)) throw err; wake(); return; }
  }
  const W = canvas.clientWidth, H = canvas.clientHeight, now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  T = tablet(W, H);
  if (mode === 'camera') { hand = cameraHand(W, H); draws++; }
  if (mode === 'pretend' && fake) {
    if (fake.touch && now - fake.since > 350) fake.amount = Math.min(1, fake.amount + dt * 8);
    if (!fake.touch) fake.amount = fakeDown ? 1 : 0;
    hand = fakeHand(fake.x, fake.y, fake.amount); lastSeen = now;
  } else if (mode === 'pretend') hand = null;
  // With the camera the hand counts as gone after two frames from the tracker with no hand in them, however long
  // its frames take. Timing it out at a fixed 400 ms cancelled every pinch on a tracker slower than that.
  const live = hand && (mode === 'camera' ? missed < 2 && now - lastSeen < Math.max(400, trackMs * 3) : now - lastSeen < 400);
  show += ((live ? 1 : 0) - show) * (dt ? 1 - Math.exp(-dt * 10) : 1);
  let lift = 0.6, size = 60;
  if (hand) {
    const b = canvas.getBoundingClientRect();
    size = handSize(hand.map(([x, y]) => [x, y]));
    lift = Math.max(0, Math.min(1, 1.6 - size / (Math.min(W, 460) * 0.22)));   // a bigger hand is nearer the screen
    // The pinch test runs once per tracker frame with the camera (the two-frame hold is two of its frames), and
    // once per drawn frame for the pretend hand.
    if (live && (mode !== 'camera' || fresh)) {
      fresh = false;
      const el = pincher.update(hand.map(([x, y, z]) => [b.left + x, b.top + y, z]));
      if (el !== null) said = el ? `Pinched on ${name(el)}.` : 'Pinched on nothing.';
    } else if (!live) pincher.end();                   // the camera lost the hand mid pinch
    amount = pincher.pinch ? 1 : Math.max(0, Math.min(0.95, (0.95 - gapOf(hand)) / 0.55));
  }
  if (!stage.begin([0, 0, 0, 1])) return;
  const gl = stage.gl, flat = new Float32Array(42);
  (hand ?? []).forEach((p, i) => { flat[i * 2] = p[0]; flat[i * 2 + 1] = p[1]; });
  if (mode === 'camera' && video?.readyState >= 2) {
    camTex ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, camTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  }
  const I = T.inv;
  stage.quad(card, ElementGL.rect(canvas, 0, 0, W, H), (g, u) => {
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, camTex); g.uniform1i(u('uCam'), 1); g.activeTexture(g.TEXTURE0);
    g.uniform2f(u('uView'), W, H); g.uniform2f(u('uCard'), T.cw, T.ch); g.uniformMatrix3fv(u('uInv'), false, [I[0], I[3], I[6], I[1], I[4], I[7], I[2], I[5], I[8]]);
    g.uniform2fv(u('uHand'), flat); g.uniform1f(u('uShow'), hand ? show : 0); g.uniform1f(u('uRadius'), size * 0.13);
    g.uniform1f(u('uLift'), lift); g.uniform1f(u('uPinch'), amount); g.uniform1f(u('uNow'), now / 1000); g.uniform1f(u('uCamOn'), mode === 'camera' ? 1 : 0);
    g.uniform4fv(u('uPrints'), prints); g.uniform2fv(u('uTips'), hand ? [hand[4][0], hand[4][1], hand[8][0], hand[8][1]] : [0, 0, 0, 0]);
    const aim = hand && pincher.aim, cb = canvas.getBoundingClientRect();
    g.uniform3f(u('uAim'), aim ? aim[0] - cb.left : 0, aim ? aim[1] - cb.top : 0, aim ? (pincher.pinch ? 3 : pincher.locked ? 2 : 1) : 0);
  });
  const key = `${W}x${H}/${canvas.width}/${T.cw}x${T.ch}`;
  if (key !== placed) { placed = key; const q = geometryUnit(canvas, card, T.cw); canvas.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(q, q).multiply(asDOM(T.M)) }); card.toggleAttribute('data-hit'); }
  const printing = [...Array(8).keys()].some((i) => prints[i * 4 + 3] > 0 && now / 1000 - prints[i * 4 + 2] < 0.3);
  if (mode === 'camera' && !camStart) camStart = { t: now, draws, detected };
  if (mode === 'camera' && !reported && now - camStart.t > 5000) {
    reported = true;
    const s = (now - camStart.t) / 1000, fps = (draws - camStart.draws) / s, hz = (detected - camStart.detected) / s;
    window.__gfx?.report?.('hands-in-air-perf', `${hz.toFixed(0)} hands a second from the tracker (${route}, in a worker, ${trackMs.toFixed(0)} ms each), ${fps.toFixed(0)} pictures a second`, { w: canvas.width, h: canvas.height, fps, hz, trackMs, detected, route, video: video ? `${video.videoWidth}x${video.videoHeight}` : '' });
  }
  if ((mode === 'pretend' && fake) || (show > 0.01 && show < 0.99) || printing) wake();   // with the camera, the tracker's next hand wakes it
  else last = 0;
  if (mode === 'camera') readout(live);
  else if (said) state.textContent = said;
}
// #endregion draw

// #region run
function plain(note) { canvas.replaceWith(card); card.classList.add('plain'); say(note); stage = null; }
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so here is the recipe on its own.');
else try {
  stage = new ElementGL(canvas, { fragment: FRAG, onLost: () => { camTex = null; say('The WebGL context was lost. Waiting for the browser to give it back.'); }, onRestored: () => { placed = ''; } });
  canvas.addEventListener('paint', (e) => { try { draw(e); } catch (err) { plain(`The page didn't draw (${err.message}).`); window.__gfx?.report?.('hands-in-air-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => { placed = ''; canvas.requestPaint(); }).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}).`); }
$('camera').addEventListener('click', useCamera);
$('pretend').addEventListener('click', () => setMode(mode === 'pretend' ? 'none' : 'pretend'));
$('wipe').addEventListener('click', () => { prints.fill(0); wake(); canvas.requestPaint?.(); });
// #endregion run

// #region recipe
// The recipe: steps, a timer and the ingredients ticked off as you go.
const STEPS = ['Warm the milk with the cinnamon stick until it steams. Don\'t let it boil.', 'Whisk the egg yolks and sugar until pale, about two minutes.', 'Pour the warm milk onto the yolks slowly, whisking all the time.', 'Back in the pan, stir over a low heat until it coats the spoon.', 'Strain, add the vanilla, and chill for an hour.'];
let step = 0, timer = 0, tick = null;
const stepText = card.querySelector('.step-text'), stepNo = card.querySelector('.step-no'), dots = [...card.querySelectorAll('.dot')], clock = card.querySelector('.clock'), timerBtn = card.querySelector('.timer');
function showStep() { stepText.textContent = STEPS[step]; stepNo.textContent = `Step ${step + 1} of ${STEPS.length}`; dots.forEach((d, i) => d.classList.toggle('on', i <= step)); }
card.querySelector('.next').addEventListener('click', () => { step = Math.min(STEPS.length - 1, step + 1); showStep(); });
card.querySelector('.back').addEventListener('click', () => { step = Math.max(0, step - 1); showStep(); });
timerBtn.addEventListener('click', () => {
  if (tick) { clearInterval(tick); tick = null; timerBtn.textContent = 'Start'; return; }
  timer = 120; timerBtn.textContent = 'Stop';
  const show = () => { clock.textContent = `${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}`; };
  show(); tick = setInterval(() => { timer--; show(); if (timer <= 0) { clearInterval(tick); tick = null; timerBtn.textContent = 'Start'; clock.textContent = 'Done'; } }, 1000);
});
showStep();
// #endregion recipe

window.__hands = { pincher, pinching, fakeHand, setMode, get mode() { return mode; }, get stats() { return { detected, trackMs, route }; }, get tablet() { return T; }, apply };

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
  { name: 'A pinch clicks once as the fingers meet, however the hand moves before it opens', expect: 'pass', why: 'Pinch a pretend hand over a drawn button and count clicks: at once, after the held pinch moves 125 px off it, after the fingers half open and close again, and after they open fully and pinch again',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px"><button type="button" style="all:revert;width:120px;height:44px">Next</button><p style="margin:0;height:60px">Below</p></div>', 200, 110);
      const btn = f.el.querySelector('button'); let clicks = 0; btn.addEventListener('click', () => clicks++);
      const r = btn.getBoundingClientRect(), p = new Pincher(f.el, { focus: false });
      const mid = OPEN.map((q, i) => [q[0] + (PINCH[i][0] - q[0]) * 0.62, q[1] + (PINCH[i][1] - q[1]) * 0.62]);
      const here = (shape, dy = 0) => { const [px, py] = pointOf(shape); return shape.map(([x, y]) => [r.left + 60 + (x - px) * 40, r.top + 22 + dy + (y - py) * 40]); };
      const got = [];
      p.update(here(PINCH)); got.push(clicks);
      p.update(here(PINCH, 125)); p.update(here(OPEN, 125)); got.push(clicks);
      p.update(here(PINCH)); p.update(here(mid)); p.update(here(PINCH)); got.push(clicks);
      p.update(here(OPEN)); p.update(here(PINCH)); got.push(clicks);
      return need(got.join() === '1,1,2,3', `Clicks at the pinch: ${got[0]}. After moving the held pinch 125 px off and opening: ${got[1]}. After a new pinch, half opening and closing again: ${got[2]} (2 expected: the half open doesn't count). After opening fully and pinching again: ${got[3]}.`);
    } },
  { name: 'A pinch clicks where the fingers started to close, even if the hand moves as they close', expect: 'pass', why: 'Hold an open hand over a drawn button, start closing the fingers there, then finish the pinch 50 px lower, over the line below the button',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px"><button type="button" style="all:revert;width:120px;height:44px">Next</button><p class="below" style="margin:0;height:80px">Below</p></div>', 200, 130);
      const btn = f.el.querySelector('button'); let clicks = 0; btn.addEventListener('click', () => clicks++);
      const r = btn.getBoundingClientRect(), p = new Pincher(f.el, { focus: false });
      const mid = OPEN.map((q, i) => [q[0] + (PINCH[i][0] - q[0]) * 0.62, q[1] + (PINCH[i][1] - q[1]) * 0.62]);
      const here = (shape, dy = 0) => { const [px, py] = pointOf(shape); return shape.map(([x, y]) => [r.left + 60 + (x - px) * 40, r.top + 22 + dy + (y - py) * 40]); };
      p.update(here(OPEN)); p.update(here(mid)); const lockedAt = p.locked;
      const el = p.update(here(PINCH, 50));
      return need(clicks === 1 && el === btn, `Aim held as the fingers began to close: ${lockedAt}. The pinch, finished 50 px lower, clicked ${name(el || null)}; the button's clicks: ${clicks}.`);
    } },
  { name: 'A click from a pinch moves the recipe on a step and redraws it', expect: 'pass', why: 'Pinch over a copy of the recipe\'s Next button wired the same way, and check the step text and that the next paint event names the button',
    run: async () => {
      const f = await drawn('<div drawable style="width:220px;font:15px system-ui"><p class="n">Step 1 of 5</p><button type="button" style="all:revert;width:120px;height:44px">Next</button></div>', 220, 100);
      const btn = f.el.querySelector('button'), n = f.el.querySelector('.n'); let step = 1;
      btn.addEventListener('click', () => { step++; n.textContent = `Step ${step} of 5`; });
      const r = btn.getBoundingClientRect(), p = new Pincher(f.el, { focus: false });
      const [px, py] = pointOf(PINCH), at = PINCH.map(([x, y]) => [r.left + 60 + (x - px) * 40, r.top + 22 + (y - py) * 40]);
      const named = (await namedBy(f, () => p.update(at)) ?? []).map(name);
      return need(n.textContent === 'Step 2 of 5' && named.length > 0, `Text after the pinch: ${n.textContent}. The next paint event named: ${named.join(', ') || 'nothing'}.`);
    } },
  { name: 'The pinch test lets go only when the fingers part well apart', expect: 'pass', why: 'Run pinching() on the open hand, the pinched hand and a hand 62% of the way between, starting from both states',
    run: async () => {
      const mid = OPEN.map((p, i) => [p[0] + (PINCH[i][0] - p[0]) * 0.62, p[1] + (PINCH[i][1] - p[1]) * 0.62]);
      const r = [pinching(OPEN, false), pinching(PINCH, false), pinching(mid, false), pinching(mid, true)];
      return need(!r[0] && r[1] && !r[2] && r[3], `Open: ${r[0]}. Pinched: ${r[1]}. 62% of the way, from open: ${r[2]}; from pinched: ${r[3]}.`);
    } },
];
runTests($('tests'), tests);
