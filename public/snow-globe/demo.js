// A form in a snow globe. The words stand in the snow inside the glass, and the controls are on the base. Shake it
// and 9,216 flakes go round in the water, then come down and settle on the ground and along the tops of the letters.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('globe'), page = $('page'), many = $('many');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SIDE = 96, FLAKES = SIDE * SIDE, STEP = 1 / 60, REST = 22;
/** The glass, in CSS pixels: its middle and its radius. */
const ball = (W) => { const r = Math.min(W * 0.465, 190); return [W / 2, r + 16, r]; };

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
uniform vec2 uSize; uniform vec3 uBall;
// The top of the snow at the bottom of the globe. It's a bit higher at the back.
float ground(float x, float z) { return uBall.y + uBall.z * (0.60 - 0.10 * z) + 5.0 * sin(x * 0.030 + z * 3.0) + 3.0 * sin(x * 0.071 + 1.0 + z * 5.0); }
`;
// #region flakes
// Two textures. One has each flake's place (x and y in CSS pixels from the middle of the glass, z from -1 at the back
// to 1 at the front) and whether it has landed. The other has how fast it's going.
const MOVE = COMMON + `
vec2 curl2(vec2 p) { const float e = 0.25; return vec2(noise(p + vec2(0, e)) - noise(p - vec2(0, e)), noise(p - vec2(e, 0)) - noise(p + vec2(e, 0))) / (2.0 * e); }
uniform sampler2D uPlace, uSpeed, uPage; uniform vec2 uShove; uniform float uDt, uClock, uStir, uStart, uSpin, uWhat;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); vec2 id = vec2(at); vec4 p = texelFetch(uPlace, at, 0), v = texelFetch(uSpeed, at, 0); vec4 r = vec4(hash(id), hash(id + 17.0), hash(id + 31.0), hash(id + 53.0)); float R = uBall.z * 0.965;
  if (uStart > 0.5) { float a = r.x * 6.2832, l = sqrt(r.y) * R; p = vec4(vec2(cos(a), sin(a)) * l, (r.z * 2.0 - 1.0) * sqrt(max(1.0 - l * l / (R * R), 0.0)), 0); v = vec4(0); }
  // Water: it's been stirred, and it slows down. Flakes are carried round by it and sink through it.
  // The eddies are the curl of some noise, so water never piles up anywhere and the flakes stay spread out.
  vec2 q = p.xy; float t = uClock * 0.35, z = p.z * 3.0; vec2 swirl = vec2(-q.y, q.x) / R * uSpin * 150.0 * (0.6 + 0.5 * p.z), e = curl2(q * 0.016 + vec2(t, z)), curl = curl2(q * 0.036 + vec2(30.0 + z, t * 1.7)), own = vec2(noise(vec2(uClock * 1.6, id.x * 7.0 + id.y * 131.0)), noise(vec2(id.x * 7.0 + id.y * 131.0, uClock * 1.6 + 50.0))) - 0.5;
  vec2 want = swirl + (e * 120.0 + curl * 60.0 + own * 210.0) * uStir + vec2(sin(uClock * 1.1 + r.w * 40.0) * 5.0, 17.0 + 17.0 * r.x); float grip = mix(2.2, 4.5, r.y); v.xy += (want - v.xy) * min(grip * uDt, 1.0) - uShove * (0.6 + 0.5 * r.z); v.z += (sin(uClock * 0.7 + r.x * 30.0) * 0.10 * uStir - v.z) * uDt * 2.0;
  bool calm1 = uStir < 0.30; vec2 now = q + uBall.xy; float low = ground(now.x, p.z);
  // It's landed if there's snow under it, or the top of a letter. Only flakes near the middle can land on letters.
  float ink = texture(uPage, now / uSize).a, below = texture(uPage, (now + vec2(0, 2.0)) / uSize).a, above = texture(uPage, (now - vec2(0, 5.0)) / uSize).a; bool mine = abs(p.z) < 0.55 && r.w > 0.35;
  if (calm1 && mine && below > 0.5 && above < 0.5 && now.y < uBall.y + uBall.z * 0.62) { v.xyz = vec3(0); p.w = 1.0; }
  else if (calm1 && now.y >= low - 1.0) { v.xyz = vec3(0); p.w = 1.0; }
  else { p.w = 0.0; p.xyz += v.xyz * vec3(uDt, uDt, uDt); }
  float l = length(p.xy); if (l > R) { p.xy *= R / l; v.xy -= p.xy / R * max(dot(v.xy, p.xy / R), 0.0) * 1.2; } float deep = sqrt(max(1.0 - l * l / (R * R), 0.0)); p.z = clamp(p.z, -deep, deep); low = ground(p.x + uBall.x, p.z) - uBall.y; if (p.y > low + 3.0) { p.y = low + 1.0; v.y = min(v.y, 0.0); }
  outColor = uWhat > 0.5 ? v : p;
}`;
const FLAKE_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uPlace; uniform float uWide, uFront, uCount; out float vLit; ${COMMON}
void main() { ivec2 me = ivec2(gl_VertexID % ${SIDE}, gl_VertexID / ${SIDE}); vec4 p = texelFetch(uPlace, me, 0); vec2 q = p.xy; float l = length(q) / uBall.z; q *= 1.0 - 0.05 * pow(abs(l), 6.0); float r = hash(vec2(me) + 3.0); bool front = p.z > 0.0 || p.w > 0.5; vLit = p.w > 0.5 ? 0.97 + 0.08 * r : (0.72 + 0.28 * smoothstep(-1.0, 0.4, p.z)) * (0.86 + 0.14 * r); vec2 s = (q + uBall.xy) / uSize * 2.0 - 1.0; if (front != (uFront > 0.5) || float(gl_VertexID) > uCount) s = vec2(9); gl_Position = vec4(s, 0, 1); gl_PointSize = uWide * (1.5 + 1.5 * r) * (0.85 + 0.55 * p.z) + 0.6; }`;
const FLAKE_F = `#version 300 es
precision highp float; in float vLit; out vec4 outColor; void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = smoothstep(1.0, 0.45, r) * 0.95; outColor = vec4(vec3(0.90, 0.95, 1.0) * vLit * a, a); }`;
// #endregion flakes

// #region look
// What's inside, behind the front flakes: a night sky, hills with fir trees, the words and the snow.
const INSIDE = COMMON + `
uniform sampler2D uPage; uniform float uClock; 
float fir(vec2 p, vec2 foot, float h) { vec2 q = p - foot; float y = -q.y / h; if (y < 0.0 || y > 1.0) return 0.0; float tier = fract(y * 4.0), w = h * 0.30 * (1.0 - y) * (1.0 - 0.45 * tier) + h * 0.03; return smoothstep(0.8, -0.4, abs(q.x) - w); }
void main() {
  vec2 p = vUv * uSize, q = (p - uBall.xy) / uBall.z; float r = length(q); if (r > 1.02) { outColor = vec4(0); return; } p = uBall.xy + q * (1.0 + 0.05 * pow(abs(r), 6.0)) * uBall.z; float up = -q.y;
  vec3 c = mix(vec3(0.16, 0.24, 0.42), vec3(0.028, 0.050, 0.125), smoothstep(-0.4, 0.9, up)); vec2 moon = q - vec2(0.52, -0.56); c += vec3(0.95, 0.92, 0.80) * smoothstep(0.105, 0.095, length(moon)) * (0.80 + 0.25 * noise(q * 22.0)) + vec3(0.34, 0.38, 0.50) * exp(-length(moon) * 5.5); vec2 g = floor(p / 9.0), o = fract(p / 9.0) - 0.5; c += step(0.955, hash(g)) * exp(-dot(o, o) * 90.0) * vec3(0.9) * smoothstep(-0.1, 0.4, up);
  for (int i = 0; i < 3; i++) { float k = float(i), z = -0.9 + 0.5 * k, top = ground(p.x + 60.0 * k, z) - 34.0 + 15.0 * k - (i == 0 ? 16.0 * sin(p.x * 0.017 + 1.0) : 0.0); float gap = 24.0 - 3.0 * k, n = floor(p.x / gap), trees = 0.0, white = 0.0; for (int j = -1; j <= 1; j++) { float id = n + float(j), x = (id + 0.5 + 0.5 * (hash(vec2(id, k)) - 0.5)) * gap, h = (24.0 + 22.0 * hash(vec2(id, k + 4.0))) * (0.7 + 0.32 * k); if (hash(vec2(id, k + 9.0)) > 0.42 && abs(x - uBall.x) > uBall.z * (0.30 + 0.17 * k)) { vec2 foot = vec2(x, ground(x + 60.0 * k, z) - 34.0 + 15.0 * k - (i == 0 ? 16.0 * sin(x * 0.017 + 1.0) : 0.0) + 3.0); trees = max(trees, fir(p, foot, h)); white = max(white, fir(p + vec2(2.0, 3.2), foot, h)); } }
    vec3 haze = mix(vec3(0.20, 0.29, 0.46), vec3(0.07, 0.14, 0.15), 0.35 + 0.3 * k); c = mix(c, mix(haze, haze + vec3(0.42, 0.48, 0.55), (1.0 - white) * 0.9), trees); vec3 snow = mix(vec3(0.42, 0.53, 0.74), vec3(0.78, 0.85, 0.97), 0.25 + 0.3 * k) * (0.82 + 0.25 * smoothstep(26.0, 0.0, p.y - top)); c = mix(c, snow, smoothstep(-0.8, 0.8, p.y - top)); }
  // The words are cut from thick board. Their sides are what you get by looking a bit further along.
  float side = 0.0; for (int i = 1; i <= 7; i++) { vec2 s = p - vec2(0.62, 0.50) * float(i); side = max(side, texture(uPage, s / uSize).a * (1.0 - float(i) * 0.03)); } float low = ground(p.x, 0.05); vec4 t = texture(uPage, p / uSize); vec2 f = 1.1 / uSize; float lip = texture(uPage, p / uSize + f).a - texture(uPage, p / uSize - f).a; float shade = 0.0; for (int i = 1; i <= 6; i++) shade += texture(uPage, (p - vec2(3.0, 2.4) * float(i)) / uSize).a; if (p.y < low + 3.0) { c *= 1.0 - 0.045 * shade; vec3 ink = t.rgb / max(t.a, 0.01); c = mix(c, vec3(0.28, 0.035, 0.045), side * 0.97); c = mix(c, ink * (0.93 + 0.12 * up) + vec3(0.5, 0.36, 0.30) * max(lip, 0.0), t.a); }
  // The snow they stand in, in front.
  float near = ground(p.x, 0.35) + 2.0; vec3 snow = mix(vec3(0.72, 0.80, 0.94), vec3(0.95, 0.97, 1.0), smoothstep(30.0, 0.0, p.y - near)) * (0.92 + 0.10 * noise(p * 0.5)); c = mix(c, snow, smoothstep(-1.0, 1.0, p.y - near)); outColor = vec4(c, 1);
}`;
const LOOK = COMMON + `
uniform sampler2D uInside, uPage; uniform float uClock; uniform vec2 uAt;
float plate(vec4 t) { return step(0.5, t.a) * step(0.42, min(t.r, min(t.g, t.b)) / max(t.a, 0.01)); }
void main() {
  // The whole globe slides about when you shake it, but the form underneath doesn't.
  vec2 s = vUv * uSize, p = s - uAt; float table = uSize.y - 26.0; vec3 room = mix(vec3(0.055, 0.030, 0.026), vec3(0.115, 0.060, 0.038), vUv.y); for (int i = 0; i < 16; i++) { float k = float(i); vec2 b = vec2(hash(vec2(k, 1)), hash(vec2(k, 2)) * 0.80) * uSize; float R = 13.0 + 17.0 * hash(vec2(k, 3)), d = length(s - b); vec3 hue = mix(vec3(1.0, 0.50, 0.16), mix(vec3(0.85, 0.14, 0.12), vec3(0.20, 0.55, 0.30), step(0.5, hash(vec2(k, 7)))), step(0.55, hash(vec2(k, 5)))); room += hue * smoothstep(R, R - 3.0, d) * (0.13 + 0.11 * smoothstep(R * 0.6, R, d)) * (0.8 + 0.2 * sin(uClock * (0.5 + k * 0.13) + k)); }
  if (s.y > table) room = mix(vec3(0.16, 0.085, 0.045), vec3(0.07, 0.035, 0.02), (s.y - table) / 26.0) * (0.8 + 0.4 * noise(s * vec2(0.02, 0.9))); vec3 c = room * (s.y > table ? 1.0 - 0.6 * exp(-sq(sq((p.x - uSize.x * 0.5) / (uSize.x * 0.42)))) : 1.0);
  // The base: turned wood, with brass plates where the form has pale boxes.
  float top = uBall.y + uBall.z * 0.80, y = (p.y - top) / (uSize.y - 12.0 - top); if (y > 0.0 && y < 1.0) { float wide = uBall.z * (0.72 + 0.23 * smoothstep(0.0, 0.16, y) + 0.045 * smoothstep(0.90, 0.93, y)), x = (p.x - uBall.x) / wide, in1 = smoothstep(1.0, 0.99, abs(x)); float round1 = sqrt(max(1.0 - x * x, 0.0)), ring = exp(-sq((y - 0.17) / 0.012)) + exp(-sq((y - 0.91) / 0.010)), grain = noise(vec2(p.x * 0.02 + 4.0 * fbm(p * vec2(0.012, 0.05)), p.y * 0.42)) * 0.6 + 0.4 * noise(vec2(p.x * 0.06, p.y * 1.6)); vec3 wood = mix(vec3(0.16, 0.050, 0.026), vec3(0.42, 0.170, 0.080), grain) * (0.22 + 0.95 * round1) + vec3(1.0, 0.72, 0.5) * exp(-sq((x + 0.55) / 0.13)) * 0.11; wood *= 1.0 - 0.55 * ring; wood *= 0.55 + 0.45 * smoothstep(0.0, 0.10, y); vec4 t = texture(uPage, vUv); c = mix(c, wood, in1); }
  vec4 t = texture(uPage, vUv); vec2 f = 1.0 / uSize; float in2 = plate(t); for (int i = 0; i < 4; i++) in2 = max(in2, plate(texture(uPage, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * 5.0 * f)) * step(0.5, t.a)); if (in2 > 0.5 && s.y > uBall.y + uBall.z) { float low = min(t.r, min(t.g, t.b)), brush = noise(vec2(s.x * 0.05, s.y * 2.0)) * 0.5 + 0.5 * noise(vec2(s.x * 0.2, s.y * 3.6)), sweep = exp(-sq((vUv.x - 0.30) * 3.0)); vec3 brass = mix(vec3(0.50, 0.33, 0.12), vec3(0.98, 0.78, 0.42), 0.25 * brush + 0.65 * sweep); float lip = texture(uPage, vUv + f * 1.4).a - texture(uPage, vUv - f * 1.4).a; c = mix(vec3(0.13, 0.065, 0.02), brass, smoothstep(0.1, 0.9, low)) + 0.25 * lip * brass; }
  // The glass: what's inside, a bright rim, and the window and the lights of the room on its front.
  vec2 q = (p - uBall.xy) / uBall.z; float r = length(q), px = 1.5 / uBall.z; if (r < 1.0 + px) { vec3 in3 = texture(uInside, p / uSize).rgb; float fres = pow(r, 7.0); vec3 n = vec3(q, sqrt(max(1.0 - r * r, 0.0))); in3 *= 1.0 - 0.45 * smoothstep(0.78, 1.0, r); in3 += vec3(0.62, 0.72, 0.88) * fres * 0.30; vec2 w = (q - vec2(-0.42, -0.56)) * mat2(0.80, 0.6, -0.6, 0.80) / vec2(0.095, 0.20); w.x += w.y * w.y * 0.30; float pane = smoothstep(1.0, 0.86, max(abs(w.x), abs(w.y))) * smoothstep(0.04, 0.13, abs(w.x)) * smoothstep(0.03, 0.08, abs(abs(w.y) - 0.36)); in3 += vec3(0.92, 0.96, 1.0) * pane * 0.42; in3 += vec3(1.0, 0.62, 0.30) * exp(-sq((r - 0.93) / 0.022)) * smoothstep(0.35, 0.95, dot(normalize(q + 1e-4), normalize(vec2(0.7, 0.72)))) * 0.55; c = mix(c, in3, smoothstep(1.0, 1.0 - px, r) * step(p.y, top + 6.0 + 4.0 * n.z)); }
  c *= 1.0 - 0.25 * pow(length(vUv - 0.5) * 1.25, 3.0); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, stir = 0.55, spin = 0.5, start = true, shake = 0, at = [0, 0], speed = [0, 0], pull = null;
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
const scene = pageScene(canvas, page, {
  name: 'snow-globe', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, by = Math.min(1, 2.4 * W / w), k = { none: gl.createVertexArray(), flake: program(gl, FLAKE_V, FLAKE_F), move: sim.program(MOVE), inside: sim.program(INSIDE), look: sim.program(LOOK) }; k.place = sim.pair(SIDE, SIDE, 'rgba16f', 'nearest'); k.speed = sim.pair(SIDE, SIDE, 'rgba16f', 'nearest'); k.back = sim.target(Math.round(w * by), Math.round(h * by)); 
    k.free = () => { sim.free(k.place, k.speed, k.back); for (const n of ['move', 'inside', 'look', 'flake']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.none); }; start = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const gl = sim.gl, uSize = [W, H], uBall = ball(W), still = reduced.matches; calm += dt; clock += still ? 0 : dt; owed = Math.min(0.1, owed + dt); shake = Math.max(0, shake - dt);
    if (still) { owed = start ? 6 : 0; stir = spin = 0; }
    for (; owed >= STEP; owed -= STEP) {
      // The globe is on a spring. How hard it's jerked is how hard the water gets stirred.
      const was = [...speed], goal = pull ?? (shake > 0 ? [Math.sin(shake * 31) * 13, Math.sin(shake * 23) * 6] : [0, 0]); if (!still) for (const i of [0, 1]) { speed[i] += ((goal[i] - at[i]) * 210 - speed[i] * 13) * STEP; at[i] += speed[i] * STEP; }
      const jerk = [speed[0] - was[0], speed[1] - was[1]], hard = Math.hypot(...jerk); stir = Math.min(1.5, stir * Math.exp(-STEP * 0.62) + hard * 0.0011); spin = Math.max(-1.6, Math.min(1.6, spin * Math.exp(-STEP * 0.40) + jerk[0] * 0.0012));
      const all = { uPlace: k.place.read, uSpeed: k.speed.read, uPage: tex, uSize, uBall, uShove: jerk.map((v) => v * 0.55), uDt: STEP, uClock: clock, uStir: stir, uSpin: spin, uStart: start ? 1 : 0 }; sim.run(k.move, k.speed.write, { ...all, uWhat: 1 }); sim.run(k.move, k.place.write, { ...all, uWhat: 0 }); k.speed.swap(); k.place.swap(); start = false;
    }
    const base = { uPage: tex, uSize, uBall, uClock: clock }; sim.run(k.inside, k.back, base);
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.back.fbo); gl.viewport(0, 0, k.back.w, k.back.h); gl.useProgram(k.flake.p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.place.read.tex); const u = k.flake.at; gl.uniform1i(u('uPlace'), 0); gl.uniform2f(u('uSize'), W, H); gl.uniform3f(u('uBall'), ...uBall); gl.uniform1f(u('uWide'), k.back.w / W); gl.uniform1f(u('uCount'), FLAKES * many.valueAsNumber / 100); for (const f of [0, 1]) { gl.uniform1f(u('uFront'), f); gl.drawArrays(gl.POINTS, 0, FLAKES); } gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    sim.run(k.look, null, { ...base, uInside: k.back, uAt: at });
    return !still && calm < REST || !!pull;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
let from = null;
dragDraws(canvas);
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button')) { from = [e.clientX, e.clientY]; wake(); } });
addEventListener('pointermove', (e) => { if (!from) return; const k = (v) => 46 * Math.tanh(v / 60); pull = [k(e.clientX - from[0]), k(e.clientY - from[1])]; wake(); }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { from = pull = null; });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); shake = 1.1; wake(); });
// #endregion hand
window.__globe = { get frames() { return scene.frames; }, get clock() { return clock; }, get stir() { return stir; }, get kit() { return scene.kit; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where snow can settle', expect: 'pass', why: 'Draw red text with nothing behind it, and count the pixels with ink just below them and none just above',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#e2333f;font:900 60px/70px system-ui">Hill</div>', 240, 70), { data, width, height } = pixels(f), ink = (x, y) => data[(y * width + x) * 4 + 3] > 128; let ledge = 0, inked = 0; for (let y = 6; y < height - 3; y++) for (let x = 0; x < width; x++) { if (ink(x, y)) inked++; if (ink(x, y + 2) && !ink(x, y - 5)) ledge++; } return need(ledge > 50 && ledge < inked, `${ledge} places to land, and ${inked} pixels of ink.`); } },
  { name: 'The water never bunches up', expect: 'pass', why: 'Measure how much the eddies flow into and out of 400 small squares, in plain script, next to the same noise used directly',
    run: async () => { const h = (x, y) => { let a = (x * 123.34) % 1, b = (y * 456.21) % 1; if (a < 0) a++; if (b < 0) b++; const d = a * (a + 45.32) + b * (b + 45.32); return ((a + d) * (b + d)) % 1; }, n = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }, e = 0.25, curl = (x, y) => [(n(x, y + e) - n(x, y - e)) / (2 * e), (n(x - e, y) - n(x + e, y)) / (2 * e)], raw = (x, y) => [n(x, y), n(x + 40, y)], leak = (f) => { let s = 0; for (let k = 0; k < 400; k++) { const x = (k % 20) * 0.37 + 3, y = Math.floor(k / 20) * 0.41 + 5; s += Math.abs(f(x + e, y)[0] - f(x - e, y)[0] + f(x, y + e)[1] - f(x, y - e)[1]); } return s / 400; }; const a = leak(curl), b = leak(raw); return need(a < 1e-9 && b > 0.05, `The eddies leak ${a.toExponential(1)} on average. The plain noise leaks ${b.toFixed(2)}.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Let it snow</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Let it go'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
