import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('desk'), form = $('signin'), email = $('email'), password = $('password'), who = $('who'), echo = $('echo');
const said = $('said'), sent = $('sent');
let turn = null, last = 0;            // { from, to, t } while the card is turning

// #region steps
// Both steps are in one form the whole time. The step you aren't on is inert and see-through, but it stays
// in the form, laid out, with its value, so a password manager sees a username and a password together.
function show(step) {
  form.dataset.step = step;
  $('step1').inert = step !== 1;
  $('step2').inert = step !== 2;
  echo.value = email.value;                       // the username again, next to the password
  who.textContent = email.value;
}
function go(step) {
  if (reducedMotion()) { show(step); land(step); return; }
  turn = { to: step, t: 0, swapped: false };
  stage.request();
}
function land(step) {
  (step === 2 ? password : email).focus({ preventScroll: true });
  said.textContent = step === 2 ? `Step 2 of 2: password for ${email.value}.` : 'Step 1 of 2: email.';
}
// #endregion steps

// #region paint
// The card turns about its vertical middle: squashed to nothing, swapped to the other step, opened out again.
// The hit box gets the same squash, so the form can be used at any point of the turn.
const stage = mount(desk, (ctx, W, H, now) => {
  const gap = last ? now - last : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; last = now;
  let k = 1;
  if (turn) {
    turn.t = Math.min(1, turn.t + dt / 0.6);
    if (turn.t >= 0.5 && !turn.swapped) { turn.swapped = true; show(turn.to); }
    k = Math.abs(Math.cos(turn.t * Math.PI));
  }
  const fw = form.offsetWidth, fh = form.offsetHeight, x = (W - fw) / 2, y = (H - fh) / 2;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1c2b3a'); bg.addColorStop(1, '#0d1620');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // The shadow narrows with the card.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(W / 2, y + fh + 18, fw / 2 * Math.max(0.05, k), 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(W / 2, 0); ctx.scale(Math.max(0.002, k), 1); ctx.translate(-W / 2, 0);
  put(ctx, form, x, y, fw, fh);
  // Light falls off as the card turns away, and a sheen crosses it.
  if (turn) {
    ctx.fillStyle = `rgba(0,0,0,${(1 - k) * 0.55})`; ctx.fillRect(x, y, fw, fh);
    const sx = x + fw * (turn.t < 0.5 ? turn.t * 2 : (turn.t - 0.5) * 2);
    const g = ctx.createLinearGradient(sx - 60, 0, sx + 60, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, fw, fh);
  }
  ctx.restore();
  if (turn && turn.t >= 1) { const to = turn.to; turn = null; land(to); }
  return !!turn;
});
// #endregion paint

// #region events
$('next').addEventListener('click', () => {
  if (!email.checkValidity()) { said.textContent = email.validationMessage; email.focus({ preventScroll: true }); return; }
  go(2);
});
email.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('next').click(); } });
$('back').addEventListener('click', () => go(1));
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (form.dataset.step !== '2') { $('next').click(); return; }
  const d = new FormData(form);
  sent.textContent = `The form would send username=${d.get('username')} and a password of ${String(d.get('password')).length} characters. Nothing was sent.`;
});
form.addEventListener('invalid', (e) => { e.preventDefault(); said.textContent = e.target.validationMessage; e.target.focus({ preventScroll: true }); }, true);
form.addEventListener('input', () => stage.request());
// #endregion events

show(1);
if (stage.plain) $('status').textContent = 'Without the API the form is plain HTML. The steps still swap.';
window.__twostep = { go, get turn() { return turn; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
function miniForm() {
  const f = document.createElement('form');
  f.innerHTML = '<fieldset class="a"><input name="username" autocomplete="username" value="me@example.com"></fieldset><fieldset class="b"><input type="password" name="password" autocomplete="current-password" value="pw"></fieldset>';
  testStage().append(f);
  return f;
}
const tests = [
  { name: 'An inert step still sends its value with the form', expect: 'pass', why: 'Make the email step inert and read FormData',
    run: async () => {
      const f = miniForm(); f.querySelector('.a').inert = true;
      const d = new FormData(f);
      return need(d.get('username') === 'me@example.com' && d.get('password') === 'pw', `FormData: username=${d.get('username')}, password ${d.get('password') ? 'present' : 'missing'}.`);
    } },
  { name: 'An inert step can\'t take focus', expect: 'pass', why: 'Make the email step inert and call focus() on its input',
    run: async () => {
      const f = miniForm(); f.querySelector('.a').inert = true;
      const i = f.querySelector('[name=username]'), was = document.activeElement;
      i.focus({ preventScroll: true });
      const got = document.activeElement === i;
      was?.focus?.({ preventScroll: true });
      return need(!got, `focus() on the inert input: ${got ? 'it took focus' : 'nothing happened'}.`);
    } },
  { name: 'A card squashed for the turn takes a press on its input where it is drawn', expect: 'pass', why: 'Draw a 160 px wide input at 30% width about the middle of the canvas and hit test inside the squashed box and just outside it',
    run: async () => {
      const fx = fixtureCanvas(testStage(), '<input id="fi" drawable style="all:revert;box-sizing:border-box;width:160px;height:40px">', 200, 80);
      const inp = fx.cv.querySelector('#fi'); await frame(); await frame();
      await new Promise((res) => { fx.cv.addEventListener('paint', () => { fx.ctx.reset(); fx.ctx.translate(100, 0); fx.ctx.scale(0.3, 1); fx.ctx.translate(-100, 0); fx.ctx.drawElementImage(inp, 20, 20, 160, 40); res(); }, { once: true }); fx.cv.requestPaint(); });
      await frame(); inp.toggleAttribute('data-x');
      const r = fx.cv.getBoundingClientRect(), inside = document.elementFromPoint(r.left + 100, r.top + 40), outside = document.elementFromPoint(r.left + 40, r.top + 40);
      return need(inside === inp && outside !== inp, `Inside the squashed box: <${inside?.localName}>. 60 px left of the middle: <${outside?.localName}>.`);
    } },
];
runTests($('tests'), supported ? tests : tests.slice(0, 2));
