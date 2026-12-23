// A pop-up book whose paper mechanisms are form controls. Every page, flap and wheel is a drawable child
// of one canvas, drawn as a flat sheet in 3D by lib/paper-stage.js. This file decides where each sheet is
// and the order they're drawn in, and that order is also the order of their hit boxes.
import { banner, runTests } from '/shared/support.js';
import { paperStage, supported, add, sub, mul, dot, cross, unit, len } from '/lib/paper-stage.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('book'), DEG = Math.PI / 180, PW = 340, PH = 240;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PLACES = [['Lisbon', 80], ['Reykjavík', 140], ['Kyoto', 120], ['Marrakesh', 70], ['Oslo', 130], ['Venice', 110], ['Edinburgh', 90], ['Hanoi', 60]];

// #region leaves
// Four leaves. Leaf i turns about the gutter (the x axis) by phi[i] degrees: 0 lies on the near side
// with its front up, 180 lies on the far side with its back up. Spread k is the back of leaf k-1 and
// the front of leaf k. The last leaf never turns.
const leaves = [
  { front: $('cover'), back: $('s1back') },
  { front: $('s1floor'), back: $('s2back') },
  { front: $('s2floor'), back: $('s3back') },
  { front: $('trip'), back: null },
];
const phi = [0, 0, 0, 0], spin = [0, 0, 0, 0];
let open = 0;                       // which spread is open: 0 is the shut book, 1 to 3 the spreads

/** The corner, width and height of one side of a leaf. A page lower in a pile sits a little further out, so the pile has edges. */
function side(i, which, depth = 0) {
  const p = phi[i] * DEG, D = [0, Math.sin(p), Math.cos(p)], N = [0, Math.cos(p), -Math.sin(p)];
  // A page further down a pile sits a sheet's thickness lower and a little further out, so the pile's edge shows.
  const up = which === 'front' ? N : mul(N, -1);
  const o = add(add([-PW / 2, 0, 0], mul(D, depth * 1.7)), mul(up, -depth * 0.9));
  return which === 'front' ? { o, u: [PW, 0, 0], v: mul(D, PH), n: N } : { o: add(o, mul(D, PH)), u: [PW, 0, 0], v: mul(D, -PH), n: mul(N, -1) };
}
/** A rectangle on a page, given in the page's own CSS pixels. */
function on(f, x, y, w, h, lift = 0) {
  const U = unit(f.u), V = unit(f.v);
  return { o: add(add(f.o, add(mul(U, x), mul(V, y))), mul(f.n ?? [0, 0, 0], lift)), u: mul(U, w), v: mul(V, h) };
}
/** The cloth board under a cover is a little bigger than a page, except along the spine. */
const board = (f, which) => on(f, -6, which === 'front' ? 0 : -8, 352, 248, -0.5);
/** The other side of a sheet, as plain paper the same shape. It's mirrored so it faces the other way. */
const backOf = (item) => ({ ...item, o: add(item.o, item.u), u: mul(item.u, -1), side: 'paper', ao: undefined });
// #endregion leaves

// #region tent
// The booth and a plain back panel are glued A pixels either side of the gutter and folded together at
// the top. With both panels L long, the fold is on the line that halves the angle between the pages, at
// the point L away from both glue lines. Shut, that point lies on the page; open flat, it's sqrt(L² - A²) up.
const A = 40, L = 150;
export function tent(near, far) {
  const Df = [0, Math.sin(near * DEG), Math.cos(near * DEG)], Db = [0, Math.sin(far * DEG), Math.cos(far * DEG)];
  const mid = (near + far) / 2 * DEG, M = [0, Math.sin(mid), Math.cos(mid)];
  const F = mul(Df, A), B = mul(Db, A), half = len(sub(F, B)) / 2;
  const P = add(mul(add(F, B), 0.5), mul(M, Math.sqrt(Math.max(0, L * L - half * half))));
  return { F, B, P };
}
// #endregion tent

// #region volvelle
// Option i is printed at i × 45 degrees round the wheel. The window in the cap is at 0 degrees (3 o'clock),
// so the option showing is the one whose angle plus the wheel's turn comes to 0.
const STEP = 360 / PLACES.length;
export const showing = (turn) => ((Math.round(-turn / STEP) % PLACES.length) + PLACES.length) % PLACES.length;
export const turnFor = (i, from = 0) => { let t = -i * STEP; while (t - from > 180) t -= 360; while (from - t > 180) t += 360; return t; };
const dest = $('dest'), disc = $('disc');
for (const [i, [name]] of PLACES.entries()) {
  dest.add(new Option(name, name));
  const s = document.createElement('span'); s.textContent = name; s.style.setProperty('--a', `${i * STEP}deg`); disc.append(s);
}
let turn = 0, turnTo = 0, spinning = null;
// #endregion volvelle

const form = $('trip'), nights = $('nights'), reveal = $('reveal'), flap = $('flap');
let sky = 0, veil = 0, lift = 0;
const DISC = { x: 120, y: 125, r: 115 };

const camera = { eye: [0, 600, 560], at: [0, 0, 10], fov: 40 };
const light = [-0.45, 1, 0.55];
const L3 = unit(light);
const sheets = [...leaves.flatMap((l) => [l.front, l.back]).filter(Boolean), $('board'), $('booth'), $('sky'), disc, $('cap'), flap, $('ticket'), $('veil')];

/** Light on a sheet: the side facing the camera, against the lamp. */
function shade(item) {
  let n = unit(cross(item.v, item.u));
  if (dot(n, sub(camera.eye, item.o)) < 0) n = mul(n, -1);
  return 0.62 + 0.45 * Math.max(0, dot(n, L3));
}
const lit = (item) => ({ ...item, shade: item.shade ?? shade(item) });

// #region order
// Everything the camera can see, back to front. The piles first, then the shadows, then what stands up
// off the pages. A page that's turning goes between the two spreads it's opening and shutting, and
// which of those is in front depends on which of its sides faces the camera.
function attachments(i, which, f, usable) {
  const under = [], over = [];
  if (i === 1 && which === 'back') {
    const s = (sky / 6) * 420;
    under.push({ el: $('sky'), ...on(f, 30, 58, 280, 96, -0.4), rect: [s / 700, 0, (s + 280) / 700, 1] });
  }
  if (i === 2 && which === 'front') {
    const U = unit(f.u), V = unit(f.v), c = add(f.o, add(mul(U, DISC.x), mul(V, DISC.y))), a = turn * DEG;
    const U2 = add(mul(U, Math.cos(a)), mul(V, Math.sin(a))), V2 = add(mul(U, -Math.sin(a)), mul(V, Math.cos(a)));
    over.push({ el: disc, o: add(add(c, mul(add(U2, V2), -DISC.r)), mul(f.n, 0.5)), u: mul(U2, 2 * DISC.r), v: mul(V2, 2 * DISC.r), hit: usable });
    over.push({ el: $('cap'), ...on(f, DISC.x - 115, DISC.y - 115, 230, 230, 1) });
  }
  if (i === 3 && which === 'front') {
    under.push({ el: $('ticket'), ...on(f, 20, 16, 300, 132, -0.8) });
    if (veil < 0.999) under.push({ el: $('veil'), ...on(f, 20 + veil * 300, 16, 300 * (1 - veil), 132, -0.4), rect: [0, 0, 1 - veil, 1] });
  }
  return { under, over };
}
function page(i, which, usable, depth = 0) {
  const f = side(i, which, depth);
  if (depth) return [backOf({ el: leaves[i].front, ...f, shade: 0.8 })];
  if (i === 0 && which === 'front') return [{ el: $('cover'), ...board(f, 'front'), hit: usable }];
  const out = [];
  if (i === 0) out.push({ el: $('board'), ...board(f, 'back') });
  const { under, over } = attachments(i, which, f, usable);
  const el = which === 'front' ? leaves[i].front : leaves[i].back;
  out.push(...under, { el, ...f, hit: usable, ao: which === 'front' ? [0.2, 0, 0, 0] : [0, 0, 0.2, 0] }, ...over);
  return out;
}
/** What stands up in spread k: the booth in spread 1, the flap in spread 3. */
function pieces(k, shadows) {
  const out = [], usable = k === open && !moving();
  if (k === 1) {
    const { F, B, P } = tent(phi[1], phi[0]);
    if (phi[0] - phi[1] < 1) return out;
    const top = [-130, P[1], P[2]], front = { el: $('booth'), o: top, u: [260, 0, 0], v: sub([-130, F[1], F[2]], top), hit: usable, ao: [0, 0, 0.12, 0] };
    const rear = { ...backOf({ el: $('booth'), o: top, u: [260, 0, 0], v: sub([-130, B[1], B[2]], top) }), paper: [0.8, 0.56, 0.2] };
    out.push(rear, front);
    shadows.push(front, rear);
  }
  if (k === 3 && phi[2] - phi[3] > 1) {
    const f = side(2, 'back'), at = on(f, 70, 70, 200, 96), V = unit(f.v), a = lift * DEG;
    const item = { el: flap, o: at.o, u: at.u, v: mul(add(mul(V, Math.cos(a)), mul(f.n, Math.sin(a))), 96), hit: usable };
    out.push(stage.facing(item) ? item : { ...backOf(item), hit: usable });
    if (lift > 0.5) shadows.push(item);
  }
  return out;
}
// A press on a corner that hasn't moved yet keeps the hit boxes, so a tap that turns into a click still lands.
const moving = () => phi.some((p, i) => i < 3 && Math.abs(p - (i < open ? 180 : 0)) > 0.5) || (drag?.moved ?? 0) > 6;
function order() {
  const items = [], shadows = [], turning = [0, 1, 2].find((i) => phi[i] > 0.5 && phi[i] < 179.5);
  const far = [0, 1, 2].filter((i) => phi[i] >= 179.5), near = [0, 1, 2, 3].filter((i) => phi[i] <= 0.5);
  const still = !moving();
  // The piles: the deepest page first, then up to the one on top.
  items.push({ el: $('board'), ...board(side(3, 'front'), 'front') });
  for (const [n, i] of far.entries()) items.push(...page(i, 'back', still && open === i + 1, far.length - 1 - n));
  for (const [n, i] of [...near].reverse().entries()) items.push(...page(i, 'front', still && open === i, near.length - 1 - n));
  items.push('shadows');
  if (turning === undefined) items.push(...pieces(open, shadows));
  else {
    const f = side(turning, 'front'), front = { o: f.o, u: f.u, v: f.v };
    const showsFront = stage.facing(front), hidden = showsFront ? 'back' : 'front', shown = showsFront ? 'front' : 'back';
    const leaf = [];
    if (turning === 0 || leaves[turning][hidden]) leaf.push(...page(turning, hidden, false).map((x) => ({ ...x, hit: false })));
    if (turning === 0 || leaves[turning][shown]) leaf.push(...page(turning, shown, false));
    shadows.push({ el: leaves[turning].front, ...f });
    const shutting = turning >= 1 ? pieces(turning, shadows) : [], opening = pieces(turning + 1, shadows);
    items.push(...(showsFront ? [...opening, ...leaf, ...shutting] : [...shutting, ...leaf, ...opening]));
  }
  for (const s of shadows) s.clip = [-PW / 2, PW / 2, -PH, PH];
  return { items: items.map((x) => (typeof x === 'string' ? x : lit(x))), shadows };
}
// #endregion order

// #region run
let drag = null, calm = 0;
const spring = (x, v, to, dt, k = 70) => { const c = 2 * Math.sqrt(k); const a = k * (to - x) - c * v; v += a * dt; return [x + v * dt, v]; };
const settle = (x, to, dt, rate = 9) => x + (to - x) * (1 - Math.exp(-dt * rate));
const stage = paperStage(canvas, {
  camera, light, status: $('status'), name: 'paper-book',
  frame({ dt, W, H }) {
    const k = reduced.matches ? 400 : 70;
    for (let i = 0; i < 3; i++) {
      if (drag?.leaf === i) continue;
      [phi[i], spin[i]] = spring(phi[i], spin[i], i < open ? 180 : 0, dt, k);
      phi[i] = Math.min(180, Math.max(0, phi[i]));
    }
    if (!spinning) turn = settle(turn, turnTo, dt, reduced.matches ? 60 : 10);
    sky = settle(sky, nights.valueAsNumber - 1, dt);
    veil = settle(veil, reveal.valueAsNumber / 100, dt, 14);
    lift = settle(lift, flap.getAttribute('aria-expanded') === 'true' ? 158 : 0, dt, reduced.matches ? 60 : 7);
    // The camera leans over the book: nearer the cover when it's shut, over the gutter when it's open.
    const shut = 1 - phi[0] / 180;
    camera.at = [0, 0, 14 + shut * 110];
    camera.eye = [0, 660 - shut * 60, 500 + shut * 120];
    const dist = len(sub(camera.eye, camera.at)), half = Math.atan(218 / dist);
    camera.fov = Math.max(34, 2 * Math.atan(Math.tan(half) * H / W) / DEG);
    const out = order();
    const busy = moving() || spinning || Math.abs(turn - turnTo) > 0.05 || Math.abs(sky - (nights.valueAsNumber - 1)) > 0.002 || Math.abs(veil - reveal.valueAsNumber / 100) > 0.001 || Math.abs(lift - (flap.getAttribute('aria-expanded') === 'true' ? 158 : 0)) > 0.05;
    calm = busy ? 0 : calm + dt;
    inertness();
    return { ...out, more: busy || calm < 0.2 };
  },
  onPlain(note, div) { div.querySelectorAll('[inert]').forEach((e) => e.removeAttribute('inert')); },
});
stage.sheet(...sheets);
// #endregion run

// Only the open spread can be used. The rest are inert, so Tab doesn't wander into a shut page.
let lastOpen = -1;
function inertness() {
  if (lastOpen === open) return;
  lastOpen = open;
  const usable = new Set(open === 0 ? [$('cover')] : [leaves[open - 1].back, leaves[open].front]);
  if (open === 1) usable.add($('booth'));
  if (open === 2) usable.add(disc);
  if (open === 3) usable.add(flap);
  for (const el of sheets) el.toggleAttribute('inert', !usable.has(el));
}

// #region controls
const wake = () => stage.wake();
/** Turn to a spread. Only one page turns at a time. */
function turnTo_(to) { if (to < 0 || to > 3 || Math.abs(to - open) !== 1) return; open = to; wake(); }
canvas.addEventListener('click', (e) => {
  const b = e.target.closest('[data-turn]');
  if (!b || b.dataset.dragged) { if (b) delete b.dataset.dragged; return; }
  turnTo_(Number(b.dataset.turn));
});
// Drag a red corner up to turn the page, or down to turn it back.
canvas.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.corner');
  if (b && !moving()) {
    const to = Number(b.dataset.turn), leaf = Math.min(to, open);
    drag = { b, leaf, to, y: e.clientY, from: phi[leaf], moved: 0, id: e.pointerId };
    b.setPointerCapture(e.pointerId);
    return;
  }
  if (e.target.closest('.disc')) {
    const a = discAngle(e);
    if (a === null) return;
    spinning = { from: turn, a, moved: 0, id: e.pointerId };
    disc.setPointerCapture(e.pointerId);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) {
    drag.moved = Math.max(drag.moved, Math.abs(e.clientY - drag.y));
    phi[drag.leaf] = Math.min(180, Math.max(0, drag.from + (drag.y - e.clientY) * 180 / (canvas.clientHeight * 0.7)));
    wake();
  }
  if (spinning && e.pointerId === spinning.id) {
    const a = discAngle(e);
    if (a === null) return;
    let d = a - spinning.a; d -= 360 * Math.round(d / 360);
    turn += d; spinning.a = a; spinning.moved += Math.abs(d);
    wake();
  }
});
const end = (e) => {
  if (drag && e.pointerId === drag.id) {
    const { leaf, moved, b } = drag;
    drag = null;
    if (moved > 6) { b.dataset.dragged = '1'; open = phi[leaf] > 90 ? leaf + 1 : leaf; setTimeout(() => delete b.dataset.dragged, 400); }
    wake();
  }
  if (spinning && e.pointerId === spinning.id) {
    const tap = spinning.moved < 4;
    spinning = null;
    const i = tap ? (showing(turn) + 1) % PLACES.length : showing(turn);
    turnTo = turnFor(i, turn);
    if (dest.selectedIndex !== i) { dest.selectedIndex = i; dest.dispatchEvent(new Event('change', { bubbles: true })); }
    wake();
  }
};
canvas.addEventListener('pointerup', end);
canvas.addEventListener('pointercancel', end);
/** The angle of a pointer round the wheel's middle, measured on the page it's printed on. */
function discAngle(e) {
  const r = canvas.getBoundingClientRect(), f = side(2, 'front'), U = unit(f.u), V = unit(f.v);
  const c = add(f.o, add(mul(U, DISC.x), mul(V, DISC.y)));
  const p = stage.toWorld(e.clientX - r.left, e.clientY - r.top, c, f.n);
  if (!p) return null;
  const d = sub(p, c);
  return Math.atan2(dot(d, V), dot(d, U)) / DEG;
}
// The list and the wheel are the same value.
dest.addEventListener('change', () => { turnTo = turnFor(dest.selectedIndex, turn); wake(); });
flap.addEventListener('click', () => { flap.setAttribute('aria-expanded', String(flap.getAttribute('aria-expanded') !== 'true')); wake(); });
// #endregion controls

// The book opens itself the first time it comes into view, unless someone has already opened it.
new IntersectionObserver(([e], io) => { if (!e.isIntersecting) return; io.disconnect(); setTimeout(() => { if (open === 0 && !drag) turnTo_(1); }, 700); }, { threshold: 0.6 }).observe(canvas);

// #region form
const money = (n) => `£${n.toLocaleString('en-GB')}`;
function sums() {
  const n = nights.valueAsNumber, [place, rate] = PLACES[dest.selectedIndex], back = $('back').checked, fare = back ? 2 : 1;
  $('nightsOut').textContent = `${n} night${n > 1 ? 's' : ''}`;
  $('rate').textContent = money(rate);
  $('price').textContent = money(n * rate + fare * 45);
  $('sum').textContent = `${n} × ${money(rate)}, and ${fare === 2 ? 'two fares' : 'one fare'} of £45`;
  $('tWho').textContent = $('who').value.trim() || 'nobody yet';
  $('tTo').textContent = place; $('tNights').textContent = String(n); $('tBack').textContent = back ? 'yes' : 'no';
}
document.addEventListener('input', (e) => { if (canvas.contains(e.target) || e.target.form === form) { sums(); wake(); } });
document.addEventListener('change', (e) => { if (e.target.form === form) { sums(); wake(); } });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const ok = $('who').value.trim() !== '';
  $('ticket').classList.toggle('posted', ok);
  $('note').textContent = ok ? `Posted. ${$('tWho').textContent} is off to ${$('tTo').textContent}.` : "There's no name on the ticket yet. It's on the booth, two pages back.";
  if (ok && reveal.valueAsNumber < 100) { reveal.value = 100; }
  wake();
});
sums();
// #endregion form

window.__book = { phi, get open() { return open; }, get turn() { return turn; }, stage, turnTo: turnTo_, get lift() { return lift; } };

// ---------------------------------------------------------------- live checks
async function fixture(html, w = 300, h = 160) {
  const box = (await import('/shared/support.js')).testStage();
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable'); cv.setAttribute('layoutsubtree', '');
  cv.style.cssText = `width:${w}px;height:${h}px;display:block`;
  cv.innerHTML = html; box.append(cv);
  const ctx = cv.getContext('2d');
  await tick(); await tick();
  const set = (el, m) => { cv.updateElementGeometry(el, { canvasTransform: m }); el.toggleAttribute('data-hit'); };
  const hit = (x, y) => { const r = cv.getBoundingClientRect(); return document.elementFromPoint(r.left + x, r.top + y); };
  return { cv, ctx, set, hit };
}
const tests = [
  { name: 'The geometry set last is the one a press finds', expect: 'pass', why: 'Two drawable elements get the same box. Set A then B and press in the middle, then set A again with the same matrix and press again',
    run: async () => { const f = await fixture('<div drawable id="pa" style="width:120px;height:80px;background:#c33"></div><div drawable id="pb" style="width:120px;height:80px;background:#33c"></div>'); const [a, b] = f.cv.children, m = new DOMMatrix().translate(40, 30); f.set(a, m); f.set(b, m); const one = f.hit(100, 70); f.set(a, m); const two = f.hit(100, 70); return need(one === b && two === a, `First press found ${one?.id}, after setting A again it found ${two?.id}.`); } },
  { name: 'A hole cut with clip-path lets the press through', expect: 'pass', why: 'A page with a square hole cut in it by clip-path is set on top of a sheet. Press in the hole and on the page',
    run: async () => { const f = await fixture('<div drawable style="width:120px;height:80px;background:#fd0"></div><div drawable style="width:120px;height:80px;background:#333;clip-path:path(evenodd,\'M0 0H120V80H0Z M40 20H80V60H40Z\')"></div>'); const [under, pageEl] = f.cv.children, m = new DOMMatrix().translate(40, 30); f.set(under, m); f.set(pageEl, m); const inHole = f.hit(100, 70), onPage = f.hit(50, 40); return need(inHole === under && onPage === pageEl, `In the hole: ${inHole === under ? 'the sheet under it' : inHole?.localName}. On the page: ${onPage === pageEl ? 'the page' : onPage?.localName}.`); } },
  { name: 'A range input on a slanted page is found where its thumb is drawn', expect: 'pass', why: 'A page holding a range input is given a perspective matrix that lays it back like the far page of the book. Work out where the thumb lands and ask what is there',
    run: async () => { const f = await fixture('<div drawable style="width:200px;height:80px;background:#f4ecdc;padding:20px;box-sizing:border-box"><input type="range" style="width:160px;margin:0" min="0" max="100" value="50"></div>', 300, 160); const el = f.cv.children[0], input = el.querySelector('input'); const m = new DOMMatrix().translate(150, 40).multiply(new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0.0025, 0, 0, 1, 0, 0, 0, 0, 1])).rotate(55, 0, 0).translate(-100, 0); f.set(el, m); const local = new DOMPoint(100, 30, 0, 1), p = m.transformPoint(local), x = p.x / p.w, y = p.y / p.w, got = f.hit(x, y); return need(got === input, `At the drawn thumb (${x.toFixed(1)}, ${y.toFixed(1)}) the press finds <${got?.localName}>.`); } },
  { name: 'The pop-up lies flat shut and stands up open', expect: 'pass', why: 'Solve the fold of the booth for pages at 0, 90 and 180 degrees apart. Shut, the fold should be on the page. Flat open, it should be straight above the gutter at the height of a right triangle',
    run: async () => { const shut = tent(0, 0), half = tent(0, 90), flat = tent(0, 180); const h = Math.sqrt(L * L - A * A); return need(Math.abs(shut.P[1]) < 1e-9 && Math.abs(shut.P[2] - (A + L)) < 1e-6 && Math.abs(flat.P[1] - h) < 1e-6 && Math.abs(flat.P[2]) < 1e-6 && half.P[1] > 0 && half.P[2] > 0, `Shut: ${shut.P[2].toFixed(1)} along the page, ${shut.P[1].toFixed(2)} up. 90 degrees: ${half.P[2].toFixed(1)} out, ${half.P[1].toFixed(1)} up. Flat: ${flat.P[1].toFixed(1)} up (${h.toFixed(1)} expected).`); } },
  { name: 'The wheel and the list agree', expect: 'pass', why: 'For every option, the turn that puts it in the window should show that option again, from any starting turn',
    run: async () => { const bad = []; for (let i = 0; i < PLACES.length; i++) for (const from of [-700, -90, 0, 30, 500]) if (showing(turnFor(i, from)) !== i) bad.push(`${i} from ${from}`); return need(!bad.length, bad.length ? `Wrong for ${bad.join(', ')}.` : `${PLACES.length} options from 5 starting turns, all shown in the window.`); } },
  { name: 'Shut spreads are inert', expect: 'pass', why: 'With the book open at one spread, every page of the other spreads should have the inert attribute, and the open spread none',
    run: async () => { await tick(); const usable = open === 0 ? [$('cover')] : [leaves[open - 1].back, leaves[open].front, ...(open === 1 ? [$('booth')] : open === 2 ? [disc] : [flap])]; const wrong = sheets.filter((el) => el.hasAttribute('inert') === usable.includes(el)); return need(!wrong.length || !supported, wrong.length ? `Wrong: ${wrong.map((e) => e.id).join(', ')}.` : `Spread ${open} is usable and the other ${sheets.length - usable.length} sheets are inert.`); } },
];
runTests($('tests'), tests);
