// A garden grown by CSS random(). The style sheet rolls every flower and butterfly, and the shader draws what it's told.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('garden'), page = $('page'), bed = $('bed'), count = $('count'), reduced = matchMedia('(prefers-reduced-motion: reduce)'), COUNT = 9, CAN = CSS.supports('width', 'random(1px, 2px)');

// #region read
// A new element gets a new roll. After that its numbers stay put, so they only need reading once.
const num = (css, name) => parseFloat(css.getPropertyValue(name)) || 0;
export function wings(el) { const c = getComputedStyle(el); return ['--hue', '--second', '--size', '--tail', '--eye', '--edge', '--turn', '--bars'].map((n) => num(c, n)); }
export function flower(el) { const c = getComputedStyle(el); return ['--bloom', '--petals', '--wide', '--lean'].map((n) => num(c, n)); }
const plots = []; let gone = 0;
function hatch(plot, from) { const el = document.createElement('button'); el.type = 'button'; el.setAttribute('aria-label', 'Butterfly. Let it go'); plot.li.replaceChildren(el); const fly = { el, w: wings(el), t: from ? 0 : 1, from: from ?? null, away: false, seed: Math.random() * 9 }; plot.fly = fly; el.addEventListener('click', () => release(plot)); return fly; }
function grow() { gone = 0; bed.replaceChildren(); plots.length = 0; for (let i = 0; i < COUNT; i++) { const li = document.createElement('li'); li.style.setProperty('--col', i % 3); li.style.setProperty('--row', Math.floor(i / 3)); bed.append(li); const plot = { li, f: flower(li), leaving: null }; plots.push(plot); hatch(plot); } planted = false; dyed = false; tell(); wake(); }
// #endregion read

// #region release
const edge = (at) => [at[0] < page.offsetWidth / 2 ? -90 : page.offsetWidth + 90, at[1] - 120 - Math.random() * 160];
function release(plot) { if (plot.leaving || !plots.includes(plot)) return; const at = spot(plot); gone++; tell(); if (reduced.matches) { hatch(plot); dyed = false; wake(); return; } plot.leaving = { ...plot.fly, t: 0, at, to: edge(at) }; const had = plot.fly.el === document.activeElement; const next = hatch(plot, edge([page.offsetWidth - at[0], at[1]])); next.t = -0.9; if (had) next.el.focus({ preventScroll: true }); dyed = false; wake(); }
function tell() { const text = gone ? `${gone} let go` : 'Tap one to let it go'; if (count.textContent !== text) count.textContent = text; }
const spot = (plot) => [plot.li.offsetLeft + plot.li.offsetWidth / 2, plot.li.offsetTop + plot.li.offsetHeight / 2], ease = (t) => t * t * (3 - 2 * t);
$('all').addEventListener('click', () => plots.forEach((p, i) => setTimeout(() => release(p), reduced.matches ? 0 : i * 90))); $('again').addEventListener('click', grow); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion release

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
vec3 hue(float h, float s, float v) { vec3 k = clamp(abs(fract(h / 360.0 + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1), k * k * (3.0 - 2.0 * k), s); }
vec2 spin(vec2 p, float a) { return vec2(p.x * cos(a) + p.y * sin(a), p.y * cos(a) - p.x * sin(a)); }`;

// #region wings
// Half of each butterfly, side by side in one picture. The other half's the same half in a mirror.
const WINGS = COMMON + `
uniform vec4 uA[${COUNT * 2}], uB[${COUNT * 2}];
float oval(vec2 p, vec2 at, vec2 r, float a) { p = spin(p - at, a); return (length(p / r) - 1.0) * min(r.x, r.y); }
void main() { vec2 g = vec2(vUv.x * ${COUNT}.0, vUv.y * 2.0); int id = int(g.x) + ${COUNT} * int(g.y); vec4 A = uA[id], B = uB[id]; vec2 p = vec2(fract(g.x) * 1.12, (fract(g.y) - 0.46) * 2.3); float r = length(p), a = atan(p.y, p.x + 0.02);
  float ripple = 0.012 * sin(a * 21.0 + B.w * 7.0); vec2 q = p; q.y += 0.10 * q.x * q.x; float fore = oval(q, vec2(0.52, -0.40), vec2(0.62, 0.285), -0.72) + ripple; fore = max(fore, -(oval(p, vec2(1.10, -0.16), vec2(0.36, 0.30), 0.0)) * 0.8); float hind = oval(p, vec2(0.37, 0.34), vec2(0.42, 0.335), 0.62) + ripple * 1.6;
  if (A.w > 0.45) { vec2 t = p - vec2(0.46, 0.58); float along = clamp(t.y / (0.55 * A.w), 0.0, 1.0); hind = min(hind, length(t - vec2(0.10 * along * along, along * 0.55 * A.w)) - mix(0.055, 0.035, along) - 0.02 * smoothstep(0.7, 1.0, along)); }
  bool front = fore < 0.0; float d = min(fore, hind); if (d > 0.012) { outColor = vec4(0); return; } float in_ = front ? -fore : -hind;
  vec3 one = hue(A.x, 0.82, 0.93), two = hue(A.y, 0.88, 0.86), ink = mix(vec3(0.055, 0.035, 0.04), two * 0.16, 0.5); vec3 c = mix(one, two, smoothstep(0.15, 0.85, r + 0.12 * fbm(p * 5.0))); c *= 0.86 + 0.22 * fbm(vec2(a * 9.0, r * 22.0)); c = mix(c, c * 0.45 + ink * 0.4, smoothstep(0.24, 0.0, r));
  // Bars across the front wing, then a dark edge with pale dots in it.
  float wave = 0.02 * sin(a * 19.0); if (front && B.w > 0.35) c = mix(c, ink, smoothstep(0.02, 0.0, abs(r - 0.52 - wave) - 0.045 * B.w) * 0.92); if (front && B.w > 0.7) c = mix(c, ink, smoothstep(0.02, 0.0, abs(r - 0.32 - wave) - 0.03) * 0.92);
  float rim = 0.035 + 0.13 * B.y; c = mix(c, ink, smoothstep(rim + 0.03, rim - 0.02, in_ + 0.016 * sin(a * 25.0)));
  float vein = front ? a * 7.2 + 0.4 : a * 6.4; float v = abs(fract(vein) - 0.5) / 7.0 * r; c = mix(c, ink, smoothstep(0.012, 0.004, abs(fract(vein + 0.5) - 0.5) / 7.0 * r) * smoothstep(0.10, 0.20, r) * 0.80);
  if (rim > 0.075) { float at = in_ - rim * 0.50, dot_ = length(vec2(at, v)); c = mix(c, mix(vec3(1.0, 0.97, 0.88), one, 0.15), smoothstep(0.027, 0.016, dot_)); }
  if (B.x > 0.38) { vec2 e = front ? vec2(0.60, -0.47) : vec2(0.46, 0.38); float R = (front ? 0.075 : 0.115) * (0.65 + 0.6 * B.x), l = length(p - e); if (!front || B.x > 0.68) { c = mix(c, ink, smoothstep(R + 0.02, R, l)); c = mix(c, hue(A.x + 40.0, 0.55, 1.0), smoothstep(0.012, 0.0, abs(l - R * 0.78) - R * 0.12)); c = mix(c, hue(A.y + 190.0, 0.75, 0.80), smoothstep(R * 0.56, R * 0.46, l)); c = mix(c, vec3(1), smoothstep(R * 0.2, R * 0.1, length(p - e + R * vec2(0.16, 0.2)))); } }
  if (!front) c *= 1.0 - 0.45 * smoothstep(0.075, 0.0, fore); float keep = smoothstep(0.012, -0.004, d); outColor = vec4(c, keep); }`;
// #endregion wings

// #region flowers
const BED = COMMON + `
uniform vec2 uSize; uniform vec4 uF[${COUNT}], uG[${COUNT}]; uniform float uLow, uK;
vec4 leaf(vec2 q, float len, float wide) { float t = q.x / len; if (t < 0.0 || t > 1.0) return vec4(0); float w = wide * sin(3.1416 * pow(t, 0.75)); float d = abs(q.y) - w; if (d > 0.6) return vec4(0); float rib = smoothstep(1.2, 0.3, abs(q.y)), side = smoothstep(0.8, 0.2, abs(fract((q.x - abs(q.y) * 1.2) / 7.0) - 0.5) * 7.0); vec3 c = mix(vec3(0.16, 0.36, 0.17), vec3(0.42, 0.60, 0.25), 0.5 + 0.5 * q.y / max(w, 1.0)); c = mix(c, vec3(0.62, 0.76, 0.40), max(rib * 0.7, side * 0.18)); return vec4(c, smoothstep(0.6, -0.5, d)); }
void main() { vec2 p = vUv * uSize; vec3 c = mix(vec3(0.80, 0.90, 0.86), vec3(0.40, 0.58, 0.36), smoothstep(0.0, uLow, p.y + 40.0 * (fbm(p * 0.008) - 0.5))); c = mix(c, vec3(1.0, 0.95, 0.76), 0.75 * exp(-length(p - vec2(uSize.x * 0.80, 20.0)) / 190.0));
  // The far end of the garden, out of focus.
  for (int k = 0; k < 3; k++) { float cell = 96.0 - float(k) * 22.0; vec2 g = p / cell + float(k) * 7.3; vec2 id = floor(g); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 j = id + vec2(x, y); float h = hash(j + float(k) * 31.0); if (h < 0.38) continue; vec2 at = j + 0.5 + 0.6 * (vec2(hash(j + 3.0), hash(j + 8.0)) - 0.5); float R = 0.20 + 0.26 * hash(j + 5.0), l = length(g - at); vec3 t = h > 0.80 ? hue(320.0 + 70.0 * hash(j + 2.0), 0.38, 1.0) : h > 0.66 ? vec3(1.0, 0.95, 0.72) : mix(vec3(0.34, 0.55, 0.32), vec3(0.76, 0.86, 0.48), hash(j + 1.0)); c = mix(c, t, 0.26 * smoothstep(R, R - 0.07, l) * (0.80 + 0.5 * smoothstep(R - 0.12, R, l))); } }
  float grass = 0.0; for (int k = 0; k < 3; k++) { float s = 11.0 - 2.5 * float(k), id = floor(p.x / s + float(k) * 0.37), top = uLow - (34.0 + 46.0 * hash(vec2(id, k))) + float(k) * 16.0; float t = (uLow - p.y) / max(uLow - top, 1.0); if (t < 1.0) { float x = (fract(p.x / s + float(k) * 0.37) - 0.5) * s - 5.0 * t * t * (hash(vec2(id, 9.0)) - 0.5) * 2.0; float d = abs(x) - s * 0.42 * (1.0 - t); if (d < 0.4) c = mix(c, mix(vec3(0.10, 0.24, 0.11), vec3(0.42, 0.60, 0.22), t) * (0.8 + 0.4 * hash(vec2(id, 4.0))) * (1.0 + 0.12 * x), smoothstep(0.4, -0.3, d)); } }
  // Stems first, back row to front row, then the flower on top of each.
  for (int i = 0; i < ${COUNT}; i++) { vec4 f = uF[i], g = uG[i]; vec2 at = f.xy; float R = g.z * uK, t = clamp((p.y - at.y) / (uLow - at.y), 0.0, 1.0); float foot = at.x + g.w * 0.9 + 14.0 * (hash(vec2(i, 2.0)) - 0.5); float x = mix(at.x, foot, t * t * (3.0 - 2.0 * t)); if (p.y > at.y && p.y < uLow) { float d = abs(p.x - x) - 2.1 - t; if (d < 0.6) c = mix(c, mix(vec3(0.52, 0.68, 0.32), vec3(0.17, 0.36, 0.16), 0.5 + 0.35 * (p.x - x) / 2.6), smoothstep(0.6, -0.4, d)); }
    for (int s = 0; s < 2; s++) { float side = s == 0 ? 1.0 : -1.0, ty = at.y + R + 16.0 + float(s) * 24.0 + 12.0 * hash(vec2(i, s)); if (ty > uLow - 20.0) continue; float tt = clamp((ty - at.y) / (uLow - at.y), 0.0, 1.0); vec2 root = vec2(mix(at.x, foot, tt * tt * (3.0 - 2.0 * tt)), ty); vec2 q = p - root; q.x *= side; q = spin(q, -0.45 - 0.3 * hash(vec2(i, s + 4))); q.y += 0.006 * q.x * q.x; vec4 l = leaf(q, 30.0 * uK + 8.0, 6.5); c = mix(c, l.rgb, l.a); }
    vec2 q = p - at; float l = length(q * vec2(1.0, 1.10)); if (l < R * 1.7) { c *= 1.0 - 0.30 * smoothstep(R * 1.35, R * 0.6, length(q - vec2(3, 8))); vec3 col = hue(g.x, 0.62, 0.99); for (int ring = 0; ring < 2; ring++) { float n = max(1.0, floor(g.y)), aa = atan(q.y * 1.1, q.x) + float(ring) * 3.1416 / n + float(i), k = floor(aa / 6.2832 * n), w = (fract(aa / 6.2832 * n) - 0.5) * 2.0; float len = R * (ring == 0 ? 1.0 : 0.80) * (0.92 + 0.16 * hash(vec2(k + 20.0 * float(ring), i))); float shape = len * pow(max(0.0, 1.0 - pow(abs(w), 2.6)), 0.42) * (1.0 - 0.07 * smoothstep(0.25, 0.0, abs(w))); float d = l - shape; float body = smoothstep(0.8, -0.6, d); vec3 pc = mix(col, col * vec3(0.72, 0.45, 0.62), smoothstep(R * 0.75, R * 0.1, l)); pc = mix(pc, vec3(1), 0.30 * smoothstep(0.4, 1.0, l / R)); pc *= 0.90 + 0.12 * cos(w * 14.0) * smoothstep(0.0, 0.5, l / R); pc *= 0.82 + 0.22 * (1.0 - abs(w)) - 0.10 * w * sin(aa); if (ring == 1) c *= 1.0 - 0.28 * smoothstep(R * 0.25, 0.0, max(d, 0.0)) * step(l, R); c = mix(c, pc, body); }
      float eye = R * 0.27; if (l < eye) { vec2 u = q / 3.0; vec2 f2 = fract(u + 0.5 * vec2(mod(floor(u.y), 2.0), 0)) - 0.5; c = mix(vec3(0.82, 0.50, 0.08), vec3(1.0, 0.86, 0.30), 1.0 - dot(f2, f2) * 3.0) * (1.05 - 0.5 * smoothstep(eye * 0.5, eye, l) + 0.25 * dot(-q / eye, vec2(0.4, 0.6))); } } }
  if (p.y > uLow) { c = mix(vec3(0.26, 0.17, 0.11), vec3(0.17, 0.11, 0.075), (p.y - uLow) / 100.0) * (0.8 + 0.4 * fbm(p * 0.10)); vec2 g = p / 9.0, id = floor(g); float l = length((fract(g) - 0.5 - 0.4 * (vec2(hash(id), hash(id + 4.0)) - 0.5)) * vec2(1.0, 1.3)); c = mix(c, vec3(0.42, 0.33, 0.25), smoothstep(0.02, -0.02, l - 0.20 * hash(id + 2.0))); } outColor = vec4(c, 1); }`;
// #endregion flowers

// #region butterflies
const LOOK = COMMON + `
uniform sampler2D uPage, uBed, uWings; uniform vec2 uSize; uniform vec4 uFly[${COUNT * 2}], uPose[${COUNT * 2}]; uniform vec3 uFocus; uniform float uLow;
vec4 wing(vec2 q, float i, float open, float row) { float c = max(cos(open), 0.06); vec2 u = vec2(abs(q.x) / c, q.y + 0.10 * sin(open) * abs(q.x) / c); if (u.x > 1.1 || u.y < -1.05 || u.y > 1.20) return vec4(0); return textureLod(uWings, vec2((i + clamp(u.x / 1.12, 0.004, 0.99)) / ${COUNT}.0, (clamp(u.y / 2.3 + 0.46, 0.01, 0.99) + row) * 0.5), 0.0); }
void main() { vec2 p = vUv * uSize; vec3 c = texture(uBed, vUv).rgb;
  for (int n = 0; n < ${COUNT * 2}; n++) { vec4 f = uFly[n], s = uPose[n]; if (f.z <= 0.0) continue; vec2 d = p - f.xy; float R = f.z, lift = s.y; if (abs(d.x) > R * 1.5 + 60.0 * lift || abs(d.y) > R * 1.5 + 70.0 * lift + 14.0) continue; float i = float(n % ${COUNT}), row = float(n / ${COUNT});
    vec2 q = spin(d, f.w) / R, sh = spin(d - vec2(5, 9) - vec2(26, 44) * lift, f.w) / R; float far = wing(sh, i, s.x, row).a; if (p.y < uLow + 30.0) c *= 1.0 - far * mix(0.42, 0.12, lift);
    vec4 w = wing(q, i, s.x, row); float tilt = q.x > 0.0 ? 0.92 - 0.42 * sin(s.x) : 1.06 - 0.10 * sin(s.x); if (w.a > 0.0) { vec3 g = w.rgb * tilt; g += 0.16 * vec3(0.8, 0.9, 1.0) * pow(max(0.0, 1.0 - abs(abs(q.x) * 1.4 + q.y * 0.7 - 0.2 + 1.2 * sin(s.x))), 3.0); c = mix(c, g, w.a); }
    // The body: a head, a furry middle and a long tail end, with two feelers.
    float y = q.y; float fat = 0.050 * smoothstep(-0.32, -0.22, y) * (y < 0.05 ? 1.25 : mix(1.15, 0.45, smoothstep(0.05, 0.52, y))) * smoothstep(0.56, 0.50, y); float bd = abs(q.x) - fat; float head = length(q - vec2(0, -0.31)) - 0.052; bd = min(bd, head); if (bd < 0.02 && y > -0.5 && y < 0.6) { float fur = noise(vec2(q.x * 60.0, y * 38.0)); vec3 b = mix(vec3(0.09, 0.065, 0.06), vec3(0.42, 0.32, 0.24), 0.55 * fur * smoothstep(0.0, -0.05, bd) + 0.15); b *= y > 0.06 ? 0.75 + 0.4 * smoothstep(0.3, 0.6, abs(fract(y * 13.0) - 0.5) * 2.0) : 1.0; c = mix(c, b, smoothstep(0.014, -0.010, bd)); }
    if (y < -0.32 && y > -0.80) { float t = (-0.32 - y) / 0.46, x = 0.02 + 0.22 * t * t + 0.05 * t; float an = abs(abs(q.x) - x) * R; c = mix(c, vec3(0.09, 0.06, 0.055), smoothstep(1.0, 0.3, an) * step(t, 1.0)); c = mix(c, vec3(0.09, 0.06, 0.055), smoothstep(2.4, 1.5, length(vec2(abs(q.x) - 0.29, y + 0.78) * R))); } }
  if (uFocus.z > 0.0) c = mix(c, vec3(1), smoothstep(2.0, 1.0, abs(length(p - uFocus.xy) - uFocus.z))); vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 210.0, 1); }`;
// #endregion butterflies

// #region run
let stirred = true, planted = false, dyed = false, clock = 0; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'random-garden', status: $('status'),
  setup({ sim, W, H, w }) { const low = page.querySelector('.low').offsetTop - 2, k = { finish: new SharpFinish(sim, W, H, w, 2), look: sim.program(LOOK), bedding: sim.program(BED), dye: sim.program(WINGS), bed: sim.target(Math.round(W * 1.8), Math.round(H * 1.8), 'rgba8', 'linear'), wings: sim.target(COUNT * 150, 2 * 300, 'rgba8', 'linear'), low, k: Math.min(1.15, W / 412) }; planted = dyed = false; k.free = () => { k.finish.free(); sim.free(k.bed, k.wings); for (const p of [k.look, k.bedding, k.dye]) sim.gl.deleteProgram(p.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    clock += dt; const v4 = (a) => ({ size: 4, list: new Float32Array(a) }); if (!planted) { planted = true; sim.run(k.bedding, k.bed, { uSize: [W, H], uLow: k.low, uK: k.k, uF: v4(plots.flatMap((p) => [...spot(p), 0, 0])), uG: v4(plots.flatMap((p) => p.f)) }); }
    const fly = [], pose = [], a = [], b = []; let moving = false;
    for (const leaving of [false, true]) for (const p of plots) { const f = leaving ? p.leaving : p.fly; if (!f) { fly.push(0, 0, 0, 0); pose.push(0, 0, 0, 0); a.push(0, 0, 0, 0); b.push(0, 0, 0, 0); continue; } const w = f.w; a.push(w[0], w[1], w[2], w[3]); b.push(w[4], w[5], 0, w[7]); const home = f.at ?? spot(p); let at = home, open, lift = 0, turn = w[6] * Math.PI / 180;
      if (leaving || f.t < 1) { moving = true; f.t += dt / (leaving ? 2.4 : 2.1); const raw = Math.max(0, Math.min(1, f.t)), t = leaving ? raw * raw * 0.6 + raw * 0.4 : 1 - ease(raw), end = leaving ? f.to : f.from, wob = Math.sin(3.1416 * Math.min(1, t * 1.4)); at = [home[0] + (end[0] - home[0]) * t + 24 * wob * Math.sin(clock * 5 + f.seed), home[1] + (end[1] - home[1]) * t + 17 * wob * Math.sin(clock * 7.3 + f.seed * 2)]; lift = Math.min(1, t * 3); open = 0.62 + 0.66 * Math.sin(clock * 27 + f.seed) * Math.min(1, lift * 2 + 0.15); turn = turn * (1 - lift) + lift * (Math.atan2(end[1] - home[1], end[0] - home[0]) + (leaving ? Math.PI / 2 : -Math.PI / 2)) * 0.6 + 0.2 * lift * Math.sin(clock * 4 + f.seed); if (leaving && f.t >= 1) { p.leaving = null; dyed = false; } }
      else open = num(getComputedStyle(f.el), '--open') * Math.PI / 180;
      fly.push(...at, 46 * w[2] * k.k * (1 + 0.25 * lift), turn); pose.push(open, lift, 0, 0); }
    if (!dyed) { dyed = true; sim.run(k.dye, k.wings, { uA: v4(a), uB: v4(b) }); } const on = plots.find((p) => p.fly.el.matches(':focus-visible'));
    k.finish.run(k.look, { uPage: tex, uBed: k.bed, uWings: k.wings, uSize: [W, H], uFly: v4(fly), uPose: v4(pose), uFocus: on ? [...spot(on), 56 * k.k] : [0, 0, 0], uLow: k.low }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || moving || !reduced.matches;
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); grow(); if (!CAN) $('count').textContent = 'No CSS random() here';
// #endregion run
window.__garden = { get frames() { return scene.frames; }, plots, grow };

// ---------------------------------------------------------------- live checks
const roll = (css, n, fn) => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-900px;top:0'; const style = document.createElement('style'); style.textContent = `.roll-check i { display: block; ${css} }`; box.className = 'roll-check'; box.append(style); for (let i = 0; i < n; i++) box.append(document.createElement('i')); document.body.append(box); try { return fn([...box.querySelectorAll('i')]); } finally { box.remove(); } }, wide = (el) => parseFloat(getComputedStyle(el).width);
const tests = [
  { name: 'The browser has random()', expect: 'pass', why: 'Ask CSS.supports()', run: () => need(CAN, 'It does.') },
  { name: 'Every element gets its own roll', expect: 'pass', why: 'Give twenty boxes one rule and count the widths', run: () => roll('width: random(10px, 90px)', 20, (a) => { const w = a.map(wide), n = new Set(w).size; return need(n > 15 && w.every((x) => x >= 10 && x <= 90), `${n} different widths, all from 10 to 90 px.`); }) },
  { name: 'A roll stays put', expect: 'pass', why: 'Read a width, change something else about the box, and read it again', run: () => roll('width: random(10px, 90px)', 1, ([e]) => { const a = wide(e); e.style.color = 'red'; e.style.height = '5px'; const b = wide(e); return need(a === b, `${a.toFixed(2)} px both times.`); }) },
  { name: 'A new element’s a new roll', expect: 'pass', why: 'Swap a box for a copy of itself six times', run: () => roll('width: random(10px, 90px)', 1, ([e]) => { const seen = [wide(e)]; for (let i = 0; i < 6; i++) { const n = e.cloneNode(); e.replaceWith(n); e = n; seen.push(wide(e)); } return need(new Set(seen).size > 4, seen.map((x) => Math.round(x)).join(', ')); }) },
];
runTests($('tests'), supported ? tests : []);
