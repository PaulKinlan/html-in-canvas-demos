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
import { geometryUnit, cssZoom } from '/lib/surface.js';

banner();

// Four glow colours per palette, linear 0..1, plus CSS colours for the 2D route.
const PALETTES = {
  siri: {
    label: 'Siri',
    a: [1.0, 0.24, 0.6], b: [0.545, 0.361, 0.965], c: [0.133, 0.827, 0.933], d: [1.0, 0.624, 0.263],
    css: ['#ff3d9a', '#8b5cf6', '#22d3ee', '#ff9f43'],
  },
  timer: {
    label: 'timer',
    a: [1.0, 0.69, 0.125], b: [1.0, 0.416, 0.239], c: [1.0, 0.239, 0.431], d: [1.0, 0.82, 0.4],
    css: ['#ffb020', '#ff6a3d', '#ff3d6e', '#ffd166'],
  },
  weather: {
    label: 'weather',
    a: [0.22, 0.741, 0.973], b: [0.133, 0.827, 0.933], c: [0.655, 0.953, 0.816], d: [0.388, 0.4, 0.945],
    css: ['#38bdf8', '#22d3ee', '#a7f3d0', '#6366f1'],
  },
  alarm: {
    label: 'alarm',
    a: [0.957, 0.447, 0.714], b: [0.753, 0.518, 0.988], c: [0.984, 0.443, 0.522], d: [0.992, 0.902, 0.541],
    css: ['#f472b6', '#c084fc', '#fb7185', '#fde68a'],
  },
};

const PRESETS = {
  timer: { palette: 'timer', text: () => `Timer set for 10 minutes. It ends at ${hhmm(new Date(Date.now() + 600000))}.` },
  weather: { palette: 'weather', text: () => 'Sample reply: showers this evening, 11°C now, clearing after 9 pm.' },
  alarm: { palette: 'alarm', text: () => 'Alarm set for 07:00 tomorrow.' },
};
const IDLE_TEXT = 'Tap a prompt, or start listening.';
const LISTEN_TEXT = 'Listening. Ask for a timer, the weather or an alarm.';

const stageWrap = document.getElementById('siri-stage');
const viewportEl = document.getElementById('siri-viewport');
const canvas = document.getElementById('siri-canvas');
const cardEl = document.getElementById('siri-card');
const clockEl = document.getElementById('siri-clock');
const dateEl = document.getElementById('siri-date');
const stateOut = document.getElementById('siri-state');
const transcriptOut = document.getElementById('siri-transcript');
const voiceBtn = document.getElementById('siri-voice');
const chips = Array.from(cardEl.querySelectorAll('.siri-chip'));
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('siri-hud');
const noticeEl = document.getElementById('siri-notice');
const pillEl = document.getElementById('siri-pill');
const reducedChk = document.getElementById('chk-reduced');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

// #region capsule-shader
const SIRI_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;      // card size in CSS px
uniform float uTime;
uniform vec4 uCaps;      // capsule centre x, y, half width, half height (CSS px)
uniform float uPulse;    // 0 idle, 1 listening
uniform float uLevel;    // made-up voice level 0..1
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;

out vec4 outColor;

vec3 siri(float t) {
  t = fract(t) * 4.0;
  float f = smoothstep(0.0, 1.0, fract(t));
  if (t < 1.0) return mix(uColA, uColB, f);
  if (t < 2.0) return mix(uColB, uColC, f);
  if (t < 3.0) return mix(uColC, uColD, f);
  return mix(uColD, uColA, f);
}

void main() {
  vec2 px = vUv * uSize;
  float level = uLevel * uPulse;
  vec2 halfSz = uCaps.zw * vec2(1.0 + 0.03 * uPulse + 0.03 * level, 1.0 + 0.12 * uPulse + 0.22 * level);
  vec2 p = px - uCaps.xy;

  // Capsule = a horizontal segment with radius halfSz.y. d < 0 inside.
  float hx = max(halfSz.x - halfSz.y, 0.0);
  vec2 v = p - vec2(clamp(p.x, -hx, hx), 0.0);
  float dist = length(v);
  float d = dist - halfSz.y;
  vec2 n = dist > 0.0001 ? v / dist : vec2(0.0, 1.0);

  float ang = atan(p.y, p.x * (halfSz.y / max(halfSz.x, 1.0))) / 6.2831853 + 0.5;
  float spin = uTime * (0.05 + 0.22 * uPulse);
  vec3 rim = siri(ang + spin);

  // Night background lit by a coloured halo round the capsule.
  vec2 q = vUv - 0.5;
  vec3 bg = vec3(0.016, 0.018, 0.035) + vec3(0.02, 0.012, 0.04) * (1.0 - dot(q, q) * 2.0);
  float halo = exp(-max(d, 0.0) / (34.0 + 26.0 * uPulse + 30.0 * level));
  bg += siri(ang * 0.5 + spin * 0.5 + 0.2) * halo * (0.18 + 0.14 * uPulse + 0.18 * level);

  vec4 tex = texture(uTex, vUv);
  // texElementSubImage2D() leaves the texture in straight alpha, so mix by alpha.
  vec3 outside = mix(bg, tex.rgb, tex.a);

  // Glass band: magnify towards the centre line, push samples outwards near the rim,
  // and give each colour channel its own magnification so edges split into fringes.
  float depth = clamp(-d / halfSz.y, 0.0, 1.0);
  float edge = pow(1.0 - depth, 3.0);
  float disp = 0.022 + 0.025 * uPulse + 0.025 * level;
  vec2 mag = vec2(0.9, 0.7);
  vec2 bend = n * edge * halfSz.y * (0.55 + 0.25 * uPulse);
  vec4 tR = texture(uTex, (uCaps.xy + p * (mag - disp) + bend * (1.0 - 4.0 * disp)) / uSize);
  vec4 tG = texture(uTex, (uCaps.xy + p * mag + bend) / uSize);
  vec4 tB = texture(uTex, (uCaps.xy + p * (mag + disp) + bend * (1.0 + 4.0 * disp)) / uSize);
  vec3 glassBg = bg * 0.55 + rim * 0.06 + vec3(0.03, 0.03, 0.05);
  vec3 inside = vec3(
    mix(glassBg.r, tR.r, tR.a),
    mix(glassBg.g, tG.g, tG.a),
    mix(glassBg.b, tB.b, tB.a)
  );
  float spec = exp(-pow(abs((p.y + halfSz.y * 0.55) / (halfSz.y * 0.16)), 2.0))
             * smoothstep(halfSz.x, halfSz.x - halfSz.y * 1.2, abs(p.x));
  inside += vec3(spec * 0.16);
  inside += rim * exp(min(d, 0.0) / 2.5) * (0.55 + 0.45 * uPulse);
  inside = mix(inside, inside * 0.92 + rim * 0.05, 0.4);

  float inMask = 1.0 - smoothstep(-0.75, 0.75, d);
  vec3 col = mix(outside, inside, inMask);

  // Bright rim line and an outer glow that swells with the pulse.
  float line = exp(-abs(d) / (1.4 + 1.6 * uPulse));
  float glow = smoothstep(-1.0, 1.0, d) * exp(-max(d, 0.0) / (7.0 + 8.0 * uPulse + 10.0 * level));
  col += rim * (line * (0.85 + 0.3 * uPulse) + glow * (0.35 + 0.25 * uPulse + 0.3 * level));

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
// #endregion capsule-shader

function setUniforms(gl, uniform, { time, caps, pulse, level, palette }) {
  const pal = PALETTES[palette] || PALETTES.siri;
  gl.uniform1f(uniform('uTime'), time);
  gl.uniform4f(uniform('uCaps'), caps[0], caps[1], caps[2], caps[3]);
  gl.uniform1f(uniform('uPulse'), pulse);
  gl.uniform1f(uniform('uLevel'), level);
  gl.uniform3fv(uniform('uColA'), pal.a);
  gl.uniform3fv(uniform('uColB'), pal.b);
  gl.uniform3fv(uniform('uColC'), pal.c);
  gl.uniform3fv(uniform('uColD'), pal.d);
}

const BG = [0.016, 0.018, 0.035, 1];

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  cardW: 354,
  cardH: 500,
  caps: [177, 200, 150, 16],
  listening: false,
  preset: '',
  palette: 'siri',
  pulse: 0,
  level: 0,
  flare: 0,
  uploads: 0,
  paints: 0,
  draws: 0,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
  lastAt: 0,
};

let stage = null;
let ctx2d = null;

const pad2 = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

function tickClock() {
  const now = new Date();
  const text = `${hhmm(now)}:${pad2(now.getSeconds())}`;
  if (clockEl.textContent !== text) {
    clockEl.textContent = text;
    clockEl.dateTime = text;
  }
  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  if (dateEl.textContent !== date) dateEl.textContent = date;
}

function scheduleClock() {
  tickClock();
  setTimeout(scheduleClock, 1000 - (Date.now() % 1000) + 8);
}

function offsetWithin(el, root) {
  let x = 0, y = 0, node = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y };
}

// #region capsule-geometry
function measureCapsule() {
  const fs = parseFloat(getComputedStyle(clockEl).fontSize) || 64;
  const at = offsetWithin(clockEl, cardEl);
  const cx = at.x + clockEl.offsetWidth / 2;
  const cy = at.y + clockEl.offsetHeight * 0.52;
  const hw = Math.min(clockEl.offsetWidth / 2 + fs * 0.32, state.cardW / 2 - 10);
  const hh = fs * 0.25;
  state.caps = [cx, cy, hw, hh];
}
// #endregion capsule-geometry

// #region hit-sync
const unitCache = { key: '', unit: 1 };
let lastGeoKey = '';

function cachedGeometryUnit(cv, el, cssW) {
  const key = `${cv.width}x${cv.height}/${cv.clientWidth}x${cv.clientHeight}/${Math.round(cssW)}/${cssZoom(el)}`;
  if (unitCache.key !== key) {
    unitCache.unit = geometryUnit(cv, el, cssW);
    unitCache.key = key;
    lastGeoKey = '';
  }
  return unitCache.unit;
}

function syncCardGeometry() {
  if (!('updateElementGeometry' in HTMLCanvasElement.prototype) || !canvas.contains(cardEl)) return;
  const unit = cachedGeometryUnit(canvas, cardEl, state.cardW);
  const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  canvas.updateElementGeometry(cardEl, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
  cardEl.dataset.hitTick = cardEl.dataset.hitTick === '1' ? '0' : '1';
}

function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 354;
  const h = canvas.clientHeight || viewportEl.clientHeight || 500;
  if (w === state.cardW && h === state.cardH && cardEl.style.getPropertyValue('--card-w')) return false;
  state.cardW = w;
  state.cardH = h;
  cardEl.style.setProperty('--card-w', `${w}px`);
  cardEl.style.setProperty('--card-h', `${h}px`);
  unitCache.key = '';
  lastGeoKey = '';
  if (state.backend !== 'plain') canvas.requestPaint?.();
  return true;
}
// #endregion hit-sync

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
  hudEl.textContent = 'Plain HTML card active.';
}

function frameTime() {
  return isReduced() ? 0 : performance.now() / 1000;
}

function drawWebGL(time) {
  if (!stage || stage.lost || !canvas.contains(cardEl) || !stage.has(cardEl)) return;
  if (!stage.begin(BG)) return;
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    setUniforms(gl, uniform, {
      time,
      caps: state.caps,
      pulse: Math.max(state.pulse, state.flare * 0.8),
      level: state.level,
      palette: state.palette,
    });
  });
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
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
  ctx2d.reset();
  ctx2d.scale(dpr, dpr);
  ctx2d.fillStyle = '#05060b';
  ctx2d.fillRect(0, 0, w, h);
  const [cx, cy, hw, hh] = state.caps;
  const pal = PALETTES[state.palette];
  const grad = ctx2d.createLinearGradient(cx - hw, 0, cx + hw, 0);
  pal.css.forEach((c, i) => grad.addColorStop(i / (pal.css.length - 1), c));
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  ctx2d.save();
  ctx2d.shadowColor = pal.css[1];
  ctx2d.shadowBlur = 22 + 22 * state.pulse;
  ctx2d.lineWidth = 3;
  ctx2d.strokeStyle = grad;
  ctx2d.beginPath();
  ctx2d.roundRect(cx - hw, cy - hh, hw * 2, hh * 2, hh);
  ctx2d.stroke();
  ctx2d.restore();
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function drawFrame(time = frameTime()) {
  if (state.backend === 'webgl2') drawWebGL(time);
  else if (state.backend === '2d') draw2D();
}

function voiceLevel(t) {
  const a = Math.sin(t * 6.3) * Math.sin(t * 1.7 + 1.0);
  const b = Math.sin(t * 11.1 + 0.4) * 0.35;
  return Math.max(0, Math.min(1, 0.5 + 0.45 * a + b * 0.5));
}

function startLoop() {
  if (state.rafId || state.backend === 'plain' || isReduced() || !state.onScreen) return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || document.hidden || state.backend === 'plain' || isReduced()) return;
    const dt = Math.min(0.05, (now - state.lastAt) / 1000);
    state.lastAt = now;
    const t = now / 1000;
    state.pulse += ((state.listening ? 1 : 0) - state.pulse) * Math.min(1, dt * 5);
    state.level = state.listening ? voiceLevel(t) : state.level * (1 - Math.min(1, dt * 6));
    state.flare = Math.max(0, state.flare - dt * 1.4);
    drawFrame(t);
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

function snapForReduced() {
  state.pulse = state.listening ? 1 : 0;
  state.level = state.listening ? 0.6 : 0;
  state.flare = 0;
}

function kick() {
  if (isReduced()) {
    snapForReduced();
    drawFrame(0);
  } else {
    startLoop();
  }
}

// The shared notice comes from /shared/learn.js once the page is in the generated menu.
// Until then (and if it is missing) the page adds its own, and removes it when motion is allowed.
function syncMotionWarn() {
  const own = document.querySelector('.motion-warn[data-siri]');
  const shared = document.querySelector('.motion-warn:not([data-siri])');
  if (reducedQuery.matches && !shared) {
    if (own) return;
    const aside = document.createElement('aside');
    aside.className = 'motion-warn';
    aside.dataset.siri = '';
    aside.setAttribute('role', 'note');
    aside.innerHTML = '<p><b>Reduced motion is on.</b> The hue drift and the listening pulse are paused. The glass band still refracts the clock, and the clock still ticks once a second.</p>';
    stageWrap.before(aside);
  } else if (own) {
    own.remove();
  }
}

function updatePill() {
  pillEl.textContent = `${state.listening ? 'listening' : 'idle'} · ${PALETTES[state.palette].label}`;
}

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: SIRI_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('The WebGL 2 context was lost, so this is the plain HTML card.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        state.backend = 'webgl2';
        lastGeoKey = '';
        canvas.requestPaint?.();
      },
    });
    hudEl.textContent = 'ElementGL capsule shader ready. Tap Start listening or a prompt.';
  } catch (err) {
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 failed (${err.message}); using ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('No 2D canvas context either, so this is the plain HTML card.');
  else hudEl.textContent = '2D drawElementImage() route: the capsule is a stroke, with no refraction.';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is not available in this browser, so this is the plain HTML card.');
}

canvas.addEventListener('paint', () => {
  state.paints++;
  measureCapsule();
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    if (stage.begin(BG)) {
      stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL(frameTime());
  } else if (state.backend === '2d') {
    draw2D();
  }
});

voiceBtn.addEventListener('click', () => {
  state.listening = !state.listening;
  voiceBtn.setAttribute('aria-pressed', String(state.listening));
  voiceBtn.textContent = state.listening ? 'Stop listening' : 'Start listening';
  stateOut.textContent = state.listening ? 'Listening' : 'Idle';
  transcriptOut.textContent = state.listening
    ? LISTEN_TEXT
    : (state.preset ? PRESETS[state.preset].text() : IDLE_TEXT);
  updatePill();
  kick();
});

for (const chip of chips) {
  chip.addEventListener('click', () => {
    const key = chip.dataset.preset;
    state.preset = state.preset === key ? '' : key;
    state.palette = state.preset ? PRESETS[state.preset].palette : 'siri';
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.preset === state.preset));
    transcriptOut.textContent = state.preset ? PRESETS[state.preset].text() : (state.listening ? LISTEN_TEXT : IDLE_TEXT);
    if (state.preset && !isReduced()) state.flare = 1;
    updatePill();
    kick();
  });
}

reducedChk.addEventListener('change', () => {
  if (isReduced()) {
    stopLoop();
    snapForReduced();
    drawFrame(0);
  } else {
    startLoop();
  }
});
// The change event reached the page late (over 300 ms) in headless Canary while the
// shader loop ran, so a cheap poll of .matches backs it up. Each change is handled once.
let lastReducedMedia = reducedQuery.matches;
function onMotionPreference() {
  if (reducedQuery.matches === lastReducedMedia) return;
  lastReducedMedia = reducedQuery.matches;
  syncMotionWarn();
  if (isReduced()) {
    stopLoop();
    snapForReduced();
    drawFrame(0);
  } else {
    startLoop();
  }
}
reducedQuery.addEventListener?.('change', onMotionPreference);
setInterval(onMotionPreference, 100);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLoop();
  else startLoop();
});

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
    if (measureCard()) {
      measureCapsule();
      drawFrame();
    }
  }).observe(viewportEl);
}

measureCard();
syncMotionWarn();
setTimeout(syncMotionWarn, 2000);
scheduleClock();
measureCapsule();
if (isReduced()) snapForReduced();
updatePill();
if (state.backend !== 'plain') canvas.requestPaint?.();
startLoop();

// ---- Live checks (isolated testStage() fixtures) ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const dprC = () => Math.min(window.devicePixelRatio || 1, 3);
const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

async function createFixture(w, h, markup) {
  if (!glSupported) throw new Error('WebGL 2 texElementSubImage2D() unavailable');
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  cv.width = w;
  cv.height = h;
  cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
  cv.innerHTML = markup;
  testStage().append(cv);
  const glStage = new ElementGL(cv, {
    fragment: SIRI_FRAG,
    attributes: { preserveDrawingBuffer: true },
  });
  const done = async () => {
    glStage.dispose();
    cv.remove();
    window.__gfx?.active?.();
    window.__gfx?.retire?.(cv);
    await sleep(230);
    window.__gfx?.release?.(cv);
  };
  return { cv, glStage, done };
}

function drawFixture(fx, card, w, h, opts) {
  fx.glStage.begin(BG);
  fx.glStage.quad(card, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
    setUniforms(g, uniform, { time: 0, pulse: 0, level: 0, palette: 'siri', ...opts });
  });
  return fx.glStage.gl;
}

// One device-pixel row of the drawing buffer at a CSS y.
function readRow(gl, cssY, h) {
  const dbw = gl.drawingBufferWidth, dbh = gl.drawingBufferHeight;
  const y = Math.max(0, Math.min(dbh - 1, Math.round((1 - cssY / h) * dbh)));
  const row = new Uint8Array(dbw * 4);
  gl.readPixels(0, y, dbw, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
  return row;
}

function readAt(gl, cssX, cssY, w, h) {
  const px = new Uint8Array(4);
  const x = Math.max(0, Math.min(gl.drawingBufferWidth - 1, Math.round((cssX / w) * gl.drawingBufferWidth)));
  const y = Math.max(0, Math.min(gl.drawingBufferHeight - 1, Math.round((1 - cssY / h) * gl.drawingBufferHeight)));
  gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

// First device column at or after `from` where channel ch passes 128, or -1.
function firstAbove(row, ch, from, to) {
  for (let x = from; x < to; x++) if (row[x * 4 + ch] > 128) return x;
  return -1;
}

const fxCard = (w, h, inner = '') =>
  `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;color:#fff;font:700 40px/1 system-ui,sans-serif;">${inner}</div>`;

runTests(testsBody, [
  {
    name: 'ElementGL uploads a transparent clock card with gl.getError() === 0',
    expect: 'pass',
    why: 'Makes one ElementGL WebGL 2 context on a fixture, uploads a card holding a <time> element with texElementSubImage2D(), draws the capsule shader and reads gl.getError().',
    run: async () => {
      const w = 300, h = 180;
      const fx = await createFixture(w, h, fxCard(w, h,
        '<time class="fx-time" datetime="12:34:56" style="position:absolute;left:40px;top:70px;font-variant-numeric:tabular-nums">12:34:56</time>'));
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        const up = fx.glStage.upload(card);
        const gl = drawFixture(fx, card, w, h, { caps: [150, 90, 120, 12] });
        const err = gl.getError();
        return need(up && up.w > 0 && up.h > 0 && err === gl.NO_ERROR, `uploaded ${up?.w}x${up?.h} texture, gl.getError()=${err}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The drawing buffer is scaled by devicePixelRatio, on a fixture and on the demo',
    expect: 'pass',
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight with the CSS size times devicePixelRatio (capped at 3), then reads the demo canvas size without drawing to it.',
    run: async () => {
      const w = 240, h = 150;
      const fx = await createFixture(w, h, fxCard(w, h, '<span style="position:absolute;left:20px;top:50px">09:41</span>'));
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const gl = drawFixture(fx, card, w, h, { caps: [120, 70, 90, 10] });
        const dpr = dprC();
        const ew = Math.round(w * dpr), eh = Math.round(h * dpr);
        const fxOk = gl.drawingBufferWidth === ew && gl.drawingBufferHeight === eh;
        let live = 'demo not on WebGL';
        let liveOk = true;
        if (state.backend === 'webgl2') {
          const lw = Math.round(canvas.clientWidth * dpr), lh = Math.round(canvas.clientHeight * dpr);
          liveOk = Math.abs(canvas.width - lw) <= 1 && Math.abs(canvas.height - lh) <= 1;
          live = `demo ${canvas.width}x${canvas.height} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px`;
        }
        return need(fxOk && liveOk, `DPR ${dpr}: fixture buffer ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} (expected ${ew}x${eh}); ${live}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Inside the band a white stroke is magnified and split into colour; outside it is not',
    expect: 'pass',
    why: 'Draws a 14 px white bar 70 px right of the capsule centre and scans one row through the band and one above it for the first column where red, green and blue each pass 128.',
    run: async () => {
      const w = 300, h = 160;
      const fx = await createFixture(w, h, fxCard(w, h,
        '<div style="position:absolute;left:220px;top:0;width:14px;height:160px;background:#fff"></div>'));
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const gl = drawFixture(fx, card, w, h, { caps: [150, 80, 120, 34] });
        const dbw = gl.drawingBufferWidth;
        const from = Math.round((150 / w) * dbw), to = Math.round((290 / w) * dbw);
        const inRow = readRow(gl, 80, h);
        const outRow = readRow(gl, 12, h);
        const inR = firstAbove(inRow, 0, from, to), inG = firstAbove(inRow, 1, from, to), inB = firstAbove(inRow, 2, from, to);
        const outR = firstAbove(outRow, 0, from, to), outG = firstAbove(outRow, 1, from, to), outB = firstAbove(outRow, 2, from, to);
        const dispIn = inR - inB;
        const dispOut = Math.abs(outR - outB);
        return need(
          inR > 0 && inB > 0 && outR > 0 && outB > 0 && dispIn >= 4 && dispOut <= 1 && inG > outG + 4,
          `bar edge in band R=${inR} G=${inG} B=${inB} (split ${dispIn} px); above band R=${outR} G=${outG} B=${outB} (split ${dispOut} px); green edge moved ${inG - outG} device px outwards.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'A translucent pressed chip composites as straight alpha, not premultiplied',
    expect: 'pass',
    why: 'Draws a box with background rgba(255,255,255,0.16), the pressed chip colour, away from the capsule and reads its centre. The shader mixes by tex.a, so the pixel should land near 16% white over the background. My first version used the premultiplied formula bg * (1 - a) + rgb and the chip came out pure white.',
    run: async () => {
      const w = 240, h = 160;
      const fx = await createFixture(w, h, fxCard(w, h,
        '<div style="position:absolute;left:20px;top:20px;width:100px;height:60px;background:rgba(255,255,255,0.16)"></div>'));
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const gl = drawFixture(fx, card, w, h, { caps: [180, 140, 40, 8] });
        const box = readAt(gl, 70, 50, w, h);
        const bare = readAt(gl, 70, 110, w, h);
        const avg = (box[0] + box[1] + box[2]) / 3;
        const bareAvg = (bare[0] + bare[1] + bare[2]) / 3;
        const expect = bareAvg * 0.84 + 255 * 0.16;
        return need(
          Math.abs(avg - expect) < 22 && avg < 120,
          `chip pixel rgb(${box.slice(0, 3).join(',')}) avg ${avg.toFixed(0)}, background rgb(${bare.slice(0, 3).join(',')}); straight-alpha mix predicts ${expect.toFixed(0)}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Toggling a voice <button> repaints the card and the pulse swells the glow',
    expect: 'pass',
    why: 'Clicks a fixture voice button that flips aria-pressed and its label, waits for the paint event that change causes, then compares glow brightness 20 px above the capsule at uPulse 0 and at uPulse 1 with a full voice level.',
    run: async () => {
      const w = 300, h = 180;
      const fx = await createFixture(w, h, fxCard(w, h,
        '<span style="position:absolute;left:60px;top:40px">12:34</span>' +
        '<button type="button" class="fx-voice" aria-pressed="false" style="position:absolute;left:20px;top:126px;width:260px;height:40px;font:700 14px system-ui">Start listening</button>'));
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        const btn = card.querySelector('.fx-voice');
        btn.addEventListener('click', () => {
          const on = btn.getAttribute('aria-pressed') !== 'true';
          btn.setAttribute('aria-pressed', String(on));
          btn.textContent = on ? 'Stop listening' : 'Start listening';
        });
        const caps = [150, 60, 110, 26];
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        let gl = drawFixture(fx, card, w, h, { caps, pulse: 0, level: 0 });
        const a = readAt(gl, 150, 60 - 26 - 20, w, h);
        const painted = new Promise((r) => fx.cv.addEventListener('paint', () => r(true), { once: true }));
        btn.click();
        const didPaint = await Promise.race([painted, sleep(1500).then(() => false)]);
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        gl = drawFixture(fx, card, w, h, { caps, pulse: 1, level: 1 });
        const b = readAt(gl, 150, 60 - 26 - 20, w, h);
        const sa = a[0] + a[1] + a[2], sb = b[0] + b[1] + b[2];
        return need(
          btn.getAttribute('aria-pressed') === 'true' && didPaint && sb > sa + 40,
          `aria-pressed=${btn.getAttribute('aria-pressed')}, paint after click=${didPaint}; glow sum idle ${sa} rgb(${a.slice(0, 3).join(',')}), listening ${sb} rgb(${b.slice(0, 3).join(',')}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Card fills the canvas and elementsFromPoint() hits the bottom button where it is drawn',
    expect: 'pass',
    why: 'Sizes a fixture card with left/top 0 and --card-w/--card-h from the canvas (not inset: 0), syncs updateElementGeometry() with geometryUnit(), and probes the voice button at its drawn position, 2 px inside its top edge and 3 px above it. Also reads the size of the demo card against its canvas.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) throw new Error('updateElementGeometry() unavailable');
      const w = 340, h = 300;
      const fx = await createFixture(w, h,
        '<article class="fx-card" drawable style="position:absolute;left:0;top:0;width:var(--card-w,100%);height:var(--card-h,300px);box-sizing:border-box;padding:16px;display:flex;flex-direction:column;gap:10px;background:transparent;color:#fff;font:14px system-ui,sans-serif;">' +
        '<time style="align-self:center;font:700 48px/1 system-ui;font-variant-numeric:tabular-nums">12:34:56</time>' +
        '<div style="margin-top:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px"><button type="button" style="min-height:40px">Timer</button><button type="button" style="min-height:40px">Weather</button><button type="button" class="fx-chip" style="min-height:40px">Alarm</button></div>' +
        '<button type="button" class="fx-voice" style="min-height:48px">Start listening</button></article>');
      try {
        const card = fx.cv.querySelector('.fx-card');
        card.style.setProperty('--card-w', `${fx.cv.clientWidth}px`);
        card.style.setProperty('--card-h', `${fx.cv.clientHeight}px`);
        await nextPaint(fx.cv);
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        drawFixture(fx, card, w, h, { caps: [170, 40, 140, 12] });
        const unit = geometryUnit(fx.cv, card, w);
        fx.cv.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
        card.dataset.hitTick = '1';
        await twoFrames();

        const voice = card.querySelector('.fx-voice');
        const chip = card.querySelector('.fx-chip');
        const cr = fx.cv.getBoundingClientRect();
        const kr = card.getBoundingClientRect();
        const fxHeightDiff = Math.abs(card.offsetHeight - fx.cv.clientHeight);
        const fxRectDiff = Math.abs(kr.height - cr.height);
        const at = offsetWithin(voice, card);
        const drawnTop = cr.top + at.y;
        const drawnX = cr.left + at.x + voice.offsetWidth / 2;
        const offset = voice.getBoundingClientRect().top - drawnTop;
        const hitMid = document.elementsFromPoint(drawnX, drawnTop + voice.offsetHeight / 2).includes(voice);
        const hitTop = document.elementsFromPoint(drawnX, drawnTop + 2).includes(voice);
        const missAbove = !document.elementsFromPoint(drawnX, drawnTop - 3).includes(voice);
        const ca = offsetWithin(chip, card);
        const hitChip = document.elementsFromPoint(cr.left + ca.x + chip.offsetWidth / 2, cr.top + ca.y + chip.offsetHeight / 2).includes(chip);

        let live = 'demo not drawn in a canvas';
        let liveOk = true;
        if (state.backend !== 'plain') {
          // Bring the demo into view, probe and scroll back in one task, so no frame is painted scrolled.
          const savedY = scrollY;
          const savedX = scrollX;
          canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
          const lr = canvas.getBoundingClientRect();
          const lk = cardEl.getBoundingClientRect();
          const lHeight = Math.abs(cardEl.offsetHeight - canvas.clientHeight);
          const lRect = Math.abs(lk.height - lr.height);
          const probe = (el) => {
            const pa = offsetWithin(el, cardEl);
            const dy = el.getBoundingClientRect().top - (lr.top + pa.y);
            const hit = document.elementsFromPoint(lr.left + pa.x + el.offsetWidth / 2, lr.top + pa.y + el.offsetHeight / 2).includes(el);
            return { dy, hit };
          };
          const pv = probe(voiceBtn);
          const pc = probe(chips[chips.length - 1]);
          scrollTo(savedX, savedY);
          const restored = Math.abs(scrollY - savedY) < 1;
          liveOk = lHeight <= 1 && lRect <= 2 && Math.abs(pv.dy) <= 1 && Math.abs(pc.dy) <= 1 && pv.hit && pc.hit && restored;
          live = `demo card ${cardEl.offsetHeight} vs canvas ${canvas.clientHeight} px (rect diff ${lRect.toFixed(1)}); live elementsFromPoint: Start listening hit=${pv.hit} dy=${pv.dy.toFixed(1)}, Wake at 7 hit=${pc.hit} dy=${pc.dy.toFixed(1)}, scroll restored=${restored}`;
        }
        return need(
          fxHeightDiff <= 1 && fxRectDiff <= 2 && Math.abs(offset) <= 1 && hitMid && hitTop && missAbove && hitChip && liveOk,
          `fixture card ${card.offsetHeight} vs canvas ${fx.cv.clientHeight} px (rect diff ${fxRectDiff.toFixed(1)}); voice button offset ${offset.toFixed(1)} px, hit centre=${hitMid}, 2 px inside top=${hitTop}, 3 px above missed=${missAbove}, chip hit=${hitChip}; ${live}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion frames are identical, and the time uniform is what moves the glow',
    expect: 'pass',
    why: 'Draws the same fixture twice at uTime=0 and uPulse=0, as the page does under reduced motion, and compares three pixels round the rim; then draws at uTime=5 to show the hue drift is the only thing that changes.',
    run: async () => {
      const w = 220, h = 140;
      const fx = await createFixture(w, h, fxCard(w, h, '<span style="position:absolute;left:40px;top:50px">07:00</span>'));
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const caps = [110, 70, 90, 18];
        const pts = [[110, 70 - 18], [110 - 90, 70], [110 + 60, 70 + 18]];
        const sample = (gl) => pts.map(([x, y]) => Array.from(readAt(gl, x, y, w, h).slice(0, 3)).join(','));
        const a = sample(drawFixture(fx, card, w, h, { caps, time: 0 }));
        const b = sample(drawFixture(fx, card, w, h, { caps, time: 0 }));
        const c = sample(drawFixture(fx, card, w, h, { caps, time: 5 }));
        const same = a.every((v, i) => v === b[i]);
        const moved = a.some((v, i) => v !== c[i]);
        return need(same && moved, `two uTime=0 frames matched at ${a.map((v) => `rgb(${v})`).join(', ')}; uTime=5 changed ${a.filter((v, i) => v !== c[i]).length} of 3 pixels.`);
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'siri-glow capsule',
      ink: async () => {
        if (state.backend === 'plain') return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas backing store ${mp.toFixed(2)} MP is over the 4 MP limit`);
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
      rescue: () => enterPlainFallback('The canvas drew blank after the live checks, so this is the plain HTML card.'),
    },
  ]),
]);
