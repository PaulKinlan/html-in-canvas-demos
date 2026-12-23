// sign-note.js: <sign-note name required label="…">, a paper note with a
// contenteditable line that takes part in a form. contenteditable is not a form
// control, so this element is form-associated: it reports its text with
// setFormValue() and an empty required note with setValidity().
//
//   <form><sign-note name="signature" required label="Sign out">Printed line</sign-note></form>

// #region sign-note
const CSS = `
:host { display: block; }
.paper {
  position: relative;
  background: repeating-linear-gradient(#fbf7ea 0 27px, #a9c3dd 27px 28px);
  border: 1px solid #c4b48f; border-radius: 3px;
  padding: 10px 14px 14px; color: #2a2318;
  box-shadow: inset 0 0 18px rgb(120 90 40 / 0.25);
}
.pin { position: absolute; top: -6px; left: 50%; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #ff9d8a, #b0281a 70%); }
h3 { margin: 0 0 4px; font: 700 16px/1.3 system-ui, sans-serif; }
.printed { margin: 0 0 6px; font: 14px/1.35 system-ui, sans-serif; color: #5a4f3c; }
.line {
  min-height: 56px; padding: 2px 4px; outline: none;
  font: 26px/28px 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive; color: #18306b;
  border-bottom: 2px dashed #8b7a55; caret-color: #18306b; word-break: break-word;
}
.line:empty::before { content: attr(data-placeholder); color: #9b8e74; font: italic 15px/28px system-ui, sans-serif; }
:host(:focus-within) .line { background: rgb(255 240 170 / 0.45); }
:host(:state(signed)) .line { border-bottom-style: solid; border-bottom-color: #1f7a3a; }
`;

export class SignNote extends HTMLElement {
  static formAssociated = true;
  static observedAttributes = ['label', 'required'];
  #internals = this.attachInternals();
  #line;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    root.innerHTML = `<style>${CSS}</style><div class="paper"><span class="pin"></span><h3 id="label"></h3><p class="printed"><slot></slot></p>
      <div class="line" role="textbox" aria-labelledby="label" data-placeholder="Write your name here" spellcheck="false"></div></div>`;
    this.#line = root.querySelector('.line');
    // plaintext-only keeps pasted styling out; older engines take "true".
    this.#line.contentEditable = 'plaintext-only';
    if (this.#line.contentEditable !== 'plaintext-only') this.#line.contentEditable = 'true';
    this.#line.addEventListener('input', () => {
      this.#sync();
      this.dispatchEvent(new Event('input', { bubbles: true }));
    });
    this.#line.addEventListener('blur', () => this.dispatchEvent(new Event('change', { bubbles: true })));
  }

  connectedCallback() {
    this.attributeChangedCallback();
    this.#sync();
  }

  attributeChangedCallback() {
    this.shadowRoot.getElementById('label').textContent = this.getAttribute('label') ?? 'Sign here';
    this.#line.setAttribute('aria-required', String(this.required));
    if (this.isConnected) this.#sync();
  }

  get value() { return this.#line.textContent.trim(); }
  set value(text) { this.#line.textContent = text ?? ''; this.#sync(); }
  get required() { return this.hasAttribute('required'); }
  set required(on) { this.toggleAttribute('required', !!on); }
  get name() { return this.getAttribute('name'); }
  get form() { return this.#internals.form; }
  get validity() { return this.#internals.validity; }
  get validationMessage() { return this.#internals.validationMessage; }
  get willValidate() { return this.#internals.willValidate; }
  checkValidity() { return this.#internals.checkValidity(); }
  reportValidity() { return this.#internals.reportValidity(); }

  formResetCallback() { this.value = ''; }
  formStateRestoreCallback(state) { this.value = typeof state === 'string' ? state : ''; }

  #sync() {
    const text = this.value;
    this.#internals.setFormValue(text || null, text);
    if (this.required && !text) {
      // The anchor is where the browser shows its message and what it focuses.
      this.#internals.setValidity({ valueMissing: true }, 'Sign the note by the door before you leave.', this.#line);
    } else {
      this.#internals.setValidity({});
    }
    try {
      if (text) this.#internals.states.add('signed');
      else this.#internals.states.delete('signed');
    } catch {}
  }
}
// #endregion sign-note

if (!customElements.get('sign-note')) customElements.define('sign-note', SignNote);
