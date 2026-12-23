// The typewriter's metal, paint and rubber. A shader works out each part as a relief (how far every point stands out),
// lights it with one window, and the result is copied into plain 2D canvases. It runs once for each size, not in every frame.
import { ElementGL } from '/lib/element-gl.js';
import { SimGL } from '/lib/sim-gl.js';

// #region relief
const RELIEF = `
uniform vec2 uSize; uniform float uPart, uUnit, uLong, uPx;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// A rounded edge: d is the distance inside a shape, w is how wide the rounding is and h how high it goes.
float edge(float d, float w, float h) { float t = clamp(-d / w, 0.0, 1.0); return h * sqrt(max(0.0, 1.0 - (1.0 - t) * (1.0 - t))); }
const float PAINT = 1.0, CHROME = 2.0, DARK = 3.0, RUBBER = 4.0, PLATE = 5.0;

// The body. x is 0 in the middle and y is 0 at the top of the cover, in units that make it 384 wide.
float outline(vec2 p) { float k = smoothstep(0.0, 1.0, p.y / 330.0); return box(p - vec2(0, 200), vec2(mix(178.0, 191.0, k), 200.0), 38.0); }
float mouth(vec2 p) { vec2 q = p - vec2(0, -14); return max((length(q / vec2(1.0, 0.86)) - 100.0) * 0.9, -p.y - 60.0); }
float well(vec2 p) { return box(p - vec2(0, 209), vec2(184.5, 93.0), 20.0); }
float bodyAt(vec2 p, out float m) {
  m = PAINT; float o = outline(p); if (o > 0.0) { m = 0.0; return -30.0; }
  float h = edge(o, 26.0, 40.0) - p.x * p.x * 0.00035;
  h += 26.0 * (1.0 - smoothstep(92.0, 112.0, p.y));                                   // the cover stands higher than the keyboard
  // The two spools, under round lids with a slotted chrome screw in each.
  vec2 s = vec2(abs(p.x) - 139.0, p.y - 45.0); float r = length(s);
  h += edge(r - 37.0, 7.0, 7.0) - edge(r - 28.0, 3.0, 3.0) + edge(r - 24.0, 9.0, 4.0);
  if (r < 9.0) { h += edge(r - 9.0, 3.5, 5.0) - 3.0 * smoothstep(1.6, 0.9, abs(s.x * 0.8 + s.y * 0.6)); m = CHROME; }
  // The opening that the type comes up through, with a chrome lip.
  float a = mouth(p); if (abs(a - 1.5) < 3.0) { h += 3.5 * sqrt(max(0.0, 1.0 - pow(abs((a - 1.5) / 3.0), 2.0))); m = CHROME; } if (a < -1.0) { h -= 46.0 * smoothstep(-1.0, -5.0, a); m = DARK; }
  // A chrome strip under the cover, and the name plate.
  float t = box(p - vec2(0, 103), vec2(178.0, 2.4), 2.4); if (t < 0.0) { h += edge(t, 2.4, 4.0); m = CHROME; }
  // The well that the keys stand in.
  float k = well(p); if (abs(k - 1.2) < 1.8) { h += 2.2 * sqrt(max(0.0, 1.0 - pow(abs((k - 1.2) / 1.8), 2.0))); m = CHROME; } if (k < -0.6) { h -= 24.0 * smoothstep(-0.6, -5.0, k); m = DARK; }
  return h;
}
// The carriage. x is 0 at the left edge of the sheet, uLong is the width of the sheet, and y is 0 on the axis of the roller.
float carriageAt(vec2 p, out float m) {
  m = 0.0; float h = -30.0, x = min(p.x, uLong - p.x);
  float b = box(vec2(x - 400.0 + 14.0, p.y + 26.0), vec2(400.0, 38.0), 9.0); if (b < 0.0) { m = PAINT; h = edge(b, 9.0, 12.0); float g = box(vec2(x - 400.0 + 4.0, p.y + 51.0), vec2(400.0, 6.0), 2.0); if (g < 0.0) { m = CHROME; h += edge(g, 1.5, 1.5); } }
  if (x > -16.0 && abs(p.y) < 25.0) { m = RUBBER; h = 12.0 + sqrt(625.0 - p.y * p.y); }
  if (x > -23.0 && x < -13.0 && abs(p.y) < 29.0) { m = CHROME; h = 14.0 + sqrt(841.0 - p.y * p.y) - 3.0 * pow(abs(x + 18.0) / 5.0, 4.0); }
  float kn = box(vec2(x + 37.0, p.y), vec2(13.0, 23.0), 5.0); if (kn < 0.0) { m = DARK; float th = asin(clamp(p.y / 23.0, -1.0, 1.0)); h = 8.0 + sqrt(max(0.0, 529.0 - p.y * p.y)) - 6.0 + edge(kn, 5.0, 6.0) + 1.1 * smoothstep(-0.2, 0.5, cos(th * 22.0)) * smoothstep(11.0, 9.0, abs(x + 37.0)); }
  if (x > -52.0 && x < -49.0 && abs(p.y) < 19.0) { m = CHROME; h = 6.0 + sqrt(361.0 - p.y * p.y); }
  return h;
}
float at(vec2 p, out float m) { return uPart < 1.5 ? bodyAt(p, m) : carriageAt(p, m); }
float high(vec2 p) { float m; return at(p, m); }
// The room, as the metal sees it: a window at the top left, a pale wall and a dark desk.
vec3 room(vec3 r) {
  vec3 c = mix(vec3(0.62, 0.55, 0.47), vec3(0.95, 0.92, 0.86), smoothstep(0.1, -0.8, r.y)); c = mix(c, vec3(0.10, 0.060, 0.040), smoothstep(-0.02, 0.10, r.y)); c = mix(c, vec3(0.42, 0.27, 0.17), smoothstep(0.35, 0.95, r.y));
  vec2 w = r.xy - vec2(-0.46, -0.50); w = mat2(0.96, 0.28, -0.28, 0.96) * w; float pane = smoothstep(0.02, -0.02, max(abs(w.x) - 0.26, abs(w.y) - 0.22)) * smoothstep(0.012, 0.030, abs(w.x)) * smoothstep(0.012, 0.030, abs(w.y)); return c + pane * vec3(3.2, 3.1, 2.8);
}
void main() {
  if (uPart < 0.5) {
    // The wall, with light from the window on it, and the desk. y is 0 at the back edge of the desk.
    vec2 p = vUv * uSize, c = p - vec2(uSize.x * 0.5, uSize.y * 0.76); vec3 col;
    vec2 w = mat2(0.97, 0.24, -0.30, 0.95) * (p - vec2(uSize.x * 0.42, uSize.y * 0.25)); float soft = 14.0, pane = smoothstep(soft, -soft, abs(w.x) - 190.0) * smoothstep(soft, -soft, abs(w.y) - 150.0) * smoothstep(3.0, 13.0, abs(w.x + 20.0)) * smoothstep(3.0, 13.0, abs(w.y - 20.0));
    float leaf = 0.0; for (int i = 0; i < 9; i++) { float f = float(i); vec2 q = w - vec2(-200.0 + 52.0 * f + 30.0 * hash(vec2(f, 1.0)), -150.0 + 170.0 * hash(vec2(f, 2.0))); float a = hash(vec2(f, 3.0)) * 3.0; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; leaf = max(leaf, smoothstep(1.35, 0.55, length(q / vec2(46.0, 13.0)))); }
    col = vec3(0.335, 0.375, 0.365) * (0.80 + 0.10 * noise(p * 0.02) + 0.05 * noise(p * 0.5)) * (1.0 - 0.45 * length(vUv - vec2(0.35, 0.3))) + vec3(0.50, 0.40, 0.25) * pane * (1.0 - 0.62 * leaf) * 0.72;
    if (c.y > 0.0) { float z = 60.0 / (c.y + 36.0); vec2 g = vec2(c.x * z * 0.02, z * 9.0); float ring = noise(vec2(g.x * 0.5, g.y * 5.0) + noise(g * vec2(0.4, 1.0)) * 3.0), fine = noise(vec2(g.x * 1.6, g.y * 60.0)); col = mix(vec3(0.26, 0.135, 0.065), vec3(0.48, 0.28, 0.14), ring * 0.75 + fine * 0.25) * (0.55 + 0.45 * smoothstep(200.0, 0.0, abs(c.x + 60.0))); col *= 1.0 - 0.65 * smoothstep(290.0, 190.0, abs(c.x)) * smoothstep(-8.0, 20.0, c.y); }
    else col *= 1.0 - 0.45 * smoothstep(-26.0, 0.0, c.y);
    outColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1); return;
  }
  vec2 org = uPart < 1.5 ? vec2(uSize.x * 0.5, 0.0) : vec2(90.0, 80.0) * uUnit; vec4 sum = vec4(0);
  for (int k = 0; k < 4; k++) {
    vec2 j = vec2(k == 0 || k == 3 ? -0.25 : 0.25, k < 2 ? -0.25 : 0.25) * uPx; vec2 p = (vUv * uSize + j - org) / uUnit; float m, h = at(p, m); if (m < 0.5) continue;
    float e = 0.55; vec3 n = normalize(vec3(high(p - vec2(e, 0)) - high(p + vec2(e, 0)), high(p - vec2(0, e)) - high(p + vec2(0, e)), 2.0 * e));
    // Shadow: walk towards the window and see if anything is in the way. Then how closed in the place is.
    vec3 L = normalize(vec3(-0.50, -0.66, 0.72)); float lit = 1.0; for (int i = 1; i <= 16; i++) { float t = float(i) * float(i) * 0.24 + 0.8; lit = min(lit, 1.0 - clamp((high(p + L.xy * t) - h - L.z * t) / (1.2 + t * 0.10), 0.0, 1.0)); }
    float open = 0.0; for (int i = 0; i < 8; i++) { float a = float(i) * 0.785 + 0.3; vec2 d = vec2(cos(a), sin(a)); open += clamp((high(p + d * 5.0) - h) / 9.0, 0.0, 1.0) + clamp((high(p + d * 13.0) - h) / 22.0, 0.0, 1.0); } open = 1.0 - open / 16.0 * 0.85;
    float peel = noise(p * 0.45) - 0.5; vec3 v = n; if (m == PAINT) v = normalize(n + vec3(peel, noise(p * 0.45 + 9.0) - 0.5, 0.0) * 0.022); vec3 r = 2.0 * v.z * v - vec3(0, 0, 1); float diff = max(dot(n, L), 0.0) * lit, fres = pow(abs(1.0 - v.z), 4.0); vec3 env = room(r), col;
    if (m == PAINT) { vec3 base = mix(vec3(0.055, 0.285, 0.270), vec3(0.030, 0.190, 0.190), clamp(p.y / 330.0, 0.0, 1.0)); col = base * (0.42 * open + 1.25 * diff * vec3(1.06, 1.0, 0.92)) + env * (0.055 + 0.55 * fres) * (0.35 + 0.65 * lit) * open; }
    else if (m == CHROME) { col = env * vec3(0.80, 0.82, 0.86) * (0.35 + 0.65 * open) * (0.62 + 0.38 * lit) + 0.05; if (uPart > 1.5 && p.y < -40.0) { float x = min(p.x, uLong - p.x), t = mod(p.x, 10.4); col = mix(vec3(0.80, 0.78, 0.72) * (0.55 + 0.45 * lit), vec3(0.08), smoothstep(0.75, 0.35, min(t, 10.4 - t)) * step(p.y, mod(floor(p.x / 10.4 + 0.5), 5.0) < 0.5 ? -46.0 : -50.0) * step(0.0, x)); } }
    else if (m == RUBBER) col = vec3(0.060, 0.058, 0.060) * (0.35 + 1.5 * diff) * (0.92 + 0.16 * noise(p * vec2(0.6, 4.0))) + env * (0.018 + 0.10 * fres);
    else col = vec3(0.040, 0.046, 0.046) * (0.35 * open + 1.2 * diff) * (0.75 + 0.5 * noise(p * 1.7)) + env * (0.012 + 0.10 * fres) * open;
    if (uPart < 1.5) col *= mix(0.30, 1.0, smoothstep(-2.0, 30.0, p.y + 0.10 * abs(p.x) * 0.2));      // under the carriage
    col = col / (1.0 + max(col - 0.75, 0.0) * 0.8); sum += vec4(min(col, 1.0), 1.0) * 0.25;
  }
  outColor = vec4(pow(sum.rgb / max(sum.a, 1e-4), vec3(0.80)) * sum.a, sum.a);
}`;
// #endregion relief

/**
 * Make the pictures for one size. W and H are the stage in CSS pixels, unit is the size of one unit of the machine, long is the
 * width of the sheet in units, and dpr is canvas pixels for each CSS pixel. Returns null when there's no WebGL.
 */
export function bake({ W, H, unit, long, dpr }) {
  const gpu = document.createElement('canvas');
  try {
    const stage = new ElementGL(gpu, { fragment: '#version 300 es\nprecision mediump float; uniform sampler2D uTex; in vec2 vUv; out vec4 outColor; void main() { outColor = texture(uTex, vUv); }' }), sim = new SimGL(stage.gl), look = sim.program(RELIEF);
    const part = (n, w, h, scale) => {
      const px = [Math.ceil(w * scale), Math.ceil(h * scale)]; gpu.width = px[0]; gpu.height = px[1];
      sim.run(look, null, { uPart: n, uSize: [px[0] / scale, px[1] / scale], uUnit: unit, uLong: long, uPx: 1 / scale });
      const c = document.createElement('canvas'); c.width = px[0]; c.height = px[1]; c.getContext('2d').drawImage(gpu, 0, 0); return { c, w: px[0] / scale, h: px[1] / scale };
    };
    const sharp = Math.min(dpr, 2.2);
    return { wall: part(0, W, H, Math.min(dpr, 1)), body: part(1, 388 * unit, 380 * unit, sharp), carriage: part(2, (long + 180) * unit, 125 * unit, Math.min(sharp, 1.8)) };
  } catch (e) { window.__gfx?.report?.('typewriter-art', String(e.message), {}); console.warn('The machine is drawn plainly:', e.message); return null; } finally { window.__gfx?.retire?.(gpu); }
}
