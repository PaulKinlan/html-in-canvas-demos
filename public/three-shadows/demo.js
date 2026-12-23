// One stone, three shadows, and each shadow is a live page. A point of the block is stone only where all
// three pages allow it, so three element pictures are the whole shape. A shader walks through it for the
// stone, for the light that gets past it and for the beams in the air.
import { banner, runTests } from '/shared/support.js';
import { ElementGL, supported } from '/lib/element-gl.js';
import { SimGL } from '/lib/sim-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('room'), pages = [...canvas.querySelectorAll('.sheet')], status = $('status'), keep = $('keep'), lamps = $('lamps'), rock = $('rock');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FAR = 1.95;                                 // how far the walls are from the middle of a block 1 wide

// #region stone
const SPACE = `
// Where a point falls on each wall. Wall 0 is on the left, 1 on the right, 2 is the floor.
vec2 wallAt(int i, vec3 p) { return i == 0 ? vec2(-p.z, -p.y) : i == 1 ? vec2(p.x, -p.y) : vec2(p.x, p.z); }
`;
// The three pages as one small texture, a channel each: 1 where the page lets stone stand, 0 where it's cut.
const MASK = `
uniform sampler2D uA, uB, uC, uOld; uniform float uKeep, uBlend;
float ink(sampler2D s) { vec2 e = vec2(0.0007); vec4 t = (texture(s, vUv + e) + texture(s, vUv - e) + texture(s, vUv + vec2(e.x, -e.y)) + texture(s, vUv + vec2(-e.x, e.y))) * 0.25; return max(t.r, max(t.g, t.b)); }
void main() { vec3 i = vec3(ink(uA), ink(uB), ink(uC)); vec3 s = mix(1.0 - i, i, uKeep); outColor = vec4(mix(texture(uOld, vUv).rgb, s, uBlend), 1); }`;
const STONE = `
uniform sampler2D uMask; uniform mat3 uTurn; uniform float uPlates, uGap;
${SPACE}
// How much stone is here: the least of the three pages, looked up along the block's own axes.
float stone(vec3 w) {
  vec3 p = w * uTurn, a = abs(p);
  if (max(a.x, max(a.y, a.z)) > 0.5) return 0.0;
  // Most of the block can go too. Every line along an axis still meets one of these slanted plates.
  float plate = p.x - p.y + p.z + 0.035 * sin(p.x * 9.0 + p.z * 4.0), b = abs(fract(plate * uPlates + 0.25) - 0.5) * 2.0;
  float left = uPlates > 0.0 ? smoothstep(uGap + 0.06, uGap - 0.06, b) : 1.0;
  return left * min(texture(uMask, wallAt(0, p) + 0.5).r, min(texture(uMask, wallAt(1, p) + 0.5).g, texture(uMask, wallAt(2, p) + 0.5).b));
}
`;
// #endregion stone

// #region shadows
// The three real shadows, a channel each. For every point of a wall, walk along the lamp's direction and
// see if any stone is in the way. Nothing here knows what the pages say.
const SHADOW = `
${STONE}
float past(vec3 from, vec3 way) { float most = 0.0; for (int k = 0; k < 64; k++) { most = max(most, stone(from + way * ((float(k) + 0.5) / 64.0 - 0.5) * 1.74)); if (most > 0.6) break; } return 1.0 - smoothstep(0.4, 0.6, most); }
void main() {
  vec2 c = (vUv - 0.5) * 1.84;
  outColor = vec4(past(vec3(0, -c.y, -c.x), vec3(1, 0, 0)), past(vec3(c.x, -c.y, 0), vec3(0, 0, 1)), past(vec3(c.x, 0, c.y), vec3(0, 1, 0)), 1);
}`;
// #endregion shadows

const VIEW = `
uniform vec2 uSize, uMiddle; uniform float uHalf, uZoom; uniform vec3 uEye, uRight, uUp, uAhead;
uniform vec3 uLamp0, uLamp1, uLamp2;
vec3 lamp(int i) { return i == 0 ? uLamp0 : i == 1 ? uLamp1 : uLamp2; }
vec3 rayAt(vec2 uv) { vec2 q = (uv * uSize - uMiddle) / uHalf; return normalize(uAhead * uZoom + uRight * q.x - uUp * q.y); }
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// The corner of the room: which of the three walls a ray meets, and how far off.
float room(vec3 ray, out int wall) {
  vec3 t = (vec3(-${FAR}) - uEye) / ray; t = mix(t, vec3(1e5), lessThan(t, vec3(0.0)));
  wall = t.x < t.y && t.x < t.z ? 0 : t.z < t.y ? 1 : 2;
  return min(t.x, min(t.y, t.z));
}
`;

// #region light
// The stone and the beams, at a reduced size. Drawn again only when something has moved or been edited.
// Once it's still, eleven more frames are each moved by part of a pixel and averaged in, which smooths the edges.
const SCENE = `
uniform sampler2D uShadow, uBefore; uniform vec2 uShift; uniform float uShare, uSeed;
${STONE}
${VIEW}
vec3 axis(int i) { return i == 0 ? vec3(1, 0, 0) : i == 1 ? vec3(0, 0, 1) : vec3(0, 1, 0); }
void main() {
  vec3 ray = rayAt(vUv + uShift); int wall; float end = room(ray, wall);
  float grain = hash(gl_FragCoord.xy + uSeed);
  vec3 o = uEye * uTurn, d = ray * uTurn, inv = 1.0 / d, lo = (-0.5 - o) * inv, hi = (0.5 - o) * inv;
  vec3 near3 = min(lo, hi), far3 = max(lo, hi);
  float t0 = max(near3.x, max(near3.y, near3.z)), t1 = min(far3.x, min(far3.y, far3.z));
  vec4 col = vec4(0);
  if (t1 > max(t0, 0.0)) {
    t0 = max(t0, 0.0) + 0.0005;
    float step = (t1 - t0) / 84.0, t = t0; bool hit = stone(uEye + ray * t0) > 0.5, skin = hit;
    if (!hit) for (int k = 1; k <= 84; k++) { t = t0 + step * float(k); if (stone(uEye + ray * t) > 0.5) { hit = true; break; } }
    if (hit) {
      if (!skin) { float a = t - step, b = t; for (int k = 0; k < 6; k++) { float m = (a + b) * 0.5; if (stone(uEye + ray * m) > 0.5) b = m; else a = m; } t = b; }
      vec3 p = uEye + ray * t, n;
      if (skin) { vec3 f = step3(near3); n = uTurn * (-sign(d) * f); }
      else { float e = 0.004; n = normalize(vec3(1e-5) + vec3(stone(p - vec3(e, 0, 0)) - stone(p + vec3(e, 0, 0)), stone(p - vec3(0, e, 0)) - stone(p + vec3(0, e, 0)), stone(p - vec3(0, 0, e)) - stone(p + vec3(0, 0, e)))); }
      vec3 q = p * uTurn; float vein = noise(q.xy * 7.0 + q.z * 5.0) * 0.6 + noise(q.zy * 23.0 + q.x * 9.0) * 0.4;
      vec3 rock = mix(vec3(0.80, 0.77, 0.74), vec3(0.93, 0.92, 0.90), vein) * (0.95 + 0.1 * noise(q.xz * 90.0 + q.y * 70.0));
      vec3 lit = vec3(0.045, 0.05, 0.075);
      for (int i = 0; i < 3; i++) {
        vec3 l = axis(i), s = p + n * 0.012; float clear = 1.0;
        for (int k = 0; k < 26; k++) { vec3 w = s + l * (float(k) + 0.3 + grain * 0.6) * 0.04; if (dot(w, l) > 0.88) break; if (stone(w) > 0.5) { clear = 0.0; break; } }
        lit += lamp(i) * clear * (max(dot(n, l), 0.0) * 0.72 + 0.15);
      }
      col = vec4(rock * lit, 1); end = t;
    }
  }
  // Light in the air: between the stone and each wall, the beam is that wall's own shadow, seen from the side.
  vec3 air = vec3(0); float start = max(0.0, length(uEye) - 3.4), step = (end - start) / 34.0;
  if (step > 0.0) for (int k = 0; k < 34; k++) {
    vec3 p = uEye + ray * (start + (float(k) + grain) * step);
    for (int i = 0; i < 3; i++) {
      float along = dot(p, axis(i)); vec2 c = wallAt(i, p);
      if (along > 0.0 || along < -${FAR} || max(abs(c.x), abs(c.y)) > 0.5) continue;
      vec3 s = texture(uShadow, c / 1.84 + 0.5).rgb;
      air += lamp(i) * (i == 0 ? s.r : i == 1 ? s.g : s.b) * smoothstep(0.0, -0.5, along);
    }
  }
  outColor = mix(texture(uBefore, vUv), vec4(min(col.rgb, vec3(2)) + air * max(step, 0.0) * 0.34, col.a), uShare);
}`.replace('vec3 axis(int i)', 'vec3 step3(vec3 t) { return t.x > t.y && t.x > t.z ? vec3(1, 0, 0) : t.y > t.z ? vec3(0, 1, 0) : vec3(0, 0, 1); }\nvec3 axis(int i)');
// The walls, at full size, so the words on them are as sharp as the page.
const LOOK = `
uniform sampler2D uScene, uShadow, uA, uB, uC; uniform float uSettled, uKeep;
${SPACE}
${VIEW}
void main() {
  int wall; vec3 ray = rayAt(vUv); float t = room(ray, wall); vec3 p = uEye + ray * t; vec2 c = wallAt(wall, p), u = c + 0.5;
  vec3 s = texture(uShadow, clamp(c / 1.84 + 0.5, 0.0, 1.0)).rgb; float open = wall == 0 ? s.r : wall == 1 ? s.g : s.b;
  if (max(abs(c.x), abs(c.y)) > 0.91) open = 1.0;
  vec4 page = wall == 0 ? texture(uA, u) : wall == 1 ? texture(uB, u) : texture(uC, u);
  float in1 = step(max(abs(c.x), abs(c.y)), 0.5), ink = max(page.r, max(page.g, page.b)) * in1;
  // With the block square to the walls the real shadow and the page agree, so the page's own picture gives the edge.
  float sharp = uKeep > 0.5 ? max(1.0 - ink, smoothstep(0.55, 0.95, open)) : mix(1.0, max(ink, smoothstep(0.55, 0.95, open)), in1);
  float light = mix(open, sharp, uSettled);
  vec3 tint = mix(vec3(1), page.rgb / max(ink, 0.02), step(0.1, ink) * uSettled * (1.0 - uKeep));
  float pool = smoothstep(1.5, 0.35, length(c)); pool *= pool;
  vec3 plaster = vec3(0.86, 0.85, 0.84) * (0.92 + 0.1 * noise(c * 9.0) + 0.06 * noise(c * 70.0));
  float corner = 1.0; for (int i = 0; i < 3; i++) if (i != wall) corner *= 1.0 - 0.45 * exp(-(( i == 0 ? p.x : i == 1 ? p.z : p.y) + ${FAR}) * 4.0);
  vec3 col = plaster * corner * (vec3(0.030, 0.034, 0.055) + lamp(wall) * light * tint * (pool * 0.98 + 0.012) + (uLamp0 + uLamp1 + uLamp2 - lamp(wall)) * 0.016);
  vec4 near = texture(uScene, vUv);
  col = col * (1.0 - near.a) + near.rgb;
  col = col * (1.0 + col * 0.10) / (1.0 + col * 0.32);
  col += (hash(gl_FragCoord.xy) - 0.5) / 190.0;
  outColor = vec4(pow(max(col, 0.0), vec3(0.82)), 1);
}`;
// #endregion light

// #region camera
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
// Where to stand: for the whole room, and a little to one side of each wall so the stone isn't in the way.
const S = Math.sin(0.6) * 2.7, C = Math.cos(0.6) * 2.7;
const VIEWS = [
  { eye: [C - FAR, 0.1, S], at: [-FAR, 0, 0], zoom: 4.35 },
  { eye: [S, 0.1, C - FAR], at: [0, 0, -FAR], zoom: 4.35 },
  { eye: [0, C - FAR, S], at: [0, -FAR, 0], zoom: 4.35 },
  { eye: [4.6, 3.5, 4.6], at: [-0.35, -0.5, -0.35], zoom: 4.6 },
];
let W = 0, H = 0, look = 3, from = VIEWS[3], cam = VIEWS[3], move = 1;
function aim() {
  const e = move < 0.5 ? 4 * move ** 3 : 1 - (2 - 2 * move) ** 3 / 2, to = VIEWS[look], m = (a, b) => a + (b - a) * e;
  cam = { eye: from.eye.map((v, i) => m(v, to.eye[i])), at: from.at.map((v, i) => m(v, to.at[i])), zoom: m(from.zoom, to.zoom) };
  const ahead = unit(add(cam.at, cam.eye, -1)), right = unit(cross(ahead, [0, 1, 0]));
  Object.assign(cam, { ahead, right, up: cross(right, ahead), half: Math.min(W, H * 0.8) / 2, mid: [W / 2, H / 2] });
}
/** A page's CSS pixels to the canvas's CSS pixels, through the wall it hangs on. */
function onWall(i, size) {
  const { eye, right: r, up: u, ahead: a, half, zoom, mid } = cam, k = half * zoom, s = 1 / size;
  const see = new DOMMatrix([r[0], u[0], a[0], 0, r[1], u[1], a[1], 0, r[2], u[2], a[2], 0, -dot(r, eye), -dot(u, eye), -dot(a, eye), 1]);
  const lens = new DOMMatrix([k, 0, 0, 0, 0, -k, 0, 0, mid[0], mid[1], 0.5, 1, 0, 0, 1, 0]);
  const hang = i === 0 ? new DOMMatrix([0, 0, -s, 0, 0, -s, 0, 0, 1, 0, 0, 0, -FAR, 0.5, 0.5, 1])
    : i === 1 ? new DOMMatrix([s, 0, 0, 0, 0, -s, 0, 0, 0, 0, 1, 0, -0.5, 0.5, -FAR, 1])
      : new DOMMatrix([s, 0, 0, 0, 0, 0, s, 0, 0, 1, 0, 0, -0.5, -FAR, -0.5, 1]);
  return lens.multiply(see).multiply(hang);
}
function place() {
  pages.forEach((page, i) => {
    const n = page.offsetWidth, m = onWall(i, n), q = geometryUnit(canvas, page, n);
    const seen = [[0, 0], [n, 0], [0, n], [n, n]].every(([x, y]) => m.transformPoint(new DOMPoint(x, y)).w > 0.05);
    canvas.updateElementGeometry(page, { canvasTransform: seen ? new DOMMatrix().scale(q, q).multiply(m) : new DOMMatrix().translate(-1e5, -1e5) });
    page.toggleAttribute('data-hit');
  });
}
function go(i) {
  if (i === look && move >= 1) return;
  from = { eye: cam.eye, at: cam.at, zoom: cam.zoom }; look = i; move = reduced.matches ? 1 : 0;
  for (const b of document.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', String(Number(b.dataset.look) === i));
  wake();
}
// #endregion camera

// #region turn
// The block turns about a tilted axis. Let go and it finds the one angle where the shadows are words.
const AXIS = unit([0.42, 1, 0.24]);
let angle = reduced.matches ? 0 : -2.5, speed = 0, held = false, begun = 0;
function turned(a) {
  const [x, y, z] = AXIS, c = Math.cos(a), s = Math.sin(a), t = 1 - c;           // columns, as GLSL wants them
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
}
function swing(dt) {
  if (held) return true;
  const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;               // a spring, in steps of real time
  for (let i = 0; i < steps; i++) { speed += (-angle * 9 - speed * 5.2) * h; angle += speed * h; }
  if (Math.abs(angle) < 0.0008 && Math.abs(speed) < 0.004) { angle = speed = 0; return false; }
  return true;
}
// #endregion turn

// #region run
let stage = null, sim = null, kit = null, key = '', visible = false, queued = false, fence = null, last = 0, carve = 0, drawnKey = '', still = 0, placed = '';
let active = 0, steps = 0, script = 0, slowest = 0, reported = false, frames = 0;
const say = (t) => { status.textContent = t; };
function plain(note) { const d = Object.assign(document.createElement('div'), { className: 'room plain-fallback' }); canvas.replaceWith(d); d.append(...pages); document.querySelector('.views').hidden = true; say(note); stage = null; }
function setup() {
  const w = canvas.width, h = canvas.height, part = w > W * 2.4 ? 0.55 : w > W * 1.4 ? 0.7 : 1;
  if (kit) { sim.free(kit.mask, kit.shadow, kit.scene); }
  kit = { ...(kit?.P ? { P: kit.P } : { P: { mask: sim.program(MASK), shadow: sim.program(SHADOW), scene: sim.program(SCENE), look: sim.program(LOOK) } }) };
  kit.mask = sim.pair(512, 512, 'rgba16f'); kit.shadow = sim.target(400, 400); kit.scene = sim.pair(Math.round(w * part), Math.round(h * part), 'rgba16f');
  kit.fresh = true; drawnKey = '';
}
// The three lamps are spread round the colour wheel, and the slider turns the wheel.
const warm = (v) => [28, 216, 338].map((h) => [0, 8, 4].map((n) => { const k = (n + (h + v * 3.6) / 30) % 12; return (0.62 - 0.38 * Math.max(-1, Math.min(k - 3, 9 - k, 1))) ** 1.25 * 1.75; }));
function paint(e) {
  if (!stage || stage.lost) return;
  const now = performance.now(), dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
  last = now;
  let edited = false;
  for (const page of pages) if (!stage.has(page) || !e.changedElements || e.changedElements.includes(page)) { page.tex = stage.upload(page); edited = true; }
  if (!stage.begin() || !canvas.clientWidth) return;
  W = canvas.clientWidth; H = canvas.clientHeight;
  sim ??= new SimGL(stage.gl);
  if (key !== `${canvas.width}x${canvas.height}`) { if (!sim.float) return plain("This GPU can't draw to a float texture, so this is the plain HTML."); key = `${canvas.width}x${canvas.height}`; setup(); }
  const { P, mask, shadow, scene } = kit, keeps = keep.checked ? 1 : 0, [uA, uB, uC] = pages.map((p) => p.tex);
  if (edited) carve = 0.9;
  if (carve > 0 || kit.fresh) {                              // the stone closes over old letters as the new ones open
    carve = Math.max(0, carve - dt);
    sim.run(P.mask, mask.write, { uA, uB, uC, uOld: mask.read, uKeep: keeps, uBlend: kit.fresh || reduced.matches || carve === 0 ? 1 : 1 - Math.exp(-dt * 7) });
    mask.swap(); kit.fresh = false; drawnKey = '';
  }
  // The first turn waits a moment, so the shadows are seen as nonsense before they become words.
  begun ||= now;
  const swinging = now - begun < 700 && angle ? true : swing(dt);
  if (move < 1) move = Math.min(1, move + dt / 1.15);
  aim();
  // The walls don't turn with the stone, so the hit boxes move only when the camera has. Each move raises a
  // paint event that names the pages again, so this isn't done on every frame.
  const spot = `${key} ${W} ${H} ${look} ${move === 1}`;
  if (spot !== placed && (move === 1 || !placed)) { placed = spot; place(); }
  const left = rock.valueAsNumber / 100, uPlates = left > 0.98 || keeps ? 0 : 2, uGap = left;       // how much of the block is left
  const uTurn = { list: turned(angle), mat: 3 }, [uLamp0, uLamp1, uLamp2] = warm(lamps.valueAsNumber);
  const view = { uSize: [W, H], uMiddle: cam.mid, uHalf: cam.half, uZoom: cam.zoom, uEye: cam.eye, uRight: cam.right, uUp: cam.up, uAhead: cam.ahead, uLamp0, uLamp1, uLamp2 };
  const nowKey = [angle, move, look, lamps.value, rock.value].join();
  const fresh = nowKey !== drawnKey;                         // nothing below is redone for a frame that looks the same
  if (fresh) { drawnKey = nowKey; still = 0; run(P.shadow, shadow, { uMask: mask.read, uTurn, uPlates, uGap }); }
  else if (still < 11) still++;
  if (fresh || still < 11) {
    const part = (k, base) => { let f = 1, v = 0; for (; k > 0; k = Math.floor(k / base)) { f /= base; v += f * (k % base); } return v; };
    const uShift = still ? [(part(still, 2) - 0.5) / scene.w, (part(still, 3) - 0.5) / scene.h] : [0, 0];
    run(P.scene, scene.write, { uMask: mask.read, uShadow: shadow, uBefore: scene.read, uShare: 1 / (still + 1), uShift, uSeed: still * 7.3, uTurn, uPlates, uGap, ...view });
    scene.swap();
  }
  const settled = Math.max(0, 1 - Math.abs(angle) / 0.03);
  run(P.look, null, { uScene: scene.read, uShadow: shadow, uA, uB, uC, uSettled: settled, uKeep: keeps, ...view });
  frames++; script += performance.now() - now;
  if (dt) { steps++; active += dt; slowest = Math.max(slowest, dt); }
  if (!reported && active > 2.5) { reported = true; const fps = steps / active; window.__gfx?.report?.('three-shadows-perf', `${fps.toFixed(0)} paints a second while it moves, ${(script / frames).toFixed(1)} ms of script each`, { w: canvas.width, h: canvas.height, fps, slowest: slowest * 1000 }); }
  if (swinging || move < 1 || carve > 0 || still < 11) { fence ??= stage.gl.fenceSync(stage.gl.SYNC_GPU_COMMANDS_COMPLETE, 0); stage.gl.flush(); wake(); } else last = 0;
}
/** SimGL has no 3 by 3 matrix, so that one uniform is set here. */
function run(program, target, uniforms) {
  const { uTurn, ...rest } = uniforms;
  if (uTurn) { const gl = stage.gl; gl.useProgram(program.p); program.turn ??= gl.getUniformLocation(program.p, 'uTurn'); gl.uniformMatrix3fv(program.turn, false, uTurn.list); }
  sim.run(program, target, rest);
}
function wake() {
  if (!visible || queued || !stage) return;
  queued = true;
  const next = () => requestAnimationFrame(() => {
    const gl = stage?.gl;
    if (!gl) return;
    if (fence && !stage.lost && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - last < 3000) { setTimeout(next, 5); return; }
    if (fence) { gl.deleteSync(fence); fence = null; }
    queued = false; canvas.requestPaint();
  });
  next();
}
if (!supported) plain('This browser has no HTML-in-canvas API for WebGL, so these are the three pages as plain HTML.');
else try {
  stage = new ElementGL(canvas, { fragment: '#version 300 es\nprecision mediump float; out vec4 outColor; void main() { outColor = vec4(0); }',
    onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); sim = kit = fence = null; key = ''; }, onRestored: () => say('') });
  canvas.addEventListener('paint', (e) => { try { paint(e); } catch (err) { plain(`The room didn't start (${err.message}). These are the plain pages.`); window.__gfx?.report?.('three-shadows-error', String(err.message), {}); } });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '40px' }).observe(canvas);
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
} catch (e) { plain(`WebGL 2 didn't start (${e.message}). These are the plain pages.`); }
// #endregion run

// #region input
for (const b of document.querySelectorAll('[data-look]')) b.addEventListener('click', () => go(Number(b.dataset.look)));
for (const page of pages) page.addEventListener('submit', (e) => e.preventDefault());
canvas.addEventListener('focusin', (e) => { const i = pages.indexOf(e.target.closest('.sheet')); if (i >= 0) go(i); });
for (const t of ['input', 'change']) canvas.addEventListener(t, wake);
// A drag anywhere but on a control turns the stone. A tap on a wall walks up to it.
let grab = null;
const control = (e) => e.target.closest?.('input, button, label, [contenteditable]');
canvas.addEventListener('pointerdown', (e) => { if (!control(e)) { grab = { x: e.clientX, a: angle, id: e.pointerId, far: 0, page: pages.indexOf(e.target.closest?.('.sheet')), t: performance.now() }; } });
canvas.addEventListener('pointermove', (e) => {
  if (grab?.id !== e.pointerId) return;
  const dx = e.clientX - grab.x, now = performance.now();
  if (!held && Math.abs(dx) > 6) { held = true; canvas.setPointerCapture(e.pointerId); }
  if (held) { const a = grab.a + dx / canvas.clientWidth * 4.2, d = Math.max(0.008, (now - grab.t) / 1000); speed = Math.max(-9, Math.min(9, (a - angle) / d)); angle = a; grab.t = now; wake(); }
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => {
  if (grab?.id !== e.pointerId) return;
  if (!held && t === 'pointerup' && grab.page >= 0) go(grab.page);
  if (held) { angle = Math.atan2(Math.sin(angle), Math.cos(angle)); if (performance.now() - grab.t > 90) speed = 0; }
  held = false; grab = null; wake();
});
// #endregion input
window.__three = { go, get angle() { return angle; }, set angle(v) { angle = v; begun = 1; held = true; wake(); }, release() { held = false; wake(); }, get look() { return look; }, get move() { return move; }, get frames() { return frames; }, onWall, pages, get still() { return still; } };

// ---------------------------------------------------------------- live checks
const FORM = '<div drawable style="margin:0;width:200px;height:200px;font:20px system-ui"><button type="button" style="all:revert;position:absolute;left:60px;top:70px;width:80px;height:50px">Press</button></div>';
const tests = [
  { name: 'White on nothing comes out as a stencil', expect: 'pass', why: 'Draw a white block and white text with no background and count the pixels that would cut stone and the ones that would leave it',
    run: async () => {
      const f = await drawn('<div drawable style="margin:0;width:200px;height:80px;color:#fff;font:900 60px/80px system-ui">Hi</div>', 200, 80), { data } = pixels(f);
      let cut = 0, left = 0; for (let i = 0; i < data.length; i += 4) { const v = Math.max(data[i], data[i + 1], data[i + 2]) * data[i + 3] / 255; if (v > 200) cut++; else if (v < 20) left++; }
      return need(cut > 300 && left > 3000, `${cut} pixels cut the stone and ${left} leave it.`);
    } },
  { name: 'A page hung on a wall in perspective takes a press where it is seen', expect: 'pass', why: 'Give an element the 4 by 4 matrix of the left wall and ask elementFromPoint() at the middle of its button and well away from it',
    run: async () => {
      const f = await drawn(FORM, 320, 300), b = f.el.querySelector('button'), was = { W, H, cam };
      f.el.style.position = 'relative'; await f.redraw(); await tick();
      const view = VIEWS[3], ahead = unit(add(view.at, view.eye, -1)), right = unit(cross(ahead, [0, 1, 0]));
      cam = { ...view, ahead, right, up: cross(right, ahead), half: 210, mid: [260, 230] };
      const m = onWall(0, 200); cam = was.cam;
      const q = geometryUnit(f.cv, f.el, 200); f.cv.updateElementGeometry(f.el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(m) }); f.el.toggleAttribute('data-x'); await tick();
      const p = m.transformPoint(new DOMPoint(100, 95)), r = f.cv.getBoundingClientRect(), x = p.x / p.w, y = p.y / p.w;
      const on = document.elementFromPoint(r.left + x, r.top + y), off = document.elementFromPoint(r.left + x, r.top + y + 45);
      return need(on === b && off !== b, `The button's middle is at ${x.toFixed(0)}, ${y.toFixed(0)}: ${on?.localName}. 45 px below: ${off?.localName}.`);
    } },
  { name: 'Only the edited page is named, so only its picture is uploaded', expect: 'pass', why: 'Three drawable elements in one canvas; change the text of the second and read changedElements',
    run: async () => {
      const f = await drawn('<p drawable style="margin:0">one</p><p drawable style="margin:0">two</p><p drawable style="margin:0">six</p>', 120, 90, (k) => [...k.cv.children].forEach((el, i) => k.ctx.drawElementImage(el, 0, i * 30, el.offsetWidth, el.offsetHeight)));
      await tick(); await tick();
      const got = await namedBy(f, () => { f.cv.children[1].firstChild.data = 'ten'; });
      return need(got?.length === 1 && got[0] === f.cv.children[1], got ? `${got.length} element named: "${got.map((x) => x.textContent).join('", "')}".` : 'No paint event named an element.');
    } },
];
runTests($('tests'), supported ? tests : []);
