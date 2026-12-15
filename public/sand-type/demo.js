import { start, amount, status, assert } from '/lib/type-lab.js';

// #region effect
let grains, frame, stream, colour = 1;
const colours = ['', '#ff696c', '#ffa63c', '#ffe794', '#fe91ca', '#ba9bff'];
function step({ w, h, cells }, sand) {
  let moved = false;
  for (let i = w * (h - 1) - 1; i >= 0; i--) {
    if (!sand[i]) continue;
    const side = Math.random() < .5 ? 1 : -1;
    for (const dx of [0, side, -side]) {
      const x = i % w + dx, j = i + w + dx;
      if (x < 0 || x >= w || sand[j] || cells[j]) continue;
      sand[j] = sand[i];
      sand[i] = 0;
      moved = true;
      break;
    }
  }
  return moved;
}

function settle(grid, redraw) {
  cancelAnimationFrame(frame);
  function tick() {
    const moving = step(grid, grains) && step(grid, grains);
    redraw();
    if (moving) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}

function pour(x, y, grid, redraw) {
  const r = amount();
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const u = Math.floor(x / 4) + dx, v = Math.floor(y / 4) + dy;
      if (u < 0 || u >= grid.w || v < 0 || v >= grid.h || dx * dx + dy * dy > r * r) continue;
      const i = v * grid.w + u;
      if (!grid.cells[i] && !grains[i]) grains[i] = colour;
    }
  }
  colour = colour % 5 + 1;
  settle(grid, redraw);
}
// #endregion

start({
  size: () => 4,
  point(x, y, grid, redraw) {
    clearInterval(stream);
    pour(x, y, grid, redraw);
    stream = setInterval(() => pour(x, y, grid, redraw), 90);
  },
  release() { clearInterval(stream); },
  change(grid, redraw) {
    if (!grains) {
      grains = new Uint8Array(grid.cells.length);
      for (let y = 0; y < 21; y++) {
        for (let x = 0; x < grid.w; x++) {
          if (!grid.cells[y * grid.w + x] && y < 12 + 7 * Math.sin(x / 9)) grains[y * grid.w + x] = 1 + Math.floor(y / 5);
        }
      }
      for (let i = 0; i < 300; i++) if (!step(grid, grains)) break;
    } else {
      grid.cells.forEach((solid, i) => { if (solid) grains[i] = 0; });
      settle(grid, redraw);
    }
  },
  action(grid, redraw) { grains.fill(0); redraw(); },
  draw(ctx, grid) {
    ctx.fillStyle = '#241734';
    ctx.fillRect(0, 0, 800, 400);
    ctx.drawImage(grid.copy, 0, 0);
    let count = 0;
    grains.forEach((value, i) => {
      if (!value) return;
      count++;
      ctx.fillStyle = colours[value];
      ctx.fillRect(i % grid.w * 4, Math.floor(i / grid.w) * 4, 3.8, 3.8);
    });
    status(count + ' grains   /   Brush radius  ' + amount());
  },
  testName: 'A grain stops on the top edge',
  test(grid) {
    const pile = new Uint8Array(grid.cells.length);
    const i = grid.cells.findIndex((v, j, a) => v && a[j - 1] && a[j + 1]);
    pile[i - grid.w * 2] = 1;
    step(grid, pile);
    step(grid, pile);
    assert(pile[i - grid.w] === 1, 'Grain fell through');
    return 'Stopped at row ' + (Math.floor(i / grid.w) - 1);
  }
});
