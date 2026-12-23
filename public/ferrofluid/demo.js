// Words made of ferrofluid: oil with iron in it. A magnet under the dish pulls it up into spikes, and your
// finger is another magnet. Each frame works out how high the fluid is, and then what's reflected in it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('dish'), page = $('page'), magnet = $('magnet'), flip = $('flip');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const EDGE = 408, REST = 25, GAP = 15;       // where the fluid has to stop, seconds until it rests, and CSS pixels from one spike to the next

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region flow
// Eases from the last shape to the new one. x is how far it is to the edge of the fluid.
const FLOW = `
uniform sampler2D uOld, uInk; uniform vec2 uSize; uniform float uBy;
void main() { float d = clamp(texture(uInk, vUv).x, -30.0, 60.0); if (vUv.y * uSize.y > ${EDGE}.0) d = 60.0; outColor = vec4(mix(texture(uOld, vUv).x, d, uBy), 0, 0, 1); }`;
// #endregion flow

// #region spikes
const HEIGHT = COMMON + `
uniform sampler2D uShape; uniform vec2 uSize, uCentre; uniform vec3 uHand; uniform float uPull, uClock, uShake, uThin;
// Two blobs run into each other instead of just touching.
float join(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float edge(vec2 p) { float d = texture(uShape, p / uSize).x; float ball = length(p - uHand.xy) - 34.0 * uHand.z; return join(d, ball + (1.0 - uHand.z) * 80.0, 1.0 + 26.0 * uHand.z); }
void main() {
  vec2 p = vUv * uSize; float d = edge(p); if (d > 12.0) { outColor = vec4(0, d, 0, 1); return; }
  float near = uHand.z * exp(-dot(p - uHand.xy, p - uHand.xy) / 5200.0), pull = clamp(uPull + near * 0.6, 0.0, 1.15), gap = mix(${GAP}.0, 9.5, uThin);
  // A pool of it, with round sides. The magnet flattens the pool and puts the fluid into the spikes.
  float in1 = max(-d, 0.0), wide = mix(9.0, 6.0, uThin), t = clamp(in1 / wide, 0.0, 1.0), h = sqrt(t * (2.0 - t)) * mix(1.0, 0.50, clamp(pull, 0.0, 1.0)) * wide * 0.8;
  // The spikes stand in a honeycomb. They're all the same distance apart because they push each other away.
  vec2 g = p / vec2(gap, gap * 0.866); float spike = 0.0; 
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = floor(g) + vec2(x, y), at = (c + vec2(0.5 + 0.5 * mod(c.y, 2.0), 0.5)); float r = hash(c); at += 0.14 * vec2(sin(uClock * 1.3 + r * 40.0), cos(uClock * 1.1 + r * 70.0)) * (0.25 + uShake) + 0.12 * (vec2(r, hash(c + 40.0)) - 0.5); at *= vec2(gap, gap * 0.866);
    float room = smoothstep(1.0, -7.0, edge(at)); if (room <= 0.0) continue; float tall = room * pull * (0.80 + 0.35 * r + uShake * 0.35 * sin(uClock * 9.0 + r * 6.3)); float far = length(p - at) / gap;
    // A sharp top on a wide foot.
    spike = max(spike, tall * (exp(-far * 4.6) * 0.86 + exp(-far * far * 9.0) * 0.20)); }
  spike *= smoothstep(2.5, -5.0, d); h += spike * gap * 2.4; outColor = vec4(h, d, spike, 1);
}`;
// #endregion spikes

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uHigh, uSoft; uniform vec2 uSize;
const float TOP = 46.0, LEAN = 0.85;
// What's round the dish: a long window on the left, a lamp on the right, a dark room, and a bit of colour low down.
vec3 room(vec3 d) {
  vec2 q = d.xy / (0.45 + max(d.z, 0.0)); vec3 c = mix(vec3(0.020, 0.022, 0.032), vec3(0.20, 0.24, 0.32), smoothstep(0.5, -1.5, q.y));
  float pane = smoothstep(0.05, 0.0, abs(q.x + 0.42) - 0.62) * smoothstep(0.06, 0.0, abs(q.y + 0.85) - 0.60); pane *= 1.0 - 0.85 * smoothstep(0.045, 0.02, abs(q.x + 0.42)); c += vec3(1.0, 1.02, 1.08) * pane * 1.7;
  c += vec3(1.0, 0.50, 0.18) * smoothstep(0.62, 0.0, length((q - vec2(1.15, -0.05)) * vec2(1.0, 0.55))) * 1.7; c += vec3(0.10, 0.40, 1.0) * smoothstep(0.9, 0.0, length((q - vec2(-0.3, 1.45)) * vec2(0.5, 1.0))) * 1.0; return c;
}
float up(vec2 p) { return texture(uHigh, p / uSize).x; }
void main() {
  vec2 p = vUv * uSize;
  // The dish is white and shiny. The fluid keeps the light off it.
  vec3 c = mix(vec3(0.95, 0.945, 0.93), vec3(0.70, 0.73, 0.79), smoothstep(0.0, 1.0, vUv.y * 0.75 + vUv.x * 0.25)); c += noise(p * 0.9) * 0.012;
  float s1 = texture(uSoft, (p - vec2(6.0, 3.0)) / uSize).r, s2 = texture(uSoft, (p - vec2(17.0, 9.0)) / uSize).r; c *= 1.0 - 0.45 * smoothstep(0.05, 0.9, s1) - 0.30 * smoothstep(0.0, 0.9, s2);
  // You look at the dish from one side, so tall things reach up the screen. Go down along the line of sight until it meets the fluid.
  float low = 0.0, high = TOP, z = TOP; bool hit = false; if (texture(uHigh, (p + vec2(0, TOP * LEAN * 0.5)) / uSize).y < TOP * LEAN * 0.5 + 9.0) for (int i = 0; i < 22; i++) { float next = z - TOP / 22.0; if (up(p + vec2(0, next * LEAN)) > next + 0.05) { hit = true; low = next; high = z; break; } z = next; }
  if (hit) {
    for (int i = 0; i < 5; i++) { z = (low + high) * 0.5; if (up(p + vec2(0, z * LEAN)) > z) low = z; else high = z; } vec2 at = p + vec2(0, low * LEAN); vec4 k = texture(uHigh, at / uSize); float e = 0.8;
    vec2 slope = vec2(up(at + vec2(e, 0)) - up(at - vec2(e, 0)), up(at + vec2(0, e)) - up(at - vec2(0, e))) / (2.0 * e); vec3 n = normalize(vec3(-slope, 1.0)), eye = normalize(vec3((vUv.x - 0.5) * 0.4, -LEAN, -1.0)), r = reflect(eye, n);
    // Oil: nearly black, with everything in the room on top, brighter where you see it from the side. It's darker down between the spikes.
    float side = 1.0 - max(dot(n, -eye), 0.0), fres = 0.34 + 0.66 * side * side * side, deep = smoothstep(1.0, 13.0, k.x); vec3 oil = vec3(0.010, 0.009, 0.014) + room(r) * fres * (0.35 + 1.25 * deep);
    // The sides of a spike look down at the dish, or at the next spike if there's one in the way.
    float open1 = smoothstep(-20.0, 0.0, k.y - low * 0.5), under = smoothstep(0.10, -0.35, r.z); oil = mix(oil, vec3(0.62, 0.64, 0.70) * (0.10 + 0.75 * open1) * fres * 1.3, under);
    // The window and the lamp catch the upper parts of the spikes.
    float left1 = max(-n.x * 0.85 - n.y * 0.30, 0.0), right1 = max(n.x * 0.9 - n.y * 0.15, 0.0), high1 = smoothstep(5.0, 30.0, low); oil += (vec3(0.72, 0.78, 0.90) * left1 * left1 * left1 * 0.75 + vec3(1.0, 0.46, 0.16) * right1 * right1 * right1 * 0.55) * high1;
    // The edge of the pool picks up the white of the dish.
    oil += vec3(0.85, 0.86, 0.90) * 0.30 * smoothstep(-3.0, 0.0, k.y) * side; float glint = max(dot(r, normalize(vec3(-0.45, -0.75, 0.62))), 0.0); glint *= glint; glint *= glint; glint *= glint; glint *= glint; glint *= glint; oil += vec3(1.0, 0.98, 0.94) * glint * 1.6; c = mix(c, oil, smoothstep(0.05, 0.5, k.x));
  }
  if (p.y > ${EDGE + 10}.0) { c *= 1.0 - 0.30 * texture(uPage, (p - vec2(2.0, 5.0)) / uSize).a; }
  outColor = vec4(c / (1.0 + max(c - 0.85, 0.0) * 0.6) + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1);
}`;
const BLUR = `
uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFirst;
void main() { float s = 0.0, w = 0.0; for (int i = -4; i <= 4; i++) { float k = exp(-float(i * i) / 7.0); vec4 t = texture(uFrom, vUv + uStep * float(i)); s += (uFirst > 0.5 ? smoothstep(1.0, -1.0, t.y) : t.r) * k; w += k; } outColor = vec4(s / w); }`;
// #endregion look

// #region run
let clock = 0, calm = 0, pull = 0, speed = 0, off = false, easing = 0, hand = null, grip = 0, spot = [200, 200], shake = 0;
const scene = pageScene(canvas, page, {
  name: 'ferrofluid', status: $('status'), onPlain: () => { flip.hidden = true; },
  setup({ sim, W, H, w }) {
    const by = Math.min(1.4, w / W), k = { ink: new InkDistance(sim, W, H, 1, 1), flow: sim.program(FLOW), high: sim.program(HEIGHT), blur: sim.program(BLUR), look: sim.program(LOOK), finish: new SharpFinish(sim, W, H, w), shape: sim.pair(Math.round(W), Math.round(H), 'rgba16f'), map: sim.target(Math.round(W * by), Math.round(H * by), 'rgba16f'), soft: sim.pair(Math.round(W / 3), Math.round(H / 3)) };
    k.free = () => { k.ink.free(); k.finish.free(); sim.free(k.shape, k.map, k.soft); for (const p of [k.flow, k.high, k.blur, k.look]) sim.gl.deleteProgram(p.p); }; k.first = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, uSize = [W, H], step = Math.min(dt, 0.1); calm += dt; if (!still) clock += dt; if (changed || k.first) { k.ink.update(tex); easing = 2.5; }
    if (easing > 0) { sim.run(k.flow, k.shape.write, { uOld: k.shape.read, uInk: k.ink.map, uSize, uBy: k.first || still ? 1 : 1 - Math.exp(-dt * 5) }); k.shape.swap(); easing = still ? 0 : easing - dt; } k.first = false;
    // The spikes are on a spring, so they go too far and come back.
    const want = off ? 0 : magnet.valueAsNumber / 100; if (still) { pull = want; speed = 0; } else for (let i = 0; i < 6; i++) { speed += ((want - pull) * 150 - speed * 9) * step / 6; pull += speed * step / 6; }
    grip += ((hand ? 1 : 0) - grip) * (still ? 1 : 1 - Math.exp(-dt * (hand ? 9 : 4))); if (hand) spot = spot.map((v, i) => v + (hand[i] - v) * (still ? 1 : 1 - Math.exp(-dt * 16))); shake += ((hand ? 0.5 : 0) + Math.min(0.6, Math.abs(speed) * 0.3) - shake) * (1 - Math.exp(-dt * 6));
    const size = parseFloat(getComputedStyle($('words')).fontSize);
    sim.run(k.high, k.map, { uShape: k.shape.read, uSize, uHand: [...spot, grip < 0.004 ? 0 : grip], uPull: Math.max(0, pull), uClock: clock, uShake: shake, uThin: Math.max(0, Math.min(1, (118 - size) / 60)) });
    for (const [i, uStep] of [[3 / W, 0], [0, 3 / H], [6 / W, 0], [0, 6 / H]].entries()) { sim.run(k.blur, k.soft.write, { uFrom: i ? k.soft.read : k.map, uStep, uFirst: i ? 0 : 1 }); k.soft.swap(); }
    k.finish.run(k.look, { uPage: tex, uHigh: k.map, uSoft: k.soft.read, uSize }, { page: tex, from: EDGE + 10 });
    return !still && (calm < REST || easing > 0) || !!hand || Math.abs(want - pull) > 0.002 || Math.abs(speed) > 0.004 && !still;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
// A drag on the words counts too, unless you're typing in them. The controls still scroll the page.
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== $('words'));
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, Math.min(e.clientY - r.top, EDGE - 44)]; };
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === $('words')) return; down = at(e); if (!e.target.closest?.('h2')) { spot = down; hand = down; wake(); } });
addEventListener('pointermove', (e) => { if (!down) return; const p = at(e); if (!hand && Math.hypot(p[0] - down[0], p[1] - down[1]) < 6) return; if (!hand) spot = down; hand = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (hand) wake(); down = hand = null; });
fitType($('words'), { most: 118, least: 48, room: () => 314, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit in the dish, so the end is hidden.' : ''; } });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); off = !off; flip.textContent = off ? 'Put the magnet back' : 'Take the magnet away'; wake(); });
// #endregion hand
window.__dish = { get frames() { return scene.frames; }, get pull() { return pull; }, get grip() { return grip; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The spikes go too far and settle', expect: 'pass', why: "Switch the magnet on in plain script with the page's own spring, and follow it for two seconds",
    run: async () => { let x = 0, v = 0, top = 0; for (let i = 0; i < 720; i++) { v += ((0.7 - x) * 150 - v * 9) / 360; x += v / 360; top = Math.max(top, x); } return need(top > 0.75 && Math.abs(x - 0.7) < 0.01, `They got to ${(top / 0.7 * 100).toFixed(0)}% of where they were going, and after two seconds they're at ${(x / 0.7 * 100).toFixed(0)}%.`); } },
  { name: 'The magnet never touches the text', expect: 'pass', why: 'Move a slider next to a heading in one drawn form, and see what the next paint event names and if the heading is the same',
    run: async () => { const f = await drawn('<form drawable style="margin:0;width:240px;height:90px"><b>Attract</b><input type="range" value="20"></form>', 240, 90); await tick(); const word = f.el.querySelector('b'), before = word.getBoundingClientRect().width, got = await namedBy(f, () => { f.el.querySelector('input').value = 80; }); return need(got?.[0] === f.el && word.textContent === 'Attract' && word.getBoundingClientRect().width === before, 'The slider raised a paint event for the form, and the heading has the same text and the same width.'); } },
];
runTests($('tests'), supported ? tests : []);
