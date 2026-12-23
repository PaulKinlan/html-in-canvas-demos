// A form that's the face of a silk flower. It hangs as a bud, falls, turns to face you and opens out flat, and then
// it's just a form. Fold it up and the other flowers come down instead.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('hall'), page = $('page'), face = $('face'), warm = $('warm'), pull = $('pull');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const RINGS = 22, ROUND = 240, STEP = 1 / 120, EYE = 900;

// #region flowers
// x and y are where the flower hangs when it's down, in CSS pixels from the middle of the form. The first has the form on it.
const FLOWERS = [
  { x: 0, y: 0, z: 0, size: 184, silk: [1.0, 0.89, 0.78], wait: 0, face: true },
  { x: -112, y: -92, z: -210, size: 104, silk: [1.0, 0.42, 0.36], wait: 0.15 },
  { x: 118, y: -58, z: -170, size: 112, silk: [0.98, 0.56, 0.78], wait: 0.50 },
  { x: 8, y: 26, z: -40, size: 142, silk: [1.0, 0.72, 0.42], wait: 0.85 },
  { x: -132, y: 92, z: -120, size: 98, silk: [0.76, 0.56, 1.0], wait: 1.20 },
  { x: 138, y: 118, z: -90, size: 92, silk: [0.60, 0.72, 1.0], wait: 1.55 },
];
const state = FLOWERS.map((f) => ({ down: f.face ? 0 : 1, fall: 0, open: f.face ? 0 : 1, speed: 0 }));
/** One step for one flower. It drops first, and the air only gets in and opens it once it's on its way. */
function move(s, goal, dt) {
  s.fall += ((goal - s.down) * 26 - s.fall * 7.2) * dt; s.down += s.fall * dt;
  const air = goal ? Math.min(1, Math.max(0, (s.down - 0.35) * 2.6)) : 0;
  s.speed += ((air - s.open) * (goal ? 30 : 20) - s.speed * (goal ? 5.4 : 7.5)) * dt; s.open += s.speed * dt;
}
// #endregion flowers

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region silk
// The cloth is a disc. Every ring of it leans away from the thread by some angle: about 10 degrees when it's a bud and
// 90 when it's flat. Adding up those angles gives the shape. Then the whole flower turns from facing the floor to facing you.
const SILK_V = `#version 300 es
precision highp float; uniform vec2 uSize; uniform vec3 uHub; uniform float uCloth, uOpen, uTurn, uAir, uLayer; out vec3 vAt, vN; out vec2 vPage; out float vR, vA;
const float PI = 3.14159265;
float edge(float a) { return 0.905 + 0.095 * pow(abs(cos(a * 6.0 + uLayer * PI * 0.5)), 0.55); }
vec3 cloth(float r, float a) {
  float shut = 1.0 - uOpen, l = r * edge(a) * uCloth * (1.0 + 0.05 * uLayer), lean = mix(0.10, PI * 0.5, uOpen), bend = (shut * (0.42 + 0.5 * uOpen) - uAir) / uCloth + 1e-5; float out1 = (cos(lean) - cos(lean + bend * l)) / bend, along = (sin(lean + bend * l) - sin(lean)) / bend;
  // The spare cloth goes into pleats.
  float folds = shut * r * (0.34 * cos(a * 12.0 + uLayer) + 0.10 * cos(a * 24.0 + 1.0)); out1 = out1 * (1.0 + folds) + shut * 5.0 * r; along -= uLayer * (5.0 - 3.0 * shut) + shut * r * 6.0 * cos(a * 6.0);
  float x = out1 * cos(a), v = out1 * sin(a); return vec3(x, along * cos(uTurn) + v * sin(uTurn), along * sin(uTurn) - v * cos(uTurn));
}
void main() {
  int q = gl_VertexID / 6, c = gl_VertexID % 6; ivec2 k = ivec2(q % ${ROUND}, q / ${ROUND}) + ivec2(c == 1 || c == 2 || c == 4 ? 1 : 0, c == 2 || c == 4 || c == 5 ? 1 : 0);
  float r = (float(k.y) + 0.02) / ${RINGS}.02, a = float(k.x % ${ROUND}) / ${ROUND}.0 * 2.0 * PI; vec3 p = cloth(r, a), e = cloth(min(r + 0.01, 1.0), a) - cloth(r - 0.01, a), t = cloth(r, a + 0.01) - cloth(r, a - 0.01);
  vN = normalize(cross(t, e) + 1e-6); vAt = p; vR = r; vA = a; vPage = vec2(cos(a), sin(a)) * r * edge(a) * uCloth; vec3 w = p + uHub; vec2 mid = uSize * vec2(0.5, 0.35); vec2 s = mid + (w.xy - mid) * ${EYE}.0 / (${EYE}.0 - w.z); gl_Position = vec4(s / uSize * 2.0 - 1.0, clamp(-w.z / 1200.0, -1.0, 1.0), 1);
}`;
const SILK_F = `#version 300 es
precision highp float; ${COMMON} in vec3 vAt, vN; in vec2 vPage; in float vR, vA; uniform sampler2D uPage; uniform vec2 uSize; uniform vec3 uHub, uSilk; uniform float uCloth, uOpen, uTurn, uLayer, uFace, uLit; out vec4 outColor;
void main() {
  // The lamp's just under the hub, inside the flower.
  vec3 axis = vec3(0, cos(uTurn), sin(uTurn)), lamp = axis * mix(uCloth * 0.30, uCloth * 0.34, uOpen), to = lamp - vAt, n = normalize(vN); float d = length(to) / uCloth; to = normalize(to); float lit = 0.52 + 0.48 * abs(dot(n, to)), near = 1.0 / (0.62 + 1.15 * d * d);
  float thread = 0.90 + 0.10 * noise(vec2(vA * 210.0, vR * 9.0)) + 0.05 * noise(vec2(vA * 60.0, vR * 130.0)), rib = exp(-sq(sin(vA * 6.0 + uLayer * 1.5708) / 0.030)) * smoothstep(0.1, 0.5, vR), hem = smoothstep(0.972, 0.985, vR);
  vec3 deep = uSilk * uSilk * vec3(0.95, 0.72, 0.78), c = mix(deep, uSilk, clamp(near * lit * 1.25, 0.0, 1.0)) * (0.26 + 0.98 * near * lit) * thread; c *= 1.0 - 0.13 * rib - 0.18 * hem; c *= mix(1.0, 0.60, uLayer); c += uSilk * 0.10 * pow(abs(1.0 - abs(n.z)), 2.0); c += vec3(1.0, 0.93, 0.80) * 0.22 * exp(-vR * vR * 14.0) * uOpen; c *= uLit;
  // The form's ink, dyed into the silk. It's the same place in the cloth whatever shape the cloth is.
  if (uFace > 0.5 && uLayer < 0.5) { vec4 t = texture(uPage, (vPage + vec2(uSize.x * 0.5, 0.35 * uSize.y)) / uSize); c = mix(c, t.rgb / max(t.a, 0.01) * (0.6 + 0.4 * thread), t.a * mix(0.55, 1.0, uOpen)); }
  outColor = vec4(c, 1);
}`;
// #endregion silk

// #region hall
const HALL = COMMON + `
uniform sampler2D uSilkTex, uPage; uniform vec2 uSize; uniform float uClock; uniform vec4 uHubs[${FLOWERS.length}]; uniform vec3 uWarm;
void main() {
  vec2 p = vUv * uSize; float floor1 = uSize.y * 0.765, far = floor1 - 26.0; vec3 c = mix(vec3(0.075, 0.042, 0.088), vec3(0.170, 0.092, 0.135), smoothstep(0.0, far, p.y));
  // Columns and arches a long way back, and a polished floor.
  float bay = uSize.x / 4.0, x = (fract(p.x / bay) - 0.5) * bay, arch = length(vec2(x, min(p.y - 170.0, 0.0))) - bay * 0.36; c *= p.y < far ? mix(0.62, 1.12, smoothstep(-1.5, 1.5, arch)) : 1.0; c += vec3(0.05, 0.03, 0.045) * exp(-abs(arch) / 2.0) * step(p.y, far);
  if (p.y > far) { float k = (p.y - far) / (uSize.y - far); c = mix(vec3(0.150, 0.085, 0.120), vec3(0.045, 0.026, 0.048), k); float row = 1.0 / (k + 0.10), line = min(abs(fract(row * 1.6) - 0.5), 0.5); vec2 tile = vec2((p.x - uSize.x * 0.5) * row * 0.012, row * 1.6); c *= 0.86 + 0.20 * mod(floor(tile.x) + floor(tile.y), 2.0); }
  // Threads.
  for (int i = 0; i < ${FLOWERS.length}; i++) { vec4 h = uHubs[i]; if (h.w > 0.0 && p.y < h.y) c += vec3(0.30, 0.24, 0.24) * exp(-sq((p.x - h.x) / 0.55)) * (0.35 + 0.65 * h.z); }
  // The flowers, their glow, and all of it again upside down in the floor.
  vec4 s = texture(uSilkTex, vUv); vec3 glow = textureLod(uSilkTex, vUv, 4.5).rgb * 0.16 + textureLod(uSilkTex, vUv, 6.0).rgb * 0.30; c += glow; c = c * (1.0 - s.a) + s.rgb;
  if (p.y > far) { float down = p.y - far; vec2 m = vec2(p.x + (noise(p * vec2(0.05, 0.30)) - 0.5) * down * 0.10, far - down * 1.55 - 6.0) / uSize; float blur = 2.0 + down * 0.022; vec3 back = vec3(0); for (int i = -2; i <= 2; i++) back += textureLod(uSilkTex, m + vec2(0, float(i) * 7.0 / uSize.y), blur).rgb; float fres = mix(0.52, 0.28, down / 140.0); c = c * (1.0 - s.a) + (back / 5.0 * fres + textureLod(uSilkTex, m, 6.0).rgb * 0.10) * (1.0 - s.a); }
  // The button's a brass plate on the floor.
  vec4 t = texture(uPage, vUv); if (p.y > floor1 + 20.0 && t.a > 0.02) { float low = min(t.r, min(t.g, t.b)) / max(t.a, 0.01), brush = noise(vec2(p.x * 0.04, p.y * 2.2)) * 0.5 + noise(vec2(p.x * 0.2, p.y * 4.0)) * 0.5; vec2 f = 1.3 / uSize; float lip = texture(uPage, vUv + f).a - texture(uPage, vUv - f).a; vec3 brass = mix(vec3(0.62, 0.43, 0.24), vec3(1.0, 0.82, 0.56), 0.35 * brush + 0.55 * exp(-sq((vUv.x - 0.5) * 2.6))); c = mix(c, mix(vec3(0.10, 0.045, 0.03), brass, smoothstep(0.1, 0.9, low)) + 0.3 * lip * brass, t.a); }
  c *= 1.0 - 0.30 * pow(length(vUv - 0.5) * 1.25, 3.0); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion hall

// #region run
let clock = 0, calm = 0, owed = 0, wanted = true, since = 9;
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
/** Where each flower is and how it's turned, from how far down and how open it is. */
function pose(i, W, H) {
  const f = FLOWERS[i], s = state[i], up = -0.35 * H - f.size * 0.25 + (f.face ? 34 : -f.size), y = up + (f.y - up) * s.down;
  return { hub: [W / 2 + f.x, 0.35 * H + y, f.z], open: f.face ? s.open : 0.50 * s.open, turn: f.face ? Math.PI / 2 * Math.min(1.08, s.open) : 0.42 * s.open, air: Math.max(-0.5, Math.min(0.9, s.fall * 0.22 * (1 - s.open * 0.8))) };
}
const scene = pageScene(canvas, page, {
  name: 'falling-bloom', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gl = sim.gl, by = Math.min(1, 2.2 * W / w), k = { none: gl.createVertexArray(), silk: program(gl, SILK_V, SILK_F), hall: sim.program(HALL) }; k.w = Math.round(w * by); k.h = Math.round(h * by); k.out = sim.target(k.w, k.h);
    // Four samples for each pixel, and a depth buffer, because cloth goes behind cloth.
    k.soft = gl.createFramebuffer(); k.color = gl.createRenderbuffer(); k.depth = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, k.soft); for (const [b, format, at] of [[k.color, gl.RGBA8, gl.COLOR_ATTACHMENT0], [k.depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, k.w, k.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); } gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, k.out.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
    k.free = () => { sim.free(k.out); gl.deleteFramebuffer(k.soft); gl.deleteRenderbuffer(k.color); gl.deleteRenderbuffer(k.depth); gl.deleteProgram(k.silk.p); gl.deleteProgram(k.hall.p); gl.deleteVertexArray(k.none); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const gl = sim.gl, still = reduced.matches; calm += dt; clock += dt; owed = Math.min(0.25, owed + dt);
    for (; owed >= STEP; owed -= STEP) { since += STEP; FLOWERS.forEach((f, i) => { const goal = f.face ? wanted : !wanted, wait = f.face ? (wanted ? 0.35 : 0) : wanted ? f.wait * 0.3 : 0.5 + f.wait; if (since > wait) move(state[i], goal ? 1 : 0, STEP); }); }
    const done = still || calm > 7; if (done) FLOWERS.forEach((f, i) => { const v = (f.face ? wanted : !wanted) ? 1 : 0; Object.assign(state[i], { down: v, open: v, fall: 0, speed: 0 }); });
    const t = warm.valueAsNumber / 100, tint = [1, 0.80 + 0.20 * t, 0.62 + 0.46 * t], at = k.silk.at; gl.bindFramebuffer(gl.FRAMEBUFFER, k.soft); gl.viewport(0, 0, k.w, k.h); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(k.silk.p); gl.bindVertexArray(k.none); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.tex ?? tex); gl.uniform1i(at('uPage'), 0); gl.uniform2f(at('uSize'), W, H);
    const hubs = []; FLOWERS.forEach((f, i) => { const o = pose(i, W, H), up = o.hub[1] + f.size * 1.2 < 0, z = EYE / (EYE - f.z); hubs.push(W / 2 + f.x * z, 0.35 * H + (o.hub[1] - 0.35 * H) * z, 1 + f.z / 300, up ? 0 : 1); if (up) return; gl.uniform3f(at('uHub'), ...o.hub); gl.uniform1f(at('uCloth'), f.size); gl.uniform1f(at('uOpen'), o.open); gl.uniform1f(at('uTurn'), o.turn); gl.uniform1f(at('uAir'), o.air); gl.uniform1f(at('uFace'), f.face ? 1 : 0); gl.uniform1f(at('uLit'), 1 + f.z / 700); gl.uniform3f(at('uSilk'), ...f.silk.map((v, j) => v * tint[j])); for (const layer of [1, 0]) { gl.uniform1f(at('uLayer'), layer); gl.drawArrays(gl.TRIANGLES, 0, RINGS * ROUND * 6); } });
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, k.soft); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, k.out.fbo); gl.blitFramebuffer(0, 0, k.w, k.h, 0, 0, k.w, k.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, k.out.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(k.hall.p); gl.uniform4fv(gl.getUniformLocation(k.hall.p, 'uHubs'), hubs); sim.run(k.hall, null, { uSilkTex: k.out, uPage: tex, uSize: [W, H], uClock: clock });
    return !done;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
page.addEventListener('submit', (e) => { e.preventDefault(); wanted = !wanted; since = 0; face.inert = !wanted; pull.textContent = wanted ? 'Fold it up' : 'Let it fall'; wake(); });
page.addEventListener('input', () => scene.wake());
// #endregion hand
window.__bloom = { get frames() { return scene.frames; }, state, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const form = (more) => `<div drawable style="margin:0;width:240px;height:90px"><fieldset ${more} style="all:revert;margin:0;padding:0;border:0"><div style="font:700 40px/45px Georgia,serif;color:#5a1420">Open</div><input type="range" value="20" style="all:revert;width:200px;margin:0"></fieldset></div>`;
const tests = [
  { name: 'A folded form looks the same as an open one', expect: 'pass', why: 'Draw a fieldset, then the same one with the inert attribute, and compare every pixel',
    run: async () => { const a = pixels(await drawn(form(''), 240, 90)).data, b = pixels(await drawn(form('inert'), 240, 90)).data; let off = 0, ink = 0; for (let i = 0; i < a.length; i += 4) { if (a[i + 3] > 128) ink++; if (Math.abs(a[i + 3] - b[i + 3]) > 8 || Math.abs(a[i] - b[i]) > 8) off++; } return need(ink > 200 && off === 0, `${off} pixels differ, out of ${ink} with ink in them.`); } },
  { name: "A folded form can't be pressed", expect: 'pass', why: 'Ask for focus on a range inside an inert fieldset. It should be refused, so nothing on the page changes',
    run: async () => { const f = await drawn(form('inert'), 240, 90), r = f.el.querySelector('input'), before = document.activeElement; r.focus({ preventScroll: true }); return need(document.activeElement === before && !!r.closest('[inert]'), 'The range turned the focus down.'); } },
  { name: 'Moving the range raises a paint event for the form', expect: 'pass', why: 'Set its value and read changedElements',
    run: async () => { const f = await drawn(form(''), 240, 90); await tick(); await tick(); const got = await namedBy(f, () => { f.el.querySelector('input').value = 80; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one the range is in.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
