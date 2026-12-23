// Live checks for /depth-photo/. They read pixels, make a WebGPU device and load ONNX Runtime,
// so they wait for a tap and run in a hidden copy of the page.
import * as THREE from 'three';
import { isBench } from '/shared/support.js';
import { checkDevice } from '/shared/backend.js';
import { openSession, loadOrt } from '/depth-photo/depth-model.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
async function D() {
  const d = window.__depthPhoto;
  if (!(await d?.ready)) throw new Error('the 3D photo is not running in this browser');
  if (isBench) d.renderer.domElement.scrollIntoView({ block: 'center', behavior: 'instant' });
  d.state.yaw = d.state.pitch = d.state.closer = 0;
  d.render();
  return d;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Presses a grid of points over a card the way a finger does: the pointer is set first, so the
 * scene raycast runs, and an attribute is toggled to clear the hit-test cache. Each point is
 * sorted by what the ray meets first, the relief or the card.
 */
async function pressOver(d, name) {
  const card = d.cards[name];
  const canvas = d.renderer.domElement, b = canvas.getBoundingClientRect();
  const ray = new THREE.Raycaster();
  const out = { covered: 0, coveredToCanvas: 0, shown: 0, shownToCard: 0, misses: [] };
  const box = new THREE.Box3().setFromObject(card.mesh);
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z).project(d.camera));
  const x0 = Math.min(...corners.map((c) => c.x)), x1 = Math.max(...corners.map((c) => c.x));
  const y0 = Math.min(...corners.map((c) => c.y)), y1 = Math.max(...corners.map((c) => c.y));
  for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) {
    const ndc = new THREE.Vector2(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * j) / 8);
    ray.setFromCamera(ndc, d.camera);
    const onCard = ray.intersectObject(card.mesh)[0];
    if (!onCard) continue;
    const onRelief = ray.intersectObject(d.relief)[0];
    const covered = !!onRelief && onRelief.distance < onCard.distance;
    const px = { x: b.left + (ndc.x * 0.5 + 0.5) * b.width, y: b.top + (0.5 - ndc.y * 0.5) * b.height };
    if (px.x < Math.max(1, b.left + 1) || px.y < Math.max(1, b.top + 1) || px.x > Math.min(innerWidth, b.right) - 1 || px.y > Math.min(innerHeight, b.bottom) - 1) continue;
    d.surfaces.pointer = { x: px.x, y: px.y, type: 'touch' };
    d.surfaces.update();
    card.el.toggleAttribute('data-probe');
    const hit = document.elementFromPoint(px.x, px.y);
    const inCard = !!hit && card.el.contains(hit);
    if (covered) { out.covered++; if (hit === canvas) out.coveredToCanvas++; else out.misses.push('covered→' + (hit?.tagName ?? 'nothing')); }
    else { out.shown++; if (inCard) out.shownToCard++; else out.misses.push('shown→' + (hit?.tagName ?? 'nothing')); }
  }
  d.surfaces.pointer = null;
  return out;
}

export function checks() {
  return [
    {
      name: 'Seen from where the photo was taken, the relief matches the photo',
      why: 'Hides the cards, renders the relief from the photo camera and compares 1,000 pixels with the same places in photo.jpg.',
      apart: true,
      timeout: 20000,
      run: async () => {
        const d = await D();
        for (const c of Object.values(d.cards)) c.mesh.visible = false;
        d.render();
        const gl = d.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
        const px = new Uint8Array(W * H * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (const c of Object.values(d.cards)) c.mesh.visible = true;
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = '/depth-photo/photo.jpg'; });
        const pc = document.createElement('canvas');
        pc.width = img.naturalWidth; pc.height = img.naturalHeight;
        const g = pc.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        const photo = g.getImageData(0, 0, pc.width, pc.height).data;
        const cam = d.camera, tv = Math.tan((cam.fov * Math.PI) / 360), th = tv * cam.aspect;
        const T = Math.tan((55 * Math.PI) / 360), A = d.state.aspect;
        let sum = 0, n = 0;
        for (let k = 0; k < 1000; k++) {
          const x = 4 + ((k * 37) % 997) / 997 * (W - 8), y = 4 + ((k * 61) % 991) / 991 * (H - 8);
          const nx = (x / W) * 2 - 1, ny = (y / H) * 2 - 1; // y from the bottom, as readPixels gives it
          const u = 0.5 + 0.5 * nx * (th / (T * A)), v = 0.5 - 0.5 * ny * (tv / T);
          if (u < 0.01 || u > 0.99 || v < 0.01 || v > 0.99) continue;
          const i = (Math.floor(y) * W + Math.floor(x)) * 4, j = (Math.floor(v * pc.height) * pc.width + Math.floor(u * pc.width)) * 4;
          sum += (Math.abs(px[i] - photo[j]) + Math.abs(px[i + 1] - photo[j + 1]) + Math.abs(px[i + 2] - photo[j + 2])) / 3;
          n++;
        }
        const mean = sum / n;
        return need(n > 500 && mean < 14, `mean difference ${mean.toFixed(1)} of 255 over ${n} pixels`);
      },
    },
    {
      name: 'Where the lamp post covers the menu, a press reaches the photo; elsewhere it reaches the menu',
      why: 'Presses a grid over the menu card, setting the pointer first so the scene raycast runs, and sorts each press by whether the post or the card is nearer along its ray.',
      apart: true,
      timeout: 20000,
      run: async () => {
        const d = await D();
        const r = await pressOver(d, 'menu');
        return need(r.covered > 0 && r.coveredToCanvas === r.covered && r.shownToCard === r.shown && r.shown > 0,
          `covered by the post: ${r.coveredToCanvas} of ${r.covered} reached the canvas; shown: ${r.shownToCard} of ${r.shown} reached the menu${r.misses.length ? ` (${r.misses.slice(0, 4).join(', ')})` : ''}`);
      },
    },
    {
      name: 'Where the tree covers the note, a press reaches the photo; elsewhere it reaches the note',
      why: 'The same grid of presses over the note behind the potted tree.',
      apart: true,
      timeout: 20000,
      run: async () => {
        const d = await D();
        const r = await pressOver(d, 'note');
        return need(r.covered > 0 && r.coveredToCanvas === r.covered && r.shownToCard === r.shown && r.shown > 0,
          `covered by the tree: ${r.coveredToCanvas} of ${r.covered} reached the canvas; shown: ${r.shownToCard} of ${r.shown} reached the note${r.misses.length ? ` (${r.misses.slice(0, 4).join(', ')})` : ''}`);
      },
    },
    {
      name: 'A card moved onto a wall turns flat against it',
      why: 'Anchors the sign on the right-hand wall and on the ground in turn, and reads which way the relief says it should face.',
      apart: true,
      run: async () => {
        const d = await D();
        const sign = d.cards.sign, keep = { ...sign.anchor }, k = sign.mesh.scale.x;
        sign.mesh.scale.setScalar(1);
        sign.anchor = { u: 0.83, v: 0.43 }; d.placeCard(sign);
        const wall = sign.on, wallYaw = sign.mesh.rotation.y;
        sign.anchor = { u: 0.5, v: 0.85 }; d.placeCard(sign);
        const ground = sign.on;
        sign.anchor = keep; sign.mesh.scale.setScalar(k); d.placeCard(sign);
        return need(wall === 'wall' && ground === 'ground' && wallYaw < -0.8,
          `right-hand wall: ${wall}, turned ${(wallYaw * 180 / Math.PI).toFixed(0)}°; floor: ${ground}`);
      },
    },
    {
      name: 'ONNX Runtime Web runs a model on the page\'s own WebGPU device',
      why: 'Loads ONNX Runtime 1.31.1 and a 136-byte model (y = 2x + 1), passes the device from checkDevice() to the WebGPU execution provider, and counts calls to requestAdapter() and requestDevice() while the session opens and runs. None means ONNX Runtime made no device of its own.',
      apart: true,
      timeout: 30000,
      run: async () => {
        const gpu = await checkDevice();
        if (!gpu) throw new Error('no WebGPU device in this browser');
        const ort = await loadOrt();
        const counts = { adapters: 0, devices: 0 };
        const reqAdapter = GPU.prototype.requestAdapter, reqDevice = GPUAdapter.prototype.requestDevice;
        GPU.prototype.requestAdapter = function (...a) { counts.adapters++; return reqAdapter.apply(this, a); };
        GPUAdapter.prototype.requestDevice = function (...a) { counts.devices++; return reqDevice.apply(this, a); };
        let y;
        try {
          const s = await openSession('/depth-photo/tiny.onnx', gpu.device);
          const out = await s.run({ x: new ort.Tensor('float32', new Float32Array(64 * 64).fill(0.5), [1, 64, 64]) });
          y = await out.y.getData();
          await s.release();
        } finally {
          GPU.prototype.requestAdapter = reqAdapter;
          GPUAdapter.prototype.requestDevice = reqDevice;
        }
        return need(y[0] === 2 && y[4095] === 2 && counts.devices === 0,
          `y = ${y[0]} for x = 0.5; ONNX Runtime asked for ${counts.adapters} adapters and ${counts.devices} devices of its own${gpu.software ? ' (a software adapter)' : ''}`);
      },
    },
    {
      name: 'The model\'s answer can stay on that device as a GPU buffer',
      why: 'Asks for the output as a GPU buffer (preferredOutputLocation: \'gpu-buffer\') on the shared device, so the page\'s own shaders could read it with no readback. The check gives up after 8 seconds if the run does not return.',
      apart: true,
      expect: 'fail',
      timeout: 30000,
      run: async () => {
        const gpu = await checkDevice();
        if (!gpu) throw new Error('no WebGPU device in this browser');
        const ort = await loadOrt();
        const s = await openSession('/depth-photo/tiny.onnx', gpu.device, { preferredOutputLocation: 'gpu-buffer' });
        const x = new ort.Tensor('float32', new Float32Array(64 * 64).fill(0.5), [1, 64, 64]);
        const out = await Promise.race([s.run({ x }), wait(8000).then(() => null)]);
        if (!out) throw new Error('the run had not returned after 8 s');
        const buf = out.y.gpuBuffer;
        return need(buf && buf.size === 64 * 64 * 4, `a ${buf?.size}-byte buffer on the page's device`);
      },
    },
  ];
}
