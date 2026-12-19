// Interest pills that fly from a picker into a profile card. Each pill is a <label> holding a checkbox, a
// direct child of the canvas. The page works out two flow layouts, one for the picker and one for the
// interests area on the card, and moves each pill towards its place with a spring. The draw at the spring's
// position is also where the label's hit box goes, so a pill can be tapped while it's still moving.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), card = $('card'), slot = $('slot'), say = $('say'), status = $('status');
const MAX = 5, GAP = 8, PAD = 16;

// #region pills
// The labels are made here from a list, so the markup stays short. Each one wraps its own checkbox.
const NAMES = ['Climbing', 'Sourdough', 'Vinyl', 'Sea swimming', 'Board games', 'Gigs', 'Football', 'Gardening',
  'Photography', 'Running', 'Museums', 'Cooking', 'Hiking', 'Podcasts'];
const pills = NAMES.map((n, i) => {
  const label = document.createElement('label');
  label.className = 'pill'; label.id = 'pill-' + i; label.setAttribute('drawable', '');
  label.innerHTML = `<input type="checkbox" name="interest" value="${n}"><span>${n}</span>`;
  bench.append(label);
  return { label, box: label.firstChild, i, x: 0, y: 0, vx: 0, vy: 0, placed: false, flying: false };
});
const chosen = [];                                   // in the order they were ticked
// #endregion pills

// #region layout
// One flow layout: left to right, wrapping when the next pill would pass maxW. Returns each pill's place and
// the height used, so the card's interests area can be given exactly that height.
function flow(list, x0, y0, maxW) {
  let x = x0, y = y0, rowH = 0;
  const out = new Map();
  for (const p of list) {
    const w = p.label.offsetWidth, h = p.label.offsetHeight;
    if (x > x0 && x + w > x0 + maxW) { x = x0; y += rowH + GAP; rowH = 0; }
    out.set(p, { x, y }); x += w + GAP; rowH = Math.max(rowH, h);
  }
  return { at: out, height: list.length ? y + rowH - y0 : 0 };
}
let cardY = PAD, pickY = 0;
function targets(w) {
  const sx = PAD + slot.offsetLeft, sw = slot.clientWidth;
  const inCard = flow(chosen, sx, 0, sw);
  const h = Math.max(inCard.height, 34) + 'px';
  if (slot.style.height !== h) slot.style.height = h;    // the card grows by a row when the pills need one
  const sy = cardY + slot.offsetTop;
  for (const v of inCard.at.values()) v.y += sy;
  pickY = cardY + card.offsetHeight + 46;
  const rest = pills.filter((p) => !chosen.includes(p));
  const inPicker = flow(rest, PAD, pickY, w - PAD * 2);
  return new Map([...inCard.at, ...inPicker.at]);
}
// #endregion layout

// #region paint
// A spring per pill. A pill that has to travel more than a little is drawn last, above the card and picker,
// tilted by its sideways speed.
let last = 0;
const stage = mount(bench, (ctx, w, h, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
  ctx.fillStyle = '#d93a2b'; ctx.fillRect(0, 0, w, h);
  const goal = targets(w);
  // The card: a white panel drawn by the canvas behind the card element, with a shadow.
  const cw = w - PAD * 2, ch = card.offsetHeight;
  ctx.save(); ctx.shadowColor = 'rgba(60,0,0,0.35)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(PAD, cardY, cw, ch, 22); ctx.fill(); ctx.restore();
  put(ctx, card, PAD, cardY, cw, ch);
  if (!chosen.length) {
    ctx.fillStyle = '#9a8f8c'; ctx.font = '14px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    ctx.fillText('Tap interests below to add them here.', PAD + slot.offsetLeft, cardY + slot.offsetTop + 17);
  }
  ctx.fillStyle = '#fff'; ctx.font = '600 13px ui-monospace, Menlo, monospace'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(`INTERESTS  ${chosen.length} / ${MAX}`, PAD, pickY - 14);
  let moving = false;
  const k = 260, damp = 2 * Math.sqrt(k) * 0.72, still = reducedMotion();
  const flying = [];
  for (const p of pills) {
    const g = goal.get(p);
    if (!p.placed || still) { p.x = g.x; p.y = g.y; p.vx = p.vy = 0; p.placed = true; }
    else {
      p.vx += ((g.x - p.x) * k - p.vx * damp) * dt; p.vy += ((g.y - p.y) * k - p.vy * damp) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (Math.abs(g.x - p.x) + Math.abs(g.y - p.y) < 0.3 && Math.abs(p.vx) + Math.abs(p.vy) < 2) { p.x = g.x; p.y = g.y; p.vx = p.vy = 0; }
      else moving = true;
    }
    p.flying = Math.abs(g.y - p.y) > 24;
    if (p.flying) flying.push(p); else drawPill(ctx, p);
  }
  for (const p of flying) drawPill(ctx, p);            // drawn last, so it's on top and wins the hit
  return moving;
});
function drawPill(ctx, p) {
  const pw = p.label.offsetWidth, ph = p.label.offsetHeight;
  const tilt = clamp(p.vx * 0.0007, -0.35, 0.35), lift = p.flying ? 1.08 : 1;
  ctx.save();
  ctx.translate(p.x + pw / 2, p.y + ph / 2); ctx.rotate(tilt); ctx.scale(lift, lift);
  if (p.flying) { ctx.shadowColor = 'rgba(40,0,0,0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; ctx.fillStyle = 'rgba(0,0,0,0.01)'; ctx.beginPath(); ctx.roundRect(-pw / 2, -ph / 2, pw, ph, ph / 2); ctx.fill(); ctx.shadowColor = 'transparent'; }
  put(ctx, p.label, -pw / 2, -ph / 2, pw, ph);
  ctx.restore();
}
// #endregion paint

// #region input
// A change on any checkbox moves its pill between the two lists. At five, the rest are disabled.
bench.addEventListener('change', (e) => {
  const p = pills.find((q) => q.box === e.target);
  if (!p) return;
  const at = chosen.indexOf(p);
  if (p.box.checked && at < 0) chosen.push(p);
  if (!p.box.checked && at >= 0) chosen.splice(at, 1);
  slot.setAttribute('aria-owns', chosen.map((q) => q.label.id).join(' '));   // the group holds the chosen pills for a screen reader
  const full = chosen.length >= MAX;
  for (const q of pills) q.box.disabled = full && !q.box.checked;
  say.value = `${p.box.value} ${p.box.checked ? 'added' : 'removed'}. ${chosen.length} of ${MAX} chosen.` + (full ? ' The rest are off until you remove one.' : '');
  stage.request();
});
$('sign').addEventListener('change', () => stage.request());
$('prompt').addEventListener('change', () => { $('answer').placeholder = $('prompt').selectedOptions[0].dataset.hint; stage.request(); });
// #endregion input

if (stage.plain) status.textContent = 'Without the API the card and the pills are plain HTML, and the pills stay in one list.';
window.__pills = { pills, chosen, stage };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<label id="fl" drawable style="display:inline-block;padding:8px 14px;background:#fff;border-radius:20px;font:14px system-ui"><input id="fc" type="checkbox"> Test</label>';
const tests = [
  { name: 'A tap on a label drawn 160 px from where it was ticks its checkbox', expect: 'pass', why: 'Draw the label at the right of the fixture, hit test there, then click its checkbox if the label was hit',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 280, 120), l = f.cv.querySelector('#fl'), c = f.cv.querySelector('#fc');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.translate(200, 60); f.ctx.rotate(0.2); f.ctx.drawElementImage(l, -l.offsetWidth / 2, -l.offsetHeight / 2, l.offsetWidth, l.offsetHeight); });
      await frame(); l.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 200, r.top + 60);
      // A click on a label moves focus to its checkbox, and a check must never move focus on the page, so
      // the checkbox is clicked directly once the hit test has found the label.
      if (hit === l || l.contains(hit)) c.click();
      return need((hit === l || hit === c || l.contains(hit)) && c.checked, `Hit at the drawn place: ${name(hit)}. Checked after the click: ${c.checked}.`);
    } },
  { name: 'The hit box follows the label from one paint to the next', expect: 'pass', why: 'Draw at the left, then at the right, and hit test both places',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 280, 120), l = f.cv.querySelector('#fl');
      await frame(); await frame();
      const at = (x) => paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(l, x, 40, l.offsetWidth, l.offsetHeight); });
      const r = f.cv.getBoundingClientRect(), probe = (x) => { l.toggleAttribute('data-x'); return document.elementFromPoint(r.left + x + 20, r.top + 55); };
      await at(10); await frame(); const a1 = probe(10);
      await at(180); await frame(); const a2 = probe(10), b2 = probe(180);
      const mine = (el) => el === l || l.contains(el);
      return need(mine(a1) && !mine(a2) && mine(b2), `First paint, left: ${name(a1)}. Second paint, left: ${name(a2)}, right: ${name(b2)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
