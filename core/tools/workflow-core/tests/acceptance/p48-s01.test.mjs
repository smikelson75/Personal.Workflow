import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const S05_TEST = 'tests/acceptance/p04-s05.test.mjs';
const S05_FIXTURES = 'tests/acceptance/fixtures/p04-s05/';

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

// A lint script whose tool is missing: exit 1 with a cause.
const BROKEN_LINT_SCRIPT = `console.log(JSON.stringify({ cause: 'acme tool is not installed' }));
process.exitCode = 1;
`;

const off = (rules, { scope = 'line', reason = 'callback API fixes the name', until = null } = {}) =>
  `// lint-off ${JSON.stringify({ scope, rules, reason, until })}`;

// A module of `count` lines; `at` maps a line number to the text of that line.
function source(name, at = {}, count = 10) {
  const lines = Array.from({ length: count }, (_, index) => at[index + 1] ?? `export const ${name}${index + 1} = 1;`);
  return `${lines.join('\n')}\n`;
}

// One Card of the phase file, without the blank line after it.
function cardLines(id, { kind = 'build', extra = [], tests, files, field = [] }) {
  return [
    `## ${id} - Card ${id}`,
    '',
    `- **Kind:** ${kind}`,
    ...extra,
    `- **Goal:** the totals of Card ${id}.`,
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    ...(kind === 'build'
      ? ['- **Scenarios:**', `  - R1-${id.slice(1)}: Given the module, when it is imported, then its first value is 1.`]
      : []),
    `- **Acceptance tests:** ${tests}`,
    `- **Files:** ${files}`,
    ...field,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
  ];
}

// The phase file. `added` maps a Card ID to the lines that stand after the last line of its section.
function phaseText({ files, exceptionLines, withTestFix }, added = {}) {
  const field =
    exceptionLines.length === 0 ? [] : ['- **Lint exceptions:**', ...exceptionLines.map((line) => `  - ${line}`)];
  const cards = [
    ['S02', { tests: '`tests/s02.test.mjs`', files, field }],
    ['S03', { tests: '`tests/s03.test.mjs`', files: 'edit `src/other.mjs`' }],
  ];
  if (withTestFix) {
    const extra = ['- **Scope:** assertion', '- **Restores:** R1-02'];
    cards.push([
      'S05',
      { kind: 'test-fix', extra, tests: `\`${S05_TEST}\`, \`${S05_FIXTURES}\``, files: `edit \`${S05_TEST}\`` },
    ]);
  }
  const header = [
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
    '  - suite: `node --test --test-reporter=tap "tests/*.test.mjs"`',
    '  - lock: `git diff --exit-code <Tests locked> -- tests`',
    '  - mutation: none',
  ];
  const blocks = cards.map(([id, options]) => [...cardLines(id, options), ...(added[id] ?? [])].join('\n'));
  return `${[header.join('\n'), ...blocks].join('\n\n')}\n`;
}

const testFile = (name, module, id = 'R1-02') =>
  `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { ${name}1 } from '${module}';\ntest('[${id}] ${name}', () => {\n  assert.equal(${name}1, 1);\n});\n`;

// The base of S01, committed with a clean tree. `total` and `legacy` are the contents at HEAD. `config` false leaves
// the repository without a Lint Config; `script` replaces the synthetic lint script.
function withRepo(
  {
    exceptionLines = [],
    files = 'edit `src/total.mjs`; edit `src/legacy.mjs`; edit `docs/use.md`',
    total = source('total'),
    legacy = source('legacy'),
    withTestFix = false,
    config = true,
    script = null,
  },
  fn,
) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  const card = { files, exceptionLines, withTestFix };
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    if (config) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', script ?? lintScript(logPath));
    repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests`\n');
    repo.write(PHASE_FILE, phaseText(card));
    repo.write('src/total.mjs', total);
    repo.write('src/legacy.mjs', legacy);
    repo.write('src/other.mjs', source('other'));
    repo.write('docs/use.md', '# Use\n\nImport a total.\n');
    repo.write('tests/s02.test.mjs', testFile('total', '../src/total.mjs'));
    repo.write('tests/s03.test.mjs', testFile('other', '../src/other.mjs', 'R1-03'));
    if (withTestFix) {
      repo.write(S05_TEST, testFile('legacy', '../../src/legacy.mjs'));
      repo.write(`${S05_FIXTURES}data.mjs`, source('data'));
    }
    repo.commit('fixture');
    fn({
      repo,
      // The phase file as committed, with `added` lines at the end of the named Card sections.
      phase: (added) => phaseText(card, added),
      phaseNow: () => readFileSync(join(repo.dir, PHASE_FILE), 'utf8'),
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

// The Card's uncommitted edits: no exception is added.
function editFiles({ repo }) {
  repo.write('src/total.mjs', source('total', { 2: 'export const total2 = 2;' }));
  repo.write('src/legacy.mjs', source('legacy', { 2: 'export const legacy2 = 2;' }));
  repo.write('docs/use.md', '# Use\n\nImport a total from the module.\n');
}

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function focusedLint({ repo }, ...args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, env: environment(), encoding: 'utf8' });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `${args.join(' ')}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

const record = (fx, id = 'S02', ...rest) => focusedLint(fx, 'record', 'calc', 'P04', id, ...rest);

function assertOutput(res, status, lines) {
  assert.equal(res.status, status, res.note);
  assert.deepEqual(res.lines, lines, res.note);
}

test('[R200-01] record writes the covered file count and the unplanned exception on the Card', () => {
  const exceptionLines = ['add src/legacy.mjs - max-depth - function - parser'];
  withRepo({ exceptionLines }, (fx) => {
    editFiles(fx);
    fx.repo.write(
      'src/legacy.mjs',
      source('legacy', { 3: off(['max-depth'], { scope: 'function', reason: 'parser' }) }),
    );
    fx.repo.write('src/total.mjs', source('total', { 5: off(['no-shadow'], { reason: 'callback API - fixed name' }) }));
    const expected = fx.phase({
      S02: [
        '- **Lint checked:** 2 files',
        '  - unplanned `src/total.mjs` - no-shadow - line - callback API - fixed name',
      ],
    });

    assertOutput(record(fx), 0, ['Lint recorded: S02 - 2 files, 1 unplanned']);
    assert.equal(fx.phaseNow(), expected);

    assertOutput(record(fx), 0, ['Lint recorded: S02 - 2 files, 1 unplanned']);
    assert.equal(fx.phaseNow(), expected, 'a second run leaves the phase file byte-identical');
  });
});

test('[R200-02] an exception held at HEAD is not recorded, and a Card with no covered file gets no field', () => {
  const held = off(['no-shadow']);
  withRepo({ total: source('total', { 5: held }) }, (fx) => {
    editFiles(fx);
    fx.repo.write('src/total.mjs', source('total', { 2: 'export const total2 = 2;', 5: held }));

    assertOutput(record(fx), 0, ['Lint recorded: S02 - 2 files, 0 unplanned']);
    assert.equal(fx.phaseNow(), fx.phase({ S02: ['- **Lint checked:** 2 files'] }));
  });

  withRepo({ files: 'edit `docs/use.md`' }, (fx) => {
    fx.repo.write('docs/use.md', '# Use\n\nImport a total from the module.\n');

    assertOutput(record(fx), 0, ['Lint recorded: S02 - 0 files, 0 unplanned']);
    assert.equal(fx.phaseNow(), fx.phase());
  });
});

test('[R200-03] record --stop counts the lint stops of a Card and a later record keeps the count', () => {
  withRepo({}, (fx) => {
    editFiles(fx);

    const first = record(fx, 'S02', '--stop');
    assert.equal(first.status, 0, first.note);
    assertOutput(record(fx, 'S02', '--stop'), 0, ['Lint recorded: S02 - 2 stops']);
    assert.equal(fx.phaseNow(), fx.phase({ S02: ['- **Lint stops:** 2'] }));
    assert.deepEqual(fx.calls(), [], 'record --stop starts no lint script');

    assertOutput(record(fx), 0, ['Lint recorded: S02 - 2 files, 0 unplanned']);
    assert.equal(fx.phaseNow(), fx.phase({ S02: ['- **Lint stops:** 2', '- **Lint checked:** 2 files'] }));
  });
});

test('[R200-04] a test-fix Card counts its Acceptance tests files and not those of its fixture folder', () => {
  withRepo({ withTestFix: true }, (fx) => {
    fx.repo.write(S05_TEST, `${testFile('legacy', '../../src/legacy.mjs')}// strengthened\n`);

    assertOutput(record(fx, 'S05'), 0, ['Lint recorded: S05 - 1 files, 0 unplanned']);
    assert.equal(fx.phaseNow(), fx.phase({ S05: ['- **Lint checked:** 1 files'] }));
  });
});

test('[R200-05] record does nothing without a Lint Config, stops on an unusable run, and rejects bad arguments', () => {
  withRepo({ config: false }, (fx) => {
    editFiles(fx);
    for (const rest of [[], ['--stop']]) {
      const res = record(fx, 'S02', ...rest);
      assert.equal(res.status, 0, res.note);
      assert.equal(res.stdout, '', res.note);
      assert.equal(fx.phaseNow(), fx.phase(), res.note);
    }
    assert.deepEqual(fx.calls(), []);
  });

  withRepo({ script: BROKEN_LINT_SCRIPT }, (fx) => {
    editFiles(fx);
    assertOutput(record(fx), 3, ['Lint stopped: acme tool is not installed']);
    assert.equal(fx.phaseNow(), fx.phase());
  });

  withRepo({}, (fx) => {
    editFiles(fx);
    assertOutput(record(fx, 'S09'), 3, ['focused-lint: no Card S09 in .workflow/plans/calc/phase-04.md']);
    assert.equal(fx.phaseNow(), fx.phase());

    for (const args of [
      ['record', 'calc', 'P04'],
      ['record', 'calc', 'P04', 'S02', '--halt'],
    ]) {
      const res = focusedLint(fx, ...args);
      assert.equal(res.status, 2, res.note);
      assert.ok(
        res.stderr.split(/\r?\n/).some((line) => line.startsWith('usage: node focused-lint.mjs')),
        res.note,
      );
      assert.equal(fx.phaseNow(), fx.phase(), res.note);
    }
  });
});
