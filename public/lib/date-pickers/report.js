// date-pickers/report.js: the date range of a dashboard report. Two <input type="date"> with max set to
// today, presets as radios, and a compare checkbox. The canvas draws each day's revenue as a bar inside its
// day, and the chosen period as a line over the period before it.
import { RangeCard, field, toDay, toISO, isISO, weekdayOf, todayISO, say, hash, vars, boxIn, rr, lerp } from './core.js';

export const revenue = (iso) => { const d = toDay(iso), wd = weekdayOf(d); return Math.round((620 + d % 400) * (wd > 4 ? 0.55 : 1) * (0.8 + hash('rev' + iso) * 0.5)); };
const PRESETS = { '7d': ['7 days', (t) => [t - 6, t]], '4w': ['4 weeks', (t) => [t - 27, t]], mtd: ['Month', (t) => [toDay(toISO(t).slice(0, 8) + '01'), t]], '90d': ['90 days', (t) => [t - 89, t]] };

export class ReportCard extends RangeCard {
  constructor(canvas, { today = todayISO() } = {}) {
    const t = toDay(today);
    const html = `
      <div class="rp-top"><div class="rp-cap" drawable>Gross volume</div><output class="rp-total" drawable></output><output class="rp-delta" drawable></output></div>
      <div class="rp-chart" role="img" aria-label="Revenue for the chosen days"></div>
      <div class="rp-presets" role="radiogroup" aria-label="Period" drawable>${Object.entries(PRESETS).map(([k, [name]]) => `<label><input type="radio" name="preset" value="${k}" ${k === '4w' ? 'checked' : ''}><span>${name}</span></label>`).join('')}</div>
      <div class="dp-fields">${field('From', `type="date" name="from" required max="${today}" value="${toISO(t - 27)}"`)}${field('To', `type="date" name="to" required max="${today}" value="${today}"`)}</div>
      <div class="dp-months"></div>
      <div class="dp-foot"><label class="rp-compare" drawable><input type="checkbox" name="compare" checked> Compare to the period before</label><button class="dp-go" drawable>Apply</button></div>`;
    super(canvas, html, { today, sameDay: true });
    this.money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
    this.line = []; this.prev = []; this.shown = 0;
    canvas.addEventListener('change', (e) => {
      if (e.target.name === 'preset') { const [a, b] = PRESETS[e.target.value][1](t); this.from.value = toISO(a); this.to.value = toISO(b); this.show(toISO(b)); this.phase = 'start'; }
      if (e.target.name === 'preset' || e.target.name === 'compare') this.sync();
    });
    this.start();
  }
  cell(iso) { return toDay(iso) > toDay(this.today) ? { off: true } : { label: `£${revenue(iso)}` }; }
  // #region report-validate
  validate() {
    const { from, to } = this, a = isISO(from.value) ? toDay(from.value) : NaN, b = isISO(to.value) ? toDay(to.value) : NaN;
    to.min = from.value;                                   // rangeUnderflow if To is before From
    to.setCustomValidity(b - a > 366 ? 'A report covers at most a year.' : '');
    // A range that isn't one of the presets unchecks them all.
    const t = toDay(this.today);
    for (const radio of this.$$('input[name="preset"]')) { const [pa, pb] = PRESETS[radio.value][1](t); radio.checked = pa === a && pb === b; }
  }
  // #endregion report-validate
  after() {
    const a = isISO(this.from.value) ? toDay(this.from.value) : NaN, b = isISO(this.to.value) ? toDay(this.to.value) : NaN;
    const ok = b >= a && this.to.validity.valid;
    const series = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => revenue(toISO(from + i)));
    this.cur = ok ? series(a, b) : []; this.old = ok ? series(a - (b - a + 1), a - 1) : [];
    this.total = this.cur.reduce((s, v) => s + v, 0);
    const before = this.old.reduce((s, v) => s + v, 0), delta = before ? (this.total - before) / before : 0;
    const el = this.$('.rp-delta');
    el.textContent = !ok ? (this.to.validationMessage || 'Choose the last day') : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta * 100).toFixed(1)}% on the ${this.cur.length} days before`;
    el.dataset.dir = !ok ? 'bad' : delta >= 0 ? 'up' : 'down';
  }

  // #region report-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'band', 'edge', 'rule', 'bar', 'line', 'soft']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    // The total counts towards its new value.
    let again = false;
    this.shown = lerp(this.shown, this.total ?? 0, 0.18);
    if (Math.abs(this.shown - (this.total ?? 0)) > 1) again = true; else this.shown = this.total ?? 0;
    const text = this.money.format(Math.round(this.shown)), total = this.$('.rp-total');
    if (total.textContent !== text) total.textContent = text;
    for (const el of this.$$('.rp-cap, .rp-total, .rp-delta, .rp-presets, .dp-field, .rp-compare, .dp-go')) this.draw(ctx, el, { live: true });
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 10); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();

    // The chart: both periods are resampled to 40 points, and the drawn points ease to them, so one
    // period's line bends into the next one's.
    const g = boxIn(this.canvas, this.$('.rp-chart')), N = 40;
    const sample = (s) => Array.from({ length: N }, (_, i) => { if (!s.length) return 0; const p = (i / (N - 1)) * (s.length - 1), k = Math.floor(p); return lerp(s[k], s[Math.min(s.length - 1, k + 1)], p - k); });
    const peak = Math.max(1, ...(this.cur ?? []), ...(this.old ?? []));
    const ease = (now_, target) => target.map((v, i) => { const from = now_[i] ?? 0, to = v / peak; if (Math.abs(from - to) > 0.004) again = true; return lerp(from, to, 0.16); });
    this.line = ease(this.line, sample(this.cur ?? [])); this.prev = ease(this.prev, sample(this.old ?? []));
    const path = (pts) => { ctx.beginPath(); pts.forEach((v, i) => ctx.lineTo(g.x + (i / (N - 1)) * g.w, g.y + g.h - 4 - v * (g.h - 10))); };
    if (this.$('input[name="compare"]').checked) { path(this.prev); ctx.setLineDash([4, 4]); ctx.strokeStyle = c.soft; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
    path(this.line); ctx.lineTo(g.x + g.w, g.y + g.h); ctx.lineTo(g.x, g.y + g.h);
    const fill = ctx.createLinearGradient(0, g.y, 0, g.y + g.h); fill.addColorStop(0, c.band); fill.addColorStop(1, 'transparent'); ctx.fillStyle = fill; ctx.fill();
    path(this.line); ctx.strokeStyle = c.line; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
    return this.paintMonth(ctx, now, c) || again;
  }
  /** A bar of each day's revenue inside its day, drawn over the band and under the number. */
  under(ctx, now, c) {
    const a = isISO(this.from.value) ? toDay(this.from.value) : NaN, b = isISO(this.to.value) ? toDay(this.to.value) : NaN;
    for (const el of this.days) {
      if (el.disabled) continue;
      const box = this.box(el), d = toDay(el.dataset.date), v = revenue(el.dataset.date) / 1500, bh = 4 + v * (box.h - 14);
      ctx.globalAlpha = d >= a && d <= b ? 0.9 : 0.35; ctx.fillStyle = c.bar;
      rr(ctx, box.x + box.w / 2 - 9, box.y + box.h - 3 - bh, 18, bh, 3); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // #endregion report-paint
}
