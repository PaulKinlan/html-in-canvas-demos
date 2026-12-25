// A record whose sleeve is a live page. The page's CSS animations are paused, and where the record's turned to is their clock.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { geometryUnit } from '/lib/surface.js';
import { need } from '/lib/check-kit.js';
import { tune } from './tune.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('deck'), page = $('page'), cover = $('cover'), platter = $('platter'), go = $('go'), speeds = [...page.querySelectorAll('input[name=speed]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TURN = 1.8, LONG = 14.4;      // a turn takes 1.8 seconds at 33 and a third, and after eight turns it's back at the start

// #region clock
/** Seconds into the tune, for an angle in radians. It goes round, so it works backwards as well. */
export const secondsAt = (angle) => { const s = angle / (Math.PI * 2) * TURN % LONG; return s < 0 ? s + LONG : s; };
/** Put every animation inside an element at the same moment. */
export function scrub(list, seconds) { for (const a of list) a.currentTime = seconds * 1000; }
let clips = []; const gather = () => { clips = cover.getAnimations({ subtree: true }); for (const a of clips) a.pause(); };
// #endregion clock

// #region hand
let angle = 0, speed = 0, on = !reduced.matches, hold = null, left = 24, stirred = true;
const rate = () => (speeds.find((r) => r.checked)?.value === '45' ? 45 / (100 / 3) : 1) * Math.PI * 2 / TURN;
const wake = () => { stirred = true; left = 45; scene.wake(); }, label = () => { go.textContent = on ? 'Stop' : 'Play'; };
const where = (e) => { const r = platter.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
/** The short way round from one angle to another. */
export const between = (a, b) => { const d = (b - a) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };
platter.addEventListener('pointerdown', (e) => { hold = { id: e.pointerId, at: where(e), go: 0, last: e.timeStamp }; platter.setPointerCapture(e.pointerId); platter.classList.add('held'); wake(); });
platter.addEventListener('pointermove', (e) => { if (hold?.id !== e.pointerId) return; for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const now = where(p); hold.go += between(hold.at, now); hold.at = now; } hold.last = e.timeStamp; wake(); });
for (const t of ['pointerup', 'pointercancel']) platter.addEventListener(t, (e) => { if (hold?.id === e.pointerId) { hold = null; platter.classList.remove('held'); listen(); wake(); } });
platter.addEventListener('keydown', (e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!by) return; e.preventDefault(); angle += by * Math.PI / 8; nudged = by; wake(); });
go.addEventListener('click', () => { on = !on; label(); if (plain) return plainly(); listen(); wake(); }); for (const r of speeds) r.addEventListener('change', () => { if (plain) return plainly(); listen(); wake(); }); page.addEventListener('submit', (e) => e.preventDefault());
let nudged = 0, plain = false; const plainly = () => { for (const a of cover.getAnimations({ subtree: true })) { a.updatePlaybackRate(rate() / (Math.PI * 2 / TURN)); on ? a.play() : a.pause(); } };
// #endregion hand

// #region sound
// A sound can't be played backwards by the browser, so there are two copies of the tune, and one of them's the wrong way round. When the record changes direction they swap over.
let audio = null, gain = null, both = null, voice = null, way = 0;
function listen() { if (audio) { if (audio.state === 'suspended') audio.resume(); return; } if (!navigator.userActivation?.hasBeenActive || !window.AudioContext) return; audio = new AudioContext(); gain = audio.createGain(); gain.gain.value = 0; gain.connect(audio.destination); const data = tune(22050, LONG), make = (d) => { const b = audio.createBuffer(1, d.length, 22050); b.copyToChannel(d, 0); return b; }; both = [make(data), make(Float32Array.from(data).reverse())]; }
function sound(rps) {
  if (audio?.state !== 'running') return; const v = rps / (Math.PI * 2 / TURN), dir = v < 0 ? -1 : 1, now = audio.currentTime, fast = Math.min(4, Math.abs(v)); if (fast > 0.02 && dir !== way) { way = dir; voice?.stop(); voice = audio.createBufferSource(); voice.buffer = both[dir > 0 ? 0 : 1]; voice.loop = true; voice.playbackRate.value = fast; voice.connect(gain); const at = secondsAt(angle); voice.start(0, dir > 0 ? at : LONG - at); }
  voice?.playbackRate.setTargetAtTime(Math.max(0.001, fast), now, 0.012); gain.gain.setTargetAtTime(fast < 0.02 ? 0 : 0.5, now, 0.012);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) audio?.suspend(); });
// #endregion sound

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region deck
const DECK = COMMON + `
uniform sampler2D uPage, uCover; uniform vec2 uSize; uniform vec4 uBox; uniform vec3 uPlate; uniform float uAngle, uArm, uLift, uSmear, uFocus;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec2 spin(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, -p.x * s + p.y * c); }
float rod(vec2 p, vec2 a, vec2 b, out float k) { vec2 d = b - a; k = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return length(p - a - d * k); }
vec3 wood(vec2 p) { float g = noise(vec2(p.x * 0.010 + 0.7 * noise(p * vec2(0.008, 0.03)), p.y * 0.13)), f = noise(vec2(p.x * 0.05, p.y * 1.5)); return mix(vec3(0.20, 0.075, 0.032), vec3(0.50, 0.23, 0.105), g * 0.72 + f * 0.28); }
vec3 chrome(float up) { return mix(vec3(0.16, 0.17, 0.19), vec3(0.95, 0.96, 0.98), smoothstep(-0.7, 0.85, up)) + 0.5 * smoothstep(0.80, 0.95, up) - 0.28 * smoothstep(0.16, 0.0, abs(up - 0.05)); }
void main() {
  vec2 p = vUv * uSize; float W = uSize.x, desk = uBox.y + uBox.w + 12.0; vec3 c;
  if (p.y < desk) {
    // A wall, and the sleeve leaning on it.
    c = vec3(0.115, 0.150, 0.165) * (1.15 - 0.45 * length((p - vec2(W * 0.4, 90.0)) / vec2(W, 330.0))) * (0.96 + 0.06 * noise(p * 0.8)); vec2 q = p - uBox.xy; float d = box(q - uBox.zw * 0.5, uBox.zw * 0.5, 2.0); c *= 1.0 - 0.55 * exp(-max(box(q - uBox.zw * 0.5 - vec2(5, 5), uBox.zw * 0.5, 4.0), 0.0) / 8.0);
    if (d < 0.6) { vec3 s = texture(uCover, clamp(q / uBox.zw, 0.0, 1.0)).rgb; s = s * s; float ring = length(q - uBox.zw * vec2(0.5, 0.62)) - uBox.z * 0.43; s += 0.030 * smoothstep(5.0, 0.0, abs(ring)) * noise(p * 0.12); s *= 1.0 + 0.05 * (noise(p * 1.6) - 0.5); float worn = noise(p * 0.35) * 5.0 + 1.0; s = mix(s, vec3(0.62, 0.56, 0.47), 0.75 * smoothstep(-worn * 0.45, -0.3, d)); s *= 1.06 - 0.14 * q.y / uBox.w; s += 0.05 * smoothstep(60.0, 0.0, abs(q.x - q.y * 0.5 - uBox.z * 0.58)); c = mix(c, s, smoothstep(0.6, -0.6, d)); }
    c *= 1.0 - 0.5 * smoothstep(16.0, 0.0, desk - p.y) * step(0.6, d);
  } else {
    c = wood(p) * (1.10 - 0.35 * (p.y - desk) / (uSize.y - desk)); c += vec3(1.0, 0.8, 0.55) * 0.10 * exp(-abs(p.y - desk - 2.5) / 1.6);
    vec2 q = p - uPlate.xy; float r = length(q), R = uPlate.z, a = atan(q.y, q.x); c *= 1.0 - 0.60 * smoothstep(R + 26.0, R + 2.0, length(q - vec2(4, 9)));
    // The rim has four rows of dots, like the ones you'd set the speed by. When it's going fast they blur.
    if (r < R + 11.0) { float rim = r - R; vec2 l = q / r; float up = dot(l, normalize(vec2(-0.5, -0.86))); c = chrome(up * 0.8) * 0.75; float row = floor(rim / 2.7), n = 84.0 + row * 7.0, dots = fract((a - uAngle) / 6.28318 * n); if (rim > 0.5 && rim < 10.5) c = mix(c, vec3(0.05), (1.0 - 0.75 * uSmear) * smoothstep(0.36, 0.26, abs(dots - 0.5)) * smoothstep(0.42, 0.30, abs(fract(rim / 2.7) - 0.5))); c = mix(c, c * 0.45, smoothstep(9.0, 11.0, rim)); }
    if (r < R + 0.6) {
      // Vinyl. The grooves are rings, so a lamp shows in them as two bright fans that stay put while the record turns under them.
      vec2 m = spin(q, uAngle); float t = r / R, track = 0.0; for (int i = 0; i < 4; i++) track = max(track, smoothstep(0.006, 0.002, abs(t - 0.93 + float(i) * 0.145))); float loud = noise(vec2(r * 1.4, 3.0)) * 0.6 + noise(vec2(r * 0.35, 8.0)) * 0.4, fine = 0.5 + 0.5 * sin(r * 5.2 + 0.7 * noise(vec2(atan(m.y, m.x) * 22.0, r * 0.7))); float fan = 0.0; for (int i = 0; i < 2; i++) { float w = i == 0 ? -0.95 : 0.62, d = abs(sin(a - w)); fan += (i == 0 ? 1.0 : 0.45) * (exp(-d * d * 34.0) + 0.30 * exp(-d * d * 4.5)); }
      vec3 v = vec3(0.012, 0.012, 0.014) + vec3(0.62, 0.66, 0.74) * fan * (0.17 + 0.22 * loud) * (0.62 + 0.38 * fine) * (1.0 - 0.75 * track); float warp = 0.5 + 0.5 * sin(atan(m.y, m.x) + 0.8); v *= 0.90 + 0.18 * warp; float hair = smoothstep(0.018, 0.0, abs(m.y - 0.35 * m.x - 40.0 - 0.004 * m.x * m.x) * 0.02); v += 0.05 * hair * fan * smoothstep(0.4, 0.5, t); v += 0.35 * smoothstep(0.012, 0.0, abs(t - 0.988)) * smoothstep(0.2, 0.9, dot(q / r, normalize(vec2(-0.5, -0.86)))); c = mix(c, v, smoothstep(0.6, -0.6, r - R));
      // The label's cut from the page, and it goes round with the record.
      float L = R * 0.36; if (r < L + 0.8) { vec4 s = texture(uPage, (uPlate.xy + m) / uSize); vec3 k = mix(vec3(0.75, 0.20, 0.08), s.rgb * s.rgb, s.a); k *= 0.92 + 0.10 * fan + 0.05 * noise(m * 0.9); k *= 1.0 - 0.18 * smoothstep(0.8, 0.0, abs(r - L * 0.93)); c = mix(c, k, smoothstep(0.7, -0.5, r - L)); } c *= 1.0 - 0.45 * exp(-max(r - 4.2, 0.0) / 1.6); if (r < 5.0) { float z = sqrt(max(0.0, 1.0 - r * r / 20.0)); c = mix(c, chrome(dot(q / 4.4, vec2(-0.5, -0.8)) + 0.4 * z), smoothstep(4.9, 4.0, r)); }
    }
    // The arm swings on a pivot at the top right. Its shadow's further off when it's lifted.
    vec2 piv = vec2(W - 42.0, desk + 46.0); float len = length(vec2(piv.x - uPlate.x, piv.y - uPlate.y)) * 0.985; vec2 g = p - piv; float base = length(g) - 25.0; c *= 1.0 - 0.5 * smoothstep(8.0, -6.0, length(g - vec2(3, 7)) - 25.0); if (base < 0.6) { float z = length(g) / 25.0; vec3 k = z > 0.72 ? chrome(dot(g / 25.0, vec2(-0.5, -0.86)) * (z > 0.86 ? 1.0 : -1.0)) * 0.6 : vec3(0.035) + 0.05 * smoothstep(0.7, 0.0, z); c = mix(c, k, smoothstep(0.6, -0.6, base)); }
    for (int pass = 0; pass < 2; pass++) {
      vec2 off = pass == 0 ? vec2(3.0, 6.0) * (0.7 + 1.5 * uLift) : vec2(0.0, -3.0 * uLift); vec2 l = spin(p - piv - off, uArm); float k, tube = 1e3, up = 0.0; vec2 A = vec2(0), B = vec2(-9.0, len * 0.52), C = vec2(4.0, len * 0.86), D = vec2(-1.0, len * 0.93), E = vec2(-12.0, len + 5.0); float d1 = rod(l, A, B, k), d2 = rod(l, B, C, k), d3 = rod(l, C, D, k); tube = min(d1, min(d2, d3)) - 3.4; float side = d1 < d2 ? l.x - mix(0.0, -9.0, clamp(l.y / B.y, 0.0, 1.0)) : l.x - mix(-9.0, 4.0, clamp((l.y - B.y) / (C.y - B.y), 0.0, 1.0)); vec2 h = spin(l - vec2(-6.0, len * 0.985), 0.50); float shell = box(h, vec2(mix(9.5, 7.0, smoothstep(-16.0, 16.0, h.y)), 17.0), 3.0), lift = rod(l, vec2(-2.0, len), vec2(11.0, len + 9.0), k) - 1.6, weight = box(l - vec2(0.8, -27.0), vec2(12.5, 13.0), 3.0), stub = box(l - vec2(0.0, -10.0), vec2(3.4, 18.0), 2.0), all_ = min(min(tube, shell), min(lift, min(weight, stub)));
      if (pass == 0) { c *= 1.0 - 0.50 * smoothstep(3.0 + 4.0 * uLift, -3.0, all_); continue; } if (all_ > 0.7) continue; vec2 lit = spin(vec2(-0.70, -0.70), uArm); vec3 s;
      if (weight < 0.3) s = chrome(l.x / 12.5 * -0.9 + 0.1) * (0.72 + 0.2 * step(0.35, fract(l.y / 3.0))); else if (shell < 0.3) { s = vec3(0.045, 0.046, 0.052) + 0.09 * smoothstep(9.0, -9.0, h.x); s = mix(s, vec3(0.85, 0.18, 0.08), smoothstep(0.6, -0.4, box(h - vec2(0, 7.0), vec2(4.8, 5.5), 1.0))); s += 0.35 * smoothstep(1.2, 0.0, abs(shell + 1.0)) * step(h.x, 0.0); } else s = chrome(-side / 3.4 * lit.x * -1.2 + 0.15); c = mix(c, s, smoothstep(0.6, -0.5, all_)); }
    c = mix(c, vec3(1), uFocus * smoothstep(0.8, -0.4, abs(r - R - 14.0) - 1.5));
  }
  c = sqrt(max(c, 0.0)); if (p.y > uPlate.y + uPlate.z + 14.0) { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; } outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion deck

// #region run
let pic = null, stale = true, placed = '', arm = 0.25, lift = 1;
canvas.addEventListener('paint', (e) => { if (!e.changedElements || e.changedElements.includes(cover)) stale = true; });
function place(W) { const key = String(W); if (key === placed) return; placed = key; const put = (el, x, y) => { const q = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q).translate(x, y) }); }; put(cover, 18, 16); put(page, 0, 0); for (const el of [cover, page]) el.toggleAttribute('data-hit'); }
const scene = pageScene(canvas, page, {
  name: 'record-deck', status: $('status'), onPlain: () => { document.querySelector('.plain-fallback')?.prepend(cover); for (const a of cover.getAnimations({ subtree: true })) on ? a.play() : a.pause(); plain = true; },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), deck: sim.program(DECK) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.deck.p); }; pic = null; stale = true; placed = ''; gather(); return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    place(W); if (on && !hold && !stirred && (left -= dt) < 0) { on = false; label(); }
    // Your hand's stronger than the motor. Let go, and the motor brings it back up to speed.
    const was = angle; if (hold) { angle += hold.go; hold.go = 0; if (dt) speed += ((angle - was) / dt - speed) * Math.min(1, dt * 30); } else { const to = on ? rate() : 0; speed += (to - speed) * (1 - Math.exp(-dt * (on ? 5 : 2.6))); if (Math.abs(to - speed) < 0.012) speed = to; angle += speed * dt; }
    sound(speed); const now = secondsAt(angle), moving = angle !== was || nudged; nudged = 0; if (moving || !pic) { scrub(clips, now); const s = now.toFixed(0); if (platter.getAttribute('aria-valuenow') !== s) { platter.setAttribute('aria-valuenow', s); platter.setAttribute('aria-valuetext', `${s} seconds`); } }
    if (stale || !pic) { pic = scene.stage.upload(cover); stale = false; scene.stage.begin(); }
    const pr = platter.getBoundingClientRect(), c = canvas.getBoundingClientRect(), up = on || hold || Math.abs(speed) > 0.05 ? 0 : 1, e = reduced.matches ? 1 : 1 - Math.exp(-dt * 6), goal = up ? 0.02 - Math.max(0, 380 - W) / 500 : 0.40 + 0.24 * now / LONG; arm += (goal - arm) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 4)); lift += (up - lift) * e; const settling = Math.abs(goal - arm) > 0.002 || Math.abs(up - lift) > 0.01;
    k.finish.run(k.deck, { uPage: tex, uCover: pic, uSize: [W, H], uBox: [18, 16, cover.offsetWidth, cover.offsetHeight], uPlate: [pr.left - c.left + pr.width / 2, pr.top - c.top + pr.height / 2, pr.width / 2], uAngle: angle % (Math.PI * 2), uArm: arm, uLift: lift, uSmear: Math.min(1, Math.abs(speed) / 4), uFocus: platter.matches(':focus-visible') ? 1 : 0 }, { page: tex, from: H + 1 });
    const more = stirred; stirred = false; return more || moving || settling || on || !!hold || stale;
  },
});
for (const t of ['focusin', 'focusout']) page.addEventListener(t, wake); label();
// #endregion run
window.__deck = { get frames() { return scene.frames; }, get angle() { return angle; }, get speed() { return speed; }, get now() { return secondsAt(angle); }, get clips() { return clips; }, get on() { return on; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Turning it back gives the same moment', expect: 'pass', why: 'Take 100 angles, some of them negative, and compare the time there with the time eight whole turns later', run: async () => { let ok = 0; for (let i = -50; i < 50; i++) { const a = i * 0.77, d = Math.abs(secondsAt(a) - secondsAt(a + Math.PI * 16)); if (Math.min(d, LONG - d) < 1e-6 && secondsAt(a) >= 0) ok++; } return need(ok === 100, `${ok} of 100 match.`); } },
  { name: 'A paused CSS animation goes where it\'s put', expect: 'pass', why: 'Animate a box off the page from 0 to 100 px over a second, pause it, put it at 750 ms and then back at 250 ms, and read where it is', run: async () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-999px;top:0;width:10px;height:10px'; document.body.append(d); const a = d.animate([{ translate: '0px' }, { translate: '100px' }], 1000); a.pause(); const at = []; for (const s of [0.75, 0.25]) { scrub([a], s); at.push(parseFloat(getComputedStyle(d).translate)); } d.remove(); return need(at[0] === 75 && at[1] === 25, `${at.join(' px and then ')} px.`); } },
  { name: 'Your finger can cross from one side to the other', expect: 'pass', why: 'Go from 3 radians to -3, which is a short way across the back, and see which way round it thinks that is', run: async () => { const d = between(3, -3), b = between(-3, 3); return need(d > 0 && d < 0.3 && b < 0 && b > -0.3, `${d.toFixed(2)} one way and ${b.toFixed(2)} the other.`); } },
];
runTests($('tests'), supported ? tests : []);
