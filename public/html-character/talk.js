// talk.js: where Moss's replies come from, and how they are streamed into the bubble.
//
// Two sources, and the page says which one is answering:
//   * the browser's built-in language model (the Prompt API, LanguageModel), streamed
//     with promptStreaming(), where the browser has it and the model is ready;
//   * a written dialogue, played out in small uneven pieces the size of model tokens,
//     with a word matcher for typed lines.
// Both end up as text chunks written into Element.streamAppendHTML(), which parses
// HTML as it arrives and sanitises it on the way in.

// #region sanitizer
// The default sanitizer keeps text and formatting but drops every form control
// (measured: <select>, <option>, <button>, <input>, <form> and <label> all go). The
// character's whole point is handing over controls, so the page names what it keeps.
// Event handler attributes, <script> and javascript: URLs are still removed.
export const KEEP_ELEMENTS = ['p', 'b', 'em', 'strong', 'ul', 'ol', 'li', 'br', 'span', 'div', 'h3', 'a',
  'form', 'label', 'select', 'option', 'button', 'input', 'output'];
export const KEEP_ATTRIBUTES = ['class', 'href', 'type', 'name', 'value', 'for', 'id', 'checked', 'disabled', 'selected', 'aria-label'];

export function replySanitizer() {
  if (typeof Sanitizer !== 'function') return null;
  const s = new Sanitizer();
  for (const el of KEEP_ELEMENTS) s.allowElement(el);
  for (const at of KEEP_ATTRIBUTES) s.allowAttribute(at);
  s.setDataAttributes(true);
  return s;
}

/** A writer that appends sanitised HTML to `el` as chunks arrive, or null without the API. */
export function openStream(el) {
  if (!('streamAppendHTML' in Element.prototype)) return null;
  const sanitizer = replySanitizer();
  const stream = sanitizer ? el.streamAppendHTML({ sanitizer }) : el.streamAppendHTML();
  return stream.getWriter();
}
// #endregion sanitizer

// ------------------------------------------------------------------ what Moss can hand over

export const SHOP = `<form class="give shop" data-give="shop" aria-label="Moss's stall">
<h3>Moss's stall</h3>
<label>What would you like?
<select name="goods">
<option value="lantern">Paper lantern, 3 coins</option>
<option value="candle">Beeswax candle, 1 coin</option>
<option value="chestnuts">Roasted chestnuts, 2 coins</option>
</select></label>
<button type="submit">Buy</button>
<output name="said"></output>
</form>`;

export const QUEST = `<div class="give quest" data-give="quest">
<h3>Light the lane</h3>
<ul>
<li><label><input type="checkbox" name="lantern"> Buy a paper lantern</label></li>
<li><label><input type="checkbox" name="map"> Take the map of the lanes</label></li>
<li><label><input type="checkbox" name="bridge"> Find the old bridge on the map</label></li>
</ul>
</div>`;

export const MAP = `<div class="give map" data-give="map">
<h3>The lanes</h3>
<div class="lanes">
<button type="button" class="place c1 r3" data-place="stall">Moss's stall</button>
<button type="button" class="place c3 r1" data-place="well">The well</button>
<button type="button" class="place c2 r2" data-place="bakery">Bakery</button>
<button type="button" class="place c4 r3" data-place="bridge">Old bridge</button>
</div>
</div>`;

const said = (text, say) => `<button type="button" data-say="${say}">${text}</button>`;
const choices = (...b) => `<span class="choices">${b.join('')}</span>`;

// #region script
/** The written dialogue. Each line is HTML, streamed exactly as a model's reply would be. */
export const SCRIPT = {
  hello: `<p>Evening! I'm <b>Moss</b>. I keep the lanterns on this lane lit, or I try to.</p>
<p>Everything I say to you is real HTML, so you can select it, and anything I hand you keeps working.</p>
${choices(said('What do you sell?', 'shop'), said('Any work going?', 'quest'), said('Where am I?', 'map'))}`,
  shop: `<p>Lanterns, candles, and chestnuts for the walk home. Here, have a look:</p>
${SHOP}
${choices(said('Any work going?', 'quest'), said('Goodbye', 'bye'))}`,
  quest: `<p>The lamps on the old bridge went out last winter. If you light them, the lane is yours to name.</p>
${QUEST}
<p>You'll want a <em>paper lantern</em> and the <a href="#map">map of the lanes</a>.</p>
${choices(said('Show me the stall', 'shop'), said('Show me the map', 'map'))}`,
  map: `<p>You're at the bottom of the night market. Take this, I drew it myself:</p>
${MAP}
${choices(said('What do you sell?', 'shop'), said('Any work going?', 'quest'))}`,
  bought: `<p>A fine choice. Mind the wax.</p>${choices(said('Any work going?', 'quest'), said('Show me the map', 'map'))}`,
  broke: `<p>You're a coin or two short. Try the chestnuts?</p>${choices(said('Show me the stall', 'shop'))}`,
  bridge: `<p>That's the one! Light it with the lantern and come back.</p>${choices(said('Thanks, Moss', 'bye'))}`,
  done: `<p><b>The bridge is lit.</b> You did it. I'll paint your name on the sign tomorrow.</p>${choices(said('Start again', 'hello'))}`,
  bye: `<p>Mind the cobbles on your way.</p>${choices(said('Hello again', 'hello'))}`,
  lost: `<p>I didn't catch that. I can sell you something, find you work, or show you the way.</p>
${choices(said('What do you sell?', 'shop'), said('Any work going?', 'quest'), said('Where am I?', 'map'))}`,
};

/** The word matcher used for typed lines when no model is answering. */
export function matchLine(text) {
  const t = text.toLowerCase();
  if (/\b(buy|sell|shop|wares|lantern|candle|chestnut|price|cost)/.test(t)) return 'shop';
  if (/\b(work|job|quest|help|task|bridge|lamp)/.test(t)) return 'quest';
  if (/\b(where|map|way|lost|direction|lane)/.test(t)) return 'map';
  if (/\b(bye|later|thanks|thank)/.test(t)) return 'bye';
  if (/\b(hi|hello|hey|evening)/.test(t)) return 'hello';
  return 'lost';
}

/** Play a written line as uneven chunks, like tokens from a model. Splits inside tags too. */
export async function* scripted(html, { speed = 1 } = {}) {
  let i = 0;
  let seed = html.length;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  while (i < html.length) {
    const n = 3 + Math.floor(rand() * 9);
    yield html.slice(i, i + n);
    i += n;
    await new Promise((r) => setTimeout(r, (12 + rand() * 26) / speed));
  }
}
// #endregion script

// #region model
const SYSTEM = `You are Moss, who keeps a lantern stall at a night market. You speak to one visitor.
Reply with HTML only, never Markdown. Use two or three short sentences in <p> elements.
You may use <b>, <em>, <ul> and <li>. End every reply with two or three suggested things the
visitor could say next, each written as <button type="button" data-say="shop|quest|map|bye">words</button>,
inside one <span class="choices">.
If the visitor wants to buy something, include this form exactly, once: ${SHOP.replace(/\n/g, '')}
If the visitor asks for work, include this exactly, once: ${QUEST.replace(/\n/g, '')}
If the visitor asks the way, include this exactly, once: ${MAP.replace(/\n/g, '')}`;

/** 'available', 'downloadable', 'downloading', 'unavailable' or 'missing'. Never hangs. */
export async function modelState() {
  if (typeof LanguageModel === 'undefined') return 'missing';
  try {
    return await Promise.race([
      LanguageModel.availability({ expectedOutputs: [{ type: 'text', languages: ['en'] }] }),
      new Promise((r) => setTimeout(() => r('no answer in 3 s'), 3000)),
    ]);
  } catch (err) {
    return `error: ${err.message}`;
  }
}

let session = null;
/** Stream the model's reply to `line` as text chunks. */
export async function* fromModel(line) {
  session ??= await LanguageModel.create({
    initialPrompts: [{ role: 'system', content: SYSTEM }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
  });
  for await (const chunk of session.promptStreaming(line)) yield chunk;
}
// #endregion model
