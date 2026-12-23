// Live checks for /after-filter/. They render the scene into a target and read it back, so
// they wait for a tap and run in a hidden copy of the page.
import { isBench } from '/shared/support.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const $ = (id) => document.getElementById(id);
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const F = async () => {
  const f = window.__filter;
  if (!f?.surfaces) throw new Error('the 3D scene is not running in this browser');
  if (isBench) f.canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
  f.state.frozen = true;
  f.state.t = 2.0; // the same warp every run
  f.state.filter = true;
  f.state.strength = 1;
  await f.frames(3);
  return f;
};
const measure = (f, rect, mode) => f.compare(f.shoot(rect, mode).buf, f.shoot(rect, mode, 0).buf);

export function checks() {
  return [
    {
      name: 'HUD text drawn before the filter stays as it was',
      why: 'Renders the HUD under the filter and without it, and counts the pixels of the quest text within 24 levels on every channel.',
      apart: true,
      expect: 'fail',
      timeout: 15000,
      run: async () => {
        const f = await F();
        const c = measure(f, f.hudRect($('quest-text')), 'before');
        return need(c.same > 0.95, `${pct(c.same)} of pixels match, mean difference ${c.mean.toFixed(1)} levels`);
      },
    },
    {
      name: 'HUD text drawn after the filter stays as it was',
      why: 'The same count with the HUD on the layer drawn after the filter.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const f = await F();
        const c = measure(f, f.hudRect($('quest-text')), 'after');
        return need(c.same > 0.99, `${pct(c.same)} of pixels match, mean difference ${c.mean.toFixed(1)} levels`);
      },
    },
    {
      name: 'A sign in the world drawn after the filter keeps its text and stays behind the lamp post',
      why: 'Counts matching pixels in the dish names on the sign after the filter, then reads where the lamp post crosses the sign with the post shown and hidden.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const f = await F();
        // The dish names: the post crosses the prices, which the filter changes because the post is filtered.
        let same = 0, n = 0;
        for (const span of $('sign-menu').querySelectorAll('li > span:first-child')) {
          const r = f.signRect(span, 0.05), m = measure(f, r, 'after'), k = Math.round(r.w) * Math.round(r.h);
          same += m.same * k; n += k;
        }
        const c = { same: same / n };
        // Where the post crosses the sign: project the pole at the sign's height.
        const THREE = await import('three');
        const p = new THREE.Vector3(-0.1, 1.2, -0.75).project(f.camera);
        const r = f.canvas.getBoundingClientRect();
        const spot = { x: (p.x * 0.5 + 0.5) * r.width - 1, y: (0.5 - p.y * 0.5) * r.height - 1, w: 2, h: 2 };
        const withPost = f.shoot(spot, 'after').buf;
        f.post.visible = false;
        const without = f.shoot(spot, 'after').buf;
        f.post.visible = true;
        const d = f.compare(withPost, without, 40);
        return need(c.same > 0.99 && d.same < 0.5, `dish names ${pct(c.same)} match; at the post the picture changes by ${d.mean.toFixed(0)} levels when the post is hidden, so the post is in front`);
      },
    },
    {
      name: 'Before the filter, a drawn button moves away from its hit box',
      why: 'Works out how far the filter\'s warp moves the picture at the centre of the Map button, then asks what is under the point where the button now appears.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const f = await F();
        f.setMode('before');
        await f.frames(2);
        const b = document.querySelector('#hud button[data-say]');
        const rect = f.hudRect(b, 0), cr = f.canvas.getBoundingClientRect();
        const cx = cr.left + rect.x + rect.w / 2, cy = cr.top + rect.y + rect.h / 2;
        // The output pixel p shows the scene at p + warp(p): find p by a few fixed-point steps.
        let px = cx, py = cy;
        for (let i = 0; i < 8; i++) { const w = f.warpAt(px, py); px = cx - w.x; py = cy - w.y; }
        const moved = Math.hypot(px - cx, py - cy);
        b.toggleAttribute('data-probe');
        const hitAtCentre = document.elementFromPoint(cx, cy);
        return need(moved > 2, `drawn ${moved.toFixed(1)} CSS px from where its hit box is; the hit box centre still reaches ${hitAtCentre === b ? 'the button' : `<${hitAtCentre?.localName}>`}`);
      },
    },
    {
      name: 'The button on the sign takes a press in both modes',
      why: 'Projects the centre of "Order soup" to the screen, puts the pointer there as a press does (so anything in front of the sign gets its say), and asks what is under it, before and after the filter.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const f = await F();
        const b = document.querySelector('#sign button');
        const out = [];
        for (const mode of ['before', 'after']) {
          f.setMode(mode);
          await f.frames(2);
          const r = f.signRect(b, 0.5), cr = f.canvas.getBoundingClientRect();
          const x = cr.left + r.x, y = cr.top + r.y;
          f.surfaces.pointer = { x, y, type: 'touch' };
          f.surfaces.update();
          b.toggleAttribute('data-probe');
          const hit = document.elementFromPoint(x, y);
          out.push({ mode, ok: hit === b || b.contains(hit), got: hit?.localName });
        }
        f.surfaces.pointer = null;
        f.setMode('before');
        return need(out.every((o) => o.ok), out.map((o) => `${o.mode}: ${o.ok ? 'the button' : `<${o.got}>`}`).join(', '));
      },
    },
    {
      name: 'The browser can read the HUD text back with TextDetector',
      why: 'Shape Detection\'s TextDetector would let the page check readability by reading the words. It is behind a flag in Chrome.',
      expect: 'fail',
      run: async () => {
        if (!('TextDetector' in globalThis)) throw new Error('TextDetector is missing');
        const d = new TextDetector();
        const c = document.createElement('canvas');
        c.width = 200; c.height = 40;
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, 200, 40); g.fillStyle = '#000'; g.font = '20px sans-serif'; g.fillText('Find the well', 8, 28);
        const found = await d.detect(c);
        return need(found.length > 0, `${found.length} text blocks: ${found.map((x) => x.rawValue).join(', ')}`);
      },
    },
  ];
}
