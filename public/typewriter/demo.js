// A textarea in a typewriter. Each character is drawn as its own piece of the textarea's picture, a little off
// and a little faint, and the carriage follows the caret. The machine's own keys are buttons that type without focus.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, fixtureCanvas, reducedMotion } from '/lib/stage-2d.js';
import { bake } from './art.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('machine'), paper = $('paper'), shield = $('shield'), keys = $('keys');
const COLS = 64, BELL = 56, LH = 26, PADX = 46, PADY = 40, ROWS_ON_PAPER = 30;

// #region cells
// The width of one letter, from the textarea's own font. With no wrapping every character is one cell.
let cw = 10;
function measure() {
  const g = document.createElement('canvas').getContext('2d'), s = getComputedStyle(paper);
  g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  ruler = g; cw = g.measureText('M'.repeat(40)).width / 40;
  const width = `${Math.ceil(COLS * cw)}px`;
  if (paper.style.width !== width) paper.style.width = width;
}
/** Row and column of a place in the text. */
function at(text, i) { const before = text.slice(0, i), row = before.split('\n').length - 1; return [row, i - (before.lastIndexOf('\n') + 1)]; }
/** A line that has letters wider than a cell (Japanese, emoji, IME text) is drawn whole, as one piece. */
const plain = (line) => /^[\x20-\x7e\u00a0-\u024f]*$/.test(line);
/** How far along a line a place is, in cells. Wide letters are measured. */
let ruler = null;
const cells = (line, c) => plain(line) ? c : ruler.measureText(line.slice(0, c)).width / cw;
// The same letter in the same place always gets the same strike.
function hash(a, b, c) { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
// #endregion cells

// #region strike
let ox = 0, oy = 0, s = 1;                      // where the sheet is drawn and at what scale
// Striking a full page takes about 1,300 draws, which is too many for every frame of a moving carriage. So a line is struck
// once, when it changes: on this canvas, before anything else is drawn on it, and then copied to a plain canvas.
const ink = document.createElement('canvas'), inkCtx = ink.getContext('2d');
let struck = [], dpr = 1, inkKey = '';
function typeset(ctx, W, H) {
  dpr = canvas.width / W; const k = s * dpr, w = Math.ceil(paper.offsetWidth * k), h = Math.ceil(paper.offsetHeight * k), key = `${w}:${h}:${k}:${cw}`;
  if (inkKey !== key) { inkKey = key; ink.width = w; ink.height = h; struck = []; }
  const lines = paper.value.split('\n').slice(0, ROWS_ON_PAPER), dirty = [];
  // A line with an IME in it is always struck again, because the underline can change when the text doesn't.
  for (let r = 0; r < Math.max(lines.length, struck.length); r++) if (lines[r] !== struck[r] || !plain(lines[r] ?? '')) dirty.push(r);
  const band = LH * s + 4, fit = Math.max(1, Math.floor(H / band));
  for (let i = 0; i < dirty.length; i += fit) for (let from = 0; from < paper.offsetWidth; from += W / s) {
    const rows = dirty.slice(i, i + fit), cells = [Math.max(0, Math.floor((from - PADX) / cw) - 1), Math.ceil((from + W / s - PADX) / cw) + 1];
    ctx.clearRect(0, 0, W, H);
    rows.forEach((r, n) => { ctx.save(); ctx.beginPath(); ctx.rect(0, n * band, W, band); ctx.clip(); ctx.translate(-from * s, n * band + 2); ctx.scale(s, s); ctx.translate(0, -PADY - r * LH); strikeLine(ctx, lines[r] ?? '', r, ...cells); ctx.restore(); });
    rows.forEach((r, n) => { const x = Math.round(from * k), y = (PADY + r * LH) * k - 2 * dpr, bh = band * dpr; inkCtx.save(); inkCtx.beginPath(); inkCtx.rect(x, y + 2 * dpr, canvas.width, LH * k); inkCtx.clip(); inkCtx.clearRect(x, y, canvas.width, bh); inkCtx.drawImage(canvas, 0, n * bh, canvas.width, bh, x, y, canvas.width, bh); inkCtx.restore(); });
  }
  if (dirty.length) ctx.clearRect(0, 0, W, H);
  struck = missed ? [] : lines;
}
function strikeLine(ctx, line, r, left, right) {
  const y = PADY + r * LH;
  if (!plain(line)) { piece(ctx, PADX, y, paper.offsetWidth - PADX, LH, PADX, y); return; }
  for (let c = left; c < Math.min(right, line.length); c++) {
    const code = line.charCodeAt(c); if (code === 32) continue;
    // Each strike: up to 0.7 px sideways, 1.1 px up or down, a slight tilt, and how hard it hit.
    const x = PADX + c * cw, k1 = hash(r, c, code), k2 = hash(c, code, r), k3 = hash(code, r, c);
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.55 * Math.pow(k3, 0.3);
    ctx.translate(x + cw / 2 + (k1 - 0.5) * 1.4, y + LH / 2 + (k2 - 0.5) * 2.2); ctx.rotate((k1 - k2) * 0.07);
    piece(ctx, x, y, cw, LH, -cw / 2, -LH / 2);
    // Some keys hit twice, very slightly apart, and come out heavier.
    if (k3 > 0.88) { ctx.globalAlpha = 0.35; piece(ctx, x, y, cw, LH, -cw / 2 + 0.4, -LH / 2 + 0.2); }
    ctx.restore();
  }
}
function drawSheet(ctx, bottom) {
  const text = paper.value, lines = text.split('\n'), w = paper.offsetWidth, h = paper.offsetHeight;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, canvas.clientWidth, bottom); ctx.clip();
  ctx.translate(ox, oy); ctx.scale(s, s);
  // The sheet, standing away from the wall, with the light from the window falling across it.
  ctx.shadowColor = 'rgba(10,8,4,0.55)'; ctx.shadowBlur = 34 * dpr; ctx.shadowOffsetX = 12 * dpr; ctx.shadowOffsetY = 14 * dpr; ctx.fillStyle = '#f9f5ea'; ctx.fillRect(0, 0, w, h); ctx.shadowColor = 'transparent';
  const sun = ctx.createLinearGradient(-ox / s, 0, (canvas.clientWidth - ox) / s, 0); sun.addColorStop(0, '#fffdf6'); sun.addColorStop(0.55, '#f8f2e4'); sun.addColorStop(1, '#e3d9c5'); ctx.fillStyle = sun; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = grain(ctx); ctx.fillRect(0, 0, w, h);
  // The top edge curls back a little.
  const curl = ctx.createLinearGradient(0, 0, 0, 34); curl.addColorStop(0, 'rgba(95,75,45,0.20)'); curl.addColorStop(0.3, 'rgba(95,75,45,0.06)'); curl.addColorStop(0.6, 'rgba(255,255,255,0.18)'); curl.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = curl; ctx.fillRect(0, 0, w, 34);
  // Selected cells, behind the letters.
  const [a, b] = [paper.selectionStart, paper.selectionEnd];
  if (b > a) {
    const [r0, c0] = at(text, a), [r1, c1] = at(text, b); ctx.fillStyle = 'rgba(80,140,255,0.28)';
    for (let r = r0; r <= r1; r++) { const line = lines[r] ?? '', from = r === r0 ? cells(line, c0) : 0, to = r === r1 ? cells(line, c1) : cells(line, line.length) + 1; ctx.fillRect(PADX + from * cw, PADY + r * LH, (to - from) * cw, LH); }
  }
  // The struck letters, from the copy that typeset() keeps.
  ctx.drawImage(ink, 0, 0, ink.width / (s * dpr), ink.height / (s * dpr));
  // It lies round the roller at the bottom, so it bends away from the light there.
  const y0 = (bottom - oy) / s, bend = ctx.createLinearGradient(0, y0 - 62 * unit / s, 0, y0); for (const [o, c] of [[0, 'rgba(60,40,20,0)'], [0.22, 'rgba(60,40,20,0.05)'], [0.45, 'rgba(60,40,20,0.03)'], [0.66, 'rgba(50,34,18,0.12)'], [0.86, 'rgba(36,24,12,0.42)'], [1, 'rgba(20,12,6,0.80)']]) bend.addColorStop(o, c);
  ctx.fillStyle = bend; ctx.fillRect(0, y0 - 62 * unit / s, w, 64 * unit / s);
  // Draw the whole textarea once more with nothing showing. Its hit box is then the whole sheet again,
  // so a tap anywhere on it puts the caret there. (A draw with a source rectangle leaves a hit box the size of the piece.)
  ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip();
  try { ctx.drawElementImage(paper, 0, 0, w, h); } catch {}
  ctx.restore();
}
let missed = false;
function piece(ctx, sx, sy, sw, sh, dx, dy) { try { ctx.drawElementImage(paper, sx, sy, sw, sh, dx, dy, sw, sh); } catch { missed = true; } }
let pattern = null;
function grain(ctx) {
  if (pattern) return pattern;
  const g = document.createElement('canvas'); g.width = g.height = 96; const x = g.getContext('2d');
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '120,100,70' : '255,255,255'},${Math.random() * 0.08})`; x.fillRect(Math.random() * 96, Math.random() * 96, 1 + Math.random() * 2, 1); }
  return (pattern = ctx.createPattern(g, 'repeat'));
}
// #endregion strike

// #region machine
let col = 0, row = 0, shake = 0, last = 0;
const strikes = [];                              // { bar, t }: a typebar on its way to the paper
const BARS = 30;
let unit = 1, art = null, artKey = '';             // the pictures from art.js, made again when the size changes
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; missed = false;
  const [tr, c] = at(paper.value, paper.selectionDirection === 'backward' ? paper.selectionStart : paper.selectionEnd), tc = cells(paper.value.split('\n')[tr], c);
  const k = reducedMotion() ? 1 : Math.min(1, dt * 16);
  col += (tc - col) * k; row += (tr - row) * k; shake = Math.max(0, shake - dt * 3);
  if (Math.abs(tc - col) < 0.004) col = tc; if (Math.abs(tr - row) < 0.004) row = tr;
  s = Math.max(0.66, Math.min(1, W / 560)); const printX = W / 2, platen = Math.round(H * 0.437), wob = Math.sin(now / 18) * 5 * shake; unit = Math.min(W / 388, H * 0.54 / 312);
  ox = printX - (PADX + col * cw + cw / 2) * s + wob; oy = platen - 7 - (PADY + (row + 1) * LH) * s;
  const top = platen + 17 * unit, axis = platen - 9 * unit;

  typeset(ctx, W, H);
  const long = paper.offsetWidth * s / unit, key = [W, H, dpr, Math.round(long)].join(); if (artKey !== key) { artKey = key; art = bake({ W, H, unit, long, dpr }); }
  if (art) ctx.drawImage(art.wall.c, 0, 0, W, H);
  // The carriage: the roller, its two knobs and the plate behind. It slides, and the knobs turn as the paper feeds.
  if (art) { ctx.save(); ctx.shadowColor = 'rgba(8,6,3,0.6)'; ctx.shadowBlur = 22 * dpr; ctx.shadowOffsetX = 9 * dpr; ctx.shadowOffsetY = 12 * dpr; ctx.drawImage(art.carriage.c, ox - 90 * unit, axis - 80 * unit, art.carriage.w, art.carriage.h); ctx.restore(); }
  else { ctx.fillStyle = '#1c1c1c'; ctx.fillRect(ox - 20, axis - 25 * unit, paper.offsetWidth * s + 40, 50 * unit); }
  if (row !== tr) for (const x of [ox - 48 * unit, ox + (long + 26) * unit]) for (let i = 0; i < 7; i++) { const a = ((i / 7 + row * 0.9) % 1 + 1) % 1 * Math.PI - Math.PI / 2; ctx.strokeStyle = `rgba(255,255,255,${0.35 * Math.cos(a)})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, axis + Math.sin(a) * 21 * unit); ctx.lineTo(x + 22 * unit, axis + Math.sin(a) * 21 * unit); ctx.stroke(); }
  drawSheet(ctx, top + 5);
  lever(ctx, ox - 18 * unit, axis - 22 * unit);
  ribbon(ctx, printX, platen, top);
  if (art) ctx.drawImage(art.body.c, printX - art.body.w / 2, top, art.body.w, art.body.h);
  else { ctx.fillStyle = '#17514d'; ctx.beginPath(); ctx.roundRect(printX - 190 * unit, top, 380 * unit, H, 30); ctx.fill(); }
  plate(ctx, printX, top + 91 * unit);
  // The type. Each bar lies in the opening with its head at the edge, and swings up to one place on the paper.
  const rest = (i) => { const a = Math.PI * (0.10 + 0.80 * i / (BARS - 1)); return [printX - Math.cos(a) * 84 * unit, top + (-6 + Math.sin(a) * 66) * unit, printX - Math.cos(a) * 26 * unit, top + (2 + Math.sin(a) * 18) * unit, a]; };
  for (let i = 0; i < BARS; i++) if (!strikes.some((q) => q.bar === i)) bar(ctx, ...rest(i), 0);
  for (let i = strikes.length - 1; i >= 0; i--) {
    const st = strikes[i], t = (now - st.t) / 110; if (t > 1) { strikes.splice(i, 1); continue; }
    const up = Math.sin(Math.min(1, t) * Math.PI), [x0, y0, x1, y1, a] = rest(st.bar);
    // The ribbon jumps up in front of the paper at the same moment.
    ctx.fillStyle = '#121113'; ctx.fillRect(printX - 17 * unit, platen + (6 - 21 * up) * unit, 34 * unit, 8 * unit); ctx.fillStyle = '#a3201c'; ctx.fillRect(printX - 17 * unit, platen + (14 - 21 * up) * unit, 34 * unit, 4 * unit);
    bar(ctx, x0 + (printX - x0) * up, y0 + (platen + 3 - y0) * up, x1, y1, a, up);
  }
  // An empty box over the machine takes taps meant for the part of the sheet behind the roller.
  ctx.save(); ctx.globalAlpha = 0; try { ctx.drawElementImage(shield, 0, top + 6, W, H - top - 6); } catch {} ctx.restore();
  drawKeys(ctx, W, H, top);
  const moving = col !== tc || row !== tr || strikes.length > 0 || shake > 0 || missed;
  if (moving) canvas.toggleAttribute('data-moved');
  return moving;
});
/** A polished stroke: a dark edge, the metal, and a bright line along the side nearest the window. */
function rod(ctx, path, w, light = '#f4f6f7', mid = '#9aa1a6') {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [c, k, dx, dy] of [['#23282b', 1.25, 0.4, 0.8], [mid, 1, 0, 0], [light, 0.34, -w * 0.12, -w * 0.18]]) { ctx.save(); ctx.translate(dx, dy); ctx.strokeStyle = c; ctx.lineWidth = w * k; ctx.stroke(path); ctx.restore(); }
}
function lever(ctx, x, y) {
  const u = unit, p = new Path2D(); p.moveTo(x, y); p.bezierCurveTo(x - 16 * u, y - 30 * u, x - 34 * u, y - 44 * u, x - 66 * u, y - 40 * u);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 9 * dpr; ctx.shadowOffsetX = 5 * dpr; ctx.shadowOffsetY = 8 * dpr; ctx.strokeStyle = '#555'; ctx.lineWidth = 7 * u; ctx.lineCap = 'round'; ctx.stroke(p); ctx.restore(); rod(ctx, p, 7 * u);
  const g = ctx.createRadialGradient(x - 68 * u, y - 44 * u, 1, x - 66 * u, y - 40 * u, 10 * u); g.addColorStop(0, '#fffdf2'); g.addColorStop(0.35, '#eadfc4'); g.addColorStop(1, '#8c7d5e'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x - 66 * u, y - 40 * u, 11 * u, 8 * u, 0.1, 0, 7); ctx.fill();
  const s = ctx.createRadialGradient(x - 2 * u, y - 3 * u, 0, x, y, 8 * u); s.addColorStop(0, '#fff'); s.addColorStop(0.5, '#aab0b4'); s.addColorStop(1, '#3a4044'); ctx.fillStyle = s; ctx.beginPath(); ctx.arc(x, y, 7.5 * u, 0, 7); ctx.fill();
}
/** The ribbon comes up from a spool on each side, and a clear plastic guide holds the paper on both sides of the type. */
function ribbon(ctx, x, y, top) {
  const u = unit; for (const d of [-1, 1]) {
    for (const [c, w, o] of [['#0f0e10', 9, 0], ['#8e1d1a', 3.4, 6]]) { ctx.strokeStyle = c; ctx.lineWidth = w * u; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(x + d * 16 * u, y + (10 + o * 0.7) * u); ctx.lineTo(x + d * 96 * u, top + (22 + o) * u); ctx.stroke(); }
    ctx.save(); ctx.translate(x + d * 40 * u, y + 5 * u); ctx.fillStyle = 'rgba(235,248,250,0.26)'; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.roundRect(-22 * u, -7 * u, 44 * u, 19 * u, 3 * u); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.moveTo(-15 * u, -6 * u); ctx.lineTo(-7 * u, -6 * u); ctx.lineTo(-15 * u, 11 * u); ctx.lineTo(-21 * u, 11 * u); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,40,0.55)'; ctx.lineWidth = 0.7; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * cw * s, -7 * u); ctx.lineTo(i * cw * s, (i ? -4 : -2) * u); ctx.stroke(); } ctx.restore();
    const f = new Path2D(); f.moveTo(x + d * 15 * u, top + 8 * u); f.lineTo(x + d * 15 * u, y + 6 * u); rod(ctx, f, 3.6 * u);
  }
}
function plate(ctx, x, y) {
  const u = unit, g = ctx.createLinearGradient(x - 60 * u, y - 7 * u, x + 60 * u, y + 7 * u); g.addColorStop(0, '#f6f2e6'); g.addColorStop(0.45, '#b9b6ac'); g.addColorStop(0.55, '#efeadb'); g.addColorStop(1, '#8f8c83');
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 3 * dpr; ctx.shadowOffsetY = 1.5 * dpr; ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - 43 * u, y - 5.5 * u, 86 * u, 11 * u, 5.5 * u); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#17403d'; ctx.font = `italic 700 ${8.6 * u}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Sixty-Four', x, y + 0.6 * u);
}
/** One typebar, from its head to its hinge. The head is a block with the letter cut into it. */
function bar(ctx, x0, y0, x1, y1, a, up) {
  const u = unit, w = (2.1 + up * 1.4) * u; ctx.lineCap = 'butt';
  for (const [c, k, o] of [['#0b0d0e', 1.9, 0.7], [up ? '#c9ced1' : '#767d81', 1, 0], [up ? '#fff' : '#c4cacd', 0.35, -0.5]]) { ctx.strokeStyle = c; ctx.lineWidth = w * k; ctx.beginPath(); ctx.moveTo(x0 + o * u, y0 + o * u); ctx.lineTo(x1 + o * u, y1 + o * u); ctx.stroke(); }
  ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.atan2(y0 - y1, x0 - x1) + Math.PI / 2); const k = u * (1 + up * 0.6), g = ctx.createLinearGradient(-3 * k, 0, 3 * k, 0); g.addColorStop(0, '#f7f9fa'); g.addColorStop(0.4, '#a3aaae'); g.addColorStop(1, '#454b4f'); ctx.fillStyle = '#0b0d0e'; ctx.fillRect(-3.4 * k, -4.4 * k, 7.4 * k, 10 * k); ctx.fillStyle = g; ctx.fillRect(-3 * k, -5 * k, 6 * k, 9 * k); ctx.fillStyle = 'rgba(20,24,26,0.6)'; ctx.fillRect(-1.6 * k, -3.6 * k, 3.2 * k, 1 * k); ctx.fillRect(-1.6 * k, 0.4 * k, 3.2 * k, 1 * k); ctx.restore();
}
// #endregion machine

// #region keys
const ROWS = ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm,.?'];
const keyEls = [];
for (const [r, chars] of ROWS.entries()) for (const ch of chars) keyEls.push(key(ch, ch.toUpperCase(), r));
keyEls.push(key('back', 'BACK', 3, 'ret'), key(' ', 'SPACE', 3, 'wide'), key('\n', 'RETURN', 3, 'ret'));
function key(value, label, r, kind = '') {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: `key ${kind}`, textContent: label, tabIndex: -1 });
  b.setAttribute('drawable', ''); b.setAttribute('aria-label', value === ' ' ? 'space' : value === '\n' ? 'return' : value === 'back' ? 'backspace' : label);
  // Cancelling pointerdown keeps focus where it is, so a phone doesn't open its keyboard.
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('down'); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => b.classList.remove('down'));
  b.addEventListener('click', () => typeKey(value));
  keys.append(b);
  return { b, r, value };
}
function drawKeys(ctx, W, H, top) {
  const u = unit, pitch = 33.3 * u, size = 31.8 * u, rowH = 43 * u, y0 = top + 121 * u, stagger = [0, 0.35, 0.7];
  let i = 0;
  for (const r of [0, 1, 2]) for (let c = 0; c < 10; c++) place(ctx, keyEls[i++].b, W / 2 - 5.35 * pitch + (pitch - size) / 2 + (c + stagger[r]) * pitch, y0 + r * rowH, size, size, true);
  const k = 32.4 / 46 * u; let x = W / 2 - (96 + 270 + 96 + 12) * k / 2;
  for (const { b } of keyEls.slice(30)) { const w = b.offsetWidth * k; place(ctx, b, x, y0 + 3 * rowH + 2 * u, w, size, false); x += w + 6 * k; }
}
/** A key: its arm and shadow in the well, the metal side of it, and then the button on top. A pressed key is closer to its shadow. */
function place(ctx, b, x, y, w, h, round) {
  const u = unit, down = b.classList.contains('down') || b.matches(':active') ? 4.5 * u : 0, r = h / 2, cy = y + r;
  if (round) { const arm = new Path2D(); arm.moveTo(x + w / 2, cy + 6 * u); arm.lineTo(x + w / 2, cy + 34 * u); ctx.globalAlpha = 0.55; rod(ctx, arm, 3 * u, '#aeb6ba', '#5d666a'); ctx.globalAlpha = 1; }
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = (9 - down) * dpr; ctx.shadowOffsetX = (6 * u - down) * 0.7 * dpr; ctx.shadowOffsetY = (11 * u - down * 1.6) * dpr;
  const side = ctx.createLinearGradient(x, 0, x + w, 0); side.addColorStop(0, '#dfe4e6'); side.addColorStop(0.25, '#7c8589'); side.addColorStop(0.7, '#2f373a'); side.addColorStop(1, '#596266'); ctx.fillStyle = side; ctx.beginPath(); ctx.roundRect(x, y + down + 4 * u, w, h, r); ctx.fill(); ctx.restore();
  try { ctx.drawElementImage(b, x, y + down, w, h); } catch { missed = true; }
}

// Typing: by the keyboard into the textarea, or by the machine's keys. Both go through strike().
let audio = null, soundOn = true;
const say = (t) => { $('status').textContent = t; };
const fits = (text) => { const l = text.split('\n'); return l.length <= ROWS_ON_PAPER && l.every((x) => x.length <= COLS); };
const roomFor = (text) => text.split('\n').length <= ROWS_ON_PAPER, FULL = `The sheet is full. It holds ${ROWS_ON_PAPER} lines.`;
const withText = (data) => paper.value.slice(0, paper.selectionStart) + data + paper.value.slice(paper.selectionEnd);
function jam(text) { shake = 1; sound('jam'); say(text); stage.request(); return false; }
function hit(data) { for (const ch of data.slice(0, 8)) strikes.push({ bar: (ch.charCodeAt(0) * 7) % BARS, t: performance.now() }); sound(data === ' ' ? 'space' : 'strike'); }
/** Something is about to be typed. Strike it, or return false if the paper has no room. */
let word = 0;                                    // the length of the word a phone keyboard is composing
function strike(kind, data = '') {
  stage.request(); say('');
  if (kind === 'insertCompositionText') { if (data.length > word) hit(data.slice(word)); else if (data.length < word) sound('space'); word = data.length; return true; }
  if (kind === 'insertLineBreak') { if (!fits(withText('\n'))) return jam(FULL); sound('return'); return true; }
  if (kind.startsWith('insert')) { if (!fits(withText(data))) return jam(roomFor(withText(data)) ? `The keys jammed. A line holds ${COLS} characters. Press return.` : FULL); hit(data); }
  else if (kind.startsWith('delete')) sound('space');
  return true;
}
/** Break long lines at the margin, at a space where there is one. */
const wrap = (text) => text.split('\n').flatMap((l) => { const out = []; while (l.length > COLS) { let i = l.lastIndexOf(' ', COLS); if (i < 1) i = COLS; out.push(l.slice(0, i)); l = l.slice(i).replace(/^ /, ''); } return [...out, l]; }).join('\n');
paper.addEventListener('beforeinput', (e) => {
  let data = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
  if (e.inputType === 'insertFromPaste' && !fits(withText(data))) {
    // A pasted line that's too long is broken at the margin. Typed again as text, so undo still works.
    e.preventDefault(); data = wrap(data.replace(/\r/g, '')); if (fits(withText(data))) document.execCommand('insertText', false, data); else jam('There isn’t room for all of that on the sheet.'); return;
  }
  if (!strike(e.inputType, data)) e.preventDefault();
});
let was = [0, 0];
paper.addEventListener('input', () => {
  const now = at(paper.value, paper.selectionEnd);
  if (now[0] === was[0] && was[1] < BELL && now[1] >= BELL) { sound('bell'); say('Ding. Eight characters to the margin.'); }
  was = now;
});
document.addEventListener('selectionchange', () => { was = at(paper.value, paper.selectionEnd); });
// A phone keyboard composes a word at a time and that can't be cancelled, so it can run past the margin.
// When the word is finished the line is broken for you.
paper.addEventListener('compositionstart', () => { word = 0; });
paper.addEventListener('compositionend', () => { word = 0; setTimeout(() => {
  if (fits(paper.value)) return;
  const end = paper.value.length - paper.selectionEnd, all = wrap(paper.value).split('\n'), kept = all.slice(0, ROWS_ON_PAPER).join('\n');
  paper.value = kept; const caret = Math.max(0, kept.length - (all.length > ROWS_ON_PAPER ? 0 : end)); paper.setSelectionRange(caret, caret);
  if (all.length > ROWS_ON_PAPER) jam(FULL); else { sound('return'); say('That word went past the margin, so I pressed return.'); stage.request(); }
}); });
paper.addEventListener('scroll', () => { paper.scrollTo(0, 0); });
for (const t of ['input', 'select', 'keyup', 'pointerup', 'focus', 'blur']) paper.addEventListener(t, () => stage.request());
document.addEventListener('selectionchange', () => stage.request());
function typeKey(value) {
  const [a, b] = [paper.selectionStart, paper.selectionEnd];
  // With the textarea focused, execCommand() types through the browser's own editing, so undo works and
  // beforeinput runs as usual. Without focus (a phone with its keyboard closed) setRangeText() does it.
  if (document.activeElement === paper) { if (value === 'back') document.execCommand('delete'); else document.execCommand(value === '\n' ? 'insertLineBreak' : 'insertText', false, value); return; }
  if (value === 'back') { if (a === b && a === 0) return; strike('deleteContentBackward'); paper.setRangeText('', a === b ? a - 1 : a, b, 'end'); }
  else if (value === '\n') { if (!strike('insertLineBreak')) return; paper.setRangeText('\n', a, b, 'end'); }
  else { if (!strike('insertText', value)) return; paper.setRangeText(value, a, b, 'end'); }
  paper.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: value === 'back' ? 'deleteContentBackward' : 'insertText', data: value }));
}
function sound(kind) {
  if (!soundOn) return;
  audio ??= new AudioContext();
  const t = audio.currentTime, out = audio.createGain(); out.connect(audio.destination);
  const noise = (len, freq, q, gain) => { const n = audio.createBufferSource(), buf = audio.createBuffer(1, Math.ceil(audio.sampleRate * len), audio.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; n.buffer = buf; const f = audio.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = audio.createGain(); g.gain.value = gain; n.connect(f).connect(g).connect(out); n.start(t); };
  const tone = (freq, len, gain) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len); };
  if (kind === 'strike') { noise(0.05, 1800 + Math.random() * 900, 1.2, 1.4); noise(0.02, 5200, 2, 0.5); }
  if (kind === 'space') noise(0.06, 700, 1.5, 1.0);
  if (kind === 'jam') { noise(0.12, 260, 2, 1.6); }
  if (kind === 'bell') { tone(2093, 1.4, 0.25); tone(4186, 0.8, 0.08); tone(2637, 1.1, 0.06); }
  if (kind === 'return') { noise(0.35, 900, 0.7, 0.8); for (let i = 0; i < 4; i++) { const n = audio.createOscillator(), g = audio.createGain(); n.type = 'square'; n.frequency.value = 120; g.gain.setValueAtTime(0.0001, t + 0.3 + i * 0.03); g.gain.exponentialRampToValueAtTime(0.12, t + 0.301 + i * 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32 + i * 0.03); n.connect(g).connect(out); n.start(t + 0.3 + i * 0.03); n.stop(t + 0.34 + i * 0.03); } }
}
// #endregion keys

$('sound').addEventListener('click', (e) => { soundOn = !soundOn; e.target.setAttribute('aria-pressed', String(soundOn)); e.target.textContent = soundOn ? 'Sound on' : 'Sound off'; });
$('clear').addEventListener('click', () => { paper.value = ''; paper.setSelectionRange(0, 0); sound('return'); stage.request(); });
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(paper.value); say('Copied the page.'); } catch (e) { say(`Couldn't copy: ${e.message}`); } });
measure(); document.fonts?.ready.then(() => { measure(); stage.request(); });
paper.setSelectionRange(paper.value.length, paper.value.length);
window.__typewriter = { get col() { return col; }, get row() { return row; }, get cw() { return cw; }, get place() { return { ox, oy, s }; }, typeKey };

// ---------------------------------------------------------------- live checks
async function fixture(html, w = 320, h = 200) {
  const f = fixtureCanvas(testStage(), html, w, h);
  f.redraw = (draw) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (x, y) => { const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y); };
  f.ink = (x, y, w2, h2) => { const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); const d = g.getImageData(x, y, w2, h2).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
  await tick(); await tick();
  return f;
}
const TA = '<textarea drawable wrap="off" style="all:revert;position:absolute;left:0;top:0;margin:0;padding:0;border:0;width:300px;height:60px;resize:none;overflow:hidden;white-space:pre;color:#000;background:transparent;font:400 20px/30px monospace;caret-color:transparent">MMMMM</textarea>';
const tests = [
  { name: 'One character can be drawn as its own piece of a textarea', expect: 'pass', why: 'Draw the third cell of "MMMMM" with a source rectangle 40 px to the right of where it is, and count ink in that place and in the place it came from',
    run: async () => {
      const f = await fixture(TA), ta = f.cv.querySelector('textarea'), g = document.createElement('canvas').getContext('2d'); g.font = '400 20px monospace'; const w = g.measureText('M').width;
      await f.redraw((ctx) => ctx.drawElementImage(ta, 2 * w, 0, w, 30, 2 * w + 40, 0, w, 30)); await tick();
      const there = f.ink(Math.round(2 * w + 41), 2, Math.floor(w) - 2, 26), home = f.ink(Math.round(2 * w + 1), 2, Math.floor(w) - 2, 26), first = f.ink(1, 2, Math.floor(w) - 2, 26);
      return need(there > 20 && home === 0 && first === 0, `Ink where the piece went: ${there} pixels. Where it came from: ${home}. In the first cell, which wasn't drawn: ${first}.`);
    } },
  { name: 'After the pieces, a hidden whole draw gives the textarea its full hit box back', expect: 'pass', why: 'Draw one piece, ask what is under the far end of the textarea, then draw the whole textarea inside an empty clip and ask again',
    run: async () => {
      const f = await fixture(TA), ta = f.cv.querySelector('textarea');
      await f.redraw((ctx) => ctx.drawElementImage(ta, 0, 0, 12, 30, 0, 0, 12, 30)); await tick(); f.cv.toggleAttribute('data-x');
      const piece = f.at(250, 40) === ta;
      await f.redraw((ctx) => { ctx.drawElementImage(ta, 0, 0, 12, 30, 0, 0, 12, 30); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip(); ctx.drawElementImage(ta, 0, 0, 300, 60); ctx.restore(); }); await tick(); f.cv.toggleAttribute('data-x');
      const whole = f.at(250, 40) === ta, inked = f.ink(100, 0, 200, 60);
      return need(!piece && whole && inked === 0, `After one piece, the far end is ${piece ? 'the textarea' : 'not the textarea'}. After the hidden whole draw it is ${whole ? 'the textarea' : 'not the textarea'}, and the hidden draw left ${inked} pixels of ink.`);
    } },
  { name: 'An empty box drawn later takes taps over the textarea', expect: 'pass', why: 'Draw the textarea, then an empty drawable div over its lower half with nothing showing',
    run: async () => {
      const f = await fixture(TA + '<div drawable id="sh" style="position:absolute;left:0;top:0;width:50px;height:50px"></div>'), ta = f.cv.querySelector('textarea'), sh = f.cv.querySelector('#sh');
      await f.redraw((ctx) => { ctx.drawElementImage(ta, 0, 0, 300, 60); ctx.globalAlpha = 0; ctx.drawElementImage(sh, 0, 30, 300, 30); }); await tick(); f.cv.toggleAttribute('data-x');
      const upper = f.at(100, 10), lower = f.at(100, 50);
      return need(upper === ta && lower === sh, `Upper half: ${upper === ta ? 'the textarea' : upper?.tagName}. Lower half: ${lower === sh ? 'the empty box' : lower?.tagName}.`);
    } },
  { name: 'setRangeText() types at the caret and leaves focus alone', expect: 'pass', why: 'Focus a fixture textarea, put the caret after the second letter and insert a letter with setRangeText(), as the machine keys do',
    run: async () => {
      const f = await fixture(TA), ta = f.cv.querySelector('textarea');
      await f.redraw((ctx) => ctx.drawElementImage(ta, 0, 0, 300, 60)); await tick();
      ta.focus({ preventScroll: true }); ta.setSelectionRange(2, 2); ta.setRangeText('q', 2, 2, 'end');
      const focused = document.activeElement === ta, value = ta.value, caret = ta.selectionStart; ta.blur();
      return need(focused && value === 'MMqMMM' && caret === 3, `Focus ${focused ? 'stayed on the textarea' : 'moved'}. The text is "${value}" and the caret is at ${caret}.`);
    } },
];
runTests($('tests'), tests);
