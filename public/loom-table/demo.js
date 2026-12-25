// A table of checkboxes that's the pattern for a loom. Each row's one pass of the shuttle, and the cloth comes off the loom under it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('loom'), page = $('page'), table = $('draft'), boxes = [...table.querySelectorAll('input')], rowsOf = [...table.tBodies[0].rows], colours = ['warp', 'weft', 'stripe'].map($), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const N = 8, KEPT = 64, FELL = 176, PICK = 6.0, ENDS = 64;      // the pattern's 8 by 8, how many rows of cloth are kept, where the newest one is, how tall a row is, and how many threads go across

// #region draft
/** Patterns as eight rows of eight. 1 means the thread that runs up the cloth is on top there. */
export const PATTERNS = {
  Plain: (x, y) => (x + y) % 2,
  Twill: (x, y) => (x + y) % 4 < 2,
  Herringbone: (x, y) => ((x < 4 ? x : 7 - x) + y) % 4 < 2,
  Diamond: (x, y) => { const d = Math.abs(x - 3.5) + Math.abs(y - 3.5); return d % 4 < 2; },
  Basket: (x, y) => ((x >> 1) + (y >> 1)) % 2,
  Zigzag: (x, y) => (x + (y < 4 ? y : 7 - y)) % 4 < 2,
};
/** A row can only hold if it goes over some threads and under others. */
export const loose = (row) => row.every(Boolean) || !row.some(Boolean);
const draft = () => rowsOf.map((r) => [...r.querySelectorAll('input')].map((b) => +b.checked));
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
function check() { const bad = draft().flatMap((r, i) => loose(r) ? [i + 1] : []); $('news').textContent = bad.length ? `Row ${bad.join(' and ')} won't hold: it needs over and under` : ''; }
table.addEventListener('change', () => { $('pattern').value = ''; check(); wake(); });
$('pattern').addEventListener('change', () => { const f = PATTERNS[$('pattern').value]; if (!f) return; rowsOf.forEach((r, y) => r.querySelectorAll('input').forEach((b, x) => { b.checked = !!f(x, y); })); check(); wake(); });
const dye = () => { page.style.setProperty('--up', colours[0].value); page.style.setProperty('--across', colours[1].value); }; for (const c of colours) c.addEventListener('input', () => { dye(); wake(); }); dye();
// Drag across the boxes to fill in a line of them.
let brush = null; table.addEventListener('pointerdown', (e) => { const b = e.target.closest('input'); if (b) brush = { to: !b.checked, id: e.pointerId, last: b }; });
addEventListener('pointermove', (e) => { if (!brush || brush.id !== e.pointerId) return; const b = document.elementFromPoint(e.clientX, e.clientY); if (b === brush.last || !boxes.includes(b)) return; if (brush.last && brush.last.checked !== brush.to) { brush.last.checked = brush.to; brush.first = true; } brush.last = b; b.checked = brush.to; brush.drew = true; $('pattern').value = ''; check(); wake(); });
table.addEventListener('click', (e) => { if (brush?.drew && e.target.matches('input')) e.preventDefault(); }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => setTimeout(() => { brush = null; }));
page.addEventListener('submit', (e) => e.preventDefault());
// #endregion draft

// #region cloth
// The cloth that's been made is a small picture: a row for each pass, with which threads were on top, and a second one for the colour. Changing the pattern doesn't change what's already made.
const made = new Uint8Array(ENDS * KEPT * 4); let head = 0, passes = 0;
/** One pass of the shuttle, written into the cloth. */
export function weave(out, at, row, weft, width) { for (let x = 0; x < width; x++) { const i = (at * width + x) * 4; out[i] = weft[0]; out[i + 1] = weft[1]; out[i + 2] = weft[2]; out[i + 3] = row[x % row.length] ? 255 : 0; } }
const weftFor = (n) => rgb((Math.floor(n / 4) % 3 === 2 ? colours[2] : colours[1]).value).map((v) => Math.round(v ** (1 / 2.2) * 255));
function pass() { const d = draft(); weave(made, head, d[passes % N], weftFor(passes), ENDS); head = (head + 1) % KEPT; passes++; }
// #endregion cloth

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region loom
const LOOM = COMMON + `
uniform sampler2D uPage, uMade; uniform vec2 uSize; uniform vec3 uWarp, uNow; uniform float uHead, uBeat, uShed, uShuttle, uRow[8], uNext[8], uSlide;
const float ENDS = ${ENDS}.0, KEPT = ${KEPT}.0, FELL = ${FELL}.0, PICK = ${PICK.toFixed(1)};
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 wood(vec2 p, vec3 a, vec3 b) { float g = noise(vec2(p.x * 0.014 + 0.5 * noise(p * 0.03), p.y * 0.22)), f = noise(vec2(p.x * 0.06, p.y * 1.7)); return mix(a, b, g * 0.7 + f * 0.3); }
// A thread, lit like a soft cylinder, with a twist in it. a's how far across it you are, from -1 to 1, and l's how far along.
vec3 yarn(vec3 c, float a, float l, float id) { float z = sqrt(max(0.0, 1.0 - a * a)), tw = 0.5 + 0.5 * sin((l * 1.35 + a * 2.0) * 1.0 + id * 2.4), fuzz = noise(vec2(l * 0.8 + id * 9.0, a * 3.0 + id)); return c * (0.36 + 0.74 * z) * (0.80 + 0.20 * tw + 0.18 * (fuzz - 0.5)) + c * 0.12 * smoothstep(0.75, 1.0, z) * tw; }
void main() {
  vec2 p = vUv * uSize; float edge = 24.0, across = uSize.x - edge * 2.0, end = across / ENDS, X = (p.x - edge) / end, id = floor(X), a = (fract(X) - 0.5) * 2.0; bool in1 = X > 0.0 && X < ENDS; vec3 c = wood(p, vec3(0.13, 0.065, 0.035), vec3(0.30, 0.16, 0.085)) * (0.8 + 0.3 * vUv.y); int col = int(mod(id, 8.0));
  float reed = mix(76.0, FELL - 13.0, uBeat);
  if (in1 && p.y > 20.0 && p.y < FELL) {
    // The threads that haven't been woven yet. Half go up and half go down, and that leaves a gap for the shuttle.
    float up = mix(uRow[col], uNext[col], uShed) * 2.0 - 1.0, k = clamp((FELL - p.y) / (FELL - 58.0), 0.0, 1.0), open = up * k * (1.0 - smoothstep(0.0, 1.0, (58.0 - p.y) / 40.0)); vec3 dark = vec3(0.035, 0.022, 0.018); c = dark; float w = 0.40 + 0.16 * open; float d = abs(a) / (w * 2.0); vec3 t = yarn(uWarp, a / (w * 2.0), p.y * 0.9, id) * (0.66 + 0.44 * open); c = mix(c, t, smoothstep(1.0, 0.82, d));
    // The shuttle goes over the threads that are down and under the ones that are up, and it leaves its thread behind it.
    float sy = FELL - 40.0; vec2 s = p - vec2(edge + across * uShuttle, sy); bool over = open < 0.0 || d > 1.0; float trail = abs(p.y - mix(sy, FELL - 3.0, uBeat) - 2.0 * sin(p.x * 0.03)); bool laid = uSlide > 0.0 ? p.x < edge + across * uShuttle : p.x > edge + across * uShuttle; if (over && laid && trail < 2.3) c = yarn(uNow, trail / 2.3, p.x, 3.0); float hull = max(abs(s.y) - 9.0 * (1.0 - s.x * s.x / 2500.0), abs(s.x) - 50.0); if (over && uShuttle > -0.25 && uShuttle < 1.25 && hull < 1.0) { vec3 b = wood(s * vec2(1.0, 2.0) + 40.0, vec3(0.55, 0.30, 0.12), vec3(0.90, 0.62, 0.32)) * (1.15 - s.y * 0.06); float hole = box(s, vec2(22.0, 4.2), 4.0); b = mix(b, yarn(uNow, s.y / 4.2, s.x * 4.0, 1.0) * (0.8 + 0.3 * sin(s.x * 2.3)), smoothstep(0.5, -0.5, hole)); c = mix(c, b, smoothstep(0.6, -0.6, hull)); }
    // Heddles, which are wires that lift the threads, and the frames they hang from.
    for (int f = 0; f < 2; f++) { float at = f == 0 ? 40.0 : 57.0; if (mod(id, 2.0) != float(f)) continue; float lift = up * 5.0, eye = length(vec2(a * end * 0.5, p.y - at + lift)); if (abs(a) * end < 0.9 && abs(p.y - at) < 16.0) c = vec3(0.62, 0.66, 0.70) * (0.8 + 0.3 * up); c = mix(c, vec3(0.82, 0.85, 0.88), smoothstep(0.6, 0.0, abs(eye - 2.0) - 0.5)); }
  }
  // The cloth. Every crossing looks up which thread's on top, and that thread bulges.
  float roll = uSize.y; if (p.y >= FELL && p.y < 372.0 && p.x > edge - 5.0 && p.x < edge + across + 5.0) {
    float y = (p.y - FELL) / PICK + uSlide * 0.0, row = floor(y), b = (fract(y) - 0.5) * 2.0; float r = mod(uHead - 1.0 - row + KEPT * 4.0, KEPT); vec4 m = texelFetch(uMade, ivec2(int(clamp(id, 0.0, ENDS - 1.0)), int(r)), 0); vec3 wf = pow(m.rgb, vec3(2.2)); bool top = m.a > 0.5; float wave = noise(vec2(p.x * 0.012, y * 0.05)) * 0.16;
    if (!in1) { float e = X < 0.0 ? -X * end : (X - ENDS) * end; c = e < 4.5 * sqrt(max(0.0, 1.0 - b * b)) ? yarn(wf, b, p.x, row) * 0.9 : c * 0.6; }
    else { float along = top ? b : a, side = top ? a : b, bulge = 1.0 - 0.42 * along * along; vec3 t = top ? yarn(uWarp, side * 0.94, (y + 40.0) * PICK, id) : yarn(wf, side * 0.94, p.x, row + r); c = t * bulge * (0.98 + wave); }
    c *= 1.0 + 0.10 * smoothstep(20.0, 0.0, p.y - FELL); c *= 1.0 - 0.62 * smoothstep(318.0, 372.0, p.y);
  }
  // It winds on to a beam at the bottom.
  if (p.y > 352.0 && p.y < 392.0) { float v = (p.y - 372.0) / 20.0, z = sqrt(max(0.0, 1.0 - v * v)); vec3 b = wood(p + vec2(0, 300), vec3(0.42, 0.22, 0.10), vec3(0.78, 0.50, 0.26)) * (0.30 + 0.75 * z - 0.16 * v); b += vec3(1.0, 0.9, 0.75) * 0.16 * smoothstep(0.12, 0.0, abs(v + 0.45)); if (v > -0.15 || !in1) c = b; else c *= 0.75; c *= 1.0; }
  // The reed's a comb that beats each new row down.
  float ry = p.y - reed; if (abs(ry) < 34.0 && p.x > 8.0 && p.x < uSize.x - 8.0) { if (abs(ry) < 13.0 && in1) { float wire = abs(fract(X * 0.5) - 0.5); c = mix(c, vec3(0.70, 0.72, 0.74) * (0.6 + 0.4 * smoothstep(0.0, 0.1, wire)), 0.72 * smoothstep(0.10, 0.05, wire)); } for (int k = 0; k < 2; k++) { float by = ry + (k == 0 ? 18.0 : -18.0), h = 6.0; if (abs(by) < h + 4.0) { c *= by > 0.0 ? 1.0 - 0.45 * exp(-max(by - h, 0.0) / 2.5) : 1.0; float v = by / h; if (abs(v) < 1.0) c = wood(p * vec2(1, 1.3) + float(k) * 90.0, vec3(0.50, 0.27, 0.12), vec3(0.86, 0.58, 0.31)) * (0.55 + 0.55 * sqrt(1.0 - v * v) - 0.18 * v); } } }
  // The frame on both sides, and the pattern card below.
  float fx = min(p.x, uSize.x - p.x); if (fx < 13.0 && p.y < 396.0) { float v = (fx - 6.5) / 6.5; c = wood(p.yx * vec2(1, 1) + 20.0, vec3(0.30, 0.15, 0.07), vec3(0.60, 0.35, 0.17)) * (0.45 + 0.6 * sqrt(max(0.0, 1.0 - v * v))); } if (p.y < 20.0) { float v = (p.y - 9.0) / 11.0; c = wood(p, vec3(0.34, 0.17, 0.08), vec3(0.66, 0.40, 0.20)) * (0.40 + 0.65 * sqrt(max(0.0, 1.0 - v * v))); }
  c = pow(max(c, 0.0), vec3(0.80)); vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion loom

// #region run
// One pass: the threads part, the shuttle goes across, and the reed comes down.
let running = !reduced.matches, phase = 0, tex2 = null, dirty = true, stirred = true, left = 0; const LIMIT = 90;
const wake = () => { stirred = true; left = LIMIT; scene.wake(); }, ease = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
$('go').addEventListener('click', () => { running = !running; label(); if (running) phase = phase || 0.001; wake(); }); $('one').addEventListener('click', () => { running = false; label(); if (reduced.matches) { pass(); dirty = true; } else once = true; wake(); });
const label = () => { go.textContent = running ? 'Stop' : 'Weave'; }; let once = false;
function upload(gl) { gl.activeTexture(gl.TEXTURE0); if (!tex2) { tex2 = { tex: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_2D, tex2.tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); } gl.bindTexture(gl.TEXTURE_2D, tex2.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ENDS, KEPT, 0, gl.RGBA, gl.UNSIGNED_BYTE, made); }
for (let i = 0; i < KEPT; i++) pass();
const scene = pageScene(canvas, page, {
  name: 'loom-table', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.4), loom: sim.program(LOOM) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.loom.p); if (tex2) sim.gl.deleteTexture(tex2.tex); tex2 = null; }; tex2 = null; dirty = true; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    if (running && left <= 0 && !stirred) { running = false; label(); }
    if (running || once || phase > 0) { phase += Math.min(dt, 0.12) / 0.62; left -= dt; if (phase >= 1) { pass(); dirty = true; phase = running ? phase - 1 : 0; once = false; } }
    if (dirty || !tex2) { upload(sim.gl); dirty = false; } const d = draft(), t = phase, way = passes % 2 ? -1 : 1, x = ease(0.16, 0.66, t), shuttle = -0.3 + 1.6 * (way > 0 ? x : 1 - x), beat = t < 0.62 ? 0 : t < 0.86 ? ease(0.62, 0.86, t) : 1 - ease(0.86, 1, t);
    // The row that's being made has a mark beside it.
    rowsOf.forEach((r, i) => { const on = i === passes % N; if ((r.dataset.on === '1') !== on) r.dataset.on = on ? '1' : '0'; });
    k.finish.run(k.loom, { uPage: tex, uMade: tex2, uSize: [W, H], uWarp: rgb(colours[0].value), uNow: weftFor(passes).map((v) => (v / 255) ** 2.2), uHead: head, uBeat: beat, uShed: 1 - ease(0, 0.16, t), uShuttle: shuttle, uSlide: way, uRow: { size: 1, list: d[passes % N] }, uNext: { size: 1, list: d[(passes + N - 1) % N] } }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || running || once || phase > 0;
  },
});
left = 25; label(); check();
// #endregion run
window.__loom = { get frames() { return scene.frames; }, get passes() { return passes; }, get running() { return running; }, set running(v) { running = v; label(); wake(); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Every pattern in the menu holds together', expect: 'pass', why: 'Make each of the six patterns, and look for a row or a column that never goes from over to under', run: async () => { const bad = []; for (const [n, f] of Object.entries(PATTERNS)) { const g = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => !!f(x, y))); if (g.some(loose) || g[0].some((_, x) => loose(g.map((r) => r[x])))) bad.push(n); } return need(!bad.length, bad.length ? `${bad.join(', ')} would fall apart.` : 'All six hold.'); } },
  { name: 'A pass weaves the row it was given', expect: 'pass', why: 'Weave one row of a small piece of cloth and read it back, along with the row next to it', run: async () => { const out = new Uint8Array(16 * 3 * 4), row = [1, 0, 0, 1, 1, 0, 1, 0]; weave(out, 1, row, [10, 20, 30], 16); let ok = 0; for (let x = 0; x < 16; x++) if (out[(16 + x) * 4 + 3] === (row[x % 8] ? 255 : 0) && out[(16 + x) * 4 + 2] === 30 && out[x * 4 + 3] === 0) ok++; return need(ok === 16, `${ok} of 16 threads are right, and the row above is still empty.`); } },
  { name: 'It can tell when a row won\'t hold', expect: 'pass', why: 'Ask about a row with every box ticked, one with none and one with a single tick', run: async () => need(loose([1, 1, 1]) && loose([0, 0, 0]) && !loose([0, 1, 0]), 'All ticked and none ticked are loose, and one tick holds.') },
];
runTests($('tests'), supported ? tests : []);
