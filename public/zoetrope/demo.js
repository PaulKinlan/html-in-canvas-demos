// A zoetrope whose strip is 12 snapshots of a form being filled in. Spin the drum and the form fills itself
// in; stop it and the picture at the slit is the live form.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, snapshot, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('zoe'), form = $('ticket');
const N = 12, STEP = 360 / N, FW = 300, FH = 180, SCALE = 1.5;
const DEG = Math.PI / 180;

// A copy of the form for the pictures. It's never drawn and can't be focused or pressed.
const copy = form.cloneNode(true);
copy.removeAttribute('id'); copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
for (const el of copy.querySelectorAll('[name]')) el.name = `copy-${el.name}`;
canvas.append(copy);

// #region strip
// The strip is a plain 2D canvas, 4 pictures by 3, at 1.5 pixels per CSS pixel. Never drawable, so never
// at risk from the drawable-canvas rules, and nothing in it is read back.
const strip = document.createElement('canvas');
strip.width = FW * SCALE * 4; strip.height = FH * SCALE * 3;
const sctx = strip.getContext('2d');
let made = 0, capturing = -1, dirty = true;
/** The copy as it is at state i of 12, from what's in the real form now. */
function setState(i) {
  const who = $('who').value, many = $('many').value, day = form.querySelector('[name=day]:checked')?.value ?? 'Sat', skates = $('skates').checked;
  const typed = Math.round(who.length * clamp(i / 4));
  const q = (s) => copy.querySelector(s);
  q('input[type=text]').value = who.slice(0, typed);
  q('select').value = i >= 5 ? many : '1';
  for (const r of copy.querySelectorAll('input[type=radio]')) r.checked = i >= 6 ? r.value === day : false;
  q('input[type=checkbox]').checked = i >= 7 ? skates : false;
  copy.classList.toggle('pressed', i === 8);
  copy.classList.toggle('sent', i >= 9);
  copy.style.setProperty('--stamp', String(clamp((i - 8) / 3)));
}
/** Called at the start of a paint while the strip is being made: copy the picture from the last state, then set the next. */
function captureStep(ctx, dpr) {
  if (capturing > 0) {
    const pic = snapshot(canvas, copy);
    if (pic) {
      const k = capturing - 1;
      ctx.clearRect(0, 0, FW, FH);
      ctx.drawElementImage(pic, 0, 0, FW, FH);
      pic.close();
      sctx.clearRect((k % 4) * FW * SCALE, Math.floor(k / 4) * FH * SCALE, FW * SCALE, FH * SCALE);
      sctx.drawImage(canvas, 0, 0, FW * dpr, FH * dpr, (k % 4) * FW * SCALE, Math.floor(k / 4) * FH * SCALE, FW * SCALE, FH * SCALE);
      made = Math.max(made, k + 1);
    }
  }
  if (capturing >= N) { capturing = -1; return; }
  setState(capturing < 0 ? 0 : capturing);
  capturing = capturing < 0 ? 1 : capturing + 1;
}
const remake = () => { if (capturing < 0) { capturing = 0; dirty = false; stage.request(); } };
form.addEventListener('input', () => { dirty = true; });
form.addEventListener('change', () => { dirty = true; });
// #endregion strip

// ---------------------------------------------------------------- the spin
let angle = 0, vel = 0, drag = null, shown = 0, lastAngle = 0;
const wrap = (a) => ((a % 360) + 540) % 360 - 180;
/** The picture opposite the slit at the front: frame k is on the far wall at angle + k × 30. */
const opposite = (a) => ((Math.round((180 - a) / STEP) % N) + N) % N;
const restful = () => !drag && vel === 0 && Math.abs(wrap(angle - Math.round(angle / STEP) * STEP)) < 0.01;

function physics(dt) {
  if (drag) return;
  if (Math.abs(vel) > 30) { vel *= Math.exp(-dt * (reducedMotion() ? 6 : 0.55)); angle += vel * dt; return; }
  // Slow enough: settle on the nearest slit.
  const target = Math.round(angle / STEP) * STEP, d = target - angle;
  vel = 0;
  angle = Math.abs(d) < 0.01 ? target : angle + d * (1 - Math.exp(-dt * 8));
}

// #region drum
// The drum is drawn as a cylinder in thin vertical slices. The far half of the wall is seen from inside,
// with the twelve pictures round it; the near half is seen from outside, with a slit above every picture.
function drum(ctx, W, cx, cy, rx, ry, hw) {
  const ox = (a) => cx + rx * Math.sin(a * DEG), oy = (a) => cy + ry * Math.cos(a * DEG);
  const arc = (from, to, dy, step = 2) => { const pts = []; for (let a = from; step > 0 ? a <= to + 1e-6 : a >= to - 1e-6; a += step) pts.push([ox(a), oy(a) + dy]); return pts; };
  // Shadow on the table, then the floor of the drum.
  ctx.save(); ctx.filter = 'blur(10px)'; ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.ellipse(cx + 10, cy + hw + 10, rx * 1.02, ry * 1.05, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  const floor = ctx.createRadialGradient(cx, cy + hw - ry * 0.4, 0, cx, cy + hw, rx);
  floor.addColorStop(0, '#3a2414'); floor.addColorStop(1, '#120a05');
  ctx.beginPath(); ctx.ellipse(cx, cy + hw, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = floor; ctx.fill();
  // The far half of the wall from inside, slice by slice. A picture fills the middle of its 30 degrees, with
  // dark paper between pictures. Light comes from above the front, so the back of the drum is brightest.
  const top = hw * 0.14, fh = hw * 0.66, fill = 0.86, sw = FW * SCALE, sh = FH * SCALE, d = 1.2;
  ctx.beginPath(); arc(90, 270, 0).forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); arc(270, 90, hw, -2).forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.fillStyle = '#5c1a18'; ctx.fill();
  for (let a = 90; a < 270; a += d) {
    const x0 = ox(a), x1 = ox(a + d), y0 = oy(a), y1 = oy(a + d);
    const xl = Math.min(x0, x1) - 0.5, xw = Math.abs(x1 - x0) + 1, yt = Math.min(y0, y1);
    const rel = ((a + d / 2 - angle + STEP / 2) % 360 + 360) % 360, k = Math.floor(rel / STEP) % N, u = (rel % STEP) / STEP;
    const m = (1 - fill) / 2;
    if (u > m && u < 1 - m) {
      // Seen from inside, the angle grows to the left on screen, so the picture runs the other way round.
      const du = d / STEP / fill, su = Math.min(1 - du, Math.max(0, 1 - (u - m) / fill - du / 2));
      ctx.drawImage(strip, (k % 4) * sw + su * sw, Math.floor(k / 4) * sh, du * sw, sh, xl, yt + top, xw, fh);
    }
  }
  // Darken the sides in one pass, so the slices don't show as stripes where they overlap.
  const dark = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  for (let i = 0; i <= 10; i++) {
    const a = 270 - i * 18, lit = 0.38 + 0.62 * Math.max(0, -Math.cos(a * DEG)) ** 0.7;
    dark.addColorStop((Math.sin(a * DEG) + 1) / 2, `rgba(10,4,2,${((1 - lit) * 0.8).toFixed(3)})`);
  }
  ctx.beginPath(); arc(90, 270, 0).forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); arc(270, 90, hw, -2).forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.fillStyle = dark; ctx.fill();
  // A soft shade along the top of the far wall, where the rim stops the light.
  ctx.save(); ctx.beginPath(); arc(90, 270, 0).forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); arc(270, 90, 18, -2).forEach(([x, y]) => ctx.lineTo(x, y));
  const shade = ctx.createLinearGradient(0, cy - ry, 0, cy - ry + 18); shade.addColorStop(0, 'rgba(0,0,0,0.55)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade; ctx.fill(); ctx.restore();
  // The near half of the wall from outside, as one path so the pieces between the slits have no seams.
  // The slits run from the rim down to slitDrop, one above each picture on the far side.
  const slit = 2.4, slitDrop = hw * 0.5;
  ctx.beginPath();
  const poly = (pts) => { pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
  poly([...arc(-90, 90, slitDrop), ...arc(90, -90, hw, -2)]);
  for (let j = 0; j < N; j++) {
    let a0 = angle + j * STEP + 180 + slit, a1 = a0 + STEP - 2 * slit;
    a0 = wrap(a0); a1 = a0 + STEP - 2 * slit;
    const lo = Math.max(a0, -90), hi = Math.min(a1, 90);
    if (hi <= lo) continue;
    const st = (hi - lo) / Math.ceil((hi - lo) / 2);
    poly([...arc(lo, hi, 0, st), ...arc(hi, lo, slitDrop + 1, -st)]);
  }
  const wall = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  wall.addColorStop(0, '#2e070a'); wall.addColorStop(0.18, '#7d1820'); wall.addColorStop(0.36, '#c8414a');
  wall.addColorStop(0.44, '#e0646a'); wall.addColorStop(0.56, '#a92a34'); wall.addColorStop(0.85, '#4d0c12'); wall.addColorStop(1, '#22050a');
  ctx.fillStyle = wall; ctx.fill('nonzero');
  // Gold bands round the near side: one under the slits, one at the foot, with a row of stars between.
  const band = (dy, w, c) => { ctx.beginPath(); arc(-90, 90, dy).forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); };
  band(slitDrop + 3, 3, '#e8b84e'); band(slitDrop + 7, 1, '#9a6a20'); band(hw - 6, 2.5, '#e8b84e');
  ctx.fillStyle = '#f2cf72';
  for (let j = 0; j < N * 2; j++) {
    const a = wrap(angle + j * STEP / 2 + 180);
    if (Math.abs(a) > 84) continue;
    const x = ox(a), y = oy(a) + (slitDrop + hw - 6) / 2 + 2, sx = Math.cos(a * DEG) * 4;
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + sx * 0.3, y - 0.8); ctx.lineTo(x + sx, y); ctx.lineTo(x + sx * 0.3, y + 0.8); ctx.lineTo(x, y + 4); ctx.lineTo(x - sx * 0.3, y + 0.8); ctx.lineTo(x - sx, y); ctx.lineTo(x - sx * 0.3, y - 0.8); ctx.fill();
  }
  // The rim: the cut edge of the card, light on top.
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = '#f0c766'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, cy + 1.5, rx - 2.5, ry - 1.5, 0, 0.1, Math.PI - 0.1); ctx.strokeStyle = 'rgba(80,30,10,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  // A highlight down the near wall where the light catches the curve.
  const hl = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  hl.addColorStop(0.3, 'rgba(255,230,210,0)'); hl.addColorStop(0.4, 'rgba(255,230,210,0.16)'); hl.addColorStop(0.5, 'rgba(255,230,210,0)');
  ctx.beginPath(); poly([...arc(-90, 90, slitDrop), ...arc(90, -90, hw, -2)]); ctx.fillStyle = hl; ctx.fill();
}
// #endregion drum

// #region viewer
function viewer(ctx, x, y, w, h, dt) {
  const r = 14;
  ctx.fillStyle = '#7a5a2a'; ctx.beginPath(); ctx.roundRect(x - 10, y - 10, w + 20, h + 20, r + 6); ctx.fill();
  ctx.fillStyle = '#0c0805'; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  if (restful() && made >= N && capturing < 0) {
    // Stopped on a slit: the live form, which takes presses and typing.
    put(ctx, form, x, y, w, h);
    return;
  }
  park(canvas, form);
  if (!made) return;
  // Did a slit cross the middle since the last frame? Then show the picture opposite it.
  const between = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); return Math.floor(hi / STEP) > Math.floor(lo / STEP) || Math.abs(wrap(b - Math.round(b / STEP) * STEP)) < 4; };
  if (between(lastAngle, angle)) shown = opposite(Math.round(angle / STEP) * STEP);
  const near = Math.abs(wrap(angle - Math.round(angle / STEP) * STEP)), speed = Math.abs(vel) + (drag ? 200 : 0);
  // The shutter: slow, it's a slit sliding across; fast, the picture is there most of the time, a little dark.
  const open = speed > 120 ? 1 : clamp(1 - near / 6);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
  const k = speed > 120 ? shown : opposite(angle);
  ctx.globalAlpha = speed > 120 ? 0.82 + 0.1 * Math.random() : 1;
  ctx.drawImage(strip, (k % 4) * FW * SCALE, Math.floor(k / 4) * FH * SCALE, FW * SCALE, FH * SCALE, x, y, w, h);
  ctx.globalAlpha = 1;
  // Dark round the slit window, and moving slit bars when it's fast.
  const win = w * open, wx = x + (w - win) / 2 + (speed > 120 ? 0 : wrap(angle - Math.round(angle / STEP) * STEP) * w / 12);
  ctx.fillStyle = 'rgba(8,5,3,0.96)';
  ctx.fillRect(x, y, Math.max(0, wx - x), h); ctx.fillRect(wx + win, y, Math.max(0, x + w - wx - win), h);
  if (speed > 120) { ctx.fillStyle = 'rgba(8,5,3,0.18)'; const off = (angle * 3) % 40; for (let bx = x - 40 + off; bx < x + w; bx += 40) ctx.fillRect(bx, y, 14, h); }
  ctx.restore();
}
// #endregion viewer

const stage = mount(canvas, (ctx, W, H) => {
  const now = performance.now(), dt = Math.min(0.05, (now - (stage.t || now)) / 1000); stage.t = now;
  const dpr = canvas.width / W;
  if (capturing >= 0) captureStep(ctx, dpr);
  ctx.clearRect(0, 0, W, H);
  park(canvas, copy);
  physics(dt);
  const rx = W * 0.4, ry = rx * 0.3, cy = 18 + ry, hw = 86;
  drum(ctx, W, W / 2, cy, rx, ry, hw);
  const vw = Math.min(W - 40, FW), vh = vw * FH / FW, vy = cy + hw + ry + 26;
  viewer(ctx, (W - vw) / 2, vy, vw, vh, dt);
  lastAngle = angle;
  showCounts();
  const moving = capturing >= 0 || !restful();
  if (!moving) stage.t = 0;
  return moving;
});
if (!supported) $('support').textContent = 'This browser has no HTML-in-canvas API, so the form is shown as plain HTML.';

// Flick the drum sideways, or press Spin. Stop slows it hard; it settles on the nearest slit by itself.
const spinBy = (v) => { if (dirty) remake(); vel = v; stage.request(); };
$('spin').addEventListener('click', () => spinBy(vel >= 0 ? Math.max(vel, 0) + 520 : vel - 520));
$('stop').addEventListener('click', () => { vel = Math.sign(vel) * Math.min(Math.abs(vel), 29); stage.request(); });
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest('form')) return;
  if (dirty) remake();
  drag = { x: e.clientX, a: angle, id: e.pointerId, t: performance.now(), v: 0, lx: e.clientX };
  vel = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  const now = performance.now(), dtm = Math.max(1, now - drag.t);
  drag.v = ((e.clientX - drag.lx) * 0.8) / (dtm / 1000);
  drag.t = now; drag.lx = e.clientX;
  angle = drag.a + (e.clientX - drag.x) * 0.8;
  stage.request();
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => {
  if (drag?.id !== e.pointerId) return;
  // A finger that stopped before letting go gives no speed: only a release within 90 ms of the last move flicks.
  vel = performance.now() - drag.t > 90 ? 0 : Math.max(-1400, Math.min(1400, drag.v));
  drag = null; stage.request();
});
form.addEventListener('submit', (e) => { e.preventDefault(); dirty = true; form.classList.add('sent'); form.style.setProperty('--stamp', '1'); setTimeout(() => form.classList.remove('sent'), 1600); });

let lastCounts = '';
function showCounts() {
  const s = window.__gfx?.snapshots;
  const text = s ? `Pictures in the strip: ${made} of ${N}. Snapshots made: ${s.made}, open now: ${s.open}, most open at once: ${s.peak}.` : `Pictures in the strip: ${made} of ${N}.`;
  if (text !== lastCounts) $('counts').textContent = lastCounts = text;
}
// Make the strip when the drum first comes into view.
new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); remake(); } }, { threshold: 0.3 }).observe(canvas);
window.__zoe = { get angle() { return angle; }, set angle(v) { angle = v; stage.request(); }, get vel() { return vel; }, set vel(v) { vel = v; stage.request(); }, get made() { return made; }, get capturing() { return capturing; }, opposite, remake, spinBy };

// ---------------------------------------------------------------- live checks
const paint = (cv) => new Promise((r) => { cv.addEventListener('paint', r, { once: true }); cv.requestPaint(); });
const tests = [
  { name: 'Twelve snapshots copied into a strip and closed leave none open', expect: 'pass', why: 'A small canvas with one text input. For 12 paint events: take a snapshot of the input, draw it, copy it into a plain canvas, close it, then type one more letter. Count the open snapshots before and after, and check the 12 copies differ',
    run: async () => {
      const { cv, ctx } = fixtureCanvas(testStage(), '<input drawable value="" style="width:120px;height:24px;font:16px monospace">', 120, 24);
      const input = cv.firstChild, plain = document.createElement('canvas'); plain.width = 120 * 12; plain.height = 24;
      const pctx = plain.getContext('2d', { willReadFrequently: true }), before = window.__gfx?.snapshots.open ?? 0;
      await paint(cv);
      for (let i = 0; i < 12; i++) {
        await paint(cv);
        const pic = cv.captureElementImage(input);
        ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawElementImage(pic, 0, 0, 120, 24);
        pctx.drawImage(cv, 0, 0, cv.width, cv.height, i * 120, 0, 120, 24);
        pic.close();
        input.value += 'abcdefghijkl'[i];
      }
      const after = window.__gfx?.snapshots.open ?? 0;
      const sums = []; for (let i = 0; i < 12; i++) { const d = pctx.getImageData(i * 120, 0, 120, 24).data; let s = 0; for (let j = 0; j < d.length; j += 4) s += d[j] + d[j + 1] + d[j + 2]; sums.push(s); }
      const distinct = new Set(sums).size;
      window.__gfx?.retire?.(cv); cv.remove();
      return need(after === before && distinct === 12, `Open before: ${before}, after: ${after}. Different pictures in the strip: ${distinct} of 12.`);
    } },
  { name: 'A snapshot keeps the old state after the element changes', expect: 'pass', why: 'Snapshot a checkbox while it is unticked, tick it, wait for a paint, then draw the snapshot and the element side by side and compare',
    run: async () => {
      const { cv, ctx } = fixtureCanvas(testStage(), '<input drawable type="checkbox" style="width:30px;height:30px;margin:0">', 60, 30);
      const box = cv.firstChild;
      await paint(cv); await paint(cv);
      const pic = cv.captureElementImage(box);
      box.checked = true;
      await new Promise((r) => { cv.addEventListener('paint', () => { ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawElementImage(pic, 0, 0, 30, 30); ctx.drawElementImage(box, 30, 0, 30, 30); r(); }, { once: true }); cv.requestPaint(); });
      pic.close();
      const plain = document.createElement('canvas'); plain.width = cv.width; plain.height = cv.height; const p = plain.getContext('2d', { willReadFrequently: true }); p.drawImage(cv, 0, 0);
      const half = cv.width / 2, sum = (x) => { const d = p.getImageData(x, 0, half, cv.height).data; let s = 0; for (let j = 0; j < d.length; j += 4) s += d[j]; return s; };
      const a = sum(0), b = sum(half);
      window.__gfx?.retire?.(cv); cv.remove();
      return need(a !== b, `Red channel total, snapshot: ${a}, element now: ${b}.`);
    } },
  { name: 'Drawing a snapshot after close() throws', expect: 'pass', why: 'Take a snapshot, close it, and draw it in the next paint event',
    run: async () => {
      const { cv, ctx } = fixtureCanvas(testStage(), '<div drawable style="width:40px;height:20px;background:#c63">x</div>', 40, 20);
      await paint(cv); await paint(cv);
      const pic = cv.captureElementImage(cv.firstChild); pic.close();
      const err = await new Promise((r) => { cv.addEventListener('paint', () => { try { ctx.drawElementImage(pic, 0, 0, 40, 20); r(null); } catch (e) { r(e); } }, { once: true }); cv.requestPaint(); });
      window.__gfx?.retire?.(cv); cv.remove();
      return need(err, err ? `${err.name}: ${err.message}` : 'It drew without an error.');
    } },
];
runTests($('tests'), tests);
