// Everything outside the car: sky, sea, land, road, trees, a village, a bridge, a lighthouse and other cars.
// It's all ordinary triangles, with one small set of light sums shared by every shader.
import * as THREE from 'three';
import { makeRoute, ground, hash, noise, fbm, clamp, step, mix } from './route.js';

// #region light
/** Colours for a height of the sun in degrees: sky top, horizon, sunlight, and the light in the shade. */
const HOURS = [
  [-14, [0.006, 0.011, 0.034], [0.028, 0.044, 0.095], [0.10, 0.14, 0.24], [0.022, 0.030, 0.058]],
  [-5, [0.030, 0.065, 0.20], [0.46, 0.17, 0.14], [0.30, 0.14, 0.12], [0.085, 0.095, 0.17]],
  [1, [0.085, 0.16, 0.40], [0.92, 0.36, 0.13], [2.5, 0.72, 0.18], [0.20, 0.19, 0.27]],
  [7, [0.085, 0.19, 0.46], [0.86, 0.50, 0.23], [3.5, 1.65, 0.62], [0.27, 0.29, 0.40]],
  [18, [0.12, 0.30, 0.66], [0.60, 0.74, 0.88], [3.5, 2.75, 1.95], [0.36, 0.43, 0.54]],
  [40, [0.10, 0.27, 0.66], [0.60, 0.76, 0.92], [3.7, 3.35, 2.85], [0.38, 0.47, 0.60]],
];
export const uniforms = {
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() },
  uNight: { value: 0 }, uWet: { value: 0 }, uHaze: { value: 0.0007 }, uTime: { value: 0 }, uLampAt: { value: new THREE.Vector3() }, uLampDir: { value: new THREE.Vector3(0, 0, -1) }, uLamp: { value: 0 }, uFull: { value: 0 },
  uNoise: { value: null }, uFields: { value: null }, uFlash: { value: 0 },
};
/** Set the sky and the sun for a time in minutes since midnight, and the rain from 0 to 1. */
export function setSky(minutes, rain) {
  const high = (1236 - minutes) / 276 * 40, u = uniforms, row = Math.max(1, HOURS.findIndex((h) => h[0] >= high)), a = HOURS[(row < 0 ? HOURS.length : row) - 1], b = HOURS[row < 0 ? HOURS.length - 1 : row], t = clamp((high - a[0]) / (b[0] - a[0] || 1)), grey = rain * 0.75;
  const set = (c, k, damp) => { const v = a[k].map((q, i) => mix(q, b[k][i], t)), l = (v[0] + v[1] + v[2]) / 3; c.setRGB(...v.map((q) => mix(q, l * damp, grey))); };
  set(u.uTop.value, 1, 1.1); set(u.uHor.value, 2, 0.62); set(u.uSunCol.value, 3, 0.12); set(u.uAmb.value, 4, 0.9);
  const e = Math.max(high, -6) * Math.PI / 180, az = 0.9 + (minutes - 960) / 420 * 0.9; u.uSun.value.set(-Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)).normalize();
  // After dark the same light stands in for the moon.
  if (high < -5) u.uSun.value.set(0.4, 0.55, -0.73).normalize();
  u.uNight.value = Math.max(step(3, -7, high), rain * 0.35 * step(25, 0, high)); u.uWet.value = rain; u.uHaze.value = 0.00062 + rain * 0.0021;
  return high;
}
const LIGHT = `
uniform vec3 uSun, uSunCol, uTop, uHor, uAmb, uLampAt, uLampDir; uniform float uNight, uWet, uHaze, uTime, uLamp, uFull; uniform sampler2D uNoise;
vec3 skyAt(vec3 d) { float up = max(d.y, 0.0), s = max(dot(d, uSun), 0.0); vec3 c = mix(uHor, uTop, pow(up, 0.42)); float low = 1.0 - smoothstep(0.0, 0.5, up); return c + uSunCol * (0.10 * pow(s, 7.0) * low + 0.13 * pow(s, 60.0)); }
vec3 beam(vec3 p, vec3 n) { vec3 v = p - uLampAt; float d = length(v); v /= d; float away = dot(v, uLampDir), side = dot(v, vec3(-uLampDir.z, 0.0, uLampDir.x)), up = v.y - uLampDir.y; float dip = smoothstep(0.012, -0.03, up), wide = exp(-side * side * 7.0) * smoothstep(0.35, 0.8, away); float k = wide * mix(dip, max(dip, exp(-up * up * 30.0)), uFull) * (26.0 + 60.0 * uFull) / (9.0 + d * d * mix(0.05, 0.018, uFull)); return vec3(1.0, 0.93, 0.80) * uLamp * k * max(dot(n, -v), 0.22); }
vec3 lit(vec3 base, vec3 n, vec3 p, float sunny) { return base * (uSunCol * max(dot(n, uSun), 0.0) * sunny + uAmb * (0.62 + 0.38 * n.y) * mix(0.12, 1.0, sunny) + beam(p, n)); }
vec3 far(vec3 c, vec3 p) { vec3 v = p - cameraPosition; float d = length(v); vec3 h = normalize(vec3(v.x, max(v.y, 0.0) * 0.6 + 0.02 * d, v.z)); return mix(skyAt(h), c, exp(-d * uHaze)); }`;
// #endregion light

const shader = (o) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...o.uniforms }, vertexShader: o.vert, fragmentShader: `${LIGHT}\n${o.frag}`, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, blending: o.blending ?? THREE.NormalBlending, depthWrite: o.depthWrite ?? true });

/** Four sorts of smooth noise in one small texture, and a patchwork of fields in another. Both repeat. */
function textures() {
  const n = 256, a = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4; a[k] = 255 * fbm(i / 32, j / 32, 1, 5, 8); a[k + 1] = 255 * fbm(i / 8, j / 8, 11, 4, 32); a[k + 2] = 255 * fbm(i / 64, j / 64, 21, 6, 4); a[k + 3] = 255 * hash(i, j, 5); }
  const f = 256, b = new Uint8Array(f * f * 4), CELLS = 7, tones = [[74, 104, 40], [96, 122, 46], [124, 132, 58], [150, 138, 70], [62, 92, 38], [108, 118, 44], [134, 112, 60]];
  for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
    const x = i / f * CELLS + 0.35 * noise(i / 32, j / 32, 4, 8), y = j / f * CELLS + 0.35 * noise(i / 32, j / 32, 5, 8); let one = 9, two = 9, who = 0;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const cx = Math.floor(x) + p, cy = Math.floor(y) + q, wx = ((cx % CELLS) + CELLS) % CELLS, wy = ((cy % CELLS) + CELLS) % CELLS, d = Math.max(Math.abs(cx + 0.2 + 0.6 * hash(wx, wy, 1) - x), Math.abs(cy + 0.2 + 0.6 * hash(wx, wy, 2) - y)); if (d < one) { two = one; one = d; who = hash(wx, wy, 3); } else if (d < two) two = d; }
    const t = tones[Math.floor(who * tones.length)], hedge = 1 - step(0.02, 0.06, two - one), row = 0.94 + 0.12 * noise(i / 4, j / 4, 6, 64), k = (j * f + i) * 4;
    for (let c = 0; c < 3; c++) b[k + c] = mix(t[c] * row, [30, 44, 20][c], hedge); b[k + 3] = 255 * hedge;
  }
  return [[a, n], [b, f]].map(([data, size]) => { const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; });
}

// #region builder
/** Collects triangles with a colour and two numbers: how much it glows after dark, and how shiny it is. */
export class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.g = []; }
  geometry(geo, m, color, glow = 0, shine = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(...color); this.g.push(glow, shine); }
  }
  quad(a, b, c, d, color, glow = 0, shine = 0) { const u = b.map((q, i) => q - a[i]), w = d.map((q, i) => q - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; for (const q of [a, b, c, a, c, d]) { this.p.push(...q); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...color); this.g.push(glow, shine); } }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('extra', new THREE.Float32BufferAttribute(this.g, 2)); return g; }
}
const BOX = new THREE.BoxGeometry(1, 1, 1), POLE = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const place = (x, y, z, sx, sy, sz, turn = 0, lean = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, lean, 'YXZ')), new THREE.Vector3(sx, sy, sz));
// #endregion builder

export function makeWorld() {
  const route = makeRoute(), scene = new THREE.Scene(), { count, gap } = route; [uniforms.uNoise.value, uniforms.uFields.value] = textures();
  const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); Object.assign(m, o); m.matrixAutoUpdate = false; scene.add(m); return m; };
  const spot = (i, side, up = 0) => { const k = route.at(i); return [route.x[k] - route.hz[k] * side, route.y[k] + up, route.z[k] + route.hx[k] * side]; };
  const turn = (i) => { const k = route.at(i); return Math.atan2(-route.hx[k], -route.hz[k]); };

  // #region land
  const SIDE = [-230, -160, -110, -78, -56, -40, -29, -21, -15, -11, -7.5, -4.9, 4.9, 7.5, 11, 15, 21, 29, 40, 56, 78, 110, 150, 200, 260, 320, 390], ROWS = count / 2, PARTS = 20, W = SIDE.length;
  const height = new Float32Array((ROWS + 1) * W), pos = new Float32Array(height.length * 3), info = new Float32Array(height.length * 2);
  for (let r = 0; r <= ROWS; r++) { const i = route.at(r * 2); for (let c = 0; c < W; c++) {
    // Rows run straight to the middle of the island far from the road, so they never cross.
    const off = SIDE[c], [ax, , az] = spot(i, clamp(off, -11, 11)), rest = off - clamp(off, -11, 11), l = Math.hypot(route.x[i], route.z[i]), x = ax - route.x[i] / l * rest, z = az - route.z[i] / l * rest;
    const wild = ground(x, z), road = route.y[i] - 0.12 - 0.02 * Math.abs(clamp(off, -11, 11)), free = Math.max(route.zone[i * 3 + 1], route.zone[i * 3 + 2]), k = r * W + c, h = mix(mix(road, wild, step(5, 30, Math.abs(off))), wild, free);
    pos.set([x, h, z], k * 3); const mouth = [-3, 0, 3].some((q) => route.zone[route.at(i + q) * 3 + 1] !== route.zone[i * 3 + 1]); info.set([mouth && Math.abs(off) < 9 ? 1 : 0, h - route.y[i]], k * 2);
  } }
  const land = shader({
    uniforms: { uFields: uniforms.uFields }, vert: 'attribute vec2 info; varying vec3 vP, vN; varying vec2 vHole; void main() { vP = position; vN = normal; vHole = info; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    frag: `uniform sampler2D uFields; varying vec3 vP, vN; varying vec2 vHole; void main() { if (vHole.x > 0.5 && vHole.y > 0.3 && vHole.y < 9.0) discard; // the mouth of the tunnel
      vec4 a = texture2D(uNoise, vP.xz / 90.0), b = texture2D(uNoise, vP.xz / 11.0); vec3 n = normalize(vN); n = normalize(n + vec3(b.r - 0.5, 0.0, b.g - 0.5) * 0.9);
      float steep = smoothstep(0.80, 0.62, normalize(vN).y + (a.g - 0.5) * 0.3), high = smoothstep(34.0, 62.0, vP.y + (a.r - 0.5) * 40.0), beach = smoothstep(2.6, 1.3, vP.y + (a.g - 0.5) * 1.6);
      vec3 grass = pow(texture2D(uFields, vP.xz / 420.0).rgb, vec3(2.0)) * vec3(1.0, 0.92, 1.0), moor = mix(vec3(0.13, 0.12, 0.045), vec3(0.17, 0.10, 0.085), a.b), rock = mix(vec3(0.16, 0.14, 0.12), vec3(0.33, 0.29, 0.25), b.g), sand = mix(vec3(0.50, 0.40, 0.26), vec3(0.24, 0.19, 0.13), smoothstep(0.9, 0.2, vP.y));
      vec3 c = mix(mix(grass, moor, high), rock, steep); c = mix(c, sand, beach) * (0.72 + 0.56 * b.g) * (1.0 - 0.35 * uWet);
      vec3 l = lit(c, n, vP, 1.0); float wave = sin(uTime * 0.7 + a.r * 25.0) * 0.18, foam = smoothstep(0.17, 0.0, abs(vP.y - 0.28 - wave)) * smoothstep(0.35, 0.65, b.r + 0.12); l = mix(l, uAmb * 1.2 + uSunCol * 0.22, foam * 0.8); gl_FragColor = vec4(far(l, vP), 1.0); }` });
  const whole = new THREE.BufferGeometry(); whole.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const faces = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < W - 1; c++) { const a = r * W + c, b = a + 1, d = a + W, e = d + 1; faces.push(a, b, d, b, e, d); }
  whole.setIndex(faces); whole.computeVertexNormals(); const normals = whole.attributes.normal; whole.dispose();
  for (let c = 0; c < W; c++) for (let q = 0; q < 3; q++) { const k = ROWS * W + c, v = normals.array[c * 3 + q] + normals.array[k * 3 + q]; normals.array[c * 3 + q] = normals.array[k * 3 + q] = v; }
  const cut = (all, size, a, b) => new THREE.BufferAttribute(all.slice(a * size, b * size), size);
  for (let part = 0; part < PARTS; part++) { const r0 = Math.round(part * ROWS / PARTS), r1 = Math.round((part + 1) * ROWS / PARTS), g = new THREE.BufferGeometry(); g.setAttribute('position', cut(pos, 3, r0 * W, (r1 + 1) * W)); g.setAttribute('normal', cut(normals.array, 3, r0 * W, (r1 + 1) * W)); g.setAttribute('info', cut(info, 2, r0 * W, (r1 + 1) * W)); g.setIndex(faces.slice(0, (r1 - r0) * (W - 1) * 6)); add(g, land); }
  /** The height of the ground beside the road, read back from the same rows of points. */
  const landAt = (i, side) => { const r = Math.floor(route.at(i) / 2); let c = 0; while (c < W - 2 && SIDE[c + 1] < side) c++; const t = clamp((side - SIDE[c]) / (SIDE[c + 1] - SIDE[c])), k = (r * W + c) * 3, m = k + 3; return [mix(pos[k], pos[m], t), mix(pos[k + 1], pos[m + 1], t), mix(pos[k + 2], pos[m + 2], t)]; };
  // #endregion land

  // #region road
  const strip = (list, material, from = 0, to = count, fine = 1) => { for (let a = from; a < to; a += 60) { const b = Math.min(to, a + 60), p = [], n = [], q = [], z = [], f = [], L = list.length; for (let i = a; i <= b; i += fine) { const k = route.at(i); list.forEach(([side, up, u, nx, ny]) => { p.push(...spot(k, side, up)); n.push(-route.hz[k] * nx, ny, route.hx[k] * nx); q.push(u, i * gap); z.push(route.zone[k * 3], route.zone[k * 3 + 1], route.zone[k * 3 + 2]); }); } for (let r = 0; r < p.length / 3 / L - 1; r++) for (let c = 0; c < L - 1; c += 1) { const d = r * L + c; if (list[c][5]) continue; f.push(d, d + 1, d + L, d + 1, d + L + 1, d + L); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q, 2)); g.setAttribute('zone', new THREE.Float32BufferAttribute(z, 3)); g.setIndex(f); add(g, material); } };
  const STRIP = 'attribute vec3 zone; varying vec3 vP, vN, vZ; varying vec2 vU; void main() { vP = position; vN = normal; vZ = zone; vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';
  // Lamps stand every 32 metres in the village and every 16 in the tunnel.
  const LAMPS = `float pool(float s, float x, vec3 z) { float d = mod(s + 16.0, 32.0) - 16.0, t = mod(s, 16.0) - 8.0; return uNight * z.x * 2.6 / (1.0 + (d * d + (x + 4.6) * (x + 4.6)) * 0.055) + z.y * 1.9 / (1.0 + t * t * 0.045 + x * x * 0.02); }\nconst vec3 AMBER = vec3(1.0, 0.62, 0.28);`;
  strip([[-4.9, -0.1, -4.9, -0.3, 1], [-3.9, 0, -3.9, -0.03, 1], [0, 0.05, 0, 0, 1], [3.9, 0, 3.9, 0.03, 1], [4.9, -0.1, 4.9, 0.3, 1]], shader({ vert: STRIP, frag: `${LAMPS}
    varying vec3 vP, vN, vZ; varying vec2 vU; float line(float d, float w) { float f = fwidth(vU.x) + 0.005; return smoothstep(w + f, w - f, abs(d)) * min(1.0, w / f); }
    void main() { float x = vU.x, s = vU.y; vec4 a = texture2D(uNoise, vec2(x, s) / 1.9), b = texture2D(uNoise, vec2(x / 6.0, s / 61.0)); float track = smoothstep(0.55, 0.1, abs(abs(abs(x) - 1.95) - 0.78));
      vec3 c = vec3(0.060, 0.062, 0.066) * (0.55 + 0.9 * a.g) * (0.82 + 0.4 * b.r + 0.22 * track); c = mix(c, vec3(0.034), smoothstep(0.62, 0.66, b.b) * 0.5);
      float worn = 0.62 + 0.5 * a.r, dash = smoothstep(0.0, 0.12, mod(s, 9.0)) * smoothstep(3.1, 2.98, mod(s, 9.0)), paint = max(line(x, 0.06) * dash, max(line(x + 3.62, 0.06), line(x - 3.62, 0.06))); c = mix(c, vec3(0.72, 0.70, 0.64), paint * worn);
      float edge = smoothstep(3.85, 4.05, abs(x) + (a.r - 0.5) * 0.35) * (1.0 - vZ.z) * (1.0 - vZ.y); c = mix(c, mix(vec3(0.10, 0.11, 0.045), vec3(0.17, 0.14, 0.09), a.g), edge); c *= 1.0 - 0.45 * uWet * (1.0 - vZ.y);
      vec3 n = normalize(vN + vec3(a.r - 0.5, 0.0, a.g - 0.5) * 0.14), l = lit(c, n, vP, 1.0 - vZ.y); float p = pool(s, x, vZ); l += c * AMBER * p;
      vec3 v = normalize(vP - cameraPosition), r = reflect(v, normalize(n + vec3(0.0, 2.0, 0.0))); float wet = uWet * (1.0 - vZ.y) * smoothstep(0.25, 0.6, b.g + 0.25), f = 0.03 + 0.97 * pow(1.0 - max(-v.y, 0.0), 5.0);
      l += (1.0 - vZ.y) * f * mix(0.10, 0.85, wet) * skyAt(vec3(r.x, abs(r.y), r.z)) * (1.0 - edge); l += AMBER * p * wet * 0.22 + uSunCol * pow(max(dot(r, uSun), 0.0), 90.0) * (0.05 + 0.5 * wet) * (1.0 - vZ.y);
      // Cat's eyes: they send your own lights back to you.
      vec2 cat = vec2(x, mod(s + 3.0, 9.0) - 4.5); float d = distance(vP, cameraPosition), eye = smoothstep(0.10 + d * 0.0016, 0.02, length(cat * vec2(1.0, 0.28))); l += vec3(1.0, 0.96, 0.86) * eye * uLamp * 5.0 * smoothstep(150.0, 20.0, d) * smoothstep(3.0, 10.0, d);
      gl_FragColor = vec4(far(l, vP), 1.0); }` }));
  // The inside of the tunnel, with a row of lamps along the top.
  const arch = []; for (let k = 0; k <= 14; k++) { const a = Math.PI * k / 14; arch.push([-Math.cos(a) * 5.4, Math.max(0, Math.sin(a)) * 5.6 + (k % 14 ? 0.3 : -0.3), -Math.cos(a) * 5.4, Math.cos(a), -Math.sin(a)]); }
  const [t0, t1] = route.tunnel, [b0, b1] = route.bridge;
  strip(arch, shader({ side: THREE.DoubleSide, vert: STRIP, frag: `${LAMPS} varying vec3 vP, vN, vZ; varying vec2 vU; void main() { vec4 a = texture2D(uNoise, vec2(vU.x, vU.y) / 7.0); float seam = smoothstep(0.03, 0.09, abs(mod(vU.y, 4.0) - 2.0)), low = smoothstep(0.0, 1.0, abs(vU.x) - 4.55); vec3 c = mix(vec3(0.34, 0.33, 0.31), vec3(0.55, 0.53, 0.47), low) * (0.6 + 0.6 * a.r) * mix(0.55, 1.0, seam); vec3 l = c * (AMBER * pool(vU.y, 0.0, vec3(0.0, 1.0, 0.0)) * 0.55 + beam(vP, normalize(vN)) + 0.02); float lamp = smoothstep(0.5, 0.42, abs(vU.x)) * smoothstep(1.5, 1.4, abs(mod(vU.y, 16.0) - 8.0)); l = mix(l, vec3(5.0, 3.3, 1.7), lamp); gl_FragColor = vec4(l, 1.0); }` }), t0, t1);
  // #endregion road

  // #region buildings
  const stuff = shader({ side: THREE.DoubleSide, vert: `attribute vec3 tone; attribute vec2 extra; varying vec3 vP, vN, vC; varying vec2 vG; void main() { vec4 p = vec4(position, 1.0); vec3 n = normal; vC = tone; vG = extra;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      p = modelMatrix * p; n = mat3(modelMatrix) * n;
      #ifdef USE_INSTANCING_COLOR
        vC = tone.r > 0.99 ? instanceColor : tone;
      #endif
      vP = p.xyz; vN = n; gl_Position = projectionMatrix * viewMatrix * p; }`,
    frag: 'varying vec3 vP, vN, vC; varying vec2 vG; void main() { vec3 n = normalize(vN), v = normalize(vP - cameraPosition); vec4 a = texture2D(uNoise, (vP.xz + vP.y) / 3.0); vec3 l = lit(vC * (0.86 + 0.28 * a.g), n, vP, 1.0); if (vG.y > 0.0) { vec3 r = reflect(v, n); float f = 0.05 + 0.95 * pow(1.0 - abs(dot(v, n)), 5.0); l += vG.y * f * skyAt(vec3(r.x, abs(r.y), r.z)) + vG.y * uSunCol * pow(max(dot(r, uSun), 0.0), 160.0) * 0.8; } l += vC * vG.x * (vG.x > 1.5 ? 1.0 : uNight) * 1.5; gl_FragColor = vec4(far(l, vP), 1.0); }' });
  const parts = Array.from({ length: PARTS }, () => new Builder()), into = (i) => parts[Math.floor(route.at(i) / count * PARTS)], lamps = [];
  const free = (i) => { const k = route.at(i); return !route.zone[k * 3 + 1] && !route.zone[k * 3 + 2]; };
  // A steel rail by the sea and on the bridge, and a stone wall on the land side.
  for (let i = 0; i < count; i += 2) {
    const k = route.at(i), b = into(i), bridge = route.zone[k * 3 + 2], tunnel = route.zone[k * 3 + 1], town = route.zone[k * 3] > 0.4; if (tunnel) continue;
    for (const side of town ? [] : bridge ? [-4.75, 4.75] : [-5.3]) { const s = -Math.sign(side); for (const [y0, y1, o0, o1] of [[0.42, 0.53, 0, 0.06], [0.53, 0.62, 0.06, 0], [0.62, 0.73, 0, 0.06], [0.73, 0.80, 0.06, 0.01]]) b.quad(spot(i, side + s * o0, y0), spot(i + 2, side + s * o0, y0), spot(i + 2, side + s * o1, y1), spot(i, side + s * o1, y1), [0.42, 0.44, 0.46], 0, 0.5); const [x, y, z] = spot(i, side - s * 0.08, 0.3); b.geometry(BOX, place(x, y, z, 0.08, 0.95, 0.1, turn(i)), [0.32, 0.33, 0.34]); if (i % 8 === 0) { const [rx, ry, rz] = spot(i, side + s * 0.1, 0.62); b.geometry(BOX, place(rx, ry, rz, 0.05, 0.09, 0.03, turn(i)), side < 0 ? [0.9, 0.12, 0.04] : [0.9, 0.9, 0.9], 0.4); } }
    if (!bridge && !town && (Math.floor(i / 70) % 3)) { const h = 0.75 + 0.12 * hash(i, 4), g = 0.24 + 0.07 * hash(i, 5), c = [g, g * 0.95, g * 0.86], a = [5.55, 6.0]; b.quad(spot(i, a[0], -0.3), spot(i + 2, a[0], -0.3), spot(i + 2, a[0], h), spot(i, a[0], h), c); b.quad(spot(i, a[0], h), spot(i + 2, a[0], h), spot(i + 2, a[1], h), spot(i, a[1], h), c.map((q) => q * 1.2)); }
  }
  // Village: whitewashed and painted cottages with slate roofs, and lamp posts.
  const paint = [[0.80, 0.78, 0.72], [0.72, 0.62, 0.46], [0.55, 0.66, 0.70], [0.76, 0.52, 0.44], [0.82, 0.80, 0.76], [0.62, 0.68, 0.52], [0.78, 0.70, 0.42]];
  for (let i = 0, n = 0; i < count; i++) if (route.zone[i * 3] > 0.5 && i % 5 === 0) for (const side of [-1, 1]) {
    if (hash(i, side, 7) > 0.84) continue; const w = 8.5 + 2.6 * hash(i, side, 1), h = 4.6 + 1.4 * Math.round(hash(i, side, 2)), deep = 6.4, off = side * (8.4 + 1.6 * hash(i, side, 3) + deep / 2), k = route.at(i), y = route.y[k] - 0.4, [x, , z] = spot(i, off), t = turn(i), b = into(i), c = paint[Math.floor(hash(i, side, 4) * paint.length)], m = place(x, y, z, 1, 1, 1, t);
    const p = (a, q, r) => { const v = new THREE.Vector3(a, q, r).applyMatrix4(m); return [v.x, v.y, v.z]; }, D = deep / 2, L = w / 2, top = h + 2.6, slate = [0.13, 0.14, 0.17];
    b.geometry(BOX, new THREE.Matrix4().multiplyMatrices(m, place(0, h / 2 - 0.5, 0, deep, h + 1, w)), c);
    b.quad(p(-D - 0.4, h - 0.3, L + 0.3), p(-D - 0.4, h - 0.3, -L - 0.3), p(0, top, -L - 0.3), p(0, top, L + 0.3), slate, 0, 0.15); b.quad(p(D + 0.4, h - 0.3, -L - 0.3), p(D + 0.4, h - 0.3, L + 0.3), p(0, top, L + 0.3), p(0, top, -L - 0.3), slate, 0, 0.15);
    for (const e of [-L, L]) b.quad(p(-D, h, e), p(D, h, e), p(0, top, e), p(0, top, e), c);
    b.geometry(BOX, new THREE.Matrix4().multiplyMatrices(m, place(0, top + 0.3, L - 0.8, 0.8, 1.7, 0.8)), [0.36, 0.22, 0.16]);
    const f = -side * (D + 0.03), door = Math.floor(hash(i, side, 5) * 3); for (let q = 0; q < 3; q++) for (let floor = 0; floor < (h > 5 ? 2 : 1); floor++) { const e = (q - 1) * w * 0.29, on = hash(i * 7 + q, side + floor * 3, 6) > 0.35, y0 = floor ? 3.4 : q === door ? 0.3 : 1.2, y1 = floor ? 4.7 : 2.6, hw = q === door && !floor ? 0.5 : 0.62, bar = [0.85, 0.84, 0.8]; b.quad(p(f, y0 - 0.12, e - hw - 0.12), p(f, y0 - 0.12, e + hw + 0.12), p(f, y1 + 0.12, e + hw + 0.12), p(f, y1 + 0.12, e - hw - 0.12), bar); const g = f - side * 0.03; b.quad(p(g, y0, e - hw), p(g, y0, e + hw), p(g, y1, e + hw), p(g, y1, e - hw), q === door && !floor ? [0.12 + 0.3 * hash(i, 8), 0.12, 0.16 + 0.2 * hash(i, 9)] : on ? [0.95, 0.60, 0.25] : [0.05, 0.06, 0.08], q === door && !floor ? 0 : on ? 1 : 0, 0.7); }
    // Ends of the houses that face you have a lit window too.
    if (hash(i, side, 11) > 0.4) for (const e of [1]) b.quad(p(-0.6, 3, L * e + 0.04), p(0.6, 3, L * e + 0.04), p(0.6, 4.3, L * e + 0.04), p(-0.6, 4.3, L * e + 0.04), [0.95, 0.62, 0.28], 1, 0.6);
  }
  for (let s = 0; s < route.length; s += 32) { const i = Math.round(s / gap), k = route.at(i); if (route.zone[k * 3] < 0.5) continue; const b = into(i), [x, y, z] = spot(i, -5.4), [hx, , hz] = spot(i, -4.5), t = turn(i); b.geometry(POLE, place(x, y + 2.6, z, 0.12, 5.4, 0.12), [0.07, 0.09, 0.09]); b.geometry(BOX, place((x + hx) / 2, y + 5.25, (z + hz) / 2, 1.0, 0.07, 0.07, t), [0.07, 0.09, 0.09]); b.geometry(BOX, place(hx, y + 5.15, hz, 0.42, 0.12, 0.26, t), [1.0, 0.62, 0.28], 1.4); lamps.push([hx, y + 5.0, hz, 2.6, 1, 0.62, 0.28, 0]); }
  // The faces of the tunnel.
  for (const [i, way] of [[t0, 1], [t1, -1]]) {
    const b = into(i), stone = [0.40, 0.36, 0.31], ring = (r, k) => { const a = Math.PI * k / 16; return [-Math.cos(a) * r * (5.4 / 5.6), Math.sin(a) * r + 0.3]; }, p = ([side, up], out = 0) => spot(i, side, up).map((q, c) => q - out * way * [route.hx[route.at(i)], 0, route.hz[route.at(i)]][c]);
    for (let k = 0; k < 16; k++) { const a = ring(5.6, k), c = ring(5.6, k + 1), out = (q) => { const m = Math.max(Math.abs(q[0]) / 15, q[1] / 11.5, 0.05); return [q[0] / m, q[1] / m]; }, A = out(a), C = out(c), tone = stone.map((q) => q * (0.85 + 0.3 * hash(k, i))); b.quad(p(a, 0.3), p(c, 0.3), p(C, 0.3), p(A, 0.3), tone.map((q) => q * 0.8)); const d = ring(6.5, k), e = ring(6.5, k + 1); b.quad(p(a, 0.75), p(c, 0.75), p(e, 0.75), p(d, 0.75), tone.map((q) => q * 1.35)); b.quad(p(a, 0.75), p(c, 0.75), p(c, -0.4), p(a, -0.4), tone); b.quad(p(d, 0.75), p(e, 0.75), p(e, 0.2), p(d, 0.2), tone); }
    for (const s of [-1, 1]) b.quad(p([s * 5.3, -0.6], 0.3), p([s * 15, -0.6], 0.3), p([s * 15, 1], 0.3), p([s * 5.3, 1], 0.3), stone);
    const [x, y, z] = spot(i, 0, 11.8); b.geometry(BOX, place(x - way * 0.3 * route.hx[i], y, z - way * 0.3 * route.hz[i], 31, 0.7, 1.4, turn(i)), stone.map((q) => q * 1.4));
  }
  // The bridge: two towers, two cables, and hangers.
  { const at = (f) => Math.round(mix(b0, b1, f)), towers = [at(0.24), at(0.76)], tone = [0.62, 0.66, 0.66], TOP = 27, sag = (i) => { const [a, c] = towers; if (i < a) return mix(1, TOP, Math.pow((i - b0) / (a - b0), 1.5)); if (i > c) return mix(1, TOP, Math.pow((b1 - i) / (b1 - c), 1.5)); const m = (i - (a + c) / 2) / ((c - a) / 2); return 2.2 + (TOP - 2.2) * m * m; };
    for (const i of towers) { const b = into(i), t = turn(i); for (const s of [-1, 1]) { const [x, y, z] = spot(i, s * 5.6); b.geometry(BOX, place(x, y + TOP / 2 - 8, z, 1.1, TOP + 18, 1.6, t), tone); lamps.push([x, y + TOP + 1.4, z, 1.8, 1, 0.08, 0.04, 1]); } for (const up of [8.5, 17, TOP - 1]) { const [x, y, z] = spot(i, 0, up); b.geometry(BOX, place(x, y, z, 11, 1.2, 1.1, t), tone); } }
    for (let i = b0; i < b1; i += 3) { const b = into(i), n = Math.min(b1, i + 3), y0 = sag(i), y1 = sag(n); for (const s of [-1, 1]) { const o = s * 5.35, a = spot(i, o, y0), c = spot(n, o, y1); b.quad(a, c, [c[0], c[1] + 0.22, c[2]], [a[0], a[1] + 0.22, a[2]], tone); b.quad(spot(i, o - 0.1, y0 + 0.1), spot(n, o - 0.1, y1 + 0.1), spot(n, o + 0.1, y1 + 0.1), spot(i, o + 0.1, y0 + 0.1), tone); if (y0 > 1.5) { const [x, y, z] = spot(i, o); b.geometry(BOX, place(x, y + y0 / 2, z, 0.06, y0, 0.06), tone); } b.quad(spot(i, s * 5.7, 0.05), spot(n, s * 5.7, 0.05), spot(n, s * 5.7, -1.4), spot(i, s * 5.7, -1.4), tone.map((q) => q * 0.7)); b.quad(spot(i, s * 4.5, 0.05), spot(n, s * 4.5, 0.05), spot(n, s * 5.7, 0.05), spot(i, s * 5.7, 0.05), tone.map((q) => q * 0.6)); } if (i % 9 === 0) lamps.push([...spot(i, -5.35, y0 + 0.4), 0.9, 1, 0.85, 0.6, 0]); } }
  // The lighthouse, on the point above the tunnel.
  const point = landAt(t0 + 6, -62), light = new THREE.Vector3(point[0], point[1] + 19, point[2]);
  { const b = into(t0), T = new THREE.CylinderGeometry(0.8, 1, 1, 20, 1), [x, y, z] = point; for (let k = 0; k < 5; k++) b.geometry(T, place(x, y + 1.6 + k * 3.4, z, 3.5 - k * 0.34, 3.4, 3.5 - k * 0.34), k % 2 ? [0.62, 0.07, 0.05] : [0.86, 0.85, 0.80]); b.geometry(POLE, place(x, y + 17.2, z, 5.2, 0.4, 5.2), [0.1, 0.1, 0.11]); b.geometry(POLE, place(x, y + 18.9, z, 3, 3, 3), [1.0, 0.86, 0.5], 1.2, 1); b.geometry(new THREE.ConeGeometry(2.1, 1.6, 16), place(x, y + 21.2, z, 1, 1, 1), [0.62, 0.07, 0.05]); lamps.push([light.x, light.y, light.z, 9, 1, 0.9, 0.62, 0]); }
  parts.forEach((b) => { if (b.p.length) add(b.build(), stuff); });
  const rays = new THREE.BufferGeometry(); { const p = [], u = []; for (const s of [-1, 1]) for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, c = (k + 1) / 12 * Math.PI * 2, R = 15, L = 340; p.push(0, 0, 0, s * L, Math.cos(a) * R, Math.sin(a) * R, s * L, Math.cos(c) * R, Math.sin(c) * R); u.push(0, 0, 0, 1, 1, 0, 1, 1, 0); } rays.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); rays.setAttribute('normal', new THREE.Float32BufferAttribute(u, 3)); }
  const sweep = new THREE.Mesh(rays, shader({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vert: 'varying float vL; void main() { vL = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', frag: 'varying float vL; void main() { float k = 1.0 - vL; gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * k * k * 0.10 * uNight, 1.0); }' })); sweep.position.copy(light); sweep.frustumCulled = false; sweep.renderOrder = 4; scene.add(sweep);
  // #endregion buildings

  // #region trees
  { const pine = new Builder(), round = new Builder(), I = new THREE.Matrix4(), bark = [0.10, 0.07, 0.045]; pine.geometry(new THREE.CylinderGeometry(0.1, 0.17, 1.6, 5, 1, true), I.makeTranslation(0, 0.8, 0), bark);
    [[1.55, 2.7, 2.2], [1.22, 2.4, 3.6], [0.85, 2.1, 5.0]].forEach(([r, h, y], n) => { const g = new THREE.ConeGeometry(r, h, 11, 2, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = 1 - (p.getY(i) / h + 0.5), k = 1 + 0.5 * (hash(i % 12 === 11 ? i - 11 : i, n, 3) - 0.5) * t; p.setXYZ(i, p.getX(i) * k, p.getY(i) - 0.5 * hash(i % 12 === 11 ? i - 11 : i, n, 4) * t, p.getZ(i) * k); } g.computeVertexNormals(); pine.geometry(g, new THREE.Matrix4().makeRotationY(n * 1.1).setPosition(0, y, 0), [1, 1, 1]); });
    round.geometry(new THREE.CylinderGeometry(0.13, 0.22, 2.4, 6, 1, true), I.makeTranslation(0, 1.2, 0), bark); [[0, 3.7, 0, 1.75], [1.0, 3.1, 0.4, 1.15], [-0.9, 3.2, -0.5, 1.2], [0.1, 4.7, 0.3, 1.15]].forEach(([x, y, z, r], n) => { const g = new THREE.IcosahedronGeometry(r, n ? 1 : 2), p = g.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.8 + 0.42 * noise(v.x * 1.9 + 9, v.y * 1.9 + v.z * 1.3 + 9, n)); p.setXYZ(i, v.x, v.y * 0.86, v.z); g.attributes.normal.setXYZ(i, ...v.set(v.x + x * 0.8, v.y + (y - 3.4) * 0.8, v.z + z * 0.8).normalize()); } round.geometry(g, new THREE.Matrix4().makeTranslation(x, y, z), [1, 1, 1]); });
    const kinds = [pine.build(), round.build()], lists = Array.from({ length: PARTS * 2 }, () => []), o = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), color = new THREE.Color();
    for (let i = 0; i < count; i++) for (let n = 0; n < 5; n++) {
      const r = hash(i, n, 31), side = (hash(i, n, 32) > 0.3 ? 1 : -1) * (9 + 120 * r * r), k = route.at(i); if (!free(i) || !free(i + 4) || !free(i - 4)) continue; if (route.zone[k * 3] > 0.3 && Math.abs(side) < 27) continue;
      const [x, y, z] = landAt(i, side), wood = fbm(x / 70, z / 70, 41, 2) + (Math.abs(side) < 12 ? -0.03 : 0); if (y < 3.2 || wood < 0.53 || hash(i, n, 33) > (wood - 0.5) * 7) continue; const kind = fbm(x / 120, z / 120, 51, 2) > 0.48 ? 0 : 1, size = (kind ? 0.95 : 1.15) + 0.9 * hash(i, n, 34);
      o.compose(v.set(x, y - 0.15, z), q.setFromAxisAngle(up, hash(i, n, 35) * 6.3), new THREE.Vector3(size, size * (0.9 + 0.35 * hash(i, n, 36)), size)); const g = hash(i, n, 37); lists[Math.floor(i / count * PARTS) * 2 + kind].push([o.clone(), kind ? [0.075 + 0.05 * g, 0.115 + 0.03 * g, 0.03] : [0.028 + 0.015 * g, 0.062 + 0.025 * g, 0.034]]); }
    lists.forEach((list, n) => { if (!list.length) return; const m = new THREE.InstancedMesh(kinds[n % 2], stuff, list.length); list.forEach(([mat, c], k) => { m.setMatrixAt(k, mat); m.setColorAt(k, color.setRGB(...c)); }); m.computeBoundingSphere(); scene.add(m); }); }
  // #endregion trees

  // #region water
  add(new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2), shader({ vert: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }', frag: `varying vec3 vP; void main() { vec3 v = vP - cameraPosition; float d = length(v); v /= d; vec2 p = vP.xz; float t = uTime;
    vec2 w = (texture2D(uNoise, p / 23.0 + vec2(t * 0.021, t * 0.013)).rg - 0.5) + (texture2D(uNoise, p.yx / 61.0 - vec2(t * 0.011, 0.0)).gr - 0.5) * 1.2 + (texture2D(uNoise, p / 310.0 + t * 0.002).rb - 0.5) * 1.4; float calm = 1.0 / (1.0 + d * 0.0035); vec3 n = normalize(vec3(w.x * 0.34 * calm, 1.0, w.y * 0.34 * calm)), r = reflect(v, n); r.y = abs(r.y); float f = 0.02 + 0.98 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
    vec3 c = mix(vec3(0.010, 0.060, 0.075), vec3(0.02, 0.13, 0.13), smoothstep(0.45, 0.7, texture2D(uNoise, p / 700.0).b)) * (uAmb * 1.6 + uSunCol * max(uSun.y, 0.0) * 0.5); c = mix(c, skyAt(r) * 0.9, f); float g = max(dot(normalize(vec3(r.x, r.y * 0.55, r.z)), normalize(vec3(uSun.x, uSun.y * 0.55, uSun.z))), 0.0); c += uSunCol * (pow(g, 700.0) * 5.0 + pow(g, 60.0) * 0.16); c += uAmb * smoothstep(0.80, 0.9, texture2D(uNoise, p / 37.0 + t * 0.012).g + w.x * 0.2) * calm * 0.8; gl_FragColor = vec4(far(c, vP), 1.0); }` }));
  // Low islands on the horizon.
  { const g = new THREE.BufferGeometry(), p = [], f = []; const n = 220; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, h = Math.max(-20, 420 * (fbm(i / 11, 3, 71, 4, 20) - 0.52)); for (const y of [-20, h]) p.push(Math.sin(a) * 3400, y, Math.cos(a) * 3400); if (i < n) f.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(f); add(g, shader({ side: THREE.DoubleSide, vert: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', frag: 'varying vec3 vP; void main() { vec3 h = normalize(vP - cameraPosition); gl_FragColor = vec4(mix(skyAt(h), uTop * 0.5 + uAmb * 0.16, 0.5 * exp(-uHaze * 700.0)), 1.0); }' })); }
  const boats = new Builder(); { const hull = [0.75, 0.74, 0.7]; boats.geometry(BOX, place(0, 0.3, 0, 1.6, 0.9, 6), hull); boats.quad([0, 1, -2.6], [0, 1, 1.2], [0, 9, -0.6], [0, 9, -0.6], [0.92, 0.9, 0.84]); boats.quad([0, 1, 1.5], [0, 1, 3], [0, 8, -0.4], [0, 8, -0.4], [0.75, 0.22, 0.14]); }
  const fleet = [0.6, 1.4, 2.9, 3.7, 4.05, 5.2].map((a, n) => { const m = new THREE.Mesh(boats.build(), stuff), r = 700 + 90 * hash(n, 3); m.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r); m.rotation.y = n * 1.7; m.scale.setScalar(1.5); scene.add(m); return m; });
  // #endregion water

  // #region sky
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({ depthWrite: false, uniforms: { uInverse: { value: new THREE.Matrix4() } }, vert: 'uniform mat4 uInverse; varying vec3 vD; void main() { vec4 q = uInverse * vec4(position.xy, 1.0, 1.0); vD = q.xyz / q.w - cameraPosition; gl_Position = vec4(position.xy, 1.0, 1.0); }', frag: `varying vec3 vD; float dots(vec3 q) { ivec3 i = ivec3(floor(q)); uint h = uint(i.x) * 374761393u + uint(i.y) * 668265263u + uint(i.z) * 1274126177u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; vec3 f = fract(q) - 0.5; return (h & 255u) < 5u ? smoothstep(0.22, 0.0, length(f)) * (0.3 + float((h >> 8) & 255u) / 255.0) : 0.0; }
    void main() { vec3 d = normalize(vD); vec3 c = skyAt(d); float up = max(d.y, 0.0), s = max(dot(d, uSun), 0.0), dark = uNight * uNight * (1.0 - uWet); c += vec3(0.9, 0.95, 1.1) * dots(d * 90.0) * dark * smoothstep(0.02, 0.3, up) * 1.6;
      float moon = step(0.5, uNight) * step(uSunCol.r, 0.5); c += moon * vec3(0.9, 0.93, 1.0) * smoothstep(0.99965, 0.99975, s) * 1.6 + (1.0 - moon) * uSunCol * smoothstep(0.99962, 0.99990, s) * 9.0 * (1.0 - uWet);
      vec2 p = d.xz / (up + 0.10); vec4 a = texture2D(uNoise, p * 0.055 + uTime * 0.0006), b = texture2D(uNoise, p * 0.017 - uTime * 0.0003 + 0.3), e = texture2D(uNoise, p * vec2(0.03, 0.11) + 0.6); float cover = mix(0.575, 0.30, uWet), cloud = smoothstep(cover, cover + 0.2, a.b * 0.45 + b.r * 0.55) * smoothstep(0.0, 0.10, up), thin = smoothstep(0.48, 0.8, e.r) * 0.4 * smoothstep(0.02, 0.2, up);
      vec3 edge = uSunCol * (0.10 + 0.55 * pow(s, 9.0)) + uAmb * 0.9, body = uAmb * 1.05 + uSunCol * 0.07; c = mix(c, uHor * 0.45 + edge * 0.75, thin * (1.0 - uWet)); c = mix(c, mix(edge * 1.35, body, smoothstep(0.2, 0.9, cloud + a.r * 0.4 - 0.2)), cloud * 0.92); gl_FragColor = vec4(c, 1.0); }` })); sky.frustumCulled = false; sky.renderOrder = 2; scene.add(sky);
  sky.onBeforeRender = (r, s, camera) => { sky.material.uniforms.uInverse.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert(); sky.material.uniformsNeedUpdate = true; };
  // #endregion sky

  // #region traffic
  const body = new Builder(); { const s = new THREE.Shape([[-2.05, 0.35], [-2.1, 0.62], [-1.95, 0.86], [-0.95, 0.98], [1.7, 1.02], [2.05, 0.92], [2.1, 0.5], [2.0, 0.3]].map((q) => new THREE.Vector2(...q))), t = new THREE.Shape([[-1.0, 0.95], [-0.25, 1.44], [0.95, 1.46], [1.75, 0.98]].map((q) => new THREE.Vector2(...q))), side = (shape, w, bevel) => new THREE.ExtrudeGeometry(shape, { depth: w - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -w / 2 + bevel).rotateY(-Math.PI / 2), I = new THREE.Matrix4();
    body.geometry(side(s, 1.82, 0.12), I, [1, 1, 1], 0, 0.9); body.geometry(side(t, 1.5, 0.16), I, [0.018, 0.02, 0.025], 0, 1.4); body.geometry(BOX, place(0, 1.49, -0.36, 1.1, 0.04, 1.05), [1, 1, 1], 0, 0.9); for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) body.geometry(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14).rotateZ(Math.PI / 2), place(x, 0.34, z, 1, 1, 1), [0.02, 0.02, 0.022]);
    for (const x of [-0.62, 0.62]) { body.geometry(BOX, place(x, 0.72, 2.12, 0.42, 0.12, 0.08), [0.95, 0.03, 0.02], 0.9); body.geometry(BOX, place(x, 0.66, -2.1, 0.4, 0.13, 0.08), [0.98, 0.95, 0.85], 1.3); } }
  const TRAFFIC = 9, cars = new THREE.InstancedMesh(body.build(), stuff, TRAFFIC); cars.frustumCulled = false; scene.add(cars);
  const others = Array.from({ length: TRAFFIC }, (_, n) => { const ahead = n < 3; cars.setColorAt(n, new THREE.Color().setRGB(...[[0.55, 0.05, 0.04], [0.62, 0.63, 0.65], [0.05, 0.10, 0.24], [0.70, 0.68, 0.62], [0.06, 0.16, 0.12], [0.72, 0.36, 0.05], [0.10, 0.10, 0.11], [0.30, 0.42, 0.55], [0.5, 0.5, 0.48]][n])); return { way: ahead ? 1 : -1, s: ahead ? 90 + n * 1000 : 220 + (n - 3) * 510, v: ahead ? 20 + n * 2.5 : 17 + 6 * hash(n, 9), side: ahead ? -1.95 : 1.95, gap: 999, now: 15, x: 0, y: 0, z: 0 }; });
  // #endregion traffic

  // #region glows
  const LIT = lamps.length, TOTAL = LIT + TRAFFIC * 2, gp = new Float32Array(TOTAL * 3), gc = new Float32Array(TOTAL * 4), glow = new THREE.BufferGeometry(); lamps.forEach((l, k) => { gp.set(l.slice(0, 3), k * 3); gc.set([l[4], l[5], l[6], l[3]], k * 4); }); glow.setAttribute('position', new THREE.BufferAttribute(gp, 3).setUsage(THREE.DynamicDrawUsage)); glow.setAttribute('tone', new THREE.BufferAttribute(gc, 4).setUsage(THREE.DynamicDrawUsage));
  const halo = new THREE.Points(glow, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTall: { value: 500 } }, vert: 'attribute vec4 tone; uniform float uTall; varying vec3 vC; void main() { vec4 q = viewMatrix * vec4(position, 1.0); vC = tone.rgb; q.xyz *= 1.0 - 0.35 / max(1.0, length(q.xyz)); gl_Position = projectionMatrix * q; gl_PointSize = min(220.0, tone.w * uTall / max(1.0, -q.z) + 3.0); }', frag: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0, k = max(0.0, 1.0 - d); gl_FragColor = vec4(vC * (k * k * 0.5 + pow(k, 7.0) * 3.0) * max(uNight, 0.12) * (1.0 + uWet * 0.6), 1.0); }' })); halo.frustumCulled = false; halo.renderOrder = 5; scene.add(halo);
  // #endregion glows

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3(), r = {};
  /** Move the other cars, the boats, the lighthouse and the lamps. `me` is how far along the road you are. */
  function update(dt, now, me) {
    uniforms.uTime.value = now; sweep.rotation.y = now * 0.7; fleet.forEach((b, n) => { b.position.y = Math.sin(now * 0.9 + n) * 0.25; b.rotation.z = Math.sin(now * 0.7 + n * 2) * 0.05; });
    const L = route.length, seen = ((x) => x - L * Math.round(x / L));
    others.forEach((c, n) => {
      const gapTo = seen(c.s - me.s); c.gap = gapTo; let want = c.v; if (c.way > 0 && gapTo < -2 && gapTo > -26) want = Math.min(want, me.v); // Someone behind you doesn't drive into you.
      c.now = (c.now ?? want) + clamp(want - (c.now ?? want), -9 * dt, 3 * dt); c.s += c.way * c.now * dt; if (c.way > 0 && Math.abs(gapTo) > 520) c.s = me.s + (gapTo > 0 ? -420 : 420);
      route.sample(c.s, c.side, r); Object.assign(c, { x: r.x, y: r.y, z: r.z }); e.set(Math.atan(r.slope) * c.way, Math.atan2(-r.hx * c.way, -r.hz * c.way), 0, 'YXZ'); cars.setMatrixAt(n, m.compose(p3.set(r.x, r.y + 0.02, r.z), q.setFromEuler(e), one));
      const near = Math.abs(gapTo) < 900; for (const s of [0, 1]) { const side = s ? 0.62 : -0.62, k = LIT + n * 2 + s; gp.set([r.x - r.hz * side - r.hx * 2.3, r.y + 0.74, r.z + r.hx * side - r.hz * 2.3], k * 3); if (c.way > 0) gc.set([1, 0.05, 0.03, near ? 0.9 : 0], k * 4); else gc.set([1, 0.93, 0.8, near ? 2.4 : 0], k * 4); }
    });
    cars.instanceMatrix.needsUpdate = true; glow.attributes.position.needsUpdate = true; glow.attributes.tone.needsUpdate = true;
  }
  return { scene, route, others, update, uniforms, halo };
}
