// A model village whose shopfronts are the sections of a page. Scrolling the page drives a train round the
// village and the camera rides behind it. Tab to a control and the train takes you to its building, and a copy
// of the control rides along in the open wagon.
import { banner, runTests } from '/shared/support.js';
import { mount, put, supported, reducedMotion } from '/lib/stage-2d.js';
import { need, drawn, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('village'), ride = $('ride'), status = $('status');
const fronts = [...canvas.querySelectorAll('.front')];
const KX = 0.34, KZ = 0.5;                          // how far up and right one unit of depth goes on the screen

// #region world
// The village in its own units (one unit is one CSS pixel at zoom 1). X goes east, Z goes north, Y goes up.
// A building's front is its south wall, which faces you, and that wall is one section of the page.
const P = (X, Z, Y = 0) => [X + Z * KX, -Z * KZ - Y];
const B = (o) => ({ d: 120, roof: 'gable', rh: 46, wall: '#e9dcc4', side: '#c9b593', tile: '#a5432f', ...o });
const buildings = [
  B({ name: 'station', X: 70, Z: 730, w: 230, h: 150, roof: 'flat', wall: '#2f5d50', side: '#24473d', tile: '#5b3a29' }),
  B({ name: 'post', X: 360, Z: 730, w: 200, h: 150, wall: '#c8382f', side: '#9b2a23', tile: '#4a4a52' }),
  B({ name: 'bakery', X: 620, Z: 740, w: 190, h: 140, wall: '#f2d9a4', side: '#d4b67b', tile: '#7c4a2a' }),
  B({ name: 'church', X: 110, Z: 180, w: 200, h: 170, wall: '#d8d2c4', side: '#b3ab98', tile: '#5f6470', roof: 'spire', d: 160 }),
  B({ name: 'pub', X: 420, Z: 180, w: 220, h: 150, wall: '#f4efe3', side: '#cfc6b0', tile: '#2f2f35' }),
  B({ name: 'school', X: 700, Z: 190, w: 210, h: 150, wall: '#b8623c', side: '#8f4a2c', tile: '#6a2f22', roof: 'flat' }),
];
buildings.forEach((b, i) => { b.el = fronts[i]; });
const trees = [[330, 760], [590, 770], [900, 760], [-20, 760], [340, 120], [660, 110], [960, 140], [980, 330], [-20, 330], [300, 940], [560, 950], [880, 930], [520, 420]];
const pond = { X: 160, Z: 900, r: 60 };
// The track: a rounded rectangle round the village, as a list of points with the distance along it.
const track = (() => {
  const pts = [], x0 = -90, x1 = 1080, z0 = 30, z1 = 580, r = 130;
  const corner = (cx, cz, a0) => { for (let i = 0; i <= 12; i++) { const a = a0 + (i / 12) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  corner(x1 - r, z0 + r, -Math.PI / 2); corner(x1 - r, z1 - r, 0); corner(x0 + r, z1 - r, Math.PI / 2); corner(x0 + r, z0 + r, Math.PI);
  pts.push(pts[0]);
  let len = 0; const at = [0];
  for (let i = 1; i < pts.length; i++) { len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); at.push(len); }
  return { pts, at, len };
})();
function along(s) {                                 // a point and heading on the track, s in 0..1 round the loop
  const d = ((s % 1) + 1) % 1 * track.len;
  let i = 1; while (track.at[i] < d) i++;
  const [ax, az] = track.pts[i - 1], [bx, bz] = track.pts[i], k = (d - track.at[i - 1]) / (track.at[i] - track.at[i - 1]);
  return { X: ax + (bx - ax) * k, Z: az + (bz - az) * k, a: Math.atan2(bz - az, bx - ax) };
}
// A line that runs alongside the track, `off` units to one side of its middle all the way round.
const side = (off, up = 0) => track.pts.map(([x, z], i, all) => {
  const n = all.length - 1, [ax, az] = all[(i - 1 + n) % n], [bx, bz] = all[(i + 1) % n], l = Math.hypot(bx - ax, bz - az);
  return P(x - ((bz - az) / l) * off, z + ((bx - ax) / l) * off, up);
});
const COUNT = Math.round(track.len / 15);
const sleepers = Array.from({ length: COUNT }, (_, i) => {
  const p = along(i / COUNT), x = -Math.sin(p.a) * 16, z = Math.cos(p.a) * 16;
  return [P(p.X + x, p.Z + z), P(p.X - x, p.Z - z)];
});
const bed = [...side(21), ...side(-21).reverse()];
const rails = [[3.5, '#6f7378', 0], [2.2, '#e3e7eb', 2]].flatMap(([w, c, up]) => [-9, 9].map((off) => ({ w, c, pts: side(off, up) })));
// Where on the loop the train is closest to each building's front door.
for (const b of buildings) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < 400; i++) { const p = along(i / 400), e = Math.hypot(p.X - (b.X + b.w / 2), p.Z - (b.Z - 120)); if (e < bd) { bd = e; best = i / 400; } }
  b.s = best;
}
// #endregion world

// #region draw
const poly = (ctx, pts, fill) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
function building(ctx, b) {
  const { X, Z, w, h, d } = b, dx = d * KX, dy = -d * KZ;
  const [fx, fy] = P(X, Z);
  // east wall, then the roof, then the front, which is the section's own picture
  poly(ctx, [[fx + w, fy], [fx + w + dx, fy + dy], [fx + w + dx, fy + dy - h], [fx + w, fy - h]], b.side);
  if (b.roof === 'gable') {
    const rx = fx + w / 2, ry = fy - h - b.rh;
    poly(ctx, [[fx, fy - h], [rx, ry], [rx + dx, ry + dy], [fx + dx, fy - h + dy]], shade(b.tile, 0.85));
    poly(ctx, [[rx, ry], [fx + w, fy - h], [fx + w + dx, fy - h + dy], [rx + dx, ry + dy]], b.tile);
    poly(ctx, [[fx - 4, fy - h + 2], [rx, ry - 3], [fx + w + 4, fy - h + 2]], shade(b.tile, 1.15));
  } else if (b.roof === 'flat') {
    poly(ctx, [[fx, fy - h], [fx + w, fy - h], [fx + w + dx, fy - h + dy], [fx + dx, fy - h + dy]], b.tile);
  } else {                                           // a church: tower at the back with a spire
    poly(ctx, [[fx, fy - h], [fx + w, fy - h], [fx + w + dx, fy - h + dy], [fx + dx, fy - h + dy]], shade(b.tile, 0.9));
    const tx = fx + w * 0.3 + dx * 0.6, ty = fy - h + dy * 0.6;
    poly(ctx, [[tx, ty], [tx + 70, ty], [tx + 70, ty - 90], [tx, ty - 90]], b.wall);
    poly(ctx, [[tx + 70, ty], [tx + 92, ty - 14], [tx + 92, ty - 104], [tx + 70, ty - 90]], b.side);
    poly(ctx, [[tx - 4, ty - 90], [tx + 74, ty - 90], [tx + 46, ty - 200]], b.tile);
    poly(ctx, [[tx + 74, ty - 90], [tx + 96, ty - 104], [tx + 46, ty - 200]], shade(b.tile, 0.75));
    ctx.save(); ctx.translate(tx + 35, ty - 55); ctx.rotate(Math.sin(bell) * 0.5);
    ctx.fillStyle = '#c9a23a'; ctx.beginPath(); ctx.moveTo(-9, 12); ctx.quadraticCurveTo(-9, -8, 0, -9); ctx.quadraticCurveTo(9, -8, 9, 12); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  put(ctx, b.el, fx, fy - h, w, h);
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))); return `rgb(${c})`; }
function tree(ctx, X, Z, t) {
  const [x, y] = P(X, Z), sway = Math.sin(t * 0.8 + X) * 1.5;
  ctx.fillStyle = 'rgba(30,50,20,0.25)'; ctx.beginPath(); ctx.ellipse(x + 10, y - 2, 26, 9, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#6b4a2b'; ctx.fillRect(x - 4, y - 34, 8, 34);
  const g = ctx.createRadialGradient(x - 8 + sway, y - 70, 4, x + sway, y - 58, 34);
  g.addColorStop(0, '#8cc44f'); g.addColorStop(1, '#2f6b2a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + sway, y - 60, 32, 0, 7); ctx.fill();
}
function ground(ctx) {
  ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = '#4f7f2a';
  for (let i = 0; i < 420; i++) { const X = (i * 97) % 1800 - 400, Z = (i * 211) % 1500 - 200; const [x, y] = P(X, Z); ctx.fillRect(x, y, 14, 4); }
  ctx.restore();
  // the road between the two rows of buildings
  poly(ctx, [P(-300, 615), P(1300, 615), P(1300, 690), P(-300, 690)], '#8d8a84');
  ctx.strokeStyle = '#f2efe6'; ctx.lineWidth = 3; ctx.setLineDash([18, 16]); ctx.beginPath(); ctx.moveTo(...P(-300, 652)); ctx.lineTo(...P(1300, 652)); ctx.stroke(); ctx.setLineDash([]);
  const [px, py] = P(pond.X, pond.Z);
  ctx.fillStyle = '#4b8fb8'; ctx.beginPath(); ctx.ellipse(px, py, pond.r * 1.2, pond.r * KZ, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(px - 10, py - 6, 30, 8, 0, 0.3, 2.4); ctx.stroke();
  // The track: ballast, sleepers, then two rails. Each is laid out in the village and then projected, so the rails
  // stay the same distance apart round the corners.
  poly(ctx, bed, '#9a8f80');
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#5b4330'; ctx.lineWidth = 4.5; ctx.beginPath();
  for (const [a, b] of sleepers) { ctx.moveTo(...a); ctx.lineTo(...b); }
  ctx.stroke();
  for (const { w, c, pts } of rails) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((q, n) => (n ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); ctx.stroke(); }
}
// A wagon or the engine: a box on the track. Its corners are worked out in the village and projected, and only
// the faces turned towards you are filled.
function carriage(ctx, s, kind, t) {
  const p = along(s), f = [Math.cos(p.a), Math.sin(p.a)], r = [-f[1], f[0]], L = 32, Wd = 14, hgt = kind === 'engine' ? 34 : 16;
  const col = kind === 'engine' ? '#1f4e8c' : '#b83b2e';
  const at = (a, b, y) => P(p.X + f[0] * a + r[0] * b, p.Z + f[1] * a + r[1] * b, y + 6);
  const foot = [[L, Wd], [L, -Wd], [-L, -Wd], [-L, Wd]];
  const [cx, cy] = P(p.X, p.Z);
  ctx.fillStyle = 'rgba(20,20,20,0.25)'; ctx.beginPath(); ctx.ellipse(cx + 4, cy + 2, 40, 14, 0, 0, 7); ctx.fill();
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const [a1, b1] = foot[i], [a2, b2] = foot[(i + 1) % 4];
    const nx = f[0] * (a1 + a2) + r[0] * (b1 + b2), nz = f[1] * (a1 + a2) + r[1] * (b1 + b2);
    if (nx * 0.55 - nz <= 0) continue;               // turned away from the camera, which looks from the south east
    faces.push({ pts: [at(a1, b1, 0), at(a2, b2, 0), at(a2, b2, hgt), at(a1, b1, hgt)], light: 0.75 + 0.25 * Math.max(0, -nz) / Math.hypot(nx, nz) });
  }
  for (const fc of faces) poly(ctx, fc.pts, shade(col, fc.light));
  const top = foot.map(([a, b]) => at(a, b, hgt));
  poly(ctx, top, kind === 'wagon2' ? '#5a3a25' : shade(col, 1.25));
  if (kind === 'engine') {
    const [sx, sy] = at(L * 0.6, 0, hgt);
    ctx.fillStyle = '#222'; ctx.fillRect(sx - 5, sy - 16, 10, 16);
    for (let i = 0; i < 4; i++) { const k = ((t * 0.9 + i / 4) % 1); ctx.globalAlpha = 0.5 * (1 - k); ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(sx - k * 26 * f[0], sy - 22 - k * 50, 6 + k * 14, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    driver(ctx, ...at(-L * 0.45, 0, hgt), t);
  }
  const xs = top.map((q) => q[0]), ys = top.map((q) => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys) + 4, w: Math.max(...xs) - Math.min(...xs) };
}
// The driver stands at the back of the engine. Wave and you get a wave back, and a blast of steam from the whistle.
let waved = -9;
function driver(ctx, x, y, t) {
  const k = Math.max(0, 1 - (t - waved) / 3), up = Math.min(1, k * 5), swing = Math.sin(t * 13) * 0.55 * up;
  const a = -0.9 + up * 2.6 + swing, hx = x + 6 + Math.cos(a) * 14, hy = y - 17 - Math.sin(a) * 14;
  ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#20304a';
  ctx.fillStyle = '#20304a'; ctx.beginPath(); ctx.roundRect(x - 7, y - 21, 14, 21, 4); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 5, y - 17); ctx.lineTo(hx, hy); ctx.stroke();
  ctx.fillStyle = '#e8b48c'; ctx.beginPath(); ctx.arc(hx, hy, 3.4, 0, 7); ctx.arc(x, y - 27, 6.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#c8382f'; ctx.fillRect(x - 7, y - 22, 14, 3);
  ctx.fillStyle = '#15161a'; ctx.beginPath(); ctx.arc(x, y - 29, 7, Math.PI, 0); ctx.fill(); ctx.fillRect(x - 8, y - 30, 18, 2.5);
  if (k > 0.4) for (let i = 0; i < 7; i++) { const q = ((1 - k) * 3 + i / 7) % 1; ctx.globalAlpha = 0.75 * (1 - q); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 14 + q * 22 + Math.sin(i * 9) * 5, y - 22 - q * 46, 3 + q * 9, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
}
// #endregion draw

// #region ride
// The page's own scroll is the throttle. The canvas sticks while its tall parent scrolls past, and how far
// through the parent you are is how far round the loop the train is.
let progress = 0, shown = 0, bell = 0, bellV = 0, focusEl = null, follow = false, cam = null;
const through = () => {
  const r = ride.getBoundingClientRect(), run = r.height - canvas.offsetHeight;
  return run > 0 ? Math.min(1, Math.max(0, -r.top / run)) : 0;
};
const stage = mount(canvas, (ctx, W, H, now) => {
  const t = now / 1000;
  progress = through();
  shown += (progress - shown) * (reducedMotion() ? 1 : 0.12);
  const s = 0.62 + shown, train = along(s), [tx, ty] = P(train.X, train.Z);
  // Wide when the train is between buildings, closer when it's by one or you've focused a control.
  const near = Math.min(...buildings.map((b) => { const d = Math.abs(((s - b.s) % 1 + 1.5) % 1 - 0.5); return d; }));
  const close = focusEl && follow ? 1 : Math.max(0, 1 - near / 0.05);
  const zTarget = (W / 560) + (W / 330 - W / 560) * close, [mx, my] = P(500, 480, 60);
  const want = { x: tx + (mx - tx) * 0.3, y: ty - 70 + (my - ty) * 0.3, z: zTarget };
  cam = cam ? { x: cam.x + (want.x - cam.x) * 0.12, y: cam.y + (want.y - cam.y) * 0.12, z: cam.z + (want.z - cam.z) * 0.06 } : want;
  const zoom = cam.z;
  bellV += (-bell * 30 - bellV * 1.6) / 60; bell += bellV / 60;
  ctx.fillStyle = '#7fae4a'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H * 0.58); ctx.scale(zoom, zoom); ctx.translate(-cam.x, -cam.y);
  ground(ctx);
  // Paint from the back of the village to the front, with the train slotted in at its depth.
  const items = [
    ...buildings.map((b) => ({ z: b.Z + b.d / 2, draw: () => building(ctx, b) })),
    ...trees.map(([X, Z]) => ({ z: Z, draw: () => tree(ctx, X, Z, t) })),
  ];
  let wagon = null;
  for (let k = 0; k < 3; k++) { const ss = s - k * 0.028, p = along(ss); items.push({ z: p.Z, draw: () => { const r = carriage(ctx, ss, k === 0 ? 'engine' : k === 2 ? 'wagon2' : 'wagon', t); if (k === 2) wagon = r; } }); }
  items.sort((a, b) => b.z - a.z).forEach((i) => i.draw());
  // #region wagon
  // A copy of the focused control rides in the last, open wagon. It's drawn from a piece of its section's picture.
  // A draw from a piece moves the section's whole hit region, so the section is drawn again, into an empty clip,
  // to put its hit region back on the building.
  if (focusEl && wagon) {
    const b = buildings.find((x) => x.el.contains(focusEl)), sx = offsetIn(focusEl, b.el);
    const sc = Math.min(1.4, 70 / focusEl.offsetWidth), bob = Math.sin(t * 9) * 1.5;
    try { ctx.drawElementImage(b.el, sx.x, sx.y, focusEl.offsetWidth, focusEl.offsetHeight, wagon.x - 2, wagon.y - focusEl.offsetHeight * sc + bob, focusEl.offsetWidth * sc, focusEl.offsetHeight * sc); } catch {}
    const [fx, fy] = P(b.X, b.Z);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip(); put(ctx, b.el, fx, fy - b.h, b.w, b.h); ctx.restore();
  }
  // #endregion wagon
  ctx.restore();
  tiltShift(ctx, W, H);
  return true;
});
const offsetIn = (el, root) => { let x = 0, y = 0; for (let e = el; e && e !== root; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y }; };
// #endregion ride

// #region tilt
// The miniature look: the top and bottom of the picture are blurred, the middle band is sharp. The blur is done
// on a small plain copy of the canvas (never a drawable one), drawn back over the bands.
const copy = document.createElement('canvas'), cctx = copy.getContext('2d');
function tiltShift(ctx, W, H) {
  const k = 0.5, w = Math.round(W * k), h = Math.round(H * k);
  if (copy.width !== w) copy.width = w;
  if (copy.height !== h) copy.height = h;
  cctx.drawImage(canvas, 0, 0, w, h);
  for (const [y0, y1, blur] of [[0, 0.16, 3], [0.16, 0.3, 1.2], [0.82, 0.92, 1.2], [0.92, 1, 3]]) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, H * y0, W, H * (y1 - y0) + 1); ctx.clip();
    ctx.filter = `blur(${blur}px)`; ctx.drawImage(copy, 0, 0, W, H); ctx.restore();
  }
  const v = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.3, W / 2, H * 0.55, H * 0.8);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,20,10,0.35)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}
// #endregion tilt

// #region focus
// Focus a control and the train goes to its building. The train is driven by the page's scroll, so going there
// means scrolling the page to the point in the ride that matches the building. That's only for the keyboard: if you
// pressed the control you could already see it, and it mustn't move from under your finger.
let pressed = false;
document.addEventListener('pointerdown', () => { pressed = true; }, { capture: true });
document.addEventListener('keydown', () => { pressed = false; }, { capture: true });
canvas.addEventListener('focusin', (e) => {
  const b = buildings.find((x) => x.el.contains(e.target));
  if (!b) return;
  focusEl = e.target; follow = !pressed;
  if (!follow) return;
  let p = b.s - 0.62; p = ((p % 1) + 1) % 1;
  const r = ride.getBoundingClientRect(), run = r.height - canvas.offsetHeight;
  window.scrollTo({ top: window.scrollY + r.top + p * run, behavior: reducedMotion() ? 'auto' : 'smooth' });
  status.textContent = `The train is going to the ${b.name}.`;
});
canvas.addEventListener('focusout', () => { setTimeout(() => { if (!canvas.contains(document.activeElement)) focusEl = null; }, 0); });
$('wave').addEventListener('click', () => { waved = performance.now() / 1000; status.textContent = 'The driver waved back.'; });
$('bell').addEventListener('click', () => { bellV += 9; status.textContent = 'The bell rang.'; });
$('post').addEventListener('click', () => { const v = $('card').value.trim(); status.textContent = v ? `Posted: "${v}".` : 'Write something on the postcard first.'; });
// #endregion focus

// #region checks
const tests = [
  { name: 'A section drawn at a scale takes presses where it is drawn', expect: 'pass', why: 'The camera zooms the whole village, shopfronts included.',
    run: async () => { const f = await drawn('<button drawable style="margin:0;width:100px;height:40px">Ring</button>', 300, 160, (k) => { k.ctx.setTransform(1.5, 0, 0, 1.5, 60, 40); k.ctx.drawElementImage(k.el, 0, 0, 100, 40); k.ctx.resetTransform(); }); const b = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 60 + 140, b.top + 40 + 50); return need(hit === f.el, `At the far end of the scaled button: ${hit?.localName ?? 'nothing'}.`); } },
  { name: 'A draw from a piece of an element moves its whole hit region', expect: 'pass', why: 'The wagon draws a piece of a section. This is why the section is drawn again afterwards.',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:120px;height:60px"><button style="width:120px;height:60px">Piece</button></div>', 300, 160, (k) => { k.ctx.drawElementImage(k.el, 0, 0, 120, 60); k.ctx.drawElementImage(k.el, 0, 0, 60, 30, 200, 100, 60, 30); }); const b = f.cv.getBoundingClientRect(), home = document.elementFromPoint(b.left + 100, b.top + 50); return need(home?.closest?.('[drawable]') !== f.el, `At the full draw's far corner after the piece was drawn: ${home?.localName ?? 'nothing'}.`); } },
  { name: 'Drawing it again into an empty clip puts the hit region back', expect: 'pass', why: 'An invisible full draw after the piece.',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:120px;height:60px"><button style="width:120px;height:60px">Piece</button></div>', 300, 160, (k) => { k.ctx.drawElementImage(k.el, 0, 0, 120, 60); k.ctx.drawElementImage(k.el, 0, 0, 60, 30, 200, 100, 60, 30); k.ctx.save(); k.ctx.beginPath(); k.ctx.rect(0, 0, 0, 0); k.ctx.clip(); k.ctx.drawElementImage(k.el, 0, 0, 120, 60); k.ctx.restore(); }); const b = f.cv.getBoundingClientRect(), home = document.elementFromPoint(b.left + 100, b.top + 50); return need(home?.closest?.('[drawable]') === f.el, `At the far corner: ${home?.localName ?? 'nothing'}.`); } },
  { name: 'ctx.filter blurs a plain copy of the canvas', expect: 'pass', why: 'The tilt-shift bands are a blurred copy.',
    run: async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 10; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(20, 0, 20, 10); const d = document.createElement('canvas'); d.width = 40; d.height = 10; const h = d.getContext('2d', { willReadFrequently: true }); h.filter = 'blur(3px)'; h.drawImage(c, 0, 0); const a = h.getImageData(17, 5, 1, 1).data[3]; return need(a > 10 && a < 245, `Alpha 3 px outside the edge after the blur: ${a}.`); } },
];
runTests($('tests'), supported ? tests : []);
// #endregion checks
