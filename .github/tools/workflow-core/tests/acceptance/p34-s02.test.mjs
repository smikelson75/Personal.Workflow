import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/oracle-edit.mjs';
const SUITE = 'tests/acceptance/p04-s09.test.mjs';
const PASS = 'Oracle edit check: pass (regression)';

const PHASE = [
  '# P04 - calc phase',
  '',
  '- **Harness:**',
  '  - run: `node --test`',
  '  - tag: test title starts with `[R3-01]`',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '',
  '## S11 - Regression cases for S09',
  '',
  '- **Kind:** test-fix',
  '- **Scope:** regression',
  '- **Adds:** R3-05',
  `- **Acceptance tests:** \`${SUITE}\``,
  '',
].join('\n');

// The stdout lines and exit code of `check` after the suite gains the new case plus `added` lines.
function checkAdded(added) {
  const repo = tempRepo();
  try {
    repo.write(SUITE, "import { test } from 'node:test';\n");
    const sha = repo.commit('base');
    repo.write(
      '.workflow/plans/calc/plan.md',
      `# Plan calc\n\n- Lane: standard\n- Tests locked: \`${sha}\`\n- Oracle: \`tests/acceptance\`\n`,
    );
    repo.write('.workflow/plans/calc/phase-04.md', PHASE);
    repo.commit('plan');
    const text = ["import { test } from 'node:test';", "test('[R3-05] slug is rejected', () => {", ...added, '});', ''];
    repo.write(SUITE, text.join('\n'));
    const res = repo.run(SCRIPT, ['check', 'calc', 'S11']);
    return { status: res.status, lines: res.stdout.trim().split(/\r?\n/), stderr: res.stderr };
  } finally {
    repo.cleanup();
  }
}

test('[R147-25] a bracketed ID inside fixture text of a new case is not a case tag', () => {
  for (const line of [
    "  const card = '- R9-01: see [R9-01]';",
    "  const suite = \"test('[R9-01] totals', () => {});\";",
    "  const title = '[R9-01] totals';",
    "  assert.equal(title, '[R9-01] totals');",
    "  assert.ok(out.includes('[R9-01] totals'));",
    '  // covers [R9-01] too',
  ]) {
    const res = checkAdded([line]);
    assert.deepEqual(res, { status: 0, lines: [PASS], stderr: '' }, line);
  }
});

test('[R147-26] a new case whose title starts with an ID outside Adds still fails, in every quote style', () => {
  for (const line of [
    "test('[R9-01] totals', () => {});",
    '  it("[R9-01] totals", () => {});',
    '  await t.test(`[R9-01] totals`, () => {});',
    '  [Fact(DisplayName = "[R9-01] totals")]',
  ]) {
    const res = checkAdded([line]);
    assert.equal(res.status, 1, line);
    assert.deepEqual(res.lines, [`Oracle edit check: fail - ${SUITE}:3 new case tag R9-01 is not in Adds`], line);
  }
});
