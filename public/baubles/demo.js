// Baubles that reflect the page. Each item in a list on a live form hangs on a tree as a glass bauble with its name on
// it, and every bauble is a mirrored ball showing the whole form, bent, as you type in it. Tap one and it swings.
import { banner, runTests } from '/shared/support.js';
import { pageScene, supported } from '/lib/page-scene.js';
import { need, drawn, pixels, namedBy, frame as tick } from '/lib/check-kit.js';
banner();
const $ = (id) => document.getElementById(id);
const canvas = $('room'), page = $('page'), list = $('list'), wish = $('wish');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const MAX = 10, REST = 8;
/** Where the hooks are on the tree, as fractions of its width from the middle and of the canvas height. */
const HOOKS = [[0.02, 0.15], [-0.20, 0.23], [0.24, 0.25], [-0.05, 0.32], [0.36, 0.36], [-0.38, 0.37], [0.13, 0.42], [-0.22, 0.46], [0.33, 0.48], [0.0, 0.52]];
const TINTS = [[0.85, 0.10, 0.12], [0.95, 0.70, 0.22], [0.20, 0.42, 0.90], [0.85, 0.88, 0.92], [0.16, 0.62, 0.34], [0.70, 0.22, 0.75]];

const COMMON = `
// A random number for a place. It's done in whole numbers on purpose. The usual version uses fract() on big numbers, and a
// phone can round those differently from one call to the next. Then the noise has edges in it.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
uniform vec2 uSize; uniform float uClock;
`;

// #region tree
// The room and the tree behind the baubles: a wall with warm light on it, tiers of branches, fairy lights and a star.
const TREE = COMMON + `
float tier(vec2 p, float top, float bottom, float wide) {
  // One tier of branches: a triangle with a scalloped hem.
  float t = (p.y - top) / (bottom - top); if (t < 0.0 || t > 1.08) return 0.0; float half_ = wide * (0.18 + 0.82 * t), hem = bottom + 7.0 * sin(p.x * 0.11) - 4.0 * abs(sin(p.x * 0.05));
  return smoothstep(1.0, -1.0, abs(p.x - uSize.x * 0.5) - half_ - 3.0 * noise(p * 0.3)) * smoothstep(1.0, -1.0, p.y - hem);
}
void main() {
  vec2 p = vUv * uSize; float cx = uSize.x * 0.5, H = uSize.y;
  vec3 c = mix(vec3(0.22, 0.07, 0.06), vec3(0.08, 0.03, 0.03), vUv.y) + vec3(0.30, 0.16, 0.06) * exp(-length((p - vec2(cx * 0.4, H * 0.2)) / vec2(160.0, 220.0)));
  for (int i = 0; i < 8; i++) { float k = float(i); vec2 b = vec2(hash(vec2(k, 1)) * uSize.x, hash(vec2(k, 2)) * H * 0.6); c += vec3(1.0, 0.62, 0.25) * 0.10 * smoothstep(18.0, 12.0, length(p - b)); }
  // Trunk and pot, then four tiers from the bottom up.
  float wide = uSize.x * 0.44; if (abs(p.x - cx) < 12.0 && p.y > H * 0.64 && p.y < H * 0.70) c = vec3(0.24, 0.13, 0.07) * (0.7 + 0.3 * noise(p * vec2(0.5, 0.05)));
  vec3 green = vec3(0.04, 0.17, 0.09); float tree = 0.0, shade = 0.0;
  for (int i = 0; i < 4; i++) { float k = float(i), top = H * (0.08 + 0.13 * (3.0 - k) * 0.85), bottom = H * (0.25 + 0.135 * (3.0 - k)); float a = tier(p, top, bottom, wide * (0.55 + 0.15 * (3.0 - k))); if (a > 0.0) { float t = clamp((p.y - top) / (bottom - top), 0.0, 1.0); shade = mix(shade, 0.35 + 0.65 * t, a); tree = max(tree, a); } }
  float needles = noise(vec2((p.x - cx) * 0.9, p.y * 0.25)) * 0.6 + noise(p * 0.45) * 0.4; vec3 t = green * (0.55 + 0.9 * needles) * (0.5 + 0.7 * shade) + vec3(0.02, 0.05, 0.02) * smoothstep(0.6, 1.0, needles);
  c = mix(c, t, tree);
  // Fairy lights on the tree, twinkling.
  vec2 g = floor(p / 15.0), o = fract(p / 15.0) - 0.5 - (vec2(hash(g), hash(g + 5.0)) - 0.5) * 0.6; float on = step(0.55, hash(g + 9.0)) * tree, glow = exp(-dot(o, o) * 120.0) * (0.6 + 0.4 * sin(uClock * (1.0 + 2.0 * hash(g + 3.0)) + hash(g) * 40.0));
  c += mix(vec3(1.0, 0.75, 0.35), vec3(1.0, 0.35, 0.30), step(0.7, hash(g + 2.0))) * glow * on * 1.2;
  // The star.
  vec2 s = p - vec2(cx, H * 0.075); float a = atan(s.y, s.x), r = length(s), star = smoothstep(1.0, -1.0, r - 15.0 * (0.55 + 0.45 * cos(a * 5.0 + 1.57)));
  c = mix(c, vec3(1.0, 0.82, 0.35) * (0.8 + 0.3 * noise(s * 0.4)), star) + vec3(1.0, 0.8, 0.4) * 0.35 * exp(-r / 20.0);
  outColor = vec4(c, 1);
}`;
// #endregion tree

// #region look
// The baubles. Each pixel in a ball has a normal, and the reflection of a ray from your eye off that normal is looked up
// in the room: towards you is the page, so its picture is sampled there; away from you is the tree.
const LOOK = COMMON + `
uniform sampler2D uTree, uPage; uniform vec4 uBall[${MAX}], uHook[${MAX}], uName[${MAX}], uCard; uniform int uCount;
vec3 room(vec3 r) {
  vec3 warm = mix(vec3(0.36, 0.17, 0.09), vec3(0.08, 0.035, 0.03), clamp(0.5 + r.y * 0.6, 0.0, 1.0));
  if (r.z > 0.0) {
    // In front of the tree, where you are, there's the card with the form on it. Look it up as if it were a sheet a
    // little way off, filling the middle of the ball.
    vec2 at = uCard.xy + r.xy / (r.z + 0.25) * uCard.zw * 0.38; vec4 t = texture(uPage, at);
    float inside = step(0.0, at.x) * step(at.x, 1.0) * step(0.0, at.y) * step(at.y, 1.0) * smoothstep(0.0, 0.25, r.z);
    return mix(warm, t.rgb / max(t.a, 0.01) * 0.95, t.a * inside);
  }
  // Behind and to the sides: the tree and its lights, blurred.
  return mix(warm, textureLod(uTree, vec2(0.5) + r.xy * 0.45, 3.0).rgb * 1.3, smoothstep(0.0, -0.4, r.z));
}
void main() {
  vec2 p = vUv * uSize; vec3 c = texture(uTree, vUv).rgb;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uCount) break; vec4 b = uBall[i], h = uHook[i];
    // The ribbon from the branch.
    vec2 top = b.xy - vec2(0, b.z), ab = top - h.xy; float t = clamp(dot(p - h.xy, ab) / dot(ab, ab), 0.0, 1.0); c = mix(c, vec3(0.85, 0.70, 0.35), smoothstep(1.2, 0.2, length(p - h.xy - ab * t)));
    // The metal cap.
    vec2 cap = (p - top) / vec2(b.z * 0.28, b.z * 0.18); if (length(cap) < 1.0 && p.y < top.y + 2.0) c = vec3(0.75, 0.62, 0.32) * (0.6 + 0.5 * (1.0 - abs(cap.x)));
    vec2 q = (p - b.xy) / b.z; float d = dot(q, q); if (d > 1.0) continue;
    vec3 n = vec3(q, sqrt(1.0 - d)), r = reflect(vec3(0, 0, -1), n); vec3 tint = h.z < 0.5 ? vec3(${TINTS[0]}) : h.z < 1.5 ? vec3(${TINTS[1]}) : h.z < 2.5 ? vec3(${TINTS[2]}) : h.z < 3.5 ? vec3(${TINTS[3]}) : h.z < 4.5 ? vec3(${TINTS[4]}) : vec3(${TINTS[5]});
    float fres = 0.35 + 0.65 * pow(1.0 - n.z, 3.0); vec3 m = room(r) * mix(tint * 1.25, vec3(1.0), fres * 0.6);
    // Its name, painted on in glitter round the bottom. The letters come from that list item's own picture.
    vec4 nm = uName[i]; float u = q.x / max(sqrt(1.0 - q.y * q.y), 0.2) * 1.15, v = (q.y - 0.52) / 0.20; if (abs(v) < 1.0 && abs(u) < 1.0) { vec2 at = nm.xy + (vec2(u, v) * 0.5 + 0.5) * nm.zw; vec4 tx = texture(uPage, at / uSize); float a = tx.a * smoothstep(0.55, 0.25, dot(tx.rgb / max(tx.a, 0.01), vec3(0.3, 0.55, 0.15))); vec3 glitter = vec3(1.0, 0.92, 0.70) * (0.7 + 0.6 * hash(floor(p * 1.3) + float(i))); m = mix(m, glitter * (0.4 + 0.8 * n.z), a * 0.95); }
    m += vec3(1.0) * pow(max(dot(r, normalize(vec3(-0.4, -0.6, 0.7))), 0.0), 60.0) * 1.4 + vec3(1.0, 0.85, 0.6) * smoothstep(0.92, 1.0, length(q)) * 0.25;
    c = mix(c, m, smoothstep(1.0, 0.96, d));
  }
  // The page itself, on its card, where it really is.
  vec4 t = texture(uPage, vUv); c = mix(c, t.rgb / max(t.a, 0.01), t.a);
  outColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 180.0, 1);
}`;
// #endregion look

// #region run
let clock = 0, calm = 0, treeKey = '';
/** Each bauble's swing: angle in radians and how fast it's changing. */
const swing = Array.from({ length: MAX }, () => ({ a: 0, v: 0 }));
function balls(W, H) {
  const items = [...list.children].slice(0, MAX), box = page.getBoundingClientRect();
  return items.map((li, i) => {
    const [fx, fy] = HOOKS[i], hook = [W / 2 + fx * W * 0.86, H * fy], len = 22 + (i % 3) * 9, r = Math.min(40, W * 0.088) - (i % 2) * 4, a = swing[i].a;
    const name = li.querySelector('span').getBoundingClientRect();
    return { hook, at: [hook[0] + Math.sin(a) * (len + r), hook[1] + Math.cos(a) * (len + r)], r, tint: i % TINTS.length, name: [name.left - box.left - 2, name.top - box.top, name.width + 4, name.height] };
  });
}
/** The card's middle and half its size, as fractions of the canvas. */
function card(W, H) { const c = page.querySelector('.card'), r = c.getBoundingClientRect(), b = page.getBoundingClientRect(); return [(r.left - b.left + r.width / 2) / W, (r.top - b.top + r.height / 2) / H, r.width / 2 / W, r.height / 2 / H]; }
const scene = pageScene(canvas, page, {
  name: 'baubles', status: $('status'),
  setup({ sim, W, H }) {
    const gl = sim.gl, k = { pTree: sim.program(TREE), pLook: sim.program(LOOK), tree: sim.target(W, H) };
    gl.bindTexture(gl.TEXTURE_2D, k.tree.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.bindTexture(gl.TEXTURE_2D, null);
    k.free = () => { sim.free(k.tree); gl.deleteProgram(k.pTree.p); gl.deleteProgram(k.pLook.p); }; return k;
  },
  frame({ sim, kit: k, page: tex, dt, W, H }) {
    const gl = sim.gl, still = reduced.matches; calm += dt; clock += still ? 0 : dt;
    // The pendulums: a swing slows down and stops.
    let moving = false; for (const s of swing) { if (still) { s.a = s.v = 0; continue; } s.v += (-9 * Math.sin(s.a) - 0.9 * s.v) * dt; s.a += s.v * dt; if (Math.abs(s.v) > 0.004 || Math.abs(s.a) > 0.004) moving = true; }
    sim.run(k.pTree, k.tree, { uSize: [W, H], uClock: clock }); gl.bindTexture(gl.TEXTURE_2D, k.tree.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
    const all = balls(W, H), pad = (f) => { const out = []; for (let i = 0; i < MAX; i++) out.push(...(all[i] ? f(all[i]) : [0, 0, 0, 0])); return out; };
    sim.run(k.pLook, null, { uTree: k.tree, uPage: tex, uSize: [W, H], uClock: clock, uCount: { int: all.length }, uCard: card(W, H),
      uBall: { list: pad((b) => [...b.at, b.r, 0]), size: 4 }, uHook: { list: pad((b) => [...b.hook, b.tint, 0]), size: 4 }, uName: { list: pad((b) => b.name), size: 4 } });
    return !still && (calm < REST || moving);
  },
});
// #endregion run

// #region hand
const wake = () => { calm = 0; scene.wake(); };
// A tap near a bauble pushes it. Only the form takes presses: the baubles are pictures of it.
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('.card')) return;
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, all = balls(canvas.clientWidth, canvas.clientHeight);
  all.forEach((b, i) => { const d = Math.hypot(x - b.at[0], y - b.at[1]); if (d < b.r * 1.6) swing[i].v += (x < b.at[0] ? 1 : -1) * 2.6; });
  wake();
});
page.addEventListener('submit', (e) => {
  e.preventDefault(); const text = wish.value.trim(); if (!text) return;
  if (list.children.length >= MAX) { $('status').textContent = `The tree holds ${MAX}. Take one off first.`; return; }
  const li = document.createElement('li'); li.innerHTML = '<span></span><button type="button">×</button>'; li.firstChild.textContent = text; li.lastChild.setAttribute('aria-label', `Take ${text} off the tree`); list.append(li); wish.value = '';
  swing[list.children.length - 1] = { a: 0.5, v: 0 }; wake();
});
list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('status').textContent = ''; const i = [...list.children].indexOf(b.parentElement); b.parentElement.remove(); swing.splice(i, 1); swing.push({ a: 0, v: 0 }); wake(); });
page.addEventListener('input', wake);
// #endregion hand
window.__baubles = { get frames() { return scene.frames; }, balls: () => balls(canvas.clientWidth, canvas.clientHeight), swing };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: 'A ball shows the left of the page on its left', expect: 'pass', why: 'In plain script: reflect a ray off the left and right sides of a ball and see which side of the page each one looks at',
    run: async () => { const look = (qx) => { const n = [qx, 0, Math.sqrt(1 - qx * qx)], d = 2 * n[2], r = [d * n[0], d * n[1], -1 + d * n[2]]; return 0.5 + r[0] / (r[2] + 0.25) * 0.38 * 0.5; }, left = look(-0.3), right = look(0.3); return need(left < 0.5 && right > 0.5, `The left of the ball looks at ${left.toFixed(2)} across the page and the right at ${right.toFixed(2)}, so writing on the page reads the right way round in the ball.`); } },
  { name: 'A list item has a picture of its own name', expect: 'pass', why: 'Draw a form with a list in it and check there is ink inside the span of each item',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:60px;font:700 18px Georgia,serif;color:#000"><ul style="margin:0;padding:8px;display:flex;gap:10px;list-style:none"><li><span>Snow</span></li><li><span>Paul</span></li></ul></div>', 240, 60), { data, width } = pixels(f), spans = [...f.el.querySelectorAll('span')], base = f.cv.getBoundingClientRect(); const inks = spans.map((s) => { const r = s.getBoundingClientRect(); let n = 0; for (let y = Math.round(r.top - base.top); y < r.bottom - base.top; y++) for (let x = Math.round(r.left - base.left); x < r.right - base.left; x++) if (data[(y * width + x) * 4 + 3] > 128) n++; return n; }); return need(inks.every((n) => n > 20), `Ink pixels inside each name: ${inks.join(' and ')}.`); } },
  { name: 'Typing raises one paint event for the form', expect: 'pass', why: 'Change the text in a drawable element and read changedElements',
    run: async () => { const f = await drawn('<div drawable style="margin:0;width:240px;height:70px">Snow</div>', 240, 70); await tick(); await tick(); const got = await namedBy(f, () => { f.el.firstChild.data = 'Snowman'; }); return need(got?.length === 1 && got[0] === f.el, got ? `${got.length} element named, the one with the text in it.` : 'No paint event named the element.'); } },
];
runTests($('tests'), supported ? tests : []);
