// A river that wanders over a flat plain and can't get through words. Plain script, no DOM and no GPU, in CSS pixels.
// The bends grow by the rule Howard and Knutson gave in 1984: a bank wears away according to the bend it's on and,
// more so, the bends just upstream of it.

// #region ground
const CELL = 5;
/** Where the hard ground is. `boxes` are [left, top, right, bottom]. Gives the distance to the nearest one from anywhere. */
export class Ground {
  constructor(W, H, boxes) {
    const nx = this.nx = Math.ceil(W / CELL) + 1, ny = this.ny = Math.ceil(H / CELL) + 1, d = this.d = new Float32Array(nx * ny).fill(200); Object.assign(this, { W, H });
    for (const [l, t, r, b] of boxes) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const px = x * CELL, py = y * CELL, ox = Math.max(l - px, px - r), oy = Math.max(t - py, py - b), far = ox > 0 && oy > 0 ? Math.hypot(ox, oy) : Math.max(ox, oy); if (far < d[y * nx + x]) d[y * nx + x] = far; }
  }
  far(x, y) { const { nx, ny, d } = this, gx = Math.min(Math.max(x / CELL, 0), nx - 1.001), gy = Math.min(Math.max(y / CELL, 0), ny - 1.001), i = gx | 0, j = gy | 0, u = gx - i, v = gy - j, k = j * nx + i; return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + nx] * (1 - u) + d[k + nx + 1] * u) * v; }
  /** The easiest way from the top edge to the bottom one. It keeps away from words, and only cuts through one when there's no way round. */
  route(width, seed = 1) {
    const { nx, ny, d } = this, n = nx * ny, cost = new Float32Array(n), best = new Float32Array(n).fill(1e9), from = new Int32Array(n).fill(-1), heap = [];
    for (let i = 0; i < n; i++) { const x = i % nx, y = (i / nx) | 0, edge = Math.min(x, nx - 1 - x) * CELL, room = Math.min(d[i], edge); cost[i] = 1 + 1.4 * (Math.sin(x * 0.19 + seed * 3.1) * Math.sin(y * 0.13 + seed * 5.7) + 1) + (room < width * 0.7 ? 60 : 24 / Math.max(room - width * 0.6, 1)); }
    const push = (i, c) => { heap.push([c, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { let c = k * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return top; };
    for (let x = 1; x < nx - 1; x++) push(x, best[x] = cost[x]); let end = 0;
    while (heap.length) { const [c, i] = pop(); if (c > best[i]) continue; const x = i % nx, y = (i / nx) | 0; if (y === ny - 1) { end = i; break; } for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = x + a, r = y + b, j = r * nx + q; if (!a && !b || q < 0 || r < 0 || q >= nx || r >= ny) continue; const to = c + cost[j] * Math.hypot(a, b); if (to < best[j]) { best[j] = to; from[j] = i; push(j, to); } } }
    let path = []; for (let i = end; i >= 0; i = from[i]) path.push([(i % nx) * CELL, ((i / nx) | 0) * CELL]); path.reverse(); path.unshift([path[0][0], -40]); path.push([path.at(-1)[0], this.H + 40]);
    for (let k = 0; k < 24; k++) path = path.map((p, i) => i && i < path.length - 1 ? [(path[i - 1][0] + p[0] * 2 + path[i + 1][0]) / 4, (path[i - 1][1] + p[1] * 2 + path[i + 1][1]) / 4] : p); return path;
  }
}
// #endregion ground

// #region meander
/** Space the points of a line evenly. */
export function even(line, step) {
  const out = [line[0]]; let need = step; for (let i = 1; i < line.length; i++) { let [ax, ay] = line[i - 1]; const [bx, by] = line[i]; let d = Math.hypot(bx - ax, by - ay); while (d >= need) { const f = need / d; ax += (bx - ax) * f; ay += (by - ay) * f; out.push([ax, ay]); d -= need; need = step; } need -= d; } out.push(line.at(-1)); return out;
}
/** One step of wandering. Gives back the new line, and any loops the river has cut off. `pull` is [x, y] of a finger. */
export function wander(line, ground, width, speed, pull, time = 0) {
  const n = line.length, step = width * 0.55, bend = new Float32Array(n), move = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n), loops = [];
  for (let i = 1; i < n - 1; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], [cx, cy] = line[i + 1], ux = bx - ax, uy = by - ay, vx = cx - bx, vy = cy - by, lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1, tx = cx - ax, ty = cy - ay, lt = Math.hypot(tx, ty) || 1; bend[i] = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) / ((lu + lv) / 2) * width; nx[i] = ty / lt; ny[i] = -tx / lt; }
  // The pull of the bends upstream fades over a width or so. A running sum does it in one pass.
  const fade = Math.exp(-step / (width * 1.25)); let sum = 0, weight = 0; for (let i = 0; i < n; i++) { sum = sum * fade + bend[i]; weight = weight * fade + 1; move[i] = Math.max(-0.6, Math.min(0.6, -bend[i] + 2.5 * sum / weight)); }
  const next = line.map(([x, y], i) => {
    if (i < 2 || i > n - 3) return [x, y]; const far = ground.far(x, y), edge = Math.min(x, ground.W - x), hard = Math.min(1, Math.max(0, (far - width * 0.75) / (width * 0.8))); 
    // Sandbars and fallen trees: a small shove that wanders along the river, so that a straight reach can't stay straight.
    const s = i * step / width, shove = 0.16 * Math.sin(s * 0.57 + time * 0.011) * Math.sin(s * 0.21 - time * 0.0047 + 1); let m = (move[i] + shove) * speed * width * hard, px = x + nx[i] * m, py = y + ny[i] * m;
    if (far < width * 1.05) { const gx = ground.far(x + 3, y) - ground.far(x - 3, y), gy = ground.far(x, y + 3) - ground.far(x, y - 3), g = Math.hypot(gx, gy) || 1, k = Math.min(1.2, (width * 1.05 - far) * 0.12); px += gx / g * k; py += gy / g * k; }
    if (edge < width * 1.6) px += (x < ground.W / 2 ? 1 : -1) * (width * 1.6 - edge) * 0.05; px += (ground.W * 0.56 - x) * 0.0009; if (pull) { const dx = pull[0] - x, dy = pull[1] - y, k = 0.10 * Math.exp(-(dx * dx + dy * dy) / 2600); px += dx * k; py += dy * k; } return [px, py];
  });
  for (let i = 2; i < n - 2; i++) { next[i][0] = next[i][0] * 0.94 + (next[i - 1][0] + next[i + 1][0]) * 0.03; next[i][1] = next[i][1] * 0.94 + (next[i - 1][1] + next[i + 1][1]) * 0.03; }
  let out = even(next, step); const gap = width * 1.05, skip = Math.ceil(gap * 2.6 / step);
  for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i + skip; j--) { const dx = out[i][0] - out[j][0], dy = out[i][1] - out[j][1]; if (dx * dx + dy * dy < gap * gap) { loops.push(out.slice(i, j + 1)); out = [...out.slice(0, i + 1), ...out.slice(j)]; break; } }
  return { line: out, loops };
}
// #endregion meander
