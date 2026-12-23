// caret-box.js: where the caret is in an editable heading, for a page that draws its own.
//
//   caretBox(canvas, words)      // [x, y, height] in CSS pixels of the canvas, or [0, 0, 0] when there's no caret to draw
// Give the heading `caret-color: transparent`, or the browser's own caret counts as ink in the picture.
export function caretBox(canvas, words) {
  if (document.activeElement !== words) return [0, 0, 0]; const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return [0, 0, 0];
  const b = s.getRangeAt(0).getClientRects()[0], c = canvas.getBoundingClientRect(), style = getComputedStyle(words), size = parseFloat(style.fontSize);
  // An empty line has no rectangle, so guess that it's at the start of the heading.
  if (!b) { const r = words.getBoundingClientRect(), x = style.textAlign === 'center' ? r.width / 2 : 2; return [r.left - c.left + x, r.top - c.top + size * 0.15, size * 0.85]; }
  return [b.left - c.left, b.top - c.top + b.height * 0.12, b.height * 0.76];
}
