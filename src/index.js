// Worker entry. Static files in ./public are served by Workers static assets
// unless a route is matched by run_worker_first (/admin, /api/*) or falls through.
// Keep this file a thin router: each area owns its own module.
import { Room, handleCrossContextApi } from './cross-context.js';
import { handleReports } from './reports.js';
import { handleNewsletterApi } from './newsletter.js';
import { handleAdmin } from './admin.js';
import { handleInboundEmail } from './inbound.js';
import { runWeeklyDigest } from './digest.js';

export { Room };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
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
    ctx.waitUntil(runWeeklyDigest(env, { kind: 'weekly' }));
  },

  async email(message, env, ctx) {
    await handleInboundEmail(message, env, ctx);
  },
};
