// date-pickers/meeting.js: booking a call across time zones. One <input type="datetime-local" step="1800">
// in the host's time, a length and the guest's time zone. The canvas draws a working week with the host's
// meetings, the guest's clock down the right side with their night shaded, and the chosen block.
import { Card, field, toDay, toISO, isISO, weekdayOf, todayISO, say, hash, hhmm, minutesOf, setValue, wallTimeIn, vars, boxIn, rr, lerp, reducedMotion } from './core.js';

const OPEN = 540, CLOSE = 1080, ROWS = (CLOSE - OPEN) / 30;       // 09:00 to 18:00 in half hours
const ZONES = { 'America/New_York': 'New York', 'America/Los_Angeles': 'San Francisco', 'Europe/Berlin': 'Berlin', 'Asia/Kolkata': 'Bengaluru', 'Asia/Tokyo': 'Tokyo', 'Australia/Sydney': 'Sydney' };
// #region meeting-rules
/** The host's meetings on a day, as [start, end, title] in minutes. Made up, the same every time. */
export function busyOn(iso) {
  const names = ['Sync', 'Review', '1:1', 'Plan', 'Hiring', 'Demo'], out = [[750, 810, 'Lunch']];
  for (let k = 0; k < 2; k++) {
    const start = OPEN + Math.floor(hash(iso + 'm' + k) * (ROWS - 2)) * 30, end = start + 30 * (1 + Math.floor(hash(iso + 'l' + k) * 3));
    if (end <= CLOSE && !out.some(([a, b]) => start < b && end > a)) out.push([start, end, names[Math.floor(hash(iso + 'n' + k) * names.length)]]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}
export function checkMeeting(value, length) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return '';
  const iso = value.slice(0, 10), start = minutesOf(value.slice(11)), end = start + length;
  if (weekdayOf(toDay(iso)) > 4) return 'Priya takes calls on weekdays.';
  if (start < OPEN || end > CLOSE) return 'Priya takes calls between 09:00 and 18:00.';
  const hit = busyOn(iso).find(([a, b]) => start < b && end > a);
  return hit ? `That overlaps ${hit[2]} (${hhmm(hit[0])} to ${hhmm(hit[1])}).` : '';
}
// #endregion meeting-rules

export class MeetingCard extends Card {
  constructor(canvas, { today = todayISO(), zone = 'Europe/London', start = '' } = {}) {
    super(canvas, `
      <div class="mt-top"><div class="mt-who" drawable><b>Intro call with Priya</b><span>Her calendar, London time</span></div></div>
      <div class="dp-fields one">${field('Starts', `type="datetime-local" name="start" required step="1800" value="${start}"`)}</div>
      <div class="dp-fields two"><label class="dp-field" drawable><span>Length</span><select name="length"><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">1 hour</option></select></label>
        <label class="dp-field" drawable><span>Your time zone</span><select name="zone">${Object.entries(ZONES).map(([z, n]) => `<option value="${z}">${n}</option>`).join('')}</select></label></div>
      <div class="mt-week"></div>
      <div class="dp-float"><output class="mt-pick" drawable></output></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Confirm</button></div>`);
    Object.assign(this, { today, zone, input: this.$('input'), length: this.$('select[name="length"]'), guest: this.$('select[name="zone"]'), host: this.$('.mt-week'), pickEl: this.$('.mt-pick'), sum: this.$('.dp-sum'), block: null });
    this.input.min = today + 'T00:00';
    const d = toDay(isISO(start.slice(0, 10)) ? start.slice(0, 10) : today);
    this.monday = d - weekdayOf(d) + (weekdayOf(d) > 4 ? 7 : 0);
    this.guard(this.input);
    for (const el of [this.input, this.length, this.guest]) el.addEventListener('input', () => { const v = this.input.value.slice(0, 10); if (el === this.input && isISO(v)) this.showWeek(toDay(v)); this.sync(); });
    canvas.addEventListener('click', (e) => {
      if (e.target.closest('.dp-prev')) return this.showWeek(this.monday - 7);
      if (e.target.closest('.dp-next')) return this.showWeek(this.monday + 7);
      const s = e.target.closest('.mt-slot');
      if (s && !s.disabled) setValue(this.input, s.dataset.at);
    });
    this.build();
    this.start();
  }

  showWeek(day) { const m = day - weekdayOf(day); if (m !== this.monday) { this.monday = m; this.build(); this.sync(); } }

  // #region meeting-build
  /** One week: five day names, a button for each free half hour, and a box for each meeting. */
  build() {
    const days = Array.from({ length: 5 }, (_, i) => toISO(this.monday + i));
    let html = `<div class="dp-head"><button type="button" class="dp-prev" drawable aria-label="Previous week" ${this.monday <= toDay(this.today) - weekdayOf(toDay(this.today)) ? 'disabled' : ''}>‹</button>
      <div class="dp-title" drawable>${+days[0].slice(8)} ${say(days[0], 'mon')} to ${+days[4].slice(8)} ${say(days[4], 'mon')}</div><button type="button" class="dp-next" drawable aria-label="Next week">›</button></div><div class="mt-grid">`;
    days.forEach((iso, col) => {
      html += `<div class="mt-day" drawable style="grid-column:${col + 2};grid-row:1"><span>${say(iso, 'wd')}</span><b>${+iso.slice(8)}</b></div>`;
      const busy = busyOn(iso);
      for (const [a, b, title] of busy) html += `<div class="mt-busy" drawable style="grid-column:${col + 2};grid-row:${(a - OPEN) / 30 + 2} / span ${(b - a) / 30}">${title}</div>`;
      for (let m = OPEN; m < CLOSE; m += 30) {
        if (busy.some(([a, b]) => m >= a && m < b)) continue;
        html += `<button type="button" class="mt-slot" drawable tabindex="-1" data-at="${iso}T${hhmm(m)}" style="grid-column:${col + 2};grid-row:${(m - OPEN) / 30 + 2}" aria-label="${say(iso)}, ${hhmm(m)}" ${iso < this.today ? 'disabled' : ''}>${hhmm(m)}</button>`;
      }
    });
    this.host.innerHTML = html + '</div>';
    this.days = days;
    this.slots = [...this.host.querySelectorAll('.mt-slot')];
    this.parts = [...this.host.querySelectorAll('.dp-prev, .dp-next, .dp-title, .mt-day, .mt-busy')];
    this.grid = this.host.querySelector('.mt-grid');
    this.cache.clear();
  }
  // #endregion meeting-build

  sync() {
    const v = this.input.value, len = +this.length.value, why = checkMeeting(v, len);
    this.input.setCustomValidity(why);
    for (const s of this.slots ?? []) { s.setAttribute('aria-pressed', String(s.dataset.at === v)); s.tabIndex = s.dataset.at === v ? 0 : -1; }
    const there = wallTimeIn(v, this.zone, this.guest.value), bad = this.input.validationMessage, city = ZONES[this.guest.value];
    this.there = there; this.bad = !!why;
    const end = there ? hhmm(minutesOf(there.text.slice(11)) + len) : '';
    const hour = there ? +there.text.slice(11, 13) : 12;
    this.pickEl.textContent = v ? `${v.slice(11)} to ${hhmm(minutesOf(v.slice(11)) + len)}` : '';
    this.sum.classList.toggle('bad', !!bad && !!v);
    this.sum.innerHTML = !v ? 'Tap a free half hour' : bad ? bad : `<b>${there.text.slice(11)}</b> to ${end} in ${city}${there.text.slice(0, 10) !== v.slice(0, 10) ? ` on ${say(there.text.slice(0, 10), 'short')}` : ''}${hour < 7 || hour >= 22 ? ', which is night there' : ''}`;
    this.request();
  }

  // #region meeting-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'bad', 'soft', 'night', 'busy']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    for (const sel of ['.dp-fields.one', '.dp-fields.two']) { const f = boxIn(this.canvas, this.$(sel)); rr(ctx, f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1, 10); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke(); }
    for (const el of this.$$('.mt-who, .dp-field, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });

    const g = boxIn(this.canvas, this.grid), first = this.box(this.host.querySelector('.mt-day')), gut = first.x - g.x, top = first.y + first.h, rowH = (g.y + g.h - top) / ROWS, colW = first.w;
    // The guest's clock for each row of the host's day, and their night as a shade across the week.
    const key = this.days[0] + this.guest.value;
    if (this.clockKey !== key) { this.clockKey = key; this.clock = Array.from({ length: ROWS }, (_, r) => wallTimeIn(`${this.days[0]}T${hhmm(OPEN + r * 30)}`, this.zone, this.guest.value)); }
    const clock = this.clock;
    ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (let r = 0; r <= ROWS; r++) {
      const y = top + r * rowH, min = OPEN + r * 30;
      if (r < ROWS) {
        const there = clock[r], hour = +there.text.slice(11, 13);
        if (hour < 7 || hour >= 22) { const shade = ctx.createLinearGradient(g.x + gut, 0, g.x + g.w, 0); shade.addColorStop(0, 'transparent'); shade.addColorStop(1, c.night); ctx.fillStyle = shade; ctx.fillRect(g.x + gut, y, g.w - gut, rowH); }
        if (min % 60 === 0) { ctx.fillStyle = c.soft; ctx.textAlign = 'left'; ctx.fillText(hhmm(min), g.x, y); ctx.textAlign = 'right'; ctx.fillStyle = hour < 7 || hour >= 22 ? c.edge : c.soft; ctx.fillText(there.text.slice(11), g.x + g.w, y); }
      }
      ctx.strokeStyle = c.rule; ctx.globalAlpha = min % 60 === 0 ? 1 : 0.45; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(g.x + gut, Math.round(y) + 0.5); ctx.lineTo(g.x + gut + colW * 5, Math.round(y) + 0.5); ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const el of this.parts) {
      if (el.classList.contains('mt-busy')) { const b = this.box(el); rr(ctx, b.x + 2, b.y + 1, b.w - 4, b.h - 2, 6); ctx.fillStyle = c.busy; ctx.fill(); }
      this.draw(ctx, el);
    }
    // The chosen block eases to its column, row and length.
    let again = false;
    const v = this.input.value, col = this.days.indexOf(v.slice(0, 10)), start = minutesOf(v.slice(11));
    if (col >= 0 && !Number.isNaN(start)) {
      const want = { x: first.x + col * colW + 2, y: top + ((start - OPEN) / 30) * rowH + 1, h: (+this.length.value / 30) * rowH - 2 };
      this.block = this.block && !reducedMotion() ? { x: lerp(this.block.x, want.x, 0.25), y: lerp(this.block.y, want.y, 0.25), h: lerp(this.block.h, want.h, 0.25) } : want;
      if (Math.abs(this.block.x - want.x) + Math.abs(this.block.y - want.y) + Math.abs(this.block.h - want.h) > 0.5) again = true; else this.block = want;
      ctx.save(); ctx.beginPath(); ctx.rect(g.x, top - 2, g.w, g.y + g.h - top + 4); ctx.clip();
      rr(ctx, this.block.x, this.block.y, colW - 4, this.block.h, 7); ctx.fillStyle = this.bad ? c.bad : c.edge; ctx.fill();
      if (this.bad) { ctx.clip(); ctx.strokeStyle = 'rgb(255 255 255 / .35)'; ctx.lineWidth = 3; for (let x = -this.block.h; x < colW; x += 9) { ctx.beginPath(); ctx.moveTo(this.block.x + x, this.block.y + this.block.h); ctx.lineTo(this.block.x + x + this.block.h, this.block.y); ctx.stroke(); } }
      ctx.restore();
    } else this.block = null;
    for (const s of this.slots) this.draw(ctx, s, { alpha: s.dataset.at === v ? 0 : 1 });
    return again;
  }
  // #endregion meeting-paint
}

/** The first free half hour at or after 10:00 on the next working day. */
export function firstFree(today = todayISO()) {
  for (let d = toDay(today) + 1; ; d++) {
    if (weekdayOf(d) > 4) continue;
    for (let m = 600; m < CLOSE; m += 30) if (!checkMeeting(`${toISO(d)}T${hhmm(m)}`, 30)) return `${toISO(d)}T${hhmm(m)}`;
  }
}
