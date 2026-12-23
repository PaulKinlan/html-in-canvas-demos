// Plays /escape-room/ with real touch and mouse input in headless Chromium and
// prints what each step did, with a screenshot of each step if a folder is given.
// Taps go where the picture of a control is drawn, worked out from the page's own
// hit matrix, so a pass means the browser's hit testing agreed with the picture.
//
//   node tools/escape-room/play.mjs [url] [screenshot folder]
//   default url: http://localhost:8001/escape-room/ (serve public/ there first)
//   DEBUG=1 also prints the page scroll position after each step (it should never change).
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(`${execSync('npm root -g').toString().trim()}/playwright`); }
const url = process.argv[2] || 'http://localhost:8001/escape-room/';
const shots = process.argv[3] || '';

const browser = await playwright.chromium.launch();
const context = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__room && !window.__room.plain);
// Put the room at the top of the screen, as a person would scroll to it.
await page.evaluate(() => scrollTo(0, document.getElementById('room-stage').getBoundingClientRect().top + scrollY - 8));
await page.waitForTimeout(1500);

const results = [];
let n = 0;
const log = async (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}` + (process.env.DEBUG ? ` [scrollY ${await page.evaluate(() => scrollY)}]` : ''));
  if (shots) await (await page.$('#room-stage')).screenshot({ path: `${shots}/${String(++n).padStart(2, '0')}.png` });
};
const settle = () => page.evaluate(async () => {
  const r = window.__room, t0 = performance.now();
  await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
  while (performance.now() - t0 < 5000) {
    const d = Math.hypot(...r.cam.eye.map((v, i) => v - r.cam.goalEye[i])) + Math.hypot(...r.cam.look.map((v, i) => v - r.cam.goalLook[i]));
    if (d < 0.004) break;
    await new Promise((f) => setTimeout(f, 50));
  }
  await new Promise((f) => setTimeout(f, 400));
});

// Page coordinates of a point inside a control, through the room's hit matrix.
const where = (station, selector, fx = 0.5, fy = 0.5) => page.evaluate(({ station, selector, fx, fy }) => {
  const wrapper = document.getElementById(station);
  const el = selector ? wrapper.querySelector(selector) : wrapper;
  let x = el.offsetWidth * fx, y = el.offsetHeight * fy, n = el;
  while (n && n !== wrapper) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  const p = window.__room.project(station, x, y);
  if (!p) return null;
  const r = document.getElementById('room-canvas').getBoundingClientRect();
  return { x: r.left + p.x, y: r.top + p.y };
}, { station, selector, fx, fy });
const hitName = (pt) => page.evaluate(({ x, y }) => {
  const el = document.elementFromPoint(x, y);
  return el ? (el.id || el.dataset.key || el.tagName.toLowerCase()) : 'nothing';
}, pt);
const tap = async (station, selector, fx, fy) => {
  const pt = await where(station, selector, fx, fy);
  if (!pt) return { pt, hit: 'off screen' };
  const hit = await hitName(pt);
  await page.touchscreen.tap(pt.x, pt.y);
  return { pt, hit };
};
const near = () => page.evaluate(() => window.__room.cam.near);
const state = () => page.evaluate(() => window.__room.game.done());
const button = (id) => page.tap(`#${id}`);

// 1. The door before anything is done.
let t = await tap('st-door');
await settle();
await log('Tap the door from across the room walks up to it', (await near()) === 'door', `hit ${t.hit}`);
t = await tap('st-door', '#door');
await settle();
const afterDoor = await page.evaluate(() => ({ near: window.__room.cam.near, open: document.getElementById('drawer').open, focus: document.activeElement?.id, msg: document.getElementById('stage-msg').textContent }));
await log('Pressing the door with nothing done walks to the desk drawer and opens it', afterDoor.near === 'desk' && afterDoor.open, `hit ${t.hit}; ${JSON.stringify(afterDoor)}`);

// 2. The torch.
t = await tap('st-desk', '#torch');
await page.waitForTimeout(300);
await settle();
await log('Tap the torch checkbox in the open drawer', (await state()).torch, `hit ${t.hit}`);

// 3. The clock and the safe.
await button('step-back'); await settle();
await button('turn-left'); await settle();
await log('Turn left from the desk to the east wall', Math.abs((await page.evaluate(() => window.__room.cam.yaw)) - Math.PI / 2) < 0.05);
t = await tap('st-safe');
await settle();
await log('Tap the safe from across the room', (await near()) === 'safe', `hit ${t.hit}`);
const a = await where('st-safe', '#dial', 0.03, 0.5), b = await where('st-safe', '#dial', 0.97, 0.5);
const target = 40 / 59;
const thumbX = a.x, endX = a.x + (b.x - a.x) * target, endY = a.y + (b.y - a.y) * target;
const cdp = await context.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
await touch('touchStart', thumbX, a.y);
for (let i = 1; i <= 12; i++) await touch('touchMove', thumbX + (endX - thumbX) * i / 12, a.y + (endY - a.y) * i / 12);
await touch('touchEnd');
await page.waitForTimeout(200);
let dial = await page.evaluate(() => Number(document.getElementById('dial').value));
if (dial !== 40) {
  // Nudge with taps along the track if the drag landed a step off.
  for (let i = 0; i < 6 && dial !== 40; i++) {
    const fx = 0.03 + 0.94 * (40 / 59) + (40 - dial) * 0.94 / 59 * 0.5 * i / 6;
    const p = await where('st-safe', '#dial', fx, 0.5);
    await page.touchscreen.tap(p.x, p.y);
    dial = await page.evaluate(() => Number(document.getElementById('dial').value));
  }
}
await settle();
await page.waitForTimeout(1200);
await settle();
await log('Drag the range input in the room to 40 by touch', dial === 40 && (await state()).safe, `value ${dial}`);
const ink = await page.evaluate(() => getComputedStyle(document.querySelector('#st-safe-inside .ink')).display);
await log('The safe is open and the card shows UV ink', ink !== 'none', `ink display ${ink}`);

// 4. The keypad.
await button('step-back'); await settle();
await button('turn-left'); await settle();
t = await tap('st-keypad');
await settle();
await log('Tap the keypad from across the room', (await near()) === 'keypad', `hit ${t.hit}`);
const hits = [];
for (const k of '4719') { const r = await tap('st-keypad', `button[data-key="${k}"]`); hits.push(r.hit); await page.waitForTimeout(120); }
const code = await page.evaluate(() => document.getElementById('code').value);
await log('Tap 4 7 1 9 on the keypad', code === '4719' && (await state()).code, `hits ${hits.join(',')}, code ${code}`);

// 5. The note: swipe right on the floor to turn left towards it.
await button('step-back'); await settle();
{
  const r = await page.evaluate(() => { const b = document.getElementById('room-canvas').getBoundingClientRect(); return { x: b.left + b.width * 0.3, y: b.top + b.height * 0.9 }; });
  await touch('touchStart', r.x, r.y);
  for (let i = 1; i <= 10; i++) await touch('touchMove', r.x + 14 * i, r.y + i);
  await touch('touchEnd');
  await settle();
  const yaw = await page.evaluate(() => window.__room.cam.yaw);
  await log('Swipe right on the floor to turn left', yaw < 0.2, `yaw ${yaw.toFixed(2)}`);
  // An upward drag tilts the view and must not scroll the page.
  const before = await page.evaluate(() => [scrollY, window.__room.cam.pitch]);
  await touch('touchStart', r.x, r.y - 200);
  for (let i = 1; i <= 8; i++) await touch('touchMove', r.x, r.y - 200 + 12 * i);
  await touch('touchEnd');
  await settle();
  const after = await page.evaluate(() => [scrollY, window.__room.cam.pitch]);
  await log('Drag down in the room to look up, without scrolling the page', after[0] === before[0] && after[1] > before[1], `scrollY ${before[0]} -> ${after[0]}, pitch ${before[1].toFixed(2)} -> ${after[1].toFixed(2)}`);
  await page.evaluate(() => { window.__room.cam.pitch = -0.2; window.__room.go(null); });
  await settle();
}
t = await tap('st-note');
await settle();
const line = await tap('st-note', null, 0.5, 0.78);
await page.waitForTimeout(200);
await page.keyboard.type('Paul');
await page.waitForTimeout(300);
const signed = await page.evaluate(() => document.querySelector('sign-note').value);
await log('Tap the note and type a name into its contenteditable line', signed === 'Paul', `walk-up hit ${t.hit}, line hit ${line.hit}, value "${signed}"`);

// 6. Out: swipe until the door is on screen, then walk up to it.
await button('step-back'); await settle();
for (let i = 0; i < 4; i++) {
  const pt = await where('st-door'), box = await page.evaluate(() => document.getElementById('room-canvas').getBoundingClientRect().toJSON());
  if (pt && pt.x > box.left + 20 && pt.x < box.right - 20) break;
  const dir = !pt || pt.x > box.left + box.width / 2 ? -1 : 1, y = box.top + box.height * 0.9, x0 = box.left + box.width / 2;
  await touch('touchStart', x0, y);
  for (let k = 1; k <= 8; k++) await touch('touchMove', x0 + dir * 12 * k, y);
  await touch('touchEnd');
  await settle();
}
t = await tap('st-door'); await settle();
t = await tap('st-door', '#door');
await page.waitForTimeout(3500);
await log('Press the door', (await state()).door, `hit ${t.hit}; ${await page.textContent('#room-status')}`);

console.log(`\n${results.filter((r) => r.ok).length} of ${results.length} steps passed; page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
console.log(await page.evaluate(() => navigator.userAgent));
await browser.close();
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
