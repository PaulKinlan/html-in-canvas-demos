// A canal lock worked by the Web Locks API. Narrowboats ask for a shared lock and barges ask for it alone.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('canal'), page = $('page'), water = $('water'), say = $('say'), reduced = matchMedia('(prefers-reduced-motion: reduce)'), LOCK = 'canal-lock', MOST = 6;

// #region ask
// A boat asks for the lock as soon as it's on the canal. The browser decides when it can have it, and the boat keeps it until it's out the other side.
const NAMES = { shared: ['Tern', 'Kestrel', 'Heron', 'Otter', 'Teal', 'Wren', 'Swift', 'Curlew'], exclusive: ['Atlas', 'Vulcan', 'Titan', 'Samson'] }, used = { shared: 0, exclusive: 0 };
const boats = []; let me = null, others = 0;
function launch(mode) {
  if (boats.length >= MOST || !navigator.locks) return; const name = NAMES[mode][used[mode]++ % NAMES[mode].length], el = document.createElement('button'); el.type = 'button'; el.className = mode; el.textContent = name;
  const boat = { name, mode, el, state: 'waiting', x: Math.min(-90, ...boats.filter((b) => b.state !== 'out').map((b) => b.x - long(b) / 2 - at.big / 2 - 8)), v: 0, y: 0, hue: used[mode] - 1, stop: new AbortController(), done: null }; boats.push(boat); water.append(el); el.addEventListener('click', () => { if (boat.state === 'waiting') boat.stop.abort(); });
  navigator.locks.request(LOCK, { mode, signal: boat.stop.signal }, () => { boat.state = 'granted'; tell(); return new Promise((done) => { boat.done = done; }); }).catch((e) => { if (e.name !== 'AbortError') throw e; boat.state = 'back'; tell(); }).finally(tell);
  tell(); wake();
}
$('narrow').addEventListener('click', () => launch('shared')); $('barge').addEventListener('click', () => launch('exclusive')); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion ask

// #region tell
// query() lists who holds a lock and who's waiting, in this tab and any other tab of the site.
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
async function tell() {
  for (const b of boats) b.el.setAttribute('aria-label', b.state === 'waiting' ? `${b.name}, waiting. Turn back` : `${b.name}, ${b.state === 'back' ? 'turning back' : 'has the lock'}`);
  $('narrow').disabled = $('barge').disabled = boats.length >= MOST; if (!navigator.locks) { say.textContent = 'This browser has no Web Locks'; return; }
  if (!me) await navigator.locks.request(`${LOCK}-${Math.random()}`, async (l) => { me = (await navigator.locks.query()).held.find((h) => h.name === l.name)?.clientId; });
  const { held } = await navigator.locks.query(); others = held.filter((h) => h.name === LOCK && h.clientId !== me).length; const have = boats.filter((b) => ['granted', 'in', 'out'].includes(b.state)).map((b) => b.name), wait = boats.filter((b) => b.state === 'waiting').map((b) => b.name);
  const text = `${have.length ? `${list(have)} ${have.length > 1 ? 'have' : 'has'} the lock.` : others ? 'Another tab has the lock.' : 'The lock’s free.'}${wait.length ? ` ${list(wait)} ${wait.length > 1 ? 'are' : 'is'} waiting.` : ''}`; if (say.textContent !== text) say.textContent = text; wake();
}
// #endregion tell

// #region keeper
// The keeper fills, empties and opens. It only lets in boats that the browser has given the lock to.
const at = { W: 412, up: 206, down: 354, small: 68, big: 134, high: 212, low: 334 }, gate = [1, 0]; let level = at.high, phase = 'load', rest = 0, flow = 0;
const long = (b) => (b.mode === 'shared' ? at.small : at.big), toward = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
export function room(inside, next, space, small) { return !inside.length || (next.mode === 'shared' && inside.every((b) => b.mode === 'shared') && (inside.length + 1) * (small + 5) <= space); }
function sail(b, to, dt, top = 74) { const far = to - b.x, want = Math.sign(far) * Math.min(top, Math.abs(far) * 1.9 + 3); b.v += (want - b.v) * Math.min(1, dt * 2.6); if (Math.abs(far) < 0.4 && Math.abs(b.v) < 6) { b.x = to; b.v = 0; return true; } b.x += b.v * dt; if (Math.sign(to - b.x) !== Math.sign(far)) { b.x = to; b.v = 0; } return false; }
function tick(dt) {
  const inside = boats.filter((b) => b.state === 'in'); let busy = false, ready = true; flow = 0;
  if (phase === 'load') { gate[0] = toward(gate[0], 1, dt / 0.9); for (const b of boats) if (b.state === 'granted' && gate[0] === 1 && room(inside, b, at.down - at.up, at.small)) { b.state = 'in'; inside.push(b); rest = 0; } }
  let front = at.down - 6; for (const b of inside) { if (phase === 'leave') break; const there = sail(b, front - long(b) / 2, dt); ready &&= there; front -= long(b) + 5; }
  if (phase === 'load' && inside.length && ready) { rest += dt; if (rest > 0.7) { phase = 'shut'; rest = 0; } }
  if (phase === 'shut') { gate[0] = toward(gate[0], 0, dt / 0.9); if (!gate[0]) phase = 'empty'; } if (phase === 'empty') { flow = 1; level = toward(level, at.low, dt * 62); if (level === at.low) phase = 'open'; } if (phase === 'open') { gate[1] = toward(gate[1], 1, dt / 0.9); if (gate[1] === 1) phase = 'leave'; }
  if (phase === 'leave') { for (const b of inside) { sail(b, at.W + 160, dt, 84); if (b.x - long(b) / 2 > at.down + 4) { b.state = 'out'; b.done(); } } if (!inside.length) phase = 'close'; }
  if (phase === 'close') { gate[1] = toward(gate[1], 0, dt / 0.9); if (!gate[1]) phase = 'fill'; } if (phase === 'fill') { flow = -1; level = toward(level, at.high, dt * 70); if (level === at.high) phase = 'load'; }
  let line = at.up - 10; for (const b of [...boats]) { if (b.state === 'waiting' || b.state === 'granted') { if (!sail(b, line - long(b) / 2, dt)) busy = true; line -= long(b) + 6; } else if (b.state === 'out') sail(b, at.W + 160, dt, 84); else if (b.state === 'back') { sail(b, -200, dt, 84); } if ((b.state === 'out' && b.x > at.W + long(b)) || (b.state === 'back' && b.x < -long(b))) { b.el.remove(); boats.splice(boats.indexOf(b), 1); tell(); } }
  return busy || boats.length > 0 || phase !== 'load' || gate[0] < 1;
}
// A tab you can't see still has to give the lock back, or a boat in another tab would wait for ever.
setInterval(() => { if (document.hidden && boats.length) for (let i = 0; i < 30; i++) tick(1 / 30); }, 1000);
// #endregion keeper

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 9.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`;

// #region land
// Everything that keeps still: sky, hills, trees, the cottage and the brickwork. It's drawn once.
const LAND = COMMON + `
uniform vec2 uSize; uniform vec4 uAt; uniform float uLow;
vec3 brick(vec2 p, vec3 a) { vec2 q = p / vec2(17.0, 7.5); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 id = floor(q), f = fract(q); float gap = min(min(f.x, 1.0 - f.x) * 17.0, min(f.y, 1.0 - f.y) * 7.5); vec3 c = a * (0.74 + 0.42 * hash(id)) * (0.88 + 0.22 * noise(p * 0.7)); c = mix(c, vec3(0.62, 0.36, 0.26) * 0.6, 0.25 * hash(id + 5.0)); c = mix(vec3(0.44, 0.41, 0.36), c, smoothstep(0.5, 1.3, gap)); return c * (0.92 + 0.16 * smoothstep(0.0, 0.4, 1.0 - f.y)); }
vec3 stone(vec2 p) { vec2 q = p / vec2(34.0, 13.0); vec2 f = fract(q); float gap = min(f.x, 1.0 - f.x) * 34.0; return vec3(0.70, 0.67, 0.60) * (0.82 + 0.2 * fbm(p * 0.13)) * (0.93 + 0.12 * hash(floor(q))) * mix(0.72, 1.0, smoothstep(0.3, 1.2, gap)); }
void tree(inout vec3 c, vec2 p, vec2 at, float r, float k) { vec2 q = p - at; if (abs(q.x) < r * 0.07 && q.y > 0.0 && q.y < r * 1.3) c = vec3(0.24, 0.18, 0.13); float d = length(q * vec2(1.0, 1.08)) - r * (0.78 + 0.34 * fbm(p * 0.075 + k)) - 3.0 * (noise(p * 0.45 + k) - 0.5); if (d < 0.0) { float l = 0.55 + 0.5 * fbm(p * 0.11 + k * 3.0) - 0.40 * (q.x * 0.5 + q.y) / r + 0.30 * (noise(p * 0.5) - 0.5); c = mix(vec3(0.10, 0.22, 0.13), vec3(0.56, 0.64, 0.24), clamp(l, 0.0, 1.0)); } }
void main() { vec2 p = vUv * uSize; float up = uAt.x, dn = uAt.y, W = uSize.x, ground = 186.0; vec3 c = mix(vec3(0.42, 0.66, 0.86), vec3(0.99, 0.90, 0.74), smoothstep(0.0, 150.0, p.y)); float cl = fbm(vec2(p.x * 0.011, p.y * 0.034) + 3.0); c = mix(c, vec3(1.0, 0.97, 0.92), smoothstep(0.52, 0.74, cl) * 0.75);
  float h1 = 128.0 - 22.0 * noise(vec2(p.x * 0.012, 1.0)) - 5.0 * noise(vec2(p.x * 0.05, 4.0)), h2 = 152.0 - 20.0 * noise(vec2(p.x * 0.016 + 5.0, 2.0)); if (p.y > h1) c = mix(vec3(0.50, 0.66, 0.66), vec3(0.62, 0.74, 0.62), (p.y - h1) / 40.0); if (p.y > h2) { float hedge = smoothstep(0.62, 0.70, noise(vec2(p.x * 0.05 + p.y * 0.12, p.y * 0.26))); c = mix(vec3(0.56, 0.68, 0.32), vec3(0.70, 0.76, 0.38), noise(vec2(p.x * 0.02, p.y * 0.2))); c *= 1.0 - 0.35 * hedge; }
  tree(c, p, vec2(30, 140), 34.0, 1.0); tree(c, p, vec2(76, 154), 24.0, 4.0); tree(c, p, vec2(W - 18.0, 138), 32.0, 7.0);
  // The lock keeper's cottage.
  { vec2 q = p - vec2(up + (dn - up) * 0.42, 164); if (abs(q.x) < 33.0 && abs(q.y) < 23.0) { c = vec3(0.95, 0.92, 0.85) * (0.90 + 0.12 * noise(p * 0.4)) * (q.x > 12.0 ? 0.88 : 1.0); vec2 w = vec2(abs(q.x + 2.0) - 18.0, q.y + 5.0); if (abs(w.x) < 6.0 && abs(w.y) < 7.0) c = abs(w.x) < 0.7 || abs(w.y) < 0.7 || abs(w.x) > 5.0 || abs(w.y) > 6.0 ? vec3(1.0) : vec3(0.16, 0.22, 0.28) + 0.25 * smoothstep(4.0, -4.0, w.x + w.y); if (abs(q.x + 2.0) < 6.0 && q.y > -8.0) c = vec3(0.12, 0.32, 0.26); } float roof = max(abs(q.x) * 0.62 + (q.y + 23.0) * -1.0 - 27.0, q.y + 21.0); roof = max(-q.y - 41.0, max(q.y + 21.0, abs(q.x) - 38.0 - (q.y + 21.0) * 0.55)); if (roof < 0.0) c = vec3(0.36, 0.38, 0.43) * (0.80 + 0.3 * hash(floor(vec2(p.x / 6.0 + 0.5 * mod(floor(p.y / 4.0), 2.0), p.y / 4.0)))); if (abs(q.x - 21.0) < 5.0 && q.y < -34.0 && q.y > -52.0) c = brick(p, vec3(0.62, 0.32, 0.23)); }
  float grass = ground - 3.0 * noise(vec2(p.x * 0.6, 3.0)); if (p.y > grass) c = mix(vec3(0.42, 0.58, 0.22), vec3(0.26, 0.40, 0.15), noise(p * vec2(0.8, 0.3)));
  // The far wall of the canal, then the lock's own, deeper brickwork.
  if (p.y > 196.0) c = brick(p, vec3(0.50, 0.30, 0.23)) * mix(1.0, 0.62, smoothstep(196.0, 400.0, p.y)); if (p.y > 190.0 && p.y <= 200.0) c = stone(p) * (p.y > 198.5 ? 0.6 : 1.0);
  if (p.x > up && p.x < dn + 4.0 && p.y > 200.0) { float wet = smoothstep(uAt.z - 2.0, uAt.z + 6.0, p.y); c = mix(c, c * vec3(0.52, 0.60, 0.46) + vec3(0.0, 0.02, 0.0), wet); c = mix(c, vec3(0.10, 0.20, 0.09), wet * 0.55 * smoothstep(0.50, 0.75, fbm(p * vec2(0.09, 0.02)))); if (abs(p.x - mix(up, dn, 0.72)) < 6.0) { float r = fract(p.y / 13.0); c = abs(p.x - mix(up, dn, 0.72)) > 4.4 ? vec3(0.20, 0.17, 0.15) : r < 0.22 ? vec3(0.30, 0.25, 0.21) : c * 0.75; } }
  if (p.x > dn + 4.0 && p.y > 200.0 && p.y < uAt.w) c = brick(p, vec3(0.54, 0.33, 0.25)) * 0.9;
  // The bed: a step of stone under the top gate, and earth below.
  float bed = p.x < up + 6.0 ? 292.0 : 406.0; bed += 2.5 * noise(vec2(p.x * 0.09, 6.0)); if (p.y > bed) { vec3 e = mix(vec3(0.27, 0.19, 0.13), vec3(0.40, 0.29, 0.19), fbm(p * 0.05)) * (0.85 + 0.3 * noise(p * 0.5)); vec2 g = p / 15.0; vec2 id = floor(g); vec2 o = fract(g) - 0.5 - 0.3 * (vec2(hash(id), hash(id + 3.0)) - 0.5); e = mix(e, vec3(0.50, 0.45, 0.38) * (1.0 - o.y), step(length(o * vec2(1.0, 1.4)), 0.24 * hash(id + 8.0))); c = e * mix(1.0, 0.7, smoothstep(300.0, 460.0, p.y)); if (p.y < bed + 11.0 || (p.x > up - 14.0 && p.x < up + 6.0)) c = stone(p.yx.yx) * 0.72; }
  if (p.y > uLow) c = vec3(0.105, 0.17, 0.15) * (0.9 + 0.25 * noise(p * vec2(0.02, 0.9))); outColor = vec4(c, 1); }`;
// #endregion land

// #region water
const LOOK = COMMON + `
uniform sampler2D uPage, uLand; uniform vec2 uSize, uGate; uniform vec4 uBoat[${MOST}], uKind[${MOST}], uAt; uniform float uLevel, uTime, uFlow, uLow, uWave;
vec3 paint(float k) { int i = int(mod(k, 5.0)); return i == 0 ? vec3(0.62, 0.09, 0.09) : i == 1 ? vec3(0.06, 0.28, 0.20) : i == 2 ? vec3(0.08, 0.17, 0.42) : i == 3 ? vec3(0.36, 0.08, 0.22) : vec3(0.10, 0.26, 0.34); }
void leaf(inout vec3 c, vec2 p, float x, float top, float bottom, float open) { float w = mix(9.0, 42.0, open); vec2 q = vec2(p.x - (x - w), p.y - top); if (q.x > 0.0 && q.x < w && p.y > top && p.y < bottom) { float plank = fract(q.x / w * 4.0), line = min(plank, 1.0 - plank) * w / 4.0; vec3 o = vec3(0.24, 0.17, 0.12) * (0.75 + 0.5 * noise(vec2(p.x * 1.2, p.y * 0.06))); o *= mix(0.55, 1.0, smoothstep(0.0, 0.9, line)); float bar = abs(fract((q.y - 8.0) / 34.0) - 0.5) * 34.0; if (bar < 4.0) o = vec3(0.32, 0.23, 0.16) * (1.15 - 0.09 * bar); o *= 1.0 - 0.35 * open; c = o; } float len = mix(10.0, 52.0, open); vec2 b = vec2(p.x - x + 5.0, p.y - top + 5.0); if (b.x > 0.0 && b.x < len && abs(b.y) < 4.2) c = (b.x > len - 11.0 ? vec3(0.95) : vec3(0.09)) * (1.12 - 0.09 * b.y); if (abs(p.x - x + 5.0) < 2.0 && p.y > top - 2.0 && p.y < top + 8.0) c = vec3(0.12); }
void boat(inout vec3 c, vec2 p, vec4 b, vec4 k) { vec2 q = p - b.xy; float h = b.z * 0.5; if (abs(q.x) > h + 8.0 || q.y > 26.0 || q.y < -70.0) return; float a = k.z; q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)); vec3 col = paint(k.x);
  if (k.y < 0.5) { // A narrowboat: a cabin with its name on, a painted bow and a brass-ringed chimney.
    float rise = 7.0 * smoothstep(h - 20.0, h, q.x), cut = q.x - h + 9.0 * smoothstep(-8.0, 14.0, q.y) + 0.0; float hull = max(max(-q.y - 9.0 - rise, q.y - 13.0), max(cut, -q.x - h + 3.0 * smoothstep(0.0, 13.0, q.y))); 
    vec2 ch = q - vec2(-h * 0.62, -45.0); if (abs(ch.x) < 2.6 && abs(ch.y) < 7.5) c = abs(ch.y + 3.5) < 1.2 ? vec3(0.95, 0.75, 0.32) : vec3(0.10) + 0.12 * smoothstep(2.0, -1.0, ch.x);
    float cab = box(q - vec2(-h * 0.13, -23.0), vec2(h * 0.80, 15.0), 2.0); if (cab < 0.0) { c = col * (1.10 - 0.010 * (q.y + 23.0)) + 0.05 * smoothstep(-31.0, -37.0, q.y); vec2 u = abs(q - vec2(-h * 0.13, -22.5)) - vec2(h * 0.80 - 4.0, 10.5); float fr = abs(max(u.x, u.y)); if (fr < 0.75) c = vec3(0.95, 0.80, 0.45); if (q.y < -35.0) c = vec3(0.80, 0.77, 0.70) * (q.y < -36.8 ? 1.15 : 0.7); }
    if (hull < 0.0) { c = vec3(0.075, 0.08, 0.09) + 0.10 * smoothstep(-7.0, -9.0 - rise, q.y); if (abs(q.y + 5.5 + rise * 0.8) < 1.1) c = vec3(0.90, 0.72, 0.34); if (q.x > h - 21.0 && q.y < -0.5) { vec2 d = vec2(q.x - h + 13.0, q.y + 7.5); c = abs(d.x) + abs(d.y) * 1.1 < 5.0 ? vec3(0.96, 0.90, 0.72) : mix(col, vec3(0.8, 0.1, 0.08), 0.5); } if (q.y > 6.0) c = mix(c, vec3(0.30, 0.12, 0.08), 0.6); }
  } else { // A barge: a long tarred hull, and coal.
    float n = noise(vec2(q.x * 0.33, 2.0)), heap = -26.0 - 13.0 * smoothstep(h * 0.80, h * 0.35, abs(q.x - h * 0.16)) - 4.0 * n; if (q.y > heap && q.y < -18.0 && q.x > -h * 0.58 && q.x < h * 0.88) { float g = noise(q * 0.42 + k.x), l = noise(q * 0.42 + k.x + vec2(0.25, 0.4)); c = vec3(0.075, 0.08, 0.095) * (0.8 + 2.2 * max(0.0, g - l) * 2.0) + 0.16 * smoothstep(0.76, 0.86, g); }
    float cab = box(q - vec2(-h * 0.77, -30.0), vec2(h * 0.17, 17.0), 2.0); if (cab < 0.0) { c = col * (1.05 - 0.012 * (q.y + 30.0)); if (q.y < -44.0) c = vec3(0.82, 0.78, 0.68); vec2 w = q - vec2(-h * 0.77, -34.0); if (length(w) < 5.6) c = length(w) > 4.0 ? vec3(0.92, 0.72, 0.34) : vec3(0.98, 0.86, 0.55); }
    float cut = q.x - h + 11.0 * smoothstep(-20.0, 15.0, q.y); float hull = max(max(-q.y - 23.0 - 5.0 * smoothstep(h - 26.0, h, abs(q.x)), q.y - 15.0), max(cut, -q.x - h + 6.0 * smoothstep(-5.0, 15.0, q.y))); if (hull < 0.0) { c = vec3(0.115, 0.10, 0.095) * (0.9 + 0.3 * noise(vec2(q.x * 0.05, q.y * 1.1))) + 0.10 * smoothstep(-1.6, -0.3, hull) * step(q.y, -10.0); if (q.y > 7.0) c = mix(c, vec3(0.36, 0.13, 0.07), 0.55); float rivet = length(vec2(fract(q.x / 9.0) * 9.0 - 4.5, q.y + 3.5)); c += 0.10 * smoothstep(1.3, 0.5, rivet); } } }
void main() { vec2 p = vUv * uSize; vec3 c = texture(uLand, vUv).rgb; float up = uAt.x, dn = uAt.y, high = uAt.z, low = uAt.w; bool sceneArea = p.y < uLow;
  if (sceneArea) { float lev = p.x < up - 4.0 ? high : p.x < dn - 4.0 ? uLevel : low; bool chamber = p.x >= up - 4.0 && p.x < dn - 4.0; float bed = p.x < up + 6.0 ? 293.0 : 407.0; float amp = uWave * (0.9 + (chamber ? 1.8 * abs(uFlow) : p.x > dn && uFlow > 0.0 ? 1.8 : 0.0)); for (int i = 0; i < ${MOST}; i++) amp += uWave * 1.6 * min(1.0, abs(uKind[i].w) / 60.0) * exp(-pow(abs((p.x - uBoat[i].x) / (uBoat[i].z * 0.8 + 1.0)), 2.0)); float wave = amp * (sin(p.x * 0.16 + uTime * 2.4) * 0.5 + sin(p.x * 0.31 - uTime * 3.3) * 0.32 + sin(p.x * 0.63 + uTime * 5.1) * 0.18); float top = lev + wave;
    // The surface going back to the far wall, with the sky in it.
    float back = lev - 8.0; if (p.y > back && p.y < bed) { float s = noise(vec2(p.x * 0.05 + uTime * 0.25, (p.y - back) * 0.55)); c = mix(vec3(0.36, 0.46, 0.44), vec3(0.86, 0.86, 0.78), 0.30 + 0.55 * s) * mix(0.55, 1.0, smoothstep(high + 60.0, high, lev) * 0.7 + 0.3); if (p.y > top) c = texture(uLand, vUv + vec2(1.5 * sin(p.y * 0.14 + uTime * 1.6) * uWave / uSize.x, 0)).rgb; }
    leaf(c, p, up, 184.0, 293.0, uGate.x); if (uGate.y > 0.5) leaf(c, p, dn, 184.0, 408.0, uGate.y);
    for (int i = 0; i < ${MOST}; i++) if (uBoat[i].z > 0.0) boat(c, p, uBoat[i], uKind[i]);
    vec4 t = texture(uPage, vUv); if (p.y > 150.0) c = c * (1.0 - t.a) + t.rgb;
    if (p.y > top && p.y < bed) { float d = (p.y - top) / 90.0; vec3 tint = mix(vec3(0.24, 0.43, 0.36), vec3(0.055, 0.15, 0.15), clamp(d, 0.0, 1.0)); c = mix(c * vec3(0.72, 0.92, 0.84), tint, clamp(0.40 + 0.38 * d, 0.0, 0.86)); float ray = noise(vec2(p.x * 0.05 + p.y * 0.022 + uTime * 0.12, uTime * 0.2)); c += vec3(0.24, 0.28, 0.17) * max(0.0, ray - 0.45) * exp(-d * 1.6); 
      // White water where the paddles are open.
      float f = 0.0; if (uFlow > 0.0 && p.x > dn - 2.0) { vec2 j = p - vec2(dn, 386); f = smoothstep(36.0, 0.0, abs(j.y + j.x * 0.22) ) * exp(-j.x / 75.0); } if (uFlow < 0.0 && chamber) { vec2 j = p - vec2(up + 6.0, 392); f = smoothstep(34.0, 0.0, abs(j.y + j.x * 0.30)) * exp(-j.x / 80.0); } f *= smoothstep(0.30, 0.75, fbm(vec2(p.x * 0.07 - uTime * 7.0 * 1.0, p.y * 0.12))); c = mix(c, vec3(0.90, 0.96, 0.93), f * 0.85); if (abs(uFlow) > 0.0 && (uFlow > 0.0 ? p.x > dn : chamber)) c = mix(c, vec3(0.92, 0.97, 0.94), 0.55 * smoothstep(9.0, 0.0, p.y - top) * smoothstep(0.42, 0.62, noise(vec2(p.x * 0.17 - uTime * 2.0, p.y * 0.2 + uTime))));
    } c += vec3(0.42, 0.44, 0.38) * smoothstep(1.5, 0.2, abs(p.y - top - 0.4)) * (0.55 + 0.45 * noise(vec2(p.x * 0.11 + uTime, 1.0)));
    if (uGate.y <= 0.5) leaf(c, p, dn, 184.0, 408.0, uGate.y); if (p.y <= 150.0) c = c * (1.0 - t.a) + t.rgb;
  } else { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; c *= mix(0.6, 1.0, smoothstep(0.0, 7.0, p.y - uLow)); }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1); }`;
// #endregion water

// #region run
let stirred = true, clock = 0, first = true; function wake() { stirred = true; scene?.wake(); }
const scene = pageScene(canvas, page, {
  name: 'canal-lock', status: $('status'),
  setup({ sim, W, H, w }) { Object.assign(at, { W, up: W * 0.5, down: W * 0.86, small: W * 0.36 / 2 - 8, big: W * 0.36 - 14 }); page.style.setProperty('--small', `${at.small}px`); page.style.setProperty('--big', `${at.big}px`); const low = page.querySelector('.low').offsetTop, all = [at.up, at.down, at.high, at.low], k = { finish: new SharpFinish(sim, W, H, w, 2), look: sim.program(LOOK), land: sim.target(Math.round(W * 1.8), Math.round(H * 1.8), 'rgba8', 'linear'), low, all }, p = sim.program(LAND); sim.run(p, k.land, { uSize: [W, H], uAt: all, uLow: low }); sim.gl.deleteProgram(p.p); k.free = () => { k.finish.free(); sim.free(k.land); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    if (first) { first = false; if (!reduced.matches) { launch('shared'); launch('exclusive'); } } clock += dt; let left = Math.min(dt, 0.5), busy = false; while (left > 1e-4) { const s = Math.min(1 / 60, left); left -= s; busy = tick(s) || busy; }
    const place = [], kind = [], calm = reduced.matches; for (let i = 0; i < MOST; i++) { const b = boats[i]; if (!b) { place.push(0, 0, 0, 0); kind.push(0, 0, 0, 0); continue; } const y = b.x < at.up - 4 ? at.high : b.x < at.down - 4 ? level : at.low, sink = calm ? 0 : 0.9 * Math.sin(clock * 1.7 + b.hue * 2), tilt = calm ? 0 : 0.006 * Math.sin(clock * 1.2 + b.hue) - 0.00012 * b.v; b.y = b.state === 'in' && phase === 'load' ? at.high : b.state === 'out' ? at.low : y; const L = long(b); b.el.style.transform = `translate(${(b.x - L / 2).toFixed(1)}px, ${(b.y + sink - 46).toFixed(1)}px)`; place.push(b.x, b.y + sink, L, 0); kind.push(b.hue, b.mode === 'shared' ? 0 : 1, tilt, b.v); }
    const list = (a) => ({ size: 4, list: new Float32Array(a) }); k.finish.run(k.look, { uPage: tex, uLand: k.land, uSize: [W, H], uGate: gate, uBoat: list(place), uKind: list(kind), uAt: k.all, uLevel: level, uTime: clock % 1000, uFlow: flow, uLow: k.low, uWave: calm ? 0 : 1 }, { page: tex, from: k.low });
    const more = stirred; stirred = false; return more || busy;
  },
}); for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake()); tell();
// #endregion run
window.__canal = { get frames() { return scene.frames; }, boats, launch, get phase() { return phase; } };

// ---------------------------------------------------------------- live checks
const ask = (name, mode, log, id, signal) => { let done; const kept = new Promise((r) => { done = r; }); const p = navigator.locks.request(name, { mode, signal }, () => { log.push(id); return kept; }); return { p, done }; }, soon = () => new Promise((r) => setTimeout(r, 40));
const tests = [
  { name: 'Two boats can share', expect: 'pass', why: 'Ask twice for a shared lock and see that both have it at once', run: async () => { const log = [], n = `check-${Math.random()}`, a = ask(n, 'shared', log, 'first'), b = ask(n, 'shared', log, 'second'); await soon(); const got = log.join(' and '); a.done(); b.done(); await Promise.all([a.p, b.p]); return need(got === 'first and second', `Holding it together: ${got}.`); } },
  { name: 'A barge waits until it’s empty', expect: 'pass', why: 'Ask for it alone while two others share it, and let them go one at a time', run: async () => { const log = [], n = `check-${Math.random()}`, a = ask(n, 'shared', log, 'a'), b = ask(n, 'shared', log, 'b'), c = ask(n, 'exclusive', log, 'barge'); await soon(); a.done(); await soon(); const early = log.includes('barge'); b.done(); await soon(); const then = log.includes('barge'); c.done(); await c.p; return need(!early && then, 'It got the lock after both had gone, and not after one.'); } },
  { name: 'Nobody jumps the queue', expect: 'pass', why: 'Put a sharer behind a waiting barge and see who goes first', run: async () => { const log = [], n = `check-${Math.random()}`, a = ask(n, 'shared', log, 'boat'), b = ask(n, 'exclusive', log, 'barge'), c = ask(n, 'shared', log, 'late boat'); await soon(); a.done(); await soon(); b.done(); await soon(); c.done(); await c.p; return need(log.join() === 'boat,barge,late boat', log.join(', then ')); } },
  { name: 'A waiting boat can turn back', expect: 'pass', why: 'Abort a request that’s still waiting', run: async () => { const log = [], n = `check-${Math.random()}`, stop = new AbortController(), a = ask(n, 'exclusive', log, 'barge'), b = ask(n, 'exclusive', log, 'other', stop.signal); const end = b.p.catch((e) => e.name); await soon(); stop.abort(); const why = await end; a.done(); return need(why === 'AbortError' && log.length === 1, `It ended with ${why} and never had the lock.`); } },
];
runTests($('tests'), supported ? tests : []);
