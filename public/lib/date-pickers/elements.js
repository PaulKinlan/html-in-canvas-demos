// date-pickers/elements.js: the cards as custom elements. The page writes the fields as ordinary HTML
// inside the element, and the element draws its card round them:
//
//   <form>
//     <stay-picker>
//       <label>Check-in <input type="date" name="arrive" required></label>
//       <label>Check-out <input type="date" name="leave" required></label>
//       <button>Reserve</button>
//     </stay-picker>
//   </form>
//
// The inputs stay the page's own nodes, with their names, values and attributes. The element moves them into
// a <canvas content="drawable" layoutsubtree> that it adds as its only child, in the light DOM, so they
// stay in the page's form and the page's CSS still reaches every part. A control the page leaves out is
// made by the card. Before this script runs the element is an empty card, and if the script never arrives
// the fields are shown as plain labelled inputs (pickers.css, region "waiting").
//
// Elements: <stay-picker>, <fare-picker>, <table-picker>, <meeting-picker>, <alarm-picker>, <report-picker>,
// <week-picker>, <statement-picker>, <birth-picker>, <when-picker>, <zones-picker>, <clock-picker>, <repeat-picker>.
// Attributes: today="YYYY-MM-DD" (the first day on sale, default the real date), min-age on <birth-picker>, and class, which is copied to
// the canvas so that a brand class works. Property: card, the object from stay.js and the others.
import { todayISO, toDay, toISO, weekdayOf, supported } from './core.js';
import { StayCard, hotelRates } from './stay.js';
import { FareCard, fareTable } from './fares.js';
import { TableCard } from './table.js';
import { MeetingCard, firstFree } from './meeting.js';
import { AlarmCard } from './alarm.js';
import { ReportCard } from './report.js';
import { WeekCard } from './week.js';
import { StatementCard } from './statement.js';
import { BirthCard } from './birth.js';
import { WordsCard } from './words.js';
import { ZonesCard } from './zones.js';
import { DialCard } from './dial.js';
import { RepeatCard } from './repeat.js';

// The stylesheet, unless the page already links it (linking it in the <head> avoids a restyle).
const css = new URL('./pickers.css', import.meta.url).href;
if (![...document.styleSheets].some((s) => s.href === css)) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));

// #region kinds
// What each element passes to its card. `v(type, i)` is the value the page gave its i-th input of that type.
const KINDS = {
  'stay-picker': ['stay', (canvas, today, v) => {
    const rates = hotelRates({ today });
    let checkIn = v('date', 0), checkOut = v('date', 1);
    if (!checkIn) {
      // A first stay that the hotel accepts: three nights from a Monday to Thursday with no sold-out night.
      let a = toDay(today) + 7;
      while (weekdayOf(a) > 3 || [0, 1, 2].some((n) => rates.soldOut(toISO(a + n)))) a++;
      checkIn = toISO(a); checkOut = toISO(a + 3);
    }
    return new StayCard(canvas, { rates, checkIn, checkOut });
  }],
  'fare-picker': ['fares', (canvas, today, v) => {
    const t = toDay(today), depart = v('date', 0) || toISO(t + 10);
    return new FareCard(canvas, { fares: fareTable({ today }), depart, back: v('date', 1) || (v('date', 0) ? '' : toISO(t + 17)) });
  }],
  'table-picker': ['table', (canvas, today, v) => new TableCard(canvas, { today, date: v('date') || toISO(toDay(today) + (weekdayOf(toDay(today)) === 0 ? 1 : 0)), time: v('time') })],
  'meeting-picker': ['meeting', (canvas, today, v) => new MeetingCard(canvas, { today, start: v('datetime-local') || firstFree(today) })],
  'alarm-picker': ['alarm', (canvas, today, v) => new AlarmCard(canvas, { time: v('time') || '07:00' })],
  'report-picker': ['report', (canvas, today) => new ReportCard(canvas, { today })],
  'week-picker': ['week', (canvas, today, v) => new WeekCard(canvas, { today, week: v('week') })],
  'statement-picker': ['statement', (canvas, today, v) => new StatementCard(canvas, { today, month: v('month') })],
  'birth-picker': ['birth', (canvas, today, v, el) => new BirthCard(canvas, { today, minAge: +(el.getAttribute('min-age') ?? 18) })],
  'when-picker': ['words', (canvas, today, v, el) => new WordsCard(canvas, { ...(el.getAttribute('now') ? { now: el.getAttribute('now') } : {}), text: canvas.fields.find((f) => f.type === 'text')?.value ?? '' })],
  'zones-picker': ['zones', (canvas, today, v) => new ZonesCard(canvas, { today, start: v('datetime-local') })],
  'clock-picker': ['dial', (canvas, today, v) => { const own = canvas.fields.find((f) => f.type === 'time'); return new DialCard(canvas, { time: v('time') || '10:30', open: own?.min || '07:00', close: own?.max || '19:00' }); }],
  'repeat-picker': ['repeat', (canvas, today, v) => new RepeatCard(canvas, { today, start: v('date', 0) || today })],
};
// #endregion kinds

// #region element
class PickerElement extends HTMLElement {
  static observedAttributes = ['class'];
  connectedCallback() {
    if (this.card) return;
    // The children have to be parsed before they can be moved.
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', () => this.connectedCallback(), { once: true }); return; }
    this.fields = [...this.querySelectorAll('input, select, button')];
    this.build(supported && !this.hasAttribute('no-canvas'));
  }
  /**
   * Make the card. With the API it is a drawable canvas. Without it (or with the no-canvas attribute, or
   * after the canvas stayed lost) it is a <div> with the same class and the same children, over a plain
   * canvas that takes the painted parts: layer() in core.js. Either way the picker on screen is the card,
   * so the system's date dialog has no job to do.
   */
  build(drawn) {
    const [cls, make] = KINDS[this.localName], fields = this.fields;
    const v = (type, i = 0) => fields.filter((f) => f.type === type)[i]?.value ?? '';
    const canvas = this.canvas = document.createElement(drawn ? 'canvas' : 'div');
    if (drawn) { canvas.setAttribute('content', 'drawable'); canvas.setAttribute('layoutsubtree', ''); }
    this.toggleAttribute('data-layered', !drawn);
    canvas.className = this.classes(cls, drawn);
    canvas.fields = fields;                    // Card.adopt() in core.js puts these in place of its own
    this.replaceChildren(canvas);
    this.card = make(canvas, this.getAttribute('today') || todayISO(), v, this);
    // A canvas that stays lost is replaced by the layered card, once: every loss starts a timer in mount(),
    // and on 2026-12-22 a phone that lost its canvas three times got three new cards. The values are in the
    // page's own inputs, so they carry over.
    const card = this.card;
    card.onLost = () => { if (card.dead) return; card.dead = true; for (const f of fields) { f.style.cssText = ''; f.remove(); } this.build(false); };
  }
  classes(cls, drawn = this.canvas.localName === 'canvas') { return `dp-canvas ${cls} ${this.className}${drawn ? '' : ' dp-layered'}`; }
  attributeChangedCallback() {
    if (!this.canvas) return;
    this.canvas.className = this.classes(KINDS[this.localName][0]);
    this.card.request();
  }
}
for (const name of Object.keys(KINDS)) if (!customElements.get(name)) customElements.define(name, class extends PickerElement {});
// #endregion element
