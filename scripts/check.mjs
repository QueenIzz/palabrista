// Zero-token pre-flight check for Palabrista.
// Runs unit tests plus repo invariants: extension config parity, build:mcp freshness,
// secret/footgun scans, and (when git is available) sw.js VERSION bump reminder.
// Usage: node scripts/check.mjs [--base main] [--strict] [--skip-tests]

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const norm = (s) => s.replace(/\r\n/g, '\n');

/** Extract relative ES module import/export specifiers, including side-effect `import './x.js'`. */
export function extractLocalImports(source) {
  const specs = [];
  const re = /^\s*(?:(?:import|export)\s[^'"]*?from\s+|import\s+)['"](\.[^'"]+)['"]/gm;
  for (const m of source.matchAll(re)) specs.push(m[1]);
  return specs;
}

/** Walk the local ES module import graph starting at `entryFile` (throws if `strict` and a target is missing). */
export function collectLocalGraph(entryFile, { strict = false } = {}) {
  const files = new Set();
  const follow = (file) => {
    if (files.has(file)) return;
    if (!existsSync(file)) {
      if (strict) throw new Error(`Missing imported module: ${file}`);
      return;
    }
    files.add(file);
    for (const spec of extractLocalImports(readFileSync(file, 'utf8'))) {
      follow(join(dirname(file), spec));
    }
  };
  follow(entryFile);
  return files;
}

/** Return true if a repo-relative path is a cached app/static file requiring a sw.js VERSION bump on deploy. */
export function isCachedAppFile(relPath) {
  const clean = relPath.replace(/\\/g, '/');
  return /^(index\.html|spotify\.html|app\.css|manifest\.webmanifest|icons\/|vendor\/|src\/(app|data|model|sync)\/|data\/)/.test(clean);
}

/** Parse `const VERSION = '...'` from sw.js source. */
export function parseSwVersion(swSource) {
  return swSource?.match(/const\s+VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1] ?? null;
}

/**
 * Find line numbers where `.replaceChildren(...)` is called with conditional arguments
 * (`&&` or `? ... : null/false/undefined`), handling nested parentheses like `h('a')`.
 */
export function findConditionalReplaceChildren(source) {
  const hits = [];
  const callRe = /\.\s*replaceChildren\s*\(/g;
  for (const m of source.matchAll(callRe)) {
    const startIdx = m.index + m[0].length;
    let depth = 1;
    let i = startIdx;
    let quote = null;
    while (i < source.length && depth > 0) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '\'' || ch === '"' || ch === '`') {
        quote = ch;
      } else if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        depth--;
      }
      i++;
    }
    const argsText = source.slice(startIdx, depth === 0 ? i - 1 : i);
    // Strip single-, double-, and backtick-quoted string literals so literal '&&' text doesn't false-positive.
    const stripped = argsText
      .replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""')
      .replace(/`(?:\\.|[^`\\])*`/g, '""');
    // Look for top-level conditional arguments (depth 0 relative to replaceChildren parens)
    let argDepth = 0;
    let topLevel = '';
    for (let j = 0; j < stripped.length; j++) {
      const c = stripped[j];
      if (c === '(' || c === '[' || c === '{') argDepth++;
      else if (c === ')' || c === ']' || c === '}') argDepth = Math.max(0, argDepth - 1);
      else if (argDepth === 0) topLevel += c;
    }
    if (/&&|\?\s*(?:null|false|undefined)\b|\?[^?:]*:\s*(?:null|false|undefined)\b/.test(topLevel)) {
      const line = source.slice(0, m.index).split(/\r?\n/).length;
      hits.push(line);
    }
  }
  return hits;
}

const SECRET_PATTERNS = [
  { name: 'Supabase secret key', re: /\bsb_secret_[A-Za-z0-9_-]{20,}\b/ },
  { name: 'Supabase service_role assignment', re: /service_role\s*['":=]\s*['"][A-Za-z0-9._-]{20,}/i },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'OpenAI API key', re: /\bsk-proj-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'Google API key', re: /\bAIzaSy[A-Za-z0-9_-]{30,}\b/ },
  { name: 'GitHub token', re: /\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/ },
  { name: 'Supabase PAT', re: /\bsbp_[A-Za-z0-9]{20,}\b/ },
];

/** Scan text for leaked secret tokens or JWTs whose payload has `"role":"service_role"`. */
export function findSecrets(source) {
  const hits = [];
  for (const pat of SECRET_PATTERNS) {
    if (pat.re.test(source)) hits.push(pat.name);
  }
  // Decode any JWT payload and check for Supabase service_role (handles all base64 alignments)
  const jwtRe = /\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}\b/g;
  for (const m of source.matchAll(jwtRe)) {
    try {
      const payload = Buffer.from(m[1], 'base64url').toString('utf8');
      if (/"role"\s*:\s*"service_role"/i.test(payload)) {
        hits.push('Supabase service_role JWT');
        break;
      }
    } catch {
      // Ignore malformed base64url
    }
  }
  return hits;
}

export function runCheck(argv = process.argv.slice(2)) {
  const strict = argv.includes('--strict');
  const skipTests = argv.includes('--skip-tests');
  const baseIdx = argv.indexOf('--base');
  const baseRef = baseIdx !== -1 && argv[baseIdx + 1] ? argv[baseIdx + 1] : 'main';

  let failures = 0;
  let warnings = 0;

  const ok = (msg) => console.log(`  [OK]   ${msg}`);
  const warn = (msg) => {
    warnings++;
    console.log(`  [WARN] ${msg}`);
  };
  const fail = (msg) => {
    failures++;
    console.error(`  [FAIL] ${msg}`);
  };

  console.log('Palabrista pre-flight check\n');

  // 1. Unit tests
  if (!skipTests) {
    console.log('1. Running npm test...');
    const res = spawnSync(process.execPath, ['--test', 'test/**/*.test.mjs'], {
      cwd: root,
      stdio: 'inherit',
    });
    if (res.status === 0) ok('All unit tests passed');
    else fail(`Unit tests exited with code ${res.status ?? 1}`);
    console.log('');
  }

  // 2. extension/config.js === src/sync/config.js
  console.log('2. Checking repo invariants...');
  {
    const syncCfg = join(root, 'src/sync/config.js');
    const extCfg = join(root, 'extension/config.js');
    if (!existsSync(syncCfg) || !existsSync(extCfg)) {
      fail('Missing src/sync/config.js or extension/config.js');
    } else if (norm(readFileSync(syncCfg, 'utf8')) === norm(readFileSync(extCfg, 'utf8'))) {
      ok('extension/config.js matches src/sync/config.js');
    } else {
      fail('extension/config.js differs from src/sync/config.js');
    }
  }

  // 3. supabase/functions/palabrista-mcp/app/ freshness
  {
    const srcDir = join(root, 'src');
    const outDir = join(root, 'supabase/functions/palabrista-mcp/app');
    const logicFile = join(srcDir, 'connector/logic.js');
    if (existsSync(logicFile)) {
      const files = collectLocalGraph(logicFile);
      const stale = [];
      for (const file of files) {
        const rel = relative(srcDir, file);
        const built = join(outDir, rel);
        if (!existsSync(built) || norm(readFileSync(file, 'utf8')) !== norm(readFileSync(built, 'utf8'))) {
          stale.push(rel.replace(/\\/g, '/'));
        }
      }
      if (stale.length === 0) {
        ok(`palabrista-mcp build is up to date (${files.size} modules)`);
      } else {
        const msg = `palabrista-mcp build is stale (${stale.join(', ')}). Run: npm run build:mcp`;
        if (strict) fail(msg);
        else warn(msg);
      }
    }
  }

  // 4. Static footgun & secret scan
  {
    const walk = (dir, out = []) => {
      if (!existsSync(dir)) return out;
      for (const entry of readdirSync(dir)) {
        if (entry === 'node_modules' || entry === '.git' || entry === '.temp') continue;
        const full = join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) walk(full, out);
        else out.push(full);
      }
      return out;
    };

    // Footgun: conditional children passed to replaceChildren(...) print "null"/"false"
    const appFiles = walk(join(root, 'src/app')).filter((f) => f.endsWith('.js'));
    const badReplace = [];
    for (const file of appFiles) {
      const rel = relative(root, file).replace(/\\/g, '/');
      if (rel === 'src/app/ui.js') continue;
      for (const line of findConditionalReplaceChildren(readFileSync(file, 'utf8'))) {
        badReplace.push(`${rel}:${line}`);
      }
    }
    if (badReplace.length === 0) {
      ok('No conditional replaceChildren() footguns found in src/app');
    } else {
      warn(`Conditional replaceChildren() found at ${badReplace.join(', ')} — use fill() from src/app/ui.js`);
    }

    // Secret scan across repo source, tests, docs, and agent configs (public repo)
    const scanRoots = ['src', 'extension', 'scripts', 'supabase', 'docs', 'test', '.agents', '.claude'];
    const rootDocs = readdirSync(root)
      .filter((f) => /\.(md|html|css|js|mjs|json)$/i.test(f) && f !== 'package-lock.json')
      .map((f) => join(root, f))
      .filter((f) => statSync(f).isFile());
    const scanFiles = [
      ...scanRoots.flatMap((d) => walk(join(root, d))),
      ...rootDocs,
    ].filter((f) => /\.(js|mjs|ts|html|css|json|md|sql|txt)$/i.test(f));

    const secretHits = [];
    for (const file of scanFiles) {
      const rel = relative(root, file).replace(/\\/g, '/');
      if (rel === 'scripts/check.mjs' || rel === 'test/check.test.mjs') continue;
      for (const hit of findSecrets(readFileSync(file, 'utf8'))) {
        secretHits.push(`${rel} (${hit})`);
      }
    }
    if (secretHits.length === 0) {
      ok('No leaked API keys or secret tokens detected');
    } else {
      fail(`Potential secrets detected: ${secretHits.join(', ')}`);
    }
  }

  // 5. Git-based sw.js VERSION bump check (committed, working tree, and untracked files)
  {
    const git = (...gitArgs) =>
      spawnSync('git', gitArgs, { cwd: root, encoding: 'utf8' });

    const inRepo = git('rev-parse', '--is-inside-work-tree');
    if (inRepo.status !== 0) {
      warn('Git metadata unavailable in this environment — skipped sw.js VERSION diff check');
    } else {
      const hasBase = git('rev-parse', '--verify', baseRef).status === 0;
      const changed = new Set();
      if (hasBase) {
        const committed = git('diff', '--name-only', `${baseRef}...HEAD`);
        if (committed.status === 0) {
          committed.stdout.split(/\r?\n/).filter(Boolean).forEach((f) => changed.add(f));
        }
      }
      const working = git('diff', '--name-only', 'HEAD');
      if (working.status === 0) {
        working.stdout.split(/\r?\n/).filter(Boolean).forEach((f) => changed.add(f));
      }
      const untracked = git('ls-files', '--others', '--exclude-standard');
      if (untracked.status === 0) {
        untracked.stdout.split(/\r?\n/).filter(Boolean).forEach((f) => changed.add(f));
      }

      const appTouched = [...changed].filter(isCachedAppFile);

      if (appTouched.length === 0) {
        ok('No cached app/static files changed (sw.js VERSION bump not needed)');
      } else if (!hasBase) {
        warn(`App files changed (${appTouched.length}), but base ref "${baseRef}" not found — verify sw.js VERSION before deploy`);
      } else {
        const baseSw = git('show', `${baseRef}:sw.js`);
        const curSw = readFileSync(join(root, 'sw.js'), 'utf8');
        const baseVer = parseSwVersion(baseSw.stdout);
        const curVer = parseSwVersion(curSw);
        if (baseVer && curVer && baseVer !== curVer) {
          ok(`sw.js VERSION bumped (${baseVer} -> ${curVer})`);
        } else {
          const msg = `App files changed (${appTouched.length}) without bumping sw.js VERSION (still ${curVer ?? 'unknown'}). Bump before merging to ${baseRef}.`;
          if (strict) fail(msg);
          else warn(msg);
        }
      }
    }
  }

  console.log('');
  if (failures > 0) {
    console.error(`Check FAILED: ${failures} failure(s), ${warnings} warning(s).`);
    return 1;
  }
  console.log(`Check PASSED (${warnings} warning(s)).`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exit(runCheck());
}
