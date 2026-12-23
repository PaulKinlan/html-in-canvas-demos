// puzzles.js: the logic puzzles in a level. A level's HTML can't carry script (the builder removes it), so a
// puzzle is a form with a class that this file knows, and the behaviour comes from here. Each one works by
// listening to its own inputs, so it runs the same in the canvas and in the text view: the nodes are the same.
// An unsolved puzzle keeps a custom validity message on its first input, so a puzzle with action="#room"
// is a barred door like any other form, and the browser's own validation says it isn't solved yet.

// #region lights
/**
 * <form class="puzzle-lights"> with a square number of checkboxes: ticking one also flips the ones above,
 * below and beside it. Light them all. An <output hidden> in the form is shown when it's solved.
 */
function lights(form) {
  const boxes = [...form.querySelectorAll('input[type=checkbox]')];
  const n = Math.round(Math.sqrt(boxes.length));
  if (n * n !== boxes.length || n < 2) return;
  const out = form.querySelector('output');
  const check = () => {
    const solved = boxes.every((b) => b.checked);
    boxes[0].setCustomValidity(solved ? '' : 'Light every lamp first.');
    if (out) out.hidden = !solved;
    form.classList.toggle('solved', solved);
    return solved;
  };
  form.addEventListener('change', (e) => {
    const i = boxes.indexOf(e.target);
    if (i < 0) return;
    const r = Math.floor(i / n), c = i % n;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) boxes[rr * n + cc].checked = !boxes[rr * n + cc].checked;
    }
    if (check()) form.dispatchEvent(new CustomEvent('solved', { bubbles: true }));
  });
  // A reset button puts the lamps back as the HTML had them.
  form.addEventListener('reset', () => setTimeout(check));
  check();
}
// #endregion lights

// #region cipher
/**
 * <form class="puzzle-cipher">: a <code> holding letters shifted round the alphabet, a range input and an
 * <output>. The output shows the letters shifted back by the range's value, so one setting reads as a word.
 */
function cipher(form) {
  const code = form.querySelector('code'), range = form.querySelector('input[type=range]'), out = form.querySelector('output');
  if (!code || !range || !out) return;
  const text = code.textContent;
  const shift = (k) => text.replace(/[A-Z]/gi, (ch) => {
    const a = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - a - k) % 26 + 26) % 26 + a);
  });
  const show = () => { out.value = shift(range.valueAsNumber || 0); };
  range.addEventListener('input', show);
  show();
}
// #endregion cipher

// #region lamp
/**
 * <form class="puzzle-lamp">: the end of a level. Sending it shows its <output hidden>, puts its controls
 * away and says it's solved, and the game turns the lights up.
 */
function lamp(form) {
  form.addEventListener('submit', () => {
    const out = form.querySelector('output');
    if (out) out.hidden = false;
    for (const b of form.querySelectorAll('button')) b.disabled = true;
    form.classList.add('solved');
    form.dispatchEvent(new CustomEvent('solved', { bubbles: true, detail: 'lit' }));
  });
}
// #endregion lamp

const KINDS = { 'puzzle-lights': lights, 'puzzle-cipher': cipher, 'puzzle-lamp': lamp };

/** Wire up every puzzle under a root. Safe to call again: each form is wired once. */
export function puzzles(root) {
  for (const [cls, fn] of Object.entries(KINDS)) {
    for (const form of root.querySelectorAll(`form.${cls}`)) {
      if (form.dataset.wired) continue;
      form.dataset.wired = '1';
      fn(form);
    }
  }
}

/** For the live checks: solve a lights puzzle by brute force over the 2^n presses. Returns the presses. */
export function solveLights(states) {
  const n = Math.round(Math.sqrt(states.length));
  for (let m = 0; m < 1 << states.length; m++) {
    const s = states.slice();
    for (let i = 0; i < s.length; i++) if (m & (1 << i)) {
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < n && cc >= 0 && cc < n) s[rr * n + cc] = !s[rr * n + cc]; }
    }
    if (s.every(Boolean)) return [...Array(states.length).keys()].filter((i) => m & (1 << i));
  }
  return null;
}
