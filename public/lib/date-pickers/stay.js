// date-pickers/stay.js: a hotel stay. Two <input type="date"> fields, a month of nights with prices, a
// band across the stay, a tooltip that explains a refused day, and the hotel's rules as validity.
import { RangeCard, field, park, toDay, toISO, isISO, weekdayOf, todayISO, say, hash, vars, boxIn, rr, clamp, easeOut } from './core.js';

// #region rates
/** Made-up nightly rates and rules, the kind a booking engine sends with its calendar. */
export function hotelRates({ currency = 'GBP', base = 92, today = todayISO(), horizon = 365 } = {}) {
  const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 0 });
  const first = toDay(today);
  return {
    currency, money, today, first, last: first + horizon, maxStay: 14,
    price(iso) {
      const day = toDay(iso), wd = weekdayOf(day);
      return Math.round(base + Math.cos(((day % 365.25) / 365.25) * Math.PI * 2 - 3.4) * 26 + (wd === 4 || wd === 5 ? 38 : 0) + (hash(iso) - 0.5) * 24);
    },
    soldOut: (iso) => hash('sold' + iso) < 0.09,
    closedToArrival: (iso) => weekdayOf(toDay(iso)) === 6,                    // no arrivals on Sundays
    minStay: (iso) => (weekdayOf(toDay(iso)) === 4 || weekdayOf(toDay(iso)) === 5 ? 2 : 1),
  };
}
/** Why a stay can't be booked, one message for each field. An empty string means the field is fine. */
export function checkStay(rates, inISO, outISO) {
  const r = { in: '', out: '', nights: 0, total: 0, soldNights: [] };
  if (!isISO(inISO)) return r;
  const a = toDay(inISO);
  if (rates.soldOut(inISO)) r.in = `${say(inISO)} is sold out.`;
  else if (rates.closedToArrival(inISO)) r.in = 'No arrivals on Sundays.';
  if (!isISO(outISO) || toDay(outISO) <= a) return r;      // the input's own min reports check-out before check-in
  r.nights = toDay(outISO) - a;
  for (let d = a; d < a + r.nights; d++) { const iso = toISO(d); r.total += rates.price(iso); if (d > a && rates.soldOut(iso)) r.soldNights.push(iso); }
  if (r.soldNights.length) r.out = `The night of ${say(r.soldNights[0])} is sold out.`;
  else if (r.nights < rates.minStay(inISO)) r.out = `${rates.minStay(inISO)}-night minimum from a ${say(inISO).split(' ')[0]}.`;
  else if (r.nights > rates.maxStay) r.out = `Stays are at most ${rates.maxStay} nights.`;
  return r;
}
// #endregion rates

export class StayCard extends RangeCard {
  constructor(canvas, { rates = hotelRates(), checkIn = '', checkOut = '' } = {}) {
    const html = `
      <div class="st-hero"><div class="st-name" drawable><b>Casa Lume</b><span>Alfama, Lisbon</span></div></div>
      <div class="dp-fields">${field('Check-in', `type="date" name="checkin" required value="${checkIn}"`)}${field('Check-out', `type="date" name="checkout" required value="${checkOut}"`)}</div>
      <div class="dp-months"></div>
      <div class="dp-float"><output class="dp-tip" drawable></output></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Reserve</button></div>`;
    // The rates are needed by cell() while the base class builds the first month.
    StayCard.pending = rates;
    super(canvas, html, { today: rates.today });
    this.rates = rates;
    this.tip = this.$('.dp-tip'); this.sum = this.$('.dp-sum');
    this.start();
  }

  // #region stay-cell
  cell(iso) {
    const rates = this.rates ?? StayCard.pending, day = toDay(iso), off = day < rates.first || day > rates.last + 1;
    if (off) return { off, label: 'not bookable' };
    if (rates.soldOut(iso)) return { attrs: 'data-sold', html: '<i>full</i>', label: 'sold out' };
    const price = rates.price(iso), low = price <= 66;
    return { attrs: (low ? 'data-low ' : '') + (rates.closedToArrival(iso) ? 'data-cta' : ''), html: `<i>${rates.money.format(price)}</i>`, label: `${rates.money.format(price)} a night${rates.closedToArrival(iso) ? ', no arrivals' : ''}` };
  }
  // #endregion stay-cell

  /** A sold-out night can't be the first night, but it can be the day you leave. */
  refuse(iso, end) {
    if (end) return '';
    if (this.rates.soldOut(iso)) return 'Sold out';
    if (this.rates.closedToArrival(iso)) return 'No arrivals on Sundays';
    return '';
  }
  tell(text, iso) { this.note = { text, iso, t0: performance.now() }; }

  // #region stay-validate
  validate() {
    const { from, to, rates } = this;
    from.min = rates.today; from.max = toISO(rates.last);
    to.min = isISO(from.value) ? toISO(toDay(from.value) + 1) : toISO(rates.first + 1);
    to.max = toISO(rates.last + 1);
    const r = this.result = checkStay(rates, from.value, to.value);
    from.setCustomValidity(r.in);
    to.setCustomValidity(r.out);
    return r;
  }
  // #endregion stay-validate

  after() {
    const r = this.result, bad = this.from.validationMessage || (this.to.value ? this.to.validationMessage : '');
    for (const b of this.days) b.toggleAttribute('data-bad', r.soldNights.includes(b.dataset.date));
    this.sum.classList.toggle('bad', !!bad);
    this.sum.innerHTML = bad ? bad : r.nights ? `<b>${this.rates.money.format(r.total)}</b> for ${r.nights} night${r.nights > 1 ? 's' : ''}` : 'Add your dates';
  }

  // #region stay-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'band', 'edge', 'bad', 'rule', 'sky-a', 'sky-b', 'sun', 'hill-a', 'hill-b', 'tip']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill(); ctx.save(); ctx.clip();
    // The picture at the top: a sunset over two lines of hills, in the brand's colours.
    const hero = boxIn(this.canvas, this.$('.st-hero'));
    const sky = ctx.createLinearGradient(0, 0, 0, hero.h); sky.addColorStop(0, c['sky-a']); sky.addColorStop(1, c['sky-b']);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hero.h);
    const glow = ctx.createRadialGradient(w * 0.74, hero.h * 0.78, 4, w * 0.74, hero.h * 0.78, 90); glow.addColorStop(0, c.sun); glow.addColorStop(0.16, c.sun); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, hero.h);
    for (const [colour, base, amp, f] of [[c['hill-a'], 0.72, 12, 0.021], [c['hill-b'], 0.86, 9, 0.034]]) {
      ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(0, hero.h);
      for (let x = 0; x <= w; x += 6) ctx.lineTo(x, hero.h * base - Math.sin(x * f + base * 9) * amp - Math.sin(x * f * 2.7) * amp * 0.35);
      ctx.lineTo(w, hero.h); ctx.fill();
    }
    ctx.restore();
    this.draw(ctx, this.$('.st-name'));
    // The two fields share one outlined box, with the side that the next tap fills marked.
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fields.x + fields.w / 2, fields.y); ctx.lineTo(fields.x + fields.w / 2, fields.y + fields.h); ctx.stroke();
    const side = this.phase === 'end' ? 1 : 0;
    this.side = this.side === undefined ? side : this.side + (side - this.side) * 0.25;
    rr(ctx, fields.x + 1 + this.side * (fields.w / 2), fields.y + 1, fields.w / 2 - 2, fields.h - 2, 11); ctx.strokeStyle = c.edge; ctx.lineWidth = 2; ctx.stroke();
    let again = Math.abs(this.side - side) > 0.01;
    for (const el of this.$$('.dp-field')) this.draw(ctx, el, { live: true });

    again = this.paintMonth(ctx, now, c) || again || this.result?.soldNights.some((d) => this.byDate.has(d));
    for (const el of [this.sum, this.$('.dp-go')]) this.draw(ctx, el, { live: true });

    // The tooltip: an <output> element drawn above the day it talks about.
    const a = this.from.value;
    let tip = null;
    if (this.note && now - this.note.t0 < 2200) tip = this.note;
    else if (this.phase === 'end' && isISO(a) && this.byDate.has(a)) tip = { text: this.rates.minStay(a) > 1 ? `${this.rates.minStay(a)}-night minimum` : 'Choose check-out', iso: a, t0: this.tipAt ?? (this.tipAt = now) };
    if (this.phase !== 'end') this.tipAt = null;
    const anchor = tip && this.byDate.get(tip.iso);
    if (anchor) {
      if (this.tip.textContent !== tip.text) this.tip.textContent = tip.text;
      const b = this.box(anchor), tw = this.tip.offsetWidth, th = this.tip.offsetHeight, p = easeOut(clamp((now - tip.t0) / 180));
      const x = clamp(b.x + b.w / 2 - tw / 2, 6, w - tw - 6), y = b.y - th - 4 + (1 - p) * 6;
      ctx.save(); ctx.globalAlpha = p;
      ctx.fillStyle = c.tip; ctx.beginPath(); ctx.moveTo(b.x + b.w / 2 - 6, y + th - 1); ctx.lineTo(b.x + b.w / 2, y + th + 6); ctx.lineTo(b.x + b.w / 2 + 6, y + th - 1); ctx.fill();
      if (tw) this.draw(ctx, this.tip, { live: true, dx: x - boxIn(this.canvas, this.tip).x, dy: y - boxIn(this.canvas, this.tip).y });
      ctx.restore();
      if (p < 1 || tip === this.note) again = true;
    } else park(this.canvas, this.tip);
    return again;
  }
  /** Sold-out nights inside the stay pulse in the warning colour, under the days. */
  under(ctx, now, c) {
    for (const iso of this.result?.soldNights ?? []) {
      const el = this.byDate.get(iso); if (!el) continue;
      const b = this.box(el), s = Math.min(b.w, b.h) - 4;
      ctx.save(); ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 170); ctx.fillStyle = c.bad;
      rr(ctx, b.x + (b.w - s) / 2, b.y + (b.h - s) / 2, s, s, s / 2); ctx.fill(); ctx.restore();
    }
  }
  // #endregion stay-paint
}
