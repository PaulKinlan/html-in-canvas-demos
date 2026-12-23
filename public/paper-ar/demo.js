// Paper AR. A printed marker is found in each camera frame with no library, the form's homography is worked
// out from its corners, and the same matrix places the drawn form on the paper and its hit box on the screen.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, frame as tick } from '/lib/check-kit.js';
import { findMarker, homography, apply, multiply, drawMarker } from './track.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('ar'), card = canvas.querySelector('.card'), status = $('status');
const say = (t) => { status.textContent = t; };

// #region sources
// Frames come from the camera or from a test sheet: a plain 2D canvas that draws a marked sheet of paper on a
// desk, turning and sliding, with a light falling across it. Both are only read through a small copy.
const sheet = Object.assign(document.createElement('canvas'), { width: 480, height: 640 });
function paintSheet(t) {
  const g = sheet.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  const wood = g.createLinearGradient(0, 0, 480, 640);
  wood.addColorStop(0, '#6d4a2f'); wood.addColorStop(1, '#4a301d');
  g.fillStyle = wood; g.fillRect(0, 0, 480, 640);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,15,5,${0.05 + 0.05 * Math.sin(i * 7.3)})`; g.fillRect(0, i * 16 + 6 * Math.sin(i), 480, 3); }
  const s = 330 * (0.92 + 0.08 * Math.sin(t * 0.7)), a = 0.35 * Math.sin(t * 0.5), k = 0.12 * Math.sin(t * 0.37);
  g.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a) + k, Math.cos(a), 240 + 30 * Math.sin(t * 0.6), 320 + 40 * Math.cos(t * 0.45));
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-s / 2 - 14 + 8, -s / 2 - 14 + 10, s + 28, s * 1.25 + 28);
  g.fillStyle = '#f3efe4'; g.fillRect(-s / 2 - 14, -s / 2 - 14, s + 28, s * 1.25 + 28);
  g.translate(-s / 2, -s / 2); drawMarker(g, s);
  g.fillStyle = '#555'; g.font = `${s * 0.045}px system-ui`; g.fillText('Point the camera here', s * 0.02, s * 1.1);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const light = g.createRadialGradient(120 + 60 * Math.sin(t * 0.3), 80, 40, 240, 320, 560);
  light.addColorStop(0, 'rgba(255,240,200,0.10)'); light.addColorStop(1, 'rgba(10,20,60,0.42)');
  g.fillStyle = light; g.fillRect(0, 0, 480, 640);
}
let source = sheet, video = null, moving = false, t0 = performance.now();
async function useCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video ??= Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    video.srcObject = stream; await video.play();
    source = video; moving = false; say('Camera on. Point it at the printed marker.'); wake();
  } catch (e) { say(`The camera didn't start (${e.name}: ${e.message}). The test sheet is still here.`); }
}
const size = () => (source === video ? [video.videoWidth, video.videoHeight] : [sheet.width, sheet.height]);
// #endregion sources

// #region track
// The frame is copied into a small plain canvas and read there. That canvas is never drawable, and the drawable
// canvas is never read back.
const small = document.createElement('canvas'), sg = small.getContext('2d', { willReadFrequently: true });
const DW = 180;
let corners = null, seen = 0, ms = 0, light = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]];
// Where the form goes on the printed sheet, in the marker's units (the frame is 0 to 1).
const FORM = [0.15, 0.26, 0.85, 0.86];
function track() {
  const [sw, sh] = size();
  if (!sw) return;
  const dh = Math.round(DW * sh / sw);
  if (small.width !== DW || small.height !== dh) { small.width = DW; small.height = dh; }
  sg.drawImage(source, 0, 0, DW, dh);
  const t = performance.now();
  const px = sg.getImageData(0, 0, DW, dh).data; // gfx-allow: a plain copy made for reading, never drawable
  const found = findMarker(px, DW, dh);
  ms = ms * 0.9 + (performance.now() - t) * 0.1;
  if (found) {
    const k = 0.55;                                    // a little smoothing, so the form doesn't shiver
    corners = corners && seen ? corners.map((c, i) => [c[0] + (found[i][0] - c[0]) * k, c[1] + (found[i][1] - c[1]) * k]) : found;
    seen = 8;
    // The paper's own light: its colour just inside each inner corner of the frame.
    const H = homography([[0, 0], [1, 0], [1, 1], [0, 1]], corners);
    light = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]].map(([u, v]) => {
      const [x, y] = apply(H, u === 0.2 && v === 0.2 ? 0.3 : u, v).map(Math.round), i = (Math.min(dh - 1, Math.max(0, y)) * DW + Math.min(DW - 1, Math.max(0, x))) * 4;
      return [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
    });
  } else if (seen) seen--;
}
// #endregion track

// #region pose
// One matrix from the form's own CSS pixels to the canvas's CSS pixels: form to marker units, marker units to
// the small frame (from the corners), small frame to the screen (cover fit).
function pose(W, H) {
  if (!corners || !seen) return null;
  const [sw, sh] = size(), cover = Math.max(W / sw, H / sh), f = sw / DW;
  const toScreen = [cover * f, 0, (W - sw * cover) / 2, 0, cover * f, (H - sh * cover) / 2, 0, 0, 1];
  const ew = card.offsetWidth, eh = card.offsetHeight, [x0, y0, x1, y1] = FORM;
  const toMarker = [(x1 - x0) / ew, 0, x0, 0, (y1 - y0) / eh, y0, 0, 0, 1];
  return multiply(toScreen, multiply(homography([[0, 0], [1, 0], [1, 1], [0, 1]], corners), toMarker));
}
/** The same 3 by 3 matrix as a DOMMatrix, for updateElementGeometry(). */
const asDOM = (M) => new DOMMatrix([M[0], M[3], 0, M[6], M[1], M[4], 0, M[7], 0, 0, 1, 0, M[2], M[5], 0, M[8]]);
// #endregion pose

// #region draw
const VERT_BG = `#version 300 es
in vec2 aPos; uniform vec4 uFit; out vec2 vUv;
void main() { vUv = aPos; vec2 p = uFit.xy + aPos * uFit.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0, 1); }`;
const FRAG_BG = `#version 300 es
precision mediump float; in vec2 vUv; out vec4 o; uniform sampler2D uTex;
void main() { o = vec4(texture(uTex, vUv).rgb, 1); }`;
// The form is drawn with multiply blending: white leaves the paper as it is, ink darkens it, so the form takes
// the paper's light and shadow. The vertex shader does the homography, so the texture follows the perspective.
const VERT_FORM = `#version 300 es
in vec2 aPos; uniform mat3 uH; uniform vec2 uView, uSize; out vec2 vUv;
void main() { vUv = aPos; vec3 q = uH * vec3(aPos * uSize, 1); gl_Position = vec4(2.0 * q.x / uView.x - q.z, q.z - 2.0 * q.y / uView.y, 0, q.z); }`;
const FRAG_FORM = `#version 300 es
precision mediump float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec3 uL[4]; uniform float uFade;
void main() {
  vec4 t = texture(uTex, vUv);
  vec3 ink = t.rgb + (1.0 - t.a);                     // premultiplied, on white
  vec3 l = mix(mix(uL[0], uL[1], vUv.x), mix(uL[3], uL[2], vUv.x), vUv.y);
  float paper = max(max(l.r, l.g), l.b);
  ink = mix(ink, vec3(0.12 * paper), step(ink.r + ink.g + ink.b, 0.3) * 0.5);  // black ink still shows a little light
  o = vec4(mix(vec3(1), ink, uFade), 1);
}`;
let stage = null, P = null, bgTex = null, cardTex = null, visible = false, queued = false, placed = '', fade = 0, frames = 0, active = 0, reported = false, last = 0;
function programs(gl) {
  const make = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    const at = new Map();
    return { p, u: (n) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n); } };
  };
  return { bg: make(VERT_BG, FRAG_BG), form: make(VERT_FORM, FRAG_FORM) };
}
function wake() { if (!visible || queued || !stage) return; queued = true; requestAnimationFrame(() => { queued = false; canvas.requestPaint(); }); }
function draw(e) {
  if (!stage || stage.lost) return;
  if (!stage.has(card) || !e.changedElements || e.changedElements.includes(card)) {
    try { cardTex = stage.upload(card); } catch (err) { if (!/paint record/.test(err.message)) throw err; wake(); return; }
  }
  const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (moving) paintSheet((now - t0) / 1000);
  track();
  if (!stage.begin([0, 0, 0, 1])) return;
  const gl = stage.gl, W = canvas.clientWidth, H = canvas.clientHeight, [sw, sh] = size();
  P ??= programs(gl);
  // The frame, cover fitted.
  bgTex ??= gl.createTexture();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const cover = Math.max(W / sw, H / sh), fw = sw * cover / W, fh = sh * cover / H;
  gl.useProgram(P.bg.p); gl.uniform1i(P.bg.u('uTex'), 0); gl.uniform4f(P.bg.u('uFit'), (1 - fw) / 2, (1 - fh) / 2, fw, fh);
  gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enable(gl.BLEND);
  // The form on the paper.
  const M = pose(W, H);
  fade += ((M ? 1 : 0) - fade) * (dt ? 1 - Math.exp(-dt * 10) : 1);
  if (M && cardTex && fade > 0.01) {
    gl.useProgram(P.form.p); gl.bindTexture(gl.TEXTURE_2D, cardTex.tex);
    gl.uniform1i(P.form.u('uTex'), 0); gl.uniformMatrix3fv(P.form.u('uH'), false, [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
    gl.uniform2f(P.form.u('uView'), W, H); gl.uniform2f(P.form.u('uSize'), card.offsetWidth, card.offsetHeight);
    gl.uniform3fv(P.form.u('uL'), light.flat()); gl.uniform1f(P.form.u('uFade'), fade);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  hits(M);
  const live = moving || source === video;
  if (live) {
    wake();
    if (dt) { frames++; active += dt; }
    if (!reported && active > 3) { reported = true; window.__gfx?.report?.('paper-ar-perf', `${(frames / active).toFixed(0)} frames a second, finding the marker took ${ms.toFixed(1)} ms`, { w: canvas.width, h: canvas.height, fps: frames / active, trackMs: ms, camera: source === video }); }
  } else last = 0;
  $('track-state').textContent = M ? `Marker found, ${ms.toFixed(1)} ms a frame to find it.` : 'No marker in view.';
}
// #endregion draw

// #region hits
// The hit box gets the same matrix as the picture. With no marker in view it is moved off the canvas, so a
// press on the desk presses nothing.
function hits(M) {
  const key = M ? M.map((v) => v.toFixed(3)).join() : 'away';
  if (key === placed) return;
  placed = key;
  const q = geometryUnit(canvas, card, card.offsetWidth);
  canvas.updateElementGeometry(card, { canvasTransform: M ? new DOMMatrix().scale(q, q).multiply(asDOM(M)) : new DOMMatrix().translate(-1e5, -1e5) });
  card.toggleAttribute('data-hit');
}
// #endregion hits

// #region run
function plain(note) { const d = document.createElement('div'); d.className = 'plain-fallback'; d.append(card); canvas.replaceWith(d); say(note); stage = null; }
paintSheet(0);
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so here is the card on its own.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 o; void main() { o = vec4(0); }',
    onLost: () => { P = bgTex = cardTex = null; say('The WebGL context was lost. Waiting for the browser to give it back.'); },
    onRestored: () => { placed = ''; } });
  canvas.addEventListener('paint', (e) => { try { draw(e); } catch (err) { plain(`The camera view didn't draw (${err.message}).`); window.__gfx?.report?.('paper-ar-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => { placed = ''; canvas.requestPaint(); }).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}).`); }
$('camera').addEventListener('click', useCamera);
$('move').addEventListener('click', () => {
  if (source === video) { video.srcObject?.getTracks().forEach((t) => t.stop()); source = sheet; }
  moving = !moving; t0 = performance.now() - 2000; $('move').textContent = moving ? 'Stop the test sheet' : 'Move the test sheet'; corners = null; wake();
});
// #endregion run

// #region card
// The loyalty card: eight stamps, a name, and a free coffee once all eight are stamped.
const stamps = [...card.querySelectorAll('.stamp')], claim = card.querySelector('.claim'), out = card.querySelector('.card-out');
card.addEventListener('change', () => {
  const n = stamps.filter((s) => s.checked).length;
  claim.disabled = n < 8; out.textContent = n < 8 ? `${8 - n} more for a free coffee.` : 'Card full.';
});
card.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = card.querySelector('.name').value.trim() || 'you';
  out.textContent = `One free coffee for ${name}. Stamps cleared.`;
  stamps.forEach((s) => { s.checked = false; }); claim.disabled = true;
});
// #endregion card

window.__ar = { get corners() { return corners; }, get ms() { return ms; }, pose, findMarker, paintSheet, sheet, set moving(v) { moving = v; wake(); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The tracker finds the marker in a turned, sheared, shaded frame', expect: 'pass', why: 'Draw the marker on a desk with a known matrix and a shadow across it into a plain 180 by 240 canvas, run findMarker() and compare its corners with the true ones',
    run: async () => {
      const c = Object.assign(document.createElement('canvas'), { width: 180, height: 240 }), g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#5a3c24'; g.fillRect(0, 0, 180, 240);
      const m = new DOMMatrix([Math.cos(0.5), Math.sin(0.5), -Math.sin(0.5) + 0.15, Math.cos(0.5), 95, 110]), s = 90;
      g.setTransform(m); g.fillStyle = '#eee8dc'; g.fillRect(-s / 2 - 8, -s / 2 - 8, s + 16, s + 40); g.translate(-s / 2, -s / 2); drawMarker(g, s);
      g.setTransform(1, 0, 0, 1, 0, 0); const sh = g.createLinearGradient(0, 0, 180, 0); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)'); g.fillStyle = sh; g.fillRect(0, 0, 180, 240);
      const t0 = performance.now(), got = findMarker(g.getImageData(0, 0, 180, 240).data, 180, 240), took = performance.now() - t0;
      if (!got) throw new Error('No marker found.');
      const truth = [[0, 0], [s, 0], [s, s], [0, s]].map(([x, y]) => { const p = m.transformPoint(new DOMPoint(x - s / 2, y - s / 2)); return [p.x, p.y]; });
      const err = Math.max(...got.map((p, i) => Math.hypot(p[0] - truth[i][0], p[1] - truth[i][1])));
      return need(err < 2.5, `Corners within ${err.toFixed(2)} px of the truth, top left first, in ${took.toFixed(1)} ms.`);
    } },
  { name: 'A homography from four corners puts them exactly where they belong', expect: 'pass', why: 'Solve for the matrix that takes a unit square to four points and map the square\'s corners back through it',
    run: async () => {
      const to = [[12, 30], [190, 4], [220, 160], [5, 140]], H = homography([[0, 0], [1, 0], [1, 1], [0, 1]], to);
      const err = Math.max(...[[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y], i) => { const p = apply(H, x, y); return Math.hypot(p[0] - to[i][0], p[1] - to[i][1]); }));
      return need(err < 1e-6, `Largest error ${err.toExponential(1)} px.`);
    } },
  { name: 'The homography as a canvasTransform moves the hit box onto the paper', expect: 'pass', why: 'Give a drawn button a projective DOMMatrix from a homography and ask elementFromPoint() at the mapped middle and at its old place',
    run: async () => {
      const f = await drawn('<button drawable type="button" style="all:revert;width:80px;height:40px">Stamp</button>', 300, 200);
      const M = homography([[0, 0], [80, 0], [80, 40], [0, 40]], [[150, 60], [260, 80], [250, 170], [140, 140]]);
      f.cv.updateElementGeometry(f.el, { canvasTransform: asDOM(M) }); f.el.toggleAttribute('data-x'); await tick();
      const b = f.cv.getBoundingClientRect(), mid = apply(M, 40, 20), there = document.elementFromPoint(b.left + mid[0], b.top + mid[1]) === f.el, old = document.elementFromPoint(b.left + 20, b.top + 20) === f.el;
      return need(there && !old, `At the mapped middle (${mid.map(Math.round).join(', ')}): ${there ? 'the button' : 'something else'}. At its old place: ${old ? 'still the button' : 'not the button'}.`);
    } },
];
runTests($('tests'), tests);
