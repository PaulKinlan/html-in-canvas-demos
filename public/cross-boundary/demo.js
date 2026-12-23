// Drag a live form or a playing video out of a canvas scene into the page, and back in. Each card is one
// element. Crossing the canvas edge moves it with moveBefore(), which keeps focus, the selection, typed text
// and playback, where appendChild() would take it out of the document and put it back.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const scene = $('cb-scene'), tray = $('cb-tray'), float = $('cb-float'), log = $('cb-log'), status = $('cb-status');
const cards = [...document.querySelectorAll('.cb-card')];
const video = $('cb-video');

// #region iso
// The desk is a flat plane seen from above at an angle (an isometric view, which is affine, so drawn
// elements keep exact hit boxes). desk(u, v) is a point on the desk in CSS pixels of the desk's own plane.
const DESK = { w: 300, h: 300 };
function iso(w, h) {
  const s = Math.min(1, (w - 16) / (DESK.w + DESK.h) / Math.cos(Math.PI / 6));
  const a = Math.cos(Math.PI / 6) * s, b = Math.sin(Math.PI / 6) * s;
  // x' = a u - a v + ox, y' = b u + b v + oy. The desk's back corner sits near the top middle.
  const ox = w / 2 + (DESK.h - DESK.w) * a / 2, oy = 34;
  return new DOMMatrix([a, b, -a, b, ox, oy]);
}
// #endregion iso

// #region state
// Where each card lies on the desk (u, v, turn) when it is in the scene, and how high it is lifted.
const place = new Map([
  [cards[0], { u: 24, v: 30, rot: 0, z: 0 }],
  [cards[1], { u: 150, v: 170, rot: 0, z: 0 }],
]);
const moves = { n: 0, kept: true };
const inScene = (card) => card.parentElement === scene;
// #endregion state

// #region paint
const wood = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#b07a4a'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const y = (i * 37) % 256, wv = 1 + (i % 4);
    g.strokeStyle = `rgba(${70 + (i % 3) * 20},${40 + (i % 5) * 6},20,${0.08 + (i % 4) * 0.04})`; g.lineWidth = wv;
    g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x / 40 + i) * 4); g.stroke();
  }
  return c;
})();
const stage = mount(scene, (ctx, w, h, now) => {
  const m = iso(w, h);
  ctx.fillStyle = '#20252c'; ctx.fillRect(0, 0, w, h);
  // The desk: top with wood, then the two front faces, darker.
  const P = (u, v) => m.transformPoint(new DOMPoint(u, v));
  const t0 = P(0, 0), t1 = P(DESK.w, 0), t2 = P(DESK.w, DESK.h), t3 = P(0, DESK.h), T = 18;
  ctx.fillStyle = '#6d4526';
  ctx.beginPath(); ctx.moveTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y); ctx.lineTo(t2.x, t2.y + T); ctx.lineTo(t1.x, t1.y + T); ctx.fill();
  ctx.fillStyle = '#56361d';
  ctx.beginPath(); ctx.moveTo(t2.x, t2.y); ctx.lineTo(t3.x, t3.y); ctx.lineTo(t3.x, t3.y + T); ctx.lineTo(t2.x, t2.y + T); ctx.fill();
  ctx.save(); ctx.setTransform(new DOMMatrix([ctx.getTransform().a, 0, 0, ctx.getTransform().d, 0, 0]).multiply(m));
  ctx.fillStyle = ctx.createPattern(wood, 'repeat'); ctx.fillRect(0, 0, DESK.w, DESK.h);
  // A mug ring and a pencil, so the desk reads as a desk.
  ctx.strokeStyle = 'rgba(70,35,15,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(255, 52, 18, 0.3, 5.6); ctx.stroke();
  ctx.fillStyle = '#e9b832'; ctx.fillRect(40, 250, 110, 8); ctx.fillStyle = '#f1d3b0'; ctx.beginPath(); ctx.moveTo(150, 250); ctx.lineTo(164, 254); ctx.lineTo(150, 258); ctx.fill();
  ctx.restore();

  // Cards, lowest first. A lifted card casts a shadow on the desk and is drawn higher up the screen.
  const dpr = ctx.getTransform().a;
  let busyEntering = false;
  const order = cards.filter(inScene).sort((p, q) => place.get(p).z - place.get(q).z);
  for (const card of order) {
    const p = place.get(card), cw = card.offsetWidth, ch = card.offsetHeight;
    const local = new DOMMatrix().translate(p.u, p.v).rotate(p.rot);
    if (p.z > 0.5) {
      ctx.save(); ctx.setTransform(new DOMMatrix([dpr, 0, 0, dpr, 0, 0]).multiply(m).multiply(local));
      ctx.fillStyle = `rgba(0,0,0,${0.35 - p.z / 200})`; ctx.filter = `blur(${4 + p.z / 6}px)`;
      ctx.fillRect(4, 4, cw, ch); ctx.restore();
    }
    // For a moment after a card comes in from the page, blend from flat to the desk's view, so it lies down.
    let M = m.multiply(local);
    const k = clamp((now - (p.enteredAt || 0)) / 260);
    if (k < 1 && !reducedMotion()) {
      const o = M.transformPoint(new DOMPoint(0, 0)), e = 1 - (1 - k) ** 3, F = new DOMMatrix().translate(o.x, o.y);
      M = new DOMMatrix(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => lerp(F[n], M[n], e)));
      busyEntering = true;
    }
    ctx.save();
    ctx.setTransform(new DOMMatrix([dpr, 0, 0, dpr, 0, -p.z * dpr]).multiply(M));
    // A hard contact shadow, not shadowBlur: a blurred shadow under a playing video is redone every frame.
    if (p.z < 0.5) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(3, 3, cw, ch); }
    put(ctx, card, 0, 0, cw, ch);
    ctx.restore();
  }
  // Keep painting while a video on the desk plays or a card is lifted.
  return busyEntering || (inScene(cards[1]) && !video.paused) || order.some((c) => place.get(c).z > 0.5) || !!drag;
});
// #endregion paint

// #region drag
// A drag starts on a card's grip. While the pointer is over the scene the card lies on the desk, lifted. When
// it crosses out of the scene, moveBefore() takes the card into a floating layer that follows the pointer.
// Dropping it over the page tray moves it into the tray; dropping it over the desk lays it down there.
let drag = null;
const sceneRect = () => scene.getBoundingClientRect();
function deskPoint(x, y) {
  const r = sceneRect(), m = iso(scene.clientWidth, scene.clientHeight).inverse();
  const p = m.transformPoint(new DOMPoint(x - r.left, y - r.top + 18));
  return { u: p.x, v: p.y };
}
function overScene(x, y) {
  const r = sceneRect(), d = deskPoint(x, y);
  return x > r.left && x < r.right && y > r.top && y < r.bottom && d.u > -60 && d.v > -60 && d.u < DESK.w + 20 && d.v < DESK.h + 20;
}
function moveTo(parent, card, before = null) {
  if (card.parentElement === parent) return;
  const active = document.activeElement, sel = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const t0 = video.currentTime, from = card.parentElement;
  parent.moveBefore(card, before);
  // Leaving the desk, the card stands up from the desk's view to flat; arriving, it lies down (see paint).
  if (from === scene && !reducedMotion()) {
    const m = iso(scene.clientWidth, scene.clientHeight), n = Math.hypot(m.a, m.b);
    card.animate([{ transform: `matrix(${m.a / n}, ${m.b / n}, ${m.c / n}, ${m.d / n}, 0, 0)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
  if (parent === scene) place.get(card).enteredAt = performance.now();
  moves.n++;
  const focusKept = !card.contains(active) || document.activeElement === active;
  const selKept = !sel || (active.selectionStart === sel[0] && active.selectionEnd === sel[1]);
  const playing = card !== cards[1] || !video.paused;
  moves.kept &&= focusKept && selKept && playing;
  card.toggleAttribute('drawable', parent === scene);
  log.value = `Move ${moves.n}: into the ${parent === scene ? 'scene' : parent === tray ? 'page' : 'air'}. Focus ${focusKept ? 'kept' : 'lost'}, selection ${selKept ? 'kept' : 'lost'}${card === cards[1] ? `, video ${playing ? 'still playing' : 'stopped'} at ${video.currentTime.toFixed(2)} s (was ${t0.toFixed(2)} s)` : ''}.`;
}
function follow(x, y) {
  const card = drag.card;
  if (overScene(x, y)) {
    moveTo(scene, card);
    const d = deskPoint(x, y), p = place.get(card);
    p.u = clamp(d.u - drag.gx, -40, DESK.w - 40); p.v = clamp(d.v - drag.gy, -20, DESK.h - 30); p.z = 28;
    stage.request();
  } else {
    moveTo(float, card);
    const fx = clamp(x - drag.fx, 4, innerWidth - card.offsetWidth - 4);
    float.style.transform = `translate(${fx}px, ${y - drag.fy}px) rotate(-2deg)`;
  }
}
document.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.cb-grip');
  if (!grip) return;
  e.preventDefault();                                  // keep focus where it is; the grip is not a control
  const card = grip.closest('.cb-card'), r = card.getBoundingClientRect();
  drag = { card, id: e.pointerId, gx: 30, gy: 12, fx: 30, fy: 14 };
  if (inScene(card)) { const d = deskPoint(e.clientX, e.clientY), p = place.get(card); drag.gx = d.u - p.u; drag.gy = d.v - p.v; }
  else { drag.fx = e.clientX - r.left; drag.fy = e.clientY - r.top; }
  try { grip.setPointerCapture(e.pointerId); } catch {}
  document.documentElement.classList.add('cb-dragging');
  follow(e.clientX, e.clientY);
});
document.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) follow(e.clientX, e.clientY); });
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const card = drag.card;
  if (card.parentElement === float) { moveTo(tray, card, $('cb-tray-end')); float.style.transform = ''; }
  else { place.get(card).z = 0; }
  document.documentElement.classList.remove('cb-dragging');
  drag = null; stage.request();
};
document.addEventListener('pointerup', drop);
document.addEventListener('pointercancel', drop);
// Keyboard: the grip is a button, so Enter or Space sends the card across without a drag.
for (const card of cards) card.querySelector('.cb-grip').addEventListener('click', (e) => {
  if (e.detail !== 0) return;                          // only a keyboard press
  if (inScene(card)) moveTo(tray, card, $('cb-tray-end')); else { place.get(card).z = 0; moveTo(scene, card); }
  card.querySelector('.cb-grip').focus({ preventScroll: true });
  stage.request();
});
video.addEventListener('play', () => stage.request());
scene.addEventListener('input', () => stage.request());
// #endregion drag

video.play().catch(() => { log.value = 'Press the video to start it.'; });
if (stage.plain) status.textContent = 'Without the API the cards are shown as plain HTML and stay where they are.';
window.__cross = { moves, place, moveTo, scene, tray, float, cards,
  // Where a card's grip is drawn on screen, for scripted runs.
  grip(card) {
    const g = card.querySelector('.cb-grip'), r = scene.getBoundingClientRect(), p = place.get(card);
    const q = iso(scene.clientWidth, scene.clientHeight).translate(p.u, p.v).rotate(p.rot).transformPoint(new DOMPoint(g.offsetLeft + 40, g.offsetTop + g.offsetHeight / 2));
    return inScene(card) ? [r.left + q.x, r.top + q.y - p.z] : [g.getBoundingClientRect().left + 40, g.getBoundingClientRect().top + 10];
  } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const FIX = '<div id="fc" drawable style="width:180px;padding:6px;background:#fff;font:14px system-ui"><textarea id="ft" style="width:160px;height:40px">Half a sentence</textarea></div>';
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const tests = [
  { name: 'moveBefore() out of a drawable canvas keeps focus, the typed text and the selection', expect: 'pass', why: 'Focus a textarea drawn by a canvas, select part of it, moveBefore() its card into a plain div',
    run: async () => {
      const st = testStage(), f = fixtureCanvas(st, FIX, 220, 90), c = f.cv.querySelector('#fc'), t = f.cv.querySelector('#ft');
      const out = document.createElement('div'); st.append(out);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(c, 0, 0, c.offsetWidth, c.offsetHeight); });
      t.focus({ preventScroll: true }); t.setSelectionRange(5, 10);
      out.moveBefore(c, null);
      const r = [document.activeElement === t, t.selectionStart, t.selectionEnd, t.value];
      t.blur();
      return need(r[0] && r[1] === 5 && r[2] === 10 && r[3] === 'Half a sentence', `Focused: ${r[0]}, selection ${r[1]} to ${r[2]}, text "${r[3]}".`);
    } },
  { name: 'appendChild() out of the canvas drops focus', expect: 'pass', why: 'The same move with appendChild(), which removes the element first',
    run: async () => {
      const st = testStage(), f = fixtureCanvas(st, FIX, 220, 90), c = f.cv.querySelector('#fc'), t = f.cv.querySelector('#ft');
      const out = document.createElement('div'); st.append(out);
      await frame(); t.focus({ preventScroll: true }); t.setSelectionRange(5, 10);
      out.appendChild(c);
      const kept = document.activeElement === t;
      t.blur();
      return need(!kept, `Focused after appendChild(): ${kept}.`);
    } },
  { name: 'An element moved into the canvas with moveBefore() can be drawn in the next paint', expect: 'pass', why: 'moveBefore() a plain div into a drawable canvas, set drawable, count paints until drawElementImage() stops throwing',
    run: async () => {
      const st = testStage(), f = fixtureCanvas(st, '', 220, 90);
      const d = document.createElement('div'); d.innerHTML = '<textarea style="width:160px;height:40px">moved in</textarea>'; d.style.cssText = 'width:180px;padding:6px;background:#fff'; st.append(d);
      await frame();
      f.cv.moveBefore(d, null); d.setAttribute('drawable', '');
      let n = 0, ok = false, err = '';
      while (n < 10 && !ok) { n++; await paintWith(f.cv, () => { try { f.ctx.reset(); f.ctx.drawElementImage(d, 0, 0, d.offsetWidth, d.offsetHeight); ok = true; } catch (e) { err = e.message; } }); }
      return need(ok, ok ? `Drawn on paint ${n} after the move.` : `Not drawn after ${n} paints: ${err}`);
    } },
  { name: 'A playing video keeps playing through moveBefore() into and out of the canvas', expect: 'pass', why: 'Play a muted clip, move it into a drawable canvas and out again, check it is not paused and its time went on',
    run: async () => {
      const st = testStage(), f = fixtureCanvas(st, '', 220, 140);
      const v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.src = '/media/clip.webm'; v.style.width = '160px'; st.append(v);
      await v.play(); await new Promise((r) => setTimeout(r, 300));
      const t0 = v.currentTime;
      f.cv.moveBefore(v, null); v.setAttribute('drawable', ''); await new Promise((r) => setTimeout(r, 300));
      st.moveBefore(v, null); await new Promise((r) => setTimeout(r, 300));
      const r = [v.paused, t0, v.currentTime]; v.pause();
      return need(!r[0] && r[2] > r[1] + 0.3, `Paused: ${r[0]}, time ${r[1].toFixed(2)} s then ${r[2].toFixed(2)} s.`);
    } },
  { name: 'A textarea on a card drawn in the isometric view takes the press at its drawn place', expect: 'pass', why: 'Draw the card with the desk matrix and hit test the middle of the textarea',
    run: async () => {
      const st = testStage(), f = fixtureCanvas(st, FIX, 300, 200), c = f.cv.querySelector('#fc'), t = f.cv.querySelector('#ft');
      const m = iso(300, 200).translate(40, 10);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(c, 0, 0, c.offsetWidth, c.offsetHeight); });
      await frame(); c.toggleAttribute('data-x');
      const p = m.transformPoint(new DOMPoint(t.offsetLeft + t.offsetWidth / 2, t.offsetTop + t.offsetHeight / 2)), r = f.cv.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + p.x, r.top + p.y);
      return need(hit === t, `Hit: ${hit ? '<' + hit.localName + '>' : 'nothing'}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
