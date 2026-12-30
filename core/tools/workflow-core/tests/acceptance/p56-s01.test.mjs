import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/oracle-edit.mjs';
const PATH_OLD = 'tests/calc/p01-s01.test.mjs';
const PATH_OLD_CASED = 'tests/calc/P01-S01.test.mjs';
const PATH_UNIT = 'tests/calc/unit/p04-s03.test.mjs';

const PASS = 'Oracle edit check: pass (move)';
const FAIL = 'Oracle edit check: fail - ';

const SOURCE_TOTAL = [
  'export function total(items) {',
  '  return items.reduce((sum, item) => sum + item, 0);',
  '}',
  '',
].join('\n');
const SOURCE_RATE = [
  'export function rate(amounts) {',
  '  return amounts.reduce((sum, amount) => sum + amount / 10, 0);',
  '}',
  'if (process.argv[2]) process.stdout.write(String(rate(process.argv.slice(2).map(Number))));',
  '',
].join('\n');

const IMPORT_MOVED = "import { execFileSync } from 'node:child_process';";

const HEAD_LINES = [
  "import assert from 'node:assert/strict';",
  "import { spawnSync } from 'node:child_process';",
  IMPORT_MOVED,
  "import { test } from 'node:test';",
  '',
];
const CASE_01 = [
  "test('[R1-01] the command loads', () => {",
  "  const res = spawnSync(process.execPath, ['src/total.mjs']);",
  '  assert.equal(res.status, 0);',
  '});',
  '',
];
const CASE_02 = [
  "test('[R1-02] a rate applies to one amount', () => {",
  "  const out = execFileSync(process.execPath, ['src/rate.mjs', '10']);",
  "  assert.equal(String(out), '1');",
  '});',
  '',
];
const CASE_03 = [
  "test('[R1-03] a rate applies to two amounts', () => {",
  "  const out = execFileSync(process.execPath, ['src/rate.mjs', '10', '20']);",
  "  assert.equal(String(out), '3');",
  '});',
  '',
];

const OLD = [...HEAD_LINES, ...CASE_01, ...CASE_02, ...CASE_03].join('\n');
// The right draft: both moved cases and the import that only they used are gone.
const DRAFT = [...HEAD_LINES.filter((line) => line !== IMPORT_MOVED), ...CASE_01].join('\n');
// Removes only R1-02; R1-03 still needs the import.
const DRAFT_PARTIAL = [...HEAD_LINES, ...CASE_01, ...CASE_03].join('\n');

const UNIT = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  '',
  "const calc = await import('../../../src/rate.mjs').catch(() => ({}));",
  '',
  "test('[R1-02] a rate applies to one amount', () => {",
  '  const result = calc.rate([10]);',
  '  assert.equal(result, 1);',
  '});',
  '',
  "test('[R1-03] a rate applies to two amounts', () => {",
  '  const result = calc.rate([10, 20]);',
  '  assert.equal(result, 3);',
  '});',
  '',
].join('\n');

const planText = (sha) =>
  ['# Plan calc', '', '- Lane: standard', `- Tests locked: \`${sha}\``, '- Oracle: `tests/calc`', ''].join('\n');

// `oldPath` is how the Card spells the old file.
const phaseText = (oldPath) =>
  [
    '# P04 - calc phase',
    '',
    '- **Outcome:** calc works',
    '- **Harness:**',
    '  - run: `acme-test`',
    '  - tag: test title starts with `[R1-01]`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '',
    '## S03 - Move slow tests',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Goal:** move the logic cases into a unit suite',
    '- **Depends on:** none',
    '- **Restores:** R1-01, R1-02, R1-03',
    `- **Acceptance tests:** \`${oldPath}\`, \`${PATH_UNIT}\``,
    '- **Moves:**',
    `  - ${oldPath} -> ${PATH_UNIT}: moves R1-02, R1-03; stays R1-01`,
    '- **Done when:** PENDING',
    '',
  ].join('\n');

function withBase({ oldPath = PATH_OLD, ignoreCase }, fn) {
  const repo = tempRepo();
  try {
    if (ignoreCase !== undefined) {
      execFileSync('git', ['config', 'core.ignorecase', String(ignoreCase)], { cwd: repo.dir });
    }
    repo.write('src/total.mjs', SOURCE_TOTAL);
    repo.write('src/rate.mjs', SOURCE_RATE);
    repo.write(PATH_OLD, OLD);
    repo.write(PATH_UNIT, UNIT);
    const sha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', planText(sha));
    repo.write('.workflow/plans/calc/phase-04.md', phaseText(oldPath));
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

// The exit code and the non-blank stdout lines of `check calc S03` on the draft of the old file.
function assertCheck(repo, draft, status, line) {
  repo.write(PATH_OLD, draft);
  const res = repo.run(SCRIPT, ['check', 'calc', 'S03']);
  const context = `status=${res.status}\n${res.stdout}\n${res.stderr}`;
  assert.deepEqual(
    res.stdout.split(/\r?\n/).filter((text) => text.trim() !== ''),
    [line],
    context,
  );
  assert.equal(res.status, status, context);
}

test('[R220-01] check passes a move draft that removes the moved cases and names a case that is left', () => {
  withBase({}, (repo) => {
    assertCheck(repo, DRAFT, 0, PASS);
  });
  withBase({}, (repo) => {
    assertCheck(repo, DRAFT_PARTIAL, 1, `${FAIL}${PATH_OLD} still has a case of R1-03`);
  });
});

test('[R220-12] check reads a Card path in another letter case with core.ignorecase', () => {
  const options = { oldPath: PATH_OLD_CASED, ignoreCase: true };
  withBase(options, (repo) => {
    assertCheck(repo, DRAFT, 0, PASS);
  });
  withBase(options, (repo) => {
    assertCheck(repo, DRAFT_PARTIAL, 1, `${FAIL}${PATH_OLD_CASED} still has a case of R1-03`);
  });
});
