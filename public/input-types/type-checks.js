// Live checks for the pages of one input type and the autofill pages. The fixtures are a copy of the
// page's own examples from <template id="fixtures">, with other ids, mounted on the test stage (a fixed
// box in a corner of the window) and removed after. Pixels are read once, from a drawImage() copy.
import { runTests, testStage } from '/shared/support.js';
import { CanvasInput } from '/lib/canvas-input.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const template = document.getElementById('fixtures');
const page = [...document.querySelectorAll('main #brandRoot :is(input, select, textarea)')];

// Each fixture is mounted alone in a form on the stage, measured once and removed. The checks read the
// measurements.
let survey = null;
function measure() {
  return (survey ??= (async () => {
    const blocks = [...template.content.querySelectorAll('canvas-input')];
    const out = [];
    for (const block of blocks) {
      const form = document.createElement('form');
      form.style.cssText = 'width:340px;background:#fff;color:#111';
      form.append(block.cloneNode(true));
      testStage().append(form);
      const h = form.querySelector('canvas-input');
      for (let i = 0; i < 40 && !h.paints; i++) await sleep(50);
      await sleep(80);
      const el = h.input, r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const named = [...form.elements].filter((x) => x.name && !x.disabled && !/^(file|checkbox|radio|submit|reset|button|image)$/.test(x.type) && !/-country$/.test(x.name));
      const data = new FormData(form);
      const row = { name: el.name || el.localName, type: el.type, paints: h.paints, ink: h.paints ? inked(h.shadowRoot.querySelector('canvas')) : 0, hit: hit === el || hit === h || Boolean(hit && h.contains(hit)), named: named.length, missing: named.filter((x) => !data.has(x.name)).map((x) => x.name) };
      if (/^(date|time|datetime-local|month|week|color)$/.test(el.type)) {
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        el.dispatchEvent(click);
        const panel = h.shadowRoot.querySelector('[role=group][aria-label^="Choose"], [role=group][aria-label^="Mix"]');
        row.own = click.defaultPrevented && getComputedStyle(el).pointerEvents === 'none' && Boolean(panel) && panel.style.display !== 'none';
      }
      out.push(row);
      window.__gfx?.retire?.(form);
      form.remove();
    }
    return out;
  })());
}
function inked(canvas) {
  if (!canvas.width || !canvas.height) return 0;
  const c = document.createElement('canvas');
  c.width = canvas.width; c.height = canvas.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 16) if (d[i] > 40) n++;
  c.width = c.height = 0;
  return n;
}

const tests = [
  {
    name: 'Every field on this page is the native control it says it is',
    expect: 'pass',
    why: 'A browser that doesn\'t know a type turns the input into a text field. Read from the page, nothing is changed.',
    run: async () => {
      const wrong = page.filter((el) => el.localName === 'input' && el.hasAttribute('type') && el.type !== el.getAttribute('type').toLowerCase());
      if (wrong.length) throw new Error(`fell back to text: ${[...new Set(wrong.map((el) => el.getAttribute('type')))].join(', ')}`);
      const inForm = page.filter((el) => el.form).length;
      return `${page.length} controls, ${inForm} of them in a form`;
    },
  },
  {
    name: 'Every autocomplete value on this page is one the browser understands',
    expect: 'pass',
    why: 'An autocomplete attribute the browser can\'t parse reads back from the element as an empty string, and nothing is filled.',
    run: async () => {
      const set = page.filter((el) => el.hasAttribute('autocomplete'));
      const bad = set.filter((el) => el.autocomplete === '');
      if (bad.length) throw new Error(`not understood: ${bad.map((el) => el.getAttribute('autocomplete')).join(', ')}`);
      return set.length ? `${set.length} fields: ${[...new Set(set.map((el) => el.autocomplete))].join(', ')}` : 'no field on this page has one';
    },
  },
];

if (CanvasInput.supported && template?.content.querySelector('canvas-input')) tests.push(
  {
    name: 'Copies of the examples are drawn by their canvases',
    expect: 'pass',
    why: 'Each wrapper has one drawable canvas. Its picture should not be empty.',
    run: async () => {
      const rows = await measure();
      const empty = rows.filter((r) => !r.ink);
      if (empty.length) throw new Error(`drew nothing: ${empty.map((r) => r.name).join(', ')}`);
      return `${rows.length} of ${rows.length} have a picture`;
    },
  },
  {
    name: 'The native control is what is under the point where it is drawn',
    expect: 'pass',
    why: 'Taps, drags and focus must go to the input itself. A control with its own picker takes no pointer, so there the wrapper is what\'s hit.',
    run: async () => {
      const rows = await measure();
      const missed = rows.filter((r) => !r.hit);
      if (missed.length) throw new Error(`not hit: ${missed.map((r) => r.name).join(', ')}`);
      return `${rows.length} of ${rows.length}`;
    },
  },
  {
    name: 'The values are in the form\'s FormData',
    expect: 'pass',
    why: 'The inputs are still children of a form in the page, so FormData reads them with no help from the component.',
    run: async () => {
      const rows = await measure();
      const missing = rows.flatMap((r) => r.missing);
      if (missing.length) throw new Error(`missing: ${missing.join(', ')}`);
      return `${rows.reduce((n, r) => n + r.named, 0)} named fields in ${rows.length} forms`;
    },
  },
  {
    name: 'A tap on a date, time, month, week or colour field opens the drawn picker, not the system one',
    expect: 'pass',
    why: 'The system dialogs are replaced. The input takes no pointer and a click that reaches it is cancelled.',
    run: async () => {
      const own = (await measure()).filter((r) => 'own' in r);
      if (!own.length) return 'no field of those types on this page';
      const bad = own.filter((r) => !r.own);
      if (bad.length) throw new Error(`system picker not replaced for: ${bad.map((r) => r.name).join(', ')}`);
      return `${own.length} of ${own.length}: click cancelled, pointer-events none, panel open`;
    },
  },
);

const card = document.querySelector('card-face');
if (card) tests.push({
  name: 'The four card fields stay in the page\'s form when they are drawn on the card',
  expect: 'pass',
  why: 'Autofill, FormData and validation need the inputs in the form. Read from the page, nothing is changed.',
  run: async () => {
    const f = card.fields, form = card.closest('form');
    const out = Object.entries(f).filter(([, el]) => el.form !== form).map(([k]) => k);
    if (out.length) throw new Error(`not in the form: ${out.join(', ')}`);
    return `${Object.keys(f).length} inputs in the form, drawn: ${card.hasAttribute('drawn')}, side: ${card.side}`;
  },
});

runTests(document.getElementById('tests'), tests);
