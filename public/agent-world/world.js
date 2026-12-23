import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { TOOLS, planFromWords, planFromModel, modelState, registerWebMCP } from '/agent-world/tools.js';
import { checks } from '/agent-world/checks.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('aw-stage');
const viewport = $('aw-viewport');
const canvas = $('aw-canvas');
const hud = $('aw-hud');
const logEl = $('aw-log');
const fallback = $('aw-fallback');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const sleep = (ms) => new Promise((r) => setTimeout(r, calm.matches ? 0 : ms));

const state = { raf: 0, onScreen: true, lost: false, frames: 0, busy: false, cam: null, camTween: null, orbTween: null };
let renderer, scene, camera, surfaces, orb, trail, shelf;
const fx = {};
const panels = {}; // id -> { el, mesh, surface }

// ------------------------------------------------------------------ the room

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// #region room
function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x15131a);
  camera = new THREE.PerspectiveCamera(52, 1, 0.05, 40);

  fx.ambient = new THREE.HemisphereLight(0xfff1dc, 0x2a2420, 0.55);
  scene.add(fx.ambient);
  fx.ceiling = new THREE.PointLight(0xfff4e0, 0, 8, 1.4);
  fx.ceiling.position.set(0, 2.7, 0);
  scene.add(fx.ceiling);
  fx.lamp = new THREE.PointLight(0xffb066, 0, 5, 1.5);
  fx.lamp.position.set(-1.45, 1.55, 0.6);
  scene.add(fx.lamp);

  const plain = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const box = (w, h, d, mat, x, y, z, occludes = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.userData.noOcclude = !occludes;
    scene.add(m);
    return m;
  };
  const boards = canvasTexture(512, 512, (g, w, h) => {
    for (let y = 0; y < h; y += 32) { g.fillStyle = (y / 32) % 2 ? '#6b4a33' : '#5e412c'; g.fillRect(0, y, w, 31); }
  });
  boards.wrapS = boards.wrapT = THREE.RepeatWrapping;
  boards.repeat.set(3, 3);
  box(4.2, 0.02, 5, new THREE.MeshStandardMaterial({ map: boards, roughness: 0.7 }), 0, 0, 0);
  const wall = plain(0x8e8578);
  box(4.2, 3, 0.05, wall, 0, 1.5, -2);
  box(0.05, 3, 5, wall, -2.1, 1.5, 0.5);
  // Right wall with a window and a blind.
  box(0.05, 3, 1.6, wall, 2.1, 1.5, -1.2);
  box(4.2, 0.05, 5, plain(0xb9b1a4), 0, 3, 0.5);
  box(0.05, 3, 1.6, wall, 2.1, 1.5, 1.6);
  box(0.05, 0.8, 1.0, wall, 2.1, 0.4, 0.2);
  box(0.05, 0.6, 1.0, wall, 2.1, 2.7, 0.2);
  const sky = canvasTexture(64, 128, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#24306a'); s.addColorStop(0.7, '#e07a4a'); s.addColorStop(1, '#ffc27a');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
  });
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.6), new THREE.MeshBasicMaterial({ map: sky }));
  outside.position.set(2.2, 1.6, 0.2);
  outside.rotation.y = -Math.PI / 2;
  outside.userData.noOcclude = true;
  scene.add(outside);
  fx.blind = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.6), plain(0xe9e1cf, 1));
  fx.blind.geometry.translate(0, -0.8, 0); // hang from the top
  fx.blind.position.set(2.06, 2.4, 0.2);
  fx.blind.rotation.y = -Math.PI / 2;
  fx.blind.scale.y = 0.05;
  fx.blind.userData.noOcclude = true;
  scene.add(fx.blind);

  // A bookcase stands in front of the music panel and hides part of it.
  shelf = new THREE.Group();
  const wood = plain(0x4a3122, 0.7);
  const add = (w, h, d, x, y, z, m = wood) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); shelf.add(b); };
  add(0.7, 2.0, 0.05, 0, 1.0, -0.15); add(0.04, 2.0, 0.35, -0.33, 1.0, 0); add(0.04, 2.0, 0.35, 0.33, 1.0, 0);
  for (let i = 0; i < 5; i++) add(0.66, 0.03, 0.33, 0, 0.1 + i * 0.47, 0);
  const spines = [0x8b2e2e, 0x2e5a8b, 0xc9a24a, 0x3f7a4a, 0x6b3f7a];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) add(0.07, 0.3 + (j % 3) * 0.04, 0.24, -0.26 + j * 0.085, 0.27 + i * 0.47, 0, plain(spines[(i + j) % 5], 0.8));
  shelf.position.set(0.55, 0, -1.55);
  shelf.rotation.y = -0.25;
  scene.add(shelf);

  // Floor lamp, fairy lights, a speaker.
  box(0.03, 1.5, 0.03, plain(0x222222, 0.4), -1.45, 0.75, 0.6);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.25, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf0d8a8, side: THREE.DoubleSide, emissive: 0x000000 }));
  shade.position.set(-1.45, 1.6, 0.6);
  shade.userData.noOcclude = true;
  scene.add(shade);
  fx.shade = shade;
  fx.fairy = new THREE.InstancedMesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 30);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 30; i++) {
    const t = i / 29;
    m4.makeTranslation(-1.9 + t * 3.8, 2.75 - Math.sin(t * Math.PI) * 0.25, -1.95);
    fx.fairy.setMatrixAt(i, m4);
    fx.fairy.setColorAt(i, new THREE.Color(0x332a20));
  }
  fx.fairy.userData.noOcclude = true;
  scene.add(fx.fairy);
  fx.speaker = box(0.3, 0.45, 0.25, plain(0x1c1c1c, 0.5), 1.45, 0.225, -1.7);
  fx.cone = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), plain(0x444444, 0.6));
  fx.cone.position.set(1.45, 0.27, -1.574);
  fx.cone.userData.noOcclude = true;
  scene.add(fx.cone);

  // The agent's pointer: a small light with a trail.
  orb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0x7af0ff }));
  orb.userData.noOcclude = true;
  orb.add(new THREE.PointLight(0x7af0ff, 0.6, 1.2));
  orb.position.set(0, 1.4, 1.2);
  scene.add(orb);
  trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, () => orb.position.clone())), new THREE.LineBasicMaterial({ color: 0x7af0ff, transparent: true, opacity: 0.6 }));
  trail.userData.noOcclude = true;
  trail.frustumCulled = false;
  scene.add(trail);
}
// #endregion room

// #region panels
/** Each panel is a drawable element on a plane fixed to a wall. */
const PLACES = {
  lights: { pos: [-0.85, 1.55, -1.97], rotY: 0, width: 1.1, views: [[-0.85, 1.5, -0.2]] },
  thermostat: { pos: [-2.07, 1.45, -0.6], rotY: Math.PI / 2, width: 1.0, views: [[-0.3, 1.5, -0.2]] },
  blinds: { pos: [2.07, 1.5, -1.15], rotY: -Math.PI / 2, width: 0.9, views: [[0.45, 1.5, -0.6]] },
  music: { pos: [0.85, 1.25, -1.97], rotY: 0, width: 1.05, views: [[0.15, 1.45, 0.1], [1.45, 1.45, 0.0], [0.85, 1.3, -1.0]] },
};
function buildPanels() {
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  for (const [id, p] of Object.entries(PLACES)) {
    const el = $(`panel-${id}`);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }));
    mesh.position.set(...p.pos);
    mesh.rotation.y = p.rotY;
    const aspect = (el.offsetHeight || 160) / (el.offsetWidth || 260);
    mesh.scale.set(p.width, p.width * aspect, 1);
    scene.add(mesh);
    panels[id] = { el, mesh, surface: surfaces.add(el, mesh, { hit: 'planar' }) };
    new ResizeObserver(() => { const a = el.offsetHeight / el.offsetWidth; mesh.scale.set(p.width, p.width * a, 1); }).observe(el);
  }
}
// #endregion panels

// ------------------------------------------------------------------ what the panels do to the room

function applyRoom() {
  const f = (n) => document.querySelector(`[name="${n}"]`);
  fx.lamp.intensity = f('lamp').checked ? 3 : 0;
  fx.shade.material.emissive.setHex(f('lamp').checked ? 0x6a4a20 : 0x000000);
  fx.ceiling.intensity = f('ceiling').checked ? 3 : 0;
  const fairy = f('fairy').checked;
  for (let i = 0; i < 30; i++) fx.fairy.setColorAt(i, new THREE.Color(fairy ? [0xffd27a, 0xff8a6a, 0x9fd4ff][i % 3] : 0x332a20));
  fx.fairy.instanceColor.needsUpdate = true;
  const c = Number(f('temp').value);
  $('temp-out').value = `${c} °C`;
  const warm = (c - 14) / 12;
  fx.ambient.color.setRGB(0.85 + warm * 0.15, 0.85 + warm * 0.05, 1 - warm * 0.25);
  const down = Number(f('blind').value) / 100;
  $('blind-out').value = `${Math.round(down * 100)}% down`;
  fx.blind.scale.y = 0.05 + down * 0.95;
}
canvas.addEventListener('input', applyRoom);
canvas.addEventListener('change', applyRoom);
// #region walk
/** A tap on the room itself (not on a panel) walks to the panel nearest the tap, or back. */
canvas.addEventListener('click', (e) => {
  if (e.target !== canvas || state.busy || !state.cam) return;
  const r = canvas.getBoundingClientRect();
  let best = null, bestD = 90;
  for (const [id, p] of Object.entries(panels)) {
    const c = toClient(p.mesh.getWorldPosition(new THREE.Vector3()));
    const d = Math.hypot(c.x - e.clientX, c.y - e.clientY);
    if (c.onScreen && d < bestD) { best = id; bestD = d; }
  }
  if (best && state.at !== best) { state.at = best; standAt(best); }
  else { state.at = null; const h = homeView(); moveCamera(h.pos, h.look); }
});
// #endregion walk
canvas.addEventListener('click', (e) => {
  const b = e.target.closest('#play');
  if (!b) return;
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? 'Pause' : 'Play';
  $('playing').textContent = on ? `Playing: ${document.querySelector('[name="station"]').selectedOptions[0].text}` : 'Stopped';
});

// ------------------------------------------------------------------ the agent's hand

// #region reach
const _v = new THREE.Vector3();
/** Element px inside a panel -> world point on its plane. */
function panelPoint(panel, x, y) {
  const u = x / panel.el.offsetWidth - 0.5, v = 0.5 - y / panel.el.offsetHeight;
  return new THREE.Vector3(u, v, 0).applyMatrix4(panel.mesh.matrixWorld);
}
function toClient(world) {
  _v.copy(world).project(camera);
  const r = canvas.getBoundingClientRect();
  return { x: r.left + (_v.x * 0.5 + 0.5) * r.width, y: r.top + (0.5 - _v.y * 0.5) * r.height, onScreen: Math.abs(_v.x) < 0.98 && Math.abs(_v.y) < 0.98 && _v.z < 1 };
}
function layoutOffset(el, root) {
  let x = 0, y = 0;
  for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y };
}

/**
 * Find a point where the browser's own hit test lands on `target`. Tries the centre first,
 * then a grid over the control. Each try puts the pointer there (so HTMLSurfaces parks the
 * geometry of anything hidden at that point) and asks elementFromPoint.
 */
export function findReach(panel, target) {
  const o = layoutOffset(target, panel.el);
  const tries = [[0.5, 0.5]];
  for (const fy of [0.3, 0.7, 0.5]) for (const fx_ of [0.15, 0.3, 0.7, 0.85, 0.5]) tries.push([fx_, fy]);
  for (const [fx_, fy] of tries) {
    const world = panelPoint(panel, o.x + target.offsetWidth * fx_, o.y + target.offsetHeight * fy);
    const pt = toClient(world);
    if (!pt.onScreen) continue;
    surfaces.pointer = { x: pt.x, y: pt.y, type: 'mouse' };
    surfaces.update();
    target.toggleAttribute('data-probe'); // clears Chromium's remembered hit for this point
    const hit = document.elementFromPoint(pt.x, pt.y);
    if (hit && (hit === target || target.contains(hit) || hit.control === target || hit.contains?.(target) && hit.localName === 'label')) {
      return { world, pt, hit, centre: fx_ === 0.5 && fy === 0.5 };
    }
  }
  return null;
}

/** Fly the orb to a world point along an arc. */
function flyOrb(to, ms = 700) {
  return new Promise((resolve) => {
    state.orbTween = { from: orb.position.clone(), to: to.clone(), t0: performance.now(), ms: calm.matches ? 1 : ms, resolve };
  });
}
/** Step the camera somewhere else. */
function moveCamera(pos, look, ms = 900) {
  return new Promise((resolve) => {
    state.camTween = { fromPos: camera.position.clone(), fromLook: state.cam.look.clone(), toPos: pos.clone(), toLook: look.clone(), t0: performance.now(), ms: calm.matches ? 1 : ms, resolve };
  });
}

/** Where to stand to use a panel: its own views first, then the middle of the room. */
function viewsFor(panelId) {
  const p = PLACES[panelId], look = new THREE.Vector3(...p.pos);
  return [...p.views.map((v) => ({ pos: new THREE.Vector3(...v), look })), { ...homeView(), look }];
}
export function standAt(panelId, i = 0) { const v = viewsFor(panelId)[i]; return moveCamera(v.pos, v.look); }

/**
 * Reach a control: find a point the hit test agrees on, stepping round the room if needed,
 * fly the orb there, and hand back the element the browser says is under that point.
 */
export async function reach(panelId, target, note) {
  const panel = panels[panelId];
  const views = viewsFor(panelId);
  let found = null, stepped = -1;
  for (const vp of views) {
    if (stepped >= 0) note(`can't reach ${describe(target)} from here, stepping to another spot`);
    stepped++;
    await moveCamera(vp.pos, vp.look);
    await frames(2);
    found = findReach(panel, target);
    if (found) break;
  }
  if (!found) throw new Error(`no point on ${describe(target)} reaches it from any view`);
  await flyOrb(found.world);
  // Ask again now the orb is there: this is the element the action goes to.
  surfaces.pointer = { x: found.pt.x, y: found.pt.y, type: 'mouse' };
  surfaces.update();
  const hit = document.elementFromPoint(found.pt.x, found.pt.y);
  return { ...found, hit, stepped };
}
// #endregion reach

const describe = (el) => el.getAttribute('aria-label') || el.labels?.[0]?.textContent.trim() || el.textContent.trim() || el.name;
const frames = (n = 2) => new Promise((r) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? r() : setTimeout(t, 16)); t(); });
function homeView() {
  const portrait = viewport.clientWidth / viewport.clientHeight < 1;
  return portrait
    ? { pos: new THREE.Vector3(0, 1.55, 3.4), look: new THREE.Vector3(0, 1.35, -1) }
    : { pos: new THREE.Vector3(0, 1.6, 3.0), look: new THREE.Vector3(0, 1.3, -1) };
}

// ------------------------------------------------------------------ running a plan

function log(text, kind = '') {
  const li = document.createElement('li');
  li.textContent = text;
  if (kind) li.className = kind;
  logEl.prepend(li);
  while (logEl.children.length > 14) logEl.lastElementChild.remove();
}

// #region run
const ctx = { reach, panels, log, sleep, frames, applyRoom };
async function run(plan, who) {
  if (state.busy) { log(`${who}: still busy with the last request, try again when it has finished`, 'bad'); return; }
  state.busy = true;
  for (const el of document.querySelectorAll('[data-routine], #aw-ask button')) el.disabled = true;
  log(`${who} plan: ${plan.map((c) => `${c.tool} ${Object.values(c.args).join(' ')}`).join(', ') || 'nothing to do'}`, 'who');
  try {
    for (const call of plan) {
      const tool = TOOLS.find((t) => t.name === call.tool);
      if (!tool) { log(`no tool called ${call.tool}`, 'bad'); continue; }
      const result = await tool.execute(call.args ?? {}, ctx);
      log(`${call.tool} → ${result}`, 'ok');
    }
  } catch (err) {
    log(`stopped: ${err.message}`, 'bad');
  } finally {
    const home = homeView();
    await moveCamera(home.pos, home.look, 700);
    surfaces.pointer = null;
    state.at = null;
    state.busy = false;
    for (const el of document.querySelectorAll('[data-routine], #aw-ask button')) el.disabled = false;
  }
}
// #endregion run

$('aw-ask').addEventListener('submit', async (e) => {
  e.preventDefault();
  const words = e.target.elements.namedItem('words').value.trim();
  if (!words) return;
  if ($('aw-model').value === 'available') {
    try { return run(await planFromModel(words), 'Built-in model'); } catch (err) { log(`model failed (${err.message}), using the word matcher`, 'bad'); }
  }
  run(planFromWords(words), 'Word matcher');
});
for (const b of document.querySelectorAll('[data-routine]')) b.addEventListener('click', () => run(planFromWords(b.dataset.routine), 'Scripted'));

// ------------------------------------------------------------------ loop

function frame(now) {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (w && h && (w !== state.w || h !== state.h)) {
    state.w = w; state.h = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 64 : 52;
    camera.updateProjectionMatrix();
    if (!state.busy) { const hv = homeView(); state.cam = { pos: hv.pos.clone(), look: hv.look.clone() }; }
  }
  const ct = state.camTween;
  if (ct) {
    const t = Math.min(1, (now - ct.t0) / ct.ms), e = t * t * (3 - 2 * t);
    state.cam.pos.lerpVectors(ct.fromPos, ct.toPos, e);
    state.cam.look.lerpVectors(ct.fromLook, ct.toLook, e);
    if (t >= 1) { state.camTween = null; ct.resolve(); }
  }
  camera.position.copy(state.cam.pos);
  camera.lookAt(state.cam.look);
  const ot = state.orbTween;
  if (ot) {
    const t = Math.min(1, (now - ot.t0) / ot.ms), e = t * t * (3 - 2 * t);
    orb.position.lerpVectors(ot.from, ot.to, e);
    orb.position.y += Math.sin(Math.PI * e) * 0.3;
    if (t >= 1) { state.orbTween = null; ot.resolve(); }
  } else {
    orb.position.y += Math.sin(now / 400) * 0.0006;
  }
  const pts = trail.geometry.attributes.position;
  for (let i = pts.count - 1; i > 0; i--) pts.setXYZ(i, pts.getX(i - 1), pts.getY(i - 1), pts.getZ(i - 1));
  pts.setXYZ(0, orb.position.x, orb.position.y, orb.position.z);
  pts.needsUpdate = true;
  const playing = $('play').getAttribute('aria-pressed') === 'true';
  fx.cone.scale.setScalar(playing && !calm.matches ? 1 + Math.abs(Math.sin(now / 90)) * 0.12 : 1);
  scene.updateMatrixWorld();
  if (!state.busy) surfaces.update();
  renderer.render(scene, camera);
  state.frames++;
  state.raf = requestAnimationFrame(frame);
}
function start() { if (!state.raf && renderer && !state.lost) state.raf = requestAnimationFrame(frame); }

async function init() {
  if (!html3d.paint || !html3d.webgl) {
    fallback.hidden = false;
    for (const p of document.querySelectorAll('#aw-canvas .panel')) fallback.append(p);
    hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the panels are plain HTML below.';
  } else {
    buildScene();
    buildPanels();
    const hv = homeView();
    state.cam = { pos: hv.pos.clone(), look: hv.look.clone() };
    applyRoom();
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      state.lost = true;
      fallback.hidden = false;
      for (const p of Object.values(panels)) fallback.append(p.el);
      hud.textContent = 'The WebGL context was lost. The panels are shown as plain HTML below.';
    });
    new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '100px' }).observe(stageEl);
    start();
    hud.textContent = 'Ask the agent, or use the panels yourself.';
    log('Waiting. The blue light is the agent\'s pointer.');
  }
  const m = await modelState();
  $('aw-model').value = m;
  const reg = registerWebMCP(TOOLS, ctx);
  $('aw-webmcp').value = reg.how || reg.error;
}

init();
window.__world = { state, panels, ctx, run, TOOLS, findReach, get camera() { return camera; }, get surfaces() { return surfaces; }, get canvas() { return canvas; }, get orb() { return orb; }, moveCamera, homeView, frames, standAt };
runTests($('tests'), checks());
