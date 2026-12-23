// Doom fire on a live page. The fire is the 1990s algorithm: every cell takes the heat of a cell in the
// row below, picked with a random step sideways, and loses one unit of 36 at random. A second grid holds
// how burnt each bit of the paper form is. Paper that the flames reach catches, emits heat of its own
// for a while (the words for longer, they're the fuel) and burns away. Put it out and the page grows back.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, namedBy } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('hearth'), form = $('note'), paper = $('paper'), fuelButton = $('fuel');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const CELL = 4;                       // CSS pixels to a fire cell, so the pixels show, as they did in 1993

// #region fire
// The original walks every cell and pushes its heat up into the row above, shifted 1 left to 2 right:
//   r = random 0..3;  fire[x - r + 1][y - 1] = fire[x][y] - (r & 1)
// A shader can only write its own cell. The first thing I tried, each cell copying from one random
// cell below, gave horizontal streaks. So each cell below rolls its own r, as it did in the original,
// and a cell looks at the cells below that could have chosen it. The last of them in the original's
// order wins, and a cell nobody chose keeps the heat it had.
const FIRE = `
uniform sampler2D uFire, uBurn; uniform vec2 uGrid, uSize; uniform float uSeed, uDecay, uWind, uFuel, uOut;
uniform vec4 uSeg[8]; uniform int uSegs;
// Whole numbers, not fract(): two cells that ask about the same cell below have to get the same roll on every GPU.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0 + floor(uSeed * 81.92)); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
void main() {
  ivec2 g = ivec2(uGrid), c = ivec2(vUv * uGrid);
  float v = floor(texelFetch(uFire, c, 0).r * 36.0 + 0.5);
  if (c.y == g.y - 1) v = uFuel * 36.0;
  else for (int sx = c.x - 3; sx <= c.x + 4; sx++) {
    if (sx < 0 || sx >= g.x) continue;
    vec2 src = vec2(sx, c.y + 1);
    float h = floor(texelFetch(uFire, ivec2(src), 0).r * 36.0 + 0.5);
    if (h == 0.0) { if (sx == c.x) v = 0.0; continue; }      // a cold cell writes 0 straight up
    int r = int(hash(src) * 4.0), w = int(floor(uWind + hash(src + 7.1)));
    // The original loses one unit when r is odd, which is half the time. uDecay of 0.5 is exactly that.
    float d = (r & 1) == 1 ? step(hash(src + 3.3), min(1.0, uDecay * 2.0)) : step(hash(src + 3.3), max(0.0, uDecay * 2.0 - 1.0));
    if (sx - r + 1 + w == c.x) v = max(h - d, 0.0);
  }
  // Paper that has caught is a source of its own. Ink burns hottest.
  vec4 b = texelFetch(uBurn, c, 0);
  if (uOut < 0.5 && b.g < 0.5 && b.r >= 0.25 && b.r < 0.7) v = max(v, b.b > 0.5 ? 30.0 + floor(hash(vec2(c) + 9.7) * 7.0) : 14.0 + floor(hash(vec2(c) + 9.7) * 16.0));
  // A finger or a match.
  vec2 p = (vec2(c) + 0.5) / uGrid * uSize;
  for (int i = 0; i < 8; i++) {
    if (i >= uSegs) break;
    vec2 a = uSeg[i].xy, ab = uSeg[i].zw - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
    if (length(p - a - ab * t) < 12.0) v = 36.0;
  }
  outColor = vec4(v / 36.0, 0, 0, 1);
}`;
// #endregion fire

// #region burn
// For each cell: r is how burnt it is (under 0.25 scorched, 0.25 to 1 alight, then gone), g is set once
// it has been put out and is growing back, b says there's ink here. Paper and ink come from the form's
// own picture, so whatever you type is what burns.
const BURN = `
uniform sampler2D uBurn, uFire, uPage; uniform vec2 uGrid, uSize; uniform float uDt, uOut, uGrow;
uniform vec4 uSeg[8]; uniform int uSegs;
bool alight(ivec2 c) { vec4 b = texelFetch(uBurn, clamp(c, ivec2(0), ivec2(uGrid) - 1), 0); return b.g < 0.5 && b.r >= 0.25 && b.r < 0.7; }
float grain(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main() {
  ivec2 c = ivec2(vUv * uGrid);
  vec2 uv = (vec2(c) + 0.5) / uGrid, e = 1.3 / uSize;
  float there = 0.0, ink = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 t = texture(uPage, uv + e * vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0));
    there += t.a * 0.25;
    ink = max(ink, t.a * smoothstep(0.55, 0.3, dot(t.rgb / max(t.a, 0.01), vec3(0.3, 0.59, 0.11))));
  }
  vec4 s = texelFetch(uBurn, c, 0); float b = s.r, out_ = s.g;
  if (there < 0.3) { outColor = vec4(0); return; }
  float heat = texelFetch(uFire, c, 0).r;
  if (out_ > 0.5) {                                        // growing back
    b -= uDt * uGrow;
    if (b <= 0.0) { b = 0.0; out_ = 0.0; }
  } else if (uOut > 0.5) {
    if (b > 0.0) out_ = 1.0;
  } else if (b < 0.25) {                                   // scorching: needs steady heat to catch
    b += max(heat - 0.55, 0.0) * uDt * 3.0;
    float n = float(alight(c + ivec2(1, 0))) + float(alight(c - ivec2(1, 0))) + float(alight(c + ivec2(0, 1))) + float(alight(c - ivec2(0, 1)));
    b += n * uDt * 2.4 * grain(vec2(c)) * grain(vec2(c) + 17.0); // and creeps unevenly from a burning neighbour
    if (heat < 0.3 && n == 0.0) b = max(b - uDt * 0.02, 0.0);
    vec2 p = uv * uSize;
    for (int i = 0; i < 8; i++) {
      if (i >= uSegs) break;
      vec2 a = uSeg[i].xy, ab = uSeg[i].zw - a;
      float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
      if (length(p - a - ab * h) < 12.0) b = max(b, 0.26);
    }
  } else if (b < 1.0) {
    b += uDt / mix(1.2, 3.4, ink);                          // ink takes nearly three times as long
  }
  outColor = vec4(min(b, 1.0), out_, step(0.35, ink), 1);
}`;
// #endregion burn

// #region look
// The fire uses 37 colours, black through red and orange to white, drawn in square cells. The paper
// darkens as it scorches, glows along the edge that's burning and then isn't there.
const LOOK = `
uniform sampler2D uPage, uFire, uBurn; uniform vec2 uSize, uGrid; uniform float uTime;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 palette(float i) {                                     // i is 0..36
  float t = i / 36.0;
  vec3 c = mix(vec3(0.03, 0.02, 0.02), vec3(0.47, 0.07, 0.03), smoothstep(0.0, 0.3, t));
  c = mix(c, vec3(0.85, 0.27, 0.04), smoothstep(0.25, 0.55, t));
  c = mix(c, vec3(0.97, 0.72, 0.16), smoothstep(0.5, 0.85, t));
  return mix(c, vec3(1.0, 0.97, 0.83), smoothstep(0.86, 1.0, t));
}
void main() {
  vec4 page = texture(uPage, vUv);
  vec4 s = texture(uBurn, vUv);
  vec2 px = vUv * uSize;
  float ragged = noise(px / 5.0) * 0.7 + noise(px / 1.7) * 0.3;
  float edge = s.r + (ragged - 0.5) * 0.3;
  vec3 bg = mix(vec3(0.035, 0.022, 0.02), vec3(0.06, 0.03, 0.022), vUv.y);
  // Light from the fire on what's above it.
  float warm = 0.0;
  for (int i = 1; i <= 4; i++) warm += texture(uFire, vUv + vec2(0, float(i) * 9.0 / uSize.y)).r;
  vec3 lit = vec3(1.0, 0.62, 0.32) * warm * 0.09;
  float scorch = smoothstep(0.03, 0.55, edge);
  vec3 col = page.rgb / max(page.a, 0.001);
  col = mix(col, vec3(0.42, 0.25, 0.11), smoothstep(0.0, 0.5, scorch) * 0.85);
  col = mix(col, vec3(0.07, 0.04, 0.03), smoothstep(0.45, 1.0, scorch));
  float gone = smoothstep(0.6, 0.63, edge);
  float a = page.a * (1.0 - gone);
  vec3 c = bg * (1.0 - a) + (col + lit * col) * a;
  // The burning edge.
  float rim = smoothstep(0.48, 0.6, edge) * (1.0 - smoothstep(0.6, 0.66, edge)) * page.a;
  float flicker = 0.7 + 0.3 * noise(px / 6.0 + uTime * 5.0);
  c += vec3(1.0, 0.45, 0.08) * rim * flicker * (1.0 - s.g) * 1.6;
  c += vec3(0.55, 0.42, 0.3) * rim * s.g * 0.5;            // a paler line where it's growing back
  // The fire, in square cells.
  float f = floor(texture(uFire, (floor(vUv * uGrid) + 0.5) / uGrid).r * 36.0 + 0.5);
  c = mix(c, palette(f), clamp(f / 9.0, 0.0, 1.0));
  outColor = vec4(c, 1);
}`;
// #endregion look

// #region run
let lit = !reduced.matches, out = false, outAt = -99, lastMatch = -99, time = 0, acc = 0, segs = [];
const grow = () => (form.elements.grow.checked ? 0.33 : 0);
const scene = pageScene(canvas, form, {
  name: 'doom-fire', status: $('status'),
  setup({ sim, W, H }) {
    const gw = Math.round(W / CELL), gh = Math.round(H / CELL);
    const k = { grid: [gw, gh], fire: sim.program(FIRE), burn: sim.program(BURN), look: sim.program(LOOK) };
    k.f = sim.pair(gw, gh, 'rgba8', 'nearest');
    k.b = sim.pair(gw, gh, 'rgba16f', 'linear');
    k.free = () => { sim.free(k.f, k.b); for (const n of ['fire', 'burn', 'look']) sim.gl.deleteProgram(k[n].p); };
    return k;
  },
  frame({ sim, kit: k, page, dt, W, H }) {
    time += dt; acc += Math.min(dt, 0.1);
    const size = [W, H], decay = 1.06 - form.elements.height.value / 100, wind = form.elements.wind.value / 50;
    // The original updated at a fixed rate, so this does too: 60 steps a second whatever the screen does.
    const n = Math.min(4, Math.floor(acc * 60)); acc -= n / 60;
    for (let i = 0; i < n; i++) {
      const s = i === 0 ? segs.splice(0, 8) : [];
      const list = new Float32Array(32); s.forEach((q, j) => list.set(q, j * 4));
      const shared = { uGrid: k.grid, uSize: size, uSeg: { list, size: 4 }, uSegs: { int: s.length }, uOut: out ? 1 : 0 };
      sim.run(k.fire, k.f.write, { ...shared, uFire: k.f.read, uBurn: k.b.read, uSeed: Math.random() * 100, uDecay: decay, uWind: wind, uFuel: lit ? 1 : 0 }); k.f.swap();
      sim.run(k.burn, k.b.write, { ...shared, uBurn: k.b.read, uFire: k.f.read, uPage: page, uDt: 1 / 60, uGrow: grow() }); k.b.swap();
    }
    sim.run(k.look, null, { uPage: page, uFire: k.f.read, uBurn: k.b.read, uSize: size, uGrid: k.grid, uTime: time });
    // Once it's out, the flames take about 3 seconds to fall and the page up to 3 more to grow back.
    // A match with the fire unlit burns for a while on its own; 40 seconds is longer than the note takes.
    return lit || segs.length > 0 || (out ? time - outAt < 4 + (grow() ? 3.5 : 0) : time - lastMatch < 40);
  },
});
// #endregion run

// #region input
// The button in the form puts everything out, or lights the fire again. A drag across the page, or a
// press on the paper away from the controls, lights it where you touched.
const say = () => { fuelButton.textContent = lit || !out ? 'Put it out' : 'Light the fire'; };
function douse() { lit = false; out = true; outAt = time; say(); scene.wake(); }
function light() { lit = true; out = false; say(); scene.wake(); }
function match(x, y, x2 = x, y2 = y) { out = false; lastMatch = time; segs.push([x, y, x2, y2]); if (segs.length > 16) segs.shift(); say(); scene.wake(); }
form.addEventListener('submit', (e) => { e.preventDefault(); if (lit || !out) douse(); else light(); });
form.addEventListener('input', () => scene.wake());
form.addEventListener('change', () => scene.wake());
let down = null, moved = false;
dragDraws(canvas, (at) => at.closest('#paper') && !at.closest('button, input, label'));     // below the paper a finger still scrolls
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { down = at(e); moved = false; });
canvas.addEventListener('pointermove', (e) => {
  if (!down || !e.buttons) return;
  const p = at(e);
  if (Math.hypot(p[0] - down[0], p[1] - down[1]) < 6) return;
  moved = true; match(down[0], down[1], p[0], p[1]); down = p;
});
canvas.addEventListener('pointerup', (e) => {
  if (down && !moved && !e.target.closest('button, input, label, [contenteditable]')) match(...at(e));
  down = null;
});
canvas.addEventListener('pointercancel', () => { down = null; });
$('drop').addEventListener('click', () => {
  const c = canvas.getBoundingClientRect(), r = paper.getBoundingClientRect();
  match(r.left - c.left + r.width * (0.2 + Math.random() * 0.6), r.top - c.top + r.height * (0.55 + Math.random() * 0.35));
});
say();
// #endregion input
window.__fire = { scene, douse, light, match, get state() { return { lit, out, time }; } };

// ---------------------------------------------------------------- live checks
// The original fire, as it was written: push each cell's heat into the row above, in place. With
// `copy` it writes into a second grid, so nothing moves twice in one frame.
function original(W, H, steps, seed, copy = false) {
  let f = new Uint8Array(W * H); const rnd = mulberry(seed);
  f.fill(36, (H - 1) * W);
  for (let s = 0; s < steps; s++) {
    const n = copy ? f.slice() : f;
    for (let x = 0; x < W; x++) for (let y = 1; y < H; y++) {
      const src = y * W + x, v = f[src];
      if (!v) { n[src - W] = 0; continue; }
      const r = Math.floor(rnd() * 4), dst = Math.min(Math.max(src - r + 1, 0), W * H - 1);
      n[dst - W] = Math.max(v - (r & 1), 0);
    }
    f = n;
  }
  return f;
}
// What I tried first: each cell copies from one random cell below.
function naive(W, H, steps, seed) {
  let f = new Uint8Array(W * H), g = new Uint8Array(W * H); const rnd = mulberry(seed);
  for (let s = 0; s < steps; s++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const sx = Math.min(Math.max(x + Math.floor(rnd() * 4) - 1, 0), W - 1);
      g[y * W + x] = y === H - 1 ? 36 : Math.max(f[(y + 1) * W + sx] - (rnd() < 0.5 ? 1 : 0), 0);
    }
    [f, g] = [g, f];
  }
  return f;
}
// The shader's version, line for line, without wind.
function pull(W, H, steps, seed, { decay = 0.5, fuel = 1, start } = {}) {
  let f = start ? start.slice() : new Uint8Array(W * H), g = new Uint8Array(W * H); const rnd = mulberry(seed);
  const R = new Uint8Array(W * H), D = new Uint8Array(W * H);
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < W * H; i++) { R[i] = Math.floor(rnd() * 4); D[i] = rnd() < (R[i] & 1 ? Math.min(1, decay * 2) : Math.max(0, decay * 2 - 1)) ? 1 : 0; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = f[y * W + x];
      if (y === H - 1) v = fuel * 36;
      else for (let sx = x - 1; sx <= x + 2; sx++) {
        if (sx < 0 || sx >= W) continue;
        const i = (y + 1) * W + sx, h = f[i];
        if (!h) { if (sx === x) v = 0; continue; }
        if (sx - R[i] + 1 === x) v = Math.max(h - D[i], 0);
      }
      g[y * W + x] = v;
    }
    [f, g] = [g, f];
  }
  return f;
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// How high the flames go, in rows: all the heat on the grid divided by a full column's worth. Averaged
// over four seeds.
const height = (make) => { let sum = 0; for (const seed of [1, 2, 3, 4]) for (const v of make(seed)) sum += v; return Math.round(sum / 4 / 80 / 36); };
// Streaks: how much the heat changes from one cell to the next going up, over how much it changes going
// across, in the bottom half. Near 1 there's no direction to it. Well above 1 it's in horizontal bands.
const streaks = (f) => { let up = 0, across = 0; for (let y = 60; y < 118; y++) for (let x = 0; x < 79; x++) { across += Math.abs(f[y * 80 + x + 1] - f[y * 80 + x]); up += Math.abs(f[(y + 1) * 80 + x] - f[y * 80 + x]); } return up / across; };

const FORM = '<form drawable style="margin:0;width:240px;padding:12px;font:16px system-ui;box-sizing:border-box;background:#f3e7cc"><p contenteditable="plaintext-only" style="margin:0">ash</p><input type="range" id="r"></form>';
const tests = [
  { name: 'Copying from one random cell below gives horizontal streaks', expect: 'pass', why: 'Run the original and the first gather I tried, 80 by 120 cells, 300 steps, and compare how much the heat changes going up with how much it changes going across',
    run: async () => {
      const a = streaks(original(80, 120, 300, 5)), b = streaks(naive(80, 120, 300, 5));
      return need(b > 1.5 && a < 1.2, `Up over across, original: ${a.toFixed(2)}. One random cell below: ${b.toFixed(2)}.`);
    } },
  { name: 'The shader\'s version is the original written into a copy', expect: 'pass', why: 'How high the flames go (all the heat divided by a full column\'s worth) in the shader\'s version and of the original made to write into a second grid, 80 by 120 cells, 300 steps, four seeds',
    run: async () => {
      const a = height((s) => original(80, 120, 300, s, true)), b = height((s) => pull(80, 120, 300, s)), c = streaks(pull(80, 120, 300, 5));
      return need(Math.abs(a - b) <= 2 && c < 1.2, `Original into a copy: ${a} rows. Shader's version: ${b} rows, up over across ${c.toFixed(2)}.`);
    } },
  { name: 'Written in place, the original burns about a third higher, and a decay of 0.39 matches it', expect: 'pass', why: 'In place, heat that moves right is moved again later in the same sweep. Compare the original in place with the shader\'s version at 1 in 2 and at 0.39',
    run: async () => {
      const a = height((s) => original(80, 120, 300, s)), b = height((s) => pull(80, 120, 300, s)), c = height((s) => pull(80, 120, 300, s, { decay: 0.39 }));
      return need(a > b * 1.2 && Math.abs(a - c) <= 2, `In place: ${a} rows. Shader's version at 0.5: ${b} rows, at 0.39: ${c} rows.`);
    } },
  { name: 'With the bottom row at 0 the fire goes out', expect: 'pass', why: 'This is how the original put its fire out. Start from a lit fire and count steps until every cell is 0',
    run: async () => {
      let f = pull(80, 120, 300, 3, { decay: 0.39 }), n = 0;
      while (f.some((v) => v) && n < 600) { f = pull(80, 120, 1, 100 + n, { decay: 0.39, fuel: 0, start: f }); n++; }
      return need(n < 600, `Out after ${n} steps (${(n / 60).toFixed(1)} s at 60 steps a second).`);
    } },
  { name: 'Typing in the note raises a paint event that names the form', expect: 'pass', why: 'The fire reads paper and ink from this picture, so a typed word only burns if a paint event brings it',
    run: async () => {
      const f = await drawn(FORM, 260, 100);
      const a = await namedBy(f, () => { f.el.querySelector('p').textContent = 'ashes'; }); await f.redraw();
      const b = await namedBy(f, () => { f.el.querySelector('#r').value = 90; });
      return need(a?.includes(f.el) && b?.includes(f.el), `Text: ${a ? 'named' : 'no event'}. Slider: ${b ? 'named' : 'no event'}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
