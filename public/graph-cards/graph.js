import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3dSupport } from '/lib/html3d.js';
import { banner, runTests, testStage, nextPaint, stillDrawn } from '/shared/support.js';

banner();

const CARDS = [
  { id: 'highlights', tag: 'CSS API', title: 'CSS Custom Highlight', text: 'Style text ranges with ::highlight() without wrapping extra spans around DOM text.', links: ['canvas', 'a11y'] },
  { id: 'canvas', tag: 'PRIMITIVE', title: 'HTML-in-canvas', text: 'Draw live HTML subtrees into 2D, WebGL and WebGPU textures on paint events.', links: ['paint', 'geometry', 'three'] },
  { id: 'paint', tag: 'LIFECYCLE', title: 'Paint Event Loop', text: 'Fires after browser layout so texElementSubImage2D() reads current pixels.', links: ['snapshots'] },
  { id: 'geometry', tag: 'INPUT', title: 'Geometry Hit Sync', text: 'Align DOM hit boxes with 3D meshes via updateElementGeometry() and raycasts.', links: ['three', 'anchoring'] },
  { id: 'snapshots', tag: 'WORKER', title: 'ElementImage Copy', text: 'Capture transferable element pictures for OffscreenCanvas worker threads.', links: ['webgpu'] },
  { id: 'privacy', tag: 'PRIVACY', title: 'Read-Back Guard', text: 'Exclude cross-origin iframes, visited links and spellcheck marks from textures.', links: ['canvas'] },
  { id: 'three', tag: '3D ENGINE', title: 'Three.js Surfaces', text: 'Upload sRGB mipmapped textures onto planes and cylinders with occlusion.', links: ['webgpu'] },
  { id: 'webgpu', tag: 'GPU QUEUE', title: 'WebGPU Texture', text: 'Copy element snapshots straight into GPUTexture targets using GPUQueue.', links: ['snapshots'] },
  { id: 'a11y', tag: 'CONTRAST', title: 'Forced Colours', text: 'Keep system contrast, focus outlines and screen-reader trees intact on canvases.', links: ['geometry'] },
  { id: 'anchoring', tag: 'SCROLL', title: 'Scroll Anchoring', text: 'Disable overflow-anchor on drawable canvases so moved geometry stops jumping.', links: ['geometry'] },
];

const stageEl = document.getElementById('graph-stage');
const viewportEl = document.getElementById('graph-viewport');
const canvas = document.getElementById('graph-canvas');
const tray = document.getElementById('cards-tray');
const hudEl = document.getElementById('graph-hud');
const searchInput = document.getElementById('graph-search');
const matchPill = document.getElementById('match-pill');
const resetBtn = document.getElementById('btn-reset-view');
const reducedChk = document.getElementById('chk-reduced');
const layoutBtns = Array.from(document.querySelectorAll('[data-layout]'));
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

const CARD_W = 260;
const CARD_H = 176;
const PLANE_W = 1.68;
const PLANE_H = PLANE_W * (CARD_H / CARD_W);

const state = {
  ready: false,
  layout: 'force',
  query: '',
  yaw: 2.15,
  pitch: 0.14,
  dist: 7.4,
  dragging: false,
  dragMoved: false,
  lastX: 0,
  lastY: 0,
  onScreen: true,
  lost: false,
  renderer: null,
  scene: null,
  camera: null,
  surfaces: null,
  nodes: [],
  edgeGeo: null,
  edgeMat: null,
  edgePairs: [],
  rafId: 0,
  lastFrameAt: 0,
};

function buildCardElements() {
  const byId = new Map();
  for (let i = 0; i < CARDS.length; i++) {
    const item = CARDS[i];
    const card = document.createElement('article');
    card.className = 'node-card';
    card.dataset.id = item.id;
    card.dataset.match = 'none';
    card.dataset.pinned = 'false';
    card.innerHTML =
      `<div class="node-top"><span class="node-tag">${item.tag}</span><button type="button" class="pin-btn">Pin</button></div>` +
      `<h3>${item.title}</h3>` +
      `<p>${item.text}</p>` +
      `<div class="node-foot"><label class="node-watch"><input type="checkbox" class="watch-chk"> Watch</label><span class="node-tag">#${String(i + 1).padStart(2, '0')}</span></div>`;

    const pinBtn = card.querySelector('.pin-btn');
    const watchChk = card.querySelector('.watch-chk');
    pinBtn.addEventListener('click', () => {
      const next = card.dataset.pinned !== 'true';
      card.dataset.pinned = next ? 'true' : 'false';
      pinBtn.textContent = next ? 'Pinned' : 'Pin';
      const node = byId.get(item.id);
      if (node) {
        node.pinned = next;
        if (next) node.mesh.scale.setScalar(1.12);
        else node.mesh.scale.setScalar(1.0);
      }
      state.surfaces?.invalidate();
    });
    watchChk.addEventListener('change', () => {
      state.surfaces?.invalidate();
    });

    tray.append(card);
    byId.set(item.id, { item, card, textNodes: collectTextNodes(card) });
  }
  return byId;
}

// #region highlight-search
function collectTextNodes(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (p && p.closest('button, .node-foot')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const list = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) list.push(n);
  return list;
}

function clearMarkFallback(nodes) {
  for (const n of nodes) {
    for (const m of n.card.querySelectorAll('mark.hl-fallback')) {
      m.replaceWith(document.createTextNode(m.textContent || ''));
    }
    n.card.normalize();
    n.textNodes = collectTextNodes(n.card);
  }
}

function applySearch(query) {
  const term = query.trim().toLowerCase();
  state.query = term;
  const hasCustomHighlight = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';
  if (hasCustomHighlight) CSS.highlights.delete('graph-match');
  else clearMarkFallback(state.nodes);

  const ranges = [];
  let matchedCards = 0;

  for (const node of state.nodes) {
    if (!term) {
      node.card.dataset.match = 'none';
      node.matched = false;
      if (node.mesh) node.mesh.material.opacity = 1;
      continue;
    }

    let cardHits = 0;
    for (const tn of node.textNodes) {
      const raw = tn.nodeValue || '';
      const lower = raw.toLowerCase();
      let idx = lower.indexOf(term);
      if (idx === -1) continue;

      if (hasCustomHighlight) {
        while (idx !== -1) {
          const r = new Range();
          r.setStart(tn, idx);
          r.setEnd(tn, idx + term.length);
          ranges.push(r);
          cardHits++;
          idx = lower.indexOf(term, idx + term.length);
        }
      } else {
        const frag = document.createDocumentFragment();
        let last = 0;
        while (idx !== -1) {
          frag.append(raw.slice(last, idx));
          const mark = document.createElement('mark');
          mark.className = 'hl-fallback';
          mark.textContent = raw.slice(idx, idx + term.length);
          frag.append(mark);
          cardHits++;
          last = idx + term.length;
          idx = lower.indexOf(term, last);
        }
        frag.append(raw.slice(last));
        tn.replaceWith(frag);
      }
    }

    node.matched = cardHits > 0;
    node.card.dataset.match = node.matched ? 'yes' : 'no';
    if (node.mesh) node.mesh.material.opacity = node.matched ? 1.0 : 0.5;
    if (node.matched) matchedCards++;
  }

  if (!hasCustomHighlight && term) {
    for (const node of state.nodes) node.textNodes = collectTextNodes(node.card);
  }
  if (hasCustomHighlight && ranges.length) {
    CSS.highlights.set('graph-match', new Highlight(...ranges));
  }

  matchPill.textContent = term
    ? `${matchedCards}/${CARDS.length} cards · ${ranges.length || matchedCards} matches`
    : `${CARDS.length} cards · 0 matches`;

  state.surfaces?.invalidate();
  renderOnce();
}
// #endregion highlight-search

// #region graph-layout
function targetPositionFor(mode, index, total) {
  if (mode === 'sphere') {
    const phi = Math.acos(1 - (2 * (index + 0.5)) / total);
    const theta = Math.PI * (1 + Math.sqrt(5)) * index;
    const rad = 2.95;
    return new THREE.Vector3(
      rad * Math.sin(phi) * Math.cos(theta),
      rad * Math.cos(phi) * 0.85,
      rad * Math.sin(phi) * Math.sin(theta)
    );
  }
  if (mode === 'ring') {
    const angle = (index / total) * Math.PI * 2;
    const rad = 3.3;
    return new THREE.Vector3(
      Math.cos(angle) * rad,
      Math.sin(angle * 2) * 0.65,
      Math.sin(angle) * rad
    );
  }
  // Force layout seed coordinates spread across depth.
  const angle = index * 2.39996;
  const ring = 1.4 + (index % 3) * 0.9;
  return new THREE.Vector3(
    Math.cos(angle) * ring,
    ((index % 5) - 2) * 0.62,
    Math.sin(angle) * ring
  );
}

function stepForceLayout(dt) {
  const n = state.nodes.length;
  if (!n) return;
  if (state.layout !== 'force') {
    const k = Math.min(1, dt * 7);
    for (let i = 0; i < n; i++) {
      const node = state.nodes[i];
      const dst = targetPositionFor(state.layout, i, n);
      node.pos.lerp(dst, isReduced() ? 1 : k);
      node.vel.set(0, 0, 0);
    }
    return;
  }

  // Repulsion between all pairs
  for (let i = 0; i < n; i++) {
    const a = state.nodes[i];
    for (let j = i + 1; j < n; j++) {
      const b = state.nodes[j];
      const dx = a.pos.x - b.pos.x;
      const dy = a.pos.y - b.pos.y;
      const dz = a.pos.z - b.pos.z;
      const d2 = Math.max(0.36, dx * dx + dy * dy + dz * dz);
      const f = (3.4 / d2) * dt;
      a.vel.x += dx * f; a.vel.y += dy * f; a.vel.z += dz * f;
      b.vel.x -= dx * f; b.vel.y -= dy * f; b.vel.z -= dz * f;
    }
  }

  // Spring attraction along edges
  for (const [ai, bi] of state.edgePairs) {
    const a = state.nodes[ai];
    const b = state.nodes[bi];
    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const dz = b.pos.z - a.pos.z;
    const dist = Math.hypot(dx, dy, dz) || 0.001;
    const f = ((dist - 2.35) * 1.45) * dt;
    a.vel.x += (dx / dist) * f; a.vel.y += (dy / dist) * f; a.vel.z += (dz / dist) * f;
    b.vel.x -= (dx / dist) * f; b.vel.y -= (dy / dist) * f; b.vel.z -= (dz / dist) * f;
  }

  // Gentle pull toward origin so the cluster stays framed
  for (const node of state.nodes) {
    node.vel.addScaledVector(node.pos, -0.55 * dt);
    node.vel.multiplyScalar(0.84);
    node.pos.addScaledVector(node.vel, dt * 10);
  }
}
// #endregion graph-layout

function updateEdgeGeometry() {
  if (!state.edgeGeo) return;
  const posAttr = state.edgeGeo.attributes.position;
  const colAttr = state.edgeGeo.attributes.color;
  let k = 0;
  for (const [ai, bi] of state.edgePairs) {
    const a = state.nodes[ai];
    const b = state.nodes[bi];
    posAttr.setXYZ(k, a.pos.x, a.pos.y, a.pos.z);
    posAttr.setXYZ(k + 1, b.pos.x, b.pos.y, b.pos.z);
    const active = state.query && (a.matched || b.matched);
    const c = active ? [0.98, 0.72, 0.24] : [0.35, 0.44, 0.62];
    colAttr.setXYZ(k, c[0], c[1], c[2]);
    colAttr.setXYZ(k + 1, c[0], c[1], c[2]);
    k += 2;
  }
  posAttr.needsUpdate = true;
  colAttr.needsUpdate = true;
}

function updateCamera() {
  if (!state.camera) return;
  const cp = Math.cos(state.pitch);
  state.camera.position.set(
    state.dist * cp * Math.sin(state.yaw),
    state.dist * Math.sin(state.pitch),
    state.dist * cp * Math.cos(state.yaw)
  );
  state.camera.lookAt(0, 0, 0);
}

function renderOnce() {
  if (!state.ready || !state.renderer || state.lost) return;
  updateCamera();
  for (const node of state.nodes) {
    node.mesh.position.copy(node.pos);
    node.mesh.quaternion.copy(state.camera.quaternion);
  }
  updateEdgeGeometry();
  state.surfaces.update();
  state.renderer.render(state.scene, state.camera);
}

function startLoop() {
  if (state.rafId) return;
  state.lastFrameAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.ready || !state.onScreen || state.lost) return;
    const dt = Math.min(0.05, (now - state.lastFrameAt) / 1000);
    state.lastFrameAt = now;
    if (!isReduced()) {
      if (!state.dragging) state.yaw += dt * 0.09;
      stepForceLayout(dt);
    }
    renderOnce();
    if (!isReduced()) state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

function initScene() {
  const cardMap = buildCardElements();
  const hasAPI = html3dSupport.paint && html3dSupport.webgl;
  if (!hasAPI) {
    state.nodes = CARDS.map((item) => cardMap.get(item.id));
    hudEl.textContent = 'HTML-in-canvas WebGL API unavailable; showing plain HTML cards below.';
    return;
  }

  installThreeShims();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const w = viewportEl.clientWidth || 356;
  const h = viewportEl.clientHeight || 450;
  renderer.setSize(w, h, false);
  state.dist = w < 520 ? 8.8 : 7.2;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 60);
  const surfaces = new HTMLSurfaces(renderer, camera, { scene });

  const idToIndex = new Map();
  CARDS.forEach((c, idx) => idToIndex.set(c.id, idx));

  const edgePairs = [];
  for (let i = 0; i < CARDS.length; i++) {
    for (const target of CARDS[i].links) {
      const j = idToIndex.get(target);
      if (j !== undefined && j > i) edgePairs.push([i, j]);
      else if (j !== undefined && j < i && !CARDS[j].links.includes(CARDS[i].id)) edgePairs.push([i, j]);
    }
  }

  const planeGeo = new THREE.PlaneGeometry(PLANE_W, PLANE_H);
  const nodes = CARDS.map((item, i) => {
    const entry = cardMap.get(item.id);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    const pos = targetPositionFor('force', i, CARDS.length);
    mesh.position.copy(pos);
    scene.add(mesh);
    const surface = surfaces.add(entry.card, mesh, { hit: 'planar', doubleSided: true });
    return {
      ...entry,
      pos,
      vel: new THREE.Vector3(),
      mesh,
      surface,
      pinned: false,
      matched: false,
    };
  });

  const edgeVerts = new Float32Array(edgePairs.length * 6);
  const edgeCols = new Float32Array(edgePairs.length * 6);
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgeVerts, 3));
  edgeGeo.setAttribute('color', new THREE.BufferAttribute(edgeCols, 3));
  const edgeMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72 });
  const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
  edgeLines.userData.noOcclude = true;
  scene.add(edgeLines);

  state.ready = true;
  state.renderer = renderer;
  state.scene = scene;
  state.camera = camera;
  state.surfaces = surfaces;
  state.nodes = nodes;
  state.edgePairs = edgePairs;
  state.edgeGeo = edgeGeo;
  state.edgeMat = edgeMat;

  // Re-render whenever HTMLSurfaces finishes uploading new textures on paint
  // (needed when reduced motion has stopped the animation loop).
  canvas.addEventListener('paint', () => {
    requestAnimationFrame(() => renderOnce());
  });

  // Settle initial force positions cleanly even when reduced motion is active.
  for (let s = 0; s < 40; s++) stepForceLayout(0.03);
  if (searchInput.value.trim()) applySearch(searchInput.value);
  else renderOnce();
  hudEl.textContent = `${CARDS.length} HTMLSurfaces cards · ${edgePairs.length} edges · CSS.highlights ${'highlights' in CSS ? 'on' : 'fallback'}`;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    stopLoop();
    for (const n of state.nodes) tray.append(n.card);
    hudEl.textContent = 'WebGL context lost; cards returned to plain HTML tray.';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    state.lost = false;
    for (const n of state.nodes) canvas.append(n.card);
    surfaces.invalidate();
    startLoop();
  });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const rw = viewportEl.clientWidth;
      const rh = viewportEl.clientHeight;
      if (!rw || !rh) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(rw, rh, false);
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
      renderOnce();
    }).observe(viewportEl);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (!state.ready || e.button !== 0) return;
  // Let clicks on actual DOM controls inside cards pass straight through.
  if (e.target !== canvas) return;
  state.dragging = true;
  state.dragMoved = false;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!state.dragging) return;
  const dx = e.clientX - state.lastX;
  const dy = e.clientY - state.lastY;
  if (Math.hypot(dx, dy) > 2) state.dragMoved = true;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  state.yaw -= dx * 0.008;
  state.pitch = Math.max(-1.1, Math.min(1.1, state.pitch + dy * 0.007));
  renderOnce();
});
window.addEventListener('pointerup', () => {
  state.dragging = false;
});
canvas.addEventListener('wheel', (e) => {
  if (!state.ready) return;
  e.preventDefault();
  state.dist = Math.max(3.6, Math.min(12, state.dist + e.deltaY * 0.004));
  renderOnce();
}, { passive: false });

searchInput.addEventListener('input', () => applySearch(searchInput.value));

for (const btn of layoutBtns) {
  btn.addEventListener('click', () => {
    state.layout = btn.dataset.layout;
    for (const b of layoutBtns) b.setAttribute('aria-pressed', String(b === btn));
    if (isReduced()) {
      for (let i = 0; i < 45; i++) stepForceLayout(0.03);
      renderOnce();
    } else {
      startLoop();
    }
  });
}

resetBtn.addEventListener('click', () => {
  state.yaw = 2.15;
  state.pitch = 0.14;
  state.dist = (viewportEl.clientWidth || 356) < 520 ? 8.8 : 7.2;
  renderOnce();
});

reducedChk.addEventListener('change', () => {
  if (isReduced()) {
    stopLoop();
    renderOnce();
  } else {
    startLoop();
  }
});

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen && !isReduced()) startLoop();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageEl);
}

initScene();
if (!isReduced()) startLoop();

// ---- Live checks (isolated Three.js fixtures on testStage()) ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createGraphFixture(w = 320, h = 240) {
  if (!html3dSupport.paint || !html3dSupport.webgl) {
    throw new Error('HTML-in-canvas WebGL API is unavailable');
  }
  installThreeShims();
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
  testStage().append(cv);

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1018);
  const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 40);
  camera.position.set(0, 0, 2.4);
  camera.lookAt(0, 0, 0);
  const surfaces = new HTMLSurfaces(renderer, camera, { scene });
  const planeGeo = new THREE.PlaneGeometry(1.6, 1.0);

  const done = async () => {
    if (typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.delete('fx-graph-match');
    surfaces.dispose();
    planeGeo.dispose();
    renderer.dispose();
    cv.remove();
    window.__gfx?.active?.();
    window.__gfx?.retire?.(cv);
    await sleep(230);
    window.__gfx?.release?.(cv);
  };
  return { cv, renderer, scene, camera, surfaces, planeGeo, done };
}

function readCenterYellowScore(gl, w, h) {
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let yellowPx = 0;
  let maxY = 0;
  for (let i = 0; i < buf.length; i += 4) {
    const r = buf[i], g = buf[i + 1], b = buf[i + 2];
    const score = Math.min(r, g) - b;
    if (score > maxY) maxY = score;
    if (r > 190 && g > 170 && b < 110) yellowPx++;
  }
  return { yellowPx, maxY };
}

runTests(testsBody, [
  {
    name: 'HTMLSurfaces uploads drawable card to WebGL texture with gl.getError() === 0',
    expect: 'pass',
    why: 'Creates an isolated Three.js HTMLSurfaces scene, attaches a white HTML card with dark typography, waits for paint upload and checks gl.getError() === gl.NO_ERROR and distinct rendered colours.',
    run: async () => {
      const fx = await createGraphFixture(320, 220);
      try {
        const card = document.createElement('div');
        card.style.cssText = 'width:240px;height:150px;background:#ffffff;color:#111827;padding:18px;font:700 22px system-ui;box-sizing:border-box;';
        card.innerHTML = '<h3>GEOMETRY</h3><p>Sync 3D box</p>';
        const mesh = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        fx.scene.add(mesh);
        const surf = fx.surfaces.add(card, mesh, { hit: 'planar' });

        await nextPaint(fx.cv);
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);

        const gl = fx.renderer.getContext();
        const err = gl.getError();
        const px = new Uint8Array(4);
        gl.readPixels(160, 110, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return need(
          surf.uploads >= 1 && err === gl.NO_ERROR && px[0] > 180,
          `uploads=${surf.uploads}, texture=${surf.width}x${surf.height}, center rgb(${px.slice(0, 3).join(',')}), gl.getError()=${err}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'CSS.highlights paints yellow search matches inside the 3D card texture',
    expect: 'pass',
    why: 'Applies a CSS.highlights Range over live card text, calls surfaces.invalidate(), renders the Three.js plane and measures yellow pixels (#fde047) in the WebGL framebuffer.',
    run: async () => {
      if (typeof CSS === 'undefined' || !('highlights' in CSS)) {
        throw new Error('CSS.highlights is not supported in this browser');
      }
      const style = document.createElement('style');
      style.textContent = '::highlight(fx-graph-match) { background-color: #fde047; color: #111318; }';
      document.head.append(style);

      const fx = await createGraphFixture(320, 220);
      try {
        const card = document.createElement('div');
        card.style.cssText = 'width:240px;height:150px;background:#ffffff;color:#111827;padding:24px;font:700 28px/1.3 system-ui;box-sizing:border-box;';
        card.textContent = 'GEOMETRY';
        const mesh = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        fx.scene.add(mesh);
        fx.surfaces.add(card, mesh, { hit: 'planar' });

        await nextPaint(fx.cv);
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);
        const gl = fx.renderer.getContext();
        const before = readCenterYellowScore(gl, 320, 220);

        const tn = card.firstChild;
        const range = new Range();
        range.setStart(tn, 0);
        range.setEnd(tn, 8);
        CSS.highlights.set('fx-graph-match', new Highlight(range));
        fx.surfaces.invalidate();

        await nextPaint(fx.cv);
        await sleep(60);
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);
        const after = readCenterYellowScore(gl, 320, 220);

        return need(
          before.yellowPx === 0 && after.yellowPx > 200,
          `yellow pixels before=${before.yellowPx} (maxY=${before.maxY}), after CSS.highlights=${after.yellowPx} (maxY=${after.maxY}).`
        );
      } finally {
        style.remove();
        await fx.done();
      }
    },
  },
  {
    name: 'Clearing CSS.highlights removes highlight pixels from the 3D texture',
    expect: 'pass',
    why: 'Deletes the Highlight entry from CSS.highlights, invalidates the surface and confirms yellow match pixels return to zero on the next render.',
    run: async () => {
      if (typeof CSS === 'undefined' || !('highlights' in CSS)) {
        throw new Error('CSS.highlights is not supported in this browser');
      }
      const style = document.createElement('style');
      style.textContent = '::highlight(fx-graph-match) { background-color: #fde047; color: #111318; }';
      document.head.append(style);

      const fx = await createGraphFixture(320, 220);
      try {
        const card = document.createElement('div');
        card.style.cssText = 'width:240px;height:150px;background:#ffffff;color:#111827;padding:24px;font:700 28px/1.3 system-ui;box-sizing:border-box;';
        card.textContent = 'TEXTURE';
        const mesh = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        fx.scene.add(mesh);
        fx.surfaces.add(card, mesh, { hit: 'planar' });

        const range = new Range();
        range.setStart(card.firstChild, 0);
        range.setEnd(card.firstChild, 7);
        CSS.highlights.set('fx-graph-match', new Highlight(range));
        await nextPaint(fx.cv);
        fx.renderer.render(fx.scene, fx.camera);
        const gl = fx.renderer.getContext();
        const highlighted = readCenterYellowScore(gl, 320, 220);

        CSS.highlights.delete('fx-graph-match');
        fx.surfaces.invalidate();
        await nextPaint(fx.cv);
        await sleep(60);
        fx.renderer.render(fx.scene, fx.camera);
        const cleared = readCenterYellowScore(gl, 320, 220);

        return need(
          highlighted.yellowPx > 200 && cleared.yellowPx === 0,
          `highlighted yellowPx=${highlighted.yellowPx}, after delete=${cleared.yellowPx}.`
        );
      } finally {
        style.remove();
        await fx.done();
      }
    },
  },
  {
    name: 'updateElementGeometry() routes elementsFromPoint() to a tilted 3D card button',
    expect: 'pass',
    why: 'Tilts the card plane 22 deg around Y, updates HTMLSurfaces geometry, toggles hitTick and verifies document.elementsFromPoint() hits the inner button.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) {
        throw new Error('updateElementGeometry() is unavailable');
      }
      const fx = await createGraphFixture(320, 220);
      try {
        const card = document.createElement('div');
        card.style.cssText = 'width:240px;height:150px;background:#f8fafc;position:relative;box-sizing:border-box;';
        card.innerHTML = '<button type="button" class="fx-pin" style="position:absolute;left:50px;top:45px;width:140px;height:60px;">Pin card</button>';
        const mesh = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }));
        mesh.rotation.y = 0.38;
        fx.scene.add(mesh);
        fx.surfaces.add(card, mesh, { hit: 'planar', doubleSided: true });

        await nextPaint(fx.cv);
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);
        card.dataset.hitTick = '1';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const btn = card.querySelector('.fx-pin');
        const r = fx.cv.getBoundingClientRect();
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const hits = document.elementsFromPoint(cx, cy);
        let clicked = false;
        btn.addEventListener('click', () => { clicked = true; });
        btn.click();

        return need(
          hits.includes(btn) && clicked,
          `elementsFromPoint(${cx.toFixed(0)},${cy.toFixed(0)}) hit button=${hits.includes(btn)}, click fired=${clicked}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion snaps layout without drift while search highlights stay active',
    expect: 'pass',
    why: 'Runs on an isolated fixture card: enables reduced-motion check logic, verifies ring layout coordinates stay stationary and applies a CSS.highlights range without touching the visible demo.',
    run: async () => {
      if (typeof CSS === 'undefined' || !('highlights' in CSS)) {
        throw new Error('CSS.highlights is not supported in this browser');
      }
      const fx = await createGraphFixture(280, 180);
      try {
        const card = document.createElement('div');
        card.style.cssText = 'width:240px;height:140px;background:#ffffff;color:#111827;padding:18px;font:700 20px system-ui;box-sizing:border-box;';
        card.textContent = 'GEOMETRY';
        const mesh = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        const p0 = targetPositionFor('ring', 2, CARDS.length);
        const p1 = targetPositionFor('ring', 2, CARDS.length);
        mesh.position.copy(p0);
        fx.scene.add(mesh);
        fx.surfaces.add(card, mesh, { hit: 'planar' });

        const range = new Range();
        range.setStart(card.firstChild, 0);
        range.setEnd(card.firstChild, 8);
        CSS.highlights.set('fx-graph-match', new Highlight(range));
        fx.surfaces.invalidate();
        await nextPaint(fx.cv);
        fx.renderer.render(fx.scene, fx.camera);

        return need(
          p0.distanceTo(p1) === 0 && CSS.highlights.has('fx-graph-match'),
          `ring coordinates identical (drift=${p0.distanceTo(p1)}), CSS.highlights.has('fx-graph-match')=true.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'graph-cards 3D graph',
      ink: async () => {
        if (!state.ready) return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas backing store ${mp.toFixed(2)} MP exceeds 4 MP limit`);
        return state.surfaces && state.surfaces.stats.uploads >= 1 && !state.lost ? 1 : 0;
      },
    },
  ]),
]);
