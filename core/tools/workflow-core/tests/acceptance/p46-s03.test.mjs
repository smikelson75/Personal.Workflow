import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/done-when.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const LINT_CONFIG = '{"addon": "acme-lint", "args": ["--config", "a b&c$(x)"]}\n';

// Synthetic add-on; `done-when.mjs` only names the focused check and never runs it.
const LINT_SCRIPT = `console.log(JSON.stringify({ files: [], errors: [], unformatted: [], exceptions: [], settings: [], cause: null }));
`;

const PLAN = [
  '# calc plan',
  '',
  '- Lane: standard',
  '- Next: P04',
  '- Tests locked: `abc1234`',
  '- Oracle: `tests/acceptance/`, `tests/s02.test.mjs`',
  '',
  '## Phases',
  '',
  '- P04 - Parser: in progress',
  '',
].join('\n');

// S02 holds the `{regression-exclude}` placeholder, so `--exclude` shows in the Card's own line.
const PHASE = [
  '# P04 - Parser',
  '',
  '- **Outcome:** the parser reads tokens',
  '- **Covers:** R3',
  '- **Invariants:** ES modules only',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`',
  '  - tag: test title starts with `[R3-01]`',
  '  - count: the `# pass N` line',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '- **Gate:**',
  '  - suite: `node --test "tests/*.test.mjs" "tests/unit/*.test.mjs"`',
  '  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace calc P04` R3-02',
  '  - lock: `git diff --exit-code abc1234 -- tests/acceptance`',
  '  - mutation: none',
  '',
  '## S02 - Slice S02',
  '',
  '- **Kind:** build',
  '- **Goal:** slice S02 works',
  '- **Depends on:** none',
  '- **Tier:** junior - fixture',
  '- **Scenarios:**',
  '  - R3-02: Given `1 + 2`, when `total` runs, then it returns `3`.',
  '- **Acceptance tests:** `tests/s02.test.mjs`',
  '- **Files:** edit `src/total.mjs`',
  '- **Patterns:** `src/total.mjs:1 - the export form`',
  '- **Decisions:** the module keeps its export',
  '- **Do not:** edit `tests/acceptance/**`; add dependencies',
  '- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" tests/s02.test.mjs` exits 0',
  '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
  '',
].join('\n');

// The base: a `Lint Config`, the synthetic add-on, and phase 04 of `calc` with `build` Card S02.
function withRepo(fn, { lintConfig = true } = {}) {
  const repo = tempRepo();
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: acme-stack\n');
    if (lintConfig) repo.write('lint.workflow.json', LINT_CONFIG);
    repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', LINT_SCRIPT);
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write('.workflow/plans/calc/phase-04.md', PHASE);
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('tests/s02.test.mjs', "import { test } from 'node:test';\n\ntest('[R3-02] adds', () => {});\n");
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function tapCard(repo, ...options) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [SCRIPT, 'tap', '--card', 'calc', 'P04', 'S02', ...options], {
    cwd: repo.dir,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const outLines = (text) => text.replace(/\r?\n$/, '').split(/\r?\n/);

const SENIOR_CHECK = /^node .*focused-lint\.mjs["']? check calc P04 S02 --engineer senior$/;
const PLAIN_CHECK = /^node .*focused-lint\.mjs["']? check calc P04 S02$/;

test('[R197-15] tap --card --engineer senior ends the focused check line with --engineer senior, in any order with --exclude', () => {
  withRepo((repo) => {
    const senior = tapCard(repo, '--engineer', 'senior');
    assert.equal(senior.status, 0, senior.stderr);
    const seniorLines = outLines(senior.stdout);
    assert.equal(seniorLines.length, 2, `expected 2 lines, got: ${senior.stdout}`);
    assert.match(seniorLines[1], SENIOR_CHECK);

    for (const options of [
      ['--exclude', 'R1-01', '--engineer', 'senior'],
      ['--engineer', 'senior', '--exclude', 'R1-01'],
    ]) {
      const res = tapCard(repo, ...options);
      assert.equal(res.status, 0, `${options.join(' ')}: ${res.stderr}`);
      const printed = outLines(res.stdout);
      assert.equal(printed.length, 2, `${options.join(' ')}: ${res.stdout}`);
      assert.match(printed[0], /--test-skip-pattern="R1-01"/, options.join(' '));
      assert.match(printed[0], /tests\/s02\.test\.mjs/, options.join(' '));
      assert.equal(printed[1], seniorLines[1], options.join(' '));
    }

    const plain = tapCard(repo);
    assert.equal(plain.status, 0, plain.stderr);
    assert.match(outLines(plain.stdout).at(-1), PLAIN_CHECK);
  });
});

test('[R197-16] without a Lint Config --engineer senior adds no focused check, and a bad --engineer exits 2', () => {
  withRepo(
    (repo) => {
      const res = tapCard(repo, '--engineer', 'senior');
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /tests\/s02\.test\.mjs/);
      assert.doesNotMatch(res.stdout, /focused-lint\.mjs/);

      for (const options of [
        ['--engineer', 'junior'],
        ['--engineer', 'senior', '--engineer', 'senior'],
        ['--engineer'],
      ]) {
        const bad = tapCard(repo, ...options);
        assert.equal(bad.status, 2, `${options.join(' ')}: ${bad.stdout}${bad.stderr}`);
      }
    },
    { lintConfig: false },
  );
});
