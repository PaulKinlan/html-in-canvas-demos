// drag-draws.js: lets a finger draw in any direction on a canvas that would otherwise scroll the page.
//
//   dragDraws(canvas);                                // everywhere but the words and the controls
//   dragDraws(canvas, (target) => target === glass);  // or say where
//
// `touch-action: none` on the canvas would do it, but it applies to everything inside as well, and then
// nobody can scroll past the canvas with a finger on it. So the canvas keeps `touch-action: pan-y`, and
// this cancels the scroll only when the finger went down somewhere that draws. A tap still works, and so
// does a pinch. Once a scroll is cancelled the browser keeps sending pointermove and sends no pointercancel.
const HOLDS = 'h1, h2, p, a, label, button, input, select, textarea, [contenteditable]';

// #region drag-draws
export function dragDraws(canvas, draws = (target) => !target.closest(HOLDS)) {
  canvas.addEventListener('touchmove', (e) => {
    if (e.cancelable && e.touches.length === 1 && draws(e.target)) e.preventDefault();
  }, { passive: false });
}
// #endregion drag-draws
