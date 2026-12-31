import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/review-exceptions.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const API = 'src/api.mjs';
const REASON = 'callback API fixes the name';

// The synthetic lint script: it covers existing .mjs files and reports each line that holds `lint-off` as a
// `Lint Exception` with the scope, rules, reason, and until written on that line. With `--at <ref>` it reads the
// paths at that commit. It records each call in `logPath`, outside the repository.
function lintScript(logPath) {
  return `import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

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
}

// A lint script whose run is unusable.
function brokenLintScript(logPath) {
  return `import { appendFileSync } from 'node:fs';

appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv: process.argv.slice(2) }) + '\\n');
console.log(JSON.stringify({ files: [], errors: [], unformatted: [], exceptions: [], settings: [], cause: 'acme tool is not installed' }));
process.exitCode = 1;
`;
}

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

const VERIFY_CARD = [
  '## S06 - Verify the totals',
  '',
  '- **Kind:** verify',
  '- **Goal:** the totals stay readable.',
  '- **Depends on:** none',
  '- **Tier:** junior - one test',
  '- **Scenarios:**',
  '  - Q-totals: Given the module, when it is imported, then `total1` is 1.',
  '- **Acceptance tests:** `tests/acceptance/p04-s06.test.mjs`',
  '- **Files:** none',
  '- **Done when:** `node --test tests/acceptance/p04-s06.test.mjs` exits 0',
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

const gitTry = (repo, ...args) =>
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.dir, encoding: 'utf8' });

const git = (repo, ...args) => {
  const res = gitTry(repo, ...args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

// main holds the plan and the sources; `workflow/calc-p04` holds the Phase file and the branch's changes.
function withRepo(
  { lintConfig = true, broken = false, cards = [BUILD_CARD], apiText = branchApi(), more = {}, mainFiles = {} },
  fn,
) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    if (lintConfig) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write(
      '.github/skills/acme-lint/scripts/lint-check.mjs',
      broken ? brokenLintScript(logPath) : lintScript(logPath),
    );
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write('src/total.mjs', source('total'));
    repo.write(API, api());
    repo.write('src/old.mjs', source('old'));
    for (const [path, text] of Object.entries(mainFiles)) repo.write(path, text);
    repo.commit('chore: base');
    git(repo, 'switch', '-c', 'workflow/calc-p04');
    repo.write(PHASE_FILE, phaseText(...cards));
    repo.write(API, apiText);
    repo.write('tests/acceptance/p04-s02.test.mjs', testFile());
    for (const [path, text] of Object.entries(more)) repo.write(path, text);
    repo.commit('feat(calc): Export the totals');
    fn({
      repo,
      calls() {
        if (!existsSync(logPath)) return [];
        return readFileSync(logPath, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line).argv);
      },
    });
  } finally {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  }
}

function run({ repo }, ...args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    note: `${args.join(' ')}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

// Exit 0 and stdout exactly these lines.
function assertPrints(res, lines, label = '') {
  assert.equal(res.status, 0, `${label}\n${res.note}`);
  assert.equal(res.stdout.replace(/\r\n/g, '\n'), lines.map((line) => `${line}\n`).join(''), `${label}\n${res.note}`);
}

// Commits new content of src/api.mjs on the branch.
function commitApi({ repo }, text, subject = 'fix(calc): Change the api') {
  repo.write(API, text);
  return repo.commit(subject);
}

test('[R198-01] sweep prints only the unplanned exception that is new on the branch, outside the Oracle', () => {
  const oldModule = source('old', { 3: off(['no-shadow'], { reason: 'held by main' }) });
  const more = {
    'src/total.mjs': source('total', { 5: off(['no-shadow']) }),
    'src/old.mjs': source('old', { 3: off(['no-shadow'], { reason: 'held by main' }), 8: 'export const old8 = 80;' }),
    'tests/acceptance/p04-s02.test.mjs': testFile(off(['no-shadow'], { reason: 'in a locked test' })),
  };
  withRepo({ mainFiles: { 'src/old.mjs': oldModule }, more }, (fx) => {
    assertPrints(run(fx, 'sweep', 'calc', 'P04'), [printed(30)]);
  });
});

test('[R198-05] merge judges an exception again only when the merge changed its code', () => {
  const cases = [
    { line: 5, lines: [] },
    { line: 31, lines: [printed(30)] },
  ];
  for (const { line, lines } of cases) {
    withRepo({}, (fx) => {
      const changed = `export const api${line} = ${line}0;`;
      git(fx.repo, 'switch', 'main');
      commitApi(fx, api({ [line]: changed }), 'feat: change the api on main');
      git(fx.repo, 'switch', 'workflow/calc-p04');
      // Changes on neighbor lines can conflict; the merge commit holds both changes either way.
      gitTry(fx.repo, 'merge', '--no-ff', '--no-commit', 'main');
      const merge = commitApi(fx, branchApi({ [line]: changed }), 'merge main');
      assert.equal(git(fx.repo, 'rev-list', '--parents', '-n', '1', merge).split(' ').length, 3, 'fixture: a merge');

      assertPrints(run(fx, 'merge', 'calc', merge), lines, `the merge changes line ${line}`);
    });
  }
});

test('[R198-06] without a Lint Config, with an unusable add-on, outside a code Phase, and on bad arguments', () => {
  withRepo({ lintConfig: false }, (fx) => {
    assertPrints(run(fx, 'sweep', 'calc', 'P04'), [], 'no Lint Config');
    assert.deepEqual(fx.calls(), []);
  });

  withRepo({ broken: true }, (fx) => {
    const res = run(fx, 'sweep', 'calc', 'P04');
    assert.equal(res.status, 3, res.note);
    assert.equal(
      res.stdout.replace(/\r\n/g, '\n'),
      'Lint stopped: acme tool is not installed\nContinue: run /acme-lint in a fresh Conversation.\n',
      res.note,
    );
  });

  withRepo({ cards: [VERIFY_CARD] }, (fx) => {
    const res = run(fx, 'sweep', 'calc', 'P04');
    assert.equal(res.status, 4, res.note);
    assert.equal(res.stdout.replace(/\r\n/g, '\n'), 'Review scope: not a code Phase\n', res.note);
  });

  withRepo({}, (fx) => {
    const res = run(fx, 'sweep', 'calc');
    assert.equal(res.status, 2, res.note);
    assert.ok(
      res.stderr.split(/\r?\n/).some((line) => line.startsWith('usage: node review-exceptions.mjs')),
      res.note,
    );
  });
});

test('[R198-11] refix prints a changed exception of a file with the -diff attribute', () => {
  withRepo({}, (fx) => {
    const preFix = git(fx.repo, 'rev-parse', 'HEAD');
    commitApi(fx, branchApi({}, { reason: 'the caller fixes the name' }));
    fx.repo.write('.git/info/attributes', `${API} -diff\n`);
    assert.equal(git(fx.repo, 'status', '--porcelain'), '', 'fixture: the attribute changes no file');

    assertPrints(run(fx, 'refix', 'calc', preFix), [printed(30, 'the caller fixes the name')]);
  });
});
