// A clay calculator. The only thing that says how high a key stands, or how far it's pushed in, is its CSS box-shadow.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('clay'), page = $('page'), out = $('sum'), flat = $('flat'), sun = $('sun'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
const parts = [...page.querySelectorAll('.up')], MOST = 24;

// #region shadow
/** Turn a computed box-shadow into a height in pixels, and the way the light's going. A blur of 2 px means it's 1 px off the ground. An inset shadow means it's below it. */
export function readShadow(text) {
  let height = 0, x = 0, y = 0; for (const one of text.split(/,(?![^(]*\))/)) { const n = one.replace(/\w+\([^)]*\)/, '').match(/-?[\d.]+(?=px)/g)?.map(Number); if (!n) continue; const inset = one.includes('inset'); height += (inset ? -0.5 : 0.5) * n[2]; if (!inset && n[2] > 0.5) { x = n[0] / n[2]; y = n[1] / n[2]; } } return { height, x, y };
}
// #endregion shadow

// #region light
// The light goes in as CSS too: two numbers that every shadow on the page is worked out from.
let light = [0.42, 0.62]; const point = (x, y) => { const far = Math.hypot(x, y) || 1, k = Math.min(1.5, Math.max(0.35, far)) / far; light = [x * k, y * k]; page.style.setProperty('--lx', light[0].toFixed(3)); page.style.setProperty('--ly', light[1].toFixed(3)); sun.style.translate = `${(-light[0] / 1.5 * 34).toFixed(1)}px ${(-light[1] / 1.5 * 34).toFixed(1)}px`; wake(); };
const ring = $('sky'); let held = null; const aim = (e) => { const r = ring.getBoundingClientRect(); point(-(e.clientX - r.left - r.width / 2) / 34 * 1.5, -(e.clientY - r.top - r.height / 2) / 34 * 1.5); };
ring.addEventListener('pointerdown', (e) => { held = e.pointerId; ring.setPointerCapture(held); aim(e); }); ring.addEventListener('pointermove', (e) => { if (held === e.pointerId) aim(e); }); for (const t of ['pointerup', 'pointercancel']) ring.addEventListener(t, () => { held = null; });
ring.addEventListener('keydown', (e) => { const by = { ArrowLeft: -0.14, ArrowUp: -0.14, ArrowRight: 0.14, ArrowDown: 0.14 }[e.key]; if (!by) return; e.preventDefault(); const c = Math.cos(by), s = Math.sin(by); point(light[0] * c - light[1] * s, light[0] * s + light[1] * c); ring.setAttribute('aria-valuenow', Math.round((Math.atan2(-light[0], light[1]) * 180 / Math.PI + 360) % 360)); });
// #endregion light

// #region sums
let left = null, op = '', typing = '0', fresh = true; const show = (n) => { if (!Number.isFinite(n)) return 'No'; const t = String(Number(n.toPrecision(9))); return t.length > 10 ? n.toExponential(4) : t; };
export const work = (a, o, b) => o === '+' ? a + b : o === '−' ? a - b : o === '×' ? a * b : b === 0 ? NaN : a / b;
function press(k) { if (/\d/.test(k)) { typing = fresh || typing === '0' ? k : typing.length < 9 ? typing + k : typing; fresh = false; } else if (k === '.') { typing = fresh ? '0.' : typing.includes('.') ? typing : `${typing}.`; fresh = false; } else if (k === 'C') { left = null; op = ''; typing = '0'; fresh = true; } else { const n = Number(typing); if (op && !fresh) typing = show(work(left, op, n)); left = Number(typing); op = k === '=' ? '' : k; fresh = true; if (typing === 'No') { left = null; op = ''; } } out.textContent = typing; for (const b of page.querySelectorAll('.op')) b.toggleAttribute('data-on', b.value === op && fresh); wake(); }
page.addEventListener('click', (e) => { const b = e.target.closest('.key'); if (b) press(b.value); }); page.addEventListener('submit', (e) => e.preventDefault()); flat.addEventListener('change', () => wake());
page.addEventListener('keydown', (e) => { if (e.target.closest('#sky') || e.ctrlKey || e.metaKey || e.altKey) return; const k = { '*': '×', '/': '÷', '-': '−', Backspace: 'C', c: 'C', '+': '+', '=': '=', '.': '.' }[e.key] ?? (/^\d$/.test(e.key) ? e.key : ''); if (!k) return; e.preventDefault(); const b = parts.find((p) => p.value === k); b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 110); press(k); });
for (const t of ['transitionrun', 'pointerdown', 'pointerup', 'focusin', 'focusout']) page.addEventListener(t, () => wake());
// #endregion sums

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region height
// First a map of how high the clay is everywhere. x is the height, y is how much of a key there is there.
const HEIGHT = COMMON + `
uniform vec2 uSize; uniform vec4 uAt[${MOST}]; uniform vec4 uLift[${MOST}]; uniform int uCount;
float rounded(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() { vec2 p = vUv * uSize; float h = 2.2 * (noise(p * 0.018) + 0.4 * noise(p * 0.05)), own = 0.0;
  for (int i = 0; i < ${MOST}; i++) { if (i >= uCount) break; vec4 a = uAt[i]; vec2 q = p - a.xy; if (abs(q.x) > a.z + 14.0 || abs(q.y) > a.w + 14.0) continue; float up = uLift[i].x, r = uLift[i].y, k = float(i); vec2 wob = (vec2(noise(p * 0.05 + k * 7.0), noise(p * 0.05 + k * 7.0 + 40.0)) - 0.5) * 2.6; float d = rounded(q + wob, a.zw, r);
    if (up >= 0.0) { float x = clamp((2.0 - d) / (9.0 + up * 0.55), 0.0, 1.0), dome = sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x))); float dent = 0.16 * up * exp(-dot(q, q) / (a.w * a.w * 0.42)); h = mix(h, h * 0.3, x) + (up + 1.5) * dome - dent * step(0.0, up); h -= 1.6 * exp(-(d - 3.0) * (d - 3.0) / 10.0); }
    else { float x = clamp((3.0 - d) / 9.0, 0.0, 1.0); x = x * x * (3.0 - 2.0 * x); h = mix(h, h * 0.4, x) + up * x + 2.6 * exp(-(d - 5.0) * (d - 5.0) / 14.0); }
    own = max(own, smoothstep(1.2, -1.2, d)); }
  outColor = vec4(h, own, 0, 1); }`;
// #endregion height

// #region baked
// Fingerprints and tooth never change, so they're worked out once. Shadows are soft, so they're worked out for fewer pixels.
const TOOTH = COMMON + `
uniform vec2 uSize;
void main() { vec2 p = vUv * uSize;
  // Fingerprints, thumbed in here and there, and the fine tooth of the clay.
  vec2 cell = floor(p / 74.0), f = p - (cell + 0.5) * 74.0 - (vec2(hash(cell), hash(cell + 5.0)) - 0.5) * 44.0; float an = hash(cell + 11.0) * 6.28, ca = cos(an), sa = sin(an); f = vec2(f.x * ca + f.y * sa, -f.x * sa + f.y * ca); float inP = smoothstep(17.0, 8.0, length(f * vec2(1.0, 0.72))) * step(0.42, hash(cell + 23.0)); float ph = length(f * vec2(1.0, 0.8) + vec2(0, 7.0)) * 2.35 + 1.2 * noise(p * 0.10); vec2 rd = normalize(f + vec2(0, 7.0)); rd = vec2(rd.x * ca - rd.y * sa, rd.x * sa + rd.y * ca);
  outColor = vec4(rd * cos(ph) * 0.17 * inP + (vec2(noise(p * 0.55), noise(p * 0.55 + 30.0)) - 0.5) * 0.20 + (vec2(noise(p * 1.7 + 9.0), noise(p * 1.7 + 70.0)) - 0.5) * 0.15, 0, 1); }`;
const SHADE = `
uniform sampler2D uHigh; uniform vec2 uSize; uniform vec3 uLight;
float H(vec2 p) { return texture(uHigh, p / uSize).r; }
void main() { vec2 p = vUv * uSize; vec3 L = normalize(uLight); float h = H(p);
  // Walk towards the light over the map. Whatever sticks up above the line on the way throws a shadow here.
  float sh = 1.0, jig = 0.5; vec2 dir = L.xy / max(length(L.xy), 1e-3); float rise = L.z / max(length(L.xy), 1e-3); for (int i = 0; i < 16; i++) { float s = 1.5 + (float(i) + jig) * (1.6 + 0.22 * float(i)), over_ = H(p + dir * s) - h - s * rise; sh = min(sh, 1.0 - clamp((over_ + 0.09 * s + 0.4) / (0.20 * s + 1.2), 0.0, 1.0)); if (sh < 0.01) break; }
  float ao = 0.0; for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854 + jig, r = i % 2 == 0 ? 5.0 : 12.0; ao += clamp((H(p + vec2(cos(a), sin(a)) * r) - h) / r, 0.0, 1.2); } ao = 1.0 - 0.62 * ao / 8.0 * 1.7;
  outColor = vec4(sh, ao, 0, 1); }`;
// #endregion baked

// #region clay
const LOOK = COMMON + `
uniform sampler2D uPage, uHigh, uTooth, uShade; uniform vec2 uSize, uSky, uSun; uniform vec3 uLight; uniform float uFlat, uFocusOn; uniform vec4 uFocus;
float H(vec2 p) { return texture(uHigh, p / uSize).r; }
void main() {
  vec2 p = vUv * uSize; vec4 t = texture(uPage, vUv); vec3 board = vec3(0.780, 0.700, 0.600);
  if (p.x < uFlat) { vec3 c = board * (1.0 - t.a) + t.rgb; outColor = vec4(c, 1); return; }
  vec2 m = texture(uHigh, vUv).rg; float h = m.r, own = m.g; vec2 e = vec2(1.1, 0);
  vec2 g = vec2(H(p + e.xy) - H(p - e.xy), H(p + e.yx) - H(p - e.yx)) / 2.2; g += texture(uTooth, vUv).rg;
  vec3 n = normalize(vec3(-g, 1.0)), L = normalize(uLight);
  vec2 lit = texture(uShade, vUv).rg; float sh = lit.r, ao = lit.g;
  vec3 paint = own > 0.02 && t.a > 0.5 ? mix(board, t.rgb / t.a, own) : board; vec3 a2 = paint * paint; float dl = max(dot(n, L), 0.0), wrap = clamp((dot(n, L) + 0.35) / 1.35, 0.0, 1.0);
  vec3 c = a2 * (vec3(1.30, 1.18, 0.98) * (0.72 * dl * sh + 0.28 * wrap * mix(0.35, 1.0, sh)) + vec3(0.17, 0.21, 0.28) * ao * (0.7 + 0.3 * n.z)); c += a2 * a2 * vec3(1.0, 0.42, 0.22) * 0.30 * (1.0 - sh) * wrap; vec3 hv = normalize(L + vec3(0, 0, 1)); float nh = max(dot(n, hv), 0.0); c += vec3(1.0, 0.95, 0.85) * (0.075 * pow(nh, 14.0) + 0.05 * pow(nh, 60.0)) * sh; c *= mix(1.0, ao, 0.55);
  // The dish that the light's kept in.
  float sun = length(p - uSun); c = mix(c, vec3(1.0, 0.80, 0.28) * (0.95 + 0.25 * dot(p - uSun, vec2(-0.05))), smoothstep(8.8, 7.6, sun)); c += vec3(1.0, 0.62, 0.20) * 0.35 * exp(-max(sun - 8.0, 0.0) / 9.0);
  if (uFocusOn > 0.0) { vec2 q = abs(p - uFocus.xy) - uFocus.zw - 3.0 + 14.0; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 14.0; c = mix(c, vec3(0.03, 0.05, 0.16), smoothstep(1.8, 0.8, abs(d))); }
  c = sqrt(max(c, 0.0)); if (uFlat > 0.0) c = mix(c, vec3(1), smoothstep(1.6, 0.6, abs(p.x - uFlat))); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion clay

// #region run
let split = 0, last = '', stirred = true; function wake() { stirred = true; scene?.wake(); }
const spot = (el) => { let x = 0, y = 0; for (let e = el; e && e !== page; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return [x + el.offsetWidth / 2, y + el.offsetHeight / 2]; };
const scene = pageScene(canvas, page, {
  name: 'shadow-clay', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), look: sim.program(LOOK), height: sim.program(HEIGHT), high: sim.target(Math.round(W * 1.25), Math.round(H * 1.25), 'rgba16f', 'linear'), shader: sim.program(SHADE), shade: sim.target(Math.round(W * 1.1), Math.round(H * 1.1), 'rgba8', 'linear'), baker: sim.program(TOOTH), tooth: sim.target(Math.round(W * 2.2), Math.round(H * 2.2), 'rgba16f', 'linear') }; sim.run(k.baker, k.tooth, { uSize: [W, H] }); k.free = () => { k.finish.free(); sim.free(k.high, k.shade, k.tooth); for (const p of [k.look, k.height, k.shader, k.baker]) sim.gl.deleteProgram(p.p); }; last = ''; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    // Every key's shadow is read again on each frame, so while CSS moves it the clay moves as well.
    const at = [], lift = []; let ray = null; for (const el of parts) { const s = getComputedStyle(el), r = readShadow(s.boxShadow), [x, y] = spot(el); at.push(x, y, el.offsetWidth / 2, el.offsetHeight / 2); lift.push(r.height, Math.min(parseFloat(s.borderTopLeftRadius), el.offsetHeight / 2, el.offsetWidth / 2), 0, 0); if (r.x || r.y) ray ??= r; }
    const key = `${at} ${lift.map((v) => v.toFixed(2))}`, moved = key !== last; if (moved) { last = key; const full = (a) => ({ size: 4, list: new Float32Array([...a, ...Array(MOST * 4 - a.length).fill(0)]) }); sim.run(k.height, k.high, { uSize: [W, H], uAt: full(at), uLift: full(lift), uCount: { int: parts.length } }); }
    const to = flat.checked ? W : 0; split = reduced.matches || !dt ? to : split + (to - split) * (1 - Math.exp(-dt * 7)); if (Math.abs(to - split) < 0.7) split = to; ray ??= { x: light[0], y: light[1] };
    const sky = spot(ring), f = page.querySelector(':focus-visible'), ff = f && f !== flat ? spot(f) : [0, 0]; const uLight = [-ray.x, -ray.y, 0.60]; if (split < W) sim.run(k.shader, k.shade, { uHigh: k.high, uSize: [W, H], uLight }); k.finish.run(k.look, { uPage: tex, uHigh: k.high, uTooth: k.tooth, uShade: k.shade, uSize: [W, H], uLight, uSky: sky, uSun: [sky[0] - light[0] / 1.5 * 34, sky[1] - light[1] / 1.5 * 34], uFlat: split, uFocusOn: f && f !== flat ? 1 : 0, uFocus: f ? [...ff, f.offsetWidth / 2, f.offsetHeight / 2] : [0, 0, 0, 0] }, { page: tex, from: H - 46 });
    const more = stirred; stirred = false; return more || moved || split !== to;
  },
}); point(...light);
// #endregion run
window.__clay = { get frames() { return scene.frames; }, point, press, heights: () => parts.map((el) => readShadow(getComputedStyle(el).boxShadow).height) };

// ---------------------------------------------------------------- live checks
const box = async (css, fn) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:-999px;top:0;width:60px;height:60px;${css}`; document.body.append(d); try { return await fn(d); } finally { d.remove(); } };
const tests = [
  { name: 'It gets a height from a shadow', expect: 'pass', why: 'Read a box with "8px 12px 20px" and another with "inset 0 2px 10px"', run: async () => { const a = await box('box-shadow:8px 12px 20px #0008', (d) => readShadow(getComputedStyle(d).boxShadow)), b = await box('box-shadow:inset 0 2px 10px rgb(0 0 0 / 40%)', (d) => readShadow(getComputedStyle(d).boxShadow)); return need(a.height === 10 && a.x === 0.4 && b.height === -5, `${a.height} px up and ${-b.height} px down.`); } },
  { name: 'A key goes through the ground on its way down', expect: 'pass', why: 'Animate a box from a raised shadow to an inset one, stop it at a quarter, half and three quarters, and read the heights', run: async () => box('', (d) => { const a = d.animate([{ boxShadow: '0 0 20px #000, inset 0 0 0 #000' }, { boxShadow: '0 0 0 #000, inset 0 0 20px #000' }], 1000); a.pause(); const h = [250, 500, 750].map((t) => { a.currentTime = t; return readShadow(getComputedStyle(d).boxShadow).height; }); return need(h.join() === '5,0,-5', `${h.join(' px, ')} px.`); }) },
  { name: 'It can add up', expect: 'pass', why: 'Work out 12 × 12, 7 ÷ 2 and 1 ÷ 0 with the page\'s own sums', run: async () => { const a = work(12, '×', 12), b = work(7, '÷', 2), c = work(1, '÷', 0); return need(a === 144 && b === 3.5 && Number.isNaN(c), `${a}, ${b} and ${show(c)}.`); } },
];
runTests($('tests'), supported ? tests : []);
