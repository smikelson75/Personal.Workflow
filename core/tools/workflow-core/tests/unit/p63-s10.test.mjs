// Locked unit suite for the cases of P52 S03 that prove only whether a missed draft is kept, restored, or gets no retry,
// over a small in-memory repository without Git. A run of `oracle-edit.mjs` is `oracleEdit([...], port)`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const core = await import('../../../../skills/pull-work/scripts/oracle-edit-command-core.mjs').catch(() => ({}));

// Moved from acceptance/p52-s03.test.mjs.
const PATH_A = 'tests/calc/a.test.mjs';
const PATH_B = 'tests/calc/b.test.mjs';
const PATH_OTHER = 'tests/calc/other.test.mjs';
const LINT = `lint: ${PATH_B}:3 acme/no-unused - x`;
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

const LOCKED = '1a2b3c4d5e6f';

const linesOf = (content) => content.split('\n').slice(0, -1);
const within = (path, roots) => roots.some((root) => path === root || path.startsWith(`${root}/`));

// The file headers and the one `-U0` hunk between the common first and last lines of both texts. `now` is undefined for
// a deleted file. A side with no line names the line before the change.
function fileDiff(path, then, now) {
  const before = linesOf(then);
  const after = linesOf(now ?? '');
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < shorter - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  const removed = before.slice(head, before.length - tail);
  const added = after.slice(head, after.length - tail);
  const start = (side) => (side.length === 0 ? head : head + 1);
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    now === undefined ? '+++ /dev/null' : `+++ b/${path}`,
    `@@ -${start(removed)},${removed.length} +${start(added)},${added.length} @@`,
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`),
    '',
  ].join('\n');
}

// A `calc` repository in the standard lane, with the tests locked and no draft yet.
function withRepo(fn, { assertLine = true, retried = false } = {}) {
  const locked = new Map([
    ['src/total.mjs', 'export const total = (items) => items.reduce((a, b) => a + b, 0);\n'],
    [PATH_A, A],
    [PATH_OTHER, OTHER],
  ]);
  const work = new Map([
    ...locked,
    [
      '.workflow/plans/calc/plan.md',
      text('# Plan calc', '', '- Lane: standard', `- Tests locked: \`${LOCKED}\``, '- Oracle: `tests/calc`'),
    ],
    ['.workflow/plans/calc/phase-04.md', phaseText(assertLine, retried)],
  ]);
  const changedNames = (base, paths) =>
    [...locked.keys()].filter((path) => within(path, paths) && work.get(path) !== locked.get(path)).sort();
  const port = {
    read: (path) => work.get(path) ?? null,
    phaseFiles: () => ['phase-04.md', 'plan.md'],
    untracked: (paths) => [...work.keys()].filter((path) => !locked.has(path) && within(path, paths)).sort(),
    changedNames,
    diff: (base, paths) =>
      changedNames(base, paths)
        .map((path) => fileDiff(path, locked.get(path), work.get(path)))
        .join(''),
    textAt: (base, path) => locked.get(path) ?? null,
    ignoresCase: () => false,
  };
  fn({ port, write: (path, content) => work.set(path, content), remove: (path) => work.delete(path) });
}

const all = (res) => `code=${res.code}\n${res.stdout}\n${res.stderr}`;
const rows = (output) => output.split(/\r?\n/).filter((line) => line !== '');

function retry(repo, id, ...misses) {
  const args = ['retry', 'calc', id, ...misses.flatMap((miss) => ['--miss', miss])];
  return core.oracleEdit(args, repo.port);
}

function expect(res, code, expected) {
  assert.deepEqual(rows(res.stdout), expected, all(res));
  assert.equal(res.code, code, all(res));
}

const keep = (misses) => ['Retry: keep', `Tag retry: S09 - ${misses}`];
const restore = (id, misses) => ['Retry: restore', `Repair retry: ${id} - ${misses}`];
const refused = (at) => [`Retry: none - locked assertion line changed: ${at}`];

test('[R196-13] lint, format, and exception misses keep the draft', () => {
  withRepo((repo) => {
    repo.write(PATH_B, MISSING_06);
    expect(retry(repo, 'S09', LINT), 0, keep(`R3-06 has no new case; ${LINT}`));

    repo.write(PATH_B, PASSING);
    const format = `format: ${PATH_B}`;
    const exception = `exception: ${PATH_B}:1 acme/no-unused is not planned`;
    for (const miss of [LINT, format, exception]) expect(retry(repo, 'S09', miss), 0, keep(miss));
    expect(retry(repo, 'S09', format, LINT), 0, keep(`${format}; ${LINT}`));
  });
});

test('[R147-108] any other miss restores the draft for a repair retry, the edit misses first', () => {
  withRepo((repo) => {
    repo.write(PATH_B, PASSING);
    expect(retry(repo, 'S09', REVIEW), 0, restore('S09', REVIEW));
    const spaced = '  test-reviewer:  the new case\n depends on the second\tof two commits ';
    expect(retry(repo, 'S09', spaced), 0, restore('S09', REVIEW));
    expect(retry(repo, 'S09', LINT, REVIEW), 0, restore('S09', `${LINT}; ${REVIEW}`));

    repo.write(PATH_B, MISSING_06);
    expect(retry(repo, 'S09', REVIEW), 0, restore('S09', `R3-06 has no new case; ${REVIEW}`));
  });
});

test('[R147-109] a changed locked line that is no assertion, or an added assert line, restores the draft', () => {
  withRepo((repo) => {
    repo.write(PATH_A, A.replace('import { total }', 'import { total, count }'));
    repo.write(PATH_B, PASSING);
    expect(retry(repo, 'S09'), 0, restore('S09', `${PATH_A}:3 locked line removed or changed`));
  });
  withRepo((repo) => {
    repo.write(PATH_A, A.replace('assert.equal(sum, 5);\n', 'assert.equal(sum, 5);\n  assert.ok(sum > 0);\n'));
    expect(retry(repo, 'S10'), 0, restore('S10', `${PATH_A}:8 assert line changed`));
  });
});

test('[R147-110] a removed or changed locked assertion line or title gets no retry', () => {
  const noAssert = A.replace('  assert.equal(sum, 5);\n', '');
  const newTitle = A.replace('adds the items', 'sums the items');
  const newValue = A.replace('assert.equal(sum, 5);', 'assert.equal(sum, 6);');

  withRepo((repo) => {
    repo.write(PATH_A, noAssert);
    repo.write(PATH_B, MISSING_06);
    expect(retry(repo, 'S09'), 1, refused(`${PATH_A}:7`));
    expect(retry(repo, 'S09', LINT), 1, refused(`${PATH_A}:7`));

    repo.write(PATH_A, newTitle);
    expect(retry(repo, 'S09'), 1, refused(`${PATH_A}:5`));
  });

  for (const id of ['S10', 'S11']) {
    withRepo((repo) => {
      repo.write(PATH_A, noAssert);
      expect(retry(repo, id), 1, refused(`${PATH_A}:7`));
      repo.write(PATH_A, newValue);
      expect(retry(repo, id, REVIEW), 1, refused(`${PATH_A}:7`));
      repo.write(PATH_A, newTitle);
      expect(retry(repo, id), 1, refused(`${PATH_A}:5`));
    });
  }

  // A locked file outside the Card's Acceptance tests.
  for (const id of ['S09', 'S10', 'S11']) {
    withRepo((repo) => {
      repo.write(PATH_OTHER, OTHER.replace('  assert.equal(2 * 2, 4);\n', ''));
      expect(retry(repo, id), 1, refused(`${PATH_OTHER}:4`));
      // The first removed assert line in path order is the one named.
      repo.write(PATH_A, noAssert);
      expect(retry(repo, id), 1, refused(`${PATH_A}:7`));
    });
  }

  // A deleted locked file counts with its removed lines.
  withRepo((repo) => {
    repo.remove(PATH_OTHER);
    repo.write(PATH_B, PASSING);
    expect(retry(repo, 'S09'), 1, refused(`${PATH_OTHER}:3`));
  });

  // With no assert line in the phase header, any removed line counts for a regression Card.
  withRepo(
    (repo) => {
      repo.write(PATH_A, A.replace('import { total }', 'import { total, count }'));
      repo.write(PATH_B, PASSING);
      expect(retry(repo, 'S09'), 1, refused(`${PATH_A}:3`));
    },
    { assertLine: false },
  );
});

test('[Q-bounded-repair-retry] a Card that already had its retry gets no second one', () => {
  const drafts = {
    S09: [PATH_B, MISSING_06],
    S10: [PATH_A, A.replace('total([2, 3])', 'total([3, 2])')],
    S11: [PATH_A, A.replace('total([2, 3])', "total({ items: [2, 3], currency: 'EUR' })")],
  };
  for (const [id, [path, draft]] of Object.entries(drafts)) {
    withRepo(
      (repo) => {
        const none = [`Retry: none - ${id} already had its retry`];
        repo.write(path, draft);
        for (const miss of ['R3-06 has no new case', LINT, REVIEW]) expect(retry(repo, id, miss), 1, none);
        // The used retry decides before a removed assert line does.
        repo.write(PATH_A, A.replace('  assert.equal(sum, 5);\n', ''));
        expect(retry(repo, id, REVIEW), 1, none);
      },
      { retried: true },
    );
  }
});
