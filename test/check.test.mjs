import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLocalImports,
  findConditionalReplaceChildren,
  findSecrets,
  isCachedAppFile,
  parseSwVersion,
} from '../scripts/check.mjs';

describe('scripts/check.mjs helpers', () => {
  it('extractLocalImports finds named, re-exported, and side-effect relative imports only', () => {
    const src = [
      "import { a } from './a.js';",
      "export { b } from '../b.js';",
      "import './side-effect.js';",
      "import fs from 'node:fs';",
    ].join('\n');
    assert.deepEqual(extractLocalImports(src), ['./a.js', '../b.js', './side-effect.js']);
  });

  it('findConditionalReplaceChildren catches top-level &&, ?? null, and null/false ternaries while ignoring strings and nested h()', () => {
    const src = [
      'el.replaceChildren();',
      'el.replaceChildren(h("div", null, "ok"));',
      'el.replaceChildren(h("a"), cond && h("b"));',
      'el.replaceChildren(cond ? h("a") : null);',
      'el.replaceChildren(cond ? h("a") : false);',
      'el.replaceChildren(cond ? null : h("a"));',
      'el.replaceChildren(maybeNode ?? null);',
      'el.replaceChildren(maybeText ?? "");',
      'el.replaceChildren(h("p", null, "a && b"));',
      'el.replaceChildren(`a && b`);',
      'el.replaceChildren(h("div", { class: ok ? "on" : "" }, cond && "inside-h"));',
    ].join('\n');
    assert.deepEqual(findConditionalReplaceChildren(src), [3, 4, 5, 6, 7]);
  });

  it('isCachedAppFile and parseSwVersion identify deployable app files and sw.js VERSION', () => {
    assert.equal(isCachedAppFile('app.css'), true);
    assert.equal(isCachedAppFile('spotify.html'), true);
    assert.equal(isCachedAppFile('src/app/views/home.js'), true);
    assert.equal(isCachedAppFile('src\\model\\fsrs.js'), true);
    assert.equal(isCachedAppFile('data/es/frequency.json'), true);
    assert.equal(isCachedAppFile('vendor/pdfjs/pdf.mjs'), true);
    assert.equal(isCachedAppFile('AGENTS.md'), false);
    assert.equal(isCachedAppFile('scripts/check.mjs'), false);
    assert.equal(isCachedAppFile('src/connector/logic.js'), false);

    assert.equal(parseSwVersion("const VERSION = 'palabrista-v83';"), 'palabrista-v83');
    assert.equal(parseSwVersion('const VERSION = "palabrista-v84";'), 'palabrista-v84');
    assert.equal(parseSwVersion('// no version here'), null);
  });

  it('findSecrets catches sb_secret_, service_role JWTs (any alignment), and provider keys without flagging publishable keys', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const svcPayload = Buffer.from(JSON.stringify({ iss: 'supabase', role: 'service_role', iat: 1 })).toString('base64url');
    const anonPayload = Buffer.from(JSON.stringify({ iss: 'supabase', role: 'anon', iat: 1 })).toString('base64url');
    const sig = 'signature_placeholder_123456';

    assert.ok(findSecrets(`const k = 'sb_secret_1234567890abcdefghij';`).includes('Supabase secret key'));
    assert.ok(findSecrets(`const j = '${header}.${svcPayload}.${sig}';`).includes('Supabase service_role JWT'));
    assert.deepEqual(findSecrets(`const j = '${header}.${anonPayload}.${sig}';`), []);
    assert.deepEqual(findSecrets(`const p = 'sb_publishable_1234567890abcdefghij';`), []);
    assert.ok(findSecrets(`const a = 'sk-ant-api03-1234567890abcdefghij';`).includes('Anthropic API key'));
  });
});
