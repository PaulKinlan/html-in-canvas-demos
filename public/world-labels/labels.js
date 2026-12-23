import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { checks } from '/world-labels/checks.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('wl-stage');
const viewport = $('wl-viewport');
const canvas = $('wl-canvas');
const video = $('wl-video');
const note = $('wl-note');
const fallback = $('wl-fallback');

const VW = 640, VH = 360, FPS = 30;
const TPL = 15, HALF = 7, S = 25, R = 12; // template size, search window (offsets -12..12)
const KEYS = ['door', 'bike', 'stall', 'cat', 'rider', 'lamp'];
const N = KEYS.length;

const state = {
  raf: 0, onScreen: false, lost: false, frames: 0, trackedFrames: 0, frame: -1,
  mode: 'tap', boxes: true, active: new Array(N).fill(false), truth: null,
  lastSync: 0, lastLag: null, w: 0, h: 0,
};
let renderer, scene, camera, surfaces, vidTex, posRT, midRT, tplRT, searchRT, cur = 0;
let tplMat, searchMat, reduceMat, quadScene, quadCam, quad;
const labels = []; // { key, el, mesh, outline, surface }
const init = Array.from({ length: N }, () => new THREE.Vector3()); // x, y, flag

// ------------------------------------------------------------------ GPU tracker

// #region tracker
const COMMON = /* glsl */`
precision highp float;
uniform sampler2D uVideo;
vec3 vid(vec2 px) { return texture2D(uVideo, vec2(px.x / ${VW}.0, 1.0 - px.y / ${VH}.0)).rgb; }
// A position in video pixels, kept to 1/32 px in four bytes (x in r,g and y in b,a).
vec2 decodePos(vec4 c) { vec4 b = floor(c * 255.0 + 0.5); return vec2(b.r * 256.0 + b.g, b.b * 256.0 + b.a) / 32.0 - 256.0; }
vec4 encodePos(vec2 p) {
  vec2 v = floor(clamp((p + 256.0) * 32.0, 0.0, 65535.0) + 0.5);
  vec2 hi = floor(v / 256.0), lo = v - hi * 256.0;
  return vec4(hi.x, lo.x, hi.y, lo.y) / 255.0;
}`;

/** Copies a patch round each new label's starting point into its cell of the atlas: 15 by 15 samples, 2 px apart. */
const TPL_FRAG = COMMON + /* glsl */`
uniform vec2 uAt; uniform float uCell;
void main() {
  vec2 local = gl_FragCoord.xy - vec2(uCell * ${TPL}.0, 0.0) - 0.5;
  gl_FragColor = vec4(vid(uAt + (local - ${HALF}.0) * 2.0), 1.0); // samples 2 px apart: a 29 px patch
}`;

// Positions live in an N by 2 texture: row 0 is where each thing is, row 1 how far it moved last frame.
// The search runs twice: a coarse pass every 2 px up to 24 px from where the thing should be by now,
// then a fine pass every pixel round the coarse answer.
const CENTRE = /* glsl */`
uniform sampler2D uCentre; uniform float uRows; uniform float uAddVel; uniform float uStep;
vec2 centreOf(float i) {
  vec2 p = decodePos(texture2D(uCentre, vec2((i + 0.5) / ${N}.0, 0.5 / uRows)));
  if (uAddVel > 0.5) p += decodePos(texture2D(uCentre, vec2((i + 0.5) / ${N}.0, 1.5 / uRows)));
  return p;
}`;

/** For every label and every offset in the window, how different the video is from its patch. */
const SEARCH_FRAG = COMMON + CENTRE + /* glsl */`
uniform sampler2D uTpl;
void main() {
  float ix = floor(gl_FragCoord.x), iy = floor(gl_FragCoord.y);
  float i = floor(ix / ${S}.0);
  vec2 o = (vec2(ix - i * ${S}.0, iy) - ${R}.0) * uStep;
  vec2 p = centreOf(i) + o;
  float ssd = 0.0, wsum = 0.0;
  for (int y = 0; y < ${TPL}; y++) for (int x = 0; x < ${TPL}; x++) {
    vec2 d = vec2(float(x), float(y));
    vec3 a = vid(p + (d - ${HALF}.0) * 2.0);
    vec3 b = texture2D(uTpl, vec2(i * ${TPL}.0 + d.x + 0.5, d.y + 0.5) / vec2(${TPL * N}.0, ${TPL}.0)).rgb;
    vec2 c = d - ${HALF}.0;
    float w = exp(-dot(c, c) / 24.0); // the middle counts most, so a thin thing beats the background behind it
    vec3 e = a - b; ssd += dot(e, e) * w; wsum += w;
  }
  ssd = ssd / (wsum * 3.0) + 0.000001 * dot(o, o); // a small pull towards the prediction
  float v = floor(clamp(ssd * 8.0, 0.0, 1.0) * 65535.0 + 0.5), hi = floor(v / 256.0);
  gl_FragColor = vec4(hi / 255.0, (v - hi * 256.0) / 255.0, 0.0, 1.0);
}`;

/** Picks the best offset per label and refines it to a fraction of a step. The fine pass also keeps the motion. */
const REDUCE_FRAG = COMMON + CENTRE + /* glsl */`
uniform sampler2D uSearch; uniform sampler2D uPrev; uniform vec3 uInit[${N}]; uniform float uFinal;
float cost(float i, float x, float y) {
  vec4 c = floor(texture2D(uSearch, vec2(i * ${S}.0 + x + 0.5, y + 0.5) / vec2(${S * N}.0, ${S}.0)) * 255.0 + 0.5);
  return c.r * 256.0 + c.g;
}
void main() {
  float i = floor(gl_FragCoord.x), row = floor(gl_FragCoord.y);
  vec3 start = uInit[0];
  for (int k = 0; k < ${N}; k++) if (float(k) == i) start = uInit[k];
  if (uFinal > 0.5 && start.z > 0.5) { gl_FragColor = encodePos(row < 0.5 ? start.xy : vec2(0.0)); return; }
  float best = 1e9; vec2 at = vec2(${R}.0);
  for (int y = 0; y < ${S}; y++) for (int x = 0; x < ${S}; x++) {
    float c = cost(i, float(x), float(y));
    if (c < best) { best = c; at = vec2(float(x), float(y)); }
  }
  vec2 sub = vec2(0.0);
  if (at.x > 0.0 && at.x < ${S - 1}.0) { float l = cost(i, at.x - 1.0, at.y), r = cost(i, at.x + 1.0, at.y); float den = l - 2.0 * best + r; if (den > 0.0) sub.x = 0.5 * (l - r) / den; }
  if (at.y > 0.0 && at.y < ${S - 1}.0) { float d = cost(i, at.x, at.y - 1.0), u = cost(i, at.x, at.y + 1.0); float den = d - 2.0 * best + u; if (den > 0.0) sub.y = 0.5 * (d - u) / den; }
  vec2 p = centreOf(i) + (at - ${R}.0 + clamp(sub, -0.5, 0.5)) * uStep;
  if (uFinal < 0.5) { gl_FragColor = encodePos(p); return; }
  vec2 prev = decodePos(texture2D(uPrev, vec2((i + 0.5) / ${N}.0, 0.25)));
  gl_FragColor = encodePos(row < 0.5 ? p : clamp((p - prev) * 0.7, -16.0, 16.0)); // damped, so one bad match can't run away
}`;

function target(w, h) {
  return new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
}
function pass(frag, uniforms) {
  return new THREE.ShaderMaterial({ uniforms, fragmentShader: frag, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false, depthWrite: false });
}
function buildTracker() {
  vidTex = new THREE.Texture(video);
  vidTex.minFilter = vidTex.magFilter = THREE.LinearFilter;
  vidTex.generateMipmaps = false;
  posRT = [target(N, 2), target(N, 2)];
  midRT = target(N, 1);
  tplRT = target(TPL * N, TPL);
  searchRT = target(S * N, S);
  tplMat = pass(TPL_FRAG, { uVideo: { value: vidTex }, uAt: { value: new THREE.Vector2() }, uCell: { value: 0 } });
  const centre = () => ({ uCentre: { value: null }, uRows: { value: 2 }, uAddVel: { value: 1 }, uStep: { value: 2 } });
  searchMat = pass(SEARCH_FRAG, { uVideo: { value: vidTex }, uTpl: { value: tplRT.texture }, ...centre() });
  reduceMat = pass(REDUCE_FRAG, { uVideo: { value: vidTex }, uSearch: { value: searchRT.texture }, uPrev: { value: null }, uInit: { value: init }, uFinal: { value: 0 }, ...centre() });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tplMat);
  quad.frustumCulled = false;
  quadScene = new THREE.Scene();
  quadScene.add(quad);
  quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}

/** Runs once per new video frame: new patches, the search, the reduction. No readback. */
function track(k) {
  const t = state.truth?.frames[k];
  const inFrame = (p) => p && p[0] > 14 && p[0] < VW - 14 && p[1] > 14 && p[1] < VH - 14;
  if (k < state.frame) state.active.fill(false); // the clip looped
  state.frame = k;
  // Upload exactly this frame: a VideoFrame of the element, kept until the next one replaces it.
  const old = vidTex.image;
  vidTex.image = new VideoFrame(video);
  if (old instanceof VideoFrame) old.close();
  vidTex.needsUpdate = true;
  renderer.autoClear = false; // a clear would wipe every other label's patch in the atlas
  renderer.setRenderTarget(tplRT);
  for (let i = 0; i < N; i++) {
    const p = t?.[KEYS[i]];
    if (state.active[i] && !inFrame(p)) state.active[i] = false; // gone out of view: start again when it comes back
    const start = !state.active[i] && p && p[0] > 40 && p[0] < VW - 40 && p[1] > 30 && p[1] < VH - 30; // the whole patch in view
    init[i].set(p?.[0] ?? 0, p?.[1] ?? 0, start ? 1 : 0);
    if (start) {
      state.active[i] = true;
      labels[i].start = { x: p[0], y: p[1] };
      quad.material = tplMat;
      tplMat.uniforms.uAt.value.set(p[0], p[1]);
      tplMat.uniforms.uCell.value = i;
      tplRT.viewport.set(i * TPL, 0, TPL, TPL); // a target's own viewport: setViewport() would change the screen's
      renderer.setRenderTarget(tplRT);
      renderer.render(quadScene, quadCam);
    }
  }
  tplRT.viewport.set(0, 0, TPL * N, TPL);
  const run = (centre, rows, addVel, step, out, final) => {
    for (const m of [searchMat, reduceMat]) {
      m.uniforms.uCentre.value = centre; m.uniforms.uRows.value = rows; m.uniforms.uAddVel.value = addVel; m.uniforms.uStep.value = step;
    }
    quad.material = searchMat;
    renderer.setRenderTarget(searchRT);
    renderer.render(quadScene, quadCam);
    quad.material = reduceMat;
    reduceMat.uniforms.uFinal.value = final;
    reduceMat.uniforms.uPrev.value = posRT[cur].texture;
    renderer.setRenderTarget(out);
    renderer.render(quadScene, quadCam);
  };
  // Coarse: every 2 px round where each thing should be by now (last place plus last move).
  run(posRT[cur].texture, 2, 1, 2, midRT, 0);
  // Fine: every pixel round the coarse answer, keeping the move for next time.
  run(midRT.texture, 1, 0, 1, posRT[1 - cur], 1);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  cur = 1 - cur;
  for (const l of labels) l.mat.uniforms.uPos.value = posRT[cur].texture;
  state.trackedFrames++;
  for (let i = 0; i < N; i++) if (init[i].z && state.mode !== 'off') placeHitBox(i, labels[i].start);
}
// #endregion tracker

// ------------------------------------------------------------------ labels

// #region labels
/** The video covers the canvas: scale and offset from video pixels to canvas CSS pixels. */
function cover() {
  const sx = Math.max(state.w / VW, state.h / VH);
  return { sx, ox: (state.w - VW * sx) / 2, oy: (state.h - VH * sx) / 2 };
}
/** Where a label's card goes for an anchor in video pixels: above it, kept inside the frame. */
function cardCentre(anchor, w, h) {
  const { sx, ox, oy } = cover(), ax = anchor.x * sx + ox, ay = anchor.y * sx + oy;
  return { x: Math.min(Math.max(ax, w / 2 + 4), state.w - w / 2 - 4), y: Math.min(Math.max(ay - 22 - h / 2, h / 2 + 4), state.h - h / 2 - 4), ax, ay };
}
// One quad per label covers the card, the leader and the dot; the shader works out which is which.
const LABEL_VERT = /* glsl */`
uniform sampler2D uPos; uniform float uIndex; uniform vec2 uView; uniform vec2 uSize; uniform float uActive; uniform float uDpr;
varying vec2 vPx; varying vec2 vA; varying vec2 vC; varying float vHide;
vec2 decodePos(vec4 c) { vec4 b = floor(c * 255.0 + 0.5); return vec2(b.r * 256.0 + b.g, b.b * 256.0 + b.a) / 32.0 - 256.0; }
void main() {
  float sx = max(uView.x / ${VW}.0, uView.y / ${VH}.0); // the video covers the canvas, cropped at the edges
  vec2 a = decodePos(texture2D(uPos, vec2((uIndex + 0.5) / ${N}.0, 0.25))) * sx + (uView - vec2(${VW}.0, ${VH}.0) * sx) * 0.5;
  vHide = (uActive < 0.5 || a.x < 0.0 || a.y < 0.0 || a.x > uView.x || a.y > uView.y) ? 1.0 : 0.0;
  vec2 c = vec2(clamp(a.x, uSize.x * 0.5 + 4.0, uView.x - uSize.x * 0.5 - 4.0), clamp(a.y - 22.0 - uSize.y * 0.5, uSize.y * 0.5 + 4.0, uView.y - uSize.y * 0.5 - 4.0));
  // Put the card's corner on a whole device pixel, so its texels land 1:1 on the screen. Between
  // pixels, every texel is spread over two and the text goes soft as the label moves.
  c = floor((c - uSize * 0.5) * uDpr + 0.5) / uDpr + uSize * 0.5;
  vec2 lo = min(c - uSize * 0.5, a - 6.0), hi = max(c + uSize * 0.5, a + 6.0);
  vPx = mix(lo, hi, vec2(position.x + 0.5, 0.5 - position.y));
  vA = a; vC = c;
  gl_Position = vec4(vPx.x / uView.x * 2.0 - 1.0, 1.0 - vPx.y / uView.y * 2.0, 0.0, 1.0);
}`;
const LABEL_FRAG = /* glsl */`
uniform sampler2D map; uniform vec2 uSize; uniform vec3 uColor;
varying vec2 vPx; varying vec2 vA; varying vec2 vC; varying float vHide;
void main() {
  if (vHide > 0.5) discard;
  vec2 uv = (vPx - (vC - uSize * 0.5)) / uSize;
  vec4 col;
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) col = texture2D(map, vec2(uv.x, 1.0 - uv.y));
  else {
    vec2 b = vec2(vC.x, vC.y + uSize.y * 0.5), ab = b - vA;
    float t = clamp(dot(vPx - vA, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    float line = 1.0 - smoothstep(0.6, 1.4, length(vPx - vA - ab * t));
    float d = length(vPx - vA);
    float dot_ = 1.0 - smoothstep(4.0, 5.0, d);
    vec3 c = mix(uColor, vec3(1.0), 1.0 - smoothstep(1.5, 2.5, d));
    col = vec4(dot_ > 0.0 ? c : uColor, max(line, dot_));
    if (col.a < 0.01) discard;
  }
  gl_FragColor = col;
  #include <colorspace_fragment>
}`;

function buildLabels() {
  // The press listener goes on before the surfaces' own, so hit boxes move before the press is placed.
  canvas.addEventListener('pointerdown', () => { if (state.mode === 'tap') syncHitBoxes(); }, true);
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  const view = new THREE.Vector2(1, 1);
  KEYS.forEach((key, i) => {
    const el = $(`label-${key}`);
    const size = new THREE.Vector2(el.offsetWidth, el.offsetHeight);
    const colour = new THREE.Color(el.dataset.colour || '#ffd166');
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, uPos: { value: null }, uIndex: { value: i }, uView: { value: view }, uSize: { value: size }, uActive: { value: 0 }, uColor: { value: colour }, uDpr: { value: 1 } },
      vertexShader: LABEL_VERT, fragmentShader: LABEL_FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    // The mesh is what the hit box follows: it is moved only from positions read back on the CPU.
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    mesh.visible = false;
    scene.add(mesh);
    const surface = surfaces.add(el, mesh, { hit: 'planar' });
    Object.defineProperty(mat.uniforms.map, 'value', { get: () => surface.texture, set() {} });
    // The hit box, drawn as an outline at the mesh's (CPU) position.
    const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => new THREE.Vector3(x, y, 0))), new THREE.LineDashedMaterial({ color: 0x7af0ff, dashSize: 0.04, gapSize: 0.03 }));
    outline.computeLineDistances();
    outline.userData.noOcclude = true;
    mesh.add(outline);
    labels.push({ key, el, mesh, mat, outline, surface, size, parts: [mat], view });
  });
}

/** Put a label's hit box where its card would be drawn for this anchor (video pixels). */
function placeHitBox(i, anchor) {
  const l = labels[i];
  const c = cardCentre(anchor, l.size.x, l.size.y);
  const visible = state.active[i] && c.ax >= 0 && c.ay >= 0 && c.ax <= state.w && c.ay <= state.h;
  l.mesh.position.set(c.x, -c.y, 0);
  l.mesh.scale.set(l.size.x, l.size.y, 1);
  l.mesh.visible = visible;
  l.el.inert = !visible;
  l.hitAnchor = { ...anchor };
}

/** Read the tracked positions back (a 6 by 1 texture) and move every hit box to them. */
export function readPositions() {
  const buf = new Uint8Array(N * 4);
  renderer.readRenderTargetPixels(posRT[cur], 0, 0, N, 1, buf);
  const out = [];
  for (let i = 0; i < N; i++) out.push({ x: (buf[i * 4] * 256 + buf[i * 4 + 1]) / 32 - 256, y: (buf[i * 4 + 2] * 256 + buf[i * 4 + 3]) / 32 - 256 });
  return out;
}
export function syncHitBoxes() {
  if (!renderer) return null;
  const t0 = performance.now();
  const now = readPositions();
  const readMs = performance.now() - t0;
  let sum = 0, n = 0, max = 0;
  for (let i = 0; i < N; i++) {
    const l = labels[i];
    if (state.active[i] && l.hitAnchor) {
      const { sx } = cover(), d = Math.hypot(now[i].x - l.hitAnchor.x, now[i].y - l.hitAnchor.y) * sx;
      sum += d; n++; max = Math.max(max, d);
    }
    placeHitBox(i, now[i]);
    l.el.toggleAttribute('data-moved'); // clears Chromium's remembered hit for the old place
  }
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  surfaces.update();
  const since = state.lastSync ? (performance.now() - state.lastSync) / 1000 : null;
  state.lastSync = performance.now();
  state.lastLag = { mean: n ? sum / n : 0, max, since, readMs };
  $('wl-lag').value = n ? `Hit boxes were ${(sum / n).toFixed(0)} px behind on average (worst ${max.toFixed(0)} px)${since ? `, ${since.toFixed(1)} s after the last read` : ''}. Reading them back took ${readMs.toFixed(1)} ms.` : '';
  return state.lastLag;
}
// #endregion labels

// ------------------------------------------------------------------ loop

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h || (w === state.w && h === state.h)) return;
  state.w = w; state.h = h;
  renderer.setSize(w, h, false);
  camera.right = w; camera.bottom = -h;
  camera.updateProjectionMatrix();
  const { sx } = cover();
  backdrop.scale.set(VW * sx, VH * sx, 1);
  backdrop.position.set(w / 2, -h / 2, -1);
  // The canvas's own backing scale, which is what the label textures are made at.
  const dpr = canvas.width / w;
  for (const l of labels) { l.view.set(w, h); l.mat.uniforms.uDpr.value = dpr; }
}
let backdrop;

function frame() {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  resize();
  for (let i = 0; i < N; i++) for (const m of labels[i].parts) m.uniforms.uActive.value = state.active[i] ? 1 : 0;
  for (const l of labels) l.outline.visible = state.boxes;
  surfaces.update();
  renderer.render(scene, camera);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) state.raf = requestAnimationFrame(frame); }

function onVideoFrame(now, meta) {
  if (!state.lost) track(Math.round(meta.mediaTime * FPS) % (8 * FPS));
  video.requestVideoFrameCallback(onVideoFrame);
}

$('wl-mode').addEventListener('change', (e) => { state.mode = e.target.value; });
$('wl-boxes').addEventListener('change', (e) => { state.boxes = e.target.checked; });
$('wl-play').addEventListener('click', (e) => { if (video.paused) { video.play(); e.target.textContent = 'Pause'; } else { video.pause(); e.target.textContent = 'Play'; } });
canvas.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-say]');
  if (b) $('wl-toast').textContent = b.dataset.say;
});

async function initPage() {
  if (!html3d.paint || !html3d.webgl) {
    fallback.hidden = false;
    for (const key of KEYS) fallback.append($(`label-${key}`));
    note.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the labels are plain HTML below.';
    return;
  }
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) { note.textContent = 'This browser has no requestVideoFrameCallback(), which the tracker runs on.'; return; }
  state.truth = await (await fetch('/world-labels/truth.json')).json();
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
  buildTracker();
  // The video stays in its own sRGB values: the tracker compares those (darks keep their contrast),
  // and the backdrop writes them straight to the canvas.
  backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { map: { value: vidTex } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0); }',
    depthTest: false, depthWrite: false,
  }));
  backdrop.userData.noOcclude = true;
  scene.add(backdrop);
  buildLabels();
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    for (const l of labels) fallback.append(l.el);
    note.textContent = 'The WebGL context was lost. The labels are shown as plain HTML below.';
  });
  video.requestVideoFrameCallback(onVideoFrame);
  new IntersectionObserver(([en]) => {
    state.onScreen = en.isIntersecting;
    if (state.onScreen) { start(); if ($('wl-play').textContent === 'Pause') video.play().catch(() => {}); }
    else video.pause();
  }, { rootMargin: '100px' }).observe(stageEl);
  note.textContent = '';
}

initPage();
window.__labels = {
  state, labels, KEYS, readPositions, syncHitBoxes, cardCentre,
  frames: (n = 2) => new Promise((res) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? res() : setTimeout(t, 16)); t(); }),
  get canvas() { return canvas; }, get video() { return video; },
};
runTests($('tests'), checks());
