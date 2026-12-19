// A heading in liquid silk. The heading is an editable <h2>. Its texture goes into one WebGL 2 shader,
// which gives every pixel the page coloured magenta a silk material (folds that flow, a sheen, a glow),
// and leaves the rest of the text as it is. Pointer presses push ridges through the silk.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('bench'), mark = $('mark'), status = $('status'), palette = $('palette'), flow = $('flow'), reset = $('reset');
const ORIGINAL = mark.innerHTML;

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;        // the heading, in CSS pixels
uniform float uTime, uFlow, uPress, uGlow;
uniform vec2 uPointer;     // in the heading's 0..1 space
uniform vec3 uA, uB, uC, uD;
in vec2 vUv;
out vec4 outColor;

// How magenta a premultiplied pixel is: the mark the page uses for "make this silk".
float silkOf(vec4 t) {
  if (t.a < 0.02) return 0.0;
  vec3 c = t.rgb / t.a;
  return smoothstep(0.35, 0.75, min(c.r, c.b) - c.g) * t.a;
}
// The folds: a height field of waves bent by other waves, plus rings round the last press.
float fold(vec2 uv) {
  vec2 p = uv * uSize / 90.0;
  float t = uTime * uFlow;
  vec2 q = p + 0.7 * vec2(sin(p.y * 1.6 + t * 0.9), cos(p.x * 1.2 - t * 0.7));
  float h = 0.55 * sin(q.x * 2.1 + 1.6 * sin(q.y * 1.7 + t));
  h += 0.35 * sin((q.x + q.y) * 3.3 - t * 1.3);
  h += 0.15 * sin(q.y * 6.0 + q.x * 1.5 + t * 2.1);
  vec2 d = (uv - uPointer) * uSize;
  float r = length(d);
  h += uPress * 0.9 * sin(r * 0.11 - uTime * 7.0) * exp(-r * 0.011);
  return h;
}
vec3 colourAt(float x) {
  x = fract(x);
  return x < 0.333 ? mix(uA, uB, x * 3.0) : x < 0.666 ? mix(uB, uC, (x - 0.333) * 3.0) : mix(uC, uD, (x - 0.666) * 3.0);
}
void main() {
  vec4 t = texture(uTex, vUv);
  float s = silkOf(t);
  vec2 px = 1.0 / uSize;
  // The glow: magenta pixels round this one at three distances, blurred, under everything.
  float glow = 0.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.3927;
    vec2 dir = vec2(cos(a), sin(a)) * px;
    glow += silkOf(texture(uTex, vUv + dir * 9.0)) + silkOf(texture(uTex, vUv + dir * 19.0)) + silkOf(texture(uTex, vUv + dir * 31.0));
  }
  glow = clamp(glow / 48.0, 0.0, 1.0) * uGlow;
  // The plain text keeps its own colour.
  vec4 plain = t * (1.0 - smoothstep(0.0, 0.05, s));
  if (s < 0.01) {
    vec3 g = colourAt(0.55 + 0.1 * sin(uTime * uFlow * 0.5 + vUv.x * 3.0));
    float ga = glow * 0.45;
    outColor = plain + vec4(g * ga, ga) * (1.0 - plain.a);
    return;
  }
  // A rounded edge: the slope of the letter's own alpha, sampled 2 px each way.
  float ax = silkOf(texture(uTex, vUv + vec2(px.x * 2.0, 0.0))) - silkOf(texture(uTex, vUv - vec2(px.x * 2.0, 0.0)));
  float ay = silkOf(texture(uTex, vUv + vec2(0.0, px.y * 2.0))) - silkOf(texture(uTex, vUv - vec2(0.0, px.y * 2.0)));
  float h = fold(vUv), hx = fold(vUv + vec2(px.x, 0.0)) - h, hy = fold(vUv + vec2(0.0, px.y)) - h;
  vec3 n = normalize(vec3(-hx * 18.0 - ax * 1.4, -hy * 18.0 - ay * 1.4, 1.0));
  vec3 L = normalize(vec3(-0.4, -0.6, 0.7));
  float diffuse = 0.55 + 0.45 * max(dot(n, L), 0.0);
  float sheen = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 22.0);
  float rim = pow(1.0 - n.z, 2.0);
  vec3 c = colourAt(0.5 * h + 0.18 * n.x + vUv.x * 0.35 + uTime * uFlow * 0.03) * diffuse;
  c += vec3(1.0, 0.95, 0.9) * (0.65 * sheen + 0.25 * rim);
  outColor = vec4(c * s, s) + plain;
}`;
// #endregion shader

const PALETTES = {
  candy: ['#ffb000', '#ff3d6e', '#c41cff', '#ff7a1a'],
  ocean: ['#00e0c6', '#1a7cff', '#5b2bff', '#00b3ff'],
  gold: ['#fff1b0', '#e5a619', '#8a5a00', '#ffd75e'],
  oil: ['#21e6a6', '#ff3dbb', '#3d5bff', '#ffe23d'],
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// #region draw
let stage = null, press = 0, pointer = [0.7, 0.6], last = 0, time = 0, visible = false, queued = 0, uploads = 0, box = { x: 0, y: 0, w: 0, h: 0 }, geoKey = '';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function layout() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  box = { x: Math.round((w - mark.offsetWidth) / 2), y: Math.round((h - mark.offsetHeight) / 2), w: mark.offsetWidth, h: mark.offsetHeight };
  // The heading's hit box and caret go where the quad is drawn.
  const unit = geometryUnit(canvas, mark, box.w);
  const key = `${unit}:${box.x}:${box.y}:${canvas.width}`;
  if (key !== geoKey) {
    geoKey = key;
    canvas.updateElementGeometry(mark, { canvasTransform: new DOMMatrix().scale(unit, unit).translate(box.x, box.y) });
    mark.toggleAttribute('data-hit');
  }
}
function paint(changed) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (!reduced.matches) time += dt;
  press *= Math.exp(-dt * 0.9);
  layout();
  if (!stage.begin()) return;
  if (!changed || changed.includes(mark) || !uploads) { stage.upload(mark); uploads++; }
  const [a, b, c, d] = PALETTES[palette.value].map(rgb);
  stage.quad(mark, ElementGL.rect(canvas, box.x, box.y, box.w, box.h), (gl, u) => {
    gl.uniform1f(u('uFlow'), Number(flow.value));
    gl.uniform1f(u('uPress'), press);
    gl.uniform1f(u('uGlow'), 1);
    gl.uniform2f(u('uPointer'), pointer[0], pointer[1]);
    gl.uniform1f(u('uTime'), time);
    gl.uniform3f(u('uA'), ...a); gl.uniform3f(u('uB'), ...b); gl.uniform3f(u('uC'), ...c); gl.uniform3f(u('uD'), ...d);
  });
  if (visible && !queued && !reduced.matches) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); });
}
// #endregion draw

function plain(note) {
  canvas.replaceWith(Object.assign(document.createElement('div'), { className: 'stage plain-fallback' }));
  const box = document.querySelector('.plain-fallback');
  box.append(mark);
  status.textContent = note;
}

if (!glSupported) plain('This browser has no HTML-in-canvas API for WebGL. The heading is plain HTML with a CSS gradient on the silk word.');
else {
  try {
    stage = new ElementGL(canvas, {
      fragment: FRAGMENT,
      onLost: () => { status.textContent = 'The WebGL context was lost. Waiting for the browser to give it back.'; },
      onRestored: () => { status.textContent = ''; uploads = 0; geoKey = ''; },
    });
  } catch (e) {
    plain(`WebGL 2 didn't start (${e.message}). The heading is plain HTML.`);
  }
}
if (stage) {
  canvas.addEventListener('paint', (e) => paint(e.changedElements));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) canvas.requestPaint(); }, { rootMargin: '200px' }).observe(canvas);
  new ResizeObserver(() => { geoKey = ''; canvas.requestPaint(); }).observe(canvas);
}

// #region input
// A press sends rings through the silk from the point pressed. Moving with the button down drags them.
function poke(e, strength) {
  const r = canvas.getBoundingClientRect();
  pointer = [(e.clientX - r.left - box.x) / box.w, (e.clientY - r.top - box.y) / box.h];
  press = Math.max(press, strength);
  canvas.requestPaint?.();
}
canvas.addEventListener('pointerdown', (e) => poke(e, 1));
canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') poke(e, e.buttons ? 1 : 0.35); });
palette.addEventListener('change', () => { mark.dataset.palette = palette.value; canvas.requestPaint?.(); });
flow.addEventListener('input', () => canvas.requestPaint?.());
reset.addEventListener('click', () => { mark.innerHTML = ORIGINAL; canvas.requestPaint?.(); });
// #endregion input
window.__silk = { get uploads() { return uploads; }, get box() { return box; } };

// ---------------------------------------------------------------- live checks, on their own 2D fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const HEAD = '<h2 id="fh" drawable contenteditable="plaintext-only" style="margin:0;font:900 48px/1 system-ui,sans-serif;color:#111;background:transparent">make <span style="color:#f0f">pop</span></h2>';
async function drawn(width = 300, height = 80) {
  const f = fixtureCanvas(testStage(), HEAD, width, height);
  f.h = f.cv.querySelector('#fh');
  await frame(); await frame();
  await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(f.h, 0, 0, f.h.offsetWidth, f.h.offsetHeight); r(); }, { once: true }); f.cv.requestPaint(); });
  await frame();
  return f;
}
const tests = [
  { name: 'Magenta text keeps its hue at its soft edges', expect: 'pass', why: 'Draw "make pop" with "pop" in #f0f, copy it, and sort every pixel with some alpha into magenta, near-black and neither',
    run: async () => {
      const f = await drawn();
      const copy = document.createElement('canvas'); copy.width = f.cv.width; copy.height = f.cv.height;
      const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const d = g.getImageData(0, 0, copy.width, copy.height).data;
      let pink = 0, dark = 0, other = 0, edge = 0;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255; if (a < 0.05) continue;
        const r = d[i] / 255 / a, gr = d[i + 1] / 255 / a, b = d[i + 2] / 255 / a;
        if (Math.min(r, b) - gr > 0.5) { pink++; if (a < 0.9) edge++; } else if (Math.max(r, gr, b) < 0.25) dark++; else other++;
      }
      return need(pink > 200 && other < (pink + dark) * 0.05, `${pink} magenta pixels (${edge} of them soft edges), ${dark} dark, ${other} neither.`);
    } },
  { name: 'Typing into the heading raises a paint event that names it', expect: 'pass', why: 'Change the text of a drawn contenteditable heading and read changedElements on the next paint',
    run: async () => {
      const f = await drawn();
      const got = new Promise((r) => { f.cv.addEventListener('paint', (e) => r(e.changedElements ?? null), { once: true }); setTimeout(() => r(undefined), 800); });
      f.h.firstChild.textContent = 'made ';
      const list = await got;
      return need(Array.isArray(list) && list.includes(f.h), list === undefined ? 'No paint event within 800 ms.' : `changedElements: ${list ? list.map((e) => e.localName + (e.id ? '#' + e.id : '')).join(', ') || 'empty' : 'not given'}.`);
    } },
  { name: 'A caret can be placed in the drawn heading from a point', expect: 'pass', why: 'Move the heading 40 px right with updateElementGeometry(), then ask caretPositionFromPoint() for the point over the "p" of "pop"',
    run: async () => {
      const f = await drawn(320, 80);
      const unit = geometryUnit(f.cv, f.h, f.h.offsetWidth);
      f.cv.updateElementGeometry(f.h, { canvasTransform: new DOMMatrix().scale(unit, unit).translate(40, 10) }); f.h.toggleAttribute('data-x');
      const span = f.h.querySelector('span'), r = f.cv.getBoundingClientRect();
      const x = r.left + 40 + span.offsetLeft + 4, y = r.top + 10 + f.h.offsetHeight / 2;
      const pos = document.caretPositionFromPoint?.(x, y);
      const node = pos?.offsetNode;
      return need(node && span.contains(node) && pos.offset <= 1, pos ? `Offset ${pos.offset} in "${node.textContent}".` : 'caretPositionFromPoint() returned null.');
    } },
];
runTests($('tests'), glSupported ? tests : []);
