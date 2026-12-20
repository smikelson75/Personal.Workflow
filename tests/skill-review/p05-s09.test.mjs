import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Built in pieces so this file never contains the whole string.
const needle = ['review', 'incubate'].join('-');

// The two docs that the tracked-doc refresh keeps current, not this suite.
const DOCS = ['.github', 'core'].flatMap((d) => [`${d}/agents/README.md`, `${d}/skills/skill-review/README.md`]);

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

test('[R67-03] the review-incubate prompt file does not exist', () => {
  const listed = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0')
    .filter((f) => f.endsWith(`${needle}.prompt.md`));
  assert.deepEqual(listed, []);
});

test('[R67-04] no Workflow Core file names the removed prompt', () => {
  const files = [];
  for (const d of ['.github', 'core', 'home', 'scripts', 'language-addons']) walk(join(root, d), files);
  const hits = files
    .map((f) => f.slice(root.length + 1).replaceAll('\\', '/'))
    .filter((f) => !DOCS.includes(f))
    .filter((f) => readFileSync(join(root, f), 'utf8').includes(needle));
  assert.deepEqual(hits, []);
});
