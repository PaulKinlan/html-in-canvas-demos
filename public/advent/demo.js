// An advent calendar: 24 paper doors over a winter picture, and behind each one a small live part of the page. The
// doors are real buttons. Each has its own hit box, set by updateElementGeometry() to the same 3D swing the shader
// draws, so a door that's half open takes presses where it is and the controls behind it take them everywhere else.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { geometryUnit } from '/lib/surface.js';
import { need, frame as tick } from '/lib/check-kit.js';
import { fixtureCanvas } from '/lib/stage-2d.js';
import { testStage } from '/shared/support.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('board'), cal = $('cal'), status = $('status'), pretend = $('pretend');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const OPEN = 1.75, PERSP = 700, KEY = 'advent-2026-doors';
const cells = [...cal.querySelectorAll('.cell')];
const doors = [...canvas.querySelectorAll('.door')].map((el, i) => ({ el, cell: cells[i], num: Number(cells[i].dataset.day), angle: 0, target: 0, vel: 0, placed: -1 }));

// #region date
/** How many doors can be opened on a date: none before December, one more each day, all of them from the 24th. */
export function doorsAllowed(date) {
  const m = date.getMonth(), d = date.getDate();
  if (m === 11) return Math.min(24, d);
  return m === 0 ? 24 : 0;
}
const allowed = () => (pretend.checked ? 24 : doorsAllowed(new Date()));
// #endregion date

const COMMON = `
const float PI = 3.14159265;
// Whole-number hash: fract() of big numbers rounds differently on some phone GPUs and puts edges in noise.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
// #region art
// The picture on the front: a village at night with a tree in the middle. Four controls behind doors change it.
const ART = `
uniform vec2 uSize; uniform float uSnow, uLights, uStar; uniform vec3 uBauble;
vec3 art(vec2 p) {
  vec2 q = p / uSize; float horizon = uSize.y * 0.60;
  vec3 c = mix(vec3(0.020, 0.035, 0.11), vec3(0.10, 0.17, 0.34), smoothstep(0.0, horizon, p.y));
  vec2 sc = floor(p / 9.0); float st = hash(sc); if (st > 0.93) c += vec3(0.85, 0.9, 1.0) * smoothstep(1.4, 0.0, length(fract(p / 9.0) - 0.3 - 0.4 * vec2(hash(sc + 3.0), hash(sc + 7.0))) * 9.0) * (st - 0.93) * 12.0;
  vec2 moon = vec2(uSize.x * 0.80, uSize.y * 0.13); float md = length(p - moon); c += vec3(0.95, 0.9, 0.75) * 0.25 * exp(-md / 60.0);
  if (md < 24.0) c = vec3(0.96, 0.93, 0.82) * (0.86 + 0.14 * noise(p * 0.12)) - 0.06 * smoothstep(0.55, 0.75, noise(p * 0.07 + 3.0));
  // Hills, a village and its windows.
  float back = horizon - 26.0 * sin(p.x * 0.011 + 0.6) - 12.0 * sin(p.x * 0.027);
  for (int i = 0; i < 9; i++) { float k = float(i), x = (k + 0.3 * hash(vec2(k, 1.0))) / 9.0 * uSize.x, w = 26.0 + 14.0 * hash(vec2(k, 2.0)), h = 22.0 + 18.0 * hash(vec2(k, 3.0)); float base = horizon - 26.0 * sin(x * 0.011 + 0.6) - 12.0 * sin(x * 0.027) + 6.0;
    vec2 d = p - vec2(x, base); if (abs(d.x) < w * 0.5 && d.y < 0.0 && d.y > -h) { c = vec3(0.10, 0.07, 0.09); vec2 win = fract(vec2(d.x / 9.0 + 0.5, d.y / 10.0)); if (abs(d.x) < w * 0.5 - 4.0 && d.y < -5.0 && abs(win.x - 0.5) < 0.22 && abs(win.y - 0.5) < 0.25 && hash(floor(vec2(d.x / 9.0, d.y / 10.0)) + k) > 0.35) c = vec3(1.0, 0.72, 0.32); }
    float roof = -h - (w * 0.5 + 3.0 - abs(d.x)) * 0.7; if (abs(d.x) < w * 0.5 + 3.0 && d.y <= -h && d.y > roof) c = mix(vec3(0.85, 0.88, 0.96), vec3(0.55, 0.6, 0.75), smoothstep(roof, -h, d.y) * 0.5); }
  if (p.y > back) c = mix(vec3(0.70, 0.76, 0.90), vec3(0.88, 0.91, 0.98), smoothstep(back, back + 120.0, p.y)) * (0.92 + 0.08 * noise(p * 0.03));
  float front = uSize.y * 0.80 + 22.0 * sin(p.x * 0.008 + 2.0); if (p.y > front) c = vec3(0.93, 0.95, 1.0) * (0.95 + 0.05 * noise(p * 0.05)) - 0.12 * smoothstep(front + 30.0, front, p.y);
  // The tree.
  vec2 t = p - vec2(uSize.x * 0.5, uSize.y * 0.26); float tier = floor(t.y / 70.0), ty = mod(t.y, 70.0), half_ = (ty * 0.7 + 18.0 + tier * 22.0);
  if (t.y > 0.0 && t.y < 340.0 && abs(t.x) < half_) {
    c = mix(vec3(0.03, 0.18, 0.09), vec3(0.06, 0.30, 0.14), noise(p * 0.08)) * (0.75 + 0.35 * smoothstep(-half_, half_, -t.x));
    c = mix(c, vec3(0.9, 0.93, 1.0), smoothstep(6.0, 1.0, half_ - abs(t.x)) * smoothstep(40.0, 70.0, ty));
    vec2 bc = floor(t / vec2(26.0, 23.0)), bo = mod(t, vec2(26.0, 23.0)) - vec2(13.0, 11.5); float bh = hash(bc + 4.0);
    if (bh > 0.55 && length(bo) < 5.5) c = uBauble * (0.55 + 0.6 * smoothstep(5.5, 0.0, length(bo + vec2(1.6, 1.8)))) + vec3(1.0) * 0.6 * smoothstep(1.6, 0.4, length(bo + vec2(2.0, 2.2)));
    float garland = abs(fract((t.y - t.x * 0.35) / 34.0) - 0.5) * 34.0; vec2 lc = floor(vec2((t.x + t.y) / 11.0, (t.y - t.x * 0.35) / 34.0));
    if (uLights > 0.5 && garland < 3.0) { vec3 hue = hash(lc) < 0.33 ? vec3(1.0, 0.25, 0.2) : hash(lc) < 0.66 ? vec3(1.0, 0.85, 0.35) : vec3(0.35, 0.65, 1.0); c += hue * smoothstep(3.0, 0.5, length(vec2(fract((t.x + t.y) / 11.0) * 11.0 - 5.5, garland))); }
  }
  if (uLights > 0.5) c += vec3(1.0, 0.7, 0.35) * 0.08 * exp(-length(t - vec2(0, 170)) / 120.0);
  if (t.y > 340.0 && t.y < 362.0 && abs(t.x) < 9.0) c = vec3(0.25, 0.14, 0.08);
  if (uStar > 0.5) { vec2 s = t + vec2(0, 4.0); float a = atan(s.x, -s.y), r = length(s), star = 19.0 * (0.55 + 0.45 * pow(abs(cos(a * 2.5)), 6.0)); c += vec3(1.0, 0.85, 0.4) * 0.45 * exp(-r / 34.0); if (r < star) c = vec3(1.0, 0.86, 0.38) * (0.8 + 0.3 * smoothstep(star, 0.0, r)); }
  // A snowman on the left and small trees on the right of the front slope.
  vec2 sm = p - vec2(uSize.x * 0.16, uSize.y * 0.90); float b1 = length(sm) - 30.0, b2 = length(sm + vec2(0, 40)) - 21.0, b3 = length(sm + vec2(0, 70)) - 14.0;
  if (min(b1, min(b2, b3)) < 0.0) { vec2 q2 = b1 < 0.0 ? sm : b2 < 0.0 ? sm + vec2(0, 40) : sm + vec2(0, 70); float rr = b1 < 0.0 ? 30.0 : b2 < 0.0 ? 21.0 : 14.0; c = vec3(0.95, 0.96, 1.0) * (0.62 + 0.4 * smoothstep(rr, -rr, q2.x + q2.y * 0.8)); }
  vec2 face = sm + vec2(0, 72); if (length(face - vec2(-5, -3)) < 1.8 || length(face - vec2(5, -3)) < 1.8 || (b2 < 0.0 && abs(sm.x) < 2.0 && fract((sm.y + 40.0) / 11.0) < 0.25)) c = vec3(0.08);
  if (face.x > 0.0 && face.x < 13.0 && abs(face.y - 2.0) < 2.2 - face.x * 0.16) c = vec3(0.95, 0.45, 0.1);
  if (abs(sm.y + 57.0) < 4.0 && abs(sm.x) < 17.0 || (sm.x > 6.0 && sm.x < 13.0 && sm.y > -57.0 && sm.y < -38.0)) c = vec3(0.78, 0.1, 0.12) * (0.8 + 0.3 * step(0.5, fract(sm.x / 6.0)));
  for (int i = 0; i < 3; i++) { vec2 tp = p - vec2(uSize.x * (0.74 + 0.09 * float(i)), uSize.y * (0.86 + 0.02 * float(i))); float hh = 46.0 - 8.0 * float(i); if (tp.y < 0.0 && tp.y > -hh && abs(tp.x) < (hh + tp.y) * 0.38 + 2.0) c = mix(vec3(0.03, 0.2, 0.1), vec3(0.85, 0.9, 1.0), smoothstep(0.55, 0.8, fract(-tp.y / 12.0)) * 0.7); if (tp.y >= 0.0 && tp.y < 6.0 && abs(tp.x) < 2.5) c = vec3(0.25, 0.14, 0.08); }
  // Falling snow, as thick as the slider behind one of the doors says.
  for (int l = 0; l < 2; l++) { float s = 15.0 + 9.0 * float(l); vec2 g = floor(p / s), o = fract(p / s) - 0.5 - 0.35 * (vec2(hash(g + float(l)), hash(g + 5.0)) - 0.5); if (hash(g + 11.0 + float(l)) < uSnow * 0.55) c = mix(c, vec3(0.97, 0.98, 1.0), smoothstep(0.16 - 0.04 * float(l), 0.04, length(o)) * 0.9); }
  return c;
}`;
// #endregion art
// #region look
const LOOK = COMMON + ART + `
uniform sampler2D uPage, uNums; uniform vec4 uGrid; uniform vec2 uCellSize; uniform float uDoor[24], uNum[24], uLock[24]; uniform float uFocus;
const vec3 LIGHT = vec3(-0.348, -0.497, 0.795);
// A door turns on its left edge towards you. Seen through the same perspective as its hit box: a point u along the
// door and v down it is drawn at x = hinge + u cos(a) / w, y = middle + v / w, where w = 1 - u sin(a) / P.
// Returns (u, v, which side, how near you) or u = -1.
vec4 door(int i, vec2 p) {
  if (i < 0 || i > 23) return vec4(-1);
  float col = float(i % 4), row = float(i / 4), a = uDoor[i], cs = cos(a), sn = sin(a); vec2 hinge = vec2(uGrid.x + col * uGrid.z, uGrid.y + row * uGrid.w + uCellSize.y * 0.5);
  float dx = p.x - hinge.x, den = cs + dx * sn / ${PERSP}.0; if (abs(den) < 1e-4) return vec4(-1);
  float u = dx / den, w = 1.0 - u * sn / ${PERSP}.0, v = (p.y - hinge.y) * w;
  if (u < 0.0 || u > uCellSize.x || abs(v) > uCellSize.y * 0.5 || w <= 0.0) return vec4(-1);
  return vec4(u, v + uCellSize.y * 0.5, cs >= 0.0 ? 1.0 : 0.0, u * sn);
}
void main() {
  vec2 p = vUv * uSize; vec4 pg = texture(uPage, vUv);
  float colf = floor((p.x - uGrid.x) / uGrid.z), rowf = floor((p.y - uGrid.y) / uGrid.w); vec2 inCell = p - uGrid.xy - vec2(colf, rowf) * uGrid.zw;
  bool hole = colf >= 0.0 && colf < 4.0 && rowf >= 0.0 && rowf < 6.0 && inCell.x < uCellSize.x && inCell.y < uCellSize.y; int own = int(colf + rowf * 4.0);
  // The nearest door at this pixel. A door to the right that has swung past upright lies over this cell.
  vec4 best = vec4(-1); int which = -1;
  for (int dr = 0; dr < 2; dr++) for (int dc = 1; dc >= 0; dc--) { float cc = colf + float(dc), rr = rowf + float(dr); if (cc < 0.0 || cc > 3.0 || rr < 0.0 || rr > 5.0) continue; int k = int(cc + rr * 4.0); vec4 h = door(k, p); if (h.x >= 0.0 && h.w > best.w) { best = h; which = k; } }
  vec3 c;
  if (which >= 0) {
    float a = uDoor[which], col = float(which % 4), row = float(which / 4); vec2 home = uGrid.xy + vec2(col, row) * uGrid.zw + best.xy;
    vec3 n = vec3(-sin(a), 0, cos(a)); if (best.z < 0.5) n = -n; float lit = 0.30 + 0.78 * max(dot(n, LIGHT), 0.0) / 0.795;
    if (best.z > 0.5) {
      c = art(home);
      // The number, from a small picture of all 24 drawn once.
      vec2 f = best.xy / uCellSize, cellN = vec2(mod(uNum[which] - 1.0, 6.0), floor((uNum[which] - 1.0) / 6.0)); vec2 nuv = (cellN + clamp((f - vec2(0.18, 0.2)) / 0.64, 0.0, 1.0)) / vec2(6.0, 4.0);
      vec4 num = texture(uNums, nuv); if (all(greaterThan(f, vec2(0.18, 0.2))) && all(lessThan(f, vec2(0.82, 0.84)))) c = mix(c, num.rgb / max(num.a, 0.01), num.a * (uLock[which] > 0.5 ? 0.75 : 1.0));
      float edge = min(min(best.x, uCellSize.x - best.x), min(best.y, uCellSize.y - best.y)); c = mix(c, vec3(1.0, 0.95, 0.8), 0.35 * smoothstep(1.6, 0.4, edge) * step(0.5, fract(dot(best.xy, vec2(0.25)))));
      c *= 0.95 + 0.1 * smoothstep(0.0, uCellSize.x, best.x);
      if (float(which) == uFocus) c = mix(c, vec3(1.0, 0.85, 0.35), smoothstep(4.0, 2.0, edge));
    } else c = vec3(0.86, 0.82, 0.74) * (0.92 + 0.08 * noise(best.xy * vec2(0.6, 0.1)));
    c *= lit;
  } else if (hole) {
    // Behind the door: the live content, a little sunk, with the door's shadow across it.
    c = pg.rgb / max(pg.a, 0.01) * pg.a + vec3(0.08, 0.03, 0.03) * (1.0 - pg.a);
    float a = uDoor[own]; c *= 1.0 - 0.45 * smoothstep(7.0, 0.0, inCell.x) - 0.35 * smoothstep(6.0, 0.0, inCell.y);
    c *= 1.0 - 0.5 * sin(min(a, PI * 0.5)) * exp(-inCell.x / (uCellSize.x * 0.35)) * (1.0 - smoothstep(PI * 0.5, OPEN_A, a) * 0.6);
  } else {
    c = mix(art(p), pg.rgb / max(pg.a, 0.01), pg.a);
    // A shadow on the picture from a door standing out over it.
    float s = 0.0; for (int dc = 0; dc < 2; dc++) { vec4 h = door(int(colf) + dc + int(max(rowf, 0.0)) * 4, p - vec2(-4.0, 6.0)); if (colf + float(dc) >= 0.0 && colf + float(dc) < 4.0 && h.x >= 0.0 && h.w > 2.0) s = 0.35; } c *= 1.0 - s;
  }
  float frame = min(min(p.x, uSize.x - p.x), min(p.y, uSize.y - p.y)); c = mix(c, vec3(0.80, 0.62, 0.28), smoothstep(1.0, 0.0, abs(frame - 7.0)) * 0.9); c = mix(c, vec3(0.45, 0.06, 0.08), step(frame, 5.0));
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`.replace('OPEN_A', OPEN.toFixed(2));
// #endregion look

// #region numbers
/** The 24 numbers, drawn once into a small 2D canvas and uploaded as a texture. */
function numberSheet(gl) {
  const T = 96, cv = document.createElement('canvas'); cv.width = T * 6; cv.height = T * 4; const g = cv.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (let n = 1; n <= 24; n++) {
    const x = ((n - 1) % 6 + 0.5) * T, y = (Math.floor((n - 1) / 6) + 0.5) * T;
    g.font = `italic 700 ${n === 24 ? 70 : 62}px Georgia, "Noto Serif", serif`; g.lineWidth = 9; g.strokeStyle = 'rgba(40,10,10,0.85)'; g.strokeText(n, x, y + 4);
    const grad = g.createLinearGradient(0, y - 30, 0, y + 30); grad.addColorStop(0, '#fff6d8'); grad.addColorStop(1, '#e8b85a'); g.fillStyle = n === 24 ? '#ff6b5a' : grad; g.fillText(n, x, y + 4);
  }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindTexture(gl.TEXTURE_2D, null); return { tex };
}
// #endregion numbers

// #region geometry
let grid = [0, 0, 1, 1], size = [1, 1];
function measure() {
  const a = cells[0], b = cells[1], c = cells[4];
  grid = [a.offsetLeft, a.offsetTop, b.offsetLeft - a.offsetLeft, c.offsetTop - a.offsetTop]; size = [a.offsetWidth, a.offsetHeight];
  for (const d of doors) { d.el.style.width = `${size[0]}px`; d.el.style.height = `${size[1]}px`; d.placed = -1; }
}
/** Give a door the hit box of what the shader draws: the same hinge, turn and perspective. */
function place(d, i) {
  if (Math.abs(d.placed - d.angle) < 0.002) return;
  const col = i % 4, row = Math.floor(i / 4), persp = new DOMMatrix(); persp.m34 = -1 / PERSP;
  const unit = geometryUnit(canvas, d.el, d.el.offsetWidth);
  const m = new DOMMatrix().scale(unit, unit).translate(grid[0] + col * grid[2], grid[1] + row * grid[3] + size[1] / 2).multiply(persp).rotateAxisAngle(0, 1, 0, -d.angle * 180 / Math.PI).translate(0, -size[1] / 2);
  canvas.updateElementGeometry(d.el, { canvasTransform: m });
  // Chromium remembers the last hit-test answer for a point. Changing an attribute makes it forget.
  d.el.toggleAttribute('data-hit'); d.placed = d.angle;
}
// #endregion geometry

// #region doors
let plainOnly = false, calm = 0, focusIndex = -1, drag = null;
function syncDoor(d) {
  if (plainOnly) return; // no doors without the effect, so everything behind them stays usable
  const open = d.angle > 0.35, lockedNow = d.num > allowed();
  if (d.cell.inert === open) d.cell.inert = !open;
  d.el.setAttribute('aria-expanded', String(d.target > 1));
  d.el.setAttribute('aria-label', lockedNow ? `Door ${d.num}, opens on ${d.num} December` : `Door ${d.num}`);
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(doors.filter((d) => d.target > 1).map((d) => d.num))); } catch { /* storage may be off */ } }
function toggle(d) {
  if (d.num > allowed()) { d.vel = 3.2; d.target = 0; say(`Door ${d.num} opens on ${d.num} December.`); }
  else { d.target = d.target > 1 ? 0 : OPEN; say(d.target ? `Door ${d.num} is open.` : `Door ${d.num} is shut.`); save(); }
  wake();
}
function say(t) { status.textContent = t; }
const wake = () => { calm = 0; scene.wake(); };
doors.forEach((d, i) => {
  d.el.addEventListener('pointerdown', (e) => { delete d.el.dataset.dragged; drag = { d, x: e.clientX, a: d.angle, moved: false }; d.el.setPointerCapture(e.pointerId); });
  d.el.addEventListener('pointermove', (e) => {
    if (!drag || drag.d !== d) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) drag.moved = true; if (!drag.moved) return;
    // Pulling the free edge to the left opens the door. A door for a later day only gives a little.
    const max = d.num > allowed() ? 0.12 : OPEN; d.angle = d.target = Math.min(max, Math.max(0, drag.a - dx / size[0] * 1.6)); d.vel = 0; wake();
  });
  d.el.addEventListener('pointerup', () => { if (drag?.d === d && drag.moved) { if (d.num > allowed()) d.target = 0; save(); d.el.dataset.dragged = '1'; } drag = null; wake(); });
  d.el.addEventListener('pointercancel', () => { drag = null; });
  d.el.addEventListener('click', () => { if (d.el.dataset.dragged) { delete d.el.dataset.dragged; return; } toggle(d); });
  d.el.addEventListener('focus', () => { focusIndex = d.el.matches(':focus-visible') ? i : -1; wake(); });
  d.el.addEventListener('blur', () => { focusIndex = -1; wake(); });
});
// #endregion doors

// #region run
const scene = pageScene(canvas, cal, {
  name: 'advent', status, onPlain() { plainOnly = true; for (const c of cells) c.inert = false; },
  setup({ sim }) { measure(); return { look: sim.program(LOOK), nums: numberSheet(sim.gl), free() { sim.gl.deleteProgram(this.look.p); sim.gl.deleteTexture(this.nums.tex); } }; },
  frame({ sim, kit, page, dt, W, H }) {
    calm += dt; let moving = false; const step = Math.min(dt, 1 / 30);
    doors.forEach((d, i) => {
      if (drag?.d !== d) { if (reduced.matches) { d.angle = d.target; d.vel = 0; } else { d.vel += (60 * (d.target - d.angle) - 9 * d.vel) * step; d.angle += d.vel * step; if (d.angle < 0) { d.angle = 0; d.vel = Math.abs(d.vel) * 0.3; } } }
      if (Math.abs(d.target - d.angle) > 0.002 || Math.abs(d.vel) > 0.01) moving = true; else if (drag?.d !== d) d.angle = d.target;
      place(d, i); syncDoor(d);
    });
    const art = { uSnow: $('snow').valueAsNumber / 100, uLights: $('lights')?.checked ? 1 : 0, uStar: starOn ? 1 : 0, uBauble: BAUBLES[$('bauble')?.value ?? 'red'] };
    sim.run(kit.look, null, {
      uPage: page, uNums: kit.nums, uSize: [W, H], uGrid: grid, uCellSize: size, uFocus: focusIndex,
      uDoor: { list: doors.map((d) => d.angle), size: 1 }, uNum: { list: doors.map((d) => d.num), size: 1 }, uLock: { list: doors.map((d) => (d.num > allowed() ? 1 : 0)), size: 1 }, ...art,
    });
    return moving || drag !== null;
  },
});
// #endregion run

// #region contents
// The small things behind the doors. Four of them change the picture on the front.
const BAUBLES = { red: [0.85, 0.08, 0.1], gold: [0.95, 0.72, 0.25], blue: [0.2, 0.45, 0.95], silver: [0.82, 0.85, 0.9] };
let starOn = false;
cal.addEventListener('input', wake); cal.addEventListener('change', wake);
$('star').addEventListener('click', () => { starOn = !starOn; $('star').textContent = starOn ? 'Take it down' : 'Put the star on'; wake(); });
let ho = 0; $('ho').addEventListener('click', () => { ho++; $('ho-count').textContent = `${ho} ho${ho === 1 ? '' : 's'}`; });
const ttt = [...cal.querySelectorAll('.ttt button')]; let turn = 'X';
ttt.forEach((b) => b.addEventListener('click', () => { if (b.textContent) return; b.textContent = turn; turn = turn === 'X' ? 'O' : 'X'; if (ttt.every((x) => x.textContent)) setTimeout(() => { for (const x of ttt) x.textContent = ''; }, 900); }));
const clock = () => { $('time').value = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }; clock(); setInterval(clock, 30000);
$('togo').value = Math.max(0, 25 - (new Date().getMonth() === 11 ? new Date().getDate() : 25)); $('togo-text').textContent = `${$('togo').value} days to go`;
let target = 1 + Math.floor(Math.random() * 10);
$('guess-go').addEventListener('click', () => { const g = $('guess').valueAsNumber; $('guess-out').value = g === target ? 'Yes!' : g < target ? 'Higher' : 'Lower'; if (g === target) target = 1 + Math.floor(Math.random() * 10); });
let bell = null;
$('ring').addEventListener('click', () => {
  bell ??= new AudioContext(); const t = bell.currentTime;
  for (const [f, v] of [[880, 0.2], [1760, 0.07], [2640, 0.04], [1320, 0.05]]) { const o = bell.createOscillator(), g = bell.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2); o.connect(g).connect(bell.destination); o.start(t); o.stop(t + 2.3); }
});
$('all').addEventListener('click', () => { const n = allowed(); doors.filter((d) => d.num <= n).sort((a, b) => a.num - b.num).forEach((d, k) => setTimeout(() => { d.target = OPEN; wake(); }, reduced.matches ? 0 : k * 90)); setTimeout(save, 2500); });
pretend.addEventListener('change', () => { for (const d of doors) if (d.num > allowed()) d.target = 0; say(pretend.checked ? 'Every door can open.' : `Doors 1 to ${allowed()} can open today.`); wake(); });
try { for (const n of JSON.parse(localStorage.getItem(KEY) ?? '[]')) { const d = doors.find((x) => x.num === n); if (d && n <= allowed()) d.angle = d.target = OPEN; } } catch { /* nothing saved */ }
doors.forEach((d) => syncDoor(d));
say(allowed() ? `Doors 1 to ${allowed()} can open today.` : 'No doors open until 1 December.');
// #endregion contents
window.__advent = { doors, get frames() { return scene.frames; }, allowed };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A drawable child that is never drawn still takes a hit box from updateElementGeometry()', expect: 'pass', why: 'Put a button in a 2D drawable canvas, draw only the element beside it, ask elementFromPoint() before and after giving the button a box with updateElementGeometry()',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div drawable style="width:240px;height:120px;background:#eee"></div><button drawable style="position:absolute;margin:0;border:0;padding:0;width:80px;height:80px">7</button>', 240, 120);
      const [bg, b] = f.cv.children; await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(bg, 0, 0, 240, 120); r(); }, { once: true }); f.cv.requestPaint(); }); await tick();
      const r = f.cv.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.left + x, r.top + y);
      const before = at(40, 40) === b;
      f.cv.updateElementGeometry(b, { canvasTransform: new DOMMatrix().translate(140, 20) }); b.toggleAttribute('data-hit'); await tick();
      const moved = at(180, 60) === b, left = at(40, 40) !== b;
      return need(!before && moved && left, `Before: ${before ? 'hit' : 'not hit'} at its own box. After: ${moved ? 'hit' : 'not hit'} at the new box, ${left ? 'not hit' : 'still hit'} at the old one.`);
    } },
  { name: 'A hit box can be turned in perspective, like a door', expect: 'pass', why: 'Give the button a box turned 60 degrees about its left edge with a perspective of 700 px, and test points the turned door covers and points it no longer covers',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<div drawable style="width:240px;height:120px;background:#eee"></div><button drawable style="position:absolute;margin:0;border:0;padding:0;width:90px;height:92px">7</button>', 240, 120);
      const [bg, b] = f.cv.children; await new Promise((r) => { f.cv.addEventListener('paint', () => { f.ctx.reset(); f.ctx.drawElementImage(bg, 0, 0, 240, 120); r(); }, { once: true }); f.cv.requestPaint(); }); await tick();
      const p = new DOMMatrix(); p.m34 = -1 / PERSP; f.cv.updateElementGeometry(b, { canvasTransform: new DOMMatrix().translate(60, 60).multiply(p).rotateAxisAngle(0, 1, 0, -60).translate(0, -46) }); b.toggleAttribute('data-hit'); await tick();
      const r = f.cv.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.left + x, r.top + y) === b;
      // The free edge is at 60 + 90 cos 60 / (1 - 90 sin 60 / 700) = 111.6 px.
      const near = at(70, 60), far = at(108, 60), past = at(118, 60), was = at(140, 60);
      return need(near && far && !past && !was, `Covered at 70 and 108 px: ${near}, ${far}. Uncovered at 118 and 140 px: ${!past}, ${!was}.`);
    } },
  { name: 'Doors open one more a day in December', expect: 'pass', why: 'Ask the page how many doors open on a few dates',
    run: async () => { const got = ['2026-11-30', '2026-12-01', '2026-12-13', '2026-12-24', '2026-12-31', '2027-01-03'].map((s) => doorsAllowed(new Date(`${s}T12:00`))); return need(got.join() === '0,1,13,24,24,24', got.join(', ') + '.'); } },
];
runTests($('tests'), supported ? tests : []);
