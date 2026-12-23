import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/focused-lint.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

const TOTAL = 'export const total = 1;   \n';
const TOTAL_FORMATTED = 'export const total = 1;\n';
const OLD = 'export const old = 3;   \n';
const OTHER = 'export const other = 2;\n';

// The synthetic lint script. It records each call in `logPath`, outside the repository.
// With `crash`, `format` still writes the files and then ends with exit 1 and that cause.
function lintScript(logPath, crash) {
  return `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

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
      errors.push({ file, line: index + 1, rule: 'no-var', message: 'Unexpected var.' });
    }
  });
  if (/[ \\t]+$/m.test(text)) unformatted.push(file);
}
const crash = ${JSON.stringify(crash)};
const cause = operation === 'format' ? crash : null;
console.log(JSON.stringify({ files, errors, unformatted, exceptions: [], settings: [], cause }));
process.exitCode = cause !== null ? 1 : errors.length + unformatted.length > 0 ? 2 : 0;
`;
}

function card(id, files, kind = 'build') {
  return [
    `## ${id} - Card ${id}`,
    '',
    `- **Kind:** ${kind}`,
    `- **Goal:** the totals of Card ${id}.`,
    '- **Depends on:** none',
    '- **Tier:** junior - one small module',
    '- **Scenarios:**',
    '  - R1-01: Given the module, when it is imported, then `total` is 1.',
    '- **Acceptance tests:** `tests/s02.test.mjs`',
    `- **Files:** ${files}`,
    '- **Patterns:** `src/other.mjs:1 - export form`',
    '- **Decisions:** the module exports named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
    '',
  ];
}

function phaseText(extraCards) {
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
    ...card('S02', 'edit `src/total.mjs`; create `src/round.mjs`'),
    ...extraCards,
  ].join('\n');
}

const planText = (slug, oracle) => `# Plan: ${slug}\n\n- Oracle: \`${oracle}\`\n`;

// The base of S01, on `workflow/calc-p04`, committed with a clean tree.
function fixture({ config = '{"addon": "acme-lint"}\n', crash = null, extraCards = [], files = {} } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.replace(/\r?\n$/, '');
  };
  // The script under test commits by itself.
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@t');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.hooksPath', '.git/hooks');
  git('checkout', '-q', '-b', 'workflow/calc-p04');

  repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
  if (config !== null) repo.write('lint.workflow.json', config);
  repo.write(
    '.github/skills/acme-lint/SKILL.md',
    '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
  );
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath, crash));
  repo.write('.workflow/plans/calc/plan.md', planText('calc', 'tests'));
  repo.write(PHASE_FILE, phaseText(extraCards));
  repo.write('src/total.mjs', TOTAL);
  repo.write('src/old.mjs', OLD);
  repo.write('src/other.mjs', OTHER);
  repo.write(
    'tests/s02.test.mjs',
    "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { total } from '../src/total.mjs';\ntest('[R1-01] total', () => {\n  assert.equal(total, 1);\n});\n",
  );
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  repo.commit('fixture');

  return {
    repo,
    git,
    head: () => git('rev-parse', 'HEAD'),
    status: () => git('status', '--porcelain', '--untracked-files=all'),
    subject: () => git('log', '-1', '--format=%s'),
    committed: () => git('diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD').split('\n'),
    read: (rel) => readFileSync(join(repo.dir, rel), 'utf8'),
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

function format(fx, id) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), 'format', 'calc', 'P04', id], {
    cwd: fx.repo.dir,
    env: environment(),
    encoding: 'utf8',
  });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `format ${id}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

const call = (...paths) => ['format', '--', ...paths];

test('[R194-01] format commits exactly the formatted Card file and names the commit', () => {
  const fx = fixture();
  try {
    const before = fx.head();
    const res = format(fx, 'S02');
    assert.equal(res.status, 0, res.note);
    assert.equal(fx.git('rev-parse', 'HEAD~1'), before, res.note);
    assert.equal(fx.subject(), 'style(calc): format files for S02');
    assert.deepEqual(fx.committed(), ['src/total.mjs']);
    assert.equal(fx.read('src/total.mjs'), TOTAL_FORMATTED);
    assert.equal(fx.read('src/old.mjs'), OLD);
    assert.deepEqual(res.lines, [`Formatted: S02 - 1 files in ${fx.head().slice(0, 7)}`], res.note);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R194-02] a second format run prints nothing and makes no commit', () => {
  const fx = fixture();
  try {
    const before = fx.head();
    const first = format(fx, 'S02');
    assert.equal(first.status, 0, first.note);
    const formatted = fx.head();
    assert.notEqual(formatted, before, first.note);

    const res = format(fx, 'S02');
    assert.equal(res.status, 0, res.note);
    assert.equal(res.stdout, '', res.note);
    assert.equal(fx.head(), formatted);
  } finally {
    fx.cleanup();
  }
});

test('[R194-03] format leaves files the lint script does not cover and makes no commit', () => {
  const json = '{ "name": "demo" }   \n';
  const doc = '# Use   \n';
  const fx = fixture({
    extraCards: card('S05', 'edit `config/app.json`; edit `docs/use.md`'),
    files: { 'config/app.json': json, 'docs/use.md': doc },
  });
  try {
    const before = fx.head();
    const res = format(fx, 'S05');
    assert.equal(res.status, 0, res.note);
    assert.equal(res.stdout, '', res.note);
    assert.equal(fx.read('config/app.json'), json);
    assert.equal(fx.read('docs/use.md'), doc);
    assert.equal(fx.head(), before);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R194-04] a lint script that crashes on format stops the run and leaves the files at HEAD', () => {
  const fx = fixture({ crash: 'the formatter crashed' });
  try {
    const before = fx.head();
    const res = format(fx, 'S02');
    assert.equal(res.status, 3, res.note);
    assert.deepEqual(
      res.lines,
      ['Lint stopped: the formatter crashed', 'Continue: run /acme-lint in a fresh Conversation.'],
      res.note,
    );
    assert.deepEqual(fx.calls(), [call('src/total.mjs')], res.note);
    assert.equal(fx.read('src/total.mjs'), TOTAL);
    assert.equal(fx.head(), before);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R194-05] format is skipped while a Card file holds uncommitted changes', () => {
  const cases = [
    { path: 'src/total.mjs', text: 'export const total = 2;   \n' },
    { path: 'src/round.mjs', text: 'export const round = 1;   \n' },
  ];
  for (const { path, text } of cases) {
    const fx = fixture();
    try {
      fx.repo.write(path, text);
      const before = fx.head();
      const status = fx.status();
      const res = format(fx, 'S02');
      assert.equal(res.status, 0, res.note);
      assert.deepEqual(res.lines, [`Formatting skipped: S02 has uncommitted changes in ${path}`], res.note);
      assert.deepEqual(fx.calls(), [], res.note);
      assert.equal(fx.head(), before, res.note);
      assert.equal(fx.status(), status, res.note);
      assert.equal(fx.read(path), text, res.note);
      if (path !== 'src/total.mjs') assert.equal(fx.read('src/total.mjs'), TOTAL, res.note);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R194-06] the formatting commit leaves other staged and unstaged changes as they are', () => {
  const staged = 'export const other = 4;\n';
  const fx = fixture();
  try {
    fx.repo.write('src/other.mjs', staged);
    fx.git('add', '--', 'src/other.mjs');
    const phase = `${fx.read(PHASE_FILE)}\n<!-- a note -->\n`;
    fx.repo.write(PHASE_FILE, phase);
    const before = fx.head();

    const res = format(fx, 'S02');
    assert.equal(res.status, 0, res.note);
    assert.equal(fx.git('rev-parse', 'HEAD~1'), before, res.note);
    assert.deepEqual(fx.committed(), ['src/total.mjs']);
    assert.equal(fx.git('diff', '--cached', '--name-only'), 'src/other.mjs');
    assert.equal(fx.git('show', ':src/other.mjs'), staged.trimEnd());
    assert.equal(fx.git('diff', '--name-only'), PHASE_FILE);
    assert.equal(fx.read(PHASE_FILE), phase);
  } finally {
    fx.cleanup();
  }
});

test('[R194-07] format never touches a path in the Oracle of any Plan', () => {
  const suite = "import { test } from 'node:test';   \ntest('[R1-02] six', () => {});   \n";
  const cases = [
    { entry: 'tests/s06.test.mjs', source: 'src/total.mjs', ignoreCase: false },
    { entry: 'Tests/s06.test.mjs', source: 'Src/total.mjs', ignoreCase: true },
  ];
  for (const { entry, source, ignoreCase } of cases) {
    const fx = fixture({
      extraCards: card('S06', `edit \`${entry}\`; edit \`${source}\``),
      files: { 'tests/s06.test.mjs': suite },
    });
    try {
      if (ignoreCase) fx.git('config', 'core.ignorecase', 'true');
      const res = format(fx, 'S06');
      assert.equal(res.status, 0, `${entry}\n${res.note}`);
      assert.deepEqual(fx.calls(), [call('src/total.mjs')], `${entry}\n${res.note}`);
      assert.equal(fx.read('tests/s06.test.mjs'), suite, entry);
      assert.deepEqual(fx.committed(), ['src/total.mjs'], entry);
    } finally {
      fx.cleanup();
    }
  }

  const tax = 'export const tax = 1;   \n';
  const fx = fixture({
    extraCards: card('S09', 'edit `suites/*.mjs`'),
    files: {
      '.workflow/plans/tax/plan.md': planText('tax', 'suites/tax.test.mjs'),
      'suites/tax.test.mjs': tax,
      'suites/own.mjs': 'export const own = 1;   \n',
    },
  });
  try {
    const res = format(fx, 'S09');
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(fx.calls(), [call('suites/own.mjs')], res.note);
    assert.deepEqual(fx.committed(), ['suites/own.mjs']);
    assert.equal(fx.read('suites/own.mjs'), 'export const own = 1;\n');
    assert.equal(fx.read('suites/tax.test.mjs'), tax);
  } finally {
    fx.cleanup();
  }
});

test('[R194-08] a rejected formatting commit restores the files and reports the hook output', () => {
  const fx = fixture();
  try {
    const hook = '.git/hooks/pre-commit';
    fx.repo.write(hook, '#!/bin/sh\necho "no commits today"\nexit 1\n');
    chmodSync(join(fx.repo.dir, hook), 0o755);
    const before = fx.head();

    const res = format(fx, 'S02');
    assert.equal(res.status, 1, res.note);
    assert.equal(res.lines[0], 'Formatting commit failed: S02', res.note);
    assert.ok(
      res.lines.slice(1).some((line) => line.includes('no commits today')),
      res.note,
    );
    assert.equal(res.lines.at(-1), 'Correct the cause above, then rerun /pull-work calc.', res.note);
    assert.equal(fx.read('src/total.mjs'), TOTAL);
    assert.equal(fx.head(), before);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R194-09] a folder entry and a glob entry format every file they name', () => {
  const cases = [
    { id: 'S07', entry: 'src/' },
    { id: 'S08', entry: 'src/*.mjs' },
  ];
  for (const { id, entry } of cases) {
    const fx = fixture({ extraCards: card(id, `edit \`${entry}\``) });
    try {
      const before = fx.head();
      const res = format(fx, id);
      assert.equal(res.status, 0, res.note);
      assert.equal(fx.git('rev-parse', 'HEAD~1'), before, res.note);
      assert.deepEqual(fx.committed(), ['src/old.mjs', 'src/total.mjs'], res.note);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R194-10] an invalid Lint Config stops format and names the command to rerun', () => {
  const cases = [
    { id: 'S01', command: 'work-planner' },
    { id: 'S02', command: 'pull-work' },
  ];
  for (const { id, command } of cases) {
    const fx = fixture({ config: '[]\n', extraCards: card('S01', 'edit `src/total.mjs`', 'setup') });
    try {
      const before = fx.head();
      const res = format(fx, id);
      assert.equal(res.status, 3, res.note);
      assert.equal(res.lines.at(-1), `Correct or delete lint.workflow.json, then rerun /${command} calc.`, res.note);
      assert.equal(fx.head(), before, res.note);
      assert.equal(fx.read('src/total.mjs'), TOTAL, res.note);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R194-11] a lint error that formatting leaves does not fail format', () => {
  const fx = fixture({ files: { 'src/total.mjs': `${TOTAL}var x = 1\n` } });
  try {
    const before = fx.head();
    const res = format(fx, 'S02');
    assert.equal(res.status, 0, res.note);
    assert.equal(fx.git('rev-parse', 'HEAD~1'), before, res.note);
    assert.equal(fx.subject(), 'style(calc): format files for S02');
    assert.equal(fx.read('src/total.mjs'), `${TOTAL_FORMATTED}var x = 1\n`);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('lint:')),
      [],
      res.note,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R199-06] without a Lint Config format does nothing', () => {
  const fx = fixture({ config: null });
  try {
    const before = fx.head();
    const res = format(fx, 'S02');
    assert.equal(res.status, 0, res.note);
    assert.equal(res.stdout, '', res.note);
    assert.equal(res.stderr, '', res.note);
    assert.equal(fx.head(), before);
    assert.equal(fx.read('src/total.mjs'), TOTAL);
  } finally {
    fx.cleanup();
  }
});
