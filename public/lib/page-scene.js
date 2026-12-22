// page-scene.js: the parts that a page with one live element and a GPU simulation always needs. It
// makes the ElementGL stage and a SimGL on its context, uploads the element only when a paint event
// names it, runs the frame loop only while the canvas is on screen, rebuilds after a lost context,
// puts the plain element back when there's no WebGL, and sends one speed report from the visitor's device.
//
//   pageScene(canvas, element, {
//     setup({ sim, W, H, w, h }) { return { ...programs and targets... }; },   // also after a resize
//     frame({ sim, kit, page, now, dt, changed, W, H }) { ... return true to ask for another frame },
//     onPlain(note) {}, status, name: 'snowfall',
//   });
// W and H are CSS pixels, w and h are canvas pixels, `page` is the element's texture.
import { ElementGL, supported } from '/lib/element-gl.js';
import { SimGL } from '/lib/sim-gl.js';
import { geometryUnit } from '/lib/surface.js';
export { supported };

const EMPTY = `#version 300 es
precision mediump float; uniform sampler2D uTex; in vec2 vUv; out vec4 outColor;
void main() { outColor = texture(uTex, vUv); }`;

export function pageScene(canvas, element, { setup, frame, onPlain = () => {}, status, name, geometry }) {
  let stage = null, sim = null, kit = null, key = '', page = null, visible = false, queued = 0, last = 0;
  let frames = 0, script = 0, active = 0, steps = 0, slowest = 0, reported = false, failed = false, pace = 0, rested = 0, fence = null;
  const say = (text) => { if (status) status.textContent = text; };
  const plain = (note) => {
    failed = true;
    const div = Object.assign(document.createElement('div'), { className: canvas.className + ' plain-fallback' });
    canvas.replaceWith(div); div.append(element);
    say(note); onPlain(note);
  };
  const api = {
    get stage() { return stage; }, get kit() { return kit; }, get frames() { return frames; },
    // A device that takes more than 70 ms a frame gets a rest between frames, so the page round the
    // canvas still scrolls and answers a press.
    wake() {
      if (!visible || queued || !stage || failed) return;
      const paint = () => requestAnimationFrame(() => {
        // Wait until the GPU has finished the last frame. Without this a slow GPU builds up a queue.
        const gl = stage.gl;
        if (fence && !stage.lost && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - last < 3000) { setTimeout(paint, 6); return; }
        if (fence) { gl.deleteSync(fence); fence = null; }
        queued = 0; canvas.requestPaint();
      });
      queued = 1;
      if (pace > 0.07) setTimeout(paint, Math.min(400, pace * 1500)); else paint();
    },
    /** Put the element's hit box where a matrix (in CSS pixels of the canvas) draws it. */
    place(matrix = new DOMMatrix()) {
      if (!stage || failed) return;
      const unit = geometryUnit(canvas, element, element.offsetWidth);
      canvas.updateElementGeometry(element, { canvasTransform: new DOMMatrix().scale(unit, unit).multiply(matrix) });
      element.toggleAttribute('data-hit');
    },
  };
  if (!supported) { plain('This browser has no HTML-in-canvas API for WebGL, so this is the plain HTML.'); return api; }
  try {
    stage = new ElementGL(canvas, {
      fragment: EMPTY,
      onLost: () => { say('The WebGL context was lost. Waiting for the browser to give it back.'); sim = kit = page = fence = null; key = ''; },
      onRestored: () => { say(''); },
    });
  } catch (e) { plain(`WebGL 2 didn't start (${e.message}). This is the plain HTML.`); return api; }

  canvas.addEventListener('paint', (e) => {
    if (failed || stage.lost) return;
    const now = performance.now(), dt = last ? Math.min(0.6, (now - last) / 1000) : 0;
    if (last) pace += (Math.max(0, dt - rested) - pace) * 0.2;
    rested = pace > 0.07 ? Math.min(0.4, pace * 1.5) : 0;
    last = now;
    try {
      const changed = !page || !e.changedElements || e.changedElements.includes(element);
      if (changed) page = stage.upload(element);
      stage.begin();
      const W = canvas.clientWidth, H = canvas.clientHeight, w = canvas.width, h = canvas.height;
      if (!W || !page) return;
      if (key !== `${w}x${h}`) {
        key = `${w}x${h}`;
        kit?.free?.();
        sim ??= new SimGL(stage.gl);
        if (!sim.float) throw new Error("this GPU can't render to a float texture");
        kit = setup({ sim, W, H, w, h });
        api.place(geometry?.({ W, H }));
      }
      const more = frame({ sim, kit, page, now, dt, changed, W, H, w, h });
      frames++; script += performance.now() - now;
      // Speed is measured between frames that follow each other, so time spent at rest doesn't count.
      if (dt) { steps++; active += dt; slowest = Math.max(slowest, dt); }
      if (more) { if (!fence) fence = stage.gl.fenceSync(stage.gl.SYNC_GPU_COMMANDS_COMPLETE, 0); stage.gl.flush(); api.wake(); } else last = 0;
      if (!reported && active > 2.5) {
        reported = true;
        const fps = steps / active;
        window.__gfx?.report?.(`${name}-perf`, `${fps.toFixed(0)} paints a second, ${(script / frames).toFixed(1)} ms of script each`, { w, h, fps, ms: script / frames, slowest: slowest * 1000 });
      }
    } catch (err) {
      plain(`The effect didn't start (${err.message}). This is the plain HTML.`);
      window.__gfx?.report?.(`${name}-error`, String(err.message), {});
    }
  });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; if (visible) canvas.requestPaint(); }, { rootMargin: '60px' }).observe(canvas);
  new ResizeObserver(() => { if (!failed) canvas.requestPaint(); }).observe(canvas);
  return api;
}
