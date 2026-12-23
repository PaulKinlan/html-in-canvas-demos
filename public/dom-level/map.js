// map.js: a small map of the level that fills in as you walk. It is an SVG built from the plan, so it works
// for any level, and it shows only rooms you have been in and the ones you have seen a door to.
const NS = 'http://www.w3.org/2000/svg';
const make = (tag, attrs, words) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); if (words) el.textContent = words; return el; };
const short = (name) => { const w = name.replace(/^the\s+/i, '').replace(/\s+room$/i, ''); return w.length <= 10 ? w : w.split(' ').pop(); };

// #region map
export function drawMap(svg, { level, here, seen, open }) {
  const PX = 72, PY = 58;
  // The mirror world is 40 cells away on the grid. On the map it goes in the last column.
  const near = level.rooms.filter((r) => r.cell[0] < 30), maxX = Math.max(...near.map((r) => r.cell[0]));
  const free = (r) => (near.some((o) => o.cell[0] === maxX && o.cell[1] === r.cell[1]) ? maxX + 1 : maxX);
  const cell = (r) => (r.cell[0] < 30 ? r.cell : [free(r), r.cell[1]]);
  const cells = level.rooms.map(cell), xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  // At least six columns wide, so a level that runs in a straight line isn't drawn enormous.
  const cols = Math.max(...xs) - x0 + 1, W = Math.max(6, cols) * PX, pad = (W - cols * PX) / 2;
  const at = (r) => { const [x, y] = cell(r); return [pad + (x - x0 + 0.5) * PX, (y - y0) * PY + 30]; };
  svg.setAttribute('viewBox', `0 0 ${W} ${(Math.max(...ys) - y0) * PY + 66}`);
  svg.replaceChildren();
  const known = new Set(seen);
  for (const d of level.doors) if (seen.has(d.from)) known.add(d.to);
  for (const d of level.doors) {
    if (!seen.has(d.from)) continue;
    const [ax, ay] = at(d.from), [bx, by] = at(d.to), shut = d.kind === 'form' && !open.has(d);
    // A portal is a dashed curve: it doesn't go through the rooms between.
    const path = d.portal ? `M${ax} ${ay} Q${(ax + bx) / 2} ${Math.min(ay, by) - 46} ${bx} ${by}` : `M${ax} ${ay} L${bx} ${by}`;
    svg.append(make('path', { d: path, class: `way${d.portal ? ' portal' : ''}${shut ? ' shut' : ''}` }));
  }
  for (const r of level.rooms) {
    if (!known.has(r)) continue;
    const [x, y] = at(r);
    svg.append(make('rect', { x: x - 13, y: y - 13, width: 26, height: 26, rx: 3, class: `room${seen.has(r) ? ' seen' : ''}${r === here ? ' here' : ''}` }));
    svg.append(make('text', { x, y: y + (seen.has(r) ? 27 : 5), class: r === here ? 'here' : '' }, seen.has(r) ? short(r.name) : '?'));
  }
  svg.setAttribute('aria-label', `Map: you're in ${here.name}. ${seen.size} of ${level.rooms.length} rooms found.`);
}
// #endregion map
