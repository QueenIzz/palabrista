// The Claude connector runs as a Supabase function, which can only ship files inside its own
// folder. This copies the connector's logic and the app modules it uses (all DOM-free) into
// supabase/functions/palabrista-mcp/app/, keeping their relative paths so the imports still line up.
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const out = join(root, 'supabase/functions/palabrista-mcp/app');

// Follow the imports from logic.js so a new one is never forgotten.
const files = new Set();
const follow = (file) => {
  if (files.has(file)) return;
  files.add(file);
  for (const m of readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) follow(join(dirname(file), m[1]));
};
follow(join(src, 'connector/logic.js'));

rmSync(out, { recursive: true, force: true });
for (const file of files) {
  const to = join(out, file.slice(src.length + 1));
  mkdirSync(dirname(to), { recursive: true });
  cpSync(file, to);
}
console.log(`Copied ${files.size} modules to ${out}`);
