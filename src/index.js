// Worker entry. Static files in ./public are served by Workers static assets
// unless a route is matched by run_worker_first (/admin, /api/*, /oauth/*,
// /.well-known/atproto-did) or falls through.
// Keep this file a thin router: each area owns its own module.
import { Room, handleCrossContextApi } from './cross-context.js';
import { handleReports } from './reports.js';
import { handleNewsletterApi } from './newsletter.js';
import { handleAdmin } from './admin.js';
import { handleInboundEmail } from './inbound.js';
import { runWeeklyDigest } from './digest.js';
import { runBlueskyPublish } from './bluesky.js';
import { handleAtprotoPublic, isAtprotoPublicPath } from './atproto-oauth.js';

const WEEKLY_DIGEST_CRON = '0 9 * * 1';

export { Room };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    // Public ATProto OAuth client metadata/JWKS and domain-handle DID (open CORS, no admin auth).
    if (isAtprotoPublicPath(p)) return handleAtprotoPublic(request, env, url);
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
    // Two crons (wrangler.jsonc): weekly digest and the 2-hourly Bluesky publisher.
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
