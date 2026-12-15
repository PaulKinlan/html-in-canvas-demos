import { $, scene, start, print, note, swatch, check } from '/lib/print-stage.js';

function snap(value, edges) {
  const nearest = edges.reduce((a,b) => Math.abs(value-b) < Math.abs(value-a) ? b : a);
  return Math.abs(nearest-value) <= 14 ? nearest : Math.round(value);
}
function crop(image, [left,top,right,bottom]) {
  const output = document.createElement('canvas');
  output.width = right-left;
  output.height = bottom-top;
  output.getContext('2d').putImageData(image,-left,-top);
  return output;
}

// #region interaction
function init(ctx) {
  const board = $('board'), frame = $('frame');
  const tiles = [...board.children].map(el => {
    const x = el.offsetLeft, y = el.offsetTop;
    return [x,y,x+el.offsetWidth,y+el.offsetHeight];
  });
  tiles.push([0,0,800,480]);
  const edges = [0,1].map(axis => tiles.flatMap(t => [t[axis],t[axis+2]]));
  let image, box = tiles[0].slice(), handle;
  function draw() {
    if (!image) return;
    const [l,t,r,b] = box;
    ctx.putImageData(image,0,0);
    ctx.fillStyle = '#08132099';
    ctx.beginPath();
    ctx.rect(0,0,800,480);
    ctx.rect(l,t,r-l,b-t);
    ctx.fill('evenodd');
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'white';
    ctx.strokeRect(l,t,r-l,b-t);
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const x of [l,r]) for (const y of [t,b]) {
      ctx.moveTo(x+(x===l ? 28 : -28),y);
      ctx.lineTo(x,y);
      ctx.lineTo(x,y+(y===t ? 28 : -28));
    }
    ctx.stroke();
    frame.selectedIndex = tiles.findIndex(tile => tile.every((value,i) => box[i]===value));
    if (frame.selectedIndex < 0) frame.selectedIndex = 4;
    note((r-l) + ' × ' + (b-t) + ' px · ' + frame.value);
  }
  scene.onpaint = () => {
    image = print(ctx,board);
    $('save').disabled = false;
    draw();
  };
  function point(e) {
    const bounds = scene.getBoundingClientRect();
    return [(e.clientX-bounds.left)*800/bounds.width,(e.clientY-bounds.top)*480/bounds.height];
  }
  scene.onpointerdown = e => {
    if (!e.isPrimary) return;
    const [x,y] = point(e);
    for (const i of [0,2]) for (const j of [1,3]) {
      if (Math.hypot(x-box[i],y-box[j]) < 44) {
        handle = [i,j];
        scene.setPointerCapture(e.pointerId);
        return;
      }
    }
    box = tiles.find(([l,t,r,b]) => x>=l && x<=r && y>=t && y<=b)?.slice() ?? box;
    draw();
  };
  scene.onpointermove = e => {
    if (!handle || !scene.hasPointerCapture(e.pointerId)) return;
    const p = point(e);
    handle.forEach((edge,axis) => {
      const v = snap(p[axis],edges[axis]);
      box[edge] = edge < 2 ? Math.max(0,Math.min(v,box[edge+2]-80))
        : Math.min(axis ? 480 : 800,Math.max(v,box[edge-2]+80));
    });
    draw();
  };
  scene.onlostpointercapture = () => { handle = null; };
  frame.onchange = () => { box = tiles[frame.selectedIndex].slice(); draw(); };
  $('city').onchange = () => {
    const [temp,sky,speed,sun] = [
      ['23°','Clear skies','14 km/h','17:18'],
      ['−3°','Light snow','19 km/h','15:12'],
      ['12°','Morning mist','6 km/h','16:45']
    ][$('city').selectedIndex];
    board.firstElementChild.className = ['weather', 'weather snow', 'weather mist'][$('city').selectedIndex];
    $('cityName').textContent = $('city').value;
    $('temp').textContent = temp;
    $('sky').textContent = sky;
    $('speed').textContent = speed;
    $('sun').textContent = sun;
    $('save').disabled = true;
    scene.requestPaint();
  };
  $('save').onclick = () => {
    const link = document.createElement('a');
    link.download = $('city').value + '-' + frame.value + '.png';
    link.href = crop(image,box).toDataURL();
    link.click();
  };
}
// #endregion

start(init, [
  { name: 'Only nearby edges attract the handle', async run() {
    const edges = [24,452,472,776];
    check(snap(461,edges) === 452 && snap(466,edges) === 472 && snap(395,edges) === 395,'Wrong edge');
    return '461 → 452, 466 → 472, 395 unchanged';
  }},
  { name: 'The export keeps the inner rectangle', async run() {
    const source = await swatch('linear-gradient(90deg,red 50%,blue 50%)');
    const output = crop(source,[36,4,60,28]);
    const pixel = output.getContext('2d').getImageData(0,0,1,1).data;
    check(output.width===24 && output.height===24 && pixel[2]===255 && !pixel[0],'Wrong crop');
    return '24 × 24 blue square';
  }}
]);
