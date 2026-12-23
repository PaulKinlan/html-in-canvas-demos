// A sheet of clear glass with a page hidden in its surface. The page's picture says how bright each point of
// the table should be, solver.js finds the surface that sends the light there, and the mesh below follows
// the light through it. The words on the table are only that light. The page's picture is never drawn.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { SimGL } from '/lib/sim-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
import { Glass } from './solver.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('table'), page = $('page'), status = $('status'), rainbow = $('rainbow'), rays = $('rays');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PW = 360, PH = 450, DEEP = PH / PW;         // the page in CSS pixels, and its depth when it's 1 wide
const HIGH = 0.72, LEAN = 1.16;                    // how high the glass hangs, and how far the light leans on the way down
const EDGE = 0.14;                                // how much table is drawn round the page, as a part of its width

// #region light
// Every grid point of the glass is a ray. It lands at its own place plus the slope of the glass there times
// the distance to the table. The triangle between three rays keeps its light, so if it's squeezed it's brighter.
const RAY = `
uniform sampler2D uP; uniform float uFar, uRainbow;
vec2 slope(ivec2 c) { ivec2 n = textureSize(uP, 0) - 1; return 0.5 * vec2(
  texelFetch(uP, ivec2(min(c.x + 1, n.x), c.y), 0).r - texelFetch(uP, ivec2(max(c.x - 1, 0), c.y), 0).r,
  texelFetch(uP, ivec2(c.x, min(c.y + 1, n.y)), 0).r - texelFetch(uP, ivec2(c.x, max(c.y - 1, 0)), 0).r); }
// Glass bends blue more than red. colour goes from -1 for red to 1 for blue.
vec2 lands(ivec2 c, float colour) { return vec2(c) + 0.5 + slope(c) * uFar * (1.0 + colour * uRainbow); }
`;
const FALL_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${RAY}
uniform int uSkip; uniform vec2 uFrom, uSpan; out vec2 vStart; flat out vec3 vTint;
// Six colours from red to blue. They add up to white.
const vec3 TINTS[6] = vec3[6](vec3(0.50, 0, 0), vec3(0.36, 0.14, 0), vec3(0.14, 0.36, 0), vec3(0, 0.36, 0.14), vec3(0, 0.14, 0.36), vec3(0, 0, 0.50));
void main() {
  // No buffers: a strip for each row of the grid, once for each colour.
  int row = gl_InstanceID / 6, k = gl_InstanceID % 6; ivec2 c = ivec2(gl_VertexID / 2, row + gl_VertexID % 2) * uSkip;
  c = min(c, textureSize(uP, 0) - 1);
  vStart = vec2(c); vTint = TINTS[k];
  vec2 t = lands(c, float(k) / 2.5 - 1.0) / vec2(textureSize(uP, 0)) * vec2(1.0, ${DEEP});
  gl_Position = vec4((t - uFrom) / uSpan * 2.0 - 1.0, 0, 1);
}`;
const FALL_F = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uMean; uniform float uScale; in vec2 vStart; flat in vec3 vTint; out vec4 outColor;
void main() { vec2 a = dFdx(vStart), b = dFdy(vStart); outColor = vec4(vTint * min(abs(a.x * b.y - a.y * b.x) * uScale * texelFetch(uMean, ivec2(0), 0).r, 24.0), 1); }`;
// #endregion light

const GLOW = `
uniform sampler2D uFrom; uniform vec2 uStep;
void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 14.0); s += min(texture(uFrom, vUv + uStep * float(i)).rgb, vec3(3)) * k; w += k; } outColor = vec4(s / w, 1); }`;

const CAMERA = `
uniform vec2 uSize, uMiddle; uniform float uHalf, uZoom, uUpHigh; uniform vec3 uEye, uRight, uUp, uAhead;
const vec3 SUN = vec3(1.0, 0.86, 0.66);
`;
// #region scene
const SCENE = `
uniform sampler2D uFall, uGlow, uP;
${CAMERA}
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 table(vec2 p) {
  vec2 q = p + vec2(0.5, ${DEEP / 2}), u = (q + ${EDGE}) / vec2(${1 + 2 * EDGE}, ${DEEP + 2 * EDGE});
  vec2 inside = step(abs(u - 0.5), vec2(0.5));
  vec3 light = texture(uFall, u).rgb * inside.x * inside.y, glow = texture(uGlow, u).rgb * smoothstep(0.5, 0.38, abs(u.x - 0.5)) * smoothstep(0.5, 0.40, abs(u.y - 0.5));
  float grain = 0.94 + 0.05 * noise(p * 40.0) + 0.05 * noise(p * vec2(9.0, 160.0));
  float far = exp(-dot(p, p) * 0.45);
  return grain * (vec3(0.012, 0.015, 0.026) * (0.4 + far) + SUN * (light * 1.1 + glow * 0.12));
}
// What the glass reflects: a dark room with a tall window of eight panes behind it and two cool lamps.
float box(vec2 p, vec2 half2, float soft) { vec2 d = abs(p) - half2; return smoothstep(soft, -soft, max(d.x, d.y)); }
vec3 room(vec3 d) {
  vec3 c = mix(vec3(0.010, 0.012, 0.022), vec3(0.06, 0.08, 0.13), smoothstep(-0.2, 1.0, d.y));
  vec2 w = d.xz / max(d.y, 0.05) - vec2(-0.10, -0.72), pane = abs(fract(w / vec2(0.22, 0.20) + 0.5) - 0.5);
  c += vec3(0.80, 0.90, 1.0) * box(w, vec2(0.42, 0.38), 0.02) * smoothstep(0.03, 0.07, min(0.5 - pane.x, 0.5 - pane.y)) * 1.5;
  c += vec3(0.25, 0.45, 0.80) * (box(w - vec2(0.85, 0.1), vec2(0.10, 0.9), 0.05) + box(w + vec2(0.95, -0.1), vec2(0.06, 0.9), 0.05));
  return c;
}
vec2 slopeAt(vec2 g) {
  vec2 n = vec2(textureSize(uP, 0)), c = clamp(g * n - 0.5, vec2(1), n - 3.0), f = fract(c); ivec2 i = ivec2(c); vec2 s[4];
  for (int k = 0; k < 4; k++) { ivec2 j = i + ivec2(k & 1, k >> 1); s[k] = vec2(texelFetch(uP, j + ivec2(1, 0), 0).r - texelFetch(uP, j - ivec2(1, 0), 0).r, texelFetch(uP, j + ivec2(0, 1), 0).r - texelFetch(uP, j - ivec2(0, 1), 0).r); }
  return mix(mix(s[0], s[1], f.x), mix(s[2], s[3], f.x), f.y) * 0.5 / n.x;
}
void main() {
  vec2 q = (vUv * uSize - uMiddle) / uHalf; vec3 ray = normalize(uAhead * uZoom + uRight * q.x - uUp * q.y), col = vec3(0.006, 0.007, 0.012);
  float down = -uEye.y / ray.y;
  if (ray.y < 0.0) { vec3 p = uEye + ray * down; col = mix(col, table(p.xz), smoothstep(9.0, 3.5, down)); }
  // The glass: a thin sheet parallel to the table, moved back along the light.
  const float THICK = 0.035; float back = -uUpHigh * ${LEAN};
  float t = (uUpHigh - uEye.y) / ray.y; vec3 p = uEye + ray * t; vec2 g = vec2(p.x + 0.5, (p.z - back) / ${DEEP} + 0.5);
  if (t > 0.0 && all(greaterThan(g, vec2(0))) && all(lessThan(g, vec2(1)))) {
    vec2 s = slopeAt(g) * 3.2; vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
    vec3 bent = normalize(ray + vec3(s.x, 0.0, s.y) * 0.5); bent.y = min(bent.y, -0.12);
    vec3 far = p + bent * (p.y / -bent.y), r = reflect(ray, n);
    float fres = 0.045 + 0.955 * pow(1.0 - max(dot(-ray, n), 0.0), 5.0);
    vec3 sun = normalize(vec3(0.0, 1.0, -${LEAN}));
    col = table(far.xz) * vec3(0.80, 0.90, 0.87) + room(r) * (fres + 0.16) + vec3(0.010, 0.020, 0.020);
    col += SUN * (pow(max(dot(r, sun), 0.0), 180.0) * 1.4 + pow(max(dot(r, sun), 0.0), 14.0) * 0.10);
    vec2 e = min(g, 1.0 - g) * vec2(1.0, ${DEEP}); float rim = min(e.x, e.y);
    col += vec3(0.35, 0.62, 0.58) * (smoothstep(0.010, 0.004, rim) * 0.35 + smoothstep(0.05, 0.0, rim) * 0.05);
  }
  float face = (back + ${DEEP / 2} - uEye.z) / ray.z; vec3 f = uEye + ray * face;
  if (abs(f.x) < 0.5 && f.y < uUpHigh && f.y > uUpHigh - THICK) { float v = (uUpHigh - f.y) / THICK; col = mix(vec3(0.10, 0.24, 0.23), vec3(0.45, 0.72, 0.68), v * v) * (0.55 + 0.5 * noise(vec2(f.x * 26.0, v))); }
  col = col * (1.0 + col * 0.12) / (1.0 + col * 0.42);
  col += (hash(gl_FragCoord.xy) - 0.5) / 200.0;
  outColor = vec4(pow(max(col, 0.0), vec3(0.70)), 1);
}`;
// #endregion scene
// #region threads
// A few thousand of the same rays, drawn as lines in the air from the glass to the table.
const THREAD_V = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${RAY}
${CAMERA}
uniform ivec2 uMany; out float vDown;
void main() {
  int i = gl_VertexID / 2; vec2 n = vec2(textureSize(uP, 0)); float end = float(gl_VertexID % 2);
  vec2 jitter = fract(vec2(i) * vec2(0.7548777, 0.5698403));
  ivec2 c = ivec2((vec2(i % uMany.x, i / uMany.x) + jitter) / vec2(uMany) * n);
  vec2 top = (vec2(c) + 0.5) / n, low = lands(c, 0.0) / n; vDown = end;
  vec2 g = (mix(top, low, end) - 0.5) * vec2(1.0, ${DEEP});
  vec3 p = vec3(g.x, uUpHigh * (1.0 - end), g.y - uUpHigh * ${LEAN} * (1.0 - end)) - uEye;
  float w = dot(p, uAhead); vec2 q = vec2(dot(p, uRight), dot(p, uUp)) * uHalf * uZoom;
  gl_Position = vec4((uMiddle.x * w + q.x) / uSize.x * 2.0 - w, w - (uMiddle.y * w - q.y) / uSize.y * 2.0, 0, w);
}`;
const THREAD_F = `#version 300 es
precision mediump float; uniform float uStrong; in float vDown; out vec4 outColor;
void main() { outColor = vec4(vec3(1.0, 0.80, 0.52) * uStrong * (0.25 + 0.75 * vDown * vDown), 1); }`;
// #endregion threads

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
let W = 0, H = 0;
function lookFrom(eye, at, zoom, half, mid) { const ahead = unit(add(at, eye, -1)), right = unit(cross(ahead, [0, 1, 0])); return { eye, ahead, right, up: cross(right, ahead), zoom, half, mid }; }
const camera = () => lookFrom([0, 4.6, 2.6], [0, 0, 0], 7.7, Math.min(W, H * 0.58) / 2, [W / 2, H * 0.7]);
/** The page's CSS pixels to the canvas's CSS pixels, for a page lying on the table. */
function onTable({ eye, right: r, up: u, ahead: a, half, zoom, mid }) {
  const k = half * zoom, s = 1 / PW;
  const see = new DOMMatrix([r[0], u[0], a[0], 0, r[1], u[1], a[1], 0, r[2], u[2], a[2], 0, -dot(r, eye), -dot(u, eye), -dot(a, eye), 1]);
  const lens = new DOMMatrix([k, 0, 0, 0, 0, -k, 0, 0, mid[0], mid[1], 0.5, 1, 0, 0, 1, 0]);
  return lens.multiply(see).multiply(new DOMMatrix([s, 0, 0, 0, 0, 0, s, 0, 0, 1, 0, 0, -0.5, 0, -DEEP / 2, 1]));
}
function place(el, cv, cam) {
  const q = geometryUnit(cv, el, el.offsetWidth);
  cv.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(onTable(cam)) });
  el.toggleAttribute('data-hit');
}
// #endregion camera

// #region run
let stage = null, sim = null, kit = null, key = '', placed = '', visible = false, queued = false, fence = null, last = 0, tex = null;
let far = 1, speed = 0, held = false, work = 0, owed = 0, wait = reduced.matches ? 0 : 0.5, drawnKey = '', frames = 0, active = 0, steps = 0, script = 0, slowest = 0, reported = false, edited = 0;
const say = (t) => { status.textContent = t; };
function plain(note) { const d = Object.assign(document.createElement('div'), { className: 'table plain-fallback' }); canvas.replaceWith(d); d.append(page); say(note); stage = null; }
function program(vertex, fragment) {
  const gl = stage.gl, p = gl.createProgram(), at = {};
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
  gl.linkProgram(p);
  return { p, at: (n) => at[n] ??= gl.getUniformLocation(p, n) };
}
function setup() {
  if (kit) sim.free(kit.fine, kit.quick, ...kit.glow, ...(kit.small ? [kit.small] : []));
  const wide = Math.min(1000, Math.round(canvas.width / W * Math.min(W, H * 0.58) * 0.95)), w = Math.round(wide * (1 + 2 * EDGE)), h = Math.round(wide * (DEEP + 2 * EDGE)), gl = stage.gl;
  kit ??= { glass: new Glass(sim), scene: sim.program(SCENE), show: sim.program('uniform sampler2D uFrom; void main() { outColor = vec4(texture(uFrom, vUv).rgb, 1); }'), blur: sim.program(GLOW), fallP: program(FALL_V, FALL_F), threadP: program(THREAD_V, THREAD_F), none: gl.createVertexArray() };
  kit.fine = kit.fall = sim.target(w, h, 'rgba16f'); kit.quick = sim.target(Math.round(w * 0.6), Math.round(h * 0.6), 'rgba16f'); kit.glow = [0, 1].map(() => sim.target(w >> 3, h >> 3, 'rgba16f')); drawnKey = '';
  const by = 1.8 * W / canvas.width; kit.small = by < 0.9 ? sim.target(Math.round(canvas.width * by), Math.round(canvas.height * by), 'rgba8') : null;
}
/** Follow the light: every triangle of the grid, once for each colour, added up on the table. */
function fall(still) {
  // While it moves the light lands on a smaller target, and the last frame is drawn again at full size.
  const to = kit.fall = still ? kit.fine : kit.quick, gl = stage.gl, { fallP, glass } = kit, skip = still || canvas.width < 700 ? 1 : 2, { w, h } = glass;
  gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo); gl.viewport(0, 0, to.w, to.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(fallP.p); gl.bindVertexArray(kit.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, glass.mean.tex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glass.p.read.tex);
  const u = fallP.at, cell = to.w / (1 + 2 * EDGE) / w;
  gl.uniform1i(u('uP'), 0); gl.uniform1i(u('uMean'), 1); gl.uniform1f(u('uFar'), far); gl.uniform1f(u('uRainbow'), bend()); gl.uniform1i(u('uSkip'), skip); gl.uniform1f(u('uScale'), cell * cell);
  gl.uniform2f(u('uFrom'), -EDGE, -EDGE); gl.uniform2f(u('uSpan'), 1 + 2 * EDGE, DEEP + 2 * EDGE);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (w / skip) * 2, (h / skip - 1) * 6);
  gl.disable(gl.BLEND); gl.bindVertexArray(null);
  sim.run(kit.blur, kit.glow[1], { uFrom: to, uStep: [1.4 / kit.glow[1].w, 0] }); sim.run(kit.blur, kit.glow[0], { uFrom: kit.glow[1], uStep: [0, 1.4 / kit.glow[1].h] });
}
const bend = () => (rainbow.valueAsNumber / 100) ** 2 * 0.13;
function threads(view) {
  const gl = stage.gl, { threadP, glass } = kit, u = threadP.at, many = [54, 68];
  gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(threadP.p); gl.bindVertexArray(kit.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glass.p.read.tex); gl.uniform1i(u('uP'), 0); gl.uniform1f(u('uFar'), far); gl.uniform1f(u('uRainbow'), 0); gl.uniform2i(u('uMany'), ...many);
  for (const [n, v] of Object.entries(view)) typeof v === 'number' ? gl.uniform1f(u(n), v) : gl[`uniform${v.length}f`](u(n), ...v);
  gl.uniform1f(u('uStrong'), 0.055); gl.drawArrays(gl.LINES, 0, many[0] * many[1] * 2);
  gl.disable(gl.BLEND); gl.bindVertexArray(null);
}
function swing(dt) {
  if (held) return true;
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (let i = 0; i < n; i++) { speed += ((1 - far) * 22 - speed * 6.5) * h; far += speed * h; }
  if (Math.abs(far - 1) < 0.0006 && Math.abs(speed) < 0.004) { far = 1; speed = 0; return false; }
  return true;
}
function paint(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
  last = now;
  if (!tex || !e.changedElements || e.changedElements.includes(page)) { tex = stage.upload(page); work = 130; edited++; }
  if (!stage.begin() || !canvas.clientWidth) return;
  W = canvas.clientWidth; H = canvas.clientHeight;
  sim ??= new SimGL(stage.gl);
  if (key !== `${canvas.width}x${canvas.height}`) { key = `${canvas.width}x${canvas.height}`; setup(); }
  const { glass } = kit, cam = camera();
  if (key + W !== placed) { placed = key + W; place(page, canvas, cam); }
  if (glass.fresh) glass.aim(tex, 1);
  // After an edit the glass gets 130 corrections, at 65 a second whatever the frame rate.
  if (wait > 0) wait -= dt;
  else if (work > 0) {
    owed = Math.min(16, owed + dt * 65);
    glass.aim(tex, reduced.matches || work < 90 ? 1 : 1 - Math.exp(-dt * 6));
    for (; owed >= 1 && work > 0; owed--, work--) glass.step();
    drawnKey = '';
  }
  const moving = swing(dt), busy = moving || work > 0 || wait > 0, nowKey = [far, rainbow.value, busy].join();
  if (nowKey !== drawnKey) { drawnKey = nowKey; fall(!busy); }
  const view = { uSize: [W, H], uMiddle: cam.mid, uHalf: cam.half, uZoom: cam.zoom, uEye: cam.eye, uRight: cam.right, uUp: cam.up, uAhead: cam.ahead, uUpHigh: HIGH * far };
  // The room is also drawn smaller while it moves. The last frame gets every pixel.
  const small = busy && kit.small; sim.run(kit.scene, small || null, { uFall: kit.fall, uGlow: kit.glow[0], uP: glass.p.read, ...view }); if (small) sim.run(kit.show, null, { uFrom: small });
  if (rays.checked) threads(view);
  frames++; script += performance.now() - now;
  if (dt) { steps++; active += dt; slowest = Math.max(slowest, dt); }
  if (!reported && active > 2.5) { reported = true; const fps = steps / active; window.__gfx?.report?.('caustic-type-perf', `${fps.toFixed(0)} paints a second while it moves, ${(script / frames).toFixed(1)} ms of script each`, { w: canvas.width, h: canvas.height, fps, slowest: slowest * 1000 }); }
  if (busy) { fence ??= stage.gl.fenceSync(stage.gl.SYNC_GPU_COMMANDS_COMPLETE, 0); stage.gl.flush(); wake(); } else last = 0;
}
function wake() {
  if (!visible || queued || !stage) return;
  queued = true;
  const next = () => requestAnimationFrame(() => {
    const gl = stage?.gl;
    if (!gl) return;
    if (fence && !stage.lost && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - last < 3000) { setTimeout(next, 5); return; }
    if (fence) { gl.deleteSync(fence); fence = null; }
    queued = false; canvas.requestPaint();
  });
  next();
}
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so this is the plain HTML.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 outColor; void main() { outColor = vec4(0); }',
    onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); sim = kit = fence = tex = null; key = ''; }, onRestored: () => say('') });
  canvas.addEventListener('paint', (e) => { try { paint(e); } catch (err) { plain(`The glass didn't start (${err.message}). This is the plain page.`); window.__gfx?.report?.('caustic-type-error', String(err.message), {}); } });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}). This is the plain page.`); }
// #endregion run

// #region input
page.addEventListener('submit', (e) => e.preventDefault());
for (const t of ['input', 'change']) canvas.addEventListener(t, wake);
// A drag anywhere but on a control slides the glass along the light. Let go and it goes back to the focus.
let grab = null;
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('input, button, label, [contenteditable]')) grab = { x: e.clientX, far, id: e.pointerId }; });
canvas.addEventListener('pointermove', (e) => {
  if (grab?.id !== e.pointerId) return;
  const dx = e.clientX - grab.x;
  if (!held && Math.abs(dx) > 6) { held = true; canvas.setPointerCapture(e.pointerId); }
  if (held) { far = Math.max(0.06, Math.min(1.7, grab.far + dx / canvas.clientWidth * 2.2)); speed = 0; wake(); }
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (grab?.id !== e.pointerId) return; held = false; grab = null; wake(); });
// #endregion input
window.__caustic = { get far() { return far; }, set far(v) { far = v; held = true; wake(); }, release() { held = false; wake(); }, get busy() { return work > 0 || wait > 0 || far !== 1; }, get frames() { return frames; }, get edited() { return edited; }, spot: (x, y) => { const p = onTable(camera()).transformPoint(new DOMPoint(x, y)); return [p.x / p.w, p.y / p.w]; }, get kit() { return kit; }, get sim() { return sim; }, more(n) { work = n; wake(); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'White text on black comes out as an amount of light', expect: 'pass', why: 'Draw white text on a black element and count the pixels that ask for light and the ones that ask for none',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:80px;color:#fff;background:#000;font:900 60px/80px system-ui">Hi</div>', 200, 80), { data } = pixels(f);
      let lit = 0, dark = 0; for (let i = 0; i < data.length; i += 4) { const v = Math.max(data[i], data[i + 1], data[i + 2]); if (v > 200) lit++; else if (v < 20) dark++; }
      return need(lit > 300 && dark > 3000, `${lit} pixels ask for light and ${dark} ask for none.`);
    } },
  { name: 'A page lying on the table takes a press where its light lands', expect: 'pass', why: 'Give an element the 4 by 4 matrix of the table and ask elementFromPoint() at the middle of its button and well below it',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;position:relative;width:360px;height:450px;font:20px system-ui"><button type="button" style="all:revert;position:absolute;left:120px;top:180px;width:120px;height:60px">Press</button></div>', 320, 400), b = f.el.querySelector('button');
      const cam = lookFrom([0, 4.6, 2.6], [0, 0, 0], 7.7, 110, [160, 200]);
      place(f.el, f.cv, cam); await tick();
      const p = onTable(cam).transformPoint(new DOMPoint(180, 210)), r = f.cv.getBoundingClientRect(), x = p.x / p.w, y = p.y / p.w;
      const on = document.elementFromPoint(r.left + x, r.top + y), off = document.elementFromPoint(r.left + x, r.top + y + 50);
      return need(on === b && off !== b, `The button's middle is at ${x.toFixed(0)}, ${y.toFixed(0)}: ${on?.localName}. 50 px below: ${off?.localName}.`);
    } },
  { name: 'Each edit is one paint event, so the glass starts again from where it was', expect: 'pass', why: 'Change the text of a drawable element and read changedElements',
    run: async () => {
      const f = await drawn('<p drawable style="margin:0">Bend</p>', 120, 40); await tick(); await tick();
      const got = await namedBy(f, () => { f.el.firstChild.data = 'Bent'; });
      return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named: "${got.map((x) => x.textContent).join('", "')}".` : 'No paint event named the element.');
    } },
];
// The checks wait for the glass to settle, so they don't share the GPU with it.
const from = performance.now(), start = setInterval(() => { if (stage && visible && (work > 0 || wait > 0) && performance.now() - from < 15000) return; clearInterval(start); runTests($('tests'), supported ? tests : []); }, 250);
