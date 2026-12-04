// /vanish-input/: a live <form> drawn by a 2D canvas. On submit the field's text box is copied once out of
// the drawable canvas into a plain canvas, the dark glyph texels of that copy become ember particles, and the
// live field is cleared. The drawable canvas is never read with getImageData() and never has
// willReadFrequently: only the plain copy is read, once per send.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, reducedMotion } from '/lib/stage-2d.js';

const STILL_AT = 1.3;           // seconds of simulation shown as the still frame under reduced motion
const SEED_AHEAD = 0.9;         // the first plume on load is drawn this far in, so it is visible on first paint
const MAX_EMBERS = 2600;
const STEP = 1 / 60;
const FIELD_BG = '#f3ecdf';

// #region rng
// A seeded generator, so the same text gives the same plume, and the reduced-motion frame is the same every time.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashText(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// #endregion rng

// Ember colours by age: the glyph's own ink, a white flash, orange, red, then nothing.
const STOPS = [[0, 28, 23, 18, 1], [0.06, 255, 241, 196, 1], [0.3, 255, 170, 64, 0.95], [0.62, 255, 86, 31, 0.78], [1, 110, 24, 12, 0]];
const SHADES = 48;
function colourAt(f, alphaScale = 1) {
  let i = 0;
  while (i < STOPS.length - 2 && f > STOPS[i + 1][0]) i++;
  const a = STOPS[i], b = STOPS[i + 1], t = Math.min(1, Math.max(0, (f - a[0]) / (b[0] - a[0])));
  const c = (j) => a[j] + (b[j] - a[j]) * t;
  return `rgba(${Math.round(c(1))},${Math.round(c(2))},${Math.round(c(3))},${(c(4) * alphaScale).toFixed(3)})`;
}
const PALETTE = Array.from({ length: SHADES }, (_, i) => colourAt(i / (SHADES - 1)));
const HALO = Array.from({ length: SHADES }, (_, i) => colourAt(i / (SHADES - 1), 0.16));
const SWEEP = 0.55, JITTER = 0.08;   // seconds for the cut to cross the text, and the most a texel waits after it

// #region sample
// The one readback. The field's text box is copied out of the drawable canvas with drawImage() into a plain
// canvas (made here, never given drawable attributes), and only that copy is read.
const snap = document.createElement('canvas');
snap.width = snap.height = 1;
const snapCtx = snap.getContext('2d', { willReadFrequently: true });   // plain canvas, not drawable
export const copyStats = { reads: 0, texelsRead: 0, snap };

export function sampleGlyphs(source, box, k, scale = 2) {
  const w = Math.max(1, Math.round(box.w * scale)), h = Math.max(1, Math.round(box.h * scale));
  if (snap.width !== w) snap.width = w;
  if (snap.height !== h) snap.height = h;
  snapCtx.clearRect(0, 0, w, h);
  snapCtx.drawImage(source, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, w, h);
  const d = snapCtx.getImageData(0, 0, w, h).data;
  copyStats.reads++;
  copyStats.texelsRead += w * h;
  const points = [];                                  // x, y (CSS px in the canvas), darkness 0..1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (d[i + 3] > 128 && lum < 120) points.push(box.x + (x + 0.5) / scale, box.y + (y + 0.5) / scale, 1 - lum / 120);
    }
  }
  return { points, count: points.length / 3, w, h, scale };
}
// #endregion sample

// #region plume
export class Plume {
  constructor() {
    this.p = []; this.t = 0; this.acc = 0; this.buckets = Array.from({ length: SHADES }, () => []);
    // The text not yet let go is drawn from a device-scale crop of the field, cut from the left as it burns.
    this.ghost = document.createElement('canvas'); this.ghost.width = this.ghost.height = 1;
    this.ghostCtx = this.ghost.getContext('2d'); this.burst = null;
  }
  get alive() { return this.p.length; }
  keepText(source, box, k) {
    const w = Math.max(1, Math.round(box.w * k)), h = Math.max(1, Math.round(box.h * k));
    if (this.ghost.width !== w) this.ghost.width = w;
    if (this.ghost.height !== h) this.ghost.height = h;
    this.ghostCtx.clearRect(0, 0, w, h);
    this.ghostCtx.drawImage(source, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, w, h);
    this.burst = { box, t0: this.t };
  }
  spawn(sample, box, seed, max = MAX_EMBERS) {
    const r = rng(seed), n = sample.count, keep = Math.min(1, max / Math.max(1, n)), s = 1 / sample.scale;
    let made = 0;
    for (let i = 0; i < n; i++) {
      if (keep < 1 && r() > keep) continue;
      const x = sample.points[i * 3], y = sample.points[i * 3 + 1], dark = sample.points[i * 3 + 2];
      this.p.push({
        x, y, s, dark,
        vx: -12 + r() * 36, vy: -12 - r() * 40,
        delay: this.t + ((x - box.x) / box.w) * SWEEP + r() * JITTER,     // the text goes from left to right
        life: 1.8 + r() * 1.8, age: 0, z: 0.9 + r() * 1.3, ph: r() * 6.2832,
      });
      made++;
    }
    return made;
  }
  step(dt) {
    this.t += dt;
    const t = this.t;
    let j = 0;
    for (let i = 0; i < this.p.length; i++) {
      const p = this.p[i];
      if (t >= p.delay) {
        p.age += dt;
        p.vx += (Math.sin(p.y * 0.045 + t * 2.2 + p.ph) * 42 + 14) * dt;      // a wavering wind to the right
        p.vy += (-55 + Math.cos(p.x * 0.03 + t * 1.7 + p.ph) * 12) * dt;     // heat lifts it
        p.vx *= 0.986; p.vy *= 0.99;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.age >= p.life || p.y < -12) continue;
      }
      this.p[j++] = p;
    }
    this.p.length = j;
  }
  // Fixed steps, so a plume advanced by the same time is the same plume.
  advance(seconds) {
    this.acc += seconds;
    while (this.acc >= STEP) { this.step(STEP); this.acc -= STEP; }
  }
  draw(ctx) {
    const { buckets } = this;
    for (const b of buckets) b.length = 0;
    for (const p of this.p) if (this.t >= p.delay) buckets[Math.min(SHADES - 1, ((p.age / p.life) * SHADES) | 0)].push(p);
    // Letters not yet let go: the right-hand part of the crop, behind a cut that moves left to right.
    const b = this.burst;
    if (b) {
      const f = (this.t - b.t0 - JITTER) / SWEEP;
      if (f >= 1) this.burst = null;
      else {
        const cut = Math.max(0, f) * b.box.w, gw = this.ghost.width / b.box.w;
        if (b.box.w - cut > 0.5) ctx.drawImage(this.ghost, cut * gw, 0, (b.box.w - cut) * gw, this.ghost.height, b.box.x + cut, b.box.y, b.box.w - cut, b.box.h);
      }
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 2; i < SHADES * 0.7; i++) {
      const b = buckets[i];
      if (!b.length) continue;
      ctx.fillStyle = HALO[i];
      for (let j = 0; j < b.length; j += 3) { const p = b[j], z = p.z * 3.2; ctx.fillRect(p.x - z / 2, p.y - z / 2, z, z); }
    }
    ctx.restore();
    for (let i = 0; i < SHADES; i++) {
      const b = buckets[i];
      if (!b.length) continue;
      ctx.fillStyle = PALETTE[i];
      const grow = 1 + (i / SHADES) * 0.8;
      for (const p of b) { const z = p.z * grow; ctx.fillRect(p.x - z / 2, p.y - z / 2, z, z); }
    }
  }
}
// #endregion plume

// #region mount
// One composer: a canvas with a .composer form inside it. Used for the demo and for every check fixture.
export function mountVanish(canvas, { seedText = null, still = null, onSend = null } = {}) {
  const card = canvas.querySelector('.composer');
  const field = card.querySelector('.vi-field'), list = card.querySelector('.vi-sent'), count = card.querySelector('.vi-count');
  const plume = new Plume();
  const isStill = () => (still ?? reducedMotion());
  let pending = seedText ? { text: seedText, ahead: SEED_AHEAD } : null;
  let lastGeoKey = '', last = 0, dead = false, sentTotal = list.children.length;
  let readyResolve; const ready = new Promise((r) => (readyResolve = r));
  const after = [], before = [];
  const api = { canvas, card, field, plume, painted: 0, sends: 0, last: null, ready, plain: false };

  // #region geometry
  // Blink sizes an inset: 0 child of a layoutsubtree canvas to its content, so the card gets its width and
  // height from the canvas in pixels, set again whenever the canvas size or scale changes.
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

  // The field's box inside its border, in CSS pixels of the canvas.
  function textBox() {
    const cr = card.getBoundingClientRect(), fr = field.getBoundingClientRect();
    return { x: fr.left - cr.left + field.clientLeft, y: fr.top - cr.top + field.clientTop, w: field.clientWidth, h: field.clientHeight };
  }

  function addChip(text) {
    const li = document.createElement('li');
    li.className = 'vi-chip';
    li.textContent = text;
    list.append(li);
    while (list.children.length > 3) list.firstElementChild.remove();
    sentTotal++;
    if (count) count.textContent = `${sentTotal} sent`;
  }

  // #region vanish
  // In the paint, after the card is drawn: copy the text box once, turn its dark texels into embers, paint the
  // field's colour over the text for this frame, and clear the live field so the next paint shows it empty.
  function vanishNow(ctx, k) {
    const { text, ahead } = pending;
    pending = null;
    const box = textBox();
    const sample = sampleGlyphs(canvas, box, k, Math.min(2, k));
    const seed = hashText(text) ^ Math.imul(api.sends + 1, 7919);
    plume.keepText(canvas, box, k);
    const embers = plume.spawn(sample, box, seed);
    plume.advance(isStill() ? STILL_AT : ahead);
    ctx.fillStyle = FIELD_BG;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    field.value = '';
    addChip(text);
    api.sends++;
    api.last = { text, texels: sample.count, embers, copy: `${sample.w}x${sample.h}`, box };
    onSend?.(api.last);
  }
  // #endregion vanish

  const stage = mount(canvas, (ctx, w, h, now) => {
    if (dead) return false;
    syncCardGeometry(w, h);
    const k = canvas.width / w;
    if (!put(ctx, card, 0, 0, card.offsetWidth, card.offsetHeight)) return true;
    api.painted++;
    while (before.length) before.shift()(ctx, w, h);
    if (pending) vanishNow(ctx, k);
    const quiet = isStill();
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = quiet ? 0 : now;
    if (!quiet) plume.advance(dt);
    plume.draw(ctx);
    if (api.painted === 1) requestAnimationFrame(() => readyResolve(api));
    while (after.length) after.shift()(ctx, w, h);
    return !quiet && plume.alive > 0;
  });
  api.plain = !!stage.plain;
  // devicePixelContentBoxSize can report CSS pixels under device emulation. Correct to devicePixelRatio when
  // the two differ by more than rounding, so the field is sharp at 2.625.
  if (!stage.plain) new ResizeObserver(() => {
    const bw = Math.round(canvas.clientWidth * devicePixelRatio), bh = Math.round(canvas.clientHeight * devicePixelRatio);
    if (!bw || !bh) return;
    let changed = false;
    if (Math.abs(canvas.width - bw) > 1) { canvas.width = bw; changed = true; }
    if (Math.abs(canvas.height - bh) > 1) { canvas.height = bh; changed = true; }
    if (changed) stage.request();
  }).observe(canvas);
  if (stage.plain) readyResolve(api);

  card.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = field.value;
    if (!text.trim()) return;
    if (stage.plain) { field.value = ''; addChip(text); api.sends++; return; }
    if (pending) return;
    pending = { text, ahead: 0 };
    stage.request();
  });

  api.request = () => stage.request();
  api.send = (text) => { if (text != null) field.value = text; card.requestSubmit(); };
  api.nextPaint = (fn) => new Promise((resolve) => { after.push((...a) => resolve(fn?.(...a))); stage.request(); });
  // A copy of the live field's text box as the browser drew it this paint, before any embers are drawn.
  api.probe = () => new Promise((resolve) => {
    before.push((ctx, w) => { const k = canvas.width / w; resolve(sampleGlyphs(canvas, textBox(), k, Math.min(2, k))); });
    stage.request();
  });
  api.destroy = () => { dead = true; };
  return api;
}
// #endregion mount

// ---------------------------------------------------------------- the page
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('vanish'), status = $('vi-status'), pulseBox = $('pulse');
const pageCard = canvas.querySelector('.composer');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const fmt = (n) => n.toLocaleString('en-GB');

const app = mountVanish(canvas, {
  seedText: pageCard.querySelector('.vi-field').value,
  onSend: (s) => { status.textContent = `Last send: "${s.text}", ${s.text.length} characters. One ${s.copy} copy of the field gave ${fmt(s.texels)} dark texels and ${fmt(s.embers)} embers.`; },
});
if (app.plain) status.textContent = 'Without the API the form is plain HTML. Sending still adds a chip and clears the field.';
window.__vanish = app;

// #region pulse
// With nobody typing, the field fills with a line and sends it every few seconds, so there is always a plume.
// Any touch on the form, or the checkbox, stops it.
const LINES = ['the kettle is on', 'back in five minutes', 'bring the blue umbrella', 'see you at the harbour at six'];
let line = 0, timer = 0, onScreen = false;
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
function pulseCanRun() { return pulseBox.checked && !motion.matches && onScreen && !document.hidden && !app.plain; }
function pulse() {
  clearTimeout(timer);
  if (!pulseCanRun()) { timer = setTimeout(pulse, 600); return; }
  const text = LINES[line++ % LINES.length];
  app.field.value = text;
  timer = setTimeout(() => {
    if (pulseCanRun() && app.field.value === text) app.send();
    timer = setTimeout(pulse, 2500);
  }, 900);
}
function stopPulse() { if (!pulseBox.checked) return; pulseBox.checked = false; clearTimeout(timer); }
for (const type of ['pointerdown', 'keydown', 'focusin']) pageCard.addEventListener(type, stopPulse);
pulseBox.addEventListener('change', () => { if (pulseBox.checked) { clearTimeout(timer); timer = setTimeout(pulse, 300); } else clearTimeout(timer); });
timer = setTimeout(pulse, 1500);
// #endregion pulse

// #region motion
// Reduced motion: the plume is drawn once, as a still frame, and the pulse waits. The notice is added and removed
// with the setting.
function syncMotion() {
  let warn = document.querySelector('main .motion-warn');
  if (motion.matches && !warn) {
    warn = document.createElement('p');
    warn.className = 'motion-warn';
    warn.setAttribute('role', 'note');
    warn.textContent = 'Reduced motion is on, so the embers are drawn once as a still frame and the demo pulse is paused. Sending still copies the field, clears it and adds a chip.';
    $('vi-tools').after(warn);
  } else if (!motion.matches && warn) warn.remove();
  app.request();
}
motion.addEventListener('change', syncMotion);
// The change event waits for the next rendering update, which an idle page may not have. Look as well.
let motionWas = motion.matches;
setInterval(() => { if (motion.matches !== motionWas) { motionWas = motion.matches; syncMotion(); } }, 200);
syncMotion();
// #endregion motion

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const say = (el) => (el ? `<${el.localName}${el.className ? '.' + String(el.className).split(' ')[0] : ''}>` : 'nothing');
async function until(test, ms = 3000) { const t0 = performance.now(); while (!test()) { if (performance.now() - t0 > ms) return false; await frame(); } return true; }

async function fixture({ text = '', still = null, w = 340, h = 330 } = {}) {
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');     // drawable attributes first, then getContext() in mount()
  cv.setAttribute('layoutsubtree', '');
  cv.className = 'vanish-canvas';
  cv.style.cssText = `width:${w}px;height:${h}px;max-width:none;flex:none;border:0;border-radius:0`;
  const form = pageCard.cloneNode(true);
  form.removeAttribute('id');
  form.querySelector('.vi-sent').replaceChildren();
  form.querySelector('.vi-field').value = text;
  form.querySelector('.vi-field').removeAttribute('value');
  cv.append(form);
  testStage().append(cv);
  const v = mountVanish(cv, { still });
  form.querySelector('.vi-field').value = text;
  await v.ready;
  await until(() => Math.abs(form.offsetHeight - cv.clientHeight) <= 1 && v.painted > 1, 1500);
  await frame();
  return v;
}
// A plain, CPU copy of a drawable canvas, read inside its paint. Used only by the checks.
function readCopy(v) {
  return v.nextPaint(() => {
    const c = document.createElement('canvas');
    c.width = v.canvas.width; c.height = v.canvas.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(v.canvas, 0, 0);
    return { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  });
}
const pixelAt = (img, x, y) => { const i = (y * img.w + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]]; };

const tests = [
  { name: 'The form is drawn at device scale on the first paint', why: 'Mount a fixture copy of the composer, read a plain copy of its canvas, and compare the backing size of the demo canvas with its CSS size times devicePixelRatio',
    run: async () => {
      const v = await fixture();
      const img = await readCopy(v), k = v.canvas.width / v.canvas.clientWidth;
      const fieldR = v.field.getBoundingClientRect(), cardR = v.card.getBoundingClientRect();
      const px = pixelAt(img, Math.round((fieldR.left - cardR.left + 6) * k), Math.round((fieldR.top - cardR.top + fieldR.height / 2) * k));
      const bg = pixelAt(img, Math.round(6 * k), Math.round(v.card.offsetHeight * 0.55 * k));
      const dw = Math.abs(canvas.width - Math.round(canvas.clientWidth * devicePixelRatio)), dh = Math.abs(canvas.height - Math.round(canvas.clientHeight * devicePixelRatio));
      return need(app.painted > 0 && px[0] > 220 && bg[0] < 80 && dw <= 1 && dh <= 1,
        `Demo canvas ${canvas.width}x${canvas.height} for ${canvas.clientWidth}x${canvas.clientHeight} CSS px at devicePixelRatio ${devicePixelRatio} (${app.painted} paints). Fixture field rgb(${px.slice(0, 3)}), card rgb(${bg.slice(0, 3)}) at scale ${k.toFixed(3)}.`);
    } },
  { name: 'One copy of the field gives dark glyph texels', why: 'Copy the text box of a fixture field with drawImage() into a plain canvas and count texels darker than 120, with text and with an empty field',
    run: async () => {
      const v = await fixture({ text: 'vanish me' });
      const full = await v.probe();
      v.field.value = '';
      await frame();
      const empty = await v.probe();
      return need(full.count > 80 && empty.count <= 4, `"vanish me": ${fmt(full.count)} dark texels in a ${full.w}x${full.h} copy. Empty field: ${empty.count}.`);
    } },
  { name: 'Sending clears the live field and adds a chip', why: 'requestSubmit() on a fixture form, then check the field, the chip list, the embers and a second copy of the text box',
    run: async () => {
      const v = await fixture({ text: 'bring the blue umbrella' });
      const chips = v.card.querySelectorAll('.vi-chip').length;
      v.send();
      const sent = await until(() => v.sends === 1, 2000);
      await frame(); await frame();
      const left = await v.probe();
      const now = v.card.querySelectorAll('.vi-chip');
      return need(sent && v.field.value === '' && now.length === chips + 1 && now[now.length - 1].textContent === 'bring the blue umbrella' && v.last.embers > 200 && left.count <= 4,
        `Field "${v.field.value}", chips ${chips} to ${now.length}, ${fmt(v.last.texels)} texels became ${fmt(v.last.embers)} embers (${v.plume.alive} still alive). Dark texels left in the field: ${left.count}.`);
    } },
  { name: 'The Send button and field are hit where they are drawn', why: 'Compare the card height with the canvas, then elementsFromPoint() at the centre and bottom edge of the bottom row of a fixture, and 4 px below it',
    run: async () => {
      const v = await fixture();
      const cv = v.canvas.getBoundingClientRect(), card = v.card.getBoundingClientRect();
      const btn = v.card.querySelector('.vi-send'), b = btn.getBoundingClientRect(), f = v.field.getBoundingClientRect();
      const cx = cv.left + v.canvas.clientLeft + (b.left - card.left) + b.width / 2;
      const top = cv.top + v.canvas.clientTop + (b.top - card.top);
      const mid = document.elementsFromPoint(cx, top + b.height / 2), edge = document.elementsFromPoint(cx, top + b.height - 1);
      const below = document.elementsFromPoint(cx, top + b.height + 4);
      const fx = cv.left + (f.left - card.left) + 20, fy = cv.top + (f.top - card.top) + f.height / 2;
      const onField = document.elementsFromPoint(fx, fy);
      const dh = Math.abs(v.card.offsetHeight - v.canvas.clientHeight), dr = Math.abs(card.height - cv.height + 2 * v.canvas.clientTop);
      const pageDh = Math.abs(pageCard.offsetHeight - canvas.clientHeight), pageDr = Math.abs(pageCard.getBoundingClientRect().height - canvas.getBoundingClientRect().height + 2 * canvas.clientTop);
      // The same probe on the demo's own Send button. If it is off screen, bring the canvas into view for one
      // frame and put the scroll back straight after. Nothing is clicked.
      const sx = scrollX, sy = scrollY, liveBtn = pageCard.querySelector('.vi-send');
      const liveAt = () => { const c = canvas.getBoundingClientRect(), k = pageCard.getBoundingClientRect(), r = liveBtn.getBoundingClientRect(); return { x: c.left + canvas.clientLeft + (r.left - k.left) + r.width / 2, y: c.top + canvas.clientTop + (r.top - k.top), h: r.height }; };
      let at = liveAt(), moved = false;
      if (at.y < 0 || at.y + at.h > innerHeight) { canvas.scrollIntoView({ block: 'center', behavior: 'instant' }); moved = true; await frame(); at = liveAt(); }
      const liveMid = document.elementsFromPoint(at.x, at.y + at.h / 2), liveEdge = document.elementsFromPoint(at.x, at.y + at.h - 1), liveBelow = document.elementsFromPoint(at.x, at.y + at.h + 4);
      if (moved) scrollTo({ left: sx, top: sy, behavior: 'instant' });
      const inDemo = (e) => canvas.contains(e);
      const liveOk = liveMid.includes(liveBtn) && liveEdge.includes(liveBtn) && !liveBelow.includes(liveBtn);
      const ok = dh <= 1 && dr <= 2 && pageDh <= 1 && pageDr <= 2 && mid.includes(btn) && edge.includes(btn) && !below.includes(btn) && onField.includes(v.field) && liveOk;
      return need(ok, `Fixture card ${v.card.offsetHeight} px for a ${v.canvas.clientHeight} px canvas, demo card ${pageCard.offsetHeight} px for ${canvas.clientHeight} px. Fixture Send button: centre ${say(mid[0])}, bottom edge ${say(edge[0])}, 4 px below ${say(below[0])}. Demo Send button${moved ? ' (scrolled into view for one frame)' : ''}: centre ${say(liveMid.find(inDemo))}, bottom edge ${say(liveEdge.find(inDemo))}, 4 px below ${say(liveBelow.find(inDemo))}. 0 px vertical offset. Field: ${say(onField[0])}.`);
    } },
  { name: 'Reduced motion draws the same still frame twice', why: 'Send the same line in two fresh fixtures held still, hash a plain copy of each and count ember pixels above the field',
    run: async () => {
      const shot = async () => {
        const v = await fixture({ text: 'see you at six', still: true });
        v.send();
        await until(() => v.sends === 1, 2000);
        const img = await readCopy(v);
        let hash = 2166136261, warm = 0;
        for (let i = 0; i < img.data.length; i += 4) {
          hash = Math.imul(hash ^ img.data[i] ^ (img.data[i + 1] << 8) ^ (img.data[i + 2] << 16), 16777619);
          if (img.data[i] > 200 && img.data[i + 1] < 200 && img.data[i + 2] < 140) warm++;
        }
        const alive = v.plume.alive;
        v.canvas.remove(); window.__gfx?.retire(v.canvas); v.destroy();
        return { hash: hash >>> 0, warm, alive };
      };
      const a = await shot(), b = await shot();
      return need(a.hash === b.hash && a.warm > 50 && a.alive === b.alive, `Hashes ${a.hash.toString(16)} and ${b.hash.toString(16)}, ${fmt(a.warm)} warm ember pixels, ${fmt(a.alive)} embers each, frozen at ${STILL_AT} s.`);
    } },
  { name: 'Pixels are read only from the plain copy', why: 'Send in a fixture and compare the guard\'s count of getImageData() calls on drawable canvases, and look at the copy canvas',
    run: async () => {
      const g = window.__gfx ?? {};
      const before = { copy: g.copyReads ?? 0, reads: copyStats.reads, unasked: g.reads?.unasked ?? 0 };
      const v = await fixture({ text: 'the kettle is on' });
      v.send();
      await until(() => v.sends === 1, 2000);
      const after = { copy: g.copyReads ?? 0, reads: copyStats.reads, unasked: g.reads?.unasked ?? 0 };
      const plainCopy = !snap.hasAttribute('layoutsubtree') && !snap.hasAttribute('content') && !snap.isConnected;
      return need(after.copy === before.copy && after.reads === before.reads + 1 && plainCopy && (g.frequentDrawable ?? 0) === 0 && after.unasked === 0,
        `getImageData() on drawable canvases: ${after.copy - before.copy}. Reads of the plain copy for one send: ${after.reads - before.reads}. Drawable canvases made with willReadFrequently: ${g.frequentDrawable ?? 0}. Unasked GPU readbacks on the page: ${after.unasked}.`);
    } },
  { name: 'The canvases stay under the phone limits', why: 'Megapixels of the demo canvas, the guard\'s memory estimate and lost contexts',
    run: async () => {
      const mp = (canvas.width * canvas.height) / 1e6, m = window.__gfx?.memory?.() ?? { bytes: 0 }, lost = window.__gfx?.lost?.length ?? 0;
      return need(mp < 4 && m.bytes / 1048576 < 96 && lost === 0, `Demo canvas ${mp.toFixed(2)} MP, all canvases ${(m.bytes / 1048576).toFixed(1)} MB, ${lost} lost.`);
    } },
  { name: '2,600 embers draw inside a frame', why: 'Time Plume.draw() for 2,600 embers on a plain canvas at this device\'s scale, 10 times',
    run: async () => {
      const c = document.createElement('canvas'), k = devicePixelRatio;
      c.width = Math.round(340 * k); c.height = Math.round(330 * k);
      const g = c.getContext('2d');
      const pts = [];
      for (let i = 0; i < 2600; i++) pts.push(20 + (i % 260), 280 + ((i / 260) | 0) * 1.4, 1);
      const p = new Plume();
      p.spawn({ points: pts, count: 2600, scale: 2 }, { x: 20, y: 270, w: 260, h: 30 }, 7);
      p.advance(0.6);
      const t0 = performance.now();
      for (let i = 0; i < 10; i++) { g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 340, 330); p.draw(g); }
      const ms = (performance.now() - t0) / 10;
      return need(ms < 16.7, `${ms.toFixed(2)} ms a frame for ${fmt(p.alive)} embers at scale ${k.toFixed(3)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
