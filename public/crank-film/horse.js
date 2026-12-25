// A galloping horse, drawn from sums. Each leg follows its hoof, and the hooves land one after another like a real gallop:
// the two at the back, then the two at the front, and then all four are off the ground.
const TAU = Math.PI * 2, mix = (a, b, k) => a + (b - a) * k, n = (v) => v.toFixed(1);
/** Where a hoof is, from the joint above it, at a point in the stride. It's on the ground for the first part of it and in the air for the rest. */
export function hoof(t, reach = 23, lift = 17) {
  t = ((t % 1) + 1) % 1; const down = 0.27; if (t < down) return { x: mix(reach, -reach, t / down), up: 0 };
  const k = (t - down) / (1 - down); return { x: mix(-reach, reach, k * k * (3 - 2 * k)), up: lift * Math.sin(Math.PI * k) ** 0.8 * (1 - 0.25 * k) };
}
/** The middle joint of a leg. bend is which way it points: 1 is forwards. */
export function joint(ax, ay, bx, by, l1, l2, bend) { const dx = bx - ax, dy = by - ay, d = Math.min(l1 + l2 - 0.01, Math.hypot(dx, dy)) || 1, a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)); return [ax + dx / d * a + dy / d * h * bend, ay + dy / d * a - dx / d * h * bend]; }
/** A limb that gets thinner: from a to b, w1 thick and then w2. */
const limb = (a, b, w1, w2) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, x = -dy / l, y = dx / l; return `M${n(a[0] + x * w1)} ${n(a[1] + y * w1)}L${n(b[0] + x * w2)} ${n(b[1] + y * w2)}A${n(w2)} ${n(w2)} 0 0 0 ${n(b[0] - x * w2)} ${n(b[1] - y * w2)}L${n(a[0] - x * w1)} ${n(a[1] - y * w1)}A${n(w1)} ${n(w1)} 0 0 0 ${n(a[0] + x * w1)} ${n(a[1] + y * w1)}Z`; };
export const GROUND = 118;
/** One picture. t goes from 0 to 1 over a stride, and the picture's 176 by 132. */
export function horse(t) {
  const bob = Math.sin(TAU * (t + 0.02)) * 3.4, rock = Math.sin(TAU * (t + 0.30)) * 0.075, cx = 84, cy = 66 - bob, c = Math.cos(rock), s = Math.sin(rock), at = (x, y) => [cx + x * c - y * s, cy + x * s + y * c];
  const hip = at(-25, 1), sho = at(23, 5), leg = (from, phase, back, far) => {
    const f = hoof(t - phase, back ? 25 : 24, back ? 16 : 19), foot = [Math.min(from[0] + f.x + (back ? -2 : 3), 150), GROUND - 2 - f.up], stiff = f.up / 19, a1 = back ? 23 : 21, a2 = back ? 25 : 25, k = joint(...from, foot[0] - (back ? 1.5 : 1) - stiff * 5, foot[1] - 5 + stiff * 2, a1, a2, back ? 1 : -1), pas = [foot[0] - 1.5 - stiff * 5, foot[1] - 5 + stiff * 2];
    return `<path class="${far ? 'far' : 'near'}" d="${limb(from, k, back ? 9.5 : 7, back ? 3.6 : 3.4)}${limb(k, pas, back ? 3.4 : 3.1, 1.9)}${limb(pas, foot, 2.1, 2.7)}"/>`; };
  const nod = Math.sin(TAU * (t + 0.42)) * 4, P = (x, y) => at(x, y).map(n).join(' '), N = (x, y) => { const [a, b] = at(x, y); return `${n(a + nod * 0.5)} ${n(b + nod)}`; };
  const body = `M${P(-33, -11)}C${P(-25, -18)} ${P(-14, -14)} ${P(-4, -13)}C${P(8, -12)} ${P(14, -17)} ${P(21, -18)}C${P(29, -24)} ${N(36, -34)} ${N(43, -40)}L${N(45, -46)}L${N(48, -41)}C${N(54, -38)} ${N(60, -30)} ${N(65, -24)}C${N(67, -21)} ${N(64, -17)} ${N(60, -18)}C${N(55, -20)} ${N(51, -23)} ${N(47, -24)}C${N(43, -19)} ${P(38, -10)} ${P(35, -1)}C${P(34, 9)} ${P(28, 15)} ${P(18, 14)}C${P(6, 14)} ${P(-6, 12)} ${P(-14, 8)}C${P(-20, 13)} ${P(-32, 13)} ${P(-36, 3)}C${P(-38, -2)} ${P(-37, -8)} ${P(-33, -11)}Z`;
  const w = (k) => Math.sin(TAU * (t * 1 - k)) * 5, tail = `M${P(-33, -11)}C${P(-42, -15)} ${P(-52, -11 + w(0.1))} ${P(-60, -6 + w(0.25))}C${P(-66, -2 + w(0.35))} ${P(-71, 2 + w(0.42))} ${P(-76, 1 + w(0.5))}C${P(-68, 7 + w(0.42))} ${P(-58, 6 + w(0.3))} ${P(-50, 1 + w(0.15))}C${P(-44, -4)} ${P(-39, -5)} ${P(-35, -5)}Z`;
  let mane = `M${N(44, -42)}`; for (let i = 0; i < 6; i++) { const k = i / 5, x = mix(41, 20, k), y = mix(-39, -18, k); mane += `L${N(x - 9 - 2 * Math.sin(TAU * (t - k * 0.4)), y - 3 + 3 * Math.sin(TAU * (t - k * 0.5)))}L${N(x - 1, y + 2)}`; } mane += 'Z';
  // The jockey's nearly still, because their knees take up the bounce.
  const seat = at(-4, -25), [sx, sy] = [seat[0], mix(seat[1], 41, 0.5)], neck = [sx + 17, sy - 8], hand = at(30, -24), knee = [sx + 11, sy + 8], shoe = at(3, 2), rider = limb([sx, sy], neck, 5.6, 5) + limb([neck[0] - 2, neck[1] + 2], [neck[0] + 2, neck[1] + 11], 2.6, 2.1) + limb([neck[0] + 2, neck[1] + 11], hand, 2.1, 1.6), legs = limb([sx, sy + 1], knee, 4.6, 3.4) + limb(knee, shoe, 3.2, 2.2) + limb(shoe, [shoe[0] + 5, shoe[1] + 1], 1.9, 1.6);
  return `<svg viewBox="0 0 176 132" aria-hidden="true">${leg([hip[0] + 3, hip[1]], 0.02, true, true)}${leg([sho[0] + 2, sho[1]], 0.33, false, true)}<path class="hair" d="${tail}"/><path class="near" d="${body}"/>${leg(hip, 0.14, true, false)}${leg(sho, 0.47, false, false)}<path class="hair" d="${mane}"/><path class="silk" d="${rider}"/><path class="boot" d="${legs}"/><circle class="cap" cx="${n(neck[0] + 5)}" cy="${n(neck[1] - 6)}" r="5.2"/><path class="cap" d="M${n(neck[0] + 4)} ${n(neck[1] - 8)}h9v2.4h-9z"/></svg>`;
}
