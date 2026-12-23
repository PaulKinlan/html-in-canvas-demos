// The sounds, all made here. Nothing plays until you touch something, and each window is quiet when it's not in front of you.
let ctx = null, out = null, air = null, scrape = null;
export function audio() {
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createDynamicsCompressor(); const master = ctx.createGain(); master.gain.value = 2; out.connect(master).connect(ctx.destination);
    // A small tiled room behind the glass: noise that dies away, used as an echo.
    const n = ctx.sampleRate * 1.1, buf = ctx.createBuffer(2, n, ctx.sampleRate); for (let k = 0; k < 2; k++) { const d = buf.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
    air = ctx.createConvolver(); air.buffer = buf; const wet = ctx.createGain(); wet.gain.value = 0.22; air.connect(wet).connect(out);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const report = (err) => window.__gfx?.report?.('shop-windows-audio', String(err.message), {});
const guard = (fn) => (...a) => { try { audio(); fn(...a); } catch (err) { report(err); } };
const env = (t, peak, attack, decay) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); g.connect(out); g.connect(air); return g; };
const tone = (f, t, len, g, type = 'sine', to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.05); };
let hiss = null;
const noise = (t, len, g, type, f, q = 0.8) => { if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(); s.buffer = hiss; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(g); s.start(t, Math.random() * 0.5); s.stop(t + len); };

// #region sounds
/** One tooth of a music box: the note, and the short metal partials that make it a plucked tooth. */
export const pluck = guard((midi, when = 0, loud = 1) => { const t = ctx.currentTime + when, f = 440 * 2 ** ((midi - 69) / 12); tone(f, t, 1.6, env(t, 0.20 * loud, 0.003, 1.5)); tone(f * 2.003, t, 0.8, env(t, 0.05 * loud, 0.002, 0.7)); tone(f * 5.42, t, 0.16, env(t, 0.045 * loud, 0.001, 0.13)); noise(t, 0.02, env(t, 0.03 * loud, 0.001, 0.016), 'highpass', 5000); });
/** A drum. Each soldier has his own size of drum, and every other one has a snare under it. */
export const drum = guard((i) => { const t = ctx.currentTime, f = [128, 220, 165, 262, 144, 196, 185, 294][i]; const snare = i % 2; tone(f * 1.7, t, 0.16, env(t, snare ? 0.32 : 0.7, 0.002, snare ? 0.12 : 0.24), 'sine', f); if (snare) { noise(t, 0.2, env(t, 0.34, 0.001, 0.13), 'bandpass', 2600, 0.5); noise(t, 0.06, env(t, 0.2, 0.001, 0.04), 'highpass', 6000); } noise(t, 0.02, env(t, 0.22, 0.001, 0.012), 'bandpass', 900); });
export const whistle = guard(() => { const t = ctx.currentTime; for (const [at, len] of [[0, 0.22], [0.32, 0.62]]) { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + at); g.gain.linearRampToValueAtTime(0.055, t + at + 0.05); g.gain.setValueAtTime(0.055, t + at + len - 0.08); g.gain.linearRampToValueAtTime(0.0001, t + at + len); g.connect(out); g.connect(air); for (const f of [622, 740, 932]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.94, t + at); o.frequency.exponentialRampToValueAtTime(f, t + at + 0.07); o.connect(g); o.start(t + at); o.stop(t + at + len); } noise(t + at, len, env(t + at, 0.05, 0.04, len), 'bandpass', 2400, 0.7); } });
export const clank = guard(() => { const t = ctx.currentTime; for (const [d, f] of [[0, 1900], [0.07, 2600]]) { tone(f, t + d, 0.1, env(t + d, 0.07, 0.001, 0.09), 'triangle'); noise(t + d, 0.04, env(t + d, 0.12, 0.001, 0.03), 'bandpass', 3200, 2); } });
export const boing = guard(() => { const t = ctx.currentTime; noise(t, 0.05, env(t, 0.5, 0.001, 0.04), 'bandpass', 700); const o = ctx.createOscillator(), wob = ctx.createOscillator(), depth = ctx.createGain(), g = env(t, 0.26, 0.004, 1.1); o.type = 'triangle'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(330, t + 0.16); o.frequency.exponentialRampToValueAtTime(210, t + 1.1); wob.frequency.setValueAtTime(19, t); wob.frequency.linearRampToValueAtTime(8, t + 1.1); depth.gain.setValueAtTime(90, t); depth.gain.exponentialRampToValueAtTime(4, t + 1.1); wob.connect(depth).connect(o.frequency); o.connect(g); for (const x of [o, wob]) { x.start(t); x.stop(t + 1.2); } });
export const shut = guard(() => { const t = ctx.currentTime; tone(150, t, 0.12, env(t, 0.5, 0.002, 0.11), 'sine', 70); noise(t, 0.05, env(t, 0.25, 0.001, 0.04), 'lowpass', 1200); });
/** Blades on ice. Call it with a speed from 0 to 1 while she's moving under your finger, and 0 to stop. */
export function skate(speed) {
  if (!ctx) return;
  try {
    if (!scrape) { if (!speed) return; const g = ctx.createGain(), b = ctx.createBiquadFilter(), s = ctx.createBufferSource(); g.gain.value = 0; b.type = 'bandpass'; b.Q.value = 1.1; noise(ctx.currentTime, 0.01, g, 'highpass', 9000); s.buffer = hiss; s.loop = true; s.connect(b).connect(g); g.connect(out); g.connect(air); s.start(); scrape = { g, b }; }
    scrape.g.gain.setTargetAtTime(speed * 0.13, ctx.currentTime, 0.05); scrape.b.frequency.setTargetAtTime(1500 + speed * 3200, ctx.currentTime, 0.05);
  } catch (err) { report(err); }
}
export const twirl = guard(() => { const t = ctx.currentTime; noise(t, 0.9, env(t, 0.13, 0.12, 0.75), 'bandpass', 3400, 1.4); [76, 79, 83, 88].forEach((m, i) => pluck(m, i * 0.09, 0.6)); });
// #endregion sounds
