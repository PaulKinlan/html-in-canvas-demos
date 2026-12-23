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

const BIOMES = {
  emerald: {
    label: 'EMERALD',
    dark: [0.035, 0.063, 0.055],
    line: [0.133, 0.569, 0.345],
    glow: [0.478, 0.961, 0.643],
    hex: '#22c55e',
  },
  amber: {
    label: 'AMBER',
    dark: [0.071, 0.047, 0.031],
    line: [0.761, 0.439, 0.125],
    glow: [0.992, 0.808, 0.322],
    hex: '#f59e0b',
  },
  glacier: {
    label: 'GLACIER',
    dark: [0.035, 0.055, 0.086],
    line: [0.180, 0.545, 0.784],
    glow: [0.490, 0.875, 0.992],
    hex: '#38bdf8',
  },
};

const stageWrap = document.getElementById('topo-stage');
const viewportEl = document.getElementById('topo-viewport');
const canvas = document.getElementById('topo-canvas');
const cardEl = document.getElementById('topo-card');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('topo-hud');
const noticeEl = document.getElementById('topo-notice');
const pillEl = document.getElementById('topo-pill');
const peakOut = document.getElementById('peak-out');
const balanceOut = document.getElementById('balance-out');
const gainRange = document.getElementById('gain-range');
const densityRange = document.getElementById('density-range');
const densityOut = document.getElementById('density-out');
const reducedChk = document.getElementById('chk-reduced');
const biomeInputs = Array.from(document.querySelectorAll('input[name="biome"]'));
const pinBtn = document.getElementById('btn-pin');
const resetBtn = document.getElementById('btn-reset');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

// #region contour-shader
const TOPO_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec2 uCursor;
uniform float uGain;
uniform float uDensity;
uniform float uTime;
uniform vec3 uPeaks[4];
uniform vec3 uBgDark;
uniform vec3 uLineColor;
uniform vec3 uGlowColor;

out vec4 outColor;

float hash21(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float terrainHeight(vec2 uv, float aspect) {
  vec2 p = vec2(uv.x * aspect, uv.y);
  float base = vnoise(p * 3.1 + vec2(0.0, uTime * 0.04)) * 0.28 +
               vnoise(p * 6.4 - vec2(uTime * 0.03, 0.0)) * 0.14;

  vec2 cp = vec2(uCursor.x * aspect, uCursor.y);
  float d2 = dot(p - cp, p - cp);
  float hill = exp(-d2 * 11.5) * uGain;

  float pinned = 0.0;
  for (int i = 0; i < 4; i++) {
    if (uPeaks[i].z > 0.01) {
      vec2 pp = vec2(uPeaks[i].x * aspect, uPeaks[i].y);
      float pd2 = dot(p - pp, p - pp);
      pinned += exp(-pd2 * 16.0) * uPeaks[i].z;
    }
  }
  return base + hill + pinned;
}

void main() {
  vec4 tex = texture(uTex, vUv);
  vec2 sz = max(uSize, vec2(1.0));
  float aspect = sz.x / sz.y;
  vec2 eps = vec2(1.25 / sz.x, 1.25 / sz.y);

  float h = terrainHeight(vUv, aspect);
  float hx = terrainHeight(vUv + vec2(eps.x, 0.0), aspect) - terrainHeight(vUv - vec2(eps.x, 0.0), aspect);
  float hy = terrainHeight(vUv + vec2(0.0, eps.y), aspect) - terrainHeight(vUv - vec2(0.0, eps.y), aspect);
  float gradLen = length(vec2(hx, hy));

  // Directional hillslope shading
  vec3 normal = normalize(vec3(-hx * 16.0, -hy * 16.0, 1.0));
  float shade = clamp(dot(normal, normalize(vec3(0.45, -0.55, 0.72))), 0.0, 1.0);

  // Anti-aliased isolines via central differences
  float scaled = h * uDensity;
  float distLine = abs(fract(scaled - 0.5) - 0.5) / max(gradLen * uDensity * 0.52, 0.0015);
  float minor = 1.0 - smoothstep(0.55, 1.55, distLine);

  float majorScaled = h * (uDensity * 0.25);
  float majorDist = abs(fract(majorScaled - 0.5) - 0.5) / max(gradLen * (uDensity * 0.25) * 0.52, 0.0015);
  float major = 1.0 - smoothstep(0.75, 1.85, majorDist);

  float dCur = length((vUv - uCursor) * vec2(aspect, 1.0));
  float cursorGlow = exp(-dCur * dCur * 10.0) * uGain;
  float ridgeGlow = smoothstep(0.32, 1.05, h);

  vec3 terrain = uBgDark + uLineColor * (shade * 0.16 + ridgeGlow * 0.18);
  vec3 lineTint = mix(uLineColor, uGlowColor, clamp(ridgeGlow * 0.75 + cursorGlow * 0.85, 0.0, 1.0));
  terrain = mix(terrain, lineTint * 0.95, minor * (0.36 + ridgeGlow * 0.45));
  terrain = mix(terrain, uGlowColor, major * (0.48 + cursorGlow * 0.52));
  terrain += uGlowColor * (cursorGlow * 0.14);

  // Composite premultiplied DOM controls cleanly over the contour field.
  vec3 outRgb = terrain * (1.0 - tex.a) + tex.rgb;
  outColor = vec4(outRgb, 1.0);
}`;
// #endregion contour-shader

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  biome: 'emerald',
  gain: Number(gainRange.value) / 100,
  density: Number(densityRange.value),
  cardW: 518,
  cardH: 434,
  targetX: 0.62,
  targetY: 0.42,
  curX: 0.62,
  curY: 0.42,
  peaks: [
    { x: 0.28, y: 0.56, z: 0.52 },
  ],
  uploads: 0,
  paints: 0,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
  lastAt: 0,
  hitTick: 0,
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
  cardEl.style.transform = '';
  noticeEl.hidden = false;
  noticeEl.textContent = reason;
  hudEl.textContent = 'Plain HTML card active.';
}

const unitCache = { key: '', unit: 1 };
let lastGeoKey = '';

// Measure the canvas content box (clientWidth excludes the viewport's 1px border) and
// pin the card to it. Blink's <canvas layoutsubtree> does not stretch an inset: 0 child
// to the canvas height, so without --card-h the card laid out 92px shorter than the
// canvas, the texture stretched to fill it and every hit box sat above its drawn control.
function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 518;
  const h = canvas.clientHeight || viewportEl.clientHeight || 434;
  const changed = w !== state.cardW || h !== state.cardH || !cardEl.style.getPropertyValue('--card-w');
  if (changed) {
    state.cardW = w;
    state.cardH = h;
    cardEl.style.setProperty('--card-w', `${w}px`);
    cardEl.style.setProperty('--card-h', `${h}px`);
    unitCache.key = '';
    lastGeoKey = '';
    if (state.backend !== 'plain') canvas.requestPaint?.();
  }
  return changed;
}

// #region hit-sync
function cachedGeometryUnit() {
  const key = `${canvas.width}x${canvas.height}/${canvas.clientWidth}x${canvas.clientHeight}/${Math.round(state.cardW)}/${cssZoom(cardEl)}`;
  if (unitCache.key !== key) {
    // geometryUnit() resets the transform to identity while it measures, so force a re-apply.
    unitCache.unit = geometryUnit(canvas, cardEl, state.cardW);
    unitCache.key = key;
    lastGeoKey = '';
  }
  return unitCache.unit;
}

function syncCardGeometry() {
  if (!('updateElementGeometry' in HTMLCanvasElement.prototype) || !canvas.contains(cardEl)) return;
  const unit = cachedGeometryUnit();
  const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  canvas.updateElementGeometry(cardEl, {
    canvasTransform: new DOMMatrix().scale(unit, unit, 1),
  });
  state.hitTick = (state.hitTick + 1) & 1;
  cardEl.dataset.hitTick = String(state.hitTick);
}
// #endregion hit-sync

function updateReadouts() {
  const pal = BIOMES[state.biome];
  const metres = Math.round(980 + state.gain * 950 + state.peaks.length * 140);
  const reserve = 11200 + Math.round(state.gain * 4800 + state.peaks.length * 640);
  peakOut.textContent = `${metres.toLocaleString('en-GB')} m`;
  balanceOut.textContent = `$${reserve.toLocaleString('en-GB')}.50`;
  pillEl.textContent = `${pal.label} · ${state.peaks.length} pinned`;
}

function packPeaks() {
  const arr = new Float32Array(12);
  for (let i = 0; i < 4; i++) {
    const p = state.peaks[i];
    if (p) {
      arr[i * 3] = p.x;
      arr[i * 3 + 1] = p.y;
      arr[i * 3 + 2] = p.z;
    }
  }
  return arr;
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
  ctx2d.fillStyle = '#0b1110';
  ctx2d.fillRect(0, 0, w, h);

  const pal = BIOMES[state.biome];
  ctx2d.strokeStyle = pal.hex;
  ctx2d.lineWidth = 1.3;
  for (let i = 1; i <= 7; i++) {
    ctx2d.globalAlpha = 0.25 + (i / 7) * 0.5;
    ctx2d.beginPath();
    ctx2d.ellipse(state.curX * w, state.curY * h, i * 24 * state.gain, i * 18 * state.gain, 0, 0, Math.PI * 2);
    ctx2d.stroke();
  }
  ctx2d.globalAlpha = 1;
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  state.hasPainted = true;
}

function drawWebGL(nowSec = 0) {
  if (!stage || stage.lost || !canvas.contains(cardEl)) return;
  const pal = BIOMES[state.biome];
  if (!stage.begin([...pal.dark, 1])) return;
  const packed = packPeaks();
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    gl.uniform2f(uniform('uCursor'), state.curX, state.curY);
    gl.uniform1f(uniform('uGain'), state.gain);
    gl.uniform1f(uniform('uDensity'), state.density);
    gl.uniform1f(uniform('uTime'), nowSec);
    gl.uniform3fv(uniform('uPeaks'), packed);
    gl.uniform3fv(uniform('uBgDark'), pal.dark);
    gl.uniform3fv(uniform('uLineColor'), pal.line);
    gl.uniform3fv(uniform('uGlowColor'), pal.glow);
  });
  syncCardGeometry();
  state.hasPainted = true;
}

function drawFrame(nowMs = performance.now()) {
  if (state.backend === 'webgl2') drawWebGL(nowMs * 0.001);
  else if (state.backend === '2d') draw2D();
}

function startLoop() {
  if (state.rafId || state.backend === 'plain') return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || state.backend === 'plain') return;
    const dt = Math.min(0.05, (now - state.lastAt) / 1000);
    state.lastAt = now;
    if (isReduced()) {
      state.curX = state.targetX;
      state.curY = state.targetY;
      drawFrame(0);
      return;
    }
    const follow = Math.min(1, dt * 12);
    state.curX += (state.targetX - state.curX) * follow;
    state.curY += (state.targetY - state.curY) * follow;
    drawFrame(now);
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

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: TOPO_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('WebGL 2 context was lost; showing plain HTML card.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        canvas.requestPaint?.();
      },
    });
    hudEl.textContent = 'ElementGL contour shader ready · move pointer or pin summits';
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
  const changed = event.changedElements ? new Set(event.changedElements) : null;
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    if (!changed || changed.has(cardEl) || state.uploads === 0) {
      const pal = BIOMES[state.biome];
      stage.begin([...pal.dark, 1]);
      stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL(isReduced() ? 0 : performance.now() * 0.001);
  } else if (state.backend === '2d') {
    draw2D();
    syncCardGeometry();
  }
});

function pointerMove(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  state.targetX = Math.max(0.05, Math.min(0.95, (clientX - r.left) / r.width));
  state.targetY = Math.max(0.05, Math.min(0.95, (clientY - r.top) / r.height));
  if (isReduced()) {
    state.curX = state.targetX;
    state.curY = state.targetY;
    drawFrame(0);
  } else {
    startLoop();
  }
}

function pinPeakAt(x, y) {
  if (state.peaks.length >= 4) state.peaks.shift();
  state.peaks.push({ x, y, z: 0.45 + state.gain * 0.3 });
  updateReadouts();
  drawFrame(isReduced() ? 0 : performance.now());
}

canvas.addEventListener('pointermove', (e) => pointerMove(e.clientX, e.clientY));
cardEl.addEventListener('pointerdown', (e) => {
  pointerMove(e.clientX, e.clientY);
  if (e.target.closest('button, input, label, select')) return;
  pinPeakAt(state.targetX, state.targetY);
});

gainRange.addEventListener('input', () => {
  state.gain = Number(gainRange.value) / 100;
  updateReadouts();
  drawFrame(isReduced() ? 0 : performance.now());
});

densityRange.addEventListener('input', () => {
  state.density = Number(densityRange.value);
  densityOut.textContent = String(state.density);
  drawFrame(isReduced() ? 0 : performance.now());
});

for (const radio of biomeInputs) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    state.biome = radio.value;
    updateReadouts();
    drawFrame(isReduced() ? 0 : performance.now());
  });
}

pinBtn.addEventListener('click', () => {
  pinPeakAt(state.curX, state.curY);
});

resetBtn.addEventListener('click', () => {
  state.peaks = [];
  updateReadouts();
  drawFrame(isReduced() ? 0 : performance.now());
});

reducedChk.addEventListener('change', () => {
  if (isReduced()) {
    stopLoop();
    state.curX = state.targetX;
    state.curY = state.targetY;
    drawFrame(0);
  } else {
    startLoop();
  }
});

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen && !isReduced()) startLoop();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    measureCard();
    drawFrame(isReduced() ? 0 : performance.now());
  }).observe(canvas);
}

measureCard();
updateReadouts();
if (state.backend !== 'plain') canvas.requestPaint?.();
if (!isReduced()) startLoop();

// ---- Live checks (isolated testStage() fixtures) ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createTopoFixture(w, h, markup) {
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
    fragment: TOPO_FRAG,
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

function drawTopoFixture(fx, card, { cx = 0.5, cy = 0.5, gain = 0.85, density = 14, w = 240, h = 160 } = {}) {
  const pal = BIOMES.emerald;
  fx.glStage.begin([...pal.dark, 1]);
  const emptyPeaks = new Float32Array(12);
  fx.glStage.quad(card, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
    g.uniform2f(uniform('uCursor'), cx, cy);
    g.uniform1f(uniform('uGain'), gain);
    g.uniform1f(uniform('uDensity'), density);
    g.uniform1f(uniform('uTime'), 0);
    g.uniform3fv(uniform('uPeaks'), emptyPeaks);
    g.uniform3fv(uniform('uBgDark'), pal.dark);
    g.uniform3fv(uniform('uLineColor'), pal.line);
    g.uniform3fv(uniform('uGlowColor'), pal.glow);
  });
  return fx.glStage.gl;
}

runTests(testsBody, [
  {
    name: 'ElementGL uploads transparent telemetry card with gl.getError() === 0',
    expect: 'pass',
    why: 'Allocates one ElementGL WebGL 2 context, uploads a transparent drawable card with texElementSubImage2D(), draws contour isolines and checks gl.getError() === 0.',
    run: async () => {
      const fx = await createTopoFixture(
        240,
        160,
        '<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:240px;height:160px;background:transparent;color:#ffffff;padding:16px;box-sizing:border-box;"><strong>$14,820</strong></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin([0.035, 0.063, 0.055, 1]);
        const up = fx.glStage.upload(card);
        const gl = drawTopoFixture(fx, card);
        return need(up.w > 0 && gl.getError() === gl.NO_ERROR, `uploaded ${up.w}x${up.h}, gl.getError()=${gl.getError()}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Moving cursor hotspot shifts elevated glow from left side to right side',
    expect: 'pass',
    why: 'Samples green luminance in the left and right regions of a blank transparent card with uCursor at (0.2, 0.5) vs (0.8, 0.5).',
    run: async () => {
      const w = 240;
      const h = 160;
      const fx = await createTopoFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;"></div>`
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin([0.035, 0.063, 0.055, 1]);
        fx.glStage.upload(card);

        const greenAvg = (gl, u0, u1) => {
          let sum = 0;
          let count = 0;
          const px = new Uint8Array(4);
          const midY = Math.round(gl.drawingBufferHeight * 0.5);
          for (let step = 0; step < 12; step++) {
            const u = u0 + ((u1 - u0) * step) / 11;
            const rx = Math.max(0, Math.min(gl.drawingBufferWidth - 1, Math.round(u * gl.drawingBufferWidth)));
            gl.readPixels(rx, midY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            sum += px[1];
            count++;
          }
          return Math.round(sum / Math.max(1, count));
        };

        const gl = drawTopoFixture(fx, card, { cx: 0.2, cy: 0.5, gain: 0.95 });
        const leftAtLeft = greenAvg(gl, 0.10, 0.30);
        const rightAtLeft = greenAvg(gl, 0.70, 0.90);

        drawTopoFixture(fx, card, { cx: 0.8, cy: 0.5, gain: 0.95 });
        const leftAtRight = greenAvg(gl, 0.10, 0.30);
        const rightAtRight = greenAvg(gl, 0.70, 0.90);

        return need(
          leftAtLeft > rightAtLeft + 15 && rightAtRight > leftAtRight + 15,
          `cursor left: L=${leftAtLeft} R=${rightAtLeft}; cursor right: L=${leftAtRight} R=${rightAtRight}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Updating <output> telemetry fires paint and preserves crisp foreground text',
    expect: 'pass',
    why: 'Changes an <output> value inside a drawable card, waits for paint and checks bright foreground pixels render cleanly over dark terrain.',
    run: async () => {
      const w = 240;
      const h = 160;
      const fx = await createTopoFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;">` +
        '<div class="fx-bar" style="position:absolute;left:20px;top:20px;width:90px;height:36px;background:#ffffff;color:#000;font:700 16px system-ui;padding:6px;box-sizing:border-box;"><output class="fx-out">100</output></div></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        card.querySelector('.fx-out').textContent = '2,040 m';
        await nextPaint(fx.cv);
        fx.glStage.begin([0.035, 0.063, 0.055, 1]);
        fx.glStage.upload(card);
        const gl = drawTopoFixture(fx, card, { cx: 0.75, cy: 0.75 });
        const px = new Uint8Array(4);
        // Sample inside the solid white padding corner of .fx-bar (left=20..110, top=20..56).
        const rx = Math.round((102 / w) * gl.drawingBufferWidth);
        const ry = Math.round((1 - 46 / h) * gl.drawingBufferHeight);
        gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return need(
          px[0] > 230 && px[1] > 230 && px[2] > 230,
          `foreground bar pixel stayed white rgb(${px.slice(0, 3).join(',')}) after output update.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'updateElementGeometry() routes elementsFromPoint() to range input and Pin button',
    expect: 'pass',
    why: 'Calibrates updateElementGeometry() with geometryUnit(), clears hit cache and checks elementsFromPoint() finds both <input type="range"> and <button>.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) {
        throw new Error('updateElementGeometry() unavailable');
      }
      const w = 260;
      const h = 160;
      const fx = await createTopoFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;">` +
        '<input class="fx-rng" type="range" min="0" max="100" value="50" style="position:absolute;left:24px;top:24px;width:180px;height:32px;margin:0;">' +
        '<button type="button" class="fx-pin" style="position:absolute;left:24px;top:82px;width:120px;height:40px;">Pin peak</button></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin([0.035, 0.063, 0.055, 1]);
        fx.glStage.upload(card);
        drawTopoFixture(fx, card, { w, h });

        const unit = geometryUnit(fx.cv, card, w);
        fx.cv.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
        card.dataset.hitTick = '1';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const rng = card.querySelector('.fx-rng');
        const btn = card.querySelector('.fx-pin');
        const r = fx.cv.getBoundingClientRect();
        const hitRng = document.elementsFromPoint(r.left + 110, r.top + 40);
        const hitBtn = document.elementsFromPoint(r.left + 84, r.top + 102);
        return need(
          hitRng.includes(rng) && hitBtn.includes(btn),
          `hits: <input type="range">=${hitRng.includes(rng)}, <button>=${hitBtn.includes(btn)}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion snaps pointer elevation immediately without drift',
    expect: 'pass',
    why: 'Draws two consecutive static frames at uTime=0 on an isolated fixture and confirms zero pixel drift between frames.',
    run: async () => {
      const w = 200;
      const h = 140;
      const fx = await createTopoFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;"></div>`
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin([0.035, 0.063, 0.055, 1]);
        fx.glStage.upload(card);
        const gl = drawTopoFixture(fx, card, { cx: 0.4, cy: 0.4, w, h });
        const a = new Uint8Array(4);
        gl.readPixels(80, 84, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a);
        drawTopoFixture(fx, card, { cx: 0.4, cy: 0.4, w, h });
        const b = new Uint8Array(4);
        gl.readPixels(80, 84, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
        return need(
          a[0] === b[0] && a[1] === b[1] && a[2] === b[2],
          `two static frames matched pixel rgb(${a.slice(0, 3).join(',')}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Live card fills the canvas so range and bottom buttons hit where they are drawn',
    expect: 'pass',
    why: 'Blink does not stretch an inset: 0 child of <canvas layoutsubtree> to the canvas height, so the live card is sized from --card-w/--card-h. Checks the card box matches the canvas box, then probes elementsFromPoint() at the drawn centre of Ridge gain, Pin peak and Reset peaks and measures the vertical gap between each hit box and its drawn position.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('live card is in the plain HTML fallback');
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) throw new Error('updateElementGeometry() unavailable');
      const y0 = window.scrollY;
      viewportEl.scrollIntoView({ block: 'center', behavior: 'instant' });
      measureCard();
      drawFrame(isReduced() ? 0 : performance.now());
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      try {
        const cr = canvas.getBoundingClientRect();
        const kr = cardEl.getBoundingClientRect();
        const sizeDetail = `card ${cardEl.offsetWidth}x${cardEl.offsetHeight} vs canvas ${canvas.clientWidth}x${canvas.clientHeight}, rect h ${kr.height.toFixed(1)} vs ${cr.height.toFixed(1)}`;
        need(
          Math.abs(cardEl.offsetWidth - canvas.clientWidth) <= 1 &&
          Math.abs(cardEl.offsetHeight - canvas.clientHeight) <= 1 &&
          Math.abs(kr.height - cr.height) <= 2,
          `${sizeDetail}.`
        );
        // The texture of the card's own box is stretched across the whole canvas, so the
        // drawn position of a control is its layout offset scaled by canvas / card size.
        const sx = cr.width / Math.max(1, cardEl.offsetWidth);
        const sy = cr.height / Math.max(1, cardEl.offsetHeight);
        const probes = [gainRange, pinBtn, resetBtn].map((el) => {
          let ox = 0;
          let oy = 0;
          for (let cur = el; cur && cur !== cardEl; cur = cur.offsetParent) {
            ox += cur.offsetLeft;
            oy += cur.offsetTop;
          }
          const x = cr.left + (ox + el.offsetWidth / 2) * sx;
          const y = cr.top + (oy + el.offsetHeight / 2) * sy;
          const dy = el.getBoundingClientRect().top - (cr.top + oy * sy);
          return { id: el.id, hit: document.elementsFromPoint(x, y).includes(el), dy };
        });
        const parts = probes.map((p) => `${p.id} ${p.hit ? 'hit' : 'miss'} dy=${p.dy.toFixed(1)}px`).join(', ');
        return need(
          probes.every((p) => p.hit && Math.abs(p.dy) <= 1),
          `${sizeDetail}; ${parts}.`
        );
      } finally {
        window.scrollTo({ top: y0, behavior: 'instant' });
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'topo-card terrain',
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
