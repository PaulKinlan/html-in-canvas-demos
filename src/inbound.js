// Inbound Email Routing handler for ideas@html-in-canvas.page and paul@html-in-canvas.page.
// Parses incoming RFC 5322 email into D1 (`ideas`), suppresses auto-replies/bounces
// (updating subscriber bounce status when failed recipients match), and forwards real
// messages to Paul's inbox.

import { ensureMailSchema, normalizeEmail, recordSubscriberEvent } from './db.js';
import { mailConfig } from './digest.js';
import { parseRawEmail } from './mime.js';

function isAutoOrBounce(parsed, message) {
  const fromLower = String(parsed.fromHeader?.email || message.from || '').toLowerCase();
  const autoSub = String(parsed.autoSubmitted || message.headers?.get?.('auto-submitted') || '').toLowerCase();
  const prec = String(parsed.precedence || message.headers?.get?.('precedence') || '').toLowerCase();
  const failed = message.headers?.get?.('x-failed-recipients') || '';

  const isBounceSender = /^(mailer-daemon|postmaster|bounce|return)@/.test(fromLower) || fromLower.includes('+bounces');
  const isAuto = (autoSub && autoSub !== 'no') || ['bulk', 'auto_reply', 'junk'].includes(prec);
  return { isBounce: Boolean(isBounceSender || failed), isAuto: Boolean(isAuto || isBounceSender || failed), failed };
}

export async function handleInboundEmail(message, env, ctx) {
  const db = env.REPORTS;
  const cfg = mailConfig(env);
  const rawBuffer = await new Response(message.raw).arrayBuffer();
  const parsed = await parseRawEmail(rawBuffer);

  await ensureMailSchema(db);
  const { isBounce, isAuto, failed } = isAutoOrBounce(parsed, message);

  if (isBounce && failed) {
    const failedEmail = normalizeEmail(failed.split(',')[0]);
    if (failedEmail) {
      const sub = await db.prepare('SELECT id, status FROM subscribers WHERE email = ?').bind(failedEmail).first();
      if (sub && sub.status !== 'bounced') {
        await db
          .prepare(`UPDATE subscribers SET status = 'bounced', bounce_reason = ? WHERE id = ?`)
          .bind(`Inbound DSN from ${message.from || 'mailer-daemon'}`.slice(0, 300), sub.id)
          .run();
        await recordSubscriberEvent(db, sub.id, failedEmail, 'bounced', 'inbound-dsn');
      }
    }
  }

  // Only store non-autoresponder messages as demo ideas so out-of-office loops stay out.
  if (!isAuto) {
    const fromEmail = normalizeEmail(parsed.fromHeader?.email || message.from) || String(message.from || '').slice(0, 200);
    const fromName = String(parsed.fromHeader?.name || '').slice(0, 120);
    const toEmail = String(message.to || '').slice(0, 200);
    const subject = String(parsed.subject || '(No subject)').slice(0, 240);
    const textBody = String(parsed.textBody || '').slice(0, 20_000);
    const htmlExcerpt = parsed.htmlExcerpt ? String(parsed.htmlExcerpt).slice(0, 8000) : null;
    const urls = Array.isArray(parsed.urls) ? parsed.urls.slice(0, 25) : [];
    const attachments = Array.isArray(parsed.attachments) ? parsed.attachments.slice(0, 20) : [];

    await db
      .prepare(
        `INSERT INTO ideas
           (received_at, from_email, from_name, to_email, subject, text_body, html_excerpt, urls_json, attachments_json, message_id, source, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'email', 'new')`,
      )
      .bind(
        Date.now(),
        fromEmail,
        fromName,
        toEmail,
        subject,
        textBody,
        htmlExcerpt,
        JSON.stringify(urls),
        JSON.stringify(attachments),
        parsed.messageId || null,
      )
      .run();
  }

  // Forward the raw message to Paul's verified Cloudflare Email Routing destination.
  if (typeof message.forward === 'function' && cfg.adminEmail) {
    await message.forward(cfg.adminEmail).catch((err) => {
      console.error('Failed to forward inbound email:', err?.message || err);
    });
  }
}
