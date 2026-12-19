#!/usr/bin/env node
// Asks the browser itself to autofill the forms on the autofill pages, through the DevTools protocol
// (Autofill.trigger), and writes what ended up in each field to tools/input-types/measured.json as the
// page's "note". The headless shell has no Autofill domain, so this uses the full Chromium build
// (channel "chromium") with the HTML-in-canvas flag switched on.
//
//   npm run build && (cd public && python3 -m http.server 8001) &
//   node tools/input-types/autofill.mjs
//
// The protocol can fill a card or an address. It can't fill a saved password or a one-time code, so the
// sign-in and code pages are not measured here: they need a real phone.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'measured.json');
const measured = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
const card = { number: '4242424242424242', name: 'Ada Lovelace', expiryMonth: '08', expiryYear: '2029', cvc: '123' };
const address = { fields: Object.entries({ NAME_FULL: 'Ada Lovelace', NAME_FIRST: 'Ada', NAME_LAST: 'Lovelace', ADDRESS_HOME_LINE1: '12 St James Square', ADDRESS_HOME_LINE2: 'Flat 3', ADDRESS_HOME_CITY: 'London', ADDRESS_HOME_STATE: 'Greater London', ADDRESS_HOME_ZIP: 'SW1Y 4JH', ADDRESS_HOME_COUNTRY: 'GB', PHONE_HOME_WHOLE_NUMBER: '+447700900123', EMAIL_ADDRESS: 'ada@example.com', COMPANY_NAME: 'Analytical Engines' }).map(([name, value]) => ({ name, value })) };
const RUNS = [
  ['autofill-card', [['pay', '#cc-number', { card }], ['payFields', '#pf-number', { card }], ['paySplit', '#ps-number', { card }]]],
  ['autofill-address', [['delivery', '#ad-line1', { address }], ['onebox', '#ob-street', { address }]]],
  ['autofill-sign-up', [['signup', '#su-name', { address }], ['profile', '#pf-given', { address }]]],
];
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-features=CanvasDrawElement', '--enable-blink-features=CanvasDrawElement'] });
const version = browser.version().split('.')[0];
const context = await browser.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 2 });
for (const [slug, forms] of RUNS) {
  const parts = [];
  for (const [form, selector, what] of forms) {
    const page = await context.newPage();
    await page.goto(`http://localhost:8001/input-types/${slug}.html`);
    await page.waitForTimeout(2500);
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable'); await cdp.send('Autofill.enable');
    if (what.address) await cdp.send('Autofill.setAddresses', { addresses: [what.address] });
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { node } = await cdp.send('DOM.describeNode', { nodeId });
    await cdp.send('Autofill.trigger', { fieldId: node.backendNodeId, ...what });
    await page.waitForTimeout(1200);
    const rows = await page.evaluate((id) => [...document.getElementById(id).elements].filter((e) => e.name && !/^(submit|checkbox)$/.test(e.type) && !/-country$/.test(e.name)).map((e) => ({ token: e.autocomplete, value: e.value.replace(/\n/g, ' / '), filled: e.matches(':autofill'), valid: e.validity.valid, drawnBy: e.closest('canvas-input, card-face')?.localName, marked: e.closest('canvas-input')?.state.autofilled ?? e.closest('card-face')?.hasAttribute('autofilled') })), form);
    const n = rows.filter((r) => r.filled).length;
    console.log(slug, form, `${n} of ${rows.length}`, JSON.stringify(rows.map((r) => [r.token, r.value, r.filled, r.marked])));
    const left = rows.filter((r) => !r.filled).map((r) => r.token);
    parts.push(`${form}: ${n} of ${rows.length} fields filled${left.length ? ` (left empty: ${left.join(', ')})` : ''}`);
    await page.close();
  }
  measured[slug] = { ...measured[slug], note: `Chromium ${version}'s own autofill, triggered through the DevTools protocol: ${parts.join('; ')}.` };
}
await browser.close();
await writeFile(file, JSON.stringify(measured, null, 1) + '\n');
