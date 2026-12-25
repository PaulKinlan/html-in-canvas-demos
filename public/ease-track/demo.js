// A CSS easing as a wooden marble run. The browser works out the curve, and the shader builds a track along it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('run'), page = $('page'), pick = $('pick'), css = $('css'), lift = $('lift'), grips = [$('one'), $('two')], reduced = matchMedia('(prefers-reduced-motion: reduce)');
const N = 96, TOP = 128, DROP = 208, LEFT = 34, RIGHT = 84, FLOOR = 438, TIME = 2200, R = 12;

// #region curve
/** Ask the browser for the curve: pause an animation with this easing, and read its progress at 97 moments. */
export function curveOf(easing) { const a = new Animation(new KeyframeEffect(null, null, { duration: 1000, easing, fill: 'both' })); a.pause(); const out = []; for (let i = 0; i <= N; i++) { a.currentTime = i / N * 1000; out.push(a.effect.getComputedTiming().progress); } a.cancel(); return out; }
let bends = [0.25, 0.1, 0.25, 1], easing = 'ease', curve = curveOf(easing), fresh = true; const W = () => page.offsetWidth, wide = () => W() - LEFT - RIGHT, tidy = (n) => String(Number(n.toFixed(2)));
const place = (x, y) => [LEFT + x * wide(), TOP + y * DROP];
function set(text) { easing = text; curve = curveOf(text); fresh = true; const m = pick.selectedOptions[0]?.dataset.bends?.split(' ').map(Number); if (m) bends = m; css.textContent = text; show(); ride?.effect.updateTiming({ easing }); climb?.effect.updateTiming({ easing }); wake(); }
const bent = () => /bezier|ease/.test(easing) || easing === 'linear';
function show() { for (const [i, g] of grips.entries()) { g.hidden = !bent(); const [x, y] = place(bends[i * 2], bends[i * 2 + 1]); g.style.left = `${x - 24}px`; g.style.top = `${y - 24}px`; g.setAttribute('aria-label', `Handle ${i + 1}: ${tidy(bends[i * 2])}, ${tidy(bends[i * 2 + 1])}`); } }
function bend(i, x, y) { bends = [...bends]; bends[i * 2] = Math.min(1, Math.max(0, x)); bends[i * 2 + 1] = Math.min(1.36, Math.max(-0.42, y)); pick.value = 'own'; pick.selectedOptions[0].dataset.bends = bends.join(' '); set(`cubic-bezier(${bends.map(tidy).join(', ')})`); }
// #endregion curve

// #region hands
pick.addEventListener('change', () => { if (pick.value === 'own') bend(0, bends[0], bends[1]); else set(pick.value); go(); });
for (const [i, g] of grips.entries()) {
  let from = null; g.addEventListener('pointerdown', (e) => { g.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, a: bends[i * 2], b: bends[i * 2 + 1] }; wake(); }); g.addEventListener('pointermove', (e) => { if (from) bend(i, from.a + (e.clientX - from.x) / wide(), from.b + (e.clientY - from.y) / DROP); }); for (const t of ['pointerup', 'pointercancel']) g.addEventListener(t, () => { from = null; });
  g.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] }[e.key]; if (d) { e.preventDefault(); bend(i, bends[i * 2] + d[0], bends[i * 2 + 1] + d[1]); } });
}
page.addEventListener('submit', (e) => { e.preventDefault(); go(); }); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); new ResizeObserver(() => { show(); wake(); }).observe(page);
// #endregion hands

// #region ride
// Two animations with one easing. One moves the tag, which is HTML. The other has no element, and it's the marble's.
let ride = null, climb = null, rung = 0, ear = null;
function go() { ride?.cancel(); climb?.cancel(); const duration = reduced.matches ? 1 : TIME, o = { duration, easing, fill: 'both' }; climb = lift.animate({ transform: ['translateY(0)', `translateY(${DROP}px)`] }, o); ride = new Animation(new KeyframeEffect(null, null, o)); climb.startTime = ride.startTime = document.timeline.currentTime; ride.onfinish = () => { rung = 1; ding(); wake(); }; wake(); }
function ding() { if (reduced.matches || !navigator.userActivation?.hasBeenActive) return; ear ??= new AudioContext(); const t = ear.currentTime; for (const [f, v, s] of [[1568, 0.10, 1.3], [3920, 0.04, 0.6], [6272, 0.02, 0.3]]) { const o = ear.createOscillator(), g = ear.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + s); o.connect(g).connect(ear.destination); o.start(t); o.stop(t + s); } }
const tag = (y) => { const text = `${Math.round(y * 100)}%`; if (lift.textContent !== text) lift.textContent = text; };
const read = (t) => { const x = Math.min(1, Math.max(0, t)) * N, i = Math.min(N - 1, Math.floor(x)); return curve[i] + (curve[i + 1] - curve[i]) * (x - i); };
// #endregion ride

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region track
// How far every pixel is from the curve (x), which side it's on, and how far along it is (y). Only worked out when the curve changes.
const TRACK = `
uniform vec2 uSize; uniform vec4 uAt[${N + 1}];
void main() { vec2 p = vUv * uSize; float best = 1e9, side = 1.0, along = 0.0, lean = 0.0; for (int i = 0; i < ${N}; i++) { vec2 a = uAt[i].xy, b = uAt[i + 1].xy - a, q = p - a; float l = dot(b, b); if (l < 1e-6) continue; float k = clamp(dot(q, b) / l, 0.0, 1.0); vec2 v = q - b * k; float d = dot(v, v); if (d < best - 1e-3) { best = d; side = b.x * q.y - b.y * q.x; along = mix(uAt[i].z, uAt[i + 1].z, k); lean = b.x / sqrt(l); } } outColor = vec4(sqrt(best) * (side < 0.0 ? -1.0 : 1.0), along, lean, sqrt(best)); }`;
// #endregion track

// #region wood
// Everything that keeps still: the wall, the toy blocks, the track and their shadows.
const WOOD = COMMON + `
uniform sampler2D uTrack; uniform vec2 uSize; uniform vec4 uPost[8]; uniform vec4 uTick[11]; uniform vec3 uPole; uniform float uFar;
const float FLOOR = ${FLOOR}.0;
vec4 T(vec2 p) { return texture(uTrack, p / uSize); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 tone(float k) { k = mod(k, 5.0); return k < 1.0 ? vec3(0.80, 0.13, 0.09) : k < 2.0 ? vec3(0.95, 0.62, 0.10) : k < 3.0 ? vec3(0.10, 0.34, 0.62) : k < 4.0 ? vec3(0.13, 0.48, 0.30) : vec3(0.88, 0.70, 0.46); }
float posts(vec2 p) { float d = 1e3; for (int i = 0; i < 8; i++) { vec4 a = uPost[i]; d = min(d, box(p - vec2(a.x, (a.y + FLOOR) * 0.5), vec2(15.0, max((FLOOR - a.y) * 0.5, 0.0)), 2.0)); } return d; }
void main() { vec2 p = vUv * uSize; vec3 c = vec3(0.93, 0.78, 0.60) * (1.06 - 0.42 * length((p - vec2(uSize.x * 0.28, 60.0)) / uSize)); c *= 0.985 + 0.03 * noise(p * 1.3);
  // The shelf they stand on.
  if (p.y > FLOOR) { float k = (p.y - FLOOR) / 34.0, g = noise(vec2(p.x * 0.02, p.y * 0.5)) + 0.5 * noise(vec2(p.x * 0.06, p.y * 1.6)); c = mix(vec3(0.62, 0.38, 0.20), vec3(0.50, 0.29, 0.14), k) * (0.80 + 0.26 * g); c = mix(c, vec3(0.17, 0.08, 0.04) * (0.85 + 0.3 * g), smoothstep(FLOOR + 29.0, FLOOR + 31.0, p.y)); }
  // Shadows on the wall and the shelf. They're softer further from what throws them.
  vec2 s = p.y > FLOOR ? vec2(p.x - 0.9 * (p.y - FLOOR), FLOOR - 1.0) : p - vec2(20, 24); float a = T(s).w, w = posts(s); float sh = max(smoothstep(13.0, -9.0, abs(a - 2.0) - 9.0) * step(p.y, FLOOR), smoothstep(9.0, -7.0, w)); sh = max(sh, smoothstep(9.0, -4.0, abs(s.x - uPole.x) - 2.0) * step(uPole.y, s.y) * 0.7); c *= mix(vec3(1), vec3(0.52, 0.47, 0.52), sh * (p.y > FLOOR + 30.0 ? 0.0 : 0.85));
  // The pole that the tag slides down, with a notch for every tenth of the time.
  if (p.y < FLOOR) { float x = (p.x - uPole.x) / 4.5; if (abs(x) < 1.0 && p.y > uPole.y) c = vec3(0.80, 0.55, 0.20) * (0.30 + 0.95 * sqrt(1.0 - x * x) * (0.75 - 0.45 * x)) + 0.45 * smoothstep(0.22, 0.0, abs(x + 0.38)); for (int i = 0; i < 11; i++) { float d = box(p - vec2(uPole.x - 9.0, uTick[i].x), vec2(7.0, 1.1), 1.0); c = mix(c, vec3(0.50, 0.07, 0.04), smoothstep(0.7, -0.3, d)); } }
  // The blocks. Each post is a pile of them, and the track cuts off the top one.
  if (p.y < FLOOR) for (int i = 0; i < 8; i++) { vec4 q = uPost[i]; float x = p.x - q.x; if (abs(x) > 24.0 || p.y < q.y) continue; float row = floor((FLOOR - p.y) / 30.0), kind = row * 2.0 + float(i) * 3.0 + floor(hash(vec2(row, float(i))) * 2.0); vec2 u = vec2(x, mod(FLOOR - p.y, 30.0) - 15.0); float d = box(u, vec2(14.6, 14.6), 3.0); vec3 k = tone(kind), v = k * k; float grain = noise(vec2(p.x * 0.35 + row * 30.0, p.y * 0.05)); if (x > 14.0 && x < 20.0) { c = mix(k, v, 0.6) * 0.50 * (0.9 + 0.2 * grain); c *= smoothstep(0.0, 1.4, 15.0 - abs(u.y)); } else if (d < 0.6) { vec3 n = vec3(0); float rim = smoothstep(-3.6, 0.0, d); vec3 f = mix(k, v, 0.35) * (0.90 + 0.20 * grain); f += (0.24 * smoothstep(8.0, 15.0, u.y) - 0.20 * smoothstep(-8.0, -15.0, u.y)) * rim; f *= 1.0 - 0.45 * smoothstep(0.0, 26.0, 26.0 - (p.y - q.y)) ; c = mix(c, f, smoothstep(0.6, -0.4, d)); } }
  // The track. There's a top with a groove down it, and a front.
  vec4 t = T(p); float d = t.x; if (d > -9.5 && d < 13.5 && t.w < 16.0 && t.y > 0.5 && t.y < uFar - 0.5) { float g = noise(vec2(t.y * 0.05, d * 0.9 + 40.0)) + 0.5 * noise(vec2(t.y * 0.16, d * 2.4)); vec3 birch = vec3(0.93, 0.74, 0.48) * (0.86 + 0.18 * g); float up = clamp(t.z, 0.0, 1.0); vec3 k; if (d < 0.0) { float q = (d + 4.6) / 3.6; k = birch * (0.92 + 0.16 * up); k *= 1.0 - 0.42 * smoothstep(1.0, 0.2, abs(q)) * (0.75 - 0.35 * q); k += 0.10 * smoothstep(1.4, 0.0, abs(d + 8.4)); } else { k = birch * mix(0.62, 0.76, up); float ply = abs(fract(d / 4.3) - 0.5); k *= 0.80 + 0.26 * smoothstep(0.08, 0.22, ply); k += 0.13 * smoothstep(1.3, 0.0, abs(d - 0.6)); k *= 1.0 - 0.35 * smoothstep(9.0, 13.0, d); } float in_ = smoothstep(-9.4, -8.6, d) * smoothstep(13.4, 12.6, d); c = mix(c, k, in_); }
  outColor = vec4(c, 1); }`;
// #endregion wood

// #region marble
const LOOK = COMMON + `
uniform sampler2D uPage, uWood; uniform vec2 uSize; uniform vec4 uBall, uGrip[2], uEnds, uBell; uniform float uGrips;
vec3 ball(vec3 c, vec2 q, float r, vec3 a, vec3 b, float turn, float glass) { float l = length(q); if (l > r + 0.8) return c; vec2 u = q / r; float z = sqrt(max(0.0, 1.0 - dot(u, u))); vec3 n = vec3(u, z); vec3 k; if (glass > 0.5) { vec2 v = u * (0.62 + 0.38 * z); v = vec2(v.x * cos(turn) + v.y * sin(turn), -v.x * sin(turn) + v.y * cos(turn)); float swirl = sin(v.x * 4.6 + 2.2 * sin(v.y * 3.4)); k = mix(a, b, smoothstep(-0.15, 0.25, swirl)); k = mix(k, vec3(1.0, 0.94, 0.80), smoothstep(0.18, 0.05, abs(swirl - 0.05))); k *= 0.40 + 0.75 * max(dot(n, normalize(vec3(-0.45, -0.6, 0.65))), 0.0); k += b * 0.75 * smoothstep(0.25, 1.0, dot(u, vec2(0.55, 0.70))); k *= 1.0 - 0.45 * smoothstep(0.80, 1.0, l / r); } else { float e = dot(n, normalize(vec3(-0.45, -0.6, 0.65))); k = mix(a, b, smoothstep(-0.2, 0.9, e)); k *= 0.75 + 0.35 * smoothstep(0.1, 0.4, abs(u.y - 0.25)); } k += 0.95 * smoothstep(0.26, 0.10, length(u - vec2(-0.36, -0.44))) + 0.18 * smoothstep(0.12, 0.0, abs(l / r - 0.86)) * step(0.0, u.y); return mix(c, k, smoothstep(r + 0.6, r - 0.6, l)); }
float line(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / max(dot(d, d), 1e-4), 0.0, 1.0)); }
void main() { vec2 p = vUv * uSize; vec3 c = texture(uWood, vUv).rgb;
  // A brass bell at the end, which swings when it's hit.
  { vec2 q = p - uBell.xy; float a = uBell.z; q = vec2(q.x * cos(a) + q.y * sin(a), -q.x * sin(a) + q.y * cos(a)); float y = clamp(q.y / 24.0, 0.0, 1.0), wide = 3.0 + 6.5 * smoothstep(0.0, 0.45, y) + 5.0 * y * y * y; float d = max(abs(q.x) - wide, max(-q.y, q.y - 24.0)); c = ball(c, q - vec2(0, 26), 4.0, vec3(0.32, 0.18, 0.05), vec3(0.8, 0.55, 0.2), 0.0, 0.0); if (d < 0.8) { float x = q.x / wide; vec3 k = vec3(0.86, 0.58, 0.18) * (0.35 + 0.85 * sqrt(max(0.0, 1.0 - x * x)) * (0.8 - 0.4 * x)); k += 0.6 * smoothstep(0.20, 0.0, abs(x + 0.42)); k *= 0.8 + 0.3 * smoothstep(0.6, 1.4, abs(q.y - 19.5)); c = mix(c, k, smoothstep(0.7, -0.4, d)); } c = mix(c, vec3(0.35, 0.18, 0.08), smoothstep(1.6, 0.8, line(p, uBell.xy, uBell.xy - vec2(0, uBell.w)))); }
  float s = length((p - uBall.xy - vec2(8, 11)) * vec2(1.0, 1.15)); c *= 1.0 - 0.40 * smoothstep(17.0, 5.0, s); c = ball(c, p - uBall.xy, ${R}.0, vec3(0.05, 0.16, 0.55), vec3(0.10, 0.62, 0.86), uBall.z, 1.0);
  if (uGrips > 0.5) { for (int i = 0; i < 2; i++) { vec2 e = i == 0 ? uEnds.xy : uEnds.zw, g = uGrip[i].xy; c *= 1.0 - 0.25 * smoothstep(3.0, 0.5, line(p - vec2(6, 8), e, g)); float l = line(p, e, g); vec3 str = vec3(0.70, 0.08, 0.06) * (0.75 + 0.4 * sin(dot(p, normalize(g - e + 1e-3)) * 2.4)); c = mix(c, str, smoothstep(1.5, 0.7, l)); c *= 1.0 - 0.35 * smoothstep(19.0, 8.0, length(p - g - vec2(6, 8))); c = ball(c, p - g, 13.0, vec3(0.40, 0.03, 0.03), vec3(0.98, 0.26, 0.16), 0.0, 0.0); } }
  vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1); }`;
// #endregion marble

// #region run
let stirred = true, swing = 0, speed = 0; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'ease-track', status: $('status'), onPlain: () => { // With no canvas API it's a graph.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS(svg.namespaceURI, 'polyline'); svg.setAttribute('class', 'graph'); svg.append(line); page.prepend(svg); setInterval(() => { tag(ride?.effect.getComputedTiming().progress ?? 0); const at = curve.map((y, i) => place(i / N, y).map((v) => v.toFixed(1))).join(' '); if (line.getAttribute('points') !== at) line.setAttribute('points', at); }, 60);
  },
  setup({ sim, W, H, w }) { const q = 2, wood = sim.target(Math.round(W * q), Math.round(H * q), 'rgba8', 'linear'); const k = { finish: new SharpFinish(sim, W, H, w, 2.4), look: sim.program(LOOK), track: sim.program(TRACK), woods: sim.program(WOOD), map: sim.target(Math.round(W * 1.25), Math.round(H * 1.25), 'rgba16f', 'linear'), wood, path: [] }; k.free = () => { k.finish.free(); sim.free(k.map, k.wood); for (const p of [k.look, k.track, k.woods]) sim.gl.deleteProgram(p.p); }; fresh = true; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    if (fresh) {
      fresh = false; const flat = [], at = curve.map((y, i) => place(i / N, y)); at[0][0] -= 16; at[N][0] += 12; let far = 0; for (const [i, a] of at.entries()) { if (i) far += Math.hypot(a[0] - at[i - 1][0], a[1] - at[i - 1][1]); flat.push(...a, far, 0); } k.path = at; k.far = flat.filter((v, i) => i % 4 === 2);
      sim.run(k.track, k.map, { uSize: [W, H], uAt: { size: 4, list: new Float32Array(flat) } });
      const posts = Array.from({ length: 8 }, (_, i) => { const x = 0.02 + i * 0.96 / 7, here = [-0.045, 0, 0.045].map((d) => read(x + d)); return i % 1 ? [0, 9e3, 0, 0] : [place(x, 0)[0], place(0, Math.max(...here))[1] + 5, 0, 0]; }).map((v, i) => i % 2 && W < 360 ? [-99, FLOOR, 0, 0] : v);
      sim.run(k.woods, k.wood, { uTrack: k.map, uFar: far, uSize: [W, H], uPole: [W - 30, 62, 0], uPost: { size: 4, list: new Float32Array(posts.flat()) }, uTick: { size: 4, list: new Float32Array(Array.from({ length: 11 }, (_, i) => [place(0, read(i / 10))[1], 0, 0, 0]).flat()) } });
    }
    const t = ride ? Math.min(1, Math.max(0, (ride.currentTime ?? 0) / ride.effect.getTiming().duration)) : 0, i = Math.min(N - 1, Math.floor(t * N)), a = k.path[Math.max(0, i - 1)], b = k.path[Math.min(N, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, y = ride?.effect.getComputedTiming().progress ?? 0, [x, down] = place(t, y), off = R + 1.5; tag(y);
    if (rung) { speed += 7; rung = 0; } const still = Math.min(dt, 0.05); speed += (-190 * swing - 2.6 * speed) * still; swing += speed * still; const moving = Math.abs(swing) + Math.abs(speed) * 0.07 > 0.012; if (!moving) swing = speed = 0;
    const ends = [...place(0, 0), ...place(1, 1)], grip = [...place(bends[0], bends[1]), 0, 0, ...place(bends[2], bends[3]), 0, 0]; k.finish.run(k.look, { uPage: tex, uWood: k.wood, uSize: [W, H], uBall: [x + (b[1] - a[1]) / l * off, down - (b[0] - a[0]) / l * off, (k.far[i] + (t * N - i) * (k.far[i + 1] - k.far[i])) / R, 0], uGrip: { size: 4, list: new Float32Array(grip) }, uEnds: ends, uGrips: bent() ? 1 : 0, uBell: [place(1, 1)[0] + 14, place(1, 1)[1] - 44, swing, 0] }, { page: tex, from: FLOOR + 32 });
    const more = stirred; stirred = false; return more || moving || ride?.playState === 'running';
  },
}); show();
// #endregion run
window.__ease = { get frames() { return scene.frames; }, go, set, bend, get at() { return ride?.effect.getComputedTiming().progress; }, get css() { return easing; }, seek(t) { for (const a of [ride, climb]) { a.pause(); a.currentTime = t * TIME; } wake(); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The browser gives up its curves', expect: 'pass', why: 'Ask for linear, steps(4) and an easing that overshoots, and look at a few points', run: async () => { const a = curveOf('linear'), b = curveOf('steps(4)'), c = curveOf('cubic-bezier(0.3, 0, 0.3, 1.4)'), top = Math.max(...c); return need(Math.abs(a[N / 2] - 0.5) < 1e-6 && b[N / 8] === 0 && Math.abs(b[N * 3 / 8] - 0.25) < 1e-6 && top > 1.01, `Halfway along linear is ${a[N / 2]}, the second step's at ${b[N * 3 / 8]}, and the last one gets up to ${top.toFixed(3)}.`); } },
  { name: 'A cubic-bezier matches the sum by hand', expect: 'pass', why: 'Work out points on cubic-bezier(0.25, 0.1, 0.25, 1) and compare them with what the browser says for "ease"', run: async () => { const c = curveOf('ease'), at = (t, p, q) => 3 * (1 - t) * (1 - t) * t * p + 3 * (1 - t) * t * t * q + t * t * t; let worst = 0; for (let t = 0.05; t < 1; t += 0.05) { const x = at(t, 0.25, 0.25) * N, y = at(t, 0.1, 1), i = Math.floor(x), v = c[i] + (c[i + 1] - c[i]) * (x - i); worst = Math.max(worst, Math.abs(v - y)); } return need(worst < 0.002, `The biggest gap's ${worst.toFixed(5)}.`); } },
  { name: 'The tag and the marble keep together', expect: 'pass', why: 'Run one easing on a box off the page and on an animation with no element, stop both at 40%, and compare', run: async () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:10px;height:10px'; document.body.append(d); try { const o = { duration: 1000, easing: 'ease-in', fill: 'both' }, a = d.animate({ transform: ['translateY(0)', 'translateY(100px)'] }, o), b = new Animation(new KeyframeEffect(null, null, o)); a.pause(); b.pause(); a.currentTime = b.currentTime = 400; const y = new DOMMatrix(getComputedStyle(d).transform).m42, p = b.effect.getComputedTiming().progress * 100; return need(Math.abs(y - p) < 0.01, `The box is ${y.toFixed(2)} px down and the other one's ${p.toFixed(2)}% through.`); } finally { d.remove(); } } },
];
runTests($('tests'), supported ? tests : []);
