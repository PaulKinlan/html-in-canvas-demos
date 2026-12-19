// date-pickers/dial.js: a time on a clock face, the picker Android made familiar. The value is an
// <input type="time" step="300"> with the shop's hours as min and max. The twelve hours and the twelve
// five-minute marks are buttons that all have the same CSS box. The canvas draws each on the circle.
import { Card, field, park, vars, boxIn, rr, setValue, clamp, lerp, easeOut, hhmm, minutesOf, reducedMotion } from './core.js';

export class DialCard extends Card {
  constructor(canvas, { time = '10:30', open = '07:00', close = '19:00' } = {}) {
    const num = (set, v, text) => `<button type="button" class="dl-num" drawable tabindex="-1" data-set="${set}" data-v="${v}" aria-label="${set === 'hour' ? `${text} o'clock` : `${text} minutes`}">${text}</button>`;
    super(canvas, `
      <div class="dl-top"><div class="dl-title" drawable><b>Kiln Coffee</b><span>Collect between ${open} and ${close}</span></div></div>
      <div class="dl-read"><div class="dp-fields one">${field('Collect at', `type="time" name="collect" required min="${open}" max="${close}" step="300" value="${time}"`)}</div>
        <div class="dl-mode" role="radiogroup" aria-label="What the dial sets" drawable><label><input type="radio" value="hour" checked><span>Hour</span></label><label><input type="radio" value="minute"><span>Minute</span></label></div></div>
      <div class="dl-face">${Array.from({ length: 12 }, (_, i) => num('hour', i || 12, i || 12)).join('')}${Array.from({ length: 12 }, (_, i) => num('minute', i * 5, String(i * 5).padStart(2, '0'))).join('')}</div>
      <div class="dl-half" role="radiogroup" aria-label="Morning or afternoon" drawable><label><input type="radio" value="am"><span>AM</span></label><label><input type="radio" value="pm"><span>PM</span></label></div>
      <div class="dp-foot"><output class="dp-sum" drawable></output><button class="dp-go" drawable>Order</button></div>`);
    // The two radio groups aren't part of the value. A form attribute that names no form keeps them out of the
    // page's form data, and the name is only there to make each a group.
    const id = Math.random().toString(36).slice(2, 7);
    for (const [sel, n] of [['.dl-mode input', 'mode'], ['.dl-half input', 'half']]) for (const r of this.$$(sel)) r.setAttribute('form', `none-${id}`), r.name = `${n}-${id}`;
    Object.assign(this, { input: this.$('input[type="time"]'), face: this.$('.dl-face'), nums: this.$$('.dl-num'), sum: this.$('.dp-sum'), mode: 'hour', ang: NaN, grow: { hour: 1, minute: 0 } });
    this.guard(this.input);
    this.input.addEventListener('input', () => this.sync());
    canvas.addEventListener('change', (e) => {
      if (e.target.closest('.dl-mode')) { this.mode = e.target.value; this.sync(); }
      if (e.target.closest('.dl-half')) { const { h, m } = this.parts(); this.write((h % 12) + (e.target.value === 'pm' ? 12 : 0), m); }
    });
    // #region dial-drag
    // A press or a drag anywhere on the face turns the hand to the nearest number. Letting go of an hour
    // moves on to the minutes. A number reached with the keyboard is a click with no pointer (detail 0).
    const valueAt = (e) => { const r = canvas.getBoundingClientRect(), b = boxIn(canvas, this.face), x = e.clientX - r.left - b.x - b.w / 2, y = e.clientY - r.top - b.y - b.h / 2; if (Math.hypot(x, y) > b.h / 2 + 6 || Math.hypot(x, y) < 18) return null; return Math.round((((Math.atan2(x, -y) / (Math.PI * 2)) + 1) % 1) * 12) % 12; };
    let drag = false;
    const turn = (e) => { const k = valueAt(e); if (k !== null) this.choose(this.mode === 'hour' ? k || 12 : k * 5); return k; };
    canvas.addEventListener('pointerdown', (e) => { if (turn(e) !== null) { drag = true; canvas.setPointerCapture?.(e.pointerId); } });
    canvas.addEventListener('pointermove', (e) => { if (drag) turn(e); });
    canvas.addEventListener('pointerup', () => { if (drag && this.mode === 'hour') this.setMode('minute'); drag = false; });
    canvas.addEventListener('pointercancel', () => { drag = false; });
    canvas.addEventListener('click', (e) => { const n = e.target.closest?.('.dl-num'); if (n && e.detail === 0) { this.choose(+n.dataset.v); if (this.mode === 'hour') this.setMode('minute'); } });
    // #endregion dial-drag
    this.start();
  }
  parts() { const t = minutesOf(this.input.value); return Number.isNaN(t) ? { h: 10, m: 0 } : { h: Math.floor(t / 60), m: t % 60 }; }
  write(h, m) { setValue(this.input, hhmm(h * 60 + m)); }
  choose(v) { const { h, m } = this.parts(); if (this.mode === 'hour') this.write((v % 12) + (h >= 12 ? 12 : 0), m); else this.write(h, v); }
  setMode(mode) { this.mode = mode; this.sync(); }

  sync() {
    const { h, m } = this.parts(), { input, mode } = this;
    for (const r of this.$$('.dl-mode input')) r.checked = r.value === mode;
    for (const r of this.$$('.dl-half input')) r.checked = r.value === (h >= 12 ? 'pm' : 'am');
    for (const n of this.nums) { const mine = n.dataset.set === mode, on = mine && +n.dataset.v === (mode === 'hour' ? h % 12 || 12 : m); n.toggleAttribute('data-on', on); n.tabIndex = on ? 0 : -1; n.disabled = !mine; }
    this.sum.classList.toggle('bad', !input.validity.valid);
    this.sum.innerHTML = input.validity.valid ? `Ready at <b>${input.value}</b>` : input.validationMessage;
    this.request();
  }

  // #region dial-paint
  paint(ctx, w, h, now) {
    const c = vars(this.canvas, ['card', 'edge', 'rule', 'face', 'steam']);
    rr(ctx, 0, 0, w, h, 22); ctx.fillStyle = c.card; ctx.fill();
    const fields = boxIn(this.canvas, this.$('.dp-fields'));
    rr(ctx, fields.x + 0.5, fields.y + 0.5, fields.w - 1, fields.h - 1, 12); ctx.strokeStyle = c.rule; ctx.lineWidth = 1; ctx.stroke();
    for (const el of this.$$('.dl-title, .dp-field, .dl-mode, .dl-half, .dp-sum, .dp-go')) this.draw(ctx, el, { live: true });
    const f = boxIn(this.canvas, this.face), cx = f.x + f.w / 2, cy = f.y + f.h / 2, R = f.h / 2, r = R - 30, t = this.parts();
    ctx.fillStyle = c.face; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    // The hand turns the short way round to the chosen number.
    let again = false;
    const want = ((this.mode === 'hour' ? (t.h % 12) / 12 : t.m / 60)) * Math.PI * 2;
    if (Number.isNaN(this.ang) || reducedMotion()) this.ang = want;
    const diff = Math.atan2(Math.sin(want - this.ang), Math.cos(want - this.ang));
    if (Math.abs(diff) > 0.004) { this.ang += diff * 0.28; again = true; } else this.ang = want;
    const hx = cx + Math.sin(this.ang) * r, hy = cy - Math.cos(this.ang) * r;
    ctx.strokeStyle = c.edge; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = c.edge; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.arc(hx, hy, 22, 0, Math.PI * 2); ctx.fill();
    // Every number has the same CSS box. The set in use is drawn on the circle, and the other set shrinks
    // into the middle and is taken out of hit testing.
    for (const set of ['hour', 'minute']) {
      const to = set === this.mode ? 1 : 0;
      this.grow[set] = reducedMotion() ? to : lerp(this.grow[set], to, 0.2);
      if (Math.abs(this.grow[set] - to) > 0.01) again = true; else this.grow[set] = to;
    }
    this.nums.forEach((n, i) => {
      const g = this.grow[n.dataset.set];
      if (g < 0.02) return park(this.canvas, n);
      const a = ((i % 12) / 12) * Math.PI * 2, b = this.box(n), k = 0.45 + 0.55 * easeOut(g);
      this.draw(ctx, n, { dx: cx + Math.sin(a) * r * k - b.x - b.w / 2, dy: cy - Math.cos(a) * r * k - b.y - b.h / 2, alpha: g, scale: 0.7 + 0.3 * g });
    });
    return again;
  }
  // #endregion dial-paint
}
