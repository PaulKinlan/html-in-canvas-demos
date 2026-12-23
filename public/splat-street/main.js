import * as THREE from 'three';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { checks } from '/splat-street/checks.js';
import { buildStreet, STREET, SUN } from '/splat-street/street.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('ss-stage');
const viewport = $('ss-viewport');
const canvas = $('ss-canvas');
const hud = $('ss-hud');
const fallback = $('ss-fallback');
const along = $('ss-along');

// #region signs
/**
 * Where each piece of HTML goes in the street. side: which wall (or 'blade' for a sign that
 * hangs out from the right-hand wall), z along the street, y its middle, w its width in metres
 * (the height follows the element), proud: how far it stands off the wall. Signs stand 20 cm or
 * more proud of the facade: nearer than that, splats of the wall beside them, seen at an angle,
 * are drawn over them. stand: where "Go to" puts you, when the default spot in front of the sign
 * has something in the way.
 */
export const SIGNS = {
  'ss-bakery': { side: 'right', z: -7.5, y: 3.65, w: 3.0, proud: 0.22 },
  'ss-bakery-menu': { side: 'right', z: -3.6, y: 1.45, w: 1.0, proud: 0.25 },
  'ss-cafe': { side: 'blade', z: -14.6, y: 3.9, w: 1.15, x: 5.15, stand: [5.3, 3.5, -12.3] },
  'ss-books': { side: 'left', z: -12.0, y: 3.65, w: 3.0, proud: 0.22 },
  'ss-plaque': { side: 'left', z: -1.2, y: 4.3, w: 1.3, proud: 0.2 },
  'ss-poster': { side: 'left', z: -23.2, y: 2.7, w: 0.95, proud: 0.2 },
  'ss-timetable': { side: 'right', z: -25.6, y: 1.55, w: 1.0, proud: 0.25 },
  'ss-notes': { side: 'left', z: -31.0, y: 1.5, w: 1.25, proud: 0.2 },
};
// #endregion signs

const Z0 = 4, Z1 = -44;
const state = { raf: 0, onScreen: true, lost: false, frames: 0, z: Z0, x: -0.6, yaw: 0, pitch: 0, drag: null, fly: null, at: null, look: null };
let renderer, scene, camera, surfaces, spark, splats, scenery;
const signs = new Map(); // id -> { el, mesh, surface, view }

function signMesh(el, s) {
  const h = (s.w * el.offsetHeight) / el.offsetWidth;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, h), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true }));
  const normal = new THREE.Vector3();
  if (s.side === 'right') { mesh.position.set(STREET.facade - s.proud, s.y, s.z); mesh.rotation.y = -Math.PI / 2; normal.set(-1, 0, 0); }
  if (s.side === 'left') { mesh.position.set(-STREET.facade + s.proud, s.y, s.z); mesh.rotation.y = Math.PI / 2; normal.set(1, 0, 0); }
  if (s.side === 'blade') { mesh.position.set(s.x, s.y, s.z); normal.set(0, 0, 1); }
  // Where to stand to read it: in front of it, back far enough that it fills most of the view.
  const back = Math.max(2.2, s.w * 1.6);
  const pos = mesh.position.clone().addScaledVector(normal, back);
  pos.y = 1.6;
  pos.x = THREE.MathUtils.clamp(pos.x, -STREET.facade + 1.2, STREET.facade - 1.2);
  // At eye height in front of the café's blade sign, its awning and a lamp post are in the way,
  // so that view is from above the awning, as if from a first-floor window.
  if (s.stand) pos.set(...s.stand);
  // Lit like the street: warm on the sunny right-hand side, cooler in the shade on the left.
  mesh.material.color.set(s.side === 'left' ? '#d6dbe6' : s.side === 'blade' ? '#f2e8da' : '#fff4e6');
  return { mesh, view: { pos, look: mesh.position.clone() } };
}

/** A sign's rectangle, for its shadow on the wall behind it. */
function signRect(el, s) {
  const h = (s.w * el.offsetHeight) / el.offsetWidth;
  if (s.side === 'blade') return { axis: 'z', at: s.z, y0: s.y - h / 2, y1: s.y + h / 2, h0: s.x - s.w / 2, h1: s.x + s.w / 2 };
  const at = (s.side === 'right' ? 1 : -1) * (STREET.facade - s.proud);
  return { axis: 'x', at, y0: s.y - h / 2, y1: s.y + h / 2, h0: s.z - s.w / 2, h1: s.z + s.w / 2 };
}

// #region scene
async function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = skyTexture();
  camera = new THREE.PerspectiveCamera(62, 1, 0.05, 420);
  // Spark draws every splat in the scene, sorted, after the ordinary meshes, testing depth
  // against them but not writing it. So an HTML plane hides the splats behind it, and splats in
  // front of it (a lamp post, a tree) are drawn over it.
  spark = new SparkRenderer({ renderer });
  scene.add(spark);
  const url = new URLSearchParams(location.search).get('splat');
  const t0 = performance.now();
  if (url) {
    splats = new SplatMesh({ url });
    scene.add(splats);
    await splats.initialized;
  } else {
    // Two splat meshes: what can stand in front of a sign, which presses are tested against,
    // and the rest of the street, which they aren't.
    const rects = Object.entries(SIGNS).map(([id, s]) => signRect($(id), s));
    state.counts = {};
    const part = (name) => new SplatMesh({ constructSplats: (s) => Object.assign(state.counts, buildStreet(s, splatDensity(), name, rects)) });
    scenery = part('scenery');
    splats = part('occluders');
    scenery.raycast = () => {};
    scene.add(scenery, splats);
    await Promise.all([scenery.initialized, splats.initialized]);
  }
  state.buildMs = performance.now() - t0;
  state.splatCount = (splats.packedSplats?.numSplats ?? 0) + (scenery?.packedSplats?.numSplats ?? 0);
  state.occluderCount = splats.packedSplats?.numSplats ?? 0;
  // Every sign is an HTML element on a plane. The scene raycast includes the splats, so a press
  // where a splat is nearer than the sign goes to the canvas, not the sign.
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  for (const [id, s] of Object.entries(SIGNS)) {
    const el = $(id);
    const { mesh, view } = signMesh(el, s);
    scene.add(mesh);
    signs.set(id, { el, mesh, view, surface: surfaces.add(el, mesh, { hit: 'planar' }) });
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    for (const { el } of signs.values()) fallback.append(el);
    hud.textContent = 'The WebGL context was lost. The signs are shown below.';
  });
}
// #endregion scene

/** Fewer splats on a small screen: about 170,000 on a desktop, 110,000 on a phone. */
function splatDensity() {
  return Math.min(innerWidth, innerHeight) < 600 ? 0.5 : 1;
}

/** A late-afternoon sky as a panorama: warm near the horizon and round the sun, deep blue above. */
function skyTexture() {
  const W = 512, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  const sun = SUN.clone().normalize();
  for (let j = 0; j < H; j++) {
    const lat = (0.5 - j / H) * Math.PI, y = Math.sin(lat);
    for (let i = 0; i < W; i++) {
      const lon = (i / W) * Math.PI * 2 - Math.PI;
      // Three.js wraps an equirectangular texture with u = atan2(z, x).
      const x = Math.cos(lat) * Math.cos(lon), z = Math.cos(lat) * Math.sin(lon);
      const up = Math.max(0, y), near = Math.max(0, x * sun.x + y * sun.y + z * sun.z);
      const k = (i + j * W) * 4;
      const t = Math.pow(1 - up, 3);
      let r = 60 + 190 * t, gg = 110 + 110 * t, b = 190 + 30 * t;
      const halo = Math.pow(near, 8) * 0.8 + Math.pow(near, 200) * 2;
      r += 255 * halo * 0.9; gg += 200 * halo * 0.8; b += 120 * halo * 0.5;
      if (y < 0) { r = 150; gg = 150; b = 160; }
      d[k] = Math.min(255, r); d[k + 1] = Math.min(255, gg); d[k + 2] = Math.min(255, b); d[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ camera

// #region camera
function placeCamera(now) {
  const w = viewport.clientWidth, h = viewport.clientHeight, pr = renderer.getPixelRatio();
  if (w && h && (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr))) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const walkPos = new THREE.Vector3(state.x, 1.6, state.z);
  const walkLook = new THREE.Vector3(state.x + 0.9, 1.9, state.z - 10);
  if (!state.look) { camera.position.copy(walkPos); state.look = walkLook.clone(); }
  if (state.fly) {
    const t = Math.min(1, (now - state.fly.t0) / 700), e = t * t * (3 - 2 * t);
    camera.position.lerpVectors(state.fly.from, state.fly.to, e);
    state.look.lerpVectors(state.fly.fromLook, state.fly.toLook, e);
    if (t >= 1) state.fly = null;
  } else if (!state.at) {
    camera.position.copy(walkPos);
    state.look.copy(walkLook);
  }
  camera.lookAt(state.look);
  camera.rotateY(state.yaw);
  camera.rotateX(state.pitch);
}

function goTo(id) {
  const sign = id && signs.get(id);
  const to = sign ? sign.view : { pos: new THREE.Vector3(state.x, 1.6, state.z), look: new THREE.Vector3(state.x + 0.9, 1.9, state.z - 10) };
  state.fly = { from: camera.position.clone(), fromLook: state.look.clone(), to: to.pos.clone(), toLook: to.look.clone(), t0: performance.now() };
  state.at = id || null;
  state.yaw = state.pitch = 0;
  $('ss-back').hidden = !id;
  hud.textContent = sign ? 'Use the sign. "Back to the street" walks back.' : 'Drag to look round. Slide to walk. Tap a sign to go up to it.';
}
// #endregion camera

canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  state.drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, id: e.pointerId, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
  if (d.moved < 8) return;
  state.yaw = THREE.MathUtils.clamp(d.yaw - (e.clientX - d.x) * 0.004, -1.2, 1.2);
  state.pitch = THREE.MathUtils.clamp(d.pitch - (e.clientY - d.y) * 0.003, -0.4, 0.5);
});
canvas.addEventListener('pointerup', () => (state.drag = null));
canvas.addEventListener('pointercancel', () => (state.drag = null));
along.addEventListener('input', () => {
  state.z = Z0 + (Z1 - Z0) * (along.value / 100);
  if (state.at) goTo(null);
});
$('ss-back').addEventListener('click', () => goTo(null));
$('ss-go').addEventListener('change', (e) => { if (e.target.value) goTo(e.target.value); e.target.value = ''; });
// From along the street, a tap on a sign walks up to it rather than pressing what's under it.
for (const id of Object.keys(SIGNS)) $(id).addEventListener('click', (e) => {
  if (state.at !== id) { e.preventDefault(); e.stopPropagation(); goTo(id); }
}, true);

// ------------------------------------------------------------------ loop

function frame(now) {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  placeCamera(now);
  scene.updateMatrixWorld();
  surfaces.update();
  renderer.render(scene, camera);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) state.raf = requestAnimationFrame(frame); }

window.__street = {
  state, signs, goTo, SIGNS,
  get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; },
  get surfaces() { return surfaces; }, get splats() { return splats; }, get scenery() { return scenery; },
  render() { placeCamera(performance.now()); scene.updateMatrixWorld(); surfaces.update(); renderer.render(scene, camera); },
  frames: (n = 3) => new Promise((r) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? r() : setTimeout(t, 16)); t(); }),
  ready: null,
};

if (!html3d.paint || !html3d.webgl) {
  fallback.hidden = false;
  for (const id of Object.keys(SIGNS)) fallback.append($(id));
  hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the signs are shown below.';
  window.__street.ready = Promise.resolve(false);
} else {
  hud.textContent = 'Building the street…';
  window.__street.ready = buildScene().then(() => {
    new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '200px' }).observe(stageEl);
    start();
    hud.textContent = `${state.splatCount.toLocaleString('en-GB')} splats. Drag to look round. Slide to walk. Tap a sign to go up to it.`;
    return true;
  }).catch((err) => {
    hud.textContent = `The splats didn't load: ${err.message}`;
    fallback.hidden = false;
    for (const id of Object.keys(SIGNS)) fallback.append($(id));
    throw err;
  });
}

runTests($('tests'), checks());
