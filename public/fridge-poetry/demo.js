// Fridge magnet poetry. Every word of one paragraph is drawn as a magnet of its own. Drag the magnets and the text
// changes to match; change the text and the magnets move.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, fixtureCanvas, reducedMotion } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('fridge'), words = $('words'), poem = $('poem');
const HIGH = 32, PAD = 9;                        // a magnet's height, and the space either side of its word
const SPARE = [
  'never slow winter under tea and sugar rain light again my your we soft cold milk an old song sleeps in kitchen while snow falls ing s'.split(' '),
  'because blue the river forgets her name one more biscuit please quiet cat window over it was only a dream loud ly ed ! ?'.split(' '),
  'who left this open warm bread morning they said love is mostly crumbs and coffee until you the big little ghost er y .'.split(' '),
];

// #region pieces
// A magnet: its word, where it is on the door (its middle), how it's moving and tilted, and which characters of the
// paragraph's text it is.
const magnets = [];
const make = (word, up, x, y) => { const m = { word, up, x, y, tx: null, ty: null, vx: 0, tilt: (Math.random() - 0.5) * 0.07, lift: 0, start: 0, box: null, w: word.length * 9 + PAD * 2 }; magnets.push(m); return m; };
let stale = true;
/** Write all the words into the paragraph, the poem first and then the spare ones, and note where each starts. */
function write(rows) {
  let text = '';
  const put = (m) => { m.start = text.length; text += m.word; };
  rows.forEach((row, i) => { if (i) text += '\n'; row.forEach((m, j) => { if (j) text += ' '; put(m); }); });
  for (const m of magnets) if (!m.up) { text += text ? ' ' : ''; put(m); }
  if (words.textContent !== text) words.textContent = text;
  stale = true;
}
/** Which rectangle of the paragraph's picture each word is. The ranges are measured against the paragraph itself. */
function measure() {
  const node = words.firstChild, base = words.getBoundingClientRect(), k = words.offsetWidth / base.width || 1, range = new Range();
  for (const m of magnets) {
    range.setStart(node, m.start); range.setEnd(node, m.start + m.word.length);
    const r = range.getBoundingClientRect();
    m.box = [(r.left - base.left) * k, (r.top - base.top) * k, r.width * k, r.height * k]; m.w = m.box[2] + PAD * 2;
  }
  stale = false;
}
// #endregion pieces

// #region reading
let W = 380, H = 590;
const seam = () => Math.round(H * 0.6);          // where the top door ends
/** The magnets on the top door, in rows from top to bottom and each row from left to right. */
function readDoor() {
  const up = magnets.filter((m) => m.up).sort((a, b) => a.y - b.y), rows = [];
  for (const m of up) { const row = rows.at(-1); if (row && m.y - row.reduce((s, o) => s + o.y, 0) / row.length < HIGH * 0.62) row.push(m); else rows.push([m]); }
  for (const row of rows) row.sort((a, b) => (a.x - a.w / 2) - (b.x - b.w / 2));
  return rows;
}
/** The lines of the poem. A line that was broken because the door isn't wide enough is still one line. */
function readLines() {
  const lines = []; let above = null;
  for (const row of readDoor()) { if (above && row.some((m) => m.soft && above.some((o) => o.line === m.line))) lines.at(-1).push(...row); else lines.push([...row]); above = row; }
  return lines;
}
/** The door has changed: put it in the textarea and the paragraph. */
function doorToText() {
  const rows = readLines(), text = rows.map((r) => r.map((m) => m.word).join(' ')).join('\n');
  if (text === poem.value) return;
  poem.value = text; write(rows);
}
/** The textarea has changed: match its words to magnets, then line them up. */
function textToDoor() {
  const lines = poem.value.split('\n').map((l) => l.split(/\s+/).filter(Boolean)), want = lines.flat(), have = readDoor().flat();
  // Words that are the same at both ends keep their magnets. What's left in the middle is what was edited.
  let a = 0, b = 0;
  while (a < want.length && a < have.length && want[a] === have[a].word) a++;
  while (b < want.length - a && b < have.length - a && want.at(-1 - b) === have.at(-1 - b).word) b++;
  const middle = have.slice(a, have.length - b), wanted = want.slice(a, want.length - b), got = [];
  for (const word of wanted) {
    let i = middle.findIndex((m) => m.word === word), m = i >= 0 ? middle.splice(i, 1)[0] : null;
    if (!m) { m = magnets.find((s) => !s.up && s.word === word && !got.includes(s)) ?? null; }
    if (!m && middle.length && wanted.length === have.length - a - b) { m = middle.shift(); m.word = word; m.typed = true; }   // the word being typed
    if (!m && middle.length) { m = middle.shift(); if (m.word.length > 2 && !word.startsWith(m.word.slice(0, 2))) { down(m, true); m = null; } else { m.word = word; m.typed = true; } }
    if (!m) { m = make(word, true, W / 2, seam()); m.typed = true; }
    m.up = true; got.push(m);
  }
  for (const m of middle) down(m, true);
  const order = [...have.slice(0, a), ...got, ...have.slice(have.length - b)];
  let n = 0; const rows = lines.map((l) => l.map(() => order[n++])).filter((r) => r.length);
  write(rows); tidy(rows);
}
function down(m, typing = false) {
  // A word that was only ever typed isn't worth a magnet of its own once it's gone.
  if (typing && m.typed) { magnets.splice(magnets.indexOf(m), 1); return; }
  m.up = false; [m.tx, m.ty] = space(m, seam() + 28, H - 26);
}
/** Try a few places between two heights and take the one with the most room round it. */
function space(m, top, bottom) {
  let best = null, most = -1e9;
  for (let i = 0; i < 40; i++) {
    const x = 14 + m.w / 2 + Math.random() * (W - m.w - 58), y = top + Math.random() * (bottom - top);
    const room = Math.min(...magnets.filter((o) => o !== m).map((o) => Math.max(Math.abs((o.tx ?? o.x) - x) - (o.w + m.w) / 2, Math.abs((o.ty ?? o.y) - y) - HIGH)));
    if (room > most) { most = room; best = [x, y]; }
  }
  return best;
}
/** Give every magnet on the top door a place in its line. Long lines are broken. */
let wantTidy = null;
function tidy(rows = readLines()) { wantTidy = rows; stage.request(); }
const LEFT = 26, TOP = 58, wide = () => W - 44 - LEFT;
/** Where each word of some lines goes, given their widths. Lines are pushed closer together if they have to be. Returns null if there's no room. */
function layout(lines) {
  if (lines.flat().some((w) => w > wide())) return null;
  for (const [wrap, gap] of [[6, 12], [4, 7], [2, 4]]) {
    let y = TOP; const out = lines.map((line) => { let x = LEFT, soft = false; const spots = line.map((w) => { if (x + w > LEFT + wide() && x > LEFT) { x = LEFT; y += HIGH + wrap; soft = true; } const s = { x: x + w / 2, y, soft }; x += w + 5; return s; }); y += HIGH + gap; return spots; });
    if (y - HIGH - gap <= seam() - HIGH / 2 - 8) return out;
  }
  return null;
}
function lineUp(rows) {
  // Anything there's no room for goes to the bottom door, from the end of the poem.
  let spots, moved = 0; while (!(spots = layout(rows.map((r) => r.map((m) => m.w))))) { rows = rows.filter((r) => r.length); down(rows.at(-1).pop()); moved++; rows = rows.filter((r) => r.length); }
  rows.forEach((row, i) => row.forEach((m, j) => { const s = spots[i][j]; m.tx = s.x; m.ty = s.y; m.soft = s.soft; m.line = i; }));
  if (moved) { poem.value = rows.map((r) => r.map((m) => m.word).join(' ')).join('\n'); write(rows); say(FULL); stage.request(); }
}
/** Would this text fit on the top door? The words are measured in the paragraph's own font. */
let ruler = null;
function fits(text) {
  if (!ruler) { const s = getComputedStyle(words); ruler = document.createElement('canvas').getContext('2d'); ruler.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; }
  return !!layout(text.split('\n').map((l) => l.split(/\s+/).filter(Boolean).map((w) => Math.ceil(ruler.measureText(w).width) + PAD * 2)).filter((l) => l.length));
}
const FULL = 'There isn’t room for any more on the door.';
// #endregion reading

// #region draw
let held = null, last = 0, missed = false, found = null;
canvas.addEventListener('paint', (e) => { if (e.changedElements?.includes(words)) stale = true; });
const stage = mount(canvas, (ctx, width, height, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; missed = false; W = width; H = height;
  if (stale) measure();
  if (wantTidy) { lineUp(wantTidy); wantTidy = null; }
  let moving = false;
  for (const m of magnets) {
    if (m === held) { m.vx *= Math.exp(-dt * 9); m.lift += (1 - m.lift) * Math.min(1, dt * 18); moving = true; continue; }
    if (m.tx !== null) { const k = reducedMotion() ? 1 : Math.min(1, dt * 9); m.x += (m.tx - m.x) * k; m.y += (m.ty - m.y) * k; if (Math.hypot(m.tx - m.x, m.ty - m.y) < 0.3) { m.x = m.tx; m.y = m.ty; m.tx = null; } moving = true; }
    if (m.lift > 0) { m.lift = m.lift < 0.01 ? 0 : m.lift * Math.exp(-dt * 16); moving = true; }
    if (m.vx) { m.vx = Math.abs(m.vx) < 0.5 ? 0 : m.vx * Math.exp(-dt * 10); moving = true; }
  }
  door(ctx);
  for (const m of magnets) magnet(ctx, m);
  // The pieces leave the paragraph's box the size of the last word drawn. Drawing it all inside an empty clip
  // puts its box back, so the ranges measure from the right place next time.
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip(); try { ctx.drawElementImage(words, 0, 0, words.offsetWidth, words.offsetHeight); } catch { missed = true; } ctx.restore();
  return moving || missed;
});
function magnet(ctx, m) {
  if (!m.box) return;
  const [sx, sy, sw, sh] = m.box, w = m.w, k = 1 + m.lift * 0.12;
  ctx.save(); ctx.translate(m.x, m.y - m.lift * 5); ctx.rotate(m.tilt * (1 - m.lift) + Math.max(-0.35, Math.min(0.35, m.vx * 0.0006))); ctx.scale(k, k);
  // Two flat shadows, close when it's on the door and further away when it's in your hand.
  for (const [d, a] of [[1.6, 0.26], [4, 0.10]]) { ctx.fillStyle = `rgba(20,45,38,${a})`; const o = d * (1 + m.lift * 3.5); ctx.beginPath(); ctx.roundRect(-w / 2 + o * 0.6, -HIGH / 2 + o, w, HIGH, 3); ctx.fill(); }
  // A magnet has an edge: a darker strip under its face.
  ctx.fillStyle = '#b9b3a4'; ctx.beginPath(); ctx.roundRect(-w / 2, -HIGH / 2 + 1.6, w, HIGH, 3); ctx.fill();
  ctx.fillStyle = m === found ? '#ffe894' : '#fdfbf4'; ctx.beginPath(); ctx.roundRect(-w / 2, -HIGH / 2, w, HIGH, 3); ctx.fill();
  try { ctx.drawElementImage(words, sx, sy, sw, sh, -sw / 2, -sh / 2 + 0.5, sw, sh); } catch { missed = true; }
  ctx.restore();
}
// The door: enamel, a window reflected in it, the seam, a chrome handle and a badge. It's drawn once and kept.
let back = null, backKey = '';
function door(ctx) {
  const dpr = canvas.width / W, key = `${canvas.width}x${canvas.height}`;
  if (backKey !== key) { backKey = key; back = document.createElement('canvas'); back.width = canvas.width; back.height = canvas.height; const g = back.getContext('2d'); g.scale(dpr, dpr); paintDoor(g); }
  ctx.drawImage(back, 0, 0, W, H);
}
function paintDoor(g) {
  const s = seam();
  for (const [y, h] of [[0, s - 5], [s + 5, H - s - 5]]) {
    const e = g.createLinearGradient(0, y, W, y + h * 0.6); e.addColorStop(0, '#a9d6c8'); e.addColorStop(0.5, '#8cc3b3'); e.addColorStop(1, '#6da796'); g.fillStyle = e; g.beginPath(); g.roundRect(3, y + 3, W - 6, h - 6, 20); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2; g.beginPath(); g.roundRect(5, y + 5, W - 10, h - 10, 18); g.stroke();
    // The far window, bent by the curve of the door.
    g.save(); g.beginPath(); g.roundRect(3, y + 3, W - 6, h - 6, 20); g.clip(); g.filter = 'blur(5px)'; g.fillStyle = 'rgba(255,255,255,0.16)'; const x = W * 0.56, t = y + h * 0.12, b = y + h * 0.7;
    for (const i of [0, 1]) for (const j of [0, 1]) { const pw = W * 0.12, ph = (b - t) / 2; g.beginPath(); const px = x + i * (pw + 7), py = t + j * (ph + 7); g.moveTo(px, py); g.quadraticCurveTo(px + pw / 2, py - 5, px + pw, py + 3); g.lineTo(px + pw - 5, py + ph); g.lineTo(px - 5, py + ph - 3); g.fill(); }
    g.restore();
  }
  g.fillStyle = '#33443e'; g.fillRect(0, s - 4, W, 8); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, s + 3, W, 1);
  // Handles on the right.
  for (const [y, h] of [[s - 128, 104], [s + 24, 78]]) { g.fillStyle = 'rgba(15,40,33,0.28)'; g.beginPath(); g.roundRect(W - 25, y + 5, 14, h, 7); g.fill(); const c = g.createLinearGradient(W - 30, 0, W - 16, 0); c.addColorStop(0, '#7e8a88'); c.addColorStop(0.3, '#ffffff'); c.addColorStop(0.55, '#c3cccb'); c.addColorStop(0.8, '#6b7775'); c.addColorStop(1, '#dfe6e5'); g.fillStyle = c; g.beginPath(); g.roundRect(W - 30, y, 14, h, 7); g.fill(); }
  g.font = 'italic 700 22px Georgia, serif'; g.textAlign = 'right'; g.fillStyle = 'rgba(15,45,37,0.75)'; g.fillText('Frostline', W - 43, s - 17); const c = g.createLinearGradient(0, s - 34, 0, s - 14); c.addColorStop(0, '#fff'); c.addColorStop(0.55, '#cfdad7'); c.addColorStop(1, '#fff'); g.fillStyle = c; g.fillText('Frostline', W - 44, s - 18);
}
// #endregion draw

// #region drag
const say = (t) => { $('status').textContent = t; };
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
/** The magnet under a point, the top one first, with a little room for a finger. */
const under = (x, y, slack = 4) => magnets.findLast((m) => { const dx = x - m.x, dy = y - m.y, c = Math.cos(-m.tilt), s = Math.sin(-m.tilt); return Math.abs(dx * c - dy * s) < m.w / 2 + slack && Math.abs(dx * s + dy * c) < HIGH / 2 + slack; });
let from = null, travelled = 0;
// A finger that lands on a magnet moves it. Anywhere else on the door it scrolls the page.
canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (under(...place(t))) e.preventDefault(); }, { passive: false });
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = place(e), m = held ? null : under(x, y); if (!m || e.button > 0) return;
  held = m; from = { id: e.pointerId, dx: m.x - x, dy: m.y - y, t: performance.now() }; travelled = 0; m.tx = null; found = null;
  magnets.push(magnets.splice(magnets.indexOf(m), 1)[0]);         // on top of the others
  canvas.setPointerCapture(e.pointerId); canvas.classList.add('held'); stage.request();
});
canvas.addEventListener('pointermove', (e) => {
  if (!held || e.pointerId !== from.id) return;
  const [x, y] = place(e), nx = Math.max(held.w / 2 + 4, Math.min(W - held.w / 2 - 4, x + from.dx)), ny = Math.max(HIGH / 2 + 4, Math.min(H - HIGH / 2 - 6, y + from.dy)), now = performance.now(), dt = Math.max(4, now - from.t);
  travelled += Math.hypot(nx - held.x, ny - held.y); held.vx += ((nx - held.x) / dt * 1000 - held.vx) * 0.35; held.x = nx; held.y = ny; from.t = now;
  held.up = held.y < seam();
  if (travelled > 5) { held.soft = false; held.line = -1; }
  if (travelled > 5) doorToText();
  stage.request();
});
const drop = (e) => {
  if (!held || e.pointerId !== from.id) return;
  const m = held; held = null; canvas.classList.remove('held');
  if (travelled <= 5) tapped(m);
  else {
    if (Math.abs(m.y - seam()) < HIGH / 2 + 8) m.y = m.up ? seam() - HIGH / 2 - 8 : seam() + HIGH / 2 + 8;
    // Magnets pull: near the end of another one, it clicks in beside it and lines up.
    const near = magnets.filter((o) => o !== m && Math.abs(o.y - m.y) < HIGH * 0.6).map((o) => { const side = m.x < o.x ? -1 : 1; return { o, side, gap: Math.abs(m.x - o.x) - (m.w + o.w) / 2 }; }).filter((n) => n.gap < 14 && n.gap > -22).sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))[0];
    if (near) { m.tx = near.o.x + near.side * ((m.w + near.o.w) / 2 + 4); m.ty = near.o.y; m.tilt = near.o.tilt; m.tilt *= 0.5; } else m.tilt = (Math.random() - 0.5) * 0.07;
    clack(); doorToText();
  }
  stage.request();
};
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
/** Tap a magnet: select its characters in the textarea. */
function tapped(m) {
  found = m;
  if (!m.up) { say(`“${m.word}” is a spare word, so it isn’t in the text.`); return; }
  const rows = readDoor(), i = rows.flat().indexOf(m); let at = 0, n = 0;
  for (const token of poem.value.matchAll(/\S+/g)) if (n++ === i) at = token.index;
  poem.setSelectionRange(at, at + m.word.length);
  say(`“${m.word}” is word ${i + 1}, characters ${at} to ${at + m.word.length} of the text.`);
}
let audio = null;
function clack() {
  try { audio ??= new AudioContext(); const t = audio.currentTime, b = audio.createBuffer(1, 1200, audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 6; const n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); n.buffer = b; f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 500; f.Q.value = 1.4; g.gain.value = 0.7; n.connect(f).connect(g).connect(audio.destination); n.start(t); } catch {}
}
// #endregion drag
// Typing or pasting more than the door holds is stopped. A phone's keyboard can't be stopped while it's composing a word,
// so a word like that is taken off again.
poem.addEventListener('beforeinput', (e) => {
  if (!e.inputType.startsWith('insert') || e.inputType === 'insertCompositionText') return;
  const data = e.inputType === 'insertLineBreak' ? '\n' : e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
  if (!fits(poem.value.slice(0, poem.selectionStart) + data + poem.value.slice(poem.selectionEnd))) { e.preventDefault(); say(FULL); }
});
let good = poem.value;
poem.addEventListener('input', () => { if (fits(poem.value)) say(''); else { const at = poem.selectionEnd - (poem.value.length - good.length); poem.value = good; poem.setSelectionRange(at, at); say(FULL); } textToDoor(); good = poem.value; });
poem.addEventListener('beforeinput', () => { good = poem.value; }, true);
$('tidy').addEventListener('click', () => tidy());
$('scatter').addEventListener('click', () => { for (const m of magnets) if (m.up) { m.soft = false; m.line = -1; [m.tx, m.ty] = space(m, 60, seam() - 30); m.tilt = (Math.random() - 0.5) * 0.3; } settle(); });
/** After a scatter, read the door from where the magnets are going, not where they are. */
function settle() { const was = magnets.map((m) => [m.x, m.y]); for (const m of magnets) if (m.tx !== null) { m.x = m.tx; m.y = m.ty; } doorToText(); magnets.forEach((m, i) => { [m.x, m.y] = was[i]; }); stage.request(); }
$('clear').addEventListener('click', () => { for (const m of magnets) if (m.up) down(m); poem.value = ''; write([]); found = null; say('The top door is empty.'); stage.request(); });
let set = 0;
$('fresh').addEventListener('click', () => { for (let i = magnets.length - 1; i >= 0; i--) if (!magnets[i].up) magnets.splice(i, 1); set = (set + 1) % SPARE.length; spare(); write(readLines()); stage.request(); });
/** Spare words, in loose rows on the bottom door. */
function spare() {
  let x = 22, y = seam() + 30;
  for (const word of SPARE[set]) { const w = word.length * 9.6 + 24; if (x + w > W - 40) { x = 22 + Math.random() * 14; y += HIGH + 6; } if (y > H - 22) break; make(word, false, x + w / 2, y + (Math.random() - 0.5) * 5); x += w + 5; }
}
W = canvas.clientWidth || 380; H = canvas.clientHeight || 590;
{ const rows = poem.value.split('\n').map((l, r) => l.split(' ').map((w, i) => make(w, true, 40 + i * 60, 58 + r * 44))); spare(); write(rows); measure(); lineUp(rows); for (const m of magnets) if (m.tx !== null) { m.x = m.tx; m.y = m.ty; m.tx = null; } stage.request?.(); }
window.__fridge = { magnets, readDoor };

// ---------------------------------------------------------------- live checks
async function fixture(html, w = 340, h = 160) {
  const f = fixtureCanvas(testStage(), html, w, h); f.p = f.cv.querySelector('p');
  f.redraw = (draw) => new Promise((r) => { f.cv.addEventListener('paint', (e) => { f.ctx.reset(); draw(f.ctx, e); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (x, y) => { const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y); };
  f.pixels = (x, y, w2, h2) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); return g.getImageData(x, y, w2, h2).data.filter((_, i) => i % 4 === 3); };
  f.word = (word) => { const n = f.p.firstChild, i = n.data.indexOf(word), r = new Range(), b = f.p.getBoundingClientRect(), k = f.p.offsetWidth / b.width; r.setStart(n, i); r.setEnd(n, i + word.length); const q = r.getBoundingClientRect(); return [(q.left - b.left) * k, (q.top - b.top) * k, q.width * k, q.height * k]; };
  await tick(); await tick(); return f;
}
const P = '<p drawable style="position:absolute;left:0;top:0;margin:0;width:320px;color:#000;font:600 20px/36px Georgia,serif;word-spacing:22px">pressed by moonlight</p>';
const whole = (f, ctx) => ctx.drawElementImage(f.p, 0, 0, f.p.offsetWidth, f.p.offsetHeight);
const ink = (d) => d.reduce((n, a) => n + (a > 60), 0);
const tests = [
  { name: 'A range finds the piece of the picture that is one word', expect: 'pass', why: 'Draw the paragraph and count the ink of "by", then draw only that word’s rectangle somewhere else and count again',
    run: async () => {
      const f = await fixture(P); await f.redraw((ctx) => whole(f, ctx)); await tick();
      const [x, y, w, h] = f.word('by').map(Math.round), one = ink(f.pixels(x, y, w, h));
      await f.redraw((ctx) => ctx.drawElementImage(f.p, x, y, w, h, 150, 90, w, h)); await tick();
      const two = ink(f.pixels(150, 90, w, h)), all = ink(f.pixels(0, 0, 340, 160));
      return need(one > 20 && one === two && all === two, `The word has ${one} pixels of ink in the paragraph and ${two} on its own, with ${all - two} anywhere else.`);
    } },
  { name: 'When the words change places, the ranges and the picture agree', expect: 'pass', why: 'Swap the words in the paragraph, wait for the paint event it raises, and cut out the same word from its new place',
    run: async () => {
      const f = await fixture(P); let before, x, y, w, h;
      await f.redraw((ctx) => whole(f, ctx)); await tick(); [x, y, w, h] = f.word('by').map(Math.round); before = [x, ink(f.pixels(x, y, w, h))];
      const done = new Promise((r) => f.cv.addEventListener('paint', (e) => { f.ctx.reset(); [x, y, w, h] = f.word('by').map(Math.round); f.ctx.drawElementImage(f.p, x, y, w, h, 150, 90, w, h); r(e.changedElements.includes(f.p)); }, { once: true }));
      f.p.firstChild.data = 'moonlight pressed by'; const named = await done; await tick();
      const after = ink(f.pixels(150, 90, w, h));
      return need(named && x !== before[0] && Math.abs(after - before[1]) <= before[1] * 0.15, `“by” moved from ${before[0]} px to ${x} px across the paragraph. It had ${before[1]} pixels of ink before and ${after} in the same paint event as the change.`);
    } },
  { name: 'A paragraph with no pointer events leaves presses to the canvas', expect: 'pass', why: 'Draw a paragraph with pointer-events: none and ask what is under the middle of a word',
    run: async () => {
      const f = await fixture(P); await f.redraw((ctx) => whole(f, ctx)); await tick(); const first = f.at(30, 18) === f.p; f.p.style.pointerEvents = 'none'; await tick(); const then = f.at(30, 18) === f.cv;
      return need(first && then, `Before: ${first ? 'the paragraph' : 'something else'}. With pointer-events: none: ${then ? 'the canvas' : 'something else'}.`);
    } },
];
runTests($('tests'), tests);
