// dice.js: cubes that tumble on a flat table seen from straight above. x and y are in the page's CSS pixels,
// z is height. A cube turns as easily about any axis, so its inertia is one number and the solver stays small.
// Dice bounce off each other as balls, and off the table and its edges by their corners.

const G = 1900, MU = 0.42, BOUNCE = 0.38;
export const VALUES = [2, 5, 3, 4, 1, 6];                    // +x -x +y -y +z -z: opposite faces add up to 7
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const CORNERS = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORNERS.push([x, y, z]);

export const turn = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Turn a 3 by 3 rotation (columns are the die's own axes) by the vector w, then square it up. */
function spin(R, w) {
  const a = Math.hypot(...w);
  if (a < 1e-9) return;
  const u = [w[0] / a, w[1] / a, w[2] / a], c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < 9; i += 3) {
    const v = [R[i], R[i + 1], R[i + 2]], k = cross(u, v), d = dot(u, v) * (1 - c);
    for (let j = 0; j < 3; j++) R[i + j] = v[j] * c + k[j] * s + u[j] * d;
  }
  const n = (i) => { const l = Math.hypot(R[i], R[i + 1], R[i + 2]); R[i] /= l; R[i + 1] /= l; R[i + 2] /= l; };
  n(0);
  const d = R[0] * R[3] + R[1] * R[4] + R[2] * R[5];
  R[3] -= d * R[0]; R[4] -= d * R[1]; R[5] -= d * R[2]; n(3);
  const z = cross([R[0], R[1], R[2]], [R[3], R[4], R[5]]);
  R[6] = z[0]; R[7] = z[1]; R[8] = z[2];
}
/** Which face is up, and how nearly flat the die is (1 is flat). */
export function top(d) {
  let best = 0, z = -2;
  AXES.forEach((a, i) => { const h = turn(d.R, a)[2]; if (h > z) { z = h; best = i; } });
  return { face: best, value: VALUES[best], flat: z };
}

export class Dice {
  /** @param {{w:number,h:number,size:number,random?:()=>number}} o the table and the length of a die's side */
  constructor({ w, h, size, random = Math.random }) {
    Object.assign(this, { w, h, half: size / 2, random, list: [], onHit: null, onRest: null });
  }
  add(x, y, set = 0) {
    const d = { p: [x, y, this.half], v: [0, 0, 0], w: [0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], still: 0, rest: true, held: false, set, out: 0 };
    this.scramble(d, true);
    this.list.push(d);
    return d;
  }
  /** A random way up, every one as likely as the next (a uniform random quaternion). With flat, one face is
   *  down and the die is a little askew. Three random turns one after another are not uniform: thrown from
   *  those, 5 came up 9% less often than it should. */
  scramble(d, flat = false) {
    const r = this.random, u = r(), a = 2 * Math.PI * r(), b = 2 * Math.PI * r();
    const x = Math.sqrt(1 - u) * Math.sin(a), y = Math.sqrt(1 - u) * Math.cos(a), z = Math.sqrt(u) * Math.sin(b), w = Math.sqrt(u) * Math.cos(b);
    d.R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
    if (!flat) return;
    for (let i = 0; i < 3; i++) spin(d.R, cross(turn(d.R, AXES[top(d).face]), [0, 0, 1]));
    // Turn it square to the table, then a few degrees off.
    const side = Math.abs(d.R[2]) < 0.5 ? 0 : 3, yaw = Math.atan2(d.R[side + 1], d.R[side]);
    spin(d.R, [0, 0, Math.round(yaw / (Math.PI / 2)) * Math.PI / 2 - yaw + (r() - 0.5) * 0.24]);
  }
  throw(d, vx, vy, vz = 200) {
    const r = this.random, k = 0.04;
    this.scramble(d);
    d.v = [vx, vy, vz];
    d.w = [-vy * k + (r() - 0.5) * 22, vx * k + (r() - 0.5) * 22, (r() - 0.5) * 14];
    d.rest = false; d.still = 0; d.age = 0;
  }
  /** Rattle a die that's being held. */
  tumble(d, dt) { spin(d.R, [9 * dt, (7 + d.set * 3) * dt, 4 * dt]); }
  get busy() { return this.list.some((d) => !d.rest || d.held); }

  // #region solver
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
    for (let i = 0; i < n; i++) this.#sub(h);
  }
  #sub(h) {
    const s = this.half;
    for (const d of this.list) {
      if (d.rest || d.held) continue;
      d.v[2] -= G * h;
      for (let j = 0; j < 3; j++) d.p[j] += d.v[j] * h;
      spin(d.R, [d.w[0] * h, d.w[1] * h, d.w[2] * h]);
      const c = CORNERS.map((q) => turn(d.R, [q[0] * s, q[1] * s, q[2] * s]));
      this.#plane(d, c, [0, 0, 1], 0, MU);
      this.#plane(d, c, [1, 0, 0], 0, 0.2); this.#plane(d, c, [-1, 0, 0], -this.w, 0.2);
      this.#plane(d, c, [0, 1, 0], 0, 0.2); this.#plane(d, c, [0, -1, 0], -this.h, 0.2);
      d.age = (d.age ?? 0) + h;
      const slow = Math.hypot(...d.v) < 26 && Math.hypot(...d.w) < 1.3 && d.p[2] < s * 1.12;
      d.still = slow ? d.still + h : 0;
      const t = d.still > 0.05 ? top(d) : null;
      if (t && t.flat > 0.97) this.#settle(d, t, h);
    }
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) this.#pair(this.list[i], this.list[j]);
  }
  /** Push the corners that are through a flat surface back out, one impulse each. The die has mass 1. */
  #plane(d, corners, n, at, mu) {
    const I = (this.half * 2) ** 2 / 6;
    let deepest = 0, hit = 0;
    for (const r of corners) {
      const depth = at - (dot(d.p, n) + dot(r, n));
      if (depth <= 0) continue;
      deepest = Math.max(deepest, depth);
      const wr = cross(d.w, r), v = [d.v[0] + wr[0], d.v[1] + wr[1], d.v[2] + wr[2]], vn = dot(v, n);
      if (vn >= 0) continue;
      const rn = cross(r, n), jn = -(1 + (vn < -70 ? BOUNCE : 0)) * vn / (1 + dot(rn, rn) / I);
      const vt = [v[0] - n[0] * vn, v[1] - n[1] * vn, v[2] - n[2] * vn], sl = Math.hypot(...vt);
      let J = [n[0] * jn, n[1] * jn, n[2] * jn];
      if (sl > 1e-6) {
        const t = [vt[0] / sl, vt[1] / sl, vt[2] / sl], rt = cross(r, t), jt = Math.min(mu * jn, sl / (1 + dot(rt, rt) / I));
        J = [J[0] - t[0] * jt, J[1] - t[1] * jt, J[2] - t[2] * jt];
      }
      const T = cross(r, J);
      for (let k = 0; k < 3; k++) { d.v[k] += J[k]; d.w[k] += T[k] / I; }
      hit = Math.max(hit, -vn);
    }
    if (deepest) for (let k = 0; k < 3; k++) d.p[k] += n[k] * deepest * 0.8;
    if (hit > 160 && n[2]) this.onHit?.(d, hit);
  }
  #pair(a, b) {
    const r = this.half * 2.24, e = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], l = Math.hypot(...e) || 1;
    if (l >= r || (a.rest && b.rest) || a.held || b.held) return;
    const n = [e[0] / l, e[1] / l, e[2] / l], push = (r - l) / 2, vn = dot([b.v[0] - a.v[0], b.v[1] - a.v[1], b.v[2] - a.v[2]], n);
    // Two dice never stack: something sitting on another one slides off sideways.
    if (Math.abs(n[2]) > 0.8) { n[0] += 0.3 * (this.random() - 0.5); n[1] += 0.3 * (this.random() - 0.5); }
    const gentle = vn > -40;
    for (const [d, sign] of [[a, -1], [b, 1]]) {
      if (d.rest && gentle) { const o = d === a ? b : a; for (let k = 0; k < 2; k++) o.p[k] -= n[k] * push * sign; continue; }   // leaning on a stopped die doesn't wake it
      if (d.rest) { d.rest = false; d.still = 0; this.onWake?.(d); }
      for (let k = 0; k < 3; k++) { d.p[k] += n[k] * push * sign; if (vn < 0) d.v[k] -= n[k] * vn * 0.65 * sign; }
      if (vn < -30) { d.w[0] += (this.random() - 0.5) * 6; d.w[1] += (this.random() - 0.5) * 6; }
    }
  }
  // #endregion solver
  /** Nearly flat and nearly still: ease it the last of the way, then call it stopped. */
  #settle(d, t, h) {
    const up = turn(d.R, AXES[t.face]), fix = cross(up, [0, 0, 1]);
    spin(d.R, fix.map((x) => x * Math.min(1, h * 30)));
    d.p[2] += (this.half - d.p[2]) * Math.min(1, h * 30);
    for (let k = 0; k < 3; k++) { d.v[k] *= 0.9; d.w[k] *= 0.85; }
    if (d.still > 0.16) { spin(d.R, fix); d.p[2] = this.half; d.v = [0, 0, 0]; d.w = [0, 0, 0]; d.rest = true; this.onRest?.(d, t.value); }
  }
}
