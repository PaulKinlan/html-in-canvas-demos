// A reef that grows from the words. Two made-up chemicals spread and eat each other on a grid, which draws the
// folds that you see on brain coral. The letters say where it's able to live, and the rest is light in water.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('reef'), page = $('page'), depth = $('depth');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FLOOR = 446, REST = 40, GROW = 22, RATE = 560, FISH = 11;     // where the controls start, seconds until it stops, seconds that it grows for, steps a second, and fish

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region grow
// x is the food, y is the coral. The coral turns food into more coral, and dies at its own rate. A bit away from
// the letters it dies faster than it grows, so that's how far it gets.
const GROWTH = COMMON + `
uniform sampler2D uOld, uInk; uniform vec2 uGrid, uSize; uniform float uSeed, uFresh, uThick;
void main() {
  vec2 e = 1.0 / uGrid; vec4 o = texture(uOld, vUv); if (uFresh > 0.5) o = vec4(1, 0, 0, 1); float d = texture(uInk, vUv).x; if (vUv.y * uSize.y > ${FLOOR - 14}.0) d = 60.0;
  vec2 sum = (texture(uOld, vUv + vec2(e.x, 0)).xy + texture(uOld, vUv - vec2(e.x, 0)).xy + texture(uOld, vUv + vec2(0, e.y)).xy + texture(uOld, vUv - vec2(0, e.y)).xy) * 0.2 + (texture(uOld, vUv + e).xy + texture(uOld, vUv - e).xy + texture(uOld, vUv + vec2(e.x, -e.y)).xy + texture(uOld, vUv + vec2(-e.x, e.y)).xy) * 0.05; if (uFresh > 0.5) sum = o.xy;
  float eat = o.x * o.y * o.y, die = 0.0615 + 0.012 * smoothstep(-1.0, 9.0, d); vec2 n = o.xy + (sum - o.xy) * vec2(0.32, 0.16) + vec2(0.0545 * (1.0 - o.x) - eat, eat - (0.0545 + die) * o.y);
  // New coral starts from a few specks in the middle of the strokes.
  vec2 speck = floor(vUv * uGrid / 3.0); if (uSeed > 0.0 && d < -uThick && hash(speck + floor(uSeed) * 7.0) > 0.975) n = vec2(0.45, 0.42);
  outColor = vec4(clamp(n, 0.0, 1.0), 0, 1);
}`;
// #endregion grow

// #region touch
// Where a finger has been, the coral pulls itself in. It comes back out in a few seconds.
const TOUCH = `
uniform sampler2D uOld; uniform vec2 uSize, uFrom, uTo; uniform float uOn, uKeep;
void main() { vec2 p = vUv * uSize, ab = uTo - uFrom, ap = p - uFrom; float l = length(ap - ab * clamp(dot(ap, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0)); outColor = vec4(max(texture(uOld, vUv).x * uKeep, uOn * smoothstep(34.0, 12.0, l)), 0, 0, 1); }`;
// #endregion touch
// Sand, weed and stones, drawn once.
const SEABED = COMMON + `
uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; float wave = p.y * 0.17 + 2.4 * fbm(p * 0.012) + 0.5 * noise(p * 0.03), ripple = 0.5 + 0.5 * sin(wave * 2.6), far = fbm(p * 0.02 + 5.0); vec3 c = mix(vec3(0.70, 0.66, 0.54), vec3(0.93, 0.89, 0.76), ripple * 0.55 + far * 0.4); c *= 0.90 + 0.16 * noise(p * 1.4) - 0.12 * step(0.93, hash(floor(p * 1.1)));
  vec2 g = p / 34.0, i = floor(g), f = fract(g); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); float r = hash(i + o + 60.0); if (r < 0.86) continue; vec2 q = f - o - vec2(hash(i + o), hash(i + o + 9.0)); q.x *= 0.8; float d = length(q) * 34.0 - 2.0 - 4.0 * fract(r * 57.0) - noise(p * 0.5); c *= 1.0 - 0.45 * smoothstep(3.5, -1.0, length(q - vec2(0.05, 0.08)) * 34.0 - 3.0 - 4.0 * fract(r * 57.0)); c = mix(c, mix(vec3(0.42, 0.44, 0.44), vec3(0.72, 0.55, 0.50), fract(r * 91.0)) * (0.8 - 0.5 * q.y * 2.0 + 0.2 * noise(p * 0.7)), smoothstep(0.7, -0.7, d)); }
  // Each colony has its own colour. The places are random, and the edges between them wander.
  g = p / vec2(74.0, 88.0) + (vec2(fbm(p * 0.018), fbm(p * 0.018 + 20.0)) - 0.5) * 1.5; i = floor(g); f = fract(g); float best = 9.0, who = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); vec2 q = o + vec2(hash(i + o), hash(i + o + 31.0)) - f; float l = dot(q, q); if (l < best) { best = l; who = hash(i + o + 77.0); } }
  outColor = vec4(c, who);
}`;
// Bumps for the skin of the coral, drawn once.
const SKIN = COMMON + `
uniform vec2 uSize; void main() { vec2 p = vUv * uSize; outColor = vec4(noise(p * 0.75), noise(p * 0.75 + 40.0), noise(p * 0.62), 1); }`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uState, uInk, uTouch, uBed, uNet, uSkin; uniform vec2 uSize, uCell; uniform float uClock, uDeep; uniform vec4 uFish[${FISH}];
float high(vec2 uv) { return texture(uState, uv).y; }
float net(vec2 p) { return texture(uNet, fract(p / 170.0 + uClock * vec2(0.021, 0.014))).r * texture(uNet, fract(p / 143.0 - uClock * vec2(0.017, 0.023) + 0.37)).r; }
void main() {
  vec2 p = vUv * uSize;
  // Everything with a stalk leans with the swell.
  vec2 uv = vUv + vec2(sin(uClock * 0.9 + p.y * 0.012 + p.x * 0.004), 0.35 * cos(uClock * 0.7 + p.x * 0.013)) * 1.4 / uSize; float d = texture(uInk, uv).x, shy = texture(uTouch, vUv).r; float v = high(uv), v2 = 1.0 - min(texture(uState, uv - vec2(3.0, 4.0) / uSize).x, texture(uState, uv - vec2(6.5, 8.5) / uSize).x);
  vec4 bed = texture(uBed, vUv); float light = net(p); vec3 sun = mix(vec3(1.0, 0.98, 0.90), vec3(0.05, 0.16, 0.36), smoothstep(0.0, 1.0, uDeep)), sky = mix(vec3(0.34, 0.52, 0.56), vec3(0.015, 0.045, 0.11), smoothstep(0.0, 0.9, uDeep));
  // Water eats the red light first, so the deeper it is the bluer it gets.
  vec3 water = exp(-vec3(1.9, 0.42, 0.20) * (0.25 + uDeep * 1.6)); float bright = (0.50 + 1.7 * light) * mix(1.0, 0.75, uDeep);
  float shade = 1.0 - 0.50 * smoothstep(0.12, 0.40, v2) - 0.26 * smoothstep(20.0, -4.0, d) * smoothstep(0.9, 0.0, shy * 0.5); vec3 c = bed.rgb * (sun * bright * shade + sky * (0.55 + 0.45 * shade));
  float body = smoothstep(0.22, 0.34, 1.0 - texture(uState, uv).x);
  // The hollows between the folds are coral too, as long as there's some close by.
  if (d < 3.0) { vec2 r = 6.5 / uSize; float least = min(min(texture(uState, uv + vec2(r.x, 0)).x, texture(uState, uv - vec2(r.x, 0)).x), min(texture(uState, uv + vec2(0, r.y)).x, texture(uState, uv - vec2(0, r.y)).x)); body = max(body, smoothstep(0.22, 0.34, 1.0 - least) * smoothstep(3.0, 0.0, d)); }
  c += vec3(0.02, 0.20, 0.17) * exp(-max(d, 0.0) / 16.0) * smoothstep(0.4, 1.0, uDeep);
  if (body > 0.0) {
    vec3 skin1 = texture(uSkin, vUv).xyz; float who = floor(bed.a * 255.0 + 0.5) / 255.0;
    vec2 e = uCell * 1.1; vec2 slope = vec2(high(uv + vec2(e.x, 0)) - high(uv - vec2(e.x, 0)), high(uv + vec2(0, e.y)) - high(uv - vec2(0, e.y))) * mix(8.0, 4.0, shy);
    // The whole letter is a mound, with the folds on top of it, and the folds are covered in polyps.
    vec2 de = 2.5 / uSize; slope -= vec2(texture(uInk, uv + vec2(de.x, 0)).x - texture(uInk, uv - vec2(de.x, 0)).x, texture(uInk, uv + vec2(0, de.y)).x - texture(uInk, uv - vec2(0, de.y)).x) / 5.0 * smoothstep(-15.0, 4.0, d) * 1.1; vec2 bump = skin1.xy - 0.5; vec3 n = normalize(vec3(-slope + bump * 1.5 * (1.0 - 0.7 * shy), 1.0));
    vec3 a, b; if (who < 0.20) { a = vec3(1.0, 0.24, 0.42); b = vec3(0.45, 0.04, 0.26); } else if (who < 0.38) { a = vec3(1.0, 0.56, 0.13); b = vec3(0.66, 0.13, 0.08); } else if (who < 0.58) { a = vec3(0.70, 0.42, 1.0); b = vec3(0.22, 0.08, 0.50); } else if (who < 0.78) { a = vec3(0.30, 0.94, 0.62); b = vec3(0.03, 0.30, 0.36); } else { a = vec3(1.0, 0.85, 0.32); b = vec3(0.62, 0.30, 0.08); }
    float top = smoothstep(0.08, 0.30, v); vec3 skin = mix(b, a, top); skin = mix(skin, a * 1.1 + 0.15, smoothstep(0.60, 0.80, skin1.z) * top * 0.75 * (1.0 - shy)); skin = mix(skin, vec3(0.80, 0.76, 0.72), shy * 0.62);
    float lit = max(dot(n, normalize(vec3(-0.45, -0.60, 0.66))), 0.0), rim = 1.0 - n.z; vec3 k = skin * (sun * bright * (0.25 + 1.0 * lit) + sky * (0.6 + 0.6 * n.z)) * (0.30 + 0.70 * top); k += sun * 0.16 * smoothstep(0.90, 0.99, lit) * (0.4 + 2.0 * light);
    // Down where it's dark, coral turns blue light into its own colours.
    k = mix(k, k * 0.5 + (a * a * 0.95 + a * 0.12) * (0.10 + 0.90 * top * (0.30 + 0.95 * lit) + 0.25 * rim) * (0.80 + 0.20 * sin(uClock * 0.8 + who * 40.0 + p.x * 0.02)) * (1.0 - 0.75 * shy), smoothstep(0.30, 0.95, uDeep)); c = mix(c, k / mix(vec3(1), max(water * 1.15, 0.24), smoothstep(0.2, 1.0, uDeep)), body);
  } 
  c *= mix(vec3(1.0), water * 1.35, 0.80 - 0.50 * body * (1.0 - uDeep)); c = mix(c, vec3(0.01, 0.30, 0.47) * mix(1.0, 0.16, uDeep), (0.24 + 0.16 * vUv.y) * (1.0 - 0.7 * body));
  // Fish, and their shadows on whatever's below.
  for (int i = 0; i < ${FISH}; i++) {
    vec4 f = uFish[i]; vec2 q = p - f.xy; if (dot(q, q) > 1600.0) continue; float ca = cos(f.z), sa = sin(f.z), wag = sin(uClock * 9.0 + float(i) * 2.0);
    for (int s = 1; s >= 0; s--) { vec2 w = s == 1 ? q - vec2(7.0, 11.0) : q; w = vec2(w.x * ca + w.y * sa, -w.x * sa + w.y * ca) / f.w; w.y += wag * 0.10 * max(-w.x, 0.0) * abs(w.x) * 0.16; float fat = 3.5 * sqrt(max(1.0 - w.x * w.x / 72.0, 0.0)) * (0.80 + 0.03 * w.x) - 6.0 * step(8.3, abs(w.x)), bodyd = abs(w.y) - fat, tail = max(abs(w.y) - (-w.x - 6.2) * 0.55, abs(w.x + 9.2) - 2.6 + 0.35 * (3.0 - abs(w.y)) * 0.6), dist = min(bodyd, tail); float in1 = smoothstep(s == 1 ? 1.8 : 0.35, s == 1 ? -1.4 : -0.35, dist);
      if (s == 1) c *= 1.0 - 0.30 * in1 * (1.0 - uDeep); else { vec3 col = i % 3 == 0 ? vec3(1.0, 0.83, 0.16) : i % 3 == 1 ? vec3(0.20, 0.50, 1.0) : vec3(1.0, 0.46, 0.16); col = mix(col, vec3(0.97), smoothstep(0.7, 0.2, abs(abs(w.x - 1.5) - 2.2)) * float(i % 3 != 1)); col = mix(col, vec3(0.03, 0.05, 0.12), smoothstep(0.35, 0.0, abs(w.y) - 0.35) * float(i % 3 == 1) * 0.8); col *= 0.75 + 0.40 * smoothstep(3.0, -3.0, w.y * ca + w.x * sa * 0.2); col = mix(col, vec3(0.02), smoothstep(0.9, 0.5, length(vec2(w.x - 6.0, abs(w.y) - 1.0)))); c = mix(c, col * mix(vec3(1.0), vec3(0.22, 0.36, 0.52), uDeep) * (0.75 + 0.8 * light * (1.0 - uDeep)), in1); } }
  }
  // Light comes down in shafts.
  float shaft = noise(vec2(p.x * 0.022 + p.y * 0.010 + uClock * 0.05, uClock * 0.10)) * noise(vec2(p.x * 0.055 + p.y * 0.024 - uClock * 0.07, 4.0)); c += sun * vec3(0.55, 0.95, 1.0) * shaft * smoothstep(1.0, 0.0, vUv.y * 1.25) * mix(0.42, 0.10, uDeep);
  if (p.y > ${FLOOR}.0) { c *= 1.0 - 0.34 * texture(uPage, (p - vec2(2.0, 5.0)) / uSize).a; }
  outColor = vec4(c / (1.0 + max(c - 0.8, 0.0) * 0.6) + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
const NET = COMMON + `
void main() { vec2 p = vUv * 6.0; p += 0.35 * vec2(sin(vUv.y * 6.2832 * 2.0), cos(vUv.x * 6.2832 * 2.0)); vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), c = mod(i + o, 6.0), r = o + vec2(hash(c + 3.0), hash(c + 50.0)) - f; float d = length(r); if (d < a) { b = a; a = d; } else b = min(b, d); } outColor = vec4(exp(-(b - a) * 5.0) * 0.85 + 0.12); }`;
// #endregion look

// #region fish
const school = Array.from({ length: FISH }, (_, i) => ({ x: 60 + (i * 83) % 300, y: 60 + (i * 57) % 330, a: i * 2.4, s: 0.95 + (i % 4) * 0.18, turn: 0 }));
/** Every fish wanders, keeps off the others, stays in the picture, and gets away from a finger. */
export function swim(fish, dt, t, W, H, finger) {
  for (const [i, f] of fish.entries()) {
    let ax = Math.cos(f.a + Math.sin(t * 0.7 + i * 5) * 0.9), ay = Math.sin(f.a + Math.sin(t * 0.7 + i * 5) * 0.9) * 0.6, fast = 26 + 8 * Math.sin(t * 0.5 + i);
    for (const o of fish) { if (o === f) continue; const dx = f.x - o.x, dy = f.y - o.y, l = Math.hypot(dx, dy) || 1; if (l < 40) { ax += dx / l * (1 - l / 40) * 2; ay += dy / l * (1 - l / 40) * 2; } }
    if (f.x < 40) ax += (40 - f.x) / 14; if (f.x > W - 40) ax -= (f.x - W + 40) / 14; if (f.y < 34) ay += (34 - f.y) / 14; if (f.y > H - 34) ay -= (f.y - H + 34) / 14;
    if (finger) { const dx = f.x - finger[0], dy = f.y - finger[1], l = Math.hypot(dx, dy) || 1; if (l < 120) { const k = (1 - l / 120) * 7; ax += dx / l * k; ay += dy / l * k; fast += 170 * (1 - l / 120); } }
    const want = Math.atan2(ay, ax), by = Math.atan2(Math.sin(want - f.a), Math.cos(want - f.a)); f.a += by * (1 - Math.exp(-dt * (fast > 60 ? 9 : 2.2))); f.v = (f.v ?? fast) + (fast - (f.v ?? fast)) * (1 - Math.exp(-dt * 4)); f.x += Math.cos(f.a) * f.v * dt; f.y += Math.sin(f.a) * f.v * dt;
  }
}
// #endregion fish

// #region run
let clock = 0, calm = 0, age = 0, owed = 0, fresh = true, seed = 0, deep = depth.valueAsNumber / 100, finger = null, trail = null, shy = 0, steps = 0;
const scene = pageScene(canvas, page, {
  name: 'coral-type', status: $('status'),
  setup({ sim, W, H, w }) {
    const by = 0.9, gw = Math.round(W * by), gh = Math.round(H * by), k = { gw, gh, ink: new InkDistance(sim, W, H, 1, 1), grow: sim.program(GROWTH), touch: sim.program(TOUCH), look: sim.program(LOOK), state: sim.pair(gw, gh, 'rgba16f'), hand: sim.pair(Math.round(W / 4), Math.round(H / 4), 'rgba16f'), finish: new SharpFinish(sim, W, H, w), skin: sim.target(Math.round(W * 2), Math.round(H * 2)), bed: sim.target(Math.round(W * 2), Math.round(H * 2)), net: sim.target(256, 256) };
    for (const [f, to] of [[SEABED, k.bed], [SKIN, k.skin], [NET, k.net]]) { const p = sim.program(f); sim.run(p, to, { uSize: [W, H] }); sim.gl.deleteProgram(p.p); } fresh = true; age = 0;
    k.free = () => { k.ink.free(); k.finish.free(); sim.free(k.state, k.hand, k.bed, k.skin, k.net); for (const p of [k.grow, k.touch, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (!still) clock += dt; if (changed || fresh) k.ink.update(tex); const to = depth.valueAsNumber / 100; deep += (to - deep) * (still ? 1 : 1 - Math.exp(-dt * 5)); if (Math.abs(to - deep) < 0.002) deep = to;
    // It grows at the same speed everywhere, unless the device can't keep up. With reduced motion it's grown out of sight, a lot at a time.
    if (age < GROW) {
      owed = still ? 60 : Math.min(owed + dt * RATE, 14); if (fresh) owed = Math.max(owed, 1);
      const thick = 5 * parseFloat(getComputedStyle($('words')).fontSize) / 126; while (owed >= 1) { owed--; steps++; const start = fresh || age < 2.4 && steps % 90 === 0; if (start) seed++; sim.run(k.grow, k.state.write, { uOld: k.state.read, uInk: k.ink.map, uGrid: [k.gw, k.gh], uSize, uSeed: start ? seed : 0, uFresh: fresh ? 1 : 0, uThick: thick }); k.state.swap(); fresh = false; age += 1 / RATE; }
    }
    if (trail || shy > 0) { const [a, b] = trail ?? [[0, 0], [0, 0]]; sim.run(k.touch, k.hand.write, { uOld: k.hand.read, uSize, uFrom: a, uTo: b, uOn: trail ? 1 : 0, uKeep: still ? 0 : Math.exp(-dt * 0.55) }); k.hand.swap(); shy = trail ? 7 : Math.max(0, shy - (still ? 9 : dt)); trail = finger ? [finger, finger] : null; }
    if (!still) for (let left = Math.min(dt, 0.2); left > 0; left -= 0.033) swim(school, Math.min(left, 0.033), clock, W, FLOOR, finger);
    k.finish.run(k.look, { uSkin: k.skin, uPage: tex, uState: k.state.read, uInk: k.ink.map, uTouch: k.hand.read, uBed: k.bed, uNet: k.net, uSize, uCell: [1 / k.gw, 1 / k.gh], uClock: clock, uDeep: deep, 'uFish[0]': { list: school.flatMap((f) => [f.x, f.y, f.a, f.s]), size: 4 } }, { page: tex, from: FLOOR, tint: [0.96, 0.96, 0.96] });
    return !still && calm < REST || age < GROW || deep !== to || shy > 0 || !!trail;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
// A drag on the words counts too, unless you're typing in them. The controls still scroll the page.
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== $('words'));
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, Math.min(e.clientY - r.top, FLOOR)]; };
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === $('words')) return; down = at(e); if (!e.target.closest?.('h2')) { finger = down; trail = [down, down]; wake(); } });
addEventListener('pointermove', (e) => { if (!down) return; const p = at(e); if (!finger && Math.hypot(p[0] - down[0], p[1] - down[1]) < 6) return; trail = [trail && finger ? trail[0] : finger ?? down, p]; finger = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { down = finger = null; });
fitType($('words'), { most: 126, least: 52, room: () => 376, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the reef, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === $('words')) age = 0; wake(); });
page.addEventListener('submit', (e) => { e.preventDefault(); fresh = true; age = 0; wake(); });
// #endregion hand
window.__reef = { get frames() { return scene.frames; }, get age() { return age; }, set age(v) { age = v; }, get steps() { return steps; }, set calm(v) { calm = v; }, school };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The coral grows inside the letters and dies outside', expect: 'pass', why: "Run the page's own growing rule in plain script on a grid of 72 by 72 for 1,500 steps, with a letter 40 squares wide in the middle, and see where there's coral",
    run: async () => {
      const N = 72; let a = new Float32Array(N * N).fill(1), b = new Float32Array(N * N); const from = (x, y) => Math.max(Math.abs(x - 36), Math.abs(y - 36)) - 20, ease = (v) => { const t = Math.min(1, Math.max(0, (v + 1) / 10)); return t * t * (3 - 2 * t); }; for (const [x, y] of [[30, 30], [44, 40], [36, 36], [28, 46]]) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { a[(y + j) * N + x + i] = 0.45; b[(y + j) * N + x + i] = 0.42; }
      for (let t = 0; t < 1500; t++) { const na = new Float32Array(a), nb = new Float32Array(b); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x, mix = (g) => (g[i - 1] + g[i + 1] + g[i - N] + g[i + N]) * 0.2 + (g[i - N - 1] + g[i - N + 1] + g[i + N - 1] + g[i + N + 1]) * 0.05 - g[i], eat = a[i] * b[i] * b[i], die = 0.0615 + 0.012 * ease(from(x, y)); na[i] = a[i] + mix(a) + 0.0545 * (1 - a[i]) - eat; nb[i] = b[i] + 0.5 * mix(b) + eat - (0.0545 + die) * b[i]; } a = na; b = nb; if (t % 300 === 299) await new Promise((r) => setTimeout(r)); }
      let in1 = 0, all = 0, out = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = from(x, y), live = b[y * N + x] > 0.1; if (d < 0) { all++; in1 += live; } else if (d > 12) out += live; } return need(in1 / all > 0.3 && out === 0, `${(in1 / all * 100).toFixed(0)}% of the letter has coral on it, and there's none more than 12 squares outside it.`);
    } },
  { name: 'Fish get away from a finger', expect: 'pass', why: "Put the page's fish next to a finger in plain script and let them swim for one second",
    run: async () => { const f = Array.from({ length: 6 }, (_, i) => ({ x: 180 + i * 9, y: 200 + i * 5, a: i, s: 1 })), from = Math.min(...f.map((q) => Math.hypot(q.x - 200, q.y - 210))); for (let i = 0; i < 60; i++) swim(f, 1 / 60, i / 60, 412, 446, [200, 210]); const now = Math.min(...f.map((q) => Math.hypot(q.x - 200, q.y - 210))); return need(now > 50 && now > from, `The nearest one was ${from.toFixed(0)} px away and now it's ${now.toFixed(0)}.`); } },
  { name: 'Only the letters are ink', expect: 'pass', why: 'Draw a form with a heading and no background, and count how much of it has any ink in it',
    run: async () => { const f = await drawn('<form drawable style="margin:0;width:240px;height:90px;color:#fff;font:900 60px/90px system-ui,sans-serif">Reef</form>', 240, 90), d = pixels(f).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; const part = n / (d.length / 4); return need(part > 0.05 && part < 0.5, `${(part * 100).toFixed(0)}% of the form is ink, and the rest is see-through.`); } },
];
runTests($('tests'), supported ? tests : []);
