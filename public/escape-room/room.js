// room.js: draws the escape room. The form and its rules are in puzzle.js; this
// file only places the form's elements in a lit 3D room, moves the camera and
// keeps the browser's hit testing on the pictures.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { wirePuzzle } from './puzzle.js';
import { roomChecks } from './checks.js';

banner();

const form = document.getElementById('room-form');
const stage = document.getElementById('room-stage');
const canvas = document.getElementById('room-canvas');
const msg = document.getElementById('stage-msg');
const statusEl = document.getElementById('room-status');
const clockEl = document.getElementById('room-clock');
const plainBtn = document.getElementById('plain-toggle');
const byId = (id) => document.getElementById(id);
const ELEMENT_IDS = ['st-rules', 'st-desk', 'st-clock', 'st-safe', 'dial-ring', 'st-safe-inside', 'st-keypad', 'st-note', 'st-door'];
const els = Object.fromEntries(ELEMENT_IDS.map((id) => [id, byId(id)]));
const wrappers = ELEMENT_IDS.map((id) => els[id]);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------- small vector and matrix helpers (column-major) ----------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const mix3 = (a, b, t) => add(a, mul(sub(b, a), t));

function mat4Mul(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(eye, target, up = [0, 1, 0]) {
  const z = norm(sub(eye, target)), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
// The matrix that takes the unit square (0,0)-(1,1), y down, to a rectangle in
// the room: origin o is the top-left corner, x and y are its edges.
function quadMatrix(o, x, y) {
  const n = norm(cross(y, x));
  return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, n[0], n[1], n[2], 0, o[0], o[1], o[2], 1]);
}

// ---------------- the room ----------------
const H = 2.6;   // ceiling height, metres; the room is 4 m square, centred on the origin
const MAT = { element: 0, plaster: 1, floor: 2, ceiling: 3, wood: 4, metal: 5, safeInside: 6, outside: 7, shade: 8, door: 9, rug: 10, shaft: 11 };

// A box's visible faces, each with its normal facing out.
function box(min, max, mat, skip = '') {
  const [dx, dy, dz] = sub(max, min), out = [];
  if (!skip.includes('f')) out.push({ o: [max[0], max[1], min[2]], x: [-dx, 0, 0], y: [0, -dy, 0], mat });
  if (!skip.includes('b')) out.push({ o: [min[0], max[1], max[2]], x: [dx, 0, 0], y: [0, -dy, 0], mat });
  if (!skip.includes('l')) out.push({ o: [min[0], max[1], min[2]], x: [0, 0, dz], y: [0, -dy, 0], mat });
  if (!skip.includes('r')) out.push({ o: [max[0], max[1], max[2]], x: [0, 0, -dz], y: [0, -dy, 0], mat });
  if (!skip.includes('t')) out.push({ o: [min[0], max[1], min[2]], x: [dx, 0, 0], y: [0, 0, dz], mat });
  return out;
}

const DOOR = { x0: -0.5, x1: 0.5, y1: 2.05 };
const STATIC = [
  // walls, floor and ceiling, seen from inside
  { o: [-2, H, -2], x: [4, 0, 0], y: [0, -H, 0], mat: MAT.plaster, hole: true },
  { o: [2, H, 2], x: [-4, 0, 0], y: [0, -H, 0], mat: MAT.plaster },
  { o: [2, H, -2], x: [0, 0, 4], y: [0, -H, 0], mat: MAT.plaster },
  { o: [-2, H, 2], x: [0, 0, -4], y: [0, -H, 0], mat: MAT.plaster },
  { o: [-2, 0, -2], x: [4, 0, 0], y: [0, 0, 4], mat: MAT.floor },
  { o: [-2, H, 2], x: [4, 0, 0], y: [0, 0, -4], mat: MAT.ceiling },
  { o: [-1.1, 0.004, -0.9], x: [2.2, 0, 0], y: [0, 0, 1.7], mat: MAT.rug },
  // what is outside the door
  { o: [-4, 4, -7], x: [8, 0, 0], y: [0, -4.5, 0], mat: MAT.outside },
  { o: [-4, -0.01, -7], x: [8, 0, 0], y: [0, 0, 5], mat: MAT.outside },
  // door frame
  ...box([-0.6, 0, -2], [-0.5, 2.15, -1.94], MAT.wood, 'f'),
  ...box([0.5, 0, -2], [0.6, 2.15, -1.94], MAT.wood, 'f'),
  ...box([-0.6, 2.05, -2], [0.6, 2.15, -1.94], MAT.wood, 'f'),
  // desk against the south wall: top, legs, the apron round the drawer
  ...box([-0.82, 0.72, 1.28], [0.82, 0.77, 2.0], MAT.wood, 'b'),
  ...box([-0.8, 0, 1.31], [-0.74, 0.72, 1.37], MAT.wood, 'b'),
  ...box([0.74, 0, 1.31], [0.8, 0.72, 1.37], MAT.wood, 'b'),
  ...box([-0.8, 0, 1.92], [-0.74, 0.72, 1.98], MAT.wood, 'b'),
  ...box([0.74, 0, 1.92], [0.8, 0.72, 1.98], MAT.wood, 'b'),
  ...box([-0.8, 0.52, 1.31], [-0.34, 0.72, 1.95], MAT.wood, 'bt'),
  ...box([0.34, 0.52, 1.31], [0.8, 0.72, 1.95], MAT.wood, 'bt'),
  ...box([-0.34, 0.52, 1.31], [0.34, 0.535, 1.95], MAT.wood, 'bt'),
  ...box([-0.34, 0.705, 1.31], [0.34, 0.72, 1.95], MAT.wood, 'bt'),
  // the desk lamp
  ...box([0.5, 0.77, 1.7], [0.62, 0.8, 1.82], MAT.metal),
  ...box([0.55, 0.8, 1.75], [0.57, 1.02, 1.77], MAT.metal),
  ...box([0.45, 1.0, 1.65], [0.67, 1.14, 1.87], MAT.shade),
  // cabinet and safe body on the east wall (the safe's front is its door)
  ...box([1.55, 0, 0.1], [2.0, 0.8, 1.05], MAT.wood, 'r'),
  ...box([1.62, 0.8, 0.2], [2.0, 1.45, 0.95], MAT.metal, 'lr'),
  { o: [1.97, 1.43, 0.22], x: [0, 0, 0.71], y: [0, -0.61, 0], mat: MAT.safeInside, flip: true },
  { o: [1.625, 0.82, 0.22], x: [0.345, 0, 0], y: [0, 0, 0.71], mat: MAT.safeInside, flip: true },
  // the clock's shadow plate
];

// Where each element goes. Sizes in metres per CSS pixel.
const SCALE = {
  'st-rules': 1.1 / 320, 'st-desk': 0.6 / 300, 'st-clock': 0.42 / 200, 'st-safe': 0.56 / 300,
  'dial-ring': 0.28 / 220, 'st-safe-inside': 0.5 / 260, 'st-keypad': 0.33 / 220, 'st-note': 0.46 / 240, 'st-door': 0.48 / 240,
};

const anim = { drawer: 0, safe: 0, door: 0, white: 0 };
const sizes = new Map();   // element -> [w, h] in CSS px, read at upload time

function sizeOf(el) {
  let s = sizes.get(el);
  if (!s) { s = [el.offsetWidth || 1, el.offsetHeight || 1]; sizes.set(el, s); }
  return s;
}

// #region placements
function placement(id) {
  const el = els[id], [w, h] = sizeOf(el), k = SCALE[id], W = w * k, Hh = h * k;
  switch (id) {
    case 'st-rules': return { o: [-1.985, 1.95, 0.55], x: [0, 0, -W], y: [0, -Hh, 0] };
    case 'st-clock': return { o: [1.985, 1.96, -0.96], x: [0, 0, W], y: [0, -Hh, 0], round: 1 };
    case 'st-keypad': return { o: [0.72, 1.62, -1.985], x: [W, 0, 0], y: [0, -Hh, 0] };
    case 'st-note': return { o: [-1.42, 1.72, -1.985], x: [W, 0, 0], y: [0, -Hh, 0] };
    case 'st-door': {
      const a = anim.door * 1.75, D = [Math.cos(a), 0, -Math.sin(a)], N = [Math.sin(a), 0, Math.cos(a)];
      const hinge = [DOOR.x0, 0, -1.97];
      return { o: add(add(add(hinge, mul(D, 0.27)), [0, 1.42, 0]), mul(N, 0.03)), x: mul(D, W), y: [0, -Hh, 0] };
    }
    case 'st-safe':
    case 'dial-ring': {
      const a = anim.safe * 1.9, D = [-Math.sin(a), 0, Math.cos(a)], N = [-Math.cos(a), 0, -Math.sin(a)];
      const hinge = add([1.615, 0, 0.2], mul(N, 0.012));
      if (id === 'st-safe') return { o: add(add(hinge, mul(D, 0.095)), [0, 1.11, 0]), x: mul(D, W), y: [0, -Hh, 0] };
      // The brass ring turns with the range input's value.
      const t = -(Number(byId('dial').value) / 60) * Math.PI * 2, ey = [0, -1, 0];
      const ex2 = add(mul(D, Math.cos(t)), mul(ey, Math.sin(t))), ey2 = add(mul(D, -Math.sin(t)), mul(ey, Math.cos(t)));
      const c = add(add(hinge, mul(D, 0.375)), [0, 1.27, 0]);
      return { o: sub(sub(c, mul(ex2, W / 2)), mul(ey2, Hh / 2)), x: mul(ex2, W), y: mul(ey2, Hh), round: 1 };
    }
    case 'st-safe-inside': return { o: [1.955, 1.12 + Hh / 2, 0.325], x: [0, 0, W], y: [0, -Hh, 0] };
    case 'st-desk': {
      // Closed: the summary sits on the drawer front. Open: the drawer slides
      // out and the card stands up in it, leaning back.
      const t = anim.drawer, zf = 1.30 - 0.32 * t, tilt = 0.32, up = [0, Math.cos(tilt), Math.sin(tilt)];
      const closedO = [0.3, 0.62 + Hh / 2, zf - 0.028], closedY = [0, -Hh, 0];
      const openO = add([0.3, 0.712, zf + 0.04], mul(up, Hh)), openY = mul(up, -Hh);
      const e = t * t * (3 - 2 * t);
      return { o: mix3(closedO, openO, e), x: [-W, 0, 0], y: mix3(closedY, openY, e) };
    }
  }
  return null;
}

function dynamicGeometry() {
  const out = [];
  // the drawer box
  const zf = 1.30 - 0.32 * anim.drawer;
  out.push(...box([-0.33, 0.54, zf - 0.02], [0.33, 0.70, zf], MAT.wood, 'b'));
  if (anim.drawer > 0.01) {
    out.push(...box([-0.32, 0.55, zf], [-0.3, 0.665, zf + 0.5], MAT.wood, 'bft'));
    out.push(...box([0.3, 0.55, zf], [0.32, 0.665, zf + 0.5], MAT.wood, 'bft'));
    out.push({ o: [-0.3, 0.56, zf], x: [0.6, 0, 0], y: [0, 0, 0.5], mat: MAT.safeInside });
  }
  // the door leaf, hinged on its left
  const a = anim.door * 1.75, D = [Math.cos(a), 0, -Math.sin(a)];
  out.push({ o: [DOOR.x0, DOOR.y1, -1.97], x: mul(D, 1.0), y: [0, -DOOR.y1, 0], mat: MAT.door });
  // the safe door
  const s = anim.safe * 1.9, Ds = [-Math.sin(s), 0, Math.cos(s)];
  out.push({ o: [1.615, 1.45, 0.2], x: mul(Ds, 0.75), y: [0, -0.65, 0], mat: MAT.metal });
  return out;
}
// #endregion placements

// ---------------- the shader ----------------
// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex; in vec2 vUv; out vec4 outColor;
uniform int uMat; uniform vec3 uO, uX, uY; uniform vec3 uEye, uFwd;
uniform float uTorch, uDoor, uRound, uInk, uFill, uHint, uTime, uWhite, uHole, uFlip;
uniform vec2 uRes;

float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }

float cone(vec3 P) { return uTorch * smoothstep(0.955, 0.985, dot(normalize(P - uEye), uFwd)); }

vec3 lightAt(vec3 P, vec3 N, float uv) {
  vec3 L = vec3(0.56, 1.06, 1.76) - P; float d = length(L); L /= d;
  vec3 c = vec3(1.0, 0.7, 0.4) * max(dot(N, L), 0.0) * 1.5 / (1.0 + d * d * 0.8);
  vec3 L2 = vec3(0.0, 2.45, 0.0) - P; float d2 = length(L2); L2 /= d2;
  c += vec3(0.62, 0.6, 0.56) * max(dot(N, L2), 0.0) * 1.35 / (1.0 + d2 * d2 * 0.25);
  vec3 L3 = vec3(0.0, 1.1, -2.4) - P; float d3 = length(L3); L3 /= d3;
  c += vec3(0.85, 0.93, 1.0) * uDoor * max(dot(N, L3), 0.0) * 3.0 / (1.0 + d3 * d3 * 0.35);
  float edge = min(min(2.0 - abs(P.x), 2.0 - abs(P.z)), min(P.y, 2.6 - P.y));
  c += vec3(0.2, 0.19, 0.18) * (0.45 + 0.55 * smoothstep(0.0, 0.5, edge));
  c += vec3(0.35, 0.1, 0.65) * cone(P) * 0.9 * uv;
  return c;
}

vec3 wood(vec2 q, float tone) {
  float g = fbm(vec2(q.x * 3.0, q.y * 38.0)) * 0.6 + fbm(vec2(q.x * 0.7, q.y * 6.0)) * 0.4;
  vec3 a = vec3(0.24, 0.13, 0.06), b = vec3(0.42, 0.25, 0.12);
  return mix(a, b, g) * tone;
}

void main() {
  vec3 P = uO + vUv.x * uX + vUv.y * uY;
  vec3 N = normalize(cross(uY, uX)) * (uFlip > 0.5 ? -1.0 : 1.0);
  vec2 q = vUv * vec2(length(uX), length(uY));
  vec3 base; float alpha = 1.0; vec3 emit = vec3(0.0);

  if (uMat == 0) {
    if (uRound > 0.5 && length(vUv - 0.5) > 0.5) discard;
    vec4 t = texture(uTex, vUv);
    if (t.a < 0.004) discard;
    vec3 c = t.rgb / t.a;
    if (uInk > 0.5) {
      // UV ink: the ink colour shows only where the torch points.
      float ink = smoothstep(0.2, 0.5, c.g - max(c.r, c.b));
      float k = cone(P);
      c = mix(c, vec3(0.97, 0.96, 0.93), ink * (1.0 - k));
      emit += vec3(0.2, 1.0, 0.35) * ink * k * 0.9;
      c = mix(c, vec3(0.1, 0.9, 0.3), ink * k * 0.6);
    }
    vec3 lit = lightAt(P, N, 0.35) * 0.75 + vec3(uFill);
    float rim = 1.0 - smoothstep(0.0, 0.06, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
    emit += vec3(1.0, 0.8, 0.45) * uHint * rim * (0.5 + 0.5 * sin(uTime * 3.0));
    vec3 col = c * lit + emit;
    col = mix(col, vec3(1.0), uWhite);
    outColor = vec4(col * t.a, t.a);
    return;
  }

  if (uMat == 1) {
    if (uHole > 0.5 && P.x > -0.5 && P.x < 0.5 && P.y < 2.05) discard;
    float n = fbm(q * 6.0);
    base = vec3(0.56, 0.5, 0.42) * (0.88 + 0.22 * n);
    if (P.y < 0.95) {
      float panel = fract(q.x / 0.55);
      base = vec3(0.13, 0.22, 0.18) * (0.9 + 0.2 * fbm(q * 9.0));
      if (panel < 0.04 || P.y < 0.14 || (P.y > 0.86)) base *= 0.6;
    }
    if (P.y > 0.9 && P.y < 0.98) base = wood(q, 1.1);
    if (P.y < 0.12) base = wood(q, 0.7);
  } else if (uMat == 2) {
    float row = floor(P.z / 0.16), off = hash(vec2(row, 3.0)) * 1.4, along = P.x + off;
    float seg = floor(along / 1.3);
    float tone = 0.75 + 0.5 * hash(vec2(row, seg));
    base = wood(vec2(along, P.z * 0.4), tone);
    float gx = fract(P.z / 0.16), gy = fract(along / 1.3);
    if (gx < 0.03 || gy < 0.006) base *= 0.35;
  } else if (uMat == 3) {
    base = vec3(0.62, 0.6, 0.55) * (0.9 + 0.1 * fbm(q * 4.0));
  } else if (uMat == 4) {
    base = wood(q.x > q.y ? q : q.yx, 1.0);
  } else if (uMat == 5) {
    float e = min(min(q.x, length(uX) - q.x), min(q.y, length(uY) - q.y));
    base = vec3(0.22, 0.27, 0.25) * (0.85 + 0.25 * fbm(vec2(q.x * 2.0, q.y * 80.0)));
    if (e < 0.018) base *= 1.6;
  } else if (uMat == 6) {
    base = vec3(0.07, 0.07, 0.065);
  } else if (uMat == 7) {
    float sky = clamp(P.y / 4.0, 0.0, 1.0);
    vec3 c = mix(vec3(1.0, 0.95, 0.82), vec3(0.62, 0.8, 1.0), sky);
    if (P.y < 0.0) c = vec3(0.55, 0.7, 0.42) * (0.8 + 0.3 * fbm(P.xz * 3.0));
    outColor = vec4(mix(c * (0.08 + 1.6 * uDoor), vec3(1.0), uWhite), 1.0);
    return;
  } else if (uMat == 8) {
    outColor = vec4(mix(vec3(1.0, 0.78, 0.45) * (1.2 + 0.4 * vUv.y), vec3(1.0), uWhite), 1.0);
    return;
  } else if (uMat == 9) {
    vec2 u = vUv;
    base = wood(vec2(q.y, q.x), 0.95);
    // two columns of three raised panels
    vec2 cell = vec2(fract(u.x * 2.0), fract(u.y * 3.0));
    float inPanel = step(0.14, cell.x) * step(cell.x, 0.86) * step(0.1, cell.y) * step(cell.y, 0.9);
    float bevel = step(0.12, cell.x) * step(cell.x, 0.88) * step(0.08, cell.y) * step(cell.y, 0.92) - inPanel;
    base *= mix(1.0, 1.15, inPanel) * mix(1.0, 0.55, bevel);
    float knob = length((u - vec2(0.88, 0.5)) * vec2(1.0, 2.05));
    if (knob < 0.04) base = vec3(0.75, 0.58, 0.22) * (1.3 - knob * 10.0);
  } else if (uMat == 10) {
    vec2 u = vUv;
    float border = step(0.06, u.x) * step(u.x, 0.94) * step(0.07, u.y) * step(u.y, 0.93);
    float pattern = 0.5 + 0.5 * sin(u.x * 60.0) * sin(u.y * 40.0);
    base = mix(vec3(0.32, 0.08, 0.06), vec3(0.45, 0.2, 0.08), pattern * border) * (0.85 + 0.3 * fbm(q * 30.0));
    if (border < 0.5) base = vec3(0.12, 0.14, 0.22);
  }

  vec3 col = base * lightAt(P, N, 1.0) + emit;
  float dist = length(P - uEye);
  col *= 1.0 / (1.0 + dist * dist * 0.012);
  vec2 sc = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(sc, sc) * 0.55;
  col = col / (1.0 + col * 0.12);
  col = mix(col, vec3(1.0), uWhite);
  outColor = vec4(col, alpha);
}`;
// #endregion shader

// ---------------- camera ----------------
const STATIONS = {
  rules: { ids: ['st-rules'], normal: [1, 0, 0], minW: 1.2 },
  desk: { ids: ['st-desk'], normal: norm([0, 0.55, -1]), minW: 0.75 },
  clock: { ids: ['st-clock'], normal: [-1, 0, 0], minW: 0.55 },
  safe: { ids: ['st-safe', 'dial-ring'], openIds: ['st-safe-inside'], normal: [-1, 0, 0], minW: 0.7 },
  keypad: { ids: ['st-keypad'], normal: [0, 0, 1], minW: 0.4 },
  note: { ids: ['st-note'], normal: [0, 0, 1], minW: 0.55 },
  door: { ids: ['st-door'], normal: [0, 0, 1], minW: 0.75 },
};
const EYE = [0, 1.42, 0.1];
const cam = {
  yaw: 0, pitch: -0.2, near: null,
  eye: [...EYE], look: add(EYE, [0, -0.2, -1]),
  goalEye: [...EYE], goalLook: add(EYE, [0, -0.2, -1]),
  vp: new Float32Array(16), fwd: [0, 0, -1], vfov: 1.15, aspect: 1, cw: 1, ch: 1,
};

function lookDir(yaw, pitch) { return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]; }

function corners(p) { return [p.o, add(p.o, p.x), add(add(p.o, p.x), p.y), add(p.o, p.y)]; }

// A camera position that fills most of the canvas with the station.
function frame(name) {
  const st = STATIONS[name];
  const ids = name === 'safe' && 'safeOpen' in form.dataset ? st.openIds : st.ids;
  const pts = ids.flatMap((id) => corners(placement(id)));
  const c = mul(pts.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / pts.length);
  const fwd = mul(st.normal, -1), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
  let w = 0, h = 0;
  for (const p of pts) { const d = sub(p, c); w = Math.max(w, Math.abs(dot(d, right)) * 2); h = Math.max(h, Math.abs(dot(d, up)) * 2); }
  w = Math.max(w, st.minW ?? 0);
  const vf = cam.vfov * 0.8, hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
  const d = Math.max((w / 2) / Math.tan(hf / 2), (h / 2) / Math.tan(vf / 2)) * 1.08 + 0.05;
  let eye = add(c, mul(st.normal, d));
  eye = [Math.max(-1.85, Math.min(1.85, eye[0])), Math.max(0.4, Math.min(2.4, eye[1])), Math.max(-1.85, Math.min(1.85, eye[2]))];
  return { eye, look: c };
}

// #region near-gate
function setNear(name) {
  cam.near = name;
  for (const el of wrappers) {
    // Controls take presses only in the object the camera stands at. Changing an
    // attribute also clears Chromium's remembered hit-test answer.
    el.toggleAttribute('data-near', el.dataset.station === name);
  }
  if (name) {
    const f = frame(name);
    cam.goalEye = f.eye; cam.goalLook = f.look;
  } else {
    cam.goalEye = [...EYE];
    cam.goalLook = add(EYE, lookDir(cam.yaw, cam.pitch));
  }
  wake();
}

export function go(name) {
  if (name && !STATIONS[name]) return;
  if (!name && cam.near) {
    // Step back facing what you were looking at.
    const d = sub(cam.look, EYE);
    cam.yaw = Math.atan2(d[0], -d[2]);
    cam.pitch = Math.max(-0.95, Math.min(0.7, Math.atan2(d[1], Math.hypot(d[0], d[2]))));
  }
  setNear(name);
}
// #endregion near-gate

// ---------------- GL stage ----------------
let gl = null, glStage = null, running = false, raf = 0, last = 0, visible = true, ready = new Set();
let hitUnit = 1, plain = false, dirty = true;
// Objects you can walk up to pulse for a few seconds after the page opens, then the loop rests.
const hintUntil = performance.now() + 8000;
const lastGeo = new Map();
const OFFSTAGE = new DOMMatrix().translate(-100000, -100000);

// #region paint-upload
function upload(el) {
  try {
    const t = glStage.upload(el);
    if (!t) return;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    sizes.set(el, [el.offsetWidth || 1, el.offsetHeight || 1]);
    ready.add(el);
  } catch (err) {
    if (/paint record/i.test(err?.message ?? '')) canvas.requestPaint?.();
    else throw err;
  }
}

function onPaint(e) {
  if (!glStage || glStage.lost || plain) return;
  const changed = e.changedElements?.length ? e.changedElements : wrappers;
  for (const el of changed) if (wrappers.includes(el)) upload(el);
  // A station that changed size (the drawer opening) moves the camera's goal.
  if (cam.near) { const f = frame(cam.near); cam.goalEye = f.eye; cam.goalLook = f.look; }
  dirty = true;
  wake();
}
// #endregion paint-upload

// #region hit-geometry
// The element's own pixels to canvas CSS pixels, through the camera. The browser
// uses this matrix for hit testing, so a tap on the picture reaches the control.
function hitMatrix(el, p) {
  const [w, h] = sizeOf(el);
  const n = norm(cross(p.y, p.x));
  const elemToWorld = new Float32Array([
    p.x[0] / w, p.x[1] / w, p.x[2] / w, 0,
    p.y[0] / h, p.y[1] / h, p.y[2] / h, 0,
    n[0], n[1], n[2], 0,
    p.o[0], p.o[1], p.o[2], 1,
  ]);
  const clip = mat4Mul(cam.vp, elemToWorld);
  for (const [ex, ey] of [[0, 0], [w, 0], [w, h], [0, h]]) {
    if (clip[3] * ex + clip[7] * ey + clip[15] <= 0.02) return null;   // behind the camera
  }
  const ndcToCss = new Float32Array([cam.cw / 2, 0, 0, 0, 0, -cam.ch / 2, 0, 0, 0, 0, 1, 0, cam.cw / 2, cam.ch / 2, 0, 1]);
  const raw = mat4Mul(ndcToCss, clip);
  const wc = raw[3] * w * 0.5 + raw[7] * h * 0.5 + raw[15];
  for (let i = 0; i < 16; i++) raw[i] /= wc;
  return new DOMMatrix(Array.from(raw));
}

function syncGeometry(id, p) {
  if (!('updateElementGeometry' in canvas)) return;
  const el = els[id];
  const m = hitMatrix(el, p);
  const target = m ? new DOMMatrix().scale(hitUnit, hitUnit, 1).multiply(m) : OFFSTAGE;
  const vals = target.toFloat32Array(), prev = lastGeo.get(el);
  if (prev && vals.every((v, i) => Math.abs(v - prev[i]) < 1e-3)) return;
  lastGeo.set(el, vals);
  canvas.updateElementGeometry(el, { canvasTransform: target });
  el.dataset.hitTick = el.dataset.hitTick === '1' ? '0' : '1';
}
// #endregion hit-geometry

function step(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
  last = now;
  let moving = false;
  const ease = (cur, goal, rate) => {
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * rate);
    const next = cur + (goal - cur) * k;
    if (Math.abs(goal - next) > 1e-4) moving = true; else return goal;
    return next;
  };
  anim.drawer = ease(anim.drawer, byId('drawer').open ? 1 : 0, 6);
  anim.safe = ease(anim.safe, 'safeOpen' in form.dataset ? 1 : 0, 2.2);
  anim.door = ease(anim.door, 'escaped' in form.dataset ? 1 : 0, 1.4);
  anim.white = ease(anim.white, 'escaped' in form.dataset && anim.door > 0.85 ? 0.82 : 0, 0.9);
  if (cam.near) { const f = frame(cam.near); cam.goalEye = f.eye; cam.goalLook = f.look; }
  else cam.goalLook = add(EYE, lookDir(cam.yaw, cam.pitch));
  if ('escaped' in form.dataset && anim.door > 0.6) { cam.goalEye = [0, 1.5, -1.3]; cam.goalLook = [0, 1.3, -4]; }
  for (let i = 0; i < 3; i++) {
    cam.eye[i] = ease(cam.eye[i], cam.goalEye[i], 4.5);
    cam.look[i] = ease(cam.look[i], cam.goalLook[i], 5.5);
  }
  return moving;
}

function render(now) {
  raf = 0;
  if (!glStage || glStage.lost || plain || !ready.has(els['st-rules'])) { running = false; return; }
  const moving = step(now);
  cam.cw = canvas.clientWidth || 1; cam.ch = canvas.clientHeight || 1;
  cam.aspect = cam.cw / cam.ch;
  cam.vfov = cam.aspect < 0.9 ? 1.25 : 1.05;
  const proj = perspective(cam.vfov, cam.aspect, 0.03, 30);
  const view = lookAt(cam.eye, cam.look);
  mat4Mul(proj, view, cam.vp);
  cam.fwd = norm(sub(cam.look, cam.eye));
  hitUnit = geometryUnit(canvas, els['st-rules'], sizeOf(els['st-rules'])[0]);

  if (!glStage.begin([0.03, 0.025, 0.02, 1])) { running = false; return; }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.BLEND);
  const u = glStage.uniform;
  gl.uniform3fv(u('uEye'), cam.eye);
  gl.uniform3fv(u('uFwd'), cam.fwd);
  gl.uniform1f(u('uTorch'), byId('torch').checked ? 1 : 0);
  gl.uniform1f(u('uDoor'), anim.door);
  gl.uniform1f(u('uWhite'), anim.white);
  gl.uniform2f(u('uRes'), canvas.width, canvas.height);
  const dummy = els['st-rules'];
  const drawSurface = (s) => {
    glStage.quad(dummy, mat4Mul(cam.vp, quadMatrix(s.o, s.x, s.y)), (g, un) => {
      g.uniform1i(un('uMat'), s.mat);
      g.uniform3fv(un('uO'), s.o); g.uniform3fv(un('uX'), s.x); g.uniform3fv(un('uY'), s.y);
      g.uniform1f(un('uHole'), s.hole ? 1 : 0);
      g.uniform1f(un('uFlip'), s.flip ? 1 : 0);
    });
  };
  for (const s of STATIC) drawSurface(s);
  for (const s of dynamicGeometry()) drawSurface(s);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const pulse = cam.near || now > hintUntil ? 0 : 0.35;
  for (const id of ELEMENT_IDS) {
    const el = els[id];
    const p = placement(id);
    syncGeometry(id, p);
    if (!ready.has(el)) continue;
    const near = cam.near === el.dataset.station;
    glStage.quad(el, mat4Mul(cam.vp, quadMatrix(p.o, p.x, p.y)), (g, un) => {
      g.uniform1i(un('uMat'), 0);
      g.uniform3fv(un('uO'), p.o); g.uniform3fv(un('uX'), p.x); g.uniform3fv(un('uY'), p.y);
      g.uniform1f(un('uFlip'), 0);
      g.uniform1f(un('uRound'), p.round ? 1 : 0);
      g.uniform1f(un('uInk'), id === 'st-safe-inside' ? 1 : 0);
      g.uniform1f(un('uFill'), near ? 0.55 : 0.32);
      g.uniform1f(un('uHint'), id === 'dial-ring' || id === 'st-safe-inside' || id === 'st-clock' ? 0 : pulse);
    });
  }
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  const hinting = !cam.near && now < hintUntil;
  dirty = false;
  if (moving || hinting) wake();
  else running = false;
}

function wake() {
  if (raf || plain || !visible || !glStage) return;
  running = true;
  raf = requestAnimationFrame(render);
}

// ---------------- input ----------------
let drag = null, swallowClick = false;
canvas.addEventListener('pointerdown', (e) => {
  swallowClick = false;   // a touch drag doesn't end in a click, so this press is a new one
  if (plain) return;
  const control = e.target.closest?.('input, button, summary, sign-note, label');
  if (control && e.target.closest('[data-near]')) return;   // a control in reach takes the press
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, turned: false };
});
// The canvas has touch-action: none, so a drag in any direction looks round
// the room: sideways turns, up and down tilts. The page scrolls from outside the room.
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.turned && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) {
    drag.turned = true;
    canvas.classList.add('turning');
    if (cam.near) go(null);
    drag.yaw = cam.yaw; drag.pitch = cam.pitch; drag.x = e.clientX; drag.y = e.clientY;
  }
  if (drag.turned) {
    cam.yaw = drag.yaw - (e.clientX - drag.x) * 0.006;
    cam.pitch = Math.max(-0.95, Math.min(0.7, drag.pitch + (e.clientY - drag.y) * 0.005));
    setNear(null);
  }
});
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  // A drag ends in a click on whatever is under the finger; that click is not a tap.
  if (drag.turned) { swallowClick = true; setTimeout(() => (swallowClick = false), 400); }
  drag = null;
  canvas.classList.remove('turning');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('click', (e) => {
  if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); return; }
  if (plain) return;
  const wrapper = e.target.closest?.('[data-station]');
  if (e.target === canvas) { if (cam.near) go(null); return; }
  // A tap from across the room lands on the wrapper, because the controls in it
  // have pointer-events: none, and walks up to the object. A click that a screen
  // reader or the keyboard sends to the control itself goes through.
  if (wrapper && e.target === wrapper && !wrapper.hasAttribute('data-near')) {
    e.preventDefault();
    go(wrapper.dataset.station);
  }
}, true);

// Focus moves the camera, so Tab and a screen reader's focus walk the room too.
form.addEventListener('focusin', (e) => {
  const st = e.target.closest?.('[data-station]')?.dataset.station;
  if (st && st !== cam.near && !plain) go(st);
});

byId('turn-left').addEventListener('click', () => { go(null); cam.yaw -= Math.PI / 2; setNear(null); });
byId('turn-right').addEventListener('click', () => { go(null); cam.yaw += Math.PI / 2; setNear(null); });
byId('step-back').addEventListener('click', () => go(null));

// ---------------- the puzzle ----------------
let sayTimer = 0, warnedAt = -1e9;
const say = (text) => {
  msg.textContent = text; statusEl.textContent = text;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { msg.textContent = ''; }, 6000);
};
const game = wirePuzzle(form, {
  // #region focus-invalid
  // The browser's own focus on an invalid control scrolled the page to the
  // control's box, which in the room is wherever the camera last put it. The
  // room cancels that, says the message in the status line, walks the camera
  // there and focuses the control without scrolling.
  cancelInvalid: true,
  onInvalid(control, message) {
    warnedAt = performance.now();
    say(message);
    const st = control.closest('[data-station]')?.dataset.station;
    if (st && !plain) go(st);
    // After the event: the drawer that holds the torch has just been opened.
    setTimeout(() => control.focus({ preventScroll: !plain }));
  },
  // #endregion focus-invalid
  onChange(what) {
    const lines = {
      drawer: 'The drawer slides open.',
      torch: 'You pick up the UV torch. It lights a small purple circle wherever you look.',
      safe: 'Something clicks in the safe and the door swings open.',
      code: 'The keypad light turns green.',
      reset: 'The room is back as it was.',
    };
    // The validation message the door gave wins over the drawer it opened.
    if (lines[what] && performance.now() - warnedAt > 1500) say(lines[what]);
    wake();
  },
  onEscape(ms) {
    const s = Math.round(ms / 1000);
    say(`You got out in ${Math.floor(s / 60)} min ${s % 60} s.`);
    go('door');
    wake();
  },
});
byId('dial').addEventListener('input', () => wake());
byId('restart').addEventListener('click', () => { form.reset(); go(null); cam.yaw = 0; cam.pitch = -0.2; setNear(null); });
setInterval(() => {
  if (!game.started) { clockEl.textContent = '0:00'; return; }
  if (game.escaped) return;
  const s = Math.floor((performance.now() - game.started) / 1000);
  clockEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 1000);

// ---------------- plain view ----------------
let plainHost = null;
function setPlain(on, why = '') {
  plain = on;
  plainBtn.setAttribute('aria-pressed', String(on));
  plainBtn.textContent = on ? '3D room' : 'Plain form';
  stage.classList.toggle('plain', on);
  if (on) {
    plainHost ??= Object.assign(document.createElement('div'), { className: 'plain-room' });
    stage.insertBefore(plainHost, msg);
    for (const el of wrappers) {
      el.setAttribute('data-near', '');
      if (plainHost.moveBefore) plainHost.moveBefore(el, null); else plainHost.append(el);
    }
    if (why) say(why);
  } else {
    for (const el of wrappers) {
      if (canvas.moveBefore) canvas.moveBefore(el, null); else canvas.append(el);
      lastGeo.delete(el);
    }
    plainHost?.remove();
    setNear(cam.near);
    canvas.requestPaint?.();
  }
}
plainBtn.addEventListener('click', () => {
  if (!glStage && plain) return;
  setPlain(!plain);
});

// ---------------- start ----------------
function start() {
  if (!supported) {
    setPlain(true, 'This browser has no WebGL 2 HTML-in-canvas (texElementSubImage2D), so the room is shown as a plain form.');
    return;
  }
  try {
    glStage = new ElementGL(canvas, {
      fragment: FRAGMENT,
      onLost: () => say('The graphics context was lost. The form still works: press "Plain form" to see it.'),
      onRestored: () => { ready.clear(); canvas.requestPaint?.(); },
    });
    gl = glStage.gl;
  } catch (err) {
    setPlain(true, `WebGL 2 failed to start (${err.message}), so the room is shown as a plain form.`);
    return;
  }
  canvas.addEventListener('paint', onPaint);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); }).observe(canvas);
  setNear(null);
  canvas.requestPaint?.();
}
start();

window.__room = {
  go, cam, game, els, placement, hitMatrix: (id) => hitMatrix(els[id], placement(id)),
  get plain() { return plain; }, setPlain, get frames() { return running; },
  /** Canvas CSS pixel position of a point given in an element's own CSS pixels. */
  project(id, ex, ey) {
    const m = hitMatrix(els[id], placement(id));
    if (!m) return null;
    const p = m.transformPoint(new DOMPoint(ex, ey, 0, 1));
    return { x: p.x / p.w, y: p.y / p.w };
  },
};

runTests(document.getElementById('tests'), roomChecks());
