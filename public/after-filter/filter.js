import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { checks } from '/after-filter/checks.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('af-stage');
const viewport = $('af-viewport');
const canvas = $('af-canvas');
const hudNote = $('af-note');
const fallback = $('af-fallback');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const state = { raf: 0, onScreen: false, lost: false, frames: 0, mode: 'before', strength: 1, filter: true, t: 0, frozen: false, last: 0 };
let renderer, scene, camera, surfaces, hud, sign, post, sceneTarget, shotTarget, filterMat, quad, quadScene, quadCam;

// ------------------------------------------------------------------ the square

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

// #region square
function buildSquare() {
  scene.background = canvasTexture(4, 256, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h);
    s.addColorStop(0, '#1d2a5c'); s.addColorStop(0.55, '#c96b5a'); s.addColorStop(0.8, '#f6b26b'); s.addColorStop(1, '#f6c48a');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
  });
  scene.add(new THREE.HemisphereLight(0xffd7b0, 0x2a2340, 1.1));
  const sun = new THREE.DirectionalLight(0xffb27a, 1.6);
  sun.position.set(-6, 4, -3);
  scene.add(sun);

  const cobbles = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#6d625a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const l = 90 + ((x * 37 + y * 61) % 40);
      g.fillStyle = `rgb(${l + 20},${l + 8},${l})`;
      g.beginPath(); g.ellipse(x * 32 + 16 + (y % 2) * 8, y * 32 + 16, 13, 12, 0, 0, Math.PI * 2); g.fill();
    }
  }, [10, 10]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: cobbles, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const windows = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#e9d8b8'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
      g.fillStyle = (x + y) % 3 ? '#ffcf7a' : '#3a3450';
      g.fillRect(14 + x * 40, 14 + y * 40, 22, 26);
    }
  });
  const colours = [0xe9d8b8, 0xd6a48a, 0xb8c9d6, 0xe3c46c, 0xa9c49a, 0xd99b9b];
  const houses = [[-5, -6, 0.2], [-2.2, -6.6, 0], [0.8, -6.3, -0.1], [3.8, -6.0, 0.15], [6.4, -4.6, 0.7], [-7.2, -4.2, -0.6]];
  houses.forEach(([x, z, ry], i) => {
    const hgt = 2.6 + (i % 3) * 0.7, w = 2.4;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, 2.2), new THREE.MeshStandardMaterial({ color: colours[i], map: windows, roughness: 0.8 }));
    body.position.set(x, hgt / 2, z); body.rotation.y = ry;
    scene.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.3, 4), new THREE.MeshStandardMaterial({ color: 0x7a3b2e, roughness: 0.7 }));
    roof.position.set(x, hgt + 0.65, z); roof.rotation.y = ry + Math.PI / 4; roof.scale.z = 0.9;
    scene.add(roof);
  });
  // A tree and a fountain in the middle of the square.
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x5a3c28 }));
  trunk.position.set(-3.2, 0.8, -2.6);
  scene.add(trunk);
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 - i * 0.06, 1), new THREE.MeshStandardMaterial({ color: [0x5f8f4a, 0x4d7a3c, 0x6f9f55][i % 3], flatShading: true }));
    leaf.position.set(-3.2 + Math.cos(i * 1.3) * 0.45, 2.0 + (i % 2) * 0.35, -2.6 + Math.sin(i * 1.3) * 0.45);
    scene.add(leaf);
  }
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.45, 24), new THREE.MeshStandardMaterial({ color: 0x9a8f86, roughness: 0.6 }));
  basin.position.set(1.6, 0.22, -3.0);
  scene.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), new THREE.MeshStandardMaterial({ color: 0x4f86a8, roughness: 0.15, metalness: 0.2 }));
  water.rotation.x = -Math.PI / 2; water.position.set(1.6, 0.43, -3.0);
  scene.add(water);

  // The café's sign board, on two legs, with a lamp post in front of its right-hand end.
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3122, roughness: 0.7 });
  for (const x of [-1.18, 1.18]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.7, 0.06), wood);
    leg.position.set(-0.6 + x, 0.85, -1.2);
    scene.add(leg);
  }
  post = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.4, metalness: 0.5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.6, 10), iron);
  pole.position.y = 1.3;
  post.add(pole);
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.22), new THREE.MeshBasicMaterial({ color: 0xffd18a }));
  lantern.position.y = 2.7;
  lantern.userData.noOcclude = true;
  post.add(lantern);
  post.position.set(-0.1, 0, -0.75);
  scene.add(post);
  const glow = new THREE.PointLight(0xffc27a, 2, 5);
  glow.position.set(-0.1, 2.6, -0.75);
  scene.add(glow);
}
// #endregion square

// #region layers
/**
 * Two drawable elements: a HUD fixed to the camera, and a sign standing in the square.
 * Layer 0 is drawn before the filter, layer 1 after it. The mode moves both between them.
 */
const BEFORE = 0, AFTER = 1;
function buildElements() {
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  surfaces.raycaster.layers.enableAll();

  const hudEl = $('hud');
  hud = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  hud.renderOrder = 100;
  hud.userData.noOcclude = true; // it covers the whole view: as an occluder it would hide the sign from every press
  camera.add(hud);
  surfaces.add(hudEl, hud, { hit: 'planar' });

  const signEl = $('sign');
  sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }));
  sign.position.set(-0.6, 1.2, -1.17);
  sign.scale.set(2.4, 2.4 * signEl.offsetHeight / signEl.offsetWidth, 1);
  scene.add(sign);
  surfaces.add(signEl, sign, { hit: 'planar' });
  new ResizeObserver(() => sign.scale.set(2.4, 2.4 * signEl.offsetHeight / signEl.offsetWidth, 1)).observe(signEl);
  setMode(state.mode);
}
function setMode(mode) {
  state.mode = mode;
  for (const m of [hud, sign]) { if (m) m.layers.set(mode === 'after' ? AFTER : BEFORE); }
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
}
/** Fit the HUD plane to the camera's view at 1 m, so one element pixel is one CSS pixel. */
function fitHud() {
  const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), w = h * camera.aspect;
  hud.position.set(0, 0, -1);
  hud.scale.set(w, h, 1);
}
// #endregion layers

// #region filter
/**
 * The stand-in for a neural restyle: a painterly filter over the whole frame. It wobbles the
 * picture (a smooth warp of up to about 7 CSS pixels), flattens it into strokes (Kuwahara, four
 * quarters), cuts the colours to a few bands, inks the edges and adds paper grain.
 * It also writes the scene's depth, so whatever is drawn after it is still hidden by the scene.
 */
const FILTER_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform vec2 uRes;      // drawing buffer pixels
uniform float uPr;      // device pixels per CSS pixel
uniform float uStrength;
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }

// The warp in CSS pixels at CSS position q (origin bottom left). Copied in JS by warpAt().
vec2 warp(vec2 q) {
  float a = 4.5 * uStrength;
  return a * vec2(sin(q.y * 0.045 + uTime * 0.6) + 0.5 * sin((q.x + q.y) * 0.08 - uTime * 0.9),
                  cos(q.x * 0.05 - uTime * 0.5) + 0.5 * sin((q.x - q.y) * 0.07 + uTime * 0.8));
}
vec3 at(vec2 px) { return texture2D(uScene, px / uRes).rgb; }

void main() {
  vec2 frag = gl_FragCoord.xy;
  float depth = texture2D(uDepth, vUv).r;
  gl_FragDepth = depth;
  if (uStrength <= 0.0) { gl_FragColor = vec4(at(frag), 1.0); } else {
  vec2 p = frag + warp(frag / uPr) * uPr;
  // Kuwahara: the mean of whichever quarter round the pixel varies least.
  float step_ = max(1.0, 1.6 * uStrength * uPr);
  vec3 best = vec3(0.0); float bestVar = 1e9;
  for (int k = 0; k < 4; k++) {
    vec2 dir = vec2(k == 1 || k == 2 ? -1.0 : 1.0, k >= 2 ? -1.0 : 1.0);
    vec3 m = vec3(0.0), s = vec3(0.0);
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
      vec3 c = at(p + dir * vec2(float(i), float(j)) * step_);
      m += c; s += c * c;
    }
    m /= 16.0; s = s / 16.0 - m * m;
    float v = s.r + s.g + s.b;
    if (v < bestVar) { bestVar = v; best = m; }
  }
  // Bands of colour, warm shadows, cool lights.
  float l = dot(best, vec3(0.299, 0.587, 0.114));
  vec3 b = floor(sqrt(best) * 6.0 + 0.5) / 6.0;
  vec3 banded = b * b;
  vec3 col = mix(best, banded, 0.7 * uStrength);
  col = mix(col, col * vec3(1.08, 0.94, 0.82), (1.0 - l) * 0.5 * uStrength);
  // Ink on edges of the flattened picture.
  float e = 2.0 * uPr;
  float gx = dot(at(p + vec2(e, 0.0)) - at(p - vec2(e, 0.0)), vec3(0.333));
  float gy = dot(at(p + vec2(0.0, e)) - at(p - vec2(0.0, e)), vec3(0.333));
  float ink = smoothstep(0.08, 0.25, length(vec2(gx, gy)));
  col = mix(col, vec3(0.12, 0.09, 0.08), ink * 0.75 * uStrength);
  // Paper.
  float grain = noise(frag / uPr * 0.7) * 0.6 + noise(frag / uPr * 3.1) * 0.4;
  col *= mix(1.0, 0.86 + grain * 0.22, uStrength);
  gl_FragColor = vec4(col, 1.0);
  }
  #include <colorspace_fragment>
}`;

function buildFilter() {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  sceneTarget = new THREE.WebGLRenderTarget(size.x, size.y, { depthTexture: new THREE.DepthTexture(size.x, size.y), samples: 0 });
  sceneTarget.texture.colorSpace = THREE.SRGBColorSpace;
  shotTarget = new THREE.WebGLRenderTarget(size.x, size.y, { depthBuffer: true });
  shotTarget.texture.colorSpace = THREE.SRGBColorSpace; // stored like the screen, so reads match what you see
  filterMat = new THREE.ShaderMaterial({
    uniforms: { uScene: { value: sceneTarget.texture }, uDepth: { value: sceneTarget.depthTexture }, uRes: { value: size.clone() }, uPr: { value: 1 }, uStrength: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FILTER_FRAG,
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true,
  });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), filterMat);
  quad.frustumCulled = false;
  quadScene = new THREE.Scene();
  quadScene.add(quad);
  quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}
// #endregion filter

/** The same warp as the shader, in CSS pixels, at a client point. Used by the checks. */
export function warpAt(clientX, clientY, time = state.t) {
  const r = canvas.getBoundingClientRect();
  const qx = clientX - r.left, qy = r.height - (clientY - r.top);
  const a = 4.5 * (state.filter ? state.strength : 0);
  const wx = a * (Math.sin(qy * 0.045 + time * 0.6) + 0.5 * Math.sin((qx + qy) * 0.08 - time * 0.9));
  const wy = a * (Math.cos(qx * 0.05 - time * 0.5) + 0.5 * Math.sin((qx - qy) * 0.07 + time * 0.8));
  return { x: wx, y: -wy }; // client y runs down
}

// #region passes
/** Draw one frame into `out` (null is the screen) for a mode and a filter strength. */
function drawFrame(out, mode = state.mode, strength = state.filter ? state.strength : 0) {
  const keep = state.mode;
  if (mode !== keep) setMode(mode);
  renderer.autoClear = false;
  // 1. The scene, and whatever is on the before layer, into a target with depth.
  camera.layers.set(BEFORE);
  renderer.setRenderTarget(sceneTarget);
  renderer.clear();
  renderer.render(scene, camera);
  // 2. The filter onto the output, writing the scene's depth as it goes.
  filterMat.uniforms.uStrength.value = strength;
  filterMat.uniforms.uTime.value = state.t;
  renderer.setRenderTarget(out);
  renderer.clear();
  renderer.render(quadScene, quadCam);
  // 3. The after layer, depth-tested against the scene, never filtered.
  camera.layers.set(AFTER);
  const sky = scene.background;
  scene.background = null; // or the sky would cover the filtered frame
  renderer.render(scene, camera);
  scene.background = sky;
  camera.layers.set(BEFORE);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  if (mode !== keep) setMode(keep);
}
// #endregion passes

// ------------------------------------------------------------------ loop

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h || (w === state.w && h === state.h)) return;
  state.w = w; state.h = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 62 : 48;
  camera.updateProjectionMatrix();
  fitHud();
  $('hud').style.width = `${w}px`;
  $('hud').style.height = `${h}px`;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  sceneTarget.setSize(size.x, size.y);
  shotTarget.setSize(size.x, size.y);
  filterMat.uniforms.uRes.value.copy(size);
  filterMat.uniforms.uPr.value = renderer.getPixelRatio();
}

function placeCamera() {
  const portrait = camera.aspect < 1;
  const sway = state.frozen || calm.matches ? 0 : Math.sin(state.t * 0.25) * 0.25;
  const r = portrait ? 4.4 : 4.0;
  camera.position.set(Math.sin(sway) * r - 0.4, 1.6, Math.cos(sway) * r + 0.6);
  camera.lookAt(-0.3, 1.25, -1.4);
  camera.updateMatrixWorld();
}

function frame(now) {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  resize();
  if (!state.frozen) state.t += Math.min(0.05, (now - (state.last || now)) / 1000);
  state.last = now;
  placeCamera();
  scene.updateMatrixWorld();
  surfaces.update();
  drawFrame(null);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) state.raf = requestAnimationFrame(frame); }

// #region measure
/** Read a rectangle of `out` (CSS px in the canvas, top left origin) as RGBA bytes. */
function readRect(target, rect) {
  const pr = renderer.getPixelRatio(), H = target.height;
  const x = Math.round(rect.x * pr), w = Math.round(rect.w * pr), h = Math.round(rect.h * pr);
  const y = H - Math.round((rect.y + rect.h) * pr);
  const buf = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(target, x, y, w, h, buf);
  return { buf, w, h };
}
/** Share of pixels within `tol` levels of the reference on every channel, and the mean difference. */
export function compare(a, b, tol = 24) {
  let same = 0, sum = 0;
  const n = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d <= tol) same++;
    sum += d;
  }
  return { same: same / n, mean: sum / n };
}
/** Where an element is drawn on the HUD, in canvas CSS px. The HUD is one CSS px per px. */
export function hudRect(el, inset = 2) {
  const root = $('hud');
  let x = 0, y = 0;
  for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x: x + inset, y: y + inset, w: el.offsetWidth - inset * 2, h: el.offsetHeight - inset * 2 };
}
/** Where a part of the sign is drawn on screen, as the box round its projected corners. */
export function signRect(el, inset = 0.12) {
  const root = $('sign'), r = canvas.getBoundingClientRect();
  let x = 0, y = 0;
  for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  const W = root.offsetWidth, H = root.offsetHeight;
  const xs = [], ys = [];
  for (const [fx, fy] of [[inset, inset], [1 - inset, inset], [inset, 1 - inset], [1 - inset, 1 - inset]]) {
    const u = (x + el.offsetWidth * fx) / W - 0.5, v = 0.5 - (y + el.offsetHeight * fy) / H;
    const p = new THREE.Vector3(u, v, 0).applyMatrix4(sign.matrixWorld).project(camera);
    xs.push((p.x * 0.5 + 0.5) * r.width); ys.push((0.5 - p.y * 0.5) * r.height);
  }
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}
/** Render a mode into the shot target and read a rectangle of it. Only on a tap or in a check. */
export function shoot(rect, mode, strength) {
  scene.updateMatrixWorld();
  drawFrame(shotTarget, mode, strength);
  return readRect(shotTarget, rect);
}
async function measure() {
  const out = $('af-measure-out');
  const items = [['the quest text', () => hudRect($('quest-text'))], ['a dish name on the sign', () => signRect(document.querySelector('#sign-menu li > span'), 0.05)]];
  const lines = [];
  for (const [name, rect] of items) {
    const r = rect();
    const clean = shoot(r, state.mode, 0).buf;
    const now = shoot(r, state.mode).buf;
    const c = compare(now, clean);
    lines.push(`${name}: ${(c.same * 100).toFixed(1)}% of pixels match the unfiltered frame`);
  }
  out.value = lines.join('; ');
}
// #endregion measure

$('af-measure').addEventListener('click', measure);
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => { setMode(b.dataset.mode); $('af-measure-out').value = ''; });
$('af-strength').addEventListener('input', (e) => { state.strength = Number(e.target.value) / 100; $('af-strength-out').value = `${e.target.value}%`; });
$('af-pause').addEventListener('click', (e) => { state.frozen = !state.frozen; e.target.textContent = state.frozen ? 'Move' : 'Hold still'; });
// What the HUD and sign buttons do, so it shows that they take presses in either mode.
canvas.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-say]');
  if (b) $('hud-toast').textContent = b.dataset.say;
});

async function init() {
  if (!html3d.paint || !html3d.webgl) {
    fallback.hidden = false;
    fallback.append($('hud'), $('sign'));
    hudNote.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the HUD and the sign are plain HTML below.';
    return;
  }
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 0.1, 80);
  scene.add(camera);
  buildSquare();
  buildFilter();
  buildElements();
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    fallback.append($('hud'), $('sign'));
    hudNote.textContent = 'The WebGL context was lost. The HUD and the sign are shown as plain HTML below.';
  });
  new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '200px' }).observe(stageEl);
  hudNote.textContent = '';
}

init();
window.__filter = { state, setMode, warpAt, compare, hudRect, signRect, shoot, frames: (n = 2) => new Promise((res) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? res() : setTimeout(t, 16)); t(); }), get post() { return post; }, get surfaces() { return surfaces; }, get canvas() { return canvas; }, get camera() { return camera; } };
runTests($('tests'), checks());
