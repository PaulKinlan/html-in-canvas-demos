// A form with a black hole in front of it. The light from the form is bent on its way to you, one ray for each pixel.
// Drag the hole about. Press the button and the whole form goes in.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('space'), page = $('page'), face = $('face'), mass = $('mass'), eat = $('eat');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 24, FLOOR = 146;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
`;
const LOOK = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize, uHole; uniform float uClock, uMass, uFall, uFed;
const float BACK = 175.0; const vec3 AXIS = normalize(vec3(0.20, 0.955, -0.235));
// #region fall
// What the form looks like on its way in. Everything's pulled towards the hole by the same area, and what's closest goes
// round fastest. So this asks where the thing at s started from.
vec2 before(vec2 s) { float r = length(s), was = sqrt(r * r + uFall * uFall * 118000.0), turn = uFall * 1050.0 / (r + 70.0); s *= was / max(r, 0.5); return mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * s; }
vec3 sky(vec2 s) {
  vec2 p = uHole + s, g = floor(p / 13.0), o = fract(p / 13.0) - 0.5, j = vec2(hash(g + 7.0), hash(g + 13.0)) - 0.5; float star = step(0.86, hash(g)) * exp(-dot(o - j * 0.7, o - j * 0.7) * 170.0) * (0.3 + hash(g + 3.0)); vec3 c = mix(vec3(0.010, 0.011, 0.026), vec3(0.075, 0.035, 0.085), pow(abs(fbm(p * 0.008 + 3.0)), 2.0) * 1.6) + vec3(0.02, 0.05, 0.085) * pow(abs(fbm(p * 0.011 + 40.0)), 2.0) * 1.7 + star * mix(vec3(1.0, 0.8, 0.6), vec3(0.7, 0.85, 1.0), hash(g + 5.0));
  vec2 from = uHole + before(s); if (from.y < uSize.y - ${FLOOR}.0 && from.x > 0.0 && from.y > 0.0 && from.x < uSize.x) { vec4 t = texture(uPage, from / uSize); float hot = uFall * exp(-length(s) / 110.0); c = mix(c, mix(t.rgb / max(t.a, 0.01), vec3(1.0, 0.62, 0.25), min(hot * 2.0, 0.8)) * (1.0 + hot), t.a * (1.0 - smoothstep(0.90, 1.0, uFall))); }
  return c;
}
// #endregion fall
// #region disc
// Hot gas going round. The inside goes faster, and the side that's coming towards you is brighter.
vec4 gas(vec3 p, vec3 dir) {
  float r = length(p); if (r < 2.7 || r > 7.0) return vec4(0); vec3 x = normalize(cross(AXIS, vec3(0, 0, 1))), y = cross(AXIS, x); float a = atan(dot(p, y), dot(p, x)), spin = 9.0 / pow(r, 1.5), streak = 0.0;
  for (int i = 0; i < 2; i++) { float t = fract(uClock * 0.09 + float(i) * 0.5), at = a - spin * (t - 0.5) * 11.0; streak += (1.0 - abs(2.0 * t - 1.0)) * (0.65 * noise(vec2(r * 7.0, at * 3.0 / 3.14159 * 2.0 + float(i) * 6.0)) + 0.35 * noise(vec2(r * 19.0, at * 7.0))); }
  float edge = smoothstep(2.7, 3.1, r) * smoothstep(7.0, 4.2, r), heat = pow(3.0 / r, 1.4) * (1.0 + uFed); vec3 way = normalize(cross(AXIS, p)); float beam = pow(1.0 / (1.0 + 0.42 * dot(way, dir) * sqrt(3.0 / r)), 3.2), glow = heat * (0.25 + 1.5 * streak * streak) * beam;
  return vec4(mix(vec3(1.0, 0.26, 0.045), vec3(1.0, 0.86, 0.66), clamp(glow * 0.62, 0.0, 1.0)) * glow * 1.35, 0.90) * edge * clamp(0.25 + streak, 0.0, 1.0);
}
// #endregion disc
void main() {
  vec2 p = vUv * uSize, s = p - uHole; float b = length(s), R = uMass; vec3 c = vec3(0);
  // #region bend
  // Far away, one line does it: light that passes at b gets turned by 2R / b. Close in, the ray is followed a step at a time.
  vec2 land = s * (1.0 - 2.0 * R * BACK / max(b * b, 1.0)); float close = 1.0 - smoothstep(8.0, 9.0, b / R); vec3 far = sky(land);
  if (close > 0.0) {
    vec3 at = vec3(s / R, -14.0), dir = vec3(0, 0, 1), sum = vec3(0); vec3 h = cross(at, dir); float h2 = dot(h, h), clear = 1.0, side = dot(at, AXIS); bool gone = false; float halo = 0.0;
    for (int i = 0; i < 90; i++) { float r2 = dot(at, at), r = sqrt(r2); if (r < 1.0) { gone = true; break; } if (at.z > 14.0 || (r > 15.0 && dot(at, dir) > 0.0)) break; float dt = clamp(r * 0.13, 0.05, 1.2); dir += -1.5 * h2 * at / (r2 * r2 * r) * dt; vec3 was = at; at += dir * dt; float now = dot(at, AXIS); if (now * side < 0.0) { vec4 g = gas(mix(was, at, side / (side - now)), normalize(dir)); sum += g.rgb * clear; clear *= 1.0 - g.a; } side = now; }
    vec3 near = sum; if (!gone && dir.z > 0.02) near += clear * sky((at.xy + dir.xy / dir.z * (BACK / R - at.z)) * R); c = mix(far, near, close);
  } else c = far;
  // #endregion bend
  c += vec3(1.0, 0.42, 0.14) * (0.055 + 0.10 * uFed) * exp(-b / (R * 7.0)) * smoothstep(R * 2.0, R * 4.0, b);
  // The button stays out of it.
  if (p.y > uSize.y - ${FLOOR}.0) { vec4 t = texture(uPage, vUv); c = mix(c, t.rgb / max(t.a, 0.01), t.a); }
  c = c / (1.0 + max(c - 0.75, 0.0) * 0.55); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;

// #region run
let clock = 0, calm = 0, inside = false, fall = 0, fed = 0, hole = null, goal = null, held = null;
const smooth = (t) => t * t * (3 - 2 * t);
const scene = pageScene(canvas, page, {
  name: 'black-hole', status: $('status'),
  setup({ sim, W, H, w, h }) { const by = Math.min(1, 1.9 * W / w), k = { look: sim.program(LOOK), copy: sim.program('uniform sampler2D uTex; void main() { outColor = texture(uTex, vUv); }'), small: sim.target(Math.round(w * by), Math.round(h * by)), by }; k.free = () => { sim.free(k.small); sim.gl.deleteProgram(k.look.p); sim.gl.deleteProgram(k.copy.p); }; hole ??= [W / 2, H * 0.48]; goal ??= [...hole]; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches; calm += dt; clock += still ? 0 : dt; const to = inside ? 1 : 0; fall = still ? to : Math.max(0, Math.min(1, fall + Math.sign(to - fall) * dt / 7)); if (Math.abs(to - fall) < 0.002) fall = to; fed += ((inside && fall > 0.3 ? 1 : 0) - fed) * Math.min(1, dt * 0.8); if (still) fed = 0;
    for (const i of [0, 1]) hole[i] += (goal[i] - hole[i]) * (still ? 1 : Math.min(1, dt * 9));
    const all = { uPage: tex, uSize: [W, H], uHole: hole, uClock: clock + 20, uMass: mass.valueAsNumber, uFall: smooth(fall) * (0.25 + 0.75 * fall), uFed: fed }, more = !still && (calm < REST || !!held);
    // A bit softer while it's moving. The last picture is sharp.
    if (more && k.by < 1) { sim.run(k.look, k.small, all); sim.run(k.copy, null, { uTex: k.small }); } else sim.run(k.look, null, all);
    return more;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const place = (x, y) => { goal = [Math.max(30, Math.min(page.offsetWidth - 30, x)), Math.max(40, Math.min(page.offsetHeight - FLOOR - 30, y))]; wake(); };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const r = canvas.getBoundingClientRect(); if (Math.hypot(e.clientX - r.left - hole[0], e.clientY - r.top - hole[1]) > 80) return; held = [e.clientX - hole[0], e.clientY - hole[1]]; e.preventDefault(); wake(); });
canvas.addEventListener('touchstart', (e) => { if (e.target.closest?.('label, button')) return; const r = canvas.getBoundingClientRect(), t = e.touches[0]; if (hole && Math.hypot(t.clientX - r.left - hole[0], t.clientY - r.top - hole[1]) < 80) e.preventDefault(); }, { passive: false });
addEventListener('pointermove', (e) => { if (held) place(e.clientX - held[0], e.clientY - held[1]); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = null; });
page.addEventListener('input', wake);
// It gets out of the way of the words while you're typing.
face.addEventListener('focusin', () => { goal = [page.offsetWidth / 2, page.offsetHeight - FLOOR - 62]; wake(); });
page.addEventListener('submit', (e) => { e.preventDefault(); inside = !inside; face.inert = inside; eat.textContent = inside ? 'Get it back' : 'Let it in'; wake(); });
// #endregion hand
window.__hole = { get frames() { return scene.frames; }, get at() { return hole; }, get fall() { return fall; }, set calm(v) { calm = v; }, get fallen() { return inside; } };

// ---------------------------------------------------------------- live checks
/** Follow one ray past a hole of radius 1, the way the shader does. Returns how far it was turned, or null if it fell in. */
function turned(b, steps = 4000) { let x = b, z = -400, dx = 0, dz = 1; const h2 = (z * dx - x * dz) ** 2; for (let i = 0; i < steps; i++) { const r2 = x * x + z * z, r = Math.sqrt(r2); if (r < 1) return null; if (z > 0 && r > 400) break; const dt = Math.max(0.01, r * 0.02), k = -1.5 * h2 / (r2 * r2 * r) * dt; dx += k * x; dz += k * z; x += dx * dt; z += dz * dt; } return Math.atan2(-dx, dz); }
const tests = [
  { name: 'Light bends by the right amount', expect: 'pass', why: "Follow a ray that passes 100 radii away, in plain script with the shader's rule. Einstein's answer is 2 / 100",
    run: async () => { const got = turned(100); return need(Math.abs(got - 0.02) < 0.0012, `It turned by ${got.toFixed(4)}. Einstein says 0.0200, and a tiny bit more this close.`); } },
  { name: 'Light that gets too close falls in', expect: 'pass', why: 'Halve the gap between a ray that got away and one that did not, 24 times. The real edge is at 2.598 radii',
    run: async () => { let a = 1.5, b = 4; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (turned(m) === null) a = m; else b = m; } return need(Math.abs(b - 2.598) < 0.06, `The last ray to get away passed at ${b.toFixed(3)}.`); } },
  { name: 'The form is only its ink', expect: 'pass', why: 'Draw text with no background. Space has to show through the rest',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff1de;font:800 60px/70px system-ui">back</div>', 240, 70), { data } = pixels(f); let ink = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 128) ink++; return need(ink > 500 && ink < data.length / 8, `${ink} of ${data.length / 4} pixels have ink.`); } },
];
runTests($('tests'), supported ? tests : []);
