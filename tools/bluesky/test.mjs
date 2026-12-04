#!/usr/bin/env node
// Standalone tests for src/bluesky.js (Bluesky auto-publishing) and src/atproto-oauth.js
// (direct ATProto OAuth 2.1 + DPoP, DID/PDS discovery, /.well-known/atproto-did).
// Runs the real Worker modules in Node against a D1 shim backed by node:sqlite,
// a static-assets shim over ./public, a mocked ATProto PDS on globalThis.fetch, and a mocked
// ATProto "world" (DoH, plc.directory, did:web, PDS, authorization server) that verifies every
// client_assertion and DPoP proof with crypto.subtle.verify().
// The self-hosted micro-PDS (src/pds-do.js) runs on the Workers shims from tools/pds/test-pds.mjs.
//   node tools/bluesky/test.mjs
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

process.removeAllListeners('warning'); // silence node:sqlite ExperimentalWarning
const { DatabaseSync } = await import('node:sqlite');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC = path.join(ROOT, 'public');
// `cloudflare:workers` (DurableObject), WebSocketPair and 101 responses for src/pds-do.js; must precede src imports.
const pdsHarness = await import(path.join(ROOT, 'tools/pds/test-pds.mjs'));
pdsHarness.installWorkerShims();
const bsky = await import(path.join(ROOT, 'src/bluesky.js'));
const oauth = await import(path.join(ROOT, 'src/atproto-oauth.js'));
const worker = (await import(path.join(ROOT, 'src/index.js'))).default;

const REAL_DIGEST = JSON.parse(readFileSync(path.join(PUBLIC, 'shared/digest.json'), 'utf8'));
const enc = new TextEncoder();
const dec = new TextDecoder();

// ---------------------------------------------------------------- D1 shim
class Stmt {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...params) {
    return new Stmt(this.db, this.sql, params);
  }
  _exec() {
    const st = this.db.sqlite.prepare(this.sql);
    const r = st.run(...this.params);
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async run() {
    return this._exec();
  }
  async first() {
    const row = this.db.sqlite.prepare(this.sql).get(...this.params);
    return row ? { ...row } : null;
  }
  async all() {
    return { success: true, results: this.db.sqlite.prepare(this.sql).all(...this.params).map((r) => ({ ...r })) };
  }
}
class D1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
  }
  prepare(sql) {
    return new Stmt(this, sql);
  }
  async batch(stmts) {
    this.sqlite.exec('BEGIN');
    try {
      const out = stmts.map((s) => (/^\s*select/i.test(s.sql) ? { results: s.db.sqlite.prepare(s.sql).all(...s.params) } : s._exec()));
      this.sqlite.exec('COMMIT');
      return out;
    } catch (e) {
      this.sqlite.exec('ROLLBACK');
      throw e;
    }
  }
}
// ensureMailSchema caches per isolate, so every test shares one database and resets the ledger.
const DB = new D1();

// ---------------------------------------------------------------- ASSETS shim
function makeAssets(digest) {
  const calls = [];
  return {
    calls,
    async fetch(req) {
      const p = decodeURIComponent(new URL(req.url).pathname);
      calls.push(p);
      if (p === '/shared/digest.json') {
        return new Response(JSON.stringify(digest), { headers: { 'content-type': 'application/json' } });
      }
      const file = path.join(PUBLIC, p);
      if (!file.startsWith(PUBLIC) || !existsSync(file) || p.endsWith('/')) {
        return new Response('<!doctype html>404', { status: 404, headers: { 'content-type': 'text/html' } });
      }
      const body = await readFile(file);
      const type = p.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream';
      return new Response(body, { headers: { 'content-type': type, 'content-length': String(body.length) } });
    },
  };
}

// ---------------------------------------------------------------- ATProto mock
const PDS = 'https://pds.test';
function mockPds({ failCreateRecord = 0, failSession = false, delayMs = 0 } = {}) {
  const calls = { createSession: [], uploadBlob: [], createRecord: [], other: [] };
  let n = 0;
  let remainingFailures = failCreateRecord;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (u === `${PDS}/xrpc/com.atproto.server.createSession`) {
      calls.createSession.push(JSON.parse(init.body));
      if (failSession) return Response.json({ error: 'AuthenticationRequired', message: 'Invalid identifier or password' }, { status: 401 });
      return Response.json({ did: 'did:plc:testdid123', handle: 'html-in-canvas.page', accessJwt: 'jwt-access', refreshJwt: 'jwt-refresh' });
    }
    if (u === `${PDS}/xrpc/com.atproto.repo.uploadBlob`) {
      calls.uploadBlob.push({ headers: init.headers, size: init.body.byteLength ?? init.body.length });
      return Response.json({ blob: { $type: 'blob', ref: { $link: 'bafkreithumb' + calls.uploadBlob.length }, mimeType: 'image/jpeg', size: init.body.byteLength } });
    }
    if (u === `${PDS}/xrpc/com.atproto.repo.createRecord`) {
      const body = JSON.parse(init.body);
      calls.createRecord.push({ headers: init.headers, body });
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        return Response.json({ error: 'InternalServerError', message: 'upstream exploded' }, { status: 500 });
      }
      n += 1;
      return Response.json({ uri: `at://did:plc:testdid123/app.bsky.feed.post/3lrkey${n}`, cid: `bafyreicid${n}` });
    }
    calls.other.push(u);
    throw new Error(`unexpected fetch ${u}`);
  };
  return calls;
}
function noNetwork() {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    throw new Error(`network not allowed in this test: ${url}`);
  };
  return calls;
}

function envFor(digest = REAL_DIGEST, extra = {}) {
  return {
    REPORTS: DB,
    ASSETS: makeAssets(digest),
    SITE_ORIGIN: 'https://html-in-canvas.page',
    BLUESKY_HANDLE: 'html-in-canvas.page',
    BLUESKY_APP_PASSWORD: 'abcd-efgh-ijkl-mnop',
    BLUESKY_PDS: `${PDS}/`,
    BLUESKY_MIN_GAP_HOURS: '0',
    ...extra,
  };
}
async function resetLedger() {
  await quiet(() => bsky.seedBlueskyBaseline({ REPORTS: DB, ASSETS: makeAssets({ pages: [] }) })); // ensures schema
  DB.sqlite.exec('DELETE FROM bluesky_posts');
  DB.sqlite.prepare("DELETE FROM app_secrets WHERE key = 'bluesky_cadence'").run();
}
const rows = () => DB.sqlite.prepare('SELECT * FROM bluesky_posts ORDER BY href').all().map((r) => ({ ...r }));
const row = (href) => {
  const r = DB.sqlite.prepare('SELECT * FROM bluesky_posts WHERE href = ?').get(href);
  return r ? { ...r } : null;
};
function withNewDemos(...pages) {
  return { ...REAL_DIGEST, pages: [...REAL_DIGEST.pages, ...pages] };
}
function sliceBytes(text, index) {
  return dec.decode(enc.encode(text).slice(index.byteStart, index.byteEnd));
}
function assertFacetsExact(text, facets, url) {
  const link = facets.filter((f) => f.features[0].$type === 'app.bsky.richtext.facet#link');
  const tags = facets.filter((f) => f.features[0].$type === 'app.bsky.richtext.facet#tag');
  assert.equal(link.length, 1, 'one link facet');
  assert.equal(link[0].features[0].uri, url);
  assert.equal(sliceBytes(text, link[0].index), url, 'link facet bytes cover the URL exactly');
  assert.deepEqual(tags.map((t) => t.features[0].tag), ['HTMLinCanvas', 'WebDev']);
  for (const t of tags) assert.equal(sliceBytes(text, t.index), `#${t.features[0].tag}`, 'tag facet bytes cover #tag exactly');
}

// ---------------------------------------------------------------- runner
const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.log(`FAIL ${name}\n     ${err?.stack || err}`);
  }
}
const origLog = console.log;
const quiet = async (fn) => {
  console.log = (...a) => {
    if (typeof a[0] === 'string' && (a[0].startsWith('{"src":"bluesky"') || a[0].startsWith('{"src":"atproto-oauth"') || a[0].startsWith('{"src":"pds"'))) return;
    origLog(...a);
  };
  try {
    return await fn();
  } finally {
    console.log = origLog;
  }
};

const NEW_A = {
  href: '/momotaro/',
  title: 'Momotarō — the peach boy 🍑 in a canvas',
  added: '2026-12-05',
  blurb: 'Momotarō rides with a 🐕‍🦺, a 🐒 and a 🐦 — every <strong>live</strong> <code>&lt;button&gt;</code> &amp; <input> stays clickable. Café naïve 👩🏽‍💻 text too.',
};
const NEW_B = { href: '/zz-new-b/', title: 'Second new demo', added: '2026-12-06', blurb: 'B blurb.' };

// ---------------------------------------------------------------- tests
await test('UTF-8 facet byte offsets: Momotarō, em-dash, ZWJ emoji, accents', async () => {
  const c = bsky.composePost(NEW_A, { SITE_ORIGIN: 'https://html-in-canvas.page' });
  assert.equal(c.demoUrl, 'https://html-in-canvas.page/momotaro/');
  assert.ok(c.text.startsWith('Momotarō — the peach boy 🍑 in a canvas\n\n'));
  assertFacetsExact(c.text, c.facets, c.demoUrl);
  const link = c.facets.find((f) => f.features[0].uri);
  const charIndex = c.text.indexOf(c.demoUrl);
  assert.ok(link.index.byteStart > charIndex, `byte offset (${link.index.byteStart}) must exceed UTF-16 index (${charIndex}) for multi-byte text`);
  assert.equal(link.index.byteStart, enc.encode(c.text.slice(0, charIndex)).length);
  // Hashtag facet lookup must not match inside other words.
  const f2 = bsky.buildFacets('x #WebDevelopers #WebDev é #HTMLinCanvas', { url: '' });
  assert.deepEqual(f2.map((f) => sliceBytes('x #WebDevelopers #WebDev é #HTMLinCanvas', f.index)), ['#WebDev', '#HTMLinCanvas']);
});

await test('HTML stripping keeps element mentions, drops markup, decodes entities', async () => {
  assert.equal(bsky.stripHtml('<p>Hello <strong>world</strong> &amp; <code>&lt;form&gt;</code></p>'), 'Hello world & <form>');
  assert.equal(bsky.stripHtml('A live <form> with <input type="file"> and <a href="/x">a link</a>&nbsp;&mdash;&#x1F351;'), 'A live <form> with <input type="file"> and a link —🍑');
  assert.equal(bsky.stripHtml('<div class="x">two\n\n  lines</div><br/>end'), 'two lines end');
  const c = bsky.composePost(NEW_A, {});
  assert.ok(c.text.includes('every live <button> & <input> stays clickable'), c.text);
  assert.ok(!/<\/?(strong|code)>|&amp;|&lt;/.test(c.text));
});

await test('300-grapheme cap + truncation across every real digest.json entry', async () => {
  const env = { SITE_ORIGIN: 'https://html-in-canvas.page' };
  assert.ok(REAL_DIGEST.pages.length > 200, 'real digest has demos');
  let truncated = 0;
  let maxG = 0;
  for (const p of REAL_DIGEST.pages) {
    const c = bsky.composePost(p, env);
    maxG = Math.max(maxG, c.graphemes);
    assert.ok(c.graphemes <= 300, `${p.href} is ${c.graphemes} graphemes`);
    assert.equal(c.graphemes, [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(c.text)].length);
    assert.ok(c.text.includes(`https://html-in-canvas.page${p.href}`), `${p.href} has full URL`);
    assert.ok(c.text.endsWith('#HTMLinCanvas #WebDev'), `${p.href} ends with tags`);
    assert.ok(c.summary.length > 0, `${p.href} has a summary`);
    assertFacetsExact(c.text, c.facets, c.demoUrl);
    assert.equal(c.embed.external.uri, c.demoUrl);
    assert.ok(c.embed.external.description.length > 0);
    if (c.summary.endsWith('…') || c.summary !== bsky.stripHtml(p.blurb || p.question)) truncated += 1;
  }
  assert.ok(truncated > 0, 'some long blurbs were shortened');
  // Synthetic worst case: 2,000-grapheme emoji blurb + 400-char title.
  const huge = bsky.composePost({ href: '/huge/', title: 'T'.repeat(400), blurb: '👩🏽‍💻 '.repeat(1000) }, env);
  assert.ok(huge.graphemes <= 300 && huge.summary.endsWith('…'));
  assertFacetsExact(huge.text, huge.facets, huge.demoUrl);
  assert.ok(bsky.truncateGraphemes('👩🏽‍💻👩🏽‍💻👩🏽‍💻', 2) === '👩🏽‍💻…', 'never splits a grapheme cluster');
  console.log(`     ${REAL_DIGEST.pages.length} demos composed, max ${maxG} graphemes, ${truncated} summaries shortened`);
});

await test('first cron run seeds a baseline and posts nothing', async () => {
  await resetLedger();
  const net = noNetwork();
  const res = await quiet(() => bsky.runBlueskyPublish(envFor(), { trigger: 'cron' }));
  assert.equal(res.ok, true);
  assert.equal(res.action, 'seeded_baseline');
  assert.equal(res.seededCount, REAL_DIGEST.pages.length);
  assert.equal(net.length, 0, 'no network calls');
  const all = rows();
  assert.equal(all.length, REAL_DIGEST.pages.length);
  assert.ok(all.every((r) => r.status === 'seeded'));
  // Second cron run with nothing new: still nothing posted.
  const again = await quiet(() => bsky.runBlueskyPublish(envFor(), { trigger: 'cron' }));
  assert.equal(again.action, 'nothing_pending');
  assert.equal(net.length, 0);
});

await test('mocked ATProto success flow: createSession + uploadBlob + createRecord', async () => {
  const calls = mockPds();
  const env = envFor(withNewDemos(NEW_A));
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.posted.length, 1);
  assert.equal(calls.createSession.length, 1);
  assert.deepEqual(calls.createSession[0], { identifier: 'html-in-canvas.page', password: 'abcd-efgh-ijkl-mnop' });
  assert.equal(calls.uploadBlob.length, 1);
  assert.equal(calls.uploadBlob[0].headers['content-type'], 'image/jpeg');
  assert.equal(calls.uploadBlob[0].headers.authorization, 'Bearer jwt-access');
  assert.ok(calls.uploadBlob[0].size > 0 && calls.uploadBlob[0].size < bsky.MAX_THUMB_BYTES);
  assert.ok(env.ASSETS.calls.includes('/momotaro/social.jpg') && env.ASSETS.calls.includes('/social.jpg'), 'fell back to /social.jpg');
  const { body } = calls.createRecord[0];
  assert.equal(body.repo, 'did:plc:testdid123');
  assert.equal(body.collection, 'app.bsky.feed.post');
  const rec = body.record;
  assert.equal(rec.$type, 'app.bsky.feed.post');
  assert.deepEqual(rec.langs, ['en']);
  assert.ok(!Number.isNaN(Date.parse(rec.createdAt)));
  assertFacetsExact(rec.text, rec.facets, 'https://html-in-canvas.page/momotaro/');
  assert.equal(rec.embed.$type, 'app.bsky.embed.external');
  assert.equal(rec.embed.external.uri, 'https://html-in-canvas.page/momotaro/');
  assert.equal(rec.embed.external.title, NEW_A.title);
  assert.equal(rec.embed.external.thumb.ref.$link, 'bafkreithumb1');
  const r = row('/momotaro/');
  assert.equal(r.status, 'posted');
  assert.equal(r.at_uri, 'at://did:plc:testdid123/app.bsky.feed.post/3lrkey1');
  assert.equal(r.cid, 'bafyreicid1');
  assert.equal(r.web_url, 'https://bsky.app/profile/html-in-canvas.page/post/3lrkey1');
  assert.equal(r.post_text, rec.text);
  assert.ok(r.posted_at > 0);
  assert.equal(res.posted[0].webUrl, r.web_url);
  // Uses the demo's own social.jpg when present.
  const real = REAL_DIGEST.pages.find((p) => existsSync(path.join(PUBLIC, p.href, 'social.jpg')));
  const thumb = await bsky.loadThumb(env, real.href);
  assert.equal(thumb.path, `${real.href}social.jpg`);
});

await test('atomic claim: concurrent cron runs and admin clicks never double-post', async () => {
  const calls = mockPds({ delayMs: 15 });
  const env = envFor(withNewDemos(NEW_A, NEW_B));
  const results2 = await quiet(() =>
    Promise.all([
      bsky.runBlueskyPublish(env, { trigger: 'cron' }),
      bsky.runBlueskyPublish(env, { trigger: 'cron' }),
      bsky.runBlueskyPublish(env, { trigger: 'manual', href: '/zz-new-b/' }),
    ]),
  );
  const postedHrefs = results2.flatMap((r) => (r.posted || []).map((p) => p.href));
  assert.deepEqual(postedHrefs.filter((h) => h === '/zz-new-b/').length, 1, 'zz-new-b posted exactly once');
  assert.equal(calls.createRecord.length, 1, `createRecord called ${calls.createRecord.length}x`);
  assert.equal(row('/zz-new-b/').status, 'posted');
  assert.equal(row('/zz-new-b/').attempts, 1);
  // A posted demo cannot be re-claimed by cron or a plain manual click.
  const again = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'manual', href: '/zz-new-b/' }));
  assert.equal(again.ok, false);
  assert.equal(again.status, 409);
  assert.equal(calls.createRecord.length, 1);
  // A row stuck in 'posting' is refused too (no automatic re-post).
  DB.sqlite.prepare(`UPDATE bluesky_posts SET status = 'posting' WHERE href = ?`).run('/momotaro/');
  const stuck = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'manual', href: '/momotaro/' }));
  assert.equal(stuck.status, 409);
  const cronStuck = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(cronStuck.action, 'nothing_pending');
  // Explicit force re-posts.
  const forced = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'manual', href: '/momotaro/', force: true }));
  assert.equal(forced.ok, true);
  assert.equal(calls.createRecord.length, 2);
});

await test('failure records status=failed + error, then retries successfully', async () => {
  await resetLedger();
  const env = envFor(withNewDemos(NEW_A));
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  let calls = mockPds({ failCreateRecord: 1 });
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(res.ok, false);
  assert.equal(res.failed.length, 1);
  assert.match(res.failed[0].error, /createRecord failed \(HTTP 500 InternalServerError: upstream exploded\)/);
  let r = row('/momotaro/');
  assert.equal(r.status, 'failed');
  assert.match(r.error, /HTTP 500/);
  assert.equal(r.attempts, 1);
  assert.ok(!r.error.includes('abcd-efgh'), 'password never stored');
  calls = mockPds();
  const retry = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(retry.ok, true);
  r = row('/momotaro/');
  assert.equal(r.status, 'posted');
  assert.equal(r.attempts, 2);
  assert.equal(r.error, null);
  assert.equal(calls.createRecord.length, 1);
  // Bad credentials: claimed demo goes to failed, run stops, nothing else claimed.
  mockPds({ failSession: true });
  const env2 = envFor(withNewDemos(NEW_A, NEW_B, { ...NEW_B, href: '/zz-new-c/' }));
  const authFail = await quiet(() => bsky.runBlueskyPublish(env2, { trigger: 'cron' }));
  assert.equal(authFail.failed.length, 1);
  assert.match(authFail.failed[0].error, /createSession failed \(HTTP 401/);
  assert.equal(row('/zz-new-b/').status, 'failed');
  assert.equal(row('/zz-new-c/'), null, 'run stopped after auth failure');
  // Retry cap: cron stops retrying after BLUESKY_MAX_ATTEMPTS.
  DB.sqlite.prepare(`UPDATE bluesky_posts SET attempts = 5 WHERE href = ?`).run('/zz-new-b/');
  const pend = await bsky.pendingDemos(env2, withNewDemos(NEW_A, NEW_B, { ...NEW_B, href: '/zz-new-c/' }));
  assert.ok(!pend.some((p) => p.page.href === '/zz-new-b/'), 'exhausted failed demo is not retried by cron');
  assert.ok(pend.some((p) => p.page.href === '/zz-new-c/'));
});

await test('createRecord succeeded but D1 write fails: row stays posting, never re-posted', async () => {
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  const env = envFor(withNewDemos(NEW_A));
  const realPrepare = DB.prepare;
  const failPostedWrites = (n) => {
    let left = n;
    DB.prepare = function (sql) {
      if (left > 0 && /SET status = 'posted'/.test(sql)) {
        left -= 1;
        return { bind: () => ({ run: async () => { throw new Error('D1_ERROR: simulated write failure'); } }) };
      }
      return realPrepare.call(this, sql);
    };
  };
  try {
    // (a1) First markPosted throws, the single retry succeeds -> posted.
    let calls = mockPds();
    failPostedWrites(1);
    let res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(row('/momotaro/').status, 'posted');
    assert.equal(calls.createRecord.length, 1);
    // (a2) markPosted fails twice -> 'posting' + error with the at-uri kept, no status change.
    DB.sqlite.prepare('DELETE FROM bluesky_posts WHERE href = ?').run('/momotaro/');
    calls = mockPds();
    failPostedWrites(2);
    res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
    DB.prepare = realPrepare;
    assert.equal(res.ok, false);
    assert.equal(res.stuck.length, 1);
    assert.equal(res.failed.length, 0);
    let r = row('/momotaro/');
    assert.equal(r.status, 'posting', 'not failed: the post exists');
    assert.match(r.error, /posted to Bluesky \(https:\/\/bsky\.app\/profile\/html-in-canvas\.page\/post\/3lrkey1\) but recording it failed: D1_ERROR/);
    assert.equal(r.at_uri, 'at://did:plc:testdid123/app.bsky.feed.post/3lrkey1');
    // Next cron and a plain manual click must not post it again.
    const next = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
    assert.equal(next.action, 'nothing_pending');
    const manual = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'manual', href: '/momotaro/' }));
    assert.equal(manual.status, 409);
    assert.equal(calls.createRecord.length, 1, 'still exactly one createRecord');
  } finally {
    DB.prepare = realPrepare;
  }
});

await test('createRecord network failure/timeout (no HTTP status): row stays posting, never re-posted', async () => {
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  const env = envFor(withNewDemos(NEW_A, NEW_B));
  const calls = mockPds();
  const pdsFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/com.atproto.repo.createRecord')) {
      calls.createRecord.push({ body: JSON.parse(init.body) });
      throw new TypeError('fetch failed: socket hang up');
    }
    return pdsFetch(url, init);
  };
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(res.ok, false);
  assert.equal(res.stuck.length, 1, JSON.stringify(res));
  assert.equal(res.failed.length, 0);
  assert.match(res.error, /ambiguous createRecord failure/);
  const r = row('/momotaro/');
  assert.equal(r.status, 'posting');
  assert.match(r.error, /ambiguous createRecord failure; post may exist.*socket hang up/);
  assert.equal(row('/zz-new-b/'), null, 'run stopped after the ambiguous failure');
  // 2xx with an unreadable body is ambiguous too.
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/com.atproto.repo.createRecord')) {
      calls.createRecord.push({ body: JSON.parse(init.body) });
      return new Response('<html>gateway</html>', { status: 200 });
    }
    return pdsFetch(url, init);
  };
  const res2 = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(res2.stuck[0].href, '/zz-new-b/');
  assert.equal(row('/zz-new-b/').status, 'posting');
  // Subsequent cron run: nothing left to retry automatically.
  globalThis.fetch = pdsFetch;
  const next = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(next.action, 'nothing_pending');
  assert.equal(calls.createRecord.length, 2);
  // A definite HTTP error from createRecord still becomes a retryable 'failed'.
  const extra = { href: '/zz-http/', title: 'HTTP fail', added: '2026-12-31', blurb: 'x.' };
  mockPds({ failCreateRecord: 1 });
  const res3 = await quiet(() => bsky.runBlueskyPublish(envFor(withNewDemos(NEW_A, NEW_B, extra)), { trigger: 'cron' }));
  assert.equal(res3.failed[0].href, '/zz-http/');
  assert.equal(row('/zz-http/').status, 'failed');
});

await test('cron honours BLUESKY_MAX_PER_RUN (default 1), oldest added first', async () => {
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  const extra = [5, 1, 4, 2, 3].map((i) => ({ href: `/cap-${i}/`, title: `Cap ${i}`, added: `2026-12-1${i}`, blurb: `Cap demo ${i}.` }));
  const calls = mockPds();
  const env = envFor(withNewDemos(...extra));
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.deepEqual(res.posted.map((p) => p.href), ['/cap-1/']);
  assert.equal(calls.createSession.length, 1, 'one session per run');
  assert.equal(calls.createRecord.length, 1);
  const res2 = await quiet(() => bsky.runBlueskyPublish(envFor(withNewDemos(...extra), { BLUESKY_MAX_PER_RUN: '3' }), { trigger: 'cron' }));
  assert.deepEqual(res2.posted.map((p) => p.href), ['/cap-2/', '/cap-3/', '/cap-4/']);
  assert.equal(calls.createSession.length, 2, 'one session per batch');
  assert.equal(calls.createRecord.length, 4);
  const res3 = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.deepEqual(res3.posted.map((p) => p.href), ['/cap-5/']);
});

await test('dryRun returns exact text, graphemes, byte facets and embed without touching ATProto or D1', async () => {
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  const net = noNetwork();
  const before = JSON.stringify(rows());
  const env = envFor(withNewDemos(NEW_A, NEW_B));
  const bulk = await bsky.runBlueskyPublish(env, { trigger: 'cron', dryRun: true });
  assert.equal(bulk.dryRun, true);
  assert.equal(bulk.pendingCount, 2);
  assert.deepEqual(bulk.previews.map((p) => p.href), ['/momotaro/']);
  const bulk2 = await bsky.runBlueskyPublish(env, { trigger: 'cron', dryRun: true, limit: 2 });
  assert.deepEqual(bulk2.previews.map((p) => p.href), ['/momotaro/', '/zz-new-b/']);
  const p = bulk.previews[0];
  assert.equal(p.text, bsky.composePost(NEW_A, env).text);
  assert.ok(p.graphemes <= 300);
  assertFacetsExact(p.text, p.facets, 'https://html-in-canvas.page/momotaro/');
  assert.equal(p.embed.external.uri, 'https://html-in-canvas.page/momotaro/');
  assert.equal(p.embed.external.thumb.path, '/social.jpg');
  // Single demo dry run works for 'seeded' demos and without credentials.
  const seededHref = REAL_DIGEST.pages[0].href;
  const one = await bsky.runBlueskyPublish(envFor(REAL_DIGEST, { BLUESKY_HANDLE: '', BLUESKY_APP_PASSWORD: '' }), { href: seededHref, dryRun: true });
  assert.equal(one.ok, true);
  assert.equal(one.existing.status, 'seeded');
  assert.equal(one.previews[0].embed.external.thumb.path, `${seededHref}social.jpg`);
  // Empty-ledger dry run reports the seed instead of writing it.
  DB.sqlite.exec('DELETE FROM bluesky_posts');
  const empty = await bsky.runBlueskyPublish(env, { trigger: 'cron', dryRun: true });
  assert.equal(empty.action, 'would_seed_baseline');
  assert.equal(rows().length, 0);
  assert.equal(net.length, 0, 'no network');
  assert.ok(before.length > 2);
});

await test('manual single-demo publish: seeded demo allowed; empty ledger seeds first', async () => {
  await resetLedger();
  const calls = mockPds();
  const target = REAL_DIGEST.pages[5].href;
  const res = await quiet(() => bsky.runBlueskyPublish(envFor(), { trigger: 'manual', href: target.replace(/\/$/, '') }));
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(calls.createRecord.length, 1);
  assert.equal(row(target).status, 'posted');
  const all = rows();
  assert.equal(all.length, REAL_DIGEST.pages.length, 'baseline seeded alongside the manual post');
  assert.equal(all.filter((r) => r.status === 'posted').length, 1);
  const next = await quiet(() => bsky.runBlueskyPublish(envFor(), { trigger: 'cron' }));
  assert.equal(next.action, 'nothing_pending', 'manual post did not open the flood gates');
  const unknown = await quiet(() => bsky.runBlueskyPublish(envFor(), { href: '/does-not-exist/' }));
  assert.equal(unknown.status, 404);
});

await test('unconfigured credentials skip gracefully', async () => {
  const net = noNetwork();
  const res = await quiet(() => bsky.runBlueskyPublish(envFor(REAL_DIGEST, { BLUESKY_HANDLE: undefined, BLUESKY_APP_PASSWORD: undefined }), { trigger: 'cron' }));
  assert.deepEqual(res, { ok: true, skipped: 'unconfigured', trigger: 'cron' });
  assert.equal(net.length, 0);
});

await test('scheduled(): digest only on "0 9 * * 1", Bluesky on "15 10,18 * * *"', async () => {
  await resetLedger();
  noNetwork();
  const run = async (cron) => {
    const waits = [];
    await quiet(async () => {
      await worker.scheduled({ cron }, envFor(REAL_DIGEST, { BLUESKY_HANDLE: '' }), { waitUntil: (p) => waits.push(p) });
      await Promise.allSettled(waits);
    });
    return waits.length;
  };
  assert.equal(await run('15 10,18 * * *'), 1, 'bluesky cron schedules only the publisher');
  assert.equal(await run('0 9 * * 1'), 1, 'weekly cron schedules only the digest');
  assert.equal(await run(undefined), 2, 'no cron string runs both');
  const cfg = readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.match(cfg, /"crons": \["0 9 \* \* 1", "15 10,18 \* \* \*"\]/);
  assert.match(cfg, /"triggers": \{ "crons": \[\] \}/, 'remote env keeps no crons');
});

await test('admin API: GET /api/admin/bluesky, POST seed, POST publish (auth required)', async () => {
  await resetLedger();
  const calls = mockPds();
  const env = { ...envFor(withNewDemos(NEW_A)), ADMIN_TOKEN: 'test-admin-token' };
  const call = (p, init = {}) =>
    quiet(() =>
      worker.fetch(
        new Request(`https://html-in-canvas.page${p}`, {
          ...init,
          headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json', ...(init.headers || {}) },
        }),
        env,
        { waitUntil() {} },
      ),
    );
  const unauth = await worker.fetch(new Request('https://html-in-canvas.page/api/admin/bluesky'), env, {});
  assert.equal(unauth.status, 401);
  let res = await call('/api/admin/bluesky');
  let data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.configured, true);
  assert.equal(data.handle, 'html-in-canvas.page');
  assert.equal(data.baselineSeeded, false);
  res = await call('/api/admin/bluesky/seed', { method: 'POST', body: '{}' });
  data = await res.json();
  assert.equal(data.seededCount, REAL_DIGEST.pages.length + 1);
  DB.sqlite.prepare('DELETE FROM bluesky_posts WHERE href = ?').run('/momotaro/');
  res = await call('/api/admin/bluesky');
  data = await res.json();
  assert.equal(data.pendingCount, 1);
  assert.equal(data.pending[0].href, '/momotaro/');
  assert.ok(data.pending[0].preview.text.includes('#HTMLinCanvas'));
  assert.equal(data.counts.seeded, REAL_DIGEST.pages.length);
  res = await call('/api/admin/bluesky/publish', { method: 'POST', body: JSON.stringify({ dryRun: true }) });
  data = await res.json();
  assert.equal(data.previews.length, 1);
  assert.equal(calls.createRecord.length, 0);
  res = await call('/api/admin/bluesky/publish', { method: 'POST', body: JSON.stringify({ href: '/momotaro/' }) });
  data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.posted[0].webUrl, 'https://bsky.app/profile/html-in-canvas.page/post/3lrkey1');
  res = await call('/api/admin/bluesky/publish', { method: 'POST', body: JSON.stringify({ href: '/momotaro/' }) });
  assert.equal(res.status, 409);
  res = await call('/api/admin/bluesky');
  data = await res.json();
  assert.equal(data.history[0].web_url, 'https://bsky.app/profile/html-in-canvas.page/post/3lrkey1');
  const page = await call('/admin/');
  const html = await page.text();
  assert.ok(html.includes('Bluesky auto-publishing') && html.includes('btn-bsky-next') && html.includes('BLUESKY_APP_PASSWORD'));
  // The inline dashboard script must parse.
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  new Function(script.replace(/^\s*import .*$/gm, ''));
});

// ================================================================ ATProto OAuth 2.1 + discovery
const { createHash } = await import('node:crypto');
const SITE = 'https://html-in-canvas.page';
const CLIENT_ID = `${SITE}/oauth/client-metadata.json`;
const PAUL_DID = 'did:plc:kinlanpaulhtmlincanvas22';
const SITE_DID = 'did:plc:htmlincanvassitedid22222';
const EVIL_DID = 'did:plc:attackerattackerattacker';
const PRIV_DID = 'did:plc:privatepdsprivatepdsabcd';
const WEB_DID = 'did:web:web.example.com';
const PDS_URL = 'https://pds.example.com';
const ISSUER = 'https://auth.example.com';
const EVIL_PDS = 'https://evil-pds.example.com';
const EVIL_ISSUER = 'https://evil-as.example.com';
const ADMIN = 'test-admin-token';

function decodeJwt(jwt) {
  const [h, p, s] = String(jwt).split('.');
  return {
    header: JSON.parse(dec.decode(oauth.b64urlDecode(h))),
    payload: JSON.parse(dec.decode(oauth.b64urlDecode(p))),
    signingInput: `${h}.${p}`,
    sig: oauth.b64urlDecode(s),
  };
}
async function verifyEs256(jwt, jwk) {
  const { signingInput, sig } = decodeJwt(jwt);
  assert.equal(sig.length, 64, 'raw 64-byte IEEE P1363 ES256 signature');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, enc.encode(signingInput));
}
const nodeSha256 = (s) => createHash('sha256').update(s).digest('base64url');

async function adminCall(env, p, init = {}) {
  return quiet(() =>
    worker.fetch(
      new Request(`${SITE}${p}`, { ...init, headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json', ...(init.headers || {}) } }),
      env,
      { waitUntil() {} },
    ),
  );
}
const publicGet = (env, p, init = {}) => quiet(() => worker.fetch(new Request(`${SITE}${p}`, init), env, { waitUntil() {} }));
async function getClientJwk(env) {
  return (await (await publicGet(env, '/oauth/jwks.json')).json()).keys[0];
}

/** Mock ATProto network: DoH, handle well-knowns, AppView, PLC, did:web, PDS (PRM + XRPC), AS (PAR + token). */
function atprotoWorld({ passthrough } = {}) {
  const w = {
    calls: [], errors: [], par: [], tokenCalls: [], pds: [], records: [], jtis: new Set(), requests: new Map(), codes: new Map(),
    asNonce: 'as-nonce-1', pdsNonce: 'pds-nonce-1', tokenSub: PAUL_DID, access: null, refresh: null, n: 0, codeN: 0,
    boundJkt: null, revoked: new Set(), clientJwk: null,
  };
  const didDoc = (id, handle, pds) => ({
    '@context': ['https://www.w3.org/ns/did/v1'],
    id,
    alsoKnownAs: handle ? [`at://${handle}`] : [],
    verificationMethod: [],
    service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }],
  });
  const docs = new Map([
    [`https://plc.directory/${encodeURIComponent(PAUL_DID)}`, didDoc(PAUL_DID, 'paul.kinlan.me', PDS_URL)],
    [`https://plc.directory/${encodeURIComponent(SITE_DID)}`, didDoc(SITE_DID, 'html-in-canvas.page', PDS)],
    [`https://plc.directory/${encodeURIComponent(EVIL_DID)}`, didDoc(EVIL_DID, 'evil.example.com', EVIL_PDS)],
    [`https://plc.directory/${encodeURIComponent(PRIV_DID)}`, didDoc(PRIV_DID, null, 'https://192.168.1.10')],
    ['https://web.example.com/.well-known/did.json', didDoc(WEB_DID, 'web.example.com', PDS_URL)],
  ]);
  const dns = new Map([['_atproto.paul.kinlan.me', PAUL_DID], ['_atproto.evil.example.com', EVIL_DID]]);
  const wellKnown = new Map([['https://html-in-canvas.page', SITE_DID], ['https://web.example.com', WEB_DID]]);
  const appview = new Map([['appview-only.example.com', PAUL_DID]]);
  const asMeta = (issuer) => ({
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    pushed_authorization_request_endpoint: `${issuer}/oauth/par`,
    require_pushed_authorization_requests: true,
    dpop_signing_alg_values_supported: ['ES256'],
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    scopes_supported: ['atproto', 'transition:generic'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  });

  async function checkClientAssertion(form) {
    assert.equal(form.get('client_id'), CLIENT_ID);
    assert.equal(form.get('client_assertion_type'), 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer');
    const jwt = form.get('client_assertion');
    const { header, payload } = decodeJwt(jwt);
    assert.deepEqual(header, { alg: 'ES256', typ: 'JWT', kid: w.clientJwk.kid });
    assert.ok(await verifyEs256(jwt, w.clientJwk), 'client_assertion verifies against /oauth/jwks.json');
    assert.equal(payload.iss, CLIENT_ID);
    assert.equal(payload.sub, CLIENT_ID);
    assert.equal(payload.aud, ISSUER, 'client_assertion aud is the issuer');
    assert.equal(payload.exp - payload.iat, 60);
    assert.ok(!w.jtis.has(payload.jti), 'client_assertion jti is never reused (fresh per retry)');
    w.jtis.add(payload.jti);
  }
  async function checkDpop(headers, method, url, accessToken) {
    const proof = headers.get('dpop');
    assert.ok(proof, 'DPoP header present');
    const { header, payload } = decodeJwt(proof);
    assert.equal(header.typ, 'dpop+jwt');
    assert.equal(header.alg, 'ES256');
    assert.deepEqual(Object.keys(header.jwk).sort(), ['crv', 'kty', 'x', 'y'], 'DPoP jwk carries public members only');
    assert.ok(await verifyEs256(proof, header.jwk), 'DPoP proof signature verifies');
    assert.equal(payload.htm, method);
    assert.equal(payload.htu, url);
    assert.ok(Math.abs(payload.iat - Date.now() / 1000) < 30);
    assert.ok(!w.jtis.has(payload.jti), 'DPoP jti is never reused');
    w.jtis.add(payload.jti);
    if (accessToken) assert.equal(payload.ath, nodeSha256(accessToken), 'ath = base64url(SHA-256(access token))');
    else assert.equal(payload.ath, undefined);
    return { payload, jkt: await oauth.jwkThumbprint(header.jwk) };
  }
  const nonceError400 = () => Response.json({ error: 'use_dpop_nonce', error_description: 'Authorization server requires nonce in DPoP proof' }, { status: 400, headers: { 'DPoP-Nonce': w.asNonce } });
  function issue() {
    w.n += 1;
    w.access = `at-${w.n}`;
    w.refresh = `rt-${w.n}`;
    return Response.json(
      { access_token: w.access, refresh_token: w.refresh, token_type: 'DPoP', scope: 'atproto transition:generic', sub: w.tokenSub, expires_in: 3600 },
      { headers: { 'DPoP-Nonce': w.asNonce } },
    );
  }

  async function handle(u, init, headers) {
    const key = u.origin + u.pathname;
    const method = (init.method || 'GET').toUpperCase();
    if (u.origin === 'https://cloudflare-dns.com') {
      assert.equal(headers.get('accept'), 'application/dns-json');
      assert.equal(u.searchParams.get('type'), 'TXT');
      const name = u.searchParams.get('name');
      const did = dns.get(name);
      return Response.json(did ? { Status: 0, Answer: [{ name, type: 16, TTL: 300, data: `"did=${did}"` }] } : { Status: 0, Answer: [] });
    }
    if (docs.has(String(u))) return Response.json(docs.get(String(u)));
    if (u.pathname === '/.well-known/atproto-did' && wellKnown.has(u.origin)) return new Response(`${wellKnown.get(u.origin)}\n`, { headers: { 'content-type': 'text/plain' } });
    if (u.pathname === '/.well-known/atproto-did') return new Response('not found', { status: 404 });
    if (key === 'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle') {
      const did = appview.get(u.searchParams.get('handle'));
      return did ? Response.json({ did }) : Response.json({ error: 'InvalidRequest', message: 'Unable to resolve handle' }, { status: 400 });
    }
    if (u.pathname === '/.well-known/oauth-protected-resource') {
      if (u.origin === PDS_URL) return Response.json({ resource: PDS_URL, authorization_servers: [ISSUER] });
      if (u.origin === EVIL_PDS) return Response.json({ resource: EVIL_PDS, authorization_servers: [EVIL_ISSUER] });
      if (u.origin === 'https://liar-pds.example.com') return Response.json({ resource: u.origin, authorization_servers: ['https://liar.example.com'] });
      return new Response('not found', { status: 404 });
    }
    if (u.pathname === '/.well-known/oauth-authorization-server') {
      if (u.origin === ISSUER || u.origin === EVIL_ISSUER) return Response.json(asMeta(u.origin));
      if (u.origin === 'https://liar.example.com') return Response.json(asMeta(ISSUER)); // claims to be someone else
    }
    if (key === `${ISSUER}/oauth/par`) {
      const form = new URLSearchParams(init.body);
      const { payload, jkt } = await checkDpop(headers, 'POST', key);
      await checkClientAssertion(form);
      w.par.push({ form, nonce: payload.nonce ?? null, jkt });
      if (payload.nonce !== w.asNonce) return nonceError400();
      assert.equal(form.get('response_type'), 'code');
      assert.equal(form.get('redirect_uri'), `${SITE}/admin/atproto/callback`);
      assert.equal(form.get('scope'), 'atproto transition:generic');
      assert.equal(form.get('code_challenge_method'), 'S256');
      assert.match(form.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
      assert.ok(form.get('state').length >= 32);
      const requestUri = `urn:ietf:params:oauth:request_uri:req-${w.par.length}`;
      w.requests.set(requestUri, { form, jkt });
      return Response.json({ request_uri: requestUri, expires_in: 299 }, { status: 201, headers: { 'DPoP-Nonce': w.asNonce } });
    }
    if (key === `${ISSUER}/oauth/token`) {
      const form = new URLSearchParams(init.body);
      const { payload, jkt } = await checkDpop(headers, 'POST', key);
      await checkClientAssertion(form);
      w.tokenCalls.push({ grant: form.get('grant_type'), nonce: payload.nonce ?? null, jkt });
      if (payload.nonce !== w.asNonce) return nonceError400();
      if (form.get('grant_type') === 'authorization_code') {
        const c = w.codes.get(form.get('code'));
        if (!c) return Response.json({ error: 'invalid_grant', error_description: 'unknown code' }, { status: 400 });
        w.codes.delete(form.get('code'));
        assert.equal(nodeSha256(form.get('code_verifier')), c.challenge, 'PKCE S256 verifier matches challenge');
        assert.equal(jkt, c.jkt, 'token request uses the same DPoP key as PAR');
        assert.equal(form.get('redirect_uri'), c.redirectUri);
        w.boundJkt = jkt;
        return issue();
      }
      if (form.get('grant_type') === 'refresh_token') {
        if (form.get('refresh_token') !== w.refresh) return Response.json({ error: 'invalid_grant', error_description: 'refresh token replayed or revoked' }, { status: 400, headers: { 'DPoP-Nonce': w.asNonce } });
        assert.equal(jkt, w.boundJkt, 'refresh uses the session DPoP key');
        return issue();
      }
      return Response.json({ error: 'unsupported_grant_type' }, { status: 400 });
    }
    if (u.origin === PDS_URL && u.pathname.startsWith('/xrpc/')) {
      const auth = headers.get('authorization') || '';
      assert.ok(auth.startsWith('DPoP '), 'Authorization uses the DPoP scheme');
      const token = auth.slice(5);
      const { payload, jkt } = await checkDpop(headers, method, key, token);
      assert.equal(jkt, w.boundJkt, 'PDS proof is signed by the session DPoP key');
      w.pds.push({ path: u.pathname, nonce: payload.nonce ?? null, token });
      const www401 = (error) =>
        new Response(JSON.stringify({ error, message: error }), {
          status: 401,
          headers: { 'content-type': 'application/json', 'WWW-Authenticate': `DPoP error="${error}", error_description="${error}"`, 'DPoP-Nonce': w.pdsNonce },
        });
      if (payload.nonce !== w.pdsNonce) return www401('use_dpop_nonce');
      if (token !== w.access || w.revoked.has(token)) return www401('invalid_token');
      if (u.pathname === '/xrpc/com.atproto.repo.uploadBlob') {
        assert.equal(headers.get('content-type'), 'image/jpeg');
        return Response.json({ blob: { $type: 'blob', ref: { $link: 'bafkreioauththumb' }, mimeType: 'image/jpeg', size: init.body.byteLength } }, { headers: { 'DPoP-Nonce': w.pdsNonce } });
      }
      if (u.pathname === '/xrpc/com.atproto.repo.createRecord') {
        const body = JSON.parse(init.body);
        assert.equal(body.repo, PAUL_DID);
        w.records.push(body);
        return Response.json({ uri: `at://${PAUL_DID}/app.bsky.feed.post/3oauth${w.records.length}`, cid: `bafyoauth${w.records.length}` }, { headers: { 'DPoP-Nonce': w.pdsNonce } });
      }
    }
    if (passthrough) return passthrough(String(u), init);
    throw new Error(`world: unexpected fetch ${method} ${u}`);
  }

  w.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    w.calls.push(String(url));
    try {
      return await handle(u, init, new Headers(init.headers || {}));
    } catch (err) {
      w.errors.push(err);
      throw err;
    }
  };
  w.authorize = (authorizeUrl, overrides = {}) => {
    const u = new URL(authorizeUrl);
    assert.equal(u.origin + u.pathname, `${ISSUER}/oauth/authorize`);
    assert.equal(u.searchParams.get('client_id'), CLIENT_ID);
    const req = w.requests.get(u.searchParams.get('request_uri'));
    assert.ok(req, 'request_uri came from PAR');
    w.codeN += 1;
    const code = `code-${w.codeN}`;
    w.codes.set(code, { challenge: req.form.get('code_challenge'), jkt: req.jkt, redirectUri: req.form.get('redirect_uri') });
    return new URLSearchParams({ code, state: req.form.get('state'), iss: ISSUER, ...overrides });
  };
  return w;
}
const sessionRow = () => {
  const r = DB.sqlite.prepare('SELECT * FROM atproto_sessions').get();
  return r ? { ...r } : null;
};
const sessionCount = () => Number(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM atproto_sessions').get().n);

await test('public /oauth/client-metadata.json + /oauth/jwks.json: schema, open CORS, private key never exposed', async () => {
  const env = envFor();
  let res = await publicGet(env, '/oauth/client-metadata.json');
  assert.equal(res.status, 200, 'served without admin auth');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.match(res.headers.get('cache-control'), /max-age=/);
  assert.deepEqual(await res.json(), {
    client_id: CLIENT_ID,
    client_name: 'HTML-in-canvas experiments',
    client_uri: SITE,
    redirect_uris: [`${SITE}/admin/atproto/callback`],
    scope: 'atproto transition:generic',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    application_type: 'web',
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'ES256',
    jwks_uri: `${SITE}/oauth/jwks.json`,
    dpop_bound_access_tokens: true,
  });
  res = await publicGet(env, '/oauth/jwks.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const text = await res.text();
  assert.ok(!/"d"\s*:/.test(text), 'jwks.json never contains the private "d" member');
  const jwks = JSON.parse(text);
  assert.equal(jwks.keys.length, 1);
  const k = jwks.keys[0];
  assert.deepEqual(Object.keys(k).sort(), ['alg', 'crv', 'kid', 'kty', 'use', 'x', 'y']);
  assert.equal(k.kty, 'EC');
  assert.equal(k.crv, 'P-256');
  assert.equal(k.alg, 'ES256');
  assert.equal(k.use, 'sig');
  assert.equal(k.kid, await oauth.jwkThumbprint(k), 'kid is the RFC 7638 thumbprint');
  const again = await getClientJwk(env);
  assert.deepEqual(again, k, 'key generated once and reused');
  const stored = JSON.parse(DB.sqlite.prepare(`SELECT value FROM app_secrets WHERE key = 'atproto_client_jwk'`).get().value);
  assert.ok(stored.d && stored.x === k.x && stored.y === k.y, 'private JWK persisted only in D1 app_secrets');
  const opt = await publicGet(env, '/oauth/jwks.json', { method: 'OPTIONS' });
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get('access-control-allow-origin'), '*');
  assert.equal((await publicGet(env, '/oauth/jwks.json', { method: 'POST' })).status, 405);
  assert.equal((await publicGet(env, '/oauth/other')).status, 404);
  const cfg = readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.match(cfg, /"run_worker_first": \["\/admin", "\/admin\/\*", "\/api\/\*", "\/xrpc\/\*", "\/oauth\/\*", "\/\.well-known\/did\.json", "\/\.well-known\/atproto-did"\]/);
  // Self-hosted micro-PDS: v1 (Room) kept, v2 adds AtprotoPds; bound at top level and in env.remote.
  assert.match(cfg, /\{ "tag": "v1", "new_sqlite_classes": \["Room"\] \},\s*\{ "tag": "v2", "new_sqlite_classes": \["AtprotoPds"\] \}/);
  assert.equal(cfg.match(/\{ "name": "ATPROTO_PDS", "class_name": "AtprotoPds" \}/g).length, 2);
});

await test('client_assertion + DPoP JWTs verify with crypto.subtle.verify (ES256, raw P1363)', async () => {
  const env = envFor();
  const jwk = await getClientJwk(env);
  const assertion = await oauth.createClientAssertion(env, ISSUER);
  const { header, payload } = decodeJwt(assertion);
  assert.deepEqual(header, { alg: 'ES256', typ: 'JWT', kid: jwk.kid });
  assert.equal(payload.iss, CLIENT_ID);
  assert.equal(payload.sub, CLIENT_ID);
  assert.equal(payload.aud, ISSUER);
  assert.match(payload.jti, /^[0-9a-f-]{36}$/);
  assert.equal(payload.exp, payload.iat + 60);
  assert.equal(await verifyEs256(assertion, jwk), true, 'client_assertion verifies with the published JWKS key');
  const [h, , s] = assertion.split('.');
  const forged = `${h}.${oauth.b64url(JSON.stringify({ ...payload, aud: EVIL_ISSUER }))}.${s}`;
  assert.equal(await verifyEs256(forged, jwk), false, 'tampered payload fails verification');

  const keys = await oauth.generateEs256Jwk();
  const proof = await oauth.createDpopProof({ ...keys, htm: 'post', htu: `${PDS_URL}/xrpc/com.atproto.repo.createRecord?x=1#frag`, nonce: 'n-1', accessToken: 'tok-123' });
  const d = decodeJwt(proof);
  assert.equal(d.header.typ, 'dpop+jwt');
  assert.equal(d.header.alg, 'ES256');
  assert.deepEqual(d.header.jwk, { kty: 'EC', crv: 'P-256', x: keys.publicJwk.x, y: keys.publicJwk.y }, 'jwk is exactly { kty, crv, x, y }');
  assert.deepEqual(Object.keys(d.payload).sort(), ['ath', 'htm', 'htu', 'iat', 'jti', 'nonce']);
  assert.equal(d.payload.htm, 'POST');
  assert.equal(d.payload.htu, `${PDS_URL}/xrpc/com.atproto.repo.createRecord`, 'htu drops query and fragment');
  assert.equal(d.payload.nonce, 'n-1');
  assert.equal(d.payload.ath, nodeSha256('tok-123'));
  assert.equal(await verifyEs256(proof, d.header.jwk), true, 'DPoP proof verifies with its embedded jwk');
  const bare = decodeJwt(await oauth.createDpopProof({ ...keys, htm: 'POST', htu: `${ISSUER}/oauth/par` }));
  assert.deepEqual(Object.keys(bare.payload).sort(), ['htm', 'htu', 'iat', 'jti'], 'no nonce/ath unless provided');
  const privOnly = decodeJwt(await oauth.createDpopProof({ privateJwk: keys.privateJwk, htm: 'GET', htu: `${PDS_URL}/x` }));
  assert.deepEqual(Object.keys(privOnly.header.jwk).sort(), ['crv', 'kty', 'x', 'y'], 'private "d" never leaks into the DPoP header');
});

await test('/.well-known/atproto-did: 404 when unset, text/plain DID when set (admin API + ATPROTO_DID override)', async () => {
  noNetwork();
  const env = { ...envFor(), ADMIN_TOKEN: ADMIN };
  DB.sqlite.prepare(`DELETE FROM app_secrets WHERE key = 'atproto_domain_did'`).run();
  let res = await publicGet(env, '/.well-known/atproto-did');
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  res = await worker.fetch(new Request(`${SITE}/api/admin/atproto/did`, { method: 'POST', body: JSON.stringify({ did: PAUL_DID }) }), env, {});
  assert.equal(res.status, 401, 'setting the DID requires admin auth');
  res = await adminCall(env, '/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: 'did:plc:short' }) });
  assert.equal(res.status, 400);
  res = await adminCall(env, '/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: 'https://evil.example/' }) });
  assert.equal(res.status, 400);
  res = await adminCall(env, '/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: ` ${PAUL_DID} ` }) });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).served, PAUL_DID);
  res = await publicGet(env, '/.well-known/atproto-did');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(await res.text(), PAUL_DID);
  res = await publicGet({ ...env, ATPROTO_DID: WEB_DID }, '/.well-known/atproto-did');
  assert.equal(await res.text(), WEB_DID, 'ATPROTO_DID var takes precedence');
  const status = await (await adminCall(env, '/api/admin/bluesky')).json();
  assert.equal(status.domainDid.did, PAUL_DID);
  assert.equal(status.domainDid.url, `${SITE}/.well-known/atproto-did`);
  res = await adminCall(env, '/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: '' }) });
  assert.equal((await res.json()).did, null);
  assert.equal((await publicGet(env, '/.well-known/atproto-did')).status, 404);
});

await test('identity discovery: DoH TXT, HTTPS well-known, AppView fallback, did:plc + did:web, PDS -> AS metadata', async () => {
  const w = atprotoWorld();
  const fetchFn = w.fetch;
  const paul = await oauth.resolveIdentity('@Paul.Kinlan.me', { fetchFn });
  assert.equal(paul.did, PAUL_DID);
  assert.equal(paul.handle, 'paul.kinlan.me');
  assert.equal(paul.handleVerified, true);
  assert.equal(paul.pdsUrl, PDS_URL);
  assert.equal(w.calls[0], 'https://cloudflare-dns.com/dns-query?name=_atproto.paul.kinlan.me&type=TXT', 'DNS TXT via Cloudflare DoH first');
  assert.equal(w.calls[1], `https://plc.directory/${encodeURIComponent(PAUL_DID)}`);
  const site = await oauth.resolveIdentity('html-in-canvas.page', { fetchFn });
  assert.equal(site.did, SITE_DID, 'falls back to https://<handle>/.well-known/atproto-did');
  assert.equal(site.pdsUrl, PDS);
  assert.ok(w.calls.includes('https://html-in-canvas.page/.well-known/atproto-did'));
  const av = await oauth.resolveHandle('appview-only.example.com', { fetchFn });
  assert.deepEqual(av, { did: PAUL_DID, method: 'appview' });
  await assert.rejects(oauth.resolveIdentity('appview-only.example.com', { fetchFn }), /bidirectional handle verification failed/);
  const web = await oauth.resolveIdentity(WEB_DID, { fetchFn });
  assert.equal(web.kind, 'did');
  assert.equal(web.pdsUrl, PDS_URL);
  assert.equal(web.handle, 'web.example.com', 'did:web handle verified via its well-known');
  assert.ok(w.calls.includes('https://web.example.com/.well-known/did.json'));
  const byDid = await oauth.resolveIdentity(PAUL_DID, { fetchFn });
  assert.equal(byDid.handle, 'paul.kinlan.me', 'alsoKnownAs handle verified back through DNS');
  const before = w.calls.length;
  const pds = await oauth.resolveIdentity('https://bsky.example.com/some/path', { fetchFn });
  assert.deepEqual([pds.kind, pds.did, pds.handle, pds.pdsUrl], ['pds', null, null, 'https://bsky.example.com']);
  assert.equal(w.calls.length, before, 'a PDS URL needs no identity lookups');
  const as = await oauth.discoverAuthServer(PDS_URL, { fetchFn });
  assert.equal(as.issuer, ISSUER);
  assert.equal(as.parEndpoint, `${ISSUER}/oauth/par`);
  assert.equal(as.authorizationEndpoint, `${ISSUER}/oauth/authorize`);
  assert.equal(as.tokenEndpoint, `${ISSUER}/oauth/token`);
  assert.equal((await oauth.discoverAuthServer(ISSUER, { fetchFn })).issuer, ISSUER, 'entryway/AS URL entered directly');
  await assert.rejects(oauth.discoverAuthServer('https://liar-pds.example.com', { fetchFn }), /issuer mismatch \(expected https:\/\/liar\.example\.com, got https:\/\/auth\.example\.com\)/);
  await assert.rejects(oauth.resolveIdentity('nobody.example.com', { fetchFn }), /Could not resolve @nobody\.example\.com/);
});

await test('SSRF guard: rejects http:, private/loopback IP literals, IPv6, localhost, odd ports, credentials', async () => {
  let called = 0;
  const spy = async () => {
    called += 1;
    throw new Error('must not fetch');
  };
  const bad = [
    'http://bsky.social',
    'https://127.0.0.1',
    'https://10.1.2.3/',
    'https://192.168.0.1',
    'https://172.20.0.1',
    'https://169.254.169.254/latest/meta-data',
    'https://100.64.0.1',
    'https://0.0.0.0',
    'https://0x7f000001/',
    'https://2130706433/',
    'https://[::1]/',
    'https://[fd00::1]/',
    'https://localhost/',
    'https://pds.localhost',
    'https://foo.internal',
    'https://bsky.social:8443',
    'https://user:pw@bsky.social',
    'ftp://bsky.social',
  ];
  for (const url of bad) {
    await assert.rejects(oauth.resolveIdentity(url, { fetchFn: spy }), oauth.AtprotoError, url);
    await assert.rejects(oauth.discoverAuthServer(url, { fetchFn: spy }), oauth.AtprotoError, url);
  }
  for (const h of ['127.0.0.1', 'localhost', 'foo.local', 'not a handle']) {
    await assert.rejects(oauth.resolveIdentity(h, { fetchFn: spy }), /Invalid handle/, h);
  }
  await assert.rejects(oauth.resolveIdentity('did:key:z6Mk', { fetchFn: spy }), /Unsupported DID/);
  assert.equal(called, 0, 'nothing was fetched for any rejected input');
  const w = atprotoWorld();
  await assert.rejects(oauth.resolveIdentity(PRIV_DID, { fetchFn: w.fetch }), /private or loopback address \(192\.168\.1\.10\)/, 'DID doc pointing at a private PDS is refused');
  assert.ok(!w.calls.some((c) => c.includes('192.168.')));
  assert.equal(oauth.assertPublicHttpsUrl('https://bsky.social/').origin, 'https://bsky.social');
});

await test('full OAuth flow: PAR nonce retry -> single-use state -> token exchange -> DPoP publish (ath + PDS nonce) -> refresh rotation -> disconnect', async () => {
  DB.sqlite.exec('DELETE FROM atproto_sessions; DELETE FROM atproto_oauth_states;');
  const w = atprotoWorld();
  globalThis.fetch = w.fetch;
  const env = { ...envFor(withNewDemos(NEW_A)), ADMIN_TOKEN: ADMIN };
  w.clientJwk = await getClientJwk(env);

  // 1. Connect (PAR): first attempt has no nonce -> use_dpop_nonce -> retried once with fresh jti + assertion.
  let res = await adminCall(env, '/api/admin/atproto/connect', { method: 'POST', body: JSON.stringify({ input: 'paul.kinlan.me' }) });
  let data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.ok, true);
  assert.ok(data.authorizeUrl.startsWith(`${ISSUER}/oauth/authorize?`));
  assert.deepEqual(w.par.map((p) => p.nonce), [null, 'as-nonce-1'], 'PAR retried once with the AS nonce');
  assert.equal(w.par[1].form.get('login_hint'), 'paul.kinlan.me');
  assert.equal(w.par[0].jkt, w.par[1].jkt);
  const st = { ...DB.sqlite.prepare('SELECT * FROM atproto_oauth_states').get() };
  assert.equal(st.did, PAUL_DID);
  assert.equal(st.handle, 'paul.kinlan.me');
  assert.equal(st.issuer, ISSUER);
  assert.equal(st.dpop_nonce, 'as-nonce-1');
  assert.equal(st.expires_at - st.created_at, 10 * 60 * 1000);
  assert.ok(!JSON.parse(st.dpop_public_jwk).d && JSON.parse(st.dpop_private_jwk).d);

  // 2. Callback: token exchange with PKCE + client assertion + DPoP; sub resolved back to the same issuer.
  const params = w.authorize(data.authorizeUrl);
  res = await adminCall(env, `/admin/atproto/callback?${params}`);
  assert.equal(res.status, 302, await res.clone().text());
  assert.equal(res.headers.get('location'), `${SITE}/admin/#atproto`);
  let s = sessionRow();
  assert.equal(s.did, PAUL_DID);
  assert.equal(s.handle, 'paul.kinlan.me');
  assert.equal(s.pds_url, PDS_URL);
  assert.equal(s.issuer, ISSUER);
  assert.equal(s.token_endpoint, `${ISSUER}/oauth/token`);
  assert.equal(s.scope, 'atproto transition:generic');
  assert.deepEqual([s.access_token, s.refresh_token, s.as_dpop_nonce, s.pds_dpop_nonce], ['at-1', 'rt-1', 'as-nonce-1', null]);
  assert.ok(s.expires_at > Date.now() + 3500_000);
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM atproto_oauth_states').get().n, 0, 'state consumed');
  res = await adminCall(env, `/admin/atproto/callback?${params}`);
  assert.equal(res.status, 400, 'replayed state is rejected');
  assert.match(await res.text(), /already-used OAuth state/);

  // Status: OAuth mode, no secrets leaked.
  res = await adminCall(env, '/api/admin/bluesky');
  const statusText = await res.text();
  data = JSON.parse(statusText);
  assert.equal(data.mode, 'oauth');
  assert.equal(data.modeLabel, 'ATProto OAuth (DPoP)');
  assert.equal(data.configured, true);
  assert.equal(data.handle, 'paul.kinlan.me');
  assert.equal(data.did, PAUL_DID);
  assert.equal(data.pds, PDS_URL);
  assert.deepEqual([data.oauth.issuer, data.oauth.scope, data.oauth.pdsUrl], [ISSUER, 'atproto transition:generic', PDS_URL]);
  assert.equal(data.appPassword.configured, true);
  assert.ok(!/at-1|rt-1|"d"\s*:|dpop_private/.test(statusText), 'status never exposes tokens or keys');

  // 3. Publish via DPoP: OAuth wins over the App Password; PDS nonce retry is separate from the AS nonce.
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  let pub = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(pub.ok, true, JSON.stringify(pub));
  assert.equal(pub.posted.length, 1);
  assert.equal(pub.posted[0].webUrl, 'https://bsky.app/profile/paul.kinlan.me/post/3oauth1');
  assert.equal(row('/momotaro/').at_uri, `at://${PAUL_DID}/app.bsky.feed.post/3oauth1`);
  assert.deepEqual(
    w.pds.map((c) => [c.path.split('.').pop(), c.nonce, c.token]),
    [['uploadBlob', null, 'at-1'], ['uploadBlob', 'pds-nonce-1', 'at-1'], ['createRecord', 'pds-nonce-1', 'at-1']],
  );
  const rec = w.records[0].record;
  assertFacetsExact(rec.text, rec.facets, 'https://html-in-canvas.page/momotaro/');
  assert.equal(rec.embed.external.thumb.ref.$link, 'bafkreioauththumb');
  s = sessionRow();
  assert.equal(s.pds_dpop_nonce, 'pds-nonce-1');
  assert.equal(s.as_dpop_nonce, 'as-nonce-1', 'AS and PDS nonces tracked separately');

  // 4. Near expiry (<120s): refresh_token rotation before publishing, with an AS nonce rotation retry.
  DB.sqlite.prepare('UPDATE atproto_sessions SET expires_at = ?').run(Date.now() + 60_000);
  w.asNonce = 'as-nonce-2';
  w.tokenCalls.length = 0;
  w.pds.length = 0;
  pub = await quiet(() => bsky.runBlueskyPublish({ ...env, ASSETS: makeAssets(withNewDemos(NEW_A, NEW_B)) }, { trigger: 'cron' }));
  assert.equal(pub.ok, true, JSON.stringify(pub));
  assert.deepEqual(w.tokenCalls.map((t) => [t.grant, t.nonce]), [['refresh_token', 'as-nonce-1'], ['refresh_token', 'as-nonce-2']]);
  s = sessionRow();
  assert.deepEqual([s.access_token, s.refresh_token, s.as_dpop_nonce, s.pds_dpop_nonce], ['at-2', 'rt-2', 'as-nonce-2', 'pds-nonce-1']);
  assert.ok(s.expires_at > Date.now() + 3500_000);
  assert.ok(w.pds.every((c) => c.token === 'at-2' && c.nonce === 'pds-nonce-1'), 'publishes with the rotated token, no extra nonce round-trip');

  // 5. PDS says invalid_token: refresh once, retry, succeed.
  w.revoked.add('at-2');
  w.pds.length = 0;
  const NEW_C = { href: '/zz-new-c/', title: 'Third', added: '2026-12-07', blurb: 'C blurb.' };
  pub = await quiet(() => bsky.runBlueskyPublish({ ...env, ASSETS: makeAssets(withNewDemos(NEW_A, NEW_B, NEW_C)) }, { trigger: 'cron' }));
  assert.equal(pub.ok, true, JSON.stringify(pub));
  assert.deepEqual(pub.posted.map((p) => p.href), ['/zz-new-c/']);
  assert.deepEqual(w.pds.map((c) => c.token), ['at-2', 'at-3', 'at-3']);
  s = sessionRow();
  assert.deepEqual([s.access_token, s.refresh_token], ['at-3', 'rt-3']);
  assert.equal(w.records.length, 3, 'exactly one record per demo');

  // A stale refresh token (another run already rotated) resolves to the latest session instead of failing.
  const stale = await oauth.refreshOAuthSession(env, DB, { ...s, refresh_token: 'rt-1' }, { fetchFn: w.fetch });
  assert.equal(stale.access_token, 'at-3');
  // A revoked refresh token is a clear, non-ambiguous error.
  w.refresh = 'rt-revoked';
  await assert.rejects(oauth.refreshOAuthSession(env, DB, sessionRow(), { fetchFn: w.fetch }), (err) => err.status === 400 && /invalid_grant.*reconnect via ATProto OAuth/.test(err.message));
  assert.equal(w.errors.length, 0, w.errors.map((e) => e.stack).join('\n'));

  // 6. Disconnect.
  res = await adminCall(env, '/api/admin/atproto/disconnect', { method: 'POST', body: '{}' });
  assert.deepEqual(await res.json(), { ok: true, removed: 1 });
  assert.equal(sessionCount(), 0);
  data = await (await adminCall(env, '/api/admin/bluesky')).json();
  assert.equal(data.mode, 'app-password');
  assert.equal(data.oauth.connected, false);
});

await test('callback rejects sub served by a different AS (mix-up), account switch, iss mismatch, expired/missing state, AS errors', async () => {
  DB.sqlite.exec('DELETE FROM atproto_sessions; DELETE FROM atproto_oauth_states;');
  const w = atprotoWorld();
  const fetchFn = w.fetch;
  const env = envFor();
  w.clientJwk = await getClientJwk(env);
  const start = (input) => quiet(() => oauth.startOAuthConnect(env, DB, input, { fetchFn }));
  const finish = (params) => quiet(() => oauth.finishOAuthCallback(env, DB, params, { fetchFn }));

  // PDS URL input: no DID hint, no login_hint. The honest AS returns a sub whose DID doc points to another AS.
  let started = await start(PDS_URL);
  assert.equal(started.did, null);
  assert.equal(w.par.at(-1).form.get('login_hint'), null);
  w.tokenSub = EVIL_DID;
  await assert.rejects(finish(w.authorize(started.authorizeUrl)), /Issuer mismatch: did:plc:attackerattackerattacker is served by https:\/\/evil-as\.example\.com, not https:\/\/auth\.example\.com/);
  assert.equal(sessionCount(), 0, 'mix-up never stores a session');

  // Started for @paul.kinlan.me but signed in as someone else.
  started = await start('paul.kinlan.me');
  w.tokenSub = SITE_DID;
  await assert.rejects(finish(w.authorize(started.authorizeUrl)), /Signed in as did:plc:htmlincanvassitedid22222, but the connection was started for did:plc:kinlanpaulhtmlincanvas22/);
  w.tokenSub = PAUL_DID;

  // iss mismatch consumes the state: a corrected replay is then refused.
  started = await start('paul.kinlan.me');
  const good = w.authorize(started.authorizeUrl);
  const tampered = new URLSearchParams(good);
  tampered.set('iss', EVIL_ISSUER);
  await assert.rejects(finish(tampered), /iss https:\/\/evil-as\.example\.com does not match https:\/\/auth\.example\.com/);
  await assert.rejects(finish(good), /already-used OAuth state/);

  // Expired state.
  started = await start('paul.kinlan.me');
  const exp = w.authorize(started.authorizeUrl);
  DB.sqlite.prepare('UPDATE atproto_oauth_states SET expires_at = ?').run(Date.now() - 1);
  await assert.rejects(finish(exp), /OAuth state expired/);
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM atproto_oauth_states').get().n, 0);

  // Missing/unknown state and AS-reported errors.
  await assert.rejects(finish(new URLSearchParams({ code: 'x' })), /missing state/);
  await assert.rejects(finish(new URLSearchParams({ code: 'x', state: 'forged' })), /Unknown or already-used/);
  started = await start('paul.kinlan.me');
  const st = new URL(started.authorizeUrl).searchParams.get('request_uri');
  const denied = new URLSearchParams({ state: w.requests.get(st).form.get('state'), error: 'access_denied', error_description: 'User declined', iss: ISSUER });
  await assert.rejects(finish(denied), /Authorization was not granted: access_denied: User declined/);
  assert.equal(sessionCount(), 0);
  assert.equal(w.errors.length, 0, w.errors.map((e) => e.stack).join('\n'));

  // The happy path still works afterwards (and replaces any prior session).
  started = await start('paul.kinlan.me');
  const ok = await finish(w.authorize(started.authorizeUrl));
  assert.deepEqual([ok.did, ok.handle, ok.issuer, ok.pdsUrl], [PAUL_DID, 'paul.kinlan.me', ISSUER, PDS_URL]);
  started = await start(PAUL_DID);
  assert.equal(w.par.at(-1).form.get('login_hint'), 'paul.kinlan.me');
  await finish(w.authorize(started.authorizeUrl));
  assert.equal(sessionCount(), 1, 'one active session');
  // Connect API surfaces discovery errors cleanly.
  globalThis.fetch = fetchFn;
  const res = await adminCall({ ...env, ADMIN_TOKEN: ADMIN }, '/api/admin/atproto/connect', { method: 'POST', body: JSON.stringify({ input: 'https://127.0.0.1' }) });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /private or loopback/);
  await quiet(() => oauth.disconnectOAuth(DB));
});

await test('App Password fallback resolves the PDS from BLUESKY_HANDLE when BLUESKY_PDS is unset', async () => {
  DB.sqlite.exec('DELETE FROM atproto_sessions;');
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  const calls = mockPds();
  const w = atprotoWorld({ passthrough: globalThis.fetch });
  globalThis.fetch = w.fetch;
  const env = envFor(withNewDemos(NEW_A), { BLUESKY_PDS: undefined });
  assert.equal(bsky.blueskyConfig(env).pds, '');
  assert.deepEqual(await bsky.resolveAppPasswordPds(env), { pds: PDS, source: 'resolved', did: SITE_DID });
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(calls.createSession.length, 1, 'createSession went to the resolved PDS (https://pds.test)');
  assert.equal(calls.createRecord.length, 1);
  assert.equal(res.posted[0].webUrl, 'https://bsky.app/profile/html-in-canvas.page/post/3lrkey1');
  assert.ok(w.calls.includes('https://html-in-canvas.page/.well-known/atproto-did'));
  assert.ok(w.calls.includes(`https://plc.directory/${encodeURIComponent(SITE_DID)}`));
  assert.ok(!w.calls.some((c) => c.startsWith('https://bsky.social')), 'never hardcoded bsky.social');
  const fb = await quiet(() => bsky.resolveAppPasswordPds({ BLUESKY_HANDLE: 'nobody.example.com' }, { fetchFn: w.fetch }));
  assert.equal(fb.pds, 'https://bsky.social');
  assert.equal(fb.source, 'fallback');
  const status = await quiet(() => bsky.getBlueskyStatus(env));
  assert.equal(status.mode, 'app-password');
  assert.equal(status.modeLabel, 'App Password');
  assert.equal(status.appPassword.pds, null);
  assert.equal((await bsky.authMode(envFor(REAL_DIGEST, { BLUESKY_HANDLE: '' }))), '');
  const cfg = readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.ok(!/"BLUESKY_PDS"\s*:/.test(cfg), 'wrangler.jsonc no longer pins BLUESKY_PDS');
  assert.equal(w.errors.length, 0);
});

await test('admin dashboard renders the ATProto panel (connect, disconnect, domain DID claim) and its script parses', async () => {
  noNetwork();
  const env = { ...envFor(), ADMIN_TOKEN: ADMIN };
  const html = await (await adminCall(env, '/admin/')).text();
  for (const needle of ['id="atproto"', 'Connect via ATProto OAuth', 'e.g. paul.kinlan.me or https://bsky.social', 'btn-atp-disconnect', 'atp-did-input', 'btn-atp-did-prefill', '/.well-known/atproto-did', 'btn-bsky-seed', 'btn-bsky-dry', 'bsky-pending-body', 'bsky-history-body', 'btn-bsky-href-post', 'bsky-cadence', 'bsky-max-per-run', 'bsky-min-gap', 'bsky-paused', 'btn-bsky-cadence-save', 'bsky-backfill', 'bsky-queue-strategy', 'bsky-queue-group', 'btn-bsky-q-10', 'btn-bsky-q-25', 'btn-bsky-q-all', 'btn-bsky-q-shuffle', 'btn-bsky-q-clear', 'btn-bsky-href-queue']) {
    assert.ok(html.includes(needle), `dashboard has ${needle}`);
  }
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  new Function(script);
  const unauth = await worker.fetch(new Request(`${SITE}/admin/atproto/callback?state=x&code=y`), env, {});
  assert.equal(unauth.status, 403, 'callback is behind admin auth');
  const unauthConnect = await worker.fetch(new Request(`${SITE}/api/admin/atproto/connect`, { method: 'POST', body: '{}' }), env, {});
  assert.equal(unauthConnect.status, 401);
});

// ================================================================ self-hosted did:web micro-PDS publisher
await test("self-hosted PDS is the default publisher when ATPROTO_PDS is bound: no external calls, did:web post, D1 ledger", async () => {
  await resetLedger();
  DB.sqlite.prepare(`DELETE FROM app_secrets WHERE key = 'atproto_domain_did'`).run();
  const H = await pdsHarness.makePds({ SITE_ORIGIN: SITE });
  const crawl = [];
  const other = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url) === 'https://bsky.network/xrpc/com.atproto.sync.requestCrawl') {
      crawl.push(JSON.parse(init.body));
      return Response.json({});
    }
    other.push(String(url));
    throw new Error(`network not allowed: ${url}`);
  };
  const withPds = (digest, extra = {}) => ({ ...envFor(digest, extra), ATPROTO_PDS: H.binding, ADMIN_TOKEN: ADMIN });
  // Even with App Password secrets present, the bound PDS wins unless BLUESKY_PUBLISHER_MODE="external".
  assert.equal(await bsky.authMode(withPds(REAL_DIGEST)), 'self-hosted-pds');
  assert.equal(await bsky.authMode(withPds(REAL_DIGEST, { BLUESKY_PUBLISHER_MODE: 'external' })), 'app-password');
  assert.equal(await bsky.authMode(envFor()), 'app-password', 'no binding: unchanged App Password behaviour');
  const seeded = await quiet(() => bsky.runBlueskyPublish(withPds(REAL_DIGEST), { trigger: 'cron' }));
  assert.equal(seeded.action, 'seeded_baseline');
  const env = withPds(withNewDemos(NEW_A));
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.posted.length, 1);
  assert.deepEqual(other, [], 'no createSession/uploadBlob/createRecord: everything stays in the Durable Object');
  assert.deepEqual(crawl, [{ hostname: 'html-in-canvas.page' }], 'relay asked to crawl (no firehose subscribers yet)');
  const r = row('/momotaro/');
  assert.equal(r.status, 'posted');
  assert.match(r.at_uri, /^at:\/\/did:web:html-in-canvas\.page\/app\.bsky\.feed\.post\/[2-7a-z]{13}$/);
  assert.equal(r.web_url, `https://bsky.app/profile/html-in-canvas.page/post/${r.at_uri.split('/').pop()}`);
  assert.match(r.cid, /^bafyrei/);
  // The record is served by the public XRPC route with the social.jpg thumb as a blob ref.
  const rkey = r.at_uri.split('/').pop();
  const got = await (await publicGet(env, `/xrpc/com.atproto.repo.getRecord?repo=did:web:html-in-canvas.page&collection=app.bsky.feed.post&rkey=${rkey}`)).json();
  assert.equal(got.cid, r.cid);
  assertFacetsExact(got.value.text, got.value.facets, 'https://html-in-canvas.page/momotaro/');
  assert.equal(got.value.embed.external.thumb.$type, 'blob');
  assert.match(got.value.embed.external.thumb.ref.$link, /^bafkrei/);
  assert.equal(got.value.embed.external.thumb.mimeType, 'image/jpeg');
  // Domain handle + DID document come from the PDS.
  assert.equal(await (await publicGet(env, '/.well-known/atproto-did')).text(), 'did:web:html-in-canvas.page');
  const doc = await (await publicGet(env, '/.well-known/did.json')).json();
  assert.equal(doc.service[0].serviceEndpoint, SITE);
  assert.match(doc.verificationMethod[0].publicKeyMultibase, /^zDn/);
  // Admin status: active self-hosted mode, never "Unconfigured".
  const status = await (await adminCall(env, '/api/admin/bluesky')).json();
  assert.equal(status.mode, 'self-hosted-pds');
  assert.equal(status.configured, true);
  assert.equal(status.handle, 'html-in-canvas.page');
  assert.equal(status.did, 'did:web:html-in-canvas.page');
  assert.equal(status.history[0].web_url, r.web_url);
  const html = await (await adminCall(env, '/admin/')).text();
  assert.ok(html.includes('Self-hosted ATProto micro-PDS (Active)'));
  assert.ok(!/not configured/i.test(html));
  // Baseline guard + atomic claim still hold.
  const again = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(again.action, 'nothing_pending');
  assert.equal((await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'manual', href: '/momotaro/' }))).status, 409);
  const ident = await H.pds.getIdentity(SITE);
  assert.equal(ident.postsCount, 1);
  assert.ok(!JSON.stringify(ident).includes('"d"'), 'identity never exposes the private key');
});

await test('backfill queue: enqueue seeded demos (newest/oldest/random/group/all), shuffle, dequeue & priority order', async () => {
  await resetLedger();
  const calls = mockPds();
  const digest = {
    generatedAt: '2026-12-04',
    pages: [
      { href: '/a-old/', title: 'A Old', added: '2026-10-01', group: '3d', groupTitle: '3D & XR', blurb: 'Old 3D.' },
      { href: '/b-mid/', title: 'B Mid', added: '2026-11-01', group: 'motion', groupTitle: 'Motion', blurb: 'Mid motion.' },
      { href: '/c-new/', title: 'C New', added: '2026-12-01', group: '3d', groupTitle: '3D & XR', blurb: 'New 3D.' },
      { href: '/d-latest/', title: 'D Latest', added: '2026-12-04', group: 'forms', groupTitle: 'Forms', blurb: 'Latest forms.' },
    ],
    elsewhere: [],
  };
  const env = { ...envFor(digest), ADMIN_TOKEN: ADMIN };

  // Empty ledger: enqueueing seeds the baseline first and queues only the requested count.
  const qRes = await quiet(() => bsky.enqueueBlueskyDemos(env, { count: 2, strategy: 'newest' }));
  assert.equal(qRes.ok, true, JSON.stringify(qRes));
  assert.equal(qRes.queuedCount, 2);
  assert.deepEqual(qRes.hrefs, ['/d-latest/', '/c-new/']);
  assert.equal(qRes.remainingSeeded, 2);
  assert.equal(row('/a-old/').status, 'seeded');
  assert.equal(row('/b-mid/').status, 'seeded');
  assert.deepEqual(
    (await bsky.pendingDemos(env, digest)).map((p) => p.page.href),
    ['/d-latest/', '/c-new/'],
    'newest strategy preserves enqueue FIFO order in pending queue',
  );

  // Brand-new unrecorded demo takes priority ahead of queued backfill items.
  const withBrandNew = { ...digest, pages: [...digest.pages, NEW_A] };
  assert.deepEqual(
    (await bsky.pendingDemos(env, withBrandNew)).map((p) => p.page.href),
    ['/momotaro/', '/d-latest/', '/c-new/'],
  );

  // Group filter queues only matching seeded demos.
  const gRes = await quiet(() => bsky.enqueueBlueskyDemos(env, { count: 'all', group: '3d', strategy: 'oldest' }));
  assert.equal(gRes.queuedCount, 1);
  assert.deepEqual(gRes.hrefs, ['/a-old/']);
  assert.equal(row('/b-mid/').status, 'seeded');

  // Shuffle keeps the same queued set and never touches seeded/posted rows.
  const shuf = await quiet(() => bsky.shuffleBlueskyQueue(env));
  assert.equal(shuf.ok, true);
  assert.equal(shuf.shuffledCount, 3);
  assert.equal(rows().filter((r) => r.status === 'queued').length, 3);
  assert.equal(row('/b-mid/').status, 'seeded');

  // Admin queue API: auth check, single dequeue, clear, single enqueue, errors.
  const unauth = await worker.fetch(new Request(`${SITE}/api/admin/bluesky/queue`, { method: 'POST', body: '{}' }), env, {});
  assert.equal(unauth.status, 401);

  let r = await adminCall(env, '/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify({ action: 'dequeue', href: '/a-old/' }) });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).dequeuedCount, 1);
  assert.equal(row('/a-old/').status, 'seeded');

  r = await adminCall(env, '/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify({ action: 'clear' }) });
  assert.equal((await r.json()).dequeuedCount, 2);
  assert.equal((await bsky.pendingDemos(env, digest)).length, 0);

  // Enqueue oldest 1, publish once via cron -> leaves other 3 seeded demos untouched.
  r = await adminCall(env, '/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify({ action: 'enqueue', count: 1, strategy: 'oldest' }) });
  assert.deepEqual((await r.json()).hrefs, ['/a-old/']);
  const pub = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.deepEqual(pub.posted.map((p) => p.href), ['/a-old/']);
  assert.equal(row('/a-old/').status, 'posted');
  assert.equal(rows().filter((x) => x.status === 'seeded').length, 3);
  assert.equal(calls.createRecord.length, 1);

  // Already-posted -> 409; unknown -> 404; random enqueue remaining 3 seeded -> 3 queued.
  r = await adminCall(env, '/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify({ action: 'enqueue', href: '/a-old/' }) });
  assert.equal(r.status, 409);
  r = await adminCall(env, '/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify({ action: 'enqueue', href: '/nope/' }) });
  assert.equal(r.status, 404);
  r = await adminCall(env, '/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify({ action: 'enqueue', count: 10, strategy: 'random' }) });
  assert.equal((await r.json()).queuedCount, 3);
});

await test('cadence pacing: default 2/day (1/slot, 6h minGap), cooldown skip, pause & admin API', async () => {
  await resetLedger();
  const calls = mockPds();
  // Real defaults: omit BLUESKY_MIN_GAP_HOURS override from envFor.
  const env = { ...envFor(REAL_DIGEST, { BLUESKY_MIN_GAP_HOURS: undefined }), ADMIN_TOKEN: ADMIN };
  const def = await bsky.getBlueskyCadence(env);
  assert.deepEqual([def.paused, def.maxPerRun, def.minGapHours, def.postsPerDay], [false, 1, 6, 2]);

  await quiet(() => bsky.seedBlueskyBaseline(env));
  await quiet(() => bsky.enqueueBlueskyDemos(env, { count: 3, strategy: 'newest' }));

  // First cron run posts 1 queued item.
  const first = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.posted.length, 1);

  // Immediate second cron run skips cleanly for cooldown with zero network calls.
  const cool = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(cool.ok, true);
  assert.equal(cool.skipped, 'cadence_cooldown');
  assert.ok(cool.nextEligibleAt > Date.now());
  assert.equal(calls.createRecord.length, 1);

  // Once minGapHours has elapsed, next cron run posts the 2nd item.
  DB.sqlite.prepare("UPDATE bluesky_posts SET posted_at = ? WHERE status = 'posted'").run(Date.now() - 6 * 3600_000 - 1000);
  const second = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(second.posted.length, 1);
  assert.equal(calls.createRecord.length, 2);

  // Pausing via admin API blocks cron but allows manual publish.
  const unauth = await worker.fetch(new Request(`${SITE}/api/admin/bluesky/cadence`, { method: 'POST', body: '{}' }), env, {});
  assert.equal(unauth.status, 401);
  const bad = await adminCall(env, '/api/admin/bluesky/cadence', { method: 'POST', body: JSON.stringify({ maxPerRun: 99 }) });
  assert.equal(bad.status, 400);

  let cadRes = await adminCall(env, '/api/admin/bluesky/cadence', {
    method: 'POST',
    body: JSON.stringify({ paused: true, maxPerRun: 2, minGapHours: 20 }),
  });
  assert.equal(cadRes.status, 200);
  const cadData = (await cadRes.json()).cadence;
  assert.deepEqual([cadData.paused, cadData.maxPerRun, cadData.minGapHours, cadData.postsPerDay], [true, 2, 20, 2]);

  const pausedCron = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.equal(pausedCron.skipped, 'paused');
  assert.equal(calls.createRecord.length, 2);

  // Manual publish works even while cron cadence is paused.
  const manual = await adminCall(env, '/api/admin/bluesky/publish', { method: 'POST', body: JSON.stringify({ limit: 1 }) });
  assert.equal(manual.status, 200);
  assert.equal((await manual.json()).posted.length, 1);
  assert.equal(calls.createRecord.length, 3);

  // Slot predictor checks: 09:00Z + recent post at 08:00Z with 6h gap skips 10:15Z -> picks 18:15Z.
  const slot1 = bsky.nextBlueskySlotAt({
    now: Date.UTC(2026, 11, 5, 9, 0, 0),
    lastPostedAt: Date.UTC(2026, 11, 5, 8, 0, 0),
    minGapHours: 6,
    paused: false,
    pendingCount: 5,
  });
  assert.equal(slot1, Date.UTC(2026, 11, 5, 18, 15, 0));
  assert.equal(bsky.estimatedPostsPerDay(1, 20), 1);

  // Status endpoint exposes counts.queued, cadence, groups.
  const st = await (await adminCall(env, '/api/admin/bluesky')).json();
  assert.equal(st.cadence.paused, true);
  assert.ok(Array.isArray(st.groups) && st.groups.length > 0);
  assert.equal(typeof st.counts.queued, 'number');
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
