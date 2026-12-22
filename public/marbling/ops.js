// The marbling operations. Each one is a closed-form map of the tray onto itself, as in Jaffer and Lu's
// "Mathematical marbling". The page never moves a pixel forward: to draw a point, or to hit test it, it
// walks the operations from the newest to the oldest and asks each one "where was this point before you?".
// The shader in demo.js does the same walk per pixel; this file does it in JavaScript for one point.
//
// An operation is 12 numbers (three RGBA texels in the shader's data texture):
//   drop   [1, cx, cy, r,   ink, 0, 0, 0,   0, 0, 0, 0]
//   tine   [2, ax, ay, mx,  my, len, disp, lambda,   spacing, halfWidth, ramp, 0]
//   swirl  [3, cx, cy, theta,  lambda, 0, 0, 0,  0, 0, 0, 0]
// All lengths are CSS pixels of the tray. A tine is a stylus (spacing 0) or a comb (spacing > 0) pulled
// from (ax, ay) along the unit vector (mx, my) for `len` pixels, carrying the colour `disp` pixels.

// #region ops
export const FLOATS = 12;
export const DROP = 1, TINE = 2, SWIRL = 3;

export const drop = (cx, cy, r, ink) => [DROP, cx, cy, r, ink, 0, 0, 0, 0, 0, 0, 0];
export function tine(ax, ay, bx, by, disp, { lambda = 9, spacing = 0, halfWidth = 0, ramp } = {}) {
  const len = Math.hypot(bx - ax, by - ay) || 1e-6;
  return [TINE, ax, ay, (bx - ax) / len, (by - ay) / len, len, disp, lambda, spacing, halfWidth, ramp ?? Math.max(20, len), 0];
}
export const swirl = (cx, cy, theta, lambda = 70) => [SWIRL, cx, cy, theta, lambda, 0, 0, 0, 0, 0, 0, 0];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How far a tine carries the point q, as [dx, dy]. Also used by the shader, written out in GLSL. */
function tineShift(o, qx, qy) {
  const [, ax, ay, mx, my, len, disp, lambda, spacing, halfWidth, ramp] = o;
  const rx = qx - ax, ry = qy - ay;
  const u = rx * mx + ry * my;
  const d = rx * -my + ry * mx;
  // A comb's teeth pull the bath into scallops; one stylus leaves a single smooth furrow.
  const f = spacing > 0
    ? (Math.abs(d) > halfWidth ? 0 : Math.exp(1.6 * (Math.cos((2 * Math.PI * d) / spacing) - 1)))
    : 1 / (1 + (d * d) / (lambda * lambda));
  const win = smooth(-ramp, 0, u) * (1 - smooth(len, len + ramp, u));
  return [mx * disp * f * win, my * disp * f * win];
}

/**
 * Where the point (x, y) of the tray was before the operations ops[from..to) were applied.
 * Returns { x, y } for a point of the paper or page, or { ink, lx, ly } when it's inside a drop of ink
 * (lx, ly are the point in the drop's own unit circle).
 */
export function unmarble(ops, x, y, from = 0, to = ops.length / FLOATS) {
  for (let i = to - 1; i >= from; i--) {
    const k = i * FLOATS, t = ops[k];
    if (t === DROP) {
      const cx = ops[k + 1], cy = ops[k + 2], r = ops[k + 3];
      const dx = x - cx, dy = y - cy, l2 = dx * dx + dy * dy;
      if (l2 < r * r) return { ink: ops[k + 4], lx: dx / r, ly: dy / r };
      const s = Math.sqrt(1 - (r * r) / l2);
      x = cx + dx * s; y = cy + dy * s;
    } else if (t === TINE) {
      const o = ops.subarray ? ops.subarray(k, k + FLOATS) : ops.slice(k, k + FLOATS);
      let qx = x, qy = y;
      for (let n = 0; n < 3; n++) { const [sx, sy] = tineShift(o, qx, qy); qx = x - sx; qy = y - sy; }
      x = qx; y = qy;
    } else if (t === SWIRL) {
      const cx = ops[k + 1], cy = ops[k + 2], theta = ops[k + 3], lambda = ops[k + 4];
      const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
      const a = (-theta * lambda) / (r + lambda), c = Math.cos(a), s = Math.sin(a);
      x = cx + dx * c - dy * s; y = cy + dx * s + dy * c;
    }
  }
  return { x, y };
}

/** The forward map of one drop, tine line or swirl, only for the live check that each inverse is exact. */
export function forward(o, x, y) {
  if (o[0] === DROP) {
    const [, cx, cy, r] = o, dx = x - cx, dy = y - cy, l2 = dx * dx + dy * dy, s = Math.sqrt(1 + (r * r) / l2);
    return [cx + dx * s, cy + dy * s];
  }
  if (o[0] === SWIRL) {
    const [, cx, cy, theta, lambda] = o, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
    // The swirl keeps the distance from the centre, so its inverse is the same rotation backwards.
    const a = (theta * lambda) / (r + lambda), c = Math.cos(a), s = Math.sin(a);
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  }
  // A tine moves a point along the tine's direction by an amount that depends only on its distance from
  // the tine when the tine is longer than the tray, so the inverse is exact there too.
  const [sx, sy] = tineShift(o, x, y);
  return [x + sx, y + sy];
}
// #endregion ops

// #region hitbox
/**
 * The matrix that puts the element's hit box under the pointer. The marbled page has no single matrix,
 * but near one point it's close to one: the first-order (Jacobian) approximation of the walk at (px, py).
 * Returns a DOMMatrix from the element's own CSS pixels to the canvas's CSS pixels, or null where the
 * point is ink or the map folds over.
 */
export function hitMatrix(ops, px, py, origin) {
  const h = 0.75;
  const a = unmarble(ops, px, py), b = unmarble(ops, px + h, py), c = unmarble(ops, px, py + h);
  if (a.ink !== undefined || b.ink !== undefined || c.ink !== undefined) return null;
  // J = d(source)/d(screen)
  const j11 = (b.x - a.x) / h, j21 = (b.y - a.y) / h, j12 = (c.x - a.x) / h, j22 = (c.y - a.y) / h;
  const det = j11 * j22 - j12 * j21;
  if (!(Math.abs(det) > 1e-3)) return null;
  // Its inverse takes a step on the source (the element) to a step on the screen.
  const i11 = j22 / det, i12 = -j12 / det, i21 = -j21 / det, i22 = j11 / det;
  const sx = a.x - origin.x, sy = a.y - origin.y; // the point in the element's own pixels
  return new DOMMatrix([i11, i21, i12, i22, px - (i11 * sx + i12 * sy), py - (i21 * sx + i22 * sy)]);
}
// #endregion hitbox
