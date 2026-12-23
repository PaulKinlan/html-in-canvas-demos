// puzzle.js: the escape room's rules, written only with form features. It
// knows nothing about the canvas, so the same code runs the 3D room, the plain
// view and the copies the live checks make.
//
//   const game = wirePuzzle(form, { onInvalid(control, message), onEscape(ms), onChange(step), cancelInvalid });
//
// With cancelInvalid the browser neither focuses the first invalid control nor
// shows its message bubble, and onInvalid() has to do both.
//
// The order of the controls in the document is the order of the puzzles, so the
// browser's own "first invalid control" is the hint.
import './sign-note.js';

export const DIAL_ANSWER = 40;
export const CODE_ANSWER = '4719';

export const MESSAGES = {
  torch: 'Take the UV torch from the desk drawer.',
  dial: 'The safe is still shut. The dial is on the wrong number.',
  codeShort: 'Type the four-digit code on the keypad.',
  codeWrong: 'That code is wrong.',
};

export function wirePuzzle(form, { onInvalid = () => {}, onEscape = () => {}, onChange = () => {}, cancelInvalid = false } = {}) {
  const $ = (sel) => form.querySelector(sel);
  const drawer = $('#drawer'), torch = $('#torch'), dial = $('#dial'), dialOut = $('#dial-out');
  const safe = $('#safe'), code = $('#code'), keypad = $('#keypad'), note = $('sign-note'), door = $('#door');
  const doorSays = $('#door-says');
  let started = 0, reported = false, escaped = false;
  const start = () => { if (!started) started = performance.now(); };

  // #region validity
  const checkTorch = () => torch.setCustomValidity(torch.checked ? '' : MESSAGES.torch);

  const checkDial = () => {
    dialOut.value = String(dial.value).padStart(2, '0');
    if (!('safeOpen' in form.dataset) && Number(dial.value) === DIAL_ANSWER) {
      // The safe stays open once it has opened, as a real one would.
      form.dataset.safeOpen = '';
      safe.dataset.open = '';
      onChange('safe');
    }
    dial.setCustomValidity('safeOpen' in form.dataset ? '' : MESSAGES.dial);
  };

  const checkCode = () => {
    const digits = code.value.replace(/\D/g, '').slice(0, 4);
    if (digits !== code.value) code.value = digits;
    let state = '', message = '';
    if (digits.length < 4) message = MESSAGES.codeShort;
    else if (digits !== CODE_ANSWER) { message = MESSAGES.codeWrong; state = 'wrong'; }
    else state = 'right';
    code.setCustomValidity(message);
    if (state) keypad.dataset.state = state; else delete keypad.dataset.state;
    if (state === 'right') onChange('code');
  };
  // #endregion validity

  torch.addEventListener('change', () => { start(); checkTorch(); if (torch.checked) onChange('torch'); });
  dial.addEventListener('input', () => { start(); checkDial(); });
  code.addEventListener('input', () => { start(); checkCode(); });
  note.addEventListener('input', () => { start(); if (note.value) onChange('note'); });
  drawer.addEventListener('toggle', () => { start(); if (drawer.open) onChange('drawer'); });

  // The keypad's buttons type into the code field, as a phone's keypad would.
  keypad.addEventListener('click', (e) => {
    const key = e.target.closest('button[data-key]')?.dataset.key;
    if (!key) return;
    start();
    if (key === 'clear') code.value = '';
    else if (key === 'back') code.value = code.value.slice(0, -1);
    else if (keypad.dataset.state === 'wrong') code.value = key;
    else if (code.value.length < 4) code.value += key;
    code.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // #region invalid-walk
  // The browser fires `invalid` on every invalid control, in document order,
  // then focuses the first one. Only the first one is the hint.
  form.addEventListener('invalid', (e) => {
    // Cancelling every invalid event stops the browser focusing the control and
    // scrolling the page to it; onInvalid() decides how to bring it into view.
    if (cancelInvalid) e.preventDefault();
    if (reported) return;
    reported = true;
    // Microtasks run between the browser's invalid events, so wait a task.
    setTimeout(() => (reported = false));
    const control = e.target;
    // A control inside a closed <details> isn't rendered, so the browser can't
    // focus it. Open the drawer while the event is still being dispatched.
    if (control === torch && !drawer.open) drawer.open = true;
    doorSays.textContent = "It won't open.";
    onInvalid(control, control.validationMessage);
  }, true);
  // #endregion invalid-walk

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (escaped) return;
    escaped = true;
    const ms = started ? performance.now() - started : 0;
    form.dataset.escaped = '';
    doorSays.textContent = 'The door is open.';
    door.textContent = 'Door open';
    onEscape(ms);
  });

  form.addEventListener('reset', () => {
    // Reset puts the values back first; the rules run after it.
    setTimeout(() => {
      delete form.dataset.safeOpen;
      delete form.dataset.escaped;
      delete safe.dataset.open;
      drawer.open = false;
      escaped = false;
      started = 0;
      doorSays.textContent = '';
      door.textContent = 'Open the door';
      checkAll();
      onChange('reset');
    });
  });

  const checkAll = () => { checkTorch(); checkDial(); checkCode(); };
  checkAll();

  return {
    get started() { return started; },
    get escaped() { return escaped; },
    /** The first control that isn't right yet, the one the browser would pick. */
    next() { return [...form.elements].find((el) => el.willValidate && el.validity && !el.validity.valid) ?? null; },
    done() {
      return {
        drawer: drawer.open, torch: torch.checked, safe: 'safeOpen' in form.dataset,
        code: code.validity.valid, note: !!note.value, door: escaped,
      };
    },
  };
}
