// track.js: finds a printed square marker in a small greyscale frame, with no library. The marker is a thick
// black square frame with a small black square inside its top left corner. Returns its four outer corners,
// top left first and clockwise, in the frame's pixels, or null.

/** The 3 by 3 homography (row-major) that takes the four `from` points to the four `to` points. */
export function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {                                // Gaussian elimination with partial pivoting
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}
export const apply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
export const multiply = (A, B) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]));

// #region find
let gray = null, dark = null, label = null, integral = null, stack = null;
/** Look for the marker in RGBA pixels of a w by h frame. */
export function findMarker(data, w, h) {
  const n = w * h;
  if (!gray || gray.length !== n) { gray = new Uint8Array(n); dark = new Uint8Array(n); label = new Int32Array(n); integral = new Float64Array((w + 1) * (h + 1)); stack = new Int32Array(n); }
  for (let i = 0; i < n; i++) gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 151 + data[i * 4 + 2] * 28) >> 8;
  // Dark where a pixel is well under the mean of the 17 by 17 pixels round it, so shadows across the paper
  // don't matter.
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row; } }
  const R = 8;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
    const mean = sum / ((x1 - x0) * (y1 - y0));
    dark[y * w + x] = gray[y * w + x] < mean * 0.78 - 4 ? 1 : 0;
  }
  // Join dark pixels into pieces and keep the biggest hollow one.
  label.fill(0);
  let best = null, id = 0;
  for (let s = 0; s < n; s++) {
    if (!dark[s] || label[s]) continue;
    id++;
    let top = 0, area = 0, sx = 0, sy = 0, minx = w, maxx = 0, miny = h, maxy = 0;
    stack[top++] = s; label[s] = id;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0;
      area++; sx += x; sy += y;
      if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
      if (x > 0 && dark[i - 1] && !label[i - 1]) { label[i - 1] = id; stack[top++] = i - 1; }
      if (x < w - 1 && dark[i + 1] && !label[i + 1]) { label[i + 1] = id; stack[top++] = i + 1; }
      if (y > 0 && dark[i - w] && !label[i - w]) { label[i - w] = id; stack[top++] = i - w; }
      if (y < h - 1 && dark[i + w] && !label[i + w]) { label[i + w] = id; stack[top++] = i + w; }
    }
    const bw = maxx - minx + 1, bh = maxy - miny + 1, fill = area / (bw * bh), cx = sx / area, cy = sy / area;
    if (area < 120 || bw < 14 || bh < 14 || fill > 0.75 || fill < 0.12) continue;
    if (dark[Math.round(cy) * w + Math.round(cx)]) continue;  // a frame has a light middle
    if (!best || area > best.area) best = { id, area, cx, cy, minx, maxx, miny, maxy };
  }
  if (!best) return null;
  // Corners: the point farthest from the middle, the point farthest from that, then the farthest on each side
  // of the line between them.
  const pts = [];
  for (let y = best.miny; y <= best.maxy; y++) for (let x = best.minx; x <= best.maxx; x++) if (label[y * w + x] === best.id) pts.push(x, y);
  const far = (fx, fy) => { let bi = 0, bd = -1; for (let i = 0; i < pts.length; i += 2) { const d = (pts[i] - fx) ** 2 + (pts[i + 1] - fy) ** 2; if (d > bd) { bd = d; bi = i; } } return [pts[bi], pts[bi + 1]]; };
  const a = far(best.cx, best.cy), c = far(a[0], a[1]);
  let b = null, d = null, bs = 0, ds = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const s = (c[0] - a[0]) * (pts[i + 1] - a[1]) - (c[1] - a[1]) * (pts[i] - a[0]);
    if (s > bs) { bs = s; b = [pts[i], pts[i + 1]]; }
    if (s < ds) { ds = s; d = [pts[i], pts[i + 1]]; }
  }
  if (!b || !d) return null;
  let quad = [a, b, c, d];                                     // in order round the square
  // Clockwise on screen (y points down).
  const area2 = quad.reduce((s, p, i) => { const q = quad[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  if (area2 < 0) quad = [quad[0], quad[3], quad[2], quad[1]];
  // Which corner is the top left: the one with the small square just inside it.
  let tl = -1, score = -1;
  for (let i = 0; i < 4; i++) {
    const p = quad[i], o = quad[(i + 2) % 4], x = Math.round(p[0] + (o[0] - p[0]) * 0.17), y = Math.round(p[1] + (o[1] - p[1]) * 0.17);
    let k = 0;
    for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (xx >= 0 && yy >= 0 && xx < w && yy < h) k += dark[yy * w + xx];
    if (k > score) { score = k; tl = i; }
  }
  if (score < 5) return null;
  // Push each corner out by half a pixel from the middle, since the pixel centres sit inside the true edge.
  const mx = quad.reduce((s, p) => s + p[0], 0) / 4, my = quad.reduce((s, p) => s + p[1], 0) / 4;
  return [0, 1, 2, 3].map((k) => { const p = quad[(tl + k) % 4], l = Math.hypot(p[0] - mx, p[1] - my) || 1; return [p[0] + 0.5 + (p[0] - mx) / l * 0.7, p[1] + 0.5 + (p[1] - my) / l * 0.7]; });
}

// #endregion find

/** Draw the marker into a 2D context, in a square of side `s` at 0, 0. */
export function drawMarker(g, s) {
  const t = s * 0.12, dot = s * 0.1;
  g.fillStyle = '#111';
  g.fillRect(0, 0, s, t); g.fillRect(0, s - t, s, t); g.fillRect(0, 0, t, s); g.fillRect(s - t, 0, t, s);
  g.fillRect(t, t, dot, dot);
}
