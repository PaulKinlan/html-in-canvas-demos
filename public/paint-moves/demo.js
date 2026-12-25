// A view transition in wet paint. The browser works out the names, the timing and the delays, and the canvas pours the paint.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('palette'), page = $('page'), box = $('box'), says = $('says'), clocks = $('clocks'), pots = [...box.querySelectorAll('button')], COUNT = pots.length, names = pots.map((p, i) => `p${i + 1}`), reduced = matchMedia('(prefers-reduced-motion: reduce)');
const scoped = 'startViewTransition' in Element.prototype;

// #region clock
/** How far one named element has got, from 0 to 1. The browser runs an animation on a group it never shows, and this reads it. */
export function clock(scope, name) { const v = getComputedStyle(scope, `::view-transition-group(${name})`).getPropertyValue('--went'); return v === '' ? 1 : Number(v); }
// #endregion clock

// #region move
const boxOf = (el) => { const r = getComputedStyle(el); return { x: box.offsetLeft + el.offsetLeft + el.offsetWidth / 2, y: box.offsetTop + el.offsetTop + el.offsetHeight / 2, w: el.offsetWidth / 2, h: el.offsetHeight / 2, r: Math.min(parseFloat(r.borderTopLeftRadius), el.offsetWidth / 2, el.offsetHeight / 2) }; };
let from = [], to = [], words = [], went = pots.map(() => 1), jig = pots.map(() => 0), running = null, stirred = true;
const mix = (a, b, t) => a + (b - a) * t, spread = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t), r: mix(a.r, b.r, t) });
/** Change the layout inside a view transition, which runs on a box of names beside the canvas. */
function change(update) {
  const start = pots.map((p, i) => from[i] ? spread(from[i], to[i], Math.min(1, went[i])) : boxOf(p)); words = pots.map(boxOf); running?.skipTransition(); scene.kit?.keep?.(); const after = () => { update(); from = start; to = pots.map(boxOf); went = pots.map(() => 0); };
  if (reduced.matches || !scoped || !scene.stage) { after(); went = pots.map(() => 1); from = to; running = null; return wake(); }
  const vt = clocks.startViewTransition(after); running = vt; vt.ready.catch(() => {}); vt.updateCallbackDone.catch(() => {}); const end = () => { if (running === vt) { running = null; went = pots.map(() => 1); wake(); } }; vt.finished.then(end, end); wake();
}
const lay = (kind, open) => { box.className = `pots ${kind}`; for (const p of pots) { p.toggleAttribute('data-open', p === open); p.setAttribute('aria-pressed', p === open); } };
page.addEventListener('change', (e) => { if (e.target.name === 'lay') { const k = e.target.value; change(() => lay(k, null)); says.textContent = 'Tap a colour to pour it out'; } });
box.addEventListener('click', (e) => { const p = e.target.closest('button'); if (!p) return; const shut = p.hasAttribute('data-open'), kind = page.querySelector('input[name=lay]:checked').value; change(() => lay(shut ? kind : 'open', shut ? null : p)); says.textContent = shut ? 'Tap a colour to pour it out' : p.dataset.says; });
$('stir').addEventListener('click', () => change(() => { for (let i = pots.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); box.insertBefore(box.children[k], null); } })); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion move

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region pour
// Where the paint is: how far from its edge (x) and its colour (yzw). Blobs that come near each other run together, and so do their colours.
const POUR = COMMON + `
uniform vec2 uSize; uniform vec4 uBox[${COUNT}], uInk[${COUNT}], uMove[${COUNT}]; uniform float uTime;
float rounded(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() { vec2 p = vUv * uSize; float ripple = noise(p * 0.045 - uTime * 0.6) - 0.5, all_ = 0.0, near = 1e3, sum = 0.0, goo = 1.0; vec3 ink = vec3(0);
  for (int i = 0; i < ${COUNT}; i++) goo = max(goo, 1.0 + 13.0 * uMove[i].y);
  for (int i = 0; i < ${COUNT}; i++) { vec2 q = p - uBox[i].xy; vec4 m = uMove[i]; float a = atan(q.y, q.x), d = rounded(q, uBox[i].zw, m.x); d += m.z * sin(a * 3.0 + uTime * 13.0) * 2.4 + m.y * 5.0 * ripple * (i % 2 == 0 ? 1.0 : -1.0); near = min(near, d); all_ += exp(-d / goo); float w = exp(-max(d, -30.0) / (1.6 + goo * 0.42)); sum += w; ink += uInk[i].rgb * w; }
  float d = all_ > 1e-9 ? -goo * log(all_) : near; outColor = vec4(clamp(mix(near, d, step(near, 90.0)), -60.0, 90.0), ink / max(sum, 1e-9)); }`;
// What's left behind: a thin smear, which dries up.
const SMEAR = COMMON + `uniform sampler2D uWas, uPour; uniform float uDry; void main() { vec4 w = texture(uWas, vUv), n = texture(uPour, vUv); float on = smoothstep(1.5, -3.0, n.x); float a = max(w.a - uDry, 0.0); outColor = vec4(mix(w.rgb, sqrt(n.yzw), on), max(a, on)); }`;
const KEEP = `uniform sampler2D uPage; void main() { outColor = texture(uPage, vUv); }`;
// #endregion pour

// #region gloss
// The china never changes, so it's worked out once.
const PLATE = COMMON + `uniform vec2 uSize; void main() { vec2 p = vUv * uSize;
  float wave = noise(p * 0.012) + 0.4 * noise(p * 0.035), wx = noise((p + vec2(3, 0)) * 0.012) + 0.4 * noise((p + vec2(3, 0)) * 0.035) - wave, wy = noise((p + vec2(0, 3)) * 0.012) + 0.4 * noise((p + vec2(0, 3)) * 0.035) - wave; vec3 c = vec3(0.80, 0.79, 0.76) * (1.10 - 0.36 * length((p - vec2(uSize.x * 0.25, 0.0)) / uSize)) * (1.0 + 1.1 * (wx + wy));
  outColor = vec4(c, 0.05 * smoothstep(0.02, 0.05, wx * 1.2 + wy)); }`;
const LOOK = COMMON + `
uniform sampler2D uPage, uOld, uPour, uSmear, uPlate; uniform vec2 uSize; uniform vec4 uBox[${COUNT}], uInk[${COUNT}], uMove[${COUNT}], uFrom[${COUNT}], uTo[${COUNT}], uFocus; uniform float uFloor, uTime;
float D(vec2 p) { return texture(uPour, p / uSize).r; }
float thick(float d) { float x = clamp(-d / 15.0, 0.0, 1.0); return 9.0 * sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x))); }
vec4 look(sampler2D s, vec2 p) { return texture(s, p / uSize); }
void main() {
  vec2 p = vUv * uSize; vec4 m = texture(uPour, vUv); float d = m.r; vec3 paint = m.yzw;
  // A white china palette, with a glaze that isn't quite flat.
  vec4 plate = texture(uPlate, vUv); vec3 c = plate.rgb; float glint = plate.a; vec4 s = texture(uSmear, vUv); if (s.a > 0.0) { float streak = 0.55 + 0.45 * noise(p * 0.03) + 0.25 * noise(vec2(p.x * 0.05 + p.y * 0.42, p.y * 0.04 - p.x * 0.03)); c = mix(c, c * mix(vec3(1), s.rgb * s.rgb * 1.5 + 0.03, 0.86), clamp(s.a * streak * 1.15, 0.0, 1.0)); } c += glint;
  // The paint's shadow, and light that's come through it.
  float sh = D(p - vec2(5, 8)); c *= 1.0 - 0.50 * smoothstep(9.0, -7.0, sh); c = mix(c, c * (0.35 + 1.4 * texture(uPour, (p - vec2(4, 7)) / uSize).yzw), 0.40 * smoothstep(15.0, 0.0, sh));
  if (d < 1.2) {
    vec2 e = vec2(1.4, 0); float h = thick(d); vec2 g = vec2(thick(D(p + e.xy)) - thick(D(p - e.xy)), thick(D(p + e.yx)) - thick(D(p - e.yx))) / 2.8; vec3 n = normalize(vec3(-g, 1.0)), r = reflect(vec3(0, 0, -1), n);
    float edge = smoothstep(0.0, 8.0, h), dif = 0.52 + 0.62 * max(dot(n, normalize(vec3(-0.45, -0.65, 0.65))), 0.0); vec3 k = paint * dif * (0.90 + 0.20 * noise(p * 0.02 + uTime * 0.02)); k = mix(k * 1.25 + 0.02, k, edge);
    // The words float on top, and stay with their own blob.
    float best = 1e3; int own = 0; for (int i = 0; i < ${COUNT}; i++) { vec2 q = abs(p - uBox[i].xy) - uBox[i].zw; float v = max(q.x, q.y); if (v < best) { best = v; own = i; } } vec2 q = p - uBox[own].xy; float w = uMove[own].w, fa = smoothstep(0.42, 0.10, w), fb = smoothstep(0.58, 0.92, w); vec3 flat_ = uInk[own].rgb, F = sqrt(flat_); float ink = 0.0, span = max(length(1.0 - F), 0.1); vec2 lens = n.xy * -1.5; if (fa > 0.0 && all(lessThan(abs(q), uFrom[own].zw - 3.0))) { vec4 t = look(uOld, uFrom[own].xy + q + lens); ink = max(ink, fa * t.a * smoothstep(0.06, 0.95, length(t.rgb - F) / span)); } if (fb > 0.0 && all(lessThan(abs(q), uTo[own].zw - 3.0))) { vec4 t = look(uPage, uTo[own].xy + q + lens); ink = max(ink, fb * t.a * smoothstep(0.06, 0.95, length(t.rgb - F) / span)); } k = mix(k, vec3(0.97), ink);
    // A window and a strip lamp, seen in the wet.
    vec2 v = r.xy / (r.z + 1.0); vec2 z = (v - vec2(-0.30, -0.40)) * vec2(1.0, 0.8); float pane = max(abs(z.x), abs(z.y)), bar = min(abs(z.x), abs(z.y)); k += 0.85 * smoothstep(0.135, 0.105, pane) * smoothstep(0.008, 0.020, bar); k += 0.22 * smoothstep(0.06, 0.02, abs(v.x * 0.6 + v.y - 0.46)); k += 0.13 * (1.0 - n.z) * (1.0 - n.z); c = mix(c, k, smoothstep(0.9, -0.7, d)); }
  if (uFocus.z > 0.0) { vec2 q = abs(p - uFocus.xy) - uFocus.zw - 4.0 + 16.0; float f = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 16.0; c = mix(c, vec3(0.02, 0.03, 0.10), smoothstep(1.9, 0.8, abs(f))); }
  c = sqrt(max(c, 0.0)); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1);
}`;
// #endregion gloss

// #region run
let wet = 0, time = 0; function wake() { stirred = true; scene?.wake(); }
const colours = () => pots.map((p) => getComputedStyle(p).backgroundColor.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255) ** 2)); let inks = [];
const scene = pageScene(canvas, page, {
  name: 'paint-moves', status: $('status'),
  setup({ sim, W, H, w }) {
    const q = 1.1, a = Math.round(W * q), b = Math.round(H * q), k = { finish: new SharpFinish(sim, W, H, w, 2.0), look: sim.program(LOOK), pour: sim.program(POUR), smear: sim.program(SMEAR), copy: sim.program(KEEP), map: sim.target(a, b, 'rgba16f', 'linear'), left: sim.pair(Math.round(W), Math.round(H), 'rgba8', 'linear'), old: sim.target(Math.round(W * 2), Math.round(H * 2), 'rgba8', 'linear'), plate: sim.target(Math.round(W * 1.5), Math.round(H * 1.5), 'rgba16f', 'linear'), china: sim.program(PLATE), page: null }; sim.run(k.china, k.plate, { uSize: [W, H] });
    k.keep = () => { if (k.page) sim.run(k.copy, k.old, { uPage: k.page }); }; k.free = () => { k.finish.free(); sim.free(k.map, k.left, k.old, k.plate); for (const p of [k.look, k.pour, k.smear, k.copy, k.china]) sim.gl.deleteProgram(p.p); };
    for (const t of [k.left.read, k.left.write]) { sim.gl.bindFramebuffer(sim.gl.FRAMEBUFFER, t.fbo); sim.gl.clearColor(0, 0, 0, 0); sim.gl.clear(sim.gl.COLOR_BUFFER_BIT); } from = []; to = pots.map(boxOf); from = to; inks = colours(); wet = 0; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    k.page = tex; time += dt; let busy = !!running;
    if (running) for (let i = 0; i < COUNT; i++) { const was = went[i]; went[i] = clock(clocks, names[i]); if (was < 0.97 && went[i] >= 0.97 && was > 0) jig[i] = 1; }
    if (!running) { const now = pots.map(boxOf); if (JSON.stringify(now) !== JSON.stringify(to)) { to = now; from = now; } }
    const at = pots.map((p, i) => { const w = went[i], b = spread(from[i], to[i], w), far = Math.hypot(from[i].x - to[i].x, from[i].y - to[i].y) + Math.abs(from[i].w - to[i].w) + Math.abs(from[i].h - to[i].h), go = far < 1 ? 0 : Math.sin(Math.PI * Math.max(0, Math.min(1, w))); const s = 1 - 0.30 * go; b.w *= s; b.h *= s; b.r = mix(b.r, Math.min(b.w, b.h), go); return { ...b, go }; });
    jig = jig.map((j) => { j *= Math.exp(-dt * 5); if (j < 0.02) return 0; busy = true; return j; }); const list = (f) => ({ size: 4, list: new Float32Array(at.flatMap(f)) }), moving = at.some((b) => b.go > 0.01), rects = (a) => ({ size: 4, list: new Float32Array(a.flatMap((b) => [b.x, b.y, b.w, b.h])) });
    const uBox = list((b) => [b.x, b.y, b.w, b.h]), uInk = { size: 4, list: new Float32Array(inks.flatMap((c) => [...c, 1])) }, uMove = list((b, i) => [b.r, b.go, jig[i], went[i]]); sim.run(k.pour, k.map, { uSize: [W, H], uBox, uInk, uMove, uTime: time % 500 });
    if (moving) wet = 3.4; else wet = Math.max(0, wet - dt); if (wet > 0) { sim.run(k.smear, k.left.write, { uWas: k.left.read, uPour: k.map, uDry: dt / 3.2 }); k.left.swap(); }
    const f = page.querySelector('.pots button:focus-visible'), fb = f && !running ? boxOf(f) : null;
    k.finish.run(k.look, { uPage: tex, uOld: k.old, uPour: k.map, uSmear: k.left.read, uPlate: k.plate, uSize: [W, H], uBox, uInk, uMove, uFrom: rects(words.length ? words : from), uTo: rects(to), uFocus: fb ? [fb.x, fb.y, fb.w, fb.h] : [0, 0, 0, 0], uFloor: H, uTime: time % 500 }, { page: tex, from: page.querySelector('.low').offsetTop - 4 });
    const more = stirred; stirred = false; return more || busy || wet > 0;
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake());
// #endregion run
window.__paint = { get frames() { return scene.frames; }, get went() { return went; }, get running() { return !!running; }, change, lay };

// ---------------------------------------------------------------- live checks
const fixture = async (fn) => { const c = document.createElement('div'); c.className = 'clocks'; c.style.cssText = 'position:fixed;left:-999px;top:0;width:200px;height:120px'; c.innerHTML = '<b style="position:absolute;left:0;top:0;width:40px;height:40px;view-transition-name:p1"></b><b style="position:absolute;left:0;top:60px;width:40px;height:40px;view-transition-name:p8"></b>'; document.body.append(c); try { return await fn(c); } finally { c.remove(); } };
const tests = [
  { name: 'The browser keeps time for each colour', expect: 'pass', why: 'Run a transition on a box off the page, stop its animations 500 ms in, and read how far the first and the eighth have got', run: async () => fixture(async (c) => { if (!scoped) return need(false, 'This browser has no element.startViewTransition().'); const vt = c.startViewTransition(() => { for (const b of c.children) b.style.left = '100px'; }); await vt.ready; for (const a of c.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 500; } const a = clock(c, 'p1'), b = clock(c, 'p8'); vt.skipTransition(); await vt.finished.catch(() => {}); return need(a > b && b > 0 && a <= 1.2, `The first has gone ${Math.round(a * 100)}% of the way and the eighth ${Math.round(b * 100)}%.`); }) },
  { name: 'The delays come from the stylesheet', expect: 'pass', why: 'Read the delay of the first and the eighth group from the animations the browser made', run: async () => fixture(async (c) => { if (!scoped) return need(false, 'This browser has no element.startViewTransition().'); const vt = c.startViewTransition(() => {}); await vt.ready; const late = (n) => c.getAnimations({ subtree: true }).find((a) => a.effect.pseudoElement === `::view-transition-group(${n})`)?.effect.getTiming().delay, a = late('p1'), b = late('p8'); vt.skipTransition(); await vt.finished.catch(() => {}); return need(a === 0 && b === 315, `${a} ms and ${b} ms.`); }) },
  { name: 'Halfway\'s halfway', expect: 'pass', why: 'Work out a box between one at 0, 0 and one at 100, 50 with the page\'s own sum', run: async () => { const b = spread({ x: 0, y: 0, w: 10, h: 10, r: 2 }, { x: 100, y: 50, w: 30, h: 20, r: 6 }, 0.5); return need(b.x === 50 && b.y === 25 && b.w === 20 && b.r === 4, `${b.x}, ${b.y}.`); } },
];
runTests($('tests'), supported ? tests : []);
