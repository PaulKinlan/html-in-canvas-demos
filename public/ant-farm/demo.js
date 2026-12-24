// An ant farm where the tunnels are live text. The ants dig out the letters a bite at a time and carry the sand up to the top.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('farm'), page = $('page'), words = $('words'), many = $('many'), again = $('again');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 496, TOP = 66, CELL = 4, REST = 60, MOST = 120, HILL = 100;      // where the controls and the ground start, the size of a square of sand, seconds until it rests, and how many ants there can be

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region plan
/** Work out every tunnel: the squares of the letters, and a wiggly passage to each letter from whatever's nearest. It also says
 *  how far each square is from the way in, and which square comes before it. */
export function tunnels(ink, w, h, door, random = Math.random) {
  const open = new Uint8Array(w * h), rough = Float32Array.from({ length: w * h }, () => 1 + random() * 3), links = [], left = new Uint8Array(ink), around = (c) => { const x = c % w, out = []; if (x > 0) out.push(c - 1); if (x < w - 1) out.push(c + 1); if (c >= w) out.push(c - w); if (c < w * (h - 1)) out.push(c + w); return out; };
  // Dijkstra's shortest path, with costs in buckets of one.
  const spread = (from, cost, stop) => { const far = new Float32Array(w * h).fill(1e9), back = new Int32Array(w * h).fill(-1), heap = []; for (const c of from) { far[c] = 0; (heap[0] ??= []).push(c); } for (let d = 0; d < heap.length; d++) for (let i = 0; i < (heap[d]?.length ?? 0); i++) { const c = heap[d][i]; if (Math.floor(far[c]) !== d) continue; if (stop?.(c)) return { far, back, hit: c }; for (const n of around(c)) { const k = far[c] + cost(n); if (k < far[n]) { far[n] = k; back[n] = c; (heap[Math.floor(k)] ??= []).push(n); } } } return { far, back, hit: -1 }; };
  open[door] = 1; for (let round = 0; round < 90 && left.some((v) => v); round++) { const from = []; for (let c = 0; c < open.length; c++) if (open[c]) from.push(c); const got = spread(from, (n) => rough[n], (c) => left[c]); if (got.hit < 0) break; const line = []; for (let c = got.hit; c >= 0; c = got.back[c]) { line.push(c); open[c] = 1; } links.push(line); const stack = [got.hit]; left[got.hit] = 0; while (stack.length) { const c = stack.pop(); open[c] = 1; for (const n of around(c)) if (left[n]) { left[n] = 0; stack.push(n); } } }
  const way = spread([door], (n) => (open[n] ? 1 + rough[n] * 0.12 : 1e6)); const order = []; for (let c = 0; c < open.length; c++) if (open[c] && way.far[c] < 1e5) order.push(c); order.sort((a, b) => way.far[a] + rough[a] * 2 - way.far[b] - rough[b] * 2); return { open, links, order, far: way.far, back: way.back };
}
// #endregion plan

// Sand, stones and sky, drawn once.
const SOIL = COMMON + `
uniform vec2 uSize; void main() {
  vec2 p = vUv * uSize; vec3 sky = mix(vec3(0.60, 0.80, 0.92), vec3(0.93, 0.95, 0.88), p.y / ${TOP}.0); float bend = 16.0 * fbm(vec2(p.x * 0.008, p.y * 0.004)), y = p.y + bend, k = floor(y / 62.0), f = fract(y / 62.0); vec3 a = mix(vec3(0.86, 0.66, 0.40), vec3(0.72, 0.48, 0.27), hash(vec2(k, 1.0))), b = mix(vec3(0.86, 0.66, 0.40), vec3(0.72, 0.48, 0.27), hash(vec2(k + 1.0, 1.0))); vec3 c = mix(a, b, smoothstep(0.88, 1.0, f)); c *= 0.80 + 0.26 * fbm(p * 0.05) + 0.20 * noise(p * 1.7) * noise(p * 0.7 + 4.0); c = mix(c, vec3(0.30, 0.19, 0.11), smoothstep(34.0, 0.0, p.y - ${TOP}.0) * 0.72);
  for (int n = 0; n < 2; n++) { float size = n == 0 ? 34.0 : 15.0; vec2 g = p / size + float(n) * 20.0, i = floor(g); float r = hash(i + 3.0); if (r > 0.74) { vec2 at = 0.3 + 0.4 * vec2(hash(i + 5.0), hash(i + 9.0)), q = (fract(g) - at) * size; float an = r * 40.0; q = mat2(cos(an), sin(an), -sin(an), cos(an)) * q; float big = size * (0.10 + 0.14 * hash(i + 11.0)), l = length(q * vec2(1.0, 1.5)) - big + 1.6 * noise(p * 0.3); vec3 stone = mix(vec3(0.58, 0.56, 0.54), vec3(0.78, 0.72, 0.62), hash(i + 13.0)) * (0.80 + 0.30 * noise(p * 0.8)); stone *= 1.0 - 0.05 * clamp((q.x * 0.0 + (fract(g).y - at.y) * size), -6.0, 6.0); c = mix(c * (1.0 - 0.35 * smoothstep(3.0, 0.0, l)), stone, smoothstep(0.6, -0.6, l)); } }
  float root = 1e3; for (int n = 0; n < 7; n++) { float x0 = (float(n) + 0.5 * hash(vec2(n, 2.0))) * 62.0, deep = 40.0 + 60.0 * hash(vec2(n, 5.0)), t = (p.y - ${TOP}.0) / deep; if (t < 0.0 || t > 1.0) continue; root = min(root, abs(p.x - x0 - 9.0 * sin(t * 7.0 + float(n) * 3.0) - 12.0 * t * (hash(vec2(n, 8.0)) - 0.5)) - 1.6 * (1.0 - t)); } c = mix(c, vec3(0.86, 0.77, 0.60), smoothstep(0.7, -0.4, root) * 0.75);
  outColor = vec4(p.y < ${TOP}.0 ? sky : c, 1);
}`;
// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uInk, uSoil, uDug, uLinks; uniform vec2 uSize; uniform vec3 uCaret, uTap; uniform float uClock, uHill[${HILL}];
// How open it is at a place: more than 0 in a tunnel.
float hole(vec2 p) { vec2 uv = p / uSize; float shape = max(clamp(0.5 - texture(uInk, uv).x * 0.5 + 0.9 * (noise(p * 0.30) - 0.5), 0.0, 1.0), smoothstep(0.25, 0.75, texture(uLinks, uv).r)), dug = texture(uDug, uv).r + 0.34 * (noise(p * 0.24) - 0.5); return min(shape, smoothstep(0.32, 0.62, dug)) - 0.5; }
void main() {
  vec2 p = vUv * uSize; vec3 c = texture(uSoil, vUv).rgb; float x = clamp(p.x / uSize.x * ${HILL}.0 - 0.5, 0.0, ${HILL - 1}.0); int i = int(x); float hill = mix(uHill[i], uHill[min(i + 1, ${HILL - 1})], fract(x)), up = ${TOP}.0 - p.y;
  if (up > 0.0) {
    // A few blades of grass, and the heap of sand that they've brought up.
    for (int k = 0; k < 3; k++) { float wide = 5.0 + 2.0 * float(k), n = floor(p.x / wide + float(k) * 0.4), tall = (9.0 + 17.0 * hash(vec2(n, float(k)))) * (1.0 - 0.18 * float(k)), t = up / tall; float at = (n - float(k) * 0.4 + 0.5) * wide + (hash(vec2(n, 3.0)) - 0.5) * 9.0 * t * t + sin(uClock * 1.1 + n * 0.6) * 1.6 * t * t; if (t < 1.0 && abs(p.x - at) < 1.7 * (1.0 - t)) c = mix(vec3(0.16, 0.36, 0.11), vec3(0.48, 0.66, 0.22), t * 0.8 + 0.2 * hash(vec2(n, 6.0))); }
    float heap = hill * (0.94 + 0.12 * noise(vec2(p.x * 0.4, 1.0))); if (up < heap) { float grain = noise(p * 1.1); c = mix(vec3(0.72, 0.50, 0.28), vec3(0.93, 0.76, 0.50), grain * 0.55 + 0.45 * smoothstep(5.0, 0.0, heap - up)); }
  } else {
    // Sand that's going to be dug is a bit paler, so you can read the words before the ants get there.
    float ink = texture(uInk, vUv).x; if (p.y < ${BASE}.0) c = mix(c, vec3(0.97, 0.84, 0.62) * (0.88 + 0.16 * noise(p * 0.9)), smoothstep(1.0, -1.0, ink) * 0.50);
    float o = hole(p), wide = 0.10; vec2 e = vec2(2.2, 0); float gx = hole(p + e.xy) - hole(p - e.xy), gy = hole(p + e.yx) - hole(p - e.yx);
    // The light's from the top left. A lip of sand near it is in the shade, and one that's further away is lit.
    c *= 1.0 + 0.34 * clamp(-(gx * 0.55 + gy) * 0.9, -0.6, 0.9) * smoothstep(-0.5, -0.1, o); float in1 = smoothstep(-wide, wide, o);
    if (in1 > 0.0) { float deep = min(min(hole(p - vec2(3.5, 6.0)), hole(p - vec2(1.6, 3.0))), hole(p - vec2(6.0, 10.0))), shade = smoothstep(0.35, -0.35, deep); vec3 back = mix(vec3(0.36, 0.215, 0.120), vec3(0.25, 0.145, 0.080), fbm(p * 0.07)) * (0.85 + 0.3 * noise(p * 1.3)); c = mix(c, back * (1.0 - 0.58 * shade), in1); }
  }
  // The glass in front, and a ring where you tapped it.
  float streak = smoothstep(0.0, 0.10, sin((p.x + p.y * 0.55) * 0.0115 + 0.7) - 0.86); c += vec3(0.95, 1.0, 1.0) * streak * 0.055 * step(p.y, ${BASE - 8}.0); if (uTap.z > 0.0) { float l = length(p - uTap.xy) - uTap.z * 105.0; c += vec3(1.0, 0.97, 0.9) * exp(-abs(l) / 5.0) * (1.0 - uTap.z) * 0.30; }
  if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.2, uCaret.z * 0.5); c = mix(c, vec3(0.12, 0.05, 0.02), smoothstep(1.0, 0.0, length(max(q, 0.0)))); }
  if (p.y > ${BASE}.0) { float g = noise(vec2(p.x * 0.02 + 3.0, p.y * 0.55)); c = mix(vec3(0.40, 0.235, 0.125), vec3(0.54, 0.34, 0.19), g) * (0.9 + 0.12 * noise(vec2(p.x * 0.09, p.y * 2.2))); c *= 0.72 + 0.28 * smoothstep(0.0, 5.0, p.y - ${BASE}.0); c *= 1.0 - 0.42 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a; } else c *= 1.0 - 0.35 * smoothstep(${BASE}.0 - 9.0, ${BASE}.0, p.y);
  c *= 1.05 - 0.32 * dot(vUv - 0.5, vUv - 0.5) * 1.6; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion look

// #region ants
const ANT_VERTEX = `#version 300 es
in vec4 aAnt; in float aStep; uniform vec2 uSize; uniform float uLong; out vec2 vAt; flat out vec2 vHow;
void main() { vec2 q = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * vec2(9.5, 7.5); vAt = q; vHow = vec2(aStep, aAnt.w); vec2 p = aAnt.xy + (q.x * vec2(cos(aAnt.z), sin(aAnt.z)) + q.y * vec2(-sin(aAnt.z), cos(aAnt.z))) * uLong; gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); }`;
const ANT = `#version 300 es
precision highp float; in vec2 vAt; flat in vec2 vHow; out vec4 outColor;
float bean(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float line(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, w = b - a; return length(q - w * clamp(dot(q, w) / dot(w, w), 0.0, 1.0)); }
void main() {
  vec2 p = vAt; float s = p.y < 0.0 ? -1.0 : 1.0; vec2 m = vec2(p.x, abs(p.y)); float legs = 1e3;
  // Six legs, in two sets of three that take turns. That's how ants walk.
  for (int i = 0; i < 3; i++) { float n = float(i), swing = sin(vHow.x + (mod(n + (s > 0.0 ? 1.0 : 0.0), 2.0)) * 3.1416) * 1.5; vec2 hip = vec2(1.2 - n * 1.2, 0.7), knee = vec2(2.6 - n * 2.6 + swing * 0.5, 3.0), foot = vec2(4.0 - n * 4.0 + swing, 5.4); legs = min(legs, min(line(m, hip, knee), line(m, knee, foot)) - 0.26); }
  legs = min(legs, min(line(m, vec2(4.6, 0.5), vec2(6.2, 1.5)), line(m, vec2(6.2, 1.5), vec2(7.8, 1.1 + 0.4 * sin(vHow.x * 0.5)))) - 0.20); float body = min(min(bean(p, vec2(-4.0, 0), vec2(3.1, 2.1)), bean(p, vec2(0.2, 0), vec2(1.9, 1.15))), bean(p, vec2(3.7, 0), vec2(1.65, 1.45)));
  float a = max(smoothstep(0.35, -0.25, legs), smoothstep(0.35, -0.35, body)); vec3 c = mix(vec3(0.34, 0.085, 0.03), vec3(0.72, 0.21, 0.07), smoothstep(0.3, -1.1, body)); c += vec3(0.75, 0.55, 0.42) * (smoothstep(0.9, 0.2, length((p - vec2(-4.4, -0.8)) / vec2(1.4, 0.6))) + smoothstep(0.9, 0.2, length((p - vec2(3.6, -0.5)) / vec2(0.7, 0.4)))) * 0.5;
  if (vHow.y > 0.5) { float crumb = bean(p, vec2(6.4, 0.2), vec2(2.2, 1.9)); float k = smoothstep(0.3, -0.3, crumb); c = mix(c, vec3(0.95, 0.78, 0.52) * (1.0 + 0.12 * (-p.y)), k); a = max(a, k); } float shade = smoothstep(2.2, -0.6, bean(p, vec2(-0.4, 1.3), vec2(6.2, 2.2))) * 0.35; outColor = vec4(c * a, a + (1.0 - a) * shade);
}`;
class Ants {
  constructor(gl) { this.gl = gl; const p = this.p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, ANT_VERTEX], [gl.FRAGMENT_SHADER, ANT]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); this.size = gl.getUniformLocation(p, 'uSize'); this.long = gl.getUniformLocation(p, 'uLong'); this.vao = gl.createVertexArray(); this.buffer = gl.createBuffer(); this.data = new Float32Array(MOST * 5); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW); for (const [name, n, at] of [['aAnt', 4, 0], ['aStep', 1, 16]]) { const l = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 20, at); gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); }
  draw(target, ants, W, H) { const gl = this.gl; ants.forEach((a, i) => this.data.set([a.x, a.y, a.turn, a.carry ? 1 : 0, a.step], i * 5)); gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, ants.length * 5)); gl.uniform2f(this.size, W, H); gl.uniform1f(this.long, 0.80); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ants.length); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  free() { this.gl.deleteProgram(this.p); this.gl.deleteVertexArray(this.vao); this.gl.deleteBuffer(this.buffer); }
}
let clock = 0, calm = 0, edited = true, plan = null, dug = null, shown = null, taken = null, ants = [], hill = new Float32Array(HILL), taps = [], tap = null; const plate = document.createElement('canvas');
const spot = (c) => [(c % plan.w + 0.5) * CELL, (Math.floor(c / plan.w) + 0.5) * CELL + TOP];
/** The squares from the way in to a square. */
const route = (c) => { const out = []; for (let i = 0; i < 4000 && c >= 0; i++) { out.push(spot(c)); c = plan.back[c]; } return out.reverse(); };
/** Give an ant something to do: the nearest square at the edge of the digging that nobody else has taken. When there isn't one, it goes for a walk. */
function job(a, W) {
  const door = plan.door, away = [door, TOP - 5]; a.at = 0; a.dig = -1; const c = next(plan, dug, taken);
  if (c !== undefined) { a.dig = c; around(plan, c, 2, (n) => { taken[n] = 1; }); a.path = [[door + (Math.random() - 0.5) * 8, TOP - 5], ...route(c)]; a.job = 'in'; return; }
  // There's more to do, but no room at the edge just now, so stay close.
  if (plan.order.some((n) => !dug[n]) && Math.random() < 0.75) { a.job = 'walk'; a.path = [[Math.max(10, Math.min(W - 10, door + (Math.random() - 0.5) * 90)), TOP - 5]]; return; }
  const done = plan.order.filter((n) => dug[n]), n = done[Math.floor(Math.random() * done.length)]; a.job = 'walk'; a.path = n === undefined || Math.random() < 0.3 ? [away, [20 + Math.random() * (W - 40), TOP - 5], away] : [away, ...route(n), ...route(n).reverse(), away];
}
const around = ({ w, h }, c, r, what) => { const x = c % w, y = Math.floor(c / w), k = Math.ceil(r); for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) if (x + i >= 0 && x + i < w && y + j >= 0 && y + j < h && i * i + j * j <= r * r) what((y + j) * w + x + i); };
/** The nearest square to dig. Somebody in front may still be on the way to dig the one before it. */
function next(plan, dug, taken) { return plan.order.find((n) => !dug[n] && !taken[n] && (plan.back[n] < 0 || dug[plan.back[n]] || taken[plan.back[n]])); }
/** Dig a square, anything still in the way of it, and what's within reach. It never opens sand on the far side of a wall. */
function bite(plan, dug, taken, c) {
  for (let n = c; n >= 0 && !dug[n]; n = plan.back[n]) dug[n] = 1; const near = []; around(plan, c, 2, (n) => { taken[n] = 0; }); around(plan, c, 2.9, (n) => { if (plan.open[n]) near.push(n); });
  for (const n of near.sort((a, b) => plan.far[a] - plan.far[b])) if (dug[plan.back[n]]) dug[n] = 1;
}
function live(dt, W) {
  const want = Math.round(8 + (MOST - 8) * many.valueAsNumber / 100); while (ants.length < want) { const a = { x: plan.door + (Math.random() - 0.5) * W * 0.8, y: TOP - 5, turn: 0, step: Math.random() * 6, fast: 78 + Math.random() * 40, side: (Math.random() - 0.5) * 5, carry: false, scared: 0, wait: Math.random() * 3 }; a.x = Math.max(8, Math.min(W - 8, a.x)); job(a, W); ants.push(a); } if (ants.length > want) ants.length = want;
  for (const a of ants) {
    if (a.wait > 0) { a.wait -= dt; continue; } a.scared = Math.max(0, a.scared - dt); let go = a.fast * dt * (a.scared > 0 ? 2.6 : a.carry ? 0.85 : 1); const was = [a.x, a.y];
    while (go > 0 && a.at < a.path.length) { const [tx, ty] = a.path[a.at], under = ty > TOP, ox = under ? tx + a.side * 0.45 : tx, oy = under ? ty + a.side * 0.35 : ty, dx = ox - a.x, dy = oy - a.y, l = Math.hypot(dx, dy); if (l <= go) { a.x = ox; a.y = oy; go -= l; a.at++; } else { a.x += dx / l * go; a.y += dy / l * go; go = 0; } }
    const mx = a.x - was[0], my = a.y - was[1], l = Math.hypot(mx, my); if (l > 0.05) { let d = Math.atan2(my, mx) - a.turn; d = Math.atan2(Math.sin(d), Math.cos(d)); a.turn += d * (1 - Math.exp(-dt * 13)); a.step += l * 1.15; }
    if (a.at >= a.path.length) {
      if (a.job === 'in') { bite(plan, dug, taken, a.dig); a.carry = true; a.path = [...route(a.dig).reverse(), [plan.door, TOP - 5]]; a.at = 0; a.job = 'out'; a.wait = 0.25; }
      else if (a.job === 'out') { const s = (Math.random() - 0.5) + (Math.random() - 0.5), x = Math.max(12, Math.min(W - 12, plan.door + Math.sign(s || 1) * (15 + Math.abs(s) * 95))); a.path = [[x, TOP - 5]]; a.at = 0; a.job = 'drop'; }
      else if (a.job === 'drop') { a.carry = false; pile(a.x / W); job(a, W); a.wait = 0.15; } else { job(a, W); a.wait = Math.random() * 0.7; }
    }
  }
}
/** Drop some sand on the heap. It rolls down if it's too steep. */
function pile(x) { let i = Math.max(1, Math.min(HILL - 2, Math.floor(x * HILL))); for (let n = 0; n < 60; n++) { const l = hill[i - 1], r = hill[i + 1]; if (hill[i] - Math.min(l, r) < 1.5) break; i += l < r ? -1 : 1; if (i < 1 || i > HILL - 2) return; } hill[i] = Math.min(26, hill[i] + 0.55); }
// #endregion ants

const INSIDE = `uniform sampler2D uInk; uniform vec2 uSize; void main() { vec2 p = vUv * uSize; outColor = vec4(p.y < ${BASE - 14}.0 && p.y > ${TOP + 6}.0 && texture(uInk, vUv).x < 0.0 ? 1.0 : 0.0); }`;
// #region run
function dig(sim, k, W, H, still) {
  sim.run(k.inside, k.grid, { uInk: k.ink.map, uSize: [W, H] }); const gw = k.grid.w, raw = sim.read(k.grid), w = Math.ceil(W / CELL), h = Math.floor((BASE - TOP) / CELL), ink = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0; for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) if (raw[((y * CELL + j + TOP) * gw + Math.min(gw - 1, x * CELL + i)) * 4] > 127) n++; ink[y * w + x] = n > 5 ? 1 : 0; }
  // The same places are rough each time, so the passages don't move about more than they have to.
  let seed = 11; const old = plan, was = dug, door = Math.floor(w * 0.5); plan = { ...tunnels(ink, w, h, door, () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }), w, h, door: (door + 0.5) * CELL }; dug = new Uint8Array(w * h); if (old && was?.length === dug.length) for (let i = 0; i < dug.length; i++) dug[i] = was[i] && plan.open[i] ? 1 : 0; if (!shown || shown.length !== dug.length) shown = new Float32Array(w * h); taken = new Uint8Array(w * h);
  // The first time, they've already been at it for a while.
  if (!old) for (const c of plan.order.slice(0, plan.order.length * 0.3)) { dug[c] = shown[c] = 1; } if (still) { dug.set(plan.open); }
  plate.width = Math.round(W * 1.5); plate.height = Math.round(H * 1.5); const c = plate.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, plate.width, plate.height); c.scale(1.5, 1.5); c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = c.lineJoin = 'round'; for (const line of plan.links) { const pts = line.map(spot); c.beginPath(); c.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i += 2) c.quadraticCurveTo(...pts[i], (pts[i][0] + pts[Math.min(i + 1, pts.length - 1)][0]) / 2, (pts[i][1] + pts[Math.min(i + 1, pts.length - 1)][1]) / 2); c.lineTo(...pts.at(-1)); if (line.some((n) => n < w)) c.lineTo(plan.door, TOP - 4); c.stroke(); }
  const gl = sim.gl; gl.bindTexture(gl.TEXTURE_2D, k.links.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, plate); for (const a of ants) if (a.job !== 'out' && a.job !== 'drop') { a.path = a.y > TOP ? [...a.path.slice(0, a.at)].reverse() : [[plan.door, TOP - 5]]; a.at = 0; a.job = 'walk'; a.dig = -1; }
}
const scene = pageScene(canvas, page, {
  name: 'ant-farm', status: $('status'), onPlain: () => { again.hidden = true; },
  setup({ sim, W, H, w }) {
    const by = Math.min(1.9, w / W), k = { ink: new InkDistance(sim, W, H, 1.5, 0), inside: sim.program(INSIDE), look: sim.program(LOOK), grid: sim.target(Math.round(W), Math.round(H)), links: sim.target(Math.round(W * 1.5), Math.round(H * 1.5)), soil: sim.target(Math.round(W * by), Math.round(H * by)), dug: sim.target(Math.ceil(W / CELL), Math.ceil(H / CELL)), ants: new Ants(sim.gl), finish: new SharpFinish(sim, W, H, w, 1.9) }; const once = sim.program(SOIL); sim.run(once, k.soil, { uSize: [W, H] }); sim.gl.deleteProgram(once.p); edited = true; plan = dug = shown = null; ants = []; hill.fill(0);
    k.free = () => { k.ink.free(); k.finish.free(); k.ants.free(); sim.free(k.grid, k.links, k.soil, k.dug); for (const p of [k.inside, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (edited) { edited = false; k.ink.update(tex); dig(sim, k, W, H, still); } if (!still) { clock += dt; for (let left = Math.min(dt, 0.3); left > 0; left -= 1 / 30) live(Math.min(left, 1 / 30), W); }
    for (const t of taps.splice(0)) { tap = { ...t, t: 0.001 }; for (const a of ants) if (Math.hypot(a.x - t.x, a.y - t.y) < 95) { a.scared = 1.6 + Math.random(); a.wait = 0; } } if (tap) { tap.t += dt / 0.6; if (tap.t >= 1) tap = null; }
    const data = new Uint8Array(k.dug.w * k.dug.h * 4), off = TOP / CELL; let moving = 0; for (let i = 0; i < shown.length; i++) { const d = dug[i] - shown[i]; if (d) { shown[i] = still || Math.abs(d) < 0.01 ? dug[i] : shown[i] + d * (1 - Math.exp(-dt * 7)); moving++; } } const lift = off - Math.floor(off); for (let y = 0; y < k.dug.h; y++) for (let x = 0; x < plan.w; x++) { const at = (r) => (r < 0 ? shown[x] : r >= plan.h ? 0 : shown[r * plan.w + x]), r = y - Math.floor(off); data[(y * k.dug.w + x) * 4] = 255 * (at(r) * (1 - lift) + at(r - 1) * lift); }
    const gl = sim.gl; gl.bindTexture(gl.TEXTURE_2D, k.dug.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, k.dug.w, k.dug.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    sim.run(k.look, k.finish.scene, { uPage: tex, uInk: k.ink.map, uSoil: k.soil, uDug: k.dug, uLinks: k.links, uSize, uCaret: caretBox(canvas, words), uTap: tap ? [tap.x, tap.y, tap.t] : [0, 0, 0], uClock: clock, 'uHill[0]': { list: hill, size: 1 } }); if (ants.length) k.ants.draw(k.finish.scene, ants, W, H); sim.run(k.finish.show, null, { uScene: k.finish.scene, uPage: tex, uFrom: (BASE + 2) / H, uTint: [1, 1, 1] });
    // If there's still digging to do, they get two minutes more to finish it.
    return !still && (calm < REST || calm < REST * 3 && plan.order.some((c) => !dug[c])) || moving > 0 && still;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const r = canvas.getBoundingClientRect(); taps.push({ x: e.clientX - r.left, y: e.clientY - r.top }); wake(); });
fitType(words, { most: 122, least: 50, room: () => 374, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the sand, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (dug && !reduced.matches) { dug.fill(0); taken.fill(0); hill.fill(0); } wake(); });
// #endregion hand
window.__farm = { get frames() { return scene.frames; }, get left() { return plan ? plan.order.filter((c) => !dug[c]).length / plan.order.length : 1; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const two = () => { const g = new Uint8Array(60 * 40); for (let y = 12; y < 28; y++) { g.fill(1, y * 60 + 8, y * 60 + 20); g.fill(1, y * 60 + 36, y * 60 + 50); } return g; };
const tests = [
  { name: 'An ant can walk to every letter', expect: 'pass', why: 'Plan tunnels to two blocks of sand that don\'t touch, and see if every square of both can be reached from the top',
    run: async () => { const g = two(), t = tunnels(g, 60, 40, 30); let all = 0, got = 0; for (let i = 0; i < g.length; i++) if (g[i]) { all++; if (t.far[i] < 1e5) got++; } return need(all === got && t.links.length === 2, `${got} of ${all} squares, down ${t.links.length} passages.`); } },
  { name: 'They never dig sand that they can\'t get to', expect: 'pass', why: 'Dig both blocks with the same code as the ants, and after each bite see that every open square joins up with the way in',
    run: async () => { const plan = { ...tunnels(two(), 60, 40, 30), w: 60, h: 40 }, dug = new Uint8Array(2400), taken = new Uint8Array(2400); let bites = 0, lost = 0; for (let c; bites < 2400 && (c = next(plan, dug, taken)) !== undefined; bites++) { bite(plan, dug, taken, c); for (const n of plan.order) if (dug[n] && plan.back[n] >= 0 && !dug[plan.back[n]]) lost++; } const left = plan.order.filter((n) => !dug[n]).length; return need(!lost && !left, `${plan.order.length} squares in ${bites} bites, ${left} left over and ${lost} cut off.`); } },
];
runTests($('tests'), supported ? tests : []);
