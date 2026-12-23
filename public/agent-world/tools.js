// The tools an agent can use in /agent-world/. Each tool names a control drawn on a panel in
// the room. Executing it moves the agent's pointer to a point where the browser's own hit
// test lands on that control, then acts on the element the browser reports at that point.

const $ = (sel) => document.querySelector(sel);

// #region tools
/** One control, the panel it is drawn on, and how to act on it once reached. */
async function act(ctx, panelId, target, verb) {
  const r = await ctx.reach(panelId, target, (t) => ctx.log(t));
  const ok = r.hit && (r.hit === target || target.contains(r.hit));
  if (!ok) throw new Error(`the point on ${panelId} hit ${r.hit?.localName ?? 'nothing'}, not the control`);
  await ctx.sleep(160);
  const result = verb(r.hit);
  ctx.applyRoom();
  await ctx.sleep(220);
  return `${result}${r.stepped ? ` (stepped ${r.stepped} view${r.stepped > 1 ? 's' : ''} to see it)` : ''}${r.centre ? '' : ' (centre was hidden, used an edge)'}`;
}

const LIGHTS = { lamp: 'Floor lamp', ceiling: 'Ceiling light', fairy: 'Fairy lights' };
const STATIONS = ['lofi', 'jazz', 'rain', 'news'];

export const TOOLS = [
  {
    name: 'set_light',
    description: 'Turn one of the room lights on or off.',
    inputSchema: { type: 'object', properties: { light: { type: 'string', enum: Object.keys(LIGHTS) }, on: { type: 'boolean' } }, required: ['light', 'on'] },
    execute: ({ light, on }, ctx) => {
      const box = $(`[name="${light}"]`);
      if (!box) throw new Error(`no light called ${light}`);
      if (box.checked === Boolean(on)) return `${LIGHTS[light]} already ${on ? 'on' : 'off'}`;
      return act(ctx, 'lights', box.closest('label'), (hit) => { hit.click(); return `${LIGHTS[light]} ${box.checked ? 'on' : 'off'}`; });
    },
  },
  {
    name: 'set_temperature',
    description: 'Set the thermostat, in degrees Celsius, 14 to 26.',
    inputSchema: { type: 'object', properties: { celsius: { type: 'number', minimum: 14, maximum: 26 } }, required: ['celsius'] },
    execute: ({ celsius }, ctx) => {
      const input = $('[name="temp"]');
      return act(ctx, 'thermostat', input, () => {
        input.value = String(Math.max(14, Math.min(26, Math.round(celsius))));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return `thermostat ${input.value} °C`;
      });
    },
  },
  {
    name: 'set_blind',
    description: 'Lower the window blind, 0 is fully up and 100 fully down.',
    inputSchema: { type: 'object', properties: { percent: { type: 'number', minimum: 0, maximum: 100 } }, required: ['percent'] },
    execute: ({ percent }, ctx) => {
      const input = $('[name="blind"]');
      return act(ctx, 'blinds', input, () => {
        input.value = String(Math.max(0, Math.min(100, Math.round(percent))));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return `blind ${input.value}% down`;
      });
    },
  },
  {
    name: 'choose_station',
    description: 'Choose what the speaker plays.',
    inputSchema: { type: 'object', properties: { station: { type: 'string', enum: STATIONS } }, required: ['station'] },
    execute: ({ station }, ctx) => {
      const select = $('[name="station"]');
      return act(ctx, 'music', select, () => {
        select.value = station;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        const p = $('#play');
        if (p.getAttribute('aria-pressed') === 'true') $('#playing').textContent = `Playing: ${select.selectedOptions[0].text}`;
        return `station ${select.selectedOptions[0].text}`;
      });
    },
  },
  {
    name: 'play_music',
    description: 'Start or stop the speaker.',
    inputSchema: { type: 'object', properties: { playing: { type: 'boolean' } }, required: ['playing'] },
    execute: ({ playing }, ctx) => {
      const b = $('#play');
      if ((b.getAttribute('aria-pressed') === 'true') === Boolean(playing)) return `already ${playing ? 'playing' : 'stopped'}`;
      return act(ctx, 'music', b, (hit) => { hit.click(); return b.getAttribute('aria-pressed') === 'true' ? 'playing' : 'stopped'; });
    },
  },
];
// #endregion tools

// #region words
/** The stand-in for a model: a pattern matcher that knows these five tools and nothing else. */
export function planFromWords(text) {
  const s = text.toLowerCase();
  const calls = [];
  const said = (re) => re.test(s);
  const onOff = (word) => {
    const m = s.match(new RegExp(`(?:turn |switch )?(on|off)?\\s*(?:the )?${word}(?: lights?)?\\s*(on|off)?`));
    if (!m || !(m[1] || m[2])) return null;
    return (m[1] || m[2]) === 'on';
  };
  for (const [key, word] of [['lamp', 'lamp'], ['ceiling', 'ceiling'], ['fairy', 'fairy']]) {
    const v = onOff(word);
    if (v !== null) calls.push({ tool: 'set_light', args: { light: key, on: v } });
  }
  if (said(/\b(all|every) lights? off|lights off|dark\b/) && !calls.length) for (const light of ['lamp', 'ceiling', 'fairy']) calls.push({ tool: 'set_light', args: { light, on: false } });
  if (said(/\blights on\b/) && !calls.length) for (const light of ['lamp', 'ceiling']) calls.push({ tool: 'set_light', args: { light, on: true } });
  const deg = s.match(/(\d{2})\s*(?:°|degrees?|c\b)/);
  if (deg) calls.push({ tool: 'set_temperature', args: { celsius: Number(deg[1]) } });
  else if (said(/warmer|cold|chilly/)) calls.push({ tool: 'set_temperature', args: { celsius: Number($('[name="temp"]').value) + 3 } });
  else if (said(/cooler|hot|warm in here/)) calls.push({ tool: 'set_temperature', args: { celsius: Number($('[name="temp"]').value) - 3 } });
  const blind = s.match(/blinds?\s*(?:to\s*)?(\d{1,3})\s*%?/);
  if (blind) calls.push({ tool: 'set_blind', args: { percent: Number(blind[1]) } });
  else if (said(/blinds? (down|closed?)|close the blinds?|lower the blinds?/)) calls.push({ tool: 'set_blind', args: { percent: 100 } });
  else if (said(/blinds? up|open the blinds?|raise the blinds?/)) calls.push({ tool: 'set_blind', args: { percent: 0 } });
  const station = s.match(/\b(lo-?fi|jazz|rain|news)\b/);
  if (station) calls.push({ tool: 'choose_station', args: { station: station[1].replace('-', '') } });
  if (said(/\b(pause|stop)\b.*\b(music|it|speaker|playing)\b|\bstop\b$|\bpause\b/)) calls.push({ tool: 'play_music', args: { playing: false } });
  else if (station || said(/\bplay\b|\bmusic\b/)) calls.push({ tool: 'play_music', args: { playing: true } });
  return calls;
}
// #endregion words

// #region model
export async function modelState() {
  if (!('LanguageModel' in globalThis)) return 'missing';
  try { return await LanguageModel.availability(); } catch (err) { return `error: ${err.message}`; }
}

/** Ask the built-in model for tool calls, constrained to a JSON schema so the answer can run as is. */
export async function planFromModel(text) {
  const session = await LanguageModel.create({
    initialPrompts: [{
      role: 'system',
      content: 'You control a room by calling tools. Tools:\n' +
        TOOLS.map((t) => `${t.name}: ${t.description} Arguments: ${JSON.stringify(t.inputSchema.properties)}`).join('\n') +
        '\nAnswer with the calls needed for the request, in order. Use only these tools.',
    }],
  });
  const schema = {
    type: 'object',
    properties: {
      calls: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            tool: { type: 'string', enum: TOOLS.map((t) => t.name) },
            light: { type: 'string', enum: Object.keys(LIGHTS) }, on: { type: 'boolean' },
            celsius: { type: 'number' }, percent: { type: 'number' },
            station: { type: 'string', enum: STATIONS }, playing: { type: 'boolean' },
          },
          required: ['tool'],
        },
      },
    },
    required: ['calls'],
  };
  try {
    const answer = JSON.parse(await session.prompt(text, { responseConstraint: schema }));
    return answer.calls.map(({ tool, ...args }) => ({ tool, args }));
  } finally {
    session.destroy?.();
  }
}
// #endregion model

// #region webmcp
/** Give the same tools to the browser's agent through WebMCP, when the browser has it. */
export function registerWebMCP(tools, ctx) {
  const mc = navigator.modelContext;
  if (!mc) return { how: '', error: 'navigator.modelContext is missing' };
  const wrapped = tools.map((t) => ({
    name: t.name, description: t.description, inputSchema: t.inputSchema,
    async execute(args) { return { content: [{ type: 'text', text: String(await t.execute(args ?? {}, ctx)) }] }; },
  }));
  try {
    if (typeof mc.registerTool === 'function') { for (const w of wrapped) mc.registerTool(w); return { how: `registerTool() × ${wrapped.length}` }; }
    if (typeof mc.provideContext === 'function') { mc.provideContext({ tools: wrapped }); return { how: `provideContext(), ${wrapped.length} tools` }; }
  } catch (err) { return { how: '', error: err.message }; }
  return { how: '', error: 'navigator.modelContext has neither registerTool() nor provideContext()' };
}
// #endregion webmcp
