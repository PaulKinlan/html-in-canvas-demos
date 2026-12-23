// A mirror ball that reflects the page. Every little mirror is flat, so each one shows a small piece of the form,
// and each one throws a patch of light on to the curtain. All of it comes from one grid of tiles on a sphere.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('hall'), page = $('page'), spin = $('spin'), lights = $('lights');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const R = 128, MID = 178, FORM = 330, REST = 60, ROWS = 26;      // how big the ball is, how far down its middle is, where the form starts, seconds until it stops, and rows of mirrors

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region tiles
// Which mirror is at a place on the ball. xy is where you are in the mirror, from -1 to 1, and zw is its row and its number in the row.
const TILES = `
const float ROWS = ${ROWS}.0, PI = 3.14159265;
uniform float uTurn;
vec4 tile(vec3 n, out vec3 mid) {
  float lat = asin(clamp(n.y, -1.0, 1.0)), row = clamp(floor((lat / PI + 0.5) * ROWS), 0.0, ROWS - 1.0), at = (row + 0.5) / ROWS - 0.5, count = max(floor(cos(at * PI) * ROWS * 2.0), 3.0), lon = atan(n.x, n.z) + uTurn, col = floor(fract(lon / (2.0 * PI)) * count);
  // The middle of the mirror, turned back to where it is now. The mirrors were stuck on by hand, so none of them's quite straight.
  float a = (col + 0.5) / count * 2.0 * PI - uTurn, b = at * PI; vec2 off = (vec2(hash(vec2(row, col)), hash(vec2(col, row + 40.0))) - 0.5) * 0.050; a += off.x; b += off.y; mid = vec3(sin(a) * cos(b), sin(b), cos(a) * cos(b));
  return vec4(fract(fract(lon / (2.0 * PI)) * count) * 2.0 - 1.0, fract((lat / PI + 0.5) * ROWS) * 2.0 - 1.0, row, col);
}
`;
// #endregion tiles

// #region spots
// The patches of light on the curtain. For each place there's one direction a mirror would have to face to send a
// lamp's light there, so I look up which mirror that is and whether the place is inside its patch.
const SPOTS = COMMON + TILES + `
uniform vec2 uSize; uniform vec3 uLamp[3], uColour[3];
void main() {
  vec2 p = vUv * uSize; float fold = sin(p.x * 0.105 + 1.6 * sin(p.x * 0.021)) + 0.4 * sin(p.x * 0.31); p.x += fold * 1.0; p.y += fold * 1.6; vec3 to = vec3(p - vec2(uSize.x * 0.5, ${MID}.0), -${R}.0 * 1.55), way = normalize(to), sum = vec3(0); float far = dot(to, to) / 40000.0;
  for (int i = 0; i < 3; i++) { vec3 h = way + normalize(uLamp[i]), n = normalize(h), mid; float face = smoothstep(0.35, 0.95, length(h)); if (face <= 0.0) continue;     // a lamp can't light the place that's straight behind the ball
    vec4 t = tile(n, mid); float r = hash(t.zw + 7.0); vec2 q = abs(t.xy + (vec2(hash(t.zw), hash(t.wz)) - 0.5) * 0.5); float patch1 = smoothstep(0.46, 0.26, max(q.x, q.y)); sum += uColour[i] * patch1 * face * (0.55 + 1.5 * r * r); }
  outColor = vec4(sum / (0.75 + 0.35 * far), 1);
}`;
// #endregion spots

// #region look
const LOOK = COMMON + TILES + `
uniform sampler2D uPage, uSpots, uHaze; uniform vec2 uSize; uniform vec3 uLamp[3], uColour[3]; uniform float uClock;
// What a mirror sees: the page where you're standing, with the lamps above it.
vec3 room(vec3 r) {
  vec2 q = r.xy / (0.55 + max(r.z, 0.0)); vec3 c = mix(vec3(0.030, 0.016, 0.040), vec3(0.16, 0.06, 0.15), smoothstep(1.2, -1.0, q.y)) * 1.0;
  // The rest of the room has spots of light all over it too, and at the edge of the ball you see the curtain.
  vec3 dots = texture(uSpots, fract(q * vec2(-0.21, 0.24) + 0.5)).rgb; c += (vec3(0.05, 0.03, 0.06) + mix(vec3(0.16, 0.13, 0.18), vec3(0.60, 0.08, 0.17), smoothstep(0.1, -0.3, r.z))) * (0.35 + dots * 1.7);
  vec2 at = vec2(0.5 - q.x * 0.40, ${FORM}.0 / uSize.y + (q.y + 1.05) * 0.215); if (at.x > 0.0 && at.x < 1.0 && at.y > ${FORM}.0 / uSize.y && at.y < 1.0 && r.z > -0.2) { vec4 t = texture(uPage, at); c = c * (1.0 - t.a) + t.rgb * 0.95; }
  for (int i = 0; i < 3; i++) { float k = max(dot(r, normalize(uLamp[i])), 0.0); c += uColour[i] * (smoothstep(0.955, 0.985, k) * 3.2 + k * k * k * k * 0.20); } return c;
}
void main() {
  vec2 p = vUv * uSize, b = (p - vec2(uSize.x * 0.5, ${MID}.0)) / ${R}.0; float l = length(b);
  // A velvet curtain, with folds.
  float x = p.x + 3.0 * sin(p.y * 0.010 + p.x * 0.02), fold = sin(x * 0.105 + 1.6 * sin(x * 0.021)) + 0.4 * sin(x * 0.31), lit = 0.5 + 0.5 * cos(x * 0.105 + 1.6 * sin(x * 0.021)); vec3 cloth = mix(vec3(0.10, 0.015, 0.045), vec3(0.42, 0.055, 0.13), 0.35 + 0.33 * fold) * (0.75 + 0.35 * lit) * (0.92 + 0.12 * noise(p * vec2(1.2, 0.25)));
  vec3 spots = texture(uSpots, vUv).rgb; float near = exp(-max(l - 1.0, 0.0) * 1.1); vec3 c = cloth * (vec3(0.20, 0.15, 0.24) + 0.18 * near) + (cloth * 2.3 + 0.055) * spots * (0.75 + 0.45 * lit) * 1.25;
  // The ball's shadow, and the light in the smoke round it.
  c *= 1.0 - 0.55 * smoothstep(1.35, 0.85, length(b - vec2(0.10, 0.22))); c += texture(uHaze, vUv).rgb * 0.34;
  // The string it hangs on.
  if (p.y < ${MID - R}.0) { float w = abs(p.x - uSize.x * 0.5); c = mix(c, vec3(0.55, 0.52, 0.58) * (0.4 + 0.6 * smoothstep(1.2, 0.0, w)), smoothstep(1.6, 0.9, w)); }
  float cap = max(abs(b.x) - 0.13, abs(b.y + 1.02) - 0.055); if (cap < 0.0) c = vec3(0.50, 0.48, 0.54) * (0.35 + 0.9 * smoothstep(0.13, 0.0, abs(b.x + 0.05)));
  if (l < 1.0) {
    vec3 n = vec3(b, sqrt(1.0 - l * l)), mid; vec4 t = tile(n, mid); float gap = max(abs(t.x), abs(t.y)); vec2 in1 = t.xy;
    // Each mirror's flat, so its whole face has one slope. What it sees only moves a little from one side to the other.
    vec3 face = normalize(mix(mid, n, 0.10)), eye = normalize(vec3(b * 0.22, -1.0)), r = reflect(eye, face); vec3 see = room(r) * (0.80 + 0.25 * hash(t.zw + 3.0)); see += vec3(0.05, 0.05, 0.065); float bevel = smoothstep(0.80, 0.93, gap); see += bevel * (0.10 + 0.25 * max(-in1.y, 0.0)) * vec3(0.8, 0.8, 1.0) * (1.0 - smoothstep(0.90, 0.97, gap));
    see = mix(see, vec3(0.018, 0.015, 0.022), smoothstep(0.90, 0.97, gap)); see *= 0.45 + 0.55 * smoothstep(1.0, 0.72, l); c = mix(c, see, smoothstep(1.0, 0.985, l));
  }
  // The heading's painted on the curtain, so the lights go over it too.
  if (p.y > ${FORM}.0) { vec4 t = texture(uPage, vUv); float sh = texture(uPage, (p - vec2(1.5, 3.0)) / uSize).a; c *= 1.0 - 0.5 * sh * (1.0 - t.a); c = c * (1.0 - t.a) + t.rgb * (0.86 + spots * 0.45); }
  c *= 1.0 - 0.32 * dot(vUv - vec2(0.5, 0.4), vUv - vec2(0.5, 0.4)) * 1.8; outColor = vec4(c / (1.0 + max(c - 0.8, 0.0) * 0.55) + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// Smoke. The light's smeared outwards from the ball, which makes beams.
const HAZE = `
uniform sampler2D uSpots; uniform vec2 uSize; void main() { vec2 mid = vec2(0.5, ${MID}.0 / uSize.y), way = vUv - mid; vec3 s = vec3(0); for (int i = 0; i < 14; i++) s += texture(uSpots, mid + way * (1.0 + float(i) * 0.05)).rgb; float l = length(way * uSize) / ${R}.0; outColor = vec4(s / 14.0 * exp(-max(l - 1.0, 0.0) * 0.75), 1); }`;
// #endregion look

// #region run
const SETS = [[[1.0, 0.86, 0.62], [1.0, 0.36, 0.62], [0.36, 0.62, 1.0]], [[0.35, 1.0, 0.80], [0.62, 0.36, 1.0], [1.0, 0.80, 0.30]], [[1.0, 0.97, 0.92], [0.92, 0.94, 1.0], [1.0, 0.90, 0.80]], [[1.0, 0.25, 0.20], [1.0, 0.55, 0.12], [1.0, 0.18, 0.55]]];
const LAMPS = [[-0.75, -0.55, 0.95], [0.95, -0.35, 0.75], [0.12, 0.75, 1.0]];
let clock = 0, calm = 0, turn = 0.4, pace = 0, set = 0, colours = SETS[0].flat(), hand = null;
const scene = pageScene(canvas, page, {
  name: 'mirror-ball', status: $('status'), onPlain: () => { lights.hidden = true; },
  setup({ sim, W, H, w }) {
    const k = { spots: sim.program(SPOTS), haze: sim.program(HAZE), look: sim.program(LOOK), light: sim.target(Math.round(W * 1.25), Math.round(H * 1.25), 'rgba16f'), smoke: sim.target(Math.round(W / 3), Math.round(H / 3), 'rgba16f'), finish: new SharpFinish(sim, W, H, w, 2.1) };
    k.free = () => { k.finish.free(); sim.free(k.light, k.smoke); for (const p of [k.spots, k.haze, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H], want = still ? 0 : spin.valueAsNumber / 100 * 1.1; calm += dt; if (!still) clock += dt;
    // Let go of it and it slows down, or speeds up, to what the slider says.
    if (!hand) { pace += (want - pace) * (1 - Math.exp(-dt * 0.9)); if (still) pace = 0; turn += pace * dt; } turn %= Math.PI * 2 * 1000;
    const goal = SETS[set].flat(); let away = 0; colours = colours.map((v, i) => { const n = still ? goal[i] : v + (goal[i] - v) * (1 - Math.exp(-dt * 3)); away = Math.max(away, Math.abs(goal[i] - n)); return n; });
    const all = { uSize, uTurn: -turn, 'uLamp[0]': { list: LAMPS.flat(), size: 3 }, 'uColour[0]': { list: colours, size: 3 } };
    sim.run(k.spots, k.light, all); sim.run(k.haze, k.smoke, { uSpots: k.light, uSize }); k.finish.run(k.look, { ...all, uPage: tex, uSpots: k.light, uHaze: k.smoke, uClock: clock }, { page: tex, from: H });
    return !still && calm < REST || !!hand || away > 0.004;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const onBall = (e) => { const r = canvas.getBoundingClientRect(); return Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - MID) < R + 14; };
canvas.addEventListener('pointerdown', (e) => { if (!onBall(e)) return; hand = { id: e.pointerId, x: e.clientX, t: performance.now() }; pace = 0; wake(); });
addEventListener('pointermove', (e) => { if (hand?.id !== e.pointerId) return; const now = performance.now(), by = (e.clientX - hand.x) / R, dt = Math.max(0.004, (now - hand.t) / 1000); turn += by; pace = pace * 0.6 + Math.max(-9, Math.min(9, by / dt)) * 0.4; Object.assign(hand, { x: e.clientX, t: now }); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (hand?.id !== e.pointerId) return; if (performance.now() - hand.t > 120) pace = 0; hand = null; wake(); });
dragDraws(canvas, () => !!hand);
fitType($('words'), { most: 92, least: 40, room: () => 164, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the curtain, so the end is hidden.' : ''; } });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); set = (set + 1) % SETS.length; wake(); });
// #endregion hand
window.__hall = { get frames() { return scene.frames; }, get turn() { return turn; }, get pace() { return pace; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The mirrors are all about the same size', expect: 'pass', why: "Go through the page's rows of mirrors in plain script and work out how wide the mirrors are in each one, compared with how tall they are",
    run: async () => { let all = 0, least = 9, most = 0; for (let r = 0; r < ROWS; r++) { const at = (r + 0.5) / ROWS - 0.5, round = Math.cos(at * Math.PI), n = Math.max(Math.floor(round * ROWS * 2), 3), w = round * 2 * Math.PI / n / (Math.PI / ROWS); all += n; if (r > 0 && r < ROWS - 1) { least = Math.min(least, w); most = Math.max(most, w); } } return need(least > 0.85 && most < 1.3, `${all} mirrors in ${ROWS} rows. They're ${least.toFixed(2)} to ${most.toFixed(2)} times as wide as they're tall, leaving out the two ends.`); } },
  { name: 'Typing changes what the mirrors see', expect: 'pass', why: 'Type into a heading in a drawn form and see if the next paint event names the form, because that is when the picture gets sent to the GPU again',
    run: async () => { const f = await drawn('<form drawable style="margin:0;width:240px;height:80px"><h2 style="margin:0">Dance</h2></form>', 240, 80); await tick(); const got = await namedBy(f, () => { f.el.querySelector('h2').firstChild.data = 'Dancing'; }); return need(got?.[0] === f.el, 'The edit raised a paint event for the form.'); } },
];
runTests($('tests'), supported ? tests : []);
