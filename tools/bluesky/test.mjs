#!/usr/bin/env node
// Standalone tests for src/bluesky.js (Bluesky auto-publishing).
// Runs the real Worker modules in Node against a D1 shim backed by node:sqlite,
// a static-assets shim over ./public, and a mocked ATProto PDS on globalThis.fetch.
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
const bsky = await import(path.join(ROOT, 'src/bluesky.js'));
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
    ...extra,
  };
}
async function resetLedger() {
  await quiet(() => bsky.seedBlueskyBaseline({ REPORTS: DB, ASSETS: makeAssets({ pages: [] }) })); // ensures schema
  DB.sqlite.exec('DELETE FROM bluesky_posts');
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
    if (typeof a[0] === 'string' && a[0].startsWith('{"src":"bluesky"')) return;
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

await test('cron honours BLUESKY_MAX_PER_RUN (default 3), oldest added first', async () => {
  await resetLedger();
  await quiet(() => bsky.seedBlueskyBaseline(envFor()));
  const extra = [5, 1, 4, 2, 3].map((i) => ({ href: `/cap-${i}/`, title: `Cap ${i}`, added: `2026-12-1${i}`, blurb: `Cap demo ${i}.` }));
  const calls = mockPds();
  const env = envFor(withNewDemos(...extra));
  const res = await quiet(() => bsky.runBlueskyPublish(env, { trigger: 'cron' }));
  assert.deepEqual(res.posted.map((p) => p.href), ['/cap-1/', '/cap-2/', '/cap-3/']);
  assert.equal(calls.createSession.length, 1, 'one session per run');
  assert.equal(calls.createRecord.length, 3);
  const res2 = await quiet(() => bsky.runBlueskyPublish(envFor(withNewDemos(...extra), { BLUESKY_MAX_PER_RUN: '1' }), { trigger: 'cron' }));
  assert.deepEqual(res2.posted.map((p) => p.href), ['/cap-4/']);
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
  assert.deepEqual(bulk.previews.map((p) => p.href), ['/momotaro/', '/zz-new-b/']);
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

await test('scheduled(): digest only on "0 9 * * 1", Bluesky on "15 */2 * * *"', async () => {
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
  assert.equal(await run('15 */2 * * *'), 1, 'bluesky cron schedules only the publisher');
  assert.equal(await run('0 9 * * 1'), 1, 'weekly cron schedules only the digest');
  assert.equal(await run(undefined), 2, 'no cron string runs both');
  const cfg = readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.match(cfg, /"crons": \["0 9 \* \* 1", "15 \*\/2 \* \* \*"\]/);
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

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
