// heat.js: the temperature of a sheet, in degrees, on a coarse grid. It runs in plain script and not on
// the GPU, because the page has to ask "how warm is it here?" on each press, and asking a GPU is slow.
// #region heat
export const SKIN = 35.5, TURNS = 26, CLEAR = 31;   // the ink starts to change at TURNS and is clear at CLEAR
const STEP = 0.004, SPREAD = 260, LOSS = 0.09;      // seconds, square pixels a second, and the part lost to the room each second

export class Heat {
  constructor(width, height, room, cell = 4) {
    this.cell = cell; this.w = Math.ceil(width / cell); this.h = Math.ceil(height / cell); this.room = room; this.loss = 1; this.owed = 0;
    this.now = new Float32Array(this.w * this.h).fill(room); this.next = this.now.slice();
  }
  /** Warm a round patch towards a temperature. rate is how much of the gap closes each second. */
  touch(x, y, radius, to, rate, dt) {
    const { cell, w, h, now } = this, r = radius * 2 / cell, cx = x / cell - 0.5, cy = y / cell - 0.5, near = 1 / (radius / cell) ** 2;
    for (let j = Math.max(0, Math.ceil(cy - r)); j <= Math.min(h - 1, cy + r); j++) for (let i = Math.max(0, Math.ceil(cx - r)); i <= Math.min(w - 1, cx + r); i++) {
      const d = ((i - cx) ** 2 + (j - cy) ** 2) * near, k = j * w + i;
      now[k] += (to - now[k]) * (1 - Math.exp(-rate * dt * Math.exp(-d * d)));
    }
  }
  /** Heat spreads to its neighbours and leaks into the room, in steps of real time. Says if anyone could see it change. */
  run(dt) {
    const { w, h } = this, spread = SPREAD * STEP / this.cell ** 2, lost = LOSS * this.loss * STEP;
    this.owed = Math.min(0.12, this.owed + dt);
    let most = 0, hot = this.room;
    for (; this.owed >= STEP; this.owed -= STEP) {
      const a = this.now, b = this.next; most = 0;
      for (let j = 0, k = 0; j < h; j++) {
        const up = j ? -w : 0, down = j < h - 1 ? w : 0;
        for (let i = 0; i < w; i++, k++) {
          const t = a[k], d = (a[i ? k - 1 : k] + a[i < w - 1 ? k + 1 : k] + a[k + up] + a[k + down] - 4 * t) * spread + (this.room - t) * lost;
          b[k] = t + d; if (d > most) most = d; else if (-d > most) most = -d; if (t > hot) hot = t;
        }
      }
      this.now = b; this.next = a;
    }
    return most > 0.00004 && hot > TURNS - 1.5;
  }
  /** The room changes, and the sheet goes with it over about half a second. */
  follow(to, dt) {
    const d = (to - this.room) * (Math.abs(to - this.room) < 0.02 ? 1 : 1 - Math.exp(-dt * 6));
    if (d) { this.room += d; for (let i = 0; i < this.now.length; i++) this.now[i] = Math.min(SKIN, this.now[i] + d); }
    return d !== 0;
  }
  at(x, y) { const { w, h, cell } = this; return this.now[Math.max(0, Math.min(h - 1, Math.floor(y / cell))) * w + Math.max(0, Math.min(w - 1, Math.floor(x / cell)))]; }
}
// #endregion heat
