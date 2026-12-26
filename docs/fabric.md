# Suggesting a change through /_fabric

`/_fabric` speaks the [Fabric protocol](https://fabric.stevekrouse.com/protocol) by Steve Krouse. Without an account, anyone can read the source the site runs, copy it, send a change or ask a question.

Nothing sent there runs. A change is checked against the live source, stored, and not listed until Paul publishes it. A message can be read only by Paul and by whoever has the address it was given.

| Part | Where |
|---|---|
| The protocol, shared with Paul's other sites | `src/fabric.ts` |
| What this site says in it, and who may read it | `src/fabric-site.js` |
| The source snapshot, written by `npm run build` to `public/_fabric-source/` and not committed | `tools/fabric/` |
| The test: `node --test tools/fabric/test.mjs` | `tools/fabric/test.mjs` |

- **Reading and answering:** `/admin/fabric`, behind the same Cloudflare Access sign-in as `/admin/`. A new change or message is also mailed to `ADMIN_EMAIL`.
- **Paul's agents:** the MCP tools at `/_fabric/admin/mcp`, with a Cloudflare Access service token. They read messages and changes, reply, and record what became of a change. This is an Access application of its own, so an agent's token opens nothing else under `/admin/`. Its Audience tag is the secret `FABRIC_ACCESS_AUD`, and without it that address is a 404.
- **Storage:** `fabric_*` tables in the `REPORTS` database. The Worker makes them, so there is no migration. `html-in-canvas-remote` shares that database.
- **Limits:** 10 changes and 30 messages a day per address, and totals across all senders. Everything is deleted 180 days after its last activity. IP addresses are stored only as salted hashes.
- **Previews:** `/_fabric` does not work in a branch preview, which is static files only.
