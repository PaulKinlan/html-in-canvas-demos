// Frost on a window. Frost grows in from the frame and on the painted letters of a live form, as six-armed
// crystals. The letters are colder than the glass, so they frost first. Breathe on it, or draw with a
// warm finger, and it melts. Then it grows back.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('pane'), page = $('page'), listen = $('listen');
const STEP = 1 / 90, REST = 75, FRAME = 13;

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// A dice roll for one cell at one step, all in whole numbers.
float roll(ivec2 c, int step, int salt) { highp uvec3 v = uvec3(uvec2(c + 4096), uint(step * 8 + salt)) * uvec3(1597334673u, 3812015801u, 2798796415u); highp uint h = v.x ^ v.y ^ v.z; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; h *= 3266489917u; h ^= h >> 16u; return float(h >> 8u) / 16777216.0; }
const float FRAME = ${FRAME}.0, SIXTH = 1.0471976, PI = 3.1415927, TAU = 6.2831853, BRANCH = 0.12;
uniform vec2 uSize;
`;

// #region outside
// The street outside, drawn once and blurred by mipmaps for the frosted parts.
const OUTSIDE = COMMON + `
void main() {
  vec2 p = vUv * uSize; float y = vUv.y; vec3 c = mix(vec3(0.05, 0.07, 0.16), vec3(0.20, 0.22, 0.34), smoothstep(0.0, 0.75, y));
  c += vec3(0.9) * step(0.993, hash(floor(p / 3.0))) * smoothstep(0.5, 0.1, y);
  // Houses across the road, with lit windows, and snow on the ground.
  float roofs = uSize.y * 0.56 + 26.0 * sin(p.x * 0.021) + 18.0 * step(0.5, fract(p.x / 90.0)); if (p.y > roofs) { c = vec3(0.07, 0.06, 0.09); vec2 w = vec2(mod(p.x, 34.0), mod(p.y - roofs, 30.0)); float lit = step(0.45, hash(floor(vec2(p.x / 34.0, (p.y - roofs) / 30.0)))); c = mix(c, vec3(1.0, 0.66, 0.28) * (0.6 + 0.5 * hash(floor(p / 34.0) + 3.0)), lit * step(9.0, w.x) * step(w.x, 25.0) * step(8.0, w.y) * step(w.y, 22.0)); }
  float ground = uSize.y * 0.80 + 8.0 * sin(p.x * 0.013); if (p.y > ground) c = mix(vec3(0.55, 0.60, 0.75), vec3(0.30, 0.33, 0.46), (p.y - ground) / (uSize.y - ground));
  for (int i = 0; i < 9; i++) { float k = float(i); vec2 b = vec2(hash(vec2(k, 1)) * uSize.x, uSize.y * (0.30 + 0.45 * hash(vec2(k, 2)))); c += mix(vec3(1.0, 0.55, 0.20), vec3(0.9, 0.2, 0.2), step(0.6, hash(vec2(k, 4)))) * 0.5 * exp(-length(p - b) / (12.0 + 18.0 * hash(vec2(k, 3)))); }
  outColor = vec4(c, 1);
}`;
// #endregion outside

// #region ice
// The front of the frost, one texel for 2 by 2 CSS pixels: r is how long that spot has been frozen (it shows once it
// passes 0.6), b is warmth from your breath or finger. The frost starts where it's coldest and spreads from frozen
// spots into their neighbours, faster where it's colder.
const ICE = COMMON + `
uniform sampler2D uIce, uPage; uniform float uDt, uStart, uBreath, uRate; uniform int uStep; uniform vec4 uFinger; uniform vec2 uWas, uMouth; uniform float uReach; uniform vec4 uKeep;
vec2 cold(vec2 p) {
  // How near the frame is, and how much paint there is here. The paint on the glass is colder than the glass.
  float edge = min(min(p.x, uSize.x - p.x), min(p.y, uSize.y - p.y)) - FRAME, ink = 0.0;
  for (int i = 0; i < 5; i++) { vec2 o = vec2(i == 1 ? 3.0 : i == 2 ? -3.0 : 0.0, i == 3 ? 3.0 : i == 4 ? -3.0 : 0.0); ink += texture(uPage, (p + o) / uSize).a; }
  return vec2(exp(-max(edge, 0.0) / 60.0), ink / 5.0);
}
void main() {
  ivec2 size = textureSize(uIce, 0), c = ivec2(vUv * vec2(size)); vec2 p = vUv * uSize; vec4 me = texelFetch(uIce, c, 0);
  float ice = me.r, warm = me.b; if (uStart > 0.5) { ice = 0.0; warm = 0.0; }
  // Warmth spreads out and fades.
  float around = 0.25 * (texelFetch(uIce, c + ivec2(1, 0), 0).b + texelFetch(uIce, c - ivec2(1, 0), 0).b + texelFetch(uIce, c + ivec2(0, 1), 0).b + texelFetch(uIce, c - ivec2(0, 1), 0).b);
  warm = mix(warm, around, 0.5) * exp(-uDt * 0.30); warm += uBreath * uDt * 4.0 * smoothstep(170.0, 40.0, length((p - uMouth) * vec2(1.0, 1.4)) / uReach + 50.0 * noise(p * 0.02));
  if (uFinger.z > 0.5) { vec2 a = uWas, b = uFinger.xy, ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0); warm = max(warm, 1.3 * smoothstep(17.0, 9.0, length(p - a - ab * t))); }
  warm = min(warm, 2.5);
  vec2 cf = cold(p); float k = 0.30 + 0.70 * cf.x + 0.60 * cf.y - warm;
  // The two buttons are kept clear, so you can always read them.
  vec2 off = max(uKeep.xy - p, p - uKeep.zw); k -= 1.3 * smoothstep(9.0, 0.0, max(off.x, off.y));
  float next = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) next = max(next, texelFetch(uIce, c + ivec2(x, y), 0).r);
  if (min(min(p.x, uSize.x - p.x), min(p.y, uSize.y - p.y)) < FRAME) ice = 0.0;
  else if (k < 0.24) ice = max(0.0, ice - uDt * (0.24 - k) * 14.0);
  else {
    // A spot starts by itself only where it's coldest. Otherwise it waits for a frozen neighbour.
    float go = (ice > 0.0 || next > 0.6 || roll(c, uStep, 0) < uRate * 0.0004 * smoothstep(0.92, 1.05, k)) ? 1.0 : 0.0;
    ice = min(1.6, ice + go * uDt * uRate * smoothstep(0.40, 0.92, k) * (0.4 + 1.2 * roll(c, uStep, 1)));
  }
  outColor = vec4(ice, 0, warm, 1);
}`;
// #endregion ice

// #region look
const LOOK = COMMON + `
uniform sampler2D uIce, uPage, uOut; uniform float uClock;
// Ice ferns. The glass is split into grains, each one a crystal turned its own way. A crystal has six arms, and each arm
// has branches every few pixels at 60 degrees to it, shorter towards its tip.
float fern(vec2 p, float grain, out float glint, out float out_) {
  vec2 g = floor(p / grain), sd = vec2(0); float best = 1e9, th = 0.0, id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 n = g + vec2(i, j), s = (n + 0.15 + 0.7 * vec2(hash(n), hash(n + 7.0))) * grain; float d = length(p - s); if (d < best) { best = d; sd = s; th = hash(n + 3.0) * SIXTH; id = hash(n + 11.0); } }
  vec2 q = p - sd; float r = length(q), a = mod(atan(q.y, q.x) - th, SIXTH) - SIXTH * 0.5; vec2 u = vec2(cos(a), abs(sin(a))) * r;
  float reach = grain * (0.55 + 0.25 * id), arm = smoothstep(1.3, 0.35, u.y) * smoothstep(reach, reach - 3.0, u.x);
  float gap = grain * 0.10, t = u.x - u.y * 0.57735, br = abs(fract(t / gap) - 0.5) * gap * 0.866, len = (reach - u.x) * 0.5 + 1.5;
  float branch = smoothstep(1.0, 0.25, br) * smoothstep(len, len - 2.0, u.y) * step(0.0, t);
  glint = id; out_ = clamp(r / reach, 0.0, 1.2); return max(arm, branch * 0.8);
}
void main() {
  vec2 p = vUv * uSize, f = 1.0 / uSize; vec3 c = textureLod(uOut, vUv, 0.0).rgb;
  vec4 t = texture(uPage, vUv); c = mix(c, t.rgb / max(t.a, 0.01), t.a);
  vec4 st = texture(uIce, vUv); float shown = smoothstep(0.55, 0.85, st.r), old = smoothstep(0.9, 1.6, st.r);
  // Big ferns on the glass, finer ones on the paint and near the frame, and a white film where it's been frozen a while.
  float ink = texture(uPage, vUv).a, edge = min(min(p.x, uSize.x - p.x), min(p.y, uSize.y - p.y)), g1, g2, o1, o2;
  // Each crystal shows from its middle outwards as the front reaches it, so the edge of the frost is ragged.
  float big = fern(p, 78.0, g1, o1) * smoothstep(0.45 + 0.5 * o1, 0.60 + 0.5 * o1, st.r), fine = fern(p + 31.0, 26.0, g2, o2) * smoothstep(0.45 + 0.5 * o2, 0.60 + 0.5 * o2, st.r);
  float lines = max(big * (1.0 - 0.5 * ink), fine * (0.35 + 0.65 * max(ink, smoothstep(60.0, 15.0, edge))));
  float frost = clamp(lines * 0.85 + (old * 0.22 + shown * 0.05) * (0.4 + 0.9 * noise(p * 0.04)) * (1.0 - 0.7 * ink), 0.0, 1.0);
  vec3 behind = textureLod(uOut, vUv, 3.0).rgb * 0.6 + textureLod(uOut, vUv, 5.5).rgb * 0.5, ice = behind + vec3(0.74, 0.84, 0.98) * (0.55 + 0.30 * old);
  float spark = step(0.985, hash(floor(p / 2.0))) * lines * shown * pow(0.5 + 0.5 * sin(uClock * 2.0 + g1 * 50.0 + hash(floor(p / 2.0) + 5.0) * 30.0), 10.0);
  c = mix(c, ice, frost) + vec3(1.0, 0.98, 0.92) * spark;
  // Wet glass where it's melting.
  c += vec3(0.05, 0.06, 0.08) * smoothstep(0.15, 0.8, st.b) * (1.0 - frost);
  // The window frame.
  if (edge < FRAME) { float grain = noise(vec2(p.x + p.y, (p.x - p.y) * 0.05) * 0.4); c = mix(vec3(0.20, 0.12, 0.07), vec3(0.36, 0.22, 0.12), grain) * (0.6 + 0.4 * smoothstep(0.0, FRAME, edge)); } else c *= 0.82 + 0.18 * smoothstep(FRAME, FRAME + 10.0, edge);
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, owed = 0, start = true, steps = 0, held = false, breath = 0, mic = null, extra = 0, reach = 1;
const lines = [];
const scene = pageScene(canvas, page, {
  name: 'frost', status: $('status'),
  setup({ sim, W, H }) {
    const gl = sim.gl, k = { pOut: sim.program(OUTSIDE), pIce: sim.program(ICE), pLook: sim.program(LOOK), ice: sim.pair(Math.ceil(W / 2), Math.ceil(H / 2), 'rgba16f'), out: sim.target(W, H) };
    sim.run(k.pOut, k.out, { uSize: [W, H] }); gl.bindTexture(gl.TEXTURE_2D, k.out.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
    k.free = () => { sim.free(k.ice, k.out); for (const n of ['pOut', 'pIce', 'pLook']) gl.deleteProgram(k[n].p); }; start = true; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const uSize = [W, H]; calm += dt; clock += dt; owed = Math.min(0.05, owed + dt);
    // The longer you blow, the more glass it clears.
    reach = breath > 0 ? Math.min(2.4, reach + dt * 0.6) : 1;
    const keep = [listen.offsetLeft, listen.offsetTop, listen.offsetLeft + listen.offsetWidth, $('breathe').offsetTop + $('breathe').offsetHeight];
    const heard = mic ? mic.level(dt) : 0; if (heard > 0) { breath = Math.max(breath, heard); calm = 0; }
        let n = Math.floor(owed / STEP); owed -= n * STEP; if (extra > 0) { n += Math.min(extra, 40); extra -= Math.min(extra, 40); }
    for (let i = 0; i < n || lines.length; i++, steps++) {
      const [a, b] = lines.shift() ?? [], rub = b ? [...b, 1, 0] : [0, 0, 0, 0];
      sim.run(k.pIce, k.ice.write, { uIce: k.ice.read, uPage: tex, uSize, uDt: STEP, uStart: start ? 1 : 0, uBreath: breath > 0 ? Math.min(1, breath) : 0, uRate: 3.0, uStep: { int: steps % 1000003 }, uFinger: rub, uWas: a ?? [0, 0], uMouth: [W / 2, H * 0.42], uReach: reach, uKeep: keep });
      k.ice.swap(); start = false; breath = Math.max(0, breath - STEP * 0.8);
    }
    sim.run(k.pLook, null, { uIce: k.ice.read, uPage: tex, uOut: k.out, uSize, uClock: clock });
    return calm < REST || breath > 0 || extra > 0 || !!mic;
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
let last = [0, 0];
const spot = (e) => { const r = canvas.getBoundingClientRect(), at = [e.clientX - r.left, e.clientY - r.top]; lines.push([held ? last : at, at]); held = true; last = at; wake(); };
canvas.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('label, button, input')) spot(e); });
addEventListener('pointermove', (e) => { if (held) for (const one of e.getCoalescedEvents?.() ?? [e]) spot(one); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; });
page.addEventListener('input', wake);
// A quick swipe on the window scrolls the page. Hold your finger still for a moment first and it rubs instead: the first
// move after the hold is cancelled, so the browser never starts a scroll. Taps on the heading still edit it.
let down = 0;
canvas.addEventListener('touchstart', (e) => { down = e.target.closest?.('input, label, button') ? 0 : e.timeStamp; }, { passive: true });
canvas.addEventListener('touchmove', (e) => { if (down && e.timeStamp - down > 220 && e.cancelable) e.preventDefault(); else down = 0; }, { passive: false });
// A long heading gets smaller instead of growing into the field.
const words = $('words');
const fit = () => { let px = 64; words.style.fontSize = ''; while (words.offsetHeight > 270 && px > 26) { px -= 4; words.style.fontSize = `${px}px`; } };
words.addEventListener('input', fit);
page.addEventListener('submit', (e) => { e.preventDefault(); breath = 1.6; wake(); });
// #endregion hand

// #region ear
// How loud a breath is depends on the phone, and with gain control off some microphones are very quiet, so there's no
// fixed level to pass. The ear learns how loud the room is (it falls to a quiet moment at once and creeps up slowly),
// and a breath is anything well above that for a tenth of a second. It returns 0 to 1.3.
const makeEar = () => {
  let room = 0, age = 0, held = 0, silent = 0;
  return (rms, dt) => {
    // Exact silence at the start is a microphone warming up. After 0.7 s it's one that cuts quiet sound out, so it counts.
    if (rms < 1e-6 && !age && (silent += dt) < 0.7) return { over: 0, breath: 0 };
    age += dt; const now = Math.max(rms, 0.0004);
    room = !room ? Math.min(now, 0.01) : now < room ? now : room * 10 ** (dt * (age < 0.5 ? 20 : 1.5) / 20);
    const over = 20 * Math.log10(now / room);                // Decibels above the room.
    held = over > 8 ? held + dt : Math.max(0, held - 2 * dt);
    return { over, breath: age > 0.4 && held > 0.1 && over > 8 ? Math.min(1.3, 0.5 + (over - 8) / 14) : 0 };
  };
};
const openMic = async () => {
  // Made before the permission prompt, while the tap still counts, so the browser lets it run.
  const ctx = new AudioContext(); ctx.resume();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const an = ctx.createAnalyser(), buf = new Float32Array(2048), ear = makeEar(); an.fftSize = 2048; ctx.createMediaStreamSource(stream).connect(an);
    let shown = -1; const stats = { over: 0, breaths: 0, loudest: 0, quietest: 1, state: '' };
    return {
      stats,
      level(dt) {
        if (ctx.state !== 'running') ctx.resume();
        an.getFloatTimeDomainData(buf); let sum = 0, mean = 0; for (const v of buf) mean += v / buf.length; for (const v of buf) sum += (v - mean) ** 2;
        const rms = Math.sqrt(sum / buf.length), { over, breath } = ear(rms, dt), bars = Math.max(0, Math.min(8, Math.round(over / 3)));
        stats.state = ctx.state; stats.over = Math.max(stats.over, over); stats.loudest = Math.max(stats.loudest, rms); stats.quietest = Math.min(stats.quietest, rms); if (breath) stats.breaths++;
        // The bar in the button only changes in eighths, so the form isn't painted again on every frame.
        if (bars !== shown) { shown = bars; listen.style.setProperty('--heard', `${bars * 12.5}%`); $('status').textContent = `Listening. Blow on the bottom edge of the phone, or wherever your microphone is. ${'▮'.repeat(bars)}${'▯'.repeat(8 - bars)}`; }
        return breath;
      },
      stop() { stream.getTracks().forEach((t) => t.stop()); ctx.close(); listen.style.removeProperty('--heard'); },
    };
  } catch (err) { ctx.close(); throw err; }
};
const label = (text) => { if (listen.textContent !== text) listen.textContent = text; };
const listenTo = async (on) => {
  mic?.stop(); mic = null; listen.setAttribute('aria-pressed', on);
  if (!on) { localStorage.removeItem('frost-listen'); label('Blow on the window'); $('status').textContent = ''; return; }
  label('Waiting for the microphone');
  try {
    const opened = await openMic(); if (listen.getAttribute('aria-pressed') !== 'true') { opened.stop(); return; }
    mic = opened; label('Listening: blow now'); localStorage.setItem('frost-listen', '1'); wake();
    // The levels go in the page's report, so a microphone that isn't heard can be looked into. No sound is kept or sent.
    setTimeout(() => { if (mic === opened) window.__gfx?.report?.('frost-mic', `Loudest ${opened.stats.over.toFixed(0)} dB above the room, ${opened.stats.breaths} frames of breath`, { ...opened.stats }); }, 12000);
  } catch (err) {
    listen.setAttribute('aria-pressed', 'false'); label('Blow on the window'); localStorage.removeItem('frost-listen');
    $('status').textContent = `No microphone (${err.name}). "Breathe for me" does the same thing.`; window.__gfx?.report?.('frost-mic', `No microphone: ${err.name}`, {});
  }
};
listen.addEventListener('click', () => listenTo(listen.getAttribute('aria-pressed') !== 'true'));
// If you've pressed it on an earlier visit and the browser still allows the microphone, it listens from the start.
if (supported && localStorage.getItem('frost-listen')) navigator.permissions?.query({ name: 'microphone' }).then((p) => { if (p.state === 'granted' && !mic) listenTo(true); }, () => {});
// #endregion ear
window.__frost = { get frames() { return scene.frames; }, get steps() { return steps; }, get kit() { return scene.kit; }, set calm(v) { calm = v; }, breathe: () => { breath = 1.6; wake(); }, grow: (n) => { extra += n; wake(); } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The painted letters are a cold map', expect: 'pass', why: 'Draw gold text with nothing behind it and compare the alpha on a letter with the alpha between the lines',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:90px;color:#e7c15a;font:italic 700 60px/90px Georgia,serif">Snow</div>', 240, 90), { data, width } = pixels(f), a = (x, y) => data[(y * width + x) * 4 + 3]; let ink = 0, all = 0; for (let y = 0; y < 90; y++) for (let x = 0; x < 240; x++) { all++; if (a(x, y) > 128) ink++; } return need(ink > 300 && ink < all * 0.5, `${ink} of ${all} pixels are paint, so ${(100 * ink / all).toFixed(0)}% of the box is colder than the glass.`); } },
  { name: 'The dice rolls have no seams', expect: 'pass', why: 'Run the same whole-number roll as the shader in plain script for 200 by 200 cells, and compare each column with the one next to it',
    run: async () => { const im = (a, b) => Math.imul(a, b) >>> 0, roll = (x, y, s) => { let h = (im(x + 4096, 1597334673) ^ im(y + 4096, 3812015801) ^ im(s * 8, 2798796415)) >>> 0; h ^= h >>> 15; h = im(h, 2246822519); h ^= h >>> 13; h = im(h, 3266489917); h ^= h >>> 16; return (h >>> 8) / 16777216; }; let worst = 0, mean = 0; const col = []; for (let x = 0; x < 200; x++) { let s = 0; for (let y = 0; y < 200; y++) s += roll(x, y, 7); col.push(s / 200); mean += s / 40000; } for (let x = 1; x < 200; x++) worst = Math.max(worst, Math.abs(col[x] - col[x - 1])); return need(Math.abs(mean - 0.5) < 0.01 && worst < 0.12, `Mean ${mean.toFixed(3)}. The biggest step between two neighbouring columns is ${worst.toFixed(3)}.`); } },
  { name: 'An edit to the sign raises one paint event', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Let it snow</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Snow tonight'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
  { name: 'A quiet breath stands out from the room', expect: 'pass', why: 'Give the same code that listens to the microphone made-up levels: 2 s of a room, 1 s of breath five times louder, then the room again, for a quiet and a loud microphone, and one that sends exact silence until the breath',
    run: async () => { const out = [0.001, 0.02, 0].map((room) => { const ear = makeEar(), hit = [0, 0, 0]; for (let i = 0; i < 120; i++) { const part = i < 60 ? 0 : i < 90 ? 1 : 2; if (ear((room || (part === 1 ? 0.004 : 0)) * (part === 1 ? 5 : 1) * (1 + 0.2 * Math.sin(i * 2.3)), 1 / 30).breath) hit[part]++; } return hit; }); return need(out.every(([a, b, c]) => !a && b > 20 && !c), out.map((h, i) => `${['Quiet', 'Loud', 'Silent'][i]} microphone: ${h[0]} of 60 frames before, ${h[1]} of 30 during, ${h[2]} of 30 after.`).join(' ')); } },
];
runTests($('tests'), supported ? tests : []);
