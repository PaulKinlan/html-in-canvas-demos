// A form written with a finger in the mist on a window. You see the city through the letters. Drips start at the bottoms
// of the letters and run down, clearing a path as they go. Draw on it, or breathe on it and it mists over again.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('pane'), page = $('page'), rain = $('rain');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SIDE = 16, DROPS = SIDE * SIDE, STEP = 1 / 60, REST = 30, SILL = 152;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
const float SILL = ${SILL}.0;
`;
// #region city
const CITY = COMMON + `
uniform vec2 uSize; uniform float uClock;
vec3 lamp(float h) { return h < 0.45 ? vec3(1.0, 0.62, 0.26) : h < 0.65 ? vec3(1.0, 0.86, 0.66) : h < 0.80 ? vec3(0.35, 0.72, 1.0) : h < 0.92 ? vec3(1.0, 0.22, 0.30) : vec3(0.25, 1.0, 0.62); }
void main() {
  vec2 p = vUv * uSize; float street = uSize.y - SILL - 74.0; vec3 c = mix(vec3(0.030, 0.042, 0.100), vec3(0.120, 0.075, 0.120), smoothstep(0.0, street, p.y));
  // Three rows of buildings, and the lights that are on in them.
  for (int i = 0; i < 3; i++) { float k = float(i), w = 62.0 - 6.0 * k, x = p.x + 23.0 * k * k + 11.0, n = floor(x / w), top = street - (500.0 - 130.0 * k) * (0.45 + 0.75 * hash(vec2(n, k + 1.0))); if (p.y > top && fract(x / w) < 0.93) { c = mix(vec3(0.040, 0.042, 0.082), vec3(0.018, 0.018, 0.034), k * 0.5) * (1.0 + 0.6 * (1.0 - smoothstep(top, top + 160.0, p.y))); vec2 g = vec2(7.0 + k, 10.0 + 2.0 * k), cell = floor(vec2(fract(x / w) * w, p.y - top) / g), o = fract(vec2(fract(x / w) * w, p.y - top) / g); float h = hash(cell + n * 7.1 + k * 31.0); if (h > 0.70 && abs(o.x - 0.5) < 0.30 && abs(o.y - 0.5) < 0.32) c += mix(vec3(1.0, 0.70, 0.36), vec3(0.62, 0.80, 1.0), step(0.93, h)) * (0.35 + 0.65 * hash(cell + 3.0)) * (0.45 + 0.22 * k); } }
  // Shop signs and street lamps, and then cars going past.
  for (int i = 0; i < 11; i++) { float k = float(i), h = hash(vec2(k, 5.0)); vec2 at = vec2((k + 0.2 + 0.6 * h) / 11.0 * uSize.x, street - 14.0 - 92.0 * hash(vec2(k, 8.0))), d = abs(p - at) - vec2(3.0 + 6.0 * hash(vec2(k, 2.0)), 5.0 + 13.0 * h * h); c += lamp(hash(vec2(k, 11.0))) * 1.25 * smoothstep(1.0, 0.0, max(d.x, d.y)); }
  if (p.y > street) { float down = p.y - street; c = vec3(0.018, 0.018, 0.030) + vec3(0.05, 0.035, 0.03) * noise(vec2(p.x * 0.05, down * 0.5)); for (int i = 0; i < 11; i++) { float k = float(i), h = hash(vec2(k, 5.0)); float x = (k + 0.2 + 0.6 * h) / 11.0 * uSize.x; c += lamp(hash(vec2(k, 11.0))) * 0.26 * exp(-sq((p.x - x + (noise(vec2(k, down * 0.35)) - 0.5) * 7.0) / 6.0)) * exp(-down / 46.0); } }
  for (int i = 0; i < 7; i++) { float k = float(i), way = mod(k, 2.0) * 2.0 - 1.0, x = mod(hash(vec2(k, 21.0)) * 700.0 + way * uClock * (17.0 + 13.0 * hash(vec2(k, 22.0))), uSize.x + 160.0) - 80.0, y = street + (way > 0.0 ? 30.0 : 12.0); for (int j = 0; j < 2; j++) { vec2 d = p - vec2(x + float(j) * 7.0, y); vec3 hue = way > 0.0 ? vec3(1.0, 0.10, 0.09) : vec3(1.0, 0.95, 0.80); c += hue * (1.7 * smoothstep(3.0, 1.6, length(d)) + 0.18 * exp(-length(d) / 9.0)); } }
  outColor = vec4(min(c, 1.0), 1);
}`;
// #endregion city
// #region drops
// 256 drops, one texel each: where it is, how big it is and how fast it's going. A dead one tries one random spot at each
// step, and if that's the bottom edge of a letter it starts again there. It never needs a list of where the letters are.
const DRIP = COMMON + `
uniform sampler2D uDrops, uPage, uMist; uniform vec2 uSize; uniform float uDt, uTime, uRain;
float ink(vec2 p) { return texture(uPage, p / uSize).a; }
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); vec2 id = vec2(at); vec4 d = texelFetch(uDrops, at, 0); float r1 = hash(id * 0.37 + fract(uTime * vec2(7.13, 3.71)) * 19.0), r2 = hash(id * 0.71 + fract(uTime * vec2(5.31, 9.17)) * 23.0), r3 = hash(id + fract(uTime * 3.3) * 11.0); float floor1 = uSize.y - SILL;
  if (d.z < 0.5) {
    vec2 egg = vec2(16.0 + r1 * (uSize.x - 32.0), 16.0 + r2 * (floor1 - 36.0)); bool foot = ink(egg) > 0.5 && ink(egg + vec2(0, 5)) < 0.5;
    if (foot && hash(id + 8.0) < 0.20 + 0.25 * uRain) d = vec4(egg + vec2(0, 2), 2.0 + 1.6 * r3, 0); else if (!foot && hash(id + 8.0) > 0.92 - 0.42 * uRain && r3 < 0.004) d = vec4(egg, 1.4 + 2.2 * hash(id + r1), 0);
  } else {
    // It sticks until it's heavy enough. Then it runs, picks up the mist in its way and leaves some of itself behind.
    d.z += uDt * (0.004 + 0.075 * uRain) * (0.2 + 1.6 * hash(id) * hash(id)); float heavy = max(d.z - 3.1 - 0.9 * hash(id + 5.0), 0.0), slip = smoothstep(0.30, 0.62, noise(vec2(uTime * 1.7, id.x * 7.0 + id.y * 131.0))), want = heavy * 95.0 * slip; d.w += (want - d.w) * min(uDt * 7.0, 1.0); if (d.w < 0.4) d.w = 0.0;
    float m = texture(uMist, (d.xy + vec2(0, d.z + 2.0)) / uSize).r; d.z += d.w * uDt * (0.016 * m - 0.0085); d.y += d.w * uDt; d.x += (noise(vec2(d.y * 0.045, id.x * 3.0 + id.y * 57.0)) - 0.5) * d.w * uDt * 0.7; d.x = clamp(d.x, 15.0, uSize.x - 15.0); d.z = min(d.z, 7.0); if (d.y > floor1 + 6.0) d = vec4(0);
  }
  outColor = d;
}`;
const DROP_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uDrops; uniform vec2 uSize; uniform float uWide, uFlip, uGrow; out vec3 vDrop; out vec2 vAt; out float vReach;
void main() { vec4 d = texelFetch(uDrops, ivec2(gl_VertexID % ${SIDE}, gl_VertexID / ${SIDE}), 0); vDrop = vec3(d.z, d.w, float(gl_VertexID)); vAt = d.xy; vReach = d.z * uGrow + 2.0; vec2 s = d.xy / uSize * 2.0 - 1.0; if (d.z < 0.5) s = vec2(9); gl_Position = vec4(s.x, s.y * uFlip, 0, 1); gl_PointSize = 2.0 * vReach * uWide; }`;
const WIPE_F = `#version 300 es
precision highp float; in vec3 vDrop; in vec2 vAt; in float vReach; out vec4 outColor; void main() { vec2 q = (gl_PointCoord * 2.0 - 1.0) * vReach; float a = smoothstep(vDrop.x * 1.05, vDrop.x * 0.75, length(q)); outColor = vec4(0, a * step(1.0, vDrop.y), 0, a); }`;
const DROP_F = `#version 300 es
precision highp float; in vec3 vDrop; in vec2 vAt; in float vReach; uniform sampler2D uCity; uniform vec2 uSize; out vec4 outColor;
void main() {
  // A drop is a tiny lens, so what you see in it is the city upside down.
  vec2 q = (gl_PointCoord * 2.0 - 1.0) * vReach / vDrop.x; float run = min(vDrop.y / 60.0, 1.0); q.y *= q.y < 0.0 ? 1.0 - 0.34 * run : 1.0; q.x *= 1.0 + 0.28 * run * smoothstep(0.2, -1.0, q.y) + 0.06; float r = length(q); if (r > 1.0) discard; vec2 n = q * (0.35 + 0.65 * r * r); float z = sqrt(1.0 - r * r);
  vec3 c = textureLod(uCity, (vAt - vec2(n.x * 95.0, n.y * 150.0)) / uSize, 1.6).rgb * 1.35 + vec3(0.02, 0.025, 0.04); c *= 0.42 + 0.72 * smoothstep(0.0, 0.62, z); c += vec3(0.55, 0.65, 0.85) * 0.30 * smoothstep(0.35, 1.0, q.y) * z; c += vec3(1.0) * 0.85 * exp(-dot(q - vec2(-0.36, -0.42), q - vec2(-0.36, -0.42)) * 26.0); float a = smoothstep(1.0, 0.90, r); outColor = vec4(c * a, a);
}`;
// #endregion drops
// #region mist
const MIST = COMMON + `
uniform sampler2D uMist, uPage; uniform vec2 uSize; uniform vec4 uFinger; uniform vec2 uWas; uniform float uDt, uBreath, uStart, uGrowth;
void main() {
  vec2 p = vUv * uSize; vec4 m = texture(uMist, vUv); float wet = m.g * exp(-uDt / 9.0), mist = m.r; if (uStart > 0.5) { mist = 1.0; wet = 0.0; }
  // It comes back slowly. The words are wiped off again at every step, so when one's deleted its ghost stays for a bit.
  mist += (1.0 - mist) * (1.0 - exp(-uDt * uGrowth)) + uBreath * uDt * 2.4 * smoothstep(210.0, 60.0, length(p - vec2(uSize.x * 0.5, 230.0)) + 40.0 * noise(p * 0.03)); mist = min(mist, 1.0);
  float ink = texture(uPage, vUv).a; if (p.y < uSize.y - SILL) mist = min(mist, 1.0 - smoothstep(0.15, 0.75, ink));
  if (uFinger.z > 0.5) { vec2 a = uWas, b = uFinger.xy, ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0), d = length(p - a - ab * t); mist = min(mist, smoothstep(9.0, 13.0, d + 1.5 * noise(p * 0.4))); }
  outColor = vec4(mist, wet, 0, 1);
}`;
// #endregion mist
// #region look
const LOOK = COMMON + `
uniform sampler2D uMist, uCity, uPage; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; float edge = uSize.y - SILL; vec3 c;
  if (p.y < edge) {
    vec4 m = texture(uMist, vUv); vec2 g = vec2(texture(uMist, vUv + vec2(1.2, 0) * f).r - texture(uMist, vUv - vec2(1.2, 0) * f).r, texture(uMist, vUv + vec2(0, 1.2) * f).r - texture(uMist, vUv - vec2(0, 1.2) * f).r);
    // Wiped glass isn't dry. There's a thin film on it, and beads where a drip has been.
    vec2 film = (vec2(noise(p * 0.09), noise(p * 0.09 + 40.0)) - 0.5) * 7.0 + g * 16.0; vec3 clear = textureLod(uCity, (p + film) * f, 0.6).rgb * 1.12;
    vec2 cell = floor(p / 5.5), o = (fract(p / 5.5) - 0.5 - 0.5 * (vec2(hash(cell), hash(cell + 9.0)) - 0.5)) * 5.5; float size = 0.7 + 1.5 * hash(cell + 4.0), bead = step(0.62, hash(cell + 2.0)) * step(hash(cell + 6.0) * 0.8, m.g) * smoothstep(size, size - 0.7, length(o)); clear = mix(clear, textureLod(uCity, (p - o * 26.0) * f, 2.0).rgb * 1.3 + 0.35 * smoothstep(1.0, 0.0, length(o / size + vec2(0.35, 0.4))), bead);
    // Mist is thousands of drops too small to see, so it's a blur with some light of its own.
    float grain = noise(p * 1.9) * 0.5 + noise(p * 0.75) * 0.5; vec3 blur = textureLod(uCity, vUv + (vec2(grain) - 0.5) * 5.0 * f, 4.6).rgb * 0.55 + textureLod(uCity, vUv, 6.0).rgb * 0.75, mist = blur * 1.25 + vec3(0.135, 0.155, 0.205) * (0.82 + 0.36 * grain) + vec3(0.05) * (1.0 - vUv.y);
    c = mix(clear, mist, m.r); float rim = length(g); c += vec3(0.65, 0.75, 0.95) * (max(-g.y - g.x * 0.4, 0.0) * 0.20) ; c *= 1.0 - 0.30 * max(g.y, 0.0) * step(0.01, rim);
    // The frame.
    float bar = min(min(p.x, uSize.x - p.x), p.y); c *= 0.30 + 0.70 * smoothstep(9.0, 26.0, bar); if (bar < 11.0) c = vec3(0.13, 0.115, 0.115) * (0.7 + 0.5 * smoothstep(0.0, 11.0, bar)) + textureLod(uCity, vUv, 6.0).rgb * 0.18 * smoothstep(6.0, 11.0, bar);
  } else {
    // The sill, with some of the light from outside on it.
    float down = p.y - edge; float grain = noise(vec2(p.x * 0.014 + noise(p * vec2(0.01, 0.06)) * 2.0, p.y * 0.55)); c = mix(vec3(0.150, 0.105, 0.085), vec3(0.075, 0.050, 0.044), down / SILL) * (0.65 + 0.7 * grain); c += textureLod(uCity, vec2(vUv.x, (edge - 60.0 - down * 0.7) * f.y), 5.5).rgb * 0.42 * exp(-down / 70.0); c *= 0.45 + 0.55 * smoothstep(0.0, 9.0, down); c += vec3(0.35, 0.36, 0.42) * exp(-sq((down - 9.0) / 1.2)) * 0.5;
    vec4 t = texture(uPage, vUv); c *= 1.0 - 0.6 * texture(uPage, vUv - vec2(1.0, 4.0) * f).a * (1.0 - t.a); c = mix(c, t.rgb / max(t.a, 0.01) * (0.90 + 0.10 * noise(p * vec2(0.3, 0.8))), t.a);
  }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, start = true, breath = 0, steps = 0, held = false;
/** Every bit of line you've drawn that isn't on the glass yet. A quick one can start and finish between two frames. */
const lines = [];
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
const scene = pageScene(canvas, page, {
  name: 'misted-window', status: $('status'),
  setup({ sim, W, H }) {
    const gl = sim.gl, k = { none: gl.createVertexArray(), wipe: program(gl, DROP_V, WIPE_F), drop: program(gl, DROP_V, DROP_F), pCity: sim.program(CITY), pDrip: sim.program(DRIP), pMist: sim.program(MIST), pLook: sim.program(LOOK), drops: sim.pair(SIDE, SIDE, 'rgba16f', 'nearest'), mist: sim.pair(W, H, 'rgba16f'), city: sim.target(W, H) };
    gl.bindTexture(gl.TEXTURE_2D, k.city.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
    k.free = () => { sim.free(k.drops, k.mist, k.city); for (const n of ['wipe', 'drop', 'pCity', 'pDrip', 'pMist', 'pLook']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.none); }; start = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H, w }) {
    const gl = sim.gl, uSize = [W, H], still = reduced.matches, uRain = rain.valueAsNumber / 100; calm += dt; clock += still ? 0 : dt; owed = Math.min(0.1, owed + dt);
    const points = (prog, target, wide, flip, grow, city) => { gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null); gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight); gl.useProgram(prog.p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, k.city.tex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.drops.read.tex); gl.uniform1i(prog.at('uDrops'), 0); if (city) gl.uniform1i(prog.at('uCity'), 1); gl.uniform2f(prog.at('uSize'), W, H); gl.uniform1f(prog.at('uWide'), wide); gl.uniform1f(prog.at('uFlip'), flip); gl.uniform1f(prog.at('uGrow'), grow); gl.drawArrays(gl.POINTS, 0, DROPS); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
    // With reduced motion you see it as it is after ten seconds of rain, and nothing runs.
    let n = still ? (start ? 600 : 0) : Math.floor(owed / STEP); owed = still ? 0 : owed - n * STEP; const quick = still && !start; for (let i = 0; i < n || lines.length || (quick && i < 1); i++, steps++) {
      const [a, b] = lines.shift() ?? [], rub = b ? [...b, 1, 0] : [0, 0, 0, 0];
      if (!quick && i < n) { sim.run(k.pDrip, k.drops.write, { uDrops: k.drops.read, uPage: tex, uMist: k.mist.read, uSize, uDt: STEP, uTime: (steps % 3001) / 60, uRain }); k.drops.swap(); }
      sim.run(k.pMist, k.mist.write, { uMist: k.mist.read, uPage: tex, uSize, uFinger: rub, uWas: a ?? [0, 0], uDt: i < n || quick ? STEP : 0, uBreath: breath > 0 ? 1 : 0, uStart: start ? 1 : 0, uGrowth: still ? 9 : 0.13 }); k.mist.swap(); start = false; breath = Math.max(0, breath - STEP); points(k.wipe, k.mist.read, 1, 1, 1);
    }
    sim.run(k.pCity, k.city, { uSize, uClock: clock }); gl.bindTexture(gl.TEXTURE_2D, k.city.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
    sim.run(k.pLook, null, { uMist: k.mist.read, uCity: k.city, uPage: tex, uSize }); points(k.drop, null, gl.drawingBufferWidth / W, -1, 1, true);
    return !still && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
let last = [0, 0];
const spot = (e) => { const r = canvas.getBoundingClientRect(), at = [e.clientX - r.left, e.clientY - r.top]; lines.push([held ? last : at, at]); held = true; last = at; wake(); };
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button')) spot(e); });
addEventListener('pointermove', (e) => { if (held) for (const one of e.getCoalescedEvents?.() ?? []) spot(one); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); breath = 1.1; wake(); });
// #endregion hand
window.__mist = { get frames() { return scene.frames; }, get kit() { return scene.kit; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where a drip can start', expect: 'pass', why: 'Draw a word with nothing behind it, and count the pixels with ink in them and none 5 pixels lower down. Do it again for an empty heading',
    run: async () => { const count = async (word) => { const f = await drawn(`<div drawable style="margin:0;width:240px;height:110px;color:#000;font:700 100px/110px system-ui">${word}</div>`, 240, 110), { data, width, height } = pixels(f); let n = 0; for (let y = 0; y < height - 5; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 128 && data[((y + 5) * width + x) * 4 + 3] < 128) n++; return n; }; const a = await count('Stay'), b = await count(''); return need(a > 300 && b === 0, `${a} places under "Stay", and ${b} when it's empty.`); } },
  { name: 'An empty part of the form can be drawn on', expect: 'pass', why: 'Put an empty box inside a drawable element and look for ink. There should be none, so it takes your finger and shows nothing',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:200px;height:80px"><div style="height:80px;touch-action:none"></div></div>', 200, 80), { data } = pixels(f); let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) n++; return need(n === 0, `${n} pixels.`); } },
  { name: 'Typing raises one paint event for the form', expect: 'pass', why: 'Change the text and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Stay</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Gone'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
