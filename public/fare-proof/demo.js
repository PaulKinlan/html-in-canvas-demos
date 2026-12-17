import { $, scene, start, note, drag, print, check, swatch } from '/lib/print-stage.js';

// #region effect
function compare(old, now) {
  const proof = new ImageData(now.data.slice(), now.width, now.height);
  const a = old.data, b = now.data;
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const delta = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i+1] - b[i+1]), Math.abs(a[i+2] - b[i+2]));
    if (delta <= 16) continue;
    changed++;
    proof.data.set(b[i] < a[i] ? [0, 96, 233] : [245, 49, 114], i);
  }
  return { proof, changed };
}
// #endregion

function init(ctx) {
  const train = $('train'), place = $('place'), split = $('split'), diff = $('diff');
  let original, current, result;
  function update() {
    $('time').textContent = train.value;
    $('seat').textContent = place.value;
    $('fare').textContent = '£' + ([42, 56, 79][train.selectedIndex] + [0, 4, 22][place.selectedIndex]);
    const pitch = 11 + train.selectedIndex * 2 + place.selectedIndex * 5;
    $('bars').style.background = 'repeating-linear-gradient(90deg,#192923 0 3px,transparent 3px 6px,#192923 6px 8px,transparent 8px ' + pitch + 'px)';
    scene.requestPaint();
  }
  function draw() {
    if (!current) return;
    const ink = diff.getAttribute('aria-pressed') === 'true';
    const x = Math.round(split.value * 7.16);
    ctx.clearRect(0, 0, 800, 480);
    ctx.putImageData(ink ? result.proof : current, 42, 43);
    if (!ink) {
      ctx.putImageData(original, 42, 43, 0, 0, x, 394);
      ctx.fillStyle = '#ee593a';
      ctx.fillRect(x + 40, 25, 4, 430);
      ctx.beginPath();
      ctx.arc(x + 42, 438, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    note(ink ? result.changed.toLocaleString('en-GB') + ' changed pixels' : 'Original on left · Latest on right');
  }
  let primed = false;
  const initial = train.selectedIndex;
  train.selectedIndex = 0;
  update();
  scene.onpaint = () => {
    current = print(ctx, $('print'));
    // The first draw establishes geometry. At fractional CSS sizes the next
    // raster can differ even when no text changed. Pin that second print.
    if (!primed) {
      primed = true;
      ctx.clearRect(0, 0, 800, 480);
      ctx.putImageData(current, 42, 43);
      scene.requestPaint();
      return;
    }
    if (!original) {
      original = current;
      train.selectedIndex = initial;
      update();
    }
    result = compare(original, current);
    draw();
  };
  train.onchange = place.onchange = update;
  $('pin').onclick = () => {
    original = current;
    result = compare(original, current);
    diff.setAttribute('aria-pressed', 'true');
    draw();
  };
  diff.onclick = () => {
    diff.setAttribute('aria-pressed', diff.getAttribute('aria-pressed') !== 'true');
    draw();
  };
  split.oninput = () => { diff.setAttribute('aria-pressed', 'false'); draw(); };
  drag(split);
}

start(init, [
  { name: 'An unchanged print leaves no marks', async run() {
    const page = await swatch('ivory');
    check(compare(page, page).changed === 0, 'Unexpected changes');
    return '0 changed pixels';
  }},
  { name: 'Added and removed ink get opposite colours', async run() {
    const paper = await swatch('white'), ink = await swatch('black');
    const add = compare(paper, ink), remove = compare(ink, paper);
    check(add.changed === 2048 && remove.changed === 2048, 'Wrong area');
    check(add.proof.data[2] === 233 && remove.proof.data[0] === 245, 'Wrong colour');
    return '2,048 pixels each way';
  }}
]);
