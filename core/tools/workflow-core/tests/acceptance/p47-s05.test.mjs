import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');

const NEW_TEST = 'tests/acceptance/p04-s02.test.mjs';
const LOCKED_TEST = 'tests/acceptance/p01-s01.test.mjs';
const FIXTURES = 'tests/acceptance/fixtures/p04-s02/';
const UNPLANNED = 'unplanned, only senior-engineer may add one';
const USAGE_LINE = '       node focused-lint.mjs tests check|fix <slug> <PNN> <SNN>';

// The synthetic lint script: it covers existing .mjs files. A line that ends in `// lint-error <rule> <message>` is
// one error, a line that ends in `// unformatted` makes its file unformatted, and `// lint-off <json>` is a
// `Lint Exception`. `fix` removes the error and format markers, `format` only the format markers; both keep the line
// count. With `--at <ref>` it reads the paths at that commit. It records each call in `logPath`, outside the
// repository.
function lintScript(logPath) {
  return `import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ argv }) + '\\n');

const operation = argv[0];
const separator = argv.indexOf('--');
const options = argv.slice(1, separator);
const ref = options.includes('--at') ? options[options.indexOf('--at') + 1] : null;

function textOf(path) {
  if (ref === null) return existsSync(path) ? readFileSync(path, 'utf8') : null;
  const res = spawnSync('git', ['show', ref + ':' + path.replace(/^\\.\\//, '')], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout : null;
}

const files = [];
const errors = [];
const unformatted = [];
const exceptions = [];
for (const file of argv.slice(separator + 1)) {
  let text = file.endsWith('.mjs') ? textOf(file) : null;
  if (text === null) continue;
  if (operation === 'fix' || operation === 'format') {
    const marker = operation === 'fix' ? / ?\\/\\/ (?:lint-error [^\\n]*|unformatted)$/gm : / ?\\/\\/ unformatted$/gm;
    text = text.replace(marker, '');
    writeFileSync(file, text);
  }
  files.push(file);
  text.split('\\n').forEach((line, index) => {
    const error = /\\/\\/ lint-error (\\S+) (.+)$/.exec(line);
    if (error) errors.push({ file, line: index + 1, rule: error[1], message: error[2] });
    if (/\\/\\/ unformatted$/.test(line) && !unformatted.includes(file)) unformatted.push(file);
    const at = line.indexOf('lint-off ');
    if (at === -1) return;
    const { scope, rules, reason, until } = JSON.parse(line.slice(at + 'lint-off '.length));
    exceptions.push({ file, line: index + 1, scope, rules, reason, until });
  });
}
console.log(JSON.stringify({ files, errors, unformatted, exceptions, settings: [], cause: null }));
process.exitCode = errors.length + unformatted.length > 0 ? 2 : 0;
`;
}

const off = (rule, reason) =>
  `// lint-off ${JSON.stringify({ scope: 'line', rules: [rule], reason, until: null })}`;
const unused = (name) => `'${name}' is assigned a value but never used`;
const bad = (name) => `const ${name} = 1; // lint-error no-unused-vars ${unused(name)}`;
const text = (lines) => `${lines.join('\n')}\n`;

// The locked test: unformatted, 3 `no-unused-vars` errors, and one exception without a reason, all below the spawn
// option that an edit changes.
const LOCKED_LINES = [
  "import { spawnSync } from 'node:child_process'; // unformatted",
  'export const run = (command) =>',
  '  spawnSync(command, [], {',
  "    cwd: '.',",
  '  });',
  off('no-shadow', null),
  bad('alpha'),
  bad('beta'),
  bad('gamma'),
];
const LOCKED = text(LOCKED_LINES);

// One changed spawn option on two lines, so that everything below it moves down.
const EDITED_LINES = LOCKED_LINES.flatMap((line) =>
  line === "    cwd: '.'," ? ["    cwd: '..',", '    env: {},'] : [line],
);
const EDITED = text(EDITED_LINES);

// A new test of 8 lines; `at` maps a line number to the text of that line.
const newTest = (at = {}) =>
  text(Array.from({ length: 8 }, (_, index) => at[index + 1] ?? `export const value${index + 1} = 1;`));

const card = (id, fields) => [`## ${id} - Card ${id}`, '', ...fields, ''].join('\n');

function phaseText({ tests, exceptionLines }) {
  const planned =
    exceptionLines.length === 0 ? [] : ['- **Lint exceptions:**', ...exceptionLines.map((line) => `  - ${line}`)];
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** a user can read a total',
    '- **Covers:** R1',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`',
    '  - tag: test title starts with `[R1-01]`',
    '  - count: the `# pass N` line',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '',
    card('S02', [
      '- **Kind:** build',
      '- **Goal:** the totals.',
      `- **Acceptance tests:** ${tests.S02}`,
      '- **Files:** create `src/total.mjs`',
      ...planned,
    ]),
    card('S03', [
      '- **Kind:** test-fix',
      '- **Scope:** fixture',
      `- **Acceptance tests:** ${tests.S03}`,
      '- **Files:** none',
    ]),
  ].join('\n');
}

// Commits the locked test, then a later commit with the Plan that names the first one as `Tests locked`.
function withRepo(
  { lane = 'standard', s02 = `\`${NEW_TEST}\``, s03 = `\`${LOCKED_TEST}\``, exceptionLines = [], config = true, locked },
  fn,
) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    if (config) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath));
    repo.write(LOCKED_TEST, LOCKED);
    const sha = repo.commit('tests locked');
    repo.write(
      '.workflow/plans/calc/plan.md',
      `# Plan: calc\n\n- Lane: ${lane}\n- Tests locked: \`${locked ?? sha}\`\n- Oracle: \`tests/acceptance\`\n`,
    );
    repo.write('.workflow/plans/calc/phase-04.md', phaseText({ tests: { S02: s02, S03: s03 }, exceptionLines }));
    repo.commit('plan');
    fn({
      repo,
      sha,
      read: (path) => readFileSync(join(repo.dir, path), 'utf8'),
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

const tests = (fx, operation, id) => focusedLint(fx, 'tests', operation, 'calc', 'P04', id);

function assertResult(res, status, lines, label = '') {
  assert.equal(res.status, status, `${label}\n${res.note}`);
  assert.deepEqual(res.lines, lines, `${label}\n${res.note}`);
}

const lineOf = (lines, line) => lines.indexOf(line) + 1;

test('[R196-01] a new test file is checked in full, with its unplanned exception', () => {
  const content = newTest({
    1: '// unformatted',
    2: bad('total'),
    6: off('no-shadow', 'callback API fixes the name'),
  });
  const misses = [`lint: ${NEW_TEST}:2 no-unused-vars - ${unused('total')}`, `format: ${NEW_TEST}`];
  const exception = `exception: ${NEW_TEST}:6 no-shadow - ${UNPLANNED}`;

  withRepo({}, (fx) => {
    fx.repo.write(NEW_TEST, content);
    assertResult(tests(fx, 'check', 'S02'), 1, [...misses, exception, 'Lint checked: 1 files']);
  });

  withRepo({ exceptionLines: [`add ${NEW_TEST} - no-shadow - line - callback API fixes the name`] }, (fx) => {
    fx.repo.write(NEW_TEST, content);
    assertResult(tests(fx, 'check', 'S02'), 1, [...misses, 'Lint checked: 1 files'], 'with the add line');
  });
});

test('[R196-02] tests fix runs the lint script with fix on a new test file', () => {
  withRepo({}, (fx) => {
    fx.repo.write(NEW_TEST, newTest({ 1: '// unformatted', 2: bad('total') }));

    assertResult(tests(fx, 'fix', 'S02'), 0, ['Lint checked: 1 files']);
    assert.deepEqual(fx.calls(), [['fix', '--', NEW_TEST]]);
  });
});

test('[R196-03] errors that a locked test already had do not fail when they move', () => {
  withRepo({}, (fx) => {
    fx.repo.write(LOCKED_TEST, EDITED);

    assertResult(tests(fx, 'check', 'S03'), 0, ['Lint checked: 1 files']);
    assert.deepEqual(fx.calls(), [
      ['check', '--', LOCKED_TEST],
      ['check', '--at', fx.sha, '--', LOCKED_TEST],
    ]);
  });
});

test('[R196-04] a locked test fails only for an added error, per rule', () => {
  withRepo({}, (fx) => {
    const delta = bad('delta');
    // Above the three old ones, so that the added error is told apart by its message and not by its place.
    const lines = EDITED_LINES.flatMap((line) => (line === bad('alpha') ? [delta, line] : [line]));
    fx.repo.write(LOCKED_TEST, text(lines));

    assertResult(
      tests(fx, 'check', 'S03'),
      1,
      [`lint: ${LOCKED_TEST}:${lineOf(lines, delta)} no-unused-vars - ${unused('delta')}`, 'Lint checked: 1 files'],
      'a fourth error',
    );
  });

  withRepo({}, (fx) => {
    const shadow = "const delta = 2; // lint-error no-shadow 'delta' is already declared";
    const lines = [...EDITED_LINES.filter((line) => line !== bad('beta')), shadow];
    fx.repo.write(LOCKED_TEST, text(lines));

    assertResult(
      tests(fx, 'check', 'S03'),
      1,
      [`lint: ${LOCKED_TEST}:${lineOf(lines, shadow)} no-shadow - 'delta' is already declared`, 'Lint checked: 1 files'],
      'one rule removed, another added',
    );
  });
});

test('[R196-05] a new exception in a locked test fails as unplanned, and the old one does not', () => {
  withRepo({}, (fx) => {
    const added = off('no-shadow', 'callback API fixes the name');
    const lines = [...LOCKED_LINES, added];
    fx.repo.write(LOCKED_TEST, text(lines));

    assertResult(tests(fx, 'check', 'S03'), 1, [
      `exception: ${LOCKED_TEST}:${lineOf(lines, added)} no-shadow - ${UNPLANNED}`,
      'Lint checked: 1 files',
    ]);
  });
});

test('[R196-06] a fixture folder of the Acceptance tests is not checked', () => {
  withRepo({ s02: `\`${NEW_TEST}\`, \`${FIXTURES}\`` }, (fx) => {
    fx.repo.write(NEW_TEST, newTest());
    fx.repo.write(`${FIXTURES}bad.mjs`, text([bad('broken')]));

    assertResult(tests(fx, 'check', 'S02'), 0, ['Lint checked: 1 files']);
    assert.deepEqual(fx.calls(), [['check', '--', NEW_TEST]]);
  });
});

test('[R196-07] the lock is HEAD in the small lane and Tests locked in the standard lane', () => {
  for (const lane of ['small', 'standard']) {
    withRepo({ lane }, (fx) => {
      fx.repo.write(LOCKED_TEST, EDITED);
      const ref = lane === 'small' ? 'HEAD' : fx.sha;

      assertResult(tests(fx, 'check', 'S03'), 0, ['Lint checked: 1 files'], lane);
      assert.deepEqual(
        fx.calls(),
        [
          ['check', '--', LOCKED_TEST],
          ['check', '--at', ref, '--', LOCKED_TEST],
        ],
        lane,
      );
    });
  }
});

test('[R196-08] no Lint Config, an unreadable Tests locked, and wrong arguments', () => {
  withRepo({ config: false }, (fx) => {
    fx.repo.write(NEW_TEST, newTest({ 2: bad('total') }));
    const res = tests(fx, 'check', 'S02');
    assert.equal(res.status, 0, res.note);
    assert.equal(res.stdout, '', res.note);
    assert.deepEqual(fx.calls(), [], res.note);
  });

  const missing = 'deadbeef'.repeat(5);
  withRepo({ locked: missing }, (fx) => {
    fx.repo.write(NEW_TEST, newTest({ 2: bad('total') }));
    assertResult(tests(fx, 'fix', 'S02'), 3, [`focused-lint: cannot read Tests locked ${missing}`]);
    assert.deepEqual(fx.calls(), []);
  });

  withRepo({}, (fx) => {
    fx.repo.write(NEW_TEST, newTest());
    for (const args of [
      ['tests', 'format', 'calc', 'P04', 'S02'],
      ['tests', 'check', 'calc', 'P04'],
    ]) {
      const res = focusedLint(fx, ...args);
      assert.equal(res.status, 2, res.note);
      assert.ok(res.stderr.split(/\r?\n/).includes(USAGE_LINE), res.note);
    }
    assert.deepEqual(fx.calls(), []);
  });
});

test('[Q-locked-tests-stay-as-they-are] tests fix never reaches a locked test, in any spelling', () => {
  const spellings = [LOCKED_TEST, 'tests/acceptance/P01-S01.test.mjs'];
  for (const spelling of spellings) {
    withRepo({ s02: `\`${spelling}\`, \`${NEW_TEST}\`` }, (fx) => {
      // Only a case-insensitive file system reaches the file under the other spelling.
      if (!existsSync(join(fx.repo.dir, spelling))) return;
      const config = spawnSync('git', ['config', 'core.ignorecase', 'true'], { cwd: fx.repo.dir });
      assert.equal(config.status, 0);
      fx.repo.write(NEW_TEST, newTest({ 1: '// unformatted', 2: bad('total') }));

      const res = tests(fx, 'fix', 'S02');

      assert.equal(fx.read(LOCKED_TEST), LOCKED, `${spelling}\n${res.note}`);
      assertResult(res, 0, ['Lint checked: 2 files'], spelling);
      const writes = fx.calls().filter(([operation]) => operation === 'fix' || operation === 'format');
      assert.deepEqual(writes, [['fix', '--', NEW_TEST]], spelling);
    });
  }
});
