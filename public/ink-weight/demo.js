// Ink has weight. An open book of two editable pages balances on a point. Where it tips depends on where its
// ink is: the canvas reads the pages' own pictures, so headings, bold type and pictures weigh more than thin
// text, and an empty page weighs nothing. Type on one side and the book leans that way.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('iw-stage'), left = $('iw-left'), right = $('iw-right'), say = $('iw-say'), status = $('iw-status');
const pages = [left, right];

// #region weigh
// Weighing: in the next paint after an edit, both pages are drawn small at the canvas's corner, copied with
// drawImage() into a plain canvas kept for reading, and painted over before the frame is shown. Each pixel
// weighs its alpha times its darkness. The result is a profile of ink across the open book.
const SMALL = 0.5, probe = document.createElement('canvas'), pctx = probe.getContext('2d', { willReadFrequently: true });
let weighNext = true, profile = null, inkL = 0, inkR = 0, boxL = 0, boxR = 0;
function weigh(ctx, dpr) {
  const pw = left.offsetWidth, ph = left.offsetHeight;
  ctx.save(); ctx.scale(SMALL, SMALL);
  put(ctx, left, 0, 0, pw, ph); put(ctx, right, pw, 0, pw, ph);
  ctx.restore();
  const W = Math.ceil(pw * 2 * SMALL * dpr), H = Math.ceil(ph * SMALL * dpr);
  if (probe.width !== W || probe.height !== H) { probe.width = W; probe.height = H; }
  pctx.clearRect(0, 0, W, H); pctx.drawImage(ctx.canvas, 0, 0, W, H, 0, 0, W, H);
  const d = pctx.getImageData(0, 0, W, H).data, cols = new Float32Array(W);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255, lum = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
    cols[(i / 4) % W] += a * (1 - lum);
  }
  profile = cols;
  inkL = cols.slice(0, W / 2).reduce((s, v) => s + v, 0); inkR = cols.slice(W / 2).reduce((s, v) => s + v, 0);
  // For comparison, the weight by text boxes alone: the area of every line box of text on each page.
  [boxL, boxR] = pages.map((p) => { let a = 0; const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const r = document.createRange(); r.selectNodeContents(n); for (const b of r.getClientRects()) a += b.width * b.height; } return a; });
  ctx.clearRect(0, 0, W / dpr, H / dpr);
}
// #endregion weigh

// #region balance
// The open book is a beam on a point at its spine. The ink's centre, measured from the spine as a fraction of
// a page's width, sets how far it leans, and a damped spring carries it there.
let angle = 0, vel = 0, tiltG = 0;
function lean() {
  if (!profile) return 0;
  const n = profile.length; let m = 0, t = 0;
  for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * 2 - 1; m += profile[i]; t += profile[i] * x; }
  const most = maxLean();
  return m ? clamp(Math.atan((t / m) * 2.4), -most, most) : 0;
}
// On a phone the book is nearly as wide as the canvas, so with one page empty a fixed limit put the other
// page's outer corner off the edge. The book is drawn smaller where it has to be, so that it can lean at least
// 0.22 radians (about 13°) and stay on the canvas, and the lean is capped at what fits.
function bookScale() {
  const w = stageEl.clientWidth, h = stageEl.clientHeight, W = left.offsetWidth + 14, H = left.offsetHeight + 16, py = h - 120, a = 0.22;
  return Math.min(1, (w / 2 - 6) / (W * Math.cos(a) + H * Math.sin(a)), (py - 6) / (W * Math.sin(a) + H * Math.cos(a)));
}
function maxLean() {
  const w = stageEl.clientWidth, h = stageEl.clientHeight, k = bookScale(), W = (left.offsetWidth + 14) * k, H = (left.offsetHeight + 16) * k, py = h - 120;
  for (let a = 0.32; a > 0; a -= 0.005) if (W * Math.cos(a) + H * Math.sin(a) <= w / 2 - 6 && W * Math.sin(a) + H * Math.cos(a) <= py - 6) return a;
  return 0;
}
// #endregion balance

// #region paint
const stage = mount(stageEl, (ctx, w, h, now) => {
  const dpr = ctx.getTransform().a;
  if (weighNext) { weighNext = false; weigh(ctx, dpr); report(); }
  // The book stays level with the real ground when the phone's tilt is used: subtract the phone's roll.
  const most = maxLean(), target = clamp(lean() - tiltG, -most, most);
  if (reducedMotion()) { angle = target; vel = 0; } else { vel = (vel + (target - angle) * 0.035) * 0.9; angle += vel; }
  const moving = Math.abs(target - angle) > 0.0008 || Math.abs(vel) > 0.0008;

  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2b3440'); g.addColorStop(1, '#151a21');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const pw = left.offsetWidth, ph = left.offsetHeight, px = w / 2, py = h - 120;
  // Table and the point it balances on.
  ctx.fillStyle = '#3d2c20'; ctx.fillRect(0, py + 58, w, h - py - 58);
  ctx.fillStyle = '#c9a227'; ctx.beginPath(); ctx.moveTo(px, py + 4); ctx.lineTo(px - 30, py + 58); ctx.lineTo(px + 30, py + 58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(px, py + 62, 110 + Math.abs(angle) * 60, 6, 0, 0, Math.PI * 2); ctx.fill();

  const bs = bookScale();
  ctx.save(); ctx.translate(px, py); ctx.rotate(angle); ctx.scale(bs, bs);
  // Cover, page block and the paper of each page, darker towards the spine.
  ctx.fillStyle = '#5a1f1b'; ctx.beginPath(); ctx.roundRect(-pw - 14, -ph - 16, pw * 2 + 28, ph + 24, 8); ctx.fill();
  ctx.fillStyle = '#e8dfca'; ctx.fillRect(-pw - 6, -ph - 8, pw * 2 + 12, ph + 10);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -pw - 2 : 2, gr = ctx.createLinearGradient(0, 0, s * pw, 0);
    gr.addColorStop(0, '#d9ccb0'); gr.addColorStop(0.08, '#f8f2e4'); gr.addColorStop(1, '#fbf7ee');
    ctx.fillStyle = gr; ctx.fillRect(x0, -ph - 4, pw, ph + 2);
  }
  put(ctx, left, -pw - 2, -ph - 2, pw, ph);
  put(ctx, right, 2, -ph - 2, pw, ph);
  // Where the ink is: a profile along the bottom edge, and a plumb line from the ink's centre.
  if (profile) {
    const n = profile.length, top = Math.max(...profile) || 1;
    ctx.fillStyle = 'rgba(217,72,43,0.55)';
    for (let i = 0; i < n; i++) { const x = -pw - 2 + (i / n) * (pw * 2 + 4), v = (profile[i] / top) * 14; ctx.fillRect(x, 3, (pw * 2 + 4) / n + 0.5, v); }
    let m = 0, t = 0; for (let i = 0; i < n; i++) { m += profile[i]; t += profile[i] * ((i + 0.5) / n * 2 - 1); }
    const cx = m ? (t / m) * pw : 0;
    ctx.restore(); ctx.save();
    const c = new DOMMatrix().translate(px, py).rotate((angle * 180) / Math.PI).scale(bs).transformPoint(new DOMPoint(cx, -ph / 2));
    ctx.strokeStyle = '#ff6b4a'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x, py + 50); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ff6b4a'; ctx.beginPath(); ctx.arc(c.x, c.y, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  return moving || tiltOn;
});
// #endregion paint

// #region input
// Any edit asks for a fresh weighing, at most every 150 ms while typing.
let wait = 0;
const reweigh = () => { clearTimeout(wait); wait = setTimeout(() => { weighNext = true; stage.request(); }, 150); };
for (const p of pages) p.addEventListener('input', reweigh);
function report() {
  const pl = inkL + inkR ? Math.round((inkL / (inkL + inkR)) * 100) : 50, bl = boxL + boxR ? Math.round((boxL / (boxL + boxR)) * 100) : 50;
  say.value = `By ink: left ${pl}%, right ${100 - pl}%. By text boxes: left ${bl}%, right ${100 - bl}%.`;
}
// Add a paragraph to one side, or clear it.
for (const b of document.querySelectorAll('[data-add]')) b.addEventListener('click', () => {
  const p = b.dataset.add === 'l' ? left : right, para = document.createElement('p');
  para.textContent = 'The tide came in over the sand flats faster than anyone on the beach expected, and the dogs were the first to notice.';
  p.append(para); reweigh();
});
for (const b of document.querySelectorAll('[data-bold]')) b.addEventListener('click', () => {
  const p = b.dataset.bold === 'l' ? left : right;
  p.classList.toggle('iw-heavy'); reweigh();
});
// Tilt: with the phone's sensors on, its roll is taken off the book's lean (so it stays level with the
// ground) and tipping the phone forward or back scrolls both pages.
let tiltOn = false, rest = null;
$('iw-tilt').addEventListener('click', async () => {
  if (!tiltOn && typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission().catch(() => {});
  tiltOn = !tiltOn; rest = null; tiltG = 0; gotTilt = false;
  $('iw-tilt').setAttribute('aria-pressed', tiltOn);
  if (tiltOn) setTimeout(() => { if (!gotTilt) say.value = 'No tilt readings came from this device.'; }, 1500);
  stage.request();
});
let gotTilt = false;
addEventListener('deviceorientation', (e) => {
  if (!tiltOn || e.gamma == null) return;
  if (!gotTilt) { gotTilt = true; say.value = 'Tilt readings are coming in: roll the phone and the book stays level with the ground.'; }
  rest ??= e.beta;
  tiltG = clamp((e.gamma * Math.PI) / 180, -0.6, 0.6);
  const dy = clamp(e.beta - rest, -30, 30);
  if (Math.abs(dy) > 4) for (const p of pages) p.scrollTop += dy * 0.25;
  stage.request();
});
for (const p of pages) p.addEventListener('scroll', reweigh, { passive: true });
// #endregion input

if (stage.plain) status.textContent = 'Without the API the two pages are shown as plain HTML and nothing is weighed.';
window.__ink = { get angle() { return angle; }, get target() { return lean(); }, get split() { return [inkL, inkR, boxL, boxR]; }, reweigh };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
// Ink in the drawn picture of each of two elements, read from a drawImage() copy.
async function inkOf(html, a, b) {
  const f = fixtureCanvas(testStage(), html, 260, 80), A = f.cv.querySelector(a), B = f.cv.querySelector(b);
  await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(A, 0, 0, A.offsetWidth, A.offsetHeight); f.ctx.drawElementImage(B, 130, 0, B.offsetWidth, B.offsetHeight); });
  await frame();
  const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
  const sum = (x0, x1) => { const d = g.getImageData(x0, 0, x1 - x0, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i + 3] / 255) * (1 - (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255); return s; };
  return [sum(0, c.width / 2), sum(c.width / 2, c.width), A, B];
}
const tests = [
  { name: 'The same word in bold has more ink in its picture than in normal weight', expect: 'pass', why: 'Draw "Harbour" at 400 and at 800, read both through a drawImage() copy, compare ink and Range box areas',
    run: async () => {
      const [a, b, A, B] = await inkOf('<p id="fa" drawable style="margin:0;font:400 20px Georgia">Harbour</p><p id="fb" drawable style="margin:0;font:800 20px Georgia">Harbour</p>', '#fa', '#fb');
      const box = (el) => { const r = document.createRange(); r.selectNodeContents(el); const q = r.getBoundingClientRect(); return q.width * q.height; };
      return need(b > a * 1.25, `Ink: normal ${a.toFixed(0)}, bold ${b.toFixed(0)} (${(b / a).toFixed(2)} times). Box area: ${box(A).toFixed(0)} and ${box(B).toFixed(0)} px².`);
    } },
  { name: 'An empty contenteditable page has no ink and a full one has some', expect: 'pass', why: 'Draw an empty and a filled page and read both',
    run: async () => {
      const [a, b] = await inkOf('<div id="fa" contenteditable drawable style="width:110px;height:60px;font:12px Georgia"></div><div id="fb" contenteditable drawable style="width:110px;height:60px;font:12px Georgia">Some words on a page of the book.</div>', '#fa', '#fb');
      return need(a < 1 && b > 20, `Empty page: ${a.toFixed(1)}. Filled page: ${b.toFixed(1)}.`);
    } },
  { name: 'A page drawn leaning on the point still takes a tap where it is drawn', expect: 'pass', why: 'Draw a contenteditable page turned 20° and hit test its middle',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div id="fp" contenteditable drawable style="width:120px;height:60px;font:12px Georgia;background:#fff">Tap me</div>', 220, 160), p = f.cv.querySelector('#fp');
      const m = new DOMMatrix().translate(110, 120).rotate(-20).translate(-120, -60);
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(p, 0, 0, 120, 60); });
      await frame(); p.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), q = m.transformPoint(new DOMPoint(60, 30)), hit = document.elementFromPoint(r.left + q.x, r.top + q.y);
      return need(hit === p, `Hit: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
