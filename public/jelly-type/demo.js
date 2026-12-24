// Words made of jelly. The letters are a grid of points on springs, worked out in plain script, and a shader
// bends the picture of the words to fit and draws it as something you can see through.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { outlines } from '/lib/ink-outline.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('cloth'), page = $('page'), words = $('words'), firm = $('firm'), shake = $('shake');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 456, CELL = 6, STEP = 1 / 240, REST = 22;       // where the controls start, how far apart the points are, one step of time, and seconds until the table's left alone

// #region springs
/** Points on springs, `CELL` px apart. `ink` has a 1 for each square of the grid that has some jelly in it. */
export class Jelly {
  constructor(cols, rows, ink) {
    Object.assign(this, { cols, rows, nx: cols + 1, ny: rows + 1, ink }); const n = this.nx * this.ny; this.u = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.on = new Uint8Array(n); this.pairs = []; const has = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && ink[y * cols + x];
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) { const i = y * this.nx + x; if (has(x, y) || has(x - 1, y) || has(x, y - 1) || has(x - 1, y - 1)) this.on[i] = 1; if (has(x, y) || has(x, y - 1)) this.pairs.push(i, i + 1); if (has(x, y) || has(x - 1, y)) this.pairs.push(i, i + this.nx); }
    this.pairs = new Uint32Array(this.pairs); this.force = new Float32Array(n * 3); this.list = []; for (let i = 0; i < n; i++) if (this.on[i]) this.list.push(i);
  }
  /** One step. Each point's pulled towards the ones next to it, and more gently back to where it belongs. Two points next to
   *  each other don't like to go at different speeds, which takes out the small ripples and leaves the big wobble. */
  step(dt, stiff, home, drag, grip) {
    const { u, v, force: f, pairs, list } = this; f.fill(0); for (let k = 0; k < pairs.length; k += 2) { const a = pairs[k] * 3, b = pairs[k + 1] * 3; for (let c = 0; c < 3; c++) { const d = (u[b + c] - u[a + c]) * stiff + (v[b + c] - v[a + c]) * 24; f[a + c] += d; f[b + c] -= d; } }
    if (grip) for (const [i, w] of grip.points) { f[i * 3] += (grip.x + grip.from[i * 3] - u[i * 3]) * 1500 * w; f[i * 3 + 1] += (grip.y + grip.from[i * 3 + 1] - u[i * 3 + 1]) * 1500 * w; f[i * 3 + 2] += (0.35 - u[i * 3 + 2]) * 500 * w; }
    const keep = Math.exp(-drag * dt); let most = 0; for (const i of list) for (let c = i * 3; c < i * 3 + 3; c++) { v[c] = (v[c] + (f[c] - u[c] * home) * dt) * keep; u[c] += v[c] * dt; const e = Math.abs(v[c]) * (c % 3 === 2 ? 20 : 1) + Math.abs(u[c]) * (c % 3 === 2 ? 60 : 3); if (e > most) most = e; } return most;
  }
}
// #endregion springs

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
vec3 dye(float n) { int i = int(mod(n + 0.5, 6.0)); return i == 0 ? vec3(0.96, 0.10, 0.20) : i == 1 ? vec3(1.0, 0.50, 0.05) : i == 2 ? vec3(0.98, 0.80, 0.08) : i == 3 ? vec3(0.32, 0.78, 0.14) : i == 4 ? vec3(0.12, 0.58, 0.92) : vec3(0.68, 0.20, 0.82); }
`;
// #region bend
// Each square of the grid is drawn where its corners are now, and keeps how far it moved. That says which bit of the words is at a place.
const BEND_VERTEX = `#version 300 es
in vec2 aAt; in vec3 aMove; uniform vec2 uSize; out vec3 vMove; void main() { vMove = aMove; gl_Position = vec4((aAt + aMove.xy) / uSize * 2.0 - 1.0, 0, 1); }`;
const BEND = `#version 300 es
precision highp float; in vec3 vMove; out vec4 outColor; void main() { outColor = vec4(vMove, 1); }`;
class Bend {
  constructor(gl) { this.gl = gl; const p = this.p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, BEND_VERTEX], [gl.FRAGMENT_SHADER, BEND]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); this.size = gl.getUniformLocation(p, 'uSize'); this.vao = gl.createVertexArray(); [this.at, this.move, this.index] = [0, 1, 2].map(() => gl.createBuffer()); gl.bindVertexArray(this.vao); for (const [name, b, n] of [['aAt', this.at, 2], ['aMove', this.move, 3]]) { const l = gl.getAttribLocation(p, name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index); gl.bindVertexArray(null); this.count = 0; }
  set(j) { const gl = this.gl, at = new Float32Array(j.nx * j.ny * 2), tri = []; for (let y = 0; y < j.ny; y++) for (let x = 0; x < j.nx; x++) at.set([x * CELL, y * CELL], (y * j.nx + x) * 2); for (let y = 0; y < j.rows; y++) for (let x = 0; x < j.cols; x++) if (j.ink[y * j.cols + x]) { const i = y * j.nx + x; tri.push(i, i + 1, i + j.nx, i + 1, i + j.nx + 1, i + j.nx); } gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.at); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(tri), gl.STATIC_DRAW); gl.bindVertexArray(null); this.count = tri.length; }
  draw(target, j, W, H) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.move); gl.bufferData(gl.ARRAY_BUFFER, j.u, gl.DYNAMIC_DRAW); gl.uniform2f(this.size, W, H); if (this.count) gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  free() { const gl = this.gl; gl.deleteProgram(this.p); gl.deleteVertexArray(this.vao); for (const b of [this.at, this.move, this.index]) gl.deleteBuffer(b); }
}
// #endregion bend
// How thick the jelly is at each place, and which letter it is.
const THICK = `
uniform sampler2D uBent, uInk, uShapes; uniform vec2 uSize; uniform float uFine;
void main() { vec4 b = texture(uBent, vUv); if (b.w < 0.5) { outColor = vec4(0, 0, 9, 0); return; } vec2 at = vUv - b.xy / uSize; float d = texture(uInk, at).x, k = clamp((0.8 - d) / (15.0 * uFine), 0.0, 1.0), h = sqrt(k * (2.0 - k)); outColor = vec4(h * 27.0 * uFine * max(0.08, 1.0 + b.z), floor(texture(uShapes, at).r * 255.0 + 0.5), d, 1); }`;
const GLOW = COMMON + `uniform sampler2D uThick; void main() { vec4 t = vec4(0); for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) { vec4 s = texture(uThick, vUv + (vec2(x, y) - 1.0) * 0.33 / vec2(textureSize(uThick, 0)) * 7.0); if (s.x > 0.5) t += vec4(dye(s.y), 1) * smoothstep(0.5, 6.0, s.x); } outColor = t / 9.0; }`;
const BLUR = `uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -4; i <= 4; i++) { float k = exp(-float(i * i) / 7.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uThick, uGlow; uniform vec2 uSize; uniform vec3 uCaret;
// A checked tablecloth. Something with straight lines on it shows how much the jelly bends the light.
vec3 cloth(vec2 p) { vec2 g = p / 23.0, w = fwidth(g) + 0.02, f = abs(fract(g) - 0.5), a = smoothstep(0.25 - w, 0.25 + w, f); float weave = 0.965 + 0.035 * sin(p.x * 1.7) * sin(p.y * 1.7); return mix(mix(vec3(0.99, 0.975, 0.95), vec3(0.62, 0.78, 0.92), 0.55 * (a.x + a.y) * 0.5 * 2.0), vec3(0.36, 0.58, 0.82), a.x * a.y * 0.62) * weave; }
float high(vec2 p) { return texture(uThick, p / uSize).x; }
void main() {
  vec2 p = vUv * uSize, L = normalize(vec2(-0.62, -0.78)); vec4 t = texture(uThick, vUv); 
  // The shadow has colour in it, because the light's been through the jelly, and it's bright in the middle, like a lens.
  vec4 g = texture(uGlow, vUv + L * 15.0 / uSize), g2 = texture(uGlow, vUv + L * 8.0 / uSize); vec3 tint = g.rgb / max(g.a, 0.001), c = cloth(p); c *= mix(vec3(1), mix(tint, vec3(0.30), 0.16) * 0.80, min(g.a * 1.05, 1.0) * 0.72); c *= 1.0 - 0.22 * g2.a; c += tint * smoothstep(0.55, 0.95, g.a) * 0.22;
  if (t.w > 0.5 && t.z < 0.9) {
    vec2 e = vec2(1.1, 0); vec2 slope = vec2(high(p + e.xy) - high(p - e.xy), high(p + e.yx) - high(p - e.yx)) / 2.2; vec3 n = normalize(vec3(-slope, 1.0)), body = dye(t.y); float thick = t.x;
    vec3 under = cloth(p - n.xy * thick * 0.95) * (1.0 - 0.12 * smoothstep(4.0, 24.0, thick)); vec3 clear = under * exp(-(1.0 - body) * (0.40 + thick * 0.080));
    // The side away from the lamp is the bright one. The light goes in at the top left and comes out there.
    float through = smoothstep(-0.25, 0.85, dot(n.xy, -L)), rim = pow(1.0 - n.z, 2.5); vec3 j = clear * (0.78 + 0.55 * through) + body * body * (0.10 + 0.34 * through) * smoothstep(1.0, 12.0, thick) + vec3(1.0, 0.95, 0.9) * body * rim * through * 0.35; j *= 1.0 - 0.27 * smoothstep(0.1, 0.9, dot(n.xy, L)) * smoothstep(2.0, 14.0, thick);
    // A window with four panes, and a soft shine from the sky.
    vec3 r = reflect(vec3(0, 0, -1), n); vec2 w = (r.xy - L * 0.62) * mat2(0.80, -0.60, 0.60, 0.80); vec2 q = abs(w); float pane = smoothstep(0.23, 0.19, max(q.x, q.y * 0.8)) * smoothstep(0.010, 0.028, min(q.x, q.y)); j += vec3(1.0, 0.99, 0.97) * pane * 0.85 + vec3(0.75, 0.88, 1.0) * (0.05 + 0.5 * rim) * smoothstep(0.2, -0.8, r.y) * 0.5; j += vec3(1.0, 0.98, 0.95) * smoothstep(0.90, 0.99, dot(r, normalize(vec3(0.55, 0.62, 0.40)))) * 0.30;
    c = mix(c, j, smoothstep(0.75, -0.25, t.z));
  }
  if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.2, uCaret.z * 0.5); c = mix(c, vec3(0.12, 0.14, 0.30), smoothstep(1.0, 0.0, length(max(q, 0.0)))); }
  if (p.y > ${BASE - 10}.0) c *= 1.0 - 0.28 * texture(uPage, (p - vec2(1.5, 5.0)) / uSize).a;
  c *= 1.03 - 0.22 * dot(vUv - vec2(0.3, 0.25), vUv - vec2(0.3, 0.25)); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion look

const INSIDE = `uniform sampler2D uInk; uniform vec2 uSize; void main() { float d = vUv.y * uSize.y < ${BASE - 10}.0 ? texture(uInk, vUv).x : 99.0; outColor = vec4(d < 0.0 ? 1.0 : 0.0, d < 3.0 ? 1.0 : 0.0, 0, 1); }`;
// #region run
let jelly = null, owed = 0, calm = 0, edited = true, hand = null, energy = 1e3, passer = 3;
/** Make the grid for new words. A point that had jelly before keeps the way it was moving, and a new one drops in. */
function plan(sim, k, W, H, still) {
  sim.run(k.inside, k.grid, { uInk: k.ink.map, uSize: [W, H] }); const w = k.grid.w, h = k.grid.h, raw = sim.read(k.grid), grid = new Uint8Array(w * h), cols = Math.ceil(W / CELL), rows = Math.ceil(BASE / CELL), ink = new Uint8Array(cols * rows); for (let i = 0; i < grid.length; i++) { grid[i] = raw[i * 4] > 127 ? 1 : 0; if (raw[i * 4 + 1] > 127) { const y = Math.floor(Math.floor(i / w) / CELL); if (y < rows) ink[y * cols + Math.floor((i % w) / CELL)] = 1; } }
  const old = jelly, got = outlines(grid, w, h), seen = new Map(); let row = []; jelly = new Jelly(cols, rows, ink); for (const i of jelly.list) if (old && old.on[i] && old.nx === jelly.nx) for (let c = i * 3; c < i * 3 + 3; c++) { jelly.u[c] = old.u[c]; jelly.v[c] = old.v[c]; } else if (!still) { jelly.u[i * 3 + 2] = -0.85; jelly.v[i * 3 + 2] = 5; }
  // Colours go from left to right, so they don't depend on which letter was found first. Then they spread a few pixels past the edge.
  for (let i = 0; i < grid.length; i++) { const l = got.labels[i]; if (l) { const s = seen.get(l) ?? [w, h, 0]; s[0] = Math.min(s[0], i % w); s[1] = Math.min(s[1], Math.floor(i / w)); s[2] = Math.max(s[2], Math.floor(i / w)); seen.set(l, s); } } const line = parseFloat(getComputedStyle(words).lineHeight) || 100; row = [...seen].sort((a, b) => Math.floor(((a[1][1] + a[1][2]) / 2 - words.offsetTop) / line) - Math.floor(((b[1][1] + b[1][2]) / 2 - words.offsetTop) / line) || a[1][0] - b[1][0]); const dye = new Map(row.map(([l], i) => [l, i % 6 + 6]));
  let from = new Uint8Array(w * h); for (let i = 0; i < from.length; i++) from[i] = dye.get(got.labels[i]) ?? 0; for (let n = 0; n < 4; n++) { const to = from.slice(); for (let i = w; i < from.length - w; i++) if (!from[i]) to[i] = from[i - 1] || from[i + 1] || from[i - w] || from[i + w]; from = to; }
  const data = new Uint8Array(w * h * 4); for (let i = 0; i < from.length; i++) data[i * 4] = from[i]; const gl = sim.gl; gl.bindTexture(gl.TEXTURE_2D, k.shapes.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data); k.bend.set(jelly); if (hand) hand.grip = null;
}
function jolt(by) { if (!jelly) return; const a = Math.random() * 6.283, x = Math.cos(a) * by, y = Math.sin(a) * by * 0.6; for (const i of jelly.list) { const s = Math.sin((i % jelly.nx) * 0.35 + a * 3); jelly.v[i * 3] += x * (0.7 + 0.5 * s); jelly.v[i * 3 + 1] += y * (0.7 - 0.5 * s); jelly.v[i * 3 + 2] += by * 0.014 * (0.6 + 0.6 * s); } }
const scene = pageScene(canvas, page, {
  name: 'jelly-type', status: $('status'), onPlain: () => { shake.hidden = true; },
  setup({ sim, W, H, w }) {
    const by = Math.min(1.9, w / W), k = { ink: new InkDistance(sim, W, H, 1.5, 9), inside: sim.program(INSIDE), thick: sim.program(THICK), glowp: sim.program(GLOW), blur: sim.program(BLUR), look: sim.program(LOOK), grid: sim.target(Math.round(W), Math.round(H)), shapes: sim.target(Math.round(W), Math.round(H), 'rgba8', 'nearest'), bent: sim.target(Math.round(W), Math.round(H), 'rgba16f', 'nearest'), deep: sim.target(Math.round(W * by), Math.round(H * by), 'rgba16f'), glow: sim.pair(Math.round(W / 4), Math.round(H / 4)), bend: new Bend(sim.gl), finish: new SharpFinish(sim, W, H, w, 1.9) }; edited = true; jelly = null;
    k.free = () => { k.ink.free(); k.finish.free(); k.bend.free(); sim.free(k.grid, k.shapes, k.bent, k.deep, k.glow); for (const p of [k.inside, k.thick, k.glowp, k.blur, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (edited) { edited = false; k.ink.update(tex); plan(sim, k, W, H, still); energy = 1e3; }
    passer -= dt; if (!still && passer < 0 && calm < REST) { passer = 4.5 + Math.random() * 2; jolt(46); }      // someone walks past the table
    const stiff = 900 + 42 * firm.valueAsNumber, home = 34 + 1.5 * firm.valueAsNumber; owed = Math.min(owed + dt, 0.12); if (hand && !hand.grip) hold();
    if (still && !hand) { jelly.u.fill(0); jelly.v.fill(0); energy = 0; } else while (owed >= STEP) { owed -= STEP; energy = jelly.step(STEP, stiff, home * (hand?.grip ? 0.3 : 1), 2.3, hand?.grip); }
    k.bend.draw(k.bent, jelly, W, H); sim.run(k.thick, k.deep, { uBent: k.bent, uInk: k.ink.map, uShapes: k.shapes, uSize, uFine: Math.max(0.35, parseFloat(getComputedStyle(words).fontSize) / 132) });
    sim.run(k.glowp, k.glow.write, { uThick: k.deep }); k.glow.swap(); for (const uStep of [[1.3 / k.glow.w, 0], [0, 1.3 / k.glow.h]]) { sim.run(k.blur, k.glow.write, { uFrom: k.glow.read, uStep }); k.glow.swap(); }
    k.finish.run(k.look, { uPage: tex, uThick: k.deep, uGlow: k.glow.read, uSize, uCaret: caretBox(canvas, words) }, { page: tex, from: BASE - 6 }); return !still && (energy > 1.2 || calm < REST) || !!hand;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
/** Take hold of the jelly near the finger. The further a point is, the less it's held. */
function hold() { const points = [], [x, y] = hand.start; for (const i of jelly.list) { const dx = (i % jelly.nx) * CELL + jelly.u[i * 3] - x, dy = Math.floor(i / jelly.nx) * CELL + jelly.u[i * 3 + 1] - y, w = Math.exp(-(dx * dx + dy * dy) / 700); if (w > 0.04) points.push([i, w]); } hand.grip = { points, x: 0, y: 0, from: jelly.u.slice() }; for (const [i, w] of points) jelly.v[i * 3 + 2] -= 7 * w; pull(); }
function pull() { const g = hand?.grip; if (!g) return; const dx = hand.at[0] - hand.start[0], dy = hand.at[1] - hand.start[1], l = Math.hypot(dx, dy), k = l > 1 ? 84 * (1 - Math.exp(-l / 84)) / l : 1; g.x = dx * k; g.y = dy * k; }
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const p = at(e); hand = { start: p, at: p, grip: null }; wake(); });
addEventListener('pointermove', (e) => {
  if (!hand) return; const p = at(e); if (hand.grip && !hand.grip.points.length && jelly) { const mx = p[0] - hand.at[0], my = p[1] - hand.at[1]; for (const i of jelly.list) { const dx = (i % jelly.nx) * CELL + jelly.u[i * 3] - p[0], dy = Math.floor(i / jelly.nx) * CELL + jelly.u[i * 3 + 1] - p[1], w = Math.exp(-(dx * dx + dy * dy) / 420); if (w > 0.05) { jelly.v[i * 3] += mx * w * 7; jelly.v[i * 3 + 1] += my * w * 7; } } } hand.at = p; pull(); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (hand) { hand = null; wake(); } });
fitType(words, { most: 132, least: 54, room: () => 376, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the table, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (!reduced.matches) jolt(700); wake(); });
// #endregion hand
window.__cloth = { get frames() { return scene.frames; }, get energy() { return energy; }, get points() { return jelly?.list.length; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Jelly goes back to its shape', expect: 'pass', why: "Pull one corner of a small block 40 px in plain script, let go, and run the page's own springs for 8 seconds",
    run: async () => { const j = new Jelly(8, 5, new Uint8Array(40).fill(1)); j.u[0] = 40; let far = 0; for (let i = 0; i < 240 * 8; i++) { j.step(STEP, 2800, 100, 2.3); if (i === 40) far = Math.max(...j.list.map((n) => Math.abs(j.u[n * 3]))); } const left = Math.max(...j.list.map((n) => Math.abs(j.u[n * 3]))); return need(left < 0.05 && far > 0.2, `A sixth of a second after letting go it was still ${far.toFixed(1)} px out, and at the end ${left.toFixed(4)} px.`); } },
  { name: 'A letter can be pulled without its neighbour', expect: 'pass', why: 'Make two blocks with a gap between them, shake one, and see if the other one moves',
    run: async () => { const ink = new Uint8Array(12 * 4); for (let y = 0; y < 4; y++) { ink.fill(1, y * 12, y * 12 + 5); ink.fill(1, y * 12 + 7, y * 12 + 12); } const j = new Jelly(12, 4, ink); j.v[0] = 900; let a = 0, b = 0; for (let i = 0; i < 240; i++) { j.step(STEP, 2800, 100, 2.3); for (const n of j.list) { const v = Math.abs(j.u[n * 3]); if (n % 13 < 6) a = Math.max(a, v); else b = Math.max(b, v); } } return need(a > 1 && b === 0, `The first one moved ${a.toFixed(1)} px, and the other one ${b}.`); } },
];
runTests($('tests'), supported ? tests : []);
