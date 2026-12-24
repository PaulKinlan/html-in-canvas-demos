// A pin art toy: thousands of metal pins in a board, pushed out from behind by live text, a hand or your finger.
// Each pin is a small quad that reads its own height from a texture.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { InkDistance } from '/lib/ink-distance.js';
import { caretBox } from '/lib/caret-box.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('toy'), page = $('page'), words = $('words'), push = $('push'), wave = $('wave');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 476, REST = 40, GAP = 5, ROW = GAP * 0.866, TOP = 34;     // where the controls start, seconds until it rests, and how far apart the pins are

// #region push
// Where each pin wants to be, and how far it gets in one frame. One texel is one pin.
const PUSH = `
uniform sampler2D uOld, uInk; uniform vec2 uSize, uFrom, uTo; uniform float uDt, uPush, uFinger, uHand, uClock, uJump; uniform vec3 uCaret;
float line(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, w = b - a; return length(q - w * clamp(dot(q, w) / max(dot(w, w), 0.01), 0.0, 1.0)); }
float dome(float d, float r) { float k = clamp(1.0 - d / r, 0.0, 1.0); return sqrt(k * (2.0 - k)); }
void main() {
  vec2 c = floor(gl_FragCoord.xy), p = vec2((c.x + 0.5 + 0.5 * mod(c.y, 2.0)) * ${GAP}.0, ${TOP}.0 + c.y * ${ROW.toFixed(3)}); float h = texelFetch(uOld, ivec2(c), 0).x;
  // The letters have round edges, as if they were carved out of wood and pushed in from the back.
  float to = p.y < ${BASE - 6}.0 ? dome(max(texture(uInk, p / uSize).x + 9.0, 0.0), 9.0) * uPush : 0.0;
  if (uCaret.z > 0.0) to = max(to, 20.0 * step(line(p, uCaret.xy, uCaret.xy + vec2(0, uCaret.z)), 3.2));
  if (uHand > 0.0) {
    vec2 q = p - vec2(uSize.x * 0.5 + 6.0, 262.0); float hand = dome(line(q, vec2(-14, 40), vec2(16, 52)) - 14.0, 40.0) * 34.0;
    vec4 f[5] = vec4[5](vec4(-44, 14, -72, -78), vec4(-19, 2, -28, -112), vec4(9, 2, 14, -112), vec4(36, 14, 56, -84), vec4(40, 74, 104, 24));
    for (int i = 0; i < 5; i++) { float up = 38.0 * (0.78 + 0.22 * sin(uClock * 5.0 - float(i) * 0.9)); hand = max(hand, dome(line(q, f[i].xy, f[i].zw), i == 4 ? 20.0 : 17.0) * up); }
    to = max(to * (1.0 - uHand * smoothstep(150.0, 90.0, length(q))), hand * uHand);
  }
  to = max(to, uFinger * dome(line(p, uFrom, uTo), 32.0) * 46.0);
  float r = fract(dot(c, vec2(0.7548777, 0.5698403))), rate = to > h ? 13.0 + 6.0 * r : 1.7 + 2.2 * r; h = mix(to, h, uJump > 0.5 ? 0.0 : exp(-uDt * rate)); outColor = vec4(h, to, 0, 1);
}`;
// #endregion push

// The board, the frame round it, and the page's own controls.
const BOARD = `
uniform sampler2D uPage; uniform vec2 uSize;
void main() {
  vec2 p = vUv * uSize; vec3 c = vec3(0.018, 0.019, 0.024); vec2 q = abs(p - vec2(uSize.x * 0.5, ${BASE / 2}.0)) - vec2(uSize.x * 0.5 - 6.0, ${BASE / 2 - 6}.0); float in1 = max(q.x, q.y);
  c += vec3(0.30, 0.34, 0.42) * smoothstep(1.4, 0.0, abs(in1)) * (0.4 + 0.6 * smoothstep(420.0, 0.0, p.x + p.y)); if (p.y > ${BASE}.0) c += vec3(0.02, 0.022, 0.03) * (1.0 - vUv.y) * 4.0;
  vec4 t = texture(uPage, vUv); if (p.y > ${BASE}.0) c = c * (1.0 - t.a) + t.rgb; outColor = vec4(c, 1);
}`;

// #region pins
const PIN_VERTEX = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPins; uniform vec2 uSize, uLean; uniform ivec2 uCount; out vec2 vAt; flat out vec2 vTip; flat out vec3 vSlope; flat out vec2 vHigh;
float at(ivec2 c) { return texelFetch(uPins, clamp(c, ivec2(0), uCount - 1), 0).x; }
void main() {
  // The pins nearer the bottom are drawn last, so they cover the ones behind. Left to right depends on which way they lean.
  int row = gl_InstanceID / uCount.x, col = gl_InstanceID % uCount.x; if (uLean.x > 0.0) col = uCount.x - 1 - col; ivec2 c = ivec2(col, row); int odd = row & 1;
  float h = at(c), l = at(c - ivec2(1, 0)), r = at(c + ivec2(1, 0)), a = at(c + ivec2(odd - 1, -1)), b = at(c + ivec2(odd, -1)), d = at(c + ivec2(odd - 1, 1)), e = at(c + ivec2(odd, 1));
  vec2 base = vec2((float(col) + 0.5 + 0.5 * float(odd)) * ${GAP}.0, ${TOP}.0 + float(row) * ${ROW.toFixed(3)}), tip = uLean * h, corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vSlope = vec3((r - l + 0.5 * (b + e - a - d)) / 3.0, (d + e - a - b) / 2.0, max(0.0, (max(l, r) + a + b + d + e) / 5.0 - h)); vHigh = vec2(h, fract(float(col * 7 + row * 13) * 0.61803)); vTip = tip;
  vec2 lo = min(vec2(0), tip) - 3.0, hi = max(vec2(0), tip) + 3.0; vAt = mix(lo, hi, corner); vec2 p = (base + vAt) / uSize * 2.0 - 1.0; gl_Position = vec4(p.x, -p.y, 0, 1);
}`;
const PIN = `#version 300 es
precision highp float; in vec2 vAt; flat in vec2 vTip; flat in vec3 vSlope; flat in vec2 vHigh; uniform float uSharp; uniform vec2 uLamp; out vec4 outColor;
float sq(float x) { return x * x; }
// What a shiny pin sees: a warm lamp on one side, a cool window on the other, and a dark room.
vec3 room(vec3 n) { vec3 w = normalize(vec3(uLamp, 0.62)), c = normalize(vec3(-uLamp.x * 0.9, 0.5, 0.45)); return vec3(1.0, 0.80, 0.56) * (0.74 * max(dot(n, w), 0.0) + 1.5 * pow(max(dot(n, w), 0.0), 18.0)) + vec3(0.30, 0.50, 1.0) * (0.42 * max(dot(n, c), 0.0) + 0.9 * pow(max(dot(n, c), 0.0), 14.0)) + vec3(0.09, 0.095, 0.115); }
void main() {
  float R = 2.35, len2 = dot(vTip, vTip), t = len2 > 0.01 ? clamp(dot(vAt, vTip) / len2, 0.0, 1.0) : 1.0; vec2 q = vAt - vTip * t; float d = length(q), a = smoothstep(R + 0.5 / uSharp, R - 0.5 / uSharp, d); if (a <= 0.0) discard;
  float shade = exp(-vSlope.z * 0.085) * (0.70 + 0.42 * smoothstep(0.0, 30.0, vHigh.x)); vec3 big = normalize(vec3(-vSlope.xy * 0.16, 1.0)), c; vec2 head = vAt - vTip; float l = length(head);
  if (l < R) { vec3 n = normalize(vec3(head / R * 0.75, sqrt(max(0.0, 1.0 - sq(l / R))) + 0.25)); n = normalize(n * 0.75 + big * 1.15); c = room(n) * shade * (0.92 + 0.16 * vHigh.y); c *= 1.0 - 0.35 * smoothstep(R - 0.9, R, l); }
  else { float side = dot(q, normalize(vec2(-vTip.y, vTip.x))) / R; vec3 n = normalize(vec3(side, 0.35, sqrt(max(0.0, 1.0 - side * side)) * 0.6)); float down = (1.0 - t) * vHigh.x; c = room(n) * 0.52 * shade * exp(-down / 15.0); }
  outColor = vec4(c / (1.0 + max(c - 0.8, 0.0) * 0.6), 1) * a;
}`;
class Pins {
  constructor(gl) { this.gl = gl; const p = this.p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, PIN_VERTEX], [gl.FRAGMENT_SHADER, PIN]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); this.vao = gl.createVertexArray(); this.at = {}; for (const n of ['uPins', 'uSize', 'uLean', 'uCount', 'uSharp', 'uLamp']) this.at[n] = gl.getUniformLocation(p, n); }
  draw(heights, { W, H, w, lean, lamp }) { const { gl, at } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, heights.tex); gl.uniform1i(at.uPins, 0); gl.uniform2f(at.uSize, W, H); gl.uniform2f(at.uLean, ...lean); gl.uniform2i(at.uCount, heights.w, heights.h); gl.uniform1f(at.uSharp, w / W); gl.uniform2f(at.uLamp, ...lamp); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, heights.w * heights.h); gl.disable(gl.BLEND); gl.bindVertexArray(null); }
  free() { this.gl.deleteProgram(this.p); this.gl.deleteVertexArray(this.vao); }
}
// #endregion pins

// #region run
let clock = 0, calm = 0, settle = 3, hand = null, waving = 0, count = 0;
const scene = pageScene(canvas, page, {
  name: 'pin-art', status: $('status'), onPlain: () => { wave.hidden = true; },
  setup({ sim, W, H }) {
    const cols = Math.floor(W / GAP - 0.5), rows = Math.floor((BASE - 14 - TOP) / ROW), k = { ink: new InkDistance(sim, W, H, 1.5, 1), push: sim.program(PUSH), board: sim.program(BOARD), pins: new Pins(sim.gl), high: sim.pair(cols, rows, 'rgba16f', 'nearest'), fresh: true }; count = cols * rows;
    k.free = () => { k.ink.free(); k.pins.free(); sim.free(k.high); for (const p of [k.push, k.board]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H, w }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; settle -= dt; if (!still) clock += dt; if (changed || k.fresh) { k.ink.update(tex); settle = Math.max(settle, 2.5); }
    if (waving > 0) waving = Math.max(0, waving - dt); const up = Math.min(1, (4.2 - waving) / 0.7, waving / 0.8), from = hand?.path[0] ?? hand?.at ?? [0, 0]; if (hand) hand.path.length = 0;
    // A finger can go a long way between two frames, so the pins get the whole line that it went along.
    sim.run(k.push, k.high.write, { uOld: k.high.read, uInk: k.ink.map, uSize, uFrom: from, uTo: hand?.at ?? [0, 0], uDt: Math.min(dt, 0.25), uPush: (6 + 0.36 * push.valueAsNumber) * Math.max(0.42, Math.min(1, parseFloat(getComputedStyle(words).fontSize) / 112)), uFinger: hand ? 1 : 0, uHand: waving > 0 ? Math.max(0, up * up * (3 - 2 * up)) : 0, uClock: clock, uCaret: caretBox(canvas, words), uJump: still ? 1 : 0 }); k.high.swap(); k.fresh = false;
    sim.run(k.board, null, { uPage: tex, uSize }); k.pins.draw(k.high.read, { W, H, w, lean: [still ? 0.12 : 0.26 * Math.sin(clock * 0.45), -0.55], lamp: [-0.72, -0.55 + (still ? 0 : 0.2 * Math.sin(clock * 0.31))] });
    return still ? !!hand || waving > 0 : calm < REST || settle > 0 || !!hand || waving > 0;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; settle = 2.5; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top + 12]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; hand = { at: at(e), path: [] }; wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; hand.path.push(hand.at); hand.at = at(e); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (hand) { hand = null; wake(); } });
fitType(words, { most: 128, least: 58, room: () => 372, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the board, so the end is hidden.' : ''; } });
page.addEventListener('input', wake); document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); waving = 4.2; wake(); });
// #endregion hand
window.__toy = { get frames() { return scene.frames; }, get count() { return count; }, set calm(v) { calm = v; settle = 0; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'There are thousands of pins', expect: 'pass', why: 'Count the pins that the board was given, which depends on how wide it is', run: async () => { for (let i = 0; i < 40 && !count; i++) await new Promise((r) => setTimeout(r, 100)); return need(count > 4000, `${count.toLocaleString('en-GB')} pins, ${GAP} px apart.`); } },
  { name: 'Letters are big enough to read in pins', expect: 'pass', why: 'Draw a letter at the smallest size the page uses, and count how many pins its thickest upright would lift',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:100px;height:70px;color:#fff;text-align:center;font:900 58px/70px system-ui,sans-serif">H</div>', 100, 70), im = pixels(f), s = im.width / 100; let run = 0, most = 0; const y = Math.floor(28 * s); for (let x = 0; x < im.width; x++) { run = im.data[(y * im.width + x) * 4 + 3] > 127 ? run + 1 : 0; most = Math.max(most, run); } return need(most / s / GAP > 1.5, `The upright of an H is ${(most / s).toFixed(1)} px wide, which is ${(most / s / GAP).toFixed(1)} pins.`); } },
];
runTests($('tests'), supported ? tests : []);
