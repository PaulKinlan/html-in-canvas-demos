import { start, status, amount, assert } from '/lib/type-lab.js';

// #region effect
let cx = 32, cy = 23;
const radius = 8;
function solve({ w, h, cells }, vx = cx, vy = cy) {
  const field = new Float32Array(w * h);
  const wall = cells.slice();
  for (let i = 0; i < field.length; i++) {
    const y = Math.floor(i / w);
    field[i] = cells[i] ? h / 2 : y;
    if ((i % w - vx) ** 2 + (y - vy) ** 2 <= radius ** 2) {
      wall[i] = 1;
      field[i] = vy;
    }
  }
  // Successive over-relaxation spreads the boundary values across the grid.
  for (let pass = 0; pass < 55; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let i = y * w + 1; i < (y + 1) * w - 1; i++) {
        if (wall[i]) continue;
        const mean = (field[i - 1] + field[i + 1] + field[i - w] + field[i + w]) / 4;
        field[i] += 1.83 * (mean - field[i]);
      }
    }
  }
  return field;
}

function draw(ctx, grid) {
  const { w, h, copy } = grid;
  const f = solve(grid);
  ctx.fillStyle = '#092237';
  ctx.fillRect(0, 0, 800, 400);
  ctx.lineWidth = 1.7;
  for (let t = 1.5; t < h; t += amount()) {
    ctx.beginPath();
    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const i = y * w + x;
        const a = f[i], b = f[i + 1], c = f[i + w + 1], d = f[i + w];
        let first = true;
        function edge(u, v) {
          if (first) ctx.moveTo(u * 4 + 2, v * 4 + 2);
          else ctx.lineTo(u * 4 + 2, v * 4 + 2);
          first = !first;
        }
        if ((a < t) !== (b < t)) edge(x + (t - a) / (b - a), y);
        if ((b < t) !== (c < t)) edge(x + 1, y + (t - b) / (c - b));
        if ((d < t) !== (c < t)) edge(x + (t - d) / (c - d), y + 1);
        if ((a < t) !== (d < t)) edge(x, y + (t - a) / (d - a));
      }
    }
    ctx.strokeStyle = 'hsl(' + (165 + t * .65) + ' 85% 66%)';
    ctx.stroke();
  }
  ctx.drawImage(copy, 0, 0);
  ctx.fillStyle = '#ff784e';
  ctx.beginPath();
  ctx.arc(cx * 4 + 2, cy * 4 + 2, 34, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = '#092237';
  ctx.font = 'bold 36px system-ui';
  ctx.fillText('↔', cx * 4 - 13, cy * 4 + 13);
  status('Vane  ' + cx + ', ' + cy + '   /   Spacing  ' + amount());
}
// #endregion

start({
  size: () => 4, change() {}, draw,
  point(x, y, grid, redraw) {
    cx = Math.max(10, Math.min(189, Math.round(x / 4)));
    cy = Math.max(10, Math.min(89, Math.round(y / 4)));
    redraw();
  },
  action(grid, redraw) { cx = 100; cy = 16; redraw(); },
  testName: 'The field bends beside a stroke',
  test(grid) {
    const f = solve(grid, 14, 12);
    const i = grid.cells.indexOf(1);
    const shift = f[i - grid.w] - (Math.floor(i / grid.w) - 1);
    assert(f[i] === grid.h / 2 && shift > 1, 'No deflection');
    return shift.toFixed(1) + ' cells above the stroke';
  }
});
