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

const stageWrap = document.getElementById('sd-stage');
const viewportEl = document.getElementById('sd-viewport');
const canvas = document.getElementById('sd-canvas');
const cardEl = document.getElementById('sd-card');
const threadEl = document.getElementById('sd-thread');
const composeEl = document.getElementById('sd-compose');
const textEl = document.getElementById('sd-text');
const sendBtn = document.getElementById('sd-send');
const toggleBtn = document.getElementById('sd-toggle');
const countOut = document.getElementById('sd-count');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('sd-hud');
const noticeEl = document.getElementById('sd-notice');
const pillEl = document.getElementById('sd-pill');
const reducedChk = document.getElementById('chk-reduced');
const testsBody = document.getElementById('tests');

const MAX_RECTS = 16;
const MAX_BUBBLES = 6;
const MAX_MESSAGES = 4;
const REVEAL_MS = 1200;
const HIDE_MS = 700;

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
// Read .matches once, then follow the change event, backed by a slow poll.
// Reading .matches every frame stopped Blink sending the change event on
// /frost-arc/, so the frame loop only ever reads this cached value.
let prefersReduced = Boolean(reducedQuery.matches);
if (prefersReduced) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || prefersReduced;

const CLEAR = [0.031, 0.043, 0.067, 1];

// #region dust-shader
const DUST_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uClock;
uniform vec4 uClip;
uniform vec4 uBubble[${MAX_BUBBLES}];
uniform float uBubbleKind[${MAX_BUBBLES}];
uniform int uBubbleN;
// One rectangle per line box of a hidden range, from Range.getClientRects().
uniform vec4 uHide[${MAX_RECTS}];
// x: reveal progress 0..1, yz: tap point, w: reach (tap to the far corner of the range).
uniform vec4 uHideFx[${MAX_RECTS}];
uniform int uHideN;

out vec4 outColor;

const float CELL = 2.4;

float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float sdBox(vec2 p, vec2 c, vec2 hs, float r) {
  vec2 q = abs(p - c) - hs + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
bool inRect(vec2 p, vec4 r, float pad) {
  return p.x >= r.x - pad && p.y >= r.y - pad && p.x <= r.x + r.z + pad && p.y <= r.y + r.w + pad;
}
// Three shells of dust leave the tap at different speeds.
float layerSpeed(int l) { return l == 0 ? 0.55 : (l == 1 ? 1.0 : 1.6); }

void main() {
  vec4 tex = texture(uTex, vUv);
  vec2 sz = max(uSize, vec2(1.0));
  vec2 p = vUv * sz;

  vec3 col = mix(vec3(0.035, 0.050, 0.080), vec3(0.060, 0.075, 0.115), vUv.y);

  // Message bubbles: the DOM bubbles are transparent, so uTex.a is glyph alpha.
  for (int b = 0; b < ${MAX_BUBBLES}; b++) {
    if (b >= uBubbleN) break;
    vec4 r = uBubble[b];
    vec2 hs = r.zw * 0.5;
    float d = sdBox(p, r.xy + hs, hs, 14.0);
    vec3 fill = uBubbleKind[b] > 0.5 ? vec3(0.130, 0.235, 0.380) : vec3(0.110, 0.140, 0.190);
    col = mix(col, col * 0.6, (1.0 - smoothstep(0.0, 8.0, d - 2.0)) * 0.5);
    col = mix(col, fill, 1.0 - smoothstep(-0.6, 0.6, d));
  }

  float hide = 0.0;
  float dust = 0.0;
  vec3 dustTint = vec3(0.0);
  bool inClip = inRect(p, uClip, 0.0);

  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uHideN) break;
    vec4 r = uHide[i];
    vec4 fx = uHideFx[i];
    float prog = clamp(fx.x, 0.0, 1.0);
    vec2 c = fx.yz;
    float reach = max(fx.w, 1.0);

    // The glyphs are masked out of the texture until the reveal wave passes.
    if (inClip && inRect(p, r, 1.0)) {
      float wave = prog * (reach + 18.0);
      float revealed = prog >= 0.999 ? 1.0 : 1.0 - smoothstep(wave - 14.0, wave, length(p - c));
      hide = max(hide, 1.0 - revealed);
    }
    if (prog >= 0.999) continue;

    float maxDisp = prog * 1.6 * (0.9 * reach + 10.0 + 0.25 * reach) + 3.5;
    if (!inRect(p, r, maxDisp)) continue;
    float fade = 1.0 - smoothstep(0.4, 1.0, prog);

    vec2 v = p - c;
    float len = length(v);
    vec2 dir = v / max(len, 1e-4);
    for (int l = 0; l < 3; l++) {
      float e = prog * layerSpeed(l);
      float a = e * 0.9;
      float push = e * (10.0 + 0.25 * reach);
      if (len < push) continue;
      // Radial scatter is invertible: walk back from this pixel to the home
      // position a particle here would have come from.
      vec2 h = c + dir * (len - push) / (1.0 + a);
      vec2 base = floor(h / CELL);
      for (int k = -1; k <= 1; k++) {
        for (int j = -1; j <= 1; j++) {
          vec2 cell = base + vec2(float(j), float(k));
          vec2 seed = cell + vec2(float(l) * 37.0, float(l) * 11.0);
          float occ = hash21(seed);
          if (occ > 0.86) continue;
          vec2 home = (cell + hash22(seed)) * CELL;
          // Particles are born only inside the measured range and the thread.
          if (!inRect(home, r, 0.0) || !inRect(home, uClip, 0.0)) continue;
          // Glyph alpha at the home, widened by four taps 1.6 px away so the
          // cloud covers the strokes instead of tracing them.
          vec2 tap = vec2(1.6) / sz;
          vec2 uvh = home / sz;
          vec4 g = texture(uTex, uvh);
          float ga = g.a;
          if (ga < 0.3) {
            ga = max(max(texture(uTex, uvh + vec2(tap.x, 0.0)).a, texture(uTex, uvh - vec2(tap.x, 0.0)).a),
                     max(texture(uTex, uvh + vec2(0.0, tap.y)).a, texture(uTex, uvh - vec2(0.0, tap.y)).a));
          }
          if (ga < 0.3) continue;
          vec2 hv = home - c;
          float hl = length(hv);
          vec2 pos = c + (hv / max(hl, 1e-3)) * (hl * (1.0 + a) + push);
          float ph = hash21(seed + 7.7) * 6.2831853;
          // Drift plus radius stays under one cell, so the 3 by 3 search sees every dot.
          pos += 1.15 * vec2(sin(uClock * (1.3 + occ * 2.0) + ph), cos(uClock * (1.1 + occ * 1.7) + ph * 1.3));
          float rad = 0.55 + 0.35 * hash21(seed + 2.3) + 0.45 * prog;
          float disc = 1.0 - smoothstep(rad - 0.35, rad + 0.45, length(p - pos));
          float tw = 0.55 + 0.45 * sin(uClock * (3.0 + 4.0 * occ) + ph * 2.0);
          float amt = disc * tw * fade * (0.6 + 0.4 * ga);
          if (amt > dust) { dust = amt; dustTint = g.a > 0.05 ? g.rgb : vec3(0.86); }
        }
      }
    }
  }

  // Straight alpha from texElementSubImage2D(): mix, do not add.
  col = mix(col, tex.rgb, tex.a * (1.0 - hide));
  vec3 dustCol = mix(vec3(0.86, 0.88, 0.93), dustTint, 0.15);
  col = mix(col, dustCol, clamp(dust, 0.0, 1.0));
  outColor = vec4(min(col, vec3(1.0)), 1.0);
}`;
// #endregion dust-shader

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  cardW: 0,
  cardH: 0,
  hideRects: new Float32Array(MAX_RECTS * 4),
  hideFx: new Float32Array(MAX_RECTS * 4),
  hideN: 0,
  bubbles: new Float32Array(MAX_BUBBLES * 4),
  bubbleKind: new Float32Array(MAX_BUBBLES),
  bubbleN: 0,
  clip: new Float32Array(4),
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

// Reveal state per hidden span: a clock-timed tween so it settles on time.
const spans = new Map();
function spanState(span) {
  let s = spans.get(span);
  if (!s) {
    s = { from: 0, to: 0, t0: 0, dur: REVEAL_MS, tapX: 0, tapY: 0, reach: 1 };
    spans.set(span, s);
  }
  return s;
}
const ease = (t) => 1 - (1 - t) ** 2;
function progressOf(s, now = performance.now()) {
  if (isReduced() || s.dur <= 0) return s.to;
  const t = Math.min(1, Math.max(0, (now - s.t0) / s.dur));
  return s.from + (s.to - s.from) * ease(t);
}
function tweening(now = performance.now()) {
  for (const s of spans.values()) if (progressOf(s, now) !== s.to) return true;
  return false;
}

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
  hudEl.textContent = 'Plain HTML chat active. Hidden ranges are blurred with CSS.';
}

// #region range-rects
// Untransformed card pixels: the same space as the shader's vUv * uSize.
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

const hiddenSpans = () => Array.from(threadEl.querySelectorAll('[data-hidden]'));

// Client rectangles are measured against the card's own client rectangle and
// divided by its scale, so the result is in card pixels whatever transform
// updateElementGeometry() has applied for hit testing.
function cardSpace() {
  const box = cardEl.getBoundingClientRect();
  const s = box.width / Math.max(1, cardEl.offsetWidth);
  return { box, s: s > 0 ? s : 1 };
}
function toCard(clientX, clientY, space = cardSpace()) {
  return { x: (clientX - space.box.left) / space.s, y: (clientY - space.box.top) / space.s };
}
function lineRects(span, space = cardSpace()) {
  const range = document.createRange();
  range.selectNodeContents(span);
  const out = [];
  for (const r of range.getClientRects()) {
    if (r.width < 1 || r.height < 1) continue;
    out.push({
      x: (r.left - space.box.left) / space.s,
      y: (r.top - space.box.top) / space.s,
      w: r.width / space.s,
      h: r.height / space.s,
    });
  }
  return out;
}
function reachFrom(rects, x, y) {
  let reach = 1;
  for (const r of rects) {
    for (const [cx, cy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
      reach = Math.max(reach, Math.hypot(cx - x, cy - y));
    }
  }
  return reach;
}

function collectRects(now = performance.now()) {
  const space = cardSpace();
  const clip = rectIn(threadEl);
  state.clip.set([clip.x, clip.y, clip.w, clip.h]);
  let n = 0;
  for (const span of hiddenSpans()) {
    const s = spanState(span);
    const prog = progressOf(s, now);
    for (const r of lineRects(span, space)) {
      if (n >= MAX_RECTS) break;
      state.hideRects.set([r.x, r.y, r.w, r.h], n * 4);
      state.hideFx.set([prog, s.tapX, s.tapY, s.reach], n * 4);
      n++;
    }
  }
  state.hideN = n;
  const msgs = Array.from(threadEl.children).slice(-MAX_BUBBLES);
  msgs.forEach((m, i) => {
    const r = rectIn(m);
    state.bubbles.set([r.x, r.y, r.w, r.h], i * 4);
    state.bubbleKind[i] = m.classList.contains('out') ? 1 : 0;
  });
  state.bubbleN = msgs.length;
}
// #endregion range-rects

// #region hit-sync
let lastGeoKey = '';

function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 356;
  const h = canvas.clientHeight || viewportEl.clientHeight || 452;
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

let lastCount = '';
let lastToggle = '';
function updateReadouts() {
  const list = hiddenSpans();
  const hidden = list.filter((sp) => spanState(sp).to < 0.5).length;
  const count = `${hidden} hidden`;
  if (count !== lastCount) {
    lastCount = count;
    countOut.textContent = count;
    pillEl.textContent = `${hidden} of ${list.length} ranges hidden`;
  }
  const label = hidden > 0 ? 'Reveal all' : 'Hide all';
  if (label !== lastToggle) {
    lastToggle = label;
    toggleBtn.textContent = label;
  }
}

function setDustUniforms(gl, uniform, u) {
  gl.uniform1f(uniform('uClock'), u.clock);
  gl.uniform4fv(uniform('uClip'), u.clip);
  gl.uniform4fv(uniform('uBubble'), u.bubbles);
  gl.uniform1fv(uniform('uBubbleKind'), u.bubbleKind);
  gl.uniform1i(uniform('uBubbleN'), u.bubbleN);
  gl.uniform4fv(uniform('uHide'), u.hideRects);
  gl.uniform4fv(uniform('uHideFx'), u.hideFx);
  gl.uniform1i(uniform('uHideN'), u.hideN);
}

function drawWebGL() {
  if (!stage || stage.lost || !canvas.contains(cardEl) || !stage.has(cardEl)) return;
  if (!stage.begin(CLEAR)) return;
  collectRects();
  const clock = isReduced() ? 0 : state.clock;
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    setDustUniforms(gl, uniform, { ...state, clock });
  });
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

// 2D route: bubbles behind the card, then a dotted cover over each hidden line box.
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
  ctx2d.fillStyle = '#0a0e17';
  ctx2d.fillRect(0, 0, w, h);
  for (let i = 0; i < state.bubbleN; i++) {
    const [x, y, rw, rh] = state.bubbles.subarray(i * 4, i * 4 + 4);
    ctx2d.fillStyle = state.bubbleKind[i] ? '#213c61' : '#1c2430';
    ctx2d.beginPath();
    ctx2d.roundRect(x, y, rw, rh, 14);
    ctx2d.fill();
  }
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  const seed = isReduced() ? 0 : Math.floor(state.clock * 8);
  for (let i = 0; i < state.hideN; i++) {
    const prog = state.hideFx[i * 4];
    if (prog >= 0.999) continue;
    const [x, y, rw, rh] = state.hideRects.subarray(i * 4, i * 4 + 4);
    ctx2d.fillStyle = '#1c2430';
    ctx2d.globalAlpha = 1 - prog;
    ctx2d.fillRect(x - 1, y, rw + 2, rh);
    ctx2d.fillStyle = '#d8dde8';
    for (let k = 0; k < rw * rh * 0.12; k++) {
      const n = Math.sin((k + seed * 131 + i * 17) * 12.9898) * 43758.5453;
      const m = Math.sin((k + seed * 71 + i * 29) * 78.233) * 12543.1;
      ctx2d.fillRect(x + (n - Math.floor(n)) * rw, y + (m - Math.floor(m)) * rh, 1, 1);
    }
    ctx2d.globalAlpha = 1;
  }
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function drawFrame() {
  if (state.backend === 'webgl2') drawWebGL();
  else if (state.backend === '2d') draw2D();
}

function needsLoop() {
  if (isReduced()) return false;
  if (tweening()) return true;
  return hiddenSpans().some((sp) => spanState(sp).to < 1);
}

function startLoop() {
  if (state.rafId || state.backend === 'plain' || isReduced() || !state.onScreen) return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || document.hidden || state.backend === 'plain') return;
    if (isReduced()) {
      drawFrame();
      return;
    }
    const dt = Math.min(0.05, (now - state.lastAt) / 1000);
    state.lastAt = now;
    state.clock += dt;
    drawFrame();
    if (needsLoop()) state.rafId = requestAnimationFrame(tick);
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
  updateReadouts();
  if (isReduced()) drawFrame();
  else startLoop();
}

// #region reveal
function setTarget(span, to, tap) {
  const s = spanState(span);
  const now = performance.now();
  const rects = lineRects(span);
  if (tap) {
    s.tapX = tap.x;
    s.tapY = tap.y;
  } else if (rects.length && to > 0) {
    const r = rects[0];
    s.tapX = r.x + r.w / 2;
    s.tapY = r.y + r.h / 2;
  }
  s.reach = reachFrom(rects, s.tapX, s.tapY);
  s.from = progressOf(s, now);
  s.to = to;
  s.t0 = now;
  s.dur = to > s.from ? REVEAL_MS : HIDE_MS;
  span.classList.toggle('is-revealed', to > 0.5);
}

cardEl.addEventListener('click', (event) => {
  const span = event.target.closest?.('[data-hidden]');
  if (!span || !threadEl.contains(span)) return;
  // A drag that selected text is not a tap.
  const sel = document.getSelection();
  if (sel && !sel.isCollapsed && span.contains(sel.anchorNode)) return;
  if (spanState(span).to > 0.5) return;
  setTarget(span, 1, toCard(event.clientX, event.clientY));
  refresh();
});

toggleBtn.addEventListener('click', () => {
  const list = hiddenSpans();
  const anyHidden = list.some((sp) => spanState(sp).to < 0.5);
  for (const sp of list) setTarget(sp, anyHidden ? 1 : 0, null);
  refresh();
});
// #endregion reveal

// #region composer
// Words between || and || in the composer become a hidden range in a new message.
function buildMessage(text) {
  const p = document.createElement('p');
  p.className = 'msg out';
  const parts = text.split('||');
  parts.forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1 && i < parts.length - 1) {
      const span = document.createElement('span');
      span.dataset.hidden = '';
      span.textContent = part;
      p.append(span);
    } else {
      p.append(document.createTextNode(i % 2 === 1 ? `||${part}` : part));
    }
  });
  return p;
}

composeEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = textEl.value.trim();
  if (!text) return;
  threadEl.append(buildMessage(text));
  while (threadEl.children.length > MAX_MESSAGES) {
    const old = threadEl.firstElementChild;
    for (const sp of old.querySelectorAll('[data-hidden]')) spans.delete(sp);
    old.remove();
  }
  textEl.value = '';
  refresh();
});
// #endregion composer

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: DUST_FRAG,
      onLost: () => {
        stopLoop();
        enterPlainFallback('The WebGL 2 context was lost, so this is the plain HTML chat.');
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
    hudEl.textContent = 'ElementGL dust shader ready. Tap a dusty range, or send a message with ||hidden|| words.';
  } catch (err) {
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 failed (${err.message}); using ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('No 2D canvas context either, so this is the plain HTML chat.');
  else hudEl.textContent = '2D drawElementImage() route: hidden ranges get a dotted cover, with no glyph sampling.';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is not available in this browser, so this is the plain HTML chat.');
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

function onMotionChange() {
  if (isReduced()) {
    stopLoop();
    drawFrame();
  } else {
    startLoop();
  }
}
reducedChk.addEventListener('change', onMotionChange);

// /shared/learn.js shows the reduced-motion notice once `npm run build` has put
// this page in /shared/pages.js. Until then the page shows its own, and steps
// aside when learn.js has put one up.
let ownMotionWarn = null;
function syncMotionWarn() {
  const shared = Array.from(document.querySelectorAll('.motion-warn')).find((el) => el !== ownMotionWarn);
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
function onMediaChange(matches) {
  if (matches === prefersReduced) return;
  prefersReduced = matches;
  reducedChk.checked = matches;
  onMotionChange();
  syncMotionWarn();
}
reducedQuery.addEventListener?.('change', (event) => onMediaChange(event.matches));
// The change event has reached pages late in headless Canary, so a cheap poll backs it up.
setInterval(() => onMediaChange(Boolean(reducedQuery.matches)), 150);
setTimeout(syncMotionWarn, 0);
setTimeout(syncMotionWarn, 2000);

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
    fragment: DUST_FRAG,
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

// Measures a fixture word with Range.getClientRects() in fixture card pixels.
function fixtureWord(fx) {
  const word = fx.card.querySelector('.fx-word');
  const box = fx.card.getBoundingClientRect();
  const s = box.width / Math.max(1, fx.card.offsetWidth) || 1;
  const range = document.createRange();
  range.selectNodeContents(word);
  const r = range.getClientRects()[0];
  return { x: (r.left - box.left) / s, y: (r.top - box.top) / s, w: r.width / s, h: r.height / s };
}

function drawFixture(fx, opts = {}) {
  const u = {
    clip: new Float32Array([0, 0, fx.w, fx.h]),
    bubbles: new Float32Array(MAX_BUBBLES * 4),
    bubbleKind: new Float32Array(MAX_BUBBLES),
    bubbleN: 0,
    hideRects: new Float32Array(MAX_RECTS * 4),
    hideFx: new Float32Array(MAX_RECTS * 4),
    hideN: 0,
    clock: 0,
    ...opts,
  };
  fx.glStage.begin(CLEAR);
  fx.glStage.quad(fx.card, ElementGL.rect(fx.cv, 0, 0, fx.w, fx.h), (gl, uniform) => setDustUniforms(gl, uniform, u));
  return fx.glStage.gl;
}

function readPx(fx) {
  const gl = fx.glStage.gl;
  const bw = gl.drawingBufferWidth;
  const bh = gl.drawingBufferHeight;
  const buf = new Uint8Array(bw * bh * 4);
  gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const sx = bw / fx.w;
  const sy = bh / fx.h;
  // Visit every device pixel with its position in card pixels (y down).
  const each = (fn) => {
    for (let py = 0; py < bh; py++) {
      for (let px = 0; px < bw; px++) {
        const i = (py * bw + px) * 4;
        fn(px / sx, (bh - 1 - py) / sy, buf[i], buf[i + 1], buf[i + 2]);
      }
    }
  };
  return { each, buf, bw, bh, sx, sy };
}

const isDust = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b > 70 && Math.abs(r - g) < 40 && Math.abs(g - b) < 50;
const isRedGlyph = (r, g) => r > 170 && g < 80 && r - g > 110;
const inBox = (x, y, b, pad = 0) => x >= b.x - pad && y >= b.y - pad && x <= b.x + b.w + pad && y <= b.y + b.h + pad;

const WORD_MARKUP = '<span class="fx-word" style="position:absolute;left:20px;top:22px;font:800 30px/1 system-ui,sans-serif;color:#ff2a2a">HIDE</span>';

runTests(testsBody, [
  {
    name: 'ElementGL uploads a transparent chat card and draws the dust shader with gl.getError() === 0',
    expect: 'pass',
    why: 'One fixture context uploads a drawable card holding a hidden span, a textarea and a button with texElementSubImage2D(), draws the dust shader and reads gl.getError().',
    run: async () => {
      const fx = await createFixture(260, 150,
        '<p style="position:absolute;left:12px;top:8px;margin:0;color:#fff;font:15px system-ui">Ends with <span data-hidden>the boat</span>.</p>' +
        '<textarea style="position:absolute;left:12px;top:44px;width:220px;height:40px">||x||</textarea>' +
        '<button type="button" style="position:absolute;left:12px;top:100px">Reveal all</button>');
      try {
        const gl = drawFixture(fx, {
          hideRects: new Float32Array([80, 8, 60, 20, ...new Array(MAX_RECTS * 4 - 4).fill(0)]),
          hideFx: new Float32Array([0, 90, 18, 60, ...new Array(MAX_RECTS * 4 - 4).fill(0)]),
          hideN: 1,
        });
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
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight of the page canvas with its CSS box times devicePixelRatio (capped at 3), and reports the card texture size.',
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
    name: 'Dust comes only from glyph alpha inside the measured range, with none over its blank part',
    expect: 'pass',
    why: 'A fixture draws a red 30 px word. Its Range.getClientRects() box is widened to 200 px so the right part of the hidden rectangle holds no glyphs. Counts grey dust pixels over the word and over the blank part, and red glyph pixels, at reveal 0 and 1.',
    run: async () => {
      const fx = await createFixture(260, 80, WORD_MARKUP);
      try {
        const word = fixtureWord(fx);
        const rect = { x: word.x - 1, y: word.y - 1, w: 200, h: word.h + 2 };
        const blank = { x: word.x + word.w + 8, y: rect.y, w: rect.x + rect.w - (word.x + word.w + 8), h: rect.h };
        const hideRects = new Float32Array(MAX_RECTS * 4);
        hideRects.set([rect.x, rect.y, rect.w, rect.h]);
        const count = (prog) => {
          const hideFx = new Float32Array(MAX_RECTS * 4);
          hideFx.set([prog, word.x + 10, word.y + word.h / 2, 210]);
          drawFixture(fx, { hideRects, hideFx, hideN: 1 });
          const px = readPx(fx);
          const c = { onWord: 0, onBlank: 0, red: 0 };
          px.each((x, y, r, g, b) => {
            if (isRedGlyph(r, g)) c.red++;
            if (!isDust(r, g, b)) return;
            if (inBox(x, y, word, 2)) c.onWord++;
            if (inBox(x, y, blank)) c.onBlank++;
          });
          return c;
        };
        const hid = count(0);
        const shown = count(1);
        return need(hid.onWord > 60 && hid.onBlank === 0 && hid.red === 0 && shown.red > 200 && shown.onWord === 0,
          `word box ${word.w.toFixed(1)}x${word.h.toFixed(1)} px in a ${rect.w}x${rect.h.toFixed(1)} hidden rectangle. Hidden: ${hid.onWord} dust px on the word, ${hid.onBlank} on the blank ${blank.w.toFixed(1)} px, ${hid.red} red glyph px. Revealed: ${shown.red} red glyph px, ${shown.onWord} dust px.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'A tap scatters the dust radially away from the tap point',
    expect: 'pass',
    why: 'The same fixture with the tap at the left of the word, drawn at reveal 0 and 0.45. Counts dust pixels more than 4 px outside the hidden rectangle and their mean distance from the tap.',
    run: async () => {
      const fx = await createFixture(320, 160, WORD_MARKUP.replace('top:22px', 'top:62px').replace('left:20px', 'left:40px'));
      try {
        const word = fixtureWord(fx);
        const rect = { x: word.x - 1, y: word.y - 1, w: word.w + 2, h: word.h + 2 };
        const tap = { x: word.x + 8, y: word.y + word.h / 2 };
        const reach = reachFrom([rect], tap.x, tap.y);
        const hideRects = new Float32Array(MAX_RECTS * 4);
        hideRects.set([rect.x, rect.y, rect.w, rect.h]);
        const measure = (prog) => {
          const hideFx = new Float32Array(MAX_RECTS * 4);
          hideFx.set([prog, tap.x, tap.y, reach]);
          drawFixture(fx, { hideRects, hideFx, hideN: 1, clock: 0 });
          const m = { outside: 0, n: 0, dist: 0, left: 0 };
          readPx(fx).each((x, y, r, g, b) => {
            if (!isDust(r, g, b)) return;
            m.n++;
            m.dist += Math.hypot(x - tap.x, y - tap.y);
            if (!inBox(x, y, rect, 4)) m.outside++;
            if (x < rect.x - 4) m.left++;
          });
          m.dist = m.n ? m.dist / m.n : 0;
          return m;
        };
        const rest = measure(0);
        const burst = measure(0.45);
        return need(rest.outside === 0 && burst.outside > 40 && burst.left > 0 && burst.dist > rest.dist + 8,
          `reveal 0: ${rest.n} dust px, ${rest.outside} outside the range, mean ${rest.dist.toFixed(1)} px from the tap. Reveal 0.45: ${burst.n} dust px, ${burst.outside} outside (${burst.left} left of it, behind the tap), mean ${burst.dist.toFixed(1)} px from the tap.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Tapping a live hidden range reveals it from the tap, and sending ||words|| adds a new one',
    expect: 'pass',
    why: 'Dispatches a click at the centre of the first hidden range on the page and checks the tween target, the tap point in card pixels and the measured line rectangles; then sends a composer message with ||words|| and checks a new hidden span and rectangle appear. Puts everything back.',
    run: async () => {
      const list = hiddenSpans();
      const span = list[0];
      const s = spanState(span);
      const was = { ...s };
      const wasText = textEl.value;
      const wasMsgs = Array.from(threadEl.children);
      const rectsBefore = (() => { collectRects(); return state.hideN; })();
      try {
        if (s.to > 0.5) setTarget(span, 0, null);
        const space = cardSpace();
        const first = span.getClientRects()[0];
        // Whole pixels: a synthetic MouseEvent truncates clientX and clientY.
        const cx = Math.round(first.left + first.width / 2);
        const cy = Math.round(first.top + first.height / 2);
        span.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
        const want = toCard(cx, cy, space);
        const tapOk = Math.abs(s.tapX - want.x) < 1 && Math.abs(s.tapY - want.y) < 1;
        const targetOk = s.to === 1 && span.classList.contains('is-revealed');
        await sleep(isReduced() ? 50 : REVEAL_MS + 150);
        const settled = progressOf(s);
        const lines = lineRects(span).length;
        textEl.value = 'Check: ||dust test||';
        composeEl.requestSubmit(sendBtn);
        await frames(3);
        const added = threadEl.lastElementChild.querySelector('[data-hidden]');
        collectRects();
        const rectsAfter = state.hideN;
        const addedOk = Boolean(added) && added.textContent === 'dust test' && spanState(added).to === 0 && textEl.value === '';
        return need(tapOk && targetOk && settled === 1 && lines >= 1 && addedOk && rectsAfter >= 1,
          `tap at card ${s.tapX.toFixed(1)},${s.tapY.toFixed(1)} (expected ${want.x.toFixed(1)},${want.y.toFixed(1)}), target ${s.to}, progress after ${isReduced() ? 50 : REVEAL_MS + 150} ms ${settled}, ${lines} line rectangle(s) from Range.getClientRects(); composer added "${added?.textContent}" hidden, rectangles ${rectsBefore} -> ${rectsAfter}.`);
      } finally {
        Object.assign(s, was);
        span.classList.toggle('is-revealed', was.to > 0.5);
        for (const el of Array.from(threadEl.children)) if (!wasMsgs.includes(el)) el.remove();
        for (const el of wasMsgs) if (!el.isConnected) threadEl.append(el);
        textEl.value = wasText;
        refresh();
      }
    },
  },
  {
    name: 'elementsFromPoint() finds the bottom controls where they are drawn, with at most 1 px offset',
    expect: 'pass',
    why: 'Scrolls the canvas into view, compares the card box with the canvas box, hit-tests the centres of Reveal all (the bottom control), Send and the textarea at their drawn positions from offsetLeft and offsetTop, then scrolls back in the same task.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('plain fallback active');
      await frames(2);
      const savedX = scrollX;
      const savedY = scrollY;
      canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
      const cr = canvas.getBoundingClientRect();
      const kr = cardEl.getBoundingClientRect();
      const heightDiff = Math.abs(cardEl.offsetHeight - canvas.clientHeight);
      const rectDiff = Math.abs(kr.height - cr.height);
      const sx = cr.width / Math.max(1, state.cardW);
      const sy = cr.height / Math.max(1, state.cardH);
      const probe = (el) => {
        const r = rectIn(el);
        const top = cr.top + r.y * sy;
        const dy = el.getBoundingClientRect().top - top;
        const hit = document.elementsFromPoint(cr.left + (r.x + r.w / 2) * sx, top + (r.h / 2) * sy).some((n) => n === el || el.contains(n));
        return { dy, hit };
      };
      const pt = probe(toggleBtn);
      const ps = probe(sendBtn);
      const pa = probe(textEl);
      scrollTo(savedX, savedY);
      const restored = Math.abs(scrollY - savedY) < 1;
      return need(
        heightDiff <= 1 && rectDiff <= 2 && [pt, ps, pa].every((p) => p.hit && Math.abs(p.dy) <= 1) && restored,
        `card ${cardEl.offsetHeight}px vs canvas ${canvas.clientHeight}px (rect diff ${rectDiff.toFixed(2)}); Reveal all hit=${pt.hit} dy=${pt.dy.toFixed(2)}px, Send hit=${ps.hit} dy=${ps.dy.toFixed(2)}px, textarea hit=${pa.hit} dy=${pa.dy.toFixed(2)}px; scroll restored=${restored}.`
      );
    },
  },
  {
    name: 'Reduced motion draws the same frame twice, at rest and mid-scatter',
    expect: 'pass',
    why: 'With uClock fixed at 0 (what reduced motion uses), draws the word fixture at reveal 0 and 0.4 twice each and compares every byte of each pair.',
    run: async () => {
      const fx = await createFixture(240, 90, WORD_MARKUP);
      try {
        const word = fixtureWord(fx);
        const hideRects = new Float32Array(MAX_RECTS * 4);
        hideRects.set([word.x - 1, word.y - 1, word.w + 2, word.h + 2]);
        let diff = 0;
        let bytes = 0;
        let dustPx = 0;
        for (const prog of [0, 0.4]) {
          const hideFx = new Float32Array(MAX_RECTS * 4);
          hideFx.set([prog, word.x + 10, word.y + 15, 120]);
          drawFixture(fx, { hideRects, hideFx, hideN: 1, clock: 0 });
          const a = readPx(fx).buf.slice();
          drawFixture(fx, { hideRects, hideFx, hideN: 1, clock: 0 });
          const b = readPx(fx).buf;
          for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
          for (let i = 0; i < a.length; i += 4) if (isDust(a[i], a[i + 1], a[i + 2])) dustPx++;
          bytes += a.length;
        }
        return need(diff === 0 && dustPx > 60,
          `${diff} of ${bytes} bytes differ across two pairs of frames at uClock=0; ${dustPx} dust pixels.`);
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'hidden-text dust chat',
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
