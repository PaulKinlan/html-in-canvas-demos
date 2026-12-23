// Riffle a stack. Twelve recipe cards, each a live form, are held like a flip book. Run your thumb down the
// strip on the right and the cards flip over one after another; let go and the stack settles on a card you can
// type into where it is. Riffle fast and the little drawing in each card's corner plays like a flip book.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('rf-desk'), thumb = $('rf-thumb'), say = $('rf-say'), tpl = $('rf-tpl');

// #region cards
// The cards are made from a template, one per recipe, each a real form whose fields keep what's typed.
const RECIPES = [
  ['Pancakes', 'flour, milk, 2 eggs, butter'], ['Tomato soup', 'tomatoes, onion, stock, basil'], ['Flapjacks', 'oats, butter, golden syrup'],
  ['Dal', 'red lentils, turmeric, garlic, ginger'], ['Scones', 'flour, butter, milk, sultanas'], ['Risotto', 'arborio, stock, parmesan'],
  ['Shortbread', 'flour, butter, sugar'], ['Chilli', 'beans, tomatoes, cumin, peppers'], ['Banana bread', 'bananas, flour, eggs, sugar'],
  ['Pesto pasta', 'basil, pine nuts, parmesan, oil'], ['Crumble', 'apples, flour, butter, oats'], ['Hot chocolate', 'milk, cocoa, sugar'],
];
const cards = RECIPES.map(([name, what], i) => {
  const el = tpl.content.firstElementChild.cloneNode(true);
  el.querySelector('h2').textContent = name; el.querySelector('.rf-what').textContent = what;
  el.querySelector('.rf-no').textContent = `${i + 1} / ${RECIPES.length}`;
  for (const r of el.querySelectorAll('input[type=radio]')) r.name = `stars-${i}`;
  el.setAttribute('aria-label', `Recipe card ${i + 1}: ${name}`);
  desk.insertBefore(el, thumb);
  return el;
});
// #endregion cards

// #region riffle
// pos is the stack's place in cards: 2.4 means cards 0 and 1 are over, card 2 is 40% of the way over and card 3
// shows under it. A drag on the thumb strip moves pos by one card per 16 px; a flick keeps going and slows,
// then pos springs to the nearest whole card.
let pos = 0, vel = 0, drag = null, lastWhole = 0;
const N = cards.length;
desk.addEventListener('pointerdown', (e) => {
  if (!e.target.closest?.('#rf-thumb')) return;
  e.preventDefault(); target = null; vel = 0; drag = { id: e.pointerId, y: e.clientY, t: e.timeStamp, v: 0 }; desk.setPointerCapture(e.pointerId); stage.request();
}, { capture: true });
desk.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dy = e.clientY - drag.y, dt = Math.max(1, e.timeStamp - drag.t);
  pos = clamp(pos + dy / 16, 0, N - 1); drag.v = (dy / 16) / dt * 16.7; drag.y = e.clientY; drag.t = e.timeStamp; stage.request();
});
const let_go = (e) => { if (!drag || e.pointerId !== drag.id) return; // A finger held still before lifting keeps no speed from its last move.
  vel = e.type === 'pointercancel' || e.timeStamp - drag.t > 80 ? 0 : drag.v; drag = null; stage.request(); };
desk.addEventListener('pointerup', let_go);
desk.addEventListener('pointercancel', let_go);
$('rf-prev').addEventListener('click', () => { vel = 0; target = Math.max(0, Math.round(pos) - 1); stage.request(); });
$('rf-next').addEventListener('click', () => { vel = 0; target = Math.min(N - 1, Math.round(pos) + 1); stage.request(); });
let target = null;
// The strip is a slider for the keyboard too: arrows and Page keys move a card, Home and End go to the ends.
thumb.addEventListener('keydown', (e) => {
  const to = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key];
  if (to == null && e.key !== 'Home' && e.key !== 'End') return;
  e.preventDefault(); vel = 0;
  target = e.key === 'Home' ? 0 : e.key === 'End' ? N - 1 : clamp(Math.round(pos) + to, 0, N - 1); stage.request();
});
// #endregion riffle

// #region paint
// Only the card turning over and the card under it are drawn. The settled card is drawn flat, so its fields
// take typing. Every other card is parked once when it stops being drawn: parking raises another paint, so
// parking every frame would keep the canvas painting.
const parked = new Set();
const inert = (el, v) => { if (el.inert !== v) el.inert = v; };   // only on a change, for the same reason
function corner(ctx, x, y, k) {
  // The flip book drawing: a ball thrown up and caught, one frame per card.
  const t = k / (N - 1), bx = x + 10 + t * 46, by = y + 36 - Math.sin(t * Math.PI) * 40;
  ctx.strokeStyle = '#b9ad98'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 2, y + 44); ctx.lineTo(x + 64, y + 44); ctx.stroke();
  ctx.fillStyle = '#c2410c'; ctx.beginPath(); ctx.ellipse(bx, by, 7, 7 - (by > y + 34 ? 2 : 0), 0, 0, Math.PI * 2); ctx.fill();
}
const stage = mount(desk, (ctx, w, h) => {
  let busy = false;
  if (!drag) {
    if (target != null) { pos += (target - pos) * 0.25; if (Math.abs(target - pos) < 0.004) { pos = target; target = null; } busy = true; }
    else if (Math.abs(vel) > 0.02) { pos = clamp(pos + vel, 0, N - 1); vel *= 0.9; if (pos === 0 || pos === N - 1) vel = 0; busy = true; }
    else { const r = Math.round(pos); vel = 0; if (Math.abs(r - pos) > 0.004) { pos += (r - pos) * (reducedMotion() ? 1 : 0.25); busy = true; } else pos = r; }
  }
  const whole = Math.floor(pos + 1e-6), f = pos - whole;
  if (whole !== lastWhole) { navigator.vibrate?.(4); lastWhole = whole; thumb.setAttribute('aria-valuenow', whole + 1); }
  const cw = cards[0].offsetWidth, ch = cards[0].offsetHeight, x = Math.round((w - cw - 40) / 2) + 8, y = 26;
  ctx.fillStyle = '#3b2f2a'; ctx.fillRect(0, 0, w, h);
  // Cards already over lie face down on the left; the ones still to come show their edges under the stack.
  for (let i = 0; i < whole; i++) { ctx.fillStyle = i % 2 ? '#e6dccb' : '#efe6d6'; ctx.fillRect(x - 3 - (whole - i) * 1.5, y + 2, 3, ch - 2); }
  for (let i = N - 1; i > whole; i--) { const d = Math.min(i - whole, 10) * 2; ctx.fillStyle = (i % 2) ? '#e8dfcf' : '#f3ebdd'; ctx.fillRect(x + d, y + d, cw, ch); }
  const drawn = new Set();
  // The card under the one turning.
  const under = Math.min(N - 1, whole + (f > 0 ? 1 : 0));
  const cardFace = (i, flat) => {
    ctx.fillStyle = '#fbf6ec'; ctx.fillRect(x, y, cw, ch);
    if (flat) { put(ctx, cards[i], x, y, cw, ch); drawn.add(cards[i]); }
    corner(ctx, x + cw - 72, y + ch - 52, i);
  };
  if (f > 0.001) {
    // The card under the turning one is drawn but not live until the stack settles on it.
    ctx.fillStyle = '#fbf6ec'; ctx.fillRect(x, y, cw, ch);
    put(ctx, cards[under], x, y, cw, ch); drawn.add(cards[under]); inert(cards[under], true);
    corner(ctx, x + cw - 72, y + ch - 52, under);
    // The turning card, about its left edge, until it's edge on; then it joins the pile on the left. (Turning
    // it on past edge on put its back off the canvas, since the stack fills most of the width on a phone.)
    const c = Math.cos(f * Math.PI / 2);
    ctx.save(); ctx.translate(x, y); ctx.scale(c, 1);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetX = 6 * Math.sign(c);
    if (c > 0) { ctx.fillStyle = '#fbf6ec'; ctx.fillRect(0, 0, cw, ch); ctx.shadowColor = 'transparent'; put(ctx, cards[whole], 0, 0, cw, ch); drawn.add(cards[whole]); inert(cards[whole], true); corner(ctx, cw - 72, ch - 52, whole); }
    else { ctx.fillStyle = '#e9dfcc'; ctx.fillRect(0, 0, cw, ch); ctx.shadowColor = 'transparent'; ctx.strokeStyle = 'rgba(120,100,80,0.25)'; for (let l = 30; l < ch; l += 22) { ctx.beginPath(); ctx.moveTo(10, l); ctx.lineTo(cw - 10, l); ctx.stroke(); } }
    ctx.fillStyle = `rgba(0,0,0,${(0.25 * (1 - Math.abs(c))).toFixed(3)})`; ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  } else {
    cardFace(whole, true); inert(cards[whole], false);
  }
  // The thumb strip, with a mark at the stack's place.
  put(ctx, thumb, x + cw + 14, y, thumb.offsetWidth, ch); drawn.add(thumb);
  ctx.fillStyle = '#f59e0b'; ctx.fillRect(x + cw + 14, y + (pos / (N - 1)) * (ch - 6), thumb.offsetWidth, 6);
  for (const el of cards) if (!drawn.has(el)) { if (!parked.has(el)) { park(desk, el); parked.add(el); inert(el, true); } } else parked.delete(el);
  const label = `Card ${whole + 1} of ${N}: ${RECIPES[whole][0]}`;
  if (!busy && !drag && $('rf-where').textContent !== label) $('rf-where').textContent = label;
  return busy || !!drag;
});
// #endregion paint

// #region fields
desk.addEventListener('input', () => stage.request());
desk.addEventListener('change', (e) => {
  const card = e.target.closest('.rf-card');
  if (e.target.type === 'checkbox') say.value = `${card.querySelector('h2').textContent}: ${e.target.checked ? 'made it' : 'not made yet'}.`;
  if (e.target.type === 'radio') say.value = `${card.querySelector('h2').textContent}: ${e.target.value} stars.`;
  stage.request();
});
// #endregion fields

if (stage.plain) $('rf-status').textContent = 'Without the API the cards are plain forms one after another.';
window.__riffle = { get pos() { return pos; }, cards, thumb, N };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<form id="fc" drawable style="width:200px;height:90px;background:#fff"><input id="fi" style="width:180px;margin:10px"></form>';
const tests = [
  { name: 'A card squeezed to 40% about its left edge takes a press on its squeezed field', expect: 'pass', why: 'Draw the card with scale(0.4, 1) and hit test the field at its squeezed place',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 110), el = f.cv.querySelector('#fc'), i = f.cv.querySelector('#fi');
      await frame(); await paintWith(f.cv, () => { const c = f.ctx; c.reset(); c.translate(10, 10); c.scale(0.4, 1); c.drawElementImage(el, 0, 0, 200, 90); });
      await frame(); el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 10 + (i.offsetLeft + 90) * 0.4, r.top + 10 + i.offsetTop + i.offsetHeight / 2);
      return need(hit === i, `At the squeezed field: ${hit?.id || hit?.localName}.`);
    } },
  { name: 'A card that stops being drawn keeps its hit region until it is parked', expect: 'pass', why: 'Draw the card, then paint without it, hit test; then park it with updateElementGeometry() and hit test again',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 110), el = f.cv.querySelector('#fc'), i = f.cv.querySelector('#fi');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 10, 10, 200, 90); });
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); }); await frame(); el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), at = [r.left + 10 + i.offsetLeft + 30, r.top + 10 + i.offsetTop + 8], before = document.elementFromPoint(...at);
      park(f.cv, el, 1, 1); await frame(); el.toggleAttribute('data-x');
      const after = document.elementFromPoint(...at);
      return need(before === i && after !== i, `Not drawn: ${before?.id || before?.localName}. Parked: ${after?.id || after?.localName}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
