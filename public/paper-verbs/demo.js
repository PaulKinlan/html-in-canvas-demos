// Physical verbs as commands on a live form. Fold the form in half to send it, peel its corner back to undo,
// throw it in the bin to discard it, and press a rubber stamp on it to approve it. The thing you fold, peel,
// crumple and stamp is the real form, drawn by a 2D canvas, and each verb does the form's real action.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, supported, clamp, lerp, reducedMotion, fixtureCanvas, snapshot } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('pv-desk'), form = $('pv-form'), stampEl = $('pv-stamp'), say = $('pv-say'), status = $('pv-status');

// #region layout
// Where the card, the bin and the stamp sit on the desk.
function places(w, h) {
  const fw = form.offsetWidth, fh = form.offsetHeight;
  return { card: { x: Math.round((w - fw) / 2), y: 18, w: fw, h: fh }, bin: { x: 54, y: h - 62, r: 38 }, stamp: { x: w - 64, y: h - 64 } };
}
// #endregion layout

// #region history
// Every settled change is kept as values plus a picture of the form at that moment (captureElementImage).
// The picture is what shows under a peeled corner. Old pictures are closed so they don't hold memory.
const history = [];
function values() { return [...form.elements].filter((e) => e.name).map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.value]); }
function restore(v) { for (const [n, val] of v) { const e = form.elements[n]; if (e.type === 'checkbox') e.checked = val; else e.value = val; } }
let saveTimer = 0;
function remember() {
  const pic = snapshot(desk, form);
  history.push({ v: values(), pic });
  while (history.length > 6) history.shift().pic?.close?.();
}
form.addEventListener('input', () => { clearTimeout(saveTimer); saveTimer = setTimeout(remember, 600); stage.request(); });
form.addEventListener('change', () => stage.request());
// #endregion history

// #region verbs
// One gesture at a time. Each has an amount from 0 to 1 that the drag sets and a spring returns.
const g = { fold: 0, peel: 0, crumple: 0, stamp: null, held: null, ink: [], bin: 0, fresh: 0 };
let drag = null;
function finishFold() {
  clearTimeout(saveTimer);
  if (form.checkValidity()) {
    say.value = `Folded and sent: ${new FormData(form).get('what') || 'a claim'} for £${Number(new FormData(form).get('amount')).toFixed(2)}${form.elements.approved.checked ? ', approved' : ', not approved'}.`;
    g.sent = performance.now();
    remember(); form.reset(); g.ink = []; g.fresh = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(remember));
  } else {
    const bad = [...form.elements].find((e) => e.willValidate && !e.validity.valid);
    say.value = `It won't fold: ${bad.labels?.[0]?.textContent.trim() || bad.name} says “${bad.validationMessage}”.`;
    bad.focus({ preventScroll: true });
  }
}
function binIt() {
  clearTimeout(saveTimer);
  remember();
  form.reset(); form.elements.approved.checked = false; g.ink = [];
  g.fresh = performance.now();
  requestAnimationFrame(() => requestAnimationFrame(remember));
  say.value = 'In the bin. Peel the corner of the new one to get it back.';
}
function peelBack() {
  const prev = history.at(-2) ?? history.at(-1);
  if (!prev) { say.value = 'Nothing to undo yet.'; return; }
  history.pop()?.pic?.close?.(); restore(prev.v);
  g.ink = form.elements.approved.checked ? g.ink : [];
  say.value = 'Peeled back to how it was before.';
}
// #endregion verbs

// #region paint
const copy = document.createElement('canvas'), cctx = copy.getContext('2d');
function grabCard(ctx, c) {
  const k = desk.width / desk.clientWidth, W = Math.ceil(c.w * k), H = Math.ceil(c.h * k);
  if (copy.width !== W || copy.height !== H) { copy.width = W; copy.height = H; } else cctx.clearRect(0, 0, W, H);
  cctx.drawImage(desk, Math.round(c.x * k), Math.round(c.y * k), W, H, 0, 0, W, H);
  return k;
}
function paper(ctx, x, y, w, h, shade = 0) {
  ctx.fillStyle = `rgb(${250 - shade * 60},${246 - shade * 60},${236 - shade * 60})`; ctx.fillRect(x, y, w, h);
}
const stage = mount(desk, (ctx, w, h, now) => {
  const P = places(w, h), c = P.card;
  let busy = false;
  // Springs back when not held.
  for (const key of ['fold', 'peel', 'crumple']) if (drag?.verb !== key && g[key] > 0) { g[key] = g[key] < 0.01 || reducedMotion() ? 0 : g[key] * 0.82; busy = true; }
  ctx.fillStyle = '#3a4a3f'; ctx.fillRect(0, 0, w, h);
  // Bin and stamp.
  ctx.fillStyle = '#26302a'; ctx.beginPath(); ctx.ellipse(P.bin.x, P.bin.y, P.bin.r, P.bin.r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7d8a80'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#9aa69c'; ctx.font = '11px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.fillText('BIN', P.bin.x, P.bin.y + 4);
  const sp = g.held === 'stamp' && drag ? { x: drag.x, y: drag.y } : P.stamp;
  // The card, faded in after a discard.
  const fade = clamp((now - g.fresh) / 500);
  if (fade < 1) busy = true;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; ctx.globalAlpha = fade;
  if (!g.crumple && !g.fold) paper(ctx, c.x, c.y, c.w, c.h); ctx.restore();
  ctx.save(); ctx.globalAlpha = fade; put(ctx, form, c.x, c.y, c.w, c.h); ctx.restore();
  // Stamp ink belongs to the card, so it is drawn before the card's picture is copied for a verb.
  for (const s of g.ink) {
    ctx.save(); ctx.translate(c.x + s.x, c.y + s.y); ctx.rotate(s.a); ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#b3261e'; ctx.lineWidth = 3; ctx.strokeRect(-62, -20, 124, 40);
    ctx.fillStyle = '#b3261e'; ctx.font = '800 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('APPROVED', 0, 8); ctx.restore();
  }

  if (g.fold > 0.001) {
    // Fold: the bottom half turns over the middle line. Its front shows the form squashed; past halfway,
    // the back of the paper. Copied pixels, so the form's own hit region stays where it is (it is inert).
    const k = grabCard(ctx, c), mid = c.y + c.h / 2, s = Math.cos(g.fold * Math.PI);
    ctx.fillStyle = '#3a4a3f'; ctx.fillRect(c.x - 2, mid, c.w + 4, c.h / 2 + 2);
    ctx.save(); ctx.translate(0, mid); ctx.scale(1, s);
    if (s > 0) { ctx.drawImage(copy, 0, (c.h / 2) * k, c.w * k, (c.h / 2) * k, c.x, 0, c.w, c.h / 2); ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - s)})`; ctx.fillRect(c.x, 0, c.w, c.h / 2); }
    else { paper(ctx, c.x, 0, c.w, c.h / 2, 0.15 + 0.2 * (1 + s)); ctx.fillStyle = 'rgba(0,0,0,0.06)'; for (let i = 0; i < 6; i++) ctx.fillRect(c.x + 20, 20 + i * 14, c.w - 40, 2); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.moveTo(c.x, mid); ctx.lineTo(c.x + c.w, mid); ctx.stroke();
  }
  if (g.peel > 0.001) {
    // Peel: a fold line across the top-right corner moves in along the diagonal. Past it, the previous
    // version's picture shows, and the peeled flap is the corner reflected over the line, its back showing.
    const d = g.peel * Math.min(c.w, c.h) * 1.1, ox = c.x + c.w, oy = c.y;   // the corner being peeled
    const ux = -Math.SQRT1_2, uy = Math.SQRT1_2;                               // along the diagonal, inwards
    const fx = ox + ux * d, fy = oy + uy * d;                                  // a point on the fold line
    const L = d * 2.2, tx = -uy, ty = ux;                                      // along the fold line
    ctx.save(); ctx.beginPath(); ctx.moveTo(fx + tx * L, fy + ty * L); ctx.lineTo(fx - tx * L, fy - ty * L); ctx.lineTo(ox + 40, oy - 40); ctx.closePath(); ctx.clip();
    paper(ctx, c.x, c.y, c.w, c.h, 0.04);
    const prev = history.at(-2)?.pic;
    if (prev) { try { ctx.drawElementImage(prev, c.x, c.y, c.w, c.h); } catch {} }
    else { ctx.fillStyle = '#8a8070'; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillText('nothing to undo', c.x + c.w - 10, c.y + 22); }
    ctx.restore();
    // The flap: the corner triangle reflected across the fold line.
    ctx.save(); ctx.translate(fx, fy); ctx.transform(1 - 2 * ux * ux, -2 * ux * uy, -2 * ux * uy, 1 - 2 * uy * uy, 0, 0); ctx.translate(-fx, -fy);
    ctx.beginPath(); ctx.moveTo(fx + tx * L, fy + ty * L); ctx.lineTo(fx - tx * L, fy - ty * L); ctx.lineTo(ox + 40, oy - 40); ctx.closePath(); ctx.clip();
    ctx.beginPath(); ctx.rect(c.x, c.y, c.w, c.h); ctx.clip();
    const sh = ctx.createLinearGradient(fx, fy, ox, oy); sh.addColorStop(0, '#d8d0bf'); sh.addColorStop(1, '#f7f2e6');
    ctx.fillStyle = sh; ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.restore();
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 8; ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.moveTo(fx + tx * L, fy + ty * L); ctx.lineTo(fx - tx * L, fy - ty * L); ctx.stroke(); ctx.restore();
  }
  if (g.crumple > 0.001) {
    // Crumple: the card's picture cut into tiles that close in on a point, turn and shrink into a ball as the
    // card is carried towards the bin.
    const k = grabCard(ctx, c), N = 7, at = drag?.verb === 'crumple' ? { x: drag.x, y: drag.y } : { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    ctx.fillStyle = '#3a4a3f'; ctx.fillRect(c.x - 20, c.y - 20, c.w + 40, c.h + 40);
    const e = g.crumple, R = lerp(Math.max(c.w, c.h) / 2, 26, e);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const tw = c.w / N, th = c.h / N, sx = i * tw, sy = j * th;
      const home = { x: c.x + sx + tw / 2, y: c.y + sy + th / 2 };
      const ang = ((i * 7 + j * 13) % 17) / 17 * Math.PI * 2, rr = R * (0.3 + (((i * 5 + j * 3) % 7) / 7) * 0.7);
      const ball = { x: at.x + Math.cos(ang) * rr * 0.6, y: at.y + Math.sin(ang) * rr * 0.6 };
      const x = lerp(home.x, ball.x, e), y = lerp(home.y, ball.y, e), sc = lerp(1, 0.32, e), rot = e * ((i + j) % 2 ? 1.4 : -1.1);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
      ctx.drawImage(copy, sx * k, sy * k, tw * k, th * k, -tw / 2, -th / 2, tw + 0.5, th + 0.5);
      ctx.fillStyle = `rgba(0,0,0,${0.25 * e * (((i + 2 * j) % 3) / 2)})`; ctx.fillRect(-tw / 2, -th / 2, tw, th);
      ctx.restore();
    }
    busy = true;
  }
  // The stamp, on its pad or in the hand.
  ctx.save(); ctx.translate(sp.x, sp.y);
  ctx.fillStyle = '#6b3f22'; ctx.beginPath(); ctx.roundRect(-14, -46, 28, 30, 8); ctx.fill();
  ctx.fillStyle = '#2b2b2b'; ctx.fillRect(-30, -18, 60, 14); ctx.fillStyle = '#b3261e'; ctx.fillRect(-30, -4, 60, 6);
  ctx.fillStyle = '#d6dcd7'; ctx.font = '11px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; if (g.held !== 'stamp') ctx.fillText('STAMP', 0, 20);
  ctx.restore();
  hitOnly(ctx, stampEl, sp.x - 34, sp.y - 50, 68, 76);
  if (!history.length) setTimeout(() => { if (!history.length) remember(); }, 0);
  // A shaded triangle on the corner that peels.
  if (!drag) {
    ctx.beginPath(); ctx.moveTo(c.x + c.w - 22, c.y); ctx.lineTo(c.x + c.w, c.y); ctx.lineTo(c.x + c.w, c.y + 22); ctx.closePath(); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fill();
  }
  if (g.sent && now - g.sent < 900) { const a = 1 - (now - g.sent) / 900; ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`; ctx.fillRect(c.x, c.y, c.w, c.h / 2); busy = true; }
  return busy || !!drag;
});
// #endregion paint

// #region input
// Where a drag starts decides the verb: the tab at the bottom of the form folds, its top-right corner peels,
// the grip along its top carries it (and crumples it near the bin), and the stamp picks up the stamp. Each
// handle is a real element with touch-action: none, so a drag on it doesn't scroll the page while the rest
// of the canvas still does.
const pt = (e) => { const r = desk.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
desk.addEventListener('pointerdown', (e) => {
  const t = e.target;
  const verb = t.closest?.('#pv-stamp') ? 'stamp' : t.closest?.('.pv-corner') ? 'peel' : t.closest?.('.pv-tab') ? 'fold' : t.closest?.('.pv-grip') ? 'crumple' : null;
  if (!verb) return;
  const p = pt(e);
  e.preventDefault(); e.stopPropagation();
  drag = { verb, id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y };
  g.held = verb === 'stamp' ? 'stamp' : null;
  form.inert = true;
  desk.setPointerCapture(e.pointerId);
  stage.request();
}, { capture: true });
desk.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = pt(e), P = places(desk.clientWidth, desk.clientHeight), c = P.card;
  drag.x = p.x; drag.y = p.y;
  if (drag.verb === 'fold') g.fold = clamp((drag.y0 - p.y) / (c.h * 0.75));
  if (drag.verb === 'peel') g.peel = clamp(Math.hypot(p.x - drag.x0, p.y - drag.y0) / (Math.min(c.w, c.h) * 0.9));
  if (drag.verb === 'crumple') { const far = Math.hypot(c.x + c.w / 2 - P.bin.x, c.y + c.h / 2 - P.bin.y); g.crumple = clamp(1 - Math.hypot(p.x - P.bin.x, p.y - P.bin.y) / far + 0.15); }
  stage.request();
});
const end = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  // A touch the browser cancels (a scroll, a system gesture) does no verb: the paper springs back.
  if (e.type === 'pointercancel') { drag = null; form.inert = false; g.held = null; stage.request(); return; }
  const P = places(desk.clientWidth, desk.clientHeight), c = P.card, d = drag; drag = null; form.inert = false; g.held = null;
  if (d.verb === 'fold') { if (g.fold > 0.6) finishFold(); }
  if (d.verb === 'peel') { if (g.peel > 0.55) peelBack(); }
  if (d.verb === 'crumple') { if (Math.hypot(d.x - P.bin.x, d.y - P.bin.y) < P.bin.r + 20) { g.crumple = 0; binIt(); } }
  if (d.verb === 'stamp' && d.x > c.x && d.x < c.x + c.w && d.y > c.y && d.y < c.y + c.h) {
    g.ink.push({ x: d.x - c.x, y: d.y - c.y, a: (Math.random() - 0.5) * 0.3 });
    form.elements.approved.checked = true; remember();
    navigator.vibrate?.(20);
    say.value = 'Stamped: the approved box is ticked.';
  }
  stage.request();
};
desk.addEventListener('pointerup', end);
desk.addEventListener('pointercancel', end);
form.addEventListener('submit', (e) => { e.preventDefault(); finishFold(); });
// Unticking Approved by hand takes the stamp's ink off, so the picture and the box agree.
form.elements.approved.addEventListener('change', (e) => { if (!e.target.checked) { g.ink = []; say.value = 'Approval taken off.'; } stage.request(); });
// #endregion input

if (stage.plain) status.textContent = 'Without the API the form is plain HTML: fill it in and press Send.';
window.__verbs = { g, places, history, form };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<form id="ff" drawable style="width:160px;padding:8px;background:#fff;font:15px system-ui"><input id="fi" name="a" value="first" style="width:140px"></form>';
const tests = [
  { name: 'A picture from captureElementImage() still shows the old value after the field changes', expect: 'pass', why: 'Capture the form with "first", change it to "second", draw the capture and the live form side by side and compare the pixels',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 360, 60), el = f.cv.querySelector('#ff'), i = f.cv.querySelector('#fi');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 0, 0, el.offsetWidth, el.offsetHeight); });
      const pic = f.cv.captureElementImage?.(el);
      if (!pic) throw new Error('No captureElementImage() in this browser.');
      i.value = 'second'; await frame();
      await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(pic, 0, 0, el.offsetWidth, el.offsetHeight); f.ctx.drawElementImage(el, 180, 0, el.offsetWidth, el.offsetHeight); });
      await frame();
      const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height; const g2 = c.getContext('2d', { willReadFrequently: true }); g2.drawImage(f.cv, 0, 0);
      const a = g2.getImageData(0, 0, 176, 60).data, b = g2.getImageData(180, 0, 176, 60).data; let diff = 0;
      for (let j = 0; j < a.length; j += 4) diff += Math.abs(a[j] - b[j]) > 40 ? 1 : 0;
      pic.close?.();
      return need(diff > 40, `${diff} pixels differ between the captured picture and the live form.`);
    } },
  { name: 'An inert form drawn by the canvas takes no press', expect: 'pass', why: 'Set inert on the drawn form during a verb and hit test its field',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 60), el = f.cv.querySelector('#ff'), i = f.cv.querySelector('#fi');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 10, 5, el.offsetWidth, el.offsetHeight); });
      await frame(); el.inert = true; el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 10 + i.offsetLeft + 20, r.top + 5 + i.offsetTop + 8);
      el.inert = false;
      return need(hit !== i, `Hit while inert: ${hit ? '<' + hit.localName + '>' : 'nothing'}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
