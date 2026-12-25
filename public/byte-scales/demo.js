// Brass scales that weigh text and files in bytes. The cards are buttons you can drag, and the pans are where you drop them.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('scales'), page = $('page'), pans = [$('left'), $('right')], picker = $('file'), says = $('says'), sums = [$('sum-left'), $('sum-right')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PIVOT = 66, DROP = 238, MOST = 0.42, OWN = 4;

// #region weigh
/** What a string weighs in UTF-8, which is what it'd take up in a file. */
export const bytes = (text) => new Blob([text]).size;
export const short = (n) => n < 1000 ? `${n}` : n < 1e6 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}k` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)}M` : `${(n / 1e9).toFixed(1)}G`;
const weight = new Map(), home = new Map();
for (const b of page.querySelectorAll('.slot button')) { weight.set(b, bytes(b.dataset.text)); home.set(b, b.parentElement); }
const load = [0, 0];
function weigh() {
  for (const i of [0, 1]) { load[i] = [...pans[i].children].reduce((n, b) => n + (b.dataset.flying ? 0 : weight.get(b)), 0); sums[i].textContent = short(load[i]); sums[i].title = `${load[i]} bytes`; }
  const [l, r] = load, d = Math.abs(l - r), text = !l && !r ? 'Empty' : l === r ? 'Level' : `${l > r ? 'Left' : 'Right'} by ${short(d)}`; if (says.textContent !== text) says.textContent = text;
  goal = tilt(l, r); if (l && l === r) pleased = true; wake();
}
/** How far the beam leans. It goes by the share of the weight, so 1 against 4 shows as well as 1 MB against 4 MB. */
export const tilt = (l, r) => l + r ? Math.max(-1, Math.min(1, (r - l) / (l + r) * 1.4)) * MOST : 0;
// #endregion weigh

// #region drag
let carried = null, hot = -1;
/** Everything that was dropped, as a list of names and sizes. A file's never opened, because the browser already knows how big it is. */
export function read(data) { if (data.files.length) return [...data.files].map((f) => ({ name: f.name, size: f.size })); const text = data.getData('text/uri-list') || data.getData('text/plain'); return text ? [{ name: text.trim() || '(space)', size: bytes(text) }] : []; }
const side = (e) => { const r = canvas.getBoundingClientRect(); return e.clientY - r.top > shelfTop() ? 2 : e.clientX - r.left < r.width / 2 ? 0 : 1; };
const heat = (to) => { if (to !== hot) { hot = to; wake(); } };
page.addEventListener('dragstart', (e) => { const b = e.target.closest?.('.card'); if (!b) return; carried = b; e.dataTransfer.setData('text/plain', b.dataset.text); e.dataTransfer.effectAllowed = 'copyMove'; });
page.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = carried ? 'move' : 'copy'; heat(side(e)); });
page.addEventListener('dragleave', (e) => { if (!page.contains(e.relatedTarget)) heat(-1); });
page.addEventListener('dragend', () => { carried = null; heat(-1); });
page.addEventListener('drop', (e) => { e.preventDefault(); const to = side(e); heat(-1); if (carried) { put(carried, to, true); carried = null; } else for (const it of read(e.dataTransfer)) own(it, to === 2 ? lighter() : to); });
// #endregion drag

// #region cards
const lighter = () => load[1] < load[0] ? 1 : 0, at = (b) => pans.indexOf(b.parentElement);
/** Put a card in a pan (0 or 1) or back on the shelf (2). It only weighs something once it's landed. */
function put(card, to, dropped = false) {
  const where = to === 2 ? home.get(card) : pans[to]; if (!where) return card.remove(), weigh(); if (where === card.parentElement) return;
  const a = card.getBoundingClientRect(), had = document.activeElement === card; card.getAnimations().forEach((k) => k.cancel()); if (card.isConnected && where.moveBefore) where.moveBefore(card, null); else { where.append(card); if (had) card.focus({ preventScroll: true }); }
  const b = card.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top; listen(); if (reduced.matches) { delete card.dataset.flying; return weigh(); }
  card.dataset.flying = '1'; weigh(); const fly = card.animate(dropped || !a.width ? [{ translate: '0 -34px', easing: 'ease-in' }, { translate: '0 0' }] : [{ translate: `${x}px ${y}px`, easing: 'cubic-bezier(.3,.1,.6,1)' }, { translate: `${x * 0.45}px ${Math.min(y, 0) - 46}px`, easing: 'ease-in' }, { translate: '0 0' }], { duration: dropped ? 130 : 420 }); fly.onfinish = () => { delete card.dataset.flying; land(to, weight.get(card)); weigh(); };
}
/** A card for something of yours. There's room for four, so a fifth pushes the oldest off. */
function own({ name, size }, to) { const mine = [...page.querySelectorAll('.card.own')]; if (mine.length >= OWN) mine[0].remove(); const b = document.createElement('button'); b.type = 'button'; b.className = 'card own'; b.draggable = true; b.dataset.text = name; b.textContent = name.length > 24 ? `${name.slice(0, 14)}\u2026${name.slice(-8)}` : name; b.setAttribute('aria-label', `${name.slice(0, 80)}, ${size} bytes`); weight.set(b, size); put(b, to, true); }
page.addEventListener('click', (e) => { const b = e.target.closest('.card'); if (b) put(b, at(b) === 0 ? 1 : at(b) === 1 ? (home.has(b) ? 2 : 0) : 0); });
$('clear').addEventListener('click', () => { for (const b of page.querySelectorAll('.pan .card')) put(b, 2); });
picker.addEventListener('change', () => { for (const f of picker.files) own({ name: f.name, size: f.size }, lighter()); picker.value = ''; }); page.addEventListener('submit', (e) => e.preventDefault());
// #endregion cards

// #region sound
let audio = null; function listen() { if (!audio && navigator.userActivation?.hasBeenActive && window.AudioContext) audio = new AudioContext(); if (audio?.state === 'suspended') audio.resume(); }
function ring(notes, loud, long) { if (audio?.state !== 'running') return; const t = audio.currentTime; for (const [i, f] of notes.entries()) { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(loud / (i + 1), t); g.gain.exponentialRampToValueAtTime(1e-4, t + long / (1 + i * 0.6)); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + long); } }
const land = (to, w) => { if (to < 2) { ring([620, 1490, 2710, 4100].map((f) => f * (1.25 - Math.min(0.6, Math.log10(w + 1) * 0.09))), 0.06, 0.5); shake[to] += (to ? 1 : -1) * 0.5; } };
// #endregion sound

// #region swing
/** One step of the beam: a spring towards where it should lean, and a stop at each end that it bounces off. */
export function swing(s, goal, dt) { s.v += ((goal - s.a) * 26 - s.v * 1.9) * dt; s.a += s.v * dt; if (Math.abs(s.a) > MOST + 0.02) { s.a = Math.sign(s.a) * (MOST + 0.02); s.hit = Math.abs(s.v); s.v *= -0.35; } }
const beam = { a: 0, v: 0, hit: 0 }, hang = [0, 0], shake = [0, 0]; let goal = 0, pleased = false, glow = 0, warm = [0, 0], stirred = true;
const wake = () => { stirred = true; scene?.wake(); };
// #endregion swing

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec2 spin(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, -p.x * s + p.y * c); }
float rod(vec2 p, vec2 a, vec2 b, out float k) { vec2 d = b - a; k = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return length(p - a - d * k); }`;

// #region brass
const LOOK = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize, uPiv, uSway, uHot; uniform vec4 uEnds; uniform float uArm, uAng, uDrop, uWide, uGlow; uniform vec4 uBase;
// Polished brass, by which way it faces: a dark floor, a warm room and one window.
vec3 brass(vec2 n) { float z = sqrt(max(0.0, 1.0 - dot(n, n))), up = -n.y * 0.70 - n.x * 0.62; vec3 c = mix(vec3(0.050, 0.018, 0.004), vec3(0.66, 0.37, 0.085), smoothstep(-0.60, 0.60, up)); c = mix(c, vec3(0.30, 0.12, 0.03), 0.65 * smoothstep(0.26, 0.0, abs(up + 0.02)) * (1.0 - 0.5 * z)); c += vec3(0.55, 0.20, 0.06) * 0.45 * smoothstep(-0.45, -0.85, up); return c + vec3(1.0, 0.86, 0.56) * (1.05 * smoothstep(0.42, 0.62, up) * smoothstep(0.92, 0.70, up) + 0.07 * z); }
vec3 marble(vec2 p) { float n = noise(p * 0.03) * 2.0 + noise(p * 0.085) + 0.4 * noise(p * 0.3), v = abs(fract(n * 0.9 + p.x * 0.004) - 0.5), w = abs(fract(n * 1.7 - p.y * 0.012) - 0.5); return mix(vec3(0.020, 0.050, 0.042), vec3(0.055, 0.125, 0.100), noise(p * 0.05)) + vec3(0.50, 0.58, 0.50) * (0.6 * smoothstep(0.045, 0.0, v) * noise(p * 0.07 + 9.0) + 0.22 * smoothstep(0.03, 0.0, w)); }
vec3 wood(vec2 p) { float g = noise(vec2(p.x * 0.012 + noise(p * vec2(0.01, 0.05)), p.y * 0.16)), f = noise(vec2(p.x * 0.05, p.y * 1.4)); return mix(vec3(0.085, 0.030, 0.014), vec3(0.270, 0.105, 0.045), g * 0.7 + f * 0.3); }
void over(inout vec3 c, vec3 s, float d) { c = mix(c, s, smoothstep(0.7, -0.5, d)); }
void main() {
  vec2 p = vUv * uSize; float W = uSize.x, cx = p.x - uPiv.x, k; vec4 t = texture(uPage, vUv);
  // The wall: plum, with a lamp on it from the left.
  float lamp = length((p - vec2(W * 0.30, 70.0)) / vec2(W * 0.95, 430.0)); vec3 c = mix(vec3(0.205, 0.075, 0.095), vec3(0.030, 0.010, 0.020), smoothstep(0.0, 1.0, lamp)); vec2 d2 = p / 26.0; float dam = smoothstep(0.10, 0.0, abs(fract(d2.x + d2.y) - 0.5)) + smoothstep(0.10, 0.0, abs(fract(d2.x - d2.y) - 0.5)); c *= 1.0 + 0.10 * dam;
  if (p.y < uBase.x + 30.0) {
    // Soft shadows on the wall, a little down and to the right.
    vec2 s = p - vec2(13, 17); vec2 l = spin(s - uPiv, uAng); float sh = smoothstep(16.0, -4.0, abs(l.y) - 7.0) * smoothstep(uArm + 14.0, uArm - 6.0, abs(l.x)) + smoothstep(18.0, 0.0, abs(s.x - uPiv.x)) * step(uPiv.y, s.y); for (int i = 0; i < 2; i++) { vec2 e = i == 0 ? uEnds.xy : uEnds.zw, q = spin(s - e, i == 0 ? uSway.x : uSway.y) - vec2(0, uDrop); sh += smoothstep(1.35, 0.72, length(q / vec2(uWide * 0.5, 23.0))) + 0.35 * smoothstep(6.0, 0.0, abs(abs(q.x) - uWide * 0.5 * clamp(q.y / uDrop + 1.0, 0.0, 1.0))) * step(q.y, 0.0) * step(-uDrop, q.y); } c *= 1.0 - 0.55 * min(1.0, sh);
  }
  if (p.y > uBase.x) {
    // The marble plinth, and then the shelf.
    if (p.y < uBase.y) { float in_ = 14.0 - 6.0 * step(uBase.x + 12.0, p.y), e = max(uPiv.x - in_ - abs(cx), 0.0); if (abs(cx) < uPiv.x - in_) { c = marble(p) * (0.9 + 0.35 * smoothstep(W * 0.6, 0.0, length(p - vec2(W * 0.3, uBase.x)))); float y = p.y - uBase.x; c += 0.16 * smoothstep(2.2, 0.0, abs(y - 1.2)) + 0.12 * smoothstep(1.6, 0.0, abs(y - 13.6)); c *= 1.0 - 0.45 * smoothstep(5.0, 0.0, 12.0 - y) * step(y, 12.0); c *= 1.0 - 0.4 * smoothstep(4.0, 0.0, e); c *= 1.0 - 0.6 * smoothstep(46.0, 8.0, abs(cx)) * smoothstep(12.0, 0.0, y); } }
    else { float y = p.y - uBase.y, row = min(floor(y / uBase.z), uBase.w), f = y - row * uBase.z; c = wood(p) * 0.55; if (row < uBase.w) { float slab = uBase.z - 11.0; if (f > slab) { c = wood(p + row * 90.0) * 1.7; c += vec3(1.0, 0.7, 0.4) * 0.16 * smoothstep(1.6, 0.0, abs(f - slab - 1.0)); c *= 1.0 - 0.5 * smoothstep(3.0, 0.0, uBase.z - f); } else c *= 0.40 + 0.75 * smoothstep(0.0, slab, f); } else c = wood(p + 300.0) * 1.35; c *= 1.0 - 0.4 * smoothstep(12.0, 0.0, min(p.x, W - p.x)); }
  }
  // The column, turned on a lathe.
  float y = p.y - uPiv.y, tall = uBase.x - uPiv.y; if (y > -26.0 && y < tall) { float u = y / tall, r = 5.0 + 3.5 * u; r += 7.0 * exp(-pow(abs(u - 0.52) / 0.045, 2.0)) + 3.0 * exp(-pow(abs(u - 0.60) / 0.02, 2.0)) + 3.0 * exp(-pow(abs(u - 0.44) / 0.02, 2.0)) + 26.0 * smoothstep(0.86, 1.0, u) * smoothstep(0.80, 1.0, u) + 3.5 * exp(-pow(abs(u - 0.87) / 0.012, 2.0)); if (y < 0.0) r = 5.0 * sqrt(clamp((y + 26.0) / 8.0, 0.0, 1.0)) + 2.5 * exp(-pow(abs(y + 15.0) / 5.0, 2.0)); over(c, brass(vec2(cx / r * 0.98, -0.15)), abs(cx) - r); }
  // The dial that the needle points at.
  { vec2 q = p - uPiv; float a = atan(q.x, q.y), r = length(q), dial = max(abs(r - 92.0) - 11.0, (abs(a) - 0.52) * r); if (dial < 1.0) { vec3 s = vec3(0.88, 0.80, 0.62) * (0.80 + 0.2 * noise(p * 0.25)); float n = a / 0.07, tick = abs(fract(n + 0.5) - 0.5) * 0.07 * r, big = step(abs(mod(floor(n + 0.5), 3.0)), 0.1); s = mix(s, vec3(0.10, 0.05, 0.03), smoothstep(1.1, 0.4, tick) * step(r, 93.0 + 5.0 * big) * step(85.0, r) * step(abs(n), 6.3)); s = mix(s, brass(vec2(0.0, sign(r - 92.0) * -0.6)), smoothstep(-2.6, -1.8, dial)); s = mix(s, vec3(1.0, 0.86, 0.45), 0.6 * uGlow); over(c, s, dial); } }
  // The chains, the backs of the pans, and then whatever's in them.
  for (int i = 0; i < 2; i++) { vec2 e = i == 0 ? uEnds.xy : uEnds.zw, q = spin(p - e, i == 0 ? uSway.x : uSway.y); float a = uWide * 0.5; if (abs(q.x) > a + 12.0 || q.y < -8.0) continue; vec2 o = q - vec2(0, uDrop); float bowl = length(o / vec2(a, 11.0)); if (bowl < 1.02) { over(c, brass(vec2(-o.x / a * 0.8, -o.y / 11.0 * 0.55)) * 0.55, (bowl - 1.0) * 11.0); } for (int j = -1; j < 2; j++) { vec2 to = vec2(float(j) * (a - 5.0), j == 0 ? uDrop - 9.0 : uDrop); float d = rod(q, vec2(0, 6), to, k), link = k * length(to) / 3.6, w = 1.0 + 0.75 * abs(cos(link * 3.14159)); if (d < w + 1.0) over(c, brass(vec2(d / 2.0 * sign(q.x), -0.4)) * (j == 0 ? 0.5 : 1.0) * (0.65 + 0.5 * abs(cos(link * 3.14159))), d - w); } }
  c = sqrt(max(c, 0.0)); c = c * (1.0 - t.a) + t.rgb; c *= c;
  for (int i = 0; i < 2; i++) { vec2 e = i == 0 ? uEnds.xy : uEnds.zw, q = spin(p - e, i == 0 ? uSway.x : uSway.y), o = q - vec2(0, uDrop); float a = uWide * 0.5, h = i == 0 ? uHot.x : uHot.y; if (abs(o.x) > a + 14.0 || o.y < -14.0 || o.y > 50.0) continue; float rx = o.x / a, edge = 11.0 * sqrt(max(0.0, 1.0 - rx * rx)), deep = 11.0 + 19.0 * pow(max(0.0, 1.0 - rx * rx), 0.55); if (o.y > 0.0 && abs(rx) < 1.0) { float m = (o.y - edge) / max(deep - edge, 0.01); vec3 s = brass(vec2(rx * 0.85, mix(-0.62, 0.72, clamp(m, 0.0, 1.0)))); s += vec3(1.0, 0.75, 0.35) * 0.25 * h; float in_ = max(edge - o.y, o.y - deep); if (m > -0.2) over(c, s, in_); } float rim = abs(length(o / vec2(a, 11.0)) - 1.0) * mix(11.0, a, abs(rx) * abs(rx)) * 0.9 - 1.7; if (o.y > -2.0 || t.a < 0.5) over(c, brass(vec2(rx * 0.3, -0.72)) + vec3(1.0, 0.7, 0.3) * 0.5 * h, rim); }
  // The beam goes in front, with its needle.
  { vec2 l = spin(p - uPiv, uAng); float x = abs(l.x) / uArm, half_ = mix(11.0, 4.2, smoothstep(0.0, 1.0, x)), mid = -5.0 * x * x + 5.0 * x, d = max(abs(l.y - mid) - half_, abs(l.x) - uArm); float hole = max(abs(l.y - mid) - half_ + 4.6, max(26.0 - abs(l.x), abs(l.x) - uArm * 0.74)); d = max(d, -hole); float ny = (l.y - mid) / half_; vec3 s = brass(spin(vec2(l.x / uArm * 0.2, ny * 0.85), -uAng)); over(c, s, d); for (int i = -1; i < 2; i += 2) { vec2 b = l - vec2(float(i) * uArm, 0); float r = length(b); over(c, brass(b / 8.5), r - 8.0); over(c, vec3(0.06, 0.02, 0.01), r - 2.2); }
    vec2 n = l - vec2(0, 14); float w = mix(3.4, 0.6, clamp(n.y / 84.0, 0.0, 1.0)); if (n.y > 0.0 && n.y < 84.0) { c *= 1.0 - 0.35 * smoothstep(4.0, 0.0, abs(n.x - 3.0) - w); over(c, brass(vec2(n.x / w * 0.8, -0.2)) * 0.9, abs(n.x) - w); } float r = length(l); over(c, brass(l / 18.0), r - 17.0); over(c, brass(-l / 15.0) * 0.8, abs(r - 11.5) - 1.0); over(c, brass(l / 7.0), r - 5.5); c += vec3(1.0, 0.75, 0.35) * uGlow * 0.55 * exp(-max(r - 14.0, 0.0) / 26.0); }
  c = sqrt(max(c, 0.0)); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion brass

// #region run
const shelfTop = () => page.querySelector('.shelf').offsetTop;
const scene = pageScene(canvas, page, {
  name: 'byte-scales', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), look: sim.program(LOOK) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ kit: k, page: tex, dt, W, H }) {
    const arm = W * 0.25 + 2, was = beam.a; beam.hit = 0;
    if (reduced.matches) { beam.a = goal; beam.v = 0; hang.fill(0); shake.fill(0); } else for (let left = Math.min(dt, 0.1); left > 0; left -= 0.004) { const s = Math.min(left, 0.004), v = beam.v; swing(beam, goal, s); for (const i of [0, 1]) { shake[i] += ((beam.v - v) * -0.10 - hang[i] * 34 * s - shake[i] * 1.6 * s); hang[i] += shake[i] * s; } }
    if (beam.hit > 0.5) { ring([310, 742, 1630], Math.min(0.12, beam.hit * 0.03), 0.7); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12); }
    let busy = Math.abs(beam.v) > 0.004 || Math.abs(beam.a - goal) > 0.0008 || Math.abs(hang[0]) + Math.abs(hang[1]) > 0.0015 || Math.abs(shake[0]) + Math.abs(shake[1]) > 0.01; if (!busy) { beam.a = goal; beam.v = 0; hang.fill(0); shake.fill(0); if (pleased && goal === 0) { pleased = false; glow = 1; ring([1318, 1976, 2637], 0.07, 1.6); } }
    glow = glow < 0.01 ? 0 : glow * Math.exp(-dt * 1.1); for (const i of [0, 1]) { const to = hot === i ? 1 : 0; warm[i] += (to - warm[i]) * (1 - Math.exp(-dt * 12)); if (Math.abs(to - warm[i]) < 0.01) warm[i] = to; else busy = true; }
    // The pans' own cards move with them, so what you press is always where you see it.
    const c = Math.cos(beam.a) * arm, s = Math.sin(beam.a) * arm, ends = [W / 2 - c, PIVOT - s, W / 2 + c, PIVOT + s]; for (const i of [0, 1]) { const dx = ends[i * 2] - (W / 2 + (i ? arm : -arm)), dy = ends[i * 2 + 1] - PIVOT, to = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${hang[i].toFixed(4)}rad)`; if (pans[i].style.transform !== to) pans[i].style.transform = to; }
    const shelf = page.querySelector('.shelf'); k.finish.run(k.look, { uPage: tex, uSize: [W, H], uPiv: [W / 2, PIVOT], uArm: arm, uAng: beam.a, uEnds: ends, uSway: hang, uDrop: DROP, uWide: W / 2 - 22, uHot: warm, uGlow: glow, uBase: [page.querySelector('.plinth').offsetTop, shelf.offsetTop, shelf.offsetHeight / 2, 2] }, { page: tex, from: H + 1 });
    const more = stirred || busy || glow > 0 || beam.a !== was; stirred = false; return more;
  },
});
for (const t of ['focusin', 'focusout']) page.addEventListener(t, wake); weigh();
// #endregion run
window.__scales = { get frames() { return scene.frames; }, beam, hang, load, get goal() { return goal; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The cards weigh what they should', expect: 'pass', why: 'Measure the six cards in UTF-8 bytes', run: async () => { const w = [...home.keys()].map((b) => weight.get(b)); return need(w.join() === '1,4,4,3,25,28', `${w.join(', ')} bytes.`); } },
  { name: 'It reads what you drop', expect: 'pass', why: 'Make a DataTransfer with a link in it and another with a 5,000 byte file, and read both with the page\'s own code', run: async () => { const a = new DataTransfer(), b = new DataTransfer(); a.setData('text/uri-list', 'https://example.com/'); b.items.add(new File([new Uint8Array(5000)], 'five.bin')); const l = read(a), f = read(b); return need(l[0].size === 20 && f[0].size === 5000 && f[0].name === 'five.bin', `The link's ${l[0].size} bytes and the file's ${f[0].size}.`); } },
  { name: 'The beam ends up where it should', expect: 'pass', why: 'Swing a beam for ten seconds with 3 bytes on the left and 4 on the right, and then for ten more with 4 on each', run: async () => { const s = { a: 0, v: 0, hit: 0 }, run = (g) => { for (let i = 0; i < 2500; i++) swing(s, g, 0.004); return s.a; }, g = tilt(3, 4), x = run(g), y = run(tilt(4, 4)); return need(g > 0 && Math.abs(x - g) < 1e-3 && Math.abs(y) < 1e-3, `It leans ${(x * 57.3).toFixed(1)} degrees and then ${Math.abs(y * 57.3).toFixed(1)}.`); } },
];
runTests($('tests'), supported ? tests : []);
