import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/oracle-edit.mjs';
const PATH_SOURCE = 'src/total.mjs';
const PATH_TOTAL = 'tests/calc/unit/total.test.mjs';
const PATH_TOTAL_CASED = 'tests/calc/unit/Total.test.mjs';
const PATH_RATE = 'tests/calc/rate.test.mjs';
const PATH_NEW = 'tests/calc/unit/new.test.mjs';

const FAIL = 'Oracle edit check: fail - ';
const PASS = 'Oracle edit check: pass (call)';

const ENTRY = 'src/total.mjs: total(items) -> total({ items, currency })';
const ENTRY_RENAMED = 'src/total.mjs: total(items) -> sumOf(items)';

const SOURCE = ['export function total(items) {', '  return items.reduce((sum, item) => sum + item, 0);', '}', ''].join(
  '\n',
);

const TOTAL = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { total } from '../../../src/total.mjs';",
  '',
  "test('[R3-01] a list is added up', () => {",
  '  const sum = total([2, 3]);',
  '  assert.equal(sum, 5);',
  '});',
  '',
].join('\n');
const ASSERT_LINE = 7;

const TOTAL_NEW_CALL = TOTAL.replace(
  'const sum = total([2, 3]);',
  "const sum = total({ items: [2, 3], currency: 'EUR' });",
);
const TOTAL_RENAMED = TOTAL.replace('import { total }', 'import { sumOf }').replace('= total(', '= sumOf(');

// Holds `totals`, and neither `total` nor `sumOf` as a word.
const RATE = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { rate } from '../../src/rate.mjs';",
  '',
  "test('[R3-02] a rate applies to totals', () => {",
  '  const totals = [10];',
  '  const result = rate(totals);',
  '  assert.equal(result, 1);',
  '});',
  '',
].join('\n');
const RATE_DRAFT = RATE.replace('const totals = [10];', 'const totals = [10, 0];');

// A new file with no line that matches the assert regex, so being new is its only fault.
const NEW_FILE = [
  "import { total } from '../../../src/total.mjs';",
  "export const sample = () => total({ items: [1], currency: 'EUR' });",
  '',
].join('\n');

const planText = (lane, sha) =>
  [
    '# Plan calc',
    '',
    `- Lane: ${lane}`,
    ...(sha ? [`- Tests locked: \`${sha}\``] : []),
    '- Oracle: `tests/calc`',
    '',
  ].join('\n');

const HEADER = [
  '# P04 - calc phase',
  '',
  '- **Outcome:** calc works',
  '- **Harness:**',
  '  - run: `node --test`',
  '  - tag: test title starts with `[R3-01]`',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '',
].join('\n');

const S04 = [
  '## S04 - Totals',
  '',
  '- **Kind:** build',
  '- **Goal:** sum the items',
  '- **Public functions:** `total(items)`',
  '',
].join('\n');

// `calls` is the lines of the `Changed calls` field, or null for a Card without the field.
const callCard = ({ paths = [PATH_TOTAL], calls = [`  - ${ENTRY}`] } = {}) =>
  [
    '## S10 - Changed calls for S04',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** call',
    '- **Goal:** follow the new shape of the function',
    '- **Restores:** R3-01',
    `- **Acceptance tests:** ${paths.map((path) => `\`${path}\``).join(', ')}`,
    ...(calls === null ? [] : ['- **Changed calls:**', ...calls]),
    '- **Done when:** PENDING',
    '',
  ].join('\n');

function withRepo({ lane = 'standard', card = callCard(), ignoreCase }, fn) {
  const repo = tempRepo();
  try {
    if (ignoreCase !== undefined) {
      execFileSync('git', ['config', 'core.ignorecase', String(ignoreCase)], { cwd: repo.dir });
    }
    repo.write('README.md', 'calc\n');
    repo.write(PATH_SOURCE, SOURCE);
    repo.write(PATH_TOTAL, TOTAL);
    repo.write(PATH_RATE, RATE);
    const sha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', planText(lane, lane === 'standard' ? sha : null));
    repo.write('.workflow/plans/calc/phase-04.md', `${HEADER}\n${S04}\n${card}`);
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const check = (repo) => repo.run(SCRIPT, ['check', 'calc', 'S10']);
const all = (res) => `status=${res.status}\n${res.stdout}\n${res.stderr}`;
const outLines = (res) => res.stdout.split(/\r?\n/).filter((line) => line.trim() !== '');

function assertPass(repo) {
  const res = check(repo);
  assert.equal(res.status, 0, all(res));
  assert.deepEqual(outLines(res), [PASS], all(res));
}

function assertFail(repo, misses) {
  const res = check(repo);
  assert.equal(res.status, 1, all(res));
  assert.deepEqual(
    outLines(res),
    misses.map((miss) => `${FAIL}${miss}`),
    all(res),
  );
}

test('[R147-102] a draft that changes only how the listed function is called passes', () => {
  withRepo({}, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL);
    assertPass(repo);
  });
  // A renamed function: the import and the call change. The entry stands in backticks.
  withRepo({ card: callCard({ calls: [`  - \`${ENTRY_RENAMED}\``] }) }, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_RENAMED);
    assertPass(repo);
  });
  withRepo({ lane: 'small' }, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL);
    assertPass(repo);
  });
});

test('[R147-103] a draft that also changes an assert line fails for the removed and the added line', () => {
  withRepo({}, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL.replace('assert.equal(sum, 5);', 'assert.equal(sum, 6);'));
    const miss = `${PATH_TOTAL}:${ASSERT_LINE} assert line changed`;
    assertFail(repo, [miss, miss]);
  });
});

test('[R147-104] a locked file outside the Card, one with no changed function, and a new file each fail', () => {
  withRepo({}, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL);
    repo.write(PATH_RATE, RATE_DRAFT);
    assertFail(repo, [`${PATH_RATE} outside the Card's Acceptance tests`]);
  });
  const both = callCard({ paths: [PATH_TOTAL, PATH_RATE], calls: [`  - ${ENTRY_RENAMED}`] });
  withRepo({ card: both }, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_RENAMED);
    repo.write(PATH_RATE, RATE_DRAFT);
    assertFail(repo, [`${PATH_RATE} calls no changed function`]);
  });
  withRepo({ card: callCard({ paths: [PATH_TOTAL, PATH_NEW] }) }, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL);
    repo.write(PATH_NEW, NEW_FILE);
    assertFail(repo, [`${PATH_NEW} is a new file`]);
  });
});

test('[R147-105] a call Card with no usable Changed calls line fails', () => {
  // No draft here: the missing or unusable field is the only fault of each fixture.
  withRepo({ card: callCard({ calls: null }) }, (repo) => {
    assertFail(repo, ['no Changed calls line']);
  });
  withRepo({ card: callCard({ calls: [] }) }, (repo) => {
    assertFail(repo, ['no Changed calls line']);
  });
  withRepo({ card: callCard({ calls: ['  - src/total.mjs: total(items)'] }) }, (repo) => {
    assertFail(repo, ['Changed calls line not usable: src/total.mjs: total(items)']);
  });
});

test('[R147-106] the Card path matches the Git path in any letter case only with core.ignorecase', () => {
  const card = callCard({ paths: [PATH_TOTAL_CASED] });
  withRepo({ card, ignoreCase: true }, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL);
    assertPass(repo);
    // The lines of the file are still read, and the printed path is the one Git reports.
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL.replace('assert.equal(sum, 5);', 'assert.equal(sum, 6);'));
    const miss = `${PATH_TOTAL}:${ASSERT_LINE} assert line changed`;
    assertFail(repo, [miss, miss]);
  });
  withRepo({ card, ignoreCase: false }, (repo) => {
    repo.write(PATH_TOTAL, TOTAL_NEW_CALL);
    assertFail(repo, [`${PATH_TOTAL} outside the Card's Acceptance tests`]);
  });
});
