import { $, scene, mount, note } from '/lib/metal-stage.js';

// #region shader
const shader = `
uniform float fraction;
void main() {
  vec2 uv = vUv;
  float x = vUv.x-.5;
  if (uv.y > .65) {
    float curve = x*x;
    uv.x = .5+x*(.58+.82*curve) + fraction*.2;
    uv.y -= curve*.23;
    vec3 strip = texture(uTex,vec2(uv.x,max(.651,uv.y))).rgb;
    if (uv.y < .65) strip = vec3(.086,.106,.212);
    strip *= 1.-2.8*curve;
    if (abs(x)<.004 && uv.y<.78) strip = vec3(1.,.52,.31);
    outColor = vec4(strip,1.);
  } else {
    outColor = texture(uTex,uv);
  }
}`;
// #endregion

const quarter = 15 * 60 * 1000;
const london = 'Europe/London';
const formats = new Map();
function local(instant, zone) {
  if (!formats.has(zone)) formats.set(zone,new Intl.DateTimeFormat('en-GB',{
    timeZone:zone, hourCycle:'h23', weekday:'short', day:'2-digit', month:'short',
    hour:'2-digit', minute:'2-digit'
  }));
  const parts = formats.get(zone).formatToParts(instant);
  return Object.fromEntries(parts.map(p => [p.type,p.value]));
}
function available(instant, zone) {
  return [london,zone].every(city => [0,1,2,3].every(i => {
    const {hour,weekday} = local(instant+i*quarter,city);
    return weekday !== 'Sat' && weekday !== 'Sun' && hour>=9 && hour<18;
  }));
}
const shift = fraction => (gl,u) => gl.uniform1f(u('fraction'),fraction);

// #region interaction
function connect() {
  const slot = $('slot'), day = $('day'), zone = $('zone');
  const cards = [...document.querySelectorAll('.city')];
  const ticks = Array.from({length:5}, () => $('ruler').appendChild(document.createElement('span')));
  function update() {
    if (!day.value) return note('Choose a UTC date');
    const instant = day.valueAsNumber + slot.valueAsNumber*quarter;
    [london,zone.value].forEach((city,i) => {
      const t = local(instant,city);
      const [title,time,date] = cards[i].children;
      title.textContent = i ? zone.selectedOptions[0].text : 'London';
      time.textContent = t.hour + ':' + t.minute;
      time.dateTime = new Date(instant).toISOString();
      date.textContent = [t.weekday,t.day,t.month].join(' ');
      cards[i].classList.toggle('night',t.hour<7 || t.hour>=18);
    });
    const centre = Math.round(slot.valueAsNumber/4);
    ticks.forEach((tick,i) => { tick.textContent = String((centre+i+22)%24).padStart(2,'0') + ':00'; });
    const utc = new Date(instant).toISOString().slice(11,16) + ' UTC';
    slot.setAttribute('aria-valuetext',utc);
    note(utc + (available(instant,zone.value) ? ' · Both open for 1 hour' : ' · Outside shared hours'));
    scene.requestPaint?.();
  }
  $('find').onclick = () => {
    if (!day.value) return note('Choose a UTC date');
    for (let i=1; i<=96; i++) {
      const candidate = (slot.valueAsNumber+i)%96;
      if (available(day.valueAsNumber + candidate*quarter,zone.value)) {
        slot.value = candidate;
        return update();
      }
    }
    note('No shared hour on this date');
  };
  let origin, initial;
  scene.onpointerdown = e => {
    if (!e.isPrimary) return;
    scene.setPointerCapture(e.pointerId);
    origin = e.clientX;
    initial = slot.valueAsNumber;
  };
  scene.onpointermove = e => {
    if (!scene.hasPointerCapture(e.pointerId)) return;
    const next = initial + Math.round((origin-e.clientX)*12/scene.clientWidth);
    if (next !== slot.valueAsNumber) { slot.value = next; update(); }
  };
  slot.oninput = day.onchange = zone.onchange = update;
  update();
  return (gl,u) => {
    const hours = slot.valueAsNumber/4;
    shift(hours-Math.round(hours))(gl,u);
  };
}
// #endregion

mount({ shader, connect, states:[shift(0),shift(.5)], test:{
  name:'The same UTC instant can fall on different days',
  async run() {
    const instant = Date.UTC(2026,11,14,20);
    const tokyo = local(instant,'Asia/Tokyo');
    const india = local(instant,'Asia/Kolkata');
    if (tokyo.day !== '15' || india.minute !== '30' || local(instant,london).day !== '14') throw new Error('Wrong offset');
    if (local(Date.UTC(2026,6,14,12),london).hour !== '13') throw new Error('Missing summer time');
    return 'London 20:00, Tokyo 05:00 next day, Kolkata 01:30 next day';
  }
}});
