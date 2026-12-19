// An emoji picker of buttons on a sphere you spin. Each emoji is a <button>. The page spreads them over a
// sphere, turns the sphere with a rotation matrix, and draws every button back to front at its projected place
// and size. Buttons round the back are parked, so they take no taps. Search turns the matches to the front.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, snapshot, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), msg = $('msg'), find = $('find'), sendBtn = $('sendmsg'), say = $('say'), status = $('status');
const EMOJI = ('😀 grinning,😂 tears of joy,🥹 holding back tears,😊 smiling,😍 heart eyes,🥰 hearts,😘 kiss,😎 sunglasses,🤩 star struck,🥳 party,' +
  '😴 sleeping,🤔 thinking,🫠 melting,😬 grimacing,🙃 upside down,😉 wink,😅 sweat smile,😭 crying,😡 angry,🤯 mind blown,' +
  '🥶 cold,🥵 hot,🤗 hug,🤫 shush,🤭 oops,😇 halo,🤠 cowboy,🤓 nerd,👻 ghost,👽 alien,' +
  '🤖 robot,💩 poo,🐶 dog,🐱 cat,🦊 fox,🐻 bear,🐼 panda,🐸 frog,🐙 octopus,🦄 unicorn,' +
  '🌞 sun,🌙 moon,⭐ star,🌈 rainbow,🔥 fire,❄️ snow,🌊 wave,🌵 cactus,🌸 blossom,🍄 mushroom,' +
  '🍕 pizza,🍔 burger,🌮 taco,🍣 sushi,🍩 doughnut,🍦 ice cream,☕ coffee,🍵 tea,🍉 melon,🥑 avocado,' +
  '❤️ heart,💜 purple heart,💔 broken heart,✨ sparkles,🎉 tada,🎈 balloon,🎁 gift,🏆 trophy,👍 thumbs up,👏 clap,🙏 thanks,💯 hundred').split(',');

// #region model
// Fibonacci points spread the buttons evenly over a unit sphere. R is the sphere's rotation (3 by 3, rows).
const buttons = EMOJI.map((entry, i) => {
  const [ch, ...name] = entry.split(' ');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'emo'; b.setAttribute('drawable', ''); b.textContent = ch; b.setAttribute('aria-label', name.join(' '));
  b.tabIndex = i === 0 ? 0 : -1; b.dataset.i = i;
  const y = 1 - (i + 0.5) / EMOJI.length * 2, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
  return { b, ch, name: name.join(' '), v: [Math.cos(a) * r, y, Math.sin(a) * r], p: [0, 0, 0], match: 1, show: 1 };
});
bench.append(...buttons.map((e) => e.b));
let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], spin = { x: 0.25, y: 0 }, front = null, flying = [];
const mul = (A, B) => A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
const apply = (M, v) => M.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
function axisAngle([x, y, z], t) {
  const c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]];
}
// Turn by a drag: dx about the screen's vertical axis, dy about its horizontal one.
function turn(ax, ay) { if (ax) R = mul(axisAngle([0, 1, 0], ax), R); if (ay) R = mul(axisAngle([1, 0, 0], ay), R); }
// Turn a little of the way towards bringing a point to the front (0, 0, 1).
function towardFront(v, k) {
  const p = apply(R, v), ax = [-p[1], p[0], 0], len = Math.hypot(ax[0], ax[1]);   // p x z
  const ang = Math.acos(clamp(p[2], -1, 1));
  if (len < 1e-5 || ang < 0.002) return false;
  R = mul(axisAngle([ax[0] / len, ax[1] / len, 0], ang * k), R);
  return true;
}
function search() {
  const q = find.value.trim().toLowerCase();
  let first = null;
  for (const e of buttons) { e.match = !q || e.name.includes(q) ? 1 : 0; if (e.match && q && !first) first = e; }
  front = first; spin = { x: 0, y: 0 };
  const n = buttons.filter((e) => e.match).length;
  say.value = q ? `${n} ${n === 1 ? 'emoji matches' : 'emoji match'} "${q}".` : '';
  stage.request();
}
function insert(e) {
  msg.setRangeText(e.ch, msg.selectionStart, msg.selectionEnd, 'end');
  msg.dispatchEvent(new Event('input', { bubbles: true }));
  const pic = snapshot(bench, e.b);
  if (pic && !reducedMotion()) flying.push({ pic, from: { ...e.at }, t0: performance.now() });
  say.value = `Added ${e.name}.`;
  stage.request();
}
// #endregion model

// #region paint
let lastPaint = 0, idleSince = performance.now(), layout = null;
const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  const top = 14, mw = Math.min(w - 28, 420), mx = (w - mw) / 2;
  // The message box and send button at the top, the search box under them.
  ctx.fillStyle = '#f4f1fb'; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.shadowColor = 'rgba(40,20,80,0.12)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(mx, top, mw, 64, 16); ctx.fill(); ctx.restore();
  if (msg.style.width !== (mw - 110) + 'px') msg.style.width = (mw - 110) + 'px';
  put(ctx, msg, mx + 12, top + 10, mw - 110, msg.offsetHeight);
  put(ctx, sendBtn, mx + mw - 88, top + 14, sendBtn.offsetWidth, sendBtn.offsetHeight);
  if (find.style.width !== mw + 'px') find.style.width = mw + 'px';
  put(ctx, find, mx, top + 76, mw, find.offsetHeight);
  // The sphere.
  const cx = w / 2, cy = top + 120 + (h - top - 120) / 2, rad = Math.min(w * 0.36, (h - top - 130) / 2 - 22), f = 640;
  layout = { cx, cy, rad };
  let moving = false;
  if (front) { moving = towardFront(front.v, 1 - Math.exp(-dt * 7)); if (!moving) front = null; }
  else if (!drag) {
    const idle = now - idleSince > 8000;                     // a slow drift that stops after 8 s untouched
    if (Math.hypot(spin.x, spin.y) > 0.002 || !idle) {
      const drift = reducedMotion() || idle ? 0 : 0.12;
      turn((spin.x + drift) * dt, spin.y * dt); spin.x *= Math.exp(-dt * 2.2); spin.y *= Math.exp(-dt * 2.2);
      moving = !reducedMotion() && (!idle || Math.hypot(spin.x, spin.y) > 0.002);
    }
  }
  const glow = ctx.createRadialGradient(cx - rad * 0.3, cy - rad * 0.4, rad * 0.1, cx, cy, rad * 1.15);
  glow.addColorStop(0, 'rgba(255,255,255,0.95)'); glow.addColorStop(1, 'rgba(200,185,240,0.35)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, rad * 1.08, 0, Math.PI * 2); ctx.fill();
  // Pictures of chosen emoji flying up to the message. Drawn before the sphere: a picture moves its button's
  // hit box, and the sphere draw that follows puts it back.
  flying = flying.filter((fl) => {
    const t = clamp((now - fl.t0) / 420), e = 1 - (1 - t) ** 3, tx = mx + 30 + msg.value.length * 3, ty = top + 26;
    const x = fl.from.x + (tx - fl.from.x) * e, y = fl.from.y + (ty - fl.from.y) * e - Math.sin(t * Math.PI) * 60, s = fl.from.s * (1 - 0.4 * e);
    if (t >= 1) { fl.pic.close?.(); return false; }
    ctx.globalAlpha = 1 - t * 0.5; ctx.drawElementImage(fl.pic, x - s / 2, y - s / 2, s, s); ctx.globalAlpha = 1;
    return true;
  });
  for (const e of buttons) {
    e.p = apply(R, e.v);
    e.show += (e.match - e.show) * (1 - Math.exp(-dt * 10));
    if (Math.abs(e.match - e.show) > 0.01) moving = true;
  }
  const order = [...buttons].sort((a, b) => a.p[2] - b.p[2]);
  for (const e of order) {
    const [x, y, z] = e.p, k = f / (f - z * rad), size = 40 * k * (0.62 + 0.38 * (z + 1) / 2) * (0.55 + 0.45 * e.show);
    const sx = cx + x * rad * k, sy = cy - y * rad * k;
    e.at = { x: sx, y: sy, s: size };
    ctx.globalAlpha = clamp((0.25 + 0.75 * (z + 1) / 2) * (0.15 + 0.85 * e.show));
    put(ctx, e.b, sx - size / 2, sy - size / 2, size, size);
    ctx.globalAlpha = 1;
    // Round the back, or filtered out: no taps.
    if (z < -0.15 || e.show < 0.5) park(bench, e.b);
  }
  if (document.activeElement?.classList.contains('emo') && document.activeElement.matches(':focus-visible')) {
    const e = buttons[document.activeElement.dataset.i];
    ctx.strokeStyle = '#7a3cf0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(e.at.x, e.at.y, e.at.s * 0.62, 0, Math.PI * 2); ctx.stroke();
  }
  return moving || flying.length > 0 || !!drag;
});
// #endregion paint

// #region input
// A drag anywhere on the sphere spins it, and a tap on a button picks it. A drag that started on a button
// cancels that button's click.
let drag = null, dragged = false;
bench.addEventListener('pointerdown', (e) => {
  if (!layout || e.target === msg || e.target === find || e.target === sendBtn) return;
  const b = bench.getBoundingClientRect();
  if (Math.hypot(e.clientX - b.left - layout.cx, e.clientY - b.top - layout.cy) > layout.rad * 1.15) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; dragged = false; front = null; spin = { x: 0, y: 0 };
  idleSince = performance.now();
  e.target.setPointerCapture?.(e.pointerId);
  stage.request();
});
bench.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
  drag.moved += Math.hypot(dx, dy); if (drag.moved > 8) dragged = true;
  const k = 1 / layout.rad;
  turn(dx * k, dy * k); spin = { x: dx * k / dt * 0.6, y: dy * k / dt * 0.6 };
  drag.x = e.clientX; drag.y = e.clientY; drag.t = now; idleSince = now;
  stage.request();
});
const endDrag = (e) => { if (drag?.id === e.pointerId) { drag = null; stage.request(); } };
bench.addEventListener('pointerup', endDrag); bench.addEventListener('pointercancel', endDrag);
bench.addEventListener('click', (e) => { if (dragged && e.target.classList.contains('emo')) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
for (const e of buttons) e.b.addEventListener('click', () => insert(e));
// Roving focus: one emoji is in the tab order. The arrows move along the spiral, and the focused one turns to the front.
bench.addEventListener('keydown', (ev) => {
  const cur = ev.target.closest?.('.emo'); if (!cur) return;
  const vis = buttons.filter((e) => e.match), at = vis.findIndex((e) => e.b === cur);
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 }[ev.key];
  if (!step || at < 0) return;
  ev.preventDefault();
  const next = vis[(at + step + vis.length) % vis.length];
  cur.tabIndex = -1; next.b.tabIndex = 0; next.b.focus({ preventScroll: true });
  front = next; stage.request();
});
bench.addEventListener('focusin', (ev) => { const i = ev.target.dataset?.i; if (i !== undefined) { front = buttons[i]; stage.request(); } });
find.addEventListener('input', search);
find.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); const first = buttons.find((e) => e.match); if (first && find.value) insert(first); } });
sendBtn.addEventListener('click', () => { if (!msg.value.trim()) return; say.value = `Sent: ${msg.value}`; msg.value = ''; stage.request(); });
msg.addEventListener('input', () => stage.request());
// #endregion input

if (stage.plain) status.textContent = 'Without the API the emoji are plain buttons in a grid, and a tap still adds one to the message.';
window.__sphere = { buttons, get layout() { return layout; }, search, insert, get R() { return R; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const TWO = '<button id="fa" drawable style="all:revert;width:40px;height:40px">A</button><button id="fb" drawable style="all:revert;width:40px;height:40px">B</button>';
const tests = [
  { name: 'Of two overlapping buttons, the one drawn last takes the tap', expect: 'pass', why: 'Draw A then B half over it, hit test the overlap; swap the order and hit test again',
    run: async () => {
      const f = fixtureCanvas(testStage(), TWO, 160, 80), a = f.cv.querySelector('#fa'), b = f.cv.querySelector('#fb');
      await frame(); await frame();
      const hit = async (first, second) => {
        await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(first, 20, 20, 40, 40); f.ctx.drawElementImage(second, 40, 20, 40, 40); });
        await frame(); a.toggleAttribute('data-x'); b.toggleAttribute('data-x');
        const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + 50, r.top + 40);
      };
      const one = await hit(a, b), two = await hit(b, a);
      return need(one === b && two === a, `A then B: ${name(one)}. B then A: ${name(two)}.`);
    } },
  { name: 'A parked button takes no taps where it was drawn', expect: 'pass', why: 'Draw a button, park it with updateElementGeometry() at a tiny scale, and hit test where it was drawn',
    run: async () => {
      const f = fixtureCanvas(testStage(), TWO, 160, 80), a = f.cv.querySelector('#fa');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(a, 20, 20, 40, 40); park(f.cv, a, 150, 75); });
      await frame(); a.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), there = document.elementFromPoint(r.left + 40, r.top + 40);
      return need(there !== a, `Where it was drawn: ${name(there)}.`);
    } },
  { name: 'Seventy-two buttons drawn in one paint all keep their own hit boxes', expect: 'pass', why: 'Draw 72 small buttons in a 12 by 6 grid and hit test the middle of each',
    run: async () => {
      let html = ''; for (let i = 0; i < 72; i++) html += `<button drawable data-n="${i}" style="all:revert;width:20px;height:20px;padding:0">.</button>`;
      const f = fixtureCanvas(testStage(), html, 300, 150), bs = [...f.cv.querySelectorAll('button')];
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); bs.forEach((b, i) => f.ctx.drawElementImage(b, 4 + (i % 12) * 24, 4 + Math.floor(i / 12) * 24, 20, 20)); });
      await frame(); bs.forEach((b) => b.toggleAttribute('data-x'));
      const r = f.cv.getBoundingClientRect();
      const ok = bs.filter((b, i) => document.elementFromPoint(r.left + 14 + (i % 12) * 24, r.top + 14 + Math.floor(i / 12) * 24) === b).length;
      return need(ok === 72, `${ok} of 72 buttons took a tap on their own square.`);
    } },
];
runTests($('tests'), supported ? tests : []);
