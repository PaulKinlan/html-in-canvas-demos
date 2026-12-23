// person.js: one small person, drawn with a few strokes of a 2D context. About 17 CSS pixels tall.
// The feet are at (p.x, p.y). Everything here is drawing: where a person goes is decided in demo.js.

// #region person
const TAU = Math.PI * 2;
export const CLOTHES = ['#d9483b', '#2f7dd1', '#e9a72b', '#3c9a5f', '#8a55c8', '#e0679a', '#1f9aa6', '#c96a2c', '#5b6bd6'];
export const SKIN = ['#f2c9a0', '#d9a074', '#a8704a', '#7a4b2e', '#f6dcc0'];
const LEGS = ['#2c3446', '#3a3a3a', '#4b3a2a', '#26415f'];

export function newLook(i) {
  const r = (n) => Math.floor(Math.abs(Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 * 1e6);
  return {
    shirt: CLOTHES[r(1) % CLOTHES.length], skin: SKIN[r(2) % SKIN.length], legs: LEGS[r(3) % LEGS.length],
    hat: r(4) % 3 === 0 ? CLOTHES[(r(5) + 3) % CLOTHES.length] : null, hair: ['#2a1d14', '#5a3820', '#c9a15a', '#1a1a1a', '#8a8a8a'][r(6) % 5],
    size: 1.15 + (r(7) % 100) / 100 * 0.25, book: CLOTHES[(r(8) + 5) % CLOTHES.length],
  };
}

const limb = (ctx, x0, y0, a, len) => { const x = x0 + Math.sin(a) * len, y = y0 + Math.cos(a) * len; ctx.lineTo(x, y); return [x, y]; };

function leg(ctx, hip, thigh, shin) {
  ctx.beginPath(); ctx.moveTo(hip[0], hip[1]);
  const k = limb(ctx, hip[0], hip[1], thigh, 3.7); limb(ctx, k[0], k[1], shin, 3.7); ctx.stroke();
}
function arm(ctx, sh, upper, lower) {
  ctx.beginPath(); ctx.moveTo(sh[0], sh[1]);
  const e = limb(ctx, sh[0], sh[1], upper, 3.0); limb(ctx, e[0], e[1], lower, 3.0); ctx.stroke();
}

/** p: { x, y, dir, pose, phase, angle, lean, look, t }. Poses: walk, stand, sit, read, air, sleep, wave, hold, brolly. */
export function drawPerson(ctx, p) {
  const L = p.look, s = L.size, ph = p.phase;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.pose !== 'air' && p.pose !== 'brolly') {      // a shadow on whatever they stand on
    ctx.fillStyle = 'rgba(40,30,20,0.18)';
    ctx.beginPath(); ctx.ellipse(0, 0.6, p.pose === 'sleep' ? 9 : 4.5, 1.2, 0, 0, TAU); ctx.fill();
  }
  ctx.rotate(p.angle + p.lean);
  ctx.scale(p.dir * s, s);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  if (p.pose === 'sleep') {                            // lying on their back, knees up a little
    ctx.strokeStyle = L.legs; ctx.lineWidth = 1.9;
    ctx.beginPath(); ctx.moveTo(-1, -1.6); ctx.lineTo(3, -3.4); ctx.lineTo(7, -1.2); ctx.stroke();
    ctx.strokeStyle = L.shirt; ctx.lineWidth = 2.7;
    ctx.beginPath(); ctx.moveTo(-1, -1.7); ctx.lineTo(-6.5, -1.7); ctx.stroke();
    ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(-9.6, -2.4, 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = L.hair; ctx.beginPath(); ctx.arc(-9.6, -2.4, 2.6, Math.PI * 0.55, Math.PI * 1.45); ctx.fill();
    ctx.restore();
    return;
  }

  let hip = [0, -7.4], thighs = [0, 0], shins = [0, 0], arms = [[0.25, -0.1], [-0.25, 0.1]], tilt = 0, book = false, brolly = false;
  if (p.pose === 'walk') {
    const a = Math.sin(ph) * 0.62;
    thighs = [a, -a]; shins = [a - Math.max(0, -Math.cos(ph)) * 0.9, -a - Math.max(0, Math.cos(ph)) * 0.9];
    arms = [[-a * 0.9, -a * 0.6], [a * 0.9, a * 0.6]];
    hip = [0, -7.4 + Math.abs(Math.cos(ph)) * 0.5];
  } else if (p.pose === 'sit') {
    const sw = Math.sin(ph * 0.5) * 0.35;
    hip = [0, -0.4]; thighs = [1.45, 1.35]; shins = [0.15 + sw, -0.05 - sw]; arms = [[-0.5, -0.6], [-0.35, -0.5]];
  } else if (p.pose === 'read') {
    const a = Math.sin(ph) * 0.3;
    thighs = [a, -a]; shins = [a, -a]; arms = [[1.25, 2.3], [1.05, 2.2]]; tilt = 0.32; book = true;
  } else if (p.pose === 'wave') {
    arms = [[Math.PI - 0.5 + Math.sin(p.t * 13) * 0.45, Math.PI - 0.2 + Math.sin(p.t * 13) * 0.6], [-0.2, 0]];
  } else if (p.pose === 'hold') {
    hip = [0, -4.6]; thighs = [1.6, 1.2]; shins = [-0.7, -1.1]; arms = [[0.7, 0.35], [0.55, 0.2]];
  } else if (p.pose === 'air') {
    const f = Math.sin(p.t * 20) * 0.5;
    thighs = [0.5 + f * 0.3, -0.5 - f * 0.3]; shins = [0.2, -0.2]; arms = [[Math.PI - 0.6 + f, Math.PI - 0.3 - f], [Math.PI + 0.6 - f, Math.PI + 0.3 + f]];
  } else if (p.pose === 'brolly') {
    const sw = Math.sin(p.t * 3) * 0.2;
    thighs = [0.2 + sw, -0.15 + sw]; shins = [0.1, -0.1]; arms = [[Math.PI - 0.15, Math.PI - 0.05], [0.4, 0.1]]; brolly = true;
  }
  const neck = [hip[0] + Math.sin(tilt) * 5.6, hip[1] - 5.6];
  const head = [neck[0] + Math.sin(tilt) * 3, neck[1] - 3.1];

  // back leg and arm a shade darker
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = L.legs; ctx.lineWidth = 1.8; leg(ctx, hip, thighs[1], shins[1]);
  ctx.strokeStyle = L.shirt; ctx.lineWidth = 1.5; arm(ctx, [neck[0], neck[1] + 0.8], arms[1][0], arms[1][1]);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = L.shirt; ctx.lineWidth = 2.9;
  ctx.beginPath(); ctx.moveTo(hip[0], hip[1]); ctx.lineTo(neck[0], neck[1] + 0.6); ctx.stroke();
  ctx.strokeStyle = L.legs; ctx.lineWidth = 1.8; leg(ctx, hip, thighs[0], shins[0]);
  if (book) { ctx.fillStyle = L.book; ctx.fillRect(neck[0] + 2.2, neck[1] + 1.2, 3.4, 2.8); ctx.fillStyle = '#fff'; ctx.fillRect(neck[0] + 2.2, neck[1] + 1.2, 0.6, 2.8); }
  ctx.strokeStyle = L.shirt; ctx.lineWidth = 1.5; arm(ctx, [neck[0], neck[1] + 0.8], arms[0][0], arms[0][1]);
  ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(head[0], head[1], 2.6, 0, TAU); ctx.fill();
  ctx.fillStyle = L.hair; ctx.beginPath(); ctx.arc(head[0], head[1], 2.65, Math.PI * 1.05, Math.PI * 1.95 + 0.5); ctx.lineTo(head[0] - 1.8, head[1] + 0.6); ctx.fill();
  if (L.hat) { ctx.fillStyle = L.hat; ctx.fillRect(head[0] - 3.4, head[1] - 2.4, 6.4, 1.1); ctx.fillRect(head[0] - 2.2, head[1] - 4.6, 4.2, 2.4); }
  ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(head[0] + 1.3, head[1] - 0.3, 0.42, 0, TAU); ctx.fill();
  if (brolly) {
    const hx = neck[0] - 0.6, hy = neck[1] - 5.2;
    ctx.strokeStyle = '#333'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(hx, hy + 5); ctx.lineTo(hx, hy - 4); ctx.stroke();
    ctx.fillStyle = L.hat ?? L.book; ctx.beginPath(); ctx.arc(hx, hy - 3.6, 8, Math.PI, 0); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/** Zs over someone asleep. */
export function snore(ctx, x, y, t) {
  ctx.save();
  ctx.fillStyle = 'rgba(230,235,255,0.9)';
  for (let i = 0; i < 3; i++) {
    const k = ((t * 0.5 + i / 3) % 1);
    ctx.globalAlpha = Math.sin(k * Math.PI);
    ctx.font = `700 ${6 + k * 6}px system-ui, sans-serif`;
    ctx.fillText('z', x + 3 + k * 9, y - 6 - k * 16);
  }
  ctx.restore();
}
// #endregion person
