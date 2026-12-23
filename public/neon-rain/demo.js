// A neon sign over a wet street. The strokes of the heading are the tubes, and a second tube goes round the
// outside of them. The light on the bricks comes from the sign, and the street is a mirror that the rain breaks up.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('street'), page = $('page'), rain = $('rain'), power = $('power');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const KERB = 372, SIGNS = 526, REST = 40, SQUASH = 2;      // where the wall ends, where the controls start, seconds until it stops, and how flat the street looks

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region tubes
// Red is the tube down the middle of each stroke, green is the one round the outside, and blue is the light of the controls.
const TUBES = `
uniform sampler2D uInk, uPage; uniform vec2 uSize; uniform float uRound;
void main() {
  vec2 p = vUv * uSize; float d = p.y < ${KERB - 8}.0 ? texture(uInk, vUv).x : 99.0, ring = abs(d - uRound) - 1.2 - uRound * 0.085;
  outColor = vec4(smoothstep(0.8, -0.8, d), smoothstep(0.8, -0.8, ring), p.y > ${SIGNS}.0 ? texture(uPage, vUv).a : 0.0, smoothstep(-0.2, -3.6, d) + smoothstep(-0.2, -2.2, ring));
}`;
// The glow is the tubes, blurred. It's only worked out when the words change, because switching them on and off just makes it brighter or darker.
const BLUR = `
uniform sampler2D uFrom; uniform vec2 uStep;
void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 24.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }`;
// #endregion tubes

// #region wall
// The bricks and the road never change, so they're drawn once. The last number is how far each place sticks out.
const STREET = COMMON + `
uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; vec3 c; float h;
  if (p.y < ${KERB}.0) {
    vec2 b = p / vec2(46.0, 17.0); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 i = floor(b), f = fract(b); f += (vec2(noise(p * 0.22), noise(p * 0.22 + 9.0)) - 0.5) * vec2(0.05, 0.12); float edge = min(min(f.x, 1.0 - f.x) * 46.0, min(f.y, 1.0 - f.y) * 17.0), r = hash(i), face = smoothstep(0.9, 2.8, edge); vec3 brick = mix(vec3(0.34, 0.17, 0.13), vec3(0.22, 0.13, 0.13), r); brick = mix(brick, vec3(0.42, 0.27, 0.20), step(0.86, r) * 0.7) * (0.74 + 0.5 * fbm(p * 0.35)); c = mix(vec3(0.17, 0.16, 0.17) * (0.7 + 0.5 * noise(p * 0.8)), brick, face); c *= 0.80 + 0.35 * fbm(p * 0.018 + 3.0);
    h = face * (0.62 + 0.10 * r) + 0.28 * fbm(p * 0.5) * face + 0.08 * noise(p * 1.1);
  } else {
    float low = p.y - ${KERB}.0; if (low < 13.0) { c = vec3(0.30, 0.29, 0.30) * (0.6 + 0.6 * fbm(p * 0.3)); h = 0.6 + 0.3 * noise(p * 0.7); c *= 0.4 + 0.6 * smoothstep(13.0, 10.0, low) + 0.5 * smoothstep(3.0, 0.0, low); if (mod(p.x + 30.0, 118.0) < 1.6) c *= 0.4; }
    // For the road, the last number is how much of a puddle there is.
    else { vec2 g = vec2(p.x, low * ${SQUASH}.0); c = vec3(0.075, 0.078, 0.088) * (0.55 + 0.9 * noise(g * 0.9)) + 0.05 * step(0.93, hash(floor(g * 0.8))); h = smoothstep(0.40, 0.56, fbm(vec2(g.x * 0.0095 + 3.4, g.y * 0.012 + 1.7)) + 0.05); }
  }
  outColor = vec4(c, h);
}`;
// #endregion wall

// #region water
// Waves on the puddles, on a flat grid that's looked at from low down. x is how high the water is, and y how fast it's moving.
const WATER = `
uniform sampler2D uOld; uniform vec2 uGrid; uniform vec3 uDrop[10]; uniform float uDrops;
void main() {
  vec2 e = 1.0 / uGrid, at = vUv * uGrid; vec2 o = texture(uOld, vUv).xy; float around = texture(uOld, vUv + vec2(e.x, 0)).x + texture(uOld, vUv - vec2(e.x, 0)).x + texture(uOld, vUv + vec2(0, e.y)).x + texture(uOld, vUv - vec2(0, e.y)).x;
  float v = (o.y + (around * 0.25 - o.x) * 0.9) * 0.982, h = o.x + v; for (int i = 0; i < int(uDrops); i++) { vec2 q = at - uDrop[i].xy; h -= uDrop[i].z * exp(-dot(q, q) / 5.0); } outColor = vec4(h * 0.998, v, 0, 1);
}`;
// #endregion water

// #region look
const LIGHT = `
uniform float uOn, uHum;
const vec3 PINK = vec3(1.0, 0.13, 0.34), BLUE = vec3(0.08, 0.62, 1.0), WARM = vec3(1.0, 0.78, 0.50);
// The gas lights up from the left.
float lit(float x) { return smoothstep(0.0, 0.22, uOn * 1.25 - x); }
vec3 colour(vec3 k, float x) { float on = lit(x); return PINK * k.r * on * uHum + BLUE * k.g * on + WARM * k.b * 0.55; }
`;
// The colour of the light at each place, once a frame at half size. After that it's one read wherever it's needed.
const GLOW = LIGHT + `
uniform sampler2D uNear, uFar; void main() { outColor = vec4(colour(texture(uNear, vUv).rgb * vec3(0.62, 0.95, 0.10) + texture(uFar, vUv).rgb * vec3(1.25, 1.9, 0.25), vUv.x), 1); }`;
// The same light smeared up and down, for the rough parts of the road.
const SMEAR = LIGHT + `
uniform sampler2D uNear; uniform vec2 uSize;
void main() { vec3 s = vec3(0); for (int i = -5; i <= 5; i++) { vec2 v = vUv + vec2(0, float(i) * 8.0 / uSize.y); s += colour(texture(uNear, v).rgb * vec3(1.0, 1.35, 0.0), v.x) * step(v.y, ${KERB}.0 / uSize.y) / 11.0; } outColor = vec4(s, 1); }`;
const LOOK = COMMON + LIGHT + `
uniform sampler2D uTubes, uGlow, uSmear, uStreet, uWater; uniform vec2 uSize; uniform float uClock, uRain;
vec3 glow(vec2 uv) { return texture(uGlow, uv).rgb; }
vec3 tube(vec2 uv, vec3 behind) {
  vec4 t = texture(uTubes, uv); float on = lit(uv.x), hot = clamp(t.a, 0.0, 1.0); vec3 glass = vec3(0.10, 0.11, 0.13) + vec3(0.30, 0.33, 0.38) * hot * hot * 0.5;
  vec3 a = mix(glass, mix(PINK * 1.15, vec3(1.0, 0.86, 0.88), hot * 0.92) * uHum, on), b = mix(glass, mix(BLUE * 1.1, vec3(0.86, 0.98, 1.0), hot * 0.9), on); return mix(mix(behind, b, t.g), a, t.r);
}
void main() {
  vec2 p = vUv * uSize; vec4 s = texture(uStreet, vUv); vec3 c; vec2 px = 0.7 / uSize;
  if (p.y < ${KERB + 13}.0) {
    // Light runs along the wall away from the tubes, so the way the glow gets brighter is the way the light comes from.
    vec2 slope = vec2(texture(uStreet, vUv + vec2(px.x, 0)).a - texture(uStreet, vUv - vec2(px.x, 0)).a, texture(uStreet, vUv + vec2(0, px.y)).a - texture(uStreet, vUv - vec2(0, px.y)).a); vec2 far = 9.0 / uSize; vec3 g = glow(vUv), gx = glow(vUv + vec2(far.x, 0)) - glow(vUv - vec2(far.x, 0)), gy = glow(vUv + vec2(0, far.y)) - glow(vUv - vec2(0, far.y));
    vec3 light = max(g - (gx * slope.x + gy * slope.y) * 4.2, 0.0); c = s.rgb * (light * 5.4 + vec3(0.055, 0.065, 0.10) * (1.0 - slope.y * 1.6)); 
    // The tubes stand off the wall, so when they're off they still have a shadow.
    vec4 sh = texture(uTubes, vUv - vec2(3.0, 6.0) / uSize); c *= 1.0 - 0.45 * max(sh.r, sh.g) * (1.0 - 0.7 * uOn); if (p.y < ${KERB}.0) c = tube(vUv, c); c += g * 0.035;
  } else {
    float low = p.y - ${KERB + 13}.0; vec2 at = vec2(vUv.x, low / (uSize.y - ${KERB + 13}.0)), e = 1.5 / vec2(uSize.x, uSize.y - ${KERB + 13}.0); vec2 w = vec2(texture(uWater, at + vec2(e.x, 0)).x - texture(uWater, at - vec2(e.x, 0)).x, texture(uWater, at + vec2(0, e.y)).x - texture(uWater, at - vec2(0, e.y)).x);
    float puddle = s.a, rough = 1.0 - puddle; vec2 g = vec2(p.x, low * ${SQUASH}.0); vec2 bumps = (vec2(noise(g * 0.55), noise(g * 0.55 + 31.0)) - 0.5) * rough;
    // A mirror: what's this far up the wall. It's squeezed, so that all of the sign fits in the street.
    vec2 up = vec2(p.x, ${KERB}.0 - low * 1.72 - 4.0) + w * vec2(80.0, 130.0) * puddle + bumps * vec2(5.0, 16.0); up.y = min(up.y, ${KERB - 3}.0); vec2 uv = up / uSize; float seen = smoothstep(-24.0, 24.0, up.y);
    vec3 clear = tube(uv, glow(uv) * 0.24 + vec3(0.010, 0.013, 0.022)) * step(0.0, up.y), smear = texture(uSmear, uv).rgb; float skim = 0.42 + 0.45 * smoothstep(170.0, 0.0, low);
    vec3 here = glow(vUv); c = s.rgb * (here * 3.0 + smear * 0.9 + vec3(0.12, 0.14, 0.21)); c += mix(smear * 1.5 * (0.35 + 1.3 * noise(vec2(g.x * 0.5, g.y * 0.16)) * noise(g * 0.8)), clear * 1.05, puddle) * skim * seen; c += max(-w.y - 0.4 * w.x, 0.0) * (vec3(0.16, 0.20, 0.30) + here * 1.6) * puddle * 2.2;
  }
  // The rain only shows where there's light behind it.
  if (uRain > 0.01) { vec3 sum = glow(clamp(vUv, 0.0, 1.0)) * 0.8 + vec3(0.035, 0.045, 0.07); float drops = 0.0; for (int i = 0; i < 3; i++) { float k = float(i), wide = 5.0 + 5.0 * k, x = p.x + p.y * (0.045 + 0.01 * k), col = floor(x / wide), r = hash(vec2(col, k + 3.0)), y = fract(p.y / (240.0 + 160.0 * r) - uClock * (2.1 + r + 0.7 * k) + r * 7.0); drops += smoothstep(0.86, 1.0, y) * step(y, 0.996) * smoothstep(0.5 / (1.0 + k), 0.0, abs(fract(x / wide) - 0.5)) * step(1.0 - uRain * 0.75, r) * (0.5 + 0.22 * k); } c += sum * drops * 0.75; }
  c *= 1.0 - 0.35 * dot(vUv - vec2(0.5, 0.42), vUv - vec2(0.5, 0.42)) * 1.6; c = c / (1.0 + max(c - 0.8, 0.0) * 0.5); outColor = vec4(pow(max(c, 0.0), vec3(0.90)) + (hash(gl_FragCoord.xy) - 0.5) / 150.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, on = 0, goal = 1, left = 0, owed = 0, wave = 0; const drops = [];
const scene = pageScene(canvas, page, {
  name: 'neon-rain', status: $('status'), onPlain: () => { power.hidden = true; },
  setup({ sim, W, H, w, h }) {
    const road = H - KERB - 13, gw = Math.round(W * 0.6), gh = Math.round(road * 0.6 * SQUASH), half = [Math.round(W / 2), Math.round(H / 2)], small = [Math.round(W / 8), Math.round(H / 8)];
    const k = { gw, gh, road, ink: new InkDistance(sim, W, H, 1.5, 1), make: sim.program(TUBES), blur: sim.program(BLUR), move: sim.program(WATER), glow: sim.program(GLOW), smear: sim.program(SMEAR), look: sim.program(LOOK), light: sim.target(...half, 'rgba16f'), long: sim.target(Math.round(W / 4), Math.round(H / 4), 'rgba16f'), finish: new SharpFinish(sim, W, H, w), tubes: sim.target(w, h), near: sim.pair(...half, 'rgba16f'), far: sim.pair(...small, 'rgba16f'), street: sim.target(w, h), water: sim.pair(gw, gh, 'rgba16f') };
    const once = sim.program(STREET); sim.run(once, k.street, { uSize: [W, H] }); sim.gl.deleteProgram(once.p);
    k.free = () => { k.ink.free(); k.finish.free(); sim.free(k.tubes, k.near, k.far, k.street, k.water, k.light, k.long); for (const p of [k.make, k.blur, k.move, k.glow, k.smear, k.look]) sim.gl.deleteProgram(p.p); }; k.fresh = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, uSize = [W, H], much = rain.valueAsNumber / 100; calm += dt; if (!still) clock += dt;
    if (changed || k.fresh) {
      k.fresh = false; k.ink.update(tex); sim.run(k.make, k.tubes, { uInk: k.ink.map, uPage: tex, uSize, uRound: 13 * Math.min(1, parseFloat(getComputedStyle($('words')).fontSize) / 110) });
      const soften = (pair, from, sizes) => { for (const s of sizes) for (const uStep of [[s / W, 0], [0, s / H]]) { sim.run(k.blur, pair.write, { uFrom: from, uStep }); pair.swap(); from = pair.read; } };
      soften(k.near, k.tubes, [1, 2.4]); soften(k.far, k.near.read, [5, 11]);
    }
    on = still ? goal : goal > on ? Math.min(goal, on + dt * 0.85) : Math.max(goal, on - dt * 3);
    // The water moves in steps of a 60th of a second, however often the screen is drawn.
    owed = still ? 0 : Math.min(owed + dt, 0.1); while (owed > 1 / 60) {
      owed -= 1 / 60; left += much * 1.5; const list = drops.splice(0, 5); while (left > 1 && list.length < 10) { left--; list.push([Math.random() * k.gw, Math.random() * k.gh, 0.25 + 0.45 * Math.random()]); } left = Math.min(left, 3); while (list.length < 10) list.push([0, 0, 0]);
      sim.run(k.move, k.water.write, { uOld: k.water.read, uGrid: [k.gw, k.gh], uDrops: 10, 'uDrop[0]': { list: list.flat(), size: 3 } }); k.water.swap();
    }
    const hum = still ? 1 : 0.965 + 0.035 * Math.sin(clock * 5) * Math.sin(clock * 1.7);
    const gas = { uOn: on, uHum: hum, uNear: k.near.read, uSize }; sim.run(k.glow, k.light, { ...gas, uFar: k.far.read }); sim.run(k.smear, k.long, gas);
    k.finish.run(k.look, { ...gas, uTubes: k.tubes, uGlow: k.light, uSmear: k.long, uStreet: k.street, uWater: k.water.read, uClock: clock, uRain: still ? 0 : much }, { page: tex, from: SIGNS, tint: [0.94, 0.90, 0.84] });
    return !still && calm < REST || drops.length > 0 && !still || on !== goal;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
let from = null;
dragDraws(canvas);
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
/** A finger on the street pushes the water down, all the way along the line that it moved. */
function push(a, b) { const k = scene.kit; if (!k) return; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], (b[1] - a[1]) * SQUASH) / 7)); for (let i = 1; i <= n && drops.length < 60; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; if (y > KERB + 13) drops.push([x * 0.6, (y - KERB - 13) * 0.6 * SQUASH, 0.20]); } wake(); }
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button, h2')) { from = at(e); push(from, from); } });
addEventListener('pointermove', (e) => { if (!from) return; const p = at(e); push(from, p); from = p; });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { from = null; });
fitType($('words'), { most: 124, least: 44, room: () => 272, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the sign, so the end is hidden.' : ''; } });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); goal = goal ? 0 : 1; power.textContent = goal ? 'Switch it off' : 'Switch it on'; wake(); });
// #endregion hand
window.__street = { get frames() { return scene.frames; }, get on() { return on; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A ring in the water spreads and dies away', expect: 'pass', why: "Drop one drop into the page's own wave rule in plain script, on a grid of 61 by 61, and follow it for 200 steps",
    run: async () => {
      const N = 61; let h = new Float32Array(N * N), v = new Float32Array(N * N); h[30 * N + 30] = -1; let reach = 0, most = 0; const at = (x, y) => h[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
      for (let t = 0; t < 200; t++) { const nh = new Float32Array(h), nv = new Float32Array(v); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; nv[i] = (v[i] + ((at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1)) / 4 - h[i]) * 0.9) * 0.982; nh[i] = (h[i] + nv[i]) * 0.998; } h = nh; v = nv; if (t === 24) for (let x = 30; x < N; x++) if (Math.abs(h[30 * N + x]) > 0.002) reach = x - 30; }
      most = Math.max(...h.map(Math.abs)); return need(reach > 8 && most < 0.05, `After 25 steps the ring has gone ${reach} squares. After 200 the highest wave is ${most.toFixed(4)}.`);
    } },
  { name: 'A thin stroke of text is a tube', expect: 'pass', why: 'Draw a big thin letter "I" and measure how wide its ink is, row by row',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:90px;height:120px;color:#fff;font:300 110px/120px system-ui,sans-serif;text-align:center">l</div>', 90, 120), im = pixels(f), s = im.width / 90, rows = []; for (let y = 45; y < 80; y++) { let n = 0; for (let x = 0; x < im.width; x++) if (im.data[(Math.round(y * s) * im.width + x) * 4 + 3] > 127) n++; rows.push(n / s); }
      const min = Math.min(...rows), max = Math.max(...rows); return need(min > 2 && max < 16 && max - min < 3, `The stroke is ${min.toFixed(1)} to ${max.toFixed(1)} px wide for 35 rows.`);
    } },
];
runTests($('tests'), supported ? tests : []);
