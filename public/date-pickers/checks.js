// Live checks for /date-pickers/. They build their own cards in a panel at the bottom of the window and
// never touch the ones in the page. Taps are click() calls, typing is a value plus an input event. Pixels
// are read from a 1 by 1 drawImage() copy, never from the drawable canvas itself.
import { runTests, checkBench, stillDrawn, inkFraction, supported } from '/shared/support.js';
import { toDay, toISO, weekdayOf, wallTimeIn } from '/lib/date-pickers/core.js';
import { StayCard, hotelRates } from '/lib/date-pickers/stay.js';
import { FareCard, fareTable } from '/lib/date-pickers/fares.js';
import { TableCard, tableAt } from '/lib/date-pickers/table.js';
import { MeetingCard, firstFree, busyOn } from '/lib/date-pickers/meeting.js';
import { AlarmCard } from '/lib/date-pickers/alarm.js';
import { ReportCard } from '/lib/date-pickers/report.js';
import '/lib/date-pickers/elements.js';
import { WeekCard, weekOf, mondayOfWeek } from '/lib/date-pickers/week.js';
import { StatementCard } from '/lib/date-pickers/statement.js';
import { BirthCard } from '/lib/date-pickers/birth.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function pixel(canvas, x, y) {
  const k = canvas.width / canvas.clientWidth, copy = document.createElement('canvas');
  copy.width = copy.height = 1;
  const ctx = copy.getContext('2d');
  ctx.drawImage(canvas, Math.round(x * k), Math.round(y * k), 1, 1, 0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data];
}
// On a touch screen the stylesheet takes a date field out of hit testing so the system dialog can't open, and its label is hit there.
const fieldHit = (input, r) => { const el = document.elementFromPoint(r.left + 30, r.top + r.height / 2); return el === input || (matchMedia('(pointer: coarse)').matches && el === input.closest('label')); };
const type = (input, v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); };
const events = (inputs) => { const seen = []; for (const input of inputs) for (const t of ['input', 'change']) input.addEventListener(t, () => seen.push(`${input.name}:${t}`)); return seen; };

// A fixed "today", a Monday, so the same nights are sold out on every run.
const TODAY = '2027-01-04', rates = hotelRates({ today: TODAY }), first = toDay(TODAY);
const find = (test, from = first + 1) => { for (let d = from; d < from + 150; d++) if (test(toISO(d), d)) return toISO(d); throw new Error('no such day in 150 days'); };
const clean = (iso) => !rates.soldOut(iso) && !rates.closedToArrival(iso);
const good = find((iso, d) => clean(iso) && weekdayOf(d) < 4 && [1, 2, 3].every((n) => !rates.soldOut(toISO(d + n))) && iso.slice(0, 7) === '2027-01');

let bench, form, card;
/** A card of the given class in the bench, in a form, 340 px wide. The panel is about 400 px tall, so a
 * card is moved up by `up` to bring the part under test into it. */
function make(Card, cls, height, options, up = 0) {
  bench.innerHTML = `<form id="fxForm"><canvas class="dp-canvas ${cls}" id="fxCanvas" content="drawable" layoutsubtree style="width:340px;height:${height}px;margin:-${up}px 0 0;filter:none"></canvas></form>`;
  form = $('fxForm');
  form.addEventListener('submit', (e) => e.preventDefault());
  return new Card($('fxCanvas'), options);
}
const at = (el) => { const b = card.box(el), r = card.canvas.getBoundingClientRect(); return { b, x: r.left + b.x + b.w / 2, y: r.top + b.y + b.h / 2 }; };

const tests = [
  {
    name: 'HTML-in-canvas is available',
    run: () => { if (!supported) throw new Error('drawElementImage() is missing. The cards are ordinary elements over a plain canvas.'); return 'drawElementImage() exists'; },
  },
  {
    name: 'Hotel: the native date input is drawn in the card and is hit tested there, and so are the days',
    why: 'elementFromPoint() at the middle of the check-in field and of three days.',
    keepBench: true, timeout: 8000,
    run: async () => {
      card = make(StayCard, 'stay', 600, { rates, checkIn: good, checkOut: toISO(toDay(good) + 3) }, 110);
      await wait(600);
      const input = card.from, r = input.getBoundingClientRect();
      const hitField = fieldHit(input, r);
      const days = ['2027-01-06', '2027-01-12', '2027-01-15'].map((d) => card.byDate.get(d));
      const hits = days.map((d) => { const p = at(d); return document.elementFromPoint(p.x, p.y)?.closest('.dp-day') === d; });
      const fb = card.box(input.closest('.dp-field')), ink = pixel(card.canvas, fb.x + 14, fb.y + 11);
      if (!hitField || hits.includes(false)) throw new Error(`field hit ${hitField}, days hit ${hits}`);
      return `field hit, ${card.days.length} day buttons, three hit where drawn. A pixel of the field's caption has alpha ${ink[3]}`;
    },
  },
  {
    name: 'Hotel: two taps write both date inputs and fire input and change',
    keepBench: true,
    run: async () => {
      const a = toISO(toDay(good) + 7 - 7), b = toISO(toDay(good) + 2), seen = events([card.from, card.to]);
      card.byDate.get(a).click(); card.byDate.get(b).click();
      if (card.from.value !== a || card.to.value !== b || !form.checkValidity()) throw new Error(`${card.from.value} to ${card.to.value}, ${card.to.validationMessage}`);
      return `${a} to ${b}, valid. Events: ${seen.join(', ')}`;
    },
  },
  {
    name: 'Hotel: the band is painted in the colour of a custom property, and a page rule restyles the drawn days',
    why: 'The canvas gets --band: rgb(0, 255, 0) inline. Then a <style> rule gives every day a red background.',
    keepBench: true,
    run: async () => {
      card.canvas.style.setProperty('--band', 'rgb(0, 255, 0)');
      card.request(); await wait(300);
      const mid = card.byDate.get(toISO(toDay(card.from.value) + 1)), b = card.box(mid);
      const band = pixel(card.canvas, b.x + 2, b.y + b.h / 2);
      const style = document.createElement('style'); style.textContent = '#fxCanvas .dp-day { background: rgb(255, 0, 0); border-radius: 0; }'; bench.append(style);
      await wait(300);
      const free = card.byDate.get(toISO(toDay(card.to.value) + 2)), fb = card.box(free), red = pixel(card.canvas, fb.x + 2, fb.y + 2);
      style.remove(); card.canvas.style.removeProperty('--band');
      if (!(band[1] > 200 && band[0] < 60) || !(red[0] > 200 && red[1] < 60)) throw new Error(`band rgba(${band}), day rgba(${red})`);
      return `band rgba(${band}), day corner rgba(${red}) with no call to the canvas`;
    },
  },
  {
    name: 'Hotel: the rules reach the inputs: no Sunday arrivals, minimum stay, sold-out night, check-out before check-in',
    why: 'Dates typed into the fields. A tap on a sold-out or Sunday night as the first night is refused.',
    keepBench: true,
    run: async () => {
      const sunday = find((iso, d) => weekdayOf(d) === 6 && !rates.soldOut(iso));
      type(card.from, sunday); type(card.to, toISO(toDay(sunday) + 2));
      const cta = card.from.validationMessage;
      const friday = find((iso, d) => weekdayOf(d) === 4 && clean(iso));
      type(card.from, friday); type(card.to, toISO(toDay(friday) + 1));
      const min = card.to.validationMessage;
      const sold = find((iso, d) => rates.soldOut(iso) && clean(toISO(d - 1)) && weekdayOf(d - 1) < 4);
      type(card.from, toISO(toDay(sold) - 1)); type(card.to, toISO(toDay(sold) + 2));
      const night = card.to.validationMessage;
      type(card.to, toISO(toDay(sold) - 3));
      const under = card.to.validity.rangeUnderflow;
      type(card.from, good); type(card.to, '');
      card.phase = 'start';
      const refused = card.pick(sold), still = card.from.value === good;
      if (!/Sundays/.test(cta) || !/2-night/.test(min) || !/sold out/.test(night) || !under || !refused || !still) throw new Error(`"${cta}" / "${min}" / "${night}" / underflow ${under} / refused "${refused}"`);
      return `"${cta}" / "${min}" / "${night}" / rangeUnderflow / tap on a sold-out night: "${refused}"`;
    },
  },
  {
    name: 'Hotel: submit is blocked while a rule is broken, reset restores the first dates, and a disabled fieldset is left out',
    keepBench: true,
    run: async () => {
      const friday = find((iso, d) => weekdayOf(d) === 4 && clean(iso));
      type(card.from, friday); type(card.to, toISO(toDay(friday) + 1));
      let submitted = 0; const invalid = [];
      form.addEventListener('submit', () => submitted++);
      form.addEventListener('invalid', (e) => { invalid.push(e.target.name); e.preventDefault(); }, true);
      form.requestSubmit(card.$('.dp-go'));
      form.reset(); await wait(60);
      const back = card.from.value === good && card.byDate.get(good)?.hasAttribute('data-edge') && form.checkValidity();
      const set = document.createElement('fieldset'); form.append(set); set.append(card.canvas); set.disabled = true;
      const keys = [...new FormData(form).keys()], off = card.days.every((d) => d.matches(':disabled'));
      if (submitted || !invalid.includes('checkout') || !back || keys.length || !off) throw new Error(`submitted ${submitted}, invalid ${invalid}, reset ok ${back}, keys ${keys}, days disabled ${off}`);
      return `invalid fired on ${invalid.join(', ')}, no submit. After reset: ${card.from.value}, valid. In a disabled fieldset: every day :disabled, FormData empty`;
    },
  },
  {
    name: 'Fares: one way disables the return input and takes it out of FormData, and the month input pages the calendar',
    timeout: 8000,
    run: async () => {
      card = make(FareCard, 'fares', 694, { fares: fareTable({ today: TODAY }), depart: '2027-01-12', back: '2027-01-19' });
      await wait(300);
      const before = [...new FormData(form).keys()];
      const one = card.$('input[value="oneway"]'); one.checked = true; one.dispatchEvent(new Event('change', { bubbles: true }));
      const after = [...new FormData(form).keys()], valid = form.checkValidity();
      type(card.monthIn, '2027-03');
      const title = card.$('.dp-title').textContent;
      card.step(1);
      if (!before.includes('return') || after.includes('return') || !valid || !/March/.test(title) || card.monthIn.value !== '2027-04') throw new Error(`before ${before}, after ${after}, valid ${valid}, title ${title}, month ${card.monthIn.value}`);
      return `fields before: ${before.join(', ')}; one way: ${after.join(', ')}, valid. Month input 2027-03 showed "${title}", and the next arrow set it to ${card.monthIn.value}`;
    },
  },
  {
    name: 'Table: 28 day buttons share one CSS box and are hit tested where the strip draws them',
    why: 'Every .tb-chip is in the same grid cell. The canvas draws each at its place on the curve, scaled.',
    keepBench: true, timeout: 8000,
    run: async () => {
      card = make(TableCard, 'table', 650, { today: TODAY, date: '2027-01-06' }, 110);
      await wait(700);
      const same = new Set(card.chips.map((c) => `${c.offsetLeft},${c.offsetTop}`)).size;
      const r = card.canvas.getBoundingClientRect(), strip = card.$('.tb-strip'), y = r.top + strip.offsetTop + 44, cx = r.left + r.width / 2;
      const hits = [-1, 0, 1].map((d) => document.elementFromPoint(cx + d * 62, y)?.closest('.tb-chip')?.dataset.date);
      if (same !== 1 || hits.join() !== '2027-01-05,2027-01-06,2027-01-07') throw new Error(`${same} distinct CSS boxes, hits ${hits}`);
      return `1 CSS box for 28 buttons. At the centre and 62 px either side: ${hits.join(', ')}`;
    },
  },
  {
    name: 'Table: a slot writes the time input, and the kitchen gap and a Monday are custom errors',
    keepBench: true,
    run: async () => {
      const free = card.slots.find((s) => !s.disabled && s.dataset.time !== card.time.value);
      free.click();
      const picked = card.time.value;
      type(card.time, '16:00'); const gap = card.time.validationMessage;
      type(card.time, '19:10'); const step = card.time.validity.stepMismatch;
      type(card.time, picked); type(card.date, '2027-01-11'); const monday = card.date.validationMessage;
      if (picked !== free.dataset.time || !/closed between/.test(gap) || !step || !/Mondays/.test(monday)) throw new Error(`picked ${picked}, "${gap}", stepMismatch ${step}, "${monday}"`);
      return `tap gave ${picked}. 16:00: "${gap}" 19:10: stepMismatch. Monday: "${monday}" and ${card.slots.filter((s) => s.disabled).length} of 14 slots disabled`;
    },
  },
  {
    name: 'Meeting: a slot writes a datetime-local value, a longer call that overlaps a meeting is invalid, and Temporal gives the guest\'s time',
    timeout: 8000,
    run: async () => {
      const start = firstFree(TODAY);
      card = make(MeetingCard, 'meeting', 744, { today: TODAY, start });
      await wait(300);
      const iso = start.slice(0, 10), busy = busyOn(iso), [a] = busy[0];
      const before = card.slots.find((s) => s.dataset.at === `${iso}T${String(Math.floor((a - 30) / 60)).padStart(2, '0')}:${String((a - 30) % 60).padStart(2, '0')}`);
      before.click();
      const v = card.input.value, ok = card.input.validity.valid;
      card.length.value = '60'; card.length.dispatchEvent(new Event('input', { bubbles: true }));
      const why = card.input.validationMessage;
      const ny = wallTimeIn('2027-07-01T10:00', 'Europe/London', 'America/New_York'), tokyo = wallTimeIn('2027-01-05T10:00', 'Europe/London', 'Asia/Tokyo');
      if (v !== before.dataset.at || !ok || !/overlaps/.test(why) || ny.text !== '2027-07-01T05:00' || tokyo.text !== '2027-01-05T19:00') throw new Error(`value ${v} valid ${ok}, "${why}", NY ${ny.text}, Tokyo ${tokyo.text}`);
      return `${v}, valid at 30 minutes. At 1 hour: "${why}" 10:00 London is ${ny.text.slice(11)} in New York in July and ${tokyo.text.slice(11)} in Tokyo in January (${ny.via})`;
    },
  },
  {
    name: 'Alarm: a tap on a drum number turns the drum and writes the time input, and typing turns the drums',
    timeout: 8000,
    run: async () => {
      card = make(AlarmCard, 'alarm', 520, { time: '07:00' }, 40);
      await wait(700);
      const [hours, mins] = card.drums, r = card.canvas.getBoundingClientRect(), box = card.$('.al-drums'), cy = r.top + box.offsetTop + box.offsetHeight / 2;
      const under = document.elementFromPoint(r.left + r.width / 2 - 56, cy + 40)?.closest('.al-num');
      under?.click();
      const tapped = card.input.value;
      type(card.input, '21:35'); await wait(700);
      const turned = [((Math.round(hours.pos) % 24) + 24) % 24, (((Math.round(mins.pos) % 12) + 12) % 12) * 5];
      type(card.input, '07:03');
      const mismatch = card.input.validity.stepMismatch;
      if (under?.dataset.v !== '8' || tapped !== '08:00' || turned.join() !== '21,35' || !mismatch) throw new Error(`button under the row below the middle: ${under?.dataset.v}, value ${tapped}, drums at ${turned}, stepMismatch ${mismatch}`);
      return `the button drawn one row below the middle is 08, and a tap gave ${tapped}. Typing 21:35 turned the drums to ${turned.join(':')}. 07:03 is a stepMismatch`;
    },
  },
  {
    name: 'Report: a preset radio fills both date inputs, a hand-picked range unchecks the presets, and days after today are disabled',
    timeout: 8000,
    run: async () => {
      card = make(ReportCard, 'report', 690, { today: '2027-01-20' });
      await wait(300);
      const week = card.$('input[value="7d"]'); week.checked = true; week.dispatchEvent(new Event('change', { bubbles: true }));
      const range = `${card.from.value} to ${card.to.value}`;
      card.byDate.get('2027-01-05').click(); card.byDate.get('2027-01-09').click();
      const checked = card.$$('input[name="preset"]').filter((x) => x.checked).length, later = card.byDate.get('2027-01-21').disabled;
      if (range !== '2027-01-14 to 2027-01-20' || checked || !later || card.to.value !== '2027-01-09') throw new Error(`7 days gave ${range}, ${checked} presets checked, 21 Jan disabled ${later}, to ${card.to.value}`);
      return `7 days: ${range}. After two taps: ${card.from.value} to ${card.to.value}, no preset checked, total ${card.$('.rp-total').textContent}`;
    },
  },
  {
    name: 'Week: a row writes an ISO week, the browser agrees about week 53, and step="2" makes every other week a step mismatch',
    why: 'Today is 2027-01-04 in the other checks. Here it is 2026-12-19, so the list crosses the end of a 53-week year.',
    timeout: 8000,
    run: async () => {
      card = make(WeekCard, 'week', 670, { today: '2026-12-19' }, 250);
      await wait(400);
      const first = card.input.value, native = card.input.valueAsNumber === mondayOfWeek(first) * 864e5, newYear = weekOf(toDay('2027-01-01'));
      const row = card.rows.find((r) => r.dataset.week === '2027-W02'), p = at(row), hit = document.elementFromPoint(p.x, p.y)?.closest('.wk-row') === row;
      row.click();
      const tapped = card.input.value;
      type(card.input, '2026-W52'); const closed = card.input.validationMessage;
      const two = card.$('input[name="every"][value="2"]'); two.checked = true; two.dispatchEvent(new Event('change', { bubbles: true }));
      const moved = card.input.value;
      type(card.input, '2027-W02'); const off = card.input.validity.stepMismatch, disabled = card.rows.find((r) => r.dataset.week === '2027-W02').disabled;
      type(card.input, '2027-W03'); const on = card.input.validity.valid;
      if (first !== '2026-W53' || !native || newYear !== '2026-W53' || !hit || tapped !== '2027-W02' || !closed || moved !== '2027-W01' || !off || !disabled || !on) throw new Error(`first ${first}, valueAsNumber agrees ${native}, 1 Jan 2027 is ${newYear}, hit ${hit}, tap ${tapped}, closed "${closed}", moved to ${moved}, W02 mismatch ${off} disabled ${disabled}, W03 valid ${on}`);
      return `first open week ${first} (1 January 2027 is in it, and valueAsNumber is its Monday). Tap: ${tapped}. 2026-W52: "${closed}" Every 2 weeks moved the closed week on to ${moved}, 2027-W02 is a stepMismatch and its row is disabled, 2027-W03 is valid`;
    },
  },
  {
    name: 'Month: a tile writes the month input, months outside min and max are disabled, and a typed month turns the year',
    timeout: 8000,
    run: async () => {
      card = make(StatementCard, 'statement', 640, { today: '2026-12-19' }, 240);
      await wait(400);
      const start = card.input.value, tile = card.months[2], p = at(tile), hit = document.elementFromPoint(p.x, p.y)?.closest('.sm-month') === tile;
      tile.click();
      const tapped = card.input.value, total = card.$('.dp-sum').textContent;
      type(card.input, '2024-09'); const year = card.$('.dp-title').textContent, offs = card.months.filter((m) => m.disabled).length;
      type(card.input, '2024-03'); const under = card.input.validity.rangeUnderflow;
      if (start !== '2026-11' || !hit || tapped !== '2026-03' || year !== '2024' || offs !== 6 || !under) throw new Error(`start ${start}, hit ${hit}, tap ${tapped}, year ${year}, ${offs} disabled, 2024-03 rangeUnderflow ${under}`);
      return `starts on last month, ${start}. Tap: ${tapped} (${total}). Typing 2024-09 showed ${year} with ${offs} months before the account opened disabled. 2024-03 is a rangeUnderflow`;
    },
  },
  {
    name: 'Date of birth: nothing is filled in, four taps write the date with one input and one change, and under 18 is a custom error',
    timeout: 9000,
    run: async () => {
      card = make(BirthCard, 'birth', 560, { today: '2026-12-19' }, 160);
      await wait(400);
      const empty = card.input.value === '' && card.level === 'decade', seen = events([card.input]), steps = [];
      for (const v of [1980, 1987, 3, 17]) {
        const o = card.opts.find((x) => +x.dataset.v === v); await wait(420);
        const p = at(o); steps.push(document.elementFromPoint(p.x, p.y)?.closest('.bd-opt') === o); o.click();
      }
      const value = card.input.value, sum = card.$('.dp-sum').textContent, fired = seen.join(', ');
      type(card.input, '2012-06-01'); const young = card.input.validationMessage, shown = `${card.level} ${card.at.year}-${card.at.month}`;
      type(card.input, '2027-01-01'); const future = card.input.validity.rangeOverflow;
      await wait(400);
      card.$('.bd-crumb[data-level="decade"]').click();
      if (!empty || steps.includes(false) || value !== '1987-03-17' || fired !== 'bday:input, bday:change' || !young || shown !== 'day 2012-6' || !future || card.level !== 'decade') throw new Error(`empty ${empty}, hits ${steps}, value ${value}, events ${fired}, young "${young}", shown ${shown}, future ${future}, level ${card.level}`);
      return `starts empty on the decades. Four buttons hit where drawn gave ${value} (${fired}): "${sum}" Typing 2012-06-01 opened June 2012 and says "${young}" A date after today is a rangeOverflow. The first crumb goes back to the decades`;
    },
  },
  {
    name: 'Element: <stay-picker> moves the page\'s own inputs and button into its canvas and they stay in the form',
    why: 'Two date inputs named arrive and leave, with values, and a button, written as HTML inside the element.',
    timeout: 8000,
    run: async () => {
      bench.innerHTML = `<form id="fxForm"><stay-picker today="${TODAY}" style="width:340px;margin-top:-110px"><label>Arrive <input type="date" name="arrive" value="${good}" required data-mine></label>
        <label>Leave <input type="date" name="leave" value="${toISO(toDay(good) + 3)}"></label><button>Book it</button></stay-picker></form>`;
      form = $('fxForm'); form.addEventListener('submit', (e) => e.preventDefault());
      const el = form.querySelector('stay-picker'), [a, b] = form.querySelectorAll('input[type="date"]');
      card = el.card;
      await wait(500);
      const same = card.from === a && a.hasAttribute('data-mine') && a.closest('canvas') === el.canvas, inForm = [...form.elements].includes(a) && [...form.elements].includes(b);
      const go = el.querySelector('button.dp-go'), cap = a.closest('.dp-field').querySelector('span').textContent, r = a.getBoundingClientRect();
      const hit = fieldHit(a, r);
      card.byDate.get(good).click(); card.byDate.get(toISO(toDay(good) + 2)).click();
      const data = String(new URLSearchParams(new FormData(form)));
      if (!same || !inForm || go?.textContent !== 'Book it' || cap !== 'Arrive' || !hit || !b.required || !data.includes('arrive=' + good) || !data.includes('leave=')) throw new Error(`same node ${same}, in form ${inForm}, button "${go?.textContent}", caption "${cap}", hit ${hit}, required copied ${b.required}, data ${data}`);
      return `the page's input is the card's field (caption "${cap}", button "${go.textContent}"), hit where drawn. After two taps the form data is ${data}`;
    },
  },
  {
    name: 'Element: an <alarm-picker> with no children makes its own field, and a class on the element reaches the canvas',
    run: async () => {
      bench.innerHTML = '<form id="fxForm"><alarm-picker class="mine" style="width:340px"></alarm-picker></form>';
      const el = bench.querySelector('alarm-picker'), input = el.querySelector('input[type="time"]');
      el.classList.add('later');
      await wait(50);
      if (!input || input.value !== '07:00' || !el.canvas.matches('.dp-canvas.alarm.mine.later')) throw new Error(`input ${input?.value}, canvas class "${el.canvas.className}"`);
      return `field ${input.name} = ${input.value}, canvas class "${el.canvas.className}"`;
    },
  },
  {
    name: 'No API: <stay-picker no-canvas> is the same card with ordinary elements over a plain canvas, and a tap on a day writes the input',
    why: 'What a browser with no HTML-in-canvas gets. The no-canvas attribute asks for it here. drawElementImage() is replaced by a function that moves the real element with a CSS transform.',
    plain: true,
    timeout: 8000,
    run: async () => {
      bench.innerHTML = `<form id="fxForm"><stay-picker no-canvas today="${TODAY}" style="width:340px;margin-top:-110px"><label>Arrive <input type="date" name="arrive" value="${good}" required></label>
        <label>Leave <input type="date" name="leave" value="${toISO(toDay(good) + 3)}"></label><button>Book it</button></stay-picker></form>`;
      form = $('fxForm'); form.addEventListener('submit', (e) => e.preventDefault());
      const el = form.querySelector('stay-picker'), a = form.querySelector('input[type="date"]'), root = el.canvas, art = root.querySelector('canvas.dp-art');
      card = el.card;
      await wait(500);
      const day = card.byDate.get(good), r = day.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.dp-day') === day;
      const tip = getComputedStyle(card.tip).visibility;
      card.byDate.get(toISO(toDay(good) + 1)).click(); card.byDate.get(toISO(toDay(good) + 2)).click();
      await wait(300);
      const b = card.box(day), disc = pixel(art, b.x + b.w / 2, b.y + 6), data = String(new URLSearchParams(new FormData(form)));
      if (root.localName !== 'div' || !art || !art.width || !hit || a.closest('.dp-layered') !== root || ![...form.elements].includes(a) || !data.includes('arrive=' + toISO(toDay(good) + 1)) || disc[3] < 200) throw new Error(`root <${root.localName}>, plain canvas ${art?.width}, day hit ${hit}, data ${data}, pixel under the old first day rgba(${disc})`);
      return `the root is a <${root.localName}> over a ${art.width} by ${art.height} canvas, the day button is hit at its own box, the tooltip the card didn't draw is ${tip}, and after two taps the form data is ${data}`;
    },
  },
  {
    name: 'A canvas that stays lost is replaced by the same card without the API, with the values kept',
    why: 'A contextlost event with no contextrestored for 1.5 seconds. The values live in the page\'s own inputs, so the new card reads them.',
    plain: true,
    timeout: 9000,
    run: async () => {
      bench.innerHTML = `<form id="fxForm"><stay-picker today="${TODAY}" style="width:340px;margin-top:-110px"><label>Arrive <input type="date" name="arrive" value="${good}" required></label>
        <label>Leave <input type="date" name="leave" value="${toISO(toDay(good) + 3)}"></label></stay-picker></form>`;
      form = $('fxForm'); form.addEventListener('submit', (e) => e.preventDefault());
      const el = form.querySelector('stay-picker'), a = form.querySelector('input[type="date"]'), first = el.canvas;
      await wait(300);
      if (first.localName !== 'canvas') return 'this browser has no API, so the card was never a drawable canvas';
      first.dispatchEvent(new Event('contextlost'));
      await wait(2000);
      window.__gfx?.retire(first);
      const data = String(new URLSearchParams(new FormData(form)));
      card = el.card;
      if (el.canvas.localName !== 'div' || a.closest('stay-picker') !== el || !data.includes('arrive=' + good) || card.from !== a) throw new Error(`root <${el.canvas.localName}>, input kept ${card.from === a}, data ${data}`);
      return `the canvas was replaced by a <${el.canvas.localName} class="${el.canvas.className.trim()}"> holding the same inputs, form data ${data}`;
    },
  },
  {
    name: 'position: absolute works on a child of a drawable canvas',
    expect: 'fail',
    why: 'Why the cards are laid out with grid.',
    run: async () => {
      bench.innerHTML = '<canvas content="drawable" layoutsubtree style="width:200px;height:80px;position:relative;display:block"><button drawable style="position:absolute;right:4px;top:4px">x</button></canvas>';
      const btn = bench.querySelector('button'), pos = getComputedStyle(btn).position;
      if (pos !== 'absolute') throw new Error(`computed position is "${pos}", offsetLeft ${btn.offsetLeft}`);
      return `computed position ${pos}`;
    },
  },
  {
    name: 'A block child of a drawable canvas is as wide as the canvas',
    expect: 'fail',
    why: 'Why .dp-card has width: 100%.',
    run: async () => {
      bench.innerHTML = '<canvas content="drawable" layoutsubtree style="width:200px;height:80px;display:block"><div drawable>short</div></canvas>';
      const a = bench.querySelector('div');
      if (a.offsetWidth < 199) throw new Error(`the div is ${a.offsetWidth} px wide, the width of its text`);
      return `${a.offsetWidth} px`;
    },
  },
  stillDrawn(() => ['stay', 'fare', 'table', 'meeting', 'alarm', 'report', 'week', 'statement', 'birth'].filter((id) => $(id + 'Picker')).map((id) => ({
    name: id,
    note: 'off screen',
    ink: () => {
      const canvas = $(id + 'Picker').canvas, r = canvas.getBoundingClientRect();
      if (canvas.hidden || r.bottom < 0 || r.top > innerHeight) return null; // a canvas that is not on screen is not painted
      const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
      copy.drawImage(canvas, 0, 0);
      return inkFraction(copy);
    },
  }))),
];

// A page for one picker loads this file as checks.js?only=<card> and runs that card's checks, the first
// one and the last.
const only = new URL(import.meta.url).searchParams.get('only');
const CARD = { 'Hotel': 'stay', 'Fares': 'fares', 'Table': 'table', 'Meeting': 'meeting', 'Alarm': 'alarm', 'Report': 'report', 'Week': 'week', 'Month': 'month', 'Date of birth': 'birth', 'Element: <stay': 'stay', 'Element: an <alarm': 'alarm', 'No API': 'stay', 'A canvas that stays lost': 'stay' };
const cardOf = (t) => Object.entries(CARD).find(([start]) => t.name?.startsWith(start))?.[1];
const chosen = only ? tests.filter((t, i) => i === 0 || i === tests.length - 1 || cardOf(t) === only) : tests;
if (supported) {
  bench = checkBench();
  runTests($('results'), chosen).then(() => { for (const c of bench.querySelectorAll('canvas')) window.__gfx?.retire(c); bench.done(); });
} else {
  bench = checkBench();
  runTests($('results'), [tests[0], ...chosen.filter((t) => t.plain)]).then(() => bench.done());
}
