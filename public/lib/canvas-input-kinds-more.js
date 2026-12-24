// canvas-input-kinds-more.js: three more controls that HTML has no element for, each on a native input.
//
//   duration   type=number  a length of time in minutes, set with an hours wheel and a minutes wheel
//   signature  type=file    a pad to sign on; the drawing is put in the file input as a PNG
//   seats      radios       a seat map: one radio a seat, a disabled radio is a taken seat
//
// The input is what the form submits, what the label names and what validation checks.

import { mix, alpha, text, pill, ring, clamp, Spring } from './canvas-input-draw.js';
import { drums, paintPicker } from './canvas-input-pickers-wheel.js';

const springs = new WeakMap();
const spring = (el, v, k) => { let s = springs.get(el); if (!s) { s = new Spring(v, k); springs.set(el, s); } return s; };
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* a pointer made by script has no id to capture */ } };
const fire = (el, ...types) => { for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true })); };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// #region duration
// A time of day has an input type and a length of time doesn't, so "1 h 30 min" is usually two selects
// or a text field with a parser. Here the value is a number input holding minutes, which min, max and
// step already describe, and two wheels under it set the hours and the minutes. Typing a number of
// minutes still works, and the wheels roll to match.
const words = (m) => { const h = Math.floor(m / 60), r = m % 60; return [h ? `${h} h` : '', r || !h ? `${r} min` : ''].filter(Boolean).join(' '); };
const duration = {
  css: `canvas-input[kind-now=duration] > input { text-align: center; font-variant-numeric: tabular-nums; -moz-appearance: textfield; }
canvas-input[kind-now=duration] > input::-webkit-inner-spin-button { display: none; }`,
  build(api) {
    const { input, parts, make } = api;
    input.setAttribute('inputmode', 'numeric');
    const step = Math.max(1, Number(input.step) || 5), max = input.max === '' ? 12 * 60 : Number(input.max), min = Number(input.min) || 0;
    const syncs = [];
    const panel = make('div', { class: 'drawn-only', role: 'group', 'aria-label': 'Hours and minutes', style: 'display:grid;width:100%;max-width:300px;margin:0 auto' }, parts.below);
    const now = () => clamp(Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : min, min, max);
    drums(api, { panel, add: (f) => syncs.push(f), open: true }, {
      rows: 3,
      cols() {
        const h = Math.floor(now() / 60), hours = [], minutes = [];
        for (let i = 0; i <= Math.floor(max / 60); i++) hours.push({ v: i, t: `${i} h`, say: `${i} hours`, off: i * 60 + 59 < min });
        for (let m = 0; m < 60; m += step) minutes.push({ v: m, t: `${String(m).padStart(2, '0')} min`, say: `${m} minutes`, off: h * 60 + m > max || h * 60 + m < min });
        return [{ label: 'Hours', items: hours }, { label: 'Minutes', items: minutes }];
      },
      get: () => { const m = now(); return [Math.floor(m / 60), Math.round((m % 60) / step) * step % 60]; },
      put: ([h, m]) => api.setValue(input, String(clamp(h * 60 + m, min, max))),
    });
    const sync = () => { api.parts.aux.textContent = Number.isFinite(input.valueAsNumber) ? words(input.valueAsNumber) : ''; for (const f of syncs) f(); };
    api.on(input, 'input', sync); queueMicrotask(sync);
  },
  over(api, g) { paintPicker(api, g); },
};
// #endregion duration

// #region signature
// A pad to sign on. Each stroke is kept as points. When a stroke ends the strokes are drawn again on a
// plain canvas of their own, that canvas is turned into a PNG, and the PNG is put in the file input
// through a DataTransfer, so the form uploads signature.png as if it had been chosen from disk. The
// file input takes no pointer, so the file chooser never opens. A required pad is invalid until signed.
const PAD = 150;
const stroke = (ctx, pts, w, h) => {
  if (pts.length < 2) { ctx.beginPath(); ctx.arc(pts[0][0] * w, pts[0][1] * h, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.beginPath(); ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
  for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i][0] * w, pts[i][1] * h, (pts[i][0] + pts[i + 1][0]) / 2 * w, (pts[i][1] + pts[i + 1][1]) / 2 * h);
  ctx.lineTo(pts.at(-1)[0] * w, pts.at(-1)[1] * h); ctx.stroke();
};
const signature = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=signature] > input[type=file] { width: 100%; height: ${PAD}px; margin: 0; pointer-events: none; }`,
  build(api) {
    const { input, parts, make } = api, field = parts.field;
    field.style.touchAction = 'none'; field.style.cursor = 'crosshair';
    const s = api.state.sig = { strokes: [], now: null, length: 0 };
    const clear = make('button', { text: 'Clear', hidden: true, onclick: () => { s.strokes = []; s.length = 0; input.value = ''; api.setMessage(''); fire(input, 'input', 'change'); update(); } }, parts.below);
    const update = () => { clear.hidden = !s.strokes.length; api.parts.aux.textContent = s.strokes.length ? `${s.strokes.length} ${s.strokes.length === 1 ? 'stroke' : 'strokes'}` : ''; api.request(); };
    // #region signature-file
    const save = async () => {
      const r = field.getBoundingClientRect(), w = 600, h = Math.round((600 * r.height) / r.width);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.strokeStyle = ctx.fillStyle = '#111827'; ctx.lineWidth = 2.4 * (w / r.width); ctx.lineCap = ctx.lineJoin = 'round';
      for (const pts of s.strokes) stroke(ctx, pts, w, h);
      const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
      c.width = c.height = 0;
      if (!blob || !s.strokes.length) return;
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'signature.png', { type: 'image/png' }));
      input.files = dt.files;
      api.setMessage(s.length < 60 ? 'That is too short to be a signature. Sign again, or add to it.' : '');
      fire(input, 'input', 'change');
    };
    // #endregion signature-file
    const at = (e) => { const r = field.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height), r.width, r.height]; };
    api.on(field, 'pointerdown', (e) => { if (e.button || input.disabled || api.host.plain) return; capture(field, e); const [x, y] = at(e); s.now = [[x, y]]; s.strokes.push(s.now); update(); });
    api.on(field, 'pointermove', (e) => {
      if (!s.now) return;
      const [x, y, w, h] = at(e), last = s.now.at(-1), d = Math.hypot((x - last[0]) * w, (y - last[1]) * h);
      if (d < 1.5) return;
      s.length += d; s.now.push([x, y]); api.request();
    });
    const up = () => { if (!s.now) return; s.now = null; save(); update(); };
    api.on(field, 'pointerup', up); api.on(field, 'pointercancel', up);
  },
  reset(api) { const s = api.state.sig; s.strokes = []; s.length = 0; api.parts.aux.textContent = ''; api.parts.below.querySelector('button').hidden = true; },
  under(api, g) {
    const { ctx, brand } = g, el = api.input, s = api.state.sig;
    const r = g.rect(el); if (!r) return;
    ctx.save();
    ctx.fillStyle = brand.surface; ctx.strokeStyle = g.state.shown ? brand.danger : brand.line; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(r.x + 0.75, r.y + 0.75, r.w - 1.5, r.h - 1.5, Math.min(brand.radius, 14)); ctx.fill(); ctx.stroke();
    const base = r.y + r.h * 0.74;
    ctx.setLineDash([5, 5]); ctx.strokeStyle = alpha(brand.ink, 0.35); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(r.x + 18, base); ctx.lineTo(r.x + r.w - 18, base); ctx.stroke(); ctx.setLineDash([]);
    text(ctx, '×', r.x + 26, base - 12, { size: 18, color: alpha(brand.ink, 0.5), align: 'center', font: brand.font });
    if (!s.strokes.length) text(ctx, 'Sign here', r.x + r.w / 2, base - 14, { size: 14, color: alpha(brand.ink, 0.45), align: 'center', font: brand.font });
    ctx.translate(r.x, r.y);
    ctx.strokeStyle = ctx.fillStyle = brand.ink; ctx.lineWidth = 2.4; ctx.lineCap = ctx.lineJoin = 'round';
    for (const pts of s.strokes) stroke(ctx, pts, r.w, r.h);
    ctx.restore();
  },
};
// #endregion signature

// #region seats
// A seat map from a radio group. Each radio is a seat and its value is the seat's name. A disabled
// radio is a taken seat. data-cols on the wrapper is the number of seats across, and data-aisle the
// column the aisle comes after. Arrow keys move through the free seats as they do in any radio group.
const seats = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=seats] fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
canvas-input[kind-now=seats] legend { padding: 0 0 8px; font-weight: 600; font-size: 0.95em; }
canvas-input[kind-now=seats] .options { display: grid; grid-template-columns: repeat(var(--seat-cols, 4), 42px); gap: 8px 6px; justify-content: center; }
canvas-input[kind-now=seats] .options > label { position: relative; width: 42px; height: 44px; cursor: pointer; -webkit-tap-highlight-color: transparent; font-size: 0; }
canvas-input[kind-now=seats] .options > label > input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
canvas-input[kind-now=seats] .options > label:has(:disabled), canvas-input[kind-now=seats] .options > label > input:disabled { cursor: not-allowed; }`,
  build(api) {
    const { host, parts, make } = api;
    const cols = Number(host.dataset.cols) || 4, aisle = Number(host.dataset.aisle) || 0;
    const box = host.querySelector('.options');
    box.style.setProperty('--seat-cols', String(cols));
    // The aisle: the seats on each side of it are moved 9 px away from it.
    if (aisle) [...box.children].forEach((label, i) => { label.style.left = `${i % cols < aisle ? -9 : 9}px`; });
    api.state.key = make('div', { class: 'drawn-only', 'aria-hidden': 'true', style: 'width:100%;height:24px' }, parts.below);
    const sync = () => { const on = api.inputs.find((el) => el.checked); api.parts.aux.textContent = on ? `Seat ${on.value}` : ''; };
    api.on(host, 'change', (e) => { api.state.pop = { el: e.target, at: performance.now() }; sync(); api.animate(500); });
    sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    const seat = (x, y, w, h, fill, line, lw = 1.5) => {
      ctx.fillStyle = fill; ctx.strokeStyle = line; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.roundRect(x + 3, y + 1, w - 6, h * 0.68, [9, 9, 4, 4]); ctx.fill(); ctx.stroke();   // the back
      ctx.beginPath(); ctx.roundRect(x + 0.75, y + h * 0.58, w - 1.5, h * 0.4, 6); ctx.fill(); ctx.stroke();   // the cushion and arms
    };
    for (const el of api.inputs) {
      if (el.type !== 'radio') continue;
      const r = g.rect(el.closest('label')); if (!r || !r.w) continue;
      const on = spring(el, el.checked ? 1 : 0, 0.3).set(el.checked ? 1 : 0); if (on.step()) g.again();
      const pop = api.state.pop && api.state.pop.el === el ? (g.now - api.state.pop.at) / 400 : 2;
      if (pop < 1) g.again();
      const lift = pop < 1 && !reduced.matches ? Math.sin(pop * Math.PI) * 4 : 0;
      ctx.save();
      if (el.disabled) {
        seat(r.x, r.y, r.w, r.h, alpha(brand.ink, 0.16), alpha(brand.ink, 0.18));
        ctx.strokeStyle = alpha(brand.ink, 0.4); ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(r.x + 15, r.y + 9); ctx.lineTo(r.x + r.w - 15, r.y + 21); ctx.moveTo(r.x + r.w - 15, r.y + 9); ctx.lineTo(r.x + 15, r.y + 21); ctx.stroke();
      } else {
        const hover = el.matches(':hover') ? 0.5 : 0;
        seat(r.x, r.y - lift, r.w, r.h, mix(brand.surface, brand.accent, on.v), mix(brand.line, brand.accent, Math.max(on.v, hover)));
        text(ctx, el.value, r.x + r.w / 2, r.y - lift + r.h * 0.34, { size: 11, weight: 600, color: mix(alpha(brand.ink, 0.75), '#ffffff', on.v), align: 'center', font: brand.font });
      }
      ctx.restore();
      if (el.matches(':focus-visible')) ring(g, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, 10);
    }
    // The key under the map.
    const k = g.rect(api.state.key);
    if (k && k.w) {
      const items = [['Free', brand.surface, brand.line], ['Taken', alpha(brand.ink, 0.16), alpha(brand.ink, 0.18)], ['Yours', brand.accent, brand.accent]];
      ctx.font = `500 12px ${brand.font}`;
      const widths = items.map(([t]) => 22 + ctx.measureText(t).width + 16), total = widths.reduce((a, b) => a + b, 0);
      let x = k.x + (k.w - total) / 2 + 8;
      items.forEach(([t, fill, line], i) => {
        ctx.fillStyle = fill; ctx.strokeStyle = line; ctx.lineWidth = 1.5; pill(ctx, { x, y: k.y + 5, w: 16, h: 14 }, 4); ctx.fill(); ctx.stroke();
        text(ctx, t, x + 22, k.y + 12.5, { size: 12, color: alpha(brand.ink, 0.75), font: brand.font });
        x += widths[i];
      });
    }
  },
};
// #endregion seats

export const kinds = { duration, signature, seats };
