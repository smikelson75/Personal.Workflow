import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const BASE_CONFIG = '{"addon": "acme-lint"}\n';
const TEST_PATH = 'tests/acceptance/p01.test.mjs';
const TEST_PATH_OTHER_CASE = 'Tests/Acceptance/p01.test.mjs';

// Synthetic add-on: covers existing .mjs files, records its arguments outside the repository, and reports what the
// marker comments state:
//   // acme-error <rule> - <message>   (`\n` in the message is a line break)
//   // acme-unformatted
//   // acme-off <JSON of scope, rules, reason, until>
// Errors and exceptions are listed last line first, so their order in the output is not the order they arrive in.
const lintScript = (logPath) => `import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(argv) + '\\n');
const files = argv.slice(argv.indexOf('--') + 1).filter((path) => path.endsWith('.mjs') && existsSync(path));
const errors = [];
const unformatted = [];
const exceptions = [];
for (const file of files) {
  readFileSync(file, 'utf8').split('\\n').forEach((text, index) => {
    const line = index + 1;
    const error = /\\/\\/ acme-error (\\S+) - (.*)$/.exec(text);
    if (error) errors.unshift({ file, line, rule: error[1], message: error[2].split('\\\\n').join('\\n') });
    const off = /\\/\\/ acme-off (.*)$/.exec(text);
    if (off) exceptions.unshift({ file, line, ...JSON.parse(off[1]) });
    if (text.includes('// acme-unformatted')) unformatted.push(file);
  });
}
console.log(JSON.stringify({ files, errors, unformatted, exceptions, settings: [], cause: null }));
process.exitCode = errors.length + unformatted.length > 0 ? 2 : 0;
`;

// A lint script whose tool is missing: every run is unusable.
const BROKEN_SCRIPT = `console.log(JSON.stringify({ cause: 'acme tool is not installed' }));
process.exitCode = 1;
`;

const PLAN = [
  '# calc plan',
  '',
  '- Lane: standard',
  '- Next: P04',
  '- Oracle: `tests/acceptance`',
  '',
  '## Phases',
  '',
  '- P04 - Parser: planned',
  '',
].join('\n');

// A module of `count` lines; `marks` maps a line number to the marker comment that ends that line.
function source(count, marks = {}) {
  const out = [];
  for (let line = 1; line <= count; line += 1) {
    const code = `export const v${line} = ${line};`;
    out.push(marks[line] === undefined ? code : `${code} ${marks[line]}`);
  }
  return `${out.join('\n')}\n`;
}

const errorMark = (rule, message) => `// acme-error ${rule} - ${message}`;

const offMark = (rules, { scope = 'line', reason = 'the caller fixes this shape', until = null } = {}) =>
  `// acme-off ${JSON.stringify({ scope, rules, reason, until })}`;

// The base repository, with a clean tree. `config: null` leaves the Lint Config out; `script` replaces the lint
// script.
function withRepo(files, fn, { config = BASE_CONFIG, script } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-oldlint-'));
  const logPath = join(outside, 'calls.log');
  try {
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    if (config !== null) repo.write('lint.workflow.json', config);
    repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', script ?? lintScript(logPath));
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    for (const [path, text] of Object.entries(files)) repo.write(path, text);
    repo.commit('base');
    const calls = () =>
      existsSync(logPath) ? readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
    fn({ repo, calls });
  } finally {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  }
}

function old(repo, ...args) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  const res = spawnSync(process.execPath, [SCRIPT, 'old', ...args], { cwd: repo.dir, env, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

const said = (res) => `stdout: ${res.stdout} stderr: ${res.stderr}`;

test('[R195-01] old prints one sorted line per old lint error of the given file only, and exits 1', () => {
  const files = {
    'src/b.mjs': source(10, {
      2: '// acme-unformatted',
      4: errorMark('no-shadow', "'total' is already declared in the upper scope"),
      9: errorMark('no-unused-vars', "'spare' is assigned a value\\n   but never used"),
    }),
    'src/other.mjs': source(3, { 2: errorMark('no-var', 'Unexpected var') }),
  };
  withRepo(files, ({ repo, calls }) => {
    const res = old(repo, 'pull-work', 'calc', 'src/b.mjs');
    assert.equal(res.status, 1, said(res));
    assert.deepEqual(outLines(res.stdout), [
      "Old lint error: src/b.mjs:4 no-shadow - 'total' is already declared in the upper scope",
      "Old lint error: src/b.mjs:9 no-unused-vars - 'spare' is assigned a value but never used",
    ]);
    assert.deepEqual(calls(), [['check', '--', 'src/b.mjs']]);
  });
});

test('[R195-02] old names a Lint Exception with no rule, no reason, or a passed date, and no sound one', () => {
  const files = {
    'src/b.mjs': source(6, {
      1: offMark(['max-depth'], { scope: 'file', until: '2020-01-01' }),
      2: offMark([]),
      3: offMark(['no-shadow'], { reason: null }),
      5: offMark(['no-var'], { scope: 'file', until: '2999-01-01' }),
    }),
  };
  withRepo(files, ({ repo }) => {
    const res = old(repo, 'pull-work', 'calc', 'src/b.mjs');
    assert.equal(res.status, 1, said(res));
    assert.deepEqual(outLines(res.stdout), [
      'Old lint error: src/b.mjs:1 max-depth - Lint Exception date 2020-01-01 has passed',
      'Old lint error: src/b.mjs:2 (no rule) - Lint Exception names no rule',
      'Old lint error: src/b.mjs:3 no-shadow - Lint Exception gives no reason',
    ]);
  });
});

test('[R195-03] old passes an unformatted file and a missing one, and never lints an Oracle path', () => {
  const files = {
    'src/b.mjs': source(3, { 2: '// acme-unformatted' }),
    [TEST_PATH]: source(3, { 2: errorMark('no-var', 'Unexpected var') }),
  };
  const namesTest = (calls) => calls.flat().filter((arg) => arg.toLowerCase().endsWith('p01.test.mjs'));

  withRepo(files, ({ repo, calls }) => {
    const res = old(repo, 'pull-work', 'calc', 'src/b.mjs', 'src/gone.mjs', TEST_PATH);
    assert.equal(res.status, 0, said(res));
    assert.equal(res.stdout, '');
    assert.ok(calls().some((call) => call.includes('src/b.mjs')), JSON.stringify(calls()));
    assert.deepEqual(namesTest(calls()), []);
  });

  withRepo(files, ({ repo, calls }) => {
    const config = spawnSync('git', ['config', 'core.ignorecase', 'true'], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(config.status, 0, config.stderr);
    const res = old(repo, 'pull-work', 'calc', 'src/b.mjs', 'src/gone.mjs', TEST_PATH_OTHER_CASE);
    assert.equal(res.status, 0, said(res));
    assert.equal(res.stdout, '');
    assert.deepEqual(namesTest(calls()), []);
  });
});

test('[R195-04] old is off without a Lint Config, stops on an unusable lint script, and checks its arguments', () => {
  const files = { 'src/b.mjs': source(3, { 2: errorMark('no-var', 'Unexpected var') }) };

  withRepo(
    files,
    ({ repo, calls }) => {
      const res = old(repo, 'pull-work', 'calc', 'src/b.mjs');
      assert.equal(res.status, 0, said(res));
      assert.equal(res.stdout, '');
      assert.deepEqual(calls(), []);
    },
    { config: null },
  );

  withRepo(
    files,
    ({ repo }) => {
      const res = old(repo, 'pull-work', 'calc', 'src/b.mjs');
      assert.equal(res.status, 3, said(res));
      assert.deepEqual(outLines(res.stdout), [
        'Lint stopped: acme tool is not installed',
        'Continue: run /acme-lint in a fresh Conversation.',
      ]);
    },
    { script: BROKEN_SCRIPT },
  );

  withRepo(files, ({ repo }) => {
    for (const args of [
      ['pull-work', 'calc'],
      ['review', 'calc', 'src/b.mjs'],
    ]) {
      const res = old(repo, ...args);
      assert.equal(res.status, 2, said(res));
      assert.ok(
        outLines(res.stderr).some((line) => line.startsWith('usage: node focused-lint.mjs')),
        said(res),
      );
    }
  });
});
