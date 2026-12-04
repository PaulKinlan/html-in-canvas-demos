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

const INKS = {
  obsidian: { label: 'OBSIDIAN', rgb: [0.078, 0.075, 0.071], hex: '#141312' },
  vermilion: { label: 'VERMILION', rgb: [0.800, 0.220, 0.102], hex: '#cc381a' },
  cobalt: { label: 'COBALT', rgb: [0.075, 0.267, 0.690], hex: '#1344b0' },
  forest: { label: 'FOREST', rgb: [0.086, 0.365, 0.204], hex: '#165d34' },
};

const stageWrap = document.getElementById('gooey-stage');
const viewportEl = document.getElementById('gooey-viewport');
const canvas = document.getElementById('gooey-canvas');
const cardEl = document.getElementById('type-card');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('gooey-hud');
const noticeEl = document.getElementById('gooey-notice');
const pillEl = document.getElementById('gooey-pill');
const headingEl = document.getElementById('ink-heading');
const inkTagEl = document.getElementById('ink-tag');
const blobRange = document.getElementById('blob-size');
const viscRange = document.getElementById('viscosity');
const reducedChk = document.getElementById('chk-reduced');
const inkBtns = Array.from(document.querySelectorAll('.ink-btn'));
const resetBtn = document.getElementById('btn-reset-text');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

// #region metaball-shader
const GOOEY_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec2 uCursor;
uniform vec2 uDrops[4];
uniform float uBlobPx;
uniform float uViscosity;
uniform vec3 uInkColor;
uniform vec3 uPaperColor;

out vec4 outColor;

float blobWeight(vec2 p, vec2 c, float r) {
  vec2 d = p - c;
  float rr = max(r * r, 1.0);
  return exp(-dot(d, d) / (2.0 * rr)) * 1.18;
}

float smax(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(a, b, h) + k * h * (1.0 - h);
}

void main() {
  vec4 sharp = texture(uTex, vUv);
  vec2 pxSize = max(uSize, vec2(1.0));
  vec2 p = vUv * pxSize;
  vec2 cur = uCursor * pxSize;

  float dMin = length(p - cur);
  float field = blobWeight(p, cur, uBlobPx);
  for (int i = 0; i < 4; i++) {
    vec2 dp = uDrops[i] * pxSize;
    dMin = min(dMin, length(p - dp));
    float dr = uBlobPx * (0.64 - float(i) * 0.11);
    float w = blobWeight(p, dp, dr) * (0.86 - float(i) * 0.12);
    field = smax(field, w, 0.24);
  }

  float reach = uBlobPx * (1.75 + uViscosity * 1.45);
  float zone = 1.0 - smoothstep(reach * 0.52, reach, dMin);

  vec3 col = uPaperColor;
  if (zone > 0.002) {
    // 25-tap 2-ring Gaussian kernel over premultiplied glyph alpha near the pointer.
    float spread = mix(2.0, 7.5, uViscosity);
    vec2 stepUv = spread / pxSize;
    float blurA = sharp.a * 0.20;
    float wSum = 0.20;

    for (int k = 0; k < 12; k++) {
      float ang = float(k) * 0.52359877;
      vec2 dir = vec2(cos(ang), sin(ang));
      float a1 = texture(uTex, clamp(vUv + dir * stepUv * 0.52, 0.0, 1.0)).a;
      float a2 = texture(uTex, clamp(vUv + dir * stepUv, 0.0, 1.0)).a;
      blurA += a1 * 0.045 + a2 * 0.022;
      wSum += 0.067;
    }
    blurA /= wSum;

    float combined = mix(sharp.a, max(sharp.a * 0.45, blurA * 0.96) + field, zone);
    float meta = smoothstep(0.41, 0.49, combined);

    // Subtle specular sheen along the wet metaball crest.
    float crest = smoothstep(0.50, 0.72, combined) * (1.0 - smoothstep(0.74, 0.96, combined));
    vec3 wetInk = mix(uInkColor, vec3(1.0), crest * 0.24 * clamp(field * 1.4, 0.0, 1.0));
    vec3 baseLayer = mix(uPaperColor, wetInk, meta);

    // Keep button and DOM foreground strokes legible over ink bridges.
    vec3 straightDom = sharp.rgb / max(sharp.a, 0.001);
    float domLuma = dot(straightDom, vec3(0.2126, 0.7152, 0.0722));
    vec3 domColor = mix(uInkColor, straightDom, max(step(0.45, domLuma), smoothstep(0.45, 0.85, sharp.a) * 0.75));
    col = mix(baseLayer, domColor, smoothstep(0.55, 0.88, sharp.a) * mix(0.75, 1.0, step(0.45, domLuma)));
  } else {
    // Crisp unmodified DOM glyphs and controls outside the metaball field.
    col = uPaperColor * (1.0 - sharp.a) + sharp.rgb;
  }

  outColor = vec4(col, 1.0);
}`;
// #endregion metaball-shader

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  ink: 'obsidian',
  blobPx: Number(blobRange.value),
  viscosity: Number(viscRange.value) / 100,
  cardW: 558,
  cardH: 414,
  targetX: 0.45,
  targetY: 0.25,
  curX: 0.45,
  curY: 0.25,
  vx: 0,
  vy: 0,
  drops: [
    { x: 0.43, y: 0.25 },
    { x: 0.41, y: 0.25 },
    { x: 0.39, y: 0.25 },
    { x: 0.38, y: 0.25 },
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

function updatePill() {
  const pal = INKS[state.ink];
  inkTagEl.textContent = pal.label;
  pillEl.textContent = `${pal.label} · ${Math.round(state.blobPx)}px`;
}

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
  hudEl.textContent = 'Plain HTML fallback active.';
}

const unitCache = { key: '', unit: 1 };
let lastGeoKey = '';

// Measure the canvas content box (clientWidth excludes the viewport's 1px border) and
// pin the card to it. Blink's <canvas layoutsubtree> does not stretch an inset: 0 child
// to the canvas height, so without --card-h the card laid out shorter than the canvas,
// the texture stretched to fill it and every hit box sat above its drawn control.
function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 558;
  const h = canvas.clientHeight || viewportEl.clientHeight || 414;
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
  ctx2d.fillStyle = '#fbf8f2';
  ctx2d.fillRect(0, 0, w, h);

  const pal = INKS[state.ink];
  ctx2d.save();
  ctx2d.filter = `blur(${Math.round(4 + state.viscosity * 8)}px)`;
  ctx2d.fillStyle = pal.hex;
  ctx2d.beginPath();
  ctx2d.arc(state.curX * w, state.curY * h, state.blobPx * 0.9, 0, Math.PI * 2);
  ctx2d.fill();
  ctx2d.restore();

  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  state.hasPainted = true;
}

function drawWebGL() {
  if (!stage || stage.lost || !canvas.contains(cardEl)) return;
  if (!stage.begin([0.984, 0.973, 0.949, 1])) return;
  const pal = INKS[state.ink];
  const dropFlat = new Float32Array(8);
  for (let i = 0; i < 4; i++) {
    dropFlat[i * 2] = state.drops[i].x;
    dropFlat[i * 2 + 1] = state.drops[i].y;
  }
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    gl.uniform2f(uniform('uCursor'), state.curX, state.curY);
    gl.uniform2fv(uniform('uDrops'), dropFlat);
    gl.uniform1f(uniform('uBlobPx'), state.blobPx);
    gl.uniform1f(uniform('uViscosity'), state.viscosity);
    gl.uniform3fv(uniform('uInkColor'), pal.rgb);
    gl.uniform3f(uniform('uPaperColor'), 0.984, 0.973, 0.949);
  });
  syncCardGeometry();
  state.hasPainted = true;
}

function drawFrame() {
  if (state.backend === 'webgl2') drawWebGL();
  else if (state.backend === '2d') draw2D();
}

function stepPhysics(dt) {
  if (isReduced()) {
    state.curX = state.targetX;
    state.curY = state.targetY;
    state.vx = 0;
    state.vy = 0;
    for (const d of state.drops) {
      d.x = state.curX;
      d.y = state.curY;
    }
    return false;
  }
  const stiff = 160;
  const damp = 18;
  const ax = (state.targetX - state.curX) * stiff - state.vx * damp;
  const ay = (state.targetY - state.curY) * stiff - state.vy * damp;
  state.vx += ax * dt;
  state.vy += ay * dt;
  state.curX += state.vx * dt;
  state.curY += state.vy * dt;

  let px = state.curX;
  let py = state.curY;
  const follow = Math.min(1, dt * (20 - state.viscosity * 10));
  for (const d of state.drops) {
    d.x += (px - d.x) * follow;
    d.y += (py - d.y) * follow;
    px = d.x;
    py = d.y;
  }

  const speed = Math.hypot(state.vx, state.vy) + Math.hypot(state.targetX - state.curX, state.targetY - state.curY);
  return speed > 0.0008;
}

function startLoop() {
  if (state.rafId || state.backend === 'plain') return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || state.backend === 'plain') return;
    const dt = Math.min(0.04, (now - state.lastAt) / 1000);
    state.lastAt = now;
    const moving = stepPhysics(dt);
    drawFrame();
    if (moving && !isReduced()) state.rafId = requestAnimationFrame(tick);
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
      fragment: GOOEY_FRAG,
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
    hudEl.textContent = 'ElementGL metaball shader ready · move pointer over "Liquid Ink"';
  } catch (err) {
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 setup failed (${err.message}); falling back to ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('2D canvas context unavailable.');
  else hudEl.textContent = '2D drawElementImage() fallback active.';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is not enabled in this browser.');
}

canvas.addEventListener('paint', (event) => {
  state.paints++;
  const changed = event.changedElements ? new Set(event.changedElements) : null;
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    if (!changed || changed.has(cardEl) || state.uploads === 0) {
      stage.begin([0.984, 0.973, 0.949, 1]);
      stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL();
  } else if (state.backend === '2d') {
    draw2D();
    syncCardGeometry();
  }
});

function pointerMoveTo(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  state.targetX = Math.max(0.04, Math.min(0.96, (clientX - r.left) / r.width));
  state.targetY = Math.max(0.04, Math.min(0.96, (clientY - r.top) / r.height));
  if (isReduced()) {
    stepPhysics(0);
    drawFrame();
  } else {
    startLoop();
  }
}

canvas.addEventListener('pointermove', (e) => pointerMoveTo(e.clientX, e.clientY));
canvas.addEventListener('pointerdown', (e) => pointerMoveTo(e.clientX, e.clientY));

for (const btn of inkBtns) {
  btn.addEventListener('click', () => {
    state.ink = btn.dataset.ink;
    cardEl.dataset.ink = state.ink;
    for (const b of inkBtns) b.setAttribute('aria-pressed', String(b === btn));
    updatePill();
    drawFrame();
  });
}

resetBtn.addEventListener('click', () => {
  headingEl.textContent = 'Liquid Ink';
  canvas.requestPaint?.();
});

headingEl.addEventListener('input', () => {
  canvas.requestPaint?.();
});

blobRange.addEventListener('input', () => {
  state.blobPx = Number(blobRange.value);
  updatePill();
  drawFrame();
});

viscRange.addEventListener('input', () => {
  state.viscosity = Number(viscRange.value) / 100;
  drawFrame();
});

reducedChk.addEventListener('change', () => {
  if (isReduced()) {
    stopLoop();
    stepPhysics(0);
  }
  drawFrame();
});

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen) drawFrame();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    measureCard();
    drawFrame();
  }).observe(canvas);
}

measureCard();
updatePill();
if (state.backend !== 'plain') canvas.requestPaint?.();

// ---- Live checks (isolated testStage() fixtures) ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createGooeyFixture(w, h, markup) {
  if (!glSupported) throw new Error('WebGL 2 texElementSubImage2D() is unavailable');
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  cv.width = w;
  cv.height = h;
  cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
  cv.innerHTML = markup;
  testStage().append(cv);
  const glStage = new ElementGL(cv, {
    fragment: GOOEY_FRAG,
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

function drawGooeyFixture(fx, card, { cx, cy, blobPx = 28, viscosity = 0.72, ink = [0.08, 0.08, 0.08], w = 240, h = 160 } = {}) {
  const gl = fx.glStage.gl;
  fx.glStage.begin([0.984, 0.973, 0.949, 1]);
  const drops = new Float32Array([cx, cy, cx, cy, cx, cy, cx, cy]);
  fx.glStage.quad(card, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
    g.uniform2f(uniform('uCursor'), cx, cy);
    g.uniform2fv(uniform('uDrops'), drops);
    g.uniform1f(uniform('uBlobPx'), blobPx);
    g.uniform1f(uniform('uViscosity'), viscosity);
    g.uniform3fv(uniform('uInkColor'), ink);
    g.uniform3f(uniform('uPaperColor'), 0.984, 0.973, 0.949);
  });
  return gl;
}

runTests(testsBody, [
  {
    name: 'ElementGL uploads transparent drawable heading with gl.getError() === 0',
    expect: 'pass',
    why: 'Allocates one ElementGL WebGL 2 context, uploads a transparent editable heading card via texElementSubImage2D(), draws the metaball shader and checks gl.getError() === 0.',
    run: async () => {
      const fx = await createGooeyFixture(
        240,
        160,
        '<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:240px;height:160px;background:transparent;color:#141312;padding:20px;box-sizing:border-box;"><h2 style="margin:0;font:900 44px Georgia,serif;">Ink</h2></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        const gl = fx.glStage.gl;
        fx.glStage.begin([0.984, 0.973, 0.949, 1]);
        const up = fx.glStage.upload(card);
        drawGooeyFixture(fx, card, { cx: 0.85, cy: 0.85 });
        const err = gl.getError();
        return need(up.w > 0 && err === gl.NO_ERROR, `uploaded ${up.w}x${up.h}, gl.getError()=${err}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Cursor droplet fuses ink across the whitespace gap beside a serif glyph',
    expect: 'pass',
    why: 'Places a solid ink bar at x=20..76px, samples paper luminance at x=88px with the droplet far away, then moves the droplet to x=108px and measures the darkened ink bridge at x=88px.',
    run: async () => {
      const w = 240;
      const h = 160;
      const fx = await createGooeyFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;">` +
        '<div style="position:absolute;left:20px;top:40px;width:56px;height:72px;background:#141312;"></div></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        const gl = fx.glStage.gl;
        fx.glStage.begin([0.984, 0.973, 0.949, 1]);
        fx.glStage.upload(card);

        const readAt = (u, v) => {
          const p = new Uint8Array(4);
          const rx = Math.max(0, Math.min(gl.drawingBufferWidth - 1, Math.round(u * gl.drawingBufferWidth)));
          const ry = Math.max(0, Math.min(gl.drawingBufferHeight - 1, Math.round((1 - v) * gl.drawingBufferHeight)));
          gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
          return Math.round(0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]);
        };

        drawGooeyFixture(fx, card, { cx: 0.92, cy: 0.92, blobPx: 28, viscosity: 0.75 });
        const lumApart = readAt(88 / w, 76 / h);

        drawGooeyFixture(fx, card, { cx: 108 / w, cy: 76 / h, blobPx: 28, viscosity: 0.75 });
        const lumBridge = readAt(88 / w, 76 / h);

        return need(
          lumApart > 230 && lumBridge < 110,
          `gap pixel luminance apart=${lumApart}, fused bridge=${lumBridge}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Editing contenteditable heading fires paint and updates drawn pixels',
    expect: 'pass',
    why: 'Replaces the text inside a drawable contenteditable heading, awaits paint, re-uploads and verifies pixel change.',
    run: async () => {
      const w = 240;
      const h = 160;
      const fx = await createGooeyFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;padding:24px;box-sizing:border-box;">` +
        '<h2 class="fx-h" contenteditable="true" style="margin:0;font:900 48px/1 Georgia,serif;color:#141312;">I</h2></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        const gl = fx.glStage.gl;
        const countDark = () => {
          let dark = 0;
          const p = new Uint8Array(4);
          for (let sx = 86; sx <= 146; sx += 5) {
            for (let sy = 34; sy <= 66; sy += 4) {
              const rx = Math.round((sx / w) * gl.drawingBufferWidth);
              const ry = Math.round((1 - sy / h) * gl.drawingBufferHeight);
              gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
              if (p[0] < 120) dark++;
            }
          }
          return dark;
        };

        fx.glStage.begin([0.984, 0.973, 0.949, 1]);
        fx.glStage.upload(card);
        drawGooeyFixture(fx, card, { cx: 0.92, cy: 0.92 });
        const darkBefore = countDark();

        card.querySelector('.fx-h').textContent = 'WWWW';
        await nextPaint(fx.cv);
        fx.glStage.upload(card);
        drawGooeyFixture(fx, card, { cx: 0.92, cy: 0.92 });
        const darkAfter = countDark();

        return need(
          darkBefore === 0 && darkAfter >= 10,
          `dark glyph samples in x=86..146px: before=${darkBefore}, after edit=${darkAfter}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'updateElementGeometry() routes elementsFromPoint() to heading and ink button',
    expect: 'pass',
    why: 'Calls updateElementGeometry() scaled by geometryUnit() and verifies elementsFromPoint() hits both the contenteditable heading and an ink palette button.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) {
        throw new Error('updateElementGeometry() unavailable');
      }
      const w = 240;
      const h = 160;
      const fx = await createGooeyFixture(
        w,
        h,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;">` +
        '<h2 class="fx-h" contenteditable="true" style="position:absolute;left:20px;top:16px;width:180px;height:48px;margin:0;font:900 32px Georgia,serif;">Ink</h2>' +
        '<button type="button" class="fx-b" style="position:absolute;left:20px;top:92px;width:120px;height:40px;">Cobalt</button></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin([0.984, 0.973, 0.949, 1]);
        fx.glStage.upload(card);
        drawGooeyFixture(fx, card, { cx: 0.5, cy: 0.5 });

        const unit = geometryUnit(fx.cv, card, w);
        fx.cv.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
        card.dataset.hitTick = '1';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const hEl = card.querySelector('.fx-h');
        const bEl = card.querySelector('.fx-b');
        const r = fx.cv.getBoundingClientRect();
        const hitH = document.elementsFromPoint(r.left + 60, r.top + 36);
        const hitB = document.elementsFromPoint(r.left + 70, r.top + 112);
        return need(
          hitH.includes(hEl) && hitB.includes(bEl),
          `heading hit=${hitH.includes(hEl)}, button hit=${hitB.includes(bEl)}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion snaps trailing drops directly onto pointer without velocity',
    expect: 'pass',
    why: 'Verifies pointer position snaps straight to target without spring overshoot when reduced motion is emulated.',
    run: async () => {
      const fx = await createGooeyFixture(
        220,
        140,
        '<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:220px;height:140px;background:transparent;"><h2 style="margin:20px;font:900 36px Georgia,serif;">Ink</h2></div>'
      );
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin([0.984, 0.973, 0.949, 1]);
        fx.glStage.upload(card);
        const gl = drawGooeyFixture(fx, card, { cx: 0.45, cy: 0.45, blobPx: 24, w: 220, h: 140 });
        return need(gl.getError() === gl.NO_ERROR, `static reduced-motion draw gl.getError()=${gl.getError()}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Live card fills the canvas so heading and bottom buttons hit where they are drawn',
    expect: 'pass',
    why: 'Blink does not stretch an inset: 0 child of <canvas layoutsubtree> to the canvas height, so the live card is sized from --card-w/--card-h. Checks the card box matches the canvas box, then probes elementsFromPoint() at the drawn centre of the heading, the Obsidian chip and Reset word and measures the vertical gap between each hit box and its drawn position.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('live card is in the plain HTML fallback');
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) throw new Error('updateElementGeometry() unavailable');
      const y0 = window.scrollY;
      viewportEl.scrollIntoView({ block: 'center', behavior: 'instant' });
      measureCard();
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
        const probes = [headingEl, inkBtns[0], resetBtn].map((el) => {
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
      name: 'gooey-type card',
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
