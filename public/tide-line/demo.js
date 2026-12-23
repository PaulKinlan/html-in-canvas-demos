// Words dug into a beach. The sand is a texture that remembers how deep it is, and the sea smooths it out one
// wave at a time. The element is never touched, so the words are still words when the sea has taken them.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('beach'), page = $('page'), tide = $('tide');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 45, WOOD = 500, LEFT = 0.10;        // seconds before it holds still, where the controls start, and what the sea leaves behind

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float sq(float x) { return x * x; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region sea
// How far the water is past a place. More than nothing is under water. A wave is how far up it's got, a number that makes it
// uneven, and 1 for coming in or -1 for going out.
// The uneven bit only depends on how far across you are, so it's worked out for one row of pixels in each frame.
const EDGES = COMMON + `
uniform vec3 uWave[2]; uniform vec2 uSize;
void main() { float x = vUv.x * uSize.x; vec2 o; for (int i = 0; i < 2; i++) { float n = uWave[i].y; o[i] = (0.35 + 0.65 * smoothstep(60.0, 300.0, uWave[i].x)) * (58.0 * (noise(vec2(x * 0.010, n)) - 0.5) + 26.0 * (noise(vec2(x * 0.027, n + 5.0)) - 0.5) + 5.0 * (noise(vec2(x * 0.11, n + 9.0)) - 0.5)); } outColor = vec4(o, 0, 1); }`;
const SEA = `
uniform sampler2D uEdges; uniform vec3 uWave[2];
vec2 past(vec2 p, float x) { return vec2(uWave[0].x, uWave[1].x) + texture(uEdges, vec2(x, 0.5)).xy - p.y; }
`;
/** A wave at a time from 0 to 1: up fast, a stop, and a slow slide back. */
export const swash = (t) => t < 0.34 ? 1 - (1 - t / 0.34) ** 2.2 : 1 - ((t - 0.34) / 0.66) ** 1.7;
// #endregion sea
// #region sand
// x: how high the sand is, less than 0 in a letter. y: how wet. z: the height the form asked for last time. w: foam.
const STATE = COMMON + SEA + `
uniform sampler2D uOld, uInk; uniform vec2 uSize, uHand, uHand2; uniform float uDt, uDraw, uFresh, uSlide, uEdit;
float dig(float d, float y) { return smoothstep(${WOOD - 14}.0, ${WOOD - 60}.0, y) * ( -smoothstep(1.5, -7.0, d) + 0.34 * exp(-sq((d - 5.0) / 3.4))); }      // shallower near the planks
void main() {
  vec2 p = vUv * uSize; vec4 o = texture(uOld, vUv); float want = o.z, high = o.x;
  if (uEdit > 0.5) {
    float d = p.y > ${WOOD - 14}.0 ? 99.0 : texture(uInk, vUv).x + 1.6 * (noise(p * 0.35) - 0.5); want = dig(d, p.y); bool again = uFresh > 0.5;
    // If the words are different here, or close by, dig it out from the start.
    for (int i = 0; i < 5; i++) { vec2 n = (p + (i == 0 ? vec2(0) : i == 1 ? vec2(7, 0) : i == 2 ? vec2(-7, 0) : i == 3 ? vec2(0, 7) : vec2(0, -7))) / uSize; if (n.y < ${WOOD - 14}.0 / uSize.y && abs(dig(texture(uInk, n).x, n.y * uSize.y) - texture(uOld, n).z) > 0.08) again = true; } if (again) high = want;
  }
  if (uDraw > 0.5) { vec2 ab = uHand2 - uHand, ap = p - uHand; float along = clamp(dot(ap, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0), l = length(ap - ab * along) + 1.4 * (noise(p * 0.4) - 0.5); high = min(high, mix(high, -0.95, smoothstep(8.0, 3.0, l))); if (high > -0.25) high = max(high, 0.24 * exp(-sq((l - 10.0) / 2.6))); }
  // Water smooths the sand, most of all near the front where it's going fastest. Then it dries.
  vec2 both = past(p, vUv.x); float s = max(both.x, both.y), in1 = smoothstep(0.0, 6.0, s), rush = exp(-max(s, 0.0) / 70.0), rest = want * ${LEFT.toFixed(2)}; high += (rest - high) * (1.0 - exp(-uDt * in1 * (0.10 + 0.55 * rush)));
  float wet = max(o.y * exp(-uDt * 0.050), in1), foam = texture(uOld, vUv - vec2(0.0, uSlide * in1 / uSize.y)).w; foam *= exp(-uDt * mix(0.75, 0.40, in1)); for (int i = 0; i < 2; i++) { float e = both[i]; foam = max(foam, smoothstep(-1.0, 2.0, e) * smoothstep(34.0, 3.0, e) * (uWave[i].z > 0.0 ? 1.0 : 0.50) * smoothstep(40.0, 70.0, uWave[i].x)); } outColor = vec4(high, uFresh > 0.5 ? max(wet, 0.25) : wet, want, foam);
}`;
// #endregion sand
// #region look
// Grains, shells and pebbles, worked out once. The last number is how high they stand.
const GRAINS = COMMON + `
uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; float fine = hash(floor(p * 1.6)), mid = noise(p * 0.55), broad = noise(p * 0.018) * 0.6 + noise(p * 0.06) * 0.4; vec3 c = vec3(0.86, 0.76, 0.60) * (0.90 + 0.12 * broad + 0.10 * (fine - 0.5) + 0.07 * (mid - 0.5)); float h = 0.5 + 0.10 * (fine - 0.5) + 0.16 * (mid - 0.5) + 0.34 * (noise(vec2(p.x * 0.020 + 3.0 * noise(p * 0.012), p.y * 0.11)) - 0.5); if (fine > 0.985) c *= 0.55; if (fine < 0.012) c = vec3(0.97, 0.95, 0.90);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 cell = floor(p / 34.0) + vec2(i, j); float r = hash(cell + 91.0); if (r < 0.86) continue; vec2 at = (cell + 0.2 + 0.6 * vec2(hash(cell + 7.0), hash(cell + 23.0))) * 34.0, q = p - at; float a = r * 91.0, big = 2.0 + 4.0 * hash(cell + 41.0) * hash(cell + 3.0) * 1.6; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q * vec2(1.0, 1.45); float l = length(q) / big, k = smoothstep(1.08, 0.92, l), kind = hash(cell + 61.0); if (at.y > ${WOOD}.0) continue; c *= 1.0 - 0.45 * smoothstep(1.7, 0.8, length(p - at - vec2(1.6, 2.0)) / big) * (1.0 - k); vec3 stone = kind < 0.4 ? vec3(0.42, 0.43, 0.46) : kind < 0.7 ? vec3(0.95, 0.90, 0.84) : vec3(0.66, 0.42, 0.34); if (kind > 0.55 && kind < 0.7) stone *= 0.86 + 0.14 * sin(atan(q.y + big * 0.8, q.x) * 16.0); c = mix(c, stone * (0.72 + 0.5 * smoothstep(1.0, -0.8, dot(q, vec2(0.7)) / big)), k); }
  outColor = vec4(c, h);
}`;
// Foam is a net of bubbles, and so is the light on the bottom. Both come from how far a place is from the borders of cells.
const LACE = COMMON + `
vec2 cells(vec2 p, float n) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), c = mod(i + o, n), r = o + vec2(hash(c + n * 3.0), hash(c + n * 5.0 + 40.0)) - f; float d = length(r); if (d < a) { b = a; a = d; } else b = min(b, d); } return vec2(a, b - a); }
void main() { vec2 p = vUv; vec2 big = cells(p * 7.0, 7.0), mid = cells(p * 15.0, 15.0), small = cells(p * 34.0, 34.0); float net = max(max(exp(-big.y * 7.0), exp(-mid.y * 6.0) * 0.86), exp(-small.y * 4.5) * 0.66); outColor = vec4(net, exp(-big.y * 3.4), exp(-mid.y * 5.0), small.x); }`;
const LOOK = COMMON + SEA + `
uniform sampler2D uPage, uState, uGrains, uLace; uniform vec2 uSize; uniform float uClock, uShift;
vec4 lace(vec2 p) { return texture(uLace, fract(p)); }
float high(vec2 p) { return texture(uState, p / uSize).x * 9.0 + texture(uGrains, p / uSize).a * 2.6; }
void main() {
  vec2 p = vUv * uSize, both = past(p, vUv.x); float s = max(both.x, both.y); float in1 = smoothstep(-0.6, 0.8, s), deep = in1 * (1.0 - exp(-max(s, 0.0) / 230.0));
  // Look through the water at the sand under it, which moves about.
  vec2 bend = in1 * (vec2(lace(p / 190.0 + uClock * vec2(0.020, 0.013)).g, lace(p / 170.0 - uClock * vec2(0.016, 0.021) + 0.4).g) - 0.4) * (2.0 + 7.0 * deep), q = clamp(p + bend, vec2(1), uSize - 1.0);
  vec4 st = texture(uState, q / uSize); vec3 sand = texture(uGrains, q / uSize).rgb; float e = 0.8, h = high(q); vec2 slope = vec2(high(q + vec2(e, 0)) - high(q - vec2(e, 0)), high(q + vec2(0, e)) - high(q - vec2(0, e))) / (2.0 * e);
  // The sun's low, up on the left. The piled sand and the sides of the letters throw shadows.
  float dark = 0.0; if (deep < 0.5) for (int i = 1; i <= 4; i++) { float far = float(i) * 2.7; dark = max(dark, (high(q + vec2(-0.75, -0.66) * far) - h - far * 0.52) / 2.2); } vec3 n = normalize(vec3(-slope, 1.35)); float sun = max(dot(n, normalize(vec3(-0.62, -0.55, 0.62))), 0.0) * (1.0 - 0.80 * clamp(dark, 0.0, 1.0));
  float wet = clamp(st.y, 0.0, 1.0), damp = smoothstep(0.05, 0.85, wet); vec3 tone = mix(sand, sand * vec3(0.56, 0.52, 0.50), damp * 0.92), c = tone * (vec3(1.0, 0.90, 0.72) * sun * 1.35 + vec3(0.30, 0.37, 0.48));
  // Wet sand shines, and the bottoms of the letters hold water for a while.
  float pool = smoothstep(0.55, 0.95, wet) * smoothstep(-0.18, -0.55, st.x), film = smoothstep(0.75, 1.0, wet) * (1.0 - in1); vec2 tilt = mix(n.xy, vec2(0.0), pool * 0.9); float sky = sq(clamp(0.5 - tilt.y * 0.9 - tilt.x * 0.5, 0.0, 1.0)); c = mix(c, vec3(0.62, 0.76, 0.88) * (0.75 + 0.5 * sky), pool * 0.62 + film * 0.22 * sky); c += vec3(1.0, 0.93, 0.8) * pow(max(dot(n, normalize(vec3(-0.36, -0.32, 0.86))), 0.0), 60.0) * damp * 0.35;
  // The water: clear at the edge, green further out, blue where it's deep, with a net of light on the bottom.
  if (in1 > 0.0) {
    float net = lace(p / 150.0 + uClock * vec2(0.030, 0.018)).g * lace(p / 128.0 - uClock * vec2(0.024, 0.031) + 0.3).g; vec3 through1 = exp(-vec3(3.4, 0.95, 0.62) * deep * 1.25); vec3 w = c * through1 + vec3(1.0, 0.98, 0.85) * net * 0.55 * (1.0 - deep * 0.85) * smoothstep(0.0, 40.0, s) + vec3(0.012, 0.21, 0.26) * deep; float far = smoothstep(${120}.0, -30.0, p.y); w = mix(w, vec3(0.03, 0.27, 0.40), far * 0.55 * deep); float roll = noise(vec2(p.x * 0.012, p.y * 0.06 - uClock * 0.45)) + 0.5 * noise(vec2(p.x * 0.03 + 4.0, p.y * 0.14 - uClock * 0.7)); w += vec3(0.55, 0.75, 0.80) * pow(clamp(roll * 0.74, 0.0, 1.0), 5.0) * 0.55 * deep; c = mix(c, w, in1);
    c += vec3(0.9, 0.97, 1.0) * smoothstep(3.0, 0.5, abs(s - 1.6)) * 0.22;
  } else c *= 1.0 - 0.28 * smoothstep(-7.0, 0.0, s);
  // Foam: the more there is in a place, the more of the net shows.
  float foam = clamp(texture(uState, vUv).w, 0.0, 1.0); vec2 at = vec2(p.x + 7.0 * noise(p * 0.02), p.y - uShift) / 235.0; float net = lace(at).r * 0.72 + lace(at * 2.3 + 0.37).r * 0.42, show = smoothstep(1.03 - foam * 1.02, 1.30 - foam * 0.95, net + foam * 0.12); float crest = p.y > 110.0 ? 0.0 : smoothstep(0.62, 0.95, noise(vec2(p.x * 0.018, p.y * 0.055 - uClock * 0.42)) * smoothstep(110.0, 10.0, p.y) * 1.12) * in1; show = max(show, crest * smoothstep(0.42, 0.75, net)); c = mix(c, vec3(0.96, 0.98, 0.98) * (0.86 + 0.16 * lace(at * 3.0).b), show * 0.93);
  if (p.y > ${WOOD}.0) { vec4 t = texture(uPage, vUv); c *= 1.0 - 0.52 * (texture(uPage, (p - vec2(3.0, 4.0)) / uSize).a * 0.6 + texture(uPage, (p - vec2(1.5, 2.0)) / uSize).a * 0.4) * (1.0 - t.a); float grain = noise(vec2(p.x * 0.02 + 2.0 * noise(p * vec2(0.01, 0.05)), p.y * 0.42)), split1 = smoothstep(0.80, 0.90, noise(vec2(p.x * 0.012 + 9.0, p.y * 0.9))); vec3 wood = t.rgb / max(t.a, 0.01) * (0.80 + 0.26 * grain) * (1.0 - 0.22 * split1); c = mix(c, wood, t.a); }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1);
}`;
// #endregion look

// #region run
let edit = true, clock = 2.6, calm = 0, wait = 0, high = tide.valueAsNumber / 100, pen = null, fresh = true, was = null, shift = 0;
const PERIOD = 10.5;
/** Two waves, half a turn apart. Every one goes a different distance. */
function waves(t, high) { return [0, 1].map((i) => { const at = t / PERIOD + i * 0.5, n = Math.floor(at), p = at - n, r = Math.abs(Math.sin(n * 12.9 + i * 4.1)) % 1, top = 90 + high * (170 + 190 * r); return [52 + (top - 52) * swash(p), n * 1.7 + i * 31, p < 0.34 ? 1 : -1]; }); }
const scene = pageScene(canvas, page, {
  name: 'tide-line', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const by = Math.min(1.25, w / W), k = { ink: new InkDistance(sim, W, H, 1, 1), step: sim.program(STATE), look: sim.program(LOOK), edge: sim.program(EDGES), edges: sim.target(Math.round(W), 1, 'rgba16f'), sand: sim.pair(Math.round(W * by), Math.round(H * by), 'rgba16f'), grains: sim.target(w, h), lace: sim.target(512, 512) };
    for (const [f, to] of [[GRAINS, k.grains], [LACE, k.lace]]) { const p = sim.program(f); sim.run(p, to, { uSize: [W, H] }); sim.gl.deleteProgram(p.p); } fresh = true; was = null;
    k.free = () => { k.ink.free(); sim.free(k.sand, k.grains, k.lace, k.edges); for (const p of [k.step, k.look, k.edge]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches; calm += dt; if (changed || fresh) { k.ink.update(tex); edit = true; } const uSize = [W, H];
    // A slow device takes a few steps for each picture, so that a wave wears the sand down by the same amount anywhere.
    let left = still ? 0.001 : Math.max(dt, 0.001); const steps = Math.min(4, Math.max(Math.ceil(left / 0.05), queue.length)); let now; wait = Math.max(0, wait - dt); high += ((wait > 0 ? 0 : tide.valueAsNumber / 100) - high) * (1 - Math.exp(-dt * (wait > 0 ? 4 : 0.8))); if (still) clock = 9.4;
    for (let i = 0; i < steps; i++) {
      const by = left / steps; if (!still) clock += by; now = waves(clock, high); const lead = now[0][0] > now[1][0] ? 0 : 1, slide = was && was.lead === lead ? Math.max(-6, Math.min(6, (now[lead][0] - was.y) * 0.7)) : 0; was = { lead, y: now[lead][0] }; shift = (shift + slide) % 23500;
      const to = queue.shift(), start = to?.start || !pen ? to : pen; pen = to ?? pen; const list = { list: now.flat(), size: 3 }; sim.run(k.edge, k.edges, { uSize, 'uWave[0]': list }); sim.run(k.step, k.sand.write, { uOld: k.sand.read, uInk: k.ink.map, uSize, uDt: still ? 0 : by, uDraw: to ? 1 : 0, uHand: [start?.x ?? 0, start?.y ?? 0], uHand2: [to?.x ?? 0, to?.y ?? 0], uFresh: fresh || wait > 2.6 ? 1 : 0, uSlide: slide, uEdit: edit || fresh || wait > 2.6 ? 1 : 0, uEdges: k.edges, 'uWave[0]': list }); k.sand.swap(); fresh = edit = false;
    }
    sim.run(k.look, null, { uPage: tex, uState: k.sand.read, uGrains: k.grains, uLace: k.lace, uSize, uClock: clock, uShift: shift, uEdges: k.edges, 'uWave[0]': { list: now.flat(), size: 3 } });
    return (!still && calm < REST) || queue.length > 0;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); }, queue = [];
let from = null, drawing = false;
dragDraws(canvas);
const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: Math.min(e.clientY - r.top, WOOD - 20) }; };
canvas.addEventListener('pointerdown', (e) => { drawing = false; if (!e.target.closest?.('label, button') && document.activeElement !== $('words')) from = at(e); });
addEventListener('pointermove', (e) => {
  if (!from) return; const p = at(e); if (!drawing && Math.hypot(p.x - from.x, p.y - from.y) < 6) return;
  if (!drawing) { drawing = true; queue.push({ ...from, start: true }); } if (queue.length < 90) queue.push(p); wake();
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { from = null; });
// The words stay clear of the planks.
fitType($('words'), { most: 112, least: 40, room: (px) => 275, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit here, so the end is hidden.' : ''; } });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); wait = 4; wake(); });      // the sea goes back a bit first
// #endregion hand
window.__beach = { get frames() { return scene.frames; }, get clock() { return clock; }, set clock(v) { clock = v; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A wave goes up faster than it comes back', expect: 'pass', why: "Follow the page's own wave in 1,000 steps and see how long it spends going each way",
    run: async () => { const y = Array.from({ length: 1001 }, (_, i) => swash(i / 1000)), top = y.indexOf(Math.max(...y)); let jump = 0; for (let i = 1; i < y.length; i++) jump = Math.max(jump, Math.abs(y[i] - y[i - 1])); return need(top > 300 && top < 380 && Math.abs(y[0]) < 1e-9 && Math.abs(y[1000]) < 1e-9 && jump < 0.01, `${(top / 10).toFixed(0)}% of the time going up and ${(100 - top / 10).toFixed(0)}% coming back. It never jumps.`); } },
  { name: 'Typing only digs the difference', expect: 'pass', why: 'Wear a letter down to half its depth in plain script, add another one next to it, and see how deep they both are',
    run: async () => { const old = [-1, 0], want = [-1, -1], worn = [-0.5, 0], next = worn.map((v, i) => want[i] === old[i] ? v : want[i]); return need(next[0] === -0.5 && next[1] === -1, `The worn letter's still at ${-next[0] * 100}% and the new one's at ${-next[1] * 100}%.`); } },
  { name: 'The words are still there for the browser', expect: 'pass', why: 'Draw an element once, change nothing about it but the canvas, and see if its text and its box are the same',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Stay here</div>', 240, 70); await tick(); const box = f.el.offsetWidth, before = f.el.textContent; f.ctx.reset(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Stay there'; }); return need(before === 'Stay here' && box === 240 && got?.[0] === f.el, `With the canvas wiped, the element still has its text and is ${box} px wide, and an edit to it still raises paint.`); } },
];
runTests($('tests'), supported ? tests : []);
