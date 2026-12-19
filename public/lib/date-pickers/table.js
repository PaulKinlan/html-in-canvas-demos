// date-pickers/table.js: a restaurant table. An <input type="date">, an <input type="time" step="1800">
// and a <select> for the party. The canvas draws four weeks of day buttons along a curved strip that can
// be dragged, and the time slots of the chosen day, which flip in when the day or the party changes.
import { Card, field, toDay, toISO, isISO, weekdayOf, todayISO, say, hash, hhmm, minutesOf, setValue, vars, boxIn, rr, clamp, lerp, easeOut, back, park, put, reducedMotion } from './core.js';

const TIMES = [720, 750, 780, 810, 840, 870, 1080, 1110, 1140, 1170, 1200, 1230, 1260, 1290];   // 12:00 to 14:30, 18:00 to 21:30
// #region table-rules
/** free, few or gone for a table of this size at this time. Made up, but the same every time. */
export function tableAt(iso, min, party) {
  const busy = hash(iso + min) + (weekdayOf(toDay(iso)) >= 4 ? 0.2 : 0) + (min >= 1140 && min <= 1230 ? 0.15 : 0) + party * 0.02;
  return busy > 1.08 ? 'gone' : busy > 0.9 ? 'few' : 'free';
}
export function checkTable(iso, time, party) {
  const r = { date: '', time: '' }, min = minutesOf(time);
  if (isISO(iso) && weekdayOf(toDay(iso)) === 0) r.date = 'Closed on Mondays.';
  if (Number.isNaN(min) || r.date) return r;
  if (min > 870 && min < 1080) r.time = 'The kitchen is closed between 15:00 and 18:00.';
  else if (TIMES.includes(min) && isISO(iso) && tableAt(iso, min, party) === 'gone') r.time = `${hhmm(min)} is fully booked for ${party}.`;
  return r;
}
// #endregion table-rules

export class TableCard extends Card {
  constructor(canvas, { today = todayISO(), date = today, time = '' } = {}) {
    time ||= hhmm([1170, 1200, 1140, 1230, 1110].find((m) => tableAt(date, m, 2) !== 'gone') ?? 1080);
        const t = toDay(today);
    super(canvas, `
      <div class="tb-hero"><div class="tb-name" drawable><b>Osteria Sole</b><span>Wood oven · natural wine</span></div></div>
      <div class="dp-fields three">
        <label class="dp-field" drawable><span>Guests</span><select name="party">${[1, 2, 3, 4, 5, 6].map((n) => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${field('Date', `type="date" name="date" required min="${today}" max="${toISO(t + 27)}" value="${date}"`)}
        ${field('Time', `type="time" name="time" required min="12:00" max="21:30" step="1800" value="${time}"`)}</div>
      <div class="tb-strip">${Array.from({ length: 28 }, (_, i) => { const iso = toISO(t + i); return `<button type="button" class="tb-chip" drawable tabindex="-1" data-date="${iso}" aria-label="${say(iso)}" ${weekdayOf(t + i) === 0 ? 'data-closed' : ''}><span>${i === 0 ? 'Today' : say(iso, 'wd')}</span><b>${+iso.slice(8)}</b><i>${say(iso, 'mon')}</i></button>`; }).join('')}</div>
      <div class="tb-slots"><div class="tb-group" drawable>Lunch</div>${TIMES.slice(0, 6).map(slot).join('')}<div class="tb-group" drawable>Dinner</div>${TIMES.slice(6).map(slot).join('')}</div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Book table</button></div>`);
    function slot(min) { return `<button type="button" class="tb-slot" drawable data-time="${hhmm(min)}"><b>${hhmm(min)}</b><i></i></button>`; }
    Object.assign(this, { today, t0: t, date: this.$('input[type="date"]'), time: this.$('input[type="time"]'), party: this.$('select'), chips: this.$$('.tb-chip'), slots: this.$$('.tb-slot'), sum: this.$('.dp-sum') });
    this.pos = this.target = clamp(toDay(date) - t, 0, 27); this.flipAt = 0; this.popAt = 0;
    this.guard(this.date); this.guard(this.time);
    for (const el of [this.date, this.time, this.party]) el.addEventListener('input', () => this.sync());
    canvas.addEventListener('click', (e) => {
      if (this.dragged) { this.dragged = false; return; }
      const chip = e.target.closest('.tb-chip'), slot = e.target.closest('.tb-slot');
      if (chip) setValue(this.date, chip.dataset.date);
      if (slot && !slot.disabled) { this.popAt = performance.now(); setValue(this.time, slot.dataset.time); }
    });
    // #region table-drag
    // Dragging the strip: the pointer moves the position, and letting go throws it on to a whole day.
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { const r = canvas.getBoundingClientRect(), b = boxIn(canvas, this.$('.tb-strip')), y = e.clientY - r.top; if (y >= b.y && y <= b.y + b.h) drag = { x: e.clientX, pos: this.pos, v: 0, last: e.clientX, id: e.pointerId }; });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (Math.abs(e.clientX - drag.x) > 6) this.dragged = true;
      if (!this.dragged) return;
      drag.v = lerp(drag.v, e.clientX - drag.last, 0.5); drag.last = e.clientX;
      this.pos = this.target = clamp(drag.pos - (e.clientX - drag.x) / TableCard.STEP, -0.4, 27.4);
      this.request();
    });
    const up = () => { if (drag && this.dragged) { this.target = clamp(Math.round(this.pos - (drag.v * 6) / TableCard.STEP), 0, 27); setValue(this.date, toISO(t + this.target)); this.request(); setTimeout(() => { this.dragged = false; }, 60); } drag = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    // #endregion table-drag
    canvas.addEventListener('keydown', (e) => { const chip = e.target.closest?.('.tb-chip'); if (!chip || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); const i = clamp(this.chips.indexOf(chip) + (e.key === 'ArrowLeft' ? -1 : 1), 0, 27); setValue(this.date, this.chips[i].dataset.date); this.chips[i].focus({ preventScroll: true }); });
    this.start();
  }
  static STEP = 62;

  sync() {
    const iso = this.date.value, party = +this.party.value, r = checkTable(iso, this.time.value, party);
    this.date.setCustomValidity(r.date); this.time.setCustomValidity(r.time);
    const i = isISO(iso) ? toDay(iso) - this.t0 : -1;
    if (i >= 0 && i <= 27) this.target = i;
    this.chips.forEach((c, k) => { c.setAttribute('aria-pressed', String(k === i)); c.tabIndex = k === (i >= 0 && i <= 27 ? i : 0) ? 0 : -1; });
    const key = iso + party;
    if (key !== this.key) { this.key = key; this.flipAt = performance.now(); }
    const closed = !!r.date || !isISO(iso);
    for (const s of this.slots) {
      const state = closed ? 'gone' : tableAt(iso, minutesOf(s.dataset.time), party);
      s.disabled = state === 'gone'; s.dataset.state = state;
      s.querySelector('i').textContent = closed ? '' : state === 'few' ? '2 left' : state === 'gone' ? 'full' : '';
      s.setAttribute('aria-pressed', String(s.dataset.time === this.time.value.slice(0, 5) && !s.disabled));
    }
    const bad = this.date.validationMessage || this.time.validationMessage;
    this.sum.classList.toggle('bad', !!bad);
    this.sum.innerHTML = bad || `<b>${this.time.value}</b> ${say(iso, 'short')}, table for ${party}`;
    this.request();
  }

  // #region table-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'awning', 'awning-2', 'chip', 'few']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    // The awning: stripes with a scalloped edge.
    const hero = boxIn(this.canvas, this.$('.tb-hero')), sw = w / 9;
    ctx.save(); rr(ctx, 0, 0, w, h, 22); ctx.clip();
    for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? c['awning-2'] : c.awning; ctx.fillRect(i * sw, 0, sw + 1, hero.h - 10); ctx.beginPath(); ctx.arc(i * sw + sw / 2, hero.h - 10, sw / 2, 0, Math.PI); ctx.fill(); }
    const shade = ctx.createLinearGradient(0, 0, 0, hero.h); shade.addColorStop(0, 'rgb(0 0 0 / .28)'); shade.addColorStop(1, 'transparent'); ctx.fillStyle = shade; ctx.fillRect(0, 0, w, hero.h);
    ctx.restore();
    this.draw(ctx, this.$('.tb-name'));
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 10); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    for (const el of this.$$('.dp-field, .tb-group, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });

    // The strip. The day in the middle is the chosen one. Days further out are smaller, lower and fainter.
    let again = false;
    if (Math.abs(this.pos - this.target) > 0.002) { this.pos = reducedMotion() ? this.target : lerp(this.pos, this.target, 0.18); again = true; } else this.pos = this.target;
    const strip = boxIn(this.canvas, this.$('.tb-strip')), cx = w / 2, cw = this.chips[0].offsetWidth, ch = this.chips[0].offsetHeight;
    rr(ctx, cx - cw / 2 - 3, strip.y + 4, cw + 6, ch + 6, 16); ctx.fillStyle = c.edge; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(0, strip.y, w, strip.h); ctx.clip();
    this.chips.forEach((chip, i) => {
      const d = i - this.pos, x = cx + d * TableCard.STEP, far = Math.abs(d);
      if (x < -cw || x > w + cw) { park(this.canvas, chip); return; }
      const s = 1 - Math.min(0.26, far * 0.075);
      ctx.save(); ctx.globalAlpha = clamp(1.15 - far * 0.2, 0.25, 1) * (chip.hasAttribute('data-closed') ? 0.45 : 1);
      ctx.translate(x, strip.y + 7 + ch / 2 + far * far * 1.6); ctx.scale(s, s);
      // The chosen day is drawn in the light colour while it is under the frame.
      chip.toggleAttribute('data-mid', far < 0.5);
      put(ctx, chip, -cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    });
    ctx.restore();

    // The slots flip in one after another. The chosen one sits on a disc that pops.
    this.slots.forEach((s, i) => {
      const b = this.box(s), p = reducedMotion() ? 1 : clamp((now - this.flipAt - i * 22) / 240);
      if (p < 1) again = true;
      if (s.dataset.state !== 'gone' || true) {
        const on = s.getAttribute('aria-pressed') === 'true', pop = on ? back(clamp((now - this.popAt) / 280)) : 1;
        if (on && pop !== 1) again = true;
        ctx.save(); ctx.translate(b.x + b.w / 2, b.y + b.h / 2); ctx.scale(on ? Math.max(0.6, pop) : 1, easeOut(p));
        rr(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 12);
        ctx.fillStyle = on ? c.edge : s.dataset.state === 'few' ? c.few : c.chip; ctx.globalAlpha = s.disabled ? 0.4 : 1; ctx.fill();
        ctx.restore();
      }
      this.draw(ctx, s, { sy: Math.max(0.02, easeOut(p)), alpha: p });
    });
    return again;
  }
  // #endregion table-paint
}
