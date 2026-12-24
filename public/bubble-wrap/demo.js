// A sheet of bubble wrap over a poster. The poster's live text, and every bubble is a lens until it's popped.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wrap'), page = $('page'), words = $('words'), size = $('size'), fresh = $('fresh');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 488, ACROSS = 24, DOWN = 34;      // where the controls start, and room for this many bubbles

// #region bubbles
/** Where the middle of a bubble is. Every other row's half a bubble along. */
export const middle = (c, r, gap) => [(c + (r & 1 ? 0.5 : 0)) * gap, r * gap * 0.866];
/** Which bubble a place is nearest to. */
export function nearest(x, y, gap) { let best = null, far = 1e9; const r0 = Math.round(y / (gap * 0.866)); for (let r = r0 - 1; r <= r0 + 1; r++) { const c = Math.round(x / gap - (r & 1 ? 0.5 : 0)), [mx, my] = middle(c, r, gap), d = Math.hypot(x - mx, y - my); if (d < far) { far = d; best = { c, r, d }; } } return best; }
const air = new Float32Array(ACROSS * DOWN).fill(1), to = new Float32Array(ACROSS * DOWN).fill(1), delay = new Float32Array(ACROSS * DOWN), dent = new Float32Array(ACROSS * DOWN); let gap = 28;
const inside = (c, r) => c >= 0 && r >= 0 && c < ACROSS && r < DOWN && middle(c, r, gap)[0] < canvas.clientWidth + gap * 0.3 && middle(c, r, gap)[1] < BASE - gap * 0.35 && r > 0;
const count = () => { let all = 0, gone = 0; for (let r = 0; r < DOWN; r++) for (let c = 0; c < ACROSS; c++) if (inside(c, r)) { all++; if (!to[r * ACROSS + c]) gone++; } return { all, gone }; };
// #endregion bubbles

// #region sheet
const SHEET = `
uniform sampler2D uPage, uAir; uniform vec2 uSize; uniform float uGap, uBend; uniform vec3 uCaret;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// The poster under it: a sun, some rays, and the words.
vec3 poster(vec2 p) {
  vec2 q = p - vec2(uSize.x * 0.5, 262.0); float l = length(q), a = atan(q.y, q.x), ray = smoothstep(-0.05, 0.05, sin(a * 14.0)); vec3 c = mix(vec3(0.99, 0.33, 0.36), vec3(1.0, 0.44, 0.40), ray); c = mix(c, mix(vec3(1.0, 0.74, 0.22), vec3(1.0, 0.60, 0.20), clamp(q.y / 340.0 + 0.5, 0.0, 1.0)), smoothstep(172.0, 170.0, l));
  float soft = p.y < ${BASE}.0 ? texture(uPage, (p - vec2(4.0, 5.0)) / uSize).a : 0.0, ink = p.y < ${BASE}.0 ? texture(uPage, p / uSize).a : 0.0; if (uCaret.z > 0.0) { vec2 k = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.8, uCaret.z * 0.5); ink = max(ink, smoothstep(0.8, 0.0, length(max(k, 0.0)))); } c = mix(c, vec3(0.42, 0.06, 0.24), soft * 0.9); return mix(c, vec3(0.13, 0.10, 0.40), ink);
}
// The room that shines on the plastic: a window with four panes, and a long light on the other side.
vec3 room(vec3 n) { vec2 s = n.xy / (n.z + 0.35); vec2 w = (s - vec2(-0.62, -0.72)) / vec2(0.30, 0.36); float pane = smoothstep(1.0, 0.88, max(abs(w.x), abs(w.y))) * smoothstep(0.05, 0.12, abs(w.x)) * smoothstep(0.05, 0.11, abs(w.y)); float bar = smoothstep(0.10, 0.03, abs(s.x * 0.55 + s.y - 1.02)) * smoothstep(0.9, 0.4, abs(s.x - 0.5)); return vec3(1.0, 0.99, 0.96) * pane * 0.95 + vec3(0.75, 0.88, 1.0) * bar * 0.40; }
void main() {
  vec2 p = vUv * uSize; float best = 1e9, row = p.y / (uGap * 0.866); ivec2 at = ivec2(0); vec2 q = vec2(0);
  for (int k = 0; k < 2; k++) { float r = floor(row) + float(k), o = mod(r, 2.0) * 0.5, c = floor(p.x / uGap - o + 0.5); vec2 d = p - vec2((c + o) * uGap, r * uGap * 0.866); if (dot(d, d) < best) { best = dot(d, d); q = d; at = ivec2(c, r); } }
  bool on = at.x >= 0 && at.y > 0 && at.x < ${ACROSS} && float(at.y) * uGap * 0.866 < ${BASE}.0 - uGap * 0.35; vec4 s = texelFetch(uAir, clamp(at, ivec2(0), ivec2(${ACROSS - 1}, ${DOWN - 1})), 0); float full = on ? s.r : 0.0, press = on ? s.g : 0.0, seed = hash(vec2(at) + 3.0), R = uGap * 0.445, l = length(q) / R;
  // The flat bit between the bubbles isn't quite flat.
  vec2 e = vec2(0.8, 0); float w0 = noise(p * 0.045), s0 = noise(p * 0.12 + 9.0); vec2 slope = vec2(noise((p + e) * 0.045) - w0, noise((p + e.yx) * 0.045) - w0) * 1.7 + vec2(noise((p + e) * 0.12 + 9.0) - s0, noise((p + e.yx) * 0.12 + 9.0) - s0) * 0.55; float shade = 1.0; vec2 look = p + slope * 5.0; vec3 n; float edge = 0.0, foam = 0.0;
  if (on && l < 1.12) {
    vec2 u = l > 0.001 ? q / (l * R) : vec2(0); float in1 = smoothstep(1.0, 0.94, l);
    // Full of air: steep at the side and nearly flat on top. A finger pushes a dent in it.
    float side = pow(clamp(l, 0.0, 1.0), 3.2) * 1.55 + 0.20 * l - press * 1.5 * l * (1.0 - l); vec2 dome = u * side * in1;
    // Popped: the skin's lying down in creases that run in from the edge.
    float a = atan(q.y, q.x), many = 5.0 + floor(seed * 4.0), crease = sin(a * many + seed * 40.0 + 3.0 * noise(q * 0.35 + seed * 30.0)), fold = noise(q * 0.42 + seed * 60.0); vec2 flat1 = (u.yx * vec2(-1, 1) * crease * 0.75 * smoothstep(0.05, 0.55, l) + u * (0.55 * smoothstep(0.62, 0.95, l) - 0.55 * smoothstep(0.75, 0.35, l) * (fold - 0.3)) + (vec2(noise(q * 0.8 + seed * 9.0), noise(q * 0.8 + 50.0 + seed * 9.0)) - 0.5) * 1.1) * in1;
    slope += mix(flat1, dome, full); look = p - mix(flat1 * 2.4, q * (0.34 + 0.10 * l * l) * uBend + u * press * 2.0, full) * in1; edge = smoothstep(0.80, 0.98, l) * smoothstep(1.10, 1.0, l); shade *= 1.0 - full * 0.26 * smoothstep(0.5, 1.0, l) * smoothstep(-0.5, 0.9, dot(u, vec2(0.6, 0.8))) * in1; foam = (1.0 - full) * in1 * smoothstep(0.70, 0.95, abs(crease) * fold * 1.7);
  }
  // Each bubble leaves a soft shadow on the poster, down and to the right.
  vec2 t = q - vec2(3.0, 4.5); shade *= 1.0 - 0.30 * full * smoothstep(1.35, 0.85, length(t) / R) * smoothstep(0.90, 1.05, l); n = normalize(vec3(-slope, 1.0)); n.xy = -n.xy; vec3 c = poster(look) * shade; float rim = (1.0 - n.z) * (1.0 - n.z); c = mix(c, vec3(0.97, 0.98, 1.0), 0.055 + 0.30 * rim + 0.16 * edge + 0.28 * foam); vec3 shine = room(n); c += shine * mix(0.55, 1.0, full); c += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, normalize(vec3(0.62, 0.70, 0.55))), 0.0), 26.0) * 0.42 * full;
  if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.40 * texture(uPage, (p - vec2(2.0, 5.0)) / uSize).a; c = c / (1.0 + max(c - 0.85, 0.0) * 0.6); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion sheet

// #region run
let stirred = true, first = true;
const say = () => { const { all, gone } = count(); $('status').textContent = tooLong ? 'That\'s more words than fit on the poster, so the end is hidden.' : gone ? (gone === all ? `That's all ${all} of them. You can have a new sheet.` : `${gone} popped, ${all - gone} to go.`) : ''; }; let tooLong = false;
const scene = pageScene(canvas, page, {
  name: 'bubble-wrap', status: $('status'), onPlain: () => { fresh.hidden = true; },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), air: sim.target(ACROSS, DOWN, 'rgba8', 'nearest'), sheet: sim.program(SHEET) }; k.free = () => { k.finish.free(); sim.free(k.air); sim.gl.deleteProgram(k.sheet.p); }; first = true; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches; let busy = 0; const data = new Uint8Array(ACROSS * DOWN * 4);
    for (let i = 0; i < air.length; i++) { if (delay[i] > 0) { delay[i] -= dt; busy++; if (delay[i] <= 0) to[i] = 1; } const d = to[i] - air[i]; if (d) { air[i] = still || Math.abs(d) < 0.01 ? to[i] : air[i] + d * (1 - Math.exp(-dt * (d < 0 ? 38 : 9))); busy++; } const want = held.has(i) && to[i] ? 1 : 0, b = want - dent[i]; if (b) { dent[i] = Math.abs(b) < 0.02 ? want : dent[i] + b * (1 - Math.exp(-dt * 30)); busy++; } data[i * 4] = air[i] * 255; data[i * 4 + 1] = dent[i] * 255; }
    const gl = sim.gl; gl.bindTexture(gl.TEXTURE_2D, k.air.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ACROSS, DOWN, gl.RGBA, gl.UNSIGNED_BYTE, data);
    k.finish.run(k.sheet, { uPage: tex, uAir: k.air, uSize: [W, H], uGap: gap, uBend: Math.min(1, Math.max(0.3, parseFloat(getComputedStyle(words).fontSize) / 110 - 0.1)), uCaret: caretBox(canvas, words) }, { page: tex, from: BASE + 2 }); const again = busy > 0 || stirred; stirred = false; return again;
  },
});
// #endregion run

// #region hand
const wake = () => { stirred = true; scene.wake(); }, held = new Map(), fingers = new Map(); let sound = null;
/** A pop: a very short burst of noise, a bit different each time. A phone won't make a sound or shake until your first touch has ended. */
function pop() {
  if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(9); if (!sound) { try { sound = new AudioContext(); } catch { return; } } if (sound.state !== 'running') { sound.resume().catch(() => {}); return; } const t = sound.currentTime, n = Math.floor(sound.sampleRate * 0.05), buffer = sound.createBuffer(1, n, sound.sampleRate), d = buffer.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 9);
  const from = new AudioBufferSourceNode(sound, { buffer }), tone = new BiquadFilterNode(sound, { type: 'bandpass', frequency: 700 + Math.random() * 900 + (34 - gap) * 40, Q: 1.6 }), loud = new GainNode(sound, { gain: 0.55 }); from.connect(tone).connect(loud).connect(sound.destination); from.start(t);
}
const press = (id, x, y) => { const b = nearest(x, y, gap); for (const [i, who] of held) if (who === id) held.delete(i); if (!b || b.d > gap * 0.47 || !inside(b.c, b.r)) return; const i = b.r * ACROSS + b.c; if (to[i] && !delay[i]) { held.set(i, id); return i; } };
const burst = (i) => { if (i === undefined || !to[i]) return; to[i] = 0; held.delete(i); pop(); say(); wake(); };
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
// It gives a bit under your finger first, and pops a moment later. Dragging pops whatever you go over.
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words && e.target === words) return; const p = at(e), i = press(e.pointerId, ...p); fingers.set(e.pointerId, p); if (i !== undefined) { wake(); setTimeout(() => burst(i), reduced.matches ? 0 : 70); } });
addEventListener('pointermove', (e) => { const was = fingers.get(e.pointerId); if (!was) return; const p = at(e), l = Math.hypot(p[0] - was[0], p[1] - was[1]), n = Math.max(1, Math.ceil(l / 6)); for (let k = 1; k <= n; k++) burst(press(e.pointerId, was[0] + (p[0] - was[0]) * k / n, was[1] + (p[1] - was[1]) * k / n)); fingers.set(e.pointerId, p); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { if (sound?.state === 'suspended') sound.resume().catch(() => {}); fingers.delete(e.pointerId); for (const [i, who] of held) if (who === e.pointerId) setTimeout(() => { held.delete(i); wake(); }, 80); });
/** A new sheet fills up from the top. */
const renew = (slow = 1) => { for (let r = 0; r < DOWN; r++) for (let c = 0; c < ACROSS; c++) { const i = r * ACROSS + c; if (!to[i]) { if (reduced.matches || !slow) { to[i] = 1; if (!slow) air[i] = 1; } else delay[i] = 0.02 + r * 0.035 + Math.random() * 0.12; } } };
size.addEventListener('input', () => { gap = 20 + size.valueAsNumber * 0.22; renew(0); delay.fill(0); say(); wake(); });
fitType(words, { most: 138, least: 50, room: () => 372, short: (over) => { tooLong = over; say(); } });
page.addEventListener('input', (e) => { if (e.target === words) wake(); }); document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); renew(); setTimeout(say, reduced.matches ? 0 : 1600); wake(); });
// #endregion hand
window.__wrap = { get frames() { return scene.frames; }, get count() { return count(); }, set calm(v) {} };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A finger finds the right bubble', expect: 'pass', why: 'Press near the middle of 300 bubbles, up to 45% of the way to the next one, and see which one answers', run: async () => { let ok = 0; for (let i = 0; i < 300; i++) { const c = 1 + i % 20, r = 1 + Math.floor(i / 20), [x, y] = middle(c, r, 28), a = i * 2.4, b = nearest(x + Math.cos(a) * 12.6, y + Math.sin(a) * 12.6, 28); if (b.c === c && b.r === r) ok++; } return need(ok === 300, `${ok} of 300.`); } },
  { name: 'Fast swipes don\'t miss any', expect: 'pass', why: 'Go across a row in steps of 6 px in plain script, which is what a swipe is cut into, and list the bubbles it went over', run: async () => { const seen = new Set(), [, y] = middle(0, 4, 28); for (let x = 0; x <= 28 * 12; x += 6) { const b = nearest(x, y, 28); if (b.d < 28 * 0.47 && b.r === 4) seen.add(b.c); } return need(seen.size === 13, `${seen.size} of 13 bubbles.`); } },
];
runTests($('tests'), supported ? tests : []);
