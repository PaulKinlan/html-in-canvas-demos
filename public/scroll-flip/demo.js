import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const reel = $('reel'), roll = $('roll'), said = $('said'), status = $('status');
const cards = [...roll.querySelectorAll('.card')];
const STRIPS = 36;
let lit = new Set(), bursts = [], last = 0, paints = 0, flips = 0, reads = 0;

// #region watch
// The view timeline and the style query do the flipping in CSS. The canvas only needs to know which cards
// flipped, for the light. A flip raises a paint event naming the scroller (not the card), so on each paint
// the page reads --in-view for the cards, and only then. Nothing reads styles on a timer.
function watch() {
  const now = new Set();
  for (const c of cards) { reads++; if (getComputedStyle(c).getPropertyValue('--in-view').trim() === 'yep') now.add(c); }
  for (const c of now) if (!lit.has(c)) { flips++; bursts.push({ card: c, t: 0 }); said.textContent = `${c.querySelector('h3').textContent} flipped on.`; status.textContent = `${paints} paints, ${flips} flips seen, ${reads} reads of --in-view, all in paint handlers.`; }
  lit = now;
}
// #endregion watch

// #region drum
// The scroller's picture, cut into strips and bent round a drum: each strip drawn at the height of its
// slice of a half cylinder, darker towards the top and bottom. Then the whole scroller again with no alpha,
// so its hit box is flat and a finger or a wheel scrolls it natively.
function drum(ctx, W, H) {
  const sw = roll.offsetWidth, sh = roll.offsetHeight, x = (W - sw) / 2, cy = H / 2, R = H * 0.47;
  const span = Math.PI * 0.82;
  for (let i = 0; i < STRIPS; i++) {
    const a0 = (i / STRIPS - 0.5) * span, a1 = ((i + 1) / STRIPS - 0.5) * span;
    const y0 = cy + Math.sin(a0) * R, y1 = cy + Math.sin(a1) * R;
    const mid = (a0 + a1) / 2, shrink = 1 - (1 - Math.cos(mid)) * 0.18;   // a little narrower where it turns away
    const w = sw * shrink;
    ctx.drawElementImage(roll, 0, sh * i / STRIPS, sw, sh / STRIPS + 0.5, x + (sw - w) / 2, y0, w, y1 - y0 + 0.5);
    ctx.fillStyle = `rgba(6,8,14,${(1 - Math.cos(mid)) * 1.2})`;
    ctx.fillRect(x + (sw - w) / 2, y0, w, y1 - y0 + 0.5);
  }
  hitOnly(ctx, roll, x, (H - sh) / 2, sw, sh);
  return { x, cy, R, span, sw, sh };
}
// Where a point of the scroller's own box ends up on the drum.
function onDrum(g, y) { const a = (y / g.sh - 0.5) * g.span; return { y: g.cy + Math.sin(a) * g.R, k: Math.cos(a) }; }
// #endregion drum

// #region paint
const stage = mount(reel, (ctx, W, H, now) => {
  const gap = last ? now - last : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; last = now;
  paints++;
  watch();
  ctx.fillStyle = '#080a10'; ctx.fillRect(0, 0, W, H);
  const g = drum(ctx, W, H);
  // A burst of light round each card that has just flipped on, where the drum shows it.
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const b of bursts) {
    b.t += dt / (reducedMotion() ? 0.01 : 0.8);
    const top = b.card.offsetTop - roll.scrollTop, mid = onDrum(g, top + b.card.offsetHeight / 2);
    const e = clamp(b.t), r = 30 + e * 160;
    const grad = ctx.createRadialGradient(W / 2, mid.y, r * 0.3, W / 2, mid.y, r);
    grad.addColorStop(0, `rgba(255,200,120,${0.55 * (1 - e) * mid.k})`); grad.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, mid.y - r, W, r * 2);
  }
  ctx.restore();
  bursts = bursts.filter((b) => b.t < 1);
  // The window the cards flip in: the middle 40% of the scroller, marked on the drum.
  for (const f of [0.3, 0.7]) { const p = onDrum(g, g.sh * f); ctx.fillStyle = 'rgba(255,190,110,0.35)'; ctx.fillRect(g.x - 12, p.y, 8, 1); ctx.fillRect(g.x + g.sw + 4, p.y, 8, 1); }
  return bursts.length > 0;
});
// #endregion paint

if (stage.plain) status.textContent = 'Without the API the scroller is plain HTML. The cards still flip as they cross the middle.';
window.__flip = { get lit() { return [...lit].map((c) => c.id); }, get flips() { return flips; }, get paints() { return paints; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frames = (n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const ROLL = '<div id="fsc" class="fx-sc" drawable>' + Array.from({ length: 8 }, (_, i) => `<div class="fx-card" id="fc${i}"><div class="fx-in"></div></div>`).join('') + '</div>';
async function fixture() {
  const f = fixtureCanvas(testStage(), ROLL, 200, 160);
  f.sc = f.cv.querySelector('#fsc'); f.log = [];
  f.cv.addEventListener('paint', (e) => { f.ctx.reset(); f.ctx.drawElementImage(f.sc, 0, 0, 200, 160); f.log.push([...e.changedElements].map((x) => x.id).join(',')); });
  f.cv.requestPaint(); await frames(4);
  return f;
}
const state = (f) => [...f.sc.children].map((c) => getComputedStyle(c).getPropertyValue('--in-view').trim() || '-').join(' ');
const tests = [
  { name: 'A view timeline runs for cards inside a drawn scroller', expect: 'pass', why: 'Scroll a drawn scroller by 150 px and read --in-view on its eight cards before and after',
    run: async () => {
      const f = await fixture(), a = state(f);
      f.sc.scrollTop = 150; await frames(4);
      const b = state(f);
      return need(a !== b && b.includes('yep'), `Before: ${a}. After: ${b}.`);
    } },
  { name: 'A custom property that changes nothing on screen raises no paint', expect: 'pass', why: 'Set a custom property no rule uses on a card and count paint events over four frames',
    run: async () => {
      const f = await fixture(), n = f.log.length;
      f.sc.children[6].style.setProperty('--unused', 'x'); await frames(4);
      return need(f.log.length === n, `${f.log.length - n} paint events.`);
    } },
  { name: 'A style query flip raises paint, naming the scroller and not the card', expect: 'pass', why: 'Stop the animation of a card that is not flipped and set --in-view: yep on it, so the style query restyles it, and read the paint event',
    run: async () => {
      const f = await fixture(), n = f.log.length, c = [...f.sc.children].find((k) => !getComputedStyle(k).getPropertyValue('--in-view').trim());
      c.style.animation = 'none'; c.style.setProperty('--in-view', 'yep'); await frames(4);
      const got = f.log.slice(n);
      return need(got.length >= 1 && got.every((x) => !x.includes(c.id)), `Flipped ${c.id}. ${got.length} paint event(s), changedElements: ${got.map((x) => x || 'none').join(' | ')}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
