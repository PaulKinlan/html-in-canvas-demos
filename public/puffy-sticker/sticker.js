import {
  banner,
  supported as supported2d,
  runTests,
  testStage,
  nextPaint,
  stillDrawn,
  inkFraction,
} from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';

banner();

const stageWrap = document.getElementById('ps-stage');
const viewportEl = document.getElementById('ps-viewport');
const canvas = document.getElementById('ps-canvas');
const cardEl = document.getElementById('ps-card');
const zoneEl = document.getElementById('ps-zone');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('ps-hud');
const noticeEl = document.getElementById('ps-notice');
const pillEl = document.getElementById('ps-pill');
const reducedChk = document.getElementById('chk-reduced');
const badgeBtn = document.getElementById('ps-badge');
const badgeOut = document.getElementById('ps-count');
const likeChk = document.getElementById('ps-like');
const likeText = document.getElementById('ps-like-text');
const modeInputs = Array.from(cardEl.querySelectorAll('input[name="mode"]'));
const testsBody = document.getElementById('tests');

const MODES = ['puffy', 'outline', 'comic', 'shiny'];
const MODE_LABEL = { puffy: 'Puffy', outline: 'Outline', comic: 'Comic', shiny: 'Shiny' };
const CLEAR = [0.12, 0.1, 0.3, 1];
const NONE = 65535;

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
// Read .matches once, then follow the change event and a slow poll. Reading it
// every frame stopped Blink from sending the change event on /frost-arc/.
let prefersReduced = Boolean(reducedQuery.matches);
if (prefersReduced) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || prefersReduced;

// #region jump-flood
// The distance field. A seed pass marks every grid texel of the card texture
// as sticker (alpha over 0.5 inside the sticker zone) or background, and
// stores its own coordinate in an RGBA16UI texture: .xy for sticker seeds,
// .zw for background seeds. Seven jump passes (32, 16, 8, 4, 2, 1, 1) then
// spread the nearest seed of each kind. 64 px is more reach than the border,
// pillow and shadow need, so the flood starts at 32 instead of half the grid.
// It runs once per upload, not once per frame.
const FIELD_VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

const SEED_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uGs;
uniform vec4 uZone;
out uvec4 outSeed;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 css = (vec2(c) + 0.5) / uGs;
  vec2 k = 1.0 / max(uSize, vec2(1.0));
  vec2 o = vec2(0.3) / uGs;
  float a = texture(uTex, css * k).a;
  a = max(a, texture(uTex, (css + vec2(o.x, o.y)) * k).a);
  a = max(a, texture(uTex, (css + vec2(-o.x, o.y)) * k).a);
  a = max(a, texture(uTex, (css + vec2(o.x, -o.y)) * k).a);
  a = max(a, texture(uTex, (css - o) * k).a);
  bool zone = css.x >= uZone.x && css.y >= uZone.y && css.x <= uZone.x + uZone.z && css.y <= uZone.y + uZone.w;
  uvec2 me = uvec2(c);
  outSeed = (zone && a > 0.5) ? uvec4(me, 65535u, 65535u) : uvec4(65535u, 65535u, me);
}`;

const JUMP_FRAG = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform usampler2D uSrc;
uniform int uStep;
out uvec4 outSeed;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 hi = textureSize(uSrc, 0) - 1;
  vec2 p = vec2(c);
  uvec4 best = uvec4(65535u);
  float dIn = 1.0e12;
  float dOut = 1.0e12;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 q = c + ivec2(i, j) * uStep;
      if (q.x < 0 || q.y < 0 || q.x > hi.x || q.y > hi.y) continue;
      uvec4 s = texelFetch(uSrc, q, 0);
      if (s.x != 65535u) {
        vec2 v = vec2(s.xy) - p;
        float d = dot(v, v);
        if (d < dIn) { dIn = d; best.xy = s.xy; }
      }
      if (s.z != 65535u) {
        vec2 v = vec2(s.zw) - p;
        float d = dot(v, v);
        if (d < dOut) { dOut = d; best.zw = s.zw; }
      }
    }
  }
  outSeed = best;
}`;

const STEPS = [32, 16, 8, 4, 2, 1, 1];

function linkProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(`jump flood shader: ${log}`);
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

// Lives on the ElementGL context (stage.gl): no second context.
class StickerField {
  constructor(gl) {
    this.gl = gl;
    this.build();
  }

  build() {
    const gl = this.gl;
    this.w = 0;
    this.h = 0;
    this.tex = [null, null];
    this.fbo = [null, null];
    this.result = null;
    this.resultIndex = -1;
    this.status = 0;
    this.seedProg = linkProgram(gl, FIELD_VERT, SEED_FRAG);
    this.jumpProg = linkProgram(gl, FIELD_VERT, JUMP_FRAG);
    this.loc = {
      seedTex: gl.getUniformLocation(this.seedProg, 'uTex'),
      seedSize: gl.getUniformLocation(this.seedProg, 'uSize'),
      seedGs: gl.getUniformLocation(this.seedProg, 'uGs'),
      seedZone: gl.getUniformLocation(this.seedProg, 'uZone'),
      jumpSrc: gl.getUniformLocation(this.jumpProg, 'uSrc'),
      jumpStep: gl.getUniformLocation(this.jumpProg, 'uStep'),
    };
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  // After a lost context every handle is dead; forget them without deleting.
  reset() {
    this.tex = [null, null];
    this.fbo = [null, null];
    this.result = null;
    this.w = 0;
    this.h = 0;
  }

  #alloc(w, h) {
    const gl = this.gl;
    for (let i = 0; i < 2; i++) {
      if (this.tex[i]) gl.deleteTexture(this.tex[i]);
      if (this.fbo[i]) gl.deleteFramebuffer(this.fbo[i]);
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, w, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, null);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      this.status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      this.tex[i] = t;
      this.fbo[i] = f;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (this.status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
      throw new Error(`RGBA16UI framebuffer incomplete (0x${this.status.toString(16)})`);
    }
    this.w = w;
    this.h = h;
  }

  /** Seed from the element texture, then jump-flood. Returns the result texture. */
  flood(srcTex, { cardW, cardH, gs, zone }) {
    const gl = this.gl;
    if (gl.isContextLost() || !srcTex) return null;
    const w = Math.max(1, Math.ceil(cardW * gs));
    const h = Math.max(1, Math.ceil(cardH * gs));
    if (w !== this.w || h !== this.h || !this.tex[0]) this.#alloc(w, h);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[0]);
    gl.useProgram(this.seedProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(this.loc.seedTex, 0);
    gl.uniform2f(this.loc.seedSize, cardW, cardH);
    gl.uniform1f(this.loc.seedGs, gs);
    gl.uniform4fv(this.loc.seedZone, zone);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(this.jumpProg);
    gl.activeTexture(gl.TEXTURE1);
    gl.uniform1i(this.loc.jumpSrc, 1);
    let src = 0;
    for (const step of STEPS) {
      const dst = 1 - src;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[dst]);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[src]);
      gl.uniform1i(this.loc.jumpStep, step);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      src = dst;
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    this.resultIndex = src;
    this.result = this.tex[src];
    return this.result;
  }

  /** One read of the seed field, for live checks only (never in a frame). */
  readBack() {
    const gl = this.gl;
    if (this.resultIndex < 0) return null;
    const out = new Uint32Array(this.w * this.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[this.resultIndex]);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { data: out, w: this.w, h: this.h };
  }

  dispose() {
    const gl = this.gl;
    if (!gl.isContextLost()) {
      for (const t of this.tex) if (t) gl.deleteTexture(t);
      for (const f of this.fbo) if (f) gl.deleteFramebuffer(f);
      gl.deleteProgram(this.seedProg);
      gl.deleteProgram(this.jumpProg);
      gl.deleteBuffer(this.vbo);
      gl.deleteVertexArray(this.vao);
    }
    this.reset();
  }
}
// #endregion jump-flood

// #region sticker-shader
// The card texture is straight alpha, so the controls are composited with
// mix(bg, tex.rgb, tex.a). s is the distance inside the sticker's outer edge
// (border radius R plus the distance into the element's own alpha), from the
// nearest seeds of the four grid texels around the pixel. Height is a pillow
// profile of s, and central differences of s give the normal.
const STICKER_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

in vec2 vUv;
uniform sampler2D uTex;
uniform usampler2D uJfa;
uniform vec2 uSize;
uniform vec2 uGrid;
uniform float uGs;
uniform float uPx;
uniform int uMode;
uniform vec2 uLight;
uniform vec2 uTilt;
uniform vec4 uZone;

out vec4 outColor;

const uint NONE = 65535u;
const float FAR = 10000.0;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void nearestSeeds(vec2 css, out vec3 toIn, out vec3 toOut) {
  toIn = vec3(0.0, 0.0, FAR);
  toOut = vec3(0.0, 0.0, FAR);
  ivec2 hi = ivec2(uGrid) - 1;
  ivec2 b = ivec2(floor(css * uGs - 0.5));
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      uvec4 s = texelFetch(uJfa, clamp(b + ivec2(i, j), ivec2(0), hi), 0);
      if (s.x != NONE) {
        vec2 v = (vec2(s.xy) + 0.5) / uGs - css;
        float d = length(v);
        if (d < toIn.z) toIn = vec3(v, d);
      }
      if (s.z != NONE) {
        vec2 v = (vec2(s.zw) + 0.5) / uGs - css;
        float d = length(v);
        if (d < toOut.z) toOut = vec3(v, d);
      }
    }
  }
}

// Signed distance to the element outline (positive inside) at any point.
float signedDist(vec2 css, vec2 sz) {
  float zone = step(uZone.x, css.x) * step(css.x, uZone.x + uZone.z) *
               step(uZone.y, css.y) * step(css.y, uZone.y + uZone.w);
  float a = texture(uTex, css / sz).a * zone;
  vec3 toIn;
  vec3 toOut;
  nearestSeeds(css, toIn, toOut);
  float hw = 0.5 / uGs;
  return a >= 0.5 ? max(toOut.z - hw, 0.0) : -max(toIn.z - hw, 0.0);
}

// Distance to the nearest sticker seed with one fetch (blurred shadows only).
float stickerDist(vec2 css) {
  ivec2 hi = ivec2(uGrid) - 1;
  uvec4 s = texelFetch(uJfa, clamp(ivec2(floor(css * uGs)), ivec2(0), hi), 0);
  if (s.x == NONE) return FAR;
  return length((vec2(s.xy) + 0.5) / uGs - css);
}

// One halftone screen: ink coverage of a dot of area cov in a rotated cell.
float dots(vec2 p, float ang, float cell, float cov) {
  if (cov < 0.03) return 0.0;
  float c = cos(ang);
  float s = sin(ang);
  vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y) / cell;
  float d = length(fract(q) - 0.5);
  float r = sqrt(clamp(cov, 0.0, 1.0)) * 0.64;
  float aa = uPx / cell;
  return 1.0 - smoothstep(r - aa, r + aa, d);
}

void main() {
  vec2 sz = max(uSize, vec2(1.0));
  vec2 css = vUv * sz;
  vec4 tex = texture(uTex, vUv);
  float inZone = step(uZone.x, css.x) * step(css.x, uZone.x + uZone.z) *
                 step(uZone.y, css.y) * step(css.y, uZone.y + uZone.w);
  float m = tex.a * inZone;

  float R = 10.0;
  float H = 22.0;
  float A = 15.0;
  if (uMode == 1) { R = 12.0; A = 0.0; }
  else if (uMode == 2) { R = 9.0; A = 0.0; }
  else if (uMode == 3) { R = 10.0; A = 9.0; }

  vec3 bg;
  if (uMode == 2) {
    bg = mix(vec3(1.0, 0.86, 0.30), vec3(0.95, 0.35, 0.25), dots(css, 0.785, 9.0, 0.2) * 0.8);
  } else {
    bg = mix(vec3(0.17, 0.12, 0.40), vec3(0.04, 0.27, 0.36), clamp(vUv.y * 0.85 + vUv.x * 0.15, 0.0, 1.0));
    float g = length(fract(css / 18.0) - 0.5);
    bg += vec3(0.05, 0.06, 0.10) * (1.0 - smoothstep(0.06, 0.12, g));
  }

  vec3 toIn;
  vec3 toOut;
  nearestSeeds(css, toIn, toOut);
  float hw = 0.5 / uGs;
  bool inside = m >= 0.5;
  float sd = inside ? max(toOut.z - hw, 0.0) : -max(toIn.z - hw, 0.0);
  float s = R + sd;
  float cover = clamp(s / max(uPx, 1.0e-3) + 0.5, 0.0, 1.0);

  // The direction to one nearest seed snaps from grid point to grid point and
  // drew fibrous streaks on curved borders, so the slope comes from central
  // differences of the smooth distance 2.2 px either side instead.
  float t = clamp(s / H, 0.0, 1.0);
  float u = 1.0 - t;
  float hgt = A * (1.0 - u * u * u);
  vec2 grad = vec2(0.0);
  if (A > 0.0 && t < 1.0 && s > -1.0) {
    vec2 e = vec2(2.2, 0.0);
    grad = vec2(signedDist(css + e.xy, sz) - signedDist(css - e.xy, sz),
                signedDist(css + e.yx, sz) - signedDist(css - e.yx, sz)) / (2.0 * e.x);
    grad = clamp(grad, vec2(-1.5), vec2(1.5));
  }
  float slope = A * 3.0 * u * u / H;
  vec3 n = normalize(vec3(-grad * slope, 1.0));

  vec3 paper = vec3(0.985, 0.98, 0.97);
  vec3 base = mix(paper, tex.rgb, m);

  vec3 L = normalize(vec3(uLight - css, max(240.0 - hgt, 1.0)));
  vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));
  float diff = max(dot(n, L), 0.0);
  float spec = pow(max(dot(n, Hv), 0.0), 42.0);

  vec2 away = clamp((sz * 0.5 - uLight) / sz.y, vec2(-1.0), vec2(1.0));
  vec2 shOff = vec2(0.0, 7.0) + away * 12.0;
  float blur = 12.0;
  float shStr = 0.55;
  if (uMode == 1) { shOff = vec2(3.0, 5.0); blur = 3.0; shStr = 0.45; }
  else if (uMode == 2) { shOff = vec2(7.0, 7.0); blur = 0.8; shStr = 0.9; }
  float s2 = R - stickerDist(css - shOff);
  float shadow = smoothstep(-blur, blur * 0.35 + 0.5, s2) * shStr;
  vec3 bgS = uMode == 2 ? mix(bg, vec3(0.08, 0.06, 0.1), shadow) : bg * (1.0 - shadow);

  vec3 col;
  if (uMode == 0) {
    col = base * (0.36 + 0.74 * diff) + vec3(spec * 0.85);
  } else if (uMode == 1) {
    float rim = 1.0 - smoothstep(1.2, 1.2 + uPx, s);
    col = mix(base, vec3(0.6, 0.62, 0.7), rim);
  } else if (uMode == 2) {
    float k = 1.0 - max(max(base.r, base.g), base.b);
    float ik = 1.0 / max(1.0 - k, 1.0e-3);
    float cC = clamp((1.0 - base.r - k) * ik, 0.0, 1.0);
    float cM = clamp((1.0 - base.g - k) * ik, 0.0, 1.0);
    float cY = clamp((1.0 - base.b - k) * ik, 0.0, 1.0);
    float cell = 4.2;
    col = vec3(1.0);
    col *= mix(vec3(1.0), vec3(0.0, 0.68, 0.94), dots(css, 0.2618, cell, cC));
    col *= mix(vec3(1.0), vec3(0.93, 0.0, 0.55), dots(css, 1.309, cell, cM));
    col *= mix(vec3(1.0), vec3(1.0, 0.93, 0.0), dots(css, 0.0, cell, cY));
    col *= 1.0 - k;
    float ink = 1.0 - smoothstep(3.2, 3.2 + uPx, s);
    col = mix(col, vec3(0.06, 0.05, 0.08), ink);
  } else {
    vec3 lit = base * (0.5 + 0.55 * diff);
    vec2 cc = (css - sz * 0.5) / sz.y;
    float band = dot(cc, vec2(0.8, 0.6));
    float hue = band * 1.7 + uTilt.x * 0.3 + uTilt.y * 0.2 + dot(n.xy, vec2(1.2, 0.8));
    vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (hue + vec3(0.0, 0.33, 0.67)));
    col = mix(lit, lit * 0.45 + rainbow * 0.75, mix(0.62, 0.22, m));
    float gx = band - (uTilt.x * 0.45 + uTilt.y * 0.3);
    float glare = exp(-gx * gx * 26.0);
    float h = hash21(floor(css / 5.0));
    float tw = 0.5 + 0.5 * sin(h * 61.0 + (uTilt.x - uTilt.y) * 9.0);
    float spark = step(0.86, h) * tw * tw * tw * (1.0 - smoothstep(0.0, 0.32, length(fract(css / 5.0) - 0.5)));
    col += vec3(glare * 0.32 + spark * 0.9 + spec * 0.6);
  }

  vec3 outc = mix(bgS, col, cover);
  // Controls outside the sticker zone stay flat and crisp on top.
  outc = mix(outc, tex.rgb, tex.a * (1.0 - inZone));
  outColor = vec4(clamp(outc, 0.0, 1.0), 1.0);
}`;
// #endregion sticker-shader

const state = {
  backend: glSupported ? 'webgl2' : supported2d ? '2d' : 'plain',
  mode: 'puffy',
  cardW: 0,
  cardH: 0,
  zone: new Float32Array(4),
  gs: 1,
  // Light (x, y in card px) and tilt (-1..1), eased by a clock-timed tween.
  cur: [0, 0, 0, 0],
  from: [0, 0, 0, 0],
  to: [0, 0, 0, 0],
  t0: 0,
  rest: true,
  stuck: 3,
  uploads: 0,
  floods: 0,
  floodMs: 0,
  paints: 0,
  draws: 0,
  lastUpload: null,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
};
const TWEEN_MS = 260;

let stage = null;
let field = null;
let ctx2d = null;

function enterPlainFallback(reason) {
  state.backend = 'plain';
  stopLoop();
  if (field) {
    field.dispose();
    field = null;
  }
  if (stage) {
    stage.dispose();
    stage = null;
  }
  stageWrap.classList.add('is-plain');
  if (cardEl.parentElement !== plainHost) plainHost.append(cardEl);
  noticeEl.hidden = false;
  noticeEl.textContent = reason;
  hudEl.textContent = 'Plain HTML stickers active.';
}

// offsetLeft/offsetTop ignore transforms: the element's place in the card's
// own layout, the same space as the shader's vUv * uSize.
function rectIn(el, root = cardEl) {
  let x = 0;
  let y = 0;
  let node = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function restTarget() {
  const w = state.cardW || 352;
  const h = state.cardH || 458;
  return [w * 0.26, h * 0.1, -0.45, -0.75];
}

// #region hit-sync
let lastGeoKey = '';

function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 352;
  const h = canvas.clientHeight || viewportEl.clientHeight || 458;
  if (w === state.cardW && h === state.cardH && cardEl.style.getPropertyValue('--card-w')) return false;
  state.cardW = w;
  state.cardH = h;
  cardEl.style.setProperty('--card-w', `${w}px`);
  cardEl.style.setProperty('--card-h', `${h}px`);
  state.gs = Math.min(1, 560 / Math.max(w, h));
  if (state.rest) {
    state.cur = restTarget();
    state.to = state.cur.slice();
  }
  lastGeoKey = '';
  if (state.backend !== 'plain') canvas.requestPaint?.();
  return true;
}

function syncCardGeometry() {
  if (!('updateElementGeometry' in HTMLCanvasElement.prototype) || !canvas.contains(cardEl)) return;
  const unit = geometryUnit(canvas, cardEl, state.cardW);
  const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  canvas.updateElementGeometry(cardEl, {
    canvasTransform: new DOMMatrix().scale(unit, unit, 1),
  });
  cardEl.dataset.hitTick = cardEl.dataset.hitTick === '1' ? '0' : '1';
}
// #endregion hit-sync

function setStickerUniforms(gl, uniform, u) {
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, u.jfa);
  gl.uniform1i(uniform('uJfa'), 1);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform2f(uniform('uGrid'), u.gridW, u.gridH);
  gl.uniform1f(uniform('uGs'), u.gs);
  gl.uniform1f(uniform('uPx'), u.px);
  gl.uniform1i(uniform('uMode'), MODES.indexOf(u.mode));
  gl.uniform2f(uniform('uLight'), u.light[0], u.light[1]);
  gl.uniform2f(uniform('uTilt'), u.tilt[0], u.tilt[1]);
  gl.uniform4fv(uniform('uZone'), u.zone);
}

function collectZone() {
  const r = rectIn(zoneEl);
  state.zone.set([r.x, r.y, r.w, r.h]);
}

function floodNow() {
  if (!field || !state.lastUpload) return;
  collectZone();
  const t0 = performance.now();
  field.flood(state.lastUpload.tex, { cardW: state.cardW, cardH: state.cardH, gs: state.gs, zone: state.zone });
  state.floodMs = performance.now() - t0;
  state.floods++;
}

function drawWebGL() {
  if (!stage || stage.lost || !field || !field.result || !canvas.contains(cardEl) || !stage.has(cardEl)) return;
  if (!stage.begin(CLEAR)) return;
  const px = state.cardW / Math.max(1, canvas.width);
  stage.quad(cardEl, ElementGL.rect(canvas, 0, 0, state.cardW, state.cardH), (gl, uniform) => {
    setStickerUniforms(gl, uniform, {
      jfa: field.result,
      gridW: field.w,
      gridH: field.h,
      gs: state.gs,
      px,
      mode: state.mode,
      light: [state.cur[0], state.cur[1]],
      tilt: [state.cur[2], state.cur[3]],
      zone: state.zone,
    });
  });
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function draw2D() {
  if (!ctx2d || !canvas.contains(cardEl)) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = state.cardW;
  const h = state.cardH;
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  ctx2d.reset();
  ctx2d.scale(dpr, dpr);
  const g = ctx2d.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2b1f66');
  g.addColorStop(1, '#0a455c');
  ctx2d.fillStyle = g;
  ctx2d.fillRect(0, 0, w, h);
  // No distance field in 2D: a white glow stands in for the die-cut border.
  ctx2d.save();
  ctx2d.shadowColor = '#ffffff';
  ctx2d.shadowBlur = 6;
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  ctx2d.restore();
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
}

function drawFrame() {
  if (state.backend === 'webgl2') drawWebGL();
  else if (state.backend === '2d') draw2D();
}

function updatePill() {
  const label = MODE_LABEL[state.mode];
  const text = field && field.w
    ? `${label} · ${field.w}x${field.h} field · ${1 + STEPS.length} passes`
    : `${label} · no field yet`;
  if (pillEl.textContent !== text) pillEl.textContent = text;
}

const ease = (k) => 1 - (1 - k) ** 3;

function retarget(next) {
  if (isReduced()) {
    state.cur = next.slice();
    state.to = next.slice();
    drawFrame();
    return;
  }
  state.from = state.cur.slice();
  state.to = next.slice();
  state.t0 = performance.now();
  startLoop();
}

function startLoop() {
  if (state.rafId || state.backend === 'plain' || !state.onScreen) return;
  const tick = (now) => {
    state.rafId = 0;
    if (state.backend === 'plain') return;
    const k = isReduced() ? 1 : Math.min(1, Math.max(0, (now - state.t0) / TWEEN_MS));
    const e = ease(k);
    for (let i = 0; i < 4; i++) state.cur[i] = state.from[i] + (state.to[i] - state.from[i]) * e;
    drawFrame();
    if (k < 1 && state.onScreen) state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

function settleStatic() {
  stopLoop();
  state.cur = state.to.slice();
  drawFrame();
}

if (state.backend === 'webgl2') {
  try {
    stage = new ElementGL(canvas, {
      fragment: STICKER_FRAG,
      onLost: () => {
        stopLoop();
        field?.reset();
        enterPlainFallback('WebGL 2 context was lost; showing the plain HTML stickers.');
      },
      onRestored: () => {
        noticeEl.hidden = true;
        stageWrap.classList.remove('is-plain');
        state.backend = 'webgl2';
        if (cardEl.parentElement !== canvas) canvas.append(cardEl);
        field = new StickerField(stage.gl);
        state.uploads = 0;
        lastGeoKey = '';
        canvas.requestPaint?.();
      },
    });
    field = new StickerField(stage.gl);
    hudEl.textContent = 'ElementGL jump flood ready · move over the stickers or pick a finish';
  } catch (err) {
    field = null;
    stage?.dispose();
    stage = null;
    state.backend = supported2d ? '2d' : 'plain';
    hudEl.textContent = `WebGL 2 failed (${err.message}); falling back to ${state.backend}.`;
  }
}
if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('2D canvas context unavailable.');
  else hudEl.textContent = '2D drawElementImage() fallback active, with a glow instead of the distance field.';
} else if (state.backend === 'plain') {
  enterPlainFallback('HTML-in-canvas is unavailable in this browser.');
}

canvas.addEventListener('paint', (event) => {
  state.paints++;
  measureCard();
  const changed = event.changedElements ? new Set(event.changedElements) : null;
  if (state.backend === 'webgl2' && stage && !stage.lost) {
    if (!changed || changed.has(cardEl) || state.uploads === 0) {
      state.lastUpload = stage.upload(cardEl);
      state.uploads++;
      floodNow();
      updatePill();
    }
    drawWebGL();
  } else if (state.backend === '2d') {
    draw2D();
  }
});

function pointerTarget(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const x = ((clientX - r.left) / r.width) * state.cardW;
  const y = ((clientY - r.top) / r.height) * state.cardH;
  return [x, y, (x / state.cardW) * 2 - 1, (y / state.cardH) * 2 - 1];
}

canvas.addEventListener('pointermove', (e) => {
  const next = pointerTarget(e.clientX, e.clientY);
  if (!next) return;
  state.rest = false;
  retarget(next);
});
canvas.addEventListener('pointerdown', (e) => {
  const next = pointerTarget(e.clientX, e.clientY);
  if (!next) return;
  state.rest = false;
  retarget(next);
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'touch') return;
  state.rest = true;
  retarget(restTarget());
});

// Phones tilt the light and the foil with the device. Android sends these
// without a permission prompt; reduced motion ignores them.
let lastOrient = [0, 0];
window.addEventListener('deviceorientation', (e) => {
  if (isReduced() || e.gamma == null || e.beta == null || state.backend === 'plain') return;
  const tx = Math.max(-1, Math.min(1, e.gamma / 30));
  const ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  if (Math.abs(tx - lastOrient[0]) < 0.03 && Math.abs(ty - lastOrient[1]) < 0.03) return;
  lastOrient = [tx, ty];
  state.rest = false;
  retarget([(tx * 0.5 + 0.5) * state.cardW, (ty * 0.5 + 0.5) * state.cardH, tx, ty]);
});

modeInputs.forEach((input) => {
  input.addEventListener('change', () => {
    if (!input.checked) return;
    state.mode = input.value;
    updatePill();
    drawFrame();
  });
});

badgeBtn.addEventListener('click', () => {
  state.stuck++;
  badgeOut.textContent = `×${state.stuck}`;
});

likeChk.addEventListener('change', () => {
  likeText.textContent = likeChk.checked ? '♥ Liked' : '♡ Like';
});

function onMotionChange() {
  if (isReduced()) settleStatic();
}
reducedChk.addEventListener('change', onMotionChange);

// /shared/learn.js shows the reduced-motion notice once `npm run build` has put
// this page in /shared/pages.js. Until then the page shows its own, and steps
// aside when learn.js has put one up.
function syncMotionWarn() {
  const own = document.querySelector('.motion-warn[data-sticker]');
  const shared = document.querySelector('.motion-warn:not([data-sticker])');
  if (prefersReduced && !shared) {
    if (own) return;
    const p = document.createElement('p');
    p.className = 'motion-warn';
    p.dataset.sticker = '';
    p.setAttribute('role', 'note');
    p.textContent = document.querySelector('meta[name="reduced-motion-note"]')?.content ?? '';
    stageWrap.before(p);
  } else if (own) {
    own.remove();
  }
}
function onMotionPreference(matches) {
  if (matches === prefersReduced) return;
  prefersReduced = matches;
  reducedChk.checked = matches;
  onMotionChange();
  syncMotionWarn();
}
reducedQuery.addEventListener?.('change', (event) => onMotionPreference(event.matches));
setInterval(() => {
  onMotionPreference(Boolean(reducedQuery.matches));
  if (prefersReduced) syncMotionWarn();
}, 150);
setTimeout(syncMotionWarn, 0);

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (!state.onScreen) stopLoop();
    else if (state.backend !== 'plain') drawFrame();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (state.backend === 'plain') return;
    measureCard();
  }).observe(viewportEl);
}

measureCard();
state.cur = restTarget();
state.to = state.cur.slice();
updatePill();
if (state.backend !== 'plain') canvas.requestPaint?.();

// ---- Live checks ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) => new Promise((r) => {
  const step = (k) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

async function createFixture(w, h, markup) {
  if (!glSupported) throw new Error('WebGL 2 texElementSubImage2D() unavailable');
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  cv.width = w;
  cv.height = h;
  cv.style.cssText = `flex:none;position:relative;display:block;width:${w}px;height:${h}px;`;
  cv.innerHTML = `<div class="fx-card" drawable style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:transparent;">${markup}</div>`;
  testStage().append(cv);
  const glStage = new ElementGL(cv, {
    fragment: STICKER_FRAG,
    attributes: { preserveDrawingBuffer: true },
  });
  const fxField = new StickerField(glStage.gl);
  const card = cv.querySelector('.fx-card');
  const done = async () => {
    fxField.dispose();
    glStage.dispose();
    cv.remove();
    window.__gfx?.active?.();
    window.__gfx?.retire?.(cv);
    await sleep(230);
    window.__gfx?.release?.(cv);
  };
  await nextPaint(cv);
  const up = glStage.upload(card);
  const zone = new Float32Array([0, 0, w, h]);
  fxField.flood(up.tex, { cardW: w, cardH: h, gs: 1, zone });
  return { cv, card, glStage, field: fxField, up, zone, w, h, done };
}

function drawFixture(fx, { mode = 'puffy', light = [fx.w * 0.2, fx.h * 0.1], tilt = [0, 0] } = {}) {
  fx.glStage.begin(CLEAR);
  fx.glStage.quad(fx.card, ElementGL.rect(fx.cv, 0, 0, fx.w, fx.h), (gl, uniform) => setStickerUniforms(gl, uniform, {
    jfa: fx.field.result,
    gridW: fx.field.w,
    gridH: fx.field.h,
    gs: 1,
    px: fx.w / Math.max(1, fx.cv.width),
    mode,
    light,
    tilt,
    zone: fx.zone,
  }));
  return fx.glStage.gl;
}

// Reads the whole buffer once; lookups are in card pixels.
function readRGB(fx) {
  const gl = fx.glStage.gl;
  const bw = gl.drawingBufferWidth;
  const bh = gl.drawingBufferHeight;
  const buf = new Uint8Array(bw * bh * 4);
  gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const sx = bw / fx.w;
  const sy = bh / fx.h;
  const rgb = (x, y) => {
    const px = Math.min(bw - 1, Math.max(0, Math.round(x * sx)));
    const py = Math.min(bh - 1, Math.max(0, bh - 1 - Math.round(y * sy)));
    const i = (py * bw + px) * 4;
    return [buf[i], buf[i + 1], buf[i + 2]];
  };
  const luma = (x, y) => {
    const [r, g, b] = rgb(x, y);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return { rgb, luma, buf, bw, bh };
}

const BOX = '<div style="position:absolute;left:70px;top:50px;width:100px;height:60px;background:#3b82f6;border-radius:0"></div>';

runTests(testsBody, [
  {
    name: 'ElementGL uploads a card and the jump flood fills an RGBA16UI seed field with gl.getError() === 0',
    expect: 'pass',
    why: 'One fixture context uploads a drawable card holding a button and a heading with texElementSubImage2D(), runs the seed pass and seven jump passes into RGBA16UI framebuffers on the same context, draws the Puffy shader and reads gl.getError().',
    run: async () => {
      const fx = await createFixture(240, 150,
        '<h2 style="position:absolute;left:16px;top:6px;margin:0;font:900 34px system-ui;color:#ff4f9a">Stick</h2>' +
        '<button type="button" style="position:absolute;left:20px;top:80px;padding:10px 16px;border:0;border-radius:99px;background:#2563eb;color:#fff;font:700 15px system-ui">Tap me</button>');
      try {
        const gl = drawFixture(fx);
        const err = gl.getError();
        return need(fx.up && fx.up.w > 0 && fx.field.status === gl.FRAMEBUFFER_COMPLETE && err === gl.NO_ERROR,
          `texture ${fx.up?.w}x${fx.up?.h}; seed field ${fx.field.w}x${fx.field.h} RGBA16UI, framebuffer 0x${fx.field.status.toString(16)}, ${1 + STEPS.length} passes; gl.getError()=${err}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'The page canvas buffer is scaled by devicePixelRatio',
    expect: 'pass',
    why: 'Compares gl.drawingBufferWidth and gl.drawingBufferHeight of the page canvas with its CSS box times devicePixelRatio (capped at 3), and reports the card texture and seed field sizes.',
    run: async () => {
      if (state.backend !== 'webgl2' || !stage) throw new Error(`backend is ${state.backend}, not webgl2`);
      canvas.requestPaint?.();
      await frames(3);
      const gl = stage.gl;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const ew = Math.round(canvas.clientWidth * dpr);
      const eh = Math.round(canvas.clientHeight * dpr);
      const up = state.lastUpload;
      return need(
        Math.abs(gl.drawingBufferWidth - ew) <= 1 && Math.abs(gl.drawingBufferHeight - eh) <= 1 && up && up.w > 0 && field?.w > 0,
        `buffer ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px at DPR ${dpr} (${((gl.drawingBufferWidth * gl.drawingBufferHeight) / 1e6).toFixed(2)} MP); card texture ${up?.w}x${up?.h}; seed field ${field?.w}x${field?.h}; ${state.floods} floods so far.`
      );
    },
  },
  {
    name: 'Jump-flood distances match the exact distance to a box within 1.5 px',
    expect: 'pass',
    why: 'Floods a fixture with one 100x60 box, reads the seed field back once with RGBA_INTEGER, and compares, for every texel within 50 px outside or inside the box, the distance to its stored seed with the exact distance to the box edge.',
    run: async () => {
      const fx = await createFixture(240, 160, BOX);
      try {
        // Flood again and read back: readPixels() waits for the GPU, so this times the passes too.
        const tf = performance.now();
        fx.field.flood(fx.up.tex, { cardW: fx.w, cardH: fx.h, gs: 1, zone: fx.zone });
        const rb = fx.field.readBack();
        const floodMs = performance.now() - tf;
        const box = { x0: 70, y0: 50, x1: 170, y1: 110 };
        let maxErr = 0;
        let sum = 0;
        let n = 0;
        let missing = 0;
        let outN = 0;
        let inN = 0;
        for (let j = 0; j < rb.h; j++) {
          for (let i = 0; i < rb.w; i++) {
            const px = i + 0.5;
            const py = j + 0.5;
            const inside = px > box.x0 && px < box.x1 && py > box.y0 && py < box.y1;
            const dx = Math.max(box.x0 - px, 0, px - box.x1);
            const dy = Math.max(box.y0 - py, 0, py - box.y1);
            const exact = inside
              ? Math.min(px - box.x0, box.x1 - px, py - box.y0, box.y1 - py)
              : Math.hypot(dx, dy);
            if (exact > 50 || exact < 1) continue;
            const k = (j * rb.w + i) * 4;
            const sx = inside ? rb.data[k + 2] : rb.data[k];
            const sy = inside ? rb.data[k + 3] : rb.data[k + 1];
            if (sx === NONE) { missing++; continue; }
            const d = Math.hypot(sx + 0.5 - px, sy + 0.5 - py) - 0.5;
            const err = Math.abs(d - exact);
            maxErr = Math.max(maxErr, err);
            sum += err;
            n++;
            if (inside) inN++; else outN++;
          }
        }
        const mean = sum / Math.max(1, n);
        return need(n > 1000 && missing === 0 && maxErr <= 1.5,
          `${outN} outside and ${inN} inside texels compared; max error ${maxErr.toFixed(2)} px, mean ${mean.toFixed(3)} px, ${missing} with no seed; seed, 7 jumps and readback of the ${rb.w}x${rb.h} field took ${floodMs.toFixed(1)} ms.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Puffy grows a white border and lights the side that faces the light',
    expect: 'pass',
    why: 'Draws the box fixture in Puffy with the light at the top left, then measures luma 5 px outside each edge (the inflated border), 40 px out (the backdrop) and the brightest highlight on the border.',
    run: async () => {
      const fx = await createFixture(240, 160, BOX);
      try {
        drawFixture(fx, { mode: 'puffy', light: [20, 10] });
        const L = fx && readRGB(fx);
        const left = L.luma(65, 80);
        const top = L.luma(120, 45);
        const right = L.luma(175, 80);
        const bottom = L.luma(120, 115);
        const far = L.luma(225, 150);
        let peak = 0;
        for (let x = 62; x <= 178; x += 2) for (let y = 42; y <= 118; y += 2) peak = Math.max(peak, L.luma(x, y));
        return need(left > 150 && top > 150 && far < 90 && left + top > right + bottom + 40 && peak > 230,
          `border luma left ${left.toFixed(0)}, top ${top.toFixed(0)}, right ${right.toFixed(0)}, bottom ${bottom.toFixed(0)}; backdrop ${far.toFixed(0)}; highlight peak ${peak.toFixed(0)}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Outline, Comic and Shiny each draw a different surface',
    expect: 'pass',
    why: 'Draws the box fixture in all four modes. Outline should be flat (left and right border luma within 8), Comic should break the blue box into halftone dots (luma spread along a row inside it), and Shiny should colour the white border (chroma, max minus min channel).',
    run: async () => {
      const fx = await createFixture(240, 160, BOX);
      try {
        const spread = (L) => {
          let lo = 255;
          let hi = 0;
          for (let x = 95; x <= 145; x += 0.5) { const v = L.luma(x, 80); lo = Math.min(lo, v); hi = Math.max(hi, v); }
          return hi - lo;
        };
        const chroma = (L) => {
          let sum = 0;
          let n = 0;
          for (let x = 70; x <= 170; x += 4) {
            for (const y of [44, 116]) { const [r, g, b] = L.rgb(x, y); sum += Math.max(r, g, b) - Math.min(r, g, b); n++; }
          }
          return sum / n;
        };
        drawFixture(fx, { mode: 'puffy', light: [20, 10] });
        const P = readRGB(fx);
        const puffSpread = spread(P);
        drawFixture(fx, { mode: 'outline' });
        const O = readRGB(fx);
        const flat = Math.abs(O.luma(64, 80) - O.luma(176, 80));
        const outlineChroma = chroma(O);
        drawFixture(fx, { mode: 'comic' });
        const comicSpread = spread(readRGB(fx));
        drawFixture(fx, { mode: 'shiny', tilt: [0.3, -0.2] });
        const shinyChroma = chroma(readRGB(fx));
        return need(flat <= 8 && comicSpread > puffSpread + 60 && shinyChroma > outlineChroma + 40,
          `Outline border luma gap ${flat.toFixed(1)}; luma spread inside the box: Puffy ${puffSpread.toFixed(0)}, Comic ${comicSpread.toFixed(0)}; border chroma: Outline ${outlineChroma.toFixed(1)}, Shiny ${shinyChroma.toFixed(1)}.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'Moving the pointer moves the Puffy highlight and shifts the Shiny foil',
    expect: 'pass',
    why: 'Draws the box fixture in Puffy with the light at the left and then the right and compares left and right border luma, then draws Shiny at tilt (-0.5, -0.5) and (0.5, 0.5) and counts border pixels whose colour changed by more than 60.',
    run: async () => {
      const fx = await createFixture(240, 160, BOX);
      try {
        drawFixture(fx, { mode: 'puffy', light: [0, 80] });
        const A = readRGB(fx);
        const aL = A.luma(65, 80);
        const aR = A.luma(175, 80);
        drawFixture(fx, { mode: 'puffy', light: [240, 80] });
        const B = readRGB(fx);
        const bL = B.luma(65, 80);
        const bR = B.luma(175, 80);
        drawFixture(fx, { mode: 'shiny', tilt: [-0.5, -0.5] });
        const S1 = readRGB(fx);
        drawFixture(fx, { mode: 'shiny', tilt: [0.5, 0.5] });
        const S2 = readRGB(fx);
        let moved = 0;
        let total = 0;
        for (let x = 64; x <= 176; x += 2) {
          for (const y of [44, 116]) {
            const a = S1.rgb(x, y);
            const b = S2.rgb(x, y);
            total++;
            if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 60) moved++;
          }
        }
        return need(aL > aR + 30 && bR > bL + 30 && moved > total * 0.4,
          `light left: border L ${aL.toFixed(0)} R ${aR.toFixed(0)}; light right: L ${bL.toFixed(0)} R ${bR.toFixed(0)}; Shiny tilt changed ${moved} of ${total} border pixels.`);
      } finally {
        await fx.done();
      }
    },
  },
  {
    name: 'A live radio switches the finish and a live chip re-uploads and re-floods',
    expect: 'pass',
    why: 'Clicks the Comic radio on the page card, then the Like checkbox inside the label chip, waits for paint and checks the mode, the chip text and that the upload and flood counters went up. Puts both back.',
    run: async () => {
      if (state.backend !== 'webgl2') throw new Error(`backend is ${state.backend}, not webgl2`);
      const was = { mode: state.mode, like: likeChk.checked };
      const comic = modeInputs.find((i) => i.value === 'comic');
      try {
        const draws = state.draws;
        comic.click();
        const modeAfter = state.mode;
        const drew = state.draws > draws;
        const floods = state.floods;
        const uploads = state.uploads;
        likeChk.click();
        await nextPaint(canvas);
        await frames(2);
        const text = likeText.textContent;
        return need(modeAfter === 'comic' && drew && state.floods > floods && state.uploads > uploads && likeChk.checked !== was.like,
          `mode ${modeAfter} (drawn: ${drew}); chip "${text}"; uploads ${uploads} -> ${state.uploads}, floods ${floods} -> ${state.floods}.`);
      } finally {
        if (likeChk.checked !== was.like) likeChk.click();
        modeInputs.find((i) => i.value === was.mode)?.click();
      }
    },
  },
  {
    name: 'elementsFromPoint() finds the bottom radio, the button and the chip where they are drawn',
    expect: 'pass',
    why: 'Compares the card box with the canvas box, then, in one task after scrolling the canvas to the centre, hit-tests the drawn centres of the Shiny radio (the bottom control), the Stuck button and the Like checkbox, measures the vertical gap between each hit box and its drawn position, and scrolls back.',
    run: async () => {
      if (state.backend === 'plain') throw new Error('plain fallback active');
      measureCard();
      drawFrame();
      await frames(3);
      const savedY = window.scrollY;
      canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
      let detail;
      let ok;
      try {
        const cr = canvas.getBoundingClientRect();
        const kr = cardEl.getBoundingClientRect();
        const sx = cr.width / Math.max(1, state.cardW);
        const sy = cr.height / Math.max(1, state.cardH);
        const shiny = modeInputs.find((i) => i.value === 'shiny');
        const probes = [shiny, badgeBtn, likeChk].map((el) => {
          const r = rectIn(el);
          const x = cr.left + (r.x + r.w / 2) * sx;
          const y = cr.top + (r.y + r.h / 2) * sy;
          const hit = document.elementsFromPoint(x, y).some((nd) => nd === el || el.contains(nd));
          const dy = el.getBoundingClientRect().top - (cr.top + r.y * sy);
          return { name: el.id || el.value, hit, dy };
        });
        const hDiff = Math.abs(kr.height - cr.height);
        const offDiff = Math.abs(cardEl.offsetHeight - canvas.clientHeight);
        ok = hDiff <= 2 && offDiff <= 1 && probes.every((p) => p.hit && Math.abs(p.dy) <= 1);
        detail = `card ${cardEl.offsetHeight}px vs canvas ${canvas.clientHeight}px (rect diff ${hDiff.toFixed(2)}); ` +
          probes.map((p) => `${p.name} ${p.hit ? 'hit' : 'miss'} dy=${p.dy.toFixed(2)}px`).join(', ') + '.';
      } finally {
        window.scrollTo(0, savedY);
      }
      return need(ok, detail);
    },
  },
  {
    name: 'Reduced motion draws the same frame twice',
    expect: 'pass',
    why: 'With the light and tilt fixed (what reduced motion uses), draws the box fixture in Shiny twice and compares every byte of the two buffers.',
    run: async () => {
      const fx = await createFixture(220, 150, BOX);
      try {
        const opts = { mode: 'shiny', light: [40, 20], tilt: [0.3, -0.4] };
        drawFixture(fx, opts);
        const a = readRGB(fx).buf.slice();
        drawFixture(fx, opts);
        const b = readRGB(fx).buf;
        let diff = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
        let bright = 0;
        for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] > 600) bright++;
        return need(diff === 0 && bright > 50,
          `${diff} of ${a.length} bytes differ between two static frames; ${bright} bright foil pixels.`);
      } finally {
        await fx.done();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'puffy-sticker card',
      ink: async () => {
        if (state.backend === 'plain') return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas backing store ${mp.toFixed(2)} MP exceeds 4 MP limit`);
        if (state.backend === 'webgl2') {
          return stage && !stage.lost && state.hasPainted && state.uploads >= 1 && field?.result ? 1 : 0;
        }
        const copy = document.createElement('canvas');
        copy.width = Math.min(200, canvas.width || 1);
        copy.height = Math.min(200, canvas.height || 1);
        const cc = copy.getContext('2d', { willReadFrequently: true });
        cc.drawImage(canvas, 0, 0, copy.width, copy.height);
        return inkFraction(cc);
      },
      rescue: () => enterPlainFallback('Canvas drew blank after live checks.'),
    },
  ]),
]);
