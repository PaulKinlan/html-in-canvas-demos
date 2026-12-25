// A gilded letter. CSS initial-letter sets it into the text, and a shader lays gold leaf on it for you to burnish.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { InkDistance } from '/lib/ink-distance.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('book'), page = $('page'), verse = $('verse'), pick = $('pick'), pad = $('pad'), reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region letter
const VERSES = {
  chaucer: 'Whan that Aprille with his shoures soote The droghte of March hath perced to the roote, And bathed every veyne in swich licour Of which vertu engendred is the flour; Whan Zephirus eek with his sweete breeth Inspired hath in every holt and heeth',
  beowulf: 'Hwæt! We Gardena in geardagum, þeodcyninga, þrym gefrunon, hu ða æþelingas ellen fremedon. Oft Scyld Scefing sceaþena þreatum, monegum mægþum, meodosetla ofteah, egsode eorlas. Syððan ærest wearð feasceaft funden, he þæs frofre gebad.',
  sumer: 'Sumer is icumen in, Lhude sing cuccu! Groweth sed and bloweth med And springth the wde nu, Sing cuccu! Awe bleteth after lomb, Lhouth after calue cu, Bulluc sterteth, bucke uerteth, Murie sing cuccu! Cuccu, cuccu, Wel singes thu cuccu; Ne swik thu nauer nu.',
};
/** Where the browser has put the big letter. The rest of the first line starts where the letter ends, or underneath if there's no room. */
export function place(p) { const css = getComputedStyle(p), lines = parseFloat(css.getPropertyValue('--lines')), line = parseFloat(css.lineHeight), r = document.createRange(); r.setStart(p.firstChild, 1); r.setEnd(p.firstChild, 2); const a = p.getBoundingClientRect(), b = r.getBoundingClientRect(), k = p.offsetWidth / (a.width || 1); let w = (b.left - a.left) * k; if (w < 20) { r.setStart(p.firstChild, 0); r.setEnd(p.firstChild, 1); w = (r.getBoundingClientRect().right - a.left) * k + 22; } let h = lines * line;
  // A long word that doesn't fit beside the letter goes under it, a little higher than usual, so the box stops above it.
  for (let i = 1; i < p.firstChild.length; i++) { r.setStart(p.firstChild, i); r.setEnd(p.firstChild, i + 1); const c = r.getBoundingClientRect(); if (c.width && (c.left - a.left) * k < 5) { h = Math.min(h, (c.top - a.top) * k); break; } } return { x: p.offsetLeft, y: p.offsetTop, w: Math.min(w, p.offsetWidth), h }; }
// #endregion letter

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec4 over(vec4 a, vec4 b) { return vec4(mix(a.rgb, b.rgb, b.a), 1); }`;

// #region paint
// The vellum and everything painted on it. Drawn twice: once for the colours, and once for how high the gold stands.
const PAINT = COMMON + `
uniform vec2 uSize; uniform vec4 uBox; uniform sampler2D uInk; uniform float uGold, uFoot;
float ivy(vec2 q, float a) { q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)); float d = length(q - vec2(5.2, 0)) - 3.6; d = min(d, length(q - vec2(1.6, 3.4)) - 3.0); d = min(d, length(q - vec2(1.6, -3.4)) - 3.0); float tip = max(abs(q.y) * 0.9 + (q.x - 11.5) * 0.55, 4.0 - q.x); return min(d, tip); }
void main() { vec2 p = vUv * uSize; float gold = 1e3; vec3 c = mix(vec3(0.93, 0.86, 0.71), vec3(0.98, 0.94, 0.83), fbm(p * 0.012)); c *= 0.965 + 0.05 * fbm(p * 0.11) ; c *= 1.0 - 0.05 * smoothstep(0.62, 0.8, noise(p * 0.35)); vec2 e = min(p, uSize - p); c *= 1.0 - 0.22 * exp(-min(e.x, e.y) / 26.0);
  vec2 mid = uBox.xy + uBox.zw * 0.5, half_ = uBox.zw * 0.5, q = p - mid; float d = box(q, half_, 2.0);
  // The margin: a wandering stem with gold ivy leaves on it.
  { float x0 = uBox.x - 24.0, y0 = uBox.y + 6.0; float sway = 3.0 * sin(p.y * 0.052); float along = step(y0, p.y) * step(p.y, uFoot); float s = abs(p.x - x0 - sway * smoothstep(y0, y0 + 40.0, p.y)); float ink = along * smoothstep(1.3, 0.4, s); float id = floor((p.y - y0) / 25.0), f = (fract((p.y - y0) / 25.0) - 0.5) * 25.0, sd = mod(id, 2.0) * 2.0 - 1.0; float yc = y0 + (id + 0.5) * 25.0; float xc = x0 + 3.0 * sin(yc * 0.052) * smoothstep(y0, y0 + 40.0, yc); if (yc < uFoot - 6.0 && yc > y0) { vec2 g = vec2(p.x - xc, f); float wide = sd > 0.0 && yc < uBox.y + uBox.w + 12.0 ? 0.0 : 1.0; if (wide > 0.0) { vec2 tip = vec2(sd * 5.0, -5.0); vec2 u = g - clamp(dot(g, tip) / dot(tip, tip), 0.0, 1.0) * tip; ink = max(ink, smoothstep(1.2, 0.4, length(u))); gold = min(gold, ivy(g - tip, sd > 0.0 ? -0.35 : 3.49)); } }
    float yb = uFoot + 7.0 * sin(p.x * 0.036 + 1.0); float ab = step(x0 - 1.0, p.x) * step(p.x, uSize.x - 30.0); ink = max(ink, ab * smoothstep(1.3, 0.4, abs(p.y - yb))); float jd = floor((p.x - x0) / 27.0); float jx = x0 + (jd + 0.5) * 27.0, js = mod(jd, 2.0) * 2.0 - 1.0; if (jd > 0.0 && jx < uSize.x - 34.0) { vec2 g = p - vec2(jx, uFoot + 7.0 * sin(jx * 0.036 + 1.0)); vec2 tip = vec2(5.0, js * 5.0); vec2 u = g - clamp(dot(g, tip) / dot(tip, tip), 0.0, 1.0) * tip; ink = max(ink, smoothstep(1.2, 0.4, length(u))); if (mod(jd, 3.0) < 2.0) gold = min(gold, ivy(g - tip, js * 0.9)); else { float b = length(g - tip * 1.5) - 5.0; vec3 fl = mod(jd, 2.0) < 1.0 ? vec3(0.13, 0.25, 0.60) : vec3(0.76, 0.22, 0.25); float a = atan(g.y - tip.y * 1.5, g.x - tip.x * 1.5); b = length(g - tip * 1.5) - 5.2 - 1.5 * cos(a * 5.0); c = mix(c, fl * (0.8 + 0.4 * smoothstep(-6.0, 0.0, b)), smoothstep(0.6, -0.6, b)); c = mix(c, vec3(1.0, 0.95, 0.85), smoothstep(2.0, 1.2, length(g - tip * 1.5))); } }
    c = mix(c, vec3(0.20, 0.13, 0.09), ink * 0.85); c = mix(c, vec3(0.17, 0.10, 0.06), smoothstep(1.4, 0.4, abs(gold)) * 0.9); }
  // The panel behind the letter: blue and rose, with vines and white dots.
  if (d < 1.4) { float bar = box(q, half_ - 5.0, 1.5); c = vec3(0.13, 0.08, 0.06); if (d < -0.4) gold = min(gold, max(d + 0.4, -bar)); else gold = 1e3; if (bar < 0.0) { bool swap = q.x * q.y > 0.0; float in_ = box(q, half_ - 12.0, 1.0); vec3 blue = vec3(0.09, 0.19, 0.50), rose = vec3(0.68, 0.15, 0.20); c = in_ > 0.0 ? (swap ? blue : rose) : (swap ? rose : blue); c *= 0.86 + 0.26 * fbm(p * 0.09); if (abs(in_) < 0.8) c = vec3(0.98, 0.93, 0.82); if (in_ > 1.2) { float w = abs(q.x) / half_.x > abs(q.y) / half_.y ? q.y : q.x; float o = length(vec2(fract(w / 7.0) * 7.0 - 3.5, in_ - 3.6)); c = mix(c, vec3(1.0, 0.95, 0.85), smoothstep(1.5, 0.8, o)); }
      else if (in_ < -0.8) { vec2 u = abs(q) / (half_ - 12.0); float R = min(half_.x, half_.y); vec2 g = (abs(q) - (half_ - 12.0) * 0.52); float r = length(g), a = atan(g.y, g.x) * (swap ? 1.0 : -1.0); float gap = R * 0.155, turn = r / gap - a / 6.2832, line = abs(fract(turn) - 0.5) * gap; float vine = max(line - R * 0.034 * (1.1 - 0.4 * r / R), r - R * 0.46); 
          float petal = r - R * (0.115 + 0.045 * cos(a * 5.0)); vec2 lp = vec2(r - R * 0.40, mod(a * 6.0 / 6.2832, 1.0) - 0.5); float leaf = length(vec2(lp.x / (R * 0.10), (lp.y + lp.x * 0.012) / 0.23)) - 1.0; leaf *= R * 0.06; vec3 green = vec3(0.20, 0.50, 0.30), pale = swap ? vec3(0.96, 0.72, 0.40) : vec3(0.95, 0.60, 0.62); vec2 dots = fract(p / 8.0) - 0.5; c = mix(c, vec3(0.93, 0.92, 0.95), 0.75 * smoothstep(1.0, 0.5, length(dots) * 8.0));
          c = mix(c, vec3(0.10, 0.07, 0.10), smoothstep(1.6, 0.5, min(vine, leaf))); c = mix(c, green * (0.75 + 0.5 * smoothstep(-0.02 * R, 0.02 * R, g.y * 0.1 - vine)), smoothstep(0.4, -0.4, leaf)); c = mix(c, vec3(1.0, 0.98, 0.85), smoothstep(0.8, 0.2, abs(leaf + R * 0.030)) * 0.7); c = mix(c, pale * (0.72 + 0.4 * smoothstep(0.0, -R * 0.03, vine)), smoothstep(0.4, -0.4, vine)); c = mix(c, vec3(1.0, 0.97, 0.90), smoothstep(0.7, 0.2, abs(line - R * 0.004)) * step(vine, -0.5) * 0.8);
          c = mix(c, vec3(0.10, 0.06, 0.08), smoothstep(1.2, 0.2, petal)); c = mix(c, swap ? vec3(0.22, 0.38, 0.78) : vec3(0.86, 0.27, 0.24), smoothstep(0.4, -0.6, petal)); c = mix(c, vec3(1.0, 0.86, 0.42), smoothstep(R * 0.05, R * 0.035, r)); } }
    // The letter has a dark line round it, and the gold goes on top.
    float ink = texture(uInk, vUv).x; if (d < -6.0) { c = mix(c, vec3(0.09, 0.05, 0.05), smoothstep(3.0, 1.6, ink)); gold = min(gold, ink); } }
  if (uGold < 0.5) { outColor = vec4(c, 1); return; } float in_ = max(0.0, -gold), tall = min(in_ / 6.5, 1.0); tall = sqrt(max(0.0, 1.0 - (1.0 - tall) * (1.0 - tall))); outColor = vec4(tall, smoothstep(0.6, -0.4, gold), d < -6.0 ? 1.0 : 0.0, smoothstep(-0.2, -7.0, gold)); }`;
// #endregion paint

// #region rub
// Where you've rubbed, kept in a small picture. It only ever goes up.
const RUB = `
uniform sampler2D uFrom; uniform vec2 uSize, uA, uB; uniform float uHard; void main() { vec2 p = vUv * uSize, ab = uB - uA; float t = clamp(dot(p - uA, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0), d = length(p - uA - ab * t); outColor = vec4(uHard < 0.0 ? 0.0 : min(1.0, texture(uFrom, vUv).r + uHard * exp(-d * d / 190.0)), 0, 0, 1); }`;
// #endregion rub

// #region gold
const LOOK = COMMON + `
uniform sampler2D uPage, uColour, uHeight, uRub; uniform vec2 uSize, uLight; uniform vec4 uBox, uFlake[12]; uniform float uLow;
vec3 room(vec3 r, float rough) { vec3 L = normalize(vec3(uLight, 1.15)); float s = dot(r, L); vec3 c = mix(vec3(0.055, 0.035, 0.03), vec3(0.50, 0.46, 0.42), smoothstep(-0.55, 0.9, -r.y + 0.3 * r.x)); c += vec3(0.30, 0.20, 0.12) * smoothstep(0.1, 0.9, r.x); c += vec3(1.0, 0.93, 0.80) * (mix(2.4, 0.35, rough) * smoothstep(mix(0.955, 0.70, rough), mix(0.985, 1.0, rough), s) + mix(0.60, 0.45, rough) * pow(max(s, 0.0), mix(9.0, 3.0, rough))); return c; }
vec3 gilt(vec2 p, vec2 grad, float rough) { vec3 n = normalize(vec3(-grad, 1.0)), v = normalize(vec3((p - uSize * vec2(0.5, 0.42)) / 430.0, -1.0)), r = reflect(v, n); return vec3(1.0, 0.735, 0.30) * room(r, rough) * 1.25; }
void main() { vec2 p = vUv * uSize, px = 1.0 / vec2(textureSize(uHeight, 0)); vec4 h = texture(uHeight, vUv); vec3 c = texture(uColour, vUv).rgb; float lx = dot(normalize(vec3(uLight, 1.15)), vec3(0, 0, 1)); vec2 q = p - uBox.xy; bool inBox = q.x > -14.0 && q.y > -14.0 && q.x < uBox.z + 14.0 && q.y < uBox.w + 14.0; float rub = texture(uRub, vUv).r;
  vec2 k = px * uSize * 2.0; vec2 grad = vec2(texture(uHeight, vUv + vec2(px.x, 0)).r - texture(uHeight, vUv - vec2(px.x, 0)).r, texture(uHeight, vUv + vec2(0, px.y)).r - texture(uHeight, vUv - vec2(0, px.y)).r) / k * 4.6; vec4 below = texture(uHeight, vUv + uLight * 2.4 / uSize); c *= 1.0 - 0.42 * below.y * (1.0 - h.y);
  if (h.y > 0.0) { float done = h.z > 0.5 ? smoothstep(0.25, 0.85, rub) : 0.8; vec2 wob = vec2(noise(p * 0.10), noise(p * 0.10 + 40.0)) - 0.5; vec2 grain = vec2(noise(p * 0.9), noise(p * 0.9 + 17.0)) - 0.5; if (h.z < 0.5) grad *= 0.42; vec3 g = gilt(p, grad + wob * 0.16 + grain * mix(0.55, 0.035, done), 1.0 - done); g *= 1.0 - 0.35 * smoothstep(0.5, 0.0, h.x); c = mix(c, g, h.y); }
  // Loose leaf, laid on in squares over the letter. It breaks off where you rub.
  if (inBox) { float leaf = 0.0; vec2 tear = 5.0 * vec2(noise(p * 0.13), noise(p * 0.13 + 9.0)); vec2 bend = vec2(0); float seam = 1.0; for (int i = 0; i < 4; i++) { vec2 at = uBox.zw * (vec2(i % 2, i / 2) * 0.46 + 0.27) + 7.0 * (vec2(hash(vec2(i, 1.0)), hash(vec2(i, 2.0))) - 0.5); float a = 0.24 * (hash(vec2(i, 3.0)) - 0.5); vec2 u = q - at + tear - 2.5; u = vec2(u.x * cos(a) + u.y * sin(a), u.y * cos(a) - u.x * sin(a)); float d = box(u, uBox.zw * 0.275, 1.0) + 2.5 * noise(p * 0.33); if (d < 0.0) { leaf = 1.0; seam = smoothstep(0.0, 1.6, -d); bend = (vec2(hash(vec2(i, 5.0)), hash(vec2(i, 6.0))) - 0.5) * 0.35; } }
    float crack = noise(p * 0.24) * 0.6 + noise(p * 0.75) * 0.4, hold = smoothstep(0.02, 0.0, rub * 1.7 - crack - 0.10); float loose = leaf * hold; float lip = smoothstep(0.14, 0.0, crack + 0.10 - rub * 1.7) * step(0.05, rub); vec2 fold = vec2(fbm(p * 0.075 + 5.0) - fbm((p + vec2(1.5, 0)) * 0.075 + 5.0), fbm(p * 0.075 + 5.0) - fbm((p + vec2(0, 1.5)) * 0.075 + 5.0)) * 2.6; if (loose > 0.0) { vec3 g = gilt(p, bend + fold + grad * 0.35 + (vec2(noise(p * 0.55), noise(p * 0.55 + 7.0)) - 0.5) * 0.10, 0.62); g = g / (1.0 + 0.45 * g) * (0.92 + 0.2 * seam); g += lip * 0.25; c = mix(c, g, loose); } }
  for (int i = 0; i < 12; i++) { vec4 f = uFlake[i]; if (f.w <= 0.0) continue; vec2 u = p - f.xy; if (dot(u, u) > 160.0) continue; float a = f.z; u = vec2(u.x * cos(a) + u.y * sin(a), (u.y * cos(a) - u.x * sin(a)) / max(0.25, abs(cos(a * 1.7)))); float d = box(u, vec2(4.6, 3.4), 0.6) + 2.2 * noise(p * 0.5 + float(i) * 5.0) - 1.0; c = mix(c, vec3(1.0, 0.76, 0.32) * (0.35 + 1.1 * abs(sin(a * 1.7 + 0.6))), smoothstep(0.5, -0.5, d) * min(1.0, f.w)); }
  vec4 t = texture(uPage, vUv); bool own = q.x > -2.0 && q.y > -6.0 && q.x < uBox.z - 1.0 && q.y < uBox.w + 1.0; if (!own) c = c * (1.0 - t.a) + t.rgb; if (p.y < uLow) c *= 0.93 + 0.10 * smoothstep(1.1, 0.1, length(vUv - vec2(0.5) - uLight * 0.35)); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 210.0, 1); }`;
// #endregion gold

// #region run
let stirred = true, spot = null, stale = true, wipe = true, fill = 0, light = [-0.35, -0.55], aim = [-0.35, -0.55], still = null; const strokes = [], flakes = Array.from({ length: 12 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, a: 0, s: 0, life: 0 })); let turn = 0; function wake() { stirred = true; scene?.wake(); }
function flick(x, y, dx, dy) { if (reduced.matches) return; const f = flakes[turn++ % 12]; Object.assign(f, { x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14, vx: dx * 5 + (Math.random() - 0.5) * 60, vy: dy * 5 - 40 - Math.random() * 40, a: Math.random() * 6, s: (Math.random() - 0.5) * 12, life: 1.5 }); }
function fit() { spot = place(verse); pad.style.cssText = `left: ${spot.x}px; top: ${spot.y}px; width: ${spot.w}px; height: ${spot.h}px`; }
function turnTo() { verse.textContent = VERSES[pick.value]; stale = wipe = true; fill = 0; fit(); wake(); }
const scene = pageScene(canvas, page, {
  name: 'gilded-letter', status: $('status'),
  setup({ sim, W, H, w }) { fit(); const s = 2, k = { finish: new SharpFinish(sim, W, H, w, 2.2), look: sim.program(LOOK), paint: sim.program(PAINT), rubbing: sim.program(RUB), ink: new InkDistance(sim, W, H, 2), colour: sim.target(W * s, H * s, 'rgba8', 'linear'), height: sim.target(W * s, H * s, 'rgba8', 'linear'), rub: sim.pair(Math.round(W / 2), Math.round(H / 2), 'rgba16f', 'linear'), low: page.querySelector('.low').offsetTop }; stale = wipe = true; k.free = () => { k.finish.free(); k.ink.free(); sim.free(k.colour, k.height, k.rub); for (const p of [k.look, k.paint, k.rubbing]) sim.gl.deleteProgram(p.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H, changed }) {
    const box = [spot.x, spot.y, spot.w - 9, spot.h]; if (stale) { stale = false; k.ink.update(tex); for (const g of [0, 1]) sim.run(k.paint, g ? k.height : k.colour, { uSize: [W, H], uBox: box, uInk: k.ink.map, uGold: g, uFoot: k.low - 34 }); } if (wipe) { wipe = false; strokes.length = 0; for (let i = 0; i < 2; i++) { sim.run(k.rubbing, k.rub.write, { uFrom: k.rub.read, uSize: [W, H], uA: [0, 0], uB: [0, 0], uHard: -9 }); k.rub.swap(); } }
    if (fill > 0) { const n = Math.min(3, fill), row = 14, all = Math.ceil(box[3] / row); for (let i = 0; i < n; i++) { const j = 3 * all - fill, y = box[1] + ((j % all) + 0.5) * row, a = [box[0] - 4, y], b = [box[0] + box[2] + 4, y]; strokes.push(j % 2 ? [a, b] : [b, a]); if (j < all) flick(box[0] + Math.random() * box[2], y, j % 2 ? 9 : -9, 0); fill--; } }
    for (const [a, b] of strokes.splice(0)) { sim.run(k.rubbing, k.rub.write, { uFrom: k.rub.read, uSize: [W, H], uA: a, uB: b, uHard: 0.42 }); k.rub.swap(); }
    const e = reduced.matches ? 1 : 1 - Math.exp(-dt * 7); let moving = false; light = light.map((v, i) => { const to = aim[i]; if (Math.abs(to - v) < 0.002) return to; moving = true; return v + (to - v) * e; }); let live = false; for (const f of flakes) if (f.life > 0) { live = true; f.life -= dt; f.vy += 90 * dt; f.vx *= Math.exp(-dt * 2.4); f.vy *= Math.exp(-dt * 1.4); f.x += (f.vx + 18 * Math.sin(f.a)) * dt; f.y += f.vy * dt; f.a += f.s * dt; }
    k.finish.run(k.look, { uPage: tex, uColour: k.colour, uHeight: k.height, uRub: k.rub.read, uSize: [W, H], uLight: light, uBox: box, uFlake: { size: 4, list: new Float32Array(flakes.flatMap((f) => [f.x, f.y, f.a, Math.max(0, f.life * 2)])) }, uLow: k.low }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || moving || live || fill > 0;
  },
});
let last = null; const where = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * page.offsetWidth / r.width, (e.clientY - r.top) * page.offsetHeight / r.height]; }, shine = (p) => { aim = [(p[0] / page.offsetWidth - 0.5) * 1.5, (p[1] / page.offsetHeight - 0.45) * 1.5]; wake(); };
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); last = where(e); strokes.push([last, last]); shine(last); }); pad.addEventListener('pointermove', (e) => { if (!last || !pad.hasPointerCapture(e.pointerId)) return; for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = where(c), d = Math.hypot(p[0] - last[0], p[1] - last[1]); if (d < 2) continue; strokes.push([last, p]); if (Math.random() < d / 30) flick(...p, p[0] - last[0], p[1] - last[1]); last = p; } shine(last); }); for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => { last = null; });
page.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !last) shine(where(e)); });
addEventListener('deviceorientation', (e) => { if (e.beta === null || reduced.matches || last) return; still ??= [e.gamma, e.beta]; const to = [-0.35 + (e.gamma - still[0]) / 28, -0.55 + (e.beta - still[1]) / 28].map((v) => Math.max(-1.1, Math.min(1.1, v))); if (Math.hypot(to[0] - aim[0], to[1] - aim[1]) > 0.02) { aim = to; wake(); } });
$('rubit').addEventListener('click', () => { fill = 3 * Math.ceil(spot.h / 14); wake(); }); $('again').addEventListener('click', () => { wipe = true; fill = 0; wake(); }); pick.addEventListener('change', turnTo); page.addEventListener('submit', (e) => e.preventDefault()); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); turnTo(); document.fonts?.ready.then(() => { stale = true; fit(); wake(); });
// #endregion run
window.__gild = { get frames() { return scene.frames; }, get spot() { return spot; }, verse };

// ---------------------------------------------------------------- live checks
const sample = (css, fn) => { const p = document.createElement('p'); p.className = 'gild-check'; p.style.cssText = `position:fixed;left:-900px;top:0;width:300px;margin:0;font:20px/30px serif;--lines:4;${css}`; p.textContent = 'Whan that Aprille with his shoures soote the droghte of March hath perced to the roote and bathed every veyne'; document.body.append(p); try { return fn(p); } finally { p.remove(); } };
const tests = [
  { name: 'The browser knows initial-letter', expect: 'pass', why: 'Ask CSS.supports()', run: () => need(CSS.supports('initial-letter', '4') || CSS.supports('-webkit-initial-letter', '4'), 'It does.') },
  { name: 'The letter takes up four lines', expect: 'pass', why: 'Look at where each line of the text starts', run: () => sample('', (p) => { const r = document.createRange(), t = p.firstChild, left = p.getBoundingClientRect().left, lines = new Map(); for (let i = 1; i < t.length; i++) { r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getBoundingClientRect(); if (b.width && !lines.has(Math.round(b.top))) lines.set(Math.round(b.top), b.left - left); } const pushed = [...lines.values()].filter((x) => x > 20).length; return need(pushed === 4, `${pushed} lines start to the right of it.`); }) },
  { name: 'The page can find the letter', expect: 'pass', why: 'Work out its box and see that it’s four lines tall and not the whole width', run: () => sample('', (p) => { const b = place(p); return need(b.h > 110 && b.h <= 120 && b.w > 60 && b.w < 200, `${b.w.toFixed(0)} by ${b.h.toFixed(0)} px.`); }) },
];
runTests($('tests'), supported ? tests : []);
