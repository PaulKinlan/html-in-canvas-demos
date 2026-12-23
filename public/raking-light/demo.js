// A page cast in plaster. Brightness in the CSS is height and hue is paint. A shader turns the form's
// picture into a relief, then walks from every pixel towards the sun to see whether a letter is in the
// way. The sun is wherever the form's own time slider puts it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, namedBy, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wall'), card = $('card'), slider = $('time'), clock = $('clock'), tree = $('tree'), follow = $('follow');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region relief
const RELIEF = `
uniform sampler2D uPage;                    // red: height, from brightness. gba: paint, from hue
void main() { vec4 t = texture(uPage, vUv); float h = max(t.r, max(t.g, t.b)); outColor = vec4(h, h > 0.02 ? t.rgb / h : vec3(1)); }`;
const BEVEL = `
uniform sampler2D uFrom; uniform vec2 uDir;
void main() { vec4 s = vec4(0); float n = 0.0; for (int i = -3; i <= 3; i++) { float w = exp(-float(i * i) / 4.0); s += w * texture(uFrom, vUv + uDir * float(i)); n += w; } outColor = s / n; }`;
// #endregion relief

// #region light
const NOISE = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// The shadows, at half size. Drawn again only when the sun moves or the relief changes.
const SHADE = `
uniform sampler2D uRelief; uniform vec2 uSize; uniform vec3 uSun; uniform float uDeep;
float height(vec2 p) { return texture(uRelief, p / uSize).r * uDeep; }
${NOISE}
// Walk from the surface towards the sun. The closest miss sets how soft the edge of the shadow is.
float sunlit(vec2 p, float h) {
  float slope = uSun.z / length(uSun.xy), reach = min(uDeep / slope, 260.0), open = 1.0;
  vec2 way = normalize(uSun.xy);
  float jitter = hash(gl_FragCoord.xy);
  for (int i = 0; i < 44; i++) {
    float k = (float(i) + 0.35 + jitter * 0.65) / 44.0, d = 1.2 + k * k * reach;
    float gap = h + d * slope - height(p + way * d);
    open = min(open, 0.5 + gap / (0.045 * d + 0.5));
    if (open < 0.0) return 0.0;
  }
  return smoothstep(0.0, 1.0, open);
}
void main() { vec2 p = vUv * uSize; outColor = vec4(vec3(sunlit(p, height(p))), 1); }`;
// The leaves, a seventh of the size. They're out of focus, so nobody can tell.
const LEAVES = `
uniform vec2 uSize, uSlide; uniform float uTime, uOn;
${NOISE}
// Leaves outside the window: ellipses on twigs, out of focus, moving a little.
float leaves(vec2 p) {
  float shade = 0.0;
  for (int k = 0; k < 2; k++) {
    float size = k == 0 ? 74.0 : 51.0;
    vec2 q = p + vec2(float(k) * 37.0, 0.0) + vec2(sin(uTime * 0.7 + p.y * 0.006 + float(k)), cos(uTime * 0.53 + p.x * 0.005)) * (7.0 + 5.0 * float(k));
    vec2 g = q / size, id = floor(g);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = id + vec2(x, y); float r = hash(c + float(k) * 9.0);
      if (r < 0.6) continue;
      float a = r * 9.0 + sin(uTime * (0.8 + r) + r * 20.0) * 0.22; vec2 o = (g - c - 0.5 - (vec2(hash(c + 3.0), hash(c + 5.0)) - 0.5) * 0.8);
      o = vec2(o.x * cos(a) + o.y * sin(a), -o.x * sin(a) + o.y * cos(a));
      shade = max(shade, 1.0 - smoothstep(0.35, 1.5, length(o * vec2(1.9, 5.2) + vec2(0, o.x * o.x * 2.0))));
    }
  }
  return shade;
}
void main() { outColor = vec4(vec3(uOn > 0.5 ? leaves(vUv * uSize - uSlide) : 0.0), 1); }`;
// Trowel marks and a tooth that raking light picks out. They never change, so they're drawn once.
const WALL = `
uniform vec2 uSize;
${NOISE}
void main() {
  vec2 p = vUv * uSize;
  vec2 t = vec2(noise(p * 0.9) - noise(p * 0.9 + vec2(1, 0)), noise(p * 0.9) - noise(p * 0.9 + vec2(0, 1))) * 0.13
         + vec2(noise(p * 0.045 * vec2(1, 3)) - noise((p + vec2(6, 0)) * 0.045 * vec2(1, 3)), noise(p * 0.045 * vec2(1, 3)) - noise((p + vec2(0, 6)) * 0.045 * vec2(1, 3))) * 0.2;
  outColor = vec4(t + 0.5, noise(p * 0.02), 1);
}`;
const LIGHT = `
uniform sampler2D uRelief, uWide, uShade, uLeaves, uWall;   // uWide: a wide blur of the relief, for the soft corners
uniform vec2 uSize; uniform vec3 uSun, uSunColour, uSky; uniform float uDeep;
float height(vec2 p) { return texture(uRelief, p / uSize).r * uDeep; }
${NOISE}
void main() {
  vec2 p = vUv * uSize; vec4 r = texture(uRelief, vUv); float h = r.r * uDeep, e = 0.9;
  vec2 g = vec2(height(p + vec2(e, 0)) - height(p - vec2(e, 0)), height(p + vec2(0, e)) - height(p - vec2(0, e))) / (2.0 * e);
  vec4 grit = texture(uWall, vUv); vec2 t = grit.xy - 0.5;
  vec3 n = normalize(vec3(-g * 0.62 - t, 1.0)), s = normalize(uSun);
  float open = texture(uShade, vUv).r;
  float dapple = 1.0 - 0.74 * texture(uLeaves, vUv).r;
  float direct = max(dot(n, s), 0.0) * open * dapple;
  float hollow = clamp((texture(uWide, vUv).r - r.r) * 1.7, 0.0, 0.62);
  vec3 plaster = vec3(0.93, 0.905, 0.865) * (0.965 + 0.05 * grit.z) * mix(vec3(1), r.gba, 0.94);
  vec3 sky = uSky * (0.72 + 0.28 * n.z - 0.16 * n.y) * (1.0 - hollow);
  vec3 bounce = uSunColour * 0.10 * (1.0 - open) * texture(uWide, vUv).r;      // light off the lit walls nearby
  vec3 col = plaster * (uSunColour * direct + sky + bounce);
  col = col * (1.0 + col * 0.12) / (1.0 + col * 0.42);
  col += (hash(gl_FragCoord.xy) - 0.5) / 200.0;
  outColor = vec4(pow(col, vec3(0.88)), 1);
}`;
// #endregion light

// #region sun
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const step01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Where the light comes from at an hour of the day, and its colour. After dark it's the moon. */
function sky(hour) {
  const day = hour >= 6 && hour <= 18, a = Math.PI * (day ? (hour - 6) / 12 : ((hour + 6) % 24) / 12);
  const up = Math.sin(a), z = 0.085 + up * 0.9;
  const sun = [Math.cos(a), -0.34 - 0.3 * up, z * 1.05];
  const low = 1 - step01(0.0, 0.55, up), edge = step01(0, 0.12, up);
  if (day) return { sun, colour: mix([1.24, 1.17, 1.04], hour < 12 ? [2.0, 1.14, 0.84] : [2.35, 1.02, 0.44], low).map((c) => c * (0.35 + 0.65 * edge)), sky: mix([0.24, 0.285, 0.36], hour < 12 ? [0.24, 0.23, 0.36] : [0.235, 0.18, 0.33], low) };
  return { sun, colour: [0.36, 0.47, 0.78].map((c) => c * (0.2 + 0.8 * edge)), sky: mix([0.055, 0.075, 0.15], [0.16, 0.13, 0.25], low * (1 - edge * 0.7)) };
}
// #endregion sun

// #region run
let shown = null, breeze = 0;
const scene = pageScene(canvas, card, {
  name: 'raking-light', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const k = { relief: sim.program(RELIEF), bevel: sim.program(BEVEL), wallP: sim.program(WALL), wall: sim.target(w, h), shade: sim.program(SHADE), leaves: sim.program(LEAVES), light: sim.program(LIGHT), dark: sim.target(w > W * 1.6 ? w >> 1 : w, w > W * 1.6 ? h >> 1 : h), twigs: sim.target(Math.round(w / 7), Math.round(h / 7)), a: sim.pair(w, h), wide: sim.pair(w >> 2, h >> 2), fresh: true };
    sim.run(k.wallP, k.wall, { uSize: [W, H] });
    k.free = () => { sim.free(k.a, k.wide, k.dark, k.twigs, k.wall); for (const p of [k.relief, k.bevel, k.wallP, k.shade, k.leaves, k.light]) sim.gl.deleteProgram(p.p); };
    return k;
  },
  frame({ sim, kit: k, page, dt, changed, W, H }) {
    const recast = changed || k.fresh;
    if (recast) {                                        // cast it again only when the form changes
      k.fresh = false;
      sim.run(k.relief, k.a.write, { uPage: page }); k.a.swap();
      for (const d of [[0.75 / W, 0], [0, 0.75 / H]]) { sim.run(k.bevel, k.a.write, { uFrom: k.a.read, uDir: d }); k.a.swap(); }
      sim.run(k.bevel, k.wide.write, { uFrom: k.a.read, uDir: [3 / W, 0] }); k.wide.swap();
      for (const d of [[0, 3 / H], [5 / W, 0], [0, 5 / H]]) { sim.run(k.bevel, k.wide.write, { uFrom: k.wide.read, uDir: d }); k.wide.swap(); }
    }
    const goal = Number(slider.value) / 60;
    shown ??= goal;
    const away = goal - shown;
    shown = reduced.matches || Math.abs(away) < 0.004 ? goal : shown + away * (1 - Math.exp(-dt * 7));
    if (!reduced.matches) breeze += dt;
    const s = sky(shown);
const size = [W, H], deep = 21, len = Math.max(s.sun[2] / Math.hypot(...s.sun), 0.12), out = Math.hypot(...s.sun);
    if (k.at !== shown || recast) { k.at = shown; sim.run(k.shade, k.dark, { uRelief: k.a.read, uSize: size, uSun: s.sun, uDeep: deep }); }
    sim.run(k.leaves, k.twigs, { uSize: size, uSlide: [s.sun[0] / out / len * 60, s.sun[1] / out / len * 60], uTime: breeze, uOn: tree.checked ? 1 : 0 });
    sim.run(k.light, null, { uRelief: k.a.read, uWide: k.wide.read, uShade: k.dark, uLeaves: k.twigs, uWall: k.wall, uSize: size, uSun: s.sun, uSunColour: s.colour, uSky: s.sky, uDeep: deep });
    return shown !== goal || (tree.checked && !reduced.matches);
  },
});
// #endregion run

// #region input
const two = (n) => String(n).padStart(2, '0');
function setTime(minutes, own = false) {
  minutes = Math.round(Math.min(1439, Math.max(0, minutes)));
  slider.value = minutes;
  clock.value = `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
  if (!own) follow.checked = false;
  scene.wake();
}
const now = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
slider.addEventListener('input', () => setTime(slider.valueAsNumber));
follow.addEventListener('change', () => { if (follow.checked) setTime(now(), true); });
setInterval(() => { if (follow.checked && slider.valueAsNumber !== now()) setTime(now(), true); }, 5000);
tree.addEventListener('change', () => scene.wake());
card.addEventListener('submit', (e) => { e.preventDefault(); setTime(Number(e.submitter?.value ?? 720)); });
// Dragging across bare plaster moves the sun as well.
let drag = null;
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('input, button, label, [contenteditable]')) { drag = { x: e.clientX, t: slider.valueAsNumber, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId && Math.abs(e.clientX - drag.x) > 3) setTime(drag.t + (e.clientX - drag.x) / canvas.clientWidth * 900); });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drag = null; });
// #endregion input
window.__light = { scene, setTime };

// ---------------------------------------------------------------- live checks
const FORM = '<div drawable style="margin:0;width:200px;height:80px;background:#404040;position:relative"><b style="position:absolute;left:10px;top:10px;width:40px;height:40px;background:#fff"></b><b style="position:absolute;left:70px;top:10px;width:40px;height:40px;background:#101010"></b><b style="position:absolute;left:130px;top:10px;width:40px;height:40px;background:#ff5a1f"></b></div>';
const tests = [
  { name: 'A CSS grey comes back from the picture as the same number', expect: 'pass', why: 'Draw blocks of #fff, #404040, #101010 and #ff5a1f and read their brightest channel, which is the height',
    run: async () => {
      const f = await drawn(FORM, 200, 80), { data } = pixels(f), at = (x, y) => { const k = (y * f.cv.width + x) * 4; return Math.max(data[k], data[k + 1], data[k + 2]); };
      const got = [at(30, 30), at(60, 60), at(90, 30), at(150, 30)];
      return need(got.every((v, i) => Math.abs(v - [255, 64, 16, 255][i]) < 2), `Heights ${got.join(', ')} of 255. Expected 255, 64, 16 and 255.`);
    } },
  { name: 'Setting an output\'s value raises a paint event, so the clock is cast again', expect: 'pass', why: 'Set output.value from script and read changedElements on the next paint event',
    run: async () => { const f = await drawn('<div drawable style="font:40px system-ui;width:150px;color:#fff"><output>06:00</output></div>', 160, 60); const got = await namedBy(f, () => { f.el.firstChild.value = '18:30'; }); return need(got?.includes(f.el), got ? 'The element holding the output was named.' : 'No paint event named it.'); } },
];
runTests($('tests'), supported ? tests : []);
