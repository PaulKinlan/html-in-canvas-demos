// gl.js: a small scene renderer that shares ElementGL's one WebGL context. Boxes, balls, cylinders and a
// triangle, each drawn with its own matrix and colour, plus live elements on rectangles in the same scene.
import { ElementGL } from '/lib/element-gl.js';
import { program } from '/lib/surface.js';

// Matrices are 16 numbers in columns.
export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
export const all = (...m) => m.reduce(mul);
export const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const size = (x, y = x, z = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
export const turnX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
export const turnY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
export const turnZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
export const at = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

export function camera(eye, look, fov, aspect) {
  const f = unit(sub(look, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), n = 0.05, far = 60, t = 1 / Math.tan(fov / 2);
  return mul(new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + n) / (n - far), -1, 0, 0, 2 * far * n / (n - far), 0]),
    new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]));
}

// #region hit
/** A panel is a matrix whose x and y axes run along it, with its middle at the origin and facing +z. This is
 *  the matrix from the unit square, y down, to the panel: width metres wide, in the shape of the element. */
export const square = (panel, width, w, h) => all(panel, size(width, -width * h / w, 1), move(-0.5, -0.5, 0));

/** From the element's CSS pixels to the canvas's CSS pixels, or null if it can't be seen. It's the matrix that
 *  drew it, with the element's size divided out on one side and the canvas's size multiplied in on the other. */
export function hitMatrix(vp, model, w, h, cw, ch, eye) {
  const n = [model[8], model[9], model[10]], o = at(model, 0.5, 0.5, 0);
  if (dot(n, sub(eye, o)) <= 0.03) return null;               // facing away, or edge on
  const m = mul(vp, model);
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => { const q = m[3] * x + m[7] * y + m[15]; return [(m[0] * x + m[4] * y + m[12]) / q, (m[1] * x + m[5] * y + m[13]) / q, q]; });
  if (corners.some((c) => c[2] < 0.08)) return null;          // part of it is behind the camera
  if ([0, 1].some((i) => corners.every((c) => c[i] < -1) || corners.every((c) => c[i] > 1))) return null;
  return all(move(cw / 2, ch / 2, 0), size(cw / 2, -ch / 2, 1), m, size(1 / w, 1 / h, 1));
}
/** Where a point of the element lands on the canvas. */
export const project = (m, x, y) => { const q = m[3] * x + m[7] * y + m[15]; return [(m[0] * x + m[4] * y + m[12]) / q, (m[1] * x + m[5] * y + m[13]) / q]; };
// #endregion hit

// #region light
const VS = `#version 300 es
in vec3 aPos; in vec3 aNor;
uniform mat4 uVP, uM;
out vec3 vW, vN; out vec2 vT;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vW = w.xyz; vT = aPos.xy;
  mat3 m = mat3(uM);
  vN = m * (aNor / vec3(dot(m[0], m[0]), dot(m[1], m[1]), max(dot(m[2], m[2]), 1e-8)));   // right for stretched shapes too
  gl_Position = uVP * w;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vW, vN; in vec2 vT;
uniform vec3 uEye, uTint, uLampAt, uLampTo; uniform vec4 uLights[6]; uniform vec3 uGlow[6];
uniform float uLamp, uTime, uAlpha; uniform int uMat;
out vec4 outColor;
// A whole-number hash: the usual fract(sin()) one breaks up on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), base = uTint; float shine = 0.0, wet = 0.0;
  if (uMat == 4) { outColor = vec4(uTint, 1.0) * uAlpha; return; }
  if (uMat == 5) { float a = smoothstep(1.0, 0.0, vT.x + vT.y) * 0.25 + 0.12; outColor = vec4(uTint * a * (0.85 + 0.15 * sin(uTime * 37.0)), a * 0.4) * uAlpha; return; }   // the beam
  if (uMat == 6) { float e = pow(max(dot(N, V), 0.0), 1.5) * uAlpha; outColor = vec4(uTint * e, e); return; }          // steam
  if (uMat == 1 || uMat == 2) {
    vec2 p = abs(N.x) > 0.5 ? vW.zy : abs(N.y) > 0.5 ? vW.xz : vW.xy;
    vec2 b = uMat == 1 ? vec2(0.52, 0.22) : vec2(0.9, 0.9), q = p / b; if (uMat == 1) q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = fract(q), i = floor(q), d = min(f, 1.0 - f) * b; float seam = smoothstep(0.0, 0.022, min(d.x, d.y));
    base *= (0.62 + 0.5 * hash(i)) * (0.78 + 0.4 * noise(p * 9.0)) * mix(0.28, 1.0, seam);
    N = normalize(N + 0.22 * (vec3(noise(p * 14.0), noise(p * 14.0 + 40.0), noise(p * 14.0 + 80.0)) - 0.5));
    if (uMat == 2) { wet = smoothstep(0.5, 0.75, noise(p * 0.8 + 3.0)); shine = 0.15 + wet; base *= 1.0 - 0.45 * wet; }
  }
  if (uMat == 3) shine = 0.9;
  vec3 c = base * vec3(0.035, 0.042, 0.06);
  for (int k = 0; k < 6; k++) {
    vec3 L = uLights[k].xyz - vW; float d = length(L); L /= d;
    float a = uLights[k].w / (0.35 + d * d);
    c += uGlow[k] * a * (base * max(dot(N, L), 0.0) + shine * 0.5 * pow(max(dot(N, normalize(L + V)), 0.0), wet > 0.1 ? 70.0 : 26.0));
  }
  if (uLamp > 0.0) {
    vec3 L = uLampAt - vW; float d = length(L); L /= d;
    float cone = smoothstep(0.72, 0.95, dot(-L, uLampTo));
    c += vec3(1.0, 0.86, 0.6) * uLamp * cone * 13.0 / (1.5 + d * d) * (base * max(dot(N, L), 0.0) + shine * 0.4 * pow(max(dot(N, normalize(L + V)), 0.0), 40.0));
  }
  if (uMat == 3) c += base * 0.16 * pow(1.0 - max(dot(N, V), 0.0), 3.0);
  c = mix(vec3(0.012, 0.016, 0.028), c, exp(-0.035 * length(uEye - vW)));
  c = c / (c + 0.75) * 1.45;
  outColor = vec4(pow(c, vec3(0.4545)), 1.0);
}`;
// #endregion light
const PANEL = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform float uTime, uLit, uFade; uniform int uMode;
in vec2 vUv; out vec4 outColor;
void main() {
  vec4 t = texture(uTex, vUv);
  if (uMode == 1) {                                            // the hologram
    float slip = step(0.985, sin(uTime * 2.3 + floor(vUv.y * 9.0) * 4.0)) * 0.012;
    t = texture(uTex, vUv + vec2(slip, 0.0));
    float line = 0.86 + 0.14 * sin(vUv.y * uSize.y * 1.6 - uTime * 9.0), edge = smoothstep(0.0, 0.05, uFade - (1.0 - vUv.y));
    outColor = vec4(t.rgb * line * 1.12 + vec3(0.0, 0.05, 0.07) * t.a, t.a * 0.86) * edge * (0.95 + 0.05 * sin(uTime * 31.0));
  } else outColor = vec4(t.rgb * uLit, t.a) * uFade;
}`;

function shapes() {
  const v = [], range = {};
  const push = (p, n) => v.push(...p, ...n), start = (name) => { range[name] = [v.length / 6, 0]; }, stop = (name) => { range[name][1] = v.length / 6 - range[name][0]; };
  start('box');
  for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const n = [0, 0, 0]; n[a] = s; const u = [0, 0, 0], w = [0, 0, 0]; u[(a + 1) % 3] = 0.5; w[(a + 2) % 3] = 0.5 * s;
    const c = (i, j) => n.map((x, k) => x * 0.5 + u[k] * i + w[k] * j);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) push(c(i, j), n);
  }
  stop('box');
  const grid = (f, a, b) => { for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) for (const [x, y] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) push(...f((i + x) / a, (j + y) / b)); };
  start('ball'); grid((s, t) => { const a = s * 2 * Math.PI, b = t * Math.PI, p = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]; return [p, p]; }, 20, 12); stop('ball');
  start('tube');
  grid((s, t) => { const a = s * 2 * Math.PI; return [[Math.cos(a), t - 0.5, Math.sin(a)], [Math.cos(a), 0, Math.sin(a)]]; }, 20, 1);
  for (const y of [0.5, -0.5]) grid((s, t) => { const a = s * 2 * Math.PI; return [[Math.cos(a) * t, y, Math.sin(a) * t], [0, Math.sign(y), 0]]; }, 20, 1);
  stop('tube');
  start('beam'); for (const p of [[0, 0, 0], [1, 0, 0], [0, 1, 0]]) push(p, [0, 0, 1]); stop('beam');
  return { data: new Float32Array(v), range };
}

export class Scene {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas; this.shapes = shapes();
    this.stage = new ElementGL(canvas, { fragment: PANEL, attributes: { alpha: false, antialias: true }, onLost: () => hooks.onLost?.(), onRestored: () => { this.#gpu(); hooks.onRestored?.(); } });
    this.gl = this.stage.gl;
    this.#gpu();
  }
  #gpu() {
    const gl = this.gl;
    this.own = null;
    this.prog = program(gl, VS, FS);
    this.u = Object.fromEntries(['uVP', 'uM', 'uEye', 'uTint', 'uLampAt', 'uLampTo', 'uLights', 'uGlow', 'uLamp', 'uTime', 'uAlpha', 'uMat'].map((n) => [n, gl.getUniformLocation(this.prog, n)]));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, this.shapes.data, gl.STATIC_DRAW);
    for (const [name, off] of [['aPos', 0], ['aNor', 12]]) { const l = gl.getAttribLocation(this.prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, off); }
    gl.bindVertexArray(null);
  }
  begin(vp, eye, lamp, lights, time) {
    const gl = this.gl, u = this.u;
    if (this.stage.lost || !this.stage.begin([0.01, 0.012, 0.02, 1])) return false;
    // ElementGL has just put its own program to use. Remember it once, to go back to for the panels.
    this.own ??= [gl.getParameter(gl.CURRENT_PROGRAM), gl.getParameter(gl.VERTEX_ARRAY_BINDING)];
    this.vp = vp;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.solid();
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uTime, time);
    gl.uniform3fv(u.uLampAt, lamp.at); gl.uniform3fv(u.uLampTo, unit(lamp.to)); gl.uniform1f(u.uLamp, lamp.on);
    const pos = new Float32Array(24), glow = new Float32Array(18);
    lights.slice(0, 6).forEach((l, i) => { pos.set([...l.at, l.power], i * 4); glow.set(l.color, i * 3); });
    gl.uniform4fv(u.uLights, pos); gl.uniform3fv(u.uGlow, glow);
    return true;
  }
  solid() { const gl = this.gl; gl.useProgram(this.prog); gl.bindVertexArray(this.vao); }
  draw(shape, m, tint, mat = 0, alpha = 1) {
    const gl = this.gl, u = this.u, [from, n] = this.shapes.range[shape];
    gl.uniformMatrix4fv(u.uM, false, m); gl.uniform3fv(u.uTint, tint); gl.uniform1i(u.uMat, mat); gl.uniform1f(u.uAlpha, alpha);
    gl.drawArrays(gl.TRIANGLES, from, n);
  }
  /** See-through things are drawn after everything solid, and don't hide what's behind them. */
  clear(on) { this.gl.depthMask(!on); }
  panel(el, model, { lit = 1, fade = 1, mode = 0 } = {}) {
    const gl = this.gl;
    if (!this.stage.has(el)) return;
    gl.useProgram(this.own[0]); gl.bindVertexArray(this.own[1]);
    this.stage.quad(el, mul(this.vp, model), (g, at) => { g.uniform1f(at('uLit'), lit); g.uniform1f(at('uFade'), fade); g.uniform1i(at('uMode'), mode); });
  }
}
