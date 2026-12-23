// A page built by a crane and three workers. Every part of the page is its own drawable element, so the paint event
// can say which part changed, and only that part gets the crew back.
import { banner, runTests } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, smooth, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, namedBy, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('site'), page = $('page'), status = $('status'), book = $('book');
const say = (t) => { status.textContent = t; };
const AX = 14, AY = 118, SIDE = 46, ROAD = 92;       // the page's corner, the crane's strip and the road along the bottom
let W = 372, H = 700, G = 600;                       // G is ground level

// #region parts
// A part is a drawable element inside the page. Its picture leaves out any part nested in it, so a panel and the
// things on it can go up separately. offsetTop is counted from the nearest part outside it, so add them up.
const parts = new Map();
const all = () => [page, ...page.querySelectorAll('[drawable]')];
const name = (el) => { const t = (el.getAttribute('aria-label') ?? (el.children.length && !el.matches('label') ? '' : el.textContent)).trim(); return el.localName + (t ? ` "${t.length > 18 ? `${t.slice(0, 16)}…` : t}"` : ''); };
function place(el) { let x = AX, y = AY; for (let e = el; e && e !== page; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; }
const signature = (el) => (el.matches('input') ? `${el.value}|${el.checked}` : '');
function words(el) {                                 // the words a part owns, not the ones in parts nested in it
  const out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.parentElement.closest('[drawable]') === el) for (const m of n.data.matchAll(/\S+/g)) out.push({ text: m[0], node: n, from: m.index });
  return out;
}
function boxes(el, list) {                           // where those words are, measured from the part's own corner
  const o = el.getBoundingClientRect(), r = document.createRange(), out = [];
  for (const w of list) { r.setStart(w.node, w.from); r.setEnd(w.node, w.from + w.text.length); const b = r.getBoundingClientRect(), last = out.at(-1), x = b.x - o.x, y = b.y - o.y; if (last && Math.abs(last.y - y) < 3 && x - last.x - last.w < 14) last.w = x + b.width - last.x; else out.push({ x, y, w: b.width, h: b.height }); }
  return out;
}
// #endregion parts

// #region tell
// What changed? Three things get asked. The paint event names the parts whose pictures changed. The MutationObserver
// says what was done to the DOM. The layout says what moved. Any one of them alone gets it wrong.
let records = [];
const observer = new MutationObserver((list) => { records.push(...list.filter((r) => r.attributeName !== 'drawable')); for (const r of list) for (const n of r.addedNodes) if (n.nodeType === 1 && n.parentElement?.matches('ul') && !n.hasAttribute('drawable')) n.setAttribute('drawable', ''); });
function inspect(named) {
  const now = all(), seen = new Set(now), told = records; records = [];
  for (const [el, p] of parts) if (!seen.has(el)) { parts.delete(el); if (p.up) { knock(p); log([page], told, `Wrecking ball for ${p.name}`); } }
  for (const el of now) {
    const at = place(el), p = parts.get(el);
    if (!p) { const q = { el, ...at, ox: 0, oy: 0, up: false, name: name(el), words: words(el).map((w) => w.text), sig: signature(el) }; parts.set(el, q); if (built) { lift(q); log([el], told, `Crane for ${q.name}`); } continue; }
    if (p.up && (at.x !== p.x || at.y !== p.y)) { p.ox += p.x - at.x; p.oy += p.y - at.y; }     // moved, not changed: slide it along
    Object.assign(p, at);
  }
  // A part is named along with everything it sits in, so only the innermost ones say anything.
  const inner = named.filter((el) => parts.has(el) && !named.some((o) => o !== el && el.contains(o)));
  const targets = new Set(told.map((r) => (r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest('[drawable]')).filter(Boolean));
  for (const el of new Set([...inner, ...targets])) {
    const p = parts.get(el); if (!p?.up) continue;
    const list = words(el), text = list.map((w) => w.text), sig = signature(el), style = told.some((r) => r.type === 'attributes' && r.target.closest?.('[drawable]') === el);
    if (text.join(' ') !== p.words.join(' ')) {      // find the words that differ, from both ends
      let a = 0, z = 0; while (a < text.length && text[a] === p.words[a]) a++; while (z < text.length - a && z < p.words.length - a && text.at(-1 - z) === p.words.at(-1 - z)) z++;
      const changed = list.slice(a, text.length - z);
      call(p, 'joiner', changed.length ? changed : list.slice(Math.max(0, a - 1), a), p.words); log(inner, told, `Joiner for ${changed.length || 'no'} word${changed.length === 1 ? '' : 's'} in ${p.name}`); p.words = text; p.name = name(el);
    } else if (sig !== p.sig) { p.sig = sig; call(p, 'polisher'); log(inner, told, `Polish for ${p.name}`); }
    else if (style && inner.includes(el)) { call(p, 'painter'); log(inner, told, `Painter for ${p.name}`); }
    else if (inner.includes(el) && !told.length && el !== page) idle(p);
  }
}
let ignored = 0;
function idle() { ignored++; $('ignored').textContent = ignored; }   // hover, a focus ring, a caret, or scrolling into view
let lastLine = null;
function log(named, told, crew) {
  const saw = [...new Set(told.map((r) => (r.type === 'attributes' ? `${r.attributeName} on ${r.target.localName}` : r.type)))].join(', ') || 'nothing', key = crew.replace(/\d+|".*"/g, '');
  const row = lastLine?.key === key && performance.now() - lastLine.t < 2500 ? lastLine.row : book.insertRow(0); row.replaceChildren();
  for (const t of [named.map((el) => name(el)).join(', ') || 'only the page', saw, crew]) row.insertCell().textContent = t;
  lastLine = { key, row, t: performance.now() }; while (book.rows.length > 5) book.deleteRow(-1);
}
// #endregion tell

// #region photo
// A copy of the finished page in a plain canvas. By the time you hear about a change the old picture has gone, so
// this is where the old paint and the thing being knocked down come from.
const photo = document.createElement('canvas'), pg = photo.getContext('2d');
function takePhoto() {
  const k = canvas.width / W, w = Math.round((W - SIDE) * k), h = Math.round((G - AY + 10) * k);
  if (photo.width !== w || photo.height !== h) { photo.width = w; photo.height = h; }
  pg.clearRect(0, 0, w, h); pg.drawImage(canvas, 0, -Math.round(AY * k));
  for (const p of parts.values()) p.shot = { x: p.x, y: p.y, w: p.w, h: p.h };
}
const fromPhoto = (ctx, r, x, y, w = r.w, h = r.h) => { const k = canvas.width / W; try { ctx.drawImage(photo, r.x * k, (r.y - AY) * k, r.w * k, r.h * k, x, y, w, h); } catch {} };
// #endregion photo

// #region crew
let built = false, jobs = [], balls = [], shards = [], dust = [], hook = { x: 300, y: 90, a: 0 }, fast = 1, scaffold = 1;
const crew = [60, 170, 280].map((x, i) => ({ x, y: 0, home: x, i, job: null, face: 1, step: 0, tone: ['#8d5a3b', '#f0c39a', '#5b3a29'][i] }));
function lift(p) { p.up = false; jobs.push({ kind: 'lift', p, t: 0, time: 0.95 }); }
function call(p, kind, list = null, old = null) {
  jobs = jobs.filter((j) => { if (j.p !== p || j.kind === 'lift') return true; if (j.who) j.who.job = null; return false; });   // still typing: start again
  jobs.push({ kind, p, list, t: 0, wait: kind === 'joiner' ? 0.9 : 0.15, time: kind === 'painter' ? 1.3 : 0.9, was: p.shot });
}
function knock(p) { if (!p.shot) return; const k = document.createElement('canvas'), s = canvas.width / W; k.width = Math.ceil(p.w * s); k.height = Math.ceil(p.h * s); k.getContext('2d').drawImage(photo, -p.shot.x * s, -(p.shot.y - AY) * s); balls.push({ p: { ...p }, pic: k, t: 0 }); }
const puff = (x, y, n) => { for (let i = 0; i < n; i++) dust.push({ x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 40, r: 3 + Math.random() * 6, t: 0 }); };
function start() {
  jobs = []; built = false; for (const w of crew) w.job = null; scaffold = 1; fast = 1.7;
  for (const el of all()) { const p = parts.get(el); if (!p) continue; p.ox = p.oy = 0; if (el === page) p.up = true; else { lift(p); park(canvas, el, W / 2, AY + 20); } }
  say('Building the page in tree order.'); if (reducedMotion()) finish(); stage.request();
}
function finish() { for (const j of jobs) if (j.who) j.who.job = null; jobs = []; for (const p of parts.values()) p.up = true; stage.request(); }
/** Move everybody on by dt seconds. */
function work(dt) {
  const first = jobs.find((j) => j.kind === 'lift');
  if (first) { first.t += dt * fast / first.time; if (first.t >= 1) { first.p.up = true; puff(first.p.x + first.p.w / 2, first.p.y + first.p.h, 7); jobs.splice(jobs.indexOf(first), 1); } }
  for (const j of jobs) {
    if (j.kind === 'lift') continue;
    if (j.wait > 0) { j.wait -= dt; continue; }
    if (!j.who) { const free = crew.filter((w) => !w.job); if (!free.length) continue; const x = spot(j).x; j.who = free.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]; j.who.job = j; }
    if (j.there) { j.t += dt / j.time; if (j.t >= 1) { j.done = true; j.who.job = null; puff(spot(j).x, spot(j).y, 4); } }
  }
  jobs = jobs.filter((j) => !j.done);
  for (const w of crew) {                            // along the ground, up the ladder, and back down again after
    const to = w.job ? spot(w.job) : { x: Math.min(w.home, W - 70), y: G }, high = G - to.y, near = Math.abs(w.x - to.x) < 2;
    if (!near && w.y > 0) w.y = Math.max(0, w.y - dt * 420);
    else if (!near) { const d = Math.sign(to.x - w.x) * Math.min(Math.abs(to.x - w.x), dt * 260); w.x += d; w.face = Math.sign(d); w.step += Math.abs(d); }
    else if (w.y !== high) { const d = Math.sign(high - w.y) * Math.min(Math.abs(high - w.y), dt * 340); w.y += d; w.step += Math.abs(d); }
    if (w.job) w.job.there = near && w.y === high;
  }
  for (const b of balls) { b.t += dt / 0.7; if (b.t >= 1 && !b.hit) { b.hit = true; const nx = Math.max(3, Math.round(b.p.w / 34)), ny = Math.max(1, Math.round(b.p.h / 22)); for (let i = 0; i < nx * ny; i++) { const x = i % nx, y = Math.floor(i / nx); shards.push({ b, x, y, nx, ny, px: b.p.x + (x + 0.5) * b.p.w / nx, py: b.p.y + (y + 0.5) * b.p.h / ny, vx: -40 - Math.random() * 190, vy: -Math.random() * 190, a: 0, va: (Math.random() - 0.5) * 9 }); } puff(b.p.x + b.p.w / 2, b.p.y + b.p.h / 2, 16); } }
  balls = balls.filter((b) => b.t < 1.7);
  for (const s of shards) { s.vy += 900 * dt; s.px += s.vx * dt; s.py += s.vy * dt; s.a += s.va * dt; if (s.py > G - 4 && s.vy > 0) { s.py = G - 4; s.vy *= -0.3; s.vx *= 0.5; s.va *= 0.4; } s.t = (s.t ?? 0) + dt; }
  shards = shards.filter((s) => s.t < 1.8);
  for (const d of dust) { d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; } dust = dust.filter((d) => d.t < 0.8);
  if (!first && !balls.length) { const k = 1 - Math.exp(-dt * 4); hook.x = lerp(hook.x, W - 74, k); hook.y = lerp(hook.y, 78, k); hook.a = 0; }
  let sliding = false; for (const p of parts.values()) for (const k of ['ox', 'oy']) if (p[k]) { p[k] *= Math.exp(-dt * 9); if (Math.abs(p[k]) < 0.4) p[k] = 0; sliding = true; }
  if (!built && !jobs.length) { built = true; fast = 1; say('Built. Edit any of the words, tick the box, or use the buttons.'); }
  const want = jobs.length || balls.length ? 1 : 0; scaffold += clamp(want - scaffold, -dt * 1.4, dt * 3);
  return Boolean(jobs.length || balls.length || shards.length || dust.length || sliding || scaffold > 0 || Math.abs(hook.y - 78) > 1 || crew.some((w) => w.y > 0 || Math.abs(w.x - Math.min(w.home, W - 70)) > 2));
}
function spot(j) { const p = j.p, b = j.list?.length ? (j.at ??= boxes(p.el, j.list))[0] : null; return b ? { x: Math.max(AX + 8, p.x + b.x - 9), y: p.y + b.y + b.h + 2 } : { x: clamp(p.x + p.w / 2, AX + 12, W - SIDE - 12), y: p.y + p.h + 2 }; }
// #endregion crew

// #region draw
const box = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
const line = (ctx, pts, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
const lattice = (ctx, x0, y0, x1, y1, t, c) => {     // a girder with its zigzag
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / t)), up = Math.abs(y1 - y0) > Math.abs(x1 - x0), at = (i, s) => (up ? [x0 + s * t / 2, lerp(y0, y1, i / n)] : [lerp(x0, x1, i / n), y0 + s * t / 2]);
  line(ctx, [at(0, -1), at(n, -1)], c, 2.4); line(ctx, [at(0, 1), at(n, 1)], c, 2.4); line(ctx, Array.from({ length: n + 1 }, (_, i) => at(i, i % 2 ? 1 : -1)), c, 1.3);
};
function scenery(ctx, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, G); sky.addColorStop(0, '#27435f'); sky.addColorStop(0.55, '#d98e62'); sky.addColorStop(1, '#f6cf94'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe9b8'; ctx.beginPath(); ctx.arc(W * 0.24, 66, 20, 0, 7); ctx.fill();
  for (let i = 0; i < W / 26 + 1; i++) { const h = 90 + (i * 73 % 120); box(ctx, i * 26 - 4, G - 160 - h, 25, h + 170, i % 2 ? '#8a5f62' : '#7a5560'); for (let k = 0; k < 7; k++) if ((i * 5 + k * 3) % 4 === 0) box(ctx, i * 26 + 3 + (k % 2) * 9, G - 150 - h + k * 24, 4, 6, '#f8d690'); }
  box(ctx, 0, G, W, H - G, '#6d4a34'); box(ctx, 0, G, W, 5, '#8e6343'); box(ctx, 0, G + 30, W, H - G - 30, '#3b3a3f');
  for (let x = 10; x < W; x += 48) box(ctx, x, G + 60, 24, 3, '#e8d9a8');
}
function lorry(ctx, left, t) {
  const x = Math.max(120, W - 190), y = G + 22;
  ctx.fillStyle = '#e2a321'; ctx.fillRect(x, y + 14, 120, 10); ctx.beginPath(); ctx.roundRect(x + 122, y - 14, 40, 38, 6); ctx.fill(); box(ctx, x + 140, y - 8, 17, 14, '#bfe0ea');
  for (let i = 0; i < Math.min(left, 12); i++) { const c = ['#b7352c', '#f7efdc', '#2e6b57', '#d8b26a'][i % 4]; box(ctx, x + 4 + (i % 3) * 38, y + 7 - Math.floor(i / 3) * 8, 36, 7, c); box(ctx, x + 4 + (i % 3) * 38, y + 13 - Math.floor(i / 3) * 8, 36, 1, '#0004'); }
  for (const k of [22, 46, 142]) { ctx.fillStyle = '#17171a'; ctx.beginPath(); ctx.arc(x + k, y + 27, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#9a9aa2'; ctx.beginPath(); ctx.arc(x + k, y + 27, 4, 0, 7); ctx.fill(); }
  return { x: x + 60, y: y - 12 };
}
function person(ctx, w) {
  const j = w.job, busy = j?.there, y = G - w.y, s = Math.sin(w.step / 5), climb = w.y > 1;
  if (climb || (j && Math.abs(w.x - spot(j).x) < 2)) { const top = j ? spot(j).y - 16 : y - 20; line(ctx, [[w.x - 7, G], [w.x - 6, top]], '#d9dde2', 2); line(ctx, [[w.x + 7, G], [w.x + 6, top]], '#d9dde2', 2); for (let k = G - 8; k > top; k -= 9) line(ctx, [[w.x - 7, k], [w.x + 7, k]], '#aeb4bd', 1.6); }
  ctx.save(); ctx.translate(w.x, y); ctx.scale(w.face || 1, 1); ctx.lineCap = 'round';
  line(ctx, [[-2, -11], [-2 - s * 4, 0]], '#26364d', 4); line(ctx, [[2, -11], [2 + s * 4, 0]], '#26364d', 4);
  ctx.fillStyle = '#f07a1a'; ctx.beginPath(); ctx.roundRect(-5.5, -23, 11, 13, 3); ctx.fill(); box(ctx, -5.5, -17, 11, 2.4, '#f6f3c0');
  const hit = busy ? Math.sin(j.t * (j.kind === 'joiner' ? 50 : 26)) : 0, hx = busy ? 7 + hit * 3 : 5, hy = busy ? -27 + hit * 6 : -13 + s * 2;
  line(ctx, [[3, -20], [hx, hy]], '#d9640c', 3.4); line(ctx, [[-3, -20], [-6, -13 - s * 2]], '#d9640c', 3.4);
  if (j?.kind === 'joiner') { line(ctx, [[hx, hy], [hx + 5, hy - 6]], '#8a5a2c', 2.2); box(ctx, hx + 2, hy - 10, 8, 4.5, '#5b616b'); }
  if (j?.kind === 'painter') { line(ctx, [[hx, hy], [hx + 3, hy - 12]], '#5b616b', 1.8); box(ctx, hx - 4, hy - 17, 14, 6, '#f4f4f4'); }
  if (j?.kind === 'polisher') { box(ctx, hx - 1, hy - 4, 7, 6, '#ffe27a'); }
  ctx.fillStyle = w.tone; ctx.beginPath(); ctx.arc(0, -27, 4.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#f7cf2b'; ctx.beginPath(); ctx.arc(0, -28, 5.2, Math.PI, 0); ctx.fill(); box(ctx, -6, -28.6, 13.5, 1.8, '#f7cf2b');
  ctx.restore();
}
let last = 0, firstPaint = true;
const stage = mount(canvas, (ctx, w, h, now) => {
  W = w; H = h; G = H - ROAD;
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0), named = pending; pending = [];
  if (firstPaint) { firstPaint = false; inspect([]); records = []; start(); } else inspect(named);
  const busy = work(dt); last = busy ? now : 0;
  scenery(ctx, now);
  // the steel: every part that isn't up yet is an outline to be filled
  const lifting = jobs.find((j) => j.kind === 'lift'), waiting = [...parts.values()].filter((p) => !p.up);
  if (scaffold > 0) { const top = lerp(G, AY - 14, smooth(scaffold)), r = W - SIDE + 5; ctx.save(); ctx.beginPath(); ctx.rect(0, top, W, G - top); ctx.clip(); for (const x of [AX - 8, AX + (r - AX) / 2, r]) line(ctx, [[x, AY - 14], [x, G]], '#aeb6bf', 3); for (let y = AY - 6; y < G; y += 76) { box(ctx, AX - 12, y, r - AX + 18, 4, '#a97b45'); line(ctx, [[AX - 8, y + 4], [r, y + 76]], '#8f97a166', 1.4); } ctx.restore(); }
  { const foot = AY + page.offsetHeight + (parts.get(page)?.oy ?? 0); for (let y = G - 8, i = 0; y > foot - 8; y -= 8, i++) for (let x = AX - (i % 2) * 9; x < AX + page.offsetWidth; x += 18) { const a = Math.max(AX, x), t = Math.max(y, foot); box(ctx, a, t, Math.min(x + 17, AX + page.offsetWidth) - a, y + 7 - t, (x + i) % 5 ? '#9c5a43' : '#87493a'); } }
  for (const p of parts.values()) {
    if (p.up) put(ctx, p.el, p.x + p.ox, p.y + p.oy, p.w, p.h);
    else if (p !== lifting?.p || p.el === page) { ctx.strokeStyle = '#5a5f6a88'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1); ctx.setLineDash([]); }
  }
  if (!jobs.length && !balls.length && !waiting.length && ![...parts.values()].some((p) => p.ox || p.oy)) takePhoto();
  for (const j of jobs) {                            // the bits being worked on
    const p = j.p;
    if (j.kind === 'painter' && j.was) { ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y + p.h * smooth(j.t), p.w, p.h); ctx.clip(); fromPhoto(ctx, j.was, p.x + p.ox, p.y + p.oy, p.w, p.h); ctx.restore(); }
    if (j.kind === 'joiner' && j.list.length) for (const b of j.there ? j.at : (j.at = boxes(p.el, j.list.filter((q) => q.node.isConnected && q.from + q.text.length <= q.node.data.length)))) {
      const x = p.x + p.ox + b.x - 3, y = p.y + p.oy + b.y - 1, bw = b.w + 6, bh = b.h + 2;
      if (j.there) { const drop = j.t > 0.8 ? (j.t - 0.8) * 5 : 0; ctx.save(); ctx.globalAlpha = 1 - drop; ctx.translate(x, y + drop * 14); for (let k = 0; k < bw; k += 13) { box(ctx, k, 0, Math.min(12, bw - k), bh, k % 26 ? '#c6924f' : '#b88040'); box(ctx, k + 5, 2, 2, 2, '#5d4020'); } ctx.restore(); }
      else { ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.strokeStyle = '#1b1b1b'; ctx.strokeRect(x, y, bw, bh); ctx.lineDashOffset = 6; ctx.strokeStyle = '#ffc91f'; ctx.strokeRect(x, y, bw, bh); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    }
    if (j.kind === 'polisher' && j.there) { ctx.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { const a = j.t * 6 + i * 1.6, r = 5 * Math.abs(Math.sin(j.t * 8 + i)), x = p.x + p.w * (0.5 + 0.42 * Math.cos(a)), y = p.y + p.h * (0.5 + 0.4 * Math.sin(a * 1.7)); ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r / 4, y - r / 4); ctx.lineTo(x + r, y); ctx.lineTo(x + r / 4, y + r / 4); ctx.lineTo(x, y + r); ctx.lineTo(x - r / 4, y + r / 4); ctx.lineTo(x - r, y); ctx.lineTo(x - r / 4, y - r / 4); ctx.fill(); } }
  }
  const pile = lorry(ctx, waiting.length, now), JY = 44, MX = W - 22;
  // #region crane
  lattice(ctx, MX, G + 4, MX, JY - 6, 15, '#e0a41b'); lattice(ctx, 6, JY, W + 4, JY, 11, '#e0a41b'); line(ctx, [[MX, JY - 34], [40, JY - 5]], '#a87a12', 1.4); line(ctx, [[MX, JY - 34], [W + 4, JY - 8]], '#a87a12', 1.4); lattice(ctx, MX, JY - 6, MX, JY - 34, 7, '#e0a41b'); box(ctx, MX - 24, JY + 7, 17, 17, '#f4c23a'); box(ctx, MX - 22, JY + 9, 9, 9, '#cfe8ef');
  let load = null, ball = balls.find((b) => b.t < 1.4);
  if (ball) { const p = ball.p, k = Math.min(ball.t, 1), a = lerp(1.0, 0, k * k) - (ball.t > 1 ? (ball.t - 1) * 1.2 : 0), len = p.y + p.h / 2 - JY; hook = { x: p.x + p.w / 2, y: JY + len }; const x = hook.x + Math.sin(a) * len * 0.7, y = JY + Math.cos(a) * len; line(ctx, [[hook.x, JY + 5], [x, y]], '#2b2b30', 2); const g = ctx.createRadialGradient(x - 6, y - 7, 2, x, y, 19); g.addColorStop(0, '#9aa0ab'); g.addColorStop(1, '#23252b'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill(); }
  else {
    if (lifting) {
      const p = lifting.p, t = lifting.t, fetch = smooth(t / 0.25), go = smooth((t - 0.25) / 0.65), size = lerp(Math.min(1, 100 / p.w), 1, smooth((t - 0.25) / 0.4)), tx = p.x + p.w / 2, ty = p.y;
      if (!lifting.from) lifting.from = { ...hook };
      const x = t < 0.25 ? lerp(lifting.from.x, pile.x, fetch) : lerp(pile.x, tx, go), up = Math.sin(clamp((t - 0.25) / 0.65) * Math.PI) * 26, y = t < 0.25 ? lerp(lifting.from.y, pile.y, fetch) : lerp(pile.y, ty, go) - up;
      hook = { x, y: Math.max(JY + 22, y - 16), a: Math.sin(t * 17) * 0.07 * (1 - smooth((t - 0.7) / 0.25)) };
      if (t > 0.25) load = { p, x, y, size };
    }
    ctx.save(); ctx.translate(hook.x, JY + 5); box(ctx, -8, -4, 16, 6, '#30323a'); line(ctx, [[0, 0], [0, hook.y - JY - 12]], '#2b2b30', 1.6); ctx.restore();
    ctx.save(); ctx.translate(hook.x, hook.y); box(ctx, -5, -8, 10, 9, '#f4c23a'); ctx.strokeStyle = '#2b2b30'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 5, 4, -1.2, 2.8); ctx.stroke(); ctx.restore();
    if (load) { const { p, size } = load, w2 = p.w * size, hang = load.y; ctx.save(); ctx.translate(load.x, hook.y + 6); ctx.rotate(hook.a); line(ctx, [[-w2 / 2 + 4, hang - hook.y - 6], [0, 0], [w2 / 2 - 4, hang - hook.y - 6]], '#3a3a40', 1.3); ctx.shadowColor = '#0006'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 6; put(ctx, p.el, -w2 / 2, hang - hook.y - 6, w2, p.h * size); ctx.restore(); }
  }
  // #endregion crane
  for (const s of shards) { const { b, nx, ny } = s, sw = b.pic.width / nx, sh = b.pic.height / ny; ctx.save(); ctx.globalAlpha = clamp((1.8 - s.t) * 2); ctx.translate(s.px, s.py); ctx.rotate(s.a); ctx.drawImage(b.pic, s.x * sw, s.y * sh, sw, sh, -b.p.w / nx / 2, -b.p.h / ny / 2, b.p.w / nx, b.p.h / ny); ctx.restore(); }
  for (const b of balls) if (b.t < 1) ctx.drawImage(b.pic, b.p.x, b.p.y, b.p.w, b.p.h);
  for (const p of crew) person(ctx, p);
  for (const d of dust) { ctx.globalAlpha = 0.5 * (1 - d.t / 0.8); ctx.fillStyle = '#e9d8b8'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (1 + d.t * 2), 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
  fit();
  return busy;
});
// The event's list has to be read before the stage draws, so this listener is added in the capture phase.
let pending = [];
canvas.addEventListener('paint', (e) => { pending.push(...(e.changedElements ?? [])); }, { capture: true });
/** A page that has grown needs a taller site. */
function fit() { const want = Math.max(700, AY + page.offsetHeight + ROAD); if (canvas.clientHeight !== want) setTimeout(() => { canvas.style.height = `${want}px`; }); }
// #endregion draw

// #region edits
const RULES = ['Mince pies are for Father Christmas', 'One photo each, please', 'Wellies off at the door', 'No pulling the beard'];
let rule = 0, price = 4;
$('add').addEventListener('click', () => { if ($('rules').children.length > 6) return say('That\'s as tall as this one goes.'); const li = document.createElement('li'); li.textContent = RULES[rule++ % RULES.length]; $('rules').insertBefore(li, $('rules').children[1] ?? null); });
$('remove').addEventListener('click', () => { const li = $('rules').children[1] ?? $('rules').children[0]; if (li) li.remove(); else say('There are no rules left to knock down.'); });
$('word').addEventListener('click', () => { const n = $('price').firstChild; price = price === 4 ? 6 : 4; if (n) n.data = n.data.replace(/£\d+/, `£${price}`); });
const PAINT = ['#2e6b57', '#7a3fa0', '#c9541f', '#1f5fa8']; let coat = 0;
$('paint').addEventListener('click', () => { $('join').style.background = PAINT[++coat % PAINT.length]; });
$('again').addEventListener('click', start);
$('page').addEventListener('submit', (e) => { e.preventDefault(); $('join').textContent = $('who').value ? `See you soon, ${$('who').value}` : 'You\'re in the queue'; });
page.addEventListener('focusin', () => { if (!built) finish(); });       // don't make anyone wait for the crane to type
if (!stage.plain) { observer.observe(page, { subtree: true, childList: true, characterData: true, attributes: true }); document.fonts?.ready.then(() => stage.request()); }
// #endregion edits

// #region checks
const PAGE = '<article drawable style="position:relative;width:200px;background:#eee"><h3 drawable style="margin:0">Title</h3><section drawable style="margin:0;padding:4px"><p drawable style="margin:0">Some words</p><input drawable value="a" style="width:80px"></section></article>';
const ids = (f, list) => (list ?? []).map((el) => el.localName).join(', ') || 'nothing';
async function bed() { const f = await drawn(PAGE, 220, 140, (g) => { for (const el of [g.cv.firstElementChild, ...g.cv.querySelectorAll('article [drawable]')]) { let x = 0, y = 0; for (let e = el; e && e !== g.cv.firstElementChild; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } g.ctx.drawElementImage(el, x, y, el.offsetWidth, el.offsetHeight); } }); f.q = (s) => f.cv.querySelector(s); return f; }
const both = async (f, change) => { let said = []; const m = new MutationObserver((l) => said.push(...l)); m.observe(f.el, { subtree: true, childList: true, characterData: true, attributes: true }); const named = await namedBy(f, change, 700); said.push(...m.takeRecords()); m.disconnect(); return { named: named ?? [], said }; };
const tests = [
  { name: 'The paint event names the nested part whose text changed, and the parts it sits in', expect: 'pass', why: 'This is how the crew knows where to go.',
    run: async () => { const f = await bed(), r = await both(f, () => { f.q('p').firstChild.data = 'Other words'; }), n = r.named.map((e) => e.localName); return need(n.includes('p') && n.includes('section') && !n.includes('h3') && !n.includes('input'), `Changed the paragraph. Named: ${ids(f, r.named)}.`); } },
  { name: 'Typing in a field reaches the paint event and not the MutationObserver', expect: 'pass', why: 'A field\'s value isn\'t in the DOM tree, so there\'s no record of it.',
    run: async () => { const f = await bed(), r = await both(f, () => { f.q('input').value = 'typed'; }); return need(r.named.includes(f.q('input')) && !r.said.length, `Named: ${ids(f, r.named)}. Mutation records: ${r.said.length}.`); } },
  { name: 'A change you can\'t see reaches the MutationObserver and not the paint event', expect: 'pass', why: 'Nobody gets sent out for a data attribute.',
    run: async () => { const f = await bed(), r = await both(f, () => { f.q('p').dataset.note = '1'; }); return need(r.said.length === 1 && !r.named.length, `Mutation records: ${r.said.length}. Named: ${ids(f, r.named)}.`); } },
  { name: 'A part that only moved isn\'t named', expect: 'pass', why: 'Growing the heading pushes the section down. The section has to be slid along by the layout check.',
    run: async () => { const f = await bed(), y = f.q('section').offsetTop, r = await both(f, () => { f.q('h3').style.height = '50px'; }), n = r.named.map((e) => e.localName); return need(n.includes('h3') && !n.includes('section') && f.q('section').offsetTop > y, `The section moved ${f.q('section').offsetTop - y} px. Named: ${ids(f, r.named)}.`); } },
  { name: 'A part\'s picture leaves out the parts nested in it', expect: 'pass', why: 'A panel can go up before the things that hang on it.',
    run: async () => { const f = await drawn('<article drawable style="width:100px;height:60px;background:rgb(0,160,0)"><p drawable style="margin:0;width:100px;height:60px;background:rgb(200,0,0)"></p></article>', 120, 80), d = pixels(f).data, i = (30 * f.cv.width + 50) * 4; return need(d[i + 1] === 160 && d[i] === 0, `Drew only the article. The pixel under the paragraph is rgb(${[...d.slice(i, i + 3)]}).`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
