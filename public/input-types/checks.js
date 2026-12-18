// Live checks for /input-types/. Every fixture is a <canvas-input> on the test stage (a fixed box in a
// corner of the window), removed after its check. Pixels are read from a drawImage() copy.
import { runTests, testStage } from '/shared/support.js';
import { CanvasInput } from '/lib/canvas-input.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = ['hidden', 'text', 'search', 'tel', 'url', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number', 'range', 'color', 'checkbox', 'radio', 'file', 'submit', 'image', 'reset', 'button'];

// Put markup on the stage and wait for the wrapper's first paints.
async function mount(html, parent = testStage()) {
  const box = document.createElement('div');
  box.style.cssText = 'width:340px;background:#fff;color:#111';
  box.innerHTML = html;
  parent.append(box);
  const el = box.querySelector('canvas-input');
  for (let i = 0; i < 40 && !el.paints; i++) await sleep(50);
  await sleep(60);
  if (!el.paints) throw new Error('the wrapper never painted');
  return el;
}
// A copy of a canvas, read once. The drawable canvas itself is never read.
function copy(canvas) {
  const c = document.createElement('canvas');
  c.width = canvas.width; c.height = canvas.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  c.width = c.height = 0;
  return data;
}
function dark(img, r, scale, pad = 12) {
  let n = 0;
  for (let y = Math.round((r.y + pad) * scale); y < (r.y + pad + r.h) * scale; y++)
    for (let x = Math.round((r.x + pad) * scale); x < (r.x + pad + r.w) * scale; x++) {
      const i = (y * img.width + x) * 4;
      if (img.data[i + 3] > 200 && img.data[i] + img.data[i + 1] + img.data[i + 2] < 300) n++;
    }
  return n;
}
const relRect = (el, host) => {
  const a = el.getBoundingClientRect(), b = host.shadowRoot.getElementById('content').getBoundingClientRect();
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
};

runTests(document.getElementById('tests'), [
  {
    name: 'Every one of the 22 input types has a live example on this page',
    expect: 'pass',
    why: 'The catalogue is meant to be complete. Counted from the page itself.',
    run: async () => {
      const have = TYPES.filter((t) => document.querySelector(`main input[type="${t}"]`) || (t === 'text' && document.querySelector('main canvas-input input:not([type])')) || (t === 'submit' && document.querySelector('main button[type=submit]')) || (t === 'reset' && document.querySelector('main button[type=reset]')));
      const missing = TYPES.filter((t) => !have.includes(t));
      if (missing.length) throw new Error(`missing: ${missing.join(', ')}`);
      return `${have.length} of 22`;
    },
  },
  {
    name: 'A light-DOM input slotted into the canvas is drawn',
    expect: 'pass',
    why: 'The input is a child of the wrapper, slotted into a drawable canvas in its shadow root. Its text should be in the picture.',
    run: async () => {
      const el = await mount('<canvas-input><input value=""></canvas-input>');
      const r = relRect(el.input, el), scale = el.canvas.width / (el.canvas.clientWidth || 1);
      const before = dark(copy(el.canvas), r, scale);
      el.input.value = 'Hello there'; el.input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(150);
      const after = dark(copy(el.canvas), r, scale);
      if (after <= before + 20) throw new Error(`${before} dark pixels before, ${after} after`);
      return `${before} dark pixels in the field when empty, ${after} with "Hello there"`;
    },
  },
  {
    name: 'The input is still part of its form',
    expect: 'pass',
    why: 'Nothing is copied into a hidden input: FormData and form.elements read the real one.',
    run: async () => {
      const el = await mount('<form><canvas-input><input name="city" value="Oban"></canvas-input><canvas-input><input type="checkbox" role="switch" name="quiet" checked id="cx-q"><label for="cx-q">Quiet</label></canvas-input></form>');
      const form = el.closest('form');
      const d = new FormData(form);
      if (d.get('city') !== 'Oban' || d.get('quiet') !== 'on') throw new Error(JSON.stringify([...d]));
      return `form.elements.length ${form.elements.length}; FormData ${[...d].map(([k, v]) => `${k}=${v}`).join(', ')}`;
    },
  },
  {
    name: 'The input is what is under the point where it is drawn',
    expect: 'pass',
    why: 'elementFromPoint() at the middle of the drawn field, for a text field and for a one-time code input at opacity 0.',
    run: async () => {
      const out = [];
      for (const html of ['<canvas-input><input id="cx-a" value="x"></canvas-input>', '<canvas-input kind="otp"><input id="cx-b" autocomplete="one-time-code" maxlength="6"></canvas-input>']) {
        const el = await mount(html);
        const b = el.input.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        if (hit !== el.input) throw new Error(`${el.input.id}: got ${hit?.localName}#${hit?.id}`);
        out.push(`${el.input.id}: the input (opacity ${getComputedStyle(el.input).opacity})`);
        el.parentElement.remove();
      }
      return out.join('; ');
    },
  },
  {
    name: 'A required field left empty: the bubble is replaced by the drawn error',
    expect: 'pass',
    apart: true,
    why: 'A click on the submit button of a form with an empty required field. The wrapper cancels the invalid event, shows the message in its error line and focuses the field itself.',
    run: async () => {
      const el = await mount('<form><canvas-input><input id="cx-r" name="n" required inputmode="none"></canvas-input><button>Go</button></form>');
      const form = el.closest('form');
      let sent = false;
      form.addEventListener('submit', (e) => { e.preventDefault(); sent = true; });
      form.querySelector('button').click();
      await sleep(50);
      const msg = el.errorEl.textContent;
      if (sent || !el.state.shown || !msg) throw new Error(`sent ${sent}, shown ${el.state.shown}, message "${msg}"`);
      return `not sent; error line "${msg}"; aria-invalid ${el.input.getAttribute('aria-invalid') !== null}; focused ${document.activeElement === el.input}; aria-describedby points at the error line ${el.input.getAttribute('aria-describedby').includes(el.errorEl.id)}`;
    },
  },
  {
    name: 'An async check holds the form while it runs',
    expect: 'pass',
    why: 'validate() returns a promise that takes 200 ms. While it runs the input has the custom error "Checking…", so checkValidity() is false.',
    run: async () => {
      const el = await mount('<form><canvas-input><input name="code" value=""></canvas-input></form>');
      el.validate = (v) => new Promise((ok) => setTimeout(() => ok(v === 'SPRING' ? '' : 'Unknown code'), 200));
      el.input.value = 'SPRING';
      el.revalidate();
      await sleep(20);
      const during = [el.state.pending, el.input.validationMessage, el.closest('form').checkValidity()];
      await sleep(400);
      const after = [el.state.pending, el.input.validationMessage, el.closest('form').checkValidity()];
      if (!during[0] || during[2] || after[0] || !after[2]) throw new Error(JSON.stringify({ during, after }));
      return `while checking: pending, "${during[1]}", checkValidity() ${during[2]}; after: checkValidity() ${after[2]}`;
    },
  },
  {
    name: 'The page\'s CSS custom properties colour the drawing',
    expect: 'pass',
    why: '--ci-surface is set to green on the wrapper, then to blue followed by CanvasInput.restyle(). The field\'s fill is read from a copy of the canvas.',
    run: async () => {
      const el = await mount('<canvas-input style="--ci-surface: rgb(0, 200, 0)"><input value="" placeholder=""></canvas-input>');
      const scale = el.canvas.width / el.canvas.clientWidth;
      const f = relRect(el.parts.row, el);
      const at = () => { const img = copy(el.canvas); const x = Math.round((f.x + 12 + 6) * scale), y = Math.round((f.y + 12 + f.h / 2) * scale); return [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)]; };
      const green = at();
      el.style.setProperty('--ci-surface', 'rgb(0, 0, 220)');
      CanvasInput.restyle();
      await sleep(150);
      const blue = at();
      if (!(green[1] > 150 && green[2] < 60 && blue[2] > 150 && blue[1] < 60)) throw new Error(`${green} then ${blue}`);
      return `fill ${green.join(',')}, then ${blue.join(',')}`;
    },
  },
  {
    name: 'A hidden input can be drawn',
    expect: 'fail',
    why: 'An <input type="hidden"> has display: none, so it has no box and no picture. drawElementImage() on it, inside a drawable canvas.',
    run: async () => {
      const c = document.createElement('canvas');
      c.setAttribute('layoutsubtree', ''); c.setAttribute('content', 'drawable'); c.width = c.height = 40;
      c.innerHTML = '<input type="hidden" drawable value="a1b2c3">';
      testStage().append(c);
      const ctx = c.getContext('2d');
      await new Promise((r) => { c.addEventListener('paint', r, { once: true }); c.requestPaint?.(); setTimeout(r, 300); });
      ctx.drawElementImage(c.firstElementChild, 0, 0, 40, 40);
      return 'drawn';
    },
  },
  {
    name: 'The browser checks accept for a file given to the input',
    expect: 'fail',
    why: 'A plain input with accept="image/*" is given a text file through DataTransfer, as a drop does. Its validity is read, then the same for a <canvas-input>, which checks accept itself.',
    run: async () => {
      const dt = new DataTransfer(); dt.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
      const plain = document.createElement('input'); plain.type = 'file'; plain.accept = 'image/*'; plain.files = dt.files;
      const el = await mount('<canvas-input><input type="file" accept="image/*"></canvas-input>');
      el.input.files = dt.files; el.input.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(30);
      const note = `plain input: valid ${plain.validity.valid}; canvas-input: valid ${el.input.validity.valid}, "${el.input.validationMessage}"`;
      if (plain.validity.valid) throw new Error(note);
      return note;
    },
  },
  {
    name: 'Two ranges on one track: each thumb is its own input',
    expect: 'pass',
    why: 'The ranges have pointer-events: none and their thumbs pointer-events: auto. elementFromPoint() at each drawn thumb, and halfway between them.',
    run: async () => {
      const el = await mount('<canvas-input kind="range-pair"><input type="range" min="0" max="100" value="20" aria-label="Low"><input type="range" min="0" max="100" value="80" aria-label="High"></canvas-input>');
      const [lo, hi] = el.inputs;
      const b = lo.getBoundingClientRect(), y = b.top + b.height / 2, x = (p) => b.left + 14 + p * (b.width - 28);
      const name = (h) => h?.getAttribute?.('aria-label') || h?.localName;
      const at = [document.elementFromPoint(x(0.2), y), document.elementFromPoint(x(0.8), y), document.elementFromPoint(x(0.5), y)];
      if (at[0] !== lo || at[1] !== hi || at[2] === lo || at[2] === hi) throw new Error(at.map(name).join(', '));
      return `at 20: ${name(at[0])}; at 80: ${name(at[1])}; at 50: ${name(at[2])}`;
    },
  },
  {
    name: 'A one-time code keeps digits only and says when it is complete',
    expect: 'pass',
    why: 'Typing "12a34" then "56" into the drawn cells: the kind strips anything that is not a digit and fires complete at six.',
    run: async () => {
      const el = await mount('<canvas-input kind="otp"><input autocomplete="one-time-code" maxlength="6"></canvas-input>');
      let done = '';
      el.addEventListener('complete', (e) => { done = e.detail; });
      el.input.value = '12a34'; el.input.dispatchEvent(new Event('input', { bubbles: true }));
      const first = el.input.value;
      el.input.value += '56'; el.input.dispatchEvent(new Event('input', { bubbles: true }));
      if (first !== '1234' || done !== '123456') throw new Error(`${first}, complete "${done}"`);
      return `"12a34" became "${first}"; complete fired with ${done}`;
    },
  },
  {
    name: 'A form reset puts back the value and clears dirty and touched',
    expect: 'pass',
    why: 'A field is changed and loses focus, then form.reset().',
    run: async () => {
      const el = await mount('<form><canvas-input><input name="a" value="start"></canvas-input></form>');
      el.input.value = 'changed'; el.input.dispatchEvent(new Event('input', { bubbles: true }));
      el.input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      const before = { ...el.state };
      el.closest('form').reset();
      await sleep(30);
      if (!before.dirty || !before.touched || el.state.dirty || el.state.touched || el.input.value !== 'start') throw new Error(JSON.stringify({ before, after: el.state }));
      return `before: dirty ${before.dirty}, touched ${before.touched}; after: dirty ${el.state.dirty}, touched ${el.state.touched}, value "${el.input.value}"`;
    },
  },
  {
    name: 'An image input sends the point that was pressed',
    expect: 'pass',
    apart: true,
    why: 'A click at 30, 20 on an <input type="image"> in a form, read in the submit event with new FormData(form, submitter).',
    run: async () => {
      const el = await mount('<form><canvas-input><input type="image" name="t" alt="Plan" src="/input-types/plan.svg" width="320" height="150"></canvas-input></form>');
      const form = el.closest('form');
      for (let i = 0; i < 20 && !el.input.complete; i++) await sleep(50);
      const got = new Promise((ok) => form.addEventListener('submit', (e) => { e.preventDefault(); const d = new FormData(form, e.submitter); ok(`${d.get('t.x')}, ${d.get('t.y')}`); }, { once: true }));
      const b = el.input.getBoundingClientRect();
      el.input.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: b.left + 30, clientY: b.top + 20, detail: 1 }));
      const v = await Promise.race([got, sleep(500).then(() => 'no submit')]);
      if (v !== '30, 20') throw new Error(v);
      return `t.x, t.y = ${v}`;
    },
  },
  {
    name: 'A lost context shows the field as plain HTML',
    expect: 'pass',
    why: 'A contextlost event is dispatched on the wrapper\'s canvas. The layout should move out of the canvas, and the input should still be under its own point.',
    run: async () => {
      const el = await mount('<canvas-input><input id="cx-lost" value="still here"></canvas-input>');
      el.canvas.dispatchEvent(new Event('contextlost'));
      await sleep(30);
      const b = el.input.getBoundingClientRect();
      const hit = document.elementFromPoint(b.left + 10, b.top + b.height / 2);
      if (!el.plain || hit !== el.input || !b.height) throw new Error(`plain ${el.plain}, ${b.height} px tall, hit ${hit?.localName}`);
      return `plain; the input is ${Math.round(b.height)} px tall and is hit at its own point; canvas ${el.canvas.width} by ${el.canvas.height}`;
    },
  },
  {
    name: 'A mask groups a card number and a comma list becomes chips',
    expect: 'pass',
    why: 'data-mask="#### #### #### ####" with "4242x4242" typed, and kind="tags" with "a, b, c".',
    run: async () => {
      const el = await mount('<canvas-input><input data-mask="#### #### #### ####" autocomplete="cc-number"></canvas-input>');
      el.input.value = '4242x4242'; el.input.dispatchEvent(new Event('input', { bubbles: true }));
      const card = [el.input.value, el.input.validationMessage];
      const t = await mount('<canvas-input kind="tags"><input value="a, b, c"></canvas-input>');
      const chips = t.shadowRoot.querySelectorAll('.chips button').length;
      if (card[0] !== '4242 4242' || !card[1] || chips !== 2) throw new Error(`${card}, ${chips} chips`);
      return `"4242x4242" became "${card[0]}", invalid with "${card[1]}"; "a, b, c" gave ${chips} chips and c still being typed`;
    },
  },
]);
