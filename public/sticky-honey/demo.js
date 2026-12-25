// position: sticky, made of honey. The browser sticks the headings, and the shader pulls strings of honey off them.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('board'), page = $('page'), menu = $('menu'), order = $('order'), heads = [...menu.querySelectorAll('h3')], reduced = matchMedia('(prefers-reduced-motion: reduce)'), SLOTS = 11;

// #region stuck
/** Where a sticky heading is, from the top of the scroller: where it belongs, unless that's off the top, and never past the end of its own section. */
export const stuckAt = (belongs, end, tall) => Math.min(Math.max(belongs, 0), end - tall);
const where = () => { const top = menu.scrollTop; return heads.map((h) => { const s = h.parentElement; return { y: stuckAt(s.offsetTop - top, s.offsetTop + s.offsetHeight - top, h.offsetHeight), h: h.offsetHeight, stuck: s.offsetTop < top - 0.5 }; }); };
// #endregion stuck

// #region strings
const luck = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
/** A string's stuck to the heading at one end and to a row at the other. It stretches as the row's pulled out, and then it snaps. */
export class Strings {
  constructor(seed = 1) { this.list = Array.from({ length: SLOTS }, (_, i) => ({ x: (i + 0.5 + (luck(i * 3 + seed) - 0.5) * 0.7) / SLOTS, thick: 2.6 + 5.4 * luck(i * 7 + seed), most: 40 + 150 * luck(i * 11 + seed) ** 2, row: null, wait: 0, long: 0, gone: 0, was: 0, sway: 0 })); }
  /** `edge` is the bottom of the heading and `scroll` is how far the list has gone, both in pixels. True while something still moves. */
  step(edge, scroll, on, dt) {
    let busy = false; for (const s of this.list) {
      if (s.gone > 0) { s.gone = Math.max(0, s.gone - dt * 2.6); busy = true; }
      if (!on) { if (s.long > 3 && !s.gone) { s.gone = 1; s.was = s.long; } s.row = null; s.long = 0; s.wait = 0; continue; }
      s.row ??= edge + scroll + s.wait; const long = s.row - scroll - edge; if (long < 0) { s.row = edge + scroll; s.wait = 0; s.long = 0; continue; }
      if (s.wait) { if (long > s.wait + 26 + s.most * 0.4) { s.row = edge + scroll; s.wait = 0; s.long = 0; } continue; }
      s.long = long; if (long > s.most) { s.gone = 1; s.was = long; s.wait = long; s.long = 0; busy = true; }
    } return busy;
  }
}
const strings = new Strings();
// #endregion strings

// #region order
const count = () => { const n = menu.querySelectorAll('input:checked').length; order.textContent = n ? `Order ${n} ${n === 1 ? 'thing' : 'things'}` : 'Nothing yet'; }; menu.addEventListener('change', () => { count(); wake(); }); $('clear').addEventListener('click', () => { for (const c of menu.querySelectorAll('input')) c.checked = false; count(); }); page.addEventListener('submit', (e) => e.preventDefault()); count();
let gliding = false; menu.addEventListener('scrollend', () => { gliding = false; wake(); });
$('jump').addEventListener('change', (e) => { gliding = true; const i = Number(e.target.value); menu.scrollTo({ top: heads[i].parentElement.offsetTop + (i ? 1 : 0), behavior: reduced.matches ? 'instant' : 'smooth' }); });
// #endregion order

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region goo
// How far each pixel is from the edge of the honey. Headings, strings and blobs all run into each other.
const GOO = COMMON + `
uniform vec2 uSize; uniform vec4 uHead[${heads.length}], uString[${SLOTS}], uSnap[${SLOTS}]; uniform float uEdge, uSway;
float rounded(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float melt(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
void main() { vec2 p = vUv * uSize; float d = 90.0;
  for (int i = 0; i < ${heads.length}; i++) { vec4 h = uHead[i]; if (p.y < h.x - 40.0 || p.y > h.x + h.y + 50.0) continue; float n = float(i) * 37.0, lobe = noise(vec2(p.x * 0.045 + n, 1.5)), low = 3.0 + 13.0 * lobe * lobe + 3.0 * noise(vec2(p.x * 0.013 + n, 7.0)); vec2 mid = vec2(uSize.x * 0.5, h.x + h.y * 0.5 + low * 0.5 - 1.0), b = vec2(uSize.x * 0.5 - 9.0 + 3.0 * noise(vec2(p.y * 0.06, n)), h.y * 0.5 + low * 0.5 - 1.0); d = melt(d, rounded(p - mid, b, 17.0), 12.0); }
  for (int i = 0; i < ${SLOTS}; i++) { vec4 s = uString[i]; if (s.z > 1.0) { float k = clamp((p.y - uEdge) / s.z, -0.2, 1.1), x = s.x + uSway * sin(clamp(k, 0.0, 1.0) * 3.1416) * s.w; float w = s.y * (0.28 + 0.72 / (1.0 + s.z * 0.03)); w += s.y * 1.5 * exp(-max(k, 0.0) * s.z / 7.0) + s.y * 1.9 * exp(-max(1.0 - k, 0.0) * s.z / 6.0); float y = max(uEdge - p.y, p.y - uEdge - s.z - 3.0); vec2 q = vec2(max(abs(p.x - x) - w, 0.0), max(y, 0.0)); float e = y > 0.0 || abs(p.x - x) > w ? length(q) : max(abs(p.x - x) - w, y); d = melt(d, e, 9.0); }
    vec4 g = uSnap[i]; if (g.w > 0.0) { float up = g.z * (0.10 + 0.32 * g.w * g.w), r = g.y * (0.5 + 0.9 * g.w); vec2 a = p - vec2(g.x, uEdge + up); float drip = length(a) - r * 0.95; float stem = max(abs(p.x - g.x) - r * 0.45, max(uEdge - p.y, p.y - uEdge - up)); d = melt(d, min(drip, stem), 10.0); vec2 c = p - vec2(g.x, uEdge + g.z); d = melt(d, length(c * vec2(0.62, 1.0)) - g.y * 1.3 * g.w, 5.0); } }
  outColor = vec4(d, 0, 0, 1); }`;
// #endregion goo

// #region honey
const LOOK = COMMON + `
uniform sampler2D uPage, uGoo; uniform vec2 uSize; uniform float uLow, uScroll; uniform vec4 uHead[${heads.length}];
float D(vec2 p) { return texture(uGoo, p / uSize).r; }
float thick(float d) { float x = clamp(-d / 13.0, 0.0, 1.0); return 11.0 * sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x))); }
vec3 rows(vec2 p) { vec4 t = texture(uPage, clamp(p, vec2(1), uSize - 1.0) / uSize); vec3 board = vec3(0.30, 0.14, 0.06); return mix(board, t.rgb / max(t.a, 1e-3), t.a); }
void main() { vec2 p = vUv * uSize; float d = D(p); bool head = false; float down = 0.0, home = 0.0; if (p.y < uLow) for (int i = 0; i < ${heads.length}; i++) if (p.y > uHead[i].x - 1.0 && p.y < uHead[i].x + uHead[i].y + 1.0) { head = true; home = uHead[i].x - float(i) * 90.0; down = (p.y - uHead[i].x) / uHead[i].y; } vec3 c = head ? vec3(0.969, 0.925, 0.847) : rows(p); c *= c;
  if (p.y < uLow) { // Porridge-coloured card, with fibres, that scrolls with the list.
    vec2 q = p + vec2(0, uScroll); c *= 0.965 + 0.05 * noise(q * 0.8) + 0.03 * noise(q * vec2(0.05, 1.7)); c *= 1.05 - 0.22 * length((p - vec2(uSize.x * 0.3, 0.0)) / uSize);
    float s = D(p - vec2(5, 9)); c *= mix(vec3(1), vec3(0.62, 0.42, 0.24), 0.62 * smoothstep(10.0, -8.0, s)); c += vec3(0.55, 0.26, 0.02) * smoothstep(9.0, 0.0, abs(s + 5.0)) * smoothstep(-1.0, 4.0, d) * 0.55;
    if (d < 1.2) { vec2 e = vec2(1.3, 0); float h = thick(d); vec2 g = vec2(thick(D(p + e.xy)) - thick(D(p - e.xy)), thick(D(p + e.yx)) - thick(D(p - e.yx))) / 2.6; vec2 q2 = p - vec2(0, home); float a0 = noise(q2 * vec2(0.022, 0.050) + 3.0) + 0.45 * noise(q2 * vec2(0.055, 0.090) + 9.0), ax = noise((q2 + vec2(4, 0)) * vec2(0.022, 0.050) + 3.0) + 0.45 * noise((q2 + vec2(4, 0)) * vec2(0.055, 0.090) + 9.0) - a0, ay = noise((q2 + vec2(0, 4)) * vec2(0.022, 0.050) + 3.0) + 0.45 * noise((q2 + vec2(0, 4)) * vec2(0.055, 0.090) + 9.0) - a0; g += vec2(ax, ay) * 1.5 * smoothstep(0.0, 9.0, h); vec3 n = normalize(vec3(-g, 1.0)), r = reflect(vec3(0, 0, -1), n);
      vec3 under = rows(p + n.xy * 7.0); float ink = 0.0; if (head) { vec4 t = texture(uPage, (p - n.xy * 1.5) / uSize); ink = smoothstep(0.10, 0.75, 1.0 - t.r); under = vec3(0.95, 0.80, 0.52); } under *= under;
      vec3 k = under * exp(-vec3(0.022, 0.092, 0.32) * (h * (0.75 + 0.85 * a0) + 1.5)); float glow = max(dot(n.xy, normalize(vec2(0.45, 0.75))), 0.0); k += vec3(0.95, 0.42, 0.03) * (0.02 + 0.85 * glow * glow + 0.30 * smoothstep(0.35, 1.1, down) * a0) * (0.3 + 0.7 * h / 11.0); k *= 0.80 + 0.30 * max(dot(n, normalize(vec3(-0.45, -0.6, 0.7))), 0.0);
      // Bubbles that never made it out.
      if (head) { vec2 b0 = p - vec2(0, home), id = floor(b0 / 19.0), f = b0 - (id + 0.5 + (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7) * 19.0; float b = 0.8 + 1.8 * hash(id + 3.0), l = length(f); k += step(0.62, hash(id + 5.0)) * (0.20 * smoothstep(0.9, 0.0, abs(l - b)) + 0.5 * smoothstep(1.0, 0.0, length(f + b * 0.4))); k = mix(k, vec3(0.10, 0.018, 0.002), ink); }
      vec2 v = r.xy / (r.z + 1.0), z = (v - vec2(-0.26, -0.38)) * vec2(0.9, 1.0); float pane = max(abs(z.x), abs(z.y)), bar = min(abs(z.x), abs(z.y)); k += vec3(1.0, 0.96, 0.86) * (0.95 * smoothstep(0.15, 0.10, pane) * smoothstep(0.008, 0.022, bar) + 0.30 * smoothstep(0.05, 0.0, abs(v.y - 0.44)) + 0.20 * (1.0 - n.z) * (1.0 - n.z) + vec3(0.9, 0.62, 0.22) * 0.15 * (1.0 - ink) * smoothstep(0.10, 0.0, abs(v.y + 0.13 + 0.25 * v.x)) * smoothstep(2.0, 9.0, h)); c = mix(c, k, smoothstep(0.9, -0.6, d)); } }
  c = sqrt(max(c, 0.0)); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1); }`;
// #endregion honey

// #region run
let stirred = true, sway = 0, push = 0, last = 0; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'sticky-honey', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.3), look: sim.program(LOOK), goo: sim.program(GOO), map: sim.target(Math.round(W * 1.25), Math.round(H * 1.25), 'rgba16f', 'linear') }; k.free = () => { k.finish.free(); sim.free(k.map); sim.gl.deleteProgram(k.look.p); sim.gl.deleteProgram(k.goo.p); }; last = menu.scrollTop; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const at = where(), now = at.findLastIndex((h) => h.stuck), h = at[Math.max(now, 0)], edge = h.y + h.h + 6, scroll = menu.scrollTop, on = now >= 0; const busy = strings.step(edge, scroll, on, reduced.matches ? 1 : dt);
    const t = Math.min(dt, 0.04); push += ((scroll - last) * 9 - 120 * sway - 7 * push) * t; last = scroll; const here = String(Math.max(0, at.findLastIndex((a) => a.y < 8))); if ($('jump').value !== here && !gliding) $('jump').value = here; sway += push * t; const rocking = !reduced.matches && Math.abs(sway) + Math.abs(push) * 0.1 > 0.15; if (!rocking) sway = push = 0;
    const list = (f) => ({ size: 4, list: new Float32Array(strings.list.flatMap(f)) }), uHead = { size: 4, list: new Float32Array(at.flatMap((a) => [a.y, a.h, 0, 0])) };
    sim.run(k.goo, k.map, { uSize: [W, H], uHead, uEdge: edge, uSway: Math.max(-14, Math.min(14, sway)), uString: list((s, i) => [26 + s.x * (W - 52), s.thick, s.long, luck(i + 40) - 0.3]), uSnap: list((s) => [26 + s.x * (W - 52), s.thick, s.was, s.gone]) });
    k.finish.run(k.look, { uPage: tex, uGoo: k.map, uSize: [W, H], uHead, uLow: menu.offsetHeight, uScroll: scroll % 4096 }, { page: tex, from: menu.offsetHeight }); const more = stirred; stirred = false; return more || busy || rocking;
  },
}); menu.addEventListener('scroll', () => wake());
// #endregion run
window.__honey = { get frames() { return scene.frames; }, strings, where, menu };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The honey\'s where the heading is', expect: 'pass', why: 'Make a scroller off the page with two sticky headings, scroll it to nine places, and compare the page\'s sum with getBoundingClientRect()', run: async () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:100px;height:120px;overflow:auto'; d.innerHTML = '<section style="height:200px"><b style="display:block;height:40px;position:sticky;top:0"></b></section><section style="height:400px"><b style="display:block;height:40px;position:sticky;top:0"></b></section>'; document.body.append(d); try { let worst = 0; for (let y = 0; y <= 320; y += 40) { d.scrollTop = y; for (const s of d.children) { const real = s.firstChild.getBoundingClientRect().top - d.getBoundingClientRect().top; worst = Math.max(worst, Math.abs(real - stuckAt(s.offsetTop - d.offsetTop * 0 - y, s.offsetTop + s.offsetHeight - y, 40))); } } return need(worst < 0.6, `The furthest out it gets is ${worst.toFixed(2)} px.`); } finally { d.remove(); } } },
  { name: 'Strings stretch and then snap', expect: 'pass', why: 'Pull a row out from under a heading, 4 px at a time, for 200 px', run: async () => { const s = new Strings(5); s.step(50, 500, true, 0.016); let longest = 0, snapped = 0; for (let y = 500; y >= 300; y -= 4) { const before = s.list.map((v) => v.gone); s.step(50, y, true, 0.016); for (const [i, v] of s.list.entries()) { longest = Math.max(longest, v.long); if (v.gone > before[i]) snapped++; } } return need(snapped >= SLOTS && longest <= 194, `${snapped} snapped, and the longest got to ${longest.toFixed(0)} px.`); } },
  { name: 'Nothing\'s pulled going the other way', expect: 'pass', why: 'Slide a row under a heading for 200 px', run: async () => { const s = new Strings(5); let longest = 0; for (let y = 300; y <= 500; y += 4) { s.step(50, y, true, 0.016); longest = Math.max(longest, ...s.list.map((v) => v.long)); } return need(longest === 0, `The longest is ${longest} px.`); } },
];
runTests($('tests'), supported ? tests : []);
