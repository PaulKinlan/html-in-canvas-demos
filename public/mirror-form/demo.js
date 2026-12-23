// Operate a form through its reflection. One booking form is drawn four times: itself, its reflection in a
// wall mirror, a magnified copy under a loupe you can move, and a small map in the corner. Every copy is live.
// An element has one hit region (its last draw), so the region is moved to the copy under the pointer before
// the press lands.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('mf-stage'), form = $('mf-form'), say = $('mf-say'), status = $('mf-status');

// #region views
// Each view is a matrix from the form's own coordinates to the canvas, plus a shape that says where the view
// takes presses. The mirror is the form flipped left to right. The loupe magnifies the part of the form under
// its centre. The map is the form at a third of its size.
let lens = { x: 200, y: 110, r: 64, zoom: 2.1 };
function views(w, h) {
  const fw = form.offsetWidth, fh = form.offsetHeight, ox = Math.round((w - fw) / 2), oy = 16;
  const original = new DOMMatrix().translate(ox, oy);
  const ms = Math.min(0.82, (w - 60) / fw), my = oy + fh + 54;
  const mirror = new DOMMatrix().translate(w / 2 + (fw * ms) / 2, my).scale(-ms, ms);
  const mapS = 0.3, map = new DOMMatrix().translate(14, h - fh * mapS - 14).scale(mapS);
  // The loupe shows the original around (lens.x, lens.y), zoomed about that point.
  const loupe = new DOMMatrix().translate(lens.x, lens.y).scale(lens.zoom).translate(-lens.x, -lens.y).multiply(original);
  const box = (m) => { const a = m.transformPoint(new DOMPoint(0, 0)), b = m.transformPoint(new DOMPoint(fw, fh)); return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) }; };
  return {
    original: { m: original, takes: (x, y) => inBox(box(original), x, y) },
    mirror: { m: mirror, takes: (x, y) => inBox(box(mirror), x, y), frame: box(mirror) },
    map: { m: map, takes: (x, y) => inBox(box(map), x, y), frame: box(map) },
    loupe: { m: loupe, takes: (x, y) => Math.hypot(x - lens.x, y - lens.y) < lens.r - 6 },
  };
}
const inBox = (b, x, y) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
const ORDER = ['loupe', 'mirror', 'map', 'original'];      // which view wins where they overlap
// #endregion views

// #region owner
// The loupe has to stay on top in the picture, so the views are always drawn in the same order. The view that
// should take presses gets one more, invisible draw after all of them, which puts the hit region there.
let owner = 'original';
function viewAt(x, y) { const v = views(stageEl.clientWidth, stageEl.clientHeight); return ORDER.find((k) => v[k].takes(x, y)) ?? null; }
function claim(view) {
  if (!view || view === owner) return;
  owner = view;
  const ctx = stageEl.getContext('2d'), k = stageEl.width / stageEl.clientWidth, v = views(stageEl.clientWidth, stageEl.clientHeight)[view];
  ctx.save(); ctx.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]).multiply(v.m)); hitOnly(ctx, form, 0, 0); ctx.restore();
  form.toggleAttribute('data-hit');
  stage.request();
}
const local = (e) => { const r = stageEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
stageEl.addEventListener('pointerdown', (e) => claim(viewAt(...local(e))), { capture: true });
stageEl.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) claim(viewAt(...local(e))); });
// #endregion owner

// #region paint
const stage = mount(stageEl, (ctx, w, h) => {
  const v = views(w, h), fw = form.offsetWidth, fh = form.offsetHeight;
  ctx.fillStyle = '#e9e4dc'; ctx.fillRect(0, 0, w, h);
  // Wall and the mirror's frame and glass.
  const f = v.mirror.frame, pad = 12;
  ctx.fillStyle = '#6b4f2e'; ctx.beginPath(); ctx.roundRect(f.x0 - pad, f.y0 - pad, f.x1 - f.x0 + pad * 2, f.y1 - f.y0 + pad * 2, 14); ctx.fill();
  const glass = ctx.createLinearGradient(f.x0, f.y0, f.x1, f.y1); glass.addColorStop(0, '#cfd8dc'); glass.addColorStop(1, '#9eacb3');
  ctx.fillStyle = glass; ctx.fillRect(f.x0 - 2, f.y0 - 2, f.x1 - f.x0 + 4, f.y1 - f.y0 + 4);
  const draw = (name, alpha = 1) => { ctx.save(); ctx.globalAlpha = alpha; ctx.setTransform(ctx.getTransform().multiply(v[name].m)); put(ctx, form, 0, 0, fw, fh); ctx.restore(); };
  // The original, with a soft shadow.
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4; ctx.fillStyle = '#fff';
  const o = v.original.m.transformPoint(new DOMPoint(0, 0)); ctx.fillRect(o.x, o.y, fw, fh); ctx.restore();
  draw('original');
  // The reflection: a little darker and bluer than the room, with a streak of glare across it.
  ctx.save(); ctx.beginPath(); ctx.rect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0); ctx.clip();
  draw('mirror', 0.92);
  ctx.fillStyle = 'rgba(40,70,90,0.12)'; ctx.fillRect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0);
  const glare = ctx.createLinearGradient(f.x0, f.y0, f.x1, f.y1);
  glare.addColorStop(0.25, 'rgba(255,255,255,0)'); glare.addColorStop(0.32, 'rgba(255,255,255,0.35)'); glare.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.fillStyle = glare; ctx.fillRect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0);
  ctx.restore();
  // The map in the corner, with the loupe's area marked on it.
  const m = v.map.frame;
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(m.x0 - 4, m.y0 - 4, m.x1 - m.x0 + 8, m.y1 - m.y0 + 8);
  draw('map');
  const inv = v.original.m.inverse(), lc = inv.transformPoint(new DOMPoint(lens.x, lens.y)), lr = lens.r / lens.zoom;
  const mc = v.map.m.transformPoint(lc);
  ctx.strokeStyle = '#d9482b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(mc.x, mc.y, lr * 0.3, 0, Math.PI * 2); ctx.stroke();
  // The loupe: the original zoomed, clipped to a circle, under a glass rim.
  ctx.save(); ctx.beginPath(); ctx.arc(lens.x, lens.y, lens.r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#e9e4dc'; ctx.fillRect(lens.x - lens.r, lens.y - lens.r, lens.r * 2, lens.r * 2);
  draw('loupe');
  const sheen = ctx.createRadialGradient(lens.x - lens.r * 0.4, lens.y - lens.r * 0.4, 2, lens.x, lens.y, lens.r);
  sheen.addColorStop(0, 'rgba(255,255,255,0.35)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(20,30,40,0.25)');
  ctx.fillStyle = sheen; ctx.fillRect(lens.x - lens.r, lens.y - lens.r, lens.r * 2, lens.r * 2);
  ctx.restore();
  ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(lens.x, lens.y, lens.r + 4, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#8a8a8a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(lens.x, lens.y, lens.r + 1, 0, Math.PI * 2); ctx.stroke();
  // Place the hit region last, in the owner's view, without drawing anything.
  ctx.save(); ctx.setTransform(ctx.getTransform().multiply(v[owner].m)); hitOnly(ctx, form, 0, 0, fw, fh); ctx.restore();
  // Label the view that has it.
  ctx.fillStyle = '#5c544a'; ctx.font = '11px ui-monospace, Menlo, monospace'; ctx.textAlign = 'right';
  ctx.fillText(`pressing: ${owner}`, w - 12, h - 12);
  return false;
});
// #endregion paint

// #region lens
// The loupe's rim is a handle: drag it to move the loupe. Presses inside the glass go to the form.
let move = null;
stageEl.addEventListener('pointerdown', (e) => {
  const [x, y] = local(e), d = Math.hypot(x - lens.x, y - lens.y);
  if (d < lens.r - 6 || d > lens.r + 16) return;
  e.preventDefault(); e.stopPropagation();
  move = { id: e.pointerId, dx: lens.x - x, dy: lens.y - y }; stageEl.setPointerCapture(e.pointerId);
});
stageEl.addEventListener('pointermove', (e) => {
  if (!move || e.pointerId !== move.id) return;
  const [x, y] = local(e);
  lens.x = clamp(x + move.dx, lens.r, stageEl.clientWidth - lens.r); lens.y = clamp(y + move.dy, lens.r, stageEl.clientHeight - lens.r);
  if (owner === 'loupe') { owner = ''; claim('loupe'); }
  stage.request();
});
stageEl.addEventListener('pointerup', () => { move = null; });
stageEl.addEventListener('pointercancel', () => { move = null; });
// The canvas has touch-action: pan-y so the page scrolls over it. A finger that starts on the rim, or on the
// slider in a copy, cancels its touchstart so the drag isn't taken for a scroll.
stageEl.addEventListener('touchstart', (e) => {
  const r = stageEl.getBoundingClientRect(), t = e.touches[0], x = t.clientX - r.left, y = t.clientY - r.top, d = Math.hypot(x - lens.x, y - lens.y);
  if ((d >= lens.r - 6 && d <= lens.r + 16) || onSlider(x, y)) e.preventDefault();
}, { passive: false });
// #endregion lens

// #region slider
// A press that moves the hit region to another copy already belongs to the canvas, so the slider under it
// never starts a drag. In the copies the page moves the slider itself: the pointer is mapped back through the
// copy's matrix into the form, and its x along the slider gives the value. In the mirror that runs backwards.
const range = $('mf-length');
function sliderBox() { let x = 0, y = 0, el = range; while (el && el !== form) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; } return { x, y, w: range.offsetWidth, h: range.offsetHeight }; }
function onSlider(x, y) {
  const view = viewAt(x, y); if (!view || view === 'original') return null;
  const p = views(stageEl.clientWidth, stageEl.clientHeight)[view].m.inverse().transformPoint(new DOMPoint(x, y)), b = sliderBox();
  return p.x >= b.x - 6 && p.x <= b.x + b.w + 6 && p.y >= b.y - 8 && p.y <= b.y + b.h + 8 ? { view, p, b } : null;
}
function slideTo(view, x, y) {
  const p = views(stageEl.clientWidth, stageEl.clientHeight)[view].m.inverse().transformPoint(new DOMPoint(x, y)), b = sliderBox();
  const min = +range.min, max = +range.max, step = +range.step || 1, v = min + Math.round((clamp((p.x - b.x) / b.w, 0, 1) * (max - min)) / step) * step;
  if (String(v) !== range.value) { range.value = v; range.dispatchEvent(new Event('input', { bubbles: true })); range.dispatchEvent(new Event('change', { bubbles: true })); }
}
let slide = null;
stageEl.addEventListener('pointerdown', (e) => {
  const [x, y] = local(e), hit = onSlider(x, y); if (!hit) return;
  e.preventDefault(); e.stopPropagation();
  slide = { id: e.pointerId, view: hit.view }; stageEl.setPointerCapture(e.pointerId); slideTo(slide.view, x, y);
}, { capture: true });
stageEl.addEventListener('pointermove', (e) => { if (slide && e.pointerId === slide.id) slideTo(slide.view, ...local(e)); });
const endSlide = (e) => { if (slide && e.pointerId === slide.id) slide = null; };
stageEl.addEventListener('pointerup', endSlide);
stageEl.addEventListener('pointercancel', endSlide);
// #endregion slider

// #region form
form.addEventListener('input', () => { stage.request(); describe(); });
form.addEventListener('change', () => { stage.request(); describe(); });
form.addEventListener('submit', (e) => { e.preventDefault(); say.value = `Booked through the ${owner}: ${describe(true)}.`; });
function describe(quiet) {
  const d = new FormData(form), text = `${d.get('name') || 'no name'}, length ${d.get('length')}, ${['wash', 'beard'].filter((k) => d.get(k)).join(' and ') || 'nothing extra'}`;
  if (!quiet) say.value = `Changed through the ${owner}: ${text}.`;
  return text;
}
$('mf-length').addEventListener('input', (e) => { $('mf-length-out').value = e.target.value; });
// #endregion form

if (stage.plain) status.textContent = 'Without the API there is one form and no reflections.';
window.__mirror = { views, get owner() { return owner; }, claim, lens, form };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const FIX = '<div id="ff" drawable style="width:160px;padding:8px;background:#fff;font:14px system-ui"><label><input id="fc" type="checkbox"> Wash</label><input id="fi" style="width:60px;margin-left:8px"></div>';
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const pointOf = (cv, m, el, root) => { const r = cv.getBoundingClientRect(), p = m.transformPoint(new DOMPoint(el.offsetLeft - root.offsetLeft + el.offsetWidth / 2, el.offsetTop - root.offsetTop + el.offsetHeight / 2)); return [r.left + p.x, r.top + p.y]; };
async function drawn(m, clip) {
  const f = fixtureCanvas(testStage(), FIX, 220, 120), r = f.cv.querySelector('#ff');
  await frame(); await paintWith(f.cv, () => { f.ctx.reset(); if (clip) { f.ctx.beginPath(); clip(f.ctx); f.ctx.clip(); } f.ctx.setTransform(m); f.ctx.drawElementImage(r, 0, 0, r.offsetWidth, r.offsetHeight); });
  await frame(); r.toggleAttribute('data-x');
  return { f, r, c: f.cv.querySelector('#fc'), i: f.cv.querySelector('#fi') };
}
const tests = [
  { name: 'A checkbox in a mirrored copy (scale -1, 1) takes the press at its drawn place', expect: 'pass', why: 'Draw the form flipped left to right and hit test the checkbox where it appears',
    run: async () => {
      const m = new DOMMatrix().translate(200, 10).scale(-1, 1), { f, r, c } = await drawn(m);
      const hit = document.elementFromPoint(...pointOf(f.cv, m, c, r));
      return need(hit === c, `Hit in the mirror: ${name(hit)}.`);
    } },
  { name: 'A text field in a copy magnified 2.1 times takes the press', expect: 'pass', why: 'Draw the form zoomed about a point and hit test the field',
    run: async () => {
      const m = new DOMMatrix().translate(60, 40).scale(2.1).translate(-60, -40).translate(10, 10), { f, r, i } = await drawn(m);
      const hit = document.elementFromPoint(...pointOf(f.cv, m, i, r));
      return need(hit === i, `Hit in the magnified copy: ${name(hit)}.`);
    } },
  { name: 'A clip around the draw does not clip the hit region', expect: 'pass', why: 'Draw the form inside a small circular clip and hit test the field, which is outside the circle',
    run: async () => {
      const m = new DOMMatrix().translate(10, 10), { f, r, i } = await drawn(m, (ctx) => ctx.arc(30, 30, 20, 0, Math.PI * 2));
      const hit = document.elementFromPoint(...pointOf(f.cv, m, i, r));
      return need(hit === i, `Hit outside the clip: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
