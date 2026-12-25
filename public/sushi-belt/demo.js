// A sushi belt. CSS motion path carries the plates, which are buttons, and the shader draws what's on them.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('bar'), page = $('page'), belt = $('belt'), bill = $('bill'), total = $('total'), speed = $('speed'), plates = [...belt.querySelectorAll('button')], COUNT = plates.length, reduced = matchMedia('(prefers-reduced-motion: reduce)');
const MENU = [['Salmon', 3], ['Tuna', 4], ['Egg', 2], ['Cucumber rolls', 2], ['Salmon roe', 5], ['Prawn', 3], ['Avocado rolls', 4], ['Dango', 2]];

// #region ride
// The plates go round because CSS animates offset-distance. The slider changes how fast time goes for them.
const rides = plates.map((p) => p.getAnimations()[0]).filter(Boolean); let pace = 1;
function drive(v) { pace = v; for (const a of rides) if (v) { a.updatePlaybackRate(v); if (a.playState === 'paused') a.play(); } else a.pause(); wake(); }
speed.addEventListener('input', () => drive(Number(speed.value)));
/** Where a plate is on the page, after CSS has put it on the path. */
export function spotOf(el, root) { const a = el.getBoundingClientRect(), b = root.getBoundingClientRect(), k = root.offsetWidth / (b.width || 1); return [(a.left + a.width / 2 - b.left) * k, (a.top + a.height / 2 - b.top) * k]; }
// #endregion ride

// #region bill
const lift = plates.map(() => 0), going = plates.map(() => 0), kinds = plates.map((p, i) => i % MENU.length); let owed = 0, eaten = [];
function serve(i, kind) { kinds[i] = kind; const [name, price] = MENU[kind]; plates[i].setAttribute('aria-label', `${name}, £${price}`); plates[i].firstElementChild.textContent = `£${price}`; }
function write() { const by = new Map(); for (const k of eaten) by.set(k, (by.get(k) ?? 0) + 1); bill.replaceChildren(...[...by].map(([k, n]) => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span'); a.textContent = n > 1 ? `${n} × ${MENU[k][0]}` : MENU[k][0]; b.textContent = `£${n * MENU[k][1]}`; li.append(a, b); return li; })); owed = eaten.reduce((n, k) => n + MENU[k][1], 0); total.textContent = `£${owed}`; bill.scrollTop = bill.scrollHeight; $('hint').hidden = eaten.length > 0; }
belt.addEventListener('click', (e) => { const p = e.target.closest('button'), i = plates.indexOf(p); if (i < 0 || going[i]) return; eaten.push(kinds[i]); write(); going[i] = 1; p.setAttribute('aria-disabled', 'true'); wake(); setTimeout(() => { serve(i, Math.floor(Math.random() * MENU.length)); going[i] = -1; wake(); setTimeout(() => { going[i] = 0; p.removeAttribute('aria-disabled'); wake(); }, 700); }, 3200); });
$('pay').addEventListener('click', () => { eaten = []; write(); wake(); }); page.addEventListener('submit', (e) => e.preventDefault()); plates.forEach((p, i) => serve(i, kinds[i])); write();
// #endregion bill

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`;

// #region food
// Eight dishes, drawn once side by side. Each one gives a colour and a height, and the light comes from the height.
const FOOD = COMMON + `
vec4 over(vec4 a, vec4 b) { return b.w > a.w ? b : a; }
float dome(float d, float w) { float x = clamp(-d / w, 0.0, 1.0); return sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x))); }
vec4 rice(vec2 p, float d, float h) { vec2 id = floor(p * 15.0 + 0.4 * noise(p * 9.0)); float g = noise(p * 26.0) * 0.6 + noise(p * 48.0) * 0.4; return d > 0.0 ? vec4(0) : vec4(vec3(0.93, 0.91, 0.85) * (0.86 + 0.2 * g), h * dome(d, 0.13) + 0.035 * g); }
vec4 fish(vec2 p, vec3 a, vec3 b, float every, float wide) { vec2 q = p; q.y += 0.05 * sin(q.x * 4.0); float d = box(q, vec2(0.50, 0.225), 0.13); if (d > 0.0) return vec4(0); float s = fract((q.x + q.y * 0.55 + 0.10 * q.y * q.y) * every + 0.12 * noise(q * 6.0)); float line = smoothstep(wide, 0.0, abs(s - 0.5)); return vec4(mix(a * (0.92 + 0.16 * noise(q * vec2(5, 22))), b, line), 0.34 * dome(d, 0.15) + 0.16 + 0.02 * line); }
vec4 roll(vec2 p, vec3 core, vec3 edge, float r) { float l = length(p); if (l > r) return vec4(0); vec3 c = edge; float h = 0.30; if (l < r - 0.032) { float g = noise(p * 30.0); c = vec3(0.93, 0.91, 0.85) * (0.84 + 0.22 * g); h = 0.30 + 0.03 * g; } if (l < r * 0.42) { c = core * (0.85 + 0.3 * noise(p * 18.0)); h = 0.29; } return vec4(c, h * smoothstep(0.0, 0.035, r - l) + 0.02); }
vec4 dish(int k, vec2 p) { vec4 o = vec4(0); float a = -0.42; p = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
  if (k == 0 || k == 1 || k == 2 || k == 5) { for (int i = 0; i < 2; i++) { vec2 q = p - vec2(i == 0 ? -0.04 : 0.04, i == 0 ? -0.25 : 0.25); q *= 1.16; o = over(o, rice(q, box(q, vec2(0.46, 0.215), 0.18), 0.26));
      if (k == 0) o = over(o, fish(q, vec3(0.95, 0.40, 0.17), vec3(1.0, 0.80, 0.62), 5.0, 0.16)); if (k == 1) o = over(o, fish(q, vec3(0.66, 0.06, 0.09), vec3(0.80, 0.24, 0.24), 4.0, 0.10));
      if (k == 2) { float d = box(q, vec2(0.48, 0.20), 0.05); if (d < 0.0) o = over(o, vec4(vec3(0.97, 0.76, 0.20) * (0.88 + 0.16 * noise(q * vec2(4, 14))), 0.30 * dome(d, 0.05) + 0.14)); if (abs(q.x) < 0.085 && abs(q.y) < 0.235) o = over(o, vec4(vec3(0.05, 0.09, 0.06), 0.47)); }
      if (k == 5) { o = over(o, fish(q, vec3(0.97, 0.88, 0.80), vec3(0.94, 0.40, 0.20), 6.0, 0.34)); vec2 t = q - vec2(0.56, 0.0); float d = min(box(t - vec2(0.06, 0.07 + t.x * 0.5), vec2(0.10, 0.045), 0.04), box(t - vec2(0.06, -0.07 - t.x * 0.5), vec2(0.10, 0.045), 0.04)); if (d < 0.0) o = over(o, vec4(0.90, 0.27, 0.12, 0.22)); } } }
  if (k == 3 || k == 6) for (int i = 0; i < 4; i++) { vec2 c = vec2(i % 2 == 0 ? -0.27 : 0.27, i < 2 ? -0.27 : 0.27); vec2 q = p - c; if (k == 3) o = over(o, roll(q, vec3(0.34, 0.66, 0.24), vec3(0.04, 0.09, 0.06), 0.245)); else { o = over(o, roll(q, q.x > 0.0 ? vec3(0.62, 0.78, 0.26) : vec3(0.95, 0.42, 0.22), vec3(0.04, 0.09, 0.06), 0.205)); float l = length(q); if (l > 0.185 && l < 0.262) { vec2 u = q * 24.0; vec2 f = fract(u) - 0.5; o = over(o, vec4(vec3(0.98, 0.46, 0.08), 0.30 + 0.06 * (1.0 - dot(f, f) * 3.0))); } } }
  if (k == 4) for (int i = 0; i < 2; i++) { vec2 q = p - vec2(0.0, i == 0 ? -0.26 : 0.26); float d = box(q, vec2(0.47, 0.215), 0.20); if (d < 0.0) { o = over(o, vec4(0.05, 0.10, 0.07, 0.30)); if (d < -0.035) { o = vec4(0.70, 0.16, 0.02, 0.22); for (int j = 0; j < 2; j++) { vec2 u = (q + float(j) * vec2(0.055, 0.03)) / 0.105, id = floor(u), f = fract(u) - 0.5 - 0.22 * (vec2(hash(id), hash(id + 7.0)) - 0.5); float b = 1.0 - dot(f, f) * 5.2; if (b > 0.0) o = over(o, vec4(vec3(1.0, 0.36, 0.05), 0.24 + 0.10 * sqrt(b) + 0.03 * float(j))); } } } }
  if (k == 7) { if (abs(p.y) < 0.022 && p.x > -0.70 && p.x < 0.78) o = vec4(0.72, 0.52, 0.28, 0.12); for (int i = 0; i < 3; i++) { vec2 q = p - vec2(-0.41 + float(i) * 0.38, 0); float d = length(q) - 0.205; if (d < 0.0) o = over(o, vec4(i == 0 ? vec3(0.95, 0.60, 0.68) : i == 1 ? vec3(0.95, 0.93, 0.86) : vec3(0.58, 0.72, 0.38), 0.36 * dome(d, 0.205) + 0.1)); } }
  return o; }
void main() { vec2 g = vUv * vec2(8.0, 1.0); int k = int(floor(g.x)); vec2 p = (fract(g) - 0.5) * 2.16; float l = length(p);
  vec3 tint = k == 0 || k == 5 ? vec3(0.10, 0.42, 0.34) : k == 1 || k == 6 ? vec3(0.70, 0.10, 0.10) : k == 4 ? vec3(0.80, 0.56, 0.12) : vec3(0.12, 0.27, 0.60);
  float ring = smoothstep(0.02, 0.0, abs(l - 0.93)) + smoothstep(0.075, 0.055, abs(l - 0.82)); float wavey = 0.5 + 0.5 * sin(atan(p.y, p.x) * 28.0); vec3 c = mix(vec3(0.93, 0.92, 0.88), tint, clamp(ring * mix(1.0, wavey > 0.35 ? 1.0 : 0.25, step(abs(l - 0.82), 0.07)), 0.0, 1.0)); vec2 n2 = p / max(l, 1e-3); float slope = smoothstep(0.62, 0.80, l) * smoothstep(1.0, 0.90, l) - 0.8 * smoothstep(0.94, 1.0, l); float e = dot(-n2 * slope, vec2(-0.5, -0.7)); c *= 0.94 + 0.30 * e; c += 0.40 * smoothstep(0.10, 0.0, abs(l - 0.72)) * smoothstep(0.5, 1.0, dot(n2, normalize(vec2(0.5, 0.7))));
  // The dish and its shadow on the plate.
  float s = dish(k, (p - vec2(0.055, 0.080)) * 1.06).w; c *= 1.0 - 0.45 * smoothstep(0.0, 0.10, s); vec4 d = dish(k, p * 1.06); if (d.w > 0.0) { float q = 0.012; vec2 gr = vec2(dish(k, (p + vec2(q, 0)) * 1.06).w - dish(k, (p - vec2(q, 0)) * 1.06).w, dish(k, (p + vec2(0, q)) * 1.06).w - dish(k, (p - vec2(0, q)) * 1.06).w) / (2.0 * q); vec3 n = normalize(vec3(-gr * 0.55, 1.0)), L = normalize(vec3(-0.45, -0.65, 0.75)); float dif = 0.42 + 0.75 * max(dot(n, L), 0.0); c = d.rgb * dif; float wet = k == 3 || k == 7 ? 0.25 : 0.75, sp = max(dot(n, normalize(L + vec3(0, 0, 1))), 0.0); c += wet * 0.55 * pow(sp, 26.0); }
  outColor = vec4(c, smoothstep(1.0, 0.975, l)); }`;
// #endregion food

// #region counter
// The counter and the shape of the belt keep still, so they're drawn once. The belt's own pattern moves, so only its place is kept.
const PLACE = `
uniform vec2 uSize; uniform vec4 uBelt; uniform float uRound;
void main() { vec2 p = vUv * uSize - uBelt.xy, b = uBelt.zw, k = b - uRound; vec2 q = abs(p) - k; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRound; float arc = 1.5708 * uRound, side = 2.0 * k.y, top = 2.0 * k.x, s; // How far along the path, clockwise from the top left.
  if (q.x > 0.0 && q.y > 0.0) { float a = atan(q.y, q.x) * uRound; s = p.x > 0.0 ? (p.y < 0.0 ? top + arc - a : top + arc + side + a) : (p.y > 0.0 ? 2.0 * top + 2.0 * arc + side + arc - a : 2.0 * top + 3.0 * arc + 2.0 * side + a); } else if (q.y - 0.0 > q.x) s = p.y < 0.0 ? p.x + k.x : top + 2.0 * arc + side + k.x - p.x; else s = p.x > 0.0 ? top + arc + p.y + k.y : 2.0 * top + 3.0 * arc + side + k.y - p.y;
  outColor = vec4(d, s, 0, 1); }`;
const LOOK = COMMON + `
uniform sampler2D uPage, uFood, uPlace, uWood; uniform vec2 uSize; uniform vec4 uPlate[${COUNT}], uNote, uFocus; uniform float uMove, uLow, uPitch, uTime;
void main() { vec2 p = vUv * uSize; vec3 c = texture(uWood, vUv).rgb; vec4 at = texelFetch(uPlace, ivec2(vUv * vec2(textureSize(uPlace, 0))), 0); vec4 soft = texture(uPlace, vUv); float d = soft.x;
  // Steel rails with the belt between them: crescents that slide round each other.
  float w = abs(d); if (w < 41.0) { if (w < 36.0) { float s = at.y - uMove + (36.0 * 36.0 - d * d) * 0.0085, f = fract(s / uPitch), id = floor(s / uPitch); vec3 k = vec3(0.185, 0.19, 0.20) * (0.92 + 0.14 * noise(vec2(id * 3.0, d * 0.4))); k *= 0.72 + 0.50 * smoothstep(0.0, 0.12, f) - 0.30 * smoothstep(0.80, 1.0, f); k += 0.16 * smoothstep(0.05, 0.0, abs(f - 0.09)); k *= 1.0 - 0.5 * smoothstep(28.0, 36.0, w); c = k; } else { float x = (w - 38.5) / 2.5; c = vec3(0.62, 0.63, 0.64) * (0.35 + 0.85 * sqrt(max(0.0, 1.0 - x * x))); } }
  else c *= 1.0 - 0.45 * smoothstep(12.0, 0.0, w - 41.0);
  // The bill's a sheet of paper on the counter.
  if (uNote.z > 0.0) { vec2 q = p - uNote.xy; c *= 1.0 - 0.45 * smoothstep(9.0, -6.0, box(q - vec2(4, 7), uNote.zw, 3.0)); }
  // Plates. Each is a picture of a dish, and its shadow falls further away when it's picked up.
  for (int i = 0; i < ${COUNT}; i++) { vec4 a = uPlate[i]; float up = a.w, r = 33.0 * (1.0 + 0.55 * up); vec2 q = p - a.xy - vec2(0, 34.0 * up); if (abs(q.x) > r + 34.0 || abs(q.y) > r + 40.0) continue; float show = 1.0 - smoothstep(0.45, 1.0, up); vec2 so = q - vec2(4.0, 6.0) - vec2(12, 22) * up; c *= 1.0 - 0.55 * show * smoothstep(r + 5.0 + 9.0 * up, r - 7.0 - 6.0 * up, length(so)); vec2 u = q / (r * 1.08); if (max(abs(u.x), abs(u.y)) < 0.995) { vec4 t = textureLod(uFood, vec2((a.z + (u.x * 0.5 + 0.5)) / 8.0, u.y * 0.5 + 0.5), 0.0); vec2 v = p / uSize; c = mix(c, t.rgb * (1.10 - 0.30 * length(v - vec2(0.35, 0.25))), t.a * show); } }
  vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; if (uFocus.z > 0.0) c = mix(c, vec3(1.0, 0.83, 0.25), smoothstep(1.8, 0.8, abs(length(p - uFocus.xy) - uFocus.z)));
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1); }`;
const WOOD = COMMON + `
uniform vec2 uSize; uniform float uLow;
void main() { vec2 p = vUv * uSize; float plank = floor(p.x / 82.0), g = noise(vec2(p.x * 0.42 + plank * 40.0, p.y * 0.016)) + 0.5 * noise(vec2(p.x * 1.4, p.y * 0.05 + plank * 9.0)), knot = noise(vec2(p.x * 0.05 + plank * 11.0, p.y * 0.012)); vec3 c = mix(vec3(0.70, 0.47, 0.25), vec3(0.52, 0.31, 0.15), clamp(g * 0.75 + knot * 0.45 - 0.15, 0.0, 1.0)); c *= 0.92 + 0.10 * hash(vec2(plank, 3.0)); c *= 1.0 - 0.45 * smoothstep(1.3, 0.2, abs(mod(p.x, 82.0) - 0.8)); c *= 1.18 - 0.62 * length((p - vec2(uSize.x * 0.35, uSize.y * 0.25)) / uSize); if (p.y > uLow) c = vec3(0.105, 0.055, 0.035) * (0.85 + 0.4 * noise(vec2(p.x * 0.02, p.y * 0.8))); c *= 1.0 - 0.5 * smoothstep(8.0, 0.0, abs(p.y - uLow)) * step(p.y, uLow); outColor = vec4(c, 1); }`;
// #endregion counter

// #region run
let stirred = true, move = 0, clock = 0; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'sushi-belt', status: $('status'),
  setup({ sim, W, H, w }) {
    const k = { finish: new SharpFinish(sim, W, H, w, 2.4), look: sim.program(LOOK), food: sim.target(8 * 230, 230, 'rgba8', 'linear'), place: sim.target(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba16f', 'linear'), wood: sim.target(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba8', 'linear') }; const x = belt.offsetLeft + belt.offsetWidth / 2, y = belt.offsetTop + belt.offsetHeight / 2, b = [belt.offsetWidth / 2, belt.offsetHeight / 2], round = Math.min(78, ...b), low = page.querySelector('.low').offsetTop - 8;
    for (const [code, to, u] of [[FOOD, k.food, {}], [PLACE, k.place, { uSize: [W, H], uBelt: [x, y, ...b], uRound: round }], [WOOD, k.wood, { uSize: [W, H], uLow: low }]]) { const p = sim.program(code); sim.run(p, to, u); sim.gl.deleteProgram(p.p); }
    k.low = low; k.long = 4 * (b[0] + b[1] - 2 * round) + 2 * Math.PI * round; k.free = () => { k.finish.free(); sim.free(k.food, k.place, k.wood); sim.gl.deleteProgram(k.look.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    let busy = false; clock += dt; const list = plates.flatMap((p, i) => { const to = going[i] === 1 ? 1 : 0, by = reduced.matches ? 1 : dt * (to ? 2.4 : 1.7); if (lift[i] !== to) { lift[i] = to > lift[i] ? Math.min(to, lift[i] + by) : Math.max(to, lift[i] - by); busy = true; } const e = lift[i]; return [...spotOf(p, page), kinds[i], e * e * (3 - 2 * e)]; });
    move = (rides[0]?.effect.getComputedTiming().progress ?? 0) * k.long; const pitch = k.long / Math.round(k.long / 30), note = $('note'), f = page.querySelector('.belt button:focus-visible'), i = plates.indexOf(f);
    k.finish.run(k.look, { uPage: tex, uFood: k.food, uPlace: k.place, uWood: k.wood, uSize: [W, H], uPlate: { size: 4, list: new Float32Array(list) }, uNote: [note.offsetLeft + note.offsetWidth / 2, note.offsetTop + note.offsetHeight / 2, note.offsetWidth / 2, note.offsetHeight / 2], uFocus: i < 0 ? [0, 0, 0, 0] : [list[i * 4], list[i * 4 + 1], 37, 0], uMove: move, uLow: k.low, uPitch: pitch, uTime: clock % 1000 }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || busy;
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); if (reduced.matches) { speed.value = 0; drive(0); }
// #endregion run
window.__sushi = { get frames() { return scene.frames; }, plates, rides, drive, get owed() { return owed; }, kinds };

// ---------------------------------------------------------------- live checks
// The box of an element that has never moved along its path is wrong in Chrome 159 (offset-path-rect.html), so it's moved once first.
const loop = async (fn) => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:300px;height:400px'; d.innerHTML = '<b style="position:absolute;width:20px;height:20px;offset-path:inset(0 round 60px);offset-rotate:0deg"></b>'; document.body.append(d); d.firstChild.getBoundingClientRect(); d.firstChild.style.offsetDistance = '1%'; try { return await fn(d, d.firstChild); } finally { d.remove(); } };
const tests = [
  { name: 'CSS carries a button round the path', expect: 'pass', why: 'Put a box on the same kind of path, off the page, and find it at the start, a quarter and half way', run: async () => loop((d, b) => { const at = [0, 25, 50].map((n) => { b.style.offsetDistance = `${n}%`; return spotOf(b, d); }); return need(Math.abs(at[0][1]) < 1 && Math.abs(at[1][0] - 300) < 1 && Math.abs(at[2][1] - 400) < 1, at.map((v) => v.map(Math.round).join(', ')).join(' then ')); }) },
  { name: 'The page knows how long the path is', expect: 'pass', why: 'Work out the length of a rounded box by hand, and add up 720 short steps round the real one', run: async () => loop((d, b) => { let sum = 0, last = null; for (let i = 0; i <= 720; i++) { b.style.offsetDistance = `${i / 7.2}%`; const p = spotOf(b, d); if (last) sum += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; } const by = 2 * (300 + 400) - 8 * 60 + 2 * Math.PI * 60; return need(Math.abs(sum - by) < 4, `${sum.toFixed(1)} px round the box and ${by.toFixed(1)} px by hand.`); }) },
  { name: 'Time can go faster for one animation', expect: 'pass', why: 'Set a box going round, ask for three times the speed, and read the rate back', run: async () => loop(async (d, b) => { const a = b.animate({ offsetDistance: ['0%', '100%'] }, { duration: 40000, iterations: Infinity }); await a.ready; a.updatePlaybackRate(3); await a.ready; const r = a.playbackRate; a.cancel(); return need(r === 3, `It's going at ${r} times.`); }) },
];
runTests($('tests'), supported ? tests : []);
