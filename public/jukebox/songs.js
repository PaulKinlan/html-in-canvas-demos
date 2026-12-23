// Eight short tunes, made up by a few lines of code and worked out sample by sample into a WAV file the first time you pick one.
export const SECONDS = 48, RATE = 22050;
export const SONGS = [
  { code: 'A1', title: 'Kettle’s On', by: 'The Damp Socks', colour: '#e4572e', ink: '#fff', bpm: 148, root: 57, chords: [0, 5, 0, 7], minor: false, lead: 'sawtooth', drums: 'rock', swing: 0, seed: 3 },
  { code: 'A2', title: 'Last Bus Home', by: 'Nora and the Nights', colour: '#17616b', ink: '#fff', bpm: 74, root: 50, chords: [0, 8, 3, 7], minor: true, lead: 'triangle', drums: 'slow', swing: 0.12, seed: 11 },
  { code: 'A3', title: 'Two Sugars', by: 'Café Formica', colour: '#f2c14e', ink: '#3a2508', bpm: 126, root: 55, chords: [2, 7, 0, 9], minor: false, lead: 'sine', drums: 'bossa', swing: 0, seed: 21 },
  { code: 'A4', title: 'Slow Tide', by: 'Pier Pressure', colour: '#274690', ink: '#fff', bpm: 66, root: 48, chords: [0, 3, 8, 5], minor: true, lead: 'sine', drums: 'none', swing: 0, seed: 34 },
  { code: 'B1', title: 'Hopscotch', by: 'Little Biscuit', colour: '#d6427b', ink: '#fff', bpm: 168, root: 60, chords: [0, 9, 5, 7], minor: false, lead: 'square', drums: 'rock', swing: 0.2, seed: 47 },
  { code: 'B2', title: 'Mirror Ball', by: 'Tuesday Club', colour: '#7b3fb3', ink: '#fff', bpm: 118, root: 52, chords: [0, 0, 8, 10], minor: true, lead: 'sawtooth', drums: 'disco', swing: 0, seed: 58 },
  { code: 'B3', title: 'Waltz for a Shed', by: 'Creosote Trio', colour: '#3d7a3a', ink: '#fff', bpm: 132, root: 53, chords: [0, 5, 7, 0], minor: false, lead: 'triangle', drums: 'waltz', swing: 0, seed: 65 },
  { code: 'B4', title: 'Night Shift', by: 'The Loading Bay', colour: '#22222a', ink: '#ffd36b', bpm: 92, root: 45, chords: [0, 0, 5, 3], minor: true, lead: 'square', drums: 'slow', swing: 0.16, seed: 79 },
];
/** Work out one tune and return it as a WAV file. */
export async function render(song) {
  const buf = new Float32Array(RATE * SECONDS);
  let s = song.seed; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const beat = 60 / song.bpm, bar = song.drums === 'waltz' ? 3 : 4, third = song.minor ? 3 : 4, scale = song.minor ? [0, 3, 5, 7, 10, 12] : [0, 2, 4, 7, 9, 12];
  const waves = { sine: (p) => Math.sin(p * Math.PI * 2), triangle: (p) => 1 - 4 * Math.abs(p - 0.5), square: (p) => p < 0.5 ? 0.7 : -0.7, sawtooth: (p) => 1 - 2 * p };
  // A note: a wave through a soft filter, with a quick start and a slow end.
  const note = (t, n, len, type, vol, cut = 2400) => {
    const from = Math.floor(t * RATE), many = Math.min(buf.length - from, Math.floor(len * RATE)), step = 440 * 2 ** ((n - 69) / 12) / RATE, f = 1 - Math.exp(-2 * Math.PI * cut / RATE), wave = waves[type];
    let p = 0, y = 0; for (let i = 0; i < many; i++) { p += step; if (p >= 1) p -= 1; y += (wave(p) - y) * f; const q = i / many; buf[from + i] += y * vol * Math.min(1, i / 260) * (1 - q) * (1 - q * 0.5); }
  };
  const tick = (t, len, vol, high) => { const from = Math.floor(t * RATE), many = Math.min(buf.length - from, Math.floor(len * RATE)), f = Math.exp(-2 * Math.PI * high / RATE); let y = 0, was = 0; for (let i = 0; i < many; i++) { const x = rnd2() * 2 - 1; y = f * (y + x - was); was = x; buf[from + i] += y * vol * (1 - i / many) ** 3; } };
  let s2 = 12345; const rnd2 = () => { s2 = (Math.imul(s2, 1103515245) + 12345) & 0x7fffffff; return s2 / 0x7fffffff; };
  const kick = (t) => { const from = Math.floor(t * RATE), many = Math.min(buf.length - from, Math.floor(0.2 * RATE)); let p = 0; for (let i = 0; i < many; i++) { const q = i / many; p += (42 + 90 * (1 - q) ** 4) / RATE; buf[from + i] += Math.sin(p * Math.PI * 2) * 0.6 * (1 - q) ** 2; } };
  // The tune: two bars that come round again, with a different ending every other time.
  const phrase = () => Array.from({ length: bar * 4 }, () => rnd() < 0.62 ? [scale[Math.floor(rnd() * scale.length)], rnd() < 0.3 ? 2 : 1] : null), A = phrase(), B = phrase();
  for (let b = 0; b * bar * beat < SECONDS; b++) {
    if (b % 6 === 5) await new Promise((r) => setTimeout(r));      // let the record keep turning
    const t0 = b * bar * beat, ch = song.root + song.chords[b % song.chords.length], part = Math.floor(b / 8) % 3 === 1 ? B : A;
    for (let q = 0; q < bar; q++) {
      const t = t0 + q * beat, off = t + beat * (0.5 + song.swing);
      note(t, ch - 12 + (q % 2 ? 7 : 0), beat * 0.8, 'triangle', 0.34, 700);
      if (song.drums === 'disco') note(off, ch, beat * 0.3, 'triangle', 0.3, 900);
      const stab = song.drums === 'waltz' ? q > 0 : song.drums === 'none' ? q === 0 : q % 2 === 1; if (stab) for (const n of [0, third, 7]) note(song.drums === 'bossa' ? off : t, ch + 12 + n, beat * (song.drums === 'none' ? bar : 0.7), 'triangle', 0.09, 1600);
      if (song.drums !== 'none') { if (song.drums === 'disco' || q === 0 || (song.drums === 'rock' && q === 2)) kick(t); if (q % 2 === 1 && song.drums !== 'waltz') tick(t, 0.13, song.drums === 'bossa' ? 0.12 : 0.3, 1400); tick(t, 0.03, 0.1, 7000); tick(off, 0.03, 0.08, 7000); }
      if (b >= 2) for (const h of [0, 1]) { const n = part[((b % 2) * bar + q) * 2 + h]; if (n) note(h ? off : t, song.root + 12 + n[0] + (song.root < 50 ? 12 : 0), beat * n[1] * 0.55, song.lead, song.lead === 'sine' ? 0.24 : 0.12, 2200); }
    }
  }
  const wav = new DataView(new ArrayBuffer(44 + buf.length * 2)), text = (o, t) => [...t].forEach((ch, i) => wav.setUint8(o + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); wav.setUint32(4, 36 + buf.length * 2, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, RATE, true); wav.setUint32(28, RATE * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); text(36, 'data'); wav.setUint32(40, buf.length * 2, true);
  for (let i = 0; i < buf.length; i++) { const fade = Math.min(1, (buf.length - i) / (RATE * 3)); wav.setInt16(44 + i * 2, Math.tanh(buf[i] * 1.2) * fade * 32000, true); }
  return new Blob([wav], { type: 'audio/wav' });
}
