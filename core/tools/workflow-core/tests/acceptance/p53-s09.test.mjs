import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const DONE_WHEN = 'core/skills/pull-work/scripts/done-when.mjs';
const CARD_CHECK = 'core/skills/pull-work/scripts/card-check.mjs';
const ORACLE_EDIT = 'core/skills/pull-work/scripts/oracle-edit.mjs';
const FIXTURE_LEAK = 'core/skills/pull-work/scripts/fixture-leak.mjs';
const GUARD = 'core/hooks/scripts/guard-locked-tests.mjs';

const PATH_ACCEPTANCE = 'tests/calc/p04-s02.test.mjs';
const PATH_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
const PATH_REGRESSION = 'tests/calc/unit/p04-s10.test.mjs';
const LITERAL = 'Alice Example total';
const TITLE_ACCEPTANCE = '[R3-01] the total of two amounts is printed';
const TITLE_UNIT = '[R3-02] an empty list totals 0';

const ACCEPTANCE = [
  "import assert from 'node:assert/strict';",
  "import { spawnSync } from 'node:child_process';",
  "import { test } from 'node:test';",
  '',
  `test('${TITLE_ACCEPTANCE}', () => {`,
  "  const res = spawnSync(process.execPath, ['bin/calc.mjs', '1', '2'], { encoding: 'utf8' });",
  "  assert.equal(res.stdout, '3\\n');",
  '  assert.equal(res.status, 0);',
  '});',
  '',
].join('\n');

const UNIT = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "const sums = await import('../../../src/total.mjs').catch(() => ({}));",
  '',
  `test('${TITLE_UNIT}', () => {`,
  `  const sum = sums.total([], '${LITERAL}');`,
  '  assert.equal(sum, 0);',
  '});',
  '',
].join('\n');

const HEADER = [
  '# P04 - Totals',
  '',
  '- **Outcome:** calc prints the total',
  '- **Covers:** R3',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`',
  '  - tag: test title starts with `[R3-01]`',
  '  - count: the `# pass N` line of the tap output',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '- **Gate:**',
  '  - suite: `node --test "tests/calc/*.test.mjs" "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"`',
  '  - traceability: `node trace.mjs R3-01 R3-02`',
  '  - mutation: none',
  '',
].join('\n');

const BUILD_CARD = [
  '## S02 - Print the total',
  '',
  '- **Kind:** build',
  '- **Goal:** calc prints the total of its amounts.',
  '- **Depends on:** none',
  '- **Tier:** junior - one rule',
  '- **Scenarios:**',
  '  - R3-01 (acceptance): Given the amounts 1 and 2, when `bin/calc.mjs` runs, then it prints `3` and exits 0.',
  '  - R3-02 (unit): Given an empty list, when `total` gets it, then it returns 0.',
  '- **Public functions:**',
  '  - src/total.mjs: total(items) -> number - used by bin/calc.mjs',
  `- **Acceptance tests:** \`${PATH_ACCEPTANCE}\`, \`${PATH_UNIT}\``,
  '- **Files:** create `src/total.mjs`; edit `bin/calc.mjs`',
  '- **Do not:** commit',
  '- **Done when:** `node --test --test-reporter=tap tests/calc/p04-s02.test.mjs` exits 0',
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

const MAIN_CARD = [
  '## S01 - Print the total',
  '',
  '- **Kind:** build',
  '- **Goal:** calc prints the total of its amounts.',
  '- **Depends on:** none',
  '- **Tier:** main - one rule',
  '- **Scenarios:**',
  '  - R3-02 (unit): Given an empty list, when `total` gets it, then it returns 0.',
  '- **Public functions:**',
  '  - src/total.mjs: total(items) -> number - used by bin/calc.mjs',
  `- **Acceptance tests:** \`${PATH_UNIT}\``,
  '- **Files:** create `src/total.mjs`; edit `bin/calc.mjs`',
  '- **Do not:** commit',
  '- **Done when:** `node --test --test-reporter=tap tests/calc/unit/p04-s02.test.mjs` exits 0',
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

const REGRESSION_CARD = [
  '## S10 - Regression for S02',
  '',
  '- **Kind:** test-fix',
  '- **Scope:** regression',
  '- **Goal:** prove the review finding.',
  '- **Depends on:** S02',
  '- **Tier:** junior - one case',
  '- **Adds:** R3-05',
  '- **Public functions:**',
  '  - src/total.mjs: total(items) -> number - used by bin/calc.mjs',
  `- **Acceptance tests:** \`${PATH_REGRESSION}\``,
  '- **Files:** none',
  '- **Do not:** commit',
  '- **Done when:** PENDING',
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

const planText = ({ lane, locked, next }) =>
  [
    '# Plan calc',
    '',
    `- Lane: ${lane}`,
    `- Next: ${next}`,
    `- Tests locked: ${locked}`,
    '- Oracle: `tests/calc`',
    '',
  ].join('\n');

function childEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function runScript(cwd, script, args, input = '') {
  const res = spawnSync(process.execPath, [join(repoRoot, script), ...args], {
    cwd,
    env: childEnv(),
    input,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const all = (res) => `status=${res.status}\n${res.stdout}\n${res.stderr}`;

// The base: a committed Project Repo, then a committed plan that names the first commit as its lock.
function withCalc({ lane = 'standard', cards = [BUILD_CARD] }, fn) {
  const repo = tempRepo();
  try {
    repo.write('bin/calc.mjs', 'process.exitCode = 0;\n');
    repo.write(PATH_ACCEPTANCE, ACCEPTANCE);
    repo.write(PATH_UNIT, UNIT);
    const sha = repo.commit('tests');
    const locked = lane === 'small' ? 'none (small lane)' : `\`${sha}\``;
    const next = lane === 'small' ? 'P04 S01' : 'P04 S02';
    repo.write('.workflow/plans/calc/plan.md', planText({ lane, locked, next }));
    repo.write('.workflow/plans/calc/phase-04.md', [HEADER, ...cards].join('\n'));
    repo.commit('plan');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R213-09] done-when own and before run both files and report each case under its own title', () => {
  withCalc({}, (repo) => {
    const command =
      'node --test --test-reporter=tap --test-name-pattern="\\[(R3-01|R3-02)\\]" ' + `${PATH_ACCEPTANCE} ${PATH_UNIT}`;

    const own = runScript(repo.dir, DONE_WHEN, ['own', 'calc', 'P04', 'S02']);
    assert.equal(own.status, 0, all(own));
    assert.equal(own.stdout, `${command}\n`, all(own));

    const before = runScript(repo.dir, DONE_WHEN, ['before', 'calc', 'P04', 'S02']);
    assert.equal(before.status, 0, all(before));
    assert.equal(before.stdout, `Pre-Dispatch: fails\n${command}\n`, all(before));

    const printed = before.stdout.split('\n')[1];
    const run = spawnSync(printed, { cwd: repo.dir, env: childEnv(), shell: true, encoding: 'utf8' });
    const reported = run.stdout.split(/\r?\n/).map((line) => line.trim().replace(/^not ok \d+ - /, 'not ok - '));
    assert.equal(run.status, 1, all(run));
    assert.ok(reported.includes(`not ok - ${TITLE_ACCEPTANCE}`), all(run));
    assert.ok(reported.includes(`not ok - ${TITLE_UNIT}`), all(run));
  });
});

test('[R213-10] the guard denies an edit of the locked unit suite and card-check names a change on disk', () => {
  withCalc({}, (repo) => {
    const cwd = realpathSync.native(repo.dir);
    const event = {
      tool_name: 'Edit',
      tool_input: { file_path: join(cwd, PATH_UNIT), old_string: 'sum, 0', new_string: 'sum, 1' },
      agent_type: 'junior-engineer',
      agent_id: 'a1',
      cwd,
    };

    const guard = runScript(cwd, GUARD, [], JSON.stringify(event));
    assert.equal(guard.status, 0, all(guard));
    const decision = JSON.parse(guard.stdout);
    assert.equal(decision.permissionDecision, 'deny', all(guard));
    assert.equal(decision.hookSpecificOutput?.permissionDecision, 'deny', all(guard));
    assert.ok(decision.permissionDecisionReason.startsWith(`${PATH_UNIT} is a locked acceptance test`), all(guard));

    repo.write(PATH_UNIT, UNIT.replace('sum, 0', 'sum, 1'));
    const check = runScript(repo.dir, CARD_CHECK, ['calc', 'S02']);
    assert.equal(check.stdout, `Oracle changed: ${PATH_UNIT}\n`, all(check));
    assert.equal(check.status, 1, all(check));
  });
});

test('[R213-11] a small-lane main Card that changes the committed locked unit suite fails its check', () => {
  withCalc({ lane: 'small', cards: [MAIN_CARD] }, (repo) => {
    repo.write(PATH_UNIT, UNIT.replace('sum, 0', 'sum, 1'));

    const check = runScript(repo.dir, CARD_CHECK, ['calc', 'S01']);
    assert.equal(check.stdout, `Oracle changed: ${PATH_UNIT}\n`, all(check));
    assert.equal(check.status, 1, all(check));
  });
});

test('[R213-12] a new regression unit file passes oracle-edit, and fixture-leak reads the unit suite', () => {
  withCalc({ cards: [BUILD_CARD, REGRESSION_CARD] }, (repo) => {
    repo.write(
      PATH_REGRESSION,
      [
        "import assert from 'node:assert/strict';",
        "import { test } from 'node:test';",
        "const sums = await import('../../../src/total.mjs').catch(() => ({}));",
        '',
        "test('[R3-05] a refund is subtracted', () => {",
        '  const sum = sums.total([5, -2]);',
        '  assert.equal(sum, 3);',
        '});',
        '',
      ].join('\n'),
    );

    const edit = runScript(repo.dir, ORACLE_EDIT, ['check', 'calc', 'S10']);
    assert.equal(edit.stdout, 'Oracle edit check: pass (regression)\n', all(edit));
    assert.equal(edit.status, 0, all(edit));

    repo.write('spec.md', '# Spec\n\n- calc adds the amounts and prints the result.\n');
    repo.write('src/total.mjs', `export const owner = '${LITERAL}';\n`);
    const args = ['--spec', 'spec.md', '--tests', PATH_UNIT, '--src', 'src/total.mjs'];
    const leak = runScript(repo.dir, FIXTURE_LEAK, args);
    assert.equal(leak.stdout, `src/total.mjs:1: test literal "${LITERAL}"\nfixture-leak: 1 hits\n`, all(leak));
    assert.equal(leak.status, 1, all(leak));
  });
});
