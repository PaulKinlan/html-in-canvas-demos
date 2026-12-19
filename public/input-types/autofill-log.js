// A table under a form that says what the browser did with each field: the autocomplete value the browser
// parsed, whether the field is marked :autofill, how the last change arrived, and the value with the
// private parts masked. It reads the real inputs and nothing else, so it reports the same on a page with
// no canvas at all.
//
//   fillLog(form, tableBody, sentOutput)

const PRIVATE = /password|cc-number|cc-csc|one-time-code/;

// #region log
function mask(el) {
  const v = el.type === 'checkbox' ? (el.checked ? 'checked' : 'not checked') : el.value;
  if (!v) return '';
  const token = el.autocomplete || '';
  if (el.type === 'password' || /password|cc-csc/.test(token)) return `${'•'.repeat(Math.min(v.length, 12))} (${v.length} characters)`;
  if (/cc-number/.test(token)) return `•••• ${v.replace(/\s/g, '').slice(-4)}`;
  return v;
}
const filled = (el) => { try { return el.matches(':autofill'); } catch { return false; } };

export function fillLog(form, body, sent) {
  const fields = [...form.elements].filter((el) => el.name && !/^(submit|reset|button|image|fieldset|hidden)$/.test(el.type) && !el.closest('[part], .part') && !/-country$/.test(el.name));
  const how = new Map();
  let reported = false;
  // inputType is "insertText" for a key press and "insertFromPaste" for a paste. A fill by the browser
  // fires input with no inputType in Chromium, or "insertReplacementText".
  form.addEventListener('input', (e) => {
    const t = e.inputType;
    how.set(e.target, !e.isTrusted ? 'script' : t === 'insertFromPaste' ? 'pasted' : !t || t === 'insertReplacementText' ? 'filled' : 'typed');
    render();
  });
  form.addEventListener('reset', () => { how.clear(); setTimeout(render); });
  let last = '';
  function render() {
    const rows = fields.map((el) => {
      const label = el.labels?.[0]?.textContent.trim() || el.getAttribute('aria-label') || el.name;
      const mark = filled(el);
      // el.autocomplete is what the browser understood: an attribute it can't parse reads back as "".
      const token = el.autocomplete || (el.hasAttribute('autocomplete') ? `not understood: ${el.getAttribute('autocomplete')}` : 'none');
      return [label, token, mark ? 'yes' : 'no', how.get(el) || '', mask(el)];
    });
    const text = JSON.stringify(rows);
    if (text === last) return;
    last = text;
    body.replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      r.forEach((c, i) => { const td = document.createElement('td'); td.textContent = c; if (i === 1) td.innerHTML = `<code>${td.innerHTML}</code>`; if (i === 2 && c === 'yes') td.className = 'yes'; tr.append(td); });
      return tr;
    }));
    // One line for `npm run reports`, the first time the browser fills this form: names and marks, no values.
    const n = rows.filter((r) => r[2] === 'yes').length;
    if (n && !reported) {
      reported = true;
      window.__gfx?.report?.('autofill', `${form.id || 'form'}: ${n} of ${rows.length} fields marked :autofill`, { fields: rows.map((r) => `${r[1]}=${r[2]}`).join(' ') });
    }
  }
  // A suggestion that is only being previewed marks the field with no event, so the table also looks
  // twice a second while the page is on screen.
  setInterval(() => { if (!document.hidden) render(); }, 500);
  render();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!sent) return;
    const d = new FormData(form, e.submitter);
    sent.textContent = 'Would send: ' + [...d].map(([k, v]) => {
      const el = form.elements[k];
      const one = el instanceof RadioNodeList ? el[0] : el;
      const secret = one && (one.type === 'password' || PRIVATE.test(one.autocomplete || ''));
      return `${k}=${secret ? '•••' : typeof v === 'string' ? v : v.name}`;
    }).join(' & ');
  });
  return { render, fields };
}
// #endregion log
