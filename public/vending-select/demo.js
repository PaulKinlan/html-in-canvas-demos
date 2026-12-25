// A <select> as a vending machine. The options are packets on shelves, and buying one turns its coil until it drops.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('vend'), page = $('page'), pick = $('pick'), buy = $('buy'), take = $('take'), options = [...pick.options], packets = [...page.querySelectorAll('li button')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const EACH = 3, MOST = 9, ROW = 128, LEFT = 18, HIGH = 18, TRAY = 604, SPOT = 56;      // how many of each, how many the tray holds, and where the shelves and the tray are
const SAY = { A1: 'Accept all?', A2: "It's a feature", A3: 'You did ask', B1: 'Mind the trail', B2: "There's nothing in it", B3: 'Hard to clear', C1: '47 still open', C2: 'Packet not found', C3: 'Now with fewer bugs' };

// #region stock
const stock = options.map(() => EACH);
/** Take one from an option. When that's the last, the option's disabled, and so the browser won't offer it. */
export function sell(option, left) { if (left <= 0) return 0; const now = left - 1; option.disabled = now === 0; return now; }
const tell = (text) => { $('news').textContent = text; };
function look() { const i = pick.selectedIndex; buy.disabled = stock[i] === 0; tell(stock[i] ? `${options[i].value} ${packets[i].querySelector('b').textContent}: ${stock[i]} left` : `${options[i].value} is sold out`); wake(); }
pick.addEventListener('change', look);
for (const [i, b] of packets.entries()) b.addEventListener('click', () => { if (!stock[i]) { tell(`${options[i].value} is sold out`); return; } pick.selectedIndex = i; look(); });
page.addEventListener('submit', (e) => {
  e.preventDefault(); const i = pick.selectedIndex; if (!stock[i]) return; if (things.length >= MOST) { tell('Empty the tray first'); return; }
  stock[i] = sell(options[i], stock[i]); buy.disabled = stock[i] === 0; drop(i); tell(SAY[options[i].value]); take.disabled = false; wake();
});
take.addEventListener('click', () => { const n = things.length; for (const t of things) t.gone = Math.max(t.gone, 0.001); take.disabled = true; tell(n === 1 ? 'Enjoy it' : `Enjoy all ${n}`); wake(); });
$('fill').addEventListener('click', () => { options.forEach((o, i) => { if (stock[i] < EACH) shove[i] = 1; stock[i] = EACH; o.disabled = false; }); buy.disabled = false; tell('Full again'); wake(); });
// #endregion stock

// #region fall
let things = [], shove = options.map(() => 0), coil = options.map(() => 0), seed = 1; const chance = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
function drop(i) { const W = canvas.clientWidth, cell = (W - LEFT * 2) / 3; things.push({ i, x: LEFT + cell * (i % 3 + 0.5), y: HIGH + ROW * Math.floor(i / 3) + SPOT, a: 0, vx: 0, vy: 0, va: 0, wait: 0.95, z: 0, gone: 0, floor: TRAY - 40 - 5 * Math.min(4, things.length), to: W * (0.24 + 0.52 * ((things.length * 0.618 + 0.35) % 1)), lean: (chance() - 0.5) * 1.5, still: false }); shove[i] = 1; if (reduced.matches) Object.assign(things.at(-1), { wait: 0, x: things.at(-1).to, y: things.at(-1).floor, a: things.at(-1).lean, still: true, z: 1 }); }
/** Move one packet on by h seconds. First the coil pushes it out, then it falls, and then it bounces until it lies still. */
export function move(t, h) {
  if (t.gone) { t.gone += h * 2.4; return; } if (t.still) return;
  if (t.wait > 0) { t.wait -= h; t.z = Math.min(1, 1 - Math.max(0, t.wait) / 0.95); if (t.wait <= 0) { t.vy = 30; t.va = t.lean * 2.2; } return; }
  t.vy += 1900 * h; t.y += t.vy * h; t.x += t.vx * h; t.a += t.va * h; if (t.y > 440) t.vx += ((t.to - t.x) * 9 - t.vx * 5) * h * 4;
  if (t.y > t.floor && t.vy > 0) { t.y = t.floor; if (t.vy < 90) t.vy = 0; else t.vy *= -0.26; t.va = t.va * 0.3 + (t.lean - t.a) * 3; if (t.vy > -20) t.vy = 0; }
  if (t.y >= t.floor - 0.5) { t.a += (t.lean - t.a) * Math.min(1, h * 9); t.vx *= 1 - Math.min(1, h * 6); if (Math.abs(t.lean - t.a) < 0.01 && Math.abs(t.vx) < 3 && t.vy === 0) t.still = true; }
}
// #endregion fall

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region machine
const MACHINE = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize; uniform float uStock[9], uCoil[9], uShove[9], uChosen, uFlap; uniform vec4 uThing[${MOST}], uKind[${MOST}];
const float LEFT = ${LEFT}.0, HIGH = ${HIGH}.0, ROW = ${ROW}.0, SPOT = ${SPOT}.0; const vec2 HALF = vec2(38.0, 46.0);
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// How far a packet's blown up at a place. It's fat in the middle and pinched at both ends, with creases that run in from the seams.
float puff(vec2 q, float id) { vec2 u = q / HALF; float ends = smoothstep(0.86, 0.35, abs(u.y)), sides = sqrt(max(0.0, 1.0 - u.x * u.x * 0.98)); float h = 15.0 * sides * (0.30 + 0.70 * ends) * smoothstep(1.0, 0.84, abs(u.y)); float seam = smoothstep(0.25, 0.85, abs(u.y)); h += seam * 1.7 * sin(q.x * 0.42 + 2.5 * noise(vec2(q.x * 0.05, id * 7.0 + sign(u.y)))) * sides; return h + 3.2 * noise(q * 0.055 + id * 13.0) * sides; }
// q is a place on the packet from its middle, and turn's how it's leaning, so that the light stays where it is.
vec4 packet(vec2 q, float kind, float id, float turn) {
  float zig = abs(fract(q.x / 5.0) - 0.5) * 2.4; float edge = max(abs(q.x) - HALF.x + 2.2 * smoothstep(0.8, 0.2, abs(q.y) / HALF.y) * -1.0 + 2.0, abs(q.y) - HALF.y + zig); if (edge > 0.7) return vec4(0);
  vec2 e = vec2(1.2, 0); vec3 n = normalize(vec3(puff(q - e.xy, id) - puff(q + e.xy, id), puff(q - e.yx, id) - puff(q + e.yx, id), 2.4)); float cs = cos(turn), sn = sin(turn); vec2 m = vec2(n.x * cs - n.y * sn, n.x * sn + n.y * cs); n = vec3(m, n.z);
  float cell = (uSize.x - LEFT * 2.0) / 3.0; vec2 mid = vec2(LEFT + cell * (mod(kind, 3.0) + 0.5), HIGH + ROW * floor(kind / 3.0) + SPOT); vec3 c = texture(uPage, (mid + clamp(q * (1.0 + 0.05 * dot(q / HALF, q / HALF)), -HALF + 1.0, HALF - 1.0)) / uSize).rgb; c = pow(c, vec3(1.9));
  float crimp = step(HALF.y - 9.0, abs(q.y)); c = mix(c, c * (0.72 + 0.5 * step(0.5, fract(q.y / 2.4))) + 0.05, crimp); vec3 l = normalize(vec3(-0.4, -0.65, 0.66)), r = reflect(vec3(0, 0, -1), n); float d = max(dot(n, l), 0.0); c *= 0.26 + 0.95 * d; float strip = smoothstep(0.10, 0.02, abs(r.y + 0.62 + 0.12 * r.x)) + 0.55 * smoothstep(0.07, 0.01, abs(r.x + 0.72)); c += vec3(1.0, 0.97, 0.90) * (0.30 * strip + 0.50 * pow(max(dot(r, l), 0.0), 26.0)); c += 0.05 * max(-r.y, 0.0); return vec4(c, smoothstep(0.7, -0.4, edge));
}
vec3 steel(float a) { return vec3(0.62, 0.65, 0.69) * (0.35 + 0.9 * a); }
void main() {
  vec2 p = vUv * uSize; float W = uSize.x, foot = HIGH + ROW * 3.0; vec3 red = vec3(0.52, 0.025, 0.045) * (0.86 + 0.22 * smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x)) * (1.06 - 0.25 * vUv.y), c = red;
  vec2 win = p - vec2(W * 0.5, HIGH + ROW * 1.5); float glass = box(win, vec2(W * 0.5 - LEFT + 5.0, ROW * 1.5 + 5.0), 10.0);
  if (glass < 0.0) {
    float cell = (W - LEFT * 2.0) / 3.0; vec2 g = vec2((p.x - LEFT) / cell, (p.y - HIGH) / ROW); vec2 id = clamp(floor(g), vec2(0), vec2(2)); int k = int(id.y * 3.0 + id.x); vec2 q = p - vec2(LEFT + cell * (id.x + 0.5), HIGH + ROW * id.y + SPOT); float on = 1.0 - smoothstep(0.0, 0.5, abs(uChosen - float(k)));
    c = mix(vec3(0.050, 0.060, 0.075), vec3(0.17, 0.19, 0.21), smoothstep(-60.0, 50.0, q.y)); c *= 0.75 + 0.35 * smoothstep(cell * 0.5, cell * 0.42, abs(q.x)); c += vec3(1.0, 0.82, 0.45) * on * 0.16 * exp(-dot(q, q) / 3600.0); c *= 1.0 - 0.5 * smoothstep(cell * 0.5 - 2.5, cell * 0.5 - 0.5, abs(q.x));
    // The ones behind first, and the coil goes in between them.
    float left = uStock[k], push = uShove[k]; for (int i = 2; i >= 0; i--) {
      float back = float(i) + push; float s = 1.0 - 0.10 * back; vec2 o = vec2(0.0, -9.0 * back);
      if (float(i) < left && back < 2.6) { vec4 t = packet((q - o) / s, float(k), float(k * 3 + i), 0.0); c *= 1.0 - 0.45 * smoothstep(14.0, -8.0, box(q - o - vec2(0, 5), HALF * s, 6.0)) * (1.0 - t.a); c = mix(c, t.rgb * (1.12 - 0.36 * back) * (1.0 + 0.22 * on), t.a); }
      vec2 w = (q - vec2(0, 25.0 - 7.0 * (float(i) + 0.4))) / (1.0 - 0.09 * float(i)); float rr = length(w), ring = abs(rr - 25.0) - 1.6, turn = atan(w.y, w.x); if (i > 0 || w.y > -4.0) { float z = clamp(-ring / 1.6, 0.0, 1.0); c *= 1.0 - 0.35 * exp(-max(ring, 0.0) / 1.6); c = mix(c, steel(z * (0.62 + 0.38 * sin(turn * 2.0 + uCoil[k]))) * (1.0 - 0.22 * float(i)), smoothstep(0.6, -0.5, ring)); }
      if (i == 0) { float a = uCoil[k] + 1.2; vec2 h = vec2(cos(a), sin(a)) * 25.0; float tip = length(w - h) - 3.1; c = mix(c, steel(0.9), smoothstep(0.6, -0.6, tip)); } }
    // A strip along the front of the shelf holds the price.
    float lip = q.y - 60.5; if (abs(lip) < 11.5) { c = mix(vec3(0.72, 0.74, 0.76), vec3(0.93), smoothstep(11.0, -11.0, lip)); float tag = box(vec2(q.x, lip), vec2(44.0, 8.6), 3.0); c = mix(c, on > 0.5 ? vec3(1.0, 0.72, 0.18) : vec3(0.96, 0.94, 0.86), smoothstep(0.5, -0.5, tag)); if (tag < 0.0) { vec4 t = texture(uPage, p / uSize); c = c * (1.0 - t.a) + pow(t.rgb, vec3(2.0)); } c *= 1.0 - 0.4 * smoothstep(-9.0, -11.5, lip); } else if (lip > 0.0) c *= 0.35; else c *= 1.0 - 0.0 * lip;
  }
  // The tray, with a flap that swings when something lands behind it.
  vec2 tr = p - vec2(W * 0.5, 566.0); float tray = box(tr, vec2(W * 0.5 - 26.0, 42.0), 9.0); if (tray < 0.0) { c = mix(vec3(0.010), vec3(0.075, 0.07, 0.075), smoothstep(-42.0, 42.0, tr.y)); c *= 1.0 - 0.6 * exp(tray / 7.0); }
  // Anything that's on its way down, or in the tray.
  for (int i = 0; i < ${MOST}; i++) {
    vec4 t = uThing[i], kd = uKind[i]; if (kd.y <= 0.0) continue; vec2 d = p - t.xy; float s = t.w; if (dot(d, d) > 4900.0 * s * s) continue; bool low = p.y > foot + 4.0; if (low ? tray > 0.0 : glass > 0.0) continue; float cs = cos(t.z), sn = sin(t.z); vec2 q = vec2(d.x * cs + d.y * sn, -d.x * sn + d.y * cs) / s; vec2 sh = q + vec2(3.0, -7.0); c *= 1.0 - 0.45 * kd.y * smoothstep(9.0, -9.0, box(sh, HALF, 6.0)); vec4 k = packet(q, kd.x, kd.z, t.z); c = mix(c, k.rgb * (low ? 0.92 : 1.12), k.a * kd.y);
  }
  if (tray < 0.0) { float hang = tr.y + 42.0, len = 34.0 * (1.0 - 0.75 * uFlap); if (hang < len) { float v = hang / len; vec3 f = vec3(0.55, 0.62, 0.66) * (0.35 + 0.3 * v); c = mix(c, f, 0.30 + 0.25 * uFlap); c += 0.20 * smoothstep(0.14, 0.0, abs(v - 0.9)); c += 0.06 * smoothstep(0.02, 0.0, abs(fract(tr.x / 90.0 + v * 0.3) - 0.5) - 0.12); } }
  if (glass < 0.0) { float s = p.x * 0.82 + p.y; c += vec3(0.75, 0.88, 1.0) * (0.045 * smoothstep(3.0, 0.0, abs(s - 250.0) - 34.0) + 0.030 * smoothstep(3.0, 0.0, abs(s - 325.0) - 11.0) + 0.030 * smoothstep(3.0, 0.0, abs(s - 545.0) - 48.0)); c *= 1.0 - 0.55 * exp(glass / 5.0); }
  // Chrome round the window and the tray, and rivets at the corners.
  for (int i = 0; i < 2; i++) { float d = i == 0 ? glass : tray, r = abs(d - 2.5) - 2.5; if (r < 3.0 && d > -0.5) { c *= 1.0 - 0.35 * exp(-max(r, 0.0) / 1.5); vec2 m = i == 0 ? win : tr; float z = clamp((d - 2.5) / 2.5, -1.0, 1.0), up = sign(m.y) * z * step(i == 0 ? ROW * 1.5 - 5.0 : 33.0, abs(m.y)); vec3 ch = vec3(0.60, 0.62, 0.66) * (0.55 + 0.45 * sqrt(max(0.0, 1.0 - z * z)) - 0.35 * up) + 0.45 * smoothstep(0.25, 0.0, abs(z + 0.35)); c = mix(c, ch, smoothstep(0.5, -0.5, r)); } }
  vec2 led = p - vec2(W * 0.5, 496.0); float screen = box(led, vec2(W * 0.5 - 26.0, 16.0), 5.0); c *= 1.0 - 0.3 * exp(-max(screen, 0.0) / 2.0); if (screen < 0.0) c = vec3(0.022, 0.012, 0.006) * (1.0 + 0.6 * step(0.5, fract(p.y / 2.0)));
  c = pow(max(c, 0.0), vec3(0.5)); if (p.y > foot + 8.0) { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb; if (screen < 0.0) c += vec3(0.5, 0.24, 0.03) * textureLod(uPage, vUv, 0.0).a * 0.15; } outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion machine

// #region run
let stirred = true, flap = 0, flapV = 0;
const wake = () => { stirred = true; scene.wake(); };
const scene = pageScene(canvas, page, {
  name: 'vending-select', status: $('status'),
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), machine: sim.program(MACHINE) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.machine.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    let busy = false; const still = reduced.matches; for (const t of things) { const was = t.y; for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 240) move(t, Math.min(left, 1 / 240)); if (was < 512 && t.y >= 512) flapV += 7; if (!t.still || t.gone) busy = true; if (still && t.gone) t.gone = 2; } things = things.filter((t) => t.gone < 1);
    flapV += (-flap * 90 - flapV * 5) * Math.min(dt, 0.05); flap = Math.max(0, flap + flapV * Math.min(dt, 0.05)); if (flap + Math.abs(flapV) > 0.02) busy = true; else flap = flapV = 0;
    // While a coil's turning, the next packet comes forward to where the last one was.
    shove = shove.map((v) => { if (!v) return 0; const n = still ? 0 : Math.max(0, v - dt / 0.95); if (n) busy = true; return n; }); coil = shove.map((v) => v * Math.PI * 2);
    const at = (i) => { const t = things[i]; if (!t) return [0, 0, 0, 1]; const s = t.wait > 0 ? 1 + 0.10 * t.z : 1.10 - 0.06 * Math.min(1, Math.max(0, t.y - 420) / 80); return [t.x, t.y + (t.wait > 0 ? 7 * t.z * t.z : 7) * (t.y < 400 ? 1 : 0) + t.gone * 90, t.a, s]; }, kind = (i) => { const t = things[i]; return t ? [t.i, t.gone ? 1 - t.gone : 1, i + 40, 0] : [0, 0, 0, 0]; }, list = (f) => ({ size: 4, list: Array.from({ length: MOST }, (_, i) => f(i)).flat() });
    k.finish.run(k.machine, { uPage: tex, uSize: [W, H], uStock: { size: 1, list: stock }, uCoil: { size: 1, list: coil }, uShove: { size: 1, list: shove }, uChosen: pick.selectedIndex, uFlap: Math.min(1, flap), uThing: list(at), uKind: list(kind) }, { page: tex, from: 414 });
    const more = stirred; stirred = false; return busy || more;
  },
});
look(); tell('Pick something');
// #endregion run
window.__vend = { get frames() { return scene.frames; }, stock, get things() { return things; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The last packet disables its option', expect: 'pass', why: 'Make a select off the page with one option, sell three from it, and then try to sell a fourth', run: async () => { const s = document.createElement('select'); s.append(new Option('Nuts')); let n = 3; const seen = []; for (let i = 0; i < 4; i++) { n = sell(s.options[0], n); seen.push(`${n}${s.options[0].disabled ? ' disabled' : ''}`); } return need(seen.join() === '2,1,0 disabled,0 disabled', `Left after each: ${seen.join(', ')}.`); } },
  { name: 'A packet ends up in the tray and lies still', expect: 'pass', why: 'Drop one from the top shelf with fixed numbers, and run it for six seconds in steps of a 240th', run: async () => { const t = { i: 0, x: 80, y: 74, a: 0, vx: 0, vy: 0, va: 0, wait: 0.95, z: 0, gone: 0, floor: 564, to: 200, lean: 0.4, still: false }; let when = 0; for (let i = 0; i < 1440 && !t.still; i++) { move(t, 1 / 240); when = i / 240; } return need(t.still && Math.abs(t.y - 564) < 1 && Math.abs(t.x - 200) < 60, `It stopped after ${when.toFixed(1)} seconds, ${Math.abs(t.x - 200).toFixed(0)} px from where it was going.`); } },
  { name: 'Every option has a packet', expect: 'pass', why: 'Compare the values in the select with the codes on the shelves', run: async () => { const ok = options.filter((o, i) => packets[i]?.dataset.code === o.value).length; return need(ok === 9 && packets.length === 9, `${ok} of 9 match.`); } },
];
runTests($('tests'), supported ? tests : []);
