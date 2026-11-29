// Publish only the static screening client, not research files or the local relay server.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const destination = path.join(root, 'web/public/bid-assistant');
await rm(destination, { recursive: true, force: true });
await mkdir(path.join(destination, 'data'), { recursive: true });
for (const entry of ['index.html', 'app.js', 'styles.css', 'lib', 'packs', 'rules', 'vendor', 'data/data.js', 'data/regions.js', 'data/bundles']) {
  await cp(path.join(root, 'bid-assistant', entry), path.join(destination, entry), { recursive: true });
}
const index = path.join(destination, 'index.html');
await writeFile(index, (await readFile(index, 'utf8')).replace('<head>', '<head>\n<meta name="davapprove-managed-bids">'));
console.log('Bid assessment assets prepared for the web workspace.');
