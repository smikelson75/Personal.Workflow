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

const CHECKED_2 = 'Lint checked: 2 files';
const UNPLANNED = 'unplanned, only senior-engineer may add one';
const NEEDS_DATE = 'file scope needs the date of its add line';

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

const off = (rules, { scope = 'line', reason = 'callback API fixes the name', until = null } = {}) =>
  `// lint-off ${JSON.stringify({ scope, rules, reason, until })}`;

// A module of `count` lines; `at` maps a line number to the text of that line.
function source(name, at = {}, count = 10) {
  const lines = Array.from({ length: count }, (_, index) => at[index + 1] ?? `export const ${name}${index + 1} = 1;`);
  return `${lines.join('\n')}\n`;
}

function phaseText({ exceptionLines, files }) {
  const field =
    exceptionLines.length === 0 ? [] : ['- **Lint exceptions:**', ...exceptionLines.map((line) => `  - ${line}`)];
  return [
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
    '',
    '## S02 - Card S02',
    '',
    '- **Kind:** build',
    '- **Goal:** the totals of Card S02.',
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    '- **Scenarios:**',
    '  - R1-01: Given the module, when it is imported, then `total1` is 1.',
    '- **Acceptance tests:** `tests/s02.test.mjs`',
    `- **Files:** ${files}`,
    ...field,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
    '',
  ].join('\n');
}

// The base of S01, committed with a clean tree. `total` and `legacy` are the contents at HEAD.
function withRepo(
  {
    exceptionLines = [],
    files = 'edit `src/total.mjs`; edit `src/legacy.mjs`',
    total = source('total'),
    legacy = source('legacy'),
  },
  fn,
) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath));
    repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests`\n');
    repo.write(PHASE_FILE, phaseText({ exceptionLines, files }));
    repo.write('src/total.mjs', total);
    repo.write('src/legacy.mjs', legacy);
    repo.write('src/other.mjs', source('other'));
    repo.write(
      'tests/s02.test.mjs',
      "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { total1 } from '../src/total.mjs';\ntest('[R1-01] total', () => {\n  assert.equal(total1, 1);\n});\n",
    );
    repo.commit('fixture');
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

const check = (fx, ...rest) => focusedLint(fx, 'check', 'calc', 'P04', 'S02', ...rest);

function assertPasses(res, label = '') {
  assert.equal(res.status, 0, `${label}\n${res.note}`);
  assert.deepEqual(res.lines, [CHECKED_2], `${label}\n${res.note}`);
}

function assertMisses(res, misses, label = '') {
  assert.equal(res.status, 1, `${label}\n${res.note}`);
  assert.deepEqual(res.lines, [...misses, CHECKED_2], `${label}\n${res.note}`);
}

test('[R197-07] an unplanned line exception fails unless senior-engineer added it', () => {
  withRepo({}, (fx) => {
    fx.repo.write('src/total.mjs', source('total', { 5: off(['no-shadow']) }));

    assertMisses(check(fx), [`exception: src/total.mjs:5 no-shadow - ${UNPLANNED}`]);
    assertPasses(check(fx, '--engineer', 'senior'));
  });
});

test('[R197-08] an unplanned file exception fails also for senior-engineer', () => {
  withRepo({}, (fx) => {
    fx.repo.write('src/legacy.mjs', source('legacy', { 1: off(['max-depth'], { scope: 'file' }) }));

    assertMisses(check(fx, '--engineer', 'senior'), [
      'exception: src/legacy.mjs:1 max-depth - unplanned with file scope',
    ]);
  });
});

test('[R197-09] a planned file exception needs the date of its add line', () => {
  const exceptionLines = ['add src/legacy.mjs - max-depth - file until 2027-03-31 - parser rewrite is planned'];
  withRepo({ exceptionLines }, (fx) => {
    const write = (until) =>
      fx.repo.write('src/legacy.mjs', source('legacy', { 1: off(['max-depth'], { scope: 'file', until }) }));

    write('2027-03-31');
    assertPasses(check(fx), 'the date of the add line');

    for (const until of [null, '2027-04-30']) {
      write(until);
      assertMisses(check(fx), [`exception: src/legacy.mjs:1 max-depth - ${NEEDS_DATE}`], `until ${until}`);
    }
  });
});

test('[R197-10] a passed date that matches its add line does not fail the Card', () => {
  const exceptionLines = ['add src/legacy.mjs - max-depth - file until 2020-01-01 - x'];
  withRepo({ exceptionLines }, (fx) => {
    fx.repo.write('src/legacy.mjs', source('legacy', { 1: off(['max-depth'], { scope: 'file', until: '2020-01-01' }) }));

    assertPasses(check(fx));
    // The pass comes from a comparison with HEAD, not from leaving new exceptions unjudged.
    assert.deepEqual(fx.calls(), [
      ['check', '--', 'src/total.mjs', 'src/legacy.mjs'],
      ['check', '--at', 'HEAD', '--', 'src/total.mjs', 'src/legacy.mjs'],
    ]);
  });
});

test('[R197-11] a moved exception is not new in its file, and is new in another file', () => {
  const comment = off(['no-shadow']);
  const total = source('total', { 3: comment });
  const cases = [
    {
      label: 'moved to line 9',
      edits: { 'src/total.mjs': source('total', { 9: comment }) },
      misses: [],
    },
    {
      label: 'a second one at line 7',
      edits: { 'src/total.mjs': source('total', { 3: comment, 7: comment }) },
      misses: [`exception: src/total.mjs:7 no-shadow - ${UNPLANNED}`],
    },
    {
      label: 'moved into src/legacy.mjs',
      edits: { 'src/total.mjs': source('total'), 'src/legacy.mjs': source('legacy', { 3: comment }) },
      misses: [`exception: src/legacy.mjs:3 no-shadow - ${UNPLANNED}`],
    },
  ];
  for (const { label, edits, misses } of cases) {
    withRepo({ total }, (fx) => {
      for (const [path, text] of Object.entries(edits)) fx.repo.write(path, text);
      const res = check(fx);
      if (misses.length === 0) assertPasses(res, label);
      else assertMisses(res, misses, label);
    });
  }
});

test('[R197-12] an add line plans its rules in any order and only its own scope', () => {
  const exceptionLines = ['add src/total.mjs - b-rule, a-rule - line - x'];
  withRepo({ exceptionLines }, (fx) => {
    const write = (scope) =>
      fx.repo.write('src/total.mjs', source('total', { 5: off(['a-rule', 'b-rule'], { scope }) }));

    write('line');
    assertPasses(check(fx), 'the planned line scope');

    write('function');
    assertMisses(check(fx), [`exception: src/total.mjs:5 a-rule,b-rule - ${UNPLANNED}`], 'function scope');
  });
});

test('[R197-13] the lint script runs again at HEAD only when a covered file holds an exception', () => {
  const files = 'edit `src/total.mjs`; edit `src/legacy.mjs`; create `src/round.mjs`';
  const current = ['check', '--', 'src/total.mjs', 'src/legacy.mjs', 'src/round.mjs'];

  withRepo({ files }, (fx) => {
    fx.repo.write('src/round.mjs', source('round', { 2: off(['no-shadow']) }));
    const res = check(fx);
    assert.deepEqual(fx.calls(), [current, ['check', '--at', 'HEAD', '--', 'src/total.mjs', 'src/legacy.mjs']], res.note);
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(res.lines, [`exception: src/round.mjs:2 no-shadow - ${UNPLANNED}`, 'Lint checked: 3 files'], res.note);
  });

  withRepo({ files }, (fx) => {
    fx.repo.write('src/round.mjs', source('round'));
    const res = check(fx);
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(res.lines, ['Lint checked: 3 files'], res.note);
    assert.deepEqual(fx.calls(), [current], res.note);
  });
});

test('[R197-14] only --engineer senior after check or fix is accepted', () => {
  withRepo({}, (fx) => {
    for (const operation of ['check', 'fix']) {
      assertPasses(focusedLint(fx, operation, 'calc', 'P04', 'S02', '--engineer', 'senior'), operation);
    }

    for (const args of [
      ['check', 'calc', 'P04', 'S02', '--engineer', 'junior'],
      ['check', 'calc', 'P04', 'S02', '--engineer'],
      ['format', 'calc', 'P04', 'S02', '--engineer', 'senior'],
    ]) {
      const res = focusedLint(fx, ...args);
      assert.equal(res.status, 2, res.note);
      assert.ok(
        res.stderr.split(/\r?\n/).some((line) => line.startsWith('usage: node focused-lint.mjs')),
        res.note,
      );
    }
  });
});
