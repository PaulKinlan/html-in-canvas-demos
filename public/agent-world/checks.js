// Live checks for /agent-world/. They move the camera and hit-test the room, so they wait
// for a tap and run in a hidden copy of the page.
import { isBench } from '/shared/support.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const W = async () => {
  const w = window.__world;
  if (!w?.surfaces) throw new Error('the 3D room is not running in this browser');
  if (isBench) w.canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
  const home = w.homeView();
  await w.moveCamera(home.pos, home.look, 1);
  await w.frames(3);
  return w;
};
const $ = (s) => document.querySelector(s);
const ctx = (w, notes) => ({ ...w.ctx, log: (t) => notes.push(t), sleep: () => Promise.resolve() });
const fmt = (p) => `(${Math.round(p.x)}, ${Math.round(p.y)})`;

export function checks() {
  return [
    {
      name: 'A tool call lands on a slider drawn on a side wall at an angle',
      why: 'Stands where the agent stands to use the thermostat, which is about 60 degrees off to the side, projects the centre of the slider to the screen and asks the browser what element is there.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const w = await W();
        const input = $('[name="temp"]');
        await w.standAt('thermostat');
        await w.frames(2);
        const r = w.findReach(w.panels.thermostat, input);
        return need(r && r.hit === input, r ? `${fmt(r.pt)} hit <${r.hit.localName} name="${r.hit.name}">${r.centre ? ', at its centre' : ', off centre'}` : 'no point on the slider reached it');
      },
    },
    {
      name: 'The part of the speaker panel behind the bookcase does not take a press',
      why: 'Projects the centre of the station menu, which the bookcase covers from the starting view, puts the pointer there and asks what is under it.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const w = await W();
        const select = $('[name="station"]');
        const panel = w.panels.music;
        let x = 0, y = 0;
        for (let n = select; n && n !== panel.el; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
        const THREE = await import('three');
        const u = (x + select.offsetWidth / 2) / panel.el.offsetWidth - 0.5, v = 0.5 - (y + select.offsetHeight / 2) / panel.el.offsetHeight;
        const p = new THREE.Vector3(u, v, 0).applyMatrix4(panel.mesh.matrixWorld).project(w.camera);
        const b = w.canvas.getBoundingClientRect();
        const pt = { x: b.left + (p.x * 0.5 + 0.5) * b.width, y: b.top + (0.5 - p.y * 0.5) * b.height };
        w.surfaces.pointer = { ...pt, type: 'mouse' };
        w.surfaces.update();
        select.toggleAttribute('data-probe');
        const hit = document.elementFromPoint(pt.x, pt.y);
        w.surfaces.pointer = null;
        return need(hit && !panel.el.contains(hit), `${fmt(pt)} hit <${hit?.localName}${hit?.id ? `#${hit.id}` : ''}>`);
      },
    },
    {
      name: 'The agent steps round the bookcase to reach the station menu and changes it',
      why: 'Runs the choose_station tool from the starting view and records whether it had to move and what it pressed.',
      apart: true,
      timeout: 20000,
      run: async () => {
        const w = await W();
        const notes = [];
        const select = $('[name="station"]');
        select.value = 'lofi';
        const tool = w.TOOLS.find((t) => t.name === 'choose_station');
        const result = await tool.execute({ station: 'rain' }, ctx(w, notes));
        return need(select.value === 'rain', `${result}; ${notes.length} note${notes.length === 1 ? '' : 's'}${notes[0] ? `: ${notes[0]}` : ''}`);
      },
    },
    {
      name: 'A routine of five tool calls leaves the room in the state it asked for',
      why: 'Runs "Movie night" through the word matcher and the tools, then reads the four forms.',
      apart: true,
      timeout: 40000,
      run: async () => {
        const w = await W();
        const notes = [];
        const { planFromWords } = await import('/agent-world/tools.js');
        $('[name="lamp"]').checked = false; $('[name="ceiling"]').checked = true; $('[name="fairy"]').checked = false;
        $('[name="blind"]').value = '0';
        $('#play').setAttribute('aria-pressed', 'false');
        const plan = planFromWords('ceiling off, lamp on, fairy on, blind 100, play lofi');
        const c = ctx(w, notes);
        for (const call of plan) await w.TOOLS.find((t) => t.name === call.tool).execute(call.args, c);
        const state = {
          lamp: $('[name="lamp"]').checked, ceiling: $('[name="ceiling"]').checked, fairy: $('[name="fairy"]').checked,
          blind: $('[name="blind"]').value, playing: $('#play').getAttribute('aria-pressed'), station: $('[name="station"]').value,
        };
        const ok = state.lamp && !state.ceiling && state.fairy && state.blind === '100' && state.playing === 'true' && state.station === 'lofi';
        return need(ok, `${plan.length} calls: ${plan.map((p) => p.tool).join(', ')}; ${JSON.stringify(state)}`);
      },
    },
    {
      name: 'The built-in language model is ready to plan',
      why: 'Asks LanguageModel.availability(). Without it the page plans with the word matcher.',
      expect: 'fail',
      run: async () => {
        if (!('LanguageModel' in globalThis)) throw new Error('LanguageModel is missing');
        const a = await LanguageModel.availability();
        return need(a === 'available', `availability() is "${a}"`);
      },
    },
    {
      name: 'The browser offers WebMCP for the tools',
      why: 'Looks for navigator.modelContext, which the page uses to give its tools to the browser\'s agent.',
      expect: 'fail',
      run: async () => need(!!navigator.modelContext, navigator.modelContext ? `registerTool: ${typeof navigator.modelContext.registerTool}` : 'navigator.modelContext is missing'),
    },
  ];
}
