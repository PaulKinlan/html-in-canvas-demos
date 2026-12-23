// ink-outline.js: finds the separate shapes in a grid of ink, and the lines round them, in plain script.
//
//   const { labels, sizes, loops } = outlines(grid, w, h);      // grid: 1 for ink and 0 for none, a row at a time
// `labels` has a number for each cell, 0 for no ink. `loops` is a list of { label, points: [[x, y], …], length }, one for the
// outside of each shape and one for each hole in it. The points are smoothed and about one cell apart.

// #region outline
export function outlines(grid, w, h) {
  const labels = new Uint8Array(w * h), sizes = [0], stack = [], next = new Map(), loops = [], at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && grid[y * w + x] ? 1 : 0;
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || labels[i] || sizes.length > 250) continue; const n = sizes.length; sizes.push(0); stack.push(i); labels[i] = n;
    while (stack.length) { const c = stack.pop(), x = c % w; sizes[n]++; for (const [o, ok] of [[c - 1, x > 0], [c + 1, x < w - 1], [c - w, c >= w], [c + w, c < w * (h - 1)]]) if (ok && grid[o] && !labels[o]) { labels[o] = n; stack.push(o); } }
  }
  // Every side of a cell with ink on one side of it and none on the other is a step of an outline. The ink's always on the right.
  const key = (x, y) => y * (w + 1) + x, add = (x0, y0, x1, y1, label) => { const k = key(x0, y0); (next.get(k) ?? next.set(k, []).get(k)).push([x1, y1, label]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!at(x, y)) continue; const l = labels[y * w + x]; if (!at(x, y - 1)) add(x, y, x + 1, y, l); if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1, l); if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1, l); if (!at(x - 1, y)) add(x, y + 1, x, y, l); }
  for (const [start, first] of next) while (first.length) {
    let k = start; const raw = [], label = first.at(-1)[2]; while (next.get(k)?.length) { const list = next.get(k), i = list.findLastIndex((s) => s[2] === label); if (i < 0) break; const [x, y] = list.splice(i, 1)[0]; raw.push([x, y]); k = key(x, y); if (k === start) break; }
    if (raw.length < 12) continue; const n = raw.length, points = raw.map((_, i) => { let x = 0, y = 0; for (let j = -3; j <= 3; j++) { const p = raw[(i + j + n) % n]; x += p[0]; y += p[1]; } return [x / 7, y / 7]; }); points.push(points[0]);
    let length = 0; for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); loops.push({ label, points, length });
  }
  return { labels, sizes, loops };
}
// #endregion outline
