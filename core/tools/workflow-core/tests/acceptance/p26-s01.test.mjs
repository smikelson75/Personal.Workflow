import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/oracle-edit.mjs';
const USAGE = 'usage: node oracle-edit.mjs check <slug> <SNN>';
const PATH_HELPERS = 'tests/acceptance/helpers.mjs';
const PATH_S02 = 'tests/acceptance/p04-s02.test.mjs';
const PATH_REG = 'tests/acceptance/p04-s09-regression.test.mjs';

const HELPERS = [
  "import { spawnSync } from 'node:child_process';",
  'export function count(items) {',
  '  return items.length;',
  '}',
  'export function launch(cmd, args) {',
  '  return spawnSync(cmd, args, {',
  "    cwd: '.',",
  '  });',
  '}',
  '',
].join('\n');

const HELPERS_ASSERT = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "test('[R3-03] counts', () => {",
  '  const count = 3;',
  '  assert.equal(count, 3);',
  '});',
  '',
].join('\n');

const S02 = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  '',
  "test('[R3-02] totals add up', () => {",
  '  assert.equal(1 + 1, 2);',
  '});',
  '',
].join('\n');

const REG = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "test('slug is rejected', () => {",
  '  assert.equal(1, 1);',
  '});',
  '',
].join('\n');

const planText = (lane, sha) =>
  [
    '# Plan calc',
    '',
    `- Lane: ${lane}`,
    ...(sha ? [`- Tests locked: \`${sha}\``] : []),
    '- Oracle: `tests/acceptance`',
    '',
  ].join('\n');

const header = [
  '# P04 - calc phase',
  '',
  '- **Outcome:** calc works',
  '- **Harness:**',
  '  - run: `node --test`',
  '  - tag: test title starts with `[R3-01]`',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '',
].join('\n');

const card = (id, title, fields) =>
  [`## ${id} - ${title}`, '', ...fields.map(([k, v]) => `- **${k}:** ${v}`), ''].join('\n');

const S10 = card('S10', 'Repair fixtures for S03', [
  ['Kind', 'test-fix'],
  ['Scope', 'fixture'],
  ['Acceptance tests', `\`${PATH_HELPERS}\``],
]);
const S11 = (paths = PATH_REG, adds = 'R3-05') =>
  card('S11', 'Regression cases for S09', [
    ['Kind', 'test-fix'],
    ['Scope', 'regression'],
    ['Adds', adds],
    ['Acceptance tests', `\`${paths}\``],
  ]);
const S04 = card('S04', 'Totals', [
  ['Kind', 'build'],
  ['Goal', 'sum the lines'],
]);

function withRepo({ lane = 'standard', cards, helpers = HELPERS, committedReg = false }, fn) {
  const repo = tempRepo();
  try {
    repo.write('README.md', 'calc\n');
    repo.write(PATH_HELPERS, helpers);
    repo.write(PATH_S02, S02);
    if (committedReg) repo.write(PATH_REG, REG);
    const sha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', planText(lane, lane === 'standard' ? sha : null));
    repo.write('.workflow/plans/calc/phase-04.md', `${header}\n${cards.join('\n')}`);
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const check = (repo, ...rest) => repo.run(SCRIPT, ['check', 'calc', ...rest]);
const all = (res) => `status=${res.status}\n${res.stdout}\n${res.stderr}`;
const outLines = (res) => res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');

test('[R147-01] a fixture edit with no assert line change passes', () => {
  withRepo({ cards: [S10] }, (repo) => {
    repo.write(
      PATH_HELPERS,
      HELPERS.replace(
        "    cwd: '.',\n",
        "    cwd: '.',\n    env: { ...process.env, NODE_TEST_CONTEXT: undefined },\n",
      ),
    );
    const res = check(repo, 'S10');
    assert.equal(res.status, 0, all(res));
    assert.equal(res.stdout.trim(), 'Oracle edit check: pass (fixture)');
  });
});

test('[R147-02] a fixture edit changing an assert line fails for the removed and the added line', () => {
  withRepo({ cards: [S10], helpers: HELPERS_ASSERT }, (repo) => {
    repo.write(PATH_HELPERS, HELPERS_ASSERT.replace('assert.equal(count, 3)', 'assert.equal(count, 4)'));
    const res = check(repo, 'S10');
    assert.equal(res.status, 1, all(res));
    assert.deepEqual(outLines(res), [
      `Oracle edit check: fail - ${PATH_HELPERS}:5 assert line changed`,
      `Oracle edit check: fail - ${PATH_HELPERS}:5 assert line changed`,
    ]);
  });
});

test('[R147-03] a regression Card with a new file holding only its Adds case passes', () => {
  withRepo({ cards: [S11()] }, (repo) => {
    repo.write(
      PATH_REG,
      REG + "test('[R3-05] slug \"a--b\" is rejected', () => {\n  assert.equal(1, 1);\n});\n",
    );
    const res = check(repo, 'S11');
    assert.equal(res.status, 0, all(res));
    assert.equal(res.stdout.trim(), 'Oracle edit check: pass (regression)');
  });
});

test('[R147-04] a regression edit that changes a line of a locked file fails', () => {
  withRepo({ cards: [S11(PATH_S02)] }, (repo) => {
    const changed = S02.replace('assert.equal(1 + 1, 2);', 'assert.equal(2 + 2, 4);');
    repo.write(PATH_S02, changed + "test('[R3-05] slug \"a--b\" is rejected', () => {});\n");
    const res = check(repo, 'S11');
    assert.equal(res.status, 1, all(res));
    assert.deepEqual(outLines(res), [`Oracle edit check: fail - ${PATH_S02}:5 locked line removed or changed`]);
  });
});

test('[R147-05] a regression edit with a tag outside Adds and no Adds case fails with both misses', () => {
  withRepo({ cards: [S11()] }, (repo) => {
    repo.write(PATH_REG, "import test from 'node:test';\ntest('[R3-06] other case', () => {});\n");
    const res = check(repo, 'S11');
    assert.equal(res.status, 1, all(res));
    const lines = outLines(res);
    assert.ok(
      lines.includes(`Oracle edit check: fail - ${PATH_REG}:2 new case tag R3-06 is not in Adds`),
      all(res),
    );
    assert.equal(lines.at(-1), 'Oracle edit check: fail - R3-05 has no new case', all(res));
  });
});

test('[R147-06] a fixture edit to a locked file outside the Card Acceptance tests fails', () => {
  withRepo({ cards: [S10] }, (repo) => {
    repo.write(PATH_S02, S02.replace('totals add up', 'totals sum up'));
    const res = check(repo, 'S10');
    assert.equal(res.status, 1, all(res));
    assert.deepEqual(outLines(res), [
      `Oracle edit check: fail - ${PATH_S02} outside the Card's Acceptance tests`,
    ]);
  });
});

test('[R147-07] the small lane with no Tests locked diffs against HEAD', () => {
  withRepo({ lane: 'small', cards: [S11()] }, (repo) => {
    repo.write(
      PATH_REG,
      REG + "test('[R3-05] slug \"a--b\" is rejected', () => {\n  assert.equal(1, 1);\n});\n",
    );
    const res = check(repo, 'S11');
    assert.equal(res.status, 0, all(res));
    assert.equal(res.stdout.trim(), 'Oracle edit check: pass (regression)');
  });
});

test('[R147-08] no Card exits 2 with usage; a build Card exits 3 with the stop line', () => {
  withRepo({ cards: [S04] }, (repo) => {
    const none = check(repo);
    assert.equal(none.status, 2, all(none));
    assert.ok(none.stderr.split(/\r?\n/).includes(USAGE), all(none));
    const build = check(repo, 'S04');
    assert.equal(build.status, 3, all(build));
    assert.equal(build.stdout.trim(), 'Oracle edit stopped: S04 is not a fixture, regression, or call test-fix Card');
  });
});

test('[Q-zero-weakened-assertions] a regression edit that rewrites an existing test title fails', () => {
  withRepo({ cards: [S11()], committedReg: true }, (repo) => {
    repo.write(
      PATH_REG,
      REG.replace('slug is rejected', 'slug is accepted') +
        "test('[R3-05] slug \"a--b\" is rejected', () => {});\n",
    );
    const res = check(repo, 'S11');
    assert.equal(res.status, 1, all(res));
    assert.deepEqual(outLines(res), [`Oracle edit check: fail - ${PATH_REG}:3 locked line removed or changed`]);
  });
});
