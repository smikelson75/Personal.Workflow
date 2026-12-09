import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { files, lines, repoRoot } from '../../support/harness.mjs';

const TRACKED_DOCS_SCRIPT = join(repoRoot, '.github/skills/pull-work/scripts/tracked-docs.mjs');

function runTrackedDocs(args) {
  return spawnSync(process.execPath, [TRACKED_DOCS_SCRIPT, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

test('[R100-08] tracked-docs.mjs find workflow-core lists all workflow-core Tracked Docs', () => {
  const res = runTrackedDocs(['find', 'workflow-core']);
  assert.equal(res.status, 0, `tracked-docs.mjs find failed (status ${res.status}): ${res.stderr}`);

  const expectedPaths = [
    'README.md',
    'docs/walkthrough-node.md',
    'docs/walkthrough-typescript.md',
    'docs/walkthrough-csharp.md',
    '.github/agents/README.md',
    ...files('docs/phase-gate').filter((p) => p.endsWith('.md')),
  ];

  const outputLines = res.stdout.split(/\r?\n/).filter((l) => l !== '');
  const byPath = new Map();
  for (const line of outputLines) {
    const sep = line.indexOf(': ');
    assert.ok(sep > 0, `expected "<path>: <slugs>" line, got: ${line}`);
    const docPath = line.slice(0, sep);
    const slugs = line.slice(sep + 2).split(', ').filter(Boolean);
    const existing = byPath.get(docPath) ?? [];
    existing.push(slugs);
    byPath.set(docPath, existing);
  }

  for (const docPath of expectedPaths) {
    const entries = byPath.get(docPath) ?? [];
    assert.equal(entries.length, 1, `expected exactly one line for ${docPath}, got ${entries.length}`);
    assert.ok(
      entries[0].includes('workflow-core'),
      `expected ${docPath} slug list [${entries[0].join(', ')}] to include workflow-core`,
    );
  }
});

test('[R100-09] tracked-docs.mjs check exits 0 with empty stdout on the repository', () => {
  const res = runTrackedDocs(['check']);
  assert.equal(res.status, 0, `tracked-docs.mjs check failed (status ${res.status}): ${res.stdout}\n${res.stderr}`);
  assert.equal(res.stdout, '', 'tracked-docs.mjs check must produce empty stdout');
});

test('[R100-10] no workflow-core test file other than p13-s03.test.mjs reads a Tracked Doc', () => {
  const testFiles = files('.github/tools/workflow-core/tests').filter(
    (p) => p.endsWith('.test.mjs') && !p.endsWith('/p13-s03.test.mjs'),
  );
  const readReadmeRe = /\b(read|lines)\(\s*['"]README\.md['"]/;
  const bad = [];

  for (const rel of testFiles) {
    const fileLines = lines(rel);
    for (let i = 0; i < fileLines.length; i += 1) {
      const line = fileLines[i];
      if (
        line.includes('docs/phase-gate/') ||
        line.includes('docs/walkthrough-') ||
        line.includes('.github/agents/README.md') ||
        line.includes("files('docs')") ||
        readReadmeRe.test(line)
      ) {
        bad.push(`${rel}:${i + 1}: ${line.trim()}`);
      }
    }
  }

  assert.deepEqual(bad, [], 'a locked suite still reads a Tracked Doc');
});
