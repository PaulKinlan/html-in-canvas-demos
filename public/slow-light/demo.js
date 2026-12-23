// Light that goes at 290 pixels a second. The page is glass: light goes slower in the letters, so it bends,
// and red, green and blue go at different speeds in there, so they come apart.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { dragDraws } from '/lib/drag-draws.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('dark'), page = $('page'), dense = $('dense'), again = $('again');
const reduced = matchMedia('(prefers-reduced-motion: reduce)'); if (reduced.matches) again.checked = false;
const FAST = 0.6, WAVE = 14, STEPS = 480, TURN = 2 * Math.asin(FAST * Math.sin(Math.PI / WAVE));   // cells a step, cells in a wave, steps a second, and how far a wave turns in a step
const LONG = 5 * 2 * Math.PI / TURN;                                                                 // a flash is five waves long

const COMMON = 'float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }\nfloat inkOf(vec4 t) { return max(t.r, max(t.g, t.b)); }\n';
// #region light
// Three waves at once, one for each colour, in r, g and b. Each step works out the next height from the last
// two. The only thing the page does is set how fast each colour goes at each point.
const LIGHT = COMMON + `
uniform sampler2D uNow, uWas, uGlass; uniform vec2 uSize; uniform vec4 uBeam, uFlash; uniform vec3 uSlow;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), top = textureSize(uNow, 0) - 1; vec3 h = texelFetch(uNow, at, 0).rgb;
  vec3 l = texelFetch(uNow, max(at - ivec2(1, 0), ivec2(0)), 0).rgb, r = texelFetch(uNow, min(at + ivec2(1, 0), top), 0).rgb, u = texelFetch(uNow, max(at - ivec2(0, 1), ivec2(0)), 0).rgb, d = texelFetch(uNow, min(at + ivec2(0, 1), top), 0).rgb;
  vec3 fast = ${FAST.toFixed(2)} / mix(vec3(1.0), uSlow, texelFetch(uGlass, at, 0).r); vec2 p = gl_FragCoord.xy, side = min(p, uSize - p); float soak = smoothstep(24.0, 0.0, min(side.x, side.y)) * 0.12;
  vec3 next = h + (h - texelFetch(uWas, at, 0).rgb) * (1.0 - soak - 0.0004) + fast * fast * (l + r + u + d - 4.0 * h);
  // The lamp: a short burst, shaped so that it only goes one way. With no direction it's a round flash.
  if (uFlash.x >= 0.0 && uFlash.x < ${LONG.toFixed(1)}) {
    float swell = sin(uFlash.x / ${LONG.toFixed(1)} * 3.14159); vec2 q = p - uBeam.xy; float ahead = dot(q, uBeam.zw), across = dot(q, vec2(-uBeam.w, uBeam.z));
    next += dot(uBeam.zw, uBeam.zw) > 0.5 ? swell * swell * 0.105 * sin(uFlash.x * ${TURN.toFixed(5)} - ahead * ${(2 * Math.PI / WAVE).toFixed(5)}) * exp(-ahead * ahead / 60.0 - across * across / (uFlash.y * uFlash.y)) : swell * swell * 0.42 * sin(uFlash.x * ${TURN.toFixed(5)}) * exp(-dot(q, q) / 12.0);
  }
  outColor = vec4(clamp(next, -8.0, 8.0), 1);
}`;
// #endregion light

// #region look
const GLASS = COMMON + 'uniform sampler2D uPage; void main() { vec2 e = 0.3 / vec2(textureSize(uPage, 0)); outColor = vec4(vec3((inkOf(texture(uPage, vUv + e)) + inkOf(texture(uPage, vUv - e)) + inkOf(texture(uPage, vUv + vec2(e.x, -e.y))) + inkOf(texture(uPage, vUv + vec2(-e.x, e.y)))) * 0.25), 1); }';
// Film: it remembers where the light has been, and forgets slowly.
const FILM = `
uniform sampler2D uFilm, uNow; uniform float uKeep, uGain;
void main() { vec3 h = texture(uNow, vUv).rgb; outColor = vec4(texture(uFilm, vUv).rgb * uKeep + h * h * uGain, 1); }`;
const BLUR = 'uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec3 s = vec3(0); float w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 9.0); s += min(texture(uFrom, vUv + uStep * float(i)).rgb, vec3(3.0)) * k; w += k; } outColor = vec4(s / w, 1); }';
const LOOK = COMMON + `
uniform sampler2D uNow, uFilm, uGlow, uPage; uniform vec2 uSize;
void main() {
  vec2 f = 1.0 / uSize; vec3 h = texture(uNow, vUv).rgb, film = texture(uFilm, vUv).rgb, glow = texture(uGlow, vUv).rgb; vec4 t = texture(uPage, vUv); float ink = inkOf(t);
  vec2 edge = vec2(inkOf(texture(uPage, vUv + vec2(f.x, 0))) - inkOf(texture(uPage, vUv - vec2(f.x, 0))), inkOf(texture(uPage, vUv + vec2(0, f.y))) - inkOf(texture(uPage, vUv - vec2(0, f.y)))); float rim = length(edge);
  vec3 c = vec3(0.010, 0.012, 0.024) + vec3(0.012, 0.014, 0.030) * (1.0 - length(vUv - vec2(0.5, 0.35)));
  c += ink * vec3(0.040, 0.050, 0.078) * (0.7 + 0.6 * (1.0 - vUv.y)) + rim * (vec3(0.10, 0.13, 0.19) * (0.55 + 0.75 * max(dot(edge, vec2(0.5, 0.8)), 0.0)) + min(glow, vec3(0.5)) * 0.9);     // the glass itself, in the dark
  film = log(1.0 + film * 5.0) * 0.30; film = max(mix(vec3(dot(film, vec3(0.33))), film, 1.7), 0.0); glow = log(1.0 + glow * 4.0) * 0.12; c += (film + glow) * (1.0 - 0.35 * ink) + film * rim * 0.8; vec3 crest = max(h, 0.0); c += crest * crest * 2.6 + max(-h, 0.0) * 0.05;
  float most = max(c.r, max(c.g, c.b)); c = mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))), smoothstep(1.2, 5.0, most) * 0.5); c = 1.0 - exp(-c * 1.55);
  outColor = vec4(pow(c, vec3(0.86)) + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, flash = -1, beam = [0, 0, 0, 0], wide = 24, next = 0.25, turnOf = 0, fresh = true, aim = null;
/** How many times slower each colour is in the glass. Real glass only differs by about 1% from red to blue. */
const slow = () => { const n = 1.12 + dense.valueAsNumber / 100 * 0.62; return [1 + (n - 1) * 0.80, n, 1 + (n - 1) * 1.24]; };
function floats(gl, w, h) {
  const one = () => { const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; if (ok) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (!ok && !gl.isContextLost()) throw new Error("this GPU can't draw to 32 bit floats"); return { tex, fbo, w, h }; };
  return [one(), one(), one()];
}
const scene = pageScene(canvas, page, {
  name: 'slow-light', status: $('status'),
  setup({ sim, W, H }) {
    const P = { light: LIGHT, glass: GLASS, film: FILM, blur: BLUR, look: LOOK }, k = {}, w = Math.round(W), h = Math.round(H); for (const n in P) k[n] = sim.program(P[n]);
    k.waves = floats(sim.gl, w, h); k.plan = sim.target(w, h, 'rgba8'); k.seen = sim.target(w, h, 'rgba16f'); k.tape = sim.pair(w, h, 'rgba16f'); k.glow = [0, 1].map(() => sim.target(w >> 2, h >> 2, 'rgba16f'));
    k.free = () => { sim.free(...k.waves, k.plan, k.seen, k.tape, ...k.glow); for (const n in P) sim.gl.deleteProgram(k[n].p); }; fresh = true; flash = -1; return k;
  },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const uSize = [Math.round(W), Math.round(H)]; if (changed || fresh) { sim.run(k.glass, k.plan, { uPage: tex }); fresh = false; }
    clock += dt; calm += dt;
    if (clock > next && (again.checked && calm < 45 || turnOf === 0 && !reduced.matches)) shine(...shows(W, H)[turnOf++ % 3]);
    owed = Math.min(STEPS / 5, owed + dt * STEPS); const [red, green, blue] = slow(), n = Math.floor(owed); owed -= n;
    for (let i = 0; i < n; i++) {
      const [now, was, to] = k.waves; sim.run(k.light, to, { uNow: now, uWas: was, uGlass: k.plan, uSize, uBeam: beam, uFlash: [flash, wide, 0, 0], uSlow: [red, green, blue] }); k.waves = [to, now, was]; if (flash >= 0 && ++flash > LONG) flash = -1;
      if (i % 3 === 2 || i === n - 1) { sim.run(k.film, k.tape.write, { uFilm: k.tape.read, uNow: k.waves[0], uKeep: Math.exp(-3 / STEPS / 1.5), uGain: 0.075 }); k.tape.swap(); }
    }
    sim.run(k.blur, k.glow[1], { uFrom: k.tape.read, uStep: [1 / k.glow[1].w, 0] }); sim.run(k.blur, k.glow[0], { uFrom: k.glow[1], uStep: [0, 1 / k.glow[1].h] });
    sim.run(k.film, k.seen, { uFilm: k.waves[0], uNow: k.waves[0], uKeep: 1, uGain: 0 });     // a copy that can be read smoothly
    sim.run(k.look, null, { uNow: k.seen, uFilm: k.tape.read, uGlow: k.glow[0], uPage: tex, uSize });
    return calm < (again.checked ? 52 : turnOf ? 9 : 0.3);
  },
});
// #endregion run

// #region aim
/** The flashes it does by itself: where from, where to and how wide. */
const shows = (W, H) => [[10, 34, W * 0.62, H * 0.40, 30], [W - 12, H * 0.60, W * 0.20, H * 0.10, 26], [W * 0.5, H - 14, W * 0.40, 0, 110]];
function shine(x, y, tx, ty, w = 24) { const d = Math.hypot(tx - x, ty - y); beam = d > 14 ? [x, y, (tx - x) / d, (ty - y) / d] : [x, y, 0, 0]; wide = w; flash = 0; next = clock + 4.6; scene.wake(); }
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
dragDraws(canvas);
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest('input, button, label, h2')) return; aim = { from: spot(e), id: e.pointerId }; });
addEventListener('pointerup', (e) => { if (aim?.id !== e.pointerId) return; calm = 0; turnOf ||= 1; shine(...aim.from, ...spot(e)); aim = null; });
addEventListener('pointercancel', () => { aim = null; });
$('flash').addEventListener('click', () => { const b = canvas.getBoundingClientRect(); calm = 0; shine(...shows(b.width, b.height)[turnOf++ % 3]); });
for (const t of ['input', 'change']) page.addEventListener(t, () => { calm = 0; scene.wake(); });
page.addEventListener('submit', (e) => e.preventDefault());
// #endregion aim
window.__light = { get frames() { return scene.frames; }, get clock() { return clock; }, get calm() { return calm; }, get beam() { return beam; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The page says where the glass is', expect: 'pass', why: 'Draw white text with no background and count the pixels that would be glass and the ones that would be empty',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px;color:#fff;font:900 60px/70px system-ui">Slow</div>', 240, 70), { data } = pixels(f); let glass = 0, empty = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 150) glass++; else if (data[i] < 20) empty++; return need(glass > 500 && empty > glass, `${glass} pixels are glass and ${empty} are empty.`); } },
  { name: 'A flash comes out of the glass as late as it should', expect: 'pass', why: 'Run the same wave rule along two lines of 900 points, one with 200 points of glass in it at 1.5 times slower, and compare when the flash gets to the far end. The sum allows for the grid, which slows short waves down a little more',
    run: async () => {
      const run = (glass) => { let a = new Float64Array(900), b = new Float64Array(900), sum = 0, when = 0; for (let t = 0; t < 1900; t++) { const c = new Float64Array(900); for (let i = 1; i < 899; i++) { const v = FAST / (glass && i >= 400 && i < 600 ? 1.5 : 1); c[i] = 2 * a[i] - b[i] + v * v * (a[i - 1] + a[i + 1] - 2 * a[i]); } if (t < 240) c[150] += Math.sin(t / 240 * Math.PI) ** 2 * Math.sin(t * TURN); b = a; a = c; if (t < 1350) { sum += a[700] ** 2; when += t * a[700] ** 2; } } return when / sum; };
      const speed = (v) => { const k = 2 * Math.asin(Math.sin(TURN / 2) / v); return v * v * Math.sin(k) / Math.sin(TURN); }, want = 200 / speed(FAST / 1.5) - 200 / speed(FAST), got = run(true) - run(false); return need(Math.abs(got - want) < want * 0.08, `${got.toFixed(0)} steps late. The sum says ${want.toFixed(0)}.`);
    } },
  { name: 'An edit raises one paint event for the page', expect: 'pass', why: 'Change the text in a drawable element and read changedElements. The light meets the new glass from the next step',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Slow</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Fast'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
