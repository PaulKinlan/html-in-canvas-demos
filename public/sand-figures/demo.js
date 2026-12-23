// Sand on a shaken sheet. The letters of a form hold the sheet still, so that's where the sand ends up,
// along with the lines round them where the waves cancel out. The words are never drawn as text.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('plate'), page = $('page'), pitch = $('pitch'), sound = $('sound');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SIDE = 256, GRAINS = SIDE * SIDE, CELL = 2, SPEED = 0.55, SHAKES = 900, STEP = 1 / 60;     // SHAKES: steps of the wave in a second
const REST = 24;                                  // seconds of shaking after you last touched it
/** The length of a wave on the sheet, in CSS pixels. */
const wave = () => 118 - pitch.valueAsNumber * 0.80;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float inkOf(vec4 t) { return max(t.r, max(t.g, t.b)); }
`;
// #region shake
// The sheet. x is its height, y is how fast that's changing, z is how hard it has been shaking here lately and
// w is 1 where ink holds it still. The whole sheet is shaken at once, so waves only start at the letters.
const SHAKE = COMMON + `
uniform sampler2D uWas, uPage; uniform float uTurn, uFast, uFresh, uOn;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), top = textureSize(uWas, 0) - 1; vec4 me = texelFetch(uWas, at, 0); vec2 e = 0.25 / vec2(top + 1);
  float held = uFresh > 0.5 ? smoothstep(0.25, 0.6, max(max(inkOf(texture(uPage, vUv + e)), inkOf(texture(uPage, vUv - e))), max(inkOf(texture(uPage, vUv + e * vec2(1, -1))), inkOf(texture(uPage, vUv + e * vec2(-1, 1)))))) : me.w;
  float l = texelFetch(uWas, max(at - ivec2(1, 0), ivec2(0)), 0).x, r = texelFetch(uWas, min(at + ivec2(1, 0), top), 0).x, u = texelFetch(uWas, max(at - ivec2(0, 1), ivec2(0)), 0).x, d = texelFetch(uWas, min(at + ivec2(0, 1), top), 0).x;
  float v = me.y * (1.0 - uFast * 0.055) + ${(SPEED * SPEED).toFixed(4)} * (l + r + u + d - 4.0 * me.x) + uOn * uFast * uFast * sin(uTurn); v *= 1.0 - held; float h = (me.x + v) * (1.0 - held);
  outColor = vec4(clamp(h, -6.0, 6.0), v, mix(me.z, h * h, uFast * 0.09), held);
}`;
// #endregion shake

// #region sand
// A grain is thrown about as far as the sheet shakes under it, in any direction, and a bit more towards where it
// shakes less. Where the sheet is still it stays put. That's the whole rule.
const MOVE = COMMON + `
uniform sampler2D uSand, uSheet, uPile, uPage, uNear; uniform vec2 uSize; uniform float uOn; uniform vec4 uHand, uPush; uniform float uSeed, uToss, uStart;
// How hard it shakes at a point. Close to the letters the sheet always rattles a little, or the gaps between them would fill up.
float hard(vec2 p) { vec2 u = p / uSize; float ink = smoothstep(0.30, 0.62, inkOf(texture(uPage, u))); return max(sqrt(max(texture(uSheet, u).z * 2.0, 0.0)), 0.62 * smoothstep(0.02, 0.22, texture(uNear, u).x) * uOn) * (1.0 - ink); }
void main() {
  vec4 me = texelFetch(uSand, ivec2(gl_FragCoord.xy), 0); vec2 id = gl_FragCoord.xy, p = me.xy * 512.0 + uSize * 0.5, r = vec2(hash(id + uSeed), hash(id.yx + uSeed * 1.7 + 3.0));
  if (uStart > 0.5) p = vec2(hash(id), hash(id.yx + 9.0)) * uSize;
  float a = hard(p), throwIt = smoothstep(0.10, 0.75, a) * smoothstep(0.2, 0.95, uOn);       // the figure stays when the note stops
   float way = r.x * 6.28318, far = sqrt(-2.0 * log(max(r.y, 0.002)));
  vec2 slope = vec2(hard(p + vec2(3, 0)) - hard(p - vec2(3, 0)), hard(p + vec2(0, 3)) - hard(p - vec2(0, 3))) / 6.0;
  float deep = smoothstep(2.0, 5.5, texture(uPile, p / uSize).x);        // a heap that's too high slides
  p += vec2(cos(way), sin(way)) * far * (throwIt * 2.3 + (0.01 + 0.75 * deep) * uOn) - slope * throwIt * 17.0 * r.y;
  if (uToss > 0.0) p += (vec2(hash(id + uToss), hash(id.yx + uToss * 3.1)) * uSize - p) * 0.3 * r.x;       // each grain has one place to land in each throw
  vec2 d = p - uHand.xy; float near = exp(-dot(d, d) / 900.0) * uHand.w; p += (uPush.xy * (0.7 + 0.6 * r.x) + normalize(d + 0.01) * 2.0) * near;
  p = abs(p); p = uSize - abs(uSize - p); outColor = vec4((clamp(p, vec2(1), uSize - 1.0) - uSize * 0.5) / 512.0, 0, 1);
}`;
const GRAIN_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uSand; uniform vec2 uSize; uniform float uWide, uFlip; flat out float vSeed; ${COMMON}
void main() { ivec2 me = ivec2(gl_VertexID % ${SIDE}, gl_VertexID / ${SIDE}); vec2 at = texelFetch(uSand, me, 0).xy * 512.0 + uSize * 0.5; vSeed = hash(vec2(me)); gl_Position = vec4((at / uSize * 2.0 - 1.0) * vec2(1, uFlip), 0, 1); gl_PointSize = uWide * (uFlip > 0.0 ? 1.0 : 0.75 + 0.6 * vSeed); }`;
const PILE_F = `#version 300 es
precision highp float; out vec4 outColor; uniform float uGrain; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; outColor = vec4(uGrain * max(0.0, 1.0 - dot(p, p)), 0, 0, 1); }`;
const GRAIN_F = `#version 300 es
precision highp float; flat in float vSeed; out vec4 outColor;
void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; float lit = 0.72 + 0.42 * dot(p, vec2(-0.5, -0.65)); vec3 c = mix(vec3(0.93, 0.76, 0.50), mix(vec3(1.0, 0.93, 0.78), vec3(0.62, 0.40, 0.24), step(0.80, vSeed)), step(0.45, vSeed)); float k = 0.92 * smoothstep(1.0, 0.55, r); outColor = vec4(c * lit * k, k); }`;
// #endregion sand

// #region look
const BLUR = `
uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -3; i <= 3; i++) { float k = exp(-float(i * i) / 3.5); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }`;
// The metal: brushed, a little lit by its own shaking, with the page scratched into it so faintly you'd miss it.
const LOOK = COMMON + `
uniform sampler2D uSheet, uPage, uPile; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize, e = 1.0 / vec2(textureSize(uSheet, 0)), f = 1.0 / uSize; vec4 s = texture(uSheet, vUv);
  float dx = texture(uSheet, vUv + vec2(e.x, 0)).x - texture(uSheet, vUv - vec2(e.x, 0)).x, dy = texture(uSheet, vUv + vec2(0, e.y)).x - texture(uSheet, vUv - vec2(0, e.y)).x;
  float brush = noise(vec2(p.x * 0.05, p.y * 1.9)) * 0.6 + noise(vec2(p.x * 0.25, p.y * 4.0)) * 0.4; float shine = exp(-sq((vUv.x * 0.8 + vUv.y * 0.35 - 0.42 + dx * 0.55 + dy * 0.25) * 2.3));
  vec3 c = mix(vec3(0.030, 0.036, 0.052), vec3(0.150, 0.165, 0.205), shine * (0.55 + 0.45 * brush)) * (0.80 + 0.35 * brush); c += vec3(0.16, 0.22, 0.34) * max(-(dx * 0.6 + dy * 0.8), 0.0) * 0.55;
  vec4 t = texture(uPage, vUv); float ink = inkOf(t), lip = inkOf(texture(uPage, vUv + f * 0.8)) - inkOf(texture(uPage, vUv - f * 0.8)); c = mix(c, c * 0.55 + t.rgb * 0.085, ink) + max(lip, 0.0) * vec3(0.10, 0.11, 0.13);
  // The sand as a heap: its shadow on the metal, then its slopes, lit from the top left.
  float h = texture(uPile, vUv).x, sh = texture(uPile, vUv - f * vec2(3.0, 4.0)).x; c *= 1.0 - 0.60 * smoothstep(0.3, 3.5, sh);
  float hx = texture(uPile, vUv + vec2(f.x * 1.4, 0)).x - texture(uPile, vUv - vec2(f.x * 1.4, 0)).x, hy = texture(uPile, vUv + vec2(0, f.y * 1.4)).x - texture(uPile, vUv - vec2(0, f.y * 1.4)).x; float lit = 0.74 + 0.52 * clamp((hx * 0.6 + hy * 0.75) / (1.0 + h * 0.28), -1.0, 1.0);
  vec3 sand = vec3(0.90, 0.70, 0.44) * lit * (0.86 + 0.28 * hash(floor(p * 1.4))); sand = mix(sand, sand * (0.55 + 0.75 * t.rgb / max(ink, 0.05)), ink * 0.75);
  c = mix(c, sand, smoothstep(1.4, 4.2, h) * 0.96); c *= 1.0 - 0.30 * pow(length(vUv - 0.5) * 1.3, 3.0); outColor = vec4(c, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, waves = 0, turn = 0, start = 1, toss = 0, thrown = 1, seed = 0, loud = 0, hand = null, inked = true;
function pointProgram(gl, fragment) {
  const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, GRAIN_V], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return p;
}
function grains(gl, k, p, target, W, H, wide, grain) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null); gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight); gl.useProgram(p); gl.bindVertexArray(k.none);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, target ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); if (target) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.sand.read.tex); const u = (n, ...v) => gl[`uniform${v.length}f`](gl.getUniformLocation(p, n), ...v); gl.uniform1i(gl.getUniformLocation(p, 'uSand'), 0); u('uSize', W, H); u('uWide', wide); u('uGrain', grain); u('uFlip', target ? 1 : -1);
  gl.drawArrays(gl.POINTS, 0, GRAINS); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const scene = pageScene(canvas, page, {
  name: 'sand-figures', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, P = { shake: SHAKE, move: MOVE, blur: BLUR, look: LOOK }, k = { none: gl.createVertexArray() }; for (const n in P) k[n] = sim.program(P[n]);
    k.pileP = pointProgram(gl, PILE_F); k.grainP = pointProgram(gl, GRAIN_F); k.sheet = sim.pair(Math.round(W / CELL), Math.round(H / CELL), 'rgba16f'); k.sand = sim.pair(SIDE, SIDE, 'rgba16f', 'nearest'); k.pile = sim.pair(Math.round(W), Math.round(H), 'rgba16f'); k.near = sim.pair(Math.round(W / 4), Math.round(H / 4)); k.ink = sim.program(COMMON + 'uniform sampler2D uPage; void main() { outColor = vec4(inkOf(texture(uPage, vUv))); }');
    // The metal and the heaps are shaded at two pixels for each CSS pixel. Only the grains on top get all of the screen's.
    const by = Math.min(1, 2 * W / w); k.metal = by < 0.9 ? sim.target(Math.round(w * by), Math.round(h * by), 'rgba8') : null; k.show = sim.program('uniform sampler2D uFrom; void main() { outColor = vec4(texture(uFrom, vUv).rgb, 1); }');
    k.free = () => { if (k.metal) sim.free(k.metal); gl.deleteProgram(k.show.p); sim.free(k.sheet, k.sand, k.pile, k.near); gl.deleteProgram(k.ink.p); for (const n in P) gl.deleteProgram(k[n].p); gl.deleteProgram(k.pileP); gl.deleteProgram(k.grainP); gl.deleteVertexArray(k.none); }; start = 1; inked = true; calm = 0; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H, w }) {
    const uSize = [W, H], many = 65536 / (W * H); if (changed || start) { inked = true; sim.run(k.ink, k.near.read, { uPage: tex }); for (const uStep of [[4 / W, 0], [0, 4 / H]]) { sim.run(k.blur, k.near.write, { uFrom: k.near.read, uStep }); k.near.swap(); } }
    clock += dt; calm += dt; loud += ((clock > 0.5 && calm < REST - 2 ? 1 : 0) - loud) * (1 - Math.exp(-dt * 3));
    const fast = 2 * Math.PI * SPEED * CELL / wave(); waves = Math.min(SHAKES / 6, waves + dt * SHAKES);
    for (; waves >= 1; waves--) { turn = (turn + fast) % (2 * Math.PI); sim.run(k.shake, k.sheet.write, { uWas: k.sheet.read, uPage: tex, uTurn: turn, uFast: fast, uFresh: inked ? 1 : 0, uOn: loud }); k.sheet.swap(); inked = false; }
    owed = Math.min(0.2, owed + dt); if (start) owed = STEP;
    for (; owed >= STEP; owed -= STEP) { sim.run(k.move, k.sand.write, { uSand: k.sand.read, uSheet: k.sheet.read, uPile: k.pile.read, uPage: tex, uNear: k.near.read, uOn: loud, uSize, uSeed: (seed = (seed + 0.6180339) % 7), uStart: start, uToss: toss > 0 ? thrown : 0, uHand: hand ? [hand.x, hand.y, 0, 1] : [0, 0, 0, 0], uPush: hand ? [hand.dx, hand.dy, 0, 0] : [0, 0, 0, 0] }); k.sand.swap(); start = 0; toss -= STEP; if (hand) { hand.dx *= 0.5; hand.dy *= 0.5; } }
    if (hand && !hand.held) hand = null;
    grains(sim.gl, k, k.pileP, k.pile.write, W, H, 3, 1.15 / Math.max(many, 0.12) * 0.25); k.pile.swap();
    sim.run(k.blur, k.pile.write, { uFrom: k.pile.read, uStep: [1 / W, 0] }); k.pile.swap(); sim.run(k.blur, k.pile.write, { uFrom: k.pile.read, uStep: [0, 1 / H] }); k.pile.swap();
    sim.run(k.look, k.metal, { uSheet: k.sheet.read, uPage: tex, uPile: k.pile.read, uSize }); if (k.metal) sim.run(k.show, null, { uFrom: k.metal }); grains(sim.gl, k, k.grainP, null, W, H, 1.45 * w / W, 1);
    return calm < REST || !!hand;
  },
});
// #endregion run

// #region controls
let audio = null, tone = null;
const wake = () => { calm = 0; hum(); scene.wake(); };
/** The note the sheet is shaken at, if you want to hear it. It stops when the shaking does. */
function hum() {
  if (!sound.checked) { tone?.gain.gain.setTargetAtTime(0, audio.currentTime, 0.08); return; }
  if (!audio) { audio = new AudioContext(); const o = audio.createOscillator(), gain = audio.createGain(); gain.gain.value = 0; o.type = 'triangle'; o.connect(gain).connect(audio.destination); o.start(); tone = { o, gain }; }
  audio.resume(); const t = audio.currentTime; tone.o.frequency.setTargetAtTime(15000 / wave(), t, 0.05); tone.gain.gain.cancelScheduledValues(t); tone.gain.gain.setTargetAtTime(0.10, t, 0.1); tone.gain.gain.setTargetAtTime(0, t + REST - 3, 0.6);
}
pitch.addEventListener('input', wake); sound.addEventListener('change', wake); $('toss').addEventListener('click', () => { toss = 0.5; thrown = 1 + Math.random() * 9; wake(); });
page.addEventListener('input', wake); page.addEventListener('submit', (e) => e.preventDefault());
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
dragDraws(canvas);
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest('input, button, label, h2')) return; const [x, y] = spot(e); hand = { x, y, dx: 0, dy: 0, held: true }; wake(); });
canvas.addEventListener('pointermove', (e) => { if (!hand) return; const [x, y] = spot(e); Object.assign(hand, { dx: x - hand.x, dy: y - hand.y, x, y }); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (hand) hand.held = false; });
// #endregion controls
window.__sand = { get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; }, get audio() { return audio; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the sheet is held', expect: 'pass', why: 'Draw white text with no background and count the pixels that would hold the sheet still and the ones that would leave it free',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff;font:900 60px/70px system-ui">Hold</div>', 240, 70), { data } = pixels(f); let held = 0, free = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 150) held++; else if (data[i] < 20) free++; return need(held > 500 && free > held, `${held} pixels are held and ${free} are free.`); } },
  { name: 'Between two clamps a shaken string has still points where the sum says', expect: 'pass', why: 'Run the same wave rule along a line of 241 points held at both ends, shaken as a whole, and compare its still points with the sum for a string, 1 - cos(k(x - L/2)) / cos(kL/2) = 0',
    run: async () => {
      const n = 241, k = 2 * Math.PI / 44, w = 2 * Math.asin(SPEED * Math.sin(k / 2)); let a = new Float64Array(n), v = new Float64Array(n), most = new Float64Array(n);
      for (let t = 0; t < 24000; t++) { const ramp = Math.min(1, t / 6000), old = a.slice(); for (let i = 1; i < n - 1; i++) { v[i] = v[i] * (1 - w * 0.02) + SPEED * SPEED * (old[i - 1] + old[i + 1] - 2 * old[i]) + ramp * w * w * Math.sin(t * w); a[i] = old[i] + v[i]; } if (t > 22000) for (let i = 0; i < n; i++) most[i] = Math.max(most[i], Math.abs(a[i])); }
      const still = []; for (let i = 2; i < n - 2; i++) if (most[i] < most[i - 1] && most[i] <= most[i + 1]) still.push(i);
      const L = n - 1, sum = (x) => 1 - Math.cos(k * (x - L / 2)) / Math.cos(k * L / 2), want = []; for (let x = 2; x < L - 2; x += 0.05) if (sum(x) * sum(x + 0.05) < 0) want.push(x);
      const off = Math.max(...want.map((x) => Math.min(...still.map((y) => Math.abs(x - y))))); return need(want.length > 2 && off < 3, `${want.length} still points, the furthest ${off.toFixed(1)} points from the sum.`);
    } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The sheet is held in the new places from the next step',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Hold</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Held'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
