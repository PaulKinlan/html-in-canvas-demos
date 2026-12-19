// A switch that turns itself back off. The switch is a native checkbox with role="switch", drawn by a 2D
// canvas. When it's on, a cat's paw comes in from the side of the canvas and pushes the thumb back. The paw
// is a drawing, and over it the page draws an empty <button> with no alpha, so a tap on the paw shoos the cat.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, hitOnly, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), sw = $('sw'), power = $('power'), paw = $('paw'), say = $('say'), status = $('status');

// #region model
// pos is where the thumb is drawn, 0 off and 1 on. The cat has one of five moods.
const cat = { mood: 'away', x: 1, t: 0, wait: 0, shoos: 0, pushes: 0, push: 0, strain: 0, blink: 0, gaveUp: 0 };
let pos = 0, held = false, lastPaint = 0, box = { x: 0, y: 0, w: 0, h: 0 }, run = null;

function setPos(p) {
  p = clamp(p);
  if (Math.abs(p - pos) < 0.001) return;
  pos = p;
  sw.style.setProperty('--pos', pos.toFixed(3));   // moves the thumb, which raises a paint event
}
// How long the cat waits before it comes, in seconds. A cat you have shooed comes back faster.
const patience = () => Math.max(0.25, 0.9 - cat.shoos * 0.15) + Math.random() * 0.5;

function step(dt) {
  const on = power.checked;
  // The thumb goes where the checkbox says, unless the paw is pushing it.
  if (cat.mood !== 'pushing') setPos(pos + ((on ? 1 : 0) - pos) * (1 - Math.exp(-dt * 16)));
  switch (cat.mood) {
    case 'away':
      if (on && !cat.gaveUp) { cat.wait -= dt; if (cat.wait <= 0) cat.mood = 'coming'; }
      cat.x = Math.min(1, cat.x + dt * 3);
      break;
    case 'coming': {
      if (!on) { cat.mood = 'leaving'; break; }
      cat.x = Math.max(0, cat.x - dt * (1.6 + cat.shoos * 0.5));
      if (cat.x === 0) { cat.mood = 'pushing'; cat.push = 0; }
      break;
    }
    case 'pushing': {
      if (!on) { cat.mood = 'leaving'; break; }
      // A finger held on the switch holds the thumb where it is, and the paw strains against it.
      if (held) { cat.strain = Math.min(1, cat.strain + dt * 2); break; }
      cat.strain = Math.max(0, cat.strain - dt * 4);
      cat.push = Math.min(1, cat.push + dt * (1.3 + cat.shoos * 0.4));
      setPos(1 - cat.push * cat.push * (3 - 2 * cat.push));
      if (cat.push >= 1) {
        // Unchecking from script fires no change event, so the page says what happened itself.
        power.checked = false; cat.pushes++;
        say.value = `The cat turned the lamp off. That's ${cat.pushes} ${cat.pushes === 1 ? 'time' : 'times'}.`;
        cat.mood = 'leaving';
      }
      break;
    }
    case 'leaving':
      cat.x = Math.min(1, cat.x + dt * 2.2);
      if (cat.x === 1) { cat.mood = 'away'; cat.wait = patience(); }
      break;
    case 'shooed':
      cat.x = Math.min(1, cat.x + dt * 4);
      if (cat.x === 1) { cat.mood = 'away'; cat.wait = cat.gaveUp ? 1e9 : 1.6 + Math.random(); }
      break;
  }
  if (cat.gaveUp) { cat.gaveUp = Math.max(0, cat.gaveUp - dt); if (!cat.gaveUp) { cat.shoos = 0; cat.wait = patience(); } }
  cat.blink = (cat.blink + dt) % 3.6;
  return on || cat.mood !== 'away' || Math.abs(pos - (on ? 1 : 0)) > 0.002;
}
// #endregion model

// Where the thumb's right edge is, in canvas units. The paw stops there.
function thumbEdge() {
  const track = power.getBoundingClientRect(), label = sw.getBoundingClientRect();
  const left = track.left - label.left, top = track.top - label.top;
  const thumb = track.height - 8;
  return { x: box.x + left + 4 + pos * (track.width - thumb - 8) + thumb, y: box.y + top + track.height / 2 };
}

// #region paint
function drawLamp(ctx, w, h) {
  const lx = w * 0.28, glow = pos;
  // The room: dark when off, warm when on.
  ctx.fillStyle = `rgb(${lerp(22, 58, glow)},${lerp(24, 44, glow)},${lerp(34, 30, glow)})`;
  ctx.fillRect(0, 0, w, h);
  if (glow > 0.01) {
    const g = ctx.createRadialGradient(lx, 70, 6, lx, 70, Math.max(w, h) * 0.9);
    g.addColorStop(0, `rgba(255,214,140,${0.75 * glow})`);
    g.addColorStop(0.35, `rgba(255,170,90,${0.25 * glow})`);
    g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  // Cord, shade and bulb.
  ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, 40); ctx.stroke();
  ctx.fillStyle = '#2d3a35';
  ctx.beginPath(); ctx.moveTo(lx - 10, 40); ctx.lineTo(lx + 10, 40); ctx.lineTo(lx + 34, 66); ctx.lineTo(lx - 34, 66); ctx.closePath(); ctx.fill();
  ctx.fillStyle = glow > 0.05 ? `rgba(255,236,180,${0.4 + 0.6 * glow})` : '#555';
  ctx.beginPath(); ctx.arc(lx, 68, 9, 0, Math.PI); ctx.fill();
}

function drawCat(ctx, w, h, edge) {
  if (cat.x >= 1) return null;
  const reach = edge.x + 6;                       // the paw pad rests on the thumb's edge
  const tipX = lerp(reach, w + 60, cat.x * cat.x) + (cat.strain ? Math.sin(performance.now() / 30) * 2 * cat.strain : 0);
  const tipY = edge.y;
  // The head peeks up from the bottom right corner. Its eyes follow the thumb.
  const rise = 1 - Math.min(1, cat.x * 1.4), hx = w - 70, hy = h + 30 - 70 * rise;
  ctx.save();
  ctx.fillStyle = '#d9823b';
  ctx.beginPath(); ctx.ellipse(hx, hy, 62, 54, 0, 0, Math.PI * 2); ctx.fill();
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + s * 22, hy - 40); ctx.lineTo(hx + s * 52, hy - 74); ctx.lineTo(hx + s * 56, hy - 26); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = '#f2b8a0';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + s * 30, hy - 40); ctx.lineTo(hx + s * 49, hy - 64); ctx.lineTo(hx + s * 50, hy - 36); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = '#a85a22'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const dx of [-14, 0, 14]) { ctx.beginPath(); ctx.moveTo(hx + dx, hy - 52); ctx.lineTo(hx + dx * 0.7, hy - 36); ctx.stroke(); }
  const angry = cat.mood === 'shooed', sleepy = cat.gaveUp > 0, blink = cat.blink > 3.45;
  for (const s of [-1, 1]) {
    const ex = hx + s * 22, ey = hy - 12;
    if (angry || sleepy || blink) {
      ctx.strokeStyle = '#2a1608'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(ex - 9, ey + (angry ? -3 * s : 0)); ctx.lineTo(ex + 9, ey + (angry ? 3 * s : 0)); ctx.stroke();
    } else {
      ctx.fillStyle = '#f7e9a8'; ctx.beginPath(); ctx.ellipse(ex, ey, 10, 12, 0, 0, Math.PI * 2); ctx.fill();
      const a = Math.atan2(edge.y - ey, edge.x - ex);
      ctx.fillStyle = '#1b1205'; ctx.beginPath(); ctx.ellipse(ex + Math.cos(a) * 4, ey + Math.sin(a) * 4, 3.5, 9, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = '#b5485a'; ctx.beginPath(); ctx.moveTo(hx - 6, hy + 6); ctx.lineTo(hx + 6, hy + 6); ctx.lineTo(hx, hy + 13); ctx.closePath(); ctx.fill();
  if (sleepy) { ctx.fillStyle = '#f5f0e0'; ctx.font = '600 18px system-ui, sans-serif'; ctx.fillText('z z', hx + 40, hy - 70); }

  // The arm: a thick ginger stroke with stripes, then the paw with its pads facing the switch.
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d9823b'; ctx.lineWidth = 34;
  const ax = w + 40, ay = tipY + 26;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + tipX) / 2 + 10, ay + 6, tipX + 18, tipY); ctx.stroke();
  ctx.strokeStyle = '#a85a22'; ctx.lineWidth = 5;
  for (let i = 1; i <= 4; i++) {
    const t = i / 5, x = lerp(tipX + 30, ax, t), y = lerp(tipY + 2, ay, t);
    if (x > w + 20) continue;
    ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.lineTo(x + 6, y + 13); ctx.stroke();
  }
  ctx.fillStyle = '#e08d45';
  ctx.beginPath(); ctx.ellipse(tipX + 14, tipY, 20, 24, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2a0a8';
  ctx.beginPath(); ctx.ellipse(tipX + 10, tipY + 4, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
  for (const [dx, dy] of [[-2, -15], [-6, -4], [-6, 8], [-2, 17]]) { ctx.beginPath(); ctx.ellipse(tipX + 4 + dx + 6, tipY + dy, 3.6, 4.2, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  // The box that takes a tap on the paw and the arm behind it.
  return { x: tipX - 8, y: tipY - 30, w: Math.max(40, w - tipX + 8), h: 64 };
}

const stage = mount(bench, (ctx, w, h, now) => {
  const gap = lastPaint ? now - lastPaint : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; lastPaint = now;
  const again = step(reducedMotion() ? 1 : dt);
  box = { x: Math.round((w - sw.offsetWidth) / 2) - 20, y: Math.round(h * 0.56 - sw.offsetHeight / 2), w: sw.offsetWidth, h: sw.offsetHeight };
  drawLamp(ctx, w, h);
  put(ctx, sw, box.x, box.y, box.w, box.h);
  const hit = drawCat(ctx, w, h, thumbEdge());
  // The paw's button is drawn last, with no alpha, so it takes a tap on the paw.
  if (hit) hitOnly(ctx, paw, hit.x, hit.y, hit.w, hit.h);
  else park(bench, paw);
  const out = !hit;
  if (paw.inert !== out) paw.inert = out;
  if (run) { const t = performance.now(); run.gap = Math.max(run.gap, t - run.last); run.last = t; run.paints++; }
  return again;
});
// #endregion paint

// #region input
power.addEventListener('change', () => {
  if (power.checked) {
    cat.wait = cat.gaveUp ? 1e9 : patience();
    say.value = cat.gaveUp ? 'The lamp is on. The cat is asleep.' : 'The lamp is on.';
    begin();
  } else say.value = 'You turned the lamp off.';
  if (stage.plain && power.checked && !cat.gaveUp) setTimeout(() => { if (!power.checked) return; power.checked = false; cat.pushes++; say.value = 'The cat turned the lamp off.'; }, 1200);
  stage.request();
});
// A finger held on the switch holds the thumb.
sw.addEventListener('pointerdown', () => { held = true; });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { held = false; stage.request(); });

paw.addEventListener('click', () => {
  if (cat.mood === 'away') return;
  cat.mood = 'shooed'; cat.shoos++; cat.strain = 0;
  if (power.checked) setPos(1);
  if (cat.shoos >= 4) { cat.gaveUp = 14; say.value = 'The cat gave up and went to sleep. The lamp stays on for a while.'; }
  else say.value = cat.shoos === 1 ? 'You shooed the cat.' : `You shooed the cat ${cat.shoos} times. It comes back faster.`;
  if (paw.contains(document.activeElement)) power.focus({ preventScroll: true });
  stage.request();
});
// #endregion input

function begin() { const t = performance.now(); run = { began: t, last: t, paints: 0, gap: 0 }; }
setInterval(() => {
  if (!run || cat.mood !== 'away' || power.checked) return;
  const ms = run.last - run.began, rate = ms > 0 ? Math.round(run.paints / ms * 1000) : 0;
  if (run.paints > 10) {
    status.textContent = `Last round: ${run.paints} paints in ${(ms / 1000).toFixed(2)} s (${rate} a second), longest gap ${Math.round(run.gap)} ms.`;
    window.__gfx?.report?.('useless-switch', status.textContent, { paints: run.paints, ms: Math.round(ms), rate, longest: Math.round(run.gap) });
  }
  run = null;
}, 500);
if (stage.plain) status.textContent = 'Without the API the switch is plain HTML, and the cat turns it off after a second without being drawn.';
window.__switch = { cat, get pos() { return pos; }, thumbEdge };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const HTML = '<label id="fl" drawable style="display:inline-block;padding:10px;background:#eee"><input id="fi" type="checkbox" role="switch" style="width:120px;height:60px;margin:0"></label><button id="fb" drawable aria-label="paw" style="all:revert;width:80px;height:60px;opacity:1"></button>';
async function fixture() {
  const f = fixtureCanvas(testStage(), HTML, 240, 140);
  f.l = f.cv.querySelector('#fl'); f.i = f.cv.querySelector('#fi'); f.b = f.cv.querySelector('#fb');
  await frame(); await frame();
  return f;
}
async function paintOnce(f, draw) {
  await new Promise((resolve) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f.ctx); resolve(); }, { once: true }); f.cv.requestPaint(); });
  await frame();
  f.l.toggleAttribute('data-x'); f.b.toggleAttribute('data-x');
}
const at = (f, x, y) => { const r = f.cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
const tests = [
  { name: 'An empty button drawn last with no alpha takes a tap over the switch', expect: 'pass', why: 'Draw the label with the switch, then an empty button over its right half with globalAlpha 0, and hit test there',
    run: async () => {
      const f = await fixture();
      await paintOnce(f, (c) => { c.drawElementImage(f.l, 10, 10, f.l.offsetWidth, f.l.offsetHeight); c.globalAlpha = 0; c.drawElementImage(f.b, 90, 10, 80, 60); });
      const over = at(f, 110, 40), left = at(f, 40, 40);
      return need(over === f.b && left === f.i, `Over the paw: ${name(over)}. Left of it: ${name(left)}.`);
    } },
  { name: 'Parking the paw gives the tap back to the switch', expect: 'pass', why: 'The same draw, then updateElementGeometry() shrinks the button to a point',
    run: async () => {
      const f = await fixture();
      await paintOnce(f, (c) => { c.drawElementImage(f.l, 10, 10, f.l.offsetWidth, f.l.offsetHeight); c.globalAlpha = 0; c.drawElementImage(f.b, 90, 10, 80, 60); });
      park(f.cv, f.b, 230, 130); f.b.toggleAttribute('data-y');
      await frame();
      const hit = at(f, 110, 40);
      return need(hit === f.i, `At the paw's old place: ${name(hit)}.`);
    } },
  { name: 'A custom property that moves the thumb raises a paint event', expect: 'pass', why: 'Set --pos on a drawn label whose child reads it in a transform, and wait for paint',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<label id="fl" drawable style="display:block;width:120px;height:40px;background:#ddd"><span style="display:block;width:30px;height:30px;background:#333;transform:translateX(calc(var(--pos,0) * 80px))"></span></label>', 200, 80);
      const l = f.cv.querySelector('#fl');
      await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(l, 0, 0, 120, 40); r(); }, { once: true }); f.cv.requestPaint(); });
      await frame();
      await frame();
      const t0 = performance.now();
      const painted = new Promise((r) => { f.cv.addEventListener('paint', () => r(true), { once: true }); setTimeout(() => r(false), 600); });
      l.style.setProperty('--pos', '1');
      const got = await painted;
      return need(got, got ? `A paint event came ${Math.round(performance.now() - t0)} ms after the change.` : 'No paint event within 600 ms.');
    } },
  { name: 'Unchecking the switch from script fires no change event', expect: 'pass', why: 'Set checked to true and then false on a drawn checkbox, and listen for input and change',
    run: async () => {
      const f = await fixture();
      let events = 0;
      f.i.addEventListener('change', () => events++); f.i.addEventListener('input', () => events++);
      f.i.checked = true; f.i.checked = false;
      await frame();
      return need(events === 0, `${events} events. The page has to announce the cat's move itself.`);
    } },
];
runTests($('tests'), supported ? tests : []);
