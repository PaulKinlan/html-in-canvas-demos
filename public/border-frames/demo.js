// A picture frame that's made from an element's own border. The page reads the computed style, and the shader builds what it says.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wall'), page = $('page'), box = $('framed'), code = $('code'), thick = $('thick'), round = $('round'), ink = $('ink'), reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region read
export const STYLES = ['solid', 'double', 'dashed', 'dotted', 'groove', 'ridge', 'inset', 'outset'];
/** Everything the shader's told about the frame. All of it comes from the element's computed style. */
export function readBorder(el) { const s = getComputedStyle(el), c = s.borderTopColor.match(/[\d.]+/g).map(Number); return { style: STYLES.indexOf(s.borderTopStyle), width: parseFloat(s.borderTopWidth), radius: parseFloat(s.borderTopLeftRadius), color: c.slice(0, 3).map((v) => (v / 255) ** 2.2) }; }
// #endregion read

// #region write
/** The controls only ever write CSS. */
function write() { const style = page.querySelector('input[name=style]:checked').value; box.style.border = `${thick.value}px ${style} ${ink.value}`; box.style.borderRadius = `${round.value}px`; code.textContent = `border: ${thick.value}px ${style} ${ink.value};\nborder-radius: ${round.value}px;`; wake(); }
page.addEventListener('input', write); page.addEventListener('submit', (e) => e.preventDefault()); box.addEventListener('transitionrun', () => wake());
// #endregion write

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region frame
const LOOK = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize; uniform vec4 uBox; uniform float uWide, uRound, uTime, uStyle, uWas, uWipe, uFloor; uniform vec3 uInk;
const vec3 L = vec3(-0.46, -0.66, 0.594);
float rounded(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
/** How far round the frame a point is, clockwise from the top left, on a line that runs down the middle of it. */
float along(vec2 p, vec2 b, float r, out float all_) {
  vec2 s = b - r; float arc = r * 1.5708; all_ = 4.0 * (s.x + s.y + arc); vec2 q = abs(p) - s; bool corner = q.x > 0.0 && q.y > 0.0; float a = corner ? atan(q.x, q.y) / 1.5708 : 0.0;
  if (corner) { if (p.x > 0.0 && p.y < 0.0) return 2.0 * s.x + a * arc; if (p.x > 0.0) return 2.0 * s.x + arc + 2.0 * s.y + (1.0 - a) * arc; if (p.y > 0.0) return 4.0 * s.x + 2.0 * s.y + 2.0 * arc + a * arc; return 4.0 * s.x + 4.0 * s.y + 3.0 * arc + (1.0 - a) * arc; }
  if (q.y - q.x > 0.0) return p.y < 0.0 ? p.x + s.x : 2.0 * s.x + 2.0 * arc + 2.0 * s.y + s.x - p.x; return p.x > 0.0 ? 2.0 * s.x + arc + p.y + s.y : 4.0 * s.x + 3.0 * arc + 2.0 * s.y + s.y - p.y; }
float light(vec3 n) { return max(dot(normalize(n), L), 0.0); }
vec3 plaster(vec2 p) { return vec3(0.40, 0.43, 0.40) * (0.90 + 0.10 * noise(p * 0.05) + 0.10 * noise(p * 0.6)); }
vec3 grain(vec2 g) { float r = noise(vec2(g.x * 0.020 + 0.9 * noise(g * vec2(0.01, 0.07)), g.y * 0.32)), f = noise(vec2(g.x * 0.07, g.y * 1.9)); return vec3(0.62 + 0.42 * r + 0.24 * f); }
void main() {
  vec2 p = vUv * uSize, m = uBox.xy + uBox.zw * 0.5, q = p - m, b = uBox.zw * 0.5; float w = uWide, R = min(uRound, min(b.x, b.y)), d = rounded(q, b, R), lamp = 1.30 - 0.85 * length((p - vec2(uSize.x * 0.28, 30.0)) / vec2(uSize.x * 1.25, 640.0)); vec3 c;
  float all_, s = along(q, b - w * 0.5, max(R - w * 0.5, 0.01), all_), style = s / all_ < uWipe ? uStyle : uWas, t = -d / max(w, 0.1) * 2.0 - 1.0; vec2 e = vec2(0.7, 0); vec2 out_ = normalize(vec2(rounded(q + e.xy, b, R) - rounded(q - e.xy, b, R), rounded(q + e.yx, b, R) - rounded(q - e.yx, b, R)) + 1e-5);
  // The wall. Groove and inset are cut into it, so those two don't throw a shadow on it.
  bool cut = style > 3.5 && style < 4.5 || style > 5.5 && style < 6.5; c = plaster(p) * lamp; float up = style > 6.5 ? 1.7 : style > 2.5 && style < 3.5 ? 0.55 : 1.0; if (!cut) { float sh = rounded(q - vec2(5, 8) * up, b, R); c *= 1.0 - 0.62 * smoothstep(13.0 * up, -5.0, sh) - 0.20 * smoothstep(34.0, 0.0, sh); }
  float in_ = d + w; bool hole = in_ < 0.0;
  if (hole) {
    // Whatever's in the element, under the shadow of its own frame.
    vec4 x = texture(uPage, vUv); c = mix(vec3(0.90, 0.86, 0.77), x.rgb * x.rgb / max(x.a, 0.01), x.a) * (0.96 + 0.05 * noise(p * 0.8)); float far = style > 5.5 && style < 6.5 ? 1.9 : style > 6.5 ? 0.0 : 1.0; float sh = -rounded(q - vec2(4, 6) * far, b - w, max(R - w, 0.0)); c *= lamp * (1.0 - 0.55 * smoothstep(7.0 * max(far, 0.2), -2.0, sh) * min(far, 1.0)); }
  else if (d < 0.8) {
    vec3 k = c; vec2 lean = out_; float shade = 1.0; vec3 I = uInk;
    if (style < 0.5) { // solid: a painted plank, cut at the corners
      float edge = 0.55 * smoothstep(-0.72, -1.0, t) - 0.55 * smoothstep(0.72, 1.0, t); vec2 g = abs(q.x) - b.x > abs(q.y) - b.y ? q.yx + 77.0 : q; float l = light(vec3(out_ * edge * 1.6, 1.0)); k = I * grain(g) * (0.25 + 1.25 * l); vec2 a = b - abs(q); float mitre = abs(a.x - a.y) * 0.707; if (R < w * 1.5) k *= 1.0 - 0.55 * smoothstep(1.1, 0.0, mitre) * step(max(a.x, a.y), w + 1.0); k += 0.16 * pow(l, 18.0); }
    else if (style < 1.5) { // double: two metal rails
      float u = abs(t) - 0.667; float n = u / 0.333 * sign(t) * -1.0; if (abs(u) < 0.333) { vec3 N = vec3(out_ * n, sqrt(max(0.0, 1.0 - n * n))); float l = light(N), ref = N.x * -0.45 - N.y * 0.75 + 0.15; k = I * (0.12 + 0.85 * smoothstep(-0.6, 0.6, ref)) + mix(vec3(1), I, 0.35) * (0.9 * smoothstep(0.42, 0.60, ref) * smoothstep(0.90, 0.68, ref) + 0.10 * smoothstep(-0.55, -0.85, ref)); k *= 1.0 - 0.4 * smoothstep(0.25, 0.0, abs(ref + 0.05)); } else k = plaster(p) * lamp * 0.42; }
    else if (style < 2.5) { // dashed: leather, sewn on
      float count = max(4.0, floor(all_ / (w * 1.15 + 9.0) + 0.5)), cell = s / all_ * count, u = (fract(cell) - 0.5) * all_ / count, hide = noise(p * 0.42) * 0.6 + noise(p * 1.1) * 0.4; float bump = -0.8 * smoothstep(0.55, 1.0, abs(t)) * sign(t); float half_ = all_ / count * 0.32, thread = max(1.8, w * 0.115); vec2 z = vec2(max(abs(u) - half_, 0.0), t * w * 0.5 + 1.4 * u / half_); float D = length(z), pit = length(vec2(abs(u) - half_ - 1.0, t * w * 0.5 + 1.4 * sign(u))); vec3 N = vec3(out_ * bump + (vec2(noise(p * 0.5 + 3.0), hide) - 0.5) * 0.9, 1.0); k = I * (0.16 + 0.75 * light(N)) * (0.72 + 0.5 * hide); k *= 1.0 - 0.55 * smoothstep(thread * 3.2, thread * 0.6, D); k *= 1.0 - 0.8 * smoothstep(thread * 1.3, thread * 0.5, pit); if (D < thread) { float n = z.y / thread; float twist = 0.5 + 0.5 * sin(u * 2.4 + n * 2.0); k = vec3(0.93, 0.87, 0.72) * (0.35 + 0.65 * sqrt(max(0.0, 1.0 - n * n))) * (0.72 + 0.35 * twist) * lamp; } }
    else if (style < 3.5) { // dotted: lamps, lit one after another
      float count = max(6.0, floor(all_ / (w * 1.55) + 0.5)), cell = s / all_ * count, id = floor(cell), u = (fract(cell) - 0.5) * all_ / count, r = w * 0.36; vec2 z = vec2(u, t * w * 0.5); float D = length(z), phase = id - uTime * 2.2, on = 0.34 + 0.66 * smoothstep(-0.2, 0.9, cos(phase * 6.28318 / max(3.0, floor(count / floor(count / 4.0 + 0.5) + 0.5)))); vec3 hot = I / max(max(I.r, max(I.g, I.b)), 0.05); float rail = light(vec3(out_ * -0.9 * t * smoothstep(0.75, 1.0, abs(t)), 1.0)); k = vec3(0.030, 0.026, 0.028) * (0.6 + 2.6 * rail) + vec3(0.35) * smoothstep(0.90, 0.97, abs(t)) * rail * 0.6; k += hot * on * 0.34 * exp(-max(D - r, 0.0) / (w * 0.22)); if (D < r + 1.6) { k = vec3(0.30, 0.25, 0.20) * (0.4 + 0.9 * rail); if (D < r) { float n = D / r; k = mix(hot * (0.20 + 0.95 * on), vec3(1.0, 0.97, 0.88) * (0.35 + 1.0 * on), on * smoothstep(0.75, 0.05, n)); k += 0.55 * smoothstep(0.24, 0.10, length(z / r - vec2(-0.32, -0.36))); k *= 1.0 - 0.30 * smoothstep(0.7, 1.0, n); } } }
    else if (style < 4.5) { // groove: cut out of the wall, with some paint left in it
      float n = -cos(t * 1.5708) * sign(t), deep = 1.0 - t * t; float wob = noise(p * 0.3) - 0.5; vec3 N = vec3(-out_ * sin(t * 1.5708) * -1.25 + wob * 0.12, 0.75); float l = light(N); float hid = smoothstep(-0.2, 0.9, dot(out_, L.xy) * t * -1.0 + 0.10) ; k = mix(plaster(p), I * (0.8 + 0.3 * noise(p * 0.7)), smoothstep(0.10, 0.55, deep)) * lamp * (0.16 + 1.10 * l) * (1.0 - 0.45 * deep * (1.0 - hid)); }
    else if (style < 5.5) { // ridge: a gilded moulding with a rope down the middle
      float a = abs(t), n = t; float rope = step(a, 0.34); vec3 N; if (rope > 0.5) { float v = t / 0.34, tw = sin(s * 6.28318 / max(5.0, w * 0.32) + v * 2.6); N = vec3(-out_ * v * 1.1 + vec2(tw) * 0.55, 0.75); } else { float v = (a - 0.67) / 0.33; N = vec3(-out_ * sign(t) * (0.9 * v + 0.35), 0.8); } float l = light(N), sp = pow(max(dot(normalize(N), normalize(L + vec3(0, 0, 1))), 0.0), 26.0); k = I * (0.10 + 1.15 * l) * (0.85 + 0.25 * noise(p * 0.5)) + mix(I, vec3(1), 0.5) * sp * 0.75; k *= 1.0 - 0.65 * smoothstep(0.07, 0.0, abs(a - 0.34)) - 0.35 * smoothstep(0.85, 1.0, a); }
    else if (style < 6.5) { float l = light(vec3(-out_ * 1.15, 0.8)); k = I * (0.8 + 0.25 * noise(p * vec2(0.5, 0.9))) * (0.13 + 1.15 * l) * lamp * (1.0 - 0.28 * smoothstep(-1.0, 1.0, t)); k *= 1.0 - 0.4 * smoothstep(0.06, 0.0, 1.0 - abs(t)); } // inset: a tray let into the wall
    else { float l = light(vec3(out_ * 1.05, 0.85)); vec3 N = normalize(vec3(out_ * 1.05, 0.85)); k = I * (0.12 + 1.15 * l) + 0.35 * pow(max(dot(N, normalize(L + vec3(0, 0, 1))), 0.0), 30.0); k += I * 0.35 * smoothstep(0.10, 0.0, 1.0 - t) * l; k *= 1.0 - 0.25 * smoothstep(-0.8, -1.0, t); } // outset: a block that comes out towards you
    float seam = 1.0 - 0.35 * smoothstep(0.02, 0.0, abs(s / all_ - uWipe)) * step(0.001, uWipe) * step(uWipe, 0.999); c = mix(c, k * seam, smoothstep(0.7, -0.4, d) * smoothstep(-0.6, 0.6, in_ + 0.3)); if (style < 1.5 || style > 3.5) c *= 1.0; }
  if (style > 2.5 && style < 3.5) { vec3 hot = uInk / max(max(uInk.r, max(uInk.g, uInk.b)), 0.05); c += hot * 0.10 * (hole ? exp(in_ / 22.0) : exp(-max(d, 0.0) / 34.0)); }
  // The controls are on a shelf under it.
  if (p.y > uFloor) { float y = p.y - uFloor; c = vec3(0.34, 0.20, 0.10) * grain(p) * 0.62 * (1.1 - 0.35 * y / (uSize.y - uFloor)); c += vec3(1.0, 0.8, 0.5) * 0.12 * smoothstep(2.4, 0.0, abs(y - 1.5)); } else c *= 1.0 - 0.30 * smoothstep(14.0, 0.0, uFloor - p.y);
  c = sqrt(max(c, 0.0)); if (p.y > uFloor) { vec4 x = texture(uPage, vUv); c = c * (1.0 - x.a) + x.rgb; } outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion frame

// #region run
let was = null, style = -1, wipe = 1, clock = 0, left = 25, stirred = true; const wake = () => { stirred = true; left = 25; scene?.wake(); };
const scene = pageScene(canvas, page, {
  name: 'border-frames', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.4), look: sim.program(LOOK) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ kit: k, page: tex, dt, W, H }) {
    const b = readBorder(box), key = JSON.stringify(b), moved = key !== was; was = key; if (style < 0) { style = b.style; frame.was = style; } if (b.style !== style) { frame.was = wipe > 0.5 ? style : frame.was; style = b.style; wipe = reduced.matches ? 1 : 0; }
    if (wipe < 1) wipe = Math.min(1, wipe + dt * 1.5); const lamps = style === 3 && !reduced.matches; if (lamps) { clock += dt; left -= dt; }
    k.finish.run(k.look, { uPage: tex, uSize: [W, H], uBox: [box.offsetLeft, box.offsetTop, box.offsetWidth, box.offsetHeight], uWide: b.width, uRound: b.radius, uInk: b.color, uStyle: style, uWas: frame.was, uWipe: wipe, uTime: clock % 1000, uFloor: page.querySelector('.low').offsetTop - 14 }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || moved || wipe < 1 || (lamps && left > 0);
  },
}), frame = { was: 0 };
for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); write();
// #endregion run
window.__frames = { get frames() { return scene.frames; }, get read() { return readBorder(box); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'It reads all eight styles', expect: 'pass', why: 'Give a box off the page each border-style in turn and read it back', run: async () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:100px;height:100px'; document.body.append(d); const got = STYLES.map((s) => { d.style.border = `9px ${s} #336699`; return readBorder(d).style; }); d.remove(); return need(got.join() === '0,1,2,3,4,5,6,7', `${new Set(got).size} different styles.`); } },
  { name: 'It gets the width, the corner and the colour', expect: 'pass', why: 'Read a box with "14px ridge" in pure red and a 30 px corner', run: async () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:100px;height:100px;border:14px ridge #f00;border-radius:30px'; document.body.append(d); const b = readBorder(d); d.remove(); return need(b.width === 14 && b.radius === 30 && b.color[0] === 1 && b.color[1] === 0, `${b.width} px, ${b.radius} px and ${b.color.map((v) => v.toFixed(0)).join(', ')}.`); } },
  { name: 'A CSS transition moves the frame', expect: 'pass', why: 'Pause a border-width animation from 10 to 30 px half way, and read the box', run: async () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:100px;height:100px;border:10px solid #000'; document.body.append(d); const a = d.animate([{ borderWidth: '10px' }, { borderWidth: '30px' }], 1000); a.pause(); a.currentTime = 500; const w = readBorder(d).width; d.remove(); return need(w === 20, `${w} px.`); } },
];
runTests($('tests'), supported ? tests : []);
