// December as a <table>, drawn as a house at night. Every cell is a window with two shutters, and a heading opens its whole column.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('house'), page = $('page'), table = $('december'), days = [...table.querySelectorAll('tbody button')], heads = [...table.querySelectorAll('thead button')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const COLS = 7, ROWS = 5, REST = 16;      // the calendar, and how many seconds the snow falls for

// #region month
/** Where a day goes in the table, if the month starts on the column `first`. */
export const cellOf = (day, first) => { const i = day - 1 + first; return { col: i % COLS, row: Math.floor(i / COLS) }; };
const FIRST = 1;      // 1 December 2026 is a Tuesday
const isOpen = (b) => b.getAttribute('aria-expanded') === 'true';
/** Pressing a heading opens the column, unless it's all open already. Then it shuts it. */
export const turnTo = (states) => !states.every(Boolean);
const doors = Array.from({ length: COLS * ROWS }, () => ({ a: 0, v: 0, wait: 0, to: 0 }));
function set(b, open, wait = 0) { b.setAttribute('aria-expanded', open); const day = +b.dataset.day, { col, row } = cellOf(day, FIRST), d = doors[row * COLS + col]; d.to = open ? 1 : 0; d.wait = reduced.matches ? 0 : wait; }
const tell = (text) => { $('news').textContent = text; wake(); };
function count() { const n = days.filter(isOpen).length; $('all').textContent = n === days.length ? 'Shut them all' : 'Open them all'; for (const [c, h] of heads.entries()) { const l = column(c); h.setAttribute('aria-pressed', l.every(isOpen)); } }
const column = (c) => days.filter((b) => cellOf(+b.dataset.day, FIRST).col === c);
table.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.day) { set(b, !isOpen(b)); tell(isOpen(b) ? `${b.dataset.day}: ${b.title}` : `${b.dataset.day}: shut`); }
  else { const c = heads.indexOf(b), l = column(c), open = turnTo(l.map(isOpen)); l.forEach((x, i) => set(x, open, i * 0.11)); tell(`${b.dataset.name}s: ${open ? 'open' : 'shut'}`); }
  count();
});
$('all').addEventListener('click', () => { const open = turnTo(days.map(isOpen)); for (const b of days) { const { col, row } = cellOf(+b.dataset.day, FIRST); set(b, open, Math.hypot(col - 3, (4 - row) * 1.3) * 0.09); } tell(open ? 'Merry Christmas' : 'Lights out'); count(); });
// The arrow keys go round the calendar like they would in a spreadsheet.
table.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], i = days.indexOf(document.activeElement); if (!by || i < 0) return; e.preventDefault(); days[i + by]?.focus({ preventScroll: true }); });
// #endregion month

// #region shutter
/** How far along a shutter you are, from its hinge, when it looks like you're x from the hinge and it's open by an angle a. Under 0 is off it. */
export function along(x, a, far) { const s = Math.sin(a), c = Math.cos(a), k = c + x * s / far; return x * k > 0 || x === 0 ? x / k : -1; }
// #endregion shutter

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region house
const HOUSE = COMMON + `
uniform sampler2D uPage; uniform vec2 uSize; uniform vec4 uGrid; uniform float uDoor[${COLS * ROWS}], uLit;
const int COLS = ${COLS}, ROWS = ${ROWS}; const float FAR = 150.0;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float door(ivec2 c) { return c.x < 0 || c.y < 0 || c.x >= COLS || c.y >= ROWS ? 0.0 : uDoor[c.y * COLS + c.x]; }
bool day(ivec2 c) { int i = c.y * COLS + c.x - ${FIRST}; return c.x >= 0 && c.y >= 0 && c.x < COLS && c.y < ROWS && i >= 0 && i < 31; }
vec4 ink(vec2 p) { return texture(uPage, p / uSize); }
vec3 paint(float k) { return k < 0.25 ? vec3(0.62, 0.10, 0.10) : k < 0.5 ? vec3(0.10, 0.34, 0.24) : k < 0.75 ? vec3(0.13, 0.27, 0.45) : vec3(0.72, 0.46, 0.12); }
const vec3 WARM = vec3(1.0, 0.66, 0.28);
void main() {
  vec2 p = vUv * uSize, cell = uGrid.zw, o = uGrid.xy; float W = uSize.x, foot = o.y + cell.y * float(ROWS) + 10.0, eave = o.y - 54.0; vec3 c = mix(vec3(0.015, 0.03, 0.09), vec3(0.09, 0.13, 0.27), p.y / 150.0);
  // The sky, with a moon behind the chimney.
  vec2 st = p / 13.0, si = floor(st); float star = hash(si + 40.0); if (star > 0.86) { vec2 at = vec2(hash(si + 7.0), hash(si + 19.0)) * 0.7 + 0.15; c += vec3(0.9, 0.95, 1.0) * exp(-dot(st - si - at, st - si - at) * 420.0) * (0.35 + 0.65 * star); } vec2 mo = p - vec2(W * 0.80, 34.0); float ml = length(mo); c = mix(c, vec3(0.93, 0.90, 0.80) * (0.66 + 0.34 * (0.65 * noise(mo * 0.13 + 3.7) + 0.35 * noise(mo * 0.4))), smoothstep(17.0, 16.0, ml)); c += vec3(0.35, 0.42, 0.60) * exp(-max(ml - 16.0, 0.0) / 22.0) * 0.45;
  // The chimney, the roof with snow on it, and icicles off the edge.
  float roof = eave - 62.0 + abs(p.x - W * 0.5) * 62.0 / (W * 0.5 + 6.0); vec2 ch = p - vec2(W * 0.24, eave - 48.0); float chim = box(ch, vec2(15.0, 30.0), 1.0); if (chim < 0.5 && p.y < roof + 8.0) { vec2 b = vec2(p.x / 9.0 + 0.5 * mod(floor(p.y / 5.0), 2.0), p.y / 5.0); c = vec3(0.30, 0.13, 0.11) * (0.8 + 0.4 * hash(floor(b))) * (0.7 + 0.3 * step(0.12, fract(b.x)) * step(0.2, fract(b.y))); c = mix(c, vec3(0.82, 0.88, 1.0), smoothstep(-22.0, -24.0, ch.y + 2.0 * sin(ch.x * 0.3))); }
  if (p.y > roof) { float lump = noise(vec2(p.x * 0.05, 2.0)) * 5.0, deep = p.y - roof; vec3 snow = mix(vec3(0.50, 0.60, 0.86), vec3(0.88, 0.93, 1.0), smoothstep(22.0, 0.0, deep + lump)) * (0.94 + 0.08 * noise(p * 0.6)); c = snow; }
  float ice = eave + 5.0 + 3.0 * noise(vec2(p.x * 0.08, 5.0)); float hang = ice + 15.0 * hash(vec2(floor(p.x / 7.0), 3.0)) * max(0.0, 1.0 - abs(fract(p.x / 7.0) - 0.5) * 3.2);
  if (p.y > hang && p.y < foot) {
    // The wall's brick, and it takes light from the windows that are open.
    vec2 b = vec2(p.x / 16.0 + 0.5 * mod(floor(p.y / 7.0), 2.0), p.y / 7.0), f = fract(b); float mortar = smoothstep(0.03, 0.09, f.x) * smoothstep(0.97, 0.91, f.x) * smoothstep(0.08, 0.2, f.y) * smoothstep(0.96, 0.84, f.y); vec3 brick = mix(vec3(0.42, 0.17, 0.13), vec3(0.58, 0.26, 0.18), hash(floor(b))) * (0.82 + 0.3 * noise(p * 0.8)); brick = mix(vec3(0.30, 0.25, 0.25), brick, mortar); vec2 g = (p - o) / cell; ivec2 at = ivec2(floor(g)); float glow = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 k = at + ivec2(x, y); float a = door(k); if (a <= 0.0) continue; vec2 d = p - (o + (vec2(k) + 0.5) * cell); float off = max(box(d, vec2(cell.x * 0.29, cell.y * 0.36), 2.0), 0.0); glow += a * exp(-off / 13.0); }
    c = brick * (vec3(0.52, 0.58, 0.86) * (0.72 + 0.28 * smoothstep(foot, eave, p.y)) + WARM * glow * 1.15); c *= 1.0 - 0.55 * exp(-(p.y - ice) / 9.0);
    // The headings are painted on a board that runs along the top of the wall.
    float board = box(p - vec2(W * 0.5, o.y - 17.0), vec2(W * 0.5 - 6.0, 15.0), 4.0); if (board < 6.0) { c *= 1.0 - 0.4 * exp(-max(board, 0.0) / 3.0); vec3 wood = vec3(0.20, 0.27, 0.24) * (0.8 + 0.4 * noise(vec2(p.x * 0.06, p.y * 1.1))); wood += vec3(0.10) * smoothstep(-1.8, 0.0, board) * step(p.y, o.y - 17.0); c = mix(c, wood, smoothstep(0.6, -0.6, board)); vec4 t = ink(p); if (board < 0.0) c = c * (1.0 - t.a) + t.rgb; }
    // Now the windows. The shutters can hang over the cell next door, so look at three cells.
    for (int side = 0; side < 3; side++) { ivec2 k = at + ivec2(side == 0 ? 0 : side == 1 ? -1 : 1, 0); if (!day(k)) continue; vec2 mid = o + (vec2(k) + 0.5) * cell, d = p - mid - vec2(0, 1), half_ = vec2(cell.x * 0.29, cell.y * 0.36); float a = door(k), id = float(k.y * COLS + k.x), pane = box(d, half_, 1.5);
      if (side == 0) {
        float frame = box(d, half_ + 3.0, 2.0); if (frame < 5.0) c *= 1.0 - 0.45 * exp(-max(frame, 0.0) / 2.5); c = mix(c, vec3(0.86, 0.84, 0.78) * (vec3(0.45, 0.52, 0.72) + WARM * a * 0.6), smoothstep(0.6, -0.6, frame));
        // A little room, in one point perspective, with whatever's in the cell standing in it.
        if (pane < 0.6) { vec2 q = d / half_; float z = max(abs(q.x), abs(q.y)), back = 0.68; vec3 tone = 0.55 + 0.45 * cos(6.283 * (hash(vec2(id, 9.0)) + vec3(0.0, 0.33, 0.67))); vec3 wall = mix(vec3(1.0, 0.78, 0.48), tone, 0.38), r; if (z < back) { r = wall * (1.0 - 0.10 * step(0.5, fract(d.x / 5.0))); r *= 1.15 - 0.4 * length(q - vec2(0, -0.35)); } else r = (abs(q.y) > abs(q.x) ? (q.y > 0.0 ? vec3(0.62, 0.38, 0.20) : wall * 1.15) : wall * 0.72) * (1.1 - 0.35 * smoothstep(back, 1.0, z));
          vec2 u = d - vec2(0, half_.y * 0.16); float big = min(half_.x * 1.62, 34.0); r *= 1.0 - 0.35 * exp(-dot((d - vec2(0, half_.y * 0.62)) / vec2(half_.x * 0.6, 3.5), (d - vec2(0, half_.y * 0.62)) / vec2(half_.x * 0.6, 3.5))); vec2 t = u / big; if (max(abs(t.x), abs(t.y)) < 0.5) { vec4 e = ink(o + vec2(k) * cell + vec2(cell.x * 0.5, cell.y * 0.72) + t * 34.0); r = r * (1.0 - e.a) + e.rgb; } r *= 0.10 + 1.12 * a; r *= 0.75 + 0.25 * smoothstep(0.0, 0.25, 1.0 - z); c = mix(c, r, smoothstep(0.6, -0.6, pane)); }
        float sill = box(d - vec2(0, half_.y + 5.0), vec2(half_.x + 6.0, 2.6), 1.0); c = mix(c, vec3(0.80, 0.86, 1.0) * (0.72 + 0.28 * a) + WARM * 0.15 * a, smoothstep(0.7, -0.7, sill + 1.2 * noise(vec2(p.x * 0.25, id)) - 1.2)); }
      // Two shutters on hinges. The day's painted across the pair of them, so it splits down the middle.
      float turn = a * 2.32, cs = cos(turn), sn = sin(turn), hw = half_.x; for (int s = 0; s < 2; s++) { float sg = s == 0 ? 1.0 : -1.0, x = (d.x + sg * hw) * sg, den = cs + x * sn / FAR; float w = abs(den) < 1e-3 ? -1.0 : x / den; if (w < 0.0 || w > hw) { if (a > 0.05 && w > -1.0) { float sh = x * -1.0; } continue; } float grow = 1.0 / (1.0 - w * sn / FAR), y = d.y / grow; float e = abs(y) - half_.y; if (e > 0.5) continue; bool inside = cs < 0.0;
        vec2 m = vec2(-sg * hw + sg * w, y); vec3 wood = paint(hash(vec2(id, 31.0))) * (0.88 + 0.24 * noise(vec2(m.x * 0.9, m.y * 0.07 + id))); float rim = min(min(w, hw - w), half_.y - abs(y)), slat = abs(fract(y / 4.6) - 0.5); if (rim > 3.0) wood *= 0.72 + 0.7 * slat; else wood *= 1.12; wood *= 1.0 - 0.6 * smoothstep(0.9, 0.0, hw - w);
        if (!inside) { vec4 t = ink(mid + vec2(m.x, m.y * 0.92 - cell.y * 0.22)); if (abs(m.y) < cell.y * 0.27) wood = wood * (1.0 - t.a) + t.rgb * (0.92 + 0.16 * slat); } vec3 n = vec3(-sg * sn, 0.0, abs(cs)); float light = 0.62 + 0.38 * abs(cs) + 0.12 * n.x; vec3 lit = vec3(0.62, 0.70, 0.98) * light + WARM * a * (inside ? 0.30 : 0.9 * sn); c = mix(c, wood * lit * 1.15, smoothstep(0.5, -0.5, e)); } }
  }
  // Fairy lights hang from the edge of the roof.
  float span = W / 5.0, fx = fract(p.x / span) - 0.5, wire = eave + 15.0 - 36.0 * fx * fx; c = mix(c, vec3(0.03, 0.08, 0.05), smoothstep(1.1, 0.3, abs(p.y - wire)));
  // Snow on the ground, and the light that falls out on it.
  float bank = foot - 9.0 + 5.0 * noise(vec2(p.x * 0.028, 1.0)) + 1.5 * noise(vec2(p.x * 0.11, 4.0)); if (p.y > bank) { float deep = p.y - bank; vec3 snow = mix(vec3(0.62, 0.72, 0.98), vec3(0.22, 0.29, 0.52), smoothstep(0.0, 75.0, deep)); snow += WARM * uLit * 0.55 * exp(-deep / 34.0) * (0.7 + 0.3 * noise(vec2(p.x * 0.03, deep * 0.03))); float spark = hash(floor(p * 1.1)); snow += 0.5 * step(0.994, spark); c = snow * (0.95 + 0.08 * noise(p * 0.5)); vec4 t = ink(p); c = c * (1.0 - t.a) + t.rgb; }
  outColor = vec4(c, 1);
}`;
// What moves all the time is drawn over the top of a picture of the house.
const SNOW = COMMON + `
uniform sampler2D uHouse; uniform vec2 uSize; uniform float uTime, uEave; uniform vec4 uFocus;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = vUv * uSize; float eave = uEave, span = uSize.x / 5.0; vec3 c = texture(uHouse, vUv).rgb;
  if (abs(p.y - eave) < 40.0) { float bulb = floor(p.x / 13.7), bx = (bulb + 0.5) * 13.7, bf = fract(bx / span) - 0.5; vec2 bp = p - vec2(bx, eave + 19.0 - 36.0 * bf * bf); vec3 hue = 0.55 + 0.45 * cos(6.283 * (bulb * 0.27 + vec3(0.0, 0.33, 0.67))); float on = 0.80 + 0.20 * sin(uTime * 1.1 + bulb * 2.1), bl = length(bp / vec2(2.7, 3.8)); c += hue * on * exp(-bl * 0.85) * 0.55; c = mix(c, mix(hue, vec3(1), 0.45 * smoothstep(1.0, 0.0, bl)) * on * 1.1, smoothstep(1.1, 0.8, bl)); }
  // Three lots of snow, near and far.
  for (int k = 0; k < 3; k++) { float s = 24.0 + 17.0 * float(k), z = float(k); vec2 q = p + vec2(9.0 * sin(uTime * 0.35 + p.y * 0.012 + z * 2.0) + uTime * 3.0, -uTime * (17.0 + 13.0 * z)); q /= s; vec2 i = floor(q); float h = hash(i + z * 31.0); if (h < 0.55) continue; vec2 at2 = vec2(0.2) + 0.6 * vec2(hash(i + 3.0 + z), hash(i + 11.0 + z)); float l = length(q - i - at2) * s, r = 0.8 + 0.75 * z * h; c = mix(c, vec3(0.92, 0.95, 1.0), (0.80 - 0.16 * z) * smoothstep(r + 0.7 + 0.5 * z, r - 0.5, l)); }
  if (uFocus.z > 0.0) { float ring = abs(box(p - uFocus.xy, uFocus.zw, 5.0)) - 1.5; c = mix(c, vec3(1), smoothstep(0.6, -0.6, ring)); }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
// #endregion house

// #region run
let calm = 0, time = 0, grid = null, lit = 0, stirred = true; const shown = new Float32Array(COLS * ROWS);
const wake = () => { calm = 0; scene.wake(); };
const scene = pageScene(canvas, page, {
  name: 'calendar-house', status: $('status'), onPlain: () => { page.classList.add('plain'); },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2.2), house: sim.program(HOUSE), snow: sim.program(SNOW) }; k.shot = sim.target(k.finish.scene.w, k.finish.scene.h); stirred = true; k.free = () => { k.finish.free(); sim.free(k.shot); sim.gl.deleteProgram(k.snow.p); sim.gl.deleteProgram(k.house.p); }; const c = canvas.getBoundingClientRect(), b = table.tBodies[0].getBoundingClientRect(); grid = [b.left - c.left, b.top - c.top, b.width / COLS, b.height / ROWS]; return k; },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches; let moving = false; calm += dt; if (!still) time += dt;
    // A shutter's a weight on a spring, so it swings past and comes back.
    doors.forEach((d, i) => { if (d.wait > 0) { d.wait -= dt; moving = true; } else if (still) d.a = d.to; else if (d.a !== d.to || d.v) { for (let t = Math.min(dt, 0.1); t > 0; t -= 1 / 120) { const h = Math.min(t, 1 / 120); d.v += ((d.to - d.a) * 62 - d.v * 8.5) * h; d.a += d.v * h; if (d.a < 0) { d.a = 0; d.v *= -0.25; } } if (Math.abs(d.to - d.a) < 0.002 && Math.abs(d.v) < 0.02) { d.a = d.to; d.v = 0; } else moving = true; } shown[i] = d.a; });
    lit = shown.reduce((s, a) => s + a, 0) / 31; const f = document.activeElement, on = page.contains(f) && f.matches('button:focus-visible') ? f.getBoundingClientRect() : null, r = canvas.getBoundingClientRect();
    if (moving || changed || stirred) { sim.run(k.house, k.shot, { uPage: tex, uSize: [W, H], uGrid: grid, uDoor: { size: 1, list: shown }, uLit: lit }); stirred = moving; }
    k.finish.run(k.snow, { uHouse: k.shot, uSize: [W, H], uEave: grid[1] - 54, uTime: time, uFocus: on ? [on.left - r.left + on.width / 2, on.top - r.top + on.height / 2, on.width / 2 - 2, on.height / 2 - 2] : [0, 0, 0, 0] }, { page: tex, from: H + 1 });
    return moving || !still && calm < REST;
  },
});
for (const t of ['focusin', 'focusout']) page.addEventListener(t, wake); page.addEventListener('submit', (e) => e.preventDefault()); canvas.addEventListener('pointerdown', wake);
count();
// #endregion run
window.__house = { get frames() { return scene.frames; }, get open() { return days.filter(isOpen).length; }, get grid() { return grid; }, doors };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The month\'s right', expect: 'pass', why: 'Ask the browser which weekday each of the 31 days is, and compare that with the column it\'s in', run: async () => { let ok = 0; for (let d = 1; d <= 31; d++) if ((new Date(2026, 11, d).getDay() + 6) % 7 === cellOf(d, FIRST).col) ok++; const last = cellOf(31, FIRST); return need(ok === 31 && last.row === 4, `${ok} of 31 are under the right heading, and the 31st's in row ${last.row + 1}.`); } },
  { name: 'A heading opens before it shuts', expect: 'pass', why: 'Ask what a heading would do to a column that\'s all shut, half open and all open', run: async () => { const a = turnTo([false, false]), b = turnTo([true, false]), c = turnTo([true, true]); return need(a && b && !c, `It'd ${[a, b, c].map((v) => v ? 'open' : 'shut').join(', ')} them.`); } },
  { name: 'A shutter stays on its hinge', expect: 'pass', why: 'Find how far along the shutter you are at its hinge and 10 px from it, at five angles, and see that a shut one matches the wall', run: async () => { const hinge = [0, 0.5, 1, 2, 2.3].every((a) => Math.abs(along(0, a, 150)) < 1e-9), flat = along(10, 0, 150), mid = along(10, 1, 150); return need(hinge && Math.abs(flat - 10) < 1e-9 && mid > 10, `Shut, 10 px across is ${flat.toFixed(1)} px along. Partly open it's ${mid.toFixed(1)} px.`); } },
];
runTests($('tests'), supported ? tests : []);
