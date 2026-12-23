// Live checks for /splat-street/. They move the camera, press the signs and time raycasts
// against every splat, so they wait for a tap and run in a hidden copy of the page.
import * as THREE from 'three';
import { isBench } from '/shared/support.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
async function S() {
  const s = window.__street;
  if (!(await s?.ready)) throw new Error('the splat street is not running in this browser');
  if (isBench) s.renderer.domElement.scrollIntoView({ block: 'center', behavior: 'instant' });
  // Spark's raycast runs in WebAssembly that starts after the splats are ready. Until it does,
  // a ray meets no splats at all, so wait for a ray at the first lamp post to hit it.
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(4.6, 0, -6).normalize());
  const t0 = performance.now();
  while (!ray.intersectObject(s.splats).length) {
    if (performance.now() - t0 > 8000) throw new Error('a ray into the street met no splats after 8 s');
    await s.frames(1);
  }
  s.state.raycastWaitMs ??= performance.now() - t0;
  return s;
}
/** Stands at a point and looks at a sign, with no walking in between. Spark sorts the splats
 * for a new view in a worker, so a few frames pass before the picture is read. */
async function standAndLook(s, pos, id) {
  s.state.fly = null;
  s.state.at = id;
  s.state.yaw = s.state.pitch = 0;
  s.camera.position.copy(pos);
  s.state.look = s.signs.get(id).mesh.position.clone();
  s.render();
  await s.frames(4);
}

/**
 * Presses a grid over a sign the way a finger does (pointer set first, hit-test cache cleared)
 * and sorts each press by what its ray meets first: a splat or the sign. Also reads the pixel
 * there, so what's drawn can be compared with what's pressed.
 */
function pressGrid(s, id) {
  const { mesh, el } = s.signs.get(id);
  const canvas = s.renderer.domElement, b = canvas.getBoundingClientRect();
  const gl = s.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  s.render();
  const px = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const ray = new THREE.Raycaster();
  const out = { covered: 0, coveredToCanvas: 0, shown: 0, shownToSign: 0, coveredLight: 0, shownLight: 0, misses: [] };
  const w = mesh.geometry.parameters.width, h = mesh.geometry.parameters.height;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 6; j++) {
    const world = new THREE.Vector3((i / 16 - 0.5) * w, (j / 6 - 0.5) * h, 0).applyMatrix4(mesh.matrixWorld);
    const ndc = world.clone().project(s.camera);
    if (Math.abs(ndc.x) > 0.98 || Math.abs(ndc.y) > 0.98) continue;
    ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), s.camera);
    const onSign = ray.intersectObject(mesh)[0];
    if (!onSign) continue;
    const onSplat = ray.intersectObject(s.splats)[0];
    const covered = !!onSplat && onSplat.distance < onSign.distance;
    const x = b.left + (ndc.x * 0.5 + 0.5) * b.width, y = b.top + (0.5 - ndc.y * 0.5) * b.height;
    if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) continue;
    s.surfaces.pointer = { x, y, type: 'touch' };
    s.surfaces.update();
    el.toggleAttribute('data-probe');
    const hit = document.elementFromPoint(x, y);
    const k = (Math.round((ndc.y * 0.5 + 0.5) * (H - 1)) * W + Math.round((ndc.x * 0.5 + 0.5) * (W - 1))) * 4;
    const light = (px[k] + px[k + 1] + px[k + 2]) / 3;
    if (covered) { out.covered++; out.coveredLight += light; if (hit === canvas) out.coveredToCanvas++; else out.misses.push(`covered→${hit?.id || hit?.tagName}`); }
    else { out.shown++; out.shownLight += light; if (hit && el.contains(hit)) out.shownToSign++; else out.misses.push(`shown→${hit?.id || hit?.tagName}`); }
  }
  s.surfaces.pointer = null;
  out.coveredLight /= out.covered || 1;
  out.shownLight /= out.shown || 1;
  return out;
}

export function checks() {
  return [
    {
      name: 'Where a lamp post covers the bakery sign, a press reaches the street; elsewhere it reaches the sign',
      why: 'Stands near the start of the street, looks at the bakery sign with a lamp post in front of it, and presses a grid of 75 points with the pointer set first. Each press is sorted by whether a splat or the sign is nearer along its ray.',
      apart: true,
      timeout: 40000,
      run: async () => {
        const s = await S();
        await standAndLook(s, new THREE.Vector3(-0.6, 1.6, 0.6), 'ss-bakery');
        const r = pressGrid(s, 'ss-bakery');
        return need(r.covered > 0 && r.coveredToCanvas === r.covered && r.shownToSign === r.shown,
          `covered by splats: ${r.coveredToCanvas} of ${r.covered} reached the canvas; shown: ${r.shownToSign} of ${r.shown} reached the sign${r.misses.length ? ` (${r.misses.slice(0, 4).join(', ')})` : ''}`);
      },
    },
    {
      name: 'What is drawn over the bakery sign matches what blocks the press',
      why: 'Reads the pixels at the same 75 points. Where splats cover the sign they should be the dark lamp post, not the cream sign.',
      apart: true,
      timeout: 40000,
      run: async () => {
        const s = await S();
        await standAndLook(s, new THREE.Vector3(-0.6, 1.6, 0.6), 'ss-bakery');
        const r = pressGrid(s, 'ss-bakery');
        return need(r.covered > 0 && r.coveredLight < r.shownLight * 0.7,
          `mean brightness where splats are nearer ${r.coveredLight.toFixed(0)}, where the sign is nearer ${r.shownLight.toFixed(0)} (0 to 255)`);
      },
    },
    {
      name: 'The tree hides part of the gig poster for presses too',
      why: 'Stands 10 m down the street, where the tree covers about a third of the poster, and presses the same grid of points over it.',
      apart: true,
      timeout: 40000,
      run: async () => {
        const s = await S();
        const z = -6;
        await standAndLook(s, new THREE.Vector3(-0.6, 1.6, z), 'ss-poster');
        const r = pressGrid(s, 'ss-poster');
        return need(r.covered > 0 && r.coveredToCanvas === r.covered && r.shownToSign === r.shown && r.shown > 0,
          `${(4 - z).toFixed(1)} m down the street: covered: ${r.coveredToCanvas} of ${r.covered} reached the canvas; shown: ${r.shownToSign} of ${r.shown} reached the poster${r.misses.length ? ` (${r.misses.slice(0, 4).join(', ')})` : ''}`);
      },
    },
    {
      name: 'From where "Go to" puts you, every sign can be seen and pressed',
      why: 'Stands where the "Go to" list puts you for each of the eight signs and presses the same grid over it. Most of each sign should be in front of every splat, and every press there should reach the sign.',
      apart: true,
      timeout: 120000,
      run: async () => {
        const s = await S();
        const rows = [], bad = [];
        for (const [id, sign] of s.signs) {
          await standAndLook(s, sign.view.pos, id);
          const r = pressGrid(s, id), all = r.shown + r.covered;
          rows.push(`${id.slice(3)} ${r.shown}/${all}`);
          if (!all || r.shown < all * 0.8 || r.shownToSign !== r.shown) bad.push(`${id}: ${r.shown} of ${all} shown, ${r.shownToSign} reached it`);
        }
        return need(!bad.length, bad.length ? bad.join('; ') : `presses in front of every splat: ${rows.join(', ')}`);
      },
    },
    {
      name: 'A change to a sign is uploaded within two frames',
      why: 'Closes the bakery, then counts frames until the sign\'s texture has been uploaded again. The paint event comes after the frame\'s animation callbacks, so the new picture is drawn in the frame after the change.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const s = await S();
        const stats = s.surfaces.stats;
        s.state.at = 'ss-bakery'; // standing at the sign, so a tap presses it rather than walking up to it
        await s.frames(2);
        const before = stats.uploads, f0 = s.state.frames, t0 = performance.now();
        document.getElementById('ss-open').click();
        while (stats.uploads === before && performance.now() - t0 < 3000) await new Promise((r) => requestAnimationFrame(r));
        const frames = s.state.frames - f0, ms = performance.now() - t0;
        document.getElementById('ss-open').click();
        return need(stats.uploads > before && frames <= 2, `uploaded after ${frames} frame${frames === 1 ? '' : 's'} (${ms.toFixed(0)} ms)`);
      },
    },
    {
      name: 'Hit testing a press takes less than a frame',
      why: 'Times 20 raycasts from the camera into the street through the middle of the view. HTMLSurfaces makes one on every press and every pointer move. They test the signs and the splats that can stand in front of one (lamp posts, trees, awnings, furniture, people), not the road, the facades or the sea.',
      apart: true,
      timeout: 20000,
      run: async () => {
        const s = await S();
        await standAndLook(s, new THREE.Vector3(-0.6, 1.6, 4), 'ss-bakery');
        const ray = new THREE.Raycaster(), times = [];
        for (let i = 0; i < 20; i++) {
          ray.setFromCamera(new THREE.Vector2((i % 5) / 5 - 0.4, Math.floor(i / 5) / 5 - 0.3), s.camera);
          const t0 = performance.now();
          s.scene.updateMatrixWorld();
          ray.intersectObjects(s.scene.children, true);
          times.push(performance.now() - t0);
        }
        times.sort((a, b) => a - b);
        return need(times[10] < 16, `median ${times[10].toFixed(1)} ms, worst ${times[19].toFixed(1)} ms, over ${(s.state.occluderCount ?? s.state.splatCount).toLocaleString('en-GB')} of the ${s.state.splatCount.toLocaleString('en-GB')} splats`);
      },
    },
    {
      name: 'Canvases and splats together stay under 96 MB',
      why: 'Adds the guard\'s estimate for the page\'s canvases to the size of the packed splat array that Spark uploads.',
      apart: true,
      run: async () => {
        const s = await S();
        const canvases = window.__gfx?.memory?.().bytes ?? 0;
        const splatBytes = (s.splats.packedSplats?.packedArray?.byteLength ?? 0) + (s.scenery?.packedSplats?.packedArray?.byteLength ?? 0);
        const mb = (canvases + splatBytes) / 1048576;
        return need(mb < 96, `${mb.toFixed(1)} MB: canvases ${(canvases / 1048576).toFixed(1)} MB, splats ${(splatBytes / 1048576).toFixed(1)} MB for ${s.state.splatCount.toLocaleString('en-GB')} splats`);
      },
    },
  ];
}
