// A form made of falling water. Drops fall from 84 nozzles, and a light that flashes in time with them makes them seem
// to hang in the air. Nothing on this page flashes: it only draws what you'd see. Put a finger in the water and it stops it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('water'), page = $('page'), rate = $('rate');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 20, STEP = 1 / 60, WALL = 424, TOP = 18, LEAD = 200, ROWS = 6.4, COLS = 128, LINES = 128;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
const float WALL = ${WALL}.0, TOP = ${TOP}.0;
// #region time
// How long a drop takes to get down to y. It speeds up as it falls, so this goes with the square root.
float when(float y) { return sqrt(max(y, 0.0) + ${LEAD}.0); }
float where1(float t) { return t * t - ${LEAD}.0; }
// #endregion time
`;
// #region finger
// Which bits of the curtain are dry. It's a small picture: across is across, and down is the time a drop's been falling.
// So the water falls by moving the whole picture down by the same amount every step.
const DRY = COMMON + `
uniform sampler2D uDry; uniform vec2 uSize; uniform vec3 uFinger; uniform float uDrop;
void main() { float t = vUv.y - uDrop, d = t < 0.0 ? 0.0 : texture(uDry, vec2(vUv.x, t)).r; vec2 p = vec2(vUv.x * uSize.x, where1(mix(when(0.0), when(WALL), vUv.y)) + TOP); if (uFinger.z > 0.5) d = max(d, smoothstep(30.0, 24.0, length((p - uFinger.xy) * vec2(1.0, 1.0)))); outColor = vec4(d, 0, 0, 1); }`;
// #endregion finger
// #region drops
const DROPS = COMMON + `
uniform sampler2D uPage, uDry; uniform vec2 uSize; uniform vec3 uFinger; uniform float uClock, uDrift, uGo;
float ink(vec2 p) { return p.y < TOP || p.y > TOP + WALL ? 0.0 : texture(uPage, p / uSize).a; }
vec3 lamps(vec2 p) { float x = p.x / uSize.x; vec3 c = mix(vec3(0.10, 0.55, 1.0), vec3(1.0, 0.22, 0.62), smoothstep(0.15, 0.85, x + 0.10 * sin(uClock * 0.3))); return c; }
void main() {
  vec2 p = vUv * uSize; float y = p.y - TOP; vec3 lamp = lamps(p); float low = clamp(y / WALL, 0.0, 1.0);
  vec3 c = mix(vec3(0.010, 0.014, 0.030), vec3(0.020, 0.028, 0.055), low) + lamp * 0.10 * pow(low, 3.0) + lamp * 0.035 * noise(vec2(p.x * 0.35, y * 0.01 - uClock * 0.4)) * low; float light = 0.0;
  if (y > 0.0) {
    float gap = uSize.x / 84.0, col = floor(p.x / gap), h = hash(vec2(col, 3.0)), t = when(y) * ${ROWS} - uDrift + h, n = floor(t), id = hash(vec2(col, n)), wob = (noise(vec2(n * 0.31, col * 5.0)) - 0.5) * 2.2 * low;
    vec2 at = vec2((col + 0.5) * gap + wob, where1((n + 0.5 + uDrift - h) / ${ROWS})); float dry = texture(uDry, vec2(at.x / uSize.x, (when(at.y) - when(0.0)) / (when(WALL) - when(0.0)))).r;
    // Is this drop part of a word? While the words are falling, look back to where the drop was when they were let go.
    vec2 home = vec2(at.x, at.y); float word = 0.0, tall = when(WALL) - when(0.0); if (uGo <= 0.0) word = ink(vec2(at.x, at.y + TOP)); else { float a = when(at.y) - uGo * tall, b = when(at.y) + (1.0 - uGo) * tall; if (a > when(0.0)) word = ink(vec2(at.x, where1(a) + TOP)); if (b < when(WALL)) word = max(word, ink(vec2(at.x, where1(b) + TOP))); }
    word = smoothstep(0.25, 0.65, word); float on = max(word, step(0.30, id) * 0.85) * (1.0 - smoothstep(0.3, 0.7, dry)) * step(0.0, at.y); float size = gap * mix(0.27, 0.60, word) * (0.92 + 0.16 * id); vec2 q = (vec2(p.x, y) - at) / vec2(size, size * (1.0 + 0.34 * low)); float r = length(q);
    if (on > 0.01) { float soft = smoothstep(1.0, 0.80, r), z = sqrt(max(1.0 - r * r, 0.0)); vec3 body = lamp * (0.32 + 0.85 * smoothstep(-0.5, 1.0, q.y)) + vec3(0.80, 0.93, 1.0) * (0.20 + 0.55 * smoothstep(0.35, -0.9, q.y)) * mix(0.35, 1.0, word); body += vec3(1.3) * exp(-dot(q - vec2(-0.30, -0.38), q - vec2(-0.30, -0.38)) * 14.0) * mix(0.4, 1.0, word) + lamp * 0.5 * pow(abs(r), 4.0); c = mix(c, body * mix(0.50 + 0.45 * low, 1.12, word), soft * on); }
    // A finger in the water throws some of it out sideways.
    if (uFinger.z > 0.5) { vec2 f = p - uFinger.xy; float d = length(f), ang = atan(f.x, -f.y), ring = floor(ang * 9.0), life = fract(uClock * 1.5 + hash(vec2(ring, 5.0))), far = 27.0 + 34.0 * life * (0.5 + hash(vec2(ring, 9.0))); vec2 s = vec2(sin((ring + 0.5) / 9.0), -cos((ring + 0.5) / 9.0)) * far + vec2(0, 60.0 * life * life); if (abs(ang) < 1.9) c += mix(lamp, vec3(1), 0.6) * smoothstep(3.4, 1.4, length(f - s)) * (1.0 - life) * 1.4; c += mix(lamp, vec3(1), 0.4) * 0.8 * exp(-sq((d - 28.0) / 2.2)) * smoothstep(0.4, -0.8, f.y / d); }
  } else { float gap = uSize.x / 84.0; c = mix(vec3(0.34, 0.38, 0.44), vec3(0.09, 0.10, 0.13), smoothstep(-TOP, 0.0, y)) * (0.8 + 0.4 * noise(vec2(p.x * 0.02, p.y * 2.0))); c = mix(c, vec3(0.01), smoothstep(0.32, 0.2, abs(fract(p.x / gap) - 0.5)) * step(-4.0, y)); }
  outColor = vec4(c, 1);
}`;
// #endregion drops
// #region pool
const POOL = COMMON + `
uniform sampler2D uDrops, uPage, uDry; uniform vec2 uSize; uniform float uClock, uDrift;
// Drops thrown up off the pool. Each one goes up and comes down again in its own bit of the width.
vec3 spray(vec2 p, float up) { float s = 0.0; for (int i = 0; i < 3; i++) { float k = float(i), w = 5.0 + k * 2.0, n = floor(p.x / w), t = uClock * (1.1 + 0.3 * k) + hash(vec2(n, k)) * 7.0, life = fract(t), r = hash(vec2(n, floor(t) + k)); vec2 at = vec2((n + 0.5 + (life - 0.5) * (r - 0.5)) * w, 4.0 * life * (1.0 - life) * (6.0 + 26.0 * r * r)); s += smoothstep(1.5, 0.6, length(vec2(p.x - at.x, up - at.y))) * step(0.35, r); } return vec3(0.8, 0.9, 1.0) * s * 0.75; }
void main() {
  vec2 p = vUv * uSize; float edge = TOP + WALL; vec3 c = texture(uDrops, vUv).rgb; vec3 glow = vec3(0); for (int i = 0; i < 12; i++) { float a = float(i) * 2.4, r = 3.0 + 2.1 * float(i); glow += max(texture(uDrops, vUv + vec2(cos(a), sin(a)) * r / uSize).rgb - 0.35, 0.0); } c += glow * 0.055;
  vec3 lamp = mix(vec3(0.10, 0.55, 1.0), vec3(1.0, 0.22, 0.62), smoothstep(0.15, 0.85, vUv.x + 0.10 * sin(uClock * 0.3)));
  // Spray where it lands.
  float wet = 1.0 - texture(uDry, vec2(vUv.x, 0.98)).r, up = edge - p.y; if (up > 0.0) c += lamp * wet * (0.55 * exp(-up / 16.0) * (0.55 + 0.75 * noise(vec2(p.x * 0.09 + uClock * 0.7, p.y * 0.07 + uClock * 1.3))) + 0.10 * exp(-up / 60.0)) + spray(p, up) * wet;
  else {
    // The pool. Rings start where the drops come in, and what you see in it is the curtain upside down.
    float down = -up, deep = down / (uSize.y - edge), persp = 1.0 / (0.30 + deep); vec2 g = vec2(0); for (int i = 0; i < 14; i++) { float k = float(i), t = uClock * 0.55 + hash(vec2(k, 1)), life = fract(t); vec2 at = vec2(hash(vec2(k, floor(t))) * uSize.x, edge + 8.0 + 66.0 * pow(hash(vec2(k, floor(t) + 9.0)), 1.5)), d = (p - at) * vec2(1.0, 2.6); float l = length(d), w = l - life * 60.0; g += d / max(l, 1.0) * sin(w * 0.55) * exp(-w * w / 60.0) * (1.0 - life) * 3.2; }
    g += (vec2(noise(p * vec2(0.05, 0.22) + uClock * 0.6), noise(p * vec2(0.05, 0.22) + 30.0 - uClock * 0.5)) - 0.5) * 5.0; vec2 m = vec2(p.x + g.x * 2.0, edge - down * 1.7 - 3.0 + g.y * 3.0); vec3 back = vec3(0); for (int i = -2; i <= 2; i++) back += texture(uDrops, (m + vec2(float(i) * 1.6, float(i) * 3.0)) / uSize).rgb; c = vec3(0.006, 0.010, 0.020) + back / 5.0 * mix(0.85, 0.35, deep) + lamp * (0.20 * exp(-down / 26.0) + 0.05) + lamp * 0.12 * max(g.y, 0.0); 
  }
  vec4 t = texture(uPage, vUv); if (p.y > edge + 6.0) { float dark = texture(uPage, vUv - vec2(0, 3.0) / uSize).a; c *= 1.0 - 0.5 * dark * (1.0 - t.a); c = mix(c, t.rgb / max(t.a, 0.01), t.a); }
  c *= 1.0 - 0.22 * pow(length(vUv - 0.5) * 1.25, 3.0); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion pool

// #region run
let clock = 0, calm = 0, owed = 0, drift = 0, go = 0, finger = [0, 0, 0], wetting = 0;
const scene = pageScene(canvas, page, {
  name: 'strobe-fountain', status: $('status'),
  setup({ sim, W, H, w, h }) { const by = Math.min(1, 2.2 * W / w), k = { dry: sim.pair(COLS, LINES, 'rgba16f'), out: sim.target(Math.round(w * by), Math.round(h * by)), p1: sim.program(DRY), p2: sim.program(DROPS), p3: sim.program(POOL) }; k.free = () => { sim.free(k.dry, k.out); for (const n of ['p1', 'p2', 'p3']) sim.gl.deleteProgram(k[n].p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches; calm += dt; if (!still) { clock += dt; drift += dt * rate.valueAsNumber * 0.12; if (go > 0) { go += dt / 3.4; if (go >= 1) go = 0; } } else go = 0;
    owed = Math.min(0.1, owed + dt); const uSize = [W, H], uFinger = finger; for (; owed >= STEP; owed -= STEP) { sim.run(k.p1, k.dry.write, { uDry: k.dry.read, uSize, uFinger, uDrop: STEP / 0.75 }); k.dry.swap(); }
    sim.run(k.p2, k.out, { uPage: tex, uDry: k.dry.read, uSize, uFinger, uClock: clock, uDrift: drift, uGo: go }); sim.run(k.p3, null, { uDrops: k.out, uPage: tex, uDry: k.dry.read, uSize, uClock: clock, uDrift: drift });
    wetting = finger[2] ? 1.2 : Math.max(0, wetting - dt); return still ? wetting > 0 : calm < REST || finger[2] > 0;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const spot = (e, on) => { const r = canvas.getBoundingClientRect(); finger = [e.clientX - r.left, e.clientY - r.top, on]; wake(); };
dragDraws(canvas);
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button')) spot(e, 1); });
addEventListener('pointermove', (e) => { if (finger[2]) spot(e, 1); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (finger[2]) { finger = [finger[0], finger[1], 0]; wake(); } });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (!go) go = 0.001; wake(); });
// #endregion hand
window.__water = { get frames() { return scene.frames; }, get drift() { return drift; }, get go() { return go; }, get kit() { return scene.kit; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const when = (y) => Math.sqrt(y + LEAD), where1 = (t) => t * t - LEAD;
const tests = [
  { name: 'The drops fall the way things fall', expect: 'pass', why: 'Take where a drop is at 40 even steps of time, and look at how its speed changes. It should gain the same amount at every step',
    run: async () => { const t0 = when(0), dt = (when(WALL) - t0) / 40, y = Array.from({ length: 41 }, (_, i) => where1(t0 + i * dt)), gain = []; for (let i = 1; i < 40; i++) gain.push(y[i + 1] - 2 * y[i] + y[i - 1]); const lo = Math.min(...gain), hi = Math.max(...gain); return need(hi - lo < 1e-6 && lo > 0, `It gains ${lo.toFixed(3)} px a step, every step.`); } },
  { name: 'A letter is wide enough for the nozzles', expect: 'pass', why: 'Draw one letter at the size on the form and count how many of the 84 streams go through its ink half way up',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:120px;height:103px;color:#fff;font:900 92px/103px system-ui">H</div>', 120, 103), { data, width, height } = pixels(f), k = width / 120, gap = 380 / 84; let n = 0; for (let x = gap / 2; x < 120; x += gap) if (data[(Math.round(height * 0.4) * width + Math.round(x * k)) * 4 + 3] > 128) n++; return need(n >= 5, `${n} streams.`); } },
  { name: 'Typing raises one paint event for the form', expect: 'pass', why: 'Change the text and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff">Hold</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Gone'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
