// paper-stage.js: flat sheets of paper in 3D, each one a live element, drawn by one WebGL canvas.
// Made for the paper engineering pages (/paper-book/, /shadow-box/, /tunnel-book/, /toy-theatre/,
// /star-book/, /zoetrope/). A sheet is a rectangle in the world with an element's picture on it.
// The page script decides where every sheet is and in what order they're drawn, each frame. The stage
// draws them back to front, with paper grain, light and soft shadows on the table, and puts each
// element's hit box where it's drawn, in the same order.
//
//   const stage = paperStage(canvas, {
//     camera: { eye: [0, 560, 520], at: [0, 0, 20], fov: 38 },        // world units are CSS pixels, y is up
//     light: [-0.4, 1, 0.5],
//     frame({ dt, now, W, H, changed }) { return { items, shadows, more }; },
//     status, name: 'paper-book', onPlain(note) {},
//   });
//
// `items` is the drawing order. The string 'shadows' in it marks where the shadows go (first if it's missing).
// An item is { el, o, u, v, hit, side, shade, ao, alpha, paper }. o is the world position of the element's
// top left corner, u runs along its top edge and v down its left edge (full length, so |u| is the drawn
// width). rect: [u0, v0, u1, v1] draws only that part of the picture (no hit box then). side 'front' draws the picture, 'paper' draws plain paper in the element's outline, mirrored,
// for the back of a sheet that has no picture on its back. hit: true puts the element's hit box there.
// Items are drawn in the order given, and the hit boxes are stacked in the same order: in Chromium 157
// the element whose updateElementGeometry() call came last is the one a press finds.
// A shadow is { el, o, u, v, alpha, soft, clip, y, plane, onto }: the sheet's outline thrown along the
// light onto the plane at height y (0 by default), or onto plane { o, n }, cut to clip ([xmin, xmax,
// zmin, zmax], or [xmin, xmax, ymin, ymax, zmin, zmax]). An item with `stencil: n` marks where it's solid,
// and a shadow with `onto: n` lands only there. A shadow can also go in `items` with `shadow: true`.
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
export { supported };

// ---------------------------------------------------------------- small vector and matrix helpers
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => mul(a, 1 / (len(a) || 1));
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A point on a sheet: (s, t) are fractions of its width and height. */
export const at = (item, s, t) => add(item.o, add(mul(item.u, s), mul(item.v, t)));

/** Column-major 4 by 4 product a × b. */
export function m4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov * Math.PI / 360), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(eye, target, up = [0, 1, 0]) {
  const z = unit(sub(eye, target)), x = unit(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
/** The matrix that takes the unit square (y down) to the sheet. The third column is the unit normal, so it can be inverted. */
function model(o, u, v) {
  const n = unit(cross(u, v));
  return new Float32Array([u[0], u[1], u[2], 0, v[0], v[1], v[2], 0, n[0], n[1], n[2], 0, o[0], o[1], o[2], 1]);
}
/** Projection of the world onto a plane (a point o on it and its normal n) along the direction l, towards the light. */
function flatten(l, o = [0, 0, 0], n = [0, 1, 0]) {
  // p' = p - l (n·(p - o)) / (n·l)
  const k = 1 / dot(n, l), d = dot(n, o) * k, m = new Float32Array(16);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = (r === c ? 1 : 0) - l[r] * n[c] * k;
  m[12] = l[0] * d; m[13] = l[1] * d; m[14] = l[2] * d; m[15] = 1;
  return m;
}

/** The camera's view and projection for a canvas W by H CSS pixels. */
export function viewProjection(camera, W, H) {
  return m4(perspective(camera.fov ?? 38, W / H, camera.near ?? 40, camera.far ?? 4000), lookAt(camera.eye, camera.at, camera.up));
}
/** The matrix for updateElementGeometry() that puts an element of w by h CSS pixels where the item is drawn. */
export function hitMatrix(vp, item, W, H, w, h) {
  const toPx = new Float32Array([W / 2, 0, 0, 0, 0, -H / 2, 0, 0, 0, 0, 1, 0, W / 2, H / 2, 0, 1]);
  return m4(m4(toPx, m4(vp, model(item.o, item.u, item.v))), new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
}

// ---------------------------------------------------------------- the shader
// #region paper-shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex; in vec2 vUv; out vec4 outColor;
uniform vec2 uSize; uniform vec4 uRect; uniform float uMode, uShade, uAlpha, uSoft, uFlipU; uniform vec3 uPaper; uniform vec4 uAO; uniform vec3 uClipLo, uClipHi; uniform float uCut, uLit, uTaps; uniform mat4 uWorld;
// A random number for a place, in whole numbers. The fract(sin()) kind rounds differently on phone GPUs and leaves seams.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 uv = uRect.xy + vec2(mix(vUv.x, 1.0 - vUv.x, uFlipU), vUv.y) * (uRect.zw - uRect.xy);
  if (uMode > 1.5) {
    // A shadow: the sheet's outline, blurred by reading a smaller copy, on the table.
    vec3 w = (uWorld * vec4(vUv, 0, 1)).xyz;
    if (any(lessThan(w, uClipLo)) || any(greaterThan(w, uClipHi))) discard;
    // Four taps of a smaller copy, set diagonally half a texel of that copy apart, smooth the mip blocks.
    // A page with many shadows (the shadow box) asks for one tap: it costs a quarter as much.
    vec2 px = exp2(uSoft) / vec2(textureSize(uTex, 0)) * 0.6;
    float a = uTaps < 2.0 ? textureLod(uTex, uv, uSoft).a * uAlpha : (textureLod(uTex, uv + vec2(-px.x, -px.y), uSoft).a + textureLod(uTex, uv + vec2(px.x, -px.y), uSoft).a
             + textureLod(uTex, uv + vec2(-px.x, px.y), uSoft).a + textureLod(uTex, uv + vec2(px.x, px.y), uSoft).a) * 0.25 * uAlpha;
    outColor = vec4(0, 0, 0, a);
    return;
  }
  vec4 t = texture(uTex, uv);
  if (t.a < uCut) discard;
  if (uMode > 0.5) t = vec4(uPaper * t.a, t.a);
  vec2 px = vUv * uSize;
  float grain = 0.955 + 0.05 * noise(px * 0.8) + 0.025 * (noise(px * vec2(2.6, 0.22)) - 0.5) + 0.02 * (hash(floor(px * 1.5)) - 0.5);
  vec2 e = vec2(vUv.y * uSize.y, (1.0 - vUv.x) * uSize.x);
  vec2 g = vec2((1.0 - vUv.y) * uSize.y, vUv.x * uSize.x);
  float ao = 1.0 - uAO.x * exp(-e.x / 22.0) - uAO.y * exp(-e.y / 22.0) - uAO.z * exp(-g.x / 22.0) - uAO.w * exp(-g.y / 22.0);
  outColor = vec4(t.rgb * uShade * uLit * grain * ao, t.a) * uAlpha;
}`;
// #endregion paper-shader

// #region paper-stage
export function paperStage(canvas, { camera, light = [-0.4, 1, 0.5], frame, status, name, onPlain = () => {}, clear = [0, 0, 0, 0], lambert = 0.3, shadowTaps = 4 }) {
  let gl = null, stage = null, failed = false, visible = false, queued = 0, last = 0, aniso = null;
  let frames = 0, steps = 0, active = 0, script = 0, slowest = 0, reported = false, hitKey = '', geomUnit = 1, unitKey = '';
  let vp = null, inv = null, size = { W: 0, H: 0 };
  const sheets = new Set(), placed = new Map(), fresh = new Set();
  const say = (text) => { if (status) status.textContent = text; };
  const api = {
    camera, light,
    get frames() { return frames; }, get failed() { return failed; }, get gl() { return gl; },
    /** Register the elements the stage draws. Each must be a drawable child of the canvas. */
    sheet(...els) { for (const el of els) { sheets.add(el); fresh.add(el); } if (stage) canvas.requestPaint(); },
    wake() {
      if (!visible || queued || failed || !stage) return;
      queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); });
    },
    /** Where a world point lands on the canvas, in CSS pixels, or null behind the camera. */
    toScreen(p) {
      if (!vp) return null;
      const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12], y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13], w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
      if (w <= 0) return null;
      return [(x / w + 1) / 2 * size.W, (1 - y / w) / 2 * size.H];
    },
    /** The world point under a canvas position (CSS pixels) on the plane through `o` with normal `n`. */
    toWorld(x, y, o, n) {
      if (!inv) return null;
      const nx = x / size.W * 2 - 1, ny = 1 - y / size.H * 2;
      const un = (z) => { const v = [0, 1, 2, 3].map((r) => inv[r] * nx + inv[4 + r] * ny + inv[8 + r] * z + inv[12 + r]); return [v[0] / v[3], v[1] / v[3], v[2] / v[3]]; };
      const a = un(-1), b = un(1), d = sub(b, a), den = dot(d, n);
      if (Math.abs(den) < 1e-9) return null;
      return add(a, mul(d, dot(sub(o, a), n) / den));
    },
    /** True when the front of a sheet faces the camera. */
    facing(item) {
      const a = api.toScreen(item.o), b = api.toScreen(add(item.o, item.u)), c = api.toScreen(add(item.o, item.v));
      if (!a || !b || !c) return false;
      return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    },
  };

  const plain = (note) => {
    failed = true;
    const div = Object.assign(document.createElement('div'), { className: canvas.className + ' plain-fallback' });
    canvas.replaceWith(div);
    div.append(...canvas.children);
    say(note); onPlain(note, div);
  };
  if (!supported) { plain("This browser has no HTML-in-canvas API for WebGL, so here's the plain HTML."); return api; }
  try {
    stage = new ElementGL(canvas, {
      fragment: FRAGMENT, attributes: { antialias: true, stencil: true },
      onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); for (const el of sheets) fresh.add(el); },
      onRestored: () => { say(''); setup(); },
    });
  } catch (e) { plain(`WebGL 2 didn't start (${e.message}), so here's the plain HTML.`); return api; }
  const setup = () => {
    gl = stage.gl;
    aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  };
  setup();

  // #region upload
  // A sheet is seen at a slant, so its picture gets mipmaps (and anisotropic filtering where there is
  // some) or text on a page that leans away shimmers. The upload happens only when a paint event names
  // the element.
  const upload = (el) => {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const t = stage.upload(el);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (!t) return;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  // #endregion upload

  // #region shadows
  // A shadow is the sheet's outline thrown along the light onto a plane. With `onto`, it only lands where
  // the sheet drawn with that stencil number is solid, so a shadow on a cut-out layer falls through its holes.
  let seq = 0;
  const shadow = (s) => {
    const world = m4(flatten(unit(light), s.plane?.o ?? [0, s.y ?? 0, 0], s.plane?.n ?? [0, 1, 0]), model(s.o, s.u, s.v));
    stencil(s.onto, 'test');
    // A shadow lies on a surface: it's depth tested so it's hidden behind things in front, but it
    // writes no depth and is pulled a little towards the camera so it doesn't fight the surface.
    gl.depthMask(false); gl.polygonOffset(-1 - seq * 0.02, -8 - seq * 4);
    draw({ ...s, alpha: s.alpha ?? 0.3, stencil: undefined }, m4(vp, world), { mode: 2, world });
    gl.depthMask(true);
  };
  const stencil = (ref, how) => {
    if (ref == null) { gl.disable(gl.STENCIL_TEST); return; }
    gl.enable(gl.STENCIL_TEST);
    if (how === 'write') { gl.stencilFunc(gl.ALWAYS, ref, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
    else { gl.stencilFunc(gl.EQUAL, ref, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); }
  };
  // #endregion shadows

  const draw = (item, mvp, extra) => {
    stage.quad(item.el, mvp, (g, u) => {
      g.uniform1f(u('uMode'), extra?.mode ?? (item.side === 'paper' ? 1 : 0));
      g.uniform1f(u('uShade'), item.shade ?? 1);
      g.uniform1f(u('uAlpha'), item.alpha ?? 1);
      g.uniform1f(u('uSoft'), item.soft ?? 3.5);
      g.uniform1f(u('uFlipU'), item.side === 'paper' ? 1 : 0);
      g.uniform3fv(u('uPaper'), item.paper ?? [0.93, 0.9, 0.84]);
      g.uniform4fv(u('uAO'), item.ao ?? [0, 0, 0, 0]);
      g.uniform4fv(u('uRect'), item.rect ?? [0, 0, 1, 1]);
      const c = item.clip;
      g.uniform3fv(u('uClipLo'), c ? (c.length === 4 ? [c[0], -1e9, c[2]] : [c[0], c[2], c[4]]) : [-1e9, -1e9, -1e9]);
      g.uniform3fv(u('uClipHi'), c ? (c.length === 4 ? [c[1], 1e9, c[3]] : [c[1], c[3], c[5]]) : [1e9, 1e9, 1e9]);
      // Almost clear pixels are thrown away so holes and cut edges don't write depth.
      g.uniform1f(u('uCut'), item.stencil != null ? 0.4 : 0.06);
      g.uniform1f(u('uLit'), extra?.lit ?? 1);
      g.uniform1f(u('uTaps'), shadowTaps);
      g.uniformMatrix4fv(u('uWorld'), false, extra?.world ?? IDENTITY);
    });
  };

  // #region hit-boxes
  // Each hit box is the matrix that draws the sheet, taken on from clip space to canvas pixels. They're
  // set in drawing order, so the one drawn last is the one a press finds where two overlap.
  const place = (items, W, H) => {
    const unitNow = `${canvas.width}x${canvas.height}/${W}x${H}`;
    const first = items.find((i) => i.hit)?.el;
    if (first && unitKey !== unitNow) { geomUnit = geometryUnit(canvas, first, first.offsetWidth); unitKey = unitNow; }
    const shown = [], keys = [];
    for (const item of items) {
      if (!item.hit || !api.facing(item)) continue;
      const m = hitMatrix(vp, item, W, H, item.el.offsetWidth || 1, item.el.offsetHeight || 1);
      shown.push([item.el, m]);
      keys.push(Array.from(m, (n) => n.toFixed(2)).join(','));
    }
    const key = shown.map(([el], i) => sheetIndex(el) + ':' + keys[i]).join('|');
    if (key === hitKey) return;
    hitKey = key;
    const now = new Set();
    for (const [el, m] of shown) {
      const s = geomUnit;
      canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(s, s).multiply(new DOMMatrix(Array.from(m))) });
      el.toggleAttribute('data-hit');
      now.add(el);
    }
    // A sheet that isn't drawn, or that shows its back, can't be pressed: its box goes to a speck off the canvas.
    for (const el of sheets) if (!now.has(el) && placed.get(el) !== 'off') {
      canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().translate(-9999, -9999).scale(0.001) });
      el.toggleAttribute('data-hit');
    }
    for (const el of sheets) placed.set(el, now.has(el) ? 'on' : 'off');
  };
  const order = new Map();
  const sheetIndex = (el) => { if (!order.has(el)) order.set(el, order.size); return order.get(el); };
  // #endregion hit-boxes

  canvas.addEventListener('paint', (e) => {
    if (failed || stage.lost) return;
    const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    try {
      const changed = new Set(e.changedElements ?? []);
      for (const el of sheets) if (fresh.has(el) || changed.has(el)) { upload(el); fresh.delete(el); }
      const W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !H) return;
      size = { W, H };
      vp = viewProjection(camera, W, H);
      inv = invert(vp);
      const out = frame({ dt, now, W, H, changed }) ?? {};
      stage.begin(clear);
      const items = out.items ?? [];
      if (!items.includes('shadows')) items.unshift('shadows');
      // A depth buffer as well as the page's drawing order: the order keeps soft edges right, and depth
      // sorts out sheets that pass through each other, which no order can.
      gl.clear(gl.STENCIL_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      const L = unit(light);
      // Each sheet is pulled a hair towards the camera from the one before, so sheets lying in the same
      // plane (pages on pages) come out in drawing order instead of fighting over the same depth.
      gl.enable(gl.POLYGON_OFFSET_FILL);
      seq = 0;
      for (const item of items) {
        seq++;
        if (item === 'shadows') for (const s of out.shadows ?? []) shadow(s);
        else if (item.shadow) shadow(item);
        else {
          gl.polygonOffset(-seq * 0.02, -seq * 4);
          stencil(item.stencil, 'write');
          if (item.depth === false) gl.disable(gl.DEPTH_TEST);
          // Light on the side of the sheet the camera sees.
          let n = unit(cross(item.u, item.v));
          if (dot(n, sub(camera.eye, item.o)) < 0) n = mul(n, -1);
          const lit = 1 - lambert + lambert * (0.5 + 0.5 * dot(n, L));
          draw(item, m4(vp, model(item.o, item.u, item.v)), { lit: item.lit ?? lit });
          if (item.depth === false) gl.enable(gl.DEPTH_TEST);
        }
      }
      stencil(null);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.POLYGON_OFFSET_FILL);
      place(items.filter((i) => i !== 'shadows' && !i.shadow), W, H);
      frames++; script += performance.now() - now;
      if (dt) { steps++; active += dt; slowest = Math.max(slowest, dt); }
      if (out.more) api.wake(); else last = 0;
      if (!reported && active > 2.5 && name) {
        reported = true;
        const fps = steps / active;
        window.__gfx?.report?.(`${name}-perf`, `${fps.toFixed(0)} paints a second, ${(script / frames).toFixed(1)} ms of script each`, { w: canvas.width, h: canvas.height, fps, ms: script / frames, slowest: slowest * 1000 });
      }
    } catch (err) {
      plain(`The paper didn't draw (${err.message}), so here's the plain HTML.`);
      window.__gfx?.report?.(`${name}-error`, String(err.message), {});
    }
  });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '80px' }).observe(canvas);
  new ResizeObserver(() => { if (!failed) canvas.requestPaint(); }).observe(canvas);
  return api;
}
// #endregion paper-stage

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function invert(m) {
  const a = m, o = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4];
  const b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12];
  const b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  const d = 1 / det;
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
  o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
  o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
  o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
  o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
