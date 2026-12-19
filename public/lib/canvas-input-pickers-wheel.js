// canvas-input-pickers-wheel.js: two pickers copied from phones for the date and time inputs.
//
//   drums      columns that roll under a finger and settle on a row, the picker iOS uses for a time, a
//              date or a month (UIDatePicker's wheels, Flutter's CupertinoPicker)
//   clockFace  a dial with a hand: press an hour, then a minute (the Material time picker)
//
// Both are panels of an ownPicker() from canvas-input-pickers.js, so the native input keeps the value,
// the form, min, max and validation, and the system dialog stays shut. Each column and the dial is one
// focusable element with role=spinbutton: arrow keys move it, and aria-valuetext says the row it is on.
// The canvas draws the rows, so with no canvas (the plain fallback) these parts are hidden and the
// browser's own input is all there is. Nothing here reads a pixel back.

import { alpha, text, pill, clamp } from './canvas-input-draw.js';
import { iso, parseDate, isoWeek } from './canvas-input-pickers.js';

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ROW = 38;
const paints = (api) => (api.state.paints ||= []);
/** Call from a kind's over(): draws whatever the open picker needs drawn. */
export const paintPicker = (api, g) => { for (const f of api.state.paints || []) f(g); };
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* a pointer made by script has no id to capture */ } };
const hour12 = () => Boolean(new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12);

// #region drums
/**
 * Columns that roll. cols() gives [{ label, weight, items: [{ v, t, off }] }], get() the value of each
 * column, put(values) writes them. A column rolls with the finger, keeps its speed when let go, slows,
 * and settles on the nearest row that is not off. The value is written when it settles.
 */
export function drums(api, picker, { cols, get, put, rows = 5 }) {
  const { make } = api;
  const H = rows * ROW;
  const wrap = make('div', { class: 'drawn-only', style: `display:grid;gap:4px;width:100%;height:${H}px` }, picker.panel);
  let defs = [], state = [];
  const nearest = (c, i) => {
    const items = defs[c].items; i = clamp(Math.round(i), 0, items.length - 1);
    for (let d = 0; d < items.length; d++) { if (items[i - d] && !items[i - d].off) return i - d; if (items[i + d] && !items[i + d].off) return i + d; }
    return i;
  };
  const say = (c) => {
    const s = state[c], it = defs[c].items[s.at]; if (!it) return;
    s.el.setAttribute('aria-valuenow', String(s.at)); s.el.setAttribute('aria-valuemax', String(defs[c].items.length - 1));
    s.el.setAttribute('aria-valuetext', it.say || String(it.t));
  };
  const commit = () => {
    const values = state.map((s, c) => defs[c].items[s.at]?.v);
    if (values.some((v) => v === undefined)) return;
    if (String(values) !== String(get())) put(values);
  };
  const go = (c, i) => { const s = state[c]; s.target = nearest(c, i); s.vel = 0; api.animate(400); };
  function column(c) {
    const el = make('div', { role: 'spinbutton', tabindex: '0', 'aria-valuemin': '0', style: 'min-width:0;height:100%;touch-action:none;cursor:ns-resize;outline:none;border-radius:10px' }, wrap);
    const s = { el, pos: 0, vel: 0, target: 0, at: 0, drag: null };
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      capture(el, e); el.focus({ preventScroll: true });
      s.drag = { y: e.clientY, pos: s.pos, moved: 0, last: e.clientY, t: performance.now(), v: 0 }; s.target = null; s.vel = 0;
    });
    el.addEventListener('pointermove', (e) => {
      const d = s.drag; if (!d) return;
      const now = performance.now(), dt = Math.max(1, now - d.t);
      d.v = 0.6 * d.v + 0.4 * (-(e.clientY - d.last) / ROW / dt * 1000);   // rows a second
      d.last = e.clientY; d.t = now; d.moved = Math.max(d.moved, Math.abs(e.clientY - d.y));
      s.pos = d.pos - (e.clientY - d.y) / ROW;
      const n = defs[c].items.length - 1;
      if (s.pos < 0) s.pos *= 0.35; else if (s.pos > n) s.pos = n + (s.pos - n) * 0.35;   // rubber band past the ends
      api.request();
    });
    const up = (e) => {
      const d = s.drag; if (!d) return; s.drag = null;
      if (d.moved < 5) { const r = el.getBoundingClientRect(); go(c, s.pos + Math.round((e.clientY - (r.top + r.height / 2)) / ROW)); return; }   // a tap on a row picks it
      if (performance.now() - d.t > 80) d.v = 0;
      s.vel = reduced.matches ? 0 : clamp(d.v, -40, 40); s.target = null; api.animate(2500);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); go(c, (s.target ?? Math.round(s.pos)) + Math.sign(e.deltaY)); }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const n = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5, Home: -1e6, End: 1e6 }[e.key];
      if (n === undefined) return;
      e.preventDefault();
      // Skip rows that are off in the direction of travel.
      let i = clamp((s.target ?? Math.round(s.pos)) + n, 0, defs[c].items.length - 1);
      while (defs[c].items[i]?.off && i > 0 && i < defs[c].items.length - 1) i += Math.sign(n);
      go(c, i);
    });
    el.addEventListener('focus', () => api.request()); el.addEventListener('blur', () => api.request());
    return s;
  }
  function sync() {
    defs = cols();
    while (state.length < defs.length) state.push(column(state.length));
    wrap.style.gridTemplateColumns = defs.map((d) => `minmax(0,${d.weight || 1}fr)`).join(' ');
    const values = get();
    defs.forEach((d, c) => {
      const s = state[c];
      s.el.setAttribute('aria-label', d.label);
      const i = d.items.findIndex((it) => String(it.v) === String(values[c]));
      const moving = s.drag || s.target === null || Math.abs(s.vel) > 0.01;
      if (i >= 0 && !moving) { if (!s.seen) { s.seen = true; s.pos = i; } s.target = i; s.at = i; }   // the first time it is shown it starts on the value; later it rolls to it
      else if (!moving) { s.target = nearest(c, s.at); }
      say(c);
    });
    api.animate(300);
  }
  picker.add(sync);
  let last = 0;
  paints(api).push((g) => {
    if (!picker.open) return;
    const { ctx, brand } = g;
    const dt = Math.min(0.05, last ? (g.now - last) / 1000 : 0.016); last = g.now;
    const box = g.rect(wrap); if (!box || !box.w) return;
    ctx.save();
    ctx.fillStyle = alpha(brand.accent, 0.12); pill(ctx, { x: box.x, y: box.y + box.h / 2 - ROW / 2, w: box.w, h: ROW }, 10); ctx.fill();
    let settled = true;
    state.slice(0, defs.length).forEach((s, c) => {
      const items = defs[c].items, n = items.length - 1;
      if (!s.drag) {
        if (s.target === null) {
          s.pos += s.vel * dt; s.vel *= Math.exp(-dt * 2.6);
          if (s.pos < -0.5 || s.pos > n + 0.5) s.vel = 0;
          if (Math.abs(s.vel) < 1.5) s.target = nearest(c, s.pos);
        }
        if (s.target !== null) {
          const d = s.target - s.pos;
          if (Math.abs(d) < 0.004 || reduced.matches) s.pos = s.target; else s.pos += d * Math.min(1, dt * 14);
        }
      }
      const moving = s.drag || s.target === null || s.pos !== s.target;
      if (moving) settled = false;
      if (!moving && s.at !== s.target) { s.at = s.target; say(c); queueMicrotask(() => { commit(); sync(); }); }
      const r = g.rect(s.el); if (!r || !r.w) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = (r.h / 2) / Math.sin(1.15);
      for (let i = Math.max(0, Math.floor(s.pos) - 4); i <= Math.min(n, Math.ceil(s.pos) + 4); i++) {
        const a = (i - s.pos) * (ROW / R);
        if (Math.abs(a) > 1.35) continue;
        const k = Math.cos(a);
        ctx.save();
        ctx.translate(cx, cy + Math.sin(a) * R); ctx.scale(1, k);
        const near = clamp(1 - Math.abs(i - s.pos));
        text(ctx, String(items[i].t), 0, 0, { size: 19, weight: 500 + 150 * near, color: alpha(brand.ink, (items[i].off ? 0.25 : 0.4 + 0.6 * near) * k * k), align: 'center', font: brand.font });
        ctx.restore();
      }
      ctx.restore();
      if (s.el.matches(':focus-visible')) { ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 10); ctx.stroke(); }
    });
    // Fade the top and bottom rows into the surface.
    for (const [y0, y1] of [[box.y, box.y + ROW], [box.y + box.h, box.y + box.h - ROW]]) {
      const fade = ctx.createLinearGradient(0, y0, 0, y1);
      fade.addColorStop(0, alpha(brand.surface, 0.9)); fade.addColorStop(1, alpha(brand.surface, 0));
      ctx.fillStyle = fade; ctx.fillRect(box.x, Math.min(y0, y1), box.w, ROW);
    }
    ctx.restore();
    if (!settled) g.again();
  });
}
// #endregion drums

// #region wheels
const numbers = (from, to, step = 1, f = pad) => { const out = []; for (let v = from; v <= to; v += step) out.push({ v, t: f(v) }); return out; };
const monthNames = (style) => Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: style }));
const yearSpan = (input, back, on) => {
  const y = today().getFullYear();
  return [Number((input.min || '').slice(0, 4)) || y - back, Number((input.max || '').slice(0, 4)) || y + on];
};

/** Hour and minute drums for a time input, with an am and pm drum where the visitor's locale uses them. */
export function timeWheels(api, picker, { get, put, limits = () => ['', ''] }) {
  const { input } = api;
  const h12 = hour12();
  const every = Math.max(1, Math.round((Number(input.step) || 60) / 60));
  const parts = () => { const [h, m] = (get() || '09:00').split(':').map(Number); return [h || 0, Math.round((m || 0) / every) * every % 60]; };
  drums(api, picker, {
    cols() {
      const [lo, hi] = limits(), [h] = parts();
      const out = (v) => Boolean((lo && v < lo) || (hi && v > hi));
      const hourOff = (H) => Boolean((lo && `${pad(H)}:59` < lo) || (hi && `${pad(H)}:00` > hi));
      const base = h >= 12 ? 12 : 0;
      const hours = h12
        ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => ({ v: n % 12, t: String(n), say: `${n} o'clock`, off: hourOff(base + (n % 12)) }))
        : numbers(0, 23).map((it) => ({ ...it, say: `${it.v} hours`, off: hourOff(it.v) }));
      const minutes = numbers(0, 59, every).map((it) => ({ ...it, say: `${it.v} minutes`, off: out(`${pad(h)}:${pad(it.v)}`) }));
      const cols = [{ label: 'Hour', items: hours }, { label: 'Minute', items: minutes }];
      if (h12) cols.push({ label: 'Morning or afternoon', items: [{ v: 0, t: 'am', off: hourOff(0) && hourOff(11) && Boolean(lo && lo > '11:59') }, { v: 12, t: 'pm', off: Boolean(hi && hi < '12:00') }] });
      return cols;
    },
    get() { const [h, m] = parts(); return h12 ? [h % 12, m, h >= 12 ? 12 : 0] : [h, m]; },
    put([h, m, half = 0]) { put(`${pad(h + (h12 ? half : 0))}:${pad(m)}`); },
  });
}

/** Day, month and year drums for a date input. The day drum has only the days the month has. */
export function dateWheels(api, picker, { get, put, limits = () => [null, null] }) {
  const names = monthNames('long');
  const [y0, y1] = yearSpan(api.input, 100, 10);
  const now = () => parseDate(get()) || limits()[0] || today();
  drums(api, picker, {
    cols() {
      const d = now(), [lo, hi] = limits();
      const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const off = (day) => { const x = new Date(d.getFullYear(), d.getMonth(), day); return Boolean((lo && x < lo) || (hi && x > hi)); };
      return [
        { label: 'Day', weight: 2, items: numbers(1, days, 1, String).map((it) => ({ ...it, off: off(it.v) })) },
        { label: 'Month', weight: 4, items: names.map((t, i) => ({ v: i, t })) },
        { label: 'Year', weight: 3, items: numbers(y0, y1, 1, String) },
      ];
    },
    get() { const d = now(); return [d.getDate(), d.getMonth(), d.getFullYear()]; },
    put([day, m, y]) {
      // 31 January rolled to February lands on the last day February has.
      let d = new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
      const [lo, hi] = limits(); if (lo && d < lo) d = lo; if (hi && d > hi) d = hi;
      put(iso(d));
    },
  });
}

/** Month and year drums for a month input. */
export function monthWheels(api, picker, { get, put, limits = () => ['', ''] }) {
  const names = monthNames('long');
  const [y0, y1] = yearSpan(api.input, 10, 10);
  const now = () => { const [y, m] = (get() || iso(today())).split('-').map(Number); return [m - 1, y]; };
  drums(api, picker, {
    cols() {
      const [, y] = now(), [lo, hi] = limits();
      return [
        { label: 'Month', weight: 3, items: names.map((t, i) => { const v = `${y}-${pad(i + 1)}`; return { v: i, t, off: Boolean((lo && v < lo) || (hi && v > hi)) }; }) },
        { label: 'Year', weight: 2, items: numbers(y0, y1, 1, String) },
      ];
    },
    get: now,
    put([m, y]) { let v = `${y}-${pad(m + 1)}`; const [lo, hi] = limits(); if (lo && v < lo) v = lo; if (hi && v > hi) v = hi; put(v); },
  });
}

/** One drum of weeks for a week input, each row the week's number and its dates. */
export function weekWheels(api, picker, { get, put, limits = () => [null, null] }) {
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  const monday = (d) => { const s = new Date(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return s; };
  let items = null;
  drums(api, picker, {
    cols() {
      if (!items) {
        const [lo, hi] = limits();
        const from = monday(lo || new Date(+today() - 26 * 7 * DAY)), to = hi || new Date(+today() + 52 * 7 * DAY);
        items = [];
        for (let d = from; d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
          const w = isoWeek(d), end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6);
          items.push({ v: w, t: `Week ${Number(w.slice(6))}  ·  ${fmt.formatRange(d, end)}`, say: `Week ${Number(w.slice(6))}, ${fmt.formatRange(d, end)}` });
        }
      }
      return [{ label: 'Week', items }];
    },
    get: () => [get() || isoWeek(today())],
    put: ([w]) => put(w),
  });
}

/** A day drum ("Today", "Sat 20 Dec"), an hour drum and a minute drum for a datetime-local input. */
export function datetimeWheels(api, picker, { get, put, limits = () => [null, null] }) {
  const { input } = api;
  const every = Math.max(1, Math.round((Number(input.step) || 300) / 60));
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const now = () => {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(get());
    return m ? [m[1], +m[2], Math.round(+m[3] / every) * every % 60] : [iso(limits()[0] || today()), 9, 0];
  };
  let days = null;
  drums(api, picker, {
    cols() {
      if (!days) {
        const [lo, hi] = limits();
        const from = lo || today(), to = hi || new Date(+from + 180 * DAY);
        days = [];
        for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d <= to && days.length < 400; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
          days.push({ v: iso(d), t: +d === +today() ? 'Today' : fmt.format(d), say: d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) });
        }
      }
      return [{ label: 'Day', weight: 5, items: days }, { label: 'Hour', weight: 2, items: numbers(0, 23) }, { label: 'Minute', weight: 2, items: numbers(0, 59, every) }];
    },
    get: now,
    put: ([d, h, m]) => put(`${d}T${pad(h)}:${pad(m)}`),
  });
}
// #endregion wheels

// #region clock
/**
 * A clock dial for a time input. Two buttons show the hour and the minute and say which the dial is
 * setting. Press or drag on the dial to set the hour; letting go moves on to the minute. Where the locale
 * counts 24 hours the dial has an inner ring for 13 to 00, and where it counts 12 there are am and pm buttons.
 */
export function clockFace(api, picker, { get, put, limits = () => ['', ''] }) {
  const { make } = api;
  const h12 = hour12();
  let mode = 'h', hand = null, drag = false;
  const parts = () => { const [h, m] = (get() || '09:00').split(':').map(Number); return [h || 0, m || 0]; };
  const write = (h, m) => { let v = `${pad(h)}:${pad(m)}`; const [lo, hi] = limits(); if (lo && v < lo) v = lo; if (hi && v > hi) v = hi; put(v); };
  const head = make('div', { class: 'drawn-only', style: 'display:flex;align-items:center;justify-content:center;gap:4px' }, picker.panel);
  const big = 'min-width:64px;min-height:52px;font-size:28px;font-weight:650;border-radius:12px;font-variant-numeric:tabular-nums';
  const hb = make('button', { style: big, 'aria-label': 'Set the hour', onclick: () => set('h') }, head);
  make('span', { text: ':', 'aria-hidden': 'true', style: 'font-size:28px;font-weight:650' }, head);
  const mb = make('button', { style: big, 'aria-label': 'Set the minute', onclick: () => set('m') }, head);
  let am = null, pm = null;
  if (h12) {
    const half = make('div', { role: 'group', 'aria-label': 'Morning or afternoon', style: 'display:grid;gap:2px;margin-left:8px' }, head);
    const sw = (add) => () => { const [h, m] = parts(); write((h % 12) + add, m); };
    am = make('button', { text: 'am', style: 'min-height:25px;border-radius:8px', onclick: sw(0) }, half);
    pm = make('button', { text: 'pm', style: 'min-height:25px;border-radius:8px', onclick: sw(12) }, half);
  }
  const dial = make('div', { class: 'drawn-only', role: 'spinbutton', tabindex: '0', 'aria-valuemin': '0', style: 'width:100%;height:236px;touch-action:none;cursor:pointer;outline:none;border-radius:12px' }, picker.panel);
  const sync = () => {
    const [h, m] = parts();
    hb.textContent = h12 ? String(h % 12 || 12) : pad(h); mb.textContent = pad(m);
    hb.setAttribute('aria-pressed', String(mode === 'h')); mb.setAttribute('aria-pressed', String(mode === 'm'));
    am?.setAttribute('aria-pressed', String(h < 12)); pm?.setAttribute('aria-pressed', String(h >= 12));
    dial.setAttribute('aria-label', mode === 'h' ? 'Hour' : 'Minute');
    dial.setAttribute('aria-valuemax', mode === 'h' ? '23' : '59');
    dial.setAttribute('aria-valuenow', String(mode === 'h' ? h : m));
    dial.setAttribute('aria-valuetext', mode === 'h' ? `${h12 ? h % 12 || 12 : h} o'clock` : `${m} minutes past`);
    api.animate(400);
  };
  const set = (m) => { mode = m; sync(); };
  const geometry = () => { const r = dial.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: Math.min(r.width, r.height) / 2 - 6 }; };
  const at = (e) => {
    const { cx, cy, R } = geometry();
    const dx = e.clientX - cx, dy = e.clientY - cy;
    const turn = ((Math.atan2(dx, -dy) / (Math.PI * 2)) + 1) % 1;   // 0 at the top, clockwise
    const [h, m] = parts();
    if (mode === 'h') {
      const n = Math.round(turn * 12) % 12;
      if (h12) write(n + (h >= 12 ? 12 : 0), m);
      else write(Math.hypot(dx, dy) < R * 0.64 ? (n === 0 ? 0 : n + 12) : (n === 0 ? 12 : n), m);
    } else write(h, Math.round(turn * 60) % 60);
  };
  dial.addEventListener('pointerdown', (e) => { if (e.button) return; capture(dial, e); dial.focus({ preventScroll: true }); drag = true; at(e); });
  dial.addEventListener('pointermove', (e) => { if (drag) at(e); });
  const up = () => { if (!drag) return; drag = false; if (mode === 'h') set('m'); };
  dial.addEventListener('pointerup', up); dial.addEventListener('pointercancel', up);
  dial.addEventListener('keydown', (e) => {
    const n = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Enter' && mode === 'h') { e.preventDefault(); set('m'); return; }
    if (!n) return;
    e.preventDefault();
    const [h, m] = parts();
    if (mode === 'h') write((h + n + 24) % 24, m); else write(h, (m + n + 60) % 60);
  });
  dial.addEventListener('focus', () => api.request()); dial.addEventListener('blur', () => api.request());
  picker.add(sync);
  paints(api).push((g) => {
    if (!picker.open) return;
    const { ctx, brand } = g;
    const r = g.rect(dial); if (!r || !r.w) return;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = Math.min(r.w, r.h) / 2 - 6;
    const [h, m] = parts();
    const inner = !h12 && mode === 'h' && (h === 0 || h > 12);
    const target = { a: mode === 'h' ? (h % 12) / 12 : m / 60, r: inner ? 0.56 : 0.84 };
    if (!hand) hand = { ...target };
    // Turn the shorter way round, and slide between the rings.
    const da = ((target.a - hand.a + 1.5) % 1) - 0.5;
    if (reduced.matches || (Math.abs(da) < 0.0015 && Math.abs(target.r - hand.r) < 0.003)) hand = { ...target };
    else { hand.a = (hand.a + da * 0.3 + 1) % 1; hand.r += (target.r - hand.r) * 0.3; g.again(); }
    ctx.save();
    ctx.fillStyle = alpha(brand.ink, 0.07); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    const ang = hand.a * Math.PI * 2 - Math.PI / 2, hx = cx + Math.cos(ang) * R * hand.r, hy = cy + Math.sin(ang) * R * hand.r;
    ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = brand.accent; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(hx, hy, 19, 0, Math.PI * 2); ctx.fill();
    const label = (n, t, ring, size) => {
      const a = (n / 12) * Math.PI * 2 - Math.PI / 2, x = cx + Math.cos(a) * R * ring, y = cy + Math.sin(a) * R * ring;
      const on = Math.hypot(x - hx, y - hy) < 16;
      text(ctx, t, x, y + 0.5, { size, weight: 600, color: on ? '#fff' : alpha(brand.ink, ring < 0.7 ? 0.65 : 0.95), align: 'center', font: brand.font });
    };
    if (mode === 'h') {
      for (let n = 0; n < 12; n++) label(n, String(n === 0 ? 12 : n), 0.84, 16);
      if (!h12) for (let n = 0; n < 12; n++) label(n, n === 0 ? '00' : String(n + 12), 0.56, 12.5);
    } else {
      for (let n = 0; n < 12; n++) label(n, pad(n * 5), 0.84, 16);
      if (m % 5) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx, hy, 3, 0, Math.PI * 2); ctx.fill(); }
    }
    if (dial.matches(':focus-visible')) { ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  });
}
// #endregion clock
