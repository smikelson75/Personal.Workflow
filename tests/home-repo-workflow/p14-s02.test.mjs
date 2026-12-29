import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const ADDON_DIR = 'language-addons/node-esm/stryker-node-esm';
const GATE_SCRIPT = `${ADDON_DIR}/scripts/mutation-gate.mjs`;
const MUTATION_RUN = 'core/skills/pull-work/scripts/mutation-run.mjs';
const AGENTS_FILE = ['AGENTS', 'md'].join('.');
const GLOSSARY = 'core/tools/workflow-check/src/glossary-model.mjs';
const GLOSSARY_SUITE = 'tests/unit/glossary-model.test.mjs';
const INSTALL_CAUSE = '@stryker-mutator/core is not installed - run npm install';

const FAKE_STRYKER_BIN = [
  "import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  "mkdirSync(resolve('reports'), { recursive: true });",
  "writeFileSync(resolve('reports/stryker-started.txt'), 'started\\n');",
  "writeFileSync(resolve('reports/stryker-argv.json'), JSON.stringify(process.argv.slice(2)));",
  'const src = process.env.FAKE_STRYKER_REPORT;',
  'if (src) {',
  "  const dest = resolve('reports/mutation/mutation.json');",
  '  mkdirSync(dirname(dest), { recursive: true });',
  '  copyFileSync(src, dest);',
  '}',
  "console.log('fake stryker ran');",
  'process.exit(0);',
  '',
].join('\n');

function mutant(id, status, { line = 3, endLine = line, mutatorName = 'ArithmeticOperator', replacement = 'a - b' } = {}) {
  const m = { id: String(id), mutatorName, status, location: { start: { line, column: 1 }, end: { line: endLine, column: 5 } } };
  if (replacement !== null) m.replacement = replacement;
  return m;
}

function killed(n, file) {
  return Array.from({ length: n }, (_, i) => mutant(`k${i}`, 'Killed', { line: 20 + i }));
}

function report({ file, mutants, testFiles }) {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { [file]: { language: 'javascript', source: '', mutants } },
    testFiles,
  };
}

const suiteReport = (...suites) => Object.fromEntries(suites.map((s, i) => [s, { tests: [{ id: `t${i}`, name: 'x' }] }]));

function importer(target) {
  return [
    "import { test } from 'node:test';",
    `import { v } from '../../${target}';`,
    "test('x', () => v);",
    '',
  ].join('\n');
}

function setupRepo({ withStryker = true, extra = {} } = {}) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules/\n.stryker-tmp/\n');
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write(
    'stryker.config.json',
    JSON.stringify({ testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' }, null, 2),
  );
  repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 1 : 0; }\n');
  repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'b');\n");
  repo.write(
    GLOSSARY_SUITE,
    [
      "import { test } from 'node:test';",
      "import { parseGlossary } from '../../core/tools/workflow-check/src/glossary-model.mjs';",
      "test('x', () => parseGlossary({}));",
      '',
    ].join('\n'),
  );
  for (const [rel, text] of Object.entries(extra)) repo.write(rel, text);
  if (withStryker) {
    repo.write(
      'node_modules/@stryker-mutator/core/package.json',
      JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
    );
    repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
  }
  const baseRef = repo.commit('base');
  return { repo, baseRef };
}

function runGate(repo, { sinceRef, cannedReport } = {}) {
  const env = { ...process.env };
  delete env.FAKE_STRYKER_REPORT;
  if (cannedReport !== undefined) {
    repo.write('reports/canned-report.json', JSON.stringify(cannedReport));
    env.FAKE_STRYKER_REPORT = join(repo.dir, 'reports', 'canned-report.json');
  }
  const res = spawnSync(
    process.execPath,
    [join(repoRoot, GATE_SCRIPT), '--config', 'stryker.config.json', '--since', sinceRef],
    { cwd: repo.dir, env, encoding: 'utf8' },
  );
  const stdout = res.stdout ?? '';
  const nonEmpty = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(nonEmpty.length, 1, `expected 1 JSON line on stdout, got:\n${stdout}\nstderr:\n${res.stderr}`);
  return { status: res.status, json: JSON.parse(nonEmpty[0]) };
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.trim();
}

function setupRunRepo({ extra = {} } = {}) {
  const { repo, baseRef } = setupRepo({ extra });
  cpSync(join(repoRoot, ADDON_DIR), join(repo.dir, '.github', 'skills', 'stryker-node-esm'), { recursive: true });
  repo.write(AGENTS_FILE, 'Stack: node-esm\n');
  repo.write('mutation.workflow.json', `${JSON.stringify({ addon: 'stryker-node-esm', args: ['--config', 'stryker.config.json'] })}\n`);
  repo.write('.workflow/language.md', '# Language\n\n- `Session` - a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - a\n- Rules:\n  - v1\n');
  const setupRef = repo.commit('setup');
  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${setupRef}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${setupRef}\``,
      `- Reconciled: \`${setupRef}\``,
      '',
      '## Current state',
      '- stack: node-esm',
      '- mutation: stryker-node-esm (node-esm)',
      '- gap to spec: none',
      '',
      '## Phases',
      '',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | init | gating | R1 | [phase-01](phase-01.md) |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-01.md',
    [
      '# P01 - init',
      '',
      '- **Outcome:** calc works',
      '- **Covers:** R1',
      '- **Gate:**',
      '  - suite: `node --test`',
      '  - traceability: `node trace.mjs R1`',
      '  - lock: `git diff --exit-code HEAD -- tests/acceptance`',
      '  - mutation: stryker-node-esm (node-esm)',
      '',
    ].join('\n'),
  );
  repo.commit('docs(calc): plan');
  return { repo, baseRef: setupRef };
}

function runMutationRun(repo, reportPath) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.FAKE_STRYKER_REPORT;
  if (reportPath) env.FAKE_STRYKER_REPORT = reportPath;
  const res = spawnSync(process.execPath, [join(repoRoot, MUTATION_RUN), 'calc', 'P01'], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  return { status: res.status, lines: (res.stdout ?? '').split(/\r?\n/), stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

const SRC_V1 = 'export const v = 1;\n';
const SRC_V2 = 'export const v = 2;\n';
const A_SUITE = 'tests/unit/a.test.mjs';

function srcFixture() {
  return setupRepo({ extra: { 'src/a.mjs': SRC_V1, [A_SUITE]: importer('src/a.mjs') } });
}

test('[R162-01] survivor carries diff and unitSuites names the one importing suite', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 2 : 0; }\n');
    repo.commit('change glossary');
    const mutants = [...killed(3), mutant('s1', 'Survived', { line: 12, mutatorName: 'ConditionalExpression', replacement: 'true' })];
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ file: GLOSSARY, mutants, testFiles: suiteReport(GLOSSARY_SUITE) }),
    });
    assert.equal(status, 2, JSON.stringify(json));
    assert.equal(json.survivors.length, 1);
    assert.equal(json.survivors[0].id, `${GLOSSARY}:12:ConditionalExpression`);
    assert.equal(json.survivors[0].diff, 'true');
    assert.deepEqual(json.unitSuites, [GLOSSARY_SUITE]);
  } finally {
    repo.cleanup();
  }
});

test('[R162-02] unitSuites is the sorted direct importers of files on exit 0, 2, and 1', () => {
  const { repo, baseRef } = setupRepo({
    extra: {
      'src/a.mjs': SRC_V1,
      'src/b.mjs': SRC_V1,
      'tests/unit/z.test.mjs': importer('src/a.mjs'),
      [A_SUITE]: [
        "import { test } from 'node:test';",
        "import { v } from '../../src/a.mjs';",
        "import { v as w } from '../../src/b.mjs';",
        "test('x', () => v + w);",
        '',
      ].join('\n'),
      'tests/unit/dyn.test.mjs': [
        "import { test } from 'node:test';",
        "test('x', async () => { await import('../../src/a.mjs'); });",
        '',
      ].join('\n'),
    },
  });
  try {
    repo.write('src/a.mjs', SRC_V2);
    repo.write('src/b.mjs', SRC_V2);
    repo.commit('change a and b');
    const expected = [A_SUITE, 'tests/unit/dyn.test.mjs', 'tests/unit/z.test.mjs'];
    const testFiles = suiteReport(A_SUITE, 'tests/unit/z.test.mjs', 'tests/unit/dyn.test.mjs');

    const ok = runGate(repo, { sinceRef: baseRef, cannedReport: report({ file: 'src/a.mjs', mutants: killed(3), testFiles }) });
    assert.equal(ok.status, 0, JSON.stringify(ok.json));
    assert.deepEqual(ok.json.files, ['src/a.mjs', 'src/b.mjs']);
    assert.deepEqual(ok.json.unitSuites, expected);

    const survived = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ file: 'src/a.mjs', mutants: [...killed(3), mutant('s1', 'Survived', { line: 4, replacement: 'q' })], testFiles }),
    });
    assert.equal(survived.status, 2, JSON.stringify(survived.json));
    assert.deepEqual(survived.json.unitSuites, expected);

    const noReport = runGate(repo, { sinceRef: baseRef });
    assert.equal(noReport.status, 1, JSON.stringify(noReport.json));
    assert.deepEqual(noReport.json.unitSuites, expected);
  } finally {
    repo.cleanup();
  }
});

test('[R162-03] diff equals the replacement character for character', () => {
  const { repo, baseRef } = srcFixture();
  try {
    repo.write('src/a.mjs', SRC_V2);
    repo.commit('change a');
    const odd = '  {\r\n\tx;\n}  ';
    const mutants = [
      ...killed(3),
      mutant('s1', 'Survived', { line: 5, endLine: 7, mutatorName: 'BlockStatement', replacement: '{}' }),
      mutant('s2', 'NoCoverage', { line: 9, mutatorName: 'BlockStatement', replacement: odd }),
    ];
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ file: 'src/a.mjs', mutants, testFiles: suiteReport(A_SUITE) }),
    });
    assert.equal(status, 2, JSON.stringify(json));
    assert.equal(json.survivors.length, 2);
    assert.equal(json.survivors[0].diff, '{}');
    assert.equal(json.survivors[1].diff, odd);
  } finally {
    repo.cleanup();
  }
});

const NO_REPLACEMENT_CAUSE = 'survivor src/a.mjs:4:StringLiteral has no replacement in the mutation report';

test('[R162-04] a survivor with no replacement exits 1 with a named cause, and mutation-run hands off', () => {
  const noRepl = () => [...killed(3), mutant('s1', 'Survived', { line: 4, mutatorName: 'StringLiteral', replacement: null })];
  const { repo, baseRef } = srcFixture();
  try {
    repo.write('src/a.mjs', SRC_V2);
    repo.commit('change a');
    const before = gitStatus(repo.dir);
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ file: 'src/a.mjs', mutants: noRepl(), testFiles: suiteReport(A_SUITE) }),
    });
    assert.equal(status, 1, JSON.stringify(json));
    assert.equal(json.cause, NO_REPLACEMENT_CAUSE);
    assert.deepEqual(json.survivors, []);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }

  const run = setupRunRepo({ extra: { 'src/a.mjs': SRC_V1, [A_SUITE]: importer('src/a.mjs') } });
  try {
    run.repo.write('src/a.mjs', SRC_V2);
    run.repo.commit('change a');
    run.repo.write('reports/canned-report.json', JSON.stringify(report({ file: 'src/a.mjs', mutants: noRepl(), testFiles: suiteReport(A_SUITE) })));
    const res = runMutationRun(run.repo, join(run.repo.dir, 'reports', 'canned-report.json'));
    assert.ok(res.lines.includes(`Mutation stopped: ${NO_REPLACEMENT_CAUSE}`), `${res.stdout}${res.stderr}`);
    assert.ok(res.lines.includes('Continue: run /stryker-node-esm in a fresh Conversation.'), res.stdout);
  } finally {
    run.repo.cleanup();
  }
});

test('[R162-05] the cause names the first survivor with an empty or missing replacement', () => {
  const { repo, baseRef } = srcFixture();
  try {
    repo.write('src/a.mjs', SRC_V2);
    repo.commit('change a');
    const mutants = [
      ...killed(3),
      mutant('s1', 'Survived', { line: 6, mutatorName: 'StringLiteral', replacement: 'x' }),
      mutant('s2', 'Survived', { line: 6, mutatorName: 'StringLiteral', replacement: '' }),
      mutant('s3', 'Survived', { line: 8, mutatorName: 'StringLiteral', replacement: null }),
    ];
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ file: 'src/a.mjs', mutants, testFiles: suiteReport(A_SUITE) }),
    });
    assert.equal(status, 1, JSON.stringify(json));
    assert.ok(typeof json.cause === 'string' && json.cause.includes('src/a.mjs:6:StringLiteral'), String(json.cause));
    assert.equal(json.cause, 'survivor src/a.mjs:6:StringLiteral has no replacement in the mutation report');
  } finally {
    repo.cleanup();
  }
});

test('[R162-06] unitSuites is [] with no file in scope and names the importing suite on the install cause', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'z');\n");
    repo.commit('change update-home');
    const { status, json } = runGate(repo, { sinceRef: baseRef });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, []);
    assert.deepEqual(json.unitSuites, []);
  } finally {
    repo.cleanup();
  }

  const missing = setupRepo({ withStryker: false });
  try {
    missing.repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 3 : 0; }\n');
    missing.repo.commit('change glossary');
    const { status, json } = runGate(missing.repo, { sinceRef: missing.baseRef });
    assert.equal(status, 1, JSON.stringify(json));
    assert.equal(json.cause, INSTALL_CAUSE);
    assert.deepEqual(json.unitSuites, [GLOSSARY_SUITE]);
    assert.equal(existsSync(join(missing.repo.dir, 'reports', 'stryker-started.txt')), false);
  } finally {
    missing.repo.cleanup();
  }
});
