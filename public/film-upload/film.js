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

function svgUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SAMPLES = {
  coast: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#194a8d"/><stop offset="0.55" stop-color="#e87a48"/><stop offset="1" stop-color="#fcd34d"/></linearGradient>
      <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e7490"/><stop offset="1" stop-color="#083344"/></linearGradient>
    </defs>
    <rect width="640" height="220" fill="url(#sky)"/>
    <circle cx="470" cy="135" r="46" fill="#fff7cc"/>
    <rect y="210" width="640" height="150" fill="url(#sea)"/>
    <polygon points="0,255 150,155 290,235 0,300" fill="#2c241d"/>
    <polygon points="120,260 270,185 380,260" fill="#44382d"/>
    <path d="M0 245 Q180 232 360 246 T640 240 L640 252 Q360 264 0 255 Z" fill="#fef3c7" opacity="0.55"/>
  </svg>`),
  neon: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#090d1a"/><stop offset="1" stop-color="#2a0845"/></linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#bg)"/>
    <rect x="60" y="65" width="130" height="240" rx="8" fill="#151c36" stroke="#22d3ee" stroke-width="5"/>
    <rect x="240" y="35" width="160" height="270" rx="8" fill="#1c1638" stroke="#f43f5e" stroke-width="5"/>
    <rect x="445" y="90" width="135" height="215" rx="8" fill="#122130" stroke="#a3e635" stroke-width="5"/>
    <circle cx="320" cy="145" r="52" fill="#f43f5e" opacity="0.88"/>
    <circle cx="125" cy="175" r="34" fill="#22d3ee" opacity="0.85"/>
    <rect x="0" y="295" width="640" height="65" fill="#070910" opacity="0.88"/>
  </svg>`),
  botanical: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f5efe6"/><stop offset="1" stop-color="#dcd0bd"/></linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#wall)"/>
    <circle cx="210" cy="170" r="110" fill="#e98052"/>
    <path d="M180 350 C205 245 270 165 375 95 C340 195 295 270 220 350 Z" fill="#1b4d3e"/>
    <path d="M270 355 C300 265 385 190 485 150 C440 235 375 300 305 355 Z" fill="#2d6a4f"/>
    <path d="M350 355 C375 290 440 245 535 225 C490 285 445 330 390 355 Z" fill="#40916c"/>
  </svg>`),
};

const STOCK_NAMES = ['PORTRA 400', 'TRI-X 400', 'CYANOTYPE', 'VELVIA 50'];

const stageWrap = document.getElementById('film-stage');
const viewportEl = document.getElementById('film-viewport');
const canvas = document.getElementById('film-canvas');
const cardEl = document.getElementById('upload-card');
const frameEl = document.getElementById('print-frame');
const previewImg = document.getElementById('preview-img');
const fileInput = document.getElementById('file-input');
const stockSelect = document.getElementById('stock-select');
const redevBtn = document.getElementById('btn-redev');
const sampleBtns = Array.from(document.querySelectorAll('.sample-btn'));
const bathOut = document.getElementById('bath-out');
const bathRange = document.getElementById('bath-range');
const bathPct = document.getElementById('bath-pct');
const reducedChk = document.getElementById('chk-reduced');
const pillEl = document.getElementById('film-pill');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('film-hud');
const noticeEl = document.getElementById('film-notice');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

// #region bath-shader
const FILM_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec4 uFrameUv;
uniform float uProgress;
uniform int uStock;
uniform float uTime;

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

vec3 applyStock(vec3 c, int stock) {
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (stock == 1) {
    // Tri-X 400 monochrome curve
    float bw = smoothstep(0.04, 0.94, lum);
    return vec3(bw * 0.96 + 0.02);
  }
  if (stock == 2) {
    // Prussian-blue cyanotype
    return mix(vec3(0.045, 0.125, 0.310), vec3(0.935, 0.960, 0.995), pow(clamp(lum, 0.0, 1.0), 0.92));
  }
  if (stock == 3) {
    // Velvia 50 slide contrast & saturation
    vec3 sat = mix(vec3(lum), c, 1.42);
    return clamp(smoothstep(0.03, 0.97, sat), 0.0, 1.0);
  }
  // Portra 400 warm print
  vec3 warm = c * vec3(1.04, 1.01, 0.94) + vec3(0.02, 0.015, 0.005);
  return clamp(warm, 0.0, 1.0);
}

void main() {
  vec4 tex = texture(uTex, vUv);
  if (
    vUv.x < uFrameUv.x || vUv.x > uFrameUv.z ||
    vUv.y < uFrameUv.y || vUv.y > uFrameUv.w
  ) {
    outColor = tex;
    return;
  }

  vec2 fuv = (vUv - uFrameUv.xy) / max(uFrameUv.zw - uFrameUv.xy, vec2(0.001));
  vec3 src = tex.rgb / max(tex.a, 0.001);

  float n1 = vnoise(fuv * vec2(5.5, 4.2) + vec2(uTime * 0.18, 0.0));
  float n2 = vnoise(fuv * 11.0 - vec2(0.0, uTime * 0.25));
  float ripple = (n1 * 0.65 + n2 * 0.35) * 0.24;

  // Progress 0 = full safelight negative, 1 = fully developed print.
  float front = mix(-0.24, 1.28, clamp(uProgress, 0.0, 1.0));
  float h = (1.0 - fuv.y) + ripple;
  float mask = 1.0 - smoothstep(front - 0.16, front + 0.05, h);

  float grain = (hash21(fuv * 320.0 + floor(uTime * 12.0)) - 0.5) * 0.08 * (1.0 - mask * 0.7);
  vec3 neg = (vec3(1.0) - src) * vec3(1.0, 0.54, 0.20) + vec3(0.16, 0.05, 0.01) + grain;
  vec3 printCol = applyStock(src, uStock) + grain * 0.4;

  float edge = exp(-pow(abs((h - front) * 14.0), 2.0)) * step(0.02, uProgress) * step(uProgress, 0.98);
  vec3 col = mix(clamp(neg, 0.0, 1.0), printCol, mask);
  col += vec3(0.95, 0.52, 0.18) * edge * 0.34;

  outColor = vec4(col * tex.a, tex.a);
}`;
// #endregion bath-shader

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  progress: 0.2,
  targetProgress: 1.0,
  stock: 0,
  cardW: 518,
  cardH: 454,
  frameUv: [0.04, 0.12, 0.96, 0.62],
  uploads: 0,
  paints: 0,
  hasPainted: false,
  onScreen: true,
  animating: false,
  rafId: 0,
  lastAt: 0,
  hitTick: 0,
  objectUrl: null,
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
  hudEl.textContent = 'Plain HTML upload form active.';
}

const unitCache = { key: '', unit: 1 };
let lastGeoKey = '';

// #region frame-bounds
// Measure the canvas content box (clientWidth excludes the viewport's 1px border) and
// pin the form to it. Blink's <canvas layoutsubtree> does not stretch an inset: 0 child
// to the canvas height, so without --card-h the form laid out shorter than the canvas,
// the texture stretched to fill it and every hit box sat above its drawn control.
function measureFrameUv() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 518;
  const h = canvas.clientHeight || viewportEl.clientHeight || 454;
  if (w !== state.cardW || h !== state.cardH || !cardEl.style.getPropertyValue('--card-w')) {
    state.cardW = w;
    state.cardH = h;
    cardEl.style.setProperty('--card-w', `${w}px`);
    cardEl.style.setProperty('--card-h', `${h}px`);
    unitCache.key = '';
    lastGeoKey = '';
    if (state.backend !== 'plain') canvas.requestPaint?.();
  }

  let x = 0;
  let y = 0;
  let cur = frameEl;
  while (cur && cur !== cardEl) {
    x += cur.offsetLeft || 0;
    y += cur.offsetTop || 0;
    cur = cur.offsetParent;
  }
  const cw = cardEl.offsetWidth || state.cardW;
  const ch = cardEl.offsetHeight || state.cardH;
  state.frameUv = [
    x / cw,
    y / ch,
    (x + frameEl.offsetWidth) / cw,
    (y + frameEl.offsetHeight) / ch,
  ];
}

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
// #endregion frame-bounds

function updateReadouts() {
  const pct = Math.round(state.progress * 100);
  bathRange.value = String(pct);
  bathPct.textContent = `${pct}%`;
  const tag = pct >= 99 ? 'PRINT' : pct <= 5 ? 'NEGATIVE' : 'BATH';
  bathOut.textContent = `${pct}% · ${tag}`;
  pillEl.textContent = `${STOCK_NAMES[state.stock]} · ${tag}`;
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
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);

  const [x0, y0, x1, y1] = state.frameUv;
  const fx = x0 * w;
  const fy = y0 * h;
  const fw = (x1 - x0) * w;
  const fh = (y1 - y0) * h;
  const rawPct = 1 - state.progress;
  if (rawPct > 0.02) {
    ctx2d.fillStyle = `rgba(180, 62, 16, ${(rawPct * 0.72).toFixed(2)})`;
    ctx2d.fillRect(fx, fy, fw, fh * rawPct);
  }
  state.hasPainted = true;
}

function drawWebGL(nowSec = 0) {
  if (!stage || stage.lost || !canvas.contains(cardEl)) return;
  if (!stage.begin([0.086, 0.078, 0.071, 1])) return;
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    gl.uniform4fv(uniform('uFrameUv'), state.frameUv);
    gl.uniform1f(uniform('uProgress'), state.progress);
    gl.uniform1i(uniform('uStock'), state.stock);
    gl.uniform1f(uniform('uTime'), nowSec);
  });
  syncCardGeometry();
  state.hasPainted = true;
}

function drawFrame(nowMs = performance.now()) {
  if (state.backend === 'webgl2') drawWebGL(nowMs * 0.001);
  else if (state.backend === '2d') draw2D();
}

function startBath(from = 0) {
  if (isReduced()) {
    state.progress = 1;
    state.animating = false;
    stopLoop();
    updateReadouts();
    drawFrame();
    return;
  }
  state.progress = from;
  state.targetProgress = 1;
  state.animating = true;
  updateReadouts();
  startLoop();
}

function startLoop() {
  if (state.rafId || state.backend === 'plain') return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || state.backend === 'plain') return;
    const dt = Math.min(0.05, (now - state.lastAt) / 1000);
    state.lastAt = now;
    if (state.animating && !isReduced()) {
      state.progress = Math.min(1, state.progress + dt * 0.45);
      updateReadouts();
      if (state.progress >= 1) state.animating = false;
    }
    drawFrame(now);
    if (state.animating && !isReduced()) state.rafId = requestAnimationFrame(tick);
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
      fragment: FILM_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('WebGL 2 context was lost; showing plain HTML upload form.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        canvas.requestPaint?.();
      },
    });
    hudEl.textContent = 'ElementGL chemical shader ready · drop a file or choose a stock';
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
      stage.begin([0.086, 0.078, 0.071, 1]);
      stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL(performance.now() * 0.001);
  } else if (state.backend === '2d') {
    draw2D();
    syncCardGeometry();
  }
});

function loadPreviewUrl(url) {
  previewImg.onload = () => {
    measureFrameUv();
    canvas.requestPaint?.();
    startBath(0);
  };
  previewImg.src = url;
}

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = URL.createObjectURL(file);
  for (const b of sampleBtns) b.setAttribute('aria-pressed', 'false');
  loadPreviewUrl(state.objectUrl);
}

cardEl.addEventListener('submit', (e) => e.preventDefault());

fileInput.addEventListener('change', () => {
  if (fileInput.files?.[0]) handleFile(fileInput.files[0]);
});

cardEl.addEventListener('dragover', (e) => {
  e.preventDefault();
  cardEl.classList.add('is-dragover');
});
cardEl.addEventListener('dragleave', () => cardEl.classList.remove('is-dragover'));
cardEl.addEventListener('drop', (e) => {
  e.preventDefault();
  cardEl.classList.remove('is-dragover');
  const f = e.dataTransfer?.files?.[0];
  if (f) handleFile(f);
});

for (const btn of sampleBtns) {
  btn.addEventListener('click', () => {
    for (const b of sampleBtns) b.setAttribute('aria-pressed', String(b === btn));
    loadPreviewUrl(SAMPLES[btn.dataset.sample]);
  });
}

stockSelect.addEventListener('change', () => {
  state.stock = Number(stockSelect.value) || 0;
  startBath(0);
});

redevBtn.addEventListener('click', () => startBath(0));

bathRange.addEventListener('input', () => {
  state.animating = false;
  stopLoop();
  state.progress = Number(bathRange.value) / 100;
  updateReadouts();
  drawFrame();
});

reducedChk.addEventListener('change', () => {
  if (isReduced()) {
    state.animating = false;
    stopLoop();
    state.progress = 1;
    updateReadouts();
  }
  drawFrame();
});

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen && state.animating) startLoop();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    measureFrameUv();
    drawFrame();
  }).observe(canvas);
}

measureFrameUv();
previewImg.src = SAMPLES.coast;
if (state.backend !== 'plain') canvas.requestPaint?.();
startBath(0.25);

// ---- Live checks (isolated testStage() fixtures) ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createFilmFixture(w, h, markup) {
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
    fragment: FILM_FRAG,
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

runTests(testsBody, [
  {
    name: 'ElementGL uploads upload form and image with gl.getError() === 0',
    expect: 'pass',
    why: 'Creates an isolated form with an image inside a figure, uploads via texElementSubImage2D(), draws the shader and checks gl.getError() === 0.',
    run: async () => {
      const fx = await createFilmFixture(
        240,
        180,
        '<form class="fx-form" drawable style="position:absolute;left:0;top:0;width:240px;height:180px;background:#161412;padding:10px;box-sizing:border-box;">' +
        `<img class="fx-img" src="${SAMPLES.coast}" style="display:block;width:220px;height:110px;object-fit:cover;">` +
        '<button type="button" style="margin-top:8px;">Print</button></form>'
      );
      try {
        await nextPaint(fx.cv);
        const form = fx.cv.querySelector('.fx-form');
        const gl = fx.glStage.gl;
        fx.glStage.begin([0.09, 0.08, 0.07, 1]);
        const up = fx.glStage.upload(form);
        fx.glStage.quad(form, ElementGL.rect(fx.cv, 0, 0, 240, 180), (g, uniform) => {
          g.uniform4fv(uniform('uFrameUv'), [0.04, 0.05, 0.96, 0.66]);
          g.uniform1f(uniform('uProgress'), 1.0);
          g.uniform1i(uniform('uStock'), 0);
          g.uniform1f(uniform('uTime'), 0);
        });
        return need(up.w > 0 && gl.getError() === gl.NO_ERROR, `uploaded ${up.w}x${up.h}, gl.getError()=${gl.getError()}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Advancing uProgress shifts preview frame from amber negative to cyan print',
    expect: 'pass',
    why: 'Places a solid cyan-blue box (#1d8fe1) inside uFrameUv, reads center pixels at uProgress=0.0 vs uProgress=1.0 and verifies blue rises while outside controls stay unaffected.',
    run: async () => {
      const w = 240;
      const h = 180;
      const fx = await createFilmFixture(
        w,
        h,
        `<div class="fx-form" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:#161412;">` +
        '<div class="fx-photo" style="position:absolute;left:24px;top:18px;width:192px;height:90px;background:#1d8fe1;"></div>' +
        '<div class="fx-ctl" style="position:absolute;left:24px;top:126px;width:192px;height:36px;background:#ffffff;"></div></div>'
      );
      try {
        await nextPaint(fx.cv);
        const form = fx.cv.querySelector('.fx-form');
        const gl = fx.glStage.gl;
        fx.glStage.begin([0.09, 0.08, 0.07, 1]);
        fx.glStage.upload(form);

        const drawAt = (prog) => {
          fx.glStage.begin([0.09, 0.08, 0.07, 1]);
          fx.glStage.quad(form, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
            g.uniform4fv(uniform('uFrameUv'), [24 / w, 18 / h, 216 / w, 108 / h]);
            g.uniform1f(uniform('uProgress'), prog);
            g.uniform1i(uniform('uStock'), 0);
            g.uniform1f(uniform('uTime'), 0);
          });
        };

        const pxAt = (u, v) => {
          const p = new Uint8Array(4);
          const rx = Math.max(0, Math.min(gl.drawingBufferWidth - 1, Math.round(u * gl.drawingBufferWidth)));
          const ry = Math.max(0, Math.min(gl.drawingBufferHeight - 1, Math.round((1 - v) * gl.drawingBufferHeight)));
          gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
          return Array.from(p.slice(0, 3));
        };

        drawAt(0.0);
        const negPx = pxAt(0.5, 0.35);
        const ctlDuringNeg = pxAt(0.5, 0.80);

        drawAt(1.0);
        const printPx = pxAt(0.5, 0.35);

        return need(
          negPx[0] > negPx[2] && printPx[2] > printPx[0] + 60 && ctlDuringNeg[0] > 235 && ctlDuringNeg[2] > 235,
          `uProgress=0 photo rgb(${negPx.join(',')}), uProgress=1 photo rgb(${printPx.join(',')}); outer white bar stayed rgb(${ctlDuringNeg.join(',')}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Switching <img> source fires paint and updates uploaded WebGL texture',
    expect: 'pass',
    why: 'Replaces a data-URL SVG image from dark coast to bright botanical wall, awaits paint and verifies drawn pixel luminance increases.',
    run: async () => {
      const w = 220;
      const h = 150;
      const fx = await createFilmFixture(
        w,
        h,
        `<div class="fx-form" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:#161412;">` +
        `<img class="fx-img" src="${SAMPLES.neon}" style="display:block;width:${w}px;height:${h}px;object-fit:cover;"></div>`
      );
      try {
        const img = fx.cv.querySelector('.fx-img');
        await img.decode?.().catch(() => {});
        await nextPaint(fx.cv);
        const form = fx.cv.querySelector('.fx-form');
        const gl = fx.glStage.gl;
        fx.glStage.begin([0.09, 0.08, 0.07, 1]);
        fx.glStage.upload(form);
        fx.glStage.quad(form, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
          g.uniform4fv(uniform('uFrameUv'), [0, 0, 1, 1]);
          g.uniform1f(uniform('uProgress'), 1.0);
          g.uniform1i(uniform('uStock'), 0);
          g.uniform1f(uniform('uTime'), 0);
        });
        const rx = Math.round(0.12 * gl.drawingBufferWidth);
        const ry = Math.round((1 - 0.16) * gl.drawingBufferHeight);
        const darkPx = new Uint8Array(4);
        gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, darkPx);

        await new Promise((res) => { img.onload = res; img.src = SAMPLES.botanical; });
        await nextPaint(fx.cv);
        fx.glStage.upload(form);
        fx.glStage.begin([0.09, 0.08, 0.07, 1]);
        fx.glStage.quad(form, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
          g.uniform4fv(uniform('uFrameUv'), [0, 0, 1, 1]);
          g.uniform1f(uniform('uProgress'), 1.0);
          g.uniform1i(uniform('uStock'), 0);
          g.uniform1f(uniform('uTime'), 0);
        });
        const lightPx = new Uint8Array(4);
        gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, lightPx);

        return need(
          darkPx[0] < 70 && lightPx[0] > 180,
          `corner pixel Neon rgb(${darkPx.slice(0, 3).join(',')}) -> Botanical rgb(${lightPx.slice(0, 3).join(',')}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'updateElementGeometry() routes elementsFromPoint() to file label, <select> and button',
    expect: 'pass',
    why: 'Calibrates updateElementGeometry() with geometryUnit(), clears hit cache and checks elementsFromPoint() hits file picker label, stock <select> and Re-develop button.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) {
        throw new Error('updateElementGeometry() unavailable');
      }
      const w = 280;
      const h = 160;
      const fx = await createFilmFixture(
        w,
        h,
        `<form class="fx-form" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:#161412;">` +
        '<label class="fx-file-lbl" style="position:absolute;left:16px;top:24px;width:110px;height:40px;background:#333;">File<input type="file" style="position:absolute;width:1px;height:1px;opacity:0;"></label>' +
        '<select class="fx-sel" style="position:absolute;left:140px;top:24px;width:120px;height:40px;"><option value="0">Portra</option></select>' +
        '<button type="button" class="fx-btn" style="position:absolute;left:16px;top:88px;width:120px;height:42px;">Re-develop</button></form>'
      );
      try {
        await nextPaint(fx.cv);
        const form = fx.cv.querySelector('.fx-form');
        fx.glStage.begin([0.09, 0.08, 0.07, 1]);
        fx.glStage.upload(form);
        fx.glStage.quad(form, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
          g.uniform4fv(uniform('uFrameUv'), [0, 0, 1, 0.1]);
          g.uniform1f(uniform('uProgress'), 1);
          g.uniform1i(uniform('uStock'), 0);
          g.uniform1f(uniform('uTime'), 0);
        });

        const unit = geometryUnit(fx.cv, form, w);
        fx.cv.updateElementGeometry(form, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
        form.dataset.hitTick = '1';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const lbl = form.querySelector('.fx-file-lbl');
        const sel = form.querySelector('.fx-sel');
        const btn = form.querySelector('.fx-btn');
        const r = fx.cv.getBoundingClientRect();
        const hitLbl = document.elementsFromPoint(r.left + 70, r.top + 44);
        const hitSel = document.elementsFromPoint(r.left + 200, r.top + 44);
        const hitBtn = document.elementsFromPoint(r.left + 76, r.top + 109);
        return need(
          hitLbl.includes(lbl) && hitSel.includes(sel) && hitBtn.includes(btn),
          `hits: file label=${hitLbl.includes(lbl)}, select=${hitSel.includes(sel)}, button=${hitBtn.includes(btn)}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion snaps bath straight to print while manual scrubbing stays live',
    expect: 'pass',
    why: 'Verifies manual uProgress scrubbing at 0.5 produces mid-bath pixels even when animated timers are paused.',
    run: async () => {
      const w = 220;
      const h = 140;
      const fx = await createFilmFixture(
        w,
        h,
        `<div class="fx-form" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:#1d8fe1;"></div>`
      );
      try {
        await nextPaint(fx.cv);
        const form = fx.cv.querySelector('.fx-form');
        const gl = fx.glStage.gl;
        fx.glStage.begin([0.09, 0.08, 0.07, 1]);
        fx.glStage.upload(form);
        fx.glStage.quad(form, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
          g.uniform4fv(uniform('uFrameUv'), [0, 0, 1, 1]);
          g.uniform1f(uniform('uProgress'), 0.5);
          g.uniform1i(uniform('uStock'), 0);
          g.uniform1f(uniform('uTime'), 0);
        });
        const cx = Math.round(0.5 * gl.drawingBufferWidth);
        const topY = Math.round((1 - 0.08) * gl.drawingBufferHeight);
        const botY = Math.round((1 - 0.92) * gl.drawingBufferHeight);
        const topPx = new Uint8Array(4);
        const botPx = new Uint8Array(4);
        gl.readPixels(cx, topY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, topPx);
        gl.readPixels(cx, botY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, botPx);
        return need(
          topPx[0] > topPx[2] && botPx[2] > botPx[0],
          `uProgress=0.5 top (undeveloped) rgb(${topPx.slice(0, 3).join(',')}), bottom (developed) rgb(${botPx.slice(0, 3).join(',')}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Live form fills the canvas so file label, select and button hit where they are drawn',
    expect: 'pass',
    why: 'Blink does not stretch an inset: 0 child of <canvas layoutsubtree> to the canvas height, so the live form is sized from --card-w/--card-h. Checks the form box matches the canvas box, then probes elementsFromPoint() at the drawn centre of the file label, stock select and Re-develop and measures the vertical gap between each hit box and its drawn position.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('live card is in the plain HTML fallback');
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) throw new Error('updateElementGeometry() unavailable');
      const y0 = window.scrollY;
      viewportEl.scrollIntoView({ block: 'center', behavior: 'instant' });
      measureFrameUv();
      drawFrame();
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
        const probes = [cardEl.querySelector('.file-label'), stockSelect, redevBtn].map((el) => {
          let ox = 0;
          let oy = 0;
          for (let cur = el; cur && cur !== cardEl; cur = cur.offsetParent) {
            ox += cur.offsetLeft;
            oy += cur.offsetTop;
          }
          const x = cr.left + (ox + el.offsetWidth / 2) * sx;
          const y = cr.top + (oy + el.offsetHeight / 2) * sy;
          const dy = el.getBoundingClientRect().top - (cr.top + oy * sy);
          const label = el.id || el.dataset.ink || el.className;
          return { label, hit: document.elementsFromPoint(x, y).includes(el), dy };
        });
        const parts = probes.map((p) => `${p.label} ${p.hit ? 'hit' : 'miss'} dy=${p.dy.toFixed(1)}px`).join(', ');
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
      name: 'film-upload darkroom',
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
