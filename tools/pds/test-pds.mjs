#!/usr/bin/env node
// Integration tests for the self-hosted did:web ATProto micro-PDS (src/pds-do.js) and its wiring
// (src/index.js routes, src/bluesky.js 'self-hosted-pds' publisher, src/admin.js PDS endpoints).
// Runs the real Worker modules in Node with:
//   - a `cloudflare:workers` shim (DurableObject base class) via node:module registerHooks,
//   - an in-memory ctx.storage.sql (node:sqlite) + transactionSync + WebSocket hibernation API,
//   - a WebSocketPair mock and a Response that accepts status 101,
//   - a D1 shim (node:sqlite) and a static-assets shim over ./public.
// Every firehose #commit is independently verified with verifyCommitInductive().
//   node tools/pds/test-pds.mjs
// Also imported by tools/bluesky/test.mjs for the shims (tests only run when this file is the entry point).
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

process.removeAllListeners('warning'); // silence node:sqlite ExperimentalWarning
const { DatabaseSync } = await import('node:sqlite');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC = path.join(ROOT, 'public');

// ---------------------------------------------------------------- Workers runtime shims
let shimsInstalled = false;
export function installWorkerShims() {
  if (shimsInstalled) return;
  shimsInstalled = true;
  const DO_SHIM = 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }';
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'cloudflare:workers') {
        return { url: `data:text/javascript,${encodeURIComponent(DO_SHIM)}`, format: 'module', shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });
  // Workers allows `new Response(null, { status: 101, webSocket })`; undici does not.
  const RealResponse = globalThis.Response;
  class WorkerResponse extends RealResponse {
    constructor(body, init = {}) {
      if (init && init.status === 101) {
        super(null, { ...init, status: 200 });
        Object.defineProperty(this, 'status', { value: 101 });
        this.webSocket = init.webSocket;
      } else {
        super(body, init);
      }
    }
  }
  globalThis.Response = WorkerResponse;
  globalThis.WebSocketPair = MockWebSocketPair;
}

class MockSocket {
  constructor(role) {
    this.role = role;
    this.peer = null;
    this.readyState = 1;
    this.received = [];
    this.closeInfo = null;
    this.attachment = null;
    this.onServerClose = null; // set by the ctx for hibernated server sockets
    this.waiters = [];
  }
  send(data) {
    if (this.readyState !== 1) throw new Error('WebSocket is closed');
    let v = data;
    if (typeof data !== 'string') {
      const u8 = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      v = Uint8Array.from(u8);
    }
    this.peer.#deliver(v);
  }
  #deliver(v) {
    this.received.push(v);
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }
  close(code = 1000, reason = '') {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.closeInfo = { code, reason, by: this.role };
    if (this.peer.readyState !== 3) {
      this.peer.closeInfo = { code, reason, by: this.role };
      if (this.role === 'client' && this.peer.onServerClose) this.peer.onServerClose(code, reason);
      else this.peer.readyState = 3;
    }
    const w = this.peer.waiters;
    this.peer.waiters = [];
    for (const f of w) f();
  }
  serializeAttachment(v) {
    this.attachment = structuredClone(v);
  }
  deserializeAttachment() {
    return this.attachment;
  }
  /** Test helper: wait until at least n messages have arrived (or the socket closed). */
  async waitFor(n, ms = 2000) {
    const deadline = Date.now() + ms;
    while (this.received.length < n && this.readyState !== 3) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${n} messages (got ${this.received.length})`);
      await new Promise((r) => {
        this.waiters.push(r);
        setTimeout(r, 25);
      });
    }
    return this.received;
  }
}
class MockWebSocketPair {
  constructor() {
    const client = new MockSocket('client');
    const server = new MockSocket('server');
    client.peer = server;
    server.peer = client;
    this[0] = client;
    this[1] = server;
  }
}

/** DO SqlStorage over node:sqlite: exec(query, ...bindings) -> cursor; BLOBs come back as ArrayBuffer. */
export class MemorySqlStorage {
  constructor() {
    this.db = new DatabaseSync(':memory:');
  }
  exec(query, ...bindings) {
    const params = bindings.map((b) => (b instanceof ArrayBuffer ? new Uint8Array(b) : b));
    const stmt = this.db.prepare(query);
    let rows = [];
    let rowsWritten = 0;
    if (/^\s*(select|with|pragma)\b/i.test(query) || /\breturning\b/i.test(query)) {
      rows = stmt.all(...params);
    } else {
      rowsWritten = Number(stmt.run(...params).changes || 0);
    }
    rows = rows.map((r) => {
      const o = {};
      for (const [k, v] of Object.entries(r)) o[k] = v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v;
      return o;
    });
    return {
      rowsRead: rows.length,
      rowsWritten,
      toArray: () => rows,
      one: () => {
        if (rows.length !== 1) throw new Error(`Expected exactly one result from SQL query, got ${rows.length}`);
        return rows[0];
      },
      [Symbol.iterator]: () => rows[Symbol.iterator](),
    };
  }
}

export function makeCtx(sql = new MemorySqlStorage()) {
  const sockets = new Set();
  const ctx = {
    obj: null,
    storage: {
      sql,
      transactionSync(fn) {
        sql.db.exec('BEGIN');
        try {
          const out = fn();
          sql.db.exec('COMMIT');
          return out;
        } catch (e) {
          sql.db.exec('ROLLBACK');
          throw e;
        }
      },
    },
    async blockConcurrencyWhile(fn) {
      return fn();
    },
    acceptWebSocket(ws) {
      sockets.add(ws);
      ws.onServerClose = (code, reason) => {
        sockets.delete(ws);
        ctx.obj?.webSocketClose(ws, code, reason, true);
        ws.readyState = 3;
      };
    },
    getWebSockets() {
      return [...sockets].filter((ws) => ws.readyState === 1);
    },
  };
  return ctx;
}

let pdsMod = null;
/** New AtprotoPds over (optionally shared) SQLite storage; returns { pds, ctx, binding }. */
export async function makePds(env = {}, sql) {
  installWorkerShims();
  pdsMod ??= await import(path.join(ROOT, 'src/pds-do.js'));
  const ctx = makeCtx(sql);
  const pds = new pdsMod.AtprotoPds(ctx, env);
  ctx.obj = pds;
  await Promise.resolve();
  const names = [];
  return { pds, ctx, sql: ctx.storage.sql, names, binding: { getByName: (n) => (names.push(n), pds) } };
}

// ---------------------------------------------------------------- D1 + ASSETS shims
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
    const r = this.db.sqlite.prepare(this.sql).run(...this.params);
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
export class D1 {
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
export function makeAssets(digest) {
  const calls = [];
  return {
    calls,
    async fetch(req) {
      const p = decodeURIComponent(new URL(req.url).pathname);
      calls.push(p);
      if (p === '/shared/digest.json') return new Response(JSON.stringify(digest), { headers: { 'content-type': 'application/json' } });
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

// ================================================================ tests
const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) await runTests();

async function runTests() {
  installWorkerShims();
  const cbor = await import(path.join(ROOT, 'src/atproto-cbor.js'));
  const mst = await import(path.join(ROOT, 'src/atproto-mst.js'));
  const bsky = await import(path.join(ROOT, 'src/bluesky.js'));
  const worker = (await import(path.join(ROOT, 'src/index.js'))).default;
  const { Cid, decodeCar, decodeTwoCborItems, decodeDagCborExact, encodeDagCbor, verifyLowSP256, verifyCarBlocks, isValidTid } = cbor;
  const { buildMst, getMstProofBlocks, verifyCommitInductive } = mst;

  const SITE = 'https://html-in-canvas.page';
  const HOST = 'html-in-canvas.page';
  const DID = `did:web:${HOST}`;
  const ADMIN = 'test-admin-token';
  const REAL_DIGEST = JSON.parse(readFileSync(path.join(PUBLIC, 'shared/digest.json'), 'utf8'));
  const NEW_POST = { href: '/momotaro/', title: 'Momotarō — peach boy ✨', added: '2026-12-30', blurb: 'A <canvas> retelling with 👩🏽‍💻 emoji and an <input type="file">.' };
  const EMPTY_ROOT = (await buildMst(new Map())).rootCid;
  const DB = new D1();
  const seenBodies = []; // every HTTP/RPC payload, scanned for private key material at the end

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
      if (typeof a[0] === 'string' && /^\{"src":"(bluesky|pds|atproto-oauth)"/.test(a[0])) return;
      origLog(...a);
    };
    try {
      return await fn();
    } finally {
      console.log = origLog;
    }
  };

  // One PDS shared by most tests (like production: a single "primary" object).
  const H = await makePds({ SITE_ORIGIN: SITE });
  const pds = H.pds;
  const env = (extra = {}) => ({ REPORTS: DB, ASSETS: makeAssets(REAL_DIGEST), SITE_ORIGIN: SITE, ATPROTO_PDS: H.binding, ADMIN_TOKEN: ADMIN, BLUESKY_MIN_GAP_HOURS: '0', ...extra });
  const get = async (p, e = env(), init = {}) => {
    const res = await quiet(() => worker.fetch(new Request(`${SITE}${p}`, init), e, { waitUntil() {} }));
    return res;
  };
  const getJson = async (p, e) => {
    const res = await get(p, e);
    const text = await res.text();
    seenBodies.push(text);
    return { res, data: JSON.parse(text) };
  };
  const getBytes = async (p, e) => {
    const res = await get(p, e);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { res, bytes };
  };
  const admin = (p, init = {}, e = env()) =>
    quiet(() =>
      worker.fetch(new Request(`${SITE}${p}`, { ...init, headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json', ...(init.headers || {}) } }), e, {
        waitUntil() {},
      }),
    );
  const subscribe = async (query = '') => {
    const res = await quiet(() =>
      worker.fetch(new Request(`${SITE}/xrpc/com.atproto.sync.subscribeRepos${query}`, { headers: { upgrade: 'websocket' } }), env(), {}),
    );
    assert.equal(res.status, 101);
    return res.webSocket;
  };
  const frameOf = (bytes) => {
    const [header, body] = decodeTwoCborItems(bytes);
    return { header, body };
  };
  /** Independently verify a #commit frame body against the published key and the previous data root. */
  async function verifyCommitFrame(body, prevDataCid, publicKeyMultibase) {
    assert.ok(body.commit instanceof Cid, 'commit is a CID link');
    assert.ok(body.blocks instanceof Uint8Array, 'blocks is CAR bytes');
    const carFile = decodeCar(body.blocks);
    assert.equal(carFile.roots.length, 1);
    assert.ok(carFile.roots[0].equals(body.commit), 'CAR root is the commit');
    await verifyCarBlocks(carFile.blocks);
    const commitBytes = carFile.blocks.get(body.commit.toString());
    assert.ok(commitBytes, 'commit block present');
    const out = await verifyCommitInductive({ commitBytes, blocks: carFile.blocks, expectedDid: DID, publicKeyMultibase, prevDataCid, ops: body.ops });
    assert.equal(out.ok, true);
    assert.equal(out.commit.rev, body.rev);
    assert.equal(out.commit.version, 3);
    assert.equal(out.commit.prev, null);
    return out.commit;
  }

  let ident0;
  await test('auto-bootstrap: did:web identity, P-256 key, profile record, signed v3 commit, #account/#identity/#commit', async () => {
    const ident = await quiet(() => pds.getIdentity(SITE));
    seenBodies.push(JSON.stringify(ident));
    ident0 = ident;
    assert.equal(ident.did, DID);
    assert.equal(ident.handle, HOST);
    assert.equal(ident.pdsUrl, SITE);
    assert.match(ident.publicKeyMultibase, /^zDn[1-9A-HJ-NP-Za-km-z]+$/);
    assert.ok(isValidTid(ident.rev), `rev ${ident.rev} is a TID`);
    assert.match(ident.commitCid, /^bafyrei/);
    assert.equal(ident.recordsCount, 1);
    assert.equal(ident.blobsCount, 0);
    assert.equal(ident.connectedSubscribers, 0);
    assert.equal(ident.firehoseSeq, 3);
    assert.ok(!('privateJwk' in ident) && !JSON.stringify(ident).includes('"d"'), 'no private key material');
    const events = H.sql.exec('SELECT seq, event_type FROM firehose_events ORDER BY seq').toArray();
    assert.deepEqual(events.map((e) => [e.seq, e.event_type]), [[1, '#account'], [2, '#identity'], [3, '#commit']]);
    const profile = await pds.getProfile(SITE);
    assert.equal(profile.$type, 'app.bsky.actor.profile');
    assert.equal(profile.displayName, 'HTML-in-canvas experiments');
    assert.equal(profile.description, `Live HTML-in-canvas experiments by @paul.kinlan.me: WebGL, WebGPU, Three.js, forms and native-style UI primitives. https://${HOST}`);
    // Idempotent fast path: same identity, no new commit.
    const again = await pds.getIdentity('https://some-other-host.workers.dev');
    assert.equal(again.did, DID, 'DID pinned to SITE_ORIGIN, not the request host');
    assert.equal(again.commitCid, ident.commitCid);
    // Initial commit verifies inductively from the empty repo.
    const rows = H.sql.exec('SELECT event_type, frame FROM firehose_events ORDER BY seq').toArray();
    const acct = frameOf(new Uint8Array(rows[0].frame));
    assert.deepEqual(acct.header, { op: 1, t: '#account' });
    assert.equal(acct.body.did, DID);
    assert.equal(acct.body.active, true);
    assert.equal(acct.body.seq, 1);
    const idf = frameOf(new Uint8Array(rows[1].frame));
    assert.deepEqual(idf.header, { op: 1, t: '#identity' });
    assert.equal(idf.body.handle, HOST);
    const c = frameOf(new Uint8Array(rows[2].frame));
    assert.deepEqual(c.header, { op: 1, t: '#commit' });
    assert.equal(c.body.seq, 3);
    assert.equal(c.body.repo, DID);
    assert.equal(c.body.since, null);
    assert.equal(c.body.rebase, false);
    assert.equal(c.body.tooBig, false);
    assert.deepEqual(c.body.blobs, []);
    assert.equal(c.body.ops.length, 1);
    assert.equal(c.body.ops[0].action, 'create');
    assert.equal(c.body.ops[0].path, 'app.bsky.actor.profile/self');
    await verifyCommitFrame(c.body, EMPTY_ROOT, ident.publicKeyMultibase);
  });

  await test('/.well-known/did.json (Multikey zDn… + #atproto_pds) and /.well-known/atproto-did via src/index.js', async () => {
    let { res, data } = await getJson('/.well-known/did.json');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(data['@context'], ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1']);
    assert.equal(data.id, DID);
    assert.deepEqual(data.alsoKnownAs, [`at://${HOST}`]);
    assert.deepEqual(data.verificationMethod, [{ id: `${DID}#atproto`, type: 'Multikey', controller: DID, publicKeyMultibase: ident0.publicKeyMultibase }]);
    assert.deepEqual(data.service, [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: SITE }]);
    assert.deepEqual(await pds.getDidDocument(SITE), data);
    res = await get('/.well-known/atproto-did');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(await res.text(), DID);
    assert.deepEqual(H.names.slice(-1), ['primary'], 'routes to the "primary" object');
    // An explicit override DID (external account) still wins; clearing it restores the did:web.
    res = await get('/.well-known/atproto-did', env({ ATPROTO_DID: 'did:plc:kinlanpaulhtmlincanvas22' }));
    assert.equal(await res.text(), 'did:plc:kinlanpaulhtmlincanvas22');
    res = await admin('/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: 'did:plc:htmlincanvassitedid22222' }) });
    assert.equal(res.status, 200);
    assert.equal(await (await get('/.well-known/atproto-did')).text(), 'did:plc:htmlincanvassitedid22222');
    await admin('/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: '' }) });
    assert.equal(await (await get('/.well-known/atproto-did')).text(), DID);
    // No binding at all: did.json / xrpc 404 cleanly, atproto-did falls back to the old 404.
    const bare = { REPORTS: DB, ASSETS: makeAssets(REAL_DIGEST), SITE_ORIGIN: SITE };
    assert.equal((await get('/.well-known/did.json', bare)).status, 404);
    assert.equal((await get('/xrpc/com.atproto.sync.listRepos', bare)).status, 404);
    assert.equal((await get('/.well-known/atproto-did', bare)).status, 404);
  });

  await test('server/identity/sync/repo JSON routes: describeServer, resolveHandle, listRepos, getLatestCommit, getRepoStatus, describeRepo, errors', async () => {
    let { res, data } = await getJson('/xrpc/com.atproto.server.describeServer');
    assert.equal(res.status, 200);
    assert.equal(data.did, DID);
    assert.equal(data.inviteCodeRequired, true);
    assert.deepEqual(data.availableUserDomains, []);
    ({ data } = await getJson(`/xrpc/com.atproto.identity.resolveHandle?handle=${HOST}`));
    assert.deepEqual(data, { did: DID });
    ({ res, data } = await getJson('/xrpc/com.atproto.identity.resolveHandle?handle=someone.else'));
    assert.equal(res.status, 400);
    assert.equal(data.error, 'HandleNotFound');
    ({ data } = await getJson('/xrpc/com.atproto.sync.listRepos'));
    assert.deepEqual(data, { repos: [{ did: DID, head: ident0.commitCid, rev: ident0.rev, active: true }] });
    ({ data } = await getJson(`/xrpc/com.atproto.sync.getLatestCommit?did=${DID}`));
    assert.deepEqual(data, { cid: ident0.commitCid, rev: ident0.rev });
    ({ data } = await getJson(`/xrpc/com.atproto.sync.getRepoStatus?did=${DID}`));
    assert.deepEqual(data, { did: DID, active: true, rev: ident0.rev });
    ({ data } = await getJson(`/xrpc/com.atproto.repo.describeRepo?repo=${HOST}`));
    assert.equal(data.did, DID);
    assert.equal(data.handle, HOST);
    assert.equal(data.handleIsCorrect, true);
    assert.deepEqual(data.collections, ['app.bsky.actor.profile']);
    assert.equal(data.didDoc.id, DID);
    ({ res, data } = await getJson(`/xrpc/com.atproto.repo.getRecord?repo=${DID}&collection=app.bsky.actor.profile&rkey=self`));
    assert.equal(res.status, 200);
    assert.equal(data.uri, `at://${DID}/app.bsky.actor.profile/self`);
    assert.equal(data.value.displayName, 'HTML-in-canvas experiments');
    ({ res, data } = await getJson(`/xrpc/com.atproto.sync.getLatestCommit?did=did:plc:someoneelse`));
    assert.equal(res.status, 404);
    assert.equal(data.error, 'RepoNotFound');
    ({ res, data } = await getJson(`/xrpc/com.atproto.sync.getLatestCommit`));
    assert.equal(res.status, 400);
    ({ res, data } = await getJson(`/xrpc/com.atproto.repo.getRecord?repo=${DID}&collection=app.bsky.feed.post&rkey=3nope`));
    assert.equal(res.status, 404);
    assert.equal(data.error, 'RecordNotFound');
    ({ res, data } = await getJson('/xrpc/com.atproto.repo.createRecord'));
    assert.equal(res.status, 501, 'no write XRPC endpoints exist');
    res = await get('/xrpc/com.atproto.repo.createRecord', env(), { method: 'POST', body: '{}' });
    assert.equal(res.status, 405);
    res = await get('/xrpc/com.atproto.sync.listRepos', env(), { method: 'OPTIONS' });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    ({ res } = await getJson('/xrpc/_health'));
    assert.equal(res.status, 200);
  });

  await test('firehose: cursor=0 replays history; live commits (create/update/delete) verify via verifyCommitInductive', async () => {
    const ws = await subscribe('?cursor=0');
    await ws.waitFor(3);
    assert.deepEqual(ws.received.map((b) => frameOf(b).header.t), ['#account', '#identity', '#commit']);
    assert.equal(H.ctx.getWebSockets().length, 1);
    assert.equal((await pds.getIdentity(SITE)).connectedSubscribers, 1);
    const live = await subscribe(''); // no cursor: live only
    let prev = await pds.getIdentity(SITE);
    const pub = prev.publicKeyMultibase;
    const steps = [
      [{ action: 'create', collection: 'app.bsky.feed.post', rkey: '3lzzzzzzzzzz2', record: { text: 'hello 👋', createdAt: '2026-12-04T00:00:00.000Z' } }],
      [
        { action: 'create', collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text: 'second', createdAt: '2026-12-04T00:00:01.000Z' } },
        { action: 'update', collection: 'app.bsky.feed.post', rkey: '3lzzzzzzzzzz2', record: { text: 'hello (edited)', createdAt: '2026-12-04T00:00:00.000Z' } },
      ],
      [{ action: 'delete', collection: 'app.bsky.feed.post', rkey: '3lzzzzzzzzzz2' }],
    ];
    let n = 3;
    for (const ops of steps) {
      const before = await pds.getIdentity(SITE);
      const out = await quiet(() => pds.commitOps(SITE, ops));
      seenBodies.push(JSON.stringify(out));
      assert.equal(out.did, DID);
      assert.ok(out.rev > before.rev, 'rev strictly increases');
      assert.equal(out.results.length, ops.length);
      n += 1;
      await ws.waitFor(n);
      const { header, body } = frameOf(ws.received[n - 1]);
      assert.deepEqual(header, { op: 1, t: '#commit' });
      assert.equal(body.rev, out.rev);
      assert.equal(body.since, before.rev);
      assert.ok(body.prevData instanceof Cid && body.prevData.toString() === before.dataCid, 'prevData = previous MST root');
      assert.equal(body.commit.toString(), out.commitCid);
      assert.equal(body.seq, (await pds.getIdentity(SITE)).firehoseSeq);
      for (const op of body.ops) {
        if (op.action === 'create') assert.ok(op.cid instanceof Cid && !('prev' in op));
        if (op.action === 'update') assert.ok(op.cid instanceof Cid && op.prev instanceof Cid);
        if (op.action === 'delete') assert.ok(op.cid === null && op.prev instanceof Cid);
      }
      const commit = await verifyCommitFrame(body, Cid.fromString(before.dataCid), pub);
      assert.equal(commit.data.toString(), (await pds.getIdentity(SITE)).dataCid);
      // Tampering with an op makes inductive verification fail.
      const carFile = decodeCar(body.blocks);
      const bad = body.ops.map((o) => ({ ...o, path: o.path.replace(/\/[^/]+$/, '/3aaaaaaaaaaa2') }));
      await assert.rejects(
        verifyCommitInductive({ commitBytes: carFile.blocks.get(out.commitCid), blocks: carFile.blocks, expectedDid: DID, publicKeyMultibase: pub, prevDataCid: Cid.fromString(before.dataCid), ops: bad }),
      );
      prev = before;
    }
    await live.waitFor(3);
    assert.equal(live.received.length, 3, 'live subscriber got exactly the 3 new commits');
    // Reconnect with a cursor in the middle: only later events.
    const mid = await subscribe('?cursor=4');
    await mid.waitFor(2);
    assert.deepEqual(mid.received.map((b) => frameOf(b).body.seq), [5, 6]);
    // Validation errors never write.
    const seqBefore = (await pds.getIdentity(SITE)).firehoseSeq;
    await assert.rejects(pds.commitOps(SITE, [{ action: 'delete', collection: 'app.bsky.feed.post', rkey: '3nothere22222' }]), /RecordNotFound/);
    await assert.rejects(pds.commitOps(SITE, [{ action: 'create', collection: 'not-an-nsid', record: {} }]), /InvalidRequest/);
    await assert.rejects(pds.commitOps(SITE, [{ action: 'create', collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.like' } }]), /InvalidRecord/);
    await assert.rejects(pds.commitOps(SITE, [{ action: 'create', collection: 'app.bsky.feed.post', rkey: 'self', record: { text: 'x', n: 1.5 } }]), /InvalidRecord: .*floats/);
    assert.equal((await pds.getIdentity(SITE)).firehoseSeq, seqBefore);
    // Client hang-up: the hibernated socket is released.
    ws.close(1000, 'bye');
    live.close(1000, 'bye');
    mid.close(1000, 'bye');
    assert.equal(H.ctx.getWebSockets().length, 0);
  });

  await test('subscribeRepos: FutureCursor error frame + close 1008; 426 without upgrade; 400 bad cursor', async () => {
    const ws = await subscribe('?cursor=999999');
    await ws.waitFor(1);
    const { header, body } = frameOf(ws.received[0]);
    assert.deepEqual(header, { op: -1 });
    assert.equal(body.error, 'FutureCursor');
    assert.equal(ws.readyState, 3);
    assert.equal(ws.closeInfo.code, 1008);
    assert.equal(H.ctx.getWebSockets().length, 0);
    const res = await get('/xrpc/com.atproto.sync.subscribeRepos');
    assert.equal(res.status, 426);
    const bad = await quiet(() => worker.fetch(new Request(`${SITE}/xrpc/com.atproto.sync.subscribeRepos?cursor=-3`, { headers: { upgrade: 'websocket' } }), env(), {}));
    assert.equal(bad.status, 400);
  });

  await test('concurrent commitOps serialize: unique monotonic revs, every frame chains since/prevData', async () => {
    const start = await pds.getIdentity(SITE);
    const outs = await quiet(() =>
      Promise.all([1, 2, 3, 4, 5].map((i) => pds.commitOps(SITE, [{ action: 'create', collection: 'app.bsky.feed.post', record: { text: `parallel ${i}`, createdAt: new Date().toISOString() } }]))),
    );
    const revs = outs.map((o) => o.rev);
    assert.equal(new Set(revs).size, 5);
    const frames = H.sql.exec('SELECT frame FROM firehose_events WHERE seq > ? ORDER BY seq', start.firehoseSeq).toArray().map((r) => frameOf(new Uint8Array(r.frame)).body);
    assert.equal(frames.length, 5);
    let prevRev = start.rev;
    let prevData = Cid.fromString(start.dataCid);
    for (const b of frames) {
      assert.equal(b.since, prevRev);
      assert.ok(b.rev > prevRev);
      const commit = await verifyCommitFrame(b, prevData, start.publicKeyMultibase);
      prevRev = b.rev;
      prevData = commit.data;
    }
  });

  await test('getRepo: CARv1 roundtrip (commit + MST + records), signature, and inductive proof from the empty repo', async () => {
    const ident = await pds.getIdentity(SITE);
    const { res, bytes } = await getBytes(`/xrpc/com.atproto.sync.getRepo?did=${DID}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/vnd.ipld.car');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const carFile = decodeCar(bytes);
    assert.equal(carFile.roots[0].toString(), ident.commitCid);
    await verifyCarBlocks(carFile.blocks);
    const commit = decodeDagCborExact(carFile.blocks.get(ident.commitCid));
    assert.equal(commit.did, DID);
    assert.equal(commit.version, 3);
    assert.equal(commit.rev, ident.rev);
    const { sig, ...unsigned } = commit;
    assert.equal(sig.length, 64);
    assert.equal(await verifyLowSP256(ident.publicKeyMultibase, encodeDagCbor(unsigned), sig), true);
    // Rebuild the MST from listRecords and compare roots; every MST block is in the CAR.
    const entries = new Map();
    for (const coll of ['app.bsky.actor.profile', 'app.bsky.feed.post']) {
      let cursor = '';
      for (;;) {
        const { data } = await getJson(`/xrpc/com.atproto.repo.listRecords?repo=${DID}&collection=${coll}&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
        for (const r of data.records) entries.set(r.uri.split('/').slice(3).join('/'), Cid.fromString(r.cid));
        if (!data.cursor) break;
        cursor = data.cursor;
      }
    }
    assert.equal(entries.size, ident.recordsCount);
    const rebuilt = await buildMst(entries);
    assert.ok(rebuilt.rootCid.equals(commit.data), 'MST root matches commit.data');
    for (const k of rebuilt.blocks.keys()) assert.ok(carFile.blocks.has(k), `MST block ${k} in CAR`);
    for (const c of entries.values()) assert.ok(carFile.blocks.has(c.toString()), 'record block in CAR');
    const ops = [...entries].map(([p, cid]) => ({ action: 'create', path: p, cid }));
    const v = await verifyCommitInductive({ commitBytes: carFile.blocks.get(ident.commitCid), blocks: carFile.blocks, expectedDid: DID, publicKeyMultibase: ident.publicKeyMultibase, prevDataCid: EMPTY_ROOT, ops });
    assert.equal(v.ok, true);
    // listRecords ordering: newest first by default, ascending with reverse=true.
    const { data: desc } = await getJson(`/xrpc/com.atproto.repo.listRecords?repo=${DID}&collection=app.bsky.feed.post`);
    const { data: asc } = await getJson(`/xrpc/com.atproto.repo.listRecords?repo=${DID}&collection=app.bsky.feed.post&reverse=true`);
    assert.deepEqual(desc.records.map((r) => r.uri), asc.records.map((r) => r.uri).reverse());
    // getCheckout alias + getBlocks.
    const { bytes: checkout } = await getBytes(`/xrpc/com.atproto.sync.getCheckout?did=${DID}`);
    assert.equal(decodeCar(checkout).roots[0].toString(), ident.commitCid);
    const someRecord = [...entries.values()][0].toString();
    const { res: br, bytes: bb } = await getBytes(`/xrpc/com.atproto.sync.getBlocks?did=${DID}&cids=${ident.commitCid}&cids=${someRecord}`);
    assert.equal(br.status, 200);
    const got = decodeCar(bb);
    assert.deepEqual(got.roots, []);
    assert.deepEqual([...got.blocks.keys()].sort(), [ident.commitCid, someRecord].sort());
    const missing = await get(`/xrpc/com.atproto.sync.getBlocks?did=${DID}&cids=bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`);
    assert.equal(missing.status, 400);
  });

  await test('sync.getRecord: commit + MST proof path + record block (and proof of absence)', async () => {
    const ident = await pds.getIdentity(SITE);
    const { data } = await getJson(`/xrpc/com.atproto.repo.listRecords?repo=${DID}&collection=app.bsky.feed.post&limit=1`);
    const rkey = data.records[0].uri.split('/').pop();
    const recCid = data.records[0].cid;
    const { res, bytes } = await getBytes(`/xrpc/com.atproto.sync.getRecord?did=${DID}&collection=app.bsky.feed.post&rkey=${rkey}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/vnd.ipld.car');
    const carFile = decodeCar(bytes);
    await verifyCarBlocks(carFile.blocks);
    assert.equal(carFile.roots[0].toString(), ident.commitCid);
    const commit = decodeDagCborExact(carFile.blocks.get(ident.commitCid));
    const proof = getMstProofBlocks(commit.data, carFile.blocks, `app.bsky.feed.post/${rkey}`);
    assert.ok(proof.size >= 1 && proof.has(commit.data.toString()), 'proof walks from the root within the CAR');
    assert.ok(carFile.blocks.has(recCid), 'record block included');
    assert.equal(carFile.blocks.size, 1 + proof.size + 1, 'only commit + proof + record');
    const absent = decodeCar((await getBytes(`/xrpc/com.atproto.sync.getRecord?did=${DID}&collection=app.bsky.feed.post&rkey=3zzzzzzzzzzz2`)).bytes);
    assert.ok(absent.blocks.has(ident.commitCid) && absent.blocks.has(commit.data.toString()));
  });

  await test('putBlob + sync.getBlob + listBlobs (raw CID, stored mime, 404, idempotent)', async () => {
    const bytes = new Uint8Array(readFileSync(path.join(PUBLIC, 'social.jpg')));
    const ref = await pds.putBlob(SITE, 'image/jpeg', bytes);
    seenBodies.push(JSON.stringify(ref));
    const expected = await Cid.fromRaw(bytes);
    assert.deepEqual(ref, { $type: 'blob', ref: { $link: expected.toString() }, mimeType: 'image/jpeg', size: bytes.length });
    assert.match(ref.ref.$link, /^bafkrei/);
    assert.deepEqual(await pds.putBlob(SITE, 'image/jpeg', bytes), ref, 'idempotent');
    const { res, bytes: got } = await getBytes(`/xrpc/com.atproto.sync.getBlob?did=${DID}&cid=${ref.ref.$link}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(got, bytes);
    assert.equal((await get(`/xrpc/com.atproto.sync.getBlob?did=${DID}&cid=bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`)).status, 404);
    const { data } = await getJson(`/xrpc/com.atproto.sync.listBlobs?did=${DID}`);
    assert.deepEqual(data.cids, [ref.ref.$link]);
    assert.equal((await pds.getIdentity(SITE)).blobsCount, 1);
    await assert.rejects(pds.putBlob(SITE, 'image/jpeg', new Uint8Array(0)), /empty blob/);
  });

  await test('restart: a fresh AtprotoPds over the same SQLite keeps the identity, rebuilds the MST, keeps committing', async () => {
    const before = await pds.getIdentity(SITE);
    const H2 = await makePds({ SITE_ORIGIN: SITE }, H.sql);
    const after = await H2.pds.getIdentity(SITE);
    assert.equal(after.did, before.did);
    assert.equal(after.publicKeyMultibase, before.publicKeyMultibase);
    assert.equal(after.commitCid, before.commitCid);
    const out = await quiet(() => H2.pds.commitOps(SITE, [{ action: 'create', collection: 'app.bsky.feed.post', record: { text: 'after restart', createdAt: new Date().toISOString() } }]));
    assert.ok(out.rev > before.rev);
    const last = H.sql.exec('SELECT frame FROM firehose_events ORDER BY seq DESC LIMIT 1').toArray()[0];
    await verifyCommitFrame(frameOf(new Uint8Array(last.frame)).body, Cid.fromString(before.dataCid), before.publicKeyMultibase);
  });

  await test("bluesky.js 'self-hosted-pds' end to end: baseline auto-seed, social.jpg blob, facets, D1 ledger, firehose, requestCrawl", async () => {
    const crawlCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u === 'https://bsky.network/xrpc/com.atproto.sync.requestCrawl') {
        crawlCalls.push(JSON.parse(init.body));
        return Response.json({});
      }
      throw new Error(`network not allowed in this test: ${u}`);
    };
    assert.equal(await bsky.authMode(env()), 'self-hosted-pds');
    assert.equal(await bsky.authMode(env({ BLUESKY_PUBLISHER_MODE: 'external', BLUESKY_HANDLE: 'x.test', BLUESKY_APP_PASSWORD: 'p' })), 'app-password');
    assert.equal(await bsky.authMode(env({ BLUESKY_PUBLISHER_MODE: 'external' })), '', 'external with no credentials is unconfigured');
    // First cron run: seeds the baseline, posts nothing, touches no PDS state.
    const seqBefore = (await pds.getIdentity(SITE)).firehoseSeq;
    const first = await quiet(() => bsky.runBlueskyPublish(env(), { trigger: 'cron' }));
    assert.equal(first.action, 'seeded_baseline', JSON.stringify(first));
    assert.equal(first.seededCount, REAL_DIGEST.pages.length);
    assert.equal((await pds.getIdentity(SITE)).firehoseSeq, seqBefore);
    // A new demo appears: cron posts it into the self-hosted repo.
    const digest = { ...REAL_DIGEST, pages: [...REAL_DIGEST.pages, NEW_POST] };
    const e = env({ ASSETS: makeAssets(digest) });
    const blobsBefore = (await pds.getIdentity(SITE)).blobsCount;
    const ws = await subscribe('?cursor=' + seqBefore);
    // A connected subscriber means no crawl request; disconnect it first to exercise requestCrawl.
    ws.close();
    const res = await quiet(() => bsky.runBlueskyPublish(e, { trigger: 'cron' }));
    seenBodies.push(JSON.stringify(res));
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.posted.length, 1);
    const entry = res.posted[0];
    assert.match(entry.atUri, new RegExp(`^at://${DID}/app\\.bsky\\.feed\\.post/[2-7a-z]{13}$`));
    const rkey = entry.atUri.split('/').pop();
    assert.equal(entry.webUrl, `https://bsky.app/profile/${HOST}/post/${rkey}`);
    assert.ok(e.ASSETS.calls.includes('/momotaro/social.jpg') && e.ASSETS.calls.includes('/social.jpg'), 'fell back to /social.jpg');
    const ident = await pds.getIdentity(SITE);
    assert.equal(ident.blobsCount, blobsBefore, 'same social.jpg bytes dedupe to the existing blob');
    // Record contents via the public XRPC route.
    const { data } = await getJson(`/xrpc/com.atproto.repo.getRecord?repo=${DID}&collection=app.bsky.feed.post&rkey=${rkey}`);
    assert.equal(data.cid, entry.cid);
    const rec = data.value;
    assert.equal(rec.$type, 'app.bsky.feed.post');
    assert.deepEqual(rec.langs, ['en']);
    const composed = bsky.composePost(NEW_POST, e);
    assert.equal(rec.text, composed.text);
    assert.deepEqual(rec.facets, composed.facets);
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const link = rec.facets.find((f) => f.features[0].$type === 'app.bsky.richtext.facet#link');
    assert.equal(dec.decode(enc.encode(rec.text).slice(link.index.byteStart, link.index.byteEnd)), 'https://html-in-canvas.page/momotaro/');
    assert.equal(rec.embed.$type, 'app.bsky.embed.external');
    assert.equal(rec.embed.external.uri, 'https://html-in-canvas.page/momotaro/');
    const social = new Uint8Array(readFileSync(path.join(PUBLIC, 'social.jpg')));
    assert.deepEqual(rec.embed.external.thumb, { $type: 'blob', ref: { $link: (await Cid.fromRaw(social)).toString() }, mimeType: 'image/jpeg', size: social.length });
    const blob = await getBytes(`/xrpc/com.atproto.sync.getBlob?did=${DID}&cid=${rec.embed.external.thumb.ref.$link}`);
    assert.deepEqual(blob.bytes, social);
    // D1 ledger.
    const row = DB.sqlite.prepare('SELECT * FROM bluesky_posts WHERE href = ?').get('/momotaro/');
    assert.equal(row.status, 'posted');
    assert.equal(row.at_uri, entry.atUri);
    assert.equal(row.cid, entry.cid);
    assert.equal(row.web_url, entry.webUrl);
    assert.equal(row.post_text, rec.text);
    // Firehose frame for the post verifies; the blob ref is a real CID link inside the record block.
    const last = frameOf(new Uint8Array(H.sql.exec('SELECT frame FROM firehose_events ORDER BY seq DESC LIMIT 1').toArray()[0].frame)).body;
    assert.equal(last.ops[0].path, `app.bsky.feed.post/${rkey}`);
    const commit = await verifyCommitFrame(last, last.prevData, ident.publicKeyMultibase);
    const recordBlock = decodeDagCborExact(decodeCar(last.blocks).blocks.get(entry.cid));
    assert.ok(recordBlock.embed.external.thumb.ref instanceof Cid, 'thumb.ref is a DAG-CBOR CID link');
    assert.equal(commit.rev, ident.rev);
    // Best-effort relay crawl: nobody was subscribed.
    assert.deepEqual(crawlCalls, [{ hostname: HOST }]);
    assert.equal(res.crawl.requested, true);
    assert.equal(res.crawl.ok, true);
    assert.equal(ident.lastCrawlStatus, 'HTTP 200');
    // With a subscriber connected, no crawl is requested; a re-run posts nothing new.
    const sub = await subscribe('');
    const again = await quiet(() => bsky.runBlueskyPublish(e, { trigger: 'cron' }));
    assert.equal(again.action, 'nothing_pending');
    const manual = await quiet(() => bsky.runBlueskyPublish(e, { trigger: 'manual', href: '/momotaro/' }));
    assert.equal(manual.status, 409, 'already posted');
    const forced = await quiet(() => bsky.runBlueskyPublish(e, { trigger: 'manual', href: '/momotaro/', force: true }));
    assert.equal(forced.ok, true, JSON.stringify(forced));
    assert.equal(forced.crawl.requested, false);
    assert.equal(forced.crawl.reason, 'relay-subscribed');
    assert.equal(crawlCalls.length, 1);
    await sub.waitFor(1);
    assert.equal(frameOf(sub.received[0]).header.t, '#commit', 'live subscriber saw the forced post');
    sub.close();
    // BLUESKY_MAX_PER_RUN still caps a run.
    const many = [1, 2, 3, 4].map((i) => ({ href: `/pds-cap-${i}/`, title: `Cap ${i}`, added: `2026-12-2${i}`, blurb: `Cap ${i}.` }));
    const capped = await quiet(() => bsky.runBlueskyPublish(env({ ASSETS: makeAssets({ ...digest, pages: [...digest.pages, ...many] }), BLUESKY_MAX_PER_RUN: '2' }), { trigger: 'cron' }));
    assert.deepEqual(capped.posted.map((p) => p.href), ['/pds-cap-1/', '/pds-cap-2/']);
  });

  await test("bluesky.js 'self-hosted-pds': a failed commit is 'failed' (retryable), never stuck, when the rkey did not land", async () => {
    globalThis.fetch = async () => Response.json({});
    const digest = { ...REAL_DIGEST, pages: [...REAL_DIGEST.pages, { href: '/pds-fail/', title: 'Fail', added: '2026-12-31', blurb: 'x.' }] };
    const real = pds.commitOps;
    pds.commitOps = async () => {
      throw new Error('simulated DO failure');
    };
    try {
      const res = await quiet(() => bsky.runBlueskyPublish(env({ ASSETS: makeAssets(digest) }), { trigger: 'cron' }));
      assert.equal(res.failed.length, 1, JSON.stringify(res));
      assert.equal(res.stuck.length, 0);
      assert.match(res.failed[0].error, /self-hosted PDS commit failed: simulated DO failure/);
      assert.equal(DB.sqlite.prepare('SELECT status FROM bluesky_posts WHERE href = ?').get('/pds-fail/').status, 'failed');
    } finally {
      pds.commitOps = real;
    }
    const retry = await quiet(() => bsky.runBlueskyPublish(env({ ASSETS: makeAssets(digest) }), { trigger: 'cron' }));
    assert.equal(retry.posted[0].href, '/pds-fail/');
    // The commit landed but the reply was lost: resolved by rkey, recorded as posted exactly once.
    const digest2 = { ...digest, pages: [...digest.pages, { href: '/pds-lost-reply/', title: 'Lost', added: '2027-01-01', blurb: 'y.' }] };
    pds.commitOps = async (...a) => {
      await real.apply(pds, a);
      throw new Error('connection reset after commit');
    };
    try {
      const res = await quiet(() => bsky.runBlueskyPublish(env({ ASSETS: makeAssets(digest2) }), { trigger: 'cron' }));
      assert.equal(res.posted.length, 1, JSON.stringify(res));
      const r = DB.sqlite.prepare('SELECT * FROM bluesky_posts WHERE href = ?').get('/pds-lost-reply/');
      assert.equal(r.status, 'posted');
      assert.match(r.at_uri, new RegExp(`^at://${DID}/`));
    } finally {
      pds.commitOps = real;
    }
  });

  await test('admin: dashboard shows the active self-hosted PDS (no "Not configured"); GET /api/admin/pds; crawl + profile endpoints', async () => {
    const crawlCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === 'https://bsky.network/xrpc/com.atproto.sync.requestCrawl') {
        crawlCalls.push(JSON.parse(init.body));
        return Response.json({ error: 'RateLimited', message: 'slow down' }, { status: 429 });
      }
      throw new Error(`network not allowed: ${url}`);
    };
    let res = await admin('/api/admin/bluesky');
    let data = await res.json();
    seenBodies.push(JSON.stringify(data));
    assert.equal(res.status, 200);
    assert.equal(data.configured, true);
    assert.equal(data.mode, 'self-hosted-pds');
    assert.equal(data.modeLabel, 'Self-hosted ATProto micro-PDS');
    assert.equal(data.handle, HOST);
    assert.equal(data.did, DID);
    assert.equal(data.pds, SITE);
    assert.equal(data.selfHosted.active, true);
    assert.ok(data.selfHosted.recordsCount > 1);
    const html = await (await admin('/admin/')).text();
    for (const needle of ['Self-hosted ATProto micro-PDS (Active)', '@html-in-canvas.page', 'did:web:html-in-canvas.page', 'btn-pds-crawl', 'requestCrawl', 'pds-display-name', 'pds-description', 'btn-pds-profile', 'pds-profile-card', 'btn-pds-apply-defaults', 'btn-pds-avatar-upload', 'btn-pds-banner-upload', '/.well-known/did.json', 'com.atproto.repo.describeRepo', 'com.atproto.sync.listRepos', 'Advanced: publish to an external ATProto account instead', 'Connect via ATProto OAuth', 'btn-bsky-seed', 'btn-bsky-dry', 'btn-bsky-next']) {
      assert.ok(html.includes(needle), `dashboard has ${needle}`);
    }
    assert.ok(!/not configured/i.test(html), 'no "Not configured" warning');
    assert.ok(html.indexOf('id="pds"') < html.indexOf('<details class="atp-box" id="atp-advanced">'), 'PDS panel first, external account collapsed below');
    new Function(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);
    // GET identity + profile.
    res = await admin('/api/admin/pds');
    data = await res.json();
    seenBodies.push(JSON.stringify(data));
    assert.equal(data.identity.did, DID);
    assert.equal(data.profile.displayName, 'HTML-in-canvas experiments');
    // Crawl: relay error is reported, persisted, and never throws.
    res = await admin('/api/admin/pds/crawl', { method: 'POST', body: '{}' });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, false);
    assert.equal(data.status, 'HTTP 429');
    assert.match(data.error, /RateLimited: slow down/);
    assert.deepEqual(crawlCalls, [{ hostname: HOST }]);
    let ident = await pds.getIdentity(SITE);
    assert.equal(ident.lastCrawlStatus, 'HTTP 429');
    assert.match(ident.lastCrawlError, /RateLimited/);
    assert.ok(ident.lastCrawlAt > 0);
    // SKIP_RELAY_CRAWL never calls out.
    const skipH = await makePds({ SITE_ORIGIN: SITE, SKIP_RELAY_CRAWL: '1' });
    const skipped = await quiet(() => skipH.pds.requestCrawl(SITE));
    assert.equal(skipped.status, 'skipped');
    assert.equal(crawlCalls.length, 1);
    // Profile update is a real signed commit.
    const before = await pds.getIdentity(SITE);
    res = await admin('/api/admin/pds/profile', { method: 'POST', body: JSON.stringify({ displayName: 'HTML in Canvas ✨', description: 'New bio. https://html-in-canvas.page' }) });
    data = await res.json();
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.ok(data.rev > before.rev);
    const { data: prof } = await getJson(`/xrpc/com.atproto.repo.getRecord?repo=${DID}&collection=app.bsky.actor.profile&rkey=self`);
    assert.equal(prof.value.displayName, 'HTML in Canvas ✨');
    assert.equal(prof.value.description, 'New bio. https://html-in-canvas.page');
    assert.equal(prof.value.$type, 'app.bsky.actor.profile');
    assert.ok(prof.value.createdAt, 'other profile fields kept');
    const last = frameOf(new Uint8Array(H.sql.exec('SELECT frame FROM firehose_events ORDER BY seq DESC LIMIT 1').toArray()[0].frame)).body;
    assert.deepEqual(last.ops.map((o) => [o.action, o.path]), [['update', 'app.bsky.actor.profile/self']]);
    await verifyCommitFrame(last, Cid.fromString(before.dataCid), before.publicKeyMultibase);
    res = await admin('/api/admin/pds/profile', { method: 'POST', body: JSON.stringify({ displayName: 'x'.repeat(65) }) });
    assert.equal(res.status, 400);
    res = await admin('/api/admin/pds/profile', { method: 'POST', body: '{}' });
    assert.equal(res.status, 400);
    // Auth required.
    for (const [p, method] of [['/api/admin/pds', 'GET'], ['/api/admin/pds/crawl', 'POST'], ['/api/admin/pds/profile', 'POST'], ['/api/admin/pds/profile/image?slot=avatar', 'POST']]) {
      const r = await quiet(() => worker.fetch(new Request(`${SITE}${p}`, { method, body: method === 'POST' ? '{}' : undefined }), env(), {}));
      assert.equal(r.status, 401, `${p} requires admin auth`);
    }
    // External OAuth/App Password mode: PDS shows as standby, publishing goes external.
    data = await (await admin('/api/admin/bluesky', {}, env({ BLUESKY_PUBLISHER_MODE: 'external', BLUESKY_HANDLE: 'paul.example', BLUESKY_APP_PASSWORD: 'a-b-c-d' }))).json();
    assert.equal(data.mode, 'app-password');
    assert.equal(data.selfHosted.active, false);
  });

  await test('profile studio: apply site artwork (avatar + banner blobs) & bio, custom upload, validation & clear', async () => {
    const crawlCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === 'https://bsky.network/xrpc/com.atproto.sync.requestCrawl') {
        crawlCalls.push(JSON.parse(init.body));
        return Response.json({});
      }
      throw new Error(`network not allowed: ${url}`);
    };
    const diskAvatar = new Uint8Array(readFileSync(path.join(PUBLIC, 'shared/atproto-avatar.jpg')));
    const diskBanner = new Uint8Array(readFileSync(path.join(PUBLIC, 'shared/atproto-banner.jpg')));
    assert.ok(diskAvatar.length > 0 && diskAvatar.length < 1_000_000);
    assert.ok(diskBanner.length > 0 && diskBanner.length < 1_000_000);

    const before = await pds.getIdentity(SITE);
    let res = await admin('/api/admin/pds/profile', { method: 'POST', body: JSON.stringify({ applyDefaults: true }) });
    let data = await res.json();
    seenBodies.push(JSON.stringify(data));
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.equal(data.profile.displayName, 'HTML-in-canvas');
    assert.ok(data.profile.description.includes('290+'));
    assert.ok(data.profile.description.includes('@paul.kinlan.me'));
    assert.ok([...data.profile.description].length <= 256);
    assert.equal(data.profile.avatar.$type, 'blob');
    assert.equal(data.profile.avatar.mimeType, 'image/jpeg');
    assert.equal(data.profile.banner.$type, 'blob');
    assert.equal(data.profile.banner.mimeType, 'image/jpeg');
    assert.ok(data.avatarUrl.includes(data.profile.avatar.ref.$link));
    assert.ok(data.bannerUrl.includes(data.profile.banner.ref.$link));
    assert.equal(crawlCalls.length, 1);

    // Fetch committed blobs back over XRPC sync.getBlob and check exact bytes + DAG-CBOR CID links in firehose.
    const gotAv = await getBytes(`/xrpc/com.atproto.sync.getBlob?did=${DID}&cid=${data.profile.avatar.ref.$link}`);
    assert.equal(gotAv.res.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(gotAv.bytes, diskAvatar);
    const gotBn = await getBytes(`/xrpc/com.atproto.sync.getBlob?did=${DID}&cid=${data.profile.banner.ref.$link}`);
    assert.deepEqual(gotBn.bytes, diskBanner);

    const last = frameOf(new Uint8Array(H.sql.exec('SELECT frame FROM firehose_events ORDER BY seq DESC LIMIT 1').toArray()[0].frame)).body;
    await verifyCommitFrame(last, Cid.fromString(before.dataCid), before.publicKeyMultibase);
    const recBlock = decodeDagCborExact(decodeCar(last.blocks).blocks.get(data.results[0].cid));
    assert.ok(recBlock.avatar.ref instanceof Cid && recBlock.banner.ref instanceof Cid, 'avatar and banner refs are DAG-CBOR CID links');

    // Custom upload replaces only avatar, preserving banner and text.
    const customPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    res = await quiet(() =>
      worker.fetch(
        new Request(`${SITE}/api/admin/pds/profile/image?slot=avatar`, {
          method: 'POST',
          headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'image/png' },
          body: customPng,
        }),
        env(),
        { waitUntil() {} },
      ),
    );
    data = await res.json();
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.equal(data.profile.avatar.mimeType, 'image/png');
    assert.equal(data.profile.banner.ref.$link, recBlock.banner.ref.toString(), 'banner preserved');
    assert.equal(data.profile.displayName, 'HTML-in-canvas');

    // Validation failures on image upload.
    for (const [label, q, ct, body] of [
      ['bad slot', 'slot=logo', 'image/jpeg', new Uint8Array([1, 2, 3])],
      ['bad mime', 'slot=avatar', 'image/svg+xml', new Uint8Array([1, 2, 3])],
      ['empty body', 'slot=avatar', 'image/jpeg', new Uint8Array(0)],
      ['too big', 'slot=banner', 'image/jpeg', new Uint8Array(1_000_001)],
    ]) {
      const bad = await quiet(() =>
        worker.fetch(
          new Request(`${SITE}/api/admin/pds/profile/image?${q}`, {
            method: 'POST',
            headers: { authorization: `Bearer ${ADMIN}`, 'content-type': ct },
            body,
          }),
          env(),
          { waitUntil() {} },
        ),
      );
      assert.equal(bad.status, 400, label);
    }

    // Clear avatar & banner removes them while keeping bio intact.
    res = await admin('/api/admin/pds/profile', { method: 'POST', body: JSON.stringify({ clearAvatar: true, clearBanner: true }) });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.profile.avatar, undefined);
    assert.equal(data.profile.banner, undefined);
    assert.equal(data.avatarUrl, null);
    assert.equal(data.bannerUrl, null);
    assert.equal(data.profile.displayName, 'HTML-in-canvas');
  });

  await test('private signing key is never exposed (RPC, HTTP, admin API, firehose, CARs)', async () => {
    const priv = JSON.parse(H.sql.exec(`SELECT value FROM meta WHERE key = 'private_jwk'`).toArray()[0].value);
    assert.ok(priv.d && priv.d.length >= 40, 'private key stored in DO SQLite only');
    const pubFields = [priv.x, priv.y];
    const routes = [
      '/.well-known/did.json',
      '/.well-known/atproto-did',
      '/xrpc/com.atproto.server.describeServer',
      `/xrpc/com.atproto.repo.describeRepo?repo=${DID}`,
      `/xrpc/com.atproto.repo.listRecords?repo=${DID}&collection=app.bsky.actor.profile`,
      '/xrpc/com.atproto.sync.listRepos',
    ];
    for (const r of routes) seenBodies.push(await (await get(r)).text());
    seenBodies.push(JSON.stringify(await pds.getIdentity(SITE)), JSON.stringify(await pds.getDidDocument(SITE)));
    const binary = [(await getBytes(`/xrpc/com.atproto.sync.getRepo?did=${DID}`)).bytes];
    for (const r of H.sql.exec('SELECT frame FROM firehose_events').toArray()) binary.push(new Uint8Array(r.frame));
    const dBytes = Buffer.from(priv.d, 'base64url');
    for (const body of seenBodies) {
      assert.ok(!body.includes(priv.d), 'private d never appears in a payload');
      assert.ok(!/privateJwk|private_jwk/.test(body), 'no private key field names');
    }
    for (const b of binary) assert.ok(!Buffer.from(b).includes(dBytes) && !Buffer.from(b).includes(Buffer.from(priv.d)), 'private d never appears in CAR/frame bytes');
    assert.ok(seenBodies.length > 20);
    assert.ok(pubFields.every(Boolean));
  });

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}
