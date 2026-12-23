// Words as objects. A message and a booking form are drawn by one 2D canvas. Pick a word or a phrase out of
// the message with your finger and carry it to a field: the word's own picture comes away from the page,
// turns into the field's type while you hold it over the field (a date, a time, a number), and goes in.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, easeOut, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('wo-desk'), note = $('wo-note'), body = $('wo-body'), form = $('wo-form'), say = $('wo-say');

// #region chips
// The message is cut into pieces that can be picked up: dates, times and phone numbers as whole phrases,
// every other word on its own. Each piece is a Range over the message's one text node.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const PHRASES = [
  /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/gi,
  /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/gi,
  /\b0\d{4}\s?\d{3}\s?\d{3}\b/g,
];
const text = body.firstChild;
const chips = [];
{
  const taken = [], s = text.data;
  for (const re of PHRASES) for (const m of s.matchAll(re)) { chips.push({ a: m.index, b: m.index + m[0].length }); taken.push([m.index, m.index + m[0].length]); }
  for (const w of new Intl.Segmenter('en', { granularity: 'word' }).segment(s)) {
    if (!w.isWordLike || taken.some(([a, b]) => w.index < b && w.index + w.segment.length > a)) continue;
    chips.push({ a: w.index, b: w.index + w.segment.length });
  }
  for (const c of chips) { c.text = s.slice(c.a, c.b); c.range = new Range(); c.range.setStart(text, c.a); c.range.setEnd(text, c.b); c.used = 0; }
}
// Range rectangles inside a drawn element are in drawn space, so take off where the canvas and the note are.
function chipRects(N) {
  const r = desk.getBoundingClientRect();
  for (const c of chips) c.rects = [...c.range.getClientRects()].map((q) => ({ x: q.left - r.left - N.x, y: q.top - r.top - N.y, w: q.width, h: q.height }));
}
// #endregion chips

// #region fields
// What each field makes of a word. A field that can't use the word says so and the word goes back.
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const today = new Date();
function asValue(input, word) {
  const w = word.trim(), low = w.toLowerCase();
  if (input.type === 'date') {
    const m = low.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)/), mi = m ? MONTHS.indexOf(m[2]) : -1;
    if (mi < 0) return null;
    let y = today.getFullYear(); const d = new Date(y, mi, +m[1]); if (d < today) y++;
    return `${y}-${String(mi + 1).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  }
  if (input.type === 'time') {
    const m = low.match(/^(\d{1,2})(?::(\d{2}))?\s?(am|pm)?$/); if (!m) return null;
    let h = +m[1] % 12 + (m[3] === 'pm' ? 12 : 0); if (!m[3]) h = +m[1];
    return h < 24 ? `${String(h).padStart(2, '0')}:${m[2] ?? '00'}` : null;
  }
  if (input.type === 'number') { const n = /^\d+$/.test(w) ? +w : NUM[low]; return n >= +input.min && n <= +input.max ? String(n) : null; }
  if (input.type === 'tel') return w.replace(/\D/g, '').length >= 10 ? w : null;
  return w;
}
function pretty(input, v) {
  if (input.type === 'date') return new Date(v + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (input.type === 'number') return `${v} guests`;
  return v;
}
// Text fields take the word where the caret was, with a space either side.
function putIn(input, v) {
  if (['date', 'time', 'number', 'tel'].includes(input.type) || !input.value) input.value = v;
  else {
    const at = input.selectionStart ?? input.value.length, before = input.value.slice(0, at), after = input.value.slice(at);
    const ins = (before && !/\s$/.test(before) ? ' ' : '') + v + (after && !/^\s/.test(after) ? ' ' : '');
    input.setRangeText(ins, at, at, 'end');
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
// #endregion fields

// #region layout
const fields = [...form.querySelectorAll('input, textarea')];
function places(w) {
  const nx = Math.round((w - note.offsetWidth) / 2), fx = Math.round((w - form.offsetWidth) / 2);
  return { N: { x: nx, y: 16 }, F: { x: fx, y: 16 + note.offsetHeight + 22 } };
}
function local(el, root) { let x = 0, y = 0, e = el; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; }
function fieldAt(px, py, F) {
  for (const f of fields) { const b = local(f.closest('label'), form); if (px >= F.x + b.x - 6 && px <= F.x + b.x + b.w + 6 && py >= F.y + b.y - 6 && py <= F.y + b.y + b.h + 6) return f; }
  return null;
}
// #endregion layout

// #region paint
// The word's picture is copied off the canvas when it's picked up, with drawImage(), into a small plain canvas.
const tile = document.createElement('canvas'), tctx = tile.getContext('2d');
let carry = null, flights = [], pending = null;
const PAPER = '#fffdf7';
const stage = mount(desk, (ctx, w, h, now) => {
  const { N, F } = places(w);
  ctx.fillStyle = '#2b3440'; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
  ctx.fillStyle = PAPER; ctx.fillRect(N.x, N.y, note.offsetWidth, note.offsetHeight);
  ctx.fillStyle = '#f4f1ea'; ctx.fillRect(F.x, F.y, form.offsetWidth, form.offsetHeight); ctx.restore();
  put(ctx, note, N.x, N.y, note.offsetWidth, note.offsetHeight);
  chipRects(N);
  // Every piece that can be picked up has a dotted line under it, the shape of the piece.
  ctx.save(); ctx.setLineDash([2, 3]); ctx.lineWidth = 1.5;
  for (const c of chips) for (const q of c.rects) {
    const on = c === pending || c === carry?.chip;
    ctx.strokeStyle = on ? '#c2410c' : c.used ? 'rgba(22,101,52,0.7)' : 'rgba(60,60,80,0.35)';
    ctx.beginPath(); ctx.moveTo(N.x + q.x, N.y + q.y + q.h - 1); ctx.lineTo(N.x + q.x + q.w, N.y + q.y + q.h - 1); ctx.stroke();
    if (c === pending) { ctx.fillStyle = 'rgba(194,65,12,0.14)'; ctx.fillRect(N.x + q.x - 2, N.y + q.y, q.w + 4, q.h); }
  }
  ctx.restore();
  // Where a carried word came from is left as a hole in the paper.
  if (carry?.lifted) for (const q of carry.chip.rects) {
    ctx.fillStyle = '#e8e2d4'; ctx.fillRect(N.x + q.x - 1, N.y + q.y, q.w + 2, q.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.setLineDash([3, 2]); ctx.strokeRect(N.x + q.x - 1, N.y + q.y, q.w + 2, q.h); ctx.setLineDash([]);
  }
  put(ctx, form, F.x, F.y, form.offsetWidth, form.offsetHeight);
  // The field under a carried word lights up green if it can use the word, red if it can't.
  if (carry?.over) {
    const b = local(carry.over.closest('label'), form), ok = carry.value != null;
    ctx.save(); ctx.strokeStyle = ok ? '#16a34a' : '#dc2626'; ctx.lineWidth = 3; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.roundRect(F.x + b.x - 4, F.y + b.y - 3, b.w + 8, b.h + 6, 8); ctx.stroke(); ctx.restore();
  }
  let busy = false;
  // Words in flight, to a field or back home.
  flights = flights.filter((f) => {
    const t = reducedMotion() ? 1 : clamp((now - f.t0) / 320), e = easeOut(t);
    const x = lerp(f.from.x, f.to.x, e), y = lerp(f.from.y, f.to.y, e), s = lerp(f.s0, f.s1, e);
    ctx.save(); ctx.globalAlpha = f.fade ? 1 - e * 0.9 : 1; ctx.translate(x, y); ctx.scale(s, s);
    ctx.drawImage(f.img, -f.w / 2, -f.h / 2, f.w, f.h); ctx.restore();
    if (t >= 1) { f.done?.(); return false; }
    busy = true; return true;
  });
  if (carry?.lifted) {
    // The carried word: bigger, lifted with a shadow, swinging a little with the finger's speed. Over a field
    // that can take it, the field's version of the word hangs under it.
    const c = carry, s = 1.35;
    c.tilt = lerp(c.tilt, clamp(c.vx * 0.02, -0.5, 0.5), 0.3); c.vx *= 0.8;
    ctx.save(); ctx.translate(c.x, c.y - 34); ctx.rotate(c.tilt); ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 6;
    ctx.fillStyle = PAPER; ctx.fillRect(-c.w / 2 - 3, -c.h / 2 - 1, c.w + 6, c.h + 2); ctx.shadowColor = 'transparent';
    ctx.drawImage(tile, -c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
    if (c.over && c.value != null) {
      const label = '→ ' + pretty(c.over, c.value);
      ctx.font = '600 13px system-ui, sans-serif'; const tw = ctx.measureText(label).width;
      ctx.fillStyle = '#166534'; ctx.beginPath(); ctx.roundRect(c.x - tw / 2 - 8, c.y - 10, tw + 16, 22, 11); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(label, c.x, c.y + 5);
    }
    busy = Math.abs(c.vx) > 0.05 || busy;
  }
  return busy;
});
// #endregion paint

// #region input
// The message has touch-action: none, so a finger on it carries a word and doesn't scroll. A tap with no
// drag picks the word up instead: the next tap on a field puts it there.
const pt = (e) => { const r = desk.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function chipAt(p) {
  const { N } = places(desk.clientWidth); chipRects(N);
  return chips.find((c) => c.rects.some((q) => p.x >= N.x + q.x - 3 && p.x <= N.x + q.x + q.w + 3 && p.y >= N.y + q.y - 2 && p.y <= N.y + q.y + q.h + 2));
}
function grab(chip) {
  const { N } = places(desk.clientWidth), q = chip.rects[0], k = desk.width / desk.clientWidth;
  // A phrase that wraps onto two lines is picked up by its first line's piece plus the rest, laid end to end.
  const parts = chip.rects, w = parts.reduce((a, r) => a + r.w, 0), h = Math.max(...parts.map((r) => r.h));
  tile.width = Math.ceil((w + 2) * k); tile.height = Math.ceil(h * k); tctx.clearRect(0, 0, tile.width, tile.height);
  let x = 0; for (const r of parts) { tctx.drawImage(desk, (N.x + r.x) * k, (N.y + r.y) * k, r.w * k, r.h * k, x * k, 0, r.w * k, r.h * k); x += r.w; }
  return { w: w + 2, h, home: { x: N.x + q.x + w / 2, y: N.y + q.y + h / 2 } };
}
function deliver(chip, input, from, size) {
  const v = asValue(input, chip.text), { F } = places(desk.clientWidth), b = local(input, form);
  const img = document.createElement('canvas'); img.width = tile.width; img.height = tile.height; img.getContext('2d').drawImage(tile, 0, 0);
  if (v == null) {
    flights.push({ img, w: size.w, h: size.h, from, to: size.home, s0: 1.35, s1: 1, t0: performance.now() });
    say.value = `“${chip.text}” doesn't fit ${input.dataset.kind}, so it went back.`;
  } else {
    flights.push({ img, w: size.w, h: size.h, from, to: { x: F.x + b.x + 10 + size.w / 2, y: F.y + b.y + b.h / 2 }, s0: 1.35, s1: 1, t0: performance.now(), fade: true,
      done: () => { putIn(input, v); chip.used = 1; say.value = `“${chip.text}” went into ${input.dataset.kind} as ${pretty(input, v)}.`; stage.request(); } });
  }
  stage.request();
}
desk.addEventListener('pointerdown', (e) => {
  const p = pt(e);
  if (note.contains(e.target)) {
    const chip = chipAt(p); if (!chip) return;
    e.preventDefault();
    carry = { chip, id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, vx: 0, tilt: 0, lifted: false, over: null, value: null };
    desk.setPointerCapture(e.pointerId); stage.request();
  } else if (pending && fields.includes(e.target)) {
    // Second half of tap, tap: the word goes into the field that was tapped.
    // The tap's own click is cancelled, so a date or time field doesn't open its picker over the word.
    const chip = pending; pending = null; const size = grab(chip); swallow = e.target;
    deliver(chip, e.target, size.home, size);
  }
}, { capture: true });
let swallow = null;
desk.addEventListener('click', (e) => { if (swallow && e.target === swallow) { e.preventDefault(); swallow = null; } }, { capture: true });
desk.addEventListener('pointermove', (e) => {
  const c = carry; if (!c || e.pointerId !== c.id) return;
  const p = pt(e);
  if (!c.lifted && Math.hypot(p.x - c.x0, p.y - c.y0) > 6) { Object.assign(c, grab(c.chip)); c.lifted = true; pending = null; }
  c.vx = p.x - c.x; c.x = p.x; c.y = p.y;
  if (c.lifted) { const { F } = places(desk.clientWidth); c.over = fieldAt(p.x, p.y - 34, F); c.value = c.over ? asValue(c.over, c.chip.text) : null; }
  stage.request();
});
const end = (e) => {
  const c = carry; if (!c || e.pointerId !== c.id) return; carry = null;
  if (!c.lifted) { pending = pending === c.chip ? null : c.chip; say.value = pending ? `Picked up “${c.chip.text}”. Tap a field to put it there.` : ''; }
  else if (c.over && e.type === 'pointerup') deliver(c.chip, c.over, { x: c.x, y: c.y - 34 }, c);
  else flights.push({ img: Object.assign(document.createElement('canvas'), { width: tile.width, height: tile.height }), w: c.w, h: c.h, from: { x: c.x, y: c.y - 34 }, to: c.home, s0: 1.35, s1: 1, t0: performance.now() }), flights.at(-1).img.getContext('2d').drawImage(tile, 0, 0);
  stage.request();
};
desk.addEventListener('pointerup', end);
desk.addEventListener('pointercancel', end);
form.addEventListener('input', () => stage.request());
form.addEventListener('submit', (e) => { e.preventDefault(); say.value = form.checkValidity() ? `Booked: ${[...new FormData(form)].map(([, v]) => v).filter(Boolean).join(', ')}.` : 'Some fields are still empty or wrong.'; });
form.addEventListener('reset', () => { for (const c of chips) c.used = 0; setTimeout(() => stage.request()); });
// #endregion input

if (stage.plain) $('wo-status').textContent = 'Without the API the message and form are plain HTML: copy and paste instead.';
window.__words = { chips, places, fields, form, local, asValue };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<p id="fp" drawable style="width:200px;margin:0;padding:6px;background:#fff;font:16px system-ui">table at Rosa\'s for Friday</p>';
const tests = [
  { name: 'A word\'s Range rectangle moves with the draw', expect: 'pass', why: 'Draw the paragraph at x 10, then at x 90, and read the rectangle of "Rosa\'s" each time',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 320, 60), el = f.cv.querySelector('#fp'), r = new Range(), t = el.firstChild;
      r.setStart(t, 9); r.setEnd(t, 15);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 10, 5, el.offsetWidth, el.offsetHeight); }); await frame();
      const a = r.getClientRects()[0].left;
      await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 90, 5, el.offsetWidth, el.offsetHeight); }); await frame();
      const b = r.getClientRects()[0].left;
      return need(Math.abs(b - a - 80) < 1.5, `The rectangle moved ${(b - a).toFixed(1)} px for an 80 px move of the draw.`);
    } },
  { name: 'caretPositionFromPoint() finds the word at a drawn point', expect: 'pass', why: 'Draw the paragraph at x 60 and ask for the caret at the middle of the drawn "Friday"',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 320, 60), el = f.cv.querySelector('#fp'), t = el.firstChild, r = new Range();
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 60, 5, el.offsetWidth, el.offsetHeight); }); await frame();
      r.setStart(t, 20); r.setEnd(t, 26); const q = r.getClientRects()[0];
      const c = document.caretPositionFromPoint?.(q.left + q.width / 2, q.top + q.height / 2);
      if (!c) throw new Error('No caretPositionFromPoint() here.');
      return need(c.offsetNode === t && c.offset >= 20 && c.offset <= 26, `Caret at offset ${c.offset} in ${c.offsetNode === t ? 'the paragraph' : c.offsetNode?.nodeName}.`);
    } },
  { name: 'A date input refuses a value that isn\'t a date', expect: 'pass', why: 'Set "Friday" and then "2027-03-12" on a date input and read value back',
    run: async () => {
      const i = document.createElement('input'); i.type = 'date'; i.value = 'Friday'; const a = i.value; i.value = '2027-03-12';
      return need(a === '' && i.value === '2027-03-12', `"Friday" gave "${a}", the ISO date gave "${i.value}".`);
    } },
];
runTests($('tests'), supported ? tests : []);
