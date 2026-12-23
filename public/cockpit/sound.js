// The sound of the car, made from a few oscillators and one second of noise. Nothing is loaded.
import { clamp } from './route.js';

export function makeSound() {
  const ac = new AudioContext(), out = ac.createGain(), rate = ac.sampleRate, hiss = ac.createBuffer(1, rate * 2, rate), d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  out.gain.value = 0; const squash = ac.createDynamicsCompressor(); out.connect(squash).connect(ac.destination);
  // In the tunnel everything also goes through two short echoes.
  const echo = ac.createGain(); echo.gain.value = 0; for (const [time, back] of [[0.061, 0.52], [0.097, 0.46]]) { const l = ac.createDelay(0.3), g = ac.createGain(); l.delayTime.value = time; g.gain.value = back; echo.connect(l); l.connect(g).connect(l); l.connect(out); }
  const both = (n) => { n.connect(out); n.connect(echo); return n; };
  const wind = (type, f, q) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = both(ac.createGain()); s.buffer = hiss; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g); s.start(0, Math.random()); return { b, g }; };
  const tyres = wind('lowpass', 300, 0.4), air = wind('bandpass', 900, 0.5), rain = wind('highpass', 3200, 0.3), verge = wind('bandpass', 140, 1.2), other = wind('bandpass', 500, 0.7);
  const whine = [1, 2.02, 5.1].map((k, n) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = n ? 'sine' : 'triangle'; g.gain.value = 0; o.connect(g); both(g); o.start(); return { o, g, k, loud: [0.05, 0.028, 0.012][n] }; });
  const to = (p, v, t = 0.08) => p.setTargetAtTime(v, ac.currentTime, t);
  const tick = (f, loud, long) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(loud, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0005, ac.currentTime + long); o.connect(g).connect(out); o.start(); o.stop(ac.currentTime + long); };
  return {
    on: false,
    set(on) { this.on = on; if (on) ac.resume(); to(out.gain, on ? 0.9 : 0, 0.15); if (!on) setTimeout(() => { if (!this.on) ac.suspend(); }, 700); },
    /** Called with every picture: speed in metres a second, how hard the motor is working, and what's going on. */
    drive({ v, pull, wet, tunnel, off, near }) {
      if (!this.on) return; const k = clamp(v / 40); to(tyres.g.gain, 0.42 * k); to(tyres.b.frequency, 160 + 620 * k); to(air.g.gain, 0.20 * k * k); to(air.b.frequency, 500 + 1300 * k); to(rain.g.gain, wet * (tunnel ? 0.0 : 0.05 + 0.06 * k)); to(verge.g.gain, off ? 1.1 * clamp(v / 12) : 0, 0.03); to(echo.gain, tunnel ? 0.55 : 0, 0.05); to(other.g.gain, near * near * 0.55, 0.05);
      for (const w of whine) { to(w.o.frequency, (60 + 520 * k) * w.k); to(w.g.gain, w.loud * clamp(v / 4) * (0.35 + 0.65 * Math.abs(pull))); }
    },
    click() { if (this.on) tick(1900, 0.10, 0.04); }, wiper() { if (this.on) tick(95, 0.10, 0.16); }, horn() { if (this.on) { tick(392, 0.2, 0.5); tick(494, 0.2, 0.5); } },
  };
}
