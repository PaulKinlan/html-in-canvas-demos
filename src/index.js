// Worker entry. Static files in ./public are served by Workers static assets
// unless a route is matched by run_worker_first (/admin, /api/*, /xrpc/*, /oauth/*,
// /.well-known/did.json, /.well-known/atproto-did, /_fabric) or falls through.
// Keep this file a thin router: each area owns its own module.
import { Room, handleCrossContextApi } from './cross-context.js';
import { handleReports } from './reports.js';
import { handleNewsletterApi } from './newsletter.js';
import { handleAdmin } from './admin.js';
import { handleInboundEmail } from './inbound.js';
import { runWeeklyDigest } from './digest.js';
import { runBlueskyPublish } from './bluesky.js';
import { handleAtprotoPublic, isAtprotoPublicPath, getDomainDid } from './atproto-oauth.js';
import { AtprotoPds } from './pds-do.js';
import { handleFabricRoutes } from './fabric-site.js';

const WEEKLY_DIGEST_CRON = '0 9 * * 1';

export { Room, AtprotoPds };

// The self-hosted micro-PDS (src/pds-do.js): one repo, did:web:<site hostname>.
const pdsStub = (env) => env.ATPROTO_PDS.getByName('primary');

async function handlePdsPublic(request, env, url) {
  const p = url.pathname;
  if (p === '/.well-known/atproto-did') {
    // An explicit override DID (ATPROTO_DID var or the /admin/ setting, used with an external account) wins;
    // otherwise the domain handle resolves to the self-hosted PDS's did:web.
    let override = null;
    try {
      override = (await getDomainDid(env)).did;
    } catch {}
    if (override || !env.ATPROTO_PDS) return handleAtprotoPublic(request, env, url);
  }
  if (!env.ATPROTO_PDS) {
    return Response.json({ error: 'NotFound', message: 'No ATProto PDS is bound to this deployment' }, { status: 404, headers: { 'access-control-allow-origin': '*' } });
  }
  return pdsStub(env).fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    // Public ATProto OAuth client metadata/JWKS and domain-handle DID (open CORS, no admin auth).
    if (p === '/.well-known/atproto-did' || p === '/.well-known/did.json' || p.startsWith('/xrpc/')) {
      return handlePdsPublic(request, env, url);
    }
    if (isAtprotoPublicPath(p)) return handleAtprotoPublic(request, env, url);
    // The Fabric protocol, and Paul's page for it at /admin/fabric.
    const fabric = await handleFabricRoutes(request, env, url);
    if (fabric) return fabric;
    if (p === '/admin' || p.startsWith('/admin/') || p === '/api/admin' || p.startsWith('/api/admin/')) {
      return handleAdmin(request, env, ctx, url);
    }
    if (p.startsWith('/api/newsletter/') || p === '/api/ideas') {
      return handleNewsletterApi(request, env, ctx, url);
    }
    if (p.startsWith('/api/x/')) return handleCrossContextApi(request, env, ctx, url);
    if (p === '/api/reports' || p.startsWith('/api/reports/')) return handleReports(request, env, ctx, url);
    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    // Two crons (wrangler.jsonc): weekly digest and the twice-daily Bluesky publisher (10:15 and 18:15 UTC).
    // A trigger without a cron string (manual/test) runs both.
    const cron = controller?.cron || '';
    if (!cron || cron === WEEKLY_DIGEST_CRON) {
      ctx.waitUntil(runWeeklyDigest(env, { kind: 'weekly' }));
    }
    if (!cron || cron !== WEEKLY_DIGEST_CRON) {
      ctx.waitUntil(
        runBlueskyPublish(env, { trigger: 'cron' })
          .then((res) => console.log(JSON.stringify({ src: 'bluesky', event: 'cron-run', cron, result: res })))
          .catch((err) => console.error(JSON.stringify({ src: 'bluesky', event: 'cron-error', cron, error: String(err?.stack || err) }))),
      );
    }
  },

  async email(message, env, ctx) {
    await handleInboundEmail(message, env, ctx);
  },
};
