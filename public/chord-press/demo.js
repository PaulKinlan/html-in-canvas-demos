import { $, mount, note } from '/lib/metal-stage.js';

// #region shader
const shader = `
uniform float angle;
uniform float brass;
float heightAt(vec2 uv) {
  return texture(uTex,uv).g;
}
float slope(vec2 stepUV) {
  return heightAt(vUv-stepUV)-heightAt(vUv+stepUV);
}
void main() {
  vec2 p = vUv * vec2(780.,480.);
  vec2 dir = vec2(cos(angle),sin(angle));
  vec2 stepUV = dir / vec2(780.,480.);
  float bevel = .42*slope(stepUV)+.33*slope(stepUV*2.5)+.19*slope(stepUV*4.);
  vec3 paint = texture(uTex,vUv).rgb;
  // gfx-allow: shader-hash one value for each cell, and nothing blends two cells
  float grain = fract(sin(dot(floor(p*vec2(.12,2.)),vec2(7.31,13.2)))*835.1);
  float shine = pow(max(0.,cos(dot(p,dir)*.014)),5.);
  vec3 metal = mix(vec3(.89,.94,1.),vec3(1.1,.78,.42),brass);
  vec3 base = metal * (paint.g * (.86+.25*shine) + .043*(grain-.5));
  if (paint.r-paint.b > .18) base = paint;
  outColor = vec4(base + bevel*vec3(1.,.98,.91),1.);
}`;
// #endregion

const roots = [0,2,4,5,7,9];
const names = ['C','C♯','D','E♭','E','F','F♯','G','G♯','A','B♭','B'];
function chord(i, key) {
  const base = roots[i] + key;
  const minor = [1,2,5].includes(i);
  return { name: names[base % 12] + (minor ? 'm' : ''), notes: [base,base+(minor ? 3 : 4),base+7] };
}
const light = (degrees, gold) => (gl, u) => {
  gl.uniform1f(u('angle'), degrees * Math.PI / 180);
  gl.uniform1f(u('brass'), Number(gold));
};

// #region interaction
function connect(redraw) {
  let audio, gold = false;
  const keys = [...$('keys').children];
  const current = i => chord(i, names.indexOf($('key').value));
  function tune() {
    keys.forEach((button, i) => { button.lastChild.textContent = current(i).name; });
    note('Key of ' + $('key').value + ' · Tap to play');
  }
  keys.forEach((button, i) => {
    let release;
    button.onclick = () => {
      const { name, notes } = current(i);
      clearTimeout(release);
      button.classList.add('playing');
      release = setTimeout(() => button.classList.remove('playing'), 500);
      if (!window.AudioContext) return note(name + ' · Audio unavailable');
      audio ??= new AudioContext();
      audio.resume().catch(error => note(error.message));
      const time = audio.currentTime;
      const amp = audio.createGain();
      amp.connect(audio.destination);
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(.065, time + .018);
      amp.gain.exponentialRampToValueAtTime(.0001, time + 1.55);
      for (const semitone of notes) {
        const osc = audio.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 261.6256 * 2 ** (semitone/12);
        osc.connect(amp);
        osc.start(time);
        osc.stop(time + 1.6);
      }
      note(name + ' · ' + notes.map(n => names[n % 12]).join('  /  '));
    };
  });
  $('key').onchange = tune;
  $('light').oninput = redraw;
  $('brass').onclick = () => {
    gold = !gold;
    $('brass').setAttribute('aria-pressed', gold);
    redraw();
  };
  tune();
  return (gl, u) => light($('light').valueAsNumber, gold)(gl,u);
}
// #endregion

mount({ shader, connect, states: [light(45,false), light(225,false)], test: {
  name: 'Transposing keeps the major and minor thirds',
  async run() {
    for (const key of [0,2,5,7]) {
      const thirds = roots.map((_, i) => chord(i,key).notes[1] - chord(i,key).notes[0]);
      if (thirds.join() !== '4,3,3,4,4,3') throw new Error('Unexpected intervals');
    }
    return '24 triads in four keys';
  }
}});
