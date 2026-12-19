// A control panel whose sounds are made from a 48-character token. Native controls are drawn by a 2D canvas.
// Each sound is synthesised in the page from the token: no audio files. The canvas draws the sound's own
// samples round the control that made it, as a ring that spreads out and fades.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const bench = $('bench'), token = $('token'), pack = $('pack'), vol = $('vol'), say = $('say'), status = $('status');
const RATE = 44100;
const PACKS = {
  marble: 'mRb1e-gl4ss-c00l-t1ck-s0ft-r0und-b0dy-n0n0is3-08',
  tin: 'T1N-b0x-h4rd-br1ght-sh0rt-cl1ck-r4ttl3-n01sy-3xx-42',
  felt: 'f3lt-p4d-l0w-w4rm-l0ng-d4mp-hush-b4ss-thud-m0ss-11',
};

// #region synth
// The token seeds a random stream, and the first numbers out of it are the sound's settings.
function settings(t) {
  let h = 2166136261;
  for (const ch of t) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const next = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
  return { base: 180 + next() * 1100, square: next() * 0.5, tri: next(), attack: 0.001 + next() * 0.005, decay: 0.02 + next() * 0.14,
    sweep: (next() - 0.5) * 1.2, noise: next() * 0.6, bright: 600 + next() * 5000, click: next() * 0.8 };
}
// One sound for one kind of control, as raw samples. Same token and kind: same samples.
export function synth(t, kind, value = 0.5) {
  const s = settings(t);
  const shape = { tap: [1, 1, 1], confirm: [1, 1.5, 1.2], warn: [0.6, 0.6, 2.2], on: [1, 1.33, 1], off: [1, 0.75, 1], tick: [0.8 + value, 1, 0.18], pick: [1.2, 1.2, 0.8], refuse: [0.35, 0.3, 1.6] }[kind];
  const [pitch, to, len] = shape, dur = Math.min(0.5, (s.attack + s.decay * 3) * len), n = Math.ceil(dur * RATE);
  const out = new Float32Array(n);
  let phase = 0, lp = 0, seed = 12345;
  const k = Math.exp(-2 * Math.PI * s.bright / RATE);
  for (let i = 0; i < n; i++) {
    const t = i / RATE, p = t / dur;
    const f = s.base * pitch * Math.pow(2, s.sweep * p) * (1 + (to - 1) * Math.min(1, p * 3));
    phase += f / RATE;
    const x = phase % 1, sine = Math.sin(2 * Math.PI * x), sq = x < 0.5 ? 1 : -1, tri = 1 - 4 * Math.abs(x - 0.5);
    seed = (seed * 1103515245 + 12345) & 0x7fffffff; const white = seed / 0x3fffffff - 1;
    lp = white + (lp - white) * k;                              // noise through a one-pole low-pass
    const env = Math.min(1, t / s.attack) * Math.exp(-(t - s.attack) / s.decay / len);
    const clickEnv = Math.exp(-t / 0.0015) * s.click;
    let v = (sine * (1 - s.square) + sq * s.square * 0.5 + tri * s.tri * 0.5) * env + lp * s.noise * env + white * clickEnv;
    if (kind === 'warn' && p > 0.45 && p < 0.55) v *= 0.1;       // a gap makes it a double pulse
    out[i] = v * 0.4;
  }
  return out;
}
// #endregion synth

// #region paint
// Each ring: the control it came from, its samples, and when it started.
let rings = [], audio = null, lastPaint = 0;
const panel = [...bench.querySelectorAll('[data-kind], .panel-row')];
function play(el, kind, value) {
  const data = synth(token.value, kind, value);
  if (audio && Number(vol.value) > 0) {
    const buf = audio.createBuffer(1, data.length, RATE); buf.copyToChannel(data, 0);
    const src = audio.createBufferSource(), g = audio.createGain();
    g.gain.value = Number(vol.value); src.buffer = buf; src.connect(g).connect(audio.destination); src.start();
  }
  if (!reducedMotion()) rings.push({ el, data, t0: performance.now() });
  if (rings.length > 8) rings.shift();
  stage.request();
}
const where = new Map();
function ring(ctx, r, now) {
  const box = where.get(r.el); if (!box) return false;
  const age = (now - r.t0) / 700; if (age >= 1) return false;
  // Walk round the control's box, a little outside it, and push each point out by the sample there.
  const grow = 4 + age * 26, x = box.x - grow, y = box.y - grow, w = box.w + grow * 2, h = box.h + grow * 2, per = 2 * (w + h);
  const N = 180, amp = 18 * (1 - age);
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const d = (i / N) * per, si = Math.floor((i / N) * r.data.length), v = r.data[si] * amp * 2.5;
    let px, py, nx, ny;
    if (d < w) { px = x + d; py = y; nx = 0; ny = -1; }
    else if (d < w + h) { px = x + w; py = y + d - w; nx = 1; ny = 0; }
    else if (d < 2 * w + h) { px = x + w - (d - w - h); py = y + h; nx = 0; ny = 1; }
    else { px = x; py = y + h - (d - 2 * w - h); nx = -1; ny = 0; }
    i ? ctx.lineTo(px + nx * v, py + ny * v) : ctx.moveTo(px + nx * v, py + ny * v);
  }
  ctx.strokeStyle = `rgba(214,255,61,${0.9 * (1 - age)})`; ctx.lineWidth = 1.6; ctx.stroke();
  return true;
}
const stage = mount(bench, (ctx, w, h, now) => {
  lastPaint = now;
  ctx.fillStyle = '#121316'; ctx.fillRect(0, 0, w, h);
  // Lay the rows out down the panel.
  let y = 18;
  for (const row of bench.querySelectorAll(':scope > .panel-row')) {
    const rw = Math.min(w - 32, 460), x = (w - rw) / 2;
    if (row.style.width !== rw + 'px') row.style.width = rw + 'px';
    put(ctx, row, x, y, rw, row.offsetHeight);
    for (const el of row.querySelectorAll('[data-kind]')) where.set(el, { x: x + el.offsetLeft, y: y + el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    y += row.offsetHeight + 14;
  }
  rings = rings.filter((r) => ring(ctx, r, now));
  return rings.length > 0;
});
// #endregion paint

// #region input
// Every control says which sound it makes in data-kind. The audio starts on the first real press.
const wake = (e) => { if (e.isTrusted && !audio) audio = new AudioContext(); };
bench.addEventListener('pointerdown', wake, true); bench.addEventListener('keydown', wake, true);
bench.addEventListener('click', (e) => {
  const el = e.target.closest('button[data-kind]'); if (!el) return;
  play(el, el.dataset.kind); say.value = `${el.textContent.trim()}: ${el.dataset.kind} sound.`;
});
$('toggle').addEventListener('change', (e) => play(e.target, e.target.checked ? 'on' : 'off'));
const range = $('level'); let lastStep = range.value;
range.addEventListener('input', () => { if (range.value !== lastStep) { lastStep = range.value; play(range, 'tick', (range.value - range.min) / (range.max - range.min)); } });
$('mode').addEventListener('change', (e) => play(e.target, 'pick'));
// A disabled button gets no click, but it's still what's under the pointer, so the canvas plays its refusal.
bench.addEventListener('pointerdown', (e) => {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (el?.disabled && el.dataset.kind) { play(el, 'refuse'); say.value = 'That button is off: refusal sound.'; }
});
token.addEventListener('input', () => { pack.value = Object.keys(PACKS).find((k) => PACKS[k] === token.value) ?? ''; });
pack.addEventListener('change', () => { if (PACKS[pack.value]) { token.value = PACKS[pack.value]; play(pack, 'confirm'); } });
// #endregion input

token.value = PACKS.marble;
if (stage.plain) status.textContent = 'Without the API the controls are plain HTML. They still make their sounds.';
window.__detent = { synth, play, get rings() { return rings; } };

// ---------------------------------------------------------------- live checks
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintOnce = (cv, fn) => new Promise((r) => { cv.addEventListener('paint', (e) => { fn(e); r(e); }, { once: true }); cv.requestPaint(); });
const tests = [
  { name: 'The same token makes the same samples, and one changed character changes them', expect: 'pass', why: 'Synthesise a tap from a token twice, and once with its last character changed, and compare',
    run: async () => {
      const a = synth(PACKS.marble, 'tap'), b = synth(PACKS.marble, 'tap'), c = synth(PACKS.marble.slice(0, -1) + '9', 'tap');
      const same = a.length === b.length && a.every((v, i) => v === b[i]);
      let diff = 0; for (let i = 0; i < Math.min(a.length, c.length); i++) diff += Math.abs(a[i] - c[i]);
      return need(same && diff > 1, `Twice: ${same ? 'identical' : 'different'} (${a.length} samples). One character changed: total difference ${diff.toFixed(1)}.`);
    } },
  { name: 'A disabled button drawn in a canvas is still the hit-test target', expect: 'pass', why: 'Draw a disabled button and ask elementFromPoint() what is under its middle',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<button id="fd" drawable disabled style="all:revert;width:100px;height:40px">Off</button>', 140, 60), b = f.cv.querySelector('#fd');
      await frame(); await frame();
      await paintOnce(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(b, 20, 10, 100, 40); });
      await frame(); b.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 70, r.top + 30);
      return need(hit === b, `Under the disabled button: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
