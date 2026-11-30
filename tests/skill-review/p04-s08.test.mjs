import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const TOOL_DIR = join(repoRoot, '.github', 'tools', 'skill-review');

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

test('[R63-05] no skill-review file imports a network module or calls fetch', () => {
  const files = listFiles(TOOL_DIR);
  assert.ok(files.length > 0, 'skill-review files exist');
  const importRe = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](?:node:)?(?:http|https|net|tls|dns|dgram)(?:\/[\w]+)?['"]/;
  const fetchRe = /\bfetch\s*\(/;
  const offenders = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (importRe.test(text)) offenders.push(`${file}: network import`);
    if (fetchRe.test(text)) offenders.push(`${file}: fetch(`);
  }
  assert.deepEqual(offenders, []);
});
