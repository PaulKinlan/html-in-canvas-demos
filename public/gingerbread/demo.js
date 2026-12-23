// A gingerbread house whose words are piped on in icing. The page is a form with no backgrounds, so its picture is
// just its ink. The distance to that ink gives each letter a rounded tube of icing, letter boxes from Range give the
// order it's piped in, and the buttons are sweets stuck to the walls. Edit the sign and it's piped again.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { InkDistance } from '/lib/ink-distance.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('kitchen'), house = $('house'), status = $('status');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PER_LETTER = 0.17;

const COMMON = `
const float PI = 3.14159265;
// Whole-number hash: fract() of big numbers rounds differently on some phone GPUs and puts edges in noise.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float box(vec2 p, vec4 r, float round_) { vec2 c = r.xy + r.zw * 0.5, d = abs(p - c) - r.zw * 0.5 + round_; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round_; }
`;
// #region look
const LOOK = COMMON + `
uniform sampler2D uPage, uInk, uWhen; uniform vec2 uSize; uniform float uNow, uLights, uKnock;
uniform vec4 uWall, uDoor, uBell, uCane, uWinL, uWinR; uniform vec3 uNozzle;
const vec3 LIGHT = vec3(-0.348, -0.497, 0.795);
float roofLine(float x) { float apex = uWall.x + uWall.z * 0.5; return uWall.y - (uWall.z * 0.5 + 26.0 - abs(x - apex)) * 0.78; }
// Baked gingerbread: brown, darker at the edges where it caught the oven, with pores and a few sugar grains.
vec3 ginger(vec2 p, float edge) {
  vec3 c = mix(vec3(0.55, 0.30, 0.13), vec3(0.68, 0.40, 0.18), noise(p * 0.05) * 0.6 + noise(p * 0.2) * 0.4);
  c *= 1.0 - 0.35 * smoothstep(14.0, 0.0, edge); c *= 1.0 - 0.25 * step(0.86, noise(p * 0.9)) * noise(p * 1.7);
  c += vec3(0.25, 0.2, 0.12) * step(0.985, hash(floor(p * 0.6)));
  return c;
}
// Icing height from the distance to the ink: a tube of radius R, flat on top where a stroke is wider than the tube.
float icing(float d) { float R = 3.4, depth = clamp(0.9 - d, 0.0, R); return sqrt(max(R * R - (R - depth) * (R - depth), 0.0)); }
vec3 shadeIcing(vec3 base, vec2 away, float d, float wet) {
  float R = 3.4, depth = clamp(0.9 - d, 0.0, R), h = icing(d), slope = depth < R ? clamp((R - depth) / max(h, 0.4), 0.0, 3.0) : 0.0;
  vec3 n = normalize(vec3(away * slope, 1.0)); float lit = max(dot(n, LIGHT), 0.0) / 0.795; vec3 r = reflect(-LIGHT, n);
  vec3 c = base * (0.55 + 0.5 * lit) + vec3(1.0) * pow(max(r.z, 0.0), mix(28.0, 60.0, wet)) * mix(0.55, 0.95, wet);
  return c * (0.9 + 0.1 * smoothstep(0.0, R, h));
}
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; vec4 pg = texture(uPage, vUv);
  // The kitchen: a cream wall, a wooden worktop, flour on it.
  float counter = uWall.y + uWall.w + 6.0; vec3 c = mix(vec3(0.93, 0.88, 0.78), vec3(0.80, 0.72, 0.60), vUv.y) * (0.95 + 0.05 * noise(p * vec2(0.02, 0.4)));
  if (p.y > counter) { c = mix(vec3(0.45, 0.28, 0.16), vec3(0.58, 0.38, 0.22), noise(vec2(p.x * 0.01, p.y * 0.2) + noise(p * 0.02) * 2.0)); c = mix(c, vec3(0.96, 0.95, 0.92), 0.85 * smoothstep(0.55, 0.85, noise(p * 0.04)) * smoothstep(counter + 90.0, counter, p.y)); }
  // The house's shadow on the wall and the worktop.
  float body = max(box(p - vec2(-10.0, -8.0), uWall, 4.0), 0.0); c *= 1.0 - 0.35 * smoothstep(40.0, 0.0, body) * step(p.y, counter + 40.0);
  // Walls and roof.
  bool wall = box(p, uWall, 3.0) < 0.0, roof = p.y < uWall.y + 8.0 && p.y > roofLine(p.x) && p.x > uWall.x - 26.0 && p.x < uWall.x + uWall.z + 26.0;
  vec2 chim = p - vec2(uWall.x + uWall.z * 0.74, 0.0); bool chimney = abs(chim.x) < 18.0 && p.y > roofLine(uWall.x + uWall.z * 0.74) - 60.0 && p.y < roofLine(p.x) + 6.0;
  if (chimney) { c = ginger(p, min(18.0 - abs(chim.x), 9.0)); vec2 b = vec2(p.x / 12.0 + 0.5 * floor(p.y / 7.0), p.y / 7.0); c = mix(c, vec3(0.97, 0.95, 0.92), smoothstep(0.12, 0.0, min(fract(b.x), fract(b.y))) * 0.85); }
  if (roof) {
    float edge = p.y - roofLine(p.x); c = ginger(p, edge);
    // Rows of piped scallops for tiles.
    vec2 tile = vec2(p.x / 22.0 + 0.5 * floor(edge / 16.0), edge / 16.0); vec2 o = (fract(tile) - vec2(0.5, 0.0)) * vec2(22.0, 16.0); float ring = abs(length(o) - 10.0);
    if (o.y > 0.0) c = mix(c, shadeIcing(vec3(0.97, 0.96, 0.94), normalize(o + 0.001) * sign(length(o) - 10.0), ring - 1.8, 0.0), smoothstep(2.4, 1.2, ring));
    // Snow on the ridge, dripping down.
    float drip = 10.0 + 14.0 * pow(noise(vec2(p.x * 0.09, 2.0)), 3.0) * 2.5; if (edge < drip) c = shadeIcing(vec3(0.98), vec2(0.0, -1.0), edge - drip, 0.2);
  }
  if (wall) {
    vec2 q = p - uWall.xy; c = ginger(p, min(min(q.x, uWall.z - q.x), min(q.y, uWall.w - q.y)));
    // Windows of boiled sugar, lit from inside.
    for (int i = 0; i < 2; i++) { vec4 w = i == 0 ? uWinL : uWinR; float d = box(p, w, 6.0); if (d < 0.0) { vec2 u = (p - w.xy) / w.zw; vec3 glass = mix(vec3(0.95, 0.55, 0.12), vec3(1.0, 0.82, 0.35), u.y) * (uLights > 0.5 ? 1.05 : 0.35); glass += vec3(1.0, 0.9, 0.7) * 0.25 * smoothstep(0.2, 0.0, abs(u.x - u.y * 0.4 - 0.25)); c = glass; } float frame = abs(d) - 2.6; if (frame < 0.0) c = shadeIcing(vec3(0.98, 0.97, 0.95), normalize(vec2(1.0, 1.0)) * sign(d), frame, 0.0); if (uLights > 0.5 && d > 0.0) c += vec3(1.0, 0.7, 0.3) * 0.12 * exp(-d / 18.0); }
    // The door is chocolate.
    vec2 shake = vec2(sin(uKnock * 60.0) * 2.0 * exp(-uKnock * 8.0), 0.0); float dd = box(p - shake, uDoor + vec4(0, -8, 0, 8), 14.0) ;
    if (dd < 0.0 && p.y > uDoor.y - 8.0) { vec2 u = p - shake - uDoor.xy; c = vec3(0.24, 0.12, 0.06) * (0.85 + 0.25 * smoothstep(0.0, uDoor.z, uDoor.z - u.x)); float panel = min(box(u, vec4(10, 14, uDoor.z - 20.0, uDoor.w * 0.4), 4.0), box(u, vec4(10, uDoor.w * 0.55, uDoor.z - 20.0, uDoor.w * 0.38), 4.0)); c *= 1.0 + 0.25 * smoothstep(1.5, 0.0, abs(panel)) - 0.15 * step(panel, 0.0); }
  }
  // The sweets: a peppermint for the bell, a candy cane for the last button. First their shadows.
  vec2 ps = p - vec2(2.0, 3.5); float shade = min(length(ps - uBell.xy - uBell.zw * 0.5) - uBell.z * 0.5, box(ps, uCane, uCane.w * 0.5)); c *= 1.0 - 0.35 * smoothstep(3.0, -1.0, shade);
  float bd = length(p - uBell.xy - uBell.zw * 0.5) - uBell.z * 0.5;
  if (bd < 0.0) { vec2 o = p - uBell.xy - uBell.zw * 0.5; float a = atan(o.y, o.x) + length(o) * 0.08; vec3 mint = mix(vec3(0.95, 0.1, 0.12), vec3(0.98), step(0.5, fract(a / PI * 4.0))); float z = sqrt(max(1.0 - pow(length(o) / (uBell.z * 0.5), 2.0), 0.0)); vec3 n = normalize(vec3(o / (uBell.z * 0.5), z + 0.2)); c = mint * (0.5 + 0.55 * max(dot(n, LIGHT), 0.0)) + pow(max(reflect(-LIGHT, n).z, 0.0), 40.0); }
  float cd = box(p, uCane, uCane.w * 0.5);
  if (cd < 0.0) { float v = (p.y - uCane.y) / uCane.w * 2.0 - 1.0; vec3 stripe = mix(vec3(0.95, 0.1, 0.12), vec3(0.98, 0.97, 0.95), step(0.5, fract((p.x + p.y * 0.9) / 22.0))); vec3 n = normalize(vec3(0.0, v, sqrt(max(1.0 - v * v, 0.0)))); c = stripe * (0.45 + 0.6 * max(dot(n, LIGHT), 0.0)) + pow(max(reflect(-LIGHT, n).z, 0.0), 30.0) * 0.8; }
  // The words, piped. The map says how far each point is from the ink; uWhen says when the bag reaches it.
  vec4 ink = texture(uInk, vUv); vec4 when = texture(uWhen, vUv); float at = (when.r * 255.0 * 256.0 + when.g * 255.0) / 1000.0, ago = uNow - at;
  bool piped = at <= 0.0 || ago >= 0.0;
  vec2 sp = p - vec2(1.6, 2.4); float sd = texture(uInk, sp * f).x; vec4 sw = texture(uWhen, sp * f); float sat = (sw.r * 255.0 * 256.0 + sw.g * 255.0) / 1000.0;
  if (sd < 0.6 && (sat <= 0.0 || uNow >= sat)) c *= 0.68;
  if (ink.x < 0.9) {
    vec3 tint = pg.a > 0.05 ? pg.rgb / pg.a : vec3(1.0); tint = mix(vec3(1.0), tint, 0.85);
    if (piped) { float wet = at > 0.0 ? smoothstep(1.2, 0.0, ago) : 0.0; c = shadeIcing(tint * (0.93 + 0.07 * noise(p * 0.7)), ink.yz, ink.x - 0.25 * wet, wet); }
    else if (ink.x < 0.0) c *= 0.86; // the outline scored with a cocktail stick, waiting for the icing
  }
  // The piping bag, while it's piping.
  if (uNozzle.z > 0.5) {
    vec2 q = p - uNozzle.xy; vec2 axis = normalize(vec2(0.55, -1.0)); float along = dot(q, axis), across = dot(q, vec2(-axis.y, axis.x)); float wdt = 2.5 + along * 0.32;
    if (along > 0.0 && along < 92.0 && abs(across) < wdt) { float k = abs(across) / wdt; vec3 bag = mix(vec3(0.97, 0.96, 0.95), vec3(0.78, 0.8, 0.86), k * k); bag += vec3(0.4) * smoothstep(0.25, 0.0, abs(k - 0.35 + 0.1 * sin(along * 0.2))); if (along < 12.0) bag = vec3(0.75, 0.76, 0.8) * (1.0 - 0.3 * k); c = mix(c, bag, 0.92); }
    if (along > 92.0 && along < 104.0 && abs(across) < 9.0 - (along - 92.0) * 0.5) c = vec3(0.86, 0.86, 0.9);
  }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
// #endregion look

// #region order
// Where each letter is, from a Range around it, and when the bag gets there. Inside a letter the icing goes round
// clockwise from the top, so an O is drawn as a ring and an l from the top down.
let clock = 0, epoch = 0, plan = [], when = null, whenTex = null, whenDirty = true, W = 0, H = 0;
function lettersOf(el) {
  const out = [], o = house.getBoundingClientRect(), walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) for (let i = 0; i < n.data.length; i++) {
    if (!n.data[i].trim()) continue; range.setStart(n, i); range.setEnd(n, i + 1); const r = range.getBoundingClientRect();
    if (r.width && r.height) out.push([r.left - o.left - 2, r.top - o.top, r.width + 4, r.height]);
  }
  return out;
}
/** A Range can't reach inside a text box, so its text is piped left to right as one. */
function boxOf(el) { const o = house.getBoundingClientRect(), r = el.getBoundingClientRect(); return [[r.left - o.left, r.top - o.top, r.width, r.height, 'sweep']]; }
function pipe(els, start = clock + 0.2) {
  if (!when) return;
  if (reduced.matches) { when.fill(0); plan = []; whenDirty = true; wake(); return; } // no piping, just the icing
  if (clock - epoch > 50) { epoch = clock; when.fill(0); plan = plan.filter((p) => p.start + p.dur > clock); }
  let t = start;
  for (const el of els) {
    const boxes = el.matches('textarea') ? boxOf(el) : lettersOf(el);
    for (const [x, y, w, h, sweep] of boxes) {
      const dur = sweep ? Math.max(0.6, w / 90) : PER_LETTER, s = t; plan.push({ x, y, w, h, start: s, dur, sweep: !!sweep }); t += dur;
      for (let py = Math.max(0, Math.floor(y)); py < Math.min(H, y + h); py++) for (let px = Math.max(0, Math.floor(x)); px < Math.min(W, x + w); px++) {
        const frac = sweep ? (px - x) / w : ((Math.atan2(py - (y + h / 2), px - (x + w / 2)) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
        const ms = Math.max(1, Math.round((s + frac * dur - epoch) * 1000)), k = (py * W + px) * 4; when[k] = ms >> 8; when[k + 1] = ms & 255;
      }
    }
  }
  whenDirty = true; plan = plan.filter((p) => p.start + p.dur > clock - 1); wake();
}
const pipedParts = () => [...house.querySelectorAll('[data-pipe]')];
// #endregion order

// #region run
const rectOf = (id) => { const el = $(id), o = house.getBoundingClientRect(), r = el.getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height]; };
let knocked = -9;
const scene = pageScene(canvas, house, {
  name: 'gingerbread', status,
  setup({ sim, W: w, H: h }) {
    W = Math.round(w); H = Math.round(h); when = new Uint8Array(W * H * 4); epoch = clock;
    const gl = sim.gl; whenTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, whenTex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindTexture(gl.TEXTURE_2D, null);
    const k = { look: sim.program(LOOK), ink: new InkDistance(sim, w, h, 1.5, 1), free() { this.ink.free(); gl.deleteProgram(this.look.p); gl.deleteTexture(whenTex); } };
    queueMicrotask(() => pipe(pipedParts(), clock + 0.4)); return k;
  },
  frame({ sim, kit, page, changed, dt, W: w, H: h }) {
    clock += reduced.matches ? 0 : dt; const gl = sim.gl;
    if (changed) kit.ink.update(page);
    if (whenDirty) { gl.bindTexture(gl.TEXTURE_2D, whenTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, when); gl.bindTexture(gl.TEXTURE_2D, null); whenDirty = false; }
    const now = plan.find((p) => clock >= p.start && clock < p.start + p.dur), nozzle = [0, 0, 0];
    if (now && !reduced.matches) { const fr = (clock - now.start) / now.dur; if (now.sweep) { nozzle[0] = now.x + fr * now.w; nozzle[1] = now.y + now.h * 0.5; } else { const a = -Math.PI / 2 + fr * Math.PI * 2; nozzle[0] = now.x + now.w / 2 + Math.cos(a) * now.w * 0.32; nozzle[1] = now.y + now.h / 2 + Math.sin(a) * now.h * 0.3; } nozzle[2] = 1; }
    sim.run(kit.look, null, {
      uPage: page, uInk: kit.ink.map, uWhen: { tex: whenTex }, uSize: [w, h], uNow: clock - epoch, uLights: $('lights').checked ? 1 : 0, uKnock: clock - knocked,
      uWall: rectOf('walls'), uDoor: rectOf('knock'), uBell: rectOf('ring'), uCane: rectOf('again'), uWinL: rectOf('win-l'), uWinR: rectOf('win-r'), uNozzle: nozzle,
    });
    return !reduced.matches && (plan.some((p) => p.start + p.dur + 1.2 > clock) || clock - knocked < 1);
  },
});
const wake = () => scene.wake();
// #endregion run

// #region hand
// Typing in the sign or the window waits until you stop, then that part is piped again.
const later = new Map(), sign = house.querySelector('.sign'), who = $('who');
/** Set the words in smaller letters until they fit the wall or the window. */
function fit(el, big, small) { let size = big; el.style.fontSize = el.style.overflowWrap = ''; const over = () => el.scrollWidth > el.clientWidth || (el === who && el.offsetHeight > 84); while (over() && size > small) el.style.fontSize = `${--size}px`; if (over()) el.style.overflowWrap = 'anywhere'; }
const fitAll = () => { fit(sign, 34, 14); fit(who, 20, 12); };
// The sign is one line of up to 32 letters. Enter finishes it, and a pasted line break becomes a space.
house.addEventListener('beforeinput', (e) => {
  if (e.target !== sign && e.target !== who) return; if (/^insert(LineBreak|Paragraph)$/.test(e.inputType)) { e.preventDefault(); e.target.blur(); return; }
  if (e.target === sign && !e.isComposing && e.inputType.startsWith('insert') && getSelection().isCollapsed && sign.textContent.length + (e.data ?? e.dataTransfer?.getData('text/plain') ?? '').length > 32) e.preventDefault();
});
house.addEventListener('input', (e) => { if (e.target === who && /\n/.test(who.value)) who.value = who.value.replace(/\s*\n\s*/g, ' '); if (e.target === sign && !e.isComposing && (sign.childElementCount || /\n/.test(sign.textContent) || sign.textContent.length > 32)) { sign.textContent = sign.innerText.replace(/\s*\n\s*/g, ' ').trim().slice(0, 32); getSelection().selectAllChildren(sign); getSelection().collapseToEnd(); } if (e.target === sign || e.target === who) fitAll(); });
new ResizeObserver(fitAll).observe(house);
house.addEventListener('input', (e) => { const part = e.target.closest('[data-pipe]'); if (!part) return wake(); clearTimeout(later.get(part)); later.set(part, setTimeout(() => pipe([part]), 600)); wake(); });
house.addEventListener('change', wake);
let audio = null;
const sound = (fn) => { try { audio ??= new AudioContext(); fn(audio, audio.currentTime); } catch (err) { window.__gfx?.report?.('gingerbread-audio', String(err.message), {}); } };
$('knock').addEventListener('click', () => { knocked = clock; wake(); sound((a, t) => { for (const d of [0, 0.18]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(150, t + d); o.frequency.exponentialRampToValueAtTime(60, t + d + 0.1); g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.6, t + d + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + 0.2); } }); status.textContent = 'Knock knock.'; });
$('ring').addEventListener('click', () => sound((a, t) => { for (const [f, v] of [[1318, 0.15], [2637, 0.05], [1976, 0.04]]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 1.7); } }));
$('again').addEventListener('click', () => { when?.fill(0); epoch = clock; plan = []; pipe(pipedParts()); });
house.addEventListener('submit', (e) => e.preventDefault());
// #endregion hand
window.__ginger = { get plan() { return plan; }, get clock() { return clock; }, get frames() { return scene.frames; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A Range gives a box for every letter of an element in a drawable canvas', expect: 'pass', why: 'Draw a heading, put a Range round each letter and count the boxes that have a size and sit inside the heading',
    run: async () => {
      const f = await drawn('<h2 drawable style="all:revert;margin:0;width:260px;font:800 32px system-ui">Paul\'s House</h2>', 260, 60); const o = f.el.getBoundingClientRect(), n = f.el.firstChild, r = document.createRange(); let good = 0, want = 0;
      for (let i = 0; i < n.data.length; i++) { if (!n.data[i].trim()) continue; want++; r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(); if (b.width > 0 && b.left >= o.left - 1 && b.right <= o.right + 1) good++; }
      return need(good === want && want === 11, `${good} of ${want} letters have a box.`);
    } },
  { name: 'Placeholder text is in an input\'s picture', expect: 'pass', why: 'Draw an empty input with a placeholder and no background or border, and count the pixels with ink in them. The icing on the window comes from these',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:200px;height:50px"><input placeholder="Who\'s in?" style="all:revert;width:180px;border:0;background:none;font:800 22px system-ui;color:#000"></div>', 200, 50); let n = 0; const { data } = pixels(f); for (let i = 3; i < data.length; i += 4) if (data[i] > 128) n++; return need(n > 150, `${n} pixels of ink.`); } },
  { name: 'Typing in an input raises a paint event that names the form', expect: 'pass', why: 'Change the value of an input inside a drawable element and read changedElements. That is when the distance to the ink is worked out again',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:200px;height:50px"><input value="Gran" style="all:revert;width:180px;font:800 22px system-ui"></div>', 200, 50); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.value = 'Grandad'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the drawable one.` : 'No paint event named it.'); } },
];
runTests($('tests'), supported ? tests : []);
