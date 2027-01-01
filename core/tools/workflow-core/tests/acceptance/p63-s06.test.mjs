import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/review-exceptions.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const API = 'src/api.mjs';
const REASON = 'callback API fixes the name';
const TRAILER = 'Audit-Review: P04 sweep contract=1 trust=0 sibling=0 fix=0 dropped=0';

// The synthetic lint script: it covers existing .mjs files and reports each line that holds `lint-off` as a
// `Lint Exception` with the scope, rules, reason, and until written on that line. With `--at <ref>` it reads the
// paths at that commit.
const LINT_SCRIPT = `import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);

const separator = argv.indexOf('--');
const options = argv.slice(1, separator);
const ref = options.includes('--at') ? options[options.indexOf('--at') + 1] : null;

function textOf(path) {
  if (ref === null) return existsSync(path) ? readFileSync(path, 'utf8') : null;
  const res = spawnSync('git', ['show', ref + ':' + path.replace(/^\\.\\//, '')], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout : null;
}

const files = [];
const exceptions = [];
for (const file of argv.slice(separator + 1)) {
  const text = file.endsWith('.mjs') ? textOf(file) : null;
  if (text === null) continue;
  files.push(file);
  text.split('\\n').forEach((line, index) => {
    const at = line.indexOf('lint-off ');
    if (at === -1) return;
    const { scope, rules, reason, until } = JSON.parse(line.slice(at + 'lint-off '.length));
    exceptions.push({ file, line: index + 1, scope, rules, reason, until });
  });
}
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions, settings: [], cause: null }));
`;

const off = (rules, { scope = 'line', reason = REASON } = {}) =>
  `// lint-off ${JSON.stringify({ scope, rules, reason, until: null })}`;

// A module of `count` lines; `at` maps a line number to the text of that line.
function source(name, at = {}, count = 10) {
  const lines = Array.from({ length: count }, (_, index) => at[index + 1] ?? `export const ${name}${index + 1} = 1;`);
  return `${lines.join('\n')}\n`;
}

// src/api.mjs with 60 lines; `at` replaces lines.
const api = (at = {}) => source('api', at, 60);

// src/api.mjs as the branch holds it: the unplanned exception at line 30.
const branchApi = (at = {}, options = {}) => api({ 30: off(['no-shadow'], options), ...at });

const printed = (line, reason = REASON) => `Lint Exception: ${API}:${line} - no-shadow - ${reason}`;

const PLAN = [
  '# Plan: calc',
  '',
  '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
  '- Lane: standard',
  '- Oracle: `tests/acceptance`',
  '',
].join('\n');

const HEADER = [
  '# P04 - Totals',
  '',
  '- **Outcome:** a user can read a total',
  '- **Covers:** R1',
  '- **Invariants:** ES modules, zero dependencies.',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex>"`; exclude `--test-skip-pattern="<regex>"`',
  '  - tag: test title starts with `[R1-01]`',
  '  - count: the `# pass N` line',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '- **Old lint errors:** none',
  '- **Gate:**',
  '  - suite: `node --test --test-reporter=tap "tests/acceptance/*.test.mjs"`',
  '  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`',
  '  - mutation: none',
  '',
];

const BUILD_CARD = [
  '## S02 - Totals',
  '',
  '- **Kind:** build',
  '- **Goal:** the totals.',
  '- **Depends on:** none',
  '- **Tier:** senior - the callback signature is fixed',
  '- **Scenarios:**',
  '  - R1-01: Given the module, when it is imported, then `total1` is 1.',
  '- **Acceptance tests:** `tests/acceptance/p04-s02.test.mjs`',
  '- **Files:** edit `src/total.mjs`; edit `src/api.mjs`; edit `src/old.mjs`',
  '- **Lint exceptions:**',
  `  - add src/total.mjs - no-shadow - line - ${REASON}`,
  '- **Patterns:** `src/old.mjs:1 - export form`',
  '- **Decisions:** the modules export named constants only.',
  '- **Do not:** edit `tests/acceptance/**`; add dependencies',
  '- **Done when:** `node --test tests/acceptance/p04-s02.test.mjs` exits 0',
  '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
  '- **Lint checked:** 3 files',
  `  - unplanned \`${API}\` - no-shadow - line - ${REASON}`,
  '',
];

const blockedCard = (diagnosis) => [
  '## S07 - Review round 1 fix: totals',
  '',
  '- **Kind:** fix',
  '- **Goal:** the totals are right.',
  '- **Depends on:** S02',
  '- **Tier:** senior - one module',
  '- **Files:** edit `src/total.mjs`',
  '- **Done when:** `node --test tests/acceptance/p04-s02.test.mjs` exits 0',
  `- **Diagnosis:** ${diagnosis}`,
  '',
];

const phaseText = (...cards) => [...HEADER, ...cards.flat()].join('\n');

const testFile = (extra = '') =>
  [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    "import { total1 } from '../../src/total.mjs';",
    ...(extra === '' ? [] : [extra]),
    "test('[R1-01] total', () => {",
    '  assert.equal(total1, 1);',
    '});',
    '',
  ].join('\n');

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// main holds the plan and the sources. `workflow/calc-p04` holds the Phase file and the exception at line 30 of
// src/api.mjs, then the commit that blocks Card S07 with `diagnosis` and carries the round's trailer.
function withBlockedRound(diagnosis, fn) {
  const repo = tempRepo();
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', LINT_SCRIPT);
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write('src/total.mjs', source('total'));
    repo.write(API, api());
    repo.write('src/old.mjs', source('old'));
    repo.commit('chore: base');
    git(repo, 'switch', '-c', 'workflow/calc-p04');
    repo.write(PHASE_FILE, phaseText(BUILD_CARD));
    repo.write(API, branchApi());
    repo.write('tests/acceptance/p04-s02.test.mjs', testFile());
    repo.commit('feat(calc): Export the totals');
    repo.write(PHASE_FILE, phaseText(BUILD_CARD, blockedCard(diagnosis)));
    repo.commit(`docs(calc): block S07\n\n${TRAILER}`);
    assert.equal(
      git(repo, 'log', '-1', '--format=%s%n%(trailers:key=Audit-Review)'),
      `docs(calc): block S07\n${TRAILER}`,
      'fixture: the block commit holds its subject and trailer',
    );
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function sweep(repo) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return spawnSync(process.execPath, [SCRIPT, 'sweep', 'calc', 'P04'], { cwd: repo.dir, env, encoding: 'utf8' });
}

test('[R198-13] sweep reads the trailer, the subject, and the Card of a real block commit', () => {
  const cases = [
    {
      label: 'the Diagnosis names src/api.mjs:30',
      diagnosis: `the change at ${API}:30 broke a locked test`,
      stdout: `${printed(30)}\n`,
    },
    {
      label: 'the Diagnosis names no line',
      diagnosis: 'the fix round stopped on a failing test of src/total.mjs',
      stdout: '',
    },
  ];
  for (const { label, diagnosis, stdout } of cases) {
    withBlockedRound(diagnosis, (repo) => {
      const res = sweep(repo);
      const note = `${label}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`;
      assert.equal(res.status, 0, note);
      assert.equal(res.stdout.replace(/\r\n/g, '\n'), stdout, note);
    });
  }
});
