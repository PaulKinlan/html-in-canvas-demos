// The site's Fabric address, /_fabric: the source it runs, and a place to leave a
// change or a message. fabric.ts is the protocol; this is what the site says in it
// and where it is kept (fabric_* tables in the REPORTS database, which it makes).
// Paul reads and answers at /admin/fabric. See docs/fabric.md.
import { authenticateAdmin } from './access.js';
import { sendEmailViaBinding } from './digest.js';
import { fabricOwnerPage, handleFabric, isFabricPath } from './fabric.ts';

const OWNER_PATH = '/admin/fabric';

const SITE = {
  name: 'HTML in canvas',
  about: 'HTML in canvas is a set of experiments with the HTML-in-canvas API, each with its code and live checks.',
  licence: 'Apache-2.0',
  fork: `Run your own copy of HTML in canvas (Apache-2.0)

  git clone https://github.com/PaulKinlan/html-in-canvas-demos
  cd html-in-canvas-demos
  npm install
  npm run dev

The experiments need a Chromium that has the API: https://html-in-canvas.page/start/ says how to turn it on.
To deploy it to your own Cloudflare account, change these in wrangler.jsonc, then run npx wrangler deploy --env="":
  - name: your Worker's name
  - d1_databases: the name and id from "npx wrangler d1 create <name>"
  - vars: your own address, mail settings and Cloudflare Access team
  - triggers: remove the crons`,
  data: {
    description: 'A feed with an item for every experiment: its question, its answer and what I measured.',
    links: { feed: '/feed.xml', plan: '/chrome-apis/plan.md' },
  },
  examplePath: 'src/index.js',
};

const host = (request, env, url) => ({
  db: env.REPORTS,
  asset: (path) => env.ASSETS.fetch(new URL(`/_fabric-source/${path}`, url.origin)),
  peer: request.headers.get('cf-connecting-ip'),
  ownerPath: OWNER_PATH,
  // For Paul's agents at /_fabric/admin/mcp: an Access application apart from the one on /admin/.
  access: {
    ACCESS_TEAM_DOMAIN: `${env.ACCESS_TEAM}.cloudflareaccess.com`,
    ACCESS_AUD: env.FABRIC_ACCESS_AUD,
  },
  notify: (subject, text) =>
    sendEmailViaBinding(env, {
      to: env.ADMIN_EMAIL,
      from: { email: env.MAIL_FROM, name: env.MAIL_FROM_NAME },
      subject,
      text,
    }),
});

/** The answer to a request for /_fabric or its owner page; null when it is for something else. */
export async function handleFabricRoutes(request, env, url) {
  if (!env.REPORTS) return null;
  if (isFabricPath(url.pathname)) return handleFabric(request, SITE, host(request, env, url));
  // Anyone who isn't signed in gets the admin area's own refusal (src/admin.js).
  const paul = url.pathname === OWNER_PATH && (await authenticateAdmin(request, env));
  if (!paul) return null;
  const who = { role: 'owner', name: paul.email };
  return fabricOwnerPage(request, SITE, host(request, env, url), who);
}
