#!/usr/bin/env node
// Opens every page under /input-types/ in headless Chromium as a phone, lets its live checks run, and
// writes what they returned to tools/input-types/measured.json. build.mjs writes each page's Findings and
// the "result" of its page.json from that file, so the pages only say what a check produced.
//
//   npm run build && (cd public && python3 -m http.server 8001) &
//   node tools/input-types/measure.mjs            every type page and autofill page
//   node tools/input-types/measure.mjs date time  only these
//   node tools/input-types/build.mjs
//
// Needs Playwright with Chromium, like tools/jank/check.mjs.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPES, AUTOFILL, CONTROLS } from './types.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'measured.json');
const only = process.argv.slice(2);
const slugs = [...TYPES, ...AUTOFILL, ...CONTROLS].map((t) => t.slug).filter((s) => !only.length || only.includes(s));
const measured = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
const browser = await chromium.launch();
const date = new Date().toISOString().slice(0, 10);
let failed = 0;
for (const slug of slugs) {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:8001/input-types/${slug}.html?autochecks=1`);
  await page.waitForFunction(() => window.__results, null, { timeout: 60000 }).catch(() => errors.push('the checks did not finish'));
  const checks = await page.evaluate(() => (window.__results || []).map((r) => ({ name: r.name, ok: r.ok, detail: String(r.detail ?? '') })));
  const bad = checks.filter((c) => !c.ok).length;
  failed += bad + errors.length;
  console.log(`${slug}: ${checks.length - bad} of ${checks.length}${errors.length ? ` errors: ${errors.join(' | ')}` : ''}`);
  measured[slug] = { ...measured[slug], browser: browser.version().split('.')[0], date, checks };
  await context.close();
}
await browser.close();
await writeFile(file, JSON.stringify(measured, null, 1) + '\n');
process.exit(failed ? 1 : 0);
