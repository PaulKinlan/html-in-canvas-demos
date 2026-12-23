// A form in molten rock. Ink is lava at the surface. It runs downhill, cools and grows a crust, and the crust
// cracks open again wherever there's heat under it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('rock'), page = $('page'), heat = $('heat');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const STEP = 1 / 60, REST = 40, SPARKS = 70;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
// What hot rock looks like: dark red, then orange, then yellow, then nearly white. 1 is as hot as it gets.
vec3 glow(float t) { t = max(t, 0.0); return vec3(2.6 * pow(t, 1.7), 1.75 * pow(t, 3.6), 1.05 * pow(abs(t), 8.0)); }
`;
// #region crust
// The crust, worked out once: plates of rock with cracks between them. x is how far it is to the nearest crack,
// y is a number for each plate and z is the height of the rock, with ropes and pits in it.
const CRUST = COMMON + `
uniform vec2 uSize;
vec2 spot(vec2 c) { return c + 0.5 + 0.42 * (vec2(hash(c), hash(c + 7.0)) * 2.0 - 1.0); }
vec3 plates(vec2 p) { vec2 i = floor(p), best = vec2(0); float d = 1e9; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), s = spot(c); float k = dot(s - p, s - p); if (k < d) { d = k; best = c; } } vec2 a = spot(best); float e = 1e9; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = best + vec2(x, y); if (x == 0 && y == 0) continue; vec2 b = spot(c); e = min(e, dot((a + b) * 0.5 - p, normalize(b - a))); } return vec3(e, hash(best + 3.0), sqrt(d)); }
void main() {
  vec2 p = vUv * uSize, w = p + 13.0 * (vec2(fbm(p * 0.022), fbm(p * 0.022 + 40.0)) - 0.5) + 5.0 * (vec2(noise(p * 0.12), noise(p * 0.12 + 9.0)) - 0.5); vec3 big = plates(w / 34.0), small = plates(w / 13.0 + 20.0); float edge = min(big.x * 34.0, small.x * 13.0 + 1.6 + 5.0 * noise(p * 0.02 + 3.0));
  float a = big.y * 6.28, rope = sin((w.x * cos(a) + w.y * sin(a)) * 0.62 + 5.0 * fbm(w * 0.05)) * 0.5 + 0.5, high = smoothstep(0.0, 7.0, edge) * (0.55 + 0.35 * big.y) + rope * 0.16 * smoothstep(2.0, 8.0, edge) + 0.30 * fbm(p * 0.16) + 0.10 * noise(p * 0.9); outColor = vec4(edge, big.y, high, 1);
}`;
// #endregion crust

// #region heat
// The heat. Ink keeps the rock under it molten. Molten rock runs downhill, faster the hotter it is, spreads a little
// and cools. x is how hot it is, and y is how fast it's moving.
const HEAT = COMMON + `
uniform sampler2D uWas, uPage, uCrust; uniform vec2 uSize, uA, uB; uniform float uDt, uClock, uPower, uPress, uBurst;
void main() {
  vec2 p = vUv * uSize, f = 1.0 / vec2(textureSize(uWas, 0)); float slow = smoothstep(uSize.y - 190.0, uSize.y - 140.0, p.y), here = texture(uWas, vUv).x,      // it hardly runs near the controls, so you can read them
    run = smoothstep(0.42, 0.95, here); float side = noise(vec2(p.x * 0.035, p.y * 0.02 - uClock * 0.05)) - 0.5, lane = smoothstep(0.35, 0.75, noise(vec2(p.x * 0.055 + 3.0, p.y * 0.006 + uClock * 0.03)));
  vec2 v = vec2(side * 14.0, 5.0 + 46.0 * lane) * run * (0.45 + 0.85 * uPower + 1.6 * uBurst) * (1.0 - 0.88 * slow); vec2 at = vUv - v * uDt / uSize; float t = texture(uWas, at).x, l = texture(uWas, at - vec2(f.x, 0)).x, r = texture(uWas, at + vec2(f.x, 0)).x, u = texture(uWas, at - vec2(0, f.y)).x, d = texture(uWas, at + vec2(0, f.y)).x;
  t += ((l + r + u + d) * 0.25 - t) * 0.10; t -= uDt * mix(0.026, 0.085, smoothstep(0.70, 0.15, t)) * mix(1.5, 0.62, uPower) * (1.0 + 3.0 * slow); float ink = texture(uPage, vUv).a; t = mix(t, max(t, 0.90 + 0.10 * uPower), smoothstep(0.35, 0.8, ink) * min(uDt * 7.0, 1.0));
  vec2 ab = uB - uA; float k = clamp(dot(p - uA, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0), near = length(p - uA - ab * k); t += uPress * exp(-near * near / 130.0) * uDt * 6.0; t += uBurst * uDt * 1.1 * (1.0 - 0.75 * slow) * exp(-sq((p.y - uSize.y * (0.15 + 0.9 * uBurst)) / (uSize.y * 0.12))); outColor = vec4(clamp(t, 0.0, 1.06), length(v), 0, 1);
}`;
const BLUR = 'uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 11.0); s += texture(uFrom, vUv + uStep * float(i)).rgb * k; w += k; } outColor = vec4(s / w, 1); }';
// #endregion heat

// #region look
const LIGHT = COMMON + 'uniform sampler2D uHeat, uPage; void main() { vec2 f = 0.25 / vec2(textureSize(uHeat, 0)) * 8.0; vec3 s = vec3(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += glow(texture(uHeat, vUv + vec2(x, y) * f).x); outColor = vec4(s / 9.0, 1); }';
const LOOK = COMMON + `
uniform sampler2D uHeat, uCrust, uPage, uLight; uniform vec2 uSize; uniform float uClock, uPower, uBurst;
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; float t = texture(uHeat, vUv).x; vec2 haze = (vec2(noise(p * 0.05 + vec2(0, uClock * 1.6)), noise(p * 0.05 + vec2(7, uClock * 1.6))) - 0.5) * 2.2 * smoothstep(0.1, 0.8, texture(uHeat, vUv + vec2(0, 14.0 * f.y)).x); vec2 uv = vUv + haze * f; vec4 k = texture(uCrust, uv); float ink = texture(uPage, vUv + haze * f * 0.4).a;
  vec3 l0 = texture(uLight, vUv).rgb; float under = 0.46 * (1.0 - exp(-l0.r * 1.6)) * (0.55 + 0.7 * noise(p * 0.03 + uClock * 0.12)), fresh = max(max(t, under), ink * (0.90 + 0.08 * uPower));     // the ground near the letters is warm as well
  // How far the cracks have opened. Cold rock is shut, warm rock shows red lines, and very hot rock has only scraps of skin left on it.
  float open = mix(0.2, 15.0, pow(smoothstep(0.06, 0.92, fresh), 1.7)) + 2.0 * uBurst * smoothstep(0.02, 0.3, fresh), flow = fbm(vec2(p.x * 0.075, p.y * 0.030 - uClock * 0.42) + 0.4 * noise(p * 0.03 + uClock * 0.1)), crack = smoothstep(open + 1.0, open - 2.6, k.x);
  float skin = smoothstep(0.46, 0.66, flow + 0.20 * (1.0 - fresh)) * (1.0 - ink); float hot = fresh * (0.80 + 0.30 * flow) * mix(1.0, 0.74, skin); vec3 melt = glow(hot);
  vec2 e = 1.2 * f; vec2 slope = vec2(texture(uCrust, uv + vec2(e.x, 0)).z - texture(uCrust, uv - vec2(e.x, 0)).z, texture(uCrust, uv + vec2(0, e.y)).z - texture(uCrust, uv - vec2(0, e.y)).z); vec3 n = normalize(vec3(-slope * 1.5, 1.0));
  l0 *= vec3(0.95, 0.52, 0.30); vec2 g = 9.0 * f, to = vec2(texture(uLight, vUv + vec2(g.x, 0)).r - texture(uLight, vUv - vec2(g.x, 0)).r, texture(uLight, vUv + vec2(0, g.y)).r - texture(uLight, vUv - vec2(0, g.y)).r); vec3 from = normalize(vec3(to * 5.0, 0.35 + l0.r * 0.4));
  vec3 rock = mix(vec3(0.030, 0.029, 0.033), vec3(0.085, 0.078, 0.080), k.y * 0.6 + 0.4 * k.z) * (0.5 + 0.6 * smoothstep(0.0, 5.0, k.x)); float sky = max(dot(n, normalize(vec3(-0.5, -0.7, 0.55))), 0.0); vec3 c = rock * (vec3(0.34, 0.40, 0.52) * (0.25 + 1.5 * sky)) + rock * l0 * (0.8 + 9.0 * max(dot(n, from), 0.0)) + vec3(0.30, 0.36, 0.46) * pow(sky, 22.0) * 0.20;
  c += glow(fresh * 0.62) * 0.30 * smoothstep(9.0, 0.0, k.x - open) * smoothstep(0.1, 0.5, fresh); c = mix(c, melt, crack); c = mix(c, glow(0.93 + 0.10 * flow + 0.03 * uPower), smoothstep(0.25, 0.75, ink)); c += l0 * vec3(0.13, 0.12, 0.10);
  c = 1.0 - exp(-c * 1.5); outColor = vec4(pow(c, vec3(0.90)) + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// Sparks. Where each one is depends on the time and nothing else.
const SPARK_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uHeat; uniform vec2 uSize; uniform float uClock, uBurst, uWide; out float vHot; ${COMMON}
void main() { float id = float(gl_VertexID), life = 1.6 + 2.2 * hash(vec2(id, 1)), t = uClock / life + hash(vec2(id, 2)), turn = floor(t), a = fract(t); vec2 foot = vec2(hash(vec2(id, turn)), hash(vec2(turn, id + 5.0))) ; float warm = textureLod(uHeat, foot, 0.0).x; vec2 p = foot * uSize + vec2(sin(a * 7.0 + id) * 9.0 + (hash(vec2(id, turn + 3.0)) - 0.5) * 60.0 * a, -a * (90.0 + 130.0 * hash(vec2(id + 2.0, turn)))); vHot = smoothstep(0.55, 0.9, warm) * (1.0 - a) * smoothstep(0.0, 0.08, a) * (0.7 + 1.2 * uBurst); gl_Position = vec4((p / uSize * 2.0 - 1.0) * vec2(1, -1), 0, 1); gl_PointSize = uWide * (0.8 + 1.4 * hash(vec2(id, 9))) * (1.0 - 0.5 * a); }`;
const SPARK_F = `#version 300 es
precision highp float; in float vHot; out vec4 outColor; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); outColor = vec4(vec3(1.0, 0.55, 0.16) * vHot * (smoothstep(0.5, 0.1, r) + 0.35 * smoothstep(1.0, 0.0, r)), 0); }`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, burst = 0, start = true, hand = null, last = null;
function program(gl, vertex, fragment) {
  const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); return p;
}
const scene = pageScene(canvas, page, {
  name: 'lava-type', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, P = { heat: HEAT, blur: BLUR, light: LIGHT, look: LOOK }, k = { none: gl.createVertexArray(), spark: program(gl, SPARK_V, SPARK_F) }; for (const n in P) k[n] = sim.program(P[n]); const by = Math.min(1, 2 * W / w); k.crust = sim.target(Math.round(w * by), Math.round(h * by), 'rgba16f'); k.hot = sim.pair(Math.round(W * 0.6), Math.round(H * 0.6), 'rgba16f'); k.lit = [0, 1].map(() => sim.target(Math.round(W / 8), Math.round(H / 8), 'rgba16f'));
    const once = sim.program(CRUST); sim.run(once, k.crust, { uSize: [W, H] }); gl.deleteProgram(once.p);
    k.free = () => { sim.free(k.crust, k.hot, ...k.lit); for (const n in P) gl.deleteProgram(k[n].p); gl.deleteProgram(k.spark); gl.deleteVertexArray(k.none); }; start = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H, w }) {
    const gl = sim.gl, uSize = [W, H], uPower = heat.valueAsNumber / 100; calm += dt; owed = Math.min(0.1, owed + dt); if (!reduced.matches) clock += dt; burst = Math.max(0, burst - dt / 3.5);
    if (reduced.matches) owed = start ? 4 : STEP * 30; start = false;
    for (; owed >= STEP; owed -= STEP) { sim.run(k.heat, k.hot.write, { uWas: k.hot.read, uPage: tex, uCrust: k.crust, uSize, uA: last ?? hand ?? [0, 0], uB: hand ?? [0, 0], uDt: STEP, uClock: clock, uPower, uPress: hand ? 1 : 0, uBurst: burst }); k.hot.swap(); if (hand) last = [...hand]; }
    const [a, b] = k.lit; sim.run(k.light, a, { uHeat: k.hot.read }); for (let i = 0; i < 2; i++) { sim.run(k.blur, b, { uFrom: a, uStep: [(1 + i) / a.w, 0] }); sim.run(k.blur, a, { uFrom: b, uStep: [0, (1 + i) / a.h] }); }
    sim.run(k.look, null, { uHeat: k.hot.read, uCrust: k.crust, uPage: tex, uLight: a, uSize, uClock: clock, uPower, uBurst: burst });
    if (!reduced.matches) { gl.useProgram(k.spark); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.hot.read.tex); const at = (n) => gl.getUniformLocation(k.spark, n); gl.uniform1i(at('uHeat'), 0); gl.uniform2f(at('uSize'), W, H); gl.uniform1f(at('uClock'), clock); gl.uniform1f(at('uBurst'), burst); gl.uniform1f(at('uWide'), 3.4 * w / W); gl.drawArrays(gl.POINTS, 0, SPARKS); gl.disable(gl.BLEND); gl.bindVertexArray(null); }
    return !reduced.matches && calm < REST || !!hand;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas);
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); if (!hand) last = null; hand = [e.clientX - r.left, e.clientY - r.top]; wake(); });
canvas.addEventListener('pointerleave', () => { hand = last = null; }); addEventListener('pointercancel', () => { hand = last = null; });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); burst = 1; wake(); });
// #endregion hand
window.__lava = { get frames() { return scene.frames; }, get clock() { return clock; }, get burst() { return burst; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the rock is molten', expect: 'pass', why: 'Draw white text with no background, and count the pixels of ink and of cold rock',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff;font:900 60px/70px system-ui">Hot</div>', 240, 70), { data } = pixels(f); let melt = 0, cold = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 128) melt++; else if (data[i] < 20) cold++; return need(melt > 500 && cold > melt, `${melt} pixels are molten and ${cold} are cold.`); } },
  { name: 'Hotter is brighter and less red', expect: 'pass', why: 'Work out the colour at 5 temperatures with the same sum as the shader',
    run: async () => { const c = (t) => [2.6 * t ** 1.7, 1.75 * t ** 3.6, 1.05 * t ** 8], all = [0.2, 0.4, 0.6, 0.8, 1].map(c); return need(all.every((v, i) => !i || v[0] > all[i - 1][0] && v[1] / v[0] > all[i - 1][1] / all[i - 1][0]), `Green is ${all.map((v) => (v[1] / v[0] * 100).toFixed(0) + '%').join(', ')} of red as it gets hotter, so it goes from red through orange to yellow.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The old letters start to cool then',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Still hot</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Cool it'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
