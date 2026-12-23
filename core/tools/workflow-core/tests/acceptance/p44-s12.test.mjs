import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/done-when.mjs';
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const ACCEPTANCE = 'tests/[id]/s.test.mjs';

// Every field of the phase is spec-valid; the paths under test are the only unusual content.
const PHASE = [
  '# P04 - Parser',
  '',
  '- **Outcome:** the parser reads totals',
  '- **Covers:** R3',
  '- **Invariants:** ES modules only',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`',
  '  - tag: test title starts with `[R3-01]`',
  '  - count: the `# pass N` line of the tap output',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '- **Gate:**',
  '  - suite: `node --test "tests/**/*.test.mjs"`',
  '  - traceability: `node trace.mjs R3-02`',
  '  - mutation: none',
  '',
  '## S02 - Parse totals',
  '',
  '- **Kind:** build',
  '- **Goal:** Parse totals works.',
  '- **Depends on:** none',
  '- **Tier:** junior - one rule',
  '- **Scenarios:**',
  '  - R3-02: Given `1 + 2`, when `total` runs, then it returns `3`.',
  `- **Acceptance tests:** \`${ACCEPTANCE}\``,
  '- **Files:** edit `src/total.mjs`',
  '- **Do not:** commit',
  '- **Done when:** written at Phase Review',
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

const passing = (title) => `import { test } from 'node:test';\n\ntest('${title}', () => {});\n`;

// A repository holding phase 04 of `calc` and one passing test file per `[path, title]`.
function withRepo(suites, fn) {
  const repo = tempRepo();
  try {
    repo.write(PHASE_FILE, PHASE);
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/`\n');
    repo.write('src/total.mjs', 'export const total = 1;\n');
    for (const [path, title] of suites) repo.write(path, passing(title));
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

// Runs `done-when.mjs <args>`, then the one line it prints in a shell from the repository root,
// and returns the titles of the tests that ran and the exit status of that line.
function runPrinted(repo, args) {
  const res = repo.run(SCRIPT, args);
  assert.equal(res.status, 0, `${args.join(' ')}: ${res.stdout}${res.stderr}`);
  const printed = res.stdout.split(/\r?\n/).filter(Boolean);
  assert.equal(printed.length, 1, `${args.join(' ')}: expected 1 line, got: ${res.stdout}`);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const ran = spawnSync(printed[0], { cwd: repo.dir, encoding: 'utf8', env, shell: true });
  const titles = [...ran.stdout.matchAll(/^\s*(?:not )?ok \d+ - (.*?)\r?$/gm)].map((match) => match[1]).sort();
  return { titles, status: ran.status };
}

// Each entry of `expected` is `input path -> titles that must run`; all inputs are compared at once.
function assertMutationRuns(repo, expected) {
  const actual = {};
  for (const path of Object.keys(expected)) {
    actual[path] = runPrinted(repo, ['mutation', 'calc', 'P04', path]);
  }
  const wanted = Object.fromEntries(
    Object.entries(expected).map(([path, titles]) => [path, { titles, status: 0 }]),
  );
  assert.deepEqual(actual, wanted, 'the printed line must run exactly the tests of the literally named path');
}

test('[R150-44] the mutation line runs the test of a [id] file, glob, and folder, not the test beside it', () => {
  withRepo(
    [
      ['app/[id]/a.test.mjs', 'in the [id] folder'],
      ['app/i/a.test.mjs', 'in the i folder'],
    ],
    (repo) => {
      assertMutationRuns(repo, {
        'app/[id]/a.test.mjs': ['in the [id] folder'],
        'app/[id]/*.test.mjs': ['in the [id] folder'],
        'app/[id]': ['in the [id] folder'],
      });
    },
  );
});

test('[R150-45] the own line of a build Card runs only its acceptance test in a [id] folder', () => {
  withRepo(
    [
      [ACCEPTANCE, '[R3-02] adds in the [id] folder'],
      ['tests/i/s.test.mjs', '[R3-02] adds in the i folder'],
    ],
    (repo) => {
      const ran = runPrinted(repo, ['own', 'calc', 'P04', 'S02']);
      assert.deepEqual(ran, { titles: ['[R3-02] adds in the [id] folder'], status: 0 });
    },
  );
});

test('[R150-46] the mutation line runs only the test in a literally named {a,b} or +(x) folder', () => {
  withRepo(
    [
      ['app/{a,b}/a.test.mjs', 'in the {a,b} folder'],
      ['app/+(x)/a.test.mjs', 'in the +(x) folder'],
      ['app/a/a.test.mjs', 'in the a folder'],
      ['app/x/a.test.mjs', 'in the x folder'],
    ],
    (repo) => {
      assertMutationRuns(repo, {
        'app/{a,b}/a.test.mjs': ['in the {a,b} folder'],
        'app/+(x)/a.test.mjs': ['in the +(x) folder'],
      });
    },
  );
});
