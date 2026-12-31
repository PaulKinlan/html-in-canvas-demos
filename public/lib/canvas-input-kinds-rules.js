// canvas-input-kinds-rules.js: two controls whose point is a rule that HTML has no attribute for.
//
//   some    checkboxes   "at least two, at most three" of a group, as a validity rule on the group
//   files   type=file    a list of chosen files where one can be taken back out, and choosing again adds
//
// The inputs are what the form submits, what the labels name and what validation checks.

import { alpha, pill } from './canvas-input-draw.js';
import { kinds as choice } from './canvas-input-kinds-choice.js';
import { kinds as pro } from './canvas-input-kinds-pro.js';

const fire = (el, ...types) => { for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true })); };

// #region some
// `required` on a checkbox means that one box, and there's no attribute for "at least one of these".
// Here data-min and data-max on the wrapper say how many of the group must be ticked. Under the
// minimum the first checkbox is given a validity message, so the form won't submit and the browser's
// own :invalid, checkValidity() and reportValidity() all agree. At the maximum a tick on one more is
// cancelled in its click event, so no input or change event is sent for a tick that didn't happen.
// The chips are the ones from kind="chips".
const some = {
  ...pro.chips,
  css: pro.chips.css.replaceAll('kind-now=chips', 'kind-now=some'),
  build(api) {
    const { host } = api;
    const boxes = api.inputs.filter((el) => el.type === 'checkbox');
    const min = Number(host.dataset.min) || 1, max = Number(host.dataset.max) || boxes.length;
    const count = () => boxes.filter((el) => el.checked).length;
    const sync = () => {
      const n = count();
      api.state.full = n >= max && max < boxes.length;
      api.parts.aux.textContent = max < boxes.length ? `${n} of ${max}` : `${n} chosen`;
      api.setMessage(n >= min ? '' : min === 1 ? 'Choose at least one.' : `Choose at least ${min}. ${n === 0 ? 'None are' : n === 1 ? 'One is' : `${n} are`} chosen.`);
    };
    api.on(host, 'click', (e) => {
      if (e.target.type !== 'checkbox' || !e.target.checked || count() <= max) return;
      e.preventDefault();   // the browser takes the tick back
      api.state.refused = performance.now(); api.animate(500);
    });
    api.on(host, 'change', sync);
    api.reset = () => queueMicrotask(sync);
    sync();
  },
  reset(api) { api.reset?.(); },
  // When the group is full the chips that are off are drawn fainter. They aren't disabled: a disabled
  // checkbox can't be focused, and a person has to be able to reach one to find out why it won't tick.
  over(api, g) {
    if (!api.state.full) return;
    const { ctx, brand } = g;
    const shake = g.now - (api.state.refused || 0) < 400;
    if (shake) g.again();
    for (const el of api.inputs) {
      if (el.type !== 'checkbox' || el.checked) continue;
      const r = g.rect(el.closest('label')); if (!r || !r.w) continue;
      ctx.fillStyle = alpha(brand.surface, shake ? 0.35 : 0.6); pill(ctx, { x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 }); ctx.fill();
    }
  },
};
// #endregion some

// #region files
// A file input with `multiple` forgets the first choice when a person chooses again, and has no way to
// take one file out. Script can't edit `files`, but it can replace it with the list from a
// DataTransfer. So this kind keeps its own list: a new choice is added to it, a Remove button beside
// each file takes that one out, and after each the list is written back to the input. The form still
// submits the input. The drop zone and thumbnails are the ones from the plain file kind.
const same = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
const files = {
  ...choice.file,
  css: choice.file.css.replaceAll('kind-now=file', 'kind-now=files'),
  build(api) {
    const { input, parts, make } = api;
    input.multiple = true;
    choice.file.build(api);
    const drawList = api.reset;
    const most = Number(input.dataset.maxFiles) || 0;
    let kept = [...input.files], mine = false;
    // #region files-write
    const write = (list, focusAt = -1) => {
      const dt = new DataTransfer();
      for (const f of list) dt.items.add(f);
      kept = list; mine = true;
      input.files = dt.files;
      fire(input, 'input', 'change');
      mine = false;
      if (focusAt >= 0) (parts.below.querySelectorAll('button')[Math.min(focusAt, list.length - 1)] || input).focus({ preventScroll: true });
    };
    // #endregion files-write
    const buttons = () => {
      [...parts.below.querySelectorAll('figure.file')].forEach((fig, i) => {
        const f = kept[i]; if (!f) return;
        make('button', { text: 'Remove', 'aria-label': `Remove ${f.name}`, style: 'min-height:30px;padding:0 8px;font-size:12px;justify-self:start', onclick: (e) => write(kept.filter((_, j) => j !== i), e.isTrusted ? i : -1) }, fig);
      });
      const text = parts.field.querySelector('.zone');
      if (text) text.textContent = kept.length ? 'Drop or tap to add more' : 'Drop files here or tap to choose';
    };
    api.on(input, 'change', () => {
      if (mine) { buttons(); return; }
      // The person chose or dropped files: the input now holds only those. Put the earlier ones back in front.
      const added = [...input.files].filter((f) => !kept.some((k) => same(k, f)));
      let list = [...kept, ...added], over = 0;
      if (most && list.length > most) { over = list.length - most; list = list.slice(0, most); }
      write(list);
      // Said beside the label, not as an error: the input is valid with the files it kept.
      if (over) parts.aux.textContent = `${most} at most. ${over === 1 ? 'One was' : `${over} were`} left out.`;
    });
    api.reset = () => { kept = []; drawList(); buttons(); };
    buttons();
  },
};
// #endregion files

export const kinds = { some, files };
