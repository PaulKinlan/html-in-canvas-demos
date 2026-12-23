// Snow on a live page. The page has no background, so its picture is solid where there's a letter, a
// field or a button and empty everywhere else. That picture is the ground for a falling-snow cellular
// automaton that runs in a fragment shader. Nothing here knows about letters: edit the text and the
// snow above it falls.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('night'), card = $('card'), temp = $('temp'), degrees = $('degrees');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const CELL = 1.6;                      // one cell of the snow grid, in CSS pixels

// #region solid
const SOLID = `
uniform sampler2D uPage; uniform vec2 uGrid; uniform float uShake;
void main() {                          // the page's own alpha says what's solid
  vec2 px = 0.25 / uGrid; vec2 uv = vUv - vec2(uShake / uGrid.x, 0.0);
  float a = max(max(texture(uPage, uv + px).a, texture(uPage, uv - px).a),
                max(texture(uPage, uv + vec2(px.x, -px.y)).a, texture(uPage, uv + vec2(-px.x, px.y)).a));
  outColor = vec4(step(0.42, a), 0.0, 0.0, 1.0);
}`;
// #endregion solid

// #region seed
// The first frame starts with snow already on the letters and in the air, so nothing has to be hurried.
const SEED = `
uniform sampler2D uSolid; uniform vec2 uGrid;
float rnd(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float lump(float x) { float i = floor(x), f = fract(x); return mix(rnd(vec2(i, 3.0)), rnd(vec2(i + 1.0, 3.0)), f * f * (3.0 - 2.0 * f)); }
bool solid(ivec2 c) { return c.y >= int(uGrid.y) || (c.x >= 0 && c.x < int(uGrid.x) && c.y >= 0 && texelFetch(uSolid, c, 0).r > 0.5); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); vec2 p = vec2(c);
  float shade = rnd(p + 9.0); outColor = vec4(0, 0, 0, 1);
  if (solid(c)) return;
  int deep = 3 + int(5.0 * lump(p.x / 9.0)), gap = 99;
  for (int i = 1; i <= deep; i++) if (solid(c + ivec2(0, i))) { gap = i; break; }
  bool open = true;                    // nothing lies under a roof
  for (int i = 1; i <= 30; i++) if (solid(c - ivec2(0, i))) { open = false; break; }
  // A cap is rounded: near the end of a ledge there's less of it.
  if (gap < 99) for (int i = 1; i <= 4; i++) if (!solid(c + ivec2(i, gap)) || !solid(c + ivec2(-i, gap))) { if (gap > i) gap = 99; break; }
  if ((open && gap < 99) || rnd(p) < 0.013) outColor = vec4(0.5, shade, 0, 1);
}`;
// #endregion seed

// #region automaton
// Cells are looked at in blocks of 2 by 2, and the blocks shift by a cell each step. Every cell in a
// block works out the same swaps, so grains move and are never copied or lost.
const STEP = `
uniform sampler2D uState, uSolid;
uniform vec2 uGrid, uPointer, uPush;   // the finger, in cells, and how fast it's moving
uniform float uTick, uSnow, uMelt, uFreeze, uWind, uStir, uReach;
float rnd(vec2 p, float k) { uvec3 v = uvec3(ivec3(p, int(uTick) * 7 + int(k))); v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return float(v.x >> 8u) / 16777216.0; }
vec4 at(ivec2 c) {                     // r: 0 empty, 0.5 snow, 1 water. g: the grain's own shade. b: 1 solid
  if (c.y < 0 || c.y >= int(uGrid.y)) return vec4(0, 0, 1, 1);
  if (c.x < 0 || c.x >= int(uGrid.x)) return vec4(0, 0, 0, 1);     // the sides are open air
  if (texelFetch(uSolid, c, 0).r > 0.5) return vec4(0, 0, 1, 1);
  return vec4(texelFetch(uState, c, 0).rg, 0, 1);
}
bool none(vec4 s) { return s.b < 0.5 && s.r < 0.25; }
bool grain(vec4 s) { return s.r > 0.25; }
bool wet(vec4 s) { return s.r > 0.75; }
void swap(inout vec4 a, inout vec4 b) { vec4 t = a; a = b; b = t; }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int t = int(uTick) & 3;
  ivec2 o = t == 0 ? ivec2(0) : t == 1 ? ivec2(1) : t == 2 ? ivec2(0, 1) : ivec2(1, 0);
  ivec2 b = ((c + o) / 2) * 2 - o, i = c - b;
  vec4 A = at(b), B = at(b + ivec2(1, 0)), C = at(b + ivec2(0, 1)), D = at(b + ivec2(1, 1));
  vec4 E = at(b + ivec2(0, 2)), F = at(b + ivec2(1, 2));     // the row below, only looked at
  vec2 q = vec2(b);
  float r1 = rnd(q, 1.0), r2 = rnd(q, 2.0), r3 = rnd(q, 3.0), r4 = rnd(q, 4.0);

  float near = 1.0 - smoothstep(0.0, uReach, length(q + 1.0 - uPointer));
  float lift = max(uStir * 0.8, near * min(1.0, length(uPush) * 0.5));
  if (lift > 0.02 && r4 < lift) {      // a finger or a shake throws grains up and along
    if (grain(C) && none(A)) swap(A, C);
    if (grain(D) && none(B)) swap(B, D);
    float way = uPush.x + (r3 - 0.5) * 2.0 * uStir;
    if (way > 0.0) { if (grain(A) && none(B)) swap(A, B); if (grain(C) && none(D)) swap(C, D); }
    else { if (grain(B) && none(A)) swap(A, B); if (grain(D) && none(C)) swap(C, D); }
  } else {
    if (grain(A) && none(C) && (wet(A) || r1 < 0.5 + 0.45 * A.g)) swap(A, C);
    if (grain(B) && none(D) && (wet(B) || r2 < 0.5 + 0.45 * B.g)) swap(B, D);
    // A grain on top of another slides off only where the drop is steep, so snow builds caps.
    float slip = 0.35;
    if (r3 < 0.5) {
      if (grain(A) && !none(C) && none(B) && none(D) && (wet(A) || r4 < (none(F) ? slip : 0.012))) swap(A, D);
      else if (grain(B) && !none(D) && none(A) && none(C) && (wet(B) || r4 < (none(E) ? slip : 0.012))) swap(B, C);
    } else {
      if (grain(B) && !none(D) && none(A) && none(C) && (wet(B) || r4 < (none(E) ? slip : 0.012))) swap(B, C);
      else if (grain(A) && !none(C) && none(B) && none(D) && (wet(A) || r4 < (none(F) ? slip : 0.012))) swap(A, D);
    }
    if (r1 < 0.5) {                    // water finds its level
      if (wet(A) != wet(B) && (none(A) || none(B)) && !none(C) && !none(D)) swap(A, B);
      if (wet(C) != wet(D) && (none(C) || none(D)) && !none(E) && !none(F)) swap(C, D);
    }
    if (none(E) && none(F)) {          // a flake with only air round it drifts on the wind
      float gust = uWind * (0.7 * sin(q.y * 0.021 + uTick * 0.004) + 0.5 * sin(q.y * 0.05 - uTick * 0.0071)) + (r4 - 0.5) * 0.3;
      if (r2 < abs(gust)) {
        if (gust > 0.0) { if (grain(A) && none(B) && none(D)) swap(A, B); if (grain(C) && none(D) && none(A)) swap(C, D); }
        else { if (grain(B) && none(A) && none(C)) swap(A, B); if (grain(D) && none(C) && none(B)) swap(C, D); }
      }
    }
  }
  vec4 s = i.y == 0 ? (i.x == 0 ? A : B) : (i.x == 0 ? C : D);

  vec2 p = vec2(c);
  float r = rnd(p, 5.0);
  if (s.b > 0.5) { outColor = vec4(0, 0, 0, 1); return; }
  if (c.y == 0 && none(s) && r < uSnow) s = vec4(0.5, rnd(p, 6.0), 0, 1);
  else if (grain(s) && !wet(s) && r < uMelt) s.r = 1.0;
  else if (wet(s) && r < uFreeze) s.r = 0.5;
  else if (wet(s) && (c.y == int(uGrid.y) - 1 || r > 0.9997)) s.r = 0.0;
  // Deep snow packs down, so a cap stays about 14 cells deep however long it snows.
  if (grain(s) && !wet(s) && r > 0.93 && at(c + ivec2(0, 1)).b > 0.5 && c.y < int(uGrid.y) - 2 && at(c - ivec2(0, 13)).r > 0.25 && at(c - ivec2(0, 14)).r > 0.25) s.r = 0.0;
  // The drift at the foot of the page settles, so it never buries the last line.
  int deep = int(uGrid.y) - 26;
  if (c.y == int(uGrid.y) - 1 && r < 0.5 && texelFetch(uState, ivec2(c.x, deep), 0).r > 0.25 && texelFetch(uState, ivec2(c.x, deep + 1), 0).r > 0.25) s.r = 0.0;
  outColor = vec4(s.rg, 0, 1);
}`;
// #endregion automaton

const BLUR = `
uniform sampler2D uFrom; uniform vec2 uDir; uniform float uKind;
void main() {
  vec4 s = vec4(0); float n = 0.0;
  for (int i = -4; i <= 4; i++) {
    float w = exp(-float(i * i) / 5.0); vec4 t = texture(uFrom, vUv + uDir * float(i));
    s += w * (uKind > 0.5 ? vec4(t.r > 0.25 && t.r < 0.75 ? 1.0 : 0.0, t.r > 0.75 ? 1.0 : 0.0, t.g, 1.0) : t); n += w;
  }
  outColor = s / n;
}`;

// #region look
const LOOK = `
uniform sampler2D uPage, uState, uSoft, uGlow, uSolid;
uniform vec2 uSize, uGrid; uniform float uTime, uShake, uWarm;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float flakes(vec2 p, float size, float speed) {          // far snow, for depth only
  p.y -= uTime * speed; p.x += sin(p.y * 0.02 + size) * 8.0;
  vec2 i = floor(p / size), f = fract(p / size) - 0.5;
  vec2 o = (vec2(hash(i), hash(i + 7.7)) - 0.5) * 0.7;
  return smoothstep(0.075, 0.0, length(f - o)) * step(0.45, hash(i + 3.1));
}
void main() {
  vec2 p = vUv * uSize, cell = 1.0 / uGrid;
  float y = vUv.y;
  vec3 sky = mix(vec3(0.030, 0.050, 0.125), vec3(0.115, 0.135, 0.29), smoothstep(0.0, 0.75, y));
  sky = mix(sky, vec3(0.36, 0.25, 0.36), smoothstep(0.6, 1.08, y) * 0.62);
  vec2 m = p - vec2(uSize.x * 0.83, 64.0); float md = length(m);
  sky += vec3(0.95, 0.93, 0.82) * smoothstep(23.0, 21.5, md) * (0.86 + 0.14 * hash(floor(p / 5.0)));
  sky += vec3(0.34, 0.37, 0.52) * exp(-md / 62.0) * 0.65;
  float star = hash(floor(p / 3.0)); sky += step(0.9972, star) * (0.5 + 0.5 * sin(uTime * 2.0 + star * 900.0)) * (1.0 - y) * 0.6;
  sky += vec3(0.75, 0.82, 1.0) * (flakes(p, 31.0, 34.0) * 0.28 + flakes(p + 40.0, 19.0, 20.0) * 0.16);

  vec4 glow = texture(uGlow, vUv);                       // the lit words light the air and the snow
  vec4 t = texture(uPage, vUv - vec2(uShake * 1.6 / uSize.x, 0.0));
  vec3 col = sky + glow.rgb * 0.42;
  col = col * (1.0 - t.a) + t.rgb;

  vec4 s = texture(uSoft, vUv);
  vec2 e = cell * 1.2;
  vec2 g = vec2(texture(uSoft, vUv + vec2(e.x, 0)).r - texture(uSoft, vUv - vec2(e.x, 0)).r,
                texture(uSoft, vUv + vec2(0, e.y)).r - texture(uSoft, vUv - vec2(0, e.y)).r);
  float body = smoothstep(0.30, 0.44, s.r);
  vec3 n = normalize(vec3(-g * 2.6, 0.55));
  float lit = clamp(dot(n, normalize(vec3(0.42, -0.72, 0.5))), 0.0, 1.0);
  vec3 snow = mix(vec3(0.36, 0.46, 0.76), vec3(0.97, 0.985, 1.0), smoothstep(0.0, 0.72, lit));
  snow += glow.rgb * vec3(0.55, 0.42, 0.25) * (1.15 - lit);
  snow += step(0.988, hash(floor(p * 1.4))) * 0.22 * lit * (0.5 + 0.5 * sin(uTime * 3.0 + p.x));
  col = mix(col, snow, body);
  float loose = texture(uState, vUv).r; loose = (loose > 0.05 && loose < 0.62) ? loose * 2.0 * (1.0 - smoothstep(0.0, 0.05, s.g)) : 0.0;
  col = mix(col, vec3(0.93, 0.96, 1.0), (1.0 - body) * min(1.0, loose) * 0.92);

  float w = smoothstep(0.16, 0.34, s.g) * (1.0 - body);  // meltwater
  vec2 gw = vec2(texture(uSoft, vUv + vec2(e.x, 0)).g - texture(uSoft, vUv - vec2(e.x, 0)).g, texture(uSoft, vUv + vec2(0, e.y)).g - texture(uSoft, vUv - vec2(0, e.y)).g);
  vec3 seen = texture(uGlow, vUv + gw * 0.12).rgb * 0.8 + sky * 1.25 + vec3(0.03, 0.09, 0.14);
  float spec = pow(clamp(dot(normalize(vec3(-gw * 3.0, 0.4)), normalize(vec3(0.4, -0.7, 0.6))), 0.0, 1.0), 14.0);
  col = mix(col, seen + spec * 0.9, w * 0.88);
  col += vec3(0.42, 0.58, 0.85) * smoothstep(0.03, 0.2, s.g) * (1.0 - w) * (1.0 - body) * 0.8;   // single drops
  outColor = vec4(pow(col, vec3(0.96)), 1.0);
}`;
// #endregion look

// #region run
const RATE = 190;                      // steps of the snow in one second, at any frame rate
let tick = 0, owed = 0, stir = 0, finger = { x: -999, y: -999, vx: 0, vy: 0, t: 0 }, time = 0;
const scene = pageScene(canvas, card, {
  name: 'snowfall', status: $('status'),
  onPlain: () => { document.body.classList.add('no-snow'); },
  setup({ sim, W, H }) {
    const gw = Math.round(W / CELL), gh = Math.round(H / CELL);
    tick = 0;
    const k = {
      gw, gh, step: sim.program(STEP), seed: sim.program(SEED), fresh: true, solidP: sim.program(SOLID), blur: sim.program(BLUR), look: sim.program(LOOK),
      state: sim.pair(gw, gh, 'rgba8', 'linear'), solid: sim.target(gw, gh, 'rgba8', 'nearest'),
      soft: sim.pair(gw, gh, 'rgba8'), glow: sim.pair(gw >> 1, gh >> 1, 'rgba8'),
    };
    k.free = () => { sim.free(k.state, k.solid, k.soft, k.glow); for (const p of [k.step, k.seed, k.solidP, k.blur, k.look]) sim.gl.deleteProgram(p.p); };
    return k;
  },
  frame({ sim, kit: k, page, dt, changed, W, H }) {
    time += dt;
    const grid = [k.gw, k.gh], still = reduced.matches;
    stir = Math.max(0, stir - dt * 1.5);
    const shake = stir > 0.05 ? Math.sin(time * 58) * 3.2 * stir : 0;
    if (changed || shake || k.shook) {
      sim.run(k.solidP, k.solid, { uPage: page, uGrid: grid, uShake: shake });
      if (changed) {                                       // the glow is the page, small and blurred
        sim.run(k.blur, k.glow.write, { uFrom: page, uDir: [3.2 / W, 0], uKind: 0 }); k.glow.swap();
        for (const s of [3.2, 7, 7]) for (const d of [[s / W, 0], [0, s / H]]) { sim.run(k.blur, k.glow.write, { uFrom: k.glow.read, uDir: d, uKind: 0 }); k.glow.swap(); }
      }
      k.shook = !!shake;
      if (k.fresh) { k.fresh = false; sim.run(k.seed, k.state.write, { uSolid: k.solid, uGrid: grid }); k.state.swap(); }
    }
    // The clock on the wall decides how many steps are due, whatever the frame rate: 1 or 2 a frame at
    // 120 Hz, 3 or 4 at 60 Hz, 9 or 10 at 20 Hz. Only a gap of over a fifth of a second is let go.
    owed = still ? 0 : owed + Math.min(dt, 0.2) * RATE;
    const c = Number(temp.value), warm = Math.max(0, c), cold = Math.max(0, -c);
    if (performance.now() - finger.t > 70) finger.vx = finger.vy = 0;
    for (; owed >= 1; owed--) {
      sim.run(k.step, k.state.write, {
        uState: k.state.read, uSolid: k.solid, uGrid: grid, uTick: tick++,
        uSnow: c > 1 ? 0 : 0.0125 * (0.5 + cold * 0.14), uMelt: warm * warm * 0.00022, uFreeze: cold * 0.003,
        uWind: 0.32, uStir: stir, uPointer: [finger.x / CELL, finger.y / CELL], uPush: [finger.vx, finger.vy], uReach: 21,
      });
      k.state.swap();
    }
    sim.run(k.blur, k.soft.write, { uFrom: k.state.read, uDir: [1 / k.gw, 0], uKind: 1 }); k.soft.swap();
    sim.run(k.blur, k.soft.write, { uFrom: k.soft.read, uDir: [0, 1 / k.gh], uKind: 0 }); k.soft.swap();
    sim.run(k.look, null, { uPage: page, uState: k.state.read, uSoft: k.soft.read, uGlow: k.glow.read, uSolid: k.solid, uSize: [W, H], uGrid: grid, uTime: still ? 0 : time, uShake: shake, uWarm: warm });
    return !still || stir > 0;
  },
});
// #endregion run

// #region input
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, now = performance.now();
  const dt = Math.max(8, now - finger.t), fresh = now - finger.t < 120;
  finger = { x, y, vx: fresh ? (x - finger.x) / dt * 4 : 0, vy: fresh ? (y - finger.y) / dt * 4 : 0, t: now };
});
card.addEventListener('submit', (e) => { e.preventDefault(); stir = 1; scene.wake(); });
const thermometer = () => { const c = Number(temp.value); degrees.value = `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c)} °C`; scene.wake(); };
temp.addEventListener('input', thermometer);
// #endregion input
window.__snow = { get tick() { return tick; }, scene };

// ---------------------------------------------------------------- live checks
const WORD = '<h2 drawable id="w" style="margin:0;padding:10px;font:900 60px/1 system-ui;color:#fff;background:none;width:max-content">Ho</h2>';
const tests = [
  { name: 'An element with no background is a mask of its own letters', expect: 'pass', why: 'Draw "Ho" with no background and count the fully solid and the fully empty pixels inside its box',
    run: async () => {
      const f = await drawn(WORD, 200, 90), { data } = pixels(f);
      let solid = 0, empty = 0, soft = 0;
      for (let y = 0; y < f.el.offsetHeight; y++) for (let x = 0; x < f.el.offsetWidth; x++) { const a = data[(y * f.cv.width + x) * 4 + 3]; if (a > 250) solid++; else if (a < 5) empty++; else soft++; }
      return need(solid > 500 && empty > 1500, `${solid} solid pixels, ${empty} empty, ${soft} part covered at the letters' edges.`);
    } },
  { name: 'Changing the text raises a paint event, so the ground can be uploaded again', expect: 'pass', why: 'Set the heading\'s text and read changedElements on the next paint event',
    run: async () => { const f = await drawn(WORD, 200, 90); const got = await namedBy(f, () => { f.el.firstChild.data = 'Hi'; }); return need(got?.includes(f.el), got ? `changedElements named ${got.map((e) => e.localName).join(', ')}.` : 'No paint event named an element.'); } },
];
runTests($('tests'), supported ? tests : []);
