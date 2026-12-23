// Live checks for /html-character/. Each makes its own small 2D drawable canvas on the
// test stage, except the last two, which only read the visible scene.
import * as THREE from 'three';
import { testStage } from '/shared/support.js';
import { replySanitizer, modelState } from '/html-character/talk.js';

const frames = (n = 2) => new Promise((r) => { const step = () => (--n <= 0 ? r() : requestAnimationFrame(step)); requestAnimationFrame(step); });
const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };

/** A 2D drawable canvas that draws one child at its own size on every paint. */
function fixture(w = 320, h = 200) {
  const cv = document.createElement('canvas');
  cv.setAttribute('content', 'drawable');
  cv.setAttribute('layoutsubtree', '');
  cv.width = w; cv.height = h;
  cv.style.cssText = `display:block;width:${w}px;height:${h}px`;
  const el = document.createElement('div');
  el.setAttribute('drawable', '');
  el.style.cssText = `width:${w - 20}px;font:14px system-ui;background:#fdf6e3;color:#222;padding:6px;box-sizing:border-box`;
  cv.append(el);
  testStage().append(cv);
  const ctx = cv.getContext('2d');
  const log = [];
  cv.addEventListener('paint', (e) => {
    log.push([...(e.changedElements ?? [])]);
    ctx.reset();
    ctx.drawElementImage(el, 0, 0, el.offsetWidth, el.offsetHeight);
  });
  return { cv, el, log };
}

export function checks(scene) {
  return [
    {
      name: 'streamAppendHTML() with the default sanitizer keeps a <select> and a <button>',
      expect: 'fail',
      why: 'Streams a reply with a shop form into a drawable element using the default (safe) settings.',
      run: async () => {
        const { el } = fixture();
        const w = el.streamAppendHTML().getWriter();
        await w.write('<p>Here:</p><form><select><option>A</option></select><button>Buy</button></form>');
        await w.close();
        const kept = ['select', 'button', 'form'].filter((t) => el.querySelector(t));
        return need(kept.length === 3, `kept: ${kept.join(', ') || 'none of them'}; the element now holds ${JSON.stringify(el.innerHTML)}`);
      },
    },
    {
      name: 'With the page’s Sanitizer, the controls stay and the handlers and scripts go',
      why: 'The same reply through replySanitizer(), plus an onclick, an onerror and a script.',
      run: async () => {
        const { el } = fixture();
        window.__pwned = 0;
        el.addEventListener('submit', (e) => e.preventDefault()); // the click below must not navigate
        const w = el.streamAppendHTML({ sanitizer: replySanitizer() }).getWriter();
        await w.write('<form><select name="i"><option>A</option></select><button type="button" onclick="window.__pwned=1">Buy</button>');
        await w.write('<img src="x" onerror="window.__pwned=2"><script>window.__pwned=3<\/script></form>');
        await w.close();
        await frames(2);
        const btn = el.querySelector('button');
        btn?.click();
        return need(el.querySelector('select') && btn && !btn.hasAttribute('onclick') && !el.querySelector('script') && window.__pwned === 0,
          `select ${!!el.querySelector('select')}, button ${!!btn}, onclick kept ${btn?.hasAttribute('onclick')}, script kept ${!!el.querySelector('script')}, payloads run ${window.__pwned}`);
      },
    },
    {
      name: 'Each streamed chunk raises a paint event that names the element',
      why: 'Writes five chunks a frame apart and counts paint events whose changedElements include the bubble.',
      run: async () => {
        const { el, log } = fixture();
        await frames(3);
        const before = log.length;
        const w = el.streamAppendHTML().getWriter();
        const chunks = ['<p>Eve', 'ning! I', "'m <b>Mo", 'ss</b>, I keep', ' the lanterns lit.</p>'];
        let named = 0;
        for (const c of chunks) {
          const n = log.length;
          await w.write(c);
          await frames(2);
          if (log.slice(n).some((list) => list.includes(el))) named++;
        }
        await w.close();
        return need(named === chunks.length, `${named} of ${chunks.length} chunks raised a paint naming the element (${log.length - before} paint events in all)`);
      },
    },
    {
      name: 'A <select> in a half-streamed reply can be hit and changed, and keeps the choice when the reply ends',
      why: 'Streams a form up to its second option, hit tests the select where it is drawn, changes it, then finishes the stream.',
      run: async () => {
        const { cv, el } = fixture();
        const w = el.streamAppendHTML({ sanitizer: replySanitizer() }).getWriter();
        await w.write('<p>Have a look:</p><form><select name="item"><option value="a">Lantern</option><option value="b">Cand');
        await frames(3);
        const sel = el.querySelector('select');
        if (!sel) throw new Error('no select after the first chunk');
        const r = sel.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const options = sel.options.length;
        sel.value = 'b';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await w.write('le</option><option value="c">Chestnuts</option></select><button>Buy</button></form>');
        await w.close();
        await frames(2);
        return need(hit === sel && sel.value === 'b' && sel.options.length === 3 && cv.contains(sel),
          `hit ${hit === sel ? 'the select' : hit?.localName}, options mid-stream ${options}, after ${sel.options.length}, value ${sel.value}`);
      },
    },
    {
      name: 'Moving a handed-over form with moveBefore() keeps its value and focus',
      why: 'Focuses a select set to its second option inside the bubble fixture, then moves it into a second drawable element.',
      run: async () => {
        const { cv, el } = fixture(320, 220);
        el.innerHTML = '<form><select><option>A</option><option>B</option></select></form>';
        const card = document.createElement('section');
        card.setAttribute('drawable', '');
        card.style.cssText = 'width:200px;min-height:60px;background:#fff';
        cv.append(card);
        const sel = el.querySelector('select');
        sel.selectedIndex = 1;
        sel.focus({ preventScroll: true });
        const form = el.querySelector('form');
        const how = 'moveBefore' in Element.prototype ? 'moveBefore' : 'append';
        if (how === 'moveBefore') card.moveBefore(form, null); else card.append(form);
        const focused = document.activeElement === sel;
        sel.blur();
        return need(card.contains(sel) && sel.selectedIndex === 1 && focused,
          `${how}: index ${sel.selectedIndex}, focus kept ${focused}`);
      },
    },
    {
      name: 'Every reply button and the text field in the 3D bubble are hit where they are drawn',
      why: 'In a hidden copy of the page, projects the centre of each control in the bubble to the screen, puts the pointer there as a press would (so anything in front gets its say), and asks elementFromPoint what is there.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const mesh = scene.bubbleMesh, camera = scene.camera;
        if (!mesh) throw new Error('the 3D scene is not running in this browser');
        for (let i = 0; i < 40 && !scene.bubble.querySelector('button[data-say]'); i++) await frames(3);
        const controls = [...scene.bubble.querySelectorAll('button[data-say], input[name="line"]')];
        if (!controls.length) throw new Error('no reply button streamed yet');
        await frames(3);
        const r = scene.canvas.getBoundingClientRect();
        const results = [];
        for (const el of controls) {
          let x = 0, y = 0;
          for (let n = el; n && n !== scene.bubble; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
          const u = (x + el.offsetWidth / 2) / scene.bubble.offsetWidth, v = (y + el.offsetHeight / 2) / scene.bubble.offsetHeight;
          const p = new THREE.Vector3(u - 0.5, 0.5 - v, 0).applyMatrix4(mesh.matrixWorld).project(camera);
          const cx = r.left + (p.x * 0.5 + 0.5) * r.width, cy = r.top + (0.5 - p.y * 0.5) * r.height;
          scene.surfaces.pointer = { x: cx, y: cy, type: 'touch' };
          scene.surfaces.update();
          el.toggleAttribute('data-probe');
          const hit = document.elementFromPoint(cx, cy);
          results.push({ name: el.textContent.trim() || el.name, ok: el === hit || el.contains(hit), got: hit?.localName });
        }
        scene.surfaces.pointer = null;
        const bad = results.filter((x) => !x.ok);
        return need(!bad.length, `${results.length - bad.length} of ${results.length} hit${bad.length ? `; missed: ${bad.map((b) => `"${b.name}" got <${b.got}>`).join(', ')}` : ''}`);
      },
    },
    {
      name: 'The browser’s built-in language model is ready to answer',
      why: 'LanguageModel.availability(). Without it, Moss answers from the written dialogue.',
      run: async () => {
        const s = await modelState();
        return need(s === 'available', `LanguageModel: ${s}`);
      },
    },
  ];
}
