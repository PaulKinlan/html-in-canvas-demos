// The inside of the car. The driver sits in the middle, with the eye at 0,0,0 looking down -z.
import * as THREE from 'three';
import { hash, noise, clamp, mix, step } from './route.js';

/** The canvas is this tall in CSS pixels, one metre at one metre away is FOCAL pixels, and the driver looks down by TILT. */
export const TALL = 740, FOCAL = 400, HORIZON = 185, TILT = Math.atan((TALL / 2 - HORIZON) / FOCAL);
const cos = Math.cos(TILT), sin = Math.sin(TILT);
/** The place that's seen `x` pixels right of the middle and `y` down from the top, `d` metres away. */
export const at = (x, y, d) => { const a = x / FOCAL * d, b = (TALL / 2 - y) / FOCAL * d; return new THREE.Vector3(a, b * cos - d * sin, -b * sin - d * cos); };

/** A leather grain, or brushed metal, as a small repeating picture of slopes. */
function grain(kind) {
  const n = 256, h = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
  if (kind === 'leather') { const C = 34; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / n * C, y = j / n * C; let one = 9, two = 9; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const a = Math.floor(x) + p, b = Math.floor(y) + q, wa = (a + C) % C, wb = (b + C) % C, d = Math.hypot(a + hash(wa, wb, 1) - x, b + hash(wa, wb, 2) - y); if (d < one) { two = one; one = d; } else if (d < two) two = d; } h[j * n + i] = Math.min(1, (two - one) * 2.4) + 0.35 * noise(i / 4, j / 4, 3, 64); } }
  else for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 0.6 * noise(i / 40, j * 1.0, 4, 0) + 0.4 * hash(0, j, 2);
  const s = kind === 'leather' ? 1.5 : 0.5; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const at = (a, b) => h[((b + n) % n) * n + ((a + n) % n)], dx = (at(i + 1, j) - at(i - 1, j)) * s, dy = (at(i, j + 1) - at(i, j - 1)) * s, l = Math.hypot(dx, dy, 1), k = (j * n + i) * 4; out[k] = 127.5 - 127.5 * dx / l; out[k + 1] = 127.5 - 127.5 * dy / l; out[k + 2] = 127.5 + 127.5 / l; out[k + 3] = 255; }
  const t = new THREE.DataTexture(out, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** A surface from a function of two numbers from 0 to 1, with texture places measured in metres. */
function sheet(f, nu, nv, perMetre = 9) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, uv = g.attributes.uv, grid = []; for (let i = 0; i < p.count; i++) { const v = f(uv.getX(i), 1 - uv.getY(i)); grid.push(v); p.setXYZ(i, v.x, v.y, v.z); }
  for (let j = 0; j <= nv; j++) { let run = 0; for (let i = 0; i <= nu; i++) { const k = j * (nu + 1) + i; if (i) run += grid[k].distanceTo(grid[k - 1]); uv.setX(k, run * perMetre); } } for (let i = 0; i <= nu; i++) { let run = 0; for (let j = 0; j <= nv; j++) { const k = j * (nu + 1) + i; if (j) run += grid[k].distanceTo(grid[k - nu - 1]); uv.setY(k, run * perMetre); } }
  g.computeVertexNormals(); return g;
}
/** A smooth line through a list of points. */
const curve = (list, smooth = 0.5) => { const c = new THREE.CatmullRomCurve3(list.map(([a, b]) => new THREE.Vector3(a, b, 0)), false, 'catmullrom', smooth); return (t) => c.getPoint(clamp(t)); };
const slab = (w, h, d, r, bevel = 0.004) => { const s = new THREE.Shape(), a = w / 2 - bevel, b = h / 2 - bevel; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5); return new THREE.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 10 }).translate(0, 0, -d + bevel); };

// #region dashboard
/** Where the curved screen is. Its middle is C, and it's part of a cylinder with radius BOW round an upright line. */
export const MID = at(0, 388, 0.68), BOW = 0.44, HALF = 0.565, SCREEN = 0.135, LEAN = 0.16;
/** A place on the dashboard: an angle round you, a distance out from the cylinder's middle, and a height above the middle of the screen. */
export const round = (a, out, up) => new THREE.Vector3(Math.sin(a) * out, MID.y + up, MID.z + BOW - Math.cos(a) * out);
/** The curved screen. Its texture places run evenly along the curve, so a square in the HTML stays square. */
export function screenShape(nu = 48, nv = 4) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = uv.getY(i) - 0.5, r = round((u * 2 - 1) * HALF, BOW + v * SCREEN * Math.sin(LEAN), v * SCREEN * Math.cos(LEAN)); p.setXYZ(i, r.x, r.y, r.z); }
  g.computeVertexNormals(); return g;
}
// #endregion dashboard

export function makeCabin() {
  const scene = new THREE.Scene(), leather = grain('leather'), brushed = grain('metal'), v2 = (k) => new THREE.Vector2(k, k);
  const skin = (color, rough = 0.62, bump = 0.55) => new THREE.MeshStandardMaterial({ color, roughness: rough, normalMap: leather, normalScale: v2(bump), envMapIntensity: 0.8 });
  const M = { black: skin(0x17181b, 0.58), tan: skin(0x8f5a36, 0.5, 0.7), rim: skin(0x141518, 0.46, 0.5), metal: new THREE.MeshStandardMaterial({ color: 0xb9bdc2, metalness: 1, roughness: 0.30, normalMap: brushed, normalScale: v2(0.12) }), gloss: new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.12, metalness: 0 }), soft: new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.85 }), thread: new THREE.MeshStandardMaterial({ color: 0xe8a768, roughness: 0.7 }), cloth: new THREE.MeshStandardMaterial({ color: 0x55514b, roughness: 1 }) };
  for (const m of [M.black, M.tan, M.rim]) m.side = THREE.DoubleSide;
  const add = (geo, mat, parent = scene, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m; };
  const WIDE = 1.35, swing = (u) => (u * 2 - 1) * WIDE, H = SCREEN / 2, HALO = new THREE.MeshBasicMaterial({ color: 0x35c8ff, toneMapped: false });
  /** Bend an outline, given as distance out and height, all the way round the driver. */
  const loft = (outline, mat, o = {}) => { const c = curve(outline, o.smooth), from = o.from ?? -WIDE, to = o.to ?? WIDE; return add(sheet((u, t) => { const q = c(t), a = mix(from, to, u); return round(a, q.x, q.y + (o.wave?.(a, t) ?? 0)); }, o.nu ?? 72, o.nv ?? 24), mat, scene, o.shadow ?? true); };
  const stitches = (points, mat = M.thread, size = 0.0011) => { const n = points.length, long = new THREE.CapsuleGeometry(size, size * 5.4, 2, 6).rotateX(Math.PI / 2), m = new THREE.InstancedMesh(long, mat, n - 1), o = new THREE.Object3D(); for (let i = 0; i < n - 1; i++) { o.position.lerpVectors(points[i], points[i + 1], 0.5); o.lookAt(points[i + 1]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.receiveShadow = true; return m; };
  const line = (out, up, n = 240) => Array.from({ length: n }, (_, i) => round((i / (n - 1) * 2 - 1) * 1.1, out, up));

  // #region cabin
  // From the windscreen towards you: the top, the hood over the screen, the screen, a shelf, and the leather below.
  loft([[1.25, H + 0.075], [0.95, H + 0.090], [0.70, H + 0.062], [0.56, H + 0.052], [0.475, H + 0.046]], M.black, { nv: 20 });
  loft([[0.475, H + 0.046], [0.440, H + 0.044], [0.414, H + 0.036], [0.408, H + 0.026], [0.418, H + 0.016], [0.45, H + 0.012]], M.black, { nv: 18 });
  scene.add(stitches(line(0.468, H + 0.0475))); scene.add(stitches(line(0.482, H + 0.0484)));
  loft([[0.452, H + 0.013], [0.462, H + 0.002], [0.466, -H], [0.452, -H - 0.008]], M.soft, { nv: 8, smooth: 0.1 });
  loft([[0.456, -H - 0.005], [0.438, -H - 0.007], [0.4335, -H - 0.012], [0.4335, -H - 0.024], [0.440, -H - 0.029]], M.metal, { nv: 14, smooth: 0.2 });
  loft([[0.4395, -H - 0.0285], [0.4385, -H - 0.0325]], HALO, { nv: 1, shadow: false });
  loft([[0.442, -H - 0.032], [0.428, -H - 0.038], [0.418, -H - 0.052], [0.424, -H - 0.12], [0.47, -H - 0.24], [0.56, -H - 0.42]], M.tan, { nv: 26 });
  scene.add(stitches(line(0.4195, -H - 0.046, 260))); scene.add(stitches(line(0.4175, -H - 0.056, 260)));
  loft([[0.56, -H - 0.42], [0.5, -H - 0.46], [0.3, -H - 0.5]], M.black, { nv: 4 });
  // The well that the windscreen display shines out of, and a slot that blows air at the glass.
  const onTop = (x, out, lift = 0.002) => { const a = Math.asin(x / out), t = clamp((out - 0.56) / 0.39); return round(a, out, H + 0.052 + 0.038 * step(0, 1, t) + lift); };
  add(sheet((u, t) => onTop((u - 0.5) * 0.36, mix(0.80, 0.665, t), 0.004 + 0.004 * Math.sin(Math.PI * clamp(Math.min(u, 1 - u) * 12, 0, 0.5))), 40, 4), M.gloss);
  const well = add(sheet((u, t) => onTop((u - 0.5) * 0.32, mix(0.788, 0.677, t), 0.0095), 20, 4), M.gloss, scene, false);
  for (let k = 0; k < 3; k++) add(sheet((u, t) => onTop((u - 0.5) * 0.9, 0.90 + k * 0.018 + 0.008 * t, 0.003), 40, 1), M.soft, scene, false);
  // Air vents beside the screen.
  for (const s of [-1, 1]) { const a0 = s * 0.70, a1 = s * 1.12; for (let k = 0; k < 6; k++) { const up = mix(-H + 0.016, H - 0.012, k / 5); const f = add(sheet((u, t) => round(mix(a0, a1, u), 0.447 + t * 0.022, up + 0.006 * t), 12, 1), M.gloss); f.material = M.metal; } for (const a of [a0, (a0 + a1) / 2, a1]) { const p = round(a, 0.452, 0), b = add(new THREE.BoxGeometry(0.006, SCREEN, 0.02), M.gloss); b.position.copy(p); b.rotation.y = -a; } }
  // Doors, with an armrest, at the sides. You only see these when there's room.
  for (const s of [-1, 1]) { const door = curve([[0.60, 0.02], [0.57, -0.02], [0.585, -0.14], [0.52, -0.22], [0.5, -0.26], [0.6, -0.34], [0.62, -0.7]]); add(sheet((u, t) => { const q = door(t); return new THREE.Vector3(s * (q.x + 0.05 * u), MID.y + 0.10 + q.y + 0.02 * u, mix(0.2, -0.95, u)); }, 8, 30), M.tan); add(sheet((u, t) => new THREE.Vector3(s * (0.567 + 0.05 * u), MID.y + 0.075 - 0.012 * t + 0.02 * u, mix(0.2, -0.95, u)), 8, 1), HALO, scene, false); }
  // Pillars, the edge of the roof, sun visors and the mirror.
  for (const s of [-1, 1]) { const a = at(s * 275, 330, 1.0), b = at(s * 176, -40, 0.62), dir = b.clone().sub(a), ax = new THREE.Vector3(1, 0, 0.45 * s).normalize(), up = new THREE.Vector3().crossVectors(dir, ax).normalize(); add(sheet((u, t) => { const w = (u - 0.5) * Math.PI, k = mix(0.052, 0.036, t); return a.clone().addScaledVector(dir, t).addScaledVector(ax, Math.sin(w) * k).addScaledVector(up, Math.cos(w) * k * 0.6 * s); }, 12, 8), M.cloth).material.side = THREE.DoubleSide; }
  add(sheet((u, t) => { const x = (u - 0.5) * 520; return at(x, -30 + 46 * t + 10 * Math.pow((u - 0.5) * 2, 2) * -1, 0.56 - 0.03 * Math.sin(t * Math.PI)); }, 24, 10), M.cloth);
  const glassAt = at(0, 41, 0.52), mirror = new THREE.Group(); mirror.position.copy(glassAt); mirror.lookAt(0, 0.0, 0); scene.add(mirror); add(slab(0.182, 0.052, 0.018, 0.02, 0.005), M.gloss, mirror).position.z = 0.004; const stalk = add(new THREE.CylinderGeometry(0.006, 0.008, 0.07, 12), M.soft, mirror); stalk.position.set(0, 0.045, -0.02); stalk.rotation.x = -0.5;
  const back = new THREE.WebGLRenderTarget(320, 88, { type: THREE.HalfFloatType, samples: 4 }), pane = add(new THREE.ShapeGeometry((() => { const s = new THREE.Shape(), a = 0.085, b = 0.021, r = 0.015; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); return s; })(), 6), new THREE.ShaderMaterial({ uniforms: { uBack: { value: back.texture } }, vertexShader: 'varying vec2 vU; void main() { vU = vec2(0.5 - position.x / 0.17, position.y / 0.042 + 0.5); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D uBack; varying vec2 vU; void main() { gl_FragColor = vec4(texture2D(uBack, vU).rgb * vec3(0.78, 0.84, 0.88), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }), mirror, false); pane.position.z = 0.0055;
  // #endregion cabin

  // #region wheel
  // The leather rim and its spokes turn. The screen in the middle is fixed to the column, so it stays level.
  const column = new THREE.Group(); column.position.copy(at(0, 630, 0.43)); column.rotation.x = -TILT - 0.03; scene.add(column);
  const wheel = new THREE.Group(); column.add(wheel);
  const R = 0.1815, grip = (a) => 0.0164 + 0.0026 * Math.exp(-Math.pow((Math.abs(Math.abs(((a + Math.PI * 2.5) % (Math.PI * 2)) - Math.PI) - 1.0)) / 0.22, 2));
  const rimAt = (a, b, k = 1) => { const r = grip(a) * k; return new THREE.Vector3(Math.cos(a) * (R + Math.cos(b) * r), Math.sin(a) * (R + Math.cos(b) * r), Math.sin(b) * r * 1.12); };
  const rim = add(sheet((u, t) => rimAt(u * Math.PI * 2, -t * Math.PI * 2), 128, 22, 11), M.rim, wheel);
  // Tan leather at the hand holds, and a metal ring let in to the front.
  for (const [a, b] of [[-0.42, 0.42], [Math.PI - 0.42, Math.PI + 0.42]]) add(sheet((u, t) => rimAt(mix(a, b, u), -t * Math.PI * 2, 1.03), 28, 22, 11), M.tan, wheel);
  for (const a of [-0.42, 0.42, Math.PI - 0.42, Math.PI + 0.42]) add(sheet((u, t) => rimAt(a + (u - 0.5) * 0.018, -t * Math.PI * 2, 1.06), 2, 22), M.metal, wheel);
  wheel.add(stitches(Array.from({ length: 260 }, (_, i) => rimAt(i / 259 * Math.PI * 2, 2.35, 1.05)), M.thread, 0.00085));
  { const mark = add(sheet((u, t) => rimAt(Math.PI / 2 + (u - 0.5) * 0.075, 0.2 + t * 2.7, 1.035), 6, 12), new THREE.MeshStandardMaterial({ color: 0xc8361c, roughness: 0.55, side: THREE.DoubleSide }), wheel); mark.castShadow = false; }
  for (const [angle, wide] of [[0, 0.050], [Math.PI, 0.050], [-Math.PI / 2, 0.062]]) { const spoke = new THREE.Group(); spoke.rotation.z = angle; wheel.add(spoke); add(sheet((u, t) => { const x = mix(0.085, R - 0.010, u), w = wide * (0.62 + 0.55 * Math.pow(Math.abs(u - 0.45) * 1.7, 2)), y = (0.5 - t) * w; return new THREE.Vector3(x, y, -0.016 + 0.013 * u + 0.004 * Math.cos((t - 0.5) * Math.PI)); }, 14, 12), M.metal, spoke).material.side = THREE.DoubleSide; }
  add(new THREE.CylinderGeometry(0.118, 0.125, 0.02, 64).rotateX(Math.PI / 2), M.soft, wheel).position.z = -0.028;
  // The box that holds the touchscreen.
  const box = new THREE.Group(); box.position.set(0, 0.0045, 0.002); column.add(box); add(slab(0.262, 0.210, 0.03, 0.030, 0.006), M.metal, box).position.z = -0.0006; add(slab(0.256, 0.204, 0.03, 0.028, 0.003), M.gloss, box).position.z = 0.0008;
  // #endregion wheel

  // #region lamp
  // One light does for the sun and for every lamp you pass. It casts real shadows across the cabin.
  const sun = new THREE.DirectionalLight(0xffffff, 0); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -0.75, right: 0.75, top: 0.75, bottom: -0.75, near: 0.1, far: 4 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.003; sun.shadow.radius = 3; sun.target.position.set(0, MID.y, -0.5); scene.add(sun, sun.target);
  const fill = new THREE.HemisphereLight(0xffffff, 0x6a5a4c, 0.2); scene.add(fill);
  const panel = new THREE.PointLight(0x66c8ff, 0, 0.9, 2); panel.position.set(0, MID.y + 0.02, MID.z + 0.2); scene.add(panel);
  // #endregion lamp

  /** A small room for the shiny parts to reflect: a bright windscreen in front, dark behind. */
  const room = new THREE.Scene(), roomMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() } }, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uTop, uHor; varying vec3 vD; void main() { vec3 d = normalize(vD); float front = smoothstep(0.1, 0.45, -d.z) * smoothstep(-0.02, 0.06, d.y) * smoothstep(0.72, 0.58, d.y), side = smoothstep(0.7, 0.85, abs(d.x)) * smoothstep(0.0, 0.08, d.y) * smoothstep(0.55, 0.45, d.y); vec3 sky = mix(uHor * 1.25, uTop, smoothstep(0.0, 0.6, d.y)); gl_FragColor = vec4(sky * (front * 1.5 + side * 0.9) + (uHor + uTop) * 0.035 + vec3(0.02, 0.012, 0.006) * step(d.y, 0.0), 1.0); }' });
  room.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 20), roomMat));
  return { scene, well, column, wheel, box, rim, mirror, back, sun, fill, panel, room, roomMat, HALO, M };
}
