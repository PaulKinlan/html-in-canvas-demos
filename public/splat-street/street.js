// A street made of Gaussian splats, generated in the page, for /splat-street/.
//
// It stands in for a captured or generated splat (a phone scan, a World Labs Marble export):
// no file to license, and ?splat=<url of a .spz, .ply, .splat or .sog> swaps in any other.
// Surfaces are sampled into flat splats with the sunlight baked into their colour, the way a
// capture bakes in the light it was taken in.
import * as THREE from 'three';

// Whole-number hash, so the noise is the same on every GPU and CPU.
function hash(x, y, z = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export const STREET = { halfRoad: 4, pavement: 2, facade: 6, start: 6, end: -58, height: 9 };
export const LAMPS = [-6, -14, -22, -30, -38, -46].flatMap((z) => [[4.6, z], [-4.6, z - 4]]);
export const TREES = [[-5.2, -19.5], [5.2, -41]];

const SUN = new THREE.Vector3(-0.55, 0.75, 0.35).normalize();
const shade = (n, ao = 1) => (0.42 + 0.68 * Math.max(0, n.dot(SUN))) * ao;

/** The buildings along each side: start z, width, colour, and what the ground floor is. */
const BUILDINGS = {
  right: [
    { w: 8, c: '#e2d6bd' }, { w: 9, c: '#c98f6b', shop: 'bakery' }, { w: 10, c: '#7d8fa6', shop: 'cafe' },
    { w: 9, c: '#d9b45e' }, { w: 11, c: '#a65b4e' }, { w: 9, c: '#e8e1d3' }, { w: 8, c: '#8a9b7c' },
  ],
  left: [
    { w: 10, c: '#b7c4c9' }, { w: 9, c: '#9c6d50', shop: 'books' }, { w: 8, c: '#e6c9a8' },
    { w: 11, c: '#6f7d8c' }, { w: 9, c: '#d8d2c4' }, { w: 10, c: '#b9865a' }, { w: 8, c: '#c7b8d6' },
  ],
};

/** The colour of a facade point: brick or render, windows with frames, a shop front below. */
function facadeColour(b, u, y, out) {
  const base = out.set(b.c);
  const wx = ((u % 2.2) + 2.2) % 2.2, wy = ((y - 3.4) % 2.6 + 2.6) % 2.6;
  const inWindow = y > 3.4 && y < STREET.height - 0.6 && wx > 0.5 && wx < 1.7 && wy > 0.4 && wy < 2.0;
  const frame = y > 3.4 && y < STREET.height - 0.6 && wx > 0.42 && wx < 1.78 && wy > 0.32 && wy < 2.08;
  if (inWindow) {
    const sky = 0.25 + 0.35 * (wy - 0.4) / 1.6;
    base.setRGB(0.12 + sky * 0.5, 0.18 + sky * 0.6, 0.26 + sky * 0.7);
  } else if (frame) base.setRGB(0.93, 0.92, 0.88);
  else if (y < 3.2) {
    if (b.shop && u > 0.8 && u < b.w - 0.8 && y > 0.5 && y < 2.6) base.setRGB(0.16, 0.2, 0.24).lerp(new THREE.Color(0.55, 0.5, 0.42), (y - 0.5) * 0.12);
    else if (!b.shop && u > b.w / 2 - 0.6 && u < b.w / 2 + 0.6 && y < 2.3) base.setRGB(0.22, 0.14, 0.1);
    else base.multiplyScalar(0.82);
    if (y > 2.8 && y < 3.2) base.setRGB(0.15, 0.15, 0.17);
  }
  const n = hash(Math.floor(u * 9), Math.floor(y * 14), b.w) * 0.12 - 0.06;
  return base.offsetHSL(0, 0, n);
}

/**
 * Fills a PackedSplats with the street. `density` scales the number of splats (1 is about
 * 160,000). Returns counts by part, for the page.
 */
export function buildStreet(splats, density = 1) {
  seed = 7;
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const counts = {};
  const disc = (part, pos, normal, size, colour, opacity = 1) => {
    q.setFromUnitVectors(zAxis, normal);
    s.set(size * (0.8 + rand() * 0.4), size * (0.8 + rand() * 0.4), size * 0.12);
    splats.pushSplat(pos, s, q, opacity, colour);
    counts[part] = (counts[part] ?? 0) + 1;
  };
  const step = (base) => base / Math.sqrt(density);

  // Road, pavements and kerbs.
  const up = new THREE.Vector3(0, 1, 0), d = step(0.16);
  for (let z = STREET.start; z > STREET.end; z -= d) for (let x = -STREET.facade; x < STREET.facade; x += d) {
    const ax = Math.abs(x), road = ax < STREET.halfRoad;
    const jx = x + (rand() - 0.5) * d, jz = z + (rand() - 0.5) * d;
    if (road) {
      const line = ax < 0.08 && ((Math.floor(-jz / 1.5) % 2) === 0);
      c.setRGB(0.24, 0.24, 0.26).offsetHSL(0, 0, hash(Math.floor(jx * 6), Math.floor(jz * 6)) * 0.06);
      if (line) c.setRGB(0.92, 0.9, 0.8);
    } else {
      const slab = (Math.floor(jx * 1.6) + Math.floor(jz * 1.6)) % 2 === 0;
      c.setRGB(0.62, 0.6, 0.56).multiplyScalar(slab ? 1 : 0.93);
      if (ax > STREET.halfRoad && ax < STREET.halfRoad + 0.18) c.setRGB(0.72, 0.71, 0.68);
    }
    const ao = Math.min(1, 0.55 + (STREET.facade - ax) * 0.4);
    c.multiplyScalar(shade(up, ao));
    disc('ground', p.set(jx, road ? 0 : 0.14, jz), up, d * 0.75, c);
  }

  // Facades, one building at a time.
  const f = step(0.11);
  for (const [side, list] of Object.entries(BUILDINGS)) {
    const x = side === 'right' ? STREET.facade : -STREET.facade;
    const normal = new THREE.Vector3(side === 'right' ? -1 : 1, 0, 0);
    let z0 = STREET.start;
    for (const b of list) {
      const h = STREET.height - (b.w % 3) * 0.6;
      for (let u = 0; u < b.w; u += f) for (let y = 0; y < h; y += f) {
        const ju = u + (rand() - 0.5) * f, jy = y + (rand() - 0.5) * f;
        facadeColour(b, ju, jy, c);
        const ao = Math.min(1, 0.6 + jy * 0.25);
        c.multiplyScalar(shade(normal, ao));
        disc('facades', p.set(x + (rand() - 0.5) * 0.02, jy, z0 - ju), normal, f * 0.72, c);
      }
      // A cornice along the top, and an awning over a shop.
      for (let u = 0; u < b.w; u += f) {
        c.set(b.c).multiplyScalar(0.7 * shade(up));
        disc('facades', p.set(x + normal.x * 0.2, h, z0 - u), up, f, c);
        if (b.shop) for (let t = 0; t < 1.2; t += f) {
          c.set(b.shop === 'bakery' ? '#b8432f' : b.shop === 'cafe' ? '#2f5d50' : '#2e3f6b').multiplyScalar((Math.floor(u * 2) % 2 ? 1 : 0.82) * shade(new THREE.Vector3(normal.x, 1, 0).normalize()));
          disc('facades', p.set(x + normal.x * t, 3.15 - t * 0.45, z0 - u), new THREE.Vector3(normal.x * 0.45, 1, 0).normalize(), f * 0.8, c);
        }
      }
      z0 -= b.w;
    }
  }

  // Lamp posts: thin, dark, round, with a lamp at the top that curves out over the road.
  const l = step(0.035);
  for (const [lx, lz] of LAMPS) {
    for (let y = 0; y < 4.6; y += l) for (let a = 0; a < Math.PI * 2; a += l / 0.07) {
      const r = y < 0.6 ? 0.11 : 0.065, n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      c.setRGB(0.1, 0.11, 0.12).multiplyScalar(shade(n) * 1.3);
      disc('lamps', p.set(lx + n.x * r, y, lz + n.z * r), n, l * 0.9, c);
    }
    const out = lx > 0 ? -1 : 1;
    for (let t = 0; t < 0.9; t += l) {
      c.setRGB(0.1, 0.11, 0.12);
      disc('lamps', p.set(lx + out * t, 4.6 + Math.sin(t * 2.5) * 0.25, lz), up, 0.05, c);
    }
    for (let k = 0; k < 160; k++) {
      const n = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      c.setRGB(1, 0.92, 0.7);
      disc('lamps', p.set(lx + out * 0.9 + n.x * 0.16, 4.55 + n.y * 0.2, lz + n.z * 0.16), n, 0.06, c);
    }
  }

  // Trees: a trunk and a crown of leafy splats, bigger and rounder than the rest.
  for (const [tx, tz] of TREES) {
    for (let y = 0; y < 2.6; y += l) for (let a = 0; a < Math.PI * 2; a += l / 0.12) {
      const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      c.setRGB(0.3, 0.22, 0.15).multiplyScalar(shade(n));
      disc('trees', p.set(tx + n.x * 0.14, y, tz + n.z * 0.14), n, l, c);
    }
    const leaves = Math.round(9000 * density);
    for (let k = 0; k < leaves; k++) {
      const n = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      const r = 1.5 * Math.cbrt(rand());
      const pos = p.set(tx + n.x * r * 1.1, 3.9 + n.y * r * 0.95, tz + n.z * r * 1.1);
      const lit = shade(n, 0.55 + 0.45 * (r / 1.5));
      c.setRGB(0.22 + rand() * 0.12, 0.38 + rand() * 0.18, 0.16 + rand() * 0.06).multiplyScalar(lit);
      disc('trees', pos, n, 0.09 + rand() * 0.07, c, 0.95);
    }
  }
  return counts;
}
