// machine.js: the physics, with no DOM in it. Steel balls, slopes, pegs, a sliding block and dominoes.
// It's 380 by 644 units. It calls hit(name, detail) when something happens to a part that is a form control.
export const W = 380, H = 644, R = 11;
const G = 900;
export const LINES = {
  name: [10, 62, 300, 84], window: [66, 172, 376, 146], hungry: [4, 236, 314, 258], ramp: [376, 290, 340, 322],
  floor: [84, 380, 376, 380], chute: [4, 404, 135, 422], send: [4, 592, 376, 592],
};
// Two shallow dips hold the second and third balls until something knocks them out.
export const DIPS = [[314, 258, 320.5, 259.4], [320.5, 259.4, 327, 258], [38, 347, 47, 348.6], [47, 348.6, 56, 347]];
export const PEGS = [...[50, 110, 170, 230, 290, 345].map((x) => [x, 449]), ...[80, 140, 200, 260, 318].map((x) => [x, 476])];
export const DAY = { n: 5, y: 516, w: 372 / 5, x: (k) => 4 + k * 372 / 5 };
export const DOM = { h: 78, w: 34, gap: 32, floor: 380, tip: 0.1, x: [298, 232, 166, 100], stop: 0.96 };
export const THUMB = { from: 53, to: 306, half: 13, h: 28 };

export class Machine {
  constructor(hit = () => {}, random = Math.random) { this.hit = hit; this.random = random; this.reset(); }
  reset() {
    this.balls = [this.ball(20, 45), this.ball(320.5, 248), this.ball(47, 337)];
    this.stopper = true; this.thumb = { x: THUMB.from, v: 0, held: false };
    this.doms = DOM.x.map((x) => ({ x, a: 0, w: 0, pinned: false, down: false }));
    this.flaps = Array.from({ length: DAY.n }, () => ({ a: 0, t: -1 }));
    this.plates = { window: 0, send: 0 }; this.did = {}; this.quiet = 0;
  }
  ball(x, y, vx = 0, vy = 0) { return { x, y, vx, vy, spin: 0, held: false, on: {} }; }
  drop(x, y, vx = 0) { if (this.balls.length > 8) this.balls.splice(this.balls.findIndex((b) => !b.held), 1); this.balls.push(this.ball(x, y, vx + (this.random() - 0.5) * 12)); this.quiet = 0; }
  go() { this.stopper = false; this.balls[0].vx = 26 + this.random() * 14; this.quiet = 0; }

  step(dt) { const n = Math.max(1, Math.round(dt * 600)); for (let i = 0; i < n; i++) this.#sub(dt / n); }

  // #region contact
  /** A ball against a line. The line may belong to something that can move: `speed` is how fast it's going at
   *  the point of contact and `give` is 1 / its mass there, so a block or a domino takes its share of the knock. */
  #line(b, x1, y1, x2, y2, { bounce = 0.25, speed, give = 0, push } = {}) {
    const dx = x2 - x1, dy = y2 - y1, t = Math.min(1, Math.max(0, ((b.x - x1) * dx + (b.y - y1) * dy) / (dx * dx + dy * dy)));
    const px = x1 + dx * t, py = y1 + dy * t; let nx = b.x - px, ny = b.y - py; const d = Math.hypot(nx, ny);
    if (d >= R || d < 1e-6) return 0;
    nx /= d; ny /= d;
    b.x += nx * (R - d); b.y += ny * (R - d);
    const [sx, sy] = speed ? speed(px, py) : [0, 0], vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
    b.spin += (((b.vx - sx) * -ny + (b.vy - sy) * nx) / R - b.spin) * 0.1;
    if (vn >= 0) return 0;
    const g = typeof give === 'function' ? give(px, py, nx, ny) : give, j = -(1 + (vn < -40 ? bounce : 0)) * vn / (1 + g);
    b.vx += nx * j; b.vy += ny * j; push?.(-nx * j, -ny * j, px, py);
    return -vn;
  }
  // #endregion contact

  #sub(dt) {
    const T = this.thumb, D = this.doms, was = T.x;
    // ---- the sliding block. Friction holds it still until something pushes it.
    if (!T.held) { T.v -= Math.sign(T.v) * Math.min(Math.abs(T.v), 22 * dt); T.x += T.v * dt; if (T.x > THUMB.to) { T.x = THUMB.to; T.v = 0; } if (T.x < THUMB.from) { T.x = THUMB.from; T.v = 0; } }
    // ---- dominoes. Each one turns about its bottom left corner. Upright is steady up to a small angle.
    // #region dominoes
    for (const d of D) {
      if (d.pinned) { d.a += (0 - d.a) * Math.min(1, dt * 12); d.w = 0; continue; }
      d.w += (1.5 * G / DOM.h) * Math.sin(d.a - DOM.tip) * dt; d.w *= 1 - 0.4 * dt; d.a += d.w * dt;
      if (d.a < 0) { d.a = 0; d.w = Math.max(0, d.w * -0.2); }
    }
    const last = D[D.length - 1]; if (last.a > DOM.stop) { last.a = DOM.stop; last.w *= -0.15; }
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < D.length - 1; i++) {
      const a = D[i], b = D[i + 1], reach = DOM.h * Math.sin(a.a) - DOM.gap; if (reach <= 0) continue;
      const need = Math.atan2(reach, DOM.h * Math.cos(a.a));             // how far the next has to lean to make room
      if (b.a >= need) continue;
      const free = !b.pinned && !(b === last && b.a >= DOM.stop - 1e-3), over = need - b.a;
      if (free) { b.a += over * 0.5; a.a -= over * 0.35; if (a.w > b.w) { const m = (a.w + b.w * 0.9) / 1.9; b.w = m * 1.05; a.w = m * 0.9; } } else { a.a -= over * 0.5; if (a.w > 0) a.w *= -0.1; }
    }
    D.forEach((d, i) => { if (!d.down && d.a > 0.42) { d.down = true; this.hit('drink', i); } });
    // #endregion dominoes
    for (const f of this.flaps) if (f.t >= 0) { f.t += dt; const open = f.t > 0.3 && f.t < 1.2 ? 1.15 : 0; f.a += (open - f.a) * Math.min(1, dt * 14); if (f.t > 2) { f.t = -1; f.a = 0; } }
    for (const k in this.plates) this.plates[k] *= 1 - Math.min(1, dt * 9);

    let fastest = 0;
    for (const b of this.balls) {
      if (b.held) { fastest = 99; } else { b.vy += G * dt; b.vx *= 1 - 0.12 * dt; b.vy *= 1 - 0.12 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
      if (b.x < 4 + R) { b.x = 4 + R; b.vx = Math.abs(b.vx) * 0.3; } if (b.x > 376 - R) { b.x = 376 - R; b.vx = -Math.abs(b.vx) * 0.3; }
      if (this.stopper) this.#line(b, 33, 40, 33, 64, { bounce: 0 });
      if (this.#line(b, ...LINES.name) || (b.x > 40 && b.x < 306 && b.y > 40 && b.y < 78)) { if (!this.stopper) this.hit('name', b.x); }
      if (this.#line(b, ...LINES.window) > 60 && !b.on.window) { b.on.window = true; this.plates.window = 1; this.hit('window'); }
      this.#line(b, ...LINES.hungry); for (const s of DIPS) this.#line(b, ...s, { bounce: 0.1 });
      this.#line(b, ...LINES.ramp, { bounce: 0.15 }); this.#line(b, ...LINES.floor); this.#line(b, ...LINES.chute, { bounce: 0.1 });
      this.#line(b, 56, 347, 56, 380); this.#line(b, 38, 347, 38, 380);
      // The block is a box standing on the track.
      const ty = 236 + (T.x - 4) * 22 / 310, slide = { bounce: 0.1, speed: () => [T.v, 0], give: T.held ? 0 : (x, y, nx) => nx * nx * 1.1, push: (jx) => { if (!T.held) T.v += jx * 1.1; } };
      for (const s of [-1, 1]) this.#line(b, T.x + s * THUMB.half, ty - THUMB.h, T.x + s * THUMB.half, ty, slide); this.#line(b, T.x - THUMB.half, ty - THUMB.h, T.x + THUMB.half, ty - THUMB.h, slide);
      for (const d of D) {
        if (Math.hypot(b.x - d.x, b.y - DOM.floor) > DOM.h + DOM.w + R) continue;
        const s = Math.sin(d.a), c = Math.cos(d.a), at = (x, y) => [d.x + x * c - y * s, DOM.floor - x * s - y * c], I = DOM.h ** 2 / 2.2;
        const p = [at(0, 0), at(0, DOM.h), at(DOM.w, DOM.h), at(DOM.w, 0)];
        // Turning left by a small angle moves a point at (rx, ry) from the corner by (ry, -rx).
        const o = { bounce: 0.1, speed: (x, y) => [d.w * (y - DOM.floor), -d.w * (x - d.x)], give: d.pinned ? 0 : (x, y, nx, ny) => ((y - DOM.floor) * nx - (x - d.x) * ny) ** 2 / I, push: (jx, jy, x, y) => { if (!d.pinned) d.w += ((y - DOM.floor) * jx - (x - d.x) * jy) / I; } };
        for (let i = 0; i < 3; i++) this.#line(b, ...p[i], ...p[i + 1], o);
      }
      for (const [x, y] of PEGS) { const nx = b.x - x, ny = b.y - y, d = Math.hypot(nx, ny), m = R + 4; if (d < m && d > 0) { b.x = x + nx / d * m; b.y = y + ny / d * m; const vn = (b.vx * nx + b.vy * ny) / d; if (vn < 0) { b.vx -= 1.45 * vn * nx / d; b.vy -= 1.45 * vn * ny / d; b.vx += (this.random() - 0.5) * 400; } } }
      for (let k = 1; k < DAY.n; k++) this.#line(b, DAY.x(k), 498, DAY.x(k), DAY.y + 4);
      this.flaps.forEach((f, k) => { const x = DAY.x(k), l = DAY.w - 2; if (this.#line(b, x, DAY.y, x + Math.cos(f.a) * l, DAY.y + Math.sin(f.a) * l, { bounce: 0.15 }) && f.t < 0) { f.t = 0; this.hit('day', k); } });
      if (this.#line(b, ...LINES.send, { bounce: 0.3 }) > 80 && !b.on.send) { b.on.send = true; this.plates.send = 1; this.hit('send'); }
      if (b.y > H) { b.y = 560; b.vy = 0; }
      fastest = Math.max(fastest, Math.hypot(b.vx, b.vy));
    }
    // Balls against each other.
    for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) {
      const a = this.balls[i], b = this.balls[j], nx = b.x - a.x, ny = b.y - a.y, d = Math.hypot(nx, ny); if (d >= 2 * R || d < 1e-6) continue;
      const ux = nx / d, uy = ny / d, o = (2 * R - d) / 2, v = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      a.x -= ux * o; a.y -= uy * o; b.x += ux * o; b.y += uy * o; if (v < 0) { const q = v * 0.62; a.vx += ux * q; a.vy += uy * q; b.vx -= ux * q; b.vy -= uy * q; }
    }
    if (Math.abs(T.x - was) > 1e-4 && !T.held) this.hit('hungry', (T.x - THUMB.from) / (THUMB.to - THUMB.from));
    this.quiet = fastest > 14 || D.some((d) => Math.abs(d.w) > 0.25) || this.flaps.some((f) => f.t >= 0) ? 0 : this.quiet + dt;
  }
}
