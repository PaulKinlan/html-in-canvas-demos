// The script of the autofill pages: a table under each form of what the browser filled, the passkey
// note on the sign-in page and the WebOTP request on the one-time code page.
import { fillLog } from '/input-types/autofill-log.js';

// #region page
for (const form of document.querySelectorAll('form[data-fill]')) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<h4 class="more-h">What your browser did with this form</h4>
    <div class="table-wrap"><table class="fill-log"><thead><tr><th>Field</th><th>autocomplete</th><th>:autofill</th><th>Last change</th><th>Value</th></tr></thead><tbody></tbody></table></div>
    <output class="fill-sent"></output>`;
  form.after(wrap);
  fillLog(form, wrap.querySelector('tbody'), wrap.querySelector('output'));
}

// Passkeys in the autofill list need this to be true. Asking for one needs a server, which this page lacks.
const note = document.getElementById('pk-note');
if (note) {
  const can = window.PublicKeyCredential?.isConditionalMediationAvailable?.();
  Promise.resolve(can).then((yes) => {
    note.append(yes ? ' This browser says it can.' : ' This browser says it can\'t.');
  }, () => {});
}

// WebOTP: ask for the code in the next text message that names this site. The request is given up when
// the form is sent, so a late message can't fill a field that's gone.
const code = document.getElementById('vc-code'), state = document.getElementById('otpState');
if (code && state) {
  if (!('OTPCredential' in window)) state.textContent = 'WebOTP isn\'t in this browser. The keyboard\'s own code suggestion is what\'s left.';
  else {
    const stop = new AbortController();
    code.form.addEventListener('submit', () => stop.abort());
    state.textContent = 'WebOTP: waiting for a text message that ends with this site\'s name.';
    navigator.credentials.get({ otp: { transport: ['sms'] }, signal: stop.signal }).then((otp) => {
      code.value = otp.code;
      code.dispatchEvent(new Event('input', { bubbles: true }));
      code.dispatchEvent(new Event('change', { bubbles: true }));
      state.textContent = 'WebOTP: the code came from the message.';
    }, (e) => { state.textContent = e.name === 'AbortError' ? 'WebOTP: stopped when the form was sent.' : `WebOTP: ${e.name}. ${e.message}`; });
  }
}
// #endregion page
