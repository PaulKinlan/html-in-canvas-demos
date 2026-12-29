import { banner, runTests, testStage } from '/shared/support.js';
import { mount, hitOnly, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const chart = $('chart'), form = $('form'), pain = $('pain'), painOut = $('pain-out'), said = $('said'), sent = $('sent');

// #region regions
// Each part of the body: a radio in a label, and a box in a 200 by 440 figure. "Right" is the patient's
// right, which is on your left, as on a clinic chart. Smaller parts are listed last so they're drawn last
// and win a press where their boxes overlap a bigger one.
const PARTS = [
  ['chest', 'Chest', 55, 88, 90, 72], ['stomach', 'Stomach', 60, 160, 80, 65],
  ['r-arm', 'Right arm', 22, 92, 33, 138], ['l-arm', 'Left arm', 145, 92, 33, 138],
  ['r-thigh', 'Right thigh', 60, 225, 39, 90], ['l-thigh', 'Left thigh', 101, 225, 39, 90],
  ['head', 'Head', 70, 6, 60, 64], ['neck', 'Neck', 86, 70, 28, 18],
  ['r-hand', 'Right hand', 12, 230, 38, 44], ['l-hand', 'Left hand', 150, 230, 38, 44],
  ['r-knee', 'Right knee', 62, 315, 36, 36], ['l-knee', 'Left knee', 102, 315, 36, 36],
  ['r-foot', 'Right lower leg and foot', 60, 351, 38, 85], ['l-foot', 'Left lower leg and foot', 102, 351, 38, 85],
];
const labels = new Map();
for (const [id, name] of PARTS) {
  const label = document.createElement('label');
  label.className = 'part'; label.setAttribute('drawable', ''); label.dataset.part = id;
  label.innerHTML = `<input type="radio" name="where" value="${id}"${id === 'chest' ? ' required' : ''}><span>${name}</span>`;
  chart.append(label);
  labels.set(id, label);
}
// #endregion regions

// #region figure
// The figure is canvas drawing, in figure units. The parts' boxes are where the labels go.
function figurePath() {
  const p = new Path2D();
  p.moveTo(130, 38); p.arc(100, 38, 30, 0, Math.PI * 2);
  p.roundRect(88, 62, 24, 30, 6);
  p.roundRect(56, 86, 88, 142, [30, 30, 22, 22]);
  p.roundRect(28, 92, 26, 140, 13); p.roundRect(146, 92, 26, 140, 13);
  p.moveTo(47, 252); p.ellipse(31, 252, 16, 22, 0, 0, Math.PI * 2); p.moveTo(185, 252); p.ellipse(169, 252, 16, 22, 0, 0, Math.PI * 2);
  p.roundRect(61, 214, 37, 196, 16); p.roundRect(102, 214, 37, 196, 16);
  p.roundRect(56, 404, 42, 26, 10); p.roundRect(102, 404, 42, 26, 10);
  return p;
}
const FIG = figurePath();
let fit = { s: 1, x: 0, y: 0 };
// Size each label to its part's box at the current scale. Only when the scale changes.
let sized = 0;
function size(s) {
  if (s === sized) return;
  sized = s;
  for (const [id, , , , w, h] of PARTS) { const l = labels.get(id); l.style.width = `${w * s}px`; l.style.height = `${h * s}px`; }
}
// #endregion figure

// #region paint
let t = 0, last = 0, hover = null;
const stage = mount(chart, (ctx, W, H, now) => {
  const gap = last ? now - last : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; last = now; t += dt;
  const s = Math.min((H - 50) / 440, (W - 20) / 200);
  fit = { s, x: (W - 200 * s) / 2, y: 12 };
  size(Math.round(s * 1000) / 1000);
  ctx.fillStyle = '#eef1f4'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(fit.x, fit.y); ctx.scale(s, s);
  const skin = ctx.createLinearGradient(0, 0, 200, 0);
  skin.addColorStop(0, '#cbbfb2'); skin.addColorStop(0.5, '#e6ddd3'); skin.addColorStop(1, '#c4b7a9');
  ctx.save(); ctx.shadowColor = 'rgba(40,30,20,0.25)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
  ctx.lineWidth = 3 / s; ctx.strokeStyle = '#8a7d70'; ctx.stroke(FIG);   // stroked under the fill, so only the outline shows
  ctx.fillStyle = skin; ctx.fill(FIG); ctx.restore();
  const chosen = form.elements.where.value;
  const level = +pain.value;
  if (chosen) {
    const [, , x, y, w, h] = PARTS.find((p) => p[0] === chosen);
    const beat = reducedMotion() ? 1 : 0.75 + 0.25 * Math.sin(t * (2 + level * 0.6));
    const r = Math.max(w, h) * (0.55 + level * 0.09) * beat;
    ctx.save(); ctx.clip(FIG);
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, r);
    g.addColorStop(0, `rgba(255,${230 - level * 18},${120 - level * 10},0.95)`);
    g.addColorStop(0.45, `rgba(230,${80 - level * 6},40,${0.5 + level * 0.04})`);
    g.addColorStop(1, 'rgba(200,40,40,0)');
    ctx.fillStyle = g; ctx.fillRect(x + w / 2 - r, y + h / 2 - r, r * 2, r * 2);
    ctx.restore();
  }
  // The part under the pointer, and the part with keyboard focus, are outlined.
  for (const [id, , x, y, w, h] of PARTS) {
    const l = labels.get(id), focus = l.querySelector('input').matches(':focus-visible');
    if (id === hover || focus) {
      ctx.save(); ctx.clip(FIG);
      ctx.fillStyle = focus ? 'rgba(47,111,216,0.25)' : 'rgba(0,0,0,0.08)'; ctx.fillRect(x, y, w, h);
      ctx.restore();
      if (focus) { ctx.strokeStyle = '#2f6fd8'; ctx.lineWidth = 2 / s; ctx.strokeRect(x, y, w, h); }
    }
  }
  ctx.restore();
  // Each label goes over its box with no alpha: a hit box, a focus target and a name, but no pixels.
  for (const [id, , x, y, w, h] of PARTS) hitOnly(ctx, labels.get(id), fit.x + x * s, fit.y + y * s, w * s, h * s);
  // The caption.
  ctx.fillStyle = '#2a2f36'; ctx.font = '600 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  const name = chosen ? labels.get(chosen).textContent : 'Tap where it hurts';
  ctx.fillText(chosen ? `${name}, pain ${level} of 10` : name, W / 2, H - 14);
  return !!chosen && !reducedMotion();
});
// #endregion paint

// #region form
chart.addEventListener('pointerover', (e) => { hover = e.target.closest('.part')?.dataset.part ?? null; stage.request(); });
chart.addEventListener('pointerout', () => { hover = null; stage.request(); });
form.addEventListener('change', (e) => {
  if (e.target.name === 'where') said.textContent = `${labels.get(e.target.value).textContent} chosen.`;
  stage.request();
});
pain.addEventListener('input', () => { painOut.value = pain.value; stage.request(); });
form.addEventListener('focusin', () => stage.request());
form.addEventListener('focusout', () => stage.request());
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const d = new FormData(form);
  sent.textContent = `The form would send where=${d.get('where')}, pain=${d.get('pain')}. Nothing was sent.`;
});
// The browser would focus the first radio and scroll to where it sits in the canvas's layout, which is not
// where it is drawn. So the page takes the invalid event itself: no bubble, focus without scrolling, and a
// message in the status line.
form.addEventListener('invalid', (e) => {
  if (e.target.name !== 'where') return;
  e.preventDefault();
  said.textContent = 'Choose where it hurts first: tap a part of the body, or Tab to the picture and use the arrow keys.';
  // Every radio in the group fires invalid. Focus the first one in the group, once.
  if (e.target === form.elements.where[0]) e.target.focus({ preventScroll: true });
  stage.request();
}, true);
// #endregion form

if (stage.plain) $('status').textContent = 'Without the API the parts are a plain list of radio buttons.';
window.__body = { get fit() { return fit; }, PARTS };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const sayEl = (el) => el ? `<${el.localName}${el.dataset?.p ? ' ' + el.dataset.p : ''}>` : 'nothing';
const tests = [
  { name: 'A label drawn with no alpha takes the press over the painted figure', expect: 'pass', why: 'Paint a shape, draw a label over it with globalAlpha 0, and hit test the middle',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<label data-p="a" drawable style="display:block;width:60px;height:40px"><input type="radio" name="fx" value="a">A</label><label data-p="b" drawable style="display:block;width:30px;height:20px"><input type="radio" name="fx" value="b">B</label>', 200, 120);
      const [a, b] = f.cv.querySelectorAll('label');
      await frame(); await frame();
      await new Promise((res) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.fillStyle = '#d9cfc4'; f.ctx.fillRect(10, 10, 120, 80); f.ctx.globalAlpha = 0; f.ctx.drawElementImage(a, 20, 20, 60, 40); f.ctx.drawElementImage(b, 40, 30, 30, 20); res(); }, { once: true }); f.cv.requestPaint(); });
      await frame(); a.toggleAttribute('data-x'); b.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect();
      const big = document.elementFromPoint(r.left + 25, r.top + 25)?.closest('label'), small = document.elementFromPoint(r.left + 50, r.top + 38)?.closest('label');
      return need(big === a && small === b, `Over the big box only: ${sayEl(big)}. Where the small box, drawn last, overlaps it: ${sayEl(small)}.`);
    } },
  { name: 'A required radio group is invalid until one part is chosen', expect: 'pass', why: 'Two radios with one name, one of them required; check validity before and after choosing the other',
    run: async () => {
      const fm = document.createElement('form');
      fm.innerHTML = '<input type="radio" name="w" value="a" required><input type="radio" name="w" value="b">';
      testStage().append(fm);
      const [a, b] = fm.elements; const before = fm.checkValidity(); b.checked = true;
      return need(!before && a.validity.valid && fm.checkValidity(), `Before: form valid ${before}, valueMissing ${!before}. After choosing b: the required radio is valid ${a.validity.valid}.`);
    } },
];
runTests($('tests'), supported ? tests : tests.slice(1));
