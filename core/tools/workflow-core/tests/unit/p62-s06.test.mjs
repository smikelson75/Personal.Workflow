// Locked unit suite for the formatting cases of P45 S01 that prove only which files are formatted and which lines are
// printed, over an in-memory repository.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { memoryLint } from '../support/lint-memory.mjs';

const lintCommandCore = await import('../../../../skills/pull-work/scripts/lint-command-core.mjs').catch(() => ({}));

const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

const TOTAL = 'export const total = 1;   \n';
const TOTAL_FORMATTED = 'export const total = 1;\n';
const OLD = 'export const old = 3;   \n';
const OTHER = 'export const other = 2;\n';

// The synthetic lint script. With `crash`, `format` still writes the files and then stops with that cause.
function lintScript(crash) {
  return (operation, files) => {
    const texts = {};
    const errors = [];
    const unformatted = [];
    for (const { path, text: before } of files) {
      let text = before;
      if (operation === 'fix' || operation === 'format') {
        text = text.replace(/[ \t]+$/gm, '');
        texts[path] = text;
      }
      text.split('\n').forEach((line, index) => {
        if (line.startsWith('var ')) {
          errors.push({ file: path, line: index + 1, rule: 'no-var', message: 'Unexpected var.' });
        }
      });
      if (/[ \t]+$/m.test(text)) unformatted.push(path);
    }
    return { errors, unformatted, texts, cause: operation === 'format' ? crash : null };
  };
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

// A repository whose HEAD holds the plan, the Cards, and the sources, with a clean tree.
function fixture({
  config = '{"addon": "acme-lint"}\n',
  crash = null,
  extraCards = [],
  files = {},
  ignoreCase = false,
} = {}) {
  const repo = memoryLint({ config, script: lintScript(crash), ignoreCase });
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
  return repo;
}

// One `format` run: { status, stdout, stderr, lines, note }.
function format(repo, id) {
  const res = lintCommandCore.lintCommand(['format', 'calc', 'P04', id], repo.port);
  const out = res.stdout.replace(/\r?\n$/, '');
  return {
    status: res.code,
    stdout: res.stdout,
    stderr: res.stderr,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `format ${id}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

const call = (...paths) => ['format', '--', ...paths];

// Moved from acceptance/p45-s01.test.mjs.
test('[R194-02] a second format run prints nothing and makes no commit', () => {
  const repo = fixture();
  const before = repo.head();
  const first = format(repo, 'S02');
  assert.equal(first.status, 0, first.note);
  const formatted = repo.head();
  assert.notEqual(formatted, before, first.note);

  const res = format(repo, 'S02');
  assert.equal(res.status, 0, res.note);
  assert.equal(res.stdout, '', res.note);
  assert.equal(repo.head(), formatted);
});

test('[R194-03] format leaves files the lint script does not cover and makes no commit', () => {
  const json = '{ "name": "demo" }   \n';
  const doc = '# Use   \n';
  const repo = fixture({
    extraCards: card('S05', 'edit `config/app.json`; edit `docs/use.md`'),
    files: { 'config/app.json': json, 'docs/use.md': doc },
  });
  const before = repo.head();
  const res = format(repo, 'S05');
  assert.equal(res.status, 0, res.note);
  assert.equal(res.stdout, '', res.note);
  assert.equal(repo.text('config/app.json'), json);
  assert.equal(repo.text('docs/use.md'), doc);
  assert.equal(repo.head(), before);
  assert.deepEqual(repo.changed(), []);
});

test('[R194-04] a lint script that crashes on format stops the run and leaves the files at HEAD', () => {
  const repo = fixture({ crash: 'the formatter crashed' });
  const before = repo.head();
  const res = format(repo, 'S02');
  assert.equal(res.status, 3, res.note);
  assert.deepEqual(
    res.lines,
    ['Lint stopped: the formatter crashed', 'Continue: run /acme-lint in a fresh Conversation.'],
    res.note,
  );
  assert.deepEqual(repo.calls(), [call('src/total.mjs')], res.note);
  assert.equal(repo.text('src/total.mjs'), TOTAL);
  assert.equal(repo.head(), before);
  assert.deepEqual(repo.changed(), []);
});

test('[R194-05] format is skipped while a Card file holds uncommitted changes', () => {
  const cases = [
    { path: 'src/total.mjs', text: 'export const total = 2;   \n' },
    { path: 'src/round.mjs', text: 'export const round = 1;   \n' },
  ];
  for (const { path, text } of cases) {
    const repo = fixture();
    repo.write(path, text);
    const before = repo.head();
    const status = repo.changed();
    const res = format(repo, 'S02');
    assert.equal(res.status, 0, res.note);
    assert.deepEqual(res.lines, [`Formatting skipped: S02 has uncommitted changes in ${path}`], res.note);
    assert.deepEqual(repo.calls(), [], res.note);
    assert.equal(repo.head(), before, res.note);
    assert.deepEqual(repo.changed(), status, res.note);
    assert.equal(repo.text(path), text, res.note);
    if (path !== 'src/total.mjs') assert.equal(repo.text('src/total.mjs'), TOTAL, res.note);
  }
});

test('[R194-07] format never touches a path in the Oracle of any Plan', () => {
  const suite = "import { test } from 'node:test';   \ntest('[R1-02] six', () => {});   \n";
  const cases = [
    { entry: 'tests/s06.test.mjs', source: 'src/total.mjs', ignoreCase: false },
    { entry: 'Tests/s06.test.mjs', source: 'Src/total.mjs', ignoreCase: true },
  ];
  for (const { entry, source, ignoreCase } of cases) {
    const repo = fixture({
      extraCards: card('S06', `edit \`${entry}\`; edit \`${source}\``),
      files: { 'tests/s06.test.mjs': suite },
      ignoreCase,
    });
    const res = format(repo, 'S06');
    assert.equal(res.status, 0, `${entry}\n${res.note}`);
    assert.deepEqual(repo.calls(), [call('src/total.mjs')], `${entry}\n${res.note}`);
    assert.equal(repo.text('tests/s06.test.mjs'), suite, entry);
    assert.deepEqual(repo.committed(), ['src/total.mjs'], entry);
  }

  const tax = 'export const tax = 1;   \n';
  const repo = fixture({
    extraCards: card('S09', 'edit `suites/*.mjs`'),
    files: {
      '.workflow/plans/tax/plan.md': planText('tax', 'suites/tax.test.mjs'),
      'suites/tax.test.mjs': tax,
      'suites/own.mjs': 'export const own = 1;   \n',
    },
  });
  const res = format(repo, 'S09');
  assert.equal(res.status, 0, res.note);
  assert.deepEqual(repo.calls(), [call('suites/own.mjs')], res.note);
  assert.deepEqual(repo.committed(), ['suites/own.mjs']);
  assert.equal(repo.text('suites/own.mjs'), 'export const own = 1;\n');
  assert.equal(repo.text('suites/tax.test.mjs'), tax);
});

test('[R194-09] a folder entry and a glob entry format every file they name', () => {
  const cases = [
    { id: 'S07', entry: 'src/' },
    { id: 'S08', entry: 'src/*.mjs' },
  ];
  for (const { id, entry } of cases) {
    const repo = fixture({ extraCards: card(id, `edit \`${entry}\``) });
    const before = repo.head();
    const res = format(repo, id);
    assert.equal(res.status, 0, res.note);
    assert.equal(repo.parent(), before, res.note);
    assert.deepEqual(repo.committed(), ['src/old.mjs', 'src/total.mjs'], res.note);
  }
});

test('[R194-10] an invalid Lint Config stops format and names the command to rerun', () => {
  const cases = [
    { id: 'S01', command: 'work-planner' },
    { id: 'S02', command: 'pull-work' },
  ];
  for (const { id, command } of cases) {
    const repo = fixture({ config: '[]\n', extraCards: card('S01', 'edit `src/total.mjs`', 'setup') });
    const before = repo.head();
    const res = format(repo, id);
    assert.equal(res.status, 3, res.note);
    assert.equal(res.lines.at(-1), `Correct or delete lint.workflow.json, then rerun /${command} calc.`, res.note);
    assert.equal(repo.head(), before, res.note);
    assert.equal(repo.text('src/total.mjs'), TOTAL, res.note);
  }
});

test('[R194-11] a lint error that formatting leaves does not fail format', () => {
  const repo = fixture({ files: { 'src/total.mjs': `${TOTAL}var x = 1\n` } });
  const before = repo.head();
  const res = format(repo, 'S02');
  assert.equal(res.status, 0, res.note);
  assert.equal(repo.parent(), before, res.note);
  assert.equal(repo.subject(), 'style(calc): format files for S02');
  assert.equal(repo.text('src/total.mjs'), `${TOTAL_FORMATTED}var x = 1\n`);
  assert.deepEqual(
    res.lines.filter((line) => line.startsWith('lint:')),
    [],
    res.note,
  );
});

test('[R199-06] without a Lint Config format does nothing', () => {
  const repo = fixture({ config: null });
  const before = repo.head();
  const res = format(repo, 'S02');
  assert.equal(res.status, 0, res.note);
  assert.equal(res.stdout, '', res.note);
  assert.equal(res.stderr, '', res.note);
  assert.equal(repo.head(), before);
  assert.equal(repo.text('src/total.mjs'), TOTAL);
});
