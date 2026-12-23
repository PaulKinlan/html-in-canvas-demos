// world.js: draws the level. One WebGL 2 context, made by ElementGL, holds the stone rooms (a mesh with
// its own small program) and every live element (ElementGL's textured quads, uploaded with
// texElementSubImage2D()). The same matrices that draw an element are handed to updateElementGeometry(),
// so a press lands on the sign, note or form where you see it on the wall.
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit, program } from '/lib/surface.js';
export { supported };

// #region sizes
export const SPACING = 10;   // metres between room centres
export const R = 3;          // half the width of a room
export const H = 3.4;        // room height
export const DW = 1.6;       // doorway width
export const DH = 2.4;       // doorway height
export const EYE = 1.6;      // eye height
const MAX_SCALE = 0.0068;    // metres per CSS pixel at most, so a short note is not drawn huge
// #endregion sizes

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const OFFSTAGE = new DOMMatrix().translate(-100000, -100000);

// ------------------------------------------------------------------ small vector and matrix helpers
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Column-major 4x4 multiply, out = a * b. */
export function mat4mul(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}

// #region camera
/** The camera's view-projection matrix. yaw 0 looks north (towards -z). */
export function viewProj(cam, aspect) {
  const { eye, yaw, pitch, fov } = cam;
  const cp = Math.cos(pitch);
  const f = [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  const r = [Math.cos(yaw), 0, Math.sin(yaw)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
  const n = 0.05, far = 80, t = 1 / Math.tan(fov / 2);
  // In the mirror world everything is drawn flipped left to right, and the hit boxes come from the same matrix.
  const proj = new Float32Array([(cam.flip ? -t : t) / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + n) / (n - far), -1, 0, 0, (2 * far * n) / (n - far), 0]);
  return mat4mul(proj, view);
}
/** The ray through a point on the canvas, given as -1..1 across and up. Returns { o, d }. */
export function ray(cam, aspect, nx, ny) {
  const { eye, yaw, pitch, fov } = cam;
  const cp = Math.cos(pitch), t = Math.tan(fov / 2);
  const f = [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  const r = [Math.cos(yaw), 0, Math.sin(yaw)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const x = (cam.flip ? -nx : nx) * t * aspect, y = ny * t;
  const d = [f[0] + r[0] * x + u[0] * y, f[1] + r[1] * x + u[1] * y, f[2] + r[2] * x + u[2] * y];
  const len = Math.hypot(...d);
  return { o: eye, d: d.map((v) => v / len) };
}

/** Which doorway of a room a ray goes through first, or null. A doorway is the opening in a wall. */
export function doorwayHit(room, { o, d }) {
  const c = [room.cell[0] * SPACING, room.cell[1] * SPACING];
  let best = null, bestT = Infinity;
  for (const door of room.doors) {
    const [ox, oz] = DIRS[door.wall];
    // The wall plane: points whose distance from the room's middle along (ox, oz) is R.
    const denom = d[0] * ox + d[2] * oz;
    if (denom <= 1e-4) continue;
    const t = (R - ((o[0] - c[0]) * ox + (o[2] - c[1]) * oz)) / denom;
    if (t <= 0 || t >= bestT) continue;
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const s = (p[0] - c[0]) * -oz + (p[2] - c[1]) * ox;
    if (Math.abs(s) <= DW / 2 && p[1] >= 0 && p[1] <= DH) { best = door; bestT = t; }
  }
  return best;
}
// #endregion camera

// #region placement
/** Where a piece hangs: its top-left corner, its width and height vectors and its normal, in metres. */
export function frameOf(room, slot, w, h) {
  const k = Math.min(slot.w / w, slot.h / h, MAX_SCALE);
  const ww = w * k, hh = h * k;
  const [ox, oz] = DIRS[slot.wall];
  const right = [-oz, 0, ox], out = [ox, 0, oz];
  const c = [room.cell[0] * SPACING, 0, room.cell[1] * SPACING];
  const inset = ['sign', 'door', 'plaque', 'picture', 'mirror'].includes(slot.kind) ? 0.075 : 0.035;
  const centre = add(add(c, mul(out, R - inset)), add(mul(right, slot.s), [0, slot.y, 0]));
  const X = mul(right, ww), Y = [0, -hh, 0];
  const O = add(centre, add(mul(X, -0.5), mul(Y, -0.5)));
  return { O, X, Y, N: mul(out, -1), w: ww, h: hh, centre };
}

/** The unit square (0,0)-(1,1), y down, to world space. */
export function unitToWorld(f) {
  return new Float32Array([f.X[0], f.X[1], f.X[2], 0, f.Y[0], f.Y[1], f.Y[2], 0, f.N[0], f.N[1], f.N[2], 0, f.O[0], f.O[1], f.O[2], 1]);
}

/**
 * The matrix updateElementGeometry() wants: element CSS pixels to canvas CSS pixels. It is the draw
 * matrix with the element's size divided out at the start and clip space turned into pixels at the end.
 * Null when the piece is behind you, faces away or is off the screen.
 */
export function hitMatrix(vp, f, elW, elH, cssW, cssH, eye) {
  const toEye = [eye[0] - f.centre[0], eye[1] - f.centre[1], eye[2] - f.centre[2]];
  if (dot(toEye, f.N) <= 0.02) return null;
  const m = mat4mul(vp, unitToWorld(f));
  const corner = (u, v) => { const w = m[3] * u + m[7] * v + m[15]; return [(m[0] * u + m[4] * v + m[12]) / w, (m[1] * u + m[5] * v + m[13]) / w, w]; };
  const p = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
  if (p.some((q) => q[2] <= 0.06)) return null;
  if (p.every((q) => q[0] < -1) || p.every((q) => q[0] > 1) || p.every((q) => q[1] < -1) || p.every((q) => q[1] > 1)) return null;
  const toPx = new Float32Array([cssW / 2, 0, 0, 0, 0, -cssH / 2, 0, 0, 0, 0, 1, 0, cssW / 2, cssH / 2, 0, 1]);
  const size = new Float32Array([1 / elW, 0, 0, 0, 0, 1 / elH, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return new DOMMatrix(Array.from(mat4mul(mat4mul(toPx, m), size)));
}
// #endregion placement

// #region shaders
const LIGHT = `
uniform vec4 uLights[8]; uniform vec3 uEye; uniform float uTime, uFade, uLit; uniform vec2 uRes; uniform int uTheme;
// Whole-number hash: the usual fract() one gives a corner two values on some phones (see findings/aurora-type.md).
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float flick(float i) { return 0.82 + 0.10 * sin(uTime * 11.0 + i * 7.1) + 0.08 * sin(uTime * 23.0 + i * 3.7) * sin(uTime * 3.1 + i); }
// Torchlight: warm, falling off with distance, a little flicker on each torch of its own.
vec3 torches(vec3 p, vec3 n) {
  vec3 sum = vec3(0.045, 0.045, 0.058) + uLit * vec3(0.16, 0.125, 0.075);
  for (int i = 0; i < 8; i++) {
    vec4 L = uLights[i]; if (L.w <= 0.0) continue;
    // w is 1 + the theme of the torch's room: stone torches are orange, carriage lamps warm white, the mirror world cold.
    int th = int(L.w + 0.5) - 1;
    vec3 tint = th == 1 ? vec3(1.0, 0.82, 0.58) : th == 2 ? vec3(0.55, 0.75, 1.0) : vec3(1.0, 0.67, 0.39);
    vec3 d = L.xyz - p; float r2 = dot(d, d);
    sum += tint * (th == 0 ? flick(float(i)) : 0.95) * (0.15 + 0.85 * max(dot(n, d * inversesqrt(r2)), 0.0)) / (1.0 + r2 * 0.36);
  }
  return sum;
}
vec3 finish(vec3 c, vec3 p, float a) {
  float d = length(p - uEye);
  c = mix(vec3(0.006, 0.008, 0.016) * a, c, exp(-d * 0.075));
  c = c / (1.0 + max(c - 0.75, 0.0) * 0.7);
  vec2 q = gl_FragCoord.xy / uRes - 0.5; c *= 1.0 - 0.55 * pow(length(q) * 1.3, 3.0);
  c += (hash(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 160.0 * a;
  return c * (1.0 - uFade);
}`;

const WORLD_VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec2 aUv; in float aMat;
uniform mat4 uViewProj; uniform vec3 uShift;
out vec3 vPos; out vec3 vNor; out vec2 vUv; flat out int vMat;
void main() { vec3 p = aPos + uShift; vPos = p; vNor = aNor; vUv = aUv; vMat = int(aMat + 0.5); gl_Position = uViewProj * vec4(p, 1.0); }`;

const WORLD_FS = `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNor; in vec2 vUv; flat in int vMat; out vec4 outColor;
${LIGHT}
void main() {
  vec3 n = normalize(vNor), c = vec3(0.3); float shine = 0.0, glow = 0.0;
  // The material number carries the room's theme in its upper bits.
  int uTheme = vMat / 16, vMat = vMat % 16;
  if (uTheme == 1 && vMat == 0) {
    // A railway carriage: varnished panels below a dado rail, cream paint above it.
    float panel = fract(vUv.x / 0.9), low = step(vUv.y, 1.0);
    float frame = smoothstep(0.0, 0.04, min(panel, 1.0 - panel) * 0.9) * smoothstep(0.0, 0.04, min(fract(vUv.y), 1.0 - fract(vUv.y)));
    vec3 wood = vec3(0.30, 0.13, 0.06) * (0.75 + 0.3 * noise(vec2(vUv.x * 2.0, vUv.y * 50.0))) * (0.75 + 0.25 * frame);
    vec3 cream = vec3(0.44, 0.40, 0.32) * (0.9 + 0.1 * noise(vUv * 8.0));
    c = mix(cream, wood, low); if (abs(vUv.y - 1.0) < 0.04) c = vec3(0.45, 0.33, 0.12); shine = low * 0.35;
  } else if (uTheme == 1 && vMat == 1) {
    // Patterned carpet.
    vec2 g = fract(vUv * 2.2) - 0.5; float dia = step(abs(g.x) + abs(g.y), 0.32) - step(abs(g.x) + abs(g.y), 0.2);
    c = mix(vec3(0.22, 0.03, 0.04), vec3(0.50, 0.36, 0.10), dia) * (0.8 + 0.3 * noise(vUv * 30.0));
  } else if (uTheme == 1 && vMat == 2) {
    c = vec3(0.36, 0.33, 0.27) * (0.85 + 0.15 * sin(vUv.x * 3.0));
  } else if (uTheme == 2 && vMat == 0) {
    // The mirror world: tall panes of dark glass that catch the light.
    vec2 b = vUv / vec2(0.75, 1.1); vec2 f = fract(b); float edge = min(min(f.x, 1.0 - f.x) * 0.75, min(f.y, 1.0 - f.y) * 1.1);
    c = mix(vec3(0.75, 0.82, 0.9), vec3(0.10, 0.13, 0.18) * (0.8 + 0.4 * hash(floor(b))), smoothstep(0.01, 0.03, edge)); shine = 1.4;
  } else if (uTheme == 2 && vMat == 1) {
    vec2 b = floor(vUv / 0.7); c = mod(b.x + b.y, 2.0) < 1.0 ? vec3(0.62) : vec3(0.04); shine = 1.0;
  } else if (uTheme == 2 && vMat == 2) {
    c = vec3(0.03, 0.04, 0.07) + vec3(0.6, 0.7, 1.0) * step(0.985, hash(floor(vUv * 9.0))) ;
  } else if (vMat == 7) {
    // Gilt picture frames.
    c = vec3(0.55, 0.40, 0.14) * (0.7 + 0.5 * noise(vUv * 30.0)); shine = 1.2;
  } else if (vMat == 8) {
    // Water in the well.
    vec2 q = vUv - 0.5; c = vec3(0.01, 0.03, 0.05) + vec3(0.05, 0.15, 0.2) * (0.5 + 0.5 * sin(length(q) * 60.0 - uTime * 3.0)) * exp(-length(q) * 3.0); shine = 2.0;
  } else if (vMat == 0) {
    // Stone blocks: rows offset by half a block, each block its own shade, mortar sunk between them.
    vec2 b = vUv / vec2(0.62, 0.31); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 id = floor(b), f = fract(b);
    float edge = min(min(f.x, 1.0 - f.x) * 0.62, min(f.y, 1.0 - f.y) * 0.31), mortar = smoothstep(0.012, 0.035, edge);
    float tone = 0.55 + 0.45 * hash(id) , grain = noise(vUv * 14.0) * 0.5 + noise(vUv * 41.0) * 0.25;
    c = mix(vec3(0.10, 0.09, 0.08), vec3(0.42, 0.38, 0.33) * tone * (0.7 + 0.5 * grain), mortar);
    c *= 0.65 + 0.35 * smoothstep(0.0, 0.9, vUv.y + noise(vUv * 3.0) * 0.4);
  } else if (vMat == 1) {
    // Flagstones on the floor, worn smoother in the middle of the room.
    vec2 b = vUv / 0.95; b.x += 0.37 * mod(floor(b.y), 3.0); vec2 id = floor(b), f = fract(b);
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), gap = smoothstep(0.015, 0.05, edge);
    c = mix(vec3(0.05, 0.045, 0.04), vec3(0.30, 0.28, 0.25) * (0.6 + 0.4 * hash(id)) * (0.8 + 0.4 * noise(vUv * 9.0)), gap);
    shine = 0.25 * gap;
  } else if (vMat == 2) {
    // Planks overhead.
    float plank = floor(vUv.x / 0.28); c = vec3(0.16, 0.10, 0.06) * (0.6 + 0.4 * hash(vec2(plank, 2.0))) * (0.8 + 0.3 * noise(vec2(vUv.y * 2.0, vUv.x * 40.0)));
    c *= smoothstep(0.0, 0.02, fract(vUv.x / 0.28) * 0.28);
  } else if (vMat == 3) {
    c = vec3(0.30, 0.17, 0.08) * (0.7 + 0.35 * noise(vec2(vUv.x * 3.0, vUv.y * 60.0)));
  } else if (vMat == 4) {
    c = vec3(0.09, 0.09, 0.10); shine = 0.9;
  } else if (vMat == 5) {
    // A portal: you can't see where it goes, only that it's moving.
    vec2 q = vUv - 0.5; float a = atan(q.y, q.x), r = length(q * vec2(1.0, 0.66));
    float swirl = noise(vec2(a * 3.0 + uTime * 0.8 - r * 9.0, r * 6.0 - uTime));
    glow = 1.0; c = mix(vec3(0.02, 0.05, 0.10), vec3(0.30, 0.55, 0.95), swirl * smoothstep(0.6, 0.0, r)) + vec3(0.6, 0.8, 1.0) * pow(abs(swirl), 6.0);
  } else if (vMat == 9) {
    // The great lamp: dead glass until somebody lights it.
    glow = uLit; c = mix(vec3(0.05, 0.07, 0.09), vec3(2.4, 1.7, 0.8) * flick(3.0), uLit); shine = 1.0;
  } else if (vMat == 6) {
    glow = 1.0; c = uTheme == 1 ? vec3(1.7, 1.45, 1.0) : vec3(1.6, 0.85, 0.30) * flick(vUv.x * 9.0) + vec3(0.6, 0.5, 0.2) * vUv.y;
  }
  vec3 lit = glow > 0.0 ? c : c * torches(vPos, n) * (uTheme == 1 ? 3.0 : 4.2);
  if (shine > 0.0) { vec3 v = normalize(uEye - vPos); for (int i = 0; i < 8; i++) { vec4 L = uLights[i]; if (L.w <= 0.0) continue; vec3 l = normalize(L.xyz - vPos); lit += vec3(1.0, 0.6, 0.3) * shine * L.w * pow(max(dot(reflect(-l, n), v), 0.0), 24.0) / (1.0 + dot(L.xyz - vPos, L.xyz - vPos) * 0.5); } }
  outColor = vec4(finish(lit, vPos, 1.0), 1.0);
}`;

// The live elements, lit by the same torches. ElementGL's vertex shader gives vUv on the element.
const ELEMENT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; in vec2 vUv; out vec4 outColor;
uniform vec3 uO, uX, uY, uN; uniform float uFocus, uGlass, uNear;
${LIGHT}
void main() {
  // A mirror's glass wobbles a little, as old glass does.
  vec2 uv = vUv + uGlass * 0.004 * vec2(sin(vUv.y * 40.0 + uTime * 1.3), sin(vUv.x * 33.0 - uTime));
  vec4 t = texture(uTex, uv);
  if (t.a < 0.02) discard;
  vec3 p = uO + uX * vUv.x + uY * vUv.y;
  // Never darker than this, so the words stay readable in a dim corner.
  vec3 warm = torches(p, uN) * 3.0;
  vec3 light = clamp(mix(vec3(dot(warm, vec3(0.3333))), warm, 0.45), vec3(0.88, 0.83, 0.76), vec3(1.25)) + uFocus * vec3(0.25, 0.22, 0.12);
  // Up close it's in its own colours.
  light = mix(light, vec3(1.0), uNear);
  vec3 col = t.rgb * light;
  // And a slow band of light moves across it.
  col += uGlass * t.a * vec3(0.5, 0.6, 0.7) * 0.35 * smoothstep(0.08, 0.0, abs(fract(vUv.x * 0.7 + vUv.y * 0.4 - uTime * 0.07) - 0.5));
  outColor = vec4(finish(col, p, t.a), t.a);
}`;
// #endregion shaders

// #region props
/** Things that stand in a room, named by classes on its section: prop-table, prop-well, prop-coffins, prop-lantern. */
function props(room, c, box, quad) {
  // Local x is across the room and z is towards the back wall, the way you face when you come in.
  const [fx, fz] = DIRS[room.entry], rx = -fz, rz = fx;
  const at = (x, y, z) => [c[0] + rx * x + fx * z, y, c[2] + rz * x + fz * z];
  const v = (x, y, z) => [rx * x + fx * z, y, rz * x + fz * z];
  for (const prop of room.props ?? []) {
    if (prop === 'table') {
      // A long oak table and a bench down the right-hand side of the room, out of the way of the back wall.
      box(at(1.75, 0.74, 0.4), v(0.36, 0, 0), [0, 0.035, 0], v(0, 0, 1.1), 3);
      for (const [x, z] of [[1.45, -0.6], [2.05, -0.6], [1.45, 1.4], [2.05, 1.4]]) box(at(x, 0.36, z), v(0.04, 0, 0), [0, 0.36, 0], v(0, 0, 0.04), 3);
      box(at(1.1, 0.44, 0.4), v(0.11, 0, 0), [0, 0.03, 0], v(0, 0, 1.0), 3);
      for (const z of [-0.5, 1.3]) box(at(1.1, 0.21, z), v(0.08, 0, 0), [0, 0.21, 0], v(0, 0, 0.035), 3);
    } else if (prop === 'well') {
      // A ring of stones round dark water.
      const z0 = 1.0;
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62; box(at(x, 0.32, z0 + z), v(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09), [0, 0.32, 0], v(-Math.sin(a) * 0.18, 0, Math.cos(a) * 0.18), 0); }
      quad(at(-0.56, 0.45, z0 - 0.56), at(0.56, 0.45, z0 - 0.56), at(0.56, 0.45, z0 + 0.56), at(-0.56, 0.45, z0 + 0.56), [0, 1, 0], 8, [0, 0], [1, 0], [1, 1], [0, 1]);
    } else if (prop === 'coffins') {
      for (const x of [-1.1, 0, 1.1]) box(at(x, 0.24, 1.1), v(0.28, 0, 0), [0, 0.24, 0], v(0, 0, 0.75), 0);
      // One lid has been pushed aside.
      box(at(0.2, 0.51, 1.0), v(0.3, 0, 0.04), [0, 0.03, 0], v(-0.1, 0, 0.75), 0);
    } else if (prop === 'lantern') {
      // The lamp on its pillar, to the left so that it doesn't stand in front of the back wall.
      const x = -1.15, z = 1.3;
      box(at(x, 0.4, z), v(0.24, 0, 0), [0, 0.4, 0], v(0, 0, 0.24), 0);
      box(at(x, 1.12, z), v(0.17, 0, 0), [0, 0.3, 0], v(0, 0, 0.17), 9);
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(at(x + px * 0.2, 1.12, z + pz * 0.2), v(0.02, 0, 0), [0, 0.32, 0], v(0, 0, 0.02), 7);
      for (const y of [0.82, 1.46]) box(at(x, y, z), v(0.25, 0, 0), [0, 0.035, 0], v(0, 0, 0.25), 7);
    }
  }
}
// #endregion props

// #region mesh
/** Build the stone: floors, walls with their doorways cut out, corridors, door frames, torches, portals and bars. */
export const THEMES = { stone: 0, carriage: 1, mirror: 2 };
function buildMesh(level, parts, sizes) {
  const v = [];
  const bars = [];
  // Each vertex's material number has the room's theme added as a multiple of 16.
  let base = 0;
  const quad = (a, b, c, d, n, mat, ua, ub, uc, ud) => {
    for (const [p, uv] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], mat + base);
  };
  /** A box from its centre and half-extents along three axes. */
  const box = (c, ax, ay, az, mat) => {
    const faces = [[ax, ay, az], [mul(ax, -1), ay, mul(az, -1)], [az, ay, mul(ax, -1)], [mul(az, -1), ay, ax], [ax, mul(az, -1), ay], [ax, az, mul(ay, -1)]];
    for (const [u, w, n] of faces) {
      const o = add(c, n), len = Math.hypot(...n) || 1, nn = mul(n, 1 / len);
      const lu = Math.hypot(...u) * 2, lw = Math.hypot(...w) * 2;
      quad(add(o, add(mul(u, -1), mul(w, -1))), add(o, add(u, mul(w, -1))), add(o, add(u, w)), add(o, add(mul(u, -1), w)), nn, mat, [0, 0], [lu, 0], [lu, lw], [0, lw]);
    }
  };
  const corridors = new Set();
  const torches = [];
  for (const room of level.rooms) {
    const c = [room.cell[0] * SPACING, 0, room.cell[1] * SPACING];
    const at = (x, y, z) => [c[0] + x, y, c[2] + z];
    base = 16 * (THEMES[room.theme] ?? 0);
    props(room, c, box, quad);
    quad(at(-R, 0, -R), at(R, 0, -R), at(R, 0, R), at(-R, 0, R), [0, 1, 0], 1, [c[0] - R, c[2] - R], [c[0] + R, c[2] - R], [c[0] + R, c[2] + R], [c[0] - R, c[2] + R]);
    quad(at(-R, H, R), at(R, H, R), at(R, H, -R), at(-R, H, -R), [0, -1, 0], 2, [0, 0], [2 * R, 0], [2 * R, 2 * R], [0, 2 * R]);
    for (let wall = 0; wall < 4; wall++) {
      const [ox, oz] = DIRS[wall], out = [ox, 0, oz], right = [-oz, 0, ox], n = [-ox, 0, -oz];
      const p = (s, y) => add(add(c, mul(out, R)), add(mul(right, s), [0, y, 0]));
      const seg = (s0, s1, y0, y1) => quad(p(s0, y0), p(s1, y0), p(s1, y1), p(s0, y1), n, 0, [s0 + 7 * wall, y0], [s1 + 7 * wall, y0], [s1 + 7 * wall, y1], [s0 + 7 * wall, y1]);
      const door = room.doors.find((d) => d.wall === wall);
      if (!door) { seg(-R, R, 0, H); continue; }
      const a = -DW / 2, b = DW / 2;
      seg(-R, a, 0, H); seg(b, R, 0, H); seg(a, b, DH, H);
      // Door frame: two posts and a lintel, in oak.
      const inward = mul(n, 0.06);
      box(add(p(a - 0.07, DH / 2), inward), mul(right, 0.07), [0, DH / 2 + 0.07, 0], mul(n, 0.08), 3);
      box(add(p(b + 0.07, DH / 2), inward), mul(right, 0.07), [0, DH / 2 + 0.07, 0], mul(n, 0.08), 3);
      box(add(p(0, DH + 0.07), inward), mul(right, b + 0.14), [0, 0.07, 0], mul(n, 0.08), 3);
      if (door.portal) {
        quad(p(a, 0), p(b, 0), p(b, DH), p(a, DH), n, 5, [0, 1], [1, 1], [1, 0], [0, 0]);
        // Close the hole behind the portal.
        quad(add(p(a, 0), mul(out, 0.3)), add(p(b, 0), mul(out, 0.3)), add(p(b, DH), mul(out, 0.3)), add(p(a, DH), mul(out, 0.3)), n, 0, [0, 0], [DW, 0], [DW, DH], [0, DH]);
      } else {
        const key = [room.i, door.to.i].sort().join('-');
        if (!corridors.has(key)) {
          corridors.add(key);
          const q = (along, s, y) => add(add(c, mul(out, along)), add(mul(right, s), [0, y, 0]));
          const L0 = R, L1 = SPACING - R;
          quad(q(L0, a, 0), q(L0, b, 0), q(L1, b, 0), q(L1, a, 0), [0, 1, 0], 1, [0, 0], [DW, 0], [DW, L1 - L0], [0, L1 - L0]);
          quad(q(L1, a, DH), q(L1, b, DH), q(L0, b, DH), q(L0, a, DH), [0, -1, 0], 2, [0, 0], [DW, 0], [DW, L1 - L0], [0, L1 - L0]);
          quad(q(L0, a, 0), q(L1, a, 0), q(L1, a, DH), q(L0, a, DH), right, 0, [L0, 0], [L1, 0], [L1, DH], [L0, DH]);
          quad(q(L1, b, 0), q(L0, b, 0), q(L0, b, DH), q(L1, b, DH), mul(right, -1), 0, [L1, 0], [L0, 0], [L0, DH], [L1, DH]);
        }
        if (door.kind === 'form') {
          const form = door;
          // Iron bars across the doorway, drawn on their own so they can be lifted when the form is sent.
          const start = v.length / 9;
          for (let s = a + 0.1; s < b; s += 0.2) box(p(s, DH / 2), mul(right, 0.025), [0, DH / 2, 0], mul(n, 0.025), 4);
          for (const y of [0.5, 1.6]) box(p(0, y), mul(right, DW / 2), [0, 0.035, 0], mul(n, 0.035), 4);
          bars.push({ door: form, start, count: v.length / 9 - start });
        }
      }
    }
    // Eight torches, one near each end of every wall, so two are always in sight.
    for (const [wall, s] of [[0, -2.72], [0, 2.72], [1, -2.72], [1, 2.72], [2, -2.72], [2, 2.72], [3, -2.72], [3, 2.72]]) {
      const [ox, oz] = DIRS[wall], out = [ox, 0, oz], right = [-oz, 0, ox], n = [-ox, 0, -oz];
      const base = add(add(c, mul(out, R)), add(mul(right, s), [0, 2.0, 0]));
      box(add(base, mul(n, 0.09)), mul(right, 0.025), [0, 0.13, 0], mul(n, 0.09), 3);
      const flame = add(base, add(mul(n, 0.17), [0, 0.2, 0]));
      box(flame, mul(right, 0.05), [0, 0.08, 0], mul(n, 0.05), 6);
      torches.push({ room, pos: add(flame, mul(n, 0.25)), theme: THEMES[room.theme] ?? 0 });
    }
  }
  // A dark oak board behind each sign, door label and plaque, and a gilt frame round pictures and mirrors.
  for (const { el, room, slot } of parts) {
    const s = sizes.get(el); if (!s) continue;
    const f = frameOf(room, slot, s.w, s.h);
    base = 16 * (THEMES[room.theme] ?? 0);
    if (slot.kind === 'picture' || slot.kind === 'mirror') {
      const m = slot.kind === 'mirror' ? 0.12 : 0.07;
      box(add(f.centre, mul(f.N, -0.04)), mul(f.X, 0.5 + m / f.w), [0, f.h / 2 + m, 0], mul(f.N, 0.025), 7);
      continue;
    }
    if (!['sign', 'door', 'plaque'].includes(slot.kind)) continue;
    const back = add(f.centre, mul(f.N, -0.03));
    box(back, mul(f.X, 0.5 + 0.06 / f.w), [0, f.h / 2 + 0.06, 0], mul(f.N, 0.025), 3);
  }
  return { data: new Float32Array(v), bars, torches };
}
// #endregion mesh

// #region world
export class World {
  constructor(canvas, { onLost, onRestored } = {}) {
    this.canvas = canvas;
    this.stage = new ElementGL(canvas, {
      fragment: ELEMENT_FS,
      onLost: () => { this.vao = null; this.prog = null; onLost?.(); },
      onRestored: () => { this.#gpu(); if (this.mesh) this.#upload(); onRestored?.(); },
    });
    this.gl = this.stage.gl;
    this.mesh = null;
    this.frames = new Map();
    this.placed = new Map();
    this.#gpu();
  }

  #gpu() {
    const gl = this.gl;
    this.prog = program(gl, WORLD_VS, WORLD_FS);
    this.at = (name) => gl.getUniformLocation(this.prog, name);
    this.u = Object.fromEntries(['uViewProj', 'uShift', 'uLights', 'uEye', 'uTime', 'uFade', 'uRes', 'uTheme', 'uLit'].map((n) => [n, this.at(n)]));
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const stride = 9 * 4;
    for (const [name, size, off] of [['aPos', 3, 0], ['aNor', 3, 3], ['aUv', 2, 6], ['aMat', 1, 8]]) {
      const loc = gl.getAttribLocation(this.prog, name);
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off * 4);
    }
    gl.bindVertexArray(null);
  }

  #upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.mesh.data, gl.STATIC_DRAW);
  }

  /** Build the stone for a level, once its pieces are in the canvas and laid out. */
  build(level, parts) {
    this.level = level;
    this.parts = parts;
    const sizes = new Map(parts.map(({ el }) => [el, { w: el.offsetWidth, h: el.offsetHeight }]));
    this.sizes = sizes;
    this.frames = new Map(parts.map((p) => { const s = sizes.get(p.el); return [p.el, frameOf(p.room, p.slot, s.w || 1, s.h || 1)]; }));
    this.mesh = buildMesh(level, parts, sizes);
    if (!this.stage.lost) this.#upload();
    this.placed = new Map();
  }

  /** Copy an element's picture to its texture. Only inside the canvas's paint event. */
  upload(el) { return this.stage.upload(el); }

  /** The eight torches nearest to the eye, as vec4s (position, strength). */
  #lights(eye) {
    const near = [...this.mesh.torches].sort((a, b) => dist2(a.pos, eye) - dist2(b.pos, eye)).slice(0, 8);
    const out = new Float32Array(32);
    near.forEach((t, i) => out.set([...t.pos, 1 + t.theme], i * 4));
    return out;
  }

  // #region draw
  render(cam, time, { fade = 0, lifts = new Map(), focus = null, lit = 0, look = null, near = 0 } = {}) {
    const gl = this.gl, stage = this.stage;
    if (!this.mesh || stage.lost || !this.prog) return false;
    if (!stage.begin([0.006, 0.008, 0.016, 1])) return false;
    // ElementGL has just put its own program and quad in use. Remember them to go back to after the stone.
    const elementProgram = gl.getParameter(gl.CURRENT_PROGRAM), elementVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const cw = this.canvas.clientWidth || 1, ch = this.canvas.clientHeight || 1;
    const vp = viewProj(cam, cw / ch);
    const lights = this.#lights(cam.eye);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    const u = this.u;
    gl.uniformMatrix4fv(u.uViewProj, false, vp);
    gl.uniform4fv(u.uLights, lights);
    gl.uniform3fv(u.uEye, cam.eye);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uFade, fade);
    gl.uniform1f(u.uLit, lit);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform3f(u.uShift, 0, 0, 0);
    // Everything but the bars in one call, then each set of bars at its own height.
    let from = 0;
    const edges = [...this.mesh.bars].sort((a, b) => a.start - b.start);
    for (const b of edges) { if (b.start > from) gl.drawArrays(gl.TRIANGLES, from, b.start - from); from = b.start + b.count; }
    const total = this.mesh.data.length / 9;
    if (total > from) gl.drawArrays(gl.TRIANGLES, from, total - from);
    for (const b of edges) {
      const lift = lifts.get(b.door) ?? 0;
      if (lift >= 1) continue;
      gl.uniform3f(u.uShift, 0, lift * (DH - 0.05), 0);
      gl.drawArrays(gl.TRIANGLES, b.start, b.count);
    }
    gl.useProgram(elementProgram);
    gl.bindVertexArray(elementVao);
    for (const { el, slot: { kind } } of this.parts) {
      if (!stage.has(el)) continue;
      const f = this.frames.get(el);
      // Pieces in rooms far away are not drawn.
      if (dist2(f.centre, cam.eye) > 260) continue;
      stage.quad(el, mat4mul(vp, unitToWorld(f)), (g, at) => {
        g.uniform3fv(at('uO'), f.O); g.uniform3fv(at('uX'), f.X); g.uniform3fv(at('uY'), f.Y); g.uniform3fv(at('uN'), f.N);
        g.uniform1f(at('uFocus'), el === focus && el !== look ? 1 : 0); g.uniform1f(at('uNear'), el === look ? near : 0); g.uniform1f(at('uLit'), lit);
        g.uniform4fv(at('uLights'), lights); g.uniform3fv(at('uEye'), cam.eye); g.uniform1f(at('uTime'), time);
        g.uniform1f(at('uFade'), fade); g.uniform1f(at('uGlass'), kind === 'mirror' ? 1 : 0); g.uniform2f(at('uRes'), this.canvas.width, this.canvas.height);
      });
    }
    gl.disable(gl.DEPTH_TEST);
    return true;
  }
  // #endregion draw

  // #region close
  /** Where to stand to read a piece: square on to it, just far enough back for all of it to fit. */
  closeTo(el, cam) {
    const f = this.frames.get(el);
    if (!f) return null;
    const aspect = (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1), t = Math.tan(cam.fov / 2);
    const d = Math.max(0.6, 1.07 * Math.max(f.h / 2 / t, f.w / 2 / (t * aspect)));
    return add(f.centre, mul(f.N, d));
  }
  // #endregion close

  // #region hit
  /**
   * Put each piece's hit box where it is drawn. Pieces in other rooms, behind you or edge on are
   * moved far off the canvas. Returns how many hit boxes moved.
   */
  place(cam, room, moving) {
    const canvas = this.canvas, cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1;
    const vp = viewProj(cam, cw / ch);
    let moved = 0;
    for (const { el, room: r } of this.parts) {
      const s = this.sizes.get(el);
      let m = null;
      if (!moving && r === room && s?.w) m = hitMatrix(vp, this.frames.get(el), s.w, s.h, cw, ch, cam.eye);
      let target = OFFSTAGE;
      if (m) { const unit = geometryUnit(canvas, el, s.w); target = new DOMMatrix().scale(unit, unit).multiply(m); }
      const key = target.toFloat32Array();
      const last = this.placed.get(el);
      if (last && key.every((x, i) => Math.abs(x - last[i]) < 1e-4)) continue;
      this.placed.set(el, key);
      canvas.updateElementGeometry(el, { canvasTransform: target });
      moved++;
    }
    return moved;
  }
  // #endregion hit
}
// #endregion world

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
