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
  status.textContent = n === SIZE * SIZE ? `Every lantern is lit, in ${moves} moves.` : `${x.el.querySelector('span').textContent} is ${x.box.checked ? 'lit' : 'out'}. ${neighbours(x).length} next to it changed. ${n} of ${SIZE * SIZE} lit.`;
  won = n === SIZE * SIZE ? performance.now() : 0;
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
    form: { x: 12 + (x.c % 2) * (x.el.offsetWidth + 10), y: top + 8 + (x.r * 2 + ((x.c / 2) | 0)) * 40, w: x.el.offsetWidth, h: x.el.offsetHeight },
  }));
}
// #endregion views

// #region paint
const stage = mount(desk, (ctx, w, h, now) => {
  view = reducedMotion() ? viewTo : lerp(view, viewTo, 0.14); if (Math.abs(view - viewTo) < 0.003) view = viewTo;
  const t = smooth(view), P = places(w, h);
  let busy = view !== viewTo;
  // The night harbour, fading to paper as the view turns into the form.
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#0b1026'); sky.addColorStop(0.55, '#16234a'); sky.addColorStop(1, '#0a1a2c');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  // A moon, stars and its path on the water, fixed so nothing changes between frames but the shimmer.
  ctx.fillStyle = '#f6efd6'; ctx.beginPath(); ctx.arc(w - 58, 70, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b1026'; ctx.beginPath(); ctx.arc(w - 50, 64, 18, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 46; i++) { const sx = ((i * 7919) % 997) / 997 * w, sy = ((i * 104729) % 991) / 991 * h * 0.3; ctx.fillStyle = `rgba(255,255,255,${0.25 + (i % 5) * 0.12})`; ctx.fillRect(sx, sy, 1.5, 1.5); }
  if (t > 0) { ctx.fillStyle = `rgba(250,248,242,${t.toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
  if (t < 1) {
    ctx.save(); ctx.globalAlpha = 1 - t;
    // The pier: a diamond of planks under the lanterns, from the four corner lanterns outwards.
    const gp = (r, c) => P[cells.indexOf(at(r, c))].game, d = gp(0, 1).x - gp(0, 0).x, e = SIZE - 1;
    ctx.fillStyle = '#3a2a1f'; ctx.beginPath();
    ctx.moveTo(gp(0, 0).x, gp(0, 0).y - d * 0.9); ctx.lineTo(gp(0, e).x + d * 1.5, gp(0, e).y);
    ctx.lineTo(gp(e, e).x, gp(e, e).y + d * 0.9); ctx.lineTo(gp(e, 0).x - d * 1.5, gp(e, 0).y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
    for (let k = 1; k < 8; k++) { const u = k / 8; ctx.beginPath(); ctx.moveTo(lerp(gp(0, 0).x, gp(e, 0).x - d * 1.5, u), lerp(gp(0, 0).y - d * 0.9, gp(e, 0).y, u)); ctx.lineTo(lerp(gp(0, e).x + d * 1.5, gp(e, e).x, u), lerp(gp(0, e).y, gp(e, e).y + d * 0.9, u)); ctx.stroke(); }
    // Lanterns, back to front: a post, a glow that follows the checkbox, and a pool of light on the planks.
    const order = cells.map((x, i) => i).sort((a, b) => P[a].game.y - P[b].game.y);
    for (const i of order) {
      const x = cells[i], p = P[i].game, on = x.box.checked;
      x.glow = lerp(x.glow, on ? 1 : 0, 0.2); if (Math.abs(x.glow - (on ? 1 : 0)) > 0.01) busy = true; else x.glow = on ? 1 : 0;
      const pulse = won ? 0.5 + 0.5 * Math.sin((now - won) / 120 - (x.r + x.c)) : 0, k = x.glow + pulse * 0.4;
      if (k > 0.02) {
        ctx.fillStyle = `rgba(255,190,90,${(0.28 * k).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(p.x, p.y, d * 0.9, d * 0.5, 0, 0, Math.PI * 2); ctx.fill();
        const rg = ctx.createRadialGradient(p.x, p.y - 44, 2, p.x, p.y - 44, 46 * k + 4);
        rg.addColorStop(0, `rgba(255,214,120,${0.85 * k})`); rg.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(p.x, p.y - 44, 46 * k + 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#1c130d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 34); ctx.stroke();
      ctx.fillStyle = on ? '#ffd27a' : '#3b3f52'; ctx.strokeStyle = '#1c130d'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(p.x - 10, p.y - 58, 20, 26, 5); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - 12, p.y - 58); ctx.lineTo(p.x, p.y - 66); ctx.lineTo(p.x + 12, p.y - 58); ctx.closePath(); ctx.fillStyle = '#1c130d'; ctx.fill();
      if (x.box.matches(':focus-visible')) { ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(p.x, p.y - 30, 22, 40, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    // Reflections on the water below the pier.
    const wy = gp(e, e).y + d;
    for (const [i, x] of cells.entries()) if (x.glow > 0.05) {
      const p = P[i].game; ctx.fillStyle = `rgba(255,200,110,${(0.3 * x.glow).toFixed(3)})`;
      for (let s = 0; s < 7; s++) ctx.fillRect(p.x - 9 + Math.sin(now / 500 + s * 1.7 + i) * 4, wy + 6 + s * 8 + (x.r + x.c) * 3, 18 - s * 2, 2.5);
    }
    if (t === 0 && cells.some((x) => x.glow > 0.05) && !reducedMotion()) busy = true;
    ctx.restore();
  }
  // The labels: invisible squares on their lanterns in the game, the real rows in the form, moving between.
  // Either way the draw puts each checkbox's hit region where it is.
  for (const [i, x] of cells.entries()) {
    const g = P[i].game, f = P[i].form, gw = 40, gh = 70;
    const bx = lerp(g.x - gw / 2, f.x, t), by = lerp(g.y - gh + 4, f.y, t), bw = lerp(gw, f.w, t), bh = lerp(gh, f.h, t);
    if (t < 0.02) hitOnly(ctx, x.el, bx, by, bw, bh);
    else { ctx.save(); ctx.globalAlpha = t; ctx.fillStyle = '#fff'; ctx.fillRect(bx, by, bw, bh); put(ctx, x.el, bx, by, bw, bh); ctx.restore(); }
  }
  ctx.save(); put(ctx, head, 12, 10, head.offsetWidth, head.offsetHeight); put(ctx, status, 12, h - status.offsetHeight - 10, status.offsetWidth, status.offsetHeight); ctx.restore();
  return busy || (won && now - won < 4000);
});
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
