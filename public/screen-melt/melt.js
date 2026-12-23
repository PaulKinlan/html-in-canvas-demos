// /screen-melt/: three views of live HTML in one canvas. Going from one to another melts the old view
// down the screen in uneven columns, the way Doom went from one level to the next, while the new view
// underneath is already live. The old view can come from a captureElementImage() picture, from the old
// element itself (still in the DOM until the melt ends), from a drawImage() copy of the canvas, or from
// the page before, carried across a real page load in sessionStorage.
import { banner, runTests, testStage, nextPaint } from '/shared/support.js';
import { mount, put, park, snapshot, supported, reducedMotion, inkIn, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const canvas = document.getElementById('screen');
const views = Object.fromEntries([...canvas.querySelectorAll('.view')].map((v) => [v.dataset.view, v]));
const status = document.getElementById('status');
const opt = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
for (const id of ['route', 'cols', 'style', 'speed']) if (params.has(id) && opt(id).querySelector(`[value="${params.get(id)}"]`)) opt(id).value = params.get(id);
let current = views[params.get('view')] ? params.get('view') : 'stage';
for (const [name, v] of Object.entries(views)) v.hidden = name !== current;

// #region melt
// Doom's melt, from wipe_initMelt and wipe_doMelt: the screen is 200 rows high and every column starts
// up to 15 ticks late, each one within a tick of its neighbour. A column that has started moves 1, 2,
// 3 ... rows a tick until it moves 16, then 8 rows a tick. 35 ticks a second.
const ROWS = 200, TICKS_PER_SECOND = 35;
function startColumns(count) {
  const y = new Array(count);
  y[0] = -Math.floor(Math.random() * 16);
  for (let i = 1; i < count; i++) y[i] = Math.max(-15, Math.min(0, y[i - 1] + Math.floor(Math.random() * 3) - 1));
  return y;
}
function tick(y) {
  let moving = false;
  for (let i = 0; i < y.length; i++) {
    if (y[i] < 0) { y[i]++; moving = true; }
    else if (y[i] < ROWS) { y[i] = Math.min(ROWS, y[i] + (y[i] < 16 ? y[i] + 1 : 8)); moving = true; }
  }
  return moving;
}
// #endregion melt

let pending = null;     // a picture from the page before, still decoding
let melt = null;        // { source, kind, width, prev, cur, ticks, t0, rate, frames, ms, max, draws }
const copy = document.createElement('canvas');   // a plain 2D canvas, never drawable, for the pixel copy
const copyCtx = copy.getContext('2d');

// #region source
// The picture of the old view, by route. Each one answers draw(ctx, sx, sw, sh, dy, dh, sy): draw the
// part of the old view at sx, sy (CSS pixels), sw wide and sh tall, at the same x, dy down and dh tall.
function oldPicture(route, leaving) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (route === 'snapshot') {
    const pic = snapshot(canvas, leaving);          // canvas.captureElementImage(leaving)
    if (pic) return { kind: 'captureElementImage()', pic, draw: (ctx, sx, sw, sh, dy, dh = sh, sy = 0) => ctx.drawElementImage(pic, sx, sy, sw, sh, sx, dy, sw, dh), done: () => pic.close?.() };
  }
  if (route === 'live') {
    // The old view stays in the DOM, inert, until the melt is over. Its clock keeps running.
    leaving.hidden = false;
    leaving.inert = true;
    return {
      kind: 'the old element', el: leaving,
      draw: (ctx, sx, sw, sh, dy, dh = sh, sy = 0) => ctx.drawElementImage(leaving, sx, sy, sw, sh, sx, dy, sw, dh),
      done: () => { leaving.inert = false; if (leaving.dataset.view !== current) leaving.hidden = true; },
    };
  }
  // 'copy' and 'page': the canvas as it looks now, including a melt that is half way through.
  if (copy.width !== canvas.width) copy.width = canvas.width;
  if (copy.height !== canvas.height) copy.height = canvas.height;
  copyCtx.clearRect(0, 0, copy.width, copy.height);
  copyCtx.drawImage(canvas, 0, 0);
  return fromImage(copy, 'a drawImage() copy', w, h);
}
function fromImage(img, kind, w, h) {
  const k = img.width / w;                           // device pixels of the copy per CSS pixel
  return { kind, draw: (ctx, sx, sw, sh, dy, dh = sh, sy = 0) => ctx.drawImage(img, sx * k, sy * k, sw * k, sh * k, sx, dy, sw, dh), done() {} };
}
// #endregion source

// #region go
function go(name) {
  if (!views[name] || name === current) return;
  const leaving = views[current];
  const hadFocus = leaving.contains(document.activeElement);
  const route = opt('route').value === 'page' ? 'copy' : opt('route').value;
  const source = reducedMotion() ? null : oldPicture(route, leaving);   // taken before anything changes
  finish();                                          // a melt that is still running ends here
  current = name;
  for (const [n, v] of Object.entries(views)) if (n === name || v !== source?.el) v.hidden = n !== name;
  if (source) begin(source);
  if (hadFocus) views[name].querySelector('[aria-current]')?.focus({ preventScroll: true });
  stage.request();
}
function begin(source) {
  const width = +opt('cols').value;
  const columns = startColumns(Math.ceil(canvas.clientWidth / width));
  const rate = opt('speed').value === 'slow' ? 6 : TICKS_PER_SECOND;
  melt = { source, width, prev: columns.slice(), cur: columns, ticks: 0, t0: performance.now(), rate, frames: 0, ms: 0, max: 0, draws: 0 };
}
function finish() {
  if (!melt) return;
  const m = melt;
  melt = null;
  m.source.done();
  if (m.frames) status.textContent = `Melted from ${m.source.kind} in ${m.frames} frames over ${Math.round(performance.now() - m.t0)} ms. ${m.cur.length} columns of ${m.width} px, ${m.draws} draws a frame. Recording a frame took ${(m.ms / m.frames).toFixed(2)} ms on average, ${m.max.toFixed(2)} ms at most.`;
}
// #endregion go

// #region paint
const stage = mount(canvas, (ctx, w, h, now) => {
  if (pending) { if (now - pending.since < 600) return true; pending = null; }
  const t = performance.now();
  if (!put(ctx, views[current], 0, 0, w, h) && melt) melt.t0 = now;   // the new view, live. Its hit region.
  if (!melt) return false;
  const m = melt;
  // Advance Doom's ticks to now, and keep the tick before for smooth movement between them.
  const want = Math.floor((now - m.t0) * m.rate / 1000);
  let moving = true;
  while (m.ticks < want && moving) { m.prev = m.cur.slice(); moving = tick(m.cur); m.ticks++; }
  const f = opt('step').checked ? 1 : Math.min(1, (now - m.t0) * m.rate / 1000 - m.ticks + 1);
  const smear = opt('style').value === 'smear';
  let draws = 1, left = 0;
  for (let i = 0; i < m.cur.length; i++) {
    const rows = Math.max(0, m.prev[i] + (m.cur[i] - m.prev[i]) * f);
    const dy = rows * h / ROWS;
    if (dy >= h) continue;
    left++;
    const sx = i * m.width, sw = Math.min(m.width, w - sx);
    if (smear && dy > 1) {
      // The top row of the column, stretched up behind it: the colour runs like wet paint.
      const run = Math.min(dy, h * 0.14);
      ctx.globalAlpha = 0.8;
      m.source.draw(ctx, sx, sw, 2, dy - run, run + 1, 4);   // rows 4 and 5, clear of the rounded edge
      ctx.globalAlpha = 1;
      draws++;
    }
    m.source.draw(ctx, sx, sw, h - dy, dy);
    draws++;
  }
  if (m.source.el) park(canvas, m.source.el);         // the old element's hit region was moved by its last column
  const ms = performance.now() - t;
  m.frames++; m.ms += ms; m.max = Math.max(m.max, ms); m.draws = Math.max(m.draws, draws);
  if (!left && m.ticks >= want) { finish(); return false; }
  return true;
});
// #endregion paint

// #region navigate
// The links are ordinary links to ?view=name. The Navigation API turns them, and the back button, into
// a melt in the same document. With "Load a new page" a link loads the page again for real.
function query(view) {
  const q = new URLSearchParams({ view });
  for (const id of ['route', 'cols', 'style', 'speed']) if (opt(id).value !== opt(id).options[0].value) q.set(id, opt(id).value);
  return `?${q}`;
}
function relink() { for (const a of canvas.querySelectorAll('a[data-to]')) a.href = query(a.dataset.to); }
relink();
for (const id of ['route', 'cols', 'style', 'speed']) opt(id).addEventListener('change', relink);

if (window.navigation) {
  navigation.addEventListener('navigate', (e) => {
    const url = new URL(e.destination.url);
    const view = url.searchParams.get('view');
    if (url.pathname !== location.pathname || !views[view] || !e.canIntercept || e.downloadRequest || e.formData || e.navigationType === 'reload') return;
    // A real page load only for a new link press. Going back to an entry made in this document stays here.
    if (opt('route').value === 'page' && e.navigationType === 'push' && !e.destination.sameDocument) return;
    e.intercept({ scroll: 'manual', focusReset: 'manual', handler: async () => go(view) });
  });
} else {
  canvas.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-to]');
    if (!a || opt('route').value === 'page') return;
    e.preventDefault();
    history.pushState(null, '', a.href);
    go(a.dataset.to);
  });
  addEventListener('popstate', () => go(new URLSearchParams(location.search).get('view') || 'stage'));
}
// #endregion navigate

// #region page
// Across a real page load: the old page copies its canvas and leaves the picture in sessionStorage as a
// JPEG; the new page decodes it and melts it away over its own first view.
addEventListener('pageswap', () => {
  if (opt('route').value !== 'page' || !canvas.clientWidth) return;
  oldPicture('copy', views[current]);
  try {
    sessionStorage.setItem('screen-melt', JSON.stringify({ at: Date.now(), url: copy.toDataURL('image/jpeg', 0.85) }));  // gfx-allow: timed-readback once, as the page is left
  } catch (err) { window.__gfx?.report?.('error', `screen-melt: picture not kept: ${err.message}`); }
});
{
  const saved = JSON.parse(sessionStorage.getItem('screen-melt') || 'null');
  sessionStorage.removeItem('screen-melt');
  if (saved && Date.now() - saved.at < 10000 && opt('route').value === 'page' && !reducedMotion()) {
    const img = new Image();
    const since = performance.now();
    pending = { since };
    img.src = saved.url;
    img.decode().then(() => {
      pending = null;
      begin(fromImage(img, `the page before (${Math.round(saved.url.length / 1024)} kB in sessionStorage, decoded ${Math.round(performance.now() - since)} ms after the script ran)`, canvas.clientWidth, canvas.clientHeight));
      stage.request();
    }, () => { pending = null; stage.request(); });
  }
}
// #endregion page

// The view's own controls.
{
  // The clock on the stage view runs while the canvas is on screen. With "The old element" it keeps
  // running while the view melts away. A hidden view has no picture, so its changes cost no paint.
  let shown = 0, start = performance.now(), timer = 0;
  const clock = document.getElementById('clock');
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    timer = e.isIntersecting ? setInterval(() => {
      if (views.stage.hidden) return;
      const s = (performance.now() - start) / 1000;
      clock.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
    }, 100) : 0;
  }).observe(canvas);
  document.getElementById('retry').addEventListener('click', () => {
    start = performance.now();
    document.getElementById('tries').textContent = ++shown;
  });
  const diff = document.getElementById('difficulty'), out = document.getElementById('difficulty-out');
  const names = ['Gentle', 'Fair', 'Hard', 'Cruel', 'Unfair'];
  diff.addEventListener('input', () => { out.textContent = names[diff.value - 1]; });
  canvas.querySelector('.rooms').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    document.getElementById('seen').textContent = canvas.querySelectorAll('.rooms [aria-pressed=true]').length;
  });
}
window.__melt = { canvas, views, go, get melt() { return melt; } };

// ---------------------------------------------------------------- live checks, on their own fixtures
const PAIR = `<div drawable id="m-old" style="width:240px;height:120px;display:flex"><i style="flex:1;background:#d22"></i><i style="flex:1;background:#22d"></i></div>
  <div drawable id="m-new" style="width:240px;height:120px;background:#2b2"><button style="width:240px;height:120px;border:0;background:#2b2">new</button></div>`;
async function pair() {
  const f = fixtureCanvas(testStage(), PAIR, 240, 120);
  await nextPaint(f.cv);
  f.old = f.cv.querySelector('#m-old'); f.new = f.cv.querySelector('#m-new'); f.button = f.new.querySelector('button');
  return f;
}
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const rgb = (ctx, x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
const red = ([r, g, b]) => r > 150 && g < 90 && b < 90, blue = ([r, g, b]) => b > 150 && r < 90, green = ([r, g, b]) => g > 120 && r < 90 && b < 90;
function columns(ctx, src, f, step = 12) {
  for (let x = 0; x < 240; x += step) ctx.drawElementImage(src, x, 0, step, 120, x, x / 4, step, 120);
}
const tests = [
  { name: 'A captureElementImage() picture can be drawn in columns with source rectangles', expect: 'pass', why: 'Snapshot the old view, then 20 nine-argument drawElementImage() calls, each column 12 px wide and moved down by x / 4',
    run: async () => {
      const f = await pair(), pic = f.cv.captureElementImage(f.old);
      f.ctx.reset(); f.ctx.drawElementImage(f.new, 0, 0, 240, 120); columns(f.ctx, pic, f); pic.close();
      const top = rgb(f.ctx, 230, 20), low = rgb(f.ctx, 230, 110), first = rgb(f.ctx, 4, 4);
      return need(blue(low) && green(top) && red(first), `Last column: new view (${top}) above, old view (${low}) slid down. First column ${first}.`);
    } },
  { name: 'Source rectangles are in the element\'s CSS pixels under a scaled context', expect: 'pass', why: 'ctx.scale(2, 2), then drawElementImage(old, 120, 0, 120, 120, 0, 0, 120, 120) should copy the blue right half to the left',
    run: async () => {
      const f = await pair();
      f.cv.width = 480; f.cv.height = 240;
      await nextPaint(f.cv);
      f.ctx.reset(); f.ctx.scale(2, 2); f.ctx.drawElementImage(f.old, 120, 0, 120, 120, 0, 0, 120, 120);
      const p = rgb(f.ctx, 60, 60);
      return need(blue(p), `Device pixel 60,60 is ${p}: the source x of 120 is a CSS pixel of the element.`);
    } },
  { name: 'Drawing the live old element in columns leaves its hit region on the last column only', expect: 'pass', why: 'drawElementImage(old, sx, 0, 12, 120, …) twenty times over the new view, then elementFromPoint() on an early column and on the last one',
    run: async () => {
      const f = await pair();
      f.ctx.reset(); f.ctx.drawElementImage(f.new, 0, 0, 240, 120); columns(f.ctx, f.old, f);
      f.old.toggleAttribute('data-moved');
      const r = f.cv.getBoundingClientRect();
      const early = document.elementFromPoint(r.left + 30, r.top + 100), last = document.elementFromPoint(r.left + 234, r.top + 100);
      return need(early === f.button && f.old.contains(last), `Over the drawn pixels of column 3: ${early?.localName}${early === f.button ? ' of the new view' : ''}. Over the last column: ${f.old.contains(last) ? 'the old element' : last?.localName}.`);
    } },
  { name: 'A snapshot drawn over the new view does not take input', expect: 'pass', why: 'Snapshot the old view and hide it, as the demo does. Draw the new view whole and the snapshot over all of it, then elementFromPoint() in the middle',
    run: async () => {
      const f = await pair(), pic = f.cv.captureElementImage(f.old);
      f.old.style.display = 'none';
      f.ctx.reset(); f.ctx.drawElementImage(f.new, 0, 0, 240, 120); f.ctx.drawElementImage(pic, 0, 0, 240, 120); pic.close();
      f.button.toggleAttribute('data-moved');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 120, r.top + 60), p = rgb(f.ctx, 60, 60);
      return need(hit === f.button && red(p), `The pixel is the old view (${p}) and the tap goes to ${hit === f.button ? 'the new view\'s button' : hit?.localName}.`);
    } },
  { name: 'drawImage() of a drawable canvas copies the HTML it drew', expect: 'pass', why: 'Draw the old view, drawImage() the canvas into a plain 2D canvas, read the copy, then toDataURL() it',
    run: async () => {
      const f = await pair();
      f.ctx.reset(); f.ctx.drawElementImage(f.old, 0, 0, 240, 120);
      const c = document.createElement('canvas'); c.width = 240; c.height = 120;
      const cc = c.getContext('2d'); cc.drawImage(f.cv, 0, 0);
      const p = [...cc.getImageData(200, 60, 1, 1).data].slice(0, 3), url = c.toDataURL('image/jpeg', 0.85);
      return need(blue(p) && url.startsWith('data:image/jpeg'), `Copy pixel ${p}. The copy is not tainted: a ${Math.round(url.length / 1024)} kB JPEG data URL.`);
    } },
  { name: 'Cost of 100 columns from each source', expect: 'pass', why: 'Time 100 column draws, 2.4 px wide, from a captureElementImage() picture, from the live element and from a drawImage() copy. Repeated 10 times. This is the time to record the calls, not to rasterise them.',
    run: async () => {
      const f = await pair(), pic = f.cv.captureElementImage(f.old);
      f.ctx.reset(); f.ctx.drawElementImage(f.old, 0, 0, 240, 120);
      const c = document.createElement('canvas'); c.width = 240; c.height = 120; c.getContext('2d').drawImage(f.cv, 0, 0);
      const time = (draw) => { const t = performance.now(); for (let k = 0; k < 10; k++) for (let i = 0; i < 100; i++) draw(i * 2.4); return (performance.now() - t) / 10; };
      const a = time((x) => f.ctx.drawElementImage(pic, x, 0, 2.4, 120, x, 5, 2.4, 115));
      const b = time((x) => f.ctx.drawElementImage(f.old, x, 0, 2.4, 120, x, 5, 2.4, 115));
      const d = time((x) => f.ctx.drawImage(c, x, 0, 2.4, 120, x, 5, 2.4, 115));
      pic.close();
      return `Per frame of 100 columns: captureElementImage() ${a.toFixed(2)} ms, live element ${b.toFixed(2)} ms, drawImage() copy ${d.toFixed(2)} ms.`;
    } },
  { name: 'The Navigation API can turn a link into a melt, and pageswap can keep the old picture', expect: 'pass', why: 'navigation, NavigateEvent.intercept() and the pageswap and pagereveal events exist. Nothing is navigated.',
    run: async () => {
      const have = { navigation: 'navigation' in window, intercept: typeof NavigateEvent !== 'undefined' && 'intercept' in NavigateEvent.prototype, pageswap: 'onpageswap' in window, pagereveal: 'onpagereveal' in window };
      const missing = Object.entries(have).filter(([, v]) => !v).map(([k]) => k);
      return need(!missing.length, missing.length ? `Missing: ${missing.join(', ')}.` : 'All four are there.');
    } },
  { name: 'The screen above still has a picture', expect: 'pass', why: 'Read the visible canvas after the fixtures came and went',
    run: async () => {
      if (stage.plain || canvas.dataset.plain) return 'Shown as plain HTML.';
      const ink = inkIn(stage.ctx, 0, 0, canvas.clientWidth, canvas.clientHeight);
      return need(ink > 0.5, `${Math.round(ink * 100)}% of the canvas has ink.`);
    } },
];
runTests(document.getElementById('tests'), supported ? tests : []);
