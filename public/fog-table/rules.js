// rules.js: the game, with no DOM in it. Two scouts, three beacons, and something in the fog.
export const COLS = 5, ROWS = 6, N = COLS * ROWS, TURNS = 10, STEPS = 2;
export const xy = (i) => [i % COLS, Math.floor(i / COLS)];
export const far = (a, b) => Math.hypot(xy(a)[0] - xy(b)[0], xy(a)[1] - xy(b)[1]);
const next = (i) => { const [x, y] = xy(i), o = []; if (x) o.push(i - 1); if (x < COLS - 1) o.push(i + 1); if (y) o.push(i - COLS); if (y < ROWS - 1) o.push(i + COLS); return o; };
export const PLACES = { boat: 'Boat', beacon: 'Beacon', hut: 'Hut', wreck: 'Wreck', sign: 'Signpost', tower: 'Tower' }, LAND = { heath: 'Heath', wood: 'Wood', reeds: 'Reeds', water: 'Deep water' };
const pick = (list, r) => list[Math.floor(r() * list.length)];

/** Steps from a to everywhere, going round the water. */
export function steps(g, a) { const d = Array(N).fill(Infinity), q = [a]; d[a] = 0; for (let n = 0; n < q.length; n++) for (const j of next(q[n])) if (d[j] === Infinity && g.cells[j].land !== 'water') { d[j] = d[q[n]] + 1; q.push(j); } return d; }

export function deal(random = Math.random) {
  for (;;) {
    const g = { cells: Array.from({ length: N }, () => ({ land: pick(['heath', 'heath', 'wood', 'reeds'], random), place: '', used: false })), scouts: [], oil: 2, coins: 3, turn: 1, seen: new Set(), over: '', random };
    const home = N - 3; g.cells[home].place = 'boat';
    for (let n = 0; n < 4; n++) { const i = Math.floor(random() * N); if (far(i, home) > 1.5) g.cells[i].land = 'water'; }
    const d = steps(g, home), free = () => g.cells.map((c, i) => i).filter((i) => !g.cells[i].place && g.cells[i].land !== 'water');
    if (free().some((i) => d[i] === Infinity)) continue;
    const beacons = [];
    for (let n = 0; n < 3; n++) { const i = pick(free().filter((i) => d[i] >= 3 && beacons.every((b) => far(b, i) >= 2.2)), random); if (i === undefined) break; beacons.push(i); g.cells[i].place = 'beacon'; }
    if (beacons.length < 3) continue;
    for (const p of ['hut', 'hut', 'wreck', 'wreck', 'wreck', 'sign', 'sign', 'tower']) g.cells[pick(free(), random)].place = p;
    g.scouts = [{ name: 'Ada', at: home, left: STEPS }, { name: 'Bo', at: home, left: STEPS }]; g.home = home;
    g.murk = pick(free().filter((i) => far(i, home) >= 3), random); if (g.murk === undefined) continue;
    look(g); return g;
  }
}

// #region sight
/** What can be seen now, and add it to what has been seen. */
export function look(g) {
  const from = g.scouts.map((s) => [s.at, g.cells[s.at].place === 'tower' ? 2.9 : 1.5]); from.push([g.home, 1]);
  g.cells.forEach((c, i) => { if (c.place === 'beacon' && c.used) from.push([i, 2.3]); });
  g.sight = new Set(g.cells.map((c, i) => i).filter((i) => from.some(([a, r]) => far(a, i) <= r)));
  for (const i of g.sight) g.seen.add(i);
  return g.sight;
}
// #endregion sight

export function move(g, who, to) {
  const s = g.scouts[who];
  if (g.over) return 'The game is over.';
  if (g.cells[to].land === 'water') return "That's deep water.";
  if (!next(s.at).includes(to)) return `${s.name} can only go to the next square, and not diagonally.`;
  if (!s.left) return `${s.name} has no steps left this turn.`;
  s.at = to; s.left--; look(g);
  if (to === g.murk) return caught(g, s);
  const p = g.cells[to].place; return p ? `${s.name} is at the ${PLACES[p].toLowerCase()}.` : `${s.name} walks on to the ${LAND[g.cells[to].land].toLowerCase()}.`;
}
function caught(g, s) { s.at = g.home; s.left = 0; const lost = Math.min(1, g.oil); g.oil -= lost; look(g); return `The Murk got ${s.name}, who's back at the boat${lost ? ' with one oil less' : ''}.`; }

export function act(g, who, amount = 1) {
  const s = g.scouts[who], c = g.cells[s.at];
  if (g.over) return 'The game is over.';
  if (c.place === 'beacon' && !c.used) { if (g.oil < 2) return 'It takes two oil. Try the huts and the wrecks.'; g.oil -= 2; c.used = true; look(g); const left = g.cells.filter((x) => x.place === 'beacon' && !x.used).length; if (!left) g.over = 'won'; return left ? `It's lit. ${left} to go.` : 'All three are lit, and the ships can see.'; }
  if (c.place === 'wreck' && !c.used) { c.used = true; const oil = g.random() < 0.6; if (oil) g.oil++; else g.coins += 2; return oil ? 'There was a can of oil in it.' : 'Two coins, a bit green.'; }
  if (c.place === 'hut') { const n = Math.min(amount, g.coins); if (!n) return 'You have no coins.'; g.coins -= n; g.oil += n; return `${n} oil for ${n} ${n === 1 ? 'coin' : 'coins'}.`; }
  return '';
}
/** The Murk goes one square towards the nearest scout, and won't go within a step of a lit beacon. */
export function endTurn(g) {
  if (g.over) return 'The game is over.';
  let said = '';
  const lit = (i) => g.cells.some((c, b) => c.place === 'beacon' && c.used && far(b, i) <= 1), d = g.scouts.map((s) => steps(g, s.at));
  const go = next(g.murk).filter((i) => g.cells[i].land !== 'water' && i !== g.home && !lit(i)).sort((a, b) => Math.min(...d.map((x) => x[a])) - Math.min(...d.map((x) => x[b])) || g.random() - 0.5);
  if (go.length && g.random() < 0.75) g.murk = g.random() < 0.8 ? go[0] : pick(go, g.random);
  for (const s of g.scouts) s.left = STEPS;
  for (const s of g.scouts) if (s.at === g.murk) { said = caught(g, s); s.left = STEPS; }
  g.turn++; if (g.turn > TURNS) { g.over = 'lost'; return "It's morning, and the ships have gone past in the dark."; }
  look(g); const near = Math.min(...g.scouts.map((s) => far(s.at, g.murk)));
  return said || (g.sight.has(g.murk) ? "The Murk is right there. Don't step on it." : near < 2.6 ? 'Something is breathing in the fog.' : `Turn ${g.turn} of ${TURNS}.`);
}
export function clue(g, i) { const b = g.cells.map((c, k) => k).filter((k) => g.cells[k].place === 'beacon' && !g.cells[k].used).sort((a, c) => far(a, i) - far(c, i))[0]; if (b === undefined) return 'Every beacon is lit.'; const [x, y] = xy(i), [bx, by] = xy(b), v = by < y ? 'north' : by > y ? 'south' : '', h = bx < x ? 'west' : bx > x ? 'east' : ''; return `Beacon, ${v}${v && h ? '-' : ''}${h}, ${Math.abs(bx - x) + Math.abs(by - y)} squares.`; }
