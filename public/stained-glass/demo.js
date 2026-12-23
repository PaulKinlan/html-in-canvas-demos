// A form as a church window. Its picture is the colour of the sunlight: every point in the room looks back along
// the sun's rays to the place on the form where that ray came through, and takes the colour it finds there.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('nave'), form = $('window'), sun = $('sun'), tint = $('tint'), incense = $('incense');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FAR = 700, REST = 22;            // how far the camera is from the window, in CSS pixels, and how many seconds the dust drifts for

// #region panes
/** The glass behind the controls: a bent grid of panes with lead between them, and a rose at the top. Each pane is a hue and a lightness away from the one colour you pick, in CSS. */
function panes() {
  const W = 316, H = 416, across = 6, down = 8, NS = 'http://www.w3.org/2000/svg', svg = $('panes'); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const p = Array.from({ length: down + 1 }, (_, y) => Array.from({ length: across + 1 }, (_, x) => [(x + (x % across ? (rnd() - 0.5) * 0.62 : 0)) * W / across, (y + (y % down ? (rnd() - 0.5) * 0.62 : 0)) * H / down]));
  const pane = (d, hue, light, much = 1) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); e.style.fill = `oklch(from var(--tint) ${light} calc(c * ${much}) calc(h + ${hue}))`; svg.append(e); };
  const hues = [0, 14, -22, 38, 0, 96, -30, 178, 8, 52];
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) { const [a, b, c, d] = [p[y][x], p[y][x + 1], p[y + 1][x + 1], p[y + 1][x]]; const hue = () => hues[Math.floor(rnd() * hues.length)], light = () => (0.42 + rnd() * 0.30).toFixed(2); if (rnd() < 0.45) { pane(`M${a}L${b}L${c}Z`, hue(), light()); pane(`M${a}L${c}L${d}Z`, hue(), light()); } else pane(`M${a}L${b}L${c}L${d}Z`, hue(), light()); }
  const at = (r, t) => [158 + r * Math.sin(t), 92 + r * -Math.cos(t)], T = Math.PI / 5;
  for (let i = 0; i < 10; i++) { const a = i * T - T / 2, b = a + T; pane(`M${at(24, a)}L${at(62, a)}A20 20 0 0 1 ${at(62, b)}L${at(24, b)}Z`, i % 2 ? 110 : 178, i % 2 ? 0.80 : 0.60); pane(`M${at(24, a)}L${at(47, a + T / 2)}L${at(24, b)}Z`, i % 2 ? 150 : 60, 0.68); }
  pane(`M${at(24, 0)}A24 24 0 1 1 ${at(24, 3.1416)}A24 24 0 1 1 ${at(24, 0)}Z`, 130, 0.90, 0.8);
}
panes();
// #endregion panes

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
uniform sampler2D uGlass; uniform vec2 uSize; uniform vec4 uBox; uniform vec3 uSun, uWarm; uniform float uFloor, uEye, uTime, uDust;
// #region through
// The colour of the sunlight at a point in the room. Follow the ray back to the wall, and read the form there.
// Light from a window gets softer the further it goes, so the further away, the smaller the copy that's read.
vec3 through(vec3 p, float soft) {
  vec2 q = (p.xy - uSun.xy * (p.z / uSun.z) - uBox.xy) / uBox.zw; vec2 in2 = smoothstep(vec2(-0.02), vec2(0.03), q) * smoothstep(vec2(1.02), vec2(0.97), q);
  return textureLod(uGlass, q, log2(1.0 + -p.z * 0.020) + soft).rgb * in2.x * in2.y * uWarm;
}
// #endregion through
`;
const GLASS = 'uniform sampler2D uPage; void main() { vec4 t = texture(uPage, vUv); outColor = vec4(pow(t.rgb, vec3(2.2)), t.a); }';
// #region air
// The beams. Walk from the eye to whatever is behind this pixel and add up the light on the dust along the way.
const AIR = COMMON + `
void main() {
  vec2 px = vUv * uSize; vec3 eye = vec3(uSize.x * 0.5, uEye, -${FAR}.0), d = vec3(px, 0) - eye; float end = px.y > uFloor ? (uFloor - uEye) / (px.y - uEye) : 1.0, near = 0.30, wide = (end - near) / 26.0, jump = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 sum = vec3(0);
  for (int i = 0; i < 26; i++) { vec3 p = eye + d * (near + wide * (float(i) + jump)); vec3 l = through(p, 0.9); float smoke = noise(p.xy * 0.011 + vec2(p.z * 0.013, uTime * 0.16)) * 0.65 + noise(p.xy * 0.032 + vec2(uTime * 0.10, p.z * 0.03 - uTime * 0.2)) * 0.35; sum += l * (0.12 + 2.2 * smoke * smoke) * mix(1.0, 0.45, -p.z / ${FAR}.0); }
  outColor = vec4(sum * wide * uDust * 0.62, 1);
}`;
const BLUR = 'uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -3; i <= 3; i++) { float k = exp(-float(i * i) / 4.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }';
// #endregion air

// #region look
const LOOK = COMMON + `
uniform sampler2D uAir;
float stone(vec2 p, vec2 block, out vec2 id, out float gap) { vec2 g = p / block; g.x += 0.5 * mod(floor(g.y), 2.0); id = floor(g); vec2 f = abs(fract(g) - 0.5) * block, e = block * 0.5 - f; gap = smoothstep(0.6, 2.8, min(e.x, e.y)); return 0.62 + 0.38 * noise(p * 0.09 + id * 7.0) + 0.16 * (noise(p * 0.7) - 0.5) + 0.22 * (hash(id) - 0.5); }
void main() {
  vec2 px = vUv * uSize, id; float gap; vec3 eye = vec3(uSize.x * 0.5, uEye, -${FAR}.0), d = vec3(px, 0) - eye, c;
  if (px.y < uFloor) {
    // The wall, with the window in it. The form's own rounded corners cut the hole.
    vec2 q = (px - uBox.xy) / uBox.zw, e = 1.0 / uBox.zw; vec4 g = textureLod(uGlass, q + (vec2(noise(px * 0.16), noise(px.yx * 0.16 + 9.0)) - 0.5) * e * 1.3, 0.0); float inside = step(0.0, min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y))), pane = inside * g.a;
    float s = stone(px, vec2(66, 31), id, gap); vec2 to = vec2(0.5, 0.5) - q; vec3 spill = vec3(0); float rim = 0.0;
    for (int i = 1; i <= 5; i++) { vec2 w = q + normalize(to) * float(i) * 3.2 * e; float hit = step(0.0, min(min(w.x, w.y), min(1.0 - w.x, 1.0 - w.y))); vec4 t = textureLod(uGlass, w, 2.5); rim = max(rim, hit * t.a * (1.15 - float(i) * 0.19)); spill += t.rgb * hit; }      // the splay of the stone round the glass, lit by it
    vec3 glow = textureLod(uGlass, clamp(q, 0.05, 0.95), 6.0).rgb; vec2 away = max(abs(q - 0.5) - 0.5, 0.0) * uBox.zw; float dark = exp(-length(away) / 70.0);
    vec3 wall = vec3(0.034, 0.033, 0.040) * s * mix(0.42, 1.0, gap) * (0.55 + 0.45 * vUv.y) + glow * uWarm * s * gap * dark * 0.055; wall = mix(wall, (spill * 0.10 + 0.012) * uWarm * (0.7 + 0.3 * s), rim * 0.9);
    vec3 lit = g.rgb * (0.80 + 0.42 * noise(px * 0.055) + 0.20 * (noise(px * vec2(0.5, 0.13)) - 0.5)) * (0.75 + 0.55 * exp(-dot(q - vec2(0.5 - uSun.x * 0.45, 0.55 - uSun.y * 0.4), q - vec2(0.5 - uSun.x * 0.45, 0.55 - uSun.y * 0.4)) * 3.0)); c = mix(wall, lit * uWarm * 1.15 + 0.001, pane);
    c += textureLod(uGlass, q, 4.0).rgb * uWarm * 0.045 * inside;
  } else {
    // The floor: worn flags that take the colour of the light, with a dim mirror of the window in them.
    vec3 p = eye + d * ((uFloor - uEye) / (px.y - uEye)); vec2 f = vec2(p.x - uSize.x * 0.5, p.z); vec2 g = f / 62.0; id = floor(g); vec2 r = abs(fract(g) - 0.5); gap = smoothstep(0.500, 0.470, max(r.x, r.y)); float pale = mod(id.x + id.y, 2.0), worn = noise(f * 0.045) * 0.6 + noise(f * 0.21) * 0.4;
    vec3 stone2 = mix(vec3(0.20, 0.19, 0.19), vec3(0.62, 0.58, 0.52), pale) * (0.70 + 0.5 * worn + 0.24 * (hash(id) - 0.5)) * mix(0.35, 1.0, gap);
    c = stone2 * (through(p, 0.0) * 1.75 + vec3(0.030, 0.030, 0.038) + textureLod(uGlass, vec2(0.5, 0.6), 7.0).rgb * uWarm * 0.05);
    vec2 bump = (vec2(noise(f * 0.10), noise(f * 0.10 + 40.0)) - 0.5) * 7.0; vec2 m = (vec2(px.x, 2.0 * uFloor - px.y) + bump * (px.y - uFloor) / 90.0 - uBox.xy) / uBox.zw; float ok = step(0.0, min(m.x, m.y)) * step(max(m.x, m.y), 1.0); c += textureLod(uGlass, m, 2.4 + 1.5 * worn).rgb * uWarm * ok * (0.05 + 0.07 * pale) * gap;
    c *= smoothstep(0.0, 7.0, px.y - uFloor) * 0.65 + 0.35;
  }
  c += texture(uAir, vUv).rgb;
  // Dust close enough to see: a few layers of specks, each lit by the colour of the beam it's floating in.
  for (int i = 0; i < 4; i++) {
    float t = 0.42 + 0.13 * float(i); vec3 p = eye + d * t; if (p.y > uFloor) continue; vec2 g = p.xy / 21.0 + vec2(uTime * 0.05 + sin(uTime * 0.21 + float(i)) * 0.3, uTime * -0.07 - float(i) * 3.3); vec2 k = floor(g), o = vec2(hash(k + float(i) * 11.0), hash(k.yx + 5.0 + float(i))); vec2 off = (fract(g) - 0.2 - 0.6 * o) * 21.0 * (1.0 / t);
    c += through(p, 1.0) * exp(-dot(off, off) / (0.7 + 1.5 * o.y)) * step(0.45, hash(k + 3.7)) * 1.5 * min(uDust, 2.0);
  }
  c *= 1.0 - 0.35 * pow(length((vUv - vec2(0.5, 0.48)) * vec2(1.0, 0.9)) * 1.35, 3.0); c = 1.0 - exp(-c * 1.75); outColor = vec4(pow(c, vec3(1.0 / 2.2)) + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, where = reduced.matches ? sun.valueAsNumber : 4, thick = 1;
/** Where the sun is for a place on the slider: low and orange at both ends, high and white in the middle. */
function sky(v) { const t = v / 50 - 1, high = 1 - t * t; return { sun: [-t * 0.62, 0.62 + high * 0.62, -1], warm: [1.12, 0.74 + 0.30 * high, 0.46 + 0.56 * high].map((c) => c * (0.80 + 0.45 * high)) }; }
const box = (W) => [Math.round((W - form.offsetWidth) / 2), 22, form.offsetWidth, form.offsetHeight];
const scene = pageScene(canvas, form, {
  name: 'stained-glass', status: $('status'), geometry: ({ W }) => new DOMMatrix().translate(...box(W).slice(0, 2)),
  setup({ sim, W, H }) {
    const gl = sim.gl, P = { glass: GLASS, air: AIR, blur: BLUR, look: LOOK }, k = {}, by = Math.min(2, devicePixelRatio); for (const n in P) k[n] = sim.program(P[n]);
    k.form = sim.target(Math.round(form.offsetWidth * by), Math.round(form.offsetHeight * by)); gl.bindTexture(gl.TEXTURE_2D, k.form.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); k.haze = sim.pair(Math.round(W / 2.5), Math.round(H / 2.5), 'rgba16f'); k.fresh = true;
    k.free = () => { sim.free(k.form, k.haze); for (const n in P) gl.deleteProgram(k[n].p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const gl = sim.gl; if (changed || k.fresh) { sim.run(k.glass, k.form, { uPage: tex }); gl.bindTexture(gl.TEXTURE_2D, k.form.tex); gl.generateMipmap(gl.TEXTURE_2D); k.fresh = false; }
    clock += dt; calm += dt; const want = sun.valueAsNumber, ease = 1 - Math.exp(-dt * (clock < 5 ? 0.9 : 5)); where += (want - where) * ease; thick += ((incense.checked ? 2.6 : 1) - thick) * (1 - Math.exp(-dt * 1.6));
    const { sun: uSun, warm: uWarm } = sky(where), b = box(W), u = { uGlass: k.form, uSize: [W, H], uBox: b, uSun, uWarm, uFloor: b[1] + b[3] + 14, uEye: H * 0.47, uTime: clock, uDust: thick };
    sim.run(k.air, k.haze.write, u); k.haze.swap(); for (const uStep of [[1 / k.haze.w, 0], [0, 1 / k.haze.h]]) { sim.run(k.blur, k.haze.write, { uFrom: k.haze.read, uStep }); k.haze.swap(); }
    sim.run(k.look, null, { ...u, uAir: k.haze.read });
    return reduced.matches ? Math.abs(want - where) > 0.1 || calm < 2 : calm < REST;
  },
});
// #endregion run

// #region controls
const wake = () => { calm = 0; scene.wake(); };
tint.addEventListener('input', () => form.style.setProperty('--tint', tint.value));
form.addEventListener('input', wake); form.addEventListener('submit', (e) => e.preventDefault());
// Drag across the floor to push the sun along. It's the slider's value that changes, so the slider moves too.
let drag = null;
canvas.addEventListener('pointerdown', (e) => { if (e.target === canvas) drag = { x: e.clientX, from: sun.valueAsNumber }; });
addEventListener('pointermove', (e) => { if (!drag) return; sun.value = drag.from - (e.clientX - drag.x) / canvas.clientWidth * 110; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { drag = null; });
// #endregion controls
window.__nave = { get frames() { return scene.frames; }, get clock() { return clock; }, get where() { return where; }, get calm() { return calm; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page is the colour of the light', expect: 'pass', why: 'Draw an element with a red half and a clear half and read a pixel from each. Red is what the room would get from one, and stone is what it would see at the other',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;background:linear-gradient(90deg,#f00 50%,transparent 50%)"></div>', 240, 70), { data, width, height } = pixels(f), at = (x) => [...data.slice((Math.floor(height / 2) * width + Math.floor(width * x)) * 4, (Math.floor(height / 2) * width + Math.floor(width * x)) * 4 + 4)]; const a = at(0.25), b = at(0.75); return need(a[0] > 250 && a[1] < 5 && a[3] > 250 && b[3] < 5, `The glass reads ${a.join(', ')} and the gap has an alpha of ${b[3]}.`); } },
  { name: 'One colour input recolours every pane', expect: 'pass', why: 'Give two boxes a colour that is worked out from one custom property with oklch(from ...), change the property, and check that both boxes changed in one paint event',
    run: async () => { const f = await drawn('<div drawable style="--tint:#2f6fe0;margin:0;width:240px;height:70px;display:flex"><i style="flex:1;background:oklch(from var(--tint) 0.6 c h)"></i><i style="flex:1;background:oklch(from var(--tint) 0.6 c calc(h + 90))"></i></div>', 240, 70); const read = () => [...f.el.children].map((e) => getComputedStyle(e).backgroundColor); await tick(); await tick(); const was = read(), got = await namedBy(f, () => f.el.style.setProperty('--tint', '#c02a5a')), now = read(); return need(got?.length === 1 && was[0] !== now[0] && was[1] !== now[1] && now[0] !== now[1], got ? `Two panes changed, ${got.length} element named.` : 'No paint event named the element.'); } },
  { name: 'The slider only moves the sun', expect: 'pass', why: 'Work out the direction of the light at both ends and in the middle of the slider. It should come from opposite sides at the ends, and from highest in the middle',
    run: async () => { const [a, b, c] = [0, 50, 100].map((v) => sky(v).sun); return need(a[0] === -c[0] && Math.abs(b[0]) < 1e-9 && b[1] > a[1] && a[1] === c[1], `Sideways ${a[0]}, ${Math.abs(b[0])} and ${c[0]}. Down ${a[1]}, ${b[1]} and ${c[1]}.`); } },
];
runTests($('tests'), supported ? tests : []);
