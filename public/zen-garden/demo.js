// A dry garden. The page's ink is stone, and the gravel is raked round it: rings that follow the letters, and
// straight lines in the open. The rings are the lines where the distance to the nearest letter is the same.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('garden'), page = $('page'), sun = $('sun'), blossom = $('blossom');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TINES = 5, GROOVE = 8.5, PETALS = 90;                 // teeth on your rake, CSS pixels from one groove to the next, and petals on the tree

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// One groove: a round bottom and a sharp ridge, the way gravel falls off a tooth.
float groove(float x) { float f = abs(fract(x) - 0.5) * 2.0; return f * f * (1.6 - 0.6 * f); }
`;
// #region rake
// The gravel's height. The gardener goes from left to right and leaves this pattern behind.
const RAKE = COMMON + `
uniform sampler2D uSand, uInk; uniform vec2 uSize; uniform float uFrom, uTo, uRings;
void main() {
  vec2 p = vUv * uSize; vec4 was = texture(uSand, vUv); float edge = p.x + 26.0 * (noise(p * 0.02) - 0.5) + 10.0 * sin(p.y * 0.05); if (edge < uFrom || edge > uTo) { outColor = was; return; }
  float d = texture(uInk, vUv).x + 1.4 * (noise(p * 0.045) - 0.5), ring = uRings * ${GROOVE.toFixed(1)}, h;
  if (d < ring) h = groove(d / ${GROOVE.toFixed(1)});                                                          // rings round the stones
  else h = groove((p.y + 2.2 * (noise(p * vec2(0.011, 0.03) + 5.0) - 0.5)) / ${GROOVE.toFixed(1)}) * smoothstep(0.0, 2.0, d - ring);      // straight lines everywhere else
  outColor = vec4(h, 0, 0, 1);
}`;
// Your rake: five teeth across the way you're pulling it. It can't go through a stone.
const PULL = COMMON + `
uniform sampler2D uSand, uInk; uniform vec2 uSize; uniform vec4 uPull; uniform vec2 uWay;
void main() {
  vec2 p = vUv * uSize, a = uPull.xy, b = uPull.zw, ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0); vec2 q = p - (a + ab * t); float half1 = ${(TINES / 2).toFixed(1)} * ${GROOVE.toFixed(1)}, across = dot(q, vec2(-uWay.y, uWay.x)), along = abs(dot(q, uWay));
  float in1 = smoothstep(half1 + 2.0, half1 - 1.0, abs(across)) * smoothstep(3.0, 0.5, along) * smoothstep(1.0, 4.0, texture(uInk, vUv).x); vec4 was = texture(uSand, vUv);
  float h = groove(across / ${GROOVE.toFixed(1)}) + 0.35 * smoothstep(3.0, 0.0, abs(abs(across) - half1)); outColor = vec4(mix(was.x, h, in1), 0, 0, 1);
}`;
// #endregion rake

// #region look
const LOOK = COMMON + `
uniform sampler2D uSand, uInk, uPage; uniform vec2 uSize; uniform vec3 uSun; uniform vec3 uWarm;
// The height of everything, in CSS pixels. Stones are domes that get steeper towards their edge.
float stone(vec2 p, out float d) { vec4 i = texture(uInk, p / uSize); d = i.x; float in1 = clamp(-d, 0.0, 11.0) / 11.0; return d < 0.0 ? (1.0 - (1.0 - in1) * (1.0 - in1)) * 12.0 + 2.2 + 1.6 * noise(p * 0.21) + 0.7 * noise(p * 0.7) : 0.0; }
float high(vec2 p) { float d, s = stone(p, d); if (d < 0.0) return s; float g = texture(uSand, p / uSize).x * 2.5; return g * smoothstep(0.0, 3.0, d) + 0.55 * hash(floor(p * 1.15)) + 0.35 * hash(floor(p * 2.1 + 9.0)); }
void main() {
  vec2 p = vUv * uSize; float e = 0.75, d; float here = high(p); stone(p, d); vec3 n = normalize(vec3(high(p - vec2(e, 0)) - high(p + vec2(e, 0)), high(p - vec2(0, e)) - high(p + vec2(0, e)), 2.0 * e * 1.35));
  // The sun is low, so look back towards it for anything tall enough to be in the way.
  float dark = 0.0, jump = hash(gl_FragCoord.xy); for (int i = 0; i < 16; i++) { float t = 1.5 + (float(i) + jump) * 3.1, z = here + t * uSun.z / length(uSun.xy), q; float h = stone(p + normalize(uSun.xy) * t, q); dark = max(dark, smoothstep(0.0, 2.2, h - z)); }
  float lit = max(dot(n, normalize(uSun)), 0.0) * (1.0 - 0.88 * dark), sky = 0.5 + 0.5 * n.z, near = exp(-max(d, 0.0) / 5.0); vec3 c;
  if (d < 0.0) {
    float v = noise(p * 0.12) * 0.5 + noise(p * 0.4 + 7.0) * 0.3 + noise(p * 1.3) * 0.2; c = mix(vec3(0.17, 0.178, 0.19), vec3(0.50, 0.505, 0.50), v * v * 1.6); float lichen = smoothstep(0.60, 0.72, noise(p * 0.17 + 31.0)); c = mix(c, vec3(0.42, 0.44, 0.33), lichen * 0.45);
    float moss = smoothstep(5.5, 1.0, -d + 4.5 * (noise(p * 0.3) - 0.5)) * smoothstep(0.30, 0.55, noise(p * 0.045 + 12.0)); c = mix(c, vec3(0.085, 0.17, 0.035) * (0.7 + 0.9 * noise(p * 1.6)), moss); vec4 t = texture(uPage, vUv); c = mix(c, c * 0.45 + t.rgb * t.rgb * 0.40, smoothstep(0.10, 0.35, max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b))));
  } else {
    float g = hash(floor(p * 1.15)), g2 = hash(floor(p * 2.1 + 9.0)); c = mix(vec3(0.66, 0.645, 0.60), vec3(0.93, 0.92, 0.88), g) * (0.88 + 0.22 * g2); c = mix(c, vec3(0.36, 0.35, 0.35), step(0.93, g2) * 0.6); c *= 1.0 - 0.45 * near; c = mix(c, vec3(0.09, 0.15, 0.04) * (0.6 + 0.9 * noise(p * 1.4)), smoothstep(3.6, 0.6, d + 3.4 * noise(p * 0.24)) * smoothstep(0.40, 0.55, noise(p * 0.045 + 12.0)));
  }
  c *= uWarm * lit * 1.55 + vec3(0.30, 0.36, 0.47) * sky * (1.0 - 0.45 * dark) * 0.62; c *= 1.0 - 0.22 * pow(length(vUv - 0.5) * 1.35, 3.0); c = c * (1.0 + c * 0.1) / (1.0 + c * 0.42); outColor = vec4(pow(c * 1.22, vec3(0.80)) + (hash(gl_FragCoord.xy + 3.0) - 0.5) / 200.0, 1);
}`;
const PETAL_V = `#version 300 es
precision highp float; precision highp int; uniform vec2 uSize, uSun; uniform float uAge, uShade; out vec2 vP; flat out vec3 vS;
void main() {
  // gfx-allow: shader-hash one value for each petal, worked out from its number
  float n = float(gl_InstanceID); vec3 r = fract(sin(vec3(n * 12.9898 + 1.7, n * 78.233 + 4.1, n * 37.719 + 9.2)) * 43758.5453), q = fract(r.zxy * 57.31 + r); float t = clamp((uAge - r.x * 7.0) / (3.2 + q.y * 1.8), 0.0, 1.0), up = (1.0 - t) * (1.0 - t * 0.2);
  vec2 at = vec2(r.y * 1.15 - 0.05, q.x) * uSize + vec2(70.0, -46.0) * up + vec2(sin(t * 9.0 + n) * 16.0, cos(t * 7.0 + n) * 8.0) * up; float turn = n * 2.4 + up * 7.0, flat1 = mix(1.0, 0.45 + 0.55 * abs(cos(up * 13.0 + n)), step(0.001, up)); vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vP = c; vS = vec3(r.x, q.y, step(0.0001, t) * step(r.x * 7.0, uAge));
  vec2 p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (c * vec2(5.6, 4.2 * flat1) * (0.8 + 0.5 * q.x) * (1.0 + up * 0.7)); if (uShade > 0.5) at -= normalize(uSun) * (1.6 + up * 62.0); gl_Position = vec4(((at + p) / uSize * 2.0 - 1.0) * vec2(1, -1), 0, 1);
}`;
const PETAL_F = `#version 300 es
precision highp float; in vec2 vP; flat in vec3 vS; uniform float uShade; uniform vec3 uWarm; out vec4 outColor;
void main() { vec2 p = vP; float r = length(p * vec2(1.0, 1.0 + 0.35 * p.x)) + 0.22 * smoothstep(0.35, 0.0, abs(p.y)) * smoothstep(0.55, 1.0, p.x), a = smoothstep(1.0, 0.80, r) * vS.z; if (a <= 0.0) discard; vec3 c = mix(vec3(1.0, 0.70, 0.78), vec3(1.0, 0.90, 0.93), clamp(p.x * 0.5 + 0.5 + (vS.x - 0.5) * 0.5, 0.0, 1.0)) * (0.84 + 0.16 * p.y) * mix(vec3(1), uWarm, 0.35); outColor = uShade > 0.5 ? vec4(0, 0, 0, a * 0.30) : vec4(c * a, a); }`;
// #endregion look

// #region run
let front = null, age = null, pull = [], hand = null, light = null, stale = true;
/** The sun for a place on the slider: low on one side, over the wall behind you, and low on the other. */
function sky(v) { const t = v / 100, a = Math.PI * (1.12 + t * 0.76), high = Math.sin(t * Math.PI); return { uSun: [Math.cos(a), Math.sin(a), 0.30 + 0.42 * high], uWarm: [1.16, 0.80 + 0.22 * high, 0.52 + 0.42 * high] }; }
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
const scene = pageScene(canvas, page, {
  name: 'zen-garden', status: $('status'),
  setup({ sim, W, H }) {
    const gl = sim.gl, k = { rake: sim.program(RAKE), pull: sim.program(PULL), look: sim.program(LOOK), petal: program(gl, PETAL_V, PETAL_F), none: gl.createVertexArray(), ink: new InkDistance(sim, W, H, 1.5, 2), sand: sim.pair(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba16f') };
    k.free = () => { k.ink.free(); sim.free(k.sand); for (const n of ['rake', 'pull', 'look', 'petal']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.none); }; stale = true; front = null; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const gl = sim.gl, uSize = [W, H]; if (changed || stale) k.ink.update(tex);
    const comb = (uFrom, uTo) => { sim.run(k.rake, k.sand.write, { uSand: k.sand.read, uInk: k.ink.map, uSize, uFrom, uTo, uRings: 5 }); k.sand.swap(); };
    if (stale) { comb(-999, 9999); stale = false; }
    if (front !== null) { const to = reduced.matches ? 9999 : front + dt * W / 1.5; comb(front, to); front = to > W + 60 ? null : to; }
    for (const s of pull.splice(0)) { sim.run(k.pull, k.sand.write, { uSand: k.sand.read, uInk: k.ink.map, uSize, uPull: s.slice(0, 4), uWay: s.slice(4) }); k.sand.swap(); }
    const want = sun.valueAsNumber; light = light === null || reduced.matches ? want : light + (want - light) * (1 - Math.exp(-dt * 7)); const { uSun, uWarm } = sky(light);
    sim.run(k.look, null, { uSand: k.sand.read, uInk: k.ink.map, uPage: tex, uSize, uSun, uWarm });
    if (blossom.checked) {
      age = age === null ? 0 : age + dt; if (reduced.matches) age = 99; const u = k.petal.at; gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.useProgram(k.petal.p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(u('uSize'), W, H); gl.uniform2f(u('uSun'), uSun[0], uSun[1]); gl.uniform3f(u('uWarm'), ...uWarm); gl.uniform1f(u('uAge'), age); for (const shade of [1, 0]) { gl.uniform1f(u('uShade'), shade); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PETALS); } gl.disable(gl.BLEND); gl.bindVertexArray(null);
    } else age = null;
    return front !== null || Math.abs(want - light) > 0.05 || age !== null && age < 13;
  },
});
// #endregion run

// #region hand
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
dragDraws(canvas);
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest('input, button, label, h2')) return; hand = { id: e.pointerId, at: spot(e), way: null }; });
addEventListener('pointermove', (e) => {
  if (hand?.id !== e.pointerId) return;
  for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const at = spot(c), [dx, dy] = [at[0] - hand.at[0], at[1] - hand.at[1]], far = Math.hypot(dx, dy); if (far < 2.5) continue; const w = hand.way ?? [dx / far, dy / far], k = Math.min(1, far / 14), x = w[0] + (dx / far - w[0]) * k, y = w[1] + (dy / far - w[1]) * k, n = Math.hypot(x, y) || 1; hand.way = [x / n, y / n]; pull.push([...hand.at, ...at, ...hand.way]); hand.at = at; }
  scene.wake();
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { hand = null; });
const again = () => { front = -60; scene.wake(); };
let wait = 0; page.addEventListener('input', (e) => { if (e.target.closest('h2')) { clearTimeout(wait); wait = setTimeout(again, 350); } scene.wake(); });       // rake again when you stop typing
page.addEventListener('submit', (e) => { e.preventDefault(); again(); });
// #endregion hand
window.__zen = { get frames() { return scene.frames; }, get front() { return front; }, get age() { return age; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the stones are', expect: 'pass', why: 'Draw dark text with no background, and count the pixels that would be stone and the ones that would be gravel',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#222;font:900 60px/70px system-ui">Still</div>', 240, 70), { data } = pixels(f); let rock = 0, sand = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 128) rock++; else if (data[i] < 20) sand++; return need(rock > 500 && sand > rock, `${rock} pixels are stone and ${sand} are gravel.`); } },
  { name: 'Jump flooding finds the nearest stone', expect: 'pass', why: 'Run the same passes in plain script on a 64 by 64 grid with 12 single stones on it, and compare every distance with the exact one',
    run: async () => {
      const n = 64, rocks = Array.from({ length: 12 }, (_, i) => [(i * 37 + 11) % n, (i * i * 13 + 5) % n]); let g = new Array(n * n).fill(null); for (const [x, y] of rocks) g[y * n + x] = [x, y];
      for (const far of [32, 16, 8, 4, 2, 1, 1]) { const next = g.slice(); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let best = null, least = 1e9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = x + i * far, b = y + j * far, s = a >= 0 && b >= 0 && a < n && b < n && g[b * n + a]; if (!s) continue; const d = Math.hypot(s[0] - x, s[1] - y); if (d < least) { least = d; best = s; } } next[y * n + x] = best; } g = next; }
      let wrong = 0, off = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const true1 = Math.min(...rocks.map(([a, b]) => Math.hypot(a - x, b - y))), got = Math.hypot(g[y * n + x][0] - x, g[y * n + x][1] - y); if (got > true1 + 1e-9) wrong++; off = Math.max(off, got - true1); }
      return need(wrong < 41 && off < 1, `${n * n - wrong} of ${n * n} are exact. The worst is ${off.toFixed(2)} of a cell out.`);
    } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The stones move then, and the gravel is raked when you stop typing',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Be still</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Be here'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
