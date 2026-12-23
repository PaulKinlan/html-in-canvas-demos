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

const stageWrap = document.getElementById('pa-stage');
const viewportEl = document.getElementById('pa-viewport');
const canvas = document.getElementById('pa-canvas');
const cardEl = document.getElementById('pa-card');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('pa-hud');
const noticeEl = document.getElementById('pa-notice');
const pillEl = document.getElementById('pa-pill');
const sweepRange = document.getElementById('sweep-range');
const replayBtn = document.getElementById('btn-replay');
const formEl = document.getElementById('pa-form');
const promptEl = document.getElementById('pa-prompt');
const echoOut = document.getElementById('pa-echo');
const titleEl = document.getElementById('pa-title');
const rowsEl = document.getElementById('pa-rows');
const totalOut = document.getElementById('pa-total');
const payAllBtn = document.getElementById('pa-payall');
const chips = Array.from(document.querySelectorAll('.pa-chip'));
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
const isReduced = () => reducedQuery.matches;

const BG = [0.012, 0.035, 0.026, 1];
const REST_PROGRESS = 0.55;
const SWEEP_MS = 2600;
const FLASH_MS = 760;

// #region arrive-shader
const ARRIVE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uProgress;
uniform vec4 uFlash;
uniform float uFlashT;

out vec4 outColor;

const float CELL = 24.0;
const float WIN = 0.5;
const float JIT = 0.15;

float hash21(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }

vec3 emerald(float k) {
  return mix(vec3(0.010, 0.140, 0.085), vec3(0.560, 1.000, 0.800), k);
}

vec3 over(vec4 c, vec3 bg) {
  return bg * (1.0 - c.a) + c.rgb;
}

void main() {
  vec2 sz = max(uSize, vec2(1.0));
  vec2 px = vUv * sz;
  vec2 cell = floor(px / CELL);
  vec2 cells = ceil(sz / CELL);
  vec2 cn = (cell + 0.5) / cells;
  float j = hash21(cell + 7.0);

  // Diagonal arrival order with per-cell jitter: down the card and a little across.
  float delay = cn.x * 0.2 + cn.y * 0.8 + j * JIT;
  float t = clamp((uProgress * (1.0 + JIT + WIN) - delay) / WIN, 0.0, 1.0);

  // A paid row drops back to blocks and arrives again from the left.
  if (uFlashT < 1.0 && px.x >= uFlash.x && px.x <= uFlash.z && px.y >= uFlash.y && px.y <= uFlash.w) {
    float xn = (px.x - uFlash.x) / max(1.0, uFlash.z - uFlash.x);
    float tf = clamp((uFlashT * 0.94 - (xn * 0.35 + j * 0.09)) / 0.5, 0.0, 1.0);
    t = min(t, 0.04 + 0.96 * tf);
  }

  // Clip to the viewport's rounded corners (13 CSS px inside a 1 px border).
  vec2 q = abs(px - sz * 0.5) - (sz * 0.5 - 13.0);
  float cornerA = 1.0 - smoothstep(-0.75, 0.75, length(max(q, 0.0)) - 13.0);

  vec3 bg = vec3(0.012, 0.035, 0.026);
  vec2 g = fract(px / CELL);
  float gd = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)) * CELL;
  bg += vec3(0.010, 0.060, 0.040) * (1.0 - smoothstep(0.0, 1.0, gd));

  if (t <= 0.0) {
    outColor = vec4(bg * cornerA, cornerA);
    return;
  }
  vec3 crisp = over(texture(uTex, vUv), bg);
  if (t >= 1.0) {
    outColor = vec4(crisp * cornerA, cornerA);
    return;
  }

  // Coarse first, then finer: 24, 12, 6, 3 CSS px, then the sharp texture.
  float b = t < 0.22 ? 24.0 : (t < 0.42 ? 12.0 : (t < 0.6 ? 6.0 : (t < 0.78 ? 3.0 : 1.0)));
  vec3 col;
  if (b > 1.0) {
    vec2 origin = floor(px / b) * b;
    vec3 avg = vec3(0.0);
    for (int yi = 0; yi < 3; yi++) {
      for (int xi = 0; xi < 3; xi++) {
        vec2 sp = origin + (vec2(float(xi), float(yi)) + 0.5) * (b / 3.0);
        avg += over(texture(uTex, sp / sz), bg);
      }
    }
    avg /= 9.0;
    float lum = dot(avg, vec3(0.299, 0.587, 0.114));
    vec3 mono = emerald(clamp(lum * 2.8 + 0.06, 0.0, 1.0));
    vec3 tinted = avg * vec3(0.55, 1.12, 0.82) + vec3(0.0, 0.07, 0.045);
    col = mix(mono, tinted, smoothstep(0.35, 0.7, t));

    vec2 f = fract(px / b);
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * b;
    float gap = smoothstep(0.25, 0.9, edge);
    float rim = 1.0 - smoothstep(0.9, 2.6, edge);
    col *= 0.55 + 0.45 * gap;
    col += vec3(0.20, 0.55, 0.40) * rim * gap * (1.0 - t) * 0.5;
    // Arrival glow: a block is brightest the moment it lands.
    col += vec3(0.16, 0.62, 0.42) * (1.0 - smoothstep(0.0, 0.2, t)) * 0.45;
  } else {
    vec3 tintedCrisp = crisp * vec3(0.72, 1.1, 0.9) + vec3(0.0, 0.05, 0.03);
    col = mix(tintedCrisp, crisp, smoothstep(0.78, 1.0, t));
  }
  outColor = vec4(col * cornerA, cornerA);
}`;
// #endregion arrive-shader

const DATASETS = {
  utilities: {
    title: 'Utilities, December',
    rows: [
      ['Gas and electric', 'Dual fuel, variable', '12 Dec', 112.75],
      ['Water', 'Water and sewerage', '15 Dec', 38.2],
      ['Council tax', 'Band C, month 9', '1 Dec', 164],
      ['Broadband', 'Fibre, 900 Mbps', '19 Dec', 34.99],
    ],
  },
  subscriptions: {
    title: 'Subscriptions, December',
    rows: [
      ['Video streaming', 'Standard plan', '4 Dec', 10.99],
      ['Music', 'Family plan', '9 Dec', 19.99],
      ['Cloud storage', '2 TB', '14 Dec', 8.99],
      ['Gym', 'Off-peak', '28 Dec', 27.5],
    ],
  },
  flat: {
    title: 'Flat share, December',
    rows: [
      ['Rent share', 'Room 2 of 3', '1 Dec', 725],
      ['Energy split', 'A third of £131.40', '12 Dec', 43.8],
      ['Cleaner', 'Fortnightly', '18 Dec', 26],
      ['Contents cover', 'Monthly', '22 Dec', 9.8],
    ],
  },
};
const PRESET_PROMPTS = {
  utilities: 'Utilities due this month',
  subscriptions: 'Subscriptions renewing soon',
  flat: 'Flat share bills',
};

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  dataset: 'utilities',
  rows: [],
  progress: REST_PROGRESS,
  anim: null,
  flashRect: [0, 0, 0, 0],
  flashT: 1,
  flash: null,
  cardW: 0,
  cardH: 0,
  uploads: 0,
  paints: 0,
  draws: 0,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
  lastPct: -1,
};

let stage = null;
let ctx2d = null;
let lastGeoKey = '';

const money = (n) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const totalOf = (rows) => rows.reduce((sum, r) => sum + (r.paid ? 0 : r.amount), 0);
// Exported to the checks: reduced motion turns the sweep into a jump.
const sweepDuration = (reduced) => (reduced ? 0 : SWEEP_MS);

function offsetWithin(el, ancestor) {
  let x = 0;
  let y = 0;
  let node = el;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y };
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
  noticeEl.hidden = false;
  noticeEl.textContent = reason;
  hudEl.textContent = 'Plain HTML dashboard, no pixel effect.';
}

// #region hit-sync
function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 360;
  const h = canvas.clientHeight || viewportEl.clientHeight || 486;
  if (w !== state.cardW || h !== state.cardH || !cardEl.style.getPropertyValue('--card-w')) {
    state.cardW = w;
    state.cardH = h;
    cardEl.style.setProperty('--card-w', `${w}px`);
    cardEl.style.setProperty('--card-h', `${h}px`);
    lastGeoKey = '';
    if (state.backend !== 'plain') canvas.requestPaint?.();
  }
}

function syncCardGeometry() {
  if (!('updateElementGeometry' in HTMLCanvasElement.prototype) || !canvas.contains(cardEl)) return;
  const unit = geometryUnit(canvas, cardEl, state.cardW);
  const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  canvas.updateElementGeometry(cardEl, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
  // Toggle an attribute so Chromium drops its cached hit-test result.
  cardEl.dataset.hitTick = cardEl.dataset.hitTick === '1' ? '0' : '1';
}
// #endregion hit-sync

function drawWebGL() {
  if (!stage || stage.lost || !canvas.contains(cardEl) || !stage.has(cardEl)) return;
  if (!stage.begin(BG)) return;
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    gl.uniform1f(uniform('uProgress'), state.progress);
    gl.uniform4f(uniform('uFlash'), ...state.flashRect);
    gl.uniform1f(uniform('uFlashT'), state.flashT);
  });
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

// The 2D route keeps the same cell order, with emerald cells laid over a sharp picture.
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
  ctx2d.fillStyle = '#030a07';
  ctx2d.fillRect(0, 0, w, h);
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  const cell = 24;
  const cols = Math.ceil(w / cell);
  const rowsN = Math.ceil(h / cell);
  for (let cy = 0; cy < rowsN; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const j = ((Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1 + 1) % 1;
      const delay = ((cx + 0.5) / cols) * 0.2 + ((cy + 0.5) / rowsN) * 0.8 + j * 0.15;
      const t = Math.max(0, Math.min(1, (state.progress * 1.65 - delay) / 0.5));
      if (t >= 1) continue;
      ctx2d.fillStyle = t <= 0 ? '#030a07' : `rgba(52, 211, 153, ${(0.9 * (1 - t)).toFixed(3)})`;
      ctx2d.fillRect(cx * cell + 1, cy * cell + 1, cell - 2, cell - 2);
    }
  }
  state.draws++;
  state.hasPainted = true;
}

function drawFrame() {
  if (state.backend === 'webgl2') drawWebGL();
  else if (state.backend === '2d') draw2D();
}

function updatePill() {
  const pct = Math.round(state.progress * 100);
  if (pct === state.lastPct) return;
  state.lastPct = pct;
  pillEl.textContent = `${pct}% arrived`;
  sweepRange.value = String(pct);
}

// #region sweep
function renderRows() {
  const data = DATASETS[state.dataset];
  titleEl.textContent = data.title;
  state.rows = data.rows.map(([payee, note, due, amount]) => ({ payee, note, due, amount, paid: false }));
  rowsEl.replaceChildren(...state.rows.map((r, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td class="c-payee"><strong></strong><small></small></td><td class="c-due"></td><td class="c-amt"></td><td class="c-pay"><button type="button" class="pa-pay">Pay</button></td>';
    tr.querySelector('strong').textContent = r.payee;
    tr.querySelector('small').textContent = r.note;
    tr.querySelector('.c-due').textContent = r.due;
    tr.querySelector('.c-amt').textContent = money(r.amount);
    const btn = tr.querySelector('.pa-pay');
    btn.dataset.row = String(i);
    btn.setAttribute('aria-label', `Pay ${r.payee} ${money(r.amount)}`);
    return tr;
  }));
  updateTotal();
  for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.preset === state.dataset));
}

function updateTotal() {
  const left = totalOf(state.rows);
  totalOut.value = money(left);
  payAllBtn.disabled = left === 0;
  payAllBtn.textContent = left === 0 ? 'All paid' : 'Pay all';
}

function pickDataset(text) {
  const s = text.toLowerCase();
  if (/sub|stream|music|app|renew|gym/.test(s)) return 'subscriptions';
  if (/rent|flat|share|house|room|split/.test(s)) return 'flat';
  if (/util|energy|gas|water|power|council|broadband/.test(s)) return 'utilities';
  const keys = Object.keys(DATASETS);
  let hsh = 0;
  for (const ch of s) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  return keys[hsh % keys.length];
}

function sweep(from = 0) {
  const dur = sweepDuration(isReduced());
  if (!dur) {
    state.anim = null;
    state.progress = 1;
    updatePill();
    drawFrame();
    return;
  }
  state.progress = from;
  state.anim = { from, start: performance.now(), dur: dur * (1 - from) };
  updatePill();
  startLoop();
}

function flashRow(el) {
  if (isReduced() || state.backend === 'plain') return;
  const o = offsetWithin(el, cardEl);
  state.flashRect = [o.x, o.y, o.x + el.offsetWidth, o.y + el.offsetHeight];
  state.flashT = 0;
  state.flash = { start: performance.now() };
  startLoop();
}

function build(datasetKey, promptText) {
  state.dataset = datasetKey;
  echoOut.value = promptText.trim().slice(0, 60) || PRESET_PROMPTS[datasetKey];
  state.flash = null;
  state.flashT = 1;
  renderRows();
  // The DOM change brings a paint event (and an upload); the sweep only moves a uniform.
  sweep(0);
}

const ease = (x) => 1 - Math.pow(1 - x, 3);

function startLoop() {
  if (state.rafId || state.backend === 'plain' || !state.onScreen) return;
  const tick = (now) => {
    state.rafId = 0;
    if (state.anim) {
      const k = Math.min(1, (now - state.anim.start) / Math.max(1, state.anim.dur));
      state.progress = state.anim.from + (1 - state.anim.from) * ease(k);
      if (k >= 1) {
        state.progress = 1;
        state.anim = null;
      }
      updatePill();
    }
    if (state.flash) {
      const k = Math.min(1, (now - state.flash.start) / FLASH_MS);
      state.flashT = k;
      if (k >= 1) state.flash = null;
    }
    drawFrame();
    if ((state.anim || state.flash) && state.onScreen) state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

function finishMotion() {
  stopLoop();
  if (state.anim) {
    state.anim = null;
    state.progress = 1;
    updatePill();
  }
  state.flash = null;
  state.flashT = 1;
  drawFrame();
}
// #endregion sweep

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: ARRIVE_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('The WebGL 2 context was lost, so this is the plain HTML dashboard.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        state.backend = 'webgl2';
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        lastGeoKey = '';
        canvas.requestPaint?.();
      },
    });
    hudEl.textContent = 'ElementGL pixel shader ready. Resting at 55% so both the blocks and the sharp rows show.';
  } catch (err) {
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 failed (${err.message}), so this uses ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('No 2D canvas context either, so this is the plain HTML dashboard.');
  else hudEl.textContent = '2D drawElementImage() route: emerald cells over a sharp picture.';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is not available in this browser, so this is the plain HTML dashboard.');
}

canvas.addEventListener('paint', (event) => {
  state.paints++;
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    const changed = event.changedElements ? Array.from(event.changedElements) : null;
    if (!changed || changed.includes(cardEl) || !stage.has(cardEl)) {
      stage.begin(BG);
      stage.upload(cardEl);
      state.uploads++;
    }
    drawWebGL();
  } else if (state.backend === '2d') {
    draw2D();
    syncCardGeometry();
  }
});

formEl.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = promptEl.value;
  build(pickDataset(text), text);
});

for (const chip of chips) {
  chip.addEventListener('click', () => {
    const key = chip.dataset.preset;
    promptEl.value = PRESET_PROMPTS[key];
    build(key, PRESET_PROMPTS[key]);
  });
}

rowsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.pa-pay');
  if (!btn || btn.disabled) return;
  const r = state.rows[Number(btn.dataset.row)];
  if (!r) return;
  r.paid = true;
  btn.disabled = true;
  btn.textContent = 'Paid';
  btn.closest('tr').classList.add('is-paid');
  updateTotal();
  flashRow(btn.closest('tr'));
});

payAllBtn.addEventListener('click', () => {
  if (payAllBtn.disabled) return;
  state.rows.forEach((r, i) => {
    if (r.paid) return;
    r.paid = true;
    const btn = rowsEl.querySelector(`.pa-pay[data-row="${i}"]`);
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Paid';
      btn.closest('tr').classList.add('is-paid');
    }
  });
  updateTotal();
  flashRow(rowsEl);
});

sweepRange.addEventListener('input', () => {
  stopLoop();
  state.anim = null;
  state.progress = Number(sweepRange.value) / 100;
  updatePill();
  drawFrame();
});

replayBtn.addEventListener('click', () => sweep(0));

// /shared/learn.js shows the reduced-motion notice for pages listed in the generated
// pages.js. Until this page is listed, it shows its own, and steps aside once the shared one exists.
let ownMotionNote = null;
function syncMotionNote() {
  const shared = document.querySelector('.learn-box');
  if (!isReduced() || shared) {
    ownMotionNote?.remove();
    ownMotionNote = null;
    return;
  }
  if (ownMotionNote) return;
  ownMotionNote = document.createElement('p');
  ownMotionNote.className = 'motion-warn pa-motion-note';
  ownMotionNote.setAttribute('role', 'note');
  const b = document.createElement('b');
  b.textContent = 'Reduced motion is on. ';
  const note = document.querySelector('meta[name="reduced-motion-note"]')?.content ?? '';
  ownMotionNote.append(b, note);
  stageWrap.before(ownMotionNote);
}

reducedQuery.addEventListener?.('change', () => {
  if (isReduced()) finishMotion();
  syncMotionNote();
});
syncMotionNote();

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (!state.onScreen) stopLoop();
    else if (state.anim || state.flash) startLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    measureCard();
    drawFrame();
  }).observe(viewportEl);
}

renderRows();
measureCard();
updatePill();
if (state.backend !== 'plain') canvas.requestPaint?.();

// ---- Live checks (isolated testStage() fixtures, plus a read-only look at the visible card) ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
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
    fragment: ARRIVE_FRAG,
    attributes: { preserveDrawingBuffer: true },
  });
  const done = async () => {
    glStage.dispose();
    cv.remove();
    window.__gfx?.retire?.(cv);
    await sleep(200);
  };
  return { cv, glStage, done };
}

function drawFixture(fx, card, w, h, progress, flash = [0, 0, 0, 0], flashT = 1) {
  fx.glStage.begin(BG);
  fx.glStage.quad(card, ElementGL.rect(fx.cv, 0, 0, w, h), (g, uniform) => {
    g.uniform1f(uniform('uProgress'), progress);
    g.uniform4f(uniform('uFlash'), ...flash);
    g.uniform1f(uniform('uFlashT'), flashT);
  });
  return fx.glStage.gl;
}

// Read one pixel at CSS coordinates (x, y) from a fixture's drawing buffer.
function readCss(gl, w, h, x, y) {
  const px = new Uint8Array(4);
  const rx = Math.max(0, Math.min(gl.drawingBufferWidth - 1, Math.round((x / w) * gl.drawingBufferWidth)));
  const ry = Math.max(0, Math.min(gl.drawingBufferHeight - 1, Math.round((1 - y / h) * gl.drawingBufferHeight)));
  gl.readPixels(rx, ry, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

const FX_W = 240;
const FX_H = 160;
const BARS = `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${FX_W}px;height:${FX_H}px;background:#05110c;">` +
  '<div style="position:absolute;left:10px;top:10px;width:220px;height:28px;background:#ffffff;"></div>' +
  '<div style="position:absolute;left:10px;top:112px;width:220px;height:40px;background:#e8f5ee;"></div></div>';

runTests(testsBody, [
  {
    name: 'ElementGL uploads the card and a finished sweep draws it sharp',
    expect: 'pass',
    why: 'Uploads a drawable card with texElementSubImage2D(), draws it at uProgress = 1 and reads the white bar back: it should be the element\'s own white with gl.getError() === 0.',
    run: async () => {
      const fx = await createFixture(FX_W, FX_H, BARS);
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        const up = fx.glStage.upload(card);
        const gl = drawFixture(fx, card, FX_W, FX_H, 1);
        const p = readCss(gl, FX_W, FX_H, 120, 24);
        const err = gl.getError();
        return need(
          up && up.w > 0 && err === gl.NO_ERROR && p[0] > 240 && p[1] > 240 && p[2] > 240,
          `uploaded ${up?.w}x${up?.h}, top bar rgb(${p[0]},${p[1]},${p[2]}) at uProgress=1, gl.getError()=${err}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Drawing buffers are scaled by devicePixelRatio',
    expect: 'pass',
    why: 'ElementGL sizes the buffer to the canvas box times devicePixelRatio (capped at 3). Checks gl.drawingBufferWidth and gl.drawingBufferHeight on a fixture, and canvas.width against clientWidth on the visible card.',
    run: async () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const fx = await createFixture(FX_W, FX_H, BARS);
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const gl = drawFixture(fx, card, FX_W, FX_H, 1);
        const ew = Math.round(FX_W * dpr);
        const eh = Math.round(FX_H * dpr);
        const fixOk = gl.drawingBufferWidth === ew && gl.drawingBufferHeight === eh;
        let live = 'visible card skipped (not WebGL)';
        let liveOk = true;
        if (state.backend === 'webgl2' && stage) {
          const lw = Math.round(canvas.clientWidth * dpr);
          const lh = Math.round(canvas.clientHeight * dpr);
          liveOk = Math.abs(stage.gl.drawingBufferWidth - lw) <= 2 && Math.abs(stage.gl.drawingBufferHeight - lh) <= 2;
          live = `visible card ${stage.gl.drawingBufferWidth}x${stage.gl.drawingBufferHeight} for ${canvas.clientWidth}x${canvas.clientHeight} CSS (${((canvas.width * canvas.height) / 1e6).toFixed(2)} MP)`;
        }
        return need(
          fixOk && liveOk,
          `DPR ${dpr}: fixture ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} for ${FX_W}x${FX_H} CSS (expected ${ew}x${eh}); ${live}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'At the 55% rest, top rows are sharp and lower rows are emerald blocks',
    expect: 'pass',
    why: 'Draws the same fixture at uProgress 0, 0.55 and 1. The top bar should match the finished frame at 0.55, the lower bar should turn green-dominant blocks, and at 0 the top bar should be empty grid.',
    run: async () => {
      const fx = await createFixture(FX_W, FX_H, BARS);
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        // The top-left cells are past the wave at 0.55; the lower bar is inside it.
        const topXs = [15, 40, 65, 90];
        const lowXs = [40, 80, 120, 160, 200];
        const sample = (gl, y, xs) => xs.map((x) => readCss(gl, FX_W, FX_H, x, y));
        let gl = drawFixture(fx, card, FX_W, FX_H, 1);
        const topDone = sample(gl, 24, topXs);
        const lowDone = sample(gl, 132, lowXs);
        gl = drawFixture(fx, card, FX_W, FX_H, REST_PROGRESS);
        const topRest = sample(gl, 24, topXs);
        const lowRest = sample(gl, 132, lowXs);
        gl = drawFixture(fx, card, FX_W, FX_H, 0);
        const topZero = readCss(gl, FX_W, FX_H, 120, 24);
        const topSame = topRest.every((p, i) => p[0] === topDone[i][0] && p[1] === topDone[i][1] && p[2] === topDone[i][2]);
        const greenLead = lowRest.map((p) => p[1] - p[0]);
        const avgLead = Math.round(greenLead.reduce((a, b) => a + b, 0) / greenLead.length);
        const lowDiff = lowRest.filter((p, i) => Math.abs(p[0] - lowDone[i][0]) > 20).length;
        return need(
          topSame && avgLead > 40 && lowDiff >= 3 && topZero[0] < 40,
          `top bar at 0.55 matches finished frame: ${topSame}; lower bar green lead ${avgLead} (rgb(${lowRest[2].slice(0, 3).join(',')}) vs finished rgb(${lowDone[2].slice(0, 3).join(',')})), ${lowDiff}/5 samples changed; top bar at 0 rgb(${topZero.slice(0, 3).join(',')}).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Changing an <output> total fires paint and the new upload changes the pixels',
    expect: 'pass',
    why: 'Sets the value of an <output> inside a drawable fixture, waits for the paint event, uploads again and compares a strip of pixels across the figure at uProgress = 1.',
    run: async () => {
      const fx = await createFixture(FX_W, FX_H,
        `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${FX_W}px;height:${FX_H}px;background:#05110c;color:#ffffff;font:800 30px/1 system-ui;padding:20px;box-sizing:border-box;">` +
        '<output class="fx-out">£1</output></div>');
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        const strip = (gl) => {
          let sum = 0;
          for (let x = 22; x < 220; x += 4) for (const y of [28, 34, 40]) sum += readCss(gl, FX_W, FX_H, x, y)[0];
          return sum;
        };
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const before = strip(drawFixture(fx, card, FX_W, FX_H, 1));
        let paints = 0;
        fx.cv.addEventListener('paint', () => { paints++; });
        card.querySelector('.fx-out').value = '£888.88';
        await nextPaint(fx.cv);
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const after = strip(drawFixture(fx, card, FX_W, FX_H, 1));
        return need(
          paints >= 1 && after > before * 1.5,
          `paint events after the change: ${paints}; red sum across the figure ${before} -> ${after}. Visible total reads ${totalOut.value} (${totalOf(state.rows).toFixed(2)} from state).`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The bottom control hit-tests where it is drawn, 0 px off',
    expect: 'pass',
    why: 'On the visible card: card height equals canvas height (to 1 px), the rects match (to 2 px), and Pay all\'s rect sits at its layout offset inside the canvas. elementsFromPoint() then probes Pay all and the last row\'s Pay button at their drawn centres on the visible card (scrolled into view and back within one task), and again on a fixture built from the same .pa-card CSS.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) throw new Error('updateElementGeometry() unavailable');
      if (state.backend === 'plain') throw new Error('visible card is plain HTML');
      const cr = canvas.getBoundingClientRect();
      const kr = cardEl.getBoundingClientRect();
      const dh = Math.abs(cardEl.offsetHeight - canvas.clientHeight);
      const drh = Math.abs(kr.height - cr.height);
      const o = offsetWithin(payAllBtn, cardEl);
      const br = payAllBtn.getBoundingClientRect();
      const dy = br.top - (cr.top + o.y);
      const dx = br.left - (cr.left + o.x);
      // elementsFromPoint() only sees the viewport, and Pay all is below the first screen on a phone.
      // Scroll the canvas to the centre, probe, and scroll back inside one task, so no frame is painted scrolled.
      const rowPays = rowsEl.querySelectorAll('.pa-pay');
      const targets = [payAllBtn, rowPays[rowPays.length - 1]].filter(Boolean);
      const sx = scrollX;
      const sy = scrollY;
      let probes = [];
      canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
      try {
        const vr = canvas.getBoundingClientRect();
        probes = targets.map((el) => {
          const eo = offsetWithin(el, cardEl);
          const er = el.getBoundingClientRect();
          const x = vr.left + eo.x + el.offsetWidth / 2;
          const y = vr.top + eo.y + el.offsetHeight / 2;
          return { el, y: eo.y, dy: er.top - (vr.top + eo.y), hit: document.elementsFromPoint(x, y).includes(el) };
        });
      } finally {
        window.scrollTo({ left: sx, top: sy, behavior: 'instant' });
      }
      const restored = scrollX === sx && scrollY === sy;
      const liveHit = probes.length === targets.length && probes.every((p) => p.hit && Math.abs(p.dy) < 1);
      const probeText = probes.map((p) => `${p.el === payAllBtn ? 'Pay all' : 'last-row Pay'} (y=${p.y}) hit=${p.hit} dy=${p.dy.toFixed(1)}`).join(', ');

      const fw = 300;
      const fh = 230;
      const fx = await createFixture(fw, fh,
        `<article class="pa-card fx-card" drawable style="--card-w:${fw}px;--card-h:${fh}px">` +
        '<p class="pa-title">Fixture</p><table class="pa-table"><tbody><tr><td class="c-payee"><strong>Water</strong></td><td class="c-pay"><button type="button" class="pa-pay fx-pay">Pay</button></td></tr></tbody></table>' +
        '<div class="pa-foot"><div><output class="pa-total">£1.00</output></div><button type="button" class="pa-payall fx-all">Pay all</button></div></article>');
      let fixDetail = '';
      let fixOk = false;
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        drawFixture(fx, card, fw, fh, REST_PROGRESS);
        const unit = geometryUnit(fx.cv, card, fw);
        fx.cv.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
        card.dataset.hitTick = '1';
        await twoFrames();
        const all = card.querySelector('.fx-all');
        const fr = fx.cv.getBoundingClientRect();
        const fo = offsetWithin(all, card);
        const ar = all.getBoundingClientRect();
        const fdy = ar.top - (fr.top + fo.y);
        const hit = document.elementsFromPoint(fr.left + fo.x + all.offsetWidth / 2, fr.top + fo.y + all.offsetHeight / 2).includes(all);
        const fdh = Math.abs(card.offsetHeight - fh);
        fixOk = hit && Math.abs(fdy) < 1 && fdh <= 1;
        fixDetail = `fixture Pay all hit=${hit} at y=${fo.y}, offset ${fdy.toFixed(1)} px, card ${card.offsetHeight}/${fh} px`;
      } finally {
        await fx.done();
      }
      const liveOk = dh <= 1 && drh <= 2 && Math.abs(dy) < 1 && Math.abs(dx) < 1 && liveHit && restored;
      return need(
        liveOk && fixOk,
        `visible card ${cardEl.offsetHeight}/${canvas.clientHeight} px (rect diff ${drh.toFixed(1)} px); Pay all at layout y=${o.y}, drawn offset ${dy.toFixed(1)} px vertical, ${dx.toFixed(1)} px horizontal; live elementsFromPoint: ${probeText}, scroll restored=${restored}; ${fixDetail}.`
      );
    },
  },
  {
    name: 'Reduced motion: the rest frame is deterministic and a prompt jumps to sharp',
    expect: 'pass',
    why: 'Draws the 55% frame twice on a fixture and compares 15 pixels, checks sweepDuration(true) is 0 so a prompt under reduced motion goes straight to uProgress = 1, and checks no animation loop runs while the page rests.',
    run: async () => {
      const fx = await createFixture(FX_W, FX_H, BARS);
      try {
        await nextPaint(fx.cv);
        const card = fx.cv.querySelector('.fx-card');
        fx.glStage.begin(BG);
        fx.glStage.upload(card);
        const pts = [];
        for (const y of [24, 90, 132]) for (const x of [30, 75, 120, 165, 210]) pts.push([x, y]);
        let gl = drawFixture(fx, card, FX_W, FX_H, REST_PROGRESS);
        const a = pts.map(([x, y]) => readCss(gl, FX_W, FX_H, x, y));
        gl = drawFixture(fx, card, FX_W, FX_H, REST_PROGRESS);
        const b = pts.map(([x, y]) => readCss(gl, FX_W, FX_H, x, y));
        const same = a.filter((p, i) => p[0] === b[i][0] && p[1] === b[i][1] && p[2] === b[i][2]).length;
        const idle = !state.anim && !state.flash ? state.rafId === 0 : true;
        return need(
          same === pts.length && sweepDuration(true) === 0 && sweepDuration(false) === SWEEP_MS && idle,
          `${same}/${pts.length} pixels identical across two 0.55 frames (e.g. rgb(${a[12].slice(0, 3).join(',')})); sweepDuration(true)=${sweepDuration(true)} ms, normal ${sweepDuration(false)} ms; loop idle at rest: ${idle}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'pixel-arrive dashboard',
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
      rescue: () => enterPlainFallback('The canvas was blank after the live checks, so this is the plain HTML dashboard.'),
    },
  ]),
]);
