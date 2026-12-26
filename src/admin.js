// Protected /admin/ dashboard and /api/admin/* endpoints.
// Every request is verified via Cloudflare Access JWT (JWKS RS256) or ADMIN_TOKEN.

import { authenticateAdmin } from './access.js';
import {
  ensureMailSchema,
  escHtml,
  htmlRes,
  isoWeekKey,
  jsonRes,
  nextMondayNineUtcMs,
  normalizeEmail,
  recordSubscriberEvent,
} from './db.js';
import {
  buildPreviewDigest,
  computeWeeklyDiff,
  loadManifest,
  mailConfig,
  runWeeklyDigest,
  seedBaseline,
  sendEmailViaBinding,
  sendTestDigest,
} from './digest.js';
import {
  dequeueBlueskyDemos,
  enqueueBlueskyDemos,
  getBlueskyStatus,
  pdsStub,
  runBlueskyPublish,
  seedBlueskyBaseline,
  setBlueskyCadence,
  shuffleBlueskyQueue,
} from './bluesky.js';
import {
  DEFAULT_AVATAR_PATH,
  DEFAULT_BANNER_PATH,
  PROFILE_ALLOWED_MIMES,
  PROFILE_MAX_IMAGE_BYTES,
  recommendedProfile,
} from './pds-do.js';
import { disconnectOAuth, finishOAuthCallback, getAtprotoStatus, getDomainDid, setDomainDid, startOAuthConnect } from './atproto-oauth.js';

function profileBlobUrl(did, blobRef) {
  const cid = blobRef?.ref?.$link;
  if (!did || !cid) return null;
  return `/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`;
}

async function loadSiteAssetImage(env, assetPath) {
  if (!env.ASSETS?.fetch) throw new Error('ASSETS binding is missing');
  const res = await env.ASSETS.fetch(new Request(`https://assets.local${assetPath}`));
  if (!res.ok) throw new Error(`Site asset not found: ${assetPath} (HTTP ${res.status})`);
  const headerMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const mimeType = PROFILE_ALLOWED_MIMES.includes(headerMime) ? headerMime : assetPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length || bytes.length > PROFILE_MAX_IMAGE_BYTES) {
    throw new Error(`BlobTooLarge: ${assetPath} (${bytes.length} bytes)`);
  }
  return { mimeType, bytes };
}

async function bestEffortPdsCrawl(stub, origin) {
  try {
    const ident = await stub.getIdentity(origin);
    if (Number(ident?.connectedSubscribers || 0) > 0) {
      return { requested: false, reason: 'relay-subscribed', connectedSubscribers: ident.connectedSubscribers };
    }
    return { requested: true, ...(await stub.requestCrawl(origin)) };
  } catch (err) {
    return { requested: true, ok: false, error: String(err?.message || err) };
  }
}

function renderAtprotoErrorPage(err) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ATProto connection failed · HTML-in-canvas</title>
<style>
  body{margin:0;background:#f6f4ef;color:#1d1c1a;font:16px/1.55 system-ui,-apple-system,sans-serif}
  main{max-width:600px;margin:64px auto;padding:28px 24px;background:#fff;border:1px solid #ddd8cf;border-radius:14px}
  h1{margin:0 0 8px;font-size:1.4rem}
  pre{white-space:pre-wrap;word-break:break-word;background:#fdecea;color:#b81d13;border-radius:8px;padding:12px;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace}
  a{color:#d2491f;font-weight:600}
</style>
</head>
<body>
<main>
  <h1>Could not connect the ATProto account</h1>
  <pre>${escHtml(err?.message || String(err))}</pre>
  <p>No session was stored. <a href="/admin/#atproto">Back to the admin dashboard</a> to try again.</p>
</main>
</body>
</html>`;
  return htmlRes(html, err?.status && err.status < 500 ? 400 : 502);
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

async function getOverview(env) {
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 86400_000;
  const oneDayAgo = now - 24 * 3600_000;

  const [subCounts, eventRows, runsRows, ideaCounts, manifest] = await Promise.all([
    db
      .prepare(`SELECT status, COUNT(*) AS n FROM subscribers GROUP BY status`)
      .all(),
    db
      .prepare(
        `SELECT strftime('%Y-%m-%d', at / 1000, 'unixepoch') AS day, event, COUNT(*) AS n
         FROM subscriber_events
         WHERE at >= ?
         GROUP BY day, event
         ORDER BY day ASC`,
      )
      .bind(thirtyDaysAgo)
      .all(),
    db
      .prepare(`SELECT * FROM digest_runs ORDER BY started_at DESC LIMIT 20`)
      .all(),
    db
      .prepare(`SELECT status, COUNT(*) AS n FROM ideas GROUP BY status`)
      .all(),
    loadManifest(env),
  ]);

  const diff = await computeWeeklyDiff(db, manifest);

  const countsByStatus = { confirmed: 0, pending: 0, unsubscribed: 0, bounced: 0 };
  for (const r of subCounts.results || []) countsByStatus[r.status] = r.n;

  const ideasByStatus = { new: 0, planned: 0, integrated: 0, archived: 0 };
  for (const r of ideaCounts.results || []) ideasByStatus[r.status] = r.n;

  const recentEventsRes = await db
    .prepare(`SELECT id, email, event, detail, at FROM subscriber_events ORDER BY at DESC LIMIT 30`)
    .all();

  // Build continuous 30-day chart series.
  const dayMap = new Map();
  for (let i = 29; i >= 0; i--) {
    const day = new Date(now - i * 86400_000).toISOString().slice(0, 10);
    dayMap.set(day, { day, confirmed: 0, signup_requested: 0, unsubscribed: 0 });
  }
  for (const r of eventRows.results || []) {
    const slot = dayMap.get(r.day);
    if (slot && r.event in slot) slot[r.event] = r.n;
  }

  let reportSummary = [];
  let reportTotal24h = 0;
  try {
    const repRes = await db
      .prepare(
        `SELECT page, type, COUNT(*) AS n, MAX(at) AS latest
         FROM reports
         WHERE at >= ?
         GROUP BY page, type
         ORDER BY n DESC, latest DESC
         LIMIT 25`,
      )
      .bind(oneDayAgo)
      .all();
    reportSummary = repRes.results || [];
    for (const r of reportSummary) reportTotal24h += Number(r.n || 0);
  } catch {
    reportSummary = [];
  }

  const nextCronMs = nextMondayNineUtcMs(now);
  return {
    now,
    weekKey: isoWeekKey(new Date(now)),
    nextCronAt: nextCronMs,
    nextCronIso: new Date(nextCronMs).toISOString(),
    subscribers: countsByStatus,
    ideas: ideasByStatus,
    diff: {
      isBaseline: diff.isBaseline,
      hasChanges: diff.hasChanges,
      totalDemos: diff.totalDemos,
      newCount: diff.newDemos.length,
      updatedCount: diff.updatedDemos.length,
      elsewhereCount: diff.newElsewhere.length,
      newDemos: diff.newDemos.slice(0, 10).map((d) => ({ href: d.href, title: d.title, added: d.added })),
      updatedDemos: diff.updatedDemos.slice(0, 10).map((d) => ({ href: d.href, title: d.title, added: d.added })),
      newElsewhere: diff.newElsewhere.slice(0, 10).map((e) => ({ id: e.id, title: e.title, url: e.url })),
    },
    dailySeries: [...dayMap.values()],
    recentEvents: recentEventsRes.results || [],
    runs: runsRows.results || [],
    reports24h: { total: reportTotal24h, rows: reportSummary },
  };
}

function renderForbiddenPage(env) {
  const team = env.ACCESS_TEAM || 'aifocus-team';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Admin access required · HTML-in-canvas</title>
<style>
  body{margin:0;background:#f6f4ef;color:#1d1c1a;font:16px/1.55 system-ui,-apple-system,sans-serif}
  main{max-width:520px;margin:64px auto;padding:28px 24px;background:#fff;border:1px solid #ddd8cf;border-radius:14px}
  h1{margin:0 0 8px;font-size:1.5rem}
  p{margin:0 0 12px;color:#4a4742}
  code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em;background:#f6f4ef;padding:2px 6px;border-radius:5px}
  a{color:#d2491f;font-weight:600}
</style>
</head>
<body>
<main>
  <h1>Admin authentication required</h1>
  <p><code>/admin/</code> is protected by Cloudflare Access (<code>${escHtml(team)}.cloudflareaccess.com</code>) and verified inside the Worker.</p>
  <p>Open <a href="https://html-in-canvas.page/admin/">https://html-in-canvas.page/admin/</a> to sign in with Cloudflare Access, or return to <a href="/">the public site</a>.</p>
</main>
</body>
</html>`;
  return htmlRes(html, 403);
}

function renderAdminDashboard(identity, env) {
  const cfg = mailConfig(env);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Admin dashboard · HTML-in-canvas</title>
<style>
  :root{
    --bg:#f6f4ef;--card:#fff;--fg:#1d1c1a;--muted:#6b6760;--line:#ddd8cf;
    --accent:#d2491f;--ok:#1f7a3e;--bad:#b81d13;--warn:#a86200;--dark:#161514;
    --mono:ui-monospace,Menlo,Consolas,monospace;
    --sans:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
  }
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 var(--sans)}
  header.adm-top{background:var(--dark);color:#eeebe5;padding:14px 20px;border-bottom:3px solid var(--accent);display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
  .adm-brand{display:flex;flex-wrap:wrap;gap:10px;align-items:baseline}
  .adm-brand strong{font-size:1.05rem;letter-spacing:-0.01em}
  .adm-id{font:12px/1.4 var(--mono);color:#b7b1a6}
  .adm-nav{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .adm-nav a,.btn{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:8px;border:1px solid #44403a;background:transparent;color:#eeebe5;text-decoration:none;font:600 13px/1 var(--sans);cursor:pointer}
  .adm-nav a:hover{background:#292623}
  .wrap{max-width:1180px;margin:0 auto;padding:20px 16px 64px}
  .kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:18px}
  .kpi{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
  .kpi .lbl{font:700 11px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
  .kpi .val{margin-top:6px;font-size:1.75rem;font-weight:700;letter-spacing:-0.02em}
  .kpi .sub{margin-top:4px;font-size:12.5px;color:var(--muted)}
  .panel{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:18px;min-width:0}
  .panel-head{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px}
  .panel-head h2{margin:0;font-size:1.15rem}
  .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .btn.dark{background:var(--fg);border-color:var(--fg);color:#fff}
  .btn.light{background:#fff;border-color:var(--line);color:var(--fg)}
  .btn.light:hover{background:#f9f7f2}
  .btn.accent{background:var(--accent);border-color:var(--accent);color:#fff}
  .btn.danger{background:#fff;border-color:#e5b3ae;color:var(--bad)}
  .btn:disabled{opacity:.55;cursor:not-allowed}
  input[type=search],input[type=text],input[type=email],input[type=number],textarea,select{
    font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--fg);
  }
  .badge{display:inline-block;padding:2px 8px;border-radius:999px;font:600 11px/1.3 var(--mono);text-transform:uppercase;background:#f1efe9;color:var(--muted)}
  .badge.confirmed,.badge.sent,.badge.integrated{background:#e7f6ec;color:var(--ok)}
  .badge.pending,.badge.planned,.badge.skipped_empty,.badge.signup_requested{background:#fff5df;color:var(--warn)}
  .badge.unsubscribed,.badge.archived{background:#f1efe9;color:var(--muted)}
  .badge.bounced,.badge.failed,.badge.deleted{background:#fdecea;color:var(--bad)}
  .badge.new{background:#ffeae3;color:var(--accent)}
  .badge.posted{background:#e7f6ec;color:var(--ok)}
  .badge.queued{background:#e6f0ff;color:#0a5bd8}
  .badge.posting{background:#fff5df;color:var(--warn)}
  .badge.seeded{background:#f1efe9;color:var(--muted)}
  .badge.bsky{background:#e6f0ff;color:#0a5bd8}
  .tabs{display:flex;flex-wrap:wrap;gap:6px}
  .tab{padding:5px 10px;border:1px solid var(--line);border-radius:999px;background:#fff;color:var(--muted);font:600 12.5px/1.2 var(--sans);cursor:pointer}
  .tab.active{background:var(--fg);border-color:var(--fg);color:#fff}
  table{width:100%;border-collapse:collapse;font-size:13.5px}
  th,td{padding:8px 10px;border-bottom:1px solid #ece8df;text-align:left;vertical-align:top}
  th{font:700 11px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
  .tbl-wrap{overflow-x:auto;max-width:100%}
  .split{display:grid;grid-template-columns:1.05fr 0.95fr;gap:16px}
  .split>*{min-width:0}
  @media (max-width:920px){.split{grid-template-columns:1fr}}
  iframe.preview{width:100%;height:560px;border:1px solid var(--line);border-radius:10px;background:#f6f4ef}
  pre.text-preview{white-space:pre-wrap;font:12.5px/1.5 var(--mono);background:#fbfaf7;border:1px solid var(--line);border-radius:10px;padding:14px;max-height:560px;overflow:auto;margin:0}
  .toast{position:fixed;right:16px;bottom:16px;padding:11px 16px;border-radius:10px;background:var(--dark);color:#fff;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.22);z-index:50;display:none}
  .idea-card{border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:12px;background:#fbfaf7}
  .idea-body{white-space:pre-wrap;background:#fff;border:1px solid #ece8df;border-radius:8px;padding:10px 12px;margin:8px 0;font-size:14px;max-height:220px;overflow:auto}
  .muted{color:var(--muted);font-size:13px}
  svg.chart{width:100%;height:170px;display:block}
  .atp-box{border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:14px;background:#fbfaf7}
  .atp-box h3{margin:0;font-size:.95rem}
  dl.kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:10px 0;font-size:13.5px}
  dl.kv dt{color:var(--muted);font:600 11px/1.9 var(--mono);text-transform:uppercase;letter-spacing:.04em}
  dl.kv dd{margin:0;word-break:break-all}
  .bsky-card{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff;margin:8px 0 12px}
  .bsky-banner{aspect-ratio:3/1;background:#161514;width:100%;overflow:hidden}
  .bsky-banner img{width:100%;height:100%;object-fit:cover;display:block}
  .bsky-card-body{padding:0 16px 14px}
  .bsky-avatar-wrap{width:78px;height:78px;border-radius:50%;border:4px solid #fff;margin-top:-39px;background:#161514;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#eeebe5;font:700 20px/1 var(--mono);position:relative}
  .bsky-avatar-wrap img{width:100%;height:100%;object-fit:cover;display:block}
  .bsky-bio{white-space:pre-wrap;margin:6px 0 0;font-size:13.5px}
</style>
</head>
<body>
<header class="adm-top">
  <div class="adm-brand">
    <strong>HTML-in-canvas · Admin</strong>
    <span class="adm-id">${escHtml(identity.email)} (${escHtml(identity.via)})</span>
  </div>
  <nav class="adm-nav">
    <a href="/">Site</a>
    <a href="/subscribe/">Subscribe page</a>
    <a href="/all/">All demos</a>
    <a href="/admin/fabric">Fabric</a>
    <button type="button" id="btn-refresh">Refresh</button>
  </nav>
</header>

<main class="wrap">
  <section class="kpi-grid" id="kpis">
    <div class="kpi"><div class="lbl">Confirmed</div><div class="val" id="k-confirmed">—</div><div class="sub" id="k-pending">Loading…</div></div>
    <div class="kpi"><div class="lbl">Churn &amp; Bounce</div><div class="val" id="k-unsub">—</div><div class="sub" id="k-bounced">—</div></div>
    <div class="kpi"><div class="lbl">Pending Changes</div><div class="val" id="k-diff">—</div><div class="sub" id="k-diff-sub">—</div></div>
    <div class="kpi"><div class="lbl">Next Cron (UTC)</div><div class="val" id="k-cron" style="font-size:1.25rem">—</div><div class="sub">Mondays 09:00 UTC · max 1/wk</div></div>
    <div class="kpi"><div class="lbl">Open Ideas</div><div class="val" id="k-ideas">—</div><div class="sub" id="k-ideas-sub">${escHtml(cfg.replyToEmail)}</div></div>
    <div class="kpi"><div class="lbl">Errors (24h)</div><div class="val" id="k-errors">—</div><div class="sub"><a href="/api/reports?since=24h" style="color:var(--accent)">Raw /api/reports</a></div></div>
  </section>

  <div class="split">
    <section class="panel">
      <div class="panel-head">
        <h2>30-day signups &amp; unsubscribes</h2>
        <span class="muted">Confirmations (green) vs Unsubscribes (red)</span>
      </div>
      <div id="chart-box"></div>
      <h3 style="margin:16px 0 8px;font-size:.95rem">Recent subscriber activity</h3>
      <div class="tbl-wrap">
        <table>
          <thead><tr><th>When</th><th>Event</th><th>Email</th><th>Detail</th></tr></thead>
          <tbody id="events-body"><tr><td colspan="4" class="muted">Loading…</td></tr></tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2>Weekly digest &amp; visual preview</h2>
        <div class="tabs" id="preview-mode-tabs">
          <button type="button" class="tab active" data-mode="auto">Pending diff</button>
          <button type="button" class="tab" data-mode="sample">Sample issue</button>
          <button type="button" class="tab" data-view="text" id="btn-toggle-view">Show plain text</button>
        </div>
      </div>
      <p class="muted" id="digest-meta" style="margin:0 0 12px"></p>
      <div class="row" style="margin-bottom:12px">
        <button type="button" class="btn light" id="btn-test-send">Send test to ${escHtml(cfg.adminEmail)}</button>
        <button type="button" class="btn accent" id="btn-send-weekly">Run weekly send</button>
        <button type="button" class="btn danger" id="btn-send-force">Force send now</button>
        <button type="button" class="btn light" id="btn-baseline">Snapshot baseline</button>
      </div>
      <iframe class="preview" id="preview-frame" title="Email HTML preview" sandbox="allow-same-origin"></iframe>
      <pre class="text-preview" id="preview-text" hidden></pre>
    </section>
  </div>

  <section class="panel">
    <div class="panel-head">
      <h2>Digest send history</h2>
      <span class="muted">One row per ISO week (at-most-once lock)</span>
    </div>
    <div class="tbl-wrap">
      <table>
        <thead><tr><th>Week</th><th>Kind</th><th>Status</th><th>Sent</th><th>Items</th><th>Delivered / Bounced</th><th>Subject / Note</th></tr></thead>
        <tbody id="runs-body"><tr><td colspan="7" class="muted">Loading…</td></tr></tbody>
      </table>
    </div>
  </section>

  <section class="panel" id="bluesky">
    <div class="panel-head">
      <h2>Bluesky auto-publishing</h2>
      <div class="row" id="bsky-status"><span class="badge">Loading…</span></div>
    </div>
    <p class="muted" id="bsky-meta" style="margin:0 0 12px"></p>
    <div class="atp-box" id="pds">
      <div class="row" style="justify-content:space-between">
        <h3 id="pds-title">Self-hosted ATProto micro-PDS (Active)</h3>
        <div class="row" id="pds-badges"><span class="badge posted">@${escHtml(new URL(cfg.siteOrigin).hostname)}</span> <span class="badge bsky">did:web:${escHtml(new URL(cfg.siteOrigin).hostname)}</span></div>
      </div>
      <p class="muted" style="margin:6px 0 8px">Posts are signed and stored in this site's own repo (a SQLite Durable Object) and streamed to the Bluesky relay over <code>com.atproto.sync.subscribeRepos</code>. Handle <code>@${escHtml(new URL(cfg.siteOrigin).hostname)}</code>, identity <code>did:web:${escHtml(new URL(cfg.siteOrigin).hostname)}</code>; no external account or password is needed.</p>
      <p class="muted" id="pds-warning" style="margin:0 0 8px" hidden></p>
      <div class="row" style="margin:0 0 6px;gap:10px;font-size:13px">
        <a href="/.well-known/atproto-did" target="_blank" rel="noopener"><code>/.well-known/atproto-did</code></a>
        <a href="/.well-known/did.json" target="_blank" rel="noopener"><code>/.well-known/did.json</code></a>
        <a href="/xrpc/com.atproto.repo.describeRepo?repo=did:web:${escHtml(new URL(cfg.siteOrigin).hostname)}" target="_blank" rel="noopener"><code>describeRepo</code></a>
        <a href="/xrpc/com.atproto.sync.listRepos" target="_blank" rel="noopener"><code>listRepos</code></a>
        <a href="https://bsky.app/profile/${escHtml(new URL(cfg.siteOrigin).hostname)}" target="_blank" rel="noopener">bsky.app profile</a>
      </div>
      <dl class="kv" id="pds-details"><dt>Repo</dt><dd class="muted">Loading…</dd></dl>
      <div class="row" style="margin-bottom:10px">
        <button type="button" class="btn dark" id="btn-pds-crawl">Ping Bluesky Relay (<code>requestCrawl</code>)</button>
        <span class="muted" id="pds-crawl-meta"></span>
      </div>
      <h3 style="margin-top:12px">Profile</h3>
      <div class="bsky-card" id="pds-profile-card">
        <div class="bsky-banner"><img id="pds-preview-banner" alt="Profile banner" hidden></div>
        <div class="bsky-card-body">
          <div class="bsky-avatar-wrap"><span id="pds-preview-initials">HC</span><img id="pds-preview-avatar" alt="Profile avatar" hidden></div>
          <div style="margin-top:6px"><strong id="pds-preview-name">HTML-in-canvas</strong> <span class="muted" id="pds-preview-handle">@${escHtml(new URL(cfg.siteOrigin).hostname)}</span></div>
          <p class="bsky-bio" id="pds-preview-bio"></p>
        </div>
      </div>
      <div class="row" style="margin:6px 0 10px">
        <button type="button" class="btn accent" id="btn-pds-apply-defaults">Apply site artwork &amp; bio</button>
        <input type="file" id="pds-avatar-file" accept="image/jpeg,image/png,image/webp" hidden>
        <button type="button" class="btn light" id="btn-pds-avatar-upload">Upload avatar</button>
        <input type="file" id="pds-banner-file" accept="image/jpeg,image/png,image/webp" hidden>
        <button type="button" class="btn light" id="btn-pds-banner-upload">Upload banner</button>
        <button type="button" class="btn danger" id="btn-pds-avatar-clear">Clear avatar</button>
        <button type="button" class="btn danger" id="btn-pds-banner-clear">Clear banner</button>
      </div>
      <div class="row" style="margin:6px 0">
        <input type="text" id="pds-display-name" maxlength="64" placeholder="Display name" autocomplete="off" style="flex:1;min-width:220px">
      </div>
      <div class="row" style="margin:6px 0">
        <textarea id="pds-description" maxlength="256" rows="3" placeholder="Bio / description" style="flex:1;min-width:220px;font:inherit"></textarea>
      </div>
      <div class="row"><button type="button" class="btn dark" id="btn-pds-profile">Save profile text</button></div>
    </div>
    <details class="atp-box" id="atp-advanced">
    <summary><strong>Advanced: publish to an external ATProto account instead</strong></summary>
    <p class="muted" style="margin:8px 0">Connecting an OAuth account (or setting <code>BLUESKY_PUBLISHER_MODE="external"</code> with App Password secrets) switches publishing away from the self-hosted PDS. Publishing a DID below overrides the self-hosted <code>did:web</code> at <code>/.well-known/atproto-did</code>.</p>
    <div id="atproto">
      <div class="row" style="justify-content:space-between">
        <h3>ATProto account</h3>
        <div class="row" id="atp-mode"><span class="badge">Loading…</span></div>
      </div>
      <div id="atp-connected" hidden>
        <dl class="kv" id="atp-details"></dl>
        <div class="row"><button type="button" class="btn danger" id="btn-atp-disconnect">Disconnect</button></div>
      </div>
      <div id="atp-connect" hidden>
        <p class="muted" style="margin:8px 0">Sign in with your own ATProto account (OAuth 2.1 + DPoP, no password stored). Posts go straight to the account's PDS.</p>
        <div class="row">
          <input type="text" id="atp-input" placeholder="e.g. paul.kinlan.me or https://bsky.social" autocomplete="off" spellcheck="false" style="flex:1;min-width:240px">
          <button type="button" class="btn accent" id="btn-atp-connect">Connect via ATProto OAuth</button>
        </div>
      </div>
      <p class="muted" id="atp-fallback" style="margin:10px 0 0"></p>
      <h3 style="margin-top:16px">Domain handle: <code>/.well-known/atproto-did</code></h3>
      <p class="muted" id="atp-did-meta" style="margin:6px 0 8px"></p>
      <div class="row">
        <input type="text" id="atp-did-input" placeholder="did:plc:… or did:web:…" autocomplete="off" spellcheck="false" style="flex:1;min-width:240px">
        <button type="button" class="btn light" id="btn-atp-did-prefill">Use connected DID</button>
        <button type="button" class="btn dark" id="btn-atp-did-save">Publish DID</button>
        <button type="button" class="btn danger" id="btn-atp-did-clear">Clear</button>
      </div>
    </div>
    </details>
    <div class="atp-box" id="bsky-cadence">
      <div class="row" style="justify-content:space-between;margin-bottom:6px">
        <h3>Posting cadence</h3>
        <span class="badge" id="bsky-cadence-badge">Loading…</span>
      </div>
      <p class="muted" id="bsky-cadence-meta" style="margin:0 0 10px"></p>
      <div class="row">
        <label class="row" style="gap:6px;font-size:13px">Posts / slot <input type="number" id="bsky-max-per-run" min="1" max="10" value="1" style="width:72px"></label>
        <label class="row" style="gap:6px;font-size:13px">Min gap (h) <input type="number" id="bsky-min-gap" min="0" max="48" value="6" style="width:72px"></label>
        <label class="row" style="gap:6px;font-size:13px"><input type="checkbox" id="bsky-paused"> Pause auto-posting</label>
        <button type="button" class="btn dark" id="btn-bsky-cadence-save">Save cadence</button>
        <span class="muted">Cron slots 10:15 &amp; 18:15 UTC · 6h gap = 2/day · 20h = 1/day</span>
      </div>
    </div>
    <div class="atp-box" id="bsky-backfill">
      <div class="row" style="justify-content:space-between;margin-bottom:8px">
        <h3>Fill pending queue from existing demos</h3>
        <span class="muted" id="bsky-backfill-meta"></span>
      </div>
      <div class="row">
        <select id="bsky-queue-strategy" aria-label="Queue order">
          <option value="newest">Newest seeded</option>
          <option value="random">Random mix</option>
          <option value="oldest">Oldest seeded</option>
        </select>
        <select id="bsky-queue-group" aria-label="Demo group">
          <option value="">All groups</option>
        </select>
        <button type="button" class="btn light" id="btn-bsky-q-10">Queue +10</button>
        <button type="button" class="btn light" id="btn-bsky-q-25">Queue +25</button>
        <button type="button" class="btn dark" id="btn-bsky-q-all">Queue all seeded</button>
        <button type="button" class="btn light" id="btn-bsky-q-shuffle">Shuffle queue</button>
        <button type="button" class="btn danger" id="btn-bsky-q-clear">Clear queued</button>
      </div>
    </div>
    <div class="row" style="margin-bottom:12px">
      <button type="button" class="btn light" id="btn-bsky-seed">Seed baseline</button>
      <button type="button" class="btn light" id="btn-bsky-dry">Dry-run preview</button>
      <button type="button" class="btn accent" id="btn-bsky-next">Publish next pending</button>
    </div>
    <div class="row" style="margin-bottom:14px">
      <input type="text" id="bsky-href" list="bsky-demos" placeholder="/demo-path/" style="flex:1;min-width:220px">
      <datalist id="bsky-demos"></datalist>
      <button type="button" class="btn light" id="btn-bsky-href-dry">Preview demo</button>
      <button type="button" class="btn light" id="btn-bsky-href-queue">Queue demo</button>
      <button type="button" class="btn dark" id="btn-bsky-href-post">Post demo</button>
    </div>
    <div class="split">
      <div>
        <h3 style="margin:0 0 8px;font-size:.95rem">Pending queue <span class="muted" id="bsky-pending-count"></span></h3>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>Demo</th><th>Added</th><th>Status</th><th></th></tr></thead>
            <tbody id="bsky-pending-body"><tr><td colspan="4" class="muted">Loading…</td></tr></tbody>
          </table>
        </div>
      </div>
      <div>
        <h3 style="margin:0 0 8px;font-size:.95rem">Post preview</h3>
        <pre class="text-preview" id="bsky-preview" style="max-height:420px">Click “Dry-run preview” or a pending row to see the exact post text, facets and link card.</pre>
      </div>
    </div>
    <h3 style="margin:16px 0 8px;font-size:.95rem">Posted history</h3>
    <div class="tbl-wrap">
      <table>
        <thead><tr><th>When</th><th>Demo</th><th>Status</th><th>Attempts</th><th>Bluesky post / error</th></tr></thead>
        <tbody id="bsky-history-body"><tr><td colspan="5" class="muted">Loading…</td></tr></tbody>
      </table>
    </div>
  </section>

  <section class="panel" id="ideas">
    <div class="panel-head">
      <h2>Inbound ideas &amp; demo requests</h2>
      <div class="tabs" id="idea-status-tabs">
        <button type="button" class="tab active" data-istatus="new">New</button>
        <button type="button" class="tab" data-istatus="planned">Planned</button>
        <button type="button" class="tab" data-istatus="integrated">Integrated</button>
        <button type="button" class="tab" data-istatus="archived">Archived</button>
        <button type="button" class="tab" data-istatus="all">All</button>
      </div>
    </div>
    <p class="muted" style="margin:0 0 12px">Emails to <code>${escHtml(cfg.replyToEmail)}</code> or <code>${escHtml(cfg.fromEmail)}</code> and form posts from <code>/subscribe/#ideas</code>.</p>
    <div id="ideas-list"><p class="muted">Loading…</p></div>
  </section>

  <section class="panel">
    <div class="panel-head">
      <h2>Subscribers</h2>
      <div class="row">
        <div class="tabs" id="sub-status-tabs">
          <button type="button" class="tab active" data-sstatus="all">All</button>
          <button type="button" class="tab" data-sstatus="confirmed">Confirmed</button>
          <button type="button" class="tab" data-sstatus="pending">Pending</button>
          <button type="button" class="tab" data-sstatus="unsubscribed">Unsubscribed</button>
          <button type="button" class="tab" data-sstatus="bounced">Bounced</button>
        </div>
        <input type="search" id="sub-search" placeholder="Filter email…">
        <a class="btn light" href="/api/admin/subscribers.csv">Export CSV</a>
      </div>
    </div>
    <div class="tbl-wrap">
      <table>
        <thead><tr><th>Email</th><th>Status</th><th>Created</th><th>Confirmed</th><th>Last digest</th><th>Source</th><th>Actions</th></tr></thead>
        <tbody id="subs-body"><tr><td colspan="7" class="muted">Loading…</td></tr></tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head">
      <h2>Browser crash &amp; error summary (last 24h)</h2>
      <a class="btn light" href="/api/reports?since=24h">Open full JSON</a>
    </div>
    <div class="tbl-wrap">
      <table>
        <thead><tr><th>Page</th><th>Type</th><th>Count</th><th>Latest</th></tr></thead>
        <tbody id="reports-body"><tr><td colspan="4" class="muted">Loading…</td></tr></tbody>
      </table>
    </div>
  </section>
</main>

<div class="toast" id="toast" role="status"></div>

<script type="module">
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmtDate = (ms) => ms ? new Date(ms).toISOString().replace('T',' ').slice(0,16) + 'Z' : '—';

let previewMode = 'auto';
let showPlainText = false;
let lastPreview = null;
let subFilter = 'all';
let subQuery = '';
let ideaFilter = 'new';

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.display = 'none'; }, 3600);
}

async function api(url, opts = {}) {
  const res = await fetch(url, { headers: { 'content-type': 'application/json', ...(opts.headers || {}) }, ...opts });
  const data = await res.json().catch(() => ({ ok: false, error: res.statusText }));
  if (!res.ok || data.ok === false) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

function renderChart(series) {
  const maxVal = Math.max(2, ...series.map((d) => Math.max(d.confirmed || 0, d.unsubscribed || 0, d.signup_requested || 0)));
  const w = 600, h = 150, pad = 22;
  const step = (w - pad * 2) / Math.max(1, series.length);
  const bars = series.map((d, i) => {
    const x = pad + i * step;
    const bw = Math.max(4, step * 0.55);
    const ch = ((d.confirmed || 0) / maxVal) * (h - 24);
    const uh = ((d.unsubscribed || 0) / maxVal) * (h - 24);
    const title = d.day + ': ' + d.confirmed + ' confirmed, ' + d.signup_requested + ' pending, ' + d.unsubscribed + ' unsub';
    return '<g><title>' + esc(title) + '</title>' +
      '<rect x="' + x.toFixed(1) + '" y="' + (h - ch - 14).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + ch.toFixed(1) + '" rx="2" fill="#1f7a3e"/>' +
      (uh > 0 ? '<rect x="' + (x + bw * 0.15).toFixed(1) + '" y="' + (h - uh - 14).toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + uh.toFixed(1) + '" rx="2" fill="#b81d13" opacity="0.85"/>' : '') +
      '</g>';
  }).join('');
  const firstDay = series[0]?.day || '';
  const lastDay = series[series.length - 1]?.day || '';
  $('#chart-box').innerHTML = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '">' +
    '<line x1="' + pad + '" y1="' + (h - 14) + '" x2="' + (w - pad) + '" y2="' + (h - 14) + '" stroke="#ddd8cf"/>' +
    bars +
    '<text x="' + pad + '" y="' + (h - 2) + '" font-size="10" fill="#6b6760" font-family="ui-monospace,monospace">' + esc(firstDay) + '</text>' +
    '<text x="' + (w - pad) + '" y="' + (h - 2) + '" font-size="10" text-anchor="end" fill="#6b6760" font-family="ui-monospace,monospace">' + esc(lastDay) + '</text>' +
    '</svg>';
}

async function loadOverview() {
  const data = await api('/api/admin/overview');
  $('#k-confirmed').textContent = data.subscribers.confirmed || 0;
  $('#k-pending').textContent = (data.subscribers.pending || 0) + ' pending double opt-in';
  $('#k-unsub').textContent = (data.subscribers.unsubscribed || 0) + ' unsub';
  $('#k-bounced').textContent = (data.subscribers.bounced || 0) + ' bounced';
  const chg = (data.diff.newCount || 0) + (data.diff.updatedCount || 0) + (data.diff.elsewhereCount || 0);
  $('#k-diff').textContent = chg;
  $('#k-diff-sub').textContent = data.diff.newCount + ' new, ' + data.diff.updatedCount + ' upd, ' + data.diff.elsewhereCount + ' links';
  $('#k-cron').textContent = data.nextCronIso.slice(0, 16).replace('T', ' ');
  $('#k-ideas').textContent = data.ideas.new || 0;
  $('#k-errors').textContent = data.reports24h.total || 0;

  renderChart(data.dailySeries || []);

  const evRows = data.recentEvents || [];
  $('#events-body').innerHTML = evRows.length
    ? evRows.map((e) => '<tr><td>' + esc(fmtDate(e.at)) + '</td><td><span class="badge ' + esc(e.event) + '">' + esc(e.event) + '</span></td><td>' + esc(e.email) + '</td><td class="muted">' + esc(e.detail) + '</td></tr>').join('')
    : '<tr><td colspan="4" class="muted">No events recorded yet.</td></tr>';

  const runs = data.runs || [];
  $('#runs-body').innerHTML = runs.length
    ? runs.map((r) => '<tr><td><code>' + esc(r.week_key) + '</code></td><td>' + esc(r.kind) + '</td><td><span class="badge ' + esc(r.status) + '">' + esc(r.status) + '</span></td><td>' + esc(fmtDate(r.sent_at || r.started_at)) + '</td><td>' + (r.new_count || 0) + 'n / ' + (r.updated_count || 0) + 'u / ' + (r.elsewhere_count || 0) + 'e</td><td>' + (r.delivered_count || 0) + ' / ' + (r.bounced_count || 0) + '</td><td>' + esc(r.subject || r.error || '') + '</td></tr>').join('')
    : '<tr><td colspan="7" class="muted">No digest runs yet.</td></tr>';

  const repRows = data.reports24h?.rows || [];
  $('#reports-body').innerHTML = repRows.length
    ? repRows.map((r) => '<tr><td><code>' + esc(r.page) + '</code></td><td>' + esc(r.type) + '</td><td><strong>' + r.n + '</strong></td><td>' + esc(fmtDate(r.latest)) + '</td></tr>').join('')
    : '<tr><td colspan="4" class="muted">Zero browser reports in the last 24 hours.</td></tr>';
}

async function loadPreview() {
  const data = await api('/api/admin/digest/preview?mode=' + encodeURIComponent(previewMode));
  lastPreview = data;
  $('#digest-meta').textContent = 'Subject: ' + data.rendered.subject + ' (' + data.mode + '; ' + data.diff.totalDemos + ' total demos indexed)';
  $('#preview-frame').srcdoc = data.rendered.html;
  $('#preview-text').textContent = data.rendered.text;
}

async function loadSubscribers() {
  const qs = new URLSearchParams({ status: subFilter, q: subQuery, limit: '200' });
  const data = await api('/api/admin/subscribers?' + qs.toString());
  const rows = data.subscribers || [];
  $('#subs-body').innerHTML = rows.length
    ? rows.map((s) => '<tr>' +
        '<td><strong>' + esc(s.email) + '</strong>' + (s.bounce_reason ? '<div class="muted">' + esc(s.bounce_reason) + '</div>' : '') + '</td>' +
        '<td><span class="badge ' + esc(s.status) + '">' + esc(s.status) + '</span></td>' +
        '<td>' + esc(fmtDate(s.created_at)) + '</td>' +
        '<td>' + esc(fmtDate(s.confirmed_at)) + '</td>' +
        '<td>' + esc(fmtDate(s.last_sent_at)) + '</td>' +
        '<td class="muted">' + esc(s.source) + '</td>' +
        '<td><div class="row">' +
          (s.status !== 'confirmed' ? '<button type="button" class="btn light" data-sub-act="confirm" data-sid="' + s.id + '">Confirm</button>' : '') +
          (s.status !== 'unsubscribed' ? '<button type="button" class="btn light" data-sub-act="unsubscribe" data-sid="' + s.id + '">Unsub</button>' : '') +
          '<button type="button" class="btn danger" data-sub-act="delete" data-sid="' + s.id + '">Delete</button>' +
        '</div></td></tr>').join('')
    : '<tr><td colspan="7" class="muted">No matching subscribers.</td></tr>';
}

async function loadIdeas() {
  const qs = new URLSearchParams({ status: ideaFilter });
  const data = await api('/api/admin/ideas?' + qs.toString());
  const list = data.ideas || [];
  $('#ideas-list').innerHTML = list.length
    ? list.map((it) => {
        const urls = Array.isArray(it.urls) ? it.urls : [];
        const linksHtml = urls.map((u) => '<div><a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a></div>').join('');
        return '<article class="idea-card" data-idea-id="' + it.id + '">' +
          '<div class="panel-head" style="margin-bottom:6px">' +
            '<div><strong>' + esc(it.subject) + '</strong> <span class="badge ' + esc(it.status) + '">' + esc(it.status) + '</span> <span class="badge">' + esc(it.source) + '</span></div>' +
            '<span class="muted">#' + it.id + ' · ' + esc(fmtDate(it.received_at)) + '</span>' +
          '</div>' +
          '<div class="muted">From: ' + esc(it.from_name ? it.from_name + ' <' + (it.from_email || '') + '>' : (it.from_email || 'Anonymous')) +
            (it.to_email ? ' · To: ' + esc(it.to_email) : '') + (it.replied_at ? ' · Replied ' + esc(fmtDate(it.replied_at)) : '') + '</div>' +
          '<div class="idea-body">' + esc(it.text_body) + '</div>' +
          (linksHtml ? '<div style="margin-bottom:10px;font-size:13px"><strong>Links:</strong>' + linksHtml + '</div>' : '') +
          '<div class="row" style="margin-bottom:8px">' +
            '<label class="muted">Status <select class="idea-status">' +
              ['new','planned','integrated','archived'].map((st) => '<option value="' + st + '"' + (it.status === st ? ' selected' : '') + '>' + st + '</option>').join('') +
            '</select></label>' +
            '<input type="text" class="idea-notes" placeholder="Internal notes…" value="' + esc(it.admin_notes || '') + '" style="flex:1;min-width:200px">' +
            '<button type="button" class="btn light btn-save-idea">Save triage</button>' +
          '</div>' +
          (it.from_email ? '<div class="row">' +
            '<input type="text" class="idea-reply-text" placeholder="Quick email reply as paul@html-in-canvas.page…" style="flex:1;min-width:220px">' +
            '<button type="button" class="btn dark btn-reply-idea">Send reply</button>' +
          '</div>' : '') +
        '</article>';
      }).join('')
    : '<p class="muted">No ideas in this folder.</p>';
}

$('#preview-mode-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.id === 'btn-toggle-view') {
    showPlainText = !showPlainText;
    $('#preview-frame').hidden = showPlainText;
    $('#preview-text').hidden = !showPlainText;
    btn.textContent = showPlainText ? 'Show HTML preview' : 'Show plain text';
    return;
  }
  if (!btn.dataset.mode) return;
  previewMode = btn.dataset.mode;
  for (const b of $('#preview-mode-tabs').querySelectorAll('[data-mode]')) b.classList.toggle('active', b === btn);
  loadPreview().catch((err) => toast(err.message));
});

$('#sub-status-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-sstatus]');
  if (!btn) return;
  subFilter = btn.dataset.sstatus;
  for (const b of $('#sub-status-tabs').querySelectorAll('[data-sstatus]')) b.classList.toggle('active', b === btn);
  loadSubscribers().catch((err) => toast(err.message));
});

let searchTimer;
$('#sub-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    subQuery = $('#sub-search').value.trim();
    loadSubscribers().catch((err) => toast(err.message));
  }, 180);
});

$('#subs-body').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-sub-act]');
  if (!btn) return;
  const act = btn.dataset.subAct;
  const sid = btn.dataset.sid;
  if (act === 'delete' && !confirm('Permanently delete this subscriber row?')) return;
  btn.disabled = true;
  try {
    await api('/api/admin/subscribers/' + sid, { method: 'POST', body: JSON.stringify({ action: act }) });
    toast('Subscriber updated (' + act + ')');
    await Promise.all([loadSubscribers(), loadOverview()]);
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});

$('#idea-status-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-istatus]');
  if (!btn) return;
  ideaFilter = btn.dataset.istatus;
  for (const b of $('#idea-status-tabs').querySelectorAll('[data-istatus]')) b.classList.toggle('active', b === btn);
  loadIdeas().catch((err) => toast(err.message));
});

$('#ideas-list').addEventListener('click', async (e) => {
  const card = e.target.closest('[data-idea-id]');
  if (!card) return;
  const id = card.dataset.ideaId;
  if (e.target.closest('.btn-save-idea')) {
    const status = card.querySelector('.idea-status').value;
    const admin_notes = card.querySelector('.idea-notes').value;
    try {
      await api('/api/admin/ideas/' + id, { method: 'PATCH', body: JSON.stringify({ status, admin_notes }) });
      toast('Saved idea #' + id);
      await Promise.all([loadIdeas(), loadOverview()]);
    } catch (err) {
      toast(err.message);
    }
  } else if (e.target.closest('.btn-reply-idea')) {
    const input = card.querySelector('.idea-reply-text');
    const body = input.value.trim();
    if (!body) return toast('Enter a reply first.');
    try {
      await api('/api/admin/ideas/' + id + '/reply', { method: 'POST', body: JSON.stringify({ body }) });
      input.value = '';
      toast('Reply sent from paul@html-in-canvas.page');
      await loadIdeas();
    } catch (err) {
      toast(err.message);
    }
  }
});

$('#btn-test-send').addEventListener('click', async () => {
  const btn = $('#btn-test-send');
  btn.disabled = true;
  try {
    const res = await api('/api/admin/digest/test', { method: 'POST', body: '{}' });
    toast('Test email sent to ' + res.to + ' (' + res.mode + ')');
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});

$('#btn-send-weekly').addEventListener('click', async () => {
  if (!confirm('Run weekly digest now? (Skips if no changes or already sent this week.)')) return;
  const btn = $('#btn-send-weekly');
  btn.disabled = true;
  try {
    const res = await api('/api/admin/digest/send', { method: 'POST', body: JSON.stringify({ force: false }) });
    toast(res.skipped ? ('Skipped: ' + res.reason) : ('Sent to ' + res.deliveredCount + ' subscriber(s)'));
    await Promise.all([loadOverview(), loadPreview()]);
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});

$('#btn-send-force').addEventListener('click', async () => {
  if (!confirm('Force send a digest issue to ALL confirmed subscribers right now, overriding weekly lock/empty-diff guard?')) return;
  const btn = $('#btn-send-force');
  btn.disabled = true;
  try {
    const res = await api('/api/admin/digest/send', { method: 'POST', body: JSON.stringify({ force: true }) });
    toast(res.skipped ? ('Skipped: ' + res.reason) : ('Sent to ' + res.deliveredCount + ' subscriber(s)'));
    await Promise.all([loadOverview(), loadPreview()]);
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});

$('#btn-baseline').addEventListener('click', async () => {
  if (!confirm('Snapshot all currently published pages and /elsewhere/ items as already seen so only future edits trigger the next digest?')) return;
  try {
    const res = await api('/api/admin/digest/baseline', { method: 'POST', body: '{}' });
    toast('Baseline seeded (' + res.pagesMarked + ' demos, ' + res.elsewhereMarked + ' links)');
    await Promise.all([loadOverview(), loadPreview()]);
  } catch (err) {
    toast(err.message);
  }
});

async function refreshAll() {
  await Promise.all([loadOverview(), loadPreview(), loadSubscribers(), loadIdeas(), loadBluesky()]);
}

let bskyPending = [];
let atpState = null;
let pdsProfileLoaded = false;

function renderPdsProfile(res) {
  const prof = res.profile || {};
  const av = $('#pds-preview-avatar');
  const ini = $('#pds-preview-initials');
  if (res.avatarUrl) {
    av.src = res.avatarUrl;
    av.hidden = false;
    ini.hidden = true;
  } else {
    av.removeAttribute('src');
    av.hidden = true;
    ini.hidden = false;
  }
  const bn = $('#pds-preview-banner');
  if (res.bannerUrl) {
    bn.src = res.bannerUrl;
    bn.hidden = false;
  } else {
    bn.removeAttribute('src');
    bn.hidden = true;
  }
  const elName = $('#pds-display-name');
  const elDesc = $('#pds-description');
  if (document.activeElement !== elName && (!pdsProfileLoaded || res.profile)) elName.value = prof.displayName || '';
  if (document.activeElement !== elDesc && (!pdsProfileLoaded || res.profile)) elDesc.value = prof.description || '';
  $('#pds-preview-name').textContent = prof.displayName || elName.value || 'HTML-in-canvas';
  $('#pds-preview-bio').textContent = prof.description || elDesc.value || '';
}

function renderPds(data) {
  const p = data.selfHosted;
  if (!p) {
    $('#pds-title').textContent = 'Self-hosted ATProto micro-PDS';
    $('#pds-details').innerHTML = '<dt>Repo</dt><dd class="muted">The ATPROTO_PDS Durable Object binding is missing from this deployment.</dd>';
    return;
  }
  if (!p.available) {
    $('#pds-details').innerHTML = '<dt>Repo</dt><dd class="muted">' + esc(p.error || 'unavailable') + '</dd>';
    return;
  }
  $('#pds-title').textContent = 'Self-hosted ATProto micro-PDS (' + (p.active ? 'Active' : 'Standby: an external account is publishing') + ')';
  $('#pds-badges').innerHTML = '<span class="badge ' + (p.active ? 'posted' : 'seeded') + '">@' + esc(p.handle) + '</span> <span class="badge bsky">' + esc(p.did) + '</span>';
  $('#pds-preview-handle').textContent = '@' + (p.handle || '');
  const d = data.domainDid || {};
  const warn = $('#pds-warning');
  warn.hidden = !(d.did && d.did !== p.did);
  if (!warn.hidden) warn.innerHTML = 'Note: <code>/.well-known/atproto-did</code> currently serves the override <code>' + esc(d.did) + '</code>' + (d.source === 'env' ? ' (ATPROTO_DID var)' : '') + ', so <code>@' + esc(p.handle) + '</code> will not verify for the self-hosted repo until it is cleared (Advanced, below).';
  const crawl = p.lastCrawlAt ? fmtDate(p.lastCrawlAt) + ' · ' + esc(p.lastCrawlStatus || '') + (p.lastCrawlError ? ' · ' + esc(p.lastCrawlError) : '') : 'never';
  const rows = [
    ['DID', '<code>' + esc(p.did) + '</code>'],
    ['PDS', esc(p.pdsUrl)],
    ['Signing key', '<code>' + esc(p.publicKeyMultibase) + '</code>'],
    ['Rev', '<code>' + esc(p.rev) + '</code>'],
    ['Commit', '<code>' + esc(p.commitCid) + '</code>'],
    ['Records', esc(p.recordsCount) + ' (' + esc(p.postsCount || 0) + ' posts)'],
    ['Blobs', esc(p.blobsCount)],
    ['Firehose', 'seq ' + esc(p.firehoseSeq || 0) + ' · ' + esc(p.connectedSubscribers) + ' subscriber(s)'],
    ['Last relay crawl', crawl],
  ];
  $('#pds-details').innerHTML = rows.map((r) => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
  if (!pdsProfileLoaded) {
    pdsProfileLoaded = true;
    api('/api/admin/pds').then((res) => renderPdsProfile(res)).catch(() => { pdsProfileLoaded = false; });
  }
}

$('#btn-pds-crawl').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const res = await api('/api/admin/pds/crawl', { method: 'POST', body: '{}' });
    $('#pds-crawl-meta').textContent = (res.ok ? 'Relay accepted: ' : 'Relay said: ') + (res.status || '') + (res.error ? ' · ' + res.error : '');
    toast(res.ok ? 'Asked ' + res.relay + ' to crawl ' + res.hostname : 'requestCrawl failed: ' + (res.error || res.status));
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});
$('#pds-display-name').addEventListener('input', () => {
  $('#pds-preview-name').textContent = $('#pds-display-name').value || 'HTML-in-canvas';
});
$('#pds-description').addEventListener('input', () => {
  $('#pds-preview-bio').textContent = $('#pds-description').value;
});
async function savePdsProfile(body, btn, okMsg) {
  if (btn) btn.disabled = true;
  try {
    const res = await api('/api/admin/pds/profile', { method: 'POST', body: JSON.stringify(body) });
    renderPdsProfile(res);
    toast(okMsg || ('Profile committed (rev ' + res.rev + ')'));
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
$('#btn-pds-profile').addEventListener('click', (e) => savePdsProfile({ displayName: $('#pds-display-name').value, description: $('#pds-description').value }, e.currentTarget));
$('#btn-pds-apply-defaults').addEventListener('click', (e) => {
  if (!confirm('Commit the site avatar, 3:1 banner artwork and curated bio to the self-hosted repo (and ping the Bluesky relay)?')) return;
  savePdsProfile({ applyDefaults: true }, e.currentTarget, 'Applied site artwork & bio');
});
$('#btn-pds-avatar-clear').addEventListener('click', (e) => savePdsProfile({ clearAvatar: true }, e.currentTarget, 'Cleared avatar'));
$('#btn-pds-banner-clear').addEventListener('click', (e) => savePdsProfile({ clearBanner: true }, e.currentTarget, 'Cleared banner'));
async function prepareProfileImage(file, slot) {
  const isAvatar = slot === 'avatar';
  const targetW = isAvatar ? 1000 : 1500;
  const targetH = isAvatar ? 1000 : 500;
  const bmp = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#161514';
    ctx.fillRect(0, 0, targetW, targetH);
    const srcRatio = bmp.width / bmp.height;
    const dstRatio = targetW / targetH;
    let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
    if (srcRatio > dstRatio) {
      sw = Math.round(bmp.height * dstRatio);
      sx = Math.round((bmp.width - sw) / 2);
    } else if (srcRatio < dstRatio) {
      sh = Math.round(bmp.width / dstRatio);
      sy = Math.round((bmp.height - sh) / 2);
    }
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, targetW, targetH);
    for (const q of [0.9, 0.82, 0.72]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
      if (blob && blob.size <= 950000) return blob;
    }
    throw new Error('Could not fit image under 1 MB');
  } finally {
    if (bmp.close) bmp.close();
  }
}
function bindImageUpload(btnSel, fileSel, slot) {
  const btn = $(btnSel);
  const input = $(fileSel);
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    btn.disabled = true;
    try {
      const blob = await prepareProfileImage(file, slot);
      const res = await fetch('/api/admin/pds/profile/image?slot=' + encodeURIComponent(slot), {
        method: 'POST',
        headers: { 'content-type': 'image/jpeg' },
        body: blob,
      });
      const data = await res.json().catch(() => ({ ok: false, error: res.statusText }));
      if (!res.ok || data.ok === false) throw new Error(data.error || ('HTTP ' + res.status));
      renderPdsProfile(data);
      toast('Updated ' + slot + ' (' + Math.round(blob.size / 1024) + ' KB)');
      await loadBluesky();
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
}
bindImageUpload('#btn-pds-avatar-upload', '#pds-avatar-file', 'avatar');
bindImageUpload('#btn-pds-banner-upload', '#pds-banner-file', 'banner');

function renderAtproto(data) {
  atpState = data;
  const o = data.oauth || {};
  const modeCls = data.mode === 'oauth' ? 'posted' : data.mode === 'app-password' ? 'bsky' : 'seeded';
  if (data.mode === 'oauth' || data.mode === 'app-password' || location.hash === '#atproto') $('#atp-advanced').open = true;
  $('#atp-mode').innerHTML = '<span class="badge ' + modeCls + '">' + esc(data.mode === 'oauth' || data.mode === 'app-password' ? data.modeLabel : 'Not in use') + '</span>' + (o.connected ? ' <span class="badge bsky">@' + esc(o.handle) + '</span>' : '');
  $('#atp-connected').hidden = !o.connected;
  $('#atp-connect').hidden = Boolean(o.connected);
  if (o.connected) {
    const exp = o.expiresAt ? fmtDate(o.expiresAt) + (o.expiresAt < Date.now() ? ' (expired; refreshed automatically on next publish)' : '') : '—';
    const rows = [
      ['Handle', '<a href="https://bsky.app/profile/' + esc(o.handle) + '" target="_blank" rel="noopener">@' + esc(o.handle) + '</a>'],
      ['DID', '<code>' + esc(o.did) + '</code>'],
      ['PDS', esc(o.pdsUrl)],
      ['Auth server', esc(o.issuer)],
      ['Scope', '<code>' + esc(o.scope) + '</code>'],
      ['Token expiry', esc(exp)],
    ];
    $('#atp-details').innerHTML = rows.map((r) => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
  }
  const ap = data.appPassword || {};
  $('#atp-fallback').innerHTML = ap.configured
    ? 'App Password fallback: <code>@' + esc(ap.handle) + '</code> · PDS ' + esc(ap.pds || 'resolved from the handle') + (o.connected ? ' (unused while OAuth is connected)' : '')
    : 'App Password fallback: not set (<code>BLUESKY_HANDLE</code> / <code>BLUESKY_APP_PASSWORD</code> secrets). OAuth is preferred.';
  const d = data.domainDid || {};
  $('#atp-did-meta').innerHTML = (d.did
      ? 'Serving <code>' + esc(d.did) + '</code>' + (d.source === 'env' ? ' from the <code>ATPROTO_DID</code> var (overrides the value saved here)' : '')
      : 'Nothing published yet (404)') +
    ' at <a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(d.url) + '</a>. ' +
    'To use <code>@' + esc(d.handle) + '</code> as your handle: publish your DID here, then in Bluesky go to Settings → Account → Handle → I have my own domain → No DNS panel.';
  const didInput = $('#atp-did-input');
  if (document.activeElement !== didInput && !didInput.value && d.source === 'd1') didInput.value = d.did;
  $('#btn-atp-did-prefill').disabled = !o.connected;
}

$('#btn-atp-connect').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const input = $('#atp-input').value.trim();
  if (!input) return toast('Enter a handle (paul.kinlan.me) or a PDS URL (https://bsky.social)');
  btn.disabled = true;
  try {
    const res = await api('/api/admin/atproto/connect', { method: 'POST', body: JSON.stringify({ input }) });
    toast('Redirecting to ' + new URL(res.authorizeUrl).host + '…');
    location.assign(res.authorizeUrl);
  } catch (err) {
    toast(err.message);
    btn.disabled = false;
  }
});
$('#atp-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('#btn-atp-connect').click();
});
$('#btn-atp-disconnect').addEventListener('click', async () => {
  if (!confirm('Disconnect the ATProto OAuth session? Publishing falls back to the App Password if one is set.')) return;
  try {
    await api('/api/admin/atproto/disconnect', { method: 'POST', body: '{}' });
    toast('ATProto account disconnected');
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  }
});
$('#btn-atp-did-prefill').addEventListener('click', () => {
  const o = (atpState && atpState.oauth) || {};
  if (o.did) $('#atp-did-input').value = o.did;
});
$('#btn-atp-did-save').addEventListener('click', async () => {
  const did = $('#atp-did-input').value.trim();
  if (!did) return toast('Enter a DID or click “Use connected DID”');
  try {
    const res = await api('/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did }) });
    toast('Publishing ' + res.did + ' at /.well-known/atproto-did');
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  }
});
$('#btn-atp-did-clear').addEventListener('click', async () => {
  if (!confirm('Stop serving a DID at /.well-known/atproto-did? A handle on this domain will stop verifying.')) return;
  try {
    await api('/api/admin/atproto/did', { method: 'POST', body: JSON.stringify({ did: '' }) });
    $('#atp-did-input').value = '';
    toast('Cleared /.well-known/atproto-did');
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  }
});

function showBskyPreview(data) {
  const previews = data.previews || (data.preview ? [data.preview] : []);
  if (!previews.length) {
    $('#bsky-preview').textContent = data.action === 'would_seed_baseline'
      ? 'Ledger is empty: the first run will seed ' + data.seedCount + ' existing demos as baseline and post nothing.'
      : 'Nothing pending to preview.';
    return;
  }
  $('#bsky-preview').textContent = previews.map((p) => {
    const ext = (p.embed && p.embed.external) || {};
    const thumb = ext.thumb ? (ext.thumb.path ? ext.thumb.path + ' (' + ext.thumb.size + ' bytes)' : 'yes') : 'none';
    const facets = (p.facets || []).map((f) => '  [' + f.index.byteStart + ',' + f.index.byteEnd + ') ' + f.features.map((x) => x.$type.split('#')[1] + ':' + (x.uri || x.tag)).join(' ')).join(String.fromCharCode(10));
    return [
      '— ' + (p.href || '') + ' · ' + p.graphemes + '/300 graphemes' + (p.bytes ? ' · ' + p.bytes + ' bytes' : ''),
      '',
      p.text,
      '',
      'Facets (UTF-8 byte ranges):',
      facets,
      'Link card: ' + (ext.title || '') + ' — ' + (ext.uri || ''),
      'Card description: ' + (ext.description || ''),
      'Thumbnail: ' + thumb,
    ].join(String.fromCharCode(10));
  }).join(String.fromCharCode(10, 10));
}

async function loadBluesky() {
  const data = await api('/api/admin/bluesky');
  bskyPending = data.pending || [];
  const modeCls = data.mode === 'oauth' || data.mode === 'self-hosted-pds' ? 'posted' : data.mode === 'app-password' ? 'bsky' : 'failed';
  renderPds(data);
  $('#bsky-status').innerHTML = '<span class="badge ' + modeCls + '">' + esc(data.modeLabel || 'Unconfigured') + '</span>' +
    (data.configured
      ? ' <span class="badge bsky">@' + esc(data.handle) + '</span>'
      : ' <span class="muted">Connect via ATProto OAuth below, or set <code>npx wrangler secret put BLUESKY_HANDLE</code> + <code>npx wrangler secret put BLUESKY_APP_PASSWORD</code></span>');
  renderAtproto(data);
  const c = data.counts || {};
  const cad = data.cadence || {};
  $('#bsky-meta').textContent = 'Cron ' + data.cron + ' UTC · max ' + (cad.maxPerRun || data.maxPerRun) + '/slot · ' + (c.posted || 0) + ' posted, ' + (c.queued || 0) + ' queued, ' + (c.seeded || 0) + ' baseline, ' + (c.failed || 0) + ' failed, ' + (c.posting || 0) + ' in flight · ' + data.totalDemos + ' demos indexed' + (data.baselineSeeded ? '' : ' · baseline not seeded yet (first cron run seeds it and posts nothing)') + ' · PDS ' + data.pds;
  const cadBadge = $('#bsky-cadence-badge');
  cadBadge.className = 'badge ' + (cad.paused ? 'failed' : 'posted');
  cadBadge.textContent = cad.paused ? 'Paused' : ('~' + (cad.postsPerDay || 0) + '/day · ' + (cad.maxPerRun || 1) + '/slot');
  $('#bsky-cadence-meta').textContent = 'Slots ' + ((cad.slotsUtc || ['10:15', '18:15']).join(' & ')) + ' UTC · min gap ' + (cad.minGapHours ?? 6) + 'h' + (cad.lastPostedAt ? ' · last posted ' + fmtDate(cad.lastPostedAt) : '') + (cad.nextSlotAt ? ' · next auto-post ' + fmtDate(cad.nextSlotAt) : (cad.paused ? ' · auto-posting paused' : '')) + (cad.runwayDays ? ' · ~' + cad.runwayDays + ' day(s) runway' : '');
  const elMax = $('#bsky-max-per-run');
  if (document.activeElement !== elMax) elMax.value = String(cad.maxPerRun || 1);
  const elGap = $('#bsky-min-gap');
  if (document.activeElement !== elGap) elGap.value = String(cad.minGapHours ?? 6);
  const elPaused = $('#bsky-paused');
  if (document.activeElement !== elPaused) elPaused.checked = Boolean(cad.paused);
  $('#bsky-backfill-meta').textContent = (c.seeded || 0) + ' seeded demo(s) available · ' + (c.queued || 0) + ' queued';
  const grpSel = $('#bsky-queue-group');
  const prevGrp = grpSel.value;
  grpSel.innerHTML = '<option value="">All groups (' + (c.seeded || 0) + ' seeded)</option>' + (data.groups || []).map((g) => '<option value="' + esc(g.id) + '">' + esc(g.title) + ' (' + g.seeded + ' seeded / ' + g.total + ')</option>').join('');
  if ([...grpSel.options].some((o) => o.value === prevGrp)) grpSel.value = prevGrp;
  $('#bsky-demos').innerHTML = (data.demos || []).map((d) => '<option value="' + esc(d.href) + '">' + esc(d.title + ' (' + d.status + ')') + '</option>').join('');
  $('#bsky-pending-count').textContent = (data.pendingCount || 0) > bskyPending.length ? '(showing ' + bskyPending.length + ' of ' + data.pendingCount + ')' : '(' + (data.pendingCount || 0) + ')';
  $('#bsky-pending-body').innerHTML = bskyPending.length
    ? bskyPending.map((p, i) => '<tr>' +
        '<td><a href="#bluesky" data-bsky-preview="' + i + '"><strong>' + esc(p.title) + '</strong></a><div class="muted"><code>' + esc(p.href) + '</code>' + (p.error ? ' · ' + esc(p.error) : '') + '</div></td>' +
        '<td>' + esc(p.added || '—') + '</td>' +
        '<td><span class="badge ' + esc(p.status) + '">' + esc(p.status) + '</span>' + (p.attempts ? ' <span class="muted">×' + p.attempts + '</span>' : '') + '</td>' +
        '<td style="white-space:nowrap">' + (p.status === 'queued' ? '<button type="button" class="btn light" data-bsky-dequeue="' + esc(p.href) + '" style="margin-right:6px">Remove</button>' : '') + '<button type="button" class="btn dark" data-bsky-post="' + esc(p.href) + '"' + (data.configured ? '' : ' disabled') + '>Post now</button></td>' +
      '</tr>').join('')
    : '<tr><td colspan="4" class="muted">' + (data.baselineSeeded ? 'No pending demos. Queue existing demos above or wait for new demos on deploy.' : 'Baseline not seeded yet.') + '</td></tr>';
  const hist = data.history || [];
  $('#bsky-history-body').innerHTML = hist.length
    ? hist.map((h) => '<tr>' +
        '<td>' + esc(fmtDate(h.posted_at || h.updated_at)) + '</td>' +
        '<td><strong>' + esc(h.title) + '</strong><div class="muted"><code>' + esc(h.href) + '</code></div></td>' +
        '<td><span class="badge ' + esc(h.status) + '">' + esc(h.status) + '</span></td>' +
        '<td>' + (h.attempts || 0) + '</td>' +
        '<td>' + (h.web_url ? '<a href="' + esc(h.web_url) + '" target="_blank" rel="noopener">' + esc(h.web_url.replace('https://', '')) + '</a>' : '<span class="muted">' + esc(h.error || '—') + '</span>') + '</td>' +
      '</tr>').join('')
    : '<tr><td colspan="5" class="muted">Nothing posted yet.</td></tr>';
}

async function bskyPublish(body, btn) {
  if (btn) btn.disabled = true;
  try {
    let res;
    try {
      res = await api('/api/admin/bluesky/publish', { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
      if (body.href && !body.dryRun && /force: true/.test(err.message) && confirm(err.message.replace('; pass force: true to post again', '') + '. Post it again anyway?')) {
        res = await api('/api/admin/bluesky/publish', { method: 'POST', body: JSON.stringify({ ...body, force: true }) });
      } else {
        throw err;
      }
    }
    if (res.dryRun) {
      showBskyPreview(res);
      toast('Dry run: ' + (res.previews || []).length + ' preview(s), nothing posted');
    } else if (res.skipped) {
      toast('Skipped: ' + res.skipped);
    } else if (res.action === 'seeded_baseline') {
      toast('Seeded baseline (' + res.seededCount + ' demos); nothing posted');
    } else {
      const posted = res.posted || [];
      toast(posted.length ? ('Posted ' + posted.length + ' to Bluesky') : (res.action === 'nothing_pending' ? 'Nothing pending' : 'Nothing posted'));
      if (posted[0]) $('#bsky-preview').textContent = posted.map((p) => p.href + ' → ' + p.webUrl).join(String.fromCharCode(10));
    }
    await loadBluesky();
  } catch (err) {
    toast(err.message);
    await loadBluesky().catch(() => {});
  } finally {
    if (btn) btn.disabled = false;
  }
}

$('#btn-bsky-seed').addEventListener('click', async () => {
  if (!confirm('Mark every current demo that has no Bluesky record as baseline (never auto-posted)?')) return;
  try {
    const res = await api('/api/admin/bluesky/seed', { method: 'POST', body: '{}' });
    toast('Baseline seeded: ' + res.seededCount + ' of ' + res.totalDemos + ' demos');
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  }
});
$('#btn-bsky-dry').addEventListener('click', (e) => bskyPublish({ dryRun: true, limit: 3 }, e.currentTarget));
$('#btn-bsky-next').addEventListener('click', (e) => {
  if (!confirm('Publish the next pending demo to Bluesky now?')) return;
  bskyPublish({ limit: 1 }, e.currentTarget);
});
$('#btn-bsky-href-dry').addEventListener('click', (e) => {
  const href = $('#bsky-href').value.trim();
  if (!href) return toast('Enter a demo path like /topo-card/');
  bskyPublish({ href, dryRun: true }, e.currentTarget);
});
async function bskyQueueAction(body, btn) {
  if (btn) btn.disabled = true;
  try {
    const res = await api('/api/admin/bluesky/queue', { method: 'POST', body: JSON.stringify(body) });
    if (body.action === 'clear') toast('Returned ' + (res.dequeuedCount || 0) + ' demo(s) to baseline');
    else if (body.action === 'dequeue') toast('Removed ' + (res.href || 'demo') + ' from queue');
    else if (body.action === 'shuffle') toast('Shuffled ' + (res.shuffledCount || 0) + ' queued demo(s)');
    else if (res.alreadyQueued) toast('Already in the pending queue');
    else toast('Queued ' + (res.queuedCount || 0) + ' demo(s) (' + (res.remainingSeeded ?? '?') + ' seeded left)');
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
$('#btn-bsky-cadence-save').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const res = await api('/api/admin/bluesky/cadence', {
      method: 'POST',
      body: JSON.stringify({
        paused: $('#bsky-paused').checked,
        maxPerRun: Number($('#bsky-max-per-run').value),
        minGapHours: Number($('#bsky-min-gap').value),
      }),
    });
    const cad = res.cadence || {};
    toast(cad.paused ? 'Auto-posting paused' : ('Cadence saved (~' + (cad.postsPerDay || 0) + '/day)'));
    await loadBluesky();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});
$('#btn-bsky-q-10').addEventListener('click', (e) => bskyQueueAction({ action: 'enqueue', count: 10, strategy: $('#bsky-queue-strategy').value, group: $('#bsky-queue-group').value }, e.currentTarget));
$('#btn-bsky-q-25').addEventListener('click', (e) => bskyQueueAction({ action: 'enqueue', count: 25, strategy: $('#bsky-queue-strategy').value, group: $('#bsky-queue-group').value }, e.currentTarget));
$('#btn-bsky-q-all').addEventListener('click', (e) => {
  if (!confirm('Queue every remaining seeded demo (in the selected group) for gradual cadence posting?')) return;
  bskyQueueAction({ action: 'enqueue', count: 'all', strategy: $('#bsky-queue-strategy').value, group: $('#bsky-queue-group').value }, e.currentTarget);
});
$('#btn-bsky-q-shuffle').addEventListener('click', (e) => bskyQueueAction({ action: 'shuffle' }, e.currentTarget));
$('#btn-bsky-q-clear').addEventListener('click', (e) => {
  if (!confirm('Return all queued demos back to baseline (seeded)? Already posted demos are untouched.')) return;
  bskyQueueAction({ action: 'clear' }, e.currentTarget);
});
$('#btn-bsky-href-queue').addEventListener('click', (e) => {
  const href = $('#bsky-href').value.trim();
  if (!href) return toast('Enter a demo path like /topo-card/');
  bskyQueueAction({ action: 'enqueue', href }, e.currentTarget);
});
$('#btn-bsky-href-post').addEventListener('click', (e) => {
  const href = $('#bsky-href').value.trim();
  if (!href) return toast('Enter a demo path like /topo-card/');
  if (!confirm('Post ' + href + ' to Bluesky now?')) return;
  bskyPublish({ href }, e.currentTarget);
});
$('#bsky-pending-body').addEventListener('click', (e) => {
  const prev = e.target.closest('[data-bsky-preview]');
  if (prev) {
    e.preventDefault();
    const p = bskyPending[Number(prev.dataset.bskyPreview)];
    if (p) showBskyPreview({ previews: [{ href: p.href, ...p.preview }] });
    return;
  }
  const deq = e.target.closest('[data-bsky-dequeue]');
  if (deq) {
    bskyQueueAction({ action: 'dequeue', href: deq.dataset.bskyDequeue }, deq);
    return;
  }
  const btn = e.target.closest('[data-bsky-post]');
  if (!btn) return;
  if (!confirm('Post ' + btn.dataset.bskyPost + ' to Bluesky now?')) return;
  bskyPublish({ href: btn.dataset.bskyPost }, btn);
});

$('#btn-refresh').addEventListener('click', () => refreshAll().then(() => toast('Refreshed')).catch((e) => toast(e.message)));
refreshAll().catch((e) => toast(e.message));
</script>
</body>
</html>`;
  return htmlRes(html, 200, {
    'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' https: data:; frame-src 'self'",
  });
}

export async function handleAdmin(request, env, ctx, url) {
  const identity = await authenticateAdmin(request, env);
  const path = url.pathname;

  if (!identity) {
    if (path.startsWith('/api/admin')) {
      return jsonRes(
        { ok: false, error: 'Authentication required (Cloudflare Access or ADMIN_TOKEN).' },
        401,
        { 'www-authenticate': 'Bearer realm="html-in-canvas-admin"' },
      );
    }
    return renderForbiddenPage(env);
  }

  const db = env.REPORTS;
  const cfg = mailConfig(env);

  if (path === '/admin' && request.method === 'GET') {
    return Response.redirect(new URL('/admin/', url.origin).toString(), 302);
  }
  if ((path === '/admin/' || path === '/admin/index.html') && request.method === 'GET') {
    return renderAdminDashboard(identity, env);
  }

  if (path === '/api/admin/overview' && request.method === 'GET') {
    return jsonRes({ ok: true, admin: identity, ...(await getOverview(env)) });
  }

  if (path === '/api/admin/subscribers' && request.method === 'GET') {
    await ensureMailSchema(db);
    const status = url.searchParams.get('status') || 'all';
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit') || 100), 500));
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

    const where = [];
    const args = [];
    if (status && status !== 'all') {
      where.push('status = ?');
      args.push(status);
    }
    if (q) {
      where.push('email LIKE ?');
      args.push(`%${q}%`);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await db
      .prepare(`SELECT * FROM subscribers ${sqlWhere} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...args, limit, offset)
      .all();
    return jsonRes({ ok: true, subscribers: rows.results || [] });
  }

  if (path === '/api/admin/subscribers.csv' && request.method === 'GET') {
    await ensureMailSchema(db);
    const rows = await db
      .prepare('SELECT id, email, status, created_at, confirmed_at, unsubscribed_at, last_sent_at, source, bounce_reason FROM subscribers ORDER BY id ASC')
      .all();
    const header = ['id', 'email', 'status', 'created_at', 'confirmed_at', 'unsubscribed_at', 'last_sent_at', 'source', 'bounce_reason'];
    const lines = [header.join(',')];
    for (const r of rows.results || []) {
      lines.push(
        [
          csvCell(r.id),
          csvCell(r.email),
          csvCell(r.status),
          csvCell(r.created_at ? new Date(r.created_at).toISOString() : ''),
          csvCell(r.confirmed_at ? new Date(r.confirmed_at).toISOString() : ''),
          csvCell(r.unsubscribed_at ? new Date(r.unsubscribed_at).toISOString() : ''),
          csvCell(r.last_sent_at ? new Date(r.last_sent_at).toISOString() : ''),
          csvCell(r.source || ''),
          csvCell(r.bounce_reason || ''),
        ].join(','),
      );
    }
    return new Response(lines.join('\n'), {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="html-in-canvas-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
        'cache-control': 'no-store',
      },
    });
  }

  const subMatch = path.match(/^\/api\/admin\/subscribers\/(\d+)$/);
  if (subMatch && request.method === 'POST') {
    await ensureMailSchema(db);
    const id = Number(subMatch[1]);
    const body = await request.json().catch(() => ({}));
    const row = await db.prepare('SELECT id, email, status FROM subscribers WHERE id = ?').bind(id).first();
    if (!row) return jsonRes({ ok: false, error: 'Subscriber not found' }, 404);
    const now = Date.now();
    if (body.action === 'unsubscribe') {
      await db.prepare(`UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ?`).bind(now, id).run();
      await recordSubscriberEvent(db, id, row.email, 'unsubscribed', `admin:${identity.email}`);
    } else if (body.action === 'confirm') {
      await db
        .prepare(`UPDATE subscribers SET status = 'confirmed', confirmed_at = COALESCE(confirmed_at, ?), unsubscribed_at = NULL, bounce_reason = NULL WHERE id = ?`)
        .bind(now, id)
        .run();
      await recordSubscriberEvent(db, id, row.email, 'confirmed', `admin:${identity.email}`);
    } else if (body.action === 'delete') {
      await db.prepare('DELETE FROM subscribers WHERE id = ?').bind(id).run();
      await recordSubscriberEvent(db, null, row.email, 'deleted', `admin:${identity.email}`);
    } else {
      return jsonRes({ ok: false, error: 'Unknown action' }, 400);
    }
    return jsonRes({ ok: true, id, action: body.action });
  }

  if (path === '/api/admin/digest/preview' && request.method === 'GET') {
    const mode = url.searchParams.get('mode') === 'sample' ? 'sample' : 'auto';
    return jsonRes({ ok: true, ...(await buildPreviewDigest(env, mode)) });
  }

  if (path === '/api/admin/digest/test' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const to = normalizeEmail(body.to || identity.email || cfg.adminEmail);
    if (!to) return jsonRes({ ok: false, error: 'Invalid recipient email' }, 400);
    try {
      const res = await sendTestDigest(env, to);
      return jsonRes(res);
    } catch (err) {
      return jsonRes({ ok: false, error: err?.message || 'Test send failed' }, 502);
    }
  }

  if (path === '/api/admin/digest/send' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const result = await runWeeklyDigest(env, {
      kind: 'manual',
      force: Boolean(body.force),
      dryRun: Boolean(body.dryRun),
    });
    return jsonRes(result);
  }

  if (path === '/api/admin/digest/baseline' && request.method === 'POST') {
    const manifest = await loadManifest(env);
    const res = await seedBaseline(db, manifest);
    return jsonRes({ ok: true, ...res });
  }

  if (path === '/api/admin/bluesky' && request.method === 'GET') {
    return jsonRes({ ok: true, ...(await getBlueskyStatus(env)) });
  }

  if (path === '/api/admin/bluesky/seed' && request.method === 'POST') {
    return jsonRes(await seedBlueskyBaseline(env));
  }

  if (path === '/api/admin/bluesky/queue' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'enqueue');
    if (action === 'enqueue') {
      const res = await enqueueBlueskyDemos(env, {
        href: typeof body.href === 'string' ? body.href : '',
        count: body.count,
        strategy: body.strategy,
        group: typeof body.group === 'string' ? body.group : '',
      });
      return jsonRes(res, res.status || (res.ok ? 200 : 400));
    }
    if (action === 'dequeue') {
      const res = await dequeueBlueskyDemos(env, { href: typeof body.href === 'string' ? body.href : '' });
      return jsonRes(res, res.status || 200);
    }
    if (action === 'clear') {
      return jsonRes(await dequeueBlueskyDemos(env, { all: true }));
    }
    if (action === 'shuffle') {
      return jsonRes(await shuffleBlueskyQueue(env));
    }
    return jsonRes({ ok: false, error: `Unknown queue action: ${action}` }, 400);
  }

  if (path === '/api/admin/bluesky/cadence' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const patch = {};
    if (body.paused !== undefined) patch.paused = body.paused;
    if (body.maxPerRun !== undefined) patch.maxPerRun = body.maxPerRun;
    if (body.minGapHours !== undefined) patch.minGapHours = body.minGapHours;
    if (!Object.keys(patch).length) return jsonRes({ ok: false, error: 'Send paused, maxPerRun, or minGapHours' }, 400);
    try {
      return jsonRes({ ok: true, cadence: await setBlueskyCadence(env, patch) });
    } catch (err) {
      return jsonRes({ ok: false, error: err?.message || 'Invalid cadence' }, err?.status || 400);
    }
  }

  // Self-hosted micro-PDS (src/pds-do.js) over Durable Object RPC.
  if (path === '/api/admin/pds' || path.startsWith('/api/admin/pds/')) {
    const stub = pdsStub(env);
    if (!stub) return jsonRes({ ok: false, error: 'ATPROTO_PDS Durable Object binding is missing' }, 503);
    const origin = cfg.siteOrigin;
    try {
      if (path === '/api/admin/pds' && request.method === 'GET') {
        const [identity, profile] = await Promise.all([stub.getIdentity(origin), stub.getProfile(origin)]);
        return jsonRes({
          ok: true,
          identity,
          profile,
          avatarUrl: profileBlobUrl(identity.did, profile?.avatar),
          bannerUrl: profileBlobUrl(identity.did, profile?.banner),
          defaults: { ...recommendedProfile(identity.handle), avatarPath: DEFAULT_AVATAR_PATH, bannerPath: DEFAULT_BANNER_PATH },
        });
      }
      if (path === '/api/admin/pds/crawl' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const relay = typeof body.relay === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(body.relay) ? body.relay : undefined;
        return jsonRes(await stub.requestCrawl(origin, relay));
      }
      if (path === '/api/admin/pds/profile' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const patch = {};
        if (body.applyDefaults) {
          const rec = recommendedProfile(new URL(origin).hostname);
          patch.displayName = typeof body.displayName === 'string' ? body.displayName : rec.displayName;
          patch.description = typeof body.description === 'string' ? body.description : rec.description;
          const [avatar, banner] = await Promise.all([
            loadSiteAssetImage(env, DEFAULT_AVATAR_PATH),
            loadSiteAssetImage(env, DEFAULT_BANNER_PATH),
          ]);
          patch.avatar = avatar;
          patch.banner = banner;
        } else {
          if (typeof body.displayName === 'string') patch.displayName = body.displayName;
          if (typeof body.description === 'string') patch.description = body.description;
          if (body.clearAvatar) patch.avatar = null;
          else if (body.useDefaultAvatar) patch.avatar = await loadSiteAssetImage(env, DEFAULT_AVATAR_PATH);
          if (body.clearBanner) patch.banner = null;
          else if (body.useDefaultBanner) patch.banner = await loadSiteAssetImage(env, DEFAULT_BANNER_PATH);
        }
        if (!Object.keys(patch).length) {
          return jsonRes({ ok: false, error: 'Send displayName, description, image flags, or applyDefaults: true' }, 400);
        }
        const res = await stub.updateProfile(origin, patch);
        const crawl = body.requestCrawl === false ? null : await bestEffortPdsCrawl(stub, origin);
        return jsonRes({
          ok: true,
          ...res,
          avatarUrl: profileBlobUrl(res.did, res.profile?.avatar),
          bannerUrl: profileBlobUrl(res.did, res.profile?.banner),
          ...(crawl ? { crawl } : {}),
        });
      }
      if (path === '/api/admin/pds/profile/image' && request.method === 'POST') {
        const slot = url.searchParams.get('slot') || '';
        if (slot !== 'avatar' && slot !== 'banner') {
          return jsonRes({ ok: false, error: 'Query ?slot=avatar or ?slot=banner is required' }, 400);
        }
        const mime = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!PROFILE_ALLOWED_MIMES.includes(mime)) {
          return jsonRes({ ok: false, error: 'Content-Type must be image/jpeg or image/png' }, 400);
        }
        const declared = Number(request.headers.get('content-length') || 0);
        if (declared > PROFILE_MAX_IMAGE_BYTES) {
          return jsonRes({ ok: false, error: `BlobTooLarge: max ${PROFILE_MAX_IMAGE_BYTES} bytes` }, 400);
        }
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (!bytes.length) return jsonRes({ ok: false, error: 'InvalidRecord: empty image body' }, 400);
        if (bytes.length > PROFILE_MAX_IMAGE_BYTES) {
          return jsonRes({ ok: false, error: `BlobTooLarge: max ${PROFILE_MAX_IMAGE_BYTES} bytes` }, 400);
        }
        const res = await stub.updateProfile(origin, { [slot]: { mimeType: mime, bytes } });
        const crawl = await bestEffortPdsCrawl(stub, origin);
        return jsonRes({
          ok: true,
          slot,
          ...res,
          blob: res.profile?.[slot] || null,
          avatarUrl: profileBlobUrl(res.did, res.profile?.avatar),
          bannerUrl: profileBlobUrl(res.did, res.profile?.banner),
          crawl,
        });
      }
    } catch (err) {
      const message = String(err?.message || err);
      return jsonRes({ ok: false, error: message }, /^(Invalid|Record|BlobTooLarge)/.test(message) ? 400 : 500);
    }
    return jsonRes({ ok: false, error: 'Not found' }, 404);
  }

  // ATProto OAuth (src/atproto-oauth.js). The callback is admin-only too: Cloudflare Access
  // still guards it when the authorization server redirects the browser back here.
  if (path === '/admin/atproto/callback' && request.method === 'GET') {
    try {
      await finishOAuthCallback(env, db, url.searchParams);
    } catch (err) {
      console.log(JSON.stringify({ src: 'atproto-oauth', event: 'callback-error', error: String(err?.message || err) }));
      return renderAtprotoErrorPage(err);
    }
    return new Response(null, { status: 302, headers: { location: new URL('/admin/#atproto', url.origin).toString(), 'cache-control': 'no-store' } });
  }

  if (path === '/api/admin/atproto' && request.method === 'GET') {
    return jsonRes({ ok: true, ...(await getAtprotoStatus(env)) });
  }

  if (path === '/api/admin/atproto/connect' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const input = String(body.input ?? body.handle ?? '').trim();
    if (!input) return jsonRes({ ok: false, error: 'Enter a handle (e.g. paul.kinlan.me), DID, or PDS URL (e.g. https://bsky.social)' }, 400);
    try {
      const res = await startOAuthConnect(env, db, input);
      return jsonRes({ ok: true, authorizeUrl: res.authorizeUrl, issuer: res.issuer, did: res.did, handle: res.handle, pdsUrl: res.pdsUrl });
    } catch (err) {
      return jsonRes({ ok: false, error: err?.message || 'Could not start ATProto OAuth' }, err?.status && err.status >= 500 ? 502 : 400);
    }
  }

  if (path === '/api/admin/atproto/disconnect' && request.method === 'POST') {
    return jsonRes(await disconnectOAuth(db));
  }

  if (path === '/api/admin/atproto/did' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    try {
      const saved = await setDomainDid(env, body.did);
      const served = await getDomainDid(env);
      return jsonRes({ ok: true, did: saved.did, served: served.did, source: served.source });
    } catch (err) {
      return jsonRes({ ok: false, error: err?.message || 'Invalid DID' }, 400);
    }
  }

  if (path === '/api/admin/bluesky/publish' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const limit = body.limit === undefined ? 1 : Number(body.limit);
    if (!Number.isFinite(limit) || limit < 1 || limit > 25) {
      return jsonRes({ ok: false, error: 'limit must be between 1 and 25' }, 400);
    }
    try {
      const result = await runBlueskyPublish(env, {
        trigger: 'manual',
        href: typeof body.href === 'string' ? body.href : '',
        limit,
        dryRun: Boolean(body.dryRun),
        force: body.force === true,
      });
      const status = result.status || (result.ok === false && (result.failed?.length || result.stuck?.length) ? 502 : 200);
      return jsonRes(result, status);
    } catch (err) {
      return jsonRes({ ok: false, error: err?.message || 'Bluesky publish failed' }, 500);
    }
  }

  if (path === '/api/admin/ideas' && request.method === 'GET') {
    await ensureMailSchema(db);
    const status = url.searchParams.get('status') || 'new';
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const where = [];
    const args = [];
    if (status && status !== 'all') {
      where.push('status = ?');
      args.push(status);
    }
    if (q) {
      where.push('(LOWER(subject) LIKE ? OR LOWER(text_body) LIKE ? OR LOWER(COALESCE(from_email, "")) LIKE ?)');
      args.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const res = await db
      .prepare(`SELECT * FROM ideas ${sqlWhere} ORDER BY received_at DESC LIMIT 100`)
      .bind(...args)
      .all();
    const ideas = (res.results || []).map((row) => {
      let urls = [];
      let attachments = [];
      try {
        urls = JSON.parse(row.urls_json || '[]').filter((u) => {
          try {
            const p = new URL(u).protocol;
            return p === 'http:' || p === 'https:';
          } catch {
            return false;
          }
        });
      } catch {}
      try {
        attachments = JSON.parse(row.attachments_json || '[]');
      } catch {}
      return { ...row, urls, attachments };
    });
    return jsonRes({ ok: true, ideas });
  }

  const ideaMatch = path.match(/^\/api\/admin\/ideas\/(\d+)$/);
  if (ideaMatch && request.method === 'PATCH') {
    await ensureMailSchema(db);
    const id = Number(ideaMatch[1]);
    const body = await request.json().catch(() => ({}));
    const validStatuses = new Set(['new', 'planned', 'integrated', 'archived']);
    const updates = [];
    const args = [];
    if (body.status !== undefined) {
      if (!validStatuses.has(body.status)) return jsonRes({ ok: false, error: 'Invalid status' }, 400);
      updates.push('status = ?');
      args.push(body.status);
    }
    if (body.admin_notes !== undefined) {
      updates.push('admin_notes = ?');
      args.push(String(body.admin_notes).slice(0, 2000));
    }
    if (!updates.length) return jsonRes({ ok: false, error: 'No fields to update' }, 400);
    args.push(id);
    await db.prepare(`UPDATE ideas SET ${updates.join(', ')} WHERE id = ?`).bind(...args).run();
    return jsonRes({ ok: true, id });
  }

  const ideaReplyMatch = path.match(/^\/api\/admin\/ideas\/(\d+)\/reply$/);
  if (ideaReplyMatch && request.method === 'POST') {
    await ensureMailSchema(db);
    const id = Number(ideaReplyMatch[1]);
    const row = await db.prepare('SELECT * FROM ideas WHERE id = ?').bind(id).first();
    if (!row) return jsonRes({ ok: false, error: 'Idea not found' }, 404);
    const to = normalizeEmail(row.from_email);
    if (!to) return jsonRes({ ok: false, error: 'This idea has no valid sender email address' }, 400);
    const body = await request.json().catch(() => ({}));
    const replyText = String(body.body || '').trim();
    if (!replyText) return jsonRes({ ok: false, error: 'Reply body cannot be empty' }, 400);
    const subject = String(body.subject || (row.subject.startsWith('Re:') ? row.subject : `Re: ${row.subject}`)).slice(0, 220);

    try {
      await sendEmailViaBinding(env, {
        to,
        from: { email: cfg.fromEmail, name: cfg.fromName },
        replyTo: { email: cfg.replyToEmail, name: `${cfg.fromName} (HTML-in-canvas ideas)` },
        subject,
        text: `${replyText}\n\n---\nPaul Kinlan · https://html-in-canvas.page`,
        headers: row.message_id ? { 'In-Reply-To': row.message_id, References: row.message_id } : undefined,
      });
    } catch (err) {
      return jsonRes({ ok: false, error: err?.message || 'Failed to send reply' }, 502);
    }

    await db.prepare('UPDATE ideas SET replied_at = ? WHERE id = ?').bind(Date.now(), id).run();
    return jsonRes({ ok: true, id, to });
  }

  return jsonRes({ ok: false, error: 'Not found' }, 404);
}
