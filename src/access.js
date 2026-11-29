// Zero-dependency Cloudflare Access JWT verifier + timing-safe admin token gate
// for /admin/ and /api/admin/* routes.

import { constantTimeEqual } from './db.js';

const jwksCache = new Map(); // kid -> { fetchedAt, key }
let jwksFetchedAt = 0;

function b64UrlToBytes(str) {
  const clean = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

async function getJwkKey(teamDomain, kid, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && kid && jwksCache.has(kid) && now - jwksFetchedAt < 10 * 60 * 1000) {
    return jwksCache.get(kid);
  }
  const resp = await fetch(`${teamDomain}/cdn-cgi/access/certs`, { cf: { cacheTtl: 300 } });
  if (!resp.ok) throw new Error(`Failed to fetch Access certs (${resp.status})`);
  const data = await resp.json();
  jwksFetchedAt = now;
  for (const jwk of data.keys || []) {
    if (jwk.kty !== 'RSA' || !jwk.kid) continue;
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    jwksCache.set(jwk.kid, cryptoKey);
  }
  return jwksCache.get(kid) || null;
}

export async function verifyAccessJwt(token, env) {
  if (!token || !env.ACCESS_AUD || !env.ACCESS_TEAM) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64UrlToBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64UrlToBytes(parts[1])));
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;

  const teamDomain = env.ACCESS_TEAM.startsWith('http')
    ? env.ACCESS_TEAM.replace(/\/$/, '')
    : `https://${env.ACCESS_TEAM}.cloudflareaccess.com`;

  let key = await getJwkKey(teamDomain, header.kid, false);
  if (!key) key = await getJwkKey(teamDomain, header.kid, true);
  if (!key) return null;

  const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const sig = b64UrlToBytes(parts[2]);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signedData);
  if (!valid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== teamDomain) return null;
  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audList.includes(env.ACCESS_AUD)) return null;
  if (typeof payload.exp !== 'number' || nowSec >= payload.exp) return null;
  if (typeof payload.nbf === 'number' && nowSec < payload.nbf) return null;

  const allowedEmail = String(env.ADMIN_EMAIL || 'paul.kinlan@gmail.com').trim().toLowerCase();
  const userEmail = String(payload.email || '').trim().toLowerCase();
  if (!userEmail || userEmail !== allowedEmail) return null;
  return { email: userEmail, via: 'cloudflare-access' };
}

export async function authenticateAdmin(request, env) {
  // 1. Cloudflare Access JWT (header or cookie set by Cloudflare Access edge).
  const jwt =
    request.headers.get('cf-access-jwt-assertion') ||
    readCookie(request.headers.get('cookie'), 'CF_Authorization');
  if (jwt) {
    try {
      const user = await verifyAccessJwt(jwt, env);
      if (user) return user;
    } catch {
      return null;
    }
  }

  // 2. Optional ADMIN_TOKEN secret for CLI / test automation.
  if (env.ADMIN_TOKEN) {
    const auth = request.headers.get('authorization') || '';
    if (auth.startsWith('Bearer ')) {
      const tok = auth.slice(7).trim();
      if (await constantTimeEqual(tok, env.ADMIN_TOKEN)) {
        return { email: env.ADMIN_EMAIL || 'paul.kinlan@gmail.com', via: 'admin-token' };
      }
    }
  }

  // 3. Explicit local dev bypass only on localhost when DEV_ADMIN_BYPASS=1 is set.
  if (env.DEV_ADMIN_BYPASS === '1') {
    const url = new URL(request.url);
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
      return { email: env.ADMIN_EMAIL || 'paul.kinlan@gmail.com', via: 'local-dev' };
    }
  }

  return null;
}
