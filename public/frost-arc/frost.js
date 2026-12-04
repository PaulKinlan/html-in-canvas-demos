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

const stageWrap = document.getElementById('fa-stage');
const viewportEl = document.getElementById('fa-viewport');
const canvas = document.getElementById('fa-canvas');
const cardEl = document.getElementById('fa-card');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('fa-hud');
const noticeEl = document.getElementById('fa-notice');
const pillEl = document.getElementById('fa-pill');
const voltsOut = document.getElementById('fa-volts');
const tempOut = document.getElementById('fa-temp');
const reducedChk = document.getElementById('chk-reduced');
const loopInputs = Array.from(cardEl.querySelectorAll('input[name="loop"]'));
const chipEls = loopInputs.map((input) => input.closest('.fa-chip'));
const ranges = [document.getElementById('rng-charge'), document.getElementById('rng-flux')];
const rangeOuts = [document.getElementById('out-charge'), document.getElementById('out-flux')];
const surgeBtn = document.getElementById('btn-surge');
const thawBtn = document.getElementById('btn-thaw');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
// Read .matches once and then follow change events. Blink skips the change
// event for a MediaQueryList whose .matches was read after the media changed
// but before the event was due, and this page checks motion every frame.
let prefersReduced = Boolean(reducedQuery.matches);
if (prefersReduced) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || prefersReduced;

const CLEAR = [0.020, 0.039, 0.075, 1];

// #region frost-arc-shader
const FROST_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uClock;
uniform vec4 uHalo[3];
uniform float uHaloAmt[3];
uniform vec4 uTrack[2];
uniform vec2 uCharge;
uniform vec2 uSurge;

out vec4 outColor;

const float PI = 3.14159265;

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float noise1(float x) { float i = floor(x); float f = fract(x); float u = f * f * (3.0 - 2.0 * f); return mix(hash11(i), hash11(i + 1.0), u) * 2.0 - 1.0; }
float noise2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float sdBox(vec2 p, vec2 c, vec2 hs, float r) {
  vec2 q = abs(p - c) - hs + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// Distance to the nearest cell edge (F2 - F1) and an id for the nearest cell.
vec2 voronoi(vec2 x) {
  vec2 n = floor(x); vec2 f = fract(x);
  float f1 = 8.0; float f2 = 8.0; float id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + hash22(n + g) - f;
      float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; id = hash21(n + g); }
      else if (d < f2) { f2 = d; }
    }
  }
  return vec2(sqrt(f2) - sqrt(f1), id);
}

// Frost around one control rectangle (card pixels). amt grows 0 to 1.
float frost(vec2 p, vec4 r, float amt, float seed, out float facet) {
  facet = 0.0;
  if (amt < 0.002) return 0.0;
  vec2 hs = r.zw * 0.5;
  vec2 c = r.xy + hs;
  float d = sdBox(p, c, hs, 10.0);
  float reach = amt * 46.0;
  if (d > reach + 2.0) return 0.0;
  float wobble = noise2(p / 13.0 + seed) * 0.6 + noise2(p / 5.0 - seed) * 0.4;
  float body = 1.0 - smoothstep(reach * (0.18 + 0.32 * wobble), reach * (0.34 + 0.36 * wobble) + 1.0, d);
  // Dendrites: needles in angular sectors around the rectangle, with barbs.
  vec2 q = (p - c) / max(hs, vec2(1.0));
  float s = atan(q.y, q.x) * (15.0 / PI) + seed * 3.0;
  float id = floor(s);
  float f = fract(s) - 0.5 + 0.10 * noise1(d * 0.18 + id * 4.0);
  float len = reach * (0.5 + 0.5 * hash11(id + seed * 17.0));
  float t = clamp(d / max(len, 1.0), 0.0, 1.0);
  float w = (1.0 - t) * 0.2;
  float needle = (1.0 - smoothstep(w, w + 0.05, abs(f))) * step(0.0, d) * (1.0 - step(len, d));
  float barb = needle * (0.65 + 0.35 * step(0.5, fract(d / 6.0)));
  vec2 v = voronoi(p / 9.0 + seed);
  facet = v.y;
  float edges = 1.0 - smoothstep(0.0, 0.13, v.x);
  float inner = body * (0.4 + 0.6 * edges);
  return clamp(max(inner, barb * (1.0 - t * 0.55)), 0.0, 1.0) * clamp(amt * 1.5, 0.0, 1.0);
}

// Arc height above the track centre line at x.
float arcY(float x, float x0, float span, float tq, float seed, float amp) {
  float a = clamp((x - x0) / span, 0.0, 1.0);
  // sin(PI * 1.0) is a tiny negative number in float32 on some GPUs, and pow()
  // of a negative base is NaN: that drew a white vertical streak at the thumb.
  float env = pow(max(sin(PI * a), 0.0), 0.6);
  float n = noise1(x / 21.0 + tq * 1.37 + seed) * 0.62 + noise1(x / 6.5 - tq * 2.11 + seed * 3.0) * 0.38;
  return n * amp * env;
}

float strandDist(vec2 p, float x0, float span, float cy, float tq, float seed, float amp) {
  if (p.x < x0 - 2.0 || p.x > x0 + span + 2.0) return 1e3;
  float y = cy + arcY(p.x, x0, span, tq, seed, amp);
  float slope = cy + arcY(p.x + 1.0, x0, span, tq, seed, amp) - y;
  return abs(p.y - y) / sqrt(1.0 + slope * slope);
}

float lightning(float d, float width) {
  return (1.0 - smoothstep(0.35, 1.3, d)) + exp(-d / width) * 0.45;
}

vec3 arcLight(vec2 p, vec4 tr, float charge, float surge, float tq, float seed) {
  if (charge < 0.01 && surge < 0.01) return vec3(0.0);
  float cy = tr.y + tr.w * 0.5;
  if (abs(p.y - cy) > 70.0) return vec3(0.0);
  float pad = 9.0;
  float x0 = tr.x + pad;
  float span = max((tr.z - 2.0 * pad) * max(charge, 0.04), 1.0);
  float amp = 5.0 + 12.0 * charge + 10.0 * surge;
  float energy = (0.55 + 0.45 * charge + 0.7 * surge) * (0.8 + 0.2 * hash11(tq * 1.7 + seed));
  float width = 3.0 + 4.0 * charge + 3.0 * surge;

  float core = 0.0;
  float glow = 0.0;
  float d = strandDist(p, x0, span, cy, tq, seed, amp);
  core += 1.0 - smoothstep(0.35, 1.3, d);
  glow += exp(-d / width) * 0.5;
  float d2 = strandDist(p, x0, span, cy, tq, seed + 11.0, amp * 0.75);
  core += (1.0 - smoothstep(0.3, 1.0, d2)) * 0.5;
  glow += exp(-d2 / width) * 0.22;

  // Three branches forking off the main strand towards the thumb.
  for (int b = 0; b < 3; b++) {
    float bs = seed + float(b) * 5.3;
    float xb = x0 + span * (0.12 + 0.7 * hash11(bs + tq * 7.31));
    float len = (16.0 + 34.0 * hash11(bs * 3.7 + tq)) * (0.6 + 0.6 * charge + 0.5 * surge);
    if (p.x < xb || p.x > xb + len) continue;
    float k = (p.x - xb) / len;
    float dir = hash11(bs + tq * 3.3) > 0.5 ? 1.0 : -1.0;
    float by = cy + arcY(xb, x0, span, tq, seed, amp) + dir * (p.x - xb) * 0.6 + noise1(p.x / 5.0 + bs + tq) * 4.0 * k;
    float bd = abs(p.y - by) / 1.17;
    float fade = 1.0 - k;
    core += (1.0 - smoothstep(0.3, 1.1, bd)) * fade * 0.8;
    glow += exp(-bd / (width * 0.7)) * fade * 0.25;
  }

  float spark = exp(-length(p - vec2(x0 + span, cy)) / (5.0 + 5.0 * surge));
  vec3 coreCol = vec3(0.93, 0.96, 1.0);
  vec3 glowCol = vec3(0.52, 0.50, 1.0);
  return (coreCol * min(core, 1.2) + glowCol * (glow + spark * 0.9)) * energy;
}

void main() {
  vec4 tex = texture(uTex, vUv);
  vec2 sz = max(uSize, vec2(1.0));
  vec2 p = vUv * sz;

  vec3 col = mix(vec3(0.020, 0.039, 0.075), vec3(0.035, 0.066, 0.120), vUv.y);
  col += vec3(0.015, 0.030, 0.055) * noise2(p / 38.0);

  float ice = 0.0;
  float facet = 0.0;
  for (int i = 0; i < 3; i++) {
    float fc;
    float fr = frost(p, uHalo[i], uHaloAmt[i], float(i) * 7.3 + 1.0, fc);
    if (fr > ice) { ice = fr; facet = fc; }
  }
  vec3 iceCol = mix(vec3(0.40, 0.70, 0.95), vec3(0.90, 0.97, 1.0), 0.3 + 0.7 * facet);
  float glint = pow(hash21(floor(p / 2.0) + floor(uClock * 5.0)), 60.0) * ice * 2.0;
  col = mix(col, iceCol, ice * 0.85) + glint;

  // Premultiplied DOM texture over the frost.
  col = col * (1.0 - tex.a) + tex.rgb;

  // Arcs are added over the texture so they cross the native track.
  float tq = floor(uClock * 15.0);
  vec3 arcs = arcLight(p, uTrack[0], uCharge.x, uSurge.x, tq, 3.0) + arcLight(p, uTrack[1], uCharge.y, uSurge.y, tq, 19.0);
  col += arcs * (1.0 - 0.3 * tex.a);

  outColor = vec4(min(col, vec3(1.0)), 1.0);
}`;
// #endregion frost-arc-shader

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  cardW: 0,
  cardH: 0,
  // The first loop starts ticked and fully frosted so the effect shows on load.
  halo: loopInputs.map((input) => (input.checked ? 1 : 0)),
  charge: ranges.map((r) => Number(r.value) / 100),
  surge: [0, 0],
  haloRects: new Float32Array(12),
  trackRects: new Float32Array(8),
  clock: 0,
  uploads: 0,
  paints: 0,
  draws: 0,
  lastUpload: null,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
  lastAt: 0,
};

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
  hudEl.textContent = 'Plain HTML form active.';
}

// #region control-rects
// offsetLeft/offsetTop ignore transforms, so this is the control's place in
// the card's own untransformed layout, the same space as the shader's vUv.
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

function collectRects() {
  chipEls.forEach((chip, i) => {
    const r = rectIn(chip);
    state.haloRects.set([r.x, r.y, r.w, r.h], i * 4);
  });
  ranges.forEach((rng, i) => {
    const r = rectIn(rng);
    state.trackRects.set([r.x, r.y, r.w, r.h], i * 4);
  });
}
// #endregion control-rects

// #region hit-sync
let lastGeoKey = '';

function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 356;
  const h = canvas.clientHeight || viewportEl.clientHeight || 468;
  if (w === state.cardW && h === state.cardH && cardEl.style.getPropertyValue('--card-w')) return false;
  state.cardW = w;
  state.cardH = h;
  cardEl.style.setProperty('--card-w', `${w}px`);
  cardEl.style.setProperty('--card-h', `${h}px`);
  lastGeoKey = '';
  canvas.requestPaint?.();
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

function updateReadouts() {
  const frosted = loopInputs.filter((i) => i.checked).length;
  const temp = 2.4 - frosted * 15;
  tempOut.textContent = `${temp.toFixed(1)} °C`;
  voltsOut.textContent = `${Math.round(state.charge[0] * 100)} kV`;
  rangeOuts.forEach((out, i) => { out.textContent = `${Math.round(state.charge[i] * 100)}%`; });
  pillEl.textContent = `${frosted} frosted · ${Math.round(state.charge[0] * 100)}% arc`;
}

function setFrostUniforms(gl, uniform, { haloRects, halo, trackRects, charge, surge, clock }) {
  gl.uniform1f(uniform('uClock'), clock);
  gl.uniform4fv(uniform('uHalo'), haloRects);
  gl.uniform1fv(uniform('uHaloAmt'), halo);
  gl.uniform4fv(uniform('uTrack'), trackRects);
  gl.uniform2f(uniform('uCharge'), charge[0], charge[1]);
  gl.uniform2f(uniform('uSurge'), surge[0], surge[1]);
}

function drawWebGL() {
  if (!stage || stage.lost || !canvas.contains(cardEl) || !stage.has(cardEl)) return;
  if (!stage.begin(CLEAR)) return;
  collectRects();
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    setFrostUniforms(gl, uniform, {
      haloRects: state.haloRects,
      halo: state.halo,
      trackRects: state.trackRects,
      charge: state.charge,
      surge: state.surge,
      clock: isReduced() ? 0 : state.clock,
    });
  });
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function jagged(ctx, x0, x1, cy, amp, seed) {
  ctx.beginPath();
  ctx.moveTo(x0, cy);
  const steps = Math.max(2, Math.round((x1 - x0) / 7));
  for (let i = 1; i < steps; i++) {
    const a = i / steps;
    const n = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    ctx.lineTo(x0 + (x1 - x0) * a, cy + ((n - Math.floor(n)) * 2 - 1) * amp * Math.sin(Math.PI * a));
  }
  ctx.lineTo(x1, cy);
  ctx.stroke();
}

function draw2D() {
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
  collectRects();
  ctx2d.reset();
  ctx2d.scale(dpr, dpr);
  ctx2d.fillStyle = '#060b14';
  ctx2d.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    const amt = state.halo[i];
    if (amt < 0.01) continue;
    const [x, y, rw, rh] = state.haloRects.subarray(i * 4, i * 4 + 4);
    ctx2d.save();
    ctx2d.shadowColor = 'rgba(190, 235, 255, 0.95)';
    ctx2d.shadowBlur = 28 * amt;
    ctx2d.fillStyle = `rgba(170, 220, 250, ${0.55 * amt})`;
    ctx2d.beginPath();
    ctx2d.roundRect(x - 6 * amt, y - 6 * amt, rw + 12 * amt, rh + 12 * amt, 12);
    ctx2d.fill();
    ctx2d.restore();
  }
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  const seedBase = isReduced() ? 0 : Math.floor(state.clock * 15);
  ctx2d.lineCap = 'round';
  for (let j = 0; j < 2; j++) {
    const c = state.charge[j];
    if (c < 0.01) continue;
    const [x, y, rw, rh] = state.trackRects.subarray(j * 4, j * 4 + 4);
    const x0 = x + 9;
    const x1 = x0 + (rw - 18) * c;
    const cy = y + rh / 2;
    ctx2d.strokeStyle = 'rgba(140, 130, 255, 0.55)';
    ctx2d.lineWidth = 5;
    jagged(ctx2d, x0, x1, cy, 6 + 12 * c + 10 * state.surge[j], seedBase + j * 7);
    ctx2d.strokeStyle = '#eef4ff';
    ctx2d.lineWidth = 1.4;
    jagged(ctx2d, x0, x1, cy, 6 + 12 * c + 10 * state.surge[j], seedBase + j * 7);
  }
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function drawFrame() {
  if (state.backend === 'webgl2') drawWebGL();
  else if (state.backend === '2d') draw2D();
}

function settleStatic() {
  state.halo = loopInputs.map((input) => (input.checked ? 1 : 0));
  drawFrame();
}

function startLoop() {
  if (state.rafId || state.backend === 'plain' || isReduced() || !state.onScreen) return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || state.backend === 'plain') return;
    if (isReduced()) {
      settleStatic();
      return;
    }
    const dt = Math.min(0.05, (now - state.lastAt) / 1000);
    state.lastAt = now;
    state.clock += dt;
    const grow = Math.min(1, dt * 2.6);
    loopInputs.forEach((input, i) => {
      state.halo[i] += ((input.checked ? 1 : 0) - state.halo[i]) * grow;
    });
    state.surge = state.surge.map((s) => Math.max(0, s - dt * 1.6));
    drawFrame();
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

function refresh() {
  if (isReduced()) settleStatic();
  else startLoop();
}

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: FROST_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('WebGL 2 context was lost; showing the plain HTML form.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        state.backend = 'webgl2';
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        state.uploads = 0;
        lastGeoKey = '';
        canvas.requestPaint?.();
        refresh();
      },
    });
    hudEl.textContent = 'ElementGL frost and arc shader ready · tick a loop or drag a slider';
  } catch (err) {
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 failed (${err.message}); falling back to ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('2D canvas context unavailable.');
  else hudEl.textContent = '2D drawElementImage() fallback active.';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is unavailable in this browser.');
}

canvas.addEventListener('paint', (event) => {
  state.paints++;
  measureCard();
  const changed = event.changedElements ? new Set(event.changedElements) : null;
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    if (!changed || changed.has(cardEl) || state.uploads === 0) {
      state.lastUpload = stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL();
  } else if (state.backend === '2d') {
    draw2D();
  }
});

loopInputs.forEach((input) => {
  input.addEventListener('change', () => {
    updateReadouts();
    refresh();
  });
});

ranges.forEach((rng, i) => {
  rng.addEventListener('input', () => {
    state.charge[i] = Number(rng.value) / 100;
    state.surge[i] = 1;
    updateReadouts();
    if (isReduced()) {
      state.surge[i] = 0;
      settleStatic();
    } else {
      startLoop();
    }
  });
});

let surgeTimer = 0;
surgeBtn.addEventListener('click', () => {
  state.surge = [1, 1];
  if (isReduced()) {
    settleStatic();
    clearTimeout(surgeTimer);
    surgeTimer = setTimeout(() => {
      state.surge = [0, 0];
      settleStatic();
    }, 700);
  } else {
    startLoop();
  }
});

thawBtn.addEventListener('click', () => {
  loopInputs.forEach((input) => { input.checked = false; });
  updateReadouts();
  refresh();
});

function onMotionChange() {
  if (isReduced()) {
    stopLoop();
    state.surge = [0, 0];
    settleStatic();
  } else {
    startLoop();
  }
}
reducedChk.addEventListener('change', onMotionChange);

// /shared/learn.js shows the reduced-motion notice once `npm run build` has put
// this page in /shared/pages.js. Until then the page shows its own, and only
// when learn.js has not already put one up.
let ownMotionWarn = null;
function syncMotionWarn() {
  if (prefersReduced) {
    if (ownMotionWarn || document.querySelector('.motion-warn')) return;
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
reducedQuery.addEventListener?.('change', (event) => {
  prefersReduced = event.matches;
  reducedChk.checked = prefersReduced;
  onMotionChange();
  setTimeout(syncMotionWarn, 0);
});
setTimeout(syncMotionWarn, 0);

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen) startLoop();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (state.backend === 'plain') return;
    measureCard();
    drawFrame();
  }).observe(viewportEl);
}

measureCard();
updateReadouts();
if (state.backend !== 'plain') canvas.requestPaint?.();
startLoop();

// ---- Live checks ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) => new Promise((r) => {
  const step = (k) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createFixture(w, h, markup) {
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
    fragment: FROST_FRAG,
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

function drawFixture(fx, opts = {}) {
  const u = {
    haloRects: new Float32Array(12),
    halo: new Float32Array(3),
    trackRects: new Float32Array(8),
    charge: [0, 0],
    surge: [0, 0],
    clock: 0,
    ...opts,
  };
  fx.glStage.begin(CLEAR);
  fx.glStage.quad(fx.card, ElementGL.rect(fx.cv, 0, 0, fx.w, fx.h), (gl, uniform) => setFrostUniforms(gl, uniform, u));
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
  const at = (x, y) => {
    const px = Math.min(bw - 1, Math.max(0, Math.round(x * sx)));
    const py = Math.min(bh - 1, Math.max(0, bh - 1 - Math.round(y * sy)));
    const i = (py * bw + px) * 4;
    return 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
  };
  return { at, buf, bw, bh };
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
    name: 'ElementGL uploads a transparent form card and draws with gl.getError() === 0',
    expect: 'pass',
    why: 'One fixture context uploads a drawable card holding a checkbox and range input with texElementSubImage2D(), draws the frost and arc shader and reads gl.getError().',
    run: async () => {
      const fx = await createFixture(240, 140,
        '<label style="position:absolute;left:20px;top:20px;color:#fff;font:600 14px system-ui"><input type="checkbox" checked> Core</label>' +
        '<input type="range" value="60" style="position:absolute;left:20px;top:80px;width:200px;height:26px;margin:0">');
      try {
        const gl = drawFixture(fx, { charge: [0.6, 0] });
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
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight of the page canvas with its CSS box times devicePixelRatio (capped at 3), and reports the last card texture size.',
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
        `buffer ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px at DPR ${dpr} (${((gl.drawingBufferWidth * gl.drawingBufferHeight) / 1e6).toFixed(2)} MP); card texture ${up?.w}x${up?.h}.`
      );
    },
  },
  {
    name: 'A ticked rectangle grows a frost halo outside its edge',
    expect: 'pass',
    why: 'Draws a fixture with one 120x40 control rectangle at frost amount 0 and then 1, and averages luminance on a ring 6 px outside the rectangle and 4 px inside it.',
    run: async () => {
      const fx = await createFixture(240, 160, '');
      try {
        const haloRects = new Float32Array([60, 60, 120, 40, 0, 0, 0, 0, 0, 0, 0, 0]);
        const ring = (L) => {
          let sum = 0;
          let n = 0;
          for (let x = 70; x <= 170; x += 10) { sum += L.at(x, 54) + L.at(x, 106); n += 2; }
          return Math.round(sum / n);
        };
        const inside = (L) => Math.round((L.at(80, 70) + L.at(120, 80) + L.at(160, 90)) / 3);
        drawFixture(fx, { haloRects, halo: new Float32Array([0, 0, 0]) });
        const off = readLuma(fx);
        const ringOff = ring(off);
        const inOff = inside(off);
        drawFixture(fx, { haloRects, halo: new Float32Array([1, 0, 0]) });
        const on = readLuma(fx);
        const ringOn = ring(on);
        const inOn = inside(on);
        return need(ringOn > ringOff + 50 && inOn > inOff + 50,
          `ring luma ${ringOff} -> ${ringOn}, inside luma ${inOff} -> ${inOn}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Arc length and brightness follow the slider value',
    expect: 'pass',
    why: 'Draws a fixture with a 200 px track at charge 0, 0.4 and 0.9 and counts columns whose brightest pixel within 30 px of the track passes luma 200, before and after the thumb position.',
    run: async () => {
      const fx = await createFixture(240, 120, '');
      try {
        const trackRects = new Float32Array([20, 50, 200, 26, 0, 0, 0, 0]);
        const scan = (L, x0, x1) => {
          let cols = 0;
          for (let x = x0; x <= x1; x += 2) {
            let peak = 0;
            for (let y = 33; y <= 93; y += 1) peak = Math.max(peak, L.at(x, y));
            if (peak > 200) cols++;
          }
          return cols;
        };
        drawFixture(fx, { trackRects, charge: [0, 0] });
        const zero = scan(readLuma(fx), 30, 210);
        drawFixture(fx, { trackRects, charge: [0.4, 0] });
        const mid = readLuma(fx);
        // Thumb at 29 + 182 * 0.4 = 101.8 px.
        const midBefore = scan(mid, 32, 96);
        const midAfter = scan(mid, 130, 210);
        drawFixture(fx, { trackRects, charge: [0.9, 0] });
        const high = scan(readLuma(fx), 30, 210);
        return need(zero === 0 && midBefore >= 15 && midAfter === 0 && high > midBefore,
          `bright columns: charge 0 = ${zero}; charge 0.4 = ${midBefore} before thumb, ${midAfter} past it; charge 0.9 = ${high}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Ticking a live checkbox and moving a live slider change the shader inputs',
    expect: 'pass',
    why: 'Clicks the Shield checkbox and sets Field flux to 80 with an input event on the page form, then checks the frost target, the chip rectangle from offsetLeft/offsetTop, the arc charge and the <output> text, and puts both back.',
    run: async () => {
      const shield = loopInputs[1];
      const flux = ranges[1];
      const was = { checked: shield.checked, value: flux.value };
      try {
        if (shield.checked) shield.click();
        shield.click();
        flux.value = '80';
        flux.dispatchEvent(new Event('input', { bubbles: true }));
        await frames(3);
        collectRects();
        const r = rectIn(chipEls[1]);
        const [hx, hy, hw, hh] = state.haloRects.subarray(4, 8);
        const draws = state.draws;
        drawFrame();
        return need(
          shield.checked && state.charge[1] === 0.8 && rangeOuts[1].textContent === '80%' &&
          hx === r.x && hy === r.y && hw > 40 && hh > 30 && state.draws > draws,
          `Shield checked=${shield.checked}, chip rect ${hx},${hy} ${hw}x${hh}, flux charge ${state.charge[1]}, <output> "${rangeOuts[1].textContent}".`
        );
      } finally {
        if (shield.checked !== was.checked) shield.click();
        flux.value = was.value;
        flux.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
  },
  {
    name: 'elementsFromPoint() finds the bottom control where it is drawn, with 0 px offset',
    expect: 'pass',
    why: 'Compares the card box with the canvas box, then hit-tests the top, centre and bottom of Thaw all (the bottom control), the Field flux slider and the Vents checkbox at their drawn canvas positions, and focuses the slider from script.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('plain fallback active');
      thawBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
      await frames(3);
      const g = liveGeometry();
      const cr = canvas.getBoundingClientRect();
      const sx = cr.width / Math.max(1, state.cardW);
      const sy = cr.height / Math.max(1, state.cardH);
      const drawnAt = (el) => {
        const r = rectIn(el);
        return { left: cr.left + r.x * sx, top: cr.top + r.y * sy, w: r.w * sx, h: r.h * sy };
      };
      const hits = (el, x, y) => document.elementsFromPoint(x, y).some((n) => n === el || el.contains(n));
      const btn = drawnAt(thawBtn);
      const cx = btn.left + btn.w / 2;
      const btnHits = [btn.top + 2, btn.top + btn.h / 2, btn.top + btn.h - 2].map((y) => hits(thawBtn, cx, y));
      const offsetY = thawBtn.getBoundingClientRect().top - btn.top;
      const rng = drawnAt(ranges[1]);
      const rngHit = hits(ranges[1], rng.left + rng.w / 2, rng.top + rng.h / 2);
      const vents = drawnAt(loopInputs[2]);
      const ventsHit = hits(loopInputs[2], vents.left + vents.w / 2, vents.top + vents.h / 2);
      ranges[1].focus({ preventScroll: true });
      const focused = document.activeElement === ranges[1];
      ranges[1].blur();
      return need(
        g.offsetDiff <= 1 && g.rectDiff <= 2 && btnHits.every(Boolean) && Math.abs(offsetY) < 0.5 && rngHit && ventsHit && focused,
        `card ${g.cardH}px vs canvas ${g.canvasH}px (offset diff ${g.offsetDiff}, rect diff ${g.rectDiff.toFixed(2)}); Thaw all top/centre/bottom hits ${btnHits.join('/')}, vertical offset ${offsetY.toFixed(2)}px; slider hit ${rngHit}, Vents hit ${ventsHit}, slider focus ${focused}.`
      );
    },
  },
  {
    name: 'No arc draws a long vertical streak at any uClock from 0 to 10 s',
    expect: 'pass',
    why: 'Draws a fixture with both tracks charged at uClock 0 to 10 s in 0.25 s steps (41 frames), reads each buffer once and fails if any column holds a run of bright pixels (luma over 200) taller than the 26 px track plus 6 px.',
    run: async () => {
      const w = 260;
      const h = 200;
      const fx = await createFixture(w, h, '');
      try {
        const trackRects = new Float32Array([12, 50, 236, 26, 12, 124, 236, 26]);
        const gl = fx.glStage.gl;
        let worst = { run: 0, clock: 0, x: 0, limit: Infinity };
        let frames = 0;
        for (let step = 0; step <= 40; step++) {
          const clock = step * 0.25;
          drawFixture(fx, { trackRects, charge: [0.64, 0.38], surge: [step % 4 === 0 ? 1 : 0, 0], clock });
          const L = readLuma(fx);
          const limit = Math.round((26 + 6) * (L.bh / h));
          for (let x = 0; x < L.bw; x++) {
            let run = 0;
            for (let y = 0; y < L.bh; y++) {
              const i = (y * L.bw + x) * 4;
              const luma = 0.2126 * L.buf[i] + 0.7152 * L.buf[i + 1] + 0.0722 * L.buf[i + 2];
              run = luma > 200 ? run + 1 : 0;
              if (run > worst.run) worst = { run, clock, x, limit };
            }
          }
          frames++;
        }
        const sy = gl.drawingBufferHeight / h;
        return need(worst.run <= worst.limit,
          `${frames} frames; tallest bright column run ${(worst.run / sy).toFixed(1)} px (limit 32 px) at uClock ${worst.clock}s, x ${(worst.x / (gl.drawingBufferWidth / w)).toFixed(1)} px.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion draws the same frame twice',
    expect: 'pass',
    why: 'With uClock fixed at 0 (what reduced motion uses), draws a fixture with frost and both arcs twice and compares every byte of the two buffers.',
    run: async () => {
      const fx = await createFixture(220, 150, '');
      try {
        const opts = {
          haloRects: new Float32Array([30, 20, 100, 36, 0, 0, 0, 0, 0, 0, 0, 0]),
          halo: new Float32Array([1, 0, 0]),
          trackRects: new Float32Array([20, 80, 180, 24, 20, 112, 180, 24]),
          charge: [0.64, 0.38],
          clock: 0,
        };
        drawFixture(fx, opts);
        const a = readLuma(fx).buf.slice();
        drawFixture(fx, opts);
        const b = readLuma(fx).buf;
        let diff = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
        let bright = 0;
        for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] > 600) bright++;
        return need(diff === 0 && bright > 50,
          `${diff} of ${a.length} bytes differ between two static frames; ${bright} bright frost or arc pixels.`);
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'frost-arc form',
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
