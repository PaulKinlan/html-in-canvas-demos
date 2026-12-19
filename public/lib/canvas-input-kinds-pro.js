// canvas-input-kinds-pro.js: controls that native apps and design systems have and HTML does not, each
// built on the native input that holds its value. Pick one with kind="…" on <canvas-input>.
//
//   dial      type=range     a knob turned round an arc (a thermostat, a volume knob)
//   ruler     type=number    a tape that is dragged under a pointer (weight and height in fitness apps)
//   pin       type=password  dots and a keypad of the page's own, with no system keyboard (a banking PIN)
//   dialpad   type=tel       a phone keypad with letters under the digits
//   slide     type=checkbox  slide a handle to the end to confirm (a payment, a delete)
//   chips     checkboxes     filter chips that wrap (Material's filter chips)
//   mood      radios         five faces from unhappy to happy
//   daynight  role=switch    a sun that crosses the track and becomes a moon
//   palette   type=search    a command palette: suggestions from the input's datalist, arrow keys, Enter
//   compose   textarea       grows with its text, with a ring that fills toward the limit
//   avatar    type=file      one photo in a circle, dragged and zoomed into place
//
// In each of them the input is still what the form submits, what a label names, what Tab reaches and
// what validation checks. The extra parts are real buttons or one focusable element, and the canvas
// draws the picture.

import { mix, alpha, text, pill, ring, clamp, Spring } from './canvas-input-draw.js';

const springs = new WeakMap();
const spring = (el, v, k) => { let s = springs.get(el); if (!s) { s = new Spring(v, k); springs.set(el, s); } return s; };
const focusVisible = (el) => el.matches(':focus-visible');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* a pointer made by script has no id to capture */ } };
const fire = (el, ...types) => { for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true })); };
const format = (el, v) => {
  const spec = el.dataset.format;
  if (!spec) return String(v) + (el.dataset.unit || '');
  const [style, arg] = spec.split(':');
  try { return new Intl.NumberFormat(undefined, style === 'currency' ? { style, currency: arg, maximumFractionDigits: 0 } : style === 'unit' ? { style, unit: arg, maximumFractionDigits: 1 } : {}).format(v); } catch { return String(v); }
};
const lim = (el) => { const min = Number(el.min || 0), max = Number(el.max || 100); return { min, max, step: Number(el.step) || 1 }; };
const SET_CSS = (k, type) => `
canvas-input[kind-now=${k}] fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
canvas-input[kind-now=${k}] legend { padding: 0 0 6px; font-weight: 600; font-size: 0.95em; }
canvas-input[kind-now=${k}] label { position: relative; cursor: pointer; -webkit-tap-highlight-color: transparent; }
canvas-input[kind-now=${k}] label > input[type=${type}] { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; opacity: 0; }`;

// #region dial
// A knob. The arc runs 270 degrees from the lower left round the top to the lower right. A press or a
// drag anywhere on it sets the value from the angle, and a drag cannot jump across the gap at the bottom.
// The range input takes no pointer (its own track would read the x position), but it keeps the focus and
// its arrow, Page and Home keys. data-scale="heat" colours the arc from cold to warm.
const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;
const dial = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=dial] > input[type=range] { width: 100%; height: 236px; margin: 0; pointer-events: none; }`,
  build(api) {
    const { input, parts } = api, field = parts.field;
    field.style.touchAction = 'none'; field.style.cursor = 'grab';
    let drag = false;
    const p = () => { const { min, max } = lim(input); return clamp((Number(input.value) - min) / ((max - min) || 1)); };
    const at = (e) => {
      const r = field.getBoundingClientRect();
      const a = (Math.atan2(e.clientY - (r.top + r.height / 2 + 8), e.clientX - (r.left + r.width / 2)) - A0 + Math.PI * 4) % (Math.PI * 2);
      let q = a / SWEEP;
      if (q > 1) q = q > 1 + (Math.PI * 2 / SWEEP - 1) / 2 ? 0 : 1;      // in the gap: the nearer end
      const now = p();
      if (Math.abs(q - now) > 0.6) q = now > 0.5 ? 1 : 0;                 // no jump across the gap
      const { min, max, step } = lim(input);
      const v = String(Number((min + Math.round((q * (max - min)) / step) * step).toFixed(6)));
      if (v !== input.value) { input.value = v; fire(input, 'input'); }
    };
    // A press made by script (a live check) leaves the focus where it is.
    api.on(field, 'pointerdown', (e) => { if (e.button || input.disabled || api.host.plain) return; capture(field, e); if (e.isTrusted) input.focus({ preventScroll: true }); drag = true; at(e); api.request(); });
    api.on(field, 'pointermove', (e) => { if (drag) at(e); });
    const up = () => { if (!drag) return; drag = false; fire(input, 'change'); api.request(); };
    api.on(field, 'pointerup', up); api.on(field, 'pointercancel', up);
    api.state.held = () => drag;
  },
  under(api, g) {
    const { ctx, brand } = g, el = api.input;
    const r = g.rect(el); if (!r) return;
    const { min, max } = lim(el);
    const target = clamp((Number(el.value) - min) / ((max - min) || 1));
    const p = spring(el, target, 0.35).set(target); if (p.step()) g.again();
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2 + 8, R = Math.min(r.w, r.h) / 2 - 22;
    const heat = el.dataset.scale === 'heat';
    // Cold to warm through violet, so the middle of the scale is not grey.
    const HEAT = ['#38bdf8', '#818cf8', '#e879f9', '#fb7185', '#f97316'];
    const colour = (q) => { if (!heat) return brand.accent; const x = clamp(q) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(x)); return mix(HEAT[i], HEAT[i + 1], x - i); };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = alpha(brand.ink, 0.12); ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(cx, cy, R, A0, A0 + SWEEP); ctx.stroke();
    // The filled part, in short pieces so the colour can change along it.
    const pieces = heat ? 40 : 1;
    for (let i = 0; i < pieces; i++) {
      const a = (i / pieces) * p.v, b = ((i + 1) / pieces) * p.v;
      if (b <= a) continue;
      ctx.strokeStyle = colour(b); ctx.lineCap = i === 0 || i === pieces - 1 ? 'round' : 'butt';
      ctx.beginPath(); ctx.arc(cx, cy, R, A0 + a * SWEEP, A0 + b * SWEEP + (i < pieces - 1 ? 0.02 : 0)); ctx.stroke();
    }
    // Ticks inside the arc, at the datalist's values or every tenth.
    const marks = el.list ? [...el.list.options].map((o) => [clamp((Number(o.value) - min) / ((max - min) || 1)), o.label]) : Array.from({ length: 11 }, (_, i) => [i / 10, '']);
    for (const [q, label] of marks) {
      const a = A0 + q * SWEEP, c = Math.cos(a), s = Math.sin(a);
      ctx.strokeStyle = alpha(brand.ink, q <= p.v + 0.001 ? 0.7 : 0.3); ctx.lineWidth = 2; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(cx + c * (R - 15), cy + s * (R - 15)); ctx.lineTo(cx + c * (R - 22), cy + s * (R - 22)); ctx.stroke();
      if (label) text(ctx, label, cx + c * (R - 36), cy + s * (R - 36), { size: 11, color: alpha(brand.ink, 0.7), align: 'center', font: brand.font });
    }
    const held = api.state.held() || el.matches(':focus');
    const lift = spring(api.parts, 0, 0.3).set(held ? 1 : 0); if (lift.step()) g.again();
    const ta = A0 + p.v * SWEEP, tx = cx + Math.cos(ta) * R, ty = cy + Math.sin(ta) * R;
    ctx.shadowColor = brand.shadow; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillStyle = brand.surface; ctx.beginPath(); ctx.arc(tx, ty, 13 + lift.v * 2, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = colour(p.v); ctx.lineWidth = 3; ctx.stroke();
    text(ctx, format(el, el.value), cx, cy - 4, { size: 40, weight: 650, color: brand.ink, align: 'center', font: brand.font });
    if (el.dataset.caption) text(ctx, el.dataset.caption, cx, cy + 28, { size: 12.5, color: alpha(brand.ink, 0.65), align: 'center', font: brand.font });
    text(ctx, format(el, min), cx - R * 0.72, cy + R * 0.98, { size: 11, color: alpha(brand.ink, 0.6), align: 'center', font: brand.font });
    text(ctx, format(el, max), cx + R * 0.72, cy + R * 0.98, { size: 11, color: alpha(brand.ink, 0.6), align: 'center', font: brand.font });
    ctx.restore();
    if (focusVisible(el)) ring(g, { x: tx - 15, y: ty - 15, w: 30, h: 30 }, 15);
  },
};
// #endregion dial

// #region ruler
// The number field stays a field you can type in. Under it is a tape with a tick for each step. Dragging
// the tape moves the value, and it keeps moving after a flick and slows. The tape is not in the tab
// order: the keyboard has the field and its arrow keys.
const TICK = 9;
const ruler = {
  css: `canvas-input[kind-now=ruler] > input { text-align: center; font-size: 22px; font-weight: 650; font-variant-numeric: tabular-nums; -moz-appearance: textfield; }
canvas-input[kind-now=ruler] > input::-webkit-inner-spin-button { display: none; }`,
  build(api) {
    const { input, parts, make } = api;
    input.setAttribute('inputmode', Number.isInteger(Number(input.step) || 1) ? 'numeric' : 'decimal');
    const tape = api.state.tape = make('div', { class: 'drawn-only', 'aria-hidden': 'true', style: 'width:100%;height:62px;touch-action:none;cursor:ew-resize' }, parts.below);
    const s = api.state.roll = { pos: 0, vel: 0, drag: null, last: 0 };
    const { step } = lim(input);
    const bounds = () => [input.min === '' ? -Infinity : Number(input.min) / step, input.max === '' ? Infinity : Number(input.max) / step];
    const fromInput = () => { const v = input.valueAsNumber; if (Number.isFinite(v) && !s.drag && Math.abs(s.vel) < 0.01) s.pos = v / step; };
    api.state.write = () => {
      const v = String(Number((Math.round(s.pos) * step).toFixed(6)));
      if (v !== input.value) { input.value = v; api.state.own = true; fire(input, 'input'); api.state.own = false; }
    };
    api.state.bounds = bounds;
    tape.addEventListener('pointerdown', (e) => { if (e.button || input.disabled) return; capture(tape, e); fromInput(); s.drag = { x: e.clientX, pos: s.pos, last: e.clientX, t: performance.now(), v: 0 }; s.vel = 0; });
    tape.addEventListener('pointermove', (e) => {
      const d = s.drag; if (!d) return;
      const now = performance.now(), dt = Math.max(1, now - d.t);
      d.v = 0.6 * d.v + 0.4 * (-(e.clientX - d.last) / TICK / dt * 1000); d.last = e.clientX; d.t = now;
      const [lo, hi] = bounds();
      s.pos = clamp(d.pos - (e.clientX - d.x) / TICK, lo, hi);
      api.state.write(); api.request();
    });
    const up = () => { const d = s.drag; if (!d) return; s.drag = null; s.vel = reduced.matches || performance.now() - d.t > 80 ? 0 : clamp(d.v, -120, 120); s.settle = true; api.animate(2500); };
    tape.addEventListener('pointerup', up); tape.addEventListener('pointercancel', up);
    const sync = () => { if (!api.state.own) { fromInput(); } api.parts.aux.textContent = Number.isFinite(input.valueAsNumber) && (input.dataset.format || input.dataset.unit) ? format(input, input.valueAsNumber) : ''; api.request(); };
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g, el = api.input, s = api.state.roll;
    const r = g.rect(api.state.tape); if (!r || !r.w) return;
    const { step } = lim(el), [lo, hi] = api.state.bounds();
    const dt = Math.min(0.05, s.last ? (g.now - s.last) / 1000 : 0.016); s.last = g.now;
    if (!s.drag && s.settle) {
      if (Math.abs(s.vel) > 2) { s.pos = clamp(s.pos + s.vel * dt, lo, hi); s.vel *= Math.exp(-dt * 3); if (s.pos === lo || s.pos === hi) s.vel = 0; g.again(); }
      else {
        s.vel = 0;
        const d = Math.round(s.pos) - s.pos;
        if (Math.abs(d) < 0.01) { s.pos = Math.round(s.pos); s.settle = false; queueMicrotask(() => fire(el, 'change')); } else { s.pos += d * Math.min(1, dt * 16); g.again(); }
      }
      queueMicrotask(api.state.write);
    }
    const cx = r.x + r.w / 2, top = r.y + 8;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 10); ctx.clip();
    ctx.fillStyle = alpha(brand.ink, 0.05); ctx.fillRect(r.x, r.y, r.w, r.h);
    const half = Math.ceil(r.w / 2 / TICK) + 1, base = Math.round(s.pos);
    const major = Number(el.dataset.major) || 10, mid = major % 2 ? 0 : major / 2;
    for (let i = base - half; i <= base + half; i++) {
      if (i < lo || i > hi) continue;
      const x = cx + (i - s.pos) * TICK, big = i % major === 0, m = mid && i % mid === 0;
      ctx.fillStyle = alpha(brand.ink, big ? 0.8 : m ? 0.55 : 0.3);
      ctx.fillRect(x - (big ? 1 : 0.5), top, big ? 2 : 1, big ? 22 : m ? 16 : 10);
      if (big) text(ctx, String(Number((i * step).toFixed(6))), x, top + 36, { size: 11.5, weight: 600, color: alpha(brand.ink, 0.75), align: 'center', font: brand.font });
    }
    for (const [x0, x1] of [[r.x, r.x + 44], [r.x + r.w, r.x + r.w - 44]]) {
      const fade = ctx.createLinearGradient(x0, 0, x1, 0);
      fade.addColorStop(0, brand.surface); fade.addColorStop(1, alpha(brand.surface, 0));
      ctx.fillStyle = fade; ctx.fillRect(Math.min(x0, x1), r.y, 44, r.h);
    }
    ctx.fillStyle = brand.accent; ctx.fillRect(cx - 1.5, r.y, 3, 34);
    ctx.beginPath(); ctx.moveTo(cx - 7, r.y); ctx.lineTo(cx + 7, r.y); ctx.lineTo(cx, r.y + 8); ctx.fill();
    ctx.restore();
  },
};
// #endregion ruler

// #region keypad
// A keypad of the page's own under the field. inputmode="none" keeps the phone's keyboard shut while the
// wrapper is drawn; a hardware keyboard still types into the input, and a password manager still fills
// it. Each key is a real button. data-scramble on the input deals the digits in a new order each time
// the page loads, which some banking apps do so that a watcher can't read the PIN from finger positions.
const LETTERS = ['', '', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];
function keypad(api, { keys, letters = false, onKey }) {
  const { input, parts, make } = api;
  const before = input.getAttribute('inputmode');
  input.setAttribute('inputmode', 'none');
  api.on(api.host, 'canvas-input-plain', () => { before === null ? input.setAttribute('inputmode', 'numeric') : input.setAttribute('inputmode', before); });
  const grid = make('div', { role: 'group', 'aria-label': 'Keypad', style: 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%;max-width:300px;margin:4px auto 0' }, parts.below);
  const buttons = keys.map((k) => {
    if (k === '') return make('span', {}, grid);
    const label = k === 'back' ? 'Delete the last digit' : k === '*' ? 'Star' : k === '#' ? 'Hash' : k;
    const b = make('button', { 'aria-label': label, 'data-key': k, style: 'min-height:54px;border-radius:14px;border-color:transparent;background:transparent;font-size:22px;font-weight:600;display:grid;place-content:center;line-height:1.05;touch-action:manipulation' }, grid);
    b.append(k === 'back' ? '⌫' : k);
    if (letters && /\d/.test(k)) make('span', { 'aria-hidden': 'true', text: k === '0' ? '+' : LETTERS[+k] || ' ', style: 'font-size:9.5px;font-weight:600;letter-spacing:0.12em;opacity:0.6;min-height:11px' }, b);
    b.addEventListener('click', () => { api.state.hit = { el: b, at: performance.now() }; onKey(k); api.animate(350); });
    return b;
  });
  return { grid, buttons };
}
function paintKeys(api, g) {
  const { ctx, brand } = g;
  for (const b of api.state.keys.buttons) {
    if (b.localName !== 'button') continue;
    const r = g.rect(b); if (!r || !r.w) continue;
    ctx.fillStyle = alpha(brand.ink, b.matches(':active') ? 0.16 : 0.06); pill(ctx, r, 14); ctx.fill();
  }
  const h = api.state.hit;
  if (h) {
    const t = (g.now - h.at) / 320, r = g.rect(h.el);
    if (t < 1 && r) { ctx.save(); pill(ctx, r, 14); ctx.clip(); ctx.globalAlpha = 0.28 * (1 - t); ctx.fillStyle = brand.accent; ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 10 + t * r.w * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.restore(); g.again(); }
  }
}
const pin = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=pin] > input { width: 100%; height: 52px; margin: 0; border: 0; padding: 0; background: transparent; caret-color: transparent; }`,
  build(api) {
    const { input } = api;
    const n = api.state.n = input.maxLength > 0 ? input.maxLength : 4;
    let digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'], zero = '0';
    if (input.dataset.scramble !== undefined) { const all = [...digits, zero].sort(() => Math.random() - 0.5); zero = all.pop(); digits = all; }
    api.state.keys = keypad(api, {
      keys: [...digits, '', zero, 'back'],
      onKey(k) {
        if (k === 'back') input.value = input.value.slice(0, -1);
        else if (input.value.length < n) input.value += k;
        else return;
        fire(input, 'input');
        if (input.value.length === n) fire(input, 'change');
      },
    });
    api.on(input, 'input', () => { const digitsOnly = input.value.replace(/\D/g, '').slice(0, n); if (digitsOnly !== input.value) input.value = digitsOnly; if (input.value.length === n) api.state.full = performance.now(); api.animate(500); });
  },
  under(api, g) {
    const { ctx, brand } = g, el = api.input, n = api.state.n;
    const r = g.rect(el); if (!r) return;
    const gap = Math.min(34, (r.w - 20) / n), x0 = r.x + r.w / 2 - (gap * (n - 1)) / 2, cy = r.y + r.h / 2;
    const wave = api.state.full ? (g.now - api.state.full) / 500 : 2;
    if (wave < 1) g.again();
    for (let i = 0; i < n; i++) {
      const on = spring(api.state.keys.buttons[i] || el, 0, 0.35).set(i < el.value.length ? 1 : 0); if (on.step()) g.again();
      const hop = wave < 1 ? Math.max(0, Math.sin((wave * 1.6 - i * 0.12) * Math.PI)) * 7 : 0;
      const x = x0 + i * gap, y = cy - hop;
      ctx.fillStyle = mix(alpha(brand.ink, 0.16), g.state.shown ? brand.danger : brand.accent, on.v);
      ctx.beginPath(); ctx.arc(x, y, 6 + on.v * 3, 0, Math.PI * 2); ctx.fill();
      if (i === el.value.length && el.matches(':focus')) { ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.stroke(); }
    }
    paintKeys(api, g);
  },
};
const dialpad = {
  css: `canvas-input[kind-now=dialpad] > input { text-align: center; font-size: 22px; font-weight: 600; letter-spacing: 0.04em; }`,
  build(api) {
    const { input } = api;
    api.state.keys = keypad(api, {
      letters: true, keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', 'back'],
      onKey(k) {
        if (k === 'back') input.value = input.value.slice(0, -1);
        else if (input.maxLength > 0 && input.value.length >= input.maxLength) return;
        else input.value += k;
        fire(input, 'input');
      },
    });
    // Holding 0 types a plus, as a phone's dialler does.
    const zero = api.state.keys.buttons[10];
    let timer = 0;
    zero.addEventListener('pointerdown', () => { timer = setTimeout(() => { timer = -1; input.value += '+'; fire(input, 'input'); api.state.hit = { el: zero, at: performance.now() }; api.animate(350); }, 550); });
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) zero.addEventListener(t, () => { if (timer > 0) clearTimeout(timer); });
    zero.addEventListener('click', (e) => { if (timer === -1) { e.stopImmediatePropagation(); timer = 0; } }, { capture: true });
  },
  under(api, g) { paintKeys(api, g); },
};
// #endregion keypad

// #region slide
// A checkbox that is checked by dragging a handle to the far end, for something that should not happen
// from a stray tap. Let go early and the handle springs back. The checkbox takes no pointer, but Space
// still checks it and a label still names it, so the keyboard and a screen reader have an ordinary
// required checkbox. data-text and data-done are the words on the track.
const slide = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=slide] > input[type=checkbox] { width: 100%; height: 58px; margin: 0; pointer-events: none; }`,
  build(api) {
    const { input, parts, make } = api, field = parts.field;
    field.style.touchAction = 'pan-y';
    const s = api.state.s = { p: input.checked ? 1 : 0, drag: null };
    const undo = make('button', { text: 'Undo', hidden: !input.checked, onclick: () => { input.checked = false; fire(input, 'input', 'change'); input.focus(); } }, parts.below);
    api.on(field, 'pointerdown', (e) => {
      if (e.button || input.checked || input.disabled || api.host.plain) return;
      const r = field.getBoundingClientRect();
      if (e.clientX - r.left > 58 + s.p * (r.width - 58) + 16) return;   // the press has to start on the handle
      capture(field, e); if (e.isTrusted) input.focus({ preventScroll: true });
      s.drag = { x: e.clientX, w: r.width - 58 }; api.request();
    });
    api.on(field, 'pointermove', (e) => { if (!s.drag) return; s.p = clamp((e.clientX - s.drag.x) / s.drag.w); api.request(); });
    const up = () => {
      if (!s.drag) return; s.drag = null;
      if (s.p > 0.92) { input.checked = true; fire(input, 'input', 'change'); }
      api.animate(500);
    };
    api.on(field, 'pointerup', up); api.on(field, 'pointercancel', up);
    const sync = () => { undo.hidden = !input.checked; if (input.checked) api.state.done = performance.now(); api.animate(600); };
    api.on(input, 'change', sync);
    api.on(api.host, 'pointerenter', () => { api.state.shine = performance.now(); api.animate(1300); });
    api.on(input, 'focus', () => { api.state.shine = performance.now(); api.animate(1300); });
  },
  reset(api) { api.state.s.p = api.input.checked ? 1 : 0; },
  under(api, g) {
    const { ctx, brand } = g, el = api.input, s = api.state.s;
    const r = g.rect(el); if (!r) return;
    if (!s.drag) { const t = el.checked ? 1 : 0, d = t - s.p; if (Math.abs(d) < 0.004 || reduced.matches) s.p = t; else { s.p += d * 0.22; g.again(); } }
    const done = spring(el, el.checked ? 1 : 0, 0.2).set(el.checked ? 1 : 0); if (done.step()) g.again();
    const H = r.h, hx = r.x + 4 + s.p * (r.w - H), col = mix(brand.accent, brand.ok, done.v);
    ctx.save();
    ctx.fillStyle = alpha(brand.accent, 0.12); pill(ctx, r); ctx.fill();
    ctx.fillStyle = mix(alpha(brand.accent, 0.3), brand.ok, done.v); pill(ctx, { x: r.x, y: r.y, w: hx - r.x + H - 4, h: H }); ctx.fill();
    // The words, with a band of light that crosses them when the pointer arrives.
    const words = el.checked ? (el.dataset.done || 'Done') : (el.dataset.text || 'Slide to confirm');
    const tx = r.x + r.w / 2 + (el.checked ? 0 : H / 3);
    ctx.globalAlpha = el.checked ? done.v : clamp(1 - s.p * 1.6);
    text(ctx, words, tx, r.y + H / 2 + 0.5, { size: 15.5, weight: 600, color: el.checked ? '#fff' : brand.ink, align: 'center', font: brand.font });
    const sh = api.state.shine ? (g.now - api.state.shine) / 1200 : 2;
    if (sh < 1 && !el.checked && !reduced.matches) {
      ctx.save(); pill(ctx, r); ctx.clip();
      const x = r.x + sh * (r.w + 120) - 60, band = ctx.createLinearGradient(x - 50, 0, x + 50, 0);
      band.addColorStop(0, alpha(brand.surface, 0)); band.addColorStop(0.5, alpha(brand.surface, 0.75)); band.addColorStop(1, alpha(brand.surface, 0));
      ctx.fillStyle = band; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.restore(); g.again();
    }
    ctx.globalAlpha = 1;
    const cx = hx + (H - 8) / 2, cy = r.y + H / 2;
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, (H - 8) / 2, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (done.v > 0.5) { ctx.moveTo(cx - 8, cy + 1); ctx.lineTo(cx - 2, cy + 7); ctx.lineTo(cx + 9, cy - 6); }
    else { ctx.moveTo(cx - 6, cy - 6); ctx.lineTo(cx, cy); ctx.lineTo(cx - 6, cy + 6); ctx.moveTo(cx + 2, cy - 6); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx + 2, cy + 6); }
    ctx.stroke();
    ctx.restore();
    if (focusVisible(el)) ring(g, r, H / 2);
  },
};
// #endregion slide

// #region chips
// Filter chips: a fieldset of checkboxes whose labels wrap as pills. Each has a plus that turns into a
// tick when it is chosen.
const chips = {
  draws: true, frame: false,
  css: SET_CSS('chips', 'checkbox') + `
canvas-input[kind-now=chips] .options { display: flex; flex-wrap: wrap; gap: 8px; }
canvas-input[kind-now=chips] .options > label { display: inline-flex; align-items: center; min-height: 38px; padding: 0 14px 0 34px; font-size: 0.95em; white-space: nowrap; }`,
  under(api, g) {
    const { ctx, brand } = g;
    for (const el of api.inputs) {
      if (el.type !== 'checkbox') continue;
      const r = g.rect(el.closest('label')); if (!r || !r.w) continue;
      const on = spring(el, el.checked ? 1 : 0, 0.28).set(el.checked ? 1 : 0); if (on.step()) g.again();
      const k = on.v;
      ctx.save();
      ctx.fillStyle = mix(brand.surface, mix(brand.surface, brand.accent, 0.18), k); pill(ctx, r); ctx.fill();
      ctx.strokeStyle = mix(brand.line, brand.accent, Math.max(k, el.matches(':hover') ? 0.5 : 0)); ctx.lineWidth = 1 + k * 0.5; ctx.stroke();
      // A plus whose bars swing round into a tick.
      const cx = r.x + 19, cy = r.y + r.h / 2;
      ctx.strokeStyle = mix(alpha(brand.ink, 0.6), brand.accent, k); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const lerp = (a, b) => a + (b - a) * k;
      ctx.beginPath();
      ctx.moveTo(cx + lerp(-5.5, -6), cy + lerp(0, 0.5)); ctx.lineTo(cx + lerp(5.5, -2), cy + lerp(0, 4.5));
      ctx.moveTo(cx + lerp(0, -2), cy + lerp(5.5, 4.5)); ctx.lineTo(cx + lerp(0, 6), cy + lerp(-5.5, -4.5));
      ctx.stroke();
      ctx.restore();
      if (focusVisible(el)) ring(g, r, r.h / 2);
    }
  },
};
// #endregion chips

// #region mood
// A radio group drawn as faces. The mouth of each bends from a frown at the first option to a smile at
// the last, the chosen face fills with its colour and grows, and with a mouse the eyes look at the pointer.
const MOOD = ['#ef4444', '#f97316', '#eab308', '#84cc16', '#22c55e'];
const mood = {
  draws: true, frame: false,
  css: SET_CSS('mood', 'radio') + `
canvas-input[kind-now=mood] .options { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; }
canvas-input[kind-now=mood] .options > label { display: grid; align-content: end; justify-items: center; height: 92px; font-size: 0.78em; text-align: center; padding-bottom: 2px; }`,
  build(api) { api.on(api.host, 'change', (e) => { api.state.pop = { el: e.target, at: performance.now() }; api.animate(600); }); },
  under(api, g) {
    const { ctx, brand } = g, radios = api.inputs.filter((el) => el.type === 'radio'), n = radios.length;
    const ptr = g.pointer && g.pointer.type === 'mouse' ? g.pointer : null;
    radios.forEach((el, i) => {
      const r = g.rect(el.closest('label')); if (!r || !r.w) return;
      const on = spring(el, el.checked ? 1 : 0, 0.25).set(el.checked ? 1 : 0); if (on.step()) g.again();
      const pop = api.state.pop && api.state.pop.el === el ? (g.now - api.state.pop.at) / 450 : 2;
      if (pop < 1) g.again();
      const bounce = pop < 1 && !reduced.matches ? Math.sin(pop * Math.PI) * 0.18 : 0;
      const q = n > 1 ? i / (n - 1) : 1, colour = MOOD[Math.round(q * (MOOD.length - 1))];
      const cx = r.x + r.w / 2, cy = r.y + 36, R = Math.min(22, r.w / 2 - 4) * (1 + on.v * 0.22 + bounce);
      ctx.save();
      ctx.fillStyle = mix(alpha(brand.ink, 0.1), colour, on.v);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      if (el.matches(':hover') && !el.checked) { ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.stroke(); }
      const ink = mix(alpha(brand.ink, 0.7), '#1f2937', on.v);
      let ex = 0, ey = 0;
      if (ptr) { const dx = ptr.x - cx, dy = ptr.y - cy, d = Math.hypot(dx, dy) || 1; ex = (dx / d) * Math.min(2.2, d / 30); ey = (dy / d) * Math.min(2.2, d / 30); }
      ctx.fillStyle = ink;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + side * R * 0.34 + ex, cy - R * 0.18 + ey, R * 0.1, 0, Math.PI * 2); ctx.fill(); }
      // The mouth: a curve whose middle is lower for a smile and higher for a frown.
      const bend = (q * 2 - 1) * R * 0.42, my = cy + R * 0.36;
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2, R * 0.1); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - R * 0.42, my - bend * 0.35); ctx.quadraticCurveTo(cx, my + bend, cx + R * 0.42, my - bend * 0.35); ctx.stroke();
      ctx.restore();
      if (focusVisible(el)) ring(g, { x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 }, 12);
    });
  },
};
// #endregion mood

// #region daynight
// A switch for a dark theme. The knob is a sun at one end and a moon at the other, the track goes from
// sky to night, clouds leave and stars come out. It is the switch kind's checkbox with another picture.
const daynight = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=daynight] input[type=checkbox] { width: 84px; height: 40px; margin: 0; flex: none; cursor: pointer; }
canvas-input[kind-now=daynight] > label { cursor: pointer; padding: 6px 0; }`,
  build(api) { api.parts.field.style.cssText = 'flex-direction:row;align-items:center;gap:12px;justify-content:flex-start'; },
  under(api, g) {
    const { ctx } = g, el = api.input;
    const r = g.rect(el); if (!r || !r.w) return;
    const on = spring(el, el.checked ? 1 : 0, 0.16).set(el.checked ? 1 : 0); if (on.step()) g.again();
    const k = on.v, d = r.h - 8, x = r.x + 4 + k * (r.w - d - 8), cx = x + d / 2, cy = r.y + r.h / 2;
    ctx.save();
    pill(ctx, r); ctx.clip();
    ctx.fillStyle = mix('#7dd3fc', '#0f172a', k); ctx.fillRect(r.x, r.y, r.w, r.h);
    // Stars come out on the left as the knob leaves it.
    ctx.fillStyle = alpha('#ffffff', k);
    for (const [sx, sy, s] of [[0.16, 0.3, 1.6], [0.3, 0.68, 1.2], [0.42, 0.28, 1], [0.24, 0.5, 0.8], [0.5, 0.6, 1.3]]) { ctx.beginPath(); ctx.arc(r.x + sx * r.w, r.y + sy * r.h + (1 - k) * 8, s, 0, Math.PI * 2); ctx.fill(); }
    // Clouds on the right slide out.
    ctx.fillStyle = alpha('#ffffff', 0.9 * (1 - k));
    for (const [ox, oy, rr] of [[0.66, 0.8, 7], [0.77, 0.7, 9], [0.9, 0.82, 8]]) { ctx.beginPath(); ctx.arc(r.x + ox * r.w + k * 30, r.y + oy * r.h, rr, 0, Math.PI * 2); ctx.fill(); }
    ctx.shadowColor = mix('#fde047', '#e2e8f0', k); ctx.shadowBlur = 10;
    ctx.fillStyle = mix('#facc15', '#e2e8f0', k); ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = alpha('#94a3b8', k * 0.8);
    for (const [ox, oy, rr] of [[-0.18, -0.12, 0.16], [0.2, 0.1, 0.11], [-0.05, 0.26, 0.08]]) { ctx.beginPath(); ctx.arc(cx + ox * d, cy + oy * d, rr * d, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ring(g, r, r.h / 2, focusVisible(el) ? 1 : 0);
  },
};
// #endregion daynight

// #region palette
// A command palette on a search input. The choices are the options of the input's datalist (value is
// what is searched and written, label is a hint drawn at the right). The list attribute is taken off
// while the wrapper is drawn so the browser's own popup stays shut, and the input gets the combobox
// roles. Typing filters by letters in order, not only by prefix, and the letters that matched are bold.
function score(query, value) {
  const q = query.toLowerCase(), v = value.toLowerCase();
  let at = -1, total = 0; const hits = [];
  for (const ch of q) {
    if (ch === ' ') continue;
    const next = v.indexOf(ch, at + 1); if (next === -1) return null;
    total += next === at + 1 ? 3 : next === 0 || v[next - 1] === ' ' ? 2 : 0; total -= (next - at - 1) * 0.1;
    hits.push(next); at = next;
  }
  return { total, hits };
}
let palettes = 0;
const palette = {
  build(api) {
    const { input, parts, make, host } = api;
    const source = input.list, listId = input.getAttribute('list');
    const options = source ? [...source.options].map((o) => ({ value: o.value, hint: o.label && o.label !== o.value ? o.label : '' })) : [];
    input.removeAttribute('list');
    api.on(host, 'canvas-input-plain', () => { if (listId) input.setAttribute('list', listId); });
    const id = `ci-palette-${++palettes}`;
    const list = make('div', { role: 'listbox', id, 'aria-label': 'Suggestions', style: 'display:none;width:100%;gap:2px;padding:2px 0' }, parts.below);
    Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id, autocomplete: 'off' }).forEach(([k, v]) => input.setAttribute(k, v));
    const max = Number(input.dataset.rows) || 5;
    const rows = Array.from({ length: max }, (_, i) => {
      const b = make('button', { role: 'option', tabindex: '-1', id: `${id}-${i}`, style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:40px;text-align:left;border:0;border-radius:8px;background:transparent;padding:0 12px' }, list);
      const name = make('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, b);
      const hint = make('span', { style: 'flex:none;font-size:12px;opacity:0.65;font-variant-numeric:tabular-nums' }, b);
      b.addEventListener('pointerdown', (e) => e.preventDefault());   // the focus stays in the input
      b.addEventListener('click', () => pick(i));
      b.addEventListener('pointermove', () => { if (s.active !== i) { s.active = i; mark(); } });
      return { b, name, hint };
    });
    const s = api.state.pal = { open: false, active: 0, shown: [], rows, list, y: new Spring(0, 0.3) };
    const mark = () => {
      rows.forEach((r, i) => r.b.setAttribute('aria-selected', String(s.open && i === s.active)));
      if (s.open && s.shown.length) input.setAttribute('aria-activedescendant', rows[s.active].b.id); else input.removeAttribute('aria-activedescendant');
      api.animate(300);
    };
    const show = (open) => { s.open = open && s.shown.length > 0; list.style.display = s.open ? 'grid' : 'none'; input.setAttribute('aria-expanded', String(s.open)); mark(); };
    const filter = () => {
      const q = input.value.trim();
      const found = options.map((o) => ({ o, m: q ? score(q, o.value) : { total: 0, hits: [] } })).filter((x) => x.m && x.o.value.toLowerCase() !== q.toLowerCase());
      if (q) found.sort((a, b) => b.m.total - a.m.total);
      s.shown = found.slice(0, max);
      rows.forEach((r, i) => {
        const x = s.shown[i]; r.b.style.display = x ? 'flex' : 'none'; if (!x) return;   // the row's own display would beat the hidden attribute
        const hits = new Set(x.m.hits);
        r.name.replaceChildren(...[...x.o.value].map((ch, n) => (hits.has(n) ? Object.assign(document.createElement('b'), { textContent: ch, style: 'color:var(--ci-accent,#2563eb)' }) : ch)));
        r.name.normalize(); r.hint.textContent = x.o.hint;
      });
      s.active = clamp(s.active, 0, Math.max(0, s.shown.length - 1));
    };
    const pick = (i) => { const x = s.shown[i]; if (!x) return; s.flash = performance.now(); api.setValue(input, x.o.value); show(false); };
    api.on(input, 'input', (e) => { if (!e.isTrusted && e.type === 'input' && s.flash && performance.now() - s.flash < 50) return; s.active = 0; filter(); show(true); });
    api.on(input, 'focus', () => { filter(); show(true); });
    api.on(input, 'click', () => { if (!s.open) { filter(); show(true); } });
    api.on(host, 'focusout', (e) => { if (!host.contains(e.relatedTarget)) show(false); });
    api.on(input, 'keydown', (e) => {
      if (host.plain) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!s.open) { filter(); show(true); return; }
        s.active = (s.active + (e.key === 'ArrowDown' ? 1 : -1) + s.shown.length) % s.shown.length; mark();
      } else if (e.key === 'Enter' && s.open) { e.preventDefault(); pick(s.active); }
      else if (e.key === 'Escape' && s.open) { e.preventDefault(); show(false); }
    });
  },
  under(api, g) {
    const { ctx, brand } = g, s = api.state.pal;
    if (!s.open || !s.shown.length) return;
    const box = g.rect(s.list), r = g.rect(s.rows[s.active].b); if (!box || !r || !r.w) return;
    // One highlight that slides from row to row.
    if (s.y.set(r.y - box.y).step()) g.again();
    ctx.fillStyle = alpha(brand.accent, 0.14); pill(ctx, { x: r.x, y: box.y + s.y.v, w: r.w, h: r.h }, 8); ctx.fill();
    ctx.fillStyle = brand.accent; pill(ctx, { x: r.x, y: box.y + s.y.v + 9, w: 3, h: r.h - 18 }, 2); ctx.fill();
  },
};
// #endregion palette

// #region compose
// A message box with a limit that is not a hard stop. The textarea grows with its text (field-sizing
// where the browser has it, its scroll height where not), a ring fills toward data-limit, turns amber
// for the last twenty characters, and past the limit the ring is red, the count is negative and the
// field is invalid with a message, so the form can't be sent but nothing typed is thrown away.
const compose = {
  css: `canvas-input[kind-now=compose] > textarea { field-sizing: content; min-height: 76px; max-height: 260px; resize: none; padding-bottom: 34px; width: 100%; }`,
  build(api) {
    const { input, parts, make } = api;
    const limit = api.state.limit = Number(input.dataset.limit) || 280;
    api.state.ring = make('span', { class: 'drawn-only', 'aria-hidden': 'true', style: 'position:absolute;right:8px;bottom:6px;width:52px;height:26px;pointer-events:none' }, parts.field);
    const live = make('span', { class: 'sr', role: 'status' }, parts.below);
    const grows = CSS.supports('field-sizing', 'content');
    const sync = () => {
      const left = limit - input.value.length;
      if (!grows) { input.style.height = 'auto'; input.style.height = `${Math.min(260, input.scrollHeight)}px`; }
      api.setMessage(left < 0 ? `${-left} ${left === -1 ? 'character' : 'characters'} too many. The limit is ${limit}.` : '');
      if (left === 20 || left === 0) live.textContent = `${left} characters left`;
      api.request();
    };
    api.on(input, 'input', sync); queueMicrotask(sync);
  },
  over(api, g) {
    const { ctx, brand } = g, el = api.input, limit = api.state.limit;
    const r = g.rect(api.state.ring); if (!r) return;
    const left = limit - el.value.length, p = spring(el, 0, 0.3).set(clamp(el.value.length / limit)); if (p.step()) g.again();
    const colour = left < 0 ? brand.danger : left <= 20 ? brand.warn : brand.accent;
    const cx = r.x + r.w - 13, cy = r.y + r.h / 2;
    ctx.save();
    ctx.lineWidth = 3; ctx.strokeStyle = alpha(brand.ink, 0.14); ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = colour; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.v); ctx.stroke();
    if (left <= 20) text(ctx, String(left), cx - 18, cy + 0.5, { size: 12.5, weight: 600, color: colour, align: 'right', font: brand.font });
    ctx.restore();
  },
};
// #endregion compose

// #region avatar
// A profile photo. The file input covers the circle until a photo is chosen (a tap opens the file
// chooser, which has no replacement, and a photo can be dropped on it). After that the circle is dragged
// to move the photo and a range input zooms it, and "Change" opens the chooser again. The file stays in
// the file input. The square that was framed goes in a hidden input named <name>-crop as "x,y,size" in
// the photo's own pixels, for the server to cut.
const SIZE = 168;
const avatar = {
  draws: true, frame: false,
  css: `canvas-input[kind-now=avatar] > input[type=file] { width: ${SIZE}px; height: ${SIZE}px; margin: 0 auto; display: block; cursor: pointer; border-radius: 50%; }
canvas-input[kind-now=avatar][has-photo] > input[type=file] { pointer-events: none; }`,
  build(api) {
    const { input, parts, make, host } = api, field = parts.field;
    if (!input.accept) input.accept = 'image/*';
    const s = api.state.av = { img: null, x: 0.5, y: 0.5, zoom: 1, drag: null };
    const crop = document.createElement('input'); crop.type = 'hidden'; crop.name = `${input.name || 'photo'}-crop`; host.append(crop);
    const tools = make('div', { class: 'drawn-only', style: 'display:none;grid-template-columns:auto 1fr auto;align-items:center;gap:10px;width:100%;max-width:320px;margin:0 auto' }, parts.below);
    make('span', { text: 'Zoom', style: 'font-size:0.85em' }, tools);
    const zoom = api.state.zoom = make('input', { type: 'range', min: '100', max: '300', value: '100', 'aria-label': 'Zoom', style: 'width:100%;height:38px;margin:0;opacity:0;cursor:pointer' }, tools);
    make('button', { text: 'Change', onclick: () => input.click() }, tools);
    // The framed square, in the photo's pixels.
    const frame = () => {
      const i = s.img; if (!i) return null;
      const side = Math.min(i.width, i.height) / s.zoom;
      return { side, x: clamp(s.x * i.width - side / 2, 0, i.width - side), y: clamp(s.y * i.height - side / 2, 0, i.height - side) };
    };
    api.state.frame = frame;
    const write = () => { const f = frame(); crop.value = f ? `${Math.round(f.x)},${Math.round(f.y)},${Math.round(f.side)}` : ''; api.parts.aux.textContent = f ? `${Math.round(f.side)} px square` : ''; api.request(); };
    const fix = () => { const f = frame(), i = s.img; if (!f) return; s.x = (f.x + f.side / 2) / i.width; s.y = (f.y + f.side / 2) / i.height; };
    zoom.addEventListener('input', () => { s.zoom = Number(zoom.value) / 100; fix(); write(); });
    api.on(input, 'change', async () => {
      const file = input.files?.[0];
      s.img?.close?.(); s.img = null;
      if (file && file.type.startsWith('image/')) {
        try { s.img = await createImageBitmap(file); } catch { api.setMessage('That file could not be read as a picture.'); }
        if (s.img) api.setMessage('');
      } else if (file) api.setMessage('Choose a picture: a JPEG, a PNG or a WebP.');
      else api.setMessage('');
      Object.assign(s, { x: 0.5, y: 0.5, zoom: 1 }); zoom.value = '100';
      host.toggleAttribute('has-photo', Boolean(s.img)); tools.style.display = s.img ? 'grid' : 'none'; field.style.touchAction = s.img ? 'none' : '';
      write(); api.animate(400);
    });
    api.on(field, 'pointerdown', (e) => { if (!s.img || e.button) return; capture(field, e); s.drag = { cx: e.clientX, cy: e.clientY, x: s.x, y: s.y }; });
    api.on(field, 'pointermove', (e) => {
      const d = s.drag, f = frame(); if (!d || !f) return;
      const perPx = f.side / SIZE;   // photo pixels for one CSS pixel
      s.x = d.x - ((e.clientX - d.cx) * perPx) / s.img.width; s.y = d.y - ((e.clientY - d.cy) * perPx) / s.img.height;
      fix(); write();
    });
    const up = () => { s.drag = null; };
    api.on(field, 'pointerup', up); api.on(field, 'pointercancel', up);
    api.on(field, 'keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || !s.img || e.target !== input) return;
      e.preventDefault(); s.x += d[0] * 0.02 / s.zoom; s.y += d[1] * 0.02 / s.zoom; fix(); write();
    });
  },
  reset(api) { const s = api.state.av; s.img?.close?.(); s.img = null; api.host.removeAttribute('has-photo'); api.state.zoom.parentNode.style.display = 'none'; },
  under(api, g) {
    const { ctx, brand } = g, el = api.input, s = api.state.av;
    const r = g.rect(el); if (!r) return;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = SIZE / 2;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    const f = api.state.frame();
    if (f) {
      ctx.save(); ctx.clip();
      ctx.drawImage(s.img, f.x, f.y, f.side, f.side, cx - R, cy - R, SIZE, SIZE);
      ctx.restore();
      ctx.strokeStyle = brand.surface; ctx.lineWidth = 4; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R + 3, 0, Math.PI * 2); ctx.strokeStyle = brand.accent; ctx.lineWidth = 2; ctx.stroke();
    } else {
      const over = el.matches(':hover');
      ctx.fillStyle = alpha(brand.accent, over ? 0.16 : 0.08); ctx.fill();
      ctx.setLineDash([6, 6]); ctx.strokeStyle = g.state.shown ? brand.danger : alpha(brand.ink, 0.4); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
      // A head and shoulders.
      ctx.save(); ctx.clip(); ctx.fillStyle = alpha(brand.ink, 0.16);
      ctx.beginPath(); ctx.arc(cx, cy - 26, 24, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx, cy + 52, 46, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.font = `600 12px ${brand.font}`;
      const tw = ctx.measureText('Choose a photo').width + 22;
      ctx.fillStyle = brand.surface; pill(ctx, { x: cx - tw / 2, y: cy + 38, w: tw, h: 26 }); ctx.fill();
      ctx.strokeStyle = brand.line; ctx.lineWidth = 1; ctx.stroke();
      text(ctx, 'Choose a photo', cx, cy + 51.5, { size: 12, weight: 600, color: brand.ink, align: 'center', font: brand.font });
    }
    ctx.restore();
    // The zoom slider.
    const z = g.rect(api.state.zoom);
    if (f && z && z.w) {
      const q = (s.zoom - 1) / 2, y = z.y + z.h / 2, x0 = z.x + 8, w = z.w - 16;
      ctx.fillStyle = alpha(brand.ink, 0.14); pill(ctx, { x: x0, y: y - 3, w, h: 6 }); ctx.fill();
      ctx.fillStyle = brand.accent; pill(ctx, { x: x0, y: y - 3, w: w * q, h: 6 }); ctx.fill();
      ctx.fillStyle = brand.surface; ctx.strokeStyle = brand.accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x0 + w * q, y, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (api.state.zoom.matches(':focus-visible')) ring(g, { x: x0 + w * q - 12, y: y - 12, w: 24, h: 24 }, 12);
    }
    if (focusVisible(el)) ring(g, { x: cx - R, y: cy - R, w: SIZE, h: SIZE }, R);
  },
};
// #endregion avatar

export const kinds = { dial, ruler, pin, dialpad, slide, chips, mood, daynight, palette, compose, avatar };
