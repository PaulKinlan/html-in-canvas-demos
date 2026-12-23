// The camera as the input device. A light switch panel is drawn over the camera's view. Hold up something
// brightly coloured (a pen cap, a sticker on a fingertip) and it becomes a pointer: hold it still over a control
// to press it, or push it towards the camera. The press goes to the element under the pointer through the
// canvas's hit regions and arrives as pointer events and a click, as a tap would.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('cp-desk'), panel = $('cp-panel'), video = $('cp-video'), say = $('cp-say');

// #region sources
// The camera, or a test video made on a canvas with captureStream(): a red dot that moves where it's told,
// for a computer with no camera and for scripted tests. Nothing starts until a button is pressed.
let stream = null, source = 'none';
const test = document.createElement('canvas'); test.width = 320; test.height = 240;
const testDot = { x: 160, y: 120, r: 14, tx: 160, ty: 120, tr: 14 };
function drawTest() {
  const c = test.getContext('2d'), d = testDot;
  d.x = lerp(d.x, d.tx, 0.12); d.y = lerp(d.y, d.ty, 0.12); d.r = lerp(d.r, d.tr, 0.2);
  const g = c.createLinearGradient(0, 0, 320, 240); g.addColorStop(0, '#5b6470'); g.addColorStop(1, '#2f343b');
  c.fillStyle = g; c.fillRect(0, 0, 320, 240);
  c.fillStyle = '#8a7a6a'; c.fillRect(30, 150, 120, 90);                     // a shape in the room
  c.fillStyle = '#e0302a'; c.beginPath(); c.arc(d.x, d.y, d.r, 0, Math.PI * 2); c.fill();
}
// Each start() or stop() takes a new turn number, so a camera that answers after another button was pressed
// is shut straight away instead of being left running.
let turn = 0;
async function start(kind) {
  stop(); const mine = ++turn;
  if (kind === 'camera') {
    let got;
    try { got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false }); }
    catch (e) { if (mine === turn) say.value = `No camera: ${e.name}. Try the test video.`; return; }
    if (mine !== turn) { got.getTracks().forEach((t) => t.stop()); return; }
    stream = got;
  } else { drawTest(); stream = test.captureStream(30); testTimer = setInterval(drawTest, 33); if (tour.on) { tour.i = 0; tour.timer = setTimeout(tourNext, 300); } }
  source = kind; video.srcObject = stream; await video.play().catch(() => {});
  if (mine !== turn) return;
  say.value = kind === 'camera' ? 'Camera on. Hold up something red, or tap the picture on the colour you want to follow.' : 'Test video on: a red dot stands in for your fingertip.';
  $('cp-stop').disabled = false; stage.request();
}
let testTimer = 0;
// The test video's dot visits the panel's controls in turn, resting on each long enough to press it. A stage
// point is turned into a point in the video by undoing the mirror and the crop from the last paint.
const tour = { on: true, i: 0, timer: 0 };
function tourNext() {
  clearTimeout(tour.timer); if (!tour.on || source === 'none' && !stream) return;
  if (view) {
    const stops = [['#cp-lights', 0.5], ['#cp-dim', 0.25], ['button[data-scene="1,35"]', 0.5], ['#cp-dim', 0.8], ['button[data-scene="0,0"]', 0.5], ['button[data-scene="1,100"]', 0.5]];
    const [sel, f] = stops[tour.i++ % stops.length], el = panel.querySelector(sel), P = place(view.w, view.h);
    let X = P.x, Y = P.y; for (let n = el; n && n !== panel; n = n.offsetParent) { X += n.offsetLeft; Y += n.offsetTop; }
    X += el.offsetWidth * f; Y += el.offsetHeight / 2;
    testDot.tx = (view.w - X - view.ox) / view.s; testDot.ty = (Y - view.oy) / view.s;
  }
  tour.timer = setTimeout(tourNext, 3200);
}
let view = null;
function stop() { turn++; clearInterval(testTimer); clearTimeout(tour.timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; source = 'none'; video.srcObject = null; $('cp-stop').disabled = true; pointer.seen = false; }
$('cp-camera').addEventListener('click', () => start('camera'));
$('cp-test').addEventListener('click', () => start('test'));
$('cp-stop').addEventListener('click', () => { stop(); say.value = 'Stopped.'; stage.request(); });
// #endregion sources

// #region tracker
// Each frame the video is copied with drawImage() into an 80 by 60 plain canvas made with willReadFrequently,
// and read there; the drawable canvas is never read. Pixels close to the chosen colour (hue within 18°, enough
// saturation and light) are counted, and their centre is the pointer. The view is mirrored like a mirror, so x
// is turned round.
const small = document.createElement('canvas'); small.width = 80; small.height = 60;
const sctx = small.getContext('2d', { willReadFrequently: true });
let want = { h: 2, s: 0.55, v: 0.4 };
function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx / 255 };
}
function track() {
  sctx.save(); sctx.scale(-1, 1); sctx.drawImage(video, -80, 0, 80, 60); sctx.restore();
  const px = sctx.getImageData(0, 0, 80, 60).data;
  let n = 0, sx = 0, sy = 0;
  for (let i = 0; i < px.length; i += 4) {
    const c = hsv(px[i], px[i + 1], px[i + 2]), dh = Math.min(Math.abs(c.h - want.h), 360 - Math.abs(c.h - want.h));
    if (dh < 18 && c.s > want.s * 0.7 && c.v > want.v * 0.6) { const k = i / 4; n++; sx += k % 80; sy += (k / 80) | 0; }
  }
  return n > 3 ? { x: sx / n / 80, y: sy / n / 60, n } : null;
}
// Tap the picture to follow the colour under your finger instead.
desk.addEventListener('click', (e) => {
  if (source === 'none' || e.target !== desk) return;
  if (!view) return;
  // The picture is cropped to fill the stage, so undo the crop to find the place in the frame.
  const r = desk.getBoundingClientRect(), x = clamp((e.clientX - r.left - view.ox) / (view.vw * view.s), 0, 0.999), y = clamp((e.clientY - r.top - view.oy) / (view.vh * view.s), 0, 0.999);
  sctx.save(); sctx.scale(-1, 1); sctx.drawImage(video, -80, 0, 80, 60); sctx.restore();
  const p = sctx.getImageData(Math.floor(x * 80), Math.floor(y * 60), 1, 1).data, c = hsv(p[0], p[1], p[2]);
  if (c.s < 0.25) { say.value = 'That colour is too grey to follow. Pick something bright.'; return; }
  want = c; say.value = `Following hue ${Math.round(c.h)}°.`;
});
// #endregion tracker

// #region press
// The pointer presses by dwelling (still for 0.9 s within 14 px) or by a push (the patch grows by half in under
// 0.3 s, as when a fingertip moves towards the lens). The press finds the element under the pointer with
// elementFromPoint(), which goes through the canvas's hit regions, and sends it what a tap sends.
const pointer = { x: 0, y: 0, seen: false, since: 0, ax: 0, ay: 0, sizes: [], cool: 0 };
const ripples = [];
function press(cx, cy) {
  const r = desk.getBoundingClientRect(), X = r.left + cx, Y = r.top + cy, el = document.elementFromPoint(X, Y);
  ripples.push({ x: cx, y: cy, t: performance.now() });
  if (!el || !panel.contains(el)) { say.value = 'Pressed, but not on a control.'; return; }
  const opts = { bubbles: true, cancelable: true, composed: true, clientX: X, clientY: Y, pointerType: 'pen', isPrimary: true, pointerId: 77 };
  el.dispatchEvent(new PointerEvent('pointerdown', opts)); el.dispatchEvent(new PointerEvent('pointerup', opts));
  if (el.type === 'range') {
    // A range has no click action, so the press sets it from where along it the pointer is.
    let x = 0, e = el; while (e && e !== panel) { x += e.offsetLeft; e = e.offsetParent; }
    const P = place(desk.clientWidth, desk.clientHeight), f = clamp((cx - P.x - x) / el.offsetWidth);
    el.value = Math.round(+el.min + f * (el.max - el.min)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  } else el.click();
  say.value = `Pressed ${describe(el)} from the camera.`;
}
const describe = (el) => el.getAttribute('aria-label') || el.labels?.[0]?.textContent.trim() || el.textContent.trim() || el.name;
// #endregion press

// #region paint
function place(w, h) { const pw = panel.offsetWidth, ph = panel.offsetHeight; return { x: Math.round((w - pw) / 2), y: Math.round(h - ph - 16) }; }
const stage = mount(desk, (ctx, w, h, now) => {
  const live = source !== 'none' && video.readyState >= 2;
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, w, h);
  if (live) {
    // The view, mirrored and cropped to fill the stage.
    const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(w / vw, h / vh);
    ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1); ctx.drawImage(video, (w - vw * s) / 2, (h - vh * s) / 2, vw * s, vh * s); ctx.restore();
    const vs = { s, ox: (w - vw * s) / 2, oy: (h - vh * s) / 2, vw, vh, w, h }; view = vs;
    const t = track();
    if (t) {
      const x = vs.ox + t.x * vw * s, y = vs.oy + t.y * vh * s;
      if (!pointer.seen) { pointer.x = x; pointer.y = y; pointer.ax = x; pointer.ay = y; pointer.since = now; }
      pointer.x = lerp(pointer.x, x, 0.5); pointer.y = lerp(pointer.y, y, 0.5); pointer.seen = true;
      if (Math.hypot(pointer.x - pointer.ax, pointer.y - pointer.ay) > 14) { pointer.ax = pointer.x; pointer.ay = pointer.y; pointer.since = now; pointer.done = false; }
      pointer.sizes.push([now, t.n]); while (pointer.sizes.length && now - pointer.sizes[0][0] > 300) pointer.sizes.shift();
      const grew = pointer.sizes.length > 3 && t.n > pointer.sizes[0][1] * 1.5;
      // A pointer held on one spot presses once; it has to move off before it can dwell again.
      if (now > pointer.cool && ((!pointer.done && now - pointer.since > 900) || grew)) { press(pointer.x, pointer.y); pointer.cool = now + 900; pointer.done = true; }
    } else pointer.seen = false;
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '14px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Start the camera or the test video.', w / 2, 40); ctx.textAlign = 'start';
  }
  // The panel, a little see-through over the view, and live under a finger as well.
  const P = place(w, h);
  ctx.save(); ctx.globalAlpha = live ? 0.88 : 1; ctx.fillStyle = '#f4f1ea'; ctx.beginPath(); ctx.roundRect(P.x, P.y, panel.offsetWidth, panel.offsetHeight, 14); ctx.fill();
  put(ctx, panel, P.x, P.y, panel.offsetWidth, panel.offsetHeight); ctx.restore();
  // The lights the panel controls tint the whole view.
  if ($('cp-lights').checked) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = `rgba(255,200,90,${(+$('cp-dim').value / 100 * 0.6).toFixed(2)})`; ctx.fillRect(0, 0, w, h); ctx.restore(); }
  // The pointer, with a ring that fills while it dwells.
  if (live && pointer.seen) {
    const k = pointer.done ? 0 : clamp((now - pointer.since) / 900);
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#22c55e'; ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 14, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pointer.x, pointer.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  for (const r of ripples) { const t = (now - r.t) / 500; if (t < 1) { ctx.strokeStyle = `rgba(34,197,94,${1 - t})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, 14 + t * 30, 0, Math.PI * 2); ctx.stroke(); } }
  while (ripples.length && now - ripples[0].t > 500) ripples.shift();
  return live || ripples.length > 0;
});
// #endregion paint

// #region panel
// Ordinary controls. They log every pointer event, so a press from the camera and a tap can be compared.
const seen = $('cp-events');
for (const t of ['pointerdown', 'pointerup', 'click']) panel.addEventListener(t, (e) => {
  seen.textContent = `${t} on ${e.target.localName}${e.target.type ? `[${e.target.type}]` : ''} pointerType=${e.pointerType ?? '-'} isTrusted=${e.isTrusted}\n` + seen.textContent.split('\n').slice(0, 5).join('\n');
});
panel.addEventListener('change', () => stage.request());
panel.addEventListener('input', () => stage.request());
for (const b of panel.querySelectorAll('[data-scene]')) b.addEventListener('click', () => {
  const [on, dim] = b.dataset.scene.split(','); $('cp-lights').checked = on === '1'; $('cp-dim').value = dim; say.value = `Scene: ${b.textContent}.`; stage.request();
});
// #endregion panel

if (stage.plain) $('cp-status').textContent = 'Without the API the panel is plain HTML under the video.';
window.__cam = { start, stop, testDot, tour, pointer, get source() { return source; }, place, panel };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const tests = [
  { name: 'A press found with elementFromPoint() through a drawn panel reaches the control as pointer events and a click', expect: 'pass', why: 'Draw a panel with a checkbox, find the checkbox at its drawn place, dispatch pointerdown, pointerup and click()',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div id="fp" drawable style="width:180px;padding:12px;background:#fff"><label><input id="fx" type="checkbox"> Lights</label></div>', 220, 70);
      const el = f.cv.querySelector('#fp'), box = f.cv.querySelector('#fx'), got = [];
      for (const t of ['pointerdown', 'pointerup', 'click']) box.addEventListener(t, () => got.push(t));
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 20, 10, el.offsetWidth, el.offsetHeight); });
      await frame(); el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), X = r.left + 20 + box.offsetLeft + 8, Y = r.top + 10 + box.offsetTop + 8, hit = document.elementFromPoint(X, Y);
      if (hit !== box) throw new Error(`elementFromPoint found ${hit?.id || hit?.localName}.`);
      hit.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: X, clientY: Y })); hit.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: X, clientY: Y })); hit.click();
      return need(box.checked && got.join() === 'pointerdown,pointerup,click', `Events: ${got.join(', ')}; checked ${box.checked}.`);
    } },
  { name: 'A canvas stream played in a video can be tracked from a small willReadFrequently copy', expect: 'pass', why: 'Draw a red dot at 3/4 across a canvas, play its captureStream() in a video, copy it into 80 by 60 and find the red centre',
    run: async () => {
      const c = document.createElement('canvas'); c.width = 160; c.height = 120; const g = c.getContext('2d');
      const paint = () => { g.fillStyle = '#444'; g.fillRect(0, 0, 160, 120); g.fillStyle = '#e0302a'; g.beginPath(); g.arc(120, 40, 10, 0, 7); g.fill(); };
      paint(); const v = document.createElement('video'); v.muted = true; v.srcObject = c.captureStream(10); await v.play();
      for (let i = 0; i < 20 && v.readyState < 2; i++) { paint(); await new Promise((r) => setTimeout(r, 50)); }
      const s = document.createElement('canvas'); s.width = 80; s.height = 60; const sc = s.getContext('2d', { willReadFrequently: true }); sc.drawImage(v, 0, 0, 80, 60);
      const d = sc.getImageData(0, 0, 80, 60).data; let n = 0, sx = 0, sy = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90) { n++; sx += (i / 4) % 80; sy += ((i / 4) / 80) | 0; }
      v.srcObject.getTracks().forEach((t) => t.stop());
      return need(n > 5 && Math.abs(sx / n - 60) < 3 && Math.abs(sy / n - 20) < 3, n ? `Found ${n} red pixels centred at ${(sx / n).toFixed(1)}, ${(sy / n).toFixed(1)} (expected 60, 20).` : 'No red pixels in the copy.');
    } },
];
runTests($('tests'), supported ? tests : []);
