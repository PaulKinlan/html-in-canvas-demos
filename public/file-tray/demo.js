import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('desk'), form = $('form'), input = $('files'), cards = $('cards'), count = $('count');
const said = $('said'), sent = $('sent'), undo = $('undo'), status = $('status');
const PAD = 12;
let pieces = [];                  // halves of torn cards, falling
let removed = [];                 // files taken out, newest last, for "Put back"
let last = 0;

// #region files
// Five pictures and a text file to start with, so there is something to remove before you pick your own.
function svgPhoto(sky, ground, sun) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160"><defs><linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs><rect width="240" height="160" fill="url(#s)"/><circle cx="${sun[0]}" cy="${sun[1]}" r="18" fill="${sun[2]}"/><path d="M0 120 L50 80 L95 112 L150 60 L240 118 V160 H0Z" fill="${ground[0]}"/><path d="M0 138 Q60 118 120 136 T240 132 V160 H0Z" fill="${ground[1]}"/></svg>`;
}
const START = [
  new File([svgPhoto(['#f6a15b', '#fbd9a1'], ['#7b4a6b', '#3d2a45'], [170, 70, '#fff1c2'])], 'sunset-skye.svg', { type: 'image/svg+xml' }),
  new File([svgPhoto(['#8ec9f0', '#dff1fb'], ['#5c8a4f', '#2f5a3a'], [60, 40, '#ffffff'])], 'hill-walk.svg', { type: 'image/svg+xml' }),
  new File([svgPhoto(['#22264b', '#4a3f7a'], ['#2a2440', '#120f20'], [190, 36, '#f4f1d0'])], 'night-camp.svg', { type: 'image/svg+xml' }),
  new File(['Packing list\n- tent\n- stove\n- map\n'], 'packing-list.txt', { type: 'text/plain' }),
  new File([svgPhoto(['#c8e6e2', '#f3fbf9'], ['#d9c9a3', '#b8a67d'], [40, 50, '#fffbe0'])], 'beach-hut.svg', { type: 'image/svg+xml' }),
  new File([svgPhoto(['#bcc7d6', '#e8edf3'], ['#8494a8', '#5b6a7d'], [200, 44, '#ffffff'])], 'rain-cloud.svg', { type: 'image/svg+xml' }),
];
const size = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const urls = new Map();
const urlOf = (f) => { if (!urls.has(f)) urls.set(f, URL.createObjectURL(f)); return urls.get(f); };

// The one way to change what a file input holds from script: build a DataTransfer and assign its files.
function setFiles(list) {
  const dt = new DataTransfer();
  for (const f of list) dt.items.add(f);
  input.files = dt.files;
  render();
}
// #endregion files

// #region cards
// One card for each file in the input, rebuilt from input.files every time, so the tray can't disagree with it.
function render() {
  const files = [...input.files];
  const before = new Map([...cards.children].map((li) => [li.dataset.key, li.getBoundingClientRect()]));
  cards.replaceChildren(...files.slice(0, 6).map((f, i) => {
    const li = document.createElement('li');
    li.className = 'card'; li.dataset.key = `${f.name}:${f.size}:${f.lastModified}`; li.dataset.index = i;
    li.style.setProperty('--tilt', `${[-2.5, 1.5, -1, 2, -1.5, 1][i % 6]}deg`);
    const pic = f.type.startsWith('image/') ? `<img src="${urlOf(f)}" alt="" width="240" height="160">` : `<span class="ext">${(f.name.split('.').pop() || 'file').toUpperCase()}</span>`;
    li.innerHTML = `${pic}<b></b><small>${size(f.size)}</small><button type="button" class="remove" aria-label="">×</button>`;
    li.querySelector('b').textContent = f.name;
    li.querySelector('.remove').setAttribute('aria-label', `Remove ${f.name}`);
    return li;
  }));
  if (files.length > 6) {
    const more = document.createElement('li');
    more.className = 'card more'; more.textContent = `+${files.length - 6} more`;
    cards.append(more);
  }
  // Cards that stayed slide from where they were to where they are now (a FLIP with a CSS transition).
  if (!reducedMotion()) for (const li of cards.children) {
    const was = before.get(li.dataset.key);
    if (!was) continue;
    const now = li.getBoundingClientRect(), dx = was.left - now.left, dy = was.top - now.top;
    if (!dx && !dy) continue;
    li.style.transition = 'none'; li.style.translate = `${dx}px ${dy}px`;
    requestAnimationFrame(() => { li.style.transition = ''; li.style.translate = '0 0'; });
  }
  const n = input.files.length, total = files.reduce((t, f) => t + f.size, 0);
  count.value = n ? `${n} file${n > 1 ? 's' : ''}, ${size(total)}` : 'No files';
  input.setCustomValidity('');
  form.classList.toggle('empty', !n);
  undo.hidden = !removed.length;
  if (removed.length) undo.textContent = `Put back ${removed.at(-1).name}`;
  stage.request();
}
// #endregion cards

// #region tear
// Copy the card's pixels out of the canvas before it goes, then let two torn halves fall.
function tear(li) {
  const k = desk.width / desk.clientWidth, fr = form.getBoundingClientRect(), r = li.getBoundingClientRect();
  const x = PAD + (r.left - fr.left), y = PAD + (r.top - fr.top), w = r.width, h = r.height;
  const copy = document.createElement('canvas');
  copy.width = Math.round(w * k); copy.height = Math.round(h * k);
  copy.getContext('2d').drawImage(desk, Math.round(x * k), Math.round(y * k), copy.width, copy.height, 0, 0, copy.width, copy.height);
  // A jagged line down the middle, the same for both halves so they fit.
  const zig = []; for (let i = 0; i <= 10; i++) zig.push([w / 2 + (i % 2 ? 6 : -6) + (Math.random() - 0.5) * 6, h * i / 10]);
  for (const side of [-1, 1]) pieces.push({ copy, x, y, w, h, zig, side, vx: side * (40 + Math.random() * 40), vy: -120 - Math.random() * 60, spin: side * (1.5 + Math.random()), a: 0, t: 0 });
}
function drawPiece(ctx, p) {
  ctx.save();
  ctx.globalAlpha = clamp(1.4 - p.t);
  ctx.translate(p.x + p.w / 2, p.y + p.h / 2); ctx.rotate(p.a); ctx.translate(-p.w / 2, -p.h / 2);
  ctx.beginPath();
  if (p.side < 0) { ctx.moveTo(0, 0); for (const [zx, zy] of p.zig) ctx.lineTo(zx, zy); ctx.lineTo(0, p.h); }
  else { ctx.moveTo(p.w, 0); for (const [zx, zy] of p.zig) ctx.lineTo(zx, zy); ctx.lineTo(p.w, p.h); }
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.drawImage(p.copy, 0, 0, p.w, p.h);
  ctx.restore();
}
// #endregion tear

// #region paint
const stage = mount(desk, (ctx, w, h, now) => {
  const gap = last ? now - last : 0, dt = gap > 100 ? 1 / 60 : gap / 1000; last = now;
  // A cork board under the form.
  ctx.fillStyle = '#b98d5a'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(80,50,20,0.12)';
  for (let i = 0; i < 260; i++) { const x = (i * 97.3) % w, y = (i * 53.7 + (i % 7) * 31) % h; ctx.fillRect(x, y, 2, 2); }
  put(ctx, form, PAD, PAD, form.offsetWidth, form.offsetHeight);
  for (const p of pieces) {
    p.t += dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
    drawPiece(ctx, p);
  }
  pieces = pieces.filter((p) => p.y < h + 40 && p.t < 1.4);
  return pieces.length > 0;
});
// #endregion paint

// #region events
cards.addEventListener('click', (e) => {
  const b = e.target.closest('.remove');
  if (!b) return;
  const li = b.closest('.card'), files = [...input.files], i = +li.dataset.index, f = files[i];
  if (!reducedMotion()) tear(li);
  removed.push(f);
  setFiles(files.filter((_, j) => j !== i));
  said.textContent = `Removed ${f.name}. ${input.files.length} left in the input.`;
  // Keep the keyboard on the tray: the next card's remove button, or the add button when it's empty.
  (cards.querySelectorAll('.remove')[Math.min(i, input.files.length - 1)] ?? $('add')).focus({ preventScroll: true });
});
undo.addEventListener('click', () => {
  const f = removed.pop();
  if (!f) return;
  setFiles([...input.files, f]);
  said.textContent = `Put back ${f.name}.`;
});
// Picking files adds them to what is there, rather than replacing it, which is what the input does by itself.
let held = [...START];
input.addEventListener('click', () => { held = [...input.files]; });
input.addEventListener('change', () => {
  const picked = [...input.files];
  setFiles([...held, ...picked]);
  said.textContent = `Added ${picked.length} file${picked.length === 1 ? '' : 's'}.`;
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = new FormData(form), list = data.getAll('photos').filter((f) => f.size);
  sent.textContent = `The form would send ${list.length} file${list.length === 1 ? '' : 's'}: ${list.map((f) => f.name).join(', ')}. Nothing was sent.`;
});
form.addEventListener('invalid', () => { said.textContent = `The form won't send: ${input.validationMessage}`; }, true);
// #endregion events

setFiles(START);
if (stage.plain) status.textContent = 'Without the API the tray is a plain form. Removing and putting back files still changes the input.';
window.__tray = { get pieces() { return pieces; }, input, setFiles };

// ---------------------------------------------------------------- live checks, on their own inputs and fixtures
const need = (ok, text) => { if (!ok) throw new Error(text); return text; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const sayEl = (el) => el ? `<${el.localName}${el.id ? '#' + el.id : ''}>` : 'nothing';
const fresh = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.required = true; testStage().append(i); return i; };
const three = () => { const dt = new DataTransfer(); for (const n of ['a.txt', 'b.txt', 'c.txt']) dt.items.add(new File([n], n)); return dt.files; };
const tests = [
  { name: 'A file input takes a new FileList from a DataTransfer', expect: 'pass', why: 'Put three files in, then assign a FileList without the middle one',
    run: async () => {
      const i = fresh(); i.files = three();
      const dt = new DataTransfer(); dt.items.add(i.files[0]); dt.items.add(i.files[2]); i.files = dt.files;
      return need(i.files.length === 2 && i.files[1].name === 'c.txt', `files is now ${[...i.files].map((f) => f.name).join(', ')}.`);
    } },
  { name: 'Assigning files fires no change or input event', expect: 'pass', why: 'Listen for change and input, then assign files from script',
    run: async () => {
      const i = fresh(); let ev = [];
      i.addEventListener('change', () => ev.push('change')); i.addEventListener('input', () => ev.push('input'));
      i.files = three(); await frame();
      return need(!ev.length, `Events after the assignment: ${ev.join(', ') || 'none'}. A page that rebuilds files has to update its own view.`);
    } },
  { name: 'Taking out the last file makes a required input invalid', expect: 'pass', why: 'Assign an empty FileList to a required multiple file input and read validity',
    run: async () => {
      const i = fresh(); i.files = three(); const ok = i.checkValidity();
      i.files = new DataTransfer().files;
      return need(ok && i.validity.valueMissing, `With three files valid: ${ok}. With none, valueMissing: ${i.validity.valueMissing} ("${i.validationMessage}").`);
    } },
  { name: 'FormData sends the files the input holds after the change', expect: 'pass', why: 'Build a form around the input, take out one file, and read FormData',
    run: async () => {
      const f = document.createElement('form'), i = fresh(); i.name = 'p'; f.append(i); testStage().append(f);
      i.files = three(); const dt = new DataTransfer(); dt.items.add(i.files[1]); i.files = dt.files;
      const got = new FormData(f).getAll('p').map((x) => x.name);
      return need(got.length === 1 && got[0] === 'b.txt', `FormData holds ${got.join(', ')}.`);
    } },
  { name: 'A label for the file input, drawn in a canvas, takes the press where it is drawn', expect: 'pass', why: 'Draw a label at an offset and hit test it there',
    run: async () => {
      const fx = fixtureCanvas(testStage(), '<label id="fl" drawable style="display:block;width:120px;height:40px;background:#fc0">Add files</label>', 220, 120);
      const lab = fx.cv.querySelector('#fl');
      await frame(); await frame();
      await new Promise((res) => { fx.cv.addEventListener('paint', () => { fx.ctx.reset(); fx.ctx.drawElementImage(lab, 60, 50, 120, 40); res(); }, { once: true }); fx.cv.requestPaint(); });
      await frame(); lab.toggleAttribute('data-x');
      const r = fx.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 100, r.top + 70);
      return need(hit === lab, `elementFromPoint() at the drawn label returned ${sayEl(hit)}.`);
    } },
];
runTests($('tests'), supported ? tests : tests.slice(0, 4));
