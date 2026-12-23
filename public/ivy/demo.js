// A vine that grows along the lines of a page. It asks the browser where each line of text is, sends a
// branch along it, and weaves it in front of and behind the letters. When the text changes, so does the way.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wall'), page = $('page'), bloom = $('bloom'), year = $('year');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TRUNK = 21, FLOOR = 40;                        // where the main stem climbs, and how high the ground is, in CSS pixels
const hash = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// #region lines
/** The lines the vine can use: one box for each line of text, from a Range over it, and the slider's track. */
function findLines(root) {
  const from = root.getBoundingClientRect(), k = root.offsetWidth / from.width, lines = [];        // k: a drawn element's boxes come back at the size it was last drawn
  for (const el of root.querySelectorAll('h2, p, .word, input[type=range]')) {
    let boxes = [el.getBoundingClientRect()], size = 0;
    if (el.type !== 'range') { const r = document.createRange(); r.selectNodeContents(el); boxes = [...r.getClientRects()].filter((b) => b.width > 3); size = parseFloat(getComputedStyle(el).fontSize); }
    const mine = [];
    for (const b of boxes) { const mid = ((b.top + b.bottom) / 2 - from.top) * k, left = (b.left - from.left) * k, right = (b.right - from.left) * k, same = mine.find((l) => Math.abs(l.mid - mid) < size * 0.5); if (same) { same.left = Math.min(same.left, left); same.right = Math.max(same.right, right); } else mine.push({ mid, left, right }); }
    for (const l of mine) lines.push({ ...l, size, big: size > 50, base: size ? l.mid + size * 0.345 : l.mid });
  }
  return lines;
}
// #endregion lines

// #region vine
const trunk = { long: 0, leaves: [] };
let branches = [], falling = [], swayed = 1, gust = 0, gustAt = [0, 0], height = 640;
/** After an edit each branch keeps what it has grown and is given its new line to follow. */
function train(H) {
  height = H; const lines = findLines(page);
  lines.forEach((l, i) => { const b = branches[i] ??= { long: 0, leaves: [], base: l.base, seed: i + 1 }; Object.assign(b, { to: l, goal: Math.max(0, l.right - TRUNK + (l.big ? 6 : 2)), gone: false }); });
  for (const b of branches.slice(lines.length)) { b.goal = 0; b.gone = true; }
}
/** Where a branch is, s pixels along it. Round big letters it weaves, and front says which side of them it's on. */
function along(b, s) {
  if (b === trunk) return { x: TRUNK + Math.sin(s / 31) * 4 + Math.sin(s / 13 + 1) * 1.5, y: height - FLOOR - 26 - s, front: true };
  const { size, big } = b.to, x = TRUNK + s, off = 1 - ease(s / 34), start = (big ? 16 : 14) * off;
  if (!big) return { x, y: b.base + start + (size ? size * 0.36 : 0) + Math.sin(s / 15 + b.seed * 2) * (size ? 1.8 : 3.4), front: true };
  const turn = (s - 30) / 44 * Math.PI + b.seed; return { x, y: b.base + start - ease(s / 40) * size * 0.33 * (1 - Math.cos(turn) * 1.02) - 1, front: Math.sin(turn) > 0 };
}
const GAPS = { trunk: 13, big: 15, small: 19 };
function grow(dt) {
  let busy = false; const autumn = year.valueAsNumber / 100, top = Math.min(...branches.filter((b) => !b.gone).map((b) => b.base)), tall = height - FLOOR - 26 - top - 10;
  const reach = (b, goal, speed) => { const was = b.long; b.long += Math.max(-dt * 420, Math.min(dt * speed, goal - b.long)); if (Math.abs(b.long - was) > 0.01) busy = true; };
  reach(trunk, tall, 190);
  for (const b of branches) {
    if (!b.gone && Math.abs(b.to.base - b.base) > 0.05) { b.base += (b.to.base - b.base) * (1 - Math.exp(-dt * 5)); busy = true; }
    const from = height - FLOOR - 26 - b.base - 14; reach(b, trunk.long > from ? b.goal : 0, 120 + 60 * hash(b.seed));
  }
  for (const b of [trunk, ...branches]) {
    const gap = b === trunk ? GAPS.trunk : b.to.big ? GAPS.big : GAPS.small, many = Math.ceil(Math.max(b.long, b.leaves.length * gap) / gap);
    for (let i = 0; i < many; i++) {
      const s = i * gap + 9, leaf = b.leaves[i] ??= { open: 0, flower: 0 }, h = hash(i, b.seed ?? 0), bare = autumn > 0.72 && hash(i + 40, b.seed ?? 0) < (autumn - 0.72) * 2.6, there = b.long > s + 6;
      for (const [part, want, speed] of [['open', there && !bare, 1.5], ['flower', there && bloom.checked && autumn < 0.9 && i % (b === trunk || b.to.big ? 3 : 4) === 1 && clock - flowered > h * 1.6 + s / 500, 1.3]]) {
        if (want && leaf[part] < 1) { leaf[part] = Math.min(1, leaf[part] + dt * speed); busy = true; }
        else if (!want && leaf[part] > 0) { if (leaf[part] > 0.35 && falling.length < 500) { const p = along(b, s); falling.push({ x: p.x, y: p.y, turn: h * 6.3, size: sizeOf(b, h) * leaf[part] * (part === 'flower' ? 0.6 : 1), kind: part === 'flower' ? 2 : 1, seed: h, t: -h * 0.5, spin: (h - 0.5) * 5, ground: height - FLOOR + 4 + hash(i, 9) * 26 }); } leaf[part] = 0; busy = true; }
      }
    }
  }
  for (const f of falling) { f.t += dt; if (f.t < 0 || f.down) { busy ||= !f.down; continue; } busy = true; f.y += dt * (46 + 34 * Math.min(1, f.t) + 20 * f.seed); f.x += dt * Math.sin(f.t * 2.6 + f.seed * 9) * 46; f.turn += dt * f.spin * Math.cos(f.t * 2.1); if (f.y > f.ground) f.down = true; }
  if (falling.length > 260) { const old = falling.findIndex((f) => f.down); if (old >= 0) falling.splice(old, 1); }
  return busy;
}
const sizeOf = (b, h) => (b === trunk ? 17 : b.to.big ? 19 : b.to.size ? 8.5 : 10) * (0.72 + 0.6 * h);
// #endregion vine

// #region pieces
/** Everything that's drawn, as a list of small pictures: x, y, turn, size, kind, seed, open, extra. kind 0 is a length of stem, 1 a leaf, 2 a flower. */
function pieces(time) {
  const back = [], front = [];
  const wind = (x, y, k) => (Math.sin(time * 1.9 + x / 46 + y / 70) * 0.10 + Math.sin(time * 3.7 + k * 9) * 0.05) * swayed + gust * 0.8 * Math.exp(-(((x - gustAt[0]) ** 2 + (y - gustAt[1]) ** 2) / 5200)) * Math.sin(time * 11 + k * 5);
  for (const b of [trunk, ...branches]) {
    const thick = b === trunk ? 5.4 : b.to.big ? 3.7 : 2.0, gap = b === trunk ? GAPS.trunk : b.to.big ? GAPS.big : GAPS.small, step = 5; let was = along(b, 0);
    for (let s = step; s <= b.long + step && b.long > 1; s += step) {
      const at = Math.min(s, b.long), p = along(b, at), dx = p.x - was.x, dy = p.y - was.y, long = Math.hypot(dx, dy); if (long < 0.2) break;
      (p.front ? front : back).push((p.x + was.x) / 2, (p.y + was.y) / 2, Math.atan2(dy, dx), long / 2 + 0.8, 0, at / 9, thick * (0.34 + 0.66 * ease((b.long - at) / 150)), 0); was = p;
    }
    b.leaves.forEach((leaf, i) => {
      if (leaf.open <= 0 && leaf.flower <= 0) return;
      const s = i * gap + 9, h = hash(i, b.seed ?? 0), p = along(b, s), q = along(b, s + 2), way = Math.atan2(q.y - p.y, q.x - p.x), side = i % 2 ? 1 : -1, list = p.front ? front : back, up = b !== trunk && !b.to.big && b.to.size ? 1 : side;
      const turn = way + up * (0.75 + 0.5 * h) + wind(p.x, p.y, h), open = leaf.open * (1 + 0.5 * Math.sin(leaf.open * Math.PI) * (1 - leaf.open));
      if (leaf.open > 0) list.push(p.x + Math.cos(turn) * 2, p.y + Math.sin(turn) * 2, turn, sizeOf(b, h) * open, 1, h, 1, side);
      if (leaf.flower > 0) front.push(p.x - Math.sin(way) * side * 3, p.y + Math.cos(way) * side * 3 - 2, h * 6.3 + wind(p.y, p.x, h), sizeOf(b, h) * 0.66 * ease(leaf.flower), 2, h, ease(leaf.flower), 0);
    });
  }
  for (const f of falling) if (f.t >= 0) front.push(f.x, f.y, f.turn, f.size, f.kind, f.seed, f.down ? 0.75 : Math.abs(Math.cos(f.t * 2.4 + f.seed * 5)) * 0.7 + 0.3, 1);
  return { back: back.length / 8, all: new Float32Array(back.concat(front)) };
}
// #endregion pieces

// #region draw
const PIECE_V = `#version 300 es
precision highp float; layout(location = 0) in vec4 aAt; layout(location = 1) in vec4 aHow; uniform vec2 uSize, uShift; uniform float uGrow; out vec2 vP; flat out vec4 vHow; flat out vec2 vSize; flat out float vTurn;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float s = aAt.w; vec2 half1 = aHow.x < 0.5 ? vec2(s, aHow.z * 0.5) + uGrow + 0.6 : vec2(s * 1.12 + uGrow + 0.5);
  vP = c * half1; vHow = aHow; vSize = vec2(s, aHow.z); vTurn = aAt.z; vec2 p = vP; if (aHow.x > 0.5 && aHow.x < 1.5) p.y *= aHow.z; float a = cos(aAt.z), b = sin(aAt.z);
  vec2 at = aAt.xy + uShift + vec2(a * p.x - b * p.y, b * p.x + a * p.y); gl_Position = vec4(at.x / uSize.x * 2.0 - 1.0, at.y / uSize.y * 2.0 - 1.0, 0, 1);
}`;
const PIECE_F = `#version 300 es
precision highp float; in vec2 vP; flat in vec4 vHow; flat in vec2 vSize; flat in float vTurn; uniform float uGrow, uShade, uYear, uDpr; out vec4 outColor;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// One lobe of a leaf: a pointed shape from the middle out. Gives its distance, and how far along and across.
vec3 lobe(vec2 p, float a, float l, float w) { vec2 q = turn(a) * p; float t = clamp(q.x / l, 0.0, 1.0), wide = w * pow(max(t + 0.10, 0.0), 0.6) * pow(1.0 - t, 0.75) * 1.7; return vec3(max(abs(q.y) - wide, max(q.x - l, -q.x - 0.10)), q); }
void main() {
  float d; vec3 c = vec3(0); vec2 light = vec2(cos(vTurn), -sin(vTurn)) * -0.6 + vec2(sin(vTurn), cos(vTurn)) * -0.8;      // the light, in the leaf's own directions
  if (vHow.x < 0.5) {
    vec2 q = vec2(max(abs(vP.x) - vSize.x, 0.0), vP.y); float r = vSize.y * 0.5; d = length(q) - r; float n = clamp(vP.y / max(r, 0.1), -1.0, 1.0), up = cos(vTurn) > 0.0 ? -n : n;
    c = mix(vec3(0.20, 0.17, 0.09), vec3(0.45, 0.42, 0.20), 0.5 + 0.5 * up) * (0.9 + 0.2 * sin(vHow.y * 5.0)); c += vec3(0.22, 0.22, 0.12) * smoothstep(0.35, 0.8, up) * smoothstep(1.0, 0.8, up);
  } else if (vHow.x < 1.5) {
    vec2 p = vP / vSize.x - vec2(0.02, 0); float vein = 1e3, face = 0.0; d = 1e3;
    for (int i = 0; i < 5; i++) { float a = i == 0 ? 0.0 : (i < 3 ? 0.98 : 2.02) * (i % 2 == 0 ? 1.0 : -1.0); vec3 q = lobe(p - vec2(0.26, 0), a, i == 0 ? 0.80 : i < 3 ? 0.66 : 0.42, i == 0 ? 0.32 : i < 3 ? 0.27 : 0.24); if (q.x < d) { d = q.x; face = q.z > 0.0 ? 1.0 : -1.0; vein = abs(q.z) + 0.004; vec2 n = transpose(turn(a)) * vec2(0, face); face = dot(n, light); } }
    d = min(d, max(abs(p.y) - 0.035, max(-p.x, p.x - 0.3))); d *= vSize.x;
    float s = vHow.y, y = uYear; vec3 young = mix(vec3(0.42, 0.62, 0.16), vec3(0.30, 0.54, 0.17), s), old = mix(vec3(0.08, 0.30, 0.12), vec3(0.15, 0.40, 0.14), s), red = mix(mix(vec3(0.78, 0.16, 0.08), vec3(0.93, 0.48, 0.08), s), vec3(0.50, 0.08, 0.12), step(0.8, s));
    c = mix(mix(young, old, smoothstep(0.0, 0.42, y)), red, smoothstep(0.52 + s * 0.12, 0.70 + s * 0.12, y));
    c *= 0.86 + 0.34 * face; c = mix(c, c * 1.5 + 0.10, smoothstep(0.045, 0.012, vein) * 0.55); c *= 0.80 + 0.38 * smoothstep(-0.1, 0.9, length(p - vec2(0.26, 0))); c += vec3(0.10, 0.12, 0.05) * smoothstep(-0.10 * vSize.x, 0.0, d) * max(face, 0.0);
  } else {
    vec2 p = vP / vSize.x; float a = atan(p.y, p.x), r = length(p), k = abs(cos(a * 2.5)); float edge = 0.34 + 0.60 * pow(k, 0.42) * (0.94 + 0.06 * cos(a * 25.0)); d = (r - edge) * 0.8 * vSize.x;
    vec3 petal = mix(vec3(1.0, 0.98, 0.95), mix(vec3(1.0, 0.72, 0.80), vec3(0.93, 0.80, 1.0), step(0.55, vHow.y)), smoothstep(0.95, 0.15, r)); c = petal * (0.80 + 0.20 * k + 0.12 * dot(normalize(p + 1e-4), light)); c *= 1.0 - 0.10 * smoothstep(0.06, 0.0, abs(fract(a * 0.7958 + 0.5) - 0.5));
    c = mix(c, vec3(0.98, 0.76, 0.18) * (0.8 + 0.4 * smoothstep(0.24, 0.0, r)), smoothstep(0.23, 0.17, r + 0.03 * cos(a * 9.0)));
  }
  float soft = uShade > 0.0 ? uGrow : 0.55 / uDpr, k = smoothstep(soft, -soft, d); if (k < 0.004) discard;
  outColor = uShade > 0.0 ? vec4(0, 0, 0, k * uShade) : vec4(c * k, k);
}`;
const NOISE = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
const WALL = NOISE + `
uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; float a = noise(p / 90.0) * 0.5 + noise(p / 34.0) * 0.3 + noise(p / 9.0) * 0.2, brush = noise(vec2(p.x / 60.0 + p.y / 90.0, p.y / 5.0)), fine = noise(p * 0.9);
  vec3 c = vec3(0.955, 0.905, 0.820) * (0.93 + 0.10 * a + 0.035 * brush + 0.03 * fine);
  float sun = smoothstep(-0.35, 0.9, (1.0 - vUv.x) * 0.6 + (1.0 - vUv.y) * 0.7 - 0.25); c *= mix(vec3(0.80, 0.80, 0.90), vec3(1.05, 1.01, 0.94), sun);
  float g = p.y - (uSize.y - ${FLOOR}.0) + 2.5 * noise(vec2(p.x / 14.0, 2.0)); c *= 1.0 - 0.22 * smoothstep(-26.0, 0.0, g);
  vec3 stone = vec3(0.60, 0.53, 0.46) * (0.80 + 0.30 * noise(p / vec2(12.0, 5.0)) + 0.12 * fine); c = mix(c, stone * (1.08 - 0.010 * g), smoothstep(-0.6, 0.6, g));
  // The pot.
  vec2 q = p - vec2(${TRUNK}.0 + 9.0, uSize.y - ${FLOOR}.0); float w = 27.0 - q.y * 0.26, pot = max(abs(q.x) - w, max(-q.y - 14.0, q.y - 20.0)), rim = max(abs(q.x) - 33.0, abs(q.y + 19.0) - 6.0), d = min(pot, rim);
  c *= 1.0 - 0.42 * smoothstep(16.0, -4.0, length(max(abs(q - vec2(10.0, 20.0)) - vec2(24.0, 1.0), 0.0))); float n = q.x / (d == rim ? 33.0 : w), lit = 0.62 + 0.52 * exp(-sq((n + 0.40) * 1.7)) - 0.25 * smoothstep(0.3, 1.0, n); vec3 clay = vec3(0.80, 0.40, 0.25) * lit * (0.93 + 0.12 * fine); clay *= 1.0 - 0.35 * step(pot, 0.0) * smoothstep(9.0, 0.0, q.y + 13.0) * step(0.0, rim);
  c = mix(c, clay, smoothstep(0.6, -0.6, d)); outColor = vec4(c, 1);
}`;
// The page is painted on the wall between the stems behind it and the stems in front.
const PAINT = NOISE + `
uniform sampler2D uUnder, uPage; uniform vec2 uSize;
void main() {
  vec3 c = texture(uUnder, vUv).rgb; vec2 e = 1.0 / uSize; vec4 t = texture(uPage, vUv); float near = 0.0; for (int i = 0; i < 9; i++) near += texture(uPage, vUv - e * (vec2(3.0, 4.0) + 1.9 * vec2(i % 3 - 1, i / 3 - 1))).a;
  c *= 1.0 - 0.42 * near / 9.0 * (1.0 - t.a); vec3 ink = t.rgb / max(t.a, 0.01); float lit = t.a - texture(uPage, vUv - e * vec2(0.9, 1.2)).a; ink *= 0.95 + 0.07 * noise(vUv * uSize / 7.0); c = mix(c, ink + max(lit, 0.0) * 0.28, t.a); outColor = vec4(c, 1);
}`;
const COPY = 'uniform sampler2D uFrom; void main() { outColor = vec4(texture(uFrom, vUv).rgb, 1); }';
function pieceProgram(gl) {
  const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, PIECE_V], [gl.FRAGMENT_SHADER, PIECE_F]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return p;
}
function stamp(gl, k, target, first, many, W, H, dpr, shade) {
  if (many < 1) return;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); gl.useProgram(k.piece); gl.bindVertexArray(k.vao); gl.bindBuffer(gl.ARRAY_BUFFER, k.buffer);
  for (const i of [0, 1]) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, first * 32 + i * 16);
  gl.enable(gl.BLEND); gl.blendFunc(shade ? gl.SRC_ALPHA : gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const u = (n, ...v) => gl[`uniform${v.length}f`](gl.getUniformLocation(k.piece, n), ...v);
  u('uSize', W, H); u('uDpr', dpr); u('uYear', year.valueAsNumber / 100); u('uShade', shade); u('uGrow', shade ? 2.6 : 0); u('uShift', ...(shade ? [5, 7] : [0, 0]));
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// #endregion draw

// #region run
let clock = 0, calm = 0, flowered = 0;
const scene = pageScene(canvas, page, {
  name: 'ivy', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, k = { wall: sim.program(WALL), paint: sim.program(PAINT), copy: sim.program(COPY), piece: pieceProgram(gl), vao: gl.createVertexArray(), buffer: gl.createBuffer(), back: sim.target(w, h), a: sim.target(w, h), b: sim.target(w, h) };
    gl.bindVertexArray(k.vao); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    sim.run(k.wall, k.back, { uSize: [W, H] });
    k.free = () => { sim.free(k.back, k.a, k.b); for (const n of ['wall', 'paint', 'copy']) gl.deleteProgram(k[n].p); gl.deleteProgram(k.piece); gl.deleteBuffer(k.buffer); gl.deleteVertexArray(k.vao); }; k.fresh = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H, w }) {
    const gl = sim.gl; if (k.fresh) calm = 0; if (changed || k.fresh) { train(H); k.fresh = false; }
    clock += dt; calm += dt; let busy = false; if (reduced.matches) { for (let i = 0; i < 400; i++) { clock += 0.05; if (!grow(0.05)) break; } swayed = 0; falling = falling.filter((f) => f.down); } else for (let left = Math.min(dt, 0.4); left > 0; left -= 0.034) busy = grow(Math.min(left, 0.034)) || busy;
    if (busy) calm = 0; gust *= Math.exp(-dt * 1.7); swayed = reduced.matches ? 0 : 1 - ease((calm - 5) / 4);
    const { back, all } = pieces(clock), many = all.length / 8, dpr = w / W; gl.bindBuffer(gl.ARRAY_BUFFER, k.buffer); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STREAM_DRAW);
    sim.run(k.copy, k.a, { uFrom: k.back }); stamp(gl, k, k.a, 0, back, W, H, dpr, 0.20); stamp(gl, k, k.a, 0, back, W, H, dpr, 0);
    sim.run(k.paint, k.b, { uUnder: k.a, uPage: tex, uSize: [W, H] }); stamp(gl, k, k.b, back, many - back, W, H, dpr, 0.24); stamp(gl, k, k.b, back, many - back, W, H, dpr, 0);
    sim.run(k.copy, null, { uFrom: k.b });
    return !reduced.matches && (busy || calm < 9 || gust > 0.02);
  },
});
// #endregion run

// #region controls
const wake = () => { calm = 0; scene.wake(); };
let lastX = 0;
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left; gustAt = [x, e.clientY - r.top]; gust = Math.min(1, gust + Math.abs(x - lastX) / 160); lastX = x; wake(); });
bloom.addEventListener('change', () => { flowered = clock; wake(); });
year.addEventListener('input', wake);
$('cut').addEventListener('click', () => { for (const b of [trunk, ...branches]) b.long = 0; wake(); });
page.addEventListener('submit', (e) => e.preventDefault());
// #endregion controls
window.__ivy = { get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; }, get branches() { return branches; }, trunk, get falling() { return falling.length; } };

// ---------------------------------------------------------------- live checks
const TEXT = '<div drawable style="margin:0;width:240px;height:160px;font:600 20px/40px system-ui"><p style="margin:0">One line of text and then another</p></div>';
const tests = [
  { name: 'The browser says where each line of drawn text is', expect: 'pass', why: 'Draw a paragraph that wraps, find its lines with a Range, and compare the gap between them with the line height, 40 px',
    run: async () => { const f = await drawn(TEXT, 240, 160), l = findLines(f.el), gap = l[1]?.mid - l[0]?.mid; return need(l.length === 2 && Math.abs(gap - 40) < 1, `${l.length} lines, ${gap?.toFixed(1)} px apart, the first ${(l[0].right - l[0].left).toFixed(0)} px long.`); } },
  { name: 'The lines are right when the element is drawn at another size', expect: 'pass', why: 'Draw the same paragraph at 60% and find its lines again. A Range gives boxes at the drawn size, so they are scaled back',
    run: async () => { const f = await drawn(TEXT, 240, 160, (k) => k.ctx.drawElementImage(k.el, 0, 0, 144, 96)), l = findLines(f.el), raw = f.el.getBoundingClientRect().width, gap = l[1]?.mid - l[0]?.mid; return need(l.length === 2 && Math.abs(gap - 40) < 1, `The element's box is ${raw.toFixed(0)} px wide. The lines are still ${gap?.toFixed(1)} px apart.`); } },
  { name: 'An edit that wraps to a new line raises a paint event, and the lines are up to date in it', expect: 'pass', why: 'Add words to the paragraph and look for its lines as soon as a paint event names it',
    run: async () => { const f = await drawn(TEXT, 240, 160); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.textContent += ' and one more after that one'; }), l = findLines(f.el); return need(got?.includes(f.el) && l.length === 3, got ? `${l.length} lines after the edit.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
