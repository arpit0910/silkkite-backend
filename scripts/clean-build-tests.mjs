import { readdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const directory = fileURLToPath(new URL('../dist/', import.meta.url));
let removed = 0;
async function clean(path) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const target = join(path, entry.name);
    if (entry.isDirectory()) await clean(target);
    else if (/\.(test|spec)\.(js(?:\.map)?|d\.ts(?:\.map)?)$/.test(entry.name)) {
      await unlink(target); removed++;
    }
  }
}
await clean(directory);
console.log(`Removed ${removed} compiled test artifacts from dist/.`);
