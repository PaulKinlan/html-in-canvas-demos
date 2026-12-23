// A heading in fairy lights. The bulbs sit along the middle of every stroke of a live, editable heading, joined
// by one drooping wire. Their light falls on the card below. Pull one loose and the whole string goes out.
import { banner, runTests } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('room'), words = $('words'), mode = $('mode'), card = $('card'), status = $('status'), sound = $('sound');
const say = (text) => { status.textContent = text; };
const COLOURS = [[255, 70, 60], [80, 230, 110], [70, 140, 255], [255, 190, 60], [255, 110, 200]];

/** Where each child is drawn, in CSS pixels. Every child of the canvas is laid out at 0, 0, so its place is decided here. */
function spot(el, W = canvas.clientWidth) {
  const bottom = 22 + words.offsetHeight;
  if (el === words) return [W * 0.04, 22];
  if (el === mode) return [W * 0.96 - mode.offsetWidth, bottom + 14];
  return [W * 0.06, bottom + 74];
}

// #region bulbs
let bulbs = [], resample = true;
const copy = document.createElement('canvas');
/** Bulbs along the middle of every stroke, from the heading's picture. `data` is RGBA at k device pixels per CSS pixel. */
function place({ data, width, height }, k, gap = 12) {
  const G = 2, gw = Math.floor(width / k / G), gh = Math.floor(height / k / G), d = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const p = (Math.round((y + 0.5) * G * k) * width + Math.round((x + 0.5) * G * k)) * 4; d[y * gw + x] = data[p + 3] > 110 && data[p] < 130 ? 1e6 : 0; } // the caret is in the picture too, but it's yellow
  // How far each inked point is from the edge of its letter, in grid steps (two passes, 1 straight and 1.4 diagonal).
  const at = (x, y) => (x < 0 || y < 0 || x >= gw || y >= gh ? 0 : d[y * gw + x]);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4); }
  for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) { const i = y * gw + x; if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4); }
  // The middle of a stroke: points at least as far in as all eight neighbours.
  const ridge = [];
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const v = d[y * gw + x]; if (v < 1) continue;
    let top = true; for (let j = -1; j <= 1 && top; j++) for (let i = -1; i <= 1; i++) if ((i || j) && at(x + i, y + j) > v) { top = false; break; }
    if (top) ridge.push([(x + 0.5) * G, (y + 0.5) * G, v]);
  }
  ridge.sort((a, b) => b[2] - a[2]);
  const taken = [], cell = new Map(), key = (x, y) => `${Math.floor(x / gap)},${Math.floor(y / gap)}`;
  for (const [x, y] of ridge) {
    let near = false;
    for (let j = -1; j <= 1 && !near; j++) for (let i = -1; i <= 1 && !near; i++) for (const [px, py] of cell.get(key(x + i * gap, y + j * gap)) ?? []) if ((px - x) ** 2 + (py - y) ** 2 < gap * gap) { near = true; break; }
    if (near) continue;
    taken.push([x, y]); const kk = key(x, y); cell.set(kk, [...(cell.get(kk) ?? []), [x, y]]);
  }
  return taken;
}
function measure(ctx, x0, y0) {
  const k = canvas.width / canvas.clientWidth, w = words.offsetWidth, h = words.offsetHeight;
  copy.width = Math.ceil(w * k); copy.height = Math.ceil(h * k);
  const g = copy.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, Math.round(x0 * k), Math.round(y0 * k), copy.width, copy.height, 0, 0, copy.width, copy.height);
  const pts = place(g.getImageData(0, 0, copy.width, copy.height), k, Math.max(9, size * 0.092)).map(([x, y]) => [x + x0, y + y0]);
  bulbs = chain(pts).map(([x, y], i) => ({ x, y, c: COLOURS[i % COLOURS.length], phase: Math.random() * 6.28, rate: 1.5 + Math.random() * 3, tilt: (Math.random() - 0.5) * 1.6, press: 0 }));
  loose = -1; hidden = false; words.inert = false;
  resample = false;
}
// #endregion bulbs

// #region wire
/** One string: start at the bulb nearest the controller and always go to the nearest bulb not yet on it. */
function chain(pts) {
  if (!pts.length) return pts;
  const [mx, my] = spot(mode), out = [], left = [...pts];
  let [x, y] = [mx + mode.offsetWidth / 2, my];
  while (left.length) {
    let best = 0, bd = Infinity;
    left.forEach(([px, py], i) => { const dd = (px - x) ** 2 + (py - y) ** 2; if (dd < bd) { bd = dd; best = i; } });
    [x, y] = left.splice(best, 1)[0]; out.push([x, y]);
  }
  return out;
}
function drawWire(ctx) {
  const [mx, my] = spot(mode);
  ctx.strokeStyle = '#1f3a22'; ctx.lineWidth = 1.8; ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mx + mode.offsetWidth / 2, my + 2);
  let px = mx + mode.offsetWidth / 2, py = my + 2;
  for (const b of bulbs) {
    // Each piece sags in proportion to its length.
    const len = Math.hypot(b.x - px, b.y - py), sag = Math.min(60, len * 0.28);
    ctx.quadraticCurveTo((px + b.x) / 2, (py + b.y) / 2 + sag, b.x, b.y); px = b.x; py = b.y;
  }
  ctx.stroke();
}
// #endregion wire

// #region light
let clock = 0, look = 0, loose = -1, hidden = false, presses = 0;
const MODES = ['steady', 'twinkle', 'chase', 'slow fade', 'two at a time'];
const glow = COLOURS.map(([r, g, b]) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`); grad.addColorStop(0.35, `rgba(${r},${g},${b},.35)`); grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = grad; c.fillRect(0, 0, 64, 64); return cv;
});
const lightMap = document.createElement('canvas');
/** How bright a bulb is now, 0 to 1. */
function bright(b, i) {
  if (loose >= 0) return 0;
  const t = clock;
  switch (look) {
    case 1: return clamp(0.5 + 0.5 * Math.sin(t * b.rate + b.phase) ** 3 + 0.25);
    case 2: return (i + Math.floor(t * 5)) % 3 === 0 ? 1 : 0.12;
    case 3: return 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(t * 1.4));
    case 4: return clamp(0.5 + 1.5 * Math.sin(t * 2.6 + (i % 2) * Math.PI));
    default: return 1;
  }
}
/** The room multiplied by a light map: dim blue, plus a blob of each lit bulb's colour. */
function light(ctx, W, H, levels) {
  const s = 0.25; lightMap.width = Math.ceil(W * s); lightMap.height = Math.ceil(H * s);
  const g = lightMap.getContext('2d');
  g.fillStyle = 'rgb(84,78,112)'; g.fillRect(0, 0, lightMap.width, lightMap.height);
  g.globalCompositeOperation = 'lighter';
  const R = 190 * s;
  bulbs.forEach((b, i) => { if (levels[i] < 0.02) return; g.globalAlpha = levels[i] * 0.55; g.drawImage(glow[i % glow.length], b.x * s - R, b.y * s - R, R * 2, R * 2); });
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(lightMap, 0, 0, W, H); ctx.restore();
}
function drawBulbs(ctx, levels, dt) {
  bulbs.forEach((b, i) => {
    b.press = Math.max(0, b.press - dt * 4);
    const out = i === loose && !hidden, ox = out ? b.dx ?? 10 : 0, oy = out ? b.dy ?? 18 : 0, gx = b.x + ox, gy = b.y + oy, lv = levels[i], [r, g, bl] = b.c, sc = 1 - b.press * 0.3;
    ctx.fillStyle = '#183019'; ctx.fillRect(b.x - 2.5, b.y - 2.5, 5, 5);
    if (out) { ctx.strokeStyle = '#a7a7a7'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(b.x - 1, b.y); ctx.lineTo(gx - 1, gy); ctx.moveTo(b.x + 1, b.y); ctx.lineTo(gx + 1, gy); ctx.stroke(); }
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(b.tilt + (out ? 0.9 : 0)); ctx.scale(sc * 0.85, sc * 0.85);
    ctx.fillStyle = `rgb(${r * (0.35 + 0.65 * lv) | 0},${g * (0.35 + 0.65 * lv) | 0},${bl * (0.35 + 0.65 * lv) | 0})`;
    ctx.beginPath(); ctx.ellipse(0, -5, 3.6, 5.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.7 * lv})`; ctx.beginPath(); ctx.ellipse(-1, -6.5, 1.1, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (lv > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = lv * 0.9; ctx.drawImage(glow[i % glow.length], gx - 11, gy - 15, 22, 22); ctx.restore(); }
  });
}
// #endregion light

// #region loose
let held = null;
const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const nearest = (x, y, reach = 13) => { let best = -1, bd = reach * reach; bulbs.forEach((b, i) => { const d = (b.x - x) ** 2 + (b.y - y + 4) ** 2; if (d < bd) { bd = d; best = i; } }); return best; };
// The canvas lets a finger scroll the page up and down, except when it lands on a bulb.
canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (nearest(...local(t)) >= 0) e.preventDefault(); }, { passive: false });
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = local(e), i = nearest(x, y);
  if (i < 0) return;
  e.preventDefault();
  if (loose >= 0) { press(i); return; }
  held = { i, id: e.pointerId, x, y, moved: false };
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', (e) => {
  if (!held || held.id !== e.pointerId) return;
  const [x, y] = local(e), b = bulbs[held.i], dx = x - b.x, dy = y - b.y, len = Math.hypot(dx, dy);
  if (!held.moved && Math.hypot(x - held.x, y - held.y) > 8) { held.moved = true; loose = held.i; hidden = false; words.inert = true; presses = 0; click(220); say('The bulb came out of its holder and the string went out. Press bulbs to push them back in.'); }
  if (held.moved) { const k = Math.min(1, 34 / (len || 1)); b.dx = dx * k; b.dy = dy * k; }
  stage.request();
});
const drop = (e) => {
  if (!held || held.id !== e.pointerId) return;
  const b = bulbs[held.i];
  if (held.moved) { b.dx = clamp(b.dx, -12, 12); b.dy = 18; }
  else { words.focus(); }
  held = null; stage.request();
};
canvas.addEventListener('pointerup', drop);
canvas.addEventListener('pointercancel', (e) => { if (held?.id === e.pointerId) held = null; });
function press(i) {
  presses++; bulbs[i].press = 1;
  if (i === loose) {
    loose = -1; hidden = false; words.inert = false; click(880);
    say(`That was the one. ${presses} press${presses === 1 ? '' : 'es'}. The string is back on.`);
  } else { click(330); say(`Pressed ${presses}. Still out.`); }
  stage.request();
}
$('loosen').addEventListener('click', () => {
  if (!bulbs.length) return;
  loose = Math.floor(Math.random() * bulbs.length); hidden = true; presses = 0; words.inert = true; click(220);
  say(`One of the ${bulbs.length} bulbs is loose. Press bulbs until the string comes back on.`); stage.request();
});
mode.addEventListener('click', () => { look = (look + 1) % MODES.length; mode.textContent = `Mode ${look + 1}: ${MODES[look]}`; click(500); stage.request(); });
/** Shrink the heading's type until it fits in the space above the card. */
function fit() { let size = 132; words.style.fontSize = `${size}px`; while (words.offsetHeight > 150 && size > 36) { size -= 8; words.style.fontSize = `${size}px`; } return size; }
let size = 132;
words.addEventListener('input', () => { size = fit(); resample = true; stage.request(); });

let ac = null;
// A touch activates the page when the finger lifts, not when it goes down, and Web Audio can't start before that. So the
// sound starts on the first lifted finger, and a click with no running sound is skipped rather than played late.
function audio() { if (!sound.checked) return null; try { ac ??= new AudioContext({ latencyHint: 'interactive' }); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } return ac; }
for (const t of ['pointerup', 'keydown']) addEventListener(t, () => { if (sound.checked) audio(); }, { capture: true });
function click(hz) {
  const a = ac?.state === 'running' && sound.checked ? ac : null; if (!a) return;
  const t = a.currentTime, o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = hz;
  g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.1);
}
// #endregion loose

// ---------------------------------------------------------------- the room and the frame
let last = 0, wall = null, frames = 0, since = 0, sent = false;
function room(W, H) {
  const k = canvas.width / canvas.clientWidth, cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
  const g = cv.getContext('2d'); g.scale(k, k);
  const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#2a2133'); grad.addColorStop(1, '#17111c'); g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // Wallpaper: faint stripes and small diamonds.
  g.globalAlpha = 0.08; g.fillStyle = '#e8d6ff';
  for (let x = 0; x < W; x += 28) g.fillRect(x, 0, 2, H);
  for (let y = 14; y < H; y += 28) for (let x = 14; x < W; x += 28) { g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + 4, y); g.lineTo(x, y + 4); g.lineTo(x - 4, y); g.fill(); }
  g.globalAlpha = 1;
  return { cv, W, H };
}
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  if (!wall || wall.W !== W || wall.H !== H) { wall = room(W, H); resample = true; }
  const [wx, wy] = spot(words);
  // The heading alone on a clear canvas first, so its picture can be read for the bulbs. Then the room over it.
  if (resample) { if (!put(ctx, words, wx, wy)) return true; measure(ctx, wx, wy); ctx.clearRect(0, 0, W, H); }
  ctx.drawImage(wall.cv, 0, 0, W, H);
  if (!put(ctx, words, wx, wy)) return true;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
  put(ctx, mode, ...spot(mode)); put(ctx, card, ...spot(card)); ctx.restore();
  clock += reducedMotion() ? 0 : dt;
  const levels = bulbs.map(bright);
  light(ctx, W, H, levels);
  drawWire(ctx); drawBulbs(ctx, levels, dt);
  const busy = (look !== 0 && loose < 0 && !reducedMotion()) || bulbs.some((b) => b.press > 0) || !!held;
  if (busy && look) { frames++; since += dt; if (!sent && since > 3) { sent = true; window.__gfx?.report?.('fairy-lights-perf', `${(frames / since).toFixed(0)} paints a second with ${bulbs.length} bulbs`, { W, H, bulbs: bulbs.length, fps: frames / since }); } }
  if (!busy) last = 0;
  return busy;
});
if (stage.plain) { $('loosen').disabled = true; }
window.__lights = { get bulbs() { return bulbs; }, get loose() { return loose; }, spot, place, chain };

// ---------------------------------------------------------------- live checks
const heading = (text) => `<h2 drawable style="margin:0;width:300px;font:900 66px/1.04 system-ui,sans-serif;color:#000;text-align:left">${text}</h2>`;
const count = async (text) => { const f = await drawn(heading(text), 300, 80); const img = pixels(f), k = f.cv.width / 300; return { f, k, img, pts: place(img, k) }; };
const tests = [
  { name: 'Bulbs can be placed from the heading\'s picture', expect: 'pass', why: 'Draw a heading on a fixture, read a copy of its pixels and place bulbs along its strokes; every bulb should sit on ink',
    run: async () => {
      const { k, img, pts } = await count('HI'), onInk = pts.filter(([x, y]) => img.data[(Math.round(y * k) * img.width + Math.round(x * k)) * 4 + 3] > 110).length;
      return need(pts.length >= 6 && onInk === pts.length, `${pts.length} bulbs on "HI", ${onInk} of them on ink.`);
    } },
  { name: 'Editing the heading moves the bulbs', expect: 'pass', why: 'Place bulbs for "I", change the text to "HIH" and place them again from a new picture',
    run: async () => {
      const f = await drawn(heading('I'), 300, 80), k = f.cv.width / 300, a = place(pixels(f), k).length;
      f.el.textContent = 'HIH'; await tick(); await f.redraw(); await tick(); const b = place(pixels(f), k).length;
      return need(b > a * 2, `${a} bulbs on "I", ${b} on "HIH".`);
    } },
  { name: 'An edit raises a paint event that names the heading', expect: 'pass', why: 'Change the heading\'s text and read changedElements',
    run: async () => {
      const f = await drawn(heading('Noel'), 300, 80); await tick(); await tick();
      const got = await namedBy(f, () => { f.el.firstChild.data = 'Joy'; });
      return need(got?.includes(f.el), got ? `${got.length} element named, ${got.includes(f.el) ? 'the heading' : 'not the heading'}.` : 'No paint event named the heading.');
    } },
  { name: 'The light map tints the text under a red bulb', expect: 'pass', why: 'Draw black text on a cream card, multiply by a dim map with one red blob, and compare a lit pixel of card with an unlit one',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:60px;background:#f6efe2;font:16px Georgia">Dear everyone</div>', 200, 60, (ff) => {
        ff.ctx.drawElementImage(ff.el, 0, 0, 200, 60);
        const m = document.createElement('canvas'); m.width = 50; m.height = 15; const g = m.getContext('2d'); g.fillStyle = 'rgb(62,60,92)'; g.fillRect(0, 0, 50, 15); g.globalCompositeOperation = 'lighter'; g.drawImage(glow[0], -10, -15, 40, 40);
        ff.ctx.globalCompositeOperation = 'multiply'; ff.ctx.drawImage(m, 0, 0, 200, 60);
      });
      const { data, width } = pixels(f), k = f.cv.width / 200, px = (x, y) => [...data.slice((Math.round(y * k) * width + Math.round(x * k)) * 4, (Math.round(y * k) * width + Math.round(x * k)) * 4 + 3)];
      const lit = px(40, 50), dim = px(190, 50);
      return need(lit[0] > dim[0] + 60 && lit[0] > lit[2] + 40, `Under the red bulb rgb(${lit}), away from it rgb(${dim}).`);
    } },
];
runTests($('tests'), supported ? tests : []);
