// shred-strips.js: strips of paper cut from a copy of an element's picture, hanging under a line and
// swaying. Used by /shredder/. The copy is a plain canvas made with drawImage() from the drawable canvas,
// so every frame here is drawImage() calls and no drawElementImage().
//
//   const strips = makeStrips(16)            one record per strip: its sway and its fall
//   drawStrips(ctx, copy, k, strips, {        draw them
//     x, y,          where the top of the strips hangs, in CSS pixels
//     W, H,          the element's size in CSS pixels
//     out,           how much of the element has come out under the line, in CSS pixels
//     t,             seconds, for the sway
//     sway,          0 for still strips
//   })
//   stepFall(strips, dt)                      move strips that have been let go
//   letGo(strips, rand)                       start them falling

// #region strips
export function makeStrips(n) {
  return Array.from({ length: n }, (_, i) => ({
    i, phase: i * 1.7 + (i % 3) * 0.6, speed: 1.3 + (i % 5) * 0.17,
    dy: 0, vy: 0, dx: 0, vx: 0, spin: 0, alpha: 1,
  }));
}

export function drawStrips(ctx, copy, k, strips, { x, y, W, H, out, t = 0, sway = 1, seg = 12 }) {
  if (out <= 0.5) return 0;
  const n = strips.length, sw = W / n;
  let calls = 0;
  for (const s of strips) {
    if (s.alpha <= 0.01) continue;
    const sx = s.i * sw;
    const spread = (s.i - (n - 1) / 2) / n;                         // outer strips lean out a little
    ctx.save();
    ctx.globalAlpha = s.alpha;
    ctx.translate(x + sx + s.dx, y + s.dy);
    if (s.spin) ctx.rotate(s.spin);
    for (let d = 0; d < out; d += seg) {
      const h = Math.min(seg, out - d), f = (d + h / 2) / Math.max(out, 60);
      const dx = sway * Math.sin(t * s.speed + s.phase + d * 0.025) * 7 * f ** 1.5 + spread * 26 * f ** 1.2 * sway + spread * 10 * f;
      // The bottom edge went in first, so the row at the line is H - out and the end of the strip is row H.
      const row = H - out + d;
      ctx.drawImage(copy, Math.round(sx * k), Math.round(row * k), Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(h * k)),
        dx, d, sw - 1.2, h + 0.6);
      calls++;
      // A curl: each strip is a little darker on one side.
      ctx.fillStyle = s.i % 2 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(dx + sw * 0.55, d, sw * 0.45 - 1.2, h + 0.6);
    }
    ctx.restore();
  }
  return calls;
}

export function letGo(strips, rand = Math.random) {
  for (const s of strips) { s.vy = 40 + rand() * 120; s.vx = (rand() - 0.5) * 60; s.spinV = (rand() - 0.5) * 0.8; }
}
export function stepFall(strips, dt, floor = 260) {
  let moving = false;
  for (const s of strips) {
    if (s.alpha <= 0.01) continue;
    s.vy += 1400 * dt;
    s.dy += s.vy * dt; s.dx += s.vx * dt; s.spin += (s.spinV ?? 0) * dt;
    if (s.dy > floor * 0.4) s.alpha = Math.max(0, s.alpha - dt * 2.2);
    moving = true;
  }
  return moving;
}
// #endregion strips
