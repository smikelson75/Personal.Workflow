import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const ADDON_DIR = 'language-addons/node-esm/stryker-node-esm';
const GATE_SCRIPT = `${ADDON_DIR}/scripts/mutation-gate.mjs`;
const SKILL_PATH = `${ADDON_DIR}/SKILL.md`;
const MUTATION_CHECK = '.github/skills/work-planner/scripts/mutation-check.mjs';
const MUTATION_RUN = '.github/skills/pull-work/scripts/mutation-run.mjs';
const AGENTS_FILE = ['AGENTS', 'md'].join('.');
const GLOSSARY = '.github/tools/workflow-check/src/glossary-model.mjs';
const UNIT_SUITE = 'tests/unit/glossary-model.test.mjs';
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

function mutant(id, status, line = 3, mutatorName = 'ArithmeticOperator') {
  return { id: String(id), mutatorName, status, replacement: 'a - b', location: { start: { line, column: 1 }, end: { line, column: 5 } } };
}

function report({ file = GLOSSARY, mutants = [], testFiles = { [UNIT_SUITE]: { tests: [{ id: 't1', name: 'x' }] } } } = {}) {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { [file]: { language: 'javascript', source: '', mutants } },
    testFiles,
  };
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
    UNIT_SUITE,
    [
      "import { test } from 'node:test';",
      "import { parseGlossary } from '../../.github/tools/workflow-check/src/glossary-model.mjs';",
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

function strykerStarted(repo) {
  return existsSync(join(repo.dir, 'reports', 'stryker-started.txt'));
}

// Copy-layout Project Repo for mutation-run.mjs: add-on under .github/skills/, plan and phase with the add-on's Gate line.
function setupRunRepo({ withStryker }) {
  const { repo, baseRef } = setupRepo({ withStryker });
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

function runMutationRun(repo) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, MUTATION_RUN), 'calc', 'P01'], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  return { status: res.status, lines: (res.stdout ?? '').split(/\r?\n/), stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

test('[R131-01] stryker-node-esm SKILL.md conforms and mutation-check enables it for Stack: node-esm', () => {
  const text = readFileSync(join(repoRoot, SKILL_PATH), 'utf8');
  const stackLines = text.split(/\r?\n/).filter((l) => l === '- **Mutation stack:** node-esm');
  assert.equal(stackLines.length, 1, 'expected exactly one "- **Mutation stack:** node-esm" line');
  assert.ok(text.includes('"addon": "stryker-node-esm"'), 'expected "addon": "stryker-node-esm"');
  assert.ok(text.includes('@stryker-mutator/tap-runner'), 'expected @stryker-mutator/tap-runner');
  for (const forbidden of ['.github/skills/', 'Mutation command', 'mutation-testing/', 'protocol.md']) {
    assert.equal(text.includes(forbidden), false, `unexpected forbidden text: ${forbidden}`);
  }
  assert.equal(existsSync(join(repoRoot, GATE_SCRIPT)), true, `${GATE_SCRIPT} must exist`);

  const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfhome-p12-')));
  const project = tempRepo();
  try {
    cpSync(join(repoRoot, ADDON_DIR), join(home, '.workflow-core', 'language-addons', 'node-esm', 'stryker-node-esm'), {
      recursive: true,
    });
    project.write(AGENTS_FILE, '# Project\n\n- Stack: node-esm\n');
    project.write('mutation.workflow.json', '{"addon": "stryker-node-esm"}\n');
    project.commit('init');
    const res = spawnSync(process.execPath, [join(repoRoot, MUTATION_CHECK)], {
      cwd: project.dir,
      env: { ...process.env, WORKFLOW_HOME: home },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const lines = (res.stdout ?? '').split(/\r?\n/);
    assert.ok(lines.includes('mutation: stryker-node-esm (node-esm)'), res.stdout);
    assert.equal(lines.some((l) => l.startsWith('warning:')), false, res.stdout);
  } finally {
    project.cleanup();
    rmSync(home, { recursive: true, force: true });
  }
});

test('[R131-02] mutates only the changed .mjs file a tests/unit suite imports directly', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 2 : 0; }\n');
    repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'c');\n");
    repo.commit('change both');
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ mutants: [1, 2, 3].map((i) => mutant(i, 'Killed')) }),
    });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, [GLOSSARY]);
    assert.deepEqual(json.unitSuites, [UNIT_SUITE]);
    const argv = JSON.parse(readFileSync(join(repo.dir, 'reports', 'stryker-argv.json'), 'utf8'));
    const at = argv.indexOf('--mutate');
    assert.notEqual(at, -1, `expected --mutate in ${JSON.stringify(argv)}`);
    assert.equal(argv[at + 1], GLOSSARY);
  } finally {
    repo.cleanup();
  }
});

test('[R131-03] exits 0 with files [] when no unit-covered file changed, and mutation-run says nothing to mutate', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'd');\n");
    repo.commit('change update-home');
    const { status, json } = runGate(repo, { sinceRef: baseRef });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, []);
    assert.equal(json.cause, null);
    assert.equal(strykerStarted(repo), false, 'Stryker must not start');
  } finally {
    repo.cleanup();
  }

  const run = setupRunRepo({ withStryker: true });
  try {
    run.repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'e');\n");
    run.repo.commit('change update-home');
    const res = runMutationRun(run.repo);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.ok(res.lines.includes('Mutation: stryker-node-esm - nothing to mutate'), res.stdout);
  } finally {
    run.repo.cleanup();
  }
});

test('[R131-04] skips tests folders, *.test.mjs, dynamic, transitive, and commented imports', () => {
  const { repo, baseRef } = setupRepo({
    extra: {
      'lib/a.mjs': "import { b } from './b.mjs';\nexport const a = b + 1;\n",
      'lib/b.mjs': 'export const b = 1;\n',
      'lib/dyn.mjs': 'export const d = 1;\n',
      'lib/c.test.mjs': 'export const c = 1;\n',
      'lib/commented.mjs': 'export const k = 1;\n',
      '.github/tools/t/tests/helper.mjs': 'export const h = 1;\n',
      'tests/unit/lib.test.mjs': [
        "import { test } from 'node:test';",
        "import { a } from '../../lib/a.mjs';",
        "import '../../lib/c.test.mjs';",
        "import { h } from '../../.github/tools/t/tests/helper.mjs';",
        "// import { k } from '../../lib/commented.mjs';",
        "/* import { k } from '../../lib/commented.mjs'; */",
        "test('x', async () => { await import('../../lib/dyn.mjs'); return a + h; });",
        '',
      ].join('\n'),
    },
  });
  try {
    repo.write('lib/a.mjs', "import { b } from './b.mjs';\nexport const a = b + 2;\n");
    repo.write('lib/b.mjs', 'export const b = 2;\n');
    repo.write('lib/dyn.mjs', 'export const d = 2;\n');
    repo.write('lib/c.test.mjs', 'export const c = 2;\n');
    repo.write('lib/commented.mjs', 'export const k = 2;\n');
    repo.write('.github/tools/t/tests/helper.mjs', 'export const h = 2;\n');
    repo.commit('change all');
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ file: 'lib/a.mjs', mutants: [1, 2, 3].map((i) => mutant(i, 'Killed')) }),
    });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, ['lib/a.mjs']);
  } finally {
    repo.cleanup();
  }
});

test('[R131-05] exits 1 with the install cause when node_modules is missing, and mutation-run hands off to /stryker-node-esm', () => {
  const { repo, baseRef } = setupRepo({ withStryker: false });
  try {
    repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 3 : 0; }\n');
    repo.commit('change glossary');
    const before = gitStatus(repo.dir);
    const { status, json } = runGate(repo, { sinceRef: baseRef });
    assert.equal(status, 1, JSON.stringify(json));
    assert.equal(json.cause, INSTALL_CAUSE);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }

  const run = setupRunRepo({ withStryker: false });
  try {
    run.repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 4 : 0; }\n');
    run.repo.commit('change glossary');
    const res = runMutationRun(run.repo);
    assert.ok(res.lines.includes(`Mutation stopped: ${INSTALL_CAUSE}`), `${res.stdout}${res.stderr}`);
    assert.ok(res.lines.includes('Continue: run /stryker-node-esm in a fresh Conversation.'), res.stdout);
  } finally {
    run.repo.cleanup();
  }
});

test('[R131-06] exits 2 with the survivor id, writes the log, and leaves git status unchanged', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 5 : 0; }\n');
    repo.commit('change glossary');
    const before = gitStatus(repo.dir);
    const mutants = [1, 2, 3, 4].map((i) => mutant(i, 'Killed'));
    mutants.push(mutant(5, 'Survived', 9, 'ConditionalExpression'));
    const { status, json } = runGate(repo, { sinceRef: baseRef, cannedReport: report({ mutants }) });
    assert.equal(status, 2, JSON.stringify(json));
    assert.equal(json.survivors.length, 1);
    assert.equal(json.survivors[0].id, `${GLOSSARY}:9:ConditionalExpression`);
    assert.equal(json.log, 'reports/mutation/stryker.log');
    assert.equal(existsSync(join(repo.dir, 'reports', 'mutation', 'stryker.log')), true);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }
});

test('[R131-07] exits 1 naming a non-unit test file that ran against mutants', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 6 : 0; }\n');
    repo.commit('change glossary');
    const testFiles = {
      [UNIT_SUITE]: { tests: [{ id: 't1', name: 'x' }] },
      'tests/home-repo-workflow/p11-s01.test.mjs': { tests: [{ id: 't2', name: 'y' }] },
    };
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: report({ mutants: [1, 2].map((i) => mutant(i, 'Killed')), testFiles }),
    });
    assert.equal(status, 1, JSON.stringify(json));
    assert.ok(json.cause.includes('tests/home-repo-workflow/p11-s01.test.mjs'), json.cause);
  } finally {
    repo.cleanup();
  }
});

test('[R131-08] exits 1 when 12 of 100 attempted mutants time out', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 7 : 0; }\n');
    repo.commit('change glossary');
    const mutants = [];
    for (let i = 1; i <= 100; i += 1) mutants.push(mutant(i, i <= 12 ? 'Timeout' : 'Killed'));
    const { status, json } = runGate(repo, { sinceRef: baseRef, cannedReport: report({ mutants }) });
    assert.equal(status, 1, JSON.stringify(json));
    assert.ok(json.cause.includes('12%') && json.cause.includes('10%'), json.cause);
  } finally {
    repo.cleanup();
  }
});

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeStubBin() {
  const bin = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-p12-')));
  put(bin, 'stub.mjs', 'process.exit(0);\n');
  if (WIN) {
    put(bin, 'claude.cmd', `@echo off\r\n"${process.execPath}" "${join(bin, 'stub.mjs')}" %*\r\n`);
  } else {
    put(bin, 'claude', `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'stub.mjs')}" "$@"\n`);
    spawnSync('chmod', ['+x', join(bin, 'claude')]);
  }
  return bin;
}

test('[R39-05] launch lists node-esm among the available add-ons for an unknown stack', () => {
  const home = tempRepo();
  const project = tempRepo();
  const bin = makeStubBin();
  try {
    home.write(AGENTS_FILE, '# Home\n\n- Pointer: see notes\n');
    home.commit('init');
    const homeDir = realpathSync.native(home.dir);
    const update = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'update-home.mjs'), homeDir], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.equal(update.status, 0, `${update.stdout}${update.stderr}`);
    project.write(AGENTS_FILE, '# Project\n\n- Stack: powershell\n');
    project.commit('init');
    const launch = spawnSync(process.execPath, [join(homeDir, 'launch.mjs'), 'claude'], {
      cwd: project.dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` },
    });
    assert.equal(launch.status, 0, `${launch.stdout}${launch.stderr}`);
    assert.ok(
      launch.stdout
        .split(/\r?\n/)
        .includes(
          "warning: no Language Add-on for stack 'powershell'; available: csharp, node-esm, node-javascript, node-typescript. Workflow Core only.",
        ),
      launch.stdout,
    );
  } finally {
    rmSync(bin, { recursive: true, force: true });
    project.cleanup();
    home.cleanup();
  }
});
