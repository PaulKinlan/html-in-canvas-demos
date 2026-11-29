// Public newsletter signup (double opt-in), confirmation, RFC 8058 one-click
// unsubscribe and public web idea submission endpoints.

import {
  ensureMailSchema,
  escHtml,
  hashIp,
  htmlRes,
  jsonRes,
  normalizeEmail,
  recordSubscriberEvent,
  signToken,
  verifyToken,
} from './db.js';
import { buildConfirmEmail } from './digest-template.js';
import { loadManifest, mailConfig, sendEmailViaBinding } from './digest.js';
import { extractUrls } from './mime.js';

const ipBuckets = new Map();
function rateLimit(ip, bucketName, maxHits, windowMs) {
  const key = `${bucketName}:${ip || 'unknown'}`;
  const now = Date.now();
  const entry = ipBuckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    if (ipBuckets.size > 5000) ipBuckets.clear();
    ipBuckets.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > maxHits;
}

function clientIp(request) {
  return request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || '';
}

async function readBody(request) {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    return await request.json().catch(() => ({}));
  }
  if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
    const fd = await request.formData().catch(() => null);
    if (!fd) return {};
    return Object.fromEntries(fd.entries());
  }
  const raw = await request.text().catch(() => '');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const params = new URLSearchParams(raw);
    return Object.fromEntries(params.entries());
  }
}

function renderStatusPage({ title, heading, lead, bodyHtml, status = 200, siteOrigin = '' }) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<link rel="stylesheet" href="/shared/style.css">
<style>
  .mail-card{max-width:560px;margin:48px auto;padding:26px 24px;border:1px solid var(--line,#ddd8cf);border-radius:14px;background:var(--card,#fff)}
  .mail-card h1{margin:0 0 10px;font-size:1.7rem;line-height:1.15}
  .mail-lead{font-size:1.05rem;line-height:1.55;margin:0 0 16px}
  .mail-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
  .mail-btn{display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:9px;border:1px solid var(--fg,#1d1c1a);background:var(--fg,#1d1c1a);color:var(--bg,#f6f4ef);font-weight:600;text-decoration:none;cursor:pointer;font:inherit}
  .mail-btn.secondary{background:transparent;color:var(--fg,#1d1c1a)}
  .mail-btn.accent{background:var(--accent,#d2491f);border-color:var(--accent,#d2491f);color:#fff}
  .mail-meta{margin-top:16px;font-size:.9rem;color:var(--muted,#6b6760);line-height:1.5}
</style>
</head>
<body>
<script src="/shared/nav.js"></script>
<main>
  <section class="mail-card">
    <h1>${escHtml(heading)}</h1>
    <p class="mail-lead">${escHtml(lead)}</p>
    ${bodyHtml || ''}
    <div class="mail-meta">Sent by Paul Kinlan &lt;paul@html-in-canvas.page&gt; · <a href="/subscribe/">Weekly digest info</a> · <a href="/all/">All demos</a></div>
  </section>
</main>
</body>
</html>`;
  return htmlRes(html, status);
}

export async function handleNewsletterApi(request, env, ctx, url) {
  const path = url.pathname;
  const db = env.REPORTS;
  const cfg = mailConfig(env);
  const isLocal = url.hostname === '127.0.0.1' || url.hostname === 'localhost';

  if (path === '/api/newsletter/subscribe' && request.method === 'POST') {
    if (rateLimit(clientIp(request), 'sub', 12, 60_000)) {
      return jsonRes({ ok: false, error: 'Too many signup requests. Please wait a minute.' }, 429);
    }
    const body = await readBody(request);
    if (body.website || body.company || body.url_hp) {
      return jsonRes({ ok: true, status: 'pending', message: 'Check your email to confirm.' }, 200);
    }

    const email = normalizeEmail(body.email);
    if (!email) {
      return jsonRes({ ok: false, error: 'Please enter a valid email address.' }, 400);
    }

    await ensureMailSchema(db);
    const now = Date.now();
    const existing = await db
      .prepare('SELECT id, status, confirm_sent_at FROM subscribers WHERE email = ?')
      .bind(email)
      .first();

    if (existing?.status === 'confirmed') {
      return jsonRes({
        ok: true,
        status: 'confirmed',
        alreadyConfirmed: true,
        message: "You're already confirmed for the automated weekly digest.",
      });
    }

    if (existing?.confirm_sent_at && now - existing.confirm_sent_at < 180_000) {
      return jsonRes({
        ok: true,
        status: 'pending',
        cooldown: true,
        message: 'A confirmation email was sent recently. Check your inbox or spam folder.',
      });
    }

    const source = String(body.source || '/subscribe/').slice(0, 80);
    const ipHash = await hashIp(clientIp(request));

    let subId = existing?.id;
    if (existing) {
      await db
        .prepare(
          `UPDATE subscribers
           SET status = 'pending', unsubscribed_at = NULL, bounce_reason = NULL, confirm_sent_at = ?, source = ?, ip_hash = ?
           WHERE id = ?`,
        )
        .bind(now, source, ipHash, existing.id)
        .run();
    } else {
      const ins = await db
        .prepare(
          `INSERT INTO subscribers (email, status, created_at, confirm_sent_at, source, ip_hash)
           VALUES (?, 'pending', ?, ?, ?, ?)`,
        )
        .bind(email, now, now, source, ipHash)
        .run();
      subId = ins.meta?.last_row_id ?? null;
    }

    await recordSubscriberEvent(db, subId, email, 'signup_requested', source);

    const confirmToken = await signToken(env, {
      typ: 'confirm',
      sid: subId,
      email,
      exp: now + 24 * 60 * 60 * 1000,
    });
    const unsubToken = await signToken(env, { typ: 'unsub', sid: subId, email });
    const confirmUrl = `${cfg.siteOrigin}/api/newsletter/confirm?token=${encodeURIComponent(confirmToken)}`;
    const unsubscribeUrl = `${cfg.siteOrigin}/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

    const manifest = await loadManifest(env);
    const emailContent = buildConfirmEmail({
      siteOrigin: cfg.siteOrigin,
      confirmUrl,
      unsubscribeUrl,
      sampleDemos: manifest.pages.slice(0, 2),
      ideasAddress: cfg.replyToEmail,
    });

    try {
      await sendEmailViaBinding(env, {
        to: email,
        from: { email: cfg.fromEmail, name: cfg.fromName },
        replyTo: { email: cfg.replyToEmail, name: `${cfg.fromName} (HTML-in-canvas ideas)` },
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          'X-Auto-Response-Suppress': 'All',
        },
      });
    } catch (err) {
      if (isLocal) {
        return jsonRes({
          ok: true,
          status: 'pending',
          simulated: true,
          devConfirmUrl: `/api/newsletter/confirm?token=${encodeURIComponent(confirmToken)}`,
          devUnsubscribeUrl: `/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
          message: `Local dev simulator (${err.code || 'local'}): open devConfirmUrl to verify double opt-in.`,
        });
      }
      return jsonRes(
        {
          ok: false,
          error: `Could not send confirmation email right now (${err?.code || 'send failed'}).`,
        },
        502,
      );
    }

    return jsonRes({
      ok: true,
      status: 'pending',
      message: `Confirmation email sent to ${email}. Click the link inside to start receiving weekly updates.`,
    });
  }

  if (path === '/api/newsletter/confirm' && request.method === 'GET') {
    const token = url.searchParams.get('token');
    const payload = await verifyToken(env, token, 'confirm');
    if (!payload?.email) {
      return renderStatusPage({
        title: 'Invalid or expired link — HTML-in-canvas',
        heading: 'That confirmation link is invalid or expired',
        lead: 'Confirmation links expire after 24 hours. Enter your email again to get a fresh one.',
        bodyHtml: `<div class="mail-actions"><a class="mail-btn accent" href="/subscribe/">Request a fresh link</a><a class="mail-btn secondary" href="/">Back to site</a></div>`,
        status: 400,
      });
    }

    const email = normalizeEmail(payload.email);
    await ensureMailSchema(db);
    const now = Date.now();
    const row = await db.prepare('SELECT id, status FROM subscribers WHERE email = ?').bind(email).first();
    let subId = row?.id ?? null;
    if (row) {
      await db
        .prepare(
          `UPDATE subscribers
           SET status = 'confirmed', confirmed_at = COALESCE(confirmed_at, ?), unsubscribed_at = NULL, bounce_reason = NULL
           WHERE id = ?`,
        )
        .bind(now, row.id)
        .run();
    } else {
      const ins = await db
        .prepare(
          `INSERT INTO subscribers (email, status, created_at, confirmed_at, source)
           VALUES (?, 'confirmed', ?, ?, 'confirm-token')`,
        )
        .bind(email, now, now)
        .run();
      subId = ins.meta?.last_row_id ?? null;
    }

    if (row?.status !== 'confirmed') {
      await recordSubscriberEvent(db, subId, email, 'confirmed', 'double-opt-in');
    }

    return renderStatusPage({
      title: 'Subscribed — HTML-in-canvas',
      heading: "You're subscribed",
      lead: `${email} is confirmed for the automated weekly HTML-in-canvas digest.`,
      bodyHtml: `
        <p style="line-height:1.55;margin:0 0 12px;">You'll receive at most one email per week (Mondays 09:00 UTC) from <strong>Paul Kinlan</strong>, and only when new experiments, updated findings or /elsewhere/ links are published.</p>
        <p style="line-height:1.55;margin:0;">Every email includes a one-click unsubscribe link, or you can reply to suggest demos.</p>
        <div class="mail-actions">
          <a class="mail-btn" href="/all/">Browse all experiments</a>
          <a class="mail-btn secondary" href="/subscribe/#ideas">Send a demo idea</a>
        </div>`,
      status: 200,
    });
  }

  if (path === '/api/newsletter/unsubscribe' && (request.method === 'GET' || request.method === 'POST')) {
    const body = request.method === 'POST' ? await readBody(request) : {};
    const token = url.searchParams.get('token') || body.token;
    const payload = await verifyToken(env, token, 'unsub');
    const acceptsJson = (request.headers.get('accept') || '').includes('application/json');

    if (!payload?.email) {
      if (acceptsJson) return jsonRes({ ok: false, error: 'Invalid unsubscribe token' }, 400);
      return renderStatusPage({
        title: 'Unsubscribe error — HTML-in-canvas',
        heading: 'Could not verify unsubscribe link',
        lead: 'Please use the unsubscribe link directly from one of the emails, or email paul@html-in-canvas.page.',
        bodyHtml: `<div class="mail-actions"><a class="mail-btn secondary" href="/">Back to site</a></div>`,
        status: 400,
      });
    }

    const email = normalizeEmail(payload.email);
    await ensureMailSchema(db);
    const sub = await db.prepare('SELECT id, status FROM subscribers WHERE email = ?').bind(email).first();

    if (request.method === 'GET') {
      if (sub?.status === 'unsubscribed') {
        return renderStatusPage({
          title: 'Unsubscribed — HTML-in-canvas',
          heading: 'Already unsubscribed',
          lead: `${email} is already unsubscribed and won't receive weekly digests.`,
          bodyHtml: `<div class="mail-actions"><a class="mail-btn secondary" href="/subscribe/">Re-subscribe</a><a class="mail-btn" href="/">Back to site</a></div>`,
          status: 200,
        });
      }
      return renderStatusPage({
        title: 'Unsubscribe — HTML-in-canvas',
        heading: 'Unsubscribe from weekly updates?',
        lead: `Confirm that you want to stop weekly digest emails to ${email}.`,
        bodyHtml: `
          <form method="post" action="/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}">
            <div class="mail-actions">
              <button class="mail-btn accent" type="submit">Unsubscribe me</button>
              <a class="mail-btn secondary" href="/all/">Keep subscription</a>
            </div>
          </form>`,
        status: 200,
      });
    }

    // POST: instant RFC 8058 one-click unsubscribe or web form confirmation.
    const now = Date.now();
    if (sub && sub.status !== 'unsubscribed') {
      await db
        .prepare(`UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ?`)
        .bind(now, sub.id)
        .run();
      await recordSubscriberEvent(db, sub.id, email, 'unsubscribed', body.token ? 'web-button' : 'one-click-post');
    }

    if (acceptsJson) {
      return jsonRes({ ok: true, status: 'unsubscribed', email });
    }
    return renderStatusPage({
      title: 'Unsubscribed — HTML-in-canvas',
      heading: "You're unsubscribed",
      lead: `${email} has been removed from the HTML-in-canvas weekly digest.`,
      bodyHtml: `<div class="mail-actions"><a class="mail-btn secondary" href="/subscribe/">Subscribe again</a><a class="mail-btn" href="/">Back to site</a></div>`,
      status: 200,
    });
  }

  if (path === '/api/ideas' && request.method === 'POST') {
    if (rateLimit(clientIp(request), 'ideas', 5, 10 * 60_000)) {
      return jsonRes({ ok: false, error: 'Too many submissions. Please try again later or email ideas@html-in-canvas.page.' }, 429);
    }
    const body = await readBody(request);
    if (body.website || body.company) {
      return jsonRes({ ok: true, received: true });
    }

    const fromName = String(body.name || '').trim().slice(0, 120);
    const fromEmail = body.email ? normalizeEmail(body.email) : null;
    if (body.email && !fromEmail) {
      return jsonRes({ ok: false, error: 'Please enter a valid reply email address (or leave it blank).' }, 400);
    }
    const subject = String(body.subject || 'Demo idea submitted on /subscribe/').trim().slice(0, 200);
    const linkInput = String(body.url || '').trim().slice(0, 500);
    const textBody = String(body.body || '').trim().slice(0, 8000);
    if (!textBody && !linkInput) {
      return jsonRes({ ok: false, error: 'Describe the idea or share a link so I know what to inspect.' }, 400);
    }

    const combinedText = linkInput ? `${textBody}\n\nReference URL: ${linkInput}`.trim() : textBody;
    const urls = extractUrls(`${combinedText}\n${linkInput}`);
    await ensureMailSchema(db);
    const now = Date.now();
    const ins = await db
      .prepare(
        `INSERT INTO ideas (received_at, from_email, from_name, to_email, subject, text_body, html_excerpt, urls_json, attachments_json, message_id, source, status)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, '[]', NULL, 'web', 'new')`,
      )
      .bind(now, fromEmail, fromName, cfg.replyToEmail, subject, combinedText, JSON.stringify(urls))
      .run();

    const notifyTask = (async () => {
      if (typeof env.EMAIL?.send !== 'function') return;
      const lines = [
        `New demo idea submitted on html-in-canvas.page`,
        `From: ${fromName || 'Anonymous'}${fromEmail ? ` <${fromEmail}>` : ''}`,
        `Subject: ${subject}`,
        urls.length ? `URLs:\n${urls.map((u) => `  - ${u}`).join('\n')}` : '',
        '',
        combinedText,
        '',
        `Triage in admin: ${cfg.siteOrigin}/admin/#ideas`,
      ]
        .filter(Boolean)
        .join('\n');
      await sendEmailViaBinding(env, {
        to: cfg.adminEmail,
        from: { email: cfg.fromEmail, name: `${cfg.fromName} (HTML-in-canvas Ideas)` },
        replyTo: fromEmail ? { email: fromEmail, name: fromName || fromEmail } : undefined,
        subject: `[Idea #${ins.meta?.last_row_id || '?'}] ${subject}`,
        text: lines,
      }).catch(() => {});
    })();
    ctx?.waitUntil?.(notifyTask);

    return jsonRes({
      ok: true,
      id: ins.meta?.last_row_id ?? null,
      message: 'Thanks! Your idea is saved in the queue and forwarded to Paul.',
    });
  }

  return jsonRes({ ok: false, error: 'Not found' }, 404);
}
