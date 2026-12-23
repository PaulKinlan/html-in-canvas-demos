// A paper snowflake cut from a form. One live form is drawn twelve times on a round sheet, six of them mirrored.
// Fold it into twelfths, cut it with a finger and unfold it. Every copy takes a press: the one under the pointer
// is drawn last, so its hit box is the live one.
import { banner, runTests } from '/shared/support.js';
import { mount, supported, put, smooth, clamp, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('flake'), card = $('card'), status = $('status'), foldBtn = $('fold');
/** The sheet's radius and the form's width, in the form's own CSS pixels. The form fills one twelfth: 30 degrees. */
const R = 440, FW = 236, HALF = 15 * Math.PI / 180;

// #region folds
// An angle φ is measured clockwise from straight up, in degrees. Piece k of the sheet is centred on φ = 30k.
// Each fold is a line through the middle at angle L, and the pieces whose centre is between a and b go over it.
// The lines are all on edges between pieces, so after four folds every piece lies on piece 0, upright at the top.
const FOLDS = [{ L: -75, a: 105, b: 285 }, { L: 45, a: 45, b: 105 }, { L: -15, a: 285, b: 345 }, { L: 15, a: 15, b: 45 }];
const wrap = (x) => ((x % 360) + 360) % 360;
const between = (c, a, b) => { c = wrap(c); a = wrap(a); b = wrap(b); return a < b ? c > a && c < b : c > a || c < b; };
/** Squash across the line at angle L by cos(πt). At t = 1 it's the reflection in that line. */
function foldMatrix(L, t) {
  const r = L * Math.PI / 180, x = Math.sin(r), y = -Math.cos(r), c = Math.cos(Math.PI * t);
  const xx = x * x + c * (1 - x * x), xy = x * y * (1 - c), yy = y * y + c * (1 - y * y);
  return new DOMMatrix([xx, xy, xy, yy, 0, 0]);
}
const PIECES = [];
let order = [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0]];        // bottom to top, before each fold
for (let k = 0; k < 12; k++) {
  let c = 30 * k; const moves = [];
  for (const f of FOLDS) { const m = between(c, f.a, f.b); moves.push(m); if (m) c = 2 * f.L - c; }
  PIECES.push({ k, moves });
}
FOLDS.forEach((f, i) => {
  // Each fold goes behind: the pieces that move are turned over and go underneath, in reverse.
  const was = order[i], going = was.filter((k) => PIECES[k].moves[i]);
  order.push([...going.reverse(), ...was.filter((k) => !PIECES[k].moves[i])]);
});
/** Where piece k is when the folds have got as far as `t` (one number from 0 to 1 per fold). */
function placed(k, t) {
  let m = new DOMMatrix();
  FOLDS.forEach((f, i) => { if (PIECES[k].moves[i]) m = foldMatrix(f.L, t[i]).multiply(m); });
  return m;
}
for (const p of PIECES) { p.home = placed(p.k, [1, 1, 1, 1]); p.fromTop = p.home.inverse(); }  // piece -> top piece, and back
// #endregion folds

// #region draw
let progress = 0, target = 0, last = 0, creased = true, live = 0, cutting = null, cuts = [], clips = [];
const grain = (() => {
  // Paper grain: random specks made once in plain script.
  const g = document.createElement('canvas'); g.width = g.height = 96; const x = g.getContext('2d'), d = x.createImageData(96, 96);
  for (let i = 0; i < d.data.length; i += 4) { const v = 225 + Math.random() * 30; d.data[i] = v; d.data[i + 1] = v - 2; d.data[i + 2] = v - 8; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0); return g;
})();
let grainFill = null, shadow = null;
const wedge = new Path2D(); wedge.moveTo(0, 0); wedge.arc(0, 0, R, -Math.PI / 2 - HALF, -Math.PI / 2 + HALF); wedge.closePath();
/** Clip out every hole. One clip per hole, so where two holes overlap it's still a hole. */
function clipHoles(ctx) { for (const c of clips) ctx.clip(c, 'evenodd'); }
function rebuildClips() {
  clips = cuts.map((pts) => { const c = new Path2D(); c.rect(-2 * R, -2 * R, 4 * R, 4 * R); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p); c.closePath(); return c; });
}
/** The canvas transform for the sheet: open in the middle, or zoomed in on the folded piece. */
function view(W, H) {
  const z = smooth(clamp(progress - 4)), open = Math.min(W, H) / 2 - 14, so = open / R, sf = Math.min((H - 34) / R, (W - 30) / FW);
  const cx = W / 2, cy = H / 2 + 10, fy = H - 16, s = so + (sf - so) * z;
  return new DOMMatrix().translate(cx, cy + (fy - cy) * z).scale(s);
}
const folds = () => FOLDS.map((_, i) => smooth(clamp(progress - i)));
/** Each piece as drawn: its matrix from the top piece's coordinates to the canvas, front or back, and how lit. */
function pieces(W, H) {
  const v = view(W, H), t = folds(), step = Math.min(4, Math.ceil(progress)), stack = order[step];
  const thick = smooth(clamp(progress - 3)) * 0.3;
  return stack.map((k, depth) => {
    const a = placed(k, t), off = (stack.length - 1 - depth) * thick, m = new DOMMatrix().translate(off, off).multiply(v).multiply(a).multiply(PIECES[k].fromTop);
    const going = FOLDS.findIndex((_, i) => PIECES[k].moves[i] && t[i] > 0 && t[i] < 1);
    return { k, m, front: a.a * a.d - a.b * a.c > 0, light: going < 0 ? 1 : Math.abs(Math.cos(Math.PI * t[going])) };
  });
}
function paint(ctx, W, H) {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (progress !== target) { const speed = reducedMotion() ? 99 : target > progress ? 1.8 : 2.4; progress = target > progress ? Math.min(target, progress + dt * speed) : Math.max(target, progress - dt * speed); }
  // The window behind it.
  const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0b1730'); sky.addColorStop(1, '#1d3358'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.7); glow.addColorStop(0, '#3d5d8f66'); glow.addColorStop(1, '#0000'); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 22; i++) { const x = ((i * 61) % 100) / 100 * W, y = i % 2 ? 16 + ((i * 37) % 10) * 5 : H - 18 - ((i * 53) % 10) * 5; ctx.fillStyle = ['#ffcf6b55', '#ff6b6b44', '#7bdc8f44'][i % 3]; ctx.beginPath(); ctx.arc(x, y, 7 + (i % 4) * 3, 0, 7); ctx.fill(); }
  const list = pieces(W, H), v = view(W, H), z = smooth(clamp(progress - 4));
  // The thread it hangs from.
  if (z < 1) { ctx.strokeStyle = `rgba(230,236,245,${0.6 * (1 - z)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, v.f - R * v.a + 4); ctx.stroke(); }
  // Its shadow on the window, from a plain canvas of the paper's outline, blurred.
  shadow ??= document.createElement('canvas');
  if (shadow.width !== Math.ceil(W / 2) || shadow.height !== Math.ceil(H / 2)) { shadow.width = Math.ceil(W / 2); shadow.height = Math.ceil(H / 2); }
  const s = shadow.getContext('2d'); s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, shadow.width, shadow.height); s.fillStyle = '#000';
  for (const p of list) { s.save(); s.setTransform(new DOMMatrix().scale(0.5).multiply(p.m)); s.clip(wedge); clipHoles(s); s.fill(wedge); s.restore(); }
  ctx.save(); ctx.filter = 'blur(5px)'; ctx.globalAlpha = 0.45; ctx.drawImage(shadow, 7, 11, W, H); ctx.restore();
  // The paper. In the open sheet the copy under the pointer is drawn last, because the last draw gets the hit box.
  grainFill ??= ctx.createPattern(grain, 'repeat'); ctx.imageSmoothingQuality = 'high';
  const drawing = progress === 0 ? [...list.filter((p) => p.k !== live), list.find((p) => p.k === live)] : list;
  for (const p of drawing) {
    ctx.save(); ctx.transform(p.m.a, p.m.b, p.m.c, p.m.d, p.m.e, p.m.f); ctx.clip(wedge); clipHoles(ctx);
    ctx.fillStyle = grainFill; ctx.fill(wedge);
    if (!p.front) { ctx.fillStyle = 'rgba(70,80,100,0.12)'; ctx.fill(wedge); ctx.globalAlpha = 0.13; }
    put(ctx, card, -FW / 2, -R, FW, R);
    ctx.globalAlpha = 1;
    if (p.light < 1) { ctx.fillStyle = `rgba(20,30,50,${(1 - p.light) * 0.45})`; ctx.fill(wedge); }
    if (creased && progress < 1) {
      // The creases left by the folds: every other piece tilts away from the light a little, with a pale line on the fold.
      const e = Math.sin(HALF) * R, f = -Math.cos(HALF) * R, fade = 1 - progress;
      if (p.k % 2) { ctx.fillStyle = `rgba(30,40,70,${0.07 * fade})`; ctx.fill(wedge); }
      ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,255,255,${0.55 * fade})`; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(e, f); ctx.stroke();
    }
    ctx.restore();
  }
  // The cut that's being drawn.
  if (cutting?.length > 1) {
    ctx.save(); ctx.transform(v.a, v.b, v.c, v.d, v.e, v.f); ctx.lineWidth = 2.5 / v.a; ctx.setLineDash([7 / v.a, 5 / v.a]); ctx.strokeStyle = '#c41f30';
    ctx.beginPath(); ctx.moveTo(...cutting[0]); for (const p of cutting.slice(1)) ctx.lineTo(...p); ctx.stroke(); ctx.restore();
  }
  if (progress === target) settle();
  return progress !== target;
}
const stage = mount(canvas, (ctx, W, H) => paint(ctx, W, H));
/** Draw now, outside a paint event, so the hit box moves before the press turns into a click. */
function drawNow() {
  if (stage.plain) return;
  const dpr = canvas.width / canvas.clientWidth || 1; stage.ctx.reset(); stage.ctx.scale(dpr, dpr); paint(stage.ctx, canvas.clientWidth, canvas.clientHeight);
  card.toggleAttribute('data-moved');          // clears Chromium's remembered hit-test answer
}
// #endregion draw

// #region press
/** The piece of open paper under a point, front first, or null over a hole or the window. */
function pieceAt(x, y) {
  const W = canvas.clientWidth, H = canvas.clientHeight, list = pieces(W, H);
  for (const p of list.reverse()) {
    const q = p.m.inverse().transformPoint({ x, y }), r = Math.hypot(q.x, q.y), phi = Math.atan2(q.x, -q.y);
    if (r > R || Math.abs(phi) > HALF) continue;
    return inHole(q.x, q.y) ? { k: p.k, hole: true } : { k: p.k, front: p.front, hole: false };
  }
  return null;
}
function inHole(x, y) {
  return cuts.some((pts) => { let inside = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; } return inside; });
}
const local = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
let stopped = null, blocked = false;
function aim(e, pressing) {
  const hit = pieceAt(...local(e));
  if (hit && !hit.hole) {
    if (pressing && blocked) { clearTimeout(stopped); blocked = false; card.inert = false; }
    if (hit.k !== live) { live = hit.k; drawNow(); }
    if (pressing) status.textContent = `Copy ${hit.k + 1} of 12 took the press${hit.k % 2 ? ', a mirror image of the form' : ''}.`;
  } else if (pressing) {
    // The clip made a hole in the picture, not in the hit box. Stop the form taking this press.
    // It takes focus away from the form, which repaints it, so settle() has to know not to put the form back yet.
    blocked = true; card.inert = true; clearTimeout(stopped);
    status.textContent = hit ? `That's a hole in copy ${hit.k + 1}. The form didn't get the press.` : ' ';
  }
}
const release = () => { blocked = false; card.inert = progress !== 0; };
// However long the finger stays down, the form stays out of the way until the click that follows the lift has gone.
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (blocked) { clearTimeout(stopped); stopped = setTimeout(release, 300); } }, true);
canvas.addEventListener('pointerdown', (e) => { if (progress === 0 && target === 0) aim(e, true); }, { capture: true });
canvas.addEventListener('pointermove', (e) => { if (progress === 0 && target === 0 && e.pointerType === 'mouse' && !e.buttons) aim(e, false); });
let sent = 0;
card.addEventListener('submit', (e) => { e.preventDefault(); $('sent').value = `${++sent} sent`; });
// #endregion press

// #region cut
let cutter = null;
const toTop = (e) => { const [x, y] = local(e), q = view(canvas.clientWidth, canvas.clientHeight).inverse().transformPoint({ x, y }); return [q.x, q.y]; };
canvas.addEventListener('pointerdown', (e) => {
  if (progress !== 5 || target !== 5 || cutting) return;    // one finger cuts; a second one is ignored
  cutting = [toTop(e)]; cutter = e.pointerId; canvas.setPointerCapture(e.pointerId); e.preventDefault(); stage.request();
});
canvas.addEventListener('pointermove', (e) => {
  if (!cutting || e.pointerId !== cutter) return;
  // A quick stroke can start and end between two frames, so take every point the browser has.
  for (const c of e.getCoalescedEvents?.() ?? [e]) { const p = toTop(c), q = cutting.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 3) cutting.push(p); }
  stage.request();
});
const finish = (e) => {
  if (!cutting || e.pointerId !== cutter) return;
  let area = 0; for (let i = 0, j = cutting.length - 1; i < cutting.length; j = i++) area += (cutting[j][0] + cutting[i][0]) * (cutting[j][1] - cutting[i][1]);
  if (cutting.length > 2 && Math.abs(area / 2) > 60) { cuts.push(cutting); rebuildClips(); status.textContent = `${cuts.length} cut${cuts.length > 1 ? 's' : ''}. Each one goes through all twelve layers.`; }
  cutting = null; stage.request();
};
canvas.addEventListener('pointerup', finish); canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === cutter) { cutting = null; stage.request(); } });
// #endregion cut

/** After a fold or unfold finishes: the form is live only when the sheet is open, and the paper takes a finger only when folded. */
function settle() {
  const open = progress === 0, folded = progress === 5;
  card.inert = !open || blocked; canvas.classList.toggle('cutting', folded);
  foldBtn.textContent = folded || target === 5 ? 'Unfold it' : 'Fold it';
  if (folded && !cuts.length && !cutting) status.textContent = 'Draw round a shape with your finger to cut it out. Start and end off the paper to cut into an edge.';
}
foldBtn.addEventListener('click', () => { target = target === 5 ? 0 : 5; creased = true; cutting = null; card.inert = true; foldBtn.textContent = target === 5 ? 'Unfold it' : 'Fold it'; status.textContent = target === 5 ? 'Folding: in half, in thirds, in half again.' : 'Unfolding.'; stage.request(); });
$('undo').addEventListener('click', () => { cuts.pop(); rebuildClips(); stage.request(); });
$('fresh').addEventListener('click', () => { cuts = []; rebuildClips(); creased = false; target = 0; status.textContent = 'A new sheet. Fold it to start cutting.'; stage.request(); });

// A snowflake to start with, cut in the top piece's coordinates: V notches in both edges (each becomes a V where two
// copies meet), a crown at the rim, a fir tree, and a star in the middle. They miss the controls.
const T = Math.tan(HALF);
const notch = (side, d, deep, wide) => [[side * (T * (d + wide) + 30), -(d + wide)], [side * (T * d - deep), -d], [side * (T * (d - wide) + 30), -(d - wide)]];
const tree = [[0, -130], [12, -115], [6, -115], [17, -100], [9, -100], [22, -86], [4, -86], [4, -79], [-4, -79], [-4, -86], [-22, -86], [-9, -100], [-17, -100], [-6, -115], [-12, -115]];
cuts = [
  notch(1, 432, 38, 40), notch(-1, 432, 38, 40), notch(-1, 372, 22, 14), notch(1, 340, 24, 18), notch(-1, 292, 14, 10), notch(1, 292, 14, 10),
  notch(-1, 244, 20, 13), notch(1, 200, 12, 10), notch(-1, 160, 14, 10), notch(1, 150, 16, 10), notch(-1, 64, 10, 9),
  [[-60, 30], [60, 30], [T * 62 - 4, -62], [0, -44], [-T * 62 + 4, -62]],
  tree,
  [[-16, -R - 20], [16, -R - 20], [9, -R + 9], [0, -R + 14], [-9, -R + 9]],
];
rebuildClips();
if (!supported) status.textContent = 'This browser has no HTML-in-canvas API, so the form is shown as plain HTML.';
window.__flake = { get progress() { return progress; }, get cuts() { return cuts; }, get live() { return live; }, pieceAt, PIECES, order, fold: () => foldBtn.click(),
  /** Where a point of the top piece is on the canvas, in copy k. For tests. */
  where: (k, x, y) => pieces(canvas.clientWidth, canvas.clientHeight).find((p) => p.k === k).m.transformPoint({ x, y }) };

// ---------------------------------------------------------------- live checks
const BTN = '<div drawable style="margin:0;width:120px;height:60px;display:flex"><button style="all:revert;width:60px;height:60px;margin:0">A</button><button style="all:revert;width:60px;height:60px;margin:0">B</button></div>';
/** The element at a point in a fixture, in its own pixels. */
const at = (f, x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
const tests = [
  { name: 'Four folds put all twelve pieces on the first one', expect: 'pass', why: 'In plain script: fold each piece and check where it ends up, and that six are turned over',
    run: async () => { const p = { x: 30, y: -300 }; let ok = 0, flipped = 0; for (const q of PIECES) { const m = q.home, rot = new DOMMatrix().rotate(30 * q.k).multiply(q.k % 2 ? new DOMMatrix([-1, 0, 0, 1, 0, 0]) : new DOMMatrix()), a = rot.transformPoint(p), b = m.inverse().transformPoint(p); if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) ok++; if (m.a * m.d - m.b * m.c < 0) flipped++; } return need(ok === 12 && flipped === 6, `${ok} of 12 land on the first piece as a rotation by 30k degrees, flipped for odd k. ${flipped} are turned over.`); } },
  { name: 'A mirrored draw gives a mirrored hit box', expect: 'pass', why: 'Draw buttons A and B flipped left to right, then ask elementFromPoint() what is on each side',
    run: async () => { const f = await drawn(BTN, 120, 60, (k) => { k.ctx.setTransform(-1, 0, 0, 1, 120, 0); k.ctx.drawElementImage(k.el, 0, 0, 120, 60); }); await tick(); const l = at(f, 30, 30)?.textContent, r = at(f, 90, 30)?.textContent; return need(l === 'B' && r === 'A', `Left side: ${l ?? 'nothing'}. Right side: ${r ?? 'nothing'}.`); } },
  { name: 'Of two copies, the one drawn last takes the press', expect: 'pass', why: 'Draw the same element at two places, ask elementFromPoint() at both, then draw them the other way round from plain script and ask again',
    run: async () => { let swap = false; const two = (k) => { for (const x of swap ? [130, 0] : [0, 130]) k.ctx.drawElementImage(k.el, x, 0, 120, 60); }; const f = await drawn(BTN, 250, 60, two); await tick(); const a = [at(f, 30, 30)?.textContent, at(f, 160, 30)?.textContent]; swap = true; f.ctx.reset(); two(f); f.el.toggleAttribute('data-moved'); const b = [at(f, 30, 30)?.textContent, at(f, 160, 30)?.textContent]; return need(a[0] !== 'A' && a[1] === 'A' && b[0] === 'A' && b[1] !== 'A', `Drawn at 130 last: left copy ${a[0] ?? 'nothing'}, right copy ${a[1] ?? 'nothing'}. Then drawn at 0 last, from plain script: left ${b[0] ?? 'nothing'}, right ${b[1] ?? 'nothing'}.`); } },
  { name: 'A clip cuts the picture but not the hit box', expect: 'pass', why: 'Draw the buttons clipped to the left half, then ask what is at the right half',
    run: async () => { const f = await drawn(BTN, 120, 60, (k) => { k.ctx.beginPath(); k.ctx.rect(0, 0, 60, 60); k.ctx.clip(); k.ctx.drawElementImage(k.el, 0, 0, 120, 60); }); await tick(); const r = at(f, 90, 30)?.textContent; return need(r === 'B', `In the clipped-away half: ${r ? `button ${r}` : 'nothing'}.`); } },
  { name: 'A copy turned 60 degrees has its hit box turned too', expect: 'pass', why: 'Draw the buttons rotated by 60 degrees about A, then ask what is where B went',
    run: async () => { const f = await drawn(BTN, 160, 160, (k) => { k.ctx.translate(60, 50); k.ctx.rotate(Math.PI / 3); k.ctx.drawElementImage(k.el, -30, -30, 120, 60); }); await tick(); const bx = 60 + 60 * Math.cos(Math.PI / 3), by = 50 + 60 * Math.sin(Math.PI / 3), b = at(f, bx, by)?.textContent, old = at(f, 120, 50)?.textContent; return need(b === 'B' && old !== 'B', `Where B turned to: ${b ?? 'nothing'}. Where B would have been unturned: ${old ?? 'nothing'}.`); } },
];
runTests($('tests'), supported ? tests : []);
