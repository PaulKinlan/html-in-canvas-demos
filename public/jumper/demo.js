// A Christmas jumper knitted from a live form. Every stitch takes its colour from the form's picture at its own
// middle, so the words and controls are knitted in a second colour, between bands of reindeer and snowflakes.
// Pull the wool sideways and the stitches stretch. The form under it still works.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('jumper'), page = $('page'), size = $('size');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region motifs
// The Fair Isle motifs, one character a stitch. They're turned into one whole number a row for the shader.
const DEER = [
  '1.1.............',
  '.1..............',
  '.11.............',
  '..11............',
  '..111111111111..',
  '...11111111111.1',
  '...1111111111...',
  '...11......11...',
  '...1.1....1.1...',
  '...1.1....1.1...',
  '..11.11..11.11..',
];
const FLAKE = [
  '....1....',
  '.1..1..1.',
  '..1.1.1..',
  '...111...',
  '111111111',
  '...111...',
  '..1.1.1..',
  '.1..1..1.',
  '....1....',
];
const rows = (art) => art.map((r) => [...r].reduce((n, ch, i) => n | (ch === '1' ? 1 << i : 0), 0) >>> 0);
const glsl = (name, art) => `const uint ${name}[${art.length}] = uint[](${rows(art).map((n) => `${n}u`).join(', ')});`;
// #endregion motifs

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;

// #region knit
const KNIT = COMMON + `
${glsl('DEER', DEER)}
${glsl('FLAKE', FLAKE)}
uniform sampler2D uPage; uniform vec2 uSize, uGrab, uPull; uniform vec3 uBase; uniform float uStitch;
const vec3 CREAM = vec3(0.93, 0.87, 0.74), GREEN = vec3(0.10, 0.38, 0.22), GOLD = vec3(0.86, 0.62, 0.20);
/** The yarn for a picture colour: the jumper's own colour where there's nothing, otherwise the nearest of three. */
vec3 yarn(vec4 t) {
  if (t.a < 0.45) return uBase; vec3 c = t.rgb / max(t.a, 0.01), best = CREAM; float d = distance(c, CREAM);
  if (distance(c, GREEN) < d) { d = distance(c, GREEN); best = GREEN; } if (distance(c, GOLD) < d) best = GOLD; return best;
}
/** Fair Isle bands: -1 for none, 0 for the jumper's colour, 1 for cream, 2 for green. row counts up from the band's top. */
int band(int col, int row) {
  if (row < 0 || row > 18) return -1;
  if (row == 0 || row == 18) return 2; if (row == 1 || row == 17) return 0;
  if (row == 2 || row == 16) return (col % 4 == 0 || (col + 2) % 4 == 0 && row == 2) ? 1 : 0;
  int r = row - 4; if (r < 0 || r > 10) return 0;
  int k = col % 28; if (k < 16) return int((DEER[r] >> uint(k)) & 1u); k -= 18; if (k >= 0 && k < 9 && r >= 1 && r <= 9) return int((FLAKE[r - 1] >> uint(k)) & 1u); return 0;
}
/** One leg of a knit V: how much of this point it covers, how far across it the point is, and its twist. */
vec3 leg(vec2 d, float tilt) {
  float c = cos(tilt), s = sin(tilt); vec2 r = vec2(c * d.x - s * d.y, s * d.x + c * d.y); vec2 e = r / vec2(0.25, 0.62);
  float k = length(e); return vec3(smoothstep(1.0, 0.82, k), k, r.x * 9.0 + r.y * 5.5);
}
void main() {
  vec2 p = vUv * uSize;
  // Pulling the wool: stitches near where you grabbed are carried along with your finger, less further away.
  vec2 g = p - uGrab - uPull; vec2 q = p - uPull * exp(-dot(g, g) / (2.0 * 75.0 * 75.0));
  vec2 st = vec2(uStitch, uStitch * 0.9), cf = q / st; ivec2 cell = ivec2(floor(cf)); vec2 f = fract(cf);
  // The colour of this stitch: a band, the ribbing, or the form's picture at the middle of the stitch.
  int rows = int(uSize.y / st.y), b = band(cell.x, cell.y - 3); if (b < 0) b = band(cell.x, cell.y - (rows - 31));
  vec3 col = b == 1 ? CREAM : b == 2 ? GREEN : b == 0 ? uBase : yarn(texture(uPage, (vec2(cell) + 0.5) * st / uSize));
  bool rib = cell.y >= rows - 9; if (rib) col = uBase * 0.92;
  // A V of two legs, leaning in. Each leg is also drawn into the row below, because a knit stitch hangs over it.
  vec3 c = col * 0.28; float lit = 0.0;
  for (int i = 0; i < 2; i++) {
    float dy = float(i); vec3 a = leg(f - vec2(0.29, 0.45 + dy), 0.45), z = leg(f - vec2(0.71, 0.45 + dy), -0.45);
    vec3 here = i == 0 ? col : (rib ? uBase * 0.92 : b == -1 ? yarn(texture(uPage, (vec2(cell) + vec2(0.5, -0.5)) * st / uSize)) : col);
    for (int j = 0; j < 2; j++) { vec3 l = j == 0 ? a : z; if (l.x <= 0.0) continue; float shade = (1.0 - 0.55 * l.y * l.y) * (0.86 + 0.14 * sin(l.z + hash(vec2(cell) + float(j)) * 6.0)); c = mix(c, here * (0.55 + 0.6 * shade), l.x); lit = max(lit, l.x); }
  }
  if (rib) { float r = abs(fract(q.x / (uStitch * 1.6)) - 0.5); c = mix(c, uBase * 0.45, smoothstep(0.38, 0.5, r)); }
  // Fuzz: a little of each yarn's colour in the gaps, and fibres sticking out.
  c += col * 0.10 * noise(p * 1.7) * (1.0 - lit) + vec3(0.04) * step(0.97, hash(floor(p * 1.5)));
  outColor = vec4(c, 1);
}`;
// #endregion knit

// #region run
let calm = 0, grab = [0, 0], pull = [0, 0], held = null, spring = [0, 0];
const base = () => ({ red: [0.62, 0.07, 0.09], green: [0.08, 0.30, 0.17], navy: [0.08, 0.13, 0.32] })[page.querySelector('input[name=colour]:checked').value];
const scene = pageScene(canvas, page, {
  name: 'jumper', status: $('status'),
  setup({ sim }) { const k = { pKnit: sim.program(KNIT) }; k.free = () => sim.gl.deleteProgram(k.pKnit.p); return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    calm += dt;
    // Let go and the wool springs back, with a little wobble.
    if (!held) { for (const i of [0, 1]) { spring[i] += (-pull[i] * 140 - spring[i] * 9) * dt; pull[i] += spring[i] * dt; } if (reduced.matches) pull = [0, 0]; }
    sim.run(k.pKnit, null, { uPage: tex, uSize: [W, H], uGrab: grab, uPull: pull, uBase: base(), uStitch: size.valueAsNumber });
    return !!held || Math.hypot(...pull) > 0.05 || Math.hypot(...spring) > 0.05;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, input, h2, fieldset')) return; held = at(e); grab = held; pull = [0, 0]; spring = [0, 0]; wake(); });
addEventListener('pointermove', (e) => { if (!held) return; const [x, y] = at(e), k = (v) => 60 * Math.tanh(v / 80); pull = [k(x - held[0]), k(y - held[1])]; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (held) { held = null; wake(); } });
page.addEventListener('input', wake);
// #endregion hand
window.__jumper = { get frames() { return scene.frames; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A stitch can take its colour from the middle of its cell', expect: 'pass', why: 'Draw cream text with nothing behind it, sample the picture at the middle of every 6 by 5.4 pixel stitch, and count how many stitches are cream',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:80px;color:#eddcbd;font:800 56px/80px system-ui">Noel</div>', 240, 80), { data, width } = pixels(f), k = f.cv.width / 240; let cream = 0, all = 0; for (let y = 2.7; y < 80; y += 5.4) for (let x = 3; x < 240; x += 6) { all++; if (data[(Math.floor(y * k) * width + Math.floor(x * k)) * 4 + 3] > 115) cream++; } return need(cream > 20 && cream < all / 2, `${cream} of ${all} stitches are knitted in cream, the rest in the jumper's colour.`); } },
  { name: 'The motifs are the size the shader expects', expect: 'pass', why: 'In plain script: every row of the reindeer is 16 stitches and every row of the snowflake 9, and both fit in a whole number',
    run: async () => { const ok = DEER.every((r) => r.length === 16) && FLAKE.every((r) => r.length === 9) && rows(DEER).every((n) => n < 2 ** 32); return need(ok, `Reindeer ${DEER[0].length} by ${DEER.length}, snowflake ${FLAKE[0].length} by ${FLAKE.length}, ${rows(DEER).length + rows(FLAKE).length} rows.`); } },
  { name: 'Typing raises one paint event for the form', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Noel</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Noel Noel'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
