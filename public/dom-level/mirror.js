// mirror.js: a mirror on the wall is a canvas of its own inside the level's canvas. It draws its children
// back to front with drawElementImage() under a flipped transform, so the words read the wrong way round
// and their hit boxes are flipped with them. The outer canvas then uploads the whole mirror as one element.

// #region mirror
export function mirror(glass) {
  const ctx = glass.getContext('2d');
  let w = 0, h = 0;
  const draw = () => {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const cw = glass.clientWidth, ch = glass.clientHeight;
    if (!cw || !ch) return;
    const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (bw !== w || bh !== h) { glass.width = w = bw; glass.height = h = bh; }
    ctx.reset();
    ctx.scale(dpr, dpr);
    // The glass: dark silver, lighter towards the top, with the room behind you as a faint blur of warm light.
    const g = ctx.createLinearGradient(0, 0, cw * 0.3, ch);
    g.addColorStop(0, '#5b6a78'); g.addColorStop(0.45, '#26313c'); g.addColorStop(1, '#10161d');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    const r = ctx.createRadialGradient(cw * 0.7, ch * 0.25, 4, cw * 0.7, ch * 0.25, ch * 0.7);
    r.addColorStop(0, 'rgba(255, 190, 120, 0.22)'); r.addColorStop(1, 'rgba(255, 190, 120, 0)');
    ctx.fillStyle = r; ctx.fillRect(0, 0, cw, ch);
    // Back to front: everything inside is drawn flipped left to right.
    ctx.save();
    ctx.translate(cw, 0);
    ctx.scale(-1, 1);
    // offsetTop reads 0 for every child of a canvas inside a canvas (measured in the test browser), so the
    // children are stacked here from their sizes and margins, as block layout would.
    let y = 0, below = 0;
    for (const child of glass.children) {
      if (!child.offsetWidth) continue;
      const cs = getComputedStyle(child), top = parseFloat(cs.marginTop) || 0, left = parseFloat(cs.marginLeft) || 0;
      y += Math.max(top, below);
      try { ctx.drawElementImage(child, left, y, child.offsetWidth, child.offsetHeight); } catch { /* not painted yet: the next paint event draws it */ }
      y += child.offsetHeight;
      below = parseFloat(cs.marginBottom) || 0;
    }
    ctx.restore();
    // A streak of light across the glass, which isn't flipped.
    const s = ctx.createLinearGradient(0, 0, cw, ch * 0.6);
    s.addColorStop(0.30, 'rgba(255,255,255,0)'); s.addColorStop(0.36, 'rgba(255,255,255,0.13)'); s.addColorStop(0.42, 'rgba(255,255,255,0)');
    ctx.fillStyle = s; ctx.fillRect(0, 0, cw, ch);
  };
  glass.addEventListener('paint', draw);
  glass.requestPaint?.();
  return { draw };
}
// #endregion mirror
