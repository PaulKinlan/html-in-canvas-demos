// A tabletop for two. A phone or tablet lies flat between two people. One shared packing list is drawn twice,
// the right way up for each of them, and each has their own controls. An element has one hit region, at its
// last draw, so the list's region is moved to whichever side a finger comes down on before the tap resolves.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const table = $('tt-table'), list = $('tt-list'), ul = $('tt-items'), say = $('tt-say'), status = $('tt-status');
const sides = { a: $('tt-a'), b: $('tt-b') };

// #region sides
// Each half of the table has its own frame. Side a sits at the bottom edge reading upwards as normal; side b
// sits at the top edge, so its half is the same layout turned 180° about the table's centre.
function frameOf(side, w, h) {
  const m = new DOMMatrix();
  return side === 'a' ? m.translate(0, h / 2) : m.translate(w, h / 2).rotate(180);
}
// Where the list and the side's own controls go inside a half, in that half's own coordinates.
function layout(w, h) {
  const x = Math.round((w - list.offsetWidth) / 2);
  return { list: { x, y: 14 }, own: { x: Math.round((w - sides.a.offsetWidth) / 2), y: 14 + list.offsetHeight + 10 } };
}
const sideAt = (y) => (y > table.clientHeight / 2 ? 'a' : 'b');
// #endregion sides

// #region owner
// The list is drawn last in the owner's half, so its hit region is there. A finger coming down on the other
// half takes ownership at once: a draw with no alpha moves the region before the tap's click is resolved.
let owner = 'a';
function claim(side) {
  if (side === owner) return;
  owner = side;
  const ctx = table.getContext('2d'), w = table.clientWidth, h = table.clientHeight, L = layout(w, h), k = table.width / w;
  ctx.save(); ctx.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]).multiply(frameOf(side, w, h)));
  hitOnly(ctx, list, L.list.x, L.list.y, list.offsetWidth, list.offsetHeight);
  ctx.restore();
  list.toggleAttribute('data-hit');                    // clear Chromium's remembered hit-test answer
  stage.request();
}
// Two fingers down at once make no clicks at all (the browser reads them as a gesture), so each finger's tap
// is also tracked here. A finger that shared the screen with another presses its control itself on lifting.
const fingers = new Map();
table.addEventListener('pointerdown', (e) => {
  claim(sideAt(e.clientY - table.getBoundingClientRect().top));
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, el: document.elementFromPoint(e.clientX, e.clientY), shared: fingers.size > 0 });
  for (const f of fingers.values()) if (fingers.size > 1) f.shared = true;
}, { capture: true });
table.addEventListener('pointerup', (e) => {
  const f = fingers.get(e.pointerId); fingers.delete(e.pointerId);
  if (!f || !f.shared || Math.hypot(e.clientX - f.x, e.clientY - f.y) > 10) return;
  const target = f.el?.closest('input[type=checkbox], button');
  if (target && table.contains(target)) target.click();
}, { capture: true });
table.addEventListener('pointercancel', (e) => fingers.delete(e.pointerId), { capture: true });
table.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') claim(sideAt(e.clientY - table.getBoundingClientRect().top)); });
// #endregion owner

// #region slips
// A new item flies across the table as a paper slip from the input it was typed in, to its place in both
// copies of the list. The slip for the far copy turns over as it crosses the middle.
let slips = [];
function launch(side, text, li) {
  const w = table.clientWidth, h = table.clientHeight, L = layout(w, h), inp = sides[side].querySelector('input[type=text]');
  const from = frameOf(side, w, h).transformPoint(new DOMPoint(L.own.x + inp.offsetLeft + 20, L.own.y + inp.offsetTop + inp.offsetHeight / 2));
  for (const s of ['a', 'b']) {
    const to = frameOf(s, w, h).transformPoint(new DOMPoint(L.list.x + li.offsetLeft + 30, L.list.y + li.offsetTop + li.offsetHeight / 2));
    slips.push({ text, from, to, rot0: side === 'a' ? 0 : Math.PI, rot1: s === 'a' ? 0 : Math.PI, t: performance.now() + (s === side ? 0 : 90) });
  }
  li.style.opacity = '0';
  setTimeout(() => { li.style.opacity = ''; stage.request(); }, reducedMotion() ? 0 : 760);
}
// #endregion slips

// #region paint
const grain = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d'); g.fillStyle = '#8c5a33'; g.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 46; i++) {
    g.strokeStyle = `rgba(${50 + (i % 4) * 15},28,12,${0.07 + (i % 3) * 0.05})`; g.lineWidth = 1 + (i % 3);
    const x = (i * 29) % 128; g.beginPath(); for (let y = 0; y <= 512; y += 16) g.lineTo(x + Math.sin(y / 60 + i) * 5, y); g.stroke();
  }
  return c;
})();
const stage = mount(table, (ctx, w, h, now) => {
  ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, w, h);
  const L = layout(w, h);
  // Two placemats and a seam down the middle of the table.
  for (const s of ['b', 'a']) {
    ctx.save(); ctx.setTransform(ctx.getTransform().multiply(frameOf(s, w, h)));
    ctx.fillStyle = s === 'a' ? 'rgba(244,236,220,0.16)' : 'rgba(220,236,244,0.16)';
    ctx.beginPath(); ctx.roundRect(8, 6, w - 16, h / 2 - 12, 14); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '700 11px ui-monospace, Menlo, monospace';
    // The label runs up the left margin of the half, where nothing else is drawn.
    ctx.save(); ctx.translate(Math.max(14, (w - list.offsetWidth) / 2 - 10), h / 2 - 14); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'bottom';
    ctx.fillText(s === 'a' ? 'YOUR SIDE' : 'THEIR SIDE', 0, 0); ctx.restore();
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(10, h / 2); ctx.lineTo(w - 10, h / 2); ctx.stroke(); ctx.setLineDash([]);
  // Each side's own controls, once each, then the list in the other half, then in the owner's half last.
  for (const s of ['a', 'b']) {
    ctx.save(); ctx.setTransform(ctx.getTransform().multiply(frameOf(s, w, h)));
    put(ctx, sides[s], L.own.x, L.own.y, sides[s].offsetWidth, sides[s].offsetHeight);
    ctx.restore();
  }
  for (const s of owner === 'a' ? ['b', 'a'] : ['a', 'b']) {
    ctx.save(); ctx.setTransform(ctx.getTransform().multiply(frameOf(s, w, h)));
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fffdf6'; ctx.beginPath(); ctx.roundRect(L.list.x, L.list.y, list.offsetWidth, list.offsetHeight, 12); ctx.fill();
    ctx.shadowColor = 'transparent';
    put(ctx, list, L.list.x, L.list.y, list.offsetWidth, list.offsetHeight);
    ctx.restore();
  }
  // Slips in flight.
  slips = slips.filter((s) => now - s.t < 760);
  for (const s of slips) {
    const k = clamp((now - s.t) / 700); if (k <= 0) continue;
    const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, lift = Math.sin(Math.PI * k);
    ctx.save(); ctx.translate(lerp(s.from.x, s.to.x, e), lerp(s.from.y, s.to.y, e)); ctx.rotate(lerp(s.rot0, s.rot1, e)); ctx.scale(1 + lift * 0.25, 1 + lift * 0.25);
    ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 6 + lift * 14; ctx.shadowOffsetY = 2 + lift * 10;
    ctx.font = '600 14px system-ui, sans-serif'; const tw = ctx.measureText(s.text).width;
    ctx.fillStyle = '#fff6c9'; ctx.fillRect(-10, -13, tw + 20, 26); ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#2c2620'; ctx.fillText(s.text, 0, 5); ctx.restore();
  }
  return slips.length > 0;
});
// #endregion paint

// #region forms
// Each side adds items with its own text field or by tapping a suggestion. The suggestions need no keyboard,
// so both people can add at the same moment; a text field needs focus, and a page has only one.
function add(side, text) {
  text = text.trim(); if (!text) return;
  // The list holds six. A new item takes the place of the oldest packed one; with nothing packed, it's refused.
  let made = '';
  if (ul.children.length >= 6) {
    const packed = [...ul.children].find((li) => li.querySelector('input').checked);
    if (!packed) { say.value = `The list holds six. Tick something as packed to make room for “${text}”.`; return; }
    made = ` Took packed “${packed.querySelector('span').textContent}” off to make room.`; packed.remove();
  }
  const li = document.createElement('li');
  li.innerHTML = '<label><input type="checkbox"> <span></span></label><small></small>';
  li.querySelector('span').textContent = text; li.querySelector('small').textContent = side === 'a' ? 'you' : 'them';
  ul.append(li);
  say.value = `${side === 'a' ? 'You' : 'They'} added “${text}”.${made}`;
  requestAnimationFrame(() => launch(side, text, li));
  stage.request();
}
for (const [side, form] of Object.entries(sides)) {
  form.addEventListener('submit', (e) => { e.preventDefault(); const inp = form.querySelector('input[type=text]'); add(side, inp.value); inp.value = ''; });
  form.addEventListener('click', (e) => { const chip = e.target.closest('[data-chip]'); if (chip) add(side, chip.dataset.chip); });
  form.addEventListener('focusin', () => { say.value = `${side === 'a' ? 'Your' : 'Their'} text field has the focus. The other side's can't have it at the same time.`; });
}
ul.addEventListener('change', (e) => { const s = e.target.closest('li').querySelector('span').textContent; say.value = `${owner === 'a' ? 'You' : 'They'} ${e.target.checked ? 'packed' : 'unpacked'} “${s}”.`; stage.request(); });
table.addEventListener('input', () => stage.request());
// #endregion forms

if (stage.plain) status.textContent = 'Without the API the list and both sets of controls are shown once each, as plain HTML.';
window.__table = { get owner() { return owner; }, claim, frameOf, layout, list, sides, table };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const FIX = '<div id="fl" drawable style="width:120px;padding:6px;background:#fff;font:14px system-ui"><label><input id="fx" type="checkbox"> Torch</label></div><div id="fo" drawable style="width:120px;padding:6px;background:#eef"><input id="fi" style="width:100px"></div>';
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const centre = (cv, m, el, inEl) => { const r = cv.getBoundingClientRect(), p = m.transformPoint(new DOMPoint(el.offsetLeft - inEl.offsetLeft + el.offsetWidth / 2, el.offsetTop - inEl.offsetTop + el.offsetHeight / 2)); return [r.left + p.x, r.top + p.y]; };
const tests = [
  { name: 'One element drawn twice has its hit region only at the last draw', expect: 'pass', why: 'Draw the list at the top turned 180°, then at the bottom upright; hit test the checkbox in each copy',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 200, 200), l = f.cv.querySelector('#fl'), x = f.cv.querySelector('#fx');
      const top = new DOMMatrix().translate(170, 70).rotate(180), bottom = new DOMMatrix().translate(30, 130);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); for (const m of [top, bottom]) { f.ctx.setTransform(m); f.ctx.drawElementImage(l, 0, 0, l.offsetWidth, l.offsetHeight); } });
      await frame(); l.toggleAttribute('data-x');
      const a = document.elementFromPoint(...centre(f.cv, bottom, x, l)), b = document.elementFromPoint(...centre(f.cv, top, x, l));
      return need(a === x && b !== x, `Last (bottom) copy: ${name(a)}. First (top) copy: ${name(b)}.`);
    } },
  { name: 'A draw with no alpha outside the paint event moves the region to the other copy', expect: 'pass', why: 'After the two draws, draw the list again at the top with globalAlpha 0 and hit test both copies',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 200, 200), l = f.cv.querySelector('#fl'), x = f.cv.querySelector('#fx');
      const top = new DOMMatrix().translate(170, 70).rotate(180), bottom = new DOMMatrix().translate(30, 130);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); for (const m of [top, bottom]) { f.ctx.setTransform(m); f.ctx.drawElementImage(l, 0, 0, l.offsetWidth, l.offsetHeight); } });
      await frame();
      f.ctx.save(); f.ctx.setTransform(top); f.ctx.globalAlpha = 0; f.ctx.drawElementImage(l, 0, 0, l.offsetWidth, l.offsetHeight); f.ctx.restore();
      l.toggleAttribute('data-x');
      const b = document.elementFromPoint(...centre(f.cv, top, x, l)), a = document.elementFromPoint(...centre(f.cv, bottom, x, l));
      return need(b === x && a !== x, `Top copy now: ${name(b)}. Bottom copy now: ${name(a)}.`);
    } },
  { name: 'A text field drawn upside down takes the press at its drawn place', expect: 'pass', why: 'Draw the other side\'s input turned 180° and hit test it',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 200, 200), o = f.cv.querySelector('#fo'), i = f.cv.querySelector('#fi');
      const m = new DOMMatrix().translate(170, 90).rotate(180);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(o, 0, 0, o.offsetWidth, o.offsetHeight); });
      await frame(); o.toggleAttribute('data-x');
      const hit = document.elementFromPoint(...centre(f.cv, m, i, o));
      return need(hit === i, `Hit: ${name(hit)}.`);
    } },
  { name: 'Two people can\'t type at once: focusing one side\'s field takes focus from the other', expect: 'pass', why: 'Focus input 1, then input 2, and check which is focused',
    run: async () => {
      const st = testStage(), a = document.createElement('input'), b = document.createElement('input'); st.append(a, b);
      a.focus({ preventScroll: true }); b.focus({ preventScroll: true });
      const r = [document.activeElement === a, document.activeElement === b]; b.blur();
      return need(!r[0] && r[1], `First field focused: ${r[0]}. Second: ${r[1]}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
