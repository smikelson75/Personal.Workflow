import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const EDIT = 'core/skills/pull-work/scripts/oracle-edit.mjs';
const DONE_WHEN = 'core/skills/pull-work/scripts/done-when.mjs';
const OLD = 'tests/calc/p01-s01.test.mjs';
const SUITE = 'tests/calc/unit/p04-s03.test.mjs';

const SOURCE = [
  'export const total = (items) => items.reduce((sum, item) => sum + item, 0);',
  'export const count = (items) => items.length;',
];

const TOP = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { count, total } from '../../src/total.mjs';",
  '',
];
// The helper that only the moved cases use. Its assert line stands above every line of R1-01.
const COUNTED = ['function counted(items, expected) {', '  assert.equal(count(items), expected);', '}', ''];
const STAYING = [
  "test('[R1-01] one item is its own total', () => {",
  '  const sum = total([1]);',
  '  assert.equal(sum, 1);',
  '});',
  '',
];
const SECOND = [
  "test('[R1-02] two items are added', () => {",
  '  const sum = total([1, 2]);',
  '  counted([1, 2], 2);',
  '  assert.equal(sum, 3);',
  '});',
  '',
];
const THIRD = [
  "test('[R1-03] no item gives zero', () => {",
  '  const sum = total([]);',
  '  counted([], 0);',
  '  assert.equal(sum, 0);',
  '});',
];
const BASE = [...TOP, ...COUNTED, ...STAYING, ...SECOND, ...THIRD];
// With `stays none` the old file holds only the two moved cases.
const BASE_ALL_MOVE = [...TOP, ...COUNTED, ...SECOND, ...THIRD];

const SUITE_ROWS = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { total } from '../../../src/total.mjs';",
  '',
  "test('[R1-02] two items are added', () => {",
  '  const sum = total([1, 2]);',
  '  assert.equal(sum, 3);',
  '});',
  '',
  "test('[R1-03] no item gives zero', () => {",
  '  const sum = total([]);',
  '  assert.equal(sum, 0);',
  '});',
];

const fileText = (rows) => `${rows.join('\n')}\n`;
const without = (rows, block) =>
  rows.filter((_, index) => index < rows.indexOf(block[0]) || index >= rows.indexOf(block[0]) + block.length);

const planText = (sha) =>
  ['# Plan calc', '', '- Lane: standard', `- Tests locked: \`${sha}\``, '- Oracle: `tests/calc`', ''].join('\n');

const phaseText = (stays) =>
  [
    '# P04 - calc phase',
    '',
    '- **Outcome:** calc works',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`',
    '  - tag: test title starts with `[R1-01]`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    '  - suite: `node --test --test-reporter=tap "tests/calc/*.test.mjs" "tests/calc/unit/*.test.mjs"`',
    '',
    '## S03 - Move slow tests of total',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Goal:** move the logic cases into the unit suite',
    '- **Depends on:** none',
    '- **Restores:** R1-02, R1-03',
    `- **Acceptance tests:** \`${OLD}\`, \`${SUITE}\``,
    '- **Files:** none',
    '- **Public functions:** `src/total.mjs: total(items) -> number`',
    '- **Moves:**',
    `  - ${OLD} -> ${SUITE}: moves R1-02, R1-03; stays ${stays}`,
    '- **Done when:** PENDING',
    '',
  ].join('\n');

function withRepo({ rows = BASE, stays = 'R1-01' }, fn) {
  const repo = tempRepo();
  try {
    repo.write('src/total.mjs', fileText(SOURCE));
    repo.write(OLD, fileText(rows));
    repo.write(SUITE, fileText(SUITE_ROWS));
    const sha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', planText(sha));
    repo.write('.workflow/plans/calc/phase-04.md', phaseText(stays));
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const all = (res) => `status=${res.status}\n${res.stdout}\n${res.stderr}`;
const outLines = (res) => res.stdout.split(/\r?\n/).filter((line) => line.trim() !== '');

function assertOwnCommand(repo, { named, unnamed = [] }) {
  const res = repo.run(DONE_WHEN, ['own', 'calc', 'P04', 'S03']);
  assert.equal(res.status, 0, all(res));
  const commands = outLines(res);
  assert.equal(commands.length, 1, all(res));
  for (const path of named) assert.ok(commands[0].includes(path), all(res));
  for (const path of unnamed) assert.ok(!commands[0].includes(path), all(res));
}

test('[R220-07] a move of every case deletes the file, passes, and leaves it out of the own command', () => {
  withRepo({ rows: BASE_ALL_MOVE, stays: 'none' }, (repo) => {
    assertOwnCommand(repo, { named: [OLD, SUITE] });
    rmSync(join(repo.dir, OLD));
    const res = repo.run(EDIT, ['check', 'calc', 'S03']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(outLines(res), ['Oracle edit check: pass (move)'], all(res));
    assertOwnCommand(repo, { named: [SUITE], unnamed: [OLD] });
  });
});

test('[R220-08] a draft that changes the expected value of a staying case gets no retry', () => {
  withRepo({}, (repo) => {
    const right = without(without(without(BASE, COUNTED), SECOND), THIRD).map((row) =>
      row.startsWith('import { count, total }') ? "import { total } from '../../src/total.mjs';" : row,
    );
    const changed = right.map((row) => (row === '  assert.equal(sum, 1);' ? '  assert.equal(sum, 2);' : row));
    repo.write(OLD, fileText(changed));
    const at = BASE.indexOf('  assert.equal(sum, 1);') + 1;
    const res = repo.run(EDIT, ['retry', 'calc', 'S03']);
    assert.equal(res.status, 1, all(res));
    assert.deepEqual(outLines(res), [`Retry: none - locked assertion line changed: ${OLD}:${at}`], all(res));
  });
});

test('[R220-08] a draft that leaves one moved case in gets the retry', () => {
  withRepo({}, (repo) => {
    repo.write(OLD, fileText(without(BASE, SECOND)));
    const res = repo.run(EDIT, ['retry', 'calc', 'S03']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(
      outLines(res),
      ['Retry: restore', `Repair retry: S03 - ${OLD} still has a case of R1-03`],
      all(res),
    );
  });
});
