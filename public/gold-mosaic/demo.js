// A form laid in gold and glass. 4,096 square tiles find their own places: each one moves to the middle of the
// area it's nearest to, turned to face the closest letter, again and again, until they lie in rows.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wall'), page = $('page'), candle = $('candle');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SIDE = 64, TILES = SIDE * SIDE, ROUNDS = 44, PACE = 26, REST = 20;      // rounds of moving after an edit, rounds a second, and how long the candle burns

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// Pale grey things in the page are cut marble, and they stay whole. Everything else with ink is coloured glass.
float marble(vec4 t) { float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b)); return smoothstep(0.24, 0.16, hi - lo) * smoothstep(0.4, 0.6, t.a); }
`;
// #region settle
// Which tile is each point nearest to? The distance is measured the square way, in the tile's own direction, so
// that the areas come out as squares. xy: that tile's place. zw: its number in the texture of tiles.
const NEAREST = COMMON + `
uniform sampler2D uFrom, uInk; uniform vec2 uSize; uniform float uFar;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), top = textureSize(uFrom, 0) - 1; vec2 p = vUv * uSize; vec4 best = vec4(-1); float least = 1e9;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 c = at + ivec2(x, y) * int(uFar); if (any(lessThan(c, ivec2(0))) || any(greaterThan(c, top))) continue; vec4 s = texelFetch(uFrom, c, 0); if (s.z < 0.0) continue; vec2 q = p - s.xy, w = texture(uInk, s.xy / uSize).yz; w = normalize(w + 1e-4); vec2 a = abs(vec2(dot(q, w), dot(q, vec2(-w.y, w.x)))); float d = max(a.x, a.y) + 0.08 * (a.x + a.y); if (d < least) { least = d; best = s; } }
  outColor = best;
}`;
const PLANT_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uTiles; uniform vec2 uSize; flat out vec4 vIs;
void main() { ivec2 me = ivec2(gl_VertexID % ${SIDE}, gl_VertexID / ${SIDE}); vec2 p = texelFetch(uTiles, me, 0).xy; vIs = vec4(p, me); gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); gl_PointSize = 1.0; }`;
const PLANT_F = `#version 300 es
precision highp float; flat in vec4 vIs; out vec4 outColor; void main() { outColor = vIs; }`;
// Every point of the page adds itself to the tile it belongs to. Points on an edge of the ink don't count, so
// tiles back away from the edges and never end up half in a letter and half out of it.
const VOTE_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uAreas, uInk, uPage; uniform vec2 uSize; uniform int uWide; flat out vec4 vAdd; ${COMMON}
void main() { ivec2 c = ivec2(gl_VertexID % uWide, gl_VertexID / uWide); vec2 uv = (vec2(c) + 0.5) / vec2(textureSize(uAreas, 0)); vec4 s = texelFetch(uAreas, c, 0); float d = textureLod(uInk, uv, 0.0).x, ok = step(0.9, abs(d)) * step(marble(textureLod(uPage, uv, 0.0)), 0.5); vAdd = vec4((uv * uSize - s.xy) * ok, ok, 0); gl_Position = s.z < 0.0 ? vec4(9, 9, 9, 1) : vec4((s.zw + 0.5) / ${SIDE}.0 * 2.0 - 1.0, 0, 1); gl_PointSize = 1.0; }`;
const VOTE_F = `#version 300 es
precision highp float; flat in vec4 vAdd; out vec4 outColor; void main() { outColor = vAdd; }`;
const MOVE = COMMON + `
uniform sampler2D uTiles, uVotes; uniform vec2 uSize; uniform float uStart, uSeed;
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); vec4 t = texelFetch(uTiles, me, 0), v = texelFetch(uVotes, me, 0); if (uStart > 0.5) { outColor = vec4((vec2(me) + vec2(hash(vec2(me)), hash(vec2(me.yx) + 9.0))) / ${SIDE}.0 * uSize, 40, 1); return; }
  // A tile that has been squeezed out goes somewhere else and tries again.
  if (v.z < 3.0) { outColor = vec4(hash(vec2(me) + uSeed) * uSize.x, hash(vec2(me.yx) + uSeed * 1.7) * uSize.y, 0, 1); return; }
  outColor = vec4(clamp(t.xy + v.xy / v.z, vec2(1), uSize - 1.0), v.z, 1);
}`;
// #endregion settle

// #region look
const LIGHT = `
uniform vec3 uFlame; uniform vec2 uSize; uniform float uFlick;
// The wall curves round you like an apse, so its middle faces you and its sides face each other.
vec3 wall(vec2 p) { vec2 q = p / uSize - vec2(0.5, 0.55); return normalize(vec3(-q.x * 1.3, -q.y * 0.55, 1)); }
`;
const TILE_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uTiles, uInk, uPage; uniform float uCell, uShown; out vec2 vP; flat out vec4 vId; flat out vec3 vN; flat out vec4 vTint; flat out vec2 vAt; ${COMMON} ${LIGHT}
void main() {
  ivec2 me = ivec2(gl_InstanceID % ${SIDE}, gl_InstanceID / ${SIDE}); vec4 t = texelFetch(uTiles, me, 0); vec2 id = vec2(me), uv = t.xy / uSize, w = normalize(textureLod(uInk, uv, 0.0).yz + 1e-4), c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vec4 r = vec4(hash(id), hash(id.yx + 3.0), hash(id + 17.0), hash(id.yx + 29.0));
  float side = clamp(sqrt(t.z * uCell), 2.5, 13.0) * 0.5 * (0.93 + 0.08 * r.x), a = (r.y - 0.5) * 0.16, come = clamp((uShown - uv.y * 0.9 - r.z * 0.25) * 5.0, 0.0, 1.0); side *= come * step(2.5, t.z); vec2 s = side * vec2(0.96 + 0.10 * r.z, 0.96 + 0.10 * r.w); w = mat2(cos(a), sin(a), -sin(a), cos(a)) * w; vec2 q = w * c.x * s.x + vec2(-w.y, w.x) * c.y * s.y;
  vP = c; vId = r; vAt = t.xy; vTint = textureLod(uPage, uv, 0.0); vN = normalize(wall(t.xy) + vec3((r.x - 0.5) * 0.42, (r.w - 0.5) * 0.42 + 0.06, 0)); gl_Position = vec4((t.xy + q) / uSize * 2.0 - 1.0, 0, 1);
}`;
const TILE_F = `#version 300 es
precision highp float; in vec2 vP; flat in vec4 vId; flat in vec3 vN; flat in vec4 vTint; flat in vec2 vAt; out vec4 outColor; ${COMMON} ${LIGHT}
void main() {
  vec2 b = abs(vP) + 0.10 * (vec2(noise(vP * 2.0 + vId.xy * 40.0), noise(vP * 2.0 + vId.zw * 40.0)) - 0.5); float e = max(b.x, b.y), px = fwidth(e), body = smoothstep(1.0, 1.0 - px * 1.5, e); if (body <= 0.0) discard;
  vec3 at = vec3(vAt, 0), l = uFlame - at; float far = length(l); l /= far; vec3 n = normalize(vN + vec3(vP * smoothstep(0.62, 1.0, e) * 0.55, 0) + vec3((noise(vP * 3.0 + vId.xy * 90.0) - 0.5) * 0.10, (noise(vP * 3.0 + vId.zw * 70.0) - 0.5) * 0.10, 0)), v = normalize(vec3(uSize * vec2(0.5, 0.5), 620.0) - at), h = normalize(l + v);
  float fall = uFlick / (1.0 + far * far / 90000.0), ndl = max(dot(n, l), 0.0), hi = max(dot(n, h), 0.0); float glass = smoothstep(0.35, 0.65, vTint.a); vec3 warm = vec3(1.0, 0.72, 0.40), c;
  // Gold leaf under a skin of glass. Most of its light comes from the one direction its tile happens to face.
  vec3 gold = mix(vec3(0.84, 0.40, 0.07), vec3(1.0, 0.64, 0.20), vId.z) * (0.80 + 0.35 * noise(vP * 2.4 + vId.yx * 50.0)); gold = mix(gold, vec3(0.55, 0.30, 0.10), step(0.93, vId.w) * 0.6);
  vec3 goldLit = gold * (0.10 + 0.26 * ndl * fall) + gold * warm * (pow(hi, 26.0) * 2.1 + pow(hi, 240.0) * 9.0) * fall;
  vec3 tint = pow(vTint.rgb / max(vTint.a, 0.01), vec3(2.2)); tint = mix(tint, tint.gbr * 0.5 + tint * 0.5, (vId.x - 0.5) * 0.35) * (0.62 + 0.85 * vId.y); vec3 glassLit = tint * (0.30 + 1.45 * ndl * fall) + (tint * 1.6 + 0.12) * warm * (pow(hi, 40.0) * 0.9 + pow(hi, 300.0) * 3.0) * fall;
  c = mix(goldLit, glassLit, glass) * (1.0 - 0.45 * smoothstep(0.72, 1.0, e)); outColor = vec4(c, 1) * body;
}`;
const GROUT = COMMON + LIGHT + `
uniform sampler2D uPage;
void main() {
  vec2 p = vUv * uSize; vec4 t = texture(uPage, vUv); vec3 at = vec3(p, 0), l = uFlame - at; float far = length(l), fall = uFlick / (1.0 + far * far / 90000.0); l /= far; vec3 c = vec3(0.075, 0.060, 0.048) * (0.7 + 0.6 * noise(p * 0.8)) * (0.35 + 1.2 * max(dot(wall(p), l), 0.0) * fall); float m = marble(t);
  if (m > 0.0) { vec2 e = 1.0 / uSize; float v = noise(p * 0.028 + noise(p * 0.05) * 2.0), vein = pow(1.0 - abs(v - 0.5) * 2.0, 14.0); vec3 stone = pow(t.rgb / max(t.a, 0.01), vec3(2.2)) * mix(vec3(1), vec3(0.62, 0.60, 0.58), vein * 0.8) * (0.93 + 0.12 * noise(p * 0.4)); float lip = texture(uPage, vUv - e * 1.2).r - texture(uPage, vUv + e * 1.2).r; vec3 n = normalize(wall(p) + vec3(vec2(lip) * -0.35, 0)), v3 = normalize(vec3(uSize * 0.5, 620.0) - at); float hi = max(dot(n, normalize(l + v3)), 0.0); c = mix(c, stone * (0.16 + 1.0 * max(dot(n, l), 0.0) * fall) * vec3(1.0, 0.90, 0.76) + vec3(1.0, 0.8, 0.55) * pow(hi, 90.0) * 0.30 * fall, m); }
  outColor = vec4(c, 1);
}`;
const BLUR = 'uniform sampler2D uFrom; uniform vec2 uStep; uniform float uCut; void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -4; i <= 4; i++) { float k = exp(-float(i * i) / 6.0); s += max(texture(uFrom, vUv + uStep * float(i)).rgb - uCut, 0.0) * k; w += k; } outColor = vec4(s / w, 1); }';
const LOOK = COMMON + 'uniform sampler2D uWall, uGlow; void main() { vec3 c = texture(uWall, vUv).rgb + texture(uGlow, vUv).rgb * vec3(1.0, 0.75, 0.45) * 0.32; c *= 1.0 - 0.35 * pow(length(vUv - 0.5) * 1.35, 3.0); c = 1.0 - exp(-c * 2.1); outColor = vec4(pow(c, vec3(1.0 / 2.1)) + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1); }';
// #endregion look

// #region run
let clock = 0, calm = 0, start = true, left = ROUNDS, owed = 0, shown = reduced.matches ? 9 : 0, aim = null, sway = 0, flame = null, moved = 0;
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
/** Draw with one of the point or instance programs. `use` gives textures by name, then plain uniforms. */
function points(gl, k, prog, to, use, draw) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo); gl.viewport(0, 0, to.w, to.h); gl.useProgram(prog.p); gl.bindVertexArray(k.none); let unit = 0;
  for (const [n, v] of Object.entries(use)) { const l = prog.at(n); if (l === null) continue; if (v.tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, unit++); } else if (v.int) gl.uniform1i(l, v.int); else if (typeof v === 'number') gl.uniform1f(l, v); else gl[`uniform${v.length}f`](l, ...v); }
  draw(); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const scene = pageScene(canvas, page, {
  name: 'gold-mosaic', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, aw = Math.round(W * 0.8), ah = Math.round(H * 0.8), by = Math.min(1, 1.9 * W / w), k = { none: gl.createVertexArray(), ink: new InkDistance(sim, W, H, 1, 2), nearest: sim.program(NEAREST), move: sim.program(MOVE), grout: sim.program(GROUT), blur: sim.program(BLUR), look: sim.program(LOOK), plantP: program(gl, PLANT_V, PLANT_F), voteP: program(gl, VOTE_V, VOTE_F), tileP: program(gl, TILE_V, TILE_F) };
    k.areas = sim.pair(aw, ah, 'rgba16f', 'nearest'); k.tiles = sim.pair(SIDE, SIDE, 'rgba16f', 'nearest'); k.votes = sim.target(SIDE, SIDE, 'rgba16f', 'nearest'); k.wall = sim.target(Math.round(w * by), Math.round(h * by), 'rgba16f'); k.glow = [0, 1].map(() => sim.target(w >> 3, h >> 3, 'rgba16f'));
    k.free = () => { k.ink.free(); sim.free(k.areas, k.tiles, k.votes, k.wall, ...k.glow); for (const n of ['nearest', 'move', 'grout', 'blur', 'look', 'plantP', 'voteP', 'tileP']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.none); }; start = true; left = ROUNDS; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const gl = sim.gl, uSize = [W, H], { w: aw, h: ah } = k.areas; if (changed || start) { k.ink.update(tex); left = Math.max(left, moved || start ? ROUNDS : 0); moved = 0; }
    clock += dt; calm += dt; shown = Math.min(9, shown + dt * 0.8);
    if (start) { sim.run(k.move, k.tiles.write, { uTiles: k.tiles.read, uVotes: k.votes, uSize, uStart: 1 }); k.tiles.swap(); start = false; owed = 6; }
    owed = Math.min(6, owed + dt * PACE); if (reduced.matches) owed = left;
    for (; owed >= 1 && left > 0; owed--, left--) {
      points(gl, k, k.plantP, k.areas.write, { uTiles: k.tiles.read, uSize }, () => { gl.clearColor(-1, -1, -1, -1); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, TILES); }); k.areas.swap();
      for (const uFar of [16, 8, 4, 2, 1]) { sim.run(k.nearest, k.areas.write, { uFrom: k.areas.read, uInk: k.ink.map, uSize, uFar }); k.areas.swap(); }
      points(gl, k, k.voteP, k.votes, { uAreas: k.areas.read, uInk: k.ink.map, uPage: tex, uSize, uWide: { int: aw } }, () => { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, aw * ah); });
      sim.run(k.move, k.tiles.write, { uTiles: k.tiles.read, uVotes: k.votes, uSize, uStart: 0, uSeed: (left * 0.618) % 1 * 9 + 1 }); k.tiles.swap();
    }
    if (left > 0 && !reduced.matches) calm = Math.min(calm, REST - 1);
    // The flame goes where your finger does, or sways about on its own.
    if (calm < REST && !reduced.matches) sway += dt * 0.5;
    const t = sway, want = aim ?? [W * (0.5 + 0.34 * Math.sin(t)), H * (0.36 + 0.16 * Math.sin(t * 0.73 + 1))], go = flame ? 1 - Math.exp(-dt * 6) : 1; flame = (flame ?? want).map((v, i) => v + (want[i] - v) * go);
    const flick = (candle.valueAsNumber / 60) * (reduced.matches ? 1 : 0.93 + 0.05 * Math.sin(clock * 11) + 0.04 * Math.sin(clock * 17.3 + 1)), light = { uFlame: [...flame, 170], uFlick: flick, uSize };
    sim.run(k.grout, k.wall, { uPage: tex, ...light });
    points(gl, k, k.tileP, k.wall, { uTiles: k.tiles.read, uInk: k.ink.map, uPage: tex, ...light, uCell: W * H / (aw * ah), uShown: shown }, () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, TILES); });
    sim.run(k.blur, k.glow[1], { uFrom: k.wall, uStep: [1.3 / k.glow[1].w, 0], uCut: 0.75 }); sim.run(k.blur, k.glow[0], { uFrom: k.glow[1], uStep: [0, 1.3 / k.glow[1].h], uCut: 0 });
    sim.run(k.look, null, { uWall: k.wall, uGlow: k.glow[0] });
    return left > 0 || shown < 1.6 || !reduced.matches && calm < REST || Math.hypot(want[0] - flame[0], want[1] - flame[1]) > 0.4;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas);
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); aim = [e.clientX - r.left, e.clientY - r.top]; wake(); });
canvas.addEventListener('pointerleave', () => { aim = null; }); addEventListener('pointercancel', () => { aim = null; });
page.addEventListener('input', () => { moved = 1; wake(); }); page.addEventListener('change', () => { moved = 1; wake(); });
$('glass').addEventListener('change', (e) => { $('words').style.color = e.target.value; });
page.addEventListener('submit', (e) => { e.preventDefault(); start = true; shown = reduced.matches ? 9 : 0; wake(); });
// #endregion hand
window.__wall = { get kit() { return scene.kit; }, get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; }, set calm(v) { calm = v; }, get left() { return left; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says what each tile is made of', expect: 'pass', why: 'Draw blue text and a pale grey button with nothing behind them, and count the gold, glass and marble',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#0d3fae;font:900 50px/70px system-ui">Au <b style="background:#ebe6dc;color:#ebe6dc">OK</b></div>', 240, 70), { data } = pixels(f); let gold = 0, glass = 0, slab = 0; for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 20) gold++; else if (data[i + 3] > 200) { if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 40) slab++; else glass++; } } return need(gold > 1000 && glass > 300 && slab > 300, `${gold} pixels are gold, ${glass} are glass and ${slab} are marble.`); } },
  { name: 'Tiles that move to the middle spread out evenly', expect: 'pass', why: 'Do the same rounds in plain script with 36 tiles on a 48 by 48 grid, and compare the smallest and largest areas before and after',
    run: async () => {
      const n = 48, k = 36; let t = Array.from({ length: k }, (_, i) => [(i * 17.3 + (i % 5) * 3) % n, (i * 29.7 + (i % 7)) % n]);
      const round = () => { const sum = t.map(() => [0, 0, 0]); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let b = 0, least = 1e9; t.forEach(([a, c], i) => { const u = Math.abs(a - x), v = Math.abs(c - y), d = Math.max(u, v) + 0.08 * (u + v); if (d < least) { least = d; b = i; } }); sum[b][0] += x; sum[b][1] += y; sum[b][2]++; } return sum; };
      const spread = (s) => Math.sqrt(s.reduce((a, [, , c]) => a + (c - n * n / k) ** 2, 0) / k); const first = spread(round()); for (let r = 0; r < 44; r++) t = round().map(([x, y, c], i) => c ? [x / c, y / c] : t[i]); const last = spread(round());
      return need(last < first * 0.6, `The areas are 64 pixels on average. They varied by ${first.toFixed(1)} before and ${last.toFixed(1)} after 44 rounds.`);
    } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The tiles start moving then',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Pure gold</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Pure glass'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
