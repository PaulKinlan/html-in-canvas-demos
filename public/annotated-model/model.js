import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { checks } from '/annotated-model/checks.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('am-stage');
const viewport = $('am-viewport');
const canvas = $('am-canvas');
const hud = $('am-hud');
const explodeIn = $('explode');
const spinIn = $('spin');
const fallback = $('am-fallback');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
if (reduced.matches) spinIn.checked = false;

const state = { explode: 0, turn: 0.6, tilt: 0.18, drag: null, idleAt: performance.now() + 6000, raf: 0, last: 0, onScreen: true, lost: false, frames: 0, doorOpen: 0, doorTarget: 0, lever: 0 };
let renderer, scene, camera, surfaces, turntable, model;
const parts = {}; // name -> { mesh(es) group, home, dir }
const pins = []; // { card, part, anchor, mesh, surface, line }

// ------------------------------------------------------------------ the model

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// #region parts
/**
 * A rangefinder camera made of named parts. Each part has a direction it moves in when
 * the model explodes. A model from an image-to-3D service arrives as one fused mesh;
 * this one is built in code the way a part-aware generator returns it: one mesh per part.
 */
function buildCamera() {
  const root = new THREE.Group();
  const leather = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#1b1a19'; g.fillRect(0, 0, w, h);
    let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) { const v = 20 + r() * 26; g.fillStyle = `rgb(${v},${v - 2},${v - 4})`; g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3); }
  });
  leather.wrapS = leather.wrapT = THREE.RepeatWrapping;
  leather.repeat.set(3, 2);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dadf, metalness: 1, roughness: 0.22 });
  const black = new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.4, roughness: 0.45 });
  const skin = new THREE.MeshStandardMaterial({ map: leather, roughness: 0.9, color: 0x9a9a9a });

  const add = (name, dir, ...meshes) => {
    const g = new THREE.Group();
    for (const m of meshes) g.add(m);
    root.add(g);
    parts[name] = { group: g, dir: new THREE.Vector3(...dir) };
    return g;
  };
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

  add('body', [0, 0, 0], mesh(new THREE.BoxGeometry(1.6, 0.72, 0.46), skin, 0, -0.06, 0),
    mesh(new THREE.BoxGeometry(1.62, 0.06, 0.48), chrome, 0, -0.43, 0));
  add('top', [0, 0.55, 0], mesh(new THREE.BoxGeometry(1.62, 0.2, 0.48), chrome, 0, 0.4, 0));
  add('finder', [0, 1.05, 0.25], mesh(new THREE.BoxGeometry(0.56, 0.2, 0.4), chrome, -0.25, 0.6, 0.02),
    mesh(new THREE.BoxGeometry(0.2, 0.12, 0.02), new THREE.MeshStandardMaterial({ color: 0x223344, metalness: 0.9, roughness: 0.05 }), -0.38, 0.6, 0.23));
  const dial = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 32), chrome, 0.5, 0.545, 0);
  const marks = mesh(new THREE.BoxGeometry(0.02, 0.012, 0.11), black, 0, 0.05, 0.05);
  dial.add(marks);
  add('shutter', [0.35, 1.2, 0], dial, mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 16), black, 0.24, 0.53, 0.05));
  parts.shutter.dial = dial;
  const lever = new THREE.Group();
  lever.position.set(-0.62, 0.53, 0);
  lever.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20), chrome), mesh(new THREE.BoxGeometry(0.32, 0.025, 0.05), chrome, 0.14, 0.02, 0.08));
  add('advance', [-0.55, 1.1, 0], lever);
  parts.advance.lever = lever;
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x0c1220, metalness: 0.95, roughness: 0.04, emissive: 0x081028 });
  const barrel = mesh(new THREE.CylinderGeometry(0.33, 0.35, 0.3, 48), black, 0.18, -0.04, 0.38);
  barrel.rotation.x = Math.PI / 2;
  const glass = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 48), lensMat, 0.18, -0.04, 0.66);
  glass.rotation.x = Math.PI / 2;
  const lip = mesh(new THREE.TorusGeometry(0.29, 0.025, 12, 48), chrome, 0.18, -0.04, 0.66);
  add('lens', [0, 0, 1.25], barrel, glass, lip);
  // The focus ring's band is an open cylinder whose texture is an HTML element.
  const band = mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.14, 64, 1, true), new THREE.MeshBasicMaterial({ toneMapped: false }), 0.18, -0.04, 0.5);
  band.rotation.x = Math.PI / 2;
  band.rotation.y = -Math.PI / 2;
  add('ring', [0, 0, 1.75], band);
  parts.ring.band = band;
  const door = new THREE.Group();
  door.position.set(-0.79, -0.06, -0.24);
  door.add(mesh(new THREE.BoxGeometry(1.56, 0.7, 0.04), skin, 0.78, 0, -0.02));
  add('back', [0, 0, -1.2], door);
  parts.back.door = door;
  // The nameplate on the top plate is an HTML element too.
  const plate = mesh(new THREE.PlaneGeometry(0.62, 0.13), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true }), 0.25, 0.41, 0.242);
  parts.top.group.add(plate);
  parts.top.plate = plate;

  for (const p of Object.values(parts)) p.home = p.group.position.clone();
  return root;
}

function explodeParts(k) {
  for (const p of Object.values(parts)) p.group.position.copy(p.home).addScaledVector(p.dir, k * 0.55);
}
// #endregion parts

// ------------------------------------------------------------------ scene

function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9e6df);
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);

  // A studio: a soft key, a cool rim, and a gradient environment so the chrome has something to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; void main(){ float y = normalize(p).y; vec3 c = mix(vec3(0.35,0.33,0.3), vec3(1.4,1.35,1.3), smoothstep(-0.2,0.6,y)); c += vec3(2.5) * smoothstep(0.96,1.0, dot(normalize(p), normalize(vec3(0.6,0.7,0.4)))); gl_FragColor = vec4(c,1.); }',
  }));
  envScene.add(sky);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(2, 3, 3);
  scene.add(key);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 0.5));

  turntable = new THREE.Group();
  scene.add(turntable);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.08, 64), new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: 0.6 }));
  disc.position.y = -0.54;
  disc.userData.noOcclude = true;
  turntable.add(disc);
  model = buildCamera();
  turntable.add(model);
  // The cards are drawn over the model, so the model never hides one from the hit test either.
  model.traverse((o) => { o.userData.noOcclude = true; });

  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  surfaces.add($('engraving'), parts.ring.band, { hit: 'none' });
  surfaces.add($('nameplate'), parts.top.plate, { hit: 'none' });
  for (const card of document.querySelectorAll('#am-canvas .pin')) pin(card);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    for (const p of pins) fallback.append(p.card);
    hud.textContent = 'The WebGL context was lost. The cards are shown as plain HTML below.';
  });
}

// #region pins
/** Pin a card to a part: a camera-facing plane, offset outwards, joined to the part by a line. */
function pin(card) {
  const part = parts[card.dataset.part];
  const anchor = new THREE.Vector3(...card.dataset.anchor.split(',').map(Number));
  // Cards are drawn over the model (no depth test): a card half sunk into the lens can't be read.
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthTest: false }));
  mesh.renderOrder = 10;
  scene.add(mesh);
  const surface = surfaces.add(card, mesh, { hit: 'planar' });
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x9b3412, transparent: true }));
  line.userData.noOcclude = true;
  scene.add(line);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), new THREE.MeshBasicMaterial({ color: 0x9b3412 }));
  dot.userData.noOcclude = true;
  scene.add(dot);
  pins.push({ card, part, anchor, mesh, surface, line, dot, facing: true, out: Number(card.dataset.out ?? 0.75), lift: Number(card.dataset.lift ?? 0) });
}

const _a = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
function placePins() {
  const width = view.cardWidth;
  for (const p of pins) {
    // The anchor in world space, wherever the part has moved to.
    _a.copy(p.anchor).applyMatrix4(p.part.group.matrixWorld);
    // Out from the model's axis, along the anchor's direction, then up or down a little.
    _d.set(_a.x, 0, _a.z);
    if (_d.lengthSq() < 1e-4) _d.set(0, 0, 1);
    _d.normalize();
    // Is the part turned away from us? Then its card is dimmed and takes no input.
    const toCam = new THREE.Vector3(camera.position.x, 0, camera.position.z).normalize();
    const f = _d.dot(toCam);
    const facing = p.facing ? f > -0.6 : f > -0.45; // a little hysteresis
    if (facing !== p.facing) {
      p.facing = facing;
      p.surface.hit = facing ? 'planar' : 'none';
      p.card.inert = !facing;
      p.mesh.material.opacity = facing ? 1 : 0.3;
      p.line.material.opacity = facing ? 1 : 0.3;
    }
    _c.copy(_a).addScaledVector(_d, p.out * view.spread);
    _c.y += p.lift;
    const aspect = (p.card.offsetHeight || 100) / (p.card.offsetWidth || 200);
    keepOnScreen(_c, width, width * aspect);
    p.mesh.position.copy(_c);
    p.mesh.quaternion.copy(camera.quaternion);
    p.mesh.scale.set(width, width * aspect, 1);
    // The line runs to the card's nearer side edge.
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const toAnchor = _a.clone().sub(_c).dot(side) > 0 ? 1 : -1;
    const end = _c.clone().addScaledVector(side, toAnchor * width / 2);
    p.line.geometry.setFromPoints([_a.clone(), end]);
    p.dot.position.copy(_a);
  }
}
/** Slide a card's centre so the whole card stays inside the view, at the same depth. */
function keepOnScreen(c, w, h) {
  const ndc = c.clone().project(camera);
  const right = c.clone().addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), w / 2).project(camera);
  const up = c.clone().addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), h / 2).project(camera);
  const hx = Math.abs(right.x - ndc.x) + 0.02, hy = Math.abs(up.y - ndc.y) + 0.03;
  ndc.x = THREE.MathUtils.clamp(ndc.x, -1 + hx, 1 - hx);
  ndc.y = THREE.MathUtils.clamp(ndc.y, -1 + hy + 0.08, 1 - hy);
  c.copy(ndc.unproject(camera));
}
// #endregion pins

// ------------------------------------------------------------------ layout and input

const view = { w: 0, h: 0, cardWidth: 0.8, spread: 1 };
function layout() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h || !renderer) return;
  if (w !== view.w || h !== view.h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  view.w = w; view.h = h;
  const portrait = w / h < 1;
  const dist = portrait ? 6.8 : 5.6;
  camera.position.set(0, 0.25 + dist * Math.sin(state.tilt), dist * Math.cos(state.tilt));
  camera.lookAt(0, portrait ? 0.3 : 0.05, 0);
  // A card about 190 CSS px wide on screen, whatever the screen.
  const wpp = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h;
  view.cardWidth = Math.min(200, w * 0.4) * wpp;
  view.spread = portrait ? 0.7 : 1.15;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return; // a press on a card is the card's
  state.drag = { x: e.clientX, y: e.clientY, turn: state.turn, tilt: state.tilt, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!state.drag || e.pointerId !== state.drag.id) return;
  state.turn = state.drag.turn + (e.clientX - state.drag.x) * 0.012;
  state.tilt = THREE.MathUtils.clamp(state.drag.tilt + (e.clientY - state.drag.y) * 0.004, -0.1, 0.7);
  state.idleAt = performance.now() + 2500;
});
const endDrag = () => { state.drag = null; state.idleAt = performance.now() + 2500; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
explodeIn.addEventListener('input', () => { state.explode = explodeIn.value / 100; });

// #region card-actions
// What the cards do to the model. The engraving and the nameplate are drawable elements
// too, so changing their text is all it takes: the next paint uploads the new texture.
$('am-canvas').addEventListener('input', (e) => {
  if (e.target.name === 'engrave') $('engraving').querySelector('span').textContent = e.target.value || ' ';
  if (e.target.name === 'name') $('nameplate').textContent = e.target.value || ' ';
});
const SPEEDS = ['1', '1/2', '1/4', '1/8', '1/15', '1/30', '1/60', '1/125', '1/250', '1/500', '1/1000'];
$('am-canvas').addEventListener('change', (e) => {
  if (e.target.name === 'speed') parts.shutter.dial.rotation.y = -SPEEDS.indexOf(e.target.value) * (Math.PI * 2 / SPEEDS.length);
});
$('am-canvas').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  if (b.dataset.act === 'door') {
    state.doorTarget = state.doorTarget ? 0 : 1;
    b.textContent = state.doorTarget ? 'Close the back' : 'Open the back';
    b.setAttribute('aria-pressed', String(!!state.doorTarget));
  }
  if (b.dataset.act === 'wind') {
    const out = b.form.elements.namedItem('frame');
    const n = Math.min(36, Number(out.value) + 1);
    out.value = String(n);
    state.lever = 1;
    if (n === 36) b.disabled = true;
  }
});
// #endregion card-actions

// ------------------------------------------------------------------ frame loop

function frame(now) {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  const dt = Math.min(0.05, (now - state.last) / 1000 || 0.016);
  state.last = now;
  if (spinIn.checked && !state.drag && now > state.idleAt && !state.frozen) state.turn += dt * 0.25;
  turntable.rotation.y = state.turn;
  layout();
  explodeParts(state.explode);
  state.doorOpen += (state.doorTarget - state.doorOpen) * Math.min(1, dt * 6);
  parts.back.door.rotation.y = -state.doorOpen * 1.6;
  state.lever = Math.max(0, state.lever - dt * 3);
  parts.advance.lever.rotation.y = -Math.sin(state.lever * Math.PI) * 0.9;
  scene.updateMatrixWorld();
  placePins();
  surfaces.update();
  renderer.render(scene, camera);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) { state.last = performance.now(); state.raf = requestAnimationFrame(frame); } }

if (!html3d.paint || !html3d.webgl) {
  fallback.hidden = false;
  for (const c of document.querySelectorAll('#am-canvas .pin')) fallback.append(c);
  hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the cards are plain HTML below.';
} else {
  buildScene();
  new ResizeObserver(() => layout()).observe(viewport);
  new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '100px' }).observe(stageEl);
  start();
  hud.textContent = 'Drag to turn. Type in a card.';
}

/** For the live checks, which run in a hidden copy of this page. */
window.__model = {
  state, pins, parts,
  get surfaces() { return surfaces; }, get camera() { return camera; }, get canvas() { return canvas; },
  pose(turn, explode = 0) { state.frozen = true; state.turn = turn; state.explode = explode; },
  frames: (n = 3) => new Promise((r) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? r() : setTimeout(t, 16)); t(); }),
};

runTests($('tests'), checks());
