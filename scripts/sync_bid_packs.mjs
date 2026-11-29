import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));

// Bundle only the current county revisions into the server build.
const { default: manifest } = await import('../bid-assistant/data/regions.js');
const imports = Object.values(manifest.regions).map(({ url }, i) =>
  `import pack${i} from '../../bid-assistant/${url}' with { type: 'json' };`);
await writeFile(path.join(root, 'web/worker/packs.generated.mjs'),
  imports.join('\n') + '\nexport default [' + imports.map((_, i) => 'pack' + i).join(', ') + '];\n');
