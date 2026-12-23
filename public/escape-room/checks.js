// checks.js: the live checks for /escape-room/. Most run on copies of the room's
// form on the test stage. The two that need the camera and focus run in the
// hidden copy of the page (apart: true), so the visible room is never touched.
import { testStage } from '/shared/support.js';
import { wirePuzzle, MESSAGES, CODE_ANSWER, DIAL_ANSWER } from './puzzle.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

// A copy of the room's form, with no canvas, wired to the same rules.
function copyRoom() {
  const form = document.createElement('form');
  form.id = 'room-copy';
  for (const el of document.querySelectorAll('#room-form [data-station]')) form.append(el.cloneNode(true));
  testStage().append(form);
  const game = wirePuzzle(form);
  return { form, game, $: (s) => form.querySelector(s) };
}

// Where an element inside a station sits in the station's own CSS pixels.
function offsetIn(el, wrapper) {
  let x = el.offsetWidth / 2, y = el.offsetHeight / 2, n = el;
  while (n && n !== wrapper) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return n === wrapper ? { x, y } : null;
}

async function settle(room) {
  const t0 = performance.now();
  await frames(3);
  while (performance.now() - t0 < 4000) {
    const d = Math.hypot(...room.cam.eye.map((v, i) => v - room.cam.goalEye[i]));
    if (d < 0.003) break;
    await wait(50);
  }
  await frames(3);
}

export function roomChecks() {
  return [
    {
      name: 'Controls inside a drawable canvas belong to the form round the canvas',
      why: 'The room is one form. Its controls are children of a <canvas content="drawable">, and the canvas is inside the <form>.',
      async run() {
        const form = document.createElement('form');
        form.innerHTML = `<canvas content="drawable" layoutsubtree width="200" height="100"><div drawable><input name="a" required><sign-note name="b" required label="x"></sign-note></div></canvas>`;
        testStage().append(form);
        await customElements.whenDefined('sign-note');
        const input = form.querySelector('input'), note = form.querySelector('sign-note');
        if (input.form !== form) throw new Error('input.form is not the form');
        if (note.form !== form) throw new Error('the custom element has no form');
        const names = [...form.elements].map((e) => e.name || e.getAttribute('name'));
        if (!names.includes('a') || !names.includes('b')) throw new Error(`form.elements has ${names.join(', ')}`);
        if (form.checkValidity()) throw new Error('an empty required field still left the form valid');
        return `form.elements = [${names.join(', ')}], checkValidity() false while they are empty`;
      },
    },
    {
      name: "The browser's first invalid control is the next puzzle, all the way to the door",
      why: 'Solves a copy of the room with no pointer and no canvas, using only form operations, and asks the form for its first invalid control before each step.',
      async run() {
        const { form, game, $ } = copyRoom();
        await customElements.whenDefined('sign-note');
        const order = [];
        const next = () => game.next()?.id || game.next()?.getAttribute('name') || 'none';
        order.push(next());
        $('#drawer').open = true; $('#torch').checked = true; $('#torch').dispatchEvent(new Event('change', { bubbles: true }));
        order.push(next());
        $('#dial').value = String(DIAL_ANSWER); $('#dial').dispatchEvent(new Event('input', { bubbles: true }));
        order.push(next());
        for (const k of CODE_ANSWER) $(`button[data-key="${k}"]`).click();
        order.push(next());
        $('sign-note').value = 'A. Tester';
        order.push(next());
        let escaped = false;
        form.addEventListener('submit', () => (escaped = true));
        form.requestSubmit($('#door'));
        const want = ['torch', 'dial', 'code', 'signature', 'none'];
        if (order.join() !== want.join()) throw new Error(`order was ${order.join(' → ')}`);
        if (!escaped || !game.escaped) throw new Error('the submit did not happen');
        const data = new FormData(form);
        return `${order.join(' → ')}, then submit. FormData: ${[...data].map(([k, v]) => `${k}=${v}`).join(', ')}`;
      },
    },
    {
      name: 'A wrong code and a wrong dial keep the form invalid with their own messages',
      why: 'setCustomValidity() on the code field and the range input is what keeps the door shut.',
      async run() {
        const { $ } = copyRoom();
        for (const k of '1234') $(`button[data-key="${k}"]`).click();
        const code = $('#code'), dial = $('#dial');
        dial.value = '12'; dial.dispatchEvent(new Event('input', { bubbles: true }));
        if (code.validationMessage !== MESSAGES.codeWrong) throw new Error(`code: "${code.validationMessage}"`);
        if (dial.validationMessage !== MESSAGES.dial) throw new Error(`dial: "${dial.validationMessage}"`);
        if (!code.validity.customError || !dial.validity.customError) throw new Error('customError is false');
        return `code "${code.validationMessage}", dial "${dial.validationMessage}"`;
      },
    },
    {
      name: '<sign-note> reports valueMissing through ElementInternals, and its contenteditable text is submitted',
      why: 'contenteditable is not a form control. The note is a form-associated custom element that copies its text into the form.',
      async run() {
        const { form, $ } = copyRoom();
        await customElements.whenDefined('sign-note');
        const note = $('sign-note');
        if (!note.validity.valueMissing) throw new Error('an empty note is not valueMissing');
        const emptyMessage = note.validationMessage;
        const line = note.shadowRoot.querySelector('[role="textbox"]');
        line.textContent = 'Paul';
        line.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'Paul' }));
        if (!note.validity.valid) throw new Error('a signed note is still invalid');
        const v = new FormData(form).get('signature');
        if (v !== 'Paul') throw new Error(`FormData signature = ${v}`);
        return `empty: valueMissing, "${emptyMessage}"; signed: FormData signature=${v}; contentEditable="${line.contentEditable}"`;
      },
    },
    {
      name: 'Moving the stations out of the canvas and back keeps their state',
      why: 'The "Plain form" button moves the same elements out of the canvas, with moveBefore() where the browser has it.',
      async run() {
        const host = document.createElement('div');
        host.innerHTML = `<form><canvas content="drawable" layoutsubtree width="200" height="100"><div drawable class="st"><sign-note name="s" label="x"></sign-note><details><summary>d</summary>x</details></div></canvas><div class="out"></div></form>`;
        testStage().append(host);
        await customElements.whenDefined('sign-note');
        const st = host.querySelector('.st'), out = host.querySelector('.out'), canvas = host.querySelector('canvas');
        st.querySelector('sign-note').value = 'kept';
        st.querySelector('details').open = true;
        const how = out.moveBefore ? 'moveBefore()' : 'append()';
        if (out.moveBefore) out.moveBefore(st, null); else out.append(st);
        if (canvas.moveBefore) canvas.moveBefore(st, null); else canvas.append(st);
        await frames(2);
        const note = st.querySelector('sign-note');
        if (note.value !== 'kept') throw new Error(`note value after the move: "${note.value}"`);
        if (!st.querySelector('details').open) throw new Error('the details closed');
        if (note.form !== host.querySelector('form')) throw new Error('the note lost its form');
        return `out and back with ${how}: note text, open <details> and form owner kept`;
      },
    },
    {
      name: 'Pressing the door with the drawer shut opens the drawer and focuses the torch',
      why: "In the hidden copy of the page: requestSubmit() on the untouched room. The torch is inside a closed <details>, which the browser can't focus. The room opens the drawer inside the invalid event.",
      apart: true,
      timeout: 8000,
      async run() {
        const room = window.__room;
        if (!room) throw new Error('the room did not start');
        const form = document.getElementById('room-form'), torch = document.getElementById('torch');
        let invalid = [];
        const on = (e) => invalid.push(e.target.id || e.target.getAttribute('name'));
        form.addEventListener('invalid', on, true);
        form.requestSubmit(document.getElementById('door'));
        form.removeEventListener('invalid', on, true);
        await frames(2);
        const focused = document.activeElement;
        const open = document.getElementById('drawer').open;
        const where = room.cam.near;
        const detail = `invalid fired on [${invalid.join(', ')}]; drawer open: ${open}; focus: ${focused?.id || focused?.tagName}; camera at: ${where}`;
        if (focused !== torch) throw new Error(detail);
        return detail;
      },
    },
    {
      name: 'The browser opens a closed <details> to reach an invalid control inside it',
      why: 'A bare form with a required checkbox in a closed <details> and no script of mine. Chromium logs "An invalid form control is not focusable" and does nothing, which is why the room opens the drawer itself.',
      expect: 'fail',
      apart: true,
      async run() {
        const f = document.createElement('form');
        f.innerHTML = '<details><summary>Drawer</summary><input type="checkbox" required></details>';
        testStage().append(f);
        let submitted = false;
        f.addEventListener('submit', (e) => { e.preventDefault(); submitted = true; });
        f.requestSubmit();
        await wait(50);
        const open = f.querySelector('details').open, focused = document.activeElement === f.querySelector('input');
        // The hidden copy runs the other checks next; leave its page as it was.
        document.getElementById('test-stage')?.remove();
        const detail = `details open: ${open}, checkbox focused: ${focused}, submitted: ${submitted}`;
        if (!open || !focused) throw new Error(detail);
        return detail;
      },
    },
    {
      name: 'A tap on the picture of a key reaches that key, and from across the room reaches the keypad',
      why: 'In the hidden copy: walks the camera to the keypad, projects the centre of the "5" key through the hit matrix and asks elementFromPoint() what is there. Then steps back and asks again.',
      apart: true,
      timeout: 12000,
      async run() {
        const room = window.__room;
        if (!room || room.plain) throw new Error('the 3D room is not running here');
        const canvas = document.getElementById('room-canvas'), wrapper = document.getElementById('st-keypad');
        const key = wrapper.querySelector('button[data-key="5"]');
        const at = offsetIn(key, wrapper);
        if (!at) throw new Error('could not measure the key inside its station');
        const hitAt = async () => {
          await settle(room);
          const p = room.project('st-keypad', at.x, at.y);
          if (!p) return { el: null, p };
          const r = canvas.getBoundingClientRect();
          return { el: document.elementFromPoint(r.left + p.x, r.top + p.y), p };
        };
        room.go('keypad');
        const nearHit = await hitAt();
        room.go(null);
        const farHit = await hitAt();
        const name = (h) => (h.el ? (h.el.dataset.key ? `key ${h.el.dataset.key}` : h.el.id || h.el.tagName) : 'nothing');
        const detail = `near: ${name(nearHit)} at ${nearHit.p ? `${nearHit.p.x.toFixed(0)},${nearHit.p.y.toFixed(0)}` : '-'}; across the room: ${name(farHit)} at ${farHit.p ? `${farHit.p.x.toFixed(0)},${farHit.p.y.toFixed(0)}` : '-'}`;
        if (nearHit.el !== key) throw new Error(detail);
        if (farHit.el !== wrapper) throw new Error(detail);
        return detail;
      },
    },
  ];
}
