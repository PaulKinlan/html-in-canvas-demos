#!/usr/bin/env node
// Writes the pages under public/input-types/ from the fragments in src/ and the notes in types.mjs:
//
//   public/input-types/<slug>.html and <slug>.page.json   one page per input type, and per autofill form
//   public/input-types/index.html                         the part between "types:start" and "types:end"
//
//   node tools/input-types/build.mjs            write the pages
//   node tools/input-types/build.mjs --check    exit 1 if a page on disk differs from what would be written
//
// A fragment (src/<slug>.html) holds the examples of one type as they are shown: the main example in a
// "t-<slug>-html" region, other uses in "t-<slug>-more", and the facts. Examples listed under `more` in
// types.mjs are added as a third block. measured.json (written by measure.mjs) holds what the live checks
// returned in the test browser, and the Findings of each page are written from it.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPES, AUTOFILL, GROUPS, CONTROLS } from './types.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '../../public/input-types');
const check = process.argv.includes('--check');
const read = (f) => readFile(f, 'utf8').catch(() => '');
const measured = JSON.parse((await read(path.join(here, 'measured.json'))) || '{}');
const ADDED = '2026-12-19';
const SOCIAL = /<!-- social:start[\s\S]*?<!-- social:end -->\n?/;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const indent = (s, n) => s.split('\n').map((l) => (l ? ' '.repeat(n) + l : l)).join('\n');

const BRAND_BAR = `  <!-- #region controls-html -->
  <div class="controls">
    <label>Brand <select id="brand">
      <option value="site">This site</option>
      <option value="hotel">Hotel</option>
      <option value="toy">Toy shop</option>
    </select></label>
    <label><input type="checkbox" id="drawn" checked> Draw in a canvas</label>
  </div>
  <!-- #endregion controls-html -->`;

function others(current) {
  const link = (slug, name) => `<li><a href="/input-types/${slug}.html"${slug === current ? ' aria-current="page"' : ''}>${name}</a></li>`;
  return `  <h2 id="others">The other pages</h2>
  <ul class="others">
    <li><a href="/input-types/">Overview</a></li>
${TYPES.map((t) => '    ' + link(t.slug, t.name)).join('\n')}
${AUTOFILL.map((t) => '    ' + link(t.slug, 'Autofill: ' + t.name.toLowerCase())).join('\n')}
${CONTROLS.map((t) => '    ' + link(t.slug, 'Borrowed: ' + t.name.toLowerCase())).join('\n')}
  </ul>`;
}
const tokenTable = (tokens) => tokens.length ? `  <div class="table-wrap"><table class="tokens">
    <thead><tr><th><code>autocomplete</code></th><th>Use it for</th></tr></thead>
    <tbody>
${tokens.map(([t, use]) => `      <tr><td>${t.split(', ').map((x) => `<code>${x}</code>`).join(', ')}</td><td>${use}</td></tr>`).join('\n')}
    </tbody>
  </table></div>` : '';

function findings(slug, extra = []) {
  const m = measured[slug];
  const when = m ? `Measured in headless Chromium ${m.browser} on ${m.date}. Not yet run on a phone.` : 'Not measured yet.';
  const lines = m ? m.checks.map((c) => `<li>${c.ok ? '' : 'Failed: '}${esc(c.name)}${c.detail ? `: ${esc(c.detail)}` : ''}.</li>`.replace(/\.\.<\/li>$/, '.</li>')) : [];
  return `  <h2 id="findings">Findings</h2>
  <p id="findings-when">${when}</p>
  <ul class="findings" id="findings-list">
${[...lines, ...extra.map((x) => `<li>${x}</li>`)].map((l) => '    ' + l).join('\n')}
  </ul>`;
}

async function shell({ slug, title, crumb, lede, body, after, scripts, old }) {
  const social = SOCIAL.exec(old)?.[0] ?? '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${plain(title)}</title>
${social}<link rel="stylesheet" href="/shared/style.css">
<link rel="stylesheet" href="/input-types/pages.css">
</head>
<body>
<script src="/shared/nav.js"></script>
<main class="type-page">
  <div id="support"></div>
  <p class="crumb"><a href="/input-types/">Every input type</a> / ${crumb}</p>
  <h1>${title}</h1>
  <p class="lede">${lede}</p>

${BRAND_BAR}

  <div id="brandRoot" class="brand-site">
${body}
  </div>

${after}

  <h2 id="checks">Live checks</h2>
  <p>Each check builds its own copy of the fields in a corner of the window and removes it after. None of them touches the fields above. Pixels are read from a copy made with <code>drawImage()</code>.</p>
  <table class="results"><tbody id="tests"></tbody></table>

${findings(slug)}

${others(slug)}
</main>
${scripts}
</body>
</html>
`;
}

// The copy of the examples that the live checks mount: ids changed so they can't clash with the page.
function fixtures(html) {
  const blocks = [...html.matchAll(/<canvas-input[\s\S]*?<\/canvas-input>/g)].map((m) => m[0]).filter((b) => !/type="(submit|reset|button|image)"|<button/.test(b)).slice(0, 6);
  return blocks.join('\n').replace(/\b(id|for|list)="([^"]+)"/g, '$1="fx-$2"').replace(/\bname="([^"]+)"/g, 'name="fx-$1"').replace(/ slot="note">[\s\S]*?<\/span>/g, ' slot="note"></span>');
}

const pages = {};

// One page per type
for (const t of TYPES) {
  let frag = await read(path.join(here, 'src', `${t.slug}.html`));
  if (!frag) throw new Error(`no fragment for ${t.slug}`);
  // Controls copied from other platforms: after the first example, before the other uses.
  if (t.pro?.length) {
    const block = `<h4 class="more-h pro-h">Borrowed from other platforms</h4>
<div class="demo">
  <!-- #region t-${t.slug}-pro -->
${indent(t.pro.map(([from, html]) => `<p class="from">${from}</p>\n${html}`).join('\n'), 2)}
  <!-- #endregion t-${t.slug}-pro -->
</div>
<p class="go">${CONTROLS.filter((c) => c.take.some(([slug]) => slug === t.slug)).map((c) => `<a href="/input-types/${c.slug}.html">${c.name}: more uses and how it works</a>`).join(' · ')}</p>
`;
    const at = frag.indexOf('<h4 class="more-h">'), code = frag.indexOf('<details class="show-code">');
    const cut = at !== -1 ? at : code !== -1 ? code : frag.length;
    frag = frag.slice(0, cut) + block + frag.slice(cut);
    const items = [`  <li data-code="#t-${t.slug}-pro"><b>The markup of the borrowed controls.</b></li>`, ...(t.proCode || []).map(([ref, what]) => `  <li data-code="${ref}"><b>${what}</b></li>`)].join('\n');
    if (frag.includes('</ol></details>')) frag = frag.replace('</ol></details>', `${items}\n</ol></details>`);
    else frag += `<details class="show-code"><summary>Show the code</summary><ol>\n${items}\n</ol></details>\n`;
  }
  if (t.more.length) {
    const block = `<h4 class="more-h">More uses</h4>
<div class="demo">
  <!-- #region t-${t.slug}-extra -->
${indent(t.more.join('\n'), 2)}
  <!-- #endregion t-${t.slug}-extra -->
</div>
`;
    const at = frag.indexOf('<details class="show-code">');
    if (at === -1) frag = frag + block + `<details class="show-code"><summary>Show the code</summary><ol>\n  <li data-code="#t-${t.slug}-extra"><b>The markup of the examples above.</b></li>\n</ol></details>\n`;
    else {
      frag = frag.slice(0, at) + block + frag.slice(at);
      frag = frag.replace('</ol></details>', `  <li data-code="#t-${t.slug}-extra"><b>The markup of the last set.</b></li>\n</ol></details>`);
    }
  }
  const isForm = t.slug === 'buttons';
  const body = isForm ? indent(frag.trimEnd(), 2) : `  <div class="types">
    <section class="type" id="t-${t.slug}">
${indent(frag.trimEnd(), 4)}
    </section>
  </div>`;
  const n = (frag.match(/<canvas-input/g) || []).length;
  const group = GROUPS.find(([k]) => k === t.group)[1];
  const lede = t.slug === 'hidden'
    ? `This is the one type the canvas can't do anything with, so this page is short. It's one of the pages that go with <a href="/input-types/">the catalogue of every input type</a>.`
    : `I wanted one page for each input type with as many real uses as I could think of, what the type is meant for, and where people give up on it. This one has ${n} ${isForm ? 'controls in one form' : 'examples'}. Every one is the native input, drawn in a canvas by <code>&lt;canvas-input&gt;</code>, with the extra UI that form libraries usually replace it to get.`;
  const after = `  <h2 id="intent">What the type is for</h2>
  <p>${t.intent}</p>

  <h2 id="limits">Where it falls short</h2>
  <ul class="limits">
${t.limits.map((l) => `    <li>${l}</li>`).join('\n')}
  </ul>
${t.tokens.length ? `
  <h2 id="autofill">Autofill</h2>
  <p>The <code>autocomplete</code> values that go with this type. The input is a child of the page's own form, so the browser fills it as it would any other, and a filled field is drawn with a tint and a bar on its left edge. <a href="/input-types/autofill-sign-in.html">The autofill pages</a> have whole forms.</p>
${tokenTable(t.tokens)}
` : ''}
  <h2 id="how">How it works</h2>
  <ul>
    <li>Each example is a native input (or a fieldset of them) inside <code>&lt;canvas-input&gt;</code>. The element has a shadow root with one drawable 2D canvas, and the input is slotted into it, so it's drawn by <code>drawElementImage()</code> and never leaves the page's form.</li>
    <li>What's added is picked from the input's own attributes: its <code>type</code>, <code>autocomplete</code>, <code>min</code>, <code>max</code>, <code>step</code>, <code>maxlength</code> and a few <code>data-</code> attributes. Buttons and lists that the extra UI needs are real elements in the same canvas.</li>
    <li>Colours, corner radius and font come from CSS custom properties on the page, which is what the Brand menu changes. <a href="/input-types/#how">The overview</a> has the whole description and the code of the component.</li>
  </ul>`;
  const scripts = `<template id="fixtures">
${fixtures(frag)}
</template>
<script type="module">
  import { banner } from '/shared/support.js';
  import '/lib/canvas-input.js';
  import '/input-types/wire.js';
  banner();
</script>
<script type="module" src="/input-types/type-checks.js"></script>`;
  const file = path.join(out, `${t.slug}.html`);
  pages[file] = await shell({ slug: t.slug, title: t.title.replace(/input type=([\w-]+)/, '<code>type="$1"</code>').replace(/^<code>/, 'input <code>'), crumb: group, lede, body, after, scripts, old: await read(file) });
  const m = measured[t.slug];
  pages[path.join(out, `${t.slug}.page.json`)] = JSON.stringify({
    group: 'forms', added: ADDED, order: 16,
    title: plain(t.title),
    blurb: `${n} uses of <code>${esc(t.name)}</code> as native inputs drawn in a canvas, what the type is for, where people give up on it${t.tokens.length ? ' and the autocomplete values that go with it' : ''}.`,
    tags: ['input type', t.name, 'form controls', 'canvas-input'],
    question: `How many real uses of ${esc(t.name)} can keep the native input and still get the UI a form library would add?`,
    result: m ? `${m.checks.filter((c) => c.ok).length} of ${m.checks.length} live checks pass in headless Chromium ${m.browser} (${m.date}). Not yet run on a phone.` : 'Not measured yet.',
    first: ['/input-types/'],
    api: ['drawElementImage()', 'paint', 'shadow DOM slot in a drawable canvas'],
  }, null, 2) + '\n';
}

// One page per autofill form
for (const t of AUTOFILL) {
  const frag = await read(path.join(here, 'src', `${t.slug}.html`));
  const regions = [...frag.matchAll(/#region ([\w-]+)/g)].map((m) => m[1]);
  const body = indent(frag.trimEnd(), 2);
  const card = t.slug === 'autofill-card';
  const after = `  <details class="show-code"><summary>Show the code</summary><ol>
${regions.map((r) => `    <li data-code="#${r}"><b>The markup of the form "${plain(new RegExp(`#region ${r} -->[\\s\\S]*?<h3>([^<]*)`).exec(frag)?.[1] ?? r)}".</b></li>`).join('\n')}
${card ? `    <li data-code="/lib/card-face.js#build"><b>The fields are moved onto two faces of one canvas.</b></li>
    <li data-code="/lib/card-face.js#paint"><b>One paint of the card.</b></li>
    <li data-code="/lib/card-face.js#inputs"><b>Grouping the number and shortening the expiry.</b></li>
` : ''}    <li data-code="/lib/canvas-input.js#autofill"><b>How a field knows the browser filled it.</b></li>
    <li data-code="/input-types/autofill-log.js#log"><b>The table of what was filled.</b></li>
    <li data-code="/input-types/autofill-page.js#page"><b>This page's script.</b></li>
  </ol></details>

  <h2 id="autofill">The autocomplete values</h2>
${tokenTable(t.tokens)}

  <h2 id="how">How it works</h2>
  <ul>
${t.notes.map((l) => `    <li>${l}</li>`).join('\n')}
    <li>A field the browser filled matches <code>:autofill</code> until it's edited. The canvas reads that at each paint and draws the filled state itself.</li>
    <li>The forms aren't sent anywhere. Submit shows the names that would have gone, with the secret values masked.</li>
  </ul>`;
  const scripts = `<template id="fixtures">
${fixtures(frag)}
</template>
<script type="module">
  import { banner } from '/shared/support.js';
  import '/lib/canvas-input.js';
${card ? "  import '/lib/card-face.js';\n" : ''}  import '/input-types/wire.js';
  import '/input-types/autofill-page.js';
  banner();
</script>
<script type="module" src="/input-types/type-checks.js"></script>`;
  const file = path.join(out, `${t.slug}.html`);
  pages[file] = await shell({ slug: t.slug, title: t.title, crumb: 'Autofill', lede: t.lede, body, after, scripts, old: await read(file) });
  const m = measured[t.slug];
  pages[path.join(out, `${t.slug}.page.json`)] = JSON.stringify({
    group: 'forms', added: ADDED, order: 17,
    title: t.title,
    blurb: plain(t.lede).split('. ').slice(0, 2).join('. ') + '.',
    tags: ['autofill', 'autocomplete', t.name.toLowerCase(), 'form controls', 'canvas-input'],
    question: `Does the browser's autofill still work when the ${t.name.toLowerCase()} form is drawn by a canvas?`,
    result: m ? `${m.checks.filter((c) => c.ok).length} of ${m.checks.length} live checks pass in headless Chromium ${m.browser} (${m.date}).${m.note ? ' ' + m.note : ''} Not yet run on a phone.` : 'Not measured yet.',
    first: ['/input-types/'],
    api: ['drawElementImage()', 'paint', ':autofill', 'autocomplete'],
  }, null, 2) + '\n';
}

// One page per control borrowed from another platform
for (const c of CONTROLS) {
  const taken = c.take.map(([slug, i]) => TYPES.find((t) => t.slug === slug).pro[i]);
  const frag = `<h3>${c.name}</h3>
<div class="demo">
  <!-- #region c-main -->
${indent(taken.map(([, html]) => html).join('\n'), 2)}
  <!-- #endregion c-main -->
</div>
${c.more.length ? `<h4 class="more-h">Other uses</h4>
<div class="demo">
  <!-- #region c-more -->
${indent(c.more.join('\n'), 2)}
  <!-- #endregion c-more -->
</div>
` : ''}<details class="show-code"><summary>Show the code</summary><ol>
  <li data-code="#c-main"><b>The markup of the example above.</b></li>
${c.more.length ? '  <li data-code="#c-more"><b>The markup of the other uses.</b></li>\n' : ''}${c.code.map(([ref, what]) => `  <li data-code="${ref}"><b>${what}</b></li>`).join('\n')}
  <li data-code="/lib/canvas-input.js#paint"><b>One paint of the wrapper: the kind draws under and over the layout.</b></li>
</ol></details>`;
  const body = `  <div class="types">
    <section class="type" id="c-${c.slug.replace('control-', '')}">
${indent(frag.trimEnd(), 4)}
    </section>
  </div>`;
  const typeLinks = c.types.map((s) => `<a href="/input-types/${s}.html">${esc(TYPES.find((t) => t.slug === s).name)}</a>`).join(', ');
  const after = `  <h2 id="from">Where it comes from</h2>
  <p>${c.from}</p>

  <h2 id="kept">What stays native</h2>
  <p>${c.kept}</p>
  <p>You ask for it with ${c.ask}. With no canvas the wrapper shows the browser's own control. The type ${c.types.length > 1 ? 'pages are' : 'page is'} ${typeLinks}.</p>

  <h2 id="how">How it works</h2>
  <ul>
${c.how.map((l) => `    <li>${l}</li>`).join('\n')}
    <li>Colours, corner radius and font come from CSS custom properties on the page, which is what the Brand menu changes. <a href="/input-types/#how">The overview</a> has the code of the component.</li>
  </ul>

  <h2 id="phone">Not verified</h2>
  <p>I've only run this in the test browser, with touch events sent by a script. These need a phone:</p>
  <ul>
${c.phone.map((l) => `    <li>${l}.</li>`).join('\n')}
  </ul>`;
  const scripts = `<template id="fixtures">
${fixtures(frag)}
</template>
<script type="module">
  import { banner } from '/shared/support.js';
  import '/lib/canvas-input.js';
  import '/input-types/wire.js';
  banner();
</script>
<script type="module" src="/input-types/type-checks.js"></script>`;
  const file = path.join(out, `${c.slug}.html`);
  const title = c.title.replace(/input type=([\w-]+)/, 'input <code>type="$1"</code>');
  pages[file] = await shell({ slug: c.slug, title, crumb: 'Borrowed from other platforms', lede: c.lede, body, after, scripts, old: await read(file) });
  const m = measured[c.slug];
  pages[path.join(out, `${c.slug}.page.json`)] = JSON.stringify({
    group: 'forms', added: ADDED, order: 18,
    title: plain(c.title),
    blurb: plain(c.lede).split('. ').slice(0, 2).join('. ').replace(/\.$/, '') + '.',
    tags: ['form controls', c.name.toLowerCase(), ...c.types.map((s) => `input type ${s}`), 'canvas-input'],
    question: `Can ${c.name.toLowerCase() === 'wheels' ? 'rolling wheels' : c.name.toLowerCase().replace(/^(pin)/, 'a PIN').replace(/^(?!a |slide|filter|faces)/, 'a ')} be built on the native input that holds the value?`,
    result: m ? `${m.checks.filter((x) => x.ok).length} of ${m.checks.length} live checks pass in headless Chromium ${m.browser} (${m.date}). Not yet run on a phone.` : 'Not measured yet.',
    first: ['/input-types/'],
    api: ['drawElementImage()', 'paint', 'shadow DOM slot in a drawable canvas'],
  }, null, 2) + '\n';
}

// The overview: each type's main example, and a link to its page
{
  const file = path.join(out, 'index.html');
  const old = await read(file);
  const a = old.indexOf('<!-- types:start'), b = old.indexOf('<!-- types:end -->');
  if (a === -1 || b === -1) throw new Error('index.html has no types:start and types:end comments');
  let block = '<!-- types:start (written by tools/input-types/build.mjs from tools/input-types/src/; do not edit) -->\n';
  for (const [key, title] of GROUPS) {
    const inGroup = TYPES.filter((t) => t.group === key);
    if (key === 'buttons') {
      const frag = await read(path.join(here, 'src', 'buttons.html'));
      block += `  <h2 id="buttons">${title}</h2>
  <p>The last four types are buttons, so they're in a form with fields that need filling in. Try to book with it empty: every field that fails shakes and says why, without the browser's bubble. The promo code is checked by an async function that takes a second (it accepts SPRING). The send is pretend: it waits two seconds. <a href="/input-types/buttons.html">The buttons have a page of their own</a>.</p>
${indent(frag.replace(/\n\s*<div class="facts">[\s\S]*?<\/div>\n\s*<\/div>(?=\n\s*<\/section>)/g, '').trimEnd(), 2)}\n`;
      continue;
    }
    block += `  <h2 id="${key}">${title}</h2>\n  <div class="types">\n`;
    for (const t of inGroup) {
      const frag = await read(path.join(here, 'src', `${t.slug}.html`));
      const cut = Math.min(...['<h4 class="more-h">', '<details class="show-code">', '<div class="facts">'].map((s) => frag.indexOf(s)).filter((i) => i !== -1));
      const head = frag.slice(0, cut).trimEnd();
      const n = (frag.match(/<canvas-input/g) || []).length + t.more.length + (t.pro?.length || 0);
      block += `    <section class="type" id="t-${t.slug}">
${indent(head, 4)}
      <p class="go"><a href="/input-types/${t.slug}.html">${t.slug === 'hidden' ? 'Why there\'s nothing to draw' : `All ${n} examples of ${esc(t.name)}, where it falls short${t.tokens.length ? ' and its autofill values' : ''}`}</a></p>
    </section>\n`;
    }
    block += '  </div>\n\n';
  }
  pages[file] = old.slice(0, a) + block + '  ' + old.slice(b);
}

let changed = 0;
for (const [file, text] of Object.entries(pages)) {
  if ((await read(file)) === text) continue;
  changed++;
  if (check) console.log(`differs: ${path.relative(process.cwd(), file)}`);
  else await writeFile(file, text);
}
console.log(`${Object.keys(pages).length} files, ${changed} ${check ? 'differ' : 'written'}`);
if (check && changed) process.exit(1);
