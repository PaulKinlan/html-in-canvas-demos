// Proofreading marks as edits. A real contenteditable article is drawn by a 2D canvas on a sheet turned a
// little on the desk. Strokes drawn over it with a finger are read as proofreader's marks, and each mark
// edits the real text: strike through to delete, underline to make bold, circle to select, a caret to put the
// cursor in, a long line down or up to move a paragraph.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('pm-desk'), paper = $('pm-paper'), say = $('pm-say'), status = $('pm-status');
const TURN = (-2.2 * Math.PI) / 180;

// #region paper
// The sheet's matrix: centred on the desk, turned by TURN. Everything the article draws goes through it, and
// so does its hit box, so a tap or a caret lands on the letter under the finger.
function sheet(w, h) {
  return new DOMMatrix().translate(w / 2, h / 2 + 4).rotate((TURN * 180) / Math.PI).translate(-paper.offsetWidth / 2, -paper.offsetHeight / 2);
}
// The desk grows with the article, so a long article can still be reached, up to 1,400 px (about 4 megapixels
// on a phone at 412 px wide).
function fitDesk() {
  const need = Math.min(1400, Math.max(560, Math.ceil(paper.offsetHeight + 70 + paper.offsetWidth * Math.abs(Math.sin(TURN)))));
  if (desk.style.height !== need + 'px') desk.style.height = need + 'px';
}
fitDesk();
// #endregion paper

// #region words
// Every word in the article as a Range with its rectangles. getClientRects() of text inside a drawn element is
// in drawn space (turned with the sheet), which is the same space as the strokes, so no inverse is needed.
function words() {
  const out = [], walk = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (const m of n.data.matchAll(/\S+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const box = r.getBoundingClientRect();
      if (box.width) out.push({ range: r, box, text: m[0], p: n.parentElement.closest('p, h2') });
    }
  }
  return out;
}
// #endregion words

// #region marks
// A stroke is a list of points in client coordinates. Its shape is judged in the sheet's own frame (turned
// back by TURN) so that "flat" means flat along the lines of text.
function shape(pts) {
  const c = Math.cos(-TURN), s = Math.sin(-TURN);
  const q = pts.map(([x, y]) => [x * c - y * s, x * s + y * c]);
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  let len = 0, flips = 0, dir = 0;
  for (let i = 1; i < q.length; i++) {
    const dx = q[i][0] - q[i - 1][0]; len += Math.hypot(dx, q[i][1] - q[i - 1][1]);
    if (Math.abs(dx) > 2) { const d = Math.sign(dx); if (dir && d !== dir) flips++; dir = d; }
  }
  const close = Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]);
  const top = q.reduce((a, p, i) => (p[1] < q[a][1] ? i : a), 0);
  return { w, h, len, flips, close, q, top };
}
function classify(pts) {
  const k = shape(pts);
  if (k.len < 8) return { kind: 'tap' };
  if (k.len > 70 && k.close < k.len * 0.22 && k.w > 18 && k.h > 12) return { kind: 'circle' };
  if (k.flips >= 3 && k.h < 46) return { kind: 'scribble' };
  // A caret: up to a peak and down again, narrow, both ends well below the peak.
  const peak = k.q[k.top], a = k.q[0], b = k.q.at(-1);
  if (k.w < 60 && k.top > 0 && k.top < k.q.length - 1 && a[1] - peak[1] > 9 && b[1] - peak[1] > 9 && a[0] < peak[0] && b[0] > peak[0]) return { kind: 'caret', at: pts[k.top] };
  if (k.h > 60 && k.w < k.h * 0.6) return { kind: 'move' };
  if (k.w > 22 && k.h < Math.max(16, k.w * 0.3)) return { kind: 'line' };
  return { kind: 'unknown' };
}
// Which words a flat line runs through, and whether it runs through their middles or under them.
function underLine(pts, list) {
  const hit = [];
  let low = 0, mid = 0;
  for (const wd of list) {
    const on = pts.filter(([x]) => x >= wd.box.left && x <= wd.box.right);
    if (!on.length) continue;
    const y = on.reduce((s, p) => s + p[1], 0) / on.length;
    if (y < wd.box.top - 4 || y > wd.box.bottom + 7) continue;
    hit.push(wd);
    (y > wd.box.top + wd.box.height * 0.72 ? low++ : mid++);
  }
  return { hit, under: low > mid };
}
const inside = (pts, x, y) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// #endregion marks

// #region edits
// Text edits go through execCommand() on a Range and paragraph moves through moveBefore(). The browser's own
// undo stack doesn't know about moves, so mixing the two put Undo out of order. The page keeps one stack of its
// own instead: the article's HTML before each mark that changes it, and before each burst of typing.
const history = [];
let applying = false, lastTyped = 0;
function snap() { history.push(paper.innerHTML); if (history.length > 40) history.shift(); }
function undo() {
  if (!history.length) { say.value = 'Nothing to undo.'; return; }
  paper.innerHTML = history.pop(); say.value = 'Undid the last change.'; stage.request();
}
paper.addEventListener('beforeinput', (e) => {
  if (applying) return;
  if (e.inputType === 'historyUndo') { e.preventDefault(); undo(); return; }
  if (performance.now() - lastTyped > 1200) snap();
  lastTyped = performance.now();
});
function selectRanges(first, last) {
  const r = document.createRange(); r.setStart(first.range.startContainer, first.range.startOffset); r.setEnd(last.range.endContainer, last.range.endOffset);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  return r;
}
function apply(mark, pts) {
  const list = words();
  if (mark.kind === 'tap' || mark.kind === 'caret') {
    const [x, y] = mark.at || pts[0];
    const cp = document.caretPositionFromPoint(x, y);
    if (!cp || !paper.contains(cp.offsetNode)) return 'That was off the text.';
    paper.focus({ preventScroll: true });
    getSelection().collapse(cp.offsetNode, cp.offset);
    return mark.kind === 'caret' ? 'Caret: the cursor is where the mark points. Type to insert.' : 'Tap: the cursor is there.';
  }
  if (mark.kind === 'circle') {
    const hit = list.filter((wd) => inside(pts, wd.box.left + wd.box.width / 2, wd.box.top + wd.box.height / 2));
    if (!hit.length) return 'A circle round no words.';
    selectRanges(hit[0], hit.at(-1));
    return `Circle: selected “${hit.map((w) => w.text).join(' ')}”.`;
  }
  if (mark.kind === 'line' || mark.kind === 'scribble') {
    const { hit, under } = underLine(pts, list);
    if (!hit.length) return 'A line through no words.';
    paper.focus({ preventScroll: true });
    selectRanges(hit[0], hit.at(-1));
    snap(); applying = true; queueMicrotask(() => (applying = false));
    if (under && mark.kind === 'line') { document.execCommand('bold'); getSelection().collapseToEnd(); return `Underline: “${hit.map((w) => w.text).join(' ')}” is bold.`; }
    shatter(hit);
    // Take one space with the words, so a deletion doesn't leave two spaces behind.
    const r = getSelection().getRangeAt(0), n = r.endContainer;
    if (n.nodeType === 3 && n.data[r.endOffset] === ' ') r.setEnd(n, r.endOffset + 1);
    else if (r.startContainer.nodeType === 3 && r.startContainer.data[r.startOffset - 1] === ' ') r.setStart(r.startContainer, r.startOffset - 1);
    document.execCommand('delete');
    return `${mark.kind === 'line' ? 'Strike-through' : 'Scribble'}: deleted “${hit.map((w) => w.text).join(' ')}”.`;
  }
  if (mark.kind === 'move') {
    const at = (x, y) => list.find((wd) => x >= wd.box.left - 30 && x <= wd.box.right + 30 && y >= wd.box.top - 4 && y <= wd.box.bottom + 4)?.p;
    const from = at(...pts[0]) || nearestBlock(pts[0][1]), to = nearestBlock(pts.at(-1)[1]);
    if (!from || !to || from === to) return 'A line down or up from one paragraph to another moves it.';
    const down = pts.at(-1)[1] > pts[0][1];
    snap();
    paper.moveBefore(from, down ? to.nextElementSibling : to);
    flash = { el: from, t: performance.now() };
    return `Move: the paragraph starting “${from.textContent.slice(0, 28)}…” moved ${down ? 'down' : 'up'}.`;
  }
  return 'Not a mark I know. Try a line through words, a line under them, a circle, a caret (∧) or a long line down.';
}
function nearestBlock(y) {
  let best = null, d = Infinity;
  for (const el of paper.querySelectorAll('p, h2')) { const r = el.getBoundingClientRect(), dd = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (dd < d) d = dd, best = el; }
  return best;
}
$('pm-undo').addEventListener('click', undo);
// #endregion edits

// #region ink
// Strokes are drawn in red over the sheet. Deleted words break into pieces of their own picture, copied from
// the canvas with drawImage() before the delete, which fall and fade.
let ink = [], live = null, pieces = [], flash = null;
function shatter(hit) {
  if (reducedMotion()) return;
  const k = desk.width / desk.clientWidth, r = desk.getBoundingClientRect();
  for (const wd of hit) {
    const n = Math.max(2, Math.round(wd.box.width / 14)), pw = wd.box.width / n;
    for (let i = 0; i < n; i++) {
      const x = wd.box.left - r.left + i * pw, y = wd.box.top - r.top, c = document.createElement('canvas');
      c.width = Math.ceil(pw * k); c.height = Math.ceil(wd.box.height * k);
      c.getContext('2d').drawImage(desk, x * k, y * k, c.width, c.height, 0, 0, c.width, c.height);
      pieces.push({ c, x, y, w: pw, h: wd.box.height, vx: (Math.random() - 0.5) * 2.2, vy: -1.5 - Math.random() * 2, a: 0, va: (Math.random() - 0.5) * 0.25, t: performance.now() });
    }
  }
}
// #endregion ink

// #region paint
const stage = mount(desk, (ctx, w, h, now) => {
  ctx.fillStyle = '#5d6b5f'; ctx.fillRect(0, 0, w, h);
  const m = sheet(w, h);
  ctx.save(); ctx.setTransform(ctx.getTransform().multiply(m));
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#fbf8f0'; ctx.fillRect(-14, -14, paper.offsetWidth + 28, paper.offsetHeight + 28);
  ctx.shadowColor = 'transparent';
  put(ctx, paper, 0, 0, paper.offsetWidth, paper.offsetHeight);
  // A paragraph that just moved glows for a moment.
  if (flash) {
    const a = 1 - (now - flash.t) / 900;
    if (a > 0) { ctx.fillStyle = `rgba(217,72,43,${0.18 * a})`; ctx.fillRect(-8, flash.el.offsetTop - 4, paper.offsetWidth + 16, flash.el.offsetHeight + 8); }
    else flash = null;
  }
  ctx.restore();
  let busy = !!flash || !!live;
  // Ink.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ink = ink.filter((s) => now - s.t < s.life);
  for (const s of [...ink, ...(live ? [live] : [])]) {
    const age = live === s ? 0 : (now - s.t) / s.life, r = desk.getBoundingClientRect();
    ctx.strokeStyle = s.ok === false ? `rgba(120,120,120,${0.8 * (1 - age)})` : `rgba(200,30,30,${0.9 * (1 - age * age)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x - r.left, y - r.top) : ctx.moveTo(x - r.left, y - r.top))); ctx.stroke();
    busy = true;
  }
  // Falling pieces of deleted words.
  pieces = pieces.filter((p) => now - p.t < 1400);
  for (const p of pieces) {
    p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.a += p.va;
    ctx.save(); ctx.globalAlpha = clamp(1 - (now - p.t) / 1400); ctx.translate(p.x + p.w / 2, p.y + p.h / 2); ctx.rotate(p.a + TURN);
    ctx.drawImage(p.c, -p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); busy = true;
  }
  return busy;
});
// #endregion paint

// #region input
// In pen mode the desk takes the finger (touch-action: none) and a press does not reach the article; a
// stroke is collected and judged when the finger lifts. In type mode the article is an ordinary editor.
let pen = true;
const setPen = (on) => { pen = on; desk.classList.toggle('pm-pen', on); $('pm-pen').setAttribute('aria-pressed', on); $('pm-type').setAttribute('aria-pressed', !on); };
$('pm-pen').addEventListener('click', () => setPen(true));
$('pm-type').addEventListener('click', () => setPen(false));
desk.addEventListener('pointerdown', (e) => {
  if (!pen || e.button > 0) return;
  e.preventDefault();
  desk.setPointerCapture(e.pointerId);
  live = { id: e.pointerId, pts: [[e.clientX, e.clientY]], t: 0, life: 700 };
  stage.request();
});
desk.addEventListener('pointermove', (e) => {
  if (!live || e.pointerId !== live.id) return;
  for (const c of e.getCoalescedEvents?.() ?? [e]) live.pts.push([c.clientX, c.clientY]);
  stage.request();
});
const end = (e) => {
  if (!live || e.pointerId !== live.id) return;
  const s = live; live = null; s.t = performance.now();
  const mark = classify(s.pts);
  say.value = apply(mark, s.pts);
  s.ok = mark.kind !== 'unknown'; s.life = s.ok ? 700 : 1800;
  ink.push(s); stage.request();
};
desk.addEventListener('pointerup', end);
desk.addEventListener('pointercancel', (e) => { if (live && e.pointerId === live.id) live = null; stage.request(); });
paper.addEventListener('input', () => { fitDesk(); stage.request(); });
document.addEventListener('selectionchange', () => stage.request());
setPen(true);
// #endregion input

if (stage.plain) status.textContent = 'Without the API the article is a plain editable page and there is no pen.';
window.__proof = { classify, apply, words, paper, desk, sheet };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const FIX = '<div id="fa" contenteditable drawable style="width:220px;padding:8px;background:#fff;font:16px Georgia,serif;line-height:1.5"><p id="fp" style="margin:0">Strike this word out now</p></div>';
const drawAt = (f, m, el) => new Promise((res) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.setTransform(m); f.ctx.drawElementImage(el, 0, 0, el.offsetWidth, el.offsetHeight); res(); }, { once: true }); f.cv.requestPaint(); });
const wordRange = (p, word) => { const t = p.firstChild, i = t.data.indexOf(word), r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + word.length); return r; };
const tests = [
  { name: 'A Range\'s rect inside a drawn, turned element is in drawn space', expect: 'pass', why: 'Measure "word" drawn flat at 0, 0, then turned 10° about the canvas origin; compare the turned rect with the flat one turned by hand',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 260, 120), a = f.cv.querySelector('#fa'), p = f.cv.querySelector('#fp');
      await frame(); await drawAt(f, new DOMMatrix(), a); await frame();
      const c = f.cv.getBoundingClientRect(), b0 = wordRange(p, 'word').getBoundingClientRect();
      const m = new DOMMatrix().rotate(10); await drawAt(f, m, a); await frame();
      const b1 = wordRange(p, 'word').getBoundingClientRect(), mid = m.transformPoint(new DOMPoint(b0.left - c.left + b0.width / 2, b0.top - c.top + b0.height / 2));
      const dx = b1.left - c.left + b1.width / 2 - mid.x, dy = b1.top - c.top + b1.height / 2 - mid.y;
      return need(Math.hypot(dx, dy) < 2, `Centre of the turned rect is ${Math.hypot(dx, dy).toFixed(1)} px from the flat centre turned by hand.`);
    } },
  { name: 'execCommand(\'delete\') on a Range in a drawn contenteditable removes the word, and undo brings it back', expect: 'pass', why: 'Select "word " in the fixture, delete, then undo',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 260, 120), a = f.cv.querySelector('#fa'), p = f.cv.querySelector('#fp');
      await frame(); await drawAt(f, new DOMMatrix().rotate(-3), a);
      a.focus({ preventScroll: true });
      const r = wordRange(p, 'word '); getSelection().removeAllRanges(); getSelection().addRange(r);
      document.execCommand('delete'); const after = p.textContent;
      document.execCommand('undo'); const back = p.textContent;
      a.blur(); getSelection().removeAllRanges();
      return need(after === 'Strike this out now' && back === 'Strike this word out now', `After delete: “${after}”. After undo: “${back}”.`);
    } },
  { name: 'A strike-through stroke drawn along the turned line is read as a line and finds the words under it', expect: 'pass', why: 'Make the points of a stroke through the middle of "this word", turned with the sheet, and classify them',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 260, 120), a = f.cv.querySelector('#fa'), p = f.cv.querySelector('#fp');
      await frame(); await drawAt(f, new DOMMatrix().translate(10, 20).rotate((TURN * 180) / Math.PI), a); await frame();
      const r1 = wordRange(p, 'this').getBoundingClientRect(), r2 = wordRange(p, 'word').getBoundingClientRect();
      const pts = []; for (let i = 0; i <= 20; i++) { const u = i / 20; pts.push([lerp(r1.left + 2, r2.right - 2, u), lerp(r1.top + r1.height / 2, r2.top + r2.height / 2, u)]); }
      const k = classify(pts), list = [...['Strike', 'this', 'word', 'out', 'now'].map((t) => ({ text: t, box: wordRange(p, t).getBoundingClientRect() }))];
      const { hit, under } = underLine(pts, list);
      return need(k.kind === 'line' && !under && hit.map((h) => h.text).join(' ') === 'this word', `Read as ${k.kind}${under ? ' under' : ' through'} “${hit.map((h) => h.text).join(' ')}”.`);
    } },
  { name: 'caretPositionFromPoint() on the turned article lands in the word under the point', expect: 'pass', why: 'Map the middle of "out" on the turned fixture and ask for the caret position',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 260, 120), a = f.cv.querySelector('#fa'), p = f.cv.querySelector('#fp');
      await frame(); await drawAt(f, new DOMMatrix().translate(10, 20).rotate(-6), a); await frame(); a.toggleAttribute('data-x');
      const b = wordRange(p, 'out').getBoundingClientRect(), cp = document.caretPositionFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      const i = p.firstChild.data.indexOf('out');
      return need(cp && cp.offsetNode === p.firstChild && cp.offset >= i && cp.offset <= i + 3, cp ? `Offset ${cp.offset} in “${cp.offsetNode.textContent}” (“out” is ${i} to ${i + 3}).` : 'No position.');
    } },
];
runTests($('tests'), supported ? tests : []);
