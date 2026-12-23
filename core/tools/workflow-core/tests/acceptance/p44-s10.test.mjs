import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/focused-lint.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const CONFIG_ARGS = ['--config', 'a b&c$(x)'];
const MESSAGE = 'Unexpected var,\nuse let or const.';
const PRINTED_MESSAGE = 'Unexpected var, use let or const.';

// 900 paths of 40 characters: together they are longer than one Windows command line may be.
const MANY = Array.from({ length: 900 }, (_, i) => `tests/unit/total-value-case-${String(i).padStart(3, '0')}.test.mjs`);
const FIRST = MANY[0];
const LAST = MANY[MANY.length - 1];

const UNIT_CLEAN = "import { test } from 'node:test';\ntest('total', () => {});\n";
const UNIT_WITH_VAR = "import { test } from 'node:test';\nvar unused = 1\ntest('total', () => {});\n";
const UNIT_WITH_SPACES = "import { test } from 'node:test';   \ntest('total', () => {});\n";

// The synthetic lint script. It reports only the files it was given in that call.
function lintScript() {
  return `import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);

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
const result = { files, errors, unformatted, exceptions: [], settings: [], cause: null };
console.log(JSON.stringify(result));
process.exitCode = errors.length + unformatted.length > 0 ? 2 : 0;
`;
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

function phaseText(card) {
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
    '- **Card Check:** 1 Cards checked (S08); 0 faults fixed (none); 0 unresolved',
    '- **Gate:**',
    '  - suite: `node --test --test-reporter=tap "tests/*.test.mjs"`',
    '  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace calc P04` R1-01 R2-01',
    '  - lock: `git diff --exit-code <Tests locked> -- tests`',
    '  - mutation: none',
    '',
    ...card,
  ].join('\n');
}

// The repository of p44-s02 with a mutation fix Card whose glob names 900 files; `changed` replaces the text of some.
function fixture(changed) {
  const repo = tempRepo();

  repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
  repo.write('lint.workflow.json', `${JSON.stringify({ addon: 'acme-lint', args: CONFIG_ARGS })}\n`);
  repo.write(
    '.github/skills/acme-lint/SKILL.md',
    '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
  );
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript());
  repo.write(PHASE_FILE, phaseText(mutationFixCard('edit `tests/unit/*.test.mjs`')));
  repo.write('README.md', '# Demo\n');
  repo.write('src/total.mjs', 'export const total = 1;\n');
  repo.commit('fixture');
  for (const path of MANY) repo.write(path, changed[path] ?? UNIT_CLEAN);

  return repo;
}

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function lint(repo, args) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repo.dir,
    env: environment(),
    encoding: 'utf8',
  });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `stdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

test('[R193-36] check reports the first and the last of 900 files that a Card glob names', () => {
  const repo = fixture({ [FIRST]: UNIT_WITH_VAR, [LAST]: UNIT_WITH_VAR });
  try {
    const res = lint(repo, ['check', 'calc', 'P04', 'S08']);
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(
      res.lines,
      [
        `lint: ${FIRST}:2 no-var - ${PRINTED_MESSAGE}`,
        `lint: ${LAST}:2 no-var - ${PRINTED_MESSAGE}`,
        'Lint checked: 900 files',
      ],
      res.note,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R193-37] fix formats the first and the last of 900 files that a Card glob names', () => {
  const repo = fixture({ [FIRST]: UNIT_WITH_SPACES, [LAST]: UNIT_WITH_SPACES });
  try {
    const res = lint(repo, ['fix', 'calc', 'P04', 'S08']);
    assert.equal(res.status, 0, res.note);
    assert.equal(readFileSync(join(repo.dir, FIRST), 'utf8'), UNIT_CLEAN);
    assert.equal(readFileSync(join(repo.dir, LAST), 'utf8'), UNIT_CLEAN);
    assert.deepEqual(res.lines, ['Lint checked: 900 files'], res.note);
  } finally {
    repo.cleanup();
  }
});
