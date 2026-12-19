// canvas-input-kinds-choice.js: kinds for checkbox, switch, radio groups, range, colour and file.
// In every one of these the native control is still the thing that is tapped and focused. Most of them
// draw the control whole (draws: true), so the light-DOM input is at opacity 0 over its drawn picture.

import { mix, alpha, text, pill, ring, clamp, contrast, Spring } from './canvas-input-draw.js';
import { ownPicker, pickerCss, colourMixer } from './canvas-input-pickers.js';

const springs = new WeakMap();
const spring = (el, v, k) => { let s = springs.get(el); if (!s) { s = new Spring(v, k); springs.set(el, s); } return s; };
const focusVisible = (el) => el.matches(':focus-visible');

// #region checkbox
// A box with a tick drawn on with a line dash, and a dash for indeterminate. Works for one checkbox or a
// fieldset of them (a "select all" group sets indeterminate itself).
const checkbox = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=checkbox] input[type=checkbox] { width: 24px; height: 24px; margin: 0; flex: none; cursor: pointer; }
canvas-input[kind-now=checkbox] > label, canvas-input[kind-now=switch] > label { cursor: pointer; padding: 6px 0; }`,
  build(api) { api.parts.field.style.cssText = 'flex-direction:row;align-items:center;gap:10px;justify-content:flex-start'; },
  under(api, g) {
    const { ctx, brand } = g;
    for (const el of api.inputs) {
      if (el.type !== 'checkbox') continue;
      const r = g.rect(el); if (!r || !r.w) continue;
      const on = spring(el, el.checked ? 1 : 0, 0.3).set(el.checked || el.indeterminate ? 1 : 0);
      if (on.step()) g.again();
      const k = on.v;
      ctx.save();
      ctx.fillStyle = mix(brand.surface, brand.accent, k);
      ctx.strokeStyle = mix(brand.line, brand.accent, Math.max(k, el.matches(':hover') ? 0.5 : 0));
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, Math.min(6, brand.radius)); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      if (el.indeterminate) { ctx.globalAlpha = k; ctx.beginPath(); ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 6, cy); ctx.stroke(); }
      else if (k > 0.01) {
        ctx.setLineDash([24]); ctx.lineDashOffset = 24 * (1 - k);
        ctx.beginPath(); ctx.moveTo(cx - 6, cy + 0.5); ctx.lineTo(cx - 2, cy + 4.5); ctx.lineTo(cx + 6.5, cy - 4.5); ctx.stroke();
      }
      ctx.restore();
      ring(g, r, 6, focusVisible(el) ? 1 : 0);
      if (el.matches(':user-invalid')) { ctx.save(); ctx.strokeStyle = brand.danger; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, 7); ctx.stroke(); ctx.restore(); }
    }
  },
};
// #endregion checkbox

// #region switch
// A checkbox with role="switch": a track and a thumb that springs across and stretches while pressed.
const switch_ = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=switch] input[type=checkbox] { width: 52px; height: 30px; margin: 0; flex: none; cursor: pointer; }`,
  build(api) { api.parts.field.style.cssText = 'flex-direction:row;align-items:center;gap:12px;justify-content:flex-start'; },
  under(api, g) {
    const { ctx, brand } = g;
    const el = api.input, r = g.rect(el); if (!r || !r.w) return;
    const on = spring(el, el.checked ? 1 : 0, 0.22).set(el.checked ? 1 : 0);
    const press = spring(api, 0, 0.3).set(el.matches(':active') ? 1 : 0);
    if (on.step() | press.step()) g.again();
    ctx.save();
    ctx.fillStyle = mix(alpha(brand.ink, 0.2), brand.accent, on.v);
    pill(ctx, r); ctx.fill();
    const d = r.h - 6, stretch = press.v * 8;
    const x = r.x + 3 + on.v * (r.w - d - 6) - stretch * on.v;
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.fillStyle = '#fff'; pill(ctx, { x, y: r.y + 3, w: d + stretch, h: d }); ctx.fill();
    ctx.restore();
    ring(g, r, r.h / 2, focusVisible(el) ? 1 : 0);
  },
};
// #endregion switch

// #region segmented
// A radio group drawn as a segmented control: a track and a thumb that slides to the checked option.
// Each radio is at opacity 0 over the whole of its label, so the label is the tap target.
const SEG_CSS = (k) => `
canvas-input[kind-now=${k}] fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
canvas-input[kind-now=${k}] legend { padding: 0 0 6px; font-weight: 600; font-size: 0.95em; }
canvas-input[kind-now=${k}] label { position: relative; cursor: pointer; -webkit-tap-highlight-color: transparent; }
canvas-input[kind-now=${k}] label > input[type=radio] { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; opacity: 0; }`;
const segmented = {
  draws: true, frame: false,
  css: SEG_CSS('segmented') + `
canvas-input[kind-now=segmented] .options { display: flex; padding: 4px; }
canvas-input[kind-now=segmented] .options > label { flex: 1; text-align: center; padding: 10px 6px; font-weight: 600; font-size: 0.92em; }`,
  under(api, g) {
    const { ctx, brand } = g;
    const box = g.rect(api.host.querySelector('.options')); if (!box) return;
    const checked = api.inputs.find((el) => el.checked);
    ctx.save(); ctx.fillStyle = alpha(brand.ink, 0.07); pill(ctx, box, brand.radius); ctx.fill(); ctx.restore();
    if (!checked) return;
    const r = g.rect(checked.closest('label'));
    const sx = spring(api, r.x, 0.25).set(r.x), sw = spring(api.parts, r.w, 0.25).set(r.w);
    if (sx.step() | sw.step()) g.again();
    const thumb = { x: sx.v, y: r.y, w: sw.v, h: r.h };
    ctx.save(); ctx.shadowColor = brand.shadow; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillStyle = brand.surface; pill(ctx, thumb, Math.max(0, brand.radius - 3)); ctx.fill(); ctx.restore();
    ctx.save(); ctx.fillStyle = brand.accent; ctx.fillRect(thumb.x + 10, thumb.y + thumb.h - 3, thumb.w - 20, 2); ctx.restore();
    const f = api.inputs.find((el) => focusVisible(el));
    if (f) ring(g, g.rect(f.closest('label')), Math.max(0, brand.radius - 3));
  },
};
// #endregion segmented

// #region cards
// A radio group drawn as cards (a delivery option with its price). The checked card gets the accent
// border, a tint and a drawn tick; the card under a mouse pointer is lifted.
const cards = {
  draws: true, frame: false,
  css: SEG_CSS('cards') + `
canvas-input[kind-now=cards] .options { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
canvas-input[kind-now=cards] .options > label { display: grid; gap: 2px; padding: 12px 36px 12px 14px; min-height: 64px; }`,
  under(api, g) {
    const { ctx, brand } = g;
    for (const el of api.inputs) {
      const label = el.closest('label'); const r = g.rect(label); if (!r) continue;
      const on = spring(el, el.checked ? 1 : 0, 0.25).set(el.checked ? 1 : 0);
      const p = g.pointer;
      const hovered = p && p.type === 'mouse' && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
      const lift = spring(label, 0, 0.25).set(hovered ? 1 : 0);
      if (on.step() | lift.step()) g.again();
      const y = r.y - lift.v * 2;
      ctx.save();
      ctx.shadowColor = brand.shadow; ctx.shadowBlur = 4 + lift.v * 10 + on.v * 6; ctx.shadowOffsetY = 1 + lift.v * 3;
      ctx.fillStyle = mix(brand.surface, mix(brand.surface, brand.accent, 0.1), on.v);
      ctx.beginPath(); ctx.roundRect(r.x, y, r.w, r.h, brand.radius); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1 + on.v; ctx.strokeStyle = mix(brand.line, brand.accent, on.v); ctx.stroke();
      const cx = r.x + r.w - 18, cy = y + 18;
      ctx.lineWidth = 1.5; ctx.strokeStyle = mix(brand.line, brand.accent, on.v);
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.stroke();
      if (on.v > 0.01) {
        ctx.fillStyle = brand.accent; ctx.beginPath(); ctx.arc(cx, cy, 8 * on.v, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.setLineDash([14]); ctx.lineDashOffset = 14 * (1 - on.v);
        ctx.beginPath(); ctx.moveTo(cx - 3.5, cy); ctx.lineTo(cx - 1, cy + 2.6); ctx.lineTo(cx + 3.6, cy - 2.6); ctx.stroke();
      }
      ctx.restore();
      if (focusVisible(el)) ring(g, { ...r, y }, brand.radius);
    }
    if (api.host.matches('[invalid]')) {
      const box = g.rect(api.host.querySelector('.options'));
      ctx.save(); ctx.strokeStyle = brand.danger; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8, brand.radius + 4); ctx.stroke(); ctx.restore();
    }
  },
};
// #endregion cards

// #region stars
// A rating: five radios, each label a star. The stars up to the pointer light while hovering, the
// chosen ones are filled, and a choice throws a ring of sparks from the chosen star.
const stars = {
  draws: true, frame: false,
  css: SEG_CSS('stars') + `
canvas-input[kind-now=stars] .options { display: flex; gap: 4px; }
canvas-input[kind-now=stars] .options > label { width: 44px; height: 44px; }
canvas-input[kind-now=stars] .options > label > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }`,
  build(api) { api.on(api.host, 'change', (e) => { api.state.burst = { el: e.target, at: performance.now() }; api.animate(700); }); },
  under(api, g) {
    const { ctx, brand } = g;
    const radios = api.inputs;
    const value = radios.findIndex((el) => el.checked) + 1;
    let hover = 0;
    const p = g.pointer;
    radios.forEach((el, i) => { const r = g.rect(el.closest('label')); if (p && p.type === 'mouse' && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) hover = i + 1; });
    const shown = hover || value;
    radios.forEach((el, i) => {
      const r = g.rect(el.closest('label')); if (!r) return;
      const on = spring(el, 0, 0.25).set(i < shown ? 1 : 0);
      if (on.step()) g.again();
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = 17 * (1 + 0.12 * on.v * (hover ? 1 : 0));
      ctx.save(); ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? R * 0.45 : R; ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      ctx.closePath();
      ctx.fillStyle = mix(alpha(brand.ink, 0.12), hover && !value ? alpha(brand.accent, 0.6) : brand.accent, on.v); ctx.fill();
      ctx.restore();
      if (focusVisible(el)) ring(g, r, 10);
    });
    const b = api.state.burst;
    if (b) {
      const t = (g.now - b.at) / 600;
      const r = g.rect(b.el.closest('label'));
      if (t < 1 && r) {
        g.again();
        ctx.save(); ctx.fillStyle = brand.accent; ctx.globalAlpha = 1 - t;
        for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + 0.3; const d = 14 + 26 * t; ctx.beginPath(); ctx.arc(r.x + r.w / 2 + Math.cos(a) * d, r.y + r.h / 2 + Math.sin(a) * d, 2.5 * (1 - t) + 0.5, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }
  },
};
// #endregion stars

// #region range
// A range drawn whole: a track, the filled part, the ticks and labels of its datalist, the thumb, and a
// bubble with the value while it is focused or held. The native thumb is 16 px wide in Chromium, so the
// value p sits at x + 8 + p * (width - 16), where the native control would put it.
const fmt = (el, v) => {
  const spec = el.dataset.format || el.closest('canvas-input')?.dataset.format;
  if (!spec) return String(v) + (el.dataset.unit || '');
  if (spec === 'time') return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;   // minutes since midnight
  const [style, arg] = spec.split(':');
  try { return new Intl.NumberFormat(undefined, style === 'currency' ? { style, currency: arg, maximumFractionDigits: 0 } : style === 'unit' ? { style, unit: arg } : {}).format(v); } catch { return String(v); }
};
const pOf = (el) => clamp(((Number(el.value)) - Number(el.min || 0)) / ((Number(el.max || 100) - Number(el.min || 0)) || 1));
const range = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=range] > input[type=range] { width: 100%; height: 64px; margin: 0; cursor: pointer; }`,
  build(api) {
    const list = api.input.list;
    if (list) api.state.ticks = api.make('div', { style: 'height:14px;width:100%', 'aria-hidden': 'true' }, api.parts.below);
    const sync = () => { api.parts.aux.textContent = fmt(api.input, api.input.value); };
    api.on(api.input, 'input', sync); sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    const el = api.input, r = g.rect(el); if (!r) return;
    const p = spring(el, pOf(el), 0.35).set(pOf(el)); if (p.step()) g.again();
    // The track is drawn near the bottom of the input's box, so the value bubble has room above it
    // inside the box. The input is at opacity 0, so its own track can be anywhere in the box.
    const x0 = r.x + 8, w = r.w - 16, cy = r.y + r.h - 20;
    ctx.save();
    ctx.fillStyle = alpha(brand.ink, 0.14); pill(ctx, { x: x0, y: cy - 3, w, h: 6 }); ctx.fill();
    ctx.fillStyle = brand.accent; pill(ctx, { x: x0, y: cy - 3, w: w * p.v, h: 6 }); ctx.fill();
    const list = el.list;
    if (list) {
      const t = g.rect(api.state.ticks);
      for (const o of list.options) {
        const q = clamp((Number(o.value) - Number(el.min || 0)) / ((Number(el.max || 100) - Number(el.min || 0)) || 1));
        const x = x0 + q * w;
        ctx.fillStyle = q <= p.v ? brand.accent : alpha(brand.ink, 0.35);
        ctx.fillRect(x - 1, cy + 7, 2, 6);
        if (o.label && t) text(ctx, o.label, clamp(x, t.x + 12, t.x + t.w - 12), t.y + 7, { size: 11, color: alpha(brand.ink, 0.7), align: 'center', font: brand.font });
      }
    }
    const held = el.matches(':active') || el.matches(':focus');
    const lift = spring(api.parts, 0, 0.3).set(held ? 1 : 0); if (lift.step()) g.again();
    const tx = x0 + w * p.v;
    ctx.shadowColor = brand.shadow; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1;
    ctx.fillStyle = brand.surface; ctx.beginPath(); ctx.arc(tx, cy, 11 + lift.v * 2, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = brand.accent; ctx.lineWidth = 3; ctx.stroke();
    if (lift.v > 0.02) {
      const label = fmt(el, el.value);
      ctx.globalAlpha = lift.v;
      ctx.font = `600 13px ${brand.font}`;
      const bw = ctx.measureText(label).width + 16, by = cy - 30 - 10 * lift.v;
      ctx.fillStyle = brand.accent; pill(ctx, { x: tx - bw / 2, y: by, w: bw, h: 24 }, 8); ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx - 5, by + 23); ctx.lineTo(tx + 5, by + 23); ctx.lineTo(tx, by + 29); ctx.fill();
      text(ctx, label, tx, by + 12.5, { size: 13, weight: 600, color: '#fff', align: 'center', font: brand.font });
    }
    ctx.restore();
    if (focusVisible(el)) ring(g, { x: tx - 12, y: cy - 12, w: 24, h: 24 }, 12);
  },
};
// #endregion range

// #region range-pair
// A price filter: two range inputs over one track, the lower one kept at or below the upper one, and a
// histogram of how many results fall in each band (data-histogram="3,8,12,…"). Only the thumbs take
// pointer events, so each input is dragged by its own thumb and each keeps its own keyboard focus.
const rangePair = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=range-pair] > input[type=range] { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 44px; margin: 0; pointer-events: none; appearance: none; -webkit-appearance: none; background: none; }
canvas-input[kind-now=range-pair] > input[type=range]::-webkit-slider-thumb { pointer-events: auto; -webkit-appearance: none; appearance: none; width: 28px; height: 28px; border-radius: 50%; cursor: grab; }
canvas-input[kind-now=range-pair] > input[type=range]::-moz-range-thumb { pointer-events: auto; width: 28px; height: 28px; }`,
  build(api) {
    api.state.bars = (api.host.dataset.histogram || '').split(',').map(Number).filter((n) => !Number.isNaN(n));
    if (api.host.dataset.histogram == null || !api.state.bars.length) api.state.bars = null;
    api.parts.field.style.height = api.state.bars ? '110px' : '48px';
    const [lo, hi] = api.inputs;
    const sync = (e) => {
      if (Number(lo.value) > Number(hi.value)) { if (e?.target === lo) lo.value = hi.value; else hi.value = lo.value; }
      api.parts.aux.textContent = `${fmt(lo, lo.value)} to ${fmt(hi, hi.value)}`;
      const bars = api.state.bars;
      if (bars) {
        const n = bars.length, min = Number(lo.min || 0), max = Number(lo.max || 100);
        let count = 0;
        bars.forEach((c, i) => { const a = min + (i / n) * (max - min); if (a >= Number(lo.value) && a < Number(hi.value)) count += c; });
        api.parts.aux.textContent += `, ${count} ${api.host.dataset.noun || 'results'}`;
      }
    };
    api.on(api.host, 'input', sync); sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    const [lo, hi] = api.inputs;
    const r = g.rect(lo); if (!r) return;
    const a = spring(lo, pOf(lo), 0.35).set(pOf(lo)), b = spring(hi, pOf(hi), 0.35).set(pOf(hi));
    if (a.step() | b.step()) g.again();
    const x0 = r.x + 14, w = r.w - 28, cy = r.y + r.h / 2;
    const bars = api.state.bars;
    if (bars) {
      const peak = Math.max(...bars), bw = w / bars.length, top = g.rect(api.parts.field).y + 4, hgt = r.y - top - 4;
      bars.forEach((c, i) => {
        const mid = (i + 0.5) / bars.length, inside = mid >= a.v && mid <= b.v;
        ctx.fillStyle = inside ? alpha(brand.accent, 0.75) : alpha(brand.ink, 0.15);
        const bh = Math.max(2, (c / peak) * hgt);
        ctx.beginPath(); ctx.roundRect(x0 + i * bw + 1, top + hgt - bh, bw - 2, bh, [3, 3, 0, 0]); ctx.fill();
      });
    }
    ctx.fillStyle = alpha(brand.ink, 0.14); pill(ctx, { x: x0, y: cy - 3, w, h: 6 }); ctx.fill();
    ctx.fillStyle = brand.accent; ctx.fillRect(x0 + w * a.v, cy - 3, w * (b.v - a.v), 6);
    for (const [el, s] of [[lo, a], [hi, b]]) {
      const tx = x0 + w * s.v;
      ctx.save(); ctx.shadowColor = brand.shadow; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1;
      ctx.fillStyle = brand.surface; ctx.beginPath(); ctx.arc(tx, cy, el.matches(':active') ? 14 : 12, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.strokeStyle = brand.accent; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
      if (focusVisible(el)) ring(g, { x: tx - 13, y: cy - 13, w: 26, h: 26 }, 13);
    }
  },
};
// #endregion range-pair

// #region color
// The native colour input keeps its own system picker. Around it: swatches (data-swatches="#hex,…") as
// real buttons drawn as dots, a line of sample text in the chosen colour, and its WCAG contrast ratio
// against the brand's surface colour, with AA and AAA marked.
const color = {
  css: `canvas-input[kind-now=color] > input[type=color] { width: 64px; height: 40px; border: 0; padding: 0; margin: 3px 6px; background: none; cursor: pointer; }` + pickerCss('color', 'color'),
  build(api) {
    const { input, parts, make } = api;
    parts.field.style.cssText = 'flex-direction:row;align-items:center';
    const sample = make('span', { class: 'sample', style: 'flex:1;padding:0 10px;font-weight:600' }, parts.field);
    const ratio = make('span', { class: 'ratio small', style: 'padding:3px 8px' }, parts.below);
    const sw = (input.dataset.swatches || '').split(',').map((s) => s.trim()).filter(Boolean);
    const row = make('div', { role: 'group', 'aria-label': 'Swatches', style: 'display:flex;gap:6px;flex-wrap:wrap' }, parts.below);
    api.state.sw = sw.map((c) => make('button', { class: 'icon swatch', 'aria-label': c, 'data-c': c, style: 'width:34px;height:34px;background:transparent;border:0', onclick: () => api.setValue(input, c) }, row));
    api.state.ratio = ratio;
    // The system colour dialog is replaced by three sliders the canvas draws.
    const picker = ownPicker(api, 'Mix a colour');
    if (picker) api.state.mixer = colourMixer(api, picker);
    const sync = () => {
      const c = input.value, bg = api.host._brand?.surface || '#ffffff';
      sample.textContent = 'Sample text';
      sample.style.color = c;
      const k = contrast(c, bg);
      api.state.k = k;
      ratio.textContent = `${k.toFixed(2)}:1 on the surface colour, ${k >= 7 ? 'passes AAA' : k >= 4.5 ? 'passes AA' : k >= 3 ? 'large text only' : 'fails'}`;
      for (const b of api.state.sw) b.setAttribute('aria-pressed', String(b.dataset.c.toLowerCase() === c.toLowerCase()));
      api.parts.aux.textContent = c;
      api.request();
    };
    api.on(input, 'input', sync); sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    const k = api.state.k;
    const r = g.rect(api.state.ratio);
    if (r) { ctx.fillStyle = alpha(k >= 4.5 ? brand.ok : k >= 3 ? brand.warn : brand.danger, 0.16); pill(ctx, r, 6); ctx.fill(); }
    api.state.mixer?.(api, g);
    for (const b of api.state.sw) {
      const s = g.rect(b); if (!s) continue;
      const on = b.getAttribute('aria-pressed') === 'true';
      ctx.save();
      ctx.fillStyle = b.dataset.c; ctx.beginPath(); ctx.arc(s.x + s.w / 2, s.y + s.h / 2, on ? 11 : 13, 0, Math.PI * 2); ctx.fill();
      if (on) { ctx.strokeStyle = b.dataset.c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x + s.w / 2, s.y + s.h / 2, 15.5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
  },
};
// #endregion color

// #region file
// A drop zone. The file input is stretched over the whole zone at opacity 0, so a tap opens the system
// chooser and a dropped file goes into the input by the browser's own handling. The canvas draws the
// dashed edge, marching while a file is dragged over. Chosen images get real <img> thumbnails.
// The browser does not check `accept` for a dropped file, so the kind does, with data-max-size in MB.
function accepts(file, accept) {
  if (!accept) return true;
  return accept.split(',').map((s) => s.trim().toLowerCase()).some((a) =>
    a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? file.type.startsWith(a.slice(0, -1)) : file.type === a);
}
const file = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=file] > input[type=file] { position: absolute; inset: 0; width: 100%; height: 100%; cursor: pointer; }`,
  build(api) {
    const { input, parts, make } = api;
    parts.field.style.minHeight = '120px';
    make('span', { class: 'zone', 'aria-hidden': 'true', style: 'text-align:center;pointer-events:none;padding:44px 16px 12px;font-weight:600', text: input.multiple ? 'Drop files here or tap to choose' : 'Drop a file here or tap to choose' }, parts.field);
    const list = make('div', { role: 'list', 'aria-label': 'Chosen files', style: 'display:flex;flex-wrap:wrap;gap:10px' }, parts.below);
    let urls = [];
    const on = (t, fn) => api.on(input, t, fn);
    on('dragenter', () => { api.state.drag = true; api.animate(60000); });
    on('dragleave', () => { api.state.drag = false; api.request(); });
    on('drop', () => { api.state.drag = false; api.state.dropped = performance.now(); api.animate(600); });
    const sync = () => {
      for (const u of urls) URL.revokeObjectURL(u);
      urls = [];
      const files = [...(input.files || [])];
      const max = Number(input.dataset.maxSize || 0) * 1024 * 1024;
      const bad = files.find((f) => !accepts(f, input.accept)) || (max && files.find((f) => f.size > max));
      api.setMessage(!bad ? '' : !accepts(bad, input.accept) ? `${bad.name} is not one of: ${input.accept}.` : `${bad.name} is ${(bad.size / 1048576).toFixed(1)} MB, more than ${input.dataset.maxSize} MB.`);
      list.replaceChildren(...files.map((f) => {
        const fig = make('figure', { class: 'file', role: 'listitem' });
        if (f.type.startsWith('image/')) { const u = URL.createObjectURL(f); urls.push(u); make('img', { class: 'thumb', src: u, alt: '', onload: () => api.request() }, fig); }
        else make('span', { class: 'thumb', 'data-ext': (f.name.split('.').pop() || '').slice(0, 4).toUpperCase(), style: 'display:block;width:64px;height:64px' }, fig);
        make('figcaption', { text: `${f.name} (${f.size < 1024 ? f.size + ' B' : f.size < 1048576 ? (f.size / 1024).toFixed(0) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB'})` }, fig);
        return fig;
      }));
      api.parts.aux.textContent = files.length ? `${files.length} file${files.length === 1 ? '' : 's'}` : '';
    };
    on('change', sync);
    api.reset = () => sync();
    sync();
  },
  reset(api) { api.reset?.(); },
  under(api, g) {
    const { ctx, brand } = g;
    const r = g.rect(api.parts.field); if (!r) return;
    const drag = !!api.state.drag;
    const k = spring(api, 0, 0.25).set(drag ? 1 : 0); if (k.step()) g.again();
    ctx.save();
    ctx.fillStyle = mix(alpha(brand.accent, 0.04), alpha(brand.accent, 0.16), k.v);
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, brand.radius); ctx.fill();
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = drag ? -g.t * 40 : 0;
    ctx.strokeStyle = g.bad > 0.5 ? brand.danger : mix(brand.line, brand.accent, Math.max(k.v, g.focus)); ctx.lineWidth = 1.5 + k.v;
    ctx.stroke();
    // An arrow into a tray, rising while a file is over the zone.
    const cx = r.x + r.w / 2, cy = r.y + 30 - k.v * 6;
    ctx.setLineDash([]); ctx.strokeStyle = brand.accent; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy + 8); ctx.lineTo(cx, cy - 8); ctx.moveTo(cx - 6, cy - 2); ctx.lineTo(cx, cy - 8); ctx.lineTo(cx + 6, cy - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 12, r.y + 36); ctx.lineTo(cx - 12, r.y + 42); ctx.lineTo(cx + 12, r.y + 42); ctx.lineTo(cx + 12, r.y + 36); ctx.stroke();
    ctx.restore();
    if (focusVisible(api.input)) ring(g, r, brand.radius);
    for (const s of api.parts.below.querySelectorAll('span.thumb')) {
      const b = g.rect(s); if (!b) continue;
      ctx.fillStyle = alpha(brand.accent, 0.12); ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 8); ctx.fill();
      text(ctx, s.dataset.ext || 'FILE', b.x + b.w / 2, b.y + b.h / 2, { size: 13, weight: 700, color: brand.accent, align: 'center', font: brand.font });
    }
  },
};
// #endregion file

export const kinds = { checkbox, switch: switch_, segmented, radio: segmented, cards, stars, range, 'range-pair': rangePair, color, file };
