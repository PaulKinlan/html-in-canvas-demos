// A page that turns to smoke. A fluid simulation carries two things: a map that says which part of the
// page each point came from, and the glow that has come loose from it. A drag stirs the fluid, the words
// go with it, and as the air stills the map relaxes to where it started and the page is a page again.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, namedBy } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('air'), card = $('card'), track = $('track'), hold = $('hold');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region fluid
// Stam's stable fluids on a coarse grid: carry the velocity along itself, add the finger, add back the
// curl a coarse grid loses, then take out whatever would pile the air up.
const CARRY = `
uniform sampler2D uVelocity, uFrom; uniform vec2 uSize; uniform float uDt, uKeep;
void main() { vec2 v = texture(uVelocity, vUv).xy; outColor = texture(uFrom, vUv - v * uDt / uSize) * uKeep; }`;
const PUSH = `
uniform sampler2D uVelocity; uniform vec2 uSize, uA, uB, uForce, uCell; uniform float uDt, uRadius, uSwirl;
float curl(vec2 c) { return texture(uVelocity, c + vec2(uCell.x, 0)).y - texture(uVelocity, c - vec2(uCell.x, 0)).y - texture(uVelocity, c + vec2(0, uCell.y)).x + texture(uVelocity, c - vec2(0, uCell.y)).x; }
void main() {
  vec2 v = texture(uVelocity, vUv).xy, p = vUv * uSize, ab = uB - uA;
  float h = clamp(dot(p - uA, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
  float d = length(p - uA - ab * h);
  v += uForce * exp(-d * d / (uRadius * uRadius));
  float c = curl(vUv);
  vec2 g = vec2(abs(curl(vUv + vec2(uCell.x, 0))) - abs(curl(vUv - vec2(uCell.x, 0))), abs(curl(vUv + vec2(0, uCell.y))) - abs(curl(vUv - vec2(0, uCell.y))));
  g /= length(g) + 0.5;
  v += vec2(g.y, -g.x) * c * uSwirl * uDt;
  vec2 e = smoothstep(vec2(0), uCell * 3.0, vUv) * smoothstep(vec2(0), uCell * 3.0, 1.0 - vUv);
  outColor = vec4(clamp(v, -2600.0, 2600.0) * e.x * e.y, 0, 1);
}`;
const DIVERGENCE = `
uniform sampler2D uVelocity; uniform vec2 uCell;
void main() { outColor = vec4(0.5 * (texture(uVelocity, vUv + vec2(uCell.x, 0)).x - texture(uVelocity, vUv - vec2(uCell.x, 0)).x + texture(uVelocity, vUv + vec2(0, uCell.y)).y - texture(uVelocity, vUv - vec2(0, uCell.y)).y), 0, 0, 1); }`;
const PRESSURE = `
uniform sampler2D uPressure, uDivergence; uniform vec2 uCell;
void main() { outColor = vec4((texture(uPressure, vUv + vec2(uCell.x, 0)).x + texture(uPressure, vUv - vec2(uCell.x, 0)).x + texture(uPressure, vUv + vec2(0, uCell.y)).x + texture(uPressure, vUv - vec2(0, uCell.y)).x - texture(uDivergence, vUv).x) * 0.25, 0, 0, 1); }`;
const PROJECT = `
uniform sampler2D uVelocity, uPressure; uniform vec2 uCell;
void main() { vec2 g = 0.5 * vec2(texture(uPressure, vUv + vec2(uCell.x, 0)).x - texture(uPressure, vUv - vec2(uCell.x, 0)).x, texture(uPressure, vUv + vec2(0, uCell.y)).x - texture(uPressure, vUv - vec2(0, uCell.y)).x); outColor = vec4(texture(uVelocity, vUv).xy - g, 0, 1); }`;
// #endregion fluid

// #region map
// The map holds, for each point of the air, how far away the piece of page now there started (xy, in CSS
// pixels) and how long it's been smoke (z). Carrying the map in place of the colours means the words
// are always drawn from the page's own sharp picture.
const MAP = `
uniform sampler2D uVelocity, uMap; uniform vec2 uSize; uniform float uDt, uHeal;
void main() {
  vec2 v = texture(uVelocity, vUv).xy, back = v * uDt;
  vec3 m = texture(uMap, vUv - back / uSize).xyz;
  vec2 d = m.xy - back;
  float speed = length(v);
  float heal = uHeal * (1.0 - smoothstep(6.0, 90.0, speed));       // it settles where the air is calm
  d *= exp(-uDt * heal);
  d -= normalize(d + 1e-5) * min(length(d), heal * uDt * 5.0);      // and finishes, so the text ends up exact
  float heat = max(m.z * exp(-uDt * heal * 1.2), smoothstep(14.0, 240.0, speed));
  outColor = vec4(d, heat, 1);
}`;
const GLOW = `
uniform sampler2D uVelocity, uGlow, uMap, uPage; uniform vec2 uSize; uniform float uDt, uTime;
void main() {
  vec2 v = texture(uVelocity, vUv).xy;
  v.y -= 16.0;                                                     // loose smoke rises
  vec3 g = texture(uGlow, vUv - v * uDt / uSize).rgb * exp(-uDt * 0.62);
  vec3 m = texture(uMap, vUv).xyz; vec4 t = texture(uPage, vUv + m.xy / uSize);
  outColor = vec4(g + t.rgb * m.z * uDt * 1.5, 1);
}`;
// #endregion map

// #region look
const LOOK = `
uniform sampler2D uPage, uMap, uGlow, uVelocity; uniform vec2 uSize, uCell; uniform float uTime;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
void main() {
  vec3 m = texture(uMap, vUv).xyz; vec2 at = vUv + m.xy / uSize;
  float heat = smoothstep(0.02, 0.9, m.z);
  vec2 v = texture(uVelocity, vUv).xy; vec2 along = v / (length(v) + 40.0) * 5.0 * heat / uSize;
  vec4 page = vec4(0);                                              // blurred along the flow where it's moving
  for (int i = -3; i <= 3; i++) page += texture(uPage, at + along * float(i) * 0.6);
  page /= 7.0;
  // Red, green and blue come apart a little in the hot parts, like light through warm air.
  page.r = mix(page.r, texture(uPage, at + along * 1.8).r, heat * 0.7);
  page.b = mix(page.b, texture(uPage, at - along * 1.8).b, heat * 0.7);
  vec3 glow = texture(uGlow, vUv).rgb;
  vec2 e = uCell * 0.8;
  float gx = dot(texture(uGlow, vUv + vec2(e.x, 0)).rgb - texture(uGlow, vUv - vec2(e.x, 0)).rgb, vec3(0.4)), gy = dot(texture(uGlow, vUv + vec2(0, e.y)).rgb - texture(uGlow, vUv - vec2(0, e.y)).rgb, vec3(0.4));
  float fold = clamp(0.75 + (-gx - gy) * 3.0, 0.3, 1.9);            // light from the top left across the folds
  vec3 bg = mix(vec3(0.020, 0.022, 0.040), vec3(0.052, 0.030, 0.066), vUv.y) + vec3(0.05, 0.03, 0.09) * exp(-3.0 * length(vUv - vec2(0.75, 0.2)));
  vec3 col = bg + glow * fold * 0.85;
  float keep = mix(1.0, 0.52, heat);
  col = col * (1.0 - page.a * keep * 0.9) + page.rgb * keep * (1.0 + heat * 0.5);
  col = 1.0 - exp(-col * 1.35);
  col = mix(col, page.rgb + bg * (1.0 - page.a), 1.0 - smoothstep(0.0, 0.05, heat + dot(glow, vec3(0.6))));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 160.0;      // hides the banding in the dark
  outColor = vec4(col, 1);
}`;
// #endregion look

// #region run
let time = 0, strokes = [], calm = 0, playing = false, stats = { reads: 0 };
const scene = pageScene(canvas, card, {
  name: 'smoke-page', status: $('status'),
  setup({ sim, W, H, w, h }) {
    const gw = Math.round(W / 3.2), gh = Math.round(H / 3.2), mw = Math.round(Math.min(w, W * 1.5)), mh = Math.round(Math.min(h, H * 1.5));
    const P = { carry: CARRY, push: PUSH, div: DIVERGENCE, press: PRESSURE, project: PROJECT, map: MAP, glow: GLOW, look: LOOK }, k = { cell: [1 / gw, 1 / gh], unit: W / gw };
    for (const n in P) k[n] = sim.program(P[n]);
    k.v = sim.pair(gw, gh, 'rgba16f'); k.p = sim.pair(gw, gh, 'rgba16f'); k.d = sim.target(gw, gh, 'rgba16f');
    k.m = sim.pair(mw, mh, 'rgba16f'); k.g = sim.pair(mw >> 1, mh >> 1, 'rgba16f');
    k.free = () => { sim.free(k.v, k.p, k.d, k.m, k.g); for (const n in P) sim.gl.deleteProgram(k[n].p); };
    calm = 9;
    return k;
  },
  frame({ sim, kit: k, page, dt, now, W, H }) {
    time += dt;
    const size = [W, H], breath = card.elements.breath.value / 100;
    if (playing) for (const b of beats) {                          // while it plays, the title breathes smoke
      const a = time * b.f + b.o, x = W * (0.5 + 0.42 * Math.sin(a)), y = H * (0.2 + 0.09 * Math.sin(a * 1.7));
      if (b.x !== undefined) strokes.push([b.x, b.y, x, y, (x - b.x) * 5, (y - b.y) * 5 - 300 * dt, 26]);
      b.x = x; b.y = y;
    }
    if (strokes.length) calm = 0; else calm += dt;
    const active = calm < 9;
    // The fluid runs in real time, in steps short enough to stay smooth.
    const n = active ? Math.min(4, Math.max(1, Math.ceil(dt / 0.02))) : 0;
    for (let i = 0; i < n; i++) {
      const t = Math.min(dt, 0.2) / n;
      sim.run(k.carry, k.v.write, { uVelocity: k.v.read, uFrom: k.v.read, uSize: size, uDt: t, uKeep: Math.exp(-t * 1.15) }); k.v.swap();
      const todo = i === 0 ? strokes.splice(0, 6) : [];
      if (!todo.length) todo.push([0, 0, 0, 0, 0, 0, 1]);
      todo.forEach((s, j) => { sim.run(k.push, k.v.write, { uVelocity: k.v.read, uSize: size, uCell: k.cell, uDt: j ? 0 : t, uA: [s[0], s[1]], uB: [s[2], s[3]], uForce: [s[4], s[5]], uRadius: s[6], uSwirl: 9 }); k.v.swap(); });
      sim.run(k.div, k.d, { uVelocity: k.v.read, uCell: k.cell });
      for (let j = 0; j < 14; j++) { sim.run(k.press, k.p.write, { uPressure: k.p.read, uDivergence: k.d, uCell: k.cell }); k.p.swap(); }
      sim.run(k.project, k.v.write, { uVelocity: k.v.read, uPressure: k.p.read, uCell: k.cell }); k.v.swap();
      sim.run(k.map, k.m.write, { uVelocity: k.v.read, uMap: k.m.read, uSize: size, uDt: t, uHeal: hold.checked ? 0 : 0.35 + breath * 2.6 }); k.m.swap();
      sim.run(k.glow, k.g.write, { uVelocity: k.v.read, uGlow: k.g.read, uMap: k.m.read, uPage: page, uSize: size, uDt: t, uTime: time }); k.g.swap();
    }
    // The last of the drift is less than a pixel. Clear it before the loop stops.
    if (!active && !hold.checked && !k.clear) { sim.run(k.map, k.m.write, { uVelocity: k.v.read, uMap: k.m.read, uSize: size, uDt: 1, uHeal: 1000 }); k.m.swap(); }
    k.clear = !active;
    sim.run(k.look, null, { uPage: page, uMap: k.m.read, uGlow: k.g.read, uVelocity: k.v.read, uSize: size, uCell: [2 / k.m.w, 2 / k.m.h], uTime: time });
    return active || playing;
  },
});
const beats = [{ f: 0.9, o: 0 }, { f: -0.67, o: 2 }];
// #endregion run

// #region input
// A press on a control is a press. A drag stirs, wherever it starts. The form is where it is laid out
// once the smoke has settled, so a press waits for nothing: it lands where the control belongs.
let last = null;
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, performance.now()]; };
canvas.addEventListener('pointerdown', (e) => { last = at(e); });
canvas.addEventListener('pointermove', (e) => {
  const p = at(e);
  if (last && (e.buttons || e.pointerType === 'mouse') && p[2] - last[2] < 160) {
    const dx = p[0] - last[0], dy = p[1] - last[1], k = (e.buttons ? 17 : 6) * (reduced.matches ? 0.3 : 1);
    if (Math.hypot(dx, dy) > 0.5) { strokes.push([last[0], last[1], p[0], p[1], dx * k, dy * k, e.buttons ? 38 : 24]); if (strokes.length > 12) strokes.shift(); scene.wake(); }
  }
  last = p;
});
canvas.addEventListener('pointerleave', () => { last = null; });
card.addEventListener('submit', (e) => {
  e.preventDefault();
  playing = !playing && !reduced.matches;
  $('play').textContent = playing ? 'Pause' : 'Play';
  for (const b of beats) b.x = undefined;
  scene.wake();
});
card.addEventListener('input', () => scene.wake());
card.addEventListener('change', () => { calm = Math.min(calm, 3); scene.wake(); });
function gust() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  for (let i = 0; i < 6; i++) { const y = H * (0.12 + i * 0.12), d = i % 2 ? 1 : -1; strokes.push([W * 0.5 - d * W * 0.45, y, W * 0.5 + d * W * 0.45, y + 20, d * 620, 120 - i * 50, 40]); }
  scene.wake();
}
$('gust').addEventListener('click', gust);
// #endregion input
window.__smoke = { scene, gust, stir(...a) { strokes.push(a); scene.wake(); }, get calm() { return calm; } };

// ---------------------------------------------------------------- live checks
const FORM = '<form drawable style="margin:0;width:240px;padding:12px;font:16px system-ui;box-sizing:border-box"><label>Name <input id="n" value="a" style="width:100px"></label> <input type="range" id="r"></form>';
const tests = [
  { name: 'Typing and sliding each raise a paint event that names the form', expect: 'pass', why: 'Change the field, then the slider, and read changedElements after each. The smoke is fed from this picture.',
    run: async () => {
      const f = await drawn(FORM, 260, 100);
      const a = await namedBy(f, () => { f.el.querySelector('#n').value = 'smoke'; }); await f.redraw();
      const b = await namedBy(f, () => { f.el.querySelector('#r').value = 90; });
      return need(a?.includes(f.el) && b?.includes(f.el), `Field: ${a ? 'named' : 'no event'}. Slider: ${b ? 'named' : 'no event'}.`);
    } },
  { name: 'The map relaxes to exactly zero, so the text ends up where it was', expect: 'pass', why: 'Run the shader\'s two settling lines in JavaScript on a displacement of 300 px at 60 steps a second',
    run: async () => {
      let d = 300, t = 0; const heal = 0.35 + 0.5 * 2.6, dt = 1 / 60;
      while (d > 0 && t < 30) { d *= Math.exp(-dt * heal); d -= Math.min(d, heal * dt * 5); t += dt; }
      return need(d === 0, `300 px reached 0 after ${t.toFixed(1)} s of still air.`);
    } },
];
runTests($('tests'), supported ? tests : []);
