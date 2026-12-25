// An owl that's awake for as long as the page is keeping the screen on.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('night'), page = $('page'), keep = $('keep'), say = $('say'), owl = $('owl'), reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region lock
// The browser drops the lock whenever the page is hidden, so the page asks again when it's back.
let lock = null, asking = false;
async function hold() {
  if (!keep.checked) { await lock?.release(); return; } if (lock || asking || document.hidden) return; if (!navigator.wakeLock) { keep.checked = false; tell('This browser can’t keep the screen on'); return; }
  asking = true; try { const mine = await navigator.wakeLock.request('screen'); lock = mine; stir(); tell(); mine.addEventListener('release', () => { if (lock === mine) lock = null; stir(); tell(); }); } catch (e) { keep.checked = false; tell(e.name === 'NotAllowedError' ? 'The browser said no. Low battery?' : e.message); } finally { asking = false; } if (!keep.checked) await lock?.release();
}
function tell(text = lock ? 'The owl’s up, so your screen stays on' : 'The owl’s off, so your screen can sleep') { if (say.textContent !== text) say.textContent = text; wake(); }
keep.addEventListener('change', hold); document.addEventListener('visibilitychange', () => { if (!document.hidden) hold(); }); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion lock

// #region sleepy
// Without the lock it nods off a few seconds after you last touched the page, the way your phone does.
let clock = 0, touched = 0, lids = 0, sag = 0, one = 0, look = [0, 0], aim = [0, 0], glance = 3, blink = 3, tilt = 0, lean = 0;
/** How shut its eyes should be. 0 is wide open and 1 is asleep. */
export const drowsy = (locked, idle) => (locked ? 0 : idle < 2.5 ? 0.28 : Math.min(1, 0.28 + (idle - 2.5) / 5 * 0.72));
const stir = () => { touched = clock; wake(); }, near = (v, to, by) => v + (to - v) * by;
owl.addEventListener('click', () => { stir(); one = lock ? 0 : 1; lean = lean > 0 ? -0.30 : 0.30; });
page.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(), k = page.offsetWidth / r.width, x = (e.clientX - r.left) * k - page.offsetWidth / 2, y = (e.clientY - r.top) * k - 190, l = Math.hypot(x, y) || 1, far = Math.min(1, l / 130); aim = [x / l * far, y / l * far]; glance = clock + 2.5; if (lids < 0.9) stir(); }); page.addEventListener('pointerdown', stir);
// #endregion sleepy

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
float oval(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }
vec2 spin(vec2 p, float a) { return vec2(p.x * cos(a) + p.y * sin(a), p.y * cos(a) - p.x * sin(a)); }`;

// #region night
const NIGHT = COMMON + `
uniform vec2 uSize; uniform float uLow, uPerch;
float pine(vec2 p, float x, float top, float w) { float y = p.y - top; if (y < 0.0) return 0.0; float tier = fract(y / 23.0), half_ = w * (y / 230.0) * (0.55 + 0.6 * tier) + 5.0 * noise(vec2(p.x * 0.25, p.y * 0.35)) * min(1.0, y / 30.0); return smoothstep(1.2, -0.8, abs(p.x - x) - half_); }
void main() { vec2 p = vUv * uSize, m = vec2(uSize.x * 0.76, 92.0); vec3 c = mix(vec3(0.020, 0.035, 0.095), vec3(0.12, 0.20, 0.33), smoothstep(0.0, uLow, p.y)); vec2 g = p / 17.0, id = floor(g); float s = hash(id); if (s > 0.80) { float l = length((fract(g) - 0.5 - 0.7 * (vec2(hash(id + 3.0), hash(id + 6.0)) - 0.5)) * 17.0), R = 0.5 + 0.9 * hash(id + 9.0); c += vec3(0.80, 0.88, 1.0) * smoothstep(R + 0.6, R - 0.3, l) * (0.25 + 0.75 * hash(id + 1.0)) * smoothstep(320.0, 120.0, p.y); }
  float l = length(p - m); c += vec3(0.42, 0.50, 0.62) * (0.42 * exp(-max(l - 40.0, 0.0) / 42.0) + 0.16 * exp(-l / 150.0)); if (l < 41.0) { vec2 q = (p - m) / 41.0; float z = sqrt(max(0.0, 1.0 - dot(q, q))); float sea = smoothstep(0.46, 0.62, fbm(q * 1.9 + 4.4)); vec3 moon = mix(vec3(1.0, 0.98, 0.90), vec3(0.72, 0.75, 0.78), sea * 0.75) * (0.80 + 0.22 * z) * (0.94 + 0.10 * noise(q * 9.0)); c = mix(c, moon, smoothstep(41.0, 39.8, l)); } float cl = fbm(vec2(p.x * 0.007 + 2.0, p.y * 0.026)); c = mix(c, vec3(0.30, 0.37, 0.49), 0.42 * smoothstep(0.56, 0.78, cl) * smoothstep(300.0, 60.0, p.y));
  for (int k = 0; k < 3; k++) { float a = 0.0; for (int i = 0; i < 9; i++) { float x = (float(i) + 0.8 * hash(vec2(i, k))) * uSize.x / 8.0 - 20.0; a = max(a, pine(p, x, 210.0 + 45.0 * float(k) + 75.0 * hash(vec2(i, k + 5)), 72.0)); } c = mix(c, mix(vec3(0.115, 0.185, 0.27), vec3(0.018, 0.035, 0.058), float(k) / 2.0), a); } c = mix(c, vec3(0.014, 0.028, 0.048), smoothstep(uPerch + 6.0, uPerch + 40.0, p.y));
  // The branch it's sitting on.
  float mid = uPerch + 12.0 + 7.0 * sin(p.x * 0.012 + 0.6) + 2.5 * noise(vec2(p.x * 0.05, 1.0)), half_ = 13.0 + 5.0 * noise(vec2(p.x * 0.022, 7.0)) - 0.012 * p.x; float y = (p.y - mid) / half_; vec2 tw = p - vec2(uSize.x * 0.13, mid - 10.0); float side = abs(spin(tw, -0.95).y) - mix(5.0, 1.2, clamp(length(tw) / 62.0, 0.0, 1.0)); float twig = max(max(side, tw.y), length(tw) - 62.0); if (abs(y) < 1.0 || twig < 0.0) { float bark = fbm(vec2(p.x * 0.035, y * 2.2 + 0.4 * noise(p * 0.05))), crack = smoothstep(0.10, 0.0, abs(noise(vec2(p.x * 0.05, y * 3.6)) - 0.5)); float up = sqrt(max(0.0, 1.0 - y * y)) * 0.4 - y * 0.62; c = mix(vec3(0.085, 0.07, 0.07), vec3(0.27, 0.235, 0.22), bark) * (0.55 + 0.9 * max(up, 0.0)) * (1.0 - 0.6 * crack); c += vec3(0.32, 0.40, 0.50) * smoothstep(-0.62, -1.0, y) * (0.45 + 0.6 * bark); float moss = smoothstep(0.52, 0.66, fbm(p * vec2(0.03, 0.09) + 11.0)) * smoothstep(0.1, -0.7, y); c = mix(c, vec3(0.17, 0.27, 0.15) * (0.7 + 0.9 * noise(p * 0.7)), moss * 0.85); if (abs(y) >= 1.0) c = vec3(0.10, 0.09, 0.09) + vec3(0.18, 0.21, 0.26) * smoothstep(-3.0, -0.3, twig); }
  if (p.y > uLow) c = vec3(0.045, 0.065, 0.105) * (0.9 + 0.2 * noise(p * vec2(0.02, 0.8))); outColor = vec4(c, 1); }`;
// #endregion night

// #region feathers
const LOOK = COMMON + `
uniform sampler2D uPage, uNight; uniform vec2 uSize, uLook, uLids; uniform float uK, uPerch, uBreath, uTilt, uSag, uWarm, uLow, uFocus, uWide;
// Rows of feathers. The tip of each one hangs over the row below, round and pale at the end with a dark shaft.
vec3 plume(vec2 p, vec2 cell, vec3 a, vec3 b, float seed) { vec2 g = p / cell; float row = floor(g.y) - 1.0, over = 1.0; vec2 id = vec2(0), f = vec2(0); for (int k = 0; k < 2; k++) { float x = g.x + 0.5 * mod(row, 2.0); id = vec2(floor(x), row); f = vec2(fract(x) - 0.5 + 0.10 * (hash(id + seed) - 0.5) * (0.25 - pow(abs(fract(x) - 0.5), 2.0)) * 4.0, g.y - row); over = 1.12 + 0.62 * sqrt(max(0.0, 1.0 - 3.9 * f.x * f.x)) - f.y; if (k == 1 || over > 0.0) break; row += 1.0; }
  float w = abs(f.x), t = hash(id + seed + 3.0), y = f.y + 0.9 * w; vec3 c = mix(a, b, 0.10 + 0.30 * t + 0.55 * smoothstep(0.42, 0.06, over)); float bars = smoothstep(0.16, 0.08, abs(fract(y * 1.55 + 0.2 * t) - 0.5)); c = mix(c, a * 0.45, 0.60 * bars * smoothstep(0.10, 0.30, over)); c = mix(c, a * 0.35, smoothstep(0.055, 0.015, w) * smoothstep(0.02, 0.22, over) * 0.85); c *= 0.93 + 0.09 * sin((f.y + 1.5 * w) * 30.0); c *= 0.58 + 0.46 * smoothstep(0.35, 1.25, f.y); return c; }
void main() { vec2 full = vUv * uSize; vec3 c = texture(uNight, vUv).rgb; vec2 p = (full - vec2(uSize.x * 0.5, uPerch)) / uK; vec3 rim = vec3(0.62, 0.76, 0.98); vec2 L = normalize(vec2(0.62, -0.78));
  if (abs(p.x) < 125.0 && p.y > -330.0 && p.y < 44.0) {
    // The tail hangs behind the branch.
    float body = oval(p - vec2(0, -88.0 - uBreath), vec2(80.0 + 1.6 * uBreath, 100.0 + uBreath)); float side = oval(spin(vec2(abs(p.x) - 62.0, p.y + 88.0), 0.13), vec2(29, 92));
    if (body < 0.0 && p.y < 6.0) { vec2 q = (p - vec2(0, -88)) / vec2(80, 100); float z = sqrt(max(0.0, 1.0 - dot(q, q))); vec2 u = vec2(asin(clamp(q.x, -1.0, 1.0)) * 80.0, p.y); vec3 f = plume(u + vec2(0, -uBreath), vec2(19, 17), vec3(0.62, 0.44, 0.28), vec3(1.08, 0.96, 0.78), 1.0); float lit = 0.34 + 0.50 * z + 0.30 * max(0.0, dot(q, L)); c = f * lit * vec3(0.90, 0.92, 1.02); c += rim * 0.42 * smoothstep(0.62, 1.0, dot(q, L)) ; }
    if (side < 0.0 && p.y < 3.0) { vec2 u = spin(vec2(abs(p.x) - 62.0, p.y + 88.0), 0.13); float low = smoothstep(-20.0, 40.0, u.y); vec3 f = plume(vec2(u.x, u.y), mix(vec2(15, 14), vec2(13, 46), step(8.0, u.y)), vec3(0.40, 0.27, 0.18), vec3(0.88, 0.68, 0.47), 5.0 + step(0.0, p.x)); float z = sqrt(max(0.0, 1.0 - pow(abs(u.x / 29.0), 2.0))); float s = p.x > 0.0 ? 1.0 : 0.72; c = f * (0.40 + 0.52 * z) * s * vec3(0.90, 0.92, 1.02); c += rim * 0.60 * step(0.0, p.x) * smoothstep(-6.0, -0.5, side) * smoothstep(-16.0, 14.0, u.x); c *= 1.0 - 0.45 * smoothstep(-6.0, 0.0, side) * step(p.x, 0.0); }
    // Feet. Three claws each, over the top of the branch.
    for (int i = 0; i < 6; i++) { float x = (i < 3 ? -1.0 : 1.0) * 30.0 + (float(i % 3) - 1.0) * 11.5; vec2 q = p - vec2(x, 3.0); float t = clamp((q.y + 9.0) / 25.0, 0.0, 1.0); float d = abs(q.x - 1.8 * t * (float(i % 3) - 1.0)) - mix(5.6, 4.2, t); d = max(d, abs(q.y - 3.0) - 12.0); if (d < 0.0) c = mix(vec3(0.62, 0.52, 0.36), vec3(0.32, 0.26, 0.19), 0.5 + 0.5 * sin(q.y * 1.3)) * (0.95 - 0.06 * abs(q.x)); float cl = length(vec2((q.x - 1.8 * (float(i % 3) - 1.0)) * 1.7, q.y - 15.0 - 0.05 * q.x * q.x)) - 6.0; if (cl < 0.0 && q.y > 11.0) c = vec3(0.055) + 0.35 * smoothstep(-2.0, -5.0, cl) * step(q.x, 0.0); }
    // The head turns about the neck, and its features slide a little further than the head does.
    vec2 neck = vec2(0, -168.0 + 13.0 * uSag); vec2 h = spin(p - neck, uTilt) - vec2(0, -46.0 - uBreath); h.x -= uLook.x * 3.0; vec2 q = h / vec2(79, 66); float hd = oval(h, vec2(79, 66)); vec2 tq = vec2(abs(h.x) - 45.0, h.y + 48.0); float perk = 1.0 - 0.45 * uSag; float tuft = max(abs(spin(tq, 0.42).x) - 13.0 * clamp(1.0 + (tq.y) / (44.0 * perk), 0.0, 1.0), tq.y - 8.0); tuft = max(tuft, -tq.y - 44.0 * perk); float shade = smoothstep(26.0, -4.0, oval(p - neck - vec2(-3, -30), vec2(78, 66))); if (p.y > -200.0 && hd > 0.0 && body < 0.0) c *= 1.0 - 0.55 * shade;
    if (tuft < 0.0) { float n = noise(vec2(tq.x * 0.55, tq.y * 0.07)); c = mix(vec3(0.17, 0.125, 0.10), vec3(0.50, 0.39, 0.29), n) * vec3(0.72, 0.80, 0.98); c += rim * 0.55 * smoothstep(-3.5, -0.3, tuft) * step(0.0, h.x * tq.x + 60.0 * step(0.0, h.x)); }
    if (hd < 0.0) { float z = sqrt(max(0.0, 1.0 - dot(q, q))); vec3 f = plume(vec2(asin(clamp(q.x, -1.0, 1.0)) * 72.0, h.y), vec2(12, 10), vec3(0.46, 0.32, 0.21), vec3(0.96, 0.77, 0.56), 9.0); float lit = 0.36 + 0.52 * z + 0.30 * max(0.0, dot(q, L)); c = f * lit * vec3(0.90, 0.92, 1.02) + rim * 0.50 * smoothstep(0.66, 1.0, dot(q, L));
      vec2 e = h - vec2(uLook.x * 7.0, 4.0 + uLook.y * 5.0 + 5.0 * uSag); vec2 k = vec2(abs(e.x) - 32.0, e.y); float disc = length(k * vec2(1.0, 0.94)) - 38.0; bool right = e.x > 0.0;
      if (disc < 0.0 && abs(e.x) > 0.0) { float r = length(k), a = atan(k.y, k.x); float streak = noise(vec2(a * 26.0, r * 0.05)) * 0.6 + noise(vec2(a * 60.0, r * 0.10)) * 0.4; vec3 d = mix(vec3(0.90, 0.80, 0.64), vec3(0.58, 0.42, 0.29), smoothstep(16.0, 37.0, r + 9.0 * (streak - 0.5))); d *= 0.80 + 0.36 * streak; d = mix(d, vec3(0.13, 0.09, 0.075), smoothstep(-5.0, -1.5, disc + 2.5 * (streak - 0.5))); c = d * (0.50 + 0.40 * z + 0.12 * max(0.0, dot(q, L))) * vec3(0.86, 0.92, 1.04); c += vec3(0.42, 0.20, 0.03) * uWarm * exp(-max(r - 22.0, 0.0) / 9.0) * 0.55; c *= 1.0 - 0.45 * smoothstep(28.0, 21.0, r); }
      // White brows that meet over the beak.
      float brow = abs(k.y + 24.0 + 0.40 * (k.x + 12.0)) - 5.5 * smoothstep(34.0, -8.0, k.x) + 3.0 * noise(vec2(e.x * 0.5, e.y * 0.2)); if (brow < 0.0 && k.x > -32.5 && k.x < 34.0) c = mix(c, vec3(0.86, 0.88, 0.92) * (0.62 + 0.4 * noise(vec2(e.x * 0.7, e.y * 0.16))), smoothstep(0.0, -2.0, brow));
      float R = 22.0; float r = length(k); if (r < R + 2.5) { vec2 g = vec2(e.x - (right ? 32.0 : -32.0), e.y); float shut = right ? uLids.x : uLids.y; vec2 o = g - uLook * 3.2; float ir = length(o), a = atan(o.y, o.x); vec3 eye = mix(vec3(1.0, 0.70, 0.06), vec3(0.90, 0.30, 0.02), smoothstep(8.0, 20.0, ir)); eye *= 0.72 + 0.42 * noise(vec2(a * 14.0, ir * 0.18)); eye *= 0.80 + 0.35 * smoothstep(-R, R, g.y); eye *= 0.62 + 0.55 * uWarm; float pup = mix(11.5, 14.8, uWide); eye = mix(eye, vec3(0.012), smoothstep(pup + 0.9, pup - 0.5, ir)); eye *= 1.0 - 0.62 * smoothstep(8.0, -6.0, g.y + R * 0.75); eye += vec3(0.95, 0.98, 1.0) * smoothstep(4.6, 3.4, length(g - vec2(7.0, -8.0))) + 0.35 * smoothstep(2.6, 1.4, length(g - vec2(-7.0, 7.5)));
        float line = -R - 2.0 + (2.0 * R + 1.0) * shut * 0.86 + 0.016 * g.x * g.x * (shut * 1.6 - 1.0); if (g.y < line) { eye = mix(vec3(0.62, 0.50, 0.38), vec3(0.80, 0.70, 0.56), smoothstep(-R, line, g.y)) * (0.58 + 0.30 * noise(vec2(g.x * 0.9, g.y * 0.25))) * vec3(0.80, 0.86, 1.0); eye *= 1.0 - 0.45 * smoothstep(3.0, 0.0, line - g.y); } float under = R + 1.0 - 11.0 * shut - 0.010 * g.x * g.x * (1.0 - shut); if (g.y > max(under, line)) { eye = vec3(0.66, 0.55, 0.42) * (0.50 + 0.25 * noise(g * 0.8)) * vec3(0.80, 0.86, 1.0); } if (abs(g.y - line) < 1.3 && shut > 0.08) eye = vec3(0.05, 0.035, 0.03);
        c = mix(vec3(0.035, 0.025, 0.02), eye, smoothstep(R + 0.6, R - 0.8, r)); }
      vec2 b = e - vec2(uLook.x * 2.0, 23.0); float bw = 9.5 * sqrt(max(0.0, 1.0 - pow(abs((b.y - 2.0) / 17.0), 1.6))) * (b.y > 2.0 ? 0.86 : 1.0); if (abs(b.x) < bw && abs(b.y - 2.0) < 17.0) { c = mix(vec3(0.16, 0.14, 0.13), vec3(0.50, 0.46, 0.40), 0.5 - 0.5 * b.x / 9.5) * (1.10 - 0.02 * (b.y + 15.0)); c += 0.45 * smoothstep(2.0, 0.4, abs(b.x + 2.0 - 0.03 * b.y)) * smoothstep(14.0, -6.0, b.y); if (length(vec2(abs(b.x) - 4.2, b.y + 6.0)) < 1.4) c = vec3(0.03); } } }
  if (uFocus > 0.0) c = mix(c, vec3(1.0, 0.83, 0.3), smoothstep(2.4, 1.2, abs(oval(p + vec2(0, 118), vec2(108, 145))))); vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1); }`;
// #endregion feathers

// #region run
let stirred = true; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'wake-owl', status: $('status'),
  setup({ sim, W, H, w }) { const low = page.querySelector('.low').offsetTop, perch = low - 78, k = { finish: new SharpFinish(sim, W, H, w, 2), look: sim.program(LOOK), night: sim.target(Math.round(W * 1.8), Math.round(H * 1.8), 'rgba8', 'linear'), low, perch, k: Math.min(1.12, Math.max(0.9, W / 412)) }, p = sim.program(NIGHT); sim.run(p, k.night, { uSize: [W, H], uLow: low, uPerch: perch }); sim.gl.deleteProgram(p.p); k.free = () => { k.finish.free(); sim.free(k.night); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    clock += dt; const calm = reduced.matches, want = calm ? (lock ? 0 : 1) : drowsy(!!lock, clock - touched), quick = (n) => (calm ? 1 : 1 - Math.exp(-dt * n)); lids = near(lids, want, quick(lids > want ? 9 : 2.2)); sag = near(sag, want > 0.95 ? 1 : 0, quick(1.6)); one = Math.max(0, one - dt / 1.6); lean = lock || clock - touched < 2.5 ? lean : 0; tilt = near(tilt, lids > 0.9 ? 0.05 : lean, quick(5)); if (!calm && clock > glance) { glance = clock + 1.2 + Math.random() * 2.8; aim = [(Math.random() - 0.5) * 1.6, (Math.random() - 0.4) * 0.9]; } const to = lids > 0.85 ? [0, 0.4] : aim; look = look.map((v, i) => near(v, to[i], quick(11)));
    if (clock > blink + 0.22) blink = clock + 2 + Math.random() * 4; const shut = calm ? 0 : Math.max(0, 1 - Math.abs(clock - blink - 0.11) / 0.11), breath = calm ? 0 : 1.7 * Math.sin(clock * (1.1 + 0.7 * (1 - lids))), eye = (peek) => Math.max(lids * (1 - peek * Math.min(1, one * 3)), shut);
    k.finish.run(k.look, { uPage: tex, uNight: k.night, uSize: [W, H], uLook: look, uLids: [eye(1), eye(0)], uK: k.k, uPerch: k.perch, uBreath: breath, uTilt: tilt, uSag: sag, uWarm: lock ? 1 : 0.35, uWide: lock ? 1 : 0, uLow: k.low, uFocus: owl.matches(':focus-visible') ? 1 : 0 }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || !calm;
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); tell();
// #endregion run
window.__owl = { get frames() { return scene.frames; }, get at() { return { lids, sag, lock: !!lock, clock, touched }; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page can keep the screen on', expect: 'pass', why: 'Ask for a screen wake lock and let go of it', run: async () => { if (!navigator.wakeLock) return { status: 'info', detail: 'This browser has no Screen Wake Lock.' }; try { const l = await navigator.wakeLock.request('screen'), on = !l.released; await l.release(); return need(on && l.released, 'It was held, and then released.'); } catch (e) { return { status: 'info', detail: `The browser said no: ${e.message}` }; } } },
  { name: 'It says when it’s been let go', expect: 'pass', why: 'Release a lock and wait for its event', run: async () => { if (!navigator.wakeLock) return { status: 'info', detail: 'This browser has no Screen Wake Lock.' }; try { const l = await navigator.wakeLock.request('screen'), heard = new Promise((r) => l.addEventListener('release', () => r(true), { once: true })); await l.release(); return need(await Promise.race([heard, new Promise((r) => setTimeout(() => r(false), 1000))]), 'The release event came.'); } catch (e) { return { status: 'info', detail: `The browser said no: ${e.message}` }; } } },
  { name: 'The owl nods off without it', expect: 'pass', why: 'Work out how shut its eyes are after 0, 5 and 10 seconds, with and without the lock', run: () => { const a = [0, 5, 10].map((s) => drowsy(false, s)), b = [0, 5, 10].map((s) => drowsy(true, s)); return need(a[0] < a[1] && a[1] < a[2] && a[2] === 1 && b.every((x) => x === 0), `${a.map((x) => `${Math.round(x * 100)}%`).join(', ')} without it, and 0% with it.`); } },
];
runTests($('tests'), supported ? tests : []);
