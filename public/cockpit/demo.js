import * as THREE from 'three';
import { HTMLSurfaces } from '/lib/html3d.js';
import { banner, supported } from '/shared/support.js';
import { makeWorld, setSky } from './world.js';
import { makeCabin, screenShape, at, TALL, FOCAL, HORIZON, TILT } from './cabin.js';
import { makeSound } from './sound.js';
import { clamp, mix, step } from './route.js';

const $ = (id) => document.getElementById(id), canvas = $('cockpit'), cluster = $('cluster'), panel = $('panel');
banner();
const say = (text) => { $('status').textContent = text; };
const WINDOW = 336, MPH = 2.23694, LANE = -1.95, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// #region drive
/** Where the car is: metres along the road, metres right of its middle, and which way it points compared with the road. */
const car = { s: 1610, x: LANE, v: 19, face: 0, wheel: 0, pull: 0, dive: 0, roll: 0, off: 0, far: 0, top: 0, charge: 82, held: 0, shake: 0, near: 0, zone: {}, limit: 60 };
const hold = { pointer: null, from: 0, wheel: 0, slider: 0 };
const on = (id) => $(id).checked, value = (id) => +$(id).value;
function drive(dt, world) {
  const { route, others } = world, z = route.sample(car.s, car.x, car.zone), want = value('want') / MPH;
  // The steering wheel sets how tight a circle the car makes. Lane keeping turns it for you while you aren't holding it.
  const mine = hold.pointer !== null || performance.now() < hold.slider;
  if (!mine) { const ahead = route.sample(car.s + Math.max(4, car.v * 0.35)).bend, aim = on('lane') ? ahead + (LANE - car.x) * 0.0016 - car.face * 0.075 : 0; car.wheel += (clamp(aim / 0.022, -1, 1) - car.wheel) * (1 - Math.exp(-dt * (on('lane') ? 5 : 1.2 + car.v * 0.06))); }
  car.face = clamp(car.face + (car.wheel * 0.022 - z.bend) * car.v * dt, -0.5, 0.5); car.x += Math.sin(car.face) * car.v * dt;
  if (Math.abs(car.x) > 4.0) { car.x = clamp(car.x, -4.0, 4.0); if (Math.sign(car.face) === Math.sign(car.x)) { car.face *= Math.exp(-dt * 9); car.v *= Math.exp(-dt * 0.5); } }
  const off = Math.abs(car.x) > 2.95 && car.v > 1; if (off) car.off += dt; car.offRoad = off;
  // Cruise control keeps your speed, and slows for a car in front of you.
  let goal = off ? Math.min(want, 13) : want; car.near = 0; for (const c of others) { const gap = c.gap ?? 999; car.near = Math.max(car.near, clamp(1 - Math.abs(gap) / 26) * (c.way < 0 ? 1 : 0.5)); if (c.way > 0 && gap > 0 && Math.abs(c.side - car.x) < 1.7) goal = Math.min(goal, gap < 7 ? c.now * 0.7 : c.now + Math.max(0, gap - 14) * 0.28); if (c.way < 0 && gap > -3 && gap < 22 && Math.abs(c.side - car.x) < 1.7 && car.v > 4) { if (!car.warned) { car.warned = 1; sound?.horn(); } car.x += (c.side - 3.6 - car.x) * dt * 5; } }
  if (car.warned && (car.warned += dt) > 4) car.warned = 0;
  const a = clamp((goal - car.v) * 1.3, -7.5, 3.6); car.v = Math.max(0, car.v + a * dt); car.s = (car.s + car.v * dt) % route.length; car.far += car.v * dt; car.top = Math.max(car.top, car.v);
  const power = a + 0.0011 * car.v * car.v + 9.8 * z.slope; car.pull += (clamp(power / 4.5, -1, 1) - car.pull) * Math.min(1, dt * 6); car.charge = clamp(car.charge - car.pull * car.v * dt * 0.0006, 5, 100);
  // The body leans out of bends, and dips when you brake.
  const lean = calm ? 0 : 1; car.dive += ((-a * 0.0042) * lean - car.dive) * Math.min(1, dt * 5); car.roll += (car.wheel * 0.022 * car.v * car.v * 0.0030 * lean - car.roll) * Math.min(1, dt * 4); car.shake = off && lean ? (Math.sin(performance.now() * 0.071) + Math.sin(performance.now() * 0.113)) * 0.0022 * clamp(car.v / 10) : 0;
  const soon = route.sample(car.s + 40); car.limit = soon.village > 0.5 ? 30 : soon.tunnel || soon.bridge ? 50 : 60;
}
// #endregion drive

// #region readouts
if (calm) { $('want').value = 0; car.v = 0; } // Nothing moves until you ask, if you've asked for less motion.
const last = {}, put = (id, text) => { if (last[id] !== text) { last[id] = text; $(id).textContent = text; } }, set = (el, name, v) => { const k = `${el.id}.${name}`; if (last[k] !== v) { last[k] = v; el.setAttribute(name, v); } };
let metric = false, readAt = 0;
/** Put the numbers back into the HTML, ten times a second at most. Anything that changed is painted again. */
function readouts(now, route) {
  if (now - readAt < 0.1) return; readAt = now; const k = metric ? 3.6 : MPH, shown = Math.round(car.v * k), limit = metric ? Math.round(car.limit * 0.16) * 10 : car.limit;
  put('now', String(shown)); put('unit', metric ? 'km/h' : 'mph'); put('limit', String(limit)); const over = car.v * MPH > car.limit + 2; if (last.over !== over) { last.over = over; $('speed').classList.toggle('over', over); }
  const p = Math.round(car.pull * 40) / 40; set($('power'), 'stroke-dasharray', `${(Math.abs(p) * 25).toFixed(1)} 200`); set($('power'), 'class', p < 0 ? 'back' : ''); set($('power'), 'transform', p < 0 ? 'scale(-1 1) translate(-88 0)' : ''); put('kw', String(Math.round(p * 150)));
  const m = value('time'); put('clock', `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`); put('left', `${Math.round(car.charge)}%`); set($('charge'), 'width', (car.charge * 0.20).toFixed(1));
  // The road ahead, turned so that the way you're going is up.
  const here = route.sample(car.s), h = [here.hx, here.hz], q = {}; let d = ''; for (let i = -3; i <= 22; i++) { route.sample(car.s + i * 16, 0, q); const x = q.x - here.x, z = q.z - here.z; d += `${i > -3 ? 'L' : 'M'}${(40 + (-x * h[1] + z * h[0]) * 0.24).toFixed(1)} ${(66 - (x * h[0] + z * h[1]) * 0.24).toFixed(1)}`; } set($('way'), 'd', d); set($('way2'), 'd', d);
  put('place', here.village > 0.5 ? 'Village' : here.tunnel ? 'Tunnel' : here.bridge ? 'Bridge' : 'Coast road');
  put('far', `${(car.far / (metric ? 1000 : 1609)).toFixed(1)} ${metric ? 'km' : 'miles'}`); put('top', `${Math.round(car.top * k)} ${metric ? 'km/h' : 'mph'}`);
  if (performance.now() > hold.slider) { const w = String(Math.round(car.wheel * 100)); if ($('steer').value !== w && !$('steer').closest('.page').hidden) $('steer').value = w; }
}
$('speed').addEventListener('click', () => { metric = !metric; readAt = 0; sound?.click(); });
$('steer').addEventListener('input', () => { car.wheel = value('steer') / 100; hold.slider = performance.now() + 900; });
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[aria-pressed]'); if (!b) return; [...$('tabs').querySelectorAll('[aria-pressed]')].forEach((t, i) => { t.setAttribute('aria-pressed', t === b); panel.querySelectorAll('.page')[i].hidden = t !== b; }); });
$('reset').addEventListener('click', () => { car.far = car.top = car.off = 0; car.charge = 82; });
panel.addEventListener('change', () => sound?.click());
let sound = null;
$('sound').addEventListener('change', () => { try { sound ??= makeSound(); sound.set(on('sound')); } catch (error) { say('This browser won’t let the page make sound.'); window.__gfx?.report?.('cockpit-sound', String(error)); } });
// #endregion readouts

const GLASS = `
uniform sampler2D uWorld; uniform vec2 uSize; uniform float uDpr, uRain, uTime, uPhase, uWiping, uSpeed; const float LAPS = 1.15;
float hash(vec2 p, float n) { uvec2 q = uvec2(ivec2(p) + 32768); uint h = q.x * 374761393u + q.y * 668265263u + uint(n) * 1274126177u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; return float(h & 65535u) / 65535.0; }
float swept(vec2 p) { float since = 20.0; if (uWiping < 0.5) return since; for (int i = 0; i < 2; i++) { vec2 q = p - vec2(i == 0 ? -168.0 : 26.0, 322.0); float r = length(q), a = atan(-q.y, q.x), k = clamp((a - 0.12) / 1.62, 0.0, 1.0); if (r < 40.0 || r > 246.0 || a < 0.08 || a > 1.78) continue; float t = LAPS / 6.28318 * acos(1.0 - 2.0 * k), b = LAPS - t; since = min(since, uPhase >= b ? uPhase - b : uPhase >= t ? uPhase - t : 20.0); if (uPhase < t) since = min(since, uPhase + uWiping - b); } return since; }
vec3 drops(vec2 p) { vec3 sum = vec3(0.0); for (int l = 0; l < 3; l++) { float n = float(l), cell = 30.0 - 8.0 * n; vec2 q = p + vec2(0.0, uTime * uSpeed * (l == 2 ? 1.5 : 0.10)) + n * 17.0, id = floor(q / cell); float life = 3.0 + 4.0 * hash(id, 4.0 + n), t = uTime / life + hash(id, 1.0 + n), turns = floor(t), age = fract(t) * life; vec2 key = id + turns * vec2(37.0, 91.0); if (hash(key, 2.0) > uRain * 0.95) continue; vec2 c = (0.25 + 0.5 * vec2(hash(key, 5.0), hash(key, 6.0))) * cell; float r = cell * (0.10 + 0.22 * hash(key, 7.0)) * min(1.0, 0.5 + age); vec2 f = fract(q / cell) * cell - c; f.y *= l == 2 ? 0.6 : 0.86; float d = length(f) / r; if (d > 1.0 || age > swept(p - f)) continue; sum = vec3(f / r * (0.35 + 0.65 * d), 1.0 - smoothstep(0.86, 1.0, d)); } return sum; }`;

function start() {
  const width = () => canvas.clientWidth || 380;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.autoClear = false;
  const world = makeWorld(), cabin = makeCabin(), u = world.uniforms;
  const eye = new THREE.PerspectiveCamera(50, 1, 0.05, 8), out = new THREE.PerspectiveCamera(2 * Math.atan(HORIZON / FOCAL) * 180 / Math.PI, 1, 0.4, 7000), behind = new THREE.PerspectiveCamera(15, 320 / 88, 0.4, 420);
  eye.fov = 2 * Math.atan(TALL / 2 / FOCAL) * 180 / Math.PI; eye.rotation.x = -TILT; out.rotation.order = behind.rotation.order = 'YXZ';

  // #region screens
  // Two pieces of HTML and three places to see them. The library keeps the hit box of each on its screen.
  const surfaces = new HTMLSurfaces(renderer, eye, { scene: cabin.scene }), lit = () => new THREE.MeshBasicMaterial({ toneMapped: false });
  const bow = new THREE.Mesh(screenShape(), lit()), touch = new THREE.Mesh(new THREE.PlaneGeometry(0.2494, 0.1978), lit()); bow.receiveShadow = false; touch.position.z = 0.0032; cabin.scene.add(bow); cabin.box.add(touch);
  surfaces.add(cluster, bow, { hit: 'mesh' }); surfaces.add(panel, touch, { hit: 'planar' });
  // The third place: the same texture as the curved screen, but only the part with the speed button in it, and only its light.
  // No hit box is ever put here, so it can't be pressed.
  const part = { value: new THREE.Vector4() }, head = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uPage: { value: bow.material.map }, uPart: part, uTint: { value: new THREE.Color() }, uPower: { value: 1 } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D uPage; uniform vec4 uPart; uniform vec3 uTint; uniform float uPower; varying vec2 vU; float see(vec2 p) { vec2 inside = step(vec2(0.0), p) * step(p, vec2(1.0)); vec3 c = texture2D(uPage, uPart.xy + p * uPart.zw).rgb; return max(c.r, max(c.g, c.b)) * inside.x * inside.y; } void main() { float k = see(vU) + 0.07 * see(vU - vec2(0.0, 0.025)); gl_FragColor = vec4(uTint * k * uPower, 1.0);\n#include <colorspace_fragment>\n}' }));
  head.position.copy(at(0, 206, 1.6)); head.rotation.set(-TILT - 0.25, 0, 0); head.scale.set(0.46, 0.42, 1); head.renderOrder = 12; head.raycast = () => {}; cabin.scene.add(head);
  // Where the light comes from: the same part again, back to front, in the well on top of the dashboard.
  cabin.well.geometry = cabin.well.geometry.clone(); { const uv = cabin.well.geometry.attributes.uv, nu = 21; for (let i = 0; i < uv.count; i++) uv.setXY(i, (i % nu) / 20, Math.floor(i / nu) / 4); } cabin.well.material = head.material.clone(); Object.assign(cabin.well.material, { depthTest: true }); Object.assign(cabin.well.material.uniforms, { uPage: head.material.uniforms.uPage, uPart: part, uTint: head.material.uniforms.uTint, uPower: { value: 0.35 } }); cabin.well.renderOrder = 11;
  // #endregion screens
  const solid = new Set([bow, touch, cabin.rim]); cabin.scene.traverse((o) => { if (o.isMesh && !solid.has(o)) o.raycast = () => {}; });

  // #region glass
  // The world is drawn into a picture first, so that the rain on the windscreen can bend it.
  const view = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, uniforms: { uWorld: { value: view.texture }, uSize: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uRain: { value: 0 }, uTime: u.uTime, uPhase: { value: 0 }, uWiping: { value: 0 }, uSpeed: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `${GLASS} void main() { vec2 p = vec2(gl_FragCoord.x / uDpr, ${TALL}.0 - gl_FragCoord.y / uDpr), uv = vec2(p.x / uSize.x, 1.0 - p.y / uSize.y); vec3 d = uRain > 0.0 ? drops(vec2(p.x - uSize.x * 0.5, p.y)) : vec3(0.0); vec2 bent = clamp(uv - d.xy * d.z * vec2(70.0, 110.0) / uSize, 0.002, 0.998); vec3 c = d.z > 0.0 ? mix(texture2D(uWorld, uv).rgb, textureLod(uWorld, bent, 1.0).rgb * (0.72 + 0.35 * d.y), d.z) : texture2D(uWorld, uv).rgb; if (uRain > 0.0) { vec2 q = vec2(p.x - uSize.x * 0.5, p.y - 150.0); float far = length(q), way = atan(q.y, q.x) * 46.0; for (int l = 0; l < 3; l++) { float n = float(l), w = way * (1.0 + 0.6 * n) + n * 9.0, id = floor(w), go = log(far + 20.0) * 2.6 - uTime * (2.0 + uSpeed * 0.10) * (1.0 - 0.18 * n) + hash(vec2(id, n), 3.0) * 20.0; float on = step(hash(vec2(id, floor(go)), 8.0 + n), uRain * 0.75), thin = 1.0 - abs(fract(w) - 0.5) * 2.0, tail = fract(go); c += (texture2D(uWorld, vec2(0.5, 0.95)).rgb * 0.30 + 0.015) * on * thin * smoothstep(0.55, 0.62, tail) * smoothstep(0.95, 0.75, tail) * smoothstep(10.0, 90.0, far) * 0.7; } } vec3 glow = textureLod(uWorld, uv, 3.0).rgb + textureLod(uWorld, uv, 4.5).rgb; c = c * 0.93 + glow * 0.045; float edge = length((uv - vec2(0.5, 0.6)) * vec2(0.9, 0.8)); c *= 1.0 - 0.5 * edge * edge; gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); glass.frustumCulled = false; glass.renderOrder = 10; glass.raycast = () => {}; cabin.scene.add(glass);
  const blades = [-168, 26].map((x) => { const g = new THREE.Group(), arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.007, 0.004).translate(0.23, 0, 0), cabin.M.soft), rubber = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.011, 0.012).translate(0.37, 0.004, 0), cabin.M.gloss); g.add(arm, rubber); g.position.copy(at(x, 322, 1.0)); g.rotation.order = 'YXZ'; g.rotation.x = -TILT; for (const m of [arm, rubber]) m.raycast = () => {}; cabin.scene.add(g); return g; });
  // #endregion glass

  // #region light
  const pm = new THREE.PMREMGenerator(renderer); let env = null, envFor = '', high = 0; const tint = new THREE.Color(), sunIn = new THREE.Vector3(), lampIn = new THREE.Vector3(), turn = new THREE.Quaternion();
  function sky() { const m = value('time'), r = value('rain') / 100, key = `${Math.round(m / 20)} ${Math.round(r * 4)}`; high = setSky(m, r); if (key !== envFor) { envFor = key; cabin.roomMat.uniforms.uTop.value.copy(u.uTop.value); cabin.roomMat.uniforms.uHor.value.copy(u.uHor.value); const next = pm.fromScene(cabin.room, 0.02); cabin.scene.environment = next.texture; env?.dispose(); env = next; } }
  /** Light the cabin from the world: the sun through the glass while it's up, and each lamp as it goes over your head. */
  function light(z, now) {
    const night = u.uNight.value, tunnel = z.tunnel ? 1 : 0; car.dark = mix(car.dark ?? tunnel, tunnel, 0.16); const t = car.dark; turn.setFromEuler(out.rotation).invert(); sunIn.copy(u.uSun.value).applyQuaternion(turn);
    const gap = tunnel ? 16 : 32, phase = (((car.s + (tunnel ? 8 : 16)) % gap) / gap - 0.5) * 2, lamp = tunnel ? 0.9 : z.village * night, pass = Math.exp(-phase * phase * 5); lampIn.set(tunnel ? 0.05 : -0.9, 1.25, phase * 1.9 - 0.25).normalize();
    const through = step(0.95, 0.35, sunIn.z) * step(-0.05, 0.12, sunIn.y) * (1 - t); const s = cabin.sun; if (lamp > 0.25) { s.position.copy(lampIn).multiplyScalar(2).add(s.target.position); s.color.setRGB(1, 0.66, 0.34); s.intensity = 2.6 * lamp * pass; } else { sunIn.y = Math.max(sunIn.y, 0.16); s.position.copy(sunIn).normalize().multiplyScalar(2).add(s.target.position); s.color.copy(u.uSunCol.value); s.intensity = 0.95 * through; }
    cabin.scene.environmentIntensity = mix(1.5, 0.05, t); cabin.fill.color.copy(u.uAmb.value).lerp(tint.setRGB(0.5, 0.33, 0.17), t); cabin.fill.intensity = mix(2.6, 0.6, t);
    const glow = Math.max(night, t); cabin.panel.intensity = 0.012 + 0.05 * glow; cabin.HALO.color.set(colour).multiplyScalar(0.35 + 0.85 * glow); cabin.panel.color.set(colour); for (const m of [bow, touch]) m.material.color.setScalar(mix(1, 0.75, glow));
    head.visible = cabin.well.visible = on('hud'); head.material.uniforms.uTint.value.set(last.over ? '#ff3a26' : colour); head.material.uniforms.uPower.value = mix(1.5, 0.75, glow);
    const lights = Math.max(step(0.15, 0.5, night), t); u.uLamp.value = lights; u.uFull.value += ((on('beam') ? 1 : 0) - u.uFull.value) * 0.25; void now; }
  let colour = '#46d0ff'; $('light').addEventListener('change', (e) => { colour = e.target.value; panel.style.setProperty('--glow', colour); cluster.style.setProperty('--glow', colour); });
  // #endregion light

  let W = 0, D = 0, level = 0; const LEVELS = [[2, 1.5, 4], [2, 1.15, 4], [1.6, 1, 2], [1.35, 0.8, 0]];
  function fit() {
    const w = width(), d = Math.min(devicePixelRatio || 1, LEVELS[level][0]), q = Math.min(devicePixelRatio || 1, LEVELS[level][1]); if (w === W && d === D && view.q === q) return; W = w; D = d; view.q = q;
    renderer.setPixelRatio(d); renderer.setSize(w, TALL, false); eye.aspect = w / TALL; eye.updateProjectionMatrix(); out.aspect = w / (HORIZON * 2); out.setViewOffset(w, HORIZON * 2, 0, 0, w, WINDOW); view.samples = LEVELS[level][2]; view.setSize(Math.round(w * q), Math.round(WINDOW * q)); glass.material.uniforms.uSize.value.set(w, WINDOW); glass.material.uniforms.uDpr.value = d; world.halo.material.uniforms.uTall.value = FOCAL * q;
    const s = $('speed'); part.value.set(s.offsetLeft / cluster.offsetWidth, 1 - (s.offsetTop + s.offsetHeight) / cluster.offsetHeight, s.offsetWidth / cluster.offsetWidth, s.offsetHeight / cluster.offsetHeight); surfaces.invalidate();
  }

  let placed = -1, wipe = 9, lastFrame = 0, frames = 0; const REST = [0, 2.6, 1.0, 0.25];
  function frame(ms, still) {
    const now = ms / 1000, dt = still ?? Math.min(0.05, lastFrame ? now - lastFrame : 0.016); lastFrame = now; frames++; fit(); sky();
    for (let i = 0; i < 2; i++) drive(dt / 2, world); const r = world.route.sample(car.s, car.x), rain = value('rain') / 100; world.update(dt, u.uTime.value + dt, car);
    const yaw = Math.atan2(-r.hx, -r.hz) - car.face, pitch = Math.atan(r.slope) * 0.85 + car.dive; out.position.set(r.x, r.y + 1.22 + car.shake, r.z); out.rotation.set(pitch + car.shake * 0.6, yaw, car.roll); out.updateMatrixWorld(); behind.position.copy(out.position); behind.rotation.set(-pitch - 0.01, yaw + Math.PI, -car.roll); behind.updateMatrixWorld();
    u.uLampDir.value.set(0, -0.012, -1).applyQuaternion(out.quaternion).normalize(); u.uLampAt.value.set(0, -0.55, -1.4).applyQuaternion(out.quaternion).add(out.position); light(r, now);
    // Wipers: faster in heavier rain.
    const pause = 1.15 + REST[rain > 0.7 ? 3 : rain > 0.35 ? 2 : 1], was = wipe, wiping = on('wipers') || wipe < 1.15; wipe += dt; if (wipe > pause) wipe = on('wipers') ? 0 : 99; if (wipe < was || (was < 0.57 && wipe >= 0.57)) sound?.wiper(); const g = glass.material.uniforms; g.uPhase.value = Math.min(wipe, pause); g.uWiping.value = wiping ? pause : 0; g.uRain.value = r.tunnel ? Math.max(0, g.uRain.value - dt * 0.2) : mix(g.uRain.value, rain, Math.min(1, dt * 2)); if (rain === 0 && g.uRain.value < 0.02) g.uRain.value = 0; g.uSpeed.value = 12 + car.v * 2;
    const a = 0.12 + 1.62 * (wipe < 1.15 ? 0.5 - 0.5 * Math.cos(wipe / 1.15 * Math.PI * 2) : 0); blades.forEach((b) => { b.rotation.z = a; b.visible = wiping; });
    cabin.wheel.rotation.z = -car.wheel * 2.1; readouts(now, world.route); sound?.drive({ v: car.v, pull: car.pull, wet: rain, tunnel: !!r.tunnel, off: car.offRoad, near: car.near });
    renderer.toneMappingExposure = mix(0.95, 1.25, u.uNight.value); renderer.setRenderTarget(view); renderer.clear(); renderer.render(world.scene, out);
    if (frames % 3 === 1) { world.halo.material.uniforms.uTall.value = 330; renderer.setRenderTarget(cabin.back); renderer.clear(); renderer.render(world.scene, behind); world.halo.material.uniforms.uTall.value = FOCAL * view.q; }
    renderer.setRenderTarget(null); renderer.clear(); renderer.render(cabin.scene, eye);
    // Put the hit boxes in place as soon as there's a picture, so that the very first touch can be a drag.
    if (surfaces.stats.uploads !== placed) { placed = surfaces.stats.uploads; surfaces.update(); }
  }

  // #region press
  /** Pixels from the middle of the steering wheel. */
  const fromWheel = (e) => { const b = canvas.getBoundingClientRect(), k = canvas.clientWidth / b.width; return [(e.clientX - b.left) * k - W / 2, (e.clientY - b.top) * k - 630]; };
  const onRim = (e) => { const r = Math.hypot(...fromWheel(e)); return r > 138 && r < 215; };
  // A finger on the wheel turns it. A finger on the windscreen steers sideways, and can still scroll the page up and down.
  canvas.addEventListener('touchstart', (e) => { if (e.target === canvas && onRim(e.touches[0])) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => { if (e.target !== canvas || hold.pointer !== null || e.button) return; const [x, y] = fromWheel(e); hold.pointer = e.pointerId; hold.round = onRim(e); hold.from = hold.round ? Math.atan2(y, x) : e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== hold.pointer) return; const [x, y] = fromWheel(e); let d; if (hold.round) { const a = Math.atan2(y, x); d = Math.atan2(Math.sin(a - hold.from), Math.cos(a - hold.from)) / 2.1; hold.from = a; } else { d = (e.clientX - hold.from) / 260; hold.from = e.clientX; } car.wheel = clamp(car.wheel + d, -1, 1); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, (e) => { if (e.pointerId === hold.pointer) hold.pointer = null; });
  // #endregion press

  // Draw while it's on the screen, and drop to a lighter picture if this device can't keep up.
  let visible = true, raf = 0, lost = false, count = 0, script = 0, since = 0, slowest = 0, told = 0, first = true;
  function loop(ms) {
    raf = 0; if (!visible || lost) return; const t = performance.now(); frame(ms); script += performance.now() - t; if (since) slowest = Math.max(slowest, t - (loop.last ?? t)); loop.last = t; count++;
    if (!since) { since = t; count = script = slowest = 0; } else if (t - since > (first ? 2500 : 4000)) { const fps = count / (t - since) * 1000; if (!first && told < 2 && window.__gfx?.report) { told++; window.__gfx.report('cockpit-perf', `${fps.toFixed(0)} pictures a second, ${(script / count).toFixed(1)} ms of script each`, { w: canvas.width, h: canvas.height, fps, level, ms: script / count, slowest }); } if (!first && fps < 47 && level < LEVELS.length - 1) { level++; told = 0; } first = false; since = t; count = script = slowest = 0; }
    raf = requestAnimationFrame(loop);
  }
  const go = () => { if (!raf && visible && !lost && !api.stopped) { lastFrame = 0; since = 0; loop.last = null; raf = requestAnimationFrame(loop); } };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; say('The graphics chip dropped the picture. It should come back by itself.'); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; envFor = ''; surfaces.invalidate(); say(''); go(); });
  const api = { car, drive: (dt) => { drive(dt, world); world.update(dt, 0, car); }, cabin, world, surfaces, eye, frame, bow, touch, head, stopped: false, stop() { api.stopped = true; cancelAnimationFrame(raf); raf = 0; }, go() { api.stopped = false; go(); }, get frames() { return frames; }, get level() { return level; } }; window.__cockpit = api;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) go(); }, { rootMargin: '80px' }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound?.set(false); else if (on('sound')) sound?.set(true); });
}

/** With no WebGL or no HTML-in-canvas, the controls are left as ordinary HTML. */
function plain(why) { const div = Object.assign(document.createElement('div'), { className: 'plain-cockpit' }); canvas.replaceWith(div); div.append(cluster, panel); say(why); }
if (!supported) plain('Your browser can’t draw HTML into a canvas, so these are the controls with no car round them.');
else try { start(); } catch (error) { plain(`The 3D scene didn’t start (${error.message}). These are its controls.`); window.__gfx?.report?.('cockpit-error', String(error)); }
import('./checks.js');
