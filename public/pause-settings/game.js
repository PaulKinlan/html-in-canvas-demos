// A pause menu of real form controls over a 3D game in the same WebGL canvas. The scene is drawn by the
// shader from uniforms (no textures), the HUD, subtitles and menu are drawable children copied in with
// texElementSubImage2D(). Settings that are uniforms reach the next frame; settings that are CSS wait for
// the paint event that names the changed element. The readout measures both.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported as glSupported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, namedBy, frame } from '/lib/check-kit.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('game'), hud = $('hud'), subs = $('subs'), menu = $('menu'), readout = $('readout');
const els = [hud, subs, menu];

// #region shader
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform float uTime;
uniform int uMode, uVision; uniform vec2 uRes; uniform float uFov, uGamma, uBlur, uAlpha, uDim, uRoll, uClock;
uniform vec3 uCam; uniform vec4 uCalib; uniform vec4 uGates[6]; uniform vec2 uShake;
in vec2 vUv; out vec4 outColor;

// Whole-number hash (from PR 190): a phone GPU rounds the one-line fract(sin()) hash differently in
// neighbouring cells and leaves seams.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }

vec3 sky(vec3 rd) {
  float h = rd.y;
  vec3 c = mix(vec3(1.0, 0.42, 0.36), vec3(0.05, 0.03, 0.15), smoothstep(-0.02, 0.42, h));
  vec3 sd = normalize(vec3(0.0, 0.09, 1.0));
  float s = dot(rd, sd), disc = smoothstep(0.9965, 0.9972, s);
  float below = sd.y - rd.y, band = below < 0.0 ? 1.0 : step(0.3 + below * 9.0, fract(below * 110.0));
  c = mix(c, mix(vec3(1.0, 0.86, 0.42), vec3(1.0, 0.35, 0.55), clamp(0.5 - (rd.y - sd.y) * 12.0, 0.0, 1.0)), disc * band);
  c += vec3(1.0, 0.45, 0.35) * pow(max(s, 0.0), 40.0) * 0.5;
  float az = atan(rd.x, rd.z);
  float m = 0.035 + 0.025 * sin(az * 7.0 + 1.3) + 0.018 * sin(az * 17.0 + 0.4) + 0.008 * sin(az * 43.0 + 2.0);
  if (h < m) c = mix(c, vec3(0.11, 0.05, 0.20), 0.85);
  if (h > 0.1) {
    vec2 g = vec2(az * 140.0, h * 140.0), i = floor(g); float r = hash(i);
    if (r > 0.986) { vec2 f = fract(g) - 0.5; c += exp(-dot(f, f) * 50.0) * (r - 0.986) * 60.0 * smoothstep(0.1, 0.3, h) * (0.7 + 0.3 * sin(uClock * 3.0 + r * 80.0)); }
  }
  return c;
}

vec3 scene(vec2 px) {
  vec2 uv = (px - 0.5 * uRes) / uRes.y + uShake;
  float f = tan(radians(uFov) * 0.5);
  vec3 rd = normalize(vec3(uv * 2.0 * f, 1.0));
  float cr = cos(uRoll), sr = sin(uRoll);
  rd.xy = mat2(cr, sr, -sr, cr) * rd.xy;
  rd = normalize(vec3(rd.x, rd.y - 0.12, rd.z));
  vec3 ro = uCam, col = sky(rd);
  float tBest = 1e9;
  if (rd.y < 0.0) {                                           // the floor, a glowing grid
    float t = -ro.y / rd.y; vec3 p = ro + rd * t;
    vec2 g = p.xz / 2.0, w = vec2(t * 2.2 * f / uRes.y) * vec2(1.0, 1.0 / max(-rd.y, 0.04)) * 0.5;
    vec2 l = abs(fract(g - 0.5) - 0.5) / max(w, vec2(1e-4));
    float line = (1.0 - min(min(l.x, l.y), 1.0)) * clamp(1.2 - w.y * 2.0, 0.0, 1.0);
    col = vec3(0.05, 0.025, 0.10) + vec3(0.95, 0.22, 0.85) * line;
    tBest = t;
  }
  for (int s = 0; s < 2; s++) {                               // pillars on two walls
    float X = s == 0 ? -7.5 : 7.5;
    if (abs(rd.x) < 1e-4) continue;
    float t = (X - ro.x) / rd.x;
    if (t <= 0.0 || t >= tBest) continue;
    vec3 p = ro + rd * t; float k = floor(p.z / 10.0), zz = fract(p.z / 10.0), hgt = 3.0 + 2.2 * sin(k * 1.7) * sin(k * 0.6);
    if (zz < 0.32 && p.y > 0.0 && p.y < hgt) {
      tBest = t;
      float edge = min(zz, 0.32 - zz) * 10.0, top = hgt - p.y;
      col = vec3(0.09, 0.06, 0.20) + vec3(0.25, 0.85, 1.0) * (exp(-edge * 9.0) + exp(-top * 7.0)) * 1.1;
    }
  }
  for (int i = 0; i < 6; i++) {                               // the rings to fly through
    vec4 G = uGates[i];
    float t = (G.z - ro.z) / rd.z;
    if (t <= 0.0 || t >= tBest + 0.01) continue;
    vec3 p = ro + rd * t; float d = length(p.xy - G.xy), ring = smoothstep(0.16, 0.02, abs(d - 1.3));
    vec3 rc = G.w > 1.5 ? vec3(1.0, 0.25, 0.25) : G.w > 0.5 ? vec3(0.35, 1.0, 0.55) : vec3(1.0, 0.82, 0.35);
    col = mix(col, rc * 1.5, ring);
    col += rc * 0.35 * exp(-abs(d - 1.3) * 5.0) * smoothstep(80.0, 10.0, t);
    if (ring > 0.5) tBest = t;
  }
  if (tBest < 1e8) col = mix(col, vec3(0.55, 0.22, 0.38), 1.0 - exp(-tBest * 0.011));
  // the craft, fixed in front of the camera
  vec2 q = (px - vec2(0.5 * uRes.x, 0.27 * uRes.y)) / uRes.y;
  q = mat2(cr, -sr, sr, cr) * q;
  q.x = abs(q.x);
  float wing = max(q.y * 0.55 + q.x - 0.055, -q.y - 0.012 + q.x * 0.2);
  float body = smoothstep(0.003, 0.0, wing), rim = smoothstep(0.006, 0.0, abs(wing + 0.004));
  col = mix(col, mix(vec3(0.30, 0.28, 0.55), vec3(0.95, 0.93, 1.0), clamp(0.6 - q.x * 8.0 + q.y * 4.0, 0.0, 1.0)), body);
  col += vec3(0.3, 0.9, 1.0) * rim * 0.9;
  col += vec3(1.0, 0.55, 0.2) * exp(-length(q - vec2(0.0, -0.02)) * 60.0) * (0.8 + 0.2 * sin(uClock * 40.0));
  return col;
}

// Machado et al. (2009) matrices at full severity, rows written as columns for GLSL.
vec3 vision(vec3 c) {
  mat3 P = mat3(0.152286, 0.114503, -0.003882, 1.052583, 0.786281, -0.048116, -0.204868, 0.099216, 1.051998);
  mat3 D = mat3(0.367322, 0.280085, -0.011820, 0.860646, 0.672501, 0.042940, -0.227968, 0.047413, 0.968881);
  mat3 T = mat3(1.255528, -0.078411, 0.004733, -0.076749, 0.930809, 0.691367, -0.178779, 0.147602, 0.303900);
  if (uVision == 1) return P * c;
  if (uVision == 2) return D * c;
  if (uVision == 3) return T * c;
  if (uVision == 4) { vec3 e = c - D * c; return c + vec3(0.0, 0.7 * e.r + e.g, 0.7 * e.r + e.b); }   // daltonise
  return c;
}
vec3 bright(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / uGamma)); }

void main() {
  if (uMode == 1) {
    vec3 c;
    if (uBlur > 0.5) { c = vec3(0.0); for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708 + 0.785; c += scene(gl_FragCoord.xy + vec2(cos(a), sin(a)) * uBlur); } c *= 0.25; }
    else c = scene(gl_FragCoord.xy);
    outColor = vec4(clamp(vision(bright(c * uDim)), 0.0, 1.0), 1.0);
    return;
  }
  vec4 t = texture(uTex, vUv);
  vec2 p = vUv * uSize;
  vec3 rgb = t.rgb;
  if (p.x > uCalib.x && p.y > uCalib.y && p.x < uCalib.z && p.y < uCalib.w) rgb = bright(rgb);   // calibration squares
  outColor = vec4(rgb, 1.0) * t.a * uAlpha;
}`;
// #endregion shader

// #region settings
const DEFAULTS = { gamma: 1, fov: 75, vision: 0, hud: 1, subs: 'medium', shake: true, live: true };
const S = { ...DEFAULTS };
const out = (id, text) => { menu.querySelector(`output[for="${id}"]`).value = text; };
function read(e) {
  const t = e?.target;
  S.gamma = +$('gamma').value; out('gamma', S.gamma.toFixed(2));
  S.fov = +$('fov').value; out('fov', `${S.fov}°`);
  S.vision = +$('vision').value;
  S.hud = +$('hudsize').value; out('hudsize', S.hud.toFixed(2));
  S.shake = $('shake').checked; S.live = $('live').checked;
  if (t?.id === 'hudsize') hud.style.setProperty('--hud', S.hud);          // CSS: waits for the HUD's paint
  if (t?.id === 'subsize') { S.subs = t.value; subs.className = `subs ${S.subs === 'off' ? '' : S.subs}`; subs.hidden = S.subs === 'off'; }
  if (t) probe(t, ['hudsize', 'subsize'].includes(t.id) ? (t.id === 'hudsize' ? hud : subs) : null, e);
  request();
}
menu.addEventListener('input', read);
menu.addEventListener('change', (e) => { if (e.target.type === 'checkbox' || e.target.localName === 'select') read(e); });
$('reset').addEventListener('click', () => {
  $('gamma').value = DEFAULTS.gamma; $('fov').value = DEFAULTS.fov; $('vision').value = DEFAULTS.vision; $('hudsize').value = DEFAULTS.hud;
  $('subsize').value = DEFAULTS.subs; $('shake').checked = DEFAULTS.shake; $('live').checked = DEFAULTS.live;
  hud.style.setProperty('--hud', 1); subs.className = 'subs medium'; subs.hidden = false; S.subs = 'medium';
  read();
});
// #endregion settings

// ---------------------------------------------------------------- the game
const SPEED = 15, gate = (k) => ({ x: Math.sin(k * 1.9) * 3 + Math.sin(k * 0.7) * 1.6, y: 2 + Math.sin(k * 1.3) * 0.8, z: 40 + k * 28 });
const G = { clock: 0, x: 0, y: 2, tx: 0, ty: 2, vx: 0, score: 0, shield: 10, next: 0, states: new Map(), shake: 0, steerAt: -1e9, aimErr: 0 };
const LINES = ["Tower: you're clear for the first ring.", 'Tower: keep it low through the next two.', "Tower: that's the canyon wall on your left.", 'Tower: the sun is in your eyes, so watch the rings.', "Tower: we'll hold the channel open as long as you like."];
let menuOpen = true, menuT = 1, lineAt = 0, lineI = 0;

function tick(dt) {
  G.clock += dt;
  const camZ = G.clock * SPEED;
  while (gate(G.next).z < camZ) {                            // passed a ring: through it or not
    const g = gate(G.next), hit = Math.hypot(G.x - g.x, G.y - g.y) < 1.2;
    G.states.set(G.next, hit ? 1 : 2);
    if (hit) { G.score++; $('score').textContent = G.score; say(G.score % 5 === 0 ? `Tower: that's ${G.score}. Nice flying.` : null); }
    else { G.shield = Math.max(0, G.shield - 1); $('shield').value = G.shield; if (S.shake) G.shake = 0.45; if (!G.shield) { G.shield = 10; $('shield').value = 10; say('Tower: shield recharged. Try again.'); } else say('Tower: you missed that one.'); }
    G.next++;
    G.aimErr = Math.random() < 0.25 ? (Math.random() < 0.5 ? -1 : 1) * 1.9 : (Math.random() - 0.5) * 0.4;   // the autopilot misses now and then
  }
  const g = gate(G.next), auto = performance.now() - G.steerAt > 2500;
  if (auto) { G.tx = g.x + G.aimErr; G.ty = g.y; }
  G.ty = auto ? G.ty : g.y;                                   // height is always automatic
  const k = 1 - Math.exp(-dt * 2.6), px = G.x;
  G.x += (G.tx - G.x) * k; G.y += (G.ty - G.y) * k;
  G.vx = (G.x - px) / Math.max(dt, 1e-3);
  G.shake = Math.max(0, G.shake - dt);
  if (G.clock - lineAt > 4.5) { lineAt = G.clock; lineI = (lineI + 1) % LINES.length; say(LINES[lineI]); }
}
function say(text) { if (text) $('line').textContent = text; }

// #region draw
let gl = null, visible = false, queued = 0, last = 0, frames = 0, W = 0, H = 0, slowFrames = 0, cheap = false;
const gates = new Float32Array(24);
const request = () => { if (!queued && gl && !gl.lost) queued = requestAnimationFrame(() => { queued = 0; canvas.requestPaint(); }); };
/** Where each element is drawn, in canvas CSS pixels. */
function spot(e) {
  if (e === hud) return { x: 0, y: 0 };
  if (e === subs) return { x: 16, y: H - subs.offsetHeight - 14 };
  return { x: 14, y: Math.max(54, Math.min(70, H - menu.offsetHeight - 70)) };
}
function calibRect() {
  const c = menu.querySelector('.calib');
  let x = 0, y = 0;
  for (let e = c; e && e !== menu; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  return [x, y, x + c.offsetWidth, y + c.offsetHeight];
}
function paint(changed) {
  if (!gl || gl.lost) return;
  W = canvas.clientWidth; H = canvas.clientHeight;
  const now = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
  if (!menuOpen || S.live) tick(dt);
  // Four shadings per pixel is the blur. If a phone can't keep 25 frames a second with it, use one.
  if (menuT === 1 && dt) { slowFrames = dt > 0.04 ? slowFrames + 1 : Math.max(0, slowFrames - 1); if (slowFrames > 30 && !cheap) { cheap = true; readout.textContent = 'Frames took over 40 ms with the blur on, so the paused scene is now dimmed without it.'; window.__gfx?.report?.('pause-settings-blur-off', `paused frames over 40 ms at ${canvas.width} by ${canvas.height}`, { w: canvas.width, h: canvas.height }); } }
  menuT += ((menuOpen ? 1 : 0) - menuT) * (1 - Math.exp(-dt * 14));
  if (Math.abs(menuT - (menuOpen ? 1 : 0)) < 0.002) menuT = menuOpen ? 1 : 0;
  for (const el of els) if (!el.hidden && (!changed || changed.includes(el) || !gl.has(el))) gl.upload(el);
  if (!gl.begin([0.03, 0.02, 0.06, 1])) return;
  const camZ = G.clock * SPEED;
  for (let i = 0; i < 6; i++) { const k = G.next + i - 1, g = gate(Math.max(0, k)); gates.set([g.x, g.y, g.z, G.states.get(k) ?? 0], i * 4); }
  const shake = G.shake > 0 ? [Math.sin(now / 17) * G.shake * 0.04, Math.cos(now / 23) * G.shake * 0.03] : [0, 0];
  // The scene: one quad over the canvas, drawn by the shader alone. (The quad needs a texture bound, so
  // it borrows the HUD's; mode 1 never reads it.)
  gl.quad(hud, ElementGL.rect(canvas, 0, 0, W, H), (g, u) => {
    g.uniform1i(u('uMode'), 1); g.uniform2f(u('uRes'), canvas.width, canvas.height);
    g.uniform1f(u('uFov'), S.fov); g.uniform1f(u('uGamma'), S.gamma); g.uniform1i(u('uVision'), S.vision);
    g.uniform1f(u('uBlur'), menuT > 0.02 && !cheap ? menuT * 7 * (canvas.width / W) : 0); g.uniform1f(u('uDim'), 1 - menuT * 0.35);
    g.uniform3f(u('uCam'), G.x, G.y, camZ); g.uniform1f(u('uRoll'), Math.max(-0.5, Math.min(0.5, -G.vx * 0.05)));
    g.uniform1f(u('uClock'), G.clock); g.uniform4fv(u('uGates'), gates); g.uniform2f(u('uShake'), shake[0], shake[1]);
  });
  const el = (e, a, s = 1, calib = [0, 0, 0, 0]) => {
    const w = e.offsetWidth, h = e.offsetHeight, at = spot(e), x = at.x + w * (1 - s) / 2, y = at.y + h * (1 - s) / 2;
    gl.quad(e, ElementGL.rect(canvas, x, y, w * s, h * s), (g, u) => { g.uniform1i(u('uMode'), 0); g.uniform1f(u('uAlpha'), a); g.uniform4f(u('uCalib'), ...calib); g.uniform1f(u('uGamma'), S.gamma); });
    return { x, y, s };
  };
  el(hud, 1 - menuT * 0.5);
  if (!subs.hidden) el(subs, 1);
  if (menuT > 0.01) { const e = menuT * menuT * (3 - 2 * menuT), m = el(menu, e, 0.94 + 0.06 * e, calibRect()); hits(menuT === 1 ? m : null); } else hits(null);
  frames++;
  measure(changed);
  if (visible) request();
}
// #endregion draw

// #region hits
// WebGL draws don't move hit boxes. The HUD and subtitles sit where they're laid out; the menu takes taps
// only when it's fully open, and is parked at a point and made inert while it's closed.
const keys = new Map();
function place(e, m) {
  const key = m ? `${m.x.toFixed(1)},${m.y.toFixed(1)},${m.s.toFixed(3)},${W},${H}` : 'parked';
  if (keys.get(e) === key) return;
  keys.set(e, key);
  const u = geometryUnit(canvas, e, e.offsetWidth);
  canvas.updateElementGeometry(e, { canvasTransform: m ? new DOMMatrix().scale(u, u).translate(m.x, m.y).scale(m.s) : new DOMMatrix().translate(4, 4).scale(0.001) });
  e.toggleAttribute('data-hit');                               // clears Chromium's remembered hit test
}
function hits(m) {
  place(hud, { ...spot(hud), s: 1 });
  place(subs, { ...spot(subs), s: 1 });
  place(menu, m);
}
function setMenu(open) {
  menuOpen = open;
  menu.inert = !open; hud.inert = open;
  // inert alone leaves them in the accessibility tree inside a canvas (Chromium 159, see /fog-table/).
  menu.ariaHidden = open ? null : 'true'; hud.ariaHidden = open ? 'true' : null;
  $('menu').querySelector('h2').textContent = open ? 'Paused' : 'Paused';
  readout.textContent = open ? 'Paused. The game is still running behind the menu.' : 'Drag left and right across the game to steer. Pause is top right.';
  request();
}
$('pause').addEventListener('click', () => setMenu(true));
$('resume').addEventListener('click', () => setMenu(false));
// #endregion hits

// #region timing
// From the input event to the frame that drew it. A uniform is used by the very next paint; a CSS change
// has to wait for the paint event that names the element it changed.
let pending = null;
const samples = { uniform: [], html: [] };
let reported = false;
function probe(input, el, e) { pending = { name: input.closest('label')?.firstChild.textContent.trim() ?? input.id, el, t0: e.timeStamp || performance.now(), frames: 0 }; }
function measure(changed) {
  if (!pending) return;
  if (pending.el && !changed?.includes(pending.el)) { pending.frames++; if (pending.frames > 30) pending = null; return; }
  const p = pending, ms = performance.now() - p.t0, route = p.el ? 'html' : 'uniform';
  pending = null;
  samples[route].push({ ms, frames: p.frames });
  if (samples[route].length > 20) samples[route].shift();
  const med = (a) => { const v = a.map((s) => s.ms).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
  const parts = [`${p.name}: drawn ${ms.toFixed(1)} ms after the input event, ${p.frames === 0 ? 'in the first frame after it' : `${p.frames + 1} frames after it`}.`];
  if (samples.uniform.length) parts.push(`Uniform settings, median of ${samples.uniform.length}: ${med(samples.uniform).toFixed(1)} ms.`);
  if (samples.html.length) parts.push(`HTML settings, median of ${samples.html.length}: ${med(samples.html).toFixed(1)} ms.`);
  readout.textContent = parts.join(' ');
  if (!reported && samples.uniform.length >= 10 && samples.html.length >= 3) {
    reported = true;
    window.__gfx?.report?.('pause-settings-latency', `input to frame: uniforms ${med(samples.uniform).toFixed(1)} ms, HTML ${med(samples.html).toFixed(1)} ms`, { uniform: med(samples.uniform), html: med(samples.html), w: canvas.width, h: canvas.height });
  }
}
// #endregion timing

// ---------------------------------------------------------------- input
canvas.addEventListener('pointerdown', (e) => { if (e.target !== canvas || menuOpen) return; steer(e); });
canvas.addEventListener('pointermove', (e) => { if (e.target !== canvas || menuOpen || (e.pointerType === 'mouse' && !e.buttons)) return; steer(e); });
function steer(e) { const r = canvas.getBoundingClientRect(); G.tx = ((e.clientX - r.left) / r.width - 0.5) * 9; G.steerAt = performance.now(); }
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && visible) { setMenu(!menuOpen); e.preventDefault(); return; }
  if (menuOpen || !visible || e.target.closest?.('input, select, textarea, button')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { G.tx += e.key === 'ArrowLeft' ? -0.8 : 0.8; G.tx = Math.max(-4.5, Math.min(4.5, G.tx)); G.steerAt = performance.now(); e.preventDefault(); }
});
// A gamepad: Start pauses, the d-pad moves focus through the menu and changes ranges, A presses.
let padPrev = [];
function pollPad() {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (gp) {
    const down = (i) => gp.buttons[i]?.pressed && !padPrev[i];
    if (down(9)) setMenu(!menuOpen);
    if (menuOpen) {
      const items = [...menu.querySelectorAll('input, select, button')], i = items.indexOf(document.activeElement);
      if (down(13) || down(12)) items[(i + (down(13) ? 1 : -1) + items.length) % items.length].focus({ preventScroll: true });
      const a = document.activeElement;
      if ((down(14) || down(15)) && a?.type === 'range') { down(15) ? a.stepUp(5) : a.stepDown(5); a.dispatchEvent(new Event('input', { bubbles: true })); }
      if ((down(14) || down(15)) && a?.localName === 'select') { a.selectedIndex = Math.max(0, Math.min(a.length - 1, a.selectedIndex + (down(15) ? 1 : -1))); a.dispatchEvent(new Event('input', { bubbles: true })); }
      if (down(0) && a && (a.type === 'checkbox' || a.localName === 'button')) a.click();
    } else if (Math.abs(gp.axes[0] ?? 0) > 0.2) { G.tx = gp.axes[0] * 4.5; G.steerAt = performance.now(); }
    padPrev = gp.buttons.map((b) => b.pressed);
  }
  if (pad) setTimeout(pollPad, 16);
}
let pad = false;
addEventListener('gamepadconnected', () => { pad = true; pollPad(); });
addEventListener('gamepaddisconnected', () => { pad = false; });

// ---------------------------------------------------------------- start
function plain(note) {
  const box = document.createElement('div');
  box.className = 'game plain-fallback';
  const p = document.createElement('p'); p.textContent = note; p.className = 'note';
  box.append(p, ...canvas.children);
  canvas.replaceWith(box);
  readout.textContent = note;
}
if (!glSupported) plain('This browser has no HTML-in-canvas API for WebGL. The menu is shown as a plain form.');
else {
  try {
    gl = new ElementGL(canvas, {
      fragment: FRAGMENT,
      onLost: () => { readout.textContent = 'The WebGL context was lost. Waiting for the browser to give it back.'; },
      onRestored: () => { keys.clear(); readout.textContent = 'The WebGL context came back.'; request(); },
    });
  } catch (err) { plain(`WebGL 2 didn't start (${err.message}). The menu is shown as a plain form.`); }
}
if (gl) {
  setMenu(true);
  canvas.addEventListener('paint', (e) => paint(e.changedElements));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = 0; request(); } }, { rootMargin: '100px' }).observe(canvas);
  new ResizeObserver(() => { keys.clear(); request(); }).observe(canvas);
}
window.__pause = { G, S, get cheap() { return cheap; }, get frames() { return frames; }, setMenu, get menuT() { return menuT; }, samples };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: "The game's shader compiled and has drawn frames", expect: 'pass', why: 'Read the frame count of the game on this page. Nothing is changed.',
    run: async () => { const f0 = frames; await frame(); await frame(); await frame(); return need(!!gl && !gl.lost && frames > 0, `${frames} frames drawn, ${frames - f0} in the last three animation frames${visible ? '' : ' (the game is off screen, so it waits)'}.`); } },
  { name: 'position: absolute on a direct child of the canvas computes to static', expect: 'pass', why: 'Why this page places its HUD, subtitles and menu in script. Read the computed position of a canvas child styled absolute.',
    run: async () => {
      const f = await drawn('<div drawable style="position:absolute;left:30px;top:40px;width:100px;height:30px;background:#fff"></div>', 200, 100);
      const pos = getComputedStyle(f.el).position;
      return need(pos === 'static', `Computed position: ${pos}. offsetLeft ${f.el.offsetLeft}, offsetTop ${f.el.offsetTop}.`);
    } },
  { name: 'A CSS custom property change on a drawn element raises a paint event naming it', expect: 'pass', why: 'This is the HUD size route. Change --hud on a drawn element and wait for the paint event.',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px;height:40px;background:#123;color:#fff;font-size:calc(14px * var(--hud, 1))">Rings 3</div>', 220, 60);
      let n = 0; const count = () => { n++; requestAnimationFrame(count); }; requestAnimationFrame(count);
      const named = await namedBy(f, () => { n = 0; f.el.style.setProperty('--hud', '1.5'); });
      return need(!!named?.includes(f.el), `The paint event named ${named ? named.map((e) => e.localName).join(', ') : 'nothing'}, ${n} animation frame${n === 1 ? '' : 's'} after the change.`);
    } },
  { name: 'A range moved by script raises a paint event in the first frame', expect: 'pass', why: 'Set a drawn range input and count animation frames until the paint event that names its parent.',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px;height:40px;background:#fff"><input type="range" style="width:180px" value="10"></div>', 220, 60);
      let n = 0; const count = () => { n++; requestAnimationFrame(count); };
      const named = await namedBy(f, () => { f.el.firstChild.value = 90; requestAnimationFrame(count); });
      return need(!!named?.includes(f.el) && n <= 2, `Named ${named ? named.map((e) => e.localName).join(', ') : 'nothing'} after ${n} animation frame${n === 1 ? '' : 's'}.`);
    } },
  { name: 'A drawn form parked at a point takes no taps where it was', expect: 'pass', why: 'Draw a button, then updateElementGeometry() it to a scale of 0.001 in a corner, and hit test where it was.',
    run: async () => {
      const f = await drawn('<div drawable style="width:200px;height:80px;background:#fff"><button type="button" style="all:revert;width:180px;height:60px">Resume</button></div>', 220, 100);
      const r = f.cv.getBoundingClientRect(), before = document.elementFromPoint(r.left + 100, r.top + 40);
      f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().translate(4, 4).scale(0.001) });
      f.el.toggleAttribute('data-hit'); await frame();
      const after = document.elementFromPoint(r.left + 100, r.top + 40);
      return need(before?.localName === 'button' && after !== before, `Before: ${before?.localName}. After parking: ${after?.localName ?? 'nothing'}.`);
    } },
];
runTests($('tests'), gl ? tests : []);
