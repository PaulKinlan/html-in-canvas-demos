// A paper lantern with a live form on it. Let it go and the picture of what you wrote goes up with it, over a
// lake that mirrors everything. Tap one in the sky and it comes back down with its words.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('lake'), form = $('paper'), wish = $('wish'), go = $('go'), list = $('sky'), said = $('said');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const MOST = 9, CROWD = 170, REST = 45, UP = 9;            // your lanterns, everyone else's, seconds until it all stops, and how long one takes to rise

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region lantern
// One lantern, or the crowd. The crowd has no list anywhere: each one's place is worked out from its number and the time.
const LANTERN_V = `#version 300 es
precision highp float; precision highp int; uniform vec2 uSize; uniform vec4 uAt; uniform float uCrowd, uTime, uFlip, uFar; out vec2 vP; flat out vec2 vSeed; ${COMMON}
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vec4 at = uAt; vSeed = vec2(uAt.w, uFar);
  if (uCrowd > 0.5) {
    // gfx-allow: shader-hash one value for each lantern, worked out from its number
    float n = float(gl_InstanceID); vec3 r = fract(sin(vec3(n * 12.9898 + 1.7, n * 78.233 + 4.1, n * 37.719 + 9.2)) * 43758.5453); float deep = pow(r.x, 1.7), t = fract(r.y + uTime * mix(0.0045, 0.016, deep)); float big = mix(2.2, 15.0, deep) * mix(1.0, 0.62, t);
    at = vec4((r.z * 1.3 - 0.15 + 0.035 * sin(uTime * 0.13 + n) + t * 0.10) * uSize.x, uFar - 8.0 - pow(t, 0.85) * (uFar + 30.0), big, n); vSeed = vec2(n, smoothstep(0.0, 0.05, t));
  }
  float a = 0.07 * sin(uTime * 0.9 + at.w * 2.4) * step(at.z, 110.0); vP = c * 2.5; vec2 p = at.xy + mat2(cos(a), sin(a), -sin(a), cos(a)) * (c * 2.5 * at.z); gl_Position = vec4((p / uSize * 2.0 - 1.0) * vec2(1, uFlip), 0, 1);
}`;
const LANTERN_F = `#version 300 es
precision highp float; in vec2 vP; flat in vec2 vSeed; out vec4 outColor; uniform sampler2D uPaper; uniform float uTime, uCrowd, uWritten, uFold, uGlow; ${COMMON}
void main() {
  vec2 p = vP; float flick = 0.90 + 0.10 * noise(vec2(uTime * 5.0, vSeed.x * 7.0)) + 0.06 * sin(uTime * 13.0 + vSeed.x); p.y = 1.0 - (1.0 - p.y) / uFold;
  float w = 0.80 * (p.y < -0.45 ? sqrt(max(0.0, 1.0 - pow((-p.y - 0.45) / 0.55, 2.4))) : mix(1.0, 0.80, pow((p.y + 0.45) / 1.45, 1.6))), u = p.x / max(w, 0.02), px = fwidth(p.x);
  float body = smoothstep(px, -px, abs(p.x) - w) * smoothstep(1.0 + px, 1.0 - px, abs(p.y)); vec2 f = p - vec2(0, 0.88); float hot = exp(-dot(f * vec2(1.1, 0.72), f * vec2(1.1, 0.72)) * 1.15), round = sqrt(max(0.0, 1.0 - u * u));
  float rib = 1.0 - 0.10 * smoothstep(0.16, 0.0, abs(fract(u * (1.0 + 0.25 * abs(u)) * 2.5 + 0.5) - 0.5)); float grain = 0.93 + 0.14 * noise(p * vec2(9.0, 26.0) + vSeed.x) * step(uCrowd, 0.5) + 0.05 * noise(p * 60.0);
  vec3 c = mix(vec3(0.86, 0.23, 0.045), vec3(1.0, 0.70, 0.29), clamp(hot * 1.15 + 0.30 * round, 0.0, 1.0)) * (0.44 + 1.05 * hot + 0.20 * round) * rib * grain * flick; c += vec3(1.0, 0.82, 0.5) * pow(hot, 7.0) * 0.8 * flick;
  if (uWritten > 0.0) { vec2 at = (p - vec2(0, 0.06)) / vec2(1.44, 1.62) + 0.5; vec4 ink = textureLod(uPaper, clamp(at, 0.0, 1.0), 0.0) * step(max(abs(at.x - 0.5), abs(at.y - 0.5)), 0.5); if (uWritten > 1.5) ink = texture(uPaper, clamp(at, 0.0, 1.0)) * step(at.y, 0.61); c = mix(c, c * 0.16 + ink.rgb * 0.25, ink.a * 0.95); }
  float rim = smoothstep(0.90, 0.97, p.y) * body; c = mix(c, vec3(0.20, 0.07, 0.02), rim * 0.8);
  // Its light on the haze round it.
  float d = length(vP * vec2(1.05, 0.86) - vec2(0, 0.2)); vec3 halo = vec3(1.0, 0.36, 0.09) * (0.20 * exp(-d * d * 0.75) + 0.05 * exp(-d * 1.1)) * smoothstep(2.4, 1.2, d) * flick * uGlow; float seen = uCrowd > 0.5 ? vSeed.y : 1.0;
  outColor = vec4(c * body + halo * (1.0 - body), body) * seen;
}`;
// #endregion lantern

// #region place
// The sky and the hills. Nothing in here moves, so it's drawn once.
const SKY = COMMON + `
uniform vec2 uSize; uniform float uFar;
void main() {
  vec2 p = vUv * uSize; float h = p.y / uFar; vec3 c = mix(vec3(0.008, 0.012, 0.040), vec3(0.060, 0.050, 0.105), pow(h, 1.6)) + vec3(0.34, 0.12, 0.035) * pow(h, 7.0) * 0.55;
  float milk = noise(p * 0.012 + 3.0) * 0.6 + noise(p * 0.035) * 0.4, band = exp(-sq((p.x * 0.5 + p.y - uFar * 0.62) / 95.0)); c += vec3(0.050, 0.050, 0.095) * band * milk * milk * 1.5;
  vec2 g = p / 9.0, i = floor(g); float s = hash(i), r = length((fract(g) - 0.2 - 0.6 * vec2(hash(i + 7.0), hash(i + 13.0))) * 9.0); c += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash(i + 3.0)) * step(0.80, s) * exp(-r * r * 2.2) * (s - 0.78) * 4.0 * (1.0 - h * 0.7);
  for (int k = 0; k < 3; k++) { float f = float(k), top = uFar - (46.0 - f * 13.0) * (0.35 + 1.1 * noise(vec2(p.x * (0.009 + 0.005 * f) + f * 17.0, f))) - 5.0 * noise(vec2(p.x * 0.09, f + 4.0)) - 3.0 * step(1.5, f) * noise(vec2(p.x * 0.6, 9.0)); c = mix(c, vec3(0.030, 0.026, 0.050) / (1.0 + f * 1.3), smoothstep(-0.6, 0.6, p.y - top)); }
  float shore = exp(-sq((p.y - uFar + 3.5) / 1.5)) * step(0.72, hash(vec2(floor(p.x / 5.0), 2.0))); c += vec3(1.0, 0.55, 0.2) * shore * 0.9 * exp(-sq(mod(p.x, 5.0) - 2.5) / 0.8);
  outColor = vec4(c, 1);
}`;
const LAKE = COMMON + `
uniform sampler2D uSky; uniform vec2 uSize; uniform float uFar, uTime; uniform vec3 uNear;
void main() {
  vec2 p = vUv * uSize; vec3 c;
  if (p.y < uFar) c = texture(uSky, vec2(vUv.x, p.y / uFar)).rgb;
  else {
    // The lake is the sky upside down. The ripples get bigger towards you.
    float d = p.y - uFar, near = d / (uSize.y - uFar); float deep = 300.0 / (d + 22.0); vec2 r = vec2((p.x - uSize.x * 0.5) * 0.022 / (0.35 + near), deep * 6.0); float a = noise(r + vec2(uTime * 0.25, uTime * 0.9)) - 0.5, b = noise(r * vec2(2.2, 2.7) + vec2(uTime * -0.3, uTime * 1.5)) - 0.5;
    vec2 q = vec2(p.x + (a * 15.0 + b * 9.0) * (0.12 + near), uFar - d * 1.35 + (a + b) * 16.0 * near - 1.0); vec3 m = vec3(0); for (int i = -2; i <= 2; i++) m += texture(uSky, vec2(q.x / uSize.x, clamp((q.y + float(i) * (1.0 + 9.0 * near)) / uFar, 0.0, 1.0))).rgb; c = m * 0.2 * mix(0.78, 0.42, near) + vec3(0.004, 0.007, 0.016);
    vec2 l = (vec2(p.x + a * 40.0, p.y) - uNear.xy) / vec2(105.0, 60.0); c += vec3(1.0, 0.40, 0.10) * uNear.z * exp(-dot(l, l)) * (0.20 + 0.55 * smoothstep(0.02, 0.35, a + b * 0.7)) * 0.55;
  }
  c *= 1.0 - 0.32 * pow(length(vUv - vec2(0.5, 0.45)) * 1.35, 3.0); c = c * (1.0 + c * 0.12) / (1.0 + c * 0.25); outColor = vec4(pow(max(c, 0.0), vec3(0.80)) + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion place

// #region flight
let clock = 0, calm = 0, open = 1, keep = null, dirty = true;
const sky = [];                                                    // your lanterns: { words, age, spot, tex, back }
const gone = [];     // lanterns whose picture can be freed, at the next frame
const smooth = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
const home = (W, H) => [W / 2, H - 172, 150];                      // where the one you write on hangs, and half its height
/** Where a lantern is. It leaves slowly, goes up and away, and ends up hanging about in its own part of the sky. */
function where(l, W, H, far) {
  const [x, y, s] = home(W, H), t = Math.min(1, l.age / UP), up = 1 - (1 - t) ** 2.2, away = smooth(Math.min(1, t * 1.15)), spots = 3, col = l.spot % spots, row = Math.floor(l.spot / spots);
  const tx = W * (0.19 + col * 0.31) + (row % 2 ? 16 : -8), ty = far * (0.17 + row * 0.235) + (col % 2 ? 20 : 0);
  return [mix(x, tx, away) + Math.sin(l.age * 0.55 + l.spot) * 7 * t, mix(y, ty, smooth(t) * 0.35 + up * 0.65) + Math.sin(l.age * 0.8 + l.spot * 2) * 4 * t, mix(s, 31 - row * 2.5, up)];
}
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
/** A copy of the form as it is now, for a lantern to carry. It has mipmaps, because it's going to get small. */
function picture(sim, k, page) { const gl = sim.gl, t = sim.target(400, 480); sim.run(k.copy, t, { uPage: page }); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); return t; }
const scene = pageScene(canvas, form, {
  name: 'sky-lanterns', status: $('status'),
  geometry: ({ W, H }) => { const [x, y, s] = home(W, H); return new DOMMatrix().translate(x - s * 0.72, y + s * 0.06 - s * 0.81).scale(s * 1.44 / form.offsetWidth, s * 1.62 / form.offsetHeight); },
  setup({ sim, W, H }) {
    const gl = sim.gl, by = Math.min(1.6, devicePixelRatio), far = Math.round(H * 0.62), k = { far, sky: sim.program(SKY), lake: sim.program(LAKE), copy: sim.program('uniform sampler2D uPage; void main() { outColor = texture(uPage, vUv); }'), one: program(gl, LANTERN_V, LANTERN_F), none: gl.createVertexArray() };
    k.still = sim.target(Math.round(W * by), Math.round(far * by)); k.air = sim.target(Math.round(W * by), Math.round(far * by)); sim.run(k.sky, k.still, { uSize: [W, far], uFar: far });
    for (const l of sky) if (l.tex && !gl.isTexture(l.tex.tex)) l.tex = null; k.free = () => { sim.free(k.still, k.air); for (const n of ['sky', 'lake', 'copy', 'one']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.none); }; return k;
  },
  frame({ sim, kit: k, page, dt, W, H }) {
    const gl = sim.gl, far = k.far; clock += dt; calm += dt; for (const l of gone.splice(0)) if (l.tex) sim.free(l.tex); if (keep) { keep.tex = picture(sim, k, page); keep.go(); keep = null; }
    sim.run(k.copy, k.air, { uPage: k.still }); open = Math.min(1, open + dt / 0.9);
    const draw = (to, size, at, o = {}) => {
      const u = k.one.at; gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fbo ?? null); gl.viewport(0, 0, to?.w ?? gl.drawingBufferWidth, to?.h ?? gl.drawingBufferHeight); gl.useProgram(k.one.p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, (o.tex ?? k.still).tex); gl.uniform1i(u('uPaper'), 0); gl.uniform2f(u('uSize'), ...size); gl.uniform4f(u('uAt'), ...at); gl.uniform1f(u('uCrowd'), o.crowd ? 1 : 0); gl.uniform1f(u('uTime'), clock); gl.uniform1f(u('uFlip'), to ? 1 : -1); gl.uniform1f(u('uFar'), far); gl.uniform1f(u('uWritten'), o.written ?? 0); gl.uniform1f(u('uFold'), o.fold ?? 1); gl.uniform1f(u('uGlow'), o.glow ?? 1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, o.crowd ? CROWD : 1); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    draw(k.air, [W, far], [0, 0, 1, 0], { crowd: true });
    for (const l of [...sky]) { l.age = l.back ? Math.max(0, l.age - dt * l.back) : l.age + dt; if (l.back && !l.age) { landed(l); if (l.tex) sim.free(l.tex); } }
    const mine = sky.map((l) => ({ l, at: [...where(l, W, H, far), l.spot + 0.5] })).sort((a, b) => a.at[2] - b.at[2]);
    for (const { l, at } of mine) draw(k.air, [W, far], at, { tex: l.tex, written: l.tex ? 2 : 0 });
    const [x, y, s] = home(W, H); sim.run(k.lake, null, { uSky: k.air, uSize: [W, H], uFar: far, uTime: clock, uNear: [x, y + s * 0.7, open] });
    if (open > 0.02) draw(null, [W, H], [x, y, s, 0.2], { tex: page, written: 1, fold: 0.12 + 0.88 * smooth(open), glow: 0.8 * open });
    for (const { l, at } of mine) if (at[1] + at[2] * 1.1 > far) draw(null, [W, H], at, { tex: l.tex, written: l.tex ? 2 : 0 });      // still low enough to be in front of the water
    return !reduced.matches && calm < REST || sky.some((l) => l.back || l.age < (reduced.matches ? 0.5 : UP)) || open < 1;
  },
});
// #endregion flight

// #region letting-go
const words = () => wish.value.trim();
function letGo() {
  if (keep || !words()) { wish.focus({ preventScroll: true }); return; }
  if (sky.filter((l) => !l.back).length >= MOST) { const last = sky.sort((a, b) => b.age - a.age).shift(); gone.push(last); }                      // the oldest one has gone too far to see
  const used = new Set(sky.map((l) => l.spot)), order = [4, 0, 5, 7, 2, 3, 8, 1, 6], l = { words: words(), age: reduced.matches ? UP : 0, spot: order.find((i) => !used.has(i)) ?? 4, tex: null, back: 0 };
  // Keep the picture first and clear the field after, so that the words are still on it when it leaves.
  l.go = () => { sky.push(l); wish.value = ''; open = 0; show(`“${l.words}” is on its way up.`); }; keep = l; calm = 0; go.blur(); if (scene.stage) scene.wake(); else l.go();
}
/** Bring one back down. When it arrives its words go in the field again. */
function catchIt(l) { if (sky.some((o) => o.back) || !sky.includes(l)) return; l.back = scene.stage && !reduced.matches ? Math.min(l.age, UP) / 1.1 : 1e9; l.age = Math.min(l.age, UP); calm = 0; if (scene.stage) scene.wake(); else landed(l); }
function landed(l) { sky.splice(sky.indexOf(l), 1); wish.value = l.words; open = 1; show(`You caught “${l.words}”.`); }
function show(text) { said.textContent = text; list.replaceChildren(...sky.map((l) => { const li = document.createElement('li'), b = document.createElement('button'); b.textContent = `Catch “${l.words}”`; b.addEventListener('click', () => catchIt(l)); li.append(b); return li; })); $('none').hidden = !!sky.length; }
form.addEventListener('submit', (e) => { e.preventDefault(); letGo(); });
form.addEventListener('input', () => { calm = 0; scene.wake(); });
wish.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); letGo(); } });
canvas.addEventListener('click', (e) => {
  calm = 0; scene.wake(); if (e.target !== canvas || !scene.kit) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, near = 1;
  for (const l of sky) { const [a, b, s] = where(l, r.width, r.height, scene.kit.far), d = Math.hypot((x - a) / Math.max(26, s), (y - b) / Math.max(30, s * 1.1)); if (d < near) { near = d; best = l; } } if (best) catchIt(best);
});
// #endregion letting-go
window.__sky = { get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; }, set calm(v) { calm = v; }, sky, where: (l) => { const r = canvas.getBoundingClientRect(); return where(l, r.width, r.height, scene.kit.far); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The paper is clear where nothing is written', expect: 'pass', why: 'Draw dark text with no background, and count the pixels with ink and the ones that would let the lantern show through',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#3b0d02;font:700 50px/70px system-ui">Peace</div>', 240, 70), { data } = pixels(f); let ink = 0, clear = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 200) ink++; else if (!data[i]) clear++; return need(ink > 300 && clear > ink, `${ink} pixels of ink, ${clear} clear.`); } },
  { name: 'A picture taken before the field is cleared keeps the words', expect: 'pass', why: 'Draw a textarea, copy the canvas, empty the textarea and draw it again. The copy should still have ink in it and the new picture should have none',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px"><textarea style="all:unset;display:block;width:240px;height:70px;font:700 40px/60px system-ui;color:#000">Peace</textarea></div>', 240, 70); const ink = (d) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n; }; const kept = ink(pixels(f).data); await namedBy(f, () => { f.el.firstElementChild.value = ''; }); await f.redraw(); const left = ink(pixels(f).data); return need(kept > 200 && left === 0, `${kept} pixels of ink in the copy, ${left} in the field.`); } },
  { name: 'Nine lanterns have nine places in the sky', expect: 'pass', why: 'Work out where each of nine lanterns ends up on a 380 by 700 canvas and measure the two that are closest together',
    run: async () => { const at = Array.from({ length: 9 }, (_, spot) => where({ spot, age: UP + 1 }, 380, 700, 434)); let least = 1e9; for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1])); return need(least > 52, `The closest two are ${least.toFixed(0)} pixels apart.`); } },
];
runTests($('tests'), supported ? tests : []);
