// Fireworks that burst into live text. Each letter is a shell, and each spark flies to its own place in the letter.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SparkQuads } from '/lib/spark-quads.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { outlines } from '/lib/ink-outline.js';
import { caretBox } from '/lib/caret-box.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('night'), page = $('page'), words = $('words'), extra = $('extra'), big = $('big');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 496, SHORE = 432, REST = 45, LETTERS = 48, ROUND = 10, EACH = 420, MOST = 11000;      // where the controls and the water start, and how many of everything

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region sparks
const SPARK_VERTEX = `#version 300 es
precision highp float; precision highp int;
in vec4 aSpark; uniform vec4 uShell[${LETTERS}], uRound[${ROUND}]; uniform vec2 uSize; uniform float uClock, uScale, uGain; out vec3 vColour;
vec3 dye(float n) { int i = int(mod(n, 6.0)); return i == 0 ? vec3(1.0, 0.62, 0.16) : i == 1 ? vec3(1.0, 0.20, 0.34) : i == 2 ? vec3(0.28, 0.62, 1.0) : i == 3 ? vec3(0.30, 1.0, 0.48) : i == 4 ? vec3(0.82, 0.36, 1.0) : vec3(1.0, 0.92, 0.70); }
void main() {
  float id = aSpark.z, r = aSpark.w, t, out1, light; vec2 p; vec3 c;
  if (id < 1000.0) {
    // A spark of a letter. x and y are the place it's going to.
    vec4 s = uShell[int(id)]; t = s.z; out1 = max(s.w, 0.0); p = mix(s.xy, aSpark.xy, 1.0 - exp(-t * (3.4 + 1.6 * r))); p.y += 26.0 * out1 * out1 * (0.5 + r) + 2.2 * sin(uClock * 1.7 + r * 40.0) * min(t, 1.0); p.x += (r - 0.5) * 24.0 * out1 + sin(uClock * 1.3 + r * 70.0) * 0.7;
    // While they wait, one in five keeps dripping glitter.
    float drip = r < 0.22 ? fract(t * 0.42 + r * 37.0) : 0.0, wet = r < 0.22 ? smoothstep(1.2, 2.0, t) : 0.0; p.y += wet * drip * drip * 58.0;
    float twinkle = 0.72 + 0.28 * sin(uClock * (7.0 + 9.0 * r) + r * 90.0); light = step(0.0001, t) * twinkle * (1.0 - wet * drip) * (1.0 + 2.2 * exp(-t * 2.6)) * smoothstep(1.7 + r, 0.2 + r * 0.8, out1); c = mix(dye(id), vec3(1.0, 0.95, 0.85), 0.16 + 0.75 * exp(-t * 3.0)); c = mix(c, vec3(1.0, 0.55, 0.2), min(out1, 1.0) * 0.5);
  } else {
    // A spark of a round one. x and y are the way it flies.
    vec4 s = uRound[int(id - 1000.0)]; t = s.z; float far = 150.0 * (0.75 + 0.5 * fract(s.w * 7.13)); p = s.xy + aSpark.xy * far * (1.0 - exp(-t * 2.3)) * (0.93 + 0.14 * r); p.y += 17.0 * t * t; light = step(0.0001, t) * smoothstep(2.6, 0.7, t + r * 0.7) * (1.5 + 2.0 * exp(-t * 3.0)); c = mix(dye(floor(s.w * 97.0)), vec3(1.0, 0.95, 0.85), 0.8 * exp(-t * 3.5)); c = mix(c, vec3(1.0, 0.6, 0.25), smoothstep(1.0, 2.4, t) * 0.7);
  }
  vColour = c * light * uGain; vec2 q = p / uSize * 2.0 - 1.0; gl_Position = light > 0.001 ? vec4(q, 0, 1) : vec4(9, 9, 9, 1); gl_PointSize = (1.7 + 1.3 * r) * uScale;
}`;
const SPARK = `#version 300 es
precision highp float; in vec3 vColour; out vec4 outColor; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float k = max(0.0, 1.0 - dot(q, q)); outColor = vec4(vColour * k * k, 0); }`;
class Sparks {
  constructor(gl) { this.gl = gl; const p = this.p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, SPARK_VERTEX], [gl.FRAGMENT_SHADER, SPARK]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); this.at = {}; for (const n of ['uShell', 'uRound', 'uSize', 'uClock', 'uScale', 'uGain']) this.at[n] = gl.getUniformLocation(p, n); this.vao = gl.createVertexArray(); this.buffer = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); const l = gl.getAttribLocation(p, 'aSpark'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); this.count = 0; }
  set(data) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); this.count = data.length / 4; }
  draw(target, shells, rounds, W, H, clock, gain) { const { gl, at } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h); gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.uniform4fv(at.uShell, shells); gl.uniform4fv(at.uRound, rounds); gl.uniform2f(at.uSize, W, H); gl.uniform1f(at.uClock, clock); gl.uniform1f(at.uScale, target.w / W); gl.uniform1f(at.uGain, gain); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, this.count); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  free() { this.gl.deleteProgram(this.p); this.gl.deleteVertexArray(this.vao); this.gl.deleteBuffer(this.buffer); }
}
// #endregion sparks

const FADE = `uniform sampler2D uOld; uniform float uKeep; void main() { outColor = max(texture(uOld, vUv) * uKeep - 0.0004, 0.0); }`;
const SHRINK = `uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec3 s = vec3(0); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += min(texture(uFrom, vUv + (vec2(x, y) - 1.5) * 0.25 * uStep).rgb, 4.0); outColor = vec4(s / 16.0, 1); }`;
const BLUR = `uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 11.0); s += min(texture(uFrom, vUv + uStep * float(i)).rgb, 3.0) * k; w += k; } outColor = vec4(s / w, 1); }`;
// The sky and the city, drawn once. The alpha says how much of the city is there.
const CITY = COMMON + `
uniform vec2 uSize; void main() {
  vec2 p = vUv * uSize; float y = min(p.y, 2.0 * ${SHORE}.0 - p.y); vec3 c = mix(vec3(0.008, 0.012, 0.040), vec3(0.060, 0.050, 0.110), smoothstep(0.0, ${SHORE}.0, y)); vec2 g = p / 11.0, i = floor(g); float r = hash(i); if (r > 0.86 && p.y < 330.0) c += vec3(0.55, 0.62, 0.8) * smoothstep(0.9, 0.2, length((fract(g) - 0.2 - 0.6 * vec2(hash(i + 3.0), hash(i + 7.0))) * 11.0)) * (r - 0.86) * 5.0;
  float city = 0.0; for (int k = 0; k < 3; k++) {
    float n = float(k), wide = 34.0 - 7.0 * n, x = p.x + n * 13.0, b = floor(x / wide), tall = (22.0 + 74.0 * hash(vec2(b, n + 1.0)) * hash(vec2(b, n + 5.0))) * (1.15 - 0.26 * n) + 6.0, f = x - b * wide, inset = 2.0 * hash(vec2(b, 9.0)); float top = ${SHORE}.0 - tall - (hash(vec2(b, 12.0)) > 0.7 && abs(f - wide * 0.5) < 0.8 ? 14.0 : 0.0); if (y < top || f < inset || f > wide - inset) continue;
    c = mix(vec3(0.030, 0.034, 0.070), vec3(0.010, 0.011, 0.024), n / 2.0); vec2 w = vec2(f, ${SHORE}.0 - y) / vec2(4.2, 5.2), wi = floor(w), wf = fract(w); if (wf.x > 0.3 && wf.x < 0.78 && wf.y > 0.3 && wf.y < 0.72 && y > top + 4.0 && ${SHORE}.0 - y < tall && hash(wi + vec2(b * 31.0, n * 7.0)) > 0.68) c += mix(vec3(1.0, 0.70, 0.34), vec3(0.7, 0.85, 1.0), step(0.86, hash(wi + b))) * (0.24 + 0.36 * hash(wi + 3.0)); city = 1.0; }
  outColor = vec4(c, city);
}`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uInk, uFire, uGlow, uCity; uniform vec2 uSize; uniform vec3 uCaret; uniform float uClock, uShow;
vec3 fire(vec2 uv) { return texture(uFire, uv).rgb; }
vec3 air(vec2 p) { vec2 uv = p / uSize; vec4 city = texture(uCity, uv); vec3 glow = texture(uGlow, uv).rgb; float smoke = fbm(p * vec2(0.011, 0.016) + vec2(-uClock * 0.05, uClock * 0.03)); return city.rgb * (1.0 + 0.6 * glow * city.a) + (glow * (0.75 + 1.7 * smoothstep(0.35, 0.75, smoke)) + fire(uv)) * (1.0 - city.a * 0.92); }
void main() {
  vec2 p = vUv * uSize; vec3 c;
  if (p.y < ${SHORE}.0) {
    c = air(p); if (uShow > 0.0) { float d = texture(uInk, vUv).x; c += vec3(0.42, 0.50, 0.85) * smoothstep(1.1, 0.3, abs(d)) * 0.34 * uShow; }
    if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.0, uCaret.z * 0.5); c += vec3(1.0, 0.85, 0.6) * smoothstep(1.2, 0.0, length(max(q, 0.0))); }
  } else {
    // The river. It looks up at the sky, and the waves are longer the nearer they are to you.
    float far = p.y - ${SHORE}.0, near = 1.0 + far * 0.05; vec2 w = vec2(p.x / (26.0 * near), far / (2.2 * near)); float a = noise(w * vec2(1.0, 1.0) + vec2(uClock * 0.35, -uClock * 0.9)) - 0.5, b = noise(w * vec2(2.3, 1.8) + vec2(-uClock * 0.5, -uClock * 1.3) + 40.0) - 0.5; vec2 q = vec2(p.x + (a * 9.0 + b * 7.0) * near * 0.7, ${SHORE}.0 - far * 2.3 - (a + b) * 16.0 * near); vec3 up = air(clamp(q, vec2(1), uSize)); up += air(clamp(q + vec2(0, -9.0 * near), vec2(1), uSize)); c = up * 0.5 * vec3(0.86, 0.94, 1.12) * (0.88 - 0.25 * a) + vec3(0.004, 0.007, 0.016); c *= smoothstep(-1.0, 2.0, far) * 0.6 + 0.4;
  }
  if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.45 * texture(uPage, (p - vec2(0, 4.0)) / uSize).a;
  c *= 1.0 - 0.25 * dot(vUv - 0.5, vUv - 0.5) * 1.8; c = c / (1.0 + max(c - 0.7, 0.0) * 0.55); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 140.0, 1);
}`;
// #endregion look

const INSIDE = `uniform sampler2D uInk; uniform vec2 uSize; void main() { outColor = vec4(texture(uInk, vUv).x < 0.0 && vUv.y * uSize.y < ${SHORE - 20}.0 ? 1.0 : 0.0); }`;
// #region aim
/** A place for each spark: [x, y, letter, a random number]. Six out of ten go on the outline of a letter. */
export function aim(grid, w, h, most, random = Math.random) {
  const got = outlines(grid, w, h), n = Math.min(got.sizes.length - 1, LETTERS), out = [], ink = new Float64Array(n + 1), edge = got.loops.filter((o) => o.label <= n), whole = got.sizes.slice(1, n + 1).reduce((a, b) => a + b, 0), round = edge.reduce((a, o) => a + o.length, 0), at = Array.from({ length: n + 1 }, () => [0, 0, 0]);
  const want = Math.min(most, round * 1.1 + whole * 0.10), gap = round / (want * 0.6 || 1), keep = want * 0.4 / (whole || 1); for (const o of edge) { let far = random() * gap; for (let i = 1; i < o.points.length; i++) { const [x0, y0] = o.points[i - 1], [x1, y1] = o.points[i], l = Math.hypot(x1 - x0, y1 - y0); while (far < l) { out.push([x0 + (x1 - x0) * far / l, y0 + (y1 - y0) * far / l, o.label - 1, random()]); far += gap * (0.6 + 0.8 * random()); } far -= l; } }
  for (let i = 0; i < grid.length; i++) { const l = got.labels[i]; if (!l || l > n) continue; const x = i % w, y = Math.floor(i / w), a = at[l]; a[0] += x; a[1] += y; a[2]++; ink[l]++; if (random() < keep) out.push([x + random(), y + random(), l - 1, random()]); }
  return { sparks: out, letters: at.slice(1).map(([x, y, k]) => ({ x: x / (k || 1), y: y / (k || 1) })) };
}
// #endregion aim

// #region show
let clock = 0, calm = 0, edited = true, typing = 0, letters = [], rounds = [], next = 1.5, show = null, lines = [];
/** The letters go up one after another, from left to right. When the last one's been up for a while, they all go out. */
function plan(now, fresh) { const by = Math.min(0.36, 5 / Math.max(letters.length, 1)); letters.forEach((l, i) => { if (l.at == null || fresh) l.at = now + 0.9 + (fresh ? i * by : 0); }); show = { end: Math.max(...letters.map((l) => l.at), now) + 5.5 }; }
function sort(list) { const line = parseFloat(getComputedStyle(words).lineHeight) || 100, row = (l) => Math.floor((l.y - words.offsetTop) / line), order = list.map((l, i) => ({ ...l, i })).sort((a, b) => row(a) - row(b) || a.x - b.x); return order; }
function boom(x, y, wait = 0.8) { if (rounds.length >= ROUND) return; const used = new Set(rounds.map((r) => r.slot)); let slot = 0; while (used.has(slot)) slot++; rounds.push({ x, y, at: clock + wait, wait, slot, dye: 0.01 + Math.random() * 0.98 }); }
// #endregion show

// #region run
const scene = pageScene(canvas, page, {
  name: 'firework-type', status: $('status'), onPlain: () => { big.hidden = true; },
  setup({ sim, W, H, w }) {
    const by = Math.min(1.9, w / W), k = { ink: new InkDistance(sim, W, H, 1.5, 0), inside: sim.program(INSIDE), fade: sim.program(FADE), blur: sim.program(BLUR), shrink: sim.program(SHRINK), look: sim.program(LOOK), grid: sim.target(Math.round(W), Math.round(H)), fire: sim.pair(Math.round(W * by), Math.round(H * by), 'rgba16f'), glow: sim.pair(Math.round(W / 5), Math.round(H / 5), 'rgba16f'), city: sim.target(Math.round(W * by), Math.round(H * by)), sparks: new Sparks(sim.gl), quads: new SparkQuads(sim, 40), finish: new SharpFinish(sim, W, H, w, 1.9) };
    const once = sim.program(CITY); sim.run(once, k.city, { uSize: [W, H] }); sim.gl.deleteProgram(once.p); edited = true; letters = []; show = null;
    k.free = () => { k.ink.free(); k.finish.free(); k.quads.free(); k.sparks.free(); sim.free(k.grid, k.fire, k.glow, k.city); for (const p of [k.inside, k.fade, k.blur, k.shrink, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; typing = Math.max(0, typing - dt * 0.35); clock += still ? 0 : dt;
    if (edited) {
      edited = false; k.ink.update(tex); sim.run(k.inside, k.grid, { uInk: k.ink.map, uSize }); const w = k.grid.w, raw = sim.read(k.grid), grid = new Uint8Array(w * k.grid.h); for (let i = 0; i < grid.length; i++) grid[i] = raw[i * 4] > 127 ? 1 : 0;
      const got = aim(grid, w, k.grid.h, MOST), order = sort(got.letters), slot = []; order.forEach((l, i) => { slot[l.i] = i; }); const data = got.sparks.map((s) => [s[0], s[1], slot[s[2]], s[3]]); for (let r = 0; r < ROUND; r++) for (let i = 0; i < EACH; i++) { const z = Math.random() * 2 - 1, a = Math.random() * 6.283, l = Math.sqrt(1 - z * z); data.push([Math.cos(a) * l, Math.sin(a) * l, 1000 + r, Math.random()]); } k.sparks.set(new Float32Array(data.flat()));
      // A letter that's up already stays up, and a new one gets its own rocket.
      const old = letters, first = !show; letters = order.map((l, i) => ({ x: l.x, y: l.y, at: old[i]?.at })); if (letters.length) plan(clock, first); if (still) for (const l of letters) l.at = clock - 3;
    }
    const by = letters.length ? Math.min(0.1, 1.5 / letters.length) : 0; if (show && clock > show.end + letters.length * by + 2.6 && !still) plan(clock, true);
    if (!still && calm < REST && clock > next) { next = clock + 5.5 - 0.048 * extra.valueAsNumber + Math.random() * 1.2; if (extra.valueAsNumber > 2) boom(30 + Math.random() * (W - 60), 50 + Math.random() * 230); }
    const shells = new Float32Array(LETTERS * 4), round = new Float32Array(ROUND * 4), trails = []; const rocket = (x, y, t, wait, b) => { if (t >= 0 || t < -wait) return; const k0 = 1 + t / wait, k1 = Math.max(0, k0 - 0.05), at = (k) => [x + (1 - k) * (x > W / 2 ? -14 : 14) + Math.sin(k * 26) * 1.2, SHORE - 6 - (SHORE - 6 - y) * (1 - (1 - k) * (1 - k))]; trails.push([...at(k1), ...at(k0), 1.3, 1.5 * b, 0.95 * b, 0.5 * b]); };
    letters.forEach((l, i) => { if (i >= LETTERS) return; const t = clock - l.at; shells.set([l.x, l.y, Math.max(0, t), still ? 0 : clock - show.end - i * by], i * 4); if (!still) rocket(l.x, l.y, t, 0.85, 1); }); rounds = rounds.filter((r) => clock - r.at < 2.8); for (const r of rounds) { round.set([r.x, r.y, Math.max(0, clock - r.at), r.dye], r.slot * 4); rocket(r.x, r.y, clock - r.at, r.wait, 0.8); }
    // The light from each frame is added on, and what was there gets dimmer by how much time has gone by.
    const step = still ? 1 : Math.min(dt, 0.12), keep = still ? 0 : Math.exp(-step * 4.2), gain = (1 - keep) * 2.3; sim.run(k.fade, k.fire.write, { uOld: k.fire.read, uKeep: keep }); k.fire.swap(); if (gain > 0) { k.sparks.draw(k.fire.read, shells, round, W, H, clock, gain); k.quads.draw(k.fire.read, trails.map((l) => [...l.slice(0, 5), ...l.slice(5).map((v) => v * Math.min(1, gain * 3))]), W, H); }
    sim.run(k.shrink, k.glow.write, { uFrom: k.fire.read, uStep: [1 / k.glow.w, 1 / k.glow.h] }); k.glow.swap(); for (const far of [1, 2.2]) for (const uStep of [[far / k.glow.w, 0], [0, far / k.glow.h]]) { sim.run(k.blur, k.glow.write, { uFrom: k.glow.read, uStep }); k.glow.swap(); }
    k.finish.run(k.look, { uPage: tex, uInk: k.ink.map, uFire: k.fire.read, uGlow: k.glow.read, uCity: k.city, uSize, uCaret: caretBox(canvas, words), uClock: clock, uShow: document.activeElement === words ? 1 : Math.min(1, typing) }, { page: tex, from: BASE - 4 });
    // It only stops while the words are up, so that they can still be read.
    const up = letters.every((l) => clock - l.at > 1.6) && (!show || clock < show.end) && !rounds.length; return !still && !(calm > REST && up);
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
canvas.addEventListener('click', (e) => { if (e.target.closest?.('label, button, h2')) return; const r = canvas.getBoundingClientRect(), y = e.clientY - r.top; if (y < SHORE - 60 && !reduced.matches) { boom(e.clientX - r.left, y, 0.55); wake(); } });
fitType(words, { most: 128, least: 50, room: () => 318, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the sky, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) { edited = true; typing = 1; } wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (!reduced.matches) for (let i = 0; i < 5; i++) boom(50 + Math.random() * (canvas.clientWidth - 100), 60 + Math.random() * 200, 0.7 + i * 0.42); wake(); });
// #endregion hand
window.__night = { get frames() { return scene.frames; }, get letters() { return letters.length; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Every spark lands in its own letter', expect: 'pass', why: 'Aim sparks at two bars that are 30 apart, and see where they all end up',
    run: async () => { const g = new Uint8Array(100 * 60); for (let y = 10; y < 50; y++) { g.fill(1, y * 100 + 10, y * 100 + 30); g.fill(1, y * 100 + 60, y * 100 + 85); } const got = aim(g, 100, 60, 4000), bad = got.sparks.filter((s) => s[2] ? s[0] < 59 || s[0] > 86 : s[0] < 9 || s[0] > 31).length; return need(got.letters.length === 2 && got.sparks.length > 100 && !bad, `${got.sparks.length} sparks for two shapes, and ${bad} of them went to the wrong one.`); } },
  { name: 'More sparks go on the edge than in the middle', expect: 'pass', why: 'Draw a big letter, aim at it, and count the sparks that are close to its outline',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:120px;height:120px;color:#fff;text-align:center;font:900 120px/120px system-ui,sans-serif">H</div>', 120, 120), im = pixels(f), s = im.width / 120, g = new Uint8Array(120 * 120); for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) g[y * 120 + x] = im.data[(Math.floor((y + 0.5) * s) * im.width + Math.floor((x + 0.5) * s)) * 4 + 3] > 127 ? 1 : 0; const got = aim(g, 120, 120, 4000), at = (x, y) => g[Math.floor(y) * 120 + Math.floor(x)], near = got.sparks.filter(([x, y]) => ![[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].every(([a, b]) => at(x + a, y + b))).length / got.sparks.length; return need(near > 0.55, `${(near * 100).toFixed(0)}% of ${got.sparks.length} sparks are within 2.5 px of the edge.`); } },
];
runTests($('tests'), supported ? tests : []);
