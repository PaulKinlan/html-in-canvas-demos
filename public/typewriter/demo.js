// A textarea in a typewriter. Each character is drawn as its own piece of the textarea's picture, a little off
// and a little faint, and the carriage follows the caret. The machine's own keys are buttons that type without focus.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, fixtureCanvas, reducedMotion } from '/lib/stage-2d.js';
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
  // The sheet itself, with a soft edge and a little grain.
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18; ctx.fillStyle = '#f8f4ea'; ctx.fillRect(0, 0, w, h); ctx.shadowColor = 'transparent';
  ctx.fillStyle = grain(ctx); ctx.fillRect(0, 0, w, h);
  // Selected cells, behind the letters.
  const [a, b] = [paper.selectionStart, paper.selectionEnd];
  if (b > a) {
    const [r0, c0] = at(text, a), [r1, c1] = at(text, b); ctx.fillStyle = 'rgba(80,140,255,0.28)';
    for (let r = r0; r <= r1; r++) { const line = lines[r] ?? '', from = r === r0 ? cells(line, c0) : 0, to = r === r1 ? cells(line, c1) : cells(line, line.length) + 1; ctx.fillRect(PADX + from * cw, PADY + r * LH, (to - from) * cw, LH); }
  }
  // The struck letters, from the copy that typeset() keeps.
  ctx.drawImage(ink, 0, 0, ink.width / (s * dpr), ink.height / (s * dpr));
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
const BARS = 34;
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; missed = false;
  const [tr, c] = at(paper.value, paper.selectionDirection === 'backward' ? paper.selectionStart : paper.selectionEnd), tc = cells(paper.value.split('\n')[tr], c);
  const k = reducedMotion() ? 1 : Math.min(1, dt * 16);
  col += (tc - col) * k; row += (tr - row) * k; shake = Math.max(0, shake - dt * 3);
  if (Math.abs(tc - col) < 0.004) col = tc; if (Math.abs(tr - row) < 0.004) row = tr;
  s = Math.max(0.62, Math.min(1, W / 560)); const printX = W / 2, platen = Math.round(H * 0.47), wob = Math.sin(now / 18) * 5 * shake;
  ox = printX - (PADX + col * cw + cw / 2) * s + wob; oy = platen - 7 - (PADY + (row + 1) * LH) * s;

  typeset(ctx, W, H);
  drawSheet(ctx, platen + 8);
  const pw = paper.offsetWidth * s, left = ox - 26, right = ox + pw + 26;
  // The roller and its knobs, which turn as the paper feeds.
  const roll = ctx.createLinearGradient(0, platen - 4, 0, platen + 30); roll.addColorStop(0, '#2a2a2a'); roll.addColorStop(0.3, '#555'); roll.addColorStop(0.55, '#111'); roll.addColorStop(1, '#050505');
  ctx.fillStyle = roll; ctx.fillRect(left, platen - 4, right - left, 34);
  for (const x of [left - 18, right + 4]) { const g = ctx.createLinearGradient(x, 0, x + 14, 0); g.addColorStop(0, '#888'); g.addColorStop(0.5, '#eee'); g.addColorStop(1, '#777'); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, platen - 12, 14, 50, 4); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.35)'; for (let i = 0; i < 6; i++) { const y = platen - 12 + ((i * 9 + row * 22) % 50 + 50) % 50; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14, y); ctx.stroke(); } }
  // The carriage return lever, on the left end.
  ctx.strokeStyle = '#d9d4c7'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(left - 10, platen - 6); ctx.quadraticCurveTo(left - 50, platen - 40, left - 86, platen - 30); ctx.stroke();
  // The body, in black enamel, with a gold line.
  const top = platen + 30, body = ctx.createLinearGradient(0, top, 0, H); body.addColorStop(0, '#2b2f2c'); body.addColorStop(0.2, '#121513'); body.addColorStop(1, '#050605');
  ctx.fillStyle = body; ctx.beginPath(); const half = Math.min(W / 2, 300); ctx.moveTo(printX - half, H); ctx.lineTo(printX - half * 0.86, top); ctx.lineTo(printX + half * 0.86, top); ctx.lineTo(printX + half, H); ctx.fill();
  ctx.strokeStyle = '#b8954a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(printX - half * 0.8, top + 10); ctx.lineTo(printX + half * 0.8, top + 10); ctx.stroke();
  // The type guide over the paper, with its mark at the type point.
  ctx.fillStyle = '#cfc9bb'; ctx.beginPath(); ctx.moveTo(printX - 30, platen + 2); ctx.lineTo(printX + 30, platen + 2); ctx.lineTo(printX + 20, platen + 14); ctx.lineTo(printX - 20, platen + 14); ctx.fill();
  ctx.fillStyle = '#b3261e'; ctx.fillRect(printX - 1, platen + 2, 2, 9);
  // The typebars, resting in a fan, and any that are on their way to the paper.
  const hub = [printX, top + 46], rad = Math.min(W * 0.36, 150);
  for (let i = 0; i < BARS; i++) { const a = Math.PI * (0.08 + 0.84 * i / (BARS - 1)), x = hub[0] - Math.cos(a) * rad, y = hub[1] - Math.sin(a) * rad * 0.28; ctx.strokeStyle = '#6d6a63'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(hub[0] - Math.cos(a) * rad * 0.55, hub[1] - Math.sin(a) * rad * 0.16); ctx.stroke(); }
  for (let i = strikes.length - 1; i >= 0; i--) {
    const st = strikes[i], t = (now - st.t) / 110; if (t > 1) { strikes.splice(i, 1); continue; }
    const up = Math.sin(Math.min(1, t) * Math.PI), a = Math.PI * (0.08 + 0.84 * st.bar / (BARS - 1)), x0 = hub[0] - Math.cos(a) * rad, y0 = hub[1] - Math.sin(a) * rad * 0.28;
    ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (printX - x0) * up, y0 + (platen - 4 - y0) * up); ctx.stroke();
    // The ribbon jumps up in front of the type point at the same moment.
    ctx.fillStyle = '#151515'; ctx.fillRect(printX - 14, platen - 4 - 10 * up, 28, 7); ctx.fillStyle = '#9c1c1c'; ctx.fillRect(printX - 14, platen + 3 - 10 * up, 28, 4);
  }
  // An empty box over the machine takes taps meant for the part of the sheet behind the roller.
  ctx.save(); ctx.globalAlpha = 0; try { ctx.drawElementImage(shield, 0, platen + 30, W, H - platen - 30); } catch {} ctx.restore();
  drawKeys(ctx, W, H, top);
  const moving = col !== tc || row !== tr || strikes.length > 0 || shake > 0 || missed;
  if (moving) canvas.toggleAttribute('data-moved');
  return moving;
});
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
  const size = Math.min(46, (W - 12) / 11.5), gap = size * 0.08, rowH = size * 1.04, y0 = top + Math.max(60, (H - top - 4 * rowH) * 0.62);
  const stagger = [0, 0.35, 0.7, 0];
  let i = 0;
  for (const r of [0, 1, 2]) for (let c = 0; c < 10; c++) { const { b } = keyEls[i++]; place(ctx, b, W / 2 - 5.35 * (size + gap) + gap / 2 + (c + stagger[r]) * (size + gap), y0 + r * rowH, size, size); }
  const unit = size / 46;
  let x = W / 2 - (96 + 246 + 96 + 8) * unit / 2;
  for (const { b } of keyEls.slice(30)) { const w = b.offsetWidth * unit; place(ctx, b, x, y0 + 3 * rowH, w, size); x += w + 4 * unit; }
}
function place(ctx, b, x, y, w, h) {
  const down = b.classList.contains('down') || b.matches(':active') ? 3 : 0;
  ctx.strokeStyle = '#3d3b37'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + w / 2, y + h * 0.7 + down); ctx.lineTo(x + w / 2, y + h + 14); ctx.stroke();
  ctx.save(); ctx.translate(x, y + down); ctx.scale(1, 0.86); try { ctx.drawElementImage(b, 0, 0, w, h); } catch { missed = true; } ctx.restore();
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
