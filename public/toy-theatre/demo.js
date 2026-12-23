// A toy theatre: a paper proscenium, scenery flats on slides, characters on rods. The script under the stage
// is the HTML, and going to a scene is a same-document navigation that the stage finishes when it has moved.
import { banner, runTests, testStage } from '/shared/support.js';
import { paperStage, supported, len, sub } from '/lib/paper-stage.js';
import { need, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('theatre'), DEG = Math.PI / 180;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FLOOR = 70, BACK = -110, OFF = 430;
let DUR = 1600;

// ---------------------------------------------------------------- the cut-outs, drawn once as SVG
const ink = '#2a1a10', card = '#f4ecdc';
/** A cut-out: the shape is drawn twice, first fat in paper colour for the white margin round a printed sheet. */
const cut = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><g fill="${card}" stroke="${card}" stroke-width="9" stroke-linejoin="round">${body.replace(/ (fill="(?!none)|stroke="|stroke-width=")[^"]*"/g, '')}</g><g stroke="${ink}" stroke-width="2" stroke-linejoin="round">${body}</g></svg>`;
const art = {
  owl: cut(80, 96, '<ellipse cx="40" cy="58" rx="26" ry="32" fill="#8a5a2b"/><ellipse cx="40" cy="66" rx="16" ry="20" fill="#d9b27c"/><path d="M18 34 L22 14 L32 30 Z M62 34 L58 14 L48 30 Z" fill="#8a5a2b"/><circle cx="30" cy="42" r="9" fill="#fff8e0"/><circle cx="50" cy="42" r="9" fill="#fff8e0"/><circle cx="31" cy="43" r="4" fill="#2a1a10"/><circle cx="49" cy="43" r="4" fill="#2a1a10"/><path d="M36 52 L44 52 L40 60 Z" fill="#e8a33c"/><path d="M30 92 v-6 M50 92 v-6" stroke="#e8a33c" stroke-width="4"/>'),
  cat: cut(80, 96, '<path d="M60 90 C80 84 78 60 70 56" fill="none" stroke-width="6" stroke="#8b8f96"/><ellipse cx="40" cy="70" rx="22" ry="22" fill="#8b8f96"/><circle cx="40" cy="38" r="18" fill="#8b8f96"/><path d="M24 30 L26 14 L36 24 Z M56 30 L54 14 L44 24 Z" fill="#8b8f96"/><circle cx="33" cy="36" r="3" fill="#2a1a10"/><circle cx="47" cy="36" r="3" fill="#2a1a10"/><path d="M37 43 L43 43 L40 47 Z" fill="#e88a9a"/><path d="M28 46 h-12 M28 49 l-11 4 M52 46 h12 M52 49 l11 4" stroke-width="1.2"/><path d="M28 58 Q40 64 52 58" fill="none" stroke="#a3202a" stroke-width="4"/>'),
  pig: cut(96, 80, '<ellipse cx="50" cy="48" rx="36" ry="22" fill="#f0a9b0"/><circle cx="20" cy="38" r="15" fill="#f0a9b0"/><path d="M16 24 L12 12 L26 22 Z" fill="#f0a9b0"/><ellipse cx="7" cy="42" rx="5" ry="7" fill="#e88a9a"/><circle cx="5" cy="54" r="5" fill="none" stroke="#f2c14e" stroke-width="3"/><circle cx="20" cy="34" r="2.5" fill="#2a1a10"/><path d="M30 66 v10 M44 68 v8 M62 68 v8 M76 64 v10" stroke-width="5" stroke="#e88a9a"/><path d="M86 42 q8 -6 4 -12" fill="none"/>'),
  turkey: cut(80, 96, '<path d="M40 60 L6 30 Q8 10 24 6 Q40 0 56 6 Q72 10 74 30 Z" fill="#a8642c"/><path d="M40 60 L16 30 Q24 14 40 12 Q56 14 64 30 Z" fill="#d9a14a"/><ellipse cx="40" cy="64" rx="18" ry="20" fill="#6b3f1f"/><circle cx="40" cy="38" r="8" fill="#6b3f1f"/><circle cx="43" cy="36" r="2" fill="#fff"/><path d="M46 38 L54 40 L46 42 Z" fill="#e8a33c"/><path d="M44 42 q4 8 0 12" fill="none" stroke="#c4202a" stroke-width="4"/><path d="M34 84 v8 M46 84 v8" stroke="#e8a33c" stroke-width="4"/>'),
  wave: cut(170, 70, '<path d="M4 66 V34 Q20 10 36 30 Q52 50 68 26 Q86 4 102 30 Q118 52 134 28 Q150 6 166 30 V66 Z" fill="#2f7f86"/><path d="M14 44 Q30 30 44 44 M80 40 Q96 26 110 40 M128 42 Q142 30 156 42" fill="none" stroke="#bfe6e0" stroke-width="2.5"/>'),
  boat: cut(200, 80, '<path d="M98 4 V44" stroke-width="4"/><path d="M100 8 L142 40 L100 40 Z" fill="#fffaf0"/><path d="M6 40 H194 L168 76 H32 Z" fill="#8cc34a"/><path d="M20 52 H180" stroke="#5d8a2a" stroke-width="2"/><rect x="138" y="26" width="16" height="16" rx="3" fill="#e8a33c"/><text x="40" y="68" font-size="11" font-family="Georgia" fill="#2a1a10" stroke="none">PEA-GREEN</text>'),
  tree: cut(130, 230, '<path d="M60 226 Q56 150 68 90 Q72 70 64 50" fill="none" stroke="#6b4a2a" stroke-width="12"/><g fill="#3f8f4e"><path d="M64 52 Q30 20 6 40 Q34 34 60 60 Z"/><path d="M64 52 Q96 14 124 36 Q94 32 68 60 Z"/><path d="M64 52 Q54 10 72 4 Q70 30 70 56 Z"/><path d="M64 52 Q20 56 12 86 Q36 64 62 62 Z"/><path d="M66 54 Q110 60 118 90 Q94 66 68 64 Z"/></g><circle cx="58" cy="62" r="6" fill="#f2c14e"/><circle cx="72" cy="64" r="6" fill="#f2c14e"/>'),
  hill: cut(170, 130, '<path d="M4 126 Q30 30 86 26 Q142 30 166 126 Z" fill="#4f7d3a"/><path d="M60 126 Q76 80 86 30" fill="none" stroke="#c9b98c" stroke-width="7"/><path d="M30 100 l6 -10 l6 10 M120 92 l6 -10 l6 10" fill="#2f5d2a"/>'),
};
for (const [id, a] of Object.entries({ owl: 'owl', cat: 'cat', pig: 'pig', turkey: 'turkey', waveL: 'wave', waveR: 'wave', boat: 'boat', treeL: 'tree', treeR: 'tree', hillR: 'hill' })) $(id).innerHTML = art[a];
for (const [id, w, h] of [['waveL', 170, 70], ['waveR', 170, 70], ['treeL', 130, 230], ['treeR', 130, 230], ['hillR', 170, 130], ['pig', 96, 80]]) Object.assign($(id).style, { width: `${w}px`, height: `${h}px` });
$('pig').querySelector('svg').style.cssText = 'width:96px;height:80px';
// The proscenium: gold lines round the opening, pillars at the sides and a row of footlights.
const lamps = Array.from({ length: 12 }, (_, i) => `<path d="M${58 + i * 24} 338 a7 7 0 0 1 14 0 Z" fill="#fff1b8" stroke="#7a5a10" style="filter: drop-shadow(0 -2px 3px #ffd36b)"/>`).join('');
const flutes = (x) => [0, 1, 2].map((i) => `<path d="M${x + 6 + i * 5} 72 V320" stroke="#5a0b12" stroke-width="2"/>`).join('');
$('arch').insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 380 420" xmlns="http://www.w3.org/2000/svg" fill="none">
  <rect x="5" y="5" width="370" height="410" rx="8" stroke="#f2c14e" stroke-width="3"/>
  <path d="M34 334V102Q34 54 84 54H296Q346 54 346 102V334" stroke="#f2c14e" stroke-width="5"/>
  <rect x="8" y="64" width="24" height="262" fill="#7a1018" stroke="#f2c14e"/>${flutes(8)}
  <rect x="348" y="64" width="24" height="262" fill="#7a1018" stroke="#f2c14e"/>${flutes(348)}
  <path d="M40 48${Array.from({ length: 10 }, (_, i) => ` q15 10 30 0`).join('')}" stroke="#f2c14e" stroke-width="2"/>
  <rect x="40" y="330" width="300" height="16" fill="#3a2414"/>${lamps}
  <circle cx="190" cy="384" r="3" fill="#f2c14e"/></svg>`);

// #region scenes
// Where each piece stands in each scene: x across the stage, z from the back cloth (-110) to the arch (110),
// y above the floor. A piece that's in two scenes walks from one place to the other; one that's only in
// one slides in from the wing on its side (or `side`) and out the same way.
const SCENES = {
  1: { drop: 'drop1', at: { waveL: { x: -95, z: -70, y: 0 }, owl: { x: -38, z: -26, y: 34 }, cat: { x: 38, z: -26, y: 34 }, boat: { x: 0, z: -20, y: 4, side: 1 }, waveR: { x: 85, z: 34, y: -6 } },
    lines: { owl: 'O lovely Pussy! O Pussy, my love, what a beautiful Pussy you are!', cat: 'You elegant fowl! How charmingly sweet you sing! But what shall we do for a ring?' } },
  2: { drop: 'drop2', at: { treeL: { x: -98, z: -70, y: 0 }, owl: { x: -44, z: 6, y: 0 }, cat: { x: 8, z: 6, y: 0 }, pig: { x: 88, z: -20, y: 0, side: 1 } },
    lines: { owl: 'Dear Pig, are you willing to sell for one shilling your ring?', cat: 'There in the wood a Piggy-wig stood, with a ring at the end of his nose.', pig: 'I will.' } },
  3: { drop: 'drop3', at: { treeL: { x: -126, z: -86, y: 0 }, hillR: { x: 82, z: -60, y: 0 }, turkey: { x: 84, z: -50, y: 92 }, owl: { x: -62, z: 8, y: 0 }, cat: { x: -10, z: 8, y: 0 } },
    lines: { owl: 'We dined on mince, and slices of quince, which we ate with a runcible spoon.', cat: 'And hand in hand, on the edge of the sand, we danced by the light of the moon.', turkey: 'I am the Turkey who lives on the hill, and I married them the next day.' } },
};
const CAST = ['owl', 'cat', 'pig', 'turkey'];
const PIECES = ['waveL', 'waveR', 'boat', 'treeL', 'treeR', 'hillR', ...CAST];
// #endregion scenes

// #region pose
const clamp = (t) => Math.max(0, Math.min(1, t));
const easeIn = (t) => t * t * t, easeOut = (t) => 1 - (1 - t) ** 3, easeBoth = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Where every piece is during a change from scene a to scene b, t from 0 to 1. Each piece gets x, y, z and whether it's on stage. */
export function pose(a, b, t) {
  const A = SCENES[a].at, B = SCENES[b].at, out = {};
  for (const id of PIECES) {
    const p = A[id], q = B[id];
    if (p && q) {
      const k = easeBoth(t), walk = CAST.includes(id) && (p.x !== q.x || p.y !== q.y) ? Math.abs(Math.sin(t * Math.PI * 4)) * 12 * Math.sin(t * Math.PI) : 0;
      out[id] = { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k + walk, z: p.z + (q.z - p.z) * k };
    } else if (p) {
      const side = p.side ?? Math.sign(p.x || 1), k = easeIn(clamp(t / 0.55));
      out[id] = { ...p, x: p.x + (side * OFF - p.x) * k, leaving: k < 1 };
      if (k >= 1) delete out[id];
    } else if (q) {
      const side = q.side ?? Math.sign(q.x || 1), k = easeOut(clamp((t - 0.45) / 0.55));
      if (k > 0) out[id] = { ...q, x: side * OFF + (q.x - side * OFF) * k };
    }
  }
  // The back cloths fly: the old one goes up from 0.1 to 0.6, the new one comes down from 0.35 to 0.85.
  const drops = [];
  if (a !== b) drops.push({ id: SCENES[a].drop, up: easeIn(clamp((t - 0.1) / 0.5)) * 340 });
  drops.push({ id: SCENES[b].drop, up: a === b ? 0 : (1 - easeOut(clamp((t - 0.35) / 0.5))) * 340 });
  return { at: out, drops };
}
// #endregion pose

// #region navigate
// The scene is in the address as #scene=N. No element has that id, so following a link doesn't scroll.
// With the Navigation API the change of address is caught and the navigation isn't finished until the
// stage has moved; Back and Forward come through the same event. Without it, hashchange starts the change.
const sceneOf = (url) => { const n = Number(new URL(url, location.href).hash.match(/^#scene=([123])$/)?.[1]); return n || 0; };
let cur = sceneOf(location.href) || 1, change = null;
const sections = [...$('play').querySelectorAll('section')];
const showScript = (n) => { for (const s of sections) s.hidden = Number(s.dataset.scene) !== n; };
showScript(cur);
function go(n) {
  if (change) { cur = change.to; clearTimeout(change.timer); change.done(); change = null; }
  if (n === cur) return Promise.resolve();
  showScript(n);
  const dur = reduced.matches ? 200 : DUR;
  return new Promise((done) => {
    change = { from: cur, to: n, start: performance.now(), dur, done };
    change.timer = setTimeout(() => { cur = n; change = null; done(); stage.wake(); }, dur);
    stage.wake();
  });
}
if ('navigation' in window) {
  navigation.addEventListener('navigate', (e) => {
    const n = sceneOf(e.destination.url);
    if (!n || !e.hashChange || !e.canIntercept) return;
    e.intercept({ scroll: 'manual', handler: () => go(n) });
  });
} else {
  addEventListener('hashchange', () => { const n = sceneOf(location.href); if (n) go(n); });
}
// #endregion navigate

// ---------------------------------------------------------------- speech, taps and the curtain
let bubble = null, raise = 0, raising = false;
const hops = {};
const say = (who) => {
  const lines = SCENES[change && !SCENES[change.to].at[who] ? change.from : change?.to ?? cur].lines;
  const text = lines[who] ?? lines.owl;
  $('bubble').textContent = text;
  bubble = { who, until: performance.now() + 2600 + text.length * 40 };
  hops[who] = performance.now();
  stage.wake();
};
for (const id of CAST) $(id).addEventListener('click', () => say(id));
const curtainUp = () => { if (!raising) { raising = true; stage.wake(); } };
$('curtain').addEventListener('click', curtainUp);
new IntersectionObserver(([e], io) => { if (!e.isIntersecting) return; io.disconnect(); setTimeout(curtainUp, 700); }, { threshold: 0.5 }).observe(canvas);

// #region stage
const camera = { eye: [0, 223, 1055], at: [0, 118, 60], fov: 40 };
let yaw = 7, yawTo = 7, base = null, drag = null;
const size = (el) => [el.offsetWidth, el.offsetHeight];
/** A flat standing on the stage, facing the audience: its bottom middle at (x, FLOOR + y, z). */
const flat = (id, p, extra) => { const el = $(id), [w, h] = size(el); return { el, o: [p.x - w / 2, FLOOR + p.y + h, p.z], u: [w, 0, 0], v: [0, -h, 0], ...extra }; };
/** How high a point at depth z can be before the top of the arch hides it from the camera. Anything above is cut off. */
const hiddenAbove = (z) => camera.eye[1] + (400 - camera.eye[1]) * (camera.eye[2] - z) / (camera.eye[2] - 110) - 4;
/** Part of a sheet: draw from its bottom up to the height y, so it seems to go up behind the arch. */
const cropTop = (item, y) => {
  const top = item.o[1], h = -item.v[1], bottom = top - h;
  if (bottom >= y) return null;
  const vis = Math.min(top, y);
  return { ...item, o: [item.o[0], vis, item.o[2]], v: [0, -(vis - bottom), 0], rect: [0, (top - vis) / h, 1, 1] };
};
const shadowsOf = (item) => [
  { shadow: true, ...item, plane: { o: [0, FLOOR, 0], n: [0, 1, 0] }, onto: 1, alpha: 0.3, soft: 2.5 },
  { shadow: true, ...item, plane: { o: [0, 0, BACK], n: [0, 0, 1] }, onto: 2, alpha: 0.24, soft: 3.5 },
];
function order(now) {
  const t = change ? clamp((now - change.start) / change.dur) : 1;
  const { at, drops } = pose(change?.from ?? cur, change?.to ?? cur, t);
  const items = [];
  for (const d of drops) { const it = cropTop({ el: $(d.id), o: [-210, FLOOR + 330 + d.up, BACK], u: [420, 0, 0], v: [0, -330, 0], stencil: 2 }, hiddenAbove(BACK)); if (it) items.push(it); }
  items.push({ el: $('floor'), o: [-190, FLOOR, BACK], u: [380, 0, 0], v: [0, 0, 220], stencil: 1, shade: 0.9 });
  // Scene one is at sea, so the boat and the two in it bob.
  const sea = (id) => (['boat', 'owl', 'cat'].includes(id) && at.boat ? Math.sin(now / 600) * 3 : 0);
  const pieces = Object.entries(at).map(([id, p]) => {
    const hop = hops[id] ? Math.max(0, Math.sin(clamp((now - hops[id]) / 450) * Math.PI)) * 16 : 0;
    return { id, item: flat(id, { ...p, y: p.y + sea(id) + hop }, { hit: CAST.includes(id) }) };
  }).sort((a, b) => a.item.o[2] - b.item.o[2]);
  for (const { item } of pieces) items.push(...shadowsOf(item));
  for (const { id, item } of pieces) {
    if (CAST.includes(id)) {
      // The rod each character hangs from, up into the flies.
      const x = item.o[0] + item.u[0] / 2, z = item.o[2] - 1, top = hiddenAbove(z), from = item.o[1] - 6;
      if (top > from) items.push({ el: $('rod'), o: [x - 2, top, z], u: [4, 0, 0], v: [0, -(top - from), 0], rect: [0, Math.max(0, 1 - (top - from) / 320), 1, 1] });
    }
    items.push(item);
  }
  if (bubble && now < bubble.until && at[bubble.who]) {
    const p = pieces.find((q) => q.id === bubble.who).item, x = Math.max(-62, Math.min(62, p.o[0] + p.u[0] / 2));
    items.push({ el: $('bubble'), o: [x - 85, Math.min(330, p.o[1] + 78), p.o[2] + 12], u: [170, 0, 0], v: [0, -74, 0] });
  } else bubble = null;
  if (raise < 1) {
    const c = cropTop({ el: $('curtain'), o: [-150, 340 + raise * 270, 100], u: [300, 0, 0], v: [0, -270, 0] }, 340);
    if (c) items.push({ ...c, hit: raise < 0.5 });
  }
  items.push({ el: $('arch'), o: [-190, 400, 110], u: [380, 0, 0], v: [0, -420, 0], hit: true });
  items.push({ el: $('play'), o: [-170, -34, 118], u: [340, 0, 0], v: [0, -108, 0], hit: true });
  return { items, more: !!change || !!bubble || (raising && raise < 1) || at.boat != null || Object.values(hops).some((h) => now - h < 450) || Math.abs(yawTo - yaw) > 0.02 };
}
const stage = paperStage(canvas, {
  camera, light: [-0.5, 0.8, 0.9], status: $('status'), name: 'toy-theatre',
  frame({ dt, now, W, H }) {
    if (raising) raise = Math.min(1, raise + dt / (reduced.matches ? 0.2 : 2.2));
    yaw += (yawTo - yaw) * (1 - Math.exp(-dt * 6));
    const D = 1000, y = yaw * DEG, p = 8 * DEG;
    camera.eye = [D * Math.sin(y) * Math.cos(p), 118 + D * Math.sin(p), 60 + D * Math.cos(y) * Math.cos(p)];
    const dist = len(sub(camera.eye, camera.at)) - 50;
    camera.fov = Math.max(2 * Math.atan(292 / dist), 2 * Math.atan((200 / dist) * H / W)) / DEG;
    return order(now);
  },
});
stage.sheet($('floor'), $('drop1'), $('drop2'), $('drop3'), ...PIECES.map($), $('rod'), $('bubble'), $('curtain'), $('arch'), $('play'));
// #endregion stage

// Tilt the phone, or drag across the theatre where there's nothing to press, to look into the stage from the side.
addEventListener('deviceorientation', (e) => {
  if (e.gamma == null || drag) return;
  base ??= e.gamma;
  yawTo = Math.max(-14, Math.min(16, 7 + (e.gamma - base) * 0.5));
  stage.wake();
});
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest('a, button')) drag = { x: e.clientX, from: yawTo, id: e.pointerId }; });
canvas.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) { yawTo = Math.max(-16, Math.min(16, drag.from - (e.clientX - drag.x) * 0.12)); stage.wake(); } });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (drag?.id === e.pointerId) drag = null; });
if (!supported) $('support').textContent = 'This browser has no HTML-in-canvas API for WebGL, so the theatre is shown as plain HTML.';
window.__theatre = { stage, pose, go, get scene() { return cur; }, get change() { return change; }, get raise() { return raise; }, set raise(v) { raise = v; raising = true; stage.wake(); }, set yaw(v) { yaw = yawTo = v; stage.wake(); }, set dur(v) { DUR = v; } };

// ---------------------------------------------------------------- live checks
/** A small same-origin frame to navigate, so the checks never change this page's address. */
async function benchFrame() {
  const f = document.createElement('iframe');
  f.style.cssText = 'width:10px;height:10px;border:0';
  const loaded = new Promise((r) => f.addEventListener('load', r, { once: true }));
  // A srcdoc frame resolves '#scene=2' against this page's address, so it would be a cross-document
  // navigation that can't be intercepted. The page's own page.json is a same-origin document of its own.
  f.src = new URL('page.json', location.href).href;
  testStage().append(f);
  await loaded;
  return f;
}
const tests = [
  { name: 'A same-document navigation can be held until a stage change has finished', expect: 'pass', why: 'In a frame of its own, catch a navigation to #scene=2 with the Navigation API and give intercept() a handler that takes 300 ms. Check the address changes straight away and that finished only settles after the handler',
    run: async () => {
      const f = await benchFrame(), w = f.contentWindow;
      try {
        need('navigation' in w, 'This browser has no Navigation API.');
        let hashInHandler = '';
        w.navigation.addEventListener('navigate', (e) => { if (e.hashChange && e.canIntercept) e.intercept({ handler: async () => { hashInHandler = w.location.hash; await new Promise((r) => setTimeout(r, 300)); } }); });
        const t0 = performance.now(), nav = w.navigation.navigate('#scene=2');
        await nav.committed;
        const atCommit = performance.now() - t0;
        await nav.finished;
        const took = performance.now() - t0;
        return need(hashInHandler === '#scene=2' && took >= 290 && atCommit < 100, `The address was ${hashInHandler || 'unchanged'} when the handler ran, committed after ${atCommit.toFixed(0)} ms, finished after ${took.toFixed(0)} ms.`);
      } finally { f.remove(); }
    } },
  { name: 'Back comes through the same event and can be held the same way', expect: 'pass', why: 'In the same kind of frame, go to #scene=2 and #scene=3, then call navigation.back(). Check the navigate event is a traverse, that it can be intercepted, and where it goes',
    run: async () => {
      const f = await benchFrame(), w = f.contentWindow;
      try {
        need('navigation' in w, 'This browser has no Navigation API.');
        const seen = [];
        w.navigation.addEventListener('navigate', (e) => { seen.push(`${e.navigationType} ${new URL(e.destination.url).hash}${e.canIntercept ? '' : ' (no intercept)'}`); if (e.hashChange && e.canIntercept) e.intercept({ handler: () => new Promise((r) => setTimeout(r, 50)) }); });
        await w.navigation.navigate('#scene=2').finished;
        await w.navigation.navigate('#scene=3').finished;
        await w.navigation.back().finished;
        return need(seen[2] === 'traverse #scene=2' && w.location.hash === '#scene=2', `Events: ${seen.join(', ')}. The frame ended on ${w.location.hash}.`);
      } finally { f.remove(); }
    } },
  { name: 'A press finds a character through the hole in the arch and the arch where it covers the character', expect: 'pass', why: 'A 2D canvas with a button behind a sheet that has a square hole cut with clip-path evenodd, their hit boxes set button first. The button is moved half behind the edge of the hole, like a character going off. Press its two halves',
    run: async () => {
      const cv = document.createElement('canvas'); cv.setAttribute('content', 'drawable'); cv.setAttribute('layoutsubtree', ''); cv.style.cssText = 'width:200px;height:200px;display:block';
      cv.innerHTML = '<button drawable style="width:40px;height:40px;padding:0;border:0;background:#c63">a</button><div drawable style="width:200px;height:200px;background:#a3202a;clip-path:path(evenodd,\'M0 0H200V200H0Z M50 50V150H150V50Z\')"></div>';
      testStage().append(cv); cv.getContext('2d');
      const [actor, arch] = cv.children;
      await tick(); await tick();
      const r = cv.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(r.left + x, r.top + y);
      const place = (x) => { cv.updateElementGeometry(actor, { canvasTransform: new DOMMatrix().translate(x, 80) }); cv.updateElementGeometry(arch, { canvasTransform: new DOMMatrix() }); actor.toggleAttribute('data-hit'); arch.toggleAttribute('data-hit'); };
      place(80); const centre = at(100, 100);
      place(130); const inHole = at(140, 100), behind = at(160, 100);
      const name = (el) => (el === actor ? 'the character' : el === arch ? 'the arch' : el?.tagName ?? 'nothing');
      return need(centre === actor && inHole === actor && behind === arch, `On stage: ${name(centre)}. Half off, in the opening: ${name(inHole)}. Half off, behind the arch: ${name(behind)}.`);
    } },
  { name: 'A piece leaving keeps moving out of the opening and is gone by the end', expect: 'pass', why: 'Work out the change from scene 2 to scene 3 at 21 steps. The Piggy-wig is only in scene 2, so it should be on stage at the start, further right at every step until it goes, and not there at the end',
    run: async () => {
      const xs = []; for (let i = 0; i <= 20; i++) xs.push(pose(2, 3, i / 20).at.pig?.x ?? null);
      const gone = xs.indexOf(null), moving = xs.slice(0, gone).every((x, i, a) => i === 0 || x >= a[i - 1]);
      return need(xs[0] === 88 && gone > 0 && moving && xs.slice(gone).every((x) => x === null), `Start x ${xs[0]}, gone at step ${gone} of 20 (t = ${(gone / 20).toFixed(2)}), last x on stage ${xs[gone - 1]?.toFixed(0)}.`);
    } },
];
runTests($('tests'), tests);
