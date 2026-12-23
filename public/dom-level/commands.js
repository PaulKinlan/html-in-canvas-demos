// commands.js: plays the level from a line of text, as an old text adventure does. It knows nothing about
// 3D. Each command is turned into what a hand would do to the page: "north" presses the link in the north
// wall, "say ember" types into the room's form and sends it, "press 5" ticks the fifth box.

const WAYS = { n: 0, north: 0, e: 1, east: 1, s: 2, south: 2, w: 3, west: 3 };
const SKIP = new Set(['the', 'a', 'an', 'to', 'at', 'into', 'in', 'through', 'on', 'back', 'up', 'down', 'room']);
const words = (s) => s.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean);
const text = (el) => el.innerText?.trim() || el.textContent.trim();

// #region commands
/**
 * Run one command. `room` is where you are, `prev` where you came from, `parts` the room's elements, `doors` every way out of it.
 * `leave(door)` goes through a door. Returns what to say, or nothing when the page will say it itself.
 */
export function command(line, { room, parts, doors, names, prev, leave, describe }) {
  const [verb = '', ...rest] = words(line), all = [verb, ...rest];
  const forms = parts.filter((p) => p.slot.kind === 'form').map((p) => p.el);
  const field = (sel) => forms.map((f) => f.querySelector(sel)).find(Boolean);
  const change = (el, value) => { el.value = value; for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true })); };

  if (!verb || /^(help|commands)$/.test(verb)) return 'Try: look, north, go to the library, read, say (a word), turn 5, press 5, start again.';
  if (/^(look|l|where)$/.test(verb)) return `${describe(room)} ${parts.filter((p) => ['note', 'form', 'picture', 'mirror'].includes(p.slot.kind)).length} things to look at.`;
  if (/^(read|examine|x|inspect)$/.test(verb)) {
    const seen = parts.filter((p) => ['note', 'picture', 'mirror'].includes(p.slot.kind)).map(({ el }) => [...el.querySelectorAll('img, video')].map((m) => m.alt || m.getAttribute('aria-label')).concat(text(el)).filter(Boolean).join('. '));
    return seen.join(' ') || 'There is nothing to read in here.';
  }
  if (/^(say|answer|type|enter|dial|set)$/.test(verb) && rest.length) {
    const input = field('input:not([type=checkbox], [type=range], [type=radio])');
    if (input) { change(input, line.trim().replace(/^\S+\s+(to\s+)?/i, '')); input.form.requestSubmit(); return null; }
    if (verb !== 'set' && verb !== 'dial') return 'Nobody answers.';
  }
  if (/^(turn|set|dial)$/.test(verb)) {
    const range = field('input[type=range]'), n = parseInt(all.find((w) => /^\d+$/.test(w)), 10);
    if (!range) return 'There is nothing to turn in here.';
    if (Number.isNaN(n)) return `Turn it to what? It goes from ${range.min || 0} to ${range.max || 100}.`;
    change(range, n);
    const out = range.form.querySelector('output');
    return `The wheel is at ${range.value}.${out ? ` It reads ${out.value}.` : ''}`;
  }
  if (/^(press|push|flip|tick)$/.test(verb)) {
    const boxes = forms.flatMap((f) => [...f.querySelectorAll('input[type=checkbox]')]), picks = all.filter((w) => /^\d+$/.test(w)).map(Number);
    if (!boxes.length) return 'There is nothing to press in here.';
    const good = picks.filter((n) => boxes[n - 1]);
    if (!good.length) return `Press which one? There are ${boxes.length}.`;
    for (const n of good) boxes[n - 1].click();
    if (boxes[0].form.classList.contains('solved')) return null;
    const lit = boxes.map((b, i) => (b.checked ? i + 1 : 0)).filter(Boolean);
    return `Lit: ${lit.join(', ') || 'none'}.`;
  }
  // A button's own words work as a command: "light the lamp", "start again".
  const key = (s) => words(s).filter((w) => !SKIP.has(w));
  const said = key(line);
  for (const b of forms.flatMap((f) => [...f.querySelectorAll('button')])) {
    const label = key(text(b));
    if (label.length && label.every((w) => said.includes(w))) { b.click(); return b.type === 'reset' ? 'You start again.' : null; }
  }
  // Otherwise it's a way out: a direction, words from a door's sign, or the name of the room behind it.
  const way = all.map((w) => WAYS[w]).find((d) => d !== undefined);
  let door = way === undefined ? null : doors.find((d) => d.wall === way && !d.portal);
  if (way !== undefined && !door) return 'There is no door that way.';
  const asked = said.filter((w) => !/^(go|walk|enter|climb|step|follow)$/.test(w));
  if (!door && asked.length) door = doors.find((d) => { const hay = new Set([...key(d.el ? text(d.el) : ''), ...key(d.to.name)]); return d.kind !== 'form' && asked.every((w) => hay.has(w)); }) ?? doors.find((d) => asked.every((w) => key(d.to.name).includes(w)));
  if (!door && !asked.length && all.includes('back')) door = doors.find((d) => d.to === prev);
  if (door) { leave(door); return null; }
  if (names.some((n) => asked.length && asked.every((w) => key(n).includes(w)))) return 'You can\'t get there from here.';
  return `I don't know how to "${line.trim()}". Type help for the words I know.`;
}
// #endregion commands
