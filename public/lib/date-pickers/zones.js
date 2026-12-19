// date-pickers/zones.js: one hour for a call in four cities. The value is an <input type="datetime-local">
// in the first city's time. Each city is a strip of its own 24 hours, lined up so that a column is one
// moment everywhere, and a native <input type="range"> under the strips is the handle that moves the column.
import { Card, field, vars, boxIn, rr, setValue, clamp, lerp, toDay, toISO, isISO, todayISO, say, hhmm, minutesOf, wallTimeIn, reducedMotion } from './core.js';

const CITIES = [['Europe/London', 'London'], ['America/New_York', 'New York'], ['Asia/Kolkata', 'Bengaluru'], ['Australia/Sydney', 'Sydney']];
// #region zones-rules
/** How good an hour of the day is for a call: 2 in working hours, 1 early or late, 0 asleep. */
export const hourScore = (mins) => (mins >= 540 && mins < 1080 ? 2 : mins >= 420 && mins < 1320 ? 1 : 0);
/** Every half hour of a day in the home zone, as the wall time in another zone. */
export function dayIn(date, home, zone) { return Array.from({ length: 48 }, (_, s) => { const z = wallTimeIn(`${date}T${hhmm(s * 30)}`, home, zone); return { date: z.text.slice(0, 10), mins: minutesOf(z.text.slice(11)) }; }); }
// #endregion zones-rules

export class ZonesCard extends Card {
  constructor(canvas, { today = todayISO(), start = '' } = {}) {
    super(canvas, `
      <div class="zn-top"><div class="zn-title" drawable><b>Team call</b><span>One hour, four cities</span></div></div>
      <div class="dp-fields one">${field('Starts, London time', `type="datetime-local" name="start" required step="1800" min="${today}T00:00" value="${start}"`)}</div>
      <div class="zn-rows">${CITIES.map(([zone, name]) => `<div class="zn-row" data-zone="${zone}"><div class="zn-who" drawable><b>${name}</b><output></output><i></i></div></div>`).join('')}</div>
      <label class="zn-scrub" drawable><input type="range" min="0" max="46" step="1" aria-label="Start time, in half hours from midnight in London"></label>
      <div class="zn-tools"><button type="button" class="dp-prev" drawable aria-label="The day before">‹</button><output class="zn-day" drawable></output><button type="button" class="dp-next" drawable aria-label="The day after">›</button><button type="button" class="zn-best" drawable>Find the kindest hour</button></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Send invite</button></div>`);
    Object.assign(this, { today, input: this.$('input[type="datetime-local"]'), range: this.$('input[type="range"]'), rows: this.$$('.zn-row'), sum: this.$('.dp-sum'), selX: NaN, clocks: null });
    if (!this.input.value) this.input.value = this.input.defaultValue = `${today}T10:00`;
    this.guard(this.input);
    this.input.addEventListener('input', () => this.sync());
    // #region zones-drag
    // The range input is the handle: a keyboard and a screen reader get it for nothing. A press or a drag on
    // the strips, which have no elements in them, sets the same input.
    this.range.addEventListener('input', () => this.set(+this.range.value));
    const slotAt = (e) => { const r = canvas.getBoundingClientRect(), b = this.strip(0), x = e.clientX - r.left - b.x, y = e.clientY - r.top; const all = this.strip(this.rows.length - 1); return y >= b.y && y <= all.y + all.h && x >= -8 && x <= b.w + 8 ? clamp(Math.round((x / b.w) * 48) - 1, 0, 46) : null; };
    let drag = false;
    canvas.addEventListener('pointerdown', (e) => { if (!this.bare(e)) return; const s = slotAt(e); if (s !== null) { drag = true; this.set(s); } });
    canvas.addEventListener('pointermove', (e) => { if (drag) { const s = slotAt(e); if (s !== null) this.set(s); } });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(type, () => { drag = false; });
    // #endregion zones-drag
    canvas.addEventListener('click', (e) => {
      if (e.target.closest('.zn-best')) this.set(this.best());
      // The day is changed with two buttons, because on a touch screen the field itself can't be tapped.
      const step = e.target.closest('.dp-prev') ? -1 : e.target.closest('.dp-next') ? 1 : 0;
      if (step) setValue(this.input, `${toISO(Math.max(toDay(this.today), toDay(this.date()) + step))}T${hhmm(this.slot * 30)}`);
    });
    this.start();
  }
  date() { const d = this.input.value.slice(0, 10); return isISO(d) ? d : this.today; }
  set(slot) { setValue(this.input, `${this.date()}T${hhmm(slot * 30)}`); }
  /** The box of a row's strip: the part of the row to the right of its name. */
  strip(i) { const row = this.box(this.rows[i]), who = this.box(this.rows[i].firstElementChild); return { x: who.x + who.w + 8, y: row.y + 5, w: row.x + row.w - who.x - who.w - 8, h: row.h - 10 }; }
  table() { const d = this.date(); if (this.clocks?.date !== d) this.clocks = { date: d, rows: CITIES.map(([zone]) => dayIn(d, CITIES[0][0], zone)) }; return this.clocks.rows; }
  /** The start that is kindest to everyone: the most cities at work for both half hours, the fewest asleep. */
  best() { const t = this.table(); let top = 0, at = 20; for (let s = 0; s < 47; s++) { const sc = t.reduce((sum, row) => sum + Math.min(hourScore(row[s].mins), hourScore(row[s + 1].mins)) ** 2, 0); if (sc > top) { top = sc; at = s; } } return at; }

  sync() {
    const { input } = this, v = input.value, ok = /T\d{2}:\d{2}/.test(v), slot = ok ? clamp(Math.round(minutesOf(v.slice(11)) / 30), 0, 46) : 20, t = this.table();
    this.slot = slot; this.range.value = slot;
    const asleep = [], work = [];
    this.rows.forEach((row, i) => {
      const at = t[i][slot];
      row.querySelector('output').textContent = hhmm(at.mins);
      row.querySelector('i').textContent = at.date === this.date() ? say(at.date, 'short').split(' ')[0] : `${say(at.date, 'short').split(' ')[0]}, ${at.date > this.date() ? 'next day' : 'day before'}`;
      const sc = Math.min(hourScore(at.mins), hourScore(t[i][slot + 1].mins));
      row.dataset.score = sc;
      (sc === 2 ? work : sc === 0 ? asleep : []).push(CITIES[i][1]);
    });
    this.$('.zn-day').textContent = say(this.date(), 'short'); this.$('.dp-prev').disabled = this.date() <= this.today;
    this.sum.classList.toggle('bad', !input.validity.valid);
    this.sum.innerHTML = !input.validity.valid ? input.validationMessage : `<b>${work.length} of ${CITIES.length}</b> in working hours${asleep.length ? `. ${asleep.join(' and ')} ${asleep.length > 1 ? 'are' : 'is'} asleep` : ''}`;
    this.request();
  }

  // #region zones-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'night', 'edge-hours', 'work', 'ink']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    const t = this.table(), colours = [c.night, c['edge-hours'], c.work];
    this.rows.forEach((row, i) => {
      // One city's day: 48 half hours coloured by what that city is doing, with its own clock along it.
      const b = this.strip(i), cw = b.w / 48;
      ctx.save(); rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.clip();
      t[i].forEach((at, s) => { ctx.fillStyle = colours[hourScore(at.mins)]; ctx.fillRect(b.x + s * cw, b.y, cw + 0.5, b.h); });
      ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      t[i].forEach((at, s) => {
        if (at.mins === 0 && s) { ctx.fillStyle = 'rgb(255 255 255 / .7)'; ctx.fillRect(b.x + s * cw - 1, b.y, 2, b.h); }
        if (at.mins % 180 === 0 && s > 1 && s < 46) { ctx.fillStyle = hourScore(at.mins) ? 'rgb(0 0 0 / .62)' : 'rgb(255 255 255 / .75)'; ctx.fillText(String(at.mins / 60).padStart(2, '0'), b.x + s * cw + (at.mins === 0 ? 9 : 0), b.y + b.h / 2 + 0.5); }
      });
      ctx.restore();
      this.draw(ctx, row.firstElementChild, { live: true });
    });
    // The column: one hour, the same moment in every row. It eases to where the range input is.
    const first = this.strip(0), last = this.strip(this.rows.length - 1), cw = first.w / 48, x = first.x + this.slot * cw;
    this.selX = Number.isNaN(this.selX) || reducedMotion() ? x : lerp(this.selX, x, 0.3);
    const again = Math.abs(this.selX - x) > 0.3; if (!again) this.selX = x;
    ctx.save(); ctx.shadowColor = 'rgb(0 0 0 / .35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    rr(ctx, this.selX - 1.5, first.y - 5, cw * 2 + 3, last.y + last.h - first.y + 10, 7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    rr(ctx, this.selX - 1.5, first.y - 5, cw * 2 + 3, last.y + last.h - first.y + 10, 7); ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5; ctx.stroke();
    for (const el of this.$$('.zn-title, .dp-field, .zn-scrub, .zn-best, .zn-day, .dp-prev, .dp-next, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });
    return again;
  }
  // #endregion zones-paint
}
