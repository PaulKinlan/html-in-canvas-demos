// A page made of cloth, with a zip down the middle and a <dialog> underneath. The pull is a range input.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { geometryUnit } from '/lib/surface.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('coat'), page = $('page'), dialog = $('under'), pull = $('pull'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TOP = 26, END = 556, USE = 0.86, REST = 1.5;      // where the pull starts and stops, how far down it has to be before you can use the dialog, and seconds until everything rests

// #region zip
/** Half the width of the gap at a height y, when the pull's at `at`. It's a V near the pull, and it gets wider as more of it opens. */
export const gap = (y, at, W) => y >= at ? 0 : (W / 2 - 30) * Math.min(1, (at - TOP) / (END - TOP)) ** 0.7 * Math.tanh((at - y) / 82);
/** Is a box all inside the gap? */
export const clear = (box, at, W) => { let least = Infinity; for (let i = 0; i <= 8; i++) least = Math.min(least, gap(box.y + box.h * i / 8, at, W)); return least >= box.w / 2; };
// #endregion zip

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// #region cloth
const CLOTH = COMMON + `
uniform sampler2D uPage, uUnder; uniform vec2 uSize; uniform vec4 uBox; uniform float uAt, uOpen, uSwing, uShow;
const float PITCH = 8.6;
float gap(float y) { return y >= uAt ? 0.0 : uOpen * tanh((uAt - y) / 82.0); }
// How high the cloth stands. There are soft creases everywhere, folds like a curtain where it's been pushed aside, and lines that run to the pull.
float rise(vec2 p, float g, float side) {
  float u = abs(p.x - uSize.x * 0.5) - g, push = g / (uSize.x * 0.5), h = noise(vec2(p.x * 0.011 + side * 9.0, p.y * 0.006)) * 9.0 + noise(vec2(p.x * 0.03, p.y * 0.017) + side * 3.0) * 2.2;
  h += push * 5.5 * sin(u * 0.17 + noise(vec2(p.y * 0.008, side)) * 5.0) * smoothstep(2.0, 26.0, u); vec2 d = p - vec2(uSize.x * 0.5, uAt); float l = length(d), a = atan(d.y, abs(d.x)); h += 3.4 * sin(a * 9.0 + side) * exp(-l / 95.0) * smoothstep(8.0, 40.0, l) * smoothstep(0.0, 0.15, uOpen / uSize.x); return h;
}
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 metal(vec3 n, vec3 base) { vec3 r = reflect(vec3(0, 0, -1), n); float s = smoothstep(-0.2, 0.75, -r.y) * 0.75 + 0.28 + 0.9 * smoothstep(0.86, 0.99, dot(r, normalize(vec3(-0.35, -0.65, 0.65)))) - 0.28 * smoothstep(0.10, 0.0, abs(r.y - 0.12)); return base * s; }
const vec3 BRASS = vec3(0.98, 0.74, 0.34);
// d is how far a thing's edge is, and this turns it into something with rounded sides and a lit top.
void solid(inout vec3 c, float d, vec2 grad, float bevel, vec3 base) { if (d > 0.7) return; float k = clamp(-d / bevel, 0.0, 1.0), up = 1.0 - k; vec3 n = normalize(vec3(grad * up, 0.35 + k)); c = mix(c, metal(n, base), smoothstep(0.6, -0.6, d)); }
float slider(vec2 q) { return box(vec2(q.x, q.y), vec2(mix(13.5, 9.0, smoothstep(-15.0, 15.0, q.y)), 17.0), 6.5); }
float tab(vec2 q) { float a = box(q - vec2(0, 31), vec2(mix(6.0, 9.5, smoothstep(10.0, 52.0, q.y)), 25.0), 6.0), hole = box(q - vec2(0, 13), vec2(3.0, 4.5), 3.0), low = box(q - vec2(0, 44), vec2(4.2, 6.0), 4.0); return max(max(a, -hole), -low); }
void main() {
  vec2 p = vUv * uSize; float mid = uSize.x * 0.5, x = p.x - mid, side = x < 0.0 ? -1.0 : 1.0, g = gap(p.y), u = abs(x) - g; vec3 c;
  float slope = (gap(p.y + 1.0) - gap(p.y - 1.0)) * 0.5, lean = 1.0 / sqrt(1.0 + slope * slope), d = u * lean;
  if (u < 7.0 && uOpen > 0.0) {
    // Under the page there's a silk lining, and the dialog's lying on it.
    float w = noise(vec2(p.x * 0.012 + p.y * 0.004, p.y * 0.009)) * 6.0 + noise(p * 0.035) * 0.8; vec2 e = vec2(1.5, 0); float hx = noise(vec2((p.x + 1.5) * 0.012 + p.y * 0.004, p.y * 0.009)) * 6.0 - noise(vec2((p.x - 1.5) * 0.012 + p.y * 0.004, p.y * 0.009)) * 6.0; float sheen = 0.5 + 0.5 * sin(w * 3.2 + hx * 9.0);
    c = mix(vec3(0.42, 0.02, 0.14), vec3(0.93, 0.18, 0.34), sheen * sheen) + 0.10 * smoothstep(0.92, 1.0, sheen); vec2 t = (p - uBox.xy) / uBox.zw; vec2 far = max(uBox.xy - p, p - uBox.xy - uBox.zw); float off = length(max(far - vec2(-3.0, -1.0), 0.0)); if (uShow > 0.0) { c *= 1.0 - 0.45 * exp(-max(off - 2.0, 0.0) / 9.0) * uShow; if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) { vec4 s = texture(uUnder, t); c = c * (1.0 - s.a) + s.rgb; } }
    // The two sides throw a shadow in, and it's darkest down by the pull.
    float in1 = max(-d, 0.0), light = 1.0 - 0.72 * exp(-in1 / (9.0 + 9.0 * step(x, 0.0))); c *= light * (1.0 - 0.45 * exp(-max(uAt - p.y, 0.0) / 40.0)); c *= 0.75 + 0.25 * smoothstep(0.0, 60.0, p.y);
  }
  float edge = uOpen > 0.0 && p.y < uAt ? smoothstep(-0.5, 0.5, d) : 1.0;
  if (edge > 0.0) {
    // The cloth itself. What's printed on it goes with it, so the words get pushed into the folds.
    float push = g / mid; vec2 m = vec2(mid + side * (u * (1.0 + push * 0.55) + push * 2.0 * sin(u * 0.17)), p.y); vec2 e = vec2(1.2, 0); float hx = rise(p + e.xy, gap(p.y), side) - rise(p - e.xy, gap(p.y), side), hy = rise(p + e.yx, gap(p.y + 1.2), side) - rise(p - e.yx, gap(p.y - 1.2), side); vec3 n = normalize(vec3(-hx, -hy, 2.4));
    vec2 th = m * 0.86; float twill = sin((th.x + th.y) * 2.6) * 0.5 + 0.5, thread = noise(vec2(m.x * 0.9, m.y * 0.10)) * 0.6 + noise(vec2(m.x * 0.12, m.y * 1.1)) * 0.4; vec3 cloth = vec3(0.11, 0.23, 0.42) * (0.72 + 0.30 * twill + 0.42 * thread);
    float worn = smoothstep(2.0, 6.0, rise(p, g, side) - 6.0); cloth = mix(cloth, vec3(0.42, 0.55, 0.72), worn * 0.22); vec4 ink = m.x > 0.0 && m.x < uSize.x ? texture(uPage, m / uSize) : vec4(0); cloth = cloth * (1.0 - ink.a) + ink.rgb * (0.86 + 0.16 * twill + 0.10 * thread);
    // Two rows of orange stitches go down each side, and the tape that holds the teeth is under a turned edge.
    float s1 = min(abs(u - 25.0), abs(u - 31.5)), dash = smoothstep(0.32, 0.22, abs(fract(m.y / 9.0) - 0.5)); cloth = mix(cloth, vec3(0.05, 0.10, 0.2), 0.5 * smoothstep(2.6, 0.8, s1)); cloth = mix(cloth, vec3(0.96, 0.60, 0.20) * (0.8 + 0.3 * sin(m.y * 2.1)), smoothstep(1.3, 0.7, s1) * dash);
    float hem = smoothstep(14.0, 15.0, u); vec3 tape = vec3(0.045, 0.06, 0.10) * (0.85 + 0.5 * step(0.5, fract(m.y / 3.0)) * step(0.5, fract(u / 3.0))); cloth = mix(tape * (0.5 + 0.5 * smoothstep(14.0, 5.0, u)), cloth * (1.0 + 0.28 * exp(-abs(u - 16.5) / 1.4)), hem);
    vec3 l = normalize(vec3(-0.45, -0.60, 0.72)); float lit = 0.30 + 0.92 * max(dot(n, l), 0.0); c = mix(uOpen > 0.0 && u < 7.0 ? c : cloth * lit, cloth * lit, edge);
  }
  // The teeth. Each one belongs to the left or the right, and they're half a step apart. Shut, they go into each other.
  if (abs(u) < 13.0 && p.y > 8.0) {
    float shut = p.y >= uAt ? 1.0 : 0.0, reach = shut > 0.5 ? 3.4 : 4.6; for (int k = 0; k < 2; k++) {
      float sd = k == 0 ? -1.0 : 1.0; if (shut < 0.5 && sd != side) continue; float v = shut > 0.5 ? sd * x : d, row = p.y / PITCH + (sd > 0.0 ? 0.5 : 0.0); vec2 q = vec2(v - 1.4, (fract(row) - 0.5) * PITCH - slope * v * 0.25 * (1.0 - shut)); float t = box(q, vec2(reach + 2.4, 2.5 - 0.5 * smoothstep(0.0, 6.0, q.x)), 1.5);
      vec2 gr = vec2(sd * (abs(q.x) > reach ? sign(q.x) : 0.0), clamp(q.y / 1.6, -1.0, 1.0)); if (t > 0.0) c *= 1.0 - 0.35 * exp(-t / 1.4); solid(c, t, gr, 1.7, BRASS * (0.92 + 0.12 * hash(vec2(floor(row), sd)))); }
  }
  // The pull, with its shadow. The tab swings.
  vec2 q = p - vec2(mid, uAt); if (abs(q.x) < 60.0 && q.y > -40.0 && q.y < 90.0) {
    float a = uSwing; vec2 r = q - vec2(0, 2); r = vec2(r.x * cos(a) - r.y * sin(a), r.x * sin(a) + r.y * cos(a)); vec2 sh = vec2(-5.0, -8.0), rs = r + sh; float dark = min(slider(q + sh * 0.6), tab(rs)); c *= 1.0 - 0.5 * smoothstep(7.0, -5.0, dark);
    vec2 e = vec2(0.6, 0); solid(c, slider(q), vec2(slider(q + e.xy) - slider(q - e.xy), slider(q + e.yx) - slider(q - e.yx)) / 1.2, 4.0, BRASS); solid(c, tab(r), vec2(tab(r + e.xy) - tab(r - e.xy), tab(r + e.yx) - tab(r - e.yx)) / 1.2, 2.6, BRASS * vec3(1.0, 0.97, 0.92)); float bridge = box(q - vec2(0, 1), vec2(3.6, 10.0), 3.4); if (bridge > 0.0) c *= 1.0 - 0.3 * exp(-bridge / 1.5) * step(slider(q), 0.0); solid(c, bridge, vec2(sign(q.x) * smoothstep(0.0, 3.0, abs(q.x)), q.y / 12.0), 3.0, BRASS * 1.05);
  }
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
// #endregion cloth

// #region dialog
// The dialog opens as soon as there's a gap. Until the gap's wide enough it's inert, so you can see it but you can't press it.
let order = '', boxAt = { x: 0, y: 0, w: 0, h: 0 }, under = null, stale = true;
function settle() {
  const v = pull.valueAsNumber / 100;
  if (v > 0 && !dialog.open) { dialog.inert = true; dialog.show(); stale = true; } else if (v === 0 && dialog.open) dialog.close();
  dialog.inert = v < USE; go.textContent = v < USE ? 'Unzip it' : 'Zip it up'; pull.setAttribute('aria-valuetext', v === 0 ? 'shut' : v < USE ? 'part of the way down' : 'open'); scene.wake();
}
dialog.addEventListener('close', () => { if (dialog.returnValue) { $('said').textContent = dialog.returnValue; dialog.returnValue = ''; } pull.value = 0; settle(); });
pull.addEventListener('input', settle);
go.addEventListener('click', () => { pull.value = pull.valueAsNumber / 100 < USE ? 100 : 0; settle(); });
page.addEventListener('submit', (e) => e.preventDefault());
/** The dialog goes on top when it can be used, and the cloth goes on top when it can't. */
function place(W) {
  const on = dialog.open && !dialog.inert, want = `${on} ${boxAt.x} ${boxAt.y} ${W} ${dialog.open}`; if (want === order) return; order = want;
  const put = (el, m) => { if (!el.offsetWidth) return; const q = geometryUnit(canvas, el, el.offsetWidth); canvas.updateElementGeometry(el, { canvasTransform: new DOMMatrix().scale(q, q).multiply(m) }); };
  const low = () => put(dialog, new DOMMatrix().translate(on ? boxAt.x : -1e5, on ? boxAt.y : -1e5)); put(page, new DOMMatrix()); low(); for (const el of [page, dialog]) el.toggleAttribute('data-hit');
}
// #endregion dialog

// #region sound
// One bit of noise goes round and round, and how fast the pull's going sets how loud and how high it is.
let audio = null, hiss = null, tone = null, felt = 0;
function listen() {
  if (audio) { if (audio.state === 'suspended') audio.resume(); return; } if (!navigator.userActivation?.hasBeenActive || !window.AudioContext) return;
  audio = new AudioContext(); const len = audio.sampleRate / 2 | 0, b = audio.createBuffer(1, len, audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) { const tooth = (i / len * 45) % 1; d[i] = (Math.random() * 2 - 1) * Math.exp(-tooth * 7); }
  const s = audio.createBufferSource(); s.buffer = b; s.loop = true; tone = audio.createBiquadFilter(); tone.type = 'bandpass'; tone.Q.value = 0.8; hiss = audio.createGain(); hiss.gain.value = 0; s.connect(tone).connect(hiss).connect(audio.destination); s.start(); zip = s;
}
let zip = null;
function rasp(speed, at) { if (audio?.state === 'running') { const k = Math.min(1, speed / 1100); hiss.gain.setTargetAtTime(speed < 8 ? 0 : 0.05 + 0.22 * k, audio.currentTime, 0.02); zip.playbackRate.setTargetAtTime(0.5 + 1.6 * k, audio.currentTime, 0.03); tone.frequency.setTargetAtTime(1500 + 3200 * k, audio.currentTime, 0.03); } const n = Math.floor(at / 26); if (n !== felt) { felt = n; if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(5); } }
for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, listen, { passive: true });
// #endregion sound

// #region run
const place01 = () => TOP + (END - TOP) * pull.valueAsNumber / 100;
let at = place01(), speed = 0, swing = 0, spin = 0, calm = 0, held = false, show = 0;
canvas.addEventListener('paint', (e) => { if (!e.changedElements || e.changedElements.includes(dialog)) stale = true; });
const scene = pageScene(canvas, page, {
  name: 'zip-dialog', status: $('status'), onPlain: () => { document.querySelector('.plain-fallback')?.append(dialog); },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2), cloth: sim.program(CLOTH) }; k.free = () => { k.finish.free(); sim.gl.deleteProgram(k.cloth.p); }; order = ''; under = null; stale = true; return k; },
  frame({ sim, kit: k, page: tex, dt, changed, W, H }) {
    const still = reduced.matches, want = place01(), was = at; calm = changed ? 0 : calm + dt;
    // Your finger has hold of it, so then it's stiff. Otherwise it runs like someone's pulling it.
    if (still) at = want; else { const most = held ? 1e5 : 1250, step = (want - at) * (1 - Math.exp(-dt * (held ? 40 : 9))); at += Math.max(-most * dt, Math.min(most * dt, step)); if (Math.abs(want - at) < 0.15) at = want; }
    const now = dt ? (at - was) / dt : 0; const kick = now - speed; speed = now; rasp(Math.abs(speed), at);
    if (still) swing = 0; else for (let t = Math.min(dt, 0.1); t > 0; t -= 1 / 120) { const h = Math.min(t, 1 / 120); spin += (-70 * Math.sin(swing) - 3.4 * spin) * h; swing += spin * h; } if (!still) { spin += kick * 0.0016 * (Math.floor(at / 40) % 2 ? 1 : -1); spin = Math.max(-9, Math.min(9, spin)); } const swinging = Math.abs(swing) + Math.abs(spin) > 0.01; if (!swinging) swing = spin = 0;
    if (dialog.open && dialog.offsetWidth) { boxAt = { x: (W - dialog.offsetWidth) / 2, y: 34, w: dialog.offsetWidth, h: dialog.offsetHeight }; if (stale || !under) { under = scene.stage.upload(dialog); stale = false; scene.stage.begin(); } show = 1; } else if (at === TOP) show = 0;
    place(W);
    const open = gap(-1e6, at, W); k.finish.run(k.cloth, { uPage: tex, uUnder: under ?? tex, uSize: [W, H], uBox: [boxAt.x, boxAt.y, boxAt.w || 1, boxAt.h || 1], uAt: at, uOpen: open, uSwing: swing, uShow: under ? show : 0 }, { page: tex, from: H + 1 });
    return at !== want || swinging || held && calm < REST;
  },
});
pull.addEventListener('pointerdown', () => { held = true; }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; scene.wake(); });
settle();
// #endregion run
window.__zip = { get frames() { return scene.frames; }, get at() { return at; }, get box() { return boxAt; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'The dialog fits in the gap when you can use it', expect: 'pass', why: 'Take a box as wide as this page\'s dialog on canvases 320 to 412 px across, and see if all of it\'s in the gap with the zip right down', run: async () => { const bad = [320, 360, 390, 412].filter((W) => !clear({ y: 34, w: W - 116, h: 372 }, END, W)); return need(!bad.length, bad.length ? `It's covered at ${bad.join(', ')} px.` : 'It fits at all four widths.'); } },
  { name: 'There\'s no gap below the pull', expect: 'pass', why: 'Work out the gap above and below the pull, at 50 places on the way down', run: async () => { let ok = 0; for (let i = 1; i <= 50; i++) { const a = TOP + (END - TOP) * i / 50; if (gap(a + 0.1, a, 412) === 0 && gap(a - 20, a, 412) > 0) ok++; } return need(ok === 50, `Right at ${ok} of 50.`); } },
  { name: 'A dialog says which button shut it', expect: 'pass', why: 'Make another dialog off the page, open it without making it modal, and shut it with a form\'s button', run: async () => { const d = document.createElement('dialog'); d.innerHTML = '<form method="dialog"><button value="Keys">Keys</button></form>'; d.style.cssText = 'position:fixed;left:-999px;top:0'; d.inert = true; document.body.append(d); d.show(); d.querySelector('form').requestSubmit(d.querySelector('button')); const v = d.returnValue, open = d.open; d.remove(); return need(v === 'Keys' && !open, `It's ${open ? 'still open' : 'shut'} and the answer is "${v}".`); } },
];
runTests($('tests'), supported ? tests : []);
