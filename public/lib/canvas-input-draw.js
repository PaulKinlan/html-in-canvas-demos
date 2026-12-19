// canvas-input-draw.js: drawing helpers shared by <canvas-input> and its kinds.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export { clamp };

// #region colour
// CSS colours are parsed by a 1 by 1 plain canvas (never a drawable one), and the result is cached.
const cache = new Map();
let pctx = null;
export function rgb(c) {
  let v = cache.get(c);
  if (v) return v;
  pctx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
  pctx.fillStyle = '#000'; pctx.fillStyle = c;
  const s = pctx.fillStyle;
  if (s[0] === '#') v = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 1];
  else { const m = s.match(/[\d.]+/g).map(Number); v = [m[0], m[1], m[2], m[3] ?? 1]; }
  cache.set(c, v);
  return v;
}
export function mix(a, b, t) {
  t = clamp(t);
  const p = rgb(a), q = rgb(b);
  const l = (i) => p[i] + (q[i] - p[i]) * t;
  return `rgba(${l(0) | 0},${l(1) | 0},${l(2) | 0},${l(3).toFixed(3)})`;
}
export function alpha(c, a) { const [r, g, b, k] = rgb(c); return `rgba(${r},${g},${b},${(k * a).toFixed(3)})`; }
// WCAG 2 relative luminance and contrast ratio.
export function luminance(c) {
  const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
// #endregion colour

export function text(ctx, str, x, y, { size = 12, weight = 500, color = '#000', align = 'left', base = 'middle', font = 'system-ui' } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base;
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function pill(ctx, r, radius = r.h / 2) { ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(radius, r.h / 2, r.w / 2)); }

// #region frame
// The field's box, drawn from the brand tokens: surface, a border that thickens and takes the accent on
// focus and turns red when an error is shown, and a soft shadow.
export function drawFrame(g) {
  const { ctx, brand, field } = g;
  if (!field) return;
  const r = Math.min(brand.radius, field.h / 2);
  ctx.save();
  ctx.shadowColor = brand.shadow; ctx.shadowBlur = 6 + 10 * g.focus; ctx.shadowOffsetY = 2;
  // A field the browser filled is tinted with the accent and gets a bar down its left edge.
  ctx.fillStyle = g.filled > 0.01 ? mix(brand.surface, brand.accent, 0.1 * g.filled) : brand.surface;
  ctx.beginPath(); ctx.roundRect(field.x, field.y, field.w, field.h, r); ctx.fill();
  ctx.restore();
  if (g.filled > 0.01) {
    ctx.save(); ctx.beginPath(); ctx.roundRect(field.x, field.y, field.w, field.h, r); ctx.clip();
    ctx.fillStyle = brand.accent; ctx.globalAlpha = g.filled; ctx.fillRect(field.x, field.y, 4, field.h); ctx.restore();
  }
  ctx.save();
  ctx.lineWidth = 1 + g.focus * 1.2 + g.bad * 0.6;
  ctx.strokeStyle = g.bad > 0.01 ? mix(brand.line, brand.danger, g.bad) : mix(brand.line, brand.accent, g.focus);
  ctx.beginPath(); ctx.roundRect(field.x + 0.5, field.y + 0.5, field.w - 1, field.h - 1, r); ctx.stroke();
  ctx.restore();
}
// A glow outside the box while focused, and a mark on the top right corner for valid, invalid and pending.
export function drawState(g) {
  const { ctx, brand, field } = g;
  if (!field) return;
  const r = Math.min(brand.radius, field.h / 2);
  if (g.focus > 0.01) {
    ctx.save();
    ctx.globalAlpha = 0.22 * g.focus;
    ctx.lineWidth = 4 * g.focus;
    ctx.strokeStyle = g.bad > 0.5 ? brand.danger : brand.accent;
    ctx.beginPath(); ctx.roundRect(field.x - 3, field.y - 3, field.w + 6, field.h + 6, r + 3); ctx.stroke();
    ctx.restore();
  }
  badge(g, field.x + field.w - 1, field.y + 1);
}
export function badge(g, cx, cy) {
  const { ctx, brand } = g;
  if (g.state.pending) {
    ctx.save(); ctx.fillStyle = brand.surface; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = brand.accent; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 6, g.t * 6, g.t * 6 + 4.2); ctx.stroke(); ctx.restore();
    g.again();
  } else if (g.bad > 0.01 || g.good > 0.01) {
    const bad = g.bad > g.good;
    const k = bad ? g.bad : g.good;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(k, k);
    ctx.fillStyle = bad ? brand.danger : brand.ok;
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
    if (bad) { ctx.moveTo(0, -4); ctx.lineTo(0, 1); ctx.moveTo(0, 4); ctx.lineTo(0, 4.2); }
    else { ctx.moveTo(-3.5, 0); ctx.lineTo(-1, 2.8); ctx.lineTo(3.8, -2.8); }
    ctx.stroke(); ctx.restore();
  }
}
// #endregion frame

// A focus ring round any rectangle, for kinds that draw their control whole.
export function ring(g, r, radius = 8, k = 1) {
  if (k <= 0.01) return;
  const { ctx, brand } = g;
  ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = brand.accent; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6, radius + 3); ctx.stroke(); ctx.restore();
}

// Measure a string in the computed font of an element, to find where its text ends inside the field.
let mctx = null;
export function textWidth(el, str) {
  mctx ??= document.createElement('canvas').getContext('2d');
  const cs = getComputedStyle(el);
  mctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  mctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  return mctx.measureText(str).width;
}

/** A spring toward a target, stepped once per paint. */
export class Spring {
  constructor(v = 0, k = 0.22) { this.v = v; this.target = v; this.k = k; }
  set(t) { this.target = t; return this; }
  step() {
    const d = this.target - this.v;
    if (Math.abs(d) < 0.002 * Math.max(1, Math.abs(this.target))) { this.v = this.target; return false; }
    this.v += d * this.k; return true;
  }
}
