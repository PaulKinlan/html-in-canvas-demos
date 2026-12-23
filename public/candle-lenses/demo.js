// A form shown with one candle. There are thousands of small glass lenses in front of it, and every one of them
// shows the same flame, upside down. Where there's ink, a lens turns to face the candle and fills with light.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wall'), page = $('page'), size = $('size');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const GAP = 8.6, ROW = GAP * Math.sqrt(3) / 2, STEP = 1 / 60, REST = 25;      // CSS pixels between lenses, between rows, and seconds before the flame holds still

const COMMON = `
const float GAP = ${GAP.toFixed(3)}, ROW = ${ROW.toFixed(5)};
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
// Not pow(x, 2.0): GLSL leaves pow() of a negative number undefined, and some GPUs answer NaN.
float sq(float x) { return x * x; }
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec2 middle(vec2 id) { return vec2((id.x + 0.5 * mod(id.y, 2.0)) * GAP, id.y * ROW); }
// Pale parts of the page are brass plates, and lenses leave them alone.
float plate(vec4 t) { return smoothstep(0.55, 0.65, min(t.r, min(t.g, t.b)) / max(t.a, 0.01)) * step(0.5, t.a) * step(max(t.r, t.g) - t.b, 0.14); }
`;
// #region turn
// One texel for each lens. x is how far it has turned towards the flame (1 is all the way) and y is how fast it's
// turning. It's a spring, and the ones a long way from the candle hear about it later.
const TURN = COMMON + `
uniform sampler2D uWas, uPage; uniform vec2 uSize, uFlame; uniform float uDt, uSince, uStill;
void main() {
  vec2 id = floor(gl_FragCoord.xy), p = middle(id); vec4 me = texelFetch(uWas, ivec2(id), 0); float ink = 0.0; for (int i = 0; i < 7; i++) { float a = float(i) * 1.0472; vec2 o = i == 6 ? vec2(0) : vec2(cos(a), sin(a)) * GAP * 0.33; vec4 t = texture(uPage, (p + o) / uSize); ink += t.a * step(max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)), 2.0) * step(0.3 * t.a, t.r - t.b); } ink = smoothstep(0.12, 0.72, ink / 7.0);
  float heard = step(length(p - uFlame) * 0.0011 + 0.10 * hash(id), uSince); me.z = mix(me.z, ink, heard); if (uStill > 0.5) { outColor = vec4(ink, 0, ink, 1); return; }
  float stiff = 90.0 + 80.0 * hash(id + 4.0); me.y += ((me.z - me.x) * stiff - me.y * 9.5) * uDt; me.x += me.y * uDt; outColor = me;
}`;
// #endregion turn

// #region flame
const FLAME = `
// A candle flame. y goes up from 0 at the wick to 1 at the tip.
vec3 flame(vec2 p, float clock) {
  float y = p.y; p.x += (0.10 * sin(clock * 3.1 + y * 2.0) + 0.05 * sin(clock * 7.7 + y * 5.0)) * y * y; float tall = 1.0 + 0.05 * sin(clock * 9.0) + 0.04 * sin(clock * 14.3 + 1.0), t = clamp(y / tall, 0.0, 1.0), wide = 0.30 * pow(t + 0.02, 0.42) * pow(1.0 - t, 0.62) * 1.55, d = abs(p.x) / max(wide, 0.001), in1 = smoothstep(1.0, 0.55, d) * step(0.0, y) * step(y, tall);
  vec3 body = mix(vec3(1.0, 0.52, 0.12), vec3(1.0, 0.93, 0.66), smoothstep(1.0, 0.2, d) * smoothstep(0.08, 0.40, t)); float hollow = exp(-sq((y - 0.12) / 0.12)) * smoothstep(0.8, 0.0, d); vec3 c = body * in1 * (0.6 + 1.9 * smoothstep(0.05, 0.45, t)) * (1.0 - 0.75 * hollow);
  c += vec3(0.10, 0.22, 0.95) * in1 * smoothstep(0.26, 0.0, t) * 0.8; c += vec3(1.0, 0.46, 0.12) * 0.26 * exp(-dot((p - vec2(0, 0.45)) * vec2(1.7, 1.1), (p - vec2(0, 0.45)) * vec2(1.7, 1.1)) * 3.0); return c;
}`;
// #endregion flame

// #region look
const LOOK = COMMON + FLAME + `
uniform sampler2D uTurn, uPage; uniform vec2 uSize, uFlame, uMany; uniform float uClock, uGlass;
void main() {
  vec2 p = vUv * uSize; float row = round(p.y / ROW); vec2 id = vec2(0); float near = 1e9; for (int i = -1; i <= 1; i++) { float y = row + float(i); vec2 k = vec2(round(p.x / GAP - 0.5 * mod(y, 2.0)), y); float d = distance(middle(k), p); if (d < near) { near = d; id = k; } }
  vec2 at = middle(id), q = (p - at) / (GAP * 0.485); float r = length(q), px = 1.0 / (GAP * 0.485) * uSize.x / float(textureSize(uPage, 0).x), here = texelFetch(uTurn, ivec2(clamp(id, vec2(0), uMany - 1.0)), 0).x;
  vec2 away = at - uFlame; float far = length(away), warm = exp(-far / 230.0); vec3 c = vec3(0.020, 0.013, 0.010) + vec3(0.10, 0.042, 0.014) * warm * (0.8 + 0.3 * sin(uClock * 9.0));
  // Inside the lens. It turns the picture over, and it bends more near its rim. Where the flame sits in it depends
  // on where the lens is, and on which way it has been turned.
  float bulge = 1.0 / sqrt(max(1.0 - r * r * 0.72, 0.05)); vec2 side = normalize(away + vec2(0.01, 0.02)), turned = side * (1.0 - here) * 1.28 + away / uSize * 0.42 * here; vec2 f = vec2(-q.x, q.y) * bulge * mix(0.80, 0.30, uGlass) + turned; vec3 lit = flame(vec2(f.x, f.y + 0.50), uClock + hash(id) * 0.12);
  vec3 glass = lit * mix(0.35, 1.30, clamp(here, 0.0, 1.0)) * (0.45 + 0.85 * exp(-far / 420.0)) + vec3(0.075, 0.034, 0.014) * (0.35 + 1.5 * warm) * (1.15 - 0.6 * q.y); float rim = smoothstep(0.62, 1.0, r); glass *= 1.0 - 0.55 * rim; vec2 l = normalize(uFlame - at + 0.01); glass += vec3(1.0, 0.62, 0.26) * pow(max(dot(q, l), 0.0), 5.0) * rim * (0.22 + 0.7 * warm); glass += vec3(0.5, 0.6, 0.8) * exp(-dot(q - vec2(-0.42, -0.45), q - vec2(-0.42, -0.45)) * 22.0) * 0.10;
  c = mix(c * vec3(0.9, 0.8, 0.7), glass, smoothstep(1.0, 1.0 - px * 1.6, r));
  // Plates of brass for the parts you need to read.
  vec4 t = texture(uPage, vUv); vec2 e = 1.4 / uSize; float a = t.a, m = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0; m += plate(texture(uPage, vUv + o * 4.0 / uSize)); } float inside = step(0.5, t.a) * step(0.5, max(plate(t), m)); if (inside > 0.0) { float low = min(t.r, min(t.g, t.b)); float brush = noise(vec2(p.x * 0.05, p.y * 1.6)) * 0.5 + noise(vec2(p.x * 0.2, p.y * 3.5)) * 0.5; vec3 l3 = normalize(vec3(uFlame - p, 90.0)); float spec = exp(-sq((p.y - uFlame.y) / 130.0)) * exp(-sq((p.x - uFlame.x) / 150.0)); vec3 brass = vec3(0.50, 0.33, 0.13) * (0.30 + 0.35 * brush) * (0.75 + 1.0 * exp(-length(uFlame - p) / 260.0)) + vec3(1.0, 0.72, 0.34) * spec * (0.20 + 0.35 * brush); float lip = texture(uPage, vUv - e).a - texture(uPage, vUv + e).a; c = mix(vec3(0.030, 0.016, 0.008), brass, smoothstep(0.2, 0.85, low)) + brass * max(lip, 0.0) * 1.5; }
  // The candle itself, in front of the glass.
  vec2 w = p - uFlame; float stick = smoothstep(8.6, 7.6, abs(w.x)) * smoothstep(3.0, 4.5, w.y + 1.6 * cos(w.x * 0.35)) * smoothstep(74.0, 40.0, w.y); vec3 wax = mix(vec3(1.0, 0.56, 0.22), vec3(0.42, 0.20, 0.09), smoothstep(0.0, 46.0, w.y)) * (0.55 + 0.45 * sqrt(max(1.0 - w.x * w.x / 74.0, 0.0))) * 0.9; c = mix(c, wax, stick); c = mix(c, vec3(0.02), smoothstep(1.2, 0.5, abs(w.x)) * step(-8.0, w.y) * step(w.y, 4.5)); vec3 fire = flame(vec2(w.x, -w.y - 3.0) / 46.0, uClock); c = c * (1.0 - clamp(fire.r, 0.0, 1.0) * 0.9) + fire * 1.25; outColor = vec4(c, 1);
}`;
// The picture at an eighth of the size, with every pixel counted, so that the dots don't beat with the grid.
const LESS = 'uniform sampler2D uFrom; uniform vec2 uStep; uniform float uCut; void main() { vec3 s = vec3(0); for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) s += max(texture(uFrom, vUv + (vec2(x, y) + 0.5) * uStep).rgb - uCut, 0.0); outColor = vec4(s / 16.0, 1); }';
const BLUR = 'uniform sampler2D uFrom; uniform vec2 uStep; uniform float uCut; void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 10.0); s += max(texture(uFrom, vUv + uStep * float(i)).rgb - uCut, 0.0) * k; w += k; } outColor = vec4(s / w, 1); }';
const SHOW = COMMON + 'uniform sampler2D uWall, uGlow; void main() { vec3 c = texture(uWall, vUv).rgb + texture(uGlow, vUv).rgb * vec3(1.0, 0.62, 0.30) * 0.9; c *= 1.0 - 0.35 * pow(length(vUv - 0.5) * 1.3, 3.0); c = 1.0 - exp(-c * 1.5); outColor = vec4(pow(c, vec3(0.88)) + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1); }';
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, since = 0, aim = null, at = null;
const scene = pageScene(canvas, page, {
  name: 'candle-lenses', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const P = { turn: TURN, look: LOOK, less: LESS, blur: BLUR, show: SHOW }, k = {}; for (const n in P) k[n] = sim.program(P[n]); const by = Math.min(1, 2.4 * W / w); k.many = [Math.ceil(W / GAP) + 2, Math.ceil(H / ROW) + 2]; k.lens = sim.pair(...k.many, 'rgba16f', 'nearest'); k.wall = sim.target(Math.round(w * by), Math.round(h * by), 'rgba16f'); k.glow = [0, 1].map(() => sim.target(w >> 3, h >> 3, 'rgba16f'));
    k.free = () => { sim.free(k.lens, k.wall, ...k.glow); for (const n in P) sim.gl.deleteProgram(k[n].p); }; since = 0; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const uSize = [W, H]; since += dt; calm += dt; if (!reduced.matches) clock += dt; owed = Math.min(0.12, owed + dt);
    const want = aim ?? [W * (0.5 + 0.10 * Math.sin(clock * 0.45)), H * 0.625]; at = (at ?? want).map((v, i) => v + (want[i] - v) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 5)));
    if (reduced.matches) owed = STEP; for (; owed >= STEP; owed -= STEP) { sim.run(k.turn, k.lens.write, { uWas: k.lens.read, uPage: tex, uSize, uFlame: at, uDt: STEP, uSince: since, uStill: reduced.matches ? 1 : 0 }); k.lens.swap(); }
    sim.run(k.look, k.wall, { uTurn: k.lens.read, uPage: tex, uSize, uFlame: at, uMany: k.many, uClock: clock, uGlass: size.valueAsNumber / 100 });
    const [a, b] = k.glow; sim.run(k.less, a, { uFrom: k.wall, uStep: [0.25 / a.w, 0.25 / a.h], uCut: 0.2 }); sim.run(k.blur, b, { uFrom: a, uStep: [1 / a.w, 0], uCut: 0 }); sim.run(k.blur, a, { uFrom: b, uStep: [0, 1 / a.h], uCut: 0 }); sim.run(k.show, null, { uWall: k.wall, uGlow: k.glow[0] });
    return !reduced.matches && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas);
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); aim = [e.clientX - r.left, Math.min(e.clientY - r.top, r.height - 236)]; wake(); });
canvas.addEventListener('pointerleave', () => { aim = null; }); addEventListener('pointercancel', () => { aim = null; });
// A new wave of turning starts with an edit, unless the last one is still on its way.
const turn = () => { if (since > 0.6) since = 0; wake(); };
page.addEventListener('input', turn);
page.addEventListener('submit', (e) => { e.preventDefault(); const w = $('words'); w.textContent = w.textContent.trim() === 'One\nflame' ? 'Lit\ntwice' : 'One\nflame'; turn(); });
// #endregion hand
window.__candle = { get frames() { return scene.frames; }, get clock() { return clock; }, get at() { return at; }, get many() { return scene.kit.many; }, set calm(v) { calm = v; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says which lenses to turn', expect: 'pass', why: 'Draw orange text and a white plate with nothing behind them, and count the lenses with ink under them',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#ff9a2e;font:900 60px/70px system-ui">On <b style="background:#fff;color:#fff">x</b></div>', 240, 70), { data, width, height } = pixels(f), by = width / 240; let on = 0, off = 0, plate = 0; for (let y = 4; y < 70; y += ROW) for (let x = 4; x < 240; x += GAP) { const i = (Math.min(height - 1, Math.round(y * by)) * width + Math.round(x * by)) * 4; if (data[i + 3] < 128) off++; else if (data[i + 2] > 200) plate++; else on++; } return need(on > 20 && off > 20 && plate > 5, `${on} lenses turn to the flame, ${off} don't, and ${plate} are under the plate.`); } },
  { name: 'The spring settles', expect: 'pass', why: 'Run the slackest and the stiffest lens for 2 seconds in plain script, with the same numbers as the shader',
    run: async () => { const go = (stiff) => { let x = 0, v = 0, top = 0; for (let i = 0; i < 120; i++) { v += ((1 - x) * stiff - v * 9.5) * STEP; x += v * STEP; top = Math.max(top, x); } return [x, top]; }, a = go(90), b = go(170); return need([a, b].every(([x]) => Math.abs(x - 1) < 0.005), `Both end up facing the flame. They swing ${((a[1] - 1) * 100).toFixed(0)}% and ${((b[1] - 1) * 100).toFixed(0)}% too far on the way.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The lenses start turning then',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">One flame</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Two flames'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
