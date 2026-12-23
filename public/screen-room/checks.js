// Live checks for /screen-room/. They read pixels back and move the camera, so they wait
// for a tap and run in a hidden copy of the page.
import * as THREE from 'three';
import { isBench } from '/shared/support.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const R = () => {
  if (!window.__room?.renderer) throw new Error('the 3D scene is not running in this browser');
  if (isBench) window.__room.renderer.domElement.scrollIntoView({ block: 'center', behavior: 'instant' });
  return window.__room;
};
const toClient = (world, r) => {
  const p = world.clone().project(r.camera);
  const b = r.renderer.domElement.getBoundingClientRect();
  return { x: b.left + (p.x * 0.5 + 0.5) * b.width, y: b.top + (0.5 - p.y * 0.5) * b.height, ndc: p };
};
/** Mean brightness of a few pixels round a world point, read straight after a render. */
function brightnessAt(r, world) {
  r.render();
  const gl = r.renderer.getContext();
  const p = world.clone().project(r.camera);
  const x = Math.round((p.x * 0.5 + 0.5) * gl.drawingBufferWidth), y = Math.round((p.y * 0.5 + 0.5) * gl.drawingBufferHeight);
  const px = new Uint8Array(4 * 25);
  gl.readPixels(x - 2, y - 2, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let s = 0;
  for (let i = 0; i < 25; i++) s += px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  return s / 75;
}
const page = () => document.getElementById('monitor-page');
const press = async (r, el) => { el.click(); await new Promise((res) => setTimeout(res, 120)); await r.frames(4); };

export function checks() {
  return [
    {
      name: 'The room gets darker when the page on the monitor goes dark',
      why: 'Switches the page between its light and dark modes and reads the desk and the keyboard straight after a render.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        r.state.lean = 0;
        const desk = new THREE.Vector3(-0.15, 0.761, -0.45), wall = new THREE.Vector3(0.12, 0.781, -0.27); // the keyboard
        await press(r, page().querySelector('[data-mode="light"]'));
        const lightDesk = brightnessAt(r, desk), lightKeys = brightnessAt(r, wall);
        await press(r, page().querySelector('[data-mode="dark"]'));
        const darkDesk = brightnessAt(r, desk), darkKeys = brightnessAt(r, wall);
        return need(lightDesk > darkDesk * 1.3 && lightKeys > darkKeys * 1.2,
          `desk ${lightDesk.toFixed(0)} → ${darkDesk.toFixed(0)}, keyboard ${lightKeys.toFixed(0)} → ${darkKeys.toFixed(0)} (mean of RGB, 0 to 255)`);
      },
    },
    {
      name: 'The room light takes the colour of the track playing',
      why: 'Picks the red track, then the blue one, and compares the red and blue in the desk pixels.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        r.state.lean = 0;
        await press(r, page().querySelector('[data-mode="dark"]'));
        const gl = r.renderer.getContext();
        const read = () => {
          r.render();
          const p = new THREE.Vector3(-0.1, 0.761, -0.5).project(r.camera);
          const px = new Uint8Array(4);
          gl.readPixels(Math.round((p.x * 0.5 + 0.5) * gl.drawingBufferWidth), Math.round((p.y * 0.5 + 0.5) * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return px;
        };
        await press(r, page().querySelector('[data-track="ember"]'));
        const red = read();
        await press(r, page().querySelector('[data-track="harbour"]'));
        const blue = read();
        return need(red[0] - red[2] > blue[0] - blue[2] + 6, `ember desk rgb(${red.slice(0, 3)}), harbour desk rgb(${blue.slice(0, 3)})`);
      },
    },
    {
      name: 'A tap on the curved monitor reaches the right button through the curve',
      why: 'Finds where a track button near the right edge, where the curve is strongest, is drawn and asks what is under that point.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        r.state.lean = 0;
        await r.frames(3);
        const btn = page().querySelector('[data-track="violet"]');
        let x = 0, y = 0;
        for (let n = btn; n && n !== page(); n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
        const u = (x + btn.offsetWidth / 2) / page().offsetWidth, v = 1 - (y + btn.offsetHeight / 2) / page().offsetHeight;
        const world = r.curvePoint(u, v).applyMatrix4(r.screen.matrixWorld);
        const pt = toClient(world, r);
        r.surfaces.pointer = { x: pt.x, y: pt.y, type: 'mouse' };
        r.surfaces.update();
        await r.frames(2);
        const hit = document.elementFromPoint(pt.x, pt.y);
        return need(btn.contains(hit), `at ${pt.x.toFixed(0)}, ${pt.y.toFixed(0)} (u ${u.toFixed(2)}): ${btn.contains(hit) ? `the button "${btn.textContent}"` : `<${hit?.localName}> ${hit?.textContent?.slice(0, 20) ?? ''}`}`);
      },
    },
    {
      name: 'The reflection in the window takes no input',
      why: 'Asks what is under the middle of the page’s reflection in the window glass.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        r.state.lean = 0;
        r.state.yaw = 0.45; // turn towards the window
        await r.frames(3);
        const world = new THREE.Vector3().setFromMatrixPosition(r.reflection.matrixWorld);
        const pt = toClient(world, r);
        r.surfaces.pointer = { x: pt.x, y: pt.y, type: 'mouse' };
        r.surfaces.update();
        await r.frames(2);
        const hit = document.elementFromPoint(pt.x, pt.y);
        const inView = Math.abs(pt.ndc.x) < 1 && Math.abs(pt.ndc.y) < 1;
        r.state.yaw = 0;
        return need(inView && !page().contains(hit), `reflection drawn at ${pt.x.toFixed(0)}, ${pt.y.toFixed(0)}${inView ? '' : ' (outside the view)'}: <${hit?.localName}>`);
      },
    },
    {
      name: 'An element uploads into a half-float (RGBA16F) texture',
      expect: 'fail',
      why: 'texElementSubImage2D() of the monitor page into immutable RGBA16F storage the size of its picture, then gl.getError().',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        const gl = r.renderer.getContext();
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const size = r.renderer.domElement.getElementImageDefaultSize(page());
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, Math.ceil(size.width), Math.ceil(size.height));
        gl.getError();
        let err;
        try {
          gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, page());
          err = gl.getError();
        } catch (e) { err = `${e.name}: ${e.message}`; }
        gl.deleteTexture(tex);
        r.renderer.resetState();
        return need(err === 0, `gl.getError() = ${typeof err === 'number' ? `0x${err.toString(16)}` : err}`);
      },
    },
    {
      name: 'A CSS colour brighter than white keeps a value above 1.0 in that texture',
      expect: 'fail',
      why: 'The ON AIR lamp on the page is color(srgb-linear 4 0.5 0.2). Uploads the page into RGBA16F, attaches the texture to a framebuffer and reads the lamp’s middle as floats.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        const gl = r.renderer.getContext();
        if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float is missing, so the texture cannot be read');
        const lamp = document.getElementById('on-air');
        const size = r.renderer.domElement.getElementImageDefaultSize(page());
        const w = Math.ceil(size.width), h = Math.ceil(size.height);
        let lx = 0, ly = 0;
        for (let n = lamp; n && n !== page(); n = n.offsetParent) { lx += n.offsetLeft; ly += n.offsetTop; }
        const k = w / page().offsetWidth;
        const cx = Math.round((lx + lamp.offsetWidth / 2) * k), cy = Math.round((ly + lamp.offsetHeight / 2) * k);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); // row 0 is the top of the page
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
        gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, page());
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const px = new Float32Array(4);
        gl.readPixels(cx, cy, 1, 1, gl.RGBA, gl.FLOAT, px);
        const err = gl.getError();
        gl.deleteFramebuffer(fb);
        gl.deleteTexture(tex);
        r.renderer.resetState();
        const v = [...px].map((n) => n.toFixed(3)).join(', ');
        return need(px[0] > 1.0, `centre of the lamp: (${v}), gl error 0x${err.toString(16)}`);
      },
    },
  ];
}
