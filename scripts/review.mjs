// Cross-model diff review: runs npm run check, then pipes the branch diff to Claude Code CLI (`claude -p`).
// Usage: node scripts/review.mjs [--base main] [--skip-check]

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const skipCheck = args.includes('--skip-check');
const baseIdx = args.indexOf('--base');
const baseRef = baseIdx !== -1 && args[baseIdx + 1] ? args[baseIdx + 1] : 'main';

// 1. Run deterministic pre-flight check first
if (!skipCheck) {
  const check = spawnSync(process.execPath, [join(root, 'scripts/check.mjs'), '--base', baseRef], {
    cwd: root,
    stdio: 'inherit',
  });
  if (check.status !== 0) {
    console.error('\nPre-flight check failed. Fix failures above or pass --skip-check to review anyway.');
    process.exit(check.status ?? 1);
  }
  console.log('');
}

// 2. Collect git diff (branch commits vs base + uncommitted changes + new untracked files)
const git = (...gitArgs) =>
  spawnSync('git', gitArgs, { cwd: root, encoding: 'utf8', maxBuffer: 15 * 1024 * 1024 });

const inRepo = git('rev-parse', '--is-inside-work-tree');
if (inRepo.status !== 0) {
  console.error('Could not read git repo state. Run `npm run review` from your normal PowerShell terminal in the repo.');
  process.exit(1);
}

const excludeArgs = ['--', '.', ':(exclude)data/*', ':(exclude)scripts/es-words.tsv', ':(exclude)scripts/es-meanings.txt', ':(exclude)package-lock.json'];
const hasBase = git('rev-parse', '--verify', baseRef).status === 0;

let diffText = '';
if (hasBase) {
  const committed = git('diff', `${baseRef}...HEAD`, ...excludeArgs);
  if (committed.status === 0 && committed.stdout.trim()) {
    diffText += `# Committed diff (${baseRef}...HEAD)\n${committed.stdout}\n`;
  }
}

const working = git('diff', 'HEAD', ...excludeArgs);
if (working.status === 0 && working.stdout.trim()) {
  diffText += `# Uncommitted changes (working tree vs HEAD)\n${working.stdout}\n`;
}

// Include contents of new untracked text files (skipping binaries and data/*)
const untracked = git('ls-files', '--others', '--exclude-standard');
const untrackedList = untracked.status === 0
  ? untracked.stdout.split(/\r?\n/).filter((f) => f && !f.startsWith('data/') && f !== 'scripts/es-words.tsv' && f !== 'scripts/es-meanings.txt' && f !== 'package-lock.json')
  : [];

const MAX_NEW_FILE_BYTES = 40_000;
for (const rel of untrackedList) {
  const full = join(root, rel);
  if (!existsSync(full) || !statSync(full).isFile()) continue;
  const buf = readFileSync(full);
  // Skip binary files (NUL byte in first 8 KB)
  if (buf.subarray(0, 8192).includes(0)) {
    diffText += `# New binary file (contents omitted): ${rel}\n`;
    continue;
  }
  const text = buf.subarray(0, MAX_NEW_FILE_BYTES).toString('utf8');
  const note = buf.length > MAX_NEW_FILE_BYTES ? `\n... [truncated at ${MAX_NEW_FILE_BYTES} bytes]` : '';
  diffText += `# New file: ${rel}\n${text}${note}\n\n`;
}

if (!diffText.trim()) {
  console.log(`No changes found against ${baseRef} or working tree. Nothing to review.`);
  process.exit(0);
}

const MAX_CHARS = 120_000;
if (diffText.length > MAX_CHARS) {
  diffText = `${diffText.slice(0, MAX_CHARS)}\n\n... [diff truncated at ${MAX_CHARS} chars] ...\n`;
}

const agentsPath = join(root, 'AGENTS.md');
const agentsDoc = existsSync(agentsPath) ? readFileSync(agentsPath, 'utf8') : '';

const stdinPayload = [
  'You are reviewing a git diff for the Palabrista codebase in READ-ONLY mode. Do not edit files or run commands.',
  'Use the project rules below as your checklist. Be concise and only report real, actionable issues (no praise, no style nitpicks).',
  '',
  'Group your findings under these headings (omit any empty heading):',
  '- **Bugs & Regressions**',
  '- **AGENTS.md / Rule Violations** (e.g., missing sw.js VERSION bump on deployable changes, vos/vosotros, accent handling, raw replaceChildren, connector word ownership, secrets)',
  '- **CSS / Design Token Drift** (check against docs/DESIGN.md & reduced-motion rules if CSS/UI changed)',
  '- **Missing Tests**',
  '',
  'End with a single verdict line: `VERDICT: READY TO MERGE` or `VERDICT: NEEDS FIXES`.',
  '',
  '--- AGENTS.md ---',
  agentsDoc,
  '--- END AGENTS.md ---',
  '',
  '--- GIT DIFF ---',
  diffText,
  '--- END GIT DIFF ---',
].join('\n');

console.log(`Sending diff (${diffText.length.toLocaleString()} chars) to Claude Code for review...\n`);

// Pass no prompt text on argv (avoids Windows cmd.exe arg-splitting and length limits);
// strictly block write/shell tools via --disallowedTools and send instructions + diff on stdin.
const claude = spawnSync(
  'claude',
  ['-p', '--allowedTools', 'Read,Grep,Glob', '--disallowedTools', 'Bash,Edit,Write,NotebookEdit'],
  {
    cwd: root,
    input: stdinPayload,
    stdio: ['pipe', 'inherit', 'inherit'],
    shell: process.platform === 'win32',
  },
);

if (claude.error) {
  console.error(`\nFailed to launch \`claude\`: ${claude.error.message}`);
  console.error('Make sure Claude Code CLI is installed and available on PATH in PowerShell.');
  process.exit(1);
}

process.exit(claude.status ?? 0);
