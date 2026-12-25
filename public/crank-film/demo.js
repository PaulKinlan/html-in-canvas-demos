// A mutoscope: cards on a wheel that flip past when you turn a handle. The handle's a real scroller, so a flick keeps it going.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { geometryUnit } from '/lib/surface.js';
import { need } from '/lib/check-kit.js';
import { horse, hoof } from './horse.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('machine'), page = $('page'), reel = $('reel'), turn = $('turn'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const CARDS = 16, STEP = 48, TURNS = 24, TOP = 64;      // cards on the wheel, how far you scroll for one, how many times round the scroller goes, and where it starts
for (let i = 0; i < CARDS; i++) { const li = document.createElement('li'); li.style.setProperty('--i', i); li.innerHTML = `${horse(i / CARDS)}<b>${i + 1}</b>`; reel.append(li); }
const stops = $('stops'); stops.style.width = `calc(100% + ${(CARDS * TURNS - 1) * STEP}px)`; for (let i = 0; i < CARDS * TURNS; i++) stops.append(Object.assign(document.createElement('i'), { style: `left:${i * STEP}px` }));

// #region scroll
/** Which card's up and how far it's fallen, for a place in the scroller. */
export const cardAt = (left) => { const pos = left / STEP, i = Math.floor(pos + 1e-6); return { card: ((i % CARDS) + CARDS) % CARDS, fall: Math.max(0, pos - i), pos }; };
/** The same card, but near the middle of the scroller, so that there's always more to scroll. */
export const middle = (left) => { const round = CARDS * STEP; return (left % round) + round * (TURNS / 2); };
const near = () => turn.scrollLeft < STEP * CARDS * 5 || turn.scrollLeft > STEP * CARDS * (TURNS - 5);
let playing = false, held = false, real = 0;
turn.addEventListener('scroll', () => scene.wake(), { passive: true });
turn.addEventListener('scrollend', () => { if (!playing && !held && near()) turn.scrollLeft = middle(turn.scrollLeft); });
// The browser says which card it's stopped on.
turn.addEventListener('scrollsnapchange', () => { if (!playing) tell(); });
const tell = () => { $('news').textContent = `Card ${cardAt(turn.scrollLeft + 1).card + 1} of ${CARDS}`; };
function play(on) { playing = on; go.textContent = on ? 'Stop' : 'Turn it for me'; turn.classList.toggle('playing', on); real = turn.scrollLeft; if (on) $('news').textContent = 'It\'s running'; else { turn.scrollLeft = Math.round(turn.scrollLeft / STEP) * STEP; tell(); } scene.wake(); }
go.addEventListener('click', () => play(!playing));
for (const t of ['pointerdown', 'wheel', 'keydown']) turn.addEventListener(t, (e) => { listen(); if (e.key !== 'Tab' && playing) play(false); }, { passive: true });
turn.addEventListener('pointerdown', () => { held = true; }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; }); addEventListener('touchend', () => { held = false; listen(); }, { passive: true }); go.addEventListener('pointerup', () => listen());
page.addEventListener('submit', (e) => e.preventDefault());
// #endregion scroll

// #region sound
let audio = null, slap = null;
function listen() { if (audio) { if (audio.state === 'suspended') audio.resume(); return; } if (!navigator.userActivation?.hasBeenActive || !window.AudioContext) return; audio = new AudioContext(); const n = audio.sampleRate * 0.05 | 0; slap = audio.createBuffer(1, n, audio.sampleRate); const d = slap.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 9) * (1 - Math.exp(-i / 14)); }
let last = -1, quiet = 0;
function flap(i, now, speed) { if (i === last) return; const first = last < 0; last = i; if (first || now - quiet < 28) return; quiet = now; if (audio?.state === 'running') { const s = audio.createBufferSource(), g = audio.createGain(), f = audio.createBiquadFilter(); s.buffer = slap; s.playbackRate.value = 0.8 + 0.25 * Math.random(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.7; g.gain.value = 0.32 / (1 + speed * 0.05); s.connect(f).connect(g).connect(audio.destination); s.start(); } if (!playing && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(4); }
// #endregion sound

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region card
/** A card's shape while it falls, as points from its hinge to its top. Its top's caught at first, so it bows, and then it lets go. */
const BITS = 22, FAR = 900, soft = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export function bent(fall, h) {
  const lean = 2.75 * soft(0.52, 1, fall), bow = 0.62 * soft(0, 0.5, fall) * (1 - soft(0.55, 0.95, fall)), out = [0, 1, 0, lean + bow]; let y = 0, z = 0;
  for (let i = 0; i < BITS; i++) { const a = lean + bow * (1 - 2 * (i + 0.5) / BITS); y += Math.cos(a) * h / BITS; z += Math.sin(a) * h / BITS; const k = 1 / (1 - z / FAR); out.push(h / 2 + (y - h / 2) * k, k, z, a); }
  return out;      // for each point: how high it looks, how much bigger it looks, how near it is, and which way it faces
}
// #endregion card

// #region machine
const PARTS = COMMON + `
const vec3 BRASS = vec3(0.95, 0.70, 0.33);
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 metal(vec3 n, vec3 base) { vec3 r = reflect(vec3(0, 0, -1), n); float s = 0.30 + 0.70 * smoothstep(-0.25, 0.8, -r.y) + 0.85 * smoothstep(0.85, 0.99, dot(r, normalize(vec3(-0.4, -0.6, 0.65)))) - 0.25 * smoothstep(0.12, 0.0, abs(r.y - 0.15)); return base * s; }
void solid(inout vec3 c, float d, vec2 grad, float bevel, vec3 base) { if (d > 5.0) return; c *= 1.0 - 0.40 * exp(-max(d, 0.0) / 2.6); float k = clamp(-d / bevel, 0.0, 1.0); vec3 n = normalize(vec3(grad * (1.0 - k), 0.30 + k)); c = mix(c, metal(n, base), smoothstep(0.6, -0.6, d)); }
`;
// The box doesn't move, so it's drawn once, and then again only if the words change.
const BOX = PARTS + `
uniform sampler2D uPage; uniform vec2 uSize; uniform vec4 uCardBox;
vec3 wood(vec2 p) { float g = noise(vec2(p.x * 0.012 + 0.6 * noise(p * 0.02), p.y * 0.16)), f = noise(vec2(p.x * 0.05, p.y * 1.4)); return mix(vec3(0.17, 0.055, 0.030), vec3(0.42, 0.17, 0.085), g * 0.75 + f * 0.25); }
void main() {
  vec2 p = vUv * uSize; float mid = uSize.x * 0.5, w = uCardBox.x, top = uCardBox.z, lip = top + uCardBox.y + 44.0; vec3 c = wood(p) * (1.05 - 0.35 * vUv.y); vec2 hole = vec2(mid, (top - 24.0 + lip) * 0.5), hs = vec2(w * 0.5 + 18.0, (lip - top + 24.0) * 0.5); float d = box(p - hole, hs, 16.0);
  float rim = abs(d - 5.0) - 5.0; vec2 e = vec2(0.7, 0); vec2 gd = vec2(box(p + e.xy - hole, hs, 16.0) - box(p - e.xy - hole, hs, 16.0), box(p + e.yx - hole, hs, 16.0) - box(p - e.yx - hole, hs, 16.0)) / 1.4; solid(c, rim, gd * sign(d - 5.0), 4.5, BRASS);
  // A plate for the words along the top, held on with four screws.
  vec2 pl = p - vec2(mid, 29.0); float plate = box(pl, vec2(mid - 26.0, 19.0), 7.0); if (plate < 5.0) { solid(c, plate, vec2(sign(pl.x) * step(mid - 32.0, abs(pl.x)), sign(pl.y) * step(13.0, abs(pl.y))), 3.0, BRASS); if (plate < -3.0) c = BRASS * (0.70 + 0.16 * noise(vec2(p.x * 0.9, p.y * 0.05)) + 0.16 * smoothstep(20.0, -20.0, pl.y + pl.x * 0.1)); vec2 sc = vec2(abs(pl.x) - mid + 36.0, abs(pl.y) - 0.0); solid(c, length(sc) - 3.2, sc / 3.2, 2.0, BRASS * 0.7); }
  c *= 1.0 - 0.35 * smoothstep(0.35, 0.75, length((vUv - vec2(0.5, 0.42)) * vec2(0.9, 0.8))); vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb;
  outColor = vec4(c, 1);
}`;
const MACHINE = PARTS + `
uniform sampler2D uBox, uReel; uniform vec2 uSize; uniform float uCard, uFall, uPos, uBlur, uFocus; uniform vec4 uCardBox, uBent[${BITS + 1}]; uniform vec3 uCrank;
vec3 picture(vec2 t, float card) { vec2 at = vec2(mod(card, 4.0), floor(card / 4.0)); return texture(uReel, (at + clamp(t, 0.004, 0.996)) / 4.0).rgb; }

void main() {
  vec2 p = vUv * uSize; float mid = uSize.x * 0.5, w = uCardBox.x, h = uCardBox.y, top = uCardBox.z, hinge = top + h, lip = hinge + 44.0; vec3 c = texture(uBox, vUv).rgb;
  // The hole in the front of the box, with a lamp inside at the top.
  vec2 hole = vec2(mid, (top - 24.0 + lip) * 0.5), hs = vec2(w * 0.5 + 18.0, (lip - top + 24.0) * 0.5); float d = box(p - hole, hs, 16.0);
  if (d < 1.0) {
    vec3 in1 = vec3(0.10, 0.055, 0.035) * (1.3 - length((p - vec2(mid, top)) / vec2(w, h)) * 0.8); float Y = hinge - p.y, X = p.x - mid;
    // Edges of the cards that haven't come round yet. They go back into the dark.
    float back = p.y - (top - 15.0); if (back > 0.0 && p.y < top + 4.0 && abs(X) < w * 0.5 - (15.0 - back) * 0.35) { float line = back / 2.5 + uPos; vec3 e = mix(vec3(0.42, 0.33, 0.21), vec3(0.95, 0.86, 0.66), smoothstep(0.0, 15.0, back)); in1 = e * (0.62 + 0.38 * smoothstep(0.1, 0.5, abs(fract(line) - 0.5))); }
    // The next card, flat, with the one that's falling throwing a shadow on it.
    vec2 t = vec2(X / w + 0.5, 1.0 - Y / h); float next = mod(uCard + 1.0, ${CARDS}.0), lamp = 1.12 - 0.42 * length((p - vec2(mid, top + 10.0)) / vec2(w * 0.85, h * 1.15)); if (abs(X) < w * 0.5 && Y > 0.0 && Y < h) { vec3 q = picture(t, next); float down = uFall <= 0.0 ? 1.0 : smoothstep(0.35, 1.0, uFall); q *= 1.0 - (1.0 - uBlur) * (1.0 - down) * 0.55 * smoothstep(h * 1.05, 0.0, Y); in1 = q * lamp; }
    // The one that's falling. It's bent, because its top was caught. Go up its 22 pieces from the hinge, and find the ones that cross this pixel.
    vec4 card = vec4(0); float near = -1e5; if (uFall <= 0.0) { if (abs(X) < w * 0.5 && Y > 0.0 && Y < h) card = vec4(picture(t, uCard) * lamp, 1); }
    else for (int i = 1; i <= ${BITS}; i++) { vec4 a = uBent[i - 1], b = uBent[i]; if ((Y - a.x) * (Y - b.x) > 0.0 || b.z < near) continue; float m = clamp((Y - a.x) / (abs(b.x - a.x) < 1e-3 ? 1e-3 : b.x - a.x), 0.0, 1.0), x = X / mix(a.y, b.y, m), sat = (float(i - 1) + m) / ${BITS}.0; if (abs(x) > w * 0.5) continue; near = b.z; bool front = cos(b.w) > 0.0; vec3 q = front ? picture(vec2(x / w + 0.5, 1.0 - sat), uCard) : vec3(0.80, 0.69, 0.48) * (0.93 + 0.1 * noise(vec2(x, sat * h) * 0.5)); float lit = front ? 0.55 + 0.45 * cos(b.w) + 0.35 * max(0.0, -sin(b.w)) : 0.42 + 0.35 * abs(cos(b.w)); card = vec4(q * lit * lamp, smoothstep(w * 0.5, w * 0.5 - 0.8, abs(x))); }
    in1 = mix(in1, card.rgb, card.a * (1.0 - uBlur * 0.80)); in1 *= 1.0 - 0.6 * exp(d / 7.0) * step(d, 0.0); c = mix(c, in1, smoothstep(0.6, -0.6, d));
  }
  if (uFocus > 0.5) c = mix(c, vec3(1), smoothstep(0.8, -0.4, abs(d - 12.5) - 1.5));
  // The thing that catches each card.
  vec2 q = p - vec2(mid, top - 14.0); float stop = box(q, vec2(9.0 - 0.12 * q.y, 19.0), 6.0); solid(c, stop, vec2(sign(q.x) * smoothstep(2.0, 8.0, abs(q.x)), q.y / 24.0), 5.0, BRASS); solid(c, length(q + vec2(0, 9)) - 3.6, (q + vec2(0, 9)) / 3.6, 2.5, BRASS * 0.8);
  // The handle. It goes round once for every time round the wheel.
  vec2 a = p - uCrank.xy; float r = length(a), R = uCrank.z, th = -uPos * ${(Math.PI * 2 / CARDS).toFixed(6)}; vec2 rot = vec2(a.x * cos(th) - a.y * sin(th), a.x * sin(th) + a.y * cos(th)); if (r < R + 34.0) {
    c *= 1.0 - 0.45 * smoothstep(R + 14.0, R - 16.0, length(a - vec2(3, 9))); float ring = abs(r - R * 0.80) - R * 0.115; vec2 dir = a / max(r, 1.0); float ang = atan(rot.y, rot.x), sp = ang / 1.0471976; float off = (fract(sp + 0.5) - 0.5) * 1.0471976; float spoke = max(abs(sin(off)) * r - mix(5.5, 3.6, r / R), r - R * 0.80); float hub = r - R * 0.24;
    vec2 across = vec2(-dir.y, dir.x) * sign(off); solid(c, spoke, across * 0.9, 3.2, vec3(0.62, 0.12, 0.09)); solid(c, ring, dir * sign(r - R * 0.80), R * 0.10, vec3(0.70, 0.13, 0.10)); solid(c, hub, dir, 7.0, BRASS); solid(c, r - R * 0.09, dir, 3.0, BRASS * 0.75);
    vec2 kn = rot - vec2(0.0, -R * 0.80); float kr = R * 0.20; vec2 kd = a - vec2(sin(-th) * -1.0, -cos(th)) * 0.0; vec2 wk = vec2(kn.x * cos(th) + kn.y * sin(th), -kn.x * sin(th) + kn.y * cos(th)); c *= 1.0 - 0.45 * smoothstep(kr + 7.0, kr - 6.0, length(wk - vec2(3, 7))); float kl = length(wk); if (kl < kr + 0.7) { vec3 n = vec3(wk / kr, sqrt(max(0.0, 1.0 - dot(wk, wk) / (kr * kr)))); vec3 k = vec3(0.05, 0.045, 0.05) + 0.12 * max(dot(n, normalize(vec3(-0.4, -0.7, 0.6))), 0.0) + smoothstep(0.93, 0.985, dot(reflect(vec3(0, 0, -1), n), normalize(vec3(-0.4, -0.6, 0.65)))); c = mix(c, k, smoothstep(0.6, -0.6, kl - kr)); } }

  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion machine

// #region run
let film = null, stale = true, was = null, speed = 0, idle = 0, placed = '';
canvas.addEventListener('paint', (e) => { if (!e.changedElements || e.changedElements.includes(reel)) stale = true; });
/** The scroller's on top of the box, the words are under it, and the cards are off to one side where nothing can press them. */
function place(W) { const want = String(W); if (placed === want) return; placed = want; const put = (el, x, y) => { const q = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q).translate(x, y) }); }; put(reel, -1e5, -1e5); put(page, 0, 0); put(turn, 0, TOP); for (const el of [reel, page, turn]) el.toggleAttribute('data-hit'); }
const scene = pageScene(canvas, page, {
  name: 'crank-film', status: $('status'), onPlain: () => { stops.remove(); turn.append(reel); document.querySelector('.plain-fallback')?.append(turn); },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), machine: sim.program(MACHINE), box: sim.program(BOX) }; k.wood = sim.target(k.finish.scene.w, k.finish.scene.h); k.fresh = true; k.free = () => { k.finish.free(); sim.free(k.wood); sim.gl.deleteProgram(k.box.p); sim.gl.deleteProgram(k.machine.p); }; placed = ''; film = null; stale = true; return k; },
  frame({ sim, kit: k, page: tex, now, dt, changed, W, H }) {
    place(W); if (stale || !film) { film = scene.stage.upload(reel); stale = false; scene.stage.begin(); }
    // Twelve cards a second is about as fast as people used to turn it.
    if (playing) { real += dt * 12 * STEP; if (real > STEP * CARDS * (TURNS - 3)) real = middle(real); turn.scrollLeft = real; }
    const left = playing ? real : turn.scrollLeft; let { card, fall, pos } = cardAt(left); const moved = was !== null && Math.abs(pos - was) > 1e-4, jump = was !== null && Math.abs(pos - was) > CARDS * 2; if (dt && !jump) speed += (Math.abs(pos - was) / dt - speed) * Math.min(1, dt * 14); if (!moved) speed *= 0.7; was = pos; idle = moved ? 0 : idle + 1; flap(Math.floor(pos + 0.3), now, speed);
    // With reduced motion the cards just change.
    if (reduced.matches) { if (fall > 0.5) card = (card + 1) % CARDS; fall = 0; }
    const cw = Math.min(W - 60, 330), ch = cw * 0.75, low = TOP + 34 + ch + 54, frame = [cw, ch, TOP + 34, 0]; if (changed || k.fresh) { sim.run(k.box, k.wood, { uPage: tex, uSize: [W, H], uCardBox: frame }); k.fresh = false; }
    k.finish.run(k.machine, { uBox: k.wood, uReel: film, uSize: [W, H], uCard: card, uFall: fall, uPos: reduced.matches ? Math.round(pos) : pos % (CARDS * 5), uBlur: Math.min(1, Math.max(0, (speed - 5) / 8)), uFocus: turn.matches(':focus-visible') ? 1 : 0, uCardBox: frame, uBent: { size: 4, list: bent(fall, ch) }, uCrank: [W / 2, (low + H - 66) / 2, Math.min(74, (H - 66 - low) / 2 - 6)] }, { page: tex, from: H + 1 });
    return playing || held || idle < 8;
  },
});
for (const t of ['focusin', 'focusout']) canvas.addEventListener(t, () => { idle = 0; scene.wake(); });
turn.scrollLeft = STEP * CARDS * TURNS / 2; tell();
// #endregion run
window.__film = { get frames() { return scene.frames; }, get pos() { return turn.scrollLeft / STEP; }, get speed() { return speed; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Going back to the middle doesn\'t change the picture', expect: 'pass', why: 'Take 200 places in the scroller, move each to the middle, and compare the card and how far it\'s fallen', run: async () => { let ok = 0; for (let i = 0; i < 200; i++) { const x = i * 61.7, a = cardAt(x), b = cardAt(middle(x)); if (a.card === b.card && Math.abs(a.fall - b.fall) < 1e-6) ok++; } return need(ok === 200, `${ok} of 200 are the same.`); } },
  { name: 'All four feet leave the ground', expect: 'pass', why: 'Look at the hooves on each of the 16 cards, and count the cards where none of them\'s down', run: async () => { const legs = [0.02, 0.14, 0.33, 0.47]; let air = 0; for (let i = 0; i < CARDS; i++) if (legs.every((p) => hoof(i / CARDS - p).up > 0)) air++; return need(air > 0 && air < 8, `It's in the air on ${air} of 16 cards.`); } },
  { name: 'The browser stops the scroller on a card', expect: 'pass', why: 'Make another scroller off the page with the same stops, scroll it to 1,000 px, and read where it ends up', run: async () => { const d = document.createElement('div'); d.className = 'turn'; d.style.cssText = 'position:fixed;left:-999px;top:0;width:200px;height:50px'; const s = document.createElement('div'); s.className = 'stops'; s.style.width = `${200 + 40 * STEP}px`; for (let i = 0; i < 40; i++) s.append(Object.assign(document.createElement('i'), { style: `left:${i * STEP}px` })); d.append(s); document.body.append(d); d.scrollLeft = 1000; await new Promise((r) => setTimeout(r, 200)); const at = d.scrollLeft; d.remove(); return need(Math.abs(at % STEP) < 1 || STEP - at % STEP < 1, `It stopped at ${at.toFixed(0)} px, which is card ${(at / STEP).toFixed(2)}.`); } },
];
runTests($('tests'), supported ? tests : []);
