// A page that goes to the bottom of the sea. CSS works out how deep you are from how far you've scrolled, and the shader draws what's there.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('water'), page = $('page'), reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region depth
/** The depth, which comes from CSS. There's no sum here for it, because the keyframes hold the whole table. */
export const metres = (el) => Number(getComputedStyle(el).getPropertyValue('--metres')) || 0;
// #endregion depth

// #region stir
// Small things in the sea light up when they're disturbed. These are the last ten places that were touched, and how long ago.
const MOST = 10, stirs = Array.from({ length: MOST }, () => [0, 0, 99]); let next = 0, near = [0, 0];
function stir(e) { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (Math.hypot(x - near[0], y - near[1]) < 16) return; near = [x, y]; stirs[next] = [x, y, 0]; next = (next + 1) % MOST; wake(); }
page.addEventListener('pointermove', stir); page.addEventListener('pointerdown', stir);
// #endregion stir

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec2 spin(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, -p.x * s + p.y * c); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float rod(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }`;

// #region sea
const SEA = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize; uniform float uDeep, uDown, uStep, uTime, uSwing; uniform vec3 uStir[10]; uniform int uTouched;
float lit; vec2 bell;
void put(inout vec3 c, vec3 s, float d, float soft) { c = mix(c, s, smoothstep(soft, -soft, d)); }
/** Where something is that belongs to one stop, when it's drawn \`far\` times as close as the words. */
vec2 at(vec2 p, float stop, vec2 where_, float far) { return p - vec2(where_.x, where_.y + (stop - uDown) * uStep * far); }
void fish(inout vec3 c, vec2 q, vec3 ink) { float w = 3.6 * sqrt(clamp(1.0 - q.x * q.x / 121.0, 0.0, 1.0)) * (0.75 + 0.25 * q.x / 11.0), d = abs(q.y) - w; vec2 t = q + vec2(12.5, 0); d = min(max(d, abs(q.x) - 11.0), max(abs(t.y) - 0.8 - 0.75 * max(0.0, -t.x + 1.0), abs(t.x + 1.0) - 3.5)); vec3 s = mix(ink * 1.7, ink * 0.55, smoothstep(-3.0, 2.0, q.y)); if (length(q - vec2(7.0, -0.8)) < 1.0) s = vec3(0.01); put(c, s, d, 0.7); }
void jelly(inout vec3 c, vec2 q, float size, float t, vec3 ink) {
  q /= size; if (abs(q.x) > 3.4 || q.y < -3.4 || q.y > 6.0) return; float beat = sin(t * 1.9), wide = 1.0 + 0.11 * beat, r = length(vec2(q.x / wide, q.y * (1.18 + 0.12 * beat))), lip = 0.34 + 0.07 * cos(q.x * 9.0) - 0.05 * beat; float in_ = smoothstep(1.02, 0.97, r) * smoothstep(lip + 0.05, lip - 0.03, q.y), a = atan(q.x / wide, 0.9 - q.y);
  float rib = pow(abs(cos(a * 13.0)), 12.0), shell = in_ * (0.10 + 0.75 * smoothstep(0.62, 1.0, r) + 0.30 * rib * smoothstep(0.1, 0.8, r) + 0.7 * smoothstep(0.10, 0.0, abs(q.y - lip + 0.04))); float heart = smoothstep(0.42, 0.10, length((q - vec2(0, -0.12)) * vec2(0.8, 1.3)));
  float arms = 0.0; if (q.y > lip - 0.1) for (int i = 0; i < 7; i++) { float u = float(i) - 3.0, l = q.y - lip, x = u * 0.27 * wide * (1.0 - 0.06 * l) + sin(l * 2.1 - t * 2.1 + u * 1.7) * 0.10 * l + 0.03 * l * sin(t * 0.6), long_ = i % 2 == 0 ? 4.6 : 3.0, fat = i == 2 || i == 4 ? 0.075 + 0.05 * sin(l * 11.0 - t * 2.0) : 0.022; arms += smoothstep(fat + 0.035, fat * 0.3, abs(q.x - x)) * smoothstep(long_, 0.0, l) * smoothstep(-0.12, 0.05, l) * (i == 2 || i == 4 ? 0.55 : 0.8); }
  float g = length(q); c += ink * (shell * 0.95 + arms * 0.5) + mix(ink, vec3(1.0, 0.75, 0.9), 0.6) * heart * in_ * 0.75 + ink * 0.10 * exp(-g * g * 0.8); }
void whale(inout vec3 c, vec2 q, float t) {
  q.x /= 330.0; q.y /= 330.0; q.y -= 0.018 * sin(q.x * 5.0 - t * 0.8) * smoothstep(0.1, 1.0, q.x); if (q.x < -0.01 || q.x > 1.05 || abs(q.y) > 0.25) return; float x = q.x, up = 0.098 * smoothstep(-0.006, 0.030, x) * (1.0 - 0.10 * smoothstep(0.05, 0.3, x)) * (1.0 - 0.80 * smoothstep(0.34, 0.90, x)), low = 0.090 * smoothstep(0.02, 0.10, x) * (1.0 + 0.12 * smoothstep(0.15, 0.42, x)) * (1.0 - 0.86 * smoothstep(0.42, 0.90, x)); up += 0.014 * smoothstep(0.035, 0.0, abs(x - 0.66)); float d = q.y < 0.0 ? -q.y - up : q.y - low; d = max(d, x - 0.93);
  vec2 f = q - vec2(0.905, 0.0); float fluke = max(abs(f.y + 0.10 * f.x) - 0.008 - 0.20 * max(0.0, f.x) * smoothstep(0.13, 0.05, f.x), max(-f.x, f.x - 0.115)); vec2 g = spin(q - vec2(0.33, 0.085), -0.65); float fin = length(g / vec2(0.055, 0.020)) - 1.0; d = min(min(d, fluke), fin * 0.02);
  float skin = 0.35 + 0.35 * noise(vec2(x * 60.0, q.y * 110.0)), fold_ = smoothstep(0.35, 0.65, noise(vec2(x * 18.0, q.y * 150.0))) * smoothstep(0.25, 0.5, x); vec3 s = vec3(0.13, 0.16, 0.19) * (0.6 + 0.5 * skin - 0.25 * fold_) * (1.0 + 1.4 * smoothstep(0.02, -0.09, q.y)); float jaw = abs(q.y - 0.052 - 0.05 * x) ; s *= 1.0 - 0.7 * smoothstep(0.004, 0.0, jaw) * smoothstep(0.26, 0.22, x) * smoothstep(0.03, 0.05, x); s = mix(s, vec3(0.45, 0.46, 0.44), 0.5 * smoothstep(0.012, 0.0, jaw - 0.006) * step(q.y, 0.075 + 0.05 * x) * step(0.052 + 0.05 * x, q.y) * smoothstep(0.24, 0.18, x)); s *= 1.0 - smoothstep(0.006, 0.003, length(q - vec2(0.265, 0.045)));
  put(c, s * (0.10 + 2.6 * lit), d, 0.0022); }
void wreck(inout vec3 c, vec2 q) {
  // The front of a ship, side on, with rust hanging off it.
  if (q.y < -110.0 || q.x > 250.0) return; float sheer = -10.0 - 0.00062 * (q.x + 60.0) * abs(q.x + 60.0), edge = 176.0 + 14.0 * smoothstep(120.0, 0.0, q.y) - 0.12 * q.y, floor_ = 168.0 + 10.0 * noise(vec2(q.x * 0.02, 3.0)); float hull = max(max(sheer - q.y, q.x - edge), q.y - floor_ - 3.0);
  float run = noise(vec2(q.x * 0.28, q.y * 0.018)), rust = noise(q * vec2(0.05, 0.03)); vec3 s = mix(vec3(0.085, 0.060, 0.050), vec3(0.50, 0.19, 0.065), smoothstep(0.35, 0.8, run * 0.65 + rust * 0.45)); s = mix(s, vec3(0.62, 0.36, 0.15), 0.6 * smoothstep(0.70, 0.88, run)); float y = q.y - sheer; s *= 1.0 - 0.55 * smoothstep(3.0, 0.0, abs(y - 17.0)); s *= 1.0 + 0.7 * smoothstep(3.0, 0.0, y); float seam = abs(fract(q.x / 46.0 + 0.3 * step(0.5, fract(y / 62.0))) - 0.5); s *= 1.0 - 0.35 * smoothstep(0.03, 0.0, 0.5 - seam) - 0.3 * smoothstep(0.02, 0.0, abs(fract(y / 31.0) - 0.5));
  vec2 port = vec2(mod(q.x + 200.0, 27.0) - 13.5, y - 36.0); if (q.x < 120.0) { float r = length(port); s = mix(s, vec3(0.55, 0.34, 0.14), smoothstep(1.0, 0.0, abs(r - 5.0) - 0.9)); s = mix(s, vec3(0.004, 0.010, 0.014), smoothstep(4.8, 3.8, r)); } float hawse = length((q - vec2(146.0, sheer + 34.0)) * vec2(1.0, 1.2)); s = mix(s, vec3(0.005), smoothstep(8.0, 6.5, hawse)); s += vec3(0.4, 0.2, 0.08) * smoothstep(2.0, 0.0, abs(hawse - 8.6)); s *= 0.45 + 0.75 * smoothstep(110.0, 0.0, y) + 0.5 * smoothstep(22.0, 0.0, edge - q.x);
  float post = max(abs(mod(q.x, 14.0) - 7.0) - 0.8, max(-y - 21.0, y)), rail = min(abs(y + 20.0), min(abs(y + 13.0), abs(y + 6.0))) - 0.7; float rails = max(min(post, rail), q.x - 178.0); float mast = rod(q, vec2(-60.0, -8.0), vec2(-190.0, -96.0)) - 4.0 + 0.016 * max(0.0, -q.x - 60.0); vec3 glow = s * (0.05 + 3.4 * lit);
  put(c, vec3(0.30, 0.13, 0.055) * (0.05 + 2.6 * lit), min(rails, mast), 0.8); put(c, glow, hull, 0.8); float under = q.y - floor_; vec3 mud = vec3(0.30, 0.27, 0.21) * (0.6 + 0.5 * noise(vec2(q.x * 0.06, under * 0.35))) * (0.05 + 1.7 * lit); c = mix(c, mud, smoothstep(-5.0, 5.0, under) * exp(-max(under, 0.0) / 34.0)); }
void angler(inout vec3 c, vec2 q, float t) {
  q.y += 5.0 * sin(t * 0.7); if (abs(q.x) > 240.0 || abs(q.y) > 200.0) return; vec2 bait = vec2(-72.0 + 5.0 * sin(t * 0.9), -38.0 + 6.0 * sin(t * 1.3)); float gl = length(q - bait), near_ = 0.95 * exp(-gl / 42.0);
  vec2 b = q - vec2(10, 0); float body = length(b / vec2(58.0, 42.0 - 9.0 * smoothstep(0.0, 60.0, b.x))) - 1.0; body *= 40.0; vec2 tail = q - vec2(66, 2); body = min(body, max(abs(tail.y + 2.0 * sin(t * 2.0 + tail.x * 0.05)) - 5.0 - 0.55 * max(0.0, tail.x - 6.0), max(-tail.x - 8.0, tail.x - 34.0 + 3.0 * cos(tail.y * 0.6)))); vec2 fin = spin(q - vec2(40, -38), 0.5); body = min(body, max(abs(fin.x) - 13.0 + 0.4 * fin.y, abs(fin.y) - 14.0));
  vec2 m = q - vec2(-34, 13); float open_ = 1.0 + 0.10 * sin(t * 0.8), mouth = max(length(m / vec2(37.0, 23.0 * open_)) - 1.0, -(m.x + 30.0) / 30.0) * 22.0; float skin = noise(q * 0.22) * 0.6 + 0.4 * noise(q * 0.8); vec3 s = vec3(0.17, 0.105, 0.080) * (0.35 + skin) * (1.0 + 0.8 * smoothstep(10.0, -35.0, q.y)); vec3 light_ = vec3(0.35, 0.95, 0.85) * near_ * 2.6 + vec3(1.0, 0.95, 0.8) * lit * 2.6 + 0.07; float spikes = smoothstep(0.75, 0.9, noise(q * 0.45)); put(c, s * light_ * (1.0 + spikes), body, 0.8); put(c, vec3(0.045, 0.006, 0.010) * light_, max(mouth, body - 1.0), 0.8);
  float a = atan(m.y / open_, m.x * 0.62), k = a / 0.24, id = floor(k), tooth = abs(fract(k) - 0.5), rr = length(m / vec2(37.0, 23.0 * open_)), len = 0.22 + 0.34 * hash(vec2(id, 4.0)); if (body < 1.0 && rr < 1.02) put(c, vec3(0.80, 0.86, 0.74) * light_, (1.0 - len - rr + tooth * 2.0 * len) * 16.0, 0.8);
  float eye = length(q - vec2(-8, -21)); put(c, vec3(0.55, 0.62, 0.45) * light_, eye - 6.0, 0.8); put(c, vec3(0.004), eye - 3.4, 0.7); vec2 A = vec2(2, -36), mid = vec2(-30, -86) + 0.3 * (bait - vec2(-72, -38)); float u = clamp(dot(q - A, bait - A) / dot(bait - A, bait - A), 0.0, 1.0); for (int i = 0; i < 3; i++) { vec2 z = mix(mix(A, mid, u), mix(mid, bait, u), u), z2 = 2.0 * mix(mid - A, bait - mid, u); u = clamp(u + dot(q - z, z2) / dot(z2, z2) * 0.8, 0.0, 1.0); } float line = length(q - mix(mix(A, mid, u), mix(mid, bait, u), u)); put(c, vec3(0.25, 0.16, 0.12) * light_, line - 1.4, 0.7); c += vec3(0.45, 1.0, 0.90) * (1.3 * smoothstep(6.0, 1.5, gl) + 0.55 * exp(-gl / 9.0) + 0.10 * exp(-gl / 24.0)) * (0.85 + 0.15 * sin(t * 3.0)); }
void main() {
  vec2 p = vUv * uSize; float W = uSize.x, H = uSize.y, t = uTime, sun = exp(-uDeep / 75.0), dusk = exp(-uDeep / 260.0), top = 64.0 - uDown * uStep;
  // Water, from the top down.
  float y = p.y / H; vec3 c = mix(vec3(0.0015, 0.0030, 0.0085), vec3(0.004, 0.030, 0.105), dusk); c = mix(c, mix(vec3(0.045, 0.42, 0.52), vec3(0.006, 0.125, 0.26), y), sun); c *= 1.25 - 0.55 * y;
  if (dusk > 0.008) { float ray = noise(vec2(p.x * 0.020 - p.y * 0.012 + t * 0.10, t * 0.13)) * noise(vec2(p.x * 0.055 - p.y * 0.026 - t * 0.12, 7.0)); c += vec3(0.35, 0.85, 0.85) * ray * ray * 1.9 * (0.15 * dusk + 0.85 * sun) * dusk * (1.0 - 0.75 * y); }
  // The bell and its lamp.
  bell = vec2(W * 0.5 + 9.0 * sin(t * 0.5) + uSwing * 20.0, 128.0); float on = smoothstep(90.0, 200.0, uDeep); vec2 l = spin(p - bell - vec2(0, 24), uSwing * 0.5 + 0.05 * sin(t * 0.37)); float cone = abs(l.x) / (26.0 + max(l.y, 0.0) * 0.64); lit = on * smoothstep(1.0, 0.25, cone) * smoothstep(-6.0, 20.0, l.y) * exp(-max(l.y, 0.0) / 430.0); if (lit > 0.004) c += vec3(0.20, 0.40, 0.42) * lit * (0.6 + 0.55 * noise(p * 0.017 + vec2(t * 0.05, uDown * uStep * 0.012))) * 0.36;
  // Who lives where.
  if (abs(uDown - 1.0) < 1.8) { vec2 f = at(p, 1.0, vec2(W * 0.5, 452.0), 0.8); if (abs(f.y) < 90.0) for (int i = 0; i < 16; i++) { float k = float(i), a = hash(vec2(k, 1.0)), b = hash(vec2(k, 2.0)), x = mod(a * (W + 90.0) + t * (26.0 + 9.0 * b), W + 90.0) - W * 0.5 - 45.0; vec2 q = f - vec2(x, (b - 0.5) * 120.0 + 9.0 * sin(t * 0.9 + a * 6.0 + x * 0.02)); if (abs(q.x) < 24.0 && abs(q.y) < 12.0) { q.y += sin(q.x * 0.25 + t * 7.0 + k) * 0.10 * max(0.0, 6.0 - q.x) * 0.35; fish(c, q / (0.9 + 0.6 * a), i % 3 == 0 ? vec3(0.75, 0.42, 0.08) : vec3(0.42, 0.60, 0.62)); } } }
  if (uDown > 2.0 && uDown < 5.6) { jelly(c, at(p, 4.0, vec2(W * 0.80 + 12.0 * sin(t * 0.3), 420.0 + 14.0 * sin(t * 0.5)), 0.85), 33.0, t, vec3(0.20, 0.55, 1.0)); jelly(c, at(p, 4.0, vec2(W * 0.15, 520.0 + 10.0 * sin(t * 0.44 + 2.0)), 0.7), 22.0, t * 1.15 + 2.0, vec3(0.75, 0.25, 0.95)); jelly(c, at(p, 3.0, vec2(W * 0.18 + 8.0 * sin(t * 0.4), 480.0), 0.75), 27.0, t * 0.9 + 4.0, vec3(0.10, 0.75, 0.80)); jelly(c, at(p, 4.0, vec2(W * 0.60, 560.0), 0.5), 12.0, t * 1.3 + 1.0, vec3(0.20, 0.80, 0.70)); }
  if (abs(uDown - 5.0) < 1.6) whale(c, at(p, 5.0, vec2(W * 0.5 - 155.0 - 14.0 * sin(t * 0.12), 500.0), 1.15), t);
  if (abs(uDown - 6.0) < 1.8) wreck(c, at(p, 6.0, vec2(W * 0.5, 452.0), 1.2)); if (abs(uDown - 7.0) < 1.6) angler(c, at(p, 7.0, vec2(W * 0.5 + 26.0, 505.0), 1.2), t);
  float bed = 1e5; if (uDown > 6.4) bed = 505.0 + (8.0 - uDown) * uStep + 13.0 * noise(vec2(p.x * 0.018, 1.0)) + 3.0 * noise(vec2(p.x * 0.09, 2.0)); if (p.y > bed - 3.0) { float dd = p.y - bed, g = noise(vec2(p.x * 0.10, dd * 0.55 + 2.0 * noise(p * 0.03))); vec3 s = vec3(0.42, 0.37, 0.27) * (0.55 + 0.5 * g) * (1.0 - 0.3 * smoothstep(0.75, 0.9, noise(vec2(p.x * 0.13, dd * 0.3)))); put(c, s * (0.03 + 2.1 * lit * exp(-dd / 130.0)), -dd, 1.6); }
  // Marine snow falls all the way down, and you only see it in the light.
  float spark = 0.0; for (int j = 0; j < uTouched; j++) { vec3 s = uStir[j]; float r = length(p - s.xy); if (s.z < 3.0 && r < 52.0) spark += smoothstep(52.0, 6.0, r) * exp(-s.z * 1.4) * smoothstep(0.0, 0.10, s.z + 0.04); }
  for (int i = 0; i < 3; i++) { float k = float(i), z = 1.0 + 0.55 * k; vec2 q = (p + vec2(6.0 * sin(t * 0.3 + k), uDown * uStep * (0.65 + 0.35 * k) - t * (5.0 + 3.0 * k))) / (30.0 * z), id = floor(q), f = fract(q) - 0.5, o = vec2(hash(id + k * 31.0), hash(id + k * 57.0 + 9.0)) - 0.5; float d = length(f - o * 0.7) * 30.0 * z, b = hash(id + k * 13.0 + 4.0), seen = smoothstep(1.0 + 0.5 * k, 0.2, d) * step(0.35, b); c += vec3(0.75, 0.90, 0.85) * seen * (0.55 * lit + 0.13 * sun + 0.018); c += vec3(0.10, 0.75, 1.0) * min(spark, 1.6) * (smoothstep(2.6, 0.0, d) * 1.3 * step(0.15, b) + 0.028) * (1.0 - 0.85 * sun); }
  // The surface, if it's still in sight.
  if (top > -30.0) { float wave = top + 3.5 * sin(p.x * 0.035 + t * 1.3) + 2.0 * sin(p.x * 0.081 - t * 1.9), over_ = wave - p.y; vec3 sky = mix(vec3(0.98, 0.62, 0.36), vec3(0.36, 0.60, 0.78), smoothstep(0.0, 110.0, over_)); sky += vec3(1.0, 0.75, 0.4) * exp(-length(p - vec2(W * 0.80, wave - 14.0)) / 26.0); c += vec3(0.8, 1.0, 0.95) * 0.55 * exp(-max(-over_, 0.0) / 5.0) * step(over_, 0.0); put(c, sky, -over_, 0.8); vec2 b = p - vec2(W * 0.5, top - 3.0 + 2.0 * sin(t * 1.1)); float hull = max(max(abs(b.x) - 52.0 + 0.9 * b.y, -b.y - 13.0), b.y - 9.0), cab = min(box(b - vec2(-14, -23), vec2(17, 11), 2.0), box(b - vec2(22, -26), vec2(1.6, 16), 0.5)); put(c, vec3(0.92, 0.88, 0.80), cab, 0.7); put(c, vec3(0.10, 0.20, 0.27), box(b - vec2(-14, -26), vec2(11, 4), 1.0), 0.7); put(c, vec3(0.62, 0.10, 0.05) * (1.0 - 0.4 * step(0.0, b.y)), hull, 0.7); }
  { float x = mix(W * 0.5, bell.x, clamp((p.y - top) / max(bell.y - top, 1.0), 0.0, 1.0)); if (p.y > top - 2.0 && p.y < bell.y - 24.0) put(c, vec3(0.30, 0.33, 0.33) * (0.10 + sun + 0.10 * on), abs(p.x - x) - 1.1, 0.6);
    vec2 q = spin(p - bell, uSwing * 0.5); float r = length(q), R = 25.0; vec3 lightOn = vec3(0.12 + 0.9 * sun + 0.10 * dusk); float legs = min(rod(vec2(abs(q.x), q.y), vec2(13, 18), vec2(20, 33)), rod(vec2(abs(q.x), q.y), vec2(20, 33), vec2(8, 33))) - 1.8; put(c, vec3(0.25, 0.25, 0.24) * lightOn, legs, 0.7); put(c, vec3(0.32, 0.31, 0.28) * lightOn, box(q - vec2(0, -26), vec2(6, 5), 2.0), 0.7);
    if (r < R + 1.0) { vec3 n = vec3(q / R, sqrt(max(0.0, 1.0 - r * r / (R * R)))); float up = dot(n, normalize(vec3(-0.45, -0.75, 0.45))); vec3 s = vec3(0.90, 0.58, 0.08) * (0.16 + 0.85 * max(up, 0.0)) * lightOn + vec3(1) * pow(max(up, 0.0), 24.0) * 0.35 * lightOn; s += vec3(0.02, 0.05, 0.07) * n.z; s *= 1.0 - 0.45 * smoothstep(1.2, 0.0, abs(q.y - 15.0)); float bolt = length(vec2(fract(atan(q.x, q.y + 2.0) / 0.5236) - 0.5, (length(q + vec2(0, 2)) - 16.2) / 7.0)); float port = length(q + vec2(0, 2)); s = mix(s, vec3(0.45, 0.40, 0.32) * lightOn * (1.0 - 0.5 * q.y / 14.0), smoothstep(0.8, -0.6, port - 13.8)); s = mix(s, vec3(1.0, 0.72, 0.34) * (0.30 + 0.85 * on) * (1.0 - 0.35 * smoothstep(4.0, 10.0, port)), smoothstep(0.8, -0.6, port - 10.4)); vec2 h = q - vec2(0.8, 2.5); s = mix(s, vec3(0.09, 0.035, 0.02), smoothstep(0.7, -0.6, max(min(length(h) - 3.7, length((h - vec2(0, 9)) / vec2(1.25, 1.0)) - 5.8), port - 10.4))); put(c, s, r - R, 0.7); } c += vec3(1.0, 0.68, 0.32) * on * (0.10 * exp(-max(r - 10.0, 0.0) / 16.0)); vec2 lamp = q - vec2(0, 27); put(c, vec3(0.30) * lightOn, box(lamp, vec2(7, 3.4), 1.4), 0.7); c += vec3(0.95, 1.0, 0.90) * on * (1.1 * smoothstep(7.0, 0.0, length(lamp * vec2(0.6, 1.0) - vec2(0, 4.0))) + 0.22 * exp(-length(lamp - vec2(0, 4)) / 15.0)); }
  // Bubbles go up from the bell.
  if (abs(p.x - bell.x) < 32.0 && p.y < bell.y) for (int i = 0; i < 7; i++) { float k = float(i), u = fract(t * 0.16 + k * 0.143), r = 1.6 + 2.6 * hash(vec2(k, 5.0)); vec2 q = p - bell - vec2((hash(vec2(k, 8.0)) - 0.5) * 34.0 + 6.0 * sin(t * 3.0 + k * 2.0), -18.0 - u * 170.0); float d = length(q); if (p.y > top + 4.0) c += vec3(0.6, 0.9, 0.9) * (0.10 + 0.6 * sun + 0.12 * on) * (smoothstep(1.0, 0.0, abs(d - r)) + 0.8 * smoothstep(1.3, 0.0, length(q + r * 0.35))) * (1.0 - u); }
  // The words. They wobble a bit, and where there's no daylight the lamp has to find them.
  vec2 wob = vec2(sin(p.y * 0.055 + t * 1.4), cos(p.x * 0.045 + t * 1.1)) * 0.7 / uSize; vec4 ink = texture(uPage, vUv + (p.y > 60.0 ? wob : vec2(0))); float see = max(max(sun * 1.6, 0.58 + 1.0 * lit), max(step(p.y, 60.0), step(H - 74.0, p.y) * step(7.5, uDown))); c = sqrt(max(c, 0.0)); c = c * (1.0 - ink.a) + ink.rgb * min(see, 1.0); outColor = vec4(c + (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 120.0, 1);
}`;
// #endregion sea

// #region run
let clock = 0, left = 26, was = null, swing = 0, spinning = 0, stirred = true;
const wake = () => { stirred = true; left = 26; scene?.wake(); }, STEP = 400, STOPS = 9;
page.addEventListener('scroll', wake, { passive: true });
const scene = pageScene(canvas, page, {
  name: 'deep-dive', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 1.9), look: sim.program(SEA) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ kit: k, page: tex, dt, W, H }) {
    const alive = !reduced.matches; if (alive) clock += dt; left -= dt; const top = page.scrollTop, moved = was === null ? 0 : top - was; was = top;
    // The bell hangs on a cable, so it lags when you scroll fast.
    if (alive) for (let r = Math.min(dt, 0.1); r > 0; r -= 0.008) { const s = Math.min(r, 0.008); spinning += (Math.sin(clock * 9) * Math.min(1, Math.abs(moved) / 60) * 6 - swing * 30 - spinning * 2.2) * s; swing += spinning * s; }
    let sparks = false; for (const s of stirs) { if (s[2] < 3) { s[2] += dt || 0.016; sparks = true; } }
    k.finish.run(k.look, { uPage: tex, uSize: [W, H], uDeep: metres(page), uDown: top / STEP, uStep: STEP, uTime: clock, uSwing: swing, uTouched: { int: sparks ? MOST : 0 }, uStir: { size: 3, list: new Float32Array(stirs.flat()) } }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || !!moved || sparks || (alive && left > 0);
  },
});
$('up').addEventListener('click', () => page.scrollTo({ top: 0, behavior: reduced.matches ? 'instant' : 'smooth' }));
// #endregion run
window.__deep = { get frames() { return scene.frames; }, get metres() { return metres(page); }, page };

// ---------------------------------------------------------------- live checks
const fixture = async (fn) => { const d = document.createElement('div'); d.className = 'dive'; d.style.cssText = 'position:fixed;left:-999px;top:0;width:200px;height:200px;overflow:auto'; const tall = document.createElement('div'); tall.style.height = '1000px'; d.append(tall); document.body.append(d); try { return await fn(d); } finally { d.remove(); } };
const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 40)); };
const tests = [
  { name: 'CSS turns scrolling into depth', expect: 'pass', why: 'Give the same animation to a scroller off the page, scroll it to the top, the middle and the end, and read --metres each time', run: async () => fixture(async (d) => { const got = []; for (const y of [0, 400, 800]) { d.scrollTop = y; await frames(3); got.push(metres(d)); } return need(got.join() === '0,1000,10935', `${got.join(' m, ')} m.`); }) },
  { name: 'It goes back up as well', expect: 'pass', why: 'Scroll that scroller to the end and then a quarter of the way down, where it should say 200', run: async () => fixture(async (d) => { d.scrollTop = 800; await frames(2); d.scrollTop = 200; await frames(3); return need(metres(d) === 200, `${metres(d)} m.`); }) },
  { name: 'Every stop has its words', expect: 'pass', why: 'Count the stops, and compare the depth in each heading with the one in the animation', run: async () => fixture(async (d) => { const says = [...page.querySelectorAll('section data')].map((x) => Number(x.value)); let ok = 0; for (const [i, m] of says.entries()) { d.scrollTop = 800 * i / (says.length - 1); await frames(2); if (metres(d) === m) ok++; } return need(ok === STOPS && says.length === STOPS, `${ok} of ${says.length} match.`); }) },
];
runTests($('tests'), supported ? tests : []);
