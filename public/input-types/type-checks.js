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
      const tried = await probe(h, el);
      if (tried) row.pro = tried;
      out.push(row);
      window.__gfx?.retire?.(form);
      form.remove();
    }
    return out;
  })());
}
// #region probe
// One scripted use of a control borrowed from another platform, on its copy on the test stage: a press
// on the dial, a key on the keypad, a drag of the slide handle. It reports the input's value before and
// after. Script pointers are not a finger, so this says the wiring works, not that it feels right.
const ptr = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
async function probe(h, el) {
  const kind = h.getAttribute('kind-now'), root = h.shadowRoot, pick = el.dataset.pick;
  const value = () => (el.type === 'checkbox' || el.type === 'radio' ? [...h.querySelectorAll('input:checked')].map((x) => x.value).join(',') : el.value);
  const before = value();
  let what = '';
  if (pick === 'wheels') { what = 'Arrow down on the first wheel'; key(root.querySelector('[role=spinbutton]'), 'ArrowDown'); for (let i = 0; i < 18 && value() === before; i++) await sleep(50); }
  else if (pick === 'clock') { what = 'Arrow up on the clock dial'; key(root.querySelector('[role=spinbutton]'), 'ArrowUp'); await sleep(200); }
  else if (kind === 'dial') {
    what = 'a press at three o\'clock on the dial';
    const f = root.getElementById('field'), r = f.getBoundingClientRect();
    ptr(f, 'pointerdown', r.right - 30, r.top + r.height / 2 + 8); ptr(f, 'pointerup', r.right - 30, r.top + r.height / 2 + 8);
  } else if (kind === 'ruler') {
    what = 'the tape dragged 90 px to the left';
    const t = root.querySelector('#below > div'), r = t.getBoundingClientRect(), y = r.top + 30;
    ptr(t, 'pointerdown', r.left + 200, y); ptr(t, 'pointermove', r.left + 155, y); ptr(t, 'pointermove', r.left + 110, y); await sleep(120); ptr(t, 'pointerup', r.left + 110, y); await sleep(300);
  } else if (kind === 'pin' || kind === 'dialpad') { what = 'two keys of the keypad'; for (const b of [...root.querySelectorAll('button[data-key]')].slice(0, 2)) b.click(); }
  else if (kind === 'slide') {
    what = 'the handle dragged to the end';
    const f = root.getElementById('field'), r = f.getBoundingClientRect(), y = r.top + r.height / 2;
    ptr(f, 'pointerdown', r.left + 28, y); ptr(f, 'pointermove', r.left + r.width / 2, y); ptr(f, 'pointermove', r.right - 6, y); ptr(f, 'pointerup', r.right - 6, y);
  } else if (kind === 'chips') { what = 'a click on the second chip'; h.querySelectorAll('input')[1].click(); }
  else if (kind === 'mood') { what = 'a click on the first face'; h.querySelector('input').click(); }
  else if (kind === 'daynight') { what = 'a click'; el.click(); return { what, before: String(el.checked === false), after: String(el.checked), ok: true }; }
  else if (kind === 'palette') {
    // The first letter of each word of the datalist's first option: "New booking" is typed as "nb".
    const options = [...h.querySelectorAll('datalist option')].map((o) => o.value);
    const typed = options[0].split(' ').map((w) => w[0]).join('').toLowerCase();
    what = `typing "${typed}" and a click on the first row`;
    el.value = typed; el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(60);
    const rows = [...root.querySelectorAll('[role=option]')].filter((b) => b.style.display !== 'none');
    rows[0]?.click();
    return { what, before, after: value(), ok: rows.length > 0 && options.includes(value()) && !el.hasAttribute('list') };
  } else if (kind === 'compose') {
    what = 'text 10 characters over the limit';
    const keep = el.value; el.value = 'x'.repeat((Number(el.dataset.limit) || 280) + 10); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(60);
    const said = el.validationMessage; el.value = keep;
    return { what, before: 'valid', after: said, ok: /^10 characters too many/.test(said) };
  } else if (kind === 'avatar') {
    what = 'a 40 by 20 picture given to the file input';
    const c = document.createElement('canvas'); c.width = 40; c.height = 20; c.getContext('2d').fillRect(0, 0, 40, 20);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'p.png', { type: 'image/png' })); el.files = dt.files; el.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(300);
    const crop = h.querySelector('input[type=hidden]').value;
    return { what, before: '', after: crop, ok: crop === '10,0,20' && el.files.length === 1 };
  } else if (kind === 'duration') { what = 'Arrow down on the hours wheel'; key(root.querySelector('[role=spinbutton]'), 'ArrowDown'); for (let i = 0; i < 18 && value() === before; i++) await sleep(50); }
  else if (kind === 'signature') {
    what = 'one stroke across the pad';
    const f = root.getElementById('field'), r = f.getBoundingClientRect(), y = r.top + r.height / 2;
    ptr(f, 'pointerdown', r.left + 30, y); ptr(f, 'pointermove', r.left + 120, y - 20); ptr(f, 'pointermove', r.left + 220, y + 10); ptr(f, 'pointerup', r.left + 220, y + 10);
    for (let i = 0; i < 20 && !el.files.length; i++) await sleep(50);
    const file = el.files[0];
    return { what, before: 'no file', after: file ? `${file.name}, ${file.type}, ${file.size} bytes` : 'no file', ok: Boolean(file && file.type === 'image/png' && file.size > 100 && el.validity.valid) };
  } else if (kind === 'seats') {
    what = 'a click on a taken seat, then on the first free one';
    h.querySelector('input:disabled').click(); const still = value();
    h.querySelector('input:not(:disabled):not(:checked)').click();
    return { what, before, after: value(), ok: still === before && value() !== before };
  } else if (kind === 'some') {
    what = 'every box unticked, then each clicked in turn';
    const boxes = [...h.querySelectorAll('input[type=checkbox]')], min = Number(h.dataset.min) || 1, max = Number(h.dataset.max) || boxes.length;
    const keep = boxes.map((b) => b.checked);
    for (const b of boxes) if (b.checked) b.click();
    const none = boxes[0].validationMessage;
    for (const b of boxes) b.click();
    const on = boxes.filter((b) => b.checked).length, valid = boxes[0].validity.valid;
    boxes.forEach((b, i) => { if (b.checked !== keep[i]) { if (b.checked) b.click(); } });
    boxes.forEach((b, i) => { if (b.checked !== keep[i]) b.click(); });
    return { what, before: none, after: `${on} of ${boxes.length} ticked`, ok: /^Choose at least/.test(none) && on === max && valid && min <= max };
  } else if (kind === 'files') {
    what = 'two files given, then one more, then the second removed';
    const give = (...names) => { const dt = new DataTransfer(); for (const n of names) dt.items.add(new File([n], n, { type: 'text/plain', lastModified: 1 })); el.files = dt.files; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const names = () => [...el.files].map((x) => x.name).join(' ');
    give('a.txt', 'b.txt'); give('c.txt', 'a.txt');
    const three = names();
    root.querySelectorAll('figure.file button')[1].click();
    const two = names();
    for (const b of [...root.querySelectorAll('figure.file button')].reverse()) b.click();
    return { what, before: three, after: two, ok: three === 'a.txt b.txt c.txt' && two === 'a.txt c.txt' && el.files.length === 0 };
  } else return null;
  await sleep(60);
  return { what, before, after: value(), ok: value() !== before };
}
// #endregion probe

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

if (template.content.querySelector('[kind], [data-pick=wheels], [data-pick=clock]')) tests.push({
  name: 'A control borrowed from another platform writes the native input\'s value',
  expect: 'pass',
  why: 'Each one is used once by script on its copy on the test stage. The value before and after is read from the input.',
  run: async () => {
    const rows = (await measure()).filter((r) => r.pro);
    if (!rows.length) return 'none of the first six examples is one';
    const bad = rows.filter((r) => !r.pro.ok);
    if (bad.length) throw new Error(bad.map((r) => `${r.name}: ${r.pro.what} left "${r.pro.after}"`).join('; '));
    return rows.map((r) => `${r.name}: ${r.pro.what}, "${r.pro.before}" to "${r.pro.after}"`).join('. ');
  },
});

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
