// A river runs down a form and has to go round the words. It never stays put, and everywhere it's been is left on
// the map in the colour of its time, the way Harold Fisk drew the Mississippi in 1944.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
import { Ground, even, wander } from './river.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('map'), page = $('page'), size = $('size'), key = $('key');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const AGE = 6, REST = 60, YEARS = 90;      // seconds of each colour, seconds before it stops, years for each colour
const COLOURS = ['#c9d3a4', '#e59f7c', '#e7cf8d', '#c48fa0', '#9dbdb6', '#d66f4f', '#b9b06b', '#b7a3c6', '#8fb08a', '#efb9a0'];
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

// #region words
/** The boxes the river can't go through: one for each word, from a Range over it, and one for each control. */
function boxes() {
  const o = page.getBoundingClientRect(), out = [], add = (b, x = 0, y = 0) => { if (b.width > 1) out.push([b.left - o.left + x, b.top - o.top + y, b.right - o.left - x, b.bottom - o.top - y]); };
  const walk = document.createTreeWalker($('words'), NodeFilter.SHOW_TEXT), r = document.createRange(); while (walk.nextNode()) for (const m of walk.currentNode.data.matchAll(/\S+/g)) { r.setStart(walk.currentNode, m.index); r.setEnd(walk.currentNode, m.index + m[0].length); for (const b of r.getClientRects()) add(b, 1, b.height * 0.17); }
  for (const e of page.querySelectorAll('.plate')) add(e.getBoundingClientRect()); return out;
}
// #endregion words

// #region look
const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
`;
const RIBBON_V = `#version 300 es
precision highp float; layout(location = 0) in vec4 aIs; uniform vec2 uSize; out vec2 vIs; out vec2 vP;
void main() { vP = aIs.xy; vIs = aIs.zw; gl_Position = vec4(aIs.xy / uSize * 2.0 - 1.0, 0, 1); }`;
// An old course: flat colour with an engraver's pattern in it, and sometimes a line along its banks.
const OLD = `#version 300 es
precision highp float; in vec2 vIs, vP; uniform vec3 uColour; uniform float uLine, uKind, uWide, uLake; out vec4 outColor; ${COMMON}
void main() {
  float off = abs(vIs.x) * uWide * 0.5, px = max(fwidth(off), 0.01), in1 = clamp((uWide * 0.5 - off) / px + 0.5, 0.0, 1.0); if (in1 <= 0.0) discard; vec3 c = uColour; float k = uKind, mark = 0.0;
  if (k < 0.5) mark = smoothstep(0.75, 0.35, length(mod(vP + vec2(2.5 * mod(floor(vP.y / 5.0), 2.0), 0), 5.0) - 2.5)); else if (k < 1.5) mark = smoothstep(0.7, 0.2, abs(mod(vP.x + vP.y, 5.0) - 2.5)); else if (k < 2.5) mark = smoothstep(0.6, 0.2, abs(mod(vP.y, 4.0) - 2.0)) * step(0.35, hash(floor(vec2(vP.x / 7.0 + hash(vec2(floor(vP.y / 4.0), 1)) * 9.0, vP.y / 4.0)))); else if (k < 3.5) mark = smoothstep(0.7, 0.2, abs(mod(vP.x - vP.y * 0.6, 6.0) - 3.0)) * 0.8;
  c *= 1.0 - 0.17 * mark; if (uLake > 0.5) { float ring = abs(mod(uWide * 0.5 - off, 2.6) - 1.3); c = mix(vec3(0.80, 0.89, 0.89), vec3(0.36, 0.55, 0.62), smoothstep(0.9, 0.3, ring) * 0.55); }
  float line = smoothstep(1.35, 0.35, uWide * 0.5 - off) * uLine; c = mix(c, c * vec3(0.42, 0.36, 0.34), line); outColor = vec4(c, 1) * in1;
}`;
// The river as it is now, with lines following its banks, closer together near the edge.
const NOW = `#version 300 es
precision highp float; in vec2 vIs, vP; uniform float uWide, uClock, uGrown; out vec4 outColor; ${COMMON}
void main() {
  if (vIs.y > uGrown) discard; float off = abs(vIs.x) * uWide * 0.5, px = max(fwidth(off), 0.01), out1 = uWide * 0.5 + 1.6, in1 = clamp((out1 - off) / px + 0.5, 0.0, 1.0); if (in1 <= 0.0) discard; float d = uWide * 0.5 - off;
  float run = noise(vec2(vIs.y * 0.045 - uClock * 1.3, vIs.x * 2.6)), glint = smoothstep(0.62, 0.86, run) * smoothstep(1.0, 4.0, d); vec3 c = mix(vec3(0.62, 0.79, 0.83), vec3(0.90, 0.95, 0.94), smoothstep(0.0, uWide * 0.42, d)); c = mix(c, vec3(1), glint * 0.75); float ring = sqrt(max(d, 0.0)) * 2.0; c = mix(c, vec3(0.22, 0.42, 0.52), smoothstep(0.22, 0.05, abs(fract(ring) - 0.5)) * 0.5 * smoothstep(uWide * 0.36, 1.0, d));
  c = mix(c, vec3(0.12, 0.17, 0.21), smoothstep(0.7, -0.3, d)); outColor = vec4(c, 1) * in1;
}`;
const LAND = COMMON + `
uniform sampler2D uMap, uPage; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; vec4 m = texture(uMap, vUv); float hill = fbm(p * 0.0085 + 3.0) * 9.0, w = fwidth(hill), up = smoothstep(1.0, 0.0, abs(fract(hill) - 0.5) / w / 0.75); vec3 paper = mix(vec3(0.955, 0.918, 0.820), vec3(0.905, 0.855, 0.735), fbm(p * 0.012)), c = mix(paper, vec3(0.62, 0.47, 0.32), up * 0.34);
  vec2 g = abs(fract(p / 86.0) - 0.5) * 86.0; c = mix(c, vec3(0.45, 0.36, 0.28), smoothstep(43.0 - 0.7, 43.0, max(g.x, g.y)) * 0.0); c = mix(c, m.rgb / max(m.a, 0.001), m.a * 0.96); outColor = vec4(c, 1);
}`;
const PRINT = COMMON + `
uniform sampler2D uLand, uPage; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; vec3 c = texture(uLand, vUv).rgb; vec4 t = texture(uPage, vUv); float halo = 0.0; for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; halo = max(halo, texture(uPage, vUv + vec2(cos(a), sin(a)) * 2.6 / uSize).a); } c = mix(c, vec3(0.965, 0.93, 0.845), halo * 0.75); c = c * (1.0 - t.a) + t.rgb;
  float fold = min(abs(p.x - uSize.x * 0.5), abs(p.y - uSize.y * 0.5)); c *= 1.0 - 0.07 * exp(-fold * 0.5) + 0.035 * exp(-abs(fold - 3.0)); c *= 0.955 + 0.07 * noise(p * 1.7) * noise(p * 0.6 + 9.0) + 0.02 * hash(p); vec2 e = min(p, uSize - p); float k = min(e.x, e.y); c = mix(c, c * vec3(0.90, 0.82, 0.70), exp(-k * 0.05) * 0.7); c = mix(c, vec3(0.20, 0.15, 0.12), smoothstep(0.7, 0.2, abs(k - 10.0)) * 0.8 + smoothstep(0.5, 0.1, abs(k - 13.0)) * 0.6); outColor = vec4(c, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, steps = 0, owed = 0, line = null, ground = null, dirty = true, fresh = true, age = 0, aged = 0, grown = 1e5, pull = null, jumps = 0, cut = 0;
const width = () => size.valueAsNumber, colour = () => COLOURS[age % COLOURS.length];
function program(gl, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, RIBBON_V], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
/** Two points for every one, on the curve through them, so that the banks don't show corners. */
function smooth(p) { const out = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; out.push(b, [0, 1].map((j) => (9 * (b[j] + c[j]) - a[j] - d[j]) / 16)); } out.push(p.at(-1)); return out; }
/** Draw a line as a ribbon. Each point gives two corners, one on each bank. */
function ribbon(gl, k, prog, to, path, wide, use) {
  path = smooth(path);
  const n = path.length, v = new Float32Array(n * 8), half = wide / 2 + 2; let s = 0; for (let i = 0; i < n; i++) { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], [x, y] = path[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ox = -dy / l * half, oy = dx / l * half, e = half / (wide / 2); if (i) s += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]); v.set([x + ox, y + oy, e, s, x - ox, y - oy, -e, s], i * 8); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo); gl.viewport(0, 0, to.w, to.h); gl.useProgram(prog.p); gl.bindVertexArray(k.vao); gl.bindBuffer(gl.ARRAY_BUFFER, k.buffer); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STREAM_DRAW);
  for (const [name, value] of Object.entries({ uSize: k.size, uWide: wide, ...use })) { const at = prog.at(name); if (at === null) continue; if (typeof value === 'number') gl.uniform1f(at, value); else gl[`uniform${value.length}fv`](at, value); }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const scene = pageScene(canvas, page, {
  name: 'old-rivers', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, by = Math.min(1, 2.2 * W / w), k = { size: [W, H], old: program(gl, OLD), now: program(gl, NOW), land: sim.program(LAND), print: sim.program(PRINT), map: sim.target(Math.round(w * by), Math.round(h * by), 'rgba8'), view: sim.target(Math.round(w * by), Math.round(h * by), 'rgba8'), vao: gl.createVertexArray(), buffer: gl.createBuffer() };
    gl.bindVertexArray(k.vao); gl.bindBuffer(gl.ARRAY_BUFFER, k.buffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    k.free = () => { sim.free(k.map, k.view); for (const n of ['old', 'now', 'land', 'print']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.vao); gl.deleteBuffer(k.buffer); }; fresh = dirty = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const gl = sim.gl, wide = width(), paint = (path, more) => ribbon(gl, k, k.old, k.map, path, wide + 1, { uColour: rgb(colour()), uKind: age % 5, uLine: 0, uLake: 0, ...more });
    if (fresh) { gl.bindFramebuffer(gl.FRAMEBUFFER, k.map.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); line = null; steps = 0; aged = 0; dirty = true; }
    // Words have moved. If one has landed on the river, the river leaves its bed and finds another.
    if (dirty) { ground = new Ground(W, H, boxes()); dirty = false; if (!line || line.some(([x, y]) => y > 0 && y < H && ground.far(x, y) < -2)) { if (line) { paint(line, { uLine: 1 }); nextAge(); jumps++; } line = even(ground.route(wide, fresh ? 1 : jumps + 2), wide * 0.55); grown = fresh ? 1e5 : 0; } fresh = false; }
    clock += dt; calm += dt; grown += dt * 900; aged += dt * (steps < 1500 ? 4 : 1);
    // It starts in a hurry, then slows down. The number of steps depends on the time that's gone by, not on the frames.
    if (calm < REST && !reduced.matches || steps < 1500 && reduced.matches) owed += reduced.matches ? 1500 : dt * (steps < 1500 ? 420 : 70); owed = Math.min(owed, reduced.matches ? 1500 : 45);
    for (; owed >= 1; owed--) { const next = wander(line, ground, wide, 0.05, pull, steps); line = next.line; steps++; for (const loop of next.loops) { paint(loop, { uLake: 1, uLine: 1 }); cut++; } if (steps % 3 === 0) paint(line, { uLine: steps % 24 === 0 ? 1 : 0 }); if (reduced.matches ? steps % 170 === 0 : aged > AGE) { paint(line, { uLine: 1 }); nextAge(); } }
    sim.run(k.land, k.view, { uMap: k.map, uSize: k.size }); ribbon(gl, k, k.now, k.view, line, wide, { uClock: clock, uGrown: grown });
    sim.run(k.print, null, { uLand: k.view, uPage: tex, uSize: k.size });
    return grown < 3000 || !reduced.matches && calm < REST;
  },
});
/** A new colour, and a new entry in the key. */
function nextAge() { aged = 0; age++; const li = document.createElement('li'); li.style.setProperty('--ink', colour()); li.textContent = 1100 + age * YEARS; key.append(li); while (key.children.length > 5) key.firstElementChild.remove(); }
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
dragDraws(canvas, (at) => !at.closest('h2, .plate'));
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.plate')) pull = at(e); wake(); });
addEventListener('pointermove', (e) => { if (pull) { pull = at(e); wake(); } }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { pull = null; });
page.addEventListener('input', () => { dirty = true; wake(); });
page.addEventListener('submit', (e) => { e.preventDefault(); fresh = true; age = 0; key.replaceChildren(); age = -1; nextAge(); wake(); });
document.fonts.ready.then(() => { dirty = true; wake(); });
// #endregion hand
window.__river = { get frames() { return scene.frames; }, get steps() { return steps; }, get jumps() { return jumps; }, get cut() { return cut; }, get age() { return age; }, get line() { return line; }, set calm(v) { calm = v; }, boxes };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A Range gives a box for each word', expect: 'pass', why: 'Put three words on two lines in a drawable element, make a Range over each word, and read its box',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;font:700 24px/35px system-ui;white-space:pre">One two\nthree</div>', 240, 70), t = f.el.firstChild, r = document.createRange(), got = [...t.data.matchAll(/\S+/g)].map((m) => { r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); return r.getBoundingClientRect(); }); return need(got.length === 3 && got[1].left > got[0].right && got[2].top > got[0].top, `${got.length} boxes. The widths are ${got.map((b) => b.width.toFixed(0)).join(', ')} pixels, and the third is one line down.`); } },
  { name: 'The river never goes through a word', expect: 'pass', why: 'Run the river for 1,500 steps past three boxes, in plain script, and look for points inside them',
    run: async () => { const g = new Ground(400, 500, [[30, 60, 220, 110], [180, 200, 370, 250], [30, 340, 220, 390]]); let line = even(g.route(15), 8), cuts = 0, inside = 0, long = 0; for (let s = 0; s < 1500; s++) { const r = wander(line, g, 15, 0.05, null, s); line = r.line; cuts += r.loops.length; inside += line.filter(([x, y]) => g.far(x, y) < 0).length; if (s % 250 === 0) await tick(); } for (let i = 1; i < line.length; i++) long += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return need(inside === 0 && long > 640, `No points were inside a word. It cut off ${cuts} loops, and it's now ${(long / 580).toFixed(1)} times as long as a straight line.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Rivers move</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Rivers stay'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
