// A stereo reel viewer. Seven scenes made of HTML layers at different depths. Each layer is drawn once for each eye,
// shifted by its depth, and its one hit box goes to whichever eye's picture you're pointing at.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, park, fixtureCanvas, reducedMotion, smooth } from '/lib/stage-2d.js';
import { geometryUnit } from '/lib/surface.js';
import { need, frame as tick } from '/lib/check-kit.js';
import { SCENES } from './scenes.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('viewer'), lever = $('lever'), caption = $('caption');
const LW = 360, LH = 320, SEE = 300;             // a layer's box, and how much of it the window shows

// #region scenes
const views = SCENES.map(({ title, layers }, i) => {
  const s = document.createElement('section'); s.hidden = i > 0; s.setAttribute('aria-label', title);
  const list = layers.map(([z, html]) => { const el = document.createElement('div'); el.className = 'layer'; el.setAttribute('drawable', ''); el.innerHTML = html; s.append(el); return { el, z }; });
  canvas.insertBefore(s, caption);
  return { s, title, list };
});
let at = 0;
const showing = () => views[at];
function label() { caption.innerHTML = `${showing().title}<small>View ${at + 1} of 7</small>`; }
label();
// #endregion scenes

// #region eyes
let mode = 'rock', swap = false, eye = 0, eyeGoal = null, rest = 0, side = 1, change = null;
const depth = () => $('depth').value / 100 * 11;
/** How far a layer moves for an eye (-1 left, 1 right), in the layer's own pixels. Far layers go the eye's way. */
const shift = (z, e) => -z * e * depth() * 0.5;
let missed = false;
const draw = (ctx, el, x = 0, y = 0) => { try { ctx.drawElementImage(el, x, y, el.offsetWidth, el.offsetHeight); } catch { missed = true; } };
/** Draw the scene for one eye in a window at x, y, size across. */
function look(ctx, [x, y, size], e, slide = 0) {
  const k = size / SEE;
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, size * 0.07); ctx.clip();
  ctx.fillStyle = '#0a0705'; ctx.fillRect(x, y, size, size);
  ctx.translate(x + slide * size * 1.1, y); ctx.scale(k, k); ctx.translate((SEE - LW) / 2, (SEE - LH) / 2);
  for (const { el, z } of showing().list) draw(ctx, el, shift(z, e), 0);
  ctx.restore();
  // The rounded edge of the film, darker at the corners.
  const g = ctx.createRadialGradient(x + size / 2, y + size / 2, size * 0.42, x + size / 2, y + size / 2, size * 0.74); g.addColorStop(0, 'rgba(20,8,0,0)'); g.addColorStop(1, 'rgba(20,8,0,0.55)'); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, size, size, size * 0.07); ctx.fill();
}
/** Mix two eyes for red and cyan glasses: the left eye's red, and the right eye's green and blue. */
let other = null;
function glasses(ctx, box, slide) {
  const dpr = canvas.width / canvas.clientWidth, [x, y, size] = box, px = [x, y, size, size].map((v) => Math.round(v * dpr));
  other ??= document.createElement('canvas'); if (other.width !== px[2]) other.width = other.height = px[2];
  const tint = (g, colour) => { g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = colour; g.fillRect(x, y, size, size); g.restore(); };
  look(ctx, box, swap ? -1 : 1, slide); tint(ctx, '#00ffff');
  other.getContext('2d').drawImage(canvas, ...px, 0, 0, px[2], px[2]);
  look(ctx, box, swap ? 1 : -1, slide); tint(ctx, '#ff0000');
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, size * 0.07); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(other, x, y, size, size); ctx.restore();
}
// #endregion eyes

// #region press
let boxes = [];                                  // the windows: one, or one for each eye
/** Put every layer's hit box where one eye sees it. The glasses mix two pictures, so there it's half way between. */
function aim(i) {
  const box = boxes[i]; if (!box) return;
  const [x, y, size] = box, k = size / SEE, unit = geometryUnit(canvas, showing().list[0].el, LW), e = mode === 'pair' ? (i ? 1 : -1) * (swap ? -1 : 1) : 0;
  for (const { el, z } of showing().list) canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(unit).translate(x, y).scale(k).translate((SEE - LW) / 2 + shift(z, e), (SEE - LH) / 2) });
  canvas.toggleAttribute('data-aim');            // the browser forgets what it last found under the pointer
}
const inside = (e) => { const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; return boxes.findIndex(([bx, by, s]) => x > bx && x < bx + s && y > by && y < by + s); };
function follow(e) { const i = inside(e); if (mode === 'pair' && i >= 0 && i !== side) { side = i; aim(i); stage.request(); } }
for (const t of ['pointermove', 'pointerdown']) canvas.addEventListener(t, follow, true);
// #endregion press

// #region viewer
let reel = 0, pull = 0, last = 0, clock = 0;
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; missed = false;
  const full = document.fullscreenElement === canvas;
  // The change: the old view slides out, the reel turns, and the new one slides in.
  let slide = 0;
  if (change) { change.t += dt / (reducedMotion() ? 0.01 : 0.42); if (change.t >= 0.5 && !change.done) { change.done = true; swapView(change.to); missed = true; } const t = Math.min(1, change.t); slide = t < 0.5 ? -smooth(t * 2) : 1 - smooth(t * 2 - 1); reel = change.from + smooth(t); pull = Math.sin(t * Math.PI); if (change.t >= 1) { change = null; pull = 0; reel = change?.from ?? Math.round(reel); } }
  // Rocking: the eye swings from side to side until you take hold of it, and again a while after you let go.
  if (mode === 'rock') { rest = Math.max(0, rest - dt); if (eyeGoal !== null) eye += (eyeGoal - eye) * Math.min(1, dt * 12); else if (!rest && !reducedMotion()) { clock += dt; eye += (Math.sin(clock * 2.6) - eye) * Math.min(1, dt * 6); } }
  layout(W, H, full);
  if (!full) body(ctx, W, H);
  if (mode === 'rock') look(ctx, boxes[0], eye, slide);
  else if (mode === 'glasses') glasses(ctx, boxes[0], slide);
  // The eye you're pointing at is drawn last, so the hit boxes end up in its picture.
  else for (const i of [1 - side, side]) look(ctx, boxes[i], (i ? 1 : -1) * (swap ? -1 : 1), slide);
  if (mode === 'glasses') aim(0); else if (missed || change || mode === 'rock') canvas.toggleAttribute('data-aim');
  if (full) { park(canvas, lever); park(canvas, caption); } else {
    ctx.save(); ctx.translate(W / 2 - Math.min(W / 2, 200) + 22, H - 88 - trim(W)); draw(ctx, caption); ctx.restore();
    ctx.save(); ctx.translate(W / 2 + Math.min(W / 2, 200) - 10, H - 60 + pull * 12 - trim(W)); ctx.rotate(-pull * 0.12); draw(ctx, lever, -150, -28); ctx.restore();
  }
  return !!change || missed || (mode === 'rock' && (eyeGoal !== null || rest > 0 || !reducedMotion()));
});
/** The body is shorter with two small windows in it. */
const trim = (W) => mode === 'pair' ? Math.max(0, (324 - Math.min((W - 44) / 2, 270)) / 2 - 12) : 0;
function layout(W, H, full) {
  if (mode === 'pair') { const s = full ? Math.min(W / 2 - 10, H - 20) : Math.min((W - 44) / 2, 270), gap = full ? 10 : 8, y = full ? (H - s) / 2 : 130 + (320 - s) / 2; boxes = [[W / 2 - gap / 2 - s, y, s], [W / 2 + gap / 2, y, s]]; }
  else { const s = full ? Math.min(W, H) - 20 : Math.min(W - 52, 324); boxes = [[W / 2 - s / 2, full ? (H - s) / 2 : 126, s]]; }
}
function body(ctx, W, H) {
  const half = mode === 'pair' ? Math.min(W / 2 - 4, 300) : Math.min(W / 2 - 4, 196), cx = W / 2;
  const cut = trim(W); ctx.save(); ctx.translate(0, cut); H -= cut * 2;
  // The reel, standing up out of the slot. Fourteen little windows, seven for each eye.
  const R = 150, ry = 164; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, 104); ctx.clip();
  ctx.fillStyle = 'rgba(70,40,10,0.22)'; ctx.beginPath(); ctx.arc(cx + 5, ry + 7, R, 0, 7); ctx.fill();
  ctx.translate(cx, ry); ctx.rotate(reel * Math.PI * 2 / 7); ctx.fillStyle = '#fbf7ec'; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill(); ctx.strokeStyle = '#cfc4a8'; ctx.lineWidth = 1.5; ctx.stroke();
  const chips = ['#6fbf5a', '#27306b', '#0b8fb0', '#a4873f', '#5b2f9e', '#e06a55', '#e8a26e'];
  for (let i = 0; i < 14; i++) { ctx.save(); ctx.rotate(-i * Math.PI / 7); ctx.fillStyle = '#2b2118'; ctx.beginPath(); ctx.roundRect(-14, -R + 12, 28, 25, 4); ctx.fill(); ctx.fillStyle = chips[(i * 4) % 7]; ctx.fillRect(-11, -R + 15, 22, 19); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-11, -R + 15, 22, 7); ctx.fillStyle = '#8b7a56'; ctx.fillRect(-1.5, -R + 43, 3, 8); ctx.restore(); if (i % 2) { ctx.save(); ctx.rotate(-(i + 0.5) * Math.PI / 7); ctx.fillStyle = '#a03326'; ctx.font = '700 10px system-ui'; ctx.textAlign = 'center'; ctx.fillText(String(((i * 4) % 7) + 1), 0, -R + 28); ctx.restore(); } }
  ctx.restore();
  // The body: moulded plastic, with a lip round the slot and round the window.
  const g = ctx.createLinearGradient(0, 84, 0, H); g.addColorStop(0, '#d8463a'); g.addColorStop(0.12, '#b52f26'); g.addColorStop(0.8, '#8e1f1b'); g.addColorStop(1, '#5d1110');
  ctx.save(); ctx.shadowColor = 'rgba(60,30,5,0.45)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8; ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(cx - half, 92, half * 2, H - 104, [26, 26, 54, 54]); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(255,220,200,0.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(cx - half + 3, 95, half * 2 - 6, H - 110, [24, 24, 52, 52]); ctx.stroke();
  ctx.fillStyle = '#2a0706'; ctx.beginPath(); ctx.roundRect(cx - 158, 98, 316, 9, 4.5); ctx.fill();
  ctx.restore();
  for (const [x, y, s] of boxes) { ctx.fillStyle = '#1b0403'; ctx.beginPath(); ctx.roundRect(x - 9, y - 9, s + 18, s + 18, s * 0.07 + 9); ctx.fill(); ctx.strokeStyle = 'rgba(255,200,180,0.30)'; ctx.stroke(); }
}
function swapView(to) { views[at].s.hidden = true; at = to; views[at].s.hidden = false; label(); }
function next() {
  if (change) return; change = { t: 0, from: Math.round(reel), to: (at + 1) % 7, done: false }; clack(); stage.request();
}
lever.addEventListener('click', next);
// #endregion viewer

// Taking hold of the view: drag across the picture, anywhere that isn't a control.
let hold = null;
canvas.addEventListener('pointerdown', (e) => {
  const i = inside(e); if (e.target !== canvas || i < 0) return;
  hold = { id: e.pointerId, x: e.clientX, eye, moved: false }; canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => { if (hold?.id !== e.pointerId) return; if (Math.abs(e.clientX - hold.x) > 5) hold.moved = true; if (mode === 'rock') { eyeGoal = Math.max(-1.6, Math.min(1.6, hold.eye - (e.clientX - hold.x) / 70)); stage.request(); } });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (hold?.id !== e.pointerId) return; if (t === 'pointerup' && !hold.moved && document.fullscreenElement === canvas) next(); hold = null; eyeGoal = null; rest = 1.2; });

const say = (t) => { $('status').textContent = t; };
$('modes').addEventListener('click', (e) => { const m = e.target.dataset.mode; if (!m) return; mode = m; for (const b of $('modes').children) b.setAttribute('aria-pressed', String(b === e.target)); eye = 0; say({ rock: '', pair: 'The left picture is for your left eye. Swap them to look with crossed eyes.', glasses: 'Red goes over your left eye.' }[m]); stage.request(); });
$('swap').addEventListener('click', (e) => { swap = !swap; e.target.setAttribute('aria-pressed', String(swap)); stage.request(); });
$('depth').addEventListener('input', () => stage.request());
$('full').addEventListener('click', async () => { try { await canvas.requestFullscreen(); if (mode === 'rock') $('modes').children[1].click(); say('Tap the picture for the next view.'); await screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) { say(`Full screen didn’t start: ${e.message}`); } });
document.addEventListener('fullscreenchange', () => stage.request());

// What the controls in the scenes do.
let tickets = 1; const fed = new Set();
canvas.addEventListener('click', (e) => {
  const b = e.target.closest?.('button'); if (!b || b === lever) return;
  if ('next' in b.dataset) next();
  if (b.id === 'lamp') { const on = b.getAttribute('aria-pressed') !== 'true', s = b.closest('.layer'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Put it out' : 'Light the lamp'; s.querySelector('.glow').setAttribute('opacity', on ? '0.8' : '0'); s.querySelector('.glass').setAttribute('fill', on ? '#fff2b0' : '#46331f'); say(on ? 'The lamp is lit.' : 'The lamp is out.'); }
  if (b.classList.contains('fish')) { b.classList.add('fed'); fed.add(b); $('fed').textContent = fed.size === 3 ? 'All fed' : `${fed.size} fed`; say(`${b.getAttribute('aria-label')} fed.`); }
  if (b.dataset.tickets) { tickets = Math.max(0, Math.min(9, tickets + +b.dataset.tickets)); $('tickets').textContent = `${tickets} ticket${tickets === 1 ? '' : 's'}`; say(`${tickets} on the 16:12.`); }
});
canvas.addEventListener('change', (e) => { if (e.target.name === 'planet') { $('world').textContent = e.target.value; say(`${e.target.value}.`); } });
function drapes() { const w = 50 + (1 - $('curtain').value / 100) * 142, fold = 'repeating-linear-gradient(90deg,#7d0f1c 0,#c22334 9px,#8d1422 17px,#6a0c17 22px)'; $('drapes').innerHTML = `<div style="position:absolute;left:0;top:0;bottom:62px;width:${w}px;background:${fold};border-radius:0 0 18px 0"></div><div style="position:absolute;right:0;top:0;bottom:62px;width:${w}px;background:${fold};border-radius:0 0 0 18px"></div>`; }
drapes(); $('curtain').addEventListener('input', drapes);
let audio = null;
function clack() { try { audio ??= new AudioContext(); for (const [d, f, v] of [[0, 900, 0.7], [0.2, 1700, 0.9]]) { const t = audio.currentTime + d, b = audio.createBuffer(1, 1800, audio.sampleRate), c = b.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / c.length) ** 5; const n = audio.createBufferSource(), q = audio.createBiquadFilter(), g = audio.createGain(); n.buffer = b; q.type = 'bandpass'; q.frequency.value = f; g.gain.value = v; n.connect(q).connect(g).connect(audio.destination); n.start(t); } } catch {} }
window.__reel = { views, next, get at() { return at; }, get boxes() { return boxes; }, get side() { return side; }, get mode() { return mode; } };

// ---------------------------------------------------------------- live checks
const ONE = '<div drawable style="position:absolute;left:0;top:0;width:100px;height:60px;pointer-events:none"><button style="all:revert;pointer-events:auto;position:absolute;left:20px;top:10px;width:60px;height:40px;margin:0;border:0;padding:0;background:#fff;color:#fff">x</button></div>';
async function fixture(html, w = 320, h = 120) {
  const f = fixtureCanvas(testStage(), html, w, h);
  f.redraw = (draw) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); r(); }, { once: true }); f.cv.requestPaint(); });
  f.at = (x, y) => { f.cv.toggleAttribute('data-x'); const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y); };
  f.rgb = (x, y) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); return [...g.getImageData(x, y, 1, 1).data].slice(0, 3); };
  await tick(); await tick(); return f;
}
const tests = [
  { name: 'One element is drawn twice in a frame, but only the last copy has a hit box', expect: 'pass', why: 'Draw a layer on the left and on the right, then ask what is under the button in each',
    run: async () => { const f = await fixture(ONE), el = f.cv.firstElementChild, b = el.firstElementChild; await f.redraw((g) => { g.drawElementImage(el, 0, 0, 100, 60); g.drawElementImage(el, 200, 0, 100, 60); }); await tick(); const ink = [f.rgb(50, 30)[0], f.rgb(250, 30)[0]], l = f.at(50, 30) === b, r = f.at(250, 30) === b; return need(ink[0] > 200 && ink[1] > 200 && !l && r, `Both copies are drawn. Left: ${l ? 'the button' : 'not the button'}. Right: ${r ? 'the button' : 'not the button'}.`); } },
  { name: 'The hit box can go to the other copy without drawing again', expect: 'pass', why: 'The same two copies. Move the layer with updateElementGeometry() to the left one and ask again',
    run: async () => { const f = await fixture(ONE), el = f.cv.firstElementChild, b = el.firstElementChild; await f.redraw((g) => { g.drawElementImage(el, 0, 0, 100, 60); g.drawElementImage(el, 200, 0, 100, 60); }); await tick(); f.cv.updateElementGeometry(el, { canvasTransform: new DOMMatrix() }); const l = f.at(50, 30) === b, r = f.at(250, 30) === b, ink = f.rgb(250, 30)[0]; return need(l && !r && ink > 200, `Left: ${l ? 'the button' : 'not the button'}. Right: ${r ? 'still the button' : 'not the button'}, and its picture is still there.`); } },
  { name: 'A press goes through an empty part of a near layer', expect: 'pass', why: 'Draw a second layer with no controls over the first, both with pointer-events: none on the layer',
    run: async () => { const f = await fixture(ONE + '<div drawable style="position:absolute;left:0;top:0;width:100px;height:60px;pointer-events:none"></div>'), [a, c] = f.cv.children, b = a.firstElementChild; await f.redraw((g) => { g.drawElementImage(a, 0, 0, 100, 60); g.drawElementImage(c, 0, 0, 100, 60); }); await tick(); const hit = f.at(50, 30) === b; return need(hit, `Under both layers: ${hit ? 'the button in the far one' : 'something else'}.`); } },
  { name: 'Red and cyan come from the right eyes', expect: 'pass', why: 'Draw a white button 30 px apart for two eyes, tint and add them as the page does, and read a point only one eye covers and one both do',
    run: async () => { const f = await fixture(ONE), el = f.cv.firstElementChild, copy = document.createElement('canvas'); copy.width = 320; copy.height = 120; await f.redraw((g) => { const eye = (x, tint) => { g.clearRect(0, 0, 320, 120); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, 320, 120); g.drawElementImage(el, x, 0, 100, 60); g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, 320, 120); }; eye(30, '#0ff'); copy.getContext('2d').drawImage(f.cv, 0, 0); eye(0, '#f00'); g.globalCompositeOperation = 'lighter'; g.drawImage(copy, 0, 0); }); await tick(); const l = f.rgb(28, 20), both = f.rgb(65, 14), r = f.rgb(100, 20); return need(l.join() === '255,0,0' && both.join() === '255,255,255' && r.join() === '0,255,255', `Left eye only: ${l}. Both: ${both}. Right eye only: ${r}.`); } },
];
runTests($('tests'), tests);
