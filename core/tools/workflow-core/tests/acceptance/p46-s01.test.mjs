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
const CHECKED = 'Lint checked: 2 files';

// The synthetic lint script. It records each call in `logPath`, outside the repository. A line holding
// `lint-off {json}` is a Lint Exception. With `--at <ref>` it reads each path at that commit.
function lintScript(logPath) {
  return `import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

const operation = argv[0];
const options = argv.slice(1, argv.indexOf('--'));
const paths = argv.slice(argv.indexOf('--') + 1);
const at = options.includes('--at') ? options[options.indexOf('--at') + 1] : null;

function contentOf(path) {
  if (at === null) return existsSync(path) ? readFileSync(path, 'utf8') : null;
  const res = spawnSync('git', ['show', at + ':' + path.replace(/^\\.\\//, '')], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout : null;
}

const files = [];
const errors = [];
const unformatted = [];
const exceptions = [];
for (const file of paths) {
  if (!file.endsWith('.mjs')) continue;
  let text = contentOf(file);
  if (text === null) continue;
  files.push(file);
  if (at === null && operation !== 'check') {
    text = text.replace(/[ \\t]+$/gm, '');
    writeFileSync(file, text);
  }
  text.split(/\\r?\\n/).forEach((line, index) => {
    if (line.startsWith('var ')) errors.push({ file, line: index + 1, rule: 'no-var', message: 'Unexpected var.' });
    const marker = line.indexOf('lint-off ');
    if (marker !== -1) {
      const { scope, rules, reason, until } = JSON.parse(line.slice(marker + 'lint-off '.length));
      exceptions.push({ file, line: index + 1, scope, rules, reason, until });
    }
  });
  if (/[ \\t]+$/m.test(text)) unformatted.push(file);
}
console.log(JSON.stringify({ files, errors, unformatted, exceptions, settings: [], cause: null }));
process.exitCode = errors.length + unformatted.length > 0 ? 2 : 0;
`;
}

// The comment line of one Lint Exception, as the synthetic lint script reads it.
const off = (scope, rules, reason, until = null) => `// lint-off ${JSON.stringify({ scope, rules, reason, until })}`;

// A module whose line numbers in `marks` hold the given comments.
function source(name, marks = {}) {
  const last = Math.max(0, ...Object.keys(marks).map(Number));
  const rows = [];
  for (let line = 1; line <= last; line += 1) rows.push(marks[line] ?? `export const ${name}${line} = ${line};`);
  rows.push(`export const ${name} = 1;`);
  return `${rows.join('\n')}\n`;
}

// `build` Card S02; `exceptions` are the sub-bullets of its `Lint exceptions` field.
function phaseText(exceptions) {
  const field = exceptions.length === 0 ? [] : ['- **Lint exceptions:**', ...exceptions.map((text) => `  - ${text}`)];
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
    '  - R1-01: Given the module, when it is imported, then `total` is 1.',
    '- **Acceptance tests:** `tests/s02.test.mjs`',
    '- **Files:** edit `src/total.mjs`; edit `src/legacy.mjs`',
    ...field,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the module exports named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
    '',
  ].join('\n');
}

// The base of S01, on `workflow/calc-p04`, committed with a clean tree.
function fixture({ exceptions = [], total = source('total'), legacy = source('legacy'), files = {} } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  };
  git('checkout', '-q', '-b', 'workflow/calc-p04');

  repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write(
    '.github/skills/acme-lint/SKILL.md',
    '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
  );
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath));
  repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests`\n');
  repo.write(PHASE_FILE, phaseText(exceptions));
  repo.write('src/total.mjs', total);
  repo.write('src/legacy.mjs', legacy);
  repo.write('src/other.mjs', 'export const other = 2;\n');
  repo.write(
    'tests/s02.test.mjs',
    "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { total } from '../src/total.mjs';\ntest('[R1-01] total', () => {\n  assert.equal(total, 1);\n});\n",
  );
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  repo.commit('fixture');

  return {
    repo,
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

// The copy layout: no WORKFLOW_HOME.
function environment() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function run(fx, operation) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), operation, 'calc', 'P04', 'S02'], {
    cwd: fx.repo.dir,
    env: environment(),
    encoding: 'utf8',
  });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `${operation} S02\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

// The HEAD state of R197-02: two broken exceptions in a Card file, and one in a file that S02 does not list.
const twoBroken = () => ({
  total: source('total', {
    3: off('line', [], 'callback API fixes the name'),
    7: off('line', ['no-shadow'], null),
  }),
  files: { 'src/old.mjs': source('old', { 1: off('line', [], null) }) },
});

const TWO_LINES = [
  'exception: src/total.mjs:3 (no rule) - names no rule',
  'exception: src/total.mjs:7 no-shadow - gives no reason',
];

test('[R197-01] a line exception that names its rule and reason passes the focused check', () => {
  const fx = fixture({ total: source('total', { 1: off('line', ['no-shadow'], 'callback API fixes the name') }) });
  try {
    const res = run(fx, 'check');
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(res.lines, [CHECKED], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R197-02] an exception without a rule or without a reason fails, only in the files of the Card', () => {
  const fx = fixture(twoBroken());
  try {
    const res = run(fx, 'check');
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(res.lines, [...TWO_LINES, CHECKED], res.note);
    assert.ok(!res.lines.some((line) => line.includes('src/old.mjs')), res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R197-03] a reason of only spaces gives no reason', () => {
  const fx = fixture({ total: source('total', { 1: off('line', ['no-shadow'], '   ') }) });
  try {
    const res = run(fx, 'check');
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(res.lines, ['exception: src/total.mjs:1 no-shadow - gives no reason', CHECKED], res.note);
  } finally {
    fx.cleanup();
  }
});

test('[R197-04] an exception that a remove line names fails until it is gone', () => {
  const fx = fixture({
    exceptions: ['remove src/legacy.mjs - max-depth - parser rewritten'],
    legacy: source('legacy', { 1: off('file', ['max-depth', 'no-shadow'], 'old parser', '2099-12-31') }),
  });
  try {
    const kept = run(fx, 'check');
    assert.equal(kept.status, 1, kept.note);
    assert.deepEqual(
      kept.lines,
      ['exception: src/legacy.mjs:1 max-depth,no-shadow - still there after its remove line', CHECKED],
      kept.note,
    );

    fx.repo.write('src/legacy.mjs', source('legacy'));
    const gone = run(fx, 'check');
    assert.equal(gone.status, 0, gone.note);
    assert.deepEqual(gone.lines, [CHECKED], gone.note);
  } finally {
    fx.cleanup();
  }
});

test('[R197-05] an invalid Lint exceptions line stops the check before any lint script starts', () => {
  const cases = ['add src/total.mjs - no-shadow - block - x', 'add src/legacy.mjs - max-depth - file until 2027-02-30 - x'];
  for (const text of cases) {
    const fx = fixture({ exceptions: [text] });
    try {
      const res = run(fx, 'check');
      assert.equal(res.status, 3, res.note);
      assert.deepEqual(res.lines, [`focused-lint: invalid Lint exceptions line in S02: ${text}`], res.note);
      assert.deepEqual(fx.calls(), [], res.note);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R197-06] fix prints the same exception lines and fails', () => {
  const fx = fixture(twoBroken());
  try {
    const res = run(fx, 'fix');
    assert.equal(res.status, 1, res.note);
    assert.deepEqual(res.lines, [...TWO_LINES, CHECKED], res.note);
  } finally {
    fx.cleanup();
  }
});
