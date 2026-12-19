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

// #region day-strip
/** Seven day buttons at a time, with arrows for the week before and after. For a date that is soon. */
export function dayStrip(api, picker, { get, put, limits = () => [null, null] }) {
  const { make } = api;
  let start = today();
  const row = make('div', { style: 'display:grid;grid-template-columns:30px repeat(7,minmax(0,1fr)) 30px;gap:2px;align-items:stretch;width:100%' }, picker.panel);
  const move = (n) => () => { start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + n); draw(); };
  const prev = make('button', { class: 'icon', 'aria-label': 'Earlier days', text: '‹', style: 'width:30px;height:auto', onclick: move(-7) }, row);
  const cells = Array.from({ length: 7 }, () => make('button', { style: CELL + ';min-height:58px;display:grid;gap:0;align-content:center;line-height:1.2', onclick: (e) => put(e.currentTarget.dataset.d) }, row));
  make('button', { class: 'icon', 'aria-label': 'Later days', text: '›', style: 'width:30px;height:auto', onclick: move(7) }, row);
  const title = make('span', { 'aria-live': 'polite', style: 'font-size:0.85em;opacity:0.75' }, picker.panel);
  function draw() {
    const [lo, hi] = limits(), chosen = parseDate(get());
    prev.disabled = Boolean(lo && start <= lo);
    cells.forEach((b, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      b.dataset.d = iso(d);
      b.replaceChildren(Object.assign(document.createElement('span'), { textContent: +d === +today() ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' }), style: 'font-size:10.5px;opacity:0.75' }), Object.assign(document.createElement('b'), { textContent: String(d.getDate()), style: 'font-size:17px' }));
      b.setAttribute('aria-label', d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }));
      b.disabled = Boolean((lo && d < lo) || (hi && d > hi));
      b.style.opacity = b.disabled ? '0.28' : '1';
      press(b, chosen && +d === +chosen);
    });
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    title.textContent = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' }).formatRange(start, end);
    api.request();
  }
  let first = true;
  picker.add(() => { if (first) { first = false; const [lo] = limits(); start = parseDate(get()) || (lo && lo > today() ? lo : today()); } draw(); });
}
// #endregion day-strip

// #region birth
/** A date long ago in four presses: the decade, the year, the month, the day. No scrolling back through months. */
export function birthSteps(api, picker, { get, put, limits = () => [null, null] }) {
  const { make } = api;
  let step = 0, decade = 0, year = 0, month = 0;
  const head = make('div', { style: 'display:flex;align-items:center;gap:6px;min-height:38px' }, picker.panel);
  const back = make('button', { class: 'icon', 'aria-label': 'Back a step', text: '‹', onclick: () => { step = Math.max(0, step - 1); draw(); } }, head);
  const title = make('span', { 'aria-live': 'polite', style: 'flex:1;font-weight:600' }, head);
  const grid = make('div', { style: 'display:grid;gap:4px;width:100%' }, picker.panel);
  const cells = Array.from({ length: 31 }, (_, i) => make('button', { style: CELL, onclick: () => pick(i) }, grid));
  function pick(i) {
    if (step === 0) decade = Number(cells[i].dataset.v);
    else if (step === 1) year = decade + i;
    else if (step === 2) month = i;
    else { put(`${year}-${pad(month + 1)}-${pad(i + 1)}`); picker.close(); return; }
    step++; draw();
  }
  function draw() {
    const [lo, hi] = limits(), last = (hi || today()).getFullYear(), firstYear = lo ? lo.getFullYear() : last - 109;
    const chosen = parseDate(get());
    const name = (m) => new Date(2000, m, 1).toLocaleDateString(undefined, { month: step === 2 ? 'short' : 'long' });
    back.style.visibility = step ? 'visible' : 'hidden';
    title.textContent = ['Which decade?', `${decade}s: which year?`, `${year}: which month?`, `${name(month)} ${year}: which day?`][step];
    grid.style.gridTemplateColumns = `repeat(${[4, 5, 4, 7][step]},minmax(0,1fr))`;
    const count = step === 0 ? Math.floor(last / 10) - Math.floor(firstYear / 10) + 1 : step === 1 ? 10 : step === 2 ? 12 : new Date(year, month + 1, 0).getDate();
    cells.forEach((b, i) => {
      b.style.display = i < count ? '' : 'none';
      if (i >= count) return;
      let text, off = false, on = false;
      if (step === 0) { const d = Math.floor(last / 10) * 10 - (count - 1 - i) * 10; b.dataset.v = d; text = `${d}s`; on = chosen && Math.floor(chosen.getFullYear() / 10) * 10 === d; }
      else if (step === 1) { const y = decade + i; text = String(y); off = y > last || y < firstYear; on = chosen && chosen.getFullYear() === y; }
      else if (step === 2) { text = name(i); const a = new Date(year, i, 1), z = new Date(year, i + 1, 0); off = Boolean((hi && a > hi) || (lo && z < lo)); on = chosen && chosen.getFullYear() === year && chosen.getMonth() === i; }
      else { text = String(i + 1); const d = new Date(year, month, i + 1); off = Boolean((hi && d > hi) || (lo && d < lo)); on = chosen && +chosen === +d; }
      b.textContent = text; b.disabled = off; b.style.opacity = off ? '0.28' : '1'; press(b, on);
    });
    api.request();
  }
  picker.add(() => { const c = parseDate(get()); if (c && step === 0) { decade = Math.floor(c.getFullYear() / 10) * 10; year = c.getFullYear(); month = c.getMonth(); } draw(); });
}
// #endregion birth

// #region slots
/** One button per bookable time, from min to max by the input's step. data-taken="12:00,12:30" strikes some out. */
export function timeSlots(api, picker, { get, put }) {
  const { make, input } = api;
  const mins = (t, d) => { const [h, m] = (t || d).split(':').map(Number); return h * 60 + m; };
  const from = mins(input.min, '09:00'), to = mins(input.max, '17:00'), step = Math.max(5, (Number(input.step) || 1800) / 60);
  const taken = new Set((input.dataset.taken || '').split(',').map((x) => x.trim()));
  const grid = make('div', { style: 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;width:100%' }, picker.panel);
  const cells = [];
  for (let t = from; t <= to; t += step) {
    const v = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
    const b = make('button', { style: CELL, text: v, onclick: () => { put(v); picker.close(); } }, grid);
    if (taken.has(v)) { b.disabled = true; b.style.opacity = '0.3'; b.style.textDecoration = 'line-through'; b.setAttribute('aria-label', `${v}, taken`); }
    cells.push([v, b]);
  }
  picker.add(() => { for (const [v, b] of cells) press(b, v === get()); api.request(); });
}
// #endregion slots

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
export function hexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), max ? Math.round((d / max) * 100) : 0, Math.round(max * 100)];
}
export function hsvToHex(h, s, v) {
  s /= 100; v /= 100;
  const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return '#' + [f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const lum = (hex) => { const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const anyHex = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; return /^#[0-9a-f]{6}$/i.test(x.fillStyle) ? x.fillStyle : '#ffffff'; };

// Range inputs at opacity 0 over tracks the canvas draws. defs: [name, max, stops(values)].
function sliders(api, picker, defs, values, changed) {
  const { make } = api;
  const rows = defs.map(([name, max], i) => {
    const row = make('label', { style: 'display:grid;grid-template-columns:5.5em 1fr;align-items:center;gap:8px;font-size:0.85em' }, picker.panel);
    make('span', { text: name }, row);
    const range = make('input', { type: 'range', min: '0', max: String(max), step: '1', style: 'width:100%;height:38px;margin:0;opacity:0;cursor:pointer' }, row);
    range.addEventListener('input', () => { values()[i] = Number(range.value); changed(); });
    return range;
  });
  return {
    sync() { rows.forEach((r, i) => { r.value = String(values()[i]); }); },
    draw(g, thumb) {
      const { ctx, brand } = g;
      rows.forEach((range, i) => {
        const r = g.rect(range); if (!r || !r.w) return;
        const track = { x: r.x, y: r.y + r.h / 2 - 8, w: r.w, h: 16 };
        const grad = ctx.createLinearGradient(track.x + 8, 0, track.x + track.w - 8, 0);
        const stops = defs[i][2](values());
        stops.forEach((c, n) => grad.addColorStop(n / (stops.length - 1), c));
        ctx.save();
        ctx.fillStyle = grad; pill(ctx, track, 8); ctx.fill();
        ctx.strokeStyle = brand.line; ctx.lineWidth = 1; ctx.stroke();
        knob(g, track.x + 10 + (track.w - 20) * (values()[i] / defs[i][1]), r.y + r.h / 2, thumb, range.matches(':focus-visible'));
        ctx.restore();
      });
    },
  };
}
function knob(g, x, y, colour, focus) {
  const { ctx, brand } = g;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fillStyle = colour; ctx.fill();
  if (focus) { ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.restore();
}
// A box that reports where it is pressed or dragged, as two numbers from 0 to 1, and takes arrow keys.
function dragPad(api, picker, label, height, point, key) {
  const el = api.make('div', { tabindex: '0', role: 'group', 'aria-label': label, style: `width:100%;height:${height}px;touch-action:none;cursor:crosshair;border-radius:10px;outline:none` }, picker.panel);
  const at = (e) => { const r = el.getBoundingClientRect(); point(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); at(e); });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) at(e); });
  el.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { e.preventDefault(); key(d[0] * (e.shiftKey ? 10 : 2), d[1] * (e.shiftKey ? 10 : 2)); }
  });
  return el;
}
// A grid of colour buttons. The canvas draws each as a rounded square; one that is off limits is struck out.
function swatchGrid(api, picker, columns, label) {
  const grid = api.make('div', { role: 'group', 'aria-label': label, style: `display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:4px;width:100%` }, picker.panel);
  let cells = [];
  return {
    set(colours, names = []) {
      while (cells.length < colours.length) cells.push(api.make('button', { class: 'icon swatch', style: 'width:100%;min-width:0;height:36px;background:transparent;border:0', onclick: (e) => { api.setValue(api.input, e.currentTarget.dataset.c); picker.close(); } }, grid));
      cells.forEach((b, i) => { b.style.display = i < colours.length ? '' : 'none'; if (i < colours.length) { b.dataset.c = colours[i]; b.setAttribute('aria-label', names[i] || colours[i]); } });
    },
    cells: () => cells.filter((b) => b.style.display !== 'none'),
    draw(g) {
      const { ctx, brand } = g, now = (api.input.value || '').toLowerCase();
      for (const b of this.cells()) {
        const r = g.rect(b); if (!r || !r.w) continue;
        const on = b.dataset.c.toLowerCase() === now;
        ctx.save();
        ctx.globalAlpha = b.disabled ? 0.35 : 1;
        ctx.fillStyle = b.dataset.c; ctx.beginPath(); ctx.roundRect(r.x + (on ? 4 : 1), r.y + (on ? 4 : 1), r.w - (on ? 8 : 2), r.h - (on ? 8 : 2), 7); ctx.fill();
        ctx.strokeStyle = brand.line; ctx.lineWidth = 1; ctx.stroke();
        if (on) { ctx.strokeStyle = brand.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 9); ctx.stroke(); }
        if (b.disabled) { ctx.globalAlpha = 0.8; ctx.strokeStyle = brand.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(r.x + 6, r.y + r.h - 6); ctx.lineTo(r.x + r.w - 6, r.y + 6); ctx.stroke(); }
        ctx.restore();
      }
    },
  };
}
const HUES = [['Red', 0], ['Orange', 28], ['Yellow', 48], ['Green', 140], ['Teal', 175], ['Blue', 215], ['Purple', 265], ['Pink', 325]];
const SHADES = [[90, 'lightest'], [72, 'light'], [52, ''], [38, 'dark'], [24, 'darkest']];

/**
 * The colour picker of a colour input. data-pick on the input chooses which:
 *   sliders   hue, saturation and lightness (the default)
 *   rgb       red, green and blue, with a field for a hex value to paste
 *   wheel     a hue and saturation wheel, and a lightness slider
 *   square    a saturation and brightness square, and a hue slider
 *   palette   a grid of named colours (data-palette="#hex,…" for your own)
 *   shades    nine tints and shades of one hue, and a hue slider
 *   contrast  the palette, with the colours that fail 4.5:1 on the surface colour struck out
 * Every one writes #rrggbb to the input. Returns draw(api, g) for the kind's under().
 */
export function colourMixer(api, picker) {
  const { make, input } = api;
  const mode = input.dataset.pick || 'sliders';
  const value = () => (input.value || '#000000').toLowerCase();
  const write = (hex) => api.setValue(input, hex);
  let draw = () => {};
  if (mode === 'rgb') {
    let rgb = hexToRgb(value());
    const chan = (i) => (v) => [rgbToHex(...v.map((x, n) => (n === i ? 0 : x))), rgbToHex(...v.map((x, n) => (n === i ? 255 : x)))];
    const s = sliders(api, picker, [['Red', 255, chan(0)], ['Green', 255, chan(1)], ['Blue', 255, chan(2)]], () => rgb, () => write(rgbToHex(...rgb)));
    const row = make('label', { style: 'display:grid;grid-template-columns:5.5em 1fr;align-items:center;gap:8px;font-size:0.85em' }, picker.panel);
    make('span', { text: 'Hex' }, row);
    const hex = make('input', { type: 'text', maxlength: '7', spellcheck: 'false', autocapitalize: 'none', style: 'font:inherit;font-size:16px;min-height:38px;padding:4px 10px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px;background:transparent;color:inherit;min-width:0;width:100%;box-sizing:border-box' }, row);
    hex.addEventListener('input', () => { const m = /^#?([0-9a-f]{6})$/i.exec(hex.value.trim()); if (m) write('#' + m[1].toLowerCase()); });
    picker.add(() => { rgb = hexToRgb(value()); s.sync(); if (api.host.shadowRoot.activeElement !== hex) hex.value = value(); api.request(); });
    draw = (g) => s.draw(g, value());
  } else if (mode === 'wheel') {
    let hsl = hexToHsl(value());
    const sync = () => { if (hslToHex(...hsl) !== value()) hsl = hexToHsl(value()); };
    const set = () => write(hslToHex(...hsl));
    const disc = dragPad(api, picker, 'Hue and saturation. Arrow keys: left and right turn the hue, up and down change the saturation.', 200, (u, v) => {
      const r = disc.getBoundingClientRect(), R = Math.min(r.width, r.height) / 2 - 8;
      const dx = (u - 0.5) * r.width, dy = (v - 0.5) * r.height;
      hsl[0] = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360); hsl[1] = Math.round(Math.min(1, Math.hypot(dx, dy) / R) * 100); set();
    }, (dx, dy) => { hsl[0] = (hsl[0] + dx * 2 + 360) % 360; hsl[1] = Math.max(0, Math.min(100, hsl[1] - dy)); set(); });
    const light = [hsl[2]];
    const s = sliders(api, picker, [['Lightness', 100, () => ['#000', `hsl(${hsl[0]} ${hsl[1]}% 50%)`, '#fff']]], () => light, () => { hsl[2] = light[0]; set(); });
    picker.add(() => { sync(); light[0] = hsl[2]; s.sync(); api.request(); });
    draw = (g) => {
      const { ctx, brand } = g, r = g.rect(disc); if (!r || !r.w) return;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = Math.min(r.w, r.h) / 2 - 8;
      ctx.save();
      const cone = ctx.createConicGradient(0, cx, cy);
      for (let i = 0; i <= 12; i++) cone.addColorStop(i / 12, `hsl(${i * 30} 100% ${hsl[2]}%)`);
      ctx.fillStyle = cone; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      const grey = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      grey.addColorStop(0, `hsl(0 0% ${hsl[2]}%)`); grey.addColorStop(1, `hsl(0 0% ${hsl[2]}% / 0)`);
      ctx.fillStyle = grey; ctx.fill();
      ctx.strokeStyle = brand.line; ctx.lineWidth = 1; ctx.stroke();
      const a = (hsl[0] * Math.PI) / 180;
      knob(g, cx + Math.cos(a) * R * hsl[1] / 100, cy + Math.sin(a) * R * hsl[1] / 100, value(), disc.matches(':focus-visible'));
      ctx.restore();
      s.draw(g, value());
    };
  } else if (mode === 'square') {
    let hsv = hexToHsv(value());
    const set = () => write(hsvToHex(...hsv));
    const sq = dragPad(api, picker, 'Saturation and brightness. Arrow keys move the point.', 170, (u, v) => { hsv[1] = Math.round(u * 100); hsv[2] = Math.round((1 - v) * 100); set(); }, (dx, dy) => { hsv[1] = Math.max(0, Math.min(100, hsv[1] + dx)); hsv[2] = Math.max(0, Math.min(100, hsv[2] - dy)); set(); });
    const hue = [0];
    const s = sliders(api, picker, [['Hue', 360, () => [0, 60, 120, 180, 240, 300, 360].map((x) => `hsl(${x} 100% 50%)`)]], () => hue, () => { hsv[0] = hue[0]; set(); });
    picker.add(() => { if (hsvToHex(...hsv) !== value()) hsv = hexToHsv(value()); hue[0] = hsv[0]; s.sync(); api.request(); });
    draw = (g) => {
      const { ctx, brand } = g, r = g.rect(sq); if (!r || !r.w) return;
      ctx.save();
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 10); ctx.clip();
      const across = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0); across.addColorStop(0, '#fff'); across.addColorStop(1, `hsl(${hsv[0]} 100% 50%)`);
      ctx.fillStyle = across; ctx.fillRect(r.x, r.y, r.w, r.h);
      const down = ctx.createLinearGradient(0, r.y, 0, r.y + r.h); down.addColorStop(0, 'rgba(0,0,0,0)'); down.addColorStop(1, '#000');
      ctx.fillStyle = down; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      ctx.save(); ctx.strokeStyle = brand.line; ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 10); ctx.stroke(); ctx.restore();
      knob(g, r.x + 10 + (r.w - 20) * hsv[1] / 100, r.y + 10 + (r.h - 20) * (1 - hsv[2] / 100), value(), sq.matches(':focus-visible'));
      s.draw(g, `hsl(${hsv[0]} 100% 50%)`);
    };
  } else if (mode === 'palette' || mode === 'contrast') {
    const own = (input.dataset.palette || '').split(',').map((c) => c.trim()).filter(Boolean);
    const colours = own.length ? own : SHADES.flatMap(([l]) => HUES.map(([, h]) => hslToHex(h, 78, l)));
    const names = own.length ? own : SHADES.flatMap(([, shade]) => HUES.map(([n]) => `${n}${shade ? ', ' + shade : ''}`));
    const grid = swatchGrid(api, picker, own.length ? Math.min(own.length, 8) : 8, mode === 'contrast' ? 'Colours that can be read on the background' : 'Palette');
    grid.set(colours, names);
    picker.add(() => {
      if (mode === 'contrast') {
        const bg = anyHex(input.dataset.on || api.host._brand?.surface || '#ffffff'), need = Number(input.dataset.ratio) || 4.5;
        for (const b of grid.cells()) { b.disabled = ratio(b.dataset.c, bg) < need; b.setAttribute('aria-label', `${b.getAttribute('aria-label').replace(/, too faint.*$/, '')}${b.disabled ? ', too faint on the background' : ''}`); }
      }
      api.request();
    });
    draw = (g) => grid.draw(g);
  } else if (mode === 'shades') {
    let hsl = hexToHsl(value());
    const grid = swatchGrid(api, picker, 9, 'Tints and shades');
    const hue = [hsl[0]];
    const fill = () => grid.set([95, 86, 76, 64, 52, 42, 32, 22, 13].map((l) => hslToHex(hue[0], Math.max(hsl[1], 45), l)), ['50', '100', '200', '300', '400', '500', '600', '700', '800'].map((n) => `Shade ${n}`));
    const s = sliders(api, picker, [['Hue', 360, () => [0, 60, 120, 180, 240, 300, 360].map((x) => `hsl(${x} 85% 55%)`)]], () => hue, () => { fill(); write(hslToHex(hue[0], Math.max(hsl[1], 45), hsl[2])); });
    picker.add(() => { const now = hexToHsl(value()); if (now[1] > 4) { hsl = now; if (Math.abs(now[0] - hue[0]) > 2) hue[0] = now[0]; } fill(); s.sync(); api.request(); });
    draw = (g) => { grid.draw(g); s.draw(g, `hsl(${hue[0]} 85% 55%)`); };
  } else {
    let hsl = hexToHsl(value());
    const s = sliders(api, picker, [
      ['Hue', 360, (v) => [0, 60, 120, 180, 240, 300, 360].map((x) => `hsl(${x} ${v[1]}% ${v[2]}%)`)],
      ['Saturation', 100, (v) => [`hsl(${v[0]} 0% ${v[2]}%)`, `hsl(${v[0]} 100% ${v[2]}%)`]],
      ['Lightness', 100, (v) => ['#000', `hsl(${v[0]} ${v[1]}% 50%)`, '#fff']],
    ], () => hsl, () => write(hslToHex(...hsl)));
    // Grey has no hue and black no saturation, so the sliders keep theirs unless the colour came from elsewhere.
    picker.add(() => { if (hslToHex(...hsl) !== value()) hsl = hexToHsl(value()); s.sync(); api.request(); });
    draw = (g) => s.draw(g, value());
  }
  // Chromium on a desktop can read a colour from anywhere on the screen.
  if (window.EyeDropper && input.dataset.eyedropper !== 'off') {
    make('button', { text: 'Pick from the screen', style: 'justify-self:start', onclick: () => new window.EyeDropper().open().then((r) => write(r.sRGBHex.toLowerCase()), () => {}) }, picker.panel);
  }
  return (api, g) => { if (picker.open) draw(g); };
}
// #endregion colour
