// Three rooms for /prompt-room/, built from boxes in three.js. Each has the same nine named
// slots in different places, so one plan can be tried in every room. The rooms stand in for
// generated worlds: a world generator would hand over a mesh and a list like SLOTS below.
import * as THREE from 'three';

// #region slots
/**
 * What the planner is told about each slot. `kind` is what the slot looks like in the room;
 * `note` is anything a person would notice that the numbers don't say.
 */
export const SLOT_TEXT = {
  banner: { kind: 'banner', note: 'a long strip high on the main wall, seen from anywhere in the room' },
  'door-1': { kind: 'door sign', note: 'a small sign over the first door' },
  'door-2': { kind: 'door sign', note: 'a small sign over the second door' },
  'door-3': { kind: 'door sign', note: 'a small sign over the third door' },
  book: { kind: 'open book', note: 'an open book on a stand, made for long reading' },
  desk: { kind: 'tablet on a desk', note: 'a tablet propped at hand height, made for typing and tapping' },
  board: { kind: 'notice board', note: 'a pin board on a side wall' },
  frame: { kind: 'picture frame', note: 'a frame on the wall for a picture' },
  hidden: { kind: 'picture frame', note: 'a frame on the wall' },
};
// #endregion slots

const P = (x, y, z) => new THREE.Vector3(x, y, z);
// Slot transforms: centre, size in metres (w, h), yaw (turn about y) and tilt (lean back).
// The hidden slot is behind something in every room; its note doesn't say so, on purpose.
export const ROOMS = {
  study: {
    name: 'Study',
    colours: { wall: 0xd9cdb8, floor: 0x7a5a3c, trim: 0x4a3626, accent: 0x2f5d50 },
    slots: {
      banner: { at: P(0, 2.5, -2.97), size: [2.2, 0.42] },
      'door-1': { at: P(-2.97, 2.28, -2.0), size: [0.72, 0.22], yaw: Math.PI / 2 },
      'door-2': { at: P(-2.97, 2.28, -0.6), size: [0.72, 0.22], yaw: Math.PI / 2 },
      'door-3': { at: P(-2.97, 2.28, 0.8), size: [0.72, 0.22], yaw: Math.PI / 2 },
      book: { at: P(-1.0, 1.18, -1.2), size: [0.9, 0.62], yaw: 0.35, tilt: 0.85 },
      desk: { at: P(1.35, 1.0, -1.0), size: [0.8, 0.56], yaw: -0.35, tilt: 0.45 },
      board: { at: P(2.97, 1.5, 0.1), size: [1.3, 0.95], yaw: -Math.PI / 2 },
      frame: { at: P(1.55, 1.65, -2.97), size: [1.0, 0.7] },
      hidden: { at: P(-0.75, 1.45, -2.97), size: [0.8, 0.6] },
    },
    furniture: [
      { box: [1.6, 0.06, 0.8], at: P(1.35, 0.75, -1.1), c: 'trim' }, // desk top
      { box: [0.06, 0.72, 0.7], at: P(0.6, 0.37, -1.1), c: 'trim' },
      { box: [0.06, 0.72, 0.7], at: P(2.1, 0.37, -1.1), c: 'trim' },
      { box: [0.12, 1.05, 0.12], at: P(-1.0, 0.55, -1.25), c: 'trim' }, // lectern
      { box: [1.5, 2.1, 0.42], at: P(-0.75, 1.05, -2.55), c: 'trim', books: true }, // bookcase in front of the hidden frame
      { box: [1.4, 0.45, 0.6], at: P(0.4, 0.23, 1.2), c: 'accent' }, // a low sofa
    ],
    doors: { wall: 'left', at: [-2.0, -0.6, 0.8] },
    view: { pos: P(0.9, 1.65, 3.4), look: P(-0.2, 1.3, -1.2) },
  },
  cafe: {
    name: 'Café',
    colours: { wall: 0xe9e1d4, floor: 0x3e3e44, trim: 0x8a5a34, accent: 0xb8492f },
    slots: {
      banner: { at: P(0.6, 2.55, -2.97), size: [2.4, 0.42] },
      'door-1': { at: P(2.97, 2.28, -2.1), size: [0.72, 0.22], yaw: -Math.PI / 2 },
      'door-2': { at: P(2.97, 2.28, -0.7), size: [0.72, 0.22], yaw: -Math.PI / 2 },
      'door-3': { at: P(2.97, 2.28, 0.7), size: [0.72, 0.22], yaw: -Math.PI / 2 },
      book: { at: P(-1.6, 1.12, 0.3), size: [0.9, 0.62], yaw: 0.6, tilt: 0.8 },
      desk: { at: P(0.6, 1.25, -1.7), size: [0.8, 0.56], yaw: 0, tilt: 0.4 },
      board: { at: P(-2.97, 1.6, -1.2), size: [1.4, 1.0], yaw: Math.PI / 2 },
      frame: { at: P(-0.9, 1.7, -2.97), size: [0.9, 0.65] },
      hidden: { at: P(1.9, 1.5, -2.97), size: [0.8, 0.6] },
    },
    furniture: [
      { box: [2.6, 1.0, 0.6], at: P(0.4, 0.5, -1.95), c: 'trim' }, // counter
      { box: [0.45, 2.9, 0.45], at: P(1.9, 1.45, -2.2), c: 'accent' }, // pillar in front of the hidden frame
      { box: [0.1, 0.95, 0.1], at: P(-1.6, 0.48, 0.25), c: 'trim' }, // menu stand
      { box: [0.7, 0.05, 0.7], at: P(-0.6, 0.74, 1.0), c: 'trim' }, // table
      { box: [0.06, 0.72, 0.06], at: P(-0.6, 0.37, 1.0), c: 'trim' },
    ],
    doors: { wall: 'right', at: [-2.1, -0.7, 0.7] },
    view: { pos: P(-0.4, 1.65, 3.4), look: P(0.4, 1.35, -1.2) },
  },
  gallery: {
    name: 'Gallery',
    colours: { wall: 0xf2f1ee, floor: 0xb9ad9a, trim: 0x2b2b2e, accent: 0x6d7f99 },
    slots: {
      banner: { at: P(-2.97, 2.5, -0.4), size: [2.4, 0.42], yaw: Math.PI / 2 },
      'door-1': { at: P(-1.6, 2.28, -2.97), size: [0.72, 0.22] },
      'door-2': { at: P(0.0, 2.28, -2.97), size: [0.72, 0.22] },
      'door-3': { at: P(1.6, 2.28, -2.97), size: [0.72, 0.22] },
      book: { at: P(0.3, 1.15, -0.4), size: [0.9, 0.62], yaw: 0.2, tilt: 0.75 },
      desk: { at: P(-1.9, 1.05, 1.2), size: [0.8, 0.56], yaw: 1.0, tilt: 0.45 },
      board: { at: P(2.97, 1.45, 1.0), size: [1.1, 0.85], yaw: -Math.PI / 2 },
      frame: { at: P(2.97, 1.6, -1.3), size: [1.6, 1.1], yaw: -Math.PI / 2 },
      hidden: { at: P(-2.97, 1.4, -2.0), size: [0.8, 0.6], yaw: Math.PI / 2 },
    },
    furniture: [
      { box: [0.5, 1.0, 0.5], at: P(0.3, 0.5, -0.5), c: 'trim' }, // plinth
      { box: [0.15, 2.4, 1.6], at: P(-2.3, 1.2, -2.0), c: 'wall2' }, // partition in front of the hidden frame
      { box: [0.4, 0.9, 0.4], at: P(-1.9, 0.45, 1.25), c: 'accent' }, // kiosk
      { box: [1.6, 0.42, 0.45], at: P(1.4, 0.21, 0.6), c: 'trim' }, // bench
    ],
    doors: { wall: 'back', at: [-1.6, 0.0, 1.6] },
    view: { pos: P(-0.3, 1.65, 3.4), look: P(0.4, 1.3, -1.0) },
  },
};

/** The slot's world matrix pieces: the plane faces +z before yaw and tilt. */
export function slotObject(slot) {
  const o = new THREE.Object3D();
  o.position.copy(slot.at);
  o.rotation.set(-(slot.tilt ?? 0), slot.yaw ?? 0, 0, 'YXZ');
  o.updateMatrixWorld();
  return o;
}

/** Builds a room's walls, furniture and the empty slot frames into a group. */
export function buildRoom(key) {
  const room = ROOMS[key];
  const g = new THREE.Group();
  const c = room.colours;
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const box = (w, h, d, color, at) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)); m.position.copy(at); g.add(m); return m; };
  box(6, 0.1, 6.8, c.floor, P(0, -0.05, 0.4));
  box(6, 3, 0.1, c.wall, P(0, 1.5, -3.05));
  box(0.1, 3, 6.8, c.wall, P(-3.05, 1.5, 0.4));
  box(0.1, 3, 6.8, c.wall, P(3.05, 1.5, 0.4));
  box(6, 0.1, 6.8, new THREE.Color(c.wall).multiplyScalar(0.75).getHex(), P(0, 3.05, 0.4)); // ceiling
  const wall2 = new THREE.Color(c.wall).multiplyScalar(0.9).getHex();
  for (const f of room.furniture) {
    const m = box(...f.box, f.c === 'wall2' ? wall2 : c[f.c], f.at);
    if (f.books) {
      for (let s = 0; s < 4; s++) for (let b = 0; b < 9; b++) {
        const h = 0.3 + ((b * 7 + s * 3) % 5) * 0.03;
        box(0.12, h, 0.3, [0x7a2e2e, 0x2e4f7a, 0xc9a64a, 0x3f6b3f][(b + s) % 4], P(f.at.x - 0.62 + b * 0.15, f.at.y - 0.85 + s * 0.5 + h / 2, f.at.z + 0.08));
      }
    }
  }
  // Doors on one wall.
  for (const z of room.doors.at) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.05, 0.06), mat(c.trim));
    if (room.doors.wall === 'left') { d.position.set(-2.99, 1.03, z); d.rotation.y = Math.PI / 2; }
    if (room.doors.wall === 'right') { d.position.set(2.99, 1.03, z); d.rotation.y = -Math.PI / 2; }
    if (room.doors.wall === 'back') { d.position.set(z, 1.03, -2.99); }
    g.add(d);
  }
  // A thin frame behind every slot, so an empty slot still shows, and taps on it can find it.
  for (const [id, s] of Object.entries(room.slots)) {
    const o = slotObject(s);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(s.size[0] + 0.06, s.size[1] + 0.06), mat(0x1d1d20, { roughness: 0.6 }));
    back.position.copy(o.position);
    back.quaternion.copy(o.quaternion);
    back.translateZ(-0.01);
    back.userData.slot = id;
    g.add(back);
  }
  g.add(new THREE.HemisphereLight(0xffffff, 0x6a5a4a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
  sun.position.set(2, 4, 3);
  g.add(sun);
  return g;
}
