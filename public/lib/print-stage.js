import { banner, nextPaint, runTests, supported, testStage } from '/shared/support.js';

export const $ = id => document.getElementById(id);
export const scene = $('scene');
export function note(message) {
  if ($('note').textContent !== message) $('note').textContent = message;
}
export function check(condition, reason) {
  if (!condition) throw new Error(reason);
}

// #region copy
// Keep reads off the drawable context. The caller owns the returned pixels.
const buffer = document.createElement('canvas');
buffer.width = 800;
buffer.height = 480;
const scratch = buffer.getContext('2d', { willReadFrequently: true });

export function print(ctx, el, x = 0, y = 0) {
  const w = el.offsetWidth, h = el.offsetHeight;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawElementImage(el, x, y, w, h);
  scratch.clearRect(0, 0, w, h);
  scratch.drawImage(ctx.canvas, x, y, w, h, 0, 0, w, h);
  return scratch.getImageData(0, 0, w, h);
}
// #endregion

// Exercise the browser's HTML renderer on a separate, tiny surface.
export async function swatch(colour) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 32;
  canvas.setAttribute('content', 'drawable');
  canvas.setAttribute('layoutsubtree', '');
  const block = document.createElement('div');
  block.setAttribute('drawable', '');
  block.style.cssText = 'width:64px;height:32px;background:' + colour;
  canvas.append(block);
  testStage().append(canvas);
  const ctx = canvas.getContext('2d');
  await nextPaint(canvas);
  const image = print(ctx, block);
  check(image.data[3] === 255, 'The test surface was transparent');
  return image;
}

export function drag(slider, end) {
  function move(e) {
    const rect = scene.getBoundingClientRect();
    slider.value = 100 * (e.clientX - rect.left) / rect.width;
    slider.dispatchEvent(new Event('input'));
  }
  scene.onpointerdown = e => {
    if (e.target.closest('button') || !e.isPrimary) return;
    scene.setPointerCapture(e.pointerId);
    move(e);
  };
  scene.onpointermove = e => { if (scene.hasPointerCapture(e.pointerId)) move(e); };
  scene.onpointerup = () => end?.();
}

function plain(message) {
  $('support').hidden = false;
  banner();
  if (message) {
    $('support').className = 'bad';
    $('support').textContent = message;
  }
  scene.parentNode.classList.add('plain');
  for (const element of [...scene.children]) {
    for (const control of element.querySelectorAll('button')) control.disabled = true;
    const box = document.createElement('div');
    box.className = 'original';
    scene.before(box);
    box.append(element);
    new ResizeObserver(() => {
      const scale = Math.min(1, box.clientWidth / element.offsetWidth);
      element.style.transform = 'scale(' + scale + ')';
      box.style.height = element.offsetHeight * scale + 'px';
    }).observe(box);
  }
}

export function start(init, tests) {
  if (!supported) return plain();
  const ctx = scene.getContext('2d');
  scene.addEventListener('contextlost', () => plain('Drawing stopped. Here is the original HTML.'), { once: true });
  // The navigation script briefly hides main. Chromium 156 can capture empty
  // pixels until that ancestor is visible.
  const root = document.documentElement;
  function ready() {
    if (root.classList.contains('page-loading')) return;
    observer.disconnect();
    init(ctx);
    scene.requestPaint();
  }
  const observer = new MutationObserver(ready);
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  ready();
  runTests($('tests'), tests);
}
