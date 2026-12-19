// date-pickers/words.js: a date typed in words. "next Friday at 3pm" in a text field is read by a small set
// of rules and written into an <input type="datetime-local">, which is the value the form sends. The canvas
// paints a mark under the words it understood, inside the text field, and an arc from today to the day.
import { Card, field, park, vars, boxIn, rr, setValue, clamp, lerp, easeOut, toDay, toISO, isISO, weekdayOf, todayISO, daysIn, say, hhmm, minutesOf, reducedMotion } from './core.js';

// #region words-read
const DAYS = 'mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2 };
/**
 * Read a date and a time out of a phrase. `now` is "YYYY-MM-DDTHH:MM" on the reader's clock. Returns the
 * value for a datetime-local input ('' if nothing was understood) and the [start, end] of each part read.
 */
export function readDate(text, now) {
  let work = text.toLowerCase(), day = null, mins = null;
  const today = toDay(now.slice(0, 10)), nowMins = minutesOf(now.slice(11)), spans = [], [y, mo] = now.split('-').map(Number);
  // Each rule that matches is cut out of the phrase, so a later rule can't read the same words again.
  const take = (re, fn) => { const m = re.exec(work); if (!m) return false; if (fn(m) === false) return false; spans.push([m.index, m.index + m[0].length]); work = work.slice(0, m.index) + ' '.repeat(m[0].length) + work.slice(m.index + m[0].length); return true; };
  const month = (name) => MONTHS.split('|').findIndex((p) => new RegExp(`^(?:${p})$`).test(name)) + 1;
  const date = (d, m, year) => { if (!m || d < 1 || d > 31 || m > 12) return false; let iso = `${year || y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (!year && toDay(iso) < today) iso = `${y + 1}${iso.slice(4)}`; if (toISO(toDay(iso)) !== iso) return false; day = toDay(iso); };
  // Times first, so "at 3" isn't read as a day of the month.
  take(/\b(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?/, (m) => { const h = (+m[1] % 12) + (m[3] === 'pm' || (!m[3] && +m[1] >= 12) ? 12 : 0); if (+m[1] > 23 || +m[2] > 59) return false; mins = (m[3] ? h : +m[1]) * 60 + +m[2]; })
    || take(/\b(?:at\s+)?(\d{1,2})\s*(am|pm)\b/, (m) => { if (+m[1] < 1 || +m[1] > 12) return false; mins = ((+m[1] % 12) + (m[2] === 'pm' ? 12 : 0)) * 60; })
    || take(/\bat\s+(\d{1,2})\b/, (m) => { if (+m[1] > 23) return false; mins = (+m[1] < 8 ? +m[1] + 12 : +m[1]) * 60; })
    || take(/\b(?:at\s+)?(noon|midday|midnight)\b/, (m) => { mins = m[1] === 'midnight' ? 0 : 720; })
    || take(/\b(?:in the\s+)?(morning|afternoon|evening)\b/, (m) => { mins = { morning: 540, afternoon: 840, evening: 1080 }[m[1]]; });
  // Then one day.
  take(/\bin\s+(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|a couple of)\s+(min(?:ute)?|hour|hr|day|week|fortnight|month|year)s?\b/, (m) => {
    const n = NUMBERS[m[1].split(' ')[1] ?? m[1]] ?? +m[1], unit = m[2];
    if (unit.startsWith('min') || unit === 'hour' || unit === 'hr') { const at = nowMins + n * (unit.startsWith('min') ? 1 : 60); day = today + Math.floor(at / 1440); mins = at % 1440; }
    else if (unit === 'month' || unit === 'year') { const t = (unit === 'year' ? n * 12 : n) + mo - 1, ym = `${y + Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; day = toDay(`${ym}-${String(Math.min(+now.slice(8, 10), daysIn(ym))).padStart(2, '0')}`); }
    else day = today + n * { day: 1, week: 7, fortnight: 14 }[unit];
  })
    || take(/\bday after tomorrow\b/, () => { day = today + 2; })
    || take(/\b(today|tonight)\b/, (m) => { day = today; if (m[1] === 'tonight') mins ??= 1200; })
    || take(/\b(tomorrow|tmrw)\b/, () => { day = today + 1; })
    || take(/\bnext week\b/, () => { day = today - weekdayOf(today) + 7; })
    || take(/\bnext month\b/, () => { day = toDay(`${mo === 12 ? y + 1 : y}-${String((mo % 12) + 1).padStart(2, '0')}-01`); })
    || take(/\b(next|this)?\s*weekend\b/, (m) => { day = today - weekdayOf(today) + 5 + (m[1] === 'next' || weekdayOf(today) > 5 ? 7 : 0); if (day === today && mins !== null && mins <= nowMins) day++; })
    || take(/\bend of (?:the )?(week|month)\b/, (m) => { day = m[1] === 'week' ? today - weekdayOf(today) + 4 + (weekdayOf(today) > 4 ? 7 : 0) : toDay(`${now.slice(0, 7)}-${daysIn(now.slice(0, 7))}`); })
    || take(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS})\\b(?:,?\\s+(\\d{4}))?`), (m) => date(+m[1], month(m[2]), +m[3]))
    || take(new RegExp(`\\b(?:on\\s+)?(${MONTHS})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`), (m) => date(+m[2], month(m[1]), +m[3]))
    || take(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/, (m) => date(+m[1], +m[2], +m[3]))
    // "Friday" is the next one, never today. "next Friday" skips the one in this week.
    || take(new RegExp(`\\b(?:(next|this|on)\\s+)?(${DAYS})\\b`), (m) => { const want = DAYS.split('|').findIndex((p) => new RegExp(`^(?:${p})$`).test(m[2])), ahead = ((want - weekdayOf(today) + 6) % 7) + 1; day = today + ahead + (m[1] === 'next' && weekdayOf(today) + ahead < 7 ? 7 : 0); });
  if (day === null && mins === null) return { value: '', spans: [], timed: false };
  const timed = mins !== null;
  day ??= mins > nowMins ? today : today + 1;          // a time alone is the next time the clock shows it
  return { value: `${toISO(day)}T${hhmm(mins ?? 540)}`, spans: spans.sort((a, b) => a[0] - b[0]), timed };
}
// #endregion words-read

// #region words-model
/** For a phrase the rules can't read: the browser's built-in language model, if it's already on the device. */
export async function askModel(text, now) {
  const LM = globalThis.LanguageModel;
  if (!LM || await LM.availability() !== 'available') return '';
  const session = await LM.create({ initialPrompts: [{ role: 'system', content: `It is ${now} (${say(now.slice(0, 10))}). Reply with only the date and time the user means, as YYYY-MM-DDTHH:MM. If there is none, reply NONE.` }] });
  try { return /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.exec(await session.prompt(text))?.[0] ?? ''; } finally { session.destroy(); }
}
// #endregion words-model

const CHIPS = [['Later today', 'in 3 hours'], ['Tomorrow', 'tomorrow at 9am'], ['This weekend', 'this weekend at 10am'], ['Next week', 'next week at 9am'], ['In a fortnight', 'in a fortnight']];

export class WordsCard extends Card {
  constructor(canvas, { now = `${todayISO()}T${hhmm(new Date().getHours() * 60 + new Date().getMinutes())}`, text = '' } = {}) {
    super(canvas, `
      <div class="wd-top"><div class="wd-title" drawable><b>Remind me</b><span>Call the dentist</span></div></div>
      <div class="dp-fields one"><label class="dp-field wd-say" drawable><span>When</span><input type="text" name="say" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="next Friday at 3pm" value="${text}"></label></div>
      <div class="wd-chips">${CHIPS.map(([name, phrase]) => `<button type="button" class="wd-chip" drawable data-say="${phrase}">${name}</button>`).join('')}</div>
      <div class="dp-week" drawable aria-hidden="true">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="wd-map"></div>
      <div class="dp-fields one">${field('Understood as', `type="datetime-local" name="when" required min="${now}"`)}</div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Set reminder</button></div>`);
    Object.assign(this, { now, today: now.slice(0, 10), words: this.$('input[type="text"]'), input: this.$('input[type="datetime-local"]'), host: this.$('.wd-map'), sum: this.$('.dp-sum'), spans: [], dot: null, arcAt: 0, via: '' });
    this.guard(this.input);
    this.words.addEventListener('input', () => this.read());
    this.words.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.form?.requestSubmit(); } });
    this.input.addEventListener('input', () => { if (!this.reading) { this.spans = []; this.via = ''; } this.sync(); });
    canvas.addEventListener('click', (e) => {
      const chip = e.target.closest('.wd-chip'), d = e.target.closest('.wd-day');
      if (chip) { this.words.value = chip.dataset.say; this.read(); }
      if (d && !d.disabled) { this.spans = []; this.via = ''; setValue(this.input, `${d.dataset.date}T${this.input.value.slice(11, 16) || '09:00'}`); }
    });
    this.build();
    if (text) this.read(); else this.start();
  }

  // #region words-use
  /** The text changed: read it and write the datetime-local input, the way a tap on a day would. */
  read() {
    const text = this.words.value, r = readDate(text, this.now);
    this.spans = r.spans; this.via = r.value ? 'rules' : '';
    this.input.value = '';
    this.reading = true;
    if (r.value) setValue(this.input, r.value);
    this.reading = false;
    if (!this.stage) this.start(); else this.sync();
    clearTimeout(this.asking);
    // Nothing read: after a pause, ask the browser's model, if there is one.
    if (!r.value && text.trim().length > 3) this.asking = setTimeout(async () => { const v = await askModel(text, this.now).catch(() => ''); if (v && this.words.value === text) { this.via = 'model'; setValue(this.input, v); this.sync(); } }, 700);
  }
  // #endregion words-use

  /** Six weeks of days as buttons, from this week, or from two weeks before a day that is further off. */
  build() {
    const t = toDay(this.today), v = isISO(this.input.value.slice(0, 10)) ? toDay(this.input.value.slice(0, 10)) : t;
    const from = v - weekdayOf(v) - 14 > t - weekdayOf(t) + 14 ? v - weekdayOf(v) - 14 : t - weekdayOf(t);
    if (from === this.from) return;
    this.from = from;
    this.host.innerHTML = Array.from({ length: 42 }, (_, i) => { const iso = toISO(from + i); return `<button type="button" class="wd-day" drawable tabindex="-1" data-date="${iso}" aria-label="${say(iso)}" ${from + i < t ? 'disabled' : ''}>${+iso.slice(8) === 1 ? `<i>${say(iso, 'mon')}</i>` : ''}<b>${+iso.slice(8)}</b></button>`; }).join('');
    this.days = [...this.host.children];
    this.cache.clear();
  }

  sync() {
    const { input, words } = this, v = input.value, ok = input.validity.valid && !!v;
    words.setCustomValidity(words.value.trim() && !v ? 'I couldn’t read a date in that.' : '');
    this.build();
    const iso = v.slice(0, 10);
    if (iso !== this.shown) { this.shown = iso; this.arcAt = performance.now(); }
    for (const d of this.days) { d.toggleAttribute('data-on', d.dataset.date === iso); d.toggleAttribute('data-today', d.dataset.date === this.today); d.tabIndex = d.dataset.date === (iso || this.today) ? 0 : -1; }
    const n = v ? toDay(iso) - toDay(this.today) : 0;
    this.sum.classList.toggle('bad', !ok && (!!v || !!words.value.trim()));
    this.sum.innerHTML = ok ? `<b>${say(iso, 'short')}, ${v.slice(11, 16)}</b> ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}${this.via === 'model' ? ', read by the browser’s model' : ''}` : v ? input.validationMessage : words.validationMessage || 'Type a day, or tap one.';
    this.request();
  }

  // #region words-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'mark', 'tile', 'soft']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    for (const f of this.$$('.dp-fields')) { const b = boxIn(this.canvas, f); rr(ctx, b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke(); }
    // A mark under each part of the phrase that was read. It's painted first and the text field, which has
    // no background, is drawn over it. The widths come from measureText() in the field's own font.
    const t = boxIn(this.canvas, this.words), text = this.words.value;
    ctx.save(); ctx.beginPath(); ctx.rect(t.x - 3, t.y - 4, t.w + 6, t.h + 8); ctx.clip();
    ctx.font = getComputedStyle(this.words).font; ctx.fillStyle = c.mark;
    for (const [a, b] of this.spans) { const x = t.x + ctx.measureText(text.slice(0, a)).width - this.words.scrollLeft; rr(ctx, x - 3, t.y - 2, ctx.measureText(text.slice(a, b)).width + 6, t.h + 4, 6); ctx.fill(); }
    ctx.restore();
    for (const el of this.$$('.wd-title, .dp-field, .wd-chip, .dp-week, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });

    // The days, with a disc that slides to the day that was read and an arc to it from today.
    let again = false;
    const on = this.days.find((d) => d.hasAttribute('data-on')), from = this.days.find((d) => d.hasAttribute('data-today'));
    if (from) { const b = this.box(from); ctx.strokeStyle = c.soft; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h / 2, 16, 0, Math.PI * 2); ctx.stroke(); }
    if (on) {
      const b = this.box(on), to = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      this.dot = !this.dot || reducedMotion() ? to : { x: lerp(this.dot.x, to.x, 0.2), y: lerp(this.dot.y, to.y, 0.2) };
      if (Math.hypot(this.dot.x - to.x, this.dot.y - to.y) > 0.5) again = true; else this.dot = to;
      ctx.fillStyle = c.edge; ctx.beginPath(); ctx.arc(this.dot.x, this.dot.y, 17, 0, Math.PI * 2); ctx.fill();
      const a = from ? this.box(from) : null, p = reducedMotion() ? 1 : easeOut(clamp((now - this.arcAt) / 500));
      if (a && from !== on) {
        const x0 = a.x + a.w / 2, y0 = a.y + a.h / 2, mx = (x0 + to.x) / 2, my = Math.min(y0, to.y) - 26 - Math.abs(to.x - x0) * 0.12;
        ctx.save(); ctx.strokeStyle = c.edge; ctx.lineWidth = 2; ctx.setLineDash([2, 5]); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y0 - 16);
        for (let i = 1; i <= 24 * p; i++) { const k = i / 24; ctx.lineTo((1 - k) ** 2 * x0 + 2 * k * (1 - k) * mx + k * k * to.x, (1 - k) ** 2 * (y0 - 16) + 2 * k * (1 - k) * my + k * k * (to.y - 17)); }
        ctx.stroke(); ctx.restore();
        if (p < 1) again = true;
      }
    } else this.dot = null;
    for (const d of this.days) this.draw(ctx, d);
    return again;
  }
  // #endregion words-paint
}
