// Live checks for /date-patterns/. They build their own cards in a panel at the bottom of the window and
// never touch the ones in the page. Taps are click() calls or pointer events made by script, typing is a
// value plus an input event. Pixels are read from a 1 by 1 drawImage() copy, never from the drawable canvas.
import { runTests, checkBench, stillDrawn, inkFraction, supported } from '/shared/support.js';
import { WordsCard, readDate } from '/lib/date-pickers/words.js';
import { ZonesCard } from '/lib/date-pickers/zones.js';
import { DialCard } from '/lib/date-pickers/dial.js';
import { RepeatCard, occurrences, toRRule } from '/lib/date-pickers/repeat.js';
import '/lib/date-pickers/elements.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function pixel(canvas, x, y) {
  const k = canvas.width / canvas.clientWidth, copy = document.createElement('canvas');
  copy.width = copy.height = 1;
  const ctx = copy.getContext('2d');
  ctx.drawImage(canvas, Math.round(x * k), Math.round(y * k), 1, 1, 0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data];
}
const type = (input, v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); };
const press = (el, kind, x, y, pointerType = 'mouse') => el.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType, isPrimary: true }));

// A fixed "now", a Saturday morning, so the same phrases give the same dates on every run.
const NOW = '2026-12-19T10:58', TODAY = NOW.slice(0, 10);
let bench, form, card;
/** A card of the given class in the bench, in a form, 340 px wide, moved up by `up` to fit the panel. */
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
    name: 'Words: twelve phrases are read into the dates I expect, and two that hold no date are not',
    why: `The reader's clock is ${NOW}, a Saturday.`,
    run: () => {
      const want = { 'next Friday at 3pm': '2026-12-25T15:00', tomorrow: '2026-12-20T09:00', 'in 3 hours': '2026-12-19T13:58', 'in a fortnight': '2027-01-02T09:00', '25 dec': '2026-12-25T09:00', 'Jan 4th 2027 9am': '2027-01-04T09:00',
        '4/1 at 7': '2027-01-04T19:00', 'at 9': '2026-12-20T09:00', tonight: '2026-12-19T20:00', 'sunday evening': '2026-12-20T18:00', 'call mum on tuesday at 6': '2026-12-22T18:00', 'end of month': '2026-12-31T09:00', banana: '', '31 feb': '' };
      const wrong = Object.entries(want).filter(([text, value]) => readDate(text, NOW).value !== value).map(([text]) => `"${text}" gave ${readDate(text, NOW).value || 'nothing'}`);
      if (wrong.length) throw new Error(wrong.join('; '));
      return `${Object.keys(want).length} phrases. "4/1 at 7" is 4 January at 19:00, and "at 9" is tomorrow because 9 has gone today`;
    },
  },
  {
    name: 'Words: typing writes the datetime-local input, and the canvas paints a mark under the read words inside the text field',
    why: 'A pixel in the text field over "next Friday", and one over "call mum", which was not read.',
    keepBench: true, timeout: 8000,
    run: async () => {
      card = make(WordsCard, 'words', 660, { now: NOW }, 40);
      const seen = []; for (const t of ['input', 'change']) card.input.addEventListener(t, () => seen.push(t));
      type(card.words, 'call mum next Friday at 3pm');
      await wait(700);
      const ctx = document.createElement('canvas').getContext('2d'); ctx.font = getComputedStyle(card.words).font;
      const t = card.box(card.words), x = (text) => t.x + ctx.measureText(text).width, y = t.y + 3;
      const read = pixel(card.canvas, x('call mum next Fr'), y), plain = pixel(card.canvas, x('call'), y), r = card.words.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + 20, r.top + r.height / 2) === card.words;
      const yellow = read[0] > 230 && read[2] < 180, cream = plain[2] > 230;
      if (card.input.value !== '2026-12-25T15:00' || seen.join() !== 'input,change' || !yellow || !cream || !hit || !form.checkValidity()) throw new Error(`value ${card.input.value}, events ${seen}, over "Friday" rgb(${read.slice(0, 3)}), over "call" rgb(${plain.slice(0, 3)}), text field hit ${hit}`);
      return `${card.input.value} (${seen.join(', ')}). Over "Friday" the pixel is rgb(${read.slice(0, 3)}), over "call" it is rgb(${plain.slice(0, 3)}), and the text field is hit where it's drawn`;
    },
  },
  {
    name: 'Words: a phrase with no date is a custom error on the text field, a past time is the input\'s own rangeUnderflow, and a day button keeps the time',
    run: async () => {
      type(card.words, 'banana');
      const none = card.words.validationMessage, missing = card.input.validity.valueMissing;
      type(card.words, 'today at 9am');
      const past = card.input.validity.rangeUnderflow;
      type(card.words, 'tomorrow at 4pm');
      card.days.find((d) => d.dataset.date === '2026-12-30').click();
      if (!none || !missing || !past || card.input.value !== '2026-12-30T16:00') throw new Error(`"banana": "${none}", valueMissing ${missing}; today at 9am rangeUnderflow ${past}; after the tap ${card.input.value}`);
      return `"banana": "${none}" "today at 9am" at ${NOW.slice(11)} is a rangeUnderflow. A tap on 30 December after "tomorrow at 4pm" gave ${card.input.value}`;
    },
  },
  {
    name: 'Words: the browser has a language model on the device for phrases the rules can\'t read',
    expect: 'fail',
    why: 'The card asks it only when LanguageModel.availability() says "available", so it never starts a download.',
    run: async () => {
      if (!globalThis.LanguageModel) throw new Error('no LanguageModel in this browser');
      const state = await LanguageModel.availability();
      if (state !== 'available') throw new Error(`LanguageModel.availability() is "${state}"`);
      return 'available';
    },
  },
  {
    name: 'Zones: a drag on the strips and the range input both write the datetime-local input, and Temporal fills the other three clocks',
    keepBench: true, timeout: 8000,
    run: async () => {
      card = make(ZonesCard, 'zones', 560, { today: TODAY }, 120);
      await wait(400);
      const s = card.strip(1), r = card.canvas.getBoundingClientRect(), x = (slot) => r.left + s.x + ((slot + 1) / 48) * s.w, y = r.top + s.y + s.h / 2;
      const under = document.elementFromPoint(x(20), y), nothing = !!under && !under.closest('button, input, label');
      press(under, 'pointerdown', x(28), y); press(under, 'pointermove', x(31), y); press(under, 'pointerup', x(31), y);
      const dragged = card.input.value;
      card.range.value = 18; card.range.dispatchEvent(new Event('input', { bubbles: true }));
      const ranged = card.input.value, clocks = card.rows.map((row) => row.querySelector('output').textContent).join(', ');
      card.$('.dp-next').click();
      const next = card.input.value;
      if (!nothing || dragged !== `${TODAY}T15:30` || ranged !== `${TODAY}T09:00` || clocks !== '09:00, 04:00, 14:30, 20:00' || next !== '2026-12-20T09:00') throw new Error(`no control on the strip ${nothing} (${under?.tagName}.${under?.className}), drag ${dragged}, range ${ranged}, clocks ${clocks}, next day ${next}`);
      return `no control is hit on the strips. Drag: ${dragged}. Range at 18: ${ranged}, which is ${clocks} in London, New York, Bengaluru and Sydney. The day button: ${next}`;
    },
  },
  {
    name: 'Zones: from 03:00 the button moves to an hour with more cities at work and fewer asleep',
    run: async () => {
      type(card.input, '2026-12-21T03:00');
      const count = () => { const sc = card.rows.map((row) => +row.dataset.score); return [sc.filter((v) => v === 2).length, sc.filter((v) => v === 0).length]; };
      const before = count();
      card.$('.zn-best').click();
      const after = count(), clocks = card.rows.map((row) => row.querySelector('output').textContent).join(', ');
      if (after[0] <= before[0] || after[1] >= before[1]) throw new Error(`before ${before}, after ${after}: ${clocks}`);
      return `03:00 had ${before[0]} at work and ${before[1]} asleep. The button chose ${card.input.value.slice(11)}: ${clocks}, ${after[0]} at work and ${after[1]} asleep. With these four cities no hour has everyone awake`;
    },
  },
  {
    name: 'Dial: 24 buttons share one CSS box, the twelve in use are hit on the circle, and a press at 3 o\'clock then at 9 writes 15 hours and 45 minutes',
    keepBench: true, timeout: 8000,
    run: async () => {
      card = make(DialCard, 'dial', 570, { time: '14:00' }, 130);
      await wait(500);
      const boxes = new Set(card.nums.map((n) => `${n.offsetLeft},${n.offsetTop}`)).size, f = card.box(card.face), r = card.canvas.getBoundingClientRect();
      const cx = r.left + f.x + f.w / 2, cy = r.top + f.y + f.h / 2, R = f.h / 2 - 30;
      const three = document.elementFromPoint(cx + R, cy), minuteHit = card.nums.filter((n) => n.dataset.set === 'minute').some((n) => document.elementsFromPoint(cx + R, cy).includes(n));
      press(card.canvas, 'pointerdown', cx + R, cy); press(card.canvas, 'pointerup', cx + R, cy);
      const hour = card.input.value, mode = card.mode;
      await wait(500);
      const nine = document.elementFromPoint(cx - R, cy);
      press(card.canvas, 'pointerdown', cx - R, cy); press(card.canvas, 'pointerup', cx - R, cy);
      const value = card.input.value;
      if (boxes !== 1 || three?.dataset.v !== '3' || minuteHit || hour !== '15:00' || mode !== 'minute' || nine?.dataset.v !== '45' || value !== '15:45') throw new Error(`${boxes} CSS boxes, at 3 o'clock ${three?.dataset.set} ${three?.dataset.v}, a minute button there ${minuteHit}, after hour ${hour} mode ${mode}, at 9 o'clock ${nine?.dataset.v}, value ${value}`);
      return `1 CSS box for 24 buttons. At 3 o'clock the button is hour 3 and no minute button is hit there. Press: ${hour}, and the face changed to minutes. At 9 o'clock the button is 45. Press: ${value}`;
    },
  },
  {
    name: 'Dial: the shop\'s hours are the input\'s min and max, AM and PM stay out of the form data, and a number can be chosen with the keyboard',
    run: async () => {
      const am = card.$('.dl-half input[value="am"]'); am.checked = true; am.dispatchEvent(new Event('change', { bubbles: true }));
      const morning = card.input.value;
      type(card.input, '06:00'); const early = card.input.validity.rangeUnderflow;
      type(card.input, '08:00');
      card.$('.dl-mode input[value="hour"]').click();
      card.nums.find((n) => n.dataset.set === 'hour' && n.dataset.v === '11').click();   // a click with no pointer, as Enter makes
      const keyed = card.input.value, data = String(new URLSearchParams(new FormData(form)));
      if (morning !== '03:45' || !early || keyed !== '11:00' || data !== 'collect=11%3A00') throw new Error(`AM gave ${morning}, 06:00 rangeUnderflow ${early}, keyboard ${keyed}, form data ${data}`);
      return `AM turned 15:45 into ${morning}, 06:00 is a rangeUnderflow, a click with no pointer on 11 gave ${keyed}, and the form data is only ${data}`;
    },
  },
  {
    name: 'Repeat: the rule is in a hidden input as an RRULE, the days it makes are drawn, and a tap on a dot sets the last class',
    timeout: 8000,
    run: async () => {
      card = make(RepeatCard, 'repeat', 590, { today: TODAY }, 200);
      await wait(300);
      type(card.every, '2');
      const thu = card.boxes[3]; thu.checked = true; thu.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(900);
      const rule = card.rule.value, g = card.grid(), r = card.canvas.getBoundingClientRect(), spot = (wk, k) => [g.x + wk * g.cw + g.cw / 2, g.y + k * g.ch + g.ch / 2];
      const on = pixel(card.canvas, ...spot(2, 3)), off = pixel(card.canvas, ...spot(1, 3).map((v, i) => v + (i ? -6 : -6)));
      // Touching the Last class field makes it the one a tap on the dots sets.
      press(card.until.closest('label'), 'pointerdown', 0, 0, 'touch');
      const [x, y] = spot(8, 5); document.elementFromPoint(r.left + x, r.top + y).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x, clientY: r.top + y }));
      const until = card.until.value, count = card.hits.length, data = new FormData(form).get('rrule');
      type(card.every, '0'); const zero = card.every.validity.rangeUnderflow, empty = card.rule.value === '';
      const green = on[1] > on[0] + 40;
      if (rule !== 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH,SA' || !green || until !== '2027-02-13' || count !== 9 || data !== 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH,SA;UNTIL=20270213' || !zero || !empty) throw new Error(`rule ${rule}, dot rgb(${on.slice(0, 3)}), until ${until}, ${count} classes, form data ${data}, every 0 rangeUnderflow ${zero}, rule emptied ${empty}`);
      return `${rule}. The dot for Thursday 31 December is rgb(${on.slice(0, 3)}). A tap on the dot for 13 February set the last class: ${count} classes, ${data}. Every 0 is a rangeUnderflow and the hidden rule is emptied`;
    },
  },
  {
    name: 'Repeat: the rule\'s days are right for a month with no 31st',
    run: () => {
      const days = occurrences({ start: '2027-01-31', freq: 'MONTHLY', every: 1, days: [], until: '2027-06-30' }).map((d) => new Date(d * 864e5).toISOString().slice(5, 10));
      const rule = toRRule({ freq: 'DAILY', every: 3, days: [], until: '' });
      if (days.join() !== '01-31,03-31,05-31' || rule !== 'FREQ=DAILY;INTERVAL=3') throw new Error(`${days}, ${rule}`);
      return `monthly from 31 January to June: ${days.join(', ')}. February, April and June are skipped, as RRULE does`;
    },
  },
  {
    name: 'A touch on a date field never reaches the native input, so the system dialog has nothing to open on',
    why: 'A pointerdown of type touch and a click on the field\'s label, as a tap makes when the stylesheet takes the input out of hit testing.',
    run: async () => {
      card = make(ZonesCard, 'zones', 560, { today: TODAY }, 0);
      await wait(200);
      const input = card.input, label = input.closest('label'), seen = [];
      for (const t of ['click', 'focus']) input.addEventListener(t, () => seen.push(t));
      press(label, 'pointerdown', 0, 0, 'touch');
      const passed = label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const reached = seen.join();
      press(label, 'pointerdown', 0, 0, 'mouse');
      const mouse = label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const rule = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).some((r) => r.conditionText === '(pointer: coarse)' && /pointer-events:\s*none/.test(r.cssText));
      if (passed || reached || !mouse || !rule || input.readOnly || !input.willValidate) throw new Error(`touch click passed on ${passed}, input saw ${reached}, mouse click passed on ${mouse}, coarse-pointer rule ${rule}, readOnly ${input.readOnly}`);
      return 'the label\'s click is cancelled after a touch and the input sees no click and no focus. After a mouse press the click goes through. The input is not read-only and still validates';
    },
  },
  stillDrawn(() => ['when', 'zones', 'clock', 'repeat'].filter((id) => $(id + 'Picker')).map((id) => ({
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
const CARD = { 'Words': 'words', 'Zones': 'zones', 'Dial': 'dial', 'Repeat': 'repeat' };
const cardOf = (t) => Object.entries(CARD).find(([start]) => t.name?.startsWith(start))?.[1];
const chosen = only ? tests.filter((t, i) => i === 0 || i === tests.length - 1 || cardOf(t) === only) : tests;
if (supported) {
  bench = checkBench();
  runTests($('results'), chosen).then(() => { for (const c of bench.querySelectorAll('canvas')) window.__gfx?.retire(c); bench.done(); });
} else {
  runTests($('results'), chosen.slice(0, 1));
}
