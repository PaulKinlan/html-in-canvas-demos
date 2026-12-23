// A music box. The heading goes round a brass drum as pins, and the pins pluck a steel comb. So the tune is
// whatever the words look like. The drum can be turned by hand, and it comes round to face you when you type.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('box'), page = $('page'), words = $('words'), speed = $('speed'), wind = $('wind');
const COLS = 34, ROWS = 30, TEETH = 17, STEP = 10;           // pins across and down, teeth, and CSS pixels from one row to the next
const LONG = ROWS * STEP, R = LONG * 3 / (2 * Math.PI), MID = 270, SIDE = 20, COMB = Math.asin(-0.93) * R;   // three copies go round the drum

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float sq(float x) { return x * x; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region pins
// One pin for each place in a grid of 34 by 30, where enough of the place is ink.
const PINS = `
uniform sampler2D uPage; uniform vec2 uSize;
void main() {
  float a = 0.0; vec2 box = vec2(uSize.x - ${2 * SIDE}.0, ${LONG}.0), from = vec2(${SIDE}.0, ${MID - LONG / 2}.0);
  for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) a += texture(uPage, (from + (vUv + (vec2(x, y) - 2.0) / 5.0 / vec2(${COLS}, ${ROWS})) * box) / uSize).a;
  outColor = vec4(vec3(step(11.0, a)), 1);
}`;
let pins = new Uint8Array(COLS * ROWS), stale = true;
// #endregion pins

// #region comb
/** The teeth that get let go when `row` has just gone by: they had a pin in that row and don't in the next one. */
export function released(grid, row, most = 5) {
  const at = (r, t) => { const i = ((r % ROWS + ROWS) % ROWS) * COLS + t * 2; return grid[i] || grid[i + 1]; }, found = [];
  for (let t = 0; t < TEETH; t++) if (at(row, t) && !at(row + 1, t)) found.push(t);
  while (found.length > most) found.splice(1 + (row * 7 + found.length * 3) % (found.length - 2), 1);     // keep the lowest and the highest
  return found;
}
// #endregion comb

// #region sound
let audio = null, out = null;
const pitch = (t) => 261.63 * 2 ** (Math.floor(t / 5) + [0, 2, 4, 7, 9][t % 5] / 12);
function wakeSound() {
  if (audio) return audio.resume();
  audio = new AudioContext(); const squash = audio.createDynamicsCompressor(), room = audio.createConvolver(), wet = audio.createGain();
  const n = Math.round(audio.sampleRate * 1.6), tail = audio.createBuffer(2, n, audio.sampleRate); for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { y += (Math.random() * 2 - 1 - y) * 0.5; d[i] = y * (1 - i / n) ** 4; } }
  room.buffer = tail; wet.gain.value = 0.30; out = audio.createGain(); out.gain.value = 0.55; out.connect(squash); out.connect(room).connect(wet).connect(squash); squash.connect(audio.destination);
}
/** A tooth is a steel bar held at one end. Its second note is about 6.3 times higher and dies away at once. */
function ring(t, loud) {
  if (!audio || audio.state !== 'running') return;
  const now = audio.currentTime + 0.01, f = pitch(t), long = 2.6 - t * 0.09, pan = audio.createStereoPanner(); pan.pan.value = (t / (TEETH - 1) - 0.5) * 0.9; pan.connect(out);
  for (const [k, g, d] of [[1, 0.30, long], [2.0, 0.045, long * 0.5], [6.27, 0.055, 0.12]]) { if (f * k > 16000) continue; const o = audio.createOscillator(), e = audio.createGain(); o.frequency.value = f * k; e.gain.setValueAtTime(0, now); e.gain.linearRampToValueAtTime(g * loud, now + 0.002); e.gain.exponentialRampToValueAtTime(0.0002, now + d); o.connect(e).connect(pan); o.start(now); o.stop(now + d + 0.02); }
}
// #endregion sound

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uPins; uniform vec2 uSize; uniform float uTurn, uClock, uShake[${TEETH}], uLift[${TEETH}];
const float R = ${R.toFixed(3)}, MID = ${MID}.0, SIDE = ${SIDE}.0;
vec3 wood(vec2 p) { float g = noise(vec2(p.x * 0.012, p.y * 0.10 + 2.0 * noise(p * vec2(0.012, 0.02)))), fine = noise(vec2(p.x * 0.05, p.y * 1.3)); return mix(vec3(0.17, 0.070, 0.032), vec3(0.40, 0.19, 0.085), g * 0.75 + fine * 0.25); }
bool pin(float col, float row) { return texelFetch(uPins, ivec2(int(col), int(mod(row + ${ROWS / 2}.0, ${ROWS}.0))), 0).r > 0.5; }
void main() {
  vec2 p = vUv * uSize; float cell = (uSize.x - 2.0 * SIDE) / ${COLS}.0, y = p.y - MID;
  // The box, and the dark hole in it that the works sit in.
  vec3 c = wood(p); vec2 hole = abs(p - vec2(uSize.x * 0.5, 219.0)) - vec2(uSize.x * 0.5 - 24.0, 193.0); float in1 = length(max(hole, 0.0)) + min(max(hole.x, hole.y), 0.0) - 12.0;
  c *= 0.75 + 0.35 * smoothstep(uSize.y, 0.0, p.y); c += vec3(0.30, 0.18, 0.09) * smoothstep(2.0, 0.0, abs(in1 - 1.0)) * smoothstep(100.0, 500.0, p.y); if (in1 < 0.0) c = wood(p.yx * 0.8) * vec3(0.16, 0.13, 0.12) * (0.4 + 0.6 * smoothstep(0.0, -40.0, in1)) + vec3(0.05, 0.010, 0.012);
  // The drum. Going up and down the screen is going round it.
  float s = y / R, across = p.x - SIDE; 
  if (across > -7.0 && across < uSize.x - 2.0 * SIDE + 7.0 && abs(y) < R + 11.0) {
    bool on = across > 0.0 && across < uSize.x - 2.0 * SIDE; float turn = asin(clamp(s, -1.0, 1.0)), v = R * turn + uTurn, round1 = cos(turn);
    if (abs(s) < 1.0) {
      float lathe = noise(vec2(across * 1.7, 3.0)) * 0.6 + noise(vec2(across * 5.0, floor(v / 40.0))) * 0.4, shine = exp(-sq((s + 0.42) * 4.2)) * 1.15 + exp(-sq((s - 0.60) * 6.0)) * 0.26 + exp(-sq((s + 0.80) * 12.0)) * 0.35; vec3 brass = vec3(0.66, 0.43, 0.15) * (0.22 + 0.62 * round1) * (0.86 + 0.24 * lathe) + vec3(1.0, 0.80, 0.42) * shine * (0.42 + 0.34 * lathe);
      if (on) { vec2 at = vec2(p.x, MID + mod(v + ${LONG / 2}.0, ${LONG}.0) - ${LONG / 2}.0) / uSize; float a = texture(uPage, at).a; brass = mix(brass, brass * vec3(0.30, 0.24, 0.26) + vec3(0.02, 0.012, 0.02), a * 0.86); }
      else brass = brass * 0.75 + vec3(0.05);
      brass *= 0.35 + 0.65 * smoothstep(-1.0, -0.72, s); if (on) brass *= 0.72 + 0.28 * smoothstep(0.0, 9.0, min(across, uSize.x - 2.0 * SIDE - across)); c = brass;
    }
    // The pins stand out of it, so near the top and bottom you see them from the side.
    if (on) {
      float col = floor(across / cell), x = across - (col + 0.5) * cell, front = -1.0, row0 = floor(v / ${STEP}.0); vec3 metal = vec3(0); float cover = 0.0, dark = 0.0;
      for (int j = -2; j <= 2; j++) {
        float row = row0 + float(j), a = ((row + 0.5) * ${STEP}.0 - uTurn) / R; if (abs(a) > 1.62 || !pin(col, row)) continue; float low = R * sin(a), high = (R + 7.0) * sin(a), t = clamp((y - low) / (high - low + (high < low ? -0.01 : 0.01)), 0.0, 1.0), d = length(vec2(x, y - mix(low, high, t))) - 3.1; float k = smoothstep(0.55, -0.55, d);
        vec2 q = vec2(x - 1.6, y - low - 3.4); dark = max(dark, smoothstep(2.2, -1.5, length(q) - 3.0) * step(abs(s), 0.995));
        if (k > 0.0 && cos(a) > front) { front = cos(a); cover = max(cover, k); vec2 n = vec2(x, y - high) / 3.1; float cap = smoothstep(1.05, 0.85, length(n)), up = clamp(0.55 - 0.42 * n.x - 0.50 * n.y, 0.0, 1.3); metal = vec3(0.80, 0.55, 0.22) * (0.30 + 0.35 * t) * (1.0 - 0.35 * abs(x) / 3.0); metal = mix(metal, vec3(1.0, 0.80, 0.46) * (0.35 + 0.75 * up) + vec3(1.0, 0.95, 0.8) * pow(clamp(up, 0.0, 1.0), 6.0) * 0.8, cap) * (0.45 + 0.65 * smoothstep(-1.0, -0.6, s)); }
      }
      c *= 1.0 - 0.62 * dark * (1.0 - cover); c = mix(c, metal, cover);
    }
  }
  // The comb: a steel plate with a tooth for each note. The long ones are the low ones.
  if (p.y < 158.0 && across > -2.0 && across < uSize.x - 2.0 * SIDE + 2.0) {
    float wide = cell * 2.0, i = clamp(floor(across / wide), 0.0, ${TEETH - 1}.0), x = across - (i + 0.5) * wide, shake = uShake[int(i)], root = 44.0 + 34.0 * across / (uSize.x - 2.0 * SIDE), tip = MID - 0.93 * R + 5.0 - 7.0 * uLift[int(i)]; float half1 = mix(wide * 0.43, wide * 0.27, smoothstep(root, tip, p.y)), side = abs(x) - half1, blur = 0.6 + shake * 2.4, k = smoothstep(blur, -blur, side) * smoothstep(1.0 + shake * 5.0, -1.0 - shake * 2.0, p.y - tip) * step(root - 1.0, p.y);
    float drop = smoothstep(4.0, -3.0, abs(x - 2.5) - half1) * smoothstep(9.0, -4.0, p.y - tip - 4.0) * step(root, p.y); c *= 1.0 - 0.55 * drop;
    float len = (p.y - root) / (tip - root), quiver = sin(uClock * 70.0 + i) * shake; vec3 steel = mix(vec3(0.33, 0.36, 0.41), vec3(0.74, 0.78, 0.84), smoothstep(-1.0, 0.7, -x / half1) * 0.55 + 0.30 * noise(vec2(p.x * 2.0, p.y * 0.05))) * (0.95 - 0.35 * len) + vec3(1.0, 0.93, 0.78) * (exp(-sq((len - 0.55 - quiver * 0.3) * 5.0)) * (0.16 + shake * 0.75) + exp(-sq((len - 0.96) * 16.0)) * 0.35);
    c = mix(c, steel, k);
    if (p.y < root && p.y > 30.0) { vec3 plate = mix(vec3(0.42, 0.45, 0.50), vec3(0.72, 0.75, 0.80), 0.5 + 0.5 * sin(p.y * 0.12 + p.x * 0.012 + 1.0)) * (0.80 + 0.2 * noise(vec2(p.x * 0.04, p.y * 2.2))); plate += smoothstep(1.6, 0.0, p.y - 30.0) * 0.4; plate *= 1.0 - 0.4 * smoothstep(3.0, 0.0, root - p.y); for (int j = 0; j < 3; j++) { vec2 q = p - vec2(uSize.x * (0.18 + 0.32 * float(j)), 43.0); float d = length(q); if (d < 8.0) { plate = vec3(0.70, 0.48, 0.18) * (0.75 - 0.05 * q.y - 0.04 * q.x) + 0.12 * smoothstep(8.0, 6.5, d); float w = 0.6 + float(j) * 1.9; if (abs(q.x * sin(w) - q.y * cos(w)) < 1.1) plate *= 0.25; } else plate *= 0.72 + 0.28 * smoothstep(8.0, 12.0, d); } c = plate; }
  }
  // The label and the button are bone, let into the wood.
  if (p.y > 436.0) { vec4 t = texture(uPage, vUv); float shade = texture(uPage, (p - vec2(0, 1.5)) / uSize).a; c *= 1.0 - 0.6 * texture(uPage, (p + vec2(0, 2.0)) / uSize).a * (1.0 - t.a); c += vec3(0.25, 0.15, 0.08) * shade * (1.0 - t.a); c = mix(c, t.rgb / max(t.a, 0.01) * (0.90 + 0.10 * noise(p * vec2(0.03, 0.5))), t.a); }
  c *= 1.0 - 0.28 * pow(length(vUv - vec2(0.5, 0.42)) * 1.2, 3.0); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// #endregion look

// #region run
const shake = new Float32Array(TEETH), lift = new Float32Array(TEETH);
let turn = 0, pace = 0, spring = 0, home = false, held = false, clock = 0, row = null, count = 0, still = 0;
const rowAt = (t) => Math.floor((COMB + t) / STEP) + ROWS / 2;
const scene = pageScene(canvas, page, {
  name: 'music-box', status: $('status'), onPlain: () => { wind.disabled = true; },
  setup({ sim }) { const k = { pins: sim.program(PINS), look: sim.program(LOOK), grid: sim.target(COLS, ROWS, 'rgba8', 'nearest') }; k.free = () => { sim.free(k.grid); for (const p of [k.pins, k.look]) sim.gl.deleteProgram(p.p); }; stale = true; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    clock = (clock + dt) % 600;
    if (stale) { stale = false; sim.run(k.pins, k.grid, { uPage: tex, uSize: [W, H] }); const px = sim.read(k.grid); pins = pins.map((_, i) => px[i * 4] > 128 ? 1 : 0); }
    // The spring is wound for 40 seconds. In the last eight of them it gets slower and slower.
    if (home) { const goal = Math.round(turn / LONG) * LONG; turn += (goal - turn) * (1 - Math.exp(-dt * 9)); if (Math.abs(goal - turn) < 0.05) turn = goal; row = rowAt(turn); }
    else if (!held) { if (spring > 0) spring = Math.max(0, spring - dt); const want = spring > 0 ? (14 + speed.valueAsNumber * 0.75) * Math.min(1, 0.12 + spring / 8) : 0; pace += (want - pace) * (1 - Math.exp(-dt * (want ? 5 : 2.5))); if (!want && Math.abs(pace) < 0.4) pace = 0; turn += pace * dt; }
    const now = rowAt(turn); row ??= now;
    if (now - row > 12) row = now - 1;
    while (row < now) { for (const t of released(pins, row)) { shake[t] = 1; lift[t] = 0; count++; ring(t, 0.75 + 0.25 * Math.min(1, Math.abs(pace) / 60)); } row++; }
    if (now < row) row = now;                   // turning it backwards makes no sound
    let loud = 0; for (let t = 0; t < TEETH; t++) { shake[t] *= Math.exp(-dt * (2.2 + t * 0.12)); if (shake[t] < 0.01) shake[t] = 0; loud = Math.max(loud, shake[t]); const i = ((now % ROWS + ROWS) % ROWS) * COLS + t * 2, up = pins[i] || pins[i + 1] ? 1 : 0; lift[t] += (up - lift[t]) * (1 - Math.exp(-dt * 30)); if (Math.abs(up - lift[t]) > 0.02) loud = 1; }
    sim.run(k.look, null, { uPage: tex, uPins: k.grid, uSize: [W, H], uTurn: ((turn % LONG) + LONG) % LONG, uClock: clock, 'uShake[0]': { list: shake, size: 1 }, 'uLift[0]': { list: lift, size: 1 } });
    if (wind.dataset.on && spring === 0) { delete wind.dataset.on; wind.textContent = 'Wind it up'; }
    return held || pace !== 0 || spring > 0 || loud > 0 || (home && turn % LONG !== 0);
  },
});
// #endregion run

// #region hand
page.addEventListener('submit', (e) => { e.preventDefault(); if (spring > 0) spring = 0; else { spring = 40; home = false; wakeSound(); wind.dataset.on = '1'; } wind.textContent = spring > 0 ? 'Stop' : 'Wind it up'; scene.wake(); });
// A pin is 10 px from the next, so type smaller than 48 px wouldn't look like letters.
fitType($('words'), { most: 100, least: 48, room: (px) => 300, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit here, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) stale = true; scene.wake(); });
// A drag turns the drum. A tap brings the words round to face you, so that you can type.
let from = null;
words.addEventListener('pointerdown', (e) => { if (document.activeElement === words) return; from = { y: e.clientY, last: e.clientY, at: e.timeStamp, id: e.pointerId, moved: false }; });
words.addEventListener('mousedown', (e) => { if (document.activeElement !== words) e.preventDefault(); });
addEventListener('pointermove', (e) => {
  if (!from || e.pointerId !== from.id) return; if (!from.moved && Math.abs(e.clientY - from.y) < 5) return;
  if (!from.moved) { from.moved = true; held = true; home = false; wakeSound(); }
  const by = from.last - e.clientY, dt = Math.max(1, e.timeStamp - from.at) / 1000; turn += by; pace = pace * 0.6 + by / dt * 0.4; from.last = e.clientY; from.at = e.timeStamp; scene.wake();
});
addEventListener('pointerup', (e) => { if (!from || e.pointerId !== from.id) return; const f = from; from = null; held = false; pace = f.moved && e.timeStamp - f.at < 80 ? Math.max(-500, Math.min(500, pace)) : 0; if (!f.moved) { words.focus({ preventScroll: true }); getSelection().selectAllChildren(words); getSelection().collapseToEnd(); } scene.wake(); });
addEventListener('pointercancel', () => { from = null; held = false; scene.wake(); });
words.addEventListener('focus', () => { home = true; spring = 0; pace = 0; scene.wake(); });
words.addEventListener('blur', () => { home = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { spring = 0; pace = 0; } });
// #endregion hand
window.__box = { get frames() { return scene.frames; }, get turn() { return turn; }, get count() { return count; }, get spring() { return spring; }, set spring(v) { spring = v; }, get pins() { return pins; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A tall letter is one note', expect: 'pass', why: 'Put a line of ten pins under one tooth in an empty grid, turn the drum once in plain script, and count the plucks',
    run: async () => { const g = new Uint8Array(COLS * ROWS); for (let r = 8; r < 18; r++) g[r * COLS + 12] = 1; const all = []; for (let r = 0; r < ROWS; r++) for (const t of released(g, r)) all.push([r, t]); return need(all.length === 1 && all[0][0] === 17 && all[0][1] === 6, `${all.length} pluck, of tooth ${all[0][1] + 1}, after row ${all[0][0] + 1}, the last one with a pin.`); } },
  { name: 'At most five notes at once', expect: 'pass', why: 'Let go of all 17 teeth in the same row, and see which ones sound',
    run: async () => { const g = new Uint8Array(COLS * ROWS); g.fill(1, 5 * COLS, 6 * COLS); const t = released(g, 5); return need(t.length === 5 && t[0] === 0 && t[4] === TEETH - 1, `Teeth ${t.map((x) => x + 1).join(', ')}. The lowest and the highest are always there.`); } },
  { name: 'Different words are different pins', expect: 'pass', why: 'Draw two words, bring each down to a coarse grid, and count the places that changed',
    run: async () => { const grid = async (w) => { const f = await drawn(`<div drawable style="margin:0;width:340px;height:100px;text-align:center;font:900 100px/1 system-ui">${w}</div>`, 340, 100), { data, width, height } = pixels(f), g = []; for (let r = 0; r < 10; r++) for (let c = 0; c < COLS; c++) g.push(data[(Math.floor((r + 0.5) * height / 10) * width + Math.floor((c + 0.5) * width / COLS)) * 4 + 3] > 128 ? 1 : 0); return g; }; const a = await grid('Once'), b = await grid('more'), n = a.filter((v, i) => v !== b[i]).length, ink = a.reduce((s, v) => s + v, 0); return need(ink > 40 && n > 40, `"Once" has ${ink} pins. ${n} of 340 places are different for "more".`); } },
];
runTests($('tests'), supported ? tests : []);
