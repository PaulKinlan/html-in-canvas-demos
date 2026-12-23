// Marbling a live order form. The form is a child of one WebGL 2 canvas. Every drop of ink, pull of the
// stylus or comb and swirl is a closed-form map of the tray (ops.js). The shader draws each pixel by
// walking those maps backwards to the place on the bath it came from, which is ink, bare bath or the
// form's own picture. A tap is walked back the same way, so the form's hit box follows the pointer.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { FLOATS, DROP, TINE, SWIRL, drop, tine, swirl, unmarble, forward, hitMatrix } from './ops.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('tray'), card = $('card'), status = $('status'), said = $('said');

const INKS = [
  ['Lapis', '#22397f'], ['Madder', '#a3322b'], ['Ochre', '#c8922a'],
  ['Malachite', '#2c7656'], ['Lamp black', '#1f1c1a'], ['Bone', '#f1e9d6'],
];
const BATH = '#e9dfc9';
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uTex;     // the form's picture
uniform sampler2D uOps;     // the operations, three texels each
uniform sampler2D uBake;    // older operations folded into one map
uniform int uFrom, uTo, uBaked, uMode;
uniform vec2 uCanvas;       // the tray in CSS pixels
uniform vec4 uCard;         // where the form sits on the bath before any marbling
uniform float uDpr;
uniform vec3 uInk[6];
uniform vec3 uBath;
in vec2 vUv;
out vec4 outColor;

vec4 op(int t) { return texelFetch(uOps, ivec2(t % 384, t / 384), 0); }

// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }

// Walk the operations [from, to) backwards. Returns true when the point is inside a drop of ink.
bool walk(inout vec2 p, int from, int to, out float ink, out vec2 local, inout vec2 near) {
  for (int i = to - 1; i >= from; i--) {
    vec4 a = op(i * 3);
    if (a.x < 1.5) {                                  // a drop pushes everything out of its circle
      vec4 b = op(i * 3 + 1);
      vec2 d = p - a.yz;
      float r = a.w, l2 = dot(d, d);
      if (l2 < r * r) { ink = b.x; local = d / r; return true; }
      float gap = sqrt(l2) - r;
      if (near.y == 0.0 && gap < 1.0 / uDpr) near = vec2(b.x, 1.0 - gap * uDpr);
      p = a.yz + d * sqrt(1.0 - r * r / l2);
    } else if (a.x < 2.5) {                           // a stylus or comb carries colour along its path
      vec4 b = op(i * 3 + 1), c = op(i * 3 + 2);
      vec2 A = a.yz, M = vec2(a.w, b.x), N = vec2(-M.y, M.x);
      vec2 q = p;
      for (int n = 0; n < 3; n++) {
        vec2 rel = q - A;
        float u = dot(rel, M), d = dot(rel, N);
        float f = c.x > 0.0 ? step(abs(d), c.y) * exp(1.6 * (cos(6.2831853 * d / c.x) - 1.0))
                            : 1.0 / (1.0 + d * d / (b.w * b.w));
        float win = smoothstep(-c.z, 0.0, u) * (1.0 - smoothstep(b.y, b.y + c.z, u));
        q = p - M * b.z * f * win;
      }
      p = q;
    } else {                                          // a swirl turns each ring by less the further out it is
      vec4 b = op(i * 3 + 1);
      vec2 d = p - a.yz;
      float ang = -a.w * b.x / (length(d) + b.x);
      float cs = cos(ang), sn = sin(ang);
      p = a.yz + vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
    }
  }
  return false;
}

// Older operations, baked into one map: a displacement for bath and form, or a drop's own coordinates.
bool lookBake(inout vec2 p, out float ink, out vec2 local) {
  vec2 uv = vec2(p.x / uCanvas.x, 1.0 - p.y / uCanvas.y);
  ivec2 sz = textureSize(uBake, 0);
  vec4 n = texelFetch(uBake, clamp(ivec2(uv * vec2(sz)), ivec2(0), sz - 1), 0);
  if (n.b > 0.5) { ink = n.b - 1.0; local = n.rg; return true; }
  // Next to a drop the blend would mix a displacement with a drop's coordinates, so take the nearest.
  vec4 m = texture(uBake, uv);
  p += m.b > 0.001 ? n.rg : m.rg;
  return false;
}

vec3 inkColour(float ink, vec2 local) {
  vec3 c = uInk[int(ink + 0.5)];
  float r = length(local);
  c *= 0.92 + 0.14 * fbm(local * 2.6 + ink * 13.7);   // pigment is never quite even
  c *= 1.0 - 0.2 * smoothstep(0.78, 1.0, r);          // a darker rim where the drop met the bath
  return c;
}

void main() {
  vec2 p0 = vUv * uCanvas, p = p0, local = vec2(0), near = vec2(0);
  float ink = 0.0;
  bool hit = walk(p, uFrom, uTo, ink, local, near);
  if (!hit && uBaked == 1) hit = lookBake(p, ink, local);
  if (uMode == 1) { outColor = hit ? vec4(local, ink + 1.0, 1.0) : vec4(p - p0, 0.0, 1.0); return; }

  vec3 col;
  if (hit) col = inkColour(ink, local);
  else {
    col = uBath * (0.955 + 0.07 * fbm(p * 0.016));     // the bath's own mottling moves with the marbling
    vec2 hs = uCard.zw * 0.5, cc = uCard.xy + hs + vec2(0.0, 7.0);
    vec2 q = abs(p - cc) - hs + 14.0;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 14.0;
    col *= 1.0 - 0.2 * (1.0 - smoothstep(-6.0, 20.0, sd));   // the form floats, so it has a shadow
    vec2 uv = (p - uCard.xy) / uCard.zw;
    if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) {
      vec4 t = texture(uTex, uv);
      col = col * (1.0 - t.a) + t.rgb;
    }
  }
  if (near.y > 0.0) col = mix(col, uInk[int(near.x + 0.5)], clamp(near.y, 0.0, 1.0) * 0.85);
  col *= 0.985 + 0.03 * noise(gl_FragCoord.xy * 0.7);   // the sheet's grain stays where it is
  outColor = vec4(col, 1.0);
}`;
// #endregion shader

// ---------------------------------------------------------------- state
const MAX_OPS = 4096, ROW = 128;               // 128 operations (384 texels) to a row of the data texture
const LIVE = 64;                               // how many recent operations the shader walks before the bake
const ops = new Float32Array(MAX_OPS * FLOATS);
const base = new Float32Array(MAX_OPS);        // each operation's full strength, for animating it
const STRENGTH = { [DROP]: 3, [TINE]: 6, [SWIRL]: 3 };
let count = 0, groups = [], anims = [], gesture = null, wash = null;
let dirtyLo = Infinity, dirtyHi = -1;
let stage = null, gl = null, opsTex = null, bake = null, baked = 0, floatTarget = false, capacity = MAX_OPS;
let box = { x: 0, y: 0, w: 1, h: 1 }, pointer = null, uploaded = false, queued = 0, visible = false;
let opened = false, frames = 0, scriptMs = 0, reported = false;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const view = () => ops.subarray(0, count * FLOATS);
function touch(i) { dirtyLo = Math.min(dirtyLo, i); dirtyHi = Math.max(dirtyHi, i); if (i < baked) baked = 0; }
function setStrength(i, f) { const k = i * FLOATS; ops[k + STRENGTH[ops[k]]] = base[i] * f; touch(i); }
function push(o, f = 1) {
  if (count >= capacity) { say(`The tray holds ${capacity.toLocaleString()} strokes. Wash it back to start again.`); return -1; }
  const i = count++;
  ops.set(o, i * FLOATS);
  base[i] = o[STRENGTH[o[0]]];
  setStrength(i, f);
  return i;
}
function say(text) { status.textContent = text; }

// #region bake
// The shader walks only the newest operations. Older ones are folded, 64 at a time, into a half-float
// texture the size of the canvas: each texel holds how far that point moved, or where it is in a drop.
function textures() {
  opsTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, opsTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ROW * 3, MAX_OPS / ROW, 0, gl.RGBA, gl.FLOAT, null);
  dirtyLo = 0; dirtyHi = Math.max(0, count - 1);
  floatTarget = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  bake = null; baked = 0;
  // Without a float render target every operation is walked for every pixel, so fewer fit.
  capacity = floatTarget ? MAX_OPS : 400;
}
function bakeTargets() {
  const w = canvas.width, h = canvas.height;
  if (bake && bake.w === w && bake.h === h) return bake;
  if (bake) for (const t of bake.t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
  bake = { w, h, t: [0, 1].map(() => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) floatTarget = false;
    return { tex, fbo };
  }), read: 0 };
  baked = 0;
  return bake;
}
function bakeStep(settled) {
  if (!floatTarget || !(count - baked > LIVE && settled - baked >= 16)) return;
  const b = bakeTargets();
  if (!floatTarget) { capacity = Math.max(count, 400); return; }
  for (let n = 0; n < 2 && count - baked > LIVE && settled - baked >= 16; n++) {
    const to = Math.min(baked + 64, settled);
    const write = b.t[1 - b.read];
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
    stage.begin();
    gl.disable(gl.BLEND);
    draw(1, baked, to, baked > 0, b.t[b.read].tex);
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    b.read = 1 - b.read;
    baked = to;
  }
}
// #endregion bake

// #region draw
function layout() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const w = card.offsetWidth, h = card.offsetHeight;
  const next = { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
  if (next.x !== box.x || next.y !== box.y || next.w !== box.w || next.h !== box.h) { box = next; place(); }
}
function draw(mode, from, to, useBake, bakeTex) {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  stage.quad(card, ElementGL.rect(canvas, 0, 0, W, H), (g, u) => {
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, opsTex); g.uniform1i(u('uOps'), 1);
    g.activeTexture(g.TEXTURE2); g.bindTexture(g.TEXTURE_2D, bakeTex); g.uniform1i(u('uBake'), 2);
    g.activeTexture(g.TEXTURE0);
    g.uniform1i(u('uMode'), mode); g.uniform1i(u('uFrom'), from); g.uniform1i(u('uTo'), to); g.uniform1i(u('uBaked'), useBake ? 1 : 0);
    g.uniform2f(u('uCanvas'), W, H);
    g.uniform4f(u('uCard'), box.x, box.y, box.w, box.h);
    g.uniform1f(u('uDpr'), canvas.width / W);
    g.uniform3fv(u('uInk'), INKS.flatMap(([, hex]) => rgb(hex)));
    g.uniform3f(u('uBath'), ...rgb(BATH));
  });
}
function uploadOps() {
  if (dirtyHi < dirtyLo) return;
  const r0 = Math.floor(dirtyLo / ROW), r1 = Math.floor(Math.min(dirtyHi, MAX_OPS - 1) / ROW);
  gl.bindTexture(gl.TEXTURE_2D, opsTex);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r0, ROW * 3, r1 - r0 + 1, gl.RGBA, gl.FLOAT, ops, r0 * ROW * FLOATS);
  dirtyLo = Infinity; dirtyHi = -1;
}
function paint(changed) {
  if (!stage || stage.lost) return;
  const t0 = performance.now();
  step(t0);
  if (!uploaded || !changed || changed.includes(card)) { stage.upload(card); uploaded = true; }
  layout();
  uploadOps();
  // Operations still growing, or under the finger, stay out of the bake.
  let settled = count;
  for (const a of anims) settled = Math.min(settled, a.i);
  if (gesture) settled = Math.min(settled, gesture.first);
  if (wash) settled = Math.min(settled, groups.at(-1)?.start ?? 0);
  bakeStep(settled);
  if (!stage.begin([0, 0, 0, 1])) return;
  const tex = bake ? bake.t[bake.read].tex : opsTex;
  draw(0, Math.min(baked, count), count, baked > 0 && !!bake, bake ? tex : null);
  frames++; scriptMs += performance.now() - t0;
  if (lastPaint) { active += Math.min(1, (t0 - lastPaint) / 1000); steps++; }     // only frames that follow each other
  lastPaint = busy() ? t0 : 0;
  if (busy()) schedule();
  else if (frames > 30 && !reported) report();
}
function busy() { return anims.length || gesture || wash || (floatTarget && count - baked > LIVE); }
function schedule() { if (visible && !queued) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); }); }
let active = 0, steps = 0, lastPaint = 0;
function report() {
  reported = true;
  const fps = steps / (active || 1);
  const text = `${fps.toFixed(0)} paints a second while it moves, ${frames} frames, ${(scriptMs / frames).toFixed(1)} ms of script each, ${count} operations, ${baked} baked, float target ${floatTarget}`;
  window.__gfx?.report?.('marbling-perf', text, { fps, frames, ms: scriptMs / frames, count, baked, floatTarget, dpr: devicePixelRatio });
}
// #endregion draw

// ---------------------------------------------------------------- the hit box
function setGeometry(m) {
  const unit = geometryUnit(canvas, card, box.w);
  canvas.updateElementGeometry(card, { canvasTransform: new DOMMatrix().scale(unit, unit).multiply(m) });
  card.toggleAttribute('data-hit');
}
// #region place
// With nothing marbled the form is where it is drawn. Otherwise its hit box is put under the pointer with
// the matrix the walk has at that point, and taken away when the pointer is over ink.
function place() {
  if (!stage) return;
  if (!count) return setGeometry(new DOMMatrix().translate(box.x, box.y));
  const p = pointer ?? { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  setGeometry(hitMatrix(view(), p.x, p.y, box) ?? new DOMMatrix().translate(-1e5, -1e5));
}
// #endregion place

// ---------------------------------------------------------------- animation
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
function step(now) {
  if (gesture?.kind === 'drop') {
    const held = (now - gesture.t0) / 1000;
    const k = gesture.first * FLOATS;
    ops[k + 3] = base[gesture.first] = 10 + 62 * (1 - Math.exp(-held / 0.7));
    touch(gesture.first);
  }
  anims = anims.filter((a) => {
    const t = reduced.matches ? 1 : (now - a.t0) / a.dur;
    if (t < 0) return true;
    setStrength(a.i, ease(t));
    return t < 1;
  });
  if (wash) {
    const g = groups.at(-1);
    if (!g) { wash = null; place(); return; }
    const t = reduced.matches ? 1 : (now - wash.t0) / wash.per;
    if (t >= 1) {
      count = g.start; groups.pop(); touch(count); wash.t0 = now;
      anims = anims.filter((a) => a.i < count);
      if (wash.once || !groups.length) { wash = null; place(); }
    } else for (let i = g.start; i < g.end; i++) setStrength(i, 1 - ease(t));
  }
}

// #region input
// Tools work where the press isn't on one of the form's controls. The press is placed first, so the
// browser's own hit test sees the form where it's drawn.
const tool = () => document.querySelector('[name=tool]:checked').value;
const ink = () => Number(document.querySelector('[name=ink]:checked').value);
const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const CONTROL = 'input, button, label, select, textarea, a, output';

canvas.addEventListener('pointermove', (e) => {
  pointer = at(e);
  if (gesture && e.pointerId === gesture.id) return stroke(pointer);
  place();
}, true);
canvas.addEventListener('pointerdown', (e) => {
  pointer = at(e);
  place();
  const hit = document.elementFromPoint(e.clientX, e.clientY);
  if (hit && card.contains(hit) && hit.closest(CONTROL)) return;   // the form's own control takes it
  if (wash || gesture) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  begin(e.pointerId, pointer);
}, true);
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => {
  if (!gesture || e.pointerId !== gesture.id) return;
  groups.at(-1).end = count;
  gesture = null;
  place();
  schedule();
});
canvas.addEventListener('pointerleave', () => { pointer = null; });

function begin(id, p) {
  const kind = tool(), first = count;
  if (kind === 'drop' && push(drop(p.x, p.y, 10, ink())) < 0) return;
  if (kind === 'swirl' && push(swirl(p.x, p.y, 0.0001, 64)) < 0) return;
  groups.push({ start: first, end: count });
  gesture = { id, kind, first, last: p, angle: null, t0: performance.now() };
  schedule();
}
function stroke(p) {
  const g = gesture;
  if (g.kind === 'swirl') {
    const k = g.first * FLOATS, cx = ops[k + 1], cy = ops[k + 2];
    if (Math.hypot(p.x - cx, p.y - cy) < 12) return;
    const a = Math.atan2(p.y - cy, p.x - cx);
    if (g.angle !== null) {
      let d = a - g.angle;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      ops[k + 3] = base[g.first] = ops[k + 3] + d * 1.4;
      touch(g.first);
    }
    g.angle = a;
  } else if (g.kind === 'stylus' || g.kind === 'comb') {
    // Short straight pulls, so the fixed-point inverse in the shader stays exact enough.
    let dist = Math.hypot(p.x - g.last.x, p.y - g.last.y);
    while (dist >= 9) {
      const s = Math.min(14, dist) / dist;
      const nx = g.last.x + (p.x - g.last.x) * s, ny = g.last.y + (p.y - g.last.y) * s;
      const seg = Math.hypot(nx - g.last.x, ny - g.last.y);
      const o = g.kind === 'comb'
        ? tine(g.last.x, g.last.y, nx, ny, seg * 0.95, { lambda: 6, spacing: 26, halfWidth: 26 * 4.5 })
        : tine(g.last.x, g.last.y, nx, ny, seg * 0.95, { lambda: 9 });
      if (push(o) < 0) break;
      g.last = { x: nx, y: ny };
      dist = Math.hypot(p.x - nx, p.y - ny);
    }
    groups.at(-1).end = count;
  }
  schedule();
}

$('undo').addEventListener('click', () => { if (groups.length && !gesture) { wash = { t0: performance.now(), per: 320, once: true }; schedule(); } });
$('wash').addEventListener('click', () => {
  if (!groups.length || gesture) return;
  wash = { t0: performance.now(), per: Math.min(420, Math.max(35, 2600 / groups.length)) };
  schedule();
});
card.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(card), n = f.get('n'), name = String(f.get('name') || '').trim() || 'you';
  said.value = `${n} ${n === '1' ? 'sheet' : 'sheets'} for ${name}${f.get('gilt') ? ', with gilt edges' : ''}.`;
});
// #endregion input

// #region patterns
// The traditional patterns, as lists of operations. Each grows in over a fraction of a second, so you
// can watch the bath being worked. A pattern is one undo.
function pour(name) {
  if (gesture || wash) return;
  const W = canvas.clientWidth, H = canvas.clientHeight, now = performance.now();
  const start = count;
  let t = 0;
  const add = (o, dur, gap) => { const i = push(o, 0); if (i >= 0) anims.push({ i, t0: now + t, dur }); t += gap; };
  const rnd = mulberry(name.length * 977 + count);
  const stone = (n, rMin, rMax, inks) => {
    for (let i = 0; i < n; i++) add(drop(rnd() * W, rnd() * H, rMin + (rMax - rMin) * rnd() ** 1.6, inks[i % inks.length]), 380, 22);
  };
  const comb = (vertical, spacing, disp, dir = 1) => {
    const o = vertical
      ? tine(W / 2, dir > 0 ? -60 : H + 60, W / 2, dir > 0 ? H + 60 : -60, disp, { lambda: 7, spacing, halfWidth: W, ramp: 40 })
      : tine(dir > 0 ? -60 : W + 60, H / 2, dir > 0 ? W + 60 : -60, H / 2, disp, { lambda: 7, spacing, halfWidth: H, ramp: 40 });
    add(o, 700, 520);
  };
  const mine = [ink(), ...[0, 1, 2, 3, 5].filter((i) => i !== ink())];
  if (name === 'opening') {
    // What the tray shows first: a few drops round the edge, and two swirls that take the corners with them.
    [[0.1, 0.09, 30, 1], [0.86, 0.06, 40, 0], [0.95, 0.3, 24, 2], [0.04, 0.62, 34, 3], [0.9, 0.9, 46, 1], [0.92, 0.88, 26, 5], [0.12, 0.93, 44, 0], [0.16, 0.95, 24, 2], [0.5, 0.99, 30, 3], [0.84, 0.05, 20, 5], [0.42, 0.03, 22, 2]]
      .forEach(([x, y, r, i]) => add(drop(x * W, y * H, r, i), 600, 110));
    add(swirl(W * 0.88, H * 0.16, 1.9, 34), 1400, 200);
    add(swirl(W * 0.12, H * 0.86, -2.2, 36), 1400, 0);
  }
  if (name === 'stone') stone(48, 9, 34, mine.slice(0, 4));
  if (name === 'chevron') {
    stone(56, 16, 44, mine.slice(0, 3));
    t += 300;
    for (let y = 18, d = 1; y < H; y += 46, d = -d) add(tine(d > 0 ? -60 : W + 60, y, d > 0 ? W + 60 : -60, y, 46, { lambda: 15, ramp: 40 }), 600, 140);
  }
  if (name === 'nonpareil' || name === 'bouquet') {
    stone(110, 9, 26, mine.slice(0, 4));
    t += 300;
    comb(true, 64, 44, 1);
    comb(false, 26, 20, 1);
    if (name === 'bouquet') {
      for (let y = 40, j = 0; y < H; y += 70, j++) for (let x = 30 + (j % 2) * 30; x < W; x += 60) add(swirl(x, y, (j % 2 ? 1 : -1) * 1.1, 20), 500, 24);
    }
  }
  if (count > start) groups.push({ start, end: count });
  schedule();
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
$('pour').addEventListener('click', () => pour($('pattern').value));
// #endregion patterns

// ---------------------------------------------------------------- start
function plain(note) {
  const div = Object.assign(document.createElement('div'), { className: 'tray plain-fallback' });
  canvas.replaceWith(div);
  div.append(card);
  document.querySelector('.tools')?.setAttribute('hidden', '');
  say(note);
}
if (!glSupported) plain('This browser has no HTML-in-canvas API for WebGL, so the form is plain HTML and nothing can be marbled.');
else {
  try {
    stage = new ElementGL(canvas, {
      fragment: FRAGMENT,
      onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); opsTex = null; bake = null; },
      onRestored: () => { gl = stage.gl; textures(); uploaded = false; say(''); },
    });
    gl = stage.gl;
    textures();
  } catch (e) {
    stage = null;
    plain(`WebGL 2 didn't start (${e.message}). The form is plain HTML.`);
  }
}
if (stage) {
  canvas.addEventListener('paint', (e) => paint(e.changedElements));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!visible) return; canvas.requestPaint(); if (!opened) { opened = true; requestAnimationFrame(() => pour('opening')); } }, { rootMargin: '0px' }).observe(canvas);
  new ResizeObserver(() => { baked = 0; canvas.requestPaint(); }).observe(canvas);
}
window.__marbling = { get count() { return count; }, get baked() { return baked; }, get floatTarget() { return floatTarget; }, get box() { return box; }, pour, ops: () => view().slice() };

// ---------------------------------------------------------------- live checks, on their own 2D fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const FORM = '<form id="ff" drawable style="margin:0;width:260px;padding:16px;background:#fff;font:16px system-ui;box-sizing:border-box"><p style="margin:0 0 70px">Marbled</p><button type="button" id="fb" style="all:revert;width:120px;height:40px;margin-left:120px">Order</button></form>';
async function fixture() {
  const f = fixtureCanvas(testStage(), FORM, 300, 220);
  f.form = f.cv.querySelector('#ff'); f.btn = f.cv.querySelector('#fb');
  await frame(); await frame();
  await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(f.form, 0, 0, f.form.offsetWidth, f.form.offsetHeight); r(); }, { once: true }); f.cv.requestPaint(); });
  await frame();
  return f;
}
const tests = [
  { name: 'Each drop, tine and swirl has an exact inverse', expect: 'pass', why: 'Move 3,000 random points forward through a drop, a long comb and a swirl, walk them back with the code the hit test uses, and take the largest error',
    run: async () => {
      const rnd = mulberry(7);
      const cases = [drop(150, 110, 40, 0), tine(-500, 100, 900, 100, 60, { lambda: 7, spacing: 30, halfWidth: 400, ramp: 40 }), swirl(150, 110, 2.4, 50)];
      let worst = 0;
      for (const o of cases) for (let n = 0; n < 1000; n++) {
        const x = rnd() * 300, y = rnd() * 220;
        const [fx, fy] = forward(o, x, y);
        const back = unmarble(Float32Array.from(o), fx, fy);
        worst = Math.max(worst, Math.hypot(back.x - x, back.y - y));
      }
      return need(worst < 0.01, `Largest error ${worst.toExponential(2)} px over 3,000 points.`);
    } },
  { name: 'A button turned by a swirl is hit where the swirl draws it', expect: 'pass', why: 'Swirl a drawn form by 1.6 radians, find where the button\'s centre is drawn, give the form the matrix from the walk at that point and hit test it there',
    run: async () => {
      const f = await fixture();
      const o = swirl(150, 110, 1.6, 60), list = Float32Array.from(o);
      const b = { x: f.btn.offsetLeft + 60, y: f.btn.offsetTop + 20 };
      const [px, py] = forward(o, b.x, b.y);
      const r = f.cv.getBoundingClientRect(), unit = geometryUnit(f.cv, f.form, f.form.offsetWidth);
      const flat = document.elementFromPoint(r.left + px, r.top + py);
      f.cv.updateElementGeometry(f.form, { canvasTransform: new DOMMatrix().scale(unit, unit).multiply(hitMatrix(list, px, py, { x: 0, y: 0 })) });
      f.form.toggleAttribute('data-x');
      const got = document.elementFromPoint(r.left + px, r.top + py);
      return need(got === f.btn && flat !== f.btn, `The button is drawn at ${px.toFixed(0)}, ${py.toFixed(0)} (it sits at ${b.x}, ${b.y}). Without the matrix that point hits ${flat?.localName ?? 'nothing'}; with it, ${got?.id ? '#' + got.id : got?.localName ?? 'nothing'}.`);
    } },
  { name: 'A point inside a drop of ink hits nothing in the form', expect: 'pass', why: 'Drop ink over the button and ask the walk for a matrix at the button\'s centre',
    run: async () => {
      const b = { x: 180, y: 106 };
      const m = hitMatrix(Float32Array.from(drop(b.x, b.y, 30, 1)), b.x, b.y, { x: 0, y: 0 });
      const res = unmarble(Float32Array.from(drop(b.x, b.y, 30, 1)), b.x + 5, b.y);
      return need(m === null && res.ink === 1, `hitMatrix() gave ${m ? 'a matrix' : 'null'}; the walk says ink ${res.ink}.`);
    } },
];
runTests($('tests'), glSupported ? tests : []);
