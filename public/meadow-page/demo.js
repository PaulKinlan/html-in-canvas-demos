// A form in a meadow. There are 24,000 blades of grass, and where there's ink the grass comes up in flowers. The
// wind goes over it in waves and a finger parts it. Change the words and the flowers die back and grow again.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('field'), page = $('page'), hour = $('hour');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ACROSS = 150, DOWN = 160, BLADES = ACROSS * DOWN, STEP = 1 / 60, REST = 35, FLIES = 60;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// Where each blade is rooted. They're in rows from the back of the field to the front, so they can be drawn in order.
vec2 root(vec2 id, vec2 size) { return (id + 0.5 + 0.9 * (vec2(hash(id + 1.0), hash(id + 5.0)) - 0.5)) / vec2(${ACROSS}.0, ${DOWN}.0) * (size + vec2(8, 34)) - vec2(4, 0); }
// The wind: long waves that cross the field, with ripples in them.
float gust(vec2 p, float clock, float blow) { float a = noise(vec2(p.x * 0.010 - clock * 0.55, p.y * 0.014 + clock * 0.10)), b = noise(vec2(p.x * 0.030 - clock * 1.35, p.y * 0.040)); return (smoothstep(0.30, 0.85, a) * (0.65 + 0.5 * b)) * (0.8 + 1.5 * blow); }
// Pale boxes in the page are wooden signs. Everything else with ink is flowers.
float board(vec4 t) { return step(0.5, t.a) * step(0.5, min(t.r, min(t.g, t.b)) / max(t.a, 0.01)); }
`;
// #region grow
// One texel for each blade. x is how much of a flower it is, and it gets there at its own speed.
const GROW = COMMON + `
uniform sampler2D uWas, uPage; uniform vec2 uSize; uniform float uDt, uStill;
void main() { vec2 id = floor(gl_FragCoord.xy), p = root(id, uSize); vec4 me = texelFetch(uWas, ivec2(id), 0), t = texture(uPage, p / uSize); float ink = step(0.5, t.a) * (1.0 - board(t)), rate = ink > me.x ? 0.6 + 1.6 * hash(id + 11.0) : 0.9 + 1.2 * hash(id + 11.0); if (uStill > 0.5) me.x = ink; else me.x += clamp(ink - me.x, -uDt * rate, uDt * rate); if (ink > 0.5) me.yzw = t.rgb / t.a; outColor = me; }`;
// How the grass has been pushed over. It springs back slowly.
const BEND = `
uniform sampler2D uWas; uniform vec2 uSize, uA, uB, uDrag; uniform float uDt, uPress;
void main() { vec2 p = vUv * uSize, ab = uB - uA, b = texture(uWas, vUv).xy * exp(-uDt * 1.1); float k = clamp(dot(p - uA, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0); vec2 d = p - uA - ab * k; float near = exp(-dot(d, d) / 620.0) * uPress; b += (normalize(d + 0.01) * 0.10 + uDrag * 0.035) * near; float l = length(b); outColor = vec4(b / max(l, 1.0) * min(l, 1.0), 0, 1); }`;
// #endregion grow

// #region look
const SUN = `
uniform float uHour;      // 0 is dawn, 0.5 is the middle of the day and 1 is night
vec3 sunlight() { return mix(mix(vec3(1.25, 0.72, 0.42), vec3(1.18, 1.10, 0.92), smoothstep(0.0, 0.38, uHour)), mix(vec3(1.20, 0.50, 0.26), vec3(0.26, 0.38, 0.66), smoothstep(0.76, 0.97, uHour)), smoothstep(0.52, 0.80, uHour)); }
vec3 skylight() { return mix(vec3(0.34, 0.42, 0.62), vec3(0.13, 0.18, 0.36), smoothstep(0.62, 0.96, uHour)); }
`;
const BLADE_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uGrow, uBend, uPage; uniform vec2 uSize; uniform float uClock, uBlow, uFlower; out vec3 vC; out vec2 vQ; flat out vec4 vK; ${COMMON} ${SUN}
void main() {
  vec2 id = vec2(gl_InstanceID % ${ACROSS}, gl_InstanceID / ${ACROSS}), p = root(id, uSize); vec4 g = texelFetch(uGrow, ivec2(id), 0); vec4 r = vec4(hash(id), hash(id + 13.0), hash(id + 29.0), hash(id + 41.0)); float wood = board(texture(uPage, p / uSize)) + board(texture(uPage, (p - vec2(0, 13)) / uSize)), wind = gust(p, uClock, uBlow), tall = mix(17.0 + 17.0 * r.x, 13.0 + 8.0 * r.x, g.x); vec2 bend = texture(uBend, p / uSize).xy;
  float lean = 0.24 * (r.y - 0.5) + wind * (0.34 + 0.12 * r.z) + 0.05 * sin(uClock * (3.0 + 2.0 * r.w) + r.x * 40.0) * (0.4 + wind) + bend.x * 1.4, drop = clamp(0.30 * wind + 0.75 * length(bend), 0.0, 0.92) ; vec3 sun = sunlight(), air = skylight();
  if (uFlower < 0.5) {
    float s = float(gl_VertexID / 2) / 3.0, side = float(gl_VertexID % 2) * 2.0 - 1.0, wide = (1.55 + 0.9 * r.z) * (1.0 - s * s); vec2 q = p + vec2(lean * tall * s * s + side * wide, -tall * s * (1.0 - drop * s) + bend.y * tall * 0.75 * s * s); if (wood > 0.5) q = vec2(-99);
    vec3 green = mix(vec3(0.10, 0.26, 0.05), vec3(0.34, 0.47, 0.10), r.w); green = mix(green, vec3(0.52, 0.46, 0.16), step(0.90, r.y) * 0.75); float patch1 = noise(p * 0.02 + 4.0); green *= 0.75 + 0.5 * patch1; vC = green * (air * (0.30 + 0.7 * s) + sun * (0.06 + s * s * (0.80 + 0.85 * smoothstep(0.35, 1.2, wind)))); vQ = vec2(side, s); vK = vec4(0); gl_Position = vec4(q / uSize * 2.0 - 1.0, 0, 1);
  } else {
    // Three in every four blades in the ink carries a flower. Its head sits on top of its own stalk.
    float on = g.x * step(0.22, r.w) * step(wood, 0.5), big = (3.3 + 2.0 * r.z) * smoothstep(0.25, 1.0, on); vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, head = p + vec2(lean * tall, -tall * (1.0 - drop) + bend.y * tall * 0.75); vec2 q = head + vec2(c.x, c.y * (0.80 - 0.18 * wind)) * big; if (on < 0.02) q = vec2(-99);
    vec3 petal = g.yzw; petal = mix(petal, petal.gbr * 0.5 + 0.5 * petal, (r.x - 0.5) * 0.5); petal = mix(petal * (0.75 + 0.5 * r.y), vec3(1.0, 0.95, 0.90), step(0.90, r.x) * 0.75); vC = pow(max(petal, 0.0), vec3(1.6)); vQ = c; vK = vec4(r.xyz, wind); gl_Position = vec4(q / uSize * 2.0 - 1.0, 0, 1);
  }
}`;
const BLADE_F = `#version 300 es
precision highp float; in vec3 vC; in vec2 vQ; flat in vec4 vK; uniform float uFlower; out vec4 outColor; ${SUN}
void main() {
  if (uFlower < 0.5) { outColor = vec4(vC * (0.86 + 0.24 * vQ.x), 1); return; }
  float a = atan(vQ.y, vQ.x) + vK.x * 6.28, r = length(vQ), petals = 5.0 + floor(vK.y * 3.0), edge = 0.66 + 0.30 * abs(cos(a * petals * 0.5)), px = fwidth(r), in1 = smoothstep(edge, edge - px * 1.5, r); if (in1 <= 0.0) discard;
  float eye = smoothstep(0.30, 0.30 - px * 1.4, r), lit = 0.80 + 0.36 * dot(vQ, vec2(-0.45, -0.75)) + 0.20 * vK.w; vec3 c = mix(vC * (0.62 + 0.55 * r), vec3(0.95, 0.66, 0.12), eye); outColor = vec4(c * (skylight() * 0.75 + sunlight() * 0.95 * lit), 1) * in1;
}`;
const GROUND = COMMON + SUN + 'uniform vec2 uSize; void main() { vec2 p = vUv * uSize; outColor = vec4(mix(vec3(0.030, 0.050, 0.014), vec3(0.055, 0.085, 0.022), noise(p * 0.05)) * (skylight() + sunlight() * 0.35), 1); }';
const SHOW = COMMON + SUN + `
uniform sampler2D uField, uPage; uniform vec2 uSize; uniform float uClock;
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; vec3 c = texture(uField, vUv).rgb; vec4 t = texture(uPage, vUv); vec3 sun = sunlight(), air = skylight();
  // A wooden sign: where the boxes in the form are. Their dark text is burnt into it.
  float in1 = 0.0; for (int i = 0; i < 4; i++) in1 = max(in1, board(texture(uPage, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * 5.0 * f))); in1 = max(in1, board(t)) * step(0.5, t.a);
  if (in1 > 0.5) { float grain = noise(vec2(p.x * 0.035, p.y * 0.9 + 3.0 * noise(vec2(p.x * 0.012, p.y * 0.05)))), fine = noise(vec2(p.x * 0.12, p.y * 2.6)); vec3 wood = mix(vec3(0.42, 0.27, 0.14), vec3(0.70, 0.50, 0.29), grain * 0.7 + fine * 0.3); float low = min(t.r, min(t.g, t.b)), lip = texture(uPage, vUv + vec2(1.0, 1.6) * f).r - texture(uPage, vUv - vec2(1.0, 1.6) * f).r; c = mix(vec3(0.10, 0.055, 0.03), wood, low) * (air * 0.6 + sun * 0.85) * (1.0 + clamp(lip, -1.0, 1.0) * 0.35); }
  c += sun * vec3(1.0, 0.9, 0.6) * 0.10 * (1.0 - vUv.y) * (1.0 - vUv.x); c *= 1.0 - 0.28 * pow(length(vUv - 0.5) * 1.3, 3.0); c = 1.0 - exp(-c * 1.75); outColor = vec4(pow(c, vec3(0.86)) + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
const FLY_V = `#version 300 es
precision highp float; uniform vec2 uSize; uniform float uClock, uHour, uWide; out float vHot; ${COMMON}
void main() { float id = float(gl_VertexID); vec2 h = vec2(hash(vec2(id, 1)), hash(vec2(id, 2))), p = h * uSize + 34.0 * vec2(sin(uClock * (0.35 + 0.4 * h.x) + id), cos(uClock * (0.28 + 0.4 * h.y) + id * 1.7)); vHot = smoothstep(0.80, 0.97, uHour) * pow(max(sin(uClock * (0.9 + h.y) + id * 2.4), 0.0), 3.0); gl_Position = vec4((p / uSize * 2.0 - 1.0) * vec2(1, -1), 0, 1); gl_PointSize = uWide; }`;
const FLY_F = `#version 300 es
precision highp float; in float vHot; out vec4 outColor; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); outColor = vec4((vec3(0.85, 1.0, 0.35) * 0.55 * pow(max(1.0 - r, 0.0), 2.5) + vec3(1.0, 1.0, 0.7) * smoothstep(0.16, 0.06, r)) * vHot, 0); }`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, blow = 0, time = null, hand = null, last = null;
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
function use(gl, k, prog, values) { gl.useProgram(prog.p); gl.bindVertexArray(k.none); let unit = 0; for (const [n, v] of Object.entries(values)) { const l = prog.at(n); if (l === null) continue; if (v.tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, unit++); } else if (typeof v === 'number') gl.uniform1f(l, v); else gl[`uniform${v.length}f`](l, ...v); } }
const scene = pageScene(canvas, page, {
  name: 'meadow-page', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, by = Math.min(1, 2.4 * W / w), k = { none: gl.createVertexArray(), blade: program(gl, BLADE_V, BLADE_F), fly: program(gl, FLY_V, FLY_F) }, P = { grow: GROW, bendP: BEND, ground: GROUND, show: SHOW }; for (const n in P) k[n] = sim.program(P[n]);
    k.life = sim.pair(ACROSS, DOWN, 'rgba16f', 'nearest'); k.bend = sim.pair(Math.round(W / 5), Math.round(H / 5), 'rgba16f'); k.field = sim.target(Math.round(w * by), Math.round(h * by), 'rgba16f');
    k.free = () => { sim.free(k.life, k.bend, k.field); for (const n in P) gl.deleteProgram(k[n].p); gl.deleteProgram(k.blade.p); gl.deleteProgram(k.fly.p); gl.deleteVertexArray(k.none); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H, w }) {
    const gl = sim.gl, uSize = [W, H], still = reduced.matches ? 1 : 0, want = hour.valueAsNumber / 100; calm += dt; if (!still) clock += dt * (1 + 0.8 * blow); blow *= Math.exp(-dt * 0.45); time = time === null || still ? want : time + (want - time) * (1 - Math.exp(-dt * 4)); owed = Math.min(0.1, owed + dt); if (still) owed = STEP;
    for (; owed >= STEP; owed -= STEP) { sim.run(k.grow, k.life.write, { uWas: k.life.read, uPage: tex, uSize, uDt: STEP, uStill: still }); k.life.swap(); const a = last ?? hand ?? [0, 0], b = hand ?? [0, 0]; sim.run(k.bendP, k.bend.write, { uWas: k.bend.read, uSize, uA: a, uB: b, uDrag: [b[0] - a[0], b[1] - a[1]], uDt: STEP, uPress: hand ? 1 : 0 }); k.bend.swap(); if (hand) last = [...hand]; }
    const all = { uGrow: k.life.read, uBend: k.bend.read, uPage: tex, uSize, uClock: clock, uBlow: blow, uHour: time }; sim.run(k.ground, k.field, all);
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.field.fbo); gl.viewport(0, 0, k.field.w, k.field.h); use(gl, k, k.blade, { ...all, uFlower: 0 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, BLADES); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(k.blade.at('uFlower'), 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, BLADES); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    sim.run(k.show, null, { uField: k.field, uPage: tex, uSize, uClock: clock, uHour: time });
    if (time > 0.8 && !still) { use(gl, k, k.fly, { uSize, uClock: clock, uHour: time, uWide: 26 * w / W }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, FLIES); gl.disable(gl.BLEND); gl.bindVertexArray(null); }
    return !still && calm < REST || Math.abs(want - time) > 0.003;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas);
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); if (!hand) last = null; hand = [e.clientX - r.left, e.clientY - r.top + 10]; wake(); });
canvas.addEventListener('pointerleave', () => { hand = last = null; }); addEventListener('pointercancel', () => { hand = last = null; });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); blow = 1; wake(); });
// #endregion hand
window.__meadow = { get frames() { return scene.frames; }, get clock() { return clock; }, get blow() { return blow; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says which blades flower', expect: 'pass', why: 'Draw red text and a white box with nothing behind them, and sort 2,000 random blades into flowers, grass and sign',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#d8264a;font:900 60px/70px system-ui">Hi <b style="background:#fff;color:#fff">x</b></div>', 240, 70), { data, width, height } = pixels(f); let flower = 0, grass = 0, sign = 0; for (let n = 0; n < 2000; n++) { const i = (Math.floor(Math.random() * height) * width + Math.floor(Math.random() * width)) * 4; if (data[i + 3] < 128) grass++; else if (Math.min(data[i], data[i + 1], data[i + 2]) > 128) sign++; else flower++; } return need(flower > 50 && grass > 500 && sign > 50, `${flower} are flowers, ${grass} are grass and ${sign} are under the sign.`); } },
  { name: 'Rows drawn back to front need no depth test', expect: 'pass', why: 'Work out where every blade is rooted and see how far any blade is in front of one that is drawn after it',
    run: async () => { const gap = (canvas.clientHeight + 34 || 674) / DOWN, most = gap * 0.9; return need(most < 13, `Rows are ${gap.toFixed(1)} pixels apart and a blade is moved by up to ${(most / 2).toFixed(1)} either way, so two rows can swap by at most ${(most - gap).toFixed(1) < 0 ? 0 : (most - gap).toFixed(1)} pixels.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Wild type</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Mown'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
