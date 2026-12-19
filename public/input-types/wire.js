// The script every page in /input-types/ shares: the brand menu, the "Draw in a canvas" tick box, and the
// few examples that need a line of script (select all, a pretend server, limits that depend on today).
// Each part looks for its elements first, so a page with only some of the examples runs only those parts.
import { CanvasInput } from '/lib/canvas-input.js';

const $ = (id) => document.getElementById(id);

// #region brand
const root = $('brandRoot');
$('brand')?.addEventListener('change', (e) => {
  root.className = `brand-${e.target.value}`;
  CanvasInput.restyle(root);
});
$('drawn')?.addEventListener('change', (e) => {
  for (const el of document.querySelectorAll('#brandRoot canvas-input')) {
    if (CanvasInput.supported) el.setPlain(!e.target.checked);
  }
});
// #endregion brand

// #region wire
// "Everything" is checked, unchecked or indeterminate from the three extras.
const all = $('cb-all'), extras = [...document.querySelectorAll('input[name=extra]')];
if (all) {
  const syncAll = () => {
    const n = extras.filter((el) => el.checked).length;
    all.checked = n === extras.length; all.indeterminate = n > 0 && n < extras.length;
  };
  all.addEventListener('change', () => { for (const el of extras) el.checked = all.checked; syncAll(); all.closest('canvas-input').animate(400); });
  for (const el of extras) el.addEventListener('change', syncAll);
  syncAll();
}

// A promo code checked by a pretend server: an async validate() that takes a second.
if ($('promo')) $('promo').validate = (value) => !value ? '' : new Promise((ok) => setTimeout(() => ok(value.trim().toUpperCase() === 'SPRING' ? '' : `${value} isn't a code we know.`), 1000));

// The booking form is sent for pretend: busy for two seconds, then marked sent.
const form = $('booking');
if (form) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const point = e.submitter?.type === 'image' ? ` at x ${new FormData(form, e.submitter).get('table.x')}, y ${new FormData(form, e.submitter).get('table.y')}` : '';
    if (e.submitter?.type === 'image') $('tableOut').textContent = `Submitted by the plan${point}.`;
    form.ariaBusy = 'true'; delete form.dataset.sent;
    setTimeout(() => { form.ariaBusy = 'false'; form.dataset.sent = ''; }, 2000);
  });
  form.addEventListener('reset', () => { delete form.dataset.sent; form.ariaBusy = 'false'; });
  form.addEventListener('input', () => { delete form.dataset.sent; });
  $('bk-copy')?.addEventListener('click', () => {
    const d = new FormData(form);
    $('copyOut').textContent = [...d].filter(([, v]) => typeof v === 'string').map(([k, v]) => `${k}: ${v || '(empty)'}`).join(', ');
  });
}

// A username checked by a pretend server.
if ($('userCheck')) $('userCheck').validate = (value) => !value ? '' : new Promise((ok) => setTimeout(() => ok(['ada', 'grace'].includes(value.toLowerCase()) ? `${value} is taken.` : ''), 800));

// Limits the HTML can't hold because they depend on today's date.
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
if ($('mx-dob')) $('mx-dob').max = day(0);
if ($('mx-deliver')) Object.assign($('mx-deliver'), { min: day(0), max: day(14) });
if ($('dt-in')) $('dt-in').min = day(0);
for (const el of document.querySelectorAll('[data-min-today]')) el.min = day(0);
for (const el of document.querySelectorAll('[data-max-today]')) el.max = day(0);
// #endregion wire

// #region filter
// A search field that filters a list. The count goes in the wrapper's label row.
const box = $('filterBox');
if (box) {
  const items = [...$('filterList').children];
  const filter = () => {
    const q = $('mx-filter').value.trim().toLowerCase();
    let n = 0;
    for (const li of items) { li.hidden = !li.textContent.toLowerCase().includes(q); if (!li.hidden) n++; }
    box.parts.aux.textContent = `${n} of ${items.length}`;
  };
  $('mx-filter').addEventListener('input', filter);
  customElements.whenDefined('canvas-input').then(() => setTimeout(filter));
}
// #endregion filter

// Examples that are forms of their own don't navigate: they say what would have been sent.
for (const f of document.querySelectorAll('form[data-pretend]')) {
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const out = f.querySelector('output.sent');
    if (out) out.textContent = 'Would send: ' + [...new FormData(f, e.submitter)].map(([k, v]) => `${k}=${typeof v === 'string' ? v : v.name}`).join(' & ');
  });
}
