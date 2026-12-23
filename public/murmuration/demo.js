// A flock of birds that lands as a page. There are 40,960 of them. On the ground they're the ink of a
// form, and when something scares them they're a flock that turns together until it's time to land.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('dusk'), page = $('page'), up = $('up'), clap = $('clap');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ACROSS = 160, DOWN = 256, BIRDS = ACROSS * DOWN, PLAN = 512, CELL = 8, STEP = 1 / 60;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;

// #region perch
// Where there's ink to stand on. x is how much this spot wants birds, y is the ink, z is ink that has just
// gone and w is the ink from before. Its smaller copies (mipmaps) say how much there is in each quarter of
// the page, and each quarter of that.
const INK = `
uniform sampler2D uPage, uWas; uniform float uFirst;
void main() {
  vec4 t = texture(uPage, vUv); float ink = smoothstep(0.30, 0.65, t.a - max(t.r, max(t.g, t.b))), was = uFirst > 0.5 ? 0.0 : texelFetch(uWas, ivec2(gl_FragCoord.xy), 0).y;
  float fresh = ink * (1.0 - was); outColor = vec4(fresh > 0.4 ? fresh : ink * 0.0015, ink, was * (1.0 - ink), was);
}`;
// A bird keeps its place while there's still ink under it. The others, and enough of the rest to fill what's
// new, find a place by going down through the copies, choosing a quarter each time by how much ink it has.
const GOAL = COMMON + `
uniform sampler2D uGoal, uInk; uniform vec2 uSize; uniform float uSeed, uFirst;
void main() {
  vec4 old = texelFetch(uGoal, ivec2(gl_FragCoord.xy), 0), all = texelFetch(uInk, ivec2(0), ${Math.log2(PLAN)}); vec2 id = gl_FragCoord.xy + uSeed * 17.31;
  vec2 at = (old.xy * 512.0 + uSize * 0.5) / uSize; float under = texelFetch(uInk, ivec2(at * ${PLAN}.0), 0).y;
  float want = all.x / max(all.y, 1e-6), spare = all.z / max(all.w, 1e-6), join = clamp((want - spare) / max(1.0 - spare, 0.01), 0.0, 1.0);
  if (uFirst < 0.5 && under > 0.2 && hash(id * 0.713) > join) { outColor = old; return; }
  vec2 u = vec2(hash(id), hash(id.yx + 5.7)); ivec2 c = ivec2(0);
  for (int l = ${Math.log2(PLAN) - 1}; l >= 0; l--) {
    c *= 2; float a = texelFetch(uInk, c, l).x, b = texelFetch(uInk, c + ivec2(1, 0), l).x, d = texelFetch(uInk, c + ivec2(0, 1), l).x, e = texelFetch(uInk, c + ivec2(1, 1), l).x;
    float left = (a + d) / max(a + b + d + e, 1e-9); if (u.x < left) u.x /= left; else { u.x = (u.x - left) / max(1.0 - left, 1e-6); c.x++; a = b; d = e; }
    float top = a / max(a + d, 1e-9); if (u.y < top) u.y /= top; else { u.y = (u.y - top) / max(1.0 - top, 1e-6); c.y++; }
  }
  outColor = vec4(((vec2(c) + clamp(u, 0.0, 1.0)) / ${PLAN}.0 * uSize - uSize * 0.5) / 512.0, 0, 1);
}`;
// #endregion perch

// #region flock
// How a bird moves. w says what it's doing: more than 0 is the seconds left in the air, 0 is going home, and
// -1 is standing on the page. In the air it watches the birds round it through a coarse grid of the flock.
const FLY = COMMON + `
uniform sampler2D uAt, uGo, uGoal, uGrid; uniform vec2 uSize; uniform vec4 uScare, uClap; uniform float uTime, uUp, uStart;
vec2 swirl(vec2 p) { float e = 0.35; return vec2(noise(p + vec2(0, e)) - noise(p - vec2(0, e)), noise(p - vec2(e, 0)) - noise(p + vec2(e, 0))) / e; }
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); vec4 go = texelFetch(uGo, me, 0); vec2 at = texelFetch(uAt, me, 0).xy * 512.0 + uSize * 0.5, home = texelFetch(uGoal, me, 0).xy * 512.0 + uSize * 0.5;
  float a = hash(vec2(me) + 0.5), b = hash(vec2(me.yx) + 9.1), left = go.w; vec2 v = go.xy * 256.0;
  if (uStart > 0.5) { outColor = vec4(cos(a * 6.3) * 0.4, sin(a * 6.3) * 0.2, 0, uStart > 1.5 ? -1.0 : 0.8 + 2.6 * b); return; }
  // Something moved near this bird, or the clap has just reached it.
  vec2 from = at - uScare.xy; float near = length(from);
  if (uScare.w > 0.5 && near < uScare.z && left < 1.0) { left = 1.2 + 2.2 * a; v += normalize(from + 0.01) * (260.0 - near) * (0.4 + 0.6 * b) + vec2(0, -60); }
  float heard = uClap.z * 800.0 - distance(at, uClap.xy); if (uClap.w > 0.5 && heard > 0.0 && heard < 90.0 && left <= 0.0) { left = 3.2 + 4.2 * b * b + a; v = vec2(a - 0.5, -0.6 - b * 0.7) * 260.0; }
  if (a < uUp) left = max(left, 0.4 + b);
  if (left < 0.0) { if (distance(at, home) < 2.5) { outColor = vec4(0, 0, 0, -1); return; } left = 0.15 * a; v = vec2(a - 0.5, -0.5) * 120.0; }
  left = max(0.0, left - ${STEP.toFixed(5)});
  if (left > 0.0) {
    vec2 cell = at / uSize; vec4 g = texture(uGrid, cell); vec2 e = 2.0 / vec2(textureSize(uGrid, 0));
    vec2 crowd = vec2(texture(uGrid, cell + vec2(e.x, 0)).z - texture(uGrid, cell - vec2(e.x, 0)).z, texture(uGrid, cell + vec2(0, e.y)).z - texture(uGrid, cell - vec2(0, e.y)).z);
    // The flock's own place in the sky: two long bodies that cross, join and pull apart.
    float s = uTime * 0.55 + (b < 0.36 ? 2.2 + 0.7 * sin(uTime * 0.31) : 0.0); vec2 mid = uSize * (vec2(0.5, 0.38) + vec2(0.19, 0.17) * vec2(sin(s), sin(s * 1.7 + 0.6))), away = mid - at;
    float lean = 0.7 * sin(uTime * 0.4); vec2 r = mat2(cos(lean), -sin(lean), sin(lean), cos(lean)) * away; float far = length(r / (uSize.x * vec2(0.30, 0.16)));
    vec2 to = v; if (g.z > 0.02) to = mix(v, g.xy / g.z * 256.0, 0.75);
    to += normalize(away + 0.01) * 95.0 * smoothstep(0.35, 1.6, far) + swirl(at / 95.0 + vec2(uTime * 0.35, a * 0.5)) * 85.0 + vec2(smoothstep(50.0, 0.0, at.x) - smoothstep(-50.0, 0.0, at.x - uSize.x), smoothstep(50.0, 0.0, at.y) - smoothstep(-90.0, 0.0, at.y - uSize.y)) * 150.0 - crowd * min(26.0, 60.0 / max(g.z, 1.0)) + (vec2(a, b) - 0.5) * 34.0;
    v += (to - v) * ${(1 - Math.exp(-STEP * 4.2)).toFixed(5)}; float fast = length(v); v *= clamp(fast, 75.0, 230.0) / max(fast, 1.0);
  } else {
    vec2 way = home - at; float far = length(way); if (far < 1.6) { outColor = vec4(0, 0, 0, -1); return; }
    vec2 to = way / far * min(40.0 + far * 3.4, 270.0) + swirl(at / 60.0 + uTime * 0.4) * min(far, 90.0) * 0.8;
    v += (to - v) * ${(1 - Math.exp(-STEP * 7)).toFixed(5)}; if (far < 14.0) v = mix(v, way / far * min(20.0 + far * 8.0, length(v) + 10.0), 0.4);
  }
  outColor = vec4(v / 256.0, 0, left);
}`;
const MOVE = COMMON + `
uniform sampler2D uAt, uGo, uGoal; uniform vec2 uSize; uniform float uStart;
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); vec4 at = texelFetch(uAt, me, 0), go = texelFetch(uGo, me, 0); float a = hash(vec2(me) + 0.5), b = hash(vec2(me.yx) + 9.1);
  if (uStart > 0.5) at = vec4((vec2(0.27 * (sqrt(a) * cos(b * 6.3)), -0.14 + 0.11 * sqrt(a) * sin(b * 6.3)) * uSize.x) / 512.0, 0, 1);
  outColor = go.w < 0.0 ? texelFetch(uGoal, me, 0) : vec4(at.xy + go.xy * 0.5 * ${STEP.toFixed(5)}, 0, 1);
}`;
const BLUR = `
uniform sampler2D uFrom; uniform vec2 uStep;
void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -4; i <= 4; i++) { float k = exp(-float(i * i) / 7.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }`;
// #endregion flock

// #region draw
// Both of these draw one point for each bird: once into the coarse grid, adding up, and once on the screen.
const POINT = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uAt, uGo; uniform vec2 uSize; uniform float uTime, uDpr, uCount; out vec4 vGo; out vec3 vBird; ${COMMON}
void main() {
  ivec2 me = ivec2(gl_VertexID % ${ACROSS}, gl_VertexID / ${ACROSS}); vec2 at = texelFetch(uAt, me, 0).xy * 512.0 + uSize * 0.5; vGo = texelFetch(uGo, me, 0);
  float a = hash(vec2(me) + 0.5), b = hash(vec2(me.yx) + 9.1); gl_Position = vec4(at / uSize * 2.0 - 1.0, 0, 1); if (uCount < 0.5) gl_Position.y *= -1.0;
  // Dark bands run through a flock as the birds bank one after another and show their backs.
  float air = smoothstep(-1.0, 0.25, vGo.w), bank = smoothstep(0.30, 0.75, noise(at / 70.0 + vec2(uTime * 1.3, -uTime * 0.6))), deep = 0.5 + 0.5 * sin(uTime * 0.8 + a * 6.3);
  float wide = mix(2.1, mix(3.0, 6.6, b * b * 0.6 + deep * 0.4) * (0.85 + 0.3 * bank), air); vBird = vec3(air, fract(uTime * (3.0 + b * 2.5) + a), mix(1.0, 0.45 + 0.55 * bank, air));
  gl_PointSize = uCount > 0.5 ? 1.0 : wide * uDpr;
}`;
const COUNT = `#version 300 es
precision highp float; in vec4 vGo; in vec3 vBird; out vec4 outColor;
void main() { bool sits = vGo.w < 0.0; outColor = sits ? vec4(0, 0, 0, 1) : vec4(vGo.xy, 1, 0); }`;
const BIRD = `#version 300 es
precision highp float; in vec4 vGo; in vec3 vBird; out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0, way = normalize(vGo.xy + vec2(0.001, 0)); float e = fwidth(p.x) * 1.1;
  vec2 q = vec2(dot(p, way), abs(dot(p, vec2(-way.y, way.x)))); float flap = sin(vBird.y * 6.2832), span = 0.62 + 0.34 * flap;
  // Two swept wings and a body.
  float wing = max(abs(q.x + q.y * 0.75 - 0.20) - 0.24 * (1.0 - q.y / 1.05), q.y - span), body = length(q * vec2(0.62, 1.9)) - 0.40;
  float d = mix(length(p) - 0.86, min(wing, body), step(0.01, vBird.x)), k = smoothstep(e, -e, d) * vBird.z; if (k < 0.01) discard;
  outColor = vec4(vec3(0.075, 0.055, 0.115) * k, k);
}`;
const SKY = COMMON + `
uniform vec2 uSize;
void main() {
  vec2 p = vUv; float y = p.y; vec3 c = mix(vec3(0.42, 0.50, 0.68), vec3(0.80, 0.68, 0.74), smoothstep(0.0, 0.42, y)); c = mix(c, vec3(1.0, 0.72, 0.52), smoothstep(0.35, 0.75, y)); c = mix(c, vec3(1.0, 0.55, 0.30), smoothstep(0.72, 1.05, y));
  vec2 q = vec2(p.x * uSize.x, p.y * uSize.y) / 150.0; float n = 0.0, w = 0.5; vec2 s = q * vec2(0.55, 2.6) + vec2(3.1, 0.0); for (int i = 0; i < 5; i++) { n += noise(s) * w; s = s * 2.03 + 7.7; w *= 0.5; }
  float cloud = smoothstep(0.48, 0.80, n); c = mix(c, mix(vec3(1.0, 0.86, 0.80), vec3(1.0, 0.80, 0.56), y), cloud * 0.55);
  vec2 sun = vec2((p.x - 0.72) * uSize.x, (p.y - 0.80) * uSize.y); float r = length(sun); c += vec3(1.0, 0.62, 0.28) * (0.42 * exp(-r / 150.0)); c = mix(c, vec3(1.0, 0.93, 0.76), smoothstep(41.0, 39.0, r) * 0.85);
  outColor = vec4(c, 1);
}`;
const LOOK = COMMON + `
uniform sampler2D uSky, uPage, uGrid;
void main() {
  vec3 c = texture(uSky, vUv).rgb; vec4 t = texture(uPage, vUv), g = texture(uGrid, vUv);
  float bright = max(t.r, max(t.g, t.b)); c = mix(c, t.rgb / max(t.a, 0.01), t.a * smoothstep(0.35, 0.8, bright));     // a selection, or the caret
  c = mix(c, vec3(0.075, 0.055, 0.115), (t.a - bright) * smoothstep(1.0, 9.0, g.w) * 0.85);                            // the print, only where birds are standing
  c *= 1.0 - 0.10 * clamp(g.z * 0.06, 0.0, 1.0); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// #endregion draw

function pointProgram(gl, fragment) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, POINT], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return p;
}

// #region run
let clock = 0, owed = 0, start = 1, seed = 0, calm = 0, clapped = 9, clapAt = [0, 0], scare = null;
function birds(gl, k, p, target, W, H, dpr) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null); gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight);
  gl.useProgram(p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, target ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  if (target) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  [['uAt', k.at.read], ['uGo', k.go.read]].forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(gl.getUniformLocation(p, n), i); });
  const f = (n, ...v) => gl[`uniform${v.length}f`](gl.getUniformLocation(p, n), ...v); f('uSize', W, H); f('uTime', clock % 600); f('uDpr', dpr); f('uCount', target ? 1 : 0);
  gl.drawArrays(gl.POINTS, 0, BIRDS); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const scene = pageScene(canvas, page, {
  name: 'murmuration', status: $('status'),
  setup({ sim, W, H }) {
    const gl = sim.gl, P = { ink: INK, goalFor: GOAL, fly: FLY, move: MOVE, blur: BLUR, sky: SKY, look: LOOK }, k = { none: gl.createVertexArray() };
    for (const n in P) k[n] = sim.program(P[n]);
    k.count = pointProgram(gl, COUNT); k.bird = pointProgram(gl, BIRD);
    for (const n of ['at', 'go', 'goal']) k[n] = sim.pair(ACROSS, DOWN, 'rgba16f', 'nearest');
    k.plan = sim.pair(PLAN, PLAN, 'rgba16f', 'nearest'); k.grid = sim.pair(Math.ceil(W / CELL), Math.ceil(H / CELL), 'rgba16f'); k.back = sim.target(Math.round(W), Math.round(H));
    sim.run(k.sky, k.back, { uSize: [W, H] });
    k.free = () => { sim.free(k.at, k.go, k.goal, k.plan, k.grid, k.back); for (const n in P) gl.deleteProgram(k[n].p); gl.deleteProgram(k.count); gl.deleteProgram(k.bird); gl.deleteVertexArray(k.none); };
    start = 1; calm = 0; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H, w }) {
    const gl = sim.gl, uSize = [W, H], still = reduced.matches;
    if (changed || start) {
      sim.run(k.ink, k.plan.write, { uPage: tex, uWas: k.plan.read, uFirst: start }); k.plan.swap();
      gl.bindTexture(gl.TEXTURE_2D, k.plan.read.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST); gl.generateMipmap(gl.TEXTURE_2D);
      sim.run(k.goalFor, k.goal.write, { uGoal: k.goal.read, uInk: k.plan.read, uSize, uSeed: ++seed % 50, uFirst: start }); k.goal.swap();
    }
    clock += dt; calm += dt; owed = Math.min(0.25, owed + dt); if (start) owed = Math.max(owed, STEP);
    const share = calm > 60 || still ? 0 : up.valueAsNumber / 100;
    for (; owed >= STEP; owed -= STEP) {
      sim.run(k.fly, k.go.write, { uAt: k.at.read, uGo: k.go.read, uGoal: k.goal.read, uGrid: k.grid.read, uSize, uTime: (clock - owed) % 600, uUp: share, uStart: still ? 2 : start, uScare: scare && !still ? [...scare, 1] : [0, 0, 0, 0], uClap: [...clapAt, clapped, clapped < 2 && !still ? 1 : 0] }); k.go.swap();
      sim.run(k.move, k.at.write, { uAt: k.at.read, uGo: k.go.read, uGoal: k.goal.read, uSize, uStart: start }); k.at.swap(); start = 0; clapped += STEP;
    }
    scare = null;
    birds(gl, k, k.count, k.grid.write, W, H, 1); k.grid.swap();
    sim.run(k.blur, k.grid.write, { uFrom: k.grid.read, uStep: [1 / k.grid.w, 0] }); k.grid.swap(); sim.run(k.blur, k.grid.write, { uFrom: k.grid.read, uStep: [0, 1 / k.grid.h] }); k.grid.swap();
    sim.run(k.look, null, { uSky: k.back, uPage: tex, uGrid: k.grid.read });
    birds(gl, k, k.bird, null, W, H, w / W);
    return !still && (share > 0 || calm < (calm > 60 ? 72 : 12));
  },
});
// #endregion run

// #region scare
const wake = () => { calm = 0; scene.wake(); };
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const press = (e) => { if (!e.target.closest('input, button, h2, p')) { scare = [...spot(e), e.type === 'pointerdown' ? 85 : 55]; wake(); } };
canvas.addEventListener('pointerdown', press);
canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') press(e); });
clap.addEventListener('click', () => { const r = clap.getBoundingClientRect(), c = canvas.getBoundingClientRect(); clapAt = [r.left + r.width / 2 - c.left, r.top + r.height / 2 - c.top]; clapped = 0; wake(); });
page.addEventListener('submit', (e) => e.preventDefault());
page.addEventListener('input', wake);
// #endregion scare
window.__birds = { get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; } };

// ---------------------------------------------------------------- live checks
const LINE = '<div drawable style="margin:0;width:240px;height:60px;color:#0e0b1a;font:900 44px/60px system-ui">Come in</div>';
const ink = ({ data }) => { let dark = 0, light = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 120) { if (data[i] < 90) dark++; else if (data[i] > 200) light++; } return { dark, light }; };
const tests = [
  { name: 'Dark ink with no background tells the birds where to stand', expect: 'pass', why: 'Draw a line of dark text with no background and count the pixels with ink and the empty ones',
    run: async () => { const f = await drawn(LINE, 240, 60), p = pixels(f), { dark } = ink(p), all = p.width * p.height; return need(dark > 800 && dark < all / 2, `${dark} of ${all} pixels are ink.`); } },
  { name: 'A selection is in the picture, and it is light, so no bird lands on it', expect: 'pass', why: 'Style ::selection with a light background, give a Highlight the same colour and draw the element. A Highlight is used here so that the check leaves your own selection alone',
    run: async () => {
      if (!window.Highlight) return 'This browser has no CSS highlights, so this was not checked.';
      const f = await drawn(LINE, 240, 60), before = ink(pixels(f)), sheet = new CSSStyleSheet(), range = new Range(); range.selectNodeContents(f.el.firstChild);
      sheet.replaceSync('::highlight(birds-check) { background: #fff0b8; color: #0e0b1a; }'); document.adoptedStyleSheets.push(sheet); CSS.highlights.set('birds-check', new Highlight(range));
      try { await tick(); await tick(); await f.redraw(); await tick(); const after = ink(pixels(f)); return need(after.light > before.light + 500 && Math.abs(after.dark - before.dark) < before.dark * 0.2, `${before.light} light pixels before and ${after.light} after. Ink: ${before.dark} and ${after.dark}.`); }
      finally { CSS.highlights.delete('birds-check'); document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sheet); }
    } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The birds are given new places after it',
    run: async () => {
      const f = await drawn(LINE, 240, 60); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Come on'; });
      return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.');
    } },
];
runTests($('tests'), supported ? tests : []);
