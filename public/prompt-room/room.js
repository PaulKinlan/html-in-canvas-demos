import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { checks } from '/prompt-room/checks.js';
import { ROOMS, buildRoom, slotObject } from '/prompt-room/rooms.js';
import { describeElements, describeSlots, planFromRules, planWithModel, builtInAsk, modelState, BAD_PLAN } from '/prompt-room/plan.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('pr-stage');
const viewport = $('pr-viewport');
const canvas = $('pr-canvas');
const hud = $('pr-hud');
const fallback = $('pr-fallback');
const planBox = $('pr-plan');
const results = $('pr-results');
const log = $('pr-log');
const parts = [...canvas.querySelectorAll('[data-role]')];

const state = { raf: 0, onScreen: true, lost: false, frames: 0, room: 'study', plan: {}, reasons: {}, source: 'rules', yaw: 0, drag: null, fly: null, at: null };
let renderer, scene, camera, surfaces, roomGroup = null;
const meshes = new Map(); // element id -> mesh
const MIN_TEXT_PX = 9; // the smallest text, in CSS px on this screen, that counts as readable at a slot

// ------------------------------------------------------------------ scene

function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // One soft shadow map, from the daylight through the window.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x15161a);
  scene.environment = roomLight(renderer);
  scene.environmentIntensity = 0.45;
  camera = new THREE.PerspectiveCamera(58, 1, 0.05, 40);
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  for (const el of parts) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true }));
    mesh.visible = false;
    scene.add(mesh);
    surfaces.add(el, mesh, { hit: 'planar' });
    meshes.set(el.id, mesh);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    for (const el of parts) fallback.append(el);
    hud.textContent = 'The WebGL context was lost. The page is shown below.';
  });
}

/** A soft panorama of a lit room, for reflections on brass, varnish and glass. Rendered once. */
function roomLight(r) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#fffaf0'); grad.addColorStop(0.45, '#d8cbb5'); grad.addColorStop(1, '#5b4a3a');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#ffffff'; g.fillRect(150, 30, 40, 36);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(r);
  const env = pm.fromEquirectangular(t).texture;
  pm.dispose(); t.dispose();
  return env;
}

function useRoom(key) {
  state.room = key;
  if (roomGroup) {
    scene.remove(roomGroup);
    roomGroup.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); o.shadow?.dispose?.(); });
  }
  roomGroup = buildRoom(key);
  scene.add(roomGroup);
  // A new room starts at its own room view, not where you stood in the last one.
  state.at = null; state.fly = null; state.yaw = 0;
  if (camera) { camera.position.copy(ROOMS[key].view.pos); state.look = ROOMS[key].view.look.clone(); }
  $('pr-back').hidden = true;
  hud.textContent = 'Tap a slot to walk up to it. Drag to look round.';
  applyPlan(state.plan);
}

// #region apply
/** Puts each part on its slot, as large as fits without changing its shape. */
function applyPlan(plan) {
  state.plan = plan;
  placeMeshes(plan);
  for (const el of parts) el.inert = !ROOMS[state.room].slots[plan[el.id]];
  planBox.value = JSON.stringify(plan, null, 1);
  showResults();
}
function placeMeshes(plan, roomKey = state.room) {
  const room = ROOMS[roomKey];
  for (const el of parts) {
    const mesh = meshes.get(el.id), slotId = plan[el.id], slot = room.slots[slotId];
    mesh.visible = !!slot;
    mesh.userData.slot = slot ? slotId : null;
    if (!slot) continue;
    const fit = fitIn(el, slot);
    const o = slotObject(slot);
    mesh.position.copy(o.position);
    mesh.quaternion.copy(o.quaternion);
    mesh.translateZ(0.004);
    mesh.scale.set(fit.w, fit.h, 1);
  }
  scene.updateMatrixWorld();
}
const fitIn = (el, slot) => {
  const [sw, sh] = slot.size, a = el.offsetWidth / el.offsetHeight;
  return sw / sh > a ? { w: sh * a, h: sh } : { w: sw, h: sw / a };
};
// #endregion apply

// ------------------------------------------------------------------ checking a plan

// #region check
/** The smallest font size, in CSS px, of any text in the part. */
const smallest = new Map();
function smallestText(el) {
  if (!smallest.has(el)) {
    let min = Infinity;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent.trim()) min = Math.min(min, parseFloat(getComputedStyle(n.parentElement).fontSize));
    smallest.set(el, Number.isFinite(min) ? min : 16);
  }
  return smallest.get(el);
}
/** Where you stand to use a slot: in front of it, far enough back that it fills most of the view, and never nearer than 1.1 m, where a person would stand. */
function closeView(slot, aspect = camera.aspect) {
  const o = slotObject(slot);
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion);
  const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), th = tv * aspect;
  const d = Math.max(1.1, slot.size[0] / (2 * th * 0.85), slot.size[1] / (2 * tv * 0.85));
  const pos = o.position.clone().addScaledVector(n, d);
  return { pos, look: o.position.clone(), d };
}

/**
 * Judges a plan in the current room. For every part: is it placed once, in a real slot; is its
 * smallest text at least MIN_TEXT_PX when you stand at the slot; and does a ray from there reach it
 * first, at its middle and four points round it, or does furniture get in the way.
 */
export function checkPlan(plan, { roomKey = state.room, viewH = viewport.clientHeight || 460, aspect = camera.aspect } = {}) {
  const room = ROOMS[roomKey];
  const rows = [], seen = new Map();
  for (const [el, slot] of Object.entries(plan)) seen.set(slot, [...(seen.get(slot) ?? []), el]);
  const ray = new THREE.Raycaster(), cam = camera.clone();
  cam.aspect = aspect; cam.updateProjectionMatrix();
  // Place the parts as this plan says, measure, then put back the plan that's shown.
  placeMeshes(plan, roomKey);
  try {
  for (const el of parts) {
    const slotId = plan[el.id], slot = room.slots[slotId];
    const row = { element: el.id, slot: slotId ?? null, problems: [] };
    rows.push(row);
    if (!slot) { row.problems.push(slotId ? `there is no slot called "${slotId}"` : 'not placed'); continue; }
    if (seen.get(slotId).length > 1) row.problems.push(`shares the slot with ${seen.get(slotId).filter((x) => x !== el.id).join(', ')}`);
    const fit = fitIn(el, slot), view = closeView(slot, aspect);
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    row.textPx = smallestText(el) * (fit.h / (2 * view.d * tv)) * viewH / el.offsetHeight;
    row.fill = (fit.w * fit.h) / (slot.size[0] * slot.size[1]);
    if (row.textPx < MIN_TEXT_PX) row.problems.push(`text is ${row.textPx.toFixed(1)} px from the slot, under ${MIN_TEXT_PX}`);
    cam.position.copy(view.pos); cam.lookAt(view.look); cam.updateMatrixWorld();
    const mesh = meshes.get(el.id), o = slotObject(slot);
    let reached = 0;
    for (const [fx, fy] of [[0, 0], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
      const p = new THREE.Vector3(fx * fit.w, fy * fit.h, 0.004).applyMatrix4(o.matrixWorld);
      ray.set(cam.position, p.clone().sub(cam.position).normalize());
      const first = ray.intersectObjects(scene.children, true).find((h) => h.object.isMesh && h.object.visible && !h.object.userData.noOcclude);
      if (first?.object === mesh) reached++;
    }
    row.reached = reached;
    if (reached < 5) row.problems.push(`${5 - reached} of 5 points are behind something`);
  }
  } finally {
    placeMeshes(state.plan);
  }
  return rows;
}
// #endregion check

function showResults() {
  const rows = checkPlan(state.plan);
  results.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    const td = (t) => { const c = document.createElement('td'); c.textContent = t; tr.append(c); return c; };
    td(r.element.replace('pr-', ''));
    td(r.slot ?? '—');
    td(r.textPx ? `${r.textPx.toFixed(0)} px` : '—');
    td(r.reached != null ? `${r.reached} of 5` : '—');
    const v = td(r.problems.length ? r.problems.join('; ') : 'ok');
    v.className = r.problems.length ? 'bad' : 'good';
    td(state.reasons[r.element] ?? '');
    return tr;
  }));
  const bad = rows.filter((r) => r.problems.length).length;
  $('pr-verdict').textContent = bad ? `${bad} of ${rows.length} parts fail a check in the ${ROOMS[state.room].name.toLowerCase()}.` : `All ${rows.length} parts pass in the ${ROOMS[state.room].name.toLowerCase()}.`;
  return rows;
}
const failures = (plan) => checkPlan(plan).filter((r) => r.problems.length).map((r) => ({ element: r.element, slot: r.slot, reason: r.problems.join('; ') }));

// ------------------------------------------------------------------ planners

function say(text) { const li = document.createElement('li'); li.textContent = text; log.prepend(li); }

function planRules() {
  state.source = 'rules'; state.reasons = {};
  applyPlan(planFromRules(describeElements(parts), describeSlots(ROOMS[state.room])));
  say(`Rules placed the page in the ${ROOMS[state.room].name.toLowerCase()}.`);
}

// #region ask
async function planModel() {
  const button = $('pr-ask');
  button.disabled = true;
  try {
    const st = await modelState();
    if (st === 'missing' || st === 'unavailable' || st.startsWith('error')) { say(`The built-in model can't be used here: ${st}.`); return; }
    if (st !== 'available') say(`The built-in model is ${st}; asking for it starts the download.`);
    const model = await builtInAsk((f) => (hud.textContent = `Downloading the built-in model: ${Math.round(f * 100)}%`));
    try {
      const t0 = performance.now();
      const r = await planWithModel({
        ask: model.ask, elements: describeElements(parts), slots: describeSlots(ROOMS[state.room]), check: failures,
        log: ({ round, failures: f }) => say(`Round ${round + 1}: ${f.length ? `${f.length} parts failed (${f.map((x) => x.element.replace('pr-', '')).join(', ')})` : 'every part passed'}.`),
      });
      state.source = 'model'; state.reasons = r.reasons;
      applyPlan(r.plan);
      say(`The built-in model took ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
      window.__room.lastModel = { failures: r.failures.length, ms: performance.now() - t0 };
    } finally { model.close(); }
  } catch (err) {
    say(`The built-in model failed: ${err.message}`);
    window.__gfx?.report?.('prompt-room-model', err.message, {});
  } finally {
    button.disabled = false;
  }
}
// #endregion ask

$('pr-rules').addEventListener('click', planRules);
$('pr-ask').addEventListener('click', planModel);
$('pr-bad').addEventListener('click', () => { state.reasons = {}; applyPlan({ ...BAD_PLAN }); say('Put in a plan that breaks the rules on purpose.'); });
$('pr-apply').addEventListener('click', () => {
  let plan;
  try { plan = JSON.parse(planBox.value); } catch (err) { say(`That plan isn't JSON: ${err.message}`); return; }
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) { say('A plan is a JSON object of part ids and slot names, like {"pr-form": "desk"}.'); return; }
  state.reasons = {};
  applyPlan(plan);
  say('Applied your plan.');
});
document.querySelectorAll('input[name="pr-room"]').forEach((r) => r.addEventListener('change', () => { useRoom(r.value); say(`Moved to the ${ROOMS[r.value].name.toLowerCase()}, same plan.`); }));

// ------------------------------------------------------------------ camera and input

// #region camera
function goTo(slotId) {
  const slot = slotId && ROOMS[state.room].slots[slotId];
  const v = slot ? closeView(slot) : ROOMS[state.room].view;
  state.fly = { from: camera.position.clone(), fromLook: state.look?.clone() ?? v.look.clone(), to: v.pos.clone(), toLook: v.look.clone(), t0: performance.now() };
  state.at = slotId ?? null;
  state.yaw = 0;
  $('pr-back').hidden = !slotId;
  hud.textContent = slot ? `At the ${slotId} slot. "Room view" goes back.` : 'Tap a slot to walk up to it. Drag to look round.';
}
function placeCamera(now) {
  const w = viewport.clientWidth, h = viewport.clientHeight, pr = renderer.getPixelRatio();
  if (w && h && (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr))) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (state.at) goTo(state.at);
  }
  const room = ROOMS[state.room];
  if (!state.look) { camera.position.copy(room.view.pos); state.look = room.view.look.clone(); }
  if (state.fly) {
    const t = Math.min(1, (now - state.fly.t0) / 600), e = t * t * (3 - 2 * t);
    camera.position.lerpVectors(state.fly.from, state.fly.to, e);
    state.look.lerpVectors(state.fly.fromLook, state.fly.toLook, e);
    if (t >= 1) state.fly = null;
  }
  camera.lookAt(state.look);
  camera.rotateY(state.yaw);
}
// #endregion camera

canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  state.drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, id: e.pointerId, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d || e.pointerId !== d.id) return;
  d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
  if (d.moved > 8) state.yaw = THREE.MathUtils.clamp(d.yaw - (e.clientX - d.x) * 0.004, -0.7, 0.7);
});
canvas.addEventListener('pointerup', (e) => {
  const d = state.drag;
  state.drag = null;
  if (!d || d.moved > 8) return;
  // A tap on a slot's frame, or on a part from across the room, walks up to it.
  const b = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), camera);
  const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.visible);
  if (hit?.object.userData.slot) goTo(hit.object.userData.slot);
});
canvas.addEventListener('pointercancel', () => (state.drag = null));
$('pr-back').addEventListener('click', () => goTo(null));
parts.forEach((el) => el.addEventListener('click', (e) => {
  // Far from a part, a tap on it walks up to it instead of pressing what's under the finger.
  if (state.at !== meshes.get(el.id).userData.slot) { e.preventDefault(); e.stopPropagation(); goTo(meshes.get(el.id).userData.slot); }
}, true));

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

window.__room = {
  state, meshes, parts, checkPlan, applyPlan, useRoom, goTo, closeView, failures, planRules,
  get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; }, get surfaces() { return surfaces; },
  render() { placeCamera(performance.now()); scene.updateMatrixWorld(); surfaces.update(); renderer.render(scene, camera); },
  frames: (n = 3) => new Promise((r) => { const s0 = state.frames; const t = () => (state.frames - s0 >= n ? r() : setTimeout(t, 16)); t(); }),
};

if (!html3d.paint || !html3d.webgl) {
  fallback.hidden = false;
  for (const el of parts) fallback.append(el);
  hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so the page is shown below.';
} else {
  buildScene();
  useRoom('study');
  planRules();
  new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '200px' }).observe(stageEl);
  start();
  hud.textContent = 'Tap a slot to walk up to it. Drag to look round.';
  modelState().then((s) => ($('pr-model-state').textContent = `Built-in model: ${s}.`));
}

runTests($('tests'), checks());
