import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/focused-lint.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const CONFIG_ARGS = ['--config', 'a b&c$(x)'];
const MESSAGE = 'Unexpected var,\nuse let or const.';
const PRINTED_MESSAGE = 'Unexpected var, use let or const.';

const CLEAN = 'export const total = 1;\n';
const WITH_VAR = 'export const total = 1;\nvar x = 1\n';
const WITH_SPACES = 'export const total = 1;   \n';

// The synthetic lint script. It records each call in `logPath`, outside the repository.
// `override` replaces fields of the result, for the one fault a scenario names.
function lintScript(logPath, override) {
  return `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv, cwd: process.cwd() }) + '\\n');

const operation = argv[0];
const paths = argv.slice(argv.indexOf('--') + 1);
const files = paths.filter((path) => path.endsWith('.mjs') && existsSync(path));
const errors = [];
const unformatted = [];
for (const file of files) {
  let text = readFileSync(file, 'utf8');
  if (operation === 'fix' || operation === 'format') {
    text = text.replace(/[ \\t]+$/gm, '');
    writeFileSync(file, text);
  }
  text.split('\\n').forEach((line, index) => {
    if (line.startsWith('var ')) {
      errors.push({ file, line: index + 1, rule: 'no-var', message: ${JSON.stringify(MESSAGE)} });
    }
  });
  if (/[ \\t]+$/m.test(text)) unformatted.push(file);
}
const result = {
  files,
  errors,
  unformatted,
  exceptions: [],
  settings: [],
  cause: null,
  ...${JSON.stringify(override)},
};
console.log(JSON.stringify(result));
process.exitCode = result.cause !== null ? 1 : result.errors.length + result.unformatted.length > 0 ? 2 : 0;
`;
}

function card(id, title, scenario, testPath, files) {
  return [
    `## ${id} - ${title}`,
    '',
    '- **Kind:** build',
    `- **Goal:** ${title}.`,
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    '- **Scenarios:**',
    `  - ${scenario}`,
    `- **Acceptance tests:** \`${testPath}\``,
    `- **Files:** ${files}`,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the module exports named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    `- **Done when:** \`node --test ${testPath}\` exits 0`,
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
    '',
  ];
}

function mutationFixCard(files) {
  return [
    '## S08 - Kill P04 mutation survivors, round 1',
    '',
    '- **Kind:** fix',
    '- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason.',
    '- **Depends on:** none',
    '- **Tier:** senior - mutation fix round',
    '- **Restores:** mutation - round 1 of 3',
    '- **Round base:** `0123456789012345678901234567890123456789`',
    '- **Targets:**',
    '  - 1 src/total.mjs:1 ArithmeticOperator `1` -> `2`',
    '- **Critique:** none',
    '- **Confirmed equivalents:** none',
    `- **Files:** ${files}`,
    '- **Patterns:** none',
    '- **Decisions:** add or change assertions only in paths matching Files.',
    '- **Do not:** edit production code, `tests/*.test.mjs`, or a tool config; commit',
    '- **Done when:** `node --test tests/unit/total.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
    '',
  ];
}

function phaseText(extraCards) {
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1, R2',
    '- **Invariants:** ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex>"`; exclude `--test-skip-pattern="<regex>"`',
    '  - tag: test title starts with `[R1-01]`',
    '  - count: the `# pass N` line',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: none',
    '  - Path case: not applicable - no Card compares paths reported by Git',
    '- **Card Check:** 1 Cards checked (S02); 0 faults fixed (none); 0 unresolved',
    '- **Gate:**',
    '  - suite: `node --test --test-reporter=tap "tests/*.test.mjs"`',
    '  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace calc P04` R1-01 R2-01',
    '  - lock: `git diff --exit-code <Tests locked> -- tests`',
    '  - mutation: none',
    '',
    ...card(
      'S02',
      'Export the total',
      'R1-01: Given the module, when it is imported, then `total` is 1.',
      'tests/s02.test.mjs',
      'edit `src/total.mjs`; edit `README.md`',
    ),
    ...extraCards,
  ].join('\n');
}

// S01's base plus the `calc` P04 phase file, committed.
function fixture({ total = CLEAN, override = {}, extraCards = [], files = {} } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');

  repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
  repo.write('lint.workflow.json', `${JSON.stringify({ addon: 'acme-lint', args: CONFIG_ARGS })}\n`);
  repo.write(
    '.github/skills/acme-lint/SKILL.md',
    '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
  );
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath, override));
  repo.write(PHASE_FILE, phaseText(extraCards));
  repo.write('README.md', '# Demo\n');
  repo.write('src/total.mjs', total);
  repo.write('src/other.mjs', 'export const other = 2;\n');
  repo.write(
    'tests/s02.test.mjs',
    "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { total } from '../src/total.mjs';\ntest('[R1-01] total', () => {\n  assert.equal(total, 1);\n});\n",
  );
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  repo.commit('fixture');

  return {
    repo,
    read: (rel) => readFileSync(join(repo.dir, rel)),
    calls() {
      if (!existsSync(logPath)) return [];
      return readFileSync(logPath, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line).argv);
    },
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

// The copy layout: no WORKFLOW_HOME. `path`, when given, replaces every spelling of PATH.
function environment(path) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    const upper = key.toUpperCase();
    if (upper === 'WORKFLOW_HOME' || (path !== undefined && upper === 'PATH')) delete env[key];
  }
  if (path !== undefined) env.PATH = path;
  return env;
}

function lint(fx, args, path) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: fx.repo.dir,
    env: environment(path),
    encoding: 'utf8',
  });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `stdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

// A `setup` Card: built by the planner, with no scenario and no locked test.
function setupCard(files) {
  return [
    '## S04 - Lay out the totals folder',
    '',
    '- **Kind:** setup',
    '- **Goal:** The totals folder holds the modules later Cards build on.',
    '- **Depends on:** none',
    '- **Tier:** senior - setup Card',
    `- **Files:** ${files}`,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
    '',
  ];
}

function reviewFixCard(files) {
  return [
    '## S05 - Review round 1 fix: a total is read twice',
    '',
    '- **Kind:** fix',
    '- **Goal:** The total is read once.',
    '- **Depends on:** none',
    '- **Tier:** senior - review finding',
    '- **Restores:** review - a total is read twice',
    '- **Pre-fix:** 0123456789012345678901234567890123456789',
    `- **Files:** ${files}`,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the module exports named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
    '',
  ];
}

const lintLine = (file) => `lint: ${file}:2 no-var - ${PRINTED_MESSAGE}`;

test('[R193-30] check lints every file under a folder in a mutation fix Card, with or without a trailing slash', () => {
  for (const entry of ['tests/unit', 'tests/unit/']) {
    const fx = fixture({
      extraCards: mutationFixCard(`edit \`${entry}\``),
      files: { 'tests/unit/total.test.mjs': WITH_VAR, 'tests/unit/deep/sum.test.mjs': WITH_VAR },
    });
    try {
      const res = lint(fx, ['check', 'calc', 'P04', 'S08']);
      assert.equal(res.status, 1, `${entry}\n${res.note}`);
      assert.deepEqual(
        res.lines,
        [lintLine('tests/unit/deep/sum.test.mjs'), lintLine('tests/unit/total.test.mjs'), 'Lint checked: 2 files'],
        `${entry}\n${res.note}`,
      );
    } finally {
      fx.cleanup();
    }
  }
});

test('[R193-31] check lints the files under a folder of a build, setup, and Review fix Card, and no sibling folder', () => {
  const entry = 'edit `src/`';
  const fx = fixture({
    extraCards: [
      ...card(
        'S03',
        'Read the deep total',
        'R2-01: Given the deep module, when it is imported, then `total` is 1.',
        'tests/s03.test.mjs',
        entry,
      ),
      ...setupCard(entry),
      ...reviewFixCard(entry),
    ],
    files: { 'src/deep/total.mjs': WITH_VAR, 'src-old/a.mjs': WITH_VAR },
  });
  try {
    for (const [kind, id] of [['build', 'S03'], ['setup', 'S04'], ['Review fix', 'S05']]) {
      const res = lint(fx, ['check', 'calc', 'P04', id]);
      // src/ holds other.mjs, total.mjs, and deep/total.mjs. The error in deep/total.mjs stands at HEAD,
      // so it is not added by the Review fix Card and does not fail it.
      const old = kind === 'Review fix';
      const misses = old ? [] : [lintLine('src/deep/total.mjs')];
      assert.equal(res.status, old ? 0 : 1, `${kind}\n${res.note}`);
      assert.deepEqual(res.lines, [...misses, 'Lint checked: 3 files'], `${kind}\n${res.note}`);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R193-32] fix formats the files under a folder and leaves a sibling folder byte-identical', () => {
  const fx = fixture({
    extraCards: mutationFixCard('edit `tests/unit`'),
    files: { 'tests/unit/total.test.mjs': WITH_SPACES, 'tests/unit-old/a.test.mjs': WITH_SPACES },
  });
  try {
    const res = lint(fx, ['fix', 'calc', 'P04', 'S08']);
    assert.equal(res.status, 0, res.note);
    assert.equal(fx.read('tests/unit/total.test.mjs').toString('utf8'), CLEAN, res.note);
    assert.deepEqual(fx.read('tests/unit-old/a.test.mjs'), Buffer.from(WITH_SPACES), res.note);
    assert.deepEqual(res.lines, ['Lint checked: 1 files'], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R193-33] check reads brackets, braces, and +( ) in a glob as the folder names they are', () => {
  const folders = ['app/[id]', 'app/{a,b}', 'app/+(x)'];
  // The folders each name would also match if it were read as a pattern.
  const decoys = ['app/i', 'app/a', 'app/x'];
  const files = Object.fromEntries([...folders, ...decoys].map((folder) => [`${folder}/a.test.mjs`, WITH_VAR]));
  const actual = {};
  const expected = {};
  for (const folder of folders) {
    const fx = fixture({ extraCards: mutationFixCard(`edit \`${folder}/*.test.mjs\``), files });
    try {
      const res = lint(fx, ['check', 'calc', 'P04', 'S08']);
      actual[folder] = { status: res.status, lines: res.lines };
      expected[folder] = { status: 1, lines: [lintLine(`${folder}/a.test.mjs`), 'Lint checked: 1 files'] };
    } finally {
      fx.cleanup();
    }
  }
  assert.deepEqual(actual, expected);
});

test('[R193-34] fix formats the file in a bracket-named folder and no file the name would match as a pattern', () => {
  const fx = fixture({
    extraCards: mutationFixCard('edit `app/[id]/*.test.mjs`'),
    files: { 'app/[id]/a.test.mjs': WITH_SPACES, 'app/i/a.test.mjs': WITH_SPACES },
  });
  try {
    const res = lint(fx, ['fix', 'calc', 'P04', 'S08']);
    assert.equal(res.status, 0, res.note);
    assert.equal(fx.read('app/[id]/a.test.mjs').toString('utf8'), CLEAN, res.note);
    assert.deepEqual(fx.read('app/i/a.test.mjs'), Buffer.from(WITH_SPACES), res.note);
    assert.deepEqual(res.lines, ['Lint checked: 1 files'], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R193-35] check lints a file in a dot folder below **', () => {
  const fx = fixture({
    extraCards: mutationFixCard('edit `tests/**/*.test.mjs`'),
    files: { 'tests/.hidden/a.test.mjs': WITH_VAR },
  });
  try {
    const res = lint(fx, ['check', 'calc', 'P04', 'S08']);
    assert.equal(res.status, 1, res.note);
    // The glob also covers tests/s02.test.mjs, which is clean.
    assert.deepEqual(res.lines, [lintLine('tests/.hidden/a.test.mjs'), 'Lint checked: 2 files'], res.note);
  } finally {
    fx.cleanup();
  }
});
