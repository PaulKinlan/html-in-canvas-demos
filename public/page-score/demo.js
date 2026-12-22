// A page read as music. The page is strung with 30 strings, low ones at the bottom. A playhead crosses
// it, and where it meets ink that wasn't there a moment ago, that string is plucked. The strings are
// drawn by bending the page itself, so a line of text shakes when its note sounds.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('score'), card = $('card'), play = $('play'), tempo = $('tempo');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ROWS = 30, COLS = 48;                       // strings, and steps in one crossing

// #region ink
// The page brought down to one number for each string at each step: how much ink is there.
const INK = `
uniform sampler2D uPage; uniform vec2 uGrid;
void main() { float a = 0.0; for (int y = 0; y < 6; y++) for (int x = 0; x < 6; x++) a += texture(uPage, vUv + (vec2(x, y) - 2.5) / 6.0 / uGrid).a; outColor = vec4(vec3(min(1.0, a / 36.0 * 1.6)), 1.0); }`;
let ink = new Uint8Array(ROWS * COLS), stale = true;
/** Up to `most` strings to pluck at a step: the ones where ink begins, strongest first, spread apart. */
export function notes(grid, col, most = 4) {
  const found = [];
  for (let r = 0; r < ROWS; r++) {
    const now = grid[r * COLS + col], before = grid[r * COLS + (col + COLS - 1) % COLS];
    if (now > 44 && now - before > 26) found.push({ r, v: (now - before) / 255 });
  }
  found.sort((a, b) => b.v - a.v);
  const kept = [];
  for (const n of found) if (kept.length < most && kept.every((k) => Math.abs(k.r - n.r) > 1)) kept.push(n);
  return kept;
}
// #endregion ink

// #region sound
const SCALES = { dusk: [0, 3, 5, 7, 10], morning: [0, 2, 4, 7, 9], far: [0, 2, 3, 7, 8] };
let audio = null, out = null;
const pitch = (row) => { const s = SCALES[card.elements.scale.value], i = ROWS - 1 - row; return 73.42 * 2 ** (Math.floor(i / 5) + s[i % 5] / 12); };
function wake() {
  if (audio) return audio.resume();
  audio = new AudioContext();
  const squash = audio.createDynamicsCompressor(), room = audio.createConvolver(), wet = audio.createGain();
  // The room: three seconds of noise that dies away and gets duller.
  const n = audio.sampleRate * 3, tail = audio.createBuffer(2, n, audio.sampleRate);
  for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const t = i / n; y += (Math.random() * 2 - 1 - y) * (0.75 - 0.62 * t); d[i] = y * (1 - t) ** 3.2; } }
  room.buffer = tail; wet.gain.value = 0.5; squash.threshold.value = -20;
  out = audio.createGain(); out.gain.value = 0.5;
  out.connect(squash); out.connect(room).connect(wet).connect(squash); squash.connect(audio.destination);
}
function pluck(row, v, x) {
  power[row] = Math.min(1.5, power[row] + 0.35 + v); where[row] = x; since[row] = time;
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime, f = pitch(row), long = 0.7 + 1.9 * (row / ROWS), pan = audio.createStereoPanner(), env = audio.createGain();
  pan.pan.value = x * 1.5 - 0.75;
  env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.05 + 0.14 * v, t + 0.005); env.gain.exponentialRampToValueAtTime(0.0004, t + long);
  for (const [k, g] of [[1, 1], [2.001, 0.32], [3.01, 0.12]]) { const o = audio.createOscillator(), a = audio.createGain(); o.frequency.value = f * k; a.gain.value = g; o.connect(a).connect(env); o.start(t); o.stop(t + long + 0.05); }
  env.connect(pan).connect(out);
}
// #endregion sound

// #region strings
const STRINGS = `
uniform vec2 uSize; uniform float uTime, uRows, uPart; uniform float uPower[30], uWhere[30], uSince[30];
vec3 hue(float t) { return 0.56 + 0.44 * cos(6.2831853 * (t * 0.86 + vec3(0.02, 0.36, 0.70))); }
void main() {
  vec2 p = vUv * uSize; float gap = uSize.y / uRows, shift = 0.0; vec3 air = vec3(0), lit = vec3(0);
  int mid = int(vUv.y * uRows);
  for (int i = max(0, mid - 2); i <= min(int(uRows) - 1, mid + 2); i++) {
    float y = (float(i) + 0.5) * gap, d = (p.y - y) / gap, a = uPower[i], age = uTime - uSince[i];
    vec3 c = hue(float(i) / uRows);
    if (a == 0.0) { air += c * 0.15 * smoothstep(1.1, 0.0, abs(p.y - y)); continue; }     // a string at rest
    // A pluck starts as a kink where it happened and runs out to both ends of the string.
    float run = 1.0 - smoothstep(0.0, 70.0, abs(p.x - uWhere[i] * uSize.x) - age * 900.0);
    float shape = sin(vUv.x * 3.14159) * 0.55 + sin(vUv.x * 3.14159 * (3.0 + float(i % 3))) * 0.5;
    float wave = a * shape * run * sin(age * (34.0 + float(int(uRows) - i) * 1.7));
    float hold = exp(-d * d * 1.5);
    shift += wave * hold * gap * 0.85;
    float line = abs(p.y - y - wave * gap * 0.85);
    air += c * (0.15 * smoothstep(1.1, 0.0, line) + a * run * (1.5 * smoothstep(1.9, 0.0, line) + 0.42 * exp(-line * line / (gap * gap * 0.5))));
    lit += c * a * run * hold;
    float ring = length(p - vec2(uWhere[i] * uSize.x, y)); air += c * exp(-age * 5.0) * a * smoothstep(5.0, 0.0, abs(ring - age * 170.0)) * 1.3;
  }
  outColor = uPart < 0.5 ? vec4(air, shift) : vec4(lit, 1);
}`;
// The strings above are worked out on small targets, because they're soft. Only the words need every pixel.
const LOOK = `
uniform sampler2D uPage, uAir, uLit; uniform vec2 uSize; uniform float uHead, uOn;
vec3 hue(float t) { return 0.56 + 0.44 * cos(6.2831853 * (t * 0.86 + vec3(0.02, 0.36, 0.70))); }
void main() {
  vec2 p = vUv * uSize; vec4 s = texture(uAir, vUv); vec3 lit = texture(uLit, vUv).rgb;
  vec2 at = vec2(vUv.x, vUv.y - s.a / uSize.y);
  vec4 t = texture(uPage, at);
  float loud = length(lit), split = loud * 1.1 / uSize.y;
  if (loud > 0.01) { t.r = mix(t.r, texture(uPage, at + vec2(0, split)).r, 0.6); t.b = mix(t.b, texture(uPage, at - vec2(0, split)).b, 0.6); }
  vec3 col = mix(vec3(0.030, 0.032, 0.058), vec3(0.060, 0.034, 0.072), vUv.y);
  float x = p.x - uHead * uSize.x;
  float beam = uOn * (exp(-abs(x) * 0.9) * 0.9 + (x < 0.0 ? exp(x / 60.0) * 0.17 : 0.0));
  col += s.rgb + vec3(0.62, 0.7, 1.0) * beam * 0.55;
  // At rest the words are tinted by the string they sit on, from the high notes to the low.
  col = 1.0 - exp(-col * 1.5);
  vec3 word = t.rgb * mix(vec3(1), hue(vUv.y) * 1.15, 0.52) * (0.95 + 0.4 * beam) + (lit * 0.6 + vec3(0.35) * min(1.0, loud) + beam * 0.4) * t.a;
  outColor = vec4(col * (1.0 - t.a) + word, 1);
}`;
const power = new Float32Array(ROWS), where = new Float32Array(ROWS).fill(0.5), since = new Float32Array(ROWS).fill(-99);
let time = 0, head = 0, playing = false, col = -1, count = 0;
const scene = pageScene(canvas, card, {
  name: 'page-score', status: $('status'), onPlain: () => { play.disabled = true; },
  setup({ sim, W, H, w, h }) {
    const half = w > W * 1.6 ? 2 : 1;
    const k = { ink: sim.program(INK), look: sim.program(LOOK), strings: sim.program(STRINGS), air: sim.target(Math.round(w / half), Math.round(h / half), 'rgba16f'), lit: sim.target(Math.round(W / 2), Math.round(H / 2), 'rgba16f'), small: sim.target(COLS, ROWS, 'rgba8', 'nearest') };
    k.free = () => { sim.free(k.small, k.air, k.lit); for (const p of [k.ink, k.look, k.strings]) sim.gl.deleteProgram(p.p); };
    stale = true;
    return k;
  },
  frame({ sim, kit: k, page, dt, W, H }) {
    time += dt;
    if (stale && playing) {                         // read the page's ink once for each edit
      stale = false;
      sim.run(k.ink, k.small, { uPage: page, uGrid: [COLS, ROWS] });
      const px = sim.read(k.small);
      ink = ink.map((_, i) => px[i * 4]);
    }
    if (playing) {
      head += dt * Number(tempo.value) / 60 * 4 / COLS;     // four steps to a beat
      for (let now = Math.floor(head * COLS); col < now; ) {
        col++;
        if (now - col < 3) for (const n of notes(ink, col % COLS)) { pluck(n.r, n.v, (col % COLS + 0.5) / COLS); count++; }
      }
    }
    let loud = 0;
    for (let i = 0; i < ROWS; i++) { power[i] *= Math.exp(-dt * (1.0 + 1.1 * (1 - i / ROWS))); if (power[i] < 0.004) power[i] = 0; loud = Math.max(loud, power[i]); }
    const still = reduced.matches ? power.map((v) => v * 0.12) : power;
    const now = { uSize: [W, H], uTime: time, uRows: ROWS, 'uPower[0]': { list: still, size: 1 }, 'uWhere[0]': { list: where, size: 1 }, 'uSince[0]': { list: since, size: 1 } };
    sim.run(k.strings, k.air, { ...now, uPart: 0 });
    sim.run(k.strings, k.lit, { ...now, uPart: 1 });
    sim.run(k.look, null, { uPage: page, uAir: k.air, uLit: k.lit, uSize: [W, H], uHead: head % 1, uOn: playing ? 1 : 0 });
    return playing || loud > 0;
  },
});
// #endregion strings

// #region input
card.addEventListener('submit', (e) => {
  e.preventDefault();
  playing = !playing;
  play.textContent = playing ? 'Stop' : 'Play this page';
  if (playing) { wake(); stale = true; col = Math.floor(head * COLS) - 1; }
  scene.wake();
});
for (const t of ['input', 'change']) card.addEventListener(t, () => { stale = true; scene.wake(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) play.click(); });
new IntersectionObserver(([e]) => { if (!e.isIntersecting && playing) play.click(); }).observe(canvas);
// A finger drawn across the strings plucks each one it crosses.
let lastRow = null;
const row = (e) => { const r = canvas.getBoundingClientRect(); return { r: Math.min(ROWS - 1, Math.max(0, Math.floor((e.clientY - r.top) / r.height * ROWS))), x: (e.clientX - r.left) / r.width }; };
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('button, label, input, [contenteditable]')) return;
  canvas.setPointerCapture(e.pointerId);
  wake(); const n = row(e); lastRow = n.r; pluck(n.r, 0.7, n.x); scene.wake();
});
canvas.addEventListener('pointermove', (e) => {
  if (lastRow === null) return;
  const n = row(e), d = Math.sign(n.r - lastRow);
  while (lastRow !== n.r) { lastRow += d; pluck(lastRow, 0.5, n.x); }
  scene.wake();
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { lastRow = null; });
// #endregion input
window.__score = { scene, get count() { return count; }, get ink() { return ink; }, get playing() { return playing; }, power, notes };

// ---------------------------------------------------------------- live checks
const grid = (f) => { const { data, width, height } = pixels(f), g = new Uint8Array(ROWS * COLS), n = new Uint32Array(ROWS * COLS); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = Math.floor(y / height * ROWS) * COLS + Math.floor(x / width * COLS); g[i] = Math.min(255, g[i] + data[(y * width + x) * 4 + 3] / 32 * 1.6); n[i]++; } return g; };
const LINE = (t) => `<p drawable style="margin:0;width:384px;height:240px;color:#fff;font:700 30px/60px system-ui;box-sizing:border-box;white-space:pre">${t}</p>`;
const tests = [
  { name: 'Different words give different notes', expect: 'pass', why: 'Draw two lines of text, bring each down to 48 steps by 30 strings and compare the notes found',
    run: async () => {
      const tune = async (t) => { const g = grid(await drawn(LINE(t), 384, 240)); return Array.from({ length: COLS }, (_, c) => notes(g, c).map((n) => n.r).join('.')).join(' '); };
      const a = await tune('say it again'), b = await tune('hold it there'), n = (s) => s.split(/[ .]/).filter(Boolean).length;
      return need(n(a) > 4 && n(b) > 4 && a !== b, `"say it again" has ${n(a)} notes and "hold it there" has ${n(b)}, and the tunes differ.`);
    } },
  { name: 'A lower line gives lower strings', expect: 'pass', why: 'Draw the same word on the first and on the third line and compare the average string',
    run: async () => {
      const mean = async (t) => { const g = grid(await drawn(LINE(t), 384, 240)), all = []; for (let c = 0; c < COLS; c++) all.push(...notes(g, c).map((n) => n.r)); return all.reduce((s, r) => s + r, 0) / all.length; };
      const a = await mean('slowly'), b = await mean('\n\nslowly');
      return need(b > a + 8, `Average string ${a.toFixed(1)} on the first line and ${b.toFixed(1)} on the third (0 is the highest note).`);
    } },
];
runTests($('tests'), supported ? tests : []);
