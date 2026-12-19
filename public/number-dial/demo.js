// Three dials that are range inputs bent into a ring. Each dial is a native <input type="range">. A 2D canvas
// draws the range once in a corner, copies that picture into a plain canvas, and lays it round the knob in
// slices, so the lit track you see is the range's own fill. An alpha-0 draw of the range over the knob gives
// it a square hit box, and the page turns a drag round the knob into the range's value.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, snapshot, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), clicks = $('clicks'), say = $('say'), status = $('status');
const dials = [...bench.querySelectorAll('.dial')].map((range) => ({
  range, face: $(range.id + '-face'), out: $(range.id + '-out'), unit: range.dataset.unit || '', shown: null, cx: 0, cy: 0, R: 0, A: 0,
}));
const SWEEP = Math.PI * 1.5, START = Math.PI * 0.75;         // 270 degrees, from bottom left round to bottom right
const SLICES = 56, RH = 22;                                   // slices round the ring, and the range's height

// #region bend
// Lay a strip (the range's picture, copied into a plain canvas) round a circle. The strip's left end goes at
// START and its right end at START + SWEEP. Each slice is rotated so the strip's x runs along the circle.
export function bend(ctx, strip, sy, sw, sh, cx, cy, radius, n = SLICES) {
  const step = SWEEP / n, dw = radius * step + 0.8;          // 0.8 px of overlap hides the seams
  for (let i = 0; i < n; i++) {
    const a = START + (i + 0.5) * step;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(a + Math.PI / 2);
    ctx.drawImage(strip, (i / n) * sw, sy, sw / n + 1, sh, -dw / 2, -radius - RH / 2, dw, RH);
    ctx.restore();
  }
}
// #endregion bend

// #region paint
const strip = document.createElement('canvas'), sctx = strip.getContext('2d');   // a plain canvas, never drawable
let layoutKey = '', lastPaint = 0, run = null;
const frac = (d) => (Number(d.range.value) - Number(d.range.min)) / (Number(d.range.max) - Number(d.range.min));

function layout(w, h) {
  const cell = w / dials.length, R = Math.round(clamp(cell * 0.24, 28, 54)), A = R + 15;
  dials.forEach((d, i) => { d.cx = cell * (i + 0.5); d.cy = h * 0.5; d.R = R; d.A = A; });
  const width = Math.round(SWEEP * A) + 'px', face = Math.round(R * 1.18) + 'px';
  const key = width + face;
  if (key !== layoutKey) {                                    // set sizes only when they change
    layoutKey = key;
    for (const d of dials) { d.range.style.width = width; d.face.style.width = d.face.style.height = face; d.face.style.fontSize = Math.round(R * 0.42) + 'px'; }
  }
}
function knob(ctx, d, now) {
  const { cx, cy, R, A } = d, k = frac(d), turn = START + d.shown * SWEEP;
  // Ticks, one per step (or one per two when there are many). Lit up to the value.
  const r = d.range, steps = Math.round((r.max - r.min) / r.step), every = steps > 24 ? 2 : 1;
  for (let s = 0; s <= steps; s += every) {
    const a = START + (s / steps) * SWEEP, lit = s / steps <= k + 1e-6, major = s === 0 || s === steps || s * 2 === steps;
    ctx.strokeStyle = lit ? '#ff6a2b' : 'rgba(255,255,255,0.22)'; ctx.lineWidth = major ? 2.4 : 1.6;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (A + 11), cy + Math.sin(a) * (A + 11));
    ctx.lineTo(cx + Math.cos(a) * (A + (major ? 19 : 16)), cy + Math.sin(a) * (A + (major ? 19 : 16))); ctx.stroke();
  }
  // The knob: a shadow, a machined skirt with grip notches that turn with the value, and a cap.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
  const skirt = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.4, R * 0.1, cx, cy, R);
  skirt.addColorStop(0, '#f4f4f2'); skirt.addColorStop(0.7, '#b9bbbe'); skirt.addColorStop(1, '#7d8085');
  ctx.fillStyle = skirt; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(40,42,48,0.35)'; ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const a = turn + (i / 36) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86); ctx.lineTo(cx + Math.cos(a) * R * 0.98, cy + Math.sin(a) * R * 0.98); ctx.stroke();
  }
  // The pointer on the skirt.
  ctx.strokeStyle = '#ff6a2b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx + Math.cos(turn) * R * 0.66, cy + Math.sin(turn) * R * 0.66); ctx.lineTo(cx + Math.cos(turn) * R * 0.84, cy + Math.sin(turn) * R * 0.84); ctx.stroke();
  // The face is HTML: the <output> with the value and the label. It stays upright while the skirt turns.
  const fw = d.face.offsetWidth;
  put(ctx, d.face, cx - fw / 2, cy - fw / 2, fw, fw);
  // A focus ring for keyboard users, since the range itself is drawn bent.
  if (d.range.matches(':focus-visible')) {
    ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3; ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx, cy, A + 23, 0, Math.PI * 2); ctx.stroke();
  }
}
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  layout(w, h);
  const dpr = bench.width / bench.clientWidth || 1, sw = dials[0].range.offsetWidth;
  // 1. Draw a picture of each range in the top left corner and copy it into the strip canvas. The picture comes
  // from captureElementImage(). Drawing it moves the range's hit box to the corner, so step 4 puts it back.
  if (strip.width !== Math.ceil(sw * dpr) || strip.height !== Math.ceil(RH * dpr * dials.length)) { strip.width = Math.ceil(sw * dpr); strip.height = Math.ceil(RH * dpr * dials.length); }
  sctx.clearRect(0, 0, strip.width, strip.height);
  dials.forEach((d, i) => {
    ctx.clearRect(0, 0, sw + 2, RH + 2);
    const pic = snapshot(bench, d.range);
    if (pic) { ctx.drawElementImage(pic, 0, 0, sw, RH); pic.close?.(); } else put(ctx, d.range, 0, 0, sw, RH);
    sctx.drawImage(bench, 0, 0, sw * dpr, RH * dpr, 0, i * RH * dpr, sw * dpr, RH * dpr);
  });
  // 2. The faceplate covers the corner.
  const plate = ctx.createLinearGradient(0, 0, 0, h);
  plate.addColorStop(0, '#2b2e34'); plate.addColorStop(1, '#17191d');
  ctx.fillStyle = plate; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);    // brushed lines
  // 3. Each dial: the bent range, the ticks, the knob and the face.
  let again = false;
  dials.forEach((d, i) => {
    const k = frac(d);
    if (d.shown === null || reducedMotion()) d.shown = k;
    d.shown += (k - d.shown) * (1 - Math.exp(-dt * 22));
    if (Math.abs(k - d.shown) > 0.0005) again = true; else d.shown = k;
    bend(ctx, strip, i * RH * dpr, sw * dpr, RH * dpr, d.cx, d.cy, d.A);
    knob(ctx, d, now);
  });
  put(ctx, clicks.parentElement, w - clicks.parentElement.offsetWidth - 14, h - clicks.parentElement.offsetHeight - 12);
  // 4. Each range's hit box goes over its knob, drawn last with no alpha, so a press on the knob is a press on the range.
  for (const d of dials) hitOnly(ctx, d.range, d.cx - d.R, d.cy - d.R, d.R * 2, d.R * 2);
  if (run) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; }
  return again;
});
// #endregion paint

// #region input
// The range would jump to wherever you press inside its box. preventDefault on pointerdown stops that; the
// page turns the drag into steps instead: round the knob if you pressed away from its middle, up and down if
// you pressed near the middle.
let drag = null, audio = null;
const toCanvas = (e) => { const b = bench.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
function setValue(d, v, source) {
  const r = d.range, before = r.value;
  r.value = String(v);                                       // the range snaps it to min, max and step
  if (r.value !== before) {
    r.dispatchEvent(new Event('input', { bubbles: true }));
    if (source !== 'key') detent();
  }
}
function detent() {
  if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(4);
  if (!clicks.checked || !audio) return;
  // A click: 4 ms of noise through a band-pass filter.
  const t = audio.currentTime, n = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.004), audio.sampleRate), data = n.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = audio.createBufferSource(), bp = audio.createBiquadFilter(), g = audio.createGain();
  src.buffer = n; bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 2; g.gain.value = 0.5;
  src.connect(bp).connect(g).connect(audio.destination); src.start(t);
}
for (const d of dials) {
  const r = d.range;
  r.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (e.isTrusted) { r.focus({ preventScroll: true }); audio ??= new AudioContext(); }
    r.setPointerCapture?.(e.pointerId);
    const p = toCanvas(e);
    drag = { d, id: e.pointerId, a: Math.atan2(p.y - d.cy, p.x - d.cx), y: p.y, acc: Number(r.value), round: Math.hypot(p.x - d.cx, p.y - d.cy) > d.R * 0.45 };
    begin();
  });
  r.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const p = toCanvas(e), span = r.max - r.min;
    if (drag.round) {
      const a = Math.atan2(p.y - d.cy, p.x - d.cx);
      let da = a - drag.a; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
      drag.acc += (da / SWEEP) * span; drag.a = a;
    } else drag.acc -= ((p.y - drag.y) / 160) * span;
    drag.y = p.y; drag.acc = clamp(drag.acc, Number(r.min), Number(r.max));
    setValue(d, drag.acc, 'drag');
  });
  const stop = () => { if (drag?.d === d) { drag = null; r.dispatchEvent(new Event('change', { bubbles: true })); end(); } };
  r.addEventListener('pointerup', stop); r.addEventListener('pointercancel', stop);
  r.addEventListener('keydown', (e) => { if (e.isTrusted) audio ??= new AudioContext(); });
  // The range's own input event, from the keys, a screen reader or the drag, updates the output.
  r.addEventListener('input', () => {
    const v = Number(r.value);
    d.out.value = (d.unit === 'dB' && v > 0 ? '+' : '') + v;
    r.setAttribute('aria-valuetext', d.out.value + (d.unit ? ' ' + d.unit : ''));
    stage.request();
  });
  r.addEventListener('change', () => { say.value = `${r.getAttribute('aria-label')} ${r.getAttribute('aria-valuetext')}`; });
  r.addEventListener('focus', () => stage.request()); r.addEventListener('blur', () => stage.request());
}
clicks.addEventListener('change', () => stage.request());
// A wheel event goes to the canvas, not to the range whose hit box is under the pointer (measured in
// Chromium 157), so the canvas finds the knob itself.
bench.addEventListener('wheel', (e) => {
  const p = toCanvas(e), d = dials.find((d) => Math.hypot(p.x - d.cx, p.y - d.cy) <= d.R);
  if (!d) return;
  e.preventDefault();
  setValue(d, Number(d.range.value) - Math.sign(e.deltaY) * Number(d.range.step), 'wheel');
}, { passive: false });
// #endregion input

function begin() { const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0 }; }
function end() {
  if (!run) return;
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last turn: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms.`;
    window.__gfx?.report?.('number-dial', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap) });
  }
  run = null;
}
if (stage.plain) status.textContent = 'Without the API the dials are plain range inputs with their outputs.';
window.__dial = { dials, setValue };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const RANGE = '<input id="fr" type="range" drawable min="0" max="10" step="1" value="3" style="all:revert;accent-color:#ff6a2b;width:300px;height:22px;margin:0">';
const tests = [
  { name: 'The range bent round a ring keeps its own fill colour', expect: 'pass', why: 'Draw a range at 3 of 10, copy it into a plain canvas, bend it round a ring, and compare a point early on the ring with a point late on it',
    run: async () => {
      const f = fixtureCanvas(testStage(), RANGE, 320, 260), r = f.cv.querySelector('#fr');
      await frame(); await frame();
      const dpr = f.cv.width / f.cv.clientWidth || 1, s = document.createElement('canvas'), out = document.createElement('canvas');
      s.width = 300 * dpr; s.height = RH * dpr; out.width = 260; out.height = 260;
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(r, 0, 0, 300, RH); });
      await frame();
      s.getContext('2d').drawImage(f.cv, 0, 0, 300 * dpr, RH * dpr, 0, 0, 300 * dpr, RH * dpr);
      const g = out.getContext('2d', { willReadFrequently: true });
      bend(g, s, 0, 300 * dpr, RH * dpr, 130, 130, 64);
      const at = (t) => { const a = START + t * SWEEP; return [...g.getImageData(Math.round(130 + Math.cos(a) * 64), Math.round(130 + Math.sin(a) * 64), 1, 1).data].slice(0, 3); };
      const early = at(0.12), late = at(0.8);
      const warm = (c) => c[0] - c[2];
      return need(warm(early) > 60 && warm(late) < 30, `12% round the ring: rgb(${early}). 80% round: rgb(${late}).`);
    } },
  { name: 'An alpha-0 draw puts the range\'s hit box over the knob', expect: 'pass', why: 'Draw a 300 by 22 range into a 100 by 100 square with no alpha, and hit test the middle and a point outside',
    run: async () => {
      const f = fixtureCanvas(testStage(), RANGE, 200, 160), r = f.cv.querySelector('#fr');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.globalAlpha = 0; f.ctx.drawElementImage(r, 50, 30, 100, 100); });
      await frame(); r.toggleAttribute('data-x');
      const b = f.cv.getBoundingClientRect(), mid = document.elementFromPoint(b.left + 100, b.top + 80), off = document.elementFromPoint(b.left + 100, b.top + 145);
      return need(mid === r && off !== r, `Middle of the knob: ${name(mid)}. Below it: ${name(off)}.`);
    } },
  { name: 'A new value names the range in the next paint event', expect: 'pass', why: 'Change the value with stepUp() and read changedElements in the next paint event',
    run: async () => {
      const f = fixtureCanvas(testStage(), RANGE, 320, 40), r = f.cv.querySelector('#fr');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(r, 0, 0, 300, RH); });
      r.stepUp();
      const e = await new Promise((res) => f.cv.addEventListener('paint', (ev) => { f.ctx.reset(); f.ctx.drawElementImage(r, 0, 0, 300, RH); res(ev); }, { once: true }));
      const names = [...(e.changedElements || [])].map(name).join(', ') || 'none';
      return need([...(e.changedElements || [])].includes(r), `Value ${r.value}. Changed elements: ${names}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
