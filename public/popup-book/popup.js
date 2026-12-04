import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3dSupport } from '/lib/html3d.js';
import { banner, runTests, nextPaint, stillDrawn } from '/shared/support.js';

banner();

const DEG = Math.PI / 180;
const S = 160; // CSS px of element per world unit, for every page and cutout
const PAGE_W = 1.9; // spine to fore-edge
const PAGE_D = 2.6; // length of the spine
const REST_ANGLE = 72;
const CLEAR = 0.94; // a cutout's top stays at 94% of the open angle, just under the turning page

const stageEl = document.getElementById('book-stage');
const viewportEl = document.getElementById('book-viewport');
const canvas = document.getElementById('book-canvas');
const tray = document.getElementById('book-plain');
const hudEl = document.getElementById('book-hud');
const angleInput = document.getElementById('open-angle');
const angleOut = document.getElementById('open-angle-out');
const replayBtn = document.getElementById('btn-replay');
const reducedChk = document.getElementById('chk-reduced');
const testsBody = document.getElementById('tests');

const storyLine = document.getElementById('story-line');
const nextLineBtn = document.getElementById('btn-next-line');
const wallParty = document.getElementById('wall-party');
const isleDetails = document.getElementById('isle-details');
const isleGate = document.getElementById('isle-gate');
const dangoOut = document.getElementById('dango-count');
const shareBtn = document.getElementById('btn-share');
const friendBtns = Array.from(document.querySelectorAll('.friend'));

const PAGES = {
  wall: { key: 'wall', el: document.getElementById('page-wall'), w: PAGE_D, h: PAGE_W },
  floor: { key: 'floor', el: document.getElementById('page-floor'), w: PAGE_D, h: PAGE_W },
};
// d: hinge distance from the spine, h: height, w: width along the spine, z: centre along the spine.
const CUTS = [
  { key: 'isle', el: document.getElementById('cut-isle'), d: 0.42, h: 0.95, w: 2.2, z: 0 },
  { key: 'hero', el: document.getElementById('cut-hero'), d: 0.85, h: 0.8, w: 1.1, z: 0.66 },
  { key: 'friends', el: document.getElementById('cut-friends'), d: 1.3, h: 0.5, w: 1.2, z: -0.62 },
];
const ALL = [PAGES.wall, PAGES.floor, ...CUTS];

const STORY = [
  'An old woman washing clothes in the river found a giant peach drifting by.',
  'Inside the peach was a baby boy, and she named him Momotarō.',
  'Grown strong, Momotarō packed three kibi dango and set out for Onigashima.',
  'A dog, a monkey and a pheasant each joined him for one dumpling.',
  'Together they sailed to the island, and the ogres gave back what they stole.',
];

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

const state = {
  ready: false,
  lost: false,
  onScreen: true,
  hold: false,
  target: REST_ANGLE,
  shown: REST_ANGLE,
  anim: null, // { from, to, t0, dur }: a time-based tween of the open angle
  rafId: 0,
  renderer: null,
  scene: null,
  camera: null,
  surfaces: null,
  wallPivot: null,
  dragging: false,
  lastX: 0,
  lastY: 0,
};
const view = { yaw: 0, pitch: 0.5, dist: 6, target: new THREE.Vector3(0.75, 0.5, 0) };

// ---- Story and party state, all inside the cutouts' own DOM ----
const party = { dango: 3, line: 2, joined: { dog: false, monkey: false, pheasant: false } };

function renderParty() {
  const names = Object.keys(party.joined).filter((k) => party.joined[k]);
  dangoOut.textContent = String(party.dango);
  for (const b of friendBtns) b.setAttribute('aria-pressed', String(party.joined[b.dataset.friend]));
  const full = names.length === 3;
  shareBtn.textContent = full ? 'Set sail' : party.dango ? 'Share a dango' : 'No dango left';
  wallParty.textContent = `Party: Momotarō${names.length ? ' + ' + names.join(', ') : ''}`;
  isleGate.textContent = full ? 'Gate: the party is ready' : `Gate: closed (${names.length}/3)`;
  storyLine.textContent = STORY[party.line];
}

function resetParty() {
  party.dango = 3;
  party.line = 2;
  for (const k of Object.keys(party.joined)) party.joined[k] = false;
  isleDetails.open = false;
  renderParty();
}

shareBtn.addEventListener('click', () => {
  const next = Object.keys(party.joined).find((k) => !party.joined[k]);
  if (next && party.dango > 0) {
    party.joined[next] = true;
    party.dango--;
    party.line = 3;
  } else if (!next) {
    party.line = 4;
    isleDetails.open = true;
  }
  renderParty();
});
for (const b of friendBtns) {
  b.addEventListener('click', () => {
    const k = b.dataset.friend;
    if (party.joined[k]) { party.joined[k] = false; party.dango++; }
    else if (party.dango > 0) { party.joined[k] = true; party.dango--; party.line = 3; }
    renderParty();
  });
}
nextLineBtn.addEventListener('click', () => {
  party.line = (party.line + 1) % STORY.length;
  renderParty();
});

// #region fold
/**
 * Raise angle (degrees, 0 flat to 90 upright) of a cutout hinged at distance d from the spine
 * with height h, for a book open at openDeg. The cutout's top edge is held on the ray at
 * CLEAR * openDeg, just under the turning page: the far crossing of that ray with the circle
 * the top edge swings on (centre d, radius h) gives where the top edge is.
 */
function foldAngle(cut, openDeg) {
  const beta = Math.max(0, openDeg) * CLEAR * DEG;
  const { d, h } = cut;
  if (beta >= Math.atan2(h, d)) return 90;
  const sb = Math.sin(beta), cb = Math.cos(beta);
  const t = d * cb + Math.sqrt(Math.max(0, h * h - d * d * sb * sb));
  const a = Math.atan2(t * sb, t * cb - d) / DEG;
  return Math.min(90, Math.max(0, a));
}

/** Angle from the spine to the top edge of a cutout raised by alphaDeg. Must stay under the page. */
function topAngle(cut, alphaDeg) {
  const a = alphaDeg * DEG;
  return Math.atan2(cut.h * Math.sin(a), cut.d + cut.h * Math.cos(a)) / DEG;
}
// #endregion fold

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function orient(mesh, a, b, c) {
  // Plane width along a, height (texture up) along b, face normal along c.
  mesh.setRotationFromMatrix(new THREE.Matrix4().makeBasis(a, b, c));
}
function faceMaterial(cutout) {
  return new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.FrontSide,
    toneMapped: false,
    alphaTest: cutout ? 0.5 : 0,
  });
}
function boardMaterials(top, side) {
  const t = new THREE.MeshBasicMaterial({ color: top, toneMapped: false });
  const s = new THREE.MeshBasicMaterial({ color: side, toneMapped: false });
  return [s, s, t, t, s, s];
}

const LIGHT = V(0.55, 0.8, 0.3).normalize();
const _n = new THREE.Vector3();
function shade(mesh, lo = 0.8) {
  _n.set(0, 0, 1).transformDirection(mesh.matrixWorld);
  mesh.material.color.setScalar(lo + (1 - lo) * Math.max(0, _n.dot(LIGHT)));
}

function pixelRatio() {
  return Math.min(window.devicePixelRatio || 1, 2);
}

function placeCamera(yawExtra = 0) {
  const cam = state.camera;
  const y = view.yaw + yawExtra, p = view.pitch, t = view.target;
  cam.position.set(
    t.x + view.dist * Math.cos(p) * Math.cos(y),
    t.y + view.dist * Math.sin(p),
    t.z - view.dist * Math.cos(p) * Math.sin(y)
  );
  cam.lookAt(t);
  cam.updateMatrixWorld();
}

function fitPoints() {
  const pts = [];
  const r = REST_ANGLE * DEG;
  for (const s of [-1, 1]) {
    const z = (s * PAGE_D) / 2;
    pts.push(V(0, 0, z), V(PAGE_W, 0, z), V(PAGE_W * Math.cos(r), PAGE_W * Math.sin(r), z));
  }
  for (const c of CUTS) for (const s of [-1, 1]) pts.push(V(c.d, c.h, c.z + (s * c.w) / 2));
  return pts;
}

function extent(pts) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const v = new THREE.Vector3();
  for (const p of pts) {
    v.copy(p).project(state.camera);
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x);
    y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
  }
  return { half: Math.max((x1 - x0) / 2, (y1 - y0) / 2), midX: (x0 + x1) / 2, midY: (y0 + y1) / 2 };
}

/** Distance and target so the book open at the resting angle fills the canvas. */
function fitCamera() {
  const pts = fitPoints();
  view.target.set(0.75, 0.5, 0);
  for (let pass = 0; pass < 4; pass++) {
    let lo = 1.5, hi = 40;
    for (let i = 0; i < 26; i++) {
      view.dist = (lo + hi) / 2;
      placeCamera();
      if (extent(pts).half > 0.88) lo = view.dist; else hi = view.dist;
    }
    view.dist = hi;
    placeCamera();
    const e = extent(pts);
    const up = V(0, 1, 0).applyQuaternion(state.camera.quaternion);
    const right = V(1, 0, 0).applyQuaternion(state.camera.quaternion);
    const halfH = Math.tan((state.camera.fov * DEG) / 2) * view.dist;
    view.target.addScaledVector(up, e.midY * halfH).addScaledVector(right, e.midX * halfH * state.camera.aspect);
  }
}

function updatePose() {
  const th = state.shown;
  state.wallPivot.rotation.z = th * DEG;
  for (const c of CUTS) {
    c.alpha = foldAngle(c, th);
    c.hinge.rotation.z = c.alpha * DEG;
  }
  placeCamera();
  state.scene.updateMatrixWorld();
  for (const s of ALL) shade(s.mesh);
  for (const c of CUTS) shade(c.back, 0.7);
}

function renderOnce() {
  if (!state.ready || state.lost) return;
  updatePose();
  state.surfaces.update();
  state.renderer.render(state.scene, state.camera);
  hudEl.textContent = `open ${state.shown.toFixed(0)}° · island ${CUTS[0].alpha.toFixed(0)}° · Momotarō ${CUTS[1].alpha.toFixed(0)}° · friends ${CUTS[2].alpha.toFixed(0)}°`;
}

// The loop only runs while the open angle is moving. A tween is timed by the clock, not by frames,
// so a slow device finishes it on time; once the book settles nothing is drawn until something changes.
function startLoop() {
  if (state.rafId || !state.ready || !state.anim || isReduced() || state.hold || !state.onScreen) return;
  const tick = (now) => {
    state.rafId = 0;
    const a = state.anim;
    if (!a || !state.ready || state.lost || !state.onScreen || isReduced() || state.hold) return;
    const t = Math.min(1, Math.max(0, (now - a.t0) / a.dur));
    state.shown = a.from + (a.to - a.from) * (1 - (1 - t) ** 3);
    if (t >= 1) { state.shown = a.to; state.anim = null; }
    renderOnce();
    if (state.anim) state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function animateTo(deg, ms) {
  state.anim = { from: state.shown, to: deg, t0: performance.now(), dur: ms };
  startLoop();
}

function stopLoop() {
  if (state.rafId) cancelAnimationFrame(state.rafId);
  state.rafId = 0;
}

function sizeRenderer() {
  const w = viewportEl.clientWidth || 380;
  const h = viewportEl.clientHeight || 440;
  state.renderer.setPixelRatio(pixelRatio());
  state.renderer.setSize(w, h, false);
  state.camera.aspect = w / h;
  state.camera.updateProjectionMatrix();
  fitCamera();
}

// #region surfaces
function initScene() {
  const hasAPI = html3dSupport.paint && html3dSupport.webgl;
  if (!hasAPI) {
    viewportEl.hidden = true;
    hudEl.textContent = 'HTML-in-canvas WebGL API unavailable; showing the plain HTML spread.';
    return;
  }
  installThreeShims();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  const surfaces = new HTMLSurfaces(renderer, camera, { scene });
  Object.assign(state, { renderer, scene, camera, surfaces });

  // Book boards: the floor page lies on one, the story page turns with the other.
  const boardGeo = new THREE.BoxGeometry(PAGE_W + 0.08, 0.04, PAGE_D + 0.12);
  const floorBoard = new THREE.Mesh(boardGeo, boardMaterials(0x7c2d24, 0x4a1a14));
  floorBoard.position.set(PAGE_W / 2 + 0.02, -0.022, 0);
  scene.add(floorBoard);
  const wallPivot = new THREE.Group();
  wallPivot.position.set(0, 0.006, 0);
  scene.add(wallPivot);
  const wallBoard = new THREE.Mesh(boardGeo, boardMaterials(0x8a3328, 0x4a1a14));
  wallBoard.position.set(PAGE_W / 2 + 0.02, 0.022, 0);
  wallPivot.add(wallBoard);
  state.wallPivot = wallPivot;

  // Pages: the story page turns about the spine (the z axis), the floor page stays flat.
  const pageGeo = new THREE.PlaneGeometry(PAGE_D, PAGE_W);
  const wallMesh = new THREE.Mesh(pageGeo, faceMaterial(false));
  orient(wallMesh, V(0, 0, -1), V(1, 0, 0), V(0, -1, 0));
  wallMesh.position.set(PAGE_W / 2, 0, 0);
  wallPivot.add(wallMesh);
  const floorMesh = new THREE.Mesh(pageGeo, faceMaterial(false));
  orient(floorMesh, V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0));
  floorMesh.position.set(PAGE_W / 2, 0, 0);
  scene.add(floorMesh);
  PAGES.wall.mesh = wallMesh;
  PAGES.floor.mesh = floorMesh;
  PAGES.wall.surface = surfaces.add(PAGES.wall.el, wallMesh, { hit: 'planar' });
  PAGES.floor.surface = surfaces.add(PAGES.floor.el, floorMesh, { hit: 'planar' });

  // Cutouts: a hinge on the floor page at distance d from the spine. Raising the hinge by alpha
  // turns the cutout from lying face down (pointing away from the spine) to standing upright.
  CUTS.forEach((cut, i) => {
    const hinge = new THREE.Group();
    hinge.position.set(cut.d, 0.0015 * (i + 1), cut.z);
    scene.add(hinge);
    const geo = new THREE.PlaneGeometry(cut.w, cut.h);
    const face = new THREE.Mesh(geo, faceMaterial(true));
    orient(face, V(0, 0, -1), V(1, 0, 0), V(0, -1, 0));
    face.position.set(cut.h / 2, 0, 0);
    hinge.add(face);
    // The unprinted back of the card: the same silhouette, darker, never in the way of a hit.
    const back = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x9c8f7c, side: THREE.BackSide, alphaTest: 0.5, toneMapped: false }));
    back.userData.noOcclude = true;
    back.quaternion.copy(face.quaternion);
    back.position.copy(face.position);
    hinge.add(back);
    // Added back to front, so where two cutouts overlap the nearer one is later in the canvas.
    cut.surface = surfaces.add(cut.el, face, { hit: 'planar' });
    back.material.map = cut.surface.texture;
    Object.assign(cut, { hinge, mesh: face, back, alpha: 0 });
  });
  tray.hidden = true;
  state.ready = true;

  sizeRenderer();
  renderOnce();

  // Textures arrive on paint: draw once more when the loop is not running.
  canvas.addEventListener('paint', () => {
    if (!state.rafId) requestAnimationFrame(() => renderOnce());
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    stopLoop();
    tray.hidden = false;
    for (const s of ALL) tray.append(s.el);
    hudEl.textContent = 'WebGL context lost; the spread is back as plain HTML below.';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    state.lost = false;
    for (const s of ALL) canvas.append(s.el);
    tray.hidden = true;
    surfaces.invalidate();
    renderOnce();
    startLoop();
  });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (!viewportEl.clientWidth || !viewportEl.clientHeight) return;
      sizeRenderer();
      renderOnce();
    }).observe(viewportEl);
  }
}
// #endregion surfaces

function setAngle(v, { snap = false } = {}) {
  state.target = Math.max(0, Math.min(180, Number(v)));
  angleInput.value = String(state.target);
  angleOut.textContent = `${state.target.toFixed(0)}°`;
  if (snap || isReduced() || state.hold) {
    state.anim = null;
    state.shown = state.target;
    renderOnce();
  } else {
    animateTo(state.target, 180);
  }
}

angleInput.addEventListener('input', () => setAngle(angleInput.value));
replayBtn.addEventListener('click', () => {
  if (isReduced()) { setAngle(REST_ANGLE, { snap: true }); return; }
  setAngle(REST_ANGLE, { snap: true });
  state.shown = 0;
  animateTo(REST_ANGLE, 1100);
});
const onReducedChange = () => {
  if (isReduced()) {
    stopLoop();
    state.anim = null;
    state.shown = state.target;
    renderOnce();
  }
};
reducedChk.addEventListener('change', onReducedChange);
// /shared/learn.js shows the reduced motion notice once the build lists this page. Until then (or
// if it is missing) the page shows its own note, and removes it as soon as the shared one appears.
function syncMotionNote() {
  const shared = document.querySelector('.motion-warn:not([data-page-note])');
  let mine = document.querySelector('.motion-warn[data-page-note]');
  if (reducedQuery.matches && !shared) {
    if (mine) return;
    mine = document.createElement('p');
    mine.className = 'motion-warn';
    mine.dataset.pageNote = '';
    mine.setAttribute('role', 'note');
    const b = document.createElement('b');
    b.textContent = 'Reduced motion is on. ';
    mine.append(b, document.querySelector('meta[name="reduced-motion-note"]')?.content ?? '');
    stageEl.before(mine);
  } else {
    mine?.remove();
  }
}
if (typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => {
    if (document.querySelector('.motion-warn:not([data-page-note])')) document.querySelector('.motion-warn[data-page-note]')?.remove();
  }).observe(document.querySelector('main'), { childList: true });
}
// A MediaQueryList made while the module first runs did not fire 'change' in Chrome 161 when
// DevTools emulated prefers-reduced-motion; one made after load does, so listen on a fresh one.
function listenForReducedMotion() {
  const mql = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  mql?.addEventListener?.('change', () => {
    reducedChk.checked = mql.matches;
    onReducedChange();
    syncMotionNote();
  });
  syncMotionNote();
}
if (document.readyState === 'complete') listenForReducedMotion();
else window.addEventListener('load', listenForReducedMotion, { once: true });

// Drag on the table (not on a control) turns the book a little. Vertical swipes still scroll.
canvas.addEventListener('pointerdown', (e) => {
  if (!state.ready || e.target !== canvas || e.button !== 0) return;
  state.dragging = true;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!state.dragging) return;
  view.yaw = Math.max(-0.7, Math.min(0.7, view.yaw - (e.clientX - state.lastX) * 0.006));
  view.pitch = Math.max(0.22, Math.min(0.95, view.pitch + (e.clientY - state.lastY) * 0.004));
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  renderOnce();
});
window.addEventListener('pointerup', () => { state.dragging = false; });
window.addEventListener('pointercancel', () => { state.dragging = false; });

if (typeof IntersectionObserver !== 'undefined') {
  let first = true;
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    // The opening fold plays only if the book is in view at load; otherwise it waits already open.
    if (first && !state.onScreen && state.ready) { state.anim = null; state.shown = state.target; renderOnce(); }
    first = false;
    if (state.onScreen) startLoop();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageEl);
}

renderParty();
initScene();
// The opening fold: 1.1 s from nearly closed to the resting angle, skipped under reduced motion.
if (state.ready && !isReduced()) {
  state.shown = 4;
  renderOnce();
  animateTo(REST_ANGLE, 1100);
}

// ---- Live checks: they drive the visible book, then put it back ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const raf2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

/**
 * Where `el` sits inside its page or cutout, in fractional CSS px. Inside the canvas every
 * client rect is transformed and offsetTop is rounded to whole pixels, so this lays out an
 * untransformed copy of the surface for a moment and measures the copy instead.
 */
function localBox(s, el) {
  const path = [];
  for (let n = el; n && n !== s.el; n = n.parentElement) path.unshift(Array.prototype.indexOf.call(n.parentElement.children, n));
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:visible;visibility:hidden;pointer-events:none;';
  const copy = s.el.cloneNode(true);
  host.append(copy);
  document.body.append(host);
  let c = copy;
  for (const i of path) c = c.children[i];
  const R = copy.getBoundingClientRect(), r = c.getBoundingClientRect();
  host.remove();
  return { x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height, W: R.width, H: R.height };
}

/** Client coordinates where element-local point (fx, fy) of `el`, inside surface `s`, is drawn. */
function drawnPoint(s, el, fx = 0.5, fy = 0.5, box = localBox(s, el)) {
  const ex = box.x + box.w * fx, ey = box.y + box.h * fy;
  const v = V((ex / box.W - 0.5) * s.w, (0.5 - ey / box.H) * s.h, 0);
  s.mesh.updateWorldMatrix(true, false);
  v.applyMatrix4(s.mesh.matrixWorld).project(state.camera);
  const r = canvas.getBoundingClientRect();
  return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (0.5 - v.y * 0.5) * r.height };
}

const hits = (el, p) => {
  const h = document.elementFromPoint(p.x, p.y);
  return Boolean(h && (h === el || el.contains(h)));
};

// #region edge-scan
/**
 * Walk elementFromPoint() in half-pixel steps along the drawn centre line of `el`, from 40% above
 * its top edge to 40% below its bottom edge, and measure how far the first and last hits are from
 * the drawn top and bottom edges. 0 px means the browser's hit box sits exactly on the drawing.
 */
function edgeScan(s, el) {
  const box = localBox(s, el);
  const a = drawnPoint(s, el, 0.5, -0.4, box), b = drawnPoint(s, el, 0.5, 1.4, box);
  const top = drawnPoint(s, el, 0.5, 0, box), bottom = drawnPoint(s, el, 0.5, 1, box);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  const steps = Math.ceil(len * 2);
  let first = null, last = null;
  for (let i = 0; i <= steps; i++) {
    const p = { x: a.x + (b.x - a.x) * (i / steps), y: a.y + (b.y - a.y) * (i / steps) };
    if (hits(el, p)) { if (!first) first = p; last = p; }
  }
  if (!first) return { ok: false, text: 'no hit on the drawn centre line' };
  const topOff = (first.x - top.x) * ux + (first.y - top.y) * uy;
  const botOff = (last.x - bottom.x) * ux + (last.y - bottom.y) * uy;
  const centre = drawnPoint(s, el, 0.5, 0.5, box);
  const r = el.getBoundingClientRect();
  const rectDy = r.top + r.height / 2 - centre.y;
  return {
    ok: Math.abs(topOff) <= 1 && Math.abs(botOff) <= 1 && Math.abs(rectDy) <= 1,
    topOff, botOff, rectDy, height: Math.hypot(bottom.x - top.x, bottom.y - top.y), centre,
    text: `drawn ${Math.hypot(bottom.x - top.x, bottom.y - top.y).toFixed(1)}px tall, hit edges top ${topOff.toFixed(1)}px bottom ${botOff.toFixed(1)}px, rect centre dy ${rectDy.toFixed(1)}px`,
  };
}
// #endregion edge-scan

async function hold(fn) {
  need(state.ready, `demo not running: ${hudEl.textContent}`);
  state.hold = true;
  stopLoop();
  const before = state.target;
  try {
    viewportEl.scrollIntoView({ block: 'center', behavior: 'instant' });
    await raf2();
    return await fn();
  } finally {
    resetParty();
    setAngle(before, { snap: true });
    state.hold = false;
    await raf2();
    startLoop();
  }
}

async function settleAt(deg) {
  angleInput.value = String(deg);
  angleInput.dispatchEvent(new Event('input', { bubbles: true }));
  renderOnce();
  await raf2();
  renderOnce();
  await raf2();
}

function readBuffer() {
  // Read straight after render, in the same task, so the drawing buffer still holds the frame.
  renderOnce();
  const gl = state.renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  return { buf, w, h };
}

function pixelAt(img, p) {
  const r = canvas.getBoundingClientRect();
  const bx = Math.round(((p.x - r.left) / r.width) * img.w);
  const by = img.h - 1 - Math.round(((p.y - r.top) / r.height) * img.h);
  const i = (by * img.w + bx) * 4;
  return Array.from(img.buf.slice(i, i + 4));
}

const allUploaded = () => ALL.every((s) => s.surface?.uploads >= 1);

runTests(testsBody, [
  {
    name: 'HTMLSurfaces uploads the story spread and three cutouts at their own size',
    expect: 'pass',
    why: 'Waits for the paint event, then checks every page and cutout has a texture, that each element kept its declared CSS size inside the canvas (no collapse to content height), that each texture is the element size times the canvas backing scale, and gl.getError() is 0.',
    timeout: 10000,
    run: async () => {
      need(state.ready, `demo not running: ${hudEl.textContent}`);
      for (let i = 0; i < 30 && !allUploaded(); i++) await nextPaint(canvas);
      const gl = state.renderer.getContext();
      const scale = canvas.width / canvas.clientWidth;
      const bad = [];
      const parts = ALL.map((s) => {
        const ew = Math.round(s.w * S), eh = Math.round(s.h * S);
        const tw = Math.ceil(s.el.offsetWidth * scale), th = Math.ceil(s.el.offsetHeight * scale);
        if (s.el.offsetWidth !== ew || s.el.offsetHeight !== eh) bad.push(`${s.key} layout ${s.el.offsetWidth}x${s.el.offsetHeight} not ${ew}x${eh}`);
        if (Math.abs(s.surface.width - tw) > 1 || Math.abs(s.surface.height - th) > 1) bad.push(`${s.key} texture ${s.surface.width}x${s.surface.height} not ${tw}x${th}`);
        if (s.surface.uploads < 1) bad.push(`${s.key} not uploaded`);
        return `${s.key} ${s.el.offsetWidth}x${s.el.offsetHeight}→${s.surface.width}x${s.surface.height}`;
      });
      const err = gl.getError();
      return need(
        !bad.length && err === gl.NO_ERROR,
        `${bad.length ? bad.join('; ') + '. ' : ''}${parts.join(', ')}; uploads=${state.surfaces.stats.uploads}, gl.getError()=${err}.`
      );
    },
  },
  {
    name: 'The drawing buffer is scaled for the screen and the cutout print reaches it',
    expect: 'pass',
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight with the canvas CSS size times the renderer pixel ratio (devicePixelRatio, capped at 2), then reads the pixel where the peach background of the Momotarō cutout is drawn.',
    timeout: 10000,
    run: () => hold(async () => {
      await settleAt(REST_ANGLE);
      const gl = state.renderer.getContext();
      const pr = state.renderer.getPixelRatio();
      const ew = Math.floor(canvas.clientWidth * pr), eh = Math.floor(canvas.clientHeight * pr);
      const hero = CUTS[1];
      const p = drawnPoint(hero, hero.el, 0.08, 0.5);
      const img = readBuffer();
      const px = pixelAt(img, p);
      const peach = px[0] > 190 && px[0] - px[2] > 25 && px[3] > 200;
      return need(
        gl.drawingBufferWidth === ew && gl.drawingBufferHeight === eh && peach,
        `drawingBuffer ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} (CSS ${canvas.clientWidth}x${canvas.clientHeight} × ${pr}, devicePixelRatio ${devicePixelRatio}), peach pixel rgba(${px.join(',')}) at (${p.x.toFixed(0)}, ${p.y.toFixed(0)}).`
      );
    }),
  },
  {
    name: 'The open angle slider drives every hinge, and a closed book parks the controls',
    expect: 'pass',
    why: 'Sets the range input to 0, 30 and 72 degrees through its input event and reads each cutout raise angle, sweeps 0 to 180 degrees to confirm every top edge stays under the turning page and no hinge ever falls back, and checks that at 0 degrees elementFromPoint() no longer finds the Share button where it would be drawn.',
    timeout: 10000,
    run: () => hold(async () => {
      const at = async (deg) => { await settleAt(deg); return CUTS.map((c) => c.alpha); };
      const a0 = await at(0);
      const closedHit = hits(shareBtn, drawnPoint(CUTS[1], shareBtn));
      const a30 = await at(30);
      const a72 = await at(72);
      const out = angleOut.textContent;
      let minClear = Infinity, monotonic = true;
      const prev = CUTS.map(() => -1);
      for (let deg = 0; deg <= 180; deg++) {
        CUTS.forEach((c, i) => {
          const a = foldAngle(c, deg);
          if (a < prev[i] - 1e-9) monotonic = false;
          prev[i] = a;
          if (deg > 0) minClear = Math.min(minClear, deg - topAngle(c, a));
        });
      }
      const f = (list) => list.map((a) => a.toFixed(1)).join('/');
      return need(
        a0.every((a) => a === 0) && a30[2] === 90 && a30[1] > 0 && a30[1] < 90 && a30[0] > 0 && a30[0] < 90 &&
          a72.every((a) => a === 90) && out === '72°' && minClear > 0 && monotonic && !closedHit,
        `raise angles island/Momotarō/friends at 0°: ${f(a0)}, 30°: ${f(a30)}, 72°: ${f(a72)}; output "${out}"; smallest gap under the page ${minClear.toFixed(2)}°; monotonic=${monotonic}; Share hit when closed=${closedHit}.`
      );
    }),
  },
  {
    name: 'Buttons on raised cutouts hit exactly where they are drawn, at two fold angles',
    expect: 'pass',
    why: 'At 72 degrees, scans elementFromPoint() along the drawn centre line of the Share button and of the bottom-most control (the monkey button) and measures the hit edges against the drawn edges; repeats for the Share button at 40 degrees while its cutout is still tilted; then clicks the element found at the drawn point and waits for the cutout texture to upload again.',
    timeout: 12000,
    run: () => hold(async () => {
      const hero = CUTS[1], friends = CUTS[2];
      const monkey = friendBtns[1];
      await settleAt(40);
      const tilt = hero.alpha;
      const s40 = edgeScan(hero, shareBtn);
      await settleAt(REST_ANGLE);
      const s72 = edgeScan(hero, shareBtn);
      const m72 = edgeScan(friends, monkey);
      const uploads0 = hero.surface.uploads;
      const target = document.elementFromPoint(s72.centre.x, s72.centre.y);
      (target?.closest('button') ?? target)?.click();
      await nextPaint(canvas);
      await sleep(40);
      const dango = dangoOut.textContent;
      const dog = friendBtns[0].getAttribute('aria-pressed');
      const reup = hero.surface.uploads - uploads0;
      return need(
        tilt > 0 && tilt < 90 && s40.ok && s72.ok && m72.ok && dango === '2' && dog === 'true' && reup >= 1,
        `Share at 40° (cutout raised ${tilt.toFixed(1)}°): ${s40.text}. Share at 72°: ${s72.text}. Monkey at 72°: ${m72.text}. Click on the element at the drawn point: dango 3→${dango}, dog joined=${dog}, Momotarō texture uploads +${reup}.`
      );
    }),
  },
  {
    name: 'The story page button and the island disclosure hit where they are drawn, at two fold angles',
    expect: 'pass',
    why: 'Scans elementFromPoint() along the drawn centre lines of Next line on the turning story page and of the Onigashima summary on the island cutout at 40 and 72 degrees, and compares getBoundingClientRect() centres with the drawn centres. Then clicks what elementFromPoint() finds at each drawn centre and checks the story line changed, details.open, and new uploads of both textures.',
    timeout: 12000,
    run: () => hold(async () => {
      const wall = PAGES.wall, isle = CUTS[0];
      const summary = isleDetails.querySelector('summary');
      const scans = [];
      for (const deg of [40, REST_ANGLE]) {
        await settleAt(deg);
        scans.push({ deg, what: 'Next line', alpha: null, ...edgeScan(wall, nextLineBtn) });
        scans.push({ deg, what: 'summary', alpha: isle.alpha, ...edgeScan(isle, summary) });
      }
      const wallUp0 = wall.surface.uploads, isleUp0 = isle.surface.uploads;
      const line0 = storyLine.textContent;
      const pressAt = (el, scan) => {
        const t = document.elementFromPoint(scan.centre.x, scan.centre.y);
        const found = Boolean(t && (t === el || el.contains(t)));
        t?.click();
        return found;
      };
      const last = scans.slice(-2);
      const foundNext = pressAt(nextLineBtn, last[0]);
      const foundSummary = pressAt(summary, last[1]);
      await nextPaint(canvas);
      await sleep(40);
      const lineChanged = storyLine.textContent !== line0;
      const opened = isleDetails.open;
      const wallUp = wall.surface.uploads - wallUp0, isleUp = isle.surface.uploads - isleUp0;
      const text = scans.map((x) => `${x.what} at ${x.deg}°${x.alpha != null ? ` (island raised ${x.alpha.toFixed(1)}°)` : ''}: ${x.text}`).join('. ');
      return need(
        scans.every((x) => x.ok) && foundNext && foundSummary && lineChanged && opened && wallUp >= 1 && isleUp >= 1,
        `${text}. Clicks at the drawn centres: Next line found=${foundNext}, story line changed=${lineChanged}, summary found=${foundSummary}, details.open=${opened}; texture uploads story page +${wallUp}, island +${isleUp}.`
      );
    }),
  },
  {
    name: 'Reduced motion stops the loop on a still frame with every cutout standing',
    expect: 'pass',
    why: 'Turns on the reduced motion switch, records the camera and every hinge matrix, waits 450 ms, and checks nothing moved, no frame is queued, and the resting frame has all three cutouts upright at 72 degrees.',
    timeout: 10000,
    run: async () => {
      need(state.ready, `demo not running: ${hudEl.textContent}`);
      const was = reducedChk.checked;
      reducedChk.checked = true;
      reducedChk.dispatchEvent(new Event('change'));
      try {
        await raf2();
        const snap = () => [state.camera.matrixWorld, ...CUTS.map((c) => c.hinge.matrixWorld), state.wallPivot.matrixWorld]
          .flatMap((m) => Array.from(m.elements));
        const m0 = snap();
        await sleep(450);
        const m1 = snap();
        const drift = m0.reduce((d, v, i) => Math.max(d, Math.abs(v - m1[i])), 0);
        const standing = CUTS.map((c) => c.alpha.toFixed(1)).join('/');
        return need(
          drift === 0 && state.rafId === 0 && state.shown === REST_ANGLE && CUTS.every((c) => c.alpha === 90),
          `matrix drift over 450 ms ${drift}, queued frame=${state.rafId !== 0}, open ${state.shown}°, raise angles ${standing}.`
        );
      } finally {
        reducedChk.checked = was;
        reducedChk.dispatchEvent(new Event('change'));
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'popup-book spread',
      ink: async () => {
        if (!state.ready) return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp >= 4) throw new Error(`canvas ${canvas.width}x${canvas.height} is ${mp.toFixed(2)} MP, over 4 MP`);
        if (document.documentElement.scrollWidth > innerWidth) throw new Error(`page overflows: ${document.documentElement.scrollWidth}px > ${innerWidth}px`);
        if (state.lost) return 0;
        const img = readBuffer();
        let ink = 0, seen = 0;
        for (let i = 3; i < img.buf.length; i += 16) { seen++; if (img.buf[i] > 8) ink++; }
        return seen ? ink / seen : 0;
      },
    },
  ]),
]);
