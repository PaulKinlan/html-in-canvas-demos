// The live checks. Each one builds the curved screen again on its own small canvas, away from the cockpit.
import * as THREE from 'three';
import { HTMLSurfaces } from '/lib/html3d.js';
import { runTests, testStage, supported } from '/shared/support.js';
import { need, frame as tick } from '/lib/check-kit.js';
import { screenShape, TALL, FOCAL, TILT } from './cabin.js';

const W = 380, TOP = 320, H = 140, ACROSS = 12, DOWN = 4;
async function fixture(hit) {
  const canvas = document.createElement('canvas'); canvas.setAttribute('content', 'drawable'); canvas.setAttribute('layoutsubtree', ''); canvas.style.cssText = `display:block;flex:none;position:relative;width:${W}px;height:${H}px`; testStage().append(canvas);
  const page = document.createElement('div'); page.style.cssText = `position:absolute;left:0;top:0;width:372px;height:101px;display:grid;grid-template:repeat(${DOWN},1fr)/repeat(${ACROSS},1fr)`; page.innerHTML = '<button style="all:revert;margin:0;padding:0;border:0;background:#fff"></button>'.repeat(ACROSS * DOWN);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  // The same eye and the same screen as the cockpit, looking through a narrow slot.
  const eye = new THREE.PerspectiveCamera(2 * Math.atan(TALL / 2 / FOCAL) * 180 / Math.PI, W / TALL, 0.05, 8); eye.rotation.x = -TILT; eye.setViewOffset(W, TALL, 0, TOP, W, H); eye.updateMatrixWorld();
  const scene = new THREE.Scene(), bow = new THREE.Mesh(screenShape(), new THREE.MeshBasicMaterial({ toneMapped: false })); scene.add(bow); const surfaces = new HTMLSurfaces(renderer, eye, { scene }); surfaces.add(page, bow, { hit });
  for (let i = 0; i < 40 && !surfaces.stats.uploads; i++) await tick(); surfaces.update(); renderer.render(scene, eye);
  const at = (x, y) => { const b = canvas.getBoundingClientRect(), p = { clientX: b.left + x, clientY: b.top + y, bubbles: true, pointerType: 'touch' }; canvas.dispatchEvent(new PointerEvent('pointermove', p)); canvas.toggleAttribute('data-x'); return document.elementFromPoint(p.clientX, p.clientY); };
  const ray = new THREE.Raycaster(), drawn = (x, y) => { ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, 1 - y / H * 2), eye); const q = ray.intersectObject(bow)[0]; return q ? [q.uv.x, 1 - q.uv.y] : null; };
  const done = () => { surfaces.dispose(); renderer.dispose(); canvas.remove(); window.__gfx?.retire?.(canvas); };
  return { canvas, page, renderer, scene, eye, bow, surfaces, at, drawn, done };
}
/** Press a grid of places on the curved screen, and count how many find the button that's drawn there. */
async function count(hit) {
  const f = await fixture(hit); try { let all = 0, right = 0; for (let x = 8; x < W; x += 13) for (let y = 6; y < H; y += 9) { const q = f.drawn(x, y); if (!q) continue; const [u, v] = [q[0] * ACROSS, q[1] * DOWN]; if (Math.abs(u - Math.round(u)) * 31 < 1.5 || Math.abs(v - Math.round(v)) * 25 < 1.5) continue; all++; if (f.at(x, y) === f.page.children[Math.floor(v) * ACROSS + Math.floor(u)]) right++; } return need(all > 100 && right === all, `${right} of ${all} places found the button that’s drawn there.`); } finally { f.done(); }
}
const tests = [
  { name: 'A flat hit box is wrong on the curved screen', expect: 'fail', why: 'Give the browser one flat shape for the whole screen, and ask what’s under a grid of places, leaving out any within 1.5 px of the edge of a button', run: () => count('planar') },
  { name: 'A hit box moved to each press is right everywhere', expect: 'pass', why: 'The same places, with the hit box laid flat against the curve at each one first, as the cockpit does', run: () => count('mesh') },
  { name: 'A second copy in the scene can’t be pressed', expect: 'pass', why: 'Show the same texture on another surface above the first, check that it’s drawn, and ask what’s under each', run: async () => {
    const f = await fixture('mesh'); try {
      const copy = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.02), new THREE.MeshBasicMaterial({ map: f.bow.material.map, toneMapped: false, depthTest: false })); copy.raycast = () => {}; copy.position.set(0, 0, -1).applyMatrix4(f.eye.matrixWorld); copy.quaternion.copy(f.eye.quaternion); const p = new THREE.Vector3(0, 1 - 2 * 12 / H, 0.5).unproject(f.eye); copy.position.copy(p.sub(f.eye.position).normalize().multiplyScalar(0.6)); f.bow.visible = true; f.scene.add(copy); f.renderer.render(f.scene, f.eye);
      const gl = f.renderer.getContext(), px = new Uint8Array(4); gl.readPixels(W / 2, H - 12, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const real = f.at(W / 2 + 6, 70), fake = f.at(W / 2, 12);
      return need(px[0] > 200 && f.page.contains(real) && !f.page.contains(fake), `On the screen: ${f.page.contains(real) ? 'a button' : 'nothing'}. On the copy: ${f.page.contains(fake) ? 'a button' : 'only the canvas'}, with the picture there.`); } finally { f.done(); } } },
];
if (supported) runTests(document.getElementById('tests'), tests);
