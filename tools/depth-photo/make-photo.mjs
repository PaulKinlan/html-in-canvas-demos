#!/usr/bin/env node
// node tools/depth-photo/make-photo.mjs
//
// Makes public/depth-photo/photo.jpg and public/depth-photo/depth.png for /depth-photo/: a courtyard
// rendered with three.js from tools/depth-photo/scene.html, and its true depth as a 16-bit
// disparity map (red is the high byte, green the low byte; 65535 is near, 1.5 m, and 0 is far,
// 14 m or more), the same shape of answer a depth model gives. The page compares a model's guess with this. Needs Playwright's Chromium.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? 'tools/depth-photo/scene.html' : req.url.startsWith('/vendor/') ? `public${req.url}` : null;
  if (!path) { res.writeHead(404); return res.end(); }
  try { res.writeHead(200, { 'content-type': extname(path) === '.html' ? 'text/html' : 'text/javascript' }); res.end(await readFile(join(root, path))); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 768, height: 512 } });
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.ready);
for (const [kind, file] of [['photo', 'photo.jpg'], ['depth', 'depth.png']]) {
  const url = await page.evaluate((k) => window.render(k), kind);
  await writeFile(join(root, 'public/depth-photo', file), Buffer.from(url.split(',')[1], 'base64'));
}
console.log(JSON.stringify(await page.evaluate(() => window.meta)));
await browser.close();
server.close();
