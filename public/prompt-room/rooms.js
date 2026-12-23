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


// ------------------------------------------------------------------ building a room

/** A texture drawn on a 2D canvas once, for floors, walls and fabric. */
function canvasTexture(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}
// Whole-number hash, so the patterns are the same everywhere.
const hash = (x, y = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const shadeHex = (hex, k) => { const c = new THREE.Color(hex).multiplyScalar(k); return `#${c.getHexString()}`; };

const TEXTURES = {
  planks: (base) => canvasTexture(512, 512, (g, w, h) => {
    for (let r = 0; r < 8; r++) {
      let x = -((r * 173) % 300);
      while (x < w) {
        const len = 180 + hash(r, x) * 220;
        g.fillStyle = shadeHex(base, 0.82 + hash(x, r) * 0.32);
        g.fillRect(x, r * 64, len, 64);
        for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(40,20,10,${0.05 + hash(k, x) * 0.06})`; g.fillRect(x, r * 64 + hash(k, r + x) * 64, len, 1 + hash(x, k) * 2); }
        g.fillStyle = 'rgba(20,10,5,.55)'; g.fillRect(x, r * 64, 2, 64);
        x += len;
      }
      g.fillStyle = 'rgba(20,10,5,.5)'; g.fillRect(0, r * 64, w, 2);
    }
  }, [3, 3]),
  tiles: (a, b) => canvasTexture(256, 256, (g, w, h) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = shadeHex((i + j) % 2 ? a : b, 0.94 + hash(i, j) * 0.1); g.fillRect(i * 32, j * 32, 32, 32);
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(i * 32, j * 32, 32, 1); g.fillRect(i * 32, j * 32, 1, 32);
    }
  }, [6, 6]),
  concrete: (base) => canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) { const v = hash(k, 1); g.fillStyle = v > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; g.beginPath(); g.arc(hash(k, 2) * w, hash(k, 3) * h, 2 + hash(k, 4) * 30, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 255, w, 2); g.fillRect(255, 0, 2, h);
  }, [3, 3]),
  plaster: (base, k = 0.02) => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let n = 0; n < 900; n++) { g.fillStyle = hash(n, 5) > 0.5 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${k})`; g.fillRect(hash(n, 6) * w, hash(n, 7) * h, 3 + hash(n, 8) * 14, 3 + hash(n, 9) * 14); }
  }, [3, 2]),
  stripes: (a, b) => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.fillStyle = b; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 12, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 14, 0, 2, h); }
  }, [6, 1.5]),
  subway: () => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#cfcac0'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let i = -1; i < 5; i++) {
      g.fillStyle = shadeHex('#f4f1ea', 0.95 + hash(r, i) * 0.06);
      g.fillRect(i * 64 + (r % 2) * 32 + 2, r * 32 + 2, 60, 28);
    }
  }, [8, 2]),
  rug: (a, b, c) => canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.strokeStyle = c; g.lineWidth = 14; g.strokeRect(24, 24, w - 48, h - 48);
    g.strokeStyle = b; g.lineWidth = 6; g.strokeRect(52, 52, w - 104, h - 104);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const x = 96 + i * 64, y = 96 + j * 64;
      g.fillStyle = (i + j) % 2 ? b : c; g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 22, y); g.lineTo(x, y + 22); g.lineTo(x - 22, y); g.fill();
    }
    for (let k = 0; k < 4000; k++) { g.fillStyle = `rgba(0,0,0,${hash(k, 11) * 0.08})`; g.fillRect(hash(k, 12) * w, hash(k, 13) * h, 2, 2); }
  }),
  cork: () => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#b48a5a'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3000; k++) { g.fillStyle = hash(k, 14) > 0.5 ? 'rgba(90,55,25,.35)' : 'rgba(230,190,140,.25)'; g.fillRect(hash(k, 15) * w, hash(k, 16) * h, 2, 2); }
  }),
};

const STYLE = {
  study: {
    floor: () => TEXTURES.planks('#8a5c36'), wall: () => TEXTURES.stripes('#e7dcc4', '#ddd0b4'), wainscot: '#2f4f45', ceiling: '#efe7d6',
    rug: () => TEXTURES.rug('#7a2b26', '#d9b56a', '#1f3b4a'), rugAt: [0.2, 0.9, 3.0, 2.2],
    window: { wall: 'right', z: -2.1, w: 0.95, h: 1.45, y: 1.55 },
    light: { warm: 0xffb469, sky: 0xbcd3ff },
  },
  cafe: {
    floor: () => TEXTURES.tiles('#2c2c30', '#d8d2c4'), wall: () => TEXTURES.plaster('#efe3cf'), wainscot: 'subway', ceiling: '#f3ece0',
    window: { wall: 'left', z: 1.7, w: 1.4, h: 1.6, y: 1.5 },
    light: { warm: 0xffc27a, sky: 0xc6dcff },
  },
  gallery: {
    floor: () => TEXTURES.concrete('#a8a094'), wall: () => TEXTURES.plaster('#f4f3f0', 0.006), ceiling: '#f7f7f5',
    skylight: true,
    light: { warm: 0xfff0dc, sky: 0xdfe9ff },
  },
};

/** Builds a room: walls, floor, ceiling, furniture, lights and a frame for every slot. */
export function buildRoom(key) {
  const room = ROOMS[key], style = STYLE[key], c = room.colours;
  const g = new THREE.Group();
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
  const add = (geo, m, at, rot) => {
    const mesh = new THREE.Mesh(geo, m);
    if (at) mesh.position.copy(at);
    if (rot) mesh.rotation.set(...rot);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const box = (w, h, d, m, at, rot) => add(new THREE.BoxGeometry(w, h, d), m.isMaterial ? m : std({ color: m }), at, rot);
  const cyl = (r0, r1, h, m, at, seg = 24) => add(new THREE.CylinderGeometry(r0, r1, h, seg), m.isMaterial ? m : std({ color: m }), at);
  const sphere = (r, m, at) => add(new THREE.SphereGeometry(r, 20, 14), m.isMaterial ? m : std({ color: m }), at);
  const wood = std({ color: c.trim, roughness: 0.55 });
  const brass = std({ color: 0xc9a24a, metalness: 0.9, roughness: 0.32 });
  const glow = (hex, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

  // Floor, walls, ceiling. The front of the room is open, behind the camera.
  const floor = add(new THREE.PlaneGeometry(6, 6.8), std({ map: style.floor(), roughness: 0.55 }), P(0, 0, 0.4), [-Math.PI / 2, 0, 0]);
  floor.castShadow = false;
  const wallMat = std({ map: style.wall(), roughness: 0.92 });
  const ceil = add(new THREE.PlaneGeometry(6, 6.8), std({ color: style.ceiling, roughness: 1, emissive: style.ceiling, emissiveIntensity: 0.22 }), P(0, 3, 0.4), [Math.PI / 2, 0, 0]);
  ceil.castShadow = false;
  const walls = {
    back: { at: P(0, 1.5, -3), rot: [0, 0, 0], len: 6 },
    left: { at: P(-3, 1.5, 0.4), rot: [0, Math.PI / 2, 0], len: 6.8 },
    right: { at: P(3, 1.5, 0.4), rot: [0, -Math.PI / 2, 0], len: 6.8 },
  };
  const win = style.window;
  for (const [name, w] of Object.entries(walls)) {
    let geo = new THREE.PlaneGeometry(w.len, 3);
    if (win && win.wall === name) {
      // A wall with a window in it: a shape with a hole.
      const s = new THREE.Shape([new THREE.Vector2(-w.len / 2, -1.5), new THREE.Vector2(w.len / 2, -1.5), new THREE.Vector2(w.len / 2, 1.5), new THREE.Vector2(-w.len / 2, 1.5)]);
      // A wall turned to face +x runs from +z to -z along its own x, and one facing -x the other way.
      const u = name === 'left' ? 0.4 - win.z : win.z - 0.4, y = win.y - 1.5;
      s.holes.push(new THREE.Path([new THREE.Vector2(u - win.w / 2, y - win.h / 2), new THREE.Vector2(u + win.w / 2, y - win.h / 2), new THREE.Vector2(u + win.w / 2, y + win.h / 2), new THREE.Vector2(u - win.w / 2, y + win.h / 2)]));
      geo = new THREE.ShapeGeometry(s);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (geo.attributes.position.getX(i) + w.len / 2) / w.len, (geo.attributes.position.getY(i) + 1.5) / 3);
    }
    const m = add(geo, wallMat, w.at, w.rot);
    m.castShadow = false;
    // Skirting board, a dado rail or panelling below it, and a cornice under the ceiling.
    const along = (len, h, d, y, mat) => {
      const b = box(len, h, d, mat, w.at.clone().setY(y), w.rot);
      b.position.add(new THREE.Vector3(0, 0, d / 2).applyEuler(new THREE.Euler(...w.rot)));
      return b;
    };
    along(w.len, 0.14, 0.03, 0.07, wood);
    along(w.len, 0.1, 0.06, 2.95, std({ color: shadeHex(style.ceiling, 0.97), roughness: 0.9 }));
    if (style.wainscot === 'subway') {
      const t = along(w.len, 1.2, 0.012, 0.6, std({ map: TEXTURES.subway(), roughness: 0.25 }));
      t.receiveShadow = true;
      along(w.len, 0.05, 0.04, 1.22, std({ color: 0x2f5d50, roughness: 0.4 }));
    } else if (style.wainscot) {
      along(w.len, 0.95, 0.015, 0.52, std({ color: style.wainscot, roughness: 0.6 }));
      along(w.len, 0.05, 0.045, 1.0, wood);
    }
  }

  // The window: a frame with glazing bars, bright sky behind it, and daylight coming in.
  let sunFrom = P(2, 4, 3);
  if (win) {
    const x = win.wall === 'left' ? -3 : 3, s = win.wall === 'left' ? 1 : -1;
    const sky = add(new THREE.PlaneGeometry(win.w, win.h), glow(0xdcebff, 1.25), P(x - s * 0.12, win.y, win.z), [0, s * Math.PI / 2, 0]);
    sky.castShadow = sky.receiveShadow = false;
    const bar = (w, h, at) => box(0.06, h, w, 0xf1eee6, at);
    bar(win.w + 0.12, 0.08, P(x, win.y - win.h / 2, win.z)); bar(win.w + 0.12, 0.08, P(x, win.y + win.h / 2, win.z));
    bar(0.08, win.h, P(x, win.y, win.z - win.w / 2)); bar(0.08, win.h, P(x, win.y, win.z + win.w / 2));
    bar(0.035, win.h, P(x, win.y, win.z)); bar(win.w, 0.035, P(x, win.y + 0.1, win.z));
    box(0.2, 0.05, win.w + 0.2, 0xf1eee6, P(x + s * 0.06, win.y - win.h / 2 - 0.02, win.z));
    sunFrom = P(x - s * 6, 4.6, win.z + 1.5);
  }

  // Doors: panels, a frame round each and a brass handle.
  for (const z of room.doors.at) {
    const dg = new THREE.Group();
    const panel = std({ color: c.trim, roughness: 0.5 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.05, 0.05), panel);
    door.position.y = 1.025; door.castShadow = door.receiveShadow = true; dg.add(door);
    for (const [py, ph] of [[0.55, 0.75], [1.5, 0.75]]) for (const px of [-0.2, 0.2]) {
      const raised = new THREE.Mesh(new THREE.BoxGeometry(0.3, ph, 0.02), std({ color: shadeHex(new THREE.Color(c.trim).getHex(), 1.12), roughness: 0.5 }));
      raised.position.set(px, py, 0.03); dg.add(raised);
    }
    for (const [w, h, x, y] of [[1.06, 0.08, 0, 2.09], [0.08, 2.13, -0.49, 1.065], [0.08, 2.13, 0.49, 1.065]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.07), std({ color: 0xf0ece2, roughness: 0.6 }));
      f.position.set(x, y, 0.01); dg.add(f);
    }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), brass);
    knob.position.set(0.34, 1.0, 0.07); dg.add(knob);
    if (room.doors.wall === 'left') { dg.position.set(-2.99, 0, z); dg.rotation.y = Math.PI / 2; }
    if (room.doors.wall === 'right') { dg.position.set(2.99, 0, z); dg.rotation.y = -Math.PI / 2; }
    if (room.doors.wall === 'back') dg.position.set(z, 0, -2.99);
    g.add(dg);
  }

  // A rug.
  if (style.rug) {
    const [rx, rz, rw, rd] = style.rugAt;
    const rug = add(new THREE.PlaneGeometry(rw, rd), std({ map: style.rug(), roughness: 1 }), P(rx, 0.006, rz), [-Math.PI / 2, 0, 0]);
    rug.castShadow = false;
  }

  // Furniture: the boxes from the room's list (they decide what hides what), drawn as
  // proper furniture where the list says what they are.
  furnish(key, room, { box, cyl, sphere, std, wood, brass, glow, c });

  // A frame for every slot, by what the slot is. A frame with nothing in it still shows,
  // and a tap on it finds the slot.
  for (const [id, s] of Object.entries(room.slots)) slotFrame(g, id, s, { std, brass, wood });

  // Light: sky through the window, a warm lamp, and the sky's fill.
  g.add(new THREE.HemisphereLight(style.light.sky, 0x7a6450, 0.75));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.copy(sunFrom);
  sun.target.position.set(0, 0.6, -0.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 0.5, far: 16 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  g.add(sun, sun.target);
  return g;
}

/** Furniture for each room. `room.furniture` keeps the hiding boxes the checks rely on. */
function furnish(key, room, k) {
  const { box, cyl, sphere, std, wood, brass, glow, c } = k;
  const F = room.furniture;
  if (key === 'study') {
    // Desk: top, drawers, legs.
    const top = F[0];
    box(1.6, 0.05, 0.8, wood, top.at);
    box(0.5, 0.62, 0.72, wood, P(1.85, 0.42, -1.1));
    for (let i = 0; i < 3; i++) { box(0.44, 0.17, 0.02, std({ color: shadeHex(c.trim, 1.15), roughness: 0.5 }), P(1.85, 0.62 - i * 0.2, -0.73)); cyl(0.015, 0.015, 0.02, k.brass, P(1.85, 0.62 - i * 0.2, -0.715)); }
    for (const x of [0.65]) for (const z of [-1.42, -0.78]) box(0.05, 0.72, 0.05, wood, P(x, 0.37, z));
    // A green banker's lamp on the desk.
    cyl(0.08, 0.1, 0.03, k.brass, P(2.0, 0.79, -1.38)); cyl(0.012, 0.012, 0.3, k.brass, P(2.0, 0.95, -1.38));
    const shade = cyl(0.04, 0.12, 0.08, std({ color: 0x1f6b4a, roughness: 0.3, metalness: 0.2 }), P(2.0, 1.12, -1.33));
    shade.rotation.x = -0.25;
    const bulb = sphere(0.03, glow(0xffd08a, 1.6), P(2.0, 1.08, -1.32)); bulb.castShadow = false;
    const lamp = new THREE.PointLight(0xffb469, 1.6, 4, 1.6); lamp.position.set(2.0, 1.05, -1.2); bulb.parent.add(lamp);
    // Lectern: a post on a foot, under the book.
    box(0.5, 0.04, 0.4, wood, P(-1.0, 0.02, -1.25));
    cyl(0.05, 0.06, 1.02, wood, P(-1.0, 0.55, -1.25));
    // Bookcase in front of the hidden frame: sides, shelves, books of every height and colour.
    const bc = F[4];
    const [bw, bh, bd] = bc.box, bx = bc.at.x, by = bc.at.y, bz = bc.at.z;
    box(bw, bh, 0.03, wood, P(bx, by, bz - bd / 2 + 0.015));
    for (const sx of [-1, 1]) box(0.04, bh, bd, wood, P(bx + sx * (bw / 2 - 0.02), by, bz));
    box(bw, 0.05, bd, wood, P(bx, by + bh / 2 - 0.025, bz));
    const colours = [0x7a2e2e, 0x2e4f7a, 0xc9a64a, 0x3f6b3f, 0xe6dcc4, 0x5b3b5e, 0x1f1f24, 0xb5562e];
    for (let sh = 0; sh < 5; sh++) {
      const y0 = by - bh / 2 + 0.02 + sh * (bh / 5);
      box(bw - 0.08, 0.03, bd - 0.02, wood, P(bx, y0, bz));
      let x = bx - bw / 2 + 0.06;
      while (x < bx + bw / 2 - 0.12) {
        const t = 0.025 + hash(sh, x * 100) * 0.03, h = 0.2 + hash(x * 100, sh) * 0.13;
        if (hash(sh * 7, x * 300) < 0.08) { x += 0.08; continue; }
        const b = box(t, h, 0.2 + hash(x * 50, 1) * 0.06, colours[(hash(x * 70, sh) * colours.length) | 0], P(x + t / 2, y0 + 0.015 + h / 2, bz + 0.02));
        b.material.roughness = 0.7;
        x += t + 0.004;
      }
    }
    // Sofa with cushions, a side table and a floor lamp.
    const sofa = std({ color: c.accent, roughness: 0.95 });
    box(1.5, 0.3, 0.75, sofa, P(0.4, 0.27, 1.25)); box(1.5, 0.45, 0.18, sofa, P(0.4, 0.6, 1.55));
    for (const sx of [-1, 1]) box(0.16, 0.5, 0.75, sofa, P(0.4 + sx * 0.75, 0.37, 1.25));
    for (const sx of [-0.36, 0.36]) box(0.66, 0.12, 0.6, std({ color: shadeHex(new THREE.Color(c.accent).getHex(), 1.15), roughness: 1 }), P(0.4 + sx, 0.47, 1.22));
    box(0.34, 0.3, 0.12, std({ color: 0xd9b56a, roughness: 1 }), P(0.05, 0.64, 1.42), [0.25, 0.2, 0]);
    cyl(0.22, 0.22, 0.03, wood, P(-0.7, 0.55, 1.3)); cyl(0.03, 0.03, 0.55, wood, P(-0.7, 0.27, 1.3));
    cyl(0.12, 0.14, 0.03, k.brass, P(2.45, 0.015, 2.6)); cyl(0.015, 0.015, 1.5, k.brass, P(2.45, 0.77, 2.6));
    const fl = cyl(0.12, 0.2, 0.26, std({ color: 0xf1e3c4, roughness: 1, emissive: 0xffc070, emissiveIntensity: 0.5 }), P(2.45, 1.6, 2.6)); fl.castShadow = false;
    const fll = new THREE.PointLight(0xffb469, 1.3, 5, 1.5); fll.position.set(2.45, 1.55, 2.6); fl.parent.add(fll);
    // A plant in a pot in the corner.
    plant(-2.45, 2.6, k);
  }
  if (key === 'cafe') {
    // Counter: panelled wood front, marble top, an espresso machine and cups.
    const ct = F[0];
    box(2.6, 0.96, 0.58, wood, P(ct.at.x, 0.48, ct.at.z));
    for (let i = 0; i < 6; i++) box(0.36, 0.6, 0.02, std({ color: shadeHex(c.trim, 1.15), roughness: 0.5 }), P(ct.at.x - 1.05 + i * 0.42, 0.5, ct.at.z + 0.3));
    box(2.7, 0.05, 0.66, std({ color: 0xece8e0, roughness: 0.15 }), P(ct.at.x, 1.0, ct.at.z));
    const steel = std({ color: 0xcfd3d6, metalness: 0.9, roughness: 0.25 });
    box(0.55, 0.42, 0.4, steel, P(-0.55, 1.24, -2.05)); box(0.5, 0.06, 0.36, std({ color: 0x222222 }), P(-0.55, 1.47, -2.05));
    for (const x of [-0.7, -0.4]) cyl(0.025, 0.025, 0.06, steel, P(x, 1.1, -1.85));
    for (const x of [-0.05, 0.05, 1.45, 1.55]) cyl(0.035, 0.03, 0.07, std({ color: 0xf4f1ea, roughness: 0.3 }), P(x, 1.06, -1.85));
    // Pillar in front of the hidden frame, with a moulded foot and head.
    const pl = F[1];
    box(...pl.box, std({ color: c.accent, roughness: 0.6 }), pl.at);
    box(0.55, 0.12, 0.55, std({ color: shadeHex(new THREE.Color(c.accent).getHex(), 0.8) }), P(pl.at.x, 0.06, pl.at.z));
    box(0.55, 0.1, 0.55, std({ color: shadeHex(new THREE.Color(c.accent).getHex(), 0.8) }), P(pl.at.x, 2.85, pl.at.z));
    // Menu stand under the book slot, a bistro table and two chairs.
    box(0.36, 0.03, 0.3, wood, P(-1.6, 0.015, 0.25)); cyl(0.03, 0.03, 0.95, std({ color: 0x222222, metalness: 0.6, roughness: 0.4 }), P(-1.6, 0.48, 0.25));
    const marble = std({ color: 0xece8e0, roughness: 0.2 });
    cyl(0.36, 0.36, 0.03, marble, P(-0.6, 0.75, 1.0), 32); cyl(0.03, 0.03, 0.72, std({ color: 0x222222, metalness: 0.6, roughness: 0.4 }), P(-0.6, 0.37, 1.0)); cyl(0.2, 0.22, 0.02, std({ color: 0x222222, metalness: 0.6 }), P(-0.6, 0.01, 1.0));
    for (const [x, z, r] of [[-1.15, 1.2, 0.8], [-0.05, 1.25, -0.9]]) chair(x, z, r, k);
    cyl(0.04, 0.035, 0.08, std({ color: 0xf4f1ea, roughness: 0.3 }), P(-0.5, 0.8, 0.95));
    // Two pendant lamps over the table, well clear of every slot.
    for (const [x, z] of [[-0.6, 1.0]]) {
      cyl(0.006, 0.006, 0.8, std({ color: 0x111111 }), P(x, 2.6, z));
      const sh = cyl(0.06, 0.2, 0.18, std({ color: 0x2f5d50, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide }), P(x, 2.15, z), 28);
      const b = sphere(0.045, glow(0xffd08a, 1.8), P(x, 2.08, z)); b.castShadow = false; sh.castShadow = false;
      const l = new THREE.PointLight(0xffc27a, 1.4, 4.5, 1.6); l.position.set(x, 2.0, z); sh.parent.add(l);
    }
    plant(-2.45, -2.45, k); plant(2.45, 2.4, k);
  }
  if (key === 'gallery') {
    // Plinth under the book, the partition in front of the hidden frame, a kiosk, a bench.
    box(...F[0].box, std({ color: 0xf4f3f0, roughness: 0.6 }), F[0].at);
    box(...F[1].box, std({ color: 0xeae8e3, roughness: 0.9 }), F[1].at);
    box(...F[2].box, std({ color: c.accent, roughness: 0.5 }), F[2].at);
    const bench = std({ color: 0x8a5a34, roughness: 0.5 });
    box(1.6, 0.06, 0.45, bench, P(1.4, 0.42, 0.6));
    for (const sx of [-0.7, 0.7]) box(0.05, 0.4, 0.4, std({ color: 0x222222, metalness: 0.7, roughness: 0.35 }), P(1.4 + sx, 0.2, 0.6));
    // A sculpture on its own plinth near the front: a twisted stack of stones.
    box(0.45, 0.8, 0.45, std({ color: 0xf4f3f0, roughness: 0.6 }), P(2.35, 0.4, 2.6));
    for (let i = 0; i < 5; i++) { const s = sphere(0.16 - i * 0.02, std({ color: [0x6f6a63, 0x9a8f80, 0x4f4a45, 0xb3a690, 0x7d7468][i], roughness: 0.4 }), P(2.35 + Math.sin(i * 1.3) * 0.05, 0.92 + i * 0.22, 2.6)); s.scale.y = 0.7; }
    // Track lights along the ceiling, aimed at the walls.
    for (const z of [-2.2, -0.6, 1.0]) box(5.2, 0.04, 0.04, std({ color: 0x222222, metalness: 0.6 }), P(0, 2.96, z));
    for (const [x, z] of [[-1.6, -2.2], [0, -2.2], [1.6, -2.2], [2.2, -1.3], [2.2, 1.0], [-2.2, -0.6]]) {
      const head = cyl(0.04, 0.05, 0.14, std({ color: 0x222222, metalness: 0.6, roughness: 0.4 }), P(x, 2.86, z));
      head.castShadow = false;
    }
    for (const [x, z, tx, ty, tz] of [[2.0, -1.3, 2.97, 1.6, -1.3], [2.0, 1.0, 2.97, 1.45, 1.0], [-1.9, -0.4, -2.97, 2.3, -0.4]]) {
      const sp = new THREE.SpotLight(0xfff0dc, 6, 6, 0.55, 0.6, 1.4);
      sp.position.set(x, 2.85, z); sp.target.position.set(tx, ty, tz);
      box.call(null, 0.01, 0.01, 0.01, 0x222222, P(x, 2.95, z)).parent.add(sp, sp.target);
    }
    // A skylight.
    const sky = box(2.2, 0.02, 1.2, glow(0xe8f0ff, 1.3), P(0, 2.995, 0.2)); sky.castShadow = false;
    plant(-2.5, 2.6, k);
  }
}

function chair(x, z, r, k) {
  const g = new THREE.Group();
  const m = k.std({ color: 0x2b2b2e, metalness: 0.5, roughness: 0.4 }), seat = k.std({ color: 0x8a5a34, roughness: 0.6 });
  const part = (geo, mat, px, py, pz) => { const o = new THREE.Mesh(geo, mat); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); };
  part(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 24), seat, 0, 0.47, 0);
  for (const [dx, dz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) part(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 8), m, dx, 0.23, dz);
  part(new THREE.TorusGeometry(0.18, 0.012, 8, 24, Math.PI), m, 0, 0.72, -0.15);
  for (const dx of [-0.18, 0.18]) part(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), m, dx, 0.6, -0.15);
  g.position.set(x, 0, z); g.rotation.y = r;
  k.box(0.001, 0.001, 0.001, 0x000000, P(x, 0, z)).parent.add(g);
}

function plant(x, z, k) {
  k.cyl(0.2, 0.15, 0.4, k.std({ color: 0xb5603c, roughness: 0.9 }), P(x, 0.2, z));
  k.cyl(0.19, 0.19, 0.02, k.std({ color: 0x3a2a1e }), P(x, 0.39, z));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.12 + hash(i, 3) * 0.12;
    const leaf = k.sphere(0.16 + hash(i, 4) * 0.08, k.std({ color: [0x3d6b2d, 0x2f5a24, 0x4f7f35][i % 3], roughness: 0.8 }), P(x + Math.cos(a) * r, 0.75 + hash(i, 5) * 0.6, z + Math.sin(a) * r));
    leaf.scale.set(1, 1.4, 0.6);
    leaf.rotation.y = a;
  }
}

/** The frame behind a slot, by what kind of slot it is. */
function slotFrame(g, id, s, k) {
  const o = slotObject(s), [w, h] = s.size;
  const group = new THREE.Group();
  group.position.copy(o.position); group.quaternion.copy(o.quaternion);
  const part = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    m.userData.slot = id;
    group.add(m);
    return m;
  };
  const back = (mat, pad = 0.03, depth = 0.02) => part(new THREE.BoxGeometry(w + pad * 2, h + pad * 2, depth), mat, 0, 0, -depth / 2 - 0.004);
  const rim = (mat, t, d) => {
    part(new THREE.BoxGeometry(w + t * 2, t, d), mat, 0, h / 2 + t / 2, d / 2 - 0.01);
    part(new THREE.BoxGeometry(w + t * 2, t, d), mat, 0, -h / 2 - t / 2, d / 2 - 0.01);
    part(new THREE.BoxGeometry(t, h, d), mat, -w / 2 - t / 2, 0, d / 2 - 0.01);
    part(new THREE.BoxGeometry(t, h, d), mat, w / 2 + t / 2, 0, d / 2 - 0.01);
  };
  const kind = id.startsWith('door') ? 'door' : id;
  if (kind === 'banner') { back(k.std({ color: 0x3a2a1e, roughness: 0.6 }), 0.05, 0.04); for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) part(new THREE.CylinderGeometry(0.012, 0.012, 0.5), k.brass, x, h / 2 + 0.3, -0.02); }
  else if (kind === 'door') back(k.brass, 0.025, 0.015);
  else if (kind === 'book') {
    // A leather cover under the pages, and the edge of the page block.
    back(k.std({ color: 0x5a2a1e, roughness: 0.7 }), 0.04, 0.03);
    part(new THREE.BoxGeometry(w + 0.01, h + 0.01, 0.025), k.std({ color: 0xefe6d2, roughness: 0.9 }), 0, 0, -0.012);
  } else if (kind === 'desk') {
    back(k.std({ color: 0x15161a, roughness: 0.3, metalness: 0.3 }), 0.035, 0.018);
    part(new THREE.BoxGeometry(0.12, 0.3, 0.02), k.std({ color: 0x2a2a2e, metalness: 0.6, roughness: 0.4 }), 0, -h / 2 + 0.05, -0.12).rotation.x = 0.9;
  } else if (kind === 'board') {
    back(k.std({ map: TEXTURES.cork(), roughness: 1 }), 0.05, 0.02);
    rim(k.wood, 0.05, 0.04);
  } else {
    // A gilt picture frame with a pale mount.
    back(k.std({ color: 0xf1ece0, roughness: 0.9 }), 0.06, 0.02);
    rim(k.std({ color: 0xc9a24a, metalness: 0.85, roughness: 0.35 }), 0.06, 0.05);
  }
  g.add(group);
}
