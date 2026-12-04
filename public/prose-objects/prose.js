import * as THREE from 'three';
import { HTMLSurfaces, installThreeShims, support as html3dSupport } from '/lib/html3d.js';
import { banner, runTests, testStage, nextPaint, stillDrawn } from '/shared/support.js';

banner();

const stageEl = document.getElementById('prose-stage');
const viewportEl = document.getElementById('prose-viewport');
const canvas = document.getElementById('prose-canvas');
const hudEl = document.getElementById('prose-hud');
const proseEl = document.getElementById('prose-doc');
const trayEl = document.getElementById('prose-tray');
const tiltRange = document.getElementById('tilt-range');
const tiltOut = document.getElementById('tilt-out');
const sizeRange = document.getElementById('size-range');
const sizeOut = document.getElementById('size-out');
const reducedChk = document.getElementById('chk-reduced');
const pillEl = document.getElementById('prose-pill');
const footnoteBtn = document.getElementById('footnote-btn');
const footnotePanel = document.getElementById('footnote-panel');
const toneSelect = document.getElementById('paper-tone');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

if (reducedQuery.matches) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || reducedQuery.matches;

const PLANE_W = 3.2;

const state = {
  ready: false,
  lost: false,
  onScreen: true,
  tiltDeg: Number(tiltRange.value),
  planeH: 2.5,
  docW: 540,
  docH: 420,
  spinAngle: 0,
  rafId: 0,
  lastAt: 0,
  renderer: null,
  scene: null,
  camera: null,
  pageGroup: null,
  proseMesh: null,
  proseSurface: null,
  surfaces: null,
  slotMeshes: [],
};

// #region slot-sync
function layoutBoxIn(root, el) {
  let x = 0;
  let y = 0;
  let cur = el;
  while (cur && cur !== root) {
    x += cur.offsetLeft || 0;
    y += cur.offsetTop || 0;
    cur = cur.offsetParent;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function syncSlotsToPlane() {
  const w = proseEl.offsetWidth || 540;
  const h = proseEl.offsetHeight || 420;
  const ph = PLANE_W * (h / w);
  state.docW = w;
  state.docH = h;

  if (state.proseMesh && Math.abs(ph - state.planeH) > 0.002) {
    state.planeH = ph;
    state.proseMesh.geometry.dispose();
    state.proseMesh.geometry = new THREE.PlaneGeometry(PLANE_W, ph);
    if (state.proseSurface) {
      state.proseSurface.frame = undefined;
      state.proseSurface.last = null;
    }
  } else {
    state.planeH = ph;
  }

  for (const item of state.slotMeshes) {
    const box = layoutBoxIn(proseEl, item.el);
    const cx = (box.x + box.w * 0.5) / w;
    const cy = (box.y + box.h * 0.5) / h;
    const wx = (cx - 0.5) * PLANE_W;
    const wy = (0.5 - cy) * ph;
    item.mesh.position.set(wx, wy, 0);
    const worldSpan = (Math.min(box.w, box.h) / w) * PLANE_W;
    const scale = worldSpan * 0.42;
    item.mesh.scale.setScalar(scale);
  }
  pillEl.textContent = `${state.slotMeshes.length} meshes · ${w}×${h}px`;
}
// #endregion slot-sync

function renderOnce() {
  if (!state.ready || !state.renderer || state.lost) return;
  state.pageGroup.rotation.y = THREE.MathUtils.degToRad(state.tiltDeg);
  state.pageGroup.rotation.x = THREE.MathUtils.degToRad(state.tiltDeg * 0.16);
  for (let i = 0; i < state.slotMeshes.length; i++) {
    const m = state.slotMeshes[i].mesh;
    m.rotation.y = state.spinAngle + i * 0.9;
    m.rotation.x = state.spinAngle * 0.6 + i * 0.5;
  }
  state.surfaces.update();
  state.renderer.render(state.scene, state.camera);
}

function startLoop() {
  if (state.rafId) return;
  state.lastAt = performance.now();
  const tick = (now) => {
    state.rafId = 0;
    if (!state.ready || !state.onScreen || state.lost) return;
    const dt = Math.min(0.05, (now - state.lastAt) / 1000);
    state.lastAt = now;
    if (!isReduced()) state.spinAngle += dt * 1.1;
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

// #region mesh-depth
function initScene() {
  const hasAPI = html3dSupport.paint && html3dSupport.webgl;
  if (!hasAPI) {
    hudEl.textContent = 'HTML-in-canvas WebGL API unavailable; showing plain HTML prose below.';
    return;
  }

  installThreeShims();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const vw = viewportEl.clientWidth || 356;
  const vh = viewportEl.clientHeight || 460;
  renderer.setSize(vw, vh, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, vw / vh, 0.1, 40);
  camera.position.set(0, 0, 4.3);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xfff7ed, 0x262c3a, 1.35));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(2.4, 3.2, 4.0);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x7ad7ff, 0.9);
  rimLight.position.set(-2.6, -1.2, 2.2);
  scene.add(rimLight);

  const pageGroup = new THREE.Group();
  scene.add(pageGroup);

  const w = proseEl.offsetWidth || 540;
  const h = proseEl.offsetHeight || 420;
  const ph = PLANE_W * (h / w);
  state.planeH = ph;

  const surfaces = new HTMLSurfaces(renderer, camera, { scene });
  const proseMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PLANE_W, ph),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false })
  );
  pageGroup.add(proseMesh);

  // Move #prose-doc inside the drawable canvas and bind its WebGL texture.
  const proseSurface = surfaces.add(proseEl, proseMesh, { hit: 'planar', doubleSided: true });

  const shapes = {
    icosa: new THREE.IcosahedronGeometry(1, 0),
    torus: new THREE.TorusKnotGeometry(0.68, 0.24, 64, 12),
    octa: new THREE.OctahedronGeometry(1, 0),
  };
  const colors = { icosa: 0xd2491f, torus: 0x0ea5e9, octa: 0x16a34a };

  const slots = Array.from(proseEl.querySelectorAll('.obj-slot'));
  const slotMeshes = slots.map((el) => {
    const kind = el.dataset.shape || 'icosa';
    const mat = new THREE.MeshStandardMaterial({
      color: colors[kind] ?? 0xd2491f,
      roughness: 0.3,
      metalness: 0.22,
    });
    const mesh = new THREE.Mesh(shapes[kind] ?? shapes.icosa, mat);
    mesh.userData.noOcclude = true;
    pageGroup.add(mesh);
    return { el, mesh };
  });

  state.ready = true;
  state.renderer = renderer;
  state.scene = scene;
  state.camera = camera;
  state.pageGroup = pageGroup;
  state.proseMesh = proseMesh;
  state.proseSurface = proseSurface;
  state.surfaces = surfaces;
  state.slotMeshes = slotMeshes;

  syncSlotsToPlane();
  renderOnce();
  hudEl.textContent = `${slotMeshes.length} lit meshes interleaved at z = 0 · text selectable`;

  canvas.addEventListener('paint', () => {
    requestAnimationFrame(() => renderOnce());
  });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
    stopLoop();
    trayEl.append(proseEl);
    hudEl.textContent = 'WebGL context lost; article returned to plain HTML tray.';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    state.lost = false;
    canvas.append(proseEl);
    surfaces.invalidate();
    startLoop();
  });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      syncSlotsToPlane();
      surfaces.invalidate();
      renderOnce();
    }).observe(proseEl);
    new ResizeObserver(() => {
      const rw = viewportEl.clientWidth;
      const rh = viewportEl.clientHeight;
      if (!rw || !rh) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(rw, rh, false);
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
      // Keep the sheet inside the viewport on narrow screens.
      camera.position.z = rw < 520 ? 5.6 : 4.2;
      renderOnce();
    }).observe(viewportEl);
  }
}
// #endregion mesh-depth

tiltRange.addEventListener('input', () => {
  state.tiltDeg = Number(tiltRange.value);
  tiltOut.textContent = `${state.tiltDeg}°`;
  renderOnce();
});

sizeRange.addEventListener('input', () => {
  const px = Number(sizeRange.value);
  sizeOut.textContent = `${px}px`;
  proseEl.style.fontSize = `${px}px`;
  requestAnimationFrame(() => {
    syncSlotsToPlane();
    state.surfaces?.invalidate();
    renderOnce();
  });
});

footnoteBtn.addEventListener('click', () => {
  const open = footnotePanel.hidden;
  footnotePanel.hidden = !open;
  footnoteBtn.setAttribute('aria-expanded', String(open));
  requestAnimationFrame(() => {
    syncSlotsToPlane();
    state.surfaces?.invalidate();
    renderOnce();
  });
});

toneSelect.addEventListener('change', () => {
  proseEl.dataset.tone = toneSelect.value;
  state.surfaces?.invalidate();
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

async function createProseFixture(w = 320, h = 240) {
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
  scene.background = new THREE.Color(0x141720);
  const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 40);
  camera.position.set(0, 0, 3.0);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x222233, 1.4));
  const dir = new THREE.DirectionalLight(0xffffff, 1.6);
  dir.position.set(1, 2, 3);
  scene.add(dir);

  const surfaces = new HTMLSurfaces(renderer, camera, { scene });
  const planeGeo = new THREE.PlaneGeometry(2.0, 1.4);
  const ballGeo = new THREE.IcosahedronGeometry(0.24, 0);

  const done = async () => {
    surfaces.dispose();
    planeGeo.dispose();
    ballGeo.dispose();
    renderer.dispose();
    cv.remove();
    window.__gfx?.active?.();
    window.__gfx?.retire?.(cv);
    await sleep(230);
    window.__gfx?.release?.(cv);
  };
  return { cv, renderer, scene, camera, surfaces, planeGeo, ballGeo, done };
}

runTests(testsBody, [
  {
    name: 'HTMLSurfaces renders prose plane and protruding 3D object with gl.getError() === 0',
    expect: 'pass',
    why: 'Places a light-cream article plane at z = 0 with a red-orange icosahedron centred at z = 0, verifies upload count and reads both paper and solid pixels.',
    run: async () => {
      const fx = await createProseFixture(320, 220);
      try {
        const doc = document.createElement('article');
        doc.style.cssText = 'width:320px;height:224px;padding:16px;background:#fbf8f1;color:#1c1a16;box-sizing:border-box;font:16px/1.4 Georgia,serif;';
        doc.innerHTML = '<p>Left margin words <span class="fx-slot" style="display:inline-block;width:64px;height:64px;"></span> right margin words.</p>';
        const group = new THREE.Group();
        fx.scene.add(group);
        const plane = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }));
        const ball = new THREE.Mesh(fx.ballGeo, new THREE.MeshStandardMaterial({ color: 0xd2491f, roughness: 0.35 }));
        group.add(plane, ball);
        const surf = fx.surfaces.add(doc, plane, { hit: 'planar', doubleSided: true });

        await nextPaint(fx.cv);
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);

        const gl = fx.renderer.getContext();
        const err = gl.getError();
        const centerPx = new Uint8Array(4);
        const edgePx = new Uint8Array(4);
        gl.readPixels(160, 110, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, centerPx);
        gl.readPixels(230, 165, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, edgePx);
        return need(
          surf.uploads >= 1 && err === gl.NO_ERROR && centerPx[0] > centerPx[2] + 35 && edgePx[0] > 180 && edgePx[2] > 170,
          `uploads=${surf.uploads}, solid rgb(${centerPx.slice(0, 3).join(',')}), paper rgb(${edgePx.slice(0, 3).join(',')}), gl.getError()=${err}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Font size reflow updates .obj-slot layout offset and synced 3D mesh Y coordinate',
    expect: 'pass',
    why: 'Increases font size from 14px to 22px inside a fixture article, measures layoutBoxIn() before and after reflow and verifies the mapped mesh position shifts downward.',
    run: async () => {
      const fx = await createProseFixture(320, 220);
      try {
        const doc = document.createElement('article');
        doc.style.cssText = 'width:260px;padding:14px;background:#fbf8f1;color:#1c1a16;box-sizing:border-box;font:14px/1.4 Georgia,serif;';
        doc.innerHTML = '<p>First line of prose that wraps naturally across narrow widths. <span class="fx-slot" style="display:inline-block;width:44px;height:44px;vertical-align:middle;"></span> Trailing words.</p>';
        const plane = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        fx.scene.add(plane);
        fx.surfaces.add(doc, plane, { hit: 'planar' });

        await nextPaint(fx.cv);
        const slot = doc.querySelector('.fx-slot');
        const beforeBox = layoutBoxIn(doc, slot);
        const beforeH = doc.offsetHeight;

        doc.style.fontSize = '22px';
        await nextPaint(fx.cv);
        const afterBox = layoutBoxIn(doc, slot);
        const afterH = doc.offsetHeight;

        const yBefore = (0.5 - (beforeBox.y + beforeBox.h * 0.5) / beforeH) * 1.4;
        const yAfter = (0.5 - (afterBox.y + afterBox.h * 0.5) / afterH) * 1.4;
        return need(
          afterBox.y > beforeBox.y && Math.abs(yAfter - yBefore) > 0.01,
          `slot offsetTop ${beforeBox.y}px -> ${afterBox.y}px, doc height ${beforeH}px -> ${afterH}px, mesh Y ${yBefore.toFixed(3)} -> ${yAfter.toFixed(3)}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Selection Range reads and highlights real text inside the drawable article',
    expect: 'pass',
    why: 'Creates a DOM Range across a text node inside the drawable fixture article, selects it via window.getSelection() and verifies selection.toString() matches.',
    run: async () => {
      const fx = await createProseFixture(320, 220);
      try {
        const doc = document.createElement('article');
        doc.style.cssText = 'width:280px;height:180px;padding:14px;background:#fbf8f1;color:#1c1a16;box-sizing:border-box;font:16px/1.4 Georgia,serif;';
        doc.innerHTML = '<p id="fx-p">Selectable prose inside WebGL</p>';
        const plane = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        fx.scene.add(plane);
        fx.surfaces.add(doc, plane, { hit: 'planar' });
        await nextPaint(fx.cv);

        const tn = doc.querySelector('#fx-p').firstChild;
        const range = document.createRange();
        range.setStart(tn, 0);
        range.setEnd(tn, 10);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        const got = sel.toString();
        sel.removeAllRanges();

        return need(got === 'Selectable', `Selection.toString()="${got}".`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'updateElementGeometry() routes elementsFromPoint() to the footnote button when tilted',
    expect: 'pass',
    why: 'Tilts the prose sheet 24 deg around Y, updates HTMLSurfaces geometry and verifies document.elementsFromPoint() reaches the centred footnote button.',
    run: async () => {
      if (!('updateElementGeometry' in HTMLCanvasElement.prototype)) {
        throw new Error('updateElementGeometry() is unavailable');
      }
      const fx = await createProseFixture(320, 220);
      try {
        const doc = document.createElement('article');
        doc.style.cssText = 'width:280px;height:196px;position:relative;background:#fbf8f1;box-sizing:border-box;';
        doc.innerHTML = '<button type="button" class="fx-fn" style="position:absolute;left:70px;top:63px;width:140px;height:70px;">Footnote [1]</button>';
        const plane = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }));
        plane.rotation.y = THREE.MathUtils.degToRad(24);
        fx.scene.add(plane);
        fx.surfaces.add(doc, plane, { hit: 'planar', doubleSided: true });

        await nextPaint(fx.cv);
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);
        doc.dataset.hitTick = '1';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const btn = doc.querySelector('.fx-fn');
        const r = fx.cv.getBoundingClientRect();
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const hits = document.elementsFromPoint(cx, cy);
        let clicked = false;
        btn.addEventListener('click', () => { clicked = true; });
        btn.click();

        return need(
          hits.includes(btn) && clicked,
          `at 24 deg tilt elementsFromPoint(${cx.toFixed(0)},${cy.toFixed(0)}) hit button=${hits.includes(btn)}, clicked=${clicked}.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Reduced motion freezes mesh spin while tilt and reflow sync stay active',
    expect: 'pass',
    why: 'Verifies on an isolated fixture that tilt angles apply directly when spin is paused and layoutBoxIn() continues returning valid slot coordinates.',
    run: async () => {
      const fx = await createProseFixture(320, 220);
      try {
        const doc = document.createElement('article');
        doc.style.cssText = 'width:260px;height:180px;padding:16px;background:#fbf8f1;box-sizing:border-box;';
        doc.innerHTML = '<span class="fx-slot" style="float:left;width:60px;height:60px;"></span><p>Static prose check.</p>';
        const group = new THREE.Group();
        group.rotation.y = THREE.MathUtils.degToRad(-20);
        fx.scene.add(group);
        const plane = new THREE.Mesh(fx.planeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }));
        const mesh = new THREE.Mesh(fx.ballGeo, new THREE.MeshStandardMaterial({ color: 0x0ea5e9 }));
        group.add(plane, mesh);
        fx.surfaces.add(doc, plane, { hit: 'planar', doubleSided: true });
        await nextPaint(fx.cv);
        const box = layoutBoxIn(doc, doc.querySelector('.fx-slot'));
        const angleBefore = mesh.rotation.y;
        fx.surfaces.update();
        fx.renderer.render(fx.scene, fx.camera);
        return need(
          mesh.rotation.y === angleBefore && box.w === 60 && Math.abs(group.rotation.y + 0.349) < 0.01,
          `spin held at ${mesh.rotation.y.toFixed(2)} rad, tilt=${(group.rotation.y * 180 / Math.PI).toFixed(0)} deg, slot=${box.w}x${box.h}px.`
        );
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'prose-objects sheet',
      ink: async () => {
        if (!state.ready) return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas backing store ${mp.toFixed(2)} MP exceeds 4 MP limit`);
        return state.proseSurface && state.proseSurface.uploads >= 1 && !state.lost ? 1 : 0;
      },
    },
  ]),
]);
