// A conference pass whose word you type shows video through its letters. The pass and the word are HTML
// drawn by a 2D canvas. The word is an input. Inside its box the canvas draws a video frame, then draws the
// input over it with 'destination-in', so only the letters keep the video. The pass goes behind that with
// 'destination-over'. The whole pass tilts towards the pointer.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), pass = $('pass'), word = $('word'), fill = $('fill'), video = $('clip'), say = $('say'), status = $('status');

// #region fills
// What goes inside the letters: the video, or a gradient that moves, drawn by the canvas.
function drawFill(ctx, x, y, w, h, now) {
  if (fill.value === 'video' && video.readyState >= 2) {
    const vw = video.videoWidth, vh = video.videoHeight, sc = Math.max(w / vw, h / vh);
    ctx.drawImage(video, x + (w - vw * sc) / 2, y + (h - vh * sc) / 2, vw * sc, vh * sc);
    return;
  }
  const t = now / 1000, g = ctx.createLinearGradient(x, y, x + w, y + h);
  const hue = fill.value === 'sunset' ? 10 : 200;
  for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, `hsl(${hue + Math.sin(t + i) * 40 + i * 25} 90% ${50 + Math.sin(t * 1.3 + i * 2) * 15}%)`);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}
// #endregion fills

// #region paint
// The tilt is a 2D stand-in for 3D: a small rotation and a shear towards the pointer, eased.
const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
const stage = mount(bench, (ctx, w, h, now) => {
  tilt.x = lerp(tilt.x, tilt.tx, 0.12); tilt.y = lerp(tilt.y, tilt.ty, 0.12);
  const pw = pass.offsetWidth, ph = pass.offsetHeight, px = (w - pw) / 2, py = (h - ph) / 2 + 10;
  const wx = px + word.offsetLeft, wy = py + word.offsetTop, ww = word.offsetWidth, wh = word.offsetHeight;
  const m = new DOMMatrix().translate(w / 2, h / 2).rotate(tilt.x * 4).skewY(tilt.x * -3).skewX(tilt.y * 3).translate(-w / 2, -h / 2);
  ctx.setTransform(ctx.getTransform().multiply(m));
  // 1. The letters: fill inside the word's box, then keep it only where the input paints its text.
  ctx.save(); ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
  drawFill(ctx, wx, wy, ww, wh, now);
  ctx.globalCompositeOperation = 'destination-in';
  put(ctx, word, wx, wy, ww, wh);
  ctx.restore();
  // 2. The pass behind the letters, with a shadow.
  ctx.save(); ctx.globalCompositeOperation = 'destination-over';
  put(ctx, pass, px, py, pw, ph);
  ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14 + tilt.y * 6;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 18); ctx.fill();
  ctx.restore();
  // 3. A sheen that follows the tilt, over everything on the pass.
  ctx.save(); ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 18); ctx.clip();
  const sx = px + pw * (0.5 + tilt.x * 0.6), g = ctx.createLinearGradient(sx - 120, py, sx + 120, py + ph);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${0.12 + Math.abs(tilt.x) * 0.2})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph); ctx.restore();
  // 4. The lanyard and the room behind it.
  ctx.save(); ctx.globalCompositeOperation = 'destination-over';
  ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(w / 2 - 40, -10); ctx.lineTo(w / 2, py + 14); ctx.lineTo(w / 2 + 40, -10); ctx.stroke();
  ctx.fillStyle = '#e4e2dd'; ctx.fillRect(-w, -h, w * 3, h * 3);
  ctx.restore();
  const moving = Math.abs(tilt.x - tilt.tx) + Math.abs(tilt.y - tilt.ty) > 0.002;
  // The video asks for a paint on each of its own frames (below), so the canvas doesn't redraw at 60 Hz for a
  // 30 Hz clip. The gradients move every frame.
  return moving || (fill.value !== 'video' && !reducedMotion());
});
// #endregion paint

// #region input
bench.addEventListener('pointermove', (e) => {
  const r = bench.getBoundingClientRect();
  tilt.tx = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1); tilt.ty = clamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1);
  stage.request();
});
bench.addEventListener('pointerleave', () => { tilt.tx = tilt.ty = 0; stage.request(); });
word.addEventListener('input', () => { if (!word.value.trim()) say.value = 'An empty word shows nothing through.'; stage.request(); });
word.addEventListener('change', () => { say.value = `The pass now says ${word.value}.`; });
fill.addEventListener('change', () => {
  if (fill.value === 'video') video.play().catch(() => { say.value = 'The video would not start here.'; }); else video.pause();
  stage.request();
});
// Start the video when the pass comes near the screen, and stop it when it leaves.
new IntersectionObserver(([e]) => {
  if (e.isIntersecting && fill.value === 'video') video.play().catch(() => {}); else video.pause();
  stage.request();
}, { rootMargin: '200px' }).observe(bench);
video.addEventListener('playing', () => stage.request());
const onFrame = () => { if (fill.value === 'video') stage.request(); video.requestVideoFrameCallback?.(onFrame); };
video.requestVideoFrameCallback?.(onFrame);
// #endregion input

if (stage.plain) status.textContent = 'Without the API the pass and the word are plain HTML, and the word is plain text in an input.';

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const FIX = '<input id="fw" drawable value="II" style="all:revert;box-sizing:border-box;width:200px;height:100px;padding:0;border:0;background:transparent;color:#000;font:900 100px/100px system-ui;letter-spacing:40px">';
const tests = [
  { name: 'An input drawn with destination-in keeps the fill only in its letters', expect: 'pass', why: 'Fill a box green, draw an input reading "II" over it with destination-in, and read one pixel in a letter and one between them',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 120), i = f.cv.querySelector('#fw');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.fillStyle = '#00c000'; f.ctx.fillRect(0, 0, 200, 100); f.ctx.globalCompositeOperation = 'destination-in'; f.ctx.drawElementImage(i, 0, 0, 200, 100); });
      await frame();
      // Find the first letter's stem from the input's own text metrics: measure "I" in the same font.
      const m = document.createElement('canvas').getContext('2d'); m.font = '900 100px system-ui'; const stem = m.measureText('I').width / 2;
      const k = f.cv.width / 220, c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const on = g.getImageData(Math.round(stem * k), Math.round(50 * k), 1, 1).data, off = g.getImageData(Math.round((stem * 2 + 20) * k), Math.round(50 * k), 1, 1).data;
      return need(on[1] > 150 && on[3] > 200 && off[3] < 20, `In the letter: rgba(${on.join(', ')}). Between letters: alpha ${off[3]}.`);
    } },
  { name: 'The input drawn with destination-in still takes the tap', expect: 'pass', why: 'Same draw, then hit test the middle of the input',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 120), i = f.cv.querySelector('#fw');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.fillRect(0, 0, 200, 100); f.ctx.globalCompositeOperation = 'destination-in'; f.ctx.drawElementImage(i, 10, 10, 200, 100); });
      await frame(); i.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 110, r.top + 60);
      return need(hit === i, `Hit in the middle of the word: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
