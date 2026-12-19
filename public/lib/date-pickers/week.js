// date-pickers/week.js: the first delivery week of a veg box. The value is an <input type="week">
// ("2026-W53"). Each row is a button for one ISO week, with what the box holds that week drawn beside it.
// Weekly or fortnightly is the input's step, and the week the farm is closed is a custom error.
import { Card, field, vars, boxIn, rr, setValue, clamp, lerp, easeOut, toDay, toISO, todayISO, weekdayOf, say, hash, reducedMotion } from './core.js';

// #region weeks
// ISO 8601 weeks, the kind <input type="week"> holds: a week starts on Monday and belongs to the year its
// Thursday is in, so 2026 has a week 53 and 1 January 2027 is in it.
export const mondayOf = (day) => day - weekdayOf(day);
export function weekOf(day) {
  const thu = mondayOf(day) + 3, year = new Date(thu * 864e5).getUTCFullYear();
  return `${year}-W${String(Math.floor((thu - toDay(`${year}-01-01`)) / 7) + 1).padStart(2, '0')}`;
}
export function mondayOfWeek(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(week ?? '');
  return m ? mondayOf(toDay(`${m[1]}-01-04`)) + (m[2] - 1) * 7 : NaN;
}
// #endregion weeks

// #region week-box
const CROPS = [['Leeks', 'long', '#cfe3a1', '#4d7a35'], ['Squash', 'pear', '#e9a23b', '#7a5a22'], ['Kale', 'leaf', '#2f6b3c', '#1f4a29'], ['Carrots', 'long', '#f08a34', '#3f8a3a'],
  ['Beetroot', 'round', '#8e2f5c', '#3f8a3a'], ['Apples', 'round', '#d8423c', '#5a3a1c'], ['Potatoes', 'round', '#c9a66b', '#c9a66b'], ['Red onions', 'round', '#a2466f', '#d9c5a0'],
  ['Cabbage', 'leaf', '#9fca7a', '#5f9a48'], ['Parsnips', 'long', '#efe1b8', '#4d7a35'], ['Chard', 'leaf', '#3f8a4a', '#d8423c'], ['Pears', 'pear', '#b9c95a', '#5a3a1c']];
/** Made-up contents: three crops for a week, the same three every time that week is asked for. */
export function boxFor(week) { const a = Math.floor(hash(week) * 12), b = (a + 1 + Math.floor(hash('b' + week) * 5)) % 12, c = (b + 1 + Math.floor(hash('c' + week) * 5)) % 12; return [...new Set([a, b, c])].map((i) => CROPS[i]); }
/** The farm is closed in the week that has 25 December in it. */
export const farmClosed = (week) => { const m = mondayOfWeek(week); return weekOf(toDay(`${toISO(m + 3).slice(0, 4)}-12-25`)) === week || weekOf(toDay(`${toISO(m).slice(0, 4)}-12-25`)) === week; };
// #endregion week-box

export class WeekCard extends Card {
  constructor(canvas, { today = todayISO(), week = '' } = {}) {
    const first = mondayOf(toDay(today)) + 7, rows = WeekCard.ROWS;
    super(canvas, `
      <div class="wk-hero"><div class="wk-name" drawable><b>Hollow Farm</b><span>Veg box, picked the day before</span></div></div>
      <div class="wk-plan" role="radiogroup" aria-label="How often" drawable><label><input type="radio" name="every" value="1" checked><span>Every week</span></label><label><input type="radio" name="every" value="2"><span>Every 2 weeks</span></label></div>
      <div class="dp-fields one">${field('First delivery week', `type="week" name="week" required min="${weekOf(first)}" max="${weekOf(first + 7 * (rows * 2 - 1))}" value="${week}"`)}</div>
      <div class="dp-head"><button type="button" class="dp-prev" drawable aria-label="Earlier weeks">‹</button><div class="dp-title" drawable aria-live="polite"></div><button type="button" class="dp-next" drawable aria-label="Later weeks">›</button></div>
      <div class="wk-rows"></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Start</button></div>`);
    Object.assign(this, { today, first, input: this.$('input[type="week"]'), host: this.$('.wk-rows'), sum: this.$('.dp-sum'), page: 0, turn: null, selY: NaN });
    // Nothing chosen yet: the first week the farm delivers.
    if (!this.input.value) { let m = first; while (farmClosed(weekOf(m))) m += 7; this.input.value = this.input.defaultValue = weekOf(m); }
    this.page = this.pageOf(this.input.value);
    this.guard(this.input);
    this.input.addEventListener('input', () => { if (this.input.value) this.show(this.pageOf(this.input.value)); this.sync(); });
    canvas.addEventListener('change', (e) => {
      if (e.target.name !== 'every') return;
      this.sync();
      // A week that the new plan skips, or a closed one, moves on to the next one it delivers in.
      if (this.input.value && !this.input.validity.valid) { let m = mondayOfWeek(this.input.value); do m += 7; while (((m - this.first) / 7) % this.every || farmClosed(weekOf(m))); setValue(this.input, weekOf(m)); }
    });
    canvas.addEventListener('click', (e) => {
      if (e.target.closest('.dp-prev')) return this.show(this.page - 1);
      if (e.target.closest('.dp-next')) return this.show(this.page + 1);
      const row = e.target.closest('.wk-row');
      if (row && !row.disabled) setValue(this.input, row.dataset.week);
    });
    this.build();
    this.start();
  }
  pageOf(week) { return clamp(Math.floor((mondayOfWeek(week) - this.first) / 7 / WeekCard.ROWS) || 0, 0, 1); }
  show(page) {
    page = clamp(page, 0, 1);
    if (page === this.page) return;
    const snap = this.snap(this.host);
    if (snap) this.turn = { ...snap, dir: page > this.page ? 1 : -1 };
    this.page = page; this.build(); this.sync();
  }

  // #region week-build
  /** One button for each week on the page. The canvas draws the crops beside the text. */
  build() {
    const from = this.first + this.page * WeekCard.ROWS * 7;
    this.host.innerHTML = Array.from({ length: WeekCard.ROWS }, (_, i) => {
      const m = from + i * 7, week = weekOf(m), a = toISO(m), b = toISO(m + 6);
      return `<button type="button" class="wk-row" drawable data-week="${week}" aria-label="Week ${+week.slice(6)}, ${say(a)} to ${say(b)}: ${boxFor(week).map((c) => c[0]).join(', ')}">
        <b>Week ${+week.slice(6)}</b><span>${+a.slice(8)}${a.slice(5, 7) === b.slice(5, 7) ? '' : ' ' + say(a, 'mon')} to ${+b.slice(8)} ${say(b, 'mon')}</span><i>${boxFor(week).map((c) => c[0]).join(', ')}</i></button>`;
    }).join('');
    this.rows = [...this.host.children];
    this.$('.dp-title').textContent = `${say(toISO(from), 'mon')} ${toISO(from).slice(0, 4)} to ${say(toISO(from + WeekCard.ROWS * 7 - 1), 'mon')} ${toISO(from + WeekCard.ROWS * 7 - 1).slice(0, 4)}`;
    this.$('.dp-prev').disabled = this.page === 0; this.$('.dp-next').disabled = this.page === 1;
    this.cache.clear();
  }
  // #endregion week-build

  // #region week-validate
  validate() {
    const { input } = this, every = +(this.$('input[name="every"]:checked')?.value ?? 1);
    // Fortnightly is the input's own step, counted from min. A typed week in between is a stepMismatch.
    input.step = every;
    input.setCustomValidity(input.value && farmClosed(input.value) ? 'The farm is closed that week.' : '');
    this.every = every;
  }
  // #endregion week-validate

  sync() {
    this.validate();
    const { input, every, first } = this;
    for (const row of this.rows) {
      const off = ((mondayOfWeek(row.dataset.week) - first) / 7) % every !== 0, closed = farmClosed(row.dataset.week);
      row.disabled = off || closed;
      row.toggleAttribute('data-closed', closed);
      row.toggleAttribute('data-on', row.dataset.week === input.value);
      row.setAttribute('aria-pressed', String(row.dataset.week === input.value));
      row.querySelector('i').textContent = closed ? 'Farm closed' : off ? 'No box this week' : boxFor(row.dataset.week).map((c) => c[0]).join(', ');
    }
    const bad = input.validationMessage, m = mondayOfWeek(input.value);
    this.sum.classList.toggle('bad', !!bad);
    this.sum.innerHTML = bad ? bad : `First box <b>${say(toISO(m + 1), 'short')}</b>${every > 1 ? 'then every 2 weeks' : ''}`;
    this.request();
  }

  // #region week-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'sky-a', 'sky-b', 'sun', 'field-a', 'field-b', 'row']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill(); ctx.save(); ctx.clip();
    // The picture at the top: a ploughed field under a low sun. The furrows meet at a point on the horizon.
    const hero = boxIn(this.canvas, this.$('.wk-hero')), hz = hero.h * 0.52;
    const sky = ctx.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, c['sky-a']); sky.addColorStop(1, c['sky-b']);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hz);
    ctx.fillStyle = c.sun; ctx.beginPath(); ctx.arc(w * 0.78, hz - 6, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c['field-a']; ctx.fillRect(0, hz, w, hero.h - hz);
    ctx.fillStyle = c['field-b'];
    for (let i = -14; i < 14; i++) { ctx.beginPath(); ctx.moveTo(w * 0.5, hz); ctx.lineTo(w * 0.5 + (i + 0.5) * 46, hero.h); ctx.lineTo(w * 0.5 + (i + 1) * 46, hero.h); ctx.fill(); }
    ctx.restore();
    this.draw(ctx, this.$('.wk-name'));
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    for (const el of this.$$('.wk-plan, .dp-field, .dp-prev, .dp-next, .dp-title, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });

    // The rows. On a page turn the old picture slides away and the new rows come in one after another.
    let again = false;
    const t = this.turn ? (now - this.turn.t0) / 420 : 1;
    if (this.turn && t >= 1) { this.turn.ghost.width = 0; this.turn = null; }
    if (this.turn) { const { ghost, b, dir } = this.turn, e = easeOut(clamp(t * 1.6)); ctx.save(); ctx.globalAlpha = 1 - e; ctx.drawImage(ghost, b.x - e * dir * 60, b.y, b.w, b.h); ctx.restore(); again = true; }
    // The marker slides to the chosen week.
    const on = this.rows.find((r) => r.hasAttribute('data-on'));
    if (on) {
      const b = this.box(on);
      this.selY = Number.isNaN(this.selY) || reducedMotion() || this.turn ? b.y : lerp(this.selY, b.y, 0.26);
      if (Math.abs(this.selY - b.y) > 0.4) again = true; else this.selY = b.y;
      ctx.save(); ctx.globalAlpha = this.turn ? easeOut(clamp(t)) : 1;
      rr(ctx, b.x, this.selY + 2, b.w, b.h - 4, 14); ctx.fillStyle = c.edge; ctx.fill(); ctx.restore();
    } else this.selY = NaN;
    this.rows.forEach((row, i) => {
      const b = this.box(row), p = this.turn ? easeOut(clamp(t * 1.5 - i * 0.07)) : 1, dx = this.turn ? (1 - p) * this.turn.dir * 40 : 0;
      if (!row.hasAttribute('data-on')) { ctx.save(); ctx.globalAlpha = p; rr(ctx, b.x + dx, b.y + 2, b.w, b.h - 4, 14); ctx.fillStyle = c.row; ctx.fill(); ctx.restore(); }
      this.draw(ctx, row, { dx, alpha: p });
      ctx.save(); ctx.globalAlpha = p * (row.disabled ? 0.22 : 1);
      boxFor(row.dataset.week).forEach((crop, k) => drawCrop(ctx, crop, b.x + dx + b.w - 26 - k * 30, b.y + b.h / 2));
      ctx.restore();
    });
    return again;
  }
  // #endregion week-paint
}
WeekCard.ROWS = 6;

/** A crop as a few filled shapes, about 24 px across. */
function drawCrop(ctx, [, shape, body, top], x, y) {
  ctx.save(); ctx.translate(x, y);
  if (shape === 'long') {
    ctx.rotate(-0.6); ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(0, -11, 3.5, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-5, -7); ctx.quadraticCurveTo(0, -10, 5, -7); ctx.lineTo(1, 12); ctx.lineTo(-1, 12); ctx.fill();
  } else if (shape === 'pear') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, 4, 8, 0, Math.PI * 2); ctx.arc(0, -5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = top; ctx.fillRect(-1, -13, 2, 5);
  } else if (shape === 'leaf') {
    ctx.fillStyle = body; for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 5.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = top; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(0, -6); ctx.moveTo(0, 2); ctx.lineTo(5, -3); ctx.moveTo(0, 4); ctx.lineTo(-5, -1); ctx.stroke();
  } else {
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, 1, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(2, -9, 4, 2, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgb(255 255 255 / .28)'; ctx.beginPath(); ctx.ellipse(-3, -2, 2.5, 4, 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
