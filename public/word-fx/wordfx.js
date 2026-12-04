// /word-fx/: per-word message effects (Bloom, Ripple, Jitter, Explode, Nod, Shake) on a live message thread and a
// contenteditable composer, drawn by a 2D canvas. The card is drawn once per paint with drawElementImage(), so the
// field keeps its native caret, selection and IME. A tagged word is a pair of text offsets, never a <span>: its
// glyph boxes come from Range.getClientRects(), the drawn pixels under them are copied once into a plain canvas and
// keyed to alpha, and each glyph is stamped back with drawImage() under its own transform.
import { banner, runTests, testStage, stillDrawn, inkFraction } from '/shared/support.js';
import { mount, put, supported } from '/lib/stage-2d.js';

export const EFFECTS = ['bloom', 'ripple', 'jitter', 'explode', 'nod', 'shake'];
export const PERIOD = 2.8;                 // seconds; every effect loops on this clock
const MAX_MESSAGES = 5;
// Under reduced motion each effect is drawn once, at this point of its loop and at this strength.
export const STILL = { bloom: { u: 0.85, amp: 0.55 }, ripple: { u: 0.5, amp: 0.6 }, jitter: { u: 0.3, amp: 0.6 }, explode: { u: 1.0, amp: 0.16 }, nod: { u: 0.19, amp: 0.6 }, shake: { u: 0.035, amp: 0.6 } };
const GLOW = { me: '255,255,255', them: '120,200,255', field: '64,156,255' };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;
const bump = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x));
export function hash3(a, b, c) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function hashText(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// #region pose
// One glyph's transform at time u (seconds into the loop). i is the glyph's index in its word, n the glyph count.
// Every value is a function of u, so a frozen clock gives the same frame every time.
export function pose(fx, u, i, n, seed, amp = 1) {
  const p = { dx: 0, dy: 0, s: 1, sy: 1, rot: 0, alpha: 1, glow: 0, bottom: false };
  if (fx === 'bloom') {
    const w = bump((u - 0.1 - i * 0.07) / 1.4) * amp;
    p.s = 1 + 0.85 * w; p.dy = -4 * w; p.glow = w;
  } else if (fx === 'ripple') {
    const env = smooth(u / 0.3) * (1 - smooth((u - 2.3) / 0.4));
    const w = Math.sin(2 * Math.PI * (u * 1.25 - i * 0.12)) * env * amp;
    p.dy = -7 * w; p.s = 1 + 0.25 * Math.max(0, w);
  } else if (fx === 'jitter') {
    const q = Math.floor(u * 22), a = (0.6 + 0.4 * Math.sin(u * 4.4)) * amp;
    p.dx = (hash3(seed, i, q) - 0.5) * 3.6 * a; p.dy = (hash3(seed, i, q + 977) - 0.5) * 3.6 * a; p.rot = (hash3(seed, i, q + 1999) - 0.5) * 0.34 * a;
  } else if (fx === 'explode') {
    const e = (u < 0.1 ? 0 : u < 0.7 ? easeOut((u - 0.1) / 0.6) : u < 1.6 ? 1 : u < 2.4 ? 1 - smooth((u - 1.6) / 0.8) : 0) * amp;
    const off = n > 1 ? i / (n - 1) - 0.5 : 0;
    const ang = off * 2.4 + (hash3(seed, i, 7) < 0.5 ? -1 : 1) * (0.9 + hash3(seed, i, 5) * 0.9), dist = 28 + 48 * hash3(seed, i, 11);
    p.dx = Math.cos(ang) * dist * e; p.dy = Math.sin(ang) * dist * e; p.rot = (hash3(seed, i, 13) - 0.5) * 3 * e;
    p.s = 1 + 0.35 * e; p.alpha = 1 - 0.15 * e; p.glow = 0.45 * e;
  } else if (fx === 'nod') {
    const d = u - i * 0.03, a = d > 0 && d < 1.5 ? Math.max(0, Math.sin((2 * Math.PI * d) / 0.75)) * (1 - d / 1.5) : 0, k = a * amp;
    p.bottom = true; p.sy = 1 - 0.5 * k; p.s = 1 + 0.12 * k; p.dy = 3 * k;
  } else if (fx === 'shake') {
    const d = u % 1.4, w = Math.sin(2 * Math.PI * 7 * d) * Math.exp(-3 * d) * amp;
    p.dx = 9 * w; p.rot = 0.05 * w;
  }
  return p;
}
// #endregion pose

// #region ranges
// Text offsets to DOM ranges, over every text node of an element. No element is added to the text.
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
function textNodes(el) {
  const out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n);
  return out;
}
function locate(nodes, offset) {
  let pos = 0;
  for (const n of nodes) { if (offset <= pos + n.data.length) return [n, offset - pos]; pos += n.data.length; }
  return null;
}
function rangeAt(nodes, start, end) {
  const a = locate(nodes, start), b = locate(nodes, end);
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
  return r;
}
function offsetIn(el, node, off) {
  const r = document.createRange();
  r.selectNodeContents(el);
  try { r.setEnd(node, off); } catch { return null; }
  return r.toString().length;
}
export function wordAt(text, pos) {
  for (const s of words.segment(text)) {
    const end = s.index + s.segment.length;
    if (s.isWordLike && pos >= s.index && pos <= end) return [s.index, end];
  }
  return null;
}
export function parseFx(spec) {
  return (spec || '').split(',').map((s) => s.trim().match(/^([a-z]+)\s+(\d+)-(\d+)$/)).filter(Boolean)
    .map((m) => ({ fx: m[1], start: +m[2], end: +m[3] })).filter((t) => EFFECTS.includes(t.fx) && t.end > t.start);
}
const fxSpec = (tags) => tags.map((t) => `${t.fx} ${t.start}-${t.end}`).join(', ');
// #endregion ranges

// #region slices
// The one readback per change. The glyph boxes of an element's tagged words are copied out of the drawable canvas
// with drawImage() into a plain canvas (never given drawable attributes), read once, and keyed: each texel's
// distance from the element's background colour towards its text colour becomes alpha. The keyed glyphs go into
// a small atlas canvas, and every frame after that only draws from the atlas.
const scratch = document.createElement('canvas');
scratch.width = scratch.height = 1;
const scratchCtx = scratch.getContext('2d', { willReadFrequently: true });   // plain canvas, not drawable
export const copyStats = { reads: 0, texels: 0, scratch };
const rgb = (css) => (css.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);

function buildSlices(entry, source, cr, k) {
  const el = entry.el, nodes = textNodes(el), text = nodes.map((n) => n.data).join('');
  const glyphs = [], lines = [];
  for (const tag of entry.tags) {
    const s = clamp(tag.start, 0, text.length), e = clamp(tag.end, 0, text.length);
    let i = 0;
    for (const g of graphemes.segment(text.slice(s, e))) {
      if (!g.segment.trim()) continue;
      const r = rangeAt(nodes, s + g.index, s + g.index + g.segment.length);
      const box = r && [...r.getClientRects()].find((q) => q.width > 0.5);
      if (!box) continue;
      glyphs.push({ tag, i: i++, x: box.left - cr.left, y: box.top - cr.top, w: box.width, h: box.height });
    }
    tag.n = i;
    const lr = rangeAt(nodes, s, e);
    if (lr) for (const q of lr.getClientRects()) if (q.width > 0.5) lines.push({ tag, x: q.left - cr.left, y: q.top - cr.top, w: q.width, h: q.height });
  }
  entry.glyphs = glyphs; entry.lines = lines;
  const cs = getComputedStyle(el);
  entry.bg = cs.backgroundColor;
  if (!glyphs.length) { entry.atlas = null; return; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of glyphs) { x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h); }
  const X0 = Math.max(0, Math.floor(x0 * k)), Y0 = Math.max(0, Math.floor(y0 * k));
  const W = Math.max(1, Math.min(source.width, Math.ceil(x1 * k)) - X0), H = Math.max(1, Math.min(source.height, Math.ceil(y1 * k)) - Y0);
  if (scratch.width < W) scratch.width = W;
  if (scratch.height < H) scratch.height = H;
  scratchCtx.clearRect(0, 0, W, H);
  scratchCtx.drawImage(source, X0, Y0, W, H, 0, 0, W, H);
  const img = scratchCtx.getImageData(0, 0, W, H), d = img.data;
  copyStats.reads++; copyStats.texels += W * H;
  // The background as drawn: the most common colour in the copy, not the CSS value, so a colour that is drawn a
  // level or two off (colour management, a translucent parent) does not leave a faint box where the word was.
  const counts = new Map();
  let best = 0, mode = 0;
  for (let p = 0; p < d.length; p += 16) {
    const key = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2], n = (counts.get(key) || 0) + 1;
    counts.set(key, n);
    if (n > best) { best = n; mode = key; }
  }
  const bg = [mode >> 16, (mode >> 8) & 255, mode & 255], fg = rgb(cs.color);
  entry.bg = `rgb(${bg})`; entry.cssBg = cs.backgroundColor;
  let c = 0;
  for (let j = 1; j < 3; j++) if (Math.abs(fg[j] - bg[j]) > Math.abs(fg[c] - bg[c])) c = j;
  const den = fg[c] - bg[c] || 1;
  let ink = 0;
  for (let p = 0; p < d.length; p += 4) {
    let a = (d[p + c] - bg[c]) / den;
    a = a < 0.04 ? 0 : a > 1 ? 1 : a;
    if (a > 0.5) ink++;
    d[p] = fg[0]; d[p + 1] = fg[1]; d[p + 2] = fg[2]; d[p + 3] = Math.round(a * 255);
  }
  if (!entry.atlas) { entry.atlas = document.createElement('canvas'); entry.atlasCtx = entry.atlas.getContext('2d'); }
  if (entry.atlas.width !== W) entry.atlas.width = W;
  if (entry.atlas.height !== H) entry.atlas.height = H;
  entry.atlasCtx.putImageData(img, 0, 0);
  entry.ink = ink; entry.copy = `${W}x${H}`;
  for (const g of glyphs) { g.ax = g.x * k - X0; g.ay = g.y * k - Y0; g.aw = g.w * k; g.ah = g.h * k; }
}
// #endregion slices

// #region stamp
function stamp(ctx, entry, g, p, k) {
  const cx = g.x + g.w / 2, cy = p.bottom ? g.y + g.h * 0.8 : g.y + g.h / 2;
  ctx.save();
  ctx.translate(cx + p.dx, cy + p.dy);
  if (p.rot) ctx.rotate(p.rot);
  if (p.s !== 1 || p.sy !== 1) ctx.scale(p.s, p.s * p.sy);
  if (p.alpha < 1) ctx.globalAlpha = p.alpha;
  if (p.glow > 0.03) { ctx.shadowColor = `rgba(${GLOW[entry.who]},${(0.9 * p.glow).toFixed(3)})`; ctx.shadowBlur = 12 * p.glow * k; }
  ctx.drawImage(entry.atlas, g.ax, g.ay, g.aw, g.ah, g.x - cx, g.y - cy, g.w, g.h);
  ctx.restore();
}
// #endregion stamp

// #region mount
// One messages card: a canvas with a .wf-card form inside it. Used for the demo and for every check fixture.
export function mountWordFx(canvas, { still = false, onSend = null, onFx = null } = {}) {
  const card = canvas.querySelector('.wf-card');
  const thread = card.querySelector('.wf-thread'), field = card.querySelector('.wf-field'), count = card.querySelector('.wf-count');
  const chips = [...card.querySelectorAll('.wf-fx button')];
  const isStill = typeof still === 'function' ? still : () => still;
  const off = new AbortController(), on = { signal: off.signal };
  let lastGeoKey = '', dead = false, readyResolve;
  const ready = new Promise((r) => (readyResolve = r));
  const before = [], after = [];
  const comp = { tags: [], text: field.textContent, sel: null, lastSel: null, focused: false, composing: false };
  const entries = new Map();
  const api = { canvas, card, field, thread, comp, entries, painted: 0, sends: 0, stamped: 0, fxMs: 0, at: null, ready, plain: false };
  const born = performance.now();

  function addEntry(el, who, tags, phase = 0) {
    const t0 = performance.now() - phase * 1000;
    entries.set(el, { el, who, kind: 'bubble', key: '', tags: tags.map((t) => ({ ...t, t0, seed: hashText(el.textContent) ^ hashText(t.fx) })), glyphs: [], lines: [], atlas: null });
  }
  [...thread.children].forEach((li, n) => addEntry(li, li.classList.contains('wf-me') ? 'me' : 'them', parseFx(li.dataset.fx), n * 0.75));
  comp.tags = parseFx(field.dataset.fx).map((t, n) => ({ ...t, t0: born - (0.4 + n * 1.1) * 1000, seed: hashText(t.fx) + n }));
  const fieldEntry = { el: field, who: 'field', kind: 'field', key: '', get tags() { return comp.tags; }, glyphs: [], lines: [], atlas: null };
  entries.set(field, fieldEntry);

  // #region geometry
  // Blink sizes an inset: 0 child of a layoutsubtree canvas to its content, so the card gets its width and height
  // from the canvas in pixels, set again whenever the canvas size or scale changes.
  function syncCardGeometry(w, h) {
    const unit = canvas.width / w;
    const key = `${unit.toFixed(4)}:${canvas.width}x${canvas.height}`;
    if (key === lastGeoKey) return false;
    lastGeoKey = key;
    card.style.setProperty('--card-w', `${w}px`);
    card.style.setProperty('--card-h', `${h}px`);
    canvas.requestPaint?.();
    return true;
  }
  // #endregion geometry

  const rel = (r, cr) => ({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height });
  // A word in the composer shows as the browser drew it while the caret is in it, while a selection covers it, and
  // while an IME is composing, so the native caret, highlight and composition underline are never cut up.
  function paused(entry, tag) {
    if (entry.kind !== 'field') return false;
    if (comp.composing) return true;
    const s = comp.sel;
    if (!s) return false;
    if (s.start !== s.end) return s.start < tag.end && s.end > tag.start;
    return comp.focused && s.start >= tag.start && s.start <= tag.end;
  }
  function keyOf(entry, cr, k) {
    const r = rel(entry.el.getBoundingClientRect(), cr);
    const p = entry.kind === 'field' ? entry.tags.map((t) => (paused(entry, t) ? 1 : 0)).join('') : '';
    return `${k.toFixed(4)}|${r.x.toFixed(2)},${r.y.toFixed(2)},${r.w.toFixed(2)},${r.h.toFixed(2)}|${entry.el.scrollTop}|${p}|${entry.el.textContent}|${fxSpec(entry.tags)}`;
  }

  // #region effects
  // After the card is drawn: rebuild the slices of any element whose text, tags or box changed, paint each tagged
  // word's line boxes over with its own background colour, then stamp every glyph from the atlas under its pose.
  function drawEffects(ctx, k, now) {
    const cr = card.getBoundingClientRect();
    const tb = rel(thread.getBoundingClientRect(), cr), fr = field.getBoundingClientRect();
    const fb = { x: fr.left - cr.left + field.clientLeft, y: fr.top - cr.top + field.clientTop, w: field.clientWidth, h: field.clientHeight };
    const quiet = isStill(), frozen = api.at != null, jobs = [];
    for (const entry of entries.values()) {
      if (!entry.tags.length) continue;
      const box = entry.kind === 'field' ? fb : tb;
      if (entry.kind === 'bubble') { const r = rel(entry.el.getBoundingClientRect(), cr); if (r.y < box.y - 0.5 || r.y + r.h > box.y + box.h + 0.5) continue; }
      const key = keyOf(entry, cr, k);
      if (key !== entry.key) { buildSlices(entry, canvas, cr, k); entry.key = key; }
      if (entry.atlas) jobs.push({ entry, box });
    }
    for (const { entry, box } of jobs) {
      ctx.fillStyle = entry.bg;
      for (const l of entry.lines) {
        if (paused(entry, l.tag)) continue;
        const x0 = Math.floor(Math.max(l.x, box.x) * k) / k, x1 = Math.ceil(Math.min(l.x + l.w, box.x + box.w) * k) / k;
        const y0 = Math.floor(Math.max(l.y, box.y) * k) / k, y1 = Math.ceil(Math.min(l.y + l.h, box.y + box.h) * k) / k;
        if (x1 > x0 && y1 > y0) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
    let n = 0;
    for (const { entry, box } of jobs) {
      for (const g of entry.glyphs) {
        const tag = g.tag;
        if (paused(entry, tag)) continue;
        if (entry.kind === 'field' && (g.y < box.y - 1 || g.y + g.h > box.y + box.h + 1)) continue;
        const u = frozen ? api.at : quiet ? STILL[tag.fx].u : (((now - tag.t0) / 1000) % PERIOD + PERIOD) % PERIOD;
        stamp(ctx, entry, g, pose(tag.fx, u, g.i, tag.n, tag.seed, quiet && !frozen ? STILL[tag.fx].amp : 1), k);
        n++;
      }
    }
    api.stamped = n;
    return !quiet && !frozen && n > 0;
  }
  // #endregion effects

  const stage = mount(canvas, (ctx, w, h, now) => {
    if (dead) return false;
    syncCardGeometry(w, h);
    const k = canvas.width / w;
    if (!put(ctx, card, 0, 0, card.offsetWidth, card.offsetHeight)) return true;
    api.painted++;
    while (before.length) before.shift()(ctx, w, h);
    const t0 = performance.now();
    const again = drawEffects(ctx, k, now);
    api.fxMs = performance.now() - t0;
    if (api.painted === 1) requestAnimationFrame(() => readyResolve(api));
    while (after.length) after.shift()(ctx, w, h);
    return again;
  });
  api.plain = !!stage.plain;
  // devicePixelContentBoxSize can report CSS pixels under device emulation. Correct to devicePixelRatio when the
  // two differ by more than rounding, so the glyphs are sharp at 2.625.
  if (!stage.plain) new ResizeObserver(() => {
    const bw = Math.round(canvas.clientWidth * devicePixelRatio), bh = Math.round(canvas.clientHeight * devicePixelRatio);
    if (!bw || !bh) return;
    let changed = false;
    if (Math.abs(canvas.width - bw) > 1) { canvas.width = bw; changed = true; }
    if (Math.abs(canvas.height - bh) > 1) { canvas.height = bh; changed = true; }
    if (changed) stage.request();
  }).observe(canvas);
  if (stage.plain) readyResolve(api);

  // #region composer
  // The composer is one contenteditable element. Tags are offsets into its text, moved along by each edit.
  function syncChips() {
    const s = comp.sel ?? comp.lastSel, tag = s && comp.tags.find((t) => s.start >= t.start && s.start <= t.end);
    for (const b of chips) {
      const v = String(!!tag && b.dataset.fx === tag.fx);
      if (b.getAttribute('aria-pressed') !== null && b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v);
    }
  }
  document.addEventListener('selectionchange', () => {
    const sel = getSelection();
    if (sel.rangeCount && field.contains(sel.anchorNode) && field.contains(sel.focusNode)) {
      const a = offsetIn(field, sel.anchorNode, sel.anchorOffset), b = offsetIn(field, sel.focusNode, sel.focusOffset);
      if (a != null && b != null) comp.sel = comp.lastSel = { start: Math.min(a, b), end: Math.max(a, b) };
    } else comp.sel = null;
    syncChips();
    stage.request();
  }, on);
  field.addEventListener('focus', () => { comp.focused = true; stage.request(); }, on);
  field.addEventListener('blur', () => { comp.focused = false; stage.request(); }, on);
  field.addEventListener('compositionstart', () => { comp.composing = true; stage.request(); }, on);
  field.addEventListener('compositionend', () => { comp.composing = false; stage.request(); }, on);
  field.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); card.requestSubmit(); }
  }, on);
  field.addEventListener('input', () => {
    const next = field.textContent, prev = comp.text, max = Math.min(prev.length, next.length);
    let p = 0, s = 0;
    while (p < max && prev[p] === next[p]) p++;
    while (s < max - p && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;
    const oldEnd = prev.length - s, delta = next.length - prev.length;
    comp.tags = comp.tags.filter((t) => {
      if (t.end <= p) return true;
      if (t.start >= oldEnd) { t.start += delta; t.end += delta; return true; }
      if (p >= t.start && oldEnd <= t.end) { t.end += delta; return t.end > t.start; }
      return false;
    });
    comp.text = next;
    field.classList.toggle('is-empty', !next);
    stage.request();
  }, on);

  // Tag the selected text, or the word at the caret, with an effect. 'clear' removes tags there.
  function applyFx(fx, range = null) {
    const text = field.textContent;
    let { start, end } = range ?? comp.sel ?? comp.lastSel ?? { start: text.length, end: text.length };
    if (start === end) { const w = wordAt(text, start); if (!w) return null; [start, end] = w; }
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    if (end <= start) return null;
    comp.tags = comp.tags.filter((t) => t.end <= start || t.start >= end);
    if (fx !== 'clear') comp.tags.push({ start, end, fx, t0: performance.now(), seed: hashText(text.slice(start, end)) ^ hashText(fx) });
    comp.tags.sort((a, b) => a.start - b.start);
    // Move the caret past the word, so the word is not paused under it. Only when the field has focus.
    if (document.activeElement === field) {
      const at = Math.min(text.length, end + (text[end] === ' ' ? 1 : 0)), loc = locate(textNodes(field), at);
      if (loc) getSelection().setBaseAndExtent(loc[0], loc[1], loc[0], loc[1]);
    }
    syncChips();
    stage.request();
    const out = { fx, start, end, word: text.slice(start, end) };
    onFx?.(out);
    return out;
  }
  for (const b of chips) {
    b.addEventListener('pointerdown', (e) => e.preventDefault(), on);   // keep focus and the selection in the field
    b.addEventListener('click', () => applyFx(b.dataset.fx), on);
  }

  // #region send
  // A sent message is an <li> holding one text node. Its effects go with it as offsets in data-fx.
  function send() {
    const raw = field.textContent, lead = raw.length - raw.trimStart().length, text = raw.trim();
    if (!text) return null;
    const tags = comp.tags.map((t) => ({ fx: t.fx, start: clamp(t.start - lead, 0, text.length), end: clamp(t.end - lead, 0, text.length) })).filter((t) => t.end > t.start);
    const li = document.createElement('li');
    li.className = 'wf-msg wf-me';
    li.textContent = text;
    if (tags.length) li.dataset.fx = fxSpec(tags);
    thread.append(li);
    addEntry(li, 'me', tags);
    // Oldest first, until the thread fits its box again (a long message can take three lines).
    while (thread.children.length > 1 && (thread.children.length > MAX_MESSAGES || thread.scrollHeight > thread.clientHeight + 1)) { const old = thread.firstElementChild; entries.delete(old); old.remove(); }
    field.textContent = '';
    field.classList.add('is-empty');
    comp.text = ''; comp.tags = []; comp.sel = comp.lastSel = null;
    api.sends++;
    if (count) count.textContent = `${api.sends} sent`;
    api.last = { text, tags, fx: li.dataset.fx ?? '' };
    syncChips();
    stage.request();
    onSend?.(api.last);
    return li;
  }
  card.addEventListener('submit', (e) => { e.preventDefault(); send(); }, on);
  // #endregion send
  // #endregion composer

  api.request = () => stage.request();
  api.applyFx = applyFx;
  api.tagRange = (start, end, fx) => applyFx(fx, { start, end });
  api.send = () => card.requestSubmit();
  api.nextPaint = (fn) => new Promise((resolve) => { after.push((...a) => resolve(fn?.(...a))); stage.request(); });
  api.destroy = () => { dead = true; off.abort(); };
  return api;
}
// #endregion mount

// ---------------------------------------------------------------- the page
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('wordfx'), status = $('wf-status');
const pageCard = canvas.querySelector('.wf-card');
const TEMPLATE = pageCard.cloneNode(true);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = motion.matches;

const app = mountWordFx(canvas, {
  still: () => reduced,
  onFx: (t) => { status.textContent = t.fx === 'clear' ? `Cleared the effects on "${t.word}".` : `Tagged "${t.word}" (offsets ${t.start} to ${t.end}) with ${t.fx}. The field still holds one text node.`; },
  onSend: (s) => { status.textContent = `Sent "${s.text}"${s.fx ? ` with data-fx="${s.fx}"` : ' with no effects'}.`; },
});
if (app.plain) status.textContent = 'Without the API the card is plain HTML. Sending still adds a message, with its effect offsets in data-fx.';
window.__wordfx = app;

// #region motion
// Reduced motion: every effect is drawn once at a fixed point of its loop. The setting is cached and refreshed by
// its change event and a 150 ms look, so nothing reads .matches inside the paint.
function syncMotion() {
  reduced = motion.matches;
  let warn = document.querySelector('main p.motion-warn[data-wordfx]');
  const shared = document.querySelector('aside.motion-warn');
  if (reduced && !warn && !shared) {
    warn = document.createElement('p');
    warn.className = 'motion-warn';
    warn.dataset.wordfx = '';
    warn.setAttribute('role', 'note');
    warn.textContent = 'Reduced motion is on, so each effect is drawn once as a still pose. Tagging and sending still work.';
    $('wf-status').before(warn);
  } else if ((!reduced || shared) && warn) warn.remove();
  app.request();
}
motion.addEventListener('change', syncMotion);
setInterval(() => { if (motion.matches !== reduced) syncMotion(); }, 150);
syncMotion();
// #endregion motion

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const fmt = (n) => n.toLocaleString('en-GB');
const say = (el) => (el ? `<${el.localName}${el.className ? '.' + String(el.className).split(' ')[0] : ''}>` : 'nothing');
async function until(test, ms = 3000) { const t0 = performance.now(); while (!test()) { if (performance.now() - t0 > ms) return false; await frame(); } return true; }

async function fixture({ thread = null, text = null, fx = '', still = false, w = 340, h = 440 } = {}) {
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');     // drawable attributes first, then getContext() in mount()
  cv.setAttribute('layoutsubtree', '');
  cv.className = 'wf-canvas';
  cv.style.cssText = `width:${w}px;height:${h}px;max-width:none;flex:none;border:0;border-radius:0`;
  const form = TEMPLATE.cloneNode(true);
  form.removeAttribute('id');
  if (thread) form.querySelector('.wf-thread').replaceChildren(...thread.map(([who, t, spec]) => {
    const li = document.createElement('li');
    li.className = `wf-msg wf-${who}`; li.textContent = t;
    if (spec) li.dataset.fx = spec;
    return li;
  }));
  if (text != null) { const f = form.querySelector('.wf-field'); f.textContent = text; f.dataset.fx = fx; }
  cv.append(form);
  testStage().append(cv);
  const v = mountWordFx(cv, { still });
  await v.ready;
  await until(() => Math.abs(form.offsetHeight - cv.clientHeight) <= 1 && v.painted > 1, 1500);
  await frame();
  v.dispose = () => { v.destroy(); cv.remove(); window.__gfx?.retire(cv); };
  return v;
}
// A plain, CPU copy of a drawable canvas, read inside its paint. Used only by the checks.
function readCopy(v) {
  return v.nextPaint(() => {
    const c = document.createElement('canvas');
    c.width = v.canvas.width; c.height = v.canvas.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(v.canvas, 0, 0);
    return { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, k: c.width / v.canvas.clientWidth };
  });
}
// Texels brighter than `min` in red (the white glyphs; every background here has red under 60) in a CSS-pixel box.
function brightIn(img, box, min = 150) {
  const x0 = Math.max(0, Math.floor(box.x * img.k)), y0 = Math.max(0, Math.floor(box.y * img.k));
  const x1 = Math.min(img.w, Math.ceil((box.x + box.w) * img.k)), y1 = Math.min(img.h, Math.ceil((box.y + box.h) * img.k));
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (img.data[(y * img.w + x) * 4] > min) n++;
  return n;
}
function homeBox(entry) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of entry.glyphs) { x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const grow = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
const elementKids = (el) => [...el.children].filter((c) => c.localName !== 'br').length;

const tests = [
  { name: 'The card is drawn at device scale on the first paint', why: 'Compare the demo canvas backing size with its CSS size times devicePixelRatio, and read the field and a sent bubble in a plain copy of a fixture',
    run: async () => {
      const v = await fixture();
      try {
        const img = await readCopy(v), cr = v.card.getBoundingClientRect();
        const at = (el) => { const r = el.getBoundingClientRect(); const x = Math.round((r.left - cr.left + 8) * img.k), y = Math.round((r.top - cr.top + r.height / 2) * img.k), i = (y * img.w + x) * 4; return [...img.data.slice(i, i + 3)]; };
        const field = at(v.field), me = at(v.thread.querySelector('.wf-me'));
        const dw = Math.abs(canvas.width - Math.round(canvas.clientWidth * devicePixelRatio)), dh = Math.abs(canvas.height - Math.round(canvas.clientHeight * devicePixelRatio));
        return need(app.painted > 0 && dw <= 1 && dh <= 1 && field[0] < 50 && me[2] > 220 && me[0] < 50,
          `Demo canvas ${canvas.width}x${canvas.height} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px at devicePixelRatio ${devicePixelRatio} (${app.painted} paints). Fixture field rgb(${field}), sent bubble rgb(${me}) at scale ${img.k.toFixed(3)}.`);
      } finally { v.dispose(); }
    } },
  { name: 'Each tagged word becomes glyph slices from one copy', why: 'In a fixture with the seeded thread and composer, count glyph boxes from Range.getClientRects() per tagged word, the keyed texels in each atlas, and element children of the field',
    run: async () => {
      const v = await fixture();
      try {
        const parts = [], all = [...v.entries.values()].filter((e) => e.tags.length);
        let ok = all.reduce((n, e) => n + e.tags.length, 0) === 6;
        for (const e of all) for (const t of e.tags) {
          const want = [...graphemes.segment(e.el.textContent.slice(t.start, t.end))].filter((g) => g.segment.trim()).length;
          ok &&= t.n === want && e.ink > 20 * want;
          parts.push(`${t.fx} "${e.el.textContent.slice(t.start, t.end)}" ${t.n}/${want} glyphs`);
        }
        const kids = elementKids(v.field);
        return need(ok && kids === 0 && v.stamped >= 30, `${parts.join(', ')}. ${v.stamped} glyphs stamped a frame, keyed texels ${all.map((e) => e.ink).join(', ')}, ${kids} element children in the field.`);
      } finally { v.dispose(); }
    } },
  { name: 'Explode and Bloom move the glyph pixels', why: 'Freeze a fixture clock at rest and at the peak, read a plain copy each time and count bright texels in the word\'s own box and around it',
    timeout: 8000,
    run: async () => {
      const v = await fixture({ thread: [['them', 'We got the flat', 'explode 11-15'], ['me', 'That is huge news', 'bloom 8-12']], text: '' });
      try {
        const [ex, bl] = [...v.thread.children].map((li) => v.entries.get(li));
        v.at = 0.02; const rest = await readCopy(v);
        const eb = homeBox(ex), bb = homeBox(bl);
        const r = { exHome: brightIn(rest, eb), exAround: brightIn(rest, grow(eb, 60)) - brightIn(rest, eb), bloom: brightIn(rest, grow(bb, 14)) };
        v.at = 1.2; const out = await readCopy(v);
        const exHome = brightIn(out, eb), exAround = brightIn(out, grow(eb, 60)) - exHome;
        // Where the exploded word was, the paint-over should match the bubble as drawn.
        const bg = rgb(ex.bg);
        let off = 0;
        for (let y = Math.ceil(eb.y * out.k); y < Math.floor((eb.y + eb.h) * out.k); y++) for (let x = Math.ceil(eb.x * out.k); x < Math.floor((eb.x + eb.w) * out.k); x++) {
          const i = (y * out.w + x) * 4;
          off = Math.max(off, Math.abs(out.data[i] - bg[0]), Math.abs(out.data[i + 1] - bg[1]), Math.abs(out.data[i + 2] - bg[2]));
        }
        v.at = 0.9; const peak = await readCopy(v);
        const bloom = brightIn(peak, grow(bb, 14));
        return need(exHome < r.exHome * 0.4 && exAround > r.exAround + r.exHome * 0.4 && bloom > r.bloom * 1.6 && off <= 2,
          `Explode "flat": ${fmt(r.exHome)} bright texels in its own box at rest, ${fmt(exHome)} at 1.2 s, around it ${fmt(r.exAround)} to ${fmt(exAround)}; the painted-over box is within ${off} of the drawn bubble ${ex.bg} (CSS ${ex.cssBg}). Bloom "huge": ${fmt(r.bloom)} to ${fmt(bloom)} bright texels at 0.9 s.`);
      } finally { v.dispose(); }
    } },
  { name: 'Picking an effect tags the selection with no new elements', why: 'Select "blue" in a fixture composer with setBaseAndExtent(), press the Bloom chip, and watch the field with a MutationObserver',
    timeout: 8000,
    run: async () => {
      const v = await fixture({ thread: [], text: 'pack the blue umbrella' });
      const muts = [];
      const mo = new MutationObserver((list) => { for (const m of list) muts.push(m.type); });
      try {
        mo.observe(v.field, { childList: true, subtree: true, characterData: true, attributes: true });
        const node = v.field.firstChild;
        getSelection().setBaseAndExtent(node, 9, node, 13);
        await until(() => v.comp.sel?.start === 9 && v.comp.sel?.end === 13, 1000);
        const focused = document.activeElement === v.field;
        v.card.querySelector('.wf-fx [data-fx="bloom"]').click();
        await v.nextPaint();
        await frame();
        const tag = v.comp.tags[0], sel = getSelection();
        const caret = sel.rangeCount && v.field.contains(sel.anchorNode) ? offsetIn(v.field, sel.anchorNode, sel.anchorOffset) : null;
        const e = v.entries.get(v.field), kids = elementKids(v.field), whileSelected = v.stamped;
        getSelection().removeAllRanges();
        await until(() => v.comp.sel === null, 1000);
        await v.nextPaint();
        const drawn = v.stamped;
        // A selection over the tagged word hands it back to the browser's own drawing, highlight included.
        getSelection().setBaseAndExtent(node, 10, node, 12);
        await until(() => v.comp.sel?.start === 10, 1000);
        await v.nextPaint();
        const underSel = v.stamped;
        getSelection().removeAllRanges();
        const ok = whileSelected === (focused ? 4 : 0) && drawn === 4 && underSel === 0 && tag && tag.start === 9 && tag.end === 13 && tag.fx === 'bloom' && muts.length === 0 && kids === 0 && v.field.textContent === 'pack the blue umbrella' && e.glyphs.length === 4 && v.field.isContentEditable;
        return need(ok, `Tag ${tag ? `${tag.fx} ${tag.start}-${tag.end}` : 'none'}, ${e.glyphs.length} glyph slices: ${whileSelected} stamped while "blue" was still selected, ${drawn} once the selection was gone, ${underSel} while "lu" was selected. ${muts.length} mutations in the field, ${kids} element children. The field ${focused ? 'took focus from setBaseAndExtent(), and the caret moved past the word to offset ' + caret : 'did not take focus, so the selection was left as it was'}.`);
      } finally {
        mo.disconnect();
        if (document.activeElement === v.field) v.field.blur();
        getSelection().removeAllRanges();
        v.dispose();
      }
    } },
  { name: 'A sent message keeps its effect on the word', why: 'Tag "blue" with Shake in a fixture, send it, then compare plain copies of the new bubble at two frozen times',
    timeout: 8000,
    run: async () => {
      const v = await fixture({ thread: [], text: 'pack the blue umbrella' });
      try {
        v.tagRange(9, 13, 'shake');
        v.send();
        await until(() => v.sends === 1, 2000);
        const li = v.thread.lastElementChild, e = v.entries.get(li);
        v.at = 0; const a = await readCopy(v);
        v.at = 0.035; const b = await readCopy(v);
        const cr = v.card.getBoundingClientRect(), r = li.getBoundingClientRect(), k = a.k;
        let diff = 0;
        for (let y = Math.floor((r.top - cr.top) * k); y < Math.ceil((r.bottom - cr.top) * k); y++) for (let x = Math.floor((r.left - cr.left) * k); x < Math.ceil((r.right - cr.left) * k); x++) {
          const i = (y * a.w + x) * 4;
          if (Math.abs(a.data[i] - b.data[i]) > 60) diff++;
        }
        const ok = v.field.textContent === '' && elementKids(v.field) === 0 && li.textContent === 'pack the blue umbrella' && li.dataset.fx === 'shake 9-13' && li.childNodes.length === 1 && e.glyphs.length === 4 && diff > 150;
        return need(ok, `Field "${v.field.textContent}", bubble "${li.textContent}" with data-fx="${li.dataset.fx}" and ${li.childNodes.length} child node, ${e.glyphs.length} glyph slices. ${fmt(diff)} texels of the bubble changed between 0 s and 0.035 s.`);
      } finally { v.dispose(); }
    } },
  { name: 'The controls are hit where they are drawn', why: 'Card height against the canvas, then elementsFromPoint() at the Send button, the field and the bottom row of chips (centre, 1 px above the bottom edge, 4 px below), on a fixture and on the demo',
    run: async () => {
      const v = await fixture({ thread: [], h: 330 });
      try {
        const probe = (cv, cardEl) => {
          const c = cv.getBoundingClientRect(), k = cardEl.getBoundingClientRect();
          const ox = c.left + cv.clientLeft, oy = c.top + cv.clientTop;
          const at = (el) => { const r = el.getBoundingClientRect(); return { x: ox + (r.left - k.left) + r.width / 2, y: oy + (r.top - k.top), h: r.height }; };
          const send = cardEl.querySelector('.wf-send'), fld = cardEl.querySelector('.wf-field'), chip = [...cardEl.querySelectorAll('.wf-fx button')].pop();
          const s = at(send), f = at(fld), b = at(chip);
          const hits = {
            send: document.elementsFromPoint(s.x, s.y + s.h / 2).includes(send),
            field: document.elementsFromPoint(f.x, f.y + f.h / 2).includes(fld),
            chip: document.elementsFromPoint(b.x, b.y + b.h / 2).includes(chip),
            edge: document.elementsFromPoint(b.x, b.y + b.h - 1).includes(chip),
            below: !document.elementsFromPoint(b.x, b.y + b.h + 4).includes(chip),
          };
          return { hits, dy: oy - k.top, dh: Math.abs(k.height - cv.clientHeight), first: say(document.elementsFromPoint(b.x, b.y + b.h / 2).find((e) => cv.contains(e))) };
        };
        const fx = probe(v.canvas, v.card);
        // The demo: if its bottom row is off screen, bring the canvas into view, probe, and put the scroll back in the same task.
        const sx = scrollX, sy = scrollY, chip = [...pageCard.querySelectorAll('.wf-fx button')].pop().getBoundingClientRect();
        let moved = false;
        if (chip.top < 0 || chip.bottom > innerHeight) { canvas.scrollIntoView({ block: 'center', behavior: 'instant' }); moved = true; }
        const demo = probe(canvas, pageCard);
        if (moved) scrollTo({ left: sx, top: sy, behavior: 'instant' });
        const all = (p) => Object.values(p.hits).every(Boolean) && Math.abs(p.dy) <= 1 && p.dh <= 2;
        const line = (p) => `${Object.entries(p.hits).filter(([, ok]) => ok).map(([n]) => n).join(', ')} hit; card ${p.dh.toFixed(1)} px off the canvas height, ${p.dy.toFixed(2)} px vertical offset; chip centre ${p.first}`;
        return need(all(fx) && all(demo), `Fixture: ${line(fx)}. Demo${moved ? ' (scrolled into view and back in one task)' : ''}: ${line(demo)}.`);
      } finally { v.dispose(); }
    } },
  { name: 'Reduced motion draws the same still frame twice', why: 'Two fresh fixtures held still with the seeded thread, hash a plain copy of each',
    timeout: 8000,
    run: async () => {
      const shot = async () => {
        const v = await fixture({ still: true });
        try {
          const img = await readCopy(v);
          let hash = 2166136261;
          for (let i = 0; i < img.data.length; i += 4) hash = Math.imul(hash ^ img.data[i] ^ (img.data[i + 1] << 8) ^ (img.data[i + 2] << 16), 16777619);
          return { hash: hash >>> 0, stamped: v.stamped, painted: v.painted };
        } finally { v.dispose(); }
      };
      const a = await shot(); await frame(); const b = await shot();
      return need(a.hash === b.hash && a.stamped > 20, `Hashes ${a.hash.toString(16)} and ${b.hash.toString(16)}, ${a.stamped} glyphs stamped in each still frame.`);
    } },
  { name: 'Pixels are read only from plain copies', why: 'Build a fixture and send a tagged line, and compare the guard\'s counts of reads of drawable canvases and unasked GPU readbacks',
    run: async () => {
      const g = window.__gfx ?? {};
      const before = { copy: g.copyReads ?? 0, reads: copyStats.reads, unasked: g.reads?.unasked ?? 0 };
      const v = await fixture({ thread: [], text: 'the kettle is on' });
      try {
        v.tagRange(4, 10, 'ripple'); await v.nextPaint();
        v.send(); await until(() => v.sends === 1, 2000); await v.nextPaint();
        const after = { copy: g.copyReads ?? 0, reads: copyStats.reads, unasked: g.reads?.unasked ?? 0 };
        const plain = !scratch.hasAttribute('layoutsubtree') && !scratch.isConnected;
        return need(after.copy === before.copy && after.reads > before.reads && plain && (g.frequentDrawable ?? 0) === 0 && after.unasked === before.unasked,
          `getImageData() on drawable canvases: ${after.copy - before.copy}. Reads of the plain copy: ${after.reads - before.reads} (one per change of text, tags or box). Drawable canvases made with willReadFrequently: ${g.frequentDrawable ?? 0}. New unasked GPU readbacks: ${after.unasked - before.unasked}.`);
      } finally { v.dispose(); }
    } },
  { name: 'A frame with all six effects draws in time', why: 'Average and worst time of the effect pass (erase and stamp) over 30 paints of a fixture with the seeded thread, at this device\'s scale',
    timeout: 8000,
    run: async () => {
      const v = await fixture();
      try {
        const times = [];
        for (let i = 0; i < 30; i++) await v.nextPaint(() => times.push(v.fxMs));
        const avg = times.reduce((a, b) => a + b, 0) / times.length, worst = Math.max(...times);
        return need(avg < 8, `${avg.toFixed(2)} ms average, ${worst.toFixed(2)} ms worst (first paint after mount rebuilds the slices), ${v.stamped} glyphs a frame at scale ${(v.canvas.width / v.canvas.clientWidth).toFixed(3)}.`);
      } finally { v.dispose(); }
    } },
  { name: 'The canvases stay under the phone limits', why: 'Megapixels of the demo canvas, the guard\'s memory estimate and lost contexts',
    run: async () => {
      const mp = (canvas.width * canvas.height) / 1e6, m = window.__gfx?.memory?.() ?? { bytes: 0 }, lost = window.__gfx?.lost?.length ?? 0;
      return need(mp < 4 && m.bytes / 1048576 < 96 && lost === 0, `Demo canvas ${mp.toFixed(2)} MP, all canvases ${(m.bytes / 1048576).toFixed(1)} MB, ${lost} lost.`);
    } },
  stillDrawn(() => [{
    name: 'word-fx card',
    ink: async () => {
      if (app.plain) return null;
      const c = document.createElement('canvas');
      c.width = Math.min(200, canvas.width || 1); c.height = Math.min(200, canvas.height || 1);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(canvas, 0, 0, c.width, c.height);
      return inkFraction(g);
    },
  }]),
];
runTests($('tests'), supported ? tests : []);
