// card-face.js: <card-face> draws a payment card in a canvas, and the four fields printed on the card
// are the page's own inputs.
//
//   <form>
//     <card-face>
//       <label for="n">Card number</label>   <input id="n" name="cc-number" autocomplete="cc-number" inputmode="numeric">
//       <label for="h">Name on card</label>  <input id="h" name="cc-name" autocomplete="cc-name">
//       <label for="e">Expires</label>       <input id="e" name="cc-exp" autocomplete="cc-exp" inputmode="numeric">
//       <label for="c">Security code</label> <input id="c" name="cc-csc" autocomplete="cc-csc" inputmode="numeric">
//     </card-face>
//   </form>
//
// The inputs are found by their autocomplete value. They stay in the page's form, so the browser's card
// autofill, its save prompt, FormData and validation all see four ordinary inputs. The canvas draws the
// plastic, the chip, the scheme and the flip to the back for the security code. Where the API is missing,
// or the canvas loses its context, the element does nothing and the page's CSS lays the fields out.
//
//   --card-a, --card-b   the two colours of the card's gradient (default: --ci-accent and a darker mix)
//   element.side         'front' | 'back'
//   event "card-face"    detail { filled: number of fields marked :autofill, scheme, valid }

const SUPPORTED = typeof CanvasRenderingContext2D !== 'undefined' && 'drawElementImage' in CanvasRenderingContext2D.prototype;
const PAD = 16, RATIO = 1.586;

const CSS = `
card-face { display: block; max-width: 432px; }
card-face:not([drawn]) { display: grid; gap: 6px; }
card-face:not([drawn]) input { font: inherit; font-size: 16px; min-height: 44px; padding: 8px 10px; }
card-face[drawn] canvas { display: block; touch-action: manipulation; }
card-face[drawn] .face { box-sizing: border-box; display: grid; color: #fff; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; }
card-face[drawn] .front { grid-template: "top top" 1fr "num num" auto "name exp" auto / 1fr auto; gap: 8px 14px; padding: 18px 22px 16px; }
card-face[drawn] .back { grid-template: "top" 1fr "csc" auto "foot" 1fr / 1fr; padding: 18px 22px; justify-items: end; }
card-face[drawn] .f { display: grid; gap: 1px; min-width: 0; }
card-face[drawn] .f.num { grid-area: num; } card-face[drawn] .f.name { grid-area: name; } card-face[drawn] .f.exp { grid-area: exp; width: 6.2em; } card-face[drawn] .f.csc { grid-area: csc; width: 9.5em; }
card-face[drawn] .f label { font: 600 10px/1.3 system-ui, sans-serif; letter-spacing: 0.09em; text-transform: uppercase; opacity: 0.78; }
card-face[drawn] .f input {
  width: 100%; min-width: 0; box-sizing: border-box; min-height: 34px; padding: 2px 0; margin: 0; border: 0; border-radius: 0; outline: none;
  background: transparent; box-shadow: none; color: inherit; caret-color: #fff; font: 600 16px/1.2 inherit; font-family: inherit; letter-spacing: 0.05em;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.45);
}
card-face[drawn] .f.num input { font-size: var(--num-size, 21px); letter-spacing: 0.07em; }
card-face[drawn] .f.name input { text-transform: uppercase; }
card-face[drawn] .f.csc input { color: #111; caret-color: #111; text-shadow: none; text-align: right; padding-right: 8px; font-style: italic; }
card-face[drawn] .f.csc label { color: #fff; text-align: right; }
card-face[drawn] .f input::placeholder { color: rgba(255, 255, 255, 0.5); }
card-face[drawn] .f.csc input::placeholder { color: rgba(0, 0, 0, 0.4); }
/* The browser paints its own background on a field it filled. A transition this long keeps the field
   see-through, and the canvas draws the filled state. */
card-face[drawn] .f input:is(:autofill, :-webkit-autofill) { transition: background-color 600000s 0s, color 600000s 0s; }
card-face .turn { font: inherit; font-size: 14px; min-height: 40px; margin: 4px 0 0; }
card-face .card-error { margin: 4px 0 0; min-height: 1.4em; font-size: 14px; color: var(--ci-danger, #b3261e); }
`;

// #region format
const digits = (s) => s.replace(/\D/g, '');
export function scheme(number) {
  const d = digits(number);
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^3[47]/.test(d)) return 'Amex';
  if (/^6/.test(d)) return 'Discover';
  return '';
}
export function groupNumber(value) {
  const d = digits(value).slice(0, 19);
  if (/^3[47]/.test(d)) return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
  return d.replace(/(.{4})(?=.)/g, '$1 ');
}
// Chrome fills cc-exp as 08/2029 when the field has room for it. The card shows 08/29.
export function shortExpiry(value) {
  const long = /^\s*(\d{1,2})\s*[/-]\s*(\d{4})\s*$/.exec(value);
  if (long) return `${long[1].padStart(2, '0')}/${long[2].slice(2)}`;
  const d = digits(value).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}
export function luhn(value) {
  const d = digits(value);
  let sum = 0;
  for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; }
  return d.length >= 12 && sum % 10 === 0;
}
// #endregion format

export class CardFace extends HTMLElement {
  static supported = SUPPORTED;
  #canvas = null; #ctx = null; #front = null; #back = null; #w = 0; #h = 0;
  #flip = 0; #target = 0; #last = 0; #raf = 0; #sheen = -1; #shake = -1e9; #wasFilled = 0; #err = null; #turn = null;
  fields = {};
  paints = 0;

  connectedCallback() {
    if (this.#canvas || this.hasAttribute('drawn')) return;
    if (!document.getElementById('card-face-css')) {
      const s = document.createElement('style'); s.id = 'card-face-css'; s.textContent = CSS; document.head.append(s);
    }
    for (const key of ['number', 'name', 'exp', 'csc']) this.fields[key] = this.querySelector(`[autocomplete~="cc-${key}"]`);
    const { number, name, exp, csc } = this.fields;
    if (!number || !name || !exp || !csc) return;
    this.#format();
    this.#err = Object.assign(document.createElement('p'), { className: 'card-error', id: `${number.id || 'card'}-error` });
    this.#err.setAttribute('role', 'alert');
    for (const el of Object.values(this.fields)) el.setAttribute('aria-describedby', this.#err.id);
    this.append(this.#err);
    this.#validate();
    if (SUPPORTED) this.#draw();
  }
  disconnectedCallback() { cancelAnimationFrame(this.#raf); }

  get side() { return this.#target ? 'back' : 'front'; }
  set side(v) { this.#target = v === 'back' ? 1 : 0; if (this.#turn) this.#turn.textContent = this.#target ? 'Show the front' : 'Show the back'; this.#request(); }

  // #region inputs
  // The inputs keep plain values the form can send: digits in groups, MM/YY, digits.
  #format() {
    const { number, exp, csc } = this.fields;
    const keepEnd = (el, next) => {
      if (next === el.value) return;
      const atEnd = el.selectionStart === el.value.length;
      el.value = next;
      if (atEnd && document.activeElement === el) el.setSelectionRange(next.length, next.length);
    };
    const run = (e) => {
      if (!e || e.target === number) keepEnd(number, groupNumber(number.value));
      if (!e || e.target === exp) keepEnd(exp, e?.inputType === 'deleteContentBackward' ? exp.value : shortExpiry(exp.value));
      if (!e || e.target === csc) keepEnd(csc, digits(csc.value).slice(0, 4));
      this.#validate();
      this.#request();
    };
    this.addEventListener('input', run);
    this.addEventListener('change', run);
    run();
  }
  #validate() {
    const { number, exp } = this.fields;
    number.setCustomValidity(!number.value || luhn(number.value) ? '' : 'That card number has a digit wrong.');
    const m = /^(\d{2})\/(\d{2})$/.exec(exp.value);
    const now = new Date();
    const past = m && (2000 + +m[2] < now.getFullYear() || (2000 + +m[2] === now.getFullYear() && +m[1] < now.getMonth() + 1));
    exp.setCustomValidity(!exp.value ? '' : !m || +m[1] < 1 || +m[1] > 12 ? 'Use the month and year, like 08/29.' : past ? 'That card has expired.' : '');
  }
  // #endregion inputs

  // #region build
  // The fields are moved into two drawable children of one canvas: the front and the back of the card.
  #draw() {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('content', 'drawable'); canvas.setAttribute('layoutsubtree', '');
    const face = (cls, keys) => {
      const div = document.createElement('div'); div.className = `face ${cls}`; div.setAttribute('drawable', '');
      for (const key of keys) {
        const input = this.fields[key], f = document.createElement('div');
        f.className = `f ${key === 'number' ? 'num' : key}`;
        const label = input.labels?.[0] ?? this.querySelector(`label[for="${input.id}"]`);
        div.append(f);
        if (label) f.append(label);
        f.append(input);
      }
      canvas.append(div);
      return div;
    };
    this.#front = face('front', ['number', 'name', 'exp']);
    this.#back = face('back', ['csc']);
    this.#turn = Object.assign(document.createElement('button'), { type: 'button', className: 'turn', textContent: 'Show the back' });
    this.#turn.addEventListener('click', () => { this.side = this.#target ? 'front' : 'back'; });
    this.prepend(canvas);
    this.#err.before(this.#turn);
    this.#canvas = canvas; this.#ctx = canvas.getContext('2d');
    this.setAttribute('drawn', '');
    canvas.addEventListener('paint', () => this.#paint());
    canvas.addEventListener('contextlost', () => this.#undraw());
    new ResizeObserver(() => this.#size()).observe(this);
    this.#size();
    // The security code is on the back, so focus on it turns the card, by Tab or by a tap.
    this.addEventListener('focusin', (e) => { if (e.target === this.fields.csc) this.side = 'back'; else if (Object.values(this.fields).includes(e.target)) this.side = 'front'; this.#request(); });
    this.addEventListener('focusout', () => this.#request());
    // A failed submit: no bubble. The card turns to the first field that is wrong and says why.
    this.addEventListener('invalid', (e) => {
      e.preventDefault();
      const first = Object.values(this.fields).find((el) => !el.validity.valid);
      if (e.target !== first) return;
      this.#err.textContent = `${first.labels?.[0]?.textContent ?? 'Card'}: ${first.validationMessage}`;
      this.#shake = performance.now();
      first.focus({ preventScroll: true });
    }, true);
    this.addEventListener('input', () => { if (Object.values(this.fields).every((el) => el.validity.valid)) this.#err.textContent = ''; });
  }
  // The canvas is given up: the fields go back to being plain children of the element.
  #undraw() {
    cancelAnimationFrame(this.#raf);
    for (const key of ['number', 'name', 'exp', 'csc']) {
      const input = this.fields[key], label = input.labels?.[0];
      if (label) this.#err.before(label);
      this.#err.before(input);
    }
    this.#turn?.remove();
    window.__gfx?.retire?.(this.#canvas);
    this.#canvas.remove();
    this.removeAttribute('drawn');
  }
  #size() {
    if (!this.hasAttribute('drawn')) return;
    const w = Math.max(248, Math.min(400, Math.floor(this.clientWidth) - PAD * 2)), h = Math.round(w / RATIO);
    if (w === this.#w) return;
    this.#w = w; this.#h = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const c = this.#canvas;
    c.style.width = `${w + PAD * 2}px`; c.style.height = `${h + PAD * 2}px`;
    c.width = Math.round((w + PAD * 2) * dpr); c.height = Math.round((h + PAD * 2) * dpr);
    for (const f of [this.#front, this.#back]) { f.style.width = `${w}px`; f.style.height = `${h}px`; }
    this.style.setProperty('--num-size', `${Math.max(16, Math.round(w * 0.056))}px`);
    this.#request();
  }
  // #endregion build

  #request() { this.#canvas?.requestPaint?.(); }
  get filled() { return Object.values(this.fields).filter((el) => { try { return el.matches(':autofill'); } catch { return false; } }).length; }

  // #region paint
  #paint() {
    const ctx = this.#ctx, w = this.#w, h = this.#h;
    if (!w) return;
    this.paints++;
    const now = performance.now();
    const dt = Math.min(0.1, (now - (this.#last || now)) / 1000); this.#last = now;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The turn: a spring toward 0 (front) or 1 (back).
    const d = this.#target - this.#flip;
    this.#flip = reduce || Math.abs(d) < 0.004 ? this.#target : this.#flip + d * Math.min(1, dt * 9);
    // A field the browser filled is marked :autofill. When the count goes up, a band of light crosses the card.
    const filled = this.filled;
    if (filled > this.#wasFilled && !reduce) this.#sheen = now;
    if (filled !== this.#wasFilled) {
      this.#wasFilled = filled;
      queueMicrotask(() => this.dispatchEvent(new CustomEvent('card-face', { bubbles: true, detail: { filled, scheme: scheme(this.fields.number.value), valid: Object.values(this.fields).every((el) => el.validity.valid) } })));
    }
    const sheen = this.#sheen < 0 ? -1 : (now - this.#sheen) / 900;
    const shake = (now - this.#shake) / 400;

    const angle = this.#flip * Math.PI, sx = Math.max(0.02, Math.abs(Math.cos(angle))), back = this.#flip > 0.5;
    const dpr = this.#canvas.width / (w + PAD * 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w + PAD * 2, h + PAD * 2);
    const style = getComputedStyle(this);
    const a = style.getPropertyValue('--card-a').trim() || style.getPropertyValue('--ci-accent').trim() || '#3b5bdb';
    const b = style.getPropertyValue('--card-b').trim() || '#141a3a';

    // The face that is turned away is drawn first, see-through and at a thousandth of its size, so its
    // fields can't be pressed through the face that shows. What is drawn last is what is hit.
    const hiddenFace = back ? this.#front : this.#back, shownFace = back ? this.#back : this.#front;
    ctx.save(); ctx.globalAlpha = 0; ctx.scale(0.001, 0.001); ctx.drawElementImage(hiddenFace, 0, 0, w, h); ctx.restore();

    ctx.save();
    ctx.translate(PAD + w / 2 + (shake < 1 ? Math.sin(shake * Math.PI * 5) * 7 * (1 - shake) : 0), PAD + h / 2);
    ctx.scale(sx, 1 + (1 - sx) * 0.04);
    ctx.translate(-w / 2, -h / 2);
    // Plastic
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, back ? b : a); g.addColorStop(1, back ? a : b);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 16); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 16); ctx.clip();
    // Two soft circles, so the gradient isn't flat.
    ctx.globalAlpha = 0.14; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(w * 0.92, h * 0.05, h * 0.62, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.72, h * 1.1, h * 0.5, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    if (!back) {
      // Chip
      const cx = 22, cy = h * 0.2, cw = 44, ch = 33;
      const cg = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch); cg.addColorStop(0, '#f3d98b'); cg.addColorStop(1, '#b8923a');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(80, 55, 0, 0.55)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy + ch / 3); ctx.lineTo(cx + cw / 3, cy + ch / 3); ctx.moveTo(cx, cy + ch * 2 / 3); ctx.lineTo(cx + cw / 3, cy + ch * 2 / 3);
      ctx.moveTo(cx + cw, cy + ch / 3); ctx.lineTo(cx + cw * 2 / 3, cy + ch / 3); ctx.moveTo(cx + cw, cy + ch * 2 / 3); ctx.lineTo(cx + cw * 2 / 3, cy + ch * 2 / 3);
      ctx.rect(cx + cw / 3, cy + 5, cw / 3, ch - 10);
      ctx.stroke();
      // Scheme, from the first digits
      const name = scheme(this.fields.number.value);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.font = 'italic 700 19px system-ui, sans-serif';
      ctx.globalAlpha = name ? 1 : 0.45;
      ctx.fillText(name || 'Card', w - 22, 18);
      ctx.globalAlpha = 1;
      // A small tick when the back is filled too, so a fill of all four fields can be seen from the front.
      if (this.fields.csc.value) { ctx.font = '600 11px system-ui, sans-serif'; ctx.globalAlpha = 0.85; ctx.fillText('security code on the back ✓', w - 22, 44); ctx.globalAlpha = 1; }
    } else {
      ctx.fillStyle = '#0b0b0f'; ctx.fillRect(0, h * 0.1, w, h * 0.19);
      // The signature strip the security code is printed on
      const r = this.#rect(this.fields.csc, this.#back);
      ctx.fillStyle = '#f4f1e8'; ctx.fillRect(22, r.y - 4, w - 44, r.h + 8);
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      for (let y = r.y; y < r.y + r.h + 2; y += 6) { ctx.beginPath(); ctx.moveTo(26, y); ctx.lineTo(w - 44 - r.w, y); ctx.stroke(); }
    }
    // The field with focus gets a line under it; a field that fails after a submit gets a red one.
    for (const el of Object.values(this.fields)) {
      if ((el === this.fields.csc) !== back) continue;
      const r = this.#rect(el, shownFace);
      const focus = document.activeElement === el, bad = this.#err.textContent && !el.validity.valid, auto = (() => { try { return el.matches(':autofill'); } catch { return false; } })();
      if (auto) { ctx.fillStyle = 'rgba(255, 255, 255, 0.13)'; ctx.beginPath(); ctx.roundRect(r.x - 6, r.y - 2, r.w + 12, r.h + 4, 6); ctx.fill(); }
      ctx.fillStyle = bad ? '#ff6b6b' : focus ? (back ? '#111' : '#fff') : 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(r.x, r.y + r.h, r.w, focus || bad ? 2.5 : 1);
    }
    ctx.restore();
    // The fields themselves, in the same transform, so they are pressed where they are drawn.
    ctx.drawElementImage(shownFace, 0, 0, w, h);
    // The band of light after a fill, and a thinner one at the middle of a turn.
    const edge = 1 - sx;
    if ((sheen >= 0 && sheen < 1) || edge > 0.05) {
      ctx.save();
      ctx.beginPath(); ctx.roundRect(0, 0, w, h, 16); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      if (sheen >= 0 && sheen < 1) {
        const x = -w * 0.4 + sheen * w * 1.8, sg = ctx.createLinearGradient(x - 70, 0, x + 70, h);
        sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.42)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
      }
      if (edge > 0.05) { ctx.fillStyle = `rgba(255,255,255,${edge * 0.3})`; ctx.fillRect(0, 0, w, h); }
      ctx.restore();
    }
    ctx.restore();

    this.toggleAttribute('autofilled', filled > 0);
    if (this.dataset.side !== this.side) this.dataset.side = this.side;   // also clears Chromium's remembered hit test
    const moving = this.#flip !== this.#target || (sheen >= 0 && sheen < 1) || shake < 1;
    if (sheen >= 1) this.#sheen = -1;
    cancelAnimationFrame(this.#raf);
    if (moving) this.#raf = requestAnimationFrame(() => this.#request());
  }
  #rect(el, face) {
    const a = el.getBoundingClientRect(), f = face.getBoundingClientRect();
    return { x: a.left - f.left, y: a.top - f.top, w: a.width, h: a.height };
  }
  // #endregion paint
}

if (typeof customElements !== 'undefined' && !customElements.get('card-face')) customElements.define('card-face', CardFace);
