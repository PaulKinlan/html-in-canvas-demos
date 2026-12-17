import { start, $, amount, status, assert } from '/lib/type-lab.js';

// #region effect
let pattern, lastX, lastY;
function chart({ w, h }, cells) {
  const crosses = [];
  cells.forEach((value, i) => {
    if (value) crosses.push(`<path d="M${i % w * 10 + 1} ${Math.floor(i / w) * 10 + 1}l8 8m0 -8l-8 8"/>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w * 10} ${h * 10}">
    <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
      <rect width="10" height="10" fill="white" stroke="#bbb"/>
    </pattern>
    <rect width="100%" height="100%" fill="url(#grid)"/>
    <g stroke="#241734" stroke-width="2">${crosses.join('')}</g>
  </svg>`;
}

function draw(ctx, { size, w, h }) {
  ctx.fillStyle = '#351827';
  ctx.fillRect(0, 0, 800, 400);
  ctx.save();
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  const thread = (x, y, dx, dy, colour, width) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  };
  for (let x = 0; x <= w; x++) thread(x, 0, 0, h, '#ffffff16', .12);
  for (let y = 0; y <= h; y++) thread(0, y, w, 0, '#ffffff16', .12);
  let count = 0;
  pattern.forEach((value, i) => {
    if (!value) return;
    count++;
    const x = i % w, y = Math.floor(i / w);
    const hue = 325 + 85 * x / w;
    thread(x + .1, y + .1, .8, .8, 'hsl(' + hue + ' 74% 56%)', .32);
    thread(x + .1, y + .99, .8, -.8, '#180815', .38);
    thread(x + .1, y + .9, .8, -.8, 'hsl(' + hue + ' 98% 76%)', .32);
    thread(x + .13, y + .8, .67, -.67, '#fff6da', .09);
  });
  ctx.restore();
  status(count + ' stitches   /   ' + w + ' × ' + h + ' grid');
}
// #endregion

start({
  size: amount, draw,
  change(grid, redraw) {
    const restore = () => { pattern = grid.cells.slice(); };
    restore();
    $('#undo').onclick = () => { restore(); redraw(); };
  },
  point(x, y, { size, w, h }, redraw, first) {
    // Fill the gap between pointer events when a swipe crosses several cells.
    if (first) { lastX = x; lastY = y; }
    const dx = x - lastX, dy = y - lastY;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 2 / size));
    for (let i = 1; i <= steps; i++) {
      const u = Math.floor((lastX + dx * i / steps) / size);
      const v = Math.floor((lastY + dy * i / steps) / size);
      if (u >= 0 && u < w && v >= 0 && v < h) pattern[v * w + u] = 0;
    }
    lastX = x;
    lastY = y;
    redraw();
  },
  action(grid) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([chart(grid, pattern)], { type: 'image/svg+xml' }));
    link.download = 'stitches.svg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  },
  testName: 'Unpicking one stitch removes one printed cross',
  test(grid) {
    const cells = grid.cells.slice();
    const before = cells.reduce((a, b) => a + b);
    cells[cells.indexOf(1)] = 0;
    const svg = new DOMParser().parseFromString(chart(grid, cells), 'image/svg+xml');
    const count = svg.querySelectorAll('path').length;
    assert(count === before - 1, 'Wrong cross count');
    return count + ' crosses';
  }
});
