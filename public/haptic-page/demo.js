// A page you feel. Drag a finger over it: the browser's own hit test says which drawn element is under the
// finger, each kind of element has its own vibration, and every edge clicks. The canvas draws the page as a
// relief lit from the fingertip, dark until you open your eyes.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('feel'), sheet = canvas.querySelector('.sheet'), status = $('status'), eyesBtn = $('eyes'), feelBox = $('feel-mode');
const say = (t) => { status.textContent = t; };

// #region kinds
// What each kind of element feels like. `enter` plays when the finger arrives, `grain` is the travel in CSS
// pixels between pulses inside it (0: none), `hold` is a buzz that lasts while the finger stays on it.
const KINDS = {
  button: { sel: 'button', enter: [22], hold: true, relief: 'raised' },
  field: { sel: 'input[type=text], input:not([type]), textarea', enter: [10, 40, 10], relief: 'well' },
  check: { sel: 'input[type=checkbox], input[type=radio]', enter: [18], relief: 'dome' },
  range: { sel: 'input[type=range]', enter: [6], relief: 'ribs' },
  link: { sel: 'a', enter: [12], grain: 6, pulse: [4], relief: 'dots' },
  image: { sel: 'svg, img', enter: [8], grain: -1, relief: 'rough' },
  rule: { sel: 'hr', enter: [35], relief: 'ridge' },
  heading: { sel: 'h2, h3', enter: [14], words: [14], relief: 'words-high' },
  text: { sel: 'p, li, label, figcaption, small', enter: [6], words: [6], relief: 'words' },
};
const ORDER = Object.keys(KINDS);
const SELECTOR = ORDER.map((k) => KINDS[k].sel).join(', ');
function kindOf(el) { for (const k of ORDER) if (el.matches(KINDS[k].sel)) return k; return null; }
/** The element a point is on, as the browser's hit test of the drawn page answers it. */
function feltAt(x, y) {
  const hit = document.elementFromPoint(x, y);
  if (!hit || !sheet.contains(hit)) return null;
  const el = hit.closest(SELECTOR);
  return el && sheet.contains(el) ? el : null;
}
// #endregion kinds

// #region layout
// Everything the relief and the textures need, in the sheet's own pixels: each element's box and, for text,
// one box per word from a Range. Measured again when the page changes.
let parts = [], words = new Map();
function boxIn(r, base) { return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; }
function measure() {
  const base = sheet.getBoundingClientRect();
  parts = []; words = new Map();
  for (const el of sheet.querySelectorAll(SELECTOR)) {
    const kind = kindOf(el), r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const part = { el, kind, box: boxIn(r, base) };
    parts.push(part);
    if (KINDS[kind].words || kind === 'link') {
      const list = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.parentElement.closest(SELECTOR) !== el) continue;           // a link inside a paragraph has its own
        for (const m of n.data.matchAll(/\S+/g)) {
          range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
          for (const rr of range.getClientRects()) list.push(boxIn(rr, base));
        }
      }
      words.set(el, list);
    }
  }
}
// #endregion layout

// #region relief
// A height map in a plain 2D canvas, one pixel per CSS pixel, red is height. It is never drawable and never
// read back: it goes straight to the GPU as a texture.
const relief = document.createElement('canvas'), soft = document.createElement('canvas');
let rng = 1;
const rand = () => ((rng = (rng * 16807) % 2147483647) / 2147483647);
function paintRelief(W, H) {
  for (const c of [relief, soft]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = relief.getContext('2d'), v = (n) => `rgb(${n},0,0)`;
  g.fillStyle = v(110); g.fillRect(0, 0, W, H);
  rng = 7;
  for (const { el, kind, box: b } of parts) {
    const how = KINDS[kind].relief;
    if (how === 'raised') {
      g.fillStyle = v(150); g.beginPath(); g.roundRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2, 10); g.fill();
      g.fillStyle = v(235); g.beginPath(); g.roundRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6, 8); g.fill();
    } else if (how === 'well') {
      g.fillStyle = v(200); g.beginPath(); g.roundRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4, 8); g.fill();
      g.fillStyle = v(40); g.beginPath(); g.roundRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4, 6); g.fill();
    } else if (how === 'dome') {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = Math.max(b.w, b.h) * 0.75, d = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      d.addColorStop(0, v(el.checked ? 255 : 190)); d.addColorStop(1, v(110));
      g.fillStyle = d; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    } else if (how === 'ribs') {
      const y = b.y + b.h / 2, n = (el.max - el.min) / (el.step || 1);
      g.fillStyle = v(50); g.fillRect(b.x, y - 3, b.w, 6);
      g.fillStyle = v(200);
      for (let i = 0; i <= n; i++) g.fillRect(b.x + 8 + (b.w - 16) * i / n - 1, y - 9, 2, 18);
      const at = b.x + 8 + (b.w - 16) * (el.value - el.min) / (el.max - el.min);
      g.fillStyle = v(250); g.beginPath(); g.arc(at, y, 9, 0, 7); g.fill();
    } else if (how === 'rough') {
      for (let i = 0; i < b.w * b.h / 30; i++) { g.fillStyle = v(110 + rand() * 130); g.beginPath(); g.arc(b.x + rand() * b.w, b.y + rand() * b.h, 1 + rand() * 2.5, 0, 7); g.fill(); }
    } else if (how === 'ridge') {
      g.fillStyle = v(245); g.fillRect(b.x, b.y + b.h / 2 - 2, b.w, 4);
    } else if (how === 'dots') {
      g.fillStyle = v(185);
      for (const w of words.get(el) ?? []) g.fillRect(w.x, w.y + w.h * 0.3, w.w, w.h * 0.45);
      g.fillStyle = v(250);
      for (const w of words.get(el) ?? []) for (let x = w.x + 2; x < w.x + w.w; x += 6) { g.beginPath(); g.arc(x, w.y + w.h - 1, 1.6, 0, 7); g.fill(); }
    } else {                                           // text: one bump per word, a little higher for headings
      g.fillStyle = v(how === 'words-high' ? 215 : 180);
      for (const w of words.get(el) ?? []) { g.beginPath(); g.roundRect(w.x, w.y + w.h * 0.28, w.w, w.h * 0.5, 3); g.fill(); }
    }
  }
  const s = soft.getContext('2d');
  s.filter = 'blur(1.2px)'; s.clearRect(0, 0, W, H); s.drawImage(relief, 0, 0); s.filter = 'none';
  return soft;
}
// #endregion relief

// #region shader
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex, uRelief; uniform vec2 uSize; uniform vec3 uFinger; uniform vec2 uLight;
uniform float uEyes, uNow, uGlow; uniform vec4 uPulse[8];
float height(vec2 p) {
  float h = texture(uRelief, p / uSize).r;
  vec2 d = p - uFinger.xy;
  h -= uFinger.z * 0.22 * exp(-dot(d, d) / 260.0);   // the fingertip presses a dent
  for (int i = 0; i < 8; i++) {                        // each pulse sends a ring out from where it was felt
    float age = uNow - uPulse[i].z;
    if (age < 0.0 || age > 0.9) continue;
    float r = length(p - uPulse[i].xy) - age * 240.0;
    h += uPulse[i].w * 0.09 * exp(-r * r / 30.0) * (1.0 - age / 0.9);
  }
  return h;
}
void main() {
  vec2 p = vUv * uSize;
  float hc = height(p);
  vec3 n = normalize(vec3((height(p - vec2(1, 0)) - height(p + vec2(1, 0))) * 7.0, (height(p - vec2(0, 1)) - height(p + vec2(0, 1))) * 7.0, 1.0));
  // A raking light from the top left everywhere, and a warm light just above the fingertip.
  vec3 rake = normalize(vec3(-0.7, -0.55, 0.35));
  vec3 toF = vec3(uLight - p, 70.0); float dist = length(toF.xy);
  vec3 lf = normalize(toF);
  float pool = exp(-dist * dist / (2.0 * 95.0 * 95.0)) * uGlow;
  float rd = max(dot(n, rake), 0.0), fd = max(dot(n, lf), 0.0);
  float spec = pow(max(dot(reflect(-lf, n), vec3(0, 0, 1)), 0.0), 24.0) * pool;
  vec3 shut = vec3(0.045, 0.04, 0.05) + vec3(0.11, 0.10, 0.12) * rd * (0.6 + hc)
            + vec3(1.0, 0.78, 0.52) * (fd * pool * (0.35 + 0.9 * hc)) + vec3(1.0, 0.9, 0.75) * spec * 0.6;
  vec4 page = texture(uTex, vUv);
  vec3 open = page.rgb * (0.78 + 0.32 * rd + 0.25 * fd * pool) + vec3(1) * spec * 0.25 + (1.0 - page.a) * vec3(0.92, 0.9, 0.86);
  outColor = vec4(mix(shut, open, uEyes), 1.0);
}`;
// #endregion shader

// #region feel
// Pulses go to navigator.vibrate(). Where there is none, a short click of sound stands in for each pulse.
let audio = null, pulses = [], pulseAt = 0, count = 0, holding = 0, lastSaid = '';
const vibrate = 'vibrate' in navigator;
function play(pattern, x, y, strength = 1) {
  count++;
  pulses[pulseAt] = [x, y, performance.now() / 1000, strength]; pulseAt = (pulseAt + 1) % 8;
  if (vibrate) { if (navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern); return; }
  if (!sound.checked) return;
  audio ??= new AudioContext();
  let t = audio.currentTime;
  pattern.forEach((ms, i) => {
    if (i % 2 === 0) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 180 + 40 * strength; g.gain.setValueAtTime(0.25 * strength, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000 + 0.02);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + ms / 1000 + 0.03);
    }
    t += ms / 1000;
  });
}
const sound = $('sound');
let on = null, lastWord = -1, travel = 0, rough = 4, prev = null;
function sample(x, y, sx, sy) {
  const el = feltAt(x, y), kind = el ? kindOf(el) : null, k = kind && KINDS[kind];
  if (el !== on) {
    if (holding) { navigator.vibrate?.(0); holding = 0; }
    play([8], sx, sy, 0.6);                             // every edge clicks
    on = el; lastWord = -1; travel = 0;
    if (k) {
      setTimeout(() => { if (on === el) play(k.enter, sx, sy, 1); }, 24);
      if (k.hold && vibrate) setTimeout(() => { if (on === el && navigator.userActivation?.hasBeenActive) { navigator.vibrate(2000); holding = performance.now(); } }, 60);
      const what = `${kind}: ${(el.getAttribute('aria-label') || el.textContent || el.value || el.localName).trim().replace(/\s+/g, ' ').slice(0, 40)}`;
      if (what !== lastSaid) { lastSaid = what; say(`${what}. ${count} pulses so far${vibrate ? '' : ' (no Vibration API here)'}.`); }
    }
    return;
  }
  if (!k) return;
  if (k.words) {                                       // reading: a bump for each word you touch
    const list = words.get(el) ?? [], i = list.findIndex((w) => sx >= w.x && sx <= w.x + w.w && sy >= w.y && sy <= w.y + w.h);
    if (i !== lastWord) { if (i >= 0) play(k.words, sx, sy, kind === 'heading' ? 0.9 : 0.5); lastWord = i; }
  } else if (kind === 'range') {
    const b = el.getBoundingClientRect(), n = (el.max - el.min) / (el.step || 1), stop = Math.round((x - b.left - 8) / (b.width - 16) * n);
    if (stop !== lastWord) { if (lastWord !== -1) play([5], sx, sy, 0.7); lastWord = stop; }
  } else if (k.grain) {                                // grain: pulses by distance travelled
    travel += prev ? Math.hypot(sx - prev[0], sy - prev[1]) : 0;
    const every = k.grain > 0 ? k.grain : rough;
    if (travel >= every) { travel = 0; rough = 3 + Math.random() * 7; play(k.grain > 0 ? k.pulse : [3 + Math.round(Math.random() * 6)], sx, sy, 0.45); }
  }
  if (holding && performance.now() - holding > 1500) { navigator.vibrate(2000); holding = performance.now(); }
}
/** Walk the line between two pointer points in 2 px steps, so a quick swipe still crosses a 2 px rule. */
function stroke(a, b) {
  const base = canvas.getBoundingClientRect(), n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
  for (let i = 1; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n, sx = x - base.left, sy = y - base.top;
    sample(x, y, sx, sy); prev = [sx, sy];
  }
}
// #endregion feel

// #region draw
let stage = null, reliefTex = null, dirty = true, visible = false, queued = false, finger = [0, 0, 0], light = [-400, -400], glow = 0, eyes = 0, eyesTo = 0, last = 0, placed = '';
let frames = 0, active = 0, reported = false;
function wake() { if (!visible || queued || !stage) return; queued = true; requestAnimationFrame(() => { queued = false; canvas.requestPaint(); }); }
function draw(e) {
  if (!stage || stage.lost) return;
  const W = sheet.offsetWidth, H = sheet.offsetHeight;
  if (!stage.has(sheet) || !e.changedElements || e.changedElements.includes(sheet)) {
    try { stage.upload(sheet); } catch (err) { if (!/paint record/.test(err.message)) throw err; wake(); return; }
  }
  const gl = stage.gl, now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  if (dirty || !reliefTex) {
    measure();
    reliefTex ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, reliefTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintRelief(W, H));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    dirty = false;
  }
  if (!stage.begin([0, 0, 0, 1])) return;
  eyes += (eyesTo - eyes) * (dt ? 1 - Math.exp(-dt * 6) : 1); if (Math.abs(eyesTo - eyes) < 0.002) eyes = eyesTo;
  glow += ((finger[2] ? 1 : 0.35) - glow) * (dt ? 1 - Math.exp(-dt * 8) : 1);
  const t = now / 1000, flat = new Float32Array(32);
  pulses.forEach((p, i) => flat.set(p, i * 4));
  stage.quad(sheet, ElementGL.rect(canvas, 0, 0, W, H), (g, u) => {
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, reliefTex); g.uniform1i(u('uRelief'), 1); g.activeTexture(g.TEXTURE0);
    g.uniform3f(u('uFinger'), ...finger); g.uniform2f(u('uLight'), ...light); g.uniform1f(u('uEyes'), eyes);
    g.uniform1f(u('uNow'), t); g.uniform1f(u('uGlow'), glow); g.uniform4fv(u('uPulse'), flat);
  });
  // The page's hit boxes sit where it is drawn, so elementFromPoint() answers for the drawn page.
  const key = `${W}x${H}/${canvas.width}`;
  if (key !== placed) { placed = key; const q = geometryUnit(canvas, sheet, W); canvas.updateElementGeometry(sheet, { canvasTransform: new DOMMatrix().scale(q, q) }); sheet.toggleAttribute('data-hit'); }
  const rippling = pulses.some((p) => t - p[2] < 0.9);
  if (finger[2] || rippling || eyes !== eyesTo || Math.abs(glow - (finger[2] ? 1 : 0.35)) > 0.01) {
    wake();
    if (dt) { frames++; active += dt; }
    if (!reported && active > 2) { reported = true; window.__gfx?.report?.('haptic-page-perf', `${(frames / active).toFixed(0)} paints a second while feeling`, { w: canvas.width, h: canvas.height, fps: frames / active }); }
  } else last = 0;
}
// #endregion draw

// #region run
function plain(note) { canvas.replaceWith(sheet); sheet.classList.add('plain'); say(note); stage = null; }
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so this is the page without its relief. Vibration still follows your finger.');
else try {
  stage = new ElementGL(canvas, { fragment: FRAG,
    onLost: () => { reliefTex = null; say('The WebGL context was lost. Waiting for the browser to give it back.'); },
    onRestored: () => { dirty = true; placed = ''; } });
  canvas.addEventListener('paint', (e) => { try { draw(e); } catch (err) { plain(`The relief didn't draw (${err.message}).`); window.__gfx?.report?.('haptic-page-error', String(err.message), {}); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => { dirty = true; placed = ''; canvas.requestPaint(); }).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}).`); }
// #endregion run

// #region input
const surface = () => (stage ? canvas : sheet);
let down = null;
function point(e) { const b = surface().getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
surface().addEventListener('pointerdown', (e) => {
  if (!feelBox.checked) return;
  down = { id: e.pointerId, x: e.clientX, y: e.clientY };
  const [x, y] = point(e); finger = [x, y, 1]; light = [x, y]; prev = [x, y]; on = undefined;
  sample(e.clientX, e.clientY, x, y);
  if (!navigator.userActivation?.hasBeenActive && vibrate) say('Lift your finger once to let the page vibrate, then drag. Chrome only vibrates after a tap.');
  wake();
});
surface().addEventListener('pointermove', (e) => {
  if (down?.id !== e.pointerId) return;
  for (const c of e.getCoalescedEvents?.() ?? [e]) { stroke(down, { x: c.clientX, y: c.clientY }); down.x = c.clientX; down.y = c.clientY; }
  const [x, y] = point(e); finger = [x, y, 1]; light = [x, y]; wake();
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) surface().addEventListener(t, (e) => {
  if (down?.id !== e.pointerId) return;
  down = null; finger[2] = 0; on = null; if (holding) { navigator.vibrate?.(0); holding = 0; } wake();
});
feelBox.addEventListener('change', () => { surface().classList.toggle('feeling', feelBox.checked); });
surface().classList.toggle('feeling', feelBox.checked);
eyesBtn.addEventListener('click', () => { eyesTo = eyesTo ? 0 : 1; eyesBtn.textContent = eyesTo ? 'Shut my eyes' : 'Open my eyes'; eyesBtn.setAttribute('aria-pressed', String(!!eyesTo)); wake(); });
// The page's own controls. Anything that changes the page measures the relief again.
const ticket = sheet.querySelector('.ticket-out'), count2 = sheet.querySelector('.riders-out');
sheet.addEventListener('input', (e) => { if (e.target.name === 'riders') count2.textContent = e.target.value; dirty = true; canvas.requestPaint?.(); });
sheet.addEventListener('change', () => { dirty = true; canvas.requestPaint?.(); });
sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  ticket.textContent = `${f.get('fare') === 'return' ? 'Return' : 'Single'} for ${f.get('riders')}${f.get('bike') ? ' with a bike' : ''}, ${f.get('name') || 'no name'}. Show this to the driver.`;
  play([30, 60, 30, 60, 90], 0, 0, 1); dirty = true; canvas.requestPaint?.();
});
sheet.addEventListener('reset', () => { setTimeout(() => { count2.textContent = '1'; ticket.textContent = 'No ticket yet.'; dirty = true; canvas.requestPaint?.(); }); });
// #endregion input

window.__haptic = { get parts() { return parts; }, get count() { return count; }, feltAt, kindOf, set eyes(v) { eyesTo = v; wake(); }, stroke, get on() { return on; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The browser\'s hit test finds the drawn element under a point', expect: 'pass', why: 'Draw a paragraph, a link and a button into a 2D fixture and ask elementFromPoint() at the middle of each',
    run: async () => {
      const f = await drawn('<div drawable style="width:280px;padding:8px;font:15px system-ui;background:#fff"><p style="margin:0 0 8px">Some words and <a href="#x">a link</a></p><button type="button">Press</button></div>', 300, 90);
      const base = f.cv.getBoundingClientRect(), at = (el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); };
      const p = f.el.querySelector('p'), a = f.el.querySelector('a'), b = f.el.querySelector('button');
      const got = [at(a) === a, at(b) === b, document.elementFromPoint(base.left + 12, base.top + 14) === p];
      return need(got.every(Boolean), `Link ${got[0] ? 'found' : 'missed'}, button ${got[1] ? 'found' : 'missed'}, the paragraph's first word ${got[2] ? 'found' : 'missed'}.`);
    } },
  { name: 'Word boxes from a Range sit on the words in the picture', expect: 'pass', why: 'Measure each word of a drawn paragraph with Range.getClientRects() and count dark pixels inside the boxes and in the gaps between them on the same line',
    run: async () => {
      const f = await drawn('<p drawable style="margin:0;width:280px;font:600 18px system-ui;color:#000;background:#fff;word-spacing:8px">Feel each word here</p>', 300, 40);
      const base = f.cv.getBoundingClientRect(), range = document.createRange(), t = f.el.firstChild, boxes = [];
      for (const m of t.data.matchAll(/\S+/g)) { range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length); const r = range.getBoundingClientRect(); boxes.push([r.left - base.left, r.right - base.left, r.top - base.top, r.bottom - base.top]); }
      const { data, width } = pixels(f), dark = (x, y) => data[(y * width + x) * 4] < 110;
      let inside = 0, gap = 0, gapPx = 0;
      for (let x = 0; x < Math.ceil(boxes.at(-1)[1]); x++) {
        const inBox = boxes.some((b) => x >= b[0] && x < b[1]);
        for (let y = Math.floor(boxes[0][2]); y < boxes[0][3]; y++) if (dark(x, y)) { if (inBox) inside++; else gap++; }
        if (!inBox) gapPx++;
      }
      return need(boxes.length === 4 && inside > 100 && gap <= 2, `${boxes.length} word boxes. ${inside} dark pixels inside them, ${gap} in ${gapPx} columns of gaps between them.`);
    } },
  { name: 'A quick swipe still crosses a 2 px rule', expect: 'pass', why: 'Walk the line between two pointer points 120 px apart in 2 px steps over a drawn page with a 2 px <hr>, and list what the hit test finds',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px;height:140px;background:#fff"><div style="height:60px"></div><hr style="margin:0;border:0;height:2px;background:#000"><div style="height:60px"></div></div>', 220, 150);
      const base = f.cv.getBoundingClientRect(), hr = f.el.querySelector('hr'), seen = [];
      const a = { x: base.left + 100, y: base.top + 2 }, b = { x: base.left + 100, y: base.top + 122 }, n = Math.ceil((b.y - a.y) / 2);
      for (let i = 1; i <= n; i++) { const hit = document.elementFromPoint(a.x, a.y + (b.y - a.y) * i / n); if (hit === hr && !seen.includes('hr')) seen.push('hr'); }
      const coarse = [document.elementFromPoint(a.x, a.y + 40), document.elementFromPoint(a.x, a.y + 80)].includes(hr);
      return need(seen.includes('hr'), `2 px steps ${seen.includes('hr') ? 'found' : 'missed'} the rule. Two samples 40 px apart ${coarse ? 'also found it' : 'missed it'}, which is what a pointermove can be on a fast swipe.`);
    } },
  { name: 'navigator.vibrate() is there, and what it answers now', expect: 'pass', why: 'Call navigator.vibrate(1) and report what it returns and whether the page has had a tap yet',
    run: async () => {
      if (!('vibrate' in navigator)) return 'There is no navigator.vibrate() in this browser, so the page clicks with sound instead (turn on Sound).';
      // Called only after a tap: before one, Chrome refuses it and logs an error.
      if (!navigator.userActivation?.hasBeenActive) return 'navigator.vibrate() is there. The page has not had a tap yet, and Chrome refuses vibration until it has, so the first drag before any tap is silent. Run the checks again after a tap to see it answer.';
      return `navigator.vibrate(1) returned ${navigator.vibrate(1)} after a tap.`;
    } },
];
runTests($('tests'), tests);
