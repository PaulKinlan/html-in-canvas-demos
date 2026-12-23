// Two live pages in the same place. The top one is printed in ink that goes clear when it's warm, so a
// finger opens a window to the page below. The temperature decides what's seen and what gets the press.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { SimGL } from '/lib/sim-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, frame as tick } from '/lib/check-kit.js';
import { Heat, SKIN, TURNS, CLEAR } from './heat.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('sheet'), cold = $('cold'), warm = $('warm'), pages = [warm, cold], room = $('room'), hold = $('hold'), status = $('status');

// #region ink
const INK = `
uniform sampler2D uCold, uWarm, uHeat; uniform vec2 uSize; uniform float uTurns, uClear;
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// The grid is coarse, so it's read with a cubic filter. A straight line between cells would show as facets.
float heat(vec2 uv) {
  vec2 n = vec2(textureSize(uHeat, 0)), p = uv * n - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = (i - 0.5 + w1 / (w0 + w1)) / n, b = (i + 1.5 + w3 / (w2 + w3)) / n, s = w0 + w1;
  return mix(mix(texture(uHeat, b).r, texture(uHeat, vec2(a.x, b.y)).r, s.x), mix(texture(uHeat, vec2(b.x, a.y)).r, texture(uHeat, a).r, s.x), s.y);
}
// Liquid crystals throw back one colour at a time as they warm: red, then green, then blue.
vec3 crystal(float t) {
  vec3 c = exp(-pow((vec3(t) - vec3(0.19, 0.40, 0.66)) / vec3(0.17, 0.21, 0.20), vec3(2.0)));
  c = c * vec3(0.95, 0.80, 1.05) + vec3(0.40, 0.02, 0.22) * exp(-pow(abs((t - 0.84) / 0.11), 2.0));
  return mix(c, vec3(dot(c, vec3(0.33))), 0.10);
}
void main() {
  vec4 top = texture(uCold, vUv); vec2 px = vUv * uSize;
  float ink = max(top.r, max(top.g, top.b)), grain = noise(px * 0.9) * 0.6 + noise(px * 0.05) * 0.9 - 0.75;
  float t = heat(vUv) + grain * 0.5;
  // The printed letters need a little more heat than the sheet round them, so they're the last to go.
  float x = (t - ink * 2.1 - uTurns) / (uClear - uTurns), clear = smoothstep(0.88, 1.04, x);
  vec2 e = 3.0 / uSize; vec2 slope = vec2(heat(vUv + vec2(e.x, 0)) - heat(vUv - vec2(e.x, 0)), heat(vUv + vec2(0, e.y)) - heat(vUv - vec2(0, e.y)));
  vec3 below = texture(uWarm, vUv - slope * 0.7 / uSize * (1.0 - smoothstep(1.0, 1.5, x)) * 6.0).rgb;
  vec3 sheet = top.rgb * smoothstep(0.42, 0.0, x) + vec3(0.016, 0.017, 0.022) * (1.0 + grain);
  vec3 c = crystal(x) * (0.80 + 0.35 * noise(px * 1.7)) * (1.0 + ink * 0.35);
  c *= 1.0 + 0.5 * clamp(dot(slope, vec2(-0.6, -0.8)) * 0.8, -0.6, 1.0);
  // Skin heat glows a little through the open window, and the edge of the clear patch is thick, like wax.
  vec3 col = mix(sheet + c, below * (1.0 - 0.18 * (1.0 - smoothstep(1.0, 1.35, x))), clear);
  outColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion ink

// #region press
// Both pages lie at 0, 0. Where their hit boxes overlap, the one placed last gets the press. So before a
// press is resolved, look up the temperature under the finger and put the page that can be seen there last.
let heat = null, onTop = null;
function choose(x, y) {
  const page = heat && heat.at(x, y) > (TURNS + CLEAR * 3) / 4 ? warm : cold;
  if (page !== onTop) { onTop = page; place(canvas, pages[0] === page ? [pages[1], page] : [pages[0], page]); }
  return page;
}
function place(cv, order) {
  for (const el of order) { const q = geometryUnit(cv, el, el.offsetWidth); cv.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q) }); }
  for (const el of order) el.toggleAttribute('data-hit');      // clears the browser's remembered answer for this point
}
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const fingers = new Map(), CONTROL = 'input, button, label, [contenteditable]';
addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId), [x, y] = spot(e);
  if (f) { f.to = [x, y]; wake(); } else if (canvas.contains(e.target)) choose(x, y);
}, true);
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = spot(e); choose(x, y);
  // A press on a control warms it only a little, or you'd melt the slider you're holding.
  const at = document.elementFromPoint(e.clientX, e.clientY);
  fingers.set(e.pointerId, { x, y, to: [x, y], rate: at?.closest?.(CONTROL) ? 0.7 : 6 }); wake();
}, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => fingers.delete(e.pointerId), true);
// #endregion press

// #region sources
// Everything else that warms the sheet: a hand held to the back of it at the start, a breath, and the focus.
const HAND = [[0, 0.16, 0.13], [-0.09, 0.09, 0.10], [0.09, 0.10, 0.10], [0.02, 0.26, 0.12]];
for (const [bx, by, tx, ty, r] of [[-0.17, 0.02, -0.30, -0.30, 0.036], [-0.055, -0.03, -0.10, -0.46, 0.040], [0.06, -0.02, 0.13, -0.43, 0.038], [0.16, 0.05, 0.31, -0.25, 0.033], [-0.17, 0.22, -0.44, 0.00, 0.044]]) for (let i = 0; i <= 7; i++) HAND.push([bx + (tx - bx) * i / 7, by + (ty - by) * i / 7, r]);
let clock = 0, breath = -1, focused = null;
function warmUp(dt, W, H) {
  clock += dt;
  if (clock > 0.35 && clock < 1.9) for (const [x, y, r] of HAND) heat.touch(W * (0.53 + x * 0.98), H * 0.5 + y * W * 0.98, r * W, SKIN, r > 0.1 ? 2.6 : 3.4, dt);
  if (breath >= 0) { const k = breath / 1.5; breath = k > 1 ? -1 : breath + dt; heat.touch(W * (0.12 + k * 0.76), H * (0.62 - 0.22 * Math.sin(k * 3.14)), W * (0.16 + 0.1 * k), 34, 5, dt); }
  for (const f of fingers.values()) {                          // along the whole drag, so a fast one leaves no gaps
    const [x, y] = f.to, n = Math.min(12, Math.ceil(Math.hypot(x - f.x, y - f.y) / 14)) || 1;
    for (let i = 1; i <= n; i++) heat.touch(f.x + (x - f.x) * i / n, f.y + (y - f.y) * i / n, 36, SKIN, f.rate * (n > 1 ? 1.8 : 1), dt / (n > 1 ? 1.6 : 1));
    f.x = x; f.y = y;
  }
  // A field with the focus has to be seen. On the lower page it stays warm, on the top one it's kept cold.
  if (focused) {
    const low = warm.contains(focused), a = focused.getBoundingClientRect(), r = canvas.getBoundingClientRect(), y = a.top - r.top + a.height / 2, n = Math.ceil(a.width / 40);
    for (let i = 0; i <= n; i++) heat.touch(a.left - r.left + a.width * i / n, y, Math.max(26, a.height * 0.55), low ? SKIN : Math.min(heat.room, 20), low ? 2.2 : 1.6, dt);
  }
}
canvas.addEventListener('focusin', (e) => { focused = e.target.matches(':focus-visible, [contenteditable]') ? e.target : null; wake(); });
canvas.addEventListener('focusout', () => { focused = null; wake(); });
$('breathe').addEventListener('click', () => { breath = 0; wake(); });
for (const page of pages) page.addEventListener('submit', (e) => e.preventDefault());
for (const t of ['input', 'change']) canvas.addEventListener(t, () => { $('degrees').textContent = `${room.value}°`; wake(); });
// #endregion sources

// #region run
let stage = null, sim = null, ink = null, tex = null, key = '', visible = false, queued = false, fence = null, last = 0;
let frames = 0, active = 0, steps = 0, script = 0, slowest = 0, reported = false;
const say = (t) => { status.textContent = t; };
function plain(note) { const d = Object.assign(document.createElement('div'), { className: 'sheet plain-fallback' }); canvas.replaceWith(d); d.append(cold, warm); say(note); stage = null; }
/** The grid as a texture of 16 bit floats, which every WebGL 2 device can filter. */
function upload() {
  const gl = stage.gl;
  gl.activeTexture(gl.TEXTURE0);
  if (!tex) { tex = { tex: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_2D, tex.tex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  gl.bindTexture(gl.TEXTURE_2D, tex.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, heat.w, heat.h, 0, gl.RED, gl.FLOAT, heat.now);
}
function paint(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.12, (now - last) / 1000) : 0;
  last = now;
  for (const page of pages) if (!stage.has(page) || !e.changedElements || e.changedElements.includes(page)) page.tex = stage.upload(page);
  if (!stage.begin() || !canvas.clientWidth) return;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (key !== `${W}x${H}x${canvas.width}`) { if (!heat || heat.width !== W) { heat = new Heat(W, H, room.valueAsNumber); heat.width = W; } key = `${W}x${H}x${canvas.width}`; onTop = null; choose(-1, -1); }
  if (!sim) { sim = new SimGL(stage.gl); ink = sim.program(INK); }
  const roomy = heat.follow(room.valueAsNumber, dt); heat.loss = hold.checked ? 0 : 1;
  warmUp(dt, W, H);
  const changing = heat.run(dt);
  upload();
  sim.run(ink, null, { uCold: cold.tex, uWarm: warm.tex, uHeat: tex, uSize: [W, H], uTurns: TURNS, uClear: CLEAR });
  frames++; script += performance.now() - now;
  if (dt) { steps++; active += dt; slowest = Math.max(slowest, dt); }
  if (!reported && active > 2.5) { reported = true; const fps = steps / active; window.__gfx?.report?.('body-heat-perf', `${fps.toFixed(0)} paints a second while it's warm, ${(script / frames).toFixed(1)} ms of script each`, { w: canvas.width, h: canvas.height, fps, slowest: slowest * 1000 }); }
  if (changing || roomy || fingers.size || breath >= 0 || focused || clock < 2 || !dt) { fence ??= stage.gl.fenceSync(stage.gl.SYNC_GPU_COMMANDS_COMPLETE, 0); stage.gl.flush(); wake(); } else last = 0;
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
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so these are the two pages as plain HTML.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 outColor; void main() { outColor = vec4(0); }',
    onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); sim = ink = tex = fence = null; }, onRestored: () => say('') });
  canvas.addEventListener('paint', (e) => { try { paint(e); } catch (err) { plain(`The sheet didn't start (${err.message}). These are the plain pages.`); window.__gfx?.report?.('body-heat-error', String(err.message), {}); } });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '0px' }).observe(canvas);
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}). These are the plain pages.`); }
// #endregion run
window.__heat = { get heat() { return heat; }, get frames() { return frames; }, get clock() { return clock; }, get onTop() { return onTop?.id; } };

// ---------------------------------------------------------------- live checks
const TWO = '<div drawable style="margin:0;width:160px;height:90px"><button type="button" style="all:revert;width:120px;height:60px">Lower</button></div><div drawable style="margin:0;width:160px;height:90px"><button type="button" style="all:revert;width:120px;height:60px">Upper</button></div>';
const tests = [
  { name: 'Of two pages in one place, the one placed last gets the press', expect: 'pass', why: 'Lay two drawable elements at 0, 0, call updateElementGeometry() on both in one order and then the other, and ask elementFromPoint() each time',
    run: async () => {
      const f = await drawn(TWO, 160, 90, (k) => { for (const el of k.cv.children) k.ctx.drawElementImage(el, 0, 0, el.offsetWidth, el.offsetHeight); }), [a, b] = f.cv.children, r = f.cv.getBoundingClientRect(), ask = () => document.elementFromPoint(r.left + 50, r.top + 30)?.textContent;
      place(f.cv, [b, a]); await tick(); const first = ask();
      place(f.cv, [a, b]); const second = ask();
      return need(first === 'Lower' && second === 'Upper', `Lower placed last: ${first}. Upper placed last, asked in the same task: ${second}.`);
    } },
  { name: 'The heat keeps to the clock at any frame rate', expect: 'pass', why: 'Warm the same spot for a second and let it cool for a second, once in 120 steps a second and once in 10, and compare the middle',
    run: async () => {
      const go = (fps) => { const h = new Heat(200, 200, 18); for (let i = 0; i < fps * 2; i++) { if (i < fps) h.touch(100, 100, 36, SKIN, 6, 1 / fps); h.run(1 / fps); } return h.at(100, 100); };
      const fast = go(120), slow = go(10);
      return need(Math.abs(fast - slow) < 0.5, `${fast.toFixed(2)} degrees at 120 frames a second, ${slow.toFixed(2)} at 10.`);
    } },
  { name: 'A second of heat costs little script', expect: 'pass', why: 'Run the grid of a 380 by 620 sheet for one second of its own time and time it',
    run: async () => { const h = new Heat(380, 620, 18); h.touch(190, 300, 60, SKIN, 9, 1); const t = performance.now(); for (let i = 0; i < 10; i++) h.run(0.1); const ms = performance.now() - t; return need(ms < 400, `${ms.toFixed(0)} ms for one second of heat on ${h.w} by ${h.h} cells.`); } },
];
runTests($('tests'), supported ? tests : []);
