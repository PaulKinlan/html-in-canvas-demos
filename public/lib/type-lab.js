import { banner, supported, runTests, testStage, nextPaint } from '/shared/support.js';

export const $ = selector => document.querySelector(selector);
const canvas = $('.lab canvas'), label = $('#label'), word = $('#word');
export const amount = () => $('#amount').valueAsNumber;
export const status = text => { $('#status').textContent = text; };
export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// #region mask
function makeCopy() {
  const copy = document.createElement('canvas');
  copy.width = 800;
  copy.height = 400;
  return copy;
}
const preview = makeCopy();
const fixtureCopy = makeCopy();

function sample(ctx, size) {
  const canvas = ctx.canvas;
  const copy = canvas === $('.lab canvas') ? preview : fixtureCopy;
  const ink = copy.getContext('2d', { willReadFrequently: true });
  const label = canvas.firstElementChild;
  ctx.reset();
  ctx.drawElementImage(label, 0, 0, label.offsetWidth, label.offsetHeight);
  ink.clearRect(0, 0, 800, 400);
  ink.drawImage(canvas, 0, 0);
  const pixels = ink.getImageData(0, 0, 800, 400).data;
  const w = Math.floor(800 / size), h = Math.floor(400 / size);
  const cells = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let alpha = 0;
      for (let dy = 0; dy < size; dy++) {
        let i = ((y * size + dy) * 800 + x * size) * 4 + 3;
        for (let dx = 0; dx < size; dx++, i += 4) alpha += pixels[i];
      }
      cells[y * w + x] = Number(alpha >= 127.5 * size * size);
    }
  }
  return { w, h, size, cells, copy };
}
// #endregion

export function start(effect) {
  const support = $('#support');
  function fallback(message) {
    support.hidden = false;
    support.className = 'bad';
    support.textContent = message;
    canvas.style.display = 'none';
    $('.lab').prepend(label);
    label.style.cssText = 'width:100%;height:180px;font-size:12cqw';
    $('.controls').style.display = 'none';
  }
  if (!supported) {
    fallback('');
    banner();
    return;
  }
  const ctx = canvas.getContext('2d');
  canvas.addEventListener('contextlost', () => fallback('The canvas lost its drawing context. Here is the original label.'));
  let grid, key;
  const redraw = () => effect.draw(ctx, grid);
  function update() {
    const face = $('#face').value;
    label.style.fontFamily = face === 'italic' ? 'serif' : face;
    label.style.fontStyle = face === 'italic' ? 'italic' : 'normal';
    const b = label.firstElementChild;
    b.textContent = word.value;
    b.style.fontSize = '200px';
    b.style.fontSize = Math.min(200, 200 * 700 / Math.max(1, b.offsetWidth)) + 'px';
    nextPaint(canvas).then(paint);
  }
  function paint() {
    const size = effect.size();
    const next = JSON.stringify([word.value, $('#face').value, size]);
    if (key === next) return;
    grid = sample(ctx, size);
    key = next;
    effect.change(grid, redraw);
    redraw();
  }
  word.oninput = $('#face').onchange = update;
  $('#amount').oninput = () => {
    if (!grid || grid.size !== effect.size()) update();
    else redraw();
  };
  $('#action').onclick = () => grid && effect.action(grid, redraw);
  function point(e, first = false) {
    const box = canvas.getBoundingClientRect();
    effect.point((e.clientX - box.left) * 800 / box.width,
      (e.clientY - box.top) * 400 / box.height, grid, redraw, first);
  }
  canvas.onpointerdown = e => {
    if (!grid) return;
    canvas.setPointerCapture(e.pointerId);
    point(e, true);
  };
  canvas.onlostpointercapture = () => effect.release?.();
  canvas.onpointermove = e => {
    if (canvas.hasPointerCapture(e.pointerId)) point(e);
  };
  // nav.js hides the main element until the menu has its final height.
  // Chromium 156 returns transparent ink while an ancestor has opacity zero.
  if (document.documentElement.classList.contains('page-loading')) {
    const observer = new MutationObserver(() => {
      if (document.documentElement.classList.contains('page-loading')) return;
      observer.disconnect();
      update();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  } else update();

  async function fixture(text) {
    const source = canvas.cloneNode(true);
    const target = source.firstElementChild;
    source.style.cssText = 'width:320px;height:160px';
    target.removeAttribute('id');
    Object.assign(target.style, { width: '800px', height: '400px', display: 'grid',
      placeItems: 'center', color: 'white', font: '900 200px/1 system-ui' });
    target.textContent = text;
    testStage().append(source);
    const context = source.getContext('2d');
    await nextPaint(source);
    return sample(context, 8);
  }
  runTests($('#tests'), [
    { name: 'The label leaves ink and clear space', async run() {
      const grid = await fixture('O');
      const count = grid.cells.reduce((a, b) => a + b);
      assert(count > 0 && count < grid.cells.length / 2, 'Unexpected coverage');
      return count + ' filled cells';
    }},
    { name: 'A narrower word changes the mask', async run() {
      const before = (await fixture('WWW')).cells.reduce((a, b) => a + b);
      const after = (await fixture('I')).cells.reduce((a, b) => a + b);
      assert(after > 0 && after < before, 'Expected less ink');
      return before + ' to ' + after;
    }},
    { name: effect.testName, async run() { return effect.test(await fixture('I')); } }
  ]);
}
