// A spider's web on a wet morning. The threads are springs, and live text decides where the big drops hang.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { Instances } from '/lib/instances.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('morning'), page = $('page'), words = $('words'), breeze = $('breeze'), shake = $('shake');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 486, REST = 45, STEP = 1 / 90, SPOKES = 30, GAP = 6.6, HUB = 9, EVERY = 5.6;      // where the controls start, seconds until it rests, one step of the springs, and the web: threads out from the middle, the space between two turns, the hole in the middle, and the space between two drops

// #region web
/** A web is one long spiral over a wheel of straight threads. Where they cross there's a knot, and each knot is on springs. */
export class Web {
  constructor(x, y, far, fine = 1) {
    const gap = GAP * fine; this.fine = fine; this.rings = Math.ceil((far - HUB) / gap); const n = this.n = SPOKES * this.rings; Object.assign(this, { x: new Float32Array(n), y: new Float32Array(n), dx: new Float32Array(n), dy: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), hub: [x, y] }); let seed = 7; const some = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; this.some = some;
    const lean = Array.from({ length: SPOKES }, () => (some() - 0.5) * 0.07); for (let r = 0; r < this.rings; r++) for (let s = 0; s < SPOKES; s++) { const a = s / SPOKES * Math.PI * 2 + lean[s], l = HUB + (r + s / SPOKES) * gap + (some() - 0.5) * 1.3 * fine; this.x[r * SPOKES + s] = x + Math.cos(a) * l; this.y[r * SPOKES + s] = y + Math.sin(a) * l; }
  }
  /** The knot that comes after this one along the spiral, or -1. */
  next(i) { const j = i + 1; return j < this.n ? j : -1; }
  at(i, axis) { return axis ? this.y[i] + this.dy[i] : this.x[i] + this.dx[i]; }
  /** One step: every knot's pulled to where it belongs, and to its neighbours. The straight threads pull hardest. */
  step(dt, wind = 0, clock = 0) {
    const { dx, dy, vx, vy, n } = this, slow = Math.exp(-dt * 2.1); let most = 0;
    for (let i = 0; i < n; i++) {
      const out = i + SPOKES, inn = i - SPOKES, l = i ? i - 1 : i, r = i + 1 < n ? i + 1 : i, ox = out < n ? dx[out] : 0, oy = out < n ? dy[out] : 0, ix = inn >= 0 ? dx[inn] : dx[i], iy = inn >= 0 ? dy[inn] : dy[i];
      const gust = wind * (Math.sin(this.x[i] * 0.013 - clock * 1.9 + this.y[i] * 0.006) + 0.6 * Math.sin(this.y[i] * 0.021 + clock * 1.23)); let ax = (ox + ix - 2 * dx[i]) * 900 + (dx[l] + dx[r] - 2 * dx[i]) * 240 - dx[i] * 26 + gust * 46, ay = (oy + iy - 2 * dy[i]) * 900 + (dy[l] + dy[r] - 2 * dy[i]) * 240 - dy[i] * 26 + gust * 20;
      vx[i] = (vx[i] + ax * dt) * slow; vy[i] = (vy[i] + ay * dt) * slow;
    }
    for (let i = 0; i < n; i++) { dx[i] += vx[i] * dt; dy[i] += vy[i] * dt; most = Math.max(most, Math.abs(vx[i]) + Math.abs(vy[i])); } return most;
  }
  /** Push everything near a place, by less the further off it is. */
  pull(x, y, by, wide = 46) { for (let i = 0; i < this.n; i++) { const d2 = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2; if (d2 < wide * wide * 5) { const k = Math.exp(-d2 / (wide * wide)); this.vx[i] += by[0] * k; this.vy[i] += by[1] * k; } } }
}
// #endregion web

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
// A garden at sunrise, a long way out of focus. Drawn once.
const MORNING = COMMON + `
uniform vec2 uSize; void main() {
  vec2 p = vUv * uSize; float n = noise(p * 0.012) * 0.65 + noise(p * 0.03 + 9.0) * 0.35; vec3 c = mix(vec3(0.34, 0.36, 0.25), vec3(0.055, 0.135, 0.085), smoothstep(0.0, 0.62, vUv.y + 0.20 * (n - 0.5))); c = mix(c, vec3(0.02, 0.055, 0.045), smoothstep(0.55, 1.0, vUv.y)); c *= 0.72 + 0.62 * n; vec2 s = (p - vec2(uSize.x * 0.86, 34.0)) / uSize.x; c += vec3(1.0, 0.68, 0.34) * exp(-dot(s, s) * 5.5) * 0.52;
  for (int i = 0; i < 46; i++) { float f = float(i), r = 9.0 + 25.0 * hash(vec2(f, 1.0)); vec2 at = vec2(hash(vec2(f, 2.0)), pow(hash(vec2(f, 3.0)), 1.25)) * uSize, q = p - at; float l = length(q), disc = smoothstep(r + 1.6, r - 1.6, l) * (0.55 + 0.45 * smoothstep(r * 0.4, r, l)); vec3 k = mix(vec3(1.0, 0.80, 0.42), vec3(0.45, 0.80, 0.42), smoothstep(0.15, 0.75, hash(vec2(f, 5.0)) * 0.6 + at.y / uSize.y * 0.6)); c += k * disc * (0.035 + 0.10 * hash(vec2(f, 7.0))) * (1.25 - 0.8 * at.y / uSize.y); }
  outColor = vec4(c, 1);
}`;
const INSIDE = `uniform sampler2D uPage; uniform vec2 uSize; void main() { outColor = vec4(vUv.y * uSize.y < ${BASE - 10}.0 ? texture(uPage, vUv).a : 0.0); }`;

// #region threads
const THREAD_VERTEX = `#version 300 es
in vec4 aLine; in vec4 aLook; uniform vec2 uSize; out vec2 vAt; flat out vec4 vLook; flat out vec3 vWay;
void main() { vec2 w = aLine.zw - aLine.xy; float l = max(length(w), 0.01); w /= l; vec2 c = vec2(gl_VertexID & 1, float(gl_VertexID >> 1) * 2.0 - 1.0), p = aLine.xy + w * (c.x * (l + 1.0) - 0.5) + vec2(-w.y, w.x) * c.y * (aLook.x + 1.2); vAt = vec2(c.x, c.y * (aLook.x + 1.2)); vLook = aLook; vWay = vec3(w, l); gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); }`;
const THREAD = `#version 300 es
precision highp float; in vec2 vAt; flat in vec4 vLook; flat in vec3 vWay; uniform float uSharp, uClock; out vec4 outColor;
void main() {
  float a = smoothstep(vLook.x + 0.5 / uSharp, vLook.x - 0.5 / uSharp, abs(vAt.y)); if (vLook.y > 0.5) { vec3 c = mix(vec3(0.16, 0.08, 0.035), vec3(0.62, 0.40, 0.18), smoothstep(0.35, -0.7, vAt.y / vLook.x)) * (abs(fract(vAt.x * 2.0 + 0.2) - 0.5) < 0.16 ? 0.55 : 1.0); outColor = vec4(c, 1) * a; return; }
  // Silk only shines when it's the right way round for the light, and then it has a bit of every colour in it.
  float shine = pow(abs(dot(vWay.xy, normalize(vec2(0.62, 0.78)))), 3.0), t = vLook.z + vAt.x * 0.25; vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (t + vec3(0.0, 0.33, 0.67))), c = mix(vec3(0.78, 0.86, 0.84), rainbow, 0.30 * shine); outColor = vec4(c, 1) * a * (0.26 + 0.56 * shine) * vLook.w;
}`;
// #endregion threads

// #region drops
const DROP_VERTEX = `#version 300 es
in vec4 aDrop; uniform vec2 uSize; out vec2 vAt; flat out vec4 vDrop;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float r = aDrop.z + 1.0; vAt = q * r; vDrop = aDrop; gl_Position = vec4((aDrop.xy + vAt) / uSize * 2.0 - 1.0, 0, 1); }`;
const DROP = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vAt; flat in vec4 vDrop; uniform sampler2D uBack; uniform vec2 uSize; uniform float uSharp; out vec4 outColor;
void main() {
  float r = vDrop.z; vec2 q = vAt / r; float l = length(q), a = smoothstep(r + 0.5 / uSharp, r - 0.5 / uSharp, length(vAt)); if (a <= 0.0) discard; float h = sqrt(max(0.0, 1.0 - l * l));
  // A drop's a strong lens. It turns the garden upside down and squeezes it in, so the bright sky is at the bottom.
  vec2 look = vec2(0.5, 0.36) - q * vec2(0.62, 0.52) * (0.55 + 0.45 * l) + (vDrop.xy / uSize - 0.5) * 0.35; vec3 c = textureLod(uBack, clamp(look, 0.01, 0.99), 0.0).rgb * 1.7 + vec3(0.05, 0.08, 0.07); c *= 1.0 - 0.80 * smoothstep(0.35, 1.0, l) * smoothstep(0.6, -0.9, q.y); c += vec3(1.0, 0.95, 0.82) * smoothstep(0.35, 0.95, q.y) * smoothstep(1.05, 0.70, l) * 0.80;
  float dot1 = smoothstep(0.30 + 0.25 / r, 0.12, length(q - vec2(0.34, -0.42))); c += vec3(1.0, 0.98, 0.92) * dot1 * 1.1; c += vec3(0.75, 0.88, 0.85) * h * 0.08 + 0.05; outColor = vec4(c / (1.0 + max(c - 0.85, 0.0) * 0.6), 1) * a;
}`;
// #endregion drops
const SPIDER_VERTEX = `#version 300 es
in vec4 aBody; uniform vec2 uSize; out vec2 vAt; void main() { vec2 q = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 17.0; vAt = q; vec2 p = aBody.xy + vec2(q.x * cos(aBody.z) - q.y * sin(aBody.z), q.x * sin(aBody.z) + q.y * cos(aBody.z)); gl_Position = vec4(p / uSize * 2.0 - 1.0, 0, 1); }`;
const SPIDER = `#version 300 es
precision highp float; precision highp int; in vec2 vAt; out vec4 outColor;
${COMMON}
float bean(vec2 p, vec2 c, vec2 r) { return (length((p - c) / r) - 1.0) * min(r.x, r.y); }
void main() {      // a garden spider: a big back with a white cross on it
  vec2 p = vAt; float back = bean(p, vec2(-6.0, 0), vec2(8.6, 6.8) - vec2(0, 0.10 * p.x)), head = bean(p, vec2(4.6, 0), vec2(4.2, 3.1)), a = smoothstep(0.4, -0.4, min(back, head)); vec2 q = p - vec2(-6.0, 0); vec3 c = mix(vec3(0.44, 0.23, 0.09), vec3(0.76, 0.50, 0.24), noise(p * 0.8) * 0.8); c = mix(c, vec3(0.20, 0.09, 0.04), smoothstep(0.4, 0.9, sin(abs(q.y) * 1.5 - q.x * 0.9)) * 0.55); float cross1 = min(length(vec2(max(abs(q.x - 1.6) - 3.6, 0.0), q.y)), length(vec2(q.x - 2.6, max(abs(q.y) - 2.6, 0.0)))); c = mix(c, vec3(0.98, 0.93, 0.80), smoothstep(1.0, 0.45, cross1 + 0.4 * noise(p * 2.0)));
  if (head < back) c = mix(vec3(0.30, 0.15, 0.06), vec3(0.60, 0.40, 0.22), noise(p)); if (length(vec2(p.x - 7.6, abs(p.y) - 1.0)) < 0.6) c = vec3(0.03); float d = min(back, head); c *= 0.55 + 0.55 * smoothstep(0.0, -4.5, d); c += vec3(1.0, 0.9, 0.7) * exp(-dot(p - vec2(-3.6, -3.0), p - vec2(-3.6, -3.0)) / 5.0) * 0.30; outColor = vec4(c * a, a);
}`;
const SHOW = `uniform sampler2D uScene, uPage; uniform vec2 uSize; uniform vec3 uCaret; void main() { vec3 c = texture(uScene, vUv).rgb; vec2 p = vUv * uSize; c *= 1.05 - 0.5 * dot(vUv - 0.5, vUv - 0.5) * 1.3; if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.3, uCaret.z * 0.5); c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(1.2, 0.0, length(max(q, 0.0)))); } if (p.y > ${BASE - 4}.0) { c *= 1.0 - 0.45 * texture(uPage, (p - vec2(1.5, 4.0)) / uSize).a; vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; } outColor = vec4(c, 1); }`;

// #region dew
/** Every place where a drop could hang: which thread it's on, and how far along. */
export function places(web, W, H) { const out = []; for (let i = 0; i < web.n; i++) { const j = web.next(i); if (j < 0) continue; const x0 = web.x[i], y0 = web.y[i], x1 = web.x[j], y1 = web.y[j], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(l / (EVERY * web.fine))); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; if (x > -4 && x < W + 4 && y > -4 && y < H) out.push({ i, j, t, x, y, luck: (i * 0.61803 + k * 0.3247) % 1, big: 0, r: 0, fall: 0, v: 0, wait: 0 }); } } return out; }
/** How big each one wants to be, from the picture of the words. */
export function wet(drops, ink, w, h, fine = 1) { let many = 0; for (const d of drops) { const x = Math.round(d.x), y = Math.round(d.y), on = x >= 0 && y >= 0 && x < w && y < h && ink[(y * w + x) * 4] > 110; d.big = on ? (2.65 + 0.75 * d.luck) * fine : d.luck < 0.42 ? 0.55 + 0.9 * d.luck : 0; if (on) many++; } return many; }
// #endregion dew

// #region run
let clock = 0, calm = 0, owed = 0, edited = true, hand = null, web = null, drops = [], spider = null, busy = 0;
/** Small letters need a finer web, or there aren't enough drops in a stroke. */
const fineness = () => { const px = parseFloat(getComputedStyle(words).fontSize); return px > 98 ? 1 : px > 76 ? 0.8 : 0.62; };
const spin = (W, fine) => { web = new Web(W * 0.5, 246, Math.hypot(W * 0.5, 256) + 8, fine); drops = places(web, W, BASE + 20); };
/** The spider goes where it's told, and moves a foot whenever that foot's been left too far behind. */
function crawl(dt) {
  const s = spider, tx = s.to[0] - s.x, ty = s.to[1] - s.y, l = Math.hypot(tx, ty), go = l > 3 ? Math.min(l, s.fast * dt) : 0; if (go) { s.x += tx / l * go; s.y += ty / l * go; const by = Math.atan2(ty, tx) - s.turn; s.turn += Math.atan2(Math.sin(by), Math.cos(by)) * (1 - Math.exp(-dt * 7)); }
  s.feet.forEach((f, i) => { const side = i < 4 ? -1 : 1, k = i % 4, a = s.turn + side * [0.45, 1.05, 1.95, 2.65][k], r = [25, 21, 20, 25][k], hx = s.x + Math.cos(a) * r, hy = s.y + Math.sin(a) * r; if (f.t < 1) { f.t = Math.min(1, f.t + dt * 9); f.x += (f.gx - f.x) * f.t; f.y += (f.gy - f.y) * f.t; } else if (Math.hypot(hx - f.x, hy - f.y) > 8 + 3 * ((i * 5) % 4) / 3) { f.t = 0; f.gx = hx + (go ? tx / l * 7 : 0); f.gy = hy + (go ? ty / l * 7 : 0); } }); return go;
}
const scene = pageScene(canvas, page, {
  name: 'dew-web', status: $('status'), onPlain: () => { shake.hidden = true; },
  setup({ sim, W, H, w }) {
    spin(W, 0.62); const most = [web.n * 2 + 32, drops.length]; spin(W, fineness()); spider ??= { x: W - 52, y: 44, to: [W - 52, 44], turn: 2.2, fast: 90, feet: Array.from({ length: 8 }, () => ({ x: W - 52, y: 44, gx: 0, gy: 0, t: 1 })) }; for (let i = 0; i < 40; i++) crawl(0.05); const k = { finish: new SharpFinish(sim, W, H, w, 2.1), inside: sim.program(INSIDE), show: sim.program(SHOW), ink: sim.target(Math.round(W), Math.round(H)), back: sim.target(Math.round(W * 0.6), Math.round(H * 0.6)), threads: new Instances(sim, THREAD_VERTEX, THREAD, { aLine: 4, aLook: 4 }, most[0]), drops: new Instances(sim, DROP_VERTEX, DROP, { aDrop: 4 }, most[1]), spider: new Instances(sim, SPIDER_VERTEX, SPIDER, { aBody: 4 }, 1), copy: sim.program('uniform sampler2D uFrom; void main() { outColor = texture(uFrom, vUv); }'), fresh: true }; const once = sim.program(MORNING); sim.run(once, k.back, { uSize: [W, H] }); sim.gl.deleteProgram(once.p); edited = true;
    k.free = () => { k.finish.free(); for (const o of [k.threads, k.drops, k.spider]) o.free(); sim.free(k.ink, k.back); for (const p of [k.inside, k.show, k.copy]) sim.gl.deleteProgram(p.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H, w }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (edited) { edited = false; sim.run(k.inside, k.ink, { uPage: tex, uSize }); if (fineness() !== web.fine) spin(W, fineness()); wet(drops, sim.read(k.ink), k.ink.w, k.ink.h, web.fine); busy = 1.5; }
    if (!still) { clock += dt; owed = Math.min(owed + dt, STEP * 14); if (hand) { const [a, b] = [hand.was, hand.at]; web.pull(b[0], b[1], [(b[0] - a[0]) * 9, (b[1] - a[1]) * 9]); hand.was = b; } } const wind = calm > REST - 5 ? 0 : breeze.valueAsNumber / 50; let fast = 0; for (; owed >= STEP; owed -= STEP) fast = web.step(STEP, wind, clock); busy = Math.max(0, busy - dt); if (!still) crawl(dt);
    // Drops hang on until the thread goes too fast for them. Then they fall, and after a while a new one grows.
    let n = 0; const grow = k.fresh || still ? 1 : 1 - Math.exp(-dt * 3.4); k.fresh = false; for (const d of drops) {
      const dx = web.dx[d.i] * (1 - d.t) + web.dx[d.j] * d.t, dy = web.dy[d.i] * (1 - d.t) + web.dy[d.j] * d.t; let x = d.x + dx, y = d.y + dy; if (d.fall) { d.v += 900 * dt; d.fall += d.v * dt; y = d.fall; x = d.fx; if (y > H + 20) { d.fall = d.v = d.r = 0; d.wait = 0.5 + d.luck * 1.6; } busy = Math.max(busy, 0.5); } else { if (d.wait > 0) { d.wait -= dt; busy = Math.max(busy, 1); } else d.r += (d.big - d.r) * grow; y += d.r * 0.35; if (d.r > 1.9 * web.fine && !still && Math.abs(web.vx[d.i]) + Math.abs(web.vy[d.i]) > 260 + 520 * d.luck) { d.fall = y; d.fx = x; d.v = 20; } } if (d.r > 0.3) { k.drops.data[n * 4] = x; k.drops.data[n * 4 + 1] = y; k.drops.data[n * 4 + 2] = d.r; k.drops.data[n * 4 + 3] = d.luck; n++; }
    }
    let m = 0; const thin = 0.4 + 0.6 * web.fine, add = (...v) => { k.threads.data.set(v, m++ * 8); }, X = (i) => web.x[i] + web.dx[i], Y = (i) => web.y[i] + web.dy[i]; for (let i = 0; i < web.n; i++) { const j = web.next(i), o = i + SPOKES; if (o < web.n) add(X(i), Y(i), X(o), Y(o), 0.42 * thin, 0, i * 0.013, 0.9); if (j >= 0) add(X(i), Y(i), X(j), Y(j), 0.33 * thin, 0, i * 0.031, thin); }
    const s = spider, near = (x, y) => { let best = 0, l = 1e9; for (let i = 0; i < web.n; i += 3) { const d = (web.x[i] - x) ** 2 + (web.y[i] - y) ** 2; if (d < l) { l = d; best = i; } } return [web.dx[best], web.dy[best]]; }, [sx, sy] = near(s.x, s.y); const legs = m; s.feet.forEach((f, i) => { const side = i < 4 ? -1 : 1, kk = i % 4, hx = s.x + Math.cos(s.turn) * (6 - kk * 2) - Math.sin(s.turn) * side * 2, hy = s.y + Math.sin(s.turn) * (6 - kk * 2) + Math.cos(s.turn) * side * 2, mx = (hx + f.x) / 2 - Math.sin(s.turn) * side * 5, my = (hy + f.y) / 2 + Math.cos(s.turn) * side * 5; add(hx + sx, hy + sy, mx + sx, my + sy, 1.15, 1, 0, 1); add(mx + sx, my + sy, f.x + sx, f.y + sy, 0.75, 1, 0, 1); }); k.spider.data.set([s.x + sx, s.y + sy, s.turn, 0]);
    const to = k.finish.scene, uSharp = to.w / W; sim.run(k.copy, to, { uFrom: k.back }); const all = k.threads.data; k.threads.draw(to, legs, { uSize, uSharp, uClock: clock }); k.drops.draw(to, n, { uBack: k.back, uSize, uSharp }); all.copyWithin(0, legs * 8, m * 8); k.threads.draw(to, m - legs, { uSize, uSharp, uClock: clock }); k.spider.draw(to, 1, { uSize });
    sim.run(k.show, null, { uScene: to, uPage: tex, uSize, uCaret: caretBox(canvas, words) }); return !still && (calm < REST || busy > 0 || !!hand);
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button')) return; const p = place(e); hand = { at: p, was: p }; if (spider && p[1] < BASE) { spider.to = [p[0], p[1]]; web.pull(p[0], p[1], [0, 130], 30); } wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; hand.at = place(e); wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; const h = hand; setTimeout(() => { if (hand === h) hand = null; }, 40); wake(); });
fitType(words, { most: 124, least: 58, room: () => 384, short: (over) => { $('status').textContent = over ? 'That\'s more words than the web can hold, so the end is hidden.' : ''; } });
page.addEventListener('input', (e) => { if (e.target === words) edited = true; wake(); });
document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); if (web && !reduced.matches) { for (let i = 0; i < web.n; i++) { web.vx[i] += 520 * Math.sin(web.y[i] * 0.02 + 1); web.vy[i] += 640; } } wake(); });
// #endregion hand
window.__web = { get frames() { return scene.frames; }, get drops() { return drops.length; }, set calm(v) { calm = v; busy = 0; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The web stops shaking', expect: 'pass', why: 'Pull a web in plain script, let it go, and see how fast its fastest knot is after eight seconds', run: async () => { const t = new Web(100, 100, 90); t.pull(100, 100, [0, 600]); const first = t.step(STEP); let end = 0; for (let i = 0; i < 8 / STEP; i++) end = t.step(STEP); return need(end < 1 && first > 100, `It went from ${first.toFixed(0)} to ${end.toFixed(2)} px a second, with ${t.n} knots.`); } },
  { name: 'Big drops hang where there\'s ink', expect: 'pass', why: 'Hold the same web up to a picture of a square, and compare the drops inside it with the ones outside', run: async () => { const t = new Web(100, 100, 90), all = places(t, 200, 200), ink = new Uint8Array(200 * 200 * 4); for (let y = 60; y < 140; y++) for (let x = 60; x < 140; x++) ink[(y * 200 + x) * 4] = 255; const many = wet(all, ink, 200, 200), wrong = all.filter((d) => (d.big > 1.5) !== (Math.abs(d.x - 99.5) < 40.1 && Math.abs(d.y - 99.5) < 40.1)).length; return need(many > 120 && wrong < 12, `${many} big drops out of ${all.length}, and ${wrong} on the wrong side of the edge.`); } },
];
runTests($('tests'), supported ? tests : []);
