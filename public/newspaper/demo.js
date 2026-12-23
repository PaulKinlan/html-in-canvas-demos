// A broadsheet that folds. Every story is its own drawable element laid on one sheet of paper, and the
// sheet is a mesh that a vertex shader folds in half and in half again. The photo is a playing video, the
// headline and the clock change while you read, and the crossword and the poll are real forms.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('paper'), status = $('status'), foldBtn = $('fold');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (t) => { status.textContent = t; };

// #region sheet
// The sheet is 720 by 960 CSS pixels, folded across at y = 480 and then down the middle at x = 360. Each story
// says where it sits with data-at="x y". It's laid out by the page's own CSS at that size.
const SW = 720, SH = 960, FX = 360, FY = 480, R = 7;      // R: how tightly the paper bends at a fold
const stories = [...canvas.querySelectorAll('[data-at]')];
for (const s of stories) { const [x, y] = s.dataset.at.split(' ').map(Number); s.at = { x, y }; }
const box = (s) => ({ x: s.at.x, y: s.at.y, w: s.offsetWidth, h: s.offsetHeight });
// #endregion sheet

// #region shaders
const VERT = `#version 300 es
in vec2 aPos; uniform mat4 uClip; uniform float uA1, uA2, uLift; out vec2 vS; out vec3 vW;
// Paper rolling round a fold: d is how far past the fold a point is, z0 how far it already stands off the sheet.
vec2 roll(float d, float z0, float a) {
  float r = ${R}.0, len = r * a, f = min(d / r, a);
  vec2 p = d <= len ? vec2(r * sin(f), -r * (1.0 - cos(f))) : vec2(r * sin(a) + (d - len) * cos(a), -r * (1.0 - cos(a)) - (d - len) * sin(a));
  return p + z0 * vec2(sin(f), cos(f));
}
void main() {
  vS = aPos; float x = aPos.x, y = aPos.y, z = 0.0;
  if (y > ${FY}.0) { vec2 b = roll(y - ${FY}.0, 0.0, uA1); y = ${FY}.0 + b.x; z = b.y; }
  // The second fold turns round the back of what the first one made, so both layers go behind.
  float axis = -${R}.0 * (1.0 - cos(uA1)) * 1.05;
  if (x > ${FX}.0) { vec2 b = roll(x - ${FX}.0, z - axis, uA2); x = ${FX}.0 + b.x; z = axis + b.y; }
  vW = vec3(x, -y, z + uLift);
  gl_Position = uClip * vec4(vW, 1);
}`;
const N = stories.length;
// GLSL ES 3.00 can't index an array of samplers with a loop counter, so the lookups are written out.
const SHEET = `#version 300 es
precision highp float;
in vec2 vS; in vec3 vW; out vec4 outColor;
uniform int uShadow; uniform vec3 uLight;
${stories.map((_, i) => `uniform sampler2D uE${i}; uniform vec4 uR${i};`).join('\n')}
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec4 story(sampler2D t, vec4 r) { vec2 u = (vS - r.xy) / r.zw; return all(greaterThanEqual(u, vec2(0))) && all(lessThanEqual(u, vec2(1))) ? texture(t, u) : vec4(0); }
// The back of the sheet: page two, set in grey blocks, seen from behind.
float backPage(vec2 s) {
  vec2 c = vec2(mod(s.x, 180.0), s.y);
  float col = step(14.0, c.x) * step(c.x, 166.0), line = step(0.45, fract(s.y / 9.0)) * step(110.0, s.y);
  float head = step(40.0, s.y) * step(s.y, 86.0) * step(18.0, c.x) * step(c.x, 150.0 - 40.0 * hash(vec2(floor(s.x / 180.0), 2.0)));
  float word = step(0.25, noise(vec2(s.x / 7.0, floor(s.y / 9.0) * 3.0)));
  return max(head * 0.8, col * line * word * 0.45) * step(s.y, ${SH}.0 - 30.0);
}
void main() {
  if (uShadow == 1) { outColor = vec4(0, 0, 0, 0.32); return; }
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  bool front = gl_FrontFacing;                          // n faces the camera on both sides
  float lit = 0.62 + 0.38 * max(dot(n, normalize(uLight)), 0.0);
  float grain = 0.94 + 0.05 * noise(vS * 0.9) + 0.025 * noise(vS * 7.0);
  vec3 paper = vec3(0.95, 0.93, 0.87) * grain;
  vec3 col = paper;
  if (front) {
    ${stories.map((_, i) => `{ vec4 c = story(uE${i}, uR${i}); col = col * (1.0 - c.a) + c.rgb * (0.9 + 0.1 * grain); }`).join('\n    ')}
  } else {
    col = mix(paper, vec3(0.2), backPage(vec2(${SW}.0 - vS.x, vS.y)));
    // A little of the front shows through thin paper, the other way round.
    ${stories.map((_, i) => `{ vec4 c = story(uE${i}, uR${i}); col = mix(col, col * (1.0 - c.a * 0.5) + c.rgb * 0.5, 0.08); }`).join('\n    ')}
  }
  // Old folds leave a faint line even when the sheet is open.
  float crease = (1.0 - 0.06 * exp(-abs(vS.y - ${FY}.0) * 0.8)) * (1.0 - 0.05 * exp(-abs(vS.x - ${FX}.0) * 0.8));
  col *= lit * crease;
  outColor = vec4(pow(col, vec3(0.97)), 1);
}`;
const TABLE = `#version 300 es
precision highp float; in vec2 vS; in vec3 vW; out vec4 outColor;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vW.xy;                                       // a wooden table under the paper
  float grain = noise(vec2(p.x * 0.004, p.y * 0.09)) * 0.6 + noise(vec2(p.x * 0.02, p.y * 0.5)) * 0.4;
  float plank = smoothstep(0.0, 4.0, mod(p.y, 260.0)) * smoothstep(260.0, 256.0, mod(p.y, 260.0));
  vec3 c = mix(vec3(0.20, 0.12, 0.07), vec3(0.36, 0.23, 0.13), grain) * (0.7 + 0.3 * plank);
  float pool = exp(-dot(p - vec2(360, -420), p - vec2(360, -420)) / 9.0e5);
  outColor = vec4(c * (0.45 + 0.75 * pool), 1);
}`;
// #endregion shaders

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
let W = 0, H = 0, basis = null;
const DIST = 1700, YAW = 0.2, PITCH = -0.12;
/** The part of the sheet that's still showing. */
function shown(a1, a2) {
  const f1 = (1 - Math.cos(a1)) / 2, f2 = (1 - Math.cos(a2)) / 2;
  return { x: 0, y: 0, w: SW - (SW - FX) * f2, h: SH - (SH - FY) * f1 };
}
/** The camera looks at a box on the sheet, from a little to one side. */
function aim({ x, y, w, h }) {
  const at = [x + w / 2, -(y + h / 2), 0], way = [Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH)], eye = add(at, way, DIST);
  const K = Math.min(0.9 * W * DIST / w, 0.9 * H * DIST / h);
  const ahead = unit(add(at, eye, -1)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
  const see = new DOMMatrix([right[0], up[0], ahead[0], 0, right[1], up[1], ahead[1], 0, right[2], up[2], ahead[2], 0, -dot(right, eye), -dot(up, eye), -dot(ahead, eye), 1]);
  const near = 200, far = 4000;                          // depth runs from near to far, so the folds can overlap
  basis = {
    px: new DOMMatrix([K, 0, 0, 0, 0, -K, 0, 0, W / 2, H / 2, 0.5, 1, 0, 0, 1, 0]).multiply(see),
    clip: new DOMMatrix([2 * K / W, 0, 0, 0, 0, 2 * K / H, 0, 0, 0, 0, (far + near) / (far - near), 1, 0, 0, -2 * far * near / (far - near), 0]).multiply(see).toFloat32Array(),
  };
}
// #endregion camera

// #region fold
// state 0 is open, 1 is folded in half, 2 is folded in quarters. a1 and a2 are the two fold angles.
let a1 = 0, a2 = 0, state = 0, moving = false, view = -1, look = shown(0, 0);   // view: the story the camera is close to
const LABELS = ['Fold it in half', 'Fold it again', 'Open it out'];
function animate(ms, step) {
  return new Promise((done) => { anims.push({ t0: 0, ms: reduced.matches ? 1 : ms * timeScale, step, done }); wake(); });
}
let anims = [], timeScale = 1;                             // timeScale slows every animation, for testing
/** Move the camera close to one story, or back out to the whole of what's showing. */
function zoom(i) {
  const from = { ...look }, b = i >= 0 ? box(stories[i]) : shown(a1, a2), pad = i >= 0 ? 14 : 0;
  const to = { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
  view = i;
  return animate(650, (t) => { const e = ease(t); look = Object.fromEntries(Object.keys(to).map((k) => [k, from[k] + (to[k] - from[k]) * e])); });
}
async function foldTo(next) {
  if (moving) return;
  moving = true; foldBtn.disabled = true;
  if (view >= 0) await zoom(-1);
  const from = [a1, a2], to = [next >= 1 ? Math.PI : 0, next >= 2 ? Math.PI : 0];
  // Fold in order and open in the reverse order, like real paper.
  if (to[0] !== from[0] && to[1] !== from[1]) {
    await animate(900, (t) => { a2 = from[1] + (to[1] - from[1]) * ease(t); look = shown(a1, a2); });
    await animate(900, (t) => { a1 = from[0] + (to[0] - from[0]) * ease(t); look = shown(a1, a2); });
  } else await animate(1100, (t) => { const e = ease(t); a1 = from[0] + (to[0] - from[0]) * e; a2 = from[1] + (to[1] - from[1]) * e; look = shown(a1, a2); });
  state = next; moving = false; foldBtn.disabled = false; foldBtn.textContent = LABELS[state];
  placed = ''; wake();
  say(['Open. Every story is live and can be pressed.', 'Folded in half. The bottom of the photo and the crossword are behind the fold.', 'Folded in quarters. Only the top left of the front page is showing.'][state]);
}
// #endregion fold

// #region draw
let stage = null, P = null, mesh = null, visible = false, queued = false, placed = '', last = 0;
let frames = 0, active = 0, steps = 0, reported = false;
function program(gl, fs) {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const at = new Map(), u = (n) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n); };
  return { p, u };
}
/** The sheet as a grid of 8 pixel cells, so the folds bend smoothly. */
function makeMesh(gl, x0, y0, x1, y1, step) {
  const nx = Math.round((x1 - x0) / step), ny = Math.round((y1 - y0) / step), v = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v.push(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
  return { vao, count: idx.length };
}
function draw(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
  last = now;
  // Only a story whose picture changed is uploaded again: the clock every second, the photo every video frame.
  for (const s of stories) if (!stage.has(s) || !e.changedElements || e.changedElements.includes(s)) s.tex = stage.upload(s);
  if (!stage.begin([0, 0, 0, 1]) || !canvas.clientWidth) return;
  W = canvas.clientWidth; H = canvas.clientHeight;
  const gl = stage.gl;
  if (!P) { P = { sheet: program(gl, SHEET), table: program(gl, TABLE) }; mesh = { sheet: makeMesh(gl, 0, 0, SW, SH, 8), table: makeMesh(gl, -3000, -2000, 4000, 3000, 500) }; }
  for (const a of anims) { a.t0 ||= now; const t = Math.min(1, (now - a.t0) / a.ms); a.step(t); a.finished = t >= 1; }
  const finished = anims.filter((a) => a.finished); anims = anims.filter((a) => !a.finished);
  aim(look);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  // The table, then the sheet's shadow on it, then the sheet.
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(P.table.p); gl.uniformMatrix4fv(P.table.u('uClip'), false, basis.clip); gl.uniform1f(P.table.u('uA1'), 0); gl.uniform1f(P.table.u('uA2'), 0); gl.uniform1f(P.table.u('uLift'), -60);
  gl.bindVertexArray(mesh.table.vao); gl.drawElements(gl.TRIANGLES, mesh.table.count, gl.UNSIGNED_INT, 0);
  const sp = P.sheet; gl.useProgram(sp.p);
  gl.uniformMatrix4fv(sp.u('uClip'), false, basis.clip); gl.uniform1f(sp.u('uA1'), a1); gl.uniform1f(sp.u('uA2'), a2); gl.uniform3f(sp.u('uLight'), -0.4, 0.5, 1);
  stories.forEach((s, i) => { const b = box(s); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, s.tex?.tex ?? null); gl.uniform1i(sp.u(`uE${i}`), i); gl.uniform4f(sp.u(`uR${i}`), b.x, b.y, b.w, b.h); });
  gl.bindVertexArray(mesh.sheet.vao);
  gl.uniform1i(sp.u('uShadow'), 1); gl.uniform1f(sp.u('uLift'), -58);
  gl.drawElements(gl.TRIANGLES, mesh.sheet.count, gl.UNSIGNED_INT, 0);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.uniform1i(sp.u('uShadow'), 0); gl.uniform1f(sp.u('uLift'), 0);
  gl.drawElements(gl.TRIANGLES, mesh.sheet.count, gl.UNSIGNED_INT, 0);
  gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
  hits();
  for (const a of finished) setTimeout(a.done);
  frames++;
  if (dt && anims.length) { steps++; active += dt; }
  if (!reported && active > 2) { reported = true; window.__gfx?.report?.('newspaper-perf', `${(steps / active).toFixed(0)} paints a second while folding`, { w: canvas.width, h: canvas.height, fps: steps / active }); }
  if (anims.length) wake(); else last = 0;
}
// #endregion draw

// #region hits
// A story on a flat, showing part of the sheet gets the camera's matrix. A story that a fold cuts through gets
// the same matrix and a clip-path over the hidden part, which clips its hit region too. A story that's wholly
// behind the fold, or on paper that's moving, has its hit box sent far away. Nothing is made inert, so a
// focused crossword square stays focused through a fold.
const away = new DOMMatrix().translate(-1e5, -1e5);
function hits() {
  // While anything moves, the camera moves too, so nothing can be pressed until it stops.
  const key = anims.length ? 'moving' : `${W} ${H} ${a1} ${a2} ${Object.values(look)}`;
  if (key === placed) return;
  placed = key;
  const still = (a) => a === 0 || a === Math.PI, showX = a2 === 0 ? SW : FX, showY = a1 === 0 ? SH : FY;
  for (const s of stories) {
    const b = box(s);
    const ok = !anims.length && still(a1) && still(a2) && b.x < showX && b.y < showY;
    let m = away, clip = '';
    if (ok) {
      const q = geometryUnit(canvas, s, b.w);
      m = new DOMMatrix().scale(q, q).multiply(basis.px).multiply(new DOMMatrix([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, b.x, -b.y, 0.5, 1]));
      const cutR = Math.max(0, b.x + b.w - showX), cutB = Math.max(0, b.y + b.h - showY);
      if (cutR || cutB) clip = `inset(0 ${cutR}px ${cutB}px 0)`;
    }
    if (s.style.clipPath !== clip) s.style.clipPath = clip;
    canvas.updateElementGeometry(s, { canvasTransform: m });
    s.toggleAttribute('data-hit');
  }
}
// #endregion hits

// #region run
function wake() {
  if (!visible || queued || !stage) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; canvas.requestPaint(); });
}
function plain(note) {
  const d = Object.assign(document.createElement('div'), { className: 'plain-fallback' });
  for (const s of stories) s.style.clipPath = '';
  d.append(...canvas.children); canvas.replaceWith(d); foldBtn.hidden = true; say(note); stage = null;
}
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so this is the front page as plain HTML.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 outColor; void main() { outColor = vec4(0); }', attributes: { depth: true },
    onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); P = mesh = null; },
    onRestored: () => { placed = ''; } });
  canvas.addEventListener('paint', (e) => { try { draw(e); } catch (err) { plain(`The paper didn't draw (${err.message}). This is the plain front page.`); window.__gfx?.report?.('newspaper-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => { placed = ''; canvas.requestPaint(); }).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}). This is the plain front page.`); }
foldBtn.addEventListener('click', () => foldTo((state + 1) % 3));
// A tap on a story you aren't close to moves the camera to it, and its controls wait until you are. A tap on
// the table, or on the story you're close to, moves back out.
let down = null, swallow = false;
const storyOf = (t) => stories.findIndex((s) => s === t || s.contains(t));
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now(), target: e.target };
  const i = storyOf(e.target);
  swallow = moving || anims.length > 0 || (i >= 0 && view !== i && W < 700);
  if (swallow) e.preventDefault();
}, true);
canvas.addEventListener('click', (e) => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true);
canvas.addEventListener('pointerup', (e) => {
  if (!down || moving || anims.length) return;
  const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && performance.now() - down.t < 600, i = storyOf(down.target), t = down.target;
  down = null;
  if (!tap) return;
  if (i < 0) { if (view >= 0) zoom(-1); return; }
  if (view !== i && (W < 700 || !t.closest('input, button, label, a, video, select, textarea'))) zoom(i);
  else if (view === i && t === stories[i]) zoom(-1);
});
// #endregion run

// #region live
// The news changes while you read it. Each change repaints one story, and only that story is uploaded again.
const clock = $('clock'), snow = $('snow'), updated = $('updated'), temp = $('temp');
let depth = 3.1, since = Date.now();
const two = (n) => String(n).padStart(2, '0');
setInterval(() => {
  const d = new Date();
  clock.textContent = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  updated.textContent = `Updated ${Math.round((Date.now() - since) / 1000)} s ago`;
}, 1000);
setInterval(() => {
  depth += 0.1 + Math.random() * 0.2; since = Date.now();
  snow.textContent = `${depth.toFixed(1)} cm`;
  temp.textContent = `${(-1 - Math.random() * 2).toFixed(1)} °C`;
}, 6000);
const video = canvas.querySelector('video');
video.play?.().catch(() => say('The photo is a video, and this browser wouldn\'t start it without a tap. Tap the photo.'));
video.addEventListener('click', () => (video.paused ? video.play() : video.pause()));
// The crossword: a letter moves you on, Check counts what's right.
const cells = [...canvas.querySelectorAll('.cell')];
cells.forEach((c, i) => c.addEventListener('input', () => { c.value = c.value.slice(-1).toUpperCase(); if (c.value && cells[i + 1]) cells[i + 1].focus({ preventScroll: true }); }));
// Backspace in an empty square goes back one and clears that one, as crossword apps do.
cells.forEach((c, i) => c.addEventListener('keydown', (e) => {
  if (e.key !== 'Backspace' || c.value || !cells[i - 1]) return;
  e.preventDefault(); cells[i - 1].value = ''; cells[i - 1].focus({ preventScroll: true });
}));
const ANSWER = 'CAREAREAREAREARN';
addEventListener('submit', (e) => {
  const f = e.target;
  if (f.classList?.contains('crossword')) {
    e.preventDefault();
    const right = cells.filter((c, i) => c.value === ANSWER[i]).length;
    $('score').textContent = right === 16 ? 'All 16 right. Well done.' : `${right} of 16 right.`;
  } else if (f.classList?.contains('vote')) {
    e.preventDefault();
    const pick = new FormData(f).get('sunday'), bars = f.querySelectorAll('.vote-bar');
    const votes = [41, 27, 32].map((v, i) => v + (['yes', 'no', 'xmas'][i] === pick ? 1 : 0)), all = votes.reduce((a, b) => a + b);
    bars.forEach((b, i) => { b.style.width = `${(100 * votes[i] / all).toFixed(0)}%`; b.textContent = `${(100 * votes[i] / all).toFixed(0)}%`; });
    f.querySelector('.vote-btn').textContent = 'Thanks';
  }
});
// #endregion live
window.__paper = { set timeScale(v) { timeScale = v; }, zoom, foldTo, get state() { return state; }, get a() { return [a1, a2]; }, get basis() { return basis; }, box, stories, get frames() { return frames; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A clip-path over part of a drawn element clips its hit region', expect: 'pass', why: 'Give a drawable button clip-path: inset() over its right half, draw it, and ask elementFromPoint() on both halves',
    run: async () => {
      const f = await drawn('<button drawable type="button" style="all:revert;margin:0;width:160px;height:60px;clip-path:inset(0 80px 0 0)">Fold</button>', 200, 80), b = f.el;
      f.cv.updateElementGeometry(b, { canvasTransform: new DOMMatrix() }); b.toggleAttribute('data-x'); await tick();
      const r = f.cv.getBoundingClientRect(), left = document.elementFromPoint(r.left + 40, r.top + 30), right = document.elementFromPoint(r.left + 120, r.top + 30);
      return need(left === b && right !== b, `Left half: ${left?.localName ?? 'nothing'}. Clipped right half: ${right?.localName ?? 'nothing'}.`);
    } },
  { name: 'Changing one story\'s text names only that story', expect: 'pass', why: 'Two drawable stories in one canvas; change the clock in the first and read changedElements',
    run: async () => {
      const f = await drawn('<p drawable style="margin:0">12:00:01</p><p drawable style="margin:0">Snow on Mill Lane</p>', 200, 60, (k) => [...k.cv.children].forEach((el, i) => k.ctx.drawElementImage(el, 0, i * 30, el.offsetWidth, el.offsetHeight)));
      await tick(); await tick();
      const got = await namedBy(f, () => { f.cv.children[0].firstChild.data = '12:00:02'; });
      return need(got?.length === 1 && got[0] === f.cv.children[0], got ? `${got.length} named: "${got.map((x) => x.textContent).join('", "')}".` : 'No paint event named an element.');
    } },
  { name: 'A playing video in a drawn story raises a paint event for each new frame', expect: 'pass', why: 'Draw a figure with the snow video in it through a perspective transform for 1.5 seconds and count the paint events that name the figure',
    run: async () => {
      const f = await drawn('<figure drawable style="margin:0;width:160px"><video muted loop playsinline src="snow.webm" style="display:block;width:160px;height:107px"></video></figure>', 200, 120, (k) => { k.ctx.setTransform(1, 0.2, -0.3, 1, 30, 0); k.ctx.drawElementImage(k.el, 0, 0, k.el.offsetWidth, k.el.offsetHeight); });
      const v = f.el.querySelector('video');
      try { await v.play(); } catch (err) { return need(false, `The video didn't play: ${err.message}.`); }
      let n = 0; const on = (e) => { if (e.changedElements?.includes(f.el)) n++; f.ctx.reset(); f.ctx.setTransform(1, 0.2, -0.3, 1, 30, 0); f.ctx.drawElementImage(f.el, 0, 0, f.el.offsetWidth, f.el.offsetHeight); };
      f.cv.addEventListener('paint', on);
      await new Promise((r) => setTimeout(r, 1500));
      f.cv.removeEventListener('paint', on); v.pause();
      return need(n >= 10, `${n} paint events named the figure in 1.5 s (the video is 24 frames a second).`);
    } },
];
runTests($('tests'), supported ? tests : []);
