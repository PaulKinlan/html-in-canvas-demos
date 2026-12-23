import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { checks } from '/screen-room/checks.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('sr-stage');
const viewport = $('sr-viewport');
const canvas = $('sr-canvas');
const pageEl = $('monitor-page');
const hud = $('sr-hud');
const leanIn = $('lean');
const fallback = $('sr-fallback');

const state = { lean: 0, yaw: 0, drag: null, raf: 0, onScreen: true, lost: false, frames: 0 };
let renderer, scene, camera, surfaces, screen, screenSurface, reflection;
const lit = []; // materials lit by the screen
const SCREEN = { w: 0.62, h: 0.35, r: 1.6, center: new THREE.Vector3(0, 1.08, -0.62) };

function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ------------------------------------------------------------------ the screen

// #region curve
/** A slightly curved panel: the edges come towards you. uv (0..1) -> local position. */
export function curvePoint(u, v, out = new THREE.Vector3()) {
  const a = ((u - 0.5) * SCREEN.w) / SCREEN.r;
  return out.set(SCREEN.r * Math.sin(a), (v - 0.5) * SCREEN.h, SCREEN.r * (1 - Math.cos(a)));
}
function curvedPanel() {
  const geo = new THREE.PlaneGeometry(SCREEN.w, SCREEN.h, 48, 1);
  const pos = geo.attributes.position, uv = geo.attributes.uv, p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { curvePoint(uv.getX(i), uv.getY(i), p); pos.setXYZ(i, p.x, p.y, p.z); }
  geo.computeVertexNormals();
  return geo;
}
// #endregion curve

// #region screen-shader
/**
 * The panel's material: the page texture, then (1) the RGB subpixel stripes, which fade in
 * once a texel covers more than about four screen pixels, and (2) a band of glare from the
 * window that slides as the camera moves.
 */
function screenMaterial() {
  const m = new THREE.MeshBasicMaterial({ toneMapped: false });
  m.userData.uniforms = { uTexSize: { value: new THREE.Vector2(1280, 720) }, uGlare: { value: new THREE.Vector2(0.5, 0.1) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.fragmentShader = 'uniform vec2 uTexSize;\nuniform vec2 uGlare;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 page = texture2D( map, vMapUv );
  vec2 texel = vMapUv * uTexSize;
  vec2 fw = fwidth(texel);
  float mag = 1.0 / max(max(fw.x, fw.y), 1e-5);   // screen pixels per texel
  float k = smoothstep(4.0, 10.0, mag);
  float sx = fract(texel.x) * 3.0;
  vec3 stripe = vec3(step(sx, 1.0), step(1.0, sx) * step(sx, 2.0), step(2.0, sx));
  float fy = fract(texel.y);
  float gap = smoothstep(0.0, 0.12, fy) * smoothstep(1.0, 0.88, fy);
  page.rgb = mix(page.rgb, page.rgb * stripe * 2.6 * gap + 0.012, k);
  float g = exp(-pow(abs((vMapUv.x * 0.8 + vMapUv.y * 0.5 - uGlare.x) * 5.0), 2.0)) * uGlare.y * (1.0 - k);
  page.rgb += vec3(0.9, 0.95, 1.0) * g;
  diffuseColor *= page;
#endif
`);
  };
  return m;
}
// #endregion screen-shader

// #region room-light
/**
 * The page lights the room. Each lit material samples the page texture at a coarse mip level
 * (a 3 by 3 grid of average colours, worked out by the GPU's mipmaps, never read back) and
 * adds each cell as a small area light at its place on the panel.
 */
function litByScreen(material) {
  const u = {
    uScreenMap: { value: null }, uLod: { value: 8 }, uPower: { value: 16 },
    uO: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() },
  };
  material.userData.screenLight = u;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = `uniform sampler2D uScreenMap;\nuniform float uLod, uPower;\nuniform vec3 uO, uX, uY, uN;\n` + shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  {
    vec3 here = -vViewPosition;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
      vec2 cell = vec2((float(i) + 0.5) / 3.0, (float(j) + 0.5) / 3.0);
      vec3 c = textureLod(uScreenMap, cell, uLod).rgb;
      vec3 L = (uO + uX * cell.x + uY * cell.y) - here;
      float d2 = dot(L, L);
      L *= inversesqrt(d2);
      sum += c * max(dot(normal, L), 0.0) * max(dot(uN, -L), 0.0) / (0.15 + d2 * 6.0);
    }
    reflectedLight.directDiffuse += sum * diffuseColor.rgb * uPower / 9.0;
  }`);
  };
  lit.push(material);
  return material;
}

const _o = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _n = new THREE.Vector3();
function updateScreenLight() {
  // The panel's corners in view space (treated as flat for lighting).
  const toView = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, screen.matrixWorld);
  _o.set(-SCREEN.w / 2, -SCREEN.h / 2, 0).applyMatrix4(toView);
  _x.set(SCREEN.w / 2, -SCREEN.h / 2, 0).applyMatrix4(toView).sub(_o);
  _y.set(-SCREEN.w / 2, SCREEN.h / 2, 0).applyMatrix4(toView).sub(_o);
  _n.crossVectors(_x, _y).normalize();
  const lod = Math.max(0, Math.log2(Math.max(screenSurface.width, screenSurface.height, 1)) - 1.6);
  for (const m of lit) {
    const u = m.userData.screenLight;
    u.uScreenMap.value = screenSurface.texture;
    u.uO.value.copy(_o); u.uX.value.copy(_x); u.uY.value.copy(_y); u.uN.value.copy(_n);
    u.uLod.value = lod;
  }
  const su = screen.material.userData.uniforms;
  su.uTexSize.value.set(screenSurface.width || 1280, screenSurface.height || 720);
  // Glare from the window on the left: it slides across as the camera moves.
  su.uGlare.value.set(0.55 + (camera.position.x - 0.3) * 0.9 + state.yaw * 0.6, 0.07);
}
// #endregion room-light

// ------------------------------------------------------------------ the room

function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060a);
  camera = new THREE.PerspectiveCamera(50, 1, 0.01, 40);

  // Night: a faint blue from the window, and a little bounce, so the screen does the lighting.
  scene.add(new THREE.HemisphereLight(0x3a4870, 0x1a1410, 1.1));
  const moon = new THREE.DirectionalLight(0x7f98d0, 0.9);
  moon.position.set(-4, 3, 1);
  scene.add(moon);

  const plaster = canvasTexture(256, 256, (g, w, h) => {
    const r = rng(11); g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 170 + r() * 30; g.fillStyle = `rgba(${v},${v - 5},${v - 12},0.25)`; g.fillRect(r() * w, r() * h, 2, 2); }
  });
  plaster.wrapS = plaster.wrapT = THREE.RepeatWrapping;
  plaster.repeat.set(4, 3);
  const oak = canvasTexture(512, 256, (g, w, h) => {
    const r = rng(5); g.fillStyle = '#8a6a48'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(${90 + r() * 40},${60 + r() * 30},${35 + r() * 20},0.35)`; g.fillRect(0, y, w, 1 + r() * 2); }
    for (let i = 0; i < 12; i++) { g.strokeStyle = 'rgba(60,40,22,0.35)'; g.beginPath(); g.ellipse(r() * w, r() * h, 20 + r() * 50, 4 + r() * 6, 0, 0, Math.PI * 2); g.stroke(); }
  });
  oak.wrapS = oak.wrapT = THREE.RepeatWrapping;
  const wallMat = litByScreen(new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 }));
  const deskMat = litByScreen(new THREE.MeshStandardMaterial({ map: oak, roughness: 0.55 }));
  const floorMat = litByScreen(new THREE.MeshStandardMaterial({ color: 0x3a2e26, roughness: 0.8 }));
  const blackMat = litByScreen(new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.35, metalness: 0.3 }));
  const keyMat = litByScreen(new THREE.MeshStandardMaterial({ map: keyTexture(), roughness: 0.6 }));
  const mugMat = litByScreen(new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.3 }));
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.userData.noOcclude = true; scene.add(m); return m; };

  // Floor, back wall, and a left wall with a window cut out of it.
  box(6, 0.02, 6, floorMat, 0, -0.01, 0);
  box(6, 3, 0.05, wallMat, 0, 1.5, -0.93);
  const WX = -1.3, win = { z0: -0.75, z1: 0.35, y0: 0.95, y1: 1.85 };
  box(0.05, win.y0, 6, wallMat, WX, win.y0 / 2, 0);
  box(0.05, 3 - win.y1, 6, wallMat, WX, (3 + win.y1) / 2, 0);
  box(0.05, win.y1 - win.y0, win.z0 + 3, wallMat, WX, (win.y0 + win.y1) / 2, (win.z0 - 3) / 2);
  box(0.05, win.y1 - win.y0, 3 - win.z1, wallMat, WX, (win.y0 + win.y1) / 2, (3 + win.z1) / 2);
  // Outside: a city at night, far off.
  const city = canvasTexture(1024, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#0a1024'); sky.addColorStop(1, '#1f2a48');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const r = rng(23);
    for (let x = 0; x < w;) {
      const bw = 60 + r() * 120, bh = 140 + r() * 260;
      g.fillStyle = r() < 0.5 ? '#0b0f1c' : '#121828'; g.fillRect(x, h - bh, bw, bh);
      for (let wy = h - bh + 12; wy < h - 10; wy += 20) for (let wx = x + 8; wx < x + bw - 12; wx += 16) if (r() < 0.38) { g.fillStyle = r() < 0.7 ? '#f4c66a' : '#9fc4ff'; g.fillRect(wx, wy, 9, 12); }
      x += bw + 4;
    }
  });
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), new THREE.MeshBasicMaterial({ map: city }));
  outside.position.set(-7, 2.2, -0.2);
  outside.rotation.y = Math.PI / 2;
  outside.userData.noOcclude = true;
  scene.add(outside);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.6 });
  box(0.07, 0.04, win.z1 - win.z0, frameMat, WX + 0.01, (win.y0 + win.y1) / 2, (win.z0 + win.z1) / 2);

  // Desk, monitor, keyboard, mug.
  box(1.9, 0.04, 0.8, deskMat, 0, 0.74, -0.5);
  for (const x of [-0.9, 0.9]) box(0.04, 0.74, 0.74, deskMat, x, 0.37, -0.5);
  box(0.66, 0.39, 0.03, blackMat, 0, 1.08, -0.655);
  box(0.05, 0.3, 0.04, blackMat, 0, 0.9, -0.7);
  box(0.24, 0.015, 0.16, blackMat, 0, 0.765, -0.68);
  box(0.44, 0.02, 0.14, keyMat, 0, 0.77, -0.27);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.1, 24), mugMat);
  mug.position.set(0.48, 0.81, -0.33);
  mug.userData.noOcclude = true;
  scene.add(mug);

  // #region surfaces
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  screen = new THREE.Mesh(curvedPanel(), screenMaterial());
  screen.position.copy(SCREEN.center);
  scene.add(screen);
  // The curve has no single matrix, so the page's hit box follows the pointer ('mesh').
  screenSurface = surfaces.add(pageEl, screen, { hit: 'mesh' });
  // Its reflection in the window: the same texture on a mirrored copy of the panel, outside
  // the glass, added faintly over the city. It is a mesh, not a surface, so it takes no input.
  reflection = new THREE.Mesh(screen.geometry, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  // Mirrored across the window's plane (x = WX): same height and depth, flipped left to right.
  reflection.position.set(2 * WX - SCREEN.center.x, SCREEN.center.y, SCREEN.center.z);
  reflection.scale.set(-1, 1, 1);
  reflection.material.map = screenSurface.texture;
  reflection.userData.noOcclude = true;
  scene.add(reflection);
  // #endregion surfaces

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    fallback.append(pageEl);
    hud.textContent = 'The WebGL context was lost. The page from the monitor is shown below.';
  });
}

function keyTexture() {
  return canvasTexture(512, 160, (g, w, h) => {
    g.fillStyle = '#1b1c1f'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 5; row++) for (let i = 0; i < 15; i++) {
      g.fillStyle = '#2b2d31'; g.fillRect(6 + i * 33.5, 6 + row * 30, 29, 26);
    }
    g.fillStyle = '#2b2d31'; g.fillRect(120, 6 + 4 * 30, 230, 26);
  });
}

// ------------------------------------------------------------------ camera

const FAR = { pos: new THREE.Vector3(0.55, 1.32, 0.75), look: new THREE.Vector3(-0.12, 1.0, -0.62) };
function placeCamera() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (w && h && (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio()))) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const portrait = w / h < 1;
  const far = FAR.pos.clone();
  if (portrait) far.add(new THREE.Vector3(0.05, 0.05, 0.35)); // stand back on a narrow screen
  // Lean in: ease from the room to a few centimetres in front of the middle of the panel.
  const t = state.lean, e = t * t * (3 - 2 * t);
  const near = SCREEN.center.clone().add(new THREE.Vector3(0.06, 0.04, 0.07 + (portrait ? 0.02 : 0)));
  camera.position.lerpVectors(far, near, e);
  const look = FAR.look.clone().lerp(SCREEN.center.clone().add(new THREE.Vector3(0, 0, -0.1)), Math.min(1, e * 1.4));
  camera.lookAt(look);
  camera.rotateY(state.yaw * (1 - e));
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  state.drag = { x: e.clientX, yaw: state.yaw, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!state.drag || e.pointerId !== state.drag.id) return;
  state.yaw = THREE.MathUtils.clamp(state.drag.yaw - (e.clientX - state.drag.x) * 0.003, -0.45, 0.45);
});
canvas.addEventListener('pointerup', () => (state.drag = null));
canvas.addEventListener('pointercancel', () => (state.drag = null));
leanIn.addEventListener('input', () => { state.lean = leanIn.value / 100; $('lean-out').value = leanIn.value < 70 ? 'room' : leanIn.value < 95 ? 'desk' : 'subpixels'; });

// ------------------------------------------------------------------ the page on the monitor

// #region page
const TRACKS = {
  harbour: { art: 'linear-gradient(135deg,#0b3b5c,#1fa2c9 60%,#9de7ff)', bg: '#07131c', fg: '#d8f2ff' },
  ember: { art: 'linear-gradient(135deg,#5a0f0f,#e0502a 55%,#ffd27a)', bg: '#1c0a06', fg: '#ffe3d2' },
  moss: { art: 'linear-gradient(135deg,#0f2e14,#3fae4f 60%,#d7ffb0)', bg: '#08150a', fg: '#e0ffd8' },
  violet: { art: 'linear-gradient(135deg,#2a0f4a,#9a4fe0 60%,#ffc6ff)', bg: '#13071f', fg: '#f3e0ff' },
};
pageEl.addEventListener('click', (e) => {
  const t = e.target.closest('[data-track]');
  if (t) {
    const k = TRACKS[t.dataset.track];
    pageEl.style.setProperty('--art', k.art);
    pageEl.style.setProperty('--bg', k.bg);
    pageEl.style.setProperty('--fg', k.fg);
    pageEl.querySelectorAll('[data-track]').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
    $('now').textContent = t.textContent;
  }
  const m = e.target.closest('[data-mode]');
  if (m) {
    pageEl.dataset.mode = m.dataset.mode;
    pageEl.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b === m)));
  }
});
// #endregion page

// ------------------------------------------------------------------ loop

function frame() {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  placeCamera();
  scene.updateMatrixWorld();
  updateScreenLight();
  surfaces.update();
  renderer.render(scene, camera);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) state.raf = requestAnimationFrame(frame); }

if (!html3d.paint || !html3d.webgl) {
  fallback.hidden = false;
  fallback.append(pageEl);
  hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the page from the monitor is shown below.';
} else {
  buildScene();
  new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '100px' }).observe(stageEl);
  start();
  hud.textContent = 'Use the page on the monitor. Slide to lean in.';
}

window.__room = {
  state, curvePoint,
  get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; }, get screen() { return screen; },
  get surfaces() { return surfaces; }, get screenSurface() { return screenSurface; }, get reflection() { return reflection; },
  render() { placeCamera(); scene.updateMatrixWorld(); updateScreenLight(); surfaces.update(); renderer.render(scene, camera); },
  frames: (n = 3) => new Promise((r) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? r() : setTimeout(t, 16)); t(); }),
};

runTests($('tests'), checks());
