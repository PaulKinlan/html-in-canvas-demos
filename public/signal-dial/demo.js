import { $, scene, mount, note } from '/lib/metal-stage.js';

// #region shader
const shader = `
uniform float loss;
uniform float direction;
vec3 sampleTV(vec2 uv) { return texture(uTex,clamp(uv,vec2(.008),vec2(.992))).rgb; }
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
void main() {
  vec2 uv = vUv;
  vec3 colour = texture(uTex,uv).rgb;
  vec2 cell = floor(uv*vec2(36.,30.));
  float row = hash(vec2(cell.y, 17.));
  float threshold = mix(hash(cell),row,.32);
  if (threshold < loss) {
    float shift = (row-.46) * direction * (.19+.32*loss);
    uv += vec2(shift,(hash(cell+9.)-.5)*.06);
    vec2 bleed = vec2(.009+.032*loss,0.);
    colour = vec3(sampleTV(uv+bleed).r,sampleTV(uv).g,sampleTV(uv-bleed).b);
    colour = floor(colour*14.)/14.;
    colour += .1*vec3(0.,hash(cell),row);
  }
  colour *= 1.-loss*.2*(.5+.5*cos(vUv.y*710.));
  outColor = vec4(colour,1.);
}`;
// #endregion

const stations = [
  { number: 7, title: 'DUSK', programme: 'AERIAL CINEMA  /  19:00' },
  { number: 18, title: 'RACE', programme: 'TRACKSIDE  /  19:30' },
  { number: 31, title: 'Jazz', programme: 'AFTER HOURS  /  23:15' }
];
function tune(n) {
  const distance = s => Math.abs(n - s.number);
  const station = stations.reduce((a,b) => distance(a) <= distance(b) ? a : b);
  return { station, loss: Math.min(1, distance(station)/7), direction: Math.sign(n-station.number) };
}
const signal = n => (gl,u) => {
  const { loss, direction } = tune(n);
  gl.uniform1f(u('loss'), loss);
  gl.uniform1f(u('direction'), direction);
};

// #region interaction
function connect(redraw) {
  const dial = $('dial');
  let previous;
  function change() {
    const n = dial.valueAsNumber;
    const { station, loss } = tune(n);
    if (previous !== station) {
      $('art').dataset.tv = stations.indexOf(station);
      $('channel').textContent = 'CH ' + String(station.number).padStart(2,'0');
      $('title').textContent = station.title;
      $('show').textContent = station.programme;
      previous = station;
      scene.requestPaint?.();
    } else redraw();
    note('CH ' + n + ' · ' + (loss ? Math.round(100-100*loss) + '% signal' : 'Locked on ' + station.title));
  }
  function move(e) {
    const box = scene.getBoundingClientRect();
    dial.value = 1 + 35 * (e.clientX-box.left)/box.width;
    change();
  }
  scene.onpointerdown = e => {
    scene.setPointerCapture(e.pointerId);
    move(e);
  };
  scene.onpointermove = e => { if (scene.hasPointerCapture(e.pointerId)) move(e); };
  dial.oninput = change;
  $('seek').onclick = () => {
    dial.value = (stations.find(s => s.number > dial.valueAsNumber) ?? stations[0]).number;
    change();
  };
  change();
  return (gl,u) => signal(dial.valueAsNumber)(gl,u);
}
// #endregion

mount({ shader, connect, states: [signal(7), signal(11)], test: {
  name: 'Only the three station numbers give a clear picture',
  async run() {
    const clear = Array.from({length:36}, (_,i) => i+1).filter(n => !tune(n).loss);
    if (clear.join() !== '7,18,31') throw new Error('Unexpected station');
    return clear.join(', ');
  }
}});
