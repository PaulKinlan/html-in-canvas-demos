// date-pickers/repeat.js: how often something repeats, the "custom" screen of a calendar app. A start date,
// an optional last date, a number and a unit, and the days of the week. The canvas shows what the rule
// means: twelve weeks of days with every occurrence on them. A hidden input carries the RRULE.
import { Card, field, vars, boxIn, rr, setValue, clamp, back, toDay, toISO, isISO, weekdayOf, todayISO, daysIn, say, reducedMotion } from './core.js';

const WEEKS = 14, CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'], NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// #region repeat-rule
/** The days a rule lands on, from its start up to `until` or `horizon` days later. */
export function occurrences({ start, freq, every, days, until }, horizon = 366) {
  const a = toDay(start), end = Math.min(isISO(until) ? toDay(until) : Infinity, a + horizon), out = [];
  if (freq === 'DAILY') for (let d = a; d <= end; d += every) out.push(d);
  if (freq === 'WEEKLY') { const mon = a - weekdayOf(a); for (let w = 0; mon + w * 7 <= end; w += every) for (const k of days) { const d = mon + w * 7 + k; if (d >= a && d <= end) out.push(d); } }
  if (freq === 'MONTHLY') for (let n = 0; ; n += every) { const t = +start.slice(0, 4) * 12 + +start.slice(5, 7) - 1 + n, ym = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; if (toDay(ym + '-01') > end) break; if (+start.slice(8) <= daysIn(ym)) { const d = toDay(`${ym}-${start.slice(8)}`); if (d <= end) out.push(d); } }
  return out;
}
/** The same rule as an iCalendar RRULE, which is what calendar apps store. */
export function toRRule({ freq, every, days, until }) { return `FREQ=${freq}${every > 1 ? `;INTERVAL=${every}` : ''}${freq === 'WEEKLY' ? `;BYDAY=${days.map((d) => CODES[d]).join(',')}` : ''}${isISO(until) ? `;UNTIL=${until.replaceAll('-', '')}` : ''}`; }
// #endregion repeat-rule

export class RepeatCard extends Card {
  constructor(canvas, { today = todayISO(), start = today } = {}) {
    const wd = weekdayOf(toDay(start));
    super(canvas, `
      <div class="rt-top"><div class="rt-title" drawable><b>Pottery class</b><span>18:30, Clay Street Studio</span></div></div>
      <div class="dp-fields two">${field('First class', `type="date" name="start" required min="${today}" value="${start}"`)}${field('Last class', 'type="date" name="until"')}</div>
      <div class="dp-fields two rt-every"><label class="dp-field" drawable><span>Every</span><input type="number" name="every" min="1" max="12" value="1" required inputmode="numeric"></label>
        <label class="dp-field" drawable><span>Unit</span><select name="freq"><option value="DAILY">days</option><option value="WEEKLY" selected>weeks</option><option value="MONTHLY">months</option></select></label></div>
      <div class="rt-days" role="group" aria-label="On these days" drawable>${NAMES.map((n, i) => `<label><input type="checkbox" name="day" value="${CODES[i]}" ${i === wd ? 'checked' : ''} aria-label="${n}"><span>${n[0]}</span></label>`).join('')}</div>
      <div class="rt-map" role="img"></div>
      <input type="hidden" name="rrule">
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Save</button></div>`);
    const [from, until] = this.$$('input[type="date"]');
    Object.assign(this, { today, from, until, every: this.$('input[type="number"]'), freq: this.$('select'), boxes: this.$$('.rt-days input'), map: this.$('.rt-map'), rule: this.$('input[type="hidden"]'), sum: this.$('.dp-sum'), hits: [], changed: 0 });
    // #region repeat-tap
    // A tap on a day in the dots sets the field that was touched last: the first class, or the last one.
    // Tapping the last class again takes it away. The dots aren't elements, so the canvas works out the day.
    this.editing = 'start';
    this.guard(from, () => { this.editing = 'start'; this.request(); }); this.guard(until, () => { this.editing = 'until'; this.request(); });
    canvas.addEventListener('click', (e) => {
      if (!this.bare(e)) return;
      const r = canvas.getBoundingClientRect(), g = this.grid(), wk = Math.floor((e.clientX - r.left - g.x) / g.cw), k = Math.floor((e.clientY - r.top - g.y) / g.ch);
      if (wk < 0 || wk >= WEEKS || k < 0 || k > 6) return;
      const iso = toISO(g.mon + wk * 7 + k);
      if (iso < this.today) return;
      if (this.editing === 'until' && iso >= from.value) setValue(until, until.value === iso ? '' : iso);
      else { if (until.value && iso > until.value) setValue(until, ''); setValue(from, iso); this.editing = 'until'; }
    });
    // #endregion repeat-tap
    for (const type of ['input', 'change']) canvas.addEventListener(type, () => this.sync());
    this.start();
  }

  /** Where the dots are: fourteen weeks from this week, a column for each week and a row for each weekday. */
  grid() { const g = boxIn(this.canvas, this.map), t = toDay(this.today); return { x: g.x + 22, y: g.y + 18, cw: (g.w - 22) / WEEKS, ch: (g.h - 18) / 7, mon: t - weekdayOf(t), left: g.x, top: g.y }; }

  // #region repeat-validate
  validate() {
    const { from, until, freq, boxes } = this;
    until.min = from.value;                                      // rangeUnderflow if the last class is before the first
    for (const b of boxes) b.disabled = freq.value !== 'WEEKLY'; // disabled days leave the form data
    boxes[0].setCustomValidity(freq.value === 'WEEKLY' && !boxes.some((b) => b.checked) ? 'Choose at least one day.' : '');
  }
  // #endregion repeat-validate

  sync() {
    this.validate();
    const { from, until, every, freq, boxes } = this, ok = [from, until, every, boxes[0]].every((el) => el.validity.valid) && isISO(from.value);
    const rule = { start: from.value, freq: freq.value, every: clamp(+every.value || 1, 1, 12), days: boxes.flatMap((b, i) => (b.checked ? [i] : [])), until: until.value };
    const all = ok ? occurrences(rule) : [], key = JSON.stringify(rule);
    if (key !== this.key) { this.key = key; this.changed = performance.now(); }
    this.hits = all; this.rule.value = ok ? toRRule(rule) : '';
    const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month' }[rule.freq], bad = [from, until, every, boxes[0]].find((el) => !el.validity.valid);
    const on = rule.freq === 'WEEKLY' ? ` on ${rule.days.map((d) => NAMES[d]).join(', ').replace(/, ([^,]*)$/, ' and $1')}` : rule.freq === 'MONTHLY' ? ` on the ${+from.value.slice(8)}${['th', 'st', 'nd', 'rd'][+from.value.slice(8) % 10 < 4 && Math.floor(+from.value.slice(8) / 10) !== 1 ? +from.value.slice(8) % 10 : 0]}` : '';
    this.sum.classList.toggle('bad', !!bad);
    this.sum.innerHTML = bad ? bad.validationMessage : `<b>Every ${rule.every > 1 ? `${rule.every} ${unit}s` : unit}</b>${on}${isISO(rule.until) ? `, ${all.length} times until ${say(rule.until, 'short').split(' ').slice(1).join(' ')}` : ''}`;
    this.map.setAttribute('aria-label', all.length ? `Next: ${all.slice(0, 4).map((d) => say(toISO(d), 'short')).join(', ')}` : 'No classes');
    this.request();
  }

  // #region repeat-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'dot', 'soft', 'ink']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    for (const f of this.$$('.dp-fields')) { const b = boxIn(this.canvas, f); rr(ctx, b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke(); }
    for (const el of this.$$('.rt-title, .dp-field, .rt-days, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });
    // Fourteen weeks from this week: a column for each week, a row for each weekday. A class is a filled
    // dot, and after a change to the rule the dots arrive one after another, in date order.
    const { x: gx, y: gy, cw, ch, mon, left, top } = this.grid(), first = isISO(this.from.value) ? toDay(this.from.value) : NaN, last = isISO(this.until.value) ? toDay(this.until.value) : NaN;
    const hits = new Map(this.hits.map((d, i) => [d, i])), t = toDay(this.today), R = Math.min(cw, ch) / 2;
    // The field that a tap on the dots will set is underlined.
    const f = boxIn(this.canvas, (this.editing === 'until' ? this.until : this.from).closest('.dp-field'));
    ctx.fillStyle = c.edge; ctx.fillRect(f.x + 12, f.y + f.h - 3, f.w - 24, 2);
    ctx.font = '600 10px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillStyle = c.soft; ctx.textAlign = 'left';
    ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((d, i) => ctx.fillText(d, left, gy + i * ch + ch / 2));
    let again = false;
    for (let wk = 0; wk < WEEKS; wk++) {
      const iso = toISO(mon + wk * 7);
      if (wk === 0 || +iso.slice(8) <= 7) { ctx.fillStyle = c.soft; ctx.fillText(say(iso, 'mon'), gx + wk * cw, top + 7); }
      for (let k = 0; k < 7; k++) {
        const d = mon + wk * 7 + k, x = gx + wk * cw + cw / 2, y = gy + k * ch + ch / 2, i = hits.get(d);
        ctx.globalAlpha = d < t ? 0.4 : 1; ctx.fillStyle = c.dot; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
        if (i !== undefined) {
          const p = reducedMotion() ? 1 : clamp((now - this.changed - i * 28) / 260);
          if (p < 1) again = true;
          if (p > 0) { ctx.fillStyle = c.edge; ctx.beginPath(); ctx.arc(x, y, Math.max(0, R - 2) * back(p), 0, Math.PI * 2); ctx.fill(); }
        }
        if (d === first || d === last) { ctx.strokeStyle = c.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, Math.max(0, R), 0, Math.PI * 2); ctx.stroke(); }
      }
    }
    return again;
  }
  // #endregion repeat-paint
}
