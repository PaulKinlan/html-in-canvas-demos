// stay-dates.js: date, time, datetime-local and month pickers drawn by a canvas, with the browser's own
// inputs underneath. The <input> elements hold the value, take typing, open the system picker, carry the
// constraints (min, max, step, required, setCustomValidity), take part in reset, restore and FormData. The
// canvas draws real <button> elements (styled by the page's own CSS) plus what CSS can't draw: a price
// field, the band of a stay, the sky behind time slots, a day timeline. Used by /date-pickers/.
//
//   const rates = hotelRates();                                   // nightly prices and rules, made up
//   const stay = new StayCalendar(canvas, { checkIn, checkOut, rates });
//   const slots = new ArrivalSlots(canvas2, timeInput);           // <input type="time" min max step>
//   const pickup = new FlightPickup(canvas3, dateTimeLocalInput, { date: checkIn, zone: 'Europe/Lisbon' });
//   const months = new MonthPrices(canvas4, monthInput, { rates });
//   checkStay(rates, '2027-01-08', '2027-01-09')  → { in: '', out: 'Stays starting on a Friday ...' }
//
// The canvas reads its colours from CSS custom properties on itself (--band, --band-ink, --heat-lo,
// --heat-hi, --bad, --sky-day, --sky-dusk, --sky-night), so a brand is a stylesheet and nothing else.
import { mount, put, clamp, lerp, easeOut, reducedMotion } from './stage-2d.js';

// #region days
// Dates are counted in whole days since 1970-01-01, in UTC, so daylight saving never moves a day.
export const toDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const toISO = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
export const isISO = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(toDay(v));
/** 0 is Monday, 6 is Sunday. 1970-01-01 was a Thursday. */
export const weekdayOf = (day) => (((day + 3) % 7) + 7) % 7;
export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
const monthStart = (iso) => iso.slice(0, 7) + '-01';
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const longDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
export const sayDate = (iso) => longDate.format(new Date(toDay(iso) * 864e5));
// #endregion days

// #region rates
/** A small, stable hash of a string, 0 to 1. The same date always gets the same price. */
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; }

/**
 * Made-up nightly rates and rules for one hotel, the kind a booking engine sends with its calendar:
 * a price per night, sold-out nights, a day with no arrivals (closed to arrival), a minimum stay that
 * depends on the arrival day, and a maximum stay.
 */
export function hotelRates({ currency = 'GBP', base = 92, today = todayISO(), horizon = 365 } = {}) {
  const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 0 });
  const first = toDay(today);
  return {
    currency, money, today, first, last: first + horizon,
    price(iso) {
      const day = toDay(iso), wd = weekdayOf(day);
      const season = Math.cos(((day % 365.25) / 365.25) * Math.PI * 2 - 3.4) * 26;   // dearer in summer
      const weekend = wd === 4 || wd === 5 ? 38 : 0;                                   // Friday and Saturday nights
      return Math.round(base + season + weekend + (hash(iso) - 0.5) * 24);
    },
    soldOut: (iso) => hash('sold' + iso) < 0.09,
    closedToArrival: (iso) => weekdayOf(toDay(iso)) === 6,                              // no arrivals on Sundays
    minStay: (iso) => (weekdayOf(toDay(iso)) >= 4 && weekdayOf(toDay(iso)) <= 5 ? 2 : 1),
    maxStay: 14,
  };
}

/** The reasons a stay can't be booked, one for each field. An empty string means the field is fine. */
export function checkStay(rates, inISO, outISO) {
  const r = { in: '', out: '', nights: 0, total: 0, soldNights: [] };
  if (!isISO(inISO)) return r;
  const a = toDay(inISO);
  if (rates.soldOut(inISO)) r.in = `${sayDate(inISO)} is sold out.`;
  else if (rates.closedToArrival(inISO)) r.in = 'This hotel doesn\'t take arrivals on Sundays.';
  if (!isISO(outISO)) return r;
  const b = toDay(outISO);
  if (b <= a) return r;                                       // the input's own min (rangeUnderflow) says this
  r.nights = b - a;
  for (let d = a; d < b; d++) { const iso = toISO(d); r.total += rates.price(iso); if (d > a && rates.soldOut(iso)) r.soldNights.push(iso); }
  if (r.soldNights.length) r.out = `The night of ${sayDate(r.soldNights[0])} is sold out${r.soldNights.length > 1 ? `, and ${r.soldNights.length - 1} more` : ''}.`;
  else if (r.nights < rates.minStay(inISO)) r.out = `Stays starting on a ${['Friday', 'Saturday'][weekdayOf(a) - 4] ?? 'that day'} are at least ${rates.minStay(inISO)} nights.`;
  else if (r.nights > rates.maxStay) r.out = `Stays are at most ${rates.maxStay} nights.`;
  return r;
}
// #endregion rates

/** CSS custom properties of an element, read once per paint. */
function vars(el, names) {
  const s = getComputedStyle(el), out = {};
  for (const n of names) out[n] = s.getPropertyValue('--' + n).trim() || null;
  return out;
}
/** The box of an element inside the canvas, from its CSS layout (not from where it was last drawn). */
function boxIn(canvas, el) {
  let x = 0, y = 0, n = el;
  while (n && n !== canvas) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
/** Tell the page that a field changed, the way typing into it would. */
function setValue(input, value) {
  if (input.value === value) return false;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}
const disabledOf = (input) => input.matches(':disabled') || input.readOnly;

// #region stay
/**
 * A calendar of nights with prices, drawn by a 2D canvas, for two <input type="date"> elements.
 * Tap the first night, then the day you leave. The canvas paints a price field under the days, the band
 * of the stay, the nights that make it invalid, and moves the days in when the month changes.
 */
export class StayCalendar {
  constructor(canvas, { checkIn, checkOut, rates = hotelRates(), months = 0 } = {}) {
    Object.assign(this, { canvas, checkIn, checkOut, rates, fixedMonths: months });
    this.phase = 'start';
    this.hover = null;
    this.band = { a: NaN, b: NaN };
    this.born = 0; this.dir = 1;
    this.shakes = new Map();
    this.first = monthStart(isISO(checkIn.value) ? checkIn.value : rates.today).slice(0, 7);
    canvas.classList.add('stay-canvas');
    this.#build();
    this.stage = mount(canvas, (ctx, w, h, t) => this.#paint(ctx, w, h, t));
    canvas.addEventListener('click', (e) => this.#click(e));
    canvas.addEventListener('pointerover', (e) => { const d = e.target.closest?.('.sd-day'); this.hover = d && e.pointerType === 'mouse' ? d.dataset.date : null; this.stage.request(); });
    canvas.addEventListener('pointerleave', () => { this.hover = null; this.stage.request(); });
    canvas.addEventListener('keydown', (e) => this.#key(e));
    for (const input of [checkIn, checkOut]) input.addEventListener('input', () => this.sync({ follow: input }));
    checkIn.form?.addEventListener('reset', () => setTimeout(() => { this.phase = 'start'; this.sync({ follow: checkIn }); }));
    addEventListener('pageshow', () => this.sync({ follow: checkIn }));
    new ResizeObserver(() => { if (this.#count() !== this.shown) this.#build(); }).observe(canvas);
    // A <fieldset disabled> disables the inputs and, because the canvas is inside it, the day buttons too.
    // The canvas only needs to repaint, which a style change of its children already asks for.
    this.sync();
  }

  #count() { return this.fixedMonths || (this.canvas.clientWidth >= 620 ? 2 : 1); }

  // #region stay-build
  #build() {
    this.shown = this.#count();
    const { rates } = this, cells = [];
    // position: absolute computes to static on a child of a layoutsubtree canvas in Chromium 157, so the
    // previous and next buttons sit in a grid row of their own month, beside its title.
    let html = `<div class="sd-months" style="--count:${this.shown}">`;
    for (let m = 0; m < this.shown; m++) {
      const ym = addMonths(this.first, m), start = toDay(ym + '-01');
      const prev = m === 0 ? '<button type="button" class="sd-nav sd-prev" drawable aria-label="Previous month">‹</button>' : '<span></span>';
      const next = m === this.shown - 1 ? '<button type="button" class="sd-nav sd-next" drawable aria-label="Next month">›</button>' : '<span></span>';
      html += `<div class="sd-month"><div class="sd-head">${prev}<div class="sd-title" drawable>${monthName.format(new Date(start * 864e5))}</div>${next}</div>
        <div class="sd-week" drawable aria-hidden="true">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<span>${d}</span>`).join('')}</div><div class="sd-grid">`;
      const low = Math.min(...Array.from({ length: daysIn(ym) }, (_, i) => toISO(start + i)).filter((d) => toDay(d) >= rates.first && !rates.soldOut(d)).map((d) => rates.price(d)));
      for (let i = 0; i < daysIn(ym); i++) {
        const iso = toISO(start + i), day = start + i, price = rates.price(iso);
        const past = day < rates.first || day > rates.last, sold = rates.soldOut(iso), cta = rates.closedToArrival(iso);
        const label = `${sayDate(iso)}, ${past ? 'not bookable' : sold ? 'sold out' : rates.money.format(price) + ' a night'}${cta && !past ? ', no arrivals' : ''}`;
        html += `<button type="button" class="sd-day" drawable tabindex="-1" data-date="${iso}" aria-label="${label}"
          ${i === 0 ? `style="grid-column-start:${weekdayOf(day) + 1}"` : ''}
          ${past ? 'data-past' : ''} ${sold ? 'data-sold' : ''} ${cta ? 'data-cta' : ''} ${price === low && !past && !sold ? 'data-low' : ''}>
          <span class="sd-n">${i + 1}</span><span class="sd-p">${past ? '' : sold ? 'full' : rates.money.format(price)}</span></button>`;
        cells.push(iso);
      }
      html += '</div></div>';
    }
    this.canvas.innerHTML = html + '</div>';
    this.days = [...this.canvas.querySelectorAll('.sd-day')];
    this.byDate = new Map(this.days.map((b) => [b.dataset.date, b]));
    this.others = [...this.canvas.querySelectorAll('.sd-title, .sd-week, .sd-nav')];
    this.boxes = null;
    this.heat = null;
    this.born = performance.now();
    this.#roving();
    this.#mark();
    this.stage?.request();
  }
  // #endregion stay-build

  /** Show the month of a date, and move the days in from the side it came from. */
  show(iso) {
    const ym = iso.slice(0, 7), last = addMonths(this.first, this.shown - 1);
    if (ym >= this.first && ym <= last) return false;
    this.dir = ym > this.first ? 1 : -1;
    this.first = ym > last ? addMonths(ym, 1 - this.shown) : ym;
    this.#build();
    return true;
  }
  step(n) { this.dir = Math.sign(n); this.first = addMonths(this.first, n); this.#build(); }

  /** Read both inputs again: after typing, reset, a restore from the back button, or a script. */
  sync({ follow } = {}) {
    const v = follow?.value;
    if (follow && isISO(v)) this.show(v);
    this.validate();
    this.#mark();
    this.stage?.request();
  }

  // #region stay-validate
  validate() {
    const { checkIn, checkOut, rates } = this;
    checkIn.min = rates.today; checkIn.max = toISO(rates.last);
    checkOut.min = isISO(checkIn.value) ? toISO(toDay(checkIn.value) + 1) : toISO(rates.first + 1);
    checkOut.max = toISO(rates.last + 1);
    const r = checkStay(rates, checkIn.value, checkOut.value);
    checkIn.setCustomValidity(r.in);
    checkOut.setCustomValidity(r.out);
    this.result = r;
    return r;
  }
  // #endregion stay-validate

  #mark() {
    const a = isISO(this.checkIn.value) ? toDay(this.checkIn.value) : NaN;
    const b = isISO(this.checkOut.value) ? toDay(this.checkOut.value) : NaN;
    for (const btn of this.days ?? []) {
      const d = toDay(btn.dataset.date);
      btn.toggleAttribute('data-in', d > a && d < b);
      btn.toggleAttribute('data-edge', d === a || d === b);
      btn.setAttribute('aria-pressed', String(d === a || d === b));
      btn.toggleAttribute('data-bad', (this.result?.soldNights ?? []).includes(btn.dataset.date));
    }
  }

  #roving(focus) {
    const want = focus ?? this.checkIn.value;
    const target = this.byDate.get(want) ?? this.byDate.get(this.rates.today) ?? this.days.find((b) => !b.hasAttribute('data-past')) ?? this.days[0];
    for (const b of this.days) b.tabIndex = b === target ? 0 : -1;
    return target;
  }

  // #region stay-pick
  #click(e) {
    if (e.target.closest('.sd-prev')) return this.step(-1);
    if (e.target.closest('.sd-next')) return this.step(1);
    const btn = e.target.closest('.sd-day');
    if (!btn || disabledOf(this.checkIn)) return;
    this.pick(btn.dataset.date);
  }

  /** The tap on a day. The first tap is the night you arrive, the second the day you leave. */
  pick(iso) {
    const btn = this.byDate.get(iso), day = toDay(iso), a = isISO(this.checkIn.value) ? toDay(this.checkIn.value) : NaN;
    if (btn?.hasAttribute('data-past')) { this.shakes.set(iso, performance.now()); this.stage.request(); return 'past'; }
    if (this.phase === 'start' || !(day > a)) {
      // A sold-out night can't start a stay. Shake it. (Typing it into the field is allowed, and invalid.)
      if (this.rates.soldOut(iso)) { this.shakes.set(iso, performance.now()); this.stage.request(); return 'sold'; }
      setValue(this.checkIn, iso);
      setValue(this.checkOut, '');
      this.phase = 'end';
    } else {
      // The day you leave can be a sold-out day: you don't sleep there. Sold-out nights in between are
      // allowed here and reported by validate(), because typing can make the same stay anyway.
      setValue(this.checkOut, iso);
      this.phase = 'start';
    }
    this.sync();
    this.#roving(iso);
    return this.phase;
  }
  // #endregion stay-pick

  #key(e) {
    const btn = e.target.closest?.('.sd-day');
    if (!btn) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -30, PageDown: 30 };
    let d = toDay(btn.dataset.date);
    if (e.key in moves) d += moves[e.key];
    else if (e.key === 'Home') d -= weekdayOf(d);
    else if (e.key === 'End') d += 6 - weekdayOf(d);
    else if (e.key === 'Escape') { this.phase = 'start'; this.hover = null; this.stage.request(); return; }
    else return;
    e.preventDefault();
    const iso = toISO(d);
    this.show(iso);
    const next = this.#roving(iso);
    next.focus({ preventScroll: true });
    this.hover = this.phase === 'end' ? iso : null;
    this.stage.request();
  }

  // #region stay-paint
  #paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['band', 'band-ink', 'heat-lo', 'heat-hi', 'bad', 'line']);
    const key = [w, h, this.first, c['heat-lo'], c['heat-hi']].join();
    if (!this.boxes || this.boxesKey !== key) { this.boxes = new Map([...this.days, ...this.others].map((el) => [el, boxIn(this.canvas, el)])); this.boxesKey = key; this.heat = null; }
    if (!this.heat) this.heat = this.#heat(w, h, c);
    const off = disabledOf(this.checkIn) && disabledOf(this.checkOut);
    let again = false;

    ctx.save();
    if (off) ctx.filter = 'grayscale(1) opacity(.55)';
    // 1. The price field: cheap nights in one colour, dear nights in the other, blurred together.
    ctx.globalAlpha = 0.55;
    ctx.drawImage(this.heat, 0, 0, w, h);
    ctx.globalAlpha = 1;

    // 2. The band of the stay. Its two ends ease towards the chosen days.
    const a = isISO(this.checkIn.value) ? toDay(this.checkIn.value) : NaN;
    let b = isISO(this.checkOut.value) ? toDay(this.checkOut.value) : NaN;
    const preview = this.phase === 'end' && this.hover && toDay(this.hover) > a;
    if (preview) b = toDay(this.hover);
    const k = reducedMotion() ? 1 : 0.22;
    for (const [end, target] of [['a', a], ['b', Number.isNaN(b) ? a : b]]) {
      if (Number.isNaN(target)) { this.band[end] = NaN; continue; }
      this.band[end] = Number.isNaN(this.band[end]) ? target : lerp(this.band[end], target, k);
      if (Math.abs(this.band[end] - target) > 0.01) again = true; else this.band[end] = target;
    }
    if (!Number.isNaN(this.band.a)) this.#band(ctx, this.band.a, this.band.b, c.band, preview ? 0.45 : 0.9);
    // Sold-out nights inside the stay pulse in the warning colour.
    for (const iso of this.result?.soldNights ?? []) {
      const box = this.boxes.get(this.byDate.get(iso));
      if (!box) continue;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(now / 160);
      ctx.fillStyle = c.bad || '#c62828';
      ctx.beginPath(); ctx.roundRect(box.x + 2, box.y + box.h * 0.14, box.w - 4, box.h * 0.72, 8); ctx.fill();
      again = true;
    }
    ctx.globalAlpha = 1;
    // Discs under the two chosen days.
    for (const d of [a, isISO(this.checkOut.value) ? toDay(this.checkOut.value) : NaN]) {
      if (Number.isNaN(d)) continue;
      const box = this.boxes.get(this.byDate.get(toISO(d)));
      if (!box) continue;
      ctx.fillStyle = c['band-ink'] || '#000';
      ctx.beginPath(); ctx.roundRect(box.x + 3, box.y + 3, box.w - 6, box.h - 6, Math.min(box.w, box.h) / 2.4); ctx.fill();
    }

    // 3. The days. They slide in after a month change, shake when refused, and sold-out days are drawn grey.
    const t0 = this.born;
    this.days.forEach((el, i) => {
      const box = this.boxes.get(el);
      const t = reducedMotion() ? 1 : clamp((now - t0 - i * 9) / 320);
      if (t < 1) again = true;
      let dx = (1 - easeOut(t)) * 28 * this.dir;
      const shook = this.shakes.get(el.dataset.date);
      if (shook !== undefined) {
        const s = (now - shook) / 420;
        if (s >= 1) this.shakes.delete(el.dataset.date); else { dx += Math.sin(s * Math.PI * 6) * 7 * (1 - s); again = true; }
      }
      ctx.save();
      ctx.globalAlpha = easeOut(t) * (el.hasAttribute('data-past') ? 0.35 : 1);
      if (el.hasAttribute('data-sold') && !el.hasAttribute('data-edge')) ctx.filter = (off ? 'grayscale(1) opacity(.55) ' : '') + 'grayscale(1) opacity(.6)';
      put(ctx, el, box.x + dx, box.y, box.w, box.h);
      ctx.restore();
    });
    for (const el of this.others) { const box = this.boxes.get(el); put(ctx, el, box.x, box.y, box.w, box.h); }
    ctx.restore();
    return again;
  }

  /** The band from the middle of day a to the middle of day b, one rounded bar for each week row. */
  #band(ctx, a, b, colour, alpha) {
    const rows = new Map();
    for (const el of this.days) {
      const d = toDay(el.dataset.date), lo = Math.max(d - 0.5, a), hi = Math.min(d + 0.5, b);
      if (hi <= lo) continue;
      const box = this.boxes.get(el), x0 = box.x + (lo - (d - 0.5)) * box.w, x1 = box.x + (hi - (d - 0.5)) * box.w;
      const row = rows.get(box.y) ?? { x0: Infinity, x1: -Infinity, h: box.h };
      row.x0 = Math.min(row.x0, x0); row.x1 = Math.max(row.x1, x1); rows.set(box.y, row);
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour || '#8884';
    for (const [y, r] of rows) { ctx.beginPath(); ctx.roundRect(r.x0, y + r.h * 0.14, r.x1 - r.x0, r.h * 0.72, r.h * 0.36); ctx.fill(); }
    ctx.restore();
  }

  /** The price field, drawn once per month and size into a small plain canvas and blurred there. */
  #heat(w, h, c) {
    const q = 4, small = document.createElement('canvas');
    small.width = Math.max(1, Math.ceil(w / q)); small.height = Math.max(1, Math.ceil(h / q));
    const sctx = small.getContext('2d');
    const prices = this.days.filter((el) => !el.hasAttribute('data-past') && !el.hasAttribute('data-sold')).map((el) => this.rates.price(el.dataset.date));
    const lo = Math.min(...prices), hi = Math.max(...prices);
    sctx.filter = 'blur(3px)';
    for (const el of this.days) {
      if (el.hasAttribute('data-past') || el.hasAttribute('data-sold')) continue;
      const box = this.boxes.get(el), t = hi > lo ? (this.rates.price(el.dataset.date) - lo) / (hi - lo) : 0;
      // Mix the two colours by drawing both, so any CSS colour syntax works without parsing it.
      sctx.globalAlpha = 1 - t; sctx.fillStyle = c['heat-lo'] || '#2e7d32'; sctx.fillRect(box.x / q, box.y / q, box.w / q, box.h / q);
      sctx.globalAlpha = t; sctx.fillStyle = c['heat-hi'] || '#c62828'; sctx.fillRect(box.x / q, box.y / q, box.w / q, box.h / q);
    }
    return small;
  }
  // #endregion stay-paint
}
// #endregion stay

// #region times
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const minutesOf = (v) => { const m = /^(\d{2}):(\d{2})/.exec(v ?? ''); return m ? +m[1] * 60 + +m[2] : NaN; };
/** Colour of the sky at a time of day, as weights of three CSS colours (day, dusk, night). */
function skyWeights(min) {
  const h = min / 60;
  const day = clamp(1 - Math.abs(h - 13) / 5), night = clamp((Math.abs(h - 13) - 6) / 3);
  return { day, dusk: clamp(1 - day - night), night };
}
// #endregion times

// #region slots
/**
 * Arrival time slots for an <input type="time">, made from its min, max and step. The canvas paints the
 * sky of each slot's time behind it and moves a sun (or a moon after dark) to the chosen slot.
 */
export class ArrivalSlots {
  constructor(canvas, input, { busy = [] } = {}) {
    Object.assign(this, { canvas, input, busy: new Set(busy) });
    // The first slot is the opening time. min can be raised later (arriving today), which disables slots.
    this.opens = input.dataset.first || input.min || '00:00';
    this.sun = { x: NaN, y: NaN };
    canvas.classList.add('slot-canvas');
    this.stage = mount(canvas, (ctx, w, h, t) => this.#paint(ctx, w, h, t));
    canvas.addEventListener('click', (e) => { const b = e.target.closest('.ts-slot'); if (b && !b.disabled && !disabledOf(input)) { setValue(input, b.dataset.time); this.sync(); } });
    input.addEventListener('input', () => this.sync());
    input.form?.addEventListener('reset', () => setTimeout(() => this.sync()));
    // min and max can change from outside (the arrival day decides the earliest slot), so watch them.
    new MutationObserver(() => this.#build()).observe(input, { attributes: true, attributeFilter: ['min', 'max', 'step'] });
    this.#build();
  }

  #build() {
    const lo = minutesOf(this.opens) || 0, hi = minutesOf(this.input.max) || 1439, step = (+this.input.step || 1800) / 60;
    const min = minutesOf(this.input.min);
    const key = [lo, hi, step, min].join();
    if (key === this.key) return;
    this.key = key;
    let html = '';
    for (let m = lo; m <= hi; m += step) {
      const t = hhmm(m), early = m < min;
      html += `<button type="button" class="ts-slot" drawable data-time="${t}" ${early ? 'disabled' : ''} ${this.busy.has(t) ? 'data-busy' : ''}
        aria-label="${t}${early ? ', too early' : this.busy.has(t) ? ', the desk is busy' : ''}">${t}${this.busy.has(t) ? '<small>busy</small>' : ''}</button>`;
    }
    this.canvas.innerHTML = `<div class="ts-grid">${html}</div>`;
    this.slots = [...this.canvas.querySelectorAll('.ts-slot')];
    this.boxes = null;
    this.sync();
  }

  sync() {
    for (const b of this.slots) b.setAttribute('aria-pressed', String(b.dataset.time === this.input.value.slice(0, 5)));
    this.stage.request();
  }

  #paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['sky-day', 'sky-dusk', 'sky-night', 'sun', 'moon']);
    if (!this.boxes || this.boxesW !== w) { this.boxes = new Map(this.slots.map((el) => [el, boxIn(this.canvas, el)])); this.boxesW = w; }
    const off = disabledOf(this.input);
    let again = false;
    ctx.save();
    if (off) ctx.filter = 'grayscale(1) opacity(.55)';
    // The sky of each slot, mixed from three brand colours.
    for (const el of this.slots) {
      const box = this.boxes.get(el), wts = skyWeights(minutesOf(el.dataset.time));
      for (const [name, wt] of Object.entries(wts)) {
        if (wt <= 0) continue;
        ctx.globalAlpha = wt * (el.disabled ? 0.3 : 0.9);
        ctx.fillStyle = c['sky-' + name] || '#888';
        ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 10); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // The sun or moon eases to the chosen slot. A slot the input can't hold (stepMismatch) gets no sun.
    const chosen = this.slots.find((el) => el.dataset.time === this.input.value.slice(0, 5));
    if (chosen) {
      const box = this.boxes.get(chosen), tx = box.x + box.w - 12, ty = box.y + 12, k = reducedMotion() ? 1 : 0.2;
      this.sun.x = Number.isNaN(this.sun.x) ? tx : lerp(this.sun.x, tx, k);
      this.sun.y = Number.isNaN(this.sun.y) ? ty : lerp(this.sun.y, ty, k);
      if (Math.hypot(this.sun.x - tx, this.sun.y - ty) > 0.3) again = true;
      const night = skyWeights(minutesOf(chosen.dataset.time)).night > 0.4;
      const glow = ctx.createRadialGradient(this.sun.x, this.sun.y, 2, this.sun.x, this.sun.y, 34);
      glow.addColorStop(0, night ? (c.moon || '#eef') : (c.sun || '#fc3'));
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(this.sun.x, this.sun.y, 34, 0, Math.PI * 2); ctx.fill();
    } else this.sun.x = this.sun.y = NaN;
    for (const el of this.slots) {
      const box = this.boxes.get(el);
      if (el.hasAttribute('data-busy')) {
        ctx.save(); ctx.setLineDash([4, 4]); ctx.lineDashOffset = -now / 60; ctx.strokeStyle = c['sky-night'] || '#000'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, 10); ctx.stroke(); ctx.restore();
        again = true;
      }
      put(ctx, el, box.x, box.y, box.w, box.h);
    }
    ctx.restore();
    return again;
  }
}
// #endregion slots

// #region zones
/**
 * What a wall-clock time in one IANA time zone is in another. A datetime-local value has no zone, so the
 * page decides whose clock it is. Temporal does this in one line; the fallback asks Intl for the offset.
 */
export function wallTimeIn(local, fromZone, toZone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local ?? '')) return null;
  if (globalThis.Temporal?.PlainDateTime) {
    const z = Temporal.PlainDateTime.from(local).toZonedDateTime(fromZone).withTimeZone(toZone);
    return { text: z.toPlainDateTime().toString({ smallestUnit: 'minute' }), instant: z.toInstant().toString(), via: 'Temporal' };
  }
  const offset = (zone, ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(ms).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
  };
  const wall = Date.parse(local + 'Z');
  let ms = wall - offset(fromZone, wall);
  ms = wall - offset(fromZone, ms);
  const there = new Date(ms + offset(toZone, ms)).toISOString().slice(0, 16);
  return { text: there, instant: new Date(ms).toISOString(), via: 'Intl' };
}
// #endregion zones

// #region flights
/** Made-up arrivals for a date: the same date always gets the same flights. */
export function flightsOn(iso) {
  const from = ['London', 'Paris', 'Madrid', 'Berlin', 'Dublin', 'Amsterdam', 'Rome', 'New York', 'São Paulo', 'Zurich', 'Brussels', 'Geneva'];
  return from.map((city, i) => {
    const h = hash(iso + city);
    const lands = 6 * 60 + Math.round((h * 16.5 * 60) / 5) * 5;          // 06:00 to 22:30
    return { code: `${['TP', 'BA', 'IB', 'LH', 'FR', 'KL', 'AZ', 'UA', 'LA', 'LX', 'SN', 'EZ'][i]}${100 + Math.round(hash(city + iso) * 899)}`, city, lands };
  }).sort((p, q) => p.lands - q.lands);
}

/**
 * A pickup time for an <input type="datetime-local">, chosen from the flights that land on the arrival day.
 * The canvas draws a 24 hour line with daylight, the flights as buttons where they land, and the pickup.
 */
export class FlightPickup {
  constructor(canvas, input, { date, zone = 'Europe/Lisbon', wait = 40 } = {}) {
    Object.assign(this, { canvas, input, date, zone, wait });
    this.mark = NaN;
    canvas.classList.add('flight-canvas');
    canvas.innerHTML = '<div class="fp-flights"></div><output class="fp-pickup" drawable></output>';
    this.box = canvas.querySelector('.fp-flights');
    this.out = canvas.querySelector('.fp-pickup');
    this.stage = mount(canvas, (ctx, w, h, t) => this.#paint(ctx, w, h, t));
    canvas.addEventListener('click', (e) => {
      const b = e.target.closest('.fp-flight');
      if (!b || disabledOf(input)) return;
      setValue(input, `${this.day}T${hhmm(this.pickupFor(+b.dataset.lands))}`);
      this.sync();
    });
    input.addEventListener('input', () => this.sync());
    date.addEventListener('input', () => this.sync({ carry: true }));
    input.form?.addEventListener('reset', () => setTimeout(() => this.sync()));
    this.sync();
  }

  /** The pickup for a landing time: the wait, rounded up to the input's step (a quarter of an hour). */
  pickupFor(lands) { const step = (+this.input.step || 60) / 60; return Math.ceil((lands + this.wait) / step) * step; }

  // #region flights-sync
  sync({ carry = false } = {}) {
    const day = isISO(this.date.value) ? this.date.value : this.date.min || todayISO();
    // The pickup has to be on the arrival day. min and max say so to the browser, which then reports
    // rangeUnderflow or rangeOverflow for anything typed outside it. step="900" asks for quarter hours.
    const old = this.input.value;
    this.input.min = `${day}T00:00`; this.input.max = `${day}T23:45`;
    if (carry && old && old.slice(0, 10) !== day) setValue(this.input, day + old.slice(10, 16));
    if (day !== this.day) {
      this.day = day;
      this.flights = flightsOn(day);
      this.box.innerHTML = this.flights.map((f) => `<button type="button" class="fp-flight" drawable data-lands="${f.lands}"
        aria-label="${f.code} from ${f.city}, lands ${hhmm(f.lands)}" title="${f.city}"><b>${f.code}</b><span>${hhmm(f.lands)}</span></button>`).join('');
      this.buttons = [...this.box.children];
    }
    const at = minutesOf(this.input.value.slice(11));
    for (const b of this.buttons) b.setAttribute('aria-pressed', String(this.pickupFor(+b.dataset.lands) === at));
    this.out.textContent = Number.isNaN(at) ? 'No pickup yet' : `Pickup ${hhmm(at)}`;
    this.stage.request();
  }
  // #endregion flights-sync

  // #region flights-paint
  #paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['sky-day', 'sky-dusk', 'sky-night', 'band', 'band-ink', 'line']);
    const pad = 16, axis = 58, x = (min) => pad + (min / 1440) * (w - pad * 2);
    const off = disabledOf(this.input);
    let again = false;
    ctx.save();
    if (off) ctx.filter = 'grayscale(1) opacity(.55)';
    // Daylight along the line: one gradient made from the sky colours at each hour.
    const g = ctx.createLinearGradient(x(0), 0, x(1440), 0);
    for (let hr = 0; hr <= 24; hr += 2) {
      const wts = skyWeights(hr * 60);
      const top = Object.entries(wts).sort((p, q) => q[1] - p[1])[0][0];
      g.addColorStop(hr / 24, c['sky-' + top] || '#888');
    }
    ctx.fillStyle = g; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.roundRect(x(0), axis - 24, x(1440) - x(0), 20, 8); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = c['band-ink'] || '#000'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (let hr = 0; hr <= 24; hr += 6) ctx.fillText(hhmm(hr * 60 % 1440).replace('00:00', hr ? '24:00' : '00:00'), x(hr * 60), axis + 12);
    // Each flight is placed in the first lane where it doesn't cover another, from where it lands.
    const lanes = [], top = axis + 20;
    for (const b of this.buttons) {
      const bw = b.offsetWidth, bh = b.offsetHeight, lands = +b.dataset.lands;
      let left = clamp(x(lands) - bw / 2, 4, w - bw - 4), lane = lanes.findIndex((end) => end < left - 4);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = left + bw;
      const y = top + lane * (bh + 6);
      ctx.strokeStyle = c.line || '#8888'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x(lands), axis - 4); ctx.lineTo(x(lands), y); ctx.stroke();
      put(ctx, b, left, y, bw, bh);
    }
    // The pickup: a marker on the line that eases to the chosen time, and the output drawn above it.
    const at = minutesOf(this.input.value.slice(11));
    if (!Number.isNaN(at)) {
      const tx = x(at), k = reducedMotion() ? 1 : 0.2;
      this.mark = Number.isNaN(this.mark) ? tx : lerp(this.mark, tx, k);
      if (Math.abs(this.mark - tx) > 0.3) again = true;
      ctx.fillStyle = c.band || '#08f';
      ctx.beginPath(); ctx.moveTo(this.mark, axis - 2); ctx.lineTo(this.mark - 7, axis + 10); ctx.lineTo(this.mark + 7, axis + 10); ctx.closePath(); ctx.fill();
      ctx.fillRect(this.mark - 1, 30, 2, h - 30);
    }
    const ow = this.out.offsetWidth, oh = this.out.offsetHeight;
    put(ctx, this.out, clamp((Number.isNaN(this.mark) ? w / 2 : this.mark) - ow / 2, 4, w - ow - 4), 2, ow, oh);
    ctx.restore();
    return again;
  }
  // #endregion flights-paint
}
// #endregion flights

// #region months
/**
 * Twelve months for an <input type="month">, each a button. Behind each one the canvas draws the lowest
 * and the average nightly price of that month as two bars that grow when the section is first drawn.
 */
export class MonthPrices {
  constructor(canvas, input, { rates = hotelRates(), count = 12 } = {}) {
    Object.assign(this, { canvas, input, rates });
    const first = rates.today.slice(0, 7);
    input.min = first; input.max = addMonths(first, count - 1);
    this.stats = Array.from({ length: count }, (_, i) => {
      const ym = addMonths(first, i), prices = [];
      for (let d = 1; d <= daysIn(ym); d++) { const iso = `${ym}-${String(d).padStart(2, '0')}`; if (toDay(iso) >= rates.first && !rates.soldOut(iso)) prices.push(rates.price(iso)); }
      return { ym, low: Math.min(...prices), avg: prices.reduce((s, p) => s + p, 0) / prices.length };
    });
    canvas.classList.add('month-canvas');
    canvas.innerHTML = `<div class="mp-grid">${this.stats.map((s) => `<button type="button" class="mp-month" drawable data-month="${s.ym}"
      aria-label="${monthName.format(new Date(toDay(s.ym + '-01') * 864e5))}, from ${rates.money.format(s.low)}">
      <b>${shortMonth.format(new Date(toDay(s.ym + '-01') * 864e5))}</b><span>from ${rates.money.format(s.low)}</span></button>`).join('')}</div>`;
    this.buttons = [...canvas.querySelectorAll('.mp-month')];
    this.grown = 0;
    this.stage = mount(canvas, (ctx, w, h, t) => this.#paint(ctx, w, h, t));
    canvas.addEventListener('click', (e) => { const b = e.target.closest('.mp-month'); if (b && !disabledOf(input)) { setValue(input, b.dataset.month); this.sync(); } });
    input.addEventListener('input', () => this.sync());
    input.form?.addEventListener('reset', () => setTimeout(() => this.sync()));
    this.sync();
  }

  sync() {
    for (const b of this.buttons) b.setAttribute('aria-pressed', String(b.dataset.month === this.input.value));
    this.stage.request();
  }

  #paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['heat-lo', 'heat-hi', 'band']);
    if (!this.grown) this.grown = now;
    const g = reducedMotion() ? 1 : easeOut((now - this.grown) / 900);
    const top = Math.max(...this.stats.map((s) => s.avg)), bottom = Math.min(...this.stats.map((s) => s.low)) * 0.8;
    const off = disabledOf(this.input);
    ctx.save();
    if (off) ctx.filter = 'grayscale(1) opacity(.55)';
    this.buttons.forEach((el, i) => {
      const s = this.stats[i], box = boxIn(this.canvas, el);
      const bar = (v) => ((v - bottom) / (top - bottom)) * (box.h - 8) * g;
      ctx.globalAlpha = 0.22; ctx.fillStyle = c['heat-hi'] || '#c62828';
      ctx.fillRect(box.x + box.w * 0.55, box.y + box.h - 4 - bar(s.avg), box.w * 0.35, bar(s.avg));
      ctx.globalAlpha = 0.4; ctx.fillStyle = c['heat-lo'] || '#2e7d32';
      ctx.fillRect(box.x + box.w * 0.1, box.y + box.h - 4 - bar(s.low), box.w * 0.35, bar(s.low));
      ctx.globalAlpha = 1;
      if (el.getAttribute('aria-pressed') === 'true') { ctx.strokeStyle = c.band || '#08f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(box.x + 1.5, box.y + 1.5, box.w - 3, box.h - 3, 10); ctx.stroke(); }
      put(ctx, el, box.x, box.y, box.w, box.h);
    });
    ctx.restore();
    return g < 1;
  }
}
// #endregion months
