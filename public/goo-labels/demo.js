// Labels joined by gooey links. Each label is a <label> with a checkbox and a figure in a circle. Ticked
// labels are joined to their nearest ticked neighbours by liquid bridges: blurred shapes on a plain canvas,
// cut to a hard edge by an SVG filter used as ctx.filter. Drag a ticked label far enough and its link snaps.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), sum = $('sum'), say = $('say'), status = $('status');
const chips = [...bench.querySelectorAll('.chip')];
const goo = document.createElement('canvas'), gg = goo.getContext('2d');
const REST = 104, SNAP = 210;

// #region model
const nodes = chips.map((el, i) => ({ el, box: el.querySelector('input'), x: 0, y: 0, vx: 0, vy: 0, r: 0, i, pop: 0, seed: i * 1.7 }));
let W = 0, H = 0, held = null, lastPaint = 0, time = 0, drops = [], run = null, woke = performance.now();

function scatter(w, h) {
  nodes.forEach((n, i) => { const a = i / nodes.length * Math.PI * 2 - 0.4; n.x = w / 2 + Math.cos(a) * w * 0.3; n.y = h / 2 + Math.sin(a) * h * 0.3; n.vx = n.vy = 0; });
}
const linked = () => nodes.filter((n) => n.box.checked);
// The bridges: a minimum spanning tree over the ticked labels, so each joins its nearest neighbours.
function bridges() {
  const on = linked(), out = [];
  if (on.length < 2) return out;
  const inTree = new Set([on[0]]);
  while (inTree.size < on.length) {
    let best = null;
    for (const a of inTree) for (const b of on) if (!inTree.has(b)) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = { a, b, d }; }
    inTree.add(best.b); out.push(best);
  }
  return out;
}
function step(dt) {
  time += dt;
  const links = bridges();
  for (const n of nodes) { n.r = n.el.offsetWidth / 2; n.fx = Math.sin(time * 0.7 + n.seed) * 6; n.fy = Math.cos(time * 0.6 + n.seed * 1.3) * 6; }
  // Linked labels pull towards a resting distance.
  for (const { a, b, d } of links) {
    const k = (d - REST) * 3.2, ux = (b.x - a.x) / (d || 1), uy = (b.y - a.y) / (d || 1);
    a.fx += ux * k; a.fy += uy * k; b.fx -= ux * k; b.fy -= uy * k;
  }
  // Every pair pushes apart when the circles overlap.
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.r + b.r + 10;
    if (d < min) { const k = (min - d) * 30; a.fx -= dx / d * k; a.fy -= dy / d * k; b.fx += dx / d * k; b.fy += dy / d * k; }
  }
  for (const n of nodes) {
    if (held && held.n === n) { n.vx = (held.x - n.x) / Math.max(dt, 1 / 120); n.vy = (held.y - n.y) / Math.max(dt, 1 / 120); n.x = held.x; n.y = held.y; continue; }
    n.vx = (n.vx + n.fx * dt) * Math.exp(-dt * 2.6); n.vy = (n.vy + n.fy * dt) * Math.exp(-dt * 2.6);
    n.x += n.vx * dt; n.y += n.vy * dt;
    n.x = clamp(n.x, n.r + 4, W - n.r - 4); n.y = clamp(n.y, n.r + 4, H - n.r - 4);
    n.pop = Math.max(0, n.pop - dt * 2);
  }
  // A link stretched past SNAP breaks: the label being dragged leaves the group.
  if (held && held.n.box.checked) {
    const others = linked().filter((n) => n !== held.n);
    const near = Math.min(...others.map((o) => Math.hypot(o.x - held.n.x, o.y - held.n.y)));
    if (others.length && near > SNAP) {
      held.n.box.checked = false; held.n.pop = 1; snapDrops(held.n, others);
      say.value = `${held.n.el.dataset.name} came away from the group.`;
      total();
    }
  }
  drops = drops.filter((d) => (d.t -= dt) > 0);
  for (const d of drops) { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 200 * dt; }
  return links;
}
// When a link snaps, a few drops fly off where it broke.
function snapDrops(n, others) {
  const o = others.reduce((a, b) => (Math.hypot(a.x - n.x, a.y - n.y) < Math.hypot(b.x - n.x, b.y - n.y) ? a : b));
  for (let i = 0; i < 7; i++) { const t = 0.3 + Math.random() * 0.4; drops.push({ x: o.x + (n.x - o.x) * t, y: o.y + (n.y - o.y) * t, vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.7) * 220, r: 4 + Math.random() * 6, t: 0.6 }); }
}
function total() {
  const on = linked(), all = nodes.reduce((s, n) => s + Number(n.el.dataset.value), 0), got = on.reduce((s, n) => s + Number(n.el.dataset.value), 0);
  sum.value = `Linked: £${got.toLocaleString('en-GB')} of £${all.toLocaleString('en-GB')} a month, ${on.length} of ${nodes.length} labels.`;
}
// #endregion model

// #region goo
// Shapes on a plain canvas, in device pixels: a disc under each ticked label and a bridge for each link,
// thinner the more it's stretched. ctx.filter = url(#goo) blurs them and cuts the blur at a hard edge.
function drawGoo(ctx, links, k) {
  if (goo.width !== bench.width || goo.height !== bench.height) { goo.width = bench.width; goo.height = bench.height; }
  gg.setTransform(1, 0, 0, 1, 0, 0); gg.clearRect(0, 0, goo.width, goo.height); gg.setTransform(k, 0, 0, k, 0, 0);
  gg.fillStyle = '#c8ff3c'; gg.strokeStyle = '#c8ff3c'; gg.lineCap = 'round';
  for (const n of linked()) { gg.beginPath(); gg.arc(n.x, n.y, n.r + 4, 0, Math.PI * 2); gg.fill(); }
  for (const { a, b, d } of links) {
    const s = clamp((d - REST) / (SNAP - REST)), wid = 30 * (1 - s) ** 1.4 + 3;
    // A bridge pinched in the middle: two strokes from each end that taper to the middle.
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    gg.lineWidth = wid * 1.7; gg.beginPath(); gg.moveTo(a.x, a.y); gg.lineTo(a.x + (mx - a.x) * 0.6, a.y + (my - a.y) * 0.6); gg.moveTo(b.x, b.y); gg.lineTo(b.x + (mx - b.x) * 0.6, b.y + (my - b.y) * 0.6); gg.stroke();
    gg.lineWidth = wid; gg.beginPath(); gg.moveTo(a.x, a.y); gg.lineTo(b.x, b.y); gg.stroke();
  }
  for (const n of nodes) if (n.pop) { gg.beginPath(); gg.arc(n.x, n.y, (n.r + 4) * n.pop, 0, Math.PI * 2); gg.fill(); }
  for (const d of drops) { gg.beginPath(); gg.arc(d.x, d.y, d.r * (d.t / 0.6), 0, Math.PI * 2); gg.fill(); }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'url(#goo)';
  ctx.drawImage(goo, 0, 0);
  ctx.restore();
}
// #endregion goo

// #region paint
const blur = document.querySelector('#goo feGaussianBlur');
const stage = mount(bench, (ctx, w, h, now) => {
  if (!W) { W = w; H = h; scatter(w, h); }
  W = w; H = h;
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  const k = bench.width / w;
  blur.setAttribute('stdDeviation', String(9 * k));          // the filter works in device pixels
  const links = step(reducedMotion() && !held ? 0 : dt);
  ctx.fillStyle = '#10140c'; ctx.fillRect(0, 0, w, h);
  // A faint grid, like the paper of a chart.
  ctx.strokeStyle = 'rgba(200,255,60,0.07)'; ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 24) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
  drawGoo(ctx, links, k);
  for (const n of nodes) put(ctx, n.el, n.x - n.r, n.y - n.el.offsetHeight / 2, n.el.offsetWidth, n.el.offsetHeight);
  if (run) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; }
  // The drift stops 8 seconds after the last touch, so an idle board costs nothing.
  if (held) woke = now;
  return (!reducedMotion() && now - woke < 8000) || !!held || drops.length > 0;
});
// #endregion paint

// #region input
const local = (e) => { const r = bench.getBoundingClientRect(); return { x: e.clientX - r.left - bench.clientLeft, y: e.clientY - r.top - bench.clientTop }; };
for (const n of nodes) {
  n.el.addEventListener('pointerdown', (e) => {
    const p = local(e);
    held = { n, id: e.pointerId, x: n.x, y: n.y, dx: p.x - n.x, dy: p.y - n.y, moved: 0 };
    n.el.setPointerCapture?.(e.pointerId); begin(); stage.request();
  });
  n.el.addEventListener('pointermove', (e) => {
    if (!held || held.n !== n || held.id !== e.pointerId) return;
    const p = local(e), x = clamp(p.x - held.dx, n.r, W - n.r), y = clamp(p.y - held.dy, n.r, H - n.r);
    held.moved += Math.hypot(x - held.x, y - held.y); held.x = x; held.y = y;
  });
  const lift = () => { if (held?.n === n) { n.dragged = held.moved > 6; held = null; end(); } };
  n.el.addEventListener('pointerup', lift); n.el.addEventListener('pointercancel', lift);
  // A drag isn't a click on the label.
  n.el.addEventListener('click', (e) => { if (n.dragged && e.detail) { e.preventDefault(); n.dragged = false; } });
  n.box.addEventListener('change', () => {
    if (n.box.checked) say.value = `${n.el.dataset.name} joined the group.`; else { n.pop = 1; say.value = `${n.el.dataset.name} left the group.`; }
    total(); woke = performance.now(); stage.request();
  });
  // Arrow keys move a focused label, so a link can be stretched from the keyboard too.
  n.box.addEventListener('keydown', (e) => {
    const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!m) return;
    e.preventDefault();
    held = { n, x: n.x + m[0] * 24, y: n.y + m[1] * 24, dx: 0, dy: 0, moved: 0 };
    stage.request();
    setTimeout(() => { if (held?.n === n && !held.id) held = null; }, 160);
  });
}
// #endregion input

function begin() { const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0 }; }
function end() {
  if (!run) return;
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last drag: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms.`;
    window.__gfx?.report?.('goo-labels', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap) });
  }
  run = null;
}
total();
if (stage.plain) status.textContent = 'Without the API the labels are a plain list of checkboxes, and the total still adds up.';
window.__goo = { nodes, bridges, get held() { return held; }, set held(v) { held = v; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const tests = [
  { name: 'An SVG filter in the page works as ctx.filter on a drawable canvas', expect: 'pass', why: 'Draw two discs 8 px apart from a plain canvas into a drawable one through url(#goo), read the alpha in the middle of the gap, and count the soft pixels along the row',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<span id="fs" drawable></span>', 200, 80), k = f.cv.width / 200;
      const src = document.createElement('canvas'); src.width = f.cv.width; src.height = f.cv.height;
      const g = src.getContext('2d'); g.scale(k, k); g.fillStyle = '#c8ff3c';
      g.beginPath(); g.arc(70, 40, 22, 0, 7); g.arc(122, 40, 22, 0, 7); g.fill();
      await frame();
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.filter = 'url(#goo)'; f.ctx.drawImage(src, 0, 0); f.ctx.filter = 'none'; r(); }, { once: true }); f.cv.requestPaint(); });
      await frame();
      const cp = document.createElement('canvas'); cp.width = f.cv.width; cp.height = f.cv.height;
      const c2 = cp.getContext('2d', { willReadFrequently: true }); c2.drawImage(f.cv, 0, 0);
      const row = c2.getImageData(0, Math.round(40 * k), cp.width, 1).data;
      let soft = 0; for (let x = 0; x < cp.width; x++) { const a = row[x * 4 + 3]; if (a > 20 && a < 235) soft++; }
      // The two discs are 8 px apart. The blur joins them across the gap, and the alpha cut leaves a hard edge.
      const gap = row[Math.round(96 * k) * 4 + 3];
      return need(gap > 200 && soft < 12 * k, `Alpha ${gap} in the middle of the gap, and ${soft} soft device pixels along the row.`);
    } },
  { name: 'A drag on a drawn label moves it, and the box keeps its tick', expect: 'pass', why: 'Draw a label with a ticked checkbox at one place, then at another 80 px away, and hit test both places',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<label id="fl" drawable style="display:grid;place-items:center;width:60px;height:60px;border-radius:50%;border:2px solid #333"><input id="fi" type="checkbox" checked></label>', 220, 100);
      const l = f.cv.querySelector('#fl'), i = f.cv.querySelector('#fi');
      await frame(); await frame();
      const at = (x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
      const drawAt = (x) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(l, x, 20, 64, 64); r(); }, { once: true }); f.cv.requestPaint(); });
      await drawAt(10); await frame(); l.toggleAttribute('data-x');
      const before = at(42, 52);
      l.style.outline = '1px solid transparent';            // any change, so a new paint comes
      await drawAt(90); await frame(); l.toggleAttribute('data-x');
      const old = at(42, 52), now = at(122, 52);
      return need(before && l.contains(before) && !(old && l.contains(old)) && now && l.contains(now) && i.checked, `First place: ${name(before)}. After the move, the old place: ${name(old)}, the new place: ${name(now)}. Ticked: ${i.checked}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
