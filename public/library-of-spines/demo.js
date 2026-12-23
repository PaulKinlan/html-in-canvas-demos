// A bookcase of this site's pages. Every spine is a button. Pull one out and it turns, opens, and its right-hand
// page is the running page in an iframe. There's only one iframe, and it's filled when a book comes off the shelf.
import { banner, runTests, testStage } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('case'), wood = $('wood'), cover = $('cover'), reader = $('reader'), bar = $('bar'), status = $('status');
const spines = [...canvas.querySelectorAll('.spine')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (t) => { status.textContent = t; };
const COLORS = ['#8c2f2b', '#1f4b5c', '#c08a2e', '#3f5b3a', '#5a3560', '#b4532a', '#2b3a67'];

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform float uTime, uMode, uDim, uLit, uSwap; uniform vec3 uColor;
in vec2 vUv; out vec4 outColor;
// Whole numbers, so a phone GPU can't round neighbouring cells differently (see PR 190).
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 px = vUv * uSize; vec4 c;
  if (uMode < 0.5) {                                   // the bookcase: back panel, two shelves, the frame
    float grain = noise(vec2(px.x * 0.35, px.y * 0.02)) * 0.6 + noise(vec2(px.x * 1.3, px.y * 0.05)) * 0.4;
    vec3 back = mix(vec3(0.10, 0.06, 0.04), vec3(0.17, 0.10, 0.06), grain);
    float along = noise(vec2(px.x * 0.02, px.y * 0.6)) * 0.6 + noise(vec2(px.x * 0.05, px.y * 1.9)) * 0.4;
    vec3 plank = mix(vec3(0.42, 0.25, 0.13), vec3(0.60, 0.38, 0.21), along);
    vec3 col = back;
    for (int i = 0; i < 2; i++) {
      float base = i == 0 ? SHELF0 : SHELF1, d = px.y - base;
      col *= 1.0 - 0.55 * smoothstep(-250.0, -205.0, d) * step(d, 0.0) * (1.0 - smoothstep(-205.0, -120.0, d)) * 0.6;
      if (d > 0.0 && d < 20.0) col = plank * (d < 3.0 ? 1.25 : 0.95 - d * 0.012);
      if (d >= 20.0 && d < 44.0) col *= mix(0.35, 1.0, (d - 20.0) / 24.0);
    }
    float edge = min(px.x, uSize.x - px.x);
    if (edge < 12.0 || px.y < 14.0) col = mix(vec3(0.40, 0.24, 0.13), vec3(0.55, 0.35, 0.19), grain) * (edge < 12.0 ? 0.75 + edge * 0.02 : 1.0);
    c = vec4(col, 1.0);
  } else if (uMode < 1.5) {                            // a spine: cloth, rounded, with the title's picture in gilt
    vec4 t = texture(uTex, vUv);
    float round = 0.45 + 0.65 * sin(3.14159 * clamp(vUv.x * 0.94 + 0.03, 0.0, 1.0));
    float cloth = 0.94 + 0.06 * (sin(px.x * 3.1) * sin(px.y * 3.1)) + 0.08 * (noise(px * 0.4) - 0.5);
    vec3 col = uColor * cloth;
    float band = step(abs(px.y - 20.0), 1.2) + step(abs(px.y - 26.0), 0.7) + step(abs(uSize.y - px.y - 20.0), 1.2) + step(abs(uSize.y - px.y - 26.0), 0.7);
    vec3 gilt = vec3(0.95, 0.80, 0.45);
    col = mix(col, gilt, min(band, 1.0) * 0.85);
    col = col * round * (1.0 - t.a) + t.rgb * (0.7 + 0.4 * round);
    c = vec4(col, 1.0);
  } else if (uMode < 2.5) {                            // front cover, with the cover element on cloth
    vec4 t = texture(uTex, vUv);
    float cloth = 0.95 + 0.05 * sin(px.x * 3.1) * sin(px.y * 3.1);
    vec3 col = uColor * cloth * (0.75 + 0.25 * smoothstep(0.0, 0.06, vUv.x)) * (1.0 - t.a) + t.rgb;
    c = vec4(col * uLit, 1.0);
  } else if (uMode < 3.5) {                            // inside of the cover: marbled endpaper
    vec2 q = px * 0.018; q += 1.6 * vec2(noise(q * 1.3), noise(q * 1.3 + 9.0)); float v = noise(q * 2.2), w = 0.5 + 0.5 * sin(v * 26.0);
    c = vec4(mix(mix(uColor * 1.25, vec3(0.93, 0.88, 0.78), w), vec3(0.85, 0.65, 0.3), smoothstep(0.93, 1.0, w)) * uLit, 1.0);
  } else if (uMode < 4.5) {                            // plain board or the block of pages
    float line = 0.93 + 0.07 * sin(px.x * 2.4);
    c = vec4(uColor * line * uLit, 1.0);
  } else if (uMode > 5.5) {                            // an element as it is, for the two buttons under the book
    c = texture(uTex, vUv);
  } else {                                             // the page: paper, and the page's picture over it once there is one
    vec4 t = texture(uTex, vUv);
    vec3 paper = vec3(0.97, 0.95, 0.90) - 0.03 * noise(px * 0.5);
    vec3 col = mix(paper, t.rgb + paper * (1.0 - t.a), uSwap);
    col *= 1.0 - 0.28 * exp(-px.x / 7.0);              // the shadow in the gutter
    c = vec4(col * uLit, 1.0);
  }
  outColor = vec4(c.rgb * (1.0 - uDim), c.a);
}`;
// #endregion shader

// #region books
// Where each book stands. A spine is a button, so its picture, its name and its press all come from the same element.
const SHELVES = [292, 566];
let W = 0, H = 0, PW = 0, PH = 500, TOP = 40, laidOut = '';
const books = spines.map((el, i) => ({ el, i, href: el.value, title: el.textContent.trim(), color: rgb(COLORS[(i * 3 + (i > 6 ? 1 : 0)) % COLORS.length]), h: 190 + (i * 37) % 44, x: 0, y: 0, scroll: 0, dirty: false }));
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255); }
function layout() {
  const key = `${canvas.clientWidth}x${canvas.clientHeight}`;
  if (key === laidOut) return;
  laidOut = key; W = canvas.clientWidth; H = canvas.clientHeight;
  PW = Math.min(360, W - 44);
  for (const el of [reader, cover]) { el.style.width = `${PW}px`; el.style.height = `${PH}px`; }
  bar.style.width = `${PW}px`;
  const per = 7, w = Math.min(50, (W - 36) / per);
  books.forEach((b, i) => {
    b.w = w - 2 - (i * 5) % 6; b.el.style.width = `${b.w}px`; b.el.style.height = `${b.h}px`;
    b.x = 18 + (i % per) * w + w / 2; b.y = SHELVES[Math.floor(i / per)] - b.h / 2;
  });
}
// #endregion books

// #region pose
// k is how far through the move a book is: 0 on the shelf, 1 pulled out, 2 turned to show its cover, 3 open.
let book = null, k = 0, want = 0;
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const D = 1100;
function camera() { const p = new DOMMatrix(); p.m34 = -1 / D; return new DOMMatrix().translate(W / 2, H / 2).multiply(p).translate(-W / 2, -H / 2); }
function pose(b) {
  const out = ease(k), turn = ease(k - 1), open = ease(k - 2), size = mix(1, PH / b.h, turn), deep = PW / (PH / b.h);
  const m = camera().translate(mix(b.x, (W - PW) / 2, turn), mix(b.y, TOP + PH / 2, turn), mix(0, 120, out) * (1 - turn)).scale(size, size, size).rotate(0, -90 * turn, 0);
  const side = m.translate(b.w / 2, -b.h / 2, turn ? -0.01 : 0).rotate(0, 90, 0);
  return { spine: m.translate(-b.w / 2, -b.h / 2), board: side.translate(0, 0, -1), page: side, cover: side.rotate(0, -168 * open, 0), deep, open, turn };
}
// #endregion pose

// #region still
// When a book goes back, its page's last picture is copied into a texture of its own. If you open the book again,
// that still is on the page straight away, and the running page takes over when it has loaded. The copy is made on
// the GPU, and only the last three books keep one.
const stills = new Map();
function keepStill(b, from) {
  if (!from || !live) return;
  const gl = stage.gl, tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from.tex, 0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 0, 0, from.w, from.h, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  if (stills.has(b)) gl.deleteTexture(stills.get(b));
  stills.delete(b); stills.set(b, tex);
  if (stills.size > 3) { const [old, t] = stills.entries().next().value; gl.deleteTexture(t); stills.delete(old); }
}
// #endregion still

// #region load
// One iframe for the whole library. location.replace() fills it without adding to the Back button's history.
let live = false, loaded = null, loads = 0, asked = 0;
const HIDE = '#site-nav,.checks-gate,#test-stage{display:none!important}';
function load(b) {
  if (loaded === b) { live = true; return; }           // the same book again: it's still running, nothing to load
  live = false; loaded = b; asked = performance.now(); loads++;
  reader.title = b.title;
  reader.contentWindow.location.replace(`${b.href}?autochecks=0`);
}
reader.addEventListener('load', () => {
  const doc = reader.contentDocument, b = loaded;
  if (!b || !doc || doc.URL === 'about:blank') return;
  doc.head.append(Object.assign(doc.createElement('style'), { textContent: HIDE }));
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) putBack(); });
  reader.contentWindow.scrollTo(0, b.scroll);
  // Give the page two frames to draw at its old scroll position, then let it take over from the still.
  setTimeout(() => { if (loaded === b) { live = true; b.ms = Math.round(performance.now() - asked); if (want === 3) say(`Reading "${b.title}". The page took ${b.ms} ms to load.`); canvas.requestPaint(); } }, 60);
});
// #endregion load

// #region draw
let stage = null, visible = false, queued = 0, last = 0, readerTex = null, swap = 0, spent = 0, moves = 0, reported = false;
const uploaded = new Set();
const region = (el, m) => { const u = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: m ? new DOMMatrix().scale(u, u).multiply(m) : new DOMMatrix().translate(4, 4).scale(0.001) }); el.toggleAttribute('data-moved'); };
let regions = '';
function frame(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  layout();
  const changed = e.changedElements ? [...e.changedElements] : null;
  for (const el of [wood, cover, bar, ...spines]) if (!uploaded.has(el) || !changed || changed.includes(el)) { stage.upload(el); uploaded.add(el); }
  // The iframe's picture is only taken while its page is the one to show. While another loads, the old texture is left alone.
  if (live && book && (!readerTex || !changed || changed.includes(reader) || swap === 0)) readerTex = stage.upload(reader);
  if (k !== want) { const step = dt * (reduced.matches ? 60 : 1.7); k = want > k ? Math.min(want, k + step) : Math.max(want, k - step); }
  if (book) { swap = live ? Math.min(1, swap + (reduced.matches ? 1 : dt * 6)) : 0; }

  stage.begin([0.1, 0.06, 0.04, 1]);
  const gl = stage.gl, clip = new DOMMatrix([2 / W, 0, 0, -2 / H, -1, 1]); clip.m33 = 0;
  const quad = (el, m, w, h, mode, color, o = {}) => stage.quad(el, clip.multiply(m).scale(w, h).toFloat32Array(), (g, u) => {
    g.uniform1f(u('uMode'), mode); g.uniform3f(u('uColor'), ...color); g.uniform2f(u('uSize'), o.w ?? w, o.h ?? h);
    g.uniform1f(u('uDim'), o.dim ?? 0); g.uniform1f(u('uLit'), o.lit ?? 1); g.uniform1f(u('uSwap'), o.swap ?? 0);
    if (o.tex) g.bindTexture(g.TEXTURE_2D, o.tex);
  });
  const dim = book ? ease(k / 2) * 0.62 : 0, cam = camera();
  quad(wood, new DOMMatrix(), W, H, 0, [0, 0, 0], { dim });
  for (const b of books) if (b !== book) quad(b.el, cam.translate(b.x - b.w / 2, b.y - b.h / 2), b.w, b.h, 1, b.color, { dim });
  if (book) {
    const p = pose(book), b = book, w = p.deep, h = b.h, dark = b.color.map((v) => v * 0.8), swung = 168 * p.open;
    if (p.turn > 0) {
      quad(wood, p.board.translate(-1, -2), w + 4, h + 4, 4, dark);
      const still = stills.get(b), show = live && swap > 0;
      if (!live && still) quad(reader, p.page, w, h, 5, [1, 1, 1], { w: PW, h: PH, swap: 1, tex: still });
      else quad(show ? reader : wood, p.page, w, h, 5, [1, 1, 1], { w: PW, h: PH, swap: show ? swap : 0 });
      if (show && still) swap = 1;                     // the still already shows this page, so there's nothing to fade from
      quad(swung < 90 ? cover : wood, p.cover.translate(-1, -2), w + 3, h + 4, swung < 90 ? 2 : 3, b.color, { w: PW, h: PH, lit: 1 - 0.45 * Math.sin(Math.min(1, swung / 168) * Math.PI) });
    }
    if (p.turn < 1) quad(b.el, p.spine, b.w, h, 1, b.color);
    if (k > 2.6) quad(bar, new DOMMatrix().translate((W - PW) / 2, TOP + PH + 12), PW, bar.offsetHeight, 6, [1, 1, 1]);
  }
  // #region hits
  // Hit regions only move when a book has settled, so they're set once for each state and not every frame.
  const state = !book ? 'shelf' : k === 3 ? (live ? 'open' : 'loading') : 'moving';
  if (regions !== state + laidOut) {
    regions = state + laidOut;
    for (const b of books) region(b.el, state === 'shelf' ? cam.translate(b.x - b.w / 2, b.y - b.h / 2) : null);
    const p = book && pose(book);
    region(reader, state === 'open' ? p.page.scale(p.deep / PW, book.h / PH) : null);
    region(bar, state === 'open' || state === 'loading' ? new DOMMatrix().translate((W - PW) / 2, TOP + PH + 12) : null);
    region(cover, null); region(wood, null);
  }
  // #endregion hits
  if (book && k === 0 && want === 0) { const b = book; book = null; for (const s of spines) s.inert = false; if (refocus) b.el.focus({ preventScroll: true }); requestAgain(); return; }
  const busy = k !== want || (book && live && swap < 1);
  if (busy) { if (dt) { spent += dt; moves++; } requestAgain(); } else last = 0;
  if (!reported && spent > 2.5) { reported = true; window.__gfx?.report?.('library-perf', `${(moves / spent).toFixed(0)} paints a second while a book moves`, { fps: moves / spent, w: canvas.width, h: canvas.height }); }
}
function requestAgain() { if (visible && !queued) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); }); }
// #endregion draw

// #region hands
let refocus = false;
function take(b) {
  if (book || !stage) return;
  book = b; want = 3; last = 0; swap = 0; refocus = false;
  cover.querySelector('h3').textContent = b.title; cover.querySelector('p').textContent = b.href;
  $('go').href = b.href;
  for (const s of spines) s.inert = true;              // the shelf is out of reach while you're holding a book
  load(b);
  say(`Taking "${b.title}" off the shelf.`);
  $('back').focus({ preventScroll: true });
  canvas.requestPaint();
}
function putBack() {
  if (!book || want === 0) return;
  try { book.scroll = reader.contentWindow.scrollY; } catch {}
  if (live && readerTex) keepStill(book, readerTex);
  refocus = canvas.contains(document.activeElement); want = 0; last = 0;
  say(`"${book.title}" is going back.`);
  canvas.requestPaint();
}
for (const b of books) b.el.addEventListener('click', () => take(b));
$('back').addEventListener('click', putBack);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') putBack(); });
// #endregion hands

function plain(note) {
  const div = Object.assign(document.createElement('div'), { className: 'plain-fallback' });
  canvas.replaceWith(div);
  for (const b of books) div.append(Object.assign(document.createElement('a'), { href: b.href, textContent: b.title }));
  say(note);
}
function start() {
  if (!supported) return plain('This browser has no HTML-in-canvas API for WebGL, so here are the pages as links.');
  try {
    stage = new ElementGL(canvas, { fragment: FRAGMENT.replace('SHELF0', '292.0').replace('SHELF1', '566.0'), onLost: () => { uploaded.clear(); stills.clear(); readerTex = null; regions = ''; say('The WebGL context was lost. Waiting for it to come back.'); }, onRestored: () => say('') });
  } catch (err) { return plain(`WebGL 2 didn't start (${err.message}). Here are the pages as links.`); }
  canvas.addEventListener('paint', frame);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '80px' }).observe(canvas);
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
}
start();

// #region checks
const DOC = (c, t) => `<body style="margin:0;background:${c}"><button style="width:80px;height:40px">${t}</button></body>`;
// draw() goes on in a new task. Going on inside the paint event lets the fixture's iframe be removed there, which
// crashes the tab.
async function frameBed() {
  const f = fixtureCanvas(testStage(), '<iframe drawable title="fixture" style="width:120px;height:80px;border:0"></iframe>', 240, 160);
  f.el = f.cv.firstElementChild;
  f.fill = (html) => new Promise((r) => { f.el.addEventListener('load', r, { once: true }); f.el.srcdoc = html; });
  f.draw = (fn) => new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); fn?.(f); f.ctx.drawElementImage(f.el, 60, 40, 120, 80); setTimeout(r); }, { once: true }); f.cv.requestPaint(); });
  return f;
}
const at = (f, x, y) => { const c = document.createElement('canvas'); c.width = 240; c.height = 160; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0); return [...g.getImageData(x, y, 1, 1).data]; };
const tests = [
  { name: 'An iframe that is a canvas child can be filled again and the new page gets drawn', expect: 'pass', why: 'One iframe serves the whole library.',
    run: async () => { const f = await frameBed(); await f.fill(DOC('rgb(200,40,40)', 'one')); await tick(); await tick(); await f.draw(); const a = at(f, 170, 110); await f.fill(DOC('rgb(40,40,200)', 'two')); await tick(); await tick(); await f.draw(); const b = at(f, 170, 110); return need(a[0] > 150 && b[2] > 150, `The same spot was rgb(${a.slice(0, 3)}) and then rgb(${b.slice(0, 3)}).`); } },
  { name: 'Moving an iframe\'s hit region doesn\'t reload its page', expect: 'pass', why: 'The reader is parked while a book moves and placed when it opens.',
    run: async () => { const f = await frameBed(); await f.fill(DOC('#fff', 'kept')); let n = 0; f.el.addEventListener('load', () => n++); f.el.contentWindow.mark = 7; f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().scale(0.001) }); await tick(); await tick(); await f.draw(); await tick(); return need(n === 0 && f.el.contentWindow.mark === 7, `Loads: ${n}. A value set in the page is still ${f.el.contentWindow.mark}.`); } },
  { name: 'A press reaches a control inside the drawn page', expect: 'pass', why: 'elementFromPoint() at the drawn button finds the iframe, and the same point inside it finds the button.',
    run: async () => { const f = await frameBed(); await f.fill(DOC('#fff', 'Press')); await tick(); await tick(); await f.draw(); f.el.toggleAttribute('data-moved'); await tick(); const b = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 80, b.top + 55), inner = f.el.contentDocument.elementFromPoint(20, 15); return need(hit === f.el && inner?.localName === 'button', `Canvas point (80, 55): ${hit?.localName ?? 'nothing'}. Inside: ${inner?.localName ?? 'nothing'}.`); } },
  { name: 'An inert spine takes no press', expect: 'pass', why: 'The shelf is inert while you hold a book.',
    run: async () => { const f = fixtureCanvas(testStage(), '<button drawable style="margin:0;width:100px;height:40px">Spine</button>', 160, 80), el = f.cv.firstElementChild; await tick(); await tick(); await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.drawElementImage(el, 0, 0, 100, 40); r(); }, { once: true }); f.cv.requestPaint(); }); await tick(); const b = f.cv.getBoundingClientRect(), look = () => document.elementFromPoint(b.left + 50, b.top + 20), a = look(); el.inert = true; await tick(); const c = look(); return need(a === el && c !== el, `Before: ${a?.localName}. Inert: ${c?.localName ?? 'nothing'}.`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
