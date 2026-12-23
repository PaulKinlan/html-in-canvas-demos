// A form on a soap film. The film is about as thick as light is long, so its thickness decides its colour. It
// drains and swirls, the letters are where it's thickest, and you can stir it, pop it and dip it again.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('film'), page = $('page'), soap = $('soap');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const CELL = 4, STEP = 1 / 60, REST = 40, TEAR = 1500;     // CSS pixels for each cell of the flow, seconds before it rests, and how fast a hole opens

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// How thick the film wants to be at each height, in hundreds of nanometres. Soap runs down, so it's thin at the top.
float level(float y, float soap) { return mix(0.4, 5.2, pow(y, 1.05)) * soap + 0.4; }
`;
// #region flow
const CARRY = `
uniform sampler2D uSpeed, uFrom; uniform vec2 uSize; uniform float uDt, uKeep;
void main() { vec2 v = texture(uSpeed, vUv).xy; outColor = texture(uFrom, vUv - v * uDt / uSize) * uKeep; }`;
// What moves the film. Thick parts sink and thin parts rise, until each is at its own level. That's most of it.
const PUSH = COMMON + `
uniform sampler2D uSpeed, uThick; uniform vec2 uSize, uCell, uA, uB, uDrag; uniform float uDt, uSoap, uClock;
float curl(vec2 c) { return texture(uSpeed, c + vec2(uCell.x, 0)).y - texture(uSpeed, c - vec2(uCell.x, 0)).y - texture(uSpeed, c + vec2(0, uCell.y)).x + texture(uSpeed, c - vec2(0, uCell.y)).x; }
void main() {
  vec2 v = texture(uSpeed, vUv).xy, p = vUv * uSize, ab = uB - uA; float h = texture(uThick, vUv).x, off = h - level(vUv.y, uSoap); v.y += clamp(off, -2.5, 2.5) * 95.0 * uDt;
  vec2 g = vec2(abs(curl(vUv + vec2(uCell.x, 0))) - abs(curl(vUv - vec2(uCell.x, 0))), abs(curl(vUv + vec2(0, uCell.y))) - abs(curl(vUv - vec2(0, uCell.y)))); g /= length(g) + 0.5; v += vec2(g.y, -g.x) * curl(vUv) * 9.0 * uDt;
  float a = noise(p * 0.012 + vec2(0, uClock * 0.13)) * 12.566 + uClock * 0.2; v += vec2(cos(a), sin(a)) * 15.0 * uDt;       // the air in the room
  float t = clamp(dot(p - uA, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0), d = length(p - uA - ab * t); v += uDrag * exp(-d * d / 700.0);
  vec2 e = smoothstep(vec2(0), uCell * 2.5, vUv) * smoothstep(vec2(0), uCell * 2.5, 1.0 - vUv); outColor = vec4(clamp(v, -900.0, 900.0) * e.x * e.y, 0, 1);
}`;
const PILE = `
uniform sampler2D uSpeed; uniform vec2 uCell;
void main() { outColor = vec4(0.5 * (texture(uSpeed, vUv + vec2(uCell.x, 0)).x - texture(uSpeed, vUv - vec2(uCell.x, 0)).x + texture(uSpeed, vUv + vec2(0, uCell.y)).y - texture(uSpeed, vUv - vec2(0, uCell.y)).y), 0, 0, 1); }`;
const PRESS = `
uniform sampler2D uPress, uPile; uniform vec2 uCell;
void main() { outColor = vec4((texture(uPress, vUv + vec2(uCell.x, 0)).x + texture(uPress, vUv - vec2(uCell.x, 0)).x + texture(uPress, vUv + vec2(0, uCell.y)).x + texture(uPress, vUv - vec2(0, uCell.y)).x - texture(uPile, vUv).x) * 0.25, 0, 0, 1); }`;
const LEVEL = `
uniform sampler2D uSpeed, uPress; uniform vec2 uCell;
void main() { vec2 g = 0.5 * vec2(texture(uPress, vUv + vec2(uCell.x, 0)).x - texture(uPress, vUv - vec2(uCell.x, 0)).x, texture(uPress, vUv + vec2(0, uCell.y)).x - texture(uPress, vUv - vec2(0, uCell.y)).x); outColor = vec4(texture(uSpeed, vUv).xy - g, 0, 1); }`;
// #endregion flow

// #region thickness
// The thickness itself, carried by the flow. Soap runs out of the letters, and thin film peels off the frame and rises.
const THICK = COMMON + `
uniform sampler2D uSpeed, uThick, uPage; uniform vec2 uSize; uniform float uDt, uSoap, uClock, uStart;
void main() {
  vec2 p = vUv * uSize; float rest = level(vUv.y, uSoap); if (uStart > 0.5) { outColor = vec4(rest + (noise(p * 0.016 + uClock) - 0.5) * 4.0 + (noise(p * 0.05 + 7.0) - 0.5) * 1.2, 0, 0, 1); return; }
  vec2 v = texture(uSpeed, vUv).xy, from = vUv - v * uDt / uSize; float h = texture(uThick, from).x, ink = texture(uPage, vUv).a;
  h += (rest - h) * uDt * 0.05; h += ink * uDt * 3.2 * smoothstep(3.0, 0.5, h - rest);
  vec2 e = min(p, uSize - p); float edge = exp(-e.x / 7.0) + exp(-(uSize.y - p.y) / 9.0), puff = smoothstep(0.58, 0.80, noise(vec2((p.x + p.y) * 0.035, uClock * 0.55))); h -= edge * puff * uDt * 8.0 * smoothstep(0.0, 0.5, h / rest - 0.3); outColor = vec4(clamp(h, 0.02, 14.0), 0, 0, 1);
}`;
// #endregion thickness

// #region look
const LOOK = COMMON + `
uniform sampler2D uThick, uPage, uSpeed; uniform vec2 uSize, uHole; uniform float uClock, uSoap, uOpen, uRise, uWide;
// The colour of a film. Light comes back off the front and the back of it, and the two add up or cancel out,
// depending on the wavelength. Very thick film mixes so many orders that it looks nearly white.
vec3 colourOf(float h) {
  vec3 s = vec3(0); const vec3 wave = vec3(6.35, 5.35, 4.45); for (int i = -2; i <= 2; i++) { vec3 w = wave * (1.0 + float(i) * 0.034); s += (0.5 - 0.5 * cos(12.566 * 1.33 * h / w)) * exp(-float(i * i) * 0.35); } s /= 2.93; float fade = exp(-h * 0.10); return mix(vec3(dot(s, vec3(0.3, 0.5, 0.2))) * 0.35 + 0.33, s, 0.45 + 0.5 * fade) * vec3(1.06, 0.98, 1.05);
}
float pane(vec2 p, vec2 half2, float soft) { vec2 d = abs(p) - half2; return smoothstep(soft, -soft, max(d.x, d.y)); }
// What it reflects: a dark room, with a tall window on the left and a long lamp on the right.
float room(vec2 r) { vec2 w = r - vec2(-0.42, -0.36); float bars = smoothstep(0.012, 0.03, abs(w.x)) * smoothstep(0.012, 0.03, abs(abs(w.y) - 0.13)); return 0.44 + 0.26 * smoothstep(0.9, -0.9, r.y) + 1.25 * pane(w, vec2(0.17, 0.36), 0.02) * bars + 0.75 * pane(r - vec2(0.62, 0.15), vec2(0.045, 0.52), 0.03); }
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize, c = vUv * 2.0 - 1.0; float h = texture(uThick, vUv).x; vec3 night = mix(vec3(0.012, 0.014, 0.024), vec3(0.030, 0.026, 0.040), vUv.y) + vec3(0.045, 0.035, 0.06) * exp(-dot(c - vec2(0.5, -0.7), c - vec2(0.5, -0.7)) * 1.2);
  // The letters: film so thick that it goes pearly, with every colour on the way up to it.
  float ink = texture(uPage, vUv).a * 2.0; for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 q = vec2(cos(a), sin(a)) * f; ink += texture(uPage, vUv + q * 1.6).a + 0.5 * texture(uPage, vUv + q * 3.4).a; } ink /= 14.0; float up = max(smoothstep(0.0, 0.85, ink), texture(uPage, vUv).a);
  float all = h + up * 13.0; vec2 e = vec2(1.5) * f; vec2 slope = vec2(texture(uThick, vUv + vec2(e.x, 0)).x - texture(uThick, vUv - vec2(e.x, 0)).x, texture(uThick, vUv + vec2(0, e.y)).x - texture(uThick, vUv - vec2(0, e.y)).x);
  vec2 tilt = c * vec2(0.72, 0.80) * (1.0 + 0.25 * dot(c, c)) + slope * 0.10 + 0.045 * vec2(sin(uClock * 1.1 + c.y * 2.6), cos(uClock * 0.83 + c.x * 2.1)) + texture(uSpeed, vUv).xy * 0.00022; float light = room(tilt);
  float slant = 1.0 - 0.16 * dot(tilt, tilt); vec3 film = colourOf(all * slant); film = mix(film, vec3(1.0, 0.98, 0.95) * (0.86 + 0.14 * film), smoothstep(6.0, 13.0, up * 13.0) * 0.86); vec3 col = night + film * mix(light * 0.95, 1.05 + light * 0.75, smoothstep(0.35, 0.9, up)) + film * pow(max(light - 1.0, 0.0), 2.0) * 0.4;
  // A new film is drawn up out of the soap. A hole in it opens fast, and the film it eats gathers on its edge.
  float line = uRise * (uSize.y + 60.0) - 30.0 + 5.0 * sin(p.x * 0.03 + uClock * 6.0), low = uSize.y - p.y, there = smoothstep(line + 1.0, line - 1.0, low), rim = exp(-abs(low - line + 3.0) * 0.35) * step(uRise, 0.999);
  if (uOpen > 0.0) { vec2 d = p - uHole; float a = atan(d.y, d.x), r = length(d) + (noise(vec2(a * 5.0, 3.0)) - 0.5) * 0.10 * uOpen + (noise(vec2(a * 22.0, 8.0)) - 0.5) * 0.03 * uOpen; there *= smoothstep(uOpen - 1.0, uOpen + 1.0, r); rim += exp(-abs(r - uOpen - 2.5) * 0.30); vec2 k = d * (1.0 - 0.05 * hash(floor(vec2(a * 30.0, 0)))); float drop = hash(floor(vec2(a * 46.0, length(d) / 26.0 - uClock * 3.0))); rim += step(0.93, drop) * exp(-abs(uOpen - 34.0 - length(d)) * 0.06) * step(length(d), uOpen) * 0.35 * smoothstep(0.5, 0.2, abs(fract(length(d) / 26.0 - uClock * 3.0) - 0.5)); }
  col = mix(night, col, there) + vec3(0.85, 0.92, 1.0) * rim * 0.8 * (0.4 + 0.6 * light);
  // The wire frame.
  vec2 m = min(p, uSize - p); float R = 18.0; vec2 q = max(R - m, 0.0); float ed = m.x < R && m.y < R ? R - length(q) : min(m.x, m.y); float wire = smoothstep(-0.5, 0.5, ed) * smoothstep(6.5, 5.5, ed), round1 = (ed - 3.0) / 3.0; col = mix(col, vec3(0.62, 0.52, 0.36) * (0.25 + 0.9 * pow(max(1.0 - abs(round1 + 0.25), 0.0), 2.0) + 0.25 * noise(p * 0.05)), wire);
  col = 1.0 - exp(-col * 1.55); outColor = vec4(pow(col, vec3(0.88)) + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, start = true, open = 0, hole = [0, 0], rise = reduced.matches ? 1 : 0, gap = 0, hand = null, last = null;
const scene = pageScene(canvas, page, {
  name: 'soap-film', status: $('status'),
  setup({ sim, W, H }) {
    const P = { carry: CARRY, push: PUSH, pileP: PILE, pressP: PRESS, flat: LEVEL, thickP: THICK, look: LOOK }, k = {}; for (const n in P) k[n] = sim.program(P[n]); const gw = Math.round(W / CELL), gh = Math.round(H / CELL);
    k.speed = sim.pair(gw, gh, 'rgba16f'); k.press = sim.pair(gw, gh, 'rgba16f'); k.pile = sim.target(gw, gh, 'rgba16f'); k.thick = sim.pair(Math.round(W * 0.8), Math.round(H * 0.8), 'rgba16f'); k.cell = [1 / gw, 1 / gh];
    k.free = () => { sim.free(k.speed, k.press, k.pile, k.thick); for (const n in P) sim.gl.deleteProgram(k[n].p); }; start = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const uSize = [W, H], uCell = k.cell, uSoap = soap.valueAsNumber / 100; clock += dt; calm += dt;
    if (open > 0) { open += dt * TEAR; if (open > Math.hypot(W, H) * 1.1) { gap += dt; if (gap > 0.35) { open = gap = 0; rise = 0; start = true; } } } else rise = reduced.matches ? 1 : Math.min(1, rise + dt * 0.85);
    if (start) { sim.run(k.thickP, k.thick.write, { uSpeed: k.speed.read, uThick: k.thick.read, uPage: tex, uSize, uSoap, uClock: clock, uStart: 1 }); k.thick.swap(); start = false; owed = STEP; }
    owed = Math.min(0.1, owed + dt); if (reduced.matches) owed = 0;
    for (; owed >= STEP; owed -= STEP) {
      const uDt = STEP, drag = hand && last ? [hand[0] - last[0], hand[1] - last[1]] : [0, 0];
      sim.run(k.carry, k.speed.write, { uSpeed: k.speed.read, uFrom: k.speed.read, uSize, uDt, uKeep: 0.992 }); k.speed.swap();
      sim.run(k.push, k.speed.write, { uSpeed: k.speed.read, uThick: k.thick.read, uSize, uCell, uA: last ?? hand ?? [0, 0], uB: hand ?? [0, 0], uDrag: drag.map((v) => v * 13), uDt, uSoap, uClock: clock }); k.speed.swap(); if (hand) last = [...hand];
      sim.run(k.pileP, k.pile, { uSpeed: k.speed.read, uCell }); for (let i = 0; i < 12; i++) { sim.run(k.pressP, k.press.write, { uPress: k.press.read, uPile: k.pile, uCell }); k.press.swap(); }
      sim.run(k.flat, k.speed.write, { uSpeed: k.speed.read, uPress: k.press.read, uCell }); k.speed.swap();
      sim.run(k.thickP, k.thick.write, { uSpeed: k.speed.read, uThick: k.thick.read, uPage: tex, uSize, uDt, uSoap, uClock: clock, uStart: 0 }); k.thick.swap();
    }
    sim.run(k.look, null, { uThick: k.thick.read, uPage: tex, uSpeed: k.speed.read, uSize, uHole: hole, uClock: clock, uSoap, uOpen: open, uRise: rise });
    return open > 0 || rise < 1 || !reduced.matches && calm < REST;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function pop(x, y) { if (open > 0) return; hole = [x, y]; if (reduced.matches) start = true; else open = 4; wake(); }
dragDraws(canvas);
canvas.addEventListener('pointermove', (e) => { if (!hand) last = null; hand = at(e); wake(); }); canvas.addEventListener('pointerleave', () => { hand = last = null; }); addEventListener('pointercancel', () => { hand = last = null; });
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = e.target === page ? at(e) : null; });
canvas.addEventListener('pointerup', (e) => { const p = at(e); if (down && Math.hypot(p[0] - down[0], p[1] - down[1]) < 8) pop(...p); down = null; });     // a tap on bare film goes straight through it
page.addEventListener('input', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); const r = $('pop').getBoundingClientRect(), c = canvas.getBoundingClientRect(); pop(r.left + r.width / 2 - c.left, r.top - 60 - c.top); });
// #endregion hand
window.__film = {  get frames() { return scene.frames; }, get clock() { return clock; }, get open() { return open; }, get rise() { return rise; }, set calm(v) { calm = v; }, pop };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the film is thick', expect: 'pass', why: 'Draw white text with no background, and count the pixels with ink and the ones without',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff;font:900 60px/70px system-ui">Soap</div>', 240, 70), { data } = pixels(f); let thick = 0, thin = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 128) thick++; else if (data[i] < 20) thin++; return need(thick > 500 && thin > thick, `${thick} pixels are letters and ${thin} are bare film.`); } },
  { name: 'Thickness makes the colours, in the right order', expect: 'pass', why: 'Work out how much red, green and blue light comes back from films of 5 thicknesses, with the same sum as the shader',
    run: async () => { const c = (nm) => [635, 535, 445].map((w) => 0.5 - 0.5 * Math.cos(4 * Math.PI * 1.33 * nm / w)), top = (nm) => { const v = c(nm); return ['red', 'green', 'blue'][v.indexOf(Math.max(...v))]; }; const black = Math.max(...c(5)), blue = top(250), green = top(302), red = top(358); return need(black < 0.03 && blue === 'blue' && green === 'green' && red === 'red', `At 5 nm it sends back ${(black * 100).toFixed(1)}% and looks black. In the second order ${blue} is strongest at 250 nm, ${green} at 302 nm and ${red} at 358 nm.`); } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Do not touch</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Do touch'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
