// An app bent to fit a round watch. An ordinary scroll container is squeezed into a disc by a shader, and its hit box is
// moved under the pointer so that a press lands on what you can see there.
import { banner, runTests, testStage } from '/shared/support.js';
import { pageScene } from '/lib/page-scene.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('watch'), app = $('app');
const WIDE = 300, HIGH = 480;                    // the app's box in CSS pixels
/** The watch in the canvas: its middle, the radius of the screen and of the whole case. */
const dial = (W, H) => { const R = Math.min(W * 0.368, H * 0.285, 156); return { x: W / 2 - 7, y: H / 2, R, bezel: R * 1.19, body: R * 1.25 }; };

// #region bend
// From a place on the round screen (the middle is 0, 0 and the rim is at 1) to a place in the app (0 to 1 each way).
// First the disc is spread out to a square. Then the middle is read slowly and the ends quickly, so the middle is bigger.
const GROW = HIGH / WIDE - 1;                    // 0.6: how much taller than wide the app is, all of it fitted in
const BEND = `
vec2 bend(vec2 d, float b) {
  float r = 2.8284271; vec2 q = d * d; float s = 2.0 + q.x - q.y, t = 2.0 - q.x + q.y;
  vec2 sq = 0.5 * vec2(sqrt(max(s + r * d.x, 0.0)) - sqrt(max(s - r * d.x, 0.0)), sqrt(max(t + r * d.y, 0.0)) - sqrt(max(t - r * d.y, 0.0)));
  sq = mix(d, sq, b); float k = ${GROW.toFixed(4)};
  sq.y = mix(sq.y / (1.0 + k), sq.y / (1.0 + k - k * abs(sq.y)), b);
  return sq * 0.5 + 0.5;
}`;
function bend(x, y, b = 1) {
  const r = Math.SQRT2 * 2, s = 2 + x * x - y * y, t = 2 - x * x + y * y, q = (v) => Math.sqrt(Math.max(v, 0)), k = GROW;
  const X = x + (0.5 * (q(s + r * x) - q(s - r * x)) - x) * b, Y = y + (0.5 * (q(t + r * y) - q(t - r * y)) - y) * b;
  const flat = Y / (1 + k), full = Y / (1 + k - k * Math.abs(Y));
  return [X * 0.5 + 0.5, (flat + (full - flat) * b) * 0.5 + 0.5];
}
// #endregion bend

// #region look
const LOOK = `
uniform sampler2D uPage; uniform vec2 uCanvas; uniform vec3 uDial; uniform float uBend, uTurn, uLight, uEnter, uDpr;
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
${BEND}
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// Steel that's been turned on a lathe: bright where it faces the two windows of the room.
vec3 steel(float a, float base) { float l = 0.5 + 0.5 * cos(2.0 * (a + 0.75)); return mix(vec3(0.17, 0.18, 0.20), vec3(0.98, 0.97, 0.95), base * (0.22 + 0.78 * pow(l, 2.2)) + 0.12 * pow(abs(0.5 + 0.5 * cos(a - 2.2)), 12.0)); }
void main() {
  vec2 p = vUv * uCanvas, c = p - uDial.xy; float R = uDial.z, r = length(c), px = 1.0 / uDpr, a = atan(c.y, c.x);
  // A linen cloth, with light from the top left.
  float weave = 0.5 + 0.25 * sin(p.x * 2.1 + noise(p * 0.08) * 3.0) + 0.25 * sin(p.y * 2.1 + noise(p * 0.08 + 9.0) * 3.0);
  vec3 col = mix(vec3(0.80, 0.77, 0.72), vec3(0.58, 0.55, 0.51), length(vUv - vec2(0.2, 0.05)) * 0.75) * (0.93 + 0.09 * weave + 0.05 * noise(p * 0.9));
  // Shadows of the strap and the case.
  vec2 sh = c - vec2(9.0, 13.0); col *= 1.0 - 0.45 * (1.0 - smoothstep(-6.0, 26.0, min(length(sh) - R * 1.25, abs(sh.x) - R * 0.66)));
  // The strap: rubber, narrower away from the case, with a row of grooves.
  float up = abs(c.y), half1 = R * (0.74 - 0.10 * smoothstep(R, R * 2.0, up)), st = abs(c.x) - half1;
  vec3 strap = vec3(0.085, 0.095, 0.115) * (1.25 - 0.55 * abs(c.x) / half1) + 0.05 * exp(-pow(abs((c.x + half1 * 0.62) / 9.0), 2.0)); float g = abs(fract(up / 15.0) - 0.5) * 15.0; if (abs(c.x) < half1 * 0.62) strap *= mix(0.45, 1.0, smoothstep(0.6, 1.8, g)); strap += 0.02 * noise(p * 1.6);
  col = mix(col, strap, smoothstep(px, -px, st));
  // Lugs, the crown and a button on the right.
  float lug = min(box(vec2(abs(c.x) - R * 0.80, up - R * 1.08), vec2(R * 0.115, R * 0.24), 8.0), 1e5); col = mix(col, steel(c.y * 0.01 + 1.3, 0.75) * (0.75 + 0.25 * step(c.x, 0.0)), smoothstep(px, -px, lug));
  vec2 cr = c - vec2(R * 1.30, -R * 0.36); cr = mat2(0.964, -0.266, 0.266, 0.964) * cr; float crown = box(cr, vec2(R * 0.085, R * 0.13), 4.0); col = mix(col, steel(cr.y * 0.05 + 2.4, 0.9) * (0.7 + 0.3 * step(0.45, fract(cr.y / 3.4))), smoothstep(px, -px, crown));
  vec2 bt = c - vec2(R * 1.27, R * 0.42); bt = mat2(0.95, 0.312, -0.312, 0.95) * bt; col = mix(col, steel(bt.y * 0.03 + 2.2, 0.8), smoothstep(px, -px, box(bt, vec2(R * 0.05, R * 0.15), 4.0)));
  // The case, and the bezel that turns: a knurled edge, a ring of black ceramic, and marks cut into it.
  float body = R * 1.25, edge = R * 1.195; col = mix(col, steel(a, 0.85) * (0.55 + 0.45 * smoothstep(body, edge, r)), smoothstep(px, -px, r - body));
  float t = a - uTurn, teeth = 0.5 + 0.5 * cos(t * 60.0), rim = edge + 1.6 * (teeth - 0.5); col = mix(col, steel(a, 1.0) * (0.55 + 0.45 * teeth), smoothstep(px, -px, r - rim));
  float ring = smoothstep(px, -px, r - R * 1.135); vec3 cer = vec3(0.035, 0.04, 0.05) + 0.34 * pow(abs(0.5 + 0.5 * cos(2.0 * (a + 0.75))), 14.0) * vec3(0.8, 0.9, 1.0);
  float n = t / 6.2831853 * 60.0 + 15.0, near = abs(fract(n + 0.5) - 0.5) * 6.2831853 / 60.0 * r, id = mod(floor(n + 0.5), 60.0); bool five = mod(id, 5.0) < 0.5; float mark = smoothstep(px, -px, near - (five ? 1.1 : 0.55)) * smoothstep(px, -px, abs(r - R * 1.07) - (five ? R * 0.04 : R * 0.018));
  float tri = t + 1.5707963; tri = (tri - 6.2831853 * floor(tri / 6.2831853 + 0.5)) * r; float point = smoothstep(px, -px, max(abs(tri) - (r - R * 1.02) * 0.62, r - R * 1.115)); cer = mix(cer, vec3(0.93), mark * (1.0 - step(abs(tri), 14.0))); cer = mix(cer, vec3(1.0, 0.45, 0.12), point); col = mix(col, cer, ring);
  // The screen. Four reads for each pixel, because the rows at the rim are squashed.
  if (r < R + px) {
    vec2 d = c / R, e = vec2(px * 0.25, px * 0.10) / R; vec3 s = vec3(0); float z = 1.0 + 0.10 * uEnter;
    for (int i = 0; i < 4; i++) { vec2 o = i == 0 ? e : i == 1 ? -e : i == 2 ? vec2(-e.y, e.x) : vec2(e.y, -e.x); vec2 q = (d + o) * z; float in1 = step(length(q), 1.0); s += texture(uPage, bend(q * min(1.0, 1.0 / max(length(q), 1e-4)), uBend)).rgb * in1; } s *= 0.25 * uLight * (1.0 - uEnter);
    s *= smoothstep(1.0, 0.965, r / R);
    // Glass, with a window in it.
    vec2 w = mat2(0.94, 0.34, -0.34, 0.94) * (d - vec2(-0.40, -0.52)); float pane = smoothstep(0.02, -0.06, max(abs(w.x) - 0.30, abs(w.y) - 0.22)); s += vec3(0.75, 0.85, 1.0) * (0.035 * pane + 0.10 * pow(abs(r / R), 16.0) * (0.5 - 0.5 * d.y)); col = mix(col, s, smoothstep(px, -px, r - R));
  }
  outColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 220.0, 1);
}`;
let level = 1, bendGoal = 1, light = 1, entering = 0, turn = 0, hand = null;
const scene = pageScene(canvas, app, {
  name: 'round-watch', status: $('status'),
  setup({ sim }) { const look = sim.program(LOOK); return { look, free: () => sim.gl.deleteProgram(look.p) }; },
  frame({ sim, kit, page, dt, W, H, w }) {
    level += (bendGoal - level) * Math.min(1, dt * 12); if (Math.abs(bendGoal - level) < 0.002) level = bendGoal;
    entering = Math.max(0, entering - dt * 5);
    const goal = turnFor(app.scrollTop); turn += (goal - turn) * Math.min(1, dt * 22); if (Math.abs(goal - turn) < 0.0005) turn = goal;
    const d = dial(W, H);
    sim.run(kit.look, null, { uPage: page, uCanvas: [W, H], uDial: [d.x, d.y, d.R], uBend: level, uTurn: turn, uLight: light, uEnter: entering, uDpr: w / W });
    return level !== bendGoal || entering > 0 || turn !== goal;
  },
  geometry: ({ W, H }) => rest(W, H),
});
// #endregion look

// #region press
// At rest the app's hit box is the square round the screen. That's right in the middle and up to a row out near the rim.
function rest(W = canvas.clientWidth, H = canvas.clientHeight) { const d = dial(W, H); return new DOMMatrix().translate(d.x - d.R, d.y - d.R).scale(2 * d.R / WIDE, 2 * d.R / HIGH); }
/** Where a point of the canvas is on the screen: 0, 0 in the middle, 1 at the rim. */
function onDial(e) { const b = canvas.getBoundingClientRect(), d = dial(b.width, b.height), x = e.clientX - b.left, y = e.clientY - b.top; return { px: x, py: y, x: (x - d.x) / d.R, y: (y - d.y) / d.R, r: Math.hypot(x - d.x, y - d.y), d }; }
/** The matrix that puts the place you can see at a point under that point, at the size it's drawn there. */
function aim(px, py, x, y, R, b = level) {
  const e = 0.004, [u, v] = bend(x, y, b), [ux] = bend(x + e, y, b), [, vy] = bend(x, y + e, b);
  const sx = e * R / Math.max(1e-4, (ux - u) * WIDE), sy = e * R / Math.max(1e-4, (vy - v) * HIGH);
  return new DOMMatrix([sx, 0, 0, sy, px - u * WIDE * sx, py - v * HIGH * sy]);
}
function follow(e) { const q = onDial(e); if (q.r < q.d.R) scene.place(aim(q.px, q.py, q.x, q.y, q.d.R)); }
// A mouse says where it is before it presses. A finger doesn't, so the hit box moves in pointerdown, and the click
// that follows is tested again by the browser and finds the right row.
canvas.addEventListener('pointermove', (e) => { if (!hand && !e.buttons) follow(e); }, true);
canvas.addEventListener('pointerdown', (e) => { if (onDial(e).r < onDial(e).d.R) follow(e); }, true);
canvas.addEventListener('click', (e) => { if (e.detail && onDial(e).r > onDial(e).d.R) { e.preventDefault(); e.stopPropagation(); } }, true);
canvas.addEventListener('pointerleave', () => scene.place(rest()));
// #endregion press

// #region bezel
// Two clicks of the bezel are one row of the list.
const CLICK = Math.PI * 2 / 60, ROW = 63;
const turnFor = (top) => top / ROW * 2 * CLICK;
let clicked = 0, audio = null;
canvas.addEventListener('pointerdown', (e) => {
  const q = onDial(e); if (q.r < q.d.R * 1.01 || q.r > q.d.body + 12) return;
  hand = { id: e.pointerId, a: Math.atan2(q.y, q.x), top: app.scrollTop }; canvas.setPointerCapture(e.pointerId); e.preventDefault();
});
// Hold the page still while a finger is on the bezel.
canvas.addEventListener('touchstart', (e) => { const q = onDial(e.changedTouches[0]); if (q.r > q.d.R && q.r < q.d.body + 12) e.preventDefault(); }, { passive: false });
canvas.addEventListener('pointermove', (e) => {
  if (!hand || hand.id !== e.pointerId) return;
  const q = onDial(e), a = Math.atan2(q.y, q.x); let d = a - hand.a; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); hand.a = a;
  hand.top = Math.max(0, Math.min(app.scrollHeight - HIGH, hand.top + d / CLICK / 2 * ROW)); app.scrollTop = hand.top;
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { hand = null; });
app.addEventListener('scroll', () => {
  const n = Math.round(turnFor(app.scrollTop) / CLICK);
  if (n !== clicked && hand && $('clicks').checked) { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(4); click(); }
  clicked = n; scene.wake();
});
// Something you're about to type in, or have tabbed to, comes to the middle where it's biggest.
app.addEventListener('focusin', (e) => { const el = e.target; if (!el.matches(':focus-visible')) return; const b = app.getBoundingClientRect(), r = el.getBoundingClientRect(); app.scrollTop += ((r.top + r.height / 2 - b.top) / b.height - 0.5) * HIGH; });
function click() { try { audio ??= new AudioContext(); const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain(); o.type = 'square'; o.frequency.value = 2400; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.02); } catch {} }
// #endregion bezel

// #region app
const say = (t) => { $('status').textContent = t; };
function show(id) { for (const s of app.querySelectorAll('section')) s.hidden = s.id !== id; app.scrollTop = 0; entering = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1; scene.wake(); }
let seconds = 180, ends = 0;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** Bring every clock up to date. Returns true if the timer has just finished. */
function clock() {
  let finished = false;
  for (const el of app.querySelectorAll('[data-clock]')) { const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }); if (el.textContent !== t) el.textContent = t; }
  if (ends) { seconds = Math.max(0, Math.round((ends - Date.now()) / 1000)); if (!seconds) { ends = 0; $('run').textContent = 'Start'; finished = true; say('The timer finished.'); navigator.vibrate?.([80, 60, 80]); } }
  const text = mmss(seconds); if ($('count').textContent !== text) $('count').textContent = text; const left = ends ? text : ''; if ($('left').textContent !== left) $('left').textContent = left;
  return finished;
}
clock(); setInterval(clock, 500);
app.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const { go, say: words, add, reply } = b.dataset;
  if (go) { show(go); say(`Opened ${go === 'home' ? 'the list' : go}.`); if (go === 'messages') $('unread').textContent = ''; }
  if (words) say(`${words}.`); if (reply) say(`Sent “${reply}”.`);
  if (add) { if (ends) ends += add * 1000; seconds = Math.max(0, seconds + +add); if (!clock()) say(`Timer: ${mmss(seconds)}.`); }
  if (b === $('run') && !ends && !seconds) say('Add some time first.');
  else if (b === $('run')) { if (ends) ends = 0; else if (seconds) ends = Date.now() + seconds * 1000; b.textContent = ends ? 'Stop' : 'Start'; say(ends ? 'The timer is running.' : 'The timer stopped.'); clock(); }
});
$('reply').addEventListener('submit', (e) => { e.preventDefault(); const i = e.target.querySelector('input'); say(i.value ? `Sent “${i.value}”.` : 'Type something first.'); i.value = ''; });
$('bend').addEventListener('input', (e) => { bendGoal = e.target.value / 100; say(`Bend at ${e.target.value}%.`); scene.wake(); });
$('bright').addEventListener('input', (e) => { light = e.target.value / 100; scene.wake(); });
$('green').addEventListener('change', (e) => app.style.setProperty('--accent', e.target.checked ? '#5fe08a' : '#ff9f43'));
// #endregion app
window.__watch = { bend, dial, aim, rest, get frames() { return scene.frames; }, get level() { return level; } };

// ---------------------------------------------------------------- live checks
const LIST = `<div drawable style="position:absolute;left:0;top:0;width:${WIDE}px;height:${HIGH}px;overflow:hidden">${Array.from({ length: 10 }, (_, i) => `<button data-n="${i}" style="all:revert;display:block;width:300px;height:48px;margin:0;border:0">${i}</button>`).join('')}</div>`;
async function fixture() {
  const f = fixtureCanvas(testStage(), LIST, 300, 300); f.el = f.cv.firstElementChild;
  f.draw = (m) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(f.el, 0, 0, WIDE, HIGH); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (x, y) => { const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y)?.dataset?.n; };
  await tick(); await tick(); return f;
}
/** 81 places on a round screen of radius 150, and the row you'd see at each. */
const spots = () => { const out = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const x = i * 0.235, y = j * 0.235; if (Math.hypot(x, y) > 0.97) continue; const v = bend(x, y)[1] * 10; if (Math.abs(v - Math.round(v)) > 0.04) out.push({ x, y, row: String(Math.floor(v)) }); } return out; };
const tests = [
  { name: 'The whole square fits in the circle', expect: 'pass', why: 'Walk round the rim and see which part of the app’s edge is there, then compare with a plain crop',
    run: async () => { let worst = 0, inside = 1; for (let i = 0; i < 360; i++) { const a = i * Math.PI / 180, [u, v] = bend(Math.cos(a), Math.sin(a)); worst = Math.max(worst, Math.min(u, 1 - u, v, 1 - v)); } const corner = bend(Math.SQRT1_2, Math.SQRT1_2); inside = Math.PI / 4; return need(worst < 1e-3 && corner[0] > 0.999, `Every point of the rim is on the edge of the app, to within ${(worst * 100).toFixed(3)}%. The corner is at 45°. A round crop would show ${(inside * 100).toFixed(1)}% of a square.`); } },
  { name: 'The middle row is the biggest', expect: 'pass', why: 'Measure how tall a 48 px row is drawn in the middle and near the top, on a screen of radius 150',
    run: async () => { const tall = (y) => { const e = 0.001; return 48 / ((bend(0, y + e)[1] - bend(0, y)[1]) * HIGH / (e * 150)); }, a = tall(0), b = tall(-0.9); return need(a > b * 1.8, `${a.toFixed(0)} px in the middle and ${b.toFixed(0)} px near the top.`); } },
  { name: 'A flat hit box is wrong near the rim', expect: 'fail', why: 'Put the whole list over the round screen as a flat square and ask which row is under each of about 60 places',
    run: async () => { const f = await fixture(); await f.draw(new DOMMatrix().scale(1, 300 / HIGH)); await tick(); const s = spots(); let ok = 0; for (const q of s) if (f.at(150 + q.x * 150, 150 + q.y * 150) === q.row) ok++; return need(ok === s.length, `The right row at ${ok} of ${s.length} places.`); } },
  { name: 'A hit box moved under the pointer is right everywhere', expect: 'pass', why: 'The same places, moving the list with updateElementGeometry() before each question so that what you’d see there is under the point',
    run: async () => { const f = await fixture(); await f.draw(new DOMMatrix()); await tick(); const s = spots(); let ok = 0; for (const q of s) { const x = 150 + q.x * 150, y = 150 + q.y * 150; f.cv.updateElementGeometry(f.el, { canvasTransform: aim(x, y, q.x, q.y, 150, 1) }); f.el.toggleAttribute('data-hit'); if (f.at(x, y) === q.row) ok++; } return need(ok === s.length, `The right row at ${ok} of ${s.length} places.`); } },
];
runTests($('tests'), tests);
