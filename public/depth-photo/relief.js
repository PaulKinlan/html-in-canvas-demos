import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { webgpu } from '/shared/backend.js';
import { checks } from '/depth-photo/checks.js';
import { MODEL_MB, fetchModel, openSession, estimate, compare, normalise, sampler } from '/depth-photo/depth-model.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('dp-stage');
const viewport = $('dp-viewport');
const canvas = $('dp-canvas');
const hud = $('dp-hud');
const status = $('dp-status');
const fallback = $('dp-fallback');
const closer = $('dp-closer');
const depthView = $('dp-depth-view');

// The sample photo was rendered at this field of view, between these distances.
const NEAR = 1.5, FAR = 14, FOV = 55, T = Math.tan((FOV * Math.PI) / 360);
const GX = 192, GY = 128; // relief cells
const toMetres = (d) => 1 / (1 / FAR + d * (1 / NEAR - 1 / FAR));

const state = { raf: 0, onScreen: true, lost: false, frames: 0, yaw: 0, pitch: 0, closer: 0, drag: null, aspect: 1.5, source: 'true', moving: 'menu' };
let renderer, scene, camera, surfaces, relief, photoTex;
const depth = { true: null, model: null, current: null }; // functions (u, v) -> disparity 0..1
const cards = {};

// ------------------------------------------------------------------ the relief

// #region relief
/** The point a pixel of the photo came from, in the photo camera's space (metres). */
function pointAt(u, v, sample = depth.current, out = new THREE.Vector3()) {
  const z = toMetres(sample(u, v));
  return out.set((2 * u - 1) * T * state.aspect * z, (1 - 2 * v) * T * z, -z);
}

/** One vertex per grid point, pushed out along its pixel's ray to the depth there. */
function buildRelief() {
  const pos = relief.geometry.attributes.position;
  const p = new THREE.Vector3();
  for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) {
    pointAt(i / GX, j / GY, depth.current, p);
    pos.setXYZ(j * (GX + 1) + i, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  relief.geometry.computeBoundingSphere();
  relief.geometry.computeBoundingBox();
  for (const c of Object.values(cards)) placeCard(c);
}

function makeReliefMesh() {
  const g = new THREE.PlaneGeometry(1, 1, GX, GY); // the right vertex order and uvs; positions are replaced
  g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: photoTex, toneMapped: false }));
  m.frustumCulled = false;
  return m;
}
// #endregion relief

// ------------------------------------------------------------------ the cards

// #region cards
/**
 * A card stands where it is anchored. On ground it stands upright and turns to face the
 * camera; on a wall it lies flat against the wall. The surface's slope comes from the
 * relief itself, so it changes when the depth does.
 */
function placeCard(card) {
  const { u, v } = card.anchor;
  const p = pointAt(u, v), px = pointAt(u + 0.012, v), py = pointAt(u, v + 0.012);
  const n = new THREE.Vector3().crossVectors(px.clone().sub(p), py.clone().sub(p)).normalize();
  if (n.dot(p) > 0) n.negate(); // towards the camera
  const mesh = card.mesh;
  const h = mesh.geometry.parameters.height * mesh.scale.y;
  if (Math.abs(n.y) > 0.6) {
    card.on = 'ground';
    mesh.position.copy(p).add(new THREE.Vector3(0, h / 2 + 0.02, 0));
    mesh.rotation.set(0, Math.atan2(-p.x, -p.z), 0);
  } else {
    card.on = 'wall';
    const nh = new THREE.Vector3(n.x, 0, n.z).normalize();
    mesh.position.copy(p).addScaledVector(nh, 0.12);
    mesh.rotation.set(0, Math.atan2(nh.x, nh.z), 0);
  }
}

function addCard(id, metresPerPx = 0.0042) {
  const el = $(id);
  const w = el.offsetWidth * metresPerPx, h = el.offsetHeight * metresPerPx;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, side: THREE.DoubleSide }));
  scene.add(mesh);
  const card = { id, el, mesh, anchor: { u: 0.5, v: 0.8 }, on: 'ground' };
  card.surface = surfaces.add(el, mesh, { hit: 'planar' });
  cards[el.dataset.card] = card;
  return card;
}

/**
 * Where the cards start. A stage narrower than the photo shows only its middle, so the cards
 * move in, and grow, so that each shows with only part of it covered and its buttons can be
 * pressed. u and v are photo coordinates; k scales the card.
 */
const LAYOUTS = {
  wide: { menu: { u: 0.7, v: 0.78, k: 1 }, note: { u: 0.39, v: 0.72, k: 1 }, sign: { u: 0.83, v: 0.43, k: 1 } },
  narrow: { menu: { u: 0.665, v: 0.8, k: 1.45 }, note: { u: 0.36, v: 0.75, k: 1.45 }, sign: { u: 0.585, v: 0.4, k: 3.2 } },
};
function layoutCards(kind) {
  state.layout = kind;
  for (const [name, a] of Object.entries(LAYOUTS[kind])) {
    const c = cards[name];
    c.anchor = { u: a.u, v: a.v };
    c.mesh.scale.setScalar(a.k);
    placeCard(c);
  }
}
const stageShape = () => ((viewport.clientWidth / viewport.clientHeight || 1.5) < state.aspect * 0.8 ? 'narrow' : 'wide');
// #endregion cards

// ------------------------------------------------------------------ scene and camera

function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0c10);
  camera = new THREE.PerspectiveCamera(FOV, 1.5, 0.1, 60);
  relief = makeReliefMesh();
  scene.add(relief);
  // The relief occludes the cards, for pictures (depth test) and for presses (raycast).
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  buildRelief();
  addCard('dp-menu');
  addCard('dp-note');
  addCard('dp-sign');
  layoutCards(stageShape());
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    for (const c of Object.values(cards)) fallback.append(c.el);
    hud.textContent = 'The WebGL context was lost. The cards are shown below.';
  });
}

// #region camera
/** At rest the camera is where the photo was taken, so the relief looks exactly like the photo. */
function placeCamera() {
  const w = viewport.clientWidth, h = viewport.clientHeight, pr = renderer.getPixelRatio();
  if (w && h && (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr))) {
    renderer.setSize(w, h, false);
    if (!state.movedByHand && stageShape() !== state.layout) layoutCards(stageShape());
  }
  const aspect = w / h || 1.5;
  camera.aspect = aspect;
  // A narrower screen than the photo crops its sides; a wider one shows all of its width.
  camera.fov = aspect >= state.aspect ? (360 / Math.PI) * Math.atan((T * state.aspect) / aspect) : FOV;
  camera.updateProjectionMatrix();
  const pivot = new THREE.Vector3(0, 0, -6);
  const offset = new THREE.Vector3(0, 0, 6 - state.closer * 3.5);
  offset.applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
  camera.position.copy(pivot).add(offset);
  camera.lookAt(pivot);
}
// #endregion camera

// ------------------------------------------------------------------ input

// #region input
// Drag to look round the relief. A short tap on the photo moves the chosen card there.
canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  state.drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, id: e.pointerId, t: performance.now(), moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
  if (d.moved < 8) return;
  state.yaw = THREE.MathUtils.clamp(d.yaw - (e.clientX - d.x) * 0.004, -0.35, 0.35);
  state.pitch = THREE.MathUtils.clamp(d.pitch - (e.clientY - d.y) * 0.003, -0.15, 0.12);
});
canvas.addEventListener('pointerup', (e) => {
  const d = state.drag;
  state.drag = null;
  if (!d || d.moved >= 8 || performance.now() - d.t > 600) return;
  const hit = rayToRelief(e.clientX, e.clientY);
  if (!hit) return;
  const card = cards[state.moving];
  state.movedByHand = true;
  card.anchor = { u: hit.uv.x, v: 1 - hit.uv.y };
  placeCard(card);
  hud.textContent = `Moved the ${state.moving} card ${card.on === 'wall' ? 'onto a wall' : 'onto the ground'}, ${toMetres(depth.current(card.anchor.u, card.anchor.v)).toFixed(1)} m away.`;
});
canvas.addEventListener('pointercancel', () => (state.drag = null));

const ray = new THREE.Raycaster();
function rayToRelief(x, y) {
  const b = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, -((y - b.top) / b.height) * 2 + 1), camera);
  return ray.intersectObject(relief, false)[0] ?? null;
}
// #endregion input

document.querySelectorAll('input[name="dp-move"]').forEach((r) => r.addEventListener('change', () => (state.moving = r.value)));
closer.addEventListener('input', () => (state.closer = closer.value / 100));
document.querySelectorAll('input[name="dp-source"]').forEach((r) => r.addEventListener('change', () => useSource(r.value)));

function useSource(name) {
  if (!depth[name]) return;
  state.source = name;
  depth.current = depth[name];
  buildRelief();
  drawDepthView();
}

/** The depth in use, as a small grey picture under the stage. A plain 2D canvas. */
function drawDepthView() {
  const w = depthView.width, h = depthView.height, g = depthView.getContext('2d');
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = depth.current((x + 0.5) / w, (y + 0.5) / h) * 255, i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = d; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ loading the photo and its depth

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`could not load ${src}`)); i.src = src; });
}
/** Reads the 16-bit depth picture (red is the high byte, green the low byte) at a given size. */
function readTrueDepth(img, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 65535;
  return out;
}

let photoImg = null, depthImg = null;

// ------------------------------------------------------------------ the model, on a tap

// #region model
let session = null;
async function runModel() {
  const button = $('dp-run'), file = $('dp-file');
  button.disabled = file.disabled = true;
  const img = photoImg, truthImg = depthImg;
  try {
    // The page's one WebGPU device, if it has one; otherwise the CPU.
    const gpu = await webgpu();
    const where = gpu ? 'WebGPU (the page\'s own device)' : `the CPU, because ${webgpu.reason || 'WebGPU is not available'}`;
    if (!session) {
      status.textContent = `Downloading Depth Anything V2 Small (${MODEL_MB} MB)…`;
      const bytes = await fetchModel((f) => (status.textContent = `Downloading Depth Anything V2 Small: ${Math.round(f * 100)}%`));
      status.textContent = `Starting the model on ${where}…`;
      session = await openSession(bytes, gpu?.device ?? null);
    }
    status.textContent = `Running on ${where}…`;
    const aspect = img.naturalWidth / img.naturalHeight || state.aspect;
    const height = Math.max(14, Math.round(Math.sqrt(170000 / aspect) / 14) * 14);
    const width = Math.max(14, Math.round((height * aspect) / 14) * 14);
    const r = await estimate(session, img, { width, height });
    let text = `Ran in ${(r.ms / 1000).toFixed(1)} s on ${where}, ${r.width} by ${r.height}.`;
    if (truthImg) {
      const truth = readTrueDepth(truthImg, r.width, r.height); // on the tap, from a plain canvas
      const c = compare(r.depth, truth, toMetres);
      depth.model = sampler(c.fitted, r.width, r.height);
      text += ` Against the true depth: correlation ${c.r.toFixed(3)}, median error ${c.medianMetres.toFixed(2)} m after fitting scale and offset.`;
      window.__depthPhoto.lastRun = { ms: r.ms, r: c.r, medianMetres: c.medianMetres, where, width: r.width, height: r.height };
    } else {
      depth.model = sampler(normalise(r.depth), r.width, r.height);
      text += ' This photo has no true depth to compare with, so its range is a guess: 1.5 m to 14 m.';
      window.__depthPhoto.lastRun = { ms: r.ms, where, width: r.width, height: r.height };
    }
    status.textContent = text;
    const modelRadio = $('dp-source-model');
    modelRadio.disabled = false;
    modelRadio.checked = true;
    useSource('model');
  } catch (err) {
    status.textContent = `The model did not run: ${err.message}`;
    window.__gfx?.report?.('depth-photo-model', err.message, { stack: String(err.stack || '') });
    throw err;
  } finally {
    button.disabled = file.disabled = false;
  }
}
// #endregion model

async function useOwnPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    photoImg = img;
    depthImg = null;
    state.aspect = img.naturalWidth / img.naturalHeight;
    // A new size needs new texture storage: three.js keeps the old, fixed-size storage otherwise.
    photoTex.dispose();
    photoTex.image = img;
    photoTex.needsUpdate = true;
    $('dp-source-true').disabled = true;
    depth.true = null;
    status.textContent = 'Your photo is in place, flat for now. Run the model to give it depth.';
    depth.current = depth.model = () => 0.25;
    $('dp-source-model').checked = true;
    buildRelief();
    if (!state.movedByHand) layoutCards(stageShape());
    drawDepthView();
  } catch (err) {
    status.textContent = err.message;
  }
}

$('dp-run').addEventListener('click', () => runModel().catch(() => {}));
$('dp-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) useOwnPhoto(f); });

// ------------------------------------------------------------------ loop

function frame() {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  placeCamera();
  scene.updateMatrixWorld();
  surfaces.update();
  renderer.render(scene, camera);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) state.raf = requestAnimationFrame(frame); }

async function init() {
  [photoImg, depthImg] = await Promise.all([loadImage('/depth-photo/photo.jpg'), loadImage('/depth-photo/depth.png')]);
  depth.true = depth.current = sampler(readTrueDepth(depthImg, GX + 1, GY + 1), GX + 1, GY + 1);
  photoTex = new THREE.Texture(photoImg);
  photoTex.colorSpace = THREE.SRGBColorSpace;
  photoTex.anisotropy = 4;
  photoTex.needsUpdate = true;
  buildScene();
  drawDepthView();
  new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '200px' }).observe(stageEl);
  start();
  hud.textContent = 'Drag to look round. Tap the photo to move a card.';
}

window.__depthPhoto = {
  state, cards, pointAt, buildRelief, placeCard, layoutCards, toMetres, runModel,
  get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; },
  get surfaces() { return surfaces; }, get relief() { return relief; }, get depth() { return depth; },
  render() { placeCamera(); scene.updateMatrixWorld(); surfaces.update(); renderer.render(scene, camera); },
  frames: (n = 3) => new Promise((r) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? r() : setTimeout(t, 16)); t(); }),
  ready: null,
};

if (!html3d.paint || !html3d.webgl) {
  fallback.hidden = false;
  for (const el of document.querySelectorAll('[data-card]')) fallback.append(el);
  hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the cards are shown below the photo.';
  window.__depthPhoto.ready = Promise.resolve(false);
} else {
  window.__depthPhoto.ready = init().then(() => true);
}

runTests($('tests'), checks());
