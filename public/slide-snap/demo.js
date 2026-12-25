// A slide projector. Scroll snap is the thing that changes the slides, and the light in the air is worked out from the live slide.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('room'), page = $('page'), tray = $('tray'), slides = [...page.querySelectorAll('.slide')], count = $('count'), reduced = matchMedia('(prefers-reduced-motion: reduce)'), COUNT = slides.length;

// #region snap
/** What's in the gate for a place in the scroller: which slide, and how far it's still got to drop. 0 is in, 1 is all the way out. */
export function gate(at, n = COUNT) { const slide = Math.max(0, Math.min(n - 1, Math.round(at))), off = Math.abs(at - slide) * 2; return { slide, out: Math.max(0, Math.min(1, (off - 0.08) / 0.62)) }; }
let real = 0, up = -1; const place_ = () => tray.scrollLeft / tray.clientWidth;
/** Only the slide that's in the gate is shown, so only that one can be pressed or read out. */
function load(i) { if (i === up) return; up = i; for (const [k, s] of slides.entries()) { s.toggleAttribute('data-in', k === i); s.inert = k !== i; } count.textContent = `${i + 1} of ${COUNT}`; }
tray.addEventListener('scroll', () => wake(), { passive: true });
// The browser says which slide it's going to stop at before it gets there, and that's when the motor starts. When it has stopped, the slide drops.
tray.addEventListener('scrollsnapchanging', () => clunk(0)); tray.addEventListener('scrollsnapchange', () => clunk(1));
const go = (by) => { listen(); const to = Math.max(0, Math.min(COUNT - 1, Math.round(place_()) + by)); tray.scrollTo({ left: to * tray.clientWidth, behavior: reduced.matches ? 'instant' : 'smooth' }); };
$('back').addEventListener('click', () => go(-1)); $('next').addEventListener('click', () => go(1)); page.addEventListener('submit', (e) => e.preventDefault());
page.addEventListener('click', (e) => { const b = e.target.closest('.heart'); if (b) { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.textContent = on ? '♥' : '♡'; } });
// #endregion snap

// #region sound
let audio = null, fan = null; function listen() { if (!audio && navigator.userActivation?.hasBeenActive && window.AudioContext) { audio = new AudioContext(); } if (audio?.state === 'suspended') audio.resume(); }
tray.addEventListener('pointerup', listen); tray.addEventListener('touchend', listen);
function clunk(which) { wake(); listen(); if (audio?.state !== 'running') return; const t = audio.currentTime, n = Math.round(audio.sampleRate * 0.09), b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0); let low = 0; for (let i = 0; i < n; i++) { low += ((Math.random() * 2 - 1) - low) * (which ? 0.12 : 0.35); d[i] = low * Math.exp(-i / n * (which ? 7 : 12)); } const s = audio.createBufferSource(), g = audio.createGain(); s.buffer = b; g.gain.value = which ? 1.3 : 0.5; s.connect(g).connect(audio.destination); s.start(t); if (which) { const o = audio.createOscillator(), k = audio.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.08); k.gain.setValueAtTime(0.3, t); k.gain.exponentialRampToValueAtTime(1e-4, t + 0.12); o.connect(k).connect(audio.destination); o.start(t); o.stop(t + 0.13); } }
// #endregion sound

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
uniform sampler2D uPage; uniform vec2 uSize; uniform vec4 uBox; uniform float uOut, uBlur;
/** The slide as it is on the wall: slid up by some amount, out of focus by some amount, and black outside its mount. */
vec3 slide(vec2 q, float soft) { q.y += uOut * 1.12; vec2 b = min(q, 1.0 - q); float in_ = smoothstep(-soft, soft, b.x) * smoothstep(-soft, soft, b.y); if (in_ < 0.002) return vec3(0); vec4 t = texture(uPage, (uBox.xy + clamp(q, 0.004, 0.996) * uBox.zw) / uSize); return t.rgb * t.rgb * in_; }`;

// #region blur
// A small, soft copy of what's on the wall. The beam and the glow in the room are read from this.
const SMALL = COMMON + `void main() { vec3 c = vec3(0); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) c += slide(vUv + (vec2(x, y) - 1.5) / 24.0 / 4.0 * 1.6, 0.03); outColor = vec4(sqrt(c / 16.0), 1); }`;
// #endregion blur

// #region room
const LOOK = COMMON + `
uniform sampler2D uSmall; uniform vec2 uLens; uniform float uTurn, uTime, uShake, uLit; uniform vec3 uMean;
vec3 soft(vec2 q) { vec2 b = min(q, 1.0 - q); float in_ = smoothstep(-0.05, 0.03, b.x) * smoothstep(-0.05, 0.03, b.y); vec3 s = texture(uSmall, clamp(q, 0.02, 0.98)).rgb; return s * s * in_; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void put(inout vec3 c, vec3 s, float d) { c = mix(c, s, smoothstep(0.7, -0.7, d)); }
void main() {
  vec2 p = vUv * uSize; float W = uSize.x; vec2 q = (p - uBox.xy) / uBox.zw, mid = uBox.xy + uBox.zw * 0.5; vec3 paper = vec3(0.46, 0.26, 0.15);
  // The wall, with striped paper on it that you can only see by the light of the picture.
  float band = smoothstep(0.42, 0.46, abs(fract(p.x / 44.0) - 0.5)), leaf = smoothstep(0.30, 0.16, length((fract(vec2(p.x / 44.0, p.y / 44.0 + 0.5 * floor(p.x / 44.0))) - 0.5) * vec2(1.4, 1.0))); vec3 wall = paper * (0.75 + 0.30 * band + 0.24 * leaf) * (0.9 + 0.15 * noise(p * 0.5)); float D = box(p - mid, uBox.zw * 0.5, 2.0); vec3 near = soft(clamp(q, 0.06, 0.94)); vec3 c = wall * (uMean * (0.42 * exp(-max(D, 0.0) / 60.0) + 0.13) + near * 0.30 * exp(-max(D, 0.0) / 24.0) + vec3(0.020, 0.016, 0.020));
  // A screen on a stand, and the slide on the screen.
  float S = box(p - mid, uBox.zw * 0.5 + 9.0, 3.0); c *= 1.0 - 0.7 * smoothstep(16.0, 0.0, box(p - mid - vec2(5, 8), uBox.zw * 0.5 + 9.0, 3.0)); if (S < 0.8) { vec3 cloth = vec3(0.90) * (0.93 + 0.07 * noise(p * 2.3)), s; vec2 j = q + vec2(0.0, uShake * 0.006); if (uBlur > 0.02) { s = vec3(0); float r = uBlur * 0.030; for (int i = 0; i < 14; i++) { float a = float(i) * 2.4, k = sqrt((float(i) + 0.5) / 14.0); s += slide(j + vec2(cos(a), sin(a) * uBox.z / uBox.w) * k * r, 0.004 + r); } s /= 14.0; } else s = slide(j, 0.0035); vec3 wash = cloth * (uMean * 0.035 + 0.007); float hot = 1.10 - 0.42 * dot(q - 0.5, q - 0.5) * 2.0; c = mix(c, D < 3.0 ? cloth * s * hot * 1.12 * uLit + wash : wash * 0.6, smoothstep(0.7, -0.7, S)); c = mix(c, vec3(0.015), smoothstep(1.0, -0.5, abs(D - 7.0) - 2.2)); }
  // The beam. A line from the lens through this place carries on to one spot on the screen, and takes its colour.
  vec2 to = p - uLens; float down = uLens.y - p.y, foot = uBox.y + uBox.w; if (down > 0.0) { float front = p.y < foot ? 0.16 * smoothstep(uBox.y, foot, p.y) : 1.0, smoke = 0.30 + 1.5 * noise(vec2(p.x * 0.014 + uTime * 0.05, p.y * 0.018 + uTime * 0.09)) * noise(vec2(p.x * 0.032 - uTime * 0.06, p.y * 0.028)) * 1.4;
    for (int i = 0; i < 6; i++) { float v = 0.08 + 0.18 * float(i), far = down / (uLens.y - uBox.y - uBox.w * v); if (far > 1.0) continue; vec2 at = vec2((to.x / max(far, 0.015) + uLens.x - uBox.x) / uBox.z, v); c += soft(at) * smoke * front * 0.085 * uLit * (0.45 + 0.75 * (1.0 - far) + 1.3 * exp(-down / 26.0)); }
    // Dust, which only shows while it's in the light.
    for (int i = 0; i < 2; i++) { float k = float(i); vec2 g = (p + vec2(uTime * (4.0 + 3.0 * k) + 9.0 * sin(uTime * 0.2 + p.y * 0.01), -uTime * (3.0 - 5.0 * k))) / (15.0 + 12.0 * k), id = floor(g), f = fract(g) - 0.5; vec2 o = vec2(hash(id + k * 9.0), hash(id + 31.0 + k)) - 0.5; float b = hash(id + 77.0), dd = length(f - o * 0.7) * (15.0 + 12.0 * k), v = 0.15 + 0.8 * hash(id + 5.0), far = down / (uLens.y - uBox.y - uBox.w * v); if (far < 1.0) c += soft(vec2((to.x / max(far, 0.015) + uLens.x - uBox.x) / uBox.z, v)) * smoothstep(1.2 + 0.7 * k, 0.1, dd) * step(0.4, b) * (0.5 + 0.5 * sin(uTime * (0.6 + b) + b * 40.0)) * 0.9 * uLit * front; } }
  // The projector from behind, with its round tray of slides on top.
  vec2 a = p - uLens; float hum = 0.0; vec3 lampL = uMean * 0.9 + 0.10; float body = box(a - vec2(0, 72.0), vec2(min(W * 0.36, 138.0), 46.0), 12.0); c *= 1.0 - 0.8 * smoothstep(22.0, 0.0, body); if (body < 1.0) { float up = smoothstep(26.0, 34.0, a.y); vec3 s = mix(vec3(0.16, 0.155, 0.15), vec3(0.055, 0.053, 0.055), up) * (0.55 + 0.45 * smoothstep(140.0, 0.0, abs(a.x + 40.0))); s *= 0.93 + 0.10 * noise(vec2(a.x * 0.3, a.y * 3.0)); s += lampL * 0.24 * smoothstep(3.0, 0.0, abs(body + 1.5)) * smoothstep(50.0, 26.0, a.y); vec2 v = vec2(abs(a.x) - 84.0, a.y - 78.0); if (abs(v.x) < 26.0 && abs(v.y) < 18.0) { float slot = smoothstep(0.30, 0.22, abs(fract(v.y / 6.0) - 0.5)); s = mix(s, vec3(0.010) + vec3(1.0, 0.45, 0.12) * 0.42 * uLit * exp(-length(v) / 15.0), slot); } float knob = length(a - vec2(0, 86.0)); s = mix(s, vec3(0.45) * (0.45 + 0.5 * dot(normalize(a - vec2(0, 86.0) + 1e-3), vec2(-0.5, -0.8))), smoothstep(0.7, -0.7, knob - 9.0)); put(c, s, body); }
  vec2 e = (a - vec2(0, 34.0)) / vec2(1.0, 0.30); float R = min(W * 0.31, 122.0), r = length(e), side = length((a - vec2(0, 34.0 + clamp(a.y - 34.0, 0.0, 17.0))) / vec2(1.0, 0.30)); if (side < R + 2.0) { float x = a.x / R; vec3 s = vec3(0.030) * (1.0 + 1.6 * smoothstep(0.8, 0.0, abs(x + 0.4))); float an = asin(clamp(x, -1.0, 1.0)); float teeth = smoothstep(0.42, 0.34, abs(fract((an - uTurn) * 48.0 / 6.28318) - 0.5)); s *= 0.55 + 0.75 * teeth; s += lampL * 0.05; put(c, s, (side - R) * 0.35); }
  if (r < R + 2.0) { float an = atan(e.y, e.x) - uTurn, n = fract(an / 6.28318 * 48.0) - 0.5, t = r / R; vec3 s = vec3(0.022); if (t > 0.42 && t < 0.95) { float id = floor(an / 6.28318 * 48.0), card = smoothstep(0.30, 0.18, abs(n)); s = mix(vec3(0.008), vec3(0.72, 0.68, 0.60) * (0.30 + 0.25 * hash(vec2(id, 3.0))) * (0.35 + 1.3 * lampL), card * step(0.10, hash(vec2(id, 1.0)))); } else s = vec3(0.045) * (1.0 + lampL * 2.0) * (0.8 + 0.4 * smoothstep(0.02, 0.0, abs(t - 0.40))); s += lampL * 0.20 * smoothstep(0.03, 0.0, abs(t - 0.965)); put(c, s, (r - R) * 0.35); }
  float slot = box(a - vec2(0, 11.0), vec2(20.0, 11.0), 2.0); put(c, vec3(0.05) + lampL * 0.10, slot); put(c, vec3(1.0, 0.88, 0.62) * (0.12 + 1.5 * uLit * (0.25 + uMean)), box(a - vec2(0, 4.0), vec2(13.0, 3.6), 1.5)); c += vec3(1.0, 0.8, 0.5) * uLit * (0.05 + 0.40 * uMean) * exp(-length(a * vec2(0.7, 1.0)) / 14.0);
  c = c / (1.0 + 0.18 * c); outColor = vec4(sqrt(max(c, 0.0)) + (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 110.0, 1);
}`;
// #endregion room

// #region run
let was = null, focus = 0, shake = 0, turn = 0, clock = 0, left = 25, stirred = true, mean = [0.4, 0.35, 0.3]; function wake() { stirred = true; left = 25; scene?.wake(); }
// How bright each slide is on the whole, for the light in the room. The slides say so themselves, in CSS.
const glow = slides.map((s) => getComputedStyle(s).getPropertyValue('--glow').trim().split(/\s+/).map(Number));
const scene = pageScene(canvas, page, {
  name: 'slide-snap', status: $('status'), onPlain: () => { setInterval(() => load(gate(place_()).slide), 120); },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.6), look: sim.program(LOOK), small: sim.program(SMALL), map: sim.target(24, 24, 'rgba8', 'linear') }; k.free = () => { k.finish.free(); sim.free(k.map); sim.gl.deleteProgram(k.look.p); sim.gl.deleteProgram(k.small.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const at = place_(), g = gate(at), jump = was === null ? 0 : Math.abs(at - was); was = at; const before = up; load(g.slide); if (before !== up) stirred = true;
    const out = reduced.matches ? (g.out > 0.5 ? 1 : 0) : g.out * g.out * (3 - 2 * g.out); if (g.out > 0) { focus = 1; shake = 1; } else { focus = Math.max(0, focus - dt / 0.7); shake = Math.max(0, shake - dt / 0.35); } if (reduced.matches) focus = shake = 0; else { clock += dt; left -= dt; }
    turn = at * Math.PI * 2 / 48; const lit = 1 - out, near = glow[g.slide]; mean = near.map((v) => v * lit);
    const shot = page.querySelector('.shots'), b = [shot.offsetLeft - tray.scrollLeft, shot.offsetTop + 34, shot.offsetWidth, shot.offsetHeight], uni = { uPage: tex, uSize: [W, H], uBox: b, uOut: out }; sim.run(k.small, k.map, { ...uni, uBlur: 0 });
    k.finish.run(k.look, { ...uni, uSmall: k.map, uBlur: focus * focus, uLens: [W / 2, b[1] + b[3] + 128], uTurn: turn, uTime: clock % 2000, uShake: shake * Math.sin(clock * 60) * (g.out > 0 ? 0 : 1), uLit: 1, uMean: mean }, { page: tex, from: H - 74 });
    const more = stirred; stirred = false; return more || jump > 0 || focus > 0 || (!reduced.matches && left > 0);
  },
}); load(0);
for (const t of ['focusin', 'focusout']) page.addEventListener(t, () => wake());
// #endregion run
window.__slides = { get frames() { return scene.frames; }, get at() { return place_(); }, get up() { return up; }, tray };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A slide\'s out of sight when it\'s swapped', expect: 'pass', why: 'Go from the first slide to the last in 1,000 steps, and each time the slide in the gate changes, see how far out it was', run: async () => { let last = 0, least = 1, n = 0; for (let i = 0; i <= 1000; i++) { const g = gate(i / 1000 * 4, 5); if (g.slide !== last) { least = Math.min(least, g.out); n++; last = g.slide; } } return need(n === 4 && least === 1, `${n} changes, and it was all the way out for each of them.`); } },
  { name: 'It\'s still while it\'s on a slide', expect: 'pass', why: 'Look at the gate at each of the five stops and 2% to either side', run: async () => { let ok = 0; for (let i = 0; i < 5; i++) for (const d of [-0.02, 0, 0.02]) if (gate(i + d, 5).out === 0) ok++; return need(ok === 15, `${ok} of 15 are still.`); } },
  { name: 'The browser stops on a slide and says so', expect: 'pass', why: 'Make a scroller off the page with the same CSS, scroll it to 130 px, and wait for it to settle and send scrollsnapchange', run: async () => { const d = document.createElement('div'); d.className = 'tray'; d.style.cssText = 'position:fixed;left:-999px;top:0;width:200px;height:50px'; d.innerHTML = '<div class="stops"><i></i><i></i><i></i></div>'; document.body.append(d); await new Promise((r) => setTimeout(r, 60)); let told = 0; d.addEventListener('scrollsnapchange', () => told++); d.scrollLeft = 130; await new Promise((r) => setTimeout(r, 400)); const at = d.scrollLeft; d.remove(); return need(at === 200 && told === 1, `It stopped at ${at} px and sent ${told} event.`); } },
];
runTests($('tests'), supported ? tests : []);
