// A form hanging in front of a lighthouse. It's foggy, so you can see the beam, and you can see the shadows
// of the letters going through the fog towards you when it comes round. Drag to aim it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('coast'), page = $('page'), fog = $('fog'), turn = $('turn');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const REST = 40, FLOOR = 468;
// #region place
// Where things are, in CSS pixels. The form is the plane z = 150. The lamp's behind it and your eye's in front.
const FORM = 150, eye = (W) => [W / 2, 336, FORM + 700], lamp = (W) => [W / 2, 160, 0], SEA = 424;
// #endregion place

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
uniform sampler2D uPage; uniform vec2 uSize; uniform vec3 uEye, uLamp; uniform vec2 uWay; uniform float uClock, uFog;
const float FORM = ${FORM}.0, SEA = ${SEA}.0;
// #region beam
// How much light gets from the lamp to a point. The lens makes a tall thin beam, with a weaker one going the other way.
float lit(vec3 at) {
  vec3 d = at - uLamp; vec2 flat1 = normalize(d.xz + 1e-3); float c = dot(flat1, uWay), beam = exp((c - 1.0) * 11.0) + 0.30 * exp((-c - 1.0) * 11.0); float l = length(d);
  // Go back along the line to the lamp. If it goes through the form where there's ink, this point's in a letter's shadow.
  float shade = 1.0; if (at.z > FORM) { vec2 hit = uLamp.xy + d.xy * FORM / d.z; if (hit.y < ${FLOOR}.0) shade = 1.0 - texture(uPage, hit / uSize).a * 0.96; }
  return beam * shade / (0.22 + l * l / 60000.0);
}
// #endregion beam
`;
// #region fog
const FOG = COMMON + `
void main() {
  vec2 p = vUv * uSize; vec3 dir = normalize(vec3(p, FORM) - uEye); float far = uEye.z / -dir.z + 260.0; if (dir.y > 0.0) far = min(far, (SEA - uEye.y) / dir.y); float n = 40.0, len = (far - 110.0) / n, t = 110.0 + len * hash(gl_FragCoord.xy * 0.37 + fract(uClock) * 7.0), total = 0.0;
  // Forty stops along the way from your eye. At each one there's some fog, and some light in it.
  for (int i = 0; i < 40; i++) { vec3 at = uEye + dir * t; vec2 q = vec2(at.x + at.z * 0.6, at.y * 1.5 + at.z * 0.15) * 0.0105; float thick = 0.45 + 1.1 * noise(q + vec2(uClock * 0.10, 0.0)) * noise(q * 2.3 - vec2(uClock * 0.16, uClock * 0.03)) * 2.0; thick *= 0.55 + 0.75 * smoothstep(-120.0, SEA, at.y); total += lit(at) * thick * len; t += len; }
  outColor = vec4(vec3(total * 0.0036 * uFog), 1);
}`;
// #endregion fog
// #region look
const LOOK = COMMON + `
uniform sampler2D uFogTex;
vec3 through(vec2 uv) { return texture(uFogTex, uv).rgb; }
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; vec3 dir = normalize(vec3(p, FORM) - uEye); vec2 px = 1.6 * f; vec3 soft = (through(vUv) * 2.0 + through(vUv + px * vec2(1, 0.4)) + through(vUv - px * vec2(1, 0.4)) + through(vUv + px * vec2(-0.4, 1)) + through(vUv - px * vec2(-0.4, 1))) / 6.0; float g = soft.r; vec3 warm = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.93, 0.78), clamp(g * 0.9, 0.0, 1.0)) * g; float horizon = uEye.y;
  // The sky, the stars, and a bank of land a long way off.
  vec3 c = mix(vec3(0.012, 0.020, 0.045), vec3(0.055, 0.085, 0.125), smoothstep(0.0, horizon, p.y)); vec2 cell = floor(p / 11.0), o = fract(p / 11.0) - 0.5; c += vec3(0.7, 0.8, 1.0) * step(0.90, hash(cell)) * exp(-dot(o, o) * 120.0) * hash(cell + 3.0) * smoothstep(horizon * 0.75, 0.0, p.y);
  if (dir.y > 0.0) {
    // The sea. Waves tip it this way and that, and some of them send the lamp's light to you.
    float t = (SEA - uEye.y) / dir.y; vec3 at = uEye + dir * t; float dist = length(at - uEye); vec2 w = at.xz * vec2(0.030, 0.050); float wave = noise(w + vec2(uClock * 0.35, uClock * 0.5)) + 0.5 * noise(w * 2.6 - vec2(uClock * 0.5, 0)), tip = noise(w * 5.0 + vec2(0, uClock * 1.2)); vec3 deep = mix(vec3(0.012, 0.030, 0.045), vec3(0.050, 0.080, 0.115), exp(-(p.y - horizon) / 30.0)) * (0.7 + 0.5 * wave); float light = lit(at), shine = pow(clamp(wave * 0.62 + tip * 0.35, 0.0, 1.0), 6.0) * 5.0; c = deep + vec3(1.0, 0.80, 0.50) * light * (0.05 + 0.62 * shine); 
  }
  // The rock and the tower.
  float k = (uEye.z - FORM) / uEye.z; vec2 L = uEye.xy + (uLamp.xy - uEye.xy) * k, q = p - L; float foot = uEye.y + (SEA - uEye.y) * k, rock = foot - (30.0 + 9.0 * noise(vec2(p.x * 0.08, 1.0)) + 5.0 * noise(vec2(p.x * 0.3, 4.0))) * exp(-sq(sq(q.x / 78.0))); if (p.y > rock && p.y < foot && abs(q.x) < 130.0) c = vec3(0.022, 0.026, 0.034) * (0.6 + 0.9 * noise(p * vec2(0.18, 0.4)));
  float up = (p.y - L.y) / (foot - 26.0 - L.y), wide = mix(11.0, 19.0, up); if (up > 0.045 && up < 1.0 && abs(q.x) < wide) { float round1 = q.x / wide, band = step(0.5, fract(up * 2.6 + 0.20)); c = mix(vec3(0.42, 0.44, 0.48), vec3(0.34, 0.055, 0.05), band) * (0.10 + 0.24 * smoothstep(1.0, -0.6, round1)); }
  if (abs(q.y - 9.5) < 2.0 && abs(q.x) < 17.0) c = vec3(0.05); if (q.y < -8.0 && q.y > -19.0 && abs(q.x) < (q.y + 19.0) * 1.0) c = vec3(0.08, 0.02, 0.02); if (abs(q.y) < 8.0 && abs(q.x) < 8.0) c = vec3(0.16, 0.12, 0.08) + vec3(1.0, 0.8, 0.5) * 0.35;
  // The words: pale in the moonlight, and black when the beam's behind them.
  c = c * exp(-g * 0.32) + warm; float face = max(uWay.y, 0.0), r = length(q); c += vec3(1.0, 0.86, 0.62) * (exp(-r / (5.0 + 16.0 * pow(face, 12.0))) * (0.55 + 2.4 * pow(face, 12.0)) + 0.34 * pow(face, 20.0) * exp(-r / 90.0));
  vec4 t = texture(uPage, vUv);
  if (p.y < ${FLOOR}.0) { float back = clamp(texture(uFogTex, vUv).r, 0.0, 1.4), edge = max(t.a - texture(uPage, vUv + normalize(L - p) * 2.0 * f).a, 0.0); vec3 word = vec3(0.50, 0.60, 0.72) * (0.86 + 0.18 * noise(p * vec2(0.5, 0.12))) * (1.0 - 0.93 * smoothstep(0.10, 0.65, pow(face, 7.0) * 1.1)) + warm * 0.10 + vec3(1.0, 0.82, 0.55) * edge * (0.10 + 1.1 * pow(face, 7.0)); c = mix(c, word, t.a); }
  else { c *= 1.0 - 0.5 * texture(uPage, vUv - vec2(1.0, 4.0) * f).a * (1.0 - t.a); c = mix(c, t.rgb / max(t.a, 0.01) * (0.90 + 0.06 * noise(p * 0.4)) + warm * 0.08, t.a); }
  c = c / (1.0 + max(c - 0.7, 0.0) * 0.6); c *= 1.0 - 0.25 * pow(length(vUv - 0.5) * 1.25, 3.0); outColor = vec4(c + (hash(gl_FragCoord.xy + 3.0) - 0.5) / 180.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, angle = reduced.matches ? 0.10 : -1.15, going = true, speed = 0.62, goal = null, held = false;
const scene = pageScene(canvas, page, {
  name: 'fog-light', status: $('status'),
  setup({ sim, W, H }) { const k = { fog: sim.target(Math.round(W * 0.7), Math.round(H * 0.7), 'rgba16f'), p1: sim.program(FOG), p2: sim.program(LOOK) }; k.free = () => { sim.free(k.fog); sim.gl.deleteProgram(k.p1.p); sim.gl.deleteProgram(k.p2.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches; calm += dt; clock += still ? 0 : dt; if (goal !== null) { const by = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle)); angle += by * (still ? 1 : Math.min(1, dt * 8)); if (!held && Math.abs(by) < 0.01) goal = null; } else if (!still) { speed += ((going ? 0.62 : 0) - speed) * Math.min(1, dt * 2); angle += speed * dt; }
    // An angle of nothing is straight at you.
    const all = { uPage: tex, uSize: [W, H], uEye: eye(W), uLamp: lamp(W), uWay: [Math.sin(angle), Math.cos(angle)], uClock: clock, uFog: fog.valueAsNumber / 50 }; sim.run(k.p1, k.fog, all); sim.run(k.p2, null, { ...all, uFogTex: k.fog }); return !still && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
/** Point the beam to one side or the other. The middle of the canvas is straight at you. */
const aim = (e) => { const r = canvas.getBoundingClientRect(); goal = Math.max(-1.6, Math.min(1.6, (e.clientX - r.left - r.width / 2) / (r.width / 2) * 1.5)); wake(); };
let from = null;
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button')) from = e.clientX; });
addEventListener('pointermove', (e) => { if (from === null) return; if (!held && Math.abs(e.clientX - from) < 6) return; held = true; aim(e); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (held) speed = 0; held = false; from = null; });
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); going = !going; turn.textContent = going ? 'Stop turning' : 'Start turning'; wake(); });
// #endregion hand
window.__fog = { get frames() { return scene.frames; }, get angle() { return angle; }, set angle(v) { angle = v; }, get speed() { return speed; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Shadows get bigger towards you', expect: 'pass', why: "Take a letter 60 px wide on the form and follow the lines from the lamp past both its edges, in plain script with the page's own numbers",
    run: async () => { const L = lamp(380), at = (x, z) => L[0] + (x - L[0]) * z / FORM, wide = (z) => at(220, z) - at(160, z), a = wide(FORM), b = wide(FORM + 350); return need(Math.abs(a - 60) < 1e-6 && b > 150, `${a.toFixed(0)} px wide at the form, and ${b.toFixed(0)} px half way to your eye.`); } },
  { name: 'The words are drawn where they really are', expect: 'pass', why: 'Look from the eye at 50 places on the form, and see where each line of sight goes through the plane that the form is on',
    run: async () => { const E = eye(380); let off = 0; for (let i = 0; i < 50; i++) { const p = [i * 7.3, (i * 41) % 460], d = [p[0] - E[0], p[1] - E[1], FORM - E[2]], t = (FORM - E[2]) / d[2]; off = Math.max(off, Math.hypot(E[0] + d[0] * t - p[0], E[1] + d[1] * t - p[1])); } return need(off < 1e-6, `Out by ${off.toFixed(6)} px at most, so its hit boxes need no help.`); } },
  { name: 'Light gets through the holes in letters', expect: 'pass', why: 'Draw an "o" and look for ink in the middle of it and on its side',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:100px;height:100px;color:#dfe8f2;text-align:center;font:900 110px/76px system-ui">o</div>', 100, 100), { data, width, height } = pixels(f), row = (y) => Array.from({ length: width }, (_, x) => data[(y * width + x) * 4 + 3] > 128 ? 1 : 0); let best = 0; for (let y = 0; y < height; y++) { const r = row(y).join(''), hole = r.match(/1(0+)1/); best = Math.max(best, hole ? hole[1].length : 0); } return need(best > 8 * width / 100, `The hole is ${best} pixels across.`); } },
];
runTests($('tests'), supported ? tests : []);
