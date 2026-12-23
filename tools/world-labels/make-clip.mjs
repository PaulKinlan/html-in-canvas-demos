#!/usr/bin/env node
// node tools/world-labels/make-clip.mjs
//
// Makes public/world-labels/clip.webm and public/world-labels/truth.json for /world-labels/.
// The clip stands in for a recorded world-model video: eight seconds of a harbour street at
// golden hour, rendered from tools/world-labels/scene.html with three.js, one frame at a time,
// then softened and grained with ffmpeg so it doesn't look like clean 3D. Because the scene is
// known, truth.json records where each labelled thing is in every frame, which the page uses
// to measure its tracker. Needs Playwright's Chromium and ffmpeg with libvpx-vp9.
import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../', import.meta.url));
const FPS = 30, T = 8;
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? 'tools/world-labels/scene.html' : req.url.startsWith('/vendor/') ? `public${req.url}` : null;
  if (!path) { res.writeHead(404); return res.end(); }
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }); res.end(await readFile(join(root, path))); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(`http://localhost:${port}/`);
await page.waitForFunction(() => window.ready);
const dir = await mkdtemp(join(tmpdir(), 'world-labels-'));
const truth = { fps: FPS, width: 640, height: 360, frames: [] };
for (let i = 0; i < FPS * T; i++) {
  const pts = await page.evaluate((t) => window.frameAt(t), i / FPS);
  truth.frames.push(pts);
  const jpg = await page.evaluate(() => document.getElementById('c').toDataURL('image/jpeg', 0.95));
  await writeFile(join(dir, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(jpg.split(',')[1], 'base64'));
}
await browser.close();
server.close();
const out = join(root, 'public/world-labels/clip.webm');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.jpg'),
  '-vf', 'gblur=sigma=0.6,noise=alls=7:allf=t,eq=saturation=1.08:contrast=1.03,vignette=PI/5',
  '-c:v', 'libvpx-vp9', '-b:v', '1400k', '-g', '30', '-pix_fmt', 'yuv420p', '-an', out], { stdio: 'inherit' });
await writeFile(join(root, 'public/world-labels/truth.json'), JSON.stringify(truth));
await rm(dir, { recursive: true });
console.log(`wrote ${out} and truth.json (${truth.frames.length} frames)`);
