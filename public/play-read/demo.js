// Play the page, then read it. Sixteen lanterns on a pier at night: tap one and it and its neighbours change,
// and the puzzle is to light them all. Each lantern is a real checkbox with a label. By sight it's a game drawn
// by the canvas, with the checkboxes' hit regions under the lanterns; to a screen reader, or after "Read it as a
// form", it's a list of sixteen labelled checkboxes. Both are the same elements, so progress is shared.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, lerp, smooth, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('pr-desk'), head = $('pr-head'), status = $('pr-status'), tpl = $('pr-tpl');
const SIZE = 4;

// #region form
// Sixteen labels, each a drawable child of the canvas holding one checkbox. The canvas sits inside a form, so
// the checkboxes belong to it, and the labels are what a screen reader reads.
const cells = [];
for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
  const el = tpl.content.firstElementChild.cloneNode(true), box = el.querySelector('input');
  box.name = `l${r}${c}`; el.querySelector('span').textContent = `Row ${r + 1}, lantern ${c + 1}`;
  desk.insertBefore(el, status);
  cells.push({ el, box, r, c, glow: 0 });
}
const at = (r, c) => cells.find((x) => x.r === r && x.c === c);
const lit = () => cells.filter((x) => x.box.checked).length;
// #endregion form

// #region rules
// A lantern changed by a person (a tap, a click on its label, Space from the keyboard) also changes the ones
// next to it, set from script with no event of their own. The start is all lit with eleven random presses
// applied, so it can always be solved.
function neighbours(x) { return [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dr, dc]) => at(x.r + dr, x.c + dc)).filter(Boolean); }
function pressOn(x) { for (const n of neighbours(x)) n.box.checked = !n.box.checked; }
desk.addEventListener('change', (e) => {
  const x = cells.find((q) => q.box === e.target); if (!x) return;
  pressOn(x); moves++;
  const n = lit();
  status.textContent = n === SIZE * SIZE ? `Every lantern is lit, in ${moves} ${moves === 1 ? "move" : "moves"}.` : `${x.el.querySelector('span').textContent} is ${x.box.checked ? 'lit' : 'out'}. ${neighbours(x).length} next to it changed. ${n} of ${SIZE * SIZE} lit.`;
  won = n === SIZE * SIZE ? performance.now() : 0;
  if (won && !reducedMotion()) launch();
  stage.request();
});
let moves = 0, won = 0;
function scramble() {
  for (const x of cells) x.box.checked = true;
  for (let i = 0; i < 11; i++) { const x = cells[(Math.random() * cells.length) | 0]; x.box.checked = !x.box.checked; pressOn(x); }
  if (lit() === SIZE * SIZE) return scramble();
  moves = 0; won = 0; status.textContent = `${lit()} of ${SIZE * SIZE} lit. Light them all.`; stage.request();
}
$('pr-new').addEventListener('click', scramble);
// #endregion rules

// #region views
// view runs from 0 (the game) to 1 (the form). Each label has a place in both: on the pier, a square on its
// lantern; in the form, a row in a two-column list. In between it moves from one to the other.
let view = 0, viewTo = 0;
$('pr-view').addEventListener('click', (e) => {
  viewTo = viewTo ? 0 : 1; e.currentTarget.textContent = viewTo ? 'Play it as a game' : 'Read it as a form'; e.currentTarget.setAttribute('aria-pressed', !!viewTo); desk.classList.toggle('reading', !!viewTo); stage.request();
});
function places(w, h) {
  const top = 22 + head.offsetHeight, cx = w / 2, dx = Math.min(52, (w - 24) / 9), dy = dx * 0.78, y0 = top + 70;
  return cells.map((x) => ({
    game: { x: cx + (x.c - x.r) * dx, y: y0 + (x.c + x.r) * dy },
    form: { x: 12 + (x.c % 2) * (x.el.offsetWidth + 10), y: top + 8 + x.r * 94 + ((x.c / 2) | 0) * 40, w: x.el.offsetWidth, h: x.el.offsetHeight },
  }));
}
// #endregion views

// #region paint
// The still parts of the harbour (sky, moon, the far shore, the sea, the deck and its pilings) are drawn once
// for each size into a plain canvas and copied in each frame. The lanterns, their light and the water are drawn
// live from the checkboxes.
const hash = (n) => { n = (n << 13) ^ n; return ((n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff) / 0x7fffffff; };
let still = null, stillKey = '', paper = null;
function deckCorners(P) {
  const gp = (r, c) => P[cells.indexOf(at(r, c))].game, d = gp(0, 1).x - gp(0, 0).x, e = SIZE - 1, dy = gp(0, 1).y - gp(0, 0).y;
  return { gp, d, dy, top: [gp(0, 0).x, gp(0, 0).y - dy * 1.6], right: [gp(0, e).x + d * 1.6, gp(0, e).y], bottom: [gp(e, e).x, gp(e, e).y + dy * 1.6], left: [gp(e, 0).x - d * 1.6, gp(e, 0).y] };
}
function makeStill(w, h, P, dpr) {
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const D = deckCorners(P), horizon = D.top[1] + D.dy * 0.6;
  // Sky, with a little warmth near the horizon.
  let gr = g.createLinearGradient(0, 0, 0, horizon); gr.addColorStop(0, '#050817'); gr.addColorStop(0.7, '#141c3d'); gr.addColorStop(1, '#2a2846');
  g.fillStyle = gr; g.fillRect(0, 0, w, horizon);
  for (let i = 0; i < 140; i++) { const x = hash(i * 3 + 1) * w, y = hash(i * 3 + 2) ** 1.6 * horizon, r = hash(i * 3 + 3); g.fillStyle = `rgba(255,248,230,${0.15 + r * 0.7})`; g.beginPath(); g.arc(x, y, 0.4 + r * 0.9, 0, Math.PI * 2); g.fill(); }
  // A full moon with a halo.
  const mx = w * 0.8, my = horizon * 0.32;
  gr = g.createRadialGradient(mx, my, 8, mx, my, 90); gr.addColorStop(0, 'rgba(255,240,200,0.35)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = gr; g.fillRect(mx - 90, my - 90, 180, 180);
  gr = g.createRadialGradient(mx - 4, my - 4, 2, mx, my, 17); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(1, '#e9dcb8');
  g.fillStyle = gr; g.beginPath(); g.arc(mx, my, 16, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(160,150,120,0.25)'; for (const [a, b, r] of [[-5, -3, 4], [4, 5, 3], [3, -6, 2]]) { g.beginPath(); g.arc(mx + a, my + b, r, 0, Math.PI * 2); g.fill(); }
  // The far shore: two ranges of hills and a town with a few lit windows.
  g.fillStyle = '#0d1226'; g.beginPath(); g.moveTo(0, horizon);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, horizon - 18 - 14 * Math.sin(x / 47) - 8 * Math.sin(x / 13 + 1));
  g.lineTo(w, horizon); g.fill();
  g.fillStyle = '#090d1c'; g.beginPath(); g.moveTo(0, horizon);
  for (let x = 0; x <= w; x += 6) { const bx = Math.floor(x / 14), hh = x > w * 0.05 && x < w * 0.45 ? 6 + hash(bx + 50) * 16 : 3 + 3 * Math.sin(x / 30); g.lineTo(x, horizon - hh); }
  g.lineTo(w, horizon); g.fill();
  for (let i = 0; i < 26; i++) { const x = w * 0.06 + hash(i + 90) * w * 0.38, y = horizon - 2 - hash(i + 140) * 12; g.fillStyle = `rgba(255,200,120,${0.4 + hash(i + 7) * 0.5})`; g.fillRect(x, y, 1.6, 1.6); }
  // The sea: dark at the horizon, a little lighter close up, with faint swell lines.
  gr = g.createLinearGradient(0, horizon, 0, h); gr.addColorStop(0, '#0c1630'); gr.addColorStop(1, '#06101f');
  g.fillStyle = gr; g.fillRect(0, horizon, w, h - horizon);
  g.strokeStyle = 'rgba(140,170,230,0.07)'; g.lineWidth = 1;
  for (let y = horizon + 4, k = 0; y < h; y += 3 + k * 0.6, k++) { g.beginPath(); for (let x = 0; x <= w; x += 10) g.lineTo(x, y + Math.sin(x / (20 + k) + k) * (0.6 + k * 0.08)); g.stroke(); }
  // The moon's path on the water.
  for (let y = horizon + 2, k = 0; y < h; y += 4, k++) { const ww = 6 + k * 1.3, a = 0.22 * (1 - (y - horizon) / (h - horizon)); g.fillStyle = `rgba(255,240,200,${a.toFixed(3)})`; g.fillRect(mx - ww / 2 + Math.sin(k * 1.7) * k * 0.6, y, ww * (0.4 + hash(k) * 0.6), 1.2); }
  // Pilings under the two front edges, going down into the water.
  const T = 9;
  g.fillStyle = '#1a120c';
  for (let k = 0; k <= 8; k++) for (const [a, b] of [[D.left, D.bottom], [D.bottom, D.right]]) { const u = k / 8, x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u) + T; g.fillRect(x - 2.5, y, 5, 26); }
  // The deck, with thickness on the two front sides.
  g.fillStyle = '#2b1c12'; g.beginPath(); g.moveTo(...D.left); g.lineTo(...D.bottom); g.lineTo(D.bottom[0], D.bottom[1] + T); g.lineTo(D.left[0], D.left[1] + T); g.fill();
  g.fillStyle = '#20150d'; g.beginPath(); g.moveTo(...D.bottom); g.lineTo(...D.right); g.lineTo(D.right[0], D.right[1] + T); g.lineTo(D.bottom[0], D.bottom[1] + T); g.fill();
  gr = g.createLinearGradient(D.top[0], D.top[1], D.bottom[0], D.bottom[1]); gr.addColorStop(0, '#4a3322'); gr.addColorStop(1, '#3a281a');
  g.fillStyle = gr; g.beginPath(); g.moveTo(...D.top); g.lineTo(...D.right); g.lineTo(...D.bottom); g.lineTo(...D.left); g.closePath(); g.fill();
  // Planks: seams, with the odd lighter board.
  for (let k = 0; k < 18; k++) {
    const u0 = k / 18, u1 = (k + 1) / 18;
    const p = (u) => [[lerp(D.top[0], D.left[0], u), lerp(D.top[1], D.left[1], u)], [lerp(D.right[0], D.bottom[0], u), lerp(D.right[1], D.bottom[1], u)]];
    const [a0, b0] = p(u0), [a1, b1] = p(u1);
    g.fillStyle = `rgba(${hash(k + 300) > 0.5 ? '255,220,170' : '0,0,0'},${(0.03 + hash(k + 200) * 0.05).toFixed(3)})`;
    g.beginPath(); g.moveTo(...a0); g.lineTo(...b0); g.lineTo(...b1); g.lineTo(...a1); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.moveTo(...a1); g.lineTo(...b1); g.stroke();
  }
  g.strokeStyle = 'rgba(255,220,170,0.18)'; g.beginPath(); g.moveTo(...D.left); g.lineTo(...D.bottom); g.lineTo(...D.right); g.stroke();
  return { c, horizon, D, mx, waterTop: D.bottom[1] + T + 4 };
}
function makePaper(w, h, dpr) {
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  let gr = g.createRadialGradient(w / 2, h * 0.4, 40, w / 2, h / 2, Math.max(w, h) * 0.75); gr.addColorStop(0, '#fbf3df'); gr.addColorStop(1, '#e6d4ae');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,90,40,${(hash(i + 5) * 0.06).toFixed(3)})`; g.fillRect(hash(i * 2 + 1) * w, hash(i * 2 + 2) * h, 1, 1); }
  g.strokeStyle = 'rgba(160,60,40,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, 0); g.lineTo(10, h); g.stroke();
  return c;
}
// One paper lantern hanging from an arm on its post: k is how lit it is (0 to 1 and a little over when it pulses).
function lantern(ctx, x, y, k, flick) {
  ctx.strokeStyle = '#120b07'; ctx.lineCap = 'round';
  ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 9, y + 2); ctx.lineTo(x - 9, y - 58); ctx.stroke();      // post
  ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x - 11, y - 56); ctx.lineTo(x + 2, y - 56); ctx.stroke(); // arm
  ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - 56); ctx.lineTo(x, y - 50); ctx.stroke();            // cord
  const cy = y - 38, rx = 9.5, ry = 12;
  if (k > 0.02) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const R = 52 * k * flick, gr = ctx.createRadialGradient(x, cy, 2, x, cy, R);
    gr.addColorStop(0, `rgba(255,190,90,${(0.55 * k).toFixed(3)})`); gr.addColorStop(0.4, `rgba(255,120,40,${(0.18 * k).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - R, cy - R, R * 2, R * 2); ctx.restore();
  }
  const lit = Math.min(1, k), body = ctx.createRadialGradient(x - 2, cy - 2, 1, x, cy, ry);
  body.addColorStop(0, mix('#3a3f57', '#fff6d0', lit)); body.addColorStop(0.55, mix('#2b2f45', '#ffb04a', lit)); body.addColorStop(1, mix('#1c1f30', '#c8461c', lit));
  ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = lit > 0.3 ? 'rgba(150,50,10,0.55)' : 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.8;            // ribs
  for (let i = -2; i <= 2; i++) { const yy = cy + i * ry * 0.38, ww = rx * Math.sqrt(1 - (i * 0.38) ** 2); ctx.beginPath(); ctx.ellipse(x, yy, ww, 1.4, 0, 0, Math.PI); ctx.stroke(); }
  ctx.fillStyle = '#140c08'; ctx.fillRect(x - 5, cy - ry - 2, 10, 3); ctx.fillRect(x - 5, cy + ry - 1, 10, 3);
  ctx.strokeStyle = mix('#5b1d10', '#d9472a', lit); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, cy + ry + 2); ctx.lineTo(x + Math.sin(flick * 20) * 0.6, cy + ry + 9); ctx.stroke();
}
const mixCache = new Map();
function mix(a, b, t) {
  t = Math.round(clamp(t) * 20) / 20; const key = a + b + t; let v = mixCache.get(key);
  if (!v) { const p = (s, i) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16); v = `rgb(${[0, 1, 2].map((i) => Math.round(lerp(p(a, i), p(b, i), t))).join(',')})`; mixCache.set(key, v); }
  return v;
}
const sparks = [];
const stage = mount(desk, (ctx, w, h, now) => {
  view = reducedMotion() ? viewTo : lerp(view, viewTo, 0.14); if (Math.abs(view - viewTo) < 0.003) view = viewTo;
  const t = smooth(view), P = places(w, h), dpr = Math.min(2, ctx.getTransform().a);
  let busy = view !== viewTo;
  const key = `${w}x${h}x${dpr}x${P[0].game.x}x${P[0].game.y}`;
  if (key !== stillKey) { still = makeStill(w, h, P, dpr); paper = makePaper(w, h, dpr); stillKey = key; }
  const S = still, D = S.D, motion = !reducedMotion();
  if (t < 1) {
    ctx.drawImage(S.c, 0, 0, w, h);
    // Pools of light on the deck under each lit lantern.
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [i, x] of cells.entries()) if (x.glow > 0.02) {
      const p = P[i].game; ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, D.dy / D.d);
      const gr = ctx.createRadialGradient(0, 0, 2, 0, 0, D.d * 1.5); gr.addColorStop(0, `rgba(255,170,80,${(0.42 * x.glow).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, D.d * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    // Lanterns, back to front.
    const order = cells.map((x, i) => i).sort((a, b) => P[a].game.y - P[b].game.y);
    for (const i of order) {
      const x = cells[i], p = P[i].game, on = x.box.checked;
      x.glow = lerp(x.glow, on ? 1 : 0, 0.18); if (Math.abs(x.glow - (on ? 1 : 0)) > 0.01) busy = true; else x.glow = on ? 1 : 0;
      const pulse = won ? 0.5 + 0.5 * Math.sin((now - won) / 140 - (x.r + x.c) * 0.8) : 0;
      const flick = motion ? 0.93 + 0.07 * Math.sin(now / 90 + i * 2.1) * Math.sin(now / 37 + i) : 1;
      lantern(ctx, p.x, p.y, x.glow + pulse * 0.35 * x.glow, flick);
      if (x.box.matches(':focus-visible')) { ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.ellipse(p.x - 3, p.y - 30, 20, 40, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    }
    // Their reflections: a broken column of light in the water below the front of the pier for each lit lantern.
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [i, x] of cells.entries()) if (x.glow > 0.05) {
      const p = P[i].game, depth = (x.r + x.c) / (2 * SIZE - 2);
      for (let s = 0; s < 14; s++) {
        const y = S.waterTop + 4 + s * 6 + depth * 8; if (y > h) break;
        const wob = motion ? Math.sin(now / 420 + s * 1.3 + i * 0.7) * (2 + s * 0.5) : 0, ww = (14 - s * 0.6) * (0.5 + 0.5 * hash(s * 31 + i));
        ctx.fillStyle = `rgba(255,170,80,${(0.32 * x.glow * (1 - s / 14)).toFixed(3)})`; ctx.fillRect(p.x - ww / 2 + wob, y, ww, 2);
      }
    }
    ctx.restore();
    // Sky lanterns rising when the puzzle is solved.
    for (let k = sparks.length - 1; k >= 0; k--) {
      const s = sparks[k], age = (now - s.t0) / 1000; if (age > 6) { sparks.splice(k, 1); continue; }
      if (age < 0) { busy = true; continue; }
      const sx = s.x + Math.sin(age * 1.3 + s.ph) * 10, sy = s.y - age * s.v;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(1.4 - age / 4.5);
      const gr = ctx.createRadialGradient(sx, sy, 1, sx, sy, 16); gr.addColorStop(0, 'rgba(255,200,110,0.9)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = gr; ctx.fillRect(sx - 16, sy - 16, 32, 32); ctx.restore();
      ctx.globalAlpha = clamp(1.4 - age / 4.5); ctx.fillStyle = '#ffd890'; ctx.beginPath(); ctx.moveTo(sx - 4, sy - 5); ctx.lineTo(sx + 4, sy - 5); ctx.lineTo(sx + 3, sy + 5); ctx.lineTo(sx - 3, sy + 5); ctx.fill(); ctx.globalAlpha = 1;
      busy = true;
    }
    if (motion && cells.some((x) => x.glow > 0.05)) busy = true;
  }
  // The form view: the same labels laid out on a sheet of paper over the harbour.
  if (t > 0) { ctx.globalAlpha = t; ctx.drawImage(paper, 0, 0, w, h); ctx.globalAlpha = 1; }
  for (const [i, x] of cells.entries()) {
    const g = P[i].game, f = P[i].form, gw = 40, gh = 70;
    const bx = lerp(g.x - gw / 2, f.x, t), by = lerp(g.y - gh + 4, f.y, t), bw = lerp(gw, f.w, t), bh = lerp(gh, f.h, t);
    if (t < 0.02) hitOnly(ctx, x.el, bx, by, bw, bh);
    else { ctx.save(); ctx.globalAlpha = t; put(ctx, x.el, bx, by, bw, bh); ctx.restore(); }
  }
  // The heading and the status line sit on a dark band in the game, and on the paper in the form.
  if (t < 1) { ctx.globalAlpha = 1 - t; const gr = ctx.createLinearGradient(0, h - 70, 0, h); gr.addColorStop(0, 'rgba(3,6,16,0)'); gr.addColorStop(1, 'rgba(3,6,16,0.85)'); ctx.fillStyle = gr; ctx.fillRect(0, h - 70, w, 70); ctx.globalAlpha = 1; }
  put(ctx, head, 12, 10, head.offsetWidth, head.offsetHeight); put(ctx, status, 12, h - status.offsetHeight - 10, status.offsetWidth, status.offsetHeight);
  return busy || (won && now - won < 4000);
});
function launch() { const now = performance.now(); for (const [i, x] of cells.entries()) { const p = places(desk.clientWidth, desk.clientHeight)[i].game; sparks.push({ x: p.x, y: p.y - 38, t0: now + i * 120, v: 30 + hash(i + 11) * 25, ph: i }); } }
// #endregion paint

desk.addEventListener('focusin', () => stage.request());
desk.addEventListener('focusout', () => stage.request());
if (stage.plain) $('pr-fallback').textContent = 'Without the API this is the form: sixteen labelled checkboxes.';
window.__play = { cells, places, get view() { return view; }, scramble, lit };
scramble();

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<label id="fl" drawable style="display:flex;gap:6px;width:160px;padding:6px;background:#fff"><input id="fb" type="checkbox"><span>Row 1, lantern 1</span></label>';
const tests = [
  { name: 'A label drawn at alpha 0 squeezed onto a lantern still toggles its checkbox when tapped there', expect: 'pass', why: 'Draw the label at globalAlpha 0 into a 52 by 58 square, find what is under the square\'s middle and click it',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 200, 90), el = f.cv.querySelector('#fl'), box = f.cv.querySelector('#fb');
      await frame(); await paintWith(f.cv, () => { const c = f.ctx; c.reset(); c.globalAlpha = 0; c.drawElementImage(el, 70, 10, 52, 58); c.globalAlpha = 1; });
      await frame(); el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 96, r.top + 39);
      if (!el.contains(hit)) throw new Error(`Under the lantern: ${hit?.id || hit?.localName}.`);
      hit.click();
      return need(box.checked, `Under the lantern: ${hit.localName}; the checkbox is ${box.checked ? 'ticked' : 'not ticked'}.`);
    } },
  { name: 'A drawable label keeps its control: the label\'s text, the checkbox\'s labels and the form it belongs to', expect: 'pass', why: 'Read box.labels and box.form for a checkbox in a label that is a child of a drawable canvas inside a form',
    run: async () => {
      const form = document.createElement('form'); testStage().append(form);
      const f = fixtureCanvas(form, FIX, 200, 60), box = f.cv.querySelector('#fb');
      return need(box.labels?.[0]?.textContent.trim() === 'Row 1, lantern 1' && box.form === form, `Label: “${box.labels?.[0]?.textContent.trim()}”. Form: ${box.form === form ? 'the outer form' : box.form}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
