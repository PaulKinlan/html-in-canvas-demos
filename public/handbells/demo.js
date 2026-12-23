// A handbell choir. The chorus of Jingle Bells on a sheet, a light that moves over the syllables, and five buttons
// that are the handles of five handbells drawn by the canvas. Several phones can play together off the wall clock.
import { banner, runTests } from '/shared/support.js';
import { mount, put, supported, clamp } from '/lib/stage-2d.js';
import { need, drawn } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('hall'), sheet = $('sheet'), wordsEl = $('words'), status = $('status'), mineEl = $('mine'), tempoEl = $('tempo');
const NOTES = { C: 523.25, D: 587.33, E: 659.25, F: 698.46, G: 783.99 };
const COLOUR = { C: '#d84343', D: '#e08a1e', E: '#3e9a4b', F: '#2f78c4', G: '#8d4fc0' };
const bells = Object.keys(NOTES).map((n) => ({ n, el: $(`bell-${n}`), swing: 0, v: 0, rings: [], glow: 0, last: null }));
const say = (text) => { status.textContent = text; };

// #region carol
// Each syllable with its note and its length in beats. A line ends with '/'.
const SONG = `Jin- E 1|gle E 1|bells, E 2|jin- E 1|gle E 1|bells, E 2|jin- E 1|gle G 1|all C 1.5|the D .5|way E 4/
Oh F 1|what F 1|fun F 1.5|it F .5|is F 1|to E 1|ride E 1|in E .5|a E .5|one E 1|horse D 1|o- D 1|pen E 1|sleigh, D 2|hey! G 2/
Jin- E 1|gle E 1|bells, E 2|jin- E 1|gle E 1|bells, E 2|jin- E 1|gle G 1|all C 1.5|the D .5|way E 4/
Oh F 1|what F 1|fun F 1.5|it F .5|is F 1|to E 1|ride E 1|in E .5|a E .5|one G 1|horse G 1|o- F 1|pen D 1|sleigh. C 4`;
const notes = [];
{
  let beat = 0;
  for (const line of SONG.split('/')) {
    const row = document.createElement('span'); row.className = 'line';
    for (const part of line.trim().split('|')) {
      const [word, n, len] = part.trim().split(' '), span = document.createElement('span');
      span.textContent = word; span.style.setProperty('--bell', COLOUR[n]);
      row.append(span, ' ');
      notes.push({ word, n, at: beat, len: Number(len), span });
      beat += Number(len);
    }
    wordsEl.append(row);
  }
}
const LENGTH = notes.at(-1).at + notes.at(-1).len;
// #endregion carol

/** Where each child is drawn, in CSS pixels. Every child of the canvas is laid out at 0, 0, so its place is decided here. */
function spot(el, W = canvas.clientWidth, H = canvas.clientHeight) {
  if (el === sheet) return [W * 0.04, 14];
  const i = bells.findIndex((b) => b.el === el), gap = W / 5;
  return [gap * i + (gap - el.offsetWidth) / 2, H - 162];
}

// #region sound
let ac = null;
// On a phone the page can start sound only after a finger has been lifted, so start it then (or on Start).
function audio() { try { ac ??= new AudioContext({ latencyHint: 'interactive' }); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } return ac; }
for (const t of ['pointerup', 'keydown']) addEventListener(t, audio, { capture: true });
const PARTIALS = [[1, 0.55, 2.6], [3, 0.22, 1.1], [4.2, 0.09, 0.5], [5.4, 0.06, 0.35]];
/** One strike, at audio time `when` (now if left out). Returns false when the sound isn't running yet. */
function strike(n, when) {
  if (!ac || ac.state !== 'running') return false;
  const t = Math.max(ac.currentTime, when ?? ac.currentTime), out = ac.createGain(); out.gain.value = 0.5; out.connect(ac.destination);
  for (const [k, amp, decay] of PARTIALS) {
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = NOTES[n] * k;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(out); o.start(t); o.stop(t + decay + 0.05);
  }
  const c = ac.createOscillator(), cg = ac.createGain(); c.type = 'square'; c.frequency.value = NOTES[n] * 7.1;
  cg.gain.setValueAtTime(0.06, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03); c.connect(cg).connect(out); c.start(t); c.stop(t + 0.04);
  return true;
}
// #endregion sound

// #region clock
// The song runs from `startAt`, a time on performance.now()'s clock, at `bpm` beats a minute, after four beats of count-in.
let startAt = null, bpm = 100, played = new Set(), together = false, counting = false;
const beatNow = (now = performance.now()) => (startAt === null ? null : ((now - startAt) / 60000) * bpm - 4);
const mine = () => mineEl.value;
const holds = (n) => mine() === 'all' || mine() === n;
/** Start now, or at the next time the wall clock's seconds are a multiple of 8, so that phones start together. */
function start(withOthers) {
  together = withOthers; counting = true; audio(); bpm = Number(tempoEl.value); played = new Set(); hits = [];
  if (withOthers) {
    const wall = Date.now(), next = Math.ceil((wall + 1500) / 8000) * 8000;
    startAt = performance.now() + (next - wall);
    // Four beats of count-in before the first word, so the song itself starts 4 beats after that second.
    say(`Starting at ${new Date(next).toLocaleTimeString()} by this phone's clock, with four beats to count in. Every phone that pressed this in the same 8 seconds starts then too.`);
  } else { startAt = performance.now() + 300; say('Four beats to count in.'); }
  for (const b of bells) b.el.dataset.mine = holds(b.n) ? 'yes' : 'no';
  $('start').textContent = 'Stop'; stage.request();
}
/** The song is over, or you stopped it. */
function stop(text) { startAt = null; $('start').textContent = 'Start'; say(text); stage.request(); }
$('start').addEventListener('click', () => (startAt === null ? start(false) : stop('Stopped.')));
$('together').addEventListener('click', () => start(true));
mineEl.addEventListener('change', () => { for (const b of bells) b.el.dataset.mine = holds(b.n) ? 'yes' : 'no'; stage.request(); });
/** The page plays the bells nobody here is holding, but only when you're on your own with one bell. */
function autoplay(beat) {
  if (mine() === 'all' || together) return;
  for (const [i, note] of notes.entries()) {
    if (played.has(i) || holds(note.n) || note.at > beat + 0.05) continue;
    played.add(i);
    if (note.at > beat - 0.5) { strike(note.n); ring(bells.find((b) => b.n === note.n)); }
  }
}
// #endregion clock

// #region press
let hits = [], reported = false;
function ring(b) { b.v += (Math.random() < 0.5 ? -1 : 1) * 9; b.rings.push({ t: 0 }); }
for (const b of bells) {
  b.el.addEventListener('pointerdown', (e) => { b.down = performance.now(); press(b, e.timeStamp); });
  // A screen reader or a switch sends only a click. After a finger or a mouse the bell has already rung.
  b.el.addEventListener('click', (e) => { if (performance.now() - (b.down ?? -1e9) > 1500 && e.detail === 0) press(b, e.timeStamp); });
  b.el.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(b, e.timeStamp); } });
}
// The brass is only paint, so a press on it lands on the canvas. Ring the bell it belongs to.
canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const b = bells.find((q) => { const [bx, by] = spot(q.el, r.width, r.height); return Math.abs(x - bx - q.el.offsetWidth / 2) < 36 && y > by && y < by + 128; });
  if (b) press(b, e.timeStamp);
});
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const b = bells.find((x) => x.n === e.key.toUpperCase()); if (b && !e.repeat && !e.target.closest?.('input, select, [contenteditable]')) press(b, e.timeStamp); });
function press(b, stamp) {
  const now = performance.now(), toScript = now - stamp, sounded = strike(b.n);
  ring(b);
  // Which note was this meant to be, and how early or late was it?
  const beat = beatNow(now);
  if (beat !== null && beat < LENGTH + 1) {
    let best = null;
    for (const note of notes) if (note.n === b.n && (!best || Math.abs(note.at - beat) < Math.abs(best.at - beat))) best = note;
    if (best && Math.abs(best.at - beat) < 0.75) { const ms = ((beat - best.at) * 60000) / bpm; b.last = { ms, t: 0 }; hits.push(ms); }
  }
  const lat = ac ? `${((ac.baseLatency || 0) * 1000).toFixed(0)} ms base, ${((ac.outputLatency || 0) * 1000).toFixed(0)} ms output` : 'not started';
  const avg = hits.length ? `\nPresses in time: ${hits.length}, on average ${Math.round(Math.abs(hits.reduce((a, x) => a + x, 0) / hits.length))} ms ${hits.reduce((a, x) => a + x, 0) >= 0 ? 'late' : 'early'}.` : '';
  say(`${sounded ? '' : 'No sound yet: lift your finger once, or press Start. '}Press to script: ${toScript.toFixed(1)} ms. Audio latency: ${lat}.${avg}`);
  if (!reported && hits.length >= 8) { reported = true; window.__gfx?.report?.('handbells-latency', `press to script ${toScript.toFixed(1)} ms, audio ${lat}`, { toScript, base: ac?.baseLatency, output: ac?.outputLatency, mean: hits.reduce((a, x) => a + x, 0) / hits.length }); }
  stage.request();
}
// #endregion press

// #region bells
let last = 0, room = null;
function hallBack(W, H) {
  const k = canvas.width / canvas.clientWidth, cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
  const g = cv.getContext('2d'); g.scale(k, k);
  const r = g.createRadialGradient(W / 2, H * 0.2, 20, W / 2, H * 0.5, H); r.addColorStop(0, '#5a3524'); r.addColorStop(1, '#1d0f0a'); g.fillStyle = r; g.fillRect(0, 0, W, H);
  // A table covered in green baize, where handbells are put down.
  const top = H - 70; g.fillStyle = '#1e4a2c'; g.fillRect(0, top, W, H - top); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, top, W, 2);
  return { cv, W, H };
}
/** The light over the syllable being sung: where the span is inside the sheet, plus where the sheet is drawn. */
function drawLight(ctx, beat, sx, sy) {
  if (beat === null || beat < 0 || beat > LENGTH) return;
  let i = notes.findIndex((n) => beat < n.at + n.len); if (i < 0) return;
  const base = sheet.getBoundingClientRect(), box = (n) => { const r = n.span.getBoundingClientRect(); return [r.left - base.left + sx, r.top - base.top + sy, r.width, r.height]; };
  const a = box(notes[i]), f = clamp((beat - notes[i].at) / notes[i].len), nb = notes[i + 1] && box(notes[i + 1]);
  // Slide towards the next syllable in the last quarter of this one, if it's on the same line.
  const s = nb && Math.abs(nb[1] - a[1]) < 4 ? clamp((f - 0.75) / 0.25) : 0, x = a[0] + (nb ? (nb[0] - a[0]) * s : 0), w = a[2] + (nb ? (nb[2] - a[2]) * s : 0);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(255,214,120,.85)';
  ctx.beginPath(); ctx.roundRect(x - 4, a[1] - 1, w + 8, a[3] + 2, 6); ctx.fill(); ctx.restore();
}
function drawBell(ctx, b, x, y, w, dt, beat) {
  // The next note: this bell lights up during the beat before its turn.
  const next = beat === null ? null : notes.find((n) => n.at + 0.05 >= beat);
  b.glow += ((next && next.n === b.n && next.at - beat < 1 && holds(b.n) ? 1 : 0) - b.glow) * Math.min(1, dt * 12);
  b.v += (-b.swing * 140 - b.v * 5) * dt; b.swing += b.v * dt;
  const cx = x + w / 2, top = y + 62;
  ctx.save(); ctx.translate(cx, y + 10); ctx.rotate(b.swing * 0.05); ctx.translate(-cx, -y - 10);
  if (b.glow > 0.01) { const r = ctx.createRadialGradient(cx, top + 30, 4, cx, top + 30, 70); r.addColorStop(0, COLOUR[b.n] + 'cc'); r.addColorStop(1, COLOUR[b.n] + '00'); ctx.globalAlpha = b.glow; ctx.fillStyle = r; ctx.fillRect(cx - 70, top - 40, 140, 140); ctx.globalAlpha = 1; }
  // Brass: a flared bell from the bottom of the handle.
  const g = ctx.createLinearGradient(cx - 34, 0, cx + 34, 0); g.addColorStop(0, '#6d4a14'); g.addColorStop(0.3, '#f7dc8a'); g.addColorStop(0.45, '#fff3c4'); g.addColorStop(0.7, '#c08d2c'); g.addColorStop(1, '#5a3b0c');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - 9, top - 4); ctx.bezierCurveTo(cx - 22, top + 8, cx - 22, top + 40, cx - 34, top + 58); ctx.quadraticCurveTo(cx, top + 66, cx + 34, top + 58); ctx.bezierCurveTo(cx + 22, top + 40, cx + 22, top + 8, cx + 9, top - 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(40,24,4,.55)'; ctx.beginPath(); ctx.ellipse(cx, top + 58, 33, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  for (const r of b.rings) {
    r.t += dt; const k = r.t / 0.9;
    ctx.strokeStyle = COLOUR[b.n]; ctx.globalAlpha = (1 - k) * 0.8; ctx.lineWidth = 3 * (1 - k) + 0.5;
    ctx.beginPath(); ctx.ellipse(cx, top + 58, 34 + k * 46, 6 + k * 16, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  }
  b.rings = b.rings.filter((r) => r.t < 0.9);
  if (b.last) {
    b.last.t += dt; const ms = Math.round(b.last.ms), a = clamp(2 - b.last.t);
    ctx.globalAlpha = a; ctx.fillStyle = Math.abs(ms) < 60 ? '#b7f5a8' : '#ffd0a8'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(Math.abs(ms) < 25 ? 'on time' : `${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`, cx, y - 8); ctx.globalAlpha = 1;
    if (a <= 0) b.last = null;
  }
}
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  if (!room || room.W !== W || room.H !== H) room = hallBack(W, H);
  ctx.drawImage(room.cv, 0, 0, W, H);
  const beat = beatNow(now), [sx, sy] = spot(sheet);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
  if (!put(ctx, sheet, sx, sy)) { ctx.restore(); return true; }
  ctx.restore();
  drawLight(ctx, beat, sx, sy);
  if (beat !== null && beat < 0) { const cx = W / 2, cy = sy + sheet.offsetHeight / 2; ctx.fillStyle = 'rgba(42,23,16,.88)'; ctx.beginPath(); ctx.arc(cx, cy, 46, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffe9b8'; ctx.font = '700 56px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(Math.ceil(-beat)), cx, cy + 2); ctx.textBaseline = 'alphabetic'; }
  if (beat !== null) autoplay(beat);
  if (beat > 0 && counting) { counting = false; if (!hits.length) say('Press the bell that lights up.'); }
  for (const b of bells) { const [x, y] = spot(b.el, W, H); drawBell(ctx, b, x, y, b.el.offsetWidth, dt, beat); put(ctx, b.el, x, y); }
  if (beat !== null && beat > LENGTH + 2) stop(hits.length ? `${status.textContent}\nThe end.` : 'The end.');
  const busy = startAt !== null || bells.some((b) => b.rings.length || Math.abs(b.swing) + Math.abs(b.v) > 0.01 || b.last || b.glow > 0.01);
  if (!busy) last = 0;
  return busy;
});
window.__bells = { notes, bells, spot, beatNow, get startAt() { return startAt; }, press };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'Syllable boxes inside a drawn element can be found', expect: 'pass', why: 'Lay out a paragraph of spans in a drawable element and read each span\'s box relative to the element\'s box',
    run: async () => {
      const f = await drawn('<p drawable style="margin:0;width:200px;font:18px/1.5 Georgia"><span>Jin</span> <span>gle</span> <span>bells,</span> <span>jin</span> <span>gle</span> <span>bells,</span> <span>jin</span> <span>gle</span> <span>all</span></p>', 220, 100);
      const base = f.el.getBoundingClientRect(), r = [...f.el.children].map((s) => s.getBoundingClientRect()).map((b) => [b.left - base.left, b.top - base.top]);
      const ordered = r[1][0] > r[0][0], wrapped = r.at(-1)[1] > r[0][1];
      return need(ordered && wrapped, `First span at ${r[0].map(Math.round)}, second at ${r[1].map(Math.round)}, last at ${r.at(-1).map(Math.round)}.`);
    } },
  { name: 'A press on a drawn button reaches pointerdown', expect: 'pass', why: 'Draw a button, ask elementFromPoint() for its middle and send pointerdown there, timing how long the listener took to run',
    run: async () => {
      const f = await drawn('<button drawable style="all:revert;margin:0;width:56px;height:70px;border:0;background:#3e9a4b">E</button>', 80, 80);
      const r = f.cv.getBoundingClientRect(), el = document.elementFromPoint(r.left + 28, r.top + 35); let ms = null;
      el?.addEventListener('pointerdown', (e) => { ms = performance.now() - e.timeStamp; }, { once: true });
      el?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 28, clientY: r.top + 35 }));
      return need(el === f.el && ms !== null, el === f.el ? `The button, ${ms?.toFixed(1)} ms from the event's time stamp to the listener.` : `Got ${el?.localName ?? 'nothing'}.`);
    } },
  { name: 'Web Audio reports its latency on this device', expect: 'pass', why: 'Make an AudioContext asking for interactive latency and read baseLatency. It may be suspended until you tap, which is fine for this',
    run: async () => {
      const a = new AudioContext({ latencyHint: 'interactive' }), base = a.baseLatency, out = a.outputLatency, state = a.state; await a.close();
      return need(typeof base === 'number', `baseLatency ${(base * 1000).toFixed(1)} ms, outputLatency ${((out || 0) * 1000).toFixed(1)} ms (the context was ${state}).`);
    } },
  { name: 'This device\'s two clocks agree', expect: 'pass', why: 'Compare Date.now() with performance.timeOrigin + performance.now(). Phones that start together go by the first',
    run: async () => {
      const d = Date.now() - (performance.timeOrigin + performance.now());
      return need(Math.abs(d) < 1000, `They differ by ${d.toFixed(1)} ms.`);
    } },
];
runTests($('tests'), supported ? tests : []);
