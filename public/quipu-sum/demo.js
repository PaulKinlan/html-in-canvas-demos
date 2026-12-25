// A quipu that adds up. The form holds the numbers, and the shader ties them as knots.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('quipu'), page = $('page'), total = $('total'), inputs = [...page.querySelectorAll('input')], reduced = matchMedia('(prefers-reduced-motion: reduce)'), N = inputs.length + 1, MOST = 999;

// #region digits
// One cord holds one number. Each group of knots is a digit, with the ones at the bottom.
export const digits = (n) => [1000, 100, 10, 1].map((p) => Math.floor(n / p) % 10);
export const sum = (list) => list.reduce((a, b) => a + b, 0);
export const add = (n, by) => (n + by > MOST ? n : n + by);
const whole = (el) => Math.max(0, Math.min(MOST, Math.floor(el.valueAsNumber || 0)));
const cords = Array.from({ length: N }, () => ({ want: [0, 0, 0, 0], now: [0, 0, 0, 0], a: 0, va: 0, b: 0, vb: 0 }));
function read() { const values = inputs.map(whole), all = sum(values); if (total.value !== String(all)) total.value = all; [...values, all].forEach((n, i) => { const d = digits(n), c = cords[i]; if (d.join() === c.want.join()) return; c.want = d; if (reduced.matches) c.now = [...d]; else { c.vb += i % 2 ? 60 : -60; c.va += i % 2 ? -26 : 26; } }); wake(); }
page.addEventListener('input', read); page.addEventListener('submit', (e) => e.preventDefault()); page.addEventListener('reset', () => setTimeout(read));
page.addEventListener('focusout', (e) => { if (inputs.includes(e.target) && e.target.value !== String(whole(e.target))) { e.target.value = whole(e.target); read(); } });
page.addEventListener('click', (e) => { const b = e.target.closest('[data-add]'); if (!b) return; const el = b.parentElement.querySelector('input'); const was = whole(el), c = cords[inputs.indexOf(el)]; el.value = add(was, +b.dataset.add); read(); if (whole(el) === was && !reduced.matches) { c.vb += 90; wake(); } });
$('none').addEventListener('click', () => { for (const el of inputs) el.value = 0; read(); });
// #endregion digits

// #region sway
// Swipe across the cords and each one you cross gets a push.
let lastX = null, lastT = 0;
page.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * N, y = (e.clientY - r.top) / r.height * page.offsetHeight, dt = Math.max(4, e.timeStamp - lastT); if (lastX !== null && dt < 120 && y < 500 && !reduced.matches) for (let i = 0; i < N; i++) { const at = i + 0.5; if ((lastX - at) * (x - at) <= 0 && lastX !== x) { const push = Math.max(-1, Math.min(1, (x - lastX) / dt * 60)); cords[i].va += push * 150; cords[i].vb += push * 120 * Math.sin(y / 90); wake(); } } lastX = x; lastT = e.timeStamp; }); page.addEventListener('pointerleave', () => { lastX = null; });
function step(dt) { let moving = false; for (const c of cords) { for (let n = Math.ceil(dt / 0.008), h = dt / n; n > 0; n--) { c.va += (-c.a * 34 - c.va * 1.9) * h; c.a += c.va * h; c.vb += (-c.b * 210 - c.vb * 4.2) * h; c.b += c.vb * h; } c.a = Math.max(-26, Math.min(26, c.a)); c.b = Math.max(-9, Math.min(9, c.b)); if (Math.abs(c.a) + Math.abs(c.va) * 0.2 + Math.abs(c.b) + Math.abs(c.vb) * 0.1 > 0.12) moving = true; else c.a = c.b = c.va = c.vb = 0; c.want.forEach((w, k) => { const d = w - c.now[k], by = dt * 11; if (Math.abs(d) <= by) c.now[k] = w; else { c.now[k] += Math.sign(d) * by; moving = true; } }); } return moving; }
// #endregion sway

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }`;

// #region wall
// Inca walls are big stones cut to fit with no gap. This one's drawn once.
const WALL = COMMON + `
uniform vec2 uSize; uniform float uLow;
float stones(vec2 p, out vec2 id, out vec2 to) { vec2 g = p / vec2(150.0, 118.0) + vec2(0.35, 0.2), c = floor(g); float one = 9.0, two = 9.0; vec2 best = vec2(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 j = c + vec2(x, y), at = j + 0.5 + 0.62 * (vec2(hash(j), hash(j + 40.0)) - 0.5); at.x += 0.5 * mod(j.y, 2.0) - 0.25; vec2 d = abs(g - at); float m = max(d.x * 0.92, d.y) + 0.24 * min(d.x, d.y); if (m < one) { two = one; one = m; id = j; best = g - at; } else two = min(two, m); } to = best; return two - one; }
void main() { vec2 p = vUv * uSize, id, to; vec2 bend = 5.0 * (vec2(noise(p * 0.018), noise(p * 0.018 + 30.0)) - 0.5); float gap = stones(p + bend, id, to); vec3 c = mix(vec3(0.56, 0.47, 0.38), vec3(0.72, 0.62, 0.50), hash(id + 5.0)); float rough = fbm(p * 0.075), fine = noise(p * 0.9); c *= 0.80 + 0.28 * rough + 0.10 * fine; float bulge = smoothstep(0.0, 0.26, gap); c *= mix(0.62, 1.03, bulge); c *= 1.0 - 0.30 * (1.0 - bulge) * dot(to, vec2(-0.5, 1.0)) * -2.0; c *= mix(0.30, 1.0, smoothstep(0.006, 0.032, gap)); float pit = smoothstep(0.70, 0.95, noise(p * 0.34 + 60.0) * (0.7 + 0.5 * fine)); c *= 1.0 - 0.20 * pit; c *= 0.93 + 0.14 * hash(floor(p * 1.6)); c = mix(c, vec3(0.62, 0.63, 0.44), 0.35 * smoothstep(0.62, 0.80, fbm(p * 0.03 + 77.0)));
  // Late sun comes in from the top left.
  float sun = smoothstep(1.35, 0.15, length((p - vec2(uSize.x * 0.12, 40.0)) / vec2(uSize.x, 520.0))); c *= mix(vec3(0.50, 0.46, 0.54), vec3(1.26, 1.06, 0.82), sun); if (p.y > uLow) { float g = noise(vec2(p.x * 0.02, p.y * 0.5)); c = mix(vec3(0.17, 0.10, 0.07), vec3(0.24, 0.145, 0.095), g) * (0.92 + 0.16 * noise(p * vec2(0.1, 1.7))); c += 0.13 * smoothstep(2.5, 0.0, p.y - uLow); } outColor = vec4(c, 1); }`;
// #endregion wall

// #region knots
const LOOK = COMMON + `
uniform sampler2D uPage, uWall; uniform vec2 uSize; uniform vec4 uDigit[${N}], uSway[${N}]; uniform float uLow;
const float END = 468.0; const vec3 L = vec3(-0.52, -0.56, 0.645);
vec3 dye(int i) { return i == 0 ? vec3(0.70, 0.085, 0.10) : i == 1 ? vec3(0.93, 0.60, 0.10) : i == 2 ? vec3(0.09, 0.25, 0.50) : i == 3 ? vec3(0.17, 0.44, 0.27) : vec3(0.93, 0.86, 0.72); }
float beam(float x) { return 56.0 + 11.0 * sin(3.1416 * x / uSize.x) + 1.2 * sin(x * 0.045); }
float bent(int i, float y) { float x = (float(i) + 0.5) * uSize.x / ${N}.0, t = clamp((y - 60.0) / (END - 60.0), 0.0, 1.1); return x + 1.6 * sin(y * 0.021 + float(i) * 2.0) * t + uSway[i].x * t * (0.35 + 0.65 * t) + uSway[i].y * sin(t * 6.2832); }
// Twisted wool: u runs across the cord from -1 to 1 and v runs down it.
vec3 wool(float u, float v, float pitch, int i, float seed) { float round_ = sqrt(max(0.0, 1.0 - u * u)), s = v / pitch + asin(clamp(u, -1.0, 1.0)) * 0.62, id = floor(s), f = fract(s) - 0.5; int k = i == ${N - 1} ? int(mod(id, 5.0)) : i; vec3 n = normalize(vec3(u + 0.45 * f, f * 1.5, round_ + 0.25)); float lit = 0.34 + 0.86 * max(0.0, dot(n, L)); float hair = noise(vec2(f * 13.0 + seed, v * 0.32 + u * 2.6 + id * 3.0)); vec3 c = dye(k) * (0.72 + 0.50 * hair) + 0.035 * hair; return c * lit * (1.0 - 0.52 * smoothstep(0.30, 0.5, abs(f))); }
// How far the knots stick out at this height, and which part of which knot this is.
struct Knot { float w; vec2 q; float kind; float turn; };
Knot knots(int i, float y) { Knot k = Knot(0.0, vec2(0), 0.0, 0.0); vec4 d = uDigit[i]; float from = y < 176.0 ? 126.0 : y < 279.0 ? 183.0 : 286.0, n = y < 176.0 ? d.x : y < 279.0 ? d.y : d.z; if (y > 126.0 && y < 381.0) { float s = 10.3, at = (y - from) / s, id = floor(at); float grow = clamp(n - id, 0.0, 1.0); if (id >= 0.0 && grow > 0.01) { k.w = grow; k.q = vec2(0, (at - id - 0.5) * 2.0); k.kind = 1.0; k.turn = id; } } else if (y >= 390.0) { if (d.w <= 1.02) { float at = (y - 401.0) / 11.0; if (abs(at) < 1.0) { k.w = clamp(d.w, 0.0, 1.0); k.q = vec2(0, at); k.kind = 2.0; } } else { float at = (y - 390.0) / 6.6; if (at < d.w + 0.4) { k.w = 1.0; k.q = vec2(0, at); k.kind = 3.0; k.turn = d.w; } } } return k; }
float wide(int i) { return i == ${N - 1} ? 5.8 : 4.4; }
vec4 cord(vec2 p, int i, bool full) { float top = beam((float(i) + 0.5) * uSize.x / ${N}.0); if (p.y < top - 7.0 || p.y > END + 20.0) return vec4(0); float x = p.x - bent(i, p.y), r = wide(i); if (abs(x) > 15.0) return vec4(0); float big = r / 4.4; Knot k = knots(i, p.y); vec4 c = vec4(0);
  if (p.y > END) { float t = (p.y - END) / 20.0, w = r * (1.0 + 0.9 * t), strand = noise(vec2(x / w * 6.0 + float(i) * 9.0, p.y * 0.06)); float a = smoothstep(w, w - 1.0, abs(x)) * smoothstep(0.25, 0.45, strand + 0.65 - t * 0.9); if (!full) return vec4(a); vec3 s = dye(i == ${N - 1} ? int(mod(floor(x / w * 3.0 + 9.0), 5.0)) : i); return vec4(s * (0.45 + 0.75 * strand), a); }
  float edge = smoothstep(r + 0.35, r - 0.55, abs(x) + 0.5 * noise(vec2(p.y * 1.3, float(i)))); if (edge > 0.0) c = vec4(full ? wool(x / r, p.y, 6.2 * big, i, float(i)) : vec3(0), edge);
  if (k.w > 0.0) { if (k.kind < 2.5) { float w = (k.kind > 1.5 ? 10.8 : 9.2) * (0.35 + 0.65 * k.w) * (0.6 + 0.4 * big); vec2 q = vec2(x / w, k.q.y); float m = pow(abs(q.x), 2.3) + pow(abs(q.y), 2.3); if (m < 1.0) { float side = k.kind > 1.5 ? 1.0 : mod(k.turn, 2.0) * 2.0 - 1.0; float a = smoothstep(1.0, 0.86, m); if (!full) return vec4(max(a, c.a)); float z = sqrt(max(0.0, 1.0 - m)), b; vec2 dir = normalize(vec2(1.0, 0.75 * side)); b = dot(q, vec2(-dir.y, dir.x)); if (k.kind > 1.5) { float over = step(0.0, b * q.x + 0.12); b = mix(b, dot(q, vec2(0.6, 0.8)), 1.0 - over); } float strand = b / 0.62, id = floor(strand + 0.5), f = strand - id; float along = dot(q, dir) * w; vec3 n = normalize(vec3(q.x * 0.9 - dir.y * f * 1.2, q.y * 0.9 + dir.x * f * 1.2, z + 0.3)); vec3 s = dye(i == ${N - 1} ? int(mod(k.turn + id + 5.0, 5.0)) : i); float hair = noise(vec2(f * 9.0 + id * 4.0 + k.turn * 7.0, along * 0.45)); float ply = abs(fract(along / 4.6 + f * 0.9) - 0.5); vec3 t = s * (0.74 + 0.50 * hair) * (0.30 + 0.95 * max(0.0, dot(n, L))) * (1.0 - 0.60 * smoothstep(0.32, 0.5, abs(f))) * (0.80 + 0.35 * ply) + 0.03 * hair; t *= 1.0 - 0.45 * smoothstep(0.72, 1.0, m); c = vec4(mix(c.rgb * 0.55, t, a), max(a, c.a)); } }
    else { float n = k.turn, at = k.q.y - 0.055 * x, id = floor(at), f = at - id - 0.5; float grow = clamp(n - id, 0.0, 1.0); if (id >= 0.0 && grow > 0.0) { float w = (8.7 + 0.5 * sin(id * 2.3)) * (0.5 + 0.5 * grow) * (0.6 + 0.4 * big), u = x / w, m = pow(abs(u), 3.0) + pow(abs(f * 2.0), 6.0) * 0.5; if (m < 1.0) { float a = smoothstep(1.0, 0.85, m); if (!full) return vec4(max(a, c.a)); vec3 nn = normalize(vec3(u * 0.95, f * 2.1, sqrt(max(0.0, 1.0 - u * u)) + 0.25)); vec3 s = dye(i == ${N - 1} ? int(mod(id, 5.0)) : i); float hair = noise(vec2(f * 9.0 + id * 5.0, x * 0.5)); float ply = abs(fract(x / 4.8 + f * 0.9) - 0.5); vec3 t = s * (0.74 + 0.50 * hair) * (0.30 + 0.95 * max(0.0, dot(nn, L))) * (1.0 - 0.62 * smoothstep(0.30, 0.5, abs(f))) * (0.80 + 0.35 * ply) + 0.03 * hair; c = vec4(mix(c.rgb * 0.55, t, a), max(a, c.a)); } } } }
  // Each cord's looped over the big one at the top.
  vec2 q = vec2(p.x - bent(i, top), p.y - top); if (q.y < 13.0) { float w = 5.2 * big, u = (q.x - 0.0) / w, m = max(abs(u), abs(q.y - 2.0) / 11.5); if (m < 1.0) { float f = fract(u * 1.0 + 0.5) - 0.5; vec3 n = normalize(vec3(f * 1.4, (q.y - 2.0) / 11.0, 0.8)); vec3 s = dye(i == ${N - 1} ? int(mod(floor(u + 7.5), 5.0)) : i) * (0.7 + 0.5 * noise(vec2(q.x * 1.6, q.y * 0.3))); if (!full) return vec4(1); c = vec4(s * (0.34 + 0.86 * max(0.0, dot(n, L))) * (1.0 - 0.5 * smoothstep(0.30, 0.5, abs(f))), smoothstep(1.0, 0.9, m)); } } return c; }
float mainRope(vec2 p) { return abs(p.y - beam(p.x)) - 7.2; }
void main() { vec2 p = vUv * uSize; vec3 c = texture(uWall, vUv).rgb; if (p.y < uLow) { int k = int(p.x / uSize.x * ${N}.0); float shade = 0.0; vec2 s = p - vec2(13.0, 11.0); int j = int(s.x / uSize.x * ${N}.0); for (int i = max(j - 1, 0); i <= min(j + 1, ${N - 1}); i++) shade = max(shade, cord(s, i, false).a); shade = max(shade, smoothstep(1.5, -1.5, mainRope(s))); c *= 1.0 - 0.52 * shade * vec3(1.0, 0.93, 0.80); float m = mainRope(p); if (m < 0.6) { float v = (p.y - beam(p.x)) / 7.2, st = p.x / 11.0 + asin(clamp(v, -1.0, 1.0)) * 0.62, f = fract(st) - 0.5, hair = noise(vec2(f * 14.0, p.x * 0.3 + v * 3.0 + floor(st) * 3.0)); vec3 n = normalize(vec3(f * 1.5, v + 0.4 * f, sqrt(max(0.0, 1.0 - v * v)) + 0.25)); vec3 t = mix(vec3(0.60, 0.45, 0.30), vec3(0.88, 0.76, 0.58), hair) * (0.32 + 0.85 * max(0.0, dot(n, L))) * (1.0 - 0.5 * smoothstep(0.30, 0.5, abs(f))); c = mix(c, t, smoothstep(0.6, -0.6, m)); }
  for (int i = max(k - 1, 0); i <= min(k + 1, ${N - 1}); i++) { vec4 t = cord(p, i, true); c = mix(c, t.rgb, t.a); } }
  vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1); }`;
// #endregion knots

// #region run
let stirred = true; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'quipu-sum', status: $('status'),
  setup({ sim, W, H, w }) { const low = page.querySelector('.low').offsetTop, k = { finish: new SharpFinish(sim, W, H, w, 2), look: sim.program(LOOK), wall: sim.target(Math.round(W * 1.8), Math.round(H * 1.8), 'rgba8', 'linear'), low }, p = sim.program(WALL); sim.run(p, k.wall, { uSize: [W, H], uLow: low }); sim.gl.deleteProgram(p.p); k.free = () => { k.finish.free(); sim.free(k.wall); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) { const moving = step(Math.min(dt, 0.1)), v4 = (a) => ({ size: 4, list: new Float32Array(a) }); k.finish.run(k.look, { uPage: tex, uWall: k.wall, uSize: [W, H], uLow: k.low, uDigit: v4(cords.flatMap((c) => c.now)), uSway: v4(cords.flatMap((c) => [c.a, c.b, 0, 0])) }, { page: tex, from: k.low }); const more = stirred; stirred = false; return more || moving; },
});
read();
// #endregion run
window.__quipu = { get frames() { return scene.frames; }, cords };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A number splits into its knots', expect: 'pass', why: 'Split 907 and 4995 into thousands, hundreds, tens and ones', run: () => { const a = digits(907).join(' '), b = digits(4995).join(' '); return need(a === '0 9 0 7' && b === '4 9 9 5', `907 is ${a} and 4995 is ${b}.`); } },
  { name: 'Ten knots turn into one on the next group up', expect: 'pass', why: 'Add 10 to 290', run: () => { const n = add(290, 10); return need(digits(n).join('') === '0300', `290 and 10 is ${n}.`); } },
  { name: 'A cord’s full at 999', expect: 'pass', why: 'Add 1 to 999', run: () => need(add(999, 1) === 999 && add(998, 1) === 999, 'It stayed at 999.') },
  { name: 'A form’s reset puts numbers back', expect: 'pass', why: 'Change a number in a form of its own and reset it', run: () => { const f = document.createElement('form'); f.innerHTML = '<input type="number" value="47">'; f.elements[0].value = 3; f.reset(); return need(f.elements[0].valueAsNumber === 47, 'It went back to 47.'); } },
];
runTests($('tests'), supported ? tests : []);
