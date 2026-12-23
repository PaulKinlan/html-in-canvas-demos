// A page in the dark. A tap sends out a wave, the wave bounces off the letters and the controls, and
// whatever it touches lights up for a while. The page's own picture is the wall that the waves hit.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('dark'), page = $('page'), pitch = $('pitch'), sound = $('sound');
const CELL = 2, SPEED = 250, STEP = 1 / 240;      // CSS pixels in a cell, CSS pixels a second, seconds in a step
const MANY = 6;

// #region wave
// The wave equation on a grid. x is the height of the wave, y is how it's changing, z is how brightly
// the page is lit here and w is how much of the page is here. The page holds the wave at zero, so it bounces.
const WAVE = `
uniform sampler2D uWas, uPage; uniform vec2 uSize; uniform vec4 uPing[${MANY}]; uniform float uFresh, uLong;
float ink(vec2 p) { vec4 t = texture(uPage, p); return max(t.r, max(t.g, t.b)); }
void main() {
  vec2 e = 1.0 / vec2(textureSize(uWas, 0)); vec4 me = texture(uWas, vUv);
  vec4 l = texture(uWas, vUv - vec2(e.x, 0)), r = texture(uWas, vUv + vec2(e.x, 0)), u = texture(uWas, vUv - vec2(0, e.y)), d = texture(uWas, vUv + vec2(0, e.y));
  float wall = uFresh > 0.5 ? smoothstep(0.15, 0.6, max(max(ink(vUv + e * 0.25), ink(vUv - e * 0.25)), max(ink(vUv + e * vec2(0.25, -0.25)), ink(vUv + e * vec2(-0.25, 0.25))))) : me.w;
  vec2 px = vUv * uSize; float push = 0.0;
  for (int i = 0; i < ${MANY}; i++) {                        // a ping is a short burst, one and a half waves long
    vec4 p = uPing[i]; float turns = p.z * ${SPEED}.0 / uLong; if (p.z < 0.0 || turns > 1.5) continue;
    vec2 a = px - p.xy; float wide = uLong * 0.24; push += p.w * sin(turns * 6.2832) * sin(turns / 1.5 * 3.1416) * exp(-dot(a, a) / (wide * wide));
  }
  const float C = ${(SPEED / CELL * STEP).toFixed(5)};
  float v = me.y + (l.x + r.x + u.x + d.x - 4.0 * me.x) * C * C + push * 7.0 / uLong;
  v += ((l.y + r.y + u.y + d.y) * 0.25 - me.y) * 0.05;        // a little thickness, or a coarse grid leaves combs behind
  // The sides soak the wave up, so only the page sends anything back.
  vec2 side = min(px, uSize - px); float soak = smoothstep(26.0, 0.0, min(side.x, side.y));
  v *= 1.0 - 0.0048 - soak * 0.10; float h = (me.x + v) * (1.0 - wall);
  // A wave that meets the page lights it. The light then creeps in from the edges of thick letters, and fades.
  float hits = max(max(abs(l.x), abs(r.x)), max(abs(u.x), abs(d.x))) * wall;
  float creep = max(max(l.z * l.w, r.z * r.w), max(u.z * u.w, d.z * d.w)) * 0.975 * wall;
  float lit = max(me.z * ${Math.exp(-STEP / 2.6).toFixed(6)}, max(1.0 - exp(-hits * 9.0), creep));
  outColor = vec4(clamp(h, -4.0, 4.0), v * (1.0 - wall), lit, wall);
}`;
// #endregion wave

// #region look
// The lit ink, small, then blurred one way and the other: the glow round the letters.
const LIT = `
uniform sampler2D uWave, uPage;
void main() { vec2 e = 0.25 / vec2(textureSize(uWave, 0)); vec3 c = vec3(0); for (int i = 0; i < 4; i++) c += texture(uPage, vUv + e * vec2(float(i & 1) * 4.0 - 2.0, float(i >> 1) * 4.0 - 2.0)).rgb; outColor = vec4(c * 0.25 * texture(uWave, vUv).z, 1); }`;
const BLUR = `
uniform sampler2D uFrom; uniform vec2 uStep;
void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 9.0); s += texture(uFrom, vUv + uStep * float(i)).rgb * k; w += k; } outColor = vec4(s / w, 1); }`;
const LOOK = `
uniform sampler2D uWave, uPage, uGlow; uniform vec2 uSize;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
void main() {
  vec2 e = 1.0 / vec2(textureSize(uWave, 0)), f = 0.8 / uSize; vec4 w = texture(uWave, vUv), t = texture(uPage, vUv);
  float dx = texture(uWave, vUv + vec2(e.x, 0)).x - texture(uWave, vUv - vec2(e.x, 0)).x, dy = texture(uWave, vUv + vec2(0, e.y)).x - texture(uWave, vUv - vec2(0, e.y)).x;
  // The water: lit from the top left, so each ring has a bright side and a dark side.
  float loud = 1.0 / (0.30 + abs(w.x) + abs(dx) + abs(dy)), slope = -(dx * 0.6 + dy * 0.8) * loud, up = max(slope, 0.0), x = w.x * loud, high = max(x, 0.0);
  float there = smoothstep(0.002, 0.05, abs(w.x) + abs(dx) + abs(dy));
  vec3 water = vec3(0.008, 0.014, 0.030) * (1.25 - length(vUv - vec2(0.5, 0.42)));
  water += there * (vec3(0.02, 0.32, 0.54) * high + vec3(0.40, 0.95, 1.0) * up * up * 2.4 + vec3(0.02, 0.05, 0.20) * max(-x, 0.0));
  vec2 around = vec2(0); float near = 0.0;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 o = vec2(cos(a), sin(a)); near = max(near, texture(uWave, vUv + o * e * 1.6).z); }
  if (near > 0.01) for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; vec2 o = vec2(cos(a), sin(a)); vec4 s = texture(uPage, vUv + o * f); around += o * max(s.r, max(s.g, s.b)); }
  float lit = max(w.z, near), ink = max(t.r, max(t.g, t.b)), edge = min(1.0, length(around) * 0.55);
  float ember = 0.055;                                     // never quite black, so the page isn't mistaken for a blank canvas
  vec3 tint = t.rgb / max(ink, 0.05);
  vec3 col = water * (1.0 - ink * 0.9) + t.rgb * (ember + 1.25 * lit * lit) + tint * edge * step(0.04, ink) * lit * 0.8;
  col += texture(uGlow, vUv).rgb * 0.42 * (1.0 - ink * 0.7);
  col = 1.0 - exp(-col * 1.5);
  outColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 190.0, 1);
}`;
// #endregion look

// #region echo
// The sound. The ping goes out, and each thing on the page answers when the wave would have reached it and
// come back. Low is the heading, high is the button. Left and right are where it is.
const VOICES = { H2: [110, 'triangle', 1.1], INPUT: [330, 'sine', 0.5], range: [440, 'sine', 0.5], checkbox: [554, 'square', 0.18], BUTTON: [740, 'triangle', 0.35] };
let audio = null, out = null;
function tone(freq, type, long, at, loud, pan, bend = 1) {
  const o = audio.createOscillator(), g = audio.createGain(), p = audio.createStereoPanner(), t = audio.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * bend, t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  p.pan.value = pan; o.connect(g).connect(p).connect(out); o.start(t); o.stop(t + long + 0.05);
}
function listen(x, y, loud) {
  if (!sound.checked) return;
  if (!audio) {
    audio = new AudioContext(); out = audio.createGain(); const wet = audio.createDelay(1), back = audio.createGain(), dull = audio.createBiquadFilter();
    wet.delayTime.value = 0.23; back.gain.value = 0.38; dull.frequency.value = 1500; out.connect(audio.destination); out.connect(wet); wet.connect(dull).connect(back).connect(wet); back.connect(audio.destination);
  }
  audio.resume();
  const W = page.offsetWidth, high = 1.5 - pitch.valueAsNumber / 100;
  tone(880 * high, 'sine', 0.35, 0, 0.16 * loud, x / W * 2 - 1, 0.92);
  for (const el of page.querySelectorAll('h2, input, button')) {
    const b = boxOf(el), dx = Math.max(b.x - x, 0, x - b.x - b.w), dy = Math.max(b.y - y, 0, y - b.y - b.h), d = Math.hypot(dx, dy), [freq, type, long] = VOICES[el.type] ?? VOICES[el.tagName];
    tone(freq * high, type, long, 0.06 + 2 * d / SPEED * 0.6, loud * (type === 'square' ? 0.05 : 0.2) / (1 + d / 130), (b.x + b.w / 2) / W * 1.6 - 0.8);
  }
}
function boxOf(el) { const r = el.getBoundingClientRect(), c = canvas.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; }
// #endregion echo

// #region pings
const pings = [];
let calm = 0, clock = 0, next = 0.5, opening = 0;
/** Send a wave out from a point, in the canvas's CSS pixels. */
function ping(x, y, loud = 1, heard = true) {
  pings.push({ x, y, age: 0, loud }); if (pings.length > MANY) pings.shift();
  calm = 0; if (heard) listen(x, y, loud); scene.wake();
}
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { opening = 9; if (e.target.id !== 'send') ping(...spot(e)); });
// Every letter you type is a small ping from the caret, so you see what you're typing by its own light.
function caret(el) {
  const b = boxOf(el);
  if (el.isContentEditable) { const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0).getClientRects()[0] : null, c = canvas.getBoundingClientRect(); return r ? [r.left - c.left, r.top - c.top + r.height / 2] : [b.x + 20, b.y + 30]; }
  if (el.type === 'range') return [b.x + 20 + (b.w - 40) * (el.value - el.min) / (el.max - el.min), b.y + b.h / 2];
  if (el.type === 'text') { const g = caret.ctx ??= document.createElement('canvas').getContext('2d'); g.font = getComputedStyle(el).font; return [Math.min(b.x + b.w - 12, b.x + 18 + g.measureText(el.value.slice(0, el.selectionStart)).width), b.y + b.h / 2]; }
  return [b.x + 22, b.y + b.h / 2];
}
page.addEventListener('input', (e) => ping(...caret(e.target), 0.55, false));
page.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) ping(...caret(e.target), 0.7); });
page.addEventListener('submit', (e) => e.preventDefault());
$('send').addEventListener('click', () => { opening = 9; const b = boxOf($('send')); ping(b.x + b.w / 2, b.y - 16, 2); ping(b.x + b.w / 2, b.y + b.h / 2, 0.6, false); });     // its border is a wall, so one wave starts outside it
// #endregion pings

// #region run
let owed = 0, inked = true, writing = 0;
const scene = pageScene(canvas, page, {
  name: 'sonar-page', status: $('status'),
  setup({ sim, W, H }) {
    const k = { wave: sim.program(WAVE), look: sim.program(LOOK), lit: sim.program(LIT), blur: sim.program(BLUR), glow: sim.pair(Math.round(W / 4), Math.round(H / 4)), grid: sim.pair(Math.round(W / CELL), Math.round(H / CELL), 'rgba16f') };
    k.free = () => { sim.free(k.grid, k.glow); for (const p of [k.wave, k.look, k.lit, k.blur]) sim.gl.deleteProgram(p.p); };
    inked = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    if (changed) { inked = true; calm = Math.min(calm, 4.5); }
    clock += dt; calm += dt; owed = Math.min(0.1, owed + dt);
    if (opening < 3 && clock > next) { const [x, y] = [[0.86, 0.50], [0.12, 0.93], [0.60, 0.04]][opening++]; next = clock + 1.9; ping(W * x, H * y, 1, false); }
    // A focused field keeps a quiet ping going, so it never goes dark while you're using it.
    const el = document.activeElement;
    if (page.contains(el) && el.matches('h2, input[type=text]') && clock - writing > 1.6 && calm > 1.6) { writing = clock; ping(...caret(el), 0.5, false); }
    const long = 58 - pitch.valueAsNumber * 0.42;
    for (; owed >= STEP; owed -= STEP) {
      const list = new Float32Array(MANY * 4).fill(-1); pings.forEach((p, i) => { list.set([p.x, p.y, p.age, p.loud], i * 4); p.age += STEP; });
      sim.run(k.wave, k.grid.write, { uWas: k.grid.read, uPage: tex, uSize: [W, H], 'uPing[0]': { list, size: 4 }, uFresh: inked ? 1 : 0, uLong: long }); k.grid.swap(); inked = false;
    }
    while (pings.length && pings[0].age > 1) pings.shift();
    sim.run(k.lit, k.glow.read, { uWave: k.grid.read, uPage: tex });
    sim.run(k.blur, k.glow.write, { uFrom: k.glow.read, uStep: [1 / k.glow.w, 0] }); sim.run(k.blur, k.glow.read, { uFrom: k.glow.write, uStep: [0, 1 / k.glow.h] });
    sim.run(k.look, null, { uWave: k.grid.read, uPage: tex, uGlow: k.glow.read, uSize: [W, H] });
    return calm < 9 || opening < 3 || page.contains(el) && el.matches('h2, input[type=text]');
  },
});
// #endregion run
window.__sonar = { ping, get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; }, caret, get audio() { return audio; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page is a wall: its picture has gaps where a wave can pass', expect: 'pass', why: 'Draw a line of text with no background and count the columns of pixels with no ink in them, and the ones with some',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:60px;color:#fff;font:900 50px/60px system-ui">I II I</div>', 200, 60), { data, width, height } = pixels(f);
      let open = 0, shut = 0; for (let x = 0; x < width; x++) { let any = false; for (let y = 0; y < height; y++) any ||= data[(y * width + x) * 4 + 3] > 120; if (any) shut++; else open++; }
      return need(open > 20 && shut > 20, `${shut} columns stop a wave and ${open} let it through.`);
    } },
  { name: 'Typing a letter raises one paint event for the page', expect: 'pass', why: 'Change the value of an input in a drawable element and read changedElements. The new letters are walls from the next step on',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:60px"><input style="all:revert;width:150px" value="hell"></div>', 200, 60); await tick(); await tick();
      const got = await namedBy(f, () => { f.el.firstChild.value = 'hello'; });
      return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the input in it.` : 'No paint event named the element.');
    } },
  { name: 'The caret in an editable heading has a place on the page', expect: 'pass', why: 'Ask a Range near the end of a word in a drawn element for its box, and compare it with the box of the element',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:60px;font:900 40px/60px system-ui">echo</div>', 200, 60), r = document.createRange(); r.setStart(f.el.firstChild, 3); r.setEnd(f.el.firstChild, 4);
      const a = r.getClientRects()[0], b = f.el.getBoundingClientRect(), x = a.left - b.left;
      return need(x > 30 && x < 150, `The last letter starts ${x.toFixed(0)} px from the left of the element.`);
    } },
];
runTests($('tests'), supported ? tests : []);
