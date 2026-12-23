// Form state as material. Each field of a sign-up form is drawn by a 2D canvas, and its state changes the
// field's own picture: an invalid field cracks, a focused one warms and shimmers, a disabled one is frosted
// over and thaws when it is enabled, and a field that is valid when you leave it sets like sealing wax.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const stageEl = $('sm-stage'), say = $('sm-say'), status = $('sm-status');
const fields = [...stageEl.querySelectorAll('.sm-field:not(.sm-switch)')], toggle = $('sm-switch');

// #region state
// Each field keeps an amount (0 to 1) for each material, eased towards what its input's real state says.
// "Touched" follows :user-invalid's idea: a field only cracks after it has been edited and left, or submitted.
const st = new Map(fields.map((f) => [f, { crack: 0, warm: 0, frost: 0, wax: 0, touched: false, seed: Math.random() * 1000 }]));
const input = (f) => f.querySelector('input:not([type=checkbox])');
function targets(f) {
  const i = input(f), s = st.get(f);
  return {
    crack: s.touched && !i.disabled && !i.validity.valid ? 1 : 0,
    warm: document.activeElement === i ? 1 : 0,
    frost: i.disabled ? 1 : 0,
    wax: s.touched && !i.disabled && i.validity.valid && i.value && document.activeElement !== i ? 1 : 0,
  };
}
for (const f of fields) st.get(f).frost = input(f).disabled ? 1 : 0;   // start frozen, not thawing
// #endregion state

// #region materials
// Frost: a noise texture with ice needles, made once. Cracks: a few jagged lines from a point on the field,
// made from the field's seed so they are the same every time it cracks.
const frostTex = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`; g.fillRect(Math.random() * 256, Math.random() * 64, 1.5, 1.5); }
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 0.8;
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 256, y = Math.random() * 64, a = Math.random() * Math.PI, l = 4 + Math.random() * 10;
    for (let k = 0; k < 3; k++) { const b = a + (k * Math.PI) / 3; g.beginPath(); g.moveTo(x - Math.cos(b) * l, y - Math.sin(b) * l); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); }
  }
  return c;
})();
function rand(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
function cracks(seed, w, h) {
  const r = rand(Math.floor(seed) + 7), ox = w * (0.3 + r() * 0.4), oy = h * (0.3 + r() * 0.4), lines = [];
  for (let k = 0; k < 7; k++) {
    let a = (k / 7) * Math.PI * 2 + r() * 0.6, x = ox, y = oy; const pts = [[x, y]];
    for (let s = 0; s < 6; s++) { a += (r() - 0.5) * 0.9; const l = 6 + r() * 16; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
    // Carry the line on well past the field's edge, so the wedges between lines cover all of it.
    pts.push([x + Math.cos(a) * (w + h), y + Math.sin(a) * (w + h)]);
    lines.push(pts);
  }
  return { ox, oy, lines };
}
// #endregion materials

// #region paint
// Every field is drawn whole first, so its hit region is exactly where it is. Effects that move pixels
// (shards, shimmer) are drawn from a drawImage() copy of that picture on top, so the field keeps working.
const copy = document.createElement('canvas'), cctx = copy.getContext('2d');
const stage = mount(stageEl, (ctx, w, h, now) => {
  ctx.fillStyle = '#1d2430'; ctx.fillRect(0, 0, w, h);
  const k = stageEl.width / stageEl.clientWidth;
  let busy = false;
  // Children of a drawable canvas are each laid out from the canvas's top left, so the column is stacked here.
  let y = 18;
  for (const f of fields) {
    // The company checkbox sits on its own just above the field it unfreezes, never frosted itself.
    if (f === fields.at(-1)) { put(ctx, toggle, Math.round((w - toggle.offsetWidth) / 2), y - 6, toggle.offsetWidth, toggle.offsetHeight); y += toggle.offsetHeight - 2; }
    const s = st.get(f), t = targets(f), fw = f.offsetWidth, fh = f.offsetHeight, x = Math.round((w - fw) / 2);
    for (const key of ['crack', 'warm', 'frost', 'wax']) {
      const sp = reducedMotion() ? 1 : key === 'frost' ? 0.035 : key === 'crack' ? 0.12 : 0.09;
      s[key] = Math.abs(t[key] - s[key]) < 0.002 ? t[key] : lerp(s[key], t[key], sp);
      if (s[key] !== t[key]) busy = true;
    }
    if (s.warm > 0.01 || s.wax > 0.01 && s.wax < 0.99) busy = true;
    // Warmth: an orange glow under the field.
    if (s.warm > 0.01) { ctx.save(); ctx.shadowColor = `rgba(255,140,40,${0.8 * s.warm})`; ctx.shadowBlur = 24 * s.warm; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, y, fw, fh, 10); ctx.fill(); ctx.restore(); }
    // The field itself. Frost blurs and pales it, warmth tints it, both through ctx.filter.
    ctx.save();
    const fl = [];
    if (s.frost > 0.01) fl.push(`blur(${(1.6 * s.frost).toFixed(2)}px)`, `saturate(${1 - 0.7 * s.frost})`, `brightness(${1 + 0.18 * s.frost})`);
    if (s.warm > 0.01) fl.push(`sepia(${0.25 * s.warm})`, `saturate(${1 + 0.5 * s.warm})`);
    if (fl.length) ctx.filter = fl.join(' ');
    put(ctx, f, x, y, fw, fh);
    ctx.restore();
    const needCopy = s.crack > 0.01 || (s.warm > 0.05 && !reducedMotion());
    if (needCopy) {
      const W = Math.ceil(fw * k), H = Math.ceil(fh * k);
      if (copy.width < W || copy.height < H) { copy.width = Math.max(copy.width, W); copy.height = Math.max(copy.height, H); }
      cctx.clearRect(0, 0, W, H); cctx.drawImage(stageEl, Math.round(x * k), Math.round(y * k), W, H, 0, 0, W, H);
    }
    // Heat shimmer: thin rows of the picture nudged sideways by a travelling wave.
    if (s.warm > 0.05 && !reducedMotion() && s.crack < 0.01) {
      for (let r = 0; r < fh; r += 3) {
        const dx = Math.sin(r * 0.35 + now / 140) * 0.9 * s.warm;
        ctx.drawImage(copy, 0, r * k, fw * k, 3 * k, x + dx, y + r, fw, 3);
      }
    }
    // Cracks: the picture split into wedges around the impact point, each pushed out a little, with dark
    // lines between them that grow outwards as the amount rises.
    if (s.crack > 0.01) {
      const c = cracks(s.seed, fw, fh), push = 2.2 * s.crack;
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, fw, fh, 10); ctx.clip();
      ctx.fillStyle = '#1d2430'; ctx.fillRect(x, y, fw, fh);
      for (let i = 0; i < c.lines.length; i++) {
        const a = c.lines[i], b = c.lines[(i + 1) % c.lines.length], mid = Math.atan2((a.at(-1)[1] + b.at(-1)[1]) / 2 - c.oy, (a.at(-1)[0] + b.at(-1)[0]) / 2 - c.ox);
        ctx.save(); ctx.beginPath(); ctx.moveTo(x + c.ox, y + c.oy);
        for (const [px, py] of a) ctx.lineTo(x + px, y + py);
        for (const [px, py] of [...b].reverse()) ctx.lineTo(x + px, y + py);
        ctx.closePath(); ctx.clip();
        ctx.translate(Math.cos(mid) * push, Math.sin(mid) * push); ctx.rotate((i % 2 ? 1 : -1) * 0.004 * s.crack);
        ctx.drawImage(copy, 0, 0, fw * k, fh * k, x, y, fw, fh); ctx.restore();
      }
      ctx.strokeStyle = `rgba(20,10,10,${0.85 * s.crack})`; ctx.lineWidth = 1.3;
      for (const line of c.lines) {
        ctx.beginPath(); const n = Math.max(1, Math.round(line.length * s.crack));
        line.slice(0, n + 1).forEach(([px, py], j) => (j ? ctx.lineTo(x + px, y + py) : ctx.moveTo(x + px, y + py))); ctx.stroke();
      }
      ctx.restore();
    }
    // Frost on top: the ice texture, thickest at the edges, and thawing from the middle out.
    if (s.frost > 0.01) {
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, fw, fh, 10); ctx.clip();
      ctx.globalAlpha = s.frost; ctx.fillStyle = 'rgba(220,235,250,0.35)'; ctx.fillRect(x, y, fw, fh);
      ctx.drawImage(frostTex, x, y, fw, fh);
      const edge = ctx.createRadialGradient(x + fw / 2, y + fh / 2, fw * 0.15 * s.frost, x + fw / 2, y + fh / 2, fw * 0.6);
      edge.addColorStop(0, 'rgba(255,255,255,0)'); edge.addColorStop(1, 'rgba(235,245,255,0.55)');
      ctx.fillStyle = edge; ctx.fillRect(x, y, fw, fh); ctx.restore();
    }
    // Wax: a glossy coat and a red seal pressed at the right-hand end. It drops in, squashes and sets.
    if (s.wax > 0.01) {
      ctx.save(); ctx.globalAlpha = s.wax * 0.5;
      const gl = ctx.createLinearGradient(x, y, x, y + fh); gl.addColorStop(0, 'rgba(255,255,255,0.55)'); gl.addColorStop(0.45, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.roundRect(x, y, fw, fh, 10); ctx.fill(); ctx.restore();
      const e = s.wax, squash = 1 + Math.sin(e * Math.PI) * 0.35, cx = x + fw - 22, cy = y + fh / 2 - (1 - e) * 30, rr = 14;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(squash, 1 / squash); ctx.globalAlpha = clamp(e * 2);
      ctx.fillStyle = '#9e1b1b'; ctx.beginPath();
      for (let a = 0; a <= 24; a++) { const ang = (a / 24) * Math.PI * 2, wob = rr + Math.sin(ang * 5 + s.seed) * 1.6; a ? ctx.lineTo(Math.cos(ang) * wob, Math.sin(ang) * wob) : ctx.moveTo(Math.cos(ang) * wob, Math.sin(ang) * wob); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6e0f0f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, rr - 4, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#f0c9a0'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-1, 4); ctx.lineTo(6, -4); ctx.stroke();
      ctx.restore();
    }
    y += fh + 16;
  }
  return busy;
});
// #endregion paint

// #region input
// Real constraint validation drives everything. A field is touched when it is left after an edit, or when
// the form is submitted. The company field is disabled until its checkbox is ticked.
const form = $('sm-form');
for (const f of fields) {
  const i = input(f), msg = f.querySelector('.sm-msg');
  i.addEventListener('input', () => { if (st.get(f).touched) msg.textContent = i.validationMessage; stage.request(); });
  i.addEventListener('blur', () => { if (i.value || st.get(f).touched) { st.get(f).touched = true; msg.textContent = i.validationMessage; } stage.request(); });
  i.addEventListener('focus', () => stage.request());
}
$('sm-company-on').addEventListener('change', (e) => {
  const c = $('sm-company'); c.disabled = !e.target.checked;
  // A field that has just been switched on hasn't been edited yet, so it starts untouched, even after a
  // submit: it thaws first, and cracks only once it's been left empty or wrong.
  const f = c.closest('.sm-field'); st.get(f).touched = false; f.querySelector('.sm-msg').textContent = '';
  say.value = e.target.checked ? 'The company field is thawing.' : 'The company field froze over.';
  stage.request();
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  for (const f of fields) { st.get(f).touched = true; f.querySelector('.sm-msg').textContent = input(f).validationMessage; }
  const bad = fields.filter((f) => !input(f).disabled && !input(f).validity.valid);
  say.value = bad.length ? `${bad.length} field${bad.length > 1 ? 's' : ''} cracked: ${bad.map((f) => f.querySelector('label').firstChild.textContent.trim()).join(', ')}.` : 'All set. Nothing was sent anywhere.';
  stage.request();
});
form.addEventListener('reset', () => { setTimeout(() => { for (const f of fields) { st.get(f).touched = false; f.querySelector('.sm-msg').textContent = ''; } $('sm-company').disabled = true; stage.request(); }); });
// #endregion input

if (stage.plain) status.textContent = 'Without the API the form is plain HTML and its states look the usual way.';
window.__mat = { st, fields, targets };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const name = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const FIX = '<div id="fx" drawable style="width:180px;padding:8px;background:#fff;font:15px system-ui"><input id="fi" style="width:150px" value="frozen"></div>';
const tests = [
  { name: 'ctx.filter blur applies to drawElementImage()', expect: 'pass', why: 'Draw the field plain and with blur(3px); compare the sharpest edge in a drawImage() copy',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 110), el = f.cv.querySelector('#fx');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.drawElementImage(el, 0, 0, el.offsetWidth, el.offsetHeight); f.ctx.filter = 'blur(3px)'; f.ctx.drawElementImage(el, 0, 55, el.offsetWidth, el.offsetHeight); });
      await frame();
      const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.cv, 0, 0);
      const edge = (y0) => { const W = c.width, d = g.getImageData(0, y0, W, 50).data; let m = 0; for (let y = 0; y < 50; y++) for (let x = 1; x < W; x++) { const i = (y * W + x) * 4; m = Math.max(m, Math.abs(d[i + 3] - d[i - 1])); } return m; };
      const a = edge(0), b = edge(55);
      return need(b < a * 0.6, `Largest step between neighbouring pixels: plain ${a}, blurred ${b}.`);
    } },
  { name: 'A field drawn with a blur filter still takes the press at its place', expect: 'pass', why: 'Draw the field with blur(2px) saturate(0.3) and hit test the input',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 110), el = f.cv.querySelector('#fx'), i = f.cv.querySelector('#fi');
      await frame(); await paintWith(f.cv, () => { f.ctx.reset(); f.ctx.filter = 'blur(2px) saturate(0.3)'; f.ctx.drawElementImage(el, 10, 10, el.offsetWidth, el.offsetHeight); });
      await frame(); el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 10 + i.offsetLeft + 20, r.top + 10 + i.offsetTop + 8);
      return need(hit === i, `Hit: ${name(hit)}.`);
    } },
  { name: 'Shards drawn from a drawImage() copy over the field leave the field usable', expect: 'pass', why: 'Draw the field, cover it with pieces of its own copy pushed apart, hit test the input',
    run: async () => {
      const f = fixtureCanvas(testStage(), FIX, 220, 110), el = f.cv.querySelector('#fx'), i = f.cv.querySelector('#fi');
      await frame(); await paintWith(f.cv, () => {
        f.ctx.reset(); f.ctx.drawElementImage(el, 10, 10, el.offsetWidth, el.offsetHeight);
        const cp = document.createElement('canvas'); cp.width = f.cv.width; cp.height = f.cv.height; cp.getContext('2d').drawImage(f.cv, 0, 0);
        f.ctx.fillStyle = '#000'; f.ctx.fillRect(10, 10, el.offsetWidth, el.offsetHeight);
        f.ctx.drawImage(cp, 0, 0, 110, 110, -3, -2, 110, 110); f.ctx.drawImage(cp, 110, 0, 110, 110, 113, 2, 110, 110);
      });
      await frame(); el.toggleAttribute('data-x');
      const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 10 + i.offsetLeft + 20, r.top + 10 + i.offsetTop + 8);
      return need(hit === i, `Hit under the shards: ${name(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
