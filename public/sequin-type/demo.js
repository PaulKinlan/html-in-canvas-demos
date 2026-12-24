// A cloth covered in sequins with a different colour on each side. Live text says which ones are a brighter colour.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { fitType } from '/lib/fit-type.js';
import { dragDraws } from '/lib/drag-draws.js';
import { SharpFinish } from '/lib/sharp-finish.js';
import { Instances } from '/lib/instances.js';
import { caretBox } from '/lib/caret-box.js';
import { need } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('cloth'), page = $('page'), words = $('words'), size = $('size'), go = $('go');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BASE = 492, REST = 25, MOST = 8400, BRUSH = 21;      // where the controls start, seconds until it rests, room for this many sequins, and how wide a finger is

// #region sequins
const some = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Rows of sequins, each row half a sequin along and tucked under the one above. The bottom row comes first, so it's drawn first. */
export function sew(W, H, gap) { const list = [], down = gap * 0.5; for (let r = Math.ceil(H / down) + 1; r >= -1; r--) for (let c = -1; c * gap < W + gap && list.length < MOST; c++) list.push({ r, c, x: (c + (r & 1 ? 0.5 : 0)) * gap, y: r * down, a: some(c, r), b: some(r, c + 40), turn: 0, to: 0, wait: 0 }); return list; }
/** A finger went from a to b. Every sequin near that line lies the way it went: 1 for up and 0 for down. */
export function stroke(list, a, b, wide = BRUSH) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; if (!l2) return 0; const way = dy - dx * 0.35 < 0 ? 1 : 0; let n = 0;
  for (const s of list) { const t = Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.y - a[1]) * dy) / l2)); if (Math.hypot(s.x - a[0] - dx * t, s.y - a[1] - dy * t) < wide && s.to !== way) { s.to = way; s.wait = 0; n++; } } return n;
}
// #endregion sequins

const COMMON = `
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }`;

// #region shine
const VERTEX = `#version 300 es
precision highp float; precision highp sampler2D;
in vec4 aPlace; in vec2 aTurn; uniform sampler2D uPage; uniform vec2 uSize; uniform float uGap, uTime; out vec2 vP; flat out vec4 vHow; flat out vec3 vTilt; flat out float vInk;
void main() {
  // How much of what's under this one is ink?
  float ink = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) ink += textureLod(uPage, (aPlace.xy + vec2(x, y) * uGap * 0.24) / uSize, 0.0).a; vInk = aPlace.y < ${BASE}.0 ? smoothstep(3.6, 5.4, ink) : 0.0;
  float a = aTurn.x * 3.14159, c = cos(a), r = uGap * 0.60; vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vHow = vec4(c, sin(a), aPlace.z, aPlace.w);
  // The cloth has slow folds in it, and no two sequins hang quite the same.
  vec2 p = aPlace.xy; vec2 fold = vec2(cos(p.x * 0.017 + p.y * 0.009 + uTime * 0.55) * 0.30 + cos(p.x * 0.006 - p.y * 0.021 - uTime * 0.38) * 0.22, cos(p.x * 0.006 - p.y * 0.021 - uTime * 0.38) * -0.34 + cos(p.y * 0.034 + p.x * 0.011 + uTime * 0.45) * 0.16); vTilt = vec3(fold + (aPlace.zw - 0.5) * vec2(0.42, 0.34), 1.0);
  vec2 at = p + vP * vec2(r + 1.0, r * mix(0.14, 1.0, abs(c)) + 1.0) + vec2(0, -abs(sin(a)) * r * 0.5); vP *= vec2(r + 1.0) / r; gl_Position = vec4(at / uSize * 2.0 - 1.0, 0, 1);
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int; in vec2 vP; flat in vec4 vHow; flat in vec3 vTilt; flat in float vInk; uniform float uGap; out vec4 outColor;
vec3 rainbow(float t) { return 0.55 + 0.45 * cos(6.2832 * (t + vec3(0.0, 0.33, 0.67))); }
void main() {
  float l = length(vP), px = 1.0 / (uGap * 0.60), a = smoothstep(1.0 + 0.5 * px, 1.0 - 0.9 * px, l); if (a <= 0.0) discard; bool other = vHow.x < 0.0; vec2 q = vec2(vP.x, vP.y * (other ? -1.0 : 1.0));
  // It's a little dish, with eight flat bits pressed into it.
  float way = atan(vP.y, vP.x), flat8 = (floor(way / 0.7854) + 0.5) * 0.7854; vec2 dish = vec2(cos(flat8), sin(flat8)) * smoothstep(0.30, 0.42, l) * 0.30 * (other ? -1.0 : 1.0); vec3 n = normalize(vec3(vTilt.xy + dish + vec2(0, vHow.y * 1.6), 1.0));
  // What it sees: a dark room with a big soft lamp, a strip of light, and a lot of small ones.
  vec3 r = reflect(vec3(0, 0, -1), n); float lamp = smoothstep(0.62, 0.98, dot(r, normalize(vec3(-0.45, -0.60, 0.66)))), strip = smoothstep(0.16, 0.0, abs(r.x * 0.8 + r.y * 0.4 - 0.52)), spark = smoothstep(0.985, 0.998, dot(r, normalize(vec3(0.30, -0.35, 0.89)))) , sky = 0.5 - 0.5 * r.y;
  vec3 field = other ? vec3(0.02, 0.44, 0.66) : vec3(0.93, 0.07, 0.36), word = other ? vec3(1.0, 0.50, 0.16) : vec3(1.0, 0.86, 0.60); vec3 tone = mix(field, word, vInk); tone *= 0.92 + 0.16 * vHow.z;
  vec3 c = tone * (mix(0.42, 0.66, vInk) + 0.30 * sky + 0.85 * lamp + 0.35 * strip); c += mix(tone, vec3(1), 0.55) * (lamp * lamp * 0.42 + strip * 0.14); c += rainbow(r.x * 1.3 + r.y * 0.9 + vHow.w * 0.3) * tone * (0.10 + 0.30 * lamp) ; c += vec3(1.0, 0.97, 0.90) * spark;
  // The edge catches the light, the row above leaves a shadow, and there's a hole for the thread.
  c *= 1.0 - 0.42 * smoothstep(-0.10, -0.85, vP.y) * abs(vHow.x); c += tone * smoothstep(0.80, 0.93, l) * (0.16 - 0.34 * vP.y * 0.5); c *= 1.0 - 0.65 * smoothstep(0.17, 0.10, length(q - vec2(0, -0.52))); c *= mix(0.55, 1.0, abs(vHow.x)); outColor = vec4(c / (1.0 + max(c - 0.82, 0.0) * 0.55) * a, a);
}`;
// #endregion shine
const LOOK = COMMON + `
uniform sampler2D uCloth, uPage; uniform vec2 uSize; uniform vec3 uCaret;
void main() { vec2 p = vUv * uSize; vec3 c = texture(uCloth, vUv).rgb; c *= 1.06 - 0.42 * dot(vUv - vec2(0.45, 0.36), vUv - vec2(0.45, 0.36)) * 1.6; if (uCaret.z > 0.0) { vec2 q = abs(p - uCaret.xy - vec2(0, uCaret.z * 0.5)) - vec2(1.6, uCaret.z * 0.5); float d = length(max(q, 0.0)); c = mix(c, vec3(0.10, 0.0, 0.05), smoothstep(4.0, 1.2, d) * 0.85); c = mix(c, vec3(1), smoothstep(1.0, 0.2, d)); } if (p.y > ${BASE - 8}.0) c *= 1.0 - 0.55 * texture(uPage, (p - vec2(1.5, 5.0)) / uSize).a; outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1); }`;

// #region run
let calm = 0, time = 0, list = [], gap = 0, hand = null, side = 0, start = reduced.matches ? 0 : 1.4;
/** Small letters need small sequins, or you couldn't read them. */
const fine = () => Math.max(9, (10 + size.valueAsNumber * 0.07) * Math.min(1, parseFloat(getComputedStyle(words).fontSize) / 105));
const cover = (W, H) => { const g = fine(); if (g === gap && list.length) return; const old = list, was = gap; gap = g; list = sew(W, H, g); if (old.length) { const find = new Map(old.map((s) => [s.r * 512 + s.c, s])); for (const s of list) { const r = Math.round(s.y / was * 2), o = find.get(r * 512 + Math.round(s.x / was - (r & 1 ? 0.5 : 0))); if (o) s.turn = s.to = o.to; else s.turn = s.to = side; } } };
const flip = (from = 0) => { side = 1 - side; for (const s of list) if (s.to !== side) { s.wait = 0.01 + Math.hypot(s.x - 60, s.y - from) * 0.0021 + s.a * 0.06; s.next = side; } };
const scene = pageScene(canvas, page, {
  name: 'sequin-type', status: $('status'), onPlain: () => { go.hidden = true; },
  setup({ sim, W, H, w }) { const k = { finish: new SharpFinish(sim, W, H, w, 2), all: new Instances(sim, VERTEX, FRAGMENT, { aPlace: 4, aTurn: 2 }, MOST), look: sim.program(LOOK) }; k.cloth = sim.target(k.finish.scene.w, k.finish.scene.h); list = []; k.free = () => { k.finish.free(); k.all.free(); sim.free(k.cloth); sim.gl.deleteProgram(k.look.p); }; return k; },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const still = reduced.matches, uSize = [W, H]; calm += dt; if (!still) time += dt; cover(W, H); if (hand) for (const [a, b] of hand.path.splice(0)) stroke(list, a, b); if (start > 0 && (start -= dt) <= 0) { start = -1; show(); }
    let busy = 0; const { data } = k.all, much = 1 - Math.exp(-dt * 13); list.forEach((s, i) => { if (s.wait > 0) { busy++; s.wait -= dt; if (s.wait <= 0 || still) { s.wait = 0; s.to = s.next; } } const d = s.to - s.turn; if (d) { busy++; s.turn = still || Math.abs(d) < 0.004 ? s.to : s.turn + d * much; } i *= 6; data[i] = s.x; data[i + 1] = s.y; data[i + 2] = s.a; data[i + 3] = s.b; data[i + 4] = s.turn; });
    k.all.draw(k.cloth, list.length, { uPage: tex, uSize, uGap: gap, uTime: time }); k.finish.run(k.look, { uCloth: k.cloth, uPage: tex, uSize, uCaret: caretBox(canvas, words) }, { page: tex, from: BASE + 2 }); return busy > 0 || start > 0 || !still && calm < REST;
  },
});
/** One swipe, so that you can see what they do. */
const show = () => { const W = canvas.clientWidth; for (const s of list) { const y = 400 + 34 * Math.sin(s.x * 0.021); if (Math.abs(s.y - y) < 24 && s.x > 24 && s.x < W - 24) { s.next = 1; s.wait = 0.01 + s.x * 0.0021; } } };
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
dragDraws(canvas, (target) => !target.closest('label, button') && document.activeElement !== words);
const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', (e) => { if (e.target.closest?.('label, button') || document.activeElement === words && e.target === words) return; hand = { at: place(e), path: [] }; start = -1; wake(); });
addEventListener('pointermove', (e) => { if (!hand) return; const p = place(e); if (Math.hypot(p[0] - hand.at[0], p[1] - hand.at[1]) < 3) return; hand.path.push([hand.at, p]); hand.at = p; wake(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!hand) return; const h = hand; setTimeout(() => { if (hand === h) hand = null; }, 300); wake(); });
size.addEventListener('input', wake);
fitType(words, { most: 150, least: 58, room: () => 400, short: (over) => { $('status').textContent = over ? 'That\'s more words than fit on the cloth, so the end is hidden.' : ''; } });
page.addEventListener('input', wake); document.addEventListener('selectionchange', () => { if (document.activeElement === words) wake(); }); words.addEventListener('blur', wake);
page.addEventListener('submit', (e) => { e.preventDefault(); start = -1; const up = list.reduce((n, s) => n + s.to, 0); side = up > list.length / 2 ? 1 : 0; flip(BASE); wake(); });
// #endregion hand
window.__cloth = { get frames() { return scene.frames; }, get list() { return list; }, set calm(v) { calm = v; hand = null; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A stroke up turns them over, and a stroke down turns them back', expect: 'pass', why: 'Sew a small cloth in plain script and draw a finger up it and down it again', run: async () => { const l = sew(200, 200, 13), up = stroke(l, [100, 180], [100, 20]), down = stroke(l, [100, 20], [100, 180]); return need(up > 50 && up === down && l.every((s) => s.to === 0), `${up} went over and ${down} came back.`); } },
  { name: 'The cloth has no holes', expect: 'pass', why: 'Sew a cloth 480 by 640 px with the smallest sequins, look at 1,000 places on it, and measure how far it is to the closest one', run: async () => { const l = sew(480, 640, 9); let worst = 0; for (let i = 0; i < 1000; i++) { const x = (i * 0.61803 % 1) * 480, y = (i * 0.75488 % 1) * 640; worst = Math.max(worst, Math.min(...l.map((s) => Math.hypot(s.x - x, s.y - y)))); } return need(worst < 9 * 0.6, `${l.length.toLocaleString('en')} sequins. The furthest place was ${worst.toFixed(1)} px from a middle, and a sequin reaches ${(9 * 0.6).toFixed(1)}.`); } },
];
runTests($('tests'), supported ? tests : []);
