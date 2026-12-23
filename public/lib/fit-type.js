// fit-type.js: makes the type in an editable element smaller when there's too much of it for its space.
//
//   const fits = fitType(heading, { most: 128, least: 44, room: (px) => 300 });
//
// `most` and `least` are font sizes in CSS pixels, and `room` says how tall the words may be at a size. A long
// word makes the type smaller before it's broken in two. It runs again when somebody types or the width changes,
// and `short(true)` is called when the words are still too long at the smallest size.

// #region fit-type
export function fitType(el, { most, least, room, short = () => {} }) {
  let width = 0;
  const fit = () => {
    const s = el.style; let px = most, over = true;
    Object.assign(s, { height: 'auto', minHeight: '0', maxHeight: 'none', overflowWrap: 'normal' });
    for (; ; px = Math.max(least, px - 4)) {
      s.fontSize = `${px}px`; over = el.offsetHeight > room(px) || el.scrollWidth > el.clientWidth + 1;
      if (!over || px === least) break;
    }
    if (over) { s.overflowWrap = 'anywhere'; over = el.offsetHeight > room(px); }
    s.height = s.minHeight = s.maxHeight = ''; width = el.clientWidth; short(over); return !over;
  };
  el.addEventListener('input', fit); addEventListener('resize', () => { if (el.clientWidth !== width) fit(); });
  fit(); return fit;
}
// #endregion fit-type
