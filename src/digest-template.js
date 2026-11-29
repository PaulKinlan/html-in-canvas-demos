// Table-based responsive HTML and plain-text email builders for:
//   - Double opt-in confirmation email
//   - Weekly visual digest email (new + updated experiments and /elsewhere/ finds)
//   - Inbound idea notifications & replies

import { escHtml } from './db.js';

function absoluteImage(origin, demo) {
  if (demo.image && /^https?:\/\//.test(demo.image)) return demo.image;
  return `${origin}/social.jpg`;
}

function demoUrl(origin, demo) {
  if (demo.url && /^https?:\/\//.test(demo.url)) return demo.url;
  return `${origin}${demo.href || '/'}`;
}

function renderDemoCard(origin, demo, badgeLabel, badgeBg) {
  const url = demoUrl(origin, demo);
  const img = absoluteImage(origin, demo);
  const chips = [...(demo.api || []), ...(demo.tags || [])].slice(0, 4);
  const summary = demo.blurb || demo.question || '';
  const result = demo.result ? `<p style="margin:8px 0 0;font-size:13.5px;line-height:1.45;color:#1d1c1a;"><strong>What I found:</strong> ${escHtml(demo.result)}</p>` : '';
  const chipHtml = chips.length
    ? `<div style="margin:10px 0 0;">${chips.map((c) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 8px;border:1px solid #ddd8cf;border-radius:999px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;color:#6b6760;background:#f6f4ef;">${escHtml(c)}</span>`).join('')}</div>`
    : '';

  return `
    <tr>
      <td style="padding:0 0 18px 0;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#ffffff;border:1px solid #ddd8cf;border-radius:12px;overflow:hidden;">
          <tr>
            <td>
              <a href="${escHtml(url)}" style="display:block;text-decoration:none;">
                <img src="${escHtml(img)}" width="560" height="294" alt="${escHtml(demo.title)}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-bottom:1px solid #ddd8cf;background:#161514;">
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 18px 18px;">
              <div style="margin:0 0 8px;">
                <span style="display:inline-block;padding:3px 8px;border-radius:999px;background:${badgeBg};color:#ffffff;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${escHtml(badgeLabel)}</span>
                ${demo.groupTitle ? `<span style="display:inline-block;margin-left:6px;padding:3px 8px;border-radius:999px;border:1px solid #ddd8cf;color:#6b6760;font-size:11px;font-weight:600;">${escHtml(demo.groupTitle)}</span>` : ''}
                ${demo.added ? `<span style="display:inline-block;margin-left:6px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;color:#6b6760;">${escHtml(demo.added)}</span>` : ''}
              </div>
              <h3 style="margin:0 0 6px;font-size:19px;line-height:1.25;letter-spacing:-0.01em;">
                <a href="${escHtml(url)}" style="color:#1d1c1a;text-decoration:none;">${escHtml(demo.title)}</a>
              </h3>
              ${summary ? `<p style="margin:0;font-size:14.5px;line-height:1.52;color:#4a4742;">${escHtml(summary)}</p>` : ''}
              ${result}
              ${chipHtml}
              <p style="margin:14px 0 0;">
                <a href="${escHtml(url)}" style="display:inline-block;padding:8px 14px;border-radius:8px;background:#1d1c1a;color:#f6f4ef;font-size:13.5px;font-weight:600;text-decoration:none;">Open experiment &rarr;</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>`;
}

export function buildConfirmEmail({ siteOrigin, confirmUrl, unsubscribeUrl, sampleDemos = [], ideasAddress = 'ideas@html-in-canvas.page' }) {
  const thumbs = sampleDemos.slice(0, 2);
  const previewStrip = thumbs.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0 6px;"><tr>${thumbs.map((d, i) => `
        <td width="48%" valign="top" style="padding:${i === 0 ? '0 6px 0 0' : '0 0 0 6px'};">
          <a href="${escHtml(demoUrl(siteOrigin, d))}" style="display:block;border:1px solid #ddd8cf;border-radius:8px;overflow:hidden;text-decoration:none;background:#f6f4ef;">
            <img src="${escHtml(absoluteImage(siteOrigin, d))}" width="260" height="137" alt="${escHtml(d.title)}" style="display:block;width:100%;height:auto;border:0;">
            <div style="padding:8px 10px;font-size:12.5px;font-weight:600;color:#1d1c1a;line-height:1.3;">${escHtml(d.title)}</div>
          </a>
        </td>`).join('')}</tr></table>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f6f4ef;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d1c1a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f6f4ef;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background:#ffffff;border:1px solid #ddd8cf;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:20px 22px;background:#161514;color:#eeebe5;border-bottom:4px solid #ff7a4d;">
              <div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#ff7a4d;">HTML-in-canvas experiments</div>
              <h1 style="margin:6px 0 0;font-size:22px;line-height:1.2;color:#ffffff;">Confirm your weekly digest subscription</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 22px;font-size:15px;line-height:1.6;">
              <p style="margin:0 0 12px;">Hi — thanks for signing up for updates from <strong>html-in-canvas.page</strong>.</p>
              <p style="margin:0 0 16px;">A quick heads-up on how the list works: this weekly email is <strong>automatically generated</strong> from new demos, updated findings and <a href="${escHtml(siteOrigin)}/elsewhere/" style="color:#d2491f;">/elsewhere/</a> finds added during the week. You'll get at most one email per week, and nothing at all in weeks when nothing changed.</p>
              <p style="margin:18px 0;">
                <a href="${escHtml(confirmUrl)}" style="display:inline-block;padding:12px 20px;border-radius:9px;background:#d2491f;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;">Confirm subscription</a>
              </p>
              <p style="margin:0 0 10px;font-size:13px;color:#6b6760;word-break:break-all;">Or open this link: <a href="${escHtml(confirmUrl)}" style="color:#d2491f;">${escHtml(confirmUrl)}</a></p>
              ${previewStrip}
              <p style="margin:16px 0 0;font-size:13.5px;color:#6b6760;">Have an experiment idea or a link for me to rebuild? Email <a href="mailto:${escHtml(ideasAddress)}" style="color:#d2491f;">${escHtml(ideasAddress)}</a> anytime.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 22px;background:#fbfaf7;border-top:1px solid #ddd8cf;font-size:12.5px;color:#6b6760;">
              Sent by Paul Kinlan (<a href="mailto:paul@html-in-canvas.page" style="color:#6b6760;">paul@html-in-canvas.page</a>). Didn't request this? Ignore it or <a href="${escHtml(unsubscribeUrl)}" style="color:#6b6760;">unsubscribe here</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    'Confirm your HTML-in-canvas weekly digest subscription',
    '',
    'This weekly update is automatically generated when new experiments, updated findings or /elsewhere/ links land on html-in-canvas.page.',
    'You will receive at most one email per week, and only if there are additions or changes.',
    '',
    `Confirm here: ${confirmUrl}`,
    '',
    `Got an experiment idea or demo to rebuild? Email ${ideasAddress}`,
    `Unsubscribe: ${unsubscribeUrl}`,
    '',
    'Paul Kinlan (paul@html-in-canvas.page)',
  ].join('\n');

  return {
    subject: 'Confirm your weekly HTML-in-canvas updates',
    html,
    text,
  };
}

export function buildWeeklyDigestEmail({
  siteOrigin,
  weekKey,
  weekLabel,
  newDemos = [],
  updatedDemos = [],
  newElsewhere = [],
  totalDemos = 0,
  overflowCount = 0,
  unsubscribeUrl,
  ideasAddress = 'ideas@html-in-canvas.page',
  isSample = false,
}) {
  const newShown = newDemos.slice(0, 8);
  const updatedShown = updatedDemos.slice(0, 4);
  const elsewhereShown = newElsewhere.slice(0, 6);

  const countBits = [];
  if (newDemos.length) countBits.push(`${newDemos.length} new demo${newDemos.length === 1 ? '' : 's'}`);
  if (updatedDemos.length) countBits.push(`${updatedDemos.length} updated`);
  if (newElsewhere.length) countBits.push(`${newElsewhere.length} spotted elsewhere`);
  const summaryLine = countBits.join(' · ') || 'Weekly highlights';

  const subject = `${isSample ? '[Test] ' : ''}HTML-in-canvas weekly (${weekLabel}): ${summaryLine}`;

  const newCardsHtml = newShown.length
    ? `
      <tr>
        <td style="padding:8px 0 10px;">
          <h2 style="margin:0;font-size:14px;font-family:ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:0.08em;color:#d2491f;">New experiments this week</h2>
        </td>
      </tr>
      ${newShown.map((d) => renderDemoCard(siteOrigin, d, 'New', '#d2491f')).join('')}`
    : '';

  const updatedCardsHtml = updatedShown.length
    ? `
      <tr>
        <td style="padding:10px 0 10px;">
          <h2 style="margin:0;font-size:14px;font-family:ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:0.08em;color:#1d1c1a;">Updated demos and findings</h2>
        </td>
      </tr>
      ${updatedShown.map((d) => renderDemoCard(siteOrigin, d, 'Updated', '#1d1c1a')).join('')}`
    : '';

  const moreBanner = overflowCount > 0
    ? `
      <tr>
        <td style="padding:0 0 18px 0;">
          <div style="background:#ffffff;border:1px solid #ddd8cf;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.5;color:#4a4742;">
            Plus <strong>${overflowCount} more</strong> new or updated pages this week. Browse all ${totalDemos} experiments in reverse chronological order on <a href="${escHtml(siteOrigin)}/all/" style="color:#d2491f;font-weight:600;">/all/</a>.
          </div>
        </td>
      </tr>`
    : '';

  const elsewhereHtml = elsewhereShown.length
    ? `
      <tr>
        <td style="padding:6px 0 18px 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#ffffff;border:1px solid #ddd8cf;border-radius:12px;padding:16px 18px;">
            <tr>
              <td>
                <h2 style="margin:0 0 10px;font-size:15px;font-family:ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:0.08em;color:#1d1c1a;">Spotted on /elsewhere/</h2>
                ${elsewhereShown.map((e) => `
                  <div style="padding:9px 0;border-top:1px solid #ece8df;">
                    <a href="${escHtml(e.url)}" style="font-weight:700;font-size:14.5px;color:#d2491f;text-decoration:none;">${escHtml(e.title)}</a>
                    ${e.by ? `<span style="font-size:12.5px;color:#6b6760;"> by ${escHtml(e.by)}</span>` : ''}
                    ${e.what || e.note ? `<p style="margin:4px 0 0;font-size:13.5px;line-height:1.45;color:#4a4742;">${escHtml(e.what || e.note)}</p>` : ''}
                  </div>`).join('')}
                <p style="margin:12px 0 0;font-size:13.5px;"><a href="${escHtml(siteOrigin)}/elsewhere/" style="color:#d2491f;font-weight:600;">See the full /elsewhere/ list &rarr;</a></p>
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f6f4ef;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d1c1a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f6f4ef;">
    <tr>
      <td align="center" style="padding:20px 10px 36px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;">
          <tr>
            <td style="padding:0 0 16px 0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#161514;color:#eeebe5;border-radius:14px;overflow:hidden;border-bottom:4px solid #ff7a4d;">
                <tr>
                  <td style="padding:22px 22px 20px;">
                    <div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#ff7a4d;">HTML-in-canvas · ${escHtml(weekKey)}</div>
                    <h1 style="margin:6px 0 8px;font-size:24px;line-height:1.15;color:#ffffff;">What changed on html-in-canvas.page</h1>
                    <p style="margin:0;font-size:14.5px;line-height:1.5;color:#cfc9be;">${escHtml(summaryLine)} · ${totalDemos} experiments live</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 16px 0;">
              <div style="background:#fbfaf7;border:1px solid #ddd8cf;border-left:4px solid #d2491f;border-radius:10px;padding:12px 15px;font-size:13.5px;line-height:1.5;color:#4a4742;">
                <strong>Automated digest notice:</strong> This email is automatically generated when new experiments or updates appear on <a href="${escHtml(siteOrigin)}/" style="color:#d2491f;">html-in-canvas.page</a>. It is sent from me (<strong>Paul Kinlan</strong>) at most once a week, and skipped in quiet weeks. Chrome 157+ shows the live canvas effects directly; other browsers render plain HTML.
              </div>
            </td>
          </tr>
          ${newCardsHtml}
          ${updatedCardsHtml}
          ${moreBanner}
          ${elsewhereHtml}
          <tr>
            <td style="padding:0 0 18px 0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#ffffff;border:1px solid #ddd8cf;border-radius:12px;padding:16px 18px;">
                <tr>
                  <td>
                    <h2 style="margin:0 0 6px;font-size:17px;color:#1d1c1a;">Got a UI trick, bug or demo idea for me to build?</h2>
                    <p style="margin:0 0 12px;font-size:14px;line-height:1.55;color:#4a4742;">Reply directly to this email or write to <a href="mailto:${escHtml(ideasAddress)}?subject=HTML-in-canvas%20demo%20idea" style="color:#d2491f;font-weight:600;">${escHtml(ideasAddress)}</a> with a link or short sketch. Submissions land straight in my inbox and queue for the next round of experiments.</p>
                    <a href="${escHtml(siteOrigin)}/subscribe/#ideas" style="display:inline-block;padding:8px 14px;border-radius:8px;border:1px solid #1d1c1a;color:#1d1c1a;font-size:13.5px;font-weight:600;text-decoration:none;">Send an idea online &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:6px 4px;font-size:12.5px;line-height:1.6;color:#6b6760;text-align:center;">
              Sent from Paul Kinlan &lt;paul@html-in-canvas.page&gt; ·
              <a href="${escHtml(siteOrigin)}/all/" style="color:#6b6760;">All demos</a> ·
              <a href="${escHtml(siteOrigin)}/feed.xml" style="color:#6b6760;">RSS feed</a> ·
              <a href="${escHtml(unsubscribeUrl)}" style="color:#d2491f;font-weight:600;">Unsubscribe</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const lines = [
    `HTML-in-canvas weekly (${weekKey}): ${summaryLine}`,
    '',
    'Automated weekly digest from Paul Kinlan (paul@html-in-canvas.page). Generated from changes on html-in-canvas.page, sent at most once a week.',
    '',
  ];
  if (newShown.length) {
    lines.push('NEW EXPERIMENTS THIS WEEK', '-------------------------');
    for (const d of newShown) {
      lines.push(`* ${d.title} (${demoUrl(siteOrigin, d)})`);
      if (d.blurb) lines.push(`  ${d.blurb}`);
      if (d.result) lines.push(`  What I found: ${d.result}`);
      lines.push('');
    }
  }
  if (updatedShown.length) {
    lines.push('UPDATED EXPERIMENTS', '-------------------');
    for (const d of updatedShown) {
      lines.push(`* ${d.title} (${demoUrl(siteOrigin, d)})`);
      if (d.blurb) lines.push(`  ${d.blurb}`);
      lines.push('');
    }
  }
  if (overflowCount > 0) {
    lines.push(`Plus ${overflowCount} more additions/updates: ${siteOrigin}/all/`, '');
  }
  if (elsewhereShown.length) {
    lines.push('SPOTTED ON /ELSEWHERE/', '----------------------');
    for (const e of elsewhereShown) {
      lines.push(`* ${e.title}${e.by ? ` by ${e.by}` : ''} — ${e.url}`);
    }
    lines.push('');
  }
  lines.push(
    `Send demo ideas directly by replying or emailing ${ideasAddress} (${siteOrigin}/subscribe/#ideas).`,
    '',
    `Browse everything: ${siteOrigin}/all/`,
    `RSS feed: ${siteOrigin}/feed.xml`,
    `Unsubscribe: ${unsubscribeUrl}`,
  );

  return { subject, html, text: lines.join('\n') };
}
