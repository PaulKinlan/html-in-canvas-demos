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

// Twelve scenes painted with CSS gradients, so the tiles have hard horizons and suns for the lens to bend.
const SCENES = [
  { name: 'Harbour', s1: '#1e3a8a', s2: '#60a5fa', g1: '#0f766e', g2: '#134e4a', sun: '#fde68a', sx: '72%', sy: '28%', hx: '30%' },
  { name: 'Alpine', s1: '#0c4a6e', s2: '#bae6fd', g1: '#e2e8f0', g2: '#64748b', sun: '#ffffff', sx: '24%', sy: '22%', hx: '65%' },
  { name: 'Meadow', s1: '#38bdf8', s2: '#e0f2fe', g1: '#65a30d', g2: '#365314', sun: '#fef08a', sx: '70%', sy: '24%', hx: '40%' },
  { name: 'Dusk', s1: '#312e81', s2: '#f472b6', g1: '#1e1b4b', g2: '#0f0d2e', sun: '#fdba74', sx: '50%', sy: '48%', hx: '70%' },
  { name: 'Canyon', s1: '#7c2d12', s2: '#fdba74', g1: '#b45309', g2: '#78350f', sun: '#fff7ed', sx: '30%', sy: '26%', hx: '55%' },
  { name: 'Dunes', s1: '#0369a1', s2: '#fcd34d', g1: '#f59e0b', g2: '#b45309', sun: '#fffbeb', sx: '68%', sy: '30%', hx: '35%' },
  { name: 'Lagoon', s1: '#0891b2', s2: '#a5f3fc', g1: '#06b6d4', g2: '#155e75', sun: '#fefce8', sx: '28%', sy: '30%', hx: '75%' },
  { name: 'Forest', s1: '#14532d', s2: '#86efac', g1: '#166534', g2: '#052e16', sun: '#ecfccb', sx: '76%', sy: '20%', hx: '45%' },
  { name: 'Orchard', s1: '#be185d', s2: '#fbcfe8', g1: '#4d7c0f', g2: '#1a2e05', sun: '#fff1f2', sx: '36%', sy: '34%', hx: '60%' },
  { name: 'Tundra', s1: '#334155', s2: '#cbd5e1', g1: '#f8fafc', g2: '#94a3b8', sun: '#fef9c3', sx: '62%', sy: '36%', hx: '25%' },
  { name: 'Volcano', s1: '#18181b', s2: '#dc2626', g1: '#27272a', g2: '#09090b', sun: '#fb923c', sx: '48%', sy: '40%', hx: '50%' },
  { name: 'Aurora', s1: '#022c22', s2: '#34d399', g1: '#0f172a', g2: '#020617', sun: '#d9f99d', sx: '30%', sy: '20%', hx: '68%' },
];
const TILE_COUNT = 36;
const DEFAULT_FOCUS = 5;

const stageWrap = document.getElementById('pg-stage');
const viewportEl = document.getElementById('pg-viewport');
const canvas = document.getElementById('pg-canvas');
const cardEl = document.getElementById('pg-card');
const gridEl = document.getElementById('pg-grid');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('pg-hud');
const noticeEl = document.getElementById('pg-notice');
const pillEl = document.getElementById('pg-pill');
const focusOut = document.getElementById('focus-out');
const densityRange = document.getElementById('density');
const densityOut = document.getElementById('density-out');
const lensBtn = document.getElementById('lens-btn');
const pickedOut = document.getElementById('picked-out');
const reducedChk = document.getElementById('chk-reduced');
const motionNote = document.getElementById('pg-motion');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

function tileName(i) {
  return `${SCENES[i % SCENES.length].name} ${String(i + 1).padStart(2, '0')}`;
}

function buildTiles(host, count = TILE_COUNT) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const sc = SCENES[i % SCENES.length];
    const art = document.createElement('article');
    art.className = 'tile';
    art.tabIndex = 0;
    art.setAttribute('role', 'listitem');
    art.dataset.index = String(i);
    art.setAttribute('aria-label', tileName(i));
    for (const k of ['s1', 's2', 'g1', 'g2', 'sun', 'sx', 'sy', 'hx']) art.style.setProperty(`--${k}`, sc[k]);
    const cap = document.createElement('span');
    cap.className = 'cap';
    cap.textContent = tileName(i);
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'pick';
    pick.setAttribute('aria-pressed', 'false');
    pick.setAttribute('aria-label', `Pick ${tileName(i)}`);
    pick.textContent = '♥';
    art.append(cap, pick);
    frag.append(art);
  }
  host.append(frag);
}

// Density 3 to 7 is a continuous number (a pinch moves it smoothly); the column count is its nearest whole number.
// Square tiles: the row height is the column width, set from the grid's own width.
function applyColumns(grid, card, cols) {
  grid.style.setProperty('--cols', String(cols));
  const gw = grid.clientWidth;
  if (gw > 0) grid.style.setProperty('--row', `${Math.max(24, (gw - (cols - 1) * 6) / cols).toFixed(2)}px`);
  card.toggleAttribute('data-dense', cols >= 6);
}

function lensParams(density, on, lens, grid) {
  const f = Math.max(0, Math.min(1, (density - 3) / 4));
  return {
    lens: [lens.x, lens.y],
    radius: 64 + 22 * f,
    mag: 1.7 + 1.1 * f,
    blur: 2 + 6 * f,
    on,
    grid,
  };
}

// #region lens-shader
const LENS_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;      // card size in CSS px
uniform vec2 uLens;      // lens centre in CSS px
uniform float uRadius;   // lens radius in CSS px
uniform float uMag;      // magnification at the centre
uniform float uOn;       // 0 = lens off, 1 = lens on
uniform float uBlur;     // neighbour blur radius in CSS px, from density
uniform vec4 uGrid;      // grid box in CSS px: x0, y0, x1, y1

out vec4 outColor;

// Glass sphere: a pixel at distance r looks at r * k, where k = 1 / (1 + (mag - 1) * z)
// and z = sqrt(1 - t*t) is the sphere's height. k = 1/mag at the centre and 1 at the rim.
vec2 lensSource(vec2 p) {
  vec2 d = p - uLens;
  float t = length(d) / max(uRadius, 1.0);
  if (t >= 1.0) return p;
  float z = sqrt(1.0 - t * t);
  float k = 1.0 / (1.0 + (uMag - 1.0) * z * uOn);
  return uLens + d * k;
}

vec4 sampleGrid(vec2 p) {
  p = clamp(p, uGrid.xy + 0.5, uGrid.zw - 0.5);
  return texture(uTex, p / uSize);
}

vec4 neighbours(vec2 p, vec2 d, float r) {
  float fall = smoothstep(uRadius, uRadius + 150.0, r);
  float b = uBlur * uOn * (0.35 + 0.65 * fall);
  vec2 dir = r > 0.001 ? d / r : vec2(1.0, 0.0);
  vec2 across = vec2(-dir.y, dir.x);
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int i = -4; i <= 4; i++) {
    float o = float(i) * 0.25;
    float w = 1.0 - abs(o) * 0.6;
    acc += sampleGrid(p + dir * (o * b)) * w;
    acc += sampleGrid(p + across * (o * b * 0.6)) * w;
    wsum += 2.0 * w;
  }
  vec4 c = acc / wsum;
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  c.rgb = mix(c.rgb, vec3(lum), 0.35 * uOn * fall);
  c.rgb *= 1.0 - 0.36 * uOn * fall;
  // Soft shadow just outside the glass.
  c.rgb *= 1.0 - 0.45 * uOn * (1.0 - smoothstep(uRadius, uRadius + 16.0, r));
  return c;
}

void main() {
  vec2 p = vUv * uSize;
  vec4 base = texture(uTex, vUv);
  bool inGrid = p.x >= uGrid.x && p.x <= uGrid.z && p.y >= uGrid.y && p.y <= uGrid.w;
  if (!inGrid || uOn <= 0.001) {
    outColor = base;
    return;
  }
  vec2 d = p - uLens;
  float r = length(d);
  vec4 outside = neighbours(p, d, r);
  if (r >= uRadius) {
    outColor = outside;
    return;
  }
  float t = r / uRadius;
  vec2 dir = r > 0.001 ? d / r : vec2(1.0, 0.0);
  vec2 s = lensSource(p);
  float fringe = smoothstep(0.65, 1.0, t) * 1.6 * uOn;
  vec4 cg = sampleGrid(s);
  vec4 glass = vec4(sampleGrid(s + dir * fringe).r, cg.g, sampleGrid(s - dir * fringe).b, cg.a);
  float z = sqrt(max(0.0, 1.0 - t * t));
  vec2 hl = d / uRadius - vec2(-0.38, -0.44);
  float spec = exp(-dot(hl, hl) * 10.0) * 0.26 * uOn;
  float rim = smoothstep(0.88, 0.985, t) * uOn;
  glass.rgb = glass.rgb * (0.93 + 0.07 * z) + vec3(spec) * glass.a + vec3(0.42) * rim * glass.a;
  float edge = smoothstep(uRadius - 1.25, uRadius, r);
  outColor = mix(glass, outside, edge);
}`;
// #endregion lens-shader

// The same mapping as lensSource() in the shader, in CSS px of the card.
function lensSourcePx(x, y, p) {
  const dx = x - p.lens[0];
  const dy = y - p.lens[1];
  const t = Math.hypot(dx, dy) / Math.max(p.radius, 1);
  if (t >= 1 || p.on <= 0.001) return { x, y, inLens: false };
  const z = Math.sqrt(1 - t * t);
  const k = 1 / (1 + (p.mag - 1) * z * p.on);
  return { x: p.lens[0] + dx * k, y: p.lens[1] + dy * k, inLens: true };
}

function setLensUniforms(gl, uniform, p) {
  gl.uniform2f(uniform('uLens'), p.lens[0], p.lens[1]);
  gl.uniform1f(uniform('uRadius'), p.radius);
  gl.uniform1f(uniform('uMag'), p.mag);
  gl.uniform1f(uniform('uOn'), p.on);
  gl.uniform1f(uniform('uBlur'), p.blur);
  gl.uniform4f(uniform('uGrid'), p.grid[0], p.grid[1], p.grid[2], p.grid[3]);
}

function inGridBox(x, y, g) {
  return x >= g[0] && x <= g[2] && y >= g[1] && y <= g[3];
}

// #region tap-routing
// Hit boxes follow layout, but inside the lens the picture is magnified. On a click
// inside the lens, run the lens mapping on the tap point and click whatever is drawn there.
function installTapRouting(card, cv, getParams, onRouted = () => {}) {
  let down = null;
  let routing = false;
  card.addEventListener('pointerdown', () => { down = getParams(); }, true);
  card.addEventListener('click', (e) => {
    if (routing || e.detail === 0) return;
    const p = down ?? getParams();
    down = null;
    const r = cv.getBoundingClientRect();
    const z = cssZoom(cv);
    const x = (e.clientX - r.left) / z;
    const y = (e.clientY - r.top) / z;
    if (!inGridBox(x, y, p.grid)) return;
    const src = lensSourcePx(x, y, p);
    if (!src.inLens || Math.hypot(src.x - x, src.y - y) < 0.5) return;
    const hits = document.elementsFromPoint(r.left + src.x * z, r.top + src.y * z);
    const drawn = hits.find((el) => card.contains(el) && el.closest('.pick, .tile'));
    const want = drawn?.closest('.pick') ?? drawn?.closest('.tile') ?? null;
    const have = e.target?.closest?.('.pick') ?? e.target?.closest?.('.tile') ?? null;
    if (want === have) return;
    e.stopPropagation();
    e.preventDefault();
    if (want) {
      routing = true;
      try { want.click(); } finally { routing = false; }
    }
    onRouted(want, have);
  }, true);
}
// #endregion tap-routing

const state = {
  backend: 'init',
  density: 4,
  cols: 4,
  lensOn: true,
  on: 1,
  lens: { x: 150, y: 150 },
  target: { x: 150, y: 150 },
  cardW: 360,
  cardH: 540,
  grid: [12, 50, 348, 420],
  focusIdx: DEFAULT_FOCUS,
  picked: 0,
  routed: 0,
  paints: 0,
  uploads: 0,
  frames: 0,
  onScreen: true,
  hasPainted: false,
  rafId: 0,
  lastAt: 0,
  placed: false,
};

let stage = null;
let ctx2d = null;

const currentParams = () => lensParams(state.density, state.on, state.lens, state.grid);

// #region hit-sync
const unitCache = { key: '', unit: 1 };
let lastGeoKey = '';

function cachedGeometryUnit(cv, el, cssW) {
  const zoom = cssZoom(el);
  const key = `${cv.width}x${cv.height}/${cv.clientWidth}x${cv.clientHeight}/${Math.round(cssW)}/${zoom}`;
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

function measureCardSize() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 360;
  const h = canvas.clientHeight || viewportEl.clientHeight || 540;
  if (w !== state.cardW || h !== state.cardH || !cardEl.style.getPropertyValue('--card-w')) {
    state.cardW = w;
    state.cardH = h;
    cardEl.style.setProperty('--card-w', `${w}px`);
    cardEl.style.setProperty('--card-h', `${h}px`);
    applyColumns(gridEl, cardEl, state.cols);
    state.placed = false;
    unitCache.key = '';
    lastGeoKey = '';
    canvas.requestPaint?.();
    return true;
  }
  return false;
}
// #endregion hit-sync

function measureLayout() {
  if (!canvas.contains(cardEl)) return;
  const x0 = gridEl.offsetLeft;
  const y0 = gridEl.offsetTop;
  state.grid = [x0, y0, x0 + gridEl.offsetWidth, y0 + gridEl.offsetHeight];
  if (!state.placed) {
    const t = focusTileCentre();
    if (t) {
      state.target = t;
      state.lens = { ...t };
      state.placed = true;
    }
  }
  clampTarget();
}

function clampTarget() {
  const g = state.grid;
  const m = 6;
  state.target.x = Math.max(g[0] + m, Math.min(g[2] - m, state.target.x));
  state.target.y = Math.max(g[1] + m, Math.min(g[3] - m, state.target.y));
}

function focusTileCentre() {
  const tile = gridEl.children[state.focusIdx];
  if (!tile || tile.offsetParent !== cardEl) return null;
  return { x: tile.offsetLeft + tile.offsetWidth / 2, y: tile.offsetTop + tile.offsetHeight / 2 };
}

// Writing the same text into an element inside the canvas still counts as a change and fires
// another paint event, so only write when the text differs.
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function updateReadouts() {
  const p = currentParams();
  setText(densityOut, `${state.cols} cols`);
  setText(pickedOut, `${state.picked} picked`);
  setText(focusOut, tileName(state.focusIdx));
  setText(pillEl, `${state.cols} columns · lens ${state.lensOn ? 'on' : 'off'}`);
  const route =
    state.backend === 'webgl2' ? 'WebGL 2 (ElementGL)' :
    state.backend === '2d' ? '2D drawElementImage()' : 'Plain HTML';
  setText(hudEl, `${route} · lens r=${p.radius.toFixed(0)} px ×${p.mag.toFixed(2)} · blur ${p.blur.toFixed(1)} px · ${state.paints} paints, ${state.uploads} uploads, ${state.routed} routed taps`);
}

function showNotice(msg) {
  noticeEl.hidden = !msg;
  noticeEl.textContent = msg || '';
}

// One step of the lens follow. Under reduced motion it snaps, so every frame is the same picture.
function stepLens(s, dt, reduced) {
  const goal = s.lensOn ? 1 : 0;
  if (reduced) {
    s.lens.x = s.target.x;
    s.lens.y = s.target.y;
    s.on = goal;
    return false;
  }
  const kPos = 1 - Math.exp(-dt * 14);
  const kOn = 1 - Math.exp(-dt * 10);
  s.lens.x += (s.target.x - s.lens.x) * kPos;
  s.lens.y += (s.target.y - s.lens.y) * kPos;
  s.on += (goal - s.on) * kOn;
  const moving = Math.hypot(s.target.x - s.lens.x, s.target.y - s.lens.y) > 0.25 || Math.abs(goal - s.on) > 0.003;
  if (!moving) {
    s.lens.x = s.target.x;
    s.lens.y = s.target.y;
    s.on = goal;
  }
  return moving;
}

function drawWebGL() {
  if (!stage || stage.lost || !canvas.contains(cardEl) || !stage.has(cardEl)) return false;
  if (!stage.begin([0.051, 0.059, 0.078, 1])) return false;
  const p = currentParams();
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => setLensUniforms(gl, uniform, p));
  syncCardGeometry();
  state.hasPainted = true;
  state.frames++;
  return true;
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
  const p = currentParams();
  ctx2d.reset();
  ctx2d.scale(dpr, dpr);
  if (p.on > 0.01) {
    // Magnified copy first, clipped to the lens, so the last draw (which sets the hit box) is the unscaled card.
    const [lx, ly] = p.lens;
    const m = 1 + (p.mag - 1) * 0.8 * p.on;
    ctx2d.drawElementImage(cardEl, 0, 0, w, h);
    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.arc(lx, ly, p.radius, 0, Math.PI * 2);
    ctx2d.clip();
    ctx2d.translate(lx, ly);
    ctx2d.scale(m, m);
    ctx2d.translate(-lx, -ly);
    ctx2d.drawElementImage(cardEl, 0, 0, w, h);
    ctx2d.restore();
    ctx2d.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx2d.lineWidth = 2;
    ctx2d.beginPath();
    ctx2d.arc(lx, ly, p.radius, 0, Math.PI * 2);
    ctx2d.stroke();
  } else {
    ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  }
  lastGeoKey = '';
  syncCardGeometry();
  state.hasPainted = true;
  state.frames++;
}

function drawFrame() {
  if (state.backend === 'webgl2') drawWebGL();
  else if (state.backend === '2d') draw2D();
  updateReadouts();
}

function tick(now) {
  state.rafId = 0;
  if (!state.onScreen || document.hidden || state.backend === 'plain') return;
  const dt = Math.min(0.05, Math.max(0, (now - (state.lastAt || now)) / 1000));
  state.lastAt = now;
  const moving = stepLens(state, dt || 0.016, isReduced());
  drawFrame();
  if (moving && !isReduced()) state.rafId = requestAnimationFrame(tick);
  else state.lastAt = 0;
}

function kick() {
  if (state.rafId || !state.onScreen || document.hidden || state.backend === 'plain') return;
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId) cancelAnimationFrame(state.rafId);
  state.rafId = 0;
  state.lastAt = 0;
}

function setDensity(v) {
  state.density = Math.max(3, Math.min(7, v));
  const cols = Math.round(state.density);
  if (cols !== state.cols) {
    state.cols = cols;
    applyColumns(gridEl, cardEl, cols);
    densityRange.value = String(cols);
    // The focused tile moved with the reflow; keep the lens over it.
    const t = focusTileCentre();
    if (t) state.target = t;
    measureLayout();
  }
  updateReadouts();
  kick();
}

function setTargetFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  const z = cssZoom(canvas);
  const x = (e.clientX - r.left) / z;
  const y = (e.clientY - r.top) / z;
  if (!inGridBox(x, y, state.grid)) return;
  state.target = { x, y };
  clampTarget();
  kick();
}

function focusTile(tile, moveLens) {
  const idx = Number(tile.dataset.index);
  gridEl.children[state.focusIdx]?.classList.remove('is-focus');
  state.focusIdx = idx;
  tile.classList.add('is-focus');
  if (moveLens) {
    const t = focusTileCentre();
    if (t) {
      state.target = t;
      clampTarget();
    }
  }
  updateReadouts();
  kick();
}

function enterPlainFallback(reason) {
  stopLoop();
  state.backend = 'plain';
  stageWrap.classList.add('is-plain');
  if (cardEl.parentElement !== plainHost) plainHost.append(cardEl);
  showNotice(reason);
  updateReadouts();
}

function exitPlainFallback() {
  stageWrap.classList.remove('is-plain');
  if (cardEl.parentElement !== canvas) canvas.append(cardEl);
  lastGeoKey = '';
  unitCache.key = '';
  showNotice('');
}

// ---- Set up the card ----
buildTiles(gridEl);
gridEl.children[DEFAULT_FOCUS]?.classList.add('is-focus');
applyColumns(gridEl, cardEl, state.cols);

if (glSupported) {
  try {
    stage = new ElementGL(canvas, {
      fragment: LENS_FRAG,
      onLost: () => enterPlainFallback('The browser took the WebGL 2 context away. The grid stays usable as plain HTML until it comes back.'),
      onRestored: () => {
        state.backend = 'webgl2';
        exitPlainFallback();
        canvas.requestPaint?.();
      },
    });
    state.backend = 'webgl2';
  } catch (err) {
    stage = null;
    showNotice(`WebGL 2 could not start (${err.message}). Using the 2D drawElementImage() fallback without blur.`);
  }
}
if (!stage && supported2d) {
  ctx2d = canvas.getContext('2d');
  if (ctx2d) {
    state.backend = '2d';
    if (noticeEl.hidden) showNotice('texElementSubImage2D() is not available here, so the lens is drawn with 2D drawElementImage() and there is no neighbour blur.');
    canvas.addEventListener('contextlost', () => enterPlainFallback('The 2D canvas lost its context. Showing the grid as plain HTML.'));
  }
}
if (!stage && !ctx2d) {
  enterPlainFallback('HTML-in-canvas is not available in this browser, so the grid is shown as plain HTML with no lens.');
}

canvas.addEventListener('paint', () => {
  if (state.backend === 'plain') return;
  measureCardSize();
  measureLayout();
  if (state.backend === 'webgl2') {
    if (!stage || stage.lost) return;
    try {
      stage.upload(cardEl);
      state.uploads++;
    } catch (err) {
      if (/paint record/i.test(err?.message ?? '')) {
        canvas.requestPaint?.();
        return;
      }
      throw err;
    }
  }
  state.paints++;
  if (isReduced()) stepLens(state, 0, true);
  drawFrame();
  kick();
});

installTapRouting(cardEl, canvas, currentParams, () => {
  state.routed++;
  updateReadouts();
});

gridEl.addEventListener('click', (e) => {
  const pick = e.target.closest?.('.pick');
  if (pick) {
    const on = pick.getAttribute('aria-pressed') !== 'true';
    pick.setAttribute('aria-pressed', String(on));
    state.picked += on ? 1 : -1;
    updateReadouts();
    return;
  }
  const tile = e.target.closest?.('.tile');
  if (tile) focusTile(tile, true);
});

gridEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const tile = e.target.closest?.('.tile');
  if (!tile || e.target !== tile) return;
  e.preventDefault();
  focusTile(tile, true);
});

cardEl.addEventListener('pointermove', (e) => {
  if (state.backend === 'plain' || e.pointerType === 'touch') return;
  setTargetFromEvent(e);
});

// Pinch: two touch pointers on the grid change the density continuously.
const touches = new Map();
let pinch = null;
gridEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    pinch = { d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), start: state.density };
  }
});
gridEl.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size === 2) {
    const [a, b] = [...touches.values()];
    const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
    // Fingers apart means fewer, bigger tiles.
    setDensity(pinch.start * (pinch.d0 / d));
  }
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  gridEl.addEventListener(type, (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
  });
}
// A trackpad pinch arrives as a wheel event with ctrlKey set.
cardEl.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || state.backend === 'plain') return;
  e.preventDefault();
  setDensity(state.density + e.deltaY * 0.02);
}, { passive: false });

densityRange.addEventListener('input', () => setDensity(Number(densityRange.value)));

lensBtn.addEventListener('click', () => {
  state.lensOn = !state.lensOn;
  lensBtn.setAttribute('aria-pressed', String(state.lensOn));
  lensBtn.textContent = state.lensOn ? 'Lens on' : 'Lens off';
  updateReadouts();
  kick();
});

// /shared/learn.js shows its own reduced-motion notice once the page is in the menu; this one stands in until then.
function syncMotionNote(recheck = true) {
  const show = isReduced() && !document.querySelector('aside.motion-warn');
  motionNote.hidden = !show;
  motionNote.classList.toggle('motion-warn', show);
  // learn.js may add its notice after this listener ran; look again once it has.
  if (recheck && show) setTimeout(() => syncMotionNote(false), 0);
}

function onReducedChange() {
  syncMotionNote();
  if (isReduced()) {
    stopLoop();
    stepLens(state, 0, true);
  }
  kick();
}
reducedChk.addEventListener('change', onReducedChange);
reducedQuery.addEventListener?.('change', () => {
  reducedChk.checked = reducedQuery.matches;
  onReducedChange();
});

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen) kick();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLoop();
  else kick();
});
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (state.backend === 'plain') return;
    measureCardSize();
    canvas.requestPaint?.();
  }).observe(canvas);
}

measureCardSize();
syncMotionNote();
updateReadouts();
if (state.backend !== 'plain') canvas.requestPaint?.();

// ---- Live checks: own fixtures on the test stage, retired after each check ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const dprNow = () => Math.min(window.devicePixelRatio || 1, 3);

async function lensFixture(w, h, inner, cardStyle = 'background:#ffffff;') {
  if (!glSupported) throw new Error('WebGL 2 texElementSubImage2D() is not available');
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  const dpr = dprNow();
  cv.width = Math.max(1, Math.round(w * dpr));
  cv.height = Math.max(1, Math.round(h * dpr));
  cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
  cv.innerHTML = `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;box-sizing:border-box;${cardStyle}">${inner}</div>`;
  testStage().append(cv);
  const glStage = new ElementGL(cv, { fragment: LENS_FRAG, attributes: { preserveDrawingBuffer: true } });
  const card = cv.querySelector('.fx-card');
  const draw = (p) => {
    const gl = glStage.gl;
    if (!glStage.begin([0, 0, 0, 1])) throw new Error('ElementGL.begin() returned false');
    glStage.quad(card, ElementGL.rect(cv, 0, 0, w, h), (g, uniform) => setLensUniforms(g, uniform, p));
    return gl.getError();
  };
  // One row of device pixels at CSS y, as luminance and RGB.
  const row = (y) => {
    const gl = glStage.gl;
    const out = new Uint8Array(cv.width * 4);
    const ry = Math.max(0, Math.min(cv.height - 1, cv.height - 1 - Math.floor(y * (cv.height / h))));
    gl.readPixels(0, ry, cv.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  };
  const px = (x, y) => {
    const r = row(y);
    const i = Math.max(0, Math.min(cv.width - 1, Math.floor(x * (cv.width / w)))) * 4;
    return [r[i], r[i + 1], r[i + 2]];
  };
  const done = async () => {
    glStage.dispose();
    cv.remove();
    window.__gfx?.retire?.(cv);
    await sleep(200);
  };
  return { cv, card, glStage, draw, row, px, done, w, h };
}

const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function hitAudit(cv, card) {
  const cvRect = cv.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const z = cssZoom(cv);
  const controls = [...card.querySelectorAll('.pg-foot button, .pg-foot input')];
  let bottom = null;
  let bottomY = -Infinity;
  for (const c of controls) {
    let y = 0;
    let x = 0;
    for (let n = c; n && n !== card; n = n.offsetParent) { y += n.offsetTop; x += n.offsetLeft; }
    const b = y + c.offsetHeight;
    if (b > bottomY) { bottomY = b; bottom = { el: c, x: x + c.offsetWidth / 2, y: y + c.offsetHeight / 2 }; }
  }
  if (!bottom) throw new Error('no footer control found');
  const drawnX = cvRect.left + bottom.x * z;
  const drawnY = cvRect.top + bottom.y * z;
  const br = bottom.el.getBoundingClientRect();
  const offY = br.top + br.height / 2 - drawnY;
  const offX = br.left + br.width / 2 - drawnX;
  const onScreen = drawnY >= 0 && drawnY < window.innerHeight && drawnX >= 0 && drawnX < window.innerWidth;
  const hits = onScreen ? document.elementsFromPoint(drawnX, drawnY) : [];
  return {
    hDiff: Math.abs(card.offsetHeight - cv.clientHeight),
    rectDiff: Math.abs(cardRect.height - cvRect.height),
    cardH: card.offsetHeight,
    cvH: cv.clientHeight,
    label: bottom.el.id || bottom.el.className || bottom.el.tagName.toLowerCase(),
    tag: bottom.el.tagName.toLowerCase(),
    offX,
    offY,
    onScreen,
    hit: hits.includes(bottom.el),
  };
}

runTests(testsBody, [
  {
    name: 'The grid card uploads into ElementGL and draws through the lens shader',
    expect: 'pass',
    why: 'Builds a 12-tile grid card in a fixture canvas, uploads it with texElementSubImage2D(), draws it with the lens on and checks gl.getError().',
    run: async () => {
      const w = 300, h = 260;
      const fx = await lensFixture(w, h, `<div class="pg-grid fx-grid" style="position:absolute;left:10px;top:10px;width:280px;height:240px;"></div>`, 'background:#0d0f14;');
      try {
        const grid = fx.card.querySelector('.fx-grid');
        buildTiles(grid, 12);
        applyColumns(grid, fx.card, 4);
        await nextPaint(fx.cv);
        const t = fx.glStage.upload(fx.card);
        const err = fx.draw(lensParams(4, 1, { x: 150, y: 120 }, [10, 10, 290, 250]));
        return need(t && t.w > 0 && err === 0, `texture ${t?.w}x${t?.h} for a ${w}x${h} CSS px card, gl.getError()=${err}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The drawing buffer is scaled by devicePixelRatio',
    expect: 'pass',
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight with the CSS size times devicePixelRatio, on a fixture and on the visible canvas.',
    run: async () => {
      const w = 220, h = 140;
      const fx = await lensFixture(w, h, '<b style="font:700 20px system-ui">DPR</b>');
      try {
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        fx.draw(lensParams(3, 0, { x: 0, y: 0 }, [0, 0, w, h]));
        const dpr = dprNow();
        const gl = fx.glStage.gl;
        const ew = Math.round(w * dpr), eh = Math.round(h * dpr);
        const live = state.backend === 'webgl2' && stage
          ? `visible ${stage.gl.drawingBufferWidth}x${stage.gl.drawingBufferHeight} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px`
          : `visible canvas on ${state.backend}`;
        const liveOk = state.backend !== 'webgl2' || (Math.abs(stage.gl.drawingBufferWidth - Math.round(canvas.clientWidth * dpr)) <= 1
          && Math.abs(stage.gl.drawingBufferHeight - Math.round(canvas.clientHeight * dpr)) <= 1);
        return need(
          gl.drawingBufferWidth === ew && gl.drawingBufferHeight === eh && liveOk,
          `DPR ${dpr}: fixture ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} (expected ${ew}x${eh}); ${live}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The spherical lens magnifies what is under it',
    expect: 'pass',
    why: 'Draws a 10 px red square on white, then measures how far the red reaches along one row with the lens off and with the lens on at magnification 2.5, using readPixels().',
    run: async () => {
      const w = 240, h = 200;
      const fx = await lensFixture(w, h, '<div style="position:absolute;left:115px;top:95px;width:10px;height:10px;background:#ff0000"></div>');
      try {
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        const base = { lens: [120, 100], radius: 60, mag: 2.5, blur: 0, grid: [0, 0, w, h] };
        const reach = () => {
          const r = fx.row(100);
          const sx = fx.cv.width / w;
          let n = 0;
          for (let x = Math.floor(120 * sx); x < fx.cv.width; x++) {
            const i = x * 4;
            if (r[i] > 180 && r[i + 1] < 90 && r[i + 2] < 90) n++;
            else break;
          }
          return n / sx;
        };
        fx.draw({ ...base, on: 0 });
        const off = reach();
        fx.draw({ ...base, on: 1 });
        const on = reach();
        const err = fx.glStage.gl.getError();
        return need(
          off > 3 && off < 7 && on > off * 1.8 && err === 0,
          `red reaches ${off.toFixed(1)} px from the centre with the lens off and ${on.toFixed(1)} px with it on (x${(on / off).toFixed(2)}), gl.getError()=${err}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Neighbour blur outside the lens grows with density',
    expect: 'pass',
    why: 'Draws 12 px black and white stripes, puts the lens at the far left, and counts the device pixels in a row that sit between the darkest and lightest values (soft edge pixels) with the lens off, at density 3 and at density 7.',
    run: async () => {
      const w = 240, h = 160;
      const fx = await lensFixture(w, h, '', 'background:repeating-linear-gradient(90deg,#000 0 12px,#fff 12px 24px);');
      try {
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        const soft = () => {
          const r = fx.row(80);
          const sx = fx.cv.width / w;
          const a = Math.floor(150 * sx), b = Math.floor(230 * sx);
          const lums = [];
          for (let x = a; x < b; x++) lums.push(lumOf(r[x * 4], r[x * 4 + 1], r[x * 4 + 2]));
          const lo = Math.min(...lums), hi = Math.max(...lums), span = Math.max(1, hi - lo);
          return lums.filter((l) => l > lo + span * 0.15 && l < hi - span * 0.15).length;
        };
        const lens = { x: 24, y: 80 };
        const grid = [0, 0, w, h];
        fx.draw(lensParams(3, 0, lens, grid));
        const off = soft();
        fx.draw(lensParams(3, 1, lens, grid));
        const d3 = soft();
        fx.draw(lensParams(7, 1, lens, grid));
        const d7 = soft();
        return need(off < d3 && d3 < d7, `soft edge pixels in 80 CSS px: lens off ${off}, density 3 (blur ${lensParams(3, 1, lens, grid).blur.toFixed(1)} px) ${d3}, density 7 (blur ${lensParams(7, 1, lens, grid).blur.toFixed(1)} px) ${d7}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Density changes the column count, lens strength and the uploaded picture',
    expect: 'pass',
    why: 'Sets 3 and then 6 columns on a fixture grid, measures the tile width, the data-dense attribute that hides captions, and checks a sampled pixel of the uploaded texture changed.',
    run: async () => {
      const w = 300, h = 220;
      const fx = await lensFixture(w, h, `<div class="pg-grid fx-grid" style="position:absolute;left:10px;top:10px;width:280px;height:200px;"></div>`, 'background:#0d0f14;');
      try {
        const grid = fx.card.querySelector('.fx-grid');
        buildTiles(grid, 18);
        applyColumns(grid, fx.card, 3);
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        const tw3 = grid.children[0].offsetWidth;
        const off = lensParams(3, 0, { x: 0, y: 0 }, [0, 0, w, h]);
        fx.draw(off);
        const px3 = fx.px(108, 60);
        applyColumns(grid, fx.card, 6);
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        const tw6 = grid.children[0].offsetWidth;
        fx.draw(off);
        const px6 = fx.px(108, 60);
        const changed = px3.some((v, i) => Math.abs(v - px6[i]) > 12);
        const p3 = lensParams(3, 1, { x: 0, y: 0 }, [0, 0, 1, 1]);
        const p7 = lensParams(7, 1, { x: 0, y: 0 }, [0, 0, 1, 1]);
        return need(
          tw3 / tw6 > 1.8 && fx.card.hasAttribute('data-dense') && changed,
          `tile width ${tw3} px at 3 columns, ${tw6} px at 6 (x${(tw3 / tw6).toFixed(2)}); data-dense=${fx.card.hasAttribute('data-dense')}; pixel (108,60) ${px3.join(',')} -> ${px6.join(',')}; lens r ${p3.radius}->${p7.radius} px, x${p3.mag.toFixed(1)}->x${p7.mag.toFixed(1)}, blur ${p3.blur.toFixed(1)}->${p7.blur.toFixed(1)} px.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'A tap inside the lens goes to the tile drawn there, not the one laid out there',
    expect: 'pass',
    why: 'Red tile A and blue tile B sit 4 px apart. With the lens centred near the right edge of A, a tap 18 px to the right lands on B in layout, but the pixel there shows A. The check reads that pixel, dispatches a click and records which tile got it.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) throw new Error('updateElementGeometry() is not available');
      const w = 240, h = 160;
      const fx = await lensFixture(
        w,
        h,
        '<div class="tile fx-a" style="position:absolute;left:20px;top:30px;width:100px;height:100px;aspect-ratio:auto;background:#e11d48;box-shadow:none"></div>' +
        '<div class="tile fx-b" style="position:absolute;left:124px;top:30px;width:100px;height:100px;aspect-ratio:auto;background:#2563eb;box-shadow:none"></div>'
      );
      try {
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        const p = { lens: [110, 80], radius: 70, mag: 2.5, blur: 0, on: 1, grid: [0, 0, w, h] };
        fx.draw(p);
        const unit = geometryUnit(fx.cv, fx.card, w);
        fx.cv.updateElementGeometry(fx.card, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
        fx.card.dataset.hitTick = '1';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const a = fx.card.querySelector('.fx-a');
        const b = fx.card.querySelector('.fx-b');
        const got = [];
        a.addEventListener('click', () => got.push('A'));
        b.addEventListener('click', () => got.push('B'));
        installTapRouting(fx.card, fx.cv, () => p);
        const tapX = 128, tapY = 80;
        const seen = fx.px(tapX, tapY);
        const r = fx.cv.getBoundingClientRect();
        const z = cssZoom(fx.cv);
        const cx = r.left + tapX * z, cy = r.top + tapY * z;
        const layoutHit = document.elementsFromPoint(cx, cy).includes(b);
        const src = lensSourcePx(tapX, tapY, p);
        b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: cx, clientY: cy }));
        const seesRed = seen[0] > 150 && seen[2] < 120;
        return need(
          layoutHit && seesRed && got.join('') === 'A',
          `layout box at x=${tapX} is B (${layoutHit}); pixel there is rgb(${seen.join(',')}); lens maps it to x=${src.x.toFixed(1)}, inside A; clicks received: ${got.join(',') || 'none'}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The visible card box matches the canvas and the bottom control hits where it is drawn',
    expect: 'pass',
    why: 'Reads the visible card without changing it: card offsetHeight against canvas clientHeight, the two bounding boxes, and document.elementsFromPoint() at the drawn centre of the lowest footer control. Falls back to a fixture card when the visible one is scrolled out of view.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('the card is plain HTML here, so there is no canvas to align');
      const live = await hitAudit(canvas, cardEl);
      let a = live;
      let where = 'visible card';
      if (!live.onScreen) {
        const w = 320, h = 300;
        const cv = document.createElement('canvas');
        cv.setAttribute('content', 'drawable');
        cv.setAttribute('layoutsubtree', '');
        cv.width = Math.round(w * dprNow());
        cv.height = Math.round(h * dprNow());
        cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
        cv.innerHTML = `<section class="pg-card" drawable style="--card-w:${w}px;--card-h:${h}px"><div class="pg-head"><span>Fixture</span></div><div class="pg-grid fx-grid"></div><div class="pg-foot"><label class="pg-range"><span>Density</span><input type="range" min="3" max="7" value="4"></label><div class="pg-actions"><button type="button" class="pg-btn" aria-pressed="true">Lens on</button></div></div></section>`;
        testStage().append(cv);
        const fxCard = cv.querySelector('.pg-card');
        buildTiles(fxCard.querySelector('.fx-grid'), 8);
        const g = new ElementGL(cv, { fragment: LENS_FRAG });
        try {
          await nextPaint(cv);
          g.upload(fxCard);
          g.begin([0, 0, 0, 1]);
          g.quad(fxCard, ElementGL.rect(cv, 0, 0, w, h), (gl, uniform) => setLensUniforms(gl, uniform, lensParams(4, 1, { x: 160, y: 120 }, [12, 40, 308, 200])));
          const unit = geometryUnit(cv, fxCard, w);
          cv.updateElementGeometry(fxCard, { canvasTransform: new DOMMatrix().scale(unit, unit, 1) });
          fxCard.dataset.hitTick = '1';
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          a = await hitAudit(cv, fxCard);
          where = `fixture (visible card off screen; its box: card ${live.cardH} px, canvas ${live.cvH} px)`;
        } finally {
          g.dispose();
          cv.remove();
          window.__gfx?.retire?.(cv);
        }
      }
      return need(
        a.hDiff <= 1 && a.rectDiff <= 2 && a.hit && Math.abs(a.offY) < 0.5 && Math.abs(a.offX) < 0.5,
        `${where}: card ${a.cardH} px vs canvas ${a.cvH} px (diff ${a.hDiff}), bounding boxes differ by ${a.rectDiff.toFixed(2)} px; lowest control <${a.tag}> ${a.label} hit at its drawn centre: ${a.hit}, offset ${a.offX.toFixed(2)}, ${a.offY.toFixed(2)} px.`
      );
    },
  },
  {
    name: 'Under reduced motion two frames at different times are the same picture',
    expect: 'pass',
    why: 'Runs the lens step the page uses with reduced motion at 16 ms and at 500 ms, checks it snaps to the target and asks for no further frame, draws both on a fixture grid and compares five pixels.',
    run: async () => {
      const w = 300, h = 220;
      const fx = await lensFixture(w, h, `<div class="pg-grid fx-grid" style="position:absolute;left:10px;top:10px;width:280px;height:200px;"></div>`, 'background:#0d0f14;');
      try {
        const grid = fx.card.querySelector('.fx-grid');
        buildTiles(grid, 18);
        applyColumns(grid, fx.card, 4);
        await nextPaint(fx.cv);
        fx.glStage.upload(fx.card);
        const mk = () => ({ lens: { x: 40, y: 40 }, target: { x: 170, y: 110 }, lensOn: true, on: 0.2 });
        const s1 = mk(), s2 = mk();
        const more1 = stepLens(s1, 0.016, true);
        const more2 = stepLens(s2, 0.5, true);
        const pts = [[170, 110], [150, 100], [210, 140], [60, 40], [260, 190]];
        fx.draw(lensParams(4, s1.on, s1.lens, [10, 10, 290, 210]));
        const a = pts.map(([x, y]) => fx.px(x, y).join(','));
        fx.draw(lensParams(4, s2.on, s2.lens, [10, 10, 290, 210]));
        const b = pts.map(([x, y]) => fx.px(x, y).join(','));
        const same = a.every((v, i) => v === b[i]);
        return need(
          !more1 && !more2 && s1.lens.x === 170 && s2.lens.y === 110 && same,
          `lens snapped to (${s1.lens.x}, ${s1.lens.y}), no further frame requested (${!more1 && !more2}); 5 pixels identical: ${same} (centre rgb(${a[0]})). Visible page reduced motion now: ${isReduced()}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'pinch-grid lens',
      ink: async () => {
        if (state.backend === 'plain') return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas ${canvas.width}x${canvas.height} is ${mp.toFixed(2)} MP, over the 4 MP limit`);
        if (state.backend === 'webgl2') {
          if (!stage || stage.lost) return 0;
          return state.hasPainted && state.uploads > 0 && state.frames > 0 ? 1 : 0;
        }
        const copy = document.createElement('canvas');
        copy.width = Math.min(240, canvas.width || 1);
        copy.height = Math.min(240, canvas.height || 1);
        const cc = copy.getContext('2d', { willReadFrequently: true });
        cc.drawImage(canvas, 0, 0, copy.width, copy.height);
        return inkFraction(cc);
      },
      rescue: () => enterPlainFallback('The canvas drew blank after the live checks, so the grid is shown as plain HTML.'),
    },
  ]),
]);
