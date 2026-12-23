// Little people who live in a page. They walk on the tops of the letters, sit on the buttons, read the
// paragraphs and hang on when the page scrolls. Where they can stand comes from the browser's own layout.
import { banner, runTests } from '/shared/support.js';
import { mount, put, supported, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, namedBy, frame as tick } from '/lib/check-kit.js';
import { drawPerson, newLook, snore } from './person.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('town'), page = $('page'), status = $('status');
const G = 900;                       // gravity, CSS pixels per second squared
const MAX = 30;

// #region map
// Every place a person can stand. Text gives one surface per line, and its height follows the tops of the
// letters, so they step up onto an "h" and down onto an "o". Buttons, the checkbox label and the floor are flat.
let map = { segs: [], chars: new Map(), floor: null, w: 0, h: 0 };
const metrics = new Map();
const measure = document.createElement('canvas').getContext('2d');
function inkTop(font, ch) {
  const key = font + '|' + ch;
  let m = metrics.get(key);
  if (m === undefined) {
    measure.font = font;
    const t = measure.measureText(ch);
    m = /\s/.test(ch) ? null : { top: t.fontBoundingBoxAscent - t.actualBoundingBoxAscent, asc: t.fontBoundingBoxAscent, desc: t.fontBoundingBoxDescent };
    metrics.set(key, m);
  }
  return m;
}
function buildMap() {
  const base = page.getBoundingClientRect();
  const segs = [], chars = new Map(), r = document.createRange();
  const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.parentElement.closest('button, label, .floor') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  let line = null;
  for (let n; (n = walk.nextNode());) {
    const cs = getComputedStyle(n.parentElement), font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const list = new Array(n.length).fill(null);
    for (let i = 0; i < n.length; i++) {
      r.setStart(n, i); r.setEnd(n, i + 1);
      const rects = r.getClientRects(), b = rects[rects.length - 1];
      if (!b || b.width < 0.5) continue;
      const m = inkTop(font, n.data[i]);
      // The box is the font's full height. The ink of this letter starts m.top below the font's ascent line.
      const pad = (b.height - (m ? m.asc + m.desc : b.height)) / 2;
      const c = { x0: b.left - base.left, x1: b.right - base.left, top: b.top - base.top, surf: m ? b.top - base.top + pad + m.top : null, node: n, i };
      if (!line || Math.abs(c.top - line.top) > 2 || c.x0 < line.x1 - 1 || c.x0 - line.x1 > 4) {
        line = { kind: 'text', x0: c.x0, x1: c.x1, top: c.top, chars: [] }; segs.push(line);
      }
      line.x1 = c.x1; line.chars.push(c); c.seg = line; list[i] = c;
    }
    chars.set(n, list);
  }
  for (const s of segs) {                                  // no standing on the spaces at either end
    const ink = s.chars.filter((c) => c.surf !== null);
    if (ink.length) { s.x0 = ink[0].x0; s.x1 = ink.at(-1).x1; s.y = Math.min(...ink.map((c) => c.surf)); } else s.dead = true;
  }
  const flat = (el, kind) => { const b = el.getBoundingClientRect(); return { kind, el, x0: b.left - base.left + 2, x1: b.right - base.left - 2, y: b.top - base.top }; };
  const live = segs.filter((s) => !s.dead);
  for (const el of page.querySelectorAll('button, label.tick')) live.push(flat(el, 'el'));
  const floor = flat(page.querySelector('.floor'), 'floor');
  live.push(floor);
  map = { segs: live, chars, floor, w: base.width, h: base.height };
}

/** Height of the surface at x, in the page's own CSS pixels. */
function surface(seg, x) {
  if (seg.kind !== 'text') return seg.y;
  const cs = seg.chars;
  let lo = 0, hi = cs.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cs[m].x1 < x) lo = m + 1; else hi = m; }
  const c = cs[lo];
  if (c.surf !== null) return c.surf;
  // A space: a straight line between the letters either side.
  let a = lo, b = lo;
  while (a > 0 && cs[a].surf === null) a--;
  while (b < cs.length - 1 && cs[b].surf === null) b++;
  const ya = cs[a].surf ?? cs[b].surf, yb = cs[b].surf ?? ya;
  const k = (x - cs[a].x1) / Math.max(1, cs[b].x0 - cs[a].x1);
  return ya + (yb - ya) * Math.min(1, Math.max(0, k));
}
function charAt(seg, x) {
  let best = null, d = Infinity;
  for (const c of seg.chars) { const e = Math.abs((c.x0 + c.x1) / 2 - x); if (e < d) { d = e; best = c; } }
  return best;
}
// #endregion map

// #region people
// A person's place in text is a live Range that ends just after the letter under their feet. The browser keeps
// a live Range up to date as the text changes, so typing in front of someone carries them along with the words.
const people = [];
let night = false, reading = true, shake = 0, nextId = 0;
const rand = (a, b) => a + Math.random() * (b - a);

function person(x, y, mode = 'air') {
  const p = { id: nextId++, x, y, vx: 0, vy: 0, dir: Math.random() < 0.5 ? -1 : 1, speed: rand(16, 26), mode, seg: null, t: 0, phase: rand(0, 6), angle: 0, lean: 0, leanV: 0, spin: 0, timer: rand(3, 9), grip: rand(320, 1000), brolly: false, word: null, range: document.createRange(), look: null };
  p.look = newLook(p.id + 1);
  people.push(p);
  return p;
}
function anchor(p) {
  if (p.seg?.kind !== 'text') return;
  const c = charAt(p.seg, p.x);
  if (c) { p.range.setStart(c.node, c.i + 1); p.dx = p.x - (c.x0 + c.x1) / 2; }
}
function land(p, seg) {
  p.seg = seg; p.mode = night ? 'sleep' : 'walk'; p.angle = 0; p.spin = 0; p.vx = 0; p.vy = 0; p.brolly = false; p.timer = rand(2, 7);
  p.y = surface(seg, p.x); p.squash = 0.25; anchor(p);
}
function launch(p, vx, vy, spin = rand(-9, 9)) {
  p.mode = 'air'; p.seg = null; p.vx = vx; p.vy = vy; p.spin = spin;
}
// After the text moves, put everyone back on the letter they were standing on. If it was deleted, they fall.
function reanchor() {
  for (const p of people) {
    if (!p.seg) continue;
    if (p.seg.kind === 'text') {
      const n = p.range.startContainer, list = map.chars.get(n), c = list?.[p.range.startOffset - 1];
      if (n.isConnected && c && !c.seg.dead) { p.seg = c.seg; p.x = (c.x0 + c.x1) / 2 + (p.dx ?? 0); p.y = surface(p.seg, p.x); }
      else launch(p, 0, -60, 0);
    } else {
      const same = map.segs.find((s) => s.el && s.el === p.seg.el) ?? (p.seg.kind === 'floor' ? map.floor : null);
      if (same) { p.seg = same; p.y = same.y; p.x = Math.min(same.x1, Math.max(same.x0, p.x)); } else launch(p, 0, -60, 0);
    }
  }
}
function jumpTo(p, seg, x) {
  const y = surface(seg, x), T = 0.42 + Math.abs(y - p.y) / 900;
  launch(p, (x - p.x) / T, (y - p.y) / T - 0.5 * G * T, 0);
  p.target = seg;
}
// At the end of a surface: drop to one below, hop up to one above, or turn round.
function endOfSeg(p) {
  const ahead = p.x + p.dir * 10, r = Math.random();
  const below = map.segs.filter((s) => s !== p.seg && ahead > s.x0 && ahead < s.x1 && s.y > p.y + 4).sort((a, b) => a.y - b.y)[0];
  const above = map.segs.filter((s) => s !== p.seg && ahead > s.x0 && ahead < s.x1 && s.y < p.y - 4 && s.y > p.y - 58).sort((a, b) => b.y - a.y)[0];
  if (p.seg.kind === 'el' && r < 0.45 && !night) { p.mode = 'sit'; p.timer = rand(4, 10); return; }
  if (below && r < 0.6) jumpTo(p, below, ahead);
  else if (above && r < 0.85) jumpTo(p, above, ahead);
  else p.dir *= -1;
}
function step(p, dt, hand) {
  p.t += dt; p.timer -= dt; p.squash = Math.max(0, (p.squash ?? 0) - dt);
  // The lean is a spring: the scroll pushes it, and it settles back.
  p.leanV += (-p.lean * 60 - p.leanV * 7) * dt; p.lean += p.leanV * dt;
  if (p.mode === 'air') {
    p.vy += G * dt * (p.brolly ? 0.12 : 1);
    if (p.brolly) p.vy = Math.min(p.vy, 55), p.vx = Math.sin(p.t * 1.7 + p.id) * 18;
    const y0 = p.y; p.x += p.vx * dt; p.y += p.vy * dt; p.angle += p.spin * dt;
    if (p.x < 6 || p.x > map.w - 6) { p.vx *= -0.6; p.x = Math.min(map.w - 6, Math.max(6, p.x)); }
    if (p.y < 18 && p.vy < 0 && !p.brolly) { p.vy *= -0.3; p.y = 18; }      // the top edge of the canvas
    if (p.vy > 0) {
      for (const s of map.segs) {
        if (p.x < s.x0 || p.x > s.x1) continue;
        const sy = surface(s, p.x);
        if (y0 <= sy + 1 && p.y >= sy) { p.y = sy; land(p, s); break; }
      }
      if (p.mode === 'air' && p.y > map.floor.y) { p.y = map.floor.y; land(p, map.floor); }
    }
    return;
  }
  p.angle *= Math.exp(-dt * 10);
  if (night) { p.mode = 'sleep'; return; }
  if (p.mode === 'sleep') { p.mode = 'walk'; p.timer = rand(1, 3); }
  // Someone's finger is near: face it and wave.
  const near = hand.on && Math.hypot(hand.x - p.x, hand.y - (p.y - 10)) < 70;
  if (near && p.mode !== 'sit') { p.mode = 'wave'; p.dir = hand.x > p.x ? 1 : -1; p.waved = 1.2; }
  if (p.mode === 'wave') { p.waved -= dt; if (p.waved <= 0 && !near) p.mode = 'walk'; return; }
  if (p.mode === 'hold') { if (p.timer <= 0) p.mode = 'walk'; return; }
  if (p.mode === 'sit') {
    p.phase += dt * 4;
    if (p.timer <= 0) { p.mode = 'walk'; p.dir *= -1; }
    return;
  }
  // Walking or reading
  if (p.timer <= 0) {
    const r = Math.random();
    if (reading && p.seg.kind === 'text' && r < 0.45) { p.mode = 'read'; p.timer = rand(6, 14); }
    else if (r < 0.6) { p.mode = 'stand'; p.timer = rand(1, 3); }
    else { p.mode = 'walk'; p.timer = rand(4, 9); if (r > 0.85) p.dir *= -1; }
  }
  if (p.mode === 'read' && !reading) p.mode = 'walk';
  if (p.mode === 'stand') { p.y = surface(p.seg, p.x); return; }
  const v = p.mode === 'read' ? 7 : p.speed;
  p.x += p.dir * v * dt; p.phase += dt * v * 0.42;
  if (p.x <= p.seg.x0 || p.x >= p.seg.x1) { p.x = Math.min(p.seg.x1, Math.max(p.seg.x0, p.x)); if (p.mode === 'read') p.dir *= -1; else endOfSeg(p); }
  if (p.seg) { const sy = surface(p.seg, p.x); p.y += (sy - p.y) * Math.min(1, dt * 24); anchor(p); }
  if (p.mode === 'read') readWord(p);
}
// #endregion people

// #region reading
// A reader leaves a highlighter mark on each word they walk over. The mark is a Range too, so it moves with the
// text, and it's painted under the page's picture so the ink stays on top.
const marks = [];
function readWord(p) {
  const n = p.range.startContainer, i = p.range.startOffset - 1, s = n.data;
  if (!s || /\s/.test(s[i] ?? ' ')) return;
  let a = i, b = i;
  while (a > 0 && /\S/.test(s[a - 1])) a--;
  while (b < s.length - 1 && /\S/.test(s[b + 1])) b++;
  const key = n.__id ?? (n.__id = Math.random());
  if (p.word === key + ':' + a) return;
  p.word = key + ':' + a;
  const r = document.createRange(); r.setStart(n, a); r.setEnd(n, b + 1);
  marks.push({ r, born: performance.now(), color: p.look.shirt, rects: null });
  if (marks.length > 60) marks.shift();
}
function markRects(m, base) {
  if (!m.rects) m.rects = [...m.r.getClientRects()].map((b) => [b.left - base.left, b.top - base.top, b.width, b.height]);
  return m.rects;
}
// #endregion reading

// #region loop
const hand = { on: false, x: 0, y: 0 };
let last = 0, lastTop = null, lastV = 0, stale = true, base = null, ticks = 0;
const stage = mount(canvas, (ctx, W, H, now) => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
  if (stale) { buildMap(); reanchor(); for (const m of marks) m.rects = null; base = page.getBoundingClientRect(); stale = false; }
  if (!people.length) for (let i = 0; i < 9; i++) person(rand(30, W - 30), rand(20, H * 0.7)).mode = 'air';
  // #region scroll
  // The canvas moves on the screen when the page scrolls. A person feels that as a push the other way. A small
  // push makes them lean and crouch; a big one throws them off whatever they're standing on.
  const top = canvas.getBoundingClientRect().top;
  if (lastTop !== null && dt > 0) {
    const v = Math.max(-2500, Math.min(2500, (top - lastTop) / dt)), kick = Math.max(-700, Math.min(700, (v - lastV) * 0.5));
    lastV += (v - lastV) * 0.5;
    if (Math.abs(kick) > 30 && !reducedMotion()) for (const p of people) {
      if (p.mode === 'air') { p.vy -= kick * 0.3; continue; }
      if (kick > p.grip) launch(p, rand(-60, 60), -Math.min(520, kick * 0.8));
      else { p.leanV += kick * 0.01 * (Math.random() < 0.5 ? -1 : 1); if (Math.abs(kick) > 120 && p.mode !== 'sleep') { p.mode = 'hold'; p.timer = 0.6; } }
    }
  }
  lastTop = top;
  // #endregion scroll
  const dts = reducedMotion() ? dt * 0.35 : dt;
  for (const p of people) step(p, dts, hand);

  let ox = 0, oy = 0;
  if (shake > 0) { shake -= dt; ox = Math.sin(now / 21) * 9 * shake; oy = Math.cos(now / 17) * 7 * shake; }
  ctx.fillStyle = '#fbf6ea'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(ox, oy);
  for (let i = marks.length - 1; i >= 0; i--) {            // highlighter, under the ink
    const m = marks[i], age = (now - m.born) / 1000;
    if (age > 14 || !m.r.toString().trim()) { marks.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, age * 3) * Math.min(1, (14 - age) / 4) * 0.42;
    ctx.fillStyle = m.color;
    for (const [x, y, w, h] of markRects(m, base)) { ctx.beginPath(); ctx.roundRect(x - 1, y + h * 0.42, w + 2, h * 0.5, 3); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  put(ctx, page, ox, oy, page.offsetWidth, page.offsetHeight);       // the page itself; its hit region moves with the shake
  ctx.save(); ctx.translate(ox, oy);
  if (night) {                                              // multiply keeps the ink dark and turns the paper blue
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#6f7fb8'; ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.globalCompositeOperation = 'source-over';
  }
  for (const p of people) {
    const pose = p.mode === 'air' ? (p.brolly ? 'brolly' : 'air') : p.mode === 'stand' ? 'stand' : p.mode;
    drawPerson(ctx, { ...p, pose, y: p.y + (p.squash ? 0 : 0) });
    if (p.mode === 'sleep') snore(ctx, p.x - 6 * p.dir, p.y, now / 1000 + p.id * 0.37);
  }
  ctx.restore();
  if (++ticks % 30 === 0) say();
  return true;
});
// The map is built again whenever the browser repaints the page: an edit, a font arriving, a resize.
canvas.addEventListener('paint', (e) => { if ([...(e.changedElements ?? [])].some((el) => el === page || page.contains(el))) stale = true; }, true);
// Typing makes the page taller. The canvas grows with it, so the buttons and the floor stay in reach. It stops at 1200 px
// so that the canvas doesn't get too big for a phone.
new ResizeObserver(() => { stale = true; if (!stage.plain) canvas.style.height = page.offsetHeight > 640 ? `${Math.min(1200, page.offsetHeight)}px` : ''; }).observe(page);
document.fonts?.ready.then(() => { stale = true; metrics.clear(); });
let said = '';
function say() {
  const n = people.length, r = people.filter((p) => p.mode === 'read').length, z = people.filter((p) => p.mode === 'sleep').length;
  const text = night ? `${n} people, ${z} asleep.` : `${n} people living in the page, ${r} reading.`;
  if (text !== said) status.textContent = said = text;
}
// #endregion loop

// #region hands
// The people have no hit region: they're only pixels. So a press always goes to the HTML under them, and they
// get out of the way after it. Someone sitting on the button you press gets thrown off it.
const local = (e) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
canvas.addEventListener('pointerdown', (e) => {
  const q = local(e);
  for (const p of people) {
    if (p.mode === 'air') continue;
    const on = p.seg?.el && p.seg.el.contains(e.target), d = Math.hypot(q.x - p.x, q.y - (p.y - 8));
    if (on && d < 80) launch(p, rand(-140, 140), rand(-420, -320), rand(-14, 14));
    else if (d < 12) launch(p, 0, -330, p.dir * Math.PI * 2 / 0.72);           // a backflip
    else if (d < 40) { p.dir = q.x > p.x ? -1 : 1; launch(p, p.dir * 90, -220, 0); }
  }
}, true);
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) { Object.assign(hand, local(e), { on: true }); } });
canvas.addEventListener('pointerleave', () => { hand.on = false; });
canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') hand.on = false; });
$('add').addEventListener('click', () => {
  if (people.length >= MAX) { $('add').textContent = 'The page is full'; return; }
  const p = person(rand(30, map.w - 30), -20); p.brolly = true;
});
$('night').addEventListener('click', (e) => { night = !night; e.currentTarget.textContent = night ? 'Wake up' : 'Bedtime'; say(); });
$('shake').addEventListener('click', () => { shake = 0.9; for (const p of people) if (p.mode !== 'air') launch(p, rand(-160, 160), rand(-460, -200)); });
$('read').addEventListener('change', (e) => { reading = e.target.checked; });
// #endregion hands

// #region checks
const tests = [
  { name: 'Range.getClientRects() gives each letter its own box in a drawable canvas', expect: 'pass', why: 'The map of where people can stand is built from one Range per character.',
    run: async () => { const f = await drawn('<p drawable style="margin:0;width:260px;font:24px system-ui">Hello town</p>', 260, 60); const n = f.el.firstChild, r = document.createRange(), xs = []; for (let i = 0; i < 5; i++) { r.setStart(n, i); r.setEnd(n, i + 1); xs.push(r.getBoundingClientRect().left); } return need(xs.every((x, i) => !i || x > xs[i - 1]), `x of H, e, l, l, o: ${xs.map((x) => Math.round(x - xs[0])).join(', ')} px.`); } },
  { name: 'measureText() says how high each letter\'s ink comes', expect: 'pass', why: 'People step up onto tall letters and down onto short ones.',
    run: async () => { const g = document.createElement('canvas').getContext('2d'); g.font = '24px system-ui'; const h = g.measureText('h').actualBoundingBoxAscent, o = g.measureText('o').actualBoundingBoxAscent; return need(h > o + 2 && o > 0, `Ink above the baseline: h ${h.toFixed(1)} px, o ${o.toFixed(1)} px.`); } },
  { name: 'A live Range moves along when text is typed in front of it', expect: 'pass', why: 'Each person\'s place is a Range just after the letter under their feet.',
    run: async () => { const f = await drawn('<p drawable style="margin:0;width:260px;font:20px system-ui">a quiet town</p>', 260, 50); const n = f.el.firstChild, r = document.createRange(); r.setStart(n, 3); n.insertData(0, 'once '); const moved = r.startOffset; n.insertData(r.startOffset, 'XY'); return need(moved === 8 && r.startOffset === 8, `Offset 3 became ${moved} after 5 letters went in front, and stayed ${r.startOffset} when letters went in right at it.`); } },
  { name: 'The paint event names the page when its text changes', expect: 'pass', why: 'That is when the map is rebuilt.',
    run: async () => { const f = await drawn('<p drawable style="margin:0;width:260px;font:20px system-ui">a quiet town</p>', 260, 50); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'a busy town'; }); return need(got?.includes(f.el), got ? `${got.length} element named.` : 'No paint event named it.'); } },
  { name: 'Pixels drawn over an element don\'t take its presses', expect: 'pass', why: 'The people are drawn on top of the buttons but have no hit region.',
    run: async () => { const f = await drawn('<button drawable style="margin:0;width:160px;height:60px">Press</button>', 200, 80, (k) => { k.ctx.drawElementImage(k.el, 0, 0, 160, 60); k.ctx.fillStyle = '#d9483b'; k.ctx.fillRect(40, 10, 80, 40); }); const b = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 80, b.top + 30); return need(hit === f.el, `elementFromPoint at the red block found ${hit?.localName ?? 'nothing'}.`); } },
  { name: 'Drawing the page somewhere else moves its hit region with it', expect: 'pass', why: 'Shake draws the page off its spot, and the buttons have to follow.',
    run: async () => { const f = await drawn('<button drawable style="margin:0;width:100px;height:40px">Press</button>', 220, 100, (k) => k.ctx.drawElementImage(k.el, 100, 50, 100, 40)); const b = f.cv.getBoundingClientRect(), there = document.elementFromPoint(b.left + 150, b.top + 70), home = document.elementFromPoint(b.left + 30, b.top + 15); return need(there === f.el && home !== f.el, `At the drawn spot: ${there?.localName ?? 'nothing'}. At its layout spot: ${home?.localName ?? 'nothing'}.`); } },
  { name: 'Typing that rewraps a paragraph changes the lines people stand on', expect: 'pass', why: 'A new line is a new surface; a line that goes away drops whoever was on it.',
    run: async () => { const f = await drawn('<p drawable style="margin:0;width:130px;font:18px system-ui">little people</p>', 140, 120); const n = f.el.firstChild, lines = () => { const r = document.createRange(), tops = new Set(); for (let i = 0; i < n.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects()[0]; if (b?.width) tops.add(Math.round(b.top)); } return tops.size; }; const before = lines(); n.insertData(0, 'many more '); await tick(); return need(lines() > before, `${before} line before, ${lines()} after.`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
