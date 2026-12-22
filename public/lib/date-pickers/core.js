// date-pickers/core.js: the shared parts of the pickers on /date-pickers/. Each picker is one drawable
// canvas that holds a whole designed card: the browser's own <input type="date|time|datetime-local|month">
// as the field (it keeps the value, typing, min, max, step, validity, reset and FormData), a grid of
// <button> elements for the days or times, and a submit button. The canvas paints the art under them and
// draws every element where CSS laid it out. Colours come from CSS custom properties on the canvas.
import { mount, supported, put, park, clamp, lerp, easeOut, back, reducedMotion } from '../stage-2d.js';
export { put, park, clamp, lerp, easeOut, back, reducedMotion };

// #region days
// Dates are whole days since 1970-01-01 in UTC, so daylight saving never moves a day.
export const toDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const toISO = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
export const isISO = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(toDay(v));
/** 0 is Monday, 6 is Sunday. */
export const weekdayOf = (day) => (((day + 3) % 7) + 7) % 7;
export function todayISO(now = new Date()) { const p = (n) => String(n).padStart(2, '0'); return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`; }
export const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
export const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const f = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o });
const F = { long: f({ weekday: 'long', day: 'numeric', month: 'long' }), short: f({ weekday: 'short', day: 'numeric', month: 'short' }), month: f({ month: 'long', year: 'numeric' }), mon: f({ month: 'short' }), wd: f({ weekday: 'short' }) };
export const say = (iso, how = 'long') => F[how].format(new Date(toDay(how === 'month' || how === 'mon' ? iso.slice(0, 7) + '-01' : iso) * 864e5));
export const hhmm = (min) => `${String(Math.floor((((min % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((min % 60) + 60) % 60).padStart(2, '0')}`;
export const minutesOf = (v) => { const m = /(\d{2}):(\d{2})/.exec(v ?? ''); return m ? +m[1] * 60 + +m[2] : NaN; };
/** A small, stable hash of a string, 0 to 1. The same date always gets the same made-up data. */
export function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; }
// #endregion days

// #region zones
/** What a wall-clock time in one IANA time zone is in another. Temporal, with an Intl fallback. */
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
  return { text: new Date(ms + offset(toZone, ms)).toISOString().slice(0, 16), instant: new Date(ms).toISOString(), via: 'Intl' };
}
// #endregion zones

/** CSS custom properties of an element. */
export function vars(el, names) { const s = getComputedStyle(el), out = {}; for (const n of names) out[n] = s.getPropertyValue('--' + n).trim() || '#888'; return out; }
/** The box CSS gave an element, in the canvas's CSS pixels. */
export function boxIn(canvas, el) { let x = 0, y = 0, n = el; while (n && n !== canvas) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; }
/** Write a field the way typing does: the value, then input and change. */
export function setValue(input, value) {
  if (input.value === value) return false;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}
export const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };

// #region card
/**
 * One canvas that holds a card. Subclasses give the markup and a paint(ctx, w, h, now) that returns true to
 * be painted again next frame.
 */
export class Card {
  constructor(canvas, html) {
    this.canvas = canvas;
    canvas.innerHTML = `<div class="dp-card">${html}</div>`;
    this.adopt(canvas.fields ?? []);
    this.form = canvas.closest('form');
    this.cache = new Map();
    this.$ = (sel) => canvas.querySelector(sel);
    this.$$ = (sel) => [...canvas.querySelectorAll(sel)];
    this.form?.addEventListener('reset', () => setTimeout(() => { if (!this.dead) this.sync(); }));
    addEventListener('pageshow', (e) => { if (e.persisted && !this.dead) this.sync(); });
  }
  // #region adopt
  /**
   * Use the page's own controls in place of the ones the card made. A date, time, datetime-local, month or week
   * input takes the place of the card's input of that type, in order. Anything else is matched by name
   * (and value, for a radio or checkbox), and a button takes the place of the card's submit button. The
   * page's attributes win: the card adds only the ones the page left out. The custom elements in
   * elements.js pass their children here as canvas.fields.
   */
  adopt(fields) {
    const typed = ['date', 'time', 'datetime-local', 'month', 'week'], taken = new Set();
    for (const el of fields) {
      const q = el.matches('button') ? '.dp-go'
        : typed.includes(el.type) ? `input[type="${el.type}"]`
        : `${el.localName}[name="${el.name}"]` + (el.matches('[type="radio"], [type="checkbox"]') ? `[value="${el.value}"]` : '');
      const mine = [...this.canvas.querySelectorAll(q)].find((x) => !taken.has(x) && !fields.includes(x));
      if (!mine) continue;
      taken.add(el);
      for (const a of mine.attributes) if (a.name === 'class') el.classList.add(...mine.classList); else if (!el.hasAttribute(a.name)) el.setAttribute(a.name, a.value);
      if (el.localName === 'select' && !el.options.length) el.append(...mine.children);
      // The text of the page's <label> becomes the caption of the card's field.
      const cap = el.dpCaption ??= [...(el.closest('label')?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ').trim(), span = mine.closest('.dp-field')?.querySelector('span');
      if (cap && span) span.textContent = cap;
      mine.replaceWith(el);
    }
  }
  // #endregion adopt
  start() {
    const paint = (ctx, w, h, now) => {
      if (this.cacheKey !== w + 'x' + h) { this.cache.clear(); this.cacheKey = w + 'x' + h; }
      const again = this.paint(ctx, w, h, now);
      this.paints = (this.paints ?? 0) + 1; this.paintedAt = performance.now(); this.paintTook = Math.round(this.paintedAt - now);
      return again;
    };
    // elements.js gives the card a <div> in place of the canvas when the browser can't draw elements.
    const drawn = this.canvas.localName === 'canvas';
    this.stage = drawn ? mount(this.canvas, paint, { onLost: () => this.onLost?.() }) : layer(this.canvas, paint, () => this.cache.clear());
    this.watchLoss(drawn);
    this.sync();
    return this;
  }
  // #region loss
  /**
   * When the canvas loses its context, send what the card was doing: how many paints it had made, how long
   * after the last one the loss came, and whether the canvas was the drawable one or the plain one under
   * the elements. I can't lose a canvas in the test browser, so this is how a phone tells me. The layered
   * card also gets a flat background while its canvas is lost, so the fields stay readable.
   */
  watchLoss(drawn) {
    const c = this.surface;
    let sent = 0;
    c.addEventListener('contextlost', () => {
      if (!drawn) this.canvas.classList.add('dp-art-lost');
      if (sent++ < 3) window.__gfx?.report?.('picker-lost', `${this.constructor.name} ${drawn ? 'drawable canvas' : 'plain canvas under elements'} lost`, {
        paints: this.paints ?? 0, sincePaint: this.paintedAt ? Math.round(performance.now() - this.paintedAt) : null, paintTook: this.paintTook ?? null,
        size: `${c.width}x${c.height}`, dpr: devicePixelRatio, visible: document.visibilityState, canvases: document.querySelectorAll('canvas').length,
      });
    });
    c.addEventListener('contextrestored', () => { this.canvas.classList.remove('dp-art-lost'); this.request(); });
  }
  // #endregion loss
  /** The canvas that holds the pixels: the card's own canvas, or the one under the elements. */
  get surface() { return this.stage?.surface ?? this.canvas; }
  request() { this.stage?.request(); }
  /** A cached box, for the many elements that don't move (days, slots). */
  box(el) { let b = this.cache.get(el); if (!b) this.cache.set(el, b = boxIn(this.canvas, el)); return b; }
  /** Draw an element at its CSS box, moved, scaled about its centre, or faded. */
  draw(ctx, el, { dx = 0, dy = 0, scale = 1, sy = scale, alpha = 1, live = false } = {}) {
    const b = live ? boxIn(this.canvas, el) : this.box(el);
    if (!b.w || !b.h) return b;
    if (scale === 1 && sy === 1 && alpha === 1) { put(ctx, el, b.x + dx, b.y + dy, b.w, b.h); return b; }
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(b.x + dx + b.w / 2, b.y + dy + b.h / 2); ctx.scale(scale, sy);
    put(ctx, el, -b.w / 2, -b.h / 2, b.w, b.h);
    ctx.restore();
    return b;
  }
  // #region guard
  /**
   * Keep a native date or time field from opening the system's own dialog on a touch: the picker is
   * already on screen in the card, and the dialog is only wanted when the card can't be drawn. Three things
   * stop it. On a touch screen the stylesheet takes the input out of hit testing, so the tap lands on its
   * label. The label's click is cancelled, so it isn't passed on to the input. And if a touch does reach
   * the input, it is read-only for that tap and its click is cancelled. A mouse and a keyboard still type
   * in the field. None of this runs when the card fell back to plain HTML.
   */
  guard(input, onTap) {
    const label = input.closest('label') ?? input;
    let touch = false;
    const live = () => touch && !this.stage?.plain;
    const release = () => { if (input.dataset.guard) { input.readOnly = false; delete input.dataset.guard; } };
    label.addEventListener('pointerdown', (e) => {
      touch = e.pointerType !== 'mouse';
      onTap?.();
      if (!live() || e.target !== input) return;
      // Read-only also bars the input from validation, so it's given back as soon as the tap is over.
      input.readOnly = true; input.dataset.guard = '1';
      setTimeout(() => { if (document.activeElement !== input) release(); }, 700);
    });
    label.addEventListener('click', (e) => { if (live()) e.preventDefault(); });
    input.addEventListener('blur', release);
  }
  // #endregion guard
  /**
   * True for a press on a part of the card that the canvas paints itself (a graph, a strip, a row of dots).
   * The target there is the canvas or the empty box that reserves the space, never a control.
   */
  bare(e) { return !e.target.closest?.('button, input, select, label, a'); }
  /** A copy of the pixels under an element, to slide or zoom away while what replaces it comes in. */
  snap(el) {
    if (!this.stage || this.stage.plain || reducedMotion()) return null;
    const c = this.surface, ghost = document.createElement('canvas'), b = boxIn(this.canvas, el), k = c.width / c.clientWidth;
    ghost.width = Math.max(1, Math.round(b.w * k)); ghost.height = Math.max(1, Math.round(b.h * k));
    ghost.getContext('2d').drawImage(c, Math.round(b.x * k), Math.round(b.y * k), ghost.width, ghost.height, 0, 0, ghost.width, ghost.height);
    return { ghost, b, t0: performance.now() };
  }
  sync() { this.request(); }
}
// #endregion card

// #region layer
/**
 * The same card in a browser with no HTML-in-canvas API, or after a canvas stayed lost. The root is a <div>
 * with the card's elements as ordinary children, and a plain canvas behind them takes everything the
 * card paints itself. The card's paint() runs unchanged: drawElementImage() is given to the context as a
 * function that, in place of drawing, moves the real element to where it would have been drawn, with a
 * CSS transform and opacity. An element that paint() didn't draw is hidden. Nothing raises a paint event
 * here, so the card is painted again after any input, change of attribute or resize.
 */
export function layer(root, paint, onResize) {
  const art = document.createElement('canvas');
  art.className = 'dp-art'; art.setAttribute('aria-hidden', 'true');
  // Out of flow from the first frame, with or without the stylesheet. In flow, the canvas made the root
  // taller, the observer below made the canvas taller, and one visit reached 490,000 pixels.
  art.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.prepend(art);
  const ctx = art.getContext('2d'), drawn = new Set(), styled = new WeakMap();
  let queued = 0, visible = true;
  const style = (el, transform, opacity, visibility) => {
    const key = transform + '|' + opacity + '|' + visibility;
    if (styled.get(el) === key) return;
    styled.set(el, key);
    el.style.transformOrigin = '0 0'; el.style.transform = transform; el.style.opacity = opacity; el.style.visibility = visibility;
  };
  ctx.drawElementImage = (el, x = 0, y = 0, w = el.offsetWidth, h = el.offsetHeight) => {
    const b = boxIn(root, el), k = art.width / art.clientWidth || 1;
    if (!b.w || !b.h) return;
    const m = new DOMMatrix().translate(-b.x, -b.y).scale(1 / k).multiply(ctx.getTransform()).translate(x, y).scale(w / b.w, h / b.h);
    const same = Math.abs(m.a - 1) + Math.abs(m.b) + Math.abs(m.c) + Math.abs(m.d - 1) < 1e-3 && Math.abs(m.e) + Math.abs(m.f) < 0.05;
    drawn.add(el);
    style(el, same ? '' : `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((n) => +n.toFixed(4)).join(',')})`, ctx.globalAlpha >= 0.999 ? '' : String(+ctx.globalAlpha.toFixed(3)), '');
  };
  const frame = (now) => {
    queued = 0;
    if (!art.clientWidth || !art.width) return;
    const k = art.width / art.clientWidth;
    ctx.reset(); ctx.scale(k, k);
    drawn.clear();
    const again = paint(ctx, art.clientWidth, art.clientHeight, now);
    // What the card didn't draw this frame isn't shown, as in the canvas. A part of a drawn element is.
    for (const el of root.querySelectorAll('[drawable]')) {
      if (drawn.has(el)) continue;
      let up = el.parentElement.closest('[drawable]'), part = false;
      while (up && root.contains(up)) { if (drawn.has(up)) { part = true; break; } up = up.parentElement.closest('[drawable]'); }
      if (!part) style(el, '', '', 'hidden');
    }
    watch.takeRecords();                       // the style changes above are the card's own
    if (again && visible) request();
  };
  const request = () => { if (!queued) queued = requestAnimationFrame(frame); };
  new ResizeObserver(() => {
    const w = Math.round(root.clientWidth * devicePixelRatio), h = Math.round(root.clientHeight * devicePixelRatio);
    if (!w || !h || w * h > 4e6) return;       // never past the site's limit for one canvas
    if (art.width !== w) art.width = w;
    if (art.height !== h) art.height = h;
    onResize?.(); request();
  }).observe(root);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) request(); }).observe(root);
  for (const type of ['pointerdown', 'pointerup', 'pointerover', 'pointerout', 'click', 'input', 'change', 'keydown', 'keyup', 'focusin', 'focusout', 'scroll', 'toggle']) root.addEventListener(type, request, { capture: true, passive: true });
  const watch = new MutationObserver((list) => { if (list.some((r) => r.attributeName !== 'style')) request(); });
  watch.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  return { ctx, canvas: root, surface: art, request, plain: false, layered: true };
}
// #endregion layer
export { supported };

// #region range
/**
 * A card with a month of day buttons and two date inputs: tap the first day, then the last. Subclasses
 * give cell(iso) for what a day shows, refuse(iso, end) for days that can't be picked, and validate().
 */
export class RangeCard extends Card {
  constructor(canvas, html, { today = todayISO(), single = false, sameDay = false } = {}) {
    super(canvas, html);
    Object.assign(this, { today, single, sameDay, phase: 'start', hover: null, band: { a: NaN, b: NaN }, pops: new Map(), shakes: new Map(), turn: null });
    [this.from, this.to] = this.$$('input[type="date"]');
    this.host = this.$('.dp-months');
    this.month = (isISO(this.from.value) ? this.from.value : today).slice(0, 7);
    this.build();
    canvas.addEventListener('click', (e) => {
      if (e.target.closest('.dp-prev')) return this.step(-1);
      if (e.target.closest('.dp-next')) return this.step(1);
      const d = e.target.closest('.dp-day');
      if (d && !this.from.matches(':disabled')) this.pick(d.dataset.date);
    });
    canvas.addEventListener('pointerover', (e) => { const d = e.target.closest?.('.dp-day'); this.hover = d && e.pointerType === 'mouse' ? d.dataset.date : null; this.request(); });
    canvas.addEventListener('pointerleave', () => { this.hover = null; this.request(); });
    canvas.addEventListener('keydown', (e) => this.key(e));
    this.guard(this.from, () => { this.phase = 'start'; this.request(); });
    this.guard(this.to, () => { if (isISO(this.from.value)) this.phase = 'end'; this.request(); });
    for (const input of [this.from, this.to]) input.addEventListener('input', () => { if (isISO(input.value)) this.show(input.value); this.sync(); });
  }

  // #region range-build
  build() {
    const ym = this.month, start = toDay(ym + '-01');
    let html = `<div class="dp-head"><button type="button" class="dp-prev" drawable aria-label="Previous month">‹</button>
      <div class="dp-title" drawable aria-live="polite">${say(ym, 'month')}</div>
      <button type="button" class="dp-next" drawable aria-label="Next month">›</button></div>
      <div class="dp-week" drawable aria-hidden="true">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}</div><div class="dp-grid">`;
    for (let i = 0; i < daysIn(ym); i++) {
      const iso = toISO(start + i), c = this.cell(iso);
      html += `<button type="button" class="dp-day" drawable tabindex="-1" data-date="${iso}" aria-label="${say(iso)}${c.label ? ', ' + c.label : ''}" ${c.attrs ?? ''}
        ${c.off ? 'disabled' : ''} ${i === 0 ? `style="grid-column-start:${weekdayOf(start) + 1}"` : ''}><b>${i + 1}</b>${c.html ?? ''}</button>`;
    }
    this.host.innerHTML = html + '</div>';
    this.days = [...this.host.querySelectorAll('.dp-day')];
    this.byDate = new Map(this.days.map((b) => [b.dataset.date, b]));
    this.chrome = [...this.host.querySelectorAll('.dp-prev, .dp-next, .dp-title, .dp-week')];
    this.cache.clear();
    this.rove();
    this.mark();
    this.onMonth?.(ym);
  }
  // #endregion range-build

  /** Change month: keep a copy of the old picture and slide it out while the new days slide in. */
  step(n, to = addMonths(this.month, n)) {
    if (to === this.month) return;
    if (this.stage && !this.stage.plain && !reducedMotion()) {
      const c = this.surface, ghost = document.createElement('canvas'), b = boxIn(this.canvas, this.host), k = c.width / c.clientWidth;
      ghost.width = Math.round(b.w * k); ghost.height = Math.round(b.h * k);
      ghost.getContext('2d').drawImage(c, Math.round(b.x * k), Math.round(b.y * k), ghost.width, ghost.height, 0, 0, ghost.width, ghost.height);
      this.turn = { ghost, t0: performance.now(), dir: to > this.month ? 1 : -1, b };
    }
    this.month = to;
    this.build();
    this.request();
  }
  show(iso) { this.step(0, iso.slice(0, 7)); }

  mark() {
    const a = isISO(this.from.value) ? toDay(this.from.value) : NaN, b = isISO(this.to.value) ? toDay(this.to.value) : NaN;
    for (const btn of this.days ?? []) {
      const d = toDay(btn.dataset.date), edge = d === a || d === b;
      if (edge && !btn.hasAttribute('data-edge')) this.pops.set(btn.dataset.date, performance.now());
      btn.toggleAttribute('data-in', d > a && d < b);
      btn.toggleAttribute('data-edge', edge);
      btn.setAttribute('aria-pressed', String(edge));
    }
  }
  rove(want = this.from.value) {
    const target = this.byDate.get(want) ?? this.byDate.get(this.today) ?? this.days.find((b) => !b.disabled) ?? this.days[0];
    for (const b of this.days) b.tabIndex = b === target ? 0 : -1;
    return target;
  }

  // #region range-pick
  /** A tap on a day. It writes the input, which fires input and change, and the rest follows from that. */
  pick(iso) {
    const a = isISO(this.from.value) ? toDay(this.from.value) : NaN, d = toDay(iso);
    const end = !this.single && this.phase === 'end' && (this.sameDay ? d >= a : d > a);
    const why = this.refuse?.(iso, end);
    if (why) { this.shakes.set(iso, performance.now()); this.tell?.(why, iso); this.request(); return why; }
    if (end) { setValue(this.to, iso); this.phase = 'start'; }
    else { this.from.value = ''; if (!this.single) setValue(this.to, ''); setValue(this.from, iso); this.phase = this.single ? 'start' : 'end'; }
    this.sync();
    this.rove(iso);
    return this.phase;
  }
  // #endregion range-pick

  key(e) {
    const btn = e.target.closest?.('.dp-day');
    if (!btn) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -30, PageDown: 30 };
    let d = toDay(btn.dataset.date);
    if (e.key in moves) d += moves[e.key]; else if (e.key === 'Home') d -= weekdayOf(d); else if (e.key === 'End') d += 6 - weekdayOf(d); else return;
    e.preventDefault();
    const iso = toISO(d);
    this.show(iso);
    this.rove(iso).focus({ preventScroll: true });
    this.hover = this.phase === 'end' ? iso : null;
    this.request();
  }

  sync() { this.validate?.(); this.mark(); this.after?.(); this.request(); }

  // #region range-paint
  /** The band, the discs and the days. Returns true while something is still moving. */
  paintMonth(ctx, now, c) {
    let again = false;
    const t = this.turn ? clamp((now - this.turn.t0) / 300) : 1, e = easeOut(t);
    if (this.turn && t >= 1) { this.turn.ghost.width = 0; this.turn = null; }
    if (this.turn) {
      const { ghost, b, dir } = this.turn;
      ctx.save(); ctx.globalAlpha = 1 - e; ctx.drawImage(ghost, b.x - e * dir * b.w * 0.3, b.y, b.w, b.h); ctx.restore();
      again = true;
    }
    ctx.save();
    if (this.turn) { ctx.globalAlpha = e; ctx.translate((1 - e) * this.turn.dir * this.turn.b.w * 0.3, 0); }
    this.under?.(ctx, now, c);
    // The band's two ends ease towards the chosen days. With a mouse it previews the day under the pointer.
    const a = isISO(this.from.value) ? toDay(this.from.value) : NaN;
    let b = isISO(this.to.value) ? toDay(this.to.value) : NaN;
    const preview = this.phase === 'end' && this.hover && toDay(this.hover) > a;
    if (preview) b = toDay(this.hover);
    for (const [end, target] of [['a', a], ['b', Number.isNaN(b) ? a : b]]) {
      if (Number.isNaN(target)) { this.band[end] = NaN; continue; }
      this.band[end] = Number.isNaN(this.band[end]) || reducedMotion() ? target : lerp(this.band[end], target, 0.24);
      if (Math.abs(this.band[end] - target) > 0.01) again = true; else this.band[end] = target;
    }
    if (!Number.isNaN(this.band.a) && this.band.b > this.band.a) this.drawBand(ctx, this.band.a, this.band.b, c.band, preview ? 0.5 : 1);
    for (const d of [a, isISO(this.to.value) ? toDay(this.to.value) : NaN]) {
      const el = Number.isNaN(d) ? null : this.byDate.get(toISO(d));
      if (!el) continue;
      const box = this.box(el), born = this.pops.get(el.dataset.date), p = born === undefined ? 1 : clamp((now - born) / 320);
      if (p < 1) again = true; else this.pops.delete(el.dataset.date);
      const r = (Math.min(box.w, box.h) / 2 - 2) * (reducedMotion() ? 1 : back(p));
      ctx.fillStyle = c.edge; ctx.beginPath(); ctx.arc(box.x + box.w / 2, box.y + box.h / 2, Math.max(0, r), 0, Math.PI * 2); ctx.fill();
    }
    for (const el of this.days) {
      const shook = this.shakes.get(el.dataset.date);
      let dx = 0;
      if (shook !== undefined) { const s = (now - shook) / 420; if (s >= 1) this.shakes.delete(el.dataset.date); else { dx = Math.sin(s * Math.PI * 6) * 6 * (1 - s); again = true; } }
      this.draw(ctx, el, { dx, alpha: this.fade?.(el) ?? 1 });
    }
    for (const el of this.chrome) this.draw(ctx, el);
    ctx.restore();
    return again;
  }
  /** One rounded bar per week row, from the middle of day a to the middle of day b. */
  drawBand(ctx, a, b, colour, alpha) {
    const rows = new Map();
    for (const el of this.days) {
      const d = toDay(el.dataset.date), lo = Math.max(d - 0.5, a), hi = Math.min(d + 0.5, b);
      if (hi <= lo) continue;
      const box = this.box(el), row = rows.get(box.y) ?? { x0: Infinity, x1: -Infinity, h: box.h, w: box.w };
      row.x0 = Math.min(row.x0, box.x + (lo - d + 0.5) * box.w); row.x1 = Math.max(row.x1, box.x + (hi - d + 0.5) * box.w); rows.set(box.y, row);
    }
    ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = colour;
    for (const [y, r] of rows) { const h = Math.min(r.h, r.w) - 4; rr(ctx, r.x0, y + (r.h - h) / 2, r.x1 - r.x0, h, h / 2); ctx.fill(); }
    ctx.restore();
  }
  // #endregion range-paint
}
// #endregion range

/** The field markup the cards share: a caption over a native input, drawn as one element. */
export const field = (cap, attrs, cls = '') => `<label class="dp-field ${cls}" drawable><span>${cap}</span><input ${attrs}></label>`;
