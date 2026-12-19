// canvas-input-pickers.js: pickers of the component's own for date, week, month, time and colour inputs,
// so a tap never opens the system dialog. The native input stays where it is and keeps the value, the
// form, min, max, step and validation. Each picker is a panel of real buttons (or range inputs) in the
// wrapper's layout, drawn by the same canvas, and it writes the input's value the way typing would.
//
// The system picker is switched off three ways while the wrapper is drawn: the input takes no pointer
// (the field around it takes the tap and opens the panel), a click that reaches it another way is
// cancelled, and the keys that open a picker open the panel. data-picker="native" on the input keeps the
// system picker. With no canvas (the plain fallback) the input is as the browser made it.

import { pill } from './canvas-input-draw.js';

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const weekStart = (d) => { const s = new Date(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return s; };
/** The ISO week a date is in, as an input type=week value. */
export function isoWeek(d) {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3 - ((d.getDay() + 6) % 7));   // the Thursday of that week
  const jan4 = new Date(t.getFullYear(), 0, 4);
  const n = 1 + Math.round(((t - jan4) / DAY - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return `${t.getFullYear()}-W${pad(n)}`;
}

const CELL = 'min-width:0;width:100%;min-height:40px;padding:0;border:1px solid transparent;border-radius:10px;background:transparent;font-variant-numeric:tabular-nums';
const press = (b, on) => b.setAttribute('aria-pressed', String(!!on));

// #region own-picker
/** The page CSS a kind with its own picker needs. */
export const pickerCss = (kind, type) => `
canvas-input[kind-now=${kind}][own-picker] > input[type=${type}] { pointer-events: none; }
canvas-input[kind-now=${kind}][own-picker] > input::-webkit-calendar-picker-indicator { display: none; }`;

/**
 * A panel under the field, closed at first, and a button in the field that opens it.
 * Returns { panel, add(sync), close() } or null when the input asks for the system picker.
 */
export function ownPicker(api, label) {
  const { input, host, parts, make } = api;
  if (input.dataset.picker === 'native') return null;
  host.setAttribute('own-picker', '');
  const syncs = [];
  const panel = make('div', { role: 'group', 'aria-label': label, style: 'display:none;width:100%;gap:8px;padding:2px 0 4px' }, parts.below);
  const button = make('button', { class: 'icon', 'aria-label': label, 'aria-expanded': 'false', text: '▾' }, parts.after);
  const isOpen = () => panel.style.display !== 'none';
  const set = (open) => {
    panel.style.display = open ? 'grid' : 'none';
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? '▴' : '▾';
    if (open) for (const f of syncs) f();
    api.request();
  };
  button.addEventListener('click', () => set(!isOpen()));
  // The input takes no pointer, so a tap on the field lands on the box around it.
  api.on(parts.field, 'click', (e) => { if (!host.plain && e.composedPath()[0] !== input) set(!isOpen()); });
  // A click that still reaches the input (a screen reader's activate, a label) must not open the dialog.
  api.on(input, 'click', (e) => { if (!host.plain) { e.preventDefault(); set(true); } });
  api.on(input, 'keydown', (e) => {
    if (host.plain) return;
    if (e.key === ' ' || e.key === 'F4' || (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) { e.preventDefault(); set(!isOpen()); }
    if (e.key === 'Escape' && isOpen()) { e.preventDefault(); set(false); }
  });
  api.on(input, 'input', () => { if (isOpen()) for (const f of syncs) f(); });
  if (input.dataset.picker === 'open') queueMicrotask(() => set(true));
  return { panel, add: (f) => syncs.push(f), close: () => { if (input.dataset.picker !== 'open') set(false); }, get open() { return isOpen(); } };
}
// #endregion own-picker

// #region calendar
/**
 * A month of day buttons. get() is the chosen day as YYYY-MM-DD ('' for none), put(day) writes one.
 * week: true marks the whole ISO week of the chosen day. limits() gives [min, max] as dates or null.
 */
export function calendar(api, picker, { get, put, limits = () => [null, null], week = false, keepOpen = false }) {
  const { make } = api;
  let view = null;
  const head = make('div', { style: 'display:flex;align-items:center;gap:6px' }, picker.panel);
  const move = (n) => () => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); draw(); };
  make('button', { class: 'icon', 'aria-label': 'Previous month', text: '‹', onclick: move(-1) }, head);
  const title = make('span', { 'aria-live': 'polite', style: 'flex:1;text-align:center;font-weight:600' }, head);
  make('button', { class: 'icon', 'aria-label': 'Next month', text: '›', onclick: move(1) }, head);
  const grid = make('div', { style: 'display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px;width:100%' }, picker.panel);
  for (let i = 0; i < 7; i++) make('span', { 'aria-hidden': 'true', style: 'text-align:center;font-size:11px;font-weight:600;opacity:0.65', text: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }) }, grid);
  const cells = Array.from({ length: 42 }, () => make('button', { style: CELL, onclick: (e) => { put(e.currentTarget.dataset.d); if (!keepOpen) picker.close(); } }, grid));
  function draw() {
    const chosen = parseDate(get());
    const first = new Date(view.getFullYear(), view.getMonth(), 1), start = weekStart(first);
    const [lo, hi] = limits();
    const wk = week && chosen ? isoWeek(chosen) : null;
    title.textContent = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const rows = Math.ceil((((first.getDay() + 6) % 7) + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    cells.forEach((b, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const inMonth = d.getMonth() === first.getMonth();
      b.dataset.d = iso(d);
      b.textContent = String(d.getDate());
      b.setAttribute('aria-label', d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      b.disabled = Boolean((lo && d < lo) || (hi && d > hi));
      b.style.display = i >= rows * 7 ? 'none' : '';
      b.style.opacity = b.disabled ? '0.28' : inMonth ? '1' : '0.5';
      b.style.textDecoration = b.disabled ? 'line-through' : '';
      b.style.fontWeight = +d === +today() ? '800' : '';
      b.style.borderColor = +d === +today() ? 'currentColor' : 'transparent';
      press(b, week ? wk && isoWeek(d) === wk : chosen && +d === +chosen);
    });
    api.request();
  }
  picker.add(() => { const d = parseDate(get()) || today(); view = new Date(d.getFullYear(), d.getMonth(), 1); draw(); });
}
// #endregion calendar

// #region months
/** Twelve month buttons and a year. get() is YYYY-MM or ''. */
export function monthGrid(api, picker, { get, put, limits = () => ['', ''] }) {
  const { make } = api;
  let year = today().getFullYear();
  const head = make('div', { style: 'display:flex;align-items:center;gap:6px' }, picker.panel);
  make('button', { class: 'icon', 'aria-label': 'Previous year', text: '‹', onclick: () => { year--; draw(); } }, head);
  const title = make('span', { 'aria-live': 'polite', style: 'flex:1;text-align:center;font-weight:600' }, head);
  make('button', { class: 'icon', 'aria-label': 'Next year', text: '›', onclick: () => { year++; draw(); } }, head);
  const grid = make('div', { style: 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;width:100%' }, picker.panel);
  const cells = Array.from({ length: 12 }, (_, i) => make('button', { style: CELL, text: new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' }), onclick: () => { put(`${year}-${pad(i + 1)}`); picker.close(); } }, grid));
  function draw() {
    const [lo, hi] = limits();
    title.textContent = String(year);
    cells.forEach((b, i) => {
      const v = `${year}-${pad(i + 1)}`;
      b.setAttribute('aria-label', new Date(year, i, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
      b.disabled = Boolean((lo && v < lo) || (hi && v > hi));
      b.style.opacity = b.disabled ? '0.28' : '1';
      press(b, v === get());
    });
    api.request();
  }
  picker.add(() => { year = Number((get() || '').slice(0, 4)) || today().getFullYear(); draw(); });
}
// #endregion months

// #region time-grid
/** Hour buttons and minute buttons. get() is HH:MM or ''. The minutes follow the input's step. */
export function timeGrid(api, picker, { get, put, limits = () => ['', ''] }) {
  const { make, input } = api;
  const stepSeconds = Number(input.step) || 0;
  const every = stepSeconds >= 300 && stepSeconds < 3600 && 3600 % stepSeconds === 0 ? stepSeconds / 60 : stepSeconds >= 3600 ? 60 : 5;
  const label = (t) => make('span', { 'aria-hidden': 'true', style: 'font-size:11px;font-weight:600;opacity:0.65;text-transform:uppercase;letter-spacing:0.04em', text: t }, picker.panel);
  label('Hour');
  const hg = make('div', { role: 'group', 'aria-label': 'Hour', style: 'display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:2px;width:100%' }, picker.panel);
  const now = () => { const [h, m] = (get() || '').split(':'); return { h: h ?? '', m: m ?? '' }; };
  const hours = Array.from({ length: 24 }, (_, i) => make('button', { style: CELL, text: pad(i), 'aria-label': `${i} o'clock`, onclick: () => put(`${pad(i)}:${now().m || '00'}`) }, hg));
  let minutes = [];
  if (every < 60) {
    label('Minute');
    const mg = make('div', { role: 'group', 'aria-label': 'Minute', style: 'display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:2px;width:100%' }, picker.panel);
    minutes = Array.from({ length: 60 / every }, (_, i) => make('button', { style: CELL, text: pad(i * every), 'aria-label': `${i * every} minutes past`, onclick: () => put(`${now().h || '09'}:${pad(i * every)}`) }, mg));
  }
  picker.add(() => {
    const { h, m } = now(), [lo, hi] = limits();
    hours.forEach((b, i) => {
      b.disabled = Boolean((lo && `${pad(i)}:59` < lo) || (hi && `${pad(i)}:00` > hi));
      b.style.opacity = b.disabled ? '0.28' : i < 7 || i >= 19 ? '0.7' : '1';
      press(b, h !== '' && +h === i);
    });
    minutes.forEach((b, i) => {
      const v = `${h || '09'}:${pad(i * every)}`;
      b.disabled = Boolean((lo && v < lo) || (hi && v > hi));
      b.style.opacity = b.disabled ? '0.28' : '1';
      press(b, m !== '' && +m === i * every);
    });
    api.request();
  });
}
// #endregion time-grid

// #region colour
export function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, Math.round(l * 100)];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}
export function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
/**
 * Three range inputs (hue, saturation, lightness) at opacity 0 over tracks the canvas draws.
 * Returns draw(api, g) for the kind's over().
 */
export function colourMixer(api, picker) {
  const { make, input } = api;
  let hsl = hexToHsl(input.value || '#000000');
  const rows = [['Hue', 360], ['Saturation', 100], ['Lightness', 100]].map(([name, max], i) => {
    const row = make('label', { style: 'display:grid;grid-template-columns:5.5em 1fr;align-items:center;gap:8px;font-size:0.85em' }, picker.panel);
    make('span', { text: name }, row);
    const range = make('input', { type: 'range', min: '0', max: String(max), step: '1', style: 'width:100%;height:38px;margin:0;opacity:0;cursor:pointer' }, row);
    range.addEventListener('input', () => { hsl[i] = Number(range.value); api.setValue(input, hslToHex(...hsl)); });
    return range;
  });
  picker.add(() => {
    // Grey has no hue and black no saturation, so the sliders keep theirs unless the colour came from elsewhere.
    if (hslToHex(...hsl) !== (input.value || '').toLowerCase()) hsl = hexToHsl(input.value || '#000000');
    rows.forEach((r, i) => { r.value = String(hsl[i]); });
    api.request();
  });
  return (api, g) => {
    if (!picker.open) return;
    const { ctx, brand } = g, [h, s, l] = hsl;
    rows.forEach((range, i) => {
      const r = g.rect(range); if (!r || !r.w) return;
      const track = { x: r.x, y: r.y + r.h / 2 - 8, w: r.w, h: 16 };
      const grad = ctx.createLinearGradient(track.x + 8, 0, track.x + track.w - 8, 0);
      const stops = i === 0 ? [0, 60, 120, 180, 240, 300, 360].map((x) => `hsl(${x} ${s}% ${l}%)`) : i === 1 ? [`hsl(${h} 0% ${l}%)`, `hsl(${h} 100% ${l}%)`] : ['#000', `hsl(${h} ${s}% 50%)`, '#fff'];
      stops.forEach((c, n) => grad.addColorStop(n / (stops.length - 1), c));
      ctx.save();
      ctx.fillStyle = grad; pill(ctx, track, 8); ctx.fill();
      ctx.strokeStyle = brand.line; ctx.lineWidth = 1; ctx.stroke();
      const x = track.x + 10 + (track.w - 20) * (hsl[i] / Number(range.max));
      const focus = range.matches(':focus-visible');
      ctx.beginPath(); ctx.arc(x, r.y + r.h / 2, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1; ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.beginPath(); ctx.arc(x, r.y + r.h / 2, 7.5, 0, Math.PI * 2); ctx.fillStyle = hslToHex(h, s, l); ctx.fill();
      if (focus) { ctx.beginPath(); ctx.arc(x, r.y + r.h / 2, 14, 0, Math.PI * 2); ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.restore();
    });
  };
}
// #endregion colour
