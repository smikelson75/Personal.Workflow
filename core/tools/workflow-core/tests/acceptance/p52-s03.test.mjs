import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/oracle-edit.mjs';
const USAGE_CHECK = 'usage: node oracle-edit.mjs check <slug> <SNN>';
const USAGE_RETRY = 'usage: node oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...';
const PATH_A = 'tests/calc/a.test.mjs';
const PATH_B = 'tests/calc/b.test.mjs';
const PATH_OTHER = 'tests/calc/other.test.mjs';
const REVIEW = 'test-reviewer: the new case depends on the second of two commits';

const text = (...rows) => `${rows.join('\n')}\n`;

// Line 3 is the locked import, line 5 a title, and line 7 an assertion.
const A = text(
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { total } from '../../src/total.mjs';",
  '',
  "test('[R3-01] adds the items', () => {",
  '  const sum = total([2, 3]);',
  '  assert.equal(sum, 5);',
  '});',
);

// Line 4 is an assertion.
const OTHER = text(
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "test('[R3-02] keeps the rate', () => {",
  '  assert.equal(2 * 2, 4);',
  '});',
);

// A new test file with one case per tag; the case titles stand on lines 3, 6, ...
const newCases = (...ids) =>
  text(
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    ...ids.flatMap((id) => [`test('[${id}] rejects a bad length', () => {`, '  assert.equal(1, 1);', '});']),
  );

const PASSING = newCases('R3-05', 'R3-06');
const MISSING_06 = newCases('R3-05');

const header = (assertLine) =>
  text(
    '# P04 - calc phase',
    '',
    '- **Outcome:** calc works',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: test title starts with `[R3-01]`',
    ...(assertLine ? ['  - assert: `^\\s*assert|\\btest\\(`'] : []),
  );

const CARDS = {
  S09: [
    '## S09 - Regression cases for S04',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** regression',
    '- **Adds:** R3-05, R3-06',
    `- **Acceptance tests:** \`${PATH_A}\`, \`${PATH_B}\``,
  ],
  S10: [
    '## S10 - Repair fixtures for S04',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** fixture',
    `- **Acceptance tests:** \`${PATH_A}\``,
  ],
  S11: [
    '## S11 - Changed calls for S04',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** call',
    `- **Acceptance tests:** \`${PATH_A}\``,
    '- **Changed calls:**',
    '  - `src/total.mjs: total(items) -> total({ items, currency })`',
  ],
};

const phaseText = (assertLine, retried) =>
  [
    header(assertLine),
    ...Object.values(CARDS).map((rows) =>
      text(...rows, ...(retried ? ['- **Repair retry:** R3-06 has no new case'] : [])),
    ),
  ].join('\n');

// A `calc` repository in the standard lane, with the tests locked and no draft yet.
function withRepo(fn, { assertLine = true, retried = false } = {}) {
  const repo = tempRepo();
  try {
    repo.write('src/total.mjs', 'export const total = (items) => items.reduce((a, b) => a + b, 0);\n');
    repo.write(PATH_A, A);
    repo.write(PATH_OTHER, OTHER);
    const sha = repo.commit('base');
    repo.write(
      '.workflow/plans/calc/plan.md',
      text('# Plan calc', '', '- Lane: standard', `- Tests locked: \`${sha}\``, '- Oracle: `tests/calc`'),
    );
    repo.write('.workflow/plans/calc/phase-04.md', phaseText(assertLine, retried));
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

// Every file of the working tree with its content, without Git's own folder.
function tree(dir, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes: true })
    .filter((entry) => entry.name !== '.git')
    .flatMap((entry) => {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      return entry.isDirectory() ? tree(dir, path) : [[path, readFileSync(join(dir, path), 'utf8')]];
    })
    .sort(([a], [b]) => a.localeCompare(b));
}

const all = (res) => `status=${res.status}\n${res.stdout}\n${res.stderr}`;
const rows = (output) => output.split(/\r?\n/).filter((line) => line !== '');

// Runs the script and proves that the run changed no file of the repository.
function run(repo, args) {
  const before = tree(repo.dir);
  const res = repo.run(SCRIPT, args);
  assert.deepEqual(tree(repo.dir), before, `a file changed\n${all(res)}`);
  return res;
}

function retry(repo, id, ...misses) {
  return run(repo, ['retry', 'calc', id, ...misses.flatMap((miss) => ['--miss', miss])]);
}

function expect(res, status, expected) {
  assert.deepEqual(rows(res.stdout), expected, all(res));
  assert.equal(res.status, status, all(res));
}

const keep = (misses) => ['Retry: keep', `Tag retry: S09 - ${misses}`];

test('[R147-107] a draft with only tag misses is kept for a tag retry', () => {
  withRepo((repo) => {
    repo.write(PATH_B, MISSING_06);
    expect(retry(repo, 'S09'), 0, keep('R3-06 has no new case'));

    repo.write(PATH_B, newCases('R3-05', 'R3-07'));
    expect(retry(repo, 'S09'), 0, keep(`${PATH_B}:6 new case tag R3-07 is not in Adds; R3-06 has no new case`));
  });
});

test('[R147-111] no miss stops the retry, and a wrong command line prints the usage', () => {
  withRepo((repo) => {
    repo.write(PATH_B, PASSING);
    expect(retry(repo, 'S09'), 3, ['Oracle edit stopped: no miss for S09']);

    const wrong = [
      ['retry', 'calc', 'S09', '--force'],
      ['retry', 'calc', 'S09', '--force', REVIEW],
      ['retry', 'calc', 'S09', '--miss', ''],
      ['retry', 'calc'],
      ['retry', 'calc', '--miss', REVIEW],
    ];
    for (const args of wrong) {
      const res = run(repo, args);
      const shown = `${args.join(' ')}\n${all(res)}`;
      assert.equal(res.status, 2, shown);
      assert.ok(rows(res.stderr).includes(USAGE_CHECK), shown);
      assert.ok(rows(res.stderr).includes(USAGE_RETRY), shown);
    }
  });
});
