#!/usr/bin/env node
// Captures 1200x630 social/digest JPEG cards (public/<name>/social.jpg) using a
// local Google Chrome Canary binary over raw CDP (no Playwright dependency).
// Mirrors tools/social/capture.mjs flags and card layout pixel-for-pixel, with
// experimental CanvasDrawElement features enabled so canvas stages render live.
//
//   node tools/social/capture-canary.mjs                 # every page lacking social.jpg
//   node tools/social/capture-canary.mjs /subscribe/     # specific page(s)
//   node tools/social/capture-canary.mjs --all           # replace all pictures
//   node tools/social/capture-canary.mjs --jobs 4        # worker concurrency (default 4)

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../site/build.mjs';
import { repoRoot } from '../site/pages.mjs';
import { SITE, imageFileFor, plainText } from './meta.mjs';

const DEFAULT_CHROME = '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary';
const root = path.join(repoRoot, 'public');

const argv = process.argv.slice(2);
const opt = { pages: [], all: false, card: false, top: false, out: null, jobs: 4, wait: 2500, chrome: DEFAULT_CHROME };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--all') opt.all = true;
  else if (a === '--card') opt.card = true;
  else if (a === '--top') opt.top = true;
  else if (a === '--out') opt.out = path.resolve(argv[++i]);
  else if (a === '--jobs') opt.jobs = Math.max(1, +argv[++i] || 4);
  else if (a === '--wait') opt.wait = Math.max(0, +argv[++i] || 2500);
  else if (a === '--chrome') opt.chrome = argv[++i];
  else if (a.startsWith('/')) opt.pages.push(a);
  else {
    console.error(`Unknown option ${a}`);
    process.exit(2);
  }
}

const W = 1200;
const H = 630;
const SCALE = 1.2;
const BAND = 104;
const VIEW = { width: Math.round(W / SCALE), height: Math.round(H / SCALE) };

const MIME = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  wasm: 'application/wasm',
  webm: 'video/webm',
  mp4: 'video/mp4',
  woff2: 'font/woff2',
};

function serveStatic() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      try {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (p.endsWith('/')) p += 'index.html';
        const file = path.join(root, p);
        if (!file.startsWith(root)) throw new Error('outside root');
        const body = await readFile(file);
        res.writeHead(200, {
          'content-type': MIME[path.extname(file).slice(1)] ?? 'application/octet-stream',
          'access-control-allow-origin': '*',
          'cache-control': 'no-store',
        });
        res.end(body);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function cardHtml({ title, question, shot }) {
  const body = shot
    ? `<img id="shot" src="data:image/png;base64,${shot}">`
    : `<div class="q"><p class="label">${question ? 'Question' : 'Experiment'}</p><p class="text">${esc(question || title)}</p></div>`;
  return `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #f6f4ef; font-family: system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
  #shot { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; object-fit: cover; object-position: top; }
  .q { position: absolute; left: 72px; right: 72px; top: 0; height: ${H - BAND}px; display: flex; flex-direction: column; justify-content: center; }
  .q .label { margin: 0 0 18px; font: 600 22px ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0.08em; text-transform: uppercase; color: #d2491f; }
  .q .text { margin: 0; font-size: 46px; line-height: 1.22; letter-spacing: -0.02em; color: #1d1c1a; text-wrap: balance; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
  .band { position: absolute; left: 0; right: 0; bottom: 0; height: ${BAND}px; box-sizing: border-box; padding: 0 40px; display: flex; align-items: center; gap: 32px; background: #161514; color: #eeebe5; border-top: 4px solid #ff7a4d; }
  .band .t { flex: 1; min-width: 0; font-size: 40px; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .band .s { flex: none; font: 22px ui-monospace, Menlo, Consolas, monospace; color: #a19c93; }
  </style>${body}<div class="band"><div class="t" style="font-size:${title.length <= 34 ? 40 : title.length <= 44 ? 32 : 27}px">${esc(title)}</div><div class="s">${SITE.host}</div></div>`;
}

function findStageFn() {
  const found = [];
  const walk = (node) => {
    for (const el of node.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      if (el.localName !== 'canvas') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 240 || r.height < 120) continue;
      if (r.right <= 0 || r.left >= innerWidth || r.top + scrollY < 0) continue;
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
      if (el.closest('#site-nav, details:not([open])')) continue;
      found.push({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
    }
  };
  walk(document);
  found.sort((a, b) => a.y - b.y);
  return found[0] ?? null;
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else p.resolve(msg.result);
      } else if (msg.method) {
        const key = `${msg.sessionId || ''}:${msg.method}`;
        const set = this.listeners.get(key);
        if (set) for (const fn of set) fn(msg.params);
      }
    });
  }

  send(method, params = {}, sessionId = undefined, timeoutMs = 30000) {
    const id = this.nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ws.send(JSON.stringify(payload));
    });
  }

  once(method, sessionId = '', timeoutMs = 30000) {
    const key = `${sessionId}:${method}`;
    return new Promise((resolve, reject) => {
      let set = this.listeners.get(key);
      if (!set) {
        set = new Set();
        this.listeners.set(key, set);
      }
      const timer = setTimeout(() => {
        set.delete(handler);
        reject(new Error(`Event timeout waiting for ${method}`));
      }, timeoutMs);
      const handler = (params) => {
        clearTimeout(timer);
        set.delete(handler);
        resolve(params);
      };
      set.add(handler);
    });
  }
}

async function launchChrome(chromePath) {
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'hic-social-canary-'));
  const proc = spawn(
    chromePath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--enable-experimental-web-platform-features',
      '--enable-features=CanvasDrawElement',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not print DevTools WebSocket URL')), 15000);
    proc.stderr.on('data', (chunk) => {
      buf += chunk.toString();
      const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${buf}`));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', (e) => reject(new Error(`WebSocket error: ${e.message || e}`)), { once: true });
  });

  return {
    cdp: new CdpClient(ws),
    async close() {
      try { ws.close(); } catch {}
      try { proc.kill('SIGTERM'); } catch {}
      await new Promise((r) => setTimeout(r, 250));
      try { proc.kill('SIGKILL'); } catch {}
      await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function evalJs(cdp, sid, expr) {
  const res = await cdp.send(
    'Runtime.evaluate',
    { expression: expr, awaitPromise: true, returnByValue: true },
    sid,
  );
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.text || 'Evaluation failed');
  }
  return res.result?.value;
}

async function capturePage(cdp, base, page) {
  const title = plainText(page.title || page.href);
  const question = plainText(page.question || page.blurb || '');
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: false });
  let shot = null;
  let note = 'title card';

  try {
    if (!opt.card) {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId: sid } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await cdp.send('Page.enable', {}, sid);
      await cdp.send('Runtime.enable', {}, sid);
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: VIEW.width,
        height: VIEW.height,
        deviceScaleFactor: SCALE,
        mobile: false,
      }, sid);
      await cdp.send('Emulation.setEmulatedMedia', {
        media: 'screen',
        features: [
          { name: 'prefers-color-scheme', value: 'light' },
          { name: 'prefers-reduced-motion', value: 'no-preference' },
        ],
      }, sid);

      try {
        const loadPromise = cdp.once('Page.loadEventFired', sid, 25000).catch(() => {});
        await cdp.send('Page.navigate', { url: base + page.href }, sid);
        await loadPromise;
        await evalJs(
          cdp,
          sid,
          `(() => { const s = document.createElement('style'); s.textContent = '#site-nav { display: none !important; }'; document.head.appendChild(s); })()`,
        );
        await wait(1400);

        let stage = null;
        for (let i = 0; page.href !== '/' && !opt.top && i < 10; i++) {
          const now = await evalJs(cdp, sid, `(${findStageFn.toString()})()`);
          const still = now && stage && Math.abs(now.y - stage.y) < 1 && Math.abs(now.h - stage.h) < 1;
          stage = now;
          if (still) break;
          await wait(450);
        }

        const room = VIEW.height - BAND / SCALE;
        const place = (st) => {
          const top = st.h >= room - 32 ? st.y - 16 : st.y - (room - st.h) / 2;
          return evalJs(cdp, sid, `window.scrollTo({ top: ${Math.max(0, top)}, behavior: 'instant' })`);
        };
        if (stage) await place(stage);
        await wait(opt.wait);

        const moved = stage ? await evalJs(cdp, sid, `(${findStageFn.toString()})()`) : null;
        if (moved && stage && Math.abs(moved.y - stage.y) > 8) {
          await place(moved);
          await wait(1000);
        }
        stage = moved || stage;

        const curScrollY = await evalJs(cdp, sid, 'window.scrollY');
        const pngRes = await cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
        shot = pngRes.data;
        note = stage
          ? `screenshot of canvas (${Math.round(stage.w)}x${Math.round(stage.h)})`
          : 'screenshot of top of page';

        if (stage) {
          const rect = {
            x: stage.x * SCALE,
            y: (stage.y - curScrollY) * SCALE,
            w: stage.w * SCALE,
            h: Math.min(stage.h * SCALE, H - BAND - (stage.y - curScrollY) * SCALE),
          };
          if (rect.h > 20) {
            const v = await evalJs(
              cdp,
              sid,
              `(async () => {
                const img = new Image();
                img.src = "data:image/png;base64,${shot}";
                await img.decode();
                const k = img.naturalWidth / 1200;
                const r = ${JSON.stringify(rect)};
                const w = Math.max(1, Math.round(r.w)), h = Math.max(1, Math.round(r.h));
                const c = new OffscreenCanvas(w, h);
                const g = c.getContext('2d', { willReadFrequently: true });
                g.drawImage(img, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, w, h);
                const d = g.getImageData(0, 0, w, h).data;
                const counts = new Map();
                for (let i = 0; i < d.length; i += 16) {
                  const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
                  counts.set(key, (counts.get(key) ?? 0) + 1);
                }
                let top = 0, n = 0;
                for (const cVal of counts.values()) { n += cVal; if (cVal > top) top = cVal; }
                return 1 - top / n;
              })()`,
            );
            if (v < 0.02) {
              shot = null;
              note = `title card (flat canvas, variety ${v.toFixed(3)})`;
            }
          }
        }
      } catch (err) {
        shot = null;
        note = `title card (${String(err?.message || err).slice(0, 80)})`;
      }
      await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    }

    // Compose the 1200x630 social JPEG on a fresh page.
    const { targetId: cardTarget } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId: cardSid } = await cdp.send('Target.attachToTarget', { targetId: cardTarget, flatten: true });
    await cdp.send('Page.enable', {}, cardSid);
    await cdp.send('Runtime.enable', {}, cardSid);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: W,
      height: H,
      deviceScaleFactor: 1,
      mobile: false,
    }, cardSid);
    const { frameTree } = await cdp.send('Page.getFrameTree', {}, cardSid);
    await cdp.send('Page.setDocumentContent', {
      frameId: frameTree.frame.id,
      html: cardHtml({ title, question, shot }),
    }, cardSid);
    if (shot) {
      await evalJs(cdp, cardSid, 'document.getElementById("shot").decode()').catch(() => {});
    }
    await wait(60);
    const jpgRes = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 }, cardSid);
    await cdp.send('Target.closeTarget', { targetId: cardTarget }).catch(() => {});

    const buf = Buffer.from(jpgRes.data, 'base64');
    const rel = imageFileFor(page.href);
    const file = path.join(opt.out ?? root, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buf);
    return { href: page.href, note, kb: Math.round(buf.length / 1024) };
  } finally {
    await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  }
}

const site = await buildSite({ quiet: true });
const exists = (f) => access(f).then(() => true, () => false);
let todo = Object.values(site.pages);
if (opt.pages.length) {
  const unknown = opt.pages.filter((p) => !site.pages[p]);
  if (unknown.length) {
    console.error(`No page file for ${unknown.join(', ')}`);
    process.exit(2);
  }
  todo = opt.pages.map((p) => site.pages[p]);
} else if (!opt.all) {
  const keep = [];
  for (const p of todo) {
    if (!(await exists(path.join(root, imageFileFor(p.href))))) keep.push(p);
  }
  todo = keep;
}

if (!todo.length) {
  console.log('Every page has a picture.');
  process.exit(0);
}

console.log(`Capturing ${todo.length} page(s) with Chrome Canary (jobs=${opt.jobs})...`);
const server = await serveStatic();
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await launchChrome(opt.chrome);

try {
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: Math.min(opt.jobs, queue.length) }, async () => {
      for (let p; (p = queue.shift()); ) {
        const r = await capturePage(browser.cdp, base, p);
        console.log(`${r.href.padEnd(32)} ${String(r.kb).padStart(4)} KB  ${r.note}`);
      }
    }),
  );
} finally {
  await browser.close();
  server.close();
}
