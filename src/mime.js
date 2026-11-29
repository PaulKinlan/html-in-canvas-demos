// Lightweight zero-dependency RFC 5322 & MIME parser for inbound Worker emails.
// Handles unfolded headers, RFC 2047 encoded words, nested multiparts,
// quoted-printable, base64, charset decoding, attachment listing and URL extraction.

function decodeBytes(bytes, charset = 'utf-8') {
  const cs = String(charset || 'utf-8').trim().replace(/^["']|["']$/g, '').toLowerCase();
  try {
    return new TextDecoder(cs === 'us-ascii' ? 'utf-8' : cs).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

export function decodeRfc2047(text) {
  return String(text || '').replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, charset, enc, data) => {
    try {
      if (enc.toUpperCase() === 'B') {
        const bin = atob(data.replace(/\s+/g, ''));
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        return decodeBytes(bytes, charset);
      }
      const qp = data.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (__, hex) => String.fromCharCode(parseInt(hex, 16)));
      const bytes = Uint8Array.from(qp, (c) => c.charCodeAt(0));
      return decodeBytes(bytes, charset);
    } catch {
      return data;
    }
  });
}

function splitHeadersAndBody(rawStr) {
  const m = /\r?\n\r?\n/.exec(rawStr);
  if (!m) return { headerBlock: rawStr, bodyBlock: '' };
  return {
    headerBlock: rawStr.slice(0, m.index),
    bodyBlock: rawStr.slice(m.index + m[0].length),
  };
}

export function parseHeaders(headerBlock) {
  const unfolded = String(headerBlock || '').replace(/\r?\n[ \t]+/g, ' ');
  const map = new Map();
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const name = line.slice(0, idx).trim().toLowerCase();
    const val = decodeRfc2047(line.slice(idx + 1).trim());
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(val);
  }
  return map;
}

function headerFirst(map, key) {
  return map.get(key.toLowerCase())?.[0] || '';
}

function parseContentType(raw) {
  const val = String(raw || 'text/plain; charset=utf-8');
  const [mimePart, ...paramParts] = val.split(';');
  const mime = mimePart.trim().toLowerCase() || 'text/plain';
  const params = {};
  const joined = paramParts.join(';');
  for (const m of joined.matchAll(/([a-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^;\s]+))/gi)) {
    params[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return { mime, params };
}

function decodeQuotedPrintable(text, charset) {
  const normalized = String(text || '').replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(normalized.slice(i + 1, i + 3))) {
      bytes.push(parseInt(normalized.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(normalized.charCodeAt(i) & 0xff);
    }
  }
  return decodeBytes(new Uint8Array(bytes), charset);
}

function decodeBody(rawBody, cte, charset, isBinary = false) {
  const enc = String(cte || '').trim().toLowerCase();
  if (enc === 'base64') {
    try {
      const clean = rawBody.replace(/\s+/g, '');
      const bin = atob(clean);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return isBinary ? bytes : decodeBytes(bytes, charset);
    } catch {
      return isBinary ? new Uint8Array() : rawBody;
    }
  }
  if (isBinary) return new TextEncoder().encode(rawBody);
  if (enc === 'quoted-printable') return decodeQuotedPrintable(rawBody, charset);
  if (charset && !/utf-?8|us-ascii/i.test(charset)) {
    const bytes = Uint8Array.from(rawBody, (c) => c.charCodeAt(0) & 0xff);
    return decodeBytes(bytes, charset);
  }
  return rawBody;
}

function walkPart(rawPart, depth, state) {
  if (depth > 8) return;
  const { headerBlock, bodyBlock } = splitHeadersAndBody(rawPart);
  const headers = parseHeaders(headerBlock);
  const ct = parseContentType(headerFirst(headers, 'content-type'));
  const cte = headerFirst(headers, 'content-transfer-encoding');
  const disp = headerFirst(headers, 'content-disposition');

  if (ct.mime.startsWith('multipart/') && ct.params.boundary) {
    const bnd = ct.params.boundary;
    const marker = `--${bnd}`;
    const chunks = bodyBlock.split(marker);
    for (let i = 1; i < chunks.length; i++) {
      let chunk = chunks[i];
      if (chunk.startsWith('--')) break; // closing boundary
      chunk = chunk.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      if (chunk) walkPart(chunk, depth + 1, state);
    }
    return;
  }

  const filename = /filename\*?=(?:"([^"]*)"|([^;\s]+))/i.exec(disp)?.[1] || ct.params.name || '';
  const isAttachment = /\battachment\b/i.test(disp) || (filename && !ct.mime.startsWith('text/'));
  if (isAttachment) {
    const bytes = decodeBody(bodyBlock, cte, ct.params.charset, true);
    state.attachments.push({
      filename: decodeRfc2047(filename || 'attachment'),
      type: ct.mime,
      size: bytes.byteLength,
    });
    return;
  }

  if (ct.mime === 'text/plain') {
    const txt = decodeBody(bodyBlock, cte, ct.params.charset || 'utf-8', false);
    state.textParts.push(txt);
  } else if (ct.mime === 'text/html') {
    const html = decodeBody(bodyBlock, cte, ct.params.charset || 'utf-8', false);
    state.htmlParts.push(html);
  }
}

export function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractUrls(text) {
  const seen = new Set();
  const out = [];
  for (const m of String(text || '').matchAll(/https?:\/\/[^\s<>"')]+/gi)) {
    const cleaned = m[0].replace(/[.,;:!?)]+$/, '');
    try {
      const u = new URL(cleaned);
      if (!seen.has(u.href)) {
        seen.add(u.href);
        out.push(u.href);
      }
    } catch {}
  }
  return out.slice(0, 20);
}

export function parseFromHeader(raw) {
  const decoded = decodeRfc2047(raw || '');
  const m = /^(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(decoded);
  if (m) {
    return {
      name: m[1].trim().replace(/^["']|["']$/g, ''),
      email: m[2].trim().toLowerCase(),
    };
  }
  const email = /([^\s<>]+@[^\s<>]+)/.exec(decoded)?.[1]?.toLowerCase() || '';
  return { name: '', email };
}

export async function parseRawEmail(rawBuffer) {
  const rawStr = new TextDecoder('utf-8', { fatal: false }).decode(rawBuffer);
  const { headerBlock } = splitHeadersAndBody(rawStr);
  const headers = parseHeaders(headerBlock);
  const state = { textParts: [], htmlParts: [], attachments: [] };
  walkPart(rawStr, 0, state);

  const textBody = state.textParts.join('\n\n').trim() || stripHtmlToText(state.htmlParts.join('\n'));
  const htmlExcerpt = state.htmlParts.length ? stripHtmlToText(state.htmlParts.join('\n')).slice(0, 800) : '';
  const urls = extractUrls(`${textBody}\n${state.htmlParts.join('\n')}`);
  const fromHeader = parseFromHeader(headerFirst(headers, 'from'));

  return {
    subject: headerFirst(headers, 'subject') || '(no subject)',
    fromHeader,
    messageId: headerFirst(headers, 'message-id'),
    inReplyTo: headerFirst(headers, 'in-reply-to'),
    autoSubmitted: headerFirst(headers, 'auto-submitted'),
    precedence: headerFirst(headers, 'precedence'),
    textBody: textBody.slice(0, 20000),
    htmlExcerpt,
    urls,
    attachments: state.attachments.slice(0, 10),
  };
}
