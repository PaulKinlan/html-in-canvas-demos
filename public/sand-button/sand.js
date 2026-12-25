// sand.js: a heightfield of sand for /sand-button/. No DOM in here, so the live checks can test it on its own.
//
//   const s = new Sand(cols, rows)    heights are in "grain depths"; about 0.6 hides what is underneath
//   s.bury(rect, depth)               pile sand over a rectangle of cells
//   s.brush(x, y, dx, dy, r)          push sand away from a point, towards the way the brush moves
//   s.settle(passes)                  let steep slopes slide until they are no steeper than the angle of repose
//   s.cover(rect, under)              fraction of a rectangle's cells with less than `under` sand on them
//   s.total()                         all the sand, for checking that a brush stroke keeps it

// #region model
const REPOSE = 0.22;                      // the steepest step between neighbouring cells that sand will rest on

export class Sand {
  constructor(cols, rows, seed = 7) {
    this.cols = cols; this.rows = rows;
    this.h = new Float32Array(cols * rows);
    this.grain = new Float32Array(cols * rows);       // a fixed speckle for each cell, so the sand looks like grains
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < this.grain.length; i++) this.grain[i] = rnd();
    // Wind ripples across the whole bed, as a starting surface.
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const r = Math.sin(x * 0.21 + Math.sin(y * 0.05) * 3) * 0.12 + Math.sin(x * 0.05 - y * 0.03) * 0.25;
      this.h[y * cols + x] = 0.9 + r + this.grain[y * cols + x] * 0.06;
    }
    this.dirty = true;
  }

  at(x, y) { return this.h[y * this.cols + x]; }

  bury({ x0, y0, x1, y1 }, depth) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 + 14, ry = (y1 - y0) / 2 + 12;
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d < 1.4) this.h[y * this.cols + x] += depth * Math.max(0, 1 - Math.max(0, d - 0.7) / 0.7);
    }
    this.dirty = true;
  }

  // Take sand from a disc of radius r around (x, y) and drop it in a ring just outside, mostly ahead of the
  // brush. What is taken is put back, so a stroke never makes or loses sand.
  brush(x, y, dx, dy, r, strength = 0.55) {
    const { cols, rows, h } = this;
    const len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const R = Math.ceil(r + 5);
    const xa = Math.max(0, Math.floor(x - R)), xb = Math.min(cols - 1, Math.ceil(x + R));
    const ya = Math.max(0, Math.floor(y - R)), yb = Math.min(rows - 1, Math.ceil(y + R));
    let taken = 0, weight = 0;
    const ring = [];
    for (let j = ya; j <= yb; j++) for (let i = xa; i <= xb; i++) {
      const ox = i - x, oy = j - y, d = Math.hypot(ox, oy), k = j * cols + i;
      if (d < r) {
        const t = Math.min(h[k], h[k] * strength * (1 - d / r) + 0.02);
        h[k] -= t; taken += t;
      } else if (d < r + 5) {
        const ahead = d ? (ox * ux + oy * uy) / d : 0;
        const w = (0.35 + Math.max(0, ahead)) * (1 - (d - r) / 5);
        ring.push(k, w); weight += w;
      }
    }
    if (!weight) {
      // The ring fell off the edge of the bed. Put the sand back where it came from.
      for (let j = ya; j <= yb; j++) for (let i = xa; i <= xb; i++) if (Math.hypot(i - x, j - y) < r) h[j * cols + i] += taken / ((xb - xa + 1) * (yb - ya + 1));
    } else for (let n = 0; n < ring.length; n += 2) h[ring[n]] += taken * ring[n + 1] / weight;
    this.dirty = true;
    return taken;
  }

  // Sand slides down any step steeper than REPOSE, half the excess at a time, to its four neighbours.
  // Returns how much moved, so the caller can stop when the bed is still.
  settle(passes = 2) {
    const { cols, rows, h } = this;
    let moved = 0;
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const k = y * cols + x, here = h[k];
        if (x + 1 < cols) moved += slide(h, k, k + 1, here);
        if (y + 1 < rows) moved += slide(h, k, k + cols, h[k]);
      }
    }
    if (moved > 1e-3) this.dirty = true;
    return moved;
  }

  // Wind from the left: every cell loses a little to the cell on its right, and sand blown off the right
  // edge is gone. Used by the "Blow the sand away" button, which is the way to clear it without dragging.
  blow(amount = 0.08) {
    const { cols, rows, h } = this;
    for (let y = 0; y < rows; y++) for (let x = cols - 1; x >= 0; x--) {
      const k = y * cols + x, t = Math.min(h[k], amount * (0.6 + this.grain[k] * 0.8));
      h[k] -= t;
      if (x + 1 < cols) h[k + 1] += t * 0.55;      // most of it leaves the bed
    }
    this.dirty = true;
  }

  // A ring of sand thrown outwards from (x, y), for when the button is pressed. t is 0 to 1 through the blast.
  blast(x, y, t) {
    const { cols, rows, h } = this;
    const front = t * Math.hypot(cols, rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const d = Math.hypot(i - x, j - y), k = j * cols + i;
      if (d < front) h[k] *= 0.9;
      else if (d < front + 6) h[k] += 0.04;
    }
    this.dirty = true;
  }

  cover({ x0, y0, x1, y1 }, under = 0.15) {
    let clear = 0, n = 0;
    for (let y = Math.max(0, y0); y <= Math.min(this.rows - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(this.cols - 1, x1); x++) { n++; if (this.h[y * this.cols + x] < under) clear++; }
    return n ? clear / n : 0;
  }

  total() { let t = 0; for (const v of this.h) t += v; return t; }
}

function slide(h, a, b, ha) {
  const d = ha - h[b];
  if (d > REPOSE) { const m = (d - REPOSE) * 0.25; h[a] -= m; h[b] += m; return m; }
  if (-d > REPOSE) { const m = (-d - REPOSE) * 0.25; h[a] += m; h[b] -= m; return m; }
  return 0;
}
// #endregion model

// #region shade
// Turn the heights into pixels: one pixel a cell, lit from the top left, see-through where the sand is thin.
export function shade(sand, img, glow = 0) {
  const { cols, rows, h, grain } = sand, d = img.data;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = y * cols + x;
    const l = h[(y > 0 ? y - 1 : y) * cols + (x > 0 ? x - 1 : x)] - h[(y < rows - 1 ? y + 1 : y) * cols + (x < cols - 1 ? x + 1 : x)];
    const light = Math.max(-1, Math.min(1, l * 2.4));
    const g = grain[k] - 0.5, v = h[k];
    const a = Math.min(1, v * 1.7);
    let r = 214 + light * 40 + g * 26, gg = 176 + light * 36 + g * 22, b = 118 + light * 28 + g * 18;
    // Deep sand is a little darker and redder, so the dunes read as height even when they are flat on top.
    const deep = Math.min(1, v / 3);
    r -= deep * 22; gg -= deep * 30; b -= deep * 34;
    if (glow) { r += glow * 30; gg += glow * 18; }
    const o = k * 4;
    d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = a * 255;
  }
  sand.dirty = false;
}
// #endregion shade
