// A to-do list living in a fish tank. Every list item is a fish, with the item's own picture wrapped round its
// body. Tap one (or Tab to it) and it swims to the glass and opens out into the card, which you can use.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, frame as tick } from '/lib/check-kit.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { testStage } from '/shared/support.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('tank'), water = $('water'), status = $('status');
const cards = [...canvas.querySelectorAll('.fish')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const COLORS = [[1.0, 0.55, 0.18], [0.98, 0.83, 0.25], [0.35, 0.75, 1.0], [1.0, 0.45, 0.55], [0.55, 0.95, 0.6], [0.8, 0.6, 1.0], [1.0, 0.7, 0.4]];

// #region shader
// One fragment shader draws everything. uMode 0 is the water, the sand and the light. uMode 1 is a list item:
// at uMorph 0 it's a fish with the item's picture stretched round its body, at uMorph 1 it's the flat card.
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize, uCanvas; uniform float uTime, uMode, uMorph, uDir, uPhase, uDepth, uOutline;
uniform vec3 uColor;
in vec2 vUv; out vec4 outColor;
// Whole numbers, so a phone GPU can't round neighbouring cells differently (see PR 190).
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
// Caustics: bend the plane a few times with sines, and light up where a last sine crosses zero.
float caustic(vec2 p, float t) {
  vec2 q = p;
  for (int i = 0; i < 3; i++) { float f = float(i); q += 0.55 * vec2(sin(q.y * 1.7 + t * 0.9 + f), sin(q.x * 1.9 - t * 0.75 + f * 1.3)); }
  float v = sin(q.x * 2.2) + sin(q.y * 2.0), w = sin(q.x * 3.1 - q.y * 1.3 + t * 0.5) + sin(q.y * 2.9 + q.x * 0.7);
  return max(pow(clamp(1.0 - abs(v) * 0.9, 0.0, 1.0), 9.0), 0.6 * pow(clamp(1.0 - abs(w) * 0.9, 0.0, 1.0), 9.0));
}
vec3 waterAt(float y) { return mix(vec3(0.10, 0.52, 0.66), vec3(0.02, 0.13, 0.25), smoothstep(0.0, 0.95, y)); }
void main() {
  vec2 S = gl_FragCoord.xy / uCanvas; S.y = 1.0 - S.y;              // 0..1 over the canvas, y down
  float t = uTime;
  if (uMode < 0.5) {
    vec2 p = vUv, px = p * uSize;
    vec3 c = waterAt(p.y);
    float shafts = pow(max(0.0, sin((p.x + p.y * 0.35) * 16.0 + t * 0.35) * sin((p.x + p.y * 0.28) * 6.0 - t * 0.22)), 3.0);
    c += vec3(0.55, 0.85, 0.9) * shafts * 0.22 * (1.0 - p.y);
    float floorY = 0.86 + 0.02 * sin(p.x * 9.0) + 0.012 * sin(p.x * 23.0 + 1.0);
    // kelp
    for (int k = 0; k < 6; k++) {
      float f = float(k), x0 = fract(f * 0.37 + 0.08), top = 0.42 + 0.3 * fract(f * 0.61);
      float sway = sin(p.y * 5.0 + t * 0.8 + f * 2.0) * 0.03 * (floorY - p.y);
      float d = abs(p.x - x0 - sway) - 0.012 * (0.6 + 0.4 * sin(p.y * 40.0 + f));
      if (p.y > top && p.y < floorY + 0.02 && d < 0.0) c = mix(c, mix(vec3(0.08, 0.38, 0.22), vec3(0.2, 0.55, 0.25), (p.y - top) * 2.0) * 0.9, 0.9);
    }
    if (p.y > floorY) {
      float grain = hash(floor(px * 0.9)) * 0.08 + hash(floor(px * 0.23)) * 0.06;
      vec3 sand = mix(vec3(0.83, 0.72, 0.5), vec3(0.6, 0.5, 0.33), smoothstep(floorY, 1.0, p.y)) + grain;
      sand += vec3(0.9, 1.0, 0.95) * caustic(px * 0.045, t) * 0.55;
      c = mix(c, sand, smoothstep(floorY, floorY + 0.01, p.y));
    } else {
      c += vec3(0.7, 0.95, 1.0) * caustic(px * 0.03 + 7.0, t * 0.8) * 0.06 * (1.0 - p.y);   // light on the water itself
    }
    // bubbles
    for (int k = 0; k < 4; k++) {
      float f = float(k), x0 = 0.15 + 0.23 * f + 0.05 * sin(f * 3.0);
      for (int j = 0; j < 3; j++) {
        float y = fract(-t * (0.09 + 0.02 * f) + float(j) * 0.33 + f * 0.17);
        vec2 b = vec2(x0 + 0.012 * sin(y * 25.0 + f), y * 0.9);
        float r = 0.0045 + 0.004 * float(j == 1), d = length((p - b) * vec2(uSize.x / uSize.y, 1.0));
        c += vec3(0.8, 0.95, 1.0) * (smoothstep(r, r * 0.6, d) - smoothstep(r * 0.6, r * 0.3, d) * 0.7) * 0.6;
      }
    }
    // the water's surface, and a reflection streak on the front glass
    c += vec3(0.8, 0.95, 1.0) * smoothstep(0.03, 0.0, p.y - 0.012 * sin(p.x * 14.0 + t)) * 0.5;
    c += vec3(1.0) * smoothstep(0.04, 0.0, abs(p.x * 0.8 + p.y * 0.5 - 0.95)) * 0.05;
    c *= 1.0 - 0.35 * pow(length(p - 0.5) * 1.25, 3.0);
    outColor = vec4(c, 1.0);
    return;
  }
  // A list item.
  vec2 uv = vUv; float m = uMorph, aspect = uSize.x / uSize.y;
  float x = uDir > 0.0 ? uv.x : 1.0 - uv.x;                          // 0 at the tail, 1 at the nose
  float yc = 0.5 + sin(x * 5.0 - uPhase * 7.0) * 0.06 * (1.25 - x) * (1.0 - m);
  float body = 0.47 * pow(max(0.0, sin(3.14159 * clamp((x - 0.17) / 0.83, 0.0, 1.0))), 0.62);
  float dy = abs(uv.y - yc);
  float tail = x < 0.24 ? 0.03 + 1.9 * (0.24 - x) : -1.0;
  float notch = x < 0.13 ? (0.13 - x) * 2.4 - 0.02 : -1.0;
  float aa = fwidth(uv.y) * 1.5;
  float fishA = max(smoothstep(body + aa, body - aa, dy), smoothstep(tail + aa, tail - aa, dy) * smoothstep(notch - aa, notch + aa, dy));
  // A rounded rectangle for the card.
  vec2 q = abs(uv - 0.5) * uSize - (uSize * 0.5 - 14.0);
  float rr = length(max(q, 0.0)) - 14.0, cardA = smoothstep(1.0, -1.0, rr);
  float a = mix(fishA, cardA, m);
  // Where in the card's picture this point of the fish is: the body takes the picture, squeezed to its shape.
  float start = uDir > 0.0 ? 0.2 : 0.0;
  vec2 tu = vec2(clamp((uv.x - start) / 0.8, 0.0, 1.0), clamp(0.5 + (uv.y - yc) / max(0.02, 2.0 * body), 0.0, 1.0));
  vec2 at = mix(tu, uv, m);
  at.x += sin(uv.y * 18.0 + t * 1.6) * 0.0025 * m;                    // a little ripple left in the glass
  vec4 tex = texture(uTex, at);
  vec3 ink = tex.a > 0.0 ? tex.rgb / tex.a : vec3(1.0);
  float round = 0.62 + 0.5 * cos((tu.y - 0.38) * 3.14159);           // lit from above, darker belly
  vec3 fish = ink * uColor * round * 1.15;
  if (x < 0.24 && dy > body - aa) fish = uColor * (0.7 + 0.3 * sin(uv.y * 60.0));   // stripes in the tail fin
  fish += uColor * 0.25 * sin(tu.x * 90.0 + tu.y * 20.0) * 0.1;      // a hint of scales
  // the eye
  vec2 eye = vec2(uDir > 0.0 ? 0.9 : 0.1, yc - 0.1);
  float de = length((uv - eye) * vec2(aspect, 1.0));
  fish = mix(fish, vec3(1.0), smoothstep(0.075, 0.06, de));
  fish = mix(fish, vec3(0.05), smoothstep(0.045, 0.035, de));
  vec3 c = mix(fish, ink, m);
  c += vec3(0.75, 0.95, 1.0) * caustic(S * uCanvas / 1.4 * 0.03, t) * 0.35 * (1.0 - m * 0.8);
  c = mix(c, waterAt(S.y), uDepth * 0.55 * (1.0 - m));
  if (uOutline > 0.5) { vec2 e = min(uv, 1.0 - uv) * uSize; if (min(e.x, e.y) < 2.0) { outColor = vec4(1.0, 0.95, 0.3, 1.0); return; } }
  outColor = vec4(c * a, a);
}`;
// #endregion shader

// #region swim
// Each fish wanders round the tank at a depth between 0 (front) and 1 (back). Its size and fog come from the depth.
const fish = cards.map((el, i) => ({
  el, i, x: 60 + Math.random() * 260, y: 90 + i * 62, z: Math.random(), dir: Math.random() < 0.5 ? -1 : 1,
  speed: 28 + Math.random() * 26, phase: Math.random() * 10, turn: 1, turning: 0, ty: 0, morph: 0, color: COLORS[i % COLORS.length],
  bob: Math.random() * 6, m: new DOMMatrix(),
}));
let picked = null, showBoxes = false, W = 0, H = 0;
function pick(f) {
  if (picked === f) return;
  if (picked) picked.home = true;
  picked = f;
  if (f) { f.home = false; say(`"${f.el.querySelector('h3').textContent}" is at the glass.`); }
}
function swim(f, dt, t) {
  const target = picked === f ? 1 : 0;
  f.morph += (target - f.morph) * (1 - Math.exp(-dt * 3.2));
  if (f.morph < 0.002) f.morph = 0;
  f.phase += dt * (picked === f ? 0.4 : 1) * (0.7 + f.speed / 60);
  if (picked !== f) {
    const s = scaleOf(f), half = f.el.offsetWidth * s / 2;
    if (f.turning) {                                       // a turn: the fish narrows to nothing and comes back the other way
      f.turning += dt * 2.2;
      if (f.turning > 0.5 && f.dir === f.oldDir) f.dir = -f.dir;
      if (f.turning >= 1) f.turning = 0;
    } else {
      f.x += f.dir * f.speed * dt * (1 - f.morph);
      if ((f.x > W - half - 8 && f.dir > 0) || (f.x < half + 8 && f.dir < 0) || Math.random() < dt * 0.04) { f.turning = 0.001; f.oldDir = f.dir; }
    }
    f.ty += (Math.sin(t * 0.3 + f.bob) * 0.5 - f.ty) * dt;
    f.y += f.ty * 14 * dt;
    f.y = Math.min(H * 0.8, Math.max(60, f.y));
    f.z = Math.min(1, Math.max(0, f.z + Math.sin(t * 0.13 + f.i) * 0.02 * dt));
  }
  f.turn = f.turning ? Math.abs(Math.cos(f.turning * Math.PI)) : 1;
}
const scaleOf = (f) => 0.34 - 0.13 * f.z;
// Where the item is drawn, as a matrix from its own CSS pixels to the canvas's CSS pixels. The same matrix
// draws it and becomes its hit region, so the press goes to the fish you see.
function place(f, t) {
  const w = f.el.offsetWidth, h = f.el.offsetHeight, k = f.morph * f.morph * (3 - 2 * f.morph);
  const s = scaleOf(f) + (Math.min(1, (W - 32) / w) - scaleOf(f)) * k;
  const x = f.x + (W / 2 - f.x) * k, y = f.y + (H * 0.42 - f.y) * k + Math.sin(t * 1.3 + f.bob) * 3 * (1 - k);
  const tilt = (1 - k) * f.ty * 0.12, yaw = k * Math.sin(t * 0.6) * 9;          // at the glass it turns a little, in 3D
  const m = new DOMMatrix().translate(x, y);
  if (yaw) m.multiplySelf(perspective(900)).rotateSelf(0, yaw, 0);
  m.rotateSelf(tilt * 57).scaleSelf(s * (f.turning ? Math.max(0.04, f.turn) : 1), s).translateSelf(-w / 2, -h / 2);
  f.m = m;
  return m;
}
function perspective(d) { const p = new DOMMatrix(); p.m34 = -1 / d; return p; }
// #endregion swim

// #region draw
let stage = null, uploaded = new Set(), visible = false, queued = 0, last = 0, frames = 0, spent = 0, reported = false;
const unitOf = (el) => geometryUnit(canvas, el, el.offsetWidth);
function frame(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = Math.min(0.05, last ? (now - last) / 1000 : 0), t = now / 1000; last = now;
  W = canvas.clientWidth; H = canvas.clientHeight;
  const changed = e.changedElements ? [...e.changedElements] : null;
  for (const el of [water, ...cards]) if (!uploaded.has(el) || !changed || changed.includes(el)) { if (stage.upload(el)) uploaded.add(el); }
  stage.begin([0.02, 0.1, 0.2, 1]);
  const gl = stage.gl, clip = new DOMMatrix([2 / W, 0, 0, -2 / H, -1, 1]);
  clip.m33 = 0;                                            // flatten depth, so a turned card isn't clipped
  const common = (u) => { gl.uniform2f(u('uCanvas'), canvas.width, canvas.height); };
  stage.quad(water, ElementGL.rect(canvas, 0, 0, W, H), (g, u) => { common(u); g.uniform1f(u('uMode'), 0); g.uniform2f(u('uSize'), W, H); });
  for (const f of fish) swim(f, reduced.matches ? dt * 0.3 : dt, t);
  const order = [...fish].sort((a, b) => (a === picked) - (b === picked) || a.morph - b.morph || b.z - a.z);
  const dim = picked ? picked.morph : 0;
  for (const f of order) {
    const m = place(f, t), w = f.el.offsetWidth, h = f.el.offsetHeight;
    stage.quad(f.el, clip.multiply(m).scale(w, h).toFloat32Array(), (g, u) => {
      common(u);
      g.uniform1f(u('uMode'), 1); g.uniform1f(u('uMorph'), f.morph); g.uniform1f(u('uDir'), f.dir); g.uniform1f(u('uPhase'), f.phase);
      g.uniform1f(u('uDepth'), f === picked ? f.z : Math.max(f.z, dim * 0.9)); g.uniform3f(u('uColor'), ...f.color); g.uniform1f(u('uOutline'), showBoxes ? 1 : 0);
    });
    // #region hits
    // A fish behind the open card is taken out of hit testing; the rest get the matrix they were drawn with.
    const hidden = picked && picked !== f && picked.morph > 0.3;
    const unit = unitOf(f.el);
    canvas.updateElementGeometry(f.el, { canvasTransform: hidden ? new DOMMatrix().translate(4, 4).scale(0.001) : new DOMMatrix().scale(unit, unit).multiply(m) });
    // Chromium remembers the last answer for a point until something about the element changes.
    f.el.toggleAttribute('data-moved');
    // #endregion hits
  }
  // One speed report from the visitor's device, after 3 seconds of swimming.
  if (dt) { frames++; spent += dt; }
  if (!reported && spent > 3) { reported = true; window.__gfx?.report?.('aquarium-perf', `${(frames / spent).toFixed(0)} paints a second`, { fps: frames / spent, w: canvas.width, h: canvas.height }); }
  if (visible && !queued) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); });
}
function start() {
  if (!supported) return plain('This browser has no HTML-in-canvas API for WebGL, so this is the plain list.');
  try {
    stage = new ElementGL(canvas, { fragment: FRAGMENT, onLost: () => say('The WebGL context was lost. Waiting for it to come back.'), onRestored: () => { uploaded.clear(); say(''); } });
  } catch (err) { return plain(`WebGL 2 didn't start (${err.message}). This is the plain list.`); }
  canvas.addEventListener('paint', frame);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '80px' }).observe(canvas);
}
function plain(note) {
  const div = Object.assign(document.createElement('div'), { className: 'plain-fallback' });
  canvas.replaceWith(div); div.append(...cards); say(note);
}
// #endregion draw

// #region hands
// A press on a fish goes to its list item, because its hit region is where the fish is drawn. While it's still a
// fish the press only calls it over: the checkbox inside doesn't get it.
canvas.addEventListener('click', (e) => {
  const card = e.target.closest?.('.fish');
  const f = fish.find((x) => x.el === card);
  if (!f) { if (e.target === canvas || e.target === water) pick(null); return; }
  if (picked !== f || f.morph < 0.9) { e.preventDefault(); e.stopPropagation(); pick(f); }
}, true);
canvas.addEventListener('focusin', (e) => { const f = fish.find((x) => x.el.contains(e.target)); if (f) pick(f); });
for (const f of fish) {
  f.el.querySelector('.go').addEventListener('click', (e) => { e.stopPropagation(); pick(null); });
  f.el.querySelector('input').addEventListener('change', (e) => { f.el.classList.toggle('done', e.target.checked); say(`${e.target.checked ? 'Done' : 'Not done'}: ${f.el.querySelector('h3').textContent}.`); });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) pick(null); });
$('boxes').addEventListener('change', (e) => { showBoxes = e.target.checked; });
function say(text) { status.textContent = text; }
start();
// #endregion hands

// #region checks
async function bed(html, draw) {
  const f = fixtureCanvas(testStage(), html, 240, 160);
  f.el = f.cv.querySelector('[drawable]');
  await tick(); await tick();
  await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); draw(f); r(); }, { once: true }); f.cv.requestPaint(); });
  await tick();
  f.at = (x, y) => { const b = f.cv.getBoundingClientRect(); return document.elementFromPoint(b.left + x, b.top + y); };
  return f;
}
const tests = [
  { name: 'A hit region can be set to a rotated, scaled matrix', expect: 'pass', why: 'A fish is small, tilted and moving; its hit region uses the matrix it was drawn with.',
    run: async () => { const f = await bed('<button drawable style="margin:0;width:200px;height:60px">Fish</button>', (k) => { const m = new DOMMatrix().translate(120, 80).rotate(20).scale(0.5).translate(-100, -30); k.ctx.setTransform(m); k.ctx.drawElementImage(k.el, 0, 0, 200, 60); k.ctx.resetTransform(); k.cv.updateElementGeometry(k.el, { canvasTransform: m }); }); const mid = f.at(120, 80), corner = f.at(10, 10); return need(mid === f.el && corner !== f.el, `Centre of the drawn fish: ${mid?.localName ?? 'nothing'}. Top left corner: ${corner?.localName ?? 'nothing'}.`); } },
  { name: 'A hit region can be set to a perspective matrix', expect: 'pass', why: 'The card at the glass turns a little in 3D. A bend that a 4 by 4 matrix can describe can be hit tested exactly.',
    run: async () => { const f = await bed('<button drawable style="margin:0;width:200px;height:100px">Card</button>', (k) => { k.ctx.drawElementImage(k.el, 20, 30, 200, 100); const p = new DOMMatrix(); p.m34 = -1 / 300; const m = new DOMMatrix().translate(120, 80).multiply(p).rotate(0, 50, 0).translate(-100, -50); k.cv.updateElementGeometry(k.el, { canvasTransform: m }); }); const near = f.at(40, 80), far = f.at(205, 80); return need(near === f.el, `Left side, which comes towards you: ${near?.localName ?? 'nothing'}. Right side, which goes away: ${far?.localName ?? 'nothing'}.`); } },
  { name: 'Toggling an attribute makes a moved hit region answer straight away', expect: 'pass', why: 'Chromium remembers the last answer for a point. The fish move every frame.',
    run: async () => { const f = await bed('<button drawable style="margin:0;width:80px;height:40px">Fish</button>', (k) => k.ctx.drawElementImage(k.el, 0, 0, 80, 40)); const before = f.at(40, 20); f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().translate(150, 100) }); f.el.toggleAttribute('data-moved'); const old = f.at(40, 20), moved = f.at(190, 120); return need(before === f.el && old !== f.el && moved === f.el, `Old spot before: ${before?.localName}, after: ${old?.localName}. New spot: ${moved?.localName}.`); } },
  { name: 'A ripple drawn in the shader is not in the hit region', expect: 'fail', why: 'The hit region is one matrix for the whole element, so a wave that moves parts of the picture by different amounts can\'t be described. This row reports how far off it is.',
    run: async () => { const w = cards[0].offsetWidth, amp = 0.0025 * w; throw new Error(`Worked out from the shader: the ripple moves the picture up to ${amp.toFixed(1)} CSS pixels away from its hit region on a ${w} px card. That won't miss a 44 px control, so it stays.`); } },
  { name: 'A press on a checkbox inside a fish can be stopped from ticking it', expect: 'pass', why: 'A fish only comes when called. preventDefault() on the click, in the capture phase, keeps the box unticked.',
    run: async () => { const f = await bed('<label drawable style="margin:0;display:block;width:160px;height:50px"><input type="checkbox"> Done</label>', (k) => k.ctx.drawElementImage(k.el, 0, 0, 160, 50)); const box = f.el.querySelector('input'); f.cv.addEventListener('click', (e) => e.preventDefault(), { capture: true, once: true }); box.click(); await tick(); return need(!box.checked, `Checked after the click: ${box.checked}.`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
