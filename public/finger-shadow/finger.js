import {
  banner,
  supported as supported2d,
  runTests,
  testStage,
  nextPaint,
  stillDrawn,
  inkFraction,
} from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';

banner();

const stageWrap = document.getElementById('fs-stage');
const viewportEl = document.getElementById('fs-viewport');
const canvas = document.getElementById('fs-canvas');
const cardEl = document.getElementById('fs-card');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('fs-hud');
const noticeEl = document.getElementById('fs-notice');
const pillEl = document.getElementById('fs-pill');
const badgeEl = document.getElementById('fs-badge');
const reducedChk = document.getElementById('chk-reduced');
const padEls = Array.from(cardEl.querySelectorAll('.fs-pad'));
const lightSel = document.getElementById('fs-light');
const softChk = document.getElementById('chk-soft');
const aoChk = document.getElementById('chk-ao');
const padsChk = document.getElementById('chk-pads');
const chipEls = [softChk, aoChk, padsChk].map((input) => input.closest('.fs-chip'));
const hoverRng = document.getElementById('rng-hover');
const travelRng = document.getElementById('rng-travel');
const hoverOut = document.getElementById('out-hover');
const travelOut = document.getElementById('out-travel');
const sliderEls = [hoverRng, travelRng].map((input) => input.closest('.fs-slider'));
const touchBtn = document.getElementById('btn-touch');
const resetBtn = document.getElementById('btn-reset');
const testsBody = document.getElementById('tests');

// Read .matches once and then follow change events (with a slow poll as a
// backstop). Blink skips the change event for a MediaQueryList whose .matches
// was read after the media changed but before the event was due.
const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
let prefersReduced = Boolean(reducedQuery.matches);
if (prefersReduced) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || prefersReduced;

const MAX_RECTS = 16;
const HOVER_RANGE = 120; // px above the surface at 100% hover
const R_TIP = 10;
const R_BASE = 15;
const FINGER_LEN = 175;
const FINGER_RISE = 100;
const CLEAR = [0.9, 0.88, 0.84, 1];

const LIGHTS = {
  window: { label: 'window light', az: [-0.6, -0.8], el: 50 },
  low: { label: 'low sun', az: [-0.95, -0.3], el: 26 },
  lamp: { label: 'overhead lamp', az: [-0.3, -0.95], el: 72 },
};

function lightVector(key) {
  const L = LIGHTS[key] ?? LIGHTS.window;
  const el = (L.el * Math.PI) / 180;
  const n = Math.hypot(L.az[0], L.az[1]) || 1;
  return [(L.az[0] / n) * Math.cos(el), (L.az[1] / n) * Math.cos(el), Math.sin(el)];
}

// #region shadow-shader
const FINGER_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec4 uElevRects[${MAX_RECTS}];  // x, y, w, h in card px
uniform float uElevH[${MAX_RECTS}];     // height above the surface, px
uniform float uElevR[${MAX_RECTS}];     // corner radius, px
uniform int uElevCount;
uniform vec3 uTip;        // finger tip centre (card px, z up)
uniform vec3 uBase;       // finger base centre
uniform vec2 uRadii;      // tip and base radius
uniform vec3 uLight;      // unit vector towards the light (x right, y down, z up)
uniform float uCone;      // tan of the light cone's half angle
uniform float uAmbient;   // 1 = ambient occlusion on
uniform float uBlocks;    // 1 = raised controls cast shadows

out vec4 outColor;

float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

float sdRoundRect(vec2 p, vec4 r, float rad) {
  vec2 hs = max(r.zw * 0.5, vec2(0.5));
  float k = min(rad, min(hs.x, hs.y));
  vec2 q = abs(p - (r.xy + hs)) - hs + k;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - k;
}

// Signed coverage of a cone of half-width w by an edge at signed distance d,
// mapped 0 (fully blocked) to 1 (fully open). The penumbra is centred on the
// geometric edge, as it is for a real area light.
float coneOpen(float d, float w) {
  return smoothstep(0.0, 1.0, clamp(0.5 + 0.5 * d / max(w, 0.35), 0.0, 1.0));
}

// Visibility of the light from P past the finger: a round cone from tip to base.
// The ray towards the light is tested against spheres along the capsule at the
// point of closest approach and its neighbours, and at the tip.
float sphereOpen(vec3 P, vec3 C, float r) {
  vec3 oc = C - P;
  float t = dot(oc, uLight);
  if (t <= 0.0) return 1.0;
  float d = length(oc - uLight * t) - r;
  // An edge model alone would keep a full umbra however high the finger is.
  // Once the cone is wider than the sphere, the sphere can block at most the
  // share of the cone it covers, so the core lightens as the finger lifts.
  float w = max(uCone * t, 0.35);
  float cover = min(1.0, (r * r) / (w * w));
  return 1.0 - (1.0 - coneOpen(d, w)) * cover;
}

float capsuleOpen(vec3 P) {
  vec3 ba = uBase - uTip;
  vec3 oa = P - uTip;
  float a = max(dot(ba, ba), 1e-4);
  float b = dot(ba, uLight);
  float c = dot(oa, ba);
  float e = dot(oa, uLight);
  float den = max(a - b * b, 1e-4);
  float s = clamp((c - b * e) / den, 0.0, 1.0);
  float t = max(b * s - e, 0.0);
  s = clamp((c + b * t) / a, 0.0, 1.0);
  float vis = 1.0;
  for (int k = -1; k <= 1; k++) {
    float sk = clamp(s + float(k) * 0.07, 0.0, 1.0);
    vis = min(vis, sphereOpen(P, uTip + ba * sk, mix(uRadii.x, uRadii.y, sk)));
  }
  vis = min(vis, sphereOpen(P, uTip, uRadii.x));
  return vis;
}

// Sky light blocked by the finger: the solid angle of the nearest sphere on the
// capsule, weighted by how far above the receiver it is. It darkens a soft
// blob under the tip that tightens and deepens as the finger comes down.
float capsuleAO(vec3 P) {
  vec3 ba = uBase - uTip;
  float s = clamp(dot(P - uTip, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  vec3 C = uTip + ba * s;
  float r = mix(uRadii.x, uRadii.y, s);
  vec3 dv = C - P;
  float d2 = max(dot(dv, dv), r * r);
  float up = clamp(dv.z / sqrt(d2), 0.0, 1.0);
  return 1.0 - 0.8 * (r * r / d2) * up;
}

void main() {
  vec4 tex = texture(uTex, vUv);
  vec2 sz = max(uSize, vec2(1.0));
  vec2 p = vUv * sz;

  // Height map: the top of the tallest control under this pixel, or the surface.
  float hp = 0.0;
  float edgeAO = 1.0;
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uElevCount) break;
    float d = sdRoundRect(p, uElevRects[i], uElevR[i]);
    if (d < 0.0) hp = max(hp, uElevH[i]);
    else {
      // Contact darkening at the foot of each raised control.
      float rise = uElevH[i];
      edgeAO = min(edgeAO, 1.0 - 0.22 * rise / (rise + d * 2.2 + 1e-3));
    }
  }
  vec3 P = vec3(p, hp + 0.05);

  // Cone trace towards the light through the raised controls.
  float blocks = 1.0;
  if (uBlocks > 0.5) {
    float horiz = max(length(uLight.xy), 1e-3);
    float lz = max(uLight.z, 0.05);
    for (int i = 0; i < ${MAX_RECTS}; i++) {
      if (i >= uElevCount) break;
      float rise = uElevH[i] - P.z;
      if (rise <= 0.25) continue;
      float tEnd = rise / lz;
      float reach = tEnd * horiz + uCone * tEnd * 2.0 + 2.0;
      if (sdRoundRect(P.xy, uElevRects[i], uElevR[i]) > reach) continue;
      float tMax = tEnd * (1.0 + 2.5 * uCone) + 1.5;
      for (int k = 1; k <= 8; k++) {
        float t = tMax * float(k) / 8.0;
        vec3 q = P + uLight * t;
        float d2 = sdRoundRect(q.xy, uElevRects[i], uElevR[i]);
        float dz = q.z - uElevH[i];
        float e = length(max(vec2(d2, dz), 0.0)) + min(max(d2, dz), 0.0);
        blocks = min(blocks, coneOpen(e, uCone * t));
      }
    }
  }

  float finger = capsuleOpen(P);
  float key = min(blocks, finger);
  float ao = uAmbient > 0.5 ? capsuleAO(P) * edgeAO : 1.0;

  // Matte warm surface with a fine grain, then the controls on top of it.
  vec3 surface = vec3(0.905, 0.886, 0.851) + (hash21(floor(p * 1.5)) - 0.5) * 0.014;
  surface *= 1.0 - 0.05 * length(vUv - vec2(0.45, 0.35));
  // texElementSubImage2D() gives straight alpha.
  vec3 albedo = mix(surface, tex.rgb, tex.a);

  float light = 0.36 * ao + 0.64 * key * mix(1.0, ao, 0.35);
  vec3 tint = vec3(0.28, 0.31, 0.40);
  vec3 col = albedo * mix(tint, vec3(1.0), clamp(light, 0.0, 1.0));
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
// #endregion shadow-shader

class Tween {
  constructor(v) { this.from = v; this.to = v; this.t0 = 0; this.dur = 0; }
  value(now = performance.now()) {
    if (!this.dur) return this.to;
    const k = Math.min(1, Math.max(0, (now - this.t0) / this.dur));
    const e = 1 - (1 - k) ** 3;
    return this.from + (this.to - this.from) * e;
  }
  set(to, dur, now = performance.now()) {
    if (to === this.to) return;
    this.from = this.value(now);
    this.to = to;
    this.t0 = now;
    this.dur = isReduced() ? 0 : dur;
  }
  snap() { this.from = this.to; this.dur = 0; }
  active(now = performance.now()) { return this.dur > 0 && now - this.t0 < this.dur; }
}

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  cardW: 0,
  cardH: 0,
  rects: new Float32Array(MAX_RECTS * 4),
  heights: new Float32Array(MAX_RECTS),
  radii: new Float32Array(MAX_RECTS),
  count: 0,
  tipX: 0,
  tipY: 0,
  userMoved: false,
  dirX: 0.5,
  dirY: 0.87,
  hover: new Tween(Number(hoverRng.value) / 100),
  ground: new Tween(0),
  pressure: 0,
  pressing: false,
  contactLock: false,
  uploads: 0,
  paints: 0,
  draws: 0,
  lastUpload: null,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
};

// #region elevation-map
// One entry per raised control: the element, its height in px and corner radius.
// Pads are the tallest and sink when latched; the travel slider sets pad height.
const padTravel = () => 4 + (Number(travelRng.value) / 100) * 20;
const padTweens = padEls.map((pad) => new Tween(pad.getAttribute('aria-pressed') === 'true' ? 4 : padTravel()));
const raised = [
  ...padEls.map((el, i) => ({ el, h: () => padTweens[i].value(), r: 10 })),
  { el: lightSel, h: () => 9, r: 8 },
  ...chipEls.map((el) => ({ el, h: () => 5, r: 19 })),
  ...sliderEls.map((el) => ({ el, h: () => 4, r: 10 })),
  { el: hoverRng, h: () => 8, r: 6 },
  { el: travelRng, h: () => 8, r: 6 },
  { el: touchBtn, h: () => 12, r: 8 },
  { el: resetBtn, h: () => 12, r: 8 },
];

// offsetLeft/offsetTop ignore transforms, so this is the control's place in the
// form's own untransformed layout, the same space as the shader's vUv * uSize.
function rectIn(el, root = cardEl) {
  let x = 0;
  let y = 0;
  let node = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

let rectBoxes = [];
function collectRects() {
  rectBoxes = raised.slice(0, MAX_RECTS).map((r) => rectIn(r.el));
  rectBoxes.forEach((b, i) => state.rects.set([b.x, b.y, b.w, b.h], i * 4));
  state.count = rectBoxes.length;
}

function sampleHeights(now) {
  raised.slice(0, MAX_RECTS).forEach((r, i) => {
    state.heights[i] = r.h(now);
    state.radii[i] = r.r;
  });
}

function sdRoundRect(px, py, b, rad) {
  const hx = Math.max(b.w / 2, 0.5);
  const hy = Math.max(b.h / 2, 0.5);
  const k = Math.min(rad, hx, hy);
  const qx = Math.abs(px - (b.x + hx)) - hx + k;
  const qy = Math.abs(py - (b.y + hy)) - hy + k;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - k;
}

// The height of the surface under the tip, so the finger lands on a pad's top.
function groundAt(x, y) {
  let h = 0;
  rectBoxes.forEach((b, i) => {
    if (sdRoundRect(x, y, b, raised[i].r) < 0) h = Math.max(h, state.heights[i]);
  });
  return h;
}
// #endregion elevation-map

let stage = null;
let ctx2d = null;

function enterPlainFallback(reason) {
  state.backend = 'plain';
  stopLoop();
  if (stage) {
    stage.dispose();
    stage = null;
  }
  stageWrap.classList.add('is-plain');
  if (cardEl.parentElement !== plainHost) plainHost.append(cardEl);
  noticeEl.hidden = false;
  noticeEl.textContent = reason;
  hudEl.textContent = 'Plain HTML panel active.';
}

// #region hit-sync
let lastGeoKey = '';

function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 352;
  const h = canvas.clientHeight || viewportEl.clientHeight || 510;
  if (w === state.cardW && h === state.cardH && cardEl.style.getPropertyValue('--card-w')) return false;
  state.cardW = w;
  state.cardH = h;
  cardEl.style.setProperty('--card-w', `${w}px`);
  cardEl.style.setProperty('--card-h', `${h}px`);
  lastGeoKey = '';
  if (state.backend !== 'plain') canvas.requestPaint?.();
  return true;
}

function syncCardGeometry() {
  if (!('updateElementGeometry' in HTMLCanvasElement.prototype) || !canvas.contains(cardEl)) return;
  const unit = geometryUnit(canvas, cardEl, state.cardW);
  const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  canvas.updateElementGeometry(cardEl, {
    canvasTransform: new DOMMatrix().scale(unit, unit, 1),
  });
  cardEl.dataset.hitTick = cardEl.dataset.hitTick === '1' ? '0' : '1';
}
// #endregion hit-sync

// The resting pose: the tip over the latched Snare pad, so the shadow falls
// across its neighbours on load.
function restTip() {
  const b = rectBoxes[1] ?? { x: state.cardW * 0.4, y: 90, w: 90, h: 54 };
  state.tipX = b.x + b.w * 0.4;
  state.tipY = b.y + b.h * 0.4;
}

function hoverTarget() {
  if (state.contactLock) return 0;
  const base = Number(hoverRng.value) / 100;
  if (!state.pressing) return base;
  // Pressure brings the tip down: a light pen stroke hovers lower, a firm
  // press (or a mouse button, which reports 0.5) reaches the surface.
  const p = Math.min(1, Math.max(0, state.pressure));
  const k = Math.min(1, p / 0.35);
  return base * (1 - k * k * (3 - 2 * k));
}

function fingerPose(now) {
  const above = state.hover.value(now) * HOVER_RANGE;
  const ground = state.ground.value(now);
  const tipZ = R_TIP + ground + above;
  const n = Math.hypot(state.dirX, state.dirY) || 1;
  const dx = state.dirX / n;
  const dy = state.dirY / n;
  return {
    tip: [state.tipX, state.tipY, tipZ],
    base: [state.tipX + dx * FINGER_LEN, state.tipY + dy * FINGER_LEN, tipZ + FINGER_RISE],
  };
}

function setShadowUniforms(gl, uniform, u) {
  gl.uniform4fv(uniform('uElevRects'), u.rects);
  gl.uniform1fv(uniform('uElevH'), u.heights);
  gl.uniform1fv(uniform('uElevR'), u.radii);
  gl.uniform1i(uniform('uElevCount'), u.count);
  gl.uniform3f(uniform('uTip'), u.tip[0], u.tip[1], u.tip[2]);
  gl.uniform3f(uniform('uBase'), u.base[0], u.base[1], u.base[2]);
  gl.uniform2f(uniform('uRadii'), R_TIP, R_BASE);
  gl.uniform3f(uniform('uLight'), u.light[0], u.light[1], u.light[2]);
  gl.uniform1f(uniform('uCone'), u.cone);
  gl.uniform1f(uniform('uAmbient'), u.ambient ? 1 : 0);
  gl.uniform1f(uniform('uBlocks'), u.blocks ? 1 : 0);
}

function currentUniforms(now) {
  sampleHeights(now);
  const ground = groundAt(state.tipX, state.tipY);
  state.ground.set(ground, 110, now);
  const pose = fingerPose(now);
  return {
    rects: state.rects,
    heights: state.heights,
    radii: state.radii,
    count: state.count,
    tip: pose.tip,
    base: pose.base,
    light: lightVector(lightSel.value),
    cone: softChk.checked ? 0.11 : 0.035,
    ambient: aoChk.checked,
    blocks: padsChk.checked,
  };
}

function drawWebGL(now) {
  if (!stage || stage.lost || !canvas.contains(cardEl) || !stage.has(cardEl)) return;
  if (!stage.begin(CLEAR)) return;
  const u = currentUniforms(now);
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => setShadowUniforms(gl, uniform, u));
  syncCardGeometry();
  state.lastUniforms = u;
  state.draws++;
  state.hasPainted = true;
}

function draw2D(now) {
  if (!ctx2d || !canvas.contains(cardEl)) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = state.cardW;
  const h = state.cardH;
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const u = currentUniforms(now);
  ctx2d.reset();
  ctx2d.scale(dpr, dpr);
  ctx2d.fillStyle = '#e6e1d7';
  ctx2d.fillRect(0, 0, w, h);
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  // A flat stand-in: one blurred ellipse pushed away from the light by height.
  const [lx, ly, lz] = u.light;
  const k = u.tip[2] / Math.max(lz, 0.05);
  const sx = u.tip[0] - lx * k;
  const sy = u.tip[1] - ly * k;
  const r = R_TIP + u.tip[2] * 0.25;
  const g = ctx2d.createRadialGradient(sx, sy, 0, sx, sy, r * 1.6);
  g.addColorStop(0, `rgba(30, 34, 48, ${0.5 - Math.min(0.35, u.tip[2] / 400)})`);
  g.addColorStop(1, 'rgba(30, 34, 48, 0)');
  ctx2d.fillStyle = g;
  ctx2d.beginPath();
  ctx2d.arc(sx, sy, r * 1.6, 0, Math.PI * 2);
  ctx2d.fill();
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function drawFrame(now = performance.now()) {
  if (state.backend === 'webgl2') drawWebGL(now);
  else if (state.backend === '2d') draw2D(now);
}

function anyTweenActive(now) {
  return state.hover.active(now) || state.ground.active(now) || padTweens.some((t) => t.active(now));
}

// Draws on demand: one frame per change, and more only while a clock-timed
// tween is still moving.
function requestDraw() {
  if (state.rafId || state.backend === 'plain' || !state.onScreen) return;
  state.rafId = requestAnimationFrame(function tick(now) {
    state.rafId = 0;
    if (state.backend === 'plain') return;
    const t = performance.now();
    drawFrame(t);
    if (state.onScreen && anyTweenActive(t)) state.rafId = requestAnimationFrame(tick);
  });
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

let lastBadge = '';
let lastPill = '';
let lastHoverOut = '';
let lastTravelOut = '';
function setText(el, text, last) {
  if (text !== last) el.textContent = text;
  return text;
}
function updateReadouts() {
  const target = hoverTarget();
  lastBadge = setText(badgeEl, `${Math.round(target * HOVER_RANGE)} px up`, lastBadge);
  lastHoverOut = setText(hoverOut, `${hoverRng.value}%`, lastHoverOut);
  lastTravelOut = setText(travelOut, `${Math.round(padTravel())} px`, lastTravelOut);
  const light = LIGHTS[lightSel.value]?.label ?? 'window light';
  lastPill = setText(pillEl, `hover ${Math.round(target * 100)}% · ${light}`, lastPill);
}

function retarget() {
  const now = performance.now();
  state.hover.set(hoverTarget(), state.pressing ? 140 : 220, now);
  const travel = padTravel();
  padEls.forEach((pad, i) => padTweens[i].set(pad.getAttribute('aria-pressed') === 'true' ? Math.min(4, travel) : travel, 200, now));
  if (isReduced()) {
    state.hover.snap();
    state.ground.snap();
    padTweens.forEach((t) => t.snap());
  }
  updateReadouts();
  requestDraw();
}

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: FINGER_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('WebGL 2 context was lost; showing the plain HTML panel.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        state.backend = 'webgl2';
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        state.uploads = 0;
        lastGeoKey = '';
        canvas.requestPaint?.();
      },
    });
    hudEl.textContent = 'ElementGL finger shadow ready · move, Alt or Shift with the wheel, or press';
  } catch (err) {
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 failed (${err.message}); falling back to ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('2D canvas context unavailable.');
  else hudEl.textContent = '2D drawElementImage() fallback active (flat shadow).';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is unavailable in this browser.');
}

canvas.addEventListener('paint', (event) => {
  state.paints++;
  measureCard();
  collectRects();
  if (!state.userMoved) restTip();
  const changed = event.changedElements ? new Set(event.changedElements) : null;
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    if (!changed || changed.has(cardEl) || state.uploads === 0) {
      state.lastUpload = stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL(performance.now());
    if (anyTweenActive(performance.now())) requestDraw();
  } else if (state.backend === '2d') {
    draw2D(performance.now());
  }
});

// #region finger-input
function toCard(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  return {
    x: ((clientX - r.left) / r.width) * state.cardW,
    y: ((clientY - r.top) / r.height) * state.cardH,
  };
}

function onPointer(e) {
  const at = toCard(e.clientX, e.clientY);
  if (!at) return;
  state.tipX = at.x;
  state.tipY = at.y;
  state.userMoved = true;
  // A pen leaning over the screen points the finger along its azimuth.
  if (e.pointerType === 'pen' && typeof e.azimuthAngle === 'number' && e.altitudeAngle < 1.45) {
    state.dirX = Math.cos(e.azimuthAngle);
    state.dirY = Math.sin(e.azimuthAngle);
  }
  const pressing = e.buttons !== 0 || (e.type === 'pointerdown');
  if (pressing !== state.pressing || (pressing && e.pressure !== state.pressure)) {
    state.pressing = pressing;
    state.pressure = e.pressure;
    retarget();
  } else {
    requestDraw();
  }
}
canvas.addEventListener('pointermove', onPointer);
canvas.addEventListener('pointerdown', onPointer);
const lift = () => {
  if (!state.pressing) return;
  state.pressing = false;
  state.pressure = 0;
  retarget();
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('pointerleave', lift);

// The wheel raises and lowers the finger only with Alt or Shift held, or with
// a button down, so a plain wheel over the panel still scrolls the page.
// Shift turns the wheel sideways on some systems, so deltaX counts too.
canvas.addEventListener('wheel', (e) => {
  if (state.backend === 'plain') return;
  if (!(e.altKey || e.shiftKey || e.buttons)) return;
  const delta = e.deltaY || e.deltaX;
  if (!delta) return;
  e.preventDefault();
  const next = Math.max(0, Math.min(100, Number(hoverRng.value) - Math.sign(delta) * Math.max(2, Math.min(8, Math.abs(delta) / 25))));
  hoverRng.value = String(Math.round(next));
  retarget();
}, { passive: false });
// #endregion finger-input

padEls.forEach((pad) => {
  pad.addEventListener('click', () => {
    pad.setAttribute('aria-pressed', pad.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    retarget();
  });
});
hoverRng.addEventListener('input', retarget);
travelRng.addEventListener('input', retarget);
lightSel.addEventListener('change', retarget);
[softChk, aoChk, padsChk].forEach((c) => c.addEventListener('change', retarget));

touchBtn.addEventListener('click', () => {
  state.contactLock = !state.contactLock;
  touchBtn.textContent = state.contactLock ? 'Lift' : 'Touch down';
  retarget();
});

resetBtn.addEventListener('click', () => {
  hoverRng.value = '40';
  travelRng.value = '60';
  lightSel.value = 'window';
  softChk.checked = true;
  aoChk.checked = true;
  padsChk.checked = true;
  padEls.forEach((pad, i) => pad.setAttribute('aria-pressed', i === 1 ? 'true' : 'false'));
  state.contactLock = false;
  touchBtn.textContent = 'Touch down';
  state.userMoved = false;
  state.dirX = 0.5;
  state.dirY = 0.87;
  restTip();
  retarget();
});

function onMotionChange() {
  if (isReduced()) {
    state.hover.snap();
    state.ground.snap();
    padTweens.forEach((t) => t.snap());
  }
  requestDraw();
}
reducedChk.addEventListener('change', onMotionChange);

// /shared/learn.js shows the reduced-motion notice once `npm run build` has put
// this page in /shared/pages.js. Until then the page shows its own, and only
// when learn.js has not already put one up.
let ownMotionWarn = null;
function syncMotionWarn() {
  const shared = Array.from(document.querySelectorAll('.motion-warn')).some((n) => n !== ownMotionWarn);
  if (prefersReduced && !shared) {
    if (ownMotionWarn) return;
    ownMotionWarn = document.createElement('p');
    ownMotionWarn.className = 'motion-warn';
    ownMotionWarn.setAttribute('role', 'note');
    ownMotionWarn.textContent = document.querySelector('meta[name="reduced-motion-note"]')?.content ?? '';
    stageWrap.before(ownMotionWarn);
  } else if (ownMotionWarn) {
    ownMotionWarn.remove();
    ownMotionWarn = null;
  }
}
function setPrefersReduced(next) {
  if (next === prefersReduced) return;
  prefersReduced = next;
  reducedChk.checked = next;
  onMotionChange();
  syncMotionWarn();
}
reducedQuery.addEventListener?.('change', (event) => setPrefersReduced(event.matches));
// Backstop for a missed change event: a cheap read every 150 ms, never in a frame.
setInterval(() => setPrefersReduced(Boolean(reducedQuery.matches)), 150);
setTimeout(syncMotionWarn, 0);

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen) requestDraw();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (state.backend === 'plain') return;
    measureCard();
    requestDraw();
  }).observe(viewportEl);
}

measureCard();
updateReadouts();
if (state.backend !== 'plain') canvas.requestPaint?.();

// ---- Live checks ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) => new Promise((r) => {
  const step = (k) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createFixture(w, h, markup = '') {
  if (!glSupported) throw new Error('WebGL 2 texElementSubImage2D() unavailable');
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  cv.width = w;
  cv.height = h;
  cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
  cv.innerHTML = `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;">${markup}</div>`;
  testStage().append(cv);
  const glStage = new ElementGL(cv, {
    fragment: FINGER_FRAG,
    attributes: { preserveDrawingBuffer: true },
  });
  const card = cv.querySelector('.fx-card');
  const done = async () => {
    glStage.dispose();
    cv.remove();
    window.__gfx?.active?.();
    window.__gfx?.retire?.(cv);
    await sleep(230);
    window.__gfx?.release?.(cv);
  };
  await nextPaint(cv);
  const up = glStage.upload(card);
  return { cv, card, glStage, up, w, h, done };
}

// A finger with its tip at (x, y) and `above` px of air under the tip sphere.
function fixturePose(x, y, above, ground = 0) {
  const z = R_TIP + ground + above;
  const n = Math.hypot(0.5, 0.87);
  return { tip: [x, y, z], base: [x + (0.5 / n) * FINGER_LEN, y + (0.87 / n) * FINGER_LEN, z + FINGER_RISE] };
}

function drawFixture(fx, opts = {}) {
  const rects = new Float32Array(MAX_RECTS * 4);
  const heights = new Float32Array(MAX_RECTS);
  const radii = new Float32Array(MAX_RECTS);
  (opts.boxes ?? []).forEach((b, i) => {
    rects.set([b.x, b.y, b.w, b.h], i * 4);
    heights[i] = b.z;
    radii[i] = b.r ?? 8;
  });
  const pose = opts.pose ?? fixturePose(-900, -900, 400);
  const u = {
    rects,
    heights,
    radii,
    count: (opts.boxes ?? []).length,
    tip: pose.tip,
    base: pose.base,
    light: lightVector(opts.light ?? 'window'),
    cone: opts.cone ?? 0.11,
    ambient: opts.ambient ?? true,
    blocks: opts.blocks ?? true,
  };
  fx.glStage.begin(CLEAR);
  fx.glStage.quad(fx.card, ElementGL.rect(fx.cv, 0, 0, fx.w, fx.h), (gl, uniform) => setShadowUniforms(gl, uniform, u));
  return fx.glStage.gl;
}

// Reads the whole buffer once; returns a luminance lookup in card pixels.
function readLuma(fx) {
  const gl = fx.glStage.gl;
  const bw = gl.drawingBufferWidth;
  const bh = gl.drawingBufferHeight;
  const buf = new Uint8Array(bw * bh * 4);
  gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const sx = bw / fx.w;
  const sy = bh / fx.h;
  const lumaAt = (i) => 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
  const at = (x, y) => {
    const px = Math.min(bw - 1, Math.max(0, Math.round(x * sx)));
    const py = Math.min(bh - 1, Math.max(0, bh - 1 - Math.round(y * sy)));
    return lumaAt((py * bw + px) * 4);
  };
  return { at, buf, bw, bh, sx, sy, lumaAt };
}

// Darkest point and steepest step in a window around (cx, cy), in card px.
function shadowStats(L, fx, cx, cy, radius) {
  let min = 255;
  let minX = cx;
  let minY = cy;
  let grad = 0;
  for (let y = Math.max(1, cy - radius); y < Math.min(fx.h - 1, cy + radius); y += 1) {
    for (let x = Math.max(1, cx - radius); x < Math.min(fx.w - 1, cx + radius); x += 1) {
      const v = L.at(x, y);
      if (v < min) { min = v; minX = x; minY = y; }
      grad = Math.max(grad, Math.abs(L.at(x + 1, y) - v), Math.abs(L.at(x, y + 1) - v));
    }
  }
  return { min: Math.round(min), dist: Math.hypot(minX - cx, minY - cy), grad: Math.round(grad) };
}

function liveGeometry() {
  const cardRect = cardEl.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  return {
    offsetDiff: Math.abs(cardEl.offsetHeight - canvas.clientHeight),
    rectDiff: Math.abs(cardRect.height - canvasRect.height),
    cardH: cardEl.offsetHeight,
    canvasH: canvas.clientHeight,
  };
}

runTests(testsBody, [
  {
    name: 'ElementGL uploads a transparent control panel and draws with gl.getError() === 0',
    expect: 'pass',
    why: 'One fixture context uploads a drawable card holding a button, a range input, a select and a checkbox with texElementSubImage2D(), draws the finger shadow shader over one raised box and reads gl.getError().',
    run: async () => {
      const fx = await createFixture(240, 150,
        '<button type="button" style="position:absolute;left:16px;top:16px;width:90px;height:44px">Kick</button>' +
        '<select style="position:absolute;left:120px;top:20px"><option>Window</option></select>' +
        '<input type="range" value="40" style="position:absolute;left:16px;top:80px;width:200px;height:26px;margin:0">' +
        '<label style="position:absolute;left:16px;top:116px;font:600 13px system-ui"><input type="checkbox" checked> Soft</label>');
      try {
        const gl = drawFixture(fx, { boxes: [{ x: 16, y: 16, w: 90, h: 44, z: 16 }], pose: fixturePose(70, 40, 40) });
        const err = gl.getError();
        return need(fx.up && fx.up.w > 0 && err === gl.NO_ERROR, `uploaded ${fx.up?.w}x${fx.up?.h} texture, gl.getError()=${err}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The page canvas buffer is scaled by devicePixelRatio',
    expect: 'pass',
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight of the page canvas with its CSS box times devicePixelRatio (capped at 3), and reports the last panel texture size.',
    run: async () => {
      if (state.backend !== 'webgl2' || !stage) throw new Error(`backend is ${state.backend}, not webgl2`);
      canvas.requestPaint?.();
      await frames(3);
      const gl = stage.gl;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const ew = Math.round(canvas.clientWidth * dpr);
      const eh = Math.round(canvas.clientHeight * dpr);
      const up = state.lastUpload;
      return need(
        Math.abs(gl.drawingBufferWidth - ew) <= 1 && Math.abs(gl.drawingBufferHeight - eh) <= 1 && up && up.w > 0,
        `buffer ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px at DPR ${dpr} (${((gl.drawingBufferWidth * gl.drawingBufferHeight) / 1e6).toFixed(2)} MP); panel texture ${up?.w}x${up?.h}, ${state.count} raised controls.`
      );
    },
  },
  {
    name: 'The capsule shadow is sharp and under the tip at contact, and soft and offset when it hovers',
    expect: 'pass',
    why: 'Draws a fixture with no raised boxes and the finger tip at (120, 60) with 0 px and then 80 px of air under it, ambient light off. Reads luma straight under the tip, finds the darkest pixel within 100 px of the tip and its distance from the tip, and the steepest one-pixel luma step in that window.',
    run: async () => {
      const fx = await createFixture(240, 200);
      try {
        drawFixture(fx, { pose: fixturePose(120, 60, 0), ambient: false });
        const touchL = readLuma(fx);
        const touch = shadowStats(touchL, fx, 120, 60, 100);
        const touchUnder = Math.round(touchL.at(120, 60));
        drawFixture(fx, { pose: fixturePose(120, 60, 80), ambient: false });
        const highL = readLuma(fx);
        const high = shadowStats(highL, fx, 120, 60, 100);
        const highUnder = Math.round(highL.at(120, 60));
        const bg = Math.round(highL.at(200, 8));
        return need(
          touchUnder < bg - 60 && highUnder > bg - 15 && high.dist > 40 && touch.grad > high.grad * 2 && high.min > touch.min + 10,
          `contact: luma under the tip ${touchUnder}, darkest ${touch.min}, steepest step ${touch.grad}; 80 px up: under the tip ${highUnder}, darkest ${high.min} at ${high.dist.toFixed(1)} px from the tip, steepest step ${high.grad}; lit surface ${bg}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'A raised box casts its own shadow and moves the finger shadow that falls on it',
    expect: 'pass',
    why: 'Draws a fixture with a 100x70 box 16 px high. With the finger far away it compares luma 4 px outside the shadow side (right) and the lit side (left). Then, with the finger 40 px up over the box, it counts pixels on the box top whose luma changes by more than 25 when the box height is set to 0, and checks the same count is near 0 with no finger.',
    run: async () => {
      const fx = await createFixture(260, 200);
      try {
        const box = { x: 110, y: 60, w: 100, h: 70, z: 16 };
        const flatBox = { ...box, z: 0 };
        drawFixture(fx, { boxes: [box] });
        const alone = readLuma(fx);
        const shadowSide = Math.round((alone.at(214, 95) + alone.at(214, 110)) / 2);
        const litSide = Math.round((alone.at(106, 95) + alone.at(106, 110)) / 2);
        const countDiff = (A, B) => {
          let n = 0;
          let t = 0;
          for (let y = box.y + 4; y < box.y + box.h - 4; y += 2) {
            for (let x = box.x + 4; x < box.x + box.w - 4; x += 2) {
              t++;
              if (Math.abs(A.at(x, y) - B.at(x, y)) > 25) n++;
            }
          }
          return { n, t };
        };
        // readLuma() copies the buffer, so each result stays valid after the next draw.
        drawFixture(fx, { boxes: [flatBox] });
        const base = countDiff(alone, readLuma(fx));
        const pose = fixturePose(175, 70, 40);
        drawFixture(fx, { boxes: [box], pose });
        const raisedL = readLuma(fx);
        drawFixture(fx, { boxes: [flatBox], pose });
        const moved = countDiff(raisedL, readLuma(fx));
        return need(
          shadowSide < litSide - 20 && moved.n > 40 && base.n <= 2,
          `box shadow luma ${shadowSide} vs lit side ${litSide}; finger shadow on the box top differs from the flat case at ${moved.n} of ${moved.t} samples (no finger: ${base.n}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Pressing a live pad and moving live sliders change the height map and hover height',
    expect: 'pass',
    why: 'Clicks the Kick pad on the page, sets Pad travel to 100 and Hover height to 75 with input events, waits for the tweens, then reads the pad height and hover value the shader was given and the <output> text, and puts everything back.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('plain fallback active');
      const kick = padEls[0];
      const was = { pressed: kick.getAttribute('aria-pressed'), travel: travelRng.value, hover: hoverRng.value };
      try {
        const before = { kick: padTweens[0].value(), hat: padTweens[2].value() };
        kick.click();
        travelRng.value = '100';
        travelRng.dispatchEvent(new Event('input', { bubbles: true }));
        hoverRng.value = '75';
        hoverRng.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(320);
        await frames(2);
        drawFrame();
        const u = state.lastUniforms;
        const kickH = u.heights[0];
        const hatH = u.heights[2];
        const tipZ = u.tip[2];
        return need(
          kick.getAttribute('aria-pressed') === 'true' && Math.abs(kickH - 4) < 0.01 && Math.abs(hatH - 24) < 0.01 &&
          Math.abs(state.hover.value() - 0.75) < 1e-3 && hoverOut.textContent === '75%' && badgeEl.textContent === '90 px up',
          `Kick pad ${before.kick.toFixed(1)} -> ${kickH.toFixed(1)} px (latched), Hat pad ${before.hat.toFixed(1)} -> ${hatH.toFixed(1)} px, hover ${state.hover.value().toFixed(2)}, tip z ${tipZ.toFixed(1)} px, <output> "${hoverOut.textContent}", badge "${badgeEl.textContent}".`
        );
      } finally {
        if (kick.getAttribute('aria-pressed') !== was.pressed) kick.click();
        travelRng.value = was.travel;
        travelRng.dispatchEvent(new Event('input', { bubbles: true }));
        hoverRng.value = was.hover;
        hoverRng.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
  },
  {
    name: 'elementsFromPoint() finds the bottom control, a slider and the select where they are drawn',
    expect: 'pass',
    why: 'Waits for the hit transform, then in one task saves the scroll position, centres the canvas, compares the card box with the canvas box, hit-tests Reset (the bottom control), the Hover height slider, the Light select and the Hat pad at their drawn centres, measures each vertical gap, and scrolls back.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('plain fallback active');
      measureCard();
      drawFrame();
      await frames(3);
      const savedY = window.scrollY;
      let result;
      try {
        canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
        const g = liveGeometry();
        const cr = canvas.getBoundingClientRect();
        const kr = cardEl.getBoundingClientRect();
        const sx = cr.width / Math.max(1, state.cardW);
        const sy = cr.height / Math.max(1, state.cardH);
        const unitY = kr.height / Math.max(1, cardEl.offsetHeight);
        const probes = [resetBtn, hoverRng, lightSel, padEls[2]].map((el) => {
          const r = rectIn(el);
          const x = cr.left + (r.x + r.w / 2) * sx;
          const y = cr.top + (r.y + r.h / 2) * sy;
          const hit = document.elementsFromPoint(x, y).some((n) => n === el || el.contains(n));
          const er = el.getBoundingClientRect();
          const dy = er.top - (cr.top + r.y * sy);
          // Fractional layout: the element's own top inside the card, untransformed.
          const fracDy = (er.top - kr.top) / unitY - r.y;
          return { name: el.id || el.firstChild.textContent.trim(), hit, dy, fracDy };
        });
        result = { g, probes };
      } finally {
        window.scrollTo(0, savedY);
      }
      const { g, probes } = result;
      const parts = probes.map((p) => `${p.name} ${p.hit ? 'hit' : 'miss'} dy=${p.dy.toFixed(2)}px (layout ${p.fracDy.toFixed(2)}px)`).join(', ');
      return need(
        g.offsetDiff <= 1 && g.rectDiff <= 2 && probes.every((p) => p.hit && Math.abs(p.dy) <= 1),
        `card ${g.cardH}px vs canvas ${g.canvasH}px (rect diff ${g.rectDiff.toFixed(2)}); ${parts}; scroll restored to ${Math.round(window.scrollY)} (was ${Math.round(savedY)}).`
      );
    },
  },
  {
    name: 'No NaN pixels at any hover height, contact or box edge',
    expect: 'pass',
    why: 'Draws a fixture with a raised box at 11 hover heights from 0 to 120 px, with the tip over the box corner, and checks every pixel stays between the deepest shadow the lighting allows and the lit surface. A NaN shows as a black or white pixel on a hardware GPU even where SwiftShader hides it.',
    run: async () => {
      const fx = await createFixture(220, 160);
      try {
        const box = { x: 60, y: 40, w: 90, h: 60, z: 16 };
        let lo = 255;
        let hi = 0;
        let draws = 0;
        for (let i = 0; i <= 10; i++) {
          for (const light of ['window', 'low']) {
            drawFixture(fx, { boxes: [box], pose: fixturePose(box.x + box.w, box.y, i * 12, i === 0 ? 16 : 0), light, cone: i % 2 ? 0.11 : 0.035 });
            const L = readLuma(fx);
            for (let p = 0; p < L.buf.length; p += 4) {
              const v = L.lumaAt(p);
              if (v < lo) lo = v;
              if (v > hi) hi = v;
            }
            draws++;
          }
        }
        return need(lo > 30 && hi < 245, `${draws} frames: darkest luma ${Math.round(lo)}, brightest ${Math.round(hi)} (allowed 31 to 244).`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion snaps the hover height and draws the same frame twice',
    expect: 'pass',
    why: 'Ticks the page Reduced motion box, sets Hover height to 10 and checks the hover value is 0.10 at once with no tween, then draws a fixture with a finger and a raised box twice and compares every byte, and puts everything back.',
    run: async () => {
      const was = { reduced: reducedChk.checked, hover: hoverRng.value };
      let snapped = false;
      try {
        reducedChk.checked = true;
        reducedChk.dispatchEvent(new Event('change', { bubbles: true }));
        hoverRng.value = '10';
        hoverRng.dispatchEvent(new Event('input', { bubbles: true }));
        snapped = Math.abs(state.hover.value() - 0.1) < 1e-6 && !state.hover.active();
      } finally {
        reducedChk.checked = was.reduced;
        reducedChk.dispatchEvent(new Event('change', { bubbles: true }));
        hoverRng.value = was.hover;
        hoverRng.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const fx = await createFixture(220, 150);
      try {
        const opts = { boxes: [{ x: 50, y: 40, w: 90, h: 50, z: 16 }], pose: fixturePose(100, 50, 30) };
        drawFixture(fx, opts);
        const a = readLuma(fx).buf.slice();
        drawFixture(fx, opts);
        const b = readLuma(fx).buf;
        let diff = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
        return need(snapped && diff === 0, `hover snapped to 0.10 with no tween: ${snapped}; ${diff} of ${a.length} bytes differ between two static frames.`);
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'finger-shadow panel',
      ink: async () => {
        if (state.backend === 'plain') return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas backing store ${mp.toFixed(2)} MP exceeds 4 MP limit`);
        if (state.backend === 'webgl2') {
          return stage && !stage.lost && state.hasPainted && state.uploads >= 1 ? 1 : 0;
        }
        const copy = document.createElement('canvas');
        copy.width = Math.min(200, canvas.width || 1);
        copy.height = Math.min(200, canvas.height || 1);
        const cc = copy.getContext('2d', { willReadFrequently: true });
        cc.drawImage(canvas, 0, 0, copy.width, copy.height);
        return inkFraction(cc);
      },
      rescue: () => enterPlainFallback('Canvas drew blank after live checks.'),
    },
  ]),
]);
