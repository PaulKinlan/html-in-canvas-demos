// A form in a dish of slime mould. The five places are text fields. 36,864 cells crawl about looking for them, and the
// trails they leave turn into veins that join the places up. Drag a place somewhere else and the veins follow it.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('dish'), page = $('page'), reach = $('reach'), places = [...page.querySelectorAll('.place')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SIDE = 192, CELLS = SIDE * SIDE, STEP = 1 / 60, REST = 45;
/** The dish, in CSS pixels: its middle and half its size. */
const glass = (W) => [W / 2, 222, W / 2 - 14, 208];

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
uniform vec2 uSize; uniform vec4 uDish;
// How far a point is from the wall of the dish. Below zero is inside.
float wall(vec2 p) { vec2 d = abs(p - uDish.xy) - uDish.zw + 46.0; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 46.0; }
`;
// #region cells
// A cell is one texel: where it is (from the middle of the dish) and which way it's facing. It sniffs the trail in three
// places in front of it, turns to the strongest and takes a step. That's all it does.
const CRAWL = COMMON + `
uniform sampler2D uCells, uTrail, uPage; uniform float uReach, uTime, uStart, uScouts;
float sniff(vec2 p, float a) { vec2 q = p + vec2(cos(a), sin(a)) * uReach; return wall(q) > -5.0 ? -1.0 : min(texture(uTrail, q / uSize).r, 3.2); }
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); vec2 id = vec2(at); vec4 c = texelFetch(uCells, at, 0); float r = hash(id * 0.37 + fract(uTime * vec2(7.13, 3.71)) * 19.0), r2 = hash(id * 0.71 + fract(uTime * vec2(5.31, 9.17)) * 23.0);
  if (uStart > 0.5) { float a = hash(id) * 6.2832; c = vec4(vec2(cos(a), sin(a)) * sqrt(hash(id + 9.0)) * 20.0, a, 1); }
  vec2 p = c.xy + uDish.xy; float a = c.z, turn = 0.70, look = 0.42, m = sniff(p, a), l = sniff(p, a - look), g = sniff(p, a + look);
  // Some of them are out exploring, and those take no notice of the trail.
  if (hash(id + 5.0) < uScouts) a += (noise(vec2(uTime * 2.0, id.x + id.y * 7.0)) - 0.5) * 0.22;
  else if (m >= l && m >= g) {} else if (m < l && m < g) a += r < 0.5 ? -turn : turn; else a += l > g ? -turn : turn; a += (r2 - 0.5) * 0.30;
  // It eats when it's on some ink, and it's hungry again about eight seconds later.
  float full = texture(uPage, p / uSize).a > 0.5 ? 1.0 : c.w * 0.9965;
  // If it's starving it dies, and another is born on some food. It tries one random spot in the dish at each step.
  if (full < 0.27) { vec2 egg = uDish.xy + (vec2(r, r2) * 2.0 - 1.0) * uDish.zw; if (wall(egg) < -8.0 && texture(uPage, egg / uSize).a > 0.5) { p = egg; full = 1.0; a = hash(id + r * 31.0) * 6.2832; } }
  vec2 next = p + vec2(cos(a), sin(a)) * (0.85 + 0.4 * hash(id + 3.0)); if (wall(next) > -5.0) { next = p; a = r * 6.2832; } if (wall(p) > -4.0) next = mix(p, uDish.xy, 0.05);
  outColor = vec4(next - uDish.xy, mod(a, 6.2832), full);
}`;
const DROP_V = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uCells; uniform vec2 uSize; uniform vec4 uDish; out float vFull;
void main() { vec4 c = texelFetch(uCells, ivec2(gl_VertexID % ${SIDE}, gl_VertexID / ${SIDE}), 0); vec2 p = c.xy + uDish.xy; vFull = c.w; gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); gl_PointSize = 1.0; }`;
const DROP_F = `#version 300 es
precision highp float; in float vFull; out vec4 outColor; void main() { outColor = vec4(0.10 + 0.42 * vFull, 0, 0, 0); }`;
// The trail spreads out and fades, and the ink of the page puts more down. So words smell of food.
const FADE = COMMON + `
uniform sampler2D uTrail, uPage; void main() { vec2 f = 1.0 / uSize; vec4 s = vec4(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(uTrail, vUv + vec2(x, y) * f); s /= 9.0; vec2 p = vUv * uSize; float food = texture(uPage, vUv).a * step(wall(p), -8.0); float slow = mix(texture(uTrail, vUv).g, s.r, 0.02); outColor = vec4(min(s.r * 0.915 + food * 0.55, 24.0), slow, 0, 0); }`;
// #endregion cells

// #region look
const LOOK = COMMON + `
uniform sampler2D uTrail, uPage; uniform float uClock;
float plate(vec4 t) { return step(0.5, t.a) * step(0.42, min(t.r, min(t.g, t.b)) / max(t.a, 0.01)); }
// How thick the slime is. The fresh trail gives the detail and the old one gives the veins their body.
float thick(vec2 p) { vec4 t = texture(uTrail, p / uSize); float v = t.r * 0.45 + t.g * 0.55; return v / (v + 1.9); }
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; float d = wall(p); vec3 bench = mix(vec3(0.115, 0.125, 0.130), vec3(0.055, 0.060, 0.066), vUv.y) * (0.90 + 0.2 * noise(p * vec2(0.6, 0.6))) ; bench *= 1.0 - 0.60 * exp(-max(d - 6.0 + (uDish.y - p.y) * 0.03, 0.0) / 12.0); vec3 c = bench; vec4 t = texture(uPage, vUv);
  if (d < 0.0) {
    vec3 agar = mix(vec3(0.030, 0.085, 0.082), vec3(0.014, 0.042, 0.050), length((p - uDish.xy) / uDish.zw) * 0.8) * (0.85 + 0.35 * fbm(p * 0.02)); agar += vec3(0.05, 0.11, 0.10) * pow(max(0.0, 1.0 - length(p - uDish.xy + vec2(70, 120)) / 230.0), 2.0);
    float h = thick(p), e = 1.1; vec2 g = vec2(thick(p + vec2(e, 0)) - thick(p - vec2(e, 0)), thick(p + vec2(0, e)) - thick(p - vec2(0, e))); vec3 n = normalize(vec3(-g * 3.4, 1.0)); float shade = thick(p - vec2(4.0, 5.0)); agar *= 1.0 - 0.45 * smoothstep(0.15, 0.8, shade) * (1.0 - h);
    // The old trail is a thin film between the veins.
    float film = texture(uTrail, vUv).g; agar = mix(agar, vec3(0.36, 0.30, 0.045), 0.42 * film / (film + 1.8)); float body = smoothstep(0.24, 0.52, h), light = max(dot(n, normalize(vec3(-0.5, -0.65, 0.62))), 0.0), beat = 0.92 + 0.08 * sin(uClock * 2.4 + fbm(p * 0.016) * 12.0);
    vec3 slime = mix(vec3(0.62, 0.36, 0.015), vec3(1.0, 0.86, 0.13), smoothstep(0.30, 0.82, h)) * (0.38 + 0.85 * light) * beat + vec3(1.0, 0.97, 0.80) * pow(max(dot(n, normalize(vec3(-0.32, -0.45, 1.0))), 0.0), 60.0) * 0.38 * smoothstep(0.35, 0.7, h); c = mix(agar, slime, body);
    // The words are pressed out of oats and sit on top.
    float lip = texture(uPage, vUv + f).a - texture(uPage, vUv - f).a; float under = texture(uPage, vUv - vec2(1.6, 2.2) * f).a; c *= 1.0 - 0.72 * under * (1.0 - t.a); for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; c *= 1.0 - 0.085 * texture(uPage, vUv + vec2(cos(a), sin(a)) * 3.2 * f).a * (1.0 - t.a); } c = mix(c, t.rgb / max(t.a, 0.01) * (0.90 + 0.12 * noise(p * 0.9)) + 0.20 * lip, t.a);
    // The lid.
    vec2 q = (p - uDish.xy) / uDish.zw; c += vec3(0.75, 0.92, 1.0) * 0.055 * smoothstep(0.02, 0.0, abs(q.x * 0.8 + q.y * 0.6 + 0.78) - 0.16) ; c += vec3(0.7, 0.9, 1.0) * 0.035 * smoothstep(0.02, 0.0, abs(q.x * 0.8 + q.y * 0.6 + 0.50) - 0.04);
  }
  float rim = smoothstep(-7.0, -5.5, d) * smoothstep(6.0, 4.5, d), sun = dot(normalize(vec2(dFdx(d), -dFdy(d)) + 1e-5), normalize(vec2(-0.6, -0.8))); vec3 edge = mix(c * 0.65, vec3(0.62, 0.78, 0.80), 0.20 + 0.20 * exp(-sq((d + 4.0) / 1.2)) + 0.34 * exp(-sq((d - 3.6) / 1.3)) * (0.4 + 0.8 * max(sun, 0.0))) ; c = mix(c, edge, rim);
  // Pale boxes are paper labels.
  if (d > 8.0) { float shadow = plate(texture(uPage, vUv - vec2(2.0, 3.0) * f)); c *= 1.0 - 0.5 * shadow; c = mix(c, t.rgb * (0.95 + 0.05 * noise(p * vec2(0.7, 0.8))), t.a); }
  c *= 1.0 - 0.22 * pow(length(vUv - 0.5) * 1.25, 3.0); outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 220.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, start = true, steps = 0, held = null, scouting = 0, all = 0;
/** What share of the cells is exploring: all of them for the first four seconds, and a third for a while after a place moves. */
const EXPLORE = 260;
function program(gl, vertex, fragment) {
  const p = gl.createProgram(), at = {}; for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p); return { p, at: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
}
const scene = pageScene(canvas, page, {
  name: 'slime-type', status: $('status'),
  setup({ sim, W, H }) {
    const gl = sim.gl, k = { none: gl.createVertexArray(), drop: program(gl, DROP_V, DROP_F), crawl: sim.program(CRAWL), fade: sim.program(FADE), look: sim.program(LOOK), cells: sim.pair(SIDE, SIDE, 'rgba16f', 'nearest'), trail: sim.pair(W, H, 'rgba16f') };
    k.free = () => { sim.free(k.cells, k.trail); for (const n of ['drop', 'crawl', 'fade', 'look']) gl.deleteProgram(k[n].p); gl.deleteVertexArray(k.none); }; start = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const gl = sim.gl, uSize = [W, H], uDish = glass(W), still = reduced.matches; calm += dt; clock += still ? 0 : dt; owed = Math.min(0.1, owed + dt);
    // With reduced motion it grows out of sight, and you see where it got to.
    let n = still ? (start ? 600 : held ? 20 : calm < 0.1 ? 240 : 0) : Math.floor(owed / STEP); owed = still ? 0 : owed - n * STEP;
    for (; n > 0; n--, steps++) {
      sim.run(k.crawl, k.cells.write, { uCells: k.cells.read, uTrail: k.trail.read, uPage: tex, uSize, uDish, uReach: reach.valueAsNumber, uTime: (steps % 997) / 61, uStart: start ? 1 : 0, uScouts: start || steps < all ? 1.1 : scouting > 0 ? 0.35 : 0 }); k.cells.swap(); if (start) all = steps + 200; start = false; scouting--;
      sim.run(k.fade, k.trail.write, { uTrail: k.trail.read, uPage: tex, uSize, uDish }); k.trail.swap();
      gl.bindFramebuffer(gl.FRAMEBUFFER, k.trail.read.fbo); gl.viewport(0, 0, W, H); gl.useProgram(k.drop.p); gl.bindVertexArray(k.none); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.cells.read.tex); gl.uniform1i(k.drop.at('uCells'), 0); gl.uniform2f(k.drop.at('uSize'), W, H); gl.uniform4f(k.drop.at('uDish'), ...uDish); gl.drawArrays(gl.POINTS, 0, CELLS); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    sim.run(k.look, null, { uTrail: k.trail.read, uPage: tex, uSize, uDish, uClock: clock });
    return !still && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
for (const el of places) {
  el.addEventListener('pointerdown', (e) => { held = { el, x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop, from: [e.clientX, e.clientY], moved: false }; });
  el.addEventListener('keydown', (e) => { const by = { ArrowUp: [0, -12], ArrowDown: [0, 12], ArrowLeft: [-12, 0], ArrowRight: [12, 0] }[e.key]; if (by && (e.altKey || by[1])) { e.preventDefault(); put(el, el.offsetLeft + by[0], el.offsetTop + by[1]); scouting = EXPLORE; } });
}
/** Move a place, and keep it inside the dish. */
function put(el, x, y) { const [mx, my, hw, hh] = glass(page.offsetWidth); el.style.left = `${Math.max(mx - hw + 12, Math.min(mx + hw - 12 - el.offsetWidth, x))}px`; el.style.top = `${Math.max(my - hh + 10, Math.min(my + hh - 10 - el.offsetHeight, y))}px`; wake(); }
addEventListener('pointermove', (e) => { if (!held) return; if (!held.moved && Math.hypot(e.clientX - held.from[0], e.clientY - held.from[1]) < 6) return; held.moved = true; put(held.el, e.clientX - held.x, e.clientY - held.y); scouting = EXPLORE; });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (held?.moved) wake(); held = null; });
page.addEventListener('input', () => { scouting = EXPLORE; wake(); });
page.addEventListener('submit', (e) => { e.preventDefault(); start = true; wake(); });
// #endregion hand
window.__slime = { get frames() { return scene.frames; }, get steps() { return steps; }, get kit() { return scene.kit; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const field = (left) => `<div drawable style="position:relative;margin:0;width:240px;height:60px"><input value="Gran" style="all:revert;position:absolute;left:${left}px;top:8px;width:90px;height:44px;border:0;padding:0;background:none;color:#a40;font:900 31px/44px system-ui"></div>`;
const middle = (f) => { const { data, width } = pixels(f); let n = 0, x = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 128) { n++; x += ((i - 3) / 4) % width; } return { n, x: n ? x / n : -1 }; };
const tests = [
  { name: 'A text field with no background is only its letters', expect: 'pass', why: 'Draw an input and count the pixels with ink in them. The slime eats whatever has ink',
    run: async () => { const f = await drawn(field(10), 240, 60), { n } = middle(f), all = f.canvas ? f.canvas.width * f.canvas.height : 240 * 60; return need(n > 200 && n < all * 0.3, `${n} of ${all} pixels are food.`); } },
  { name: 'Moving a field moves the food', expect: 'pass', why: 'Change the left of an input inside the drawable element, draw again, and find the middle of its ink',
    run: async () => { const f = await drawn(field(10), 240, 60), a = middle(f).x, g = await drawn(field(120), 240, 60), b = middle(g).x; return need(b - a > 90, `The middle of the ink went from ${a.toFixed(0)} to ${b.toFixed(0)}.`); } },
  { name: 'Moving a field raises a paint event for the form', expect: 'pass', why: 'Change its left and read changedElements',
    run: async () => { const f = await drawn(field(10), 240, 60); await tick(); await tick(); const got = await namedBy(f, () => { f.el.querySelector('input').style.left = '90px'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one the field is in.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
