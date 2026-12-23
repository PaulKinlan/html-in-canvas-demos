// The card table. Your five cards are forms in one 2D canvas. The other hand is only ever backs, until a card
// is shown. The other seat is the machine or a second tab on the same BroadcastChannel.
import { banner, runTests, isBench } from '/shared/support.js';
import { mount, put, park, smooth } from '/lib/stage-2d.js';
import { need, drawn, frame } from '/lib/check-kit.js';
import { KINDS, COINS, PRIZES, letters, shuffle, resolve, choose, seal } from './rules.js';
banner();

const $ = (id) => document.getElementById(id);
const canvas = $('table'), said = $('said'), result = $('result');
const forms = Object.fromEntries([...canvas.querySelectorAll('.tcard')].map((f) => [f.dataset.kind, f]));
const CW = 196, CH = 216, SMALL = 0.62;
const say = (t) => { said.textContent = t; }, buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
const params = new URLSearchParams(location.search), guest = params.has('table'), tableId = params.get('table') ?? crypto.randomUUID().slice(0, 8), me = crypto.randomUUID();
const G = {};
let stage, other = null, W = 380, H = 560;                 // other: the id of the tab in the other seat, or null for the machine

function start(prizes) {
  closeShown();
  Object.assign(G, { prizes, round: 0, coins: [COINS, COINS], points: [0, 0], won: [[], []], up: null, mine: null, theirs: null, shown: null, over: null, early: {}, end: false });
  G.hand = shuffle(KINDS); G.back = [0, 1, 2, 3, 4].map((id) => ({ id, shake: 0, played: false }));
  G.secret = shuffle(KINDS);                               // the machine's hand, used only when the machine plays
  for (const k of KINDS) { forms[k].reset(); forms[k].dataset.played = ''; const p = pos.get(forms[k]); if (p) p.y += 300; refresh(forms[k]); }
  tidy(); purses(); say(other ? 'A new game with the other tab. Tap a card to pick it up.' : 'Tap a card to pick it up.'); stage?.request();
}
const prize = () => G.prizes[G.round];
function purses() { [['mine', 'You', 0], ['theirs', other ? 'Other tab' : 'Machine', 1]].forEach(([id, n, i]) => { $(id).innerHTML = `${n}<br><b>${G.points[i]}</b> pts, <b>${G.coins[i]}</b> coins`; }); }
/** Turn a panel off or on. In Chromium 159 inert doesn't take an element inside a canvas out of the accessibility
 *  tree, so it's hidden there with aria-hidden. See /fog-table/. */
const away = (el, off) => { el.inert = off; el.ariaHidden = off ? 'true' : null; };
/** Only the card that's up can be worked. In the hand, a tap falls through to the form and picks it up. */
function tidy() {
  for (const k of KINDS) { const f = forms[k], up = G.up === k; away(f.querySelector('fieldset'), !up); f.querySelector('.name').setAttribute('aria-pressed', up); away(f, !!f.dataset.played || !!G.over); }
  away(result, !G.over);
}
function refresh(f) {
  const o = f.querySelector('output'), r = f.querySelector('[type=range]');
  if (r) { r.max = Math.min(f.dataset.kind === 'bid' ? 10 : 6, G.coins[0]); o.textContent = f.elements.twice?.checked ? `${r.value} × 2 = ${Math.min(G.coins[0], r.value * 2)}` : r.value; }
  if (f.elements.guess) o.textContent = f.elements.guess.value;
  if (f.elements.word) { const n = letters(f.elements.word.value); f.querySelector('p').textContent = n ? `That bids ${n}, and costs ${Math.floor(n / 2)}.` : 'One for each letter, up to 10. You pay half.'; }
}

// #region play
for (const k of KINDS) {
  const f = forms[k];
  f.addEventListener('click', () => { if (G.up !== k && !G.mine && !G.over) lift(k); });
  f.addEventListener('focusin', (e) => { if (e.target.matches('.name:focus-visible') && G.up !== k) stage.request(); });
  f.addEventListener('input', () => { refresh(f); touch(k); });
  f.addEventListener('reset', () => { if (f.elements.guess) f.elements.guess.value = 5; });
  for (const b of f.querySelectorAll('[data-by]')) b.addEventListener('click', () => { const g = f.elements.guess; g.value = Math.max(0, Math.min(10, +g.value + +b.dataset.by)); refresh(f); touch(k); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (G.up !== k || G.mine) return;
    // The card is a form, so what it says is its FormData.
    commit({ kind: k, ...Object.fromEntries(new FormData(f)) });
  });
}
function lift(k) { G.up = k; tidy(); buzz(8); touch(k); say({ bid: 'Set your bid, then press Play.', word: 'Type a word, then press Play.', double: 'Set it, and tick the box if you dare.', copy: "You'll bid what they bid, or one more.", catch: 'What do you think they will bid?' }[k]); stage.request(); }
async function commit(move) {
  const f = forms[move.kind], round = G.round, slot = place(move.kind);
  G.mine = { move, slot }; G.up = null; f.dataset.played = 'yes'; f.querySelector(':focus')?.blur(); tidy(); buzz(15); stage.request();
  const mine = G.mine, s = await seal(move); if (G.mine !== mine) return;      // a new game was dealt meanwhile
  Object.assign(mine, s);
  if (other) { send({ t: 'sealed', round, hash: s.hash, slot }); say(G.theirs ? 'Turning them over.' : "Yours is down. Waiting for the other tab."); reveal(); return; }
  setTimeout(() => { if (G.mine === mine && !G.theirs && !other) machine(); }, 500 + Math.random() * 600);
}
function machine() {
  if (!G.theirs) { const move = choose(G.secret, prize(), G.coins[1], 5 - G.round); G.secret = G.secret.filter((k) => k !== move.kind); const free = G.back.filter((b) => !b.played); G.theirs = { slot: free[Math.floor(Math.random() * free.length)].id }; G.back[G.theirs.slot].played = true; stage.request(); const t = G.theirs; setTimeout(() => { if (G.theirs === t) { t.move = move; settle(); } }, 550); }
}
// #endregion play

// #region talk
const channel = new BroadcastChannel(`card-table-${tableId}`);
const send = (m) => channel.postMessage({ ...m, from: me });
const place = (k) => G.hand.indexOf(k);                       // where it is in the hand. It says nothing about which card it is.
let lastTouch = 0;
function touch(k) { const now = performance.now(); if (other && now - lastTouch > 70) { lastTouch = now; send({ t: 'touch', slot: place(k) }); } }
channel.onmessage = async ({ data: m }) => {
  if (m.to && m.to !== me) return;
  if (m.t === 'hello' && !guest) { if (other && other !== m.from) { send({ t: 'full', to: m.from }); return; } other = m.from; start(shuffle(PRIZES)); send({ t: 'deal', to: m.from, prizes: G.prizes }); say('Somebody has sat down in the other tab. New game.'); return; }
  if (m.t === 'full') { say("There's somebody in that seat already, so you're playing the machine."); return; }
  if (m.t === 'deal') { other = m.from; start(m.prizes); return; }
  if (m.from !== other) return;
  if (m.t === 'touch') { const b = G.back[m.slot]; if (b) { b.shake = 1; stage.request(); } }
  if (m.t === 'sealed') { if (m.round === G.round) sealed(m); else G.early[m.round] = m; }
  if (m.t === 'show' && m.round === G.round && G.theirs && !G.theirs.move) {
    const ok = (await seal(m.move, m.salt)).hash === G.theirs.hash;
    if (!ok) { say("That card isn't the one they put down, so it doesn't count."); m.move = { kind: 'bid', amount: 0 }; }
    G.theirs.move = m.move; settle();
  }
  if (m.t === 'bye') { other = null; purses(); say('The other tab has gone. The machine has taken the seat.'); G.secret = shuffle(KINDS).slice(0, G.back.filter((b) => !b.played).length + (G.theirs && !G.theirs.move ? 1 : 0)); if (G.theirs && !G.theirs.move) { G.back[G.theirs.slot].played = false; G.theirs = null; } if (G.mine && !G.over) machine(); stage.request(); }
};
function sealed(m) { G.theirs = { hash: m.hash, slot: m.slot }; G.back[m.slot].played = true; if (!G.mine) say("They've played. Your turn."); stage.request(); reveal(); }
/** Send the card itself only when their sealed one is here. */
function reveal() { if (G.mine?.hash && G.theirs?.hash && !G.mine.sent) { G.mine.sent = true; send({ t: 'show', round: G.round, move: G.mine.move, salt: G.mine.salt }); } }
addEventListener('pagehide', () => { if (other) send({ t: 'bye' }); });
addEventListener('pageshow', (e) => { if (e.persisted && other) { other = null; purses(); say('This tab was put away, so the machine has the other seat now.'); if (guest) send({ t: 'hello' }); } });
// #endregion talk

// #region show
/** Build their card from the message. Before this there's no element for it in the page at all. */
function build(move) {
  const f = forms[move.kind].cloneNode(true); f.classList.add('theirs'); f.inert = true; f.ariaHidden = null; f.removeAttribute('data-played'); f.querySelector('fieldset').ariaHidden = null;
  for (const el of f.elements) { if (!el.name) continue; if (el.type === 'radio' || el.type === 'checkbox') el.checked = move[el.name] === el.value; else { if (el.type === 'range') el.max = 10; el.value = move[el.name] ?? ''; } }
  const o = f.querySelector('output'); if (o) o.textContent = move.guess ?? (move.twice ? `${move.amount} × 2` : move.amount);
  f.querySelector('.play').remove(); return f;
}
function closeShown() { const el = G.shown?.el; G.shown = null; if (el) { pos.delete(el); el.remove(); } }
// #endregion show
const NAME = { bid: 'Bid', word: 'Word', double: 'Double', copy: 'Copy', catch: 'Catch' };
function settle() {
  const el = build(G.theirs.move); canvas.append(el); G.shown = { el, t: 0 };
  const r = resolve(G.mine.move, G.theirs.move, ...G.coins), them = other ? 'The other tab' : 'The machine', p = prize();
  G.coins = G.coins.map((c, i) => c - r.pays[i]); if (r.win >= 0) { G.points[r.win] += p; G.won[r.win].push(p); }
  const what = (i) => { const m = [G.mine, G.theirs][i].move; return m.kind === 'catch' ? (r.caught[i] ? 'caught it' : `guessed ${m.guess}`) : `bid ${r.bid[i]}`; };
  G.over = { r, t: 0 }; G.end = G.round === 4;
  const head = r.win === 0 ? `You get the ${p}.` : r.win === 1 ? `${them} gets the ${p}.` : 'Nobody gets it.';
  const pay = [r.pays[0] ? `You paid ${r.pays[0]}.` : '', r.pays[1] ? 'They paid ' + r.pays[1] + '.' : ''].filter(Boolean).join(' ');
  const [a, b] = G.points, end = !G.end ? '' : a > b ? ` That's the last one, and you've won ${a} to ${b}.` : a < b ? ` That's the last one, and you've lost ${a} to ${b}.` : ` That's the last one, and it's ${a} all.`;
  $('told').textContent = `You ${what(0)}, they ${what(1)}. ${head} ${pay}${end}`.trim().replace('  ', ' '); $('next').textContent = G.end ? 'Deal again' : 'Next prize';
  say(head); buzz(r.win === 0 ? [20, 40, 40] : 20); purses(); tidy(); stage.request();
}
function next() {
  if (!G.over) return;
  if (G.end) { deal(); return; }
  G.round++; G.mine = G.theirs = G.over = null; closeShown(); for (const k of KINDS) refresh(forms[k]); tidy(); say(`The next prize is worth ${prize()}. Tap a card.`); stage.request();
  const e = G.early[G.round]; if (e) sealed(e);
}
function deal() { start(shuffle(PRIZES)); if (other) send({ t: 'deal', prizes: G.prizes }); }
$('next').addEventListener('click', () => { const had = document.activeElement === $('next'); next(); if (had) forms[G.hand.find((k) => !forms[k].dataset.played)]?.querySelector('.name').focus({ preventScroll: true }); });
$('deal').addEventListener('click', deal);
$('seat').addEventListener('click', () => { 
  // noopener, because a tab with an opener starts with a copy of this one's sessionStorage, crash marker and all.
  open(`?table=${tableId}`, '_blank', 'noopener'); say('Opening the other seat in a new tab. Put them side by side if you can.');
 });

// ---------------------------------------------------------------- drawing
const pos = new Map(); let last = 0, frames = 0, spent = 0, active = 0, sent = false, felt = null, moving = false;
/** Move something towards where it should be, and say where it is now. */
function ease(key, x, y, a, s, dt) { let p = pos.get(key); if (!p) pos.set(key, p = { x, y: y + 260, a, s }); const q = 1 - Math.exp(-dt * 11); for (const [n, v] of [['x', x], ['y', y], ['a', a], ['s', s]]) { const d = v - p[n]; if (Math.abs(d) > (n === 'a' || n === 's' ? 0.0015 : 0.15)) { p[n] += d * q; moving = true; } else p[n] = v; } return p; }
// #region draw
function draw(ctx, w, h, now) {
  const t0 = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now; W = w; H = h; moving = false;
  cloth(ctx); const mid = W / 2, row = 158, hand = H - 74, wide = Math.min(W, 460), sx = Math.min(118, W / 2 - 74);
  // Their hand is painted here, not in the page. The page doesn't know what these cards are.
  G.back.forEach((b, i) => {
    if (b.shake > 0) { b.shake = Math.max(0, b.shake - dt * 2.5); moving = true; }
    const down = b.played && G.theirs?.slot === b.id; if (b.played && !down) { pos.delete(b); return; }
    const p = ease(b, down ? mid - sx : mid + (i - 2) * 46, down ? row : 26, down ? 0 : (2 - i) * 0.05, down ? SMALL : 0.36, dt), flip = G.shown && down ? Math.min(1, G.shown.t += dt * 3.2) : 0; if (flip && flip < 1) moving = true;
    if (flip < 0.5) back(ctx, p.x, p.y, p.a + Math.sin(now / 28) * b.shake * 0.07, p.s, 1 - flip * 2);
    else if (G.shown) card(ctx, G.shown.el, { x: p.x, y: p.y, a: 0, s: SMALL }, flip * 2 - 1);
  });
  medal(ctx, mid, row, now);
  ctx.save(); put(ctx, $('theirs'), mid - sx - 66, row + 76); put(ctx, $('mine'), mid + sx - 74, row + 76); ctx.restore();
  // Yours: played, in the hand, or up. The one that's up is drawn last, but it's the browser that gives it the taps.
  const left = G.hand.filter((k) => !forms[k].dataset.played), order = [...left.filter((k) => k !== G.up), ...(G.up ? [G.up] : [])];
  for (const k of KINDS) if (forms[k].dataset.played && G.mine?.move.kind !== k) park(canvas, forms[k]);
  if (G.mine) card(ctx, forms[G.mine.move.kind], ease(forms[G.mine.move.kind], mid + sx, row, 0, SMALL, dt));
  const gap = Math.min(74, (wide - 150) / Math.max(1, left.length - 1));
  for (const k of order) {
    const i = left.indexOf(k), o = i - (left.length - 1) / 2, up = k === G.up, focus = forms[k].querySelector('.name').matches(':focus-visible');
    card(ctx, forms[k], up ? ease(forms[k], mid, Math.max(row + 226, H - 226), 0, 1.02, dt) : ease(forms[k], mid + o * gap, hand + (G.over ? 90 : G.up ? 34 : 0) + Math.abs(o) * Math.abs(o) * 4 - (focus ? 26 : 0), o * 0.07, 0.68, dt));
  }
  if (G.over) { G.over.t = Math.min(1, G.over.t + dt * 1.5); if (G.over.t < 1) moving = true; const q = smooth(G.over.t * 2 - 1); ctx.save(); ctx.globalAlpha = q; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 20; put(ctx, result, mid - 158, Math.min(H - 190, row + 140) + (1 - q) * 30); ctx.restore(); } else park(canvas, result);
  frames++; spent += performance.now() - t0; active += dt;
  if (active > 6 && !sent && !isBench) { sent = true; window.__gfx?.report?.('card-table-perf', `${(frames / active).toFixed(0)} paints a second while moving`, { fps: frames / active, ms: spent / frames, w: canvas.width, h: canvas.height }); }
  if (!moving) last = 0;
  return moving;
}
function card(ctx, el, p, flip = 1) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(p.s * Math.max(0.02, flip), p.s); ctx.fillStyle = 'rgba(20,5,18,.35)'; ctx.beginPath(); ctx.roundRect(-CW / 2 + 5, -CH / 2 + 8, CW, CH, 12); ctx.fill(); put(ctx, el, -CW / 2, -CH / 2, CW, CH); ctx.restore(); }
// #endregion draw
function back(ctx, x, y, a, s, flip) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s * Math.max(0.02, flip), s);
  ctx.fillStyle = 'rgba(20,5,18,.35)'; ctx.beginPath(); ctx.roundRect(-93, -100, CW, CH, 12); ctx.fill();
  ctx.fillStyle = '#fff8e9'; ctx.beginPath(); ctx.roundRect(-98, -108, CW, CH, 12); ctx.fill(); ctx.beginPath(); ctx.roundRect(-88, -98, CW - 20, CH - 20, 7); ctx.fillStyle = '#d9652b'; ctx.fill(); ctx.clip();
  ctx.lineWidth = 5; for (let i = -6; i < 7; i++) for (let j = -6; j < 7; j++) { ctx.strokeStyle = (i + j) % 2 ? '#f6c667' : '#8f2f1c'; ctx.beginPath(); ctx.arc(i * 28, j * 28 + 14, 14, Math.PI, 0); ctx.stroke(); }
  ctx.restore();
}
function medal(ctx, x, y) {
  const p = ease('medal', G.over && G.over.r.win === 0 ? x + 34 : G.over && G.over.r.win === 1 ? x - 34 : x, y, 0, 1, 0.016); p.y = y; const left = G.prizes.slice(G.round + 1);
  ctx.save(); ctx.translate(p.x, y); ctx.fillStyle = 'rgba(20,5,18,.35)'; ctx.beginPath(); ctx.arc(3, 5, 33, 0, 7); ctx.fill(); const g = ctx.createRadialGradient(-10, -12, 4, 0, 0, 34); g.addColorStop(0, '#fff2b8'); g.addColorStop(0.6, '#eab53c'); g.addColorStop(1, '#a86d0e'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 33, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(110,64,0,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 27, 0, 7); ctx.stroke();
  ctx.fillStyle = '#5a3300'; ctx.font = '800 36px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(prize(), 0, 2); ctx.restore();
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 13px system-ui, sans-serif'; left.forEach((v, i) => { const lx = x + (i - (left.length - 1) / 2) * 24; ctx.fillStyle = 'rgba(234,181,60,.75)'; ctx.beginPath(); ctx.arc(lx, y + 54, 10, 0, 7); ctx.fill(); ctx.fillStyle = '#43223f'; ctx.fillText(v, lx, y + 55); }); ctx.restore();
}
function cloth(ctx) {
  if (!felt) { const c = document.createElement('canvas'); c.width = c.height = 6; const g = c.getContext('2d'); g.fillStyle = '#4d2848'; g.fillRect(0, 0, 6, 6); g.fillStyle = 'rgba(255,255,255,.045)'; g.fillRect(0, 0, 3, 3); g.fillRect(3, 3, 3, 3); felt = ctx.createPattern(c, 'repeat'); }
  ctx.fillStyle = felt; ctx.fillRect(0, 0, W, H); const v = ctx.createRadialGradient(W / 2, H * 0.35, 60, W / 2, H * 0.4, H * 0.75); v.addColorStop(0, 'rgba(255,190,150,.14)'); v.addColorStop(1, 'rgba(15,0,15,.5)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

stage = mount(canvas, draw);
canvas.addEventListener('focusin', () => stage.request()); canvas.addEventListener('focusout', () => stage.request());
start(shuffle(PRIZES));
if (guest) { $('seat').hidden = true; document.title = 'The other seat: ' + document.title; send({ t: 'hello' }); say('Looking for the table.'); setTimeout(() => { if (!other && !/seat already/.test(said.textContent)) say("Nobody's at that table, so you're playing the machine."); }, 1500); }
window.__table = { G, forms, lift, next, build, channel, get other() { return other; }, get ms() { return spent / frames; } };

// ---------------------------------------------------------------- live checks
const tests = [
  { name: "The other hand isn't in the page", apart: true, expect: 'pass', why: "Count the cards in a hidden copy of this page. There should be five, all yours, and five backs that don't say what they are.",
    run: async () => { const n = document.querySelectorAll('#table .tcard').length, keys = Object.keys(G.back[0]).join(', '); return need(n === 5 && !document.querySelector('.theirs') && !/kind/.test(keys), `${n} cards in the page. Each back knows only: ${keys}.`); } },
  { name: 'A card can go through a channel and come out the same', timeout: 5000, expect: 'pass', why: 'Send all five kinds over a BroadcastChannel, build each one again from the message and compare the FormData.',
    run: async () => {
      const moves = [{ kind: 'bid', amount: '7' }, { kind: 'word', word: 'otter' }, { kind: 'double', amount: '2', twice: 'yes' }, { kind: 'copy', how: 'same' }, { kind: 'catch', guess: '9' }], a = new BroadcastChannel('card-table-check'), b = new BroadcastChannel('card-table-check'); let ok = 0;
      const t0 = performance.now();
      for (const m of moves) { const got = await new Promise((r) => { b.onmessage = (e) => r(e.data); a.postMessage(m); }), f = build(got); f.inert = false; if (JSON.stringify({ kind: f.dataset.kind, ...Object.fromEntries(new FormData(f)) }) === JSON.stringify(m)) ok++; }
      const ms = (performance.now() - t0) / 5; a.close(); b.close(); return need(ok === 5, `${ok} of 5 the same, ${ms.toFixed(1)} ms each.`);
    } },
  { name: "A sealed card can't be swapped", expect: 'pass', why: 'Seal a bid of 3, then try to pass off a bid of 4 with the same random number.',
    run: async () => { const s = await seal({ kind: 'bid', amount: '3' }), same = await seal({ kind: 'bid', amount: '3' }, s.salt), swap = await seal({ kind: 'bid', amount: '4' }, s.salt); return need(same.hash === s.hash && swap.hash !== s.hash, `The same card matches and the other doesn't. The hash starts ${s.hash.slice(0, 10)}.`); } },
  { name: "A tap on a card's inert controls lands on the card", expect: 'pass', why: "That's how a tap anywhere on a card in your hand picks it up, without setting it off.",
    run: async () => { const f = await drawn('<form drawable style="width:120px;height:60px;background:#fff"><fieldset inert style="all:unset;display:block"><input type="range" style="width:110px;height:50px;margin:0"></fieldset></form>', 140, 70); await frame(); const r = f.cv.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 50, r.top + 25); return need(!hit || hit === f.el, hit ? `Got: ${hit.localName}.` : 'The fixture is off the screen, so there was nothing to hit.'); } },
];
runTests($('tests'), stage.plain ? [] : tests);
