// canvas-input.js: <canvas-input> draws one native form control, or one group of them, in a canvas.
//
//   <script type="module" src="/lib/canvas-input.js"></script>
//   <canvas-input>
//     <label slot="label" for="mail">Email</label>
//     <input id="mail" type="email" name="mail" required>
//     <span slot="note">We only use it for the receipt.</span>
//   </canvas-input>
//
// The input stays in the page's DOM. It is the thing that is typed in, tapped, focused, submitted with
// its form, checked by the browser's constraint validation and read out by a screen reader. The wrapper's
// shadow root holds one drawable 2D canvas, and the canvas holds the layout: a label row, the field with
// a row of parts before and after it, a row of parts below it, and the note. Everything in that layout
// is drawn by one drawElementImage() call, and the canvas draws the field's box, its focus ring, its
// state and whatever the kind adds (a strength meter, a histogram, cells for a one-time code) round it.
//
// What a kind adds is chosen from the input's type, or from kind="…". canvas-input-kinds.js holds them.
// Parts a kind adds (a clear button, a stepper, a reveal button) are real buttons in the shadow root.
//
//   kind="otp | tags | switch | segmented | stars | range-pair | …"   a kind other than the type's own
//   plain                         show the elements as plain HTML, with no canvas
//   element.validate = (value, input) => message | Promise<message>
//                                 a check of your own, after the browser's. An empty string is valid.
//                                 While a promise is pending the input is invalid ("Checking…"), so the
//                                 form cannot be sent with an unchecked value.
//   element.state                 { dirty, touched, submitted, pending, valid, message, shown, autofilled }
//   event "canvas-input-state"    fired on the wrapper when state changes
//   CanvasInput.restyle(root?)    read the brand tokens again after the page changed its CSS
//
// Brand tokens are CSS custom properties read from the wrapper's computed style, so the page's own
// stylesheet sets the canvas's colours: --ci-accent (falls back to accent-color), --ci-ink (color),
// --ci-surface, --ci-line, --ci-danger, --ci-ok, --ci-radius, --ci-font (font-family).
//
// One 2D context per wrapper and no WebGL. A wrapper far from the screen sets its canvas to 0 by 0.

import { kinds, kindFor } from './canvas-input-kinds.js';
import { drawFrame, drawState } from './canvas-input-draw.js';

const SUPPORTED =
  typeof CanvasRenderingContext2D !== 'undefined' && 'drawElementImage' in CanvasRenderingContext2D.prototype;
const BLEED = 12;
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
let count = 0;

// #region page-css
// Styles for the light-DOM children. The canvas draws the field's box, so a text-like input loses its own
// border and background, but keeps the page's font. Controls that a kind draws whole are made invisible
// with opacity 0, which keeps them in the layout, hit tested, focusable and in the accessibility tree.
const PAGE_CSS = `
canvas-input:not([plain]) > :is(input, textarea, select):not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=submit], [type=reset], [type=button], [type=image], [type=hidden]) {
  appearance: none; -webkit-appearance: none; box-sizing: border-box; display: block; width: 100%; margin: 0;
  min-height: 46px; padding: 11px 14px; border: 0; border-radius: 0; background: transparent; box-shadow: none; outline: none;
  font: inherit; font-size: max(16px, 1em); color: inherit;
}
/* A field the browser filled gets a background the page cannot override. A transition this long keeps the
   field's own colours, and the canvas draws the filled state instead. */
canvas-input:not([plain]) :is(input, select, textarea):is(:autofill, :-webkit-autofill) { transition: background-color 600000s 0s, color 600000s 0s; }
canvas-input:not([plain]) > input::placeholder { color: color-mix(in srgb, currentColor 45%, transparent); }
canvas-input:not([plain])[draws] > input, canvas-input:not([plain])[draws] > fieldset input { opacity: 0; }
canvas-input:not([plain]) > [slot=label] { display: block; font-weight: 600; font-size: 0.95em; }
canvas-input:not([plain]) > [slot=note], canvas-input:not([plain]) > [slot=error] { display: block; font-size: 0.85em; }
canvas-input:not([plain]) > [slot=error]:empty { display: none; }
canvas-input > [slot=error] { color: var(--ci-danger, #b42318); }
canvas-input[plain] > [slot=error]:empty { display: none; }
`;
// #endregion page-css

const TEMPLATE = `
<style>
  :host { display: block; position: relative; margin: 4px 0 10px; }
  :host([hidden]) { display: none; }
  #box { position: relative; }
  canvas { position: absolute; left: -${BLEED}px; top: -${BLEED}px; width: calc(100% + ${2 * BLEED}px); height: calc(100% + ${2 * BLEED}px); pointer-events: none; }
  #content { margin: ${BLEED}px; width: calc(100% - ${2 * BLEED}px); pointer-events: auto; display: grid; gap: 6px; color: var(--ci-ink, inherit); font-family: var(--ci-font, inherit); }
  #top { display: flex; align-items: baseline; gap: 8px; }
  #top ::slotted(*) { flex: 1; }
  #aux { margin-left: auto; font-size: 0.8em; opacity: 0.75; font-variant-numeric: tabular-nums; }
  #aux:empty, #top:not(:has(*)) { display: none; }
  #row { display: flex; align-items: stretch; min-height: 46px; position: relative; }
  #field { flex: 1; min-width: 0; position: relative; display: flex; flex-direction: column; justify-content: center; }
  #before, #after { display: flex; align-items: center; gap: 4px; }
  #before:empty, #after:empty, #below:empty { display: none; }
  #before { padding-left: 6px; } #after { padding-right: 6px; }
  #below { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  #notes { display: grid; gap: 2px; }
  #notes:not(:has(*)) { display: none; }
  button, select.part { font: inherit; font-size: 14px; color: inherit; min-height: 34px; min-width: 34px; padding: 0 10px; border: 1px solid color-mix(in srgb, currentColor 22%, transparent); border-radius: 999px; background: var(--ci-surface, #fff); cursor: pointer; touch-action: manipulation; }
  button.icon { padding: 0; width: 38px; height: 38px; border: 0; background: transparent; font-size: 18px; }
  button:focus-visible, select.part:focus-visible { outline: 2px solid var(--ci-accent, #2563eb); outline-offset: 2px; }
  button[aria-pressed=true]:not(.swatch) { background: color-mix(in srgb, var(--ci-accent, #2563eb) 16%, var(--ci-surface, #fff)); border-color: var(--ci-accent, #2563eb); }
  .small { font-size: 0.82em; opacity: 0.85; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  ul.rules { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 2px 12px; font-size: 0.82em; width: 100%; }
  ul.rules li { padding-left: 20px; min-height: 18px; }
  img.thumb { width: 64px; height: 64px; object-fit: cover; border-radius: 8px; display: block; }
  figure.file { margin: 0; display: grid; gap: 2px; width: 84px; font-size: 11px; overflow-wrap: anywhere; }
  :host([plain]) canvas { display: none; }
  :host([plain]) .drawn-only { display: none !important; }   /* a part that is only a picture: nothing to show without the canvas */
  :host([plain]) #content { margin: 0; width: auto; }
  :host([plain]) #box { height: auto !important; }
</style>
<div id="box"><canvas content="drawable" layoutsubtree><div id="content" drawable>
  <div id="top"><slot name="label"></slot><span id="aux" aria-hidden="true"></span></div>
  <div id="row"><div id="before"></div><div id="field"><slot></slot></div><div id="after"></div></div>
  <div id="below"></div>
  <div id="notes"><slot name="note"></slot><slot name="error"></slot></div>
</div></canvas></div>`;

// #region brand
// The page's stylesheet is the source of every colour the canvas uses.
function readBrand(host) {
  const cs = getComputedStyle(host);
  const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  const accent = v('--ci-accent', cs.accentColor && cs.accentColor !== 'auto' ? cs.accentColor : '#2563eb');
  return {
    accent,
    ink: v('--ci-ink', cs.color),
    surface: v('--ci-surface', '#ffffff'),
    line: v('--ci-line', 'rgba(0,0,0,0.22)'),
    danger: v('--ci-danger', '#b42318'),
    ok: v('--ci-ok', '#15803d'),
    warn: v('--ci-warn', '#b45309'),
    radius: parseFloat(v('--ci-radius', '10')) || 0,
    font: v('--ci-font', cs.fontFamily),
    shadow: v('--ci-shadow', 'rgba(15,23,42,0.12)'),
  };
}
// #endregion brand

// A spring that a paint moves toward its target. Returns true while it is still moving.
class Spring {
  constructor(v = 0) { this.v = v; this.target = v; }
  set(t) { this.target = t; return this; }
  step(k = 0.25) {
    if (reduced.matches) { this.v = this.target; return false; }
    const d = this.target - this.v;
    if (Math.abs(d) < 0.003) { this.v = this.target; return false; }
    this.v += d * k; return true;
  }
}

// #region queue
// A page can hold dozens of wrappers. Each is set up in turn, a few milliseconds' worth per frame, so a
// long form does not block the page while it loads. The ones nearest the top come first.
const pending = new Set();
let pump = 0;
function later(el) {
  pending.add(el);
  pump ||= requestAnimationFrame(function run() {
    pump = 0;
    const t0 = performance.now();
    for (const next of pending) {
      pending.delete(next);
      if (next.isConnected) next._setup();
      if (performance.now() - t0 > 6) break;
    }
    if (pending.size) pump = requestAnimationFrame(run);
  });
}
// #endregion queue
const live = new Set();
const focusing = new WeakSet();
const attempts = new WeakMap();  // form -> time of the last press of a submit button or Enter in a field   // forms whose first invalid control was focused in this task
const nearby = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => { for (const e of entries) e.target._near(e.isIntersecting); }, { rootMargin: '100% 0px' })
  : null;

export class CanvasInput extends HTMLElement {
  static supported = SUPPORTED;
  static kinds = kinds;
  static bleed = BLEED;
  static restyle(root = document) {
    for (const el of live) if (root === document || root.contains(el)) { el._brand = null; el.request(); }
  }

  #canvas = null; #ctx = null; #content = null; #box = null;
  #near = true; #w = 0; #h = 0; #pending = 0; #raf = 0; #until = 0; #kind = null; #api = null; #seq = 0;
  #springs = { focus: new Spring(), bad: new Spring(), good: new Spring(), hover: new Spring(), fill: new Spring() };
  #shake = -1e9; #pointer = null;
  _brand = null;
  paints = 0;
  plain = !SUPPORTED;
  state = { dirty: false, touched: false, submitted: false, pending: false, valid: true, message: '', shown: false, autofilled: false };
  validate = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open', delegatesFocus: false });
    root.innerHTML = TEMPLATE;
    this.#canvas = root.querySelector('canvas');
    this.#content = root.getElementById('content');
    this.#box = root.getElementById('box');
    this.parts = {
      before: root.getElementById('before'), after: root.getElementById('after'),
      below: root.getElementById('below'), aux: root.getElementById('aux'), field: root.getElementById('field'),
      row: root.getElementById('row'), content: this.#content,
    };
    if (!SUPPORTED) { this.#box.append(this.#content); return; }
    this.#ctx = this.#canvas.getContext('2d');
    if (!this.#ctx) { queueMicrotask(() => this.#toPlain('The canvas gave no 2D context.')); return; }
    this.#canvas.addEventListener('paint', () => this.#paint());
    // #region lost
    this.#canvas.addEventListener('contextlost', () => this.#toPlain('The canvas lost its drawing context.'));
    // #endregion lost
    new ResizeObserver(() => this.#measure()).observe(this.#content);
  }

  /** The first input, select or textarea in the light DOM (inside a fieldset too). */
  get input() { return this.querySelector('input, select, textarea, button'); }
  /** Every form control the wrapper holds. */
  get inputs() { return [...this.querySelectorAll('input, select, textarea, button')]; }
  get canvas() { return this.#canvas; }
  get kind() { return this.#kind; }
  get form() { return this.input?.form ?? null; }

  connectedCallback() {
    if (!document.getElementById('canvas-input-css')) {
      const s = document.createElement('style'); s.id = 'canvas-input-css'; // A kind's rules apply only while the wrapper draws, so plain HTML gets the browser's own controls back.
      s.textContent = PAGE_CSS + Object.values(kinds).map((k) => k.css || '').join('\n').replaceAll('canvas-input[kind-now=', 'canvas-input:not([plain])[kind-now=');
      document.head.prepend(s);
    }
    live.add(this);
    if (this.plain) this.toggleAttribute('plain', true);
    if (!this.#kind) later(this);
    nearby?.observe(this);
  }
  disconnectedCallback() {
    live.delete(this); nearby?.unobserve(this);
    cancelAnimationFrame(this.#raf); this.#raf = 0;
    this.#off?.abort(); this.#off = null; this.#kind = null;
  }
  #off = null;
  #checked = null;

  // #region setup
  _setup() { this.#setup(); }
  #setup() {
    const input = this.input;
    if (!input || this.#kind || !this.isConnected) return;
    this.#off = new AbortController();
    const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: this.#off.signal });
    const name = this.getAttribute('kind') || kindFor(input);
    const kind = kinds[name] ?? kinds.text;
    this.#kind = { name, ...kind };
    this.setAttribute('kind-now', name);
    if (kind.draws) this.toggleAttribute('draws', true);

    // The error line is a light-DOM element so the input can name it with aria-describedby.
    const id = (el) => el.id || (el.id = `ci-${++count}`);
    let error = this.querySelector(':scope > [slot=error]');
    if (!error) { error = document.createElement('span'); error.slot = 'error'; this.append(error); }
    error.setAttribute('aria-live', 'polite');
    this.errorEl = error;
    const note = this.querySelector(':scope > [slot=note]');
    const described = [note, error].filter(Boolean).map(id).join(' ');
    for (const el of this.inputs) if (!el.hasAttribute('aria-describedby') && el.type !== 'hidden') el.setAttribute('aria-describedby', described);

    const api = this.#api = {
      host: this, input, get inputs() { return this.host.inputs; }, parts: this.parts, state: {},
      request: () => this.request(),
      animate: (ms = 600) => this.animate(ms),
      /** A message from the kind itself (a file too large, a weak password). Empty when valid. */
      setMessage: (m) => { api.kindMessage = m || ''; this.revalidate(); },
      kindMessage: '',
      make: (tag, props = {}, parent = null) => {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(props)) {
          if (k === 'text') el.textContent = v;
          else if (k === 'class') el.className = v;
          else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
          else if (k in el && typeof v !== 'string') el[k] = v;
          else el.setAttribute(k, v);
        }
        if (tag === 'button' && !props.type) el.type = 'button';
        parent?.append(el);
        return el;
      },
      on,
      /** Set an input's value as typing would, so the page's input listeners run. */
      setValue: (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
      pointer: () => this.#pointer,
    };
    kind.build?.(api);

    // #region lifecycle
    // pristine -> dirty when the value differs from the one the page loaded with; untouched -> touched
    // on the first blur; submitted after a submit was tried. An error is shown once the field is touched
    // or a submit was tried, and from then on it follows each keystroke.
    const dirtyNow = () => this.inputs.some((el) =>
      el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked
        : el.type === 'file' ? el.files?.length > 0
        : 'defaultValue' in el && el.value !== el.defaultValue);
    on(this, 'input', () => { this.state.dirty = dirtyNow(); this.revalidate(true); this.request(); });
    on(this, 'change', () => { this.state.dirty = dirtyNow(); this.revalidate(); this.request(); });
    on(this, 'focusin', () => this.request());
    on(this, 'focusout', (e) => {
      if (this.contains(e.relatedTarget) || this.shadowRoot.contains(e.relatedTarget)) return;
      this.state.touched = true; this.revalidate(); this.request();
    });
    // The browser fires invalid on each failing control when a submit is tried. The bubble is replaced
    // by the drawn message and the error line, and the field shakes.
    // checkValidity() fires invalid too, so only an invalid that follows a press of a submit button or
    // Enter in a field counts as a submit that was tried.
    const tried = (f) => f && performance.now() - (attempts.get(f) ?? -1e9) < 1000;
    for (const el of this.inputs) on(el, 'invalid', (e) => {
      e.preventDefault();
      if (!tried(el.form)) { this.revalidate(); return; }
      this.state.submitted = true; this.state.touched = true;
      this.#shake = performance.now(); this.revalidate(); this.animate(700);
      // Cancelling every invalid event also stops the browser focusing the first one, so the first
      // invalid control of this submit takes focus here.
      const f = el.form;
      if (f && !focusing.has(f)) { focusing.add(f); el.focus(); setTimeout(() => focusing.delete(f)); }
    });
    const form = this.form;
    if (form) {
      // A submit that was tried marks every field of the form, valid or not.
      on(form, 'invalid', () => { if (tried(form) && !this.state.submitted) { this.state.submitted = true; this.revalidate(); } }, { capture: true });
      on(form, 'click', (e) => { const b = e.target.closest?.('button, input'); if (b?.form === form && /^(submit|image)$/.test(b.type)) attempts.set(form, performance.now()); }, { capture: true });
      on(form, 'keydown', (e) => { if (e.key === 'Enter' && e.target.form === form && e.target.localName === 'input') attempts.set(form, performance.now()); }, { capture: true });
      on(form, 'reset', () => setTimeout(() => {
        Object.assign(this.state, { dirty: false, touched: false, submitted: false });
        kind.reset?.(api); this.revalidate(); this.request();
      }));
      on(form, 'submit', () => { this.state.submitted = true; this.revalidate(); });
    }
    // #endregion lifecycle
    on(this, 'pointermove', (e) => { const b = this.#content.getBoundingClientRect(); this.#pointer = { x: e.clientX - b.left, y: e.clientY - b.top, type: e.pointerType }; if (e.pointerType === 'mouse') { this.#springs.hover.set(1); this.request(); } });
    on(this, 'pointerleave', () => { this.#pointer = null; this.#springs.hover.set(0); this.request(); });
    on(this, 'pointerdown', (e) => { const b = this.#content.getBoundingClientRect(); this.#pointer = { x: e.clientX - b.left, y: e.clientY - b.top, type: e.pointerType, down: performance.now() }; this.request(); });

    this.revalidate();
    this.#measure();
  }
  // #endregion setup

  // #region validate
  /** Run the browser's checks, the kind's and the page's own, and decide what is shown. */
  async revalidate(typing = false) {
    const input = this.input, api = this.#api;
    if (!input || !api) return;
    const seq = ++this.#seq;
    const targets = this.inputs.filter((el) => el.willValidate);
    for (const el of targets) el.setCustomValidity('');
    let message = targets.find((el) => !el.validity.valid)?.validationMessage || api.kindMessage || '';
    if (!message && this.validate) {
      const value = input.value;
      let result;
      // A value that was checked already is not sent again (a blur after typing would otherwise start a
      // second check of the same value).
      if (this.#checked && this.#checked.value === value) result = this.#checked.result;
      else {
        this.state.pending = true;
        input.setCustomValidity('Checking…');
        this.#emit();
        this.animate(10000);
        if (typing) await new Promise((r) => setTimeout(r, 350));   // wait for the typing to pause
        if (seq !== this.#seq) return;
        try { result = await this.validate(value, input); } catch (err) { result = String(err?.message || err); }
        if (seq !== this.#seq) return;
        this.#checked = { value, result: result || '' };
        this.#until = 0;
      }
      this.state.pending = false;
      message = result || '';
    } else this.state.pending = false;
    // The custom error is set only for a message the browser did not give itself, and is cleared when
    // there is none (an async check that passed leaves "Checking…" behind otherwise).
    const native = targets.find((el) => el.validity.valid === false && !el.validity.customError)?.validationMessage;
    input.setCustomValidity(message && message !== native ? message : '');
    this.state.autofilled = this.#filled();
    const valid = !message;
    const shown = !valid && (this.state.touched || this.state.submitted);
    Object.assign(this.state, { valid, message, shown });
    this.errorEl.textContent = shown ? message : '';
    for (const el of this.inputs) if (el.willValidate) el.toggleAttribute('aria-invalid', shown);
    this.toggleAttribute('invalid', shown);
    this.toggleAttribute('dirty', this.state.dirty);
    this.toggleAttribute('touched', this.state.touched);
    this.toggleAttribute('pending', this.state.pending);
    this.toggleAttribute('autofilled', this.state.autofilled);
    this.#emit();
    this.request();
  }
  // #region autofill
  // The browser fills the real input, fires input and change on it, and marks it :autofill until the
  // person edits it. Nothing is copied: the wrapper only reads the mark, at each event and each paint
  // (a suggestion that is being previewed sets the mark with no event).
  #filled() {
    try { return this.inputs.some((el) => el.matches(':autofill')); } catch { return false; }
  }
  // #endregion autofill
  #emit() { this.dispatchEvent(new CustomEvent('canvas-input-state', { bubbles: true, detail: { ...this.state } })); }
  // #endregion validate

  // #region size
  #measure() {
    if (this.plain || !this.#content) return;
    const w = this.#content.offsetWidth, h = this.#content.offsetHeight;
    if (!w || !h) return;
    this.#box.style.height = `${h}px`;
    this.#w = w; this.#h = h;
    this.#resize();
  }
  #resize() {
    const c = this.#canvas;
    const pw = this.#near ? Math.round((this.#w + 2 * BLEED) * devicePixelRatio) : 0;
    const ph = this.#near ? Math.round((this.#h + 2 * BLEED) * devicePixelRatio) : 0;
    if (c.width !== pw) c.width = pw;       // assigned only when the size changed
    if (c.height !== ph) c.height = ph;
    this.request();
  }
  _near(near) { if (near === this.#near) return; this.#near = near; if (!this.plain) this.#resize(); }
  // #endregion size

  request() { if (!this.plain && this.#near) this.#canvas?.requestPaint?.(); }
  /** Paint every frame for `ms`. */
  animate(ms = 600) {
    if (this.plain) return;
    this.#until = Math.max(this.#until, performance.now() + ms);
    const loop = () => {
      this.#raf = 0;
      if (!this.isConnected || performance.now() > this.#until) return;
      this.request();
      this.#raf = requestAnimationFrame(loop);
    };
    this.#raf ||= requestAnimationFrame(loop);
  }

  // #region paint
  #paint() {
    const c = this.#canvas, ctx = this.#ctx, kind = this.#kind;
    if (this.plain || !kind || !c.width || !this.#w || ctx.isContextLost?.()) return;
    this.paints++;
    const brand = this._brand ??= readBrand(this);
    const w = this.#w, h = this.#h, now = performance.now();
    const base = this.#content.getBoundingClientRect();
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    };
    const input = this.input;
    const focusIn = this.matches(':focus-within');
    const filled = this.#filled();
    if (filled !== this.state.autofilled) queueMicrotask(() => this.revalidate());
    const sp = this.#springs;
    sp.fill.set(filled ? 1 : 0);
    sp.focus.set(focusIn ? 1 : 0);
    sp.bad.set(this.state.shown ? 1 : 0);
    sp.good.set(this.state.valid && this.state.dirty && this.state.touched && !this.state.pending ? 1 : 0);
    let again = false;
    for (const s of Object.values(sp)) again = s.step() || again;

    const shakeT = (now - this.#shake) / 500;
    const dx = shakeT < 1 && !reduced.matches ? Math.sin(shakeT * Math.PI * 6) * 7 * (1 - shakeT) : 0;
    if (shakeT < 1) again = true;

    ctx.reset();
    ctx.scale(c.width / (w + 2 * BLEED), c.height / (h + 2 * BLEED));
    ctx.translate(BLEED + dx, BLEED);
    const g = {
      ctx, w, h, brand, rect, input, now, t: now / 1000, dx,
      focus: sp.focus.v, bad: sp.bad.v, good: sp.good.v, hover: sp.hover.v, filled: sp.fill.v,
      focusVisible: !!this.querySelector(':focus-visible') || !!this.shadowRoot.querySelector(':focus-visible'),
      state: this.state, pointer: this.#pointer,
      field: rect(this.parts.row),
      // Draw the layout. Every draw passes a width and height.
      draw: (alpha = 1) => {
        ctx.save(); ctx.globalAlpha *= alpha;
        try { ctx.drawElementImage(this.#content, 0, 0, w, h); } catch { again = true; }
        ctx.restore();
      },
      again: () => { again = true; },
      api: this.#api,
    };
    if (kind.frame !== false) drawFrame(g);
    kind.under?.(this.#api, g);
    g.draw();
    kind.over?.(this.#api, g);
    if (kind.frame !== false) drawState(g);
    if (again) this.animate(120);
  }
  // #endregion paint

  // #region plain
  /** Show the layout as plain HTML (true) or draw it in the canvas again (false). The layout is moved out
   *  of the canvas, because a canvas that is not drawn does not show its children. */
  setPlain(on) {
    if (!SUPPORTED || !this.#ctx) on = true;
    this.plain = on;
    this.toggleAttribute('plain', on);
    if (on) { this.#box.append(this.#content); this.#canvas.width = this.#canvas.height = 0; }
    else { this.#canvas.append(this.#content); this.#measure(); }
  }
  #toPlain(why) {
    if (this.plain) return;
    this.setPlain(true);
    window.__gfx?.retire?.(this.#canvas);
    this.dispatchEvent(new CustomEvent('canvas-input-plain', { bubbles: true, detail: { why } }));
  }
  // #endregion plain
}

if (!customElements.get('canvas-input')) customElements.define('canvas-input', CanvasInput);
