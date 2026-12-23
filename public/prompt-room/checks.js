// Live checks for /prompt-room/. They move the camera and press parts of the page in the room,
// so they wait for a tap and run in a hidden copy of the page.
import { isBench } from '/shared/support.js';
import { ROOMS } from '/prompt-room/rooms.js';
import { describeElements, describeSlots, planFromRules, planWithModel, modelState, builtInAsk, BAD_PLAN } from '/prompt-room/plan.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function R() {
  const r = window.__room;
  if (!r?.renderer) throw new Error('the 3D room is not running in this browser');
  if (isBench) r.renderer.domElement.scrollIntoView({ block: 'center', behavior: 'instant' });
  return r;
}
const rulesPlan = (r) => planFromRules(describeElements(r.parts), describeSlots(ROOMS[r.state.room]));

/** Stands at a part's slot and presses its middle the way a finger does. Returns what was hit. */
async function pressPart(r, id) {
  const slot = r.state.plan[id];
  r.goTo(slot);
  await wait(700);
  await r.frames(2);
  const mesh = r.meshes.get(id), canvas = r.renderer.domElement, b = canvas.getBoundingClientRect();
  const p = mesh.getWorldPosition(mesh.position.clone()).project(r.camera);
  const x = b.left + (p.x * 0.5 + 0.5) * b.width, y = b.top + (0.5 - p.y * 0.5) * b.height;
  r.surfaces.pointer = { x, y, type: 'touch' };
  r.surfaces.update();
  const el = document.getElementById(id);
  el.toggleAttribute('data-probe');
  const hit = document.elementFromPoint(x, y);
  return { reached: !!hit && el.contains(hit), hit: hit === canvas ? 'canvas' : hit?.id || hit?.tagName || 'nothing' };
}

export function checks() {
  return [
    {
      name: 'The rules place every part where it can be read and reached, in all three rooms',
      why: 'Plans each room with the rules and runs the checks on it: body text at least 9 px from where you would stand, and 5 of 5 rays reaching the part.',
      apart: true,
      timeout: 20000,
      run: async () => {
        const r = R(), out = [];
        for (const key of Object.keys(ROOMS)) {
          r.useRoom(key);
          r.applyPlan(rulesPlan(r));
          const bad = r.checkPlan(r.state.plan).filter((x) => x.problems.length);
          out.push(`${key}: ${bad.length ? bad.map((x) => `${x.element} (${x.problems.join('; ')})`).join(', ') : 'all 8 pass'}`);
        }
        r.useRoom('study');
        return need(out.every((s) => s.endsWith('all 8 pass')), out.join('; '));
      },
    },
    {
      name: 'The checks catch a bad plan',
      why: 'Applies a plan with the article, the opening hours and the picture on door signs and the form behind the bookcase. Those four should fail, each for the right reason. The plan also puts the title on the tablet, which is too small on a phone-sized view and big enough on a larger one, so it may fail as well.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        r.useRoom('study');
        const rows = r.checkPlan({ ...BAD_PLAN });
        const why = Object.fromEntries(rows.map((x) => [x.element, x.problems.join('; ')]));
        const small = ['pr-article', 'pr-list', 'pr-figure', 'pr-title'].filter((id) => /text is/.test(why[id]));
        const hidden = /behind something/.test(why['pr-form']);
        const others = rows.filter((x) => x.problems.length && !['pr-article', 'pr-list', 'pr-figure', 'pr-title', 'pr-form'].includes(x.element));
        return need(['pr-article', 'pr-list', 'pr-figure'].every((id) => small.includes(id)) && hidden && !others.length,
          `text too small: ${small.map((s) => s.replace('pr-', '')).join(', ')}; form hidden: ${hidden}; ${rows.filter((x) => x.problems.length).length} of 8 fail`);
      },
    },
    {
      name: 'What the checks say about reaching a part matches a press',
      why: 'Puts the form behind the bookcase and the other parts where the rules put them, walks up to each part and presses its middle with the pointer set first. The checks\' rays and the press should agree.',
      apart: true,
      timeout: 30000,
      run: async () => {
        const r = R();
        r.useRoom('study');
        const plan = rulesPlan(r);
        const swap = Object.entries(plan).find(([, s]) => s === 'hidden');
        plan['pr-form'] = 'hidden';
        if (swap) delete plan[swap[0]];
        r.applyPlan(plan);
        const rows = r.checkPlan(plan);
        const disagree = [];
        let n = 0;
        for (const row of rows) {
          if (!row.slot) continue;
          const press = await pressPart(r, row.element);
          n++;
          if (press.reached !== (row.reached === 5)) disagree.push(`${row.element}: rays ${row.reached} of 5, press hit ${press.hit}`);
        }
        r.surfaces.pointer = null;
        r.goTo(null);
        return need(n >= 7 && !disagree.length, disagree.length ? disagree.join('; ') : `${n} of ${n} agree, including the form behind the bookcase, which neither reached`);
      },
    },
    {
      name: 'A failed plan goes back to the model with the reasons, and the second answer is used',
      why: 'Runs the repair loop with a stand-in for the model that first answers with the bad plan and then with the rules\' plan, to test the loop, not a model.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const r = R();
        r.useRoom('study');
        const answers = [BAD_PLAN, rulesPlan(r)];
        const prompts = [];
        const ask = async (text) => {
          prompts.push(text);
          const plan = answers[Math.min(prompts.length - 1, 1)];
          return JSON.stringify({ placements: Object.entries(plan).map(([element, slot]) => ({ element, slot, why: 'stand-in' })) });
        };
        const result = await planWithModel({ ask, elements: describeElements(r.parts), slots: describeSlots(ROOMS.study), check: r.failures });
        const told = (prompts[1] || '').split('\n').filter((l) => l.startsWith('- ')).length;
        const expected = r.failures({ ...BAD_PLAN }).length;
        return need(prompts.length === 2 && told === expected && told >= 4 && result.failures.length === 0,
          `${prompts.length} prompts; the second listed ${told} failures; ${result.failures.length} failures left${result.failures.length ? ` (${result.failures.map((f) => `${f.element}: ${f.reason}`).join("; ")})` : ""}`);
      },
    },
    {
      name: 'The built-in model plans the room on this device',
      why: 'Asks LanguageModel for a plan of the study, with up to two repairs, and counts the parts that still fail. Needs the model on the device; it is not downloaded by this check.',
      apart: true,
      expect: 'fail',
      timeout: 120000,
      run: async () => {
        const st = await modelState();
        if (st !== 'available') throw new Error(`LanguageModel is ${st}`);
        const r = R();
        r.useRoom('study');
        const model = await builtInAsk();
        try {
          const t0 = performance.now();
          const result = await planWithModel({ ask: model.ask, elements: describeElements(r.parts), slots: describeSlots(ROOMS.study), check: r.failures });
          return need(result.failures.length === 0, `${result.failures.length} of 8 parts still fail after the repairs; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
        } finally { model.close(); }
      },
    },
  ];
}
