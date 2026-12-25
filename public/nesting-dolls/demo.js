// Russian dolls made of nested <details>. Every summary is painted on a doll's apron, and opening one shows the next doll inside.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('dolls'), page = $('page'), all = [...page.querySelectorAll('details')], labels = [...all.map((d) => d.querySelector('summary')), $('last')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FIT = 0.72, SEAM = 0.47, BIG = 312, FIRST = 440, REST = 22;      // the next doll's size, where a doll comes apart, how tall the one in the middle is, how tall when it's alone, and seconds until it rests

// #region nest
/** How many are open, counting from the outside. One that's open inside a shut one doesn't count, because you can't see it. */
export const depth = (list) => { const i = list.findIndex((d) => !d.open); return i < 0 ? list.length : i; };
/** Where the dolls are when the camera's at `cam`. 2.5 is halfway from the third doll to the fourth. Each one: its size, the y of its foot, and how far open it is. */
export function places(cam, count, foot) {
  const k = Math.min(count - 1, Math.floor(cam)), f = cam - k, out = [], open = (i) => Math.max(0, Math.min(1, cam - i)), up = (o) => 0.05 + (SEAM - 0.02) * ease((o - 0.42) / 0.58); let size = 1, y = 0;
  for (let i = 0; i < count; i++) { out.push({ size, y, open: i < count - 1 ? open(i) : 0 }); y -= size * up(open(i)); size *= FIT; }
  // Now move and zoom so that the one you're looking at is in the middle.
  const a = out[k], b = out[Math.min(count - 1, k + 1)], tall = FIRST + (BIG - FIRST) * ease(cam), zoom = tall / (a.size * (b.size / a.size) ** f), at = a.y + (b.y - a.y) * f, low = foot + (1 - ease(cam)) * 96;
  return out.map((d) => ({ size: d.size * zoom, y: low + (d.y - at) * zoom, open: d.open }));
}
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// #endregion nest

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region paint
// v goes from 0 at a doll's foot to 1 at the top of her head, and everything's measured in doll heights.
const PAINT = `
const float TILT = 0.13, SEAM = ${SEAM}; float sq(float x) { return x * x; }
float wide(float v) { float b = 0.335 * sqrt(max(0.0, 1.0 - sq((v - 0.29) / 0.42))), h = 0.225 * sqrt(max(0.0, 1.0 - sq((v - 0.775) / 0.225))); float k = 0.055, d = max(k - abs(b - h), 0.0) / k; return max(b, h) + d * d * k * 0.25 * step(0.004, max(b, h)); }
float dab(vec2 p, vec2 r) { return length(p / r) - 1.0; }
vec3 cape(int i) { return i == 0 ? vec3(0.10, 0.09, 0.32) : i == 1 ? vec3(0.42, 0.10, 0.45) : i == 2 ? vec3(0.93, 0.49, 0.06) : i == 3 ? vec3(0.04, 0.40, 0.52) : i == 4 ? vec3(0.76, 0.10, 0.12) : i == 5 ? vec3(0.95, 0.68, 0.10) : i == 6 ? vec3(0.86, 0.22, 0.42) : vec3(0.10, 0.46, 0.30); }
vec3 dress(int i) { return i == 0 ? vec3(0.19, 0.18, 0.55) : i == 1 ? vec3(0.75, 0.20, 0.52) : i == 2 ? vec3(0.80, 0.16, 0.08) : i == 3 ? vec3(0.09, 0.56, 0.42) : i == 4 ? vec3(0.08, 0.24, 0.42) : i == 5 ? vec3(0.82, 0.24, 0.12) : i == 6 ? vec3(0.30, 0.18, 0.44) : vec3(0.93, 0.62, 0.12); }
const vec3 GOLD = vec3(0.98, 0.73, 0.26), CREAM = vec3(0.99, 0.95, 0.86);
void rose(inout vec3 c, vec2 q, float r, vec3 tone) { float l = length(q), a = atan(q.y, q.x), e = 0.006; c = mix(c, tone, smoothstep(e, -e, l - r * (0.88 + 0.12 * cos(a * 5.0)))); c = mix(c, mix(tone, vec3(1), 0.5), smoothstep(e, -e, abs(l - r * (0.56 + 0.10 * cos(a * 5.0 + 1.0))) - r * 0.07)); c = mix(c, GOLD, smoothstep(e, -e, l - r * 0.24)); }
void leaf(inout vec3 c, vec2 q, float a, float r) { q = vec2(q.x * cos(a) + q.y * sin(a), -q.x * sin(a) + q.y * cos(a)) - vec2(r, 0); float w = r * 0.42 * (1.0 - sq(q.x / r)); c = mix(c, vec3(0.20, 0.50, 0.24), smoothstep(0.004, -0.004, max(abs(q.y) - w, abs(q.x) - r))); c = mix(c, vec3(0.62, 0.78, 0.32), smoothstep(0.004, -0.002, max(abs(q.y) - 0.0015, abs(q.x) - r * 0.8))); }
/** The paint at one place on a doll. u is how far round she is, and q is the same place seen from the front. shine says how much gold is there. */
vec3 paint(float u, float v, vec2 q, int i, float wink, vec2 look, vec4 label, out float shine) {
  vec3 c = dress(i), s = cape(i); shine = 0.0; float e = 0.0035;
  // The dress has little sprigs on it, all the way round, and the cape has dots.
  vec2 g = vec2(u * 0.335 / 0.075, v / 0.075); float row = floor(g.y); g.x += 0.5 * mod(row, 2.0); vec2 f = (fract(g) - 0.5) * 0.075; if (v < 0.47) { c = mix(c, mix(c, vec3(1), 0.55), smoothstep(e, -e, length(f) - 0.007)); c = mix(c, GOLD, smoothstep(e, -e, abs(length(f) - 0.015) - 0.0015) * 0.6); }
  float edge = 0.505 - 0.05 * cos(u * 2.0) - 0.05 * exp(-u * u * 7.0); if (v > edge) { c = s; vec2 h = vec2(u * 0.225 / 0.052, v / 0.052); h.x += 0.5 * mod(floor(h.y), 2.0); vec2 o = (fract(h) - 0.5) * 0.052; c = mix(c, mix(s, CREAM, 0.85), smoothstep(e, -e, length(o) - 0.0085)); }
  float line = abs(v - edge) - 0.006; c = mix(c, GOLD, smoothstep(e, -e, line)); shine = max(shine, smoothstep(e, -e, line)); float lace = abs(v - edge + 0.020 + 0.006 * cos(u * 40.0)) - 0.0022; c = mix(c, CREAM, smoothstep(e, -e, lace));
  // The foot, and the seam where she comes apart.
  c = mix(c, s, smoothstep(0.052, 0.046, v)); float ring = min(abs(v - 0.055) - 0.005, abs(v - 0.028) - 0.0025); c = mix(c, GOLD, smoothstep(e, -e, ring)); shine = max(shine, smoothstep(e, -e, ring)); c *= 1.0 - 0.55 * smoothstep(0.0035, 0.0010, abs(v - SEAM));
  if (cos(u) > 0.0) {
    // The apron has the words on it, with flowers round the edge.
    vec2 a = q - vec2(0, 0.262); float ap = length(a / vec2(0.228, 0.165)) - 1.0; c = mix(c, CREAM * (0.97 + 0.03 * noise(q * 90.0)), smoothstep(0.012, -0.012, ap)); float hem = abs(ap) * 0.18 - 0.004; c = mix(c, GOLD, smoothstep(e, -e, hem)); shine = max(shine, smoothstep(e, -e, hem));
    if (ap > -0.35 && ap < 0.45) for (int k = 0; k < 10; k++) { float t = (float(k) + 0.5) * 0.6283; vec2 at = vec2(cos(t), sin(t)) * vec2(0.246, 0.180); if (at.y > 0.165) continue; vec2 o = a - at; if (dot(o, o) > 0.004) continue; leaf(c, o, t + 1.1, 0.020); leaf(c, o, t - 1.1, 0.020); rose(c, o, 0.021, k % 2 == 0 ? vec3(0.90, 0.16, 0.22) : mix(s, vec3(1), 0.25)); }
    vec2 w = (a / vec2(0.40, 0.21) + 0.5); w.y = 1.0 - w.y; if (w.x > 0.0 && w.x < 1.0 && w.y > 0.0 && w.y < 1.0) { vec4 t = texture(uPage, mix(label.xy, label.zw, w)); c = c * (1.0 - t.a) + t.rgb; }
    // Her face.
    vec2 p = q - vec2(0, 0.775); float face = dab(p, vec2(0.148, 0.152)); vec3 skin = mix(vec3(1.0, 0.83, 0.70), vec3(0.96, 0.70, 0.55), smoothstep(0.02, 0.16, length(p - vec2(0, 0.02)))); if (face < 0.12) {
      c = mix(c, GOLD, smoothstep(0.02, -0.02, abs(face - 0.045) - 0.035)); shine = max(shine, smoothstep(0.02, -0.02, abs(face - 0.045) - 0.035)); vec3 d = skin; float b = abs(p.x); d = mix(d, vec3(0.95, 0.36, 0.33), 0.62 * smoothstep(0.040, 0.008, length(p - vec2(sign(p.x) * 0.082, -0.038))));
      vec3 hair = mix(vec3(0.22, 0.10, 0.05), vec3(0.46, 0.24, 0.10), 0.5 + 0.5 * sin(p.x * 210.0 + p.y * 160.0 * sign(p.x))); float part = 0.066 + 0.075 * (1.0 - exp(-b * 9.0)) - 0.20 * smoothstep(0.075, 0.16, b); d = mix(d, hair, smoothstep(-0.003, 0.003, p.y - 0.118 + part * 0.62 + smoothstep(0.05, 0.15, b) * 0.09));
      vec2 eye = vec2(b - 0.053, p.y - 0.006); float lid = 0.021 * wink * (1.0 - sq(eye.x / 0.027)), in1 = max(abs(eye.y) - lid, abs(eye.x) - 0.027); d = mix(d, vec3(1), smoothstep(0.003, -0.002, in1)); vec2 pu = vec2(p.x - sign(p.x) * 0.053, p.y - 0.006) - look * vec2(0.010, 0.007); d = mix(d, mix(s, vec3(0.10, 0.20, 0.30), 0.45), smoothstep(0.003, -0.002, max(in1, length(pu) - 0.0155))); d = mix(d, vec3(0.03), smoothstep(0.003, -0.002, max(in1, length(pu) - 0.0082))); d = mix(d, vec3(1), smoothstep(0.003, -0.001, max(in1, length(pu - vec2(-0.005, 0.006)) - 0.0036)));
      float lash = max(abs(eye.y - lid - 0.0015) - 0.0032, abs(eye.x - 0.002) - 0.030); d = mix(d, vec3(0.13, 0.06, 0.05), smoothstep(0.002, -0.002, lash)); for (int k = 0; k < 3; k++) { vec2 o = eye - vec2(0.018 + float(k) * 0.006, lid * 0.5 + 0.006); float t = dot(o, normalize(vec2(0.7, 0.8))), n = abs(dot(o, normalize(vec2(0.8, -0.7)))); d = mix(d, vec3(0.13, 0.06, 0.05), smoothstep(0.0022, 0.0002, n) * step(0.0, t) * step(t, 0.013)); }
      float brow = abs(p.y - 0.047 - 0.010 * (1.0 - sq((b - 0.053) / 0.035))) - 0.0030; d = mix(d, vec3(0.30, 0.15, 0.08), smoothstep(0.002, -0.002, max(brow, abs(b - 0.053) - 0.032))); d = mix(d, vec3(0.80, 0.48, 0.38), smoothstep(0.003, -0.001, abs(length(p - vec2(0, -0.026)) - 0.010) - 0.0014) * step(p.y, -0.028));
      vec2 m = p - vec2(0, -0.062); float lip = max(abs(m.y + 0.10 * abs(m.x) * 0.0 - 3.2 * m.x * m.x * 1.4) - 0.0095 * (1.0 - sq(m.x / 0.027)) - 0.0015 * cos(m.x * 160.0), abs(m.x) - 0.027); d = mix(d, vec3(0.84, 0.08, 0.13), smoothstep(0.002, -0.002, lip)); d = mix(d, vec3(0.50, 0.03, 0.08), smoothstep(0.0020, 0.0004, abs(m.y - 4.5 * m.x * m.x)) * step(abs(m.x), 0.024)); c = mix(c, d, smoothstep(0.012, -0.012, face)); }
    vec2 bow = q - vec2(0, 0.592); for (int k = 0; k < 2; k++) { float x = k == 0 ? 1.0 : -1.0; leaf(c, bow, x > 0.0 ? -0.35 : 3.49, 0.026); } rose(c, bow, 0.030, vec3(0.92, 0.18, 0.24));
  }
  return c;
}`;
// #endregion paint

// #region dolls
const DOLLS = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize; uniform vec4 uDoll[4], uLabel[4], uMore[4]; uniform float uFirst, uWink, uCam, uFloor; uniform vec2 uLook;
${PAINT}
vec3 lamp(vec3 c, vec3 n, float shine) {
  vec3 l = normalize(vec3(-0.45, 0.62, 0.65)); float d = max(dot(n, l), 0.0); vec3 r = reflect(vec3(0, 0, -1), n); c *= 0.36 + 0.78 * d + 0.14 * n.y; c += c * vec3(1.0, 0.65, 0.4) * smoothstep(0.35, 1.0, n.x) * 0.35;
  // Lacquer shows a tall window with four panes, and a softer one on the other side.
  vec2 w = (r.xy - vec2(-0.62, 0.42)) / vec2(0.145, 0.34); float pane = smoothstep(1.0, 0.86, max(abs(w.x), abs(w.y))) * smoothstep(0.03, 0.12, abs(w.x)) * smoothstep(0.02, 0.06, abs(w.y)); c += vec3(1.0, 0.98, 0.94) * pane * 0.62; vec2 o = (r.xy - vec2(0.80, 0.16)) / vec2(0.07, 0.42); c += vec3(0.75, 0.85, 1.0) * smoothstep(1.0, 0.5, max(abs(o.x), abs(o.y))) * 0.22; float edge = 1.0 - n.z; c += vec3(1.0, 0.92, 0.85) * edge * edge * edge * 0.22;
  return c + shine * vec3(1.0, 0.75, 0.35) * (0.55 * pow(max(dot(r, l), 0.0), 5.0) - 0.05);
}
// One doll, or half of one. part: 0 all of her, 1 the top, 2 the bottom. p is in doll heights from the middle of her foot.
vec4 doll(vec2 p, int part, int k, float turn, float px) {
  float v = p.y, r = wide(clamp(v, 0.0, 1.0)); if (abs(p.x) > 0.40 || v < -0.1 || v > 1.03) return vec4(0); float a = 1.0, x = p.x;
  // Seen a little from above, so every ring round her is an ellipse. Follow that down to find which ring this is.
  for (int i = 0; i < 3; i++) { r = wide(clamp(v, 0.0, 1.0)); float z = sqrt(max(0.0, 1.0 - sq(min(1.0, abs(x) / max(r, 1e-3))))); v = p.y + TILT * r * z * smoothstep(1.0, 0.80, p.y); }
  r = wide(clamp(v, 0.0, 1.0)); a *= smoothstep(px, -px, abs(x) - r) * smoothstep(-px, px, v) * smoothstep(1.0 + px, 1.0 - px, v); if (part == 1) a *= smoothstep(SEAM - px, SEAM + px, v); if (part == 2) a *= smoothstep(SEAM + px, SEAM - px, v); if (a <= 0.0) return vec4(0);
  float s = clamp(x / max(r, 1e-3), -1.0, 1.0), z = sqrt(max(0.0, 1.0 - s * s)), u = asin(s), slope = (wide(min(v + 0.01, 0.999)) - wide(max(v - 0.01, 0.0))) / 0.02; vec3 n = normalize(vec3(s, -slope * 0.9, z)); u += turn; u = mod(u + 3.14159, 6.28318) - 3.14159; int id = int(uMore[k].x + 0.5); float shine; vec3 c = paint(u, v, vec2(sin(u) * r, v), id, uMore[k].z, uLook, uLabel[k], shine);
  c = lamp(c, n, shine); c *= mix(0.55, 1.0, smoothstep(0.0, 0.14, v)); return vec4(c, a);
}
// The hole you see when a half's off: a rim of bare wood, and the dark inside.
vec4 hole(vec2 p, float px) { float r = wide(SEAM); vec2 q = vec2(p.x, p.y - SEAM) / vec2(r, r * TILT); float l = length(q), a = smoothstep(1.0 + px * 6.0, 1.0 - px * 6.0, l); vec3 wood = mix(vec3(0.93, 0.74, 0.48), vec3(0.80, 0.58, 0.34), noise(vec2(atan(q.y, q.x) * 9.0, l * 60.0))); vec3 c = mix(wood, mix(vec3(0.30, 0.17, 0.09), vec3(0.62, 0.42, 0.24), clamp(q.y * 0.5 + 0.5, 0.0, 1.0)), smoothstep(0.92, 0.89, l)); return vec4(c, a); }
void behind(inout vec4 c, vec4 t) { c += vec4(t.rgb, 1) * t.a * (1.0 - c.a); }
float soft(float a, float b, float x) { x = clamp((x - a) / (b - a), 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
vec2 lid(vec2 p, float o, float gone, out float turn) { float up = soft(0.06, 0.46, o), away = soft(0.42, 1.0, o); turn = 1.1 * soft(0.0, 0.14, o) * (1.0 - soft(0.30, 0.80, o)); p -= vec2(-0.36 * away - 0.7 * gone, 0.70 * up - 0.12 * away + 0.1 * gone); vec2 at = vec2(0, 0.74); p -= at; float a = -0.42 * away; p = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); return p + at; }
void main() {
  // From the front to the back, and it stops as soon as something solid's in the way: the bottom halves, the doll that's still
  // shut, then the holes and the lids that have gone behind. The wall's last.
  vec2 p = vUv * uSize; vec4 got = vec4(0); int last = 0; float turn; for (int k = 0; k < 4; k++) { if (uDoll[k].x <= 0.0) break; last = k; if (uDoll[k].z <= 0.0) break; }
  for (int k = 0; k <= last && got.a < 0.99; k++) { vec4 d = uDoll[k]; if (d.z <= 0.0) continue; vec2 q = vec2(p.x - d.w, d.y - p.y) / d.x; float px = 0.6 / d.x; behind(got, doll(q, 2, k, -0.35 * soft(0.0, 0.14, d.z) * (1.0 - soft(0.3, 0.8, d.z)), px)); if (d.z < 0.46) behind(got, doll(lid(q, d.z, uMore[k].w, turn), 1, k, turn, px)); }
  for (int k = last; k >= 0 && got.a < 0.99; k--) { vec4 d = uDoll[k]; vec2 q = vec2(p.x - d.w, d.y - p.y) / d.x; float px = 0.6 / d.x; if (d.z <= 0.0) { behind(got, doll(q, 0, k, uMore[k].y, px)); continue; } behind(got, hole(q, px)); if (d.z >= 0.46) { vec2 w = lid(q, d.z, uMore[k].w, turn); behind(got, doll(w, 1, k, turn, px)); } }
  vec3 c = vec3(0); if (got.a < 0.99) {
  float t = clamp(uCam / 7.0, 0.0, 1.0); vec3 top = mix(vec3(0.16, 0.11, 0.30), vec3(0.98, 0.80, 0.62), smoothstep(0.0, 0.62, t)), low = mix(vec3(0.34, 0.16, 0.36), vec3(0.92, 0.55, 0.42), smoothstep(0.0, 0.62, t)); vec2 m = vUv - vec2(0.38, 0.34); c = mix(top, low, vUv.y) * (1.16 - 0.75 * dot(m, m));
  // Wallpaper, printed with the same flowers. It gets bigger as you go in.
  float z = exp2(fract(uCam * 0.4739)) * 0.010; for (int k = 0; k < 2; k++) { float s = z * (k == 0 ? 1.0 : 0.5), fade = k == 0 ? 1.0 - fract(uCam * 0.4739) : fract(uCam * 0.4739); vec2 g = (p - vec2(uSize.x * 0.5, 300.0)) / 100.0 * (0.01 / s) * 1.6; g = vec2(g.x + 0.5 * mod(floor(g.y), 2.0), g.y); vec2 f = fract(g) - 0.5; float a = atan(f.y, f.x), l = length(f); c *= 1.0 + 0.085 * fade * (smoothstep(0.03, 0.0, l - 0.17 - 0.08 * cos(a * 6.0)) - 0.7 * smoothstep(0.02, 0.0, l - 0.07)); }
  if (p.y > uFloor) { float d = (p.y - uFloor) / 120.0; vec3 wood = mix(vec3(0.44, 0.23, 0.13), vec3(0.62, 0.36, 0.20), noise(vec2(p.x * 0.02, p.y * 0.4)) * 0.6 + 0.4 * noise(vec2(p.x * 0.05, p.y * 1.3))); c = wood * (1.05 - 0.45 * d); c *= 1.0 - 0.6 * smoothstep(1.0, 0.3, length((p - vec2(uSize.x * 0.5 + 12.0, uDoll[0].y)) / vec2(uDoll[0].x * 0.42, uDoll[0].x * 0.07))); }
  }
  c = got.rgb + c * (1.0 - got.a);
  // The buttons for the ones you've gone past are along the top.
  if (p.y < 54.0) { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; }
  outColor = vec4(c / (1.0 + max(c - 0.86, 0.0) * 0.5) + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion dolls

// #region run
let cam = depth(all), speed = 0, calm = 0, wink = 1, next = 2.4, look = [0, 0], see = [0, 0], shake = 0, rects = [], stirred = true;
/** Every summary's a big box over its doll, so you can press her anywhere. The ones you've gone past are small buttons at the top. */
function dress() { const k = depth(all); labels.forEach((l, i) => { l.dataset.at = i === k ? 'now' : i === k - 1 ? 'bowl' : i < k ? 'past' : 'inside'; l.style.setProperty('--i', i); l.dataset.n = i + 1; }); if (canvas.isConnected) $('status').textContent = k ? `${k} open. ${k === all.length ? 'An atom\'s the last one, and she doesn\'t open.' : ''}` : ''; }
const scene = pageScene(canvas, page, {
  name: 'nesting-dolls', status: null, onPlain: (note) => { $('status').textContent = note; },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2), dolls: sim.program(DOLLS) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.dolls.p); }; rects = []; return k; },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, want = depth(all); calm += dt; if (changed || !rects.length) { const c = canvas.getBoundingClientRect(); rects = labels.map((l, i) => { const b = l.firstElementChild.getBoundingClientRect(); return b.width ? [(b.left - c.left) / W, (b.top - c.top) / H, (b.right - c.left) / W, (b.bottom - c.top) / H] : rects[i] ?? [0, 0, 0, 0]; }); }
    // The camera's on a spring, and everything else follows from where it is. So shutting one is the same film backwards.
    if (still) cam = want; else { let t = Math.min(dt, 0.1); while (t > 0) { const h = Math.min(t, 1 / 120), pull = Math.max(-1, Math.min(1, want - cam)); speed += (pull * 16 - speed * 6.2) * h; cam += speed * h; t -= h; } if (Math.abs(want - cam) < 0.0008 && Math.abs(speed) < 0.004) { cam = want; speed = 0; } cam = Math.max(0, Math.min(all.length, cam)); }
    if (!still) { next -= dt; wink = next < 0.14 ? Math.abs(next - 0.07) / 0.07 : 1; if (next <= 0) { next = 2 + 3 * ((calm * 7.13) % 1); wink = 1; } } const e = still ? 1 : 1 - Math.exp(-dt * 9); see = see.map((v, i) => v + (look[i] - v) * e); shake = still ? 0 : shake * Math.exp(-dt * 3); if (shake < 0.01) shake = 0;
    const list = places(cam, labels.length, 402), low = Math.max(0, Math.floor(cam) - 2), four = (f) => ({ size: 4, list: Array.from({ length: 4 }, (_, i) => f(low + i)).flat() }), bob = still ? 0 : Math.sin(calm * 1.5), nod = Math.min(1, Math.max(0, cam));
    const doll = (i) => { const d = list[i]; if (!d) return [0, 0, 0, 0]; const inner = Math.max(0, 1 - Math.abs(i - cam) * 1.4) * nod; return [d.size, d.y - (3 + 2.6 * bob) * inner, d.open, W / 2 + (i === labels.length - 1 ? Math.sin(calm * 38) * 9 * shake : 0)]; };
    k.finish.run(k.dolls, { uPage: tex, uSize: [W, H], uDoll: four(doll), uLabel: four((i) => rects[i] ?? [0, 0, 0, 0]), uMore: four((i) => [i, i === Math.round(cam) ? (still ? 0 : 0.05 * Math.sin(calm * 0.9)) : 0, wink, ease(cam - i - 1)]), uFirst: low, uWink: wink, uCam: cam, uFloor: list[0].y - 14, uLook: see }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || cam !== want || shake > 0 || !still && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = Math.min(calm, 0.001); stirred = true; scene.wake(); };
for (const d of all) d.addEventListener('toggle', () => { dress(); wake(); });
$('last').addEventListener('click', () => { shake = 1; navigator.userActivation?.hasBeenActive && navigator.vibrate?.(20); wake(); });
// They look at your finger.
addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 0.75; if (Math.abs(x) > 1.4 || Math.abs(y) > 1.6) return; look = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, -y))]; wake(); }, { passive: true });
page.addEventListener('focusin', wake); page.addEventListener('focusout', wake); dress();
// #endregion hand
window.__dolls = { get frames() { return scene.frames; }, get cam() { return cam; }, get open() { return depth(all); }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const nest = (n) => { const box = document.createElement('div'); let at = box; const list = []; for (let i = 0; i < n; i++) { const d = document.createElement('details'); d.append(Object.assign(document.createElement('summary'), { textContent: String(i) })); at.append(d); at = d; list.push(d); } return list; };
const tests = [
  { name: 'Only the ones you can see count', expect: 'pass', why: 'Nest five details elements that aren\'t on the page, open the first, second and fourth, and count from the outside. Then open the third as well', run: async () => { const l = nest(5); for (const i of [0, 1, 3]) l[i].open = true; const a = depth(l); l[2].open = true; const b = depth(l); return need(a === 2 && b === 4, `${a}, and then ${b}.`); } },
  { name: 'Every doll fits inside the one before', expect: 'pass', why: 'Put eight dolls away with the camera on the first one, and measure each against the one outside it', run: async () => { const l = places(0, 8, 400); let ok = 0; for (let i = 1; i < 8; i++) if (l[i].size < l[i - 1].size * 0.75 && l[i].y <= l[i - 1].y && l[i].y - l[i].size > l[i - 1].y - l[i - 1].size) ok++; return need(ok === 7, `${ok} of 7 fit.`); } },
  { name: 'The one you\'re looking at is always the same size', expect: 'pass', why: 'Move the camera to each doll after the first, and measure the one it\'s on', run: async () => { const s = [1, 2, 3, 4, 5, 6, 7].map((k) => places(k, 8, 400)[k].size), off = Math.max(...s.map((v) => Math.abs(v - BIG))); return need(off < 0.01, `All ${s.length} are ${s[0].toFixed(0)} px tall, give or take ${off.toFixed(4)}.`); } },
];
runTests($('tests'), supported ? tests : []);
