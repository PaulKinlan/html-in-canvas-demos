import {
  banner,
  supported as supported2d,
  runTests,
  testStage,
  nextPaint,
  stillDrawn,
  inkFraction,
} from '/shared/support.js';
import { geometryUnit } from '/lib/surface.js';

banner();

const stageWrap = document.getElementById('cs-stage');
const viewportEl = document.getElementById('cs-viewport');
const canvas = document.getElementById('cs-canvas');
const cardEl = document.getElementById('cs-card');
const toolsEl = document.getElementById('cs-tools');
const keyEl = document.getElementById('cs-key');
const tableEl = document.getElementById('cs-table');
const plainHost = document.getElementById('plain-host');
const hudEl = document.getElementById('cs-hud');
const noticeEl = document.getElementById('cs-notice');
const pillEl = document.getElementById('cs-pill');
const reducedChk = document.getElementById('chk-reduced');
const resetBtn = document.getElementById('cs-reset');
const clearBtn = document.getElementById('cs-clear');
const modeInputs = Array.from(cardEl.querySelectorAll('input[name="cs-mode"]'));
const readRadio = document.getElementById('cs-mode-read');
const wordsOut = document.getElementById('cs-words');
const linksOut = document.getElementById('cs-links');
const cellsOut = document.getElementById('cs-cells');
const figOut = document.getElementById('cs-fig');
const metaOut = document.getElementById('cs-meta');
const testsBody = document.getElementById('tests');

const reducedQuery = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };
// Read .matches once, then follow change events (and a slow poll as a backstop).
// Blink skips the change event for a MediaQueryList whose .matches was read
// after the media changed but before the event was due.
let prefersReduced = Boolean(reducedQuery.matches);
if (prefersReduced) reducedChk.checked = true;
const isReduced = () => reducedChk.checked || prefersReduced;

const PAPER = '#fbf8f1';
const FREEZE_MS = 380;

const state = {
  backend: supported2d ? '2d' : 'plain',
  cardW: 0,
  cardH: 0,
  mode: 'draw',
  lasso: null,
  drawing: null,
  found: null,
  pendingCaret: false,
  paints: 0,
  draws: 0,
  hasPainted: false,
  onScreen: true,
  rafId: 0,
  extractions: 0,
  retries: 0,
  coldHits: 0,
};

let ctx2d = null;

function enterPlainFallback(reason) {
  state.backend = 'plain';
  stopLoop();
  stageWrap.classList.add('is-plain');
  if (cardEl.parentElement !== plainHost) plainHost.append(cardEl);
  cardEl.classList.add('is-read');
  noticeEl.hidden = false;
  noticeEl.textContent = reason;
  hudEl.textContent = 'Plain HTML article shown.';
}

// ---- Geometry helpers ----

// offsetLeft/offsetTop ignore transforms: the element's place in the card's own layout.
function rectIn(el, root = cardEl) {
  let x = 0;
  let y = 0;
  let node = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function canvasBox() {
  const cr = canvas.getBoundingClientRect();
  return {
    left: cr.left,
    top: cr.top,
    sx: cr.width / Math.max(1, state.cardW),
    sy: cr.height / Math.max(1, state.cardH),
  };
}
const toClient = (b, x, y) => [b.left + x * b.sx, b.top + y * b.sy];
const toCard = (b, cx, cy) => [(cx - b.left) / b.sx, (cy - b.top) / b.sy];
function clientRectToCard(b, r) {
  const [x, y] = toCard(b, r.left, r.top);
  return { x, y, w: r.width / b.sx, h: r.height / b.sy };
}

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1e-6) + a.x) inside = !inside;
  }
  return inside;
}

function polyStats(pts) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let cx = 0;
  let cy = 0;
  let area = 0;
  pts.forEach((p, i) => {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    cx += p.x; cy += p.y;
    const q = pts[(i + 1) % pts.length];
    area += p.x * q.y - q.x * p.y;
  });
  cx /= pts.length;
  cy /= pts.length;
  let r0 = 0;
  for (const p of pts) r0 = Math.max(r0, Math.hypot(p.x - cx, p.y - cy));
  return { x0, y0, x1, y1, cx, cy, r0, area: Math.abs(area) / 2 };
}

// #region hit-sync
let lastGeoKey = '';

function measureCard() {
  const w = canvas.clientWidth || viewportEl.clientWidth || 354;
  const h = canvas.clientHeight || viewportEl.clientHeight || 690;
  if (w === state.cardW && h === state.cardH && cardEl.style.getPropertyValue('--card-w')) return false;
  const widthChanged = w !== state.cardW;
  state.cardW = w;
  state.cardH = h;
  cardEl.style.setProperty('--card-w', `${w}px`);
  cardEl.style.setProperty('--card-h', `${h}px`);
  lastGeoKey = '';
  canvas.requestPaint?.();
  // Text reflows when the width changes: re-place the seeded loop, re-read a drawn one.
  if (widthChanged && state.lasso) queueExtraction();
  return true;
}

let extractionQueued = false;
function queueExtraction() {
  if (extractionQueued) return;
  extractionQueued = true;
  setTimeout(() => {
    extractionQueued = false;
    if (!state.lasso) return;
    if (state.lasso.seeded) seedLasso();
    else runExtraction();
  }, 0);
}

function syncCardGeometry() {
  if (!('updateElementGeometry' in HTMLCanvasElement.prototype) || !canvas.contains(cardEl)) return;
  const unit = geometryUnit(canvas, cardEl, state.cardW);
  const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
  if (key === lastGeoKey) return;
  lastGeoKey = key;
  canvas.updateElementGeometry(cardEl, {
    canvasTransform: new DOMMatrix().scale(unit, unit, 1),
  });
  cardEl.dataset.hitTick = cardEl.dataset.hitTick === '1' ? '0' : '1';
}
// #endregion hit-sync

// ---- Lasso extraction ----

// #region lasso-extract
const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}'’:,.-]*[\p{L}\p{N}])?/gu;
const nodeIds = new WeakMap();
let nextNodeId = 1;
const idOf = (node) => {
  if (!nodeIds.has(node)) nodeIds.set(node, nextNodeId++);
  return nodeIds.get(node);
};

function wordAt(text, offset) {
  WORD.lastIndex = 0;
  let m;
  while ((m = WORD.exec(text))) {
    const end = m.index + m[0].length;
    if (offset >= m.index && offset <= end) return { start: m.index, end, text: m[0] };
    if (m.index > offset) break;
  }
  return null;
}

const apiUse = { caretPositionFromPoint: 0, caretRangeFromPoint: 0 };
function caretFrom(x, y) {
  if (typeof document.caretPositionFromPoint === 'function') {
    const p = document.caretPositionFromPoint(x, y);
    if (p && p.offsetNode?.nodeType === Node.TEXT_NODE) {
      apiUse.caretPositionFromPoint++;
      return { node: p.offsetNode, offset: p.offset };
    }
  }
  if (typeof document.caretRangeFromPoint === 'function') {
    const r = document.caretRangeFromPoint(x, y);
    if (r && r.startContainer?.nodeType === Node.TEXT_NODE) {
      apiUse.caretRangeFromPoint++;
      return { node: r.startContainer, offset: r.startOffset };
    }
  }
  return null;
}

const inArticle = (node) => node && cardEl.contains(node) && !toolsEl.contains(node);

function cellInfo(cell) {
  const row = cell.parentElement;
  const rowHead = row.querySelector('th[scope="row"]')?.textContent.trim() ?? '';
  const colHead = tableEl.tHead?.rows[0]?.cells[cell.cellIndex]?.textContent.trim() ?? '';
  const value = cell.textContent.trim();
  const label = cell.matches('th[scope="row"]') ? `${colHead}: ${value}` : `${rowHead} · ${colHead}: ${value}`;
  return { label, value, rowHead, colHead, order: row.sectionRowIndex * 10 + cell.cellIndex };
}

function figureInfo(fig) {
  const svg = fig.querySelector('[role="img"]');
  return {
    label: svg?.getAttribute('aria-label') ?? '',
    caption: fig.querySelector('figcaption')?.textContent.trim() ?? '',
  };
}

// Route 1: hit-test points on a grid inside the polygon. Needs the points on screen.
function extractByCaret(poly) {
  const t0 = performance.now();
  const b = canvasBox();
  const s = polyStats(poly);
  const step = Math.max(4, Math.sqrt(s.area / 1400));
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const words = new Map();
  const rejected = new Map();
  const links = new Map();
  const cells = new Map();
  const figs = new Map();
  let samples = 0;
  let offscreen = 0;
  let caretHits = 0;
  let wordHits = 0;
  let elementHits = 0;
  for (let y = s.y0 + step / 2; y < s.y1; y += step) {
    for (let x = s.x0 + step / 2; x < s.x1; x += step) {
      if (!pointInPoly(x, y, poly)) continue;
      samples++;
      const [cx, cy] = toClient(b, x, y);
      if (cx < 0 || cy < 0 || cx >= vw || cy >= vh) { offscreen++; continue; }
      const caret = caretFrom(cx, cy);
      if (caret && inArticle(caret.node)) {
        caretHits++;
        const w = wordAt(caret.node.data, caret.offset);
        if (w) {
          const key = `${idOf(caret.node)}:${w.start}`;
          let entry = words.get(key) ?? rejected.get(key);
          if (!entry) {
            const range = document.createRange();
            range.setStart(caret.node, w.start);
            range.setEnd(caret.node, w.end);
            entry = { node: caret.node, start: w.start, text: w.text, rects: Array.from(range.getClientRects()) };
            rejected.set(key, entry);
          }
          // The caret snaps to the nearest text even from blank space, so a
          // word only counts when the point is inside the word's own box and
          // the middle of that box is inside the loop (a loop that clips the
          // edge of a word does not pick it).
          if (!words.has(key) && entry.centreIn === undefined) {
            const r0 = entry.rects[0];
            const [mx, my] = r0 ? toCard(b, r0.left + r0.width / 2, r0.top + r0.height / 2) : [-1, -1];
            entry.centreIn = Boolean(r0) && pointInPoly(mx, my, poly);
          }
          if (!words.has(key) && entry.centreIn && entry.rects.some((r) => cx >= r.left - 1 && cx <= r.right + 1 && cy >= r.top - 1 && cy <= r.bottom + 1)) {
            words.set(key, entry);
            rejected.delete(key);
          }
          if (words.has(key)) wordHits++;
        }
      }
      const hit = document.elementsFromPoint(cx, cy).find((el) => el !== cardEl && inArticle(el));
      if (hit) {
        elementHits++;
        const a = hit.closest('a');
        if (a && inArticle(a)) links.set(a, { text: a.textContent.trim(), href: a.href });
        const cell = hit.closest('td, th');
        if (cell && !cells.has(cell) && cell.closest('tbody') && inArticle(cell)) {
          // Like words, a cell counts when its middle is inside the loop.
          const cr = rectIn(cell);
          if (pointInPoly(cr.x + cr.w / 2, cr.y + cr.h / 2, poly)) cells.set(cell, cellInfo(cell));
        }
        const fig = hit.closest('figure');
        if (fig && inArticle(fig)) figs.set(fig, figureInfo(fig));
      }
    }
  }
  return {
    route: 'caret',
    words: sortWords(Array.from(words.values())),
    links: Array.from(links.values()),
    cells: Array.from(cells.values()).sort((p, q) => p.order - q.order),
    figs: Array.from(figs.values()),
    samples,
    offscreen,
    caretHits,
    wordHits,
    elementHits,
    step,
    ms: performance.now() - t0,
  };
}

// Route 2: measure every word with a Range and keep those whose centre is inside. Works off screen.
function extractByWalk(poly) {
  const t0 = performance.now();
  const b = canvasBox();
  const walker = document.createTreeWalker(cardEl, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (toolsEl.contains(n) || !n.data.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const words = [];
  const range = document.createRange();
  let measured = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    WORD.lastIndex = 0;
    let m;
    while ((m = WORD.exec(node.data))) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const rects = Array.from(range.getClientRects());
      const r = rects[0];
      measured++;
      if (!r) continue;
      const [x, y] = toCard(b, r.left + r.width / 2, r.top + r.height / 2);
      if (pointInPoly(x, y, poly)) words.push({ node, start: m.index, text: m[0], rects });
    }
  }
  return { route: 'walk', words, measured, ms: performance.now() - t0 };
}

function sortWords(list) {
  return list.sort((p, q) => {
    if (p.node === q.node) return p.start - q.start;
    return p.node.compareDocumentPosition(q.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

// Words joined per block (paragraph, cell, caption), blocks joined with " · ".
function phraseOf(words) {
  const blocks = [];
  let lastBlock = null;
  for (const w of words) {
    const block = w.node.parentElement?.closest('p, td, th, caption, figcaption, h2, text') ?? null;
    if (block !== lastBlock || !blocks.length) blocks.push([]);
    blocks[blocks.length - 1].push(w.text);
    lastBlock = block;
  }
  return blocks.map((b) => b.join(' ')).join(' · ');
}
// #endregion lasso-extract

function runExtraction() {
  if (!state.lasso || state.backend === 'plain') return null;
  measureCard();
  const poly = state.lasso.poly;
  const caret = extractByCaret(poly);
  const walk = extractByWalk(poly);
  // Off screen the caret route sees nothing: show the walk and try again when visible.
  const useWalk = caret.samples > 0 && caret.offscreen > caret.samples / 2;
  state.pendingCaret = useWalk;
  // On screen but nothing hit: the article is not hit-testable until it has been
  // drawn, and the caret call lags a frame behind elementsFromPoint(). Try again shortly.
  if (!useWalk && caret.samples > 0 && (caret.elementHits === 0 || caret.caretHits === 0) && state.retries < 8) {
    state.retries++;
    state.coldHits++;
    setTimeout(runExtraction, 60);
  } else if (caret.elementHits > 0) {
    state.retries = 0;
  }
  const b = canvasBox();
  const words = useWalk ? walk.words : caret.words;
  const highlights = [];
  for (const w of words) for (const r of w.rects) highlights.push(clientRectToCard(b, r));
  const cellRects = (useWalk ? [] : Array.from(cardEl.querySelectorAll('td, th')).filter((c) => caret.cells.some((i) => i.label === cellInfo(c).label)))
    .map((c) => rectIn(c));
  state.found = { caret, walk, useWalk, words, highlights, cellRects, phrase: phraseOf(words) };
  state.extractions++;
  renderResults();
  drawFrame();
  return state.found;
}

function renderResults() {
  const f = state.found;
  if (!f) {
    wordsOut.textContent = 'Draw a loop round part of the article.';
    linksOut.textContent = 'none';
    cellsOut.textContent = 'none';
    figOut.textContent = 'none';
    metaOut.textContent = 'No lasso.';
    pillEl.textContent = 'no lasso';
    return;
  }
  const c = f.caret;
  wordsOut.textContent = f.phrase ? `“${f.phrase}”` : 'No words inside the loop.';
  linksOut.replaceChildren();
  if (c.links.length && !f.useWalk) {
    const ul = document.createElement('ul');
    for (const l of c.links) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = l.href;
      a.textContent = l.text;
      const url = new URL(l.href);
      li.append(a, ` (${url.hostname}${url.pathname})`);
      ul.append(li);
    }
    linksOut.append(ul);
  } else {
    linksOut.textContent = 'none';
  }
  cellsOut.textContent = c.cells.length && !f.useWalk ? c.cells.map((i) => i.label).join('; ') : 'none';
  figOut.textContent = c.figs.length && !f.useWalk ? c.figs.map((i) => `${i.caption} ${i.label}.`).join(' ') : 'none';
  const api = apiUse.caretPositionFromPoint ? 'caretPositionFromPoint()' : apiUse.caretRangeFromPoint ? 'caretRangeFromPoint()' : 'caret calls';
  metaOut.textContent = f.useWalk
    ? `The loop was off screen, so these words come from the Range walk (${f.walk.words.length} words, ${f.walk.ms.toFixed(1)} ms). The caret route runs again when it is visible.`
    : `${c.samples} points every ${c.step.toFixed(1)} px: ${api} landed in ${c.caretHits}, ${c.wordHits} inside a word's box; elementsFromPoint() hit ${c.elementHits}. ${c.ms.toFixed(1)} ms. Range walk agrees on ${agreement(f).same} of ${f.walk.words.length} words.`;
  const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  pillEl.textContent = `${n(f.words.length, 'word')} · ${n(c.links.length, 'link')} · ${n(c.cells.length, 'cell')}`;
}

function agreement(f) {
  const key = (w) => `${idOf(w.node)}:${w.start}`;
  const a = new Set(f.caret.words.map(key));
  const b = new Set(f.walk.words.map(key));
  let same = 0;
  for (const k of a) if (b.has(k)) same++;
  const union = new Set([...a, ...b]).size;
  return { same, union, jaccard: union ? same / union : 1, caretOnly: a.size - same, walkOnly: b.size - same };
}

// ---- Lasso shapes ----

// A hand-drawn loop round the key phrase: an ellipse with a little wobble and
// an overlapping tail, as a finger draws it.
function seedLasso() {
  if (state.backend === 'plain') return;
  const b = canvasBox();
  const rects = Array.from(keyEl.getClientRects()).map((r) => clientRectToCard(b, r));
  if (!rects.length) return;
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  // A squarish loop (superellipse) hugs a wide phrase better than an ellipse.
  const rx = Math.min((x1 - x0) / 2 + 13, state.cardW / 2 - 5);
  const ry = (y1 - y0) / 2 + 12;
  const sp = (v) => Math.sign(v) * Math.abs(v) ** 0.62;
  const poly = [];
  const stroke = [];
  const n = 72;
  const a0 = -2.5;
  for (let i = 0; i <= n + 10; i++) {
    const t = i / n;
    const a = a0 + t * Math.PI * 2;
    const wob = 1 + 0.035 * Math.sin(3 * a + 1.2) + 0.02 * Math.sin(7 * a);
    const grow = 1 + 0.07 * Math.max(0, t - 0.75);
    const p = {
      x: Math.max(4, Math.min(state.cardW - 4, cx + sp(Math.cos(a)) * rx * wob * grow)),
      y: cy + sp(Math.sin(a)) * ry * wob * grow - 3 * t,
    };
    stroke.push(p);
    if (i < n) poly.push(p);
  }
  state.lasso = { poly, stroke, closed: true, seeded: true, at: performance.now() };
  runExtraction();
  refresh();
}

function closeLasso(pts) {
  state.lasso = { poly: pts, stroke: pts, closed: true, seeded: false, at: performance.now() };
  runExtraction();
  refresh();
}

function clearLasso() {
  state.lasso = null;
  state.drawing = null;
  state.found = null;
  state.pendingCaret = false;
  renderResults();
  drawFrame();
}

// ---- Drawing ----

function smoothPath(pts, closed) {
  const path = new Path2D();
  if (pts.length < 2) return path;
  const n = pts.length;
  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  if (closed) {
    const m0 = mid(pts[n - 1], pts[0]);
    path.moveTo(m0.x, m0.y);
    for (let i = 0; i < n; i++) {
      const m = mid(pts[i], pts[(i + 1) % n]);
      path.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    path.closePath();
  } else {
    path.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n - 1; i++) {
      const m = mid(pts[i], pts[i + 1]);
      path.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    path.lineTo(pts[n - 1].x, pts[n - 1].y);
  }
  return path;
}

const RIM_HUES = ['#ff5f8f', '#ffb44d', '#f9f871', '#6cf2a5', '#4fd1ff', '#7b7bff', '#d46bff', '#ff5f8f'];

// #region lasso-draw
function drawFreeze(ctx, w, h, lasso, progress) {
  const s = polyStats(lasso.poly);
  const tools = rectIn(toolsEl);
  const outside = new Path2D();
  outside.rect(0, 0, w, h);
  outside.addPath(smoothPath(lasso.poly, true));
  ctx.save();
  // Everything but the lasso controls, which stay crisp and full colour.
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.roundRect(tools.x, tools.y, tools.w, tools.h, 14);
  ctx.clip('evenodd');
  // Take the colour out of everything outside the loop.
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = `rgba(128, 128, 128, ${(0.95 * progress).toFixed(3)})`;
  ctx.fill(outside, 'evenodd');
  // Then darken it in ten hard radial steps, more the further from the loop.
  ctx.globalCompositeOperation = 'source-over';
  const r1 = Math.max(s.r0 + 40, Math.hypot(Math.max(s.cx, w - s.cx), Math.max(s.cy, h - s.cy)));
  const g = ctx.createRadialGradient(s.cx, s.cy, s.r0 * 0.9, s.cx, s.cy, r1);
  for (let i = 0; i < 10; i++) {
    const a = ((0.42 + 0.048 * i) * progress).toFixed(3);
    const c = `rgba(10, 10, 16, ${a})`;
    g.addColorStop(i / 10, c);
    g.addColorStop(Math.min(1, (i + 1) / 10 - 0.002), c);
  }
  ctx.fillStyle = g;
  ctx.fill(outside, 'evenodd');
  ctx.restore();
}

function drawRim(ctx, pts, closed, phase, progress) {
  if (pts.length < 2) return;
  const s = polyStats(pts);
  const path = smoothPath(pts, closed && pts === state.lasso?.poly);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(150, 190, 255, 0.95)';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.35 + 0.45 * progress).toFixed(3)})`;
  ctx.lineWidth = 9;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  const cg = ctx.createConicGradient(phase, s.cx, s.cy);
  RIM_HUES.forEach((hue, i) => cg.addColorStop(i / (RIM_HUES.length - 1), hue));
  ctx.strokeStyle = cg;
  ctx.lineWidth = 4.5;
  ctx.stroke(path);
  ctx.setLineDash([2, 16]);
  ctx.lineDashOffset = -phase * 30;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 1.8;
  ctx.stroke(path);
  ctx.restore();
}

function drawHighlights(ctx, found, progress) {
  ctx.save();
  ctx.globalAlpha = progress;
  ctx.fillStyle = 'rgba(255, 196, 77, 0.35)';
  for (const r of found.cellRects) {
    ctx.beginPath();
    ctx.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 4);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(120, 132, 255, 0.30)';
  for (const r of found.highlights) {
    ctx.beginPath();
    ctx.roundRect(r.x - 1.5, r.y - 0.5, r.w + 3, r.h + 1, 3);
    ctx.fill();
  }
  ctx.restore();
}

function draw2D(now = performance.now()) {
  // Before the first paint event the card has no paint record to draw.
  if (!ctx2d || !canvas.contains(cardEl) || !state.paints) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = state.cardW;
  const h = state.cardH;
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const reduced = isReduced();
  const lasso = state.lasso;
  const progress = !lasso || reduced ? 1 : Math.min(1, (now - lasso.at) / FREEZE_MS);
  const eased = 1 - (1 - progress) ** 3;
  const phase = reduced ? 0 : ((now / 1000) * 0.35 * Math.PI * 2) % (Math.PI * 2);
  ctx2d.reset();
  ctx2d.scale(dpr, dpr);
  ctx2d.fillStyle = PAPER;
  ctx2d.fillRect(0, 0, w, h);
  if (lasso && state.found && !state.drawing) drawHighlights(ctx2d, state.found, eased);
  ctx2d.drawElementImage(cardEl, 0, 0, w, h);
  if (lasso && !state.drawing) {
    drawFreeze(ctx2d, w, h, lasso, eased);
    drawRim(ctx2d, lasso.poly, true, phase, eased);
    if (lasso.stroke !== lasso.poly) drawRim(ctx2d, lasso.stroke.slice(lasso.poly.length - 4), false, phase, eased);
  }
  if (state.drawing) drawRim(ctx2d, state.drawing.pts, false, phase, 0.6);
  syncCardGeometry();
  state.draws++;
  state.hasPainted = true;
  state.animating = Boolean(state.drawing || (lasso && !reduced));
}
// #endregion lasso-draw

function drawFrame(now) {
  if (state.backend === '2d') draw2D(now);
}

function startLoop() {
  if (state.rafId || state.backend === 'plain' || !state.onScreen) return;
  if (isReduced() && !state.drawing) return;
  if (!state.lasso && !state.drawing) return;
  const tick = (now) => {
    state.rafId = 0;
    if (!state.onScreen || state.backend === 'plain') return;
    drawFrame(now);
    if (state.animating) state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
}

function refresh() {
  drawFrame();
  startLoop();
}

if (state.backend === '2d') {
  ctx2d = canvas.getContext('2d');
  if (!ctx2d) enterPlainFallback('2D canvas context unavailable; showing the plain article.');
  else hudEl.textContent = '2D drawElementImage() overlay ready · draw a loop round anything';
} else {
  enterPlainFallback('HTML-in-canvas is unavailable in this browser, so the article is plain HTML and the lasso is off.');
}

canvas.addEventListener('paint', () => {
  state.paints++;
  measureCard();
  draw2D();
  // Seed after the first draw: before it, hit tests at the article's text
  // found nothing (see the findings), so the loop would read no words.
  if (!state.seededOnce && state.backend === '2d') {
    state.seededOnce = true;
    seedLasso();
  }
});

// ---- Pointer input ----

function cardPoint(e) {
  const b = canvasBox();
  const [x, y] = toCard(b, e.clientX, e.clientY);
  return { x, y };
}

cardEl.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'draw' || state.backend === 'plain' || toolsEl.contains(e.target) || e.button > 0) return;
  e.preventDefault();
  try { cardEl.setPointerCapture(e.pointerId); } catch {}
  state.drawing = { id: e.pointerId, pts: [cardPoint(e)] };
  state.lasso = null;
  state.found = null;
  startLoop();
});

cardEl.addEventListener('pointermove', (e) => {
  const d = state.drawing;
  if (!d || e.pointerId !== d.id) return;
  const events = typeof e.getCoalescedEvents === 'function' && e.isTrusted ? e.getCoalescedEvents() : [e];
  for (const ev of events.length ? events : [e]) {
    const p = cardPoint(ev);
    const last = d.pts[d.pts.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= 2.5) d.pts.push(p);
  }
  if (isReduced()) drawFrame();
});

function endDraw(e) {
  const d = state.drawing;
  if (!d || e.pointerId !== d.id) return;
  state.drawing = null;
  const s = polyStats(d.pts);
  if (d.pts.length >= 6 && s.x1 - s.x0 > 14 && s.y1 - s.y0 > 10) closeLasso(d.pts);
  else clearLasso();
  if (coarse && e.pointerType === 'touch') setMode('read');
}
cardEl.addEventListener('pointerup', endDraw);
cardEl.addEventListener('pointercancel', endDraw);

// Lasso mode keeps a drag on a link from following it; a keyboard press (detail 0) still does.
cardEl.addEventListener('click', (e) => {
  if (state.mode === 'draw' && e.detail > 0 && e.target.closest?.('a')) e.preventDefault();
}, true);

// Lasso mode sets touch-action: none on the article so a finger draws instead
// of scrolling. The canvas fills most of a phone screen, so on a touch screen
// the page starts in Read mode and Lasso is one loop at a time, as Circle to
// Search is: tap Lasso, draw, and the page scrolls again.
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function setMode(mode) {
  state.mode = mode;
  for (const input of modeInputs) input.checked = input.value === mode;
  cardEl.classList.toggle('is-read', mode === 'read');
  hudEl.textContent = mode === 'read'
    ? (coarse ? 'Read mode: the page scrolls and links work. Tap Lasso to draw a loop.' : 'Read mode: links and text selection work, the lasso stays.')
    : (coarse ? 'Lasso: draw one loop with your finger.' : 'Lasso mode: draw a loop round anything in the article.');
}
modeInputs.forEach((input) => {
  input.addEventListener('change', () => {
    if (input.checked) setMode(input.value);
  });
});
if (coarse && state.backend === '2d') setMode('read');

resetBtn.addEventListener('click', () => {
  seedLasso();
});
clearBtn.addEventListener('click', () => {
  clearLasso();
});

// ---- Motion ----

function onMotionChange() {
  if (isReduced()) stopLoop();
  refresh();
}
reducedChk.addEventListener('change', onMotionChange);

// /shared/learn.js shows the reduced-motion notice once `npm run build` has put
// this page in /shared/pages.js. Until then the page shows its own, and only
// when learn.js has not already put one up.
let ownMotionWarn = null;
function syncMotionWarn() {
  const other = Array.from(document.querySelectorAll('.motion-warn')).find((el) => el !== ownMotionWarn);
  if (prefersReduced && !other) {
    if (ownMotionWarn) return;
    ownMotionWarn = document.createElement('p');
    ownMotionWarn.className = 'motion-warn';
    ownMotionWarn.setAttribute('role', 'note');
    ownMotionWarn.textContent = document.querySelector('meta[name="reduced-motion-note"]')?.content ?? '';
    stageWrap.before(ownMotionWarn);
  } else if (ownMotionWarn && (!prefersReduced || other)) {
    ownMotionWarn.remove();
    ownMotionWarn = null;
  }
}
function setPrefersReduced(value) {
  if (value === prefersReduced) return;
  prefersReduced = value;
  reducedChk.checked = prefersReduced;
  onMotionChange();
  setTimeout(syncMotionWarn, 0);
}
reducedQuery.addEventListener?.('change', (event) => setPrefersReduced(event.matches));
setInterval(() => setPrefersReduced(Boolean(reducedQuery.matches)), 150);
setTimeout(syncMotionWarn, 0);

if (typeof IntersectionObserver !== 'undefined') {
  new IntersectionObserver(([entry]) => {
    state.onScreen = Boolean(entry?.isIntersecting);
    if (state.onScreen) startLoop();
    else stopLoop();
  }, { rootMargin: '120px 0px' }).observe(stageWrap);
  // The caret route only sees the screen: re-read a loop that was off screen once it is in view.
  new IntersectionObserver(([entry]) => {
    if (entry?.intersectionRatio > 0.6 && state.pendingCaret) runExtraction();
  }, { threshold: [0, 0.6, 0.9, 1] }).observe(canvas);
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (state.backend === 'plain') return;
    measureCard();
    drawFrame();
  }).observe(viewportEl);
}

measureCard();
renderResults();
if (state.backend !== 'plain') canvas.requestPaint?.();

// ---- Live checks ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) => new Promise((r) => {
  const step = (k) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

// One drawImage() copy of the page canvas into a plain canvas, read once.
function copyPage() {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const cc = c.getContext('2d', { willReadFrequently: true });
  cc.drawImage(canvas, 0, 0);
  const data = cc.getImageData(0, 0, c.width, c.height).data;
  const sx = c.width / state.cardW;
  const sy = c.height / state.cardH;
  const at = (x, y) => {
    const px = Math.min(c.width - 1, Math.max(0, Math.round(x * sx)));
    const py = Math.min(c.height - 1, Math.max(0, Math.round(y * sy)));
    const i = (py * c.width + px) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  return { data, at, bw: c.width, bh: c.height };
}
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sat = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
function hue([r, g, b]) {
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (!d) return 0;
  let hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hh *= 60;
  return hh < 0 ? hh + 360 : hh;
}
function boxMean(img, x0, y0, x1, y1, fn) {
  let sum = 0;
  let n = 0;
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { sum += fn(img.at(x, y)); n++; }
  return n ? sum / n : 0;
}

// Scroll the demo into view, run fn and scroll back in the same task. The
// test stage is a fixed box over the bottom 340 px of the viewport and the
// menu sits over the top, and caretPositionFromPoint() only sees the topmost
// box, so the element being probed is moved to the middle of the clear band.
function onScreen(fn, focusEl = canvas) {
  const savedY = window.scrollY;
  canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
  const stageBox = document.getElementById('test-stage')?.getBoundingClientRect();
  const bottom = stageBox && stageBox.height ? stageBox.top - 8 : window.innerHeight;
  const r = focusEl.getBoundingClientRect();
  window.scrollBy({ top: r.top + r.height / 2 - (64 + bottom) / 2, behavior: 'instant' });
  try {
    return fn();
  } finally {
    window.scrollTo(0, savedY);
  }
}

function ensureSeed() {
  if (!state.lasso?.seeded) seedLasso();
}

runTests(testsBody, [
  {
    name: 'drawElementImage() draws a fixture card and a saturation fill greys only the part outside a loop',
    expect: 'pass',
    why: 'A fixture canvas draws a card with a red block and a blue block with the 2D drawElementImage(), then fills a rectangle-minus-circle path with globalCompositeOperation = "saturation". One drawImage() copy is read: the block inside the circle must keep its colour, the one outside must turn grey.',
    run: async () => {
      if (!supported2d) throw new Error('2D drawElementImage() unavailable');
      const w = 200;
      const h = 100;
      const cv = document.createElement('canvas');
      cv.setAttribute('content', 'drawable');
      cv.setAttribute('layoutsubtree', '');
      cv.width = w;
      cv.height = h;
      cv.style.cssText = `display:block;width:${w}px;height:${h}px;`;
      cv.innerHTML = '<div drawable style="position:absolute;left:0;top:0;width:200px;height:100px;background:#fff">' +
        '<div style="position:absolute;left:20px;top:30px;width:40px;height:40px;background:#e01b24"></div>' +
        '<div style="position:absolute;left:130px;top:30px;width:40px;height:40px;background:#1c5fe0"></div></div>';
      testStage().append(cv);
      try {
        await nextPaint(cv);
        const ctx = cv.getContext('2d');
        ctx.reset();
        ctx.drawElementImage(cv.firstElementChild, 0, 0, w, h);
        const outside = new Path2D();
        outside.rect(0, 0, w, h);
        outside.arc(40, 50, 32, 0, Math.PI * 2);
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = 'rgb(128, 128, 128)';
        ctx.fill(outside, 'evenodd');
        const copy = document.createElement('canvas');
        copy.width = w;
        copy.height = h;
        const cc = copy.getContext('2d', { willReadFrequently: true });
        cc.drawImage(cv, 0, 0);
        const px = (x, y) => Array.from(cc.getImageData(x, y, 1, 1).data.slice(0, 3));
        const red = px(40, 50);
        const blue = px(150, 50);
        return need(red[0] > 180 && red[1] < 80 && sat(blue) < 0.08 && luma(blue) < 200,
          `inside the loop rgb(${red.join(',')}) (saturation ${sat(red).toFixed(2)}); outside rgb(${blue.join(',')}) (saturation ${sat(blue).toFixed(2)}).`);
      } finally {
        cv.remove();
        window.__gfx?.retire?.(cv);
      }
    },
  },
  {
    name: 'A canvas child is hit-testable only once drawn, and caretPositionFromPoint() a frame after elementsFromPoint()',
    expect: 'pass',
    why: 'A fixture canvas with one drawable paragraph is probed at a point on its text before any draw, in its first paint event, straight after drawElementImage() in the same task, and in the next frame. Each probe records the top element from elementsFromPoint() and the node from caretPositionFromPoint().',
    run: async () => {
      if (!supported2d) throw new Error('2D drawElementImage() unavailable');
      const cv = document.createElement('canvas');
      cv.setAttribute('content', 'drawable');
      cv.setAttribute('layoutsubtree', '');
      cv.width = 200;
      cv.height = 60;
      cv.style.cssText = 'display:block;width:200px;height:60px;';
      cv.innerHTML = '<p drawable style="position:absolute;left:0;top:0;width:200px;height:60px;margin:0;font:20px serif;color:#000;background:#fff">hello moths</p>';
      testStage().append(cv);
      const p = cv.firstElementChild;
      const probe = () => {
        const r = p.getBoundingClientRect();
        const x = r.left + 30;
        const y = r.top + 12;
        const top = document.elementsFromPoint(x, y)[0];
        const c = caretFrom(x, y) ? 'text' : (document.caretPositionFromPoint?.(x, y)?.offsetNode?.nodeName ?? 'null');
        return { top: top?.tagName ?? 'none', caret: c };
      };
      try {
        const before = probe();
        const inPaint = await new Promise((resolve) => {
          cv.addEventListener('paint', () => resolve(probe()), { once: true });
        });
        const ctx = cv.getContext('2d');
        ctx.reset();
        ctx.drawElementImage(p, 0, 0, 200, 60);
        const sameTask = probe();
        // Count frames until the caret call reaches the text, drawing each frame as the page does.
        let nextFrame = sameTask;
        let waited = 0;
        while (waited < 30 && nextFrame.caret !== 'text') {
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
          waited++;
          ctx.reset();
          ctx.drawElementImage(p, 0, 0, 200, 60);
          nextFrame = probe();
        }
        const fmt = (o) => `${o.top}/${o.caret}`;
        return need(before.top === 'CANVAS' && inPaint.top === 'CANVAS' && sameTask.top === 'P' && nextFrame.top === 'P' && nextFrame.caret === 'text',
          `elementsFromPoint()/caretPositionFromPoint(): before draw ${fmt(before)}, first paint event ${fmt(inPaint)}, after drawElementImage() same task ${fmt(sameTask)}, after ${waited} more frame(s) ${fmt(nextFrame)}.`);
      } finally {
        cv.remove();
        window.__gfx?.retire?.(cv);
      }
    },
  },
  {
    name: 'The page canvas buffer is its CSS box times devicePixelRatio, under 4 MP',
    expect: 'pass',
    why: 'Compares canvas.width and canvas.height with the CSS box times devicePixelRatio (capped at 3).',
    run: async () => {
      if (state.backend !== '2d') throw new Error(`backend is ${state.backend}`);
      await frames(2);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const ew = Math.round(canvas.clientWidth * dpr);
      const eh = Math.round(canvas.clientHeight * dpr);
      const mp = (canvas.width * canvas.height) / 1e6;
      return need(Math.abs(canvas.width - ew) <= 1 && Math.abs(canvas.height - eh) <= 1 && mp < 4,
        `buffer ${canvas.width}x${canvas.height} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px at DPR ${dpr} (${mp.toFixed(2)} MP).`);
    },
  },
  {
    name: 'caretPositionFromPoint() inside the seeded loop returns the words of the key phrase',
    expect: 'pass',
    why: 'Re-seeds the loop round "1,284 moths of 96 species", scrolls the demo into view, runs the grid of caret hits and scrolls back in the same task, then checks the words found and that the title above and the table below were left out.',
    run: async () => {
      if (state.backend !== '2d') throw new Error(`backend is ${state.backend}`);
      seedLasso();
      apiUse.caretPositionFromPoint = 0;
      apiUse.caretRangeFromPoint = 0;
      const r = onScreen(() => extractByCaret(state.lasso.poly), keyEl);
      const texts = r.words.map((w) => w.text);
      const want = ['1,284', 'moths', '96', 'species'];
      const missing = want.filter((t) => !texts.includes(t));
      const stray = texts.filter((t) => ['Wicken', 'Species', 'Count', 'Elephant'].includes(t));
      const api = apiUse.caretPositionFromPoint ? `caretPositionFromPoint() ${apiUse.caretPositionFromPoint}` : `caretRangeFromPoint() ${apiUse.caretRangeFromPoint}`;
      return need(!missing.length && !stray.length && r.offscreen === 0,
        `${r.samples} points, ${api} text hits, ${r.wordHits} inside a word box; words "${phraseOf(r.words)}"; missing [${missing.join(', ')}], stray [${stray.join(', ')}]; ${r.ms.toFixed(1)} ms.`);
    },
  },
  {
    name: 'The caret route and the Range walk agree on the words in the seeded loop',
    expect: 'pass',
    why: 'Runs both routes on the seeded polygon with the demo on screen and compares the sets of words by text node and offset (Jaccard index of at least 0.75).',
    run: async () => {
      ensureSeed();
      const { caret, walk } = onScreen(() => ({ caret: extractByCaret(state.lasso.poly), walk: extractByWalk(state.lasso.poly) }), keyEl);
      const agree = agreement({ caret, walk });
      return need(agree.jaccard >= 0.75 && caret.words.length >= 4,
        `caret route ${caret.words.length} words in ${caret.ms.toFixed(1)} ms, Range walk ${walk.words.length} of ${walk.measured} measured in ${walk.ms.toFixed(1)} ms; ${agree.same} shared, ${agree.caretOnly} caret only, ${agree.walkOnly} walk only (Jaccard ${agree.jaccard.toFixed(2)}).`);
    },
  },
  {
    name: 'A drawn lasso round a table cell and a link reports the value with its headings and the link URL',
    expect: 'pass',
    why: 'Dispatches pointerdown, 40 pointermoves and pointerup on the article in a circle round the "212" cell, then round the reserve link, with the demo scrolled into view in the same task, and reads state and the results panel. Restores the seeded loop.',
    run: async () => {
      if (state.backend !== '2d') throw new Error(`backend is ${state.backend}`);
      const wasMode = state.mode;
      state.mode = 'draw';
      const lassoRound = (el, pad) => {
        // The first line box of the element (a link can wrap), in card pixels.
        const b = canvasBox();
        const r = clientRectToCard(b, el.getClientRects()[0]);
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const at = (a) => {
          const [x, y] = toClient(b, cx + Math.cos(a) * (r.w / 2 + pad), cy + Math.sin(a) * (r.h / 2 + pad * 0.6));
          return { clientX: x, clientY: y, pointerId: 41, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: true };
        };
        cardEl.dispatchEvent(new PointerEvent('pointerdown', at(0)));
        for (let i = 1; i <= 40; i++) cardEl.dispatchEvent(new PointerEvent('pointermove', at((i / 40) * Math.PI * 2)));
        cardEl.dispatchEvent(new PointerEvent('pointerup', at(Math.PI * 2)));
        return state.found;
      };
      try {
        const cell = tableEl.tBodies[0].rows[0].cells[1];
        const link = cardEl.querySelector('a[href*="nationaltrust"]');
        const { cellFound, panelCells } = onScreen(() => {
          const f1 = lassoRound(cell, 8);
          return { cellFound: f1?.caret.cells.map((c) => c.label) ?? [], panelCells: cellsOut.textContent };
        }, cell);
        const { linkFound, panelLinks } = onScreen(() => {
          const f2 = lassoRound(link, 10);
          return { linkFound: f2?.caret.links.map((l) => l.href) ?? [], panelLinks: linksOut.textContent };
        }, link);
        const cellOk = cellFound.includes('Elephant hawk-moth · Count: 212') && panelCells.includes('212');
        const linkOk = linkFound.some((h) => h.includes('nationaltrust.org.uk')) && panelLinks.includes('nationaltrust.org.uk');
        return need(cellOk && linkOk,
          `cell loop: [${cellFound.join('; ')}], panel "${panelCells}"; link loop: [${linkFound.join(', ')}], panel "${panelLinks.trim().slice(0, 90)}".`);
      } finally {
        state.mode = wasMode;
        seedLasso();
      }
    },
  },
  {
    name: 'The dimmer greys and darkens outside the loop in ten steps and the rim is iridescent',
    expect: 'pass',
    why: 'Draws the seeded frame with reduced-motion timing and without the loop, copies each once, and compares mean luma and saturation outside the loop (the figure) and inside it, counts luma levels down the blank right margin, and counts hue buckets among saturated rim pixels.',
    run: async () => {
      if (state.backend !== '2d') throw new Error(`backend is ${state.backend}`);
      ensureSeed();
      const wasChecked = reducedChk.checked;
      reducedChk.checked = true;
      try {
        const lasso = state.lasso;
        const s = polyStats(lasso.poly);
        const fig = rectIn(document.getElementById('cs-figure'));
        state.lasso = null;
        draw2D();
        const off = copyPage();
        state.lasso = lasso;
        draw2D();
        const on = copyPage();
        const outBox = [fig.x + 4, fig.y + 4, fig.x + fig.w - 4, fig.y + fig.h - 4];
        const inBox = [s.cx - 8, s.cy - 4, s.cx + 8, s.cy + 4];
        const outL = [boxMean(off, ...outBox, luma), boxMean(on, ...outBox, luma)];
        const outS = [boxMean(off, ...outBox, sat), boxMean(on, ...outBox, sat)];
        const inL = [boxMean(off, ...inBox, luma), boxMean(on, ...inBox, luma)];
        // Ten steps: distinct luma plateaus down the blank right margin below the loop.
        const toolsTop = rectIn(toolsEl).y - 8;
        const levels = new Set();
        for (let y = Math.ceil(s.y1 + 14); y < toolsTop; y += 1) levels.add(Math.round(luma(on.at(state.cardW - 5, y)) / 3));
        // Rim: sample along the polygon and bucket the hue of saturated pixels.
        const buckets = new Set();
        let rimSat = 0;
        lasso.poly.forEach((p) => {
          const c = on.at(p.x, p.y);
          if (sat(c) > 0.35 && luma(c) > 60) { rimSat++; buckets.add(Math.floor(hue(c) / 45)); }
        });
        return need(outL[1] < outL[0] * 0.6 && outS[1] < 0.05 && Math.abs(inL[1] - inL[0]) < 25 && levels.size >= 5 && buckets.size >= 4,
          `outside luma ${outL[0].toFixed(0)} -> ${outL[1].toFixed(0)}, saturation ${outS[0].toFixed(2)} -> ${outS[1].toFixed(2)}; inside luma ${inL[0].toFixed(0)} -> ${inL[1].toFixed(0)}; ${levels.size} luma levels down the margin; ${rimSat} of ${lasso.poly.length} rim samples saturated across ${buckets.size} of 8 hue buckets.`);
      } finally {
        reducedChk.checked = wasChecked;
        refresh();
      }
    },
  },
  {
    name: 'elementsFromPoint() finds Reset, Clear and Read where they are drawn, with 0 px offset',
    expect: 'pass',
    why: 'Scrolls the demo into view, compares the card box with the canvas box, hit-tests the centres of Reset and Clear (the bottom row) and the Read radio at their drawn canvas positions, clicks Clear and Reset through the hit element, and scrolls back in the same task.',
    run: async () => {
      if (state.backend !== '2d') throw new Error(`backend is ${state.backend}`);
      const r = onScreen(() => {
        const cr = canvas.getBoundingClientRect();
        const kr = cardEl.getBoundingClientRect();
        const b = canvasBox();
        const probe = (el) => {
          const box = rectIn(el);
          const [x, y] = toClient(b, box.x + box.w / 2, box.y + box.h / 2);
          const top = el.getBoundingClientRect().top;
          const hitEl = document.elementFromPoint(x, y);
          return { hit: document.elementsFromPoint(x, y).some((n) => n === el || el.contains(n)), dy: top - (b.top + box.y * b.sy), hitEl };
        };
        const reset = probe(resetBtn);
        const clear = probe(clearBtn);
        const read = probe(readRadio.closest('label'));
        clear.hitEl?.closest('button')?.click();
        const cleared = state.lasso === null;
        reset.hitEl?.closest('button')?.click();
        const reseeded = Boolean(state.lasso?.seeded);
        return { reset, clear, read, cleared, reseeded, heightDiff: Math.abs(kr.height - cr.height), cardH: kr.height, canvasH: cr.height };
      }, toolsEl);
      const dys = [r.reset.dy, r.clear.dy, r.read.dy];
      return need(r.reset.hit && r.clear.hit && r.read.hit && dys.every((d) => Math.abs(d) <= 1) && r.heightDiff <= 2 && r.cleared && r.reseeded,
        `card ${r.cardH.toFixed(1)}px vs canvas ${r.canvasH.toFixed(1)}px; Reset hit ${r.reset.hit} (dy ${r.reset.dy.toFixed(2)}), Clear hit ${r.clear.hit} (dy ${r.clear.dy.toFixed(2)}), Read hit ${r.read.hit} (dy ${r.read.dy.toFixed(2)}); Clear removed the loop ${r.cleared}, Reset put it back ${r.reseeded}.`);
    },
  },
  {
    name: 'Reduced motion draws the same frame at two times; full motion turns the rim',
    expect: 'pass',
    why: 'Draws the seeded frame at two clock times 0.7 s apart with reduced motion and with full motion, copies each once and counts differing bytes.',
    run: async () => {
      if (state.backend !== '2d') throw new Error(`backend is ${state.backend}`);
      ensureSeed();
      const wasChecked = reducedChk.checked;
      const wasAt = state.lasso.at;
      const diff = (a, b) => { let d = 0; for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) d++; return d; };
      try {
        state.lasso.at = 0;
        reducedChk.checked = true;
        draw2D(10000);
        const r1 = copyPage();
        draw2D(10700);
        const r2 = copyPage();
        const still = diff(r1, r2);
        reducedChk.checked = false;
        prefersReduced = false;
        draw2D(10000);
        const m1 = copyPage();
        draw2D(10700);
        const m2 = copyPage();
        const moving = diff(m1, m2);
        return need(still === 0 && moving > 1000,
          `reduced motion: ${still} of ${r1.data.length} bytes differ; full motion: ${moving} bytes differ.`);
      } finally {
        prefersReduced = Boolean(reducedQuery.matches);
        reducedChk.checked = wasChecked;
        if (state.lasso) state.lasso.at = wasAt;
        refresh();
      }
    },
  },
  stillDrawn(() => [
    {
      name: 'circle-search article',
      ink: async () => {
        if (state.backend === 'plain') return null;
        const mp = (canvas.width * canvas.height) / 1e6;
        if (mp > 4) throw new Error(`canvas backing store ${mp.toFixed(2)} MP exceeds 4 MP limit`);
        const copy = document.createElement('canvas');
        copy.width = Math.min(200, canvas.width || 1);
        copy.height = Math.min(200, canvas.height || 1);
        const cc = copy.getContext('2d', { willReadFrequently: true });
        cc.drawImage(canvas, 0, 0, copy.width, copy.height);
        return inkFraction(cc);
      },
      rescue: () => enterPlainFallback('Canvas drew blank after live checks.'),
    },
  ]),
]);
