import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPTS = 'core/skills/pull-work/scripts';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');

const git = (dir, ...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });

// git init sets core.ignorecase=true only on a case-insensitive file system.
const insensitiveDisk = () => {
  const repo = tempRepo();
  try {
    return git(repo.dir, 'config', '--get', 'core.ignorecase').stdout.trim() === 'true';
  } finally {
    repo.cleanup();
  }
};

function ignoreCaseRepo() {
  const repo = tempRepo();
  assert.equal(git(repo.dir, 'config', 'core.ignorecase', 'true').status, 0);
  return repo;
}

// The copy layout: no WORKFLOW_HOME.
function environment(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  return env;
}

function runScript(dir, script, args, extra = {}) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPTS, script), ...args], {
    cwd: dir,
    env: environment(extra),
    encoding: 'utf8',
  });
  const out = (res.stdout ?? '').replace(/\r?\n$/, '');
  return {
    status: res.status,
    stdout: res.stdout,
    lines: out === '' ? [] : out.split(/\r?\n/),
    note: `${script} ${args.join(' ')}\nexit: ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`,
  };
}

// Runs every input, so each failing one is named. Only assertion failures are collected.
function everyInput(inputs, run) {
  const failures = [];
  for (const input of inputs) {
    try {
      run(input);
    } catch (err) {
      if (err.code !== 'ERR_ASSERTION') throw err;
      failures.push(`input ${JSON.stringify(input)}\n${err.message}`);
    }
  }
  assert.deepEqual(failures, [], failures.join('\n\n'));
}

// ---- focused lint ----

// The synthetic lint script: it covers existing .mjs files, reports each line that holds `lint-bad` as a lint error
// and each line that holds `lint-off` as a `Lint Exception`. With `--at <ref>` it reads the paths at that commit.
// It records each call in `logPath`, outside the repository.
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
const errors = [];
const exceptions = [];
for (const file of argv.slice(separator + 1)) {
  const text = file.endsWith('.mjs') ? textOf(file) : null;
  if (text === null) continue;
  files.push(file);
  text.split('\\n').forEach((line, index) => {
    if (line.includes('lint-bad')) {
      errors.push({ file, line: index + 1, rule: 'acme-rule', message: 'synthetic lint error' });
    }
    const at = line.indexOf('lint-off ');
    if (at === -1) return;
    const { scope, rules, reason, until } = JSON.parse(line.slice(at + 'lint-off '.length));
    exceptions.push({ file, line: index + 1, scope, rules, reason, until });
  });
}
console.log(JSON.stringify({ files, errors, unformatted: [], exceptions, settings: [], cause: null }));
process.exitCode = errors.length > 0 ? 2 : 0;
`;
}

const BAD = '// lint-bad';
const OFF = `// lint-off ${JSON.stringify({ scope: 'line', rules: ['no-shadow'], reason: 'callback API fixes the name', until: null })}`;
const CLEAN = 'export const total1 = 1;\n';

function lintPhaseText(files) {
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
    '- **Patterns:** none',
    '- **Decisions:** the modules export named constants only.',
    '- **Do not:** edit `tests/*.test.mjs`; add dependencies',
    '- **Done when:** `node --test tests/s02.test.mjs` exits 0',
    '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
    '',
  ].join('\n');
}

// HEAD holds `sources`; `changes` are written afterwards and left uncommitted.
function withLintRepo({ files, sources, changes = {} }, fn) {
  const repo = ignoreCaseRepo();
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
    repo.write('.workflow/plans/calc/phase-04.md', lintPhaseText(files));
    repo.write(
      'tests/s02.test.mjs',
      "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('[R1-01] total', () => {\n  assert.equal(1, 1);\n});\n",
    );
    for (const [path, text] of Object.entries(sources)) repo.write(path, text);
    repo.commit('fixture');
    for (const [path, text] of Object.entries(changes)) repo.write(path, text);
    fn({
      run: (verb) => runScript(repo.dir, 'focused-lint.mjs', [verb, 'calc', 'P04', 'S02']),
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

function assertMiss(res, prefix, checked) {
  assert.equal(res.status, 1, res.note);
  assert.ok(
    res.lines.some((line) => line.startsWith(prefix)),
    `expected a line that starts with "${prefix}"\n${res.note}`,
  );
  assert.ok(res.lines.includes(`Lint checked: ${checked} files`), res.note);
}

test('[R193-39] check reads the file a glob in another case names', () => {
  everyInput(['src/Total*.mjs', 'src/*.MJS', './src/tota?.MJS', '**/Total.mjs'], (glob) => {
    withLintRepo({ files: `edit \`${glob}\``, sources: { 'src/total.mjs': `${CLEAN}${BAD}\n` } }, (fx) => {
      assertMiss(fx.run('check'), 'lint: src/total.mjs:', 1);
    });
  });
});

test('[R193-40] check reads the file a glob names through a folder in another case after a wildcard', () => {
  const sources = { 'src/total.mjs': CLEAN, 'src/deep/x.mjs': `export const x = 1;\n${BAD}\n` };
  withLintRepo({ files: 'edit `src/**/Deep/*.mjs`', sources }, (fx) => {
    assertMiss(fx.run('check'), 'lint: src/deep/x.mjs:', 1);
  });
});

test('[R193-41] fix gives the lint script the file a glob in another case names', () => {
  withLintRepo({ files: 'edit `src/Total*.mjs`', sources: { 'src/total.mjs': CLEAN } }, (fx) => {
    const res = fx.run('fix');

    assert.deepEqual(fx.calls(), [['fix', '--', 'src/total.mjs']], res.note);
    assert.equal(res.status, 0, res.note);
  });
});

test('[R197-27] check names a new exception in a file a glob in another case names', () => {
  const setup = {
    files: 'edit `src/Total*.mjs`',
    sources: { 'src/total.mjs': CLEAN },
    changes: { 'src/total.mjs': `${CLEAN}${OFF}\n` },
  };
  withLintRepo(setup, (fx) => {
    assertMiss(fx.run('check'), 'exception: src/total.mjs:', 1);
  });
});

// ---- mutation round ----

const UNIT_TEST = 'test/unit/a.test.mjs';
const UNIT_TEXT =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';
const EDITED_TEXT =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(-1), 0); });\n';

const mutationCard = (id, title, depends, files) => [
  `## ${id} - ${title}`,
  '',
  '- **Kind:** build',
  `- **Goal:** ${title}`,
  `- **Depends on:** ${depends}`,
  '- **Tier:** junior',
  '- **Review:** none',
  '- **Scenarios:** none',
  '- **Acceptance tests:** none',
  `- **Files:** create \`${files}\``,
  '- **Patterns:** none',
  '- **Decisions:** none',
  '- **Do not:** edit outside Files',
  '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
  '- **Stop and report if:** blocked',
  '',
];

// A Phase with a synthetic mutation add-on whose gate prints the response the case sets.
function mutationFixture() {
  const repo = ignoreCaseRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-mut-'));
  const responseFile = join(outside, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: acme-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write(UNIT_TEST, UNIT_TEXT);
  const baseSha = repo.commit('base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    [
      '# Demo plan',
      '',
      '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${emptyBase}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P01 slices',
      '',
      '| Slice | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | Build a | completed |',
      '| S02 | Test a | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/demo/phase-01.md',
    [
      '# P01 - Demo phase',
      '',
      '- **Outcome:** Demo works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test "tests/acceptance/*.test.mjs"`',
      '  - tag: `[R1-01]`',
      '  - count: `# pass N`',
      '  - assert: `^\\s*assert|\\btest\\(`',
      '- **Gate:**',
      '  - suite: `node --test "test/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: acme-mut (acme-stack)',
      '',
      ...mutationCard('S01', 'Build a', 'none', 'src/a.mjs'),
      ...mutationCard('S02', 'Test a', 'S01', UNIT_TEST),
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "acme-mut"}\n');
  repo.write('.github/skills/acme-mut/SKILL.md', '# acme-mut\n\n- **Mutation stack:** acme-stack\n');
  repo.write(
    '.github/skills/acme-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
      'if (spec.payload.log) {',
      "  mkdirSync('reports', { recursive: true });",
      "  writeFileSync(spec.payload.log, 'synthetic mutation log\\n');",
      '}',
      'console.log(JSON.stringify(spec.payload));',
      'process.exit(spec.status);',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  return {
    repo,
    setGate(status, payload) {
      writeFileSync(responseFile, JSON.stringify({ status, payload }));
    },
    run: (verb) =>
      runScript(repo.dir, 'mutation-round.mjs', [verb, 'demo', 'P01'], { GATE_RESPONSE_FILE: responseFile }),
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

// Opens a round with `unitSuites`, edits the unit test, and expects the checks to keep the edit for review.
function assertRoundKept(unitSuites) {
  const fx = mutationFixture();
  try {
    const base = { files: ['src/a.mjs'], unitSuites, cause: null, log: 'reports/m.log' };
    fx.setGate(2, {
      ...base,
      counts: { killed: 0, survived: 1 },
      survivors: [
        { id: 'src/a.mjs:3:7:Cond', file: 'src/a.mjs', line: 3, mutator: 'Cond', status: 'survived', diff: 'true' },
      ],
    });
    const opened = fx.run('open');
    assert.equal(opened.status, 3, opened.note);
    assert.deepEqual(opened.lines, ['Dispatch: S03'], opened.note);

    fx.repo.write(UNIT_TEST, EDITED_TEXT);
    const checked = fx.run('check');

    assert.equal(checked.status, 4, checked.note);
    assert.deepEqual(checked.lines, ['Review: S03'], checked.note);
    assert.equal(readFileSync(join(fx.repo.dir, UNIT_TEST), 'utf8'), EDITED_TEXT, checked.note);
  } finally {
    fx.cleanup();
  }
}

test('[R128-26] check keeps a round edit that a glob or file unit-suite entry in another case names', () => {
  everyInput(['test/unit/**/*.Test.mjs', 'test/unit/A.test.mjs'], (entry) => assertRoundKept([entry]));
});

test('[R128-27] check keeps a round edit that a folder unit-suite entry in another case names', (t) => {
  if (!insensitiveDisk()) {
    t.skip('needs core.ignorecase=true');
    return;
  }
  assertRoundKept(['Test/unit']);
});

// ---- running Cards ----

const sliceCard = (id, files, { kind = 'build', tests = null } = {}) => [
  `## ${id} - Slice ${id}`,
  '',
  `- **Kind:** ${kind}`,
  `- **Goal:** the change of ${id}`,
  '- **Depends on:** none',
  '- **Tier:** junior',
  '- **Review:** none',
  ...(tests === null ? [] : [`- **Acceptance tests:** \`${tests}\``]),
  `- **Files:** edit \`${files}\``,
  '- **Done when:** `node --test "tests/unit/*.test.mjs"` exits 0',
  '',
];

const slicePhaseText = (cards) =>
  [
    '# P04 - Core',
    '',
    '- **Outcome:** Demo works',
    '- **Covers:** R1',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: `[R1-01]`',
    '  - count: `pass`',
    '  - assert: `assert`',
    '- **Gate:**',
    '  - suite: `node --test "tests/unit/*.test.mjs"`',
    '  - traceability: `node trace.mjs R1`',
    '  - lock: `git diff --exit-code HEAD -- tests/acceptance`',
    '  - mutation: none',
    '',
    ...cards.flat(),
  ].join('\n');

const slicePlanText = (baseSha, next, ids) =>
  [
    '# Plan: calc',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    `- Next: ${next}`,
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P04 slices',
    '',
    '| Card | Title | Status |',
    '| --- | --- | --- |',
    ...ids.map((id) => `| ${id} | Slice ${id} | in progress |`),
    '',
  ].join('\n');

// HEAD on a Working Branch holds `sources`, the spec, the plan, and the Cards; then `changed` files are edited.
function withCardRepo({ next = 'running S02', cards, ids, sources, changed }, fn) {
  const repo = ignoreCaseRepo();
  try {
    repo.write('.workflow/language.md', '# Language\n');
    repo.write('.workflow/specs/calc-spec.md', '# Spec: calc\n');
    repo.write('tests/acceptance/demo.test.mjs', '// locked\n');
    for (const path of sources) repo.write(path, 'export const value = 1;\n');
    const baseSha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', slicePlanText(baseSha, next, ids));
    repo.write('.workflow/plans/calc/phase-04.md', slicePhaseText(cards));
    repo.commit('phase setup');
    assert.equal(git(repo.dir, 'switch', '-c', 'workflow/calc-p04').status, 0);
    for (const path of changed) repo.write(path, 'export const value = 2;\n');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R98-13] card check accepts a changed path that a Files entry in another case names', () => {
  everyInput(['src/Total.mjs', 'Src/'], (files) => {
    const setup = {
      cards: [sliceCard('S02', files)],
      ids: ['S02'],
      sources: ['src/total.mjs'],
      changed: ['src/total.mjs'],
    };
    withCardRepo(setup, (repo) => {
      const res = runScript(repo.dir, 'card-check.mjs', ['calc', 'S02']);

      assert.equal(res.status, 0, res.note);
      assert.equal(res.stdout, '', res.note);
    });
  });
});

test('[R99-34] --revert keeps the file another running Card names in another case', () => {
  const setup = {
    next: 'running S02, S03',
    cards: [sliceCard('S02', 'src/total.mjs'), sliceCard('S03', 'src/Round.mjs')],
    ids: ['S02', 'S03'],
    sources: ['src/total.mjs', 'src/round.mjs'],
    changed: ['src/total.mjs', 'src/round.mjs'],
  };
  withCardRepo(setup, (repo) => {
    const res = runScript(repo.dir, 'card-check.mjs', ['calc', 'S02', '--revert']);

    assert.deepEqual(res.lines, ['reverted: src/total.mjs'], res.note);
    assert.equal(res.status, 0, res.note);
    assert.equal(readFileSync(join(repo.dir, 'src/round.mjs'), 'utf8'), 'export const value = 2;\n', res.note);
    assert.equal(readFileSync(join(repo.dir, 'src/total.mjs'), 'utf8'), 'export const value = 1;\n', res.note);
  });
});

function assertRoutes(repo, command, mode) {
  const res = runScript(repo.dir, 'route.mjs', [command, 'calc']);
  assert.equal(res.status, 0, res.note);
  assert.equal(JSON.parse(res.stdout).mode, mode, res.note);
}

test('[R93-19] /pull-work dispatches a running Card whose changed file differs from Files in case', () => {
  const setup = {
    cards: [sliceCard('S02', 'src/Total.mjs')],
    ids: ['S02'],
    sources: ['src/total.mjs'],
    changed: ['src/total.mjs'],
  };
  withCardRepo(setup, (repo) => assertRoutes(repo, 'pull-work', 'dispatch'));
});

test('[R94-23] /work-planner accepts a changed path that its Card names in another case', () => {
  const inputs = [
    {
      next: 'P04 S02',
      card: ['src/Total.mjs', { kind: 'setup' }],
      path: 'src/total.mjs',
      mode: 'setup-build',
    },
    {
      next: 'phase review P04',
      card: ['src/other.mjs', { tests: 't/A.mjs' }],
      path: 't/a.mjs',
      mode: 'phase-review',
    },
  ];
  everyInput(inputs, ({ next, card, path, mode }) => {
    const setup = { next, cards: [sliceCard('S02', ...card)], ids: ['S02'], sources: [path], changed: [path] };
    withCardRepo(setup, (repo) => assertRoutes(repo, 'work-planner', mode));
  });
});
