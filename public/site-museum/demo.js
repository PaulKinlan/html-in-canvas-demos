// A gallery you can walk round. Every picture is a page of this site. The nearest ones run in iframes, and the rest
// hang as stills painted from the page's last picture.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('gallery'), room = $('room'), status = $('status'), liveSelect = $('live');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (t) => { status.textContent = t; };

// #region plan
// The room, in CSS pixels, with the eye at height 0. Pictures hang on both long walls and there's a big one at the end.
const HALF = 520, FLOOR = 400, CEIL = 470, FIRST = 620, GAP = 640, END = FIRST + GAP * 4 + 620, HANG = -20, EYE = 276, EDGE = 26;
const PH = 430;
let W = 0, H = 0, PW = 300, laidOut = '';
const pictures = [...canvas.querySelectorAll('.label')].map((label, i) => {
  const end = i === 10, side = end ? 0 : i % 2 ? 1 : -1;
  return { i, label, href: label.value, title: label.querySelector('b').textContent, side, x: side * HALF, z: end ? -END : -(FIRST + Math.floor(i / 2) * GAP), turn: side < 0 ? 90 : side > 0 ? -90 : 0, s: end ? 1.5 : 1, still: null, has: 0, live: 0, tries: 0 };
});
function layout() {
  const key = `${canvas.clientWidth}x${canvas.clientHeight}`;
  if (key === laidOut) return;
  laidOut = key; W = canvas.clientWidth; H = canvas.clientHeight; PW = Math.min(340, W - 60);
  for (const f of frames) size(f.el);
}
const size = (el) => { el.style.width = `${PW}px`; el.style.height = `${PH}px`; };
// #endregion plan

// #region camera
// Where you are, which way you face and how wide the lens is. A walk goes from one of these to another.
const eye = { x: 0, z: -60, yaw: 0, d: 330 };
const wide = () => Math.max(330, W * 0.8);
let walk = null, near = null, strides = 0;
const ease = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
function go(to, then) {
  let turn = ((to.yaw - eye.yaw) % 360 + 540) % 360 - 180;
  const far = Math.hypot(to.x - eye.x, to.z - eye.z), time = reduced.matches ? 0 : Math.min(2.6, 0.45 + far / 900 + Math.abs(turn) / 260);
  walk = { from: { ...eye }, to: { ...to, yaw: eye.yaw + turn }, t: 0, time, far, then };
  wake();
}
/** The spot in front of a picture where one of its CSS pixels is one of the canvas's. */
const upTo = (p) => { const d = 560, back = (d + 16) * p.s; return { x: p.x - p.side * back, z: p.side ? p.z : p.z + back, yaw: p.side * 90, d }; };
/** The spot across the room, where it's a painting again. */
const across = (p) => (p.side ? { x: -p.side * (HALF - 120), z: p.z + 150, yaw: p.side * 76, d: wide() } : { x: 0, z: p.z + 1300, yaw: 0, d: wide() });
function view() {
  const bob = walk && walk.far > 60 ? Math.sin(strides / 42) * 5 : 0, lens = new DOMMatrix(); lens.m34 = -1 / eye.d;
  return new DOMMatrix().translate(W / 2, EYE + bob).multiply(lens).translate(0, 0, eye.d).rotate(0, eye.yaw, 0).translate(-eye.x, 0, -eye.z);
}
/** A picture's own plane: origin at its top left corner, z coming out of the wall. */
const onWall = (v, p, out = 0) => v.translate(p.x, HANG, p.z).rotate(0, p.turn, 0).scale(p.s).translate(-PW / 2, -PH / 2, out);
const away = (p) => Math.hypot(p.x - eye.x, p.z - eye.z);
// #endregion camera

// #region pool
// A few iframes serve all eleven pictures. A picture that has never been seen needs one to get its first still. After
// that the nearest pictures keep them, and a page that loses its iframe is unloaded.
const frames = [];
const HIDE = '#site-nav,.checks-gate,#test-stage{display:none!important} html{scrollbar-width:none}';
let allowed = 1, visible = false;
function addFrame() {
  const el = Object.assign(document.createElement('iframe'), { title: 'A picture that is a running page' });
  el.setAttribute('drawable', ''); el.className = 'page'; el.inert = true; size(el); canvas.append(el);
  const f = { el, p: null, ready: false, fresh: false, tex: null, since: 0 };
  el.addEventListener('load', () => hang(f));
  frames.push(f);
}
function setLive(n) {
  allowed = n;
  while (frames.length < n) addFrame();
  while (frames.length > n) { const f = frames.pop(); drop(f); stage?.forget(f.el); f.el.remove(); }
  share();
}
function drop(f) { if (f.p) f.p.frame = null; f.p = null; f.ready = false; f.tex = null; }
function share() {
  if (!visible || !stage) return;
  const order = [...pictures].sort((a, b) => away(a) - away(b)), bare = order.filter((p) => !p.still && p.tries < 2);
  const want = [...new Set([...(near ? [near] : []), ...bare, ...order])].slice(0, allowed);
  const free = frames.filter((f) => !f.p || !want.includes(f.p));
  for (const p of want) {
    if (p.frame) continue;
    const f = free.shift(); drop(f);
    f.p = p; p.frame = f; f.since = performance.now(); p.tries++;
    f.el.title = p.title;
    f.el.contentWindow.location.replace(`${p.href}?autochecks=0`);
  }
}
function hang(f) {
  const doc = f.el.contentDocument, p = f.p;
  if (!p || !doc || doc.URL === 'about:blank' || !doc.URL.includes(p.href)) return;
  doc.head.append(Object.assign(doc.createElement('style'), { textContent: HIDE }));
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) stepBack(); });
  // Hang the page with its own demo in the frame, not its heading.
  const demo = doc.querySelector('main canvas');
  if (demo) f.el.contentWindow.scrollTo(0, p.scroll ?? demo.getBoundingClientRect().top + f.el.contentWindow.scrollY - 8);
  setTimeout(() => { if (f.p === p) { f.ready = f.fresh = true; p.ms = Math.round(performance.now() - f.since); if (near === p && !walk) { f.el.inert = false; say(`"${p.title}" is running. Use it, or step back.`); } wake(); } }, 600);
}
// #endregion pool

// #region still
// The picture for a wall is a small copy of the page's texture, made on the GPU, with mipmaps so that it doesn't
// shimmer from the far end of the room. It outlives the page.
const SW = 320, SH = 440;
let fbs = null;
function keepStill(p, from) {
  const gl = stage.gl; fbs ??= [gl.createFramebuffer(), gl.createFramebuffer()];
  if (!p.still) {
    p.still = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, p.still); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, SW, SH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
  }
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbs[0]); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from.tex, 0);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbs[1]); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.still, 0);
  gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, SW, SH, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, p.still); gl.generateMipmap(gl.TEXTURE_2D);
}
// #endregion still

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex, uStill; uniform vec2 uSize; uniform float uTime, uMode, uPaint, uHas, uLive, uLens, uShade; uniform vec4 uEye; uniform vec2 uCanvas; uniform vec3 uTone;
in vec2 vUv; out vec4 outColor;
const float HALF = 520.0, FLOOR = 400.0, CEIL = 470.0, FIRST = 620.0, GAP = 640.0, END = 3800.0, HANG = -20.0, EDGE = 26.0;
// Whole numbers, so a phone GPU can't round neighbouring cells differently (see PR 190).
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }

// How much light a lamp over each picture throws on the wall, from the distance along the wall and the height.
float lamp(float along, float y) { float a = along / 230.0, b = (y + 120.0) / 260.0; return exp(-(a * a + b * b)); }
vec3 wall(vec2 q, float light, float wide) {           // q.x along the wall, q.y down
  float soft = clamp(2.0 / max(wide, 0.01) - 0.4, 0.0, 1.0);
  vec2 d = vec2(q.x / 64.0, q.y / 92.0); float row = floor(d.y); d.x += 0.5 * mod(row, 2.0); vec2 c = fract(d) - 0.5;
  float r = length(c * vec2(1.0, 1.25)), a = atan(c.y, c.x);
  float damask = smoothstep(0.03, 0.0, abs(r - 0.30 - 0.09 * cos(a * 4.0)) - 0.02) + smoothstep(0.02, 0.0, r - 0.10 - 0.04 * cos(a * 6.0));
  vec3 col = uTone * (0.92 + 0.13 * damask * soft);
  if (q.y > 236.0) {                                   // the dado: panels, rail and skirting
    vec2 p = vec2(mod(q.x, 160.0) - 80.0, q.y - 304.0); float box = max(abs(p.x) - 62.0, abs(p.y) - 38.0);
    col = uTone * 1.1; col *= 1.0 + 0.8 * smoothstep(3.0, 0.0, abs(box)) * soft * (p.y < 0.0 ? 0.6 : -0.7);
    if (q.y < 246.0) col = vec3(0.42, 0.31, 0.18); if (q.y > 366.0) col = vec3(0.16, 0.10, 0.06);
  }
  if (q.y < -420.0) col = vec3(0.78, 0.74, 0.66) * (0.8 + 0.2 * sin(q.y * 0.4));
  return col * (0.40 + 1.15 * light + 0.25 * smoothstep(200.0, 400.0, q.y));
}
vec3 ceiling(vec2 q) {                                 // a skylight down the middle, coffers either side
  float glass = smoothstep(190.0, 180.0, abs(q.x)), bar = smoothstep(3.0, 6.0, abs(mod(q.y, 160.0) - 80.0)) * smoothstep(2.0, 5.0, abs(q.x));
  vec3 sky = mix(vec3(0.62, 0.74, 0.90), vec3(0.95, 0.97, 1.0), noise(q * 0.006 + uTime * 0.02));
  vec2 k = abs(fract(vec2((abs(q.x) - 190.0) / 165.0, q.y / 160.0)) - 0.5); float coffer = smoothstep(0.36, 0.40, max(k.x, k.y));
  return mix(mix(vec3(0.30, 0.28, 0.24), vec3(0.62, 0.58, 0.50), coffer), sky * bar + vec3(0.12) * (1.0 - bar), glass);
}
// The room is a box, so a ray from the eye finds its wall with one division for each pair.
vec3 inside(vec3 o, vec3 d, out float t) {
  float tx = ((d.x > 0.0 ? HALF : -HALF) - o.x) / d.x, ty = ((d.y > 0.0 ? FLOOR : -CEIL) - o.y) / d.y, tz = ((d.z > 0.0 ? 200.0 : -END) - o.z) / d.z;
  t = min(tx, min(ty, tz)); vec3 p = o + d * t; float wide = t / uLens;
  if (t == ty) return d.y > 0.0 ? vec3(-1.0) : ceiling(p.xz);
  if (t == tx) { float along = mod(-p.z - FIRST + GAP * 0.5, GAP) - GAP * 0.5; return wall(p.zy, lamp(along, p.y), wide * 2.0) * (0.75 + 0.25 * smoothstep(0.0, 60.0, p.y + CEIL)); }
  return wall(p.xy + vec2(32.0, 0.0), lamp(p.x * 0.7, p.y), wide);
}
vec3 parquet(vec2 q, float wide) {                     // herringbone
  vec2 u = mat2(0.7071, -0.7071, 0.7071, 0.7071) * q / 26.0; vec2 c = floor(u); float k = mod(c.x - c.y, 4.0); vec2 f = fract(u), id, e;
  if (k < 2.0) { id = vec2(c.x - k, c.y); e = vec2((f.x + k) / 2.0, f.y); } else { id = vec2(c.x, c.y - (3.0 - k)) + 71.0; e = vec2((f.y + 3.0 - k) / 2.0, f.x); }
  float soft = clamp(6.0 / max(wide, 0.01) - 0.5, 0.0, 1.0);
  float tone = mix(0.5, hash(id), soft), gap = min(min(e.x, 1.0 - e.x) * 2.0, min(e.y, 1.0 - e.y));
  float grain = noise(vec2(e.x * 5.0, e.y * 18.0) + id * 3.7);
  return mix(vec3(0.30, 0.17, 0.08), vec3(0.52, 0.32, 0.16), tone * 0.75 + grain * 0.25 * soft) * mix(1.0, smoothstep(0.0, 0.06, gap) * 0.5 + 0.5, soft);
}

// The page as brush strokes. Each cell of a jittered grid lays one stroke in the colour of the still under its middle,
// pointing along the edges of the picture. Small cells go over big ones.
float ridge = 0.0;
vec3 strokes(vec2 uv, vec2 size, float has, out float laid) {
  vec2 px = uv * size; vec2 h = vec2(9.0) / size;
  #define LUM(o) dot(textureLod(uStill, uv + (o), 3.0).rgb, vec3(0.3, 0.6, 0.1))
  vec2 g = vec2(LUM(vec2(h.x, 0)) - LUM(vec2(-h.x, 0)), LUM(vec2(0, h.y)) - LUM(vec2(0, -h.y)));
  float turn = length(g) > 0.03 ? atan(g.y, g.x) + 1.5708 : 6.28 * noise(px / 90.0);
  vec2 along = vec2(cos(turn), sin(turn)); vec3 col = textureLod(uStill, uv, 4.0).rgb; laid = 0.0; float top = -1.0;
  for (int layer = 0; layer < 2; layer++) {
    float s = layer == 0 ? 20.0 : 9.5; vec2 cell = floor(px / s);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(i, j), salt = c + float(layer) * 57.0; float r = hash(salt);
      if (r > has * 1.05) continue;
      vec2 mid = (c + 0.5 + 0.7 * (vec2(hash(salt + 11.0), hash(salt + 23.0)) - 0.5)) * s, d = px - mid;
      d = vec2(dot(d, along), dot(d, vec2(-along.y, along.x))) / (s * vec2(1.15, 0.52));
      float bristle = noise(vec2(d.x * 1.5, d.y * 7.0) + r * 40.0), in1 = 1.0 - smoothstep(0.72, 1.0, length(d) + 0.35 * (bristle - 0.5));
      float over = float(layer) + r;
      if (in1 > 0.05 && over > top) {
        vec3 ink = textureLod(uStill, clamp(mid / size, 0.01, 0.99), layer == 0 ? 2.5 : 1.0).rgb * (0.94 + 0.12 * hash(salt + 5.0));
        col = mix(col, ink, in1); ridge = mix(ridge, bristle - 0.5 + d.y * -0.5, in1); laid = max(laid, in1); top = over;
      }
    }
  }
  return col;
}
void main() {
  vec4 c = vec4(0.0);
  if (uMode < 1.5) {                                   // 0: walls, ceiling and what the floor reflects. 1: the floor itself.
    vec2 s = (vUv * uCanvas - vec2(uCanvas.x * 0.5, uSize.y)) / uLens; float cy = cos(uEye.w), sy = sin(uEye.w);
    vec3 o = uEye.xyz, d = vec3(cy, 0.0, sy) * s.x + vec3(0.0, s.y, 0.0) + vec3(sy, 0.0, -cy); float t; vec3 col = inside(o, d, t);
    bool ground = col.x < 0.0; vec3 p = o + d * t;
    if (uMode < 0.5) { if (ground) { float t2; col = inside(p, d * vec3(1, -1, 1), t2); } c = vec4(col, 1.0); }
    else if (ground) {
      float graze = pow(1.0 - clamp(d.y / length(d), 0.0, 1.0), 3.0), along = mod(-p.z - FIRST + GAP * 0.5, GAP) - GAP * 0.5;
      float lit = 0.55 + 0.5 * exp(-pow(p.x / 300.0, 2.0)) + 0.35 * exp(-pow(along / 200.0, 2.0)) * smoothstep(150.0, 500.0, abs(p.x));
      float a = mix(0.92, 0.55, graze); c = vec4(parquet(p.xz, t / uLens / max(0.1, d.y / length(d))) * lit * a, a);
    }
  } else if (uMode < 2.5) {                            // a picture and its frame
    vec2 full = uSize + 2.0 * EDGE, q = vUv * full, in2 = (q - EDGE) / uSize; vec2 e2 = min(q, full - q); float e = min(e2.x, e2.y);
    if (e < EDGE) {                                    // gilt moulding: the slope across it says how it catches the lamp
      float n = e / EDGE, slope = cos(n * 9.0) * 0.8 + 0.5 * cos(n * 23.0), run = e2.x < e2.y ? q.y : q.x;
      if (n > 0.42 && n < 0.66) slope += 0.9 * sin(run * 0.55) * sin((n - 0.42) * 13.0);
      float face = e2.y < e2.x ? (q.y < full.y * 0.5 ? -slope : slope) : slope * (q.x < full.x * 0.5 ? 0.5 : -0.5);
      float shine = 0.62 - 0.42 * face; vec3 gold = mix(vec3(0.24, 0.13, 0.03), vec3(0.98, 0.79, 0.40), clamp(shine, 0.0, 1.0)) + 0.35 * pow(clamp(shine, 0.0, 1.0), 6.0);
      c = vec4(gold * (0.9 + 0.12 * noise(q * 0.3)) * (n > 0.93 ? 0.35 : 1.0), 1.0);
    } else {
      vec3 bare = vec3(0.86, 0.82, 0.73) * (0.94 + 0.03 * sin(q.x * 2.2) + 0.03 * sin(q.y * 2.2)); vec3 col = bare; float amount = uPaint;
      if (uHas > 0.0 && amount > 0.001) {
        float laid; vec3 oil = strokes(in2, uSize, uHas, laid); oil *= 0.98 + 0.24 * ridge; oil += 0.06 * pow(max(0.0, ridge + 0.3), 4.0);
        col = mix(bare, oil, uHas >= 1.0 ? 1.0 : laid);
      }
      if (uLive > 0.5 && amount < 0.999) {             // come close and the paint clears off the running page, stroke by stroke
        vec4 t = texture(uTex, in2); vec3 page = t.rgb + vec3(1.0 - t.a);
        float n = noise(in2 * uSize / 16.0); col = mix(col, page, 1.0 - smoothstep(n - 0.12, n + 0.12, amount * 1.24 - 0.12));
      }
      float inner = min(min(q.x, full.x - q.x), min(q.y * 0.6, full.y - q.y)) - EDGE * 0.6;
      col *= 1.0 - 0.45 * uPaint * exp(-max(inner, 0.0) / 9.0); c = vec4(col * mix(1.0, 1.08 - 0.22 * in2.y, uPaint), 1.0);
    }
  } else if (uMode < 3.5) {                            // the sides of the frame
    c = vec4(mix(vec3(0.30, 0.18, 0.05), vec3(0.72, 0.52, 0.22), 0.5 + 0.5 * sin(vUv.x * 9.0 + vUv.y * 0.01)) * uShade, 1.0);
  } else if (uMode < 4.5) {                            // its shadow on the wall
    vec2 q = abs(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.72, q.x) * smoothstep(1.0, 0.72, q.y); c = vec4(0.0, 0.0, 0.0, 0.62 * a);
  } else c = texture(uTex, vUv);                       // a label, as it is
  outColor = c * (uMode > 1.5 ? uShade > 1.5 ? 1.0 : (uMode > 2.5 && uMode < 3.5 ? 1.0 : uShade) : 1.0);
}`;
// #endregion shader

// #region draw
let stage = null, queued = 0, last = 0, regions = '', spent = 0, paints = 0, uploads = 0;
const uploaded = new Set();
const wake = () => { if (visible && !queued) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); }); };
function step(dt) {
  if (walk) {
    walk.t = walk.time ? Math.min(1, walk.t + dt / walk.time) : 1; const k = ease(walk.t), was = { x: eye.x, z: eye.z };
    for (const key of ['x', 'z', 'yaw', 'd']) eye[key] = lerp(walk.from[key], walk.to[key], k);
    strides += Math.hypot(eye.x - was.x, eye.z - was.z);
    if (walk.t === 1) { const w = walk; walk = null; w.then?.(); setTimeout(share); }
  }
  let busy = Boolean(walk);
  for (const p of pictures) if (p.still && p.has < 1) { p.has = Math.min(1, p.has + (reduced.matches ? 1 : dt / 1.6)); busy = true; }
  return busy;
}
function frame(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  layout();
  const changed = e.changedElements ? [...e.changedElements] : null, is = (el) => !uploaded.has(el) || !changed || changed.includes(el);
  for (const el of [room, ...pictures.map((p) => p.label)]) if (is(el)) { stage.upload(el); uploaded.add(el); }
  let hung = false;
  for (const f of frames) if (f.ready && (f.fresh || is(f.el))) {
    f.tex = stage.upload(f.el); uploaded.add(f.el); uploads++;
    if (!f.p.still) hung = true;
    if (f.p !== near || f.fresh) keepStill(f.p, f.tex);
    f.fresh = false;
  }
  if (hung) setTimeout(share);                         // this page has its still, so the iframe can go to the next one
  const busy = step(dt), v = view();

  stage.begin([0.05, 0.05, 0.05, 1]);
  const gl = stage.gl, clip = new DOMMatrix([2 / W, 0, 0, -2 / H, -1, 1]); clip.m33 = 0;
  const quad = (el, m, w, h, mode, o = {}) => stage.quad(el, clip.multiply(m).scale(w, h).toFloat32Array(), (g, u) => {
    g.uniform1f(u('uMode'), mode); g.uniform1f(u('uLens'), eye.d); g.uniform1f(u('uShade'), o.shade ?? 1); g.uniform3f(u('uTone'), 0.10, 0.27, 0.23);
    g.uniform4f(u('uEye'), eye.x, 0, eye.z, eye.yaw * Math.PI / 180); g.uniform2f(u('uCanvas'), W, H); g.uniform2f(u('uSize'), o.w ?? w, o.h ?? h);
    g.uniform1f(u('uPaint'), o.paint ?? 0); g.uniform1f(u('uHas'), o.has ?? 0); g.uniform1f(u('uLive'), o.live ?? 0);
    g.uniform1i(u('uStill'), 1); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, o.still ?? null); g.activeTexture(g.TEXTURE0);
  });
  const eyeline = walk && walk.far > 60 ? EYE + Math.sin(strides / 42) * 5 : EYE;
  const seen = pictures.filter((p) => inFront(p)).sort((a, b) => away(b) - away(a));
  const paintAt = (p) => { const k = eye.d / Math.max(1, away(p)) * p.s, t = Math.min(1, Math.max(0, (k - 0.55) / 0.40)); return 1 - ease(t); };
  const hangOne = (m, p, shade, full) => {
    const f = p.frame, live = full && f?.ready && f.tex, w = PW + 2 * EDGE, h = PH + 2 * EDGE;
    if (full) {
      p.live = live ? Math.min(1, p.live + dt * 3) : 0;
      quad(room, m.translate(-EDGE - 40, -EDGE - 14), w + 80, h + 90, 4);
      const deep = 16, sides = [[[-EDGE, -EDGE], 90, h, 0.8], [[PW + EDGE, -EDGE], 90, h, 0.6]];
      for (const [[x, y], , tall, lit] of sides) quad(room, m.translate(x, y).rotate(0, -90, 0), deep, tall, 3, { shade: lit });
      quad(room, m.translate(-EDGE, PH + EDGE).rotate(90, 0, 0), w, deep, 3, { shade: 0.35 });
    }
    quad(live ? f.el : room, m.translate(-EDGE, -EDGE, full ? 16 : 0), w, h, 2, { w: PW, h: PH, shade, live: live ? 1 : 0, has: p.has, still: p.still, paint: live ? Math.max(paintAt(p), 1 - p.live) : 1 });
    if (full) quad(p.label, m.translate((PW - p.label.offsetWidth) / 2, PH + EDGE + 12, 2), p.label.offsetWidth, p.label.offsetHeight, 5);
  };
  quad(room, new DOMMatrix(), W, H, 0, { h: eyeline });
  const mirror = v.translate(0, 2 * FLOOR, 0).scale(1, -1, 1);
  for (const p of seen) hangOne(onWall(mirror, p), p, 0.8, false);
  quad(room, new DOMMatrix(), W, H, 1, { h: eyeline });
  for (const p of seen) hangOne(onWall(v, p), p, 1, true);
  settle(v);
  if (seen.some((p) => p.frame?.tex && p.live < 1) || busy) { if (dt) { spent += dt; paints++; } wake(); } else last = 0;
  if (spent > 4 && !frame.told) { frame.told = true; window.__gfx?.report?.('museum-perf', `${(paints / spent).toFixed(0)} paints a second while walking, ${allowed} live`, { fps: paints / spent, live: allowed, w: canvas.width, h: canvas.height }); }
}
/** Is any of it ahead of the eye? The GPU cuts off what's behind. */
function inFront(p) { const a = eye.yaw * Math.PI / 180, fx = Math.sin(a), fz = -Math.cos(a), dx = p.x - eye.x, dz = p.z - eye.z, half = p.side ? PW / 2 + EDGE : 0; return dx * fx + dz * fz + Math.abs(fz) * half > 20; }
// #endregion draw

// #region hits
// Hit regions are set once you've stopped walking. Up close, the page takes presses. From further off, the labels do,
// and anything else you tap is worked out from the ray under your finger.
const region = (el, m) => { const u = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: m ? new DOMMatrix().scale(u, u).multiply(m) : new DOMMatrix().translate(4, 4).scale(0.001) }); el.toggleAttribute('data-moved'); };
function settle(v) {
  const key = walk ? 'walking' : `${laidOut} ${eye.x} ${eye.z} ${eye.yaw} ${near?.i} ${frames.map((f) => `${f.p?.i}${f.ready}`)}`;
  if (key === regions) return;
  const same = regions === 'walking' && key === 'walking'; regions = key; if (same) return;
  for (const p of pictures) {
    const m = onWall(v, p).translate((PW - p.label.offsetWidth) / 2, PH + EDGE + 12, 2), a = m.transformPoint(new DOMPoint(0, 0)), b = m.transformPoint(new DOMPoint(p.label.offsetWidth, 0));
    region(p.label, !walk && a.w > 0.05 && b.w > 0.05 ? m : null);
  }
  for (const f of frames) region(f.el, !walk && f.ready && f.p === near ? onWall(v, near, 16) : null);
  region(room, null);
}
/** What's under a point of the canvas: a picture, or a spot on the floor. */
function under(x, y) {
  const sx = (x - W / 2) / eye.d, sy = (y - EYE) / eye.d, a = eye.yaw * Math.PI / 180, cy = Math.cos(a), s = Math.sin(a), d = { x: cy * sx + s, y: sy, z: s * sx - cy };
  const tx = ((d.x > 0 ? HALF : -HALF) - eye.x) / d.x, ty = ((d.y > 0 ? FLOOR : -CEIL)) / d.y, tz = ((d.z > 0 ? 200 : -END) - eye.z) / d.z, t = Math.min(tx, ty, tz);
  const q = { x: eye.x + d.x * t, y: d.y * t, z: eye.z + d.z * t };
  if (t === ty) return { floor: d.y > 0 ? q : null };
  const p = pictures.find((o) => Math.abs((o.side ? q.z - o.z : q.x)) < (PW / 2 + EDGE) * o.s && q.y > HANG - (PH / 2 + EDGE) * o.s && q.y < HANG + (PH / 2 + EDGE + 60) * o.s && (o.side ? t === tx && Math.sign(q.x) === o.side : t === tz && d.z < 0));
  return { p };
}
// #endregion hits

// #region visitor
const inset = (v, lim) => Math.min(lim, Math.max(-lim, v));
function visit(p) {
  if (near === p) return;
  const typed = p.label.matches(':focus-visible');
  leave(); near = p;
  for (const o of pictures) o.label.inert = true;
  say(`Walking up to "${p.title}".`);
  go(upTo(p), () => { if (near !== p) return; const f = p.frame; if (f) f.el.inert = false; say(f?.ready ? `"${p.title}" is running. Use it, or step back.` : `"${p.title}" is loading.`); });
  setTimeout(share); buttons();
  if (typed) $('back').focus({ preventScroll: true }); // the labels have just gone inert, so focus needs somewhere to be
}
function leave() {
  if (!near) return;
  const f = near.frame;
  if (f) { try { near.scroll = f.el.contentWindow.scrollY; } catch {} f.el.inert = true; f.fresh = f.ready; }
  for (const o of pictures) o.label.inert = false;
  near = null; buttons();
}
function stepBack() {
  const p = near; if (!p) return;
  const inside = document.activeElement?.closest?.('#gallery') || $('back').matches(':focus-visible'); leave();
  if (inside) p.label.focus({ preventScroll: true });
  say(`"${p.title}" is a painting again.`); go(across(p));
}
function onward(way) {                                 // up close this goes to the next picture, and in the room it walks
  if (near) return visit(pictures[(near.i + way + pictures.length) % pictures.length]);
  const a = eye.yaw * Math.PI / 180;
  go({ x: inset(eye.x + Math.sin(a) * 420 * way, HALF - 110), z: Math.min(-40, Math.max(-END + 420, eye.z - Math.cos(a) * 420 * way)), yaw: eye.yaw, d: wide() }); say(' ');
}
const turn = (by) => { if (!near) go({ ...eye, d: wide(), yaw: eye.yaw + by }); };
function buttons() { $('back').disabled = !near; $('fore').textContent = near ? 'Next picture' : 'Walk on'; $('aft').textContent = near ? 'Previous' : 'Walk back'; $('page').hidden = !near; if (near) $('page').href = near.href; $('left').disabled = $('right').disabled = Boolean(near); }
$('back').addEventListener('click', stepBack); $('fore').addEventListener('click', () => onward(1)); $('aft').addEventListener('click', () => onward(-1));
$('left').addEventListener('click', () => turn(-45)); $('right').addEventListener('click', () => turn(45));
liveSelect.addEventListener('change', () => { setLive(+liveSelect.value); say(`${liveSelect.value} running at once.`); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return stepBack();
  if (!e.target.closest?.('#gallery, #walk') || e.altKey || e.ctrlKey || e.metaKey) return;
  const act = { ArrowUp: () => onward(1), ArrowDown: () => onward(-1), ArrowLeft: () => (near ? onward(-1) : turn(-45)), ArrowRight: () => (near ? onward(1) : turn(45)) }[e.key];
  if (act) { e.preventDefault(); act(); }
});
for (const p of pictures) {
  p.label.addEventListener('click', () => visit(p));
  p.label.addEventListener('focus', () => { if (p.label.matches(':focus-visible') && !near && !held) go(across(p)); });
}
// A sideways drag turns your head. A tap goes to what's under it.
let held = null;
canvas.addEventListener('pointerdown', (e) => { if (e.isPrimary) held = { x: e.clientX, y: e.clientY, yaw: eye.yaw, id: e.pointerId, far: 0 }; });
canvas.addEventListener('pointermove', (e) => {
  if (!held || e.pointerId !== held.id) return;
  held.far = Math.max(held.far, Math.hypot(e.clientX - held.x, e.clientY - held.y));
  if (near || walk || held.far < 8) return;
  if (!canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
  eye.yaw = held.yaw - (e.clientX - held.x) * 0.22; wake();
});
canvas.addEventListener('pointercancel', () => { held = null; });
canvas.addEventListener('pointerup', (e) => {
  const h = held; held = null; if (!h || h.far > 8 || e.target !== canvas) return;
  const b = canvas.getBoundingClientRect(), hit = under(e.clientX - b.left, e.clientY - b.top);
  if (hit.p) { if (hit.p !== near) visit(hit.p); } else if (near) stepBack();
  else if (hit.floor) go({ x: inset(hit.floor.x, HALF - 110), z: Math.min(-40, Math.max(-END + 420, hit.floor.z)), yaw: eye.yaw, d: wide() });
});
// #endregion visitor

// #region measure
// How many running pages can this device hold? Try 1, 2, 4 and so on, turning on the spot for two seconds each time.
// The number is written down first, so if the tab dies you still find out where.
const mb = (n) => (n / 1048576).toFixed(0);
function memory() {
  let pages = 0, live = 0;
  for (const f of frames) { try { pages += f.el.contentWindow.__gfx?.memory?.().bytes ?? 0; } catch {} if (f.tex) live += f.tex.w * f.tex.h * 4; }
  return { pages, live, stills: pictures.filter((p) => p.still).length * SW * SH * 4 * 4 / 3, own: canvas.width * canvas.height * 8 };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function measure() {
  const before = allowed, rows = $('counts'); rows.replaceChildren(); $('measure').disabled = true; near && stepBack(); let best = 0, why = 'It never gave up, up to all eleven.';
  for (const n of [1, 2, 4, 6, 8, 11]) {
    try { localStorage.setItem('museum-step', n); } catch {}
    setLive(n); say(`Loading ${n} at once.`);
    for (let i = 0; i < 80 && !(frames.every((f) => f.ready) && pictures.filter((p) => p.still).length >= Math.min(11, n)); i++) await wait(150);
    const got = frames.filter((f) => f.ready).length, p0 = performance.now(), u0 = uploads; let n0 = 0;
    const count = () => n0++; canvas.addEventListener('paint', count); const yaw = eye.yaw; walk = null;
    while (performance.now() - p0 < 2000) { eye.yaw = yaw + 360 * ease((performance.now() - p0) / 2000); wake(); await tick(); }
    canvas.removeEventListener('paint', count); eye.yaw = yaw; wake();
    const t = (performance.now() - p0) / 1000, fps = n0 / t, m = memory(), all = m.pages + m.live + m.stills + m.own;
    const tr = rows.insertRow(); for (const x of [`${got}${got < n ? ` of ${n}` : ''}`, fps.toFixed(0), ((uploads - u0) / t).toFixed(0), `${mb(all)} MB`, `${mb(m.pages)} MB`]) tr.insertCell().textContent = x;
    window.__gfx?.report?.('museum-live', `${got} live: ${fps.toFixed(0)} paints/s, about ${mb(all)} MB`, { live: got, fps, mb: +mb(all) });
    if (stage.lost) { why = `The WebGL context went at ${n}.`; break; }
    if (fps < 15) { why = `It dropped under 15 paints a second at ${n}.`; break; }
    best = n;
  }
  try { localStorage.removeItem('museum-step'); } catch {}
  say(`${best ? `${best} running at once was fine here. ` : ''}${why}`);
  liveSelect.value = before; setLive(before); $('measure').disabled = false;
}
$('measure').addEventListener('click', measure);
try { const n = localStorage.getItem('museum-step'); if (n) { localStorage.removeItem('museum-step'); say(`Last time, this page went away while it had ${n} pages running.`); window.__gfx?.report?.('museum-live', `The page went away with ${n} live`, { died: +n }); } } catch {}
// #endregion measure

function plain(note) {
  const div = Object.assign(document.createElement('div'), { className: 'plain-fallback' });
  canvas.replaceWith(div); $('walk').hidden = true; $('device').hidden = true;
  for (const p of pictures) div.append(Object.assign(document.createElement('a'), { href: p.href, textContent: p.title }));
  say(note);
}
function start() {
  if (!supported) return plain('This browser has no HTML-in-canvas API for WebGL, so here are the pages as links.');
  try {
    stage = new ElementGL(canvas, { fragment: FRAGMENT, onLost: () => { uploaded.clear(); fbs = null; for (const p of pictures) { p.still = null; p.has = 0; p.tries = 0; } for (const f of frames) f.tex = null; regions = ''; say('The WebGL context was lost. Waiting for it to come back.'); }, onRestored: () => { for (const f of frames) f.fresh = f.ready; say('The WebGL context came back.'); setTimeout(share); } });
  } catch (err) { return plain(`WebGL 2 didn't start (${err.message}). Here are the pages as links.`); }
  canvas.addEventListener('paint', frame);
  setLive(+liveSelect.value); buttons();
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) { canvas.requestPaint(); setTimeout(share); } }, { rootMargin: '80px' }).observe(canvas);
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
}
start();

// #region checks
// Each fixture goes on in a new task. Going on inside the paint event lets an iframe be removed there, which crashes the tab.
const DOC = (c) => `<body style="margin:0;background:${c}"><button style="width:80px;height:40px">Press</button></body>`;
function bed(n) {
  const f = fixtureCanvas(testStage(), Array.from({ length: n }, () => '<iframe drawable title="fixture" style="width:120px;height:80px;border:0"></iframe>').join(''), 260, 180);
  f.els = [...f.cv.children];
  f.fill = (el, html) => new Promise((r) => { el.addEventListener('load', r, { once: true }); el.srcdoc = html; });
  f.draw = (fn) => new Promise((r, no) => { f.cv.addEventListener('paint', (e) => { f.ctx.reset(); try { fn(e); setTimeout(r); } catch (err) { setTimeout(() => no(err)); } }, { once: true }); f.cv.requestPaint(); });
  return f;
}
const at = (f, x, y) => { const c = document.createElement('canvas'); c.width = 260; c.height = 180; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); return [...g.getImageData(x, y, 1, 1).data].slice(0, 3); };
const tests = [
  { name: 'Four iframes in one canvas each keep their own picture', expect: 'pass', why: 'The gallery has several running at once.',
    run: async () => { const f = bed(4), C = ['rgb(200,40,40)', 'rgb(40,160,40)', 'rgb(40,40,200)', 'rgb(200,160,40)']; await Promise.all(f.els.map((el, i) => f.fill(el, DOC(C[i])))); await tick(); await tick(); await f.draw(() => f.els.forEach((el, i) => f.ctx.drawElementImage(el, (i % 2) * 130, (i >> 1) * 90, 120, 80))); const got = [0, 1, 2, 3].map((i) => `rgb(${at(f, (i % 2) * 130 + 110, (i >> 1) * 90 + 70)})`); return need(got.every((g, i) => g === C[i]), `Read back ${got.join(', ')}.`); } },
  { name: 'A paint event names the one iframe whose page changed', expect: 'pass', why: 'Only the pages that change get copied to the GPU again.',
    run: async () => { const f = bed(3); await Promise.all(f.els.map((el) => f.fill(el, DOC('#fff')))); const all = () => f.els.forEach((el, i) => f.ctx.drawElementImage(el, i * 20, 0, 120, 80)); await tick(); await tick(); await f.draw(all); await tick(); await tick(); const names = new Promise((r) => { const on = (e) => { all(); if (e.changedElements?.length) { f.cv.removeEventListener('paint', on); setTimeout(() => r([...e.changedElements].map((x) => f.els.indexOf(x)))); } }; f.cv.addEventListener('paint', on); setTimeout(() => r([]), 1200); }); f.els[1].contentDocument.body.style.background = 'rgb(9,9,200)'; const n = await names; return need(n.length === 1 && n[0] === 1, `Changed the second of three. The event named: ${n.map((i) => i + 1).join(', ') || 'none'}.`); } },
  { name: 'A picture taken before a page is unloaded is still there afterwards', expect: 'pass', why: 'A page that loses its iframe leaves its picture on the wall.',
    run: async () => { const f = bed(1), el = f.els[0]; await f.fill(el, DOC('rgb(200,40,40)')); await tick(); await tick(); await f.draw(() => f.ctx.drawElementImage(el, 0, 0, 120, 80)); const keep = document.createElement('canvas'); keep.width = 120; keep.height = 80; const g = keep.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); await f.fill(el, DOC('rgb(40,40,200)')); await tick(); await tick(); await f.draw(() => f.ctx.drawElementImage(el, 0, 0, 120, 80)); const a = [...g.getImageData(110, 70, 1, 1).data].slice(0, 3), b = at(f, 110, 70); return need(a[0] === 200 && b[2] === 200, `The kept picture is rgb(${a}). The iframe now shows rgb(${b}).`); } },
  { name: 'A page that is running but inert takes no press', expect: 'pass', why: 'From across the room a page is only a picture.',
    run: async () => { const f = bed(1), el = f.els[0]; await f.fill(el, DOC('#fff')); await tick(); await tick(); await f.draw(() => f.ctx.drawElementImage(el, 0, 0, 120, 80)); await tick(); const b = f.cv.getBoundingClientRect(), look = () => document.elementFromPoint(b.left + 30, b.top + 20)?.localName ?? 'nothing', a = look(); el.inert = true; await tick(); const c = look(); return need(a === 'iframe' && c !== 'iframe', `Before: ${a}. Inert: ${c}.`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
