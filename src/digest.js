// Weekly digest diffing, atomic 1-per-week scheduling lock and Email Sending delivery.

import {
  ensureMailSchema,
  isoWeekKey,
  recordSubscriberEvent,
  signToken,
} from './db.js';
import { buildWeeklyDigestEmail } from './digest-template.js';

const ONE_WEEK_COOLDOWN_MS = 6 * 24 * 60 * 60 * 1000;
const BASELINE_WINDOW_DAYS = 10;

export function mailConfig(env) {
  return {
    siteOrigin: (env.SITE_ORIGIN || 'https://html-in-canvas.page').replace(/\/+$/, ''),
    fromEmail: env.MAIL_FROM || 'paul@html-in-canvas.page',
    fromName: env.MAIL_FROM_NAME || 'Paul Kinlan',
    replyToEmail: env.MAIL_REPLY_TO || 'ideas@html-in-canvas.page',
    adminEmail: env.ADMIN_EMAIL || 'paul.kinlan@gmail.com',
  };
}

export function formatWeekLabel(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export async function loadManifest(env) {
  if (!env.ASSETS?.fetch) return { generatedAt: new Date().toISOString().slice(0, 10), pages: [], elsewhere: [] };
  const res = await env.ASSETS.fetch(new Request('https://assets.local/shared/digest.json'));
  if (!res.ok) return { generatedAt: new Date().toISOString().slice(0, 10), pages: [], elsewhere: [] };
  const data = await res.json();
  return {
    generatedAt: data.generatedAt || new Date().toISOString().slice(0, 10),
    pages: Array.isArray(data.pages) ? data.pages : [],
    elsewhere: Array.isArray(data.elsewhere) ? data.elsewhere : [],
  };
}

export async function computeWeeklyDiff(db, manifest) {
  await ensureMailSchema(db);
  const [seenPageRows, seenElsewhereRows] = await Promise.all([
    db.prepare('SELECT href, content_hash FROM digest_seen_pages').all(),
    db.prepare('SELECT id, content_hash FROM digest_seen_elsewhere').all(),
  ]);

  const seenPages = new Map((seenPageRows.results || []).map((r) => [r.href, r.content_hash]));
  const seenElsewhere = new Map((seenElsewhereRows.results || []).map((r) => [r.id, r.content_hash]));
  const isBaseline = seenPages.size === 0;

  const newDemos = [];
  const updatedDemos = [];
  const baselineSeedPages = [];

  if (isBaseline) {
    const cutoff = new Date(Date.now() - BASELINE_WINDOW_DAYS * 86400_000).toISOString().slice(0, 10);
    for (const p of manifest.pages) {
      if (p.added && p.added >= cutoff && newDemos.length < 8) {
        newDemos.push(p);
      } else {
        baselineSeedPages.push(p);
      }
    }
  } else {
    for (const p of manifest.pages) {
      const prev = seenPages.get(p.href);
      if (!prev) newDemos.push(p);
      else if (p.contentHash && prev !== p.contentHash) updatedDemos.push(p);
    }
  }

  const newElsewhere = [];
  const baselineSeedElsewhere = [];
  if (seenElsewhere.size === 0) {
    const cutoff = new Date(Date.now() - BASELINE_WINDOW_DAYS * 86400_000).toISOString().slice(0, 10);
    for (const e of manifest.elsewhere) {
      if (e.added && e.added >= cutoff && newElsewhere.length < 6) {
        newElsewhere.push(e);
      } else {
        baselineSeedElsewhere.push(e);
      }
    }
  } else {
    for (const e of manifest.elsewhere) {
      if (!seenElsewhere.has(e.id)) newElsewhere.push(e);
    }
  }

  const overflowCount = Math.max(0, newDemos.length - 8) + Math.max(0, updatedDemos.length - 4);
  return {
    isBaseline,
    totalDemos: manifest.pages.length,
    newDemos,
    updatedDemos,
    newElsewhere,
    baselineSeedPages,
    baselineSeedElsewhere,
    overflowCount,
    hasChanges: newDemos.length > 0 || updatedDemos.length > 0 || newElsewhere.length > 0,
  };
}

export async function seedBaseline(db, manifest, weekKey = isoWeekKey()) {
  await ensureMailSchema(db);
  const now = Date.now();
  const stmts = [];
  for (const p of manifest.pages) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO digest_seen_pages (href, content_hash, added, first_sent_week, last_sent_week, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(href) DO UPDATE SET content_hash = excluded.content_hash, last_sent_week = excluded.last_sent_week, updated_at = excluded.updated_at`,
        )
        .bind(p.href, p.contentHash || '', p.added || '', weekKey, weekKey, now),
    );
  }
  for (const e of manifest.elsewhere) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO digest_seen_elsewhere (id, content_hash, first_sent_week, last_sent_week, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET content_hash = excluded.content_hash, last_sent_week = excluded.last_sent_week, updated_at = excluded.updated_at`,
        )
        .bind(e.id, e.contentHash || '', weekKey, weekKey, now),
    );
  }
  for (let i = 0; i < stmts.length; i += 80) {
    await db.batch(stmts.slice(i, i + 80));
  }
  return { pagesMarked: manifest.pages.length, elsewhereMarked: manifest.elsewhere.length, weekKey };
}

export async function buildPreviewDigest(env, mode = 'auto') {
  const cfg = mailConfig(env);
  const manifest = await loadManifest(env);
  const diff = await computeWeeklyDiff(env.REPORTS, manifest);
  const weekKey = isoWeekKey();
  const weekLabel = formatWeekLabel();

  const useSample = mode === 'sample' || (mode === 'auto' && !diff.hasChanges);
  const newDemos = useSample ? manifest.pages.slice(0, 5) : diff.newDemos;
  const updatedDemos = useSample ? [] : diff.updatedDemos;
  const newElsewhere = useSample ? manifest.elsewhere.slice(0, 4) : diff.newElsewhere;
  const overflowCount = useSample ? 0 : diff.overflowCount;

  const sampleUnsub = `${cfg.siteOrigin}/api/newsletter/unsubscribe?token=preview`;
  const rendered = buildWeeklyDigestEmail({
    siteOrigin: cfg.siteOrigin,
    weekKey,
    weekLabel,
    newDemos,
    updatedDemos,
    newElsewhere,
    totalDemos: manifest.pages.length,
    overflowCount,
    unsubscribeUrl: sampleUnsub,
    ideasAddress: cfg.replyToEmail,
    isSample: useSample,
  });

  return {
    mode: useSample ? 'sample' : 'pending',
    weekKey,
    weekLabel,
    diff: {
      isBaseline: diff.isBaseline,
      hasChanges: diff.hasChanges,
      totalDemos: diff.totalDemos,
      newCount: diff.newDemos.length,
      updatedCount: diff.updatedDemos.length,
      elsewhereCount: diff.newElsewhere.length,
    },
    rendered,
  };
}

export async function sendEmailViaBinding(env, message) {
  if (typeof env.EMAIL?.send !== 'function') {
    const err = new Error('EMAIL binding is not configured in this environment');
    err.code = 'E_NO_EMAIL_BINDING';
    throw err;
  }
  let attempt = 0;
  while (true) {
    try {
      return await env.EMAIL.send(message);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'E_RATE_LIMIT_EXCEEDED' && attempt < 2) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, attempt === 1 ? 300 : 900));
        continue;
      }
      throw err;
    }
  }
}

function isPermanentBounceError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === 'E_RECIPIENT_SUPPRESSED' ||
    code === 'E_INVALID_RECIPIENT' ||
    /suppressed|invalid.*recipient|bounce/i.test(msg)
  );
}

export async function sendTestDigest(env, toEmail) {
  const cfg = mailConfig(env);
  const db = env.REPORTS;
  await ensureMailSchema(db);
  const manifest = await loadManifest(env);
  const diff = await computeWeeklyDiff(db, manifest);
  const useSample = !diff.hasChanges;
  const weekKey = isoWeekKey();
  const weekLabel = formatWeekLabel();

  const token = await signToken(env, { typ: 'unsub', sid: null, email: toEmail, test: true });
  const unsubscribeUrl = `${cfg.siteOrigin}/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
  const { subject, html, text } = buildWeeklyDigestEmail({
    siteOrigin: cfg.siteOrigin,
    weekKey,
    weekLabel,
    newDemos: useSample ? manifest.pages.slice(0, 5) : diff.newDemos,
    updatedDemos: useSample ? [] : diff.updatedDemos,
    newElsewhere: useSample ? manifest.elsewhere.slice(0, 4) : diff.newElsewhere,
    totalDemos: manifest.pages.length,
    overflowCount: useSample ? 0 : diff.overflowCount,
    unsubscribeUrl,
    ideasAddress: cfg.replyToEmail,
    isSample: true,
  });

  const result = await sendEmailViaBinding(env, {
    to: toEmail,
    from: { email: cfg.fromEmail, name: cfg.fromName },
    replyTo: { email: cfg.replyToEmail, name: `${cfg.fromName} (HTML-in-canvas ideas)` },
    subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      'X-Auto-Response-Suppress': 'All',
    },
  });

  return {
    ok: true,
    to: toEmail,
    mode: useSample ? 'sample' : 'pending',
    subject,
    messageId: result?.messageId || null,
  };
}

async function markItemsSeen(db, weekKey, diff, now) {
  const stmts = [];
  const allPages = [...diff.newDemos, ...diff.updatedDemos, ...diff.baselineSeedPages];
  for (const p of allPages) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO digest_seen_pages (href, content_hash, added, first_sent_week, last_sent_week, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(href) DO UPDATE SET content_hash = excluded.content_hash, last_sent_week = excluded.last_sent_week, updated_at = excluded.updated_at`,
        )
        .bind(p.href, p.contentHash || '', p.added || '', weekKey, weekKey, now),
    );
  }
  const allElsewhere = [...diff.newElsewhere, ...diff.baselineSeedElsewhere];
  for (const e of allElsewhere) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO digest_seen_elsewhere (id, content_hash, first_sent_week, last_sent_week, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET content_hash = excluded.content_hash, last_sent_week = excluded.last_sent_week, updated_at = excluded.updated_at`,
        )
        .bind(e.id, e.contentHash || '', weekKey, weekKey, now),
    );
  }
  for (let i = 0; i < stmts.length; i += 80) {
    await db.batch(stmts.slice(i, i + 80));
  }
}

export async function runWeeklyDigest(env, options = {}) {
  const { kind = 'weekly', force = false, dryRun = false } = options;
  const db = env.REPORTS;
  const cfg = mailConfig(env);
  await ensureMailSchema(db);

  const nowDate = new Date();
  const now = nowDate.getTime();
  const weekKey = isoWeekKey(nowDate);
  const weekLabel = formatWeekLabel(nowDate);

  // Enforce at-most-once-per-week on automatic weekly cron runs.
  const sameWeekSent = await db
    .prepare(`SELECT id, status, sent_at FROM digest_runs WHERE week_key = ?`)
    .bind(weekKey)
    .first();
  if (sameWeekSent && (sameWeekSent.status === 'sent' || sameWeekSent.status === 'sending')) {
    if (!force || kind === 'weekly') {
      return { ok: true, skipped: true, reason: 'already-sent-this-week', weekKey, run: sameWeekSent };
    }
  }

  if (!force || kind === 'weekly') {
    const recentRow = await db
      .prepare(`SELECT MAX(sent_at) AS last_sent FROM digest_runs WHERE status = 'sent'`)
      .first();
    if (recentRow?.last_sent && now - recentRow.last_sent < ONE_WEEK_COOLDOWN_MS) {
      return {
        ok: true,
        skipped: true,
        reason: 'cooldown-under-6-days',
        weekKey,
        lastSentAt: recentRow.last_sent,
      };
    }
  }

  const manifest = await loadManifest(env);
  const diff = await computeWeeklyDiff(db, manifest);
  if (!diff.hasChanges && !force) {
    if (!dryRun && kind === 'weekly') {
      await db
        .prepare(
          `INSERT OR IGNORE INTO digest_runs (week_key, kind, status, started_at, sent_at, subject, error)
           VALUES (?, ?, 'skipped_empty', ?, ?, ?, ?)`,
        )
        .bind(`skip:${weekKey}`, kind, now, now, `Skipped ${weekKey}`, 'No new or updated demos or /elsewhere/ entries')
        .run();
    }
    return { ok: true, skipped: true, reason: 'no-changes', weekKey, diff };
  }

  const subRes = await db
    .prepare(`SELECT id, email FROM subscribers WHERE status = 'confirmed' ORDER BY id ASC`)
    .all();
  const recipients = subRes.results || [];

  const chosenNew = !diff.hasChanges && force ? manifest.pages.slice(0, 5) : diff.newDemos;
  const chosenUpdated = !diff.hasChanges && force ? [] : diff.updatedDemos;
  const chosenElsewhere = !diff.hasChanges && force ? manifest.elsewhere.slice(0, 4) : diff.newElsewhere;
  const chosenOverflow = !diff.hasChanges && force ? 0 : diff.overflowCount;

  if (recipients.length === 0) {
    return {
      ok: true,
      skipped: true,
      reason: 'no-subscribers',
      weekKey,
      newCount: chosenNew.length,
      updatedCount: chosenUpdated.length,
      elsewhereCount: chosenElsewhere.length,
    };
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      weekKey,
      recipientCount: recipients.length,
      newCount: chosenNew.length,
      updatedCount: chosenUpdated.length,
      elsewhereCount: chosenElsewhere.length,
    };
  }

  // Acquire atomic run lock in D1. Allow clean retry if a prior attempt for the week failed.
  if (sameWeekSent && sameWeekSent.status === 'failed') {
    await db.prepare(`DELETE FROM digest_runs WHERE week_key = ? AND status = 'failed'`).bind(weekKey).run();
  }
  const runKey = sameWeekSent && sameWeekSent.status !== 'failed' ? `${weekKey}#manual-${now}` : weekKey;
  const lockRes = await db
    .prepare(
      `INSERT OR IGNORE INTO digest_runs
         (week_key, kind, status, started_at, new_count, updated_count, elsewhere_count, recipient_count)
       VALUES (?, ?, 'sending', ?, ?, ?, ?, ?)`,
    )
    .bind(
      runKey,
      kind,
      now,
      chosenNew.length,
      chosenUpdated.length,
      chosenElsewhere.length,
      recipients.length,
    )
    .run();

  if (!lockRes.meta?.changes) {
    return { ok: true, skipped: true, reason: 'concurrent-lock', weekKey: runKey };
  }

  let deliveredCount = 0;
  let bouncedCount = 0;
  let lastError = null;
  let sampleSubject = '';
  const sentIds = [];

  for (const sub of recipients) {
    try {
      const token = await signToken(env, { typ: 'unsub', sid: sub.id, email: sub.email });
      const unsubscribeUrl = `${cfg.siteOrigin}/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
      const { subject, html, text } = buildWeeklyDigestEmail({
        siteOrigin: cfg.siteOrigin,
        weekKey,
        weekLabel,
        newDemos: chosenNew,
        updatedDemos: chosenUpdated,
        newElsewhere: chosenElsewhere,
        totalDemos: manifest.pages.length,
        overflowCount: chosenOverflow,
        unsubscribeUrl,
        ideasAddress: cfg.replyToEmail,
        isSample: false,
      });
      if (!sampleSubject) sampleSubject = subject;

      await sendEmailViaBinding(env, {
        to: sub.email,
        from: { email: cfg.fromEmail, name: cfg.fromName },
        replyTo: { email: cfg.replyToEmail, name: `${cfg.fromName} (HTML-in-canvas ideas)` },
        subject,
        html,
        text,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          'X-Auto-Response-Suppress': 'All',
        },
      });
      deliveredCount += 1;
      sentIds.push(sub.id);
    } catch (err) {
      if (isPermanentBounceError(err)) {
        bouncedCount += 1;
        await db
          .prepare(`UPDATE subscribers SET status = 'bounced', bounce_reason = ? WHERE id = ?`)
          .bind(String(err.message || err.code || 'bounced').slice(0, 300), sub.id)
          .run();
        await recordSubscriberEvent(db, sub.id, sub.email, 'bounced', err.code || err.message);
      } else {
        lastError = String(err?.message || err);
      }
    }
  }

  const finishedAt = Date.now();
  if (sentIds.length > 0) {
    const updateStmts = [];
    for (const sid of sentIds) {
      updateStmts.push(db.prepare('UPDATE subscribers SET last_sent_at = ? WHERE id = ?').bind(finishedAt, sid));
    }
    for (let i = 0; i < updateStmts.length; i += 80) {
      await db.batch(updateStmts.slice(i, i + 80));
    }
  }

  const finalStatus = deliveredCount > 0 || bouncedCount > 0 ? 'sent' : 'failed';
  if (finalStatus === 'sent') {
    await markItemsSeen(db, weekKey, diff, finishedAt);
  }

  const itemsSummary = JSON.stringify({
    new: chosenNew.slice(0, 12).map((d) => ({ href: d.href, title: d.title })),
    updated: chosenUpdated.slice(0, 12).map((d) => ({ href: d.href, title: d.title })),
    elsewhere: chosenElsewhere.slice(0, 12).map((e) => ({ id: e.id, title: e.title })),
  });

  await db
    .prepare(
      `UPDATE digest_runs
       SET status = ?, sent_at = ?, delivered_count = ?, bounced_count = ?, subject = ?, items_json = ?, error = ?
       WHERE week_key = ?`,
    )
    .bind(finalStatus, finishedAt, deliveredCount, bouncedCount, sampleSubject, itemsSummary, lastError, runKey)
    .run();

  return {
    ok: finalStatus === 'sent',
    weekKey: runKey,
    status: finalStatus,
    recipientCount: recipients.length,
    deliveredCount,
    bouncedCount,
    newCount: chosenNew.length,
    updatedCount: chosenUpdated.length,
    elsewhereCount: chosenElsewhere.length,
    error: lastError,
  };
}
