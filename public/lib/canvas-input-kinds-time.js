// canvas-input-kinds-time.js: kinds for date, time, datetime-local, month and week.
// The native input is kept for its value, its form and its validation. Its system picker is not: each
// kind has a picker of its own from canvas-input-pickers.js, a panel of real buttons drawn by the same
// canvas (data-picker="native" on the input keeps the system one). Also added is what the field does not show: the day of the week and how far away it is, a clock face, the
// same moment in other time zones, the month in its year, the days of a week. Quick choices are buttons.

import { alpha, text, pill, clamp, Spring } from './canvas-input-draw.js';
import { ownPicker, pickerCss, calendar, monthGrid, timeGrid, isoWeek, dayStrip, birthSteps, timeSlots } from './canvas-input-pickers.js';
import { paintPicker, timeWheels, dateWheels, monthWheels, weekWheels, datetimeWheels, clockFace } from './canvas-input-pickers-wheel.js';

const DAY = 86400000;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseDate = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const rel = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
// How far a date is from today, in the largest unit that fits.
const away = (d) => {
  const days = Math.round((d - today()) / DAY), a = Math.abs(days);
  return a < 45 ? rel.format(days, 'day') : a < 730 ? rel.format(Math.round(days / 30.44), 'month') : rel.format(Math.round(days / 365.25), 'year');
};
const quick = (api, items) => {
  const row = api.make('div', { role: 'group', 'aria-label': 'Quick choices', style: 'display:flex;flex-wrap:wrap;gap:6px' }, api.parts.below);
  for (const [label, value] of items) api.make('button', { text: label, onclick: () => { api.setValue(api.input, value()); } }, row);
  return row;
};
// Monday-first start of the week that holds d.
const weekStart = (d) => { const s = new Date(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return s; };

// #region date
// The weekday and the distance from today in words, a week strip drawn under the field with the chosen
// day marked and days outside min and max struck through, and quick choices.
const date = {
  css: pickerCss('date', 'date'),
  build(api) {
    const { input } = api;
    const picker = ownPicker(api, 'Choose a date');
    // data-pick="strip" is a week of days at a time, "birth" is decade, year, month, day, "wheels" is three drums. The default is a month.
    if (picker) ({ strip: dayStrip, birth: birthSteps, wheels: dateWheels }[input.dataset.pick] || calendar)(api, picker, { get: () => input.value, put: (d) => api.setValue(input, d), limits: () => [parseDate(input.min), parseDate(input.max)] });
    if (!input.dataset.pick) api.state.strip = api.make('div', { style: 'height:40px;width:100%', 'aria-hidden': 'true' }, api.parts.below);
    if (input.dataset.quick !== 'off') quick(api, [
      ['Today', () => iso(today())],
      ['Tomorrow', () => iso(new Date(+today() + DAY))],
      ['Saturday', () => { const d = today(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return iso(d); }],
      ['In a month', () => { const d = today(); d.setMonth(d.getMonth() + 1); return iso(d); }],
    ]);
    const sync = () => {
      const d = parseDate(input.value);
      api.parts.aux.textContent = d ? `${d.toLocaleDateString(undefined, { weekday: 'long' })}, ${away(d)}` : '';
      api.state.slide = (api.state.slide ?? new Spring(0, 0.2));
      api.request();
    };
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g;
    paintPicker(api, g);
    if (!api.state.strip) return;
    const r = g.rect(api.state.strip); if (!r) return;
    const d = parseDate(api.input.value) || today();
    const start = weekStart(d);
    const min = parseDate(api.input.min), max = parseDate(api.input.max);
    const cw = r.w / 7;
    const s = api.state.slide.set(+start / DAY); if (s.step()) g.again();
    for (let i = 0; i < 7; i++) {
      const day = new Date(+start + i * DAY);
      const x = r.x + i * cw;
      const chosen = api.input.value && +day === +d, isToday = +day === +today();
      const out = (min && day < min) || (max && day > max);
      if (chosen) { ctx.fillStyle = brand.accent; pill(ctx, { x: x + 3, y: r.y, w: cw - 6, h: r.h }, 10); ctx.fill(); }
      else if (isToday) { ctx.strokeStyle = brand.accent; ctx.lineWidth = 1.5; pill(ctx, { x: x + 3.5, y: r.y + 0.5, w: cw - 7, h: r.h - 1 }, 10); ctx.stroke(); }
      const color = chosen ? '#fff' : out ? alpha(brand.ink, 0.3) : brand.ink;
      text(ctx, day.toLocaleDateString(undefined, { weekday: 'narrow' }), x + cw / 2, r.y + 11, { size: 10, weight: 600, color, align: 'center', font: brand.font });
      text(ctx, String(day.getDate()), x + cw / 2, r.y + 27, { size: 14, weight: 650, color, align: 'center', font: brand.font });
      if (out) { ctx.strokeStyle = alpha(brand.ink, 0.3); ctx.beginPath(); ctx.moveTo(x + cw / 2 - 8, r.y + 27); ctx.lineTo(x + cw / 2 + 8, r.y + 27); ctx.stroke(); }
    }
  },
};
// #endregion date

// #region time
// A clock face beside the field whose hands spring to the value, shaded for night, the value in 12-hour
// words, and buttons that move it by 15 minutes or an hour.
const add = (v, mins) => { const [h, m] = (v || '09:00').split(':').map(Number); const t = (((h * 60 + m + mins) % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const time = {
  css: pickerCss('time', 'time'),
  build(api) {
    const { input } = api;
    const picker = ownPicker(api, 'Choose a time');
    // data-pick="slots" is one button per bookable time, "wheels" is drums, "clock" is a dial. The default is hours and minutes.
    if (picker) ({ slots: timeSlots, wheels: timeWheels, clock: clockFace }[input.dataset.pick] || timeGrid)(api, picker, { get: () => input.value.slice(0, 5), put: (t) => api.setValue(input, t), limits: () => [input.min, input.max] });
    api.state.face = api.make('span', { style: 'display:block;width:44px;height:44px;margin-right:2px', 'aria-hidden': 'true' }, api.parts.after);
    if (!input.dataset.pick) quick(api, [['Now', () => { const d = new Date(); return add('00:00', d.getHours() * 60 + d.getMinutes()); }], ['−15 min', () => add(input.value, -15)], ['+15 min', () => add(input.value, 15)], ['+1 hour', () => add(input.value, 60)]]);
    api.state.h = new Spring(0, 0.18);
    const sync = () => {
      const [h, m] = (input.value || '').split(':').map(Number);
      if (input.value && Number.isFinite(h) && Number.isFinite(m)) {
        const d = new Date(2000, 0, 1, h, m);
        api.parts.aux.textContent = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });
        // Turn the shorter way round.
        const mins = h * 60 + m, prev = api.state.h.target;
        const target = prev + ((((mins - prev) % 720) + 1080) % 720 - 360);
        api.state.h.set(target);
      } else api.parts.aux.textContent = '';
      api.request();
    };
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g;
    paintPicker(api, g);
    const r = g.rect(api.state.face); if (!r) return;
    const st = api.state;
    if (st.h.step()) g.again();
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = r.w / 2 - 2;
    const [h] = (api.input.value || '12').split(':').map(Number);
    const night = h < 7 || h >= 19;
    ctx.save();
    ctx.fillStyle = night ? '#1e293b' : brand.surface; ctx.strokeStyle = alpha(brand.ink, 0.3); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const ink = night ? '#e2e8f0' : brand.ink;
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.fillStyle = alpha(ink, 0.5); ctx.fillRect(cx + Math.cos(a) * (R - 4) - 1, cy + Math.sin(a) * (R - 4) - 1, 2, 2); }
    const hand = (mins, per, len, w, c) => { const a = (mins / per) * Math.PI * 2 - Math.PI / 2; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); ctx.stroke(); };
    hand(st.h.v, 720, R * 0.5, 3, ink);
    hand(((st.h.v % 60) + 60) % 60, 60, R * 0.78, 2, brand.accent);
    ctx.restore();
  },
};
// #endregion time

// #region datetime
// The local date and time read in the zone the page says (data-zone, the visitor's own by default) and
// shown in other zones (data-zones), each with a 24-hour band drawn under its row: night shaded, working
// hours marked, the moment as a dot.
function zoneOffset(zone, at) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
}
export function instantFrom(value, zone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value); if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (!zone) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return new Date(guess - zoneOffset(zone, guess - zoneOffset(zone, guess)));
}
const datetime = {
  css: pickerCss('datetime', 'datetime-local'),
  build(api) {
    const { input } = api;
    const picker = ownPicker(api, 'Choose a date and time');
    if (picker && input.dataset.pick === 'wheels') datetimeWheels(api, picker, { get: () => input.value, put: (v) => api.setValue(input, v), limits: () => [parseDate(input.min), parseDate(input.max)] });
    else if (picker) {
      const part = (i) => input.value.split('T')[i] || '';
      calendar(api, picker, { keepOpen: true, get: () => part(0), put: (d) => api.setValue(input, `${d}T${part(1).slice(0, 5) || '09:00'}`), limits: () => [parseDate(input.min), parseDate(input.max)] });
      timeGrid(api, picker, { get: () => part(1).slice(0, 5), put: (t) => api.setValue(input, `${part(0) || iso(today())}T${t}`) });
    }
    const zones = input.dataset.zones === 'off' ? [] : (input.dataset.zones || 'Europe/London,America/New_York,Asia/Tokyo').split(',').map((s) => s.trim());
    const list = api.make('div', { role: 'list', 'aria-label': 'In other time zones', style: 'display:grid;gap:4px;width:100%' }, api.parts.below);
    if (!zones.length) list.remove();
    api.state.rows = zones.map((z) => {
      const row = api.make('div', { role: 'listitem', style: 'display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:0.85em' }, list);
      const name = api.make('span', { text: z.split('/').pop().replace(/_/g, ' ') }, row);
      const when = api.make('span', { style: 'font-variant-numeric:tabular-nums' }, row);
      const band = api.make('span', { style: 'grid-column:1/-1;height:8px;display:block', 'aria-hidden': 'true' }, row);
      return { z, name, when, band };
    });
    if (!input.dataset.pick) quick(api, [['Next hour', () => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return `${iso(d)}T${String(d.getHours()).padStart(2, '0')}:00`; }], ['Tomorrow 09:00', () => `${iso(new Date(+today() + DAY))}T09:00`]]);
    const sync = () => {
      const at = instantFrom(input.value, input.dataset.zone);
      api.state.at = at;
      for (const r of api.state.rows) {
        r.when.textContent = at ? at.toLocaleString(undefined, { timeZone: r.z, weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        if (at) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: r.z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value])); r.hour = +p.hour + +p.minute / 60; } else r.hour = null;
      }
      api.parts.aux.textContent = input.dataset.zone ? `in ${input.dataset.zone.split('/').pop().replace(/_/g, ' ')} time` : 'in your time zone';
      api.request();
    };
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g;
    paintPicker(api, g);
    for (const row of api.state.rows) {
      const r = g.rect(row.band); if (!r || !r.w) continue;
      ctx.save();
      ctx.fillStyle = alpha(brand.ink, 0.08); pill(ctx, r, 4); ctx.fill();
      ctx.fillStyle = alpha('#1e293b', 0.35);
      ctx.fillRect(r.x, r.y, r.w * 7 / 24, r.h); ctx.fillRect(r.x + r.w * 19 / 24, r.y, r.w * 5 / 24, r.h);
      ctx.fillStyle = alpha(brand.ok, 0.45); ctx.fillRect(r.x + r.w * 9 / 24, r.y + r.h - 2, r.w * 8 / 24, 2);
      if (row.hour != null) {
        const x = r.x + r.w * clamp(row.hour / 24);
        ctx.fillStyle = brand.accent; ctx.beginPath(); ctx.arc(x, r.y + r.h / 2, 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = brand.surface; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    }
  },
};
// #endregion datetime

// #region month
// The twelve months of the chosen year drawn as a bar under the field, with the chosen one filled, and
// buttons for the month before and after.
const month = {
  css: pickerCss('month', 'month'),
  build(api) {
    const { input } = api;
    const picker = ownPicker(api, 'Choose a month');
    if (picker) (input.dataset.pick === 'wheels' ? monthWheels : monthGrid)(api, picker, { get: () => input.value, put: (m) => api.setValue(input, m), limits: () => [input.min, input.max] });
    const shift = (n) => () => { const [y, m] = (input.value || iso(today()).slice(0, 7)).split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
    api.state.bar = api.make('div', { style: 'height:34px;width:100%', 'aria-hidden': 'true' }, api.parts.below);
    quick(api, [['Previous month', shift(-1)], ['This month', () => iso(today()).slice(0, 7)], ['Next month', shift(1)]]);
    api.state.x = new Spring(0, 0.2);
    const sync = () => { const [y, m] = input.value.split('-').map(Number); api.parts.aux.textContent = y ? new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : ''; api.request(); };
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g;
    paintPicker(api, g);
    const r = g.rect(api.state.bar); if (!r) return;
    const m = Number((api.input.value || '').split('-')[1]);
    const cw = r.w / 12;
    if (m) { if (api.state.x.set(m - 1).step()) g.again(); ctx.fillStyle = brand.accent; pill(ctx, { x: r.x + api.state.x.v * cw + 1, y: r.y, w: cw - 2, h: r.h }, 8); ctx.fill(); }
    for (let i = 0; i < 12; i++) {
      const name = new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'narrow' });
      text(ctx, name, r.x + i * cw + cw / 2, r.y + r.h / 2, { size: 13, weight: 600, color: m && Math.round(api.state.x.v) === i ? '#fff' : alpha(brand.ink, 0.7), align: 'center', font: brand.font });
    }
  },
};
// #endregion month

// #region week
// The ISO week turned into its seven dates, drawn as a strip, with the span in words.
export function weekDates(value) {
  const m = /^(\d{4})-W(\d{2})$/.exec(value); if (!m) return null;
  const jan4 = new Date(+m[1], 0, 4);
  const start = weekStart(jan4); start.setDate(start.getDate() + (+m[2] - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => new Date(+start + i * DAY));
}
const week = {
  css: pickerCss('week', 'week'),
  build(api) {
    const { input } = api;
    const picker = ownPicker(api, 'Choose a week');
    if (picker && input.dataset.pick === 'wheels') weekWheels(api, picker, { get: () => input.value, put: (w) => api.setValue(input, w), limits: () => [weekDates(input.min)?.[0] ?? null, weekDates(input.max)?.[6] ?? null] });
    else if (picker) calendar(api, picker, { week: true, get: () => { const d = weekDates(input.value); return d ? iso(d[0]) : ''; }, put: (d) => api.setValue(input, isoWeek(parseDate(d))), limits: () => [weekDates(input.min)?.[0] ?? null, weekDates(input.max)?.[6] ?? null] });
    api.state.strip = api.make('div', { style: 'height:40px;width:100%', 'aria-hidden': 'true' }, api.parts.below);
    const sync = () => {
      const days = weekDates(input.value);
      api.state.days = days;
      api.parts.aux.textContent = days ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).formatRange(days[0], days[6]) : '';
      api.request();
    };
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g;
    paintPicker(api, g);
    const r = g.rect(api.state.strip); if (!r) return;
    const days = api.state.days; if (!days) return;
    const cw = r.w / 7;
    ctx.fillStyle = alpha(brand.accent, 0.14); pill(ctx, r, 10); ctx.fill();
    days.forEach((d, i) => {
      const x = r.x + i * cw + cw / 2, weekend = i >= 5;
      text(ctx, d.toLocaleDateString(undefined, { weekday: 'narrow' }), x, r.y + 11, { size: 10, weight: 600, color: alpha(brand.ink, weekend ? 0.5 : 0.8), align: 'center', font: brand.font });
      text(ctx, String(d.getDate()), x, r.y + 27, { size: 14, weight: 650, color: weekend ? alpha(brand.ink, 0.55) : brand.ink, align: 'center', font: brand.font });
    });
  },
};
// #endregion week

export const kinds = { date, time, datetime, month, week };
