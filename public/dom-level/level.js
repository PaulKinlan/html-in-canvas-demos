// level.js: turns an HTML document into a level. Nothing here draws. It reads sections, headings,
// paragraphs, links and forms, decides which section is which room, lays the rooms out on a grid
// so that a link becomes a door in the wall that faces the room it goes to, and says which wall
// each sign, note and form hangs on.
//
//   const source = clean(html)                 // a <div> holding only the allowed elements
//   const level = plan(source)                 // rooms, doors and slots; moves no nodes
//   const parts = mount(level, canvas)         // moves the nodes into the canvas as its children
//
// A room is a <section id>. Inside it:
//   <h1>-<h3>        the sign on the back wall
//   <p>, <ul>        notes on the other walls (a link inside a note is still a link)
//   <a href="#id">   a direct child, or in a <nav>: a door to the section with that id (or holding it)
//   <form action="#id">  a barred door to that section, which opens when the form is valid and sent

// #region rules
/** The elements and attributes a level may use. Everything else is dropped before it is built. */
const TAGS = new Set(['ARTICLE', 'SECTION', 'NAV', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'IMG', 'VIDEO', 'OUTPUT', 'FIELDSET', 'LEGEND', 'H1', 'H2', 'H3', 'P', 'UL', 'OL', 'LI', 'A', 'FORM', 'LABEL', 'INPUT', 'BUTTON', 'SELECT', 'OPTION', 'EM', 'STRONG', 'B', 'I', 'CODE', 'SMALL', 'BR', 'SPAN', 'KBD', 'MARK', 'S']);
const ATTRS = new Set(['id', 'href', 'action', 'type', 'name', 'value', 'pattern', 'required', 'min', 'max', 'step', 'minlength', 'maxlength', 'placeholder', 'autocomplete', 'inputmode', 'title', 'lang', 'dir', 'aria-label', 'aria-describedby', 'for', 'selected', 'checked', 'spellcheck', 'autocapitalize', 'class', 'src', 'alt', 'hidden', 'muted', 'loop', 'autoplay', 'playsinline', 'width', 'height', 'disabled']);
/** A picture or video may only come from this site, by a relative path. */
const LOCAL = /^(?!.*\.\.)[\w-]+(\/[\w-]+)*\.(svg|png|jpe?g|webp|webm|mp4)$/i;
// #endregion rules

// #region clean
/** Parse HTML into an inert document and keep only what a level may hold. Returns a <div>. */
export function clean(html) {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  const walk = (node) => {
    for (const child of [...node.children]) {
      if (!TAGS.has(child.tagName)) {
        // A <script>, <style>, <iframe> and the like go with everything inside them.
        if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|SVG|MATH|LINK|META|NOSCRIPT|FRAME|FRAMESET|BASE)$/i.test(child.tagName)) { child.remove(); continue; }
        // Anything else unknown (a <div>) is unwrapped, so its text and allowed children stay.
        walk(child); child.replaceWith(...child.childNodes); continue;
      }
      for (const a of [...child.attributes]) {
        const name = a.name.toLowerCase();
        if (!ATTRS.has(name)) { child.removeAttribute(a.name); continue; }
        // Only in-page links and form targets: a level never leaves the page.
        if ((name === 'href' || name === 'action') && !/^#[\w-]+$/.test(a.value.trim())) child.removeAttribute(a.name);
        if (name === 'src' && !LOCAL.test(a.value.trim())) child.removeAttribute(a.name);
      }
      walk(child);
    }
  };
  walk(doc.body);
  const div = document.createElement('div');
  div.append(...doc.body.childNodes);
  return div;
}
// #endregion clean

// #region plan
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W on the grid; x east, z south
export const DIR_NAMES = ['north', 'east', 'south', 'west'];

/** Which section an in-page reference points at: the section with that id, or the one holding it. */
function target(source, ref) {
  if (!ref || ref[0] !== '#') return null;
  const el = source.querySelector(`[id="${CSS.escape(ref.slice(1))}"]`);
  return el?.closest('section') ?? null;
}

/**
 * Work out the level. Breadth first from the first section: each room's doors take the free grid cell
 * in the direction they face, so a room reached through the north door of the gatehouse is north of it.
 * A door to a room that is already somewhere else on the grid is a portal: you go through it in the dark.
 */
export function plan(source) {
  const sections = [...source.querySelectorAll('section')];
  const title = source.querySelector('h1:not(section h1)')?.textContent.trim() || '';
  // <article class="theme-carriage"> dresses the rooms as a railway carriage. Anything else is stone.
  const theme = source.querySelector('article')?.className.match(/\btheme-(\w+)/)?.[1] ?? 'stone';
  const rooms = sections.map((section, i) => ({
    i, section, id: section.id || `room-${i}`,
    name: (section.querySelector('h1, h2, h3')?.textContent ?? `Room ${i + 1}`).trim(),
    heading: section.querySelector(':scope > h1, :scope > h2, :scope > h3'),
    // Notes, pictures, videos and mirrors all hang on the walls in document order.
    notes: [...section.querySelectorAll(':scope > p, :scope > ul, :scope > ol, :scope > figure, :scope > aside')],
    // <section class="theme-mirror prop-well"> picks the look of one room and the things standing in it.
    theme: section.className.match(/\btheme-(\w+)/)?.[1] ?? theme,
    props: [...section.classList].filter((c) => c.startsWith('prop-')).map((c) => c.slice(5)),
    links: [...section.querySelectorAll(':scope > a[href], :scope > nav a[href]')],
    forms: [...section.querySelectorAll(':scope > form')],
    cell: null, doors: [], slots: [], entry: 0,
  }));
  const byEl = new Map(rooms.map((r) => [r.section, r]));
  const taken = new Map();
  const key = (x, z) => `${x},${z}`;
  if (!rooms.length) return { title, theme, rooms, doors: [], start: null };
  rooms[0].cell = [0, 0]; taken.set(key(0, 0), rooms[0]);
  const doors = [];
  const queue = [rooms[0]];
  const seen = new Set([rooms[0]]);
  // In document order, so whoever writes the level decides which exit gets the wall straight ahead.
  const exits = (room) => [...room.section.querySelectorAll(':scope > a[href], :scope > nav a[href], :scope > form[action], :scope > aside a[href]')]
    .map((el) => el.tagName === 'FORM'
      ? { el, kind: 'form', to: byEl.get(target(source, el.getAttribute('action'))) }
      : { el, kind: el.closest('aside') ? 'glass' : 'link', to: byEl.get(target(source, el.getAttribute('href'))) })
    .filter((e) => e.to && e.to !== room);
  while (queue.length) {
    const room = queue.shift();
    for (const exit of exits(room)) {
      const used = new Set(room.doors.map((d) => d.wall));
      const to = exit.to;
      let wall = -1;
      if (exit.kind === 'glass') {
        // A link in a mirror goes to another world: a room far away from the rest, with no wall of its own here.
        if (!to.cell) { let x = room.cell[0] + 40; while (taken.has(key(x, room.cell[1]))) x++; to.cell = [x, room.cell[1]]; to.entry = 0; taken.set(key(...to.cell), to); }
        doors.push({ from: room, to, el: exit.el, kind: 'glass', wall: -1, portal: true, open: true, mounted: false });
        if (!seen.has(to)) { seen.add(to); queue.push(to); }
        continue;
      }
      if (to.cell) {
        // Already placed: a real doorway when it is next door, otherwise a portal on any free wall.
        const d = DIRS.findIndex(([dx, dz]) => room.cell[0] + dx === to.cell[0] && room.cell[1] + dz === to.cell[1]);
        if (d >= 0 && !used.has(d)) wall = d;
      } else {
        // Prefer straight on from where you came in, then right, then left, then back.
        const order = [room.entry, (room.entry + 1) % 4, (room.entry + 3) % 4, (room.entry + 2) % 4];
        for (const d of order) {
          const [dx, dz] = DIRS[d], c = [room.cell[0] + dx, room.cell[1] + dz];
          if (used.has(d) || taken.has(key(...c))) continue;
          to.cell = c; to.entry = d; taken.set(key(...c), to); wall = d; break;
        }
      }
      // No doorway to be had: a portal on a free wall, or a plaque on a wall when every wall has a door.
      const portal = wall < 0;
      if (portal) wall = [0, 1, 2, 3].find((d) => !used.has(d)) ?? -1;
      const door = { from: room, to, el: exit.el, kind: exit.kind, wall, portal, open: exit.kind !== 'form', mounted: wall >= 0 };
      if (door.mounted) room.doors.push(door);
      doors.push(door);
      if (!seen.has(to)) { seen.add(to); queue.push(to); }
    }
  }
  // A section no link reaches still gets a room, off to one side, reached only by tabbing to it.
  let spare = 2;
  for (const room of rooms) if (!room.cell) { while (taken.has(key(spare, 2))) spare += 2; room.cell = [spare, 2]; taken.set(key(spare, 2), room); room.unreached = true; }
  // A doorway is cut in the wall of both rooms, even when only one of them links to the other.
  for (const door of doors) {
    if (!door.mounted || door.portal) continue;
    const back = (door.wall + 2) % 4;
    if (!door.to.doors.some((d) => d.wall === back)) door.to.doors.push({ from: door.to, to: door.from, el: null, kind: 'back', wall: back, portal: false, open: true, mounted: true, twin: door });
  }
  for (const room of rooms) room.slots = slots(room);
  return { title, theme, rooms, doors, start: rooms[0] };
}
// #endregion plan

// #region slots
/**
 * Where each piece hangs. The wall facing you as you come in is the back wall, and the sign goes high on it.
 * A wall with no door has a wide slot; a wall with a door has a narrow slot either side of it.
 * A form goes beside the door it guards. Sizes are in metres, measured on the wall.
 */
function slots(room) {
  const back = room.entry, order = [back, (back + 3) % 4, (back + 1) % 4, (back + 2) % 4];
  const free = [];
  for (const wall of order) {
    const door = room.doors.find((d) => d.wall === wall);
    if (!door) free.push({ wall, s: 0, y: 1.45, w: 3.3, h: 1.7, wide: true });
    else free.push({ wall, s: -1.66, y: 1.4, w: 1.36, h: 1.8 }, { wall, s: 1.66, y: 1.4, w: 1.36, h: 1.8 });
  }
  const out = [];
  const take = (pred) => { const i = free.findIndex(pred); return i < 0 ? null : free.splice(i, 1)[0]; };
  if (room.heading) {
    // High on the back wall, above the doorway if there is one. Door signs hang inside their doorways, so they don't meet.
    out.push({ el: room.heading, kind: 'sign', wall: back, s: 0, y: 2.88, w: 3.6, h: 0.6, high: true });
    // The wide slot under the sign moves down a little.
    const under = free.find((f) => f.wall === back && f.wide);
    if (under) { under.y = 1.3; under.h = 1.5; }
  }
  for (const form of room.forms) {
    const door = room.doors.find((d) => d.el === form);
    const slot = (door && take((f) => f.wall === door.wall)) ?? take(() => true);
    if (slot) out.push({ ...slot, el: form, kind: 'form' });
  }
  // Pictures and mirrors choose first, so they get the wide slots.
  const wide = (el) => (el.tagName === 'FIGURE' || el.tagName === 'ASIDE' ? 0 : 1);
  for (const note of [...room.notes].sort((a, b) => wide(a) - wide(b))) {
    // A picture or a mirror wants the wide slot on a wall of its own if there is one.
    const kind = note.tagName === 'FIGURE' ? 'picture' : note.tagName === 'ASIDE' ? 'mirror' : 'note';
    const slot = (kind !== 'note' ? take((f) => f.wide) : null) ?? take(() => true);
    if (slot) out.push({ ...slot, el: note, kind });
  }
  // A link that has no wall of its own (the room has more exits than walls) hangs as a plaque.
  for (const link of room.links) {
    if (room.doors.some((d) => d.el === link)) continue;
    const slot = take(() => true);
    if (slot) out.push({ ...slot, el: link, kind: 'plaque', h: 0.5 });
  }
  for (const d of room.doors) if (d.el?.tagName === 'A') out.push({ el: d.el, kind: 'door', wall: d.wall, s: 0, y: 2.12, w: 1.4, h: 0.4 });
  return out;
}
// #endregion slots

// #region mount
/**
 * Move the level's pieces into the canvas as its direct children, in document order. Only a direct child
 * of the canvas is drawn whole (a nested one is cut to its parent's window, measured on /keycaps/), so the
 * sections themselves stay behind and the headings carry the structure for a screen reader.
 * With `glass: false` a mirror stays an <aside>, for a browser that can't draw a canvas's children.
 */
export function mount(level, canvas, { glass: glassy = true } = {}) {
  const parts = [];
  canvas.replaceChildren();
  const used = new Map();
  for (const room of level.rooms) for (const s of room.slots) used.set(s.el, { room, slot: s });
  for (const room of level.rooms) {
    for (let el of room.section.querySelectorAll('*')) {
      const at = used.get(el);
      if (!at) continue;
      if (at.slot.kind === 'mirror' && glassy) {
        // A mirror is a canvas of its own, inside this one, that draws the aside's children back to front.
        // Its picture is one element of the outer canvas, so it is HTML in canvas in HTML in canvas.
        const glass = document.createElement('canvas');
        glass.className = 'mirror-glass';
        glass.setAttribute('layoutsubtree', '');
        glass.setAttribute('content', 'drawable');
        glass.setAttribute('role', 'group');
        glass.setAttribute('aria-label', el.getAttribute('aria-label') || 'A mirror');
        for (const child of [...el.children]) { child.setAttribute('drawable', ''); glass.append(child); }
        used.set(glass, at);
        at.slot.el = glass;
        el.replaceWith(glass);
        el = glass;
      }
      if (at.slot.kind === 'mirror' && !glassy) el.className = 'mirror-plain';
      el.setAttribute('drawable', '');
      el.dataset.room = room.i;
      el.dataset.kind = at.slot.kind;
      const door = room.doors.find((d) => d.el === el);
      if (door) { el.dataset.wall = door.wall; el.dataset.way = door.portal ? 'portal' : DIR_NAMES[door.wall]; }
      if (at.slot.kind === 'sign' && !el.hasAttribute('tabindex')) el.tabIndex = -1;
      canvas.append(el);
      parts.push({ el, room, slot: at.slot });
    }
  }
  return parts;
}
// #endregion mount

/** Every room reachable from the first one through doors and portals. `shut(door)` says which doors to stop at. */
export function reachable(level, shut = () => false) {
  const seen = new Set();
  const go = (room) => { if (!room || seen.has(room)) return; seen.add(room); for (const d of room.doors) if (!shut(d)) go(d.to); for (const d of level.doors) if (d.from === room && !shut(d)) go(d.to); };
  go(level.start);
  return seen;
}
