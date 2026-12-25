// A brass orrery that's set by a date input. The planets go where they were, or will be, on that day.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { geometryUnit } from '/lib/surface.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('orrery'), page = $('page'), dial = $('dial'), knob = $('turn'), when = $('when'), run = $('run'), moon = $('moon'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
const RAD = Math.PI / 180, DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12), FLAT = 0.62;

// #region sky
// Where each planet's orbit was at the start of 2000 and how fast it changes in a hundred years: how stretched it is, the planet's
// average place, and the direction of the point nearest the sun. They're JPL's rough figures, which are meant for 1800 to 2050.
const ORBITS = { Mercury: [0.20563593, 0.00001906, 252.2503235, 149472.67411175, 77.45779628, 0.16047689], Venus: [0.00677672, -0.00004107, 181.9790995, 58517.81538729, 131.60246718, 0.00268329], Earth: [0.01671123, -0.00004392, 100.46457166, 35999.37244981, 102.93768193, 0.32327364], Mars: [0.0933941, 0.00007882, -4.55343205, 19140.30268499, -23.94362959, 0.44441088], Jupiter: [0.04838624, -0.00013253, 34.39644051, 3034.74612775, 14.72847983, 0.21252668], Saturn: [0.05386179, -0.00050991, 49.95424423, 1222.49362201, 92.59887831, -0.41897216], Uranus: [0.04725744, -0.00004397, 313.23810451, 428.48202785, 170.9542763, 0.40805281], Neptune: [0.00859048, 0.00005105, -55.12002969, 218.45945325, 44.96476227, -0.32241464] };
const NAMES = Object.keys(ORBITS);
/** Which way a planet is from the sun, in degrees, for a number of days since noon on 1 January 2000. */
export function longitude(name, days) { const c = days / 36525, [e0, e1, l0, l1, p0, p1] = ORBITS[name], e = e0 + e1 * c, p = p0 + p1 * c, M = (((l0 + l1 * c - p) % 360) + 360) % 360 * RAD; let E = M; for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return ((2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)) / RAD + p) % 360 + 360) % 360; }
/** How far round from new the moon is: 0 is new and 180 is full. It has the biggest wobbles in it and leaves out the small ones. */
export function moonAge(days) { const c = days / 36525, D = 297.8501921 + 445267.1114034 * c, M = (357.5291092 + 35999.0502909 * c) * RAD, m = (134.9633964 + 477198.8675055 * c) * RAD; return ((D + 6.289 * Math.sin(m) - 2.1 * Math.sin(M) + 1.274 * Math.sin(2 * D * RAD - m) + 0.658 * Math.sin(2 * D * RAD)) % 360 + 360) % 360; }
const daysOf = (text) => (Date.parse(`${text}T12:00Z`) - J2000) / DAY, textOf = (days) => new Date(J2000 + Math.round(days) * DAY).toISOString().slice(0, 10);
// #endregion sky

// #region date
const now = new Date(), today = daysOf(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`), LOW = daysOf(when.min), HIGH = daysOf(when.max);
let day = today, trip = null, playing = false, stirred = true, shown = '';
const wake = () => { stirred = true; scene?.wake(); }, hold = (d) => Math.max(LOW, Math.min(HIGH, d));
/** Wind it to another day. The further it is the longer it takes, up to about three seconds. */
function windTo(d) { d = hold(d); play(false); listen(); if (reduced.matches) { day = d; trip = null; } else trip = { from: day, to: d, t: 0, long: Math.min(3, 0.7 + Math.log10(1 + Math.abs(d - day)) * 0.5) }; wake(); }
function play(on) { playing = on; if (on) trip = null; run.textContent = on ? 'Stop' : 'Run'; run.setAttribute('aria-pressed', on); wake(); }
function tell() { const text = textOf(day); if (text === shown) return; shown = text; if (document.activeElement !== when || trip || playing) when.value = text; const a = moonAge(day), lit = Math.round((1 - Math.cos(a * RAD)) * 50); moon.textContent = lit > 98 ? 'Full moon' : lit < 2 ? 'New moon' : `Moon ${lit}% lit, ${a < 180 ? 'growing' : 'shrinking'}`; knob.setAttribute('aria-valuenow', Math.round(day)); knob.setAttribute('aria-valuetext', new Date(J2000 + Math.round(day) * DAY).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })); }
when.addEventListener('change', () => { if (when.value && when.validity.valid) windTo(daysOf(when.value)); });
run.addEventListener('click', () => { listen(); play(!playing); }); $('today').addEventListener('click', () => windTo(today)); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion date

// #region dial
// The twelve months sit where the Earth is in the middle of each one, so its arm always points at the date.
const months = [...dial.querySelectorAll('button')]; for (const [i, b] of months.entries()) { const a = longitude('Earth', daysOf(`2026-${String(i + 1).padStart(2, '0')}-15`)); b.style.left = `${50 + 46.6 * Math.cos(a * RAD)}%`; b.style.top = `${50 - 46.6 * Math.sin(a * RAD)}%`; b.style.rotate = `${90 - a}deg`; b.addEventListener('click', () => { const d = new Date(J2000 + Math.round(trip?.to ?? day) * DAY), far = ((i - d.getUTCMonth() + 18) % 12) - 6; d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() + far); windTo((d - J2000) / DAY); }); }
let grab = null; const angleAt = (e) => { const r = canvas.getBoundingClientRect(); return Math.atan2(-(e.clientY - r.top - mid[1]) / FLAT, e.clientX - r.left - mid[0]); };
export const between = (a, b) => { const d = (b - a) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };
knob.addEventListener('pointerdown', (e) => { grab = { id: e.pointerId, at: angleAt(e), v: 0, last: e.timeStamp }; trip = null; play(false); knob.setPointerCapture(e.pointerId); });
knob.addEventListener('pointermove', (e) => { if (grab?.id !== e.pointerId) return; const a = angleAt(e), d = between(grab.at, a) / (Math.PI * 2) * 365.25; grab.at = a; day = hold(day + d); const s = Math.max(1, e.timeStamp - grab.last) / 1000; grab.v += (d / s - grab.v) * 0.4; grab.last = e.timeStamp; wake(); });
for (const t of ['pointerup', 'pointercancel']) knob.addEventListener(t, (e) => { if (grab?.id !== e.pointerId) return; const v = t === 'pointerup' && e.timeStamp - grab.last < 80 && !reduced.matches ? grab.v : 0; grab = null; listen(); if (Math.abs(v) > 40) trip = { from: day, to: hold(day + v * 0.55), t: 0, long: 1.6, slide: true }; wake(); });
knob.addEventListener('keydown', (e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 30, PageDown: -30 }[e.key]; if (e.key === 'Home') { e.preventDefault(); windTo(today); } if (!by) return; e.preventDefault(); trip = null; play(false); day = hold(Math.round(day) + by); wake(); });
// #endregion dial

// #region sound
let audio = null, lastTick = 0, ticked = 0; function listen() { if (!audio && navigator.userActivation?.hasBeenActive && window.AudioContext) audio = new AudioContext(); if (audio?.state === 'suspended') audio.resume(); }
function tick() { const k = Math.floor(day / 7); if (k === ticked) return; ticked = k; if (audio?.state !== 'running' || audio.currentTime - lastTick < 0.045) return; const t = lastTick = audio.currentTime, o = audio.createOscillator(), g = audio.createGain(); o.type = 'square'; o.frequency.setValueAtTime(2600 + (k % 2) * 500, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.012); g.gain.setValueAtTime(0.022, t); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.03); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.035); }
// #endregion sound

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
const float FLAT = ${FLAT}, UP = 0.7846;`;

// #region brass
const LOOK = COMMON + `
uniform sampler2D uPage, uDial; uniform vec2 uSize, uMid; uniform float uR, uTurn, uSpin, uRing; uniform vec4 uBall[9]; uniform vec3 uMoon;
vec3 brass(float up) { vec3 c = mix(vec3(0.055, 0.020, 0.005), vec3(0.70, 0.40, 0.10), smoothstep(-0.65, 0.60, up)); c = mix(c, vec3(0.30, 0.12, 0.03), 0.6 * smoothstep(0.25, 0.0, abs(up + 0.02))); return c + vec3(1.0, 0.86, 0.56) * 0.95 * smoothstep(0.45, 0.64, up) * smoothstep(0.95, 0.72, up); }
vec2 seen(vec3 w) { return uMid + vec2(w.x, w.y * FLAT - w.z * UP); }
void put(inout vec3 c, vec3 s, float d) { c = mix(c, s, smoothstep(0.65, -0.65, d)); }
float rod(vec2 p, vec2 a, vec2 b, out float k, out float side) { vec2 d = b - a; k = clamp(dot(p - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0); vec2 e = p - a - d * k; side = dot(e, normalize(vec2(-d.y, d.x) + 1e-5)); return length(e); }
/** A flat gear lying on the plate. */
void gear(inout vec3 c, vec2 q, vec2 at, float r, float teeth, float turn, float lift, vec3 tint) {
  q -= at; q.y += lift / FLAT * UP; float R = length(q); if (R > r + 9.0) return; float a = atan(-q.y, q.x) - turn, t = abs(fract(a / 6.28318 * teeth) - 0.5) * 2.0, rim = r + 4.5 * smoothstep(0.30, 0.62, t) - 2.0; float spoke = abs(fract(a / 6.28318 * 5.0) - 0.5) * 6.28318 / 5.0 * R, holes = max(max(R - r * 0.76, r * 0.34 - R), 3.5 - spoke); float d = max(R - rim, -holes); vec2 s = q - vec2(1.5, 3.5); c *= 1.0 - 0.45 * smoothstep(3.0, -2.0, length(s) - rim) * step(0.0, d); float shine = 0.18 + 0.30 * cos(2.0 * atan(q.y, q.x) + 1.1) + 0.10 * noise(vec2(R * 1.4, 2.0)); vec3 k = brass(shine) * tint; k += vec3(0.9, 0.6, 0.25) * 0.30 * smoothstep(1.3, 0.0, abs(d + 1.0)); put(c, k * (0.35 + 1.1 * exp(-length(q + at) / 85.0)), d); }
vec3 skin(float id, vec3 n, float turn) {
  float lat = asin(clamp(n.z, -1.0, 1.0)), lon = atan(n.y, n.x) + turn; vec2 g = vec2(lon * 1.6, lat * 2.4);
  if (id < 0.5) return vec3(0.42, 0.37, 0.33) * (0.6 + 0.7 * noise(g * 4.0)); if (id < 1.5) return mix(vec3(0.88, 0.68, 0.36), vec3(0.95, 0.86, 0.62), noise(vec2(lon * 1.2 + lat * 3.0, lat * 7.0)));
  if (id < 2.5) { float land = noise(g * 1.9 + 3.0) * 0.65 + noise(g * 4.5) * 0.35; vec3 k = mix(vec3(0.015, 0.10, 0.36), mix(vec3(0.07, 0.26, 0.06), vec3(0.42, 0.32, 0.13), noise(g * 3.0)), smoothstep(0.50, 0.54, land)); k = mix(k, vec3(0.85), smoothstep(1.05, 1.2, abs(lat))); return mix(k, vec3(0.9), 0.7 * smoothstep(0.58, 0.78, noise(vec2(lon * 2.0 + 9.0, lat * 6.0)))); }
  if (id < 3.5) return mix(vec3(0.58, 0.17, 0.05), vec3(0.82, 0.38, 0.16), noise(g * 3.0)); if (id < 4.5) { float b = noise(vec2(lat * 7.0 + 0.25 * noise(g * 4.0), 1.0)); vec3 k = mix(vec3(0.60, 0.33, 0.17), vec3(0.94, 0.80, 0.60), smoothstep(0.25, 0.75, b)); return mix(k, vec3(0.70, 0.17, 0.07), smoothstep(0.30, 0.18, length(vec2((mod(lon, 6.28318) - 2.2) * 0.7, (lat + 0.38) * 1.6)))); }
  if (id < 5.5) return mix(vec3(0.72, 0.52, 0.27), vec3(0.95, 0.82, 0.56), noise(vec2(lat * 9.0, 4.0))); if (id < 6.5) return mix(vec3(0.38, 0.70, 0.74), vec3(0.62, 0.88, 0.88), 0.5 + 0.5 * n.z); if (id < 7.5) return mix(vec3(0.05, 0.14, 0.58), vec3(0.14, 0.34, 0.85), noise(vec2(lon, lat * 6.0))); return vec3(0.60) * (0.65 + 0.5 * noise(g * 5.0)); }
void ball(inout vec3 c, vec2 p, vec3 w, float r, float id) {
  vec2 q = p - seen(w); float R = length(q); bool rings = id > 4.5 && id < 5.5; vec2 e = vec2(q.x, q.y / 0.42); e = vec2(e.x + 0.0, e.y); float er = length(e) / r; vec3 L = normalize(vec3(0, 0, 60) - w); vec3 ringC = vec3(0.80, 0.64, 0.38) * (0.55 + 0.6 * noise(vec2(er * 22.0, 3.0))) * (1.0 - 0.85 * smoothstep(0.05, 0.0, abs(er - 1.92))); float ringD = max(er - 2.25, 1.32 - er) * r * 0.6; if (rings && q.y < 0.0) put(c, ringC, ringD);
  if (R < r + 1.0) { vec3 v = vec3(q / r, 0); v.z = sqrt(max(0.0, 1.0 - dot(v.xy, v.xy))); vec3 n = vec3(v.x, v.y * FLAT + v.z * UP, -v.y * UP + v.z * FLAT); float lit = dot(n, L); vec3 s = skin(id, n, uSpin * (id < 1.5 ? 0.3 : 1.0) + id); s *= 0.17 + 1.30 * smoothstep(-0.12, 0.85, lit); vec3 h = normalize(L + vec3(0, UP, FLAT)); s += vec3(1.0, 0.85, 0.6) * 0.35 * pow(max(dot(n, h), 0.0), 40.0); s += vec3(0.10, 0.16, 0.26) * pow(1.0 - v.z, 3.0) * 0.5; put(c, s, R - r); }
  if (rings && q.y >= 0.0) put(c, ringC, ringD); }
void main() {
  vec2 p = vUv * uSize, d = p - uMid, q = vec2(d.x, d.y / FLAT); float r = length(q), R = uR, k, sd; vec3 c;
  // A dark table, and stars in the enamel of the plate.
  c = mix(vec3(0.030, 0.014, 0.010), vec3(0.085, 0.036, 0.020), noise(vec2(p.x * 0.012 + noise(p * 0.02), p.y * 0.16)) * 0.7 + 0.3 * noise(vec2(p.x * 0.05, p.y * 1.3))) * (1.3 - 0.8 * length((p - uMid) / uSize)); c *= 1.0 - 0.75 * smoothstep(1.16, 0.96, length(q - vec2(3, 16)) / R);
  float thick = 13.0; if (r > R && length(vec2(d.x, (d.y - thick) / FLAT)) < R) { float a = d.x / R; put(c, brass(0.35 - 1.1 * abs(a + 0.35)) * (0.35 + 0.25 * step(0.5, fract(a * 40.0))), length(vec2(d.x, (d.y - thick) / FLAT)) - R); }
  if (r < R + 1.0) {
    float glow = 0.10 + 1.25 * exp(-r / 62.0) + 0.16 * exp(-r / 170.0); vec3 s = mix(vec3(0.006, 0.020, 0.075), vec3(0.012, 0.050, 0.150), noise(q * 0.05)) * 2.4 * glow; vec2 cell = floor(q / 11.0), f = fract(q / 11.0) - 0.5; float h = hash(cell + 40.0); vec2 o = vec2(hash(cell), hash(cell + 9.0)) - 0.5; float st = length(f - o * 0.6) * 11.0; if (h > 0.72) s += vec3(1.0, 0.78, 0.36) * smoothstep(0.4 + 1.1 * hash(cell + 3.0), 0.0, st) * (0.35 + glow);
    for (int i = 0; i < 9; i++) { vec4 b = uBall[i]; if (b.w > 7.5) continue; s += vec3(0.85, 0.55, 0.20) * 0.42 * smoothstep(0.9, 0.0, abs(r - length(b.xy))) * (0.25 + glow); }
    if (r > R * 0.835) { float a = atan(-q.y, q.x), e = (r / R - 0.835) / 0.165; s = brass(0.20 + 0.30 * cos(2.0 * a - 1.0) + 0.05 * noise(vec2(r * 2.0, a * 3.0))) * (0.50 + 0.35 * cos(a - 2.0)); float tick = abs(fract(a / 6.28318 * 73.0) - 0.5) / 73.0 * 6.28318 * r; s *= 1.0 - 0.7 * smoothstep(1.0, 0.3, (0.5 / 73.0 * 6.28318 * r) - tick) * step(e, 0.16); s *= 1.0 - 0.6 * smoothstep(0.03, 0.0, abs(e - 0.18)); s *= 1.0 - 0.7 * smoothstep(0.10, 0.0, abs(e - 0.0)); s += vec3(1.0, 0.8, 0.45) * 0.5 * smoothstep(0.06, 0.0, abs(e - 0.95)); vec4 t = texture(uDial, q / (2.0 * R) + 0.5); s = mix(s, t.rgb * t.rgb / max(t.a, 0.01), t.a); }
    put(c, s, r - R); if (uRing > 0.0) c = mix(c, vec3(1), smoothstep(1.4, 0.4, abs(r - R * 0.82)));
    gear(c, q, vec2(0), 45.0, 40.0, uTurn, 2.0, vec3(1.0)); gear(c, q, vec2(-63.0, 27.0), 19.0, 18.0, -uTurn * 40.0 / 18.0 + 0.12, 2.0, vec3(1.0, 0.80, 0.70)); gear(c, q, vec2(51.0, 48.0), 20.5, 19.0, -uTurn * 40.0 / 19.0, 2.0, vec3(1.0, 0.86, 0.60)); gear(c, q, vec2(0), 24.0, 22.0, -uTurn * 3.1, 7.0, vec3(0.95, 0.70, 0.55)); }
  // The arms, furthest away first, and then the lamp in the middle at its own place in the order.
  bool sun = false; float height = 48.0;
  for (int i = 0; i < 9; i++) { vec4 b = uBall[i]; float R2 = length(b.xy);
    if (!sun && b.y > 0.0) { sun = true; vec2 g = p - seen(vec3(0, 0, 60)); float D = length(g); vec2 g2 = p - seen(vec3(0, 0, 26)); float post = max(abs(d.x) - 4.0, abs(p.y - seen(vec3(0, 0, 28)).y) - 22.0); put(c, brass(d.x / 4.0 * -0.7) , post); float n = noise(g * 0.25 + uSpin * 0.05) * 0.5 + 0.5 * noise(g * 0.6); vec3 s = mix(vec3(1.0, 0.52, 0.09), vec3(1.0, 0.95, 0.70), smoothstep(21.0, 3.0, D + 5.0 * n)); put(c, s * 1.25, D - 19.0); c += vec3(1.0, 0.55, 0.16) * (0.55 * exp(-max(D - 17.0, 0.0) / 13.0) + 0.12 * exp(-D / 75.0)); }
    float id = b.w, z = id > 7.5 ? 30.0 : 34.0 - id * 3.2; vec3 w = vec3(b.xy, id > 7.5 ? 58.0 : height); vec2 A = id > 7.5 ? seen(vec3(uMoon.xy, z)) : seen(vec3(0, 0, z)), B = seen(vec3(b.xy, z)), T = seen(w); vec2 lo = min(min(A, B), T) - 34.0, hi = max(max(A, B), T) + 34.0; if (any(lessThan(p, lo)) || any(greaterThan(p, hi))) continue;
    float fat = id > 7.5 ? 0.9 : 1.9, warm = 0.30 + 1.0 * exp(-r / 75.0), D = rod(p - vec2(2.0, 0.62 * z), A, B, k, sd); c *= 1.0 - 0.45 * smoothstep(fat + 2.5, 0.0, D); D = rod(p, A, B, k, sd); put(c, brass(0.62 - 1.0 * abs(sd / fat - 0.25 * sign(B.x - A.x + 1e-4))) * warm * 1.25, D - fat); if (id < 7.5) put(c, brass(dot((p - A) / 5.0, vec2(-0.4, -0.8)) + 0.2) * warm, length((p - A) / vec2(1.0, 0.7)) - 5.0); D = rod(p, B, T, k, sd); put(c, brass(-(p.x - B.x) / 1.3 * 0.7) * warm * 1.2, D - (id > 7.5 ? 0.7 : 1.2)); put(c, brass(dot((p - B) / 3.4, vec2(-0.5, -0.8))) * warm * 1.3, length(p - B) - (id > 7.5 ? 1.4 : 3.2)); ball(c, p, w, b.z, id); }
  c = sqrt(max(c, 0.0)); vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// #endregion brass

// #region run
const SIZES = [4.6, 7, 7.6, 5.8, 14.5, 11, 9, 8.6], OUT = [0.235, 0.315, 0.405, 0.495, 0.60, 0.69, 0.765, 0.815]; let mid = [200, 200], pic = null, stale = true, placed = '';
canvas.addEventListener('paint', (e) => { if (!e.changedElements || e.changedElements.includes(dial)) stale = true; });
function place(W) { const D = dial.offsetWidth, key = `${W} ${D}`; mid = [W / 2, D / 2 * FLAT + 62]; if (key === placed) return; placed = key; const put = (el, m) => { const q = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(m) }); el.toggleAttribute('data-hit'); }; put(page, new DOMMatrix()); put(dial, new DOMMatrix([1, 0, 0, FLAT, mid[0] - D / 2, mid[1] - D / 2 * FLAT])); }
const scene = pageScene(canvas, page, {
  name: 'orrery', status: $('status'), onPlain: () => { document.querySelector('.plain-fallback')?.prepend(dial); knob.hidden = true; run.hidden = true; setInterval(() => { if (trip) { day = trip.to; trip = null; tell(); } }, 100); },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.3), look: sim.program(LOOK) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.look.p); }; pic = null; stale = true; placed = ''; return k; },
  frame({ kit: k, page: tex, dt, W, H }) {
    place(W); if (stale || !pic) { pic = scene.stage.upload(dial); stale = false; scene.stage.begin(); }
    const was = day; if (playing) { day = hold(day + dt * 30); if (day >= HIGH) play(false); } else if (trip) { trip.t += dt; const u = Math.min(1, trip.t / trip.long), e = trip.slide ? 1 - (1 - u) ** 3 : u * u * u * (u * (u * 6 - 15) + 10); day = trip.from + (trip.to - trip.from) * e; if (u === 1) { day = trip.to; trip = null; } }
    if (day !== was) tick(); tell();
    const R = dial.offsetWidth / 2, by = R / 196, all = NAMES.map((n, i) => { const a = longitude(n, day) * RAD, o = OUT[i] * R; return [Math.cos(a) * o, -Math.sin(a) * o, SIZES[i] * by, i]; }), earth = all[2], m = (longitude('Earth', day) + 180 + moonAge(day)) * RAD; all.push([earth[0] + Math.cos(m) * 15 * by, earth[1] - Math.sin(m) * 15 * by, 2.7 * by, 8]); all.sort((a, b) => a[1] - b[1]);
    const turn = (day / 365.25 * Math.PI * 2 * 0.5) % (Math.PI * 2 * 990);
    k.finish.run(k.look, { uPage: tex, uDial: pic, uSize: [W, H], uMid: mid, uR: R, uTurn: turn, uSpin: (day * 0.12) % (Math.PI * 200), uRing: knob.matches(':focus-visible') ? 1 : 0, uBall: { size: 4, list: new Float32Array(all.flat()) }, uMoon: [earth[0], earth[1], 0] }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || playing || !!trip || day !== was;
  },
});
for (const el of [page, dial]) for (const t of ['focusin', 'focusout']) el.addEventListener(t, wake); tell(); when.value = textOf(day);
// #endregion run
window.__orrery = { get frames() { return scene.frames; }, get day() { return day; }, windTo, play, daysOf };

// ---------------------------------------------------------------- live checks
const off = (a, b) => Math.abs(between(a * RAD, b * RAD)) / RAD;
const tests = [
  { name: 'The Earth\'s where it should be on an equinox', expect: 'pass', why: 'In March 2026 the sun was at 0 degrees on the 20th, so seen from the sun the Earth was at 180. In September it\'s the other way round', run: async () => { const a = off(longitude('Earth', daysOf('2026-03-20')), 180), b = off(longitude('Earth', daysOf('2026-09-23')), 0); return need(a < 1 && b < 1, `It's out by ${a.toFixed(2)} and ${b.toFixed(2)} degrees.`); } },
  { name: 'The planets line up when they really did', expect: 'pass', why: 'Venus crossed the face of the sun on 6 June 2012, and Mercury did on 11 November 2019, so each was in line with the Earth', run: async () => { const v = off(longitude('Venus', daysOf('2012-06-06')), longitude('Earth', daysOf('2012-06-06'))), m = off(longitude('Mercury', daysOf('2019-11-11')), longitude('Earth', daysOf('2019-11-11'))); return need(v < 1.5 && m < 2, `Venus is out by ${v.toFixed(2)} degrees and Mercury by ${m.toFixed(2)}.`); } },
  { name: 'The moon\'s full when there was an eclipse', expect: 'pass', why: 'The moon was eclipsed on 14 March 2025 and 7 September 2025, which only happens when it\'s full', run: async () => { const a = off(moonAge(daysOf('2025-03-14')), 180), b = off(moonAge(daysOf('2025-09-07')), 180); return need(a < 8 && b < 8, `It's ${a.toFixed(1)} and ${b.toFixed(1)} degrees from full at noon on those days.`); } },
];
runTests($('tests'), supported ? tests : []);
