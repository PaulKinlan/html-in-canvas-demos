// date-pickers/fares.js: flight fares. Two <input type="date"> (the return one is disabled for a one-way
// trip), an <input type="month"> that pages the calendar, a fare on every day and a bar graph of the next
// eight weeks that can be tapped. After the outbound day is chosen the days show the price of the round trip.
import { RangeCard, field, toDay, toISO, isISO, weekdayOf, todayISO, addMonths, say, hash, vars, boxIn, rr, clamp, lerp } from './core.js';

// #region fares
export function fareTable({ today = todayISO() } = {}) {
  const leg = (iso, salt) => { const wd = weekdayOf(toDay(iso)); return Math.round(34 + (wd === 4 || wd === 6 ? 46 : wd === 5 ? 22 : 0) + hash(salt + iso) * 58 + Math.max(0, 14 - (toDay(iso) - toDay(today))) * 4); };
  return { today, out: (iso) => leg(iso, 'out'), back: (iso) => leg(iso, 'back'), money: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }) };
}
// #endregion fares

export class FareCard extends RangeCard {
  constructor(canvas, { fares = fareTable(), depart = '', back = '' } = {}) {
    const html = `
      <div class="fl-hero"><div class="fl-route" drawable><b>LIS</b><span>Lisbon</span></div><div class="fl-route end" drawable><b>LHR</b><span>London</span></div></div>
      <div class="fl-row"><div class="fl-trip" role="radiogroup" aria-label="Trip" drawable>
        <label><input type="radio" name="trip" value="return" checked><span>Return</span></label><label><input type="radio" name="trip" value="oneway"><span>One way</span></label></div>
        ${field('Month', 'type="month" name="month"', 'fl-month')}</div>
      <div class="dp-fields">${field('Depart', `type="date" name="depart" required value="${depart}"`)}${field('Return', `type="date" name="return" required value="${back}"`)}</div>
      <div class="fl-chart" role="img" aria-label="Fares for the next eight weeks"></div>
      <div class="dp-months"></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Search</button></div>`;
    FareCard.pending = fares;
    super(canvas, html, { today: fares.today });
    this.fares = fares;
    this.sum = this.$('.dp-sum'); this.monthIn = this.$('input[type="month"]'); this.chart = this.$('.fl-chart');
    this.monthIn.min = fares.today.slice(0, 7); this.monthIn.max = addMonths(this.monthIn.min, 11); this.monthIn.value = this.month;
    this.monthIn.addEventListener('input', () => { if (this.monthIn.value) this.step(0, this.monthIn.value); });
    this.guard(this.monthIn);
    canvas.addEventListener('change', (e) => { if (e.target.name === 'trip') this.sync(); });
    // The graph has no elements in it: the canvas maps a press on it to a day.
    const dayAt = (e) => { const r = canvas.getBoundingClientRect(), b = boxIn(canvas, this.chart), x = e.clientX - r.left - b.x, y = e.clientY - r.top - b.y; return x >= 0 && x <= b.w && y >= 0 && y <= b.h ? toISO(toDay(fares.today) + clamp(Math.floor((x / b.w) * FareCard.SPAN), 0, FareCard.SPAN - 1)) : null; };
    canvas.addEventListener('pointermove', (e) => { const d = e.target === canvas ? dayAt(e) : null; if (d !== this.scrub) { this.scrub = d; this.request(); } });
    canvas.addEventListener('pointerleave', () => { this.scrub = null; });
    canvas.addEventListener('click', (e) => { const d = e.target === canvas ? dayAt(e) : null; if (d) { this.show(d); this.pick(d); } });
    this.heights = [];
    this.start();
  }
  static SPAN = 56;
  onMonth(ym) { if (this.monthIn && this.monthIn.value !== ym) this.monthIn.value = ym; }

  /** The number a day shows: the outbound fare, or the round trip once the outbound day is chosen. */
  priceOf(iso) {
    const f = this.fares ?? FareCard.pending, a = this.from?.value;
    return this.phase === 'end' && isISO(a) && toDay(iso) >= toDay(a) ? f.out(a) + f.back(iso) : f.out(iso);
  }
  cell(iso) {
    const f = this.fares ?? FareCard.pending;
    if (toDay(iso) < toDay(f.today)) return { off: true };
    return { html: `<i>${f.money.format(this.priceOf(iso))}</i>`, label: f.money.format(this.priceOf(iso)) };
  }
  // #region fares-validate
  validate() {
    const oneWay = this.form?.elements.trip?.value === 'oneway' || this.$('input[value="oneway"]').checked;
    this.single = oneWay;
    if (oneWay) this.phase = 'start';
    // A disabled field takes no part in validation and is left out of FormData.
    this.to.disabled = oneWay;
    this.from.min = this.fares.today;
    this.to.min = isISO(this.from.value) ? this.from.value : this.fares.today;
  }
  // #endregion fares-validate
  after() {
    const f = this.fares, a = this.from.value, b = this.to.value;
    const shown = this.days.filter((el) => !el.disabled).map((el) => [el, this.priceOf(el.dataset.date)]);
    const low = Math.min(...shown.map(([, p]) => p));
    for (const [el, p] of shown) { el.querySelector('i').textContent = f.money.format(p); el.toggleAttribute('data-low', p <= low + 4); }
    const bad = this.from.validationMessage && !a ? '' : (this.to.disabled ? '' : b && this.to.validationMessage);
    this.sum.classList.toggle('bad', !!bad);
    this.sum.innerHTML = bad || (!isISO(a) ? 'Choose the day you fly out' : this.single ? `<b>${f.money.format(f.out(a))}</b> one way, ${say(a, 'short')}`
      : !isISO(b) ? 'Now the day you fly back' : `<b>${f.money.format(f.out(a) + f.back(b))}</b> return, ${toDay(b) - toDay(a)} nights`);
  }

  // #region fares-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'band', 'edge', 'rule', 'sky-a', 'sky-b', 'good', 'bar', 'soft']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    // The route: a dashed arc between the two airports, with the plane as far along it as the form is filled in.
    const hero = boxIn(this.canvas, this.$('.fl-hero'));
    ctx.save(); rr(ctx, 0, 0, w, h, 22); ctx.clip();
    const sky = ctx.createLinearGradient(0, 0, w, hero.h); sky.addColorStop(0, c['sky-a']); sky.addColorStop(1, c['sky-b']);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hero.h);
    const x0 = 78, x1 = w - 78, y0 = hero.h - 30, top = 14;
    const at = (t) => [lerp(x0, x1, t), y0 - Math.sin(t * Math.PI) * (y0 - top)];
    ctx.setLineDash([2, 6]); ctx.lineCap = 'round'; ctx.strokeStyle = '#fff9'; ctx.lineWidth = 2; ctx.beginPath();
    for (let t = 0; t <= 1.001; t += 0.02) ctx.lineTo(...at(t));
    ctx.stroke(); ctx.setLineDash([]);
    const want = !isISO(this.from.value) ? 0.08 : this.single || isISO(this.to.value) ? 0.92 : 0.5;
    this.plane = this.plane === undefined ? want : lerp(this.plane, want, 0.07);
    let again = Math.abs(this.plane - want) > 0.004;
    const [px, py] = at(this.plane), [qx, qy] = at(this.plane + 0.01);
    ctx.translate(px, py); ctx.rotate(Math.atan2(qy - py, qx - px)); ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -3); ctx.lineTo(-3, -11); ctx.lineTo(0, -11); ctx.lineTo(3, -3); ctx.lineTo(3, 3); ctx.lineTo(0, 11); ctx.lineTo(-3, 11); ctx.lineTo(-7, 3); ctx.closePath(); ctx.fill();
    ctx.restore();
    for (const el of this.$$('.fl-route, .fl-trip, .dp-field')) this.draw(ctx, el, { live: true });
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 10); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fields.x + fields.w / 2, fields.y + 8); ctx.lineTo(fields.x + fields.w / 2, fields.y + fields.h - 8); ctx.stroke();

    // The graph: one bar per day for eight weeks. Bars ease to their heights, so they move when the
    // numbers change from one-way fares to round-trip totals.
    const g = boxIn(this.canvas, this.chart), n = FareCard.SPAN, t0 = toDay(this.fares.today), bw = g.w / n;
    const prices = Array.from({ length: n }, (_, i) => this.priceOf(toISO(t0 + i))), lo = Math.min(...prices), hi = Math.max(...prices);
    const a = isISO(this.from.value) ? toDay(this.from.value) : NaN, b = isISO(this.to.value) && !this.single ? toDay(this.to.value) : NaN;
    const m0 = toDay(this.month + '-01'), m1 = toDay(addMonths(this.month, 1) + '-01');
    prices.forEach((p, i) => {
      const target = 8 + ((p - lo) / (hi - lo || 1)) * (g.h - 16);
      this.heights[i] = this.heights[i] === undefined ? target : lerp(this.heights[i], target, 0.2);
      if (Math.abs(this.heights[i] - target) > 0.3) again = true;
      const d = t0 + i, inTrip = d === a || d === b || (d > a && d < b), iso = toISO(d);
      ctx.globalAlpha = d >= m0 && d < m1 ? 1 : 0.45;
      ctx.fillStyle = inTrip ? c.edge : p <= lo + 4 ? c.good : c.bar;
      rr(ctx, g.x + i * bw + 1, g.y + g.h - this.heights[i], Math.max(1.5, bw - 2), this.heights[i], 2); ctx.fill();
      if (iso === this.scrub) { ctx.globalAlpha = 1; ctx.fillStyle = c.soft; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`${say(iso, 'short')}  ${this.fares.money.format(p)}`, clamp(g.x + i * bw, g.x + 60, g.x + g.w - 60), g.y - 2); }
    });
    ctx.globalAlpha = 1;
    again = this.paintMonth(ctx, now, c) || again;
    for (const el of [this.sum, this.$('.dp-go')]) this.draw(ctx, el, { live: true });
    return again;
  }
  // #endregion fares-paint
}
