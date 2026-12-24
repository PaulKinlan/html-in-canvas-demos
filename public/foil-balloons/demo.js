// Live text blown up into foil balloons. Each letter's on a ribbon, and floats, bumps into the others and gets blown about.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { Instances } from '/lib/instances.js';
import { outlines } from '/lib/ink-outline.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('party'), page = $('page'), words = $('words'), air = $('air'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 492, STEP = 1 / 120, MOST = 90, REST = 30, PARTS = 14;      // where the controls start, one step, room for letters, seconds until it rests, and pieces in a ribbon

// #region letters
/** A box for each letter of the heading, in CSS pixels of the canvas. */
export function letters(words, canvas) {
  const out = [], c = canvas.getBoundingClientRect(), range = document.createRange(), walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT), most = words.getBoundingClientRect().bottom;
  for (let node; (node = walk.nextNode());) { let i = 0; for (const letter of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(node.data)) { i = letter.index; if (!letter.segment.trim()) continue; range.setStart(node, i); range.setEnd(node, i + letter.segment.length); const b = range.getBoundingClientRect(); if (b.width && b.top < most && out.length < MOST) out.push({ letter: letter.segment, x: b.left - c.left, y: b.top - c.top, w: b.width, h: b.height }); } }
  return out;
}
/** Two boxes can overlap, like the ones in Ya. So every shape in the ink goes to the letter whose box has the most of it.
 *  Gives back whose each cell is (0 for nobody's), with room round the outside, and fits each box to what's in it. */
export function owners(grid, w, h, boxes, room = 9) {
  const { labels, sizes } = outlines(grid, w, h), votes = sizes.map(() => new Map()), mine = new Uint8Array(w * h); boxes.forEach((b, i) => { for (let y = Math.max(0, Math.floor(b.y)); y < Math.min(h, b.y + b.h); y++) for (let x = Math.max(0, Math.floor(b.x)); x < Math.min(w, b.x + b.w); x++) { const l = labels[y * w + x]; if (l) votes[l].set(i, (votes[l].get(i) ?? 0) + 1); } });
  const who = votes.map((v) => [...v].reduce((a, b) => b[1] > a[1] ? b : a, [-1, 0])[0] + 1), fit = boxes.map(() => [1e9, 1e9, -1, -1, 0]); let edge = [];
  for (let i = 0; i < mine.length; i++) { const o = labels[i] ? who[labels[i]] : 0; if (!o) continue; mine[i] = o; edge.push(i); const f = fit[o - 1], x = i % w, y = (i - x) / w; f[0] = Math.min(f[0], x); f[1] = Math.min(f[1], y); f[2] = Math.max(f[2], x + 1); if (y + 1 > f[3]) { f[3] = y + 1; f[4] = x; } }
  for (let n = 0; n < room; n++) { const next = []; for (const i of edge) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < mine.length && !mine[j]) { mine[j] = mine[i]; next.push(j); } } edge = next; }
  return { mine, fit };
}
// #endregion letters

// #region float
/** One step for all the balloons. Air lifts each one, its ribbon holds it, and they push each other away. */
export function float(list, dt, { wind = () => [0, 0], loose = false } = {}) {
  let fast = 0; for (const b of list) {
    const [wx, wy] = wind(b); if (b.held) { b.vx += ((b.held[0] - b.x) * 260 - b.vx * 24) * dt; b.vy += ((b.held[1] - b.y) * 260 - b.vy * 24) * dt; }
    else if (loose) { b.vy -= 230 * dt; b.vx += (wx + b.drift * 40) * dt; } else { b.vx += ((b.homeX - b.x) * 15 + wx) * dt; b.vy += ((b.homeY - b.y) * 15 + wy) * dt; }
    const slow = Math.exp(-dt * (loose ? 1.1 : 1.5)); b.vx *= slow; b.vy *= slow; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += ((-b.tilt * 26) + (b.vx - b.was) * 0.10) * dt * 6; b.was = b.vx; b.spin *= Math.exp(-dt * 2.4); b.tilt += b.spin * dt; b.tilt = Math.max(-0.9, Math.min(0.9, b.tilt)); if (!(loose && b.y < -260)) fast = Math.max(fast, Math.hypot(b.vx, b.vy), Math.abs(b.spin) * 30);
  }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, room = Math.min(a.r + b.r, Math.hypot(a.homeX - b.homeX, a.homeY - b.homeY)) * 0.94; if (d < room) { const p = (room - d) * 90 * dt; a.vx -= dx / d * p; a.vy -= dy / d * p; b.vx += dx / d * p; b.vy += dy / d * p; } }
  return fast;
}
// #endregion float

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region foil
// How far the foil stands out, and which way it faces. It's worked out when the words change, and kept.
const HIGH = `uniform sampler2D uInk; uniform float uFull; void main() { float d = -texture(uInk, vUv).x + 2.5, t = clamp(d / uFull, 0.0, 1.0); outColor = vec4(d < 0.0 ? 0.0 : uFull * sqrt(max(0.0, 1.0 - (1.0 - t) * (1.0 - t))), d, 0, 1); }`;
const SOFT = 'uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -3; i <= 3; i++) { float k = exp(-float(i * i) / 5.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = vec4(s.r / w, texture(uFrom, vUv).g, 0, 1); }';
const FACE = COMMON + `
uniform sampler2D uHigh, uInk; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize, e = 1.0 / uSize; vec4 ink = texture(uInk, vUv); float d = texture(uHigh, vUv).g; vec2 s = vec2(texture(uHigh, vUv + vec2(e.x, 0)).r - texture(uHigh, vUv - vec2(e.x, 0)).r, texture(uHigh, vUv + vec2(0, e.y)).r - texture(uHigh, vUv - vec2(0, e.y)).r) * 0.5;
  // Foil can't stretch, so it puckers along the seam. A pucker's the same all the way in from one place on the edge, so it's noise at the closest place on the edge.
  vec2 edge = p + ink.yz * (d - 2.5), side = vec2(-ink.z, ink.y); float near = smoothstep(17.0, 1.0, d) * smoothstep(0.0, 1.5, d); float a = noise(edge * 0.42 + 3.0) + 0.6 * noise(edge * 0.95 + 9.0), b = noise((edge + side * 1.2) * 0.42 + 3.0) + 0.6 * noise((edge + side * 1.2) * 0.95 + 9.0); s += side * (b - a) * 1.9 * near;
  // And a few long soft dents further in.
  float u = noise(p * 0.055), v = noise((p + vec2(2, 0)) * 0.055), w = noise((p + vec2(0, 2)) * 0.055); s += vec2(v - u, w - u) * 1.3; outColor = vec4(-s, d, 1);
}`;
const VERTEX = `#version 300 es
in vec4 aFrom, aTo, aLook; uniform vec2 uSize; uniform float uShadow; out vec2 vUv; flat out vec4 vFrom; flat out vec4 vLook; flat out vec2 vTurn;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1), at = mix(aFrom.xy, aFrom.zw, c), o = (at - 0.5 * (aFrom.xy + aFrom.zw)) * aTo.w; float s = sin(aTo.z), k = cos(aTo.z); vec2 p = aTo.xy + vec2(o.x * k - o.y * s, o.x * s + o.y * k) + uShadow * vec2(26, 34); vUv = at / uSize; vFrom = aFrom; vLook = aLook; vTurn = vec2(s, k); gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); }`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv; flat in vec4 vFrom; flat in vec4 vLook; flat in vec2 vTurn; uniform sampler2D uFace, uMine; uniform vec2 uSize; uniform float uShadow, uAir; out vec4 outColor;
// The room that shows in the foil: a pink wall, a window, a row of party lights and a dark floor.
vec3 room(vec3 r) {
  vec3 c = mix(vec3(0.30, 0.09, 0.20), vec3(1.0, 0.66, 0.66), smoothstep(0.55, -0.75, r.y)); c = mix(c, vec3(0.16, 0.05, 0.12), smoothstep(0.30, 0.42, r.y) * 0.75); vec2 w = (r.xy - vec2(-0.48, -0.42)) / vec2(0.25, 0.30); c += vec3(1.0, 0.97, 0.92) * 1.25 * smoothstep(1.0, 0.86, max(abs(w.x), abs(w.y))) * (0.25 + 0.75 * smoothstep(0.03, 0.09, abs(w.x)) * smoothstep(0.03, 0.09, abs(w.y)));
  float x = (r.x + 0.08) * 7.0, k = floor(x); vec2 b = vec2((fract(x) - 0.5) / 7.0, r.y + 0.10 + 0.10 * r.x * r.x); vec3 bulb = k < -3.0 ? vec3(0.4, 0.8, 1.0) : mod(k, 3.0) < 0.5 ? vec3(1.0, 0.85, 0.35) : mod(k, 3.0) < 1.5 ? vec3(1.0, 0.35, 0.55) : vec3(0.45, 0.90, 1.0); c += bulb * smoothstep(0.050, 0.022, length(b)) * step(0.05, r.x) * 1.1; return c + vec3(1.0, 0.8, 0.7) * smoothstep(0.10, 0.0, abs(r.x - 0.80)) * 0.7;
}
void main() {
  if (abs(texture(uMine, vUv).r * 255.0 - vLook.y) > 0.5) discard; vec4 f = texture(uFace, vUv); float d = f.z, soft = length(vec2(dFdx(d), dFdy(d))) + 1e-4, a = smoothstep(-0.5, 0.5, d / soft); if (uShadow > 0.5) { a = smoothstep(-3.0, 9.0, d); outColor = vec4(0.16 * a, 0.0, 0.06 * a, a) * 0.0 + vec4(0, 0, 0, a * 0.26); return; } if (a <= 0.0) discard;
  vec2 s = f.xy * mix(0.42, 1.05, uAir) + vec2(sin(vUv.y * 170.0 + vUv.x * 70.0 + 2.0 * sin(vUv.x * 90.0)), sin(vUv.x * 150.0 - vUv.y * 90.0 + 2.0 * sin(vUv.y * 110.0))) * 0.28 * (1.0 - uAir) * (1.0 - uAir); s = vec2(s.x * vTurn.y - s.y * vTurn.x, s.x * vTurn.x + s.y * vTurn.y); vec3 n = normalize(vec3(s, 1.0)), r = reflect(vec3(0, 0, -1), n); r.xy += (gl_FragCoord.xy / uSize.x - vec2(0.9, 1.0)) * vec2(0.10, 0.05) + vLook.zw * 0.05;
  float t = vLook.x; vec3 tone = t < 0.5 ? vec3(1.0, 0.72, 0.60) : t < 1.5 ? vec3(1.0, 0.82, 0.42) : t < 2.5 ? vec3(0.90, 0.93, 1.0) : vec3(1.0, 0.42, 0.62); vec3 c = room(r) * tone * 1.05 + tone * 0.10; float rim = 1.0 - n.z; c += tone * rim * rim * 0.45;
  // The seam's a flat strip that goes all the way round.
  c = mix(c * mix(0.62, 1.0, smoothstep(1.8, 3.6, d)), tone * (0.50 + 0.35 * dot(normalize(f.xy + 1e-4), vec2(-0.6, -0.8))), smoothstep(2.3, 1.5, d) * 0.75); outColor = vec4(c / (1.0 + max(c - 0.82, 0.0) * 0.5) * a, a);
}`;
const RIBBON = [`#version 300 es
in vec4 aEnds; in vec2 aHow; uniform vec2 uSize; out float vS; out float vHow; void main() { vec2 a = aEnds.xy, b = aEnds.zw, t = normalize(b - a + vec2(0, 1e-3)); float s = float(gl_VertexID >> 1), side = float(gl_VertexID & 1) * 2.0 - 1.0; vS = side; vHow = mix(aHow.x, aHow.y, s); gl_Position = vec4((mix(a, b, s) + vec2(-t.y, t.x) * side * 1.7) / uSize * 2.0 - 1.0, 0, 1); }`, `#version 300 es
precision highp float; in float vS; in float vHow; out vec4 outColor; void main() { float a = smoothstep(1.0, 0.55, abs(vS)); outColor = vec4(mix(vec3(0.80, 0.24, 0.42), vec3(1.0, 0.86, 0.80), vHow) * a, a); }`];
const WALL = COMMON + `
uniform vec2 uSize; void main() { vec2 p = vUv * uSize; vec3 c = mix(vec3(1.0, 0.74, 0.72), vec3(0.93, 0.47, 0.55), smoothstep(0.0, 0.95, vUv.y + 0.25 * vUv.x)); vec2 q = (vUv - vec2(0.28, 0.20)) * vec2(1.0, 1.3); c += vec3(0.10, 0.10, 0.08) * exp(-dot(q, q) * 5.0);
  // Confetti that's landed on the floor.
  float line = 505.0; if (p.y > line) { c = mix(vec3(0.74, 0.28, 0.42), vec3(0.62, 0.20, 0.36), (p.y - line) / 140.0); vec2 g = p / vec2(13.0, 9.0), i = floor(g); float h = hash(i); if (h > 0.55) { vec2 o = (fract(g) - 0.5 - (vec2(hash(i + 7.0), hash(i + 17.0)) - 0.5) * 0.5) * vec2(13.0, 9.0); float an = h * 40.0; o = vec2(o.x * cos(an) - o.y * sin(an), o.x * sin(an) + o.y * cos(an)); vec3 k = h > 0.88 ? vec3(1.0, 0.85, 0.45) : h > 0.72 ? vec3(1.0, 0.92, 0.90) : vec3(1.0, 0.55, 0.62); c = mix(c, k, smoothstep(0.6, -0.2, max(abs(o.x) - 2.4, abs(o.y) - 1.3)) * 0.85); } } outColor = vec4(c, 1); }`;
const LOOK = COMMON + `
uniform sampler2D uRoom, uPage; uniform vec2 uSize; uniform vec3 uCaret;
void main() { vec2 p = vUv * uSize; vec3 c = texture(uRoom, vUv).rgb; if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.6, uCaret.z * 0.5); float d = length(max(q, 0.0)); c = mix(c, vec3(1), smoothstep(3.0, 1.4, d)); c = mix(c, vec3(0.45, 0.05, 0.20), smoothstep(1.0, 0.2, d)); } if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.35 * texture(uPage, (p - vec2(1.5, 5.0)) / uSize).a; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1); }`;
// #endregion foil

// #region run
let list = [], edited = true, first = true, calm = 0, owed = 0, time = 0, hand = null, loose = false, back = 0, gust = [0, 0], full = 1;
/** One balloon for each letter. A letter that was there before keeps its place in the air, and a new one comes up from the floor. */
function tie(sim, k, tex) {
  sim.run(k.copy, k.small, { uFrom: tex }); const { w, h } = k.small, px = sim.read(k.small), grid = new Uint8Array(w * h); for (let i = 0; i < grid.length; i++) grid[i] = px[i * 4 + 3] > 110 && i < w * (BASE - 8) ? 1 : 0; const old = [...list], found = letters(words, canvas), { mine, fit } = owners(grid, w, h, found), boxes = [];
  found.forEach((b, i) => { const [x, y, x1, y1, low] = fit[i]; if (x1 > 0) boxes.push({ letter: b.letter, id: i + 1, x, y, w: x1 - x, h: y1 - y, low: low - (x + x1) / 2 }); }); const gl = sim.gl, out = new Uint8Array(w * h * 4); for (let i = 0; i < mine.length; i++) out[i * 4] = mine[i]; gl.bindTexture(gl.TEXTURE_2D, k.mine.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
  list = boxes.map((b, i) => { const x = b.x + b.w / 2, y = b.y + b.h / 2, at = old.findIndex((o) => o && o.letter === b.letter), o = at >= 0 ? old.splice(at, 1)[0] : { x: first ? x : x + (i % 2 ? 9 : -9), y: first ? y : 560, vx: 0, vy: 0, tilt: 0, spin: 0, was: 0, size: first ? 1 : 0.15, tone: [0, 1, 2, 3, 1, 0, 3, 2][k.n++ % 8], drift: (k.n * 0.61803 % 1) * 2 - 1, held: null }; return Object.assign(o, { letter: b.letter, homeX: x, homeY: y, r: Math.max(b.w, 30) * 0.5, box: b }); });
}
const breeze = (b) => reduced.matches ? [0, 0] : [Math.sin(time * 0.9 + b.homeX * 0.02 + b.drift) * 26 + gust[0], Math.cos(time * 1.2 + b.homeX * 0.013 + b.drift * 3) * 26 + gust[1]];
const scene = pageScene(canvas, page, {
  name: 'foil-balloons', status: $('status'), onPlain: () => { go.hidden = true; },
  setup({ sim, W, H, w }) {
    const k = { ink: new InkDistance(sim, W, H, 1.5, 1), finish: new SharpFinish(sim, W, H, w, 2.1), foil: new Instances(sim, VERTEX, FRAGMENT, { aFrom: 4, aTo: 4, aLook: 4 }, MOST), ribbon: new Instances(sim, ...RIBBON, { aEnds: 4, aHow: 2 }, MOST * PARTS), n: 0 }, mw = Math.round(W * 1.8), mh = Math.round(H * 1.8); k.high = sim.pair(mw, mh, 'rgba16f'); k.face = sim.target(mw, mh, 'rgba16f');
    for (const [name, code] of Object.entries({ pHigh: HIGH, pSoft: SOFT, pFace: FACE, wall: WALL, look: LOOK })) k[name] = sim.program(code); k.small = sim.target(Math.round(W), Math.round(H)); k.mine = sim.target(k.small.w, k.small.h, 'rgba8', 'nearest'); k.back = sim.target(k.finish.scene.w, k.finish.scene.h); k.room = sim.target(k.back.w, k.back.h); sim.run(k.wall, k.back, { uSize: [W, H] }); k.copy = sim.program('uniform sampler2D uFrom; void main() { outColor = texture(uFrom, vUv); }'); edited = true;
    k.free = () => { k.ink.free(); k.finish.free(); k.foil.free(); k.ribbon.free(); sim.free(k.high, k.face, k.back, k.room, k.small, k.mine); for (const n of ['pHigh', 'pSoft', 'pFace', 'wall', 'look', 'copy']) sim.gl.deleteProgram(k[n].p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; time += still ? 0 : dt; if (edited) {
      edited = false; k.ink.update(tex); const px = parseFloat(getComputedStyle(words).fontSize); sim.run(k.pHigh, k.high.write, { uInk: k.ink.map, uFull: px * 0.125 }); k.high.swap(); for (let i = 0; i < 3; i++) for (const uStep of [[1.4 / W, 0], [0, 1.4 / H]]) { sim.run(k.pSoft, k.high.write, { uFrom: k.high.read, uStep }); k.high.swap(); } sim.run(k.pFace, k.face, { uHigh: k.high.read, uInk: k.ink.map, uSize }); tie(sim, k, tex); first = false;
    }
    if (back > 0 && (back -= dt) <= 0) { back = 0; loose = false; for (const b of list) { b.x = b.homeX; b.y = 600 + b.drift * 40 + b.homeX * 0.25; b.vx = b.vy = 0; b.size = 0.15; } }
    const want = air.valueAsNumber / 100; full += (want - full) * (still ? 1 : 1 - Math.exp(-dt * 5)); let fast = 0; owed = Math.min(owed + dt, 0.1); while (owed >= STEP) { owed -= STEP; fast = float(list, STEP, { wind: breeze, loose }); } if (still && !hand && !loose) for (const b of list) Object.assign(b, { x: b.homeX, y: b.homeY, vx: 0, vy: 0, tilt: 0, spin: 0 }); gust = gust.map((v) => v * Math.exp(-dt * 3)); let grow = 0; for (const b of list) if (b.size < 1) { grow++; b.size = still ? 1 : Math.min(1, b.size + dt * 1.5); }
    // The ribbons hang from the bottom of each letter to one weight on the floor.
    const ends = k.ribbon, lie = [W / 2, 520]; let n = 0; for (const b of list) { const big = b.size * (0.86 + 0.14 * full), reach = (b.box.h * 0.5 + 1) * big, low = b.box.low * big, x0 = b.x - Math.sin(b.tilt) * reach + Math.cos(b.tilt) * low, y0 = b.y + Math.cos(b.tilt) * reach + Math.sin(b.tilt) * low, x1 = loose ? x0 + b.drift * 12 - b.vx * 0.12 : lie[0] + (b.homeX - lie[0]) * 0.10, y1 = loose ? y0 + 190 : lie[1]; const spot = (t) => { const u = 1 - t, sway = Math.sin(t * 9 + time * 1.7 + b.drift * 9) * 5 * t * (loose ? 1.6 : 1 - t) * 1.6; return [u * u * x0 + 2 * u * t * (x0 * 0.92 + x1 * 0.08) + t * t * x1 + sway, u * u * y0 + 2 * u * t * (y0 + (y1 - y0) * 0.62) + t * t * y1]; }; for (let i = 0; i < PARTS; i++) { const a = spot(i / PARTS), c = spot((i + 1) / PARTS); ends.data.set([...a, ...c, 0.5 + 0.5 * Math.sin(i * 0.9 + b.drift * 5), 0.5 + 0.5 * Math.sin(i * 0.9 + 0.9 + b.drift * 5)], n * 6); n++; } }
    list.forEach((b, i) => { const m = 9, { x, y, w, h } = b.box; k.foil.data.set([x - m, y - m, x + w + m, y + h + m, b.x, b.y, b.tilt, b.size * (0.86 + 0.14 * full), b.tone, b.box.id, b.drift, Math.sin(b.x * 0.02)], i * 12); });
    sim.run(k.copy, k.room, { uFrom: k.back }); const more = { uFace: k.face, uMine: k.mine, uSize, uAir: full }; k.foil.draw(k.room, list.length, { ...more, uShadow: 1 }); k.ribbon.draw(k.room, n, { uSize }); k.foil.draw(k.room, list.length, { ...more, uShadow: 0 });
    k.finish.run(k.look, { uRoom: k.room, uPage: tex, uSize, uCaret: caretBox(canvas, words) }, { page: tex, from: BASE + 2 }); return !!hand || back > 0 || grow > 0 || Math.abs(want - full) > 0.005 || !still && (calm < REST || fast > 14 && calm < REST + 10);
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words && e.target === words) return; const p = place(e); let best = null, far = 14; for (const b of list) { const d = Math.hypot(b.x - p[0], b.y - p[1]) - b.r; if (d < far) { far = d; best = b; } } hand = { at: p, b: best, off: best ? [best.x - p[0], best.y - p[1]] : null }; if (best) best.held = [best.x, best.y]; wake(); });
// If you've got hold of a letter it comes with you. If you haven't, your hand makes a wind.
addEventListener('pointermove', (e) => { if (!hand) return; const p = place(e); if (hand.b) hand.b.held = [p[0] + hand.off[0], p[1] + hand.off[1]]; else gust = [Math.max(-420, Math.min(420, gust[0] + (p[0] - hand.at[0]) * 9)), Math.max(-420, Math.min(420, gust[1] + (p[1] - hand.at[1]) * 9))]; hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; if (hand.b) { hand.b.held = null; } hand = null; wake(); });
air.addEventListener('input', wake);
fitType(words, { most: 158, least: 62, room: () => 398, short: (over) => { $('status').textContent = over ? 'That\'s more balloons than fit in the room, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (reduced.matches || loose) return; loose = true; back = 3.2; wake(); });
// #endregion hand
window.__party = { get frames() { return scene.frames; }, get list() { return list; }, set calm(v) { calm = v; hand = null; } };

// ---------------------------------------------------------------- live checks
const row = (n) => Array.from({ length: n }, (_, i) => ({ x: i * 60, y: 0, homeX: i * 60, homeY: 0, vx: 0, vy: 0, tilt: 0, spin: 0, was: 0, r: 30, drift: 0, held: null }));
const tests = [
  { name: 'The ribbons bring them back', expect: 'pass', why: 'Pull one balloon out of a row of five in plain script, hold it for a second, let go, and wait ten seconds of their time', run: async () => { const l = row(5); l[2].held = [180, -160]; for (let i = 0; i < 120; i++) float(l, STEP); const out = Math.hypot(l[2].x - 120, l[2].y); l[2].held = null; for (let i = 0; i < 1200; i++) float(l, STEP); const off = Math.max(...l.map((b) => Math.hypot(b.x - b.homeX, b.y - b.homeY))); return need(out > 100 && off < 1, `It was ${out.toFixed(0)} px out, and after that nobody was more than ${off.toFixed(2)} px from home.`); } },
  { name: 'One balloon bumps the next', expect: 'pass', why: 'Pull the first of a row of three on to the second, and see if the second one moves', run: async () => { const l = row(3); l[0].held = [45, 0]; let most = 0; for (let i = 0; i < 240; i++) { float(l, STEP); most = Math.max(most, l[1].x - 60); } return need(most > 5, `The second one went ${most.toFixed(0)} px.`); } },
  { name: 'Every bit of ink goes to one letter', expect: 'pass', why: 'Draw two bars in a small grid, with boxes that overlap so that each has a piece of the other one in it, and ask whose each cell is', run: async () => { const g = new Uint8Array(40 * 20); for (let y = 4; y < 16; y++) for (const x of [6, 7, 8, 9, 20, 21, 22, 23]) g[y * 40 + x] = 1; const { mine, fit } = owners(g, 40, 20, [{ x: 4, y: 0, w: 17, h: 20 }, { x: 9, y: 0, w: 20, h: 20 }], 3), ok = g.every((v, i) => !v || mine[i] === (i % 40 < 15 ? 1 : 2)); return need(ok && fit[0][2] === 10 && fit[1][0] === 20, `The first letter goes from ${fit[0][0]} to ${fit[0][2]}, and the second from ${fit[1][0]} to ${fit[1][2]}.`); } },
];
runTests($('tests'), supported ? tests : []);
