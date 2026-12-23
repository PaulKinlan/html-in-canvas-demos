// A page knitted from one length of yarn. Each stitch takes its colour from the page where it lies, and
// the stitches are numbered along the yarn. Pull the yarn and they come out in that order, last one first.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('knit'), page = $('page'), grip = $('grip'), size = $('size'), leave = $('leave');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TOP = 104, SIDE = 14, FOOT = 86;            // the air above the knitting, beside it, and the part that never comes undone

// #region yarn
// One number says how much has come undone: the count of stitches pulled out, from the top right. The rows
// run back and forth like real knitting, so any stitch's place in the yarn comes from its row and column.
const YARN = `
uniform sampler2D uDye; uniform vec2 uGrid; uniform float uOut;
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float place(vec2 stitch) { float back = mod(stitch.y, 2.0); return stitch.y * uGrid.x + mix(uGrid.x - 1.0 - stitch.x, stitch.x, back); }
vec2 stitchAt(float n) { n = clamp(n, 0.0, uGrid.x * uGrid.y - 1.0); float row = floor(n / uGrid.x), i = floor(n - row * uGrid.x); return vec2(mix(uGrid.x - 1.0 - i, i, mod(row, 2.0)), row); }
vec3 dyeAt(float n) { return texture(uDye, (stitchAt(n) + 0.5) / uGrid).rgb; }
`;
// #endregion yarn

// #region dye
// An edit dyes the yarn again a stitch at a time. Each frame some of the stitches change, picked at random, so a slider that's still moving keeps up.
const DYE = `
uniform sampler2D uPage, uOld; uniform vec2 uGrid; uniform float uChance, uSeed;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
void main() { vec2 s = floor(vUv * uGrid); outColor = vec4(mix(texture(uOld, vUv).rgb, texture(uPage, vUv).rgb, step(hash(s + uSeed), uChance)), 1); }`;
// #endregion dye

// #region stitch
const LOOK = `
${YARN}
uniform vec2 uSize, uLive, uTug; uniform vec4 uCloth; uniform vec3 uBall; uniform mat3 uSpin; uniform float uSoft;
// One stitch is a V: two fat strands that lean away from each other, each tucked under the stitch below.
// Gives the height, and which way it faces.
vec4 stitch(vec2 g, out vec2 id) {
  float side = fract(g.x) < 0.5 ? -1.0 : 1.0, x = abs(fract(g.x) - 0.5) * 2.0;      // 0 in the middle of the V, 1 at its edge
  float y = g.y + (1.0 - x) * -0.62 + 0.30; vec2 cell = vec2(floor(g.x), floor(y)); id = cell;
  vec2 q = vec2(x - 0.5, fract(y) - 0.5); q.y += q.x * 0.10;
  float across = q.y / 0.56, along = q.x / 0.60, r = across * across + along * along * along * along;
  float h = sqrt(max(0.0, 1.0 - r));
  float ply = sin((q.x * 5.2 * 1.0 + q.y * 3.4) * 3.14159 + hash(cell) * 2.0) * 0.5 + 0.5;       // the twist of the yarn
  return vec4(-along * 0.35 * side + (0.62 * side) * across * 0.55, across, h, ply);
}
bool made(vec2 id) { return id.x >= 0.0 && id.y >= 0.0 && id.x < uGrid.x && id.y < uGrid.y && place(id) >= uOut; }
vec3 wool(vec3 dye, vec4 s, vec2 px) {
  vec3 n = normalize(vec3(s.x, s.y * 0.85, 0.55 + s.z)); float light = max(dot(n, normalize(vec3(-0.45, -0.75, 0.75))), 0.0);
  float fibre = noise(px * vec2(1.7, 2.3)) * 0.5 + noise(px * 4.1) * 0.5;
  float shade = (0.30 + 0.85 * light) * mix(0.42, 1.0, smoothstep(0.0, 0.62, s.z)) * (0.86 + 0.16 * s.w) * (0.86 + 0.28 * fibre);
  return dye * shade * 1.28 + 0.035 * pow(abs(1.0 - s.z), 2.0);
}
// #endregion stitch
// #region ball
// The ball has the same yarn on it. It's wound in belts that lie over each other, the newest on top.
vec4 ball(vec2 px) {
  vec2 d = (px - uBall.xy) / uBall.z; float rr = dot(d, d), aa = 1.0 / uBall.z;
  if (rr > 1.05) return vec4(0);
  vec3 q = vec3(d, sqrt(max(0.0, 1.0 - rr))), p = uSpin * q; float lines = uBall.z / 2.6; vec3 col = vec3(0); float h = 0.0, across = 0.0;
  for (int k = 0; k < 7; k++) {
    float a = float(k) * 2.399, b = 0.45 + 0.4 * sin(float(k) * 1.7); vec3 axis = normalize(vec3(cos(a) * sin(b * 3.0), cos(b * 3.0), sin(a) * sin(b * 3.0)));
    float at = dot(p, axis), wide = k == 0 ? 2.0 : 0.30 + 0.12 * sin(float(k) * 5.0);
    if (abs(at) > wide) continue;
    float turn = at * lines + float(k) * 0.37, i = floor(turn); vec3 u = normalize(cross(axis, vec3(0.31, 0.77, 0.55))); float angle = atan(dot(p, cross(axis, u)), dot(p, u)) / 6.2832 + 0.5;
    float n = uOut - (float(6 - k) * lines * 0.6 + (i + lines * wide) + angle) * uBall.z * 0.34;
    across = (fract(turn) - 0.5) * 2.0; h = sqrt(max(0.0, 1.0 - across * across)); h *= smoothstep(wide, wide - 1.4 / lines, abs(at)) * 0.35 + 0.65;
    col = (n < 0.0 ? dyeAt(-n * 3.0) : dyeAt(n)) * (0.80 + 0.25 * (sin(angle * uBall.z * 2.4 + across * 1.8) * 0.5 + 0.5));
  }
  float light = max(dot(q, normalize(vec3(-0.45, -0.75, 0.75))), 0.0);
  return vec4(col * (0.26 + 1.0 * light) * mix(0.45, 1.12, h), smoothstep(1.0 + aa, 1.0 - aa, sqrt(rr)));
}
// #endregion ball
void main() {
  vec2 px = vUv * uSize, c = px - uCloth.xy;
  vec3 col = vec3(0.86, 0.81, 0.73) * (0.93 + 0.07 * noise(px * vec2(0.6, 2.2)) + 0.05 * noise(px * vec2(2.4, 0.5))) * (1.05 - 0.22 * length(vUv - vec2(0.4, 0.3)));
  // The free stitch is tugged towards the hand, and the stitches near it give a little.
  vec2 away = c - uLive; c -= uTug * exp(-dot(away, away) / 900.0) + uTug * 0.35 * exp(-away.y * away.y / 160.0) * exp(-abs(away.x) / 90.0);
  c.y += 1.4 * sin(c.x * 0.045) * smoothstep(60.0, 0.0, c.y - uLive.y);
  vec2 g = c / uCloth.zw * uGrid, id;
  float shadow = 0.0;                                     // the knitting's own shadow on the table
  for (int i = 0; i < 6; i++) { vec2 o = vec2(hash(px + float(i)), hash(px.yx + float(i) * 3.1)) * 9.0 + vec2(0.0, 1.0); vec2 s = floor((c - o) / uCloth.zw * uGrid); shadow += made(s) ? 1.0 : 0.0; }
  vec2 b = (px - uBall.xy - uBall.z * vec2(0.22, 0.30)) / uBall.z; float under = exp(-pow(dot(b, b), 1.6) * 1.2) * 0.55;
  col *= 1.0 - 0.50 * shadow / 6.0; col *= 1.0 - under;
  vec4 s = stitch(g, id);
  if (made(id) && s.z > 0.02) {
    vec2 at = mix((id + 0.5) / uGrid, c / uCloth.zw, uSoft);
    vec3 w = wool(texture(uDye, at).rgb, s, px);
    float edge = min(c.x, uCloth.z - c.x); w *= 0.72 + 0.28 * smoothstep(0.0, 14.0, edge);
    // The row that's open has nothing above it to hold it down, so it catches the light.
    w *= 1.0 + 0.18 * smoothstep(3.0, 0.0, id.y - uOut / uGrid.x);
    col = mix(w, w * (1.0 - under), 0.9);
  } else if (made(id) || made(id + vec2(0, 1)) && made(id - vec2(0, 1))) col = texture(uDye, c / uCloth.zw).rgb * 0.16;
  vec4 wound = ball(px); col = mix(col, wound.rgb, wound.a);
  outColor = vec4(col, 1);
}`;
// #region loose
// The loose length from the open stitch to the ball, still crinkled from being knitted.
const LOOSE_V = `#version 300 es
in vec3 aAt; in vec2 aOut; uniform vec2 uSize; out vec2 vAt; void main() { vAt = vec2(aAt.z, aOut.x); gl_Position = vec4(aAt.xy / uSize * vec2(2, -2) + vec2(-1, 1), 0, 1); }`;
const LOOSE_F = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vAt; out vec4 outColor; 
${YARN}
void main() {
  float d = vAt.y, h = sqrt(max(0.0, 1.0 - d * d)), a = smoothstep(1.0, 0.72, abs(d));
  vec3 c = dyeAt(uOut - vAt.x / 14.0) * (0.42 + 0.75 * h - 0.25 * d) * (0.84 + 0.22 * sin(vAt.x * 1.5 + d * 2.0));
  outColor = vec4(c, a);
}`;
// #endregion loose

// #region pull
let W = 0, cols = 1, rows = 1, out = 0, begun = false, held = null, rest = 0, since = 9, fresh = 1, clock = 0, tugX = 0, tugY = 0, limit = Infinity;
const ball = { x: 0, y: 0, vx: 0, vy: 0, r: 13, spin: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
const H = () => page.offsetHeight, total = () => cols * rows, most = () => cols * (rows - Math.ceil(FOOT / H() * rows));
function regrid() {
  const part = out / total(), w = W - SIDE * 2, stitch = size.valueAsNumber;
  cols = Math.max(12, Math.round(w / stitch)); rows = Math.max(12, Math.round(H() / (stitch * 0.80)));
  if (begun) out = Math.min(part * total(), most());
}
/** Where the open stitch is, in the canvas's CSS pixels. */
function live() {
  const row = Math.floor(out / cols), i = out - row * cols, x = row % 2 ? i : cols - i;
  return [SIDE + x / cols * (W - SIDE * 2), TOP + (row + 0.35) / rows * H()];
}
function turn(axis, a) {
  const c = Math.cos(a), s = Math.sin(a), m = ball.spin, [i, j] = axis === 'z' ? [0, 1] : [1, 2];
  for (let k = 0; k < 3; k++) { const p = m[i * 3 + k], q = m[j * 3 + k]; m[i * 3 + k] = p * c + q * s; m[j * 3 + k] = q * c - p * s; }
}
function step(dt) {
  clock += dt; since += dt;
  const was = out;
  if (held) { out = Math.min(most(), out + held.far / 15 * cols); held.far = 0; rest = 0.55; }
  else if ((rest -= dt) < 0 && out > 0 && (!leave.checked || out > limit || !begun)) {          // it knits itself back, slower at the end
    out = Math.max(leave.checked && begun ? Math.min(limit, out) : 0, out - Math.min(total() * 0.42, 260 + out * 1.5) * dt);
  }
  if (out === 0) begun = true;
  const wound = out - was, r = Math.cbrt(13 ** 3 + out / total() * 84 ** 3);
  // The ball: on a spring to the finger, or falling on to whatever's left of the knitting.
  const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n, floor = live()[1] - 5 - r;
  for (let i = 0; i < n; i++) {
    if (held) { ball.vx += ((held.x - ball.x) * 420 - ball.vx * 34) * h; ball.vy += ((held.y - ball.y) * 420 - ball.vy * 34) * h; }
    else { ball.vy += 2400 * h; ball.vx += ((W * 0.66 - ball.x) * 5 - ball.vx * 2.4) * h; }
    ball.x += ball.vx * h; ball.y += ball.vy * h;
    if (!held && ball.y > floor) { ball.y = floor; ball.vy = ball.vy > 90 ? -ball.vy * 0.36 : 0; }
    if (ball.x < r || ball.x > W - r) { ball.x = Math.max(r, Math.min(W - r, ball.x)); ball.vx *= -0.3; }
  }
  if (held) ball.y = Math.min(ball.y, canvas.clientHeight - r);
  ball.r = r; turn('z', ball.vx * dt / r); turn('x', Math.max(-0.35, Math.min(0.35, wound / cols * 5 / r * 8)));
  const [lx, ly] = live(), dx = ball.x - lx, dy = ball.y - ly, d = Math.hypot(dx, dy) || 1, pull = held ? 9 : out > 0 ? 3 : 1, k = 1 - Math.exp(-dt * 14);
  tugX += (dx / d * pull - tugX) * k; tugY += (dy / d * pull - tugY) * k;
  return !!held || out > 0 && (!leave.checked || out > limit) || Math.abs(ball.vx) > 0.6 || Math.abs(ball.vy) > 1 || ball.y < floor - 0.5 || since < 0.8;
}
// #endregion pull

// #region grip
// An empty element lies over the ball and the gap above the knitting. It's what you drag, and it's placed
// last, so a field that has come undone can't be pressed through the hole.
let gripKey = '';
function placeGrip() {
  const [, edge] = live(), low = Math.round(Math.min(canvas.clientHeight, Math.max(out > cols ? edge - 4 : TOP - 6, held ? ball.y + ball.r : 0))), k = `${W} ${low} ${canvas.width}`;
  if (k === gripKey) return;
  gripKey = k;
  const q = geometryUnit(canvas, grip, grip.offsetWidth);
  canvas.updateElementGeometry(grip, { canvasTransform: new DOMMatrix().scale(q, q).scale(W / grip.offsetWidth, low / grip.offsetHeight) });
  grip.toggleAttribute('data-hit');
}
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
grip.addEventListener('pointerdown', (e) => { const [x, y] = spot(e); held = { x, y, far: 0, id: e.pointerId }; begun = true; limit = Infinity; canvas.setPointerCapture(e.pointerId); e.preventDefault(); scene.wake(); });
canvas.addEventListener('pointermove', (e) => { if (held?.id !== e.pointerId) return; const [x, y] = spot(e); held.far += Math.hypot(x - held.x, y - held.y); held.x = x; held.y = y; scene.wake(); });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (held?.id === e.pointerId) { held = null; scene.wake(); } });
page.addEventListener('submit', (e) => e.preventDefault());
for (const t of ['input', 'change']) page.addEventListener(t, (e) => { if (e.target === size) regrid(); if (e.target === leave && !leave.checked) limit = Infinity; rest = 0; scene.wake(); });
// Tab to a field that has come undone and it's knitted again down to there.
page.addEventListener('focusin', (e) => { const y = e.target.getBoundingClientRect().top - canvas.getBoundingClientRect().top - TOP; limit = Math.max(0, Math.floor((y - 30) / H() * rows)) * cols; if (out > limit) rest = 0; scene.wake(); });
page.addEventListener('focusout', () => { limit = Infinity; });
// #endregion grip

// #region run
const points = new Float32Array(260 * 2 * 5);
function loose(sim, k, view) {
  const gl = sim.gl, [lx, ly] = live(), x0 = lx + tugX, y0 = ly + tugY, a = Math.atan2(y0 - ball.y, x0 - ball.x), x1 = ball.x + Math.cos(a + 0.5) * ball.r * 0.96, y1 = ball.y + Math.sin(a + 0.5) * ball.r * 0.96;
  const gap = Math.hypot(x1 - x0, y1 - y0), slack = held ? 0.1 : 0.55, n = Math.min(259, Math.max(24, Math.round(gap / 1.6))), mx = (x0 + x1) / 2, my = Math.max(y0, y1) - 14 - gap * 0.18 * slack;
  const thick = Math.max(1.7, size.valueAsNumber * 0.30), at = (t) => { const u = 1 - t, w = Math.sin(t * Math.PI) ** 0.5 * (held ? 1.5 : 2.6), s = t * gap; return [u * u * x0 + 2 * u * t * mx + t * t * x1 + Math.sin(s * 0.62) * w, u * u * y0 + 2 * u * t * my + t * t * y1 + Math.cos(s * 0.53) * w]; };
  for (let i = 0, p = 0; i <= n; i++) {
    const t = i / n, [x, y] = at(t), [bx, by] = at(t + 0.004), l = Math.hypot(bx - x, by - y) || 1, nx = -(by - y) / l * thick, ny = (bx - x) / l * thick;
    for (const s of [-1, 1]) { points[p++] = x + nx * s; points[p++] = y + ny * s; points[p++] = t * gap; points[p++] = s; points[p++] = 0; }
  }
  gl.useProgram(k.loose); gl.bindVertexArray(k.vao); gl.bindBuffer(gl.ARRAY_BUFFER, k.buffer); gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
  const u = (name) => gl.getUniformLocation(k.loose, name);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.dye.read.tex); gl.uniform1i(u('uDye'), 0); gl.uniform2f(u('uSize'), ...view.uSize); gl.uniform2f(u('uGrid'), cols, rows); gl.uniform1f(u('uOut'), out);
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, (n + 1) * 2);
  gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
const scene = pageScene(canvas, page, {
  name: 'loom', status: $('status'), onPlain: () => grip.remove(),
  geometry: () => new DOMMatrix().translate(SIDE, TOP),
  setup({ sim, W: width }) {
    const gl = sim.gl, first = !W, p = gl.createProgram(); W = width;
    for (const [type, source] of [[gl.VERTEX_SHADER, LOOSE_V], [gl.FRAGMENT_SHADER, LOOSE_F]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.bindAttribLocation(p, 0, 'aAt'); gl.bindAttribLocation(p, 1, 'aOut'); gl.linkProgram(p);
    const vao = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
    const dw = Math.min(1024, Math.round((width - SIDE * 2) * 2)), dh = Math.round(dw * H() / (width - SIDE * 2)), k = { look: sim.program(LOOK), dyer: sim.program(DYE), dye: sim.pair(dw, dh), loose: p, vao, buffer };
    k.free = () => { sim.free(k.dye); gl.deleteProgram(p); gl.deleteProgram(k.look.p); gl.deleteProgram(k.dyer.p); gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); };
    regrid(); fresh = 1; gripKey = '';
    if (first) { out = reduced.matches ? 0 : Math.floor(rows * 0.62) * cols; rest = 0.5; ball.x = W * 0.6; ball.r = 13; ball.y = live()[1] - 75; }
    return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W: width, H: height }) {
    if (changed) since = 0;
    const more = step(dt);
    if (since < 0.8 || fresh) { sim.run(k.dyer, k.dye.write, { uPage: tex, uOld: k.dye.read, uGrid: [cols, rows], uChance: fresh || since > 0.6 ? 1 : 1 - Math.exp(-dt * 8), uSeed: clock * 7 % 50 }); k.dye.swap(); fresh = 0; }
    const [lx, ly] = live(), gl = sim.gl, view = { uSize: [width, height] };
    gl.useProgram(k.look.p); k.spin ??= gl.getUniformLocation(k.look.p, 'uSpin'); gl.uniformMatrix3fv(k.spin, false, ball.spin);
    sim.run(k.look, null, { uDye: k.dye.read, uGrid: [cols, rows], uOut: out, ...view, uLive: [lx - SIDE, ly - TOP], uTug: [tugX, tugY], uCloth: [SIDE, TOP, width - SIDE * 2, H()], uBall: [ball.x, ball.y, ball.r], uSoft: 0.8 });
    loose(sim, k, view);
    placeGrip();
    return more;
  },
});
// #endregion run
window.__loom = { get out() { return out; }, get part() { return out / total(); }, get frames() { return scene.frames; }, ball, get grid() { return [cols, rows]; } };

// ---------------------------------------------------------------- live checks
const FORM = '<div drawable style="margin:0;width:200px;height:120px"><button type="button" style="all:revert;display:block;width:160px;height:50px">Top</button><button type="button" style="all:revert;display:block;width:160px;height:50px">Bottom</button></div><div drawable style="margin:0;width:100px;height:100px"></div>';
const tests = [
  { name: 'An empty element placed last covers part of a page from presses', expect: 'pass', why: 'Two buttons in one drawable element. Stretch an empty drawable element over the upper one and ask elementFromPoint() at both',
    run: async () => {
      const f = await drawn(FORM, 220, 130), [form, lid] = f.cv.children, r = f.cv.getBoundingClientRect(), ask = (y) => document.elementFromPoint(r.left + 60, r.top + y);
      const q = geometryUnit(f.cv, form, 200); f.cv.updateElementGeometry(form, { canvasTransform: new DOMMatrix().scale(q, q) }); f.cv.updateElementGeometry(lid, { canvasTransform: new DOMMatrix().scale(q, q).scale(2, 0.5) });
      form.toggleAttribute('data-x'); lid.toggleAttribute('data-x'); await tick();
      const top = ask(25), low = ask(75);
      return need(top === lid && low?.textContent === 'Bottom', `At the upper button: ${top === lid ? 'the empty element' : top?.textContent}. At the lower one: ${low?.textContent}.`);
    } },
  { name: 'Moving the empty element does not repaint the page', expect: 'pass', why: 'Move only the empty element, toggle an attribute on it, and read changedElements',
    run: async () => {
      const f = await drawn(FORM, 220, 130), [form, lid] = f.cv.children; await tick(); await tick();
      const got = await namedBy(f, () => { f.cv.updateElementGeometry(lid, { canvasTransform: new DOMMatrix().scale(2, 0.7) }); lid.toggleAttribute('data-x'); });
      return need(!got?.includes(form), got ? `${got.length} element named, and it isn't the page.` : 'No element was named.');
    } },
  { name: 'A ::first-line colour is in the picture', expect: 'pass', why: 'Colour the first line of a drawable element red with ::first-line and count red pixels above and below the middle',
    run: async () => {
      const style = document.createElement('style'); style.textContent = '.loom-line::first-line { color: #f00 }'; document.head.append(style);
      const f = await drawn('<div drawable class="loom-line" style="margin:0;width:120px;height:80px;color:#00f;font:900 36px/40px system-ui">MM<br>MM</div>', 120, 80), { data, width, height } = pixels(f); style.remove();
      const red = [0, 0]; for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 2] < 90 && data[i + 3] > 200) red[Math.floor(i / 4 / width) < height / 2 ? 0 : 1]++;
      return need(red[0] > 100 && red[1] === 0, `${red[0]} red pixels in the first line and ${red[1]} in the second.`);
    } },
];
runTests($('tests'), supported ? tests : []);
