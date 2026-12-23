// Fling to hand over. A live card (a form with a running timer) lies on a desk drawn by a canvas. Throw it off
// an edge and it flies out of this tab and into another tab of the same site, which catches it coming in from
// the opposite edge with the same speed, still holding what you typed, the caret and the timer.
import { banner, runTests, testStage } from '/shared/support.js';
import { mount, put, park, supported, clamp, lerp, reducedMotion, fixtureCanvas } from '/lib/stage-2d.js';
banner();

const $ = (id) => document.getElementById(id);
const desk = $('fl-desk'), card = $('fl-card'), log = $('fl-log'), say = $('fl-say');
const me = Math.random().toString(36).slice(2, 8);
$('fl-me').textContent = me;

// #region state
// Everything that makes the card this card: its fields, the caret in the message, the message's scroll, and
// the timer, which is sent as the moment it started so it keeps running across the hand-over.
const F = card.elements;
let started = Date.now(), hasCard = true;
function pack() {
  const m = F.message;
  return { to: F.to.value, message: m.value, fragile: F.fragile.checked, size: F.size.value, caret: [m.selectionStart, m.selectionEnd], scroll: m.scrollTop, started, from: me, hops: +card.dataset.hops || 0 };
}
function unpack(s) {
  F.to.value = s.to; F.message.value = s.message; F.fragile.checked = s.fragile; F.size.value = s.size;
  F.message.setSelectionRange(s.caret[0], s.caret[1]); F.message.scrollTop = s.scroll;
  started = s.started; card.dataset.hops = s.hops + 1;
}
setInterval(() => { if (hasCard) { const t = Math.floor((Date.now() - started) / 1000); $('fl-timer').value = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; stage.request(); } }, 1000);
// #endregion state

// #region transport
// BroadcastChannel reaches every other tab and window of this origin in the same browser. Where it is missing,
// a localStorage write raises a storage event in the others. A hand-over is three messages: "coming" with the
// edge and speed, "claim" from each tab that can take a card, then "take" to the first claimant, with the card.
// The thrower waits 150 ms after a claim from a hidden tab, so a tab you can see wins.
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('fling-card') : null;
const route = bc ? 'BroadcastChannel' : 'localStorage';
$('fl-route').textContent = route;
function send(msg) {
  msg.sender = me; msg.at = performance.timeOrigin + performance.now();
  if (bc) bc.postMessage(msg); else localStorage.setItem('fling-card', JSON.stringify(msg));
  note(`sent ${msg.type}${msg.to ? ' to ' + msg.to : ''}`);
}
function note(t) { log.textContent = `${new Date().toLocaleTimeString('en-GB')} ${t}\n` + log.textContent.split('\n').slice(0, 7).join('\n'); }
const onMessage = (msg) => {
  if (!msg || msg.sender === me || (msg.to && msg.to !== me)) return;
  note(`got ${msg.type} from ${msg.sender} (${Math.round(performance.timeOrigin + performance.now() - msg.at)} ms)`);
  // Claims go at once, saying whether the tab is hidden. A hidden tab's timers can be held back to about once
  // a second on a phone, so the waiting is done by the thrower, which is the tab in view.
  if (msg.type === 'coming' && !hasCard) send({ type: 'claim', to: msg.sender, id: msg.id, hidden: document.hidden });
  if (msg.type === 'claim' && out && out.id === msg.id && !out.taker) {
    const give = (to) => { if (out && !out.taker) { out.taker = to; send({ type: 'take', to, id: out.id, card: out.card, edge: out.edge, along: out.along, v: out.v, spin: out.spin }); } };
    if (!msg.hidden) give(msg.sender);
    else if (!out.waiting) { out.waiting = true; setTimeout(() => give(msg.sender), 150); }
  }
  if (msg.type === 'take' && !hasCard) arrive(msg);
};
if (bc) bc.onmessage = (e) => onMessage(e.data);
else addEventListener('storage', (e) => e.key === 'fling-card' && onMessage(JSON.parse(e.newValue)));
// #endregion transport

// #region physics
// The card's place, turn and speed in canvas pixels. Thrown off an edge, it keeps flying until it's gone, then
// asks the other tabs. If none claims it within 600 ms it comes back in the way it went out.
const P = { x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, held: false, flying: false };
let out = null, grab = null, last = 0;
function home(w, h) { return { x: w / 2, y: h / 2 }; }
function offEdge(w, h) {
  const r = Math.hypot(card.offsetWidth, card.offsetHeight) / 2;
  if (P.x < -r) return 'left'; if (P.x > w + r) return 'right'; if (P.y < -r) return 'top'; if (P.y > h + r) return 'bottom'; return null;
}
const OPP = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
function leave(edge, w, h) {
  hasCard = false; P.flying = false; P.escaping = false; card.inert = true; park(desk, card);
  out = { id: me + Date.now(), edge, along: edge === 'left' || edge === 'right' ? P.y / h : P.x / w, v: [P.vx, P.vy], spin: P.va, card: pack(), taker: null };
  send({ type: 'coming', id: out.id, edge });
  setTimeout(() => {
    if (!out || out.taker) { if (out?.taker) say.value = `Handed over to tab ${out.taker}.`; out = null; return; }
    // No one took it: it comes back in through the edge it left by.
    arrive({ card: out.card, edge: OPP[edge], along: out.along, v: [-out.v[0], -out.v[1]], spin: -out.spin, back: true }); out = null;
  }, 600);
  say.value = 'Thrown. Looking for another tab to catch it…';
}
function arrive(m) {
  const w = desk.clientWidth, h = desk.clientHeight, r = Math.hypot(card.offsetWidth, card.offsetHeight) / 2;
  unpack(m.card); if (m.back) card.dataset.hops = m.card.hops;
  // It comes in through the edge opposite the one it left by, at the same place along it.
  const e = OPP[m.edge];
  P.x = e === 'left' ? -r : e === 'right' ? w + r : m.along * w; P.y = e === 'top' ? -r : e === 'bottom' ? h + r : m.along * h;
  // It slides in fast enough to come to rest in the middle (a slide covers its speed / 0.06), in the direction
  // of the throw's spin. A thrown speed kept as it was would carry it straight out of the other side.
  const dx = w / 2 - P.x, dy = h / 2 - P.y, d = Math.hypot(dx, dy), sp = d * 0.06;
  P.vx = (dx / d) * sp; P.vy = (dy / d) * sp; P.va = m.spin * 0.5; P.a = -m.spin * 4; P.flying = true; P.escaping = false;
  hasCard = true; card.inert = false;
  say.value = m.back ? 'No other tab caught it, so it came back.' : `Caught a card from tab ${m.card.from}, hand-over ${card.dataset.hops}. What was typed came with it.`;
  stage.request();
}
// #endregion physics

// #region paint
const stage = mount(desk, (ctx, w, h, now) => {
  const dt = clamp((now - (last || now)) / 16.7, 0, 3); last = now;
  ctx.fillStyle = '#244a3b'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.setLineDash([8, 8]); ctx.lineWidth = 2; ctx.strokeRect(6, 6, w - 12, h - 12); ctx.setLineDash([]);
  if (!P.x && !P.y) Object.assign(P, home(w, h));
  let busy = false;
  if (hasCard) {
    if (P.flying && !P.held) {
      // Flying: it slows on the felt, and if it's thrown hard enough it leaves.
      P.x += P.vx * dt; P.y += P.vy * dt; P.a += P.va * dt;
      // A throw whose slide would end with the card's middle past an edge keeps its speed until it's gone.
      if (!P.escaping) { const sx = P.x + P.vx / 0.06, sy = P.y + P.vy / 0.06; P.escaping = sx < 0 || sx > w || sy < 0 || sy > h; }
      const f = P.escaping ? 1 : 0.94 ** dt; P.vx *= f; P.vy *= f; P.va *= f;
      const edge = offEdge(w, h);
      if (edge) leave(edge, w, h);
      else if (Math.hypot(P.vx, P.vy) < 0.3 && Math.abs(P.a) > 0.25) P.a = lerp(P.a, Math.sign(P.a) * 0.25, 0.15);
      else if (Math.hypot(P.vx, P.vy) < 0.3) { P.flying = false; const c = card.offsetWidth / 2, d = card.offsetHeight / 2; P.x = clamp(P.x, c * 0.5, w - c * 0.5); P.y = clamp(P.y, d * 0.5, h - d * 0.5); }
      busy = true;
    }
    if (hasCard) {
      const cw = card.offsetWidth, ch = card.offsetHeight, lift = P.held ? 1.04 : 1;
      ctx.save(); ctx.translate(P.x, P.y); ctx.rotate(P.a); ctx.scale(lift, lift);
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = P.held || P.flying ? 26 : 10; ctx.shadowOffsetY = P.held || P.flying ? 14 : 4;
      ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 12); ctx.fill(); ctx.shadowColor = 'transparent';
      put(ctx, card, -cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    }
  }
  if (!hasCard) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(out ? 'The card is on its way…' : 'No card here.', w / 2, h / 2 - 8);
    ctx.font = '13px system-ui, sans-serif'; ctx.fillText(out ? '' : 'Throw one from another tab, or make a new one.', w / 2, h / 2 + 16);
  }
  $('fl-new').hidden = hasCard || !!out;
  return busy || P.held;
});
// #endregion paint

// #region input
// The grip along the top of the card has touch-action: none. Its last few moves give the throw's speed; a
// throw that would carry the card past an edge sends it out.
const pt = (e) => { const r = desk.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
desk.addEventListener('pointerdown', (e) => {
  if (!hasCard || !e.target.closest?.('.fl-grip')) return;
  const p = pt(e); e.preventDefault();
  grab = { id: e.pointerId, dx: P.x - p.x, dy: P.y - p.y, trail: [p] }; P.held = true; P.flying = false; P.escaping = false;
  desk.setPointerCapture(e.pointerId); stage.request();
}, { capture: true });
desk.addEventListener('pointermove', (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  for (const c of e.getCoalescedEvents?.() ?? [e]) grab.trail.push(pt(c));
  grab.trail = grab.trail.slice(-8);
  const p = grab.trail.at(-1), nx = p.x + grab.dx;
  P.a = lerp(P.a, clamp((nx - P.x) * 0.02, -0.4, 0.4), 0.3);
  P.x = nx; P.y = p.y + grab.dy; stage.request();
});
const drop = (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  const tr = grab.trail, a = tr.find((q) => tr.at(-1).t - q.t < 90) ?? tr[0], b = tr.at(-1), ms = Math.max(8, b.t - a.t);
  grab = null; P.held = false;
  if (e.type === 'pointercancel') { P.vx = P.vy = 0; stage.request(); return; }
  P.vx = ((b.x - a.x) / ms) * 16.7; P.vy = ((b.y - a.y) / ms) * 16.7; P.va = clamp(P.vx * 0.004, -0.08, 0.08);
  P.flying = Math.hypot(P.vx, P.vy) > 0.5; stage.request();
};
desk.addEventListener('pointerup', drop);
desk.addEventListener('pointercancel', drop);
card.addEventListener('input', () => stage.request());
card.addEventListener('submit', (e) => { e.preventDefault(); say.value = `Posted to ${F.to.value || 'nobody'}.`; });
$('fl-new').addEventListener('click', () => {
  card.reset(); started = Date.now(); card.dataset.hops = 0; hasCard = true; card.inert = false;
  Object.assign(P, home(desk.clientWidth, desk.clientHeight), { vx: 0, vy: 0, a: 0, flying: false }); stage.request();
});
$('fl-open').addEventListener('click', () => {
  // A second window beside this one, so a throw to the right lands in it on a desktop. On a phone it's a tab.
  const w = Math.min(460, screen.availWidth / 2);
  window.open(location.href, '_blank', `popup,width=${w},height=${Math.min(900, screen.availHeight)},left=${screenX + outerWidth},top=${screenY}`);
});
// A new tab starts with no card if another tab already has one: it asks, and anyone holding a card answers.
send({ type: 'hello' });
// #endregion input

if (bc) bc.addEventListener('message', (e) => { if (e.data.type === 'hello' && hasCard) send({ type: 'here', to: e.data.sender }); if (e.data.type === 'here' && !grab && hasCard && +card.dataset.hops === 0 && !F.to.value && !F.message.value) { hasCard = false; card.inert = true; park(desk, card); stage.request(); } });
if (stage.plain) $('fl-status').textContent = 'Without the API the card is a plain form on the page.';
window.__fling = { P, get hasCard() { return hasCard; }, me, card, pack, route, leave, arrive };

// ---------------------------------------------------------------- live checks, on their own fixtures
const need = (ok, t) => { if (!ok) throw new Error(t); return t; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
const paintWith = (cv, fn) => new Promise((res) => { cv.addEventListener('paint', () => { fn(); res(); }, { once: true }); cv.requestPaint(); });
const tests = [
  { name: 'A BroadcastChannel message reaches another channel of the same name', expect: 'pass', why: 'Post a card\'s state on one channel object and time its arrival on a second one',
    run: async () => {
      if (!('BroadcastChannel' in window)) throw new Error('No BroadcastChannel here; the page uses storage events.');
      const a = new BroadcastChannel('fling-check'), b = new BroadcastChannel('fling-check'), t0 = performance.now();
      const got = await new Promise((r) => { b.onmessage = (e) => r(e.data); a.postMessage({ caret: [3, 7], message: 'hello there' }); setTimeout(() => r(null), 1000); });
      a.close(); b.close();
      return need(got?.caret?.[1] === 7, got ? `Arrived after ${(performance.now() - t0).toFixed(1)} ms with the caret at ${got.caret}.` : 'Nothing arrived in a second.');
    } },
  { name: 'A card drawn turned 0.3 radians takes a press where it is drawn', expect: 'pass', why: 'Draw a form turned about its centre and hit test its text field at the turned place',
    run: async () => {
      const f = fixtureCanvas(testStage(), '<form id="fc" drawable style="width:160px;padding:10px;background:#fff"><input id="fi" style="width:140px"></form>', 240, 160);
      const el = f.cv.querySelector('#fc'), i = f.cv.querySelector('#fi');
      await frame();
      await paintWith(f.cv, () => { const c = f.ctx; c.reset(); c.translate(120, 80); c.rotate(0.3); c.drawElementImage(el, -el.offsetWidth / 2, -el.offsetHeight / 2, el.offsetWidth, el.offsetHeight); });
      await frame(); el.toggleAttribute('data-x');
      const m = new DOMMatrix().translate(120, 80).rotate(0.3 * 180 / Math.PI).translate(-el.offsetWidth / 2, -el.offsetHeight / 2);
      const q = m.transformPoint(new DOMPoint(i.offsetLeft + 30, i.offsetTop + i.offsetHeight / 2)), r = f.cv.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + q.x, r.top + q.y);
      return need(hit === i, `Hit at the turned field: ${hit?.id || hit?.localName}.`);
    } },
];
runTests($('tests'), supported ? tests : []);
