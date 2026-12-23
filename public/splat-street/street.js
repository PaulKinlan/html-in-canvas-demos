// A street made of Gaussian splats, generated in the page, for /splat-street/.
//
// It stands in for a captured or generated splat (a phone scan, a World Labs Marble export):
// no file to license, and ?splat=<url of a .spz, .ply, .splat or .sog> swaps in any other.
// Surfaces are sampled into small flat splats with late-afternoon sunlight, sky light and cast
// shadows baked into their colour, the way a capture bakes in the light it was taken in.
//
// The street comes in two parts, so presses stay cheap. 'occluders' is everything that can
// stand between you and a sign (lamp posts, trees, awnings, street furniture): the page
// raycasts it on every press. 'scenery' is the road, the facades, the sea and the lights
// strung over the street: none of it can be in front of a sign, so the page doesn't raycast it.
import * as THREE from 'three';

const V3 = THREE.Vector3;

// Whole-number hash, so the noise is the same on every GPU and CPU.
function hash(x, y, z = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Smooth value noise from the hash, for stains and weathering. */
function vnoise(x, y, k = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, k), b = hash(ix + 1, iy, k), c = hash(ix, iy + 1, k), d = hash(ix + 1, iy + 1, k);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export const STREET = { halfRoad: 4, pavement: 2, facade: 6, start: 6, end: -58 };
export const LAMPS = [-6, -14, -22, -30, -38, -46].flatMap((z) => [[4.6, z], [-4.6, z - 4]]);
export const TREES = [[-5.2, -19.5], [5.2, -41]];

/** The buildings along each side, from the near end: width, colour, wall, storeys, ground floor. */
const BUILDINGS = {
  right: [
    { w: 8, c: '#e4d8c0', wall: 'render', st: 3, door: 3.4 },
    { w: 9, c: '#a5563c', wall: 'brick', st: 4, shop: 'bakery', shopC: '#6b2a1b' },
    { w: 10, c: '#8796ab', wall: 'render', st: 3, shop: 'cafe', shopC: '#24473d' },
    { w: 9, c: '#dcb562', wall: 'render', st: 3, door: 7.0 },
    { w: 11, c: '#8f4a3a', wall: 'brick', st: 4, door: 5.0 },
    { w: 9, c: '#ece6d8', wall: 'render', st: 3, door: 1.2 },
    { w: 8, c: '#93a487', wall: 'render', st: 3, door: 3.0 },
  ],
  left: [
    { w: 10, c: '#b9c7cc', wall: 'render', st: 3, door: 1.4 },
    { w: 9, c: '#7b4b36', wall: 'brick', st: 4, shop: 'books', shopC: '#1e2c4f' },
    { w: 8, c: '#e9cfad', wall: 'render', st: 3, door: 3.4 },
    { w: 11, c: '#9a6b55', wall: 'brick', st: 4, door: 4.6 },
    { w: 9, c: '#dbd5c7', wall: 'render', st: 3, door: 1.3 },
    { w: 10, c: '#c08d5f', wall: 'render', st: 4, door: 4.4 },
    { w: 8, c: '#cbbcd9', wall: 'render', st: 3, door: 3.2 },
  ],
};
const GROUND_FLOOR = 3.9, STOREY = 3.0;
const heightOf = (b) => GROUND_FLOOR + (b.st - 1) * STOREY;
const SPANS = {}; // side -> [{ z0, z1, h }]
for (const [side, list] of Object.entries(BUILDINGS)) {
  let z = STREET.start;
  SPANS[side] = list.map((b) => { const s = { z0: z, z1: z - b.w, h: heightOf(b) + 0.9 }; z -= b.w; return s; });
}
function roofAt(side, z) {
  const spans = SPANS[side];
  if (z > STREET.start) return spans[0].h;
  for (const s of spans) if (z <= s.z0 && z > s.z1) return s.h;
  return 0;
}

// ------------------------------------------------------------------ light

// Late afternoon: the sun is low, ahead of you and to the left as you look down the street
// towards the harbour. The left-hand buildings throw most of the road into shade; the
// right-hand facades are in sun.
export const SUN = new V3(-0.45, 0.6, -0.66).normalize();
const SUN_C = new THREE.Color(1.0, 0.78, 0.55).multiplyScalar(2.3);
const SKY_C = new THREE.Color(0.42, 0.55, 0.82).multiplyScalar(0.62);
const BOUNCE_C = new THREE.Color(0.7, 0.55, 0.4).multiplyScalar(0.22);

let blockers = { signs: [], awnings: [] };

/** How much sun reaches a point: 0 in shadow, 1 in full sun. */
function sunAt(p) {
  // The row of buildings on the left, which the sun is behind.
  if (p.x > -STREET.facade + 0.01) {
    const t = (-STREET.facade - p.x) / SUN.x;
    if (p.y + t * SUN.y < roofAt('left', p.z + t * SUN.z)) return 0;
  }
  // Lamp posts: the shaft as a vertical line.
  const sxz = SUN.x * SUN.x + SUN.z * SUN.z;
  for (const [lx, lz] of LAMPS) {
    const t = ((lx - p.x) * SUN.x + (lz - p.z) * SUN.z) / sxz;
    if (t <= 0) continue;
    const y = p.y + t * SUN.y;
    const dx = p.x + t * SUN.x - lx, dz = p.z + t * SUN.z - lz;
    if (y < 4.3 && dx * dx + dz * dz < (y < 0.6 ? 0.017 : 0.0055)) return 0;
  }
  // Tree crowns let some sun through in flecks; trunks block it.
  for (const [tx, tz] of TREES) {
    const cx = tx - p.x, cy = 3.9 - p.y, cz = tz - p.z;
    const b = cx * SUN.x + cy * SUN.y + cz * SUN.z;
    if (b > 0 && cx * cx + cy * cy + cz * cz - b * b < 1.7 * 1.7) return hash(Math.floor(p.x * 7), Math.floor(p.y * 7 + p.z * 7)) < 0.18 ? 0.8 : 0.05;
    const u = ((tx - p.x) * SUN.x + (tz - p.z) * SUN.z) / sxz;
    const ex = p.x + u * SUN.x - tx, ez = p.z + u * SUN.z - tz;
    if (u > 0 && p.y + u * SUN.y < 2.5 && ex * ex + ez * ez < 0.025) return 0;
  }
  // Signs standing off the wall, and awnings over the shops.
  for (const r of blockers.signs) {
    const t = r.axis === 'x' ? (r.at - p.x) / SUN.x : (r.at - p.z) / SUN.z;
    if (t <= 0.001) continue;
    const y = p.y + t * SUN.y, h = r.axis === 'x' ? p.z + t * SUN.z : p.x + t * SUN.x;
    if (y > r.y0 && y < r.y1 && h > r.h0 && h < r.h1) return 0;
  }
  for (const a of blockers.awnings) {
    if (p.z > a.z0 + 1 || p.z < a.z1 - 3 || p.y > 3.2) continue;
    for (let t = 0.05; t < 3; t += 0.08) {
      const x = p.x + t * SUN.x, y = p.y + t * SUN.y, z = p.z + t * SUN.z;
      const off = a.sgn > 0 ? STREET.facade - x : x + STREET.facade;
      if (z < a.z0 && z > a.z1 && off > 0 && off < 1.25 && Math.abs(y - (3.15 - off * 0.42)) < 0.06) return 0;
    }
  }
  return 1;
}

const tone = (x) => 1 - Math.exp(-x * 1.25);
/** Lights an albedo (linear) at a point with a normal, and writes the display colour. */
function lit(out, albedo, n, p, ao = 1, sun = null) {
  const ndl = n.x * SUN.x + n.y * SUN.y + n.z * SUN.z;
  const s = ndl > 0 ? ndl * (sun ?? sunAt(p)) : 0;
  const sky = (0.55 + 0.45 * n.y) * ao, bounce = (0.5 - 0.5 * n.y) * ao;
  out.setRGB(
    tone(albedo.r * (SKY_C.r * sky + BOUNCE_C.r * bounce + SUN_C.r * s)),
    tone(albedo.g * (SKY_C.g * sky + BOUNCE_C.g * bounce + SUN_C.g * s)),
    tone(albedo.b * (SKY_C.b * sky + BOUNCE_C.b * bounce + SUN_C.b * s)),
  );
  // Spark draws a splat's colour as it is given, so convert from linear for display.
  return out.convertLinearToSRGB();
}
/** A colour that gives its own light (a bulb, a lit lantern, a reflection): no shading. */
function glow(out, linear, k = 1) {
  out.setRGB(tone(linear.r * k), tone(linear.g * k), tone(linear.b * k));
  return out.convertLinearToSRGB();
}

// ------------------------------------------------------------------ sampling

/**
 * Fills a PackedSplats with one part of the street ('scenery' or 'occluders'). `density`
 * scales the number of splats. `signs` are the sign rectangles, for their shadows on the wall:
 * { axis: 'x' or 'z', at, y0, y1, h0, h1 }. Returns counts by kind.
 */
export function buildStreet(splats, density = 1, part = 'scenery', signs = []) {
  seed = part === 'scenery' ? 7 : 11;
  blockers = { signs, awnings: [] };
  const q = new THREE.Quaternion(), sc = new V3(), zAxis = new V3(0, 0, 1);
  const c = new THREE.Color(), al = new THREE.Color();
  const P = new V3(), N = new V3(), Q = new V3();
  const counts = {};
  const step = (base) => base / Math.sqrt(density);

  const put = (kind, pos, normal, size, colour, opacity = 1, flat = 0.2) => {
    q.setFromUnitVectors(zAxis, normal);
    sc.set(size, size, size * flat);
    splats.pushSplat(pos, sc, q, opacity, colour);
    counts[kind] = (counts[kind] ?? 0) + 1;
  };
  /**
   * Samples a rectangle: origin o, edges along unit vectors U and W of lengths ul and wl,
   * facing n. shadeAt(u, w, p, albedo) sets the albedo (linear) and returns 0 to skip the
   * point, 1 to light it, 2 if it gives its own light (the albedo is then the final linear
   * colour), or { ao } to light it with ambient occlusion. It may move p.
   */
  const rect = (kind, o, U, W, ul, wl, n, st, shadeAt) => {
    const cu = Math.max(1, Math.round(ul / st)), cw = Math.max(1, Math.round(wl / st));
    const du = ul / cu, dw = wl / cw, size = Math.max(du, dw) * 0.62;
    for (let i = 0; i < cu; i++) for (let j = 0; j < cw; j++) {
      const u = (i + 0.5 + (rand() - 0.5) * 0.5) * du, w = (j + 0.5 + (rand() - 0.5) * 0.5) * dw;
      P.copy(o).addScaledVector(U, u).addScaledVector(W, w);
      const r = shadeAt(u, w, P, al);
      if (!r) continue;
      if (r === 2) glow(c, al);
      else lit(c, al, n, Q.copy(P).addScaledVector(n, 0.02), r.ao ?? 1);
      put(kind, P, n, size, c);
    }
  };
  /** A solid colour. */
  const plain = (hex, aoFn) => { const a = new THREE.Color(hex); return (u, w, p, out) => { out.copy(a); return aoFn ? { ao: aoFn(u, w, p) } : 1; }; };
  /** A box with every face except those named in skip ('-x', '+y' and so on). */
  const box = (kind, x0, x1, y0, y1, z0, z1, st, shadeAt, skip = '') => {
    const faces = [
      ['-x', new V3(x0, y0, z0), new V3(0, 1, 0), new V3(0, 0, 1), y1 - y0, z1 - z0, new V3(-1, 0, 0)],
      ['+x', new V3(x1, y0, z0), new V3(0, 1, 0), new V3(0, 0, 1), y1 - y0, z1 - z0, new V3(1, 0, 0)],
      ['-y', new V3(x0, y0, z0), new V3(1, 0, 0), new V3(0, 0, 1), x1 - x0, z1 - z0, new V3(0, -1, 0)],
      ['+y', new V3(x0, y1, z0), new V3(1, 0, 0), new V3(0, 0, 1), x1 - x0, z1 - z0, new V3(0, 1, 0)],
      ['-z', new V3(x0, y0, z0), new V3(1, 0, 0), new V3(0, 1, 0), x1 - x0, y1 - y0, new V3(0, 0, -1)],
      ['+z', new V3(x0, y0, z1), new V3(1, 0, 0), new V3(0, 1, 0), x1 - x0, y1 - y0, new V3(0, 0, 1)],
    ];
    for (const [name, o, U, W, ul, wl, n] of faces) if (!skip.includes(name) && ul > 0 && wl > 0) rect(kind, o, U, W, ul, wl, n, st, shadeAt);
  };
  /** A vertical cylinder, straight or tapered. */
  const cylinder = (kind, x, z, y0, y1, r0, r1, st, hex, k = 1) => {
    const a = new THREE.Color(hex);
    for (let y = y0; y < y1; y += st) {
      const r = r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1));
      const steps = Math.max(6, Math.round((Math.PI * 2 * r) / st));
      for (let i = 0; i < steps; i++) {
        const t = ((i + rand() * 0.5) / steps) * Math.PI * 2;
        N.set(Math.cos(t), 0, Math.sin(t));
        P.set(x + N.x * r, y + rand() * st * 0.5, z + N.z * r);
        al.copy(a).multiplyScalar(k);
        lit(c, al, N, Q.copy(P).addScaledVector(N, 0.03));
        put(kind, P, N, st * 0.7, c);
      }
    }
  };
  /** A line of round splats, for wires, rods and rails. */
  const line = (kind, a, b, r, hex) => {
    const len = a.distanceTo(b), n = Math.max(2, Math.ceil(len / (r * 1.2)));
    const col = new THREE.Color(hex);
    for (let i = 0; i <= n; i++) {
      P.lerpVectors(a, b, i / n);
      lit(c, col, N.set(0, 1, 0), P);
      put(kind, P, N.set(0, 0, 1), r, c, 1, 1);
    }
  };

  if (part === 'scenery') {
    ground(); quay(); for (const side of ['right', 'left']) facades(side); festoons(); sea();
  } else {
    awnings(); lamps(); trees(); furniture(); people();
  }
  return counts;

  // ---------------------------------------------------------------- scenery

  function ground() {
    const up = new V3(0, 1, 0);
    const asphalt = new THREE.Color('#4a4b4f'), paint = new THREE.Color('#e9e3cf');
    // The road, with a slight camber, worn wheel tracks, a dashed centre line, edge lines and
    // a manhole cover.
    rect('road', new V3(-STREET.halfRoad, 0, STREET.start), new V3(1, 0, 0), new V3(0, 0, -1), STREET.halfRoad * 2, STREET.start - STREET.end, up, step(0.12), (u, w, p, out) => {
      const x = p.x, ax = Math.abs(x);
      p.y = 0.05 * (1 - (x / STREET.halfRoad) ** 2);
      out.copy(asphalt).multiplyScalar(0.85 + 0.3 * hash(Math.floor(x * 30), Math.floor(p.z * 30)) - 0.12 * vnoise(x * 0.8, p.z * 0.8, 3));
      if (Math.abs(ax - 2) < 0.45) out.multiplyScalar(0.9);
      if (ax < 0.07 && Math.floor(-p.z / 1.6) % 2 === 0) out.copy(paint);
      if (Math.abs(ax - 3.82) < 0.05) out.copy(paint).multiplyScalar(0.92);
      const m = Math.hypot(x - 1.7, p.z + 12);
      if (m < 0.32) out.set('#2b2b2d').multiplyScalar(m > 0.28 ? 0.6 : 1 + 0.25 * ((Math.floor((x - 1.7) * 18) + Math.floor(p.z * 18)) & 1));
      return { ao: ax > 3.6 ? 0.75 : 1 };
    });
    for (const sgn of [1, -1]) {
      // Kerb stones: a face towards the road.
      const kx = sgn * STREET.halfRoad;
      rect('road', new V3(kx, 0, STREET.start), new V3(0, 1, 0), new V3(0, 0, -1), 0.14, STREET.start - STREET.end, new V3(-sgn, 0, 0), step(0.05), plain('#b5afa4', (u) => 0.7 + u * 2));
      // Paving slabs with joints, darker near the wall.
      rect('pavement', new V3(Math.min(kx, sgn * STREET.facade), 0.14, STREET.start), new V3(1, 0, 0), new V3(0, 0, -1), STREET.pavement, STREET.start - STREET.end, up, step(0.09), (u, w, p, out) => {
        const ax = Math.abs(p.x), a = ax - STREET.halfRoad, b = -p.z;
        if (a < 0.22) { out.set('#bdb7ab'); return 1; }
        const su = Math.floor((a - 0.22) / 0.6), sv = Math.floor((b + su * 0.3) / 0.9);
        const fu = ((a - 0.22) / 0.6) % 1, fv = (((b + su * 0.3) / 0.9) % 1 + 1) % 1;
        out.set('#a9a294').multiplyScalar(0.9 + 0.18 * hash(su, sv, 5));
        if (fu < 0.05 || fv < 0.04) out.multiplyScalar(0.72);
        return { ao: Math.min(1, 0.55 + (STREET.facade - ax) * 0.5) };
      });
    }
  }

  function quay() {
    const up = new V3(0, 1, 0);
    // The street ends at the harbour: a stone quay, a granite edge and a railing.
    rect('quay', new V3(-14, 0.14, STREET.end), new V3(1, 0, 0), new V3(0, 0, -1), 28, 3, up, step(0.1), (u, w, p, out) => {
      out.set('#b3aa98').multiplyScalar(0.85 + 0.2 * hash(Math.floor(p.x / 0.5), Math.floor(p.z / 0.35), 9));
      return 1;
    });
    rect('quay', new V3(-14, -1.2, STREET.end - 3), new V3(1, 0, 0), new V3(0, 1, 0), 28, 1.34, new V3(0, 0, -1), step(0.1), plain('#7d7466'));
    for (let x = -12; x <= 12; x += 2) cylinder('quay', x, STREET.end - 2.8, 0.14, 1.1, 0.035, 0.035, 0.035, '#1d2226');
    for (const y of [0.6, 1.08]) line('quay', new V3(-12, y, STREET.end - 2.8), new V3(12, y, STREET.end - 2.8), 0.025, '#1d2226');
  }

  function facades(side) {
    const sgn = side === 'right' ? 1 : -1;
    const out = new V3(-sgn, 0, 0), inward = new V3(sgn, 0, 0), along = new V3(0, 0, -1), up = new V3(0, 1, 0);
    const fg = step(0.065), fu = step(0.1);
    const skipBack = sgn > 0 ? '+x' : '-x';
    let z0 = STREET.start;
    for (const b of BUILDINGS[side]) {
      const h = heightOf(b), wall = new THREE.Color(b.c), stone = new THREE.Color('#ddd5c4');
      const W = (u, y, o) => new V3(sgn * (STREET.facade - o), y, z0 - u);
      const wbox = (u0, u1, y0, y1, o0, o1, st, shadeAt, skip = skipBack) => {
        const a = W(u0, y0, o0), bb = W(u1, y1, o1);
        box('facades', Math.min(a.x, bb.x), Math.max(a.x, bb.x), y0, y1, Math.min(a.z, bb.z), Math.max(a.z, bb.z), st, shadeAt, skip);
      };
      const holes = []; // openings in the wall: { u0, u1, y0, y1, depth, kind }
      // Ground floor.
      if (b.shop) {
        holes.push({ u0: 0.7, u1: b.w - 2.1, y0: 0.65, y1: 2.75, depth: 0.1, kind: 'shop' });
        holes.push({ u0: b.w - 1.85, u1: b.w - 0.75, y0: 0, y1: 2.7, depth: 0.22, kind: 'door' });
      } else {
        holes.push({ u0: b.door, u1: b.door + 1.1, y0: 0, y1: 2.45, depth: 0.22, kind: 'door' });
        holes.push({ u0: b.door, u1: b.door + 1.1, y0: 2.55, y1: 2.95, depth: 0.12, kind: 'fanlight' });
      }
      const bays = Math.max(2, Math.round(b.w / 2.4));
      for (let i = 0; i < bays; i++) {
        const cu = ((i + 0.5) * b.w) / bays;
        if (!b.shop && Math.abs(cu - (b.door + 0.55)) > 1.3) holes.push({ u0: cu - 0.55, u1: cu + 0.55, y0: 0.95, y1: 2.6, depth: 0.14, kind: 'window', k: 0, i });
        for (let k = 1; k < b.st; k++) {
          const y0 = GROUND_FLOOR + (k - 1) * STOREY + 0.75;
          holes.push({ u0: cu - 0.52, u1: cu + 0.52, y0, y1: y0 + (k === 1 ? 1.85 : 1.6), depth: 0.15, kind: 'window', k, i });
        }
      }
      const inHole = (u, y) => holes.some((o) => u > o.u0 && u < o.u1 && y > o.y0 && y < o.y1);

      // The wall itself.
      const wallAt = (u, y, p, a) => {
        if (inHole(u, y)) return 0;
        if (b.wall === 'brick') {
          const row = Math.floor(y / 0.075), col = Math.floor((u + (row & 1) * 0.11) / 0.22);
          a.copy(wall).multiplyScalar(0.82 + 0.3 * hash(row, col, b.w));
          if (hash(row, col, 3) < 0.04) a.multiplyScalar(0.7);
        } else {
          a.copy(wall).multiplyScalar(0.9 + 0.14 * vnoise(u * 0.9, y * 0.6, b.w) - 0.08 * vnoise(u * 3, y * 0.4, 7));
          // Quoins at the corners and banded stucco on the ground floor.
          if ((u < 0.45 || u > b.w - 0.45) && Math.floor(y / 0.32) % 2 === 0 && y > GROUND_FLOOR) a.copy(stone);
          if (!b.shop && y < GROUND_FLOOR - 0.2 && (y % 0.4) < 0.035) a.multiplyScalar(0.75);
        }
        // Stone lintels over the windows.
        for (const o of holes) if (o.kind === 'window' && y > o.y1 && y < o.y1 + 0.2 && u > o.u0 - 0.08 && u < o.u1 + 0.08) a.copy(stone).multiplyScalar(0.95);
        // Shopfront: painted, with stall riser panels under the window.
        if (b.shop && y < GROUND_FLOOR - 0.15) {
          a.set(b.shopC);
          if (y < 0.65 && ((u * 2) % 1 < 0.06 || y < 0.08 || y > 0.58)) a.multiplyScalar(1.35);
        }
        // Soot and rain streaks, and darker at the foot of the wall.
        a.multiplyScalar(1 - 0.12 * vnoise(u * 2.5, y * 0.25, 11) * (y / h));
        return { ao: Math.min(1, 0.65 + y * 0.6) };
      };
      rect('facades', W(0, 0, 0), along, up, b.w, GROUND_FLOOR, out, fg, wallAt);
      rect('facades', W(0, GROUND_FLOOR, 0), along, up, b.w, h - GROUND_FLOOR, out, fu, (u, y, p, a) => wallAt(u, y + GROUND_FLOOR, p, a));

      // Openings: glass or a door set back in the wall, with reveals.
      const doorC = new THREE.Color(['#2f4a3a', '#6b2430', '#1f2f4a', '#3b3b3b', '#6e5a2e'][(hash(b.w, z0 | 0) * 5) | 0]);
      for (const o of holes) {
        const st = o.y1 <= GROUND_FLOOR ? fg : fu, ow = o.u1 - o.u0, oh = o.y1 - o.y0;
        const back = W(o.u0, o.y0, -o.depth);
        if (o.kind === 'door') {
          rect('facades', back, along, up, ow, oh, out, st, (u, y, p, a) => {
            a.copy(doorC);
            const pu = u / ow, py = y / oh;
            if (py > 0.62 && py < 0.92 && pu > 0.15 && pu < 0.85) { a.setRGB(0.05, 0.07, 0.09); return 1; }
            if (pu % 0.5 < 0.08 || py % 0.3 < 0.05) a.multiplyScalar(1.3);
            if (Math.abs(pu - 0.8) < 0.04 && Math.abs(py - 0.5) < 0.03) a.set('#d2b35a');
            return { ao: 0.75 };
          });
        } else {
          // A shop window gets finer splats, so what's on display can be made out.
          rect('facades', back, along, up, ow, oh, out, o.kind === 'shop' ? Math.min(st, step(0.035)) : st, (u, y, p, a) => glass(o, b, u / ow, y / oh, p, a));
        }
        // Reveals: the sides and top inside the opening.
        const rc = b.wall === 'brick' ? stone : wall;
        rect('facades', W(o.u0, o.y0, 0), inward, up, o.depth, oh, along.clone(), st, plain(rc, () => 0.7));
        rect('facades', W(o.u1, o.y0, 0), inward, up, o.depth, oh, along.clone().negate(), st, plain(rc, () => 0.7));
        rect('facades', W(o.u0, o.y1, 0), along, inward, ow, o.depth, new V3(0, -1, 0), st, plain(rc, () => 0.55));
        if (o.kind === 'window') {
          // A stone sill that stands out from the wall.
          wbox(o.u0 - 0.08, o.u1 + 0.08, o.y0 - 0.07, o.y0, 0, 0.09, st, plain(stone));
          // Window boxes of flowers on some first floors.
          if (o.k === 1 && hash(o.i, b.w, z0 | 0) < 0.45) flowerBox(W((o.u0 + o.u1) / 2, o.y0 + 0.02, 0.2), ow);
        }
      }

      // Bands that stand out: the shop fascia or a string course, a cornice and a parapet.
      const band = (y0, y1, o, col, st) => wbox(-0.02, b.w + 0.02, y0, y1, 0, o, st, plain(col));
      if (b.shop) {
        band(2.95, 3.7, 0.06, b.shopC, fg);
        band(3.7, 3.86, 0.2, '#e8e0cf', fg);
        for (const pu of [0.15, b.w - 0.55]) wbox(pu, pu + 0.4, 0, 2.95, 0, 0.07, fg, plain(new THREE.Color(b.shopC).multiplyScalar(1.2)));
      } else band(3.72, 3.9, 0.1, b.wall === 'brick' ? stone : new THREE.Color(b.c).multiplyScalar(1.08), fg);
      band(h, h + 0.16, 0.14, stone, fu);
      band(h + 0.16, h + 0.36, 0.3, stone, fu);
      band(h + 0.36, h + 0.9, 0.04, b.wall === 'brick' ? wall : new THREE.Color(b.c).multiplyScalar(0.95), fu);
      // A slate roof behind the parapet, and a chimney stack.
      const rise = new V3(sgn * 0.6, 0.8, 0).normalize(), slope = new V3(-sgn * 0.8, 0.6, 0);
      rect('roofs', W(0, h + 0.75, -0.05), along, rise, b.w, 4.25, slope, step(0.16), (u, w, p, a) => {
        a.set('#4f5560').multiplyScalar(0.85 + 0.25 * hash(Math.floor(u / 0.3), Math.floor(w / 0.2), b.w));
        return 1;
      });
      // Gable ends, so a roof that rises above its neighbour's isn't open at the side.
      for (const [gu, gn] of [[0, 1], [b.w, -1]]) {
        rect('roofs', W(gu, h + 0.75, -0.05), inward, up, 2.55, 3.4, new V3(0, 0, gn), step(0.12), (u, w, p, a) => {
          if (w > u * (3.4 / 2.55)) return 0;
          a.copy(b.wall === 'brick' ? wall : stone).multiplyScalar(0.85);
          return 1;
        });
      }
      if (hash(b.w, b.st, sgn) < 0.7) {
        const cu = b.w * (0.25 + 0.5 * hash(b.w, 2, sgn));
        wbox(cu - 0.5, cu + 0.5, h + 0.9, h + 3.6, -1.6, -0.9, step(0.07), plain(b.wall === 'brick' ? wall : '#8d6a55'), '-y');
        const cx = sgn * (STREET.facade + 1.25);
        for (let k = 0; k < 3; k++) cylinder('roofs', cx, z0 - (cu - 0.32 + k * 0.32), h + 3.6, h + 3.95, 0.09, 0.08, step(0.035), '#b0623d');
      }
      // A drainpipe at the end of each building.
      const dp = W(b.w - 0.08, 0, 0.07);
      cylinder('facades', dp.x, dp.z, 0, h + 0.2, 0.045, 0.045, step(0.04), '#2a2e31');
      z0 -= b.w;
    }

    function flowerBox(centre, w) {
      const a = centre;
      box('facades', a.x - 0.09, a.x + 0.09, a.y, a.y + 0.2, a.z - w / 2, a.z + w / 2, step(0.04), plain('#5a3b28'));
      const cols = ['#d1374b', '#f2c94c', '#f7f2e8', '#d65aa0', '#e36b2c'];
      const g = new THREE.Color('#3f6b2f'), bloom = new THREE.Color(cols[(hash(w * 10, a.z * 10) * cols.length) | 0]);
      for (let k = 0; k < 160 * density; k++) {
        N.set(rand() - 0.5, rand() * 0.8 + 0.2, rand() - 0.5).normalize();
        P.set(a.x + (rand() - 0.5) * 0.22, a.y + 0.2 + rand() * 0.22, a.z + (rand() - 0.5) * w);
        al.copy(rand() < 0.45 ? bloom : g).multiplyScalar(0.8 + rand() * 0.3);
        lit(c, al, N, P);
        put('facades', P, N, 0.035 + rand() * 0.025, c, 1, 0.6);
      }
    }
  }

  /** Glass: what's inside, and the sky and street reflected in it. */
  function glass(o, b, pu, py, p, a) {
    const sgn = p.x > 0 ? 1 : -1;
    if (o.kind === 'shop' || o.kind === 'fanlight') {
      if (o.kind === 'shop' && (Math.abs(pu - 0.5) < 0.01 || (py > 0.82 && py < 0.84))) { a.set(b.shopC); return 1; }
      // Inside a lit shop: warm light and things on display, darker towards the back.
      a.setRGB(0.13, 0.085, 0.05);
      if (o.kind === 'shop') {
        if (b.shop === 'bakery') {
          // Three shelves of loaves and buns.
          for (const sy of [0.08, 0.36, 0.63]) {
            if (py > sy && py < sy + 0.025) { a.setRGB(0.55, 0.36, 0.2); break; }
            const ly = (py - sy - 0.025) / 0.13;
            if (ly > 0 && ly < 1) {
              const cell = Math.floor(pu / 0.07), lx = (pu % 0.07) / 0.07 - 0.5;
              const kind = hash(cell, sy * 100, 2);
              const r = kind < 0.6 ? Math.hypot(lx * 1.1, (ly - 0.42) * 1.3) : Math.hypot(lx * 1.6, (ly - 0.3) * 1.9);
              if (r < 0.45) { a.set(kind < 0.3 ? '#9a5a26' : kind < 0.6 ? '#c47f3a' : '#e4b56c').multiplyScalar(1.15 - r * 0.8 + (ly > 0.5 ? 0.25 : 0)); break; }
            }
          }
        }
        if (b.shop === 'books' && py < 0.86) {
          const shelf = Math.floor(py * 4.6);
          if ((py * 4.6) % 1 < 0.08) a.setRGB(0.32, 0.2, 0.12);
          else if ((py * 4.6) % 1 < 0.85) a.set(['#7b2f2a', '#2f4a6b', '#b58a3a', '#3e5e3a', '#d8ccb0', '#5b3b5e'][(hash(Math.floor(pu * 70), shelf, 4) * 6) | 0]).multiplyScalar(0.55 + 0.25 * hash(Math.floor(pu * 70), shelf, 5));
        }
        if (b.shop === 'cafe') {
          if (py < 0.38 && py > 0.05 && Math.hypot(((pu * 5) % 1) - 0.5, (py - 0.3) * 3) < 0.22) a.setRGB(0.35, 0.24, 0.16);
          if (py > 0.55 && Math.hypot(((pu * 5) % 1) - 0.5, (py - 0.66) * 6) < 0.12) a.setRGB(1, 0.8, 0.5).multiplyScalar(1.4);
        }
      }
      a.multiplyScalar(1.3);
      // A reflection of the street across the top of the glass.
      a.lerp(new THREE.Color(0.38, 0.43, 0.52), 0.04 + 0.14 * py);
      return 2;
    }
    // A sash window: frame, glazing bars, curtains in some, reflections.
    if (pu < 0.06 || pu > 0.94 || py < 0.04 || py > 0.96 || Math.abs(py - 0.5) < 0.025 || Math.abs(pu - 0.5) < 0.018) { a.set('#efece4'); return 1; }
    const curtain = hash(o.k, o.i, b.w * 7);
    if (curtain < 0.5 && (pu < 0.2 || pu > 0.8)) { a.set(['#b8463c', '#e3d6b5', '#476a8a', '#8a7a4e'][(curtain * 8) | 0]).multiplyScalar(0.55); return 1; }
    // The sky above the opposite roofs, and the facades across the street below it: in sun
    // for the left-hand windows, in shade for the right.
    if (py + 0.25 * pu > 0.55) a.setRGB(0.32 + 0.35 * py, 0.42 + 0.35 * py, 0.58 + 0.3 * py);
    else if (sgn < 0) a.setRGB(0.75, 0.52, 0.32);
    else a.setRGB(0.16, 0.18, 0.24);
    a.multiplyScalar(0.7);
    // A streak of light across some panes.
    if (Math.abs(((pu + py * 0.6) % 0.5) - 0.25) < 0.04 && hash(o.i, o.k, b.w) < 0.6) a.multiplyScalar(1.6);
    return 2;
  }

  function festoons() {
    // Christmas lights strung across the street from wall to wall.
    const wire = new THREE.Color('#202020'), bulb = new THREE.Color(1.0, 0.72, 0.38), halo = new THREE.Color(1, 0.6, 0.3);
    for (let z = -1; z > -52; z -= 8) {
      const a = new V3(-STREET.facade, 6.6, z), b = new V3(STREET.facade, 6.6, z - 2.5);
      const n = 180;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        P.lerpVectors(a, b, t); P.y -= Math.sin(t * Math.PI) * 1.0;
        lit(c, wire, N.set(0, 1, 0), P);
        put('lights', P, N.set(0, 0, 1), 0.012, c, 1, 1);
        if (i % 5 === 2) {
          P.y -= 0.06;
          put('lights', P, N, 0.03, glow(c, bulb, 3), 1, 1);
          put('lights', P, N, 0.11, glow(c, halo, 1.4), 0.18, 1);
        }
      }
    }
  }

  function sea() {
    // The harbour: water out to the horizon with the low sun's glitter on it, and a far shore.
    const up = new V3(0, 1, 0), deep = new THREE.Color(0.06, 0.16, 0.26), far = new THREE.Color(0.55, 0.6, 0.66);
    const gold = new THREE.Color(1.2, 0.85, 0.5), sunX = SUN.x / SUN.z;
    for (let d = 3.2; d < 260;) {
      const z = STREET.end - d, dz = 0.14 + 0.018 * d, half = 20 + d * 0.9;
      for (let x = -half; x < half; x += dz) {
        const jx = x + (rand() - 0.5) * dz, jz = z + (rand() - 0.5) * dz;
        al.copy(deep).lerp(far, Math.min(1, d / 230) ** 0.7);
        const off = Math.abs(jx - jz * sunX), width = 0.6 + d * 0.12;
        if (off < width) al.lerp(gold, (1 - off / width) * (hash(Math.floor(jx * 4), Math.floor(jz * 3), 6) < 0.35 ? 1 : 0.25));
        al.multiplyScalar(0.85 + 0.3 * hash(Math.floor(jx * 2), Math.floor(jz * 6), 8));
        put('sea', P.set(jx, -0.9, jz), up, dz * 0.62, glow(c, al, 1.5));
      }
      d += dz;
    }
    // Hills on the far shore, hazy.
    const hill = new THREE.Color(0.42, 0.45, 0.52), haze = new THREE.Color(0.75, 0.68, 0.62), fwd = new V3(0, 0, 1);
    for (let x = -260; x < 140; x += 1.2) {
      const top = 6 + 10 * vnoise(x * 0.02, 0, 12) + 4 * vnoise(x * 0.07, 1, 13);
      for (let y = -0.9; y < top; y += 1.2) {
        al.copy(hill).lerp(haze, (y / top) * 0.5);
        put('sea', P.set(x, y, -300), fwd, 0.85, glow(c, al, 1.4));
      }
    }
  }

  // ---------------------------------------------------------------- occluders

  function awnings() {
    for (const [side, list] of Object.entries(BUILDINGS)) {
      const sgn = side === 'right' ? 1 : -1;
      let z0 = STREET.start;
      for (const b of list) {
        if (b.shop) {
          const [c1, c2] = { bakery: ['#b8432f', '#f1e3c6'], cafe: ['#2f5d50', '#efe6d2'], books: ['#26345e', '#e8d9a8'] }[b.shop];
          const ca = new THREE.Color(c1), cb = new THREE.Color(c2);
          const za = z0 - 0.4, zb = z0 - b.w + 0.4, len = za - zb;
          blockers.awnings.push({ sgn, z0: za, z1: zb });
          const n = new V3(-sgn * 0.42, 1, 0).normalize();
          const stripe = (u, p, a) => { a.copy(Math.floor(u / 0.3) % 2 ? ca : cb); return 1; };
          rect('awnings', new V3(sgn * STREET.facade, 3.15, za), new V3(-sgn * 0.95, -0.4, 0).normalize(), new V3(0, 0, -1), 1.3, len, n, step(0.05), (u, w, p, a) => stripe(w, p, a));
          // A scalloped valance hanging from the front edge.
          const fx = sgn * (STREET.facade - 1.2);
          rect('awnings', new V3(fx, 2.6, za), new V3(0, 0, -1), new V3(0, -1, 0), len, 0.24, new V3(-sgn, 0, 0), step(0.035), (u, w, p, a) => {
            if (w > 0.14 + 0.08 * Math.abs(Math.sin((u / 0.3) * Math.PI))) return 0;
            return stripe(u, p, a);
          });
        }
        z0 -= b.w;
      }
    }
  }

  function lamps() {
    const iron = '#1c2124', st = step(0.05);
    const pane = new THREE.Color(1, 0.62, 0.3), ironC = new THREE.Color(iron);
    for (const [lx, lz] of LAMPS) {
      // A fluted base, a slim shaft with collars, and a swan-neck arm out over the road.
      cylinder('lamps', lx, lz, 0.14, 0.6, 0.15, 0.1, st, iron, 1.2);
      cylinder('lamps', lx, lz, 0.6, 4.3, 0.065, 0.055, st, iron, 1.2);
      for (const y of [0.62, 2.4, 4.0]) cylinder('lamps', lx, lz, y, y + 0.08, 0.09, 0.09, st, iron, 1.4);
      const out = lx > 0 ? -1 : 1;
      let prev = new V3(lx, 4.3, lz);
      for (let t = 0.04; t <= 1.001; t += 0.04) {
        const p = new V3(lx + out * 0.8 * t, 4.3 + Math.sin(t * Math.PI) * 0.32 - t * 0.05, lz);
        line('lamps', prev, p, 0.028, iron);
        prev = p;
      }
      // The lantern: four warm panes under a stepped dark cap.
      const hx = lx + out * 0.8, hy = 3.95;
      box('lamps', hx - 0.13, hx + 0.13, hy, hy + 0.3, lz - 0.13, lz + 0.13, step(0.025), (u, w, p, a) => {
        if (Math.abs(p.x - hx) > 0.115 && Math.abs(p.z - lz) > 0.115) { a.copy(ironC); return 1; }
        if (p.y < hy + 0.02 || p.y > hy + 0.28) { a.copy(ironC); return 1; }
        a.copy(pane).multiplyScalar(0.9); return 2;
      }, '-y');
      for (let k = 0; k < 5; k++) {
        const r = 0.18 - k * 0.035;
        box('lamps', hx - r, hx + r, hy + 0.3 + k * 0.03, hy + 0.33 + k * 0.03, lz - r, lz + r, step(0.025), plain(iron), '-y');
      }
      // Hanging baskets of flowers on some posts.
      // None on the two posts in front of the bakery and café signs.
      if (lz !== -6 && lz !== -14 && hash((lx * 10) | 0, lz | 0, 1) < 0.55) basket(lx - out * 0.34, 3.25, lz);
    }
  }

  function basket(x, y, z) {
    const cols = ['#d1374b', '#f7f2e8', '#d65aa0', '#7a3fa0', '#f2c94c'].map((h) => new THREE.Color(h)), leaf = new THREE.Color('#3d6b2d');
    for (let k = 0; k < 600 * density; k++) {
      N.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      const r = 0.3 * Math.cbrt(rand());
      P.set(x + N.x * r, y + N.y * r * 0.8, z + N.z * r);
      al.copy(rand() < 0.5 ? cols[k % cols.length] : leaf).multiplyScalar(0.75 + rand() * 0.35);
      lit(c, al, N, P, 0.5 + r * 1.6);
      put('lamps', P, N, 0.03 + rand() * 0.02, c, 1, 0.6);
    }
    line('lamps', new V3(x, y + 0.25, z), new V3(x, y + 0.75, z), 0.012, '#1c2124');
    line('lamps', new V3(x, y + 0.75, z), new V3(x + (x > 0 ? 0.34 : -0.34), y + 0.85, z), 0.02, '#1c2124');
  }

  function trees() {
    const bark = '#4a3a2c', st = step(0.035);
    for (const [tx, tz] of TREES) {
      cylinder('trees', tx, tz, 0.14, 2.6, 0.17, 0.1, st, bark);
      for (const [bx, by, bz] of [[0.5, 3.4, 0.2], [-0.45, 3.5, -0.3], [0.1, 3.7, 0.55], [-0.1, 3.9, -0.6]]) line('trees', new V3(tx, 2.4, tz), new V3(tx + bx, by, tz + bz), 0.045, bark);
      // A crown of overlapping clumps of leaves: bright and yellow where the sun reaches,
      // darker inside.
      const clumps = [[0, 3.9, 0, 1.25], [0.75, 3.6, 0.3, 0.85], [-0.7, 3.7, -0.35, 0.9], [0.2, 4.55, -0.2, 0.9], [-0.25, 3.35, 0.65, 0.75], [0.3, 3.5, -0.8, 0.75], [0.4, 3.05, -0.3, 0.7]];
      const leaves = Math.round(10000 * density);
      for (let k = 0; k < leaves; k++) {
        const [cx, cy, cz, cr] = clumps[k % clumps.length];
        N.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
        const r = cr * Math.cbrt(rand()), edge = r / cr;
        P.set(tx + cx + N.x * r, cy + N.y * r * 0.9, tz + cz + N.z * r);
        al.setRGB(0.12 + rand() * 0.08, 0.26 + rand() * 0.12, 0.05 + rand() * 0.04);
        const reach = N.dot(SUN) * edge > 0.15 && sunAt(Q.copy(P).addScaledVector(SUN, 2.2)) > 0.5 ? 1 : 0.15;
        lit(c, al, N, P, 0.35 + 0.65 * edge, reach);
        put('trees', P, N, 0.045 + rand() * 0.045, c, 0.95, 0.35);
      }
    }
  }

  function people() {
    // A few people out in the street, made of splats like everything else.
    const folk = [
      { x: -5.1, z: -11.5, face: 1, coat: '#2e4a6e', legs: '#262a33', hair: '#3a2a1e', scarf: '#c0392b' },
      { x: -4.7, z: -12.1, face: 0.6, coat: '#8a3b2e', legs: '#1f2226', hair: '#c9a06a', scarf: '#e8e0cf', h: 1.66 },
      { x: 5.0, z: -21.5, face: -1, coat: '#4b5b3a', legs: '#2a2a2e', hair: '#151515', scarf: '#d8a23a' },
      { x: -5.0, z: -33.5, face: 0.3, coat: '#5a4a6a', legs: '#202024', hair: '#7a4a2a', scarf: '#2f5d50', h: 1.72 },
      { x: 4.9, z: -36, face: -0.4, coat: '#b5a68a', legs: '#33302c', hair: '#404040', scarf: '#8a1f2a' },
      { x: 1.5, z: -57.2, face: 3.14, coat: '#20324a', legs: '#2a2a2a', hair: '#2a1c14', scarf: '#c0392b', h: 1.8 },
    ];
    const st = step(0.04);
    for (const f of folk) {
      const k = (f.h ?? 1.76) / 1.76, by = 0.14;
      for (const dz of [-0.09, 0.09]) {
        const ox = Math.sin(f.face) * dz, oz = Math.cos(f.face) * dz;
        cylinder('people', f.x + ox, f.z + oz, by, by + 0.82 * k, 0.07, 0.085, st, f.legs);
        box('people', f.x + ox - 0.06, f.x + ox + 0.06, by, by + 0.06, f.z + oz - 0.06, f.z + oz + 0.06, st, plain('#151515'), '-y');
      }
      cylinder('people', f.x, f.z, by + 0.78 * k, by + 1.42 * k, 0.24, 0.19, st, f.coat);
      for (const s of [-1, 1]) {
        const ax = f.x + Math.cos(f.face) * 0.24 * s, az = f.z - Math.sin(f.face) * 0.24 * s;
        cylinder('people', ax, az, by + 0.82 * k, by + 1.38 * k, 0.055, 0.065, st, f.coat, 0.9);
      }
      cylinder('people', f.x, f.z, by + 1.38 * k, by + 1.47 * k, 0.12, 0.1, st, f.scarf);
      // Head and hair.
      const hy = by + 1.58 * k;
      const skin = new THREE.Color('#d9a988'), hair = new THREE.Color(f.hair);
      for (let i = 0; i < 450 * density; i++) {
        N.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
        P.set(f.x + N.x * 0.1, hy + N.y * 0.12, f.z + N.z * 0.1);
        const facing = N.x * Math.sin(f.face) + N.z * Math.cos(f.face);
        al.copy(N.y > 0.25 || facing < -0.2 ? hair : skin);
        lit(c, al, N, Q.copy(P).addScaledVector(N, 0.03));
        put('people', P, N, 0.03, c, 1, 0.4);
      }
    }
  }

  function furniture() {
    const iron = '#1f2427', wood = '#8a5a35', st = step(0.04);
    // Café tables and chairs under the café's awning.
    for (const z of [-13.2, -16, -18.8]) {
      const x = 5.05;
      cylinder('furniture', x, z, 0.14, 0.86, 0.03, 0.03, st, iron);
      cylinder('furniture', x, z, 0.14, 0.18, 0.22, 0.22, st, iron);
      box('furniture', x - 0.34, x + 0.34, 0.86, 0.9, z - 0.34, z + 0.34, st, plain('#e9e4da'));
      for (const dz of [-0.55, 0.55]) chair(x, z + dz, dz > 0 ? 1 : -1);
    }
    function chair(x, z, f) {
      box('furniture', x - 0.2, x + 0.2, 0.58, 0.62, z - 0.2, z + 0.2, st, plain('#2f5d50'));
      box('furniture', x - 0.2, x + 0.2, 0.62, 1.05, z + f * 0.18, z + f * 0.21, st, plain('#2f5d50'));
      for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) line('furniture', new V3(x + dx, 0.14, z + dz), new V3(x + dx, 0.58, z + dz), 0.015, iron);
    }
    // A sandwich board outside the bakery.
    const ax = 4.75, az = -9.6, woodC = new THREE.Color(wood);
    for (const s of [-1, 1]) {
      const n = new V3(0, 0.3, s).normalize();
      rect('furniture', new V3(ax - 0.3, 0.14, az + s * 0.32), new V3(1, 0, 0), new V3(0, 0.95, -s * 0.3).normalize(), 0.6, 0.98, n, step(0.025), (u, w, p, a) => {
        if (u < 0.04 || u > 0.56 || w < 0.04 || w > 0.94) { a.copy(woodC); return 1; }
        a.set('#262a28');
        if (w > 0.55 && w < 0.62 && u > 0.1 && u < 0.5) a.set('#e8e2d0');
        if (w > 0.35 && w < 0.4 && u > 0.12 && u < 0.42) a.set('#e3b04b');
        return 1;
      });
    }
    // Benches and planters on the pavement, bollards at the harbour.
    for (const z of [-8.5, -28.5]) {
      const x = -5.35;
      for (let k = 0; k < 4; k++) box('furniture', x - 0.25 + k * 0.13, x - 0.15 + k * 0.13, 0.5, 0.54, z - 0.85, z + 0.85, st, plain(wood));
      for (let k = 0; k < 3; k++) box('furniture', x - 0.33, x - 0.29, 0.62 + k * 0.13, 0.72 + k * 0.13, z - 0.85, z + 0.85, st, plain(wood));
      for (const dz of [-0.75, 0.75]) box('furniture', x - 0.3, x + 0.25, 0.14, 0.5, z + dz - 0.03, z + dz + 0.03, st, plain(iron));
    }
    const flowers = ['#d1374b', '#f7f2e8', '#f2c94c', '#3d6b2d', '#2f5a24', '#3d6b2d'].map((h) => new THREE.Color(h));
    for (const [x, z] of [[-5.3, -15], [5.35, -33], [-5.3, -40]]) {
      box('furniture', x - 0.35, x + 0.35, 0.14, 0.62, z - 0.6, z + 0.6, step(0.035), plain('#3e4a52'), '-y');
      for (let k = 0; k < 900 * density; k++) {
        N.set(rand() - 0.5, rand() * 0.9 + 0.1, rand() - 0.5).normalize();
        P.set(x + (rand() - 0.5) * 0.66, 0.62 + rand() * 0.38, z + (rand() - 0.5) * 1.16);
        al.copy(flowers[k % flowers.length]).multiplyScalar(0.8 + rand() * 0.3);
        lit(c, al, N, P);
        put('furniture', P, N, 0.035 + rand() * 0.02, c, 1, 0.6);
      }
    }
    for (const x of [-3, -1, 1, 3]) {
      cylinder('furniture', x, STREET.end - 0.5, 0.14, 0.8, 0.09, 0.08, st, '#22282c');
      cylinder('furniture', x, STREET.end - 0.5, 0.8, 0.86, 0.11, 0.11, st, '#c9a64a');
    }
    // A bicycle leaning on the wall.
    const bx = 5.72, bz = -28.2, tyre = new THREE.Color('#151515');
    for (const wz of [bz + 0.52, bz - 0.52]) {
      for (let t = 0; t < Math.PI * 2; t += 0.035) {
        P.set(bx, 0.48 + Math.sin(t) * 0.34, wz + Math.cos(t) * 0.34);
        lit(c, tyre, N.set(-1, 0, 0), P);
        put('furniture', P, N, 0.018, c, 1, 1);
      }
    }
    const hub = (dz) => new V3(bx, 0.48, bz + dz);
    const seat = new V3(bx, 0.98, bz + 0.18), head = new V3(bx, 1.0, bz - 0.4), crank = new V3(bx, 0.45, bz + 0.02);
    for (const [a, b] of [[hub(0.52), crank], [hub(0.52), seat], [crank, seat], [seat, head], [crank, head], [head, hub(-0.52)]]) line('furniture', a, b, 0.018, '#a8322d');
    line('furniture', new V3(bx - 0.22, 1.08, bz - 0.42), new V3(bx + 0.22, 1.08, bz - 0.42), 0.016, '#202020');
    // The iron bracket that the café's sign hangs from, with a strut and two rods.
    const by = 4.75;
    line('furniture', new V3(STREET.facade, by, -14.6), new V3(4.45, by, -14.6), 0.025, iron);
    line('furniture', new V3(STREET.facade, by - 0.55, -14.6), new V3(STREET.facade - 0.7, by, -14.6), 0.02, iron);
    // The rods stop at the top of the sign, so they don't cross its text.
    const blade = blockers.signs.find((r) => r.axis === 'z');
    const top = blade ? blade.y1 + 0.02 : 4.45;
    for (const x of [4.62, 5.68]) line('furniture', new V3(x, by, -14.6), new V3(x, top, -14.6), 0.012, iron);
  }
}
