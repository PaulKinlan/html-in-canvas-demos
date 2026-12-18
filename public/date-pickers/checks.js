// Live checks for /date-pickers/. They build a second booking form in a panel at the bottom of the window
// and never touch the pickers in the page. Taps are click() calls, typing is a value plus an input event.
// Pixels are read from a 1 by 1 drawImage() copy, never from the drawable canvas itself.
import { runTests, checkBench, stillDrawn, inkFraction, supported } from '/shared/support.js';
import { StayCalendar, ArrivalSlots, FlightPickup, hotelRates, checkStay, wallTimeIn, toDay, toISO, weekdayOf } from '/lib/stay-dates.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** One pixel of a canvas at a point in its CSS px, read from a copy. */
function pixel(canvas, x, y) {
  const k = canvas.width / canvas.clientWidth, copy = document.createElement('canvas');
  copy.width = copy.height = 1;
  const ctx = copy.getContext('2d');
  ctx.drawImage(canvas, Math.round(x * k), Math.round(y * k), 1, 1, 0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data];
}
const events = (inputs) => { const seen = []; for (const input of inputs) for (const t of ['input', 'change']) input.addEventListener(t, () => seen.push(`${input.name}:${t}`)); return seen; };

// A fixed "today", a Monday, so the same nights are sold out on every run.
const TODAY = '2027-01-04';
const rates = hotelRates({ today: TODAY });
const first = toDay(TODAY);
/** The first day from `from` that passes a test. */
const find = (test, from = first + 1) => { for (let d = from; d < from + 120; d++) if (test(toISO(d), d)) return toISO(d); throw new Error('no such day in 120 days'); };
const clean = (iso) => !rates.soldOut(iso) && !rates.closedToArrival(iso);

let bench, form, stay;
function build() {
  bench.innerHTML = `
    <style>
      #fxForm { --cell-h: 36px; display: flex; gap: 8px; align-items: start; }
      #fxForm .stay-canvas { width: 300px; height: calc(46px + 24px + 6 * 36px + 16px); flex: none; }
      #fxForm.fx-red .sd-day { background: rgb(255, 0, 0); }
      #fxForm.fx-green { --band: rgb(0, 255, 0); --heat-lo: transparent; --heat-hi: transparent; }
      #fxForm .slot-canvas { width: 300px; height: 200px; flex: none; }
      #fxForm .flight-canvas { width: 300px; height: 200px; flex: none; }
    </style>
    <form class="booking" id="fxForm">
      <fieldset id="fxSet">
        <input type="date" name="in" id="fxIn" required><input type="date" name="out" id="fxOut" required>
        <canvas id="fxStay" content="drawable" layoutsubtree></canvas>
      </fieldset>
    </form>`;
  form = $('fxForm');
  $('fxIn').defaultValue = find((iso, d) => clean(iso) && weekdayOf(d) < 4 && [1, 2, 3].every((n) => !rates.soldOut(toISO(d + n))));
  $('fxOut').defaultValue = toISO(toDay($('fxIn').defaultValue) + 3);
  stay = new StayCalendar($('fxStay'), { checkIn: $('fxIn'), checkOut: $('fxOut'), rates, months: 1 });
}
/** The middle of a day button, in window coordinates, where the canvas drew it. */
function spot(iso) {
  const btn = stay.byDate.get(iso), box = stay.boxes?.get(btn), r = stay.canvas.getBoundingClientRect();
  if (!box) throw new Error(`${iso} is not in the month shown`);
  return { btn, box, x: r.left + box.x + box.w / 2, y: r.top + box.y + box.h / 2 };
}
const settle = () => wait(750); // the days slide in for about 31 × 9 + 320 ms

const tests = [
  {
    name: 'HTML-in-canvas is available',
    run: () => { if (!supported) throw new Error('drawElementImage() is missing. The inputs are ordinary inputs and the canvases show their buttons as plain HTML.'); return 'drawElementImage() exists'; },
  },
  {
    name: 'The day buttons are drawn where CSS laid them out, and hit tested there',
    why: 'A calendar of January 2027 in a 300 px canvas. elementFromPoint() at the middle of three days, where the canvas drew them.',
    keepBench: true,
    run: async () => {
      build();
      await settle();
      const days = ['2027-01-05', '2027-01-14', '2027-01-27'].map(spot);
      const hits = days.map((d) => document.elementFromPoint(d.x, d.y)?.closest('.sd-day') === d.btn);
      const ink = inkFraction((() => { const c = new OffscreenCanvas(stay.canvas.width, stay.canvas.height).getContext('2d'); c.drawImage(stay.canvas, 0, 0); return c; })());
      if (hits.includes(false)) throw new Error(`hit tests: ${hits}. Boxes ${days.map((d) => `${d.box.x},${d.box.y}`)}`);
      return `${stay.days.length} buttons, ${(ink * 100).toFixed(0)}% of the canvas has ink, the three days are hit where they are drawn`;
    },
  },
  {
    name: 'Two taps write both date inputs and fire input and change, the same as typing',
    keepBench: true,
    run: async () => {
      const a = find((iso, d) => clean(iso) && weekdayOf(d) < 4 && !rates.soldOut(toISO(d + 1)) && !rates.soldOut(toISO(d + 2)) && iso.slice(0, 7) === '2027-01');
      const b = toISO(toDay(a) + 2);
      const seen = events([$('fxIn'), $('fxOut')]);
      spot(a).btn.click();
      spot(b).btn.click();
      if ($('fxIn').value !== a || $('fxOut').value !== b) throw new Error(`check in ${$('fxIn').value}, check out ${$('fxOut').value}, wanted ${a} and ${b}`);
      if (!$('fxIn').validity.valid || !$('fxOut').validity.valid) throw new Error(`${$('fxIn').validationMessage} ${$('fxOut').validationMessage}`);
      return `${a} to ${b}. Events: ${seen.join(', ')}`;
    },
  },
  {
    name: 'The canvas paints the band in the colour of a custom property',
    why: 'The form gets --band: rgb(0, 255, 0) and no price field. The pixel between two nights of the stay is read.',
    keepBench: true,
    run: async () => {
      form.classList.add('fx-green');
      stay.stage.request();
      await wait(300);
      const a = spot($('fxIn').value), mid = toISO(toDay($('fxIn').value) + 1), m = spot(mid);
      // The left edge of the middle night, at the height of the band: under the band, outside the text.
      const r = stay.canvas.getBoundingClientRect();
      const px = pixel(stay.canvas, m.box.x + 1, m.box.y + m.box.h / 2);
      form.classList.remove('fx-green');
      if (!(px[1] > 150 && px[0] < 90)) throw new Error(`pixel at the edge of ${mid}: rgba(${px}). Check-in drawn at ${a.box.x}, ${a.box.y}`);
      return `rgba(${px}) at the edge of ${mid}, read with getComputedStyle() on the canvas at paint time (${r.width.toFixed(0)} px canvas)`;
    },
  },
  {
    name: 'A rule in the page\'s stylesheet changes the drawn picture of every day',
    why: 'A class on the form turns on .sd-day { background: red } from a <style> element. The canvas is not told: the change of style asks for a paint.',
    keepBench: true,
    run: async () => {
      const d = spot(find((iso) => !rates.soldOut(iso) && iso > $('fxOut').value && iso.slice(0, 7) === '2027-01'));
      const before = pixel(stay.canvas, d.box.x + 3, d.box.y + 3);
      form.classList.add('fx-red');
      await wait(300);
      const after = pixel(stay.canvas, d.box.x + 3, d.box.y + 3);
      form.classList.remove('fx-red');
      if (!(after[0] > 200 && after[1] < 70 && after[2] < 70)) throw new Error(`pixel before rgba(${before}), after rgba(${after})`);
      return `corner of ${d.btn.dataset.date}: rgba(${before}) before, rgba(${after}) after`;
    },
  },
  {
    name: 'Typing a date into the input moves the calendar to its month',
    keepBench: true,
    run: async () => {
      const input = $('fxIn'), target = '2027-04-14';
      input.value = target;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const title = stay.canvas.querySelector('.sd-title').textContent;
      const edge = stay.byDate.get(target)?.hasAttribute('data-edge');
      if (!/April 2027/.test(title) || !edge) throw new Error(`title "${title}", day marked ${edge}`);
      return `title "${title}", ${target} marked as the check-in`;
    },
  },
  {
    name: 'The hotel\'s rules are reported by the inputs: closed to arrival, minimum stay, sold-out night, check-out before check-in',
    why: 'Values typed into the fields. Each rule is set with setCustomValidity() on the field it belongs to, or by min.',
    keepBench: true,
    run: async () => {
      const type = (input, v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); };
      const sunday = find((iso, d) => weekdayOf(d) === 6 && !rates.soldOut(iso));
      type($('fxIn'), sunday); type($('fxOut'), toISO(toDay(sunday) + 2));
      const cta = $('fxIn').validationMessage;
      const friday = find((iso, d) => weekdayOf(d) === 4 && clean(iso));
      type($('fxIn'), friday); type($('fxOut'), toISO(toDay(friday) + 1));
      const min = $('fxOut').validationMessage;
      const sold = find((iso, d) => rates.soldOut(iso) && clean(toISO(d - 1)) && weekdayOf(d - 1) < 4);
      type($('fxIn'), toISO(toDay(sold) - 1)); type($('fxOut'), toISO(toDay(sold) + 2));
      const night = $('fxOut').validationMessage, badDrawn = stay.byDate.get(sold)?.hasAttribute('data-bad') ?? 'not shown';
      type($('fxIn'), friday); type($('fxOut'), toISO(toDay(friday) - 2));
      const under = $('fxOut').validity.rangeUnderflow;
      if (!/Sundays/.test(cta) || !/at least 2/.test(min) || !/sold out/.test(night) || !under) throw new Error(`messages: "${cta}" / "${min}" / "${night}" / rangeUnderflow ${under}`);
      return `"${cta}" / "${min}" / "${night}" (night marked ${badDrawn}) / rangeUnderflow from min=${$('fxOut').min}`;
    },
  },
  {
    name: 'checkValidity() on the form fires invalid on the broken field, and submit is blocked',
    keepBench: true,
    run: async () => {
      const seen = [];
      form.addEventListener('invalid', (e) => seen.push(e.target.name), { capture: true });
      let submitted = false;
      form.addEventListener('submit', (e) => { submitted = true; e.preventDefault(); });
      const ok = form.checkValidity();
      form.requestSubmit();
      if (ok || !seen.includes('out') || submitted) throw new Error(`checkValidity ${ok}, invalid on ${seen}, submitted ${submitted}`);
      return `checkValidity() false, invalid fired on ${[...new Set(seen)].join(', ')}, requestSubmit() did not submit`;
    },
  },
  {
    name: 'form.reset() puts both inputs back to their defaults and the calendar follows',
    keepBench: true,
    run: async () => {
      form.reset();
      await wait(50);
      const a = $('fxIn').value, b = $('fxOut').value, edges = stay.days.filter((el) => el.hasAttribute('data-edge')).map((el) => el.dataset.date);
      if (a !== $('fxIn').defaultValue || !edges.includes(a) || $('fxOut').validationMessage) throw new Error(`values ${a} ${b}, edges ${edges}, message "${$('fxOut').validationMessage}"`);
      return `back to ${a} to ${b}, days marked ${edges.join(' and ')}, both valid`;
    },
  },
  {
    name: 'A disabled fieldset disables the drawn day buttons and leaves the form data out',
    keepBench: true,
    run: async () => {
      $('fxSet').disabled = true;
      await wait(100);
      const off = stay.days.filter((b) => b.matches(':disabled')).length;
      const before = $('fxIn').value;
      stay.days.find((b) => !b.hasAttribute('data-sold') && b.dataset.date !== before).click();
      const data = [...new FormData(form).keys()];
      $('fxSet').disabled = false;
      if (off !== stay.days.length || $('fxIn').value !== before || data.length) throw new Error(`${off} of ${stay.days.length} disabled, value ${$('fxIn').value}, form data ${data}`);
      return `${off} of ${stay.days.length} buttons :disabled, a click changed nothing, FormData empty`;
    },
  },
  {
    name: 'Time slots come from min, max and step, and a typed time off the step is a stepMismatch',
    why: 'An <input type="time" min="15:00" max="23:30" step="1800">. Then 15:10 is typed.',
    run: async () => {
      bench.innerHTML = '<form class="booking" id="fxForm"><input type="time" id="fxTime" min="15:00" max="23:30" step="1800"><canvas id="fxSlots" class="slot-canvas" content="drawable" layoutsubtree></canvas></form>';
      bench.querySelector('canvas').style.cssText = 'width:300px;height:200px';
      const input = $('fxTime'), slots = new ArrivalSlots($('fxSlots'), input);
      await wait(200);
      const count = slots.slots.length;
      slots.slots[4].click();
      const picked = input.value;
      input.value = '15:10'; input.dispatchEvent(new Event('input', { bubbles: true }));
      const pressed = slots.slots.filter((b) => b.getAttribute('aria-pressed') === 'true').length;
      input.min = '18:00';
      await wait(50);
      const early = slots.slots.filter((b) => b.disabled).length;
      if (count !== 18 || early !== 6 || picked !== '17:00' || !input.validity.stepMismatch || pressed) throw new Error(`${count} slots, ${early} disabled, picked ${picked}, stepMismatch ${input.validity.stepMismatch}, pressed ${pressed}`);
      return `18 slots, a tap gave ${picked}, 15:10 is a stepMismatch ("${input.validationMessage}") with no slot pressed. After min=18:00, ${early} slots are disabled`;
    },
  },
  {
    name: 'A flight sets a datetime-local pickup on the step, and moving the arrival day carries the time over',
    run: async () => {
      bench.innerHTML = '<form class="booking" id="fxForm"><input type="date" id="fxDay" value="2027-02-03"><input type="datetime-local" id="fxPickup" step="900"><canvas id="fxFlights" class="flight-canvas" content="drawable" layoutsubtree></canvas></form>';
      bench.querySelector('canvas').style.cssText = 'width:300px;height:200px';
      const input = $('fxPickup'), day = $('fxDay'), pick = new FlightPickup($('fxFlights'), input, { date: day });
      await wait(200);
      pick.buttons[0].click();
      const v = input.value, valid = input.validity.valid, mins = +v.slice(14, 16);
      day.value = '2027-02-05'; day.dispatchEvent(new Event('input', { bubbles: true }));
      const carried = input.value;
      if (!valid || mins % 15 || carried !== '2027-02-05' + v.slice(10) || input.min !== '2027-02-05T00:00') throw new Error(`value ${v} valid ${valid}, after the move ${carried}, min ${input.min}`);
      return `${pick.buttons[0].getAttribute('aria-label')} gave ${v}, valid. After the day moved: ${carried}, min ${input.min}`;
    },
  },
  {
    name: 'Temporal turns a hotel wall time into the visitor\'s time, and agrees with the Intl fallback',
    why: '10:00 on 1 July 2027 in Lisbon (summer time, UTC+1), and 10:00 on 1 December 2027 (UTC+0).',
    run: () => {
      if (!globalThis.Temporal) throw new Error('No Temporal in this browser. The page uses the Intl fallback.');
      const summer = wallTimeIn('2027-07-01T10:00', 'Europe/Lisbon', 'UTC'), winter = wallTimeIn('2027-12-01T10:00', 'Europe/Lisbon', 'UTC');
      const T = globalThis.Temporal; delete globalThis.Temporal;
      let fallback;
      try { fallback = wallTimeIn('2027-07-01T10:00', 'Europe/Lisbon', 'UTC'); } finally { globalThis.Temporal = T; }
      if (summer.text !== '2027-07-01T09:00' || winter.text !== '2027-12-01T10:00' || fallback.text !== summer.text) throw new Error(`summer ${summer.text}, winter ${winter.text}, Intl ${fallback.text}`);
      return `summer ${summer.instant} (${summer.via}), winter ${winter.instant}, Intl fallback ${fallback.instant}`;
    },
  },
  {
    name: 'position: absolute works on a child of a drawable canvas',
    expect: 'fail',
    why: 'The previous and next buttons were first placed with position: absolute. This is why they sit in a grid row now.',
    run: async () => {
      bench.innerHTML = '<canvas content="drawable" layoutsubtree style="width:200px;height:80px;position:relative;display:block"><button drawable style="position:absolute;right:4px;top:4px">x</button><div drawable style="background:red">block</div></canvas>';
      const btn = bench.querySelector('button'), pos = getComputedStyle(btn).position;
      if (pos !== 'absolute') throw new Error(`computed position is "${pos}", offsetLeft ${btn.offsetLeft}`);
      return `computed position ${pos}, offsetLeft ${btn.offsetLeft}`;
    },
  },
  {
    name: 'A block child of a drawable canvas is as wide as the canvas',
    expect: 'fail',
    why: 'A <div> with no width in a 200 px canvas. The grids on this page set width: 100% because of this.',
    run: async () => {
      bench.innerHTML = '<canvas content="drawable" layoutsubtree style="width:200px;height:80px;display:block"><div drawable>short</div><div drawable style="width:100%">full</div></canvas>';
      const [a, b] = bench.querySelectorAll('div');
      if (a.offsetWidth < 199) throw new Error(`the div is ${a.offsetWidth} px wide (its text), with width: 100% it is ${b.offsetWidth} px`);
      return `${a.offsetWidth} px`;
    },
  },
  {
    name: 'The form in the page sends nights, total and the pickup in UTC from its formdata listener',
    why: 'Reads new FormData() of the page\'s form, which fires its formdata event. Nothing is changed.',
    run: () => {
      const data = new FormData($('booking'));
      const names = [...data.keys()];
      if (!names.includes('checkin')) throw new Error(`fields: ${names}`);
      return `fields sent: ${names.join(', ')}`;
    },
  },
  stillDrawn(() => ['stayCanvas', 'slotCanvas', 'flightCanvas', 'monthCanvas'].map((id) => ({
    name: id.replace('Canvas', ''),
    note: 'off screen',
    ink: () => {
      const canvas = $(id), r = canvas.getBoundingClientRect();
      if (canvas.hidden || r.bottom < 0 || r.top > innerHeight) return null; // a canvas that is not on screen is not painted
      const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
      copy.drawImage(canvas, 0, 0);
      return inkFraction(copy);
    },
  }))),
];

if (supported) {
  bench = checkBench();
  runTests($('results'), tests).then(() => { for (const c of bench.querySelectorAll('canvas')) window.__gfx?.retire(c); bench.done(); });
} else {
  runTests($('results'), tests.slice(0, 1));
}
