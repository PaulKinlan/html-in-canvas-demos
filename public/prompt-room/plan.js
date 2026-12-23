// Planners for /prompt-room/: who decides which part of the page goes in which slot of a room.
// A plan is { elementId: slotId }. The checks that judge a plan are in room.js, because they
// need the scene.
import { SLOT_TEXT } from '/prompt-room/rooms.js';

// #region describe
/** What a planner is told about the page: one line per part, from the DOM itself. */
export function describeElements(els) {
  return els.map((el) => ({
    id: el.id,
    role: el.dataset.role,
    interactive: !!el.querySelector('a, button, input, select, textarea') || el.matches('a'),
    size: `${el.offsetWidth} by ${el.offsetHeight} CSS px`,
    text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 90),
  }));
}

/** What a planner is told about a room: one line per slot, from the room's own data. */
export function describeSlots(room) {
  return Object.entries(room.slots).map(([id, s]) => ({
    id,
    kind: SLOT_TEXT[id].kind,
    size: `${s.size[0]} by ${s.size[1]} m`,
    height: `${s.at.y.toFixed(1)} m above the floor`,
    note: SLOT_TEXT[id].note,
  }));
}
// #endregion describe

// #region rules
const LIKES = {
  title: { banner: 3, 'picture frame': 1 },
  nav: { 'door sign': 3 },
  article: { 'open book': 3, 'notice board': 1, 'picture frame': 1 },
  form: { 'tablet on a desk': 3, 'notice board': 1 },
  list: { 'notice board': 3, 'picture frame': 1, 'open book': 1 },
  figure: { 'picture frame': 3, 'notice board': 1 },
};
/**
 * A plan from rules: each part goes to the free slot whose kind it likes most, bigger slots
 * first. It reads only the kind, so it can't know that a frame is behind a bookcase.
 */
export function planFromRules(elements, slots) {
  const plan = {}, used = new Set();
  const bySize = [...slots].sort((a, b) => area(b) - area(a));
  for (const e of elements) {
    let best = null, bestScore = 0;
    for (const s of bySize) {
      if (used.has(s.id)) continue;
      const score = LIKES[e.role]?.[s.kind] ?? 0;
      if (score > bestScore) { best = s; bestScore = score; }
    }
    if (best) { plan[e.id] = best.id; used.add(best.id); }
  }
  return plan;
}
const area = (s) => s.size.split(' by ').map(parseFloat).reduce((a, b) => a * b, 1);
// #endregion rules

// #region model
/** 'available', 'downloadable', 'downloading', 'unavailable' or 'missing'. */
export async function modelState() {
  if (!('LanguageModel' in globalThis)) return 'missing';
  try { return await LanguageModel.availability(); } catch (err) { return `error: ${err.message}`; }
}

const schema = (elements, slots) => ({
  type: 'object',
  properties: {
    placements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          element: { type: 'string', enum: elements.map((e) => e.id) },
          slot: { type: 'string', enum: slots.map((s) => s.id) },
          why: { type: 'string' },
        },
        required: ['element', 'slot', 'why'],
      },
    },
  },
  required: ['placements'],
});

/**
 * Asks a language model for a plan, checks it, and if any part fails, tells the model what
 * failed and asks again, up to `repairs` times. `ask(text, schema)` sends one prompt and
 * returns the reply text; with the built-in model it is a LanguageModel session's prompt().
 * `check(plan)` returns the parts that failed, with the reason.
 */
export async function planWithModel({ ask, elements, slots, check, repairs = 2, log = () => {} }) {
  const first = [
    'Place the parts of a web page into the slots of a 3D room. Each part goes in exactly one slot, and each slot holds at most one part.',
    'Text must be big enough to read when someone walks up to the slot. Parts with controls must be reachable by a finger, not hidden behind furniture.',
    `Slots: ${JSON.stringify(slots)}`,
    `Parts: ${JSON.stringify(elements)}`,
    'Answer with one placement per part and a short reason.',
  ].join('\n');
  let prompt = first, plan = null, reasons = {}, failures = [];
  for (let round = 0; round <= repairs; round++) {
    const reply = JSON.parse(await ask(prompt, schema(elements, slots)));
    plan = {}; reasons = {};
    for (const p of reply.placements ?? []) { plan[p.element] = p.slot; reasons[p.element] = p.why; }
    failures = check(plan);
    log({ round, plan, reasons, failures });
    if (!failures.length) break;
    prompt = `Your plan failed these checks:\n${failures.map((f) => `- ${f.element} in ${f.slot ?? 'no slot'}: ${f.reason}`).join('\n')}\nGive a whole new plan that fixes them.`;
  }
  return { plan, reasons, failures };
}

/** A session of the built-in model whose prompt() fits planWithModel's ask(). */
export async function builtInAsk(onProgress) {
  const session = await LanguageModel.create({
    expectedInputs: [{ type: 'text', languages: ['en'] }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
    monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded)); },
  });
  return { ask: (text, responseConstraint) => session.prompt(text, { responseConstraint }), close: () => session.destroy() };
}
// #endregion model

/** A plan that breaks every rule, to show what the checks catch. */
export const BAD_PLAN = {
  'pr-title': 'desk',
  'pr-nav-1': 'book',
  'pr-nav-2': 'board',
  'pr-nav-3': 'frame',
  'pr-article': 'door-1',
  'pr-form': 'hidden',
  'pr-list': 'door-2',
  'pr-figure': 'door-3',
};
