// Part of `npm run build` (tools/site/build.mjs calls build() below).
//
// Writes the source snapshot that /_fabric/source serves (src/fabric.ts) to
// public/_fabric-source/. It holds the text files Git tracks and is not
// committed. Test it with: node --test tools/fabric/test.mjs
import { access } from 'node:fs/promises';
import path from 'node:path';
import { repoRoot } from '../site/pages.mjs';
import { buildFabricSnapshot } from './snapshot.mjs';

export async function build() {
  if (!(await access(path.join(repoRoot, '.git')).then(() => true, () => false))) return 'public/_fabric-source: skipped, not a Git checkout';
  buildFabricSnapshot(repoRoot, path.join(repoRoot, 'public/_fabric-source'));
}
