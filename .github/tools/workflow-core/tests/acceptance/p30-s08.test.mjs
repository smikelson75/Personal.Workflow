import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GUARD_HOOK = '.github/hooks/scripts/guard-locked-tests.mjs';
const FIRST = 'tests/acceptance/p04-s02.test.mjs';
const SECOND = 'tests/contract/p04-s03.test.mjs';
const UNLISTED = 'tests/acceptance/p04-s04.test.mjs';
const SEPARATORS = [
  ['U+2028', String.fromCharCode(0x2028)],
  ['U+2029', String.fromCharCode(0x2029)],
  ['lone CR', String.fromCharCode(13)],
];

function setup({ oracle, next, phase }) {
  const repo = tempRepo();
  for (const path of [FIRST, SECOND, UNLISTED]) {
    repo.write(path, "import { test } from 'node:test';\ntest('[R3-01] locked', () => {});\n");
  }
  const sha = repo.commit('lock tests');
  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# Plan - calc',
      '',
      '- Lane: standard',
      `- Tests locked: \`${sha}\``,
      `- Oracle: ${oracle}`,
      `- Next: ${next}`,
      '',
    ].join('\n'),
  );
  if (phase) repo.write('.workflow/plans/calc/phase-04.md', phase);
  return repo;
}

function guard(repo, relPath) {
  const out = spawnSync(process.execPath, [join(repoRoot, GUARD_HOOK)], {
    cwd: repo.dir,
    input: JSON.stringify({ toolName: 'edit', toolArgs: { path: relPath }, cwd: repo.dir }),
    encoding: 'utf8',
  });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

test('[R147-19] guard denies an edit under every path of an Oracle line holding U+2028, U+2029, or a lone CR', () => {
  const listed = '`tests/acceptance`, `tests/contract`';
  const cases = [['plain', listed]];
  for (const [name, sep] of SEPARATORS) {
    cases.push([`${name} between paths`, `\`tests/acceptance\`,${sep}\`tests/contract\``]);
    cases.push([`${name} before first path`, `${sep}${listed}`]);
  }

  const actual = {};
  const expected = {};
  for (const [name, oracle] of cases) {
    const repo = setup({ oracle, next: 'P04 S09' });
    try {
      for (const path of [FIRST, SECOND]) {
        actual[`${name}: ${path}`] = guard(repo, path).permissionDecision ?? 'allow';
        expected[`${name}: ${path}`] = 'deny';
      }
    } finally {
      repo.cleanup();
    }
  }
  assert.deepEqual(actual, expected);
});

test('[R147-20] fixture repair window allows the second path of an Acceptance tests line holding U+2028', () => {
  const sep = String.fromCharCode(0x2028);
  const repo = setup({
    oracle: '`tests/acceptance`, `tests/contract`',
    next: 'fixture repair S06',
    phase: [
      '# P04 - Calc',
      '',
      '## S06 - Repair the fixtures',
      '',
      '- **Kind:** test-fix',
      '- **Scope:** fixture',
      `- **Acceptance tests:** \`${FIRST}\`,${sep}\`${SECOND}\``,
      '',
    ].join('\n'),
  });
  try {
    assert.equal(guard(repo, UNLISTED).permissionDecision, 'deny');
    assert.deepEqual(guard(repo, SECOND), {});
  } finally {
    repo.cleanup();
  }
});
