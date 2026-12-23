// Live checks for /annotated-model/. They pose the model, so they run in a hidden copy of
// the page (apart: true) and never turn the turntable someone is looking at.
import * as THREE from 'three';
import { isBench } from '/shared/support.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const M = () => {
  if (!window.__model?.camera) throw new Error('the 3D scene is not running in this browser');
  // Only ever in the hidden copy: bring its stage into its own window so points can be hit tested.
  if (isBench) window.__model.canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
  return window.__model;
};

/** Where a point of a card element (CSS px inside it) is drawn, in client px. */
function drawnAt(pin, el) {
  const m = M();
  let x = 0, y = 0;
  for (let n = el; n && n !== pin.card; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  const u = (x + el.offsetWidth / 2) / pin.card.offsetWidth, v = (y + el.offsetHeight / 2) / pin.card.offsetHeight;
  const p = new THREE.Vector3(u - 0.5, 0.5 - v, 0).applyMatrix4(pin.mesh.matrixWorld).project(m.camera);
  const r = m.canvas.getBoundingClientRect();
  return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (0.5 - p.y * 0.5) * r.height };
}

/** Put the pointer there, as a real one would be, so the scene decides what is in front. */
async function pressAt(pt) {
  const m = M();
  m.surfaces.pointer = { x: pt.x, y: pt.y, type: 'mouse' };
  m.surfaces.update();
  await m.frames(2);
  return document.elementFromPoint(pt.x, pt.y);
}

const lensPin = () => M().pins.find((p) => p.card.dataset.part === 'ring');

export function checks() {
  return [
    {
      name: 'Typing in the lens card changes the engraving on the curved ring',
      why: 'Sets the engraving field, waits for the next paint and counts uploads of the ring texture.',
      apart: true,
      timeout: 10000,
      run: async () => {
        const m = M();
        const input = document.querySelector('input[name="engrave"]');
        const surf = m.surfaces.surfaces.find((s) => s.element.id === 'engraving');
        await m.frames(4);
        const before = surf.uploads;
        input.value = 'SUMMICRON 50 · TEST';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await m.frames(6);
        const text = document.querySelector('#engraving span').textContent;
        return need(text === input.value && surf.uploads > before, `engraving text "${text}", ring texture uploads ${before} → ${surf.uploads}`);
      },
    },
    {
      name: 'A card in front of the model is pressed where it is drawn',
      why: 'Turns the model so the lens faces the camera, projects the centre of the lens card’s field and asks elementFromPoint.',
      apart: true,
      timeout: 10000,
      run: async () => {
        const m = M();
        m.pose(0);
        await m.frames(4);
        const p = lensPin();
        const input = p.card.querySelector('input');
        const pt = drawnAt(p, input);
        const hit = await pressAt(pt);
        return need(hit === input, `at ${pt.x.toFixed(0)}, ${pt.y.toFixed(0)}: ${hit === input ? 'the engraving field' : `<${hit?.localName}> ${hit?.className ?? ''}`}`);
      },
    },
    {
      name: 'The same card, with its part turned away, is dimmed and cannot be pressed',
      why: 'Turns the model half way round, so the lens faces away, and asks what is under the card’s drawn field.',
      apart: true,
      timeout: 10000,
      run: async () => {
        const m = M();
        m.pose(Math.PI);
        await m.frames(4);
        const p = lensPin();
        const input = p.card.querySelector('input');
        const pt = drawnAt(p, input);
        const hit = await pressAt(pt);
        m.pose(0);
        const opacity = p.mesh.material.opacity;
        return need(hit !== input && !p.card.contains(hit) && opacity < 1, `at ${pt.x.toFixed(0)}, ${pt.y.toFixed(0)}: ${p.card.contains(hit) ? 'the card' : `<${hit?.localName}>, not the card`}; card opacity ${opacity}`);
      },
    },
    {
      name: 'Exploding the model moves each card with its part',
      why: 'Compares where the lens card and the back card are at explode 0 and 1.',
      apart: true,
      timeout: 10000,
      run: async () => {
        const m = M();
        const at = () => m.pins.map((p) => p.mesh.position.clone());
        m.pose(0.4, 0);
        await m.frames(3);
        const a = at();
        m.pose(0.4, 1);
        await m.frames(3);
        const b = at();
        m.pose(0, 0);
        const moved = m.pins.map((p, i) => `${p.card.dataset.part} ${a[i].distanceTo(b[i]).toFixed(2)}`);
        const lens = m.pins.findIndex((p) => p.card.dataset.part === 'ring');
        return need(a[lens].distanceTo(b[lens]) > 0.5, `moved (world units): ${moved.join(', ')}`);
      },
    },
    {
      name: 'The engraving on the ring takes no input',
      why: 'The ring texture is a drawable element with hit: none. A press on the ring should reach the canvas, not the element.',
      apart: true,
      timeout: 10000,
      run: async () => {
        const m = M();
        m.pose(0);
        await m.frames(3);
        const band = m.parts.ring.band;
        // The point of the band nearest the camera.
        const center = new THREE.Vector3().setFromMatrixPosition(band.matrixWorld);
        const axis = new THREE.Vector3(0, 1, 0).transformDirection(band.matrixWorld);
        const v = m.camera.position.clone().sub(center);
        v.addScaledVector(axis, -v.dot(axis)).normalize();
        const top = center.addScaledVector(v, 0.37).project(m.camera);
        const r = m.canvas.getBoundingClientRect();
        const pt = { x: r.left + (top.x * 0.5 + 0.5) * r.width, y: r.top + (0.5 - top.y * 0.5) * r.height };
        const hit = await pressAt(pt);
        const eng = document.getElementById('engraving');
        return need(!eng.contains(hit), `at ${pt.x.toFixed(0)}, ${pt.y.toFixed(0)}: <${hit?.localName}${hit?.id ? ` id=${hit.id}` : ''}>`);
      },
    },
  ];
}
