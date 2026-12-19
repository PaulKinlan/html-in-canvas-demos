// date-pickers/statement.js: a month of spending in a banking app. The value is an <input type="month">
// ("2026-11"). A year of months are twelve buttons, each filled to the level of that month's spending, and
// the ring above is the chosen month by category. min is the month the account opened and max is this month.
import { Card, field, vars, boxIn, rr, setValue, clamp, lerp, todayISO, addMonths, say, hash, reducedMotion } from './core.js';

// #region statement-data
export const CATEGORIES = [['Rent and bills', '#5b8def'], ['Groceries', '#35c48d'], ['Eating out', '#ffb020'], ['Transport', '#ef6f6c'], ['Everything else', '#a78bfa']];
/** Made-up spending for a month, by category. December costs more. */
export function spending(ym) {
  const dec = ym.endsWith('-12') ? 1.5 : 1;
  return [1180, 260 + hash('g' + ym) * 160, (90 + hash('e' + ym) * 220) * dec, 60 + hash('t' + ym) * 120, (80 + hash('o' + ym) * 360) * dec].map(Math.round);
}
// #endregion statement-data
const sum = (a) => a.reduce((s, v) => s + v, 0);

export class StatementCard extends Card {
  constructor(canvas, { today = todayISO(), opened = addMonths(today.slice(0, 7), -29), month = '' } = {}) {
    const now = today.slice(0, 7);
    super(canvas, `
      <div class="sm-top"><div class="sm-cap" drawable>Spent in <span></span></div><output class="sm-total" drawable></output></div>
      <div class="sm-mid"><div class="sm-ring" role="img" aria-label="Spending by category"></div>
        <ul class="sm-legend" drawable>${CATEGORIES.map(([name, colour]) => `<li><i style="background:${colour}"></i><span>${name}</span><b></b></li>`).join('')}</ul></div>
      <div class="dp-fields one">${field('Statement month', `type="month" name="month" required min="${opened}" max="${now}" value="${month || addMonths(now, -1)}"`)}</div>
      <div class="dp-head"><button type="button" class="dp-prev" drawable aria-label="Previous year">‹</button><div class="dp-title" drawable aria-live="polite"></div><button type="button" class="dp-next" drawable aria-label="Next year">›</button></div>
      <div class="sm-grid"></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Get statement</button></div>`);
    Object.assign(this, { now, input: this.$('input[type="month"]'), host: this.$('.sm-grid'), money: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }), arcs: CATEGORIES.map(() => 0), shown: 0, fill: new Map(), sel: null });
    this.year = +(this.input.value || now).slice(0, 4);
    this.guard(this.input);
    this.input.addEventListener('input', () => { if (this.input.value) this.show(+this.input.value.slice(0, 4)); this.sync(); });
    canvas.addEventListener('click', (e) => {
      if (e.target.closest('.dp-prev')) return this.show(this.year - 1);
      if (e.target.closest('.dp-next')) return this.show(this.year + 1);
      const m = e.target.closest('.sm-month');
      if (m && !m.disabled) setValue(this.input, m.dataset.month);
    });
    this.build();
    this.start();
  }
  show(year) { if (year !== this.year && year >= +this.input.min.slice(0, 4) && year <= +this.input.max.slice(0, 4)) { this.year = year; this.build(); this.sync(); } }

  // #region statement-build
  build() {
    const { input, year } = this;
    this.host.innerHTML = Array.from({ length: 12 }, (_, i) => {
      const ym = `${year}-${String(i + 1).padStart(2, '0')}`, off = ym < input.min || ym > input.max;
      return `<button type="button" class="sm-month" drawable data-month="${ym}" ${off ? 'disabled' : ''} aria-label="${say(ym, 'month')}${off ? '' : ', ' + this.money.format(sum(spending(ym)))}"><b>${say(ym, 'mon')}</b><i>${off ? '' : this.money.format(sum(spending(ym)))}</i></button>`;
    }).join('');
    this.months = [...this.host.children];
    this.$('.dp-title').textContent = year;
    this.$('.dp-prev').disabled = year <= +input.min.slice(0, 4); this.$('.dp-next').disabled = year >= +input.max.slice(0, 4);
    this.fill.clear(); this.cache.clear();
  }
  // #endregion statement-build

  sync() {
    const { input } = this, ok = input.validity.valid && !!input.value, parts = ok ? spending(input.value) : CATEGORIES.map(() => 0);
    this.parts = parts; this.total = sum(parts);
    for (const m of this.months) { m.toggleAttribute('data-on', m.dataset.month === input.value); m.setAttribute('aria-pressed', String(m.dataset.month === input.value)); }
    this.$('.sm-cap span').textContent = ok ? say(input.value, 'month') : 'no month';
    this.$$('.sm-legend b').forEach((b, i) => { b.textContent = ok ? this.money.format(parts[i]) : ''; });
    const sumEl = this.$('.dp-sum'), before = ok && addMonths(input.value, -1) >= input.min ? sum(spending(addMonths(input.value, -1))) : 0;
    sumEl.classList.toggle('bad', !ok);
    sumEl.innerHTML = !ok ? (input.validationMessage || 'Choose a month') : before ? `<b>${this.total > before ? '▲' : '▼'} ${this.money.format(Math.abs(this.total - before))}</b> on ${say(addMonths(input.value, -1), 'month').split(' ')[0]}` : 'Your first month';
    this.request();
  }

  // #region statement-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'tile', 'level', 'track']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    let again = false;
    const settle = (from, to, by = 0.16, near = 0.004) => { if (reducedMotion() || Math.abs(from - to) < near) return to; again = true; return lerp(from, to, by); };
    // The total counts to its new value and the ring's arcs bend to the new month's shares.
    this.shown = settle(this.shown, this.total ?? 0, 0.18, 1);
    const text = this.money.format(Math.round(this.shown)), total = this.$('.sm-total');
    if (total.textContent !== text) total.textContent = text;
    const g = boxIn(this.canvas, this.$('.sm-ring')), cx = g.x + g.w / 2, cy = g.y + g.h / 2, r = Math.min(g.w, g.h) / 2 - 12;
    ctx.lineWidth = 18; ctx.strokeStyle = c.track; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    this.arcs = this.arcs.map((a, i) => settle(a, this.total ? this.parts[i] / this.total : 0));
    let at = -Math.PI / 2; ctx.lineCap = 'butt';
    this.arcs.forEach((share, i) => { const len = share * Math.PI * 2; if (len > 0.03) { ctx.strokeStyle = CATEGORIES[i][1]; ctx.beginPath(); ctx.arc(cx, cy, r, at + 0.02, at + len - 0.02); ctx.stroke(); } at += len; });
    for (const el of this.$$('.sm-cap, .sm-total, .sm-legend, .dp-field, .dp-prev, .dp-next, .dp-title, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();

    // Each month is a tile that fills from the bottom to the level of its spending.
    for (const m of this.months) {
      const b = this.box(m), x = b.x + 3, y = b.y + 3, bw = b.w - 6, bh = b.h - 6;
      rr(ctx, x, y, bw, bh, 12); ctx.fillStyle = c.tile; ctx.fill();
      if (m.disabled) continue;
      const level = settle(this.fill.get(m) ?? 0, clamp((sum(spending(m.dataset.month)) - 1750) / 750, 0.1, 1), 0.12);
      this.fill.set(m, level);
      ctx.save(); rr(ctx, x, y, bw, bh, 12); ctx.clip(); ctx.fillStyle = c.level; ctx.fillRect(x, y + bh * (1 - level), bw, bh); ctx.restore();
    }
    // The outline slides from the last chosen month to this one.
    const on = this.months.find((m) => m.hasAttribute('data-on'));
    if (on) {
      const b = this.box(on);
      this.sel = this.sel ? { x: settle(this.sel.x, b.x, 0.26, 0.4), y: settle(this.sel.y, b.y, 0.26, 0.4) } : { x: b.x, y: b.y };
      rr(ctx, this.sel.x + 3, this.sel.y + 3, b.w - 6, b.h - 6, 12); ctx.strokeStyle = c.edge; ctx.lineWidth = 2.5; ctx.stroke();
    } else this.sel = null;
    for (const m of this.months) this.draw(ctx, m);
    return again;
  }
  // #endregion statement-paint
}
