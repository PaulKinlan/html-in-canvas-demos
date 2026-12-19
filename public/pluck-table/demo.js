// A table whose grid lines are strings you can pluck. The rota is a real <table> drawn by a 2D canvas, with
// no borders of its own. The canvas draws the grid as strings at the cell edges it reads from layout. A
// pointer that crosses a string bends it until it slips off, then the string rings as a damped standing
// wave and plays a note.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), rota = $('rota'), say = $('say'), status = $('status');
const GRIP = 24, DECAY = 1.4;

// #region strings
// One string per inner grid line, plus the outer edge. Each has a bend (while held) or a ring (after release).
let strings = [], tx = 0, ty = 0;
function layoutStrings(w, h) {
  const tw = rota.offsetWidth, th = rota.offsetHeight;
  tx = Math.round((w - tw) / 2); ty = Math.round((h - th) / 2);
  const row = rota.rows[0], xs = [0, ...[...row.cells].map((c) => c.offsetLeft + c.offsetWidth)];
  const ys = [0, ...[...rota.rows].map((r) => r.offsetTop + r.offsetHeight)];
  const key = xs.join() + '|' + ys.join();
  if (key === layoutStrings.key) return;
  layoutStrings.key = key;
  const old = new Map(strings.map((s) => [s.id, s]));
  strings = [
    ...xs.map((x, i) => ({ id: 'v' + i, v: true, at: x, from: 0, to: th })),
    ...ys.map((y, i) => ({ id: 'h' + i, v: false, at: y, from: 0, to: tw })),
  ].map((s) => Object.assign(s, { bend: 0, bendAt: 0.5, amp: 0, t0: 0, freq: 0 }, old.get(s.id) && { amp: old.get(s.id).amp, t0: old.get(s.id).t0 }));
}
// #endregion strings

// #region sound
// Karplus-Strong: a burst of noise fed round a short delay with an average. Pitch from the string's length,
// snapped to a pentatonic scale.
let audio = null;
function pluckSound(len, strength) {
  if (!$('sound').checked) return;
  audio ??= new AudioContext();
  const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  const step = steps[clamp(Math.round((1 - len / 420) * (steps.length - 1)), 0, steps.length - 1)], f = 196 * 2 ** (step / 12);
  const sr = audio.sampleRate, n = Math.round(sr / f), out = audio.createBuffer(1, Math.round(sr * 1.6), sr), d = out.getChannelData(0);
  const ring = Float32Array.from({ length: n }, () => Math.random() * 2 - 1);
  for (let i = 0; i < d.length; i++) { const j = i % n, v = ring[j]; d[i] = v * strength * 0.5; ring[j] = (v + ring[(j + 1) % n]) * 0.498; }
  const src = audio.createBufferSource(); src.buffer = out; src.connect(audio.destination); src.start();
  return f;
}
// #endregion sound

// #region paint
// The table's pixels near a moving string are pulled along with it: a copy of the drawn table, cut into
// strips across the string, each strip shifted by the string's shape at that point. The copy is pixels in a
// plain canvas, so the checkboxes keep their hit boxes where the table was drawn.
const copy = document.createElement('canvas'), cctx = copy.getContext('2d'), REACH = 26;
function shapeAt(s, u, wob) { return s.bend ? (u < s.bendAt ? u / s.bendAt : (1 - u) / (1 - s.bendAt)) * s.bend : Math.sin(Math.PI * u) * wob; }
function drag(ctx, s, wob) {
  const k = bench.width / bench.clientWidth, len = s.to - s.from, N = 24;
  // Cover the band first, so the unshifted table under it doesn't show through as a double.
  ctx.fillStyle = '#fffdf7';
  if (s.v) ctx.fillRect(tx + Math.max(0, s.at - REACH), ty + s.from, s.at + REACH - Math.max(0, s.at - REACH), len);
  else ctx.fillRect(tx + s.from, ty + Math.max(0, s.at - REACH), len, REACH * 2);
  // Strips along the string, and slices across it whose shift fades to nothing at the band's edge, so the
  // content bends smoothly instead of tearing.
  const SL = 6;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, off = shapeAt(s, u, wob) * 0.8, a = s.from + (i / N) * len, b = len / N + 0.5;
    for (let d = -REACH; d < REACH; d += SL) {
      const fall = (1 - Math.abs(d + SL / 2) / REACH) ** 2, o = off * fall, c = s.at + d;
      if (c < 0) continue;
      if (s.v) ctx.drawImage(copy, c * k, a * k, (SL + 0.5) * k, b * k, tx + c + o, ty + a, SL + 0.5, b);
      else ctx.drawImage(copy, a * k, c * k, b * k, (SL + 0.5) * k, tx + a, ty + c + o, b, SL + 0.5);
    }
  }
}
const stage = mount(bench, (ctx, w, h, now) => {
  layoutStrings(w, h);
  ctx.fillStyle = '#f7f3ea'; ctx.fillRect(0, 0, w, h);
  put(ctx, rota, tx, ty, rota.offsetWidth, rota.offsetHeight);
  let busy = false;
  const live = strings.filter((q) => q.bend || q.amp);
  if (live.length) {
    const k = bench.width / bench.clientWidth, W = Math.round(rota.offsetWidth * k), H = Math.round(rota.offsetHeight * k);
    if (copy.width !== W || copy.height !== H) { copy.width = W; copy.height = H; } else cctx.clearRect(0, 0, W, H);
    cctx.drawImage(bench, Math.round(tx * k), Math.round(ty * k), W, H, 0, 0, W, H);
  }
  for (const s of strings) {
    const len = s.to - s.from, t = (now - s.t0) / 1000;
    const ring = reducedMotion() ? 0 : s.amp * Math.exp(-t * DECAY);
    if (Math.abs(ring) > 0.05 || s.bend) busy = true; else s.amp = 0;
    const wob = Math.sin(t * (14 + 1800 / len)) * ring;
    if (s.bend || Math.abs(ring) > 0.3) drag(ctx, s, wob);
    ctx.strokeStyle = s.bend || Math.abs(ring) > 0.5 ? '#c2412d' : '#a99f8c';
    ctx.lineWidth = s.id === 'v0' || s.id === 'h0' || s.at === s.to ? 2 : 1.25;
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) {
      const u = k / 24, along = s.from + u * len;
      // While held: a straight-sided bend to the pointer. After: the first mode of a string.
      const shape = shapeAt(s, u, wob);
      const x = s.v ? tx + s.at + shape : tx + along, y = s.v ? ty + along : ty + s.at + shape;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  return busy;
});
// #endregion paint

// #region input
// A string is caught when the pointer comes within GRIP of it along its length and pulls it sideways. It
// lets go when the pull passes GRIP, or when the pointer leaves the string's span.
let last = null;
bench.addEventListener('pointermove', (e) => {
  const r = bench.getBoundingClientRect(), x = e.clientX - r.left - tx, y = e.clientY - r.top - ty;
  for (const s of strings) {
    const along = s.v ? y : x, across = s.v ? x - s.at : y - s.at, prev = last && (s.v ? last.x - s.at : last.y - s.at);
    const inSpan = along > s.from + 4 && along < s.to - 4;
    if (s.bend) {
      if (!inSpan || Math.abs(across) > GRIP) release(s, Math.abs(s.bend) / GRIP);
      else { s.bend = across; s.bendAt = (along - s.from) / (s.to - s.from); }
    } else if (inSpan && prev !== null && Math.sign(prev) !== Math.sign(across) && Math.abs(across) < GRIP) {
      s.bend = across || 0.01; s.bendAt = (along - s.from) / (s.to - s.from);
    }
  }
  last = { x, y };
  stage.request();
});
bench.addEventListener('pointerleave', () => { for (const s of strings) if (s.bend) release(s, 0.6); last = null; });
bench.addEventListener('pointerdown', () => { last = null; });
function release(s, strength) {
  s.amp = clamp(Math.abs(s.bend), 4, GRIP) * Math.sign(s.bend || 1); s.bend = 0; s.t0 = performance.now();
  const f = pluckSound(s.to - s.from, clamp(strength, 0.2, 1));
  navigator.vibrate?.(8);
  say.value = `Plucked the ${s.v ? 'column' : 'row'} line ${s.id.slice(1)}${f ? `, ${Math.round(f)} Hz` : ''}.`;
}
rota.addEventListener('change', (e) => {
  const cell = e.target.closest('td'), who = cell.parentElement.cells[0].textContent, day = rota.rows[0].cells[cell.cellIndex].textContent;
  say.value = `${who} ${e.target.checked ? 'cooks' : 'is off'} on ${day}.`;
});
// #endregion input

if (stage.plain) status.textContent = 'Without the API the rota is a plain table and there are no strings.';
window.__pluck = { get strings() { return strings; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<table id="ft" drawable style="border-collapse:collapse;font:14px system-ui;background:#fff"><tr><td style="border-right:2px solid #f00;padding:8px 23px">Ann</td><td style="padding:8px 17px"><input id="fc" type="checkbox"></td></tr><tr><td style="border-right:2px solid #f00;border-top:2px solid #f00;padding:8px 23px">Bo</td><td style="border-top:2px solid #f00;padding:8px 17px">x</td></tr></table>';
const tests = [
  { name: 'Cell edges read from layout land on the drawn table\'s own borders', expect: 'pass', why: 'Draw a table with red borders, compute the first column edge from offsetLeft + offsetWidth, read the pixel there',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 120), t = f.cv.querySelector('#ft');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(t, 10, 10, t.offsetWidth, t.offsetHeight); });
      await frame();
      const c0 = t.rows[0].cells[0], edge = 10 + c0.offsetLeft + c0.offsetWidth - 1, k = f.cv.width / 240;
      const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const d = g.getImageData(Math.round(edge * k), Math.round((10 + c0.offsetHeight / 2) * k), 1, 1).data;
      return need(d[0] > 180 && d[1] < 80, `Pixel at the computed edge (${edge} px): rgb(${d[0]}, ${d[1]}, ${d[2]}).`);
    } },
  { name: 'A checkbox in a drawn table cell takes the tap at its drawn place', expect: 'pass', why: 'Draw the table at 10, 10 and hit test the middle of the checkbox',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 240, 120), t = f.cv.querySelector('#ft'), cb = f.cv.querySelector('#fc');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(t, 10, 10, t.offsetWidth, t.offsetHeight); });
      await frame(); t.toggleAttribute('data-x');
      const tr = t.getBoundingClientRect(), cr = cb.getBoundingClientRect(), r = f.cv.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + 10 + cr.left - tr.left + cr.width / 2, r.top + 10 + cr.top - tr.top + cr.height / 2);
      return need(hit === cb, `Hit at the checkbox's drawn place: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
