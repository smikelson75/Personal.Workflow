import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/focused-lint.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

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

const git = (dir, ...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });

// git init sets core.ignorecase=true only on a case-insensitive file system.
const ignoresCase = (dir) => git(dir, 'config', '--get', 'core.ignorecase').stdout.trim() === 'true';

// The base: core.ignorecase is true, and HEAD holds src/total.mjs with one exception for no-shadow with a reason at
// line 3. The working tree leaves that exception unchanged.
function withRepo(t, { files, scope = 'line', needsInsensitiveDisk = true }, fn) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-lint-'));
  const logPath = join(outside, 'calls.jsonl');
  try {
    if (needsInsensitiveDisk && !ignoresCase(repo.dir)) {
      t.skip('needs core.ignorecase=true');
      return;
    }
    assert.equal(git(repo.dir, 'config', 'core.ignorecase', 'true').status, 0);
    repo.write(AGENT_INSTRUCTIONS, '# Demo\n\nStack: acme-stack\n');
    repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write(
      '.github/skills/acme-lint/SKILL.md',
      '---\nname: acme-lint\ndescription: Synthetic lint add-on.\n---\n\n# acme-lint\n\n- **Lint stack:** acme-stack\n',
    );
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintScript(logPath));
    repo.write('.workflow/plans/calc/plan.md', '# Plan: calc\n\n- Oracle: `tests`\n');
    repo.write(PHASE_FILE, phaseText({ exceptionLines: [], files }));
    repo.write('src/total.mjs', source('total', { 3: off(['no-shadow'], { scope }) }));
    repo.write('src/legacy.mjs', source('legacy'));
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

// Exit 0, and the count line is the whole output, so no `exception:` line is printed.
function assertPasses(res, checked, label = '') {
  assert.equal(res.status, 0, `${label}\n${res.note}`);
  assert.deepEqual(res.lines, [`Lint checked: ${checked} files`], `${label}\n${res.note}`);
}

test('[R197-20] a file or folder part in another case than HEAD keeps the old exception old', (t) => {
  for (const files of ['edit `src/Total.mjs`', 'edit `Src/total.mjs`']) {
    withRepo(t, { files }, (fx) => {
      const res = check(fx);

      assertPasses(res, 1, files);
      assert.deepEqual(fx.calls()[1], ['check', '--at', 'HEAD', '--', 'src/total.mjs'], `${files}\n${res.note}`);
    });
  }
});

test('[R197-21] fix keeps the old exception old for a file entry in another case', (t) => {
  withRepo(t, { files: 'edit `src/Total.mjs`' }, (fx) => {
    assertPasses(focusedLint(fx, 'fix', 'calc', 'P04', 'S02'), 1);
  });
});

test('[R197-22] senior-engineer keeps an old file exception for a file entry in another case', (t) => {
  withRepo(t, { files: 'edit `src/Total.mjs`', scope: 'file' }, (fx) => {
    assertPasses(check(fx, '--engineer', 'senior'), 1);
  });
});

test('[R197-23] a folder entry in another case keeps the old exception old', (t) => {
  withRepo(t, { files: 'edit `Src/`' }, (fx) => {
    assertPasses(check(fx), 3);
  });
});

test('[R197-24] a glob entry in another case keeps the old exception old', (t) => {
  withRepo(t, { files: 'edit `Src/*.mjs`' }, (fx) => {
    assertPasses(check(fx), 3);
  });
});

test('[R197-25] a file renamed on disk only in letter case keeps the old exception old', (t) => {
  withRepo(t, { files: 'edit `src/`', needsInsensitiveDisk: false }, (fx) => {
    renameSync(join(fx.repo.dir, 'src/total.mjs'), join(fx.repo.dir, 'src/Total.mjs'));
    assert.ok(readdirSync(join(fx.repo.dir, 'src')).includes('Total.mjs'), 'the file on disk has the new case');

    assertPasses(check(fx), 3);
  });
});

test('[R197-26] one file listed twice in two cases is checked once and keeps the old exception old', (t) => {
  withRepo(t, { files: 'edit `src/total.mjs`; edit `src/Total.mjs`' }, (fx) => {
    assertPasses(check(fx), 1);
  });
});
