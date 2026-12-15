import { $, scene, mount, note } from '/lib/metal-stage.js';

// #region shader
const shader = `
uniform float turn;
void main() {
  float y = vUv.y-.5;
  float x = abs(vUv.x-.5);
  float arc = cos(y*3.141593);
  float gap = .059 + .13*arc*arc + .027*sin(turn*6.283185)*arc;
  if (x < gap) {
    // Scale the central print as one piece so the letters stay straight.
    vec2 uv = .5 + (vUv-.5) / (1.+.13*sin(turn*6.283185));
    outColor = abs(uv.x-.5) < .163 ? texture(uTex,uv) : texture(uTex,vec2(.36,.1));
  } else {
    float t = (x-gap)/(.5-gap);
    float u = mix(.67,.997,t);
    float v = fract(1./6. + turn/3. + y*(.63+.14*t));
    vec3 sleeve = texture(uTex,vec2(vUv.x<.5 ? 1.-u : u,v)).rgb;
    float shade = 1.-.28*exp(-14.*t)+.055*sin(t*16.)*arc;
    outColor = vec4(sleeve*shade,1.);
  }
}`;
// #endregion

const pairs = ['Flux + Echo', 'Nova + Noon', 'Dune + Tide'];
const selected = turn => (Math.round(turn) + 3) % 3;
const set = turn => (gl,u) => gl.uniform1f(u('turn'),turn);

// #region interaction
function connect(redraw) {
  const browse = $('browse'), pick = $('pick'), saved = new Set();
  let origin, start, turn = 0;
  function update(value) {
    turn = (value + 3) % 3;
    if (turn < 0) turn += 3;
    const i = selected(turn);
    $('number').textContent = '0' + (i+1);
    $('category').textContent = ['Night','Light','Coast'][i];
    browse.value = Math.round(turn*100);
    browse.setAttribute('aria-valuetext', pairs[i]);
    pick.setAttribute('aria-pressed', saved.has(i));
    pick.textContent = saved.has(i) ? 'Unpick' : 'Pick';
    note(pairs[i] + ' · ' + saved.size + ' picked');
    if (scene.requestPaint) scene.requestPaint();
    else redraw();
  }
  browse.onkeydown = e => {
    if (!["ArrowRight","ArrowUp","ArrowLeft","ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    update(selected(turn) + (["ArrowRight","ArrowUp"].includes(e.key) ? 1 : -1));
  };
  browse.oninput = () => update(browse.valueAsNumber/100);
  browse.onchange = () => update(Math.round(turn));
  $('next').onclick = () => update(selected(turn)+1);
  pick.onclick = () => {
    const i = selected(turn);
    if (saved.has(i)) saved.delete(i);
    else saved.add(i);
    update(i);
  };
  scene.onpointerdown = e => {
    if (!e.isPrimary) return;
    scene.setPointerCapture(e.pointerId);
    origin = e.clientY;
    start = turn;
  };
  scene.onpointermove = e => {
    if (scene.hasPointerCapture(e.pointerId)) update(start+(origin-e.clientY)*2/scene.clientHeight);
  };
  scene.onlostpointercapture = () => update(Math.round(turn));
  update(0);
  return (gl,u) => set(turn)(gl,u);
}
// #endregion

mount({ shader, connect, states:[set(0),set(.35)], test:{
  name:'The label changes at half a sleeve and wraps after three',
  async run() {
    const sequence = [0,.49,.51,1.5,2.6,3].map(selected);
    if (sequence.join() !== '0,0,1,2,0,0') throw new Error('Wrong pair');
    return sequence.map(i => i+1).join(' → ');
  }
}});
