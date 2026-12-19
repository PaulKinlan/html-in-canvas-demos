// date-pickers/birth.js: a date of birth. The value is an <input type="date" autocomplete="bday">, and it
// can be typed, which is what the research says most people want. For a tap there are four steps, each one
// screen of buttons: decade, year, month, day. Nothing is filled in to start with, and no list scrolls.
import { Card, field, vars, boxIn, rr, setValue, clamp, easeOut, reducedMotion, toDay, toISO, isISO, weekdayOf, todayISO, daysIn, say } from './core.js';

// #region birth-rules
/** Whole years between two dates. */
export function ageOn(born, today) { return +today.slice(0, 4) - +born.slice(0, 4) - (today.slice(5) < born.slice(5) ? 1 : 0); }
/** Days until the next birthday. Someone born on 29 February has it on 1 March in other years. */
export function daysToBirthday(born, today) {
  const t = toDay(today), on = (y) => { const iso = `${y}${born.slice(4)}`; return toISO(toDay(iso)) === iso ? toDay(iso) : toDay(`${y}-03-01`); };
  const y = +today.slice(0, 4), next = on(y) >= t ? on(y) : on(y + 1);
  return next - t;
}
// #endregion birth-rules
const LEVELS = ['decade', 'year', 'month', 'day'], ASK = { decade: 'Which decade?', year: 'Which year?', month: 'Which month?', day: 'Which day?' };

export class BirthCard extends Card {
  constructor(canvas, { today = todayISO(), minAge = 18 } = {}) {
    const y = +today.slice(0, 4);
    super(canvas, `
      <div class="bd-top"><div class="bd-ask" drawable><b>When were you born?</b><span>You need to be ${minAge} or over to open an account.</span></div></div>
      <div class="dp-fields one">${field('Date of birth', `type="date" name="bday" autocomplete="bday" required min="${y - 120}-01-01" max="${today}"`)}</div>
      <div class="bd-crumbs"></div>
      <div class="bd-stage"></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Continue</button></div>`);
    Object.assign(this, { today, minAge, input: this.$('input[type="date"]'), crumbs: this.$('.bd-crumbs'), host: this.$('.bd-stage'), sum: this.$('.dp-sum'), level: 'decade', at: {}, turn: null });
    this.guard(this.input);
    this.input.addEventListener('input', () => this.sync());
    canvas.addEventListener('click', (e) => {
      const crumb = e.target.closest('.bd-crumb'), opt = e.target.closest('.bd-opt');
      if (crumb) this.go(crumb.dataset.level, null, -1);
      if (opt && !opt.disabled) this.pick(opt);
    });
    this.build();
    this.start();
  }

  // #region birth-pick
  /** A tap on a decade, a year or a month goes one step in. A tap on a day writes the input. */
  pick(opt) {
    const v = +opt.dataset.v;
    if (this.level === 'day') {
      setValue(this.input, `${this.at.year}-${String(this.at.month).padStart(2, '0')}-${String(v).padStart(2, '0')}`);
      if (this.input.validity.valid && !reducedMotion()) this.burst = performance.now();
      return;
    }
    this.at[this.level] = v;
    this.go(LEVELS[LEVELS.indexOf(this.level) + 1], opt, 1);
  }
  /** Change step. The old step's picture zooms away from the button that was tapped and the new one comes in. */
  go(level, from, dir) {
    const snap = this.snap(this.host);
    if (snap) { const b = from ? this.box(from) : null; this.turn = { ...snap, dir, ox: b ? b.x + b.w / 2 : snap.b.x + snap.b.w / 2, oy: b ? b.y + b.h / 2 : snap.b.y + snap.b.h / 2 }; }
    this.level = level;
    this.build();
    this.mark();
    this.request();
  }
  // #endregion birth-pick

  // #region birth-build
  build() {
    const { level, at, today } = this, Y = +today.slice(0, 4), i = LEVELS.indexOf(level), opt = (v, text, off, more = '') => `<button type="button" class="bd-opt" drawable data-v="${v}" ${off ? 'disabled' : ''} ${more}><b>${text}</b></button>`;
    const names = { decade: `${at.decade}s`, year: at.year, month: at.month ? say(`2000-${String(at.month).padStart(2, '0')}-01`, 'month').split(' ')[0] : '' };
    this.crumbs.innerHTML = LEVELS.slice(0, i).map((l) => `<button type="button" class="bd-crumb" drawable data-level="${l}" aria-label="Change the ${l}, ${names[l]}">${names[l]}</button>`).join('') + `<span class="bd-step" drawable>${ASK[level]}</span>`;
    let html = '';
    if (level === 'decade') for (let d = Math.floor((Y - 120) / 10) * 10 + 10; d <= Y; d += 10) html += opt(d, `${d}s`);
    if (level === 'year') for (let n = at.decade; n < at.decade + 10; n++) html += opt(n, n, n > Y || n < Y - 120);
    if (level === 'month') for (let m = 1; m <= 12; m++) html += opt(m, say(`2000-${String(m).padStart(2, '0')}-01`, 'mon'), `${at.year}-${String(m).padStart(2, '0')}` > today.slice(0, 7));
    if (level === 'day') {
      const ym = `${at.year}-${String(at.month).padStart(2, '0')}`, start = toDay(ym + '-01');
      html = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="bd-wd" drawable aria-hidden="true">${d}</span>`).join('');
      for (let d = 1; d <= daysIn(ym); d++) html += opt(d, d, toISO(start + d - 1) > today, `aria-label="${say(toISO(start + d - 1))} ${at.year}" ${d === 1 ? `style="grid-column-start:${weekdayOf(start) + 1}"` : ''}`);
    }
    this.host.dataset.level = level;
    this.host.innerHTML = html;
    this.opts = [...this.host.querySelectorAll('.bd-opt')];
    this.cache.clear();
  }
  // #endregion birth-build

  mark() {
    const v = this.input.value, on = isISO(v) && this.level === 'day' && +v.slice(0, 4) === this.at.year && +v.slice(5, 7) === this.at.month ? +v.slice(8) : null;
    for (const o of this.opts) { o.toggleAttribute('data-on', +o.dataset.v === on); if (this.level === 'day') o.setAttribute('aria-pressed', String(+o.dataset.v === on)); }
  }

  // #region birth-validate
  validate() {
    const { input, today, minAge } = this;
    // min and max (120 years ago to today) are the input's own. The age rule is a custom error.
    input.setCustomValidity(isISO(input.value) && input.value <= today && ageOn(input.value, today) < minAge ? `You need to be ${minAge} or over.` : '');
  }
  // #endregion birth-validate

  sync() {
    this.validate();
    const { input, today } = this, v = input.value;
    // A typed or restored date opens the month it is in.
    if (isISO(v)) {
      const at = { decade: Math.floor(+v.slice(0, 4) / 10) * 10, year: +v.slice(0, 4), month: +v.slice(5, 7) };
      if (this.level !== 'day' || at.year !== this.at.year || at.month !== this.at.month) { this.at = at; this.go('day', null, 1); }
    } else if (this.level === 'day' && !v && this.picked) { this.at = {}; this.go('decade', null, -1); }
    this.picked = isISO(v);
    this.mark();
    const bad = input.validationMessage, ok = isISO(v) && input.validity.valid, days = ok ? daysToBirthday(v, today) : 0;
    this.sum.classList.toggle('bad', isISO(v) && !ok);
    this.sum.innerHTML = ok ? `<b>${ageOn(v, today)}</b> years old, born on a ${say(v).split(' ')[0]}. ${days ? `Next birthday in ${days} day${days > 1 ? 's' : ''}.` : 'Happy birthday.'}` : isISO(v) ? bad : 'Type it, or tap the decade.';
    this.request();
  }

  // #region birth-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card-a', 'card-b', 'edge', 'rule', 'tile']);
    const bg = ctx.createLinearGradient(0, 0, w, h); bg.addColorStop(0, c['card-a']); bg.addColorStop(1, c['card-b']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = bg; ctx.fill();
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 12); ctx.fillStyle = 'rgb(255 255 255 / .7)'; ctx.fill(); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    for (const el of this.$$('.bd-ask, .dp-field, .bd-crumb, .bd-step, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });

    const s = boxIn(this.canvas, this.host), { level } = this;

    let again = false;
    const t = this.turn ? clamp((now - this.turn.t0) / 340) : 1, e = easeOut(t);
    if (this.turn && t >= 1) { this.turn.ghost.width = 0; this.turn = null; }
    const zoom = (ox, oy, k) => { ctx.translate(ox, oy); ctx.scale(k, k); ctx.translate(-ox, -oy); };
    if (this.turn) {
      // The step that was left grows from the tapped button and fades (or shrinks back, on the way out).
      const { ghost, b, dir, ox, oy } = this.turn;
      ctx.save(); ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); ctx.clip(); ctx.globalAlpha = 1 - e; zoom(ox, oy, dir > 0 ? 1 + e * 1.4 : 1 - e * 0.3); ctx.drawImage(ghost, b.x, b.y, b.w, b.h); ctx.restore();
      again = true;
    }
    ctx.save();
    if (this.turn) { ctx.globalAlpha = e; zoom(s.x + s.w / 2, s.y + s.h / 2, this.turn.dir > 0 ? 0.72 + e * 0.28 : 1.3 - e * 0.3); }
    for (const o of this.opts) {
      const b = this.box(o), on = o.hasAttribute('data-on');
      if (!o.disabled) { rr(ctx, b.x + 3, b.y + 3, b.w - 6, b.h - 6, level === 'day' ? 99 : 14); ctx.fillStyle = on ? c.edge : c.tile; ctx.fill(); }
      this.draw(ctx, o);
    }
    for (const el of this.host.querySelectorAll('.bd-wd')) this.draw(ctx, el);
    ctx.restore();
    // A tapped day that makes a valid date throws a few paper shapes from the day.
    const on = this.burst && this.opts.find((o) => o.hasAttribute('data-on')), p = this.burst ? (now - this.burst) / 1100 : 1;
    if (on && p < 1) {
      const b = this.box(on), colours = [c.edge, '#ffb020', '#7c5cff', '#35c48d'];
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4, v = 70 + (i % 5) * 34, x = b.x + b.w / 2 + Math.cos(a) * v * p, y = b.y + b.h / 2 + Math.sin(a) * v * p - 60 * p + 190 * p * p;
        ctx.save(); ctx.globalAlpha = 1 - p * p; ctx.translate(x, y); ctx.rotate(a + p * 9); ctx.fillStyle = colours[i % 4]; ctx.fillRect(-4, -2, 8, 4); ctx.restore();
      }
      again = true;
    } else this.burst = 0;
    return again;
  }
  // #endregion birth-paint
}
