// Bluesky auto-publishing for new demos: zero-dependency ATProto client over fetch(),
// UTF-8 byte-offset rich-text facets, social.jpg link-card thumbnails, and a D1
// ledger (bluesky_posts) that seeds a baseline on first run and atomically claims
// each demo before any external call so overlapping cron/admin runs never double-post.
//
// Publisher modes, in order:
//  1. External account, when an ATProto OAuth session is connected from /admin/ or
//     BLUESKY_PUBLISHER_MODE="external":
//     a. ATProto OAuth 2.1 session (src/atproto-oauth.js; DPoP-bound tokens in D1 atproto_sessions,
//        refreshed automatically, posts go straight to the account's own PDS).
//     b. Fallback App Password secrets (npx wrangler secret put ...): BLUESKY_HANDLE, BLUESKY_APP_PASSWORD.
//        When BLUESKY_PDS is unset the handle is resolved (DNS/HTTPS -> DID doc) to find its real PDS.
//  2. Otherwise (the default): 'self-hosted-pds', the site's own did:web micro-PDS in the ATPROTO_PDS
//     Durable Object (src/pds-do.js). Blobs + records are committed straight into its signed repo and
//     the relay is asked to crawl when nobody is subscribed to the firehose yet.
// Optional vars: BLUESKY_PUBLISHER_MODE, BLUESKY_PDS, BLUESKY_MAX_PER_RUN (default 1),
// BLUESKY_MIN_GAP_HOURS (default 6), BLUESKY_MAX_ATTEMPTS (default 5; cron stops retrying after this many).

import { ensureMailSchema } from './db.js';
import { loadManifest, mailConfig } from './digest.js';
import { getActiveOAuthSession, getAtprotoStatus, openOAuthClient, resolveIdentity } from './atproto-oauth.js';
import { nextTid } from './atproto-cbor.js';

export const BLUESKY_CRON = '15 10,18 * * *';
export const BLUESKY_CRON_SLOTS_UTC = [
  [10, 15],
  [18, 15],
];
export const MAX_GRAPHEMES = 300;
export const MAX_THUMB_BYTES = 976560;
export const HASHTAGS = ['HTMLinCanvas', 'WebDev'];

const CADENCE_SECRET_KEY = 'bluesky_cadence';
const DEFAULT_MAX_PER_RUN = 1;
const DEFAULT_MIN_GAP_HOURS = 6;
const MAX_TITLE_GRAPHEMES = 120;
const MAX_DESCRIPTION_GRAPHEMES = 280;
const ELLIPSIS = '…';

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const encoder = new TextEncoder();

export function graphemes(text) {
  return Array.from(segmenter.segment(String(text ?? '')), (s) => s.segment);
}

export function graphemeLength(text) {
  let n = 0;
  for (const _ of segmenter.segment(String(text ?? ''))) n += 1;
  return n;
}

export function utf8Length(text) {
  return encoder.encode(String(text ?? '')).length;
}

/** Truncate to at most `max` graphemes (ellipsis included), preferring a word boundary. */
export function truncateGraphemes(text, max) {
  const s = String(text ?? '').trim();
  if (max <= 0) return '';
  const gs = graphemes(s);
  if (gs.length <= max) return s;
  if (max === 1) return ELLIPSIS;
  let cut = gs.slice(0, max - 1).join('');
  const lastSpace = cut.lastIndexOf(' ');
  // Only back off to a word boundary if that keeps most of the budget.
  if (lastSpace > 0 && graphemeLength(cut.slice(0, lastSpace)) >= Math.floor((max - 1) * 0.6)) {
    cut = cut.slice(0, lastSpace);
  }
  return cut.replace(/[\s,;:.\-–—(]+$/u, '') + ELLIPSIS;
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', times: '×',
  deg: '°', copy: '©', reg: '®', trade: '™', bull: '•', larr: '←', rarr: '→', harr: '↔',
  uarr: '↑', darr: '↓', laquo: '«', raquo: '»', shy: '', zwj: '\u200d', zwnj: '\u200c',
};

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, body) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return m;
        }
      }
      return m;
    }
    const v = NAMED_ENTITIES[body.toLowerCase()];
    return v === undefined ? m : v;
  });
}

// Inline formatting tags that are always markup when present.
const MARKUP_TAGS = new Set(['a', 'abbr', 'b', 'br', 'cite', 'code', 'em', 'i', 'small', 'span', 'strong', 'sub', 'sup', 'u', 's', 'p', 'div', 'wbr']);
const BLOCK_TAGS = new Set(['br', 'p', 'div', 'li']);

/**
 * Strip HTML markup and decode entities to clean plain text.
 * Demo blurbs deliberately mention element names as text ("a live <form> with <input type=\"file\">"),
 * so a tag is only treated as markup if it is a known inline formatting tag, carries
 * presentational attributes (href/class/style/id), or has a matching closing tag.
 * Unpaired element mentions like "<select>" are kept verbatim; Bluesky posts are plain text.
 */
export function stripHtml(input) {
  let s = String(input ?? '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  const closers = new Set();
  for (const m of s.matchAll(/<\/([a-z][\w-]*)\s*>/gi)) closers.add(m[1].toLowerCase());
  s = s.replace(/<\/?([a-z][\w-]*)((?:\s[^<>]*)?)\/?>/gi, (m, name, attrs) => {
    const tag = name.toLowerCase();
    const isMarkup = MARKUP_TAGS.has(tag) || closers.has(tag) || /\s(?:href|class|style|id)\s*=/i.test(attrs || '');
    if (!isMarkup) return m;
    return BLOCK_TAGS.has(tag) ? ' ' : '';
  });
  s = decodeEntities(s);
  return s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function firstSentences(text, maxGraphemes) {
  // Take as many whole sentences as fit; fall back to word truncation.
  // Input is whitespace-collapsed, so joining with ' ' reproduces the original exactly.
  const parts = String(text).split(/(?<=[.!?])\s+/);
  let out = '';
  for (const part of parts) {
    const next = out ? `${out} ${part}` : part;
    if (graphemeLength(next) > maxGraphemes) break;
    out = next;
  }
  // Prefer whole sentences unless that wastes most of the budget.
  if (out && graphemeLength(out) >= Math.floor(maxGraphemes * 0.5)) return out;
  return truncateGraphemes(text, maxGraphemes);
}

function byteRange(text, charIndex, substr) {
  const byteStart = utf8Length(text.slice(0, charIndex));
  return { byteStart, byteEnd: byteStart + utf8Length(substr) };
}

/** Build link + tag facets with exact UTF-8 byte offsets. */
export function buildFacets(text, { url, tags = HASHTAGS } = {}) {
  const facets = [];
  if (url) {
    const i = text.lastIndexOf(url);
    if (i >= 0) {
      facets.push({ index: byteRange(text, i, url), features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }] });
    }
  }
  for (const tag of tags) {
    const needle = `#${tag}`;
    const re = new RegExp(`(^|\\s)${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|\\s)`, 'g');
    let m;
    while ((m = re.exec(text))) {
      const i = m.index + m[1].length;
      facets.push({ index: byteRange(text, i, needle), features: [{ $type: 'app.bsky.richtext.facet#tag', tag }] });
    }
  }
  facets.sort((a, b) => a.index.byteStart - b.index.byteStart);
  return facets;
}

/**
 * Compose the post for a demo: title, concise summary, full URL, hashtags, <= 300 graphemes.
 * Returns everything needed for createRecord plus diagnostics.
 */
export function composePost(page, env = {}) {
  const cfg = mailConfig(env);
  const href = String(page?.href || '/');
  const demoUrl = `${cfg.siteOrigin}${href.startsWith('/') ? href : `/${href}`}`;
  const title = truncateGraphemes(stripHtml(page?.title || href), MAX_TITLE_GRAPHEMES);
  const summarySource = stripHtml(page?.blurb || page?.question || '');
  const tagLine = HASHTAGS.map((t) => `#${t}`).join(' ');

  const fixed = `${title}\n\n\n\n${demoUrl}\n\n${tagLine}`;
  const budget = MAX_GRAPHEMES - graphemeLength(fixed);
  let summary = '';
  if (summarySource && budget >= 12) {
    summary = graphemeLength(summarySource) <= budget ? summarySource : firstSentences(summarySource, budget);
  }
  let text = summary ? `${title}\n\n${summary}\n\n${demoUrl}\n\n${tagLine}` : `${title}\n\n${demoUrl}\n\n${tagLine}`;
  if (graphemeLength(text) > MAX_GRAPHEMES) {
    // Pathologically long URL: drop the tags, then hard-truncate the title.
    text = `${truncateGraphemes(title, Math.max(1, MAX_GRAPHEMES - graphemeLength(demoUrl) - 2))}\n\n${demoUrl}`;
  }
  const facets = buildFacets(text, { url: demoUrl });
  const description = truncateGraphemes(summarySource || title, MAX_DESCRIPTION_GRAPHEMES);
  return {
    href,
    demoUrl,
    title,
    summary,
    text,
    graphemes: graphemeLength(text),
    bytes: utf8Length(text),
    facets,
    embed: {
      $type: 'app.bsky.embed.external',
      external: { uri: demoUrl, title, description },
    },
  };
}

// ---------------------------------------------------------------------------
// ATProto client (fetch only)
// ---------------------------------------------------------------------------

export const FALLBACK_PDS = 'https://bsky.social';

function parseIntInRange(raw, fallback, min, max) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(Math.trunc(n), max));
}

/** Static (env-only) config. `configured` covers the App Password fallback only; see authMode(). */
export function blueskyConfig(env = {}) {
  return {
    configured: Boolean(env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD),
    handle: env.BLUESKY_HANDLE ? String(env.BLUESKY_HANDLE).trim().replace(/^@/, '') : '',
    // '' means "resolve from the handle's DID document" (see resolveAppPasswordPds).
    pds: env.BLUESKY_PDS ? String(env.BLUESKY_PDS).trim().replace(/\/+$/, '') : '',
    maxPerRun: parseIntInRange(env.BLUESKY_MAX_PER_RUN, DEFAULT_MAX_PER_RUN, 1, 25),
    minGapHours: parseIntInRange(env.BLUESKY_MIN_GAP_HOURS, DEFAULT_MIN_GAP_HOURS, 0, 48),
    maxAttempts: Math.max(1, Number(env.BLUESKY_MAX_ATTEMPTS || 5) || 5),
    cron: BLUESKY_CRON,
  };
}

export function estimatedPostsPerDay(maxPerRun, minGapHours) {
  if (minGapHours <= 8) return 2 * maxPerRun;
  if (minGapHours <= 24) return 1 * maxPerRun;
  return Number((maxPerRun / Math.ceil(minGapHours / 24)).toFixed(2));
}

export function nextBlueskySlotAt({ now = Date.now(), lastPostedAt = null, minGapHours = DEFAULT_MIN_GAP_HOURS, paused = false, pendingCount = 0 } = {}) {
  if (paused || pendingCount <= 0) return null;
  const eligibleAt = lastPostedAt && minGapHours > 0 ? Math.max(now, Number(lastPostedAt) + minGapHours * 3600_000) : now;
  const base = new Date(eligibleAt);
  const midnightUtc = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate());
  for (let dayOffset = 0; dayOffset <= 2; dayOffset += 1) {
    const dayMs = midnightUtc + dayOffset * 86400_000;
    for (const [hh, mm] of BLUESKY_CRON_SLOTS_UTC) {
      const slot = dayMs + hh * 3600_000 + mm * 60_000;
      if (slot > now && slot >= eligibleAt) return slot;
    }
  }
  return null;
}

/** Live posting cadence settings stored in D1 app_secrets (falling back to env/defaults). */
export async function getBlueskyCadence(env) {
  const cfg = blueskyConfig(env);
  const db = env?.REPORTS;
  let stored = null;
  let updatedAt = null;
  if (db) {
    await ensureMailSchema(db);
    const row = await db.prepare('SELECT value, created_at FROM app_secrets WHERE key = ?').bind(CADENCE_SECRET_KEY).first();
    if (row?.value) {
      try {
        stored = JSON.parse(row.value);
        updatedAt = row.created_at ? Number(row.created_at) : null;
      } catch {
        stored = null;
      }
    }
  }
  const paused = typeof stored?.paused === 'boolean' ? stored.paused : false;
  const maxPerRun = Number.isInteger(stored?.maxPerRun) && stored.maxPerRun >= 1 && stored.maxPerRun <= 10 ? stored.maxPerRun : cfg.maxPerRun;
  const minGapHours = Number.isInteger(stored?.minGapHours) && stored.minGapHours >= 0 && stored.minGapHours <= 48 ? stored.minGapHours : cfg.minGapHours;
  return {
    paused,
    maxPerRun,
    minGapHours,
    slotsUtc: BLUESKY_CRON_SLOTS_UTC.map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`),
    postsPerDay: estimatedPostsPerDay(maxPerRun, minGapHours),
    source: stored ? 'd1' : 'default',
    updatedAt,
  };
}

export async function setBlueskyCadence(env, patch = {}) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const cur = await getBlueskyCadence(env);
  const next = {
    paused: cur.paused,
    maxPerRun: cur.maxPerRun,
    minGapHours: cur.minGapHours,
  };
  if (patch.paused !== undefined) {
    if (typeof patch.paused !== 'boolean') {
      const err = new Error('paused must be a boolean');
      err.status = 400;
      throw err;
    }
    next.paused = patch.paused;
  }
  if (patch.maxPerRun !== undefined) {
    const n = Number(patch.maxPerRun);
    if (!Number.isInteger(n) || n < 1 || n > 10) {
      const err = new Error('maxPerRun must be an integer between 1 and 10');
      err.status = 400;
      throw err;
    }
    next.maxPerRun = n;
  }
  if (patch.minGapHours !== undefined) {
    const n = Number(patch.minGapHours);
    if (!Number.isInteger(n) || n < 0 || n > 48) {
      const err = new Error('minGapHours must be an integer between 0 and 48');
      err.status = 400;
      throw err;
    }
    next.minGapHours = n;
  }
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO app_secrets (key, value, created_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, created_at = excluded.created_at`,
    )
    .bind(CADENCE_SECRET_KEY, JSON.stringify(next), now)
    .run();
  log('cadence-updated', next);
  return getBlueskyCadence(env);
}

export const SELF_HOSTED = 'self-hosted-pds';
export const PDS_OBJECT_NAME = 'primary';

export function wantsExternal(env = {}) {
  return String(env.BLUESKY_PUBLISHER_MODE || '').trim().toLowerCase() === 'external';
}

/** The self-hosted micro-PDS stub (src/pds-do.js), or null when ATPROTO_PDS is not bound. */
export function pdsStub(env = {}) {
  return env.ATPROTO_PDS?.getByName ? env.ATPROTO_PDS.getByName(PDS_OBJECT_NAME) : null;
}

/**
 * 'oauth' when an ATProto OAuth session is connected; else 'self-hosted-pds' when the ATPROTO_PDS
 * binding exists (unless BLUESKY_PUBLISHER_MODE="external"); else 'app-password' when secrets are set; else ''.
 */
export async function authMode(env) {
  if (env.REPORTS) {
    try {
      if (await getActiveOAuthSession(env.REPORTS)) return 'oauth';
    } catch (err) {
      log('oauth-session-read-error', { error: String(err?.message || err) });
    }
  }
  if (!wantsExternal(env) && pdsStub(env)) return SELF_HOSTED;
  return blueskyConfig(env).configured ? 'app-password' : '';
}

/** Session-shaped client for the self-hosted PDS (RPC into the Durable Object, no HTTP). */
export async function openSelfHostedSession(env) {
  const stub = pdsStub(env);
  if (!stub) throw new Error('ATPROTO_PDS Durable Object binding is missing');
  const origin = mailConfig(env).siteOrigin;
  const ident = await stub.getIdentity(origin);
  return { mode: SELF_HOSTED, did: ident.did, handle: ident.handle, pds: ident.pdsUrl, origin, stub };
}

/** App Password PDS: explicit BLUESKY_PDS, else the PDS from the handle's DID doc, else bsky.social. */
export async function resolveAppPasswordPds(env, { fetchFn } = {}) {
  const cfg = blueskyConfig(env);
  if (cfg.pds) return { pds: cfg.pds, source: 'BLUESKY_PDS' };
  try {
    const ident = await resolveIdentity(cfg.handle, fetchFn ? { fetchFn } : {});
    return { pds: ident.pdsUrl, source: 'resolved', did: ident.did };
  } catch (err) {
    log('pds-resolve-failed', { handle: cfg.handle, error: String(err?.message || err), fallback: FALLBACK_PDS });
    return { pds: FALLBACK_PDS, source: 'fallback', error: String(err?.message || err) };
  }
}

async function xrpcError(res, step) {
  let detail = '';
  try {
    const body = await res.json();
    detail = [body?.error, body?.message].filter(Boolean).join(': ');
  } catch {
    detail = res.statusText || '';
  }
  const err = new Error(`${step} failed (HTTP ${res.status}${detail ? ` ${detail}` : ''})`.slice(0, 400));
  err.status = res.status;
  return err;
}

/** App Password session (fallback). Returns a client with the same shape as the OAuth PDS client. */
export async function createSession(env) {
  const cfg = blueskyConfig(env);
  const { pds } = await resolveAppPasswordPds(env);
  const res = await fetch(`${pds}/xrpc/com.atproto.server.createSession`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: cfg.handle, password: env.BLUESKY_APP_PASSWORD }),
  });
  if (!res.ok) throw await xrpcError(res, 'createSession');
  const data = await res.json();
  if (!data?.accessJwt || !data?.did) throw new Error('createSession returned no accessJwt/did');
  const accessJwt = data.accessJwt;
  return {
    mode: 'app-password',
    did: data.did,
    handle: data.handle || cfg.handle,
    accessJwt,
    pds,
    fetch: (path, { method = 'POST', headers = {}, body } = {}) =>
      fetch(`${pds}${path}`, { method, headers: { ...headers, authorization: `Bearer ${accessJwt}` }, body }),
  };
}

/** Auth resolution: connected ATProto OAuth session first, then the self-hosted PDS, then the App Password fallback. */
export async function openSession(env, mode) {
  if (mode === SELF_HOSTED) return openSelfHostedSession(env);
  if (env.REPORTS) {
    const client = await openOAuthClient(env, env.REPORTS);
    if (client) return client;
  }
  return createSession(env);
}

/** Read the demo's social.jpg from static assets (falls back to the site-wide image). */
export async function loadThumb(env, href) {
  if (!env.ASSETS?.fetch) return { ok: false, reason: 'no-assets-binding' };
  const paths = [`${href.endsWith('/') ? href : `${href}/`}social.jpg`, '/social.jpg'];
  for (const path of paths) {
    let res;
    try {
      res = await env.ASSETS.fetch(new Request(`https://assets.local${path}`));
    } catch {
      continue;
    }
    if (!res.ok) continue;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type && !type.startsWith('image/')) continue;
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared && declared >= MAX_THUMB_BYTES) continue;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length >= MAX_THUMB_BYTES) continue;
    return { ok: true, path, bytes, size: bytes.length };
  }
  return { ok: false, reason: 'no-thumb-under-limit' };
}

export async function uploadBlob(session, bytes) {
  const res = await session.fetch('/xrpc/com.atproto.repo.uploadBlob', {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg' },
    body: bytes,
  });
  if (!res.ok) throw await xrpcError(res, 'uploadBlob');
  const data = await res.json();
  if (!data?.blob) throw new Error('uploadBlob returned no blob');
  return data.blob;
}

export async function createPostRecord(session, record) {
  const res = await session.fetch('/xrpc/com.atproto.repo.createRecord', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ repo: session.did, collection: 'app.bsky.feed.post', record }),
  });
  if (!res.ok) throw await xrpcError(res, 'createRecord');
  const data = await res.json();
  if (!data?.uri) throw new Error('createRecord returned no uri');
  return { uri: data.uri, cid: data.cid || null };
}

export function webUrlFor(session, atUri) {
  const rkey = String(atUri).split('/').pop();
  return `https://bsky.app/profile/${session.handle || session.did}/post/${rkey}`;
}

/** Self-hosted: commit the post straight into the micro-PDS repo; resolves ambiguous RPC failures by rkey. */
async function createSelfHostedPost(session, record, state) {
  const rkey = nextTid();
  const collection = 'app.bsky.feed.post';
  state.recordAttempted = true;
  try {
    const res = await session.stub.commitOps(session.origin, [{ action: 'create', collection, rkey, record }]);
    const r = res?.results?.[0];
    if (!r?.uri) throw new Error('commitOps returned no uri');
    return { uri: r.uri, cid: r.cid || null };
  } catch (err) {
    // The commit is atomic inside the Durable Object: look the rkey up to learn whether it landed.
    let found = null;
    try {
      found = await session.stub.getRecordInfo(session.origin, collection, rkey);
    } catch {
      throw err; // still ambiguous (no status): the caller marks it stuck, never auto-retried
    }
    if (found?.uri) return { uri: found.uri, cid: found.cid || null };
    const definite = new Error(`self-hosted PDS commit failed: ${String(err?.message || err)}`.slice(0, 400));
    definite.status = 500;
    throw definite;
  }
}

async function publishOne(env, session, page, state = {}) {
  const composed = composePost(page, env);
  const external = { ...composed.embed.external };
  const thumb = await loadThumb(env, composed.href);
  if (session.mode === SELF_HOSTED) {
    if (thumb.ok) external.thumb = await session.stub.putBlob(session.origin, 'image/jpeg', thumb.bytes);
    const record = {
      $type: 'app.bsky.feed.post',
      text: composed.text,
      facets: composed.facets,
      createdAt: new Date().toISOString(),
      langs: ['en'],
      embed: { $type: 'app.bsky.embed.external', external },
    };
    const { uri, cid } = await createSelfHostedPost(session, record, state);
    state.recordCreated = true;
    return { composed, uri, cid, webUrl: webUrlFor(session, uri), thumbPath: thumb.ok ? thumb.path : null };
  }
  if (thumb.ok) external.thumb = await uploadBlob(session, thumb.bytes);
  const record = {
    $type: 'app.bsky.feed.post',
    text: composed.text,
    facets: composed.facets,
    createdAt: new Date().toISOString(),
    langs: ['en'],
    embed: { $type: 'app.bsky.embed.external', external },
  };
  // From here on a failure may be ambiguous: the PDS can have stored the post even if we never see the reply.
  state.recordAttempted = true;
  const { uri, cid } = await createPostRecord(session, record);
  state.recordCreated = true;
  return { composed, uri, cid, webUrl: webUrlFor(session, uri), thumbPath: thumb.ok ? thumb.path : null };
}

// ---------------------------------------------------------------------------
// D1 ledger
// ---------------------------------------------------------------------------

function log(event, data = {}) {
  console.log(JSON.stringify({ src: 'bluesky', event, ...data }));
}

async function countRows(db) {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM bluesky_posts').first();
  return Number(row?.n || 0);
}

/** Mark every current demo without a ledger row as 'seeded' (never auto-posted). */
export async function seedBlueskyBaseline(env, manifest) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const pages = (manifest || (await loadManifest(env))).pages.filter((p) => p?.href);
  const now = Date.now();
  let seededCount = 0;
  for (let i = 0; i < pages.length; i += 80) {
    const results = await db.batch(
      pages.slice(i, i + 80).map((p) =>
        db
          .prepare(
            `INSERT INTO bluesky_posts (href, title, status, attempts, created_at, updated_at)
             VALUES (?, ?, 'seeded', 0, ?, ?)
             ON CONFLICT(href) DO NOTHING`,
          )
          .bind(p.href, String(p.title || p.href).slice(0, 300), now, now),
      ),
    );
    for (const r of results || []) seededCount += Number(r?.meta?.changes || 0);
  }
  log('seeded', { seededCount, totalDemos: pages.length });
  return { ok: true, seededCount, totalDemos: pages.length };
}

/**
 * Atomically move a demo into 'posting'. Returns true only for the single caller that won.
 * Cron may claim brand-new demos and retryable 'failed' rows; manual may also claim 'seeded';
 * force additionally re-claims 'posted' or a stuck 'posting' row.
 */
async function claim(db, page, allowed) {
  const now = Date.now();
  const placeholders = allowed.map(() => '?').join(', ');
  const res = await db
    .prepare(
      `INSERT INTO bluesky_posts (href, title, status, attempts, created_at, updated_at)
       VALUES (?, ?, 'posting', 1, ?, ?)
       ON CONFLICT(href) DO UPDATE SET
         status = 'posting', title = excluded.title, error = NULL,
         attempts = bluesky_posts.attempts + 1, updated_at = excluded.updated_at
       WHERE bluesky_posts.status IN (${placeholders})`,
    )
    .bind(page.href, String(page.title || page.href).slice(0, 300), now, now, ...allowed)
    .run();
  return Number(res?.meta?.changes || 0) === 1;
}

async function markPosted(db, href, result) {
  const now = Date.now();
  await db
    .prepare(
      `UPDATE bluesky_posts SET status = 'posted', post_text = ?, at_uri = ?, cid = ?, web_url = ?,
         error = NULL, posted_at = ?, updated_at = ? WHERE href = ? AND status = 'posting'`,
    )
    .bind(result.composed.text, result.uri, result.cid, result.webUrl, now, now, href)
    .run();
}

async function markFailed(db, href, err, text) {
  await db
    .prepare(`UPDATE bluesky_posts SET status = 'failed', error = ?, post_text = COALESCE(?, post_text), updated_at = ? WHERE href = ? AND status = 'posting'`)
    .bind(String(err?.message || err || 'unknown error').slice(0, 500), text || null, Date.now(), href)
    .run();
}

/** Record an error but leave the row 'posting': the post may exist, so only a forced manual post may retry. */
async function markStuck(db, href, message, text, extra = {}) {
  await db
    .prepare(
      `UPDATE bluesky_posts SET error = ?, post_text = COALESCE(?, post_text), at_uri = COALESCE(?, at_uri),
         cid = COALESCE(?, cid), web_url = COALESCE(?, web_url), updated_at = ? WHERE href = ? AND status = 'posting'`,
    )
    .bind(String(message).slice(0, 500), text || null, extra.uri || null, extra.cid || null, extra.webUrl || null, Date.now(), href)
    .run();
}

function sortOldestFirst(a, b) {
  const aa = a.added || '9999-99-99';
  const bb = b.added || '9999-99-99';
  if (aa !== bb) return aa < bb ? -1 : 1;
  return a.href < b.href ? -1 : a.href > b.href ? 1 : 0;
}

function sortNewestFirst(a, b) {
  const aa = a.added || '';
  const bb = b.added || '';
  if (aa !== bb) return aa > bb ? -1 : 1;
  return a.href < b.href ? -1 : a.href > b.href ? 1 : 0;
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function findManifestPage(manifest, href) {
  const raw = String(href || '').trim();
  if (!raw) return null;
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return manifest.pages.find((p) => p.href === normalized || p.href === `${normalized}/`) || null;
}

function pendingPriority(row) {
  if (!row) return 0; // brand-new demo discovered in digest.json
  if (row.status === 'failed') return 1; // retryable failure
  if (row.status === 'queued') return 2; // backfill queue
  return 9;
}

/** Demos queued for publishing: brand-new (unrecorded), retryable 'failed', and explicitly 'queued' rows. */
export async function pendingDemos(env, manifest, { includeExhausted = false } = {}) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const cfg = blueskyConfig(env);
  const rows = (await db.prepare('SELECT href, status, attempts, error, updated_at FROM bluesky_posts').all()).results || [];
  const byHref = new Map(rows.map((r) => [r.href, r]));
  return manifest.pages
    .filter((p) => {
      if (!p?.href) return false;
      const row = byHref.get(p.href);
      if (!row) return true;
      if (row.status === 'queued') return true;
      return row.status === 'failed' && (includeExhausted || Number(row.attempts || 0) < cfg.maxAttempts);
    })
    .map((p) => ({ page: p, row: byHref.get(p.href) || null }))
    .sort((a, b) => {
      const pa = pendingPriority(a.row);
      const pb = pendingPriority(b.row);
      if (pa !== pb) return pa - pb;
      if (pa === 2 || pa === 1) {
        const ua = Number(a.row?.updated_at || 0);
        const ub = Number(b.row?.updated_at || 0);
        if (ua !== ub) return ua - ub;
      }
      return sortOldestFirst(a.page, b.page);
    });
}

async function nextQueueTimestamp(db) {
  const row = await db.prepare("SELECT MAX(updated_at) AS m FROM bluesky_posts WHERE status = 'queued'").first();
  return Math.max(Date.now(), Number(row?.m || 0) + 1);
}

async function countSeeded(db) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM bluesky_posts WHERE status = 'seeded'").first();
  return Number(row?.n || 0);
}

/**
 * Move existing 'seeded' demos into the 'queued' backfill queue (either a single `href` or a batch).
 * options: { href, count = 10 | 'all', strategy = 'newest' | 'oldest' | 'random', group }
 */
export async function enqueueBlueskyDemos(env, options = {}) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const manifest = await loadManifest(env);
  if ((await countRows(db)) === 0) {
    await seedBlueskyBaseline(env, manifest);
  }

  const rawHref = options.href ? String(options.href).trim() : '';
  if (rawHref) {
    const page = findManifestPage(manifest, rawHref);
    if (!page) return { ok: false, status: 404, error: `Unknown demo href: ${rawHref}` };
    const existing = await db.prepare('SELECT href, status FROM bluesky_posts WHERE href = ?').bind(page.href).first();
    if (existing && (existing.status === 'posted' || existing.status === 'posting')) {
      return { ok: false, status: 409, error: `${page.href} is already '${existing.status}'` };
    }
    if (existing?.status === 'queued') {
      return { ok: true, queuedCount: 0, alreadyQueued: true, hrefs: [page.href], remainingSeeded: await countSeeded(db) };
    }
    const ts = await nextQueueTimestamp(db);
    const res = await db
      .prepare(
        `INSERT INTO bluesky_posts (href, title, status, error, attempts, created_at, updated_at)
         VALUES (?, ?, 'queued', NULL, 0, ?, ?)
         ON CONFLICT(href) DO UPDATE SET
           status = 'queued',
           title = excluded.title,
           error = NULL,
           attempts = CASE WHEN bluesky_posts.status = 'failed' THEN 0 ELSE bluesky_posts.attempts END,
           updated_at = excluded.updated_at
         WHERE bluesky_posts.status IN ('seeded', 'failed')`,
      )
      .bind(page.href, String(page.title || page.href).slice(0, 300), ts, ts)
      .run();
    const queuedCount = Number(res?.meta?.changes || 0);
    const remainingSeeded = await countSeeded(db);
    log('queued', { queuedCount, href: page.href, remainingSeeded });
    return { ok: true, queuedCount, hrefs: queuedCount ? [page.href] : [], remainingSeeded };
  }

  const strategy = String(options.strategy || 'newest').trim().toLowerCase();
  if (!['newest', 'oldest', 'random'].includes(strategy)) {
    return { ok: false, status: 400, error: 'strategy must be newest, oldest, or random' };
  }
  let targetCount;
  if (options.count === 'all') {
    targetCount = Infinity;
  } else {
    const n = options.count === undefined || options.count === '' ? 10 : Number(options.count);
    if (!Number.isInteger(n) || n < 1 || n > 500) {
      return { ok: false, status: 400, error: 'count must be "all" or an integer between 1 and 500' };
    }
    targetCount = n;
  }
  const group = options.group ? String(options.group).trim() : '';

  const allRows = (await db.prepare('SELECT href, status FROM bluesky_posts').all()).results || [];
  const statusByHref = new Map(allRows.map((r) => [r.href, r.status]));
  const eligible = manifest.pages.filter((p) => p?.href && statusByHref.get(p.href) === 'seeded' && (!group || p.group === group));
  if (strategy === 'newest') eligible.sort(sortNewestFirst);
  else if (strategy === 'oldest') eligible.sort(sortOldestFirst);
  else shuffleInPlace(eligible);

  const chosen = Number.isFinite(targetCount) ? eligible.slice(0, targetCount) : eligible;
  const baseTs = await nextQueueTimestamp(db);
  const hrefs = [];
  let queuedCount = 0;
  for (let i = 0; i < chosen.length; i += 80) {
    const slice = chosen.slice(i, i + 80);
    const results = await db.batch(
      slice.map((p, idx) =>
        db
          .prepare("UPDATE bluesky_posts SET status = 'queued', updated_at = ? WHERE href = ? AND status = 'seeded'")
          .bind(baseTs + i + idx, p.href),
      ),
    );
    slice.forEach((p, idx) => {
      const ch = Number(results?.[idx]?.meta?.changes || 0);
      queuedCount += ch;
      if (ch > 0) hrefs.push(p.href);
    });
  }
  const remainingSeeded = await countSeeded(db);
  log('queued', { queuedCount, strategy, group: group || null, remainingSeeded });
  return { ok: true, queuedCount, strategy, group: group || null, remainingSeeded, hrefs };
}

/** Return 'queued' demo(s) back to 'seeded' without disturbing posted history. */
export async function dequeueBlueskyDemos(env, { href = '', all = false } = {}) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const now = Date.now();
  if (all) {
    const res = await db.prepare("UPDATE bluesky_posts SET status = 'seeded', updated_at = ? WHERE status = 'queued'").bind(now).run();
    const dequeuedCount = Number(res?.meta?.changes || 0);
    log('dequeued-all', { dequeuedCount });
    return { ok: true, dequeuedCount, remainingSeeded: await countSeeded(db) };
  }
  const raw = String(href || '').trim();
  if (!raw) return { ok: false, status: 400, error: 'Pass href or all: true' };
  const norm = raw.startsWith('/') ? raw : `/${raw}`;
  const withSlash = norm.endsWith('/') ? norm : `${norm}/`;
  const withoutSlash = withSlash.slice(0, -1) || '/';
  const res = await db
    .prepare("UPDATE bluesky_posts SET status = 'seeded', updated_at = ? WHERE (href = ? OR href = ?) AND status = 'queued'")
    .bind(now, withSlash, withoutSlash)
    .run();
  const dequeuedCount = Number(res?.meta?.changes || 0);
  log('dequeued', { href: norm, dequeuedCount });
  return { ok: true, dequeuedCount, href: norm, remainingSeeded: await countSeeded(db) };
}

/** Randomize the playback order of existing 'queued' items. */
export async function shuffleBlueskyQueue(env) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const rows = (await db.prepare("SELECT href FROM bluesky_posts WHERE status = 'queued' ORDER BY updated_at ASC, href ASC").all()).results || [];
  const hrefs = rows.map((r) => r.href);
  if (hrefs.length < 2) return { ok: true, shuffledCount: hrefs.length };
  shuffleInPlace(hrefs);
  const baseTs = await nextQueueTimestamp(db);
  for (let i = 0; i < hrefs.length; i += 80) {
    const slice = hrefs.slice(i, i + 80);
    await db.batch(
      slice.map((h, idx) =>
        db.prepare("UPDATE bluesky_posts SET updated_at = ? WHERE href = ? AND status = 'queued'").bind(baseTs + i + idx, h),
      ),
    );
  }
  log('queue-shuffled', { shuffledCount: hrefs.length });
  return { ok: true, shuffledCount: hrefs.length };
}

async function previewFor(env, page) {
  const composed = composePost(page, env);
  const thumb = await loadThumb(env, composed.href);
  return {
    href: composed.href,
    text: composed.text,
    graphemes: composed.graphemes,
    bytes: composed.bytes,
    facets: composed.facets,
    embed: {
      ...composed.embed,
      external: {
        ...composed.embed.external,
        thumb: thumb.ok ? { path: thumb.path, size: thumb.size, mimeType: 'image/jpeg' } : null,
      },
    },
  };
}

/**
 * Publish pending demos (or one specific demo) to Bluesky.
 * options: { trigger: 'cron'|'manual', href, limit, dryRun, force }
 */
export async function runBlueskyPublish(env, options = {}) {
  const { trigger = 'manual', dryRun = false, force = false } = options;
  const href = options.href ? String(options.href).trim() : '';
  const cfg = blueskyConfig(env);
  const db = env.REPORTS;

  const mode = dryRun ? '' : await authMode(env);
  if (!dryRun && !mode) {
    log('skipped', { trigger, reason: 'unconfigured' });
    return { ok: true, skipped: 'unconfigured', trigger };
  }

  await ensureMailSchema(db);
  const manifest = await loadManifest(env);
  const rowCount = await countRows(db);

  // Single-demo mode (admin "Post now" / manual path).
  if (href) {
    const normalized = href.startsWith('/') ? href : `/${href}`;
    const page = manifest.pages.find((p) => p.href === normalized || p.href === `${normalized}/`);
    if (!page) return { ok: false, error: `Unknown demo href: ${href}`, status: 404 };
    const existing = await db.prepare('SELECT * FROM bluesky_posts WHERE href = ?').bind(page.href).first();
    if (dryRun) {
      return { ok: true, dryRun: true, trigger, existing: existing || null, previews: [await previewFor(env, page)] };
    }
    if (existing && (existing.status === 'posted' || existing.status === 'posting') && !force) {
      return {
        ok: false,
        status: 409,
        error: `${page.href} is already '${existing.status}'${existing.web_url ? ` (${existing.web_url})` : ''}; pass force: true to post again`,
        existing,
      };
    }
    // Never let a manual post on an empty ledger disable the baseline guard for later cron runs.
    if (rowCount === 0) await seedBlueskyBaseline(env, manifest);
    const allowed = force ? ['seeded', 'queued', 'failed', 'posted', 'posting'] : ['seeded', 'queued', 'failed'];
    const outcome = await claimAndPublish(env, [{ page }], 1, allowed, mode);
    return { ok: outcome.failed.length === 0 && outcome.stuck.length === 0 && outcome.posted.length === 1, trigger, ...outcome };
  }

  // Bulk mode. First run ever: snapshot every existing demo and post nothing.
  if (rowCount === 0) {
    if (dryRun) {
      return { ok: true, dryRun: true, trigger, action: 'would_seed_baseline', seedCount: manifest.pages.length, previews: [] };
    }
    const seeded = await seedBlueskyBaseline(env, manifest);
    return { ok: true, trigger, action: 'seeded_baseline', seededCount: seeded.seededCount };
  }

  const cadence = await getBlueskyCadence(env);
  const limit = Math.max(1, Math.min(Number(options.limit || cadence.maxPerRun) || cadence.maxPerRun, 25));
  const candidates = await pendingDemos(env, manifest);
  if (dryRun) {
    const previews = [];
    for (const c of candidates.slice(0, limit)) previews.push(await previewFor(env, c.page));
    return { ok: true, dryRun: true, trigger, limit, pendingCount: candidates.length, previews };
  }
  if (!candidates.length) return { ok: true, trigger, action: 'nothing_pending', posted: [], failed: [], stuck: [] };

  if (trigger === 'cron') {
    if (cadence.paused) {
      log('skipped', { trigger, reason: 'paused' });
      return { ok: true, skipped: 'paused', trigger, cadence };
    }
    if (cadence.minGapHours > 0) {
      const last = await db.prepare("SELECT MAX(posted_at) AS last_posted_at FROM bluesky_posts WHERE status = 'posted'").first();
      const lastPostedAt = last?.last_posted_at ? Number(last.last_posted_at) : null;
      if (lastPostedAt) {
        const nextEligibleAt = lastPostedAt + cadence.minGapHours * 3600_000;
        if (Date.now() < nextEligibleAt) {
          log('skipped', { trigger, reason: 'cadence_cooldown', lastPostedAt, nextEligibleAt });
          return { ok: true, skipped: 'cadence_cooldown', trigger, lastPostedAt, nextEligibleAt, cadence };
        }
      }
    }
  }

  const outcome = await claimAndPublish(env, candidates, limit, ['queued', 'failed'], mode);
  return { ok: outcome.failed.length === 0 && outcome.stuck.length === 0, trigger, action: 'published', pendingCount: candidates.length, ...outcome };
}

async function claimAndPublish(env, candidates, limit, allowed, mode) {
  const db = env.REPORTS;
  const posted = [];
  const failed = [];
  const stuck = [];
  const skipped = [];
  let session = null;
  for (const { page } of candidates) {
    if (posted.length + failed.length + stuck.length >= limit) break;
    if (!(await claim(db, page, allowed))) {
      skipped.push({ href: page.href, reason: 'claimed-elsewhere-or-not-eligible' });
      continue;
    }
    const text = composePost(page, env).text;
    const state = { recordAttempted: false, recordCreated: false };
    let result = null;
    try {
      session ??= await openSession(env, mode);
      result = await publishOne(env, session, page, state);
    } catch (err) {
      const message = String(err?.message || err);
      if (state.recordAttempted && !err?.status) {
        // fetch rejected/timed out or the reply was unreadable: the post may exist. Never auto-retry.
        const note = `ambiguous createRecord failure; post may exist, verify on Bluesky then force-post if missing: ${message}`;
        await markStuck(db, page.href, note, text).catch((e) => log('mark-stuck-error', { href: page.href, error: String(e?.message || e) }));
        stuck.push({ href: page.href, error: note });
        log('stuck', { href: page.href, error: message });
        break;
      }
      await markFailed(db, page.href, err, text);
      failed.push({ href: page.href, error: message });
      log('failed', { href: page.href, error: message });
      // Auth/session problems affect every post; stop instead of burning attempts.
      if (!session || err?.status === 401 || err?.status === 429) break;
      continue;
    }
    // The post exists on Bluesky now; a D1 hiccup must never turn it back into 'failed'.
    const entry = { href: page.href, title: page.title, atUri: result.uri, cid: result.cid, webUrl: result.webUrl, thumb: result.thumbPath };
    let writeErr = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await markPosted(db, page.href, result);
        writeErr = null;
        break;
      } catch (e) {
        writeErr = e;
      }
    }
    if (writeErr) {
      const note = `posted to Bluesky (${result.webUrl}) but recording it failed: ${String(writeErr?.message || writeErr)}`;
      await markStuck(db, page.href, note, text, result).catch((e) => log('mark-stuck-error', { href: page.href, error: String(e?.message || e) }));
      stuck.push({ ...entry, error: note });
      log('stuck', { href: page.href, atUri: result.uri, error: String(writeErr?.message || writeErr) });
      continue;
    }
    posted.push(entry);
    log('posted', { href: page.href, atUri: result.uri });
  }
  const firstError = stuck[0]?.error || failed[0]?.error;
  const crawl = session?.mode === SELF_HOSTED && posted.length ? await maybeRequestCrawl(session) : null;
  return { posted, failed, stuck, skipped, ...(crawl ? { crawl } : {}), ...(firstError ? { error: firstError } : {}) };
}

/** Best effort: when no relay is subscribed to the firehose, ask the relay to (re)crawl this PDS. */
async function maybeRequestCrawl(session) {
  try {
    const ident = await session.stub.getIdentity(session.origin);
    if (Number(ident?.connectedSubscribers || 0) > 0) return { requested: false, reason: 'relay-subscribed', connectedSubscribers: ident.connectedSubscribers };
    const res = await session.stub.requestCrawl(session.origin);
    return { requested: true, ok: Boolean(res?.ok), status: res?.status || null, error: res?.error || null };
  } catch (err) {
    log('request-crawl-error', { error: String(err?.message || err) });
    return { requested: true, ok: false, error: String(err?.message || err) };
  }
}

/** Admin dashboard payload. */
export async function getBlueskyStatus(env) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const cfg = blueskyConfig(env);
  const manifest = await loadManifest(env);
  const [countRes, historyRes, allRows, lastPostedRow, cadenceBase] = await Promise.all([
    db.prepare('SELECT status, COUNT(*) AS n FROM bluesky_posts GROUP BY status').all(),
    db
      .prepare(
        `SELECT href, title, status, post_text, at_uri, web_url, error, attempts, posted_at, updated_at
         FROM bluesky_posts WHERE status IN ('posted', 'failed', 'posting')
         ORDER BY COALESCE(posted_at, updated_at) DESC LIMIT 40`,
      )
      .all(),
    db.prepare('SELECT href, status FROM bluesky_posts').all(),
    db.prepare("SELECT MAX(posted_at) AS last_posted_at FROM bluesky_posts WHERE status = 'posted'").first(),
    getBlueskyCadence(env),
  ]);
  const counts = { seeded: 0, queued: 0, posting: 0, posted: 0, failed: 0 };
  for (const r of countRes.results || []) counts[r.status] = Number(r.n || 0);
  const statusByHref = new Map((allRows.results || []).map((r) => [r.href, r.status]));
  const pending = await pendingDemos(env, manifest);
  const baselineSeeded = (allRows.results || []).length > 0;
  const lastPostedAt = lastPostedRow?.last_posted_at ? Number(lastPostedRow.last_posted_at) : null;
  const nextEligibleAt = lastPostedAt && cadenceBase.minGapHours > 0 ? lastPostedAt + cadenceBase.minGapHours * 3600_000 : null;
  const nextSlotAt = nextBlueskySlotAt({
    lastPostedAt,
    minGapHours: cadenceBase.minGapHours,
    paused: cadenceBase.paused,
    pendingCount: pending.length,
  });
  const runwayDays = pending.length && cadenceBase.postsPerDay ? Math.ceil(pending.length / cadenceBase.postsPerDay) : 0;
  const cadence = { ...cadenceBase, lastPostedAt, nextEligibleAt, nextSlotAt, runwayDays };
  const groupMap = new Map();
  for (const p of manifest.pages) {
    if (!p?.href || !p.group) continue;
    let g = groupMap.get(p.group);
    if (!g) {
      g = { id: p.group, title: p.groupTitle || p.group, total: 0, seeded: 0, queued: 0, posted: 0 };
      groupMap.set(p.group, g);
    }
    g.total += 1;
    const st = statusByHref.get(p.href) || 'new';
    if (st === 'seeded') g.seeded += 1;
    else if (st === 'queued') g.queued += 1;
    else if (st === 'posted') g.posted += 1;
  }
  const groups = [...groupMap.values()].sort((a, b) => b.seeded - a.seeded || a.title.localeCompare(b.title));
  const atproto = await getAtprotoStatus(env);
  const oauth = atproto.oauth;
  const stub = pdsStub(env);
  let selfHosted = null;
  if (stub) {
    try {
      selfHosted = { available: true, ...(await stub.getIdentity(mailConfig(env).siteOrigin)) };
    } catch (err) {
      selfHosted = { available: false, error: String(err?.message || err) };
    }
  }
  const mode = oauth.connected ? 'oauth' : !wantsExternal(env) && selfHosted?.available ? SELF_HOSTED : cfg.configured ? 'app-password' : '';
  selfHosted && (selfHosted.active = mode === SELF_HOSTED);
  const labels = { oauth: 'ATProto OAuth (DPoP)', 'app-password': 'App Password', [SELF_HOSTED]: 'Self-hosted ATProto micro-PDS' };
  return {
    configured: Boolean(mode),
    mode,
    modeLabel: labels[mode] || 'Unconfigured',
    handle: oauth.connected ? oauth.handle : mode === SELF_HOSTED ? selfHosted.handle : cfg.handle,
    did: oauth.connected ? oauth.did : mode === SELF_HOSTED ? selfHosted.did : null,
    pds: oauth.connected ? oauth.pdsUrl : mode === SELF_HOSTED ? selfHosted.pdsUrl : cfg.pds || 'auto (resolved from BLUESKY_HANDLE)',
    publisherModeVar: env.BLUESKY_PUBLISHER_MODE || null,
    selfHosted,
    oauth,
    appPassword: {
      configured: cfg.configured,
      handle: cfg.handle,
      pds: cfg.pds || null,
      pdsSource: cfg.pds ? 'BLUESKY_PDS' : 'resolved from handle at publish time',
    },
    domainDid: atproto.domainDid,
    clientId: atproto.clientId,
    redirectUri: atproto.redirectUri,
    cron: cfg.cron,
    maxPerRun: cadence.maxPerRun,
    cadence,
    maxAttempts: cfg.maxAttempts,
    baselineSeeded,
    totalDemos: manifest.pages.length,
    counts,
    groups,
    pendingCount: pending.length,
    pending: pending.slice(0, 50).map(({ page, row }) => {
      const c = composePost(page, env);
      return {
        href: page.href,
        title: page.title,
        added: page.added || '',
        group: page.group || '',
        groupTitle: page.groupTitle || '',
        status: row?.status || 'new',
        attempts: row?.attempts || 0,
        error: row?.error || null,
        preview: { text: c.text, graphemes: c.graphemes, facets: c.facets, embed: c.embed },
      };
    }),
    history: historyRes.results || [],
    demos: manifest.pages.map((p) => ({ href: p.href, title: p.title, status: statusByHref.get(p.href) || 'new' })),
  };
}
