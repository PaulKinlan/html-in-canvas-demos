// A disclosure whose label breaks into letters. The pill is the <summary> of a native <details>. When it
// opens, the pill turns into characters coloured by its own pixels, and the characters pour down and build
// the panel underneath, each one turning into the real HTML where it lands. Closing sends them back up.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), box = $('recipe'), pill = $('pill'), say = $('say'), status = $('status');
const CW = 9, CH = 13, RAMP = ' .:-=+*#%@';
const copy = document.createElement('canvas'), pic = copy.getContext('2d', { willReadFrequently: true });

// #region cells
// The pill and the panel, cut into cells. Each cell has a character and a colour from the picture under it.
let shown = null, anim = null, lastPaint = 0, at = { x: 0, y: 0 }, run = null;
function sample(ctx, w, h) {
  // Draw the whole details once, copy it into a plain canvas and read that copy. Done once, on the tap.
  if (!put(ctx, box, at.x, at.y, box.offsetWidth, box.offsetHeight)) return null;
  const k = bench.width / w;
  if (copy.width !== bench.width || copy.height !== bench.height) { copy.width = bench.width; copy.height = bench.height; }
  pic.clearRect(0, 0, copy.width, copy.height); pic.drawImage(bench, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const data = pic.getImageData(0, 0, copy.width, copy.height).data;
  const cellOf = (x, y) => {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = 0; yy < CH; yy += 3) for (let xx = 0; xx < CW; xx += 3) {
      const i = (Math.round((y + yy) * k) * copy.width + Math.round((x + xx) * k)) * 4;
      if (data[i + 3] < 20) continue;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; a += data[i + 3]; n++;
    }
    if (!n) return null;
    r /= n; g /= n; b /= n;
    const light = (0.3 * r + 0.59 * g + 0.11 * b) / 255, cover = a / n / 255 * (n / 9);
    return { x, y, r, g, b, ch: RAMP[clamp(Math.round((1 - Math.abs(light - 0.5) * 1.4) * Math.min(1, cover) * (RAMP.length - 1)), 1, RAMP.length - 1)] };
  };
  const pr = { x: at.x + pill.offsetLeft, y: at.y + pill.offsetTop, w: pill.offsetWidth, h: pill.offsetHeight };
  const top = pr.y + pr.h + 6, bottom = at.y + box.offsetHeight;
  const from = [], to = [];
  for (let y = pr.y; y < pr.y + pr.h; y += CH) for (let x = pr.x; x < pr.x + pr.w; x += CW) { const c = cellOf(x, y); if (c) from.push(c); }
  for (let y = top; y < bottom; y += CH) for (let x = at.x; x < at.x + box.offsetWidth; x += CW) { const c = cellOf(x, y); if (c) to.push(c); }
  return { from, to, pill: pr, top };
}
// Each cell of the panel gets a cell of the pill to come from, so the letters pour out of the pill.
function pair(c) {
  return c.to.map((t, i) => {
    const f = c.from[(i * 7919) % c.from.length];
    return { f, t, delay: 0.25 + (t.y - c.top) / 900 + ((t.x * 13) % 17) / 170, landed: false };
  });
}
// #endregion cells

// #region paint
const SPEED = 1.1;
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  at = { x: Math.round((w - box.offsetWidth) / 2), y: 18 };
  ctx.fillStyle = '#141018'; ctx.fillRect(0, 0, w, h);
  if (anim && !anim.cells) {
    anim.cells = sample(ctx, w, h);
    if (!anim.cells) return true;
    anim.pairs = pair(anim.cells);
  }
  if (anim && reducedMotion()) anim.t = 9;
  if (!anim) { put(ctx, box, at.x, at.y, box.offsetWidth, box.offsetHeight); return false; }

  anim.t += dt * SPEED;
  const t = anim.t, open = anim.open, c = anim.cells;
  // How far each panel cell is through its trip. Opening: from the pill down. Closing: from its place up.
  const progress = (p) => open ? clamp((t - p.delay) / 0.55) : clamp((t - (1.4 - p.delay * 0.8)) / 0.5);
  // The panel's own picture shows only where the letters have landed (or haven't left yet, when closing).
  ctx.save();
  ctx.beginPath();
  for (const p of anim.pairs) { const q = progress(p); if (open ? q >= 1 : q <= 0) ctx.rect(p.t.x, p.t.y, CW, CH); }
  ctx.clip();
  // When closing, the panel has already gone from the page, so its cells come from a picture taken while it was open.
  if (open) put(ctx, box, at.x, at.y, box.offsetWidth, box.offsetHeight);
  else put(ctx, anim.snap, at.x, at.y, anim.size.w, anim.size.h);
  ctx.restore();
  // The pill row, unless it's made of letters at the moment.
  const pillLetters = open ? t < 0.75 : t > 0.9;
  if (!pillLetters) { ctx.save(); ctx.beginPath(); ctx.rect(at.x, at.y, box.offsetWidth, c.top - at.y); ctx.clip(); put(ctx, box, at.x, at.y, box.offsetWidth, box.offsetHeight); ctx.restore(); }
  ctx.font = `700 ${CH - 1}px ui-monospace, Menlo, Consolas, monospace`; ctx.textBaseline = 'top';
  // The pill as letters, each one switching on in a wave from the left.
  if (pillLetters) for (const f of c.from) {
    const wave = clamp((open ? t : 2.2 - t) * 5 - (f.x - c.pill.x) / c.pill.w * 2);
    if (wave <= 0) { continue; }
    ctx.fillStyle = `rgb(${f.r | 0},${f.g | 0},${f.b | 0})`; ctx.fillText(f.ch, f.x, f.y);
  }
  // The letters in flight: from a pill cell to a panel cell, with the colour and the character changing on the way.
  let flying = 0;
  for (const p of anim.pairs) {
    const q = progress(p);
    if (q <= 0 || q >= 1) continue;
    flying++;
    const e = open ? q * q * (3 - 2 * q) : 1 - (1 - q) * (1 - q) * (1 + 2 * q);
    const a = open ? p.f : p.t, b = open ? p.t : p.f, s = open ? e : 1 - e;
    const x = lerp(a.x, b.x, open ? e : q * q), y = lerp(a.y, b.y, open ? e : q * q) - Math.sin(Math.PI * (open ? e : q)) * 30;
    ctx.fillStyle = `rgb(${lerp(p.f.r, p.t.r, s) | 0},${lerp(p.f.g, p.t.g, s) | 0},${lerp(p.f.b, p.t.b, s) | 0})`;
    ctx.fillText(s > 0.5 ? p.t.ch : p.f.ch, x, y);
  }
  if (run) { const n = performance.now(); run.gap = Math.max(run.gap, n - run.last); run.last = n; run.paints++; run.letters = Math.max(run.letters, flying); }
  // Hold the panel's hit box on the live details whatever was drawn last.
  if (!open) { ctx.save(); ctx.globalAlpha = 0; put(ctx, box, at.x, at.y, box.offsetWidth, box.offsetHeight); ctx.restore(); }
  if (t > 2.4) {
    // Opened: keep the cells and a picture of the open panel for the trip back. Closed: let the picture go.
    if (open) { shown?.snap?.close?.(); shown = { cells: c, pairs: anim.pairs, snap: bench.captureElementImage?.(box), size: { w: box.offsetWidth, h: box.offsetHeight } }; }
    else { anim.snap?.close?.(); shown = null; }
    anim = null; end();
  }
  return true;
});
// #endregion paint

// #region toggle
box.addEventListener('toggle', () => {
  if (box.open) anim = { open: true, t: 0, cells: null };
  // Closing before the opening has finished, or with nothing kept: no letters, just close.
  else anim = shown?.snap ? { open: false, t: 0, cells: shown.cells, pairs: shown.pairs, snap: shown.snap, size: shown.size } : null;
  if (anim && !box.open) shown = null;
  say.value = box.open ? 'The recipe is open.' : 'The recipe is closed.';
  begin(); stage.request();
});
// #endregion toggle

function begin() { const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0, letters: 0 }; }
function end() {
  if (!run) return;
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last change: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms, up to ${run.letters} letters in the air.`;
    window.__gfx?.report?.('ascii-pill', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap), letters: run.letters });
  }
  run = null;
}
if (stage.plain) status.textContent = 'Without the API the recipe is an ordinary details element.';
window.__pill = { get anim() { return anim; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const DETAILS = '<details id="fd" drawable style="width:180px;background:#eee"><summary>More</summary><p style="margin:0;height:80px;background:#c33">Inside</p></details>';
const tests = [
  { name: 'Opening a drawn details makes its picture taller', expect: 'pass', why: 'Read getElementImageDefaultSize() of a drawn details element before and after setting open',
    run: async () => {
      const f = fixtureCanvas(testStage(), DETAILS, 220, 160), d = f.cv.querySelector('#fd');
      await frame(); await frame();
      const draw = () => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(d, 0, 0, d.offsetWidth, d.offsetHeight); r(); }, { once: true }); f.cv.requestPaint(); });
      await draw();
      const shut = f.cv.getElementImageDefaultSize(d).height;
      d.open = true; await frame(); await draw();
      const open = f.cv.getElementImageDefaultSize(d).height;
      return need(open > shut + 60, `Shut: ${Math.round(shut)} px tall. Open: ${Math.round(open)} px.`);
    } },
  { name: 'One draw clipped to many small rectangles shows only those cells', expect: 'pass', why: 'Draw a red block clipped to a chequerboard of 9 by 13 cells, copy it, and read a cell inside the clip and the cell beside it',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div id="fb" drawable style="width:180px;height:104px;background:#c33"></div>', 200, 120), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.beginPath(); for (let y = 0; y < 104; y += 13) for (let x = 0; x < 180; x += 9) if (((x / 9) + (y / 13)) % 2 === 0) f.ctx.rect(x, y, 9, 13); f.ctx.clip(); f.ctx.drawElementImage(b, 0, 0, 180, 104); r(); }, { once: true }); f.cv.requestPaint(); });
      await frame();
      const cp = document.createElement('canvas'); cp.width = f.cv.width; cp.height = f.cv.height;
      const g = cp.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const k = f.cv.width / 200, a = g.getImageData(Math.round(4 * k), Math.round(6 * k), 1, 1).data[3], z = g.getImageData(Math.round(13 * k), Math.round(6 * k), 1, 1).data[3];
      return need(a > 200 && z < 10, `Alpha in a clipped-in cell: ${a}. In the cell beside it: ${z}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
