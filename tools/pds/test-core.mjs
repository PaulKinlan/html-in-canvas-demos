#!/usr/bin/env node
// Self-contained tests for src/atproto-cbor.js and src/atproto-mst.js.
// Run: node tools/pds/test-core.mjs   (exits non-zero on any failure)

import {
  Cid,
  encodeDagCbor,
  decodeDagCbor,
  decodeDagCborExact,
  decodeTwoCborItems,
  toAtprotoJson,
  fromAtprotoJson,
  encodeCar,
  decodeCar,
  verifyCarBlocks,
  nextTid,
  isValidTid,
  decodeTid,
  encodeTid,
  encodeBase58,
  decodeBase58,
  generateP256SigningKey,
  jwkToPublicKeyMultibase,
  publicKeyMultibaseToJwk,
  signLowSP256,
  verifyLowSP256,
  P256_N,
} from '../../src/atproto-cbor.js';
import {
  mstKeyHeight,
  buildMst,
  getMstProofBlocks,
  buildCommitDiffBlocks,
  verifyCommitInductive,
  computeOps,
  applyMstOps,
} from '../../src/atproto-mst.js';

// ---------------------------------------------------------------------------
// Tiny harness
// ---------------------------------------------------------------------------

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

class AssertionError extends Error {}
function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new AssertionError(msg);
}
function eq(a, b, msg) {
  if (a !== b) throw new AssertionError(`${msg ?? 'not equal'}: ${String(a)} !== ${String(b)}`);
}
function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function fromHex(str) {
  return Uint8Array.from(str.match(/../g) ?? [], (h) => parseInt(h, 16));
}
function throwsSync(fn, re, msg) {
  try {
    fn();
  } catch (err) {
    if (re && !re.test(String(err?.message))) throw new AssertionError(`${msg ?? 'wrong error'}: ${err?.message}`);
    return;
  }
  throw new AssertionError(msg ?? 'expected throw');
}
async function rejects(promiseOrFn, re, msg) {
  try {
    await (typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn);
  } catch (err) {
    if (re && !re.test(String(err?.message))) throw new AssertionError(`${msg ?? 'wrong error'}: ${err?.message}`);
    return String(err?.message);
  }
  throw new AssertionError(msg ?? 'expected rejection');
}

// Deterministic PRNG so failures are reproducible.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const VALUE = Cid.fromString('bafyreie5cvv4h45feadgeuwhbcutmh6t2ceseocckahdoe6uat64zmz454');
const P = 'com.example.record/';

function bigFromBytes(b) {
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  return v;
}
function bytesFromBig(v, len) {
  const out = new Uint8Array(len);
  for (let i = len - 1; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

// ---------------------------------------------------------------------------
// DAG-CBOR / DRISL
// ---------------------------------------------------------------------------

test('cbor: map keys sorted length-first ("z" before "aa")', () => {
  const bytes = encodeDagCbor({ aa: 1, z: 2, b: 3 });
  eq(hex(bytes), 'a3616203617a0262616101');
  const order = Object.keys(decodeDagCborExact(bytes));
  eq(order.join(','), 'b,z,aa');
  // map with string keys too
  eq(hex(encodeDagCbor(new Map([['aa', 1], ['z', 2], ['b', 3]]))), 'a3616203617a0262616101');
});

test('cbor: decoder rejects non-canonical maps', () => {
  throwsSync(() => decodeDagCborExact(fromHex('a262616101617a02')), /order/); // "aa" before "z"
  throwsSync(() => decodeDagCborExact(fromHex('a2617a01617a02')), /duplicate/);
  throwsSync(() => decodeDagCborExact(fromHex('a10102')), /strings/);
  throwsSync(() => encodeDagCbor(new Map([[1, 2]])), /strings/);
});

test('cbor: shortest integer encoding, both directions', () => {
  const cases = [
    [0, '00'], [23, '17'], [24, '1818'], [255, '18ff'], [256, '190100'], [65535, '19ffff'],
    [65536, '1a00010000'], [4294967295, '1affffffff'], [4294967296, '1b0000000100000000'],
    [Number.MAX_SAFE_INTEGER, '1b001fffffffffffff'], [-1, '20'], [-24, '37'], [-25, '3818'], [-257, '390100'],
  ];
  for (const [n, h] of cases) {
    eq(hex(encodeDagCbor(n)), h, `encode ${n}`);
    eq(decodeDagCborExact(fromHex(h)), n, `decode ${h}`);
  }
  eq(encodeDagCbor(-0).length, 1, '-0 encodes as integer 0');
  for (const bad of ['1817', '190017', '1a0000ffff', '1b00000000ffffffff', '3817']) {
    throwsSync(() => decodeDagCborExact(fromHex(bad)), /non-canonical/, `reject ${bad}`);
  }
  eq(decodeDagCborExact(fromHex('1bffffffffffffffff')), 0xffffffffffffffffn, 'u64 max as BigInt');
  eq(hex(encodeDagCbor(0xffffffffffffffffn)), '1bffffffffffffffff');
  throwsSync(() => encodeDagCbor(2 ** 60), /safe/);
});

test('cbor: tag 42 CID links with leading 0x00, other tags rejected', async () => {
  const cid = await Cid.fromDagCbor(encodeDagCbor({ hello: 'world' }));
  const bytes = encodeDagCbor({ link: cid });
  // a1 64 6c696e6b d8 2a 58 25 00 <36 cid bytes>
  eq(hex(bytes.subarray(0, 11)), 'a1646c696e6bd82a582500');
  eq(hex(bytes.subarray(11)), hex(cid.bytes));
  const back = decodeDagCborExact(bytes);
  assert(back.link instanceof Cid && back.link.equals(cid), 'cid roundtrip');
  // tag 42 without 0x00 prefix
  throwsSync(() => decodeDagCborExact(fromHex('d82a5824' + hex(cid.bytes))), /0x00/);
  throwsSync(() => decodeDagCborExact(fromHex('c11a5f5e1000')), /tag/); // tag 1 epoch
  throwsSync(() => decodeDagCborExact(fromHex('c074323031332d30332d32315432303a30343a30305a')), /tag/);
  throwsSync(() => decodeDagCborExact(fromHex('d82a6161')), /byte string/);
});

test('cbor: rejects NaN / Infinity / undefined / short floats / indefinite', () => {
  for (const bad of [NaN, Infinity, -Infinity]) throwsSync(() => encodeDagCbor(bad), /non-finite/);
  throwsSync(() => encodeDagCbor({ a: [1, NaN] }), /non-finite/);
  throwsSync(() => encodeDagCbor(undefined), /undefined/);
  throwsSync(() => encodeDagCbor([1, undefined]), /undefined/);
  eq(hex(encodeDagCbor({ a: 1, b: undefined })), 'a1616101', 'undefined map values omitted');
  throwsSync(() => decodeDagCborExact(fromHex('fb7ff8000000000000')), /NaN/);
  throwsSync(() => decodeDagCborExact(fromHex('fb7ff0000000000000')), /NaN/);
  throwsSync(() => decodeDagCborExact(fromHex('fbfff0000000000000')), /NaN/);
  throwsSync(() => decodeDagCborExact(fromHex('f93c00')), /64-bit/);
  throwsSync(() => decodeDagCborExact(fromHex('fa3f800000')), /64-bit/);
  throwsSync(() => decodeDagCborExact(fromHex('f7')), /undefined/);
  throwsSync(() => decodeDagCborExact(fromHex('9f01ff')), /indefinite/);
  throwsSync(() => decodeDagCborExact(fromHex('0102')), /trailing/);
  throwsSync(() => encodeDagCbor(new Date()), /cannot encode/);
  eq(hex(encodeDagCbor(1.5)), 'fb3ff8000000000000', 'floats are 64-bit');
  eq(decodeDagCborExact(fromHex('fb3ff8000000000000')), 1.5);
  throwsSync(() => decodeDagCborExact(fromHex('fb3ff0000000000000')), /integral float/); // 1.0 must be int
  throwsSync(() => decodeDagCborExact(fromHex('fb8000000000000000')), /integral float/); // -0.0
});

test('cbor: decodeDagCbor offset + decodeTwoCborItems (event-stream frames)', () => {
  const header = encodeDagCbor({ op: 1, t: '#commit' });
  const body = encodeDagCbor({ seq: 42, blocks: new Uint8Array([1, 2, 3]) });
  const frame = new Uint8Array([...header, ...body]);
  const first = decodeDagCbor(frame);
  eq(first.bytesRead, header.length);
  eq(decodeDagCbor(frame, first.bytesRead).value.seq, 42);
  const [h, b] = decodeTwoCborItems(frame);
  eq(h.t, '#commit');
  eq(hex(b.blocks), '010203');
  throwsSync(() => decodeTwoCborItems(new Uint8Array([...frame, 0])), /trailing/);
});

test('cbor: ATProto JSON $link / $bytes roundtrip', async () => {
  const cid = await Cid.fromRaw(new Uint8Array([1, 2, 3]));
  eq(cid.codec, 0x55);
  const value = { text: 'hi', blob: { $type: 'blob', ref: cid, mimeType: 'image/png', size: 3 }, raw: new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x01]) };
  const json = toAtprotoJson(value);
  eq(json.blob.ref.$link, cid.toString());
  eq(json.raw.$bytes, '3q2+7wE');
  eq(JSON.stringify(cid), JSON.stringify({ $link: cid.toString() }));
  const back = fromAtprotoJson(JSON.parse(JSON.stringify(json)));
  assert(back.blob.ref.equals(cid));
  eq(hex(back.raw), 'deadbeef01');
  eq(hex(encodeDagCbor(back)), hex(encodeDagCbor(value)));
});

test('cid: string roundtrip + strictness', async () => {
  const s = 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm';
  const cid = Cid.fromString(s);
  eq(cid.toString(), s);
  eq(cid.codec, 0x71);
  assert(cid.equals(new Cid(cid.bytes)));
  assert(!cid.equals(VALUE));
  throwsSync(() => Cid.fromString(s.toUpperCase()));
  throwsSync(() => Cid.fromString('Qm' + s.slice(2)));
  eq((await Cid.fromDagCbor(fromHex('a2616580616cf6'))).toString(), s, 'empty MST node cid');
});

test('car: v1 roundtrip with header { version: 1, roots }', async () => {
  const b1 = encodeDagCbor({ a: 1 });
  const b2 = new Uint8Array([9, 8, 7]);
  const c1 = await Cid.fromDagCbor(b1);
  const c2 = await Cid.fromRaw(b2);
  const car = encodeCar([c1], new Map([[c1.toString(), b1], [c2.toString(), b2]]));
  const header = encodeDagCbor({ version: 1, roots: [c1] });
  eq(car[0], header.length, 'header varint');
  eq(hex(car.subarray(1, 1 + header.length)), hex(header));
  assert(hex(header).startsWith('a265726f6f747381'), 'roots sorts before version');
  const dec = decodeCar(car);
  eq(dec.version, 1);
  eq(dec.roots.length, 1);
  assert(dec.roots[0].equals(c1));
  eq(dec.blocks.size, 2);
  eq(hex(dec.blocks.get(c1.toString())), hex(b1));
  eq(hex(dec.blocks.get(c2.toString())), hex(b2));
  await verifyCarBlocks(dec.blocks);
  // iterable of [Cid, bytes] works too and is byte-identical
  eq(hex(encodeCar([c1], [[c1, b1], [c2, b2]])), hex(car));
  await rejects(verifyCarBlocks(new Map([[c1.toString(), b2]])), /does not match/);
  throwsSync(() => decodeCar(car.subarray(0, car.length - 1)), /truncated/);
  // large block -> multi-byte varint
  const big = new Uint8Array(300).fill(7);
  const cb = await Cid.fromRaw(big);
  eq(hex(decodeCar(encodeCar([cb], [[cb, big]])).blocks.get(cb.toString())), hex(big));
});

test('tid: format, strict monotonicity, prev ordering', () => {
  let prev = nextTid();
  assert(isValidTid(prev), `valid tid ${prev}`);
  eq(prev.length, 13);
  for (let i = 0; i < 5000; i++) {
    const t = nextTid(prev);
    assert(isValidTid(t) && t > prev, `monotonic ${prev} -> ${t}`);
    prev = t;
  }
  const future = encodeTid(BigInt(Date.now() + 3_600_000) * 1000n, 5);
  const after = nextTid(future);
  assert(after > future, 'nextTid(prev) > prev even when prev is in the future');
  assert(decodeTid(after).timestamp === decodeTid(future).timestamp + 1n);
  eq(encodeTid(0n, 0), '2222222222222');
  assert(!isValidTid('k222222222222'), 'high bit must be 0');
  // timestamp is ~now in microseconds
  const ts = Number(decodeTid(nextTid()).timestamp / 1000n);
  assert(Math.abs(ts - Date.now()) < 3_600_000 + 10_000);
});

test('base58btc: vectors + leading zeros', () => {
  eq(encodeBase58(new TextEncoder().encode('Hello World!')), '2NEpo7TZRRrLZSi2U');
  eq(encodeBase58(new Uint8Array([0, 0, 1])), '112');
  eq(encodeBase58(new Uint8Array([])), '');
  eq(hex(decodeBase58('112')), '000001');
  const rand = rng(7);
  for (let i = 0; i < 200; i++) {
    const b = Uint8Array.from({ length: Math.floor(rand() * 40) }, () => (rand() < 0.2 ? 0 : Math.floor(rand() * 256)));
    eq(hex(decodeBase58(encodeBase58(b))), hex(b));
  }
  throwsSync(() => decodeBase58('0OIl'));
});

// ---------------------------------------------------------------------------
// P-256
// ---------------------------------------------------------------------------

test('p256: compressed multikey zDn... roundtrip (both y parities)', async () => {
  const parities = new Set();
  for (let i = 0; i < 24; i++) {
    const { publicJwk, privateJwk, publicKeyMultibase } = await generateP256SigningKey();
    assert(publicKeyMultibase.startsWith('zDn'), `multikey ${publicKeyMultibase}`);
    assert(privateJwk.d && privateJwk.kty === 'EC' && privateJwk.crv === 'P-256');
    eq(jwkToPublicKeyMultibase(publicJwk), publicKeyMultibase);
    const jwk = publicKeyMultibaseToJwk(publicKeyMultibase);
    eq(jwk.x, publicJwk.x);
    eq(jwk.y, publicJwk.y);
    eq(publicKeyMultibaseToJwk('did:key:' + publicKeyMultibase).y, publicJwk.y);
    parities.add(decodeBase58(publicKeyMultibase.slice(1))[2]);
  }
  eq(parities.size, 2, 'saw both 0x02 and 0x03 prefixes');
  // spec example key (atproto.com/specs/cryptography)
  const spec = 'zDnaembgSGUhZULN2Caob4HLJPaxBh92N7rtH21TErzqf8HQo';
  eq(jwkToPublicKeyMultibase(publicKeyMultibaseToJwk(spec)), spec);
  throwsSync(() => publicKeyMultibaseToJwk('zQ3shokFTS3brHcDQrn82RUDfCZESWL1ZdCEJwekUDPQiYBme'), /P-256/); // k256
});

test('p256: 100 signatures are all low-S and verify; high-S rejected', async () => {
  const half = P256_N >> 1n;
  const { privateJwk, publicJwk, publicKeyMultibase } = await generateP256SigningKey();
  const pubKey = await crypto.subtle.importKey('jwk', publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  let normalisedSeen = 0;
  for (let i = 0; i < 100; i++) {
    const msg = new TextEncoder().encode(`message ${i}`);
    const sig = await signLowSP256(privateJwk, msg);
    eq(sig.length, 64);
    const s = bigFromBytes(sig.subarray(32));
    assert(s > 0n && s <= half, `signature ${i} is high-S`);
    assert(await verifyLowSP256(publicJwk, msg, sig), `verify jwk ${i}`);
    assert(await verifyLowSP256(publicKeyMultibase, msg, sig), `verify multibase ${i}`);
    // High-S twin: valid ECDSA (Web Crypto accepts it) but must be rejected.
    const high = sig.slice();
    high.set(bytesFromBig(P256_N - s, 32), 32);
    assert(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, high, msg), 'raw webcrypto accepts high-S twin');
    assert(!(await verifyLowSP256(publicJwk, msg, high)), `high-S ${i} must be rejected`);
    assert(!(await verifyLowSP256(publicKeyMultibase, msg, high)), `high-S ${i} must be rejected (multibase)`);
    if (i < 10) {
      const tampered = msg.slice();
      tampered[0] ^= 1;
      assert(!(await verifyLowSP256(publicJwk, tampered, sig)), 'tampered message rejected');
    }
    normalisedSeen++;
  }
  eq(normalisedSeen, 100);
  const other = await generateP256SigningKey();
  const msg = new Uint8Array([1, 2, 3]);
  assert(!(await verifyLowSP256(other.publicKeyMultibase, msg, await signLowSP256(privateJwk, msg))), 'wrong key rejected');
  assert(!(await verifyLowSP256(publicJwk, msg, new Uint8Array(64))), 'zero sig rejected');
  assert(!(await verifyLowSP256(publicJwk, msg, new Uint8Array(63))), 'short sig rejected');
});

// ---------------------------------------------------------------------------
// MST
// ---------------------------------------------------------------------------

test('mst: official key height vectors', async () => {
  const vectors = {
    '': 0, asdf: 0, blue: 1, '2653ae71': 0, '88bfafc7': 2, '2a92d355': 4, '884976f5': 6,
    'app.bsky.feed.post/454397e440ec': 4, 'app.bsky.feed.post/9adeb165882c': 8,
  };
  for (const [k, h] of Object.entries(vectors)) eq(await mstKeyHeight(k), h, `height(${k})`);
});

test('mst: known root CIDs (empty, trivial, singlelayer2, simple)', async () => {
  const empty = await buildMst([]);
  eq(empty.rootCid.toString(), 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm');
  eq(hex(empty.blocks.get(empty.rootCid.toString())), 'a2616580616cf6', 'empty tree = { l: null, e: [] }');
  eq(empty.blocks.size, 1);
  eq((await buildMst([[P + '3jqfcqzm3fo2j', VALUE]])).rootCid.toString(), 'bafyreibj4lsc3aqnrvphp5xmrnfoorvru4wynt6lwidqbm2623a6tatzdu');
  eq((await buildMst(new Map([[P + '3jqfcqzm3fx2j', VALUE]]))).rootCid.toString(), 'bafyreih7wfei65pxzhauoibu3ls7jgmkju4bspy4t2ha2qdjnzqvoy33ai');
  const simple = ['3jqfcqzm3fp2j', '3jqfcqzm3fr2j', '3jqfcqzm3fs2j', '3jqfcqzm3ft2j', '3jqfcqzm4fc2j'].map((r) => [P + r, VALUE]);
  eq((await buildMst(simple)).rootCid.toString(), 'bafyreicmahysq4n6wfuxo522m6dpiy7z7qzym3dzs756t5n7nfdgccwq7m');
});

test('mst: empty intermediate nodes kept; top pruned on delete', async () => {
  const l0 = [[P + '3jqfcqzm3ft2j', VALUE], [P + '3jqfcqzm3fz2j', VALUE]];
  const l0Tree = await buildMst(l0);
  eq(l0Tree.rootCid.toString(), 'bafyreidfcktqnfmykz2ps3dbul35pepleq7kvv526g47xahuz3rqtptmky');
  const l2Key = P + '3jqfcqzm3fx2j';
  eq(await mstKeyHeight(l2Key), 2);
  const l2Tree = await buildMst([...l0, [l2Key, VALUE]]);
  eq(l2Tree.rootCid.toString(), 'bafyreiavxaxdz7o7rbvr3zg2liox2yww46t7g6hkehx4i4h3lwudly7dhy');
  const root = decodeDagCborExact(l2Tree.blocks.get(l2Tree.rootCid.toString()));
  eq(root.e.length, 1);
  for (const child of [root.l, root.e[0].t]) {
    const mid = decodeDagCborExact(l2Tree.blocks.get(child.toString()));
    eq(mid.e.length, 0, 'layer-1 node is an empty intermediate node');
    assert(mid.l instanceof Cid, 'empty intermediate node links down');
    const leaf = decodeDagCborExact(l2Tree.blocks.get(mid.l.toString()));
    eq(leaf.e.length, 1);
  }
  // Incremental: l0 + insert l2 key == l2 tree; delete again prunes the top.
  const up = await applyMstOps({ rootCid: l0Tree.rootCid, blocks: l0Tree.blocks, ops: [{ action: 'create', path: l2Key, cid: VALUE }] });
  eq(up.rootCid.toString(), l2Tree.rootCid.toString());
  const down = await applyMstOps({ rootCid: l2Tree.rootCid, blocks: l2Tree.blocks, ops: [{ action: 'delete', path: l2Key, prev: VALUE }] });
  eq(down.rootCid.toString(), l0Tree.rootCid.toString());
  // Deleting everything returns the canonical empty tree.
  const gone = await applyMstOps({
    rootCid: l2Tree.rootCid,
    blocks: l2Tree.blocks,
    ops: [...l0, [l2Key, VALUE]].map(([path]) => ({ action: 'delete', path, prev: VALUE })),
  });
  eq(gone.rootCid.toString(), 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm');
});

async function randomEntries(n, seed) {
  const rand = rng(seed);
  const entries = [];
  const collections = ['app.bsky.feed.post', 'app.bsky.feed.like', 'app.bsky.graph.follow', 'com.example.record'];
  let ts = 1_700_000_000_000_000n;
  for (let i = 0; i < n; i++) {
    ts += BigInt(1 + Math.floor(rand() * 1_000_000));
    const path = `${collections[Math.floor(rand() * collections.length)]}/${encodeTid(ts, i & 1023)}`;
    const record = encodeDagCbor({ $type: path.split('/')[0], i, seed });
    entries.push([path, await Cid.fromDagCbor(record), record]);
  }
  return entries;
}

function walkNodes(rootCid, blocks, visit, layer = null) {
  const node = decodeDagCborExact(blocks.get(rootCid.toString()));
  visit(node, rootCid);
  if (node.l) walkNodes(node.l, blocks, visit);
  for (const e of node.e) if (e.t) walkNodes(e.t, blocks, visit);
  return layer;
}

test('mst: prefix compression, no empty leaves, every node reachable (300 keys)', async () => {
  const entries = (await randomEntries(300, 1)).map(([k, v]) => [k, v]);
  const { rootCid, blocks } = await buildMst(entries);
  let nodes = 0;
  let entriesSeen = 0;
  let compressed = 0;
  const keys = [];
  walkNodes(rootCid, blocks, (node) => {
    nodes++;
    assert(!(node.e.length === 0 && node.l === null), 'no empty leaf nodes in non-empty tree');
    let prev = new Uint8Array(0);
    node.e.forEach((e, i) => {
      if (i === 0) eq(e.p, 0, 'first entry p = 0');
      let shared = 0;
      const full = new Uint8Array([...prev.subarray(0, e.p), ...e.k]);
      while (shared < prev.length && shared < full.length && prev[shared] === full[shared]) shared++;
      if (i > 0) eq(e.p, shared, 'p is the full shared prefix with previous key');
      if (e.p > 0) compressed++;
      assert(e.v instanceof Cid && (e.t === null || e.t instanceof Cid));
      assert(Object.keys(e).join(',') === 'k,p,t,v', 'entry fields k,p,t,v (t explicit null)');
      keys.push(new TextDecoder().decode(full));
      prev = full;
      entriesSeen++;
    });
  });
  eq(nodes, blocks.size, 'all blocks reachable, no extras');
  eq(entriesSeen, 300);
  eq(new Set(keys).size, 300);
  assert(compressed > 200, `prefix compression used (${compressed})`);
  const rootNode = decodeDagCborExact(blocks.get(rootCid.toString()));
  assert(rootNode.e.length > 0, 'top is never an empty node');
});

test('mst: insertion-order independence + incremental == rebuild', async () => {
  const entries = (await randomEntries(120, 2)).map(([k, v]) => [k, v]);
  const ref = await buildMst(entries);
  const rand = rng(3);
  for (let i = 0; i < 5; i++) eq((await buildMst(shuffle(entries, rand))).rootCid.toString(), ref.rootCid.toString());
  // Insert one at a time in random order through the partial-tree engine.
  let cur = await buildMst([]);
  const all = new Map(cur.blocks);
  for (const [path, cid] of shuffle(entries, rand)) {
    const r = await applyMstOps({ rootCid: cur.rootCid, blocks: all, ops: [{ action: 'create', path, cid }] });
    for (const [k, v] of r.blocks) all.set(k, v);
    cur = r;
  }
  eq(cur.rootCid.toString(), ref.rootCid.toString(), 'incremental inserts match full build');
  // Delete half in random order.
  const remove = shuffle(entries, rand).slice(0, 60);
  for (const [path, cid] of remove) {
    const r = await applyMstOps({ rootCid: cur.rootCid, blocks: all, ops: [{ action: 'delete', path, prev: cid }] });
    for (const [k, v] of r.blocks) all.set(k, v);
    cur = r;
  }
  const removed = new Set(remove.map(([p]) => p));
  eq(cur.rootCid.toString(), (await buildMst(entries.filter(([p]) => !removed.has(p)))).rootCid.toString(), 'incremental deletes match');
});

test('mst: getMstProofBlocks paths for present and absent keys', async () => {
  const entries = (await randomEntries(200, 4)).map(([k, v]) => [k, v]);
  const { rootCid, blocks } = await buildMst(entries);
  for (const [path, cid] of entries.slice(0, 40)) {
    const proof = getMstProofBlocks(rootCid, blocks, path);
    assert(proof.has(rootCid.toString()), 'proof starts at root');
    const ids = [...proof];
    const last = decodeDagCborExact(blocks.get(ids[ids.length - 1]));
    let prev = new Uint8Array(0);
    let found = null;
    for (const e of last.e) {
      const full = new Uint8Array([...prev.subarray(0, e.p), ...e.k]);
      if (new TextDecoder().decode(full) === path) found = e.v;
      prev = full;
    }
    assert(found && found.equals(cid), 'last proof node holds the key');
    // proof blocks alone are enough to re-walk to the same answer
    const sub = new Map(ids.map((id) => [id, blocks.get(id)]));
    eq([...getMstProofBlocks(rootCid, sub, path)].join(), ids.join());
  }
  const absent = getMstProofBlocks(rootCid, blocks, 'app.bsky.feed.post/2222222222222');
  assert(absent.size >= 1 && absent.has(rootCid.toString()), 'non-existence proof path');
});

// ---------------------------------------------------------------------------
// Commits: buildCommitDiffBlocks + verifyCommitInductive
// ---------------------------------------------------------------------------

const DID = 'did:plc:testrepo0000000000000000';

async function signCommit(privateJwk, data, rev, overrides = {}) {
  const unsigned = { did: DID, version: 3, data, rev, prev: null, ...overrides };
  const sig = await signLowSP256(privateJwk, encodeDagCbor(unsigned));
  const commitBytes = encodeDagCbor({ ...unsigned, sig });
  return { commitBytes, commitCid: await Cid.fromDagCbor(commitBytes), unsigned, sig };
}

async function makeCommit(key, prevEntries, nextEntries, recordBlocks, rev, ops) {
  const prevTree = await buildMst(prevEntries);
  const nextTree = await buildMst(nextEntries);
  ops = ops ?? computeOps(prevEntries, nextEntries);
  const { commitBytes, commitCid, unsigned, sig } = await signCommit(key.privateJwk, nextTree.rootCid, rev);
  const blocks = await buildCommitDiffBlocks({
    prevEntries,
    nextEntries,
    prevBlocks: prevTree.blocks,
    nextBlocks: nextTree.blocks,
    ops,
    recordBlocks,
    commitCid,
    commitBytes,
  });
  return { prevTree, nextTree, ops, commitBytes, commitCid, blocks, unsigned, sig };
}

test('commit: 30 rounds of creates/updates/deletes verify inductively over CAR slices', async () => {
  const key = await generateP256SigningKey();
  const rand = rng(11);
  const pool = await randomEntries(400, 5);
  const records = new Map();
  let state = new Map();
  let rev = nextTid();
  let prevData = null;
  let totalSlice = 0;
  let totalFull = 0;
  for (let round = 0; round < 30; round++) {
    const next = new Map(state);
    const nOps = 1 + Math.floor(rand() * (round < 5 ? 40 : 6));
    const existing = [...next.keys()];
    for (let i = 0; i < nOps; i++) {
      const roll = rand();
      if (roll < 0.55 || existing.length === 0) {
        const [path, , ] = pool[Math.floor(rand() * pool.length)];
        if (next.has(path)) continue;
        const bytes = encodeDagCbor({ text: `round ${round} op ${i}`, path });
        const cid = await Cid.fromDagCbor(bytes);
        records.set(cid.toString(), bytes);
        next.set(path, cid);
      } else if (roll < 0.8) {
        const path = existing[Math.floor(rand() * existing.length)];
        if (!next.has(path)) continue;
        const bytes = encodeDagCbor({ text: `update ${round} ${i}`, path });
        const cid = await Cid.fromDagCbor(bytes);
        records.set(cid.toString(), bytes);
        next.set(path, cid);
      } else {
        next.delete(path_of(existing, rand));
      }
    }
    rev = nextTid(rev);
    const c = await makeCommit(key, state, next, records, rev);
    if (c.ops.length === 0) {
      state = next;
      continue;
    }
    // Ship it the way subscribeRepos would: as a CAR, then decode.
    const car = decodeCar(encodeCar([c.commitCid], c.blocks));
    assert(car.roots[0].equals(c.commitCid));
    assert(car.blocks.has(c.commitCid.toString()), 'slice contains commit block');
    for (const op of c.ops) if (op.action !== 'delete') assert(car.blocks.has(op.cid.toString()), 'slice has record block');
    const res = await verifyCommitInductive({
      commitBytes: c.commitBytes,
      blocks: car.blocks,
      expectedDid: DID,
      publicKeyMultibase: key.publicKeyMultibase,
      prevDataCid: prevData,
      ops: c.ops.map((op) => toAtprotoJson(op)), // accepts {$link} forms too
    });
    eq(res.ok, true);
    assert(res.commitCid.equals(c.commitCid));
    assert(res.commit.data.equals(c.nextTree.rootCid));
    totalSlice += [...c.blocks.keys()].filter((k) => c.nextTree.blocks.has(k)).length;
    totalFull += c.nextTree.blocks.size;
    prevData = c.nextTree.rootCid;
    state = next;
  }
  assert(totalSlice < totalFull, `slices are partial (${totalSlice} MST blocks shipped vs ${totalFull} full)`);
});

function path_of(existing, rand) {
  return existing[Math.floor(rand() * existing.length)];
}

test('commit: single create in a 300-record repo ships a small slice', async () => {
  const key = await generateP256SigningKey();
  const base = await randomEntries(301, 6);
  const records = new Map(base.map(([, cid, bytes]) => [cid.toString(), bytes]));
  const prev = new Map(base.slice(0, 300).map(([k, v]) => [k, v]));
  const next = new Map(prev);
  next.set(base[300][0], base[300][1]);
  const c = await makeCommit(key, prev, next, records, nextTid());
  const mstBlocks = [...c.blocks.keys()].filter((k) => c.nextTree.blocks.has(k)).length;
  assert(mstBlocks <= 16, `slice MST blocks ${mstBlocks}`);
  assert(c.nextTree.blocks.size > 60, 'repo is non-trivial');
  await verifyCommitInductive({
    commitBytes: c.commitBytes, blocks: c.blocks, expectedDid: DID,
    publicKeyMultibase: key.publicKeyMultibase, prevDataCid: c.prevTree.rootCid, ops: c.ops,
  });
});

test('commit: layer-changing ops (new top layer, delete top key) verify', async () => {
  const key = await generateP256SigningKey();
  const l0 = new Map([[P + '3jqfcqzm3ft2j', VALUE], [P + '3jqfcqzm3fz2j', VALUE]]);
  const l2 = new Map([...l0, [P + '3jqfcqzm3fx2j', VALUE]]);
  const records = new Map([[VALUE.toString(), new Uint8Array(0)]]);
  // VALUE's bytes are unknown, so give verify a matching record via a real one.
  const recBytes = encodeDagCbor({ hi: 1 });
  const rec = await Cid.fromDagCbor(recBytes);
  records.set(rec.toString(), recBytes);
  const l2b = new Map([...l0, [P + '3jqfcqzm3fx2j', rec]]);
  void l2;
  const up = await makeCommit(key, l0, l2b, records, nextTid());
  await verifyCommitInductive({ commitBytes: up.commitBytes, blocks: up.blocks, expectedDid: DID, publicKeyMultibase: key.publicKeyMultibase, prevDataCid: up.prevTree.rootCid, ops: up.ops });
  const down = await makeCommit(key, l2b, l0, records, nextTid());
  await verifyCommitInductive({ commitBytes: down.commitBytes, blocks: down.blocks, expectedDid: DID, publicKeyMultibase: key.publicKeyMultibase, prevDataCid: down.prevTree.rootCid, ops: down.ops });
  // From empty repo (prevDataCid null) and back to empty.
  const first = await makeCommit(key, new Map(), new Map([[P + '3jqfcqzm3fx2j', rec]]), records, nextTid());
  await verifyCommitInductive({ commitBytes: first.commitBytes, blocks: first.blocks, expectedDid: DID, publicKeyMultibase: key.publicKeyMultibase, prevDataCid: null, ops: first.ops });
  const wipe = await makeCommit(key, new Map([[P + '3jqfcqzm3fx2j', rec]]), new Map(), records, nextTid());
  await verifyCommitInductive({ commitBytes: wipe.commitBytes, blocks: wipe.blocks, expectedDid: DID, publicKeyMultibase: key.publicKeyMultibase, prevDataCid: first.nextTree.rootCid, ops: wipe.ops });
});

test('commit: tampering is rejected', async () => {
  const key = await generateP256SigningKey();
  const base = await randomEntries(80, 8);
  const records = new Map(base.map(([, cid, bytes]) => [cid.toString(), bytes]));
  const prev = new Map(base.slice(0, 70).map(([k, v]) => [k, v]));
  const next = new Map(prev);
  for (const [k, v] of base.slice(70, 75)) next.set(k, v); // creates
  const [delPath] = base[3];
  next.delete(delPath); // delete
  const updBytes = encodeDagCbor({ updated: true });
  const updCid = await Cid.fromDagCbor(updBytes);
  records.set(updCid.toString(), updBytes);
  next.set(base[10][0], updCid); // update
  const c = await makeCommit(key, prev, next, records, nextTid());
  eq(c.ops.filter((o) => o.action === 'create').length, 5);
  eq(c.ops.filter((o) => o.action === 'delete').length, 1);
  eq(c.ops.filter((o) => o.action === 'update').length, 1);
  const good = {
    commitBytes: c.commitBytes, blocks: c.blocks, expectedDid: DID,
    publicKeyMultibase: key.publicKeyMultibase, prevDataCid: c.prevTree.rootCid, ops: c.ops,
  };
  await verifyCommitInductive(good);

  // 1. flipped signature byte
  const badSig = c.sig.slice();
  badSig[5] ^= 1;
  await rejects(verifyCommitInductive({ ...good, commitBytes: encodeDagCbor({ ...c.unsigned, sig: badSig }) }), /signature/, 'bad sig');
  // 2. high-S twin of a valid signature
  const s = bigFromBytes(c.sig.subarray(32));
  const highSig = c.sig.slice();
  highSig.set(bytesFromBig(P256_N - s, 32), 32);
  await rejects(verifyCommitInductive({ ...good, commitBytes: encodeDagCbor({ ...c.unsigned, sig: highSig }) }), /signature/, 'high-S');
  // 3. other signing key
  const other = await generateP256SigningKey();
  await rejects(verifyCommitInductive({ ...good, publicKeyMultibase: other.publicKeyMultibase }), /signature/, 'wrong key');
  // 4. wrong DID
  await rejects(verifyCommitInductive({ ...good, expectedDid: 'did:plc:someoneelse' }), /did/, 'wrong did');
  // 5. wrong prevData
  await rejects(verifyCommitInductive({ ...good, prevDataCid: c.nextTree.rootCid }), /prevData/, 'wrong prevData');
  // 6. missing MST block
  const mstIds = [...c.blocks.keys()].filter((k) => c.nextTree.blocks.has(k));
  for (const id of mstIds) {
    const m = new Map(c.blocks);
    m.delete(id);
    await rejects(verifyCommitInductive({ ...good, blocks: m }), /missing block/, `missing ${id}`);
  }
  // 7. corrupted MST block bytes
  const corrupt = new Map(c.blocks);
  const victim = corrupt.get(mstIds[0]).slice();
  victim[victim.length - 1] ^= 1;
  corrupt.set(mstIds[0], victim);
  await rejects(verifyCommitInductive({ ...good, blocks: corrupt }), /does not match/, 'corrupt block');
  // 8. missing / corrupted record block
  const noRec = new Map(c.blocks);
  noRec.delete(updCid.toString());
  await rejects(verifyCommitInductive({ ...good, blocks: noRec }), /record block/, 'missing record');
  const badRec = new Map(c.blocks);
  badRec.set(updCid.toString(), encodeDagCbor({ updated: false }));
  await rejects(verifyCommitInductive({ ...good, blocks: badRec }), /record block/, 'corrupt record');
  // 9. ops tampering
  await rejects(verifyCommitInductive({ ...good, ops: c.ops.slice(1) }), null, 'dropped op');
  const flipped = c.ops.map((o) => (o.action === 'update' ? { ...o, prev: VALUE } : o));
  await rejects(verifyCommitInductive({ ...good, ops: flipped }), /prevData|unexpected/, 'wrong update prev');
  const wrongCid = c.ops.map((o) => (o.action === 'create' ? { ...o, cid: updCid } : o));
  await rejects(verifyCommitInductive({ ...good, ops: wrongCid }), /unexpected value/, 'wrong create cid');
  const fakeDelete = [...c.ops, { action: 'delete', path: base[20][0], cid: null, prev: base[20][1] }];
  await rejects(verifyCommitInductive({ ...good, ops: fakeDelete }), null, 'delete of key still present');
  const asUpdate = c.ops.map((o) => (o.action === 'create' ? { ...o, action: 'update', prev: VALUE } : o));
  await rejects(verifyCommitInductive({ ...good, ops: asUpdate }), null, 'create relabelled update');
  // 10. commit.data pointing elsewhere (re-signed by the right key!)
  const forged = await signCommit(key.privateJwk, c.prevTree.rootCid, c.unsigned.rev);
  await rejects(verifyCommitInductive({ ...good, commitBytes: forged.commitBytes }), null, 'data != slice root');
  // 11. wrong version
  const v2 = await signCommit(key.privateJwk, c.nextTree.rootCid, c.unsigned.rev, { version: 2 });
  await rejects(verifyCommitInductive({ ...good, commitBytes: v2.commitBytes }), /version/, 'version 2');
  // 12. builder refuses inconsistent ops / commit
  await rejects(
    buildCommitDiffBlocks({ prevEntries: prev, nextEntries: next, ops: c.ops.slice(1), recordBlocks: records, commitBytes: c.commitBytes }),
    /unlisted|does not match/,
    'builder: missing op',
  );
  await rejects(
    buildCommitDiffBlocks({ prevEntries: prev, nextEntries: next, ops: c.ops, recordBlocks: records, commitBytes: forged.commitBytes }),
    /commit.data/,
    'builder: commit.data mismatch',
  );
  // builder fills op.prev from prevEntries when omitted
  const noPrev = c.ops.map(({ prev: _p, ...rest }) => rest);
  const again = await buildCommitDiffBlocks({ prevEntries: prev, nextEntries: next, ops: noPrev, recordBlocks: records, commitBytes: c.commitBytes });
  eq([...again.keys()].sort().join(), [...c.blocks.keys()].sort().join(), 'same slice without op.prev');
});

// ---------------------------------------------------------------------------

let failed = 0;
const started = Date.now();
for (const { name, fn } of tests) {
  const t0 = Date.now();
  try {
    await fn();
    console.log(`ok   ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}\n     ${err?.stack ?? err}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed in ${Date.now() - started}ms`);
process.exit(failed ? 1 : 0);
