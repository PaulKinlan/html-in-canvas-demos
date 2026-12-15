import { $, scene, mount, note } from '/lib/metal-stage.js';

// #region shader
const shader = `
// Each point carries its centre in poster pixels and a repair flag.
uniform vec3 points[24];
vec3 glass(vec2 uv) { return texture(uTex,clamp(uv,vec2(.008),vec2(.992))).rgb; }
void main() {
  vec2 p = vUv * vec2(780.,480.);
  float first = 1e7, second = 1e7;
  vec3 shard = vec3(0.);
  float neighbour = 0.;
  for (int i=0; i<24; i++) {
    vec2 delta = p - points[i].xy;
    float d = dot(delta,delta);
    if (d < first) {
      second = first;
      neighbour = shard.z;
      first = d;
      shard = points[i];
    } else if (d < second) {
      second = d;
      neighbour = points[i].z;
    }
  }
  float gap = sqrt(second)-sqrt(first);
  float split = 1.-shard.z;
  vec2 offset = sin(shard.xy*.127) * split;
  vec2 shift = offset * vec2(.036,.048);
  vec2 uv = vUv + shift;
  vec2 prism = .18*shift*(1.+2.*exp(-gap*.09));
  vec3 colour = vec3(glass(uv+prism).r,glass(uv).g,glass(uv-prism).b);
  colour += split*(.1*offset.x + .23*exp(-gap*.1));
  float seam = (1.-smoothstep(.3,3.6,gap))*(1.-shard.z*neighbour);
  outColor = vec4(mix(colour,vec3(1.,.98,.86),seam),1.);
}`;
// #endregion

function pattern(edition, repaired = false) {
  const points = new Float32Array(24*3);
  function jitter(i) { return .32 * Math.sin(edition * 23 + i * 73.6); }
  for (let i=0; i<24; i++) {
    points.set([(i%6 + .5 + jitter(2*i))*130, (Math.floor(i/6) + .5 + jitter(2*i+1))*120, Number(repaired)], 3*i);
  }
  return points;
}
function closest(points,x,y) {
  let best = Infinity, nearest;
  for (let i=0; i<points.length; i+=3) {
    const d = (x-points[i])**2 + (y-points[i+1])**2;
    if (d < best) { best = d; nearest = i; }
  }
  return nearest;
}
const upload = points => (gl,u) => gl.uniform3fv(u('points[0]'), points);

// #region interaction
function connect(redraw) {
  const flower = document.querySelector('.flower');
  for (let i=0; i<16; i++) {
    const petal = document.createElement('i');
    petal.style.transform = 'rotate(' + i*22.5 + 'deg)';
    flower.append(petal);
  }
  let edition = 1, points = pattern(edition), remaining = 24, last;
  function report() {
    $('progress').value = 24 - remaining;
    $('one').disabled = !remaining;
    note(remaining ? remaining + ' pieces left' : 'All 24 pieces fitted');
  }
  function mend(i) {
    if (points[i+2]) return;
    points[i+2] = 1;
    remaining--;
  }
  function stroke(e) {
    const rect = scene.getBoundingClientRect();
    const x = 780 * (e.clientX - rect.left)/rect.width;
    const y = 480 * (e.clientY - rect.top)/rect.height;
    const dx = x-last.x, dy = y-last.y;
    const steps = Math.max(1,Math.ceil(Math.hypot(dx,dy)/12));
    const before = remaining;
    for (let i=1; i<=steps; i++) {
      const u = last.x + dx*i/steps, v = last.y + dy*i/steps;
      if (u>=0 && u<780 && v>=0 && v<480) mend(closest(points,u,v));
    }
    last = { x,y };
    if (before !== remaining) { report(); redraw(); }
  }
  scene.onpointerdown = e => {
    if (!e.isPrimary) return;
    scene.setPointerCapture(e.pointerId);
    const box = scene.getBoundingClientRect();
    last = { x: 780*(e.clientX-box.left)/box.width, y: 480*(e.clientY-box.top)/box.height };
    stroke(e);
  };
  scene.onpointermove = e => { if (scene.hasPointerCapture(e.pointerId)) stroke(e); };
  $('one').onclick = () => {
    for (let i=0; i<points.length; i+=3) {
      if (!points[i+2]) { mend(i); break; }
    }
    report();
    redraw();
  };
  $('reset').onclick = () => {
    points = pattern(++edition);
    $('edition').textContent = 'Nº ' + String(edition).padStart(2,'0');
    remaining = 24;
    report();
    scene.requestPaint?.();
  };
  report();
  return (gl,u) => upload(points)(gl,u);
}
// #endregion

mount({ shader, connect, states: [upload(pattern(1,true)), upload(pattern(1))], test: {
  name: 'Each piece can be picked at its own centre',
  async run() {
    const points = pattern(1);
    for (let i=0; i<72; i+=3) {
      if (closest(points,points[i],points[i+1]) !== i) throw new Error('Wrong piece');
    }
    return '24 distinct centres';
  }
}});
