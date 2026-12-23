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

const call = (operation, ...paths) => [operation, ...CONFIG_ARGS, '--', ...paths];

test('[R193-10] check prints a lint line for an error in a Card file, on one line, and exits 1', () => {
  const fx = fixture({ total: WITH_VAR });
  try {
    const res = lint(fx, ['check', 'calc', 'P04', 'S02']);
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(
      res.lines,
      [`lint: src/total.mjs:2 no-var - ${PRINTED_MESSAGE}`, 'Lint checked: 1 files'],
      res.note,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R193-11] check prints a format line for an unformatted Card file and exits 1', () => {
  const fx = fixture({ total: WITH_SPACES });
  try {
    const res = lint(fx, ['check', 'calc', 'P04', 'S02']);
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(res.lines, ['format: src/total.mjs', 'Lint checked: 1 files'], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R193-12] check passes a clean Card file and ignores errors in a file the Card does not list', () => {
  const fx = fixture({ files: { 'src/old.mjs': 'var a = 1\nvar b = 2\nvar c = 3\nvar d = 4\nvar e = 5\n' } });
  try {
    const res = lint(fx, ['check', 'calc', 'P04', 'S02']);
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(res.lines, ['Lint checked: 1 files'], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R193-13] check passes a Card whose files are not code or were deleted', () => {
  const fx = fixture({
    extraCards: card(
      'S03',
      'Move the notes',
      'R2-01: Given the notes, when they are read, then they name the total.',
      'tests/s03.test.mjs',
      'edit `docs/notes.md`; edit `src/gone.mjs`',
    ),
    files: { 'docs/notes.md': '# Notes\n', 'src/gone.mjs': 'export const gone = 1;\n' },
  });
  try {
    rmSync(join(fx.repo.dir, 'src/gone.mjs'));
    fx.repo.commit('delete gone');
    const res = lint(fx, ['check', 'calc', 'P04', 'S03']);
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(res.lines, ['Lint checked: 0 files'], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R193-14] check ignores an error the lint script reports in a path it was not given', () => {
  const fx = fixture({
    override: { errors: [{ file: 'src/other.mjs', line: 1, rule: 'no-var', message: 'Unexpected var.' }] },
  });
  try {
    const res = lint(fx, ['check', 'calc', 'P04', 'S02']);
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(res.lines, ['Lint checked: 1 files'], res.note);
    assert.deepEqual(fx.calls(), [call('check', 'src/total.mjs', 'README.md')]);
  } finally {
    fx.cleanup();
  }
});

test('[R193-15] fix formats only the Card files and still reports the error it could not fix', () => {
  const oldText = 'export const old = 3;   \n';
  const fx = fixture({
    total: 'export const total = 1;   \nvar x = 1   \n',
    files: { 'src/old.mjs': oldText },
  });
  try {
    const res = lint(fx, ['fix', 'calc', 'P04', 'S02']);
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(
      res.lines,
      [`lint: src/total.mjs:2 no-var - ${PRINTED_MESSAGE}`, 'Lint checked: 1 files'],
      res.note,
    );
    assert.equal(fx.read('src/total.mjs').toString('utf8'), WITH_VAR);
    assert.deepEqual(fx.read('src/old.mjs'), Buffer.from(oldText));
    assert.deepEqual(fx.calls(), [call('fix', 'src/total.mjs', 'README.md')]);
  } finally {
    fx.cleanup();
  }
});

test('[R193-16] check stops with the lint script cause and exits 3', () => {
  const fx = fixture({ override: { files: [], cause: 'acme tool is not installed' } });
  try {
    const res = lint(fx, ['check', 'calc', 'P04', 'S02']);
    assert.equal(res.status, 3, res.note);
    assert.deepEqual(res.lines, ['Lint stopped: acme tool is not installed'], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R193-17] check expands a glob in a mutation fix Card to the files it names', () => {
  const cases = [
    {
      entry: 'tests/unit/*.test.mjs',
      paths: ['tests/unit/other.test.mjs', 'tests/unit/total.test.mjs'],
    },
    { entry: 'tests/unit/tota?.test.mjs', paths: ['tests/unit/total.test.mjs'] },
  ];
  for (const { entry, paths } of cases) {
    const fx = fixture({
      extraCards: mutationFixCard(`edit \`${entry}\``),
      files: {
        'tests/unit/total.test.mjs': "import { test } from 'node:test';\nvar unused = 1\ntest('total', () => {});\n",
        'tests/unit/other.test.mjs': "import { test } from 'node:test';\ntest('other', () => {});\n",
      },
    });
    try {
      const res = lint(fx, ['check', 'calc', 'P04', 'S08']);
      assert.equal(res.status, 1, `${entry}\n${res.note}`);
      assert.deepEqual(
        res.lines,
        [`lint: tests/unit/total.test.mjs:2 no-var - ${PRINTED_MESSAGE}`, `Lint checked: ${paths.length} files`],
        `${entry}\n${res.note}`,
      );
      assert.deepEqual(fx.calls(), [call('check', ...paths)], entry);
    } finally {
      fx.cleanup();
    }
  }
});

test('[Q-no-whole-repository-lint] ready, check, and fix give the lint script only the Card files', () => {
  const others = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [`src/extra-${i + 1}.mjs`, 'var a = 1   \n']),
  );
  const fx = fixture({ files: others });
  try {
    for (const args of [['ready', 'pull-work', 'calc'], ['check', 'calc', 'P04', 'S02'], ['fix', 'calc', 'P04', 'S02']]) {
      const res = lint(fx, args);
      assert.equal(res.status, 0, `${args.join(' ')}\n${res.note}`);
    }
    assert.deepEqual(fx.calls(), [
      call('check'),
      call('check', 'src/total.mjs', 'README.md'),
      call('fix', 'src/total.mjs', 'README.md'),
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[Q-lint-costs-no-tokens-of-its-own] ready, check, and fix pass with a PATH that holds no program', () => {
  const fx = fixture();
  const empty = mkdtempSync(join(tmpdir(), 'wfcore-nopath-'));
  try {
    const runs = [
      [['ready', 'pull-work', 'calc'], []],
      [['check', 'calc', 'P04', 'S02'], ['Lint checked: 1 files']],
      [['fix', 'calc', 'P04', 'S02'], ['Lint checked: 1 files']],
    ];
    for (const [args, expected] of runs) {
      const res = lint(fx, args, empty);
      assert.equal(res.status, 0, `${args.join(' ')}\n${res.note}`);
      assert.deepEqual(res.lines, expected, `${args.join(' ')}\n${res.note}`);
    }
    assert.equal(fx.calls().length, 3);
  } finally {
    fx.cleanup();
    rmSync(empty, { recursive: true, force: true });
  }
});
