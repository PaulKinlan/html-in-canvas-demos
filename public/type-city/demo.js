// A page as a city at night. The ink is the buildings and the gaps are the streets. How tall a building
// is comes from how thick the stroke is, so the heading is the tall end of town and the labels are low.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('city'), page = $('page'), height = $('height'), rush = $('rush');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PW = 360, PH = 520, ROOF = 14;              // the page in CSS pixels, and how high up its hit box is

// #region map
// The map: for each point, how far it is to the nearest edge of the ink, and the colour of that ink. It's
// made by jump flooding, a dozen passes that each look half as far away as the one before.
const SEED = `
uniform sampler2D uPage;
void main() { vec4 t = texture(uPage, vUv); bool ink = max(t.r, max(t.g, t.b)) > 0.45; vec2 at = gl_FragCoord.xy; outColor = ink ? vec4(at, vec2(-4000)) : vec4(vec2(-4000), at); }`;
const JUMP = `
uniform sampler2D uFrom; uniform float uFar;
void main() {
  vec4 best = vec4(-4000); vec2 near = vec2(1e9), at = gl_FragCoord.xy; ivec2 n = textureSize(uFrom, 0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(at) + ivec2(x, y) * int(uFar); if (any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, n))) continue;
    vec4 s = texelFetch(uFrom, c, 0); vec2 d = vec2(distance(s.xy, at), distance(s.zw, at));
    if (d.x < near.x) { near.x = d.x; best.xy = s.xy; } if (d.y < near.y) { near.y = d.y; best.zw = s.zw; }
  }
  outColor = best;
}`;
const MAP = `
uniform sampler2D uFrom, uPage; uniform float uUnit;
void main() {
  vec4 s = texture(uFrom, vUv); vec2 at = gl_FragCoord.xy, n = vec2(textureSize(uFrom, 0));
  float out1 = distance(s.xy, at), in1 = distance(s.zw, at), d = out1 > 0.1 ? min(out1, 900.0) - 0.5 : 0.5 - min(in1, 900.0);
  vec2 deep = s.xy + (out1 > 0.1 ? normalize(s.xy - at) * 1.5 : vec2(0));
  outColor = vec4(texture(uPage, deep / n).rgb, d * uUnit);
}`;
// #endregion map

// #region city
const CITY = `
uniform sampler2D uMap; uniform vec2 uSize, uMiddle; uniform float uHalf, uZoom, uTime, uRush, uWake; uniform vec3 uEye, uRight, uUp, uAhead;
const vec2 PAGE = vec2(${PW}, ${PH}); const float TOP = 82.0; const vec3 HAZE = vec3(0.150, 0.058, 0.125);
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
// The distance to the nearest wall, less than 0 inside a building. The page's own city in the middle, and
// plain blocks from there to the horizon.
float walls(vec2 p, out vec3 neon) {
  vec2 q = p + PAGE * 0.5, o = max(abs(p) - PAGE * 0.5, 0.0); float off = max(o.x, o.y);
  vec2 g = p / 30.0, c = floor(g); vec2 b = abs(fract(g) - 0.5) * 30.0; float w = 7.0 + 4.0 * hash(c + 7.0);
  float block = max(b.x - w, b.y - (18.0 - w)); if (hash(c) < 0.16) block = 6.0;
  if (off > 16.0) { neon = mix(vec3(1.0, 0.62, 0.30), vec3(0.45, 0.62, 1.0), step(0.72, hash(c + 3.0))) * 0.22; return block; }
  vec4 m = texture(uMap, clamp(q / PAGE, 0.001, 0.999)); neon = m.rgb;
  return off > 0.0 ? max(min(m.a, 17.0 - off), 0.5) : m.a;
}
// Buildings step back as they go up, so a thick stroke makes a tall tower.
float tall(float d, vec2 p) {
  float deep = min(-d, 12.0), step1 = floor(deep / 2.9), lot = hash(floor(p / 9.0));
  return (6.0 + step1 * 15.0 + lot * (0.5 + step1 * 1.8)) * uWake;
}
vec3 street(vec2 p, float d, vec3 neon) {
  vec3 c = vec3(0.012, 0.014, 0.026) + neon * 0.55 * exp(-max(d, 0.0) / 4.0) + neon * 0.10 * exp(-max(d, 0.0) / 26.0);
  vec2 o = abs(p) - PAGE * 0.5; bool away = max(o.x, o.y) > 16.0;
  for (int k = 0; k < 2; k++) {                              // the traffic: white one way, red the other
    vec2 q = k == 0 ? p : p.yx; float wide = away ? 30.0 : 26.0, road = floor(q.y / wide + 0.5), y = q.y - road * wide, way = y > 0.0 ? 1.0 : -1.0;
    float x = q.x - way * uTime * (24.0 + 14.0 * hash(vec2(road, way))), car = floor(x / 13.0);
    if (hash(vec2(car, road * 2.0 + way + float(k) * 91.0)) > mix(0.10, 0.62, uRush)) continue;
    vec2 a = vec2(fract(x / 13.0) * 13.0 - 6.5, abs(y) - 1.7); float tail = way * a.x < 0.0 ? 4.2 : 0.9;
    c += (way > 0.0 ? vec3(1.0, 0.80, 0.50) : vec3(1.0, 0.10, 0.05)) * exp(-a.x * a.x / (tail * tail) - a.y * a.y / 0.45) * smoothstep(1.4, 2.6, d) * (away ? 1.3 : 1.7);
  }
  return c;
}
void main() {
  vec2 s = (vUv * uSize - uMiddle) / uHalf; vec3 ray = normalize(uAhead * uZoom + uRight * s.x - uUp * s.y);
  vec3 sky = mix(HAZE, vec3(0.008, 0.010, 0.036), 1.0 - exp(-max(ray.y, 0.0) * 9.0)), col = sky, neon;
  if (ray.y > 0.0) col += step(0.9975, hash(floor(ray.xz / ray.y * 60.0))) * smoothstep(0.05, 0.4, ray.y) * 0.5;
  float flat1 = length(ray.xz), t = ray.y < 0.0 && uEye.y > TOP ? (TOP - uEye.y) / ray.y : 0.0, was = t, d = 1.0; bool hit = false;
  float ground = ray.y < 0.0 ? -uEye.y / ray.y : 1e5, end = min(ground, 3000.0); vec3 p;
  for (int i = 0; i < 88 && t < end; i++) {
    p = uEye + ray * t; d = walls(p.xz, neon);
    if (d < 0.0) { float h = tall(d, p.xz); if (p.y < h) { hit = true; break; } was = t; t += clamp((p.y - h) / max(-ray.y, 0.001), 0.25, 1.3 / flat1); }
    else { was = t; t += max(d, 0.35) / flat1 * (1.0 + t * 0.0004); }
    if (ray.y > 0.0 && p.y > TOP) { t = 1e5; break; }
  }
  if (hit) {
    for (int i = 0; i < 6; i++) { float m = (was + t) * 0.5; p = uEye + ray * m; d = walls(p.xz, neon); if (d < 0.0 && p.y < tall(d, p.xz)) t = m; else was = m; }
    p = uEye + ray * t; d = walls(p.xz, neon); float h = tall(d, p.xz); vec3 back = uEye + ray * was, n2;
    float e = 0.7; vec2 g = normalize(vec2(walls(p.xz + vec2(e, 0), n2) - walls(p.xz - vec2(e, 0), n2), walls(p.xz + vec2(0, e), n2) - walls(p.xz - vec2(0, e), n2)) + 1e-5);
    float db = walls(back.xz, n2), over = db < 0.0 ? tall(db, back.xz) : 0.0; bool roof = db < 0.0 && back.y >= over && abs(over - h) < 0.5;
    float fine = smoothstep(0.7, 2.0, 2.3 * uHalf * uZoom / t);        // far off, the windows melt into an even glow
    if (roof) {
      float rim = fract(-d / 2.9), edge = -d < 2.9 ? smoothstep(1.5, 0.3, -d) : smoothstep(0.30, 0.05, rim) * 0.5;
      col = neon * (0.30 + 1.15 * edge) + vec3(0.010, 0.012, 0.022);
    } else {
      vec2 w = vec2(dot(p.xz, vec2(-g.y, g.x)) / 2.3, p.y / 3.4), c = floor(w), f = abs(fract(w) - 0.5);
      float lit = step(0.52, hash(c + floor(g * 3.0) * 13.0 + floor(p.xz / 9.0))), pane = smoothstep(0.40, 0.30, f.x) * smoothstep(0.36, 0.26, f.y);
      vec3 warm = mix(vec3(1.0, 0.72, 0.36), vec3(0.72, 0.86, 1.0), step(0.8, hash(c * 1.7)));
      col = vec3(0.012, 0.014, 0.028) + neon * 0.05 + mix(warm, neon * 1.6 + 0.12, step(0.35, max(neon.r, neon.b))) * mix(0.24, lit * pane * 1.25, fine) + neon * 0.75 * smoothstep(1.7, 0.4, h - p.y) + neon * 0.45 * exp(-p.y / 7.0);
    }
  } else if (ground < 3000.0) {
    p = uEye + ray * ground; d = walls(p.xz, neon); col = street(p.xz, d, neon); t = ground;
    vec2 o = abs(p.xz) - PAGE * 0.5;
    if (max(o.x, o.y) < 0.0) {                                // the open ground on the page is wet, so it shows the towers
      vec3 down = normalize(vec3(ray.x, -ray.y, ray.z) + vec3(hash(floor(p.xz * 1.5)) - 0.5, 0, hash(floor(p.zx * 1.5)) - 0.5) * 0.05), n3; float f = length(down.xz), u = 1.0;
      for (int i = 0; i < 26; i++) {
        vec3 q = p + down * u; if (q.y > TOP) break; float e = walls(q.xz, n3);
        if (e < 0.0 && q.y < tall(e, q.xz)) { col += n3 * (0.50 * exp(-u / 70.0) + 0.05) * (1.0 - 0.75 * abs(ray.y)); break; }
        u += max(abs(e), 1.4) / f;
      }
    }
  } else t = 3000.0;
  float fog = ray.y < 0.0 || hit ? 1.0 - exp(-pow(abs(t * flat1 / 1500.0), 2.0)) : 0.0;
  col = mix(col, HAZE, clamp(fog, 0.0, 1.0) * step(t, 5000.0));
  outColor = vec4(col, 1);
}`;
// #endregion city
const LOOK = `
uniform sampler2D uCity, uGlow; uniform vec2 uSize;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
void main() {
  vec3 c = texture(uCity, vUv).rgb + texture(uGlow, vUv).rgb * 0.85;
  c = c * (1.0 + c * 0.15) / (1.0 + c * 0.55); c *= 1.0 - 0.35 * pow(length(vUv - 0.5) * 1.25, 3.0);
  outColor = vec4(pow(max(c, 0.0), vec3(0.80)) + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1);
}`;
const BLUR = `
uniform sampler2D uFrom; uniform vec2 uStep; uniform float uCut;
void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 12.0); s += min(max(texture(uFrom, vUv + uStep * float(i)).rgb - uCut, 0.0), vec3(1.5)) * k; w += k; } outColor = vec4(s / w, 1); }`;

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
let yaw = 0.42, spin = 0, high = reduced.matches ? 0.5 : 0.02, clock = 0, idle = 0, grab = null;
/** high goes from 0, down among the roofs, to 1, straight above. */
function camera(W, H, up = high, round = yaw) {
  const pitch = 0.13 + up ** 1.2 * 1.40, far = 400 + 820 * up ** 0.9, at = [0, 16, 24 * (1 - up)];
  const eye = [at[0] + Math.sin(round) * Math.cos(pitch) * far, at[1] + Math.sin(pitch) * far, at[2] + Math.cos(round) * Math.cos(pitch) * far];
  const ahead = unit(add(at, eye, -1)), right = unit(cross(ahead, [0, 1, 0]));
  return { eye, ahead, right, up: cross(right, ahead), zoom: 1.62 + up * 2.88, half: Math.min(W, H * 0.62) / 2, mid: [W / 2, H * (0.43 + 0.08 * up)] };
}
/** The page's CSS pixels to the canvas's CSS pixels, for a page laid out flat, `top` above the ground. */
function onRoofs({ eye, right: r, up: u, ahead: a, half, zoom, mid }, top = ROOF) {
  const k = half * zoom, see = new DOMMatrix([r[0], u[0], a[0], 0, r[1], u[1], a[1], 0, r[2], u[2], a[2], 0, -dot(r, eye), -dot(u, eye), -dot(a, eye), 1]);
  const lens = new DOMMatrix([k, 0, 0, 0, 0, -k, 0, 0, mid[0], mid[1], 0.5, 1, 0, 0, 1, 0]);
  return lens.multiply(see).multiply(new DOMMatrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, -PW / 2, top, -PH / 2, 1]));
}
function fly(dt) {
  clock += dt; idle += dt;
  const using = page.contains(document.activeElement) && document.activeElement.matches('h2, input:focus-visible');
  const want = using ? 1 : height.valueAsNumber / 100;     // up above while you type, so you can read it
  high += (want - high) * (1 - Math.exp(-dt * (clock < 4 ? 0.9 : 3)));
  if (!grab) { const drift = using ? 0 : 0.34 * Math.sin(clock * 0.16 + 1.2); spin *= Math.exp(-dt * 1.6); yaw += spin * dt; if (Math.abs(spin) < 0.2) yaw += (drift - yaw) * (1 - Math.exp(-dt * (using ? 3 : 0.5))); }
}
// #endregion camera

// #region press
// The camera never stops, and moving a hit box makes the browser paint the page again. So the page's hit
// box is moved only when a press or a pointer comes, to where the page is at that moment.
let put = '';
function settle(e) {
  const b = canvas.getBoundingClientRect(), c = camera(b.width, b.height), top = roofUnder(c, e.clientX - b.left, e.clientY - b.top), k = `${yaw.toFixed(3)} ${high.toFixed(3)} ${b.width} ${top}`;
  if (k !== put) { put = k; scene.place(onRoofs(c, top)); }
}
/** Tall things are pressed on their sides as well. Come down from the top and stop at the first floor of one under the pointer. */
function roofUnder({ eye, ahead, right, up, zoom, half, mid }, px, py) {
  const ray = ahead.map((v, i) => v * zoom + right[i] * (px - mid[0]) / half - up[i] * (py - mid[1]) / half);
  const thumb = [height.offsetLeft + 23 + (height.offsetWidth - 46) * height.value / 100, height.offsetTop + 26], box = [rush.offsetLeft + 25, rush.offsetTop + 25];
  for (let h = 66; h > ROOF; h -= 4) {
    const t = (h - eye[1]) / ray[1], x = eye[0] + ray[0] * t + PW / 2, y = eye[2] + ray[2] * t + PH / 2, inset = (h - 6) / 15 * 2.9;
    if (Math.hypot(x - thumb[0], y - thumb[1]) < 24 - inset || h < 36 && Math.max(Math.abs(x - box[0]), Math.abs(y - box[1])) < 26 - inset) return h;
  }
  return ROOF;
}
canvas.addEventListener('pointerdown', settle, true);
let looked = 0;
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons && performance.now() - looked > 90 && canvas.contains(e.target)) { looked = performance.now(); settle(e); } }, true);
canvas.addEventListener('pointerdown', (e) => { idle = 0; const at = document.elementFromPoint(e.clientX, e.clientY); if (!at?.closest?.('input, button, label, [contenteditable]')) grab = { id: e.pointerId, x: e.clientX, yaw, t: performance.now(), on: false }; });
canvas.addEventListener('pointermove', (e) => {
  if (grab?.id !== e.pointerId) return;
  const dx = e.clientX - grab.x, now = performance.now();
  if (!grab.on && Math.abs(dx) > 6) { grab.on = true; canvas.setPointerCapture(e.pointerId); }
  if (grab.on) { const to = grab.yaw - dx / canvas.clientWidth * 3; spin = Math.max(-3, Math.min(3, (to - yaw) / Math.max(0.008, (now - grab.t) / 1000))); yaw = to; grab.t = now; }
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (grab?.id === e.pointerId) grab = null; });
page.addEventListener('submit', (e) => e.preventDefault());
for (const t of ['input', 'change', 'focusin', 'focusout']) page.addEventListener(t, () => { idle = 0; scene.wake(); });
// #endregion press

// #region run
let mapped = false, pace = 0, seen = 0;
const scene = pageScene(canvas, page, {
  name: 'type-city', status: $('status'), geometry: ({ W, H }) => onRoofs(camera(W, H)),
  setup({ sim, W, w, h }) {
    const P = { seed: SEED, jump: JUMP, map: MAP, city: CITY, blur: BLUR, look: LOOK }, k = {}, part = w > W * 2.4 ? 0.55 : w > W * 1.4 ? 0.75 : 1;
    for (const n in P) k[n] = sim.program(P[n]);
    k.flood = sim.pair(PW * 1.6, PH * 1.6, 'rgba16f', 'nearest'); k.plan = sim.target(PW * 1.6, PH * 1.6, 'rgba16f');
    k.view = sim.target(Math.round(w * part), Math.round(h * part), 'rgba16f'); k.glow = [0, 1].map(() => sim.target(Math.round(W / 3), Math.round(h / w * W / 3), 'rgba16f'));
    k.free = () => { sim.free(k.flood, k.plan, k.view, ...k.glow); for (const n in P) sim.gl.deleteProgram(k[n].p); };
    mapped = false; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    if (changed || !mapped) {
      mapped = true; sim.run(k.seed, k.flood.write, { uPage: tex }); k.flood.swap();
      for (const uFar of [512, 256, 128, 64, 32, 16, 8, 4, 2, 1, 1]) { sim.run(k.jump, k.flood.write, { uFrom: k.flood.read, uFar }); k.flood.swap(); }
      sim.run(k.map, k.plan, { uFrom: k.flood.read, uPage: tex, uUnit: 1 / 1.6 });
    }
    fly(dt);
    // Still slower than about 50 frames a second after 30 of them? Draw the city a little smaller, but never below 1.2 pixels for each CSS pixel.
    if (dt && dt < 0.2) { pace += (dt - pace) / ++seen; if (seen === 30) { if (pace > 0.0205 && k.view.w * 0.86 > W * 1.2) { const { w, h } = k.view; sim.free(k.view); k.view = sim.target(Math.round(w * 0.86), Math.round(h * 0.86), 'rgba16f'); } pace = seen = 0; } }
    const c = camera(W, H);
    sim.run(k.city, k.view, { uMap: k.plan, uSize: [W, H], uMiddle: c.mid, uHalf: c.half, uZoom: c.zoom, uEye: c.eye, uRight: c.right, uUp: c.up, uAhead: c.ahead, uTime: reduced.matches ? 0 : clock, uRush: rush.checked ? 1 : 0, uWake: reduced.matches ? 1 : Math.min(1, 0.05 + clock / 2.2) ** 0.6 });
    sim.run(k.blur, k.glow[1], { uFrom: k.view, uStep: [1 / k.glow[1].w, 0], uCut: 0.25 }); sim.run(k.blur, k.glow[0], { uFrom: k.glow[1], uStep: [0, 1 / k.glow[1].h], uCut: 0 });
    sim.run(k.look, null, { uCity: k.view, uGlow: k.glow[0], uSize: [W, H] });
    return !reduced.matches && idle < 90 || idle < 3 || !!grab || Math.abs(spin) > 0.02;
  },
});
// #endregion run
window.__city = { roofUnder, camera, onRoofs, get frames() { return scene.frames; }, get clock() { return clock; }, get high() { return high; }, get yaw() { return yaw; }, spot(x, y, top) { const c = canvas.getBoundingClientRect(), p = onRoofs(camera(c.width, c.height), top).transformPoint(new DOMPoint(x, y)); return [c.left + p.x / p.w, c.top + p.y / p.w]; } };

// ---------------------------------------------------------------- live checks
const FORM = '<div drawable style="position:relative;margin:0;width:360px;height:520px;font:20px system-ui"><button type="button" style="all:revert;position:absolute;left:130px;top:280px;width:100px;height:60px">Press</button></div>';
const tests = [
  { name: 'A page seen from low down takes a press where it is seen', expect: 'pass', why: 'Give an element the 4 by 4 matrix of the lowest camera and ask elementFromPoint() at the middle of its button and well below it',
    run: async () => {
      const f = await drawn(FORM, 360, 520), b = f.el.querySelector('button'), m = onRoofs(camera(360, 520, 0.05, 0.3)); await tick();
      const q = geometryUnit(f.cv, f.el, 360); f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(m) }); f.el.toggleAttribute('data-x'); await tick();
      const p = m.transformPoint(new DOMPoint(180, 310)), r = f.cv.getBoundingClientRect(), x = p.x / p.w, y = p.y / p.w;
      const on = document.elementFromPoint(r.left + x, r.top + y), off = document.elementFromPoint(r.left + x, r.top + y + 40);
      return need(on === b && off !== b, `The button's middle is at ${x.toFixed(0)}, ${y.toFixed(0)}: ${on?.localName}. 40 px below: ${off?.localName}.`);
    } },
  { name: 'The side of a tower counts as the tower', expect: 'pass', why: 'From a low camera, look at a point 40 px up the slider thumb, and at the same page point on the ground beside it, and ask which floor is under each',
    run: async () => {
      const c = camera(360, 620, 0.3, 0.3), x = height.offsetLeft + 23 + (height.offsetWidth - 46) * height.value / 100, y = height.offsetTop + 26;
      const at = (h, dx) => { const p = onRoofs(c, h).transformPoint(new DOMPoint(x + dx, y)); return roofUnder(c, p.x / p.w, p.y / p.w); }, up = at(40, 0), beside = at(0, 60);
      return need(up >= 36 && beside === ROOF, `Up the tower: floor ${up}. Beside it: ${beside}, the height of the low roofs.`);
    } },
  { name: 'Moving the slider raises a paint event, so its tower moves', expect: 'pass', why: 'Change the value of a range input in a drawable element and read changedElements',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:60px"><input type="range" style="all:revert;width:180px" value="10"></div>', 200, 60); await tick(); await tick();
      const got = await namedBy(f, () => { f.el.firstChild.value = 80; });
      return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the slider in it.` : 'No paint event named the element.');
    } },
];
runTests($('tests'), supported ? tests : []);
