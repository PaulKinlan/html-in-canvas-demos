// Words cut out of a steel plate by a torch. The torch follows the outline of each letter, and when it gets back to
// where it started the letter drops out and you can see the furnace behind. The heat is a simulation.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { SparkQuads } from '/lib/spark-quads.js';
import { outlines } from '/lib/ink-outline.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('plate'), page = $('page'), words = $('words'), pace = $('pace'), again = $('again');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 456, REST = 14, MOST = 40;        // where the controls start, seconds until it rests, and how many shapes can be cut out at once

const COMMON = `
// A random number for a place, in whole numbers. The version with fract() comes out differently on some phones.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
`;
// #region heat
// x is how hot the steel is, y is the hottest it's ever been, and z is where the torch has gone right through.
const HEAT = `
uniform sampler2D uOld, uInk, uShapes; uniform vec2 uSize, uFrom, uTo; uniform float uDt, uOn, uDeep, uNew;
void main() {
  vec2 e = 1.0 / uSize, p = vUv * uSize; vec4 o = texture(uOld, vUv); float around = (texture(uOld, vUv + vec2(e.x, 0)).x + texture(uOld, vUv - vec2(e.x, 0)).x + texture(uOld, vUv + vec2(0, e.y)).x + texture(uOld, vUv - vec2(0, e.y)).x) * 0.25; float t = mix(o.x, around, 1.0 - exp(-uDt * 26.0));
  t *= exp(-uDt * (0.42 + 0.9 * t)); if (uNew > 1.5) { o = vec4(0); t = 0.0; } else if (uNew > 0.5) { o.z = 0.0; t = max(t, texture(uShapes, vUv).g * 0.75); }
  vec2 ab = uTo - uFrom, ap = p - uFrom; float l = length(ap - ab * clamp(dot(ap, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0)); t = max(t, uOn * 1.35 * exp(-l * l / 9.0)); if (uOn * uDeep > 0.5 && l < 4.0 && abs(texture(uInk, vUv).x) < 1.3) o.z = 1.0;
  outColor = vec4(t, max(o.y * exp(-uDt * 0.004), t), o.z, 1);
}`;
// #endregion heat
// Rolled steel, drawn once: the grain goes across, with some scale and scratches on it.
const STEEL = COMMON + `
uniform vec2 uSize; void main() {
  vec2 p = vUv * uSize; float grain = noise(vec2(p.x * 0.05, p.y * 2.6)) * 0.6 + noise(vec2(p.x * 0.012 + 9.0, p.y * 1.1)) * 0.4, scale = smoothstep(0.42, 0.72, fbm(p * vec2(0.012, 0.016) + 3.0)), rust = smoothstep(0.60, 0.80, fbm(p * 0.03 + 40.0)); vec3 c = mix(vec3(0.30, 0.32, 0.35), vec3(0.45, 0.47, 0.50), grain); c = mix(c, vec3(0.17, 0.18, 0.21) * (0.8 + 0.5 * noise(p * 0.5)), scale * 0.75); c = mix(c, vec3(0.27, 0.15, 0.09), rust * 0.30);
  for (int i = 0; i < 9; i++) { float k = float(i), a = hash(vec2(k, 3.0)) * 0.7 - 0.35; vec2 q = p - vec2(hash(vec2(k, 1.0)), hash(vec2(k, 2.0))) * uSize; q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)); c += 0.16 * smoothstep(0.6, 0.0, abs(q.y + 0.8 * sin(q.x * 0.04))) * smoothstep(40.0 + 60.0 * hash(vec2(k, 4.0)), 10.0, abs(q.x)); }
  // Bolts in the corners.
  vec2 b = min(p, uSize - p) - 22.0; float l = length(b); c *= 1.0 - 0.5 * smoothstep(13.0, 8.0, length(b - vec2(1.5, 2.5))); if (l < 9.0) { c = vec3(0.40, 0.41, 0.44) * (0.8 - 0.05 * (b.x + b.y)); c *= 0.55 + 0.45 * smoothstep(0.0, 1.2, abs(l - 5.6)); if (max(abs(b.x * 0.866 + b.y * 0.5), max(abs(b.y), abs(b.x * 0.866 - b.y * 0.5))) < 3.8) c *= 0.35; }
  outColor = vec4(c, grain);
}`;

// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uInk, uShapes, uHeat, uSteel; uniform vec2 uSize; uniform vec3 uTorch, uCaret; uniform float uClock, uGone[${MOST}];
// What colour steel is at a heat: dark red, orange, yellow, and then white.
vec3 hot(float t) { return vec3(1.0, 0.16, 0.02) * smoothstep(0.12, 0.45, t) * 0.75 + vec3(0.9, 0.45, 0.05) * smoothstep(0.38, 0.80, t) + vec3(0.5, 0.6, 0.6) * smoothstep(0.75, 1.15, t); }
// Steel that's been hot keeps a colour from it: straw, then purple, then blue.
vec3 stain(float t) { vec3 c = mix(vec3(1), vec3(1.10, 0.86, 0.50), smoothstep(0.05, 0.12, t)); c = mix(c, vec3(0.74, 0.42, 0.62), smoothstep(0.12, 0.20, t)); c = mix(c, vec3(0.34, 0.46, 0.92), smoothstep(0.20, 0.32, t)); return mix(c, vec3(0.55, 0.62, 0.70), smoothstep(0.45, 0.8, t)); }
vec3 furnace(vec2 p) { vec2 q = p * vec2(0.010, 0.0075); float a = fbm(q + vec2(0.0, uClock * 0.22) + fbm(q * 1.7 + uClock * 0.10)), low = smoothstep(0.0, ${BASE}.0, p.y); return mix(vec3(0.90, 0.17, 0.02), vec3(1.0, 0.62, 0.16), smoothstep(0.30, 0.66, a + low * 0.12)) * 1.15 + vec3(0.7, 0.55, 0.35) * smoothstep(0.55, 0.85, a + low * 0.12); }
float gone(vec2 uv) { int n = int(texture(uShapes, uv).r * 255.0 + 0.5); return n > 0 && n < ${MOST} ? uGone[n] : 0.0; }
vec3 steel(vec2 p) { vec2 uv = p / uSize; vec4 h = texture(uHeat, uv); vec4 s = texture(uSteel, uv); float shine = exp(-abs(p.y - 120.0 - 50.0 * (s.a - 0.5)) / 110.0); return (s.rgb * (0.62 + 0.75 * shine)) * stain(h.y) ; }
void main() {
  vec2 p = vUv * uSize; float d = texture(uInk, vUv).x; vec4 h = texture(uHeat, vUv); vec3 c = steel(p);
  // The torch lights the plate up round it.
  vec2 to = p - uTorch.xy; float l2 = dot(to, to); c += c * vec3(0.75, 0.88, 1.0) * uTorch.z * 9.0 / (1.0 + l2 / 260.0) + vec3(0.55, 0.75, 1.0) * uTorch.z * (exp(-l2 / 14.0) * 3.0 + exp(-sqrt(l2) / 16.0) * 0.40);
  float out1 = p.y < ${BASE}.0 ? gone(vUv) : 0.0, rim = 0.0;
  // Light from the furnace comes round the edges of the holes.
  if (d > 0.0 && d < 26.0 && p.y < ${BASE}.0) { vec2 way = texture(uInk, vUv).yz, in1 = (p - way * (d + 3.0)) / uSize; rim = smoothstep(0.0, 0.5, gone(in1)); c += vec3(1.0, 0.42, 0.10) * rim * (exp(-d / 1.3) * 0.75 + exp(-d / 9.0) * 0.17); }
  if (out1 > 0.0) {
    float in1 = smoothstep(0.6, -0.6, d); vec3 b = furnace(p);
    // The plate's thick, so at the top and the left you see the side of the cut.
    float wall = max(texture(uInk, (p - vec2(3.0, 5.5)) / uSize).x, texture(uInk, (p - vec2(1.5, 2.7)) / uSize).x); b = mix(b, vec3(0.42, 0.13, 0.05) * (0.7 + 0.8 * noise(vec2(p.x * 1.6 - p.y * 0.8, 3.0))) + hot(h.x), smoothstep(-0.8, 0.8, wall));
    // The letter on its way down.
    float fall = max(out1 - 0.12, 0.0); vec2 q = p - vec2(12.0 * fall, 620.0 * fall * fall); if (out1 < 1.2 && texture(uInk, q / uSize).x < -0.6 && texture(uShapes, q / uSize).r == texture(uShapes, vUv).r) b = steel(q) * (0.9 - 0.5 * min(out1, 1.0)) + hot(texture(uHeat, q / uSize).x) + vec3(1.0, 0.4, 0.1) * exp((texture(uInk, q / uSize).x + 0.6) / 1.5) * 0.6; c = mix(c, b, in1);
  } else if (h.z > 0.0) c = mix(c, furnace(p) * 1.25, h.z * smoothstep(1.7, 0.5, abs(d)));
  c += hot(h.x) * (out1 > 0.0 ? 0.25 : 1.0);
  if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.4, uCaret.z * 0.5); float k = length(max(q, 0.0)); c = mix(c, vec3(0.75, 0.92, 1.0), smoothstep(1.0, 0.0, k)) + vec3(0.15, 0.35, 0.60) * exp(-k / 5.0) * 0.6; }
  if (p.y > ${BASE}.0) c *= 1.0 - 0.45 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a;
  c *= 1.0 - 0.32 * dot(vUv - 0.5, vUv - 0.5) * 1.8; c = c / (1.0 + max(c - 0.75, 0.0) * 0.6); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 150.0, 1);
}`;
// #endregion look

const INSIDE = `uniform sampler2D uInk; uniform vec2 uSize; void main() { outColor = vec4(texture(uInk, vUv).x < 0.0 && vUv.y * uSize.y < ${BASE - 8}.0 ? 1.0 : 0.0); }`;
// #region path
let clock = 0, calm = 0, edited = true, all = true, shapes = null, jobs = [], torch = { x: 200, y: 60, on: 0, job: null, at: 0, i: 0 }, hand = null, sparks = [], owed = 0;
/** Work out what has to be cut after an edit. A letter that's already been cut out in just this place stays cut out. */
function plan(sim, k, W, H) {
  sim.run(k.inside, k.grid, { uInk: k.ink.map, uSize: [W, H] }); const w = k.grid.w, h = k.grid.h, raw = sim.read(k.grid), grid = new Uint8Array(w * h); for (let i = 0; i < grid.length; i++) grid[i] = raw[i * 4] > 127 ? 1 : 0;
  const got = outlines(grid, w, h), old = shapes, same = new Uint32Array(got.sizes.length), data = new Uint8Array(w * h * 4), was = (i) => old && old.w === w && old.labels[i] && old.gone[old.labels[i]] > 0; for (let i = 0; i < grid.length; i++) { const l = got.labels[i]; if (l && was(i)) same[l]++; data[i * 4] = l; data[i * 4 + 1] = !l && was(i) ? 255 : 0; }
  const gone = new Float32Array(MOST); for (let l = 1; l < got.sizes.length && l < MOST; l++) if (!all && same[l] > got.sizes[l] * 0.985) gone[l] = 9; all = false;
  shapes = { ...got, gone, w }; jobs = got.loops.filter((o) => o.label < MOST && !gone[o.label]).sort((a, b) => a.label - b.label || b.length - a.length); shapes.far = jobs.reduce((n, o) => n + o.length, 0); torch.job = null; sparks = sparks.slice(-60);
  // Go along the lines of text from left to right, and not in the order that the letters were found.
  const box = new Map(); for (const o of jobs) for (const p of o.points) { const b = box.get(o.label) ?? [1e9, 1e9, 0]; b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[1]); box.set(o.label, b); } const line = parseFloat(getComputedStyle(words).lineHeight) || 100, top = words.offsetTop, row = (l) => { const b = box.get(l); return Math.floor(((b[1] + b[2]) / 2 - top) / line); }; jobs.sort((a, b) => row(a.label) - row(b.label) || box.get(a.label)[0] - box.get(b.label)[0] || a.label - b.label || b.length - a.length);
  const gl = sim.gl; gl.bindTexture(gl.TEXTURE_2D, k.shapes.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
}
/** Move the torch on by some pixels. It gives back the bits of line it went along. */
function follow(far) {
  const went = []; let guard = 0; while (far > 0 && guard++ < 400) {
    if (!torch.job) { torch.job = jobs.shift(); torch.i = 0; if (!torch.job) { torch.on = 0; break; } torch.jump = true; }
    const pts = torch.job.points, to = pts[torch.jump ? 0 : torch.i + 1]; if (!to) { const l = torch.job.label; torch.job = null; if (!jobs.some((o) => o.label === l)) shapes.gone[l] = 0.001; continue; }
    const dx = to[0] - torch.x, dy = to[1] - torch.y, l = Math.hypot(dx, dy), speed = torch.jump ? 5 : 1, go = Math.min(l, far * speed), from = [torch.x, torch.y]; if (l > 0) { torch.x += dx / l * go; torch.y += dy / l * go; } far -= Math.max(go / speed, 0.02);
    torch.on = torch.jump ? 0 : 1; if (!torch.jump) went.push([from, [torch.x, torch.y]]); if (go >= l - 1e-4) { if (torch.jump) torch.jump = false; else torch.i++; }
  } return went;
}
// #endregion path

// #region sparks
function throwSparks(n, x, y, vx, vy) { for (let i = 0; i < n && sparks.length < 260; i++) { const a = Math.random() * 6.283, v = 60 + 330 * Math.random() ** 2; sparks.push({ x, y, vx: Math.cos(a) * v - vx * 0.35, vy: Math.sin(a) * v - 90 - vy * 0.35, t: 0, life: 0.35 + Math.random() * 0.85, w: 0.9 + Math.random() * 1.1 }); } }
function fly(dt, W) {
  const lines = []; for (const s of sparks) { s.t += dt; s.vy += 820 * dt; s.vx *= 1 - 0.8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.y > BASE + 8 && s.vy > 0 && s.x > 24 && s.x < W - 24) { s.y = BASE + 8; s.vy *= -0.42; s.vx *= 0.8; } const k = Math.max(0, 1 - s.t / s.life), b = k * 1.7, len = 0.030; lines.push([s.x - s.vx * len, s.y - s.vy * len, s.x, s.y, s.w * (0.6 + 0.6 * k), b, b * (0.28 + 0.55 * k), b * (0.05 + 0.5 * k * k)]); }
  sparks = sparks.filter((s) => s.t < s.life); return lines;
}
// #endregion sparks

// #region run
const caret = () => { if (document.activeElement !== words) return [0, 0, 0]; const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return [0, 0, 0]; const r = s.getRangeAt(0), b = r.getClientRects()[0], c = canvas.getBoundingClientRect(), size = parseFloat(getComputedStyle(words).fontSize); if (!b) return [words.offsetLeft + 2, words.offsetTop + size * 0.1, size * 0.85]; return [b.left - c.left, b.top - c.top + b.height * 0.12, b.height * 0.76]; };
const scene = pageScene(canvas, page, {
  name: 'cut-steel', status: $('status'), onPlain: () => { again.hidden = true; words.style.caretColor = 'auto'; },
  setup({ sim, W, H, w }) {
    const gw = Math.round(W), gh = Math.round(H), k = { ink: new InkDistance(sim, W, H, 1.5, 0), inside: sim.program(INSIDE), heat: sim.program(HEAT), look: sim.program(LOOK), grid: sim.target(gw, gh), shapes: sim.target(gw, gh, 'rgba8', 'nearest'), warm: sim.pair(gw, gh, 'rgba16f'), steel: sim.target(Math.round(W * 2), Math.round(H * 2)), finish: new SharpFinish(sim, W, H, w, 2.1), quads: new SparkQuads(sim, 300) };
    const once = sim.program(STEEL); sim.run(once, k.steel, { uSize: [W, H] }); sim.gl.deleteProgram(once.p); edited = all = true; shapes = null;
    k.free = () => { k.ink.free(); k.finish.free(); k.quads.free(); sim.free(k.grid, k.shapes, k.warm, k.steel); for (const p of [k.inside, k.heat, k.look]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (!still) clock += dt; let fresh = 0; if (edited) { edited = false; fresh = shapes ? 1 : 2; k.ink.update(tex); plan(sim, k, W, H); if (still) { jobs = []; for (let l = 1; l < Math.min(MOST, shapes.sizes.length); l++) shapes.gone[l] = 9; } }
    // A lot of words get a faster torch, so that it's never more than about 25 seconds.
    const speed = Math.max(160 + 9 * pace.valueAsNumber, shapes.far / 25), busy = jobs.length > 0 || !!torch.job, went = hand ? hand.path.splice(0) : still ? [] : follow(speed * Math.min(dt, 0.1)); if (hand) { torch.on = 1; [torch.x, torch.y] = hand.at; if (!went.length) went.push([hand.at, hand.at]); }
    if (busy) calm = 0; if (torch.on && !still) { owed += dt * 170; const n = Math.floor(owed); owed -= n; const last = went.at(-1), vx = last ? (last[1][0] - last[0][0]) * 60 : 0, vy = last ? (last[1][1] - last[0][1]) * 60 : 0; throwSparks(Math.min(n, 26), torch.x, torch.y, Math.max(-300, Math.min(300, vx)), Math.max(-300, Math.min(300, vy))); }
    // One step of the heat for each piece of line that the torch went along, so that corners don't get cut off.
    const parts = []; for (const s of went) { const l = parts.at(-1), a = l && Math.abs((l[1][0] - l[0][0]) * (s[1][1] - s[0][1]) - (l[1][1] - l[0][1]) * (s[1][0] - s[0][0])); const joined = l && l[1][0] === s[0][0] && l[1][1] === s[0][1]; if (joined && (parts.length >= 12 || a < 1.2 && Math.hypot(s[1][0] - l[0][0], s[1][1] - l[0][1]) < 14)) l[1] = s[1]; else parts.push([s[0], s[1]]); } if (!parts.length) parts.push(null);
    for (const [i, s] of parts.entries()) { sim.run(k.heat, k.warm.write, { uOld: k.warm.read, uInk: k.ink.map, uShapes: k.shapes, uSize, uFrom: s?.[0] ?? [0, 0], uTo: s?.[1] ?? [0, 0], uDt: still ? 9 : Math.min(dt, 0.2) / parts.length, uOn: s ? 1 : 0, uDeep: hand ? 0 : 1, uNew: i ? 0 : fresh }); k.warm.swap(); }
    for (let l = 1; l < MOST; l++) if (shapes.gone[l] > 0 && shapes.gone[l] < 9) { shapes.gone[l] += dt; calm = Math.min(calm, REST - 6); }
    const lines = fly(Math.min(dt, 0.1), W), flick = 0.86 + 0.14 * Math.sin(clock * 31) * Math.sin(clock * 17);
    sim.run(k.look, k.finish.scene, { uPage: tex, uInk: k.ink.map, uShapes: k.shapes, uHeat: k.warm.read, uSteel: k.steel, uSize, uTorch: [torch.x, torch.y, torch.on * flick], uCaret: caret(), uClock: clock, 'uGone[0]': { list: shapes.gone, size: 1 } }); k.quads.draw(k.finish.scene, lines, W, H); sim.run(k.finish.show, null, { uScene: k.finish.scene, uPage: tex, uFrom: BASE / H, uTint: [1, 1, 1] });
    return !still && (calm < REST || sparks.length > 0) || !!hand;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, Math.min(e.clientY - r.top, BASE - 6)]; };
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words) return; down = at(e); });
addEventListener('pointermove', (e) => { if (!down) return; const p = at(e); if (!hand) { if (Math.hypot(p[0] - down[0], p[1] - down[1]) < 6) return; hand = { at: down, path: [] }; torch.job && jobs.unshift(torch.job); torch.job = null; } if (hand.path.length < 60) hand.path.push([hand.at, p]); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { down = null; if (hand) { hand = null; torch.on = 0; wake(); } });
fitType(words, { most: 94, least: 50, room: () => 376, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the plate, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); edited = all = true; shapes = null; wake(); });
// #endregion hand
window.__plate = { get frames() { return scene.frames; }, get left() { return jobs.length + (torch.job ? 1 : 0); }, get shapes() { return shapes; }, get sparks() { return sparks.length; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The outline goes all the way round, and round the hole', expect: 'pass', why: 'Draw a big "O", bring its picture down to a grid, and follow the lines round it in plain script',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:120px;height:120px;color:#fff;text-align:center;font:900 120px/120px system-ui,sans-serif">O</div>', 120, 120), im = pixels(f), s = im.width / 120, g = new Uint8Array(120 * 120); for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) g[y * 120 + x] = im.data[(Math.floor((y + 0.5) * s) * im.width + Math.floor((x + 0.5) * s)) * 4 + 3] > 127; const got = outlines(g, 120, 120), closed = got.loops.every((o) => { const a = o.points[0], b = o.points.at(-1); return a[0] === b[0] && a[1] === b[1]; }); return need(got.loops.length === 2 && got.sizes.length === 2 && closed, `One shape with two lines, ${got.loops.map((o) => o.length.toFixed(0)).join(' and ')} px long, and both of them join up.`); } },
  { name: 'Two letters are two pieces', expect: 'pass', why: 'Do the same with "il" and count the pieces that would fall out',
    run: async () => { const g = new Uint8Array(40 * 40); for (let y = 0; y < 40; y++) for (const [x0, x1, y0, y1] of [[5, 12, 4, 9], [5, 12, 14, 36], [22, 30, 4, 36]]) if (y >= y0 && y < y1) g.fill(1, y * 40 + x0, y * 40 + x1); const got = outlines(g, 40, 40); return need(got.sizes.length === 4 && got.loops.length === 3, `${got.sizes.length - 1} pieces: the dot, the rest of the i, and the l. They're ${got.sizes.slice(1).join(', ')} squares big.`); } },
];
runTests($('tests'), supported ? tests : []);
