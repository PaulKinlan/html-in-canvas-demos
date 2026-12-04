// Shared D1 schema, HMAC-SHA256 token helpers and email validation for the
// mailing list, weekly digest lock/diff tracking and inbound idea inbox.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS subscribers (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     email TEXT NOT NULL UNIQUE,
     status TEXT NOT NULL DEFAULT 'pending',
     created_at INTEGER NOT NULL,
     confirmed_at INTEGER,
     unsubscribed_at INTEGER,
     last_sent_at INTEGER,
     confirm_sent_at INTEGER,
     source TEXT NOT NULL DEFAULT '/subscribe/',
     bounce_reason TEXT,
     ip_hash TEXT
   )`,
  'CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers (status, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS subscriber_events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     subscriber_id INTEGER,
     email TEXT NOT NULL,
     event TEXT NOT NULL,
     detail TEXT,
     at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_sub_events_at ON subscriber_events (at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_sub_events_event ON subscriber_events (event, at DESC)',
  `CREATE TABLE IF NOT EXISTS digest_runs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     week_key TEXT NOT NULL UNIQUE,
     kind TEXT NOT NULL DEFAULT 'weekly',
     status TEXT NOT NULL,
     started_at INTEGER NOT NULL,
     sent_at INTEGER,
     new_count INTEGER NOT NULL DEFAULT 0,
     updated_count INTEGER NOT NULL DEFAULT 0,
     elsewhere_count INTEGER NOT NULL DEFAULT 0,
     recipient_count INTEGER NOT NULL DEFAULT 0,
     delivered_count INTEGER NOT NULL DEFAULT 0,
     bounced_count INTEGER NOT NULL DEFAULT 0,
     subject TEXT,
     items_json TEXT,
     error TEXT
   )`,
  'CREATE INDEX IF NOT EXISTS idx_digest_runs_sent ON digest_runs (status, sent_at DESC)',
  `CREATE TABLE IF NOT EXISTS digest_seen_pages (
     href TEXT PRIMARY KEY,
     content_hash TEXT NOT NULL,
     added TEXT,
     first_sent_week TEXT NOT NULL,
     last_sent_week TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS digest_seen_elsewhere (
     id TEXT PRIMARY KEY,
     content_hash TEXT NOT NULL,
     first_sent_week TEXT NOT NULL,
     last_sent_week TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS ideas (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     received_at INTEGER NOT NULL,
     from_email TEXT,
     from_name TEXT,
     to_email TEXT,
     subject TEXT NOT NULL,
     text_body TEXT NOT NULL,
     html_excerpt TEXT,
     urls_json TEXT NOT NULL DEFAULT '[]',
     attachments_json TEXT NOT NULL DEFAULT '[]',
     message_id TEXT,
     source TEXT NOT NULL DEFAULT 'email',
     status TEXT NOT NULL DEFAULT 'new',
     admin_notes TEXT NOT NULL DEFAULT '',
     replied_at INTEGER
   )`,
  'CREATE INDEX IF NOT EXISTS idx_ideas_status_at ON ideas (status, received_at DESC)',
  `CREATE TABLE IF NOT EXISTS app_secrets (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  // Bluesky auto-publishing ledger (src/bluesky.js). One row per demo href.
  // status: 'seeded' (baseline, never auto-posted) | 'queued' (backfill queue, auto-posted on cadence)
  //       | 'posting' (claimed, in flight) | 'posted' | 'failed' (retryable).
  `CREATE TABLE IF NOT EXISTS bluesky_posts (
     href TEXT PRIMARY KEY,
     title TEXT NOT NULL,
     status TEXT NOT NULL,
     post_text TEXT,
     at_uri TEXT,
     cid TEXT,
     web_url TEXT,
     error TEXT,
     attempts INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     posted_at INTEGER,
     updated_at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_bluesky_posts_status ON bluesky_posts (status, posted_at DESC)',
  // ATProto OAuth 2.1 (src/atproto-oauth.js). Pending authorization requests: single-use,
  // 10-minute TTL, each with its own DPoP keypair and PKCE verifier.
  `CREATE TABLE IF NOT EXISTS atproto_oauth_states (
     state TEXT PRIMARY KEY,
     verifier TEXT NOT NULL,
     did TEXT,
     handle TEXT,
     pds_url TEXT NOT NULL,
     issuer TEXT NOT NULL,
     token_endpoint TEXT NOT NULL,
     dpop_private_jwk TEXT NOT NULL,
     dpop_public_jwk TEXT NOT NULL,
     dpop_nonce TEXT,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_atproto_oauth_states_exp ON atproto_oauth_states (expires_at)',
  // Connected ATProto account (DPoP-bound tokens). The AS and PDS DPoP nonces are tracked separately.
  `CREATE TABLE IF NOT EXISTS atproto_sessions (
     did TEXT PRIMARY KEY,
     handle TEXT NOT NULL,
     pds_url TEXT NOT NULL,
     issuer TEXT NOT NULL,
     token_endpoint TEXT NOT NULL,
     scope TEXT NOT NULL,
     access_token TEXT NOT NULL,
     refresh_token TEXT NOT NULL,
     expires_at INTEGER NOT NULL,
     dpop_private_jwk TEXT NOT NULL,
     dpop_public_jwk TEXT NOT NULL,
     as_dpop_nonce TEXT,
     pds_dpop_nonce TEXT,
     updated_at INTEGER NOT NULL
   )`,
];

let schemaReady = null;
export function ensureMailSchema(db) {
  if (!db) throw new Error('REPORTS D1 binding is not configured');
  return (schemaReady ??= db
    .batch(SCHEMA.map((sql) => db.prepare(sql)))
    .catch((err) => {
      schemaReady = null;
      throw err;
    }));
}

export function normalizeEmail(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s.length > 254) return null;
  // Standard single-address syntax check; rejects whitespace, multiple addresses and CR/LF injection.
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s)) return null;
  const [, domain] = s.split('@');
  if (!domain || domain.includes('..') || domain.length > 253) return null;
  return s;
}

export function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function jsonRes(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function htmlRes(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      ...extraHeaders,
    },
  });
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashIp(ip) {
  if (!ip) return '';
  return (await sha256Hex(`hic-ip-salt:${ip}`)).slice(0, 16);
}

export async function constantTimeEqual(a, b) {
  const enc = new TextEncoder();
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(a || ''))));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(b || ''))));
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

function b64UrlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64UrlDecode(str) {
  const clean = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getSigningSecret(env) {
  if (env.LIST_SIGNING_SECRET) return env.LIST_SIGNING_SECRET;
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const row = await db.prepare('SELECT value FROM app_secrets WHERE key = ?').bind('list_hmac').first();
  if (row?.value) return row.value;
  const rand = new Uint8Array(32);
  crypto.getRandomValues(rand);
  const generated = b64UrlEncode(rand);
  await db
    .prepare('INSERT OR IGNORE INTO app_secrets (key, value, created_at) VALUES (?, ?, ?)')
    .bind('list_hmac', generated, Date.now())
    .run();
  const check = await db.prepare('SELECT value FROM app_secrets WHERE key = ?').bind('list_hmac').first();
  return check?.value || generated;
}

async function importHmacKey(secret, usage) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

export async function signToken(env, payload) {
  const secret = await getSigningSecret(env);
  const body = b64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, 'sign');
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return `${body}.${b64UrlEncode(sig)}`;
}

export async function verifyToken(env, token, expectedType) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sigPart] = parts;
  let sigBytes;
  try {
    sigBytes = b64UrlDecode(sigPart);
  } catch {
    return null;
  }
  const secret = await getSigningSecret(env);
  const key = await importHmacKey(secret, 'verify');
  const valid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(body));
  if (!valid) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(b64UrlDecode(body)));
    if (!payload || typeof payload !== 'object') return null;
    if (expectedType && payload.typ !== expectedType) return null;
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function recordSubscriberEvent(db, subscriberId, email, event, detail = '') {
  await ensureMailSchema(db);
  await db
    .prepare('INSERT INTO subscriber_events (subscriber_id, email, event, detail, at) VALUES (?, ?, ?, ?, ?)')
    .bind(subscriberId ?? null, email, event, String(detail || '').slice(0, 400), Date.now())
    .run();
}

export function isoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function nextMondayNineUtcMs(from = Date.now()) {
  const d = new Date(from);
  const candidate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9, 0, 0, 0));
  const day = candidate.getUTCDay(); // 0=Sun, 1=Mon...
  let deltaDays = (1 - day + 7) % 7;
  if (deltaDays === 0 && candidate.getTime() <= from) deltaDays = 7;
  candidate.setUTCDate(candidate.getUTCDate() + deltaDays);
  return candidate.getTime();
}
