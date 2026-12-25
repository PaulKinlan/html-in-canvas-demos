import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const board = $('board'), ticket = $('ticket'), holes = $('holes'), readout = $('readout'), said = $('said'), status = $('status');
const turn = $('turn'), lean = $('lean'), grow = $('grow');
export const geometry = typeof Element !== 'undefined' && 'getBoxQuads' in Element.prototype && 'convertPointFromNode' in Document.prototype;
let matrix = new DOMMatrix();
let quad = null, bounds = null;

// #region place
// Where the canvas draws the ticket: turned, leant (skewed) and scaled about the middle of the board.
function place(w, h) {
  return new DOMMatrix()
    .translate(w / 2, h / 2)
    .rotate(+turn.value)
    .skewX(+lean.value)
    .scale(+grow.value / 100)
    .translate(-ticket.offsetWidth / 2, -ticket.offsetHeight / 2);
}
// #endregion place

// #region paint
const stage = mount(board, (ctx, w, h) => {
  ctx.fillStyle = '#1d2633'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 20) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
  matrix = place(w, h);
  ctx.save();
  ctx.setTransform(ctx.getTransform().multiply(matrix));
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
  put(ctx, ticket, 0, 0, ticket.offsetWidth, ticket.offsetHeight);
  ctx.restore();
  // Read the geometry back after the frame, and draw what the browser says over the ticket next frame.
  if (quad) drawQuad(ctx);
  requestAnimationFrame(measure);
  return false;
});
function drawQuad(ctx) {
  const r = board.getBoundingClientRect(), ox = r.left + board.clientLeft, oy = r.top + board.clientTop;
  if (bounds) {
    ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(200,210,230,0.7)'; ctx.lineWidth = 1;
    ctx.strokeRect(bounds.x - ox, bounds.y - oy, bounds.width, bounds.height);
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = '#ff4fb4'; ctx.lineWidth = 2;
  ctx.beginPath();
  [quad.p1, quad.p2, quad.p3, quad.p4].forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x - ox, p.y - oy));
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#ff4fb4';
  for (const p of [quad.p1, quad.p2, quad.p3, quad.p4]) { ctx.beginPath(); ctx.arc(p.x - ox, p.y - oy, 3.5, 0, Math.PI * 2); ctx.fill(); }
}
// #endregion paint

// #region measure
// What getBoxQuads() and getBoundingClientRect() say about the ticket, compared with where the page drew it.
let lastKey = '';
function measure() {
  const r = board.getBoundingClientRect(), ox = r.left + board.clientLeft, oy = r.top + board.clientTop;
  bounds = ticket.getBoundingClientRect();
  const drawn = [[0, 0], [ticket.offsetWidth, 0], [ticket.offsetWidth, ticket.offsetHeight], [0, ticket.offsetHeight]].map(([x, y]) => matrix.transformPoint(new DOMPoint(x, y)));
  let text;
  if (geometry) {
    quad = ticket.getBoxQuads()[0];
    const got = [quad.p1, quad.p2, quad.p3, quad.p4];
    const off = Math.max(...got.map((p, i) => Math.hypot(p.x - ox - drawn[i].x, p.y - oy - drawn[i].y)));
    text = `getBoxQuads() corners, in board pixels: ${got.map((p) => `(${Math.round(p.x - ox)}, ${Math.round(p.y - oy)})`).join(' ')}. Furthest from where the page drew a corner: ${off.toFixed(2)} px.`;
  } else {
    quad = null;
    text = `getBoxQuads() isn't in this browser, so there's no pink outline. getBoundingClientRect() is ${Math.round(bounds.width)} by ${Math.round(bounds.height)} px.`;
  }
  const key = text + bounds.x + bounds.y;
  if (key !== lastKey) { lastKey = key; readout.textContent = text; stage.request(); }
}
// #endregion measure

// #region punch
// A press on the ticket is converted into the ticket's own coordinates, and a hole is put there as a child of
// the ticket. The ticket's next picture has the hole in it, under the finger, however the ticket is turned.
ticket.addEventListener('pointerdown', (e) => {
  if (e.target.closest('input, button, label')) return;
  let p, how;
  if (geometry) { p = ticket.convertPointFromNode(new DOMPoint(e.clientX, e.clientY), document); how = 'convertPointFromNode()'; }
  else {
    const r = board.getBoundingClientRect();
    p = matrix.inverse().transformPoint(new DOMPoint(e.clientX - r.left - board.clientLeft, e.clientY - r.top - board.clientTop));
    how = "the page's own matrix (convertPointFromNode() isn't in this browser)";
  }
  const hole = document.createElement('span');
  hole.className = 'hole';
  hole.style.left = `${p.x}px`; hole.style.top = `${p.y}px`;
  holes.append(hole);
  while (holes.children.length > 14) holes.firstElementChild.remove();
  said.textContent = `Punched at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) in the ticket's own pixels, worked out with ${how}.`;
});
for (const r of [turn, lean, grow]) r.addEventListener('input', () => stage.request());
$('clear').addEventListener('click', () => { holes.replaceChildren(); said.textContent = 'Holes cleared.'; });
// #endregion punch

if (stage.plain) status.textContent = 'Without the API the ticket is plain HTML and is not turned.';
window.__quads = { get matrix() { return matrix; }, get quad() { return quad; }, geometry };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const needGeometry = () => { if (!geometry) throw new Error('getBoxQuads() and convertPointFromNode() are not in this browser (they ship in Chrome 161 or 162; in Chromium 159 the GeometryUtils Blink feature turns them on).'); };
const fmt = (pts) => pts.map((p) => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`).join(' ');
async function fixture() {
  const f = fixtureCanvas(testStage(), '<div id="qd" drawable style="width:100px;height:50px;background:#fc0"></div>', 300, 200);
  f.d = f.cv.querySelector('#qd');
  await frame(); await frame();
  return f;
}
const M = new DOMMatrix().translate(150, 100).rotate(30).translate(-50, -25);
async function drawTurned(f) {
  await new Promise((res) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(M); f.ctx.drawElementImage(f.d, 0, 0, 100, 50); res(); }, { once: true }); f.cv.requestPaint(); });
  await frame(); await frame();
}
function expected(f, m) {
  const r = f.cv.getBoundingClientRect();
  return [[0, 0], [100, 0], [100, 50], [0, 50]].map(([x, y]) => { const p = m.transformPoint(new DOMPoint(x, y)); return new DOMPoint(p.x + r.left, p.y + r.top); });
}
const far = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
const tests = [
  { name: 'getBoxQuads() and convertPointFromNode() exist', expect: 'pass', why: "Look for them on Element.prototype and Document.prototype",
    run: async () => { needGeometry(); return 'Both are here.'; } },
  { name: 'getBoxQuads() gives the corners where the canvas drew the element', expect: 'pass', why: 'Draw a 100 by 50 box turned 30 degrees, and compare its quad with the corners the matrix puts it at',
    run: async () => {
      needGeometry(); const f = await fixture(); await drawTurned(f);
      const q = f.d.getBoxQuads()[0], got = [q.p1, q.p2, q.p3, q.p4], want = expected(f, M);
      return need(far(got, want) < 0.6, `Quad ${fmt(got)}, drawn corners ${fmt(want)}, furthest apart ${far(got, want).toFixed(2)} px.`);
    } },
  { name: 'getBoxQuads() follows updateElementGeometry()', expect: 'pass', why: 'Move the hit box with a turned canvasTransform and read the quad again',
    run: async () => {
      needGeometry(); const f = await fixture(); await drawTurned(f);
      const m2 = new DOMMatrix().translate(200, 40).rotate(45);
      f.cv.updateElementGeometry(f.d, { canvasTransform: m2 }); await frame();
      const q = f.d.getBoxQuads()[0], got = [q.p1, q.p2, q.p3, q.p4], want = expected(f, m2);
      return need(far(got, want) < 0.6, `Quad ${fmt(got)}, expected ${fmt(want)}.`);
    } },
  { name: 'getBoundingClientRect() is the box round the drawn corners', expect: 'pass', why: 'Draw the box turned 30 degrees and compare its rect with the bounds of the drawn corners',
    run: async () => {
      const f = await fixture(); await drawTurned(f);
      const b = f.d.getBoundingClientRect(), want = expected(f, M);
      const x0 = Math.min(...want.map((p) => p.x)), x1 = Math.max(...want.map((p) => p.x)), y0 = Math.min(...want.map((p) => p.y)), y1 = Math.max(...want.map((p) => p.y));
      const off = Math.max(Math.abs(b.left - x0), Math.abs(b.right - x1), Math.abs(b.top - y0), Math.abs(b.bottom - y1));
      return need(off < 0.6, `Rect ${b.width.toFixed(1)} by ${b.height.toFixed(1)} at (${b.left.toFixed(1)}, ${b.top.toFixed(1)}), bounds of the drawn corners ${(x1 - x0).toFixed(1)} by ${(y1 - y0).toFixed(1)}, furthest apart ${off.toFixed(2)} px.`);
    } },
  { name: 'convertPointFromNode() turns a point on the page into the drawn element\'s own pixels and back', expect: 'pass', why: 'Convert the element\'s corner (100, 50) to the document, then convert that back into the element',
    run: async () => {
      needGeometry(); const f = await fixture(); await drawTurned(f);
      const out = document.convertPointFromNode(new DOMPoint(100, 50), f.d), want = expected(f, M)[2];
      const back = f.d.convertPointFromNode(out, document);
      return need(Math.hypot(out.x - want.x, out.y - want.y) < 0.6 && Math.hypot(back.x - 100, back.y - 50) < 0.6, `To the document: (${out.x.toFixed(1)}, ${out.y.toFixed(1)}), drawn at (${want.x.toFixed(1)}, ${want.y.toFixed(1)}). Back: (${back.x.toFixed(1)}, ${back.y.toFixed(1)}).`);
    } },
];
runTests($('tests'), supported ? tests : tests.slice(0, 1));
