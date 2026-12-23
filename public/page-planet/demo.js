// An article wrapped round a small planet. The article is a normal scrolling element. Scrolling it turns
// the planet, so what you've read goes over the horizon, and a day passes on the way round.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('sky'), walk = $('walk'), winter = $('winter');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const R = 700, WIDE = 320, LONG = 740, UNDER = 575;   // the planet's radius, the article's window, and the line of it that's right under the camera

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The camera hangs over the top of the planet and looks down and ahead. far is 1 when you arrive and 0 when you're there. */
function camera(W, H, far = 0) {
  const e = far * far * (3 - 2 * far), up = R + 330 + 2300 * e, tilt = 1.23 - 0.02 * e, ahead = [0, -Math.sin(tilt), Math.cos(tilt)], right = [1, 0, 0];
  return { eye: [0, up, -900 * e], ahead, right, up: cross(ahead, right), zoom: 1.66, half: Math.min(W, H * 0.62) / 2, mid: [W / 2, H / 2] };
}
/** Where a point of the article is on the planet. x is from its middle, y is down from the top of its window. */
const onPlanet = (x, y) => { const f = x / R, t = (UNDER - y) / R; return [R * Math.sin(f), R * Math.cos(f) * Math.cos(t), R * Math.cos(f) * Math.sin(t)]; };
/** And back: the point of the article under a point of the canvas, or null for the sky. */
function under({ eye, ahead, right, up, zoom, half, mid }, px, py) {
  const ray = ahead.map((v, i) => v * zoom + right[i] * (px - mid[0]) / half - up[i] * (py - mid[1]) / half), a = dot(ray, ray), b = dot(ray, eye), c = dot(eye, eye) - R * R, d = b * b - a * c;
  if (d < 0) return null; const p = add(eye, ray, (-b - Math.sqrt(d)) / a); return [R * Math.asin(p[0] / R), UNDER - R * Math.atan2(p[2], p[1])];
}
// #endregion camera

// #region press
/** The page is curved and a hit box is flat. So it's a flat sheet that touches the planet at one point, the one you're pressing. */
function touching({ eye, right: r, up: u, ahead: a, half, zoom, mid }, x, y) {
  const o = onPlanet(x, y), t = (UNDER - y) / R, f = x / R, k = half * zoom;
  const dx = [Math.cos(f), -Math.sin(f) * Math.cos(t), -Math.sin(f) * Math.sin(t)], dy = [0, Math.cos(f) * Math.sin(t), -Math.cos(f) * Math.cos(t)], n = o.map((v) => v / R), from = add(add(o, dx, -x - WIDE / 2), dy, -y);
  const see = new DOMMatrix([r[0], u[0], a[0], 0, r[1], u[1], a[1], 0, r[2], u[2], a[2], 0, -dot(r, eye), -dot(u, eye), -dot(a, eye), 1]);
  const m = new DOMMatrix([k, 0, 0, 0, 0, -k, 0, 0, mid[0], mid[1], 0.5, 1, 0, 0, 1, 0]).multiply(see).multiply(new DOMMatrix([...dx, 0, ...dy, 0, ...n, 0, ...from, 1]));
  // Keep only what it does close to that point: a slant and a stretch, with no perspective and no depth. With
  // depth left in, a finger scrolls the page behind, and with perspective it scrolls too far.
  const p = m.transformPoint(new DOMPoint(x + WIDE / 2, y)), px = p.x / p.w, py = p.y / p.w;
  const xx = (m.m11 - px * m.m14) / p.w, xy = (m.m12 - py * m.m14) / p.w, yx = (m.m21 - px * m.m24) / p.w, yy = (m.m22 - py * m.m24) / p.w;
  return new DOMMatrix([xx, xy, yx, yy, px - xx * (x + WIDE / 2) - yx * y, py - xy * (x + WIDE / 2) - yy * y]);
}
let far = reduced.matches ? 0 : 1, looked = 0, put = '';
function settle(e) {
  const b = canvas.getBoundingClientRect(), c = camera(b.width, b.height, far), p = under(c, e.clientX - b.left, e.clientY - b.top); if (!p || far > 0.02) return;
  const y = Math.max(20, Math.min(LONG, p[1])), x = Math.max(-WIDE / 2, Math.min(WIDE / 2, p[0])), k = `${x | 0} ${y | 0} ${b.width}`; if (k !== put) { put = k; scene.place(touching(c, x, y)); }
}
canvas.addEventListener('pointerdown', settle, true);
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons && performance.now() - looked > 90 && canvas.contains(e.target)) { looked = performance.now(); settle(e); } }, true);
// #endregion press

const COMMON = `
const float R = ${R}.0, AROUND = 4398.23, CELL = AROUND / 128.0;
uniform vec2 uSize, uMiddle; uniform float uHalf, uZoom, uWalked, uDay, uWinter, uTime; uniform vec3 uEye, uRight, uUp, uAhead;
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 look(vec2 px) { vec2 s = (px - uMiddle) / uHalf; return normalize(uAhead * uZoom + uRight * s.x - uUp * s.y); }
float meets(vec3 o, vec3 d, float r) { float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; return h < 0.0 ? -1.0 : -b - sqrt(h); }
// Across, height above the ground, and how far round. Round is counted from the top of the article, so the land turns with it.
vec3 land(vec3 p) { float l = length(p); return vec3(R * asin(clamp(p.x / l, -1.0, 1.0)), l - R, uWalked + ${UNDER}.0 - R * atan(p.z, p.y)); }
float night() { return smoothstep(0.60, 0.80, uDay); }
float dusk() { return smoothstep(0.40, 0.60, uDay) * (1.0 - smoothstep(0.66, 0.84, uDay)); }
vec3 sunWay() { float a = mix(0.95, 3.35, min(uDay * 1.15, 1.0)); return normalize(vec3(cos(a) * 0.8, sin(a) + 0.12, 0.42)); }
`;
// #region planet
const PLANET = COMMON + `
float wet(vec2 g) { float a = g.y / AROUND * 6.28318; vec2 q = vec2(g.x / 150.0 + 3.0, 0) + vec2(cos(a), sin(a)) * 4.4; return noise(q * 1.3 + 9.0) * 0.7 + noise(q * 3.1) * 0.3; }
// What stands in each square of land: a pine, a round tree or a house. y is how close, x is which.
vec2 things(vec3 q, out vec3 local, out float id) {
  vec2 c = vec2(floor(q.x / CELL), mod(floor(q.z / CELL), 128.0)), f = (fract(q.xz / CELL) - 0.5) * CELL; id = hash(c + 0.7); float b = hash(c + 5.3);
  vec2 mid = (c + 0.5) * CELL; local = vec3(f.x - (id - 0.5) * 9.0, q.y, f.y - (b - 0.5) * 9.0);
  if (abs(mid.x) < 186.0 || wet(mid) > 0.545 || b < 0.16) return vec2(0, 7.0);
  if (id > 0.88) { vec3 p = abs(local - vec3(0, 5, 0)) - vec3(7, 6, 5.5); float roof = max(dot(vec2(abs(local.z), local.y - 18.0), vec2(0.72, 0.69)), max(9.5 - local.y, abs(local.x) - 8.5)); float body = length(max(p, 0.0)) + min(max(p.x, max(p.y, p.z)), 0.0); return roof < body ? vec2(4, roof) : vec2(3, body); }
  if (id > 0.62) { float s = 6.5 + b * 4.5; vec3 p = local - vec3(0, s + 5.0, 0); float ball = length(p) - s + noise(local.xy * 0.6 + local.z * 0.5) * 2.2, stem = max(length(local.xz) - 1.2, local.y - 8.0); return stem < ball ? vec2(5, stem) : vec2(2, ball * 0.8); }
  float tall = 20.0 + b * 26.0, y = clamp((local.y - 4.0) / tall, 0.0, 1.0), skirt = (1.0 - y) * (8.0 + b * 3.0) * (0.72 + 0.42 * (1.0 - fract(y * 3.6))); float tree = max((length(local.xz) - skirt) * 0.72, max(local.y - tall - 4.0, 4.0 - local.y)), stem = max(length(local.xz) - 1.1, local.y - 5.0);
  return stem < tree ? vec2(5, stem) : vec2(1, tree);
}
vec3 sky(vec3 d, vec3 sun) {
  float close = length(cross(uEye, d)), up = (close - R) / 900.0;                       // how far this ray passes above the horizon
  float n = night(), k = dusk(); vec3 high = mix(mix(vec3(0.22, 0.52, 0.86), vec3(0.24, 0.22, 0.48), k), vec3(0.012, 0.018, 0.060), n), low = mix(mix(vec3(0.80, 0.93, 0.98), vec3(1.0, 0.56, 0.30), k), vec3(0.10, 0.17, 0.36), n);
  vec3 c = mix(low, high, 1.0 - exp(-max(up, 0.0) * 9.0));
  c += vec3(0.9, 0.95, 1.0) * step(0.9965, hash(floor(d.xz / (abs(d.y) + 0.4) * 190.0))) * n * smoothstep(0.02, 0.12, up) * (0.4 + 0.6 * hash(floor(d.zx * 190.0)));
  c = mix(c, c * 0.35 + vec3(0.02, 0.03, 0.08), smoothstep(0.30, 1.3, up));
  return c;
}
void main() {
  vec3 d = look(vUv * uSize), sun = sunWay(), up = vec3(0), col; float n = night(), k = dusk(), ground = meets(uEye, d, R), prop = 0.0, id, t = meets(uEye, d, R + 50.0);
  vec3 sunny = mix(vec3(1.0, 0.95, 0.84), vec3(1.0, 0.55, 0.28), k) * (1.0 - n) * 1.05 + vec3(0.26, 0.36, 0.66) * n, shade = mix(vec3(0.34, 0.44, 0.58), vec3(0.34, 0.26, 0.42), k) * (1.0 - n) + vec3(0.10, 0.14, 0.29) * n; if (n > 0.5) sun = normalize(vec3(-0.5, 0.75, 0.35));
  col = sky(d, sun); vec3 local, q; vec2 w = vec2(0); bool hit = false; float end = ground > 0.0 ? ground : 1e5;
  if (t > 0.0) for (int i = 0; i < 56; i++) {
    if (t > end) break; q = land(uEye + d * t); if (q.y > 51.0) break; w = things(q, local, id); if (w.y < 0.25) { hit = w.x > 0.5; break; } t += clamp(w.y, 0.3, 7.0);
  }
  if (hit) {
    vec3 p = uEye + d * t, l2; float i2; vec2 e = vec2(0.6, 0); vec3 g = normalize(vec3(things(land(p + e.xyy), l2, i2).y, things(land(p + e.yxy), l2, i2).y, things(land(p + e.yyx), l2, i2).y) - w.y + 1e-5); up = normalize(p); prop = 1.0;
    vec3 leaf = w.x < 1.5 ? mix(vec3(0.07, 0.27, 0.16), vec3(0.14, 0.38, 0.17), id) : w.x < 2.5 ? mix(vec3(0.30, 0.46, 0.12), vec3(0.78, 0.40, 0.12), step(0.84, id)) : w.x < 3.5 ? vec3(0.93, 0.86, 0.74) : w.x < 4.5 ? vec3(0.72, 0.24, 0.17) : vec3(0.25, 0.16, 0.10);
    leaf = mix(leaf, vec3(0.93, 0.96, 1.0), uWinter * smoothstep(0.15, 0.55, dot(g, up)) * step(w.x, 4.5) * (w.x > 2.5 && w.x < 3.5 ? 0.0 : 1.0));
    col = leaf * (sunny * max(dot(g, sun), 0.0) + shade * (0.65 + 0.35 * dot(g, up)) + sunny * 0.10) * (0.55 + 0.45 * smoothstep(0.0, 14.0, q.y));
    if (w.x > 2.5 && w.x < 3.5) { vec2 a = abs(local.z) > 5.0 ? vec2(local.x, local.y) : vec2(local.z, local.y); vec2 b = abs(vec2(abs(a.x) - 3.2, a.y - 6.0)); if (max(b.x, b.y) < 1.5) col = mix(vec3(0.16, 0.20, 0.27), vec3(1.0, 0.72, 0.30) * 1.5, max(n, k * 0.7)); }
  } else if (ground > 0.0) {
    vec3 p = uEye + d * ground; up = p / R; q = land(p); float a = wet(q.xz), fine = noise(q.xz * 0.35) * 0.6 + noise(q.xz * 1.4) * 0.4, meadow = noise(q.xz / 46.0 + 3.0);
    vec3 grass = mix(vec3(0.27, 0.47, 0.17), vec3(0.50, 0.61, 0.22), meadow) * (0.80 + 0.35 * fine); if (hash(floor(q.xz / 3.2)) > 0.975 && meadow > 0.45) grass = mix(vec3(1.0, 0.86, 0.36), vec3(1.0, 0.62, 0.70), hash(floor(q.xz / 3.2) + 2.0));
    grass = mix(grass, vec3(0.90, 0.94, 1.0) * (0.92 + 0.10 * fine), uWinter);
    float sink = smoothstep(0.55, 0.575, a), beach = smoothstep(0.525, 0.555, a); grass = mix(grass, mix(vec3(0.86, 0.78, 0.56), vec3(0.86, 0.90, 0.97), uWinter), beach);
    float dark = 0.0; vec3 l2; float i2; vec3 slide = normalize(sun - up * dot(sun, up) + 1e-4); for (int i = 1; i <= 5; i++) { float h = float(i) * 5.5; vec3 s = land(p + up * h + slide * h * 1.3); vec2 z = things(s, l2, i2); dark = max(dark, smoothstep(2.2, -1.0, z.y) * step(0.5, z.x)); }
    col = grass * (sunny * max(dot(up, sun), 0.05) * (1.0 - 0.72 * dark) + shade * (1.0 - 0.3 * dark));
    if (sink > 0.0) {
      vec3 g = normalize(up + (vec3(noise(q.xz * 0.30 + uTime * 0.7), 0, noise(q.zx * 0.30 - uTime * 0.6)) - 0.5) * 0.10 * (1.0 - uWinter)), r = reflect(d, g); vec3 water = mix(sky(normalize(r + up * 0.2), sun), mix(vec3(0.05, 0.30, 0.42), vec3(0.62, 0.78, 0.88), uWinter) * (sunny + shade), 0.55);
      col = mix(col, water + sunny * pow(max(dot(r, sun), 0.0), 60.0) * 1.2, sink);
    }
    vec2 c = floor(q.xz / CELL), m = (c + 0.5) * CELL; vec3 l3; float i3; vec2 z = things(vec3(q.x, 3.0, q.z), l3, i3); if (i3 > 0.88 && z.x > 2.5) col += vec3(1.0, 0.60, 0.22) * exp(-max(length(l3.xz) - 6.0, 0.0) / 4.5) * max(n, k * 0.5) * 1.1;
  }
  // Air: the edge of the planet fades into the sky.
  if (hit || ground > 0.0) { float rim = pow(abs(1.0 - max(dot(up, -d), 0.0)), 4.0); vec3 air = mix(mix(vec3(0.74, 0.90, 0.98), vec3(1.0, 0.58, 0.34), k), vec3(0.12, 0.20, 0.42), n); col = mix(col, air, rim * 0.72); }
  outColor = vec4(col, prop);
}`;
// #endregion planet

// #region article
// The article at full size, on the same planet. By day it's ink on a pale path. At night the letters are lit.
const ARTICLE = COMMON + `
uniform sampler2D uPlanet, uPage;
vec4 page(vec2 g) { vec2 q = vec2(g.x / ${WIDE}.0 + 0.5, (g.y - uWalked) / ${LONG}.0); return q.y < 0.0 || q.y > 1.0 || q.x < 0.0 || q.x > 1.0 ? vec4(0) : texture(uPage, q); }
void main() {
  vec2 px = vUv * uSize; vec4 p = texture(uPlanet, vUv); vec3 c = p.rgb, d = look(px); float t = meets(uEye, d, R), n = night(), k = dusk();
  if (t > 0.0 && p.a < 0.98) {
    vec3 at = uEye + d * t, up = at / R, q = land(at); vec2 g = q.xz, gx = dFdx(g), gy = dFdy(g); float e = length(vec2(gx.x, gy.x)), side = abs(g.x) + (noise(vec2(g.y / 13.0, g.x > 0.0 ? 3.0 : 8.0)) - 0.5) * 7.0, path = smoothstep(${WIDE / 2 + 9}.0 + e, ${WIDE / 2 + 9}.0 - e, side) * (1.0 - p.a);
    vec4 s = vec4(0); for (int i = 0; i < 4; i++) s += page(g + gy * (float(i) - 1.5) * 0.25); s *= 0.25;
    vec3 sunny = mix(vec3(1.0, 0.97, 0.90), vec3(1.0, 0.72, 0.52), k), paper = mix(vec3(0.965, 0.935, 0.86), vec3(0.96, 0.975, 1.0), uWinter) * (0.965 + 0.05 * noise(g * 0.8)) * sunny; paper = mix(paper, vec3(0.055, 0.075, 0.150), n * 0.97) * (1.0 - 0.10 * smoothstep(${WIDE / 2 - 6}.0, ${WIDE / 2 + 9}.0, side));
    vec3 ink = s.rgb / max(s.a, 0.01); float grey = 1.0 - smoothstep(0.05, 0.3, max(ink.r, max(ink.g, ink.b)) - min(ink.r, min(ink.g, ink.b)));
    vec3 lit = mix(ink * 1.25 + 0.12, vec3(1.0, 0.90, 0.68), grey); ink = mix(ink, lit, n);
    vec3 road = mix(paper, ink, s.a); float rim = pow(abs(1.0 - max(dot(up, -d), 0.0)), 4.0); road = mix(road, mix(mix(vec3(0.74, 0.90, 0.98), vec3(1.0, 0.58, 0.34), k), vec3(0.12, 0.20, 0.42), n), rim * 0.72);
    c = mix(c, road, path);
  }
  // The sun or the moon, and snow.
  vec2 way = px - uMiddle, sun = uSize * vec2(0.5, 0.0) + vec2(mix(-0.30, 0.34, smoothstep(0.0, 0.62, uDay)) * uSize.x, uSize.y * (0.11 + 0.17 * smoothstep(0.42, 0.68, uDay))); vec2 moon = uSize * vec2(0.24, 0.085); float r = distance(px, sun), m = distance(px, moon);
  if (t < 0.0) { c = mix(c, mix(vec3(1.0, 0.98, 0.88), vec3(1.0, 0.82, 0.52), k), smoothstep(17.0, 15.6, r) * (1.0 - n)); c = mix(c, vec3(0.93, 0.94, 0.98), smoothstep(13.0, 12.0, m) * smoothstep(10.0, 12.0, distance(px, moon + vec2(6, -3))) * n); }
  c += mix(vec3(1.0, 0.90, 0.66), vec3(1.0, 0.55, 0.24), k) * exp(-r / 48.0) * 0.40 * (1.0 - n) * (t < 0.0 ? 1.0 : 0.6);
  for (int i = 0; i < 3 && uWinter > 0.01; i++) { float z = 26.0 + float(i) * 15.0; vec2 f = (px + vec2(sin(uTime * 0.6 + float(i)) * 9.0, -uTime * (34.0 + 22.0 * float(i)))) / z, h = floor(f); vec2 o = fract(f) - 0.3 - 0.4 * vec2(hash(h + float(i)), hash(h + 7.0)); c = mix(c, vec3(1), smoothstep(1.5 / z + 0.02, 0.6 / z, length(o)) * uWinter * 0.8 * step(0.45, hash(h + 3.0))); }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion article

// #region run
let clock = 0, white = 0, idle = 0, last = -1;
const scene = pageScene(canvas, walk, {
  name: 'page-planet', status: $('status'), geometry: ({ W, H }) => touching(camera(W, H), 0, 470),
  setup({ sim, W, w, h }) {
    const part = w > W * 2.4 ? 0.5 : w > W * 1.4 ? 0.65 : 1, k = { planet: sim.program(PLANET), article: sim.program(ARTICLE), small: sim.target(Math.round(w * part), Math.round(h * part), 'rgba16f') };
    k.free = () => { sim.free(k.small); sim.gl.deleteProgram(k.planet.p); sim.gl.deleteProgram(k.article.p); }; put = ''; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    clock += dt; idle += dt; const top = walk.scrollTop, room = walk.scrollHeight - walk.clientHeight; if (changed || top !== last) idle = 0; last = top;
    far = Math.max(0, far - Math.min(dt, 0.1) / 2.6); white += ((winter.checked ? 1 : 0) - white) * (1 - Math.exp(-dt * 2.2)); if (Math.abs(white - winter.checked) < 0.004) white = +winter.checked;
    const c = camera(W, H, far), all = { uSize: [W, H], uMiddle: c.mid, uHalf: c.half, uZoom: c.zoom, uEye: c.eye, uRight: c.right, uUp: c.up, uAhead: c.ahead, uWalked: top, uDay: Math.min(1, Math.max(0, top / Math.max(1, room))), uWinter: white, uTime: reduced.matches ? 0 : clock % 900 };
    sim.run(k.planet, k.small, all); sim.run(k.article, null, { ...all, uPlanet: k.small, uPage: tex });
    return far > 0 || white !== +winter.checked || !reduced.matches && idle < (white ? 25 : 6);
  },
});
walk.addEventListener('scroll', () => scene.wake(), { passive: true });
winter.addEventListener('change', () => scene.wake());
$('home').addEventListener('click', () => walk.scrollTo({ top: 0, behavior: reduced.matches ? 'auto' : 'smooth' }));
// #endregion run
window.__planet = { get frames() { return scene.frames; }, get clock() { return clock; }, get far() { return far; }, get idle() { return idle; }, spot(el) { let x = el.offsetWidth / 2, y = el.offsetHeight / 2; for (let e = el; e && e !== walk; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } y -= walk.scrollTop; const b = canvas.getBoundingClientRect(), p = touching(camera(b.width, b.height, far), x - WIDE / 2, y).transformPoint(new DOMPoint(x, y)); return [b.left + p.x / p.w, b.top + p.y / p.w, y]; } };

// ---------------------------------------------------------------- live checks
const LONGER = '<div drawable style="position:relative;margin:0;width:320px;height:300px;overflow:auto;scrollbar-width:none"><div style="height:900px"><button type="button" style="all:revert;position:absolute;left:110px;top:420px;width:100px;height:50px">Press</button></div></div>';
const tests = [
  { name: 'Scrolling an element raises a paint event that names it', expect: 'pass', why: 'Set scrollTop on a drawable element with overflow: auto and read changedElements. Nothing else is needed to turn the planet',
    run: async () => {
      const f = await drawn(LONGER, 320, 300); await tick(); await tick(); const got = await namedBy(f, () => { f.el.scrollTop = 300; });
      return need(got?.includes(f.el), got ? `${got.length} element named, the one that scrolled.` : 'No paint event named the element.');
    } },
  { name: 'A point of the article goes to the screen and back', expect: 'pass', why: 'Put 40 points of the article through the matrix of the sheet that touches there, then find what is under each on the curved planet, and take the largest gap',
    run: async () => {
      const c = camera(380, 640); let most = 0; for (let i = 0; i < 40; i++) { const x = (i % 5) * 60 - 120, y = 120 + Math.floor(i / 5) * 70, p = touching(c, x, y).transformPoint(new DOMPoint(x + WIDE / 2, y)), q = under(c, p.x / p.w, p.y / p.w); most = Math.max(most, Math.hypot(q[0] - x, q[1] - y)); }
      return need(most < 0.1, `The largest gap is ${most.toFixed(4)} px.`);
    } },
  { name: 'A button takes a press after the article has scrolled and bent', expect: 'pass', why: 'Scroll the element, give it the matrix of the sheet touching the planet at the button, and ask elementFromPoint() there and 45 px higher',
    run: async () => {
      const f = await drawn(LONGER, 380, 640), c = camera(380, 640), b = f.el.querySelector('button'); f.el.scrollTop = 200; await tick(); await tick();
      const m = touching(c, 0, 245), q = geometryUnit(f.cv, f.el, 320); f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(m) }); f.el.toggleAttribute('data-x'); await tick();
      const p = m.transformPoint(new DOMPoint(160, 245)), r = f.cv.getBoundingClientRect(), x = r.left + p.x / p.w, y = r.top + p.y / p.w, on = document.elementFromPoint(x, y), off = document.elementFromPoint(x, y - 45);
      return need(on === b && off !== b, `At the button: ${on?.localName}. 45 px higher: ${off?.localName}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
