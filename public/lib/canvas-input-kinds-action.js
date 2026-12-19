// canvas-input-kinds-action.js: kinds for submit, reset, button and image inputs (and <button>).
// The button keeps its type, its form and its keyboard behaviour. Its own background is removed and
// the canvas draws it from the brand tokens, with the state the button cannot show by itself.

import { mix, alpha, text, pill, ring, clamp, Spring } from './canvas-input-draw.js';

const BUTTON_CSS = (k) => `canvas-input[kind-now=${k}] > :is(button, input) { appearance: none; -webkit-appearance: none; font: inherit; font-weight: 650; min-height: 46px; padding: 0 24px; border: 0; border-radius: 0; background: transparent; color: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
canvas-input[kind-now=${k}] > :is(button, input):focus-visible { outline: none; }`;
const inlineRow = (api) => { api.parts.field.style.cssText = 'flex-direction:row;align-items:center;gap:12px;justify-content:flex-start;flex-wrap:wrap'; };
const invalidIn = (form) => form ? [...form.elements].filter((el) => el.willValidate && !el.validity.valid) : [];

// #region submit
// A submit button that says how many fields still need attention, shimmers while the form is busy
// (the page sets aria-busy on the form while it sends) and draws a tick when the form has data-sent.
const submit = {
  draws: false, frame: false,
  css: BUTTON_CSS('submit') + `canvas-input[kind-now=submit] > :is(button, input) { color: #fff; }`,
  build(api) {
    inlineRow(api);
    const note = api.make('span', { class: 'small', role: 'status' }, api.parts.field);
    api.state.note = note;
    const form = api.input.form;
    const sync = () => {
      const n = invalidIn(form).length;
      api.state.n = n;
      note.textContent = form?.dataset.sent != null ? 'Sent' : form?.ariaBusy === 'true' ? 'Sending…' : n ? `${n} field${n === 1 ? '' : 's'} still to fill in or fix` : 'Ready to send';
      api.request();
    };
    if (form) {
      for (const t of ['input', 'change', 'reset', 'submit', 'canvas-input-state']) api.on(form, t, () => setTimeout(sync));
      new MutationObserver(() => { sync(); api.animate(form.ariaBusy === 'true' ? 30000 : 600); }).observe(form, { attributes: true, attributeFilter: ['aria-busy', 'data-sent'] });
    }
    sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    const el = api.input, r = g.rect(el); if (!r) return;
    const form = el.form;
    const busy = form?.ariaBusy === 'true', sent = form?.dataset.sent != null;
    const ready = spring(api, 0).set(api.state.n ? 0 : 1); if (ready.step()) g.again();
    const press = el.matches(':active') ? 0.97 : 1;
    ctx.save();
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.scale(press, press); ctx.translate(-r.x - r.w / 2, -r.y - r.h / 2);
    ctx.shadowColor = alpha(brand.accent, 0.35 * ready.v); ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    ctx.fillStyle = sent ? brand.ok : mix(mix(brand.accent, brand.ink, 0.35), brand.accent, ready.v);
    pill(ctx, r, brand.radius); ctx.fill();
    ctx.shadowColor = 'transparent';
    if (busy) {
      ctx.save(); pill(ctx, r, brand.radius); ctx.clip();
      const x = r.x - 80 + ((g.t * 260) % (r.w + 160));
      const grad = ctx.createLinearGradient(x, 0, x + 80, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.35)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.restore();
      g.again();
    }
    ctx.restore();
    if (el.matches(':focus-visible')) ring(g, r, brand.radius);
    const n = g.rect(api.state.note);
    if (n && api.state.n && !busy && !sent) { ctx.fillStyle = alpha(brand.warn, 0.15); pill(ctx, { x: n.x - 8, y: n.y - 3, w: n.w + 16, h: n.h + 6 }); ctx.fill(); }
    if (sent) {
      const cx = r.x + 16, cy = r.y + r.h / 2;
      ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 5, cy); ctx.lineTo(cx - 1.5, cy + 4); ctx.lineTo(cx + 6, cy - 4.5); ctx.stroke(); ctx.restore();
    }
  },
};
const springs = new WeakMap();
function spring(key, v) { let s = springs.get(key); if (!s) { s = new Spring(v, 0.2); springs.set(key, s); } return s; }
// #endregion submit

// #region reset
// A reset button that has to be held for 0.9 s before it clears the form, with the hold drawn as a fill.
// From the keyboard, a first press arms it for three seconds and a second press clears.
const HOLD = 900;
const reset = {
  draws: false, frame: false,
  css: BUTTON_CSS('reset'),
  build(api) {
    inlineRow(api);
    const el = api.input;
    const note = api.make('span', { class: 'small', role: 'status' }, api.parts.field);
    let armed = 0, timer = 0;
    const st = api.state;
    const say = (s) => { note.textContent = s; };
    say('Hold to clear the form');
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      st.down = performance.now(); api.animate(HOLD + 200);
      timer = setTimeout(() => { st.down = 0; st.done = performance.now(); armed = performance.now(); el.form?.reset(); say('Cleared'); api.animate(600); }, HOLD);
    });
    const cancel = () => { clearTimeout(timer); if (st.down) { st.down = 0; api.request(); } };
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(t, cancel);
    el.addEventListener('click', (e) => {
      if (e.detail > 0) { e.preventDefault(); return; }        // a pointer click: only the hold clears
      if (performance.now() - armed < 3000) { armed = 0; say('Cleared'); return; }   // second key press: let the reset happen
      e.preventDefault(); armed = performance.now(); say('Press again to clear the form');
      setTimeout(() => { if (armed && performance.now() - armed >= 3000) { armed = 0; say('Hold to clear the form'); } }, 3100);
    });
  },
  under(api, g) {
    const { ctx, brand } = g;
    const el = api.input, r = g.rect(el); if (!r) return;
    const st = api.state;
    const p = st.down ? clamp((g.now - st.down) / HOLD) : 0;
    ctx.save();
    ctx.fillStyle = brand.surface; pill(ctx, r, brand.radius); ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = mix(brand.line, brand.danger, p > 0 ? 1 : 0.3); ctx.stroke();
    if (p > 0) { ctx.save(); pill(ctx, r, brand.radius); ctx.clip(); ctx.fillStyle = alpha(brand.danger, 0.22); ctx.fillRect(r.x, r.y, r.w * p, r.h); ctx.restore(); g.again(); }
    const done = st.done ? (g.now - st.done) / 600 : 1;
    if (done < 1) { ctx.strokeStyle = alpha(brand.danger, 1 - done); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(r.x - 6 * done, r.y - 6 * done, r.w + 12 * done, r.h + 12 * done, brand.radius + 6 * done); ctx.stroke(); g.again(); }
    ctx.restore();
    if (el.matches(':focus-visible')) ring(g, r, brand.radius);
  },
};
// #endregion reset

// #region button
// A plain button with a ripple from the point that was pressed (from the middle for a key press).
const button = {
  draws: false, frame: false,
  css: BUTTON_CSS('button'),
  build(api) {
    inlineRow(api);
    const el = api.input;
    const ripple = (x, y) => { api.state.ripples = [...(api.state.ripples || []).slice(-3), { x, y, at: performance.now() }]; api.animate(700); };
    el.addEventListener('pointerdown', (e) => { const b = el.getBoundingClientRect(); ripple(e.clientX - b.left, e.clientY - b.top); });
    el.addEventListener('click', (e) => { if (e.detail === 0) ripple(el.offsetWidth / 2, el.offsetHeight / 2); });
  },
  under(api, g) {
    const { ctx, brand } = g;
    const el = api.input, r = g.rect(el); if (!r) return;
    ctx.save();
    ctx.shadowColor = brand.shadow; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.fillStyle = brand.surface; pill(ctx, r, brand.radius); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.strokeStyle = mix(brand.line, brand.accent, 0.5); ctx.lineWidth = 1.5; ctx.stroke();
    pill(ctx, r, brand.radius); ctx.clip();
    for (const p of api.state.ripples || []) {
      const t = (g.now - p.at) / 650; if (t >= 1) continue;
      g.again();
      ctx.fillStyle = alpha(brand.accent, 0.28 * (1 - t));
      ctx.beginPath(); ctx.arc(r.x + p.x, r.y + p.y, Math.hypot(r.w, r.h) * (0.15 + 0.85 * Math.sqrt(t)), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (el.matches(':focus-visible')) ring(g, r, brand.radius);
  },
};
// #endregion button

// #region image
// An image submit button: the form sends the point that was pressed as name.x and name.y. A cross
// follows a mouse over the image, and a pin drops where it was pressed.
const image = {
  draws: false, frame: false,
  css: `canvas-input[kind-now=image] > input[type=image] { display: block; width: 100%; height: auto; border-radius: 10px; cursor: crosshair; touch-action: manipulation; }`,
  build(api) {
    api.on(api.input, 'click', (e) => { api.state.pin = { x: e.offsetX, y: e.offsetY, at: performance.now() }; api.animate(600); });
    api.on(api.input, 'load', () => api.request());
  },
  over(api, g) {
    const { ctx, brand } = g;
    const r = g.rect(api.input); if (!r) return;
    const p = g.pointer;
    if (p && p.type === 'mouse' && p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) {
      ctx.save(); ctx.strokeStyle = alpha(brand.ink, 0.5); ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(r.x, p.y); ctx.lineTo(r.x + r.w, p.y); ctx.moveTo(p.x, r.y); ctx.lineTo(p.x, r.y + r.h); ctx.stroke(); ctx.restore();
    }
    const pin = api.state.pin;
    if (pin) {
      const scale = r.w / (api.input.offsetWidth || r.w);
      const t = clamp((g.now - pin.at) / 400), drop = (1 - t) * (1 - t) * 30;
      if (t < 1) g.again();
      const x = r.x + pin.x * scale, y = r.y + pin.y * scale - drop;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(r.x + pin.x * scale, r.y + pin.y * scale, 6 * t + 1, 2.5 * t + 0.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = brand.danger; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y - 16, 9, Math.PI * 0.75, Math.PI * 2.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 16, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      text(ctx, `x ${Math.round(pin.x)}, y ${Math.round(pin.y)}`, r.x + 8, r.y + r.h - 12, { size: 12, weight: 600, color: brand.ink, font: brand.font });
    }
  },
};
// #endregion image

export const kinds = { submit, reset, button, image };
