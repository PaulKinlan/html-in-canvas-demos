// ball.js: flat elements stuck to a turning ball, seen from straight above. The ball's rotation R is a 3 by 3
// matrix in columns. A card on the ball is { n, u }: the direction it sits in and its own x axis, both in the
// ball's coordinates.
import { fixtureCanvas } from '/lib/stage-2d.js';

export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const out = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
export const into = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];

/** Turn R about a world axis, in place, and square it up again. */
export function rotate(R, axis, angle) {
  if (Math.abs(angle) < 1e-7) return;
  const u = unit(axis), c = Math.cos(angle), s = Math.sin(angle), col = (i) => {
    const v = [R[i], R[i + 1], R[i + 2]], k = cross(u, v), d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) * (1 - c);
    return [0, 1, 2].map((j) => v[j] * c + k[j] * s + u[j] * d);
  };
  const x = unit(col(0)); let y = col(3);
  const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  y = unit([y[0] - d * x[0], y[1] - d * x[1], y[2] - d * x[2]]);
  R.splice(0, 9, ...x, ...y, ...cross(x, y));
}

// #region place
/** Where a w by h card on the ball is drawn: a 2D transform [a, b, c, d, e, f] for its top left corner, with
 *  the ball's middle at 0, 0. z is how far round it is: 1 faces you, 0 is edge on, below 0 is behind. */
export function place(R, card, radius, w, h) {
  const n = out(R, card.n), u = out(R, card.u), v = cross(n, u);   // its down direction
  return { z: n[2], m: [u[0], u[1], v[0], v[1], n[0] * radius - (u[0] * w + v[0] * h) / 2, n[1] * radius - (u[1] * w + v[1] * h) / 2] };
}
/** Is a point inside a card drawn with this transform? */
export function covers([a, b, c, d, e, f], w, h, x, y) {
  const det = a * d - b * c, px = x - e, py = y - f, s = (px * d - py * c) / det, t = (py * a - px * b) / det;
  return s >= 0 && t >= 0 && s <= w && t <= h;
}
// #endregion place

/** Directions spread evenly over a ball. */
export const spread = (n) => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
export const cardAt = (n) => { const up = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; return { n, u: unit(cross(up, n)) }; };

// #region bench
const NEAR = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5];
/** Turn a ball with `count` live buttons on it and time each paint, then test every button that faces you. */
export async function bench(host, count, turns = 40) {
  const size = 300, radius = 125, w = 34, h = 20;
  const f = fixtureCanvas(host, Array.from({ length: count }, (_, i) => `<button drawable style="all:unset;display:block;width:${w}px;height:${h}px;background:hsl(${i * 47 % 360} 70% 70%);font:11px/20px system-ui;text-align:center;color:#000">${i}</button>`).join(''), size, size);
  const els = [...f.cv.children], cards = spread(count).map(cardAt), R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let order = [], shown = new Set();
  const paint = () => {
    f.ctx.reset(); f.ctx.scale(f.cv.width / size, f.cv.height / size);
    order = cards.map((c, i) => ({ i, ...place(R, c, radius, w, h) })).filter((p) => p.z > 0.05).sort((a, b) => a.z - b.z);
    const now = new Set();
    for (const p of order) {
      f.ctx.save(); f.ctx.translate(size / 2, size / 2); f.ctx.transform(...p.m);
      f.ctx.drawElementImage(els[p.i], 0, 0, w, h);
      f.ctx.restore(); now.add(p.i);
    }
    const away = new DOMMatrix().translate(size / 2, size / 2).scale(0.001);
    for (const i of shown) if (!now.has(i)) f.cv.updateElementGeometry(els[i], { canvasTransform: away });
    shown = now;
  };
  const next = () => new Promise((r) => requestAnimationFrame(r));
  const drawOnce = () => new Promise((r) => { f.cv.addEventListener('paint', () => { const t = performance.now(); paint(); r(performance.now() - t); }, { once: true }); f.cv.requestPaint(); });
  await next(); await next(); await drawOnce(); await next();
  const ms = [], t0 = performance.now();
  for (let i = 0; i < turns; i++) { rotate(R, [0.4, 1, 0.2], 0.09); ms.push(await drawOnce()); await next(); }
  const each = (performance.now() - t0) / turns;
  await next();
  let right = 0, close = 0, tried = 0;
  const box = f.cv.getBoundingClientRect(), k = box.width / size;
  for (const p of order) {
    if (p.z < 0.2) continue;
    const x = p.m[4] + (p.m[0] * w + p.m[2] * h) / 2, y = p.m[5] + (p.m[1] * w + p.m[3] * h) / 2;
    const lastAt = (px, py) => order.findLast((q) => covers(q.m, w, h, px, py))?.i;   // whatever was drawn last at that point
    const got = document.elementFromPoint(box.left + (x + size / 2) * k, box.top + (y + size / 2) * k);
    if (!got) continue;
    tried++;
    if (got === els[lastAt(x, y)]) right++;
    // A neighbour on top whose edge is less than two pixels away sometimes wins.
    else if (NEAR.some((i) => NEAR.some((j) => got === els[lastAt(x + i, y + j)]))) close++;
  }
  ms.sort((a, b) => a - b);
  window.__gfx?.retire?.(f.cv);
  f.cv.remove();
  return { count, facing: order.length, right, close, tried, ms: ms[ms.length >> 1], frame: each };
}
// #endregion bench
