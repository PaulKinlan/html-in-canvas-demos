// date-pickers/alarm.js: an alarm. One <input type="time" step="300">. The canvas draws two drums of
// buttons (hours and minutes) on a cylinder, and behind them the sky at the time they show.
import { Card, field, hhmm, minutesOf, setValue, vars, boxIn, rr, clamp, lerp, hash, park, put, reducedMotion } from './core.js';

// The sky through a day: hour, colour at the top, colour at the horizon.
const SKY = [[0, [8, 12, 34], [24, 32, 78]], [4.5, [18, 24, 66], [70, 52, 118]], [6.5, [58, 92, 168], [246, 158, 104]], [9, [44, 128, 214], [168, 214, 250]],
  [16, [40, 122, 210], [188, 224, 252]], [18.5, [52, 58, 138], [242, 138, 92]], [20.5, [16, 20, 56], [52, 44, 104]], [24, [8, 12, 34], [24, 32, 78]]];
function skyAt(hour) {
  const i = SKY.findIndex((k) => k[0] > hour), a = SKY[Math.max(0, i - 1)], b = SKY[i] ?? SKY.at(-1), t = (hour - a[0]) / (b[0] - a[0] || 1);
  const mix = (p, q) => `rgb(${p.map((v, k) => Math.round(lerp(v, q[k], t))).join(' ')})`;
  return [mix(a[1], b[1]), mix(a[2], b[2])];
}

export class AlarmCard extends Card {
  constructor(canvas, { time = '07:00' } = {}) {
    const step = 5, nums = (n, by = 1) => Array.from({ length: n }, (_, i) => String(i * by).padStart(2, '0'));
    const drum = (name, items) => `<div class="al-drum" role="listbox" aria-label="${name}">${items.map((v) => `<button type="button" class="al-num" drawable tabindex="-1" role="option" data-v="${+v}">${v}</button>`).join('')}</div>`;
    super(canvas, `
      <div class="al-top">${field('Wake up', `type="time" name="alarm" required step="${step * 60}" value="${time}"`)}<output class="al-in" drawable></output></div>
      <div class="al-drums">${drum('Hour', nums(24))}${drum('Minute', nums(60 / step, step))}</div>
      <div class="al-days" drawable>${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<label><input type="checkbox" name="repeat" value="${i + 1}" ${i < 5 ? 'checked' : ''} aria-label="${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}"><span>${d}</span></label>`).join('')}</div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Set alarm</button></div>`);
    this.input = this.$('input[type="time"]');
    this.drums = this.$$('.al-drum').map((el, k) => ({ el, items: [...el.children], n: el.children.length, by: k ? step : 1, pos: 0, target: 0 }));
    this.guard(this.input);
    this.input.addEventListener('input', () => this.sync());
    canvas.addEventListener('change', (e) => { if (e.target.name === 'repeat') this.sync(); });
    // #region alarm-drag
    const colAt = (e) => { const r = canvas.getBoundingClientRect(), b = boxIn(canvas, this.$('.al-drums')), x = e.clientX - r.left, y = e.clientY - r.top; return y < b.y || y > b.y + b.h ? null : this.drums[x < r.width / 2 ? 0 : 1]; };
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { const d = colAt(e); if (d) drag = { d, y: e.clientY, pos: d.pos, last: e.clientY, v: 0, id: e.pointerId }; });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (Math.abs(e.clientY - drag.y) > 5) this.dragged = true;
      if (!this.dragged) return;
      drag.v = lerp(drag.v, e.clientY - drag.last, 0.5); drag.last = e.clientY;
      drag.d.pos = drag.d.target = drag.pos - (e.clientY - drag.y) / AlarmCard.ROW;
      this.request();
    });
    const up = () => { if (drag && this.dragged) { drag.d.target = Math.round(drag.d.pos - (drag.v * 7) / AlarmCard.ROW); this.commit(); setTimeout(() => { this.dragged = false; }, 60); } drag = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { const d = colAt(e); if (!d) return; e.preventDefault(); d.target = Math.round(d.target) + Math.sign(e.deltaY); this.commit(); }, { passive: false });
    // #endregion alarm-drag
    canvas.addEventListener('click', (e) => {
      const b = e.target.closest('.al-num');
      if (!b || this.dragged) return;
      const d = this.drums.find((x) => x.el === b.parentElement), i = d.items.indexOf(b), near = Math.round(d.target);
      d.target = near + ((((i - near) % d.n) + d.n + d.n / 2) % d.n) - d.n / 2;      // the short way round
      this.commit();
    });
    canvas.addEventListener('keydown', (e) => { const b = e.target.closest?.('.al-num'); if (!b || !['ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); const d = this.drums.find((x) => x.el === b.parentElement); d.target = Math.round(d.target) + (e.key === 'ArrowUp' ? -1 : 1); this.commit(); d.items[((d.target % d.n) + d.n) % d.n].focus({ preventScroll: true }); });
    this.stars = Array.from({ length: 46 }, (_, i) => [hash('sx' + i), hash('sy' + i), 0.5 + hash('sr' + i)]);
    this.start();
  }
  static ROW = 46;

  /** The drums' targets, as the input's value. */
  commit() { const [h, m] = this.drums.map((d) => ((Math.round(d.target) % d.n) + d.n) % d.n * d.by); setValue(this.input, hhmm(h * 60 + m)); this.sync(); }

  sync() {
    const min = minutesOf(this.input.value);
    if (!Number.isNaN(min)) [Math.floor(min / 60), (min % 60) / this.drums[1].by].forEach((v, k) => {
      const d = this.drums[k], near = Math.round(d.target), i = Math.round(v) % d.n;
      // Keep turning the same way: go to the copy of the value that is nearest to where the drum is.
      d.target = near + ((((i - near) % d.n) + d.n + d.n / 2) % d.n) - d.n / 2;
      if (this.first === undefined) d.pos = d.target;
      d.items.forEach((b, j) => { b.setAttribute('aria-selected', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    });
    this.first = false;
    const now = new Date(), mins = Number.isNaN(min) ? null : ((min - now.getHours() * 60 - now.getMinutes()) + 1440) % 1440 || 1440;
    const days = this.$$('input[name="repeat"]').filter((x) => x.checked).length;
    this.$('.al-in').textContent = this.input.validationMessage || (mins === null ? '' : `Rings in ${Math.floor(mins / 60)} h ${mins % 60} min`);
    this.$('.al-in').classList.toggle('bad', !!this.input.validationMessage);
    this.$('.dp-sum').textContent = days === 7 ? 'Every day' : days === 0 ? 'Once' : days === 5 && this.$$('input[name="repeat"]').slice(0, 5).every((x) => x.checked) ? 'Weekdays' : `${days} days a week`;
    this.request();
  }

  // #region alarm-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['edge']);
    let again = false;
    for (const d of this.drums) { if (Math.abs(d.pos - d.target) > 0.003) { d.pos = reducedMotion() ? d.target : lerp(d.pos, d.target, 0.2); again = true; } else d.pos = d.target; }
    // The sky at the time the drums show now, part way between two values while they turn.
    const hour = ((((this.drums[0].pos % 24) + 24) % 24) + (((this.drums[1].pos % 12) + 12) % 12) / 12) % 24, [top, low] = skyAt(hour);
    ctx.save(); rr(ctx, 0, 0, w, h, 22); ctx.clip();
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72); sky.addColorStop(0, top); sky.addColorStop(1, low);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const night = clamp(Math.abs(hour - 12.5) / 2 - 3.1);
    ctx.fillStyle = '#fff';
    for (const [x, y, r] of this.stars) { ctx.globalAlpha = night * (0.35 + 0.65 * r) * 0.8; ctx.beginPath(); ctx.arc(x * w, y * h * 0.6, r, 0, 7); ctx.fill(); }
    // The sun crosses from 06:00 to 19:00, the moon for the rest of the night.
    const day = hour >= 6 && hour <= 19, t = day ? (hour - 6) / 13 : ((hour + 24 - 19) % 24) / 11;
    const bx = lerp(-20, w + 20, t), by = h * 0.66 - Math.sin(t * Math.PI) * h * 0.52;
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(bx, by, 2, bx, by, day ? 120 : 60); glow.addColorStop(0, day ? '#fff6c8' : '#eef2ff'); glow.addColorStop(day ? 0.14 : 0.2, day ? '#ffe58a' : '#dfe6ff'); glow.addColorStop(day ? 0.16 : 0.22, day ? 'rgb(255 220 120 / .35)' : 'rgb(220 228 255 / .18)'); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    // Hills, and a dark floor for the controls at the bottom.
    for (const [a, yb, amp, f] of [[0.32, 0.7, 16, 0.017], [0.55, 0.76, 11, 0.031]]) { ctx.fillStyle = `rgb(10 12 30 / ${a})`; ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 6) ctx.lineTo(x, h * yb - Math.sin(x * f + yb * 7) * amp); ctx.lineTo(w, h); ctx.fill(); }
    const floor = ctx.createLinearGradient(0, h * 0.7, 0, h); floor.addColorStop(0, 'rgb(10 12 30 / 0)'); floor.addColorStop(0.45, 'rgb(10 12 30 / .72)'); ctx.fillStyle = floor; ctx.fillRect(0, h * 0.7, w, h * 0.3);
    ctx.restore();

    // The drums: each number is drawn on a cylinder, squashed and faded as it turns away.
    const box = boxIn(this.canvas, this.$('.al-drums')), cy = box.y + box.h / 2, R = 96;
    rr(ctx, w / 2 - 110, cy - AlarmCard.ROW / 2, 220, AlarmCard.ROW, 14); ctx.fillStyle = 'rgb(255 255 255 / .16)'; ctx.fill(); ctx.strokeStyle = 'rgb(255 255 255 / .35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '700 30px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(':', w / 2, cy + 9);
    this.drums.forEach((d, k) => {
      const x = w / 2 + (k ? 56 : -56), bw = d.items[0].offsetWidth, bh = d.items[0].offsetHeight;
      d.items.forEach((b, i) => {
        let off = (((i - d.pos) % d.n) + d.n) % d.n; if (off > d.n / 2) off -= d.n;
        const angle = off * 0.44;
        if (Math.abs(angle) > 1.35) { park(this.canvas, b, x, cy); return; }
        ctx.save(); ctx.globalAlpha = Math.cos(angle) ** 2.2; ctx.translate(x, cy + Math.sin(angle) * R); ctx.scale(1 - Math.abs(off) * 0.05, Math.cos(angle));
        put(ctx, b, -bw / 2, -bh / 2, bw, bh);
        ctx.restore();
      });
    });
    for (const el of this.$$('.dp-field, .al-in, .al-days, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });
    return again;
  }
  // #endregion alarm-paint
}
