// A Christmas card that is a live form. Press "Wrap it" and paper folds round it: sides, then ends, tape, a ribbon
// and a bow, with a tag that shows the card's own "To" field. Then tear it open with a finger. The paper rips more
// cleanly along its grain than across it, and only the parts of the card you've uncovered can be used.
import { banner, runTests, testStage } from '/shared/support.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('table'), page = $('page'), card = $('card'), cover = $('cover'), status = $('status'), rip = $('rip'), soundButton = $('sound');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SCRAPS = 32, CELL = 6, WRAP_TIME = 6.4;

const COMMON = `
const float PI = 3.14159265;
// A random number for a place, done in whole numbers. fract() of big numbers rounds differently on some phone GPUs
// and puts edges in the noise.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// #region paper
float star(vec2 p, float r) {
  const vec2 k1 = vec2(0.809016994, -0.587785252), k2 = vec2(-0.809016994, -0.587785252); p.y = -p.y; p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 ba = 0.42 * vec2(-k1.y, k1.x) - vec2(0, 1); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r); return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
// The printed side of the paper at a point on the sheet. rgb, and how shiny it is in a.
vec4 pattern(vec2 s, float kind) {
  vec2 cell = vec2(58, 50); float row = floor(s.y / cell.y); vec2 at = vec2(s.x + mod(row, 2.0) * cell.x * 0.5, s.y); vec2 id = floor(at / cell), o = at - (id + 0.5) * cell;
  o = turn(hash(id) * 6.2832) * o; float grain = noise(s * vec2(0.12, 0.9));
  if (kind < 0.5) {
    vec3 c = vec3(0.045, 0.20, 0.11) * (0.92 + 0.16 * noise(s * 0.04)); float lattice = min(abs(fract((s.x + s.y) / 29.0) - 0.5), abs(fract((s.x - s.y) / 29.0) - 0.5));
    c = mix(c, vec3(0.78, 0.62, 0.28), 0.35 * smoothstep(0.035, 0.0, lattice));
    for (int k = 0; k < 2; k++) { float side = float(k) * 2.0 - 1.0; vec2 q = turn(side * 0.55) * o - vec2(side * 12.0, 0); float e = length(q / vec2(12.5, 5.6)) + 0.16 * abs(sin(q.x * 0.72)); if (e < 1.0) { c = mix(vec3(0.10, 0.46, 0.20), vec3(0.20, 0.62, 0.28), smoothstep(-5.0, 4.0, -q.y)) * (0.75 + 0.25 * smoothstep(1.0, 0.6, e)); c = mix(c, vec3(0.55, 0.78, 0.45), smoothstep(0.9, 0.2, abs(q.y)) * 0.6); } }
    for (int k = 0; k < 3; k++) { vec2 b = o - vec2(float(k) * 4.0 - 4.0, k == 1 ? 3.6 : -1.2); float r = length(b); if (r < 3.5) c = vec3(0.78, 0.04, 0.07) * (0.7 + 0.3 * smoothstep(3.5, 0.0, r)) + vec3(1.0) * 0.8 * smoothstep(1.3, 0.2, length(b + vec2(1.1, 1.2))); }
    return vec4(c, 0.35);
  }
  if (kind < 1.5) {
    vec3 c = vec3(0.045, 0.065, 0.20) * (0.9 + 0.2 * noise(s * 0.03)); float d = star(o, 8.0 + 4.0 * hash(id + 3.0));
    float dots = length(fract(s / vec2(14.5, 12.5) + 0.5 * hash(id)) - 0.5); vec3 gold = vec3(0.98, 0.76, 0.30) * (0.75 + 0.35 * noise(s * 0.5));
    c = mix(c, gold, smoothstep(0.8, -0.6, d)); c = mix(c, gold * 0.8, smoothstep(0.09, 0.04, dots) * step(0.6, hash(floor(s / vec2(14.5, 12.5)))));
    return vec4(c, mix(0.25, 1.0, smoothstep(0.8, -0.6, d)));
  }
  if (kind < 2.5) {
    float f = fract((s.x + s.y) / 36.0); vec3 c = f < 0.48 ? vec3(0.80, 0.07, 0.10) : vec3(0.97, 0.95, 0.92);
    c = mix(c, vec3(0.08, 0.45, 0.22), smoothstep(0.012, 0.0, abs(f - 0.73) - 0.018)); c *= 0.95 + 0.06 * noise(s * 0.3);
    return vec4(c, 0.65);
  }
  vec3 c = vec3(0.60, 0.43, 0.27) * (0.84 + 0.26 * grain) * (0.94 + 0.1 * noise(s * 0.05)); float a = atan(o.y, o.x), r = length(o); a = mod(a, PI / 3.0) - PI / 6.0; vec2 q = r * vec2(cos(a), abs(sin(a)));
  float arm = max(q.y - 1.1, q.x - 13.0), twig = max(abs(q.y - (q.x - 6.5) * 0.75) - 0.9, max(q.x - 11.0, 6.5 - q.x)), flake = min(arm, twig);
  c = mix(c, vec3(0.97, 0.95, 0.90), smoothstep(0.7, -0.3, flake) * (0.75 + 0.25 * noise(s * 0.8)));
  return vec4(c, 0.0);
}
vec3 inside(vec2 s) { return vec3(0.95, 0.94, 0.90) * (0.95 + 0.07 * noise(s * vec2(0.08, 0.5))); }
// #endregion paper
`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uTear; uniform vec2 uSize; uniform vec4 uCard, uFold, uTag, uRib; uniform float uSheet, uTape, uBow, uOff, uOpen, uKind, uSwing;
uniform vec3 uRibbon;
const vec3 LIGHT = vec3(-0.348, -0.497, 0.795);
float cx0, cy0, cx1, cy1, cw, ch;
float gEdge;
// Where a flap is at a point of the canvas: the sheet position under it (xy), which side you see (z, 1 is the
// printed side), and how far that point is from the fold (w). w is -1 when the flap isn't there.
vec4 flap(int i, vec2 p) {
  gEdge = 1e3; float f = uFold[i], a = f * PI, c = cos(a); if (abs(c) < 0.002) return vec4(-1);
  float L = i < 2 ? cw * 0.5 + 16.0 : ch * 0.5 + 15.0, u; vec2 s;
  if (i == 0) { u = (cx0 - p.x) / c; s = vec2(cx0 - u, p.y); if (p.y < cy0 || p.y > cy1) return vec4(-1); }
  else if (i == 1) { u = (p.x - cx1) / c; s = vec2(cx1 + u, p.y); if (p.y < cy0 || p.y > cy1) return vec4(-1); }
  else {
    u = i == 2 ? (cy0 - p.y) / c : (p.y - cy1) / c; s = vec2(p.x, i == 2 ? cy0 - u : cy1 + u);
    // The ends fold as a trapezoid. Its slanted sides are where the corners were tucked in.
    float wing = cx0 * (1.0 - min(uFold.x, uFold.y)), k = 0.42 * min(uFold.x, uFold.y);
    gEdge = min(p.x - (cx0 - wing + u * k), cx1 + wing - u * k - p.x); if (gEdge < 0.0) return vec4(-1);
  }
  if (u < 0.0 || u > L * uSheet) return vec4(-1);
  return vec4(s, c < 0.0 ? 1.0 : 0.0, u);
}
vec3 flapNormal(int i) {
  float a = uFold[i] * PI, sn = sin(a), c = cos(a); vec3 n = i == 0 ? vec3(sn, 0, c) : i == 1 ? vec3(-sn, 0, c) : i == 2 ? vec3(0, sn, c) : vec3(0, -sn, c);
  return c < 0.0 ? -n : n;
}
float torn(vec2 p) {
  float m = texture(uTear, p / uSize).r + uOpen * 2.0;
  // Paper has a grain. The threshold changes slowly along x and quickly along y, so a tear that runs across the page
  // has a clean edge and one that runs down it is ragged.
  float t = 0.5 + 0.40 * (0.62 * noise(p * vec2(0.03, 0.42)) + 0.38 * noise(p * vec2(0.08, 1.3)) - 0.5);
  return m - t;
}
// The top paper layer at p, or -1.
int top(vec2 p, out vec4 hit) { for (int i = 3; i >= 0; i--) { hit = flap(i, p); if (hit.w > -0.5) return i; } return -1; }
float shadowOn(int under, vec2 p) {
  float s = 0.0;
  for (int i = 3; i >= 0; i--) { if (i <= under) break; float lift = sin(uFold[i] * PI); vec2 q = p - vec2(2.5, 3.5) - vec2(10.0, 14.0) * lift; vec4 h = flap(i, q); if (h.w > -0.5 && torn(q) < -0.05) s = max(s, 0.42 - 0.22 * lift); }
  return s;
}
float relief(vec2 p) { vec4 t = texture(uPage, p / uSize); return t.a * (1.0 - dot(t.rgb / max(t.a, 0.01), vec3(0.3, 0.5, 0.2))); }
// #endregion look
// #region ribbon
float ribbonAt(vec2 p, out vec2 w) {
  float rx = uRib.x, ry = uRib.y, drop = uOff * (ch + 120.0); p.y -= drop;
  float v = (p.x - rx) / 13.0, hv = (p.y - ry) / 13.0;
  if (abs(v) < 1.0 && p.y > cy0 && p.y < cy0 + ch * uRib.z) { w = vec2(v, 1); return 1.0; }
  if (abs(hv) < 1.0 && p.x > cx0 && p.x < cx0 + cw * uRib.w) { w = vec2(hv, 0); return 1.0; }
  return 0.0;
}
vec3 satin(float across, float along) { float sheen = 0.62 + 0.42 * pow(1.0 - across * across, 1.6) + 0.10 * sin(along * 0.05 + across * 2.0); vec3 c = uRibbon * sheen; c *= 1.0 - 0.35 * smoothstep(0.8, 0.95, abs(across)); c += vec3(0.30) * pow(max(1.0 - abs(across + 0.25) * 2.4, 0.0), 6.0); return c; }
// The bow: two loops, two tails with a notch cut in each, and a knot. Returns colour and coverage.
vec4 bow(vec2 p) {
  float x = min(uBow, 1.0) - 1.0, sb = 1.0 + 2.70158 * x * x * x + 1.70158 * x * x; if (sb < 0.02) return vec4(0);
  vec2 q = (p - uRib.xy - vec2(0, uOff * (ch + 120.0))) / (sb * 1.4); vec4 o = vec4(0);
  for (int k = 0; k < 2; k++) { float side = float(k) * 2.0 - 1.0; vec2 t = turn(-side * 0.38) * (q - vec2(side * 4.0, 6.0)); float along = t.y, across = t.x / 6.5; if (along > 0.0 && along < 48.0 && abs(across) < 1.0 && along < 44.0 + 6.0 * abs(across)) { o = vec4(satin(across, along) * 0.82, 1); } }
  for (int k = 0; k < 2; k++) {
    float side = float(k) * 2.0 - 1.0; vec2 t = turn(side * 0.42) * (q - vec2(side * 18.0, -6.0)); float e = length(t / vec2(23.0, 12.5)), hole = length((t + vec2(side * 6.0, 0.5)) / vec2(13.0, 5.0));
    if (e < 1.0 && hole > 1.0) { float band = clamp((e - 0.45) / 0.55, 0.0, 1.0); vec3 c = satin(band * 2.0 - 1.0, t.x * 3.0) * (t.y > 0.0 ? 0.78 : 1.0); o = vec4(c, 1); }
  }
  vec2 kq = abs(q) - vec2(6.5, 8.0); float kd = length(max(kq, 0.0)) + min(max(kq.x, kq.y), 0.0) - 3.0; if (kd < 0.0) o = vec4(satin(q.x / 9.0, q.y * 4.0) * 0.95, 1);
  return o;
}
// The tag, tied to the knot. Its face is the card's own "To" field, read from the card's picture.
vec4 tag(vec2 p, out float string) {
  vec2 knot = uRib.xy + vec2(6.0, 6.0) + vec2(0, uOff * (ch + 120.0)); float a = -0.28 + 0.75 * uSwing; vec2 hole = knot + turn(a) * vec2(30.0, 40.0);
  vec2 ab = hole - knot, pk = p - knot; string = smoothstep(1.1, 0.3, length(pk - ab * clamp(dot(pk, ab) / dot(ab, ab), 0.0, 1.0)));
  vec2 t = turn(-a - 0.25) * (p - hole); vec2 b = vec2(t.x - 56.0, t.y); vec2 d = abs(b) - vec2(64.0, 24.0);
  if (max(d.x, d.y) > 0.0 || t.x - abs(t.y) < -18.0) return vec4(0);
  if (length(t - vec2(2.0, 0)) < 3.4) return vec4(0);
  vec3 c = vec3(0.86, 0.78, 0.62) * (0.92 + 0.1 * noise(t * vec2(0.6, 0.1))); c *= 1.0 - 0.25 * smoothstep(5.5, 3.4, length(t - vec2(2.0, 0)));
  vec2 face = (t - vec2(16.0, -18.0)) / vec2(100.0, 36.0);
  if (face.x > 0.0 && face.x < 1.0 && face.y > 0.0 && face.y < 1.0) { vec4 f = texture(uPage, (uTag.xy + face * uTag.zw) / uSize); c = mix(c, f.rgb / max(f.a, 0.01) * vec3(0.98, 0.94, 0.86), f.a); }
  return vec4(c, 1);
}
// #endregion ribbon
vec3 table(vec2 p) {
  float plank = floor(p.x / 96.0), g = noise(vec2(p.x * 0.05 + plank * 7.0, p.y * 0.006 + noise(p * vec2(0.02, 0.004)) * 3.0)); vec3 c = mix(vec3(0.20, 0.10, 0.06), vec3(0.34, 0.18, 0.10), g) * (0.85 + 0.15 * hash(vec2(plank, 2.0)));
  c *= 1.0 - 0.5 * smoothstep(1.5, 0.0, abs(mod(p.x, 96.0) - 0.5)); c *= 0.55 + 0.6 * smoothstep(uSize.y * 1.1, 0.0, length(p - vec2(uSize.x * 0.3, uSize.y * 0.2)));
  for (int i = 0; i < 7; i++) { float k = float(i); vec2 at = vec2(hash(vec2(k, 1.0)) * uSize.x, 18.0 + 46.0 * hash(vec2(k, 2.0))); vec3 hue = mix(vec3(1.0, 0.62, 0.25), vec3(1.0, 0.25, 0.20), step(0.7, hash(vec2(k, 3.0)))); c += hue * 0.16 * smoothstep(17.0, 13.0, length(p - at)); }
  vec2 d = abs(p - vec2(cx0 + cx1, cy0 + cy1) * 0.5 - vec2(6.0, 12.0)) - vec2(cw, ch) * 0.5; c *= 1.0 - 0.55 * smoothstep(24.0, -6.0, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
  return c;
}
void main() {
  vec2 p = vUv * uSize; cx0 = uCard.x; cy0 = uCard.y; cx1 = uCard.z; cy1 = uCard.w; cw = cx1 - cx0; ch = cy1 - cy0;
  vec4 pg = texture(uPage, vUv); vec3 c = mix(table(p), pg.rgb / max(pg.a, 0.01), pg.a);
  vec4 hit = vec4(-1); int layer = uSheet > 0.0 ? top(p, hit) : -1; float cut = torn(p);
  if (layer >= 0 && cut < 0.0) {
    vec3 n = flapNormal(layer); float flat0 = smoothstep(0.85, 1.0, uFold[layer]);
    if (hit.z > 0.5 && flat0 > 0.0) { vec2 e = vec2(2.5, 0); vec2 g = vec2(relief(p + e) - relief(p - e), relief(p + e.yx) - relief(p - e.yx)); n = normalize(n + vec3(-g * 0.55 * flat0, 0)); }
    vec2 cr = vec2(noise(hit.xy * 0.03), noise(hit.xy * 0.03 + 17.0)) - 0.5; n = normalize(n + vec3(cr * 0.10, 0));
    float edge = gEdge; vec4 printed = pattern(hit.xy, uKind); vec3 base = hit.z > 0.5 ? printed.rgb : inside(hit.xy); float gloss = hit.z > 0.5 ? printed.a : 0.0;
    float lambert = max(dot(n, LIGHT), 0.0) / 0.795; vec3 r = reflect(-LIGHT, n); float spec = pow(max(r.z, 0.0), 30.0) * gloss;
    c = base * (0.32 + 0.72 * lambert) + vec3(1.0, 0.96, 0.88) * spec * 0.5 + gloss * 0.08 * smoothstep(-0.2, 1.0, sin((p.x + p.y) * 0.006 + 1.0));
    // A bright line where the paper turns over the edge of the card, and the end flaps' tucked corners.
    if (hit.z > 0.5) c += vec3(0.20) * exp(-hit.w / 1.6) * flat0;
    c *= 1.0 - 0.28 * exp(-edge / 2.5) * flat0; c += vec3(0.16) * exp(-pow(abs((edge - 1.2) / 0.7), 2.0)) * flat0;
    c *= 1.0 - shadowOn(layer, p);
    // Tape, across the free edge of the bottom flap.
    if (uTape > 0.0) for (int k = 0; k < 2; k++) { vec2 at = vec2(uRib.x + (float(k) * 2.0 - 1.0) * cw * 0.2, cy1 - (ch * 0.5 + 15.0)); vec2 t = turn(0.08 - 0.16 * float(k)) * (p - at); float rag = 2.0 * noise(vec2(t.x * 0.9, float(k) * 9.0)); if (abs(t.x) < 10.0 * uTape && abs(t.y) < 19.0 - rag) c = c * 1.04 + vec3(0.05, 0.05, 0.045) + 0.10 * smoothstep(3.0, 0.0, abs(t.x + 3.0)) * step(abs(t.x), 9.0); }
    // The white middle of the paper shows along a torn edge, with fibres in it.
    float rim = smoothstep(-0.14, -0.02, cut); vec3 fibre = vec3(0.96, 0.95, 0.91) * (0.85 + 0.15 * noise(p * vec2(1.4, 0.35)));
    c = mix(c, fibre, rim * (0.75 + 0.25 * noise(p * 2.0)));
  } else {
    // Card. Paper lifted over it, and the edge of a tear, both cast a shadow.
    float s = uSheet > 0.0 ? shadowOn(-1, p) : 0.0;
    if (layer >= 0) { vec2 q = p - vec2(2.0, 3.0); vec4 h2; if (top(q, h2) >= 0 && torn(q) < 0.0) s = max(s, 0.38); if (cut < 0.06 && noise(p * vec2(0.6, 2.6)) > 0.62) c = mix(c, vec3(0.95, 0.94, 0.9), 0.7); }
    c *= 1.0 - s;
  }
  // Ribbon, bow and tag sit on top until the ribbon slides off.
  float fade = 1.0 - uOff;
  if (fade > 0.0) {
    vec2 w; vec2 sq = p - vec2(3.0, 5.0);
    float sh = max(ribbonAt(sq, w), bow(sq).a); c *= 1.0 - 0.38 * sh * fade;
    if (ribbonAt(p, w) > 0.0) c = mix(c, satin(w.x, w.y > 0.5 ? p.y : p.x), fade);
    float string; vec4 tg = tag(p, string); c = mix(c, vec3(0.55, 0.40, 0.25), string * fade * step(0.01, uBow));
    if (tg.a > 0.0 && uBow > 0.6) c = mix(c, tg.rgb, fade);
    vec4 b = bow(p); if (b.a > 0.0) c = mix(c, b.rgb, fade);
  }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;

// #region tear
// The tear mask: 1 where the paper's gone. Each piece of your finger's path is stamped as an ellipse that's wider
// across the page than down it, so a tear spreads along the grain.
const TEAR = `
uniform sampler2D uTear; uniform vec2 uSize, uA, uB; uniform float uWide, uClear;
void main() {
  vec2 p = vUv * uSize; float m = uClear > 0.5 ? 0.0 : texture(uTear, vUv).r; vec2 ab = uB - uA;
  float t = clamp(dot(p - uA, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0); float r = length((p - uA - ab * t) * vec2(0.62, 1.0));
  if (uWide > 0.0) m = max(m, smoothstep(uWide, uWide * 0.35, r)); outColor = vec4(m, 0, 0, 1);
}`;
// #endregion tear
// #region scraps
// Bits of paper that come off as you tear: points, cut to a ragged shape, tumbling as they fall.
const SCRAP_V = `#version 300 es
precision highp float; uniform vec4 uA[${SCRAPS}], uB[${SCRAPS}]; uniform vec2 uSize; uniform float uScale; out vec4 vA; out vec4 vB;
void main() { vA = uA[gl_VertexID]; vB = uB[gl_VertexID]; vec2 s = vA.xy / uSize * 2.0 - 1.0; if (vA.z <= 0.0) s = vec2(9); gl_Position = vec4(s.x, -s.y, 0, 1); gl_PointSize = vA.z * 2.9 * uScale; }`;
const SCRAP_F = `#version 300 es
precision highp float; precision highp int; in vec4 vA; in vec4 vB; uniform float uKind; out vec4 outColor;
${COMMON}
void main() {
  vec2 q = (gl_PointCoord * 2.0 - 1.0) * 1.45; q = turn(vA.w) * q; float flip = cos(vB.x); q.x /= max(abs(flip), 0.12);
  float a = atan(q.y, q.x), edge = 0.62 + 0.32 * hash(vec2(floor((a + PI) / (2.0 * PI) * 7.0), floor(vB.y))); if (length(q) > edge) discard;
  vec2 s = vB.zw + q * vA.z * 0.5; vec3 c = flip > 0.0 ? pattern(s, uKind).rgb : inside(s); c *= 0.45 + 0.55 * abs(flip);
  float fade = clamp(vB.y - floor(vB.y), 0.0, 1.0); outColor = vec4(c * fade, fade);
}`;
// #endregion scraps

// #region wrap
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const clamp01 = (t) => Math.min(1, Math.max(0, t));
/** Where every part of the wrapping is, t seconds after "Wrap it". */
function wrapping(t) {
  return {
    sheet: ease(t / 0.5), fold: [ease((t - 0.5) / 0.85), ease((t - 1.15) / 0.85), ease((t - 2.0) / 0.8), ease((t - 2.65) / 0.8)],
    tape: clamp01((t - 3.45) / 0.3), ribbon: [ease((t - 3.7) / 0.5), ease((t - 4.0) / 0.5)], bow: clamp01((t - 4.45) / 0.55),
    swing: t < 4.8 ? 1 : Math.exp(-(t - 4.8) * 2.2) * Math.cos((t - 4.8) * 7),
  };
}
// #endregion wrap

// #region state
let state = 'open', wrapClock = 0, off = 0, openAnim = 0, clear = false, calm = 0, held = false, last = [0, 0], stroke = 0, sinceScrap = 0, auto = null;
const lines = [], scraps = [];
let grid = null, gridW = 0, gridH = 0, cardBox = [0, 0, 0, 0];
const controls = [...card.querySelectorAll('input, textarea, select, button, [contenteditable]')];
function measure() {
  cardBox = [card.offsetLeft, card.offsetTop, card.offsetLeft + card.offsetWidth, card.offsetTop + card.offsetHeight];
  gridW = Math.ceil(card.offsetWidth / CELL); gridH = Math.ceil(card.offsetHeight / CELL);
  if (!grid || grid.length !== gridW * gridH) grid = new Uint8Array(gridW * gridH);
}
/** Is the card covered by paper at x, y (CSS pixels of the canvas)? */
function covered(x, y) {
  if (state === 'open') return false;
  if (state === 'wrapping') return true;
  const gx = Math.floor((x - cardBox[0]) / CELL), gy = Math.floor((y - cardBox[1]) / CELL);
  if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) return false;
  return !grid[gy * gridW + gx];
}
/** The same ellipse the tear shader stamps, kept on the CPU for hit testing and for counting. */
function stampGrid(a, b, wide) {
  const r = wide * 0.67, x0 = Math.min(a[0], b[0]) - r / 0.62, x1 = Math.max(a[0], b[0]) + r / 0.62, y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r;
  const abx = b[0] - a[0], aby = b[1] - a[1], ab2 = Math.max(abx * abx + aby * aby, 0.01);
  for (let gy = Math.max(0, Math.floor((y0 - cardBox[1]) / CELL)); gy < Math.min(gridH, Math.ceil((y1 - cardBox[1]) / CELL)); gy++) {
    for (let gx = Math.max(0, Math.floor((x0 - cardBox[0]) / CELL)); gx < Math.min(gridW, Math.ceil((x1 - cardBox[0]) / CELL)); gx++) {
      const px = cardBox[0] + (gx + 0.5) * CELL, py = cardBox[1] + (gy + 0.5) * CELL, t = Math.min(1, Math.max(0, ((px - a[0]) * abx + (py - a[1]) * aby) / ab2));
      const dx = (px - a[0] - abx * t) * 0.62, dy = py - a[1] - aby * t; if (dx * dx + dy * dy < r * r) grid[gy * gridW + gx] = 1;
    }
  }
}
const tornShare = () => { let n = 0; for (const v of grid) n += v; return n / grid.length; };
/** The cover stops presses. This is for the keyboard and screen readers: a control you can't see yet is inert. */
function updateControls() {
  for (const el of controls) {
    let free = 1;
    if (state !== 'open') {
      if (state === 'wrapping') free = 0;
      else { const r = el.getBoundingClientRect(), o = page.getBoundingClientRect(); let n = 0, k = 0; for (let y = r.top - o.top + 3; y < r.bottom - o.top; y += CELL) for (let x = r.left - o.left + 3; x < r.right - o.left; x += CELL) { k++; if (!covered(x, y)) n++; } free = k ? n / k : 0; }
    }
    el.inert = free < 0.25;
  }
  cutCover();
}
function say(text) { status.textContent = text; }
/** Cut the cover to the paper that's left. The browser hit-tests a clip-path, so presses go through the holes. */
let coverDirty = true, plainOnly = false;
function cutCover() {
  let d = '';
  if (state === 'wrapping') d = `M0 0H${card.offsetWidth}V${card.offsetHeight}H0Z`;
  else if (state === 'wrapped') for (let y = 0; y < gridH; y++) for (let x = 0; x < gridW; x++) {
    if (grid[y * gridW + x]) continue; const from = x; while (x < gridW && !grid[y * gridW + x]) x++;
    d += `M${from * CELL} ${y * CELL}H${x * CELL}V${(y + 1) * CELL}H${from * CELL}Z`;
  }
  cover.style.clipPath = d ? `path("${d}")` : 'inset(100%)'; coverDirty = true; wake();
}
/** The cover is never drawn, so this call is what gives it a hit box. A new clip-path drops the box, so it follows each cut. */
function placeCover() {
  coverDirty = false; cover.style.width = `${card.offsetWidth}px`; cover.style.height = `${card.offsetHeight}px`; const unit = geometryUnit(canvas, cover, cover.offsetWidth);
  canvas.updateElementGeometry(cover, { canvasTransform: new DOMMatrix().scale(unit, unit).translate(cardBox[0], cardBox[1]) }); cover.toggleAttribute('data-hit'); page.toggleAttribute('data-hit');
}
// #endregion state

// #region run
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
const RIBBONS = { red: [0.72, 0.04, 0.08], gold: [0.86, 0.62, 0.22], green: [0.07, 0.40, 0.18], white: [0.92, 0.90, 0.86] };
const A = new Float32Array(SCRAPS * 4), B = new Float32Array(SCRAPS * 4);
const scene = pageScene(canvas, page, {
  name: 'present', status,
  // Without the effect there's nothing to wrap, so the card stays an ordinary form.
  onPlain() { plainOnly = true; state = 'open'; for (const c of controls) c.inert = false; page.classList.remove('wrapped'); },
  setup({ sim, W, H }) {
    const gl = sim.gl; measure(); clear = true;
    const k = { none: gl.createVertexArray(), look: sim.program(LOOK), tear: sim.program(TEAR), scrap: program(gl, SCRAP_V, SCRAP_F), mask: sim.pair(W, H, 'rgba8') };
    k.free = () => { sim.free(k.mask); gl.deleteProgram(k.look.p); gl.deleteProgram(k.tear.p); gl.deleteProgram(k.scrap.p); gl.deleteVertexArray(k.none); };
    if (state !== 'open') { // A resize or a lost context: the tear starts again from what the grid remembers.
      grid.fill(0); if (state !== 'wrapping') state = 'wrapped'; held = false; auto = null; updateControls();
    }
    return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const gl = sim.gl, still = reduced.matches; calm += dt; if (coverDirty) placeCover();
    if (state === 'wrapping') { wrapClock = still ? WRAP_TIME : wrapClock + dt; if (wrapClock >= WRAP_TIME) { state = 'wrapped'; rip.disabled = false; updateControls(); say('Wrapped. Tear the paper with your finger, or press "Tear it open".'); } }
    if (auto) autoTear(dt);
    if (clear || lines.length) for (let i = 0; i < Math.max(1, lines.length); i++) {
      const [a, b, wide] = lines[i] ?? [[0, 0], [0, 0], 0];
      sim.run(k.tear, k.mask.write, { uTear: k.mask.read, uSize: [W, H], uA: a, uB: b, uWide: wide, uClear: clear ? 1 : 0 }); k.mask.swap(); clear = false;
    }
    lines.length = 0;
    if (off > 0 && off < 1) off = still ? 1 : Math.min(1, off + dt * 1.6);
    if (openAnim > 0 && openAnim < 1) { openAnim = still ? 1 : Math.min(1, openAnim + dt * 2.5); if (openAnim >= 1) opened(); }
    const w = wrapping(state === 'open' ? 0 : wrapClock), sel = $('paper').value, kind = Number(sel);
    const rx = (cardBox[0] + cardBox[2]) / 2, ry = cardBox[1] + (cardBox[3] - cardBox[1]) * 0.3, to = $('to').getBoundingClientRect(), o = page.getBoundingClientRect();
    sim.run(k.look, null, {
      uPage: tex, uTear: k.mask.read, uSize: [W, H], uCard: cardBox, uFold: w.fold, uSheet: state === 'open' ? 0 : w.sheet, uTape: w.tape, uRib: [rx, ry, w.ribbon[0], w.ribbon[1]], uBow: w.bow,
      uOff: off, uOpen: openAnim, uKind: kind, uSwing: w.swing, uRibbon: RIBBONS[$('ribbon').value], uTag: [to.left - o.left, to.top - o.top, to.width, to.height],
    });
    // Scraps.
    let alive = 0; A.fill(0); B.fill(0);
    scraps.forEach((s, i) => { s.life -= dt; if (s.life <= 0) return; s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.ang += s.va * dt; s.tum += s.vt * dt; alive++; A.set([s.x, s.y, s.size, s.ang], i * 4); B.set([s.tum, s.seed + Math.min(0.999, s.life / 0.6), s.sx, s.sy], i * 4); });
    if (alive) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.useProgram(k.scrap.p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4fv(k.scrap.at('uA'), A); gl.uniform4fv(k.scrap.at('uB'), B); gl.uniform2f(k.scrap.at('uSize'), W, H); gl.uniform1f(k.scrap.at('uScale'), gl.drawingBufferWidth / W); gl.uniform1f(k.scrap.at('uKind'), kind);
      gl.drawArrays(gl.POINTS, 0, SCRAPS); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    }
    return !still && (state === 'wrapping' || held || auto || alive > 0 || (off > 0 && off < 1) || (openAnim > 0 && openAnim < 1)) || lines.length > 0;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function scrap(p, dir) {
  if (reduced.matches) return;
  const slot = scraps.findIndex((s) => s.life <= 0), s = { x: p[0], y: p[1], vx: dir[0] * 0.25 + (Math.random() - 0.5) * 160, vy: -120 - Math.random() * 180, ang: Math.random() * 6.3, va: (Math.random() - 0.5) * 9, tum: 0, vt: (Math.random() - 0.5) * 14, size: 9 + Math.random() * 9, life: 1.5 + Math.random() * 0.5, seed: Math.floor(Math.random() * 90), sx: p[0], sy: p[1] };
  if (slot >= 0) scraps[slot] = s; else if (scraps.length < SCRAPS) scraps.push(s);
}
function tearTo(p, speed = 0) {
  const d = [p[0] - last[0], p[1] - last[1]], len = Math.hypot(d[0], d[1]); stroke += len; sinceScrap += len;
  // The strip you're pulling gets wider the further you pull it.
  const wide = Math.min(50, 24 + stroke * 0.08); lines.push([last, p, wide]); stampGrid(last, p, wide);
  if (sinceScrap > 26) { sinceScrap = 0; scrap(p, [d[0] * 8, d[1] * 8]); }
  pulled += len; if (speed) tearSound(speed); last = p;
}
/** How fast the finger went since the last move event. One event can hold several points, so they're added up first. */
let pulled = 0;
function pullSound() { const now = performance.now(); tearSound(pulled / Math.max(8, now - lastTear) * 1000); lastTear = now; pulled = 0; }
function startTear(p) { held = true; last = p; lastTear = performance.now(); pulled = 0; stroke = 0; sinceScrap = 0; if (off === 0) off = 0.001; ensureAudio(); tearTo(p); wake(); }
function endTear() {
  held = false; if (state === 'open') return; tearSound(0); updateControls();
  const share = tornShare(); say(`${Math.round(share * 100)}% of the card is uncovered.`);
  if (share > 0.72 && openAnim === 0) { // The rest comes away in one go.
    for (let i = 0; i < 24; i++) { const gx = Math.floor(Math.random() * gridW), gy = Math.floor(Math.random() * gridH); if (!grid[gy * gridW + gx]) scrap([cardBox[0] + gx * CELL, cardBox[1] + gy * CELL], [0, 0]); }
    openAnim = 0.001; fallSound(); wake();
  }
}
function opened() { state = 'open'; openAnim = 0; off = 0; wrapClock = 0; grid.fill(0); page.classList.remove('wrapped'); rip.disabled = true; auto = null; updateControls(); say('Opened.'); }
// The cover is only where the paper is, so it hears about a press on paper and nothing else does.
cover.addEventListener('pointerdown', (e) => { if (state === 'wrapped' && !auto) { e.preventDefault(); startTear(at(e)); } });
addEventListener('pointermove', (e) => { if (!held) return; const all = e.getCoalescedEvents?.() ?? []; for (const one of all.length ? all : [e]) tearTo(at(one)); pullSound(); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (held) endTear(); });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => {
  e.preventDefault(); if (state !== 'open' || plainOnly) return;
  measure(); grid.fill(0); clear = true; state = 'wrapping'; wrapClock = 0; off = 0; openAnim = 0; page.classList.add('wrapped'); rip.disabled = true;
  updateControls(); say('Wrapping.'); ensureAudio(); foldSounds(); wake();
});
// "Tear it open" pulls strips off along the grain, for a keyboard or switch, and for anyone who'd rather not drag.
function autoTear(dt) {
  if (!auto.path.length) { auto = null; endTear(); return; }
  let move = dt * 900;
  while (move > 0 && auto.path.length) { const [x, y] = auto.path[0], d = Math.hypot(x - last[0], y - last[1]); if (d <= move) { tearTo([x, y], 900); auto.path.shift(); move -= d; } else { const t = move / d; tearTo([last[0] + (x - last[0]) * t, last[1] + (y - last[1]) * t], 900); move = 0; } }
}
rip.addEventListener('click', () => {
  if (state !== 'wrapped' || auto) return;
  const [x0, y0, x1, y1] = cardBox, path = [];
  for (let y = y0 + 24, row = 0; y < y1; y += 52, row++) { const a = row % 2 ? x1 + 10 : x0 - 10, b = row % 2 ? x0 - 10 : x1 + 10; path.push([a, y], [(a + b) / 2, y + (Math.random() - 0.5) * 20], [b, y + 8]); }
  ensureAudio(); if (off === 0) off = 0.001; last = path.shift(); stroke = 0; auto = { path }; wake();
});
// #endregion hand

// #region sound
// Paper is made of fibres, and a tear is thousands of them snapping. So the tear is three layers: a buffer of tiny
// crackles (one short decaying burst per fibre) played faster and louder the faster you pull, a band of noise whose
// pitch rises with speed for the "rrrip", and a sharp transient when a tear starts. Folding is a crinkle and a swish,
// tape is a quick sticky zip, the bow is a soft pop. Everything is made here; nothing plays before a press.
let audio = null, soundOn = true, layers = null, lastTear = 0, tearing = false;
function crackles(seconds, density, grainMin, grainMax) {
  const sr = audio.sampleRate, buf = audio.createBuffer(1, Math.floor(sr * seconds), sr), d = buf.getChannelData(0);
  const grains = Math.floor(seconds * density);
  for (let g = 0; g < grains; g++) {
    const at = Math.floor(Math.random() * d.length), len = Math.floor(grainMin + Math.random() * (grainMax - grainMin)), amp = Math.random() ** 2.2 * (Math.random() < 0.5 ? -1 : 1), ring = 0.2 + Math.random() * 0.7;
    let y = 0; for (let k = 0; k < len && at + k < d.length; k++) { y = y * ring + (Math.random() * 2 - 1) * (1 - ring); d[at + k] += amp * y * Math.exp(-k / (len * 0.3)) * 3; }
  }
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] /= peak || 1;
  return buf;
}
function ensureAudio() {
  if (audio?.state === 'suspended') audio.resume();
  if (audio || !soundOn) return;
  try {
    audio = new AudioContext(); const out = audio.createDynamicsCompressor(); out.threshold.value = -18; out.ratio.value = 4; out.connect(audio.destination);
    const fibres = crackles(2, 9000, 12, 90), hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); const h = hiss.getChannelData(0); for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;
    const loop = (buffer, ...nodes) => { const src = audio.createBufferSource(); src.buffer = buffer; src.loop = true; const g = audio.createGain(); g.gain.value = 0; let n = src; for (const x of nodes) n = n.connect(x); n.connect(g).connect(out); src.start(); return { src, g }; };
    const hp = audio.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const band = audio.createBiquadFilter(); band.type = 'bandpass'; band.Q.value = 1.6; band.frequency.value = 1400;
    layers = { out, fibres, hiss, crackle: loop(fibres, hp), rip: loop(hiss, band), band, crinkle: crackles(1.5, 2500, 30, 260) };
  } catch (err) { audio = null; window.__gfx?.report?.('present-audio', String(err.message), {}); }
}
/** A one-off sound from a buffer, through a filter, with a gain envelope [time, level] relative to `at`. */
function shot(buffer, at, filter, envelope, rate = 1, offset = Math.random()) {
  const s = audio.createBufferSource(); s.buffer = buffer; s.playbackRate.value = rate; const f = audio.createBiquadFilter(); f.type = filter.type; f.frequency.setValueAtTime(filter.from, at); if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, at + envelope.at(-1)[0]); f.Q.value = filter.q ?? 0.8;
  const g = audio.createGain(); g.gain.setValueAtTime(0, at); for (const [t, v] of envelope) g.gain.linearRampToValueAtTime(v, at + t);
  s.connect(f).connect(g).connect(layers.out); s.start(at, offset * (buffer.duration - envelope.at(-1)[0] * rate - 0.01)); s.stop(at + envelope.at(-1)[0] + 0.02);
}
function tearSound(speed) {
  if (!audio || !soundOn) return; const now = audio.currentTime, v = Math.min(1, speed / 1800);
  if (speed && !tearing) shot(layers.fibres, now, { type: 'highpass', from: 1200 }, [[0.004, 0.9], [0.05, 0.25], [0.14, 0]], 1.3); // the first snap
  tearing = speed > 0;
  // Each call sets a level and lets it die away 90 ms later, so the sound stops when your finger does.
  const level = (param, value, tc) => { param.cancelScheduledValues(now); param.setTargetAtTime(value, now, tc); if (value) param.setTargetAtTime(0, now + 0.09, 0.05); };
  level(layers.crackle.g.gain, 0.75 * Math.sqrt(v), speed ? 0.015 : 0.05); level(layers.rip.g.gain, 0.35 * v * v, speed ? 0.02 : 0.06);
  layers.crackle.src.playbackRate.setTargetAtTime(0.7 + 1.1 * v, now, 0.03); layers.band.frequency.setTargetAtTime(900 + 2600 * v, now, 0.04);
}
function foldSounds() {
  if (!audio || !soundOn || reduced.matches) return; const t0 = audio.currentTime;
  for (const t of [0.5, 1.15, 2.0, 2.65]) { // each fold: the crinkle as it bends, and the swish of air as it comes over
    shot(layers.crinkle, t0 + t + 0.1, { type: 'bandpass', from: 1800, to: 3200, q: 0.6 }, [[0.08, 0.5], [0.35, 0.3], [0.7, 0]], 0.9);
    shot(layers.hiss, t0 + t + 0.3, { type: 'lowpass', from: 300, to: 1600 }, [[0.2, 0.18], [0.5, 0]]);
    shot(layers.fibres, t0 + t + 0.8, { type: 'lowpass', from: 900 }, [[0.005, 0.5], [0.06, 0]], 0.5); // it lands
  }
  for (const t of [3.45, 3.6]) shot(layers.hiss, t0 + t, { type: 'bandpass', from: 4000, to: 1400, q: 2 }, [[0.01, 0.3], [0.09, 0.12], [0.12, 0]]); // tape
  for (const t of [3.7, 4.0]) shot(layers.hiss, t0 + t, { type: 'bandpass', from: 600, to: 2200, q: 1.2 }, [[0.15, 0.12], [0.5, 0]]); // ribbon
  const o = audio.createOscillator(), g = audio.createGain(), at = t0 + 4.5; o.frequency.setValueAtTime(240, at); o.frequency.exponentialRampToValueAtTime(90, at + 0.12); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18); o.connect(g).connect(layers.out); o.start(at); o.stop(at + 0.2);
}
function fallSound() { if (audio && soundOn) shot(layers.fibres, audio.currentTime, { type: 'highpass', from: 600 }, [[0.01, 1], [0.25, 0.5], [0.6, 0]], 0.8); }
soundButton.addEventListener('click', () => { soundOn = !soundOn; soundButton.setAttribute('aria-pressed', String(soundOn)); soundButton.textContent = soundOn ? 'Sound on' : 'Sound off'; if (!soundOn && layers) { layers.crackle.g.gain.value = 0; layers.rip.g.gain.value = 0; } });
// #endregion sound
window.__present = { get state() { return state; }, get frames() { return scene.frames; }, get share() { return grid ? tornShare() : 0; }, get inert() { return controls.filter((c) => c.inert).length; }, set clock(v) { wrapClock = v; } };

// ---------------------------------------------------------------- live checks
// The page's threshold noise, in JavaScript, so a check can measure the edges it makes.
const f32 = new Float32Array(2), u32 = new Uint32Array(f32.buffer);
function hashJs(x, y) { f32[0] = x + 8192; f32[1] = y + 8192; let qx = u32[0], qy = u32[1]; qx = Math.imul(qx ^ (qx >>> 11), 1597334673) >>> 0; qy = Math.imul(qy ^ (qy >>> 11), 3812015801) >>> 0; let h = (qx ^ (qy + (qx >>> 7))) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return (h >>> 8) / 16777216; }
function noiseJs(x, y) { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const a = hashJs(ix, iy), b = hashJs(ix + 1, iy), c = hashJs(ix, iy + 1), d = hashJs(ix + 1, iy + 1); return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy; }
function edgeLength(horizontal) {
  // A straight 200 px tear, then count the pixels on its edge.
  const S = 240, torn = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const along = horizontal ? x : y, across = horizontal ? y : x; if (along < 20 || along > 220) continue;
    const r = Math.abs(across - 120) * (horizontal ? 1 : 0.62), m = r < 7 ? 1 : r > 20 ? 0 : 1 - (r - 7) / 13;
    const px = x + 50, py = y + 50, t = 0.5 + 0.40 * (0.62 * noiseJs(px * 0.03, py * 0.42) + 0.38 * noiseJs(px * 0.08, py * 1.3) - 0.5); torn[y * S + x] = m > t ? 1 : 0;
  }
  let n = 0; for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) if (torn[y * S + x] && (!torn[y * S + x + 1] || !torn[y * S + x - 1] || !torn[(y + 1) * S + x] || !torn[(y - 1) * S + x])) n++;
  return n;
}
const tests = [
  { name: 'Paint doesn\'t stop a press, and a cover with a hole in it does except at the hole', expect: 'pass', why: 'Draw a button, paint red over it, and ask elementFromPoint() what is there. Then put a drawable element that is never drawn over it, cut a hole in that with clip-path, and ask again on the cover and in the hole',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div drawable style="margin:0;width:220px;height:80px"><button style="all:revert;margin:0;width:220px;height:80px">Under</button></div><div drawable style="width:220px;height:80px"></div>', 220, 80), [el, lid] = f.cv.children, b = el.firstChild;
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(el, 0, 0, 220, 80); f.ctx.fillStyle = '#b11'; f.ctx.fillRect(0, 0, 220, 80); r(); }, { once: true }); f.cv.requestPaint(); }); await tick();
      const r = f.cv.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.left + x, r.top + y), painted = at(110, 40) === b;
      lid.style.clipPath = 'path(evenodd, "M0 0H220V80H0Z M80 20H140V60H80Z")'; await tick(); await tick(); f.cv.updateElementGeometry(lid, { canvasTransform: new DOMMatrix() }); lid.toggleAttribute('data-hit'); await tick();
      const onLid = at(30, 40) === lid, inHole = at(110, 40) === b;
      return need(painted && onLid && inHole, `Under paint: ${painted ? 'the button' : 'not the button'}. On the cover: ${onLid ? 'the cover' : 'not the cover'}. In the hole: ${inHole ? 'the button' : 'not the button'}.`);
    } },
  { name: 'Making a control inert doesn\'t change the picture', expect: 'pass', why: 'Draw a card with a field and a button, read it, make both inert, draw again and compare',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:220px;height:90px;background:#fbf6ea;font:16px Georgia,serif"><input value="Gran" style="all:revert;width:140px;margin:10px"><button style="all:revert;margin:0 10px">Wrap it</button></div>', 220, 90);
      const a = pixels(f).data; for (const el of f.el.querySelectorAll('input, button')) el.inert = true; await f.redraw(); await tick(); const b = pixels(f).data;
      let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) n++;
      return need(n === 0, `${n} pixels changed.`);
    } },
  { name: 'Typing on the card raises one paint event for the form', expect: 'pass', why: 'Change the text and read changedElements. The tag on the wrapped present is drawn from this picture',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">To Gran</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'To Grandad'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named.` : 'No paint event named the element.'); } },
  { name: 'A tear down the page has a longer, more ragged edge than one across it', expect: 'pass', why: 'Run this page\'s tear threshold over a straight 200 px tear in each direction and count the edge pixels. This measures the page\'s own model of grain, not paper',
    run: async () => { const across = edgeLength(true), down = edgeLength(false); return need(down > across * 1.15, `${across} edge pixels on a tear across the page, ${down} on one down it (${(down / across).toFixed(2)} times as many).`); } },
];
runTests($('tests'), supported ? tests : []);
