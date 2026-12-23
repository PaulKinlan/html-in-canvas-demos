// A cockpit. One form is the dashboard, bent round you by a shader. The speed button in it is read again from the same
// texture and added to the windscreen, where it can't be pressed.
import { banner, runTests, testStage } from '/shared/support.js';
import { pageScene } from '/lib/page-scene.js';
import { fixtureCanvas, reducedMotion } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('cockpit'), dash = $('dash'), SIZE = 400;       // the form is 400 by 400 CSS pixels
const say = (t) => { $('status').textContent = t; };

// #region curve
// The dashboard is on the inside of a cylinder and your eye is on its axis. ANGLE is how far round it goes each way.
const ANGLE = 0.44;
/** Sizes in CSS pixels: the middle, the height of your eyes, how far off the screen is, and the top of the dashboard. */
function room(W, H) { const half = Math.min(W / 2 - 4, 205), F = half / Math.tan(ANGLE), k = 2 * ANGLE * F / SIZE, top = H - SIZE * k - 34; return { x: W / 2, eye: Math.max(120, top - 118), F, k, top }; }
/** From a place in the canvas to a place in the form, 0 to 1 each way. */
function onDash(px, py, r) { const a = Math.atan((px - r.x) / r.F); return [0.5 + 0.5 * a / ANGLE, ((py - r.eye) * Math.cos(a) - (r.top - r.eye)) / (SIZE * r.k)]; }
const CURVE = `
vec2 onDash(vec2 p) { float a = atan((p.x - uRoom.x) / uRoom.z); return vec2(0.5 + 0.5 * a / ${ANGLE}, ((p.y - uRoom.y) * cos(a) - (uTop - uRoom.y)) / (${SIZE}.0 * uRoom.w)); }`;
// #endregion curve

// #region road
const ROAD = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// How high the hills are in a direction.
float ridge(float a, float seed) { return noise(vec2(a * 3.0, seed)) * 0.6 + noise(vec2(a * 8.0, seed + 5.0)) * 0.3 + noise(vec2(a * 21.0, seed + 9.0)) * 0.1; }
vec3 skyAt(vec2 d, float night, float dusk) {
  float h = clamp(-d.y * 1.5, 0.0, 1.0);
  vec3 day = mix(vec3(0.72, 0.85, 0.94), vec3(0.20, 0.46, 0.78), h), set = mix(mix(vec3(1.0, 0.50, 0.20), vec3(0.74, 0.30, 0.42), smoothstep(0.0, 0.30, h)), vec3(0.13, 0.14, 0.36), smoothstep(0.18, 0.85, h)), dark = mix(vec3(0.055, 0.065, 0.13), vec3(0.008, 0.012, 0.035), h);
  return mix(mix(day, set, dusk), dark, night);
}
// What's outside, for a direction from your eye. d.x is across, d.y is down, for something one metre in front of you.
vec3 outside(vec2 d, float px) {
  float night = uNight, dusk = uDusk; vec3 sky = skyAt(d, night, dusk), haze = skyAt(vec2(d.x, 0.0), night, dusk); vec3 col = sky; float turn = d.x + uHeading;
  if (d.y < 0.06) {
    vec2 q = vec2(turn, d.y) * 150.0, id = floor(q); vec2 o = vec2(hash(id), hash(id + 31.0)) * 0.7 + 0.15; col += night * step(0.955, hash(id + 7.0)) * smoothstep(0.22, 0.0, length(fract(q) - o)) * (0.5 + 0.5 * hash(id + 3.0)) * smoothstep(-0.02, -0.25, d.y);
    vec2 s = vec2(d.x - 0.10 + sin(uHeading) * 0.6, d.y + mix(0.16, 0.0, dusk) - 0.02); col += (1.0 - night) * vec3(1.0, 0.72, 0.38) * (exp(-dot(s, s) * 22.0) * 0.55 + smoothstep(0.062, 0.055, length(s)));
    vec2 m = vec2(d.x + 0.22 + sin(uHeading) * 0.5, d.y + 0.34); col += smoothstep(0.35, 1.0, night) * vec3(0.9, 0.92, 1.0) * (smoothstep(0.045, 0.041, length(m)) * (0.8 + 0.2 * noise(m * 60.0)) + 0.14 * exp(-dot(m, m) * 40.0));
    float cl = noise(vec2(turn * 2.2, d.y * 11.0) + uTime * 0.01) * 0.65 + noise(vec2(turn * 6.0, d.y * 26.0)) * 0.35; col = mix(col, mix(vec3(0.95), mix(vec3(1.0, 0.55, 0.42), vec3(0.03, 0.035, 0.06), night), max(dusk, night)), smoothstep(0.52, 0.85, cl) * 0.6 * smoothstep(0.0, -0.10, d.y));
    for (int i = 0; i < 3; i++) { float f = float(i), top = -(0.15 - f * 0.045) * (0.25 + ridge(turn * (1.0 + f * 0.4), 3.0 + f * 7.0)); vec3 hill = mix(mix(vec3(0.42, 0.55, 0.60), vec3(0.16, 0.30, 0.16), f * 0.5), mix(mix(vec3(0.46, 0.25, 0.38), vec3(0.13, 0.09, 0.15), f * 0.5), mix(vec3(0.03, 0.035, 0.07), vec3(0.010, 0.014, 0.022), f * 0.5), night), max(dusk, night)); col = mix(col, hill, smoothstep(-px, px, d.y - top)); }
  }
  float lamps = 0.35 + 0.65 * night, amb = mix(mix(1.0, 0.42, dusk), 0.045, night);
  float ground = 1.15 / max(d.y, 1e-4);
  if (d.y > 0.0022) {
    float z = ground, x = d.x * z + uX - uK * z * z * 0.5, w = z * px, along = z * z * px / 1.15, s = z + uGone; float ax = abs(x);
    vec3 grass = mix(vec3(0.17, 0.29, 0.10), vec3(0.27, 0.37, 0.14), noise(vec2(x * 1.4, s * 0.7))) * (0.75 + 0.5 * noise(vec2(x * 9.0, s * 3.0)) * exp(-z * 0.05) + 0.25 * exp(-z * 0.02));
    vec3 tar = vec3(0.155, 0.16, 0.175) * (0.88 + 0.24 * mix(0.5, hash(floor(vec2(x * 30.0, s * 9.0))), exp(-z * 0.12))) * (1.0 - 0.16 * exp(-pow(abs((abs(ax - 1.8) - 0.75) / 0.32), 2.0)));
    vec3 g = mix(tar, vec3(0.34, 0.31, 0.26) * (0.8 + 0.4 * noise(vec2(x * 12.0, s * 6.0))), smoothstep(3.75 - w, 3.75 + w, ax)); g = mix(g, grass, smoothstep(4.5 - w, 4.7 + w, ax + 0.35 * noise(vec2(s * 0.8, 2.0))));
    // Paint: a dashed line down the middle and a solid one at each side. Wet tarmac shows the sky.
    float dash1 = smoothstep(-along, along, 2.2 - abs(mod(s, 9.0) - 4.5)), mid = smoothstep(0.075 + w, 0.075 - w * 0.5, ax) * dash1 * min(1.0, 0.15 / (w + 0.05)), side = smoothstep(0.07 + w, 0.07 - w * 0.5, abs(ax - 3.45)) * min(1.0, 0.15 / (w + 0.05)); g = mix(g, vec3(0.88), max(mid, side) * 0.9);
    float wet = uRain * smoothstep(3.9, 3.6, ax) * (0.35 + 0.65 * smoothstep(0.35, 0.75, noise(vec2(x * 0.7, s * 0.25)))); 
    // The headlights: two pools that reach further on full beam.
    float reach = mix(22.0, 75.0, uBeam), cone = exp(-pow(abs((x - uX - (uBeam < 0.5 ? -0.5 : 0.0)) / (1.6 + z * 0.17)), 2.0)), beam = cone * exp(-z / reach) * smoothstep(1.5, 6.0, z) * (1.0 + uBeam * 0.4);
    g = g * (amb * mix(vec3(1.0), vec3(1.0, 0.72, 0.62), dusk) + lamps * beam * vec3(1.5, 1.42, 1.2)); g += max(mid, side) * beam * lamps * 0.5; g = mix(g, haze * 0.8 + beam * lamps * 0.10, wet * 0.55);
    // Cat's eyes, one in each gap of the middle line.
    float cz = mod(s, 9.0); cz = min(cz, 9.0 - cz); g += vec3(0.8, 1.0, 0.85) * lamps * cone * smoothstep(0.10 + w * 1.5, 0.0, ax) * smoothstep(0.2 + along * 1.2, 0.0, cz) * exp(-z / (reach * 2.2)) * 1.6;
    col = mix(g, haze, 1.0 - exp(-z * (0.0035 + uRain * 0.008)));
  }
  // Trees and posts, from far to near.
  for (int i = 11; i >= 0; i--) {
    float n = floor(uGone / 13.0) + 1.0 + float(i), z = n * 13.0 - uGone, side = hash(vec2(n, 3.0)) < 0.5 ? -1.0 : 1.0, X = side * (7.5 + 11.0 * hash(vec2(n, 5.0))), tall = 6.0 + 6.0 * hash(vec2(n, 8.0)); float bend = uK * z * z * 0.5;
    vec2 q = vec2(d.x * z - (X - uX + bend), 1.15 - d.y * z); float w = z * px; float fade = exp(-z * (0.0035 + uRain * 0.008)) * smoothstep(156.0, 130.0, z);
    if (abs(q.x) < tall * 0.45 && q.y > 0.0 && q.y < tall * 1.05) {
      float y = q.y / tall, wob = 0.10 * noise(vec2(q.x * 3.0, q.y * 3.0) + n) * tall, edge = hash(vec2(n, 9.0)) < 0.55 ? (1.0 - y) * tall * 0.24 * (0.7 + 0.45 * fract(y * 5.0)) + wob * 0.4 - (y < 0.12 ? 1e2 : 0.0) : tall * 0.30 * sqrt(max(0.0, 1.0 - pow(abs((y - 0.62) / 0.40), 2.0))) + wob - 0.05 * tall; edge = max(edge, y < 0.5 ? 0.16 : -1.0);
      float lit = exp(-pow(abs((X - uX) / (3.0 + z * 0.22)), 2.0)) * exp(-z / mix(26.0, 90.0, uBeam)) * lamps; vec3 leaf = mix(vec3(0.07, 0.15, 0.07), vec3(0.16, 0.27, 0.10), noise(q * 2.2 + n)) * (amb * (0.8 + 0.5 * y) + lit * 2.2);
      col = mix(col, mix(haze, leaf, fade), smoothstep(-w, w, edge - abs(q.x)) * smoothstep(156.0, 130.0, z));
    }
    // A white post with a reflector, on each side.
    float pz = (floor(uGone / 13.0) + 1.0 + float(i)) * 13.0 - uGone + 3.0; vec2 pq = vec2(abs(d.x * pz + uX - uK * pz * pz * 0.5) - 4.6, 1.15 - d.y * pz); float pw = pz * px, left = d.x * pz + uX - uK * pz * pz * 0.5;
    if (abs(pq.x) < 0.3 + pw && pq.y > -pw && pq.y < 1.2) { float post = smoothstep(0.06 + pw, 0.06 - pw * 0.4, abs(pq.x)) * smoothstep(1.0 + pw, 1.0 - pw, pq.y) * min(1.0, 0.12 / pw), lit = exp(-pz / mix(30.0, 110.0, uBeam)) * lamps; col = mix(col, vec3(0.85) * (amb + lit), post); col += (left < 0.0 ? vec3(1.0, 0.16, 0.08) : vec3(1.0)) * smoothstep(0.09 + pw, 0.0, length(pq - vec2(0.0, 0.80))) * lit * 2.4; }
  }
  // Someone coming the other way.
  float oz = uOther; if (oz > 3.0 && oz < 260.0) { float ox = 1.8 - uX + uK * oz * oz * 0.5; vec2 q = vec2(d.x * oz - ox, 1.15 - d.y * oz); float w = oz * px;
    vec2 b = abs(q - vec2(0, 0.68)) - vec2(0.88, 0.40), r = abs(q - vec2(0, 1.18)) - vec2(0.64 - (q.y - 1.18) * 0.35, 0.28); float car = min(max(b.x, b.y), max(r.x, r.y)); col = mix(col, (max(r.x, r.y) < -0.06 ? vec3(0.05, 0.07, 0.09) : vec3(0.45, 0.07, 0.06)) * (amb + 0.05), smoothstep(w, -w, car));
    for (int i = 0; i < 2; i++) { vec2 l = q - vec2(i == 0 ? -0.62 : 0.62, 0.66); float n = length(l); col += vec3(1.0, 0.95, 0.82) * (smoothstep(0.13 + w, 0.05, n) * 1.3 + lamps * (0.030 / (n * n + 0.03)) * smoothstep(2.4, 0.4, n) + lamps * 0.30 * exp(-abs(l.y) * 9.0) * exp(-abs(l.x) * 1.1)); } }
  return col;
}`;
// #endregion road

// #region copies
const LOOK = `
uniform sampler2D uPage; uniform vec2 uCanvas; uniform vec4 uRoom; uniform vec2 uWipe; uniform vec4 uSpeed;
uniform float uTop, uDpr, uTime, uX, uK, uGone, uHeading, uNight, uDusk, uBeam, uRain, uHud, uOther, uShake;
${ROAD}
${CURVE}
// Rain on the glass. Each cell of a grid can hold one drop, and it's there if the wiper hasn't been past since it fell.
vec3 drops(vec2 p) {
  vec3 bend = vec3(0); for (int i = 0; i < 2; i++) { float size = i == 0 ? 15.0 : 8.0; vec2 q = p / size + float(i) * 7.3; q.y -= i == 0 ? uTime * 0.05 : 0.0; vec2 id = floor(q), f = fract(q) - 0.5; float a = hash(id + 11.0);
    vec2 o = (vec2(hash(id), hash(id + 5.0)) - 0.5) * 0.45; float r = (0.12 + 0.24 * hash(id + 2.0)); vec2 e = (f - o) / r; float l = length(e * vec2(1.0, 0.86));
    vec2 base = p - vec2(uRoom.x + uRoom.z * 0.10, uTop + 26.0); float ang = clamp((atan(base.y, base.x) + 2.95) / 2.55, 0.0, 1.0), far = length(base), T = 1.5, t1 = acos(1.0 - 2.0 * ang) / 6.2831853 * T, since = 60.0;
    if (uWipe.x > 0.5 && far < uRoom.z * 0.62) since = min(mod(uWipe.y - t1, T), mod(uWipe.y - (T - t1), T));
    float there = step(a, uRain * (1.0 - exp(-since * (0.5 + uRain * 1.4)))); if (l < 1.0) bend = vec3(e * sqrt(1.0 - l * l) * -13.0, smoothstep(1.0, 0.75, l)) * there + bend * (1.0 - there); }
  return bend;
}
vec3 light(vec2 uv) { return texture(uPage, uv).rgb; }
void main() {
  vec2 p = vUv * uCanvas; float px = 1.0 / uDpr; vec2 at = onDash(p); float edge = at.y * ${SIZE}.0 * uRoom.w;     // pixels below the top of the dashboard
  vec3 col;
  if (edge < 2.0) {
    vec3 rain = uRain > 0.0 ? drops(p) : vec3(0); vec2 q = p + rain.xy * 5.0; q.y += uShake;
    col = outside((q - uRoom.xy) / uRoom.z, px / uRoom.z); col = mix(col, col * 1.12 + 0.02, rain.z);
    if (uRain > 0.0) { vec2 s = vec2(p.x + (p.x - uRoom.x) * 0.4 * fract(uTime), p.y); float st = noise(vec2(p.x * 0.55 + (p.y - uRoom.y) * (p.x - uRoom.x) * 0.0012, p.y * 0.035 - uTime * 26.0)); col += uRain * 0.16 * smoothstep(0.72, 1.0, st) * (0.25 + 0.75 * (1.0 - uNight)); }
    // The whole dashboard, upside down in the glass and very faint.
    vec2 up = vec2(at.x, -at.y * 1.25 - 0.01); if (up.y < 1.0 && up.x > 0.0 && up.x < 1.0) col += light(up) * 0.045 * uNight * (1.0 - up.y);
    // The display: the speed button again, out over the road. It's narrower at the top, as if it were lying back.
    vec2 h = p - vec2(uRoom.x, mix(uRoom.y, uTop, 0.46)); float wide = uSpeed.z * uRoom.w * ${SIZE}.0 * 0.86, tall = uSpeed.w * uRoom.w * ${SIZE}.0 * 0.80; h.x /= 1.0 + h.y / tall * 0.16;
    for (int i = 0; i < 2; i++) { vec2 u = (h + vec2(0.0, i == 0 ? 0.0 : 2.6)) / vec2(wide, tall) + 0.5; if (u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0) { vec3 c = light(uSpeed.xy + u * uSpeed.zw); float l = max(c.r, max(c.g, c.b)), red = smoothstep(0.25, 0.5, c.r - c.b); col = col * (1.0 - l * 0.35 * uHud) + l * mix(vec3(0.25, 1.0, 0.72), vec3(1.0, 0.25, 0.15), red) * uHud * (i == 0 ? 1.15 : 0.20); } }
    // Wipers, the edge of the glass and the pillars.
    float a = uWipe.x > 0.5 ? 2.55 * (0.5 - 0.5 * cos(uWipe.y / 1.5 * 6.2831853)) - 2.95 : -3.02;
    for (int i = 0; i < 2; i++) { vec2 b = p - vec2(uRoom.x + uRoom.z * (i == 0 ? 0.10 : -0.42), uTop + 26.0), n = vec2(cos(a), sin(a)); float t = clamp(dot(b, n), 0.0, uRoom.z * (i == 0 ? 0.62 : 0.40)), l = length(b - n * t); col = mix(col, vec3(0.012), smoothstep(2.4 + px, 2.4 - px, l)); }
    vec2 g = abs(p - vec2(uCanvas.x * 0.5, uTop * 0.5 + 60.0)) - vec2(uCanvas.x * 0.5 - 6.0 - max(0.0, uTop - p.y) * 0.07, uTop * 0.5 + 44.0) + 40.0; float frame = length(max(g, 0.0)) + min(max(g.x, g.y), 0.0) - 40.0; vec3 trim = vec3(0.10, 0.10, 0.11) * (0.35 + 0.65 * (1.0 - uNight)) * (0.85 + 0.3 * noise(p * 1.3)); trim *= 0.6 + 0.4 * smoothstep(0.0, 10.0, frame); col = mix(col, trim, smoothstep(-px, px, frame));
    col *= 1.0 - 0.5 * smoothstep(-14.0, 2.0, edge);
  } else {
    // The dashboard: soft plastic, a stitched seam, and the form on top of it. The form lights itself.
    float day = mix(1.0, 0.16, uNight) * mix(1.0, 0.62, uDusk), y = edge / uRoom.w; float grain = noise(p * 2.3) * 0.6 + noise(p * 5.0) * 0.4;
    vec3 skin = mix(vec3(0.20, 0.195, 0.21), vec3(0.105, 0.105, 0.12), smoothstep(0.0, 60.0, y)) * (0.75 + 0.5 * grain) * day * (1.0 + 0.35 * exp(-y / 7.0)); skin *= 1.0 - 0.55 * exp(-pow(abs((y - 9.0) / 1.6), 2.0)); float st = abs(fract(at.x * 62.0) - 0.5); skin += vec3(0.75, 0.42, 0.20) * (0.25 + 0.75 * day) * smoothstep(0.36, 0.30, st) * smoothstep(1.3, 0.5, abs(y - 5.4)) * 0.8;
    float s = at.x * 2.0 - 1.0; skin *= 1.0 - 0.35 * s * s; col = skin;
    if (at.x > 0.0 && at.x < 1.0 && at.y < 1.0) { vec4 t = texture(uPage, at); col = col * (1.0 - t.a) + t.rgb * (0.96 + 0.04 * day); float glass = smoothstep(0.345, 0.35, at.y) * smoothstep(0.98, 0.97, at.y) * smoothstep(0.025, 0.03, at.x) * smoothstep(0.975, 0.97, at.x); col += glass * day * 0.05 * smoothstep(0.02, 0.0, abs(fract((at.x + at.y * 0.35) * 1.3) - 0.5) - 0.11); }
  }
  outColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion copies

// #region drive
const car = { v: 20, x: -1.6, gone: 0, heading: 0, other: 180, wipe: 0, power: 0, top: 0, off: 0, shake: 0, metric: false };      // metres and seconds
const bendAt = (s) => 0.0034 * Math.sin(s * 0.0061) * Math.sin(s * 0.0017 + 0.6) + 0.0012 * Math.sin(s * 0.019);         // how tightly the road turns
const limitAt = (s) => Math.floor(s / 900) % 3 === 1 ? 30 : 60;
let shown = '';
function drive(dt) {
  const goal = $('want').value * 0.447, was = car.v; car.v += Math.max(-9 * dt, Math.min(4.5 * dt, goal - car.v));
  const to = $('steer').value / 100 * 5.2; car.x += Math.max(-3.4 * dt, Math.min(3.4 * dt, (to - car.x) * Math.min(1, dt * 3))) * Math.min(1, car.v / 6);
  const rough = Math.abs(car.x) > 3.2; if (rough && car.v > 0.5) { car.off += dt; car.v = Math.max(Math.min(car.v, 9), car.v - 12 * dt); car.shake = reducedMotion() ? 0 : Math.sin(car.gone * 9) * 1.8; } else car.shake *= 0.8;
  car.gone += car.v * dt; car.heading += bendAt(car.gone) * car.v * dt; car.top = Math.max(car.top, car.v);
  car.other -= (car.v + 20) * dt; if (car.other < 0) car.other = 320 + Math.random() * 500;
  if ($('wipers').checked || car.wipe % 1.5 > 0.03) { car.wipe += dt; if (!$('wipers').checked && car.wipe % 1.5 < dt) car.wipe = 0; }
  // The power it takes to push the air away, roll, and speed up a car of 1,700 kg, in kilowatts.
  const kw = Math.max(0, dt ? (0.4 * car.v ** 3 + 200 * car.v + 1700 * car.v * (car.v - was) / dt) / 1000 : 0); car.power += (kw - car.power) * Math.min(1, dt * 5); const dial = Math.round(Math.min(240, 240 * Math.sqrt(car.power / 180)));
  // Put the numbers back into the HTML, only when what they say has changed.
  const f = car.metric ? 3.6 : 2.237, n = Math.round(car.v * f), limit = limitAt(car.gone), ahead = [60, 120, 180].find((m) => Math.abs(bendAt(car.gone + m)) > 0.0022), way = ahead ? `Bend ${bendAt(car.gone + ahead) > 0 ? 'right' : 'left'} ${ahead} m` : `Limit ${car.metric ? Math.round(limit * 1.609 / 10) * 10 : limit}`;
  const over = car.v * 2.237 > limit + 2, text = [n, way, over, Math.round(car.gone / 50), Math.floor(car.off), dial].join(); if (text === shown) return; shown = text;
  $('now').textContent = n; $('ahead').textContent = way; $('speed').classList.toggle('over', over);
  $('needle').setAttribute('transform', `rotate(${dial - 120} 56 56)`);
  $('far').textContent = `${(car.gone / (car.metric ? 1000 : 1609)).toFixed(1)} ${car.metric ? 'km' : 'miles'}`; $('top').textContent = `${Math.round(car.top * f)} ${$('unit').textContent}`; $('off').textContent = Math.floor(car.off);
  $('charge').value = Math.max(5, 82 - car.gone / 900); $('grip').value = rough ? 35 : 96 - $('rain').value * 0.4;
}
$('ticks').innerHTML = Array.from({ length: 13 }, (_, i) => `<path d="M56 6v${i % 3 ? 5 : 10}" stroke="${i > 9 ? '#ff5a4a' : '#dfe8f2'}" stroke-width="2.4" transform="rotate(${-120 + i * 20} 56 56)"/>`).join('');
$('speed').addEventListener('click', () => { car.metric = !car.metric; $('unit').textContent = car.metric ? 'km/h' : 'mph'; shown = ''; say(`Now in ${car.metric ? 'kilometres' : 'miles'} an hour, on the dashboard and in the glass.`); scene.wake(); });
$('tabs').addEventListener('click', (e) => { const i = [...$('tabs').children].indexOf(e.target); if (i < 0) return; [...$('tabs').children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); dash.querySelectorAll('.page').forEach((p, j) => { p.hidden = i !== j; }); });
$('time').addEventListener('input', (e) => { const m = +e.target.value; $('clock').textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; });
$('steer').addEventListener('input', () => $('steer').style.setProperty('--turn', `${$('steer').value * 1.2}deg`)); $('steer').style.setProperty('--turn', '-54deg');
$('rain').addEventListener('input', (e) => { if (+e.target.value > 0 && !$('wipers').checked && !e.target.dataset.told) { e.target.dataset.told = 1; say('The wipers are on the Drive screen.'); } });
$('reset').addEventListener('click', () => { Object.assign(car, { gone: 0, top: 0, off: 0 }); shown = ''; say('A new trip.'); });
const ramp = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const beamNow = { v: 0 };
const scene = pageScene(canvas, dash, {
  name: 'cockpit', status: $('status'),
  setup({ sim }) { const look = sim.program(LOOK); return { look, free: () => sim.gl.deleteProgram(look.p) }; },
  frame({ sim, kit, page, now, dt, W, H, w }) {
    const step = Math.min(dt, 0.1); drive(step); beamNow.v += (($('beam').checked ? 1 : 0) - beamNow.v) * Math.min(1, step * 9);
    const r = room(W, H), m = +$('time').value, b = $('speed');
    sim.run(kit.look, null, { uPage: page, uCanvas: [W, H], uRoom: [r.x, r.eye, r.F, r.k], uTop: r.top, uDpr: w / W, uTime: (now / 1000) % 600, uX: car.x, uK: bendAt(car.gone + 30), uGone: car.gone % 13000, uHeading: car.heading, uNight: ramp(1180, 1290, m), uDusk: ramp(1060, 1170, m), uBeam: beamNow.v, uRain: $('rain').value / 100, uHud: $('hud').value / 100, uOther: car.other, uShake: car.shake, uWipe: [car.wipe > 0 ? 1 : 0, car.wipe % 1.5],
      uSpeed: [b.offsetLeft / SIZE, b.offsetTop / SIZE, b.offsetWidth / SIZE, b.offsetHeight / SIZE] });
    return true;
  },
  geometry: ({ W, H }) => rest(W, H),
});
// #endregion drive

// #region press
// At rest the form's hit box is flat and right in the middle of the dashboard.
function rest(W = canvas.clientWidth, H = canvas.clientHeight) { const r = room(W, H); return new DOMMatrix().translate(r.x - SIZE * r.k / 2, r.top).scale(r.k); }
/** The matrix that puts the part of the form you can see at a point under that point, with its size and slant there. */
function aim(px, py, r) {
  const e = 0.5, [u, v] = onDash(px, py, r), [ux, vx] = onDash(px + e, py, r), [uy, vy] = onDash(px, py + e, r);
  const a = (ux - u) * SIZE / e, b = (vx - v) * SIZE / e, c = (uy - u) * SIZE / e, d = (vy - v) * SIZE / e, m = new DOMMatrix([a, b, c, d, 0, 0]).inverse();     // from the canvas to the form, turned round
  const q = m.transformPoint(new DOMPoint(u * SIZE, v * SIZE)); return new DOMMatrix([m.a, m.b, m.c, m.d, px - q.x, py - q.y]);
}
const spot = (e) => { const b = canvas.getBoundingClientRect(), r = room(b.width, b.height), x = e.clientX - b.left, y = e.clientY - b.top; return { x, y, r, v: onDash(x, y, r)[1] }; };
let wheel = null;
function follow(e) { if (wheel) return; const q = spot(e); if (q.v > 0) scene.place(aim(q.x, q.y, q.r)); }
canvas.addEventListener('pointermove', (e) => { if (!e.buttons) follow(e); }, true);
canvas.addEventListener('pointerdown', follow, true);
canvas.addEventListener('pointerleave', () => { if (!wheel) scene.place(rest()); });
// A press on the windscreen takes hold of the steering, whatever is shown there.
canvas.addEventListener('pointerdown', (e) => {
  const q = spot(e); if (q.v > 0) return; wheel = { id: e.pointerId, x: e.clientX, was: +$('steer').value }; canvas.setPointerCapture(e.pointerId); say('Steering.');
});
canvas.addEventListener('pointermove', (e) => { if (wheel?.id !== e.pointerId) return; $('steer').value = wheel.was + (e.clientX - wheel.x) * 0.9; $('steer').dispatchEvent(new Event('input', { bubbles: true })); });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (wheel?.id === e.pointerId) { wheel = null; say(''); } });
// #endregion press
window.__cockpit = { car, room, onDash, aim, scene };

// ---------------------------------------------------------------- live checks
const GRID = '<div drawable style="position:absolute;left:0;top:0;width:400px;height:400px;display:grid;grid-template:repeat(8,1fr)/repeat(8,1fr)">' + '<button style="all:revert;margin:0;padding:0;border:0;background:#fff"></button>'.repeat(64) + '</div>';
async function fixture(html, w, h) {
  const f = fixtureCanvas(testStage(), html, w, h); f.el = f.cv.firstElementChild;
  f.draw = (draw) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (x, y) => { f.cv.toggleAttribute('data-x'); const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y); };
  await tick(); await tick(); return f;
}
/** Places on a curved dashboard 300 pixels wide, with the button that's drawn at each. */
function places() { const r = { x: 150, eye: -90, F: 140 / Math.tan(ANGLE), top: 10 }; r.k = 2 * ANGLE * r.F / SIZE; const out = []; for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const x = 17 + i * 22.6, y = 24 + j * 22, [u, v] = onDash(x, y, r); const near = Math.min(...[u, v].map((q) => Math.abs(q * 8 - Math.round(q * 8)) * 50 * r.k)); if (u > 0.01 && u < 0.99 && v > 0.01 && v < 0.99 && near > 1.5) out.push({ x, y, n: Math.floor(v * 8) * 8 + Math.floor(u * 8) }); } return { r, out }; }
const tests = [
  { name: 'A flat hit box is wrong near the sides of a curved dashboard', expect: 'fail', why: 'Leave the hit box flat, and ask what is under each of a grid of places, leaving out any within 1.5 px of the edge of a button',
    run: async () => { const f = await fixture(GRID, 300, 300), { r, out } = places(); await f.draw((g) => { g.translate(150 - 200 * r.k, r.top); g.scale(r.k, r.k); g.drawElementImage(f.el, 0, 0, 400, 400); }); await tick(); const ok = out.filter((q) => f.at(q.x, q.y) === f.el.children[q.n]).length; return need(ok === out.length, `${ok} of ${out.length} places found the button that’s drawn there.`); } },
  { name: 'A hit box moved to each press is right everywhere', expect: 'pass', why: 'The same places, moving the hit box first as the page does',
    run: async () => { const f = await fixture(GRID, 300, 300), { r, out } = places(); await f.draw((g) => g.drawElementImage(f.el, 0, 0, 400, 400)); await tick(); let ok = 0; const bad = []; for (const q of out) { f.cv.updateElementGeometry(f.el, { canvasTransform: aim(q.x, q.y, r) }); if (f.at(q.x, q.y) === f.el.children[q.n]) ok++; else bad.push(`${Math.round(q.x)},${Math.round(q.y)}`); } return need(ok === out.length, `${ok} of ${out.length} places found the button that’s drawn there.${bad.length ? ` Missed: ${bad.join(' ')}` : ''}`); } },
  { name: 'A copy of the picture can’t be pressed', expect: 'pass', why: 'Draw a button once, then copy its pixels upside down above it, and ask what is under each',
    run: async () => { const f = await fixture('<button drawable style="all:revert;position:absolute;left:0;top:0;width:100px;height:60px;margin:0;border:0;background:#fff"></button>', 160, 160), copy = document.createElement('canvas'); copy.width = copy.height = 160; await f.draw((g) => { g.drawElementImage(f.el, 30, 90, 100, 60); copy.getContext('2d').drawImage(f.cv, 0, 0); g.translate(0, 160); g.scale(1, -1); g.drawImage(copy, 0, 0); }); await tick(); const g = copy.getContext('2d'); g.clearRect(0, 0, 160, 160); g.drawImage(f.cv, 0, 0); const ink = g.getImageData(80, 40, 1, 1).data[0], real = f.at(80, 120) === f.el, fake = f.at(80, 40) === f.el; return need(ink > 200 && real && !fake, `The button: ${real ? 'found' : 'not found'}. Its reflection: ${fake ? 'found' : 'only the canvas'}, with the picture there.`); } },
];
runTests($('tests'), tests);
