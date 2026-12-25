// A wooden maze that you tilt. It's an HTML table, and the walls are whichever cells have a border.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('maze'), page = $('page'), table = $('board'), found = $('found'), says = $('says'), tiltIt = $('tilt'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
const COLS = 8, ROWS = 10, SAYING = 'KEEPGOINGNEARLYTHERE', MOST = 90;

// #region plan
/** A maze with one way between any two cells, and the way from the first to the last. Each cell says if it has a wall on its right and below it. */
export function plan(cols, rows, random = Math.random) {
  for (;;) {
    const n = cols * rows, right = Array(n).fill(true), below = Array(n).fill(true), from = Array(n).fill(-1), stack = [0]; from[0] = 0;
    while (stack.length) { const c = stack.at(-1), x = c % cols, y = Math.floor(c / cols), to = []; if (x) to.push(c - 1); if (x < cols - 1) to.push(c + 1); if (y) to.push(c - cols); if (y < rows - 1) to.push(c + cols); const open = to.filter((t) => from[t] < 0); if (!open.length) { stack.pop(); continue; } const t = open[Math.floor(random() * open.length)]; from[t] = c; if (Math.abs(t - c) === 1) right[Math.min(t, c)] = false; else below[Math.min(t, c)] = false; stack.push(t); }
    const way = [n - 1]; while (way[0]) way.unshift(from[way[0]]); if (way.length > SAYING.length + 3 && way.length < 48) return { right, below, way };
  }
}
/** Put a plan in the table. From here on the page only looks at the table. */
function fill(el, { right, below, way }, random = Math.random) {
  const told = new Map(way.slice(1, -1).map((c, i, a) => [c, i]).filter(([, i], k, a) => Math.floor(i * SAYING.length / a.length) !== Math.floor((i - 1) * SAYING.length / a.length)).map(([c, i], k) => [c, SAYING[k]]));
  const ends = [...right.keys()].filter((c) => { const x = c % COLS; return !way.includes(c) && [right[c] || x === COLS - 1, below[c] || c >= COLS * (ROWS - 1), !x || right[c - 1], c < COLS || below[c - COLS]].filter(Boolean).length === 3; }).sort(() => random() - 0.5).slice(0, 6);
  el.replaceChildren(); const body = el.createTBody(); for (let y = 0; y < ROWS; y++) { const row = body.insertRow(); for (let x = 0; x < COLS; x++) { const c = y * COLS + x, td = row.insertCell(); if (x < COLS - 1 && right[c]) td.classList.add('r'); if (y < ROWS - 1 && below[c]) td.classList.add('b'); if (c === COLS * ROWS - 1) { td.className = 'goal'; td.setAttribute('aria-label', 'The way out'); } else if (ends.includes(c)) { td.classList.add('hole'); td.setAttribute('aria-label', 'A hole'); } else if (told.has(c)) { td.textContent = told.get(c); td.dataset.way = ''; } else if (c && random() < 0.72) td.textContent = 'ABCDEFGHIKLMNOPRSTUWY'[Math.floor(random() * 21)]; } }
}
// #endregion plan

// #region walls
/** Read the walls out of the table: a line for every cell side that has a border, in pixels from the table's corner. */
export function walls(el) {
  const T = el.getBoundingClientRect(), k = el.offsetWidth / T.width || 1, out = [[0, 0, el.offsetWidth, 0], [0, 0, 0, el.offsetHeight], [el.offsetWidth, 0, el.offsetWidth, el.offsetHeight], [0, el.offsetHeight, el.offsetWidth, el.offsetHeight]], add = (x0, y0, x1, y1) => { const last = out.find((w, i) => i > 3 && ((w[0] === w[2] && x0 === x1 && w[0] === x0 && w[3] === y0) || (w[1] === w[3] && y0 === y1 && w[1] === y0 && w[2] === x0))); if (last) { last[2] = x1; last[3] = y1; } else out.push([x0, y0, x1, y1]); };
  for (const td of el.querySelectorAll('td')) { const s = getComputedStyle(td), r = td.getBoundingClientRect(), [l, t, R, b] = [r.left - T.left, r.top - T.top, r.right - T.left, r.bottom - T.top].map((v) => Math.round(v * k * 2) / 2); if (parseFloat(s.borderRightWidth) > 1) add(R, t, R, b); if (parseFloat(s.borderBottomWidth) > 1) add(l, b, R, b); }
  return out;
}
// #endregion walls

// #region roll
/** Move a ball for a moment, and push it out of any wall it's in. Gives back how hard it hit. */
export function roll(ball, list, ax, ay, dt, thick = 3) {
  ball.vx += ax * dt; ball.vy += ay * dt; const f = Math.exp(-dt * 0.55); ball.vx *= f; ball.vy *= f; ball.x += ball.vx * dt; ball.y += ball.vy * dt; let hit = 0;
  for (const [x0, y0, x1, y1] of list) { const dx = x1 - x0, dy = y1 - y0, u = Math.max(0, Math.min(1, ((ball.x - x0) * dx + (ball.y - y0) * dy) / (dx * dx + dy * dy))), nx = ball.x - x0 - dx * u, ny = ball.y - y0 - dy * u, d = Math.hypot(nx, ny) || 1e-6, deep = ball.r + thick - d; if (deep > 0) { const ux = nx / d, uy = ny / d, v = ball.vx * ux + ball.vy * uy; ball.x += ux * deep; ball.y += uy * deep; if (v < 0) { const k = v < -40 ? 1.32 : 1; ball.vx -= ux * v * k; ball.vy -= uy * v * k; hit = Math.max(hit, -v); } } }
  return hit;
}
// #endregion roll

// #region tilt
const lean = [0, 0], want = [0, 0], keys = new Set(); let drag = null, base = null, level = null;
const clip = (v) => Math.max(-1, Math.min(1, v));
table.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; table.setPointerCapture(e.pointerId); listen(); wake(); });
table.addEventListener('pointermove', (e) => { if (drag?.id !== e.pointerId) return; want[0] = clip((e.clientX - drag.x) / 70); want[1] = clip((e.clientY - drag.y) / 70); wake(); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) table.addEventListener(t, (e) => { if (drag?.id === e.pointerId) { drag = null; want.fill(0); listen(); wake(); } });
const byKeys = () => { want[0] = (keys.has('ArrowRight') - keys.has('ArrowLeft')) * 0.75; want[1] = (keys.has('ArrowDown') - keys.has('ArrowUp')) * 0.75; wake(); };
table.addEventListener('keydown', (e) => { if (!e.key.startsWith('Arrow')) return; e.preventDefault(); keys.add(e.key); listen(); byKeys(); }); table.addEventListener('keyup', (e) => { if (keys.delete(e.key)) byKeys(); }); table.addEventListener('blur', () => { if (keys.size) { keys.clear(); byKeys(); } });
/** The phone's own tilt. However you're holding it when you press the button counts as flat. */
function turned(e) { if (e.beta === null) return; const a = ((screen.orientation?.angle ?? 0) * Math.PI) / 180, x = e.gamma * Math.cos(a) + e.beta * Math.sin(a), y = e.beta * Math.cos(a) - e.gamma * Math.sin(a); base ??= [x, y]; level = [clip((x - base[0]) / 18), clip((y - base[1]) / 18)]; if (Math.hypot(level[0], level[1]) > 0.03 || Math.hypot(...lean) > 0.03) wake(); }
let sensing = false; tiltIt.addEventListener('click', async () => { listen(); if (sensing) { sensing = false; level = base = null; removeEventListener('deviceorientation', turned); } else { if (await DeviceOrientationEvent.requestPermission?.().catch(() => 'denied') === 'denied') { says.textContent = 'No tilt allowed'; return; } base = null; sensing = true; addEventListener('deviceorientation', turned); } tiltIt.setAttribute('aria-pressed', sensing); wake(); });
tiltIt.hidden = !window.DeviceOrientationEvent || !matchMedia('(pointer: coarse)').matches;
// #endregion tilt

// #region sound
let audio = null; function listen() { if (!audio && navigator.userActivation?.hasBeenActive && window.AudioContext) audio = new AudioContext(); if (audio?.state === 'suspended') audio.resume(); }
function tone(list, loud, long) { if (audio?.state !== 'running') return; const t = audio.currentTime; for (const [i, f] of list.entries()) { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(loud / (i + 1), t); g.gain.exponentialRampToValueAtTime(1e-4, t + long); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + long); } }
// #endregion sound

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
// How far every place is from the nearest wall. It's drawn once for each maze.
const FAR = `uniform vec4 uWall[${MOST}]; uniform int uCount; uniform vec2 uSize, uFrom;
void main() { vec2 p = vUv * uSize - uFrom; float d = 1e4; for (int i = 0; i < ${MOST}; i++) { if (i >= uCount) break; vec4 w = uWall[i]; vec2 a = p - w.xy, b = w.zw - w.xy; d = min(d, length(a - b * clamp(dot(a, b) / dot(b, b), 0.0, 1.0))); } outColor = vec4(d, 0, 0, 1); }`;

// The grain, which is drawn once as well.
const GRAIN = COMMON + `uniform vec2 uSize;
void main() { vec2 p = vUv * uSize; float g = noise(vec2(p.x * 0.09 + 1.6 * noise(p * vec2(0.012, 0.006)), p.y * 0.010)), f = noise(vec2(p.x * 0.9, p.y * 0.035)), r = 0.5 + 0.5 * sin((g * 5.0 + p.x * 0.018) * 6.28); outColor = vec4(sqrt(mix(vec3(0.33, 0.150, 0.055), vec3(0.72, 0.440, 0.205), 0.30 + 0.32 * r + 0.30 * f)), 1); }`;

// #region wood
const LOOK = COMMON + `
uniform sampler2D uPage, uFar, uWood; uniform vec2 uSize, uLean, uCell; uniform vec4 uBoard, uBall; uniform vec3 uHole[7]; uniform float uWin, uRing;
float far(vec2 p) { return texture(uFar, p / uSize).r; }
vec3 plank(vec2 p, float warm) { vec3 c = texture(uWood, abs(fract(p / uSize * 0.5) * 2.0 - 1.0)).rgb; return c * c * mix(vec3(1), vec3(0.62, 0.42, 0.32), warm); }
vec3 ground(vec2 p) {
  vec3 c = plank(p, 0.0); vec4 t = texture(uPage, p / uSize); vec2 cell = (p - uBoard.xy) / uCell; float edge = min(min(cell.x, cell.y), min(float(${COLS}) - cell.x, float(${ROWS}) - cell.y)); if (edge > 0.0) c = mix(c, t.rgb * t.rgb / max(t.a, 0.01), t.a * 0.92);
  vec3 g = uHole[6]; float r = length(p - g.xy) / g.z; float k = abs(mod(atan(p.x - g.x, g.y - p.y), 1.25664) - 0.62832); vec2 v = r * vec2(cos(0.62832 - k), sin(0.62832 - k)); float star = (v.x - 0.70) * 0.176 + v.y * 0.432; float brass = max(smoothstep(0.08, 0.02, abs(r - 1.0) - 0.05), smoothstep(0.012, -0.012, star)); c = mix(c, vec3(0.92, 0.62, 0.17) * (0.8 + 0.7 * noise(p * vec2(0.5, 0.06)) + 1.2 * uWin), brass);
  for (int i = 0; i < 6; i++) { vec3 h = uHole[i]; if (h.z < 1.0) continue; vec2 q = p - h.xy; float d = length(q); c *= 1.0 - 0.25 * smoothstep(2.5, 0.0, abs(d - h.z - 1.5)); if (d < h.z + 0.8) { vec2 w = q - uLean * 4.0 + vec2(-2.0, -4.0); float in_ = smoothstep(h.z - 5.5, h.z + 1.0, length(w)); vec3 k = mix(vec3(0.004, 0.002, 0.001), vec3(0.34, 0.155, 0.060) * (0.35 + 0.65 * smoothstep(-0.5, 1.0, dot(q / h.z, vec2(0.45, 0.85)))), in_); c = mix(c, k, smoothstep(0.8, -0.8, d - h.z)); } }
  return c; }
void main() {
  vec2 p = vUv * uSize, mid = uBoard.xy + uBoard.zw * 0.5, lamp = normalize(vec2(-0.55, -0.83)); vec3 c; const float THICK = 3.0; vec2 B = abs(p - mid) - uBoard.zw * 0.5; float out_ = length(max(B, 0.0)) + min(max(B.x, B.y), 0.0);
  if (out_ < 3.0) {
    // The board leans, so you see more of one side of every wall than the other. This walks down from the tops of the walls to the floor.
    vec2 off = uLean * 9.0 + (p - mid) * 0.030; float got = -1.0, clear = far(p); vec2 q = p; if (clear < THICK + length(off) + 1.0) for (int i = 0; i < 10; i++) { float h = 1.0 - float(i) / 10.0; q = p - off * h; if (far(q) < THICK) { got = h; break; } }
    if (got > 0.95) { float d = far(q); vec2 e = vec2(1.0, 0); vec2 n = vec2(far(q + e.xy) - far(q - e.xy), far(q + e.yx) - far(q - e.yx)); c = plank(q.yx * vec2(1.0, 1.3) + 200.0, 0.0) * 1.28; c *= 1.0 + 0.55 * dot(n * 0.5, lamp) * smoothstep(0.8, THICK, d); }
    else if (got > 0.0) { float d1 = far(q + vec2(1.2, 0)) - far(q - vec2(1.2, 0)), d2 = far(q + vec2(0, 1.2)) - far(q - vec2(0, 1.2)); vec2 n = normalize(vec2(d1, d2) + 1e-4); c = plank(vec2(q.x + q.y, got * 20.0) + 80.0, 0.25) * (0.50 + 0.42 * dot(n, lamp)) * (0.45 + 0.55 * got); }
    else { c = ground(p); float sh = 1.0; if (clear < 19.0) for (int i = 1; i < 8; i++) { float s = float(i) * 2.0; sh = min(sh, clamp((far(p + lamp * s) - THICK + 0.6) / (0.10 * s + 0.6), 0.0, 1.0) + s / 26.0); } c *= mix(0.42, 1.0, min(sh, 1.0)) * mix(0.70, 1.0, smoothstep(THICK - 1.0, 13.0, clear)); }
  } else {
    // The box it's in, with a brass knob on two sides that turns as it leans.
    c = mix(vec3(0.030, 0.055, 0.050), vec3(0.075, 0.120, 0.105), noise(p * 0.7) * 0.6 + 0.4 * noise(p * vec2(0.03, 0.6))) * (1.15 - 0.6 * length((p - vec2(uSize.x * 0.3, 60.0)) / uSize)); vec2 s = abs(p - mid - vec2(5, 9)) - uBoard.zw * 0.5 - 12.0; c *= 1.0 - 0.65 * smoothstep(20.0, -4.0, length(max(s, 0.0)));
    if (max(B.x, B.y) < 13.0) { bool side = B.x > B.y; vec2 n = side ? vec2(sign(p.x - mid.x), 0) : vec2(0, sign(p.y - mid.y)); float across = (max(B.x, B.y) - 8.0) / 5.0; c = plank(side ? p : p.yx, 0.75) * (0.95 + 0.45 * dot(n, lamp) * across); c *= 1.0 - 0.6 * smoothstep(1.2, 0.0, abs(B.x - B.y)) * step(0.0, min(B.x, B.y)); c *= 1.0 - 0.35 * smoothstep(1.6, 0.0, 13.0 - max(B.x, B.y)); c += 0.10 * smoothstep(1.3, 0.0, abs(max(B.x, B.y) - 4.0)); }
  }
  // A steel ball. Near its edge it shows you the board, and in the middle it shows you the window.
  vec2 g = p - uBall.xy; float R = uBall.z, r = length(g); vec2 sd = g - vec2(4.0, 6.5) * (R / 13.0); if (uBall.w > 0.9 && r > R - 1.0 && out_ < 0.0) c *= 1.0 - 0.6 * smoothstep(R * 1.25, R * 0.55, length(sd));
  if (r < R + 0.8 && uBall.w > 0.02) { vec3 n = vec3(g / R, sqrt(max(0.0, 1.0 - r * r / (R * R)))); vec3 v = reflect(vec3(0, 0, -1), n); vec3 s; if (v.z < 0.25) { vec2 q = uBall.xy + normalize(n.xy) * R * (1.0 + 1.6 / max(0.16, 0.55 - v.z)); s = ground(clamp(q, uBoard.xy, uBoard.xy + uBoard.zw)) * 0.85; float d = far(q); s = mix(s, vec3(0.62, 0.38, 0.18) * 0.75, smoothstep(5.0, 3.0, d)); s = mix(s, vec3(0.10, 0.085, 0.075), smoothstep(-0.35, 0.25, v.z)); } else { s = mix(vec3(0.16, 0.15, 0.145), vec3(0.62, 0.66, 0.72), smoothstep(0.25, 1.0, v.z)); vec2 w = (v.xy / (v.z + 0.35) - vec2(-0.50, -0.68)) * vec2(1.0, 0.85); float pane = max(abs(w.x), abs(w.y)); s += vec3(1.0, 0.97, 0.90) * 1.4 * smoothstep(0.34, 0.27, pane) * smoothstep(0.015, 0.045, min(abs(w.x), abs(w.y))); } s += 0.10 * pow(1.0 - n.z, 3.0); s *= mix(0.05, 1.0, uBall.w); c = mix(c, s, smoothstep(0.7, -0.6, r - R)); }
  c += vec3(1.0, 0.75, 0.30) * uWin * (0.55 * exp(-length(p - uHole[6].xy) / 38.0) + 0.6 * smoothstep(5.0, 0.0, abs(length(p - uHole[6].xy) - (1.0 - uWin) * 330.0)));
  c = mix(c, vec3(1), uRing * smoothstep(1.3, 0.3, abs(max(B.x, B.y) - 11.5)));
  c = sqrt(max(c, 0.0)); if (out_ > 13.0) { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; } outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion wood

// #region play
const ball = { x: 0, y: 0, vx: 0, vy: 0, r: 12, size: 1 }; let list = [], cells = [], holes = [], goal = null, cell = [40, 42], fresh = true, sink = null, won = 0, glow = 0, began = 0, played = 0, stirred = true, got = [];
const wake = () => { stirred = true; scene?.wake(); };
/** Look at the table again: where its walls, holes and way out are. */
function look() { list = walls(table); cells = [...table.querySelectorAll('td')].map((td) => ({ td, x: td.offsetLeft + td.offsetWidth / 2, y: td.offsetTop + td.offsetHeight / 2 })); cell = [table.offsetWidth / COLS, table.offsetHeight / ROWS]; ball.r = Math.min(...cell) * 0.31; holes = cells.filter((c) => c.td.matches('.hole')); goal = cells.at(-1); fresh = true; }
function start() { Object.assign(ball, { x: cells[0].x, y: cells[0].y, vx: 0, vy: 0, size: 1 }); sink = null; }
function make() { fill(table, plan(COLS, ROWS)); look(); start(); won = glow = played = began = 0; got = []; found.textContent = ''; says.textContent = 'Drag on the board to tilt it'; wake(); }
$('new').addEventListener('click', () => { listen(); make(); }); page.addEventListener('submit', (e) => e.preventDefault());
function step(dt) {
  if (sink) { sink.t += dt; ball.x += (sink.x - ball.x) * Math.min(1, dt * 14); ball.y += (sink.y - ball.y) * Math.min(1, dt * 14); ball.size = Math.max(0, 1 - sink.t / 0.4); if (sink.t > 0.75) { start(); says.textContent = 'Back to the start'; } return; }
  const hit = roll(ball, list, lean[0] * 620, lean[1] * 620, dt); if (hit > 45) { tone([190 + Math.random() * 30, 420], Math.min(0.16, hit / 1800), 0.07); if (hit > 120 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8); }
  for (const h of holes) if (Math.hypot(ball.x - h.x, ball.y - h.y) < cell[0] * 0.24) { sink = { x: h.x, y: h.y, t: 0 }; tone([140, 90], 0.2, 0.35); return; }
  const on = cells.reduce((a, b) => Math.hypot(b.x - ball.x, b.y - ball.y) < Math.hypot(a.x - ball.x, a.y - ball.y) ? b : a); if (on.td.dataset.way === '') { on.td.dataset.way = 'got'; on.td.classList.add('got'); got.push(on); found.textContent = cells.filter((c) => c.td.dataset.way === 'got').length === SAYING.length ? 'KEEP GOING, NEARLY THERE' : got.map((c) => c.td.textContent).join(''); tone([660 + got.length * 40], 0.06, 0.2); }
  if (!won && on === goal && Math.hypot(ball.x - goal.x, ball.y - goal.y) < cell[0] * 0.3) { won = 1; glow = 1; ball.vx = ball.vy = 0; says.textContent = `Out in ${Math.max(1, Math.round(played))} seconds`; tone([784, 1175, 1568, 2349], 0.12, 1.4); }
}
// #endregion play

// #region run
const scene = pageScene(canvas, page, {
  name: 'table-maze', status: $('status'), onPlain: () => { says.textContent = 'The ball needs the canvas, so this is just the maze'; tiltIt.hidden = true; },
  setup({ sim, W, H, w }) { const k = { sim, finish: new SharpFinish(sim, W, H, w, 2.2), look: sim.program(LOOK), far: sim.program(FAR), grain: sim.program(GRAIN), wood: sim.target(Math.round(W * 1.5), Math.round(H * 1.5)), map: sim.target(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba16f', 'linear') }; k.free = () => { k.finish.free(); sim.free(k.map, k.wood); for (const p of [k.look, k.far, k.grain]) sim.gl.deleteProgram(p.p); }; const was = [...cell]; look(); ball.x *= cell[0] / was[0]; ball.y *= cell[1] / was[1]; sim.run(k.grain, k.wood, { uSize: [W, H] }); return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const x = table.offsetLeft + table.clientLeft, y = table.offsetTop + table.clientTop, to = level && !drag && !keys.size ? level : want;
    if (fresh) { fresh = false; sim.run(k.far, k.map, { uWall: { size: 4, list: new Float32Array([...list.flat(), ...Array(MOST * 4).fill(0)].slice(0, MOST * 4)) }, uCount: { int: Math.min(MOST, list.length) }, uSize: [W, H], uFrom: [x, y] }); }
    let busy = false; for (const i of [0, 1]) { lean[i] += (to[i] - lean[i]) * (1 - Math.exp(-dt * 11)); if (Math.abs(to[i] - lean[i]) < 0.004) lean[i] = to[i]; else busy = true; }
    if (won) for (const [q, w] of [['x', goal.x], ['y', goal.y]]) ball[q] += (w - ball[q]) * Math.min(1, dt * 6); else for (let left = Math.min(dt, 0.1); left > 0; left -= 0.004) { step(Math.min(left, 0.004)); if (Math.hypot(ball.vx, ball.vy) > 2 && !sink) played += Math.min(left, 0.004); }
    if (!lean[0] && !lean[1] && Math.hypot(ball.vx, ball.vy) < 3) ball.vx = ball.vy = 0; glow = glow < 0.01 ? 0 : glow * Math.exp(-dt * 1.3);
    const at = (c, r) => [x + c.x, y + c.y, r], spots = [...Array.from({ length: 6 }, (_, i) => holes[i] ? at(holes[i], cell[0] * 0.33) : [0, 0, 0]), at(goal, cell[0] * 0.36)].flat(), mid = [table.offsetWidth / 2, table.offsetHeight / 2];
    k.finish.run(k.look, { uPage: tex, uFar: k.map, uWood: k.wood, uSize: [W, H], uLean: reduced.matches ? [0, 0] : lean, uCell: cell, uBoard: [x, y, table.offsetWidth, table.offsetHeight], uBall: [x + ball.x + (ball.x - mid[0]) * 0.015, y + ball.y + (ball.y - mid[1]) * 0.015, ball.r * (0.55 + 0.45 * ball.size), ball.size], uHole: { size: 3, list: new Float32Array(spots) }, uWin: glow, uRing: table.matches(':focus-visible') ? 1 : 0 }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || busy || !!sink || glow > 0 || (!won && (lean[0] !== 0 || lean[1] !== 0) && !!(drag || keys.size || Math.hypot(ball.vx, ball.vy) > 1)) || Math.hypot(ball.vx, ball.vy) > 0;
  },
});
for (const t of ['focusin', 'focusout']) page.addEventListener(t, wake); make();
// #endregion run
window.__maze = { get frames() { return scene.frames; }, ball, lean, want, get cells() { return cells; }, get list() { return list; }, get won() { return won; }, wake, step };

// ---------------------------------------------------------------- live checks
const seeded = (s) => () => (s = (s * 48271) % 2147483647) / 2147483647;
const tests = [
  { name: 'There\'s always one way out', expect: 'pass', why: 'Make 40 mazes from fixed seeds. In each, count the gaps between cells, and check that no two steps on the way out have a wall between them', run: async () => { let ok = 0; for (let s = 1; s <= 40; s++) { const m = plan(COLS, ROWS, seeded(s * 77)); let gaps = 0; for (let c = 0; c < COLS * ROWS; c++) gaps += (c % COLS < COLS - 1 && !m.right[c]) + (c < COLS * (ROWS - 1) && !m.below[c]); if (gaps === COLS * ROWS - 1 && m.way.every((c, i) => !i || !(Math.abs(c - m.way[i - 1]) === 1 ? m.right : m.below)[Math.min(c, m.way[i - 1])])) ok++; } return need(ok === 40, `${ok} of 40 are right.`); } },
  { name: 'The walls come from the CSS', expect: 'pass', why: 'Make a 2 by 2 table off the page, read its walls, put a border on one cell and read them again', run: async () => { const t = document.createElement('table'); t.style.cssText = 'position:fixed;left:-999px;top:0;width:80px;height:80px;border-collapse:separate;border-spacing:0;table-layout:fixed'; t.innerHTML = '<tr><td></td><td></td></tr><tr><td></td><td></td></tr>'; document.body.append(t); const a = walls(t).length; t.rows[0].cells[0].style.borderRight = '3px solid'; const b = walls(t); t.remove(); return need(a === 4 && b.length === 5 && b[4][0] === b[4][2], `${a} walls, and then ${b.length}.`); } },
  { name: 'The ball can\'t get through a wall', expect: 'pass', why: 'Push a ball at a wall as hard as it goes for five seconds, and see which side it\'s on', run: async () => { const b = { x: 20, y: 20, vx: 900, vy: 0, r: 12 }, w = [[60, 0, 60, 40], [0, 0, 60, 0], [0, 40, 60, 40], [0, 0, 0, 40]]; let far = 0; for (let i = 0; i < 1250; i++) { roll(b, w, 620, 0, 0.004); far = Math.max(far, b.x); } return need(far < 46 && Math.abs(b.x - 45) < 0.5, `It stopped at ${b.x.toFixed(1)} px, and its edge is ${(60 - 3 - b.x - b.r).toFixed(1)} px from the wall.`); } },
];
runTests($('tests'), supported ? tests : []);
