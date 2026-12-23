// A jukebox. The playlist is an <ol>, each record's label is HTML that turns with the vinyl, and the tonearm is a
// range input tied to the song's current time.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, park, fixtureCanvas, reducedMotion, smooth } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
import { SONGS, SECONDS, render } from './songs.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('juke'), tone = $('tone'), audio = $('audio'), playButton = $('play'), reject = $('reject');
const DW = 400, DH = 724, C = { x: 200, y: 222 }, R = 118, LABEL = 128;
const say = (t) => { $('status').textContent = t; };

const records = SONGS.map((song, i) => {
  const li = document.createElement('li'); li.style.cssText = `--c:${song.colour};--i:${song.ink}`;
  li.innerHTML = `<button class="strip" drawable data-code="${song.code}" aria-pressed="false">${song.title}<small>${song.by}</small></button><div class="label" drawable><b>${song.title}</b><i>${song.code}</i><span>${song.by}<br>33⅓ rpm</span><input type="checkbox" aria-label="I like ${song.title}"></div>`;
  $('list').append(li);
  const [strip, label] = li.children; label.inert = true;
  return { song, strip, label, i, slot: i < 4 ? 50 + i * 7.5 : 327.5 + (i - 4) * 7.5, url: null };
});

// #region mechanism
// Where every moving part is. The steps below change these, and the frame draws them.
const m = { carriage: 200, drop: 0, grip: 0, x: C.x, y: C.y, face: 1, lift: 0, arm: 0 };
let quiet = false;                               // someone pressed Stop while the arm was still working
let on = records[0], held = null, wanted = null, working = false, speed = 0, angle = 0, stopping = null, moves = [];
on.label.inert = false;
/** Move some parts over a time, and wait until they get there. */
const move = (to, ms, ease = smooth) => new Promise((done) => { moves.push({ to, from: Object.fromEntries(Object.keys(to).map((k) => [k, m[k]])), ms: reducedMotion() ? 1 : ms, t: 0, ease, done }); stage.request(); });
const heavy = (t) => t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4;                       // slow to start and slow to stop
const land = (t) => t < 0.7 ? (t / 0.7) ** 2.4 : 1 - 0.09 * Math.sin((t - 0.7) / 0.3 * Math.PI);   // falls, then bounces once
const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? 0 : ms));
async function putAway() {
  await lower(false); halt(); while (speed > 1 || stopping) await wait(40);
  const r = on; r.label.inert = true;
  motor(300); await move({ carriage: C.x }, 380, heavy); await move({ drop: 1 }, 260); clunk(240, 0.5); await move({ grip: 1 }, 140);
  held = r; on = null; await move({ lift: 1 }, 220); await wait(60);
  motor(900); await Promise.all([move({ face: 0 }, 620), wait(140).then(() => move({ x: r.slot, carriage: r.slot }, 820, heavy))]);
  await move({ lift: 0 }, 200, land); clunk(170, 0.8); await move({ grip: 0 }, 120); held = null; await move({ drop: 0 }, 220);
}
async function fetchRecord(r) {
  motor(500); await move({ carriage: r.slot }, 480 + Math.abs(m.carriage - r.slot) * 1.6, heavy); await move({ drop: 1 }, 240); clunk(260, 0.5); await move({ grip: 1 }, 140);
  held = r; Object.assign(m, { x: r.slot, y: C.y, face: 0 }); await move({ lift: 1 }, 260); await wait(80);
  motor(1000); await Promise.all([move({ x: C.x, carriage: C.x }, 940, heavy), wait(260).then(() => move({ face: 1 }, 700))]);
  await wait(90); angle = 0; await move({ lift: 0 }, 330, land); clunk(110, 1); on = r; held = null; r.label.inert = false;
  await move({ grip: 0 }, 130); await move({ drop: 0 }, 260);
}
/** Do whatever was asked for last. Asking again while it's working changes what it fetches next. */
function pick(r) {
  wanted = r; for (const o of records) o.strip.setAttribute('aria-pressed', String(o === r));
  say(`${r.song.code}, ${r.song.title}.`); if (!working) { quiet = false; work(); }
}
async function work() {
  working = true; playButton.textContent = quiet ? 'Play' : 'Stop'; stage.request();
  try {
    do { while (wanted) { const next = wanted; if (on !== next) { if (on) await putAway(); if (wanted !== next) continue; await fetchRecord(next); } if (wanted === next) wanted = null; } if (!quiet) await start(); if (quiet && motorOn) { await lower(false); halt(); } } while (wanted);
  } finally { working = false; stage.request(); }
}
// #endregion mechanism

// #region tonearm
// The arm turns about P. The needle meets the record's edge at one angle and the last groove at another.
const P = { x: 340, y: 326 }, ARM = 150, OUT = 177.5, IN = 193.2, REST = 169.5;
const needle = (deg) => ({ x: P.x + ARM * Math.cos(deg * Math.PI / 180), y: P.y + ARM * Math.sin(deg * Math.PI / 180) });
const A = needle(OUT), B = needle(IN), along = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, turn: Math.atan2(B.y - A.y, B.x - A.x), long: Math.hypot(B.x - A.x, B.y - A.y) };
let dragging = false;
const played = () => tone.value / SECONDS;
async function lower(down) { if (!down) audio.pause(); await move({ arm: down ? 1 : 0 }, down ? 620 : 420); if (down) clunk(700, 0.15); }
tone.addEventListener('input', () => { dragging = true; audio.muted = true; seek(+tone.value); stage.request(); });
tone.addEventListener('change', () => { dragging = false; audio.muted = false; seek(+tone.value); say(`Needle down at ${Math.round(tone.value)} seconds.`); });
function seek(t) { if (audio.readyState) audio.currentTime = Math.min(t, SECONDS - 0.2); }
/** Once a frame: the song moves the range, unless you've got hold of it. */
const follow = () => { if (!dragging && !audio.paused) tone.value = audio.currentTime; };
// #endregion tonearm

async function start() {
  if (!on) return; const r = on;
  playButton.textContent = 'Stop'; stopping = null; motorOn = true; hum(); stage.request();
  if (!r.url) { r.url = URL.createObjectURL(await render(r.song)); }
  if (audio.src !== r.url) { audio.src = r.url; tone.value = 0; } else seek(+tone.value);
  await lower(true); if (wanted || quiet || !motorOn) return;
  try { await audio.play(); say(`Playing ${r.song.title} by ${r.song.by}.`); } catch (e) { say(`The song didn’t start: ${e.message}`); }
}
let motorOn = false;
/** Cut the motor. The record slows down and settles with its label the right way up. */
function halt() {
  motorOn = false; if (!working || quiet) playButton.textContent = 'Play';
  if (speed > 1) { const go = speed * 0.55, end = Math.ceil((angle + go) / 360) * 360; stopping = { from: angle, by: end - angle, t: 0, secs: Math.max(0.7, 2.4 * (end - angle) / speed) }; }
  stage.request();
}
playButton.addEventListener('click', async () => { if (working) { quiet = !quiet; playButton.textContent = quiet ? 'Play' : 'Stop'; return; } quiet = false; if (motorOn) { working = quiet = true; await lower(false); halt(); working = quiet = false; if (wanted) return work(); say('Stopped. You can select the words on the label.'); } else work(); });
reject.addEventListener('click', () => { const now = wanted ?? on ?? records[0]; pick(records[(now.i + 1) % 8]); });
audio.addEventListener('ended', () => { tone.value = 0; pick(records[((on?.i ?? 0) + 1) % 8]); });
$('list').addEventListener('click', (e) => { const r = records.find((o) => o.strip === e.target.closest('.strip')); if (r) { if (r === on && !working && motorOn) seek(tone.value = 0); else pick(r); } });
// A moving heart is caught as your finger lands on it. By the time you lift it, it has gone round.
let caught = 0;
$('list').addEventListener('pointerdown', (e) => { if (!e.target.matches('input') || speed < 20) return; caught = performance.now(); e.target.checked = !e.target.checked; e.target.dispatchEvent(new Event('change', { bubbles: true })); });
$('list').addEventListener('click', (e) => { if (e.target.matches('.label *') && performance.now() - caught < 700) e.preventDefault(); }, true);
$('list').addEventListener('change', (e) => { const n = records.filter((r) => r.label.querySelector('input').checked).length; say(`${e.target.checked ? 'Liked' : 'Not liked'}. ${n} of 8 hearts${speed > 100 ? ', and that one was moving' : ''}.`); });

// ---------------------------------------------------------------- pictures that don't change, kept in plain canvases
let art = null;
function pictures(px) {
  if (art?.px === px) return art; art = { px };
  const make = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * px); c.height = Math.ceil(h * px); const g = c.getContext('2d'); g.scale(px, px); draw(g); return c; };
  art.disc = make(R * 2 + 4, R * 2 + 4, (g) => {
    g.translate(R + 2, R + 2); g.fillStyle = '#0d0c10'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    for (let r = LABEL / 2 + 6; r < R - 3; r += 1.5) { g.strokeStyle = `rgba(255,255,255,${0.035 + 0.05 * Math.abs(Math.sin(r * 1.7))})`; g.lineWidth = 0.6; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.strokeStyle = '#000'; g.lineWidth = 1.6; for (const r of [79, 94, 106]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    const s = g.createConicGradient(0.5, 0, 0); for (const [o, a] of [[0, 0], [0.07, 0.24], [0.14, 0], [0.5, 0], [0.57, 0.2], [0.64, 0], [1, 0]]) s.addColorStop(o, `rgba(210,225,255,${a})`); g.fillStyle = s; g.beginPath(); g.arc(0, 0, R - 1, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, R - 0.8, 0, 7); g.stroke();
  });
  const shell = (g, i) => { g.beginPath(); g.moveTo(8 + i, DH - 8); g.lineTo(8 + i, 120); g.bezierCurveTo(8 + i, 32 + i * 0.7, 64, 8 + i, 200, 8 + i); g.bezierCurveTo(336, 8 + i, 392 - i, 32 + i * 0.7, 392 - i, 120); g.lineTo(392 - i, DH - 8); g.closePath(); };
  art.glass = (g) => { g.beginPath(); g.moveTo(36, 358); g.lineTo(36, 112); g.bezierCurveTo(36, 58, 66, 42, 200, 42); g.bezierCurveTo(334, 42, 364, 58, 364, 112); g.lineTo(364, 358); g.closePath(); };
  art.back = make(DW, DH, (g) => {
    const wood = g.createLinearGradient(0, 0, DW, 0); for (const [o, c] of [[0, '#3c160c'], [0.08, '#8a3d1e'], [0.5, '#6b2a14'], [0.92, '#8a3d1e'], [1, '#3c160c']]) wood.addColorStop(o, c);
    shell(g, 0); g.fillStyle = wood; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#e3b45e'; shell(g, 2); g.stroke(); shell(g, 21); g.stroke();
    // Behind the glass: a dark room with a mirrored back and the turntable's motor plate.
    g.save(); art.glass(g); g.clip(); const back = g.createRadialGradient(200, 180, 30, 200, 210, 230); back.addColorStop(0, '#8a3350'); back.addColorStop(0.6, '#43163a'); back.addColorStop(1, '#170818'); g.fillStyle = back; g.fillRect(0, 0, DW, 360);
    g.strokeStyle = 'rgba(255,190,150,0.10)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo(200, 222); g.lineTo(200 + 400 * Math.cos(i * Math.PI / 20), 222 + 400 * Math.sin(i * Math.PI / 20)); g.stroke(); }
    const plate = g.createConicGradient(0, C.x, C.y); for (let i = 0; i <= 8; i++) plate.addColorStop(i / 8, i % 2 ? '#8d909b' : '#e6e7ec'); g.fillStyle = plate; g.beginPath(); g.arc(C.x, C.y, 74, 0, 7); g.fill(); g.strokeStyle = '#55555f'; g.lineWidth = 3; for (const r of [73, 52, 30]) { g.beginPath(); g.arc(C.x, C.y, r, 0, 7); g.stroke(); }
    g.fillStyle = '#1b0f18'; for (const x of [44, 322]) { g.fillRect(x, 332, 34, 14); g.fillStyle = '#c9a253'; g.fillRect(x, 344, 34, 3); g.fillStyle = '#1b0f18'; }
    g.restore(); g.lineWidth = 5; g.strokeStyle = '#d9dbe2'; art.glass(g); g.stroke(); g.lineWidth = 1.5; g.strokeStyle = '#6d6f7a'; g.stroke();
    // The panel the title strips sit in, and the speaker below.
    g.fillStyle = '#1a0c10'; g.beginPath(); g.roundRect(33, 368, 334, 262, 10); g.fill(); g.strokeStyle = '#d9dbe2'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#220d0b'; g.beginPath(); g.roundRect(44, 640, 312, 66, 12); g.fill(); g.save(); g.clip(); g.lineWidth = 3; for (let i = -10; i < 30; i++) { g.strokeStyle = i % 2 ? '#c98f3b' : '#7d4f1c'; g.beginPath(); g.moveTo(40 + i * 16, 706); g.lineTo(76 + i * 16, 638); g.moveTo(40 + i * 16, 638); g.lineTo(76 + i * 16, 706); g.stroke(); } g.restore();
  });
  // The lit tube that runs up one side, over the top and down the other.
  art.tube = new Path2D(`M20.5 ${DH - 14}V120C20.5 41 70 19.5 200 19.5S379.5 41 379.5 120V${DH - 14}`);
  return art;
}

// #region label
/** Draw a record with its label. face is 1 when it's facing you and 0 when you're looking at its edge. */
function record(ctx, r, x, y, face, lift, turn) {
  const w = Math.max(0.028, Math.sin(face * Math.PI / 2)), s = 1 + lift * 0.045;
  ctx.save(); ctx.translate(x, y - lift * 9); ctx.scale(s * w, s);
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = (5 + lift * 16) * scale; ctx.shadowOffsetY = (3 + lift * 14) * scale; ctx.drawImage(art.disc, -R - 2, -R - 2, R * 2 + 4, R * 2 + 4); ctx.shadowColor = 'transparent';
  if (w > 0.1) { ctx.rotate(turn * Math.PI / 180); try { ctx.drawElementImage(r.label, -LABEL / 2, -LABEL / 2, LABEL, LABEL); } catch { missed = true; } } else { park(canvas, r.label); ctx.fillStyle = '#0d0c10'; ctx.fillRect(-R, -R, R * 2, R * 2); ctx.fillStyle = r.song.colour; ctx.fillRect(-R, -64, R * 2, 128); }
  ctx.restore();
}
function spin(dt) {
  if (stopping) { const s = stopping; s.t = Math.min(1, s.t + dt / s.secs); angle = s.from + s.by * (1 - (1 - s.t) ** 2.4); speed = s.by / s.secs * 2.4 * (1 - s.t) ** 1.4; if (s.t >= 1) { stopping = null; speed = 0; angle %= 360; } }
  else if (motorOn && on && !reducedMotion()) { speed += (200 - speed) * (1 - Math.exp(-dt * 2.6)); angle += speed * dt; }
}
// #endregion label

let last = 0, scale = 1, missed = false;
const parked = new WeakSet();
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; missed = false;
  for (const v of moves) { v.t = Math.min(1, v.t + dt * 1000 / v.ms); const e = v.ease(v.t); for (const k in v.to) m[k] = v.from[k] + (v.to[k] - v.from[k]) * e; }
  const finished = moves.filter((v) => v.t >= 1); moves = moves.filter((v) => v.t < 1); for (const v of finished) v.done();
  spin(dt); follow();
  const k = Math.min(W / DW, H / DH), dpr = canvas.width / canvas.clientWidth; scale = k * dpr; pictures(scale);
  ctx.save(); ctx.translate((W - DW * k) / 2, 0); ctx.scale(k, k); ctx.drawImage(art.back, 0, 0, DW, DH);
  const loud = !audio.paused && on ? Math.exp(-3.2 * ((audio.currentTime * on.song.bpm / 60) % 1)) : 0;
  lights(ctx, now / 1000, loud);
  const draw = (el, x, y, w, h) => { try { ctx.drawElementImage(el, x, y, w, h); } catch { missed = true; } };
  ctx.save(); art.glass(ctx); ctx.clip();
  // The records in their slots, the one on the spindle, and the one in the grip.
  for (const r of records) { if (r === on || r === held) continue; ctx.fillStyle = '#0d0c10'; ctx.fillRect(r.slot - 2.6, C.y - R, 5.2, R * 2); ctx.fillStyle = '#4b4753'; ctx.fillRect(r.slot - 2.6, C.y - R, 1.2, R * 2); ctx.fillStyle = r.song.colour; ctx.fillRect(r.slot - 2.6, C.y - 64, 5.2, 128); if (!parked.has(r)) { park(canvas, r.label); parked.add(r); } }
  if (on) { parked.delete(on); record(ctx, on, C.x, C.y, 1, on === held ? m.lift : 0, angle); }
  if (!on || !held) { ctx.fillStyle = '#d8dae2'; ctx.beginPath(); ctx.arc(C.x, C.y, 5, 0, 7); ctx.fill(); ctx.strokeStyle = '#55555f'; ctx.lineWidth = 1; ctx.stroke(); }
  if (held) { parked.delete(held); record(ctx, held, m.x, m.y, m.face, m.lift, 0); }
  gantry(ctx); ctx.restore();
  // The range first, then the arm over it.
  const long = along.long + 48; ctx.save(); ctx.translate(along.x, along.y); ctx.rotate(along.turn); draw(tone, -long / 2, -24, long, 48); ctx.restore();
  tonearm(ctx);
  // A shine on the glass.
  ctx.save(); art.glass(ctx); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.055)'; ctx.beginPath(); ctx.moveTo(60, 30); ctx.lineTo(150, 30); ctx.lineTo(40, 330); ctx.lineTo(20, 260); ctx.fill(); ctx.beginPath(); ctx.moveTo(170, 30); ctx.lineTo(192, 30); ctx.lineTo(56, 370); ctx.lineTo(36, 370); ctx.fill(); ctx.restore();
  for (const r of records) draw(r.strip, r.i < 4 ? 39 : 203, 375 + (r.i % 4) * 50, 158, 46);
  draw(playButton, 39, 576, 158, 48); draw(reject, 203, 576, 158, 48);
  ctx.restore();
  if (speed) canvas.toggleAttribute('data-turned');      // the browser forgets what it last found under the pointer
  return missed || !!moves.length || !!speed || !!stopping || working || !audio.paused;
});
function lights(ctx, t, loud) {
  const g = ctx.createLinearGradient(0, 0, 0, DH), run = audio.paused ? 0 : t * 0.12; for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 52 + run * 360) % 360} 95% ${54 + loud * 14}%)`);
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = g; ctx.globalAlpha = 0.22 + loud * 0.3; ctx.lineWidth = 20; ctx.stroke(art.tube); ctx.globalAlpha = 1; ctx.lineWidth = 11; ctx.stroke(art.tube); ctx.globalAlpha = 0.7; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(art.tube);
  // Bubbles going up the two sides.
  ctx.globalAlpha = 0.8; ctx.fillStyle = '#fff'; for (let i = 0; i < 22; i++) { const y = DH - 20 - ((i * 61 + (audio.paused ? 0 : t * (34 + (i % 5) * 9))) % (DH - 220)), x = (i % 2 ? 20.5 : 379.5) + Math.sin(y * 0.09 + i) * 2.4; ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 3) * 0.6, 0, 7); ctx.fill(); }
  ctx.restore();
}
function metal(ctx, x0, y0, x1, y1) { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#f4f5f8'); g.addColorStop(0.45, '#a9acb8'); g.addColorStop(0.55, '#747783'); g.addColorStop(1, '#d9dbe2'); return g; }
function gantry(ctx) {
  ctx.fillStyle = metal(ctx, 0, 74, 0, 82); ctx.fillRect(36, 74, 328, 8); ctx.fillStyle = '#3a3a44'; for (let x = 40; x < 364; x += 6) ctx.fillRect(x, 82, 3, 2.5);
  const x = m.carriage, top = 80 + m.drop * (C.y - R - 80) - (held ? m.lift * 9 + (R * 0.045) * m.lift : 0) + m.drop * 6, open = 9 - m.grip * 5.5;
  ctx.fillStyle = metal(ctx, x - 4, 0, x + 4, 0); ctx.fillRect(x - 4, 70, 8, Math.max(8, top - 66));
  for (const s of [-1, 1]) { ctx.save(); ctx.translate(x + s * open, top); ctx.fillStyle = metal(ctx, -4, 0, 4, 0); ctx.beginPath(); ctx.roundRect(-3.5, -8, 7, 24, 3); ctx.fill(); ctx.fillStyle = '#c0392b'; ctx.fillRect(s < 0 ? 1.2 : -3.5, 6, 2.4, 9); ctx.restore(); }
  ctx.fillStyle = metal(ctx, 0, 64, 0, 94); ctx.beginPath(); ctx.roundRect(x - 18, 64, 36, 25, 5); ctx.fill(); ctx.strokeStyle = '#4a4a55'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = working ? '#ff4b3a' : '#6b1c17'; ctx.beginPath(); ctx.arc(x + 11, 76, 3, 0, 7); ctx.fill(); ctx.save(); ctx.translate(x - 6, 76.5); ctx.rotate(x * 0.13); ctx.strokeStyle = '#4a4a55'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke(); } ctx.restore();
}
function tonearm(ctx) {
  const down = OUT + (IN - OUT) * played(), a = (REST + (down - REST) * smooth(Math.min(1, m.arm * 1.35))), high = 1 - smooth(Math.max(0, m.arm * 3 - 2)), wob = speed > 100 && m.arm > 0.99 ? Math.sin(angle * Math.PI / 180) * 0.16 : 0;
  ctx.save(); ctx.translate(P.x, P.y); ctx.rotate((a + wob - 180) * Math.PI / 180);
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6 * scale; ctx.shadowOffsetY = (4 + high * 8) * scale;
  ctx.strokeStyle = metal(ctx, 0, -4, 0, 4); ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-ARM + 26, 0); ctx.stroke();
  ctx.fillStyle = '#b3261e'; ctx.beginPath(); ctx.roundRect(-ARM - 9, -9, 38, 18, 5); ctx.fill(); ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-ARM - 4, -6, 28, 3); ctx.fillStyle = '#f7e3bb'; ctx.fillRect(-ARM - 1, -9, 2, 18);
  if (tone.matches(':focus-visible')) { ctx.strokeStyle = '#4c86ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-ARM - 14, -14, 48, 28, 9); ctx.stroke(); }
  ctx.restore(); ctx.fillStyle = metal(ctx, P.x - 15, P.y - 15, P.x + 15, P.y + 15); ctx.beginPath(); ctx.arc(P.x, P.y, 15, 0, 7); ctx.fill(); ctx.strokeStyle = '#4a4a55'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = '#4a4a55'; ctx.beginPath(); ctx.arc(P.x, P.y, 5, 0, 7); ctx.fill();
}
for (const t of ['focus', 'blur']) tone.addEventListener(t, () => stage.request());

// ---------------------------------------------------------------- the sounds of the machine
let live = null, rough = null;
const context = () => { live ??= new AudioContext(); if (!rough) { rough = live.createBuffer(1, live.sampleRate, live.sampleRate); const d = rough.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return live; };
function clunk(f, v) { try { const c = context(), t = c.currentTime, o = c.createOscillator(), g = c.createGain(), n = c.createBufferSource(), q = c.createBiquadFilter(), h = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.1); g.gain.setValueAtTime(v * 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.17); n.buffer = rough; q.type = 'bandpass'; q.frequency.value = f * 6; h.gain.setValueAtTime(v * 0.25, t); h.gain.exponentialRampToValueAtTime(0.001, t + 0.05); n.connect(q).connect(h).connect(c.destination); n.start(t); n.stop(t + 0.06); } catch {} }
function motor(ms) { try { const c = context(), t = c.currentTime, s = ms / 1000, o = c.createOscillator(), g = c.createGain(), q = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(50, t); o.frequency.linearRampToValueAtTime(118, t + s * 0.5); o.frequency.linearRampToValueAtTime(52, t + s); q.frequency.value = 480; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.05); g.gain.setValueAtTime(0.05, t + s * 0.85); g.gain.linearRampToValueAtTime(0, t + s); o.connect(q).connect(g).connect(c.destination); o.start(t); o.stop(t + s + 0.02); } catch {} }
function hum() { try { context().resume(); } catch {} }
window.__juke = { records, m, pick, get on() { return on; }, get speed() { return speed; }, get angle() { return angle; }, get working() { return working; } };

// ---------------------------------------------------------------- live checks
const DISC = '<div drawable style="position:absolute;left:0;top:0;width:120px;height:120px;border-radius:50%;background:#fff;color:#000;font:16px/20px monospace;text-align:center"><p style="margin:0;padding-top:24px">side one</p><input type="checkbox" style="all:revert;appearance:none;background:#c00;position:absolute;left:84px;top:48px;width:24px;height:24px;margin:0"></div>';
async function fixture() {
  const f = fixtureCanvas(testStage(), DISC, 160, 160); f.el = f.cv.firstElementChild; f.heart = f.el.querySelector('input');
  f.turn = (deg) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.translate(80, 80); f.ctx.rotate(deg * Math.PI / 180); f.ctx.drawElementImage(f.el, -60, -60, 120, 120); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (deg, x, y) => { f.cv.toggleAttribute('data-x'); const b = f.cv.getBoundingClientRect(), a = deg * Math.PI / 180; return document.elementFromPoint(b.left + 80 + x * Math.cos(a) - y * Math.sin(a), b.top + 80 + x * Math.sin(a) + y * Math.cos(a)); };
  await tick(); await tick(); return f;
}
const tests = [
  { name: 'The hit box of the heart turns with the label', expect: 'pass', why: 'Draw a round element at 24 angles, and ask what is under the middle of its checkbox each time',
    run: async () => { const f = await fixture(); let ok = 0; for (let i = 0; i < 24; i++) { await f.turn(i * 15); if (f.at(i * 15, 36, 0) === f.heart) ok++; } return need(ok === 24, `${ok} of 24 angles found the checkbox.`); } },
  { name: 'Text in a turned element can still be selected', expect: 'pass', why: 'Draw it at 0, 90 and 200 degrees, and ask for the letter under the start and the end of the words',
    run: async () => { const f = await fixture(), text = f.el.querySelector('p').firstChild, seen = []; for (const deg of [0, 90, 200]) { await f.turn(deg); f.cv.toggleAttribute('data-x'); const b = f.cv.getBoundingClientRect(), a = deg * Math.PI / 180, ask = (x, y) => document.caretPositionFromPoint(b.left + 80 + x * Math.cos(a) - y * Math.sin(a), b.top + 80 + x * Math.sin(a) + y * Math.cos(a)); const s = ask(-37, -26), e = ask(37, -26); seen.push(s?.offsetNode === text && e?.offsetNode === text ? text.data.slice(s.offset, e.offset) : 'nothing'); } return need(seen.every((s) => s === 'side one'), `At 0, 90 and 200 degrees: ${seen.map((s) => `“${s}”`).join(', ')}.`); } },
  { name: 'Turning the label doesn’t change its layout', expect: 'pass', why: 'Watch the element with a ResizeObserver and read its size while it goes round 30 times',
    run: async () => { const f = await fixture(); let n = -1; const o = new ResizeObserver(() => n++); o.observe(f.el); await tick(); for (let i = 0; i < 30; i++) await f.turn(i * 12); await tick(); o.disconnect(); return need(n === 0 && f.el.offsetWidth === 120, `${n} resizes in 30 draws, and it’s still ${f.el.offsetWidth} px wide.`); } },
  { name: 'A tune comes out as long as it should be', expect: 'pass', why: 'Render one of the songs and load it into an audio element',
    run: async () => { const t = performance.now(), blob = await render(SONGS[2]), ms = performance.now() - t, a = new Audio(URL.createObjectURL(blob)); await new Promise((r, j) => { a.onloadedmetadata = r; a.onerror = () => j(new Error('It didn’t load')); }); URL.revokeObjectURL(a.src); return need(Math.abs(a.duration - SECONDS) < 0.1, `${a.duration.toFixed(1)} seconds, ${(blob.size / 1e6).toFixed(1)} MB, made in ${Math.round(ms)} ms.`); } },
];
runTests($('tests'), tests);
