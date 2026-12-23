import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3d } from '/lib/html3d.js';
import { banner, runTests } from '/shared/support.js';
import { openStream, SCRIPT, matchLine, scripted, modelState, fromModel } from '/html-character/talk.js';
import { checks } from '/html-character/checks.js';

banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('char-stage');
const viewport = $('char-viewport');
const canvas = $('char-canvas');
const bubble = $('bubble');
const youEl = $('you');
const replyEl = $('reply');
const askForm = $('ask');
const hud = $('char-hud');
const sourcePill = $('source');
const purse = $('purse');
const fallback = $('char-fallback');

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const state = {
  coins: 6, bag: [], quest: { lantern: false, map: false, bridge: false }, finished: false,
  talk: 0, talking: false, turn: 0, source: 'script', onScreen: true, lost: false, raf: 0, last: 0,
  look: new THREE.Vector2(), lookTarget: new THREE.Vector2(),
};

// ------------------------------------------------------------------ the scene

// #region scene
let renderer, scene, camera, surfaces, moss, bubbleMesh, bubbleSurface, tail, stringLights, lampLight;
const cards = new Map(); // kind -> { el, mesh, surface, held, tween }
const shelf = new THREE.Group();

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildScene() {
  installThreeShims();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e1c);
  scene.fog = new THREE.Fog(0x0b0e1c, 6, 14);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);

  scene.add(new THREE.HemisphereLight(0x8090c0, 0x1a1410, 0.7));
  const moon = new THREE.DirectionalLight(0x9fb4ff, 0.6);
  moon.position.set(-3, 5, 2);
  scene.add(moon);
  lampLight = new THREE.PointLight(0xffb060, 9, 6, 1.6);
  lampLight.position.set(0.35, 2.15, 0.9);
  scene.add(lampLight);

  // Cobbles: a plain 2D canvas texture, drawn once.
  const cobbles = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#1d1a18'; g.fillRect(0, 0, w, h);
    let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < h; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < w; x += 32) {
      const l = 32 + r() * 22;
      g.fillStyle = `rgb(${l + 8},${l + 4},${l})`;
      g.beginPath(); g.ellipse(x + 16, y + 16, 14, 13, r(), 0, Math.PI * 2); g.fill();
    }
  });
  cobbles.wrapS = cobbles.wrapT = THREE.RepeatWrapping;
  cobbles.repeat.set(6, 6);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshStandardMaterial({ map: cobbles, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // The stall: counter, posts, striped awning, a lamp.
  const wood = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#5a3a22'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = y % 64 ? '#4b2f1b' : '#63412a'; g.fillRect(0, y, w, 30); g.fillStyle = '#2c1a0e'; g.fillRect(0, y + 30, w, 2); }
  });
  const woodMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.8 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 0.6), woodMat);
  counter.position.set(0.3, 0.475, 0.55);
  scene.add(counter);
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.06, 0.72), new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 0.6 }));
  top.position.set(0.3, 0.98, 0.55);
  scene.add(top);
  for (const x of [-1.05, 1.65]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 10), woodMat);
    post.position.set(x, 1.25, 0.85);
    post.userData.noOcclude = true; // the bubble is drawn over the stall
    scene.add(post);
  }
  const stripes = canvasTexture(256, 64, (g, w, h) => {
    for (let x = 0; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#e8dcc0' : '#b8342a'; g.fillRect(x, 0, 32, h); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, h - 10, w, 10);
  });
  const awning = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.1), new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.9 }));
  awning.position.set(0.3, 2.55, 0.55);
  awning.rotation.x = -1.05;
  awning.userData.noOcclude = true;
  scene.add(awning);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd08a }));
  lamp.position.copy(lampLight.position);
  lamp.userData.noOcclude = true;
  scene.add(lamp);
  const lampHalo = new THREE.Sprite(haloMat(0xffc070));
  lampHalo.scale.setScalar(1.1);
  lampHalo.position.copy(lamp.position);
  lampHalo.userData.noOcclude = true; // a glow must not count as covering the bubble
  scene.add(lampHalo);

  // String lights over the lane behind: the quest lights them.
  stringLights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 48);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) {
    const row = Math.floor(i / 16), t = (i % 16) / 15;
    const x = -5 + t * 10, z = -3 - row * 2.2;
    const y = 2.6 - Math.sin(t * Math.PI) * 0.45 + row * 0.35;
    m.makeTranslation(x, y, z);
    stringLights.setMatrixAt(i, m);
    stringLights.setColorAt(i, new THREE.Color(0x3a3020));
  }
  stringLights.userData.noOcclude = true;
  scene.add(stringLights);

  // Paper lanterns for sale along the counter, and dark stalls further down the lane.
  const glow = [0xffb35a, 0xff8a5c, 0xffd27a, 0xf2a0ff];
  for (let i = 0; i < 5; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshBasicMaterial({ color: glow[i % 4] }));
    l.scale.y = 1.25;
    l.position.set(1.55 - i * 0.24, 1.13, 0.42);
    l.userData.noOcclude = true;
    scene.add(l);
    const halo = new THREE.Sprite(haloMat(glow[i % 4]));
    halo.scale.setScalar(0.6);
    halo.position.copy(l.position);
    halo.userData.noOcclude = true;
    scene.add(halo);
  }
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8 + (i % 2) * 0.6, 1), new THREE.MeshStandardMaterial({ color: 0x1b1d2c, roughness: 1 }));
    s.position.set(-4.5 + i * 3.2, 0.9, -4.5 - (i % 2));
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffc36a : 0xff9a50 }));
    win.position.set(0.3, 0.2, 0.51);
    s.add(win);
    s.userData.noOcclude = true;
    scene.add(s);
  }

  moss = makeMoss();
  scene.add(moss.group);
  scene.add(shelf);

  // #region bubble-mesh
  // The bubble is a unit plane scaled to the element's shape, so hit testing never
  // needs a new frame when the reply grows.
  surfaces = new HTMLSurfaces(renderer, camera, { scene });
  bubbleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthTest: false }));
  bubbleMesh.renderOrder = 10;
  scene.add(bubbleMesh);
  bubbleSurface = surfaces.add(bubble, bubbleMesh, { hit: 'planar' });
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0); tailShape.lineTo(0.16, 0); tailShape.lineTo(-0.06, -0.2); tailShape.closePath();
  tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), new THREE.MeshBasicMaterial({ color: 0xfdf6e3, toneMapped: false, depthTest: false }));
  tail.renderOrder = 9;
  tail.userData.noOcclude = true;
  scene.add(tail);
  // #endregion bubble-mesh

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    fallback.hidden = false;
    fallback.append(bubble);
    hud.textContent = 'The WebGL context was lost. Moss carries on as plain HTML below.';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    state.lost = false;
    fallback.hidden = true;
    canvas.append(bubble);
    surfaces.invalidate();
    start();
  });
}

let haloTex;
function haloMat(color) {
  haloTex ??= canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.3, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
  return new THREE.SpriteMaterial({ map: haloTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
}

function makeMoss() {
  const group = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x2f5d4a, roughness: 0.75 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe0a982, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.3 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x4a2f4f, roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.7, 6, 16), coat);
  body.position.y = 0.95;
  group.add(body);
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.37, 0.55, 20, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ color: 0xd9c9a3, roughness: 0.9, side: THREE.DoubleSide }));
  apron.position.y = 0.95;
  group.add(apron);

  const headPivot = new THREE.Group();
  headPivot.position.y = 1.62;
  group.add(headPivot);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 18), skin);
  head.scale.set(1, 1.08, 0.96);
  headPivot.add(head);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), skin);
  nose.position.set(0, -0.01, 0.27);
  headPivot.add(nose);
  const eyes = [], lids = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), white);
    eye.position.set(sx * 0.1, 0.06, 0.225);
    headPivot.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), dark);
    pupil.position.set(0, 0, 0.035);
    eye.add(pupil);
    eyes.push(eye);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    lid.position.copy(eye.position);
    lid.scale.y = 0.15;
    headPivot.add(lid);
    lids.push(lid);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.02), dark);
    brow.position.set(sx * 0.1, 0.135, 0.235);
    brow.rotation.z = sx * -0.15;
    headPivot.add(brow);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 8), new THREE.MeshStandardMaterial({ color: 0x3a1210, roughness: 0.5 }));
  mouth.position.set(0, -0.11, 0.23);
  mouth.scale.set(1, 0.12, 0.4);
  headPivot.add(mouth);
  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), new THREE.MeshStandardMaterial({ color: 0x9a8f86, roughness: 1 }));
  beard.position.set(0, -0.02, 0.07);
  headPivot.add(beard);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.03, 24), hatMat);
  brim.position.y = 0.2;
  headPivot.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.26, 20), hatMat);
  crown.position.y = 0.33;
  headPivot.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.252, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0xd7a83a, roughness: 0.4, metalness: 0.4 }));
  band.position.y = 0.23;
  headPivot.add(band);

  const arms = [];
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.38, 1.32, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.5, 4, 10), coat);
    arm.position.y = -0.3;
    shoulder.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skin);
    hand.position.y = -0.62;
    shoulder.add(hand);
    shoulder.rotation.z = sx * 0.18;
    group.add(shoulder);
    arms.push(shoulder);
  }
  for (const o of [body, apron, head, nose, beard, brim, crown, band, mouth, ...eyes, ...lids, ...arms.flatMap((a) => a.children)]) o.userData.noOcclude = true;
  return { group, headPivot, mouth, lids, arms, body, blinkAt: 2 };
}
// #endregion scene

// ------------------------------------------------------------------ layout

const view = { w: 1, h: 1, wpp: 0.01, target: new THREE.Vector3(), portrait: true };

// #region layout
function layout() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h || !renderer) return;
  if (view.w !== w || view.h !== h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  view.w = w; view.h = h;
  view.portrait = w / h < 0.95;
  const dist = view.portrait ? 5.0 : 4.4;
  view.target.set(0.25, view.portrait ? 1.5 : 1.3, 0);
  camera.position.set(view.target.x, view.target.y + 0.55, view.target.z + dist);
  camera.lookAt(view.target);
  // World units per CSS pixel at the depth of the stall.
  view.wpp = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h;
  const halfW = (w / 2) * view.wpp;
  const left = view.target.x - halfW;
  moss.group.position.set(Math.max(left + 0.55, -0.5), 0, 0.05);
  placeBubble();
  placeCards(false);
}

/** Where a point at the edge of the view (NDC) meets the plane z = `z`. */
function atEdge(nx, ny, z) {
  const p = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
  const dir = p.sub(camera.position).normalize();
  const k = (z - camera.position.z) / dir.z;
  return camera.position.clone().addScaledVector(dir, k);
}

/** Anchor the bubble's bottom-left beside Moss's mouth and size it to the element's shape. */
function placeBubble() {
  const ew = bubble.offsetWidth || 280, eh = bubble.offsetHeight || 120;
  const px = Math.min(300, view.w * 0.7); // shown at most this wide on screen
  const z = 0.4;
  camera.updateMatrixWorld();
  const tr = atEdge(0.96, 0.96, z);
  const wpp = (tr.x - atEdge(-0.96, 0.96, z).x) / (view.w * 0.96);
  const bw = px * wpp, bh = bw * (eh / ew);
  const head = moss.group.position.clone().add(new THREE.Vector3(0, 1.62, 0));
  let x0 = head.x + 0.3, y0 = head.y + 0.14;
  if (x0 + bw > tr.x) x0 = tr.x - bw;
  if (y0 + bh > tr.y) y0 = Math.max(0.3, tr.y - bh);
  bubbleMesh.scale.set(bw, bh, 1);
  bubbleMesh.position.set(x0 + bw / 2, y0 + bh / 2, z);
  tail.position.set(x0 + 0.08, y0 + 0.005, z - 0.001);
  tail.visible = y0 > head.y - 0.05;
}
// #endregion layout

// ------------------------------------------------------------------ talking

// #region stream
/** Say something to Moss and stream the reply into the bubble, chunk by chunk. */
async function reply(you, lines) {
  const turn = ++state.turn;
  youEl.textContent = you ? `You: ${you}` : '';
  youEl.hidden = !you;
  replyEl.replaceChildren();
  state.talking = true;
  const writer = openStream(replyEl);
  let text = '';
  try {
    for await (const chunk of lines) {
      if (turn !== state.turn) return; // a newer line took over
      state.talk = Math.min(1, state.talk + chunk.length * 0.06);
      if (writer) await writer.write(chunk);
      else { text += chunk; replyEl.setHTML?.(text) ?? (replyEl.textContent = text); }
    }
    if (writer) await writer.close();
  } catch (err) {
    writer?.abort?.(err).catch(() => {});
    const p = document.createElement('p');
    p.textContent = `(The reply stopped: ${err.message})`;
    replyEl.append(p);
    if (state.source === 'model') { state.source = 'script'; showSource(); }
  } finally {
    if (turn === state.turn) state.talking = false;
  }
  if (turn === state.turn) handOver();
}
// #endregion stream

function say(key, you) {
  if (state.source === 'model' && you) return reply(you, fromModel(you));
  return reply(you, scripted(SCRIPT[key] ?? SCRIPT.lost));
}

// #region handover
/**
 * Anything Moss hands over ([data-give]) is lifted out of the bubble into a card of its own,
 * which flies from where it was in the bubble to the front of the counter. The element is
 * moved, not copied, so a choice made in it while it was still streaming stays made.
 */
function handOver() {
  for (const el of [...replyEl.querySelectorAll('[data-give]')]) {
    const kind = el.dataset.give;
    const from = pointInBubble(el);
    const card = cardFor(kind);
    const slot = card.el.querySelector('.slot');
    const old = slot.firstElementChild;
    if ('moveBefore' in Element.prototype) slot.moveBefore(el, null);
    else slot.append(el);
    old?.remove();
    const note = document.createElement('p');
    note.className = 'handed';
    note.textContent = `Moss hands you ${el.querySelector('h3')?.textContent ?? 'something'}.`;
    replyEl.insertBefore(note, replyEl.querySelector('.choices'));
    card.mesh.visible = true;
    fly(card, from, 0.9);
    if (kind === 'map') tick('map');
    reach();
  }
  surfaces.invalidate();
}

function pointInBubble(el) {
  // offsetTop/Left from the bubble, because client rects are in the drawn (3D) space.
  let x = 0, y = 0;
  for (let n = el; n && n !== bubble; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  const u = (x + el.offsetWidth / 2) / bubble.offsetWidth, v = (y + el.offsetHeight / 2) / bubble.offsetHeight;
  const p = new THREE.Vector3(u - 0.5, 0.5 - v, 0).applyMatrix4(bubbleMesh.matrixWorld);
  return { pos: p, width: (el.offsetWidth / bubble.offsetWidth) * bubbleMesh.scale.x };
}

function cardFor(kind) {
  let card = cards.get(kind);
  if (card) return card;
  const el = document.createElement('section');
  el.className = `card card-${kind}`;
  el.innerHTML = '<div class="card-bar"><button type="button" class="hold" aria-pressed="false">Hold up</button></div><div class="slot"></div>';
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true }));
  mesh.visible = false;
  shelf.add(mesh);
  const surface = surfaces.add(el, mesh, { hit: 'planar' });
  card = { kind, el, mesh, surface, held: false, tween: null, order: cards.size };
  cards.set(kind, card);
  el.querySelector('.hold').addEventListener('click', () => {
    card.held = !card.held;
    for (const other of cards.values()) if (other !== card && other.held) { other.held = false; label(other); }
    label(card);
    // A held card is read on its own: the bubble steps aside so it can't cover the card.
    const anyHeld = [...cards.values()].some((c) => c.held);
    bubbleMesh.visible = tail.visible = !anyHeld;
    for (const c of cards.values()) { c.mesh.material.depthTest = !c.held; c.mesh.renderOrder = c.held ? 12 : 0; }
    placeCards(true);
  });
  new ResizeObserver(() => placeCards(false)).observe(el);
  return card;
}

const label = (card) => {
  const b = card.el.querySelector('.hold');
  b.textContent = card.held ? 'Put down' : 'Hold up';
  b.setAttribute('aria-pressed', String(card.held));
};

/** Where each card rests: pinned along the front of the counter, or held up to the camera. */
function restFor(card) {
  const ew = card.el.offsetWidth || 240, eh = card.el.offsetHeight || 160;
  if (card.held) {
    // In front of the camera, as wide on screen as the bubble is.
    const d = 2.2, wpp = view.wpp * (d / camera.position.distanceTo(view.target));
    const width = Math.min(320, view.w * 0.86) * wpp;
    const dir = new THREE.Vector3().subVectors(view.target, camera.position).normalize();
    const pos = camera.position.clone().addScaledVector(dir, d);
    return { pos, quat: camera.quaternion.clone(), width, aspect: eh / ew };
  }
  const n = 3, span = Math.min(2.7, (view.w * view.wpp) - 0.2);
  const width = Math.min(0.85, span / n - 0.06);
  const x = 0.3 + (card.order - (n - 1) / 2) * (span / n);
  // Hung from the lip of the counter top, which sticks out to z = 0.91.
  const pos = new THREE.Vector3(x, 0.92 - (width * eh / ew) / 2, 0.93);
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, (card.order - 1) * 0.04));
  return { pos, quat, width, aspect: eh / ew };
}

function placeCards(animate) {
  for (const card of cards.values()) {
    if (!card.mesh.visible) continue;
    if (animate) fly(card, null, 0.45);
    else if (!card.tween) apply(card, restFor(card));
  }
}

function apply(card, r) {
  card.mesh.position.copy(r.pos);
  card.mesh.quaternion.copy(r.quat);
  card.mesh.scale.set(r.width, r.width * r.aspect, 1);
}

function fly(card, from, seconds) {
  const start = from
    ? { pos: from.pos, quat: bubbleMesh.quaternion.clone(), width: from.width }
    : { pos: card.mesh.position.clone(), quat: card.mesh.quaternion.clone(), width: card.mesh.scale.x };
  card.tween = { start, t0: performance.now(), dur: reducedQuery.matches ? 1 : seconds * 1000 };
}

function stepTweens(now) {
  for (const card of cards.values()) {
    const tw = card.tween;
    if (!tw) continue;
    const end = restFor(card);
    let t = Math.min(1, (now - tw.t0) / tw.dur);
    const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    const pos = tw.start.pos.clone().lerp(end.pos, e);
    pos.y += Math.sin(Math.PI * e) * 0.35; // an arc, as if tossed
    const quat = tw.start.quat.clone().slerp(end.quat, e);
    apply(card, { pos, quat, width: THREE.MathUtils.lerp(tw.start.width, end.width, e), aspect: end.aspect });
    if (t >= 1) card.tween = null;
  }
}
// #endregion handover

// ------------------------------------------------------------------ the game

function tick(name) {
  if (state.quest[name]) return;
  state.quest[name] = true;
  const box = cards.get('quest')?.el.querySelector(`input[name="${name}"]`);
  if (box) box.checked = true;
  showPurse();
  if (!state.finished && Object.values(state.quest).every(Boolean)) {
    state.finished = true;
    lightTheLane();
    setTimeout(() => say('done'), 700);
  }
}

function lightTheLane() {
  const warm = [0xffd27a, 0xff9f5a, 0xfff0c0, 0xff7a6a];
  for (let i = 0; i < 48; i++) setTimeout(() => {
    stringLights.setColorAt(i, new THREE.Color(warm[i % 4]));
    stringLights.instanceColor.needsUpdate = true;
  }, reducedQuery.matches ? 0 : i * 35);
}

const PRICES = { lantern: 3, candle: 1, chestnuts: 2 };
function buy(form) {
  // Not form.elements.item: that's the collection's own item() method.
  const goods = form.elements.namedItem('goods');
  const item = goods.value;
  const out = form.elements.namedItem('said');
  if (state.coins < PRICES[item]) { out.value = 'Not enough coins.'; say('broke'); return; }
  state.coins -= PRICES[item];
  state.bag.push(item);
  out.value = `Bought: ${goods.selectedOptions[0].textContent.split(',')[0]}.`;
  addToCounter(item);
  if (item === 'lantern') tick('lantern');
  showPurse();
  reach();
  say('bought');
}

function addToCounter(item) {
  const n = state.bag.length - 1;
  let mesh;
  if (item === 'lantern') {
    mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.18, 12), new THREE.MeshBasicMaterial({ color: 0xffb35a }));
  } else if (item === 'candle') {
    mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 10), new THREE.MeshStandardMaterial({ color: 0xf3e2b0 }));
  } else {
    mesh = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 12), new THREE.MeshStandardMaterial({ color: 0xc9a46a }));
    mesh.rotation.x = Math.PI;
  }
  mesh.position.set(-0.75 + (n % 6) * 0.2, 1.1, 0.72 - Math.floor(n / 6) * 0.14);
  mesh.userData.noOcclude = true;
  scene.add(mesh);
}

function showPurse() {
  const done = Object.values(state.quest).filter(Boolean).length;
  purse.textContent = `${state.coins} coins · bag: ${state.bag.length ? state.bag.join(', ') : 'empty'} · quest ${done} of 3`;
}

function showSource() {
  sourcePill.textContent = state.source === 'model'
    ? 'Answering: the browser’s built-in model, streamed'
    : 'Answering: written dialogue, streamed in token-sized pieces';
}

// Moss raises an arm when handing something over.
function reach() { moss.reachUntil = performance.now() + 900; }

// #region events
// One listener for everything Moss says or hands over, wherever it is now.
canvas.addEventListener('click', (e) => {
  const sayBtn = e.target.closest('button[data-say]');
  if (sayBtn) { say(sayBtn.dataset.say, sayBtn.textContent.trim()); return; }
  const place = e.target.closest('button[data-place]');
  if (place) {
    place.classList.add('found');
    if (place.dataset.place === 'bridge') { tick('bridge'); if (!state.finished) say('bridge', 'Is this the old bridge?'); }
    return;
  }
  const link = e.target.closest('a[href="#map"]');
  if (link) { e.preventDefault(); say('map', 'Show me the map'); }
});
canvas.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-give="shop"]');
  if (form) { e.preventDefault(); buy(form); }
});
canvas.addEventListener('change', (e) => {
  const box = e.target.closest('[data-give="quest"] input[type="checkbox"]');
  if (box) box.checked = state.quest[box.name]; // ticked by doing, not by clicking
});
askForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const line = askForm.elements.line.value.trim();
  if (!line) return;
  askForm.elements.line.value = '';
  say(matchLine(line), line);
});
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  state.lookTarget.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
});
// #endregion events

// ------------------------------------------------------------------ frame loop

function frame(now) {
  state.raf = 0;
  if (state.lost || !state.onScreen) return;
  const dt = Math.min(0.05, (now - state.last) / 1000 || 0.016);
  state.last = now;
  const still = reducedQuery.matches;
  const t = now / 1000;
  // Talking: the mouth follows how much text has just arrived.
  state.talk = Math.max(0, state.talk - dt * 2.2);
  const open = state.talking ? 0.12 + state.talk * 0.7 * (0.6 + 0.4 * Math.sin(t * 28)) : 0.12;
  moss.mouth.scale.y += (open - moss.mouth.scale.y) * Math.min(1, dt * 18);
  // Blink every few seconds.
  if (t > moss.blinkAt + 0.12) moss.blinkAt = t + 2.5 + Math.random() * 3;
  const shut = t >= moss.blinkAt && !still;
  for (const lid of moss.lids) lid.scale.y = shut ? 1 : 0.15;
  // Look towards the pointer, breathe, reach.
  state.look.lerp(state.lookTarget, Math.min(1, dt * 4));
  moss.headPivot.rotation.y = state.look.x * 0.45;
  moss.headPivot.rotation.x = -state.look.y * 0.18;
  moss.body.scale.y = still ? 1 : 1 + Math.sin(t * 1.8) * 0.012;
  const reaching = (moss.reachUntil ?? 0) > now;
  const arm = moss.arms[1];
  arm.rotation.x += ((reaching ? -1.25 : 0) - arm.rotation.x) * Math.min(1, dt * 8);
  moss.arms[0].rotation.x = still ? 0 : Math.sin(t * 1.3) * 0.05;
  lampLight.intensity = still ? 9 : 9 + Math.sin(t * 7.3) * 0.5 + Math.sin(t * 13.1) * 0.3;
  stepTweens(now);
  surfaces.update();
  renderer.render(scene, camera);
  state.raf = requestAnimationFrame(frame);
}

function start() {
  if (!state.raf && renderer && !state.lost) { state.last = performance.now(); state.raf = requestAnimationFrame(frame); }
}

// ------------------------------------------------------------------ start

async function init() {
  if (!html3d.paint || !html3d.webgl) {
    fallback.hidden = false;
    fallback.append(bubble);
    hud.textContent = 'This browser has no HTML-in-canvas WebGL upload, so Moss talks in plain HTML below.';
  } else {
    buildScene();
    new ResizeObserver(() => { placeBubble(); }).observe(bubble);
    new ResizeObserver(() => layout()).observe(viewport);
    layout();
    new IntersectionObserver(([en]) => { state.onScreen = en.isIntersecting; if (state.onScreen) start(); }, { rootMargin: '100px' }).observe(stageEl);
    start();
    hud.textContent = 'Tap a reply in the bubble, or type in its box.';
  }
  showPurse();
  showSource();
  say('hello');
  const m = await modelState();
  $('model-state').textContent = m;
  if (m === 'available') { state.source = 'model'; showSource(); }
  if (m === 'downloadable' || m === 'downloading') offerDownload();
}

// #region download
/** The model has to be fetched once, and only after a press. */
function offerDownload() {
  const btn = $('get-model');
  btn.hidden = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await LanguageModel.create({
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        monitor: (m) => m.addEventListener('downloadprogress', (e) => { $('model-state').textContent = `downloading ${Math.round(e.loaded * 100)}%`; }),
      });
      $('model-state').textContent = await modelState();
      if ($('model-state').textContent === 'available') { state.source = 'model'; showSource(); btn.hidden = true; }
    } catch (err) {
      $('model-state').textContent = `download failed: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  }, { once: true });
}
// #endregion download

init();
window.__character = { state, cards, get bubbleMesh() { return bubbleMesh; }, get surfaces() { return surfaces; }, get camera() { return camera; } };

runTests($('tests'), checks({ bubble, canvas, get bubbleMesh() { return bubbleMesh; }, get camera() { return camera; }, get surfaces() { return surfaces; } }));
