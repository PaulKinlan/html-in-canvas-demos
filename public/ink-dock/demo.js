import { $, scene, start, note, drag, print, check, swatch } from '/lib/print-stage.js';

const posters = [
  ['Orbit', 'SOUND IN SPACE', '19:30'],
  ['Pulse', 'NIGHT SESSIONS', '22:00'],
  ['Pitch', 'OPEN REHEARSAL', '15:15']
];
const saved = new Set();
let index = 0;

// #region effect
const linear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
function choose(r, g, b) {
  const light = .2126 * linear[r] + .7152 * linear[g] + .0722 * linear[b];
  return (light + .05) / .05 > 1.05 / (light + .05) ? 0 : 255;
}

function overlay(poster, mask, left, top, adaptive) {
  const output = new ImageData(poster.data.slice(), poster.width, poster.height);
  const pixels = output.data;
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      const alpha = mask.data[(y * mask.width + x) * 4 + 3] / 255;
      if (!alpha) continue;
      const i = ((y + top) * poster.width + x + left) * 4;
      const ink = adaptive ? choose(pixels[i], pixels[i+1], pixels[i+2]) : 255;
      for (let c = i; c < i + 3; c++) pixels[c] += (ink - pixels[c]) * alpha;
    }
  }
  return output;
}
// #endregion

function init(ctx) {
  const poster = $('poster'), save = $('save'), mode = $('adaptive');
  let art, mask;
  function draw() {
    if (!mask) return;
    // Wrap rows horizontally so the edges meet when the slider reaches its ends.
    const pan = Math.round(($('pan').value - 50) * 8 + 800) % 800;
    const view = new ImageData(800, 480);
    for (let j = 0; j < art.data.length; j += 3200) {
      const cut = j + 4 * pan;
      view.data.set(art.data.subarray(cut, j + 3200), j);
      view.data.set(art.data.subarray(j, cut), j + 3200 - 4 * pan);
    }
    const adaptive = mode.getAttribute('aria-pressed') === 'true';
    ctx.putImageData(overlay(view, mask, 154, 225, adaptive), 0, 0);
    note(posters[index][0] + ' · ' + saved.size + ' saved · ' + (adaptive ? 'Auto ink' : 'White ink'));
  }
  scene.onpaint = () => {
    art = print(ctx, poster);
    mask = print(ctx, $('dock'), 154, 225);
    draw();
  };
  function update() {
    const [title, caption, time] = posters[index];
    poster.dataset.i = index;
    $('name').textContent = title;
    $('issue').textContent = '0' + (index + 1) + ' / 03';
    $('caption').textContent = caption + '  ✦  ' + time;
    save.setAttribute('aria-pressed', saved.has(index));
    save.textContent = saved.has(index) ? '♥ Saved' : '♡ Save';
    scene.requestPaint();
  }
  save.onclick = () => {
    if (saved.has(index)) saved.delete(index);
    else saved.add(index);
    update();
  };
  $('next').onclick = () => { index = (index + 1) % posters.length; update(); };
  mode.onclick = () => {
    mode.setAttribute('aria-pressed', mode.getAttribute('aria-pressed') !== 'true');
    draw();
  };
  $('pan').oninput = draw;
  drag($('pan'));
}

start(init, [
  { name: 'Solid ink clears 4.5 to 1 on every grey', async run() {
    let min = Infinity;
    for (let i = 0; i < 256; i++) {
      min = Math.min(min, choose(i,i,i) ? 1.05 / (linear[i]+.05) : (linear[i]+.05) / .05);
    }
    check(min >= 4.5, 'Low contrast');
    return 'Minimum ' + min.toFixed(2) + ' to 1';
  }},
  { name: 'The same mask reverses over light and dark HTML', async run() {
    const light = await swatch('white'), dark = await swatch('black');
    const a = overlay(light, light, 0, 0, true), b = overlay(dark, light, 0, 0, true);
    check(a.data[0] === 0 && b.data[0] === 255, 'Ink did not reverse');
    return 'Black on white, white on black';
  }}
]);
