// check-kit.js: small helpers for live checks that run on their own 2D fixture, away from the demo.
import { testStage } from '/shared/support.js';
import { fixtureCanvas } from '/lib/stage-2d.js';

export const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
export const frame = () => new Promise((r) => requestAnimationFrame(r));

/** A fixture canvas with one drawable element in it, drawn once at 0, 0. */
export async function drawn(html, width = 320, height = 200, draw) {
  const f = fixtureCanvas(testStage(), html, width, height);
  f.el = f.cv.querySelector('[drawable]');
  f.redraw = () => new Promise((r) => {
    f.cv.addEventListener('paint', () => { f.ctx.reset(); (draw ?? (() => f.ctx.drawElementImage(f.el, 0, 0, f.el.offsetWidth, f.el.offsetHeight)))(f); r(); }, { once: true });
    f.cv.requestPaint();
  });
  await frame(); await frame();
  await f.redraw(); await frame();
  return f;
}

/** The fixture's pixels, read from a copy in ordinary memory. */
export function pixels(f) {
  const copy = document.createElement('canvas');
  copy.width = f.cv.width; copy.height = f.cv.height;
  const g = copy.getContext('2d', { willReadFrequently: true });
  g.drawImage(f.cv, 0, 0);
  return g.getImageData(0, 0, copy.width, copy.height);
}

/** The elements named by the next paint event that follows `change()`, or null when none comes. */
export function namedBy(f, change, wait = 900) {
  return new Promise((r) => {
    const on = (e) => { if (!e.changedElements?.length) return; f.cv.removeEventListener('paint', on); r([...e.changedElements]); };
    f.cv.addEventListener('paint', on);
    setTimeout(() => { f.cv.removeEventListener('paint', on); r(null); }, wait);
    change();
  });
}
