import { ElementGL, supported } from '/lib/element-gl.js';
import { geometryUnit } from '/lib/surface.js';
import { runTests, testStage, nextPaint } from '/shared/support.js';

export const $ = id => document.getElementById(id);
export const scene = $('scene');
export function note(text) { $('note').textContent = text; }

const header = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 outColor;
`;

// Chromium 156 has the upload but lacks the texture size query. These canvases
// have no borders, padding or CSS transforms, so the backing ratio is enough.
function makeStage(canvas, options) {
  canvas.getElementImageDefaultSize ??= element => {
    const box = canvas.getBoundingClientRect();
    return {
      width: element.offsetWidth * canvas.width / box.width,
      height: element.offsetHeight * canvas.height / box.height
    };
  };
  return new ElementGL(canvas, options);
}

// #region draw
function draw(stage, art, set) {
  const canvas = stage.canvas;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h || !stage.begin()) return;
  stage.quad(art, ElementGL.rect(canvas, 0, 0, w, h), set);
  const unit = geometryUnit(canvas, art, art.offsetWidth);
  const matrix = new DOMMatrix().scale(unit * w / art.offsetWidth, unit * h / art.offsetHeight);
  canvas.updateElementGeometry(art, { canvasTransform: matrix });
}
// #endregion

// Draw two states of an isolated striped HTML fixture. Only this user-initiated
// check reads pixels, and the fixture never receives the page's input handlers.
async function compare(fragment, states) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('content', 'drawable');
  canvas.setAttribute('layoutsubtree', '');
  canvas.style.cssText = 'width:195px;height:120px';
  const art = document.createElement('div');
  art.setAttribute('drawable', '');
  art.style.cssText = 'width:195px;height:120px;background:repeating-linear-gradient(35deg,#eee 0 9px,#222 9px 20px)';
  canvas.append(art);
  testStage().append(canvas);
  const stage = makeStage(canvas, { fragment });
  try {
    await nextPaint(canvas);
    stage.upload(art);
    function pixels(set) {
      draw(stage, art, set);
      const gl = stage.gl;
      const data = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      if (!data[3]) throw new Error('Blank fixture');
      return data;
    }
    const a = pixels(states[0]), b = pixels(states[1]), restored = pixels(states[0]);
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) > 8) count++;
      for (let c = 0; c < 4; c++) {
        if (a[i+c] !== restored[i+c]) throw new Error('Restored pixels differ');
      }
    }
    if (count < a.length / 400) throw new Error('Too few pixels changed');
    return count + ' pixels changed and returned';
  } finally {
    stage.dispose();
  }
}

export function mount({ shader, connect, states, test }) {
  const art = $('art');
  let stage;
  const fragment = header + shader;
  function plain(message) {
    $('support').hidden = false;
    $('support').className = 'bad';
    $('support').textContent = message;
    scene.parentNode.classList.add('flat');
    for (const control of document.querySelectorAll('[data-shader-only]')) control.hidden = true;
    $('tests').closest('table').replaceWith('These checks need HTML-in-canvas and WebGL 2.');
    const box = document.createElement('div');
    box.className = 'original';
    scene.before(box);
    box.append(art);
    new ResizeObserver(() => {
      const scale = box.clientWidth / art.offsetWidth;
      art.style.transform = 'scale(' + scale + ')';
      box.style.height = art.offsetHeight * scale + 'px';
    }).observe(box);
  }
  const set = connect(() => {
    if (stage?.has(art)) draw(stage, art, set);
  });
  if (!supported || !scene.updateElementGeometry) {
    return plain('This browser needs HTML-in-canvas with WebGL 2 for the shader. Showing the original HTML.');
  }
  try {
    stage = makeStage(scene, {
      fragment,
      onLost() {
        $('support').hidden = false;
        $('support').textContent = 'The graphics context was lost. Waiting for the browser to restore it.';
      },
      onRestored() { $('support').hidden = true; }
    });
  } catch (error) {
    plain('WebGL could not start. ' + error.message);
    return;
  }
  scene.onpaint = () => {
    if (stage.lost) return;
    stage.upload(art);
    draw(stage, art, set);
  };
  new ResizeObserver(() => scene.requestPaint()).observe(scene);
  // Navigation temporarily hides the page, which can make an early texture empty.
  const root = document.documentElement;
  if (root.classList.contains('page-loading')) {
    const observer = new MutationObserver(() => {
      if (root.classList.contains('page-loading')) return;
      observer.disconnect();
      scene.requestPaint();
    });
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  }
  scene.requestPaint();
  runTests($('tests'), [
    { name: 'Restoring the shader settings restores the pixels', run: () => compare(fragment, states), timeout: 10000 },
    test
  ]);
}
