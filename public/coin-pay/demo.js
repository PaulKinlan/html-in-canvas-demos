// A payment form struck into a coin. The form's own picture is the relief of the coin's face, so the amount
// and the button are raised metal. Pressing Pay flips the coin, and the other face is the same form, paid.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('table'), form = $('coin'), amount = $('amount'), pay = $('pay'), what = $('what');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FAR = 900, LEAN = 0.34, THICK = 22;          // how far away the camera is, how far it leans back, and how thick the coin is, in CSS pixels

const COMMON = 'float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }\nfloat inkOf(vec4 t) { return max(t.r, max(t.g, t.b)); }\n';
// #region strike
// The die. x is how high the metal is and y is how frosted it is. A little blur gives the letters sloping sides.
const STRIKE = COMMON + `
uniform sampler2D uPage; uniform vec2 uPixel;
void main() { float s = 0.0, w = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float k = exp(-float(x * x + y * y) / 3.0); s += inkOf(texture(uPage, vUv + vec2(x, y) * uPixel)) * k; w += k; } outColor = vec4(s / w, inkOf(texture(uPage, vUv)), 0, 1); }`;
// #endregion strike

// #region look
const LOOK = COMMON + `
uniform sampler2D uTop, uUnder; uniform vec2 uSize, uLamp; uniform vec3 uAt, uX, uY, uZ; uniform float uWide, uMany, uGlow;
const float THICK = ${THICK.toFixed(1)}, FAR = ${FAR.toFixed(1)}; const vec3 GOLD = vec3(1.0, 0.69, 0.26);
// The room: a dark studio with a big soft lamp that follows the pointer, a strip light on each side and a warm floor.
float box(vec3 d, vec3 to, vec2 size, float soft) { vec3 x = normalize(cross(to, vec3(0, 1, 0.01))), y = cross(x, to); float f = dot(d, to); vec2 q = abs(vec2(dot(d, x), dot(d, y)) / max(f, 0.05)) - size; return f > 0.0 ? smoothstep(soft, -soft, max(q.x, q.y)) : 0.0; }
vec3 room(vec3 d, float rough) {
  float s = 0.05 + rough * 0.9; vec3 lamp = normalize(vec3(uLamp.x, uLamp.y, 1.0)); float dim = 1.0 / (1.0 + rough * 1.3);
  vec3 c = mix(vec3(0.050, 0.040, 0.040), vec3(0.30, 0.27, 0.27), smoothstep(-0.2, 1.0, d.z)) * (0.7 + 0.5 * rough);
  c += vec3(1.0, 0.96, 0.90) * 3.1 * dim * box(d, lamp, vec2(0.42, 0.26), s); c += vec3(0.75, 0.86, 1.0) * 1.8 * dim * box(d, normalize(vec3(-1.0, 0.15, 0.55)), vec2(0.12, 0.9), s); c += vec3(1.0, 0.72, 0.48) * 1.5 * dim * box(d, normalize(vec3(1.0, 0.4, 0.42)), vec2(0.16, 0.8), s);
  return c;
}
// Where a ray meets the coin. Returns the distance, or -1, and says which part it met: 1 is a face, 2 the edge.
float coin(vec3 o, vec3 d, float grow, out vec3 p, out float part) {
  mat3 m = mat3(uX, uY, uZ); vec3 lo = (o - uAt) * m, ld = d * m; float R = uWide * 0.5 + grow, h = THICK * 0.5 + grow * 0.2, best = 1e9; part = 0.0;
  if (abs(ld.z) > 1e-4) { float t = (sign(-ld.z) * h - lo.z) / ld.z; vec3 q = lo + ld * t; if (t > 0.01 && dot(q.xy, q.xy) < R * R) { best = t; p = q; part = 1.0; } }
  float a = dot(ld.xy, ld.xy), b = dot(lo.xy, ld.xy), c = dot(lo.xy, lo.xy) - R * R, k = b * b - a * c;
  if (k > 0.0 && a > 1e-6) { float t = (-b - sqrt(k)) / a; vec3 q = lo + ld * t; if (t > 0.01 && t < best && abs(q.z) < h) { best = t; p = q; part = 2.0; } }
  return part > 0.0 ? best : -1.0;
}
vec3 metal(vec3 p, float part, vec3 d) {
  mat3 m = mat3(uX, uY, uZ); float R = uWide * 0.5, r = length(p.xy); vec3 n; float rough = 0.04, high = 0.0, frost = 0.0;
  if (part > 1.5) { float a = atan(p.y, p.x) * 90.0; n = normalize(vec3(normalize(p.xy) + vec2(-p.y, p.x) / R * sin(a) * 0.55, 0)); n = normalize(n + vec3(0, 0, smoothstep(THICK * 0.32, THICK * 0.5, abs(p.z)) * sign(p.z))); rough = 0.16; }
  else {
    float side = p.z > 0.0 ? 1.0 : -1.0; vec2 uv = vec2(p.x, p.y * side) / uWide + 0.5, e = vec2(1.1 / uWide, 0.0); vec4 t = side > 0.0 ? texture(uTop, uv) : texture(uUnder, uv);
    vec2 slope = side > 0.0 ? vec2(texture(uTop, uv + e.xy).x - texture(uTop, uv - e.xy).x, texture(uTop, uv + e.yx).x - texture(uTop, uv - e.yx).x) : vec2(texture(uUnder, uv + e.xy).x - texture(uUnder, uv - e.xy).x, texture(uUnder, uv + e.yx).x - texture(uUnder, uv - e.yx).x);
    slope.y *= side; float rim = smoothstep(R - 13.0, R - 10.0, r), lip = rim * (1.0 - rim) * 4.0 - 0.9 * smoothstep(R - 3.0, R, r); vec2 out2 = p.xy / max(r, 1.0); slope += out2 * lip * 0.7; high = max(t.x, rim); frost = t.y * (1.0 - rim);
    // Mirror where it's flat and frosted where it's raised, like a proof coin. The mirror has a very slight bow in it.
    vec2 grain = vec2(hash(floor(p.xy * 2.2)), hash(floor(p.yx * 2.2) + 7.0)) - 0.5; n = normalize(vec3(-slope * 1.25 + out2 * r / R * 0.045 + grain * (0.012 + 0.16 * frost), side)); rough = mix(0.05, 0.62, frost) + rim * 0.10;
  }
  n = normalize(m * n); if (dot(n, d) > 0.0) n = normalize(n - d * dot(n, d) * 1.05); vec3 b = reflect(d, n); float f = pow(1.0 - max(-dot(n, d), 0.0), 5.0);
  vec3 c = room(b, rough) * mix(GOLD, vec3(1), f * 0.8); vec3 lamp = normalize(vec3(uLamp, 1.0)); c += frost * GOLD * (0.30 + 0.55 * max(dot(n, lamp), 0.0)); if (part < 1.5) c *= mix(0.72, 1.0, smoothstep(0.0, 0.35, high));
  // The table is dark, so whatever looks down at it is too.
  return c * mix(0.45, 1.0, smoothstep(-0.6, 0.2, b.z));
}
vec3 look(vec2 px, float seed) {
  float s = ${Math.sin(LEAN).toFixed(5)}, c = ${Math.cos(LEAN).toFixed(5)}; vec3 o = vec3(uSize * 0.5, 0) + vec3(0, s, c) * FAR; vec2 q = px - uSize * 0.5; vec3 d = normalize(vec3(q.x, 0, 0) + q.y * vec3(0, c, -s) - vec3(0, s, c) * FAR), p; float part;
  if (coin(o, d, 0.0, p, part) > 0.0) return metal(p, part, d);
  // The table: polished dark stone, with the coin's reflection, its shadow and a pool of light.
  vec3 at = o - d * (o.z / d.z); vec2 v = (at.xy - uSize * 0.5) / uSize.y; float cloud = 0.0, amp = 0.5; vec2 g = at.xy * 0.011; for (int i = 0; i < 4; i++) { vec2 id = floor(g), f = fract(g); f = f * f * (3.0 - 2.0 * f); cloud += amp * mix(mix(hash(id), hash(id + vec2(1, 0)), f.x), mix(hash(id + vec2(0, 1)), hash(id + vec2(1, 1)), f.x), f.y); g = mat2(0.8, 0.6, -0.6, 0.8) * g * 2.1; amp *= 0.5; }
  vec3 col = mix(vec3(0.020, 0.050, 0.046), vec3(0.050, 0.105, 0.094), cloud) + vec3(0.35, 0.42, 0.36) * pow(1.0 - abs(cloud - 0.5) * 2.0, 26.0) * 0.16; col *= 0.35 + 1.25 * exp(-dot(v - uLamp * 0.16, v - uLamp * 0.16) * 3.6);
  float lit = 0.0, turn = hash(px + seed) * 6.283; vec3 lamp = vec3(uLamp, 1.0); for (int i = 0; i < 6; i++) { float a = turn + float(i) * 2.4, w = sqrt((float(i) + 0.5) / 6.0) * 0.26; vec3 no; float x; if (coin(at + vec3(0, 0, 0.1), normalize(lamp + vec3(cos(a), sin(a), 0) * w), 0.0, no, x) < 0.0) lit += 1.0 / 6.0; }
  float near = length(at.xy - uAt.xy) - uWide * 0.5; col *= mix(0.16, 1.0, lit) * (1.0 - 0.55 * exp(-max(near, 0.0) / 14.0) * exp(-max(uAt.z - THICK * 0.5, 0.0) / 30.0));
  vec3 b = vec3(d.xy, -d.z) + (vec3(hash(px + seed + 3.0), hash(px.yx + seed + 5.0), 0) - 0.5) * 0.045; if (coin(at, normalize(b), 0.0, p, part) > 0.0) col += metal(p, part, normalize(b)) * 0.13; else col += room(normalize(b), 0.3) * 0.022;
  return col;
}
void main() {
  vec3 c = vec3(0); int n = int(uMany); for (int i = 0; i < n; i++) { vec2 j = n == 1 ? vec2(0) : vec2(fract(float(i) * 0.7548 + 0.25), fract(float(i) * 0.5698 + 0.25)) - 0.5; vec3 one = look(vUv * uSize + j * fwidth(vUv.x) * uSize.x, float(i) * 1.7); c += one / (1.0 + one * 0.22); }
  c /= float(n); c = 1.0 - exp(-c * 1.35); c = pow(c, vec3(0.80)); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion look

// #region flip
// Three things can move the coin: a throw, the wobble after it, and a finger pressing on it.
let clock = 0, stage = 'rest', since = 0, spare = false, keep = false, lamp = [-0.42, -0.62], aim = null, tip = [0, 0], push = [0, 0], speed = [0, 0], flips = 0, still = 0;
const AIR = 1.05, HALVES = 5, LAND = 0.62, SETTLE = 1.9;
/** A turn by an angle about an axis that lies flat on the table, as three columns. */
function turned(ax, ay, angle) { const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c; return [[c + ax * ax * t, ax * ay * t, -ay * s], [ax * ay * t, c + ay * ay * t, ax * s], [ay * s, -ax * s, c]]; }
function pose(R, dt) {
  since += dt; let axis = 0, angle = 0, lift = 0;
  if (stage === 'air' && since >= AIR) { stage = 'wobble'; since -= AIR; spare = false; }     // the receipt is on top now
  if (stage === 'wobble' && since >= SETTLE) stage = 'rest';
  if (stage === 'air') { const t = since / AIR; angle = (HALVES * Math.PI - LAND) * (t + 0.10 * Math.sin(t * Math.PI)); lift = 4 * 120 * t * (1 - t); axis = 0.10 * Math.sin(t * Math.PI); }
  // A coin that's settling leans less and less and goes round faster and faster, and then it stops dead.
  if (stage === 'wobble') { const left = 1 - since / SETTLE; angle = -LAND * Math.cbrt(left) * (0.25 + 0.75 * left); axis = 15.5 * (1 - Math.pow(left, 0.62)); }
  for (const i of [0, 1]) { speed[i] += ((push[i] - tip[i]) * 420 - speed[i] * 24) * dt; tip[i] += speed[i] * dt; }
  if (stage === 'rest') { const by = Math.hypot(...tip); if (by > 1e-4) { angle = by; axis = Math.atan2(-tip[0], tip[1]) + Math.PI; } }
  const m = turned(Math.cos(axis), Math.sin(axis), angle), low = R * Math.abs(Math.sin(angle)) + THICK / 2 * Math.abs(Math.cos(angle)); return { m, z: Math.max(low, stage === 'air' ? THICK / 2 + lift + R * LAND * 0.92 * Math.min(1, since / AIR) : 0) };
}
/** The same view as the shader's, as a matrix, so that the form's hit box is where the coin is. */
function seen({ m: [x, y, z] }, at, W, H, S) {
  const s = Math.sin(LEAN), c = Math.cos(LEAN), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], right = [1, 0, 0], down = [0, c, -s], into = [0, -s, -c];
  const o = [0, 1, 2].map((i) => at[i] - x[i] * S / 2 - y[i] * S / 2 + z[i] * THICK / 2 - [W / 2, H / 2 + s * FAR, c * FAR][i]), col = (v) => { const w = dot(v, into); return [W / 2 * w + FAR * dot(v, right), H / 2 * w + FAR * dot(v, down), 0, w]; };
  const a = col(x), b = col(y), d = col(o), k = 1 / d[3]; return new DOMMatrix([...a, ...b, 0, 0, FAR, 0, ...d].map((v) => v * k));
}
// #endregion flip

// #region run
const scene = pageScene(canvas, form, {
  name: 'coin-pay', status: $('status'),
  setup({ sim }) { const n = Math.round(form.offsetWidth * Math.min(2.5, devicePixelRatio)), k = { strike: sim.program(STRIKE), look: sim.program(LOOK), faces: [sim.target(n, n), sim.target(n, n)], n, blank: true }; k.free = () => { sim.free(...k.faces); sim.gl.deleteProgram(k.strike.p); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const S = form.offsetWidth; if (keep) { k.faces.reverse(); keep = false; }                 // the face that was on top goes underneath
    if (changed || k.blank) { sim.run(k.strike, k.faces[0], { uPage: tex, uPixel: [0.55 / S, 0.55 / S] }); k.blank = false; }
    clock += dt; const go = 1 - Math.exp(-dt * 9), want = aim ?? [-0.42, -0.62]; let far = 0; for (const i of [0, 1]) { far = Math.max(far, Math.abs(want[i] - lamp[i])); lamp[i] += (want[i] - lamp[i]) * go; }
    const p = pose(S / 2, Math.min(dt, 0.05)), at = [W / 2, H / 2, p.z], moving = stage !== 'rest' || far > 0.002 || Math.hypot(...speed) > 0.002 || Math.hypot(push[0] - tip[0], push[1] - tip[1]) > 0.0005; still = moving ? 0 : still + 1;
    const [x, y, z] = p.m; sim.run(k.look, null, { uTop: k.faces[spare ? 1 : 0], uUnder: k.faces[spare ? 0 : 1], uSize: [W, H], uLamp: lamp, uAt: at, uX: x, uY: y, uZ: z, uWide: S, uMany: still ? 6 : 2 });
    if (stage !== 'air') scene.place(seen(p, at, W, H, S));
    return moving || still < 2;
  },
});
// #endregion run

// #region pay
const money = () => (Number(amount.value.replace(',', '.')) || 0).toFixed(2);
/** Turn the form into its receipt, or back. The button is the same button, so it keeps the focus. */
function swap() { const paid = form.toggleAttribute('data-paid'); $('sum').textContent = `£${money()}`; pay.textContent = paid ? 'Again' : 'Pay'; $('said').textContent = paid ? `Paid £${money()}. No money has moved.` : 'Ready to pay.'; }
form.addEventListener('submit', (e) => {
  e.preventDefault(); if (stage !== 'rest') return; flips++; push = [0, 0];
  if (!reduced.matches && scene.stage) { stage = 'air'; since = 0; spare = keep = true; scene.wake(); }
  swap();
});
const from = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1]; };
canvas.addEventListener('pointermove', (e) => { const [x, y] = from(e); aim = [x * 0.85, y * 0.85 - 0.12]; scene.wake(); });
canvas.addEventListener('pointerleave', () => { aim = null; scene.wake(); });
canvas.addEventListener('pointerdown', (e) => { if (stage !== 'rest' || e.target === canvas) return; const [x, y] = from(e); push = [x * 0.20, y * 0.20]; scene.wake(); });     // press the coin and that side goes down
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { push = [0, 0]; scene.wake(); });
// #endregion pay
window.__coin = { get frames() { return scene.frames; }, get clock() { return clock; }, get stage() { return stage; }, get since() { return since; }, get tip() { return tip; }, get lamp() { return lamp; }, get flips() { return flips; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the metal is raised', expect: 'pass', why: 'Draw white text with no background and count the pixels that would be raised and the ones that would be flat',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff;font:900 60px/70px system-ui">£4.20</div>', 240, 70), { data } = pixels(f); let up = 0, flat = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 150) up++; else if (data[i] < 20) flat++; return need(up > 500 && flat > up, `${up} pixels are raised and ${flat} are flat.`); } },
  { name: 'The hit box and the shader look from the same place', expect: 'pass', why: 'Put nine points of a leaning coin through the matrix given to updateElementGeometry(), then send a ray back through each one the way the shader does, and see how far from the point it lands',
    run: async () => {
      const W = 400, H = 560, S = 324, m = turned(Math.cos(0.7), Math.sin(0.7), 0.3), at = [200, 280, 60], view = seen({ m }, at, W, H, S), s = Math.sin(LEAN), c = Math.cos(LEAN); let off = 0;
      for (const u of [20, 160, 300]) for (const v of [20, 160, 300]) {
        const q = view.transformPoint(new DOMPoint(u, v)), sx = q.x / q.w - W / 2, sy = q.y / q.w - H / 2, d = [sx, sy * c - s * FAR, -sy * s - c * FAR], o = [W / 2, H / 2 + s * FAR, c * FAR], want = [0, 1, 2].map((i) => at[i] + m[0][i] * (u - S / 2) + m[1][i] * (v - S / 2) + m[2][i] * THICK / 2);
        const t = [0, 1, 2].reduce((a, i) => a + (want[i] - o[i]) * m[2][i], 0) / [0, 1, 2].reduce((a, i) => a + d[i] * m[2][i], 0); off = Math.max(off, Math.hypot(...[0, 1, 2].map((i) => o[i] + d[i] * t - want[i])));
      }
      return need(off < 0.01, `The furthest of nine points is ${off.toFixed(4)} pixels out.`);
    } },
  { name: 'Turning the form into a receipt raises one paint event', expect: 'pass', why: 'Set an attribute that hides one part of a drawable element and shows another, and read changedElements. The coin keeps a copy of the old face and strikes the new one on the side you can\'t see',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px"><p>Pay</p><p hidden>Paid</p></div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { const [a, b] = f.el.children; a.hidden = true; b.hidden = false; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the form.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
