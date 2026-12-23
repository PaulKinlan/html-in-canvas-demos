// Words inside a nebula. The letters are gas that's lit up by the stars in it, and there's cold dust in front that
// hides some of it. It's a real volume, so it moves against itself when you drag it round.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('sky'), page = $('page'), light = $('light'), birth = $('birth');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 470, REST = 45, STARS = 9;        // where the controls start, seconds until it stops, and how many big stars there can be

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region noise
const LUMPS = COMMON + `
float ball(vec3 p, float n) { vec3 i = floor(p), f = fract(p); float d = 1.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), c = mod(i + o, n); float s = c.z * 37.0 + n * 101.0; vec3 r = o + vec3(hash(c.xy + s), hash(c.yx + s + 17.0), hash(c.xy + s + 53.0)) - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
void main() {
  vec2 at = gl_FragCoord.xy, tile = floor(at / 64.0); vec3 p = vec3(mod(at, 64.0), tile.y * 8.0 + tile.x + 0.5) / 64.0;
  outColor = vec4(ball(p * 4.0, 4.0) * 0.60 + ball(p * 8.0, 8.0) * 0.28 + ball(p * 16.0, 16.0) * 0.12, ball(p * 12.0, 12.0) * 0.6 + ball(p * 24.0, 24.0) * 0.4, 0, 1);
}`;
const READ = `
uniform sampler2D uLumps;
vec2 slice(vec2 p, float z) { z = mod(z, 64.0); vec2 tile = vec2(mod(z, 8.0), floor(z / 8.0)); return texture(uLumps, (tile * 64.0 + clamp(p, 0.5, 63.5)) / 512.0).rg; }
vec2 lumps(vec3 p) { p = fract(p) * 64.0; float z = p.z - 0.5, i = floor(z); return mix(slice(p.xy, i), slice(p.xy, i + 1.0), z - i); }
`;
// #endregion noise
// Eases from the old words to the new ones. Distances are measured in strokes, so small letters get as much gas as big ones.
const EASE = `
uniform sampler2D uOld, uNew; uniform vec2 uSize; uniform float uBy, uFine;
void main() { float d = clamp(texture(uNew, vUv).x / uFine, -30.0, 300.0); if (vUv.y * uSize.y > ${BASE - 20}.0) d = max(d, 0.0) + (vUv.y * uSize.y - ${BASE - 20}.0) / uFine; outColor = vec4(mix(texture(uOld, vUv).x, d, uBy), 0, 0, 1); }`;

// #region gas
const GAS = COMMON + READ + `
uniform sampler2D uMap; uniform vec2 uSize, uLook; uniform float uClock, uHeat, uFine; uniform vec4 uStar[${STARS}];
void main() {
  // Nothing's worked out a long way from any letter. The painted clouds are enough there.
  vec2 p = vUv * uSize; float out1 = texture(uMap, vUv).x * uFine; if (out1 > 78.0) { outColor = vec4(0, 0, 0, 1); return; }
  vec3 sum = vec3(0); float left = 1.0, step1 = 6.4, z = 74.0 - step1 * hash(gl_FragCoord.xy);
  vec3 hot = mix(vec3(0.16, 0.62, 0.95), vec3(0.30, 0.95, 0.90), uHeat), warm = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.20, 0.30), uHeat), dust = mix(vec3(0.34, 0.13, 0.05), vec3(0.17, 0.06, 0.12), uHeat);
  for (int i = 0; i < 22; i++) {
    // You're looking along a line that leans, by how far you've turned it.
    vec3 at = vec3(p + uLook * z, z); vec3 q = at + vec3(uClock * 1.5, uClock * 0.6, 0.0); vec2 big = lumps(q / 175.0), fine = lumps(q / 64.0 + 0.37); float wisp = big.r * 0.65 + fine.r * 0.35;
    float d = texture(uMap, (at.xy + (vec2(big.g, fine.r) - 0.5) * 13.0 * uFine) / uSize).x;
    // The letters are thickest in the middle, front to back. Outside them the gas thins out in shreds.
    float inside = smoothstep(4.0, -7.0, d + abs(z) * 0.20), near = exp(-max(d, 0.0) / 24.0) * exp(-z * z / 2600.0); float knot = smoothstep(0.30, 0.78, wisp); float gas = inside * (0.46 + 1.15 * knot * knot) + near * smoothstep(0.45, 0.80, wisp) * 0.34;
    // Cold dust stands in front of the lower half, like pillars.
    float cold = smoothstep(0.53, 0.72, big.r * 0.72 + fine.g * 0.36 + (at.y / uSize.y - 0.80) * 0.26) * smoothstep(-40.0, 50.0, z) * (1.0 - 0.80 * inside) * smoothstep(78.0, 40.0, out1);
    float edge = smoothstep(-9.0, 1.0, d) * inside; vec3 glow = mix(hot * 1.05 + 0.12, warm, clamp(edge * 0.85 + inside * smoothstep(0.50, 0.72, fine.g) * 0.55 + (1.0 - inside) * 0.85, 0.0, 1.0)) * gas;
    vec3 lit = vec3(0); if (gas + cold + near > 0.03) for (int s = 0; s < ${STARS}; s++) { vec4 k = uStar[s]; if (k.w <= 0.0) continue; vec3 to = k.xyz - at; float l2 = dot(to, to); lit += mix(vec3(0.75, 0.88, 1.0), warm, 0.35) * k.w / (1.0 + l2 / 420.0); }
    glow += (gas * 0.9 + cold * 0.55 + near * 0.12) * lit * 1.1; glow += dust * 0.7 * cold * (0.35 + 1.6 * near);
    float thick = (gas * 0.035 + cold * 0.085) * step1 * 0.55, a = 1.0 - exp(-thick); sum += left * glow * (gas + cold + near * 0.15) * step1 * 0.030; left *= 1.0 - a; if (left < 0.02) break; z -= step1;
  }
  outColor = vec4(sum, left);
}`;
// #endregion gas

// Thousands of small stars and a few faint clouds, a very long way off. They're drawn once.
const FAR = COMMON + `
uniform vec2 uSize; void main() {
  vec2 p = vUv * uSize; vec3 c = vec3(0.006, 0.008, 0.020) + vec3(0.050, 0.020, 0.055) * smoothstep(0.35, 0.8, fbm(p * 0.007 + 4.0)) + vec3(0.010, 0.035, 0.060) * smoothstep(0.4, 0.8, fbm(p * 0.006 + 30.0));
  // A glowing haze at the top, and cliffs of dust at the bottom that are lit from above.
  vec2 w = vec2(fbm(p * 0.009 + 7.0), fbm(p * 0.009 + 60.0)) - 0.5; float veil = fbm(p * vec2(0.008, 0.012) + w * 2.2 + 3.0), veil2 = fbm(p * 0.021 + w * 3.0 + 9.0); c += vec3(0.02, 0.16, 0.26) * smoothstep(0.35, 0.85, veil) * smoothstep(1.0, 0.1, vUv.y) + vec3(0.16, 0.045, 0.12) * smoothstep(0.45, 0.85, veil2) * 0.7;
  float stars1 = 1.0; for (int k = 0; k < 4; k++) {
    float n = float(k), ridge = uSize.y * (0.56 + 0.12 * n) - 120.0 * (fbm(vec2(p.x * (0.0085 + 0.002 * n) + n * 13.0, n * 5.0 + p.y * 0.003)) - 0.42) - 34.0 * fbm(vec2(p.x * 0.035 + n * 7.0, p.y * 0.022)), in1 = p.y - ridge, body = smoothstep(-5.0, 14.0, in1); vec2 q = p * vec2(0.016, 0.009) + w * 2.4 + n * 9.0; float folds = fbm(q * 1.4), dark = fbm(q * 3.1 + 5.0), rim = exp(-max(in1, 0.0) / 16.0);
    vec3 rock = mix(vec3(0.10, 0.030, 0.022), vec3(0.62, 0.23, 0.075), smoothstep(0.32, 0.78, folds) * (0.35 + 0.65 * exp(-max(in1, 0.0) / 120.0))) * (0.45 + 0.75 * dark); rock += vec3(1.0, 0.62, 0.34) * rim * (0.20 + 0.40 * dark) * (0.55 + 0.15 * n); c = mix(c, rock * (0.50 + 0.12 * n), body * 0.93); c += vec3(0.30, 0.55, 0.62) * exp(-abs(in1 + 3.0) / 9.0) * 0.13; stars1 *= 1.0 - body * 0.8; }
  for (int k = 0; k < 3; k++) { float wide = 7.0 + 9.0 * float(k); vec2 g = p / wide, i = floor(g); float r = hash(i + float(k) * 91.0); if (r > 0.62) { vec2 at = 0.2 + 0.6 * vec2(hash(i + 11.0), hash(i + 23.0)); float l = length((fract(g) - at) * wide), size = 0.28 + 0.22 * float(k) * hash(i + 5.0), b = (r - 0.62) / 0.38; vec3 tint = mix(vec3(1.0, 0.72, 0.48), vec3(0.66, 0.80, 1.0), hash(i + 37.0)); c += stars1 * tint * (exp(-l * l / (size * size)) * (0.25 + 1.3 * b * b * b) + exp(-l * 1.6) * 0.10 * b * float(k)); } }
  outColor = vec4(c, 1);
}`;
// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uGas, uFar; uniform vec2 uSize, uLook; uniform vec4 uStar[${STARS}]; uniform vec3 uShell; uniform float uClock;
// A bright star has spikes, because of the edges of the telescope's mirror. It's the shape that the Webb telescope makes: six big ones and two small.
vec3 burst(vec2 q, float b) {
  float l = length(q), s = 0.0; vec3 c = vec3(1.0, 0.98, 0.95) * exp(-l * l / (2.2 + 4.0 * b)) * 2.6 + vec3(0.55, 0.70, 1.0) * exp(-l / (3.0 + 6.0 * b)) * 0.55;
  for (int i = 0; i < 3; i++) { float a = 0.5236 + float(i) * 1.0472; vec2 d = vec2(cos(a), sin(a)); float along = abs(dot(q, d)), off = abs(dot(q, vec2(-d.y, d.x))); s += exp(-off * 1.5) * exp(-along / (9.0 + 26.0 * b)); }
  s += exp(-abs(q.y) * 2.2) * exp(-abs(q.x) / (6.0 + 10.0 * b)) * 0.5; float ripple = 0.72 + 0.28 * cos(l * 0.9); return (c + mix(vec3(1.0, 0.78, 0.62), vec3(0.62, 0.80, 1.0), smoothstep(4.0, 26.0, l)) * s * ripple * 0.9) * min(b * 1.4, 1.0);
}
void main() {
  vec2 p = vUv * uSize; vec4 g = texture(uGas, vUv); vec3 c = texture(uFar, clamp(vUv + uLook * 46.0 / uSize, 0.0, 1.0)).rgb * 1.55 * g.a + g.rgb;
  for (int i = 0; i < ${STARS}; i++) { vec4 s = uStar[i]; if (s.w <= 0.0) continue; vec2 q = p - (s.xy - uLook * s.z); if (dot(q, q) > 14000.0) continue; c += burst(q, s.w * (0.94 + 0.06 * sin(uClock * 2.0 + float(i) * 9.0))); }
  // A new star blows a ring of gas out.
  if (uShell.z > 0.0) { float l = length(p - uShell.xy), r = uShell.z * 210.0, w = 3.0 + uShell.z * 22.0, ring = exp(-sq1((l - r) / w)) * (0.45 + 1.1 * fbm((p - uShell.xy) * 0.045)); c += vec3(0.50, 0.85, 1.0) * ring * (1.0 - uShell.z) * 0.55; }
  if (p.y > ${BASE - 10}.0) c *= 1.0 - 0.4 * texture(uPage, (p - vec2(0, 4.0)) / uSize).a;
  c *= 1.0 - 0.30 * dot(vUv - 0.5, vUv - 0.5) * 1.8; c = c / (1.0 + max(c - 0.65, 0.0) * 0.75); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 130.0, 1);
}`.replace('// A bright star has', 'float sq1(float x) { return x * x; }\n// A bright star has');
// #endregion look

// #region run
let clock = 0, calm = 0, easing = 0, look = [0, 0], push = [0, 0], shell = null, map = null; const stars = [];
/** Where a new star goes: inside a letter, and as far from the other stars as it can get. */
export function place(inside, taken, W, H, random = Math.random) {
  let best = null, far = -1; for (let i = 0; i < 160; i++) { const x = random() * W, y = random() * H; if (!inside(x, y)) continue; const l = Math.min(1e6, ...taken.map((s) => Math.hypot(s.x - x, s.y - y))); if (l > far) { far = l; best = { x, y }; } } return best;
}
const inside = (x, y) => { if (!map) return false; const i = (Math.floor(y / 4) * map.w + Math.floor(x / 4)) * 4; return map.data[i] > 127; };
function light1(at) { const s = at ?? place(inside, stars, map.W, BASE - 40); if (!s) return; stars.push({ x: s.x, y: s.y, z: -8 + Math.random() * 30, b: 0, size: 0.45 + Math.random() * 0.55 }); while (stars.length > STARS) stars.shift(); shell = { x: s.x, y: s.y, t: 0 }; }
const INSIDE = `uniform sampler2D uInk; uniform vec2 uSize; void main() { float d = texture(uInk, vUv).x; outColor = vec4(d < -3.0 && vUv.y * uSize.y < ${BASE - 30}.0 ? 1.0 : 0.0); }`;
let edited = true;
const scene = pageScene(canvas, page, {
  name: 'nebula-type', status: $('status'), onPlain: () => { birth.hidden = true; },
  setup({ sim, W, H, w, h }) {
    const k = { ink: new InkDistance(sim, W, H, 0.75, 2), ease: sim.program(EASE), gas: sim.program(GAS), look: sim.program(LOOK), in: sim.program(INSIDE), shape: sim.pair(Math.round(W * 0.75), Math.round(H * 0.75), 'rgba16f'), out: sim.target(Math.round(W * 0.62), Math.round(H * 0.62), 'rgba16f'), small: sim.target(Math.round(W / 4), Math.round(H / 4)), lumps: sim.target(512, 512), far: sim.target(Math.round(W * 2), Math.round(H * 2)), finish: new SharpFinish(sim, W, H, w, 2) };
    for (const [f, to] of [[LUMPS, k.lumps], [FAR, k.far]]) { const p = sim.program(f); sim.run(p, to, { uSize: [W, H] }); sim.gl.deleteProgram(p.p); }
    k.free = () => { k.ink.free(); k.finish.free(); sim.free(k.shape, k.out, k.small, k.lumps, k.far); for (const p of [k.ease, k.gas, k.look, k.in]) sim.gl.deleteProgram(p.p); }; k.first = edited = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, uSize = [W, H], fine = Math.max(0.3, parseFloat(getComputedStyle($('words')).fontSize) / 136); calm += dt; if (!still) clock += dt;
    if (changed || k.first) { k.ink.update(tex); easing = 3; }
    if (edited) {
      // Read where the letters are, once for each edit, so that stars can go in them. A star with no letter round it any more goes out.
      edited = false; sim.run(k.in, k.small, { uInk: k.ink.map, uSize }); map = { data: sim.read(k.small), w: k.small.w, W }; for (const s of stars) s.gone = !inside(s.x, s.y); const live = stars.filter((s) => !s.gone).length; for (let i = live; i < 5; i++) { light1(); if (still) stars.at(-1) && (stars.at(-1).b = 1); } if (k.first) shell = null;
    }
    if (easing > 0) { sim.run(k.ease, k.shape.write, { uOld: k.shape.read, uNew: k.ink.map, uSize, uFine: fine, uBy: k.first || still ? 1 : 1 - Math.exp(-dt * 2.6) }); k.shape.swap(); easing = still ? 0 : easing - dt; } k.first = false;
    for (let i = stars.length - 1; i >= 0; i--) { const s = stars[i]; s.b += ((s.gone ? 0 : 1) - s.b) * (still ? 1 : 1 - Math.exp(-dt * 2.2)); if (s.gone && s.b < 0.02) stars.splice(i, 1); }
    if (shell) { shell.t += dt / 2.6; if (shell.t >= 1 || still) shell = null; }
    const drift = still || hand ? [0, 0] : [Math.sin(clock * 0.21) * 0.10, Math.cos(clock * 0.17) * 0.06]; look = look.map((v, i) => v + (push[i] + drift[i] - v) * (still ? 1 : 1 - Math.exp(-dt * 6)));
    const list = Array.from({ length: STARS }, (_, i) => { const s = stars[i]; return s ? [s.x, s.y, s.z, s.b * s.size] : [0, 0, 0, 0]; }).flat(), all = { uSize, uLook: look, uClock: clock, 'uStar[0]': { list, size: 4 } };
    // The gas drifts slowly, so it's worked out for every other frame unless you're turning it.
    if ((k.turn = !k.turn) || hand || still || Math.hypot(push[0] - look[0], push[1] - look[1]) > 0.16) sim.run(k.gas, k.out, { ...all, uFine: fine, uMap: k.shape.read, uLumps: k.lumps, uHeat: light.valueAsNumber / 100 }); k.finish.run(k.look, { ...all, uPage: tex, uGas: k.out, uFar: k.far, uShell: shell ? [shell.x, shell.y, Math.max(0.001, shell.t)] : [0, 0, 0] }, { page: tex, from: BASE - 10 });
    return !still && calm < REST || easing > 0 && !still || !!shell || !!hand;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
let hand = null;
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== $('words'));
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === $('words')) return; hand = { x: e.clientX, y: e.clientY, from: [...push], id: e.pointerId }; });
addEventListener('pointermove', (e) => { if (hand?.id !== e.pointerId) return; push = [hand.from[0] - (e.clientX - hand.x) / 420, hand.from[1] - (e.clientY - hand.y) / 420].map((v) => Math.max(-0.38, Math.min(0.38, v))); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (hand?.id === e.pointerId) { hand = null; push = [0, 0]; wake(); } });
fitType($('words'), { most: 136, least: 50, room: () => 384, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the nebula, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === $('words')) edited = true; wake(); });
page.addEventListener('submit', (e) => { e.preventDefault(); if (map) light1(); wake(); });
// #endregion hand
window.__sky = { get frames() { return scene.frames; }, get stars() { return stars.length; }, get look() { return look; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'New stars go in the letters, away from each other', expect: 'pass', why: "Use the page's own rule in plain script to put five stars in a bar 300 wide and 30 tall",
    run: async () => { const got = []; let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, bar = (x, y) => x > 50 && x < 350 && y > 100 && y < 130; for (let i = 0; i < 5; i++) got.push(place(bar, got, 400, 400, random)); let least = 1e9; for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(got[i].x - got[j].x, got[i].y - got[j].y)); return need(got.every((s) => s && bar(s.x, s.y)) && least > 25, `All five are in the bar, and the closest two are ${least.toFixed(0)} px apart.`); } },
  { name: 'The ink says where the letters are', expect: 'pass', why: 'Draw a heading with no background, bring its picture down to a coarse grid, and see that some places are in the letters and some are not',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:90px;color:#fff;font:900 80px/90px system-ui,sans-serif">Star</div>', 240, 90), im = pixels(f), s = im.width / 240; let in1 = 0, all = 0; for (let y = 2; y < 90; y += 4) for (let x = 2; x < 240; x += 4) { all++; in1 += im.data[(Math.round(y * s) * im.width + Math.round(x * s)) * 4 + 3] > 127; } return need(in1 / all > 0.1 && in1 / all < 0.6, `${in1} of ${all} places are in the letters.`); } },
];
runTests($('tests'), supported ? tests : []);
