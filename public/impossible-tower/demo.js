// A toy tower of blocks with a form on it. The last walkway is three blocks further away and three blocks higher
// than the first, so it only looks joined to it from one side. Turn the tower until it does, and only then can
// the little figure cross, and only then does the send button take presses.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park, supported, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('tower'), form = $('wish'), send = $('send'), status = $('status');
const signs = [$('sign-name'), $('sign-wish'), $('sign-send')];
const C30 = Math.cos(Math.PI / 6);

// #region blocks
// Blocks on a grid, x east, y up, z south. A point and the point (1, 1, 1) further on land on the same spot of
// the screen in this projection, so walkway B, which starts at (9, 3, 3), looks as if it carries straight on from
// walkway A, which ends at (5, 0, 0). Turn the tower a quarter and the illusion breaks.
const blocks = [];
const add = (x, y, z, kind, walk = null) => blocks.push({ x, y, z, kind, walk });
for (let x = 0; x < 6; x++) add(x, 0, 0, 'a', 'A' + x);
for (let y = -3; y < 0; y++) { add(0, y, 0, 'pillar'); add(5, y, 0, 'pillar'); }
for (let x = 9; x < 12; x++) add(x, 3, 3, 'b', 'B' + (x - 9));
for (let y = -3; y < 3; y++) add(11, y, 3, 'pillar');
const walks = blocks.filter((b) => b.walk);
const where = { A0: signs[0], A3: signs[1], B2: signs[2] };
const POST = { A0: 74, A3: 22, B2: 22 };                              // post heights, so the signs don't cover each other          // which sign stands on which block
const CENTRE = [6, 0, 2];
const COLORS = { a: '#e0705a', b: '#2f9c95', pillar: '#efe3cf' };
// #endregion blocks

// #region view
// Turn round the centre by the angle, then the usual isometric projection. `joined` is true only within half a
// degree of the one angle where walkway B lines up with walkway A.
let angle = 90, target = 90, unit = 40, origin = [0, 0];
const joined = () => Math.abs(((angle % 360) + 360 + 180) % 360 - 180) < 0.5;
function project(x, y, z) {
  const a = angle * Math.PI / 180, dx = x - CENTRE[0], dz = z - CENTRE[2];
  const rx = dx * Math.cos(a) - dz * Math.sin(a), rz = dx * Math.sin(a) + dz * Math.cos(a);
  return [origin[0] + (rx - rz) * C30 * unit, origin[1] + ((rx + rz) * 0.5 - y) * unit, rx + rz + y];
}
function rotN(nx, nz) { const a = angle * Math.PI / 180; return [nx * Math.cos(a) - nz * Math.sin(a), nx * Math.sin(a) + nz * Math.cos(a)]; }
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k)))})`; };
function cube(ctx, b) {
  const { x, y, z } = b, col = COLORS[b.kind];
  const P = (i, j, k) => project(x + i, y + j, z + k);
  const quad = (pts, fill) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = 'rgba(40,30,50,0.25)'; ctx.lineWidth = 1; ctx.stroke(); };
  // the four sides; a side is drawn if, once turned, it faces the camera
  const sides = [[1, 0, [P(1, 0, 0), P(1, 0, 1), P(1, 1, 1), P(1, 1, 0)], 0.82], [-1, 0, [P(0, 0, 1), P(0, 0, 0), P(0, 1, 0), P(0, 1, 1)], 0.82], [0, 1, [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], 0.64], [0, -1, [P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)], 0.64]];
  for (const [nx, nz, pts, k] of sides) { const [rx, rz] = rotN(nx, nz); if (rx + rz > 0.01) quad(pts, shade(col, k + 0.12 * rx)); }
  const top = [P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)];
  quad(top, shade(col, 1.12));
  if (b.walk) {                                                     // snow on top
    const m = (u, v) => project(x + u, y + 1.001, z + v);
    quad([m(0.08, 0.08), m(0.92, 0.08), m(0.92, 0.92), m(0.08, 0.92)], 'rgba(255,255,255,0.85)');
  }
}
// #endregion view

// #region walk
// The figure walks from block top to block top. A5 and B0 are neighbours only while the view joins them.
const fig = { at: 'A0', from: 'A0', to: 'A0', k: 1, path: [], phase: 0 };
const order = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'B0', 'B1', 'B2'];
const top = (name) => { const b = walks.find((w) => w.walk === name); return project(b.x + 0.5, b.y + 1, b.z + 0.5); };
function route(to) {
  const i = order.indexOf(fig.at), j = order.indexOf(to), step = j > i ? 1 : -1, path = [];
  for (let k = i; k !== j; k += step) {
    const a = order[k], b = order[k + step];
    if ((a === 'A5' && b === 'B0') || (a === 'B0' && b === 'A5')) { if (!joined()) break; }
    path.push(b);
  }
  return path;
}
function goTo(name) {
  fig.path = route(name);
  if (!fig.path.length && name !== fig.at) say(joined() ? 'They can\'t get there from here.' : 'There\'s a gap. Turn the tower until the two walkways meet.');
}
function stepFig(dt) {
  if (fig.k < 1) { fig.k = Math.min(1, fig.k + dt * 2.4); fig.phase += dt * 11; if (fig.k >= 1) fig.at = fig.to; return; }
  if (fig.path.length) {
    const next = fig.path[0];
    if ((fig.at === 'A5' && next === 'B0' || fig.at === 'B0' && next === 'A5') && !joined()) { fig.path = []; return; }
    fig.path.shift(); fig.from = fig.at; fig.to = next; fig.k = 0;
  }
}
function drawFig(ctx) {
  const a = top(fig.from), b = top(fig.to), k = fig.k, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k - Math.sin(k * Math.PI) * 4;
  const s = unit / 40, leg = Math.sin(fig.phase) * (fig.k < 1 ? 0.6 : 0);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(30,20,40,0.25)'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 2.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3a2f4a'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(Math.sin(leg) * 5, 0); ctx.moveTo(0, -9); ctx.lineTo(-Math.sin(leg) * 5, 0); ctx.stroke();
  ctx.fillStyle = '#d43d3d'; ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(5, -8); ctx.lineTo(2, -21); ctx.lineTo(-2, -21); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3d2b3'; ctx.beginPath(); ctx.arc(0, -24, 4.2, 0, 7); ctx.fill();
  ctx.fillStyle = '#d43d3d'; ctx.beginPath(); ctx.moveTo(-4.5, -26); ctx.lineTo(4.5, -26); ctx.lineTo(7, -36); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(7, -36, 2, 0, 7); ctx.fill(); ctx.fillRect(-5, -27, 10, 2.2);
  ctx.restore();
  return [x, y];
}
// #endregion walk

// #region scene
const flakes = Array.from({ length: 70 }, (_, i) => ({ x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 1.8, v: 12 + Math.random() * 20 }));
let last = 0, wasJoined = false;
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
  angle += (target - angle) * (reducedMotion() ? 1 : 1 - Math.exp(-dt * 6));
  if (Math.abs(target - angle) < 0.05) angle = target;
  unit = Math.min(30, W / 16.5); origin = [W * 0.5, H * 0.56];
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1c2350'); sky.addColorStop(0.6, '#5a4a8a'); sky.addColorStop(1, '#e8a6b8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const f of flakes) { f.y += f.v * dt / H; if (f.y > 1) f.y = 0; ctx.beginPath(); ctx.arc(f.x * W + Math.sin(now / 900 + f.r * 9) * 6, f.y * H, f.r, 0, 7); ctx.fill(); }
  const sorted = [...blocks].map((b) => ({ b, d: project(b.x + 0.5, b.y + 0.5, b.z + 0.5)[2] })).sort((p, q) => p.d - q.d);
  for (const { b } of sorted) cube(ctx, b);
  stepFig(dt);
  // #region hits
  // The signs stand on their blocks, always facing you. The send button's hit region depends on the view: it's
  // only placed where it's drawn while the walkways are joined. Otherwise it's parked and the button is disabled.
  const on = joined();
  for (const [name, el] of Object.entries(where)) {
    const [x, y] = top(name), w = el.offsetWidth, h = el.offsetHeight, s = Math.min(0.9, Math.max(0.72, unit / 34));
    const sx = Math.min(W - w * s - 6, Math.max(6, x - w * s / 2)), sy = y - h * s - POST[name] * s;   // kept inside the canvas
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.moveTo(x, y - 2); ctx.lineTo(Math.min(sx + w * s - 10, Math.max(sx + 10, x)), sy + h * s); ctx.stroke();
    const reach = el !== signs[2] || on;
    ctx.save(); ctx.globalAlpha = reach ? 1 : 0.55;
    put(ctx, el, sx, sy, w * s, h * s);
    ctx.restore();
    if (!reach) park(canvas, el, 2, 2);
  }
  if (on !== wasJoined) { wasJoined = on; send.disabled = !on; send.toggleAttribute('data-moved'); say(on ? 'The walkways meet. The figure can cross, and the send button works.' : 'The walkways don\'t meet from this side.'); }
  // #endregion hits
  drawFig(ctx);
  const bar = $('turns');
  put(ctx, bar, 16, H - bar.offsetHeight - 14, bar.offsetWidth, bar.offsetHeight);
  return true;
});
function say(t) { status.textContent = t; }
// #endregion scene

// #region hands
// Drag sideways on the tower to turn it; it settles on the nearest quarter turn. A tap on a walkway sends the figure.
let drag = null;
canvas.addEventListener('pointerdown', (e) => { if (e.target !== canvas) return; drag = { x: e.clientX, a: target, moved: false }; });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const d = e.clientX - drag.x;
  if (Math.abs(d) > 6) drag.moved = true;
  if (drag.moved) { target = drag.a + d * 0.6; angle = target; }
});
canvas.addEventListener('pointerup', (e) => {
  if (!drag) return;
  if (drag.moved) target = Math.round(target / 90) * 90;
  else {
    const b = canvas.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    let best = null, bd = 30;
    for (const n of order) { const [x, y] = top(n), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = n; } }
    if (best) goTo(best);
  }
  drag = null;
});
canvas.addEventListener('pointercancel', () => { if (drag) target = Math.round(target / 90) * 90; drag = null; });
$('left').addEventListener('click', () => { target -= 90; });
$('right').addEventListener('click', () => { target += 90; });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  goTo('B2');
  const n = $('name').value.trim() || 'Someone', w = $('want').value.trim();
  say(`Sent to the North Pole: ${n} would like ${w}.`);
});
// Focus walks the figure to the sign you're on, as far as it can get.
form.addEventListener('focusin', (e) => { const name = Object.keys(where).find((k) => where[k].contains(e.target)); if (name) goTo(name); });
// #endregion hands

// #region checks
const tests = [
  { name: 'Two points (1, 1, 1) apart land on the same spot in this projection', expect: 'pass', why: 'The whole illusion. Worked out with the page\'s own project().',
    run: async () => { const keep = angle; angle = 0; const a = project(6, 1, 0.5), b = project(9, 4, 3.5); angle = 90; const c = project(6, 1, 0.5), d = project(9, 4, 3.5); angle = keep; const e1 = Math.hypot(a[0] - b[0], a[1] - b[1]), e2 = Math.hypot(c[0] - d[0], c[1] - d[1]); return need(e1 < 0.01 && e2 > 20, `Apart on screen when joined: ${e1.toFixed(3)} px. After a quarter turn: ${e2.toFixed(0)} px.`); } },
  { name: 'A parked element takes no presses where it was drawn', expect: 'pass', why: 'The send button is drawn, faded, but parked while the walkways are apart.',
    run: async () => { const f = await drawn('<button drawable style="margin:0;width:100px;height:40px">Send</button>', 200, 80, (k) => { k.ctx.drawElementImage(k.el, 50, 20, 100, 40); k.cv.updateElementGeometry(k.el, { canvasTransform: new DOMMatrix().translate(2, 2).scale(0.001) }); }); f.el.toggleAttribute('data-moved'); const b = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 100, b.top + 40); return need(hit !== f.el, `At the drawn button: ${hit?.localName ?? 'nothing'}.`); } },
  { name: 'Drawing it again puts the hit region back', expect: 'pass', why: 'When the view joins the walkways, the next draw makes the button reachable.',
    run: async () => { const f = await drawn('<button drawable style="margin:0;width:100px;height:40px">Send</button>', 200, 80, (k) => { k.cv.updateElementGeometry(k.el, { canvasTransform: new DOMMatrix().translate(2, 2).scale(0.001) }); k.ctx.drawElementImage(k.el, 50, 20, 100, 40); }); f.el.toggleAttribute('data-moved'); const b = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 100, b.top + 40); return need(hit === f.el, `At the drawn button: ${hit?.localName ?? 'nothing'}.`); } },
  { name: 'Clicking a disabled submit button doesn\'t submit the form', expect: 'pass', why: 'The button is also disabled while it\'s out of reach, so it can\'t be sent another way.',
    run: async () => { const f = await drawn('<form drawable style="margin:0;width:160px"><input value="x"><button disabled>Send</button></form>', 200, 80); let sent = 0; f.el.addEventListener('submit', (e) => { e.preventDefault(); sent++; }); f.el.querySelector('button').click(); await tick(); return need(sent === 0, `Submit events after a click on the disabled button: ${sent}.`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
