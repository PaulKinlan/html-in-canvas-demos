// A candle as tall as the battery in this device is full.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('room'), page = $('page'), many = $('many'), state = $('state'), level = $('level'), blow = $('blow'), mine = $('mine'), reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region battery
let battery = null, trying = false, lit = true;
/** What to say about a battery. The times are in seconds, and Infinity means the browser doesn't know. */
export function says({ charging, level, chargingTime, dischargingTime }) { const s = charging ? chargingTime : dischargingTime, known = Number.isFinite(s) && s > 0, h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60), time = known ? (h ? `${h} h ${m} min` : `${m} min`) : ''; if (charging) return level >= 1 ? 'Full, plugged in' : known ? `Full in ${time}` : 'Plugged in'; return known ? `${time} left` : 'On battery'; }
function show(text) { const p = Math.round(level.value); many.textContent = `${p}%`; state.textContent = text; wake(); }
function read() { if (trying) return; if (battery) { level.value = battery.level * 100; show(says(battery)); } else show('No battery to read'); }
if (navigator.getBattery) navigator.getBattery().then((b) => { battery = b; for (const e of ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange']) b.addEventListener(e, read); read(); }).catch(read); else read();
level.addEventListener('input', () => { trying = true; show('Just trying it'); });
mine.addEventListener('click', () => { trying = false; read(); });
blow.addEventListener('click', () => { lit = !lit; if (!lit) puff = clock; blow.textContent = lit ? 'Blow it out' : 'Light it'; wake(); }); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion battery

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
float ball(vec2 p, vec2 r) { float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }`;

// #region wall
// The wall's colour is in rgb and how high the plaster stands is in alpha, so the flame can light it from wherever it is.
const WALL = COMMON + `
uniform vec2 uSize;
void main() { vec2 p = vUv * uSize; float trowel = fbm(vec2(p.x * 0.012 + 0.6 * noise(p * 0.02), p.y * 0.028)), grit = noise(p * 0.55); vec3 c = mix(vec3(0.52, 0.40, 0.33), vec3(0.66, 0.52, 0.42), fbm(p * 0.009 + 4.0)); outColor = vec4(c, trowel * 0.85 + grit * 0.05 + noise(p * 0.12) * 0.10); }`;
// #endregion wall

// #region candle
const LOOK = COMMON + `
uniform sampler2D uPage, uWall; uniform vec2 uSize, uFlame, uSway; uniform vec4 uWax; uniform float uTime, uBurn, uLow, uSmoke, uMelt;
vec3 lamp(vec2 p, float reach) { reach *= 1.12; float d = length((p - uFlame) * vec2(1.0, 0.94)) / reach; return vec3(1.30, 0.74, 0.34) * uBurn * (1.15 / (0.16 + d * d * 2.4) + 0.10); }
void main() { vec2 p = vUv * uSize, px = 1.0 / uSize; vec4 w = texture(uWall, vUv); float gx = texture(uWall, vUv + vec2(px.x * 1.5, 0)).a - texture(uWall, vUv - vec2(px.x * 1.5, 0)).a, gy = texture(uWall, vUv + vec2(0, px.y * 1.5)).a - texture(uWall, vUv - vec2(0, px.y * 1.5)).a; vec2 to = uFlame - p; float far = length(to);
  vec3 night = vec3(0.045, 0.060, 0.105), light = lamp(p, 210.0); vec3 n = normalize(vec3(-vec2(gx, gy) * 7.0, 1.0)); float graze = max(dot(n, normalize(vec3(to, 95.0))) / max(normalize(vec3(to, 95.0)).z, 0.35), 0.0); vec3 c = w.rgb * (night * 1.3 + light * 0.23 * graze);
  float x = uWax.x, r = uWax.y, top = uWax.z, base = uWax.w; vec3 amb = night * 2.2;
  // The shelf it stands on. The dish keeps the light off the part right under it.
  float shelf = base + 24.0; if (p.y > shelf) { float dark = smoothstep(130.0, 40.0, abs(p.x - x - 2.0)) * smoothstep(60.0, 0.0, p.y - shelf); vec3 wood = mix(vec3(0.20, 0.10, 0.055), vec3(0.35, 0.19, 0.10), fbm(vec2(p.x * 0.010, p.y * 0.20))); c = wood * (night * 1.4 + lamp(p, 260.0) * 0.60 * (1.0 - 0.80 * dark)); if (p.y < shelf + 5.0) c += wood * lamp(p, 260.0) * 0.45 * (1.0 - dark); } else c *= 1.0 - 0.40 * smoothstep(26.0, 0.0, shelf - p.y) * smoothstep(135.0, 60.0, abs(p.x - x));
  // A brass dish with a ring to hold it by.
  { vec2 q = p - vec2(x, base + 6.0); vec2 h = p - vec2(x - 92.0, base - 2.0); float ring = abs(length(h / vec2(1.0, 1.0)) - 17.0) - 4.2; float bowl = max(ball(q - vec2(0, -2), vec2(84, 21)), -(q.y + 2.0)), lip = ball(q + vec2(0, 2), vec2(88, 9.5)); vec3 brass = vec3(0.92, 0.66, 0.27); if (ring < 0.0) { float s = 1.0 - pow(abs(ring + 4.2) / 4.2, 2.0); vec2 e = h / max(length(h), 1.0); c = brass * (amb * 0.5 + 0.55 * lamp(p, 260.0) * (0.30 + s * max(0.0, dot(e * sign(length(h) - 17.0), normalize(to))))) ; }
    if (bowl < 0.0) { float a = q.x / 84.0; c = brass * (amb * 0.6 + uBurn * vec3(1.2, 0.75, 0.38) * (0.16 + 0.75 * exp(-pow(abs(a + 0.52) * 5.5, 2.0)) + 0.52 * exp(-pow(abs(a - 0.60) * 7.0, 2.0)))) * (1.0 - 0.5 * smoothstep(0.0, 20.0, q.y)); }
    if (lip < 0.0) { vec2 u = (q + vec2(0, 2)) / vec2(88, 9.5); float k = length(u); c = brass * (amb * 0.6 + lamp(p, 210.0) * (k > 0.93 ? 0.85 : 0.34) * (0.75 + 0.35 * noise(vec2(k * 38.0, atan(u.y, u.x) * 0.8)))); c *= 1.0 - 0.55 * smoothstep(0.62, 0.42, length(u - vec2(0.0, 0.10))); } }
  // Wax. Light gets into it, so it glows from the top down.
  { float dx = p.x - x, col = dx / 11.0; float hang = 0.0, widen = 0.0; for (int i = -1; i < 2; i++) { float id = floor(col) + float(i), h = hash(vec2(id, 5.0)), len = (14.0 + 95.0 * h * h) * min(1.0, (base - top) / 90.0), w0 = 4.4 + 3.0 * hash(vec2(id, 8.0)), cx = (id + 0.5 + 0.3 * (h - 0.5)) * 11.0; vec2 q = vec2(dx - cx, p.y - top - 5.0); float d = q.y < len ? abs(q.x) - w0 * mix(1.0, 0.58 + 0.10 * sin(q.y * 0.09 + h * 9.0), smoothstep(0.0, 24.0, len - q.y) * smoothstep(0.0, 14.0, q.y)) : length(vec2(q.x, q.y - len)) - w0; if (abs(cx) > r) continue; if (q.y > 0.0) hang = max(hang, smoothstep(0.6, -2.4, d)); if (q.y > 0.0 && abs(cx) > r - 9.0) widen = max(widen, smoothstep(1.0, -1.0, d) * 3.4); }
    float rr = r + widen + 5.0 * smoothstep(16.0, 0.0, base - p.y); float rim = top + 4.0 * sin(dx * 0.11 + 1.0) - 2.0 + 1.5 * sin(dx * 0.29); float edge = 7.5 * sqrt(max(0.0, 1.0 - dx * dx / (r * r))); bool body = abs(dx) < rr && p.y > rim - edge * 0.2 && p.y < base + 4.5 * sqrt(max(0.0, 1.0 - dx * dx / (rr * rr)));
    if (body) { float a = dx / rr, z = sqrt(max(0.0, 1.0 - a * a)); float down = max(0.0, p.y - top); vec3 wax = vec3(0.93, 0.86, 0.72); float inside = exp(-down / 62.0); c = wax * (amb * (0.35 + 0.65 * z) + uBurn * (vec3(1.30, 0.62, 0.22) * inside * (0.40 + 0.75 * z) + vec3(0.42, 0.21, 0.09) * exp(-down / 190.0) * (0.30 + 0.7 * z))); c *= 1.0 + 0.28 * hang * (0.4 + z) - 0.12 * (1.0 - hang) * smoothstep(0.0, 24.0, down) * smoothstep(130.0, 40.0, down); c += uBurn * vec3(1.0, 0.75, 0.45) * 0.10 * hang * smoothstep(0.35, 0.0, abs(a + 0.25)) * inside; }
    vec2 q = vec2(dx, p.y - top); float pool = ball(q, vec2(r - 1.0, 7.5)); if (pool < 0.0) { float k = length(q / vec2(r - 1.0, 7.5)); c = vec3(0.93, 0.82, 0.62) * (amb + uBurn * vec3(1.45, 0.78, 0.30) * (0.55 + 0.55 * (1.0 - k))) * mix(0.80, 1.05, smoothstep(0.9, 0.74, k)); c += uMelt * uBurn * vec3(1.0, 0.8, 0.45) * smoothstep(0.22, 0.0, length((q - vec2(uSway.x * 0.4, 2.6)) / vec2(r * 0.8, 9.0)) - 0.05); }
    // The wick, with a red end for a moment after it's blown out.
    float bend = 2.5 * pow(clamp(-q.y / 17.0, 0.0, 1.0), 2.0); if (q.y < 1.0 && q.y > -17.0 && abs(dx - bend) < 1.5) c = mix(vec3(0.05, 0.035, 0.03), vec3(1.0, 0.32, 0.06), smoothstep(-9.0, -16.0, q.y) * max(uBurn * 0.8, exp(-uSmoke * 1.3) * step(uBurn, 0.5))); }
  vec4 t = texture(uPage, vUv); vec3 ink = t.rgb; if (p.y < uLow) ink *= clamp(0.50 + lamp(p, 210.0) * vec3(0.22, 0.27, 0.36), 0.0, 1.12); c = c * (1.0 - t.a) + ink;
  // The flame: blue at the bottom, dark round the wick, and white-yellow in the middle.
  if (uBurn > 0.01) { vec2 q = p - vec2(uWax.x + 2.0, top - 10.0); float h = 64.0 * uSway.y * (0.35 + 0.65 * uBurn), v = clamp(-q.y / h, -0.25, 1.4); q.x -= uSway.x * v * v + 2.4 * v * v * (noise(vec2(v * 2.6 + uTime * 4.2, uTime * 0.9)) - 0.5) * 2.0; float half_ = v < 0.28 ? 11.5 * sqrt(max(0.0, 1.0 - pow(abs(v - 0.28) / 0.44, 2.0))) : 11.5 * pow(max(0.0, 1.0 - (v - 0.28) / 0.72), 0.78); float d = abs(q.x) - half_ * (0.5 + 0.5 * uBurn); float in_ = smoothstep(1.2, -5.0, d) * step(v, 1.0); vec3 hot = mix(vec3(1.0, 0.50, 0.10), vec3(1.0, 0.93, 0.68), smoothstep(0.0, -7.0, d)); hot = mix(hot, vec3(0.55, 0.26, 0.10), smoothstep(0.24, 0.02, v) * 0.75); hot = mix(hot, vec3(0.10, 0.25, 0.95), smoothstep(0.10, -0.14, v) * 0.85); c = mix(c, hot, in_ * mix(0.55, 1.0, smoothstep(-0.05, 0.30, v))); vec2 g = (p - uFlame) / vec2(1.0, 1.25); c += vec3(1.0, 0.50, 0.16) * uBurn * (0.30 * exp(-length(g) / 26.0) + 0.09 * exp(-length(g) / 85.0)); }
  // Smoke, for a few seconds after.
  if (uBurn < 0.6 && uSmoke < 7.0) { float up = (top - 14.0 - p.y) / 150.0; if (up > 0.0 && up < 1.6) { float wob = 24.0 * up * (noise(vec2(up * 2.6 - uSmoke * 0.75, 2.0)) - 0.5) * 2.0 + 14.0 * up * sin(up * 7.0 - uSmoke * 2.1), l = abs(p.x - x - 2.0 - wob); float s = smoothstep(2.0 + 15.0 * up, 0.0, l) * smoothstep(1.5, 0.5, up) * smoothstep(0.0, 0.25, uSmoke * 0.7 - up) * smoothstep(7.0, 2.5, uSmoke); c += vec3(0.30, 0.33, 0.40) * s * 0.75; } }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1); }`;
// #endregion candle

// #region run
let stirred = true, clock = 0, puff = -100, tall = null, burn = 1; function wake() { stirred = true; scene?.wake(); }
const wave = (t) => Math.sin(t * 2.3) * 0.4 + Math.sin(t * 5.1 + 1) * 0.3 + Math.sin(t * 9.7 + 2) * 0.2 + Math.sin(t * 17.3) * 0.1;
const scene = pageScene(canvas, page, {
  name: 'battery-candle', status: $('status'),
  setup({ sim, W, H, w }) { const mark = page.querySelector('.marks'), k = { finish: new SharpFinish(sim, W, H, w, 1.9), look: sim.program(LOOK), wall: sim.target(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba8', 'linear'), low: page.querySelector('.low').offsetTop, x: mark.offsetLeft - 56, top: mark.offsetTop, base: mark.offsetTop + mark.offsetHeight }, p = sim.program(WALL); sim.run(p, k.wall, { uSize: [W, H] }); sim.gl.deleteProgram(p.p); k.free = () => { k.finish.free(); sim.free(k.wall); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    clock += dt; const calm = reduced.matches, want = Math.max(0.015, level.value / 100); if (tall === null || calm) tall = want; else tall += (want - tall) * (1 - Math.exp(-dt * 5)); burn += ((lit ? 1 : 0) - burn) * (calm ? 1 : 1 - Math.exp(-dt * (lit ? 5 : 12))); if (Math.abs(want - tall) < 0.0004) tall = want; if (!lit && burn < 0.004) burn = 0;
    const top = k.base - (k.base - k.top) * tall, big = !trying && battery?.charging ? 1.16 : 1, f = calm ? 0 : wave(clock), sway = calm ? 0 : 3.4 * Math.sin(clock * 1.7) + 2.6 * wave(clock * 0.6 + 40), smoke = clock - puff;
    k.finish.run(k.look, { uPage: tex, uWall: k.wall, uSize: [W, H], uFlame: [k.x + 2 + sway * 0.4, top - 36 * big], uSway: [sway, big * (1 + 0.07 * f)], uWax: [k.x, 34, top, k.base], uTime: clock % 1000, uBurn: burn * big ** 0.5 * (1 + 0.055 * f), uLow: k.low, uSmoke: calm ? 100 : smoke, uMelt: burn }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || tall !== want || (!lit && burn > 0) || (!calm && (lit || smoke < 7));
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake());
// #endregion run
window.__candle = { get frames() { return scene.frames; }, set(v) { level.value = v; level.dispatchEvent(new Event('input')); }, get battery() { return battery; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The browser says how full the battery is', expect: 'pass', why: 'Ask for the battery and look at its level', run: async () => { if (!navigator.getBattery) return { status: 'info', detail: 'This browser has no getBattery(), so the candle only follows the slider.' }; const b = await navigator.getBattery(); return need(b.level >= 0 && b.level <= 1, `${Math.round(b.level * 100)}% and ${b.charging ? 'plugged in' : 'not plugged in'}.`); } },
  { name: 'It’s the same battery each time', expect: 'pass', why: 'Ask twice and see if both answers are one object', run: async () => { if (!navigator.getBattery) return { status: 'info', detail: 'No getBattery() here.' }; const [a, b] = await Promise.all([navigator.getBattery(), navigator.getBattery()]); return need(a === b, 'Both calls gave the same object, so one set of listeners is enough.'); } },
  { name: 'It copes when the time isn’t known', expect: 'pass', why: 'Describe four made-up batteries', run: async () => { const a = [says({ charging: false, level: 0.4, dischargingTime: 9000 }), says({ charging: false, level: 0.4, dischargingTime: Infinity }), says({ charging: true, level: 0.4, chargingTime: 1500 }), says({ charging: true, level: 1, chargingTime: 0 })]; return need(a.join() === '2 h 30 min left,On battery,Full in 25 min,Full, plugged in', a.join(', ')); } },
];
runTests($('tests'), supported ? tests : []);
