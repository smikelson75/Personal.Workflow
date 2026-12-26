import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, posix } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const AGENTS_FILE = ['AGENTS', 'md'].join('.');
const GLOSSARY = 'core/tools/workflow-check/src/glossary-model.mjs';
const UNIT_SUITE = 'tests/unit/glossary-model.test.mjs';
const MUTATION_CHECK = 'core/skills/work-planner/scripts/mutation-check.mjs';

function readJson(rel) {
  return JSON.parse(readFileSync(join(repoRoot, rel), 'utf8'));
}

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeStubBin() {
  const bin = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-p12s02-')));
  put(bin, 'stub.mjs', 'process.exit(0);\n');
  if (WIN) {
    put(bin, 'claude.cmd', `@echo off\r\n"${process.execPath}" "${join(bin, 'stub.mjs')}" %*\r\n`);
  } else {
    put(bin, 'claude', `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'stub.mjs')}" "$@"\n`);
    spawnSync('chmod', ['+x', join(bin, 'claude')]);
  }
  return bin;
}

test('[R131-09] Personal.Workflow declares Stack: node-esm with a dev-only package.json, Mutation Config, ignores, and a passing pilot unit suite', () => {
  const agents = readFileSync(join(repoRoot, AGENTS_FILE), 'utf8').split(/\r?\n/);
  const stackLine = agents.find((l) => /^(- )?stack:/i.test(l));
  assert.ok(stackLine, 'expected a Stack: line in AGENTS.md');
  assert.match(stackLine, /^(- )?Stack: node-esm$/);

  const pkg = readJson('package.json');
  assert.equal(pkg.private, true);
  assert.deepEqual(Object.keys(pkg.devDependencies ?? {}).sort(), [
    '@eslint/js',
    '@stryker-mutator/core',
    '@stryker-mutator/tap-runner',
    'eslint',
    'eslint-config-prettier',
    'eslint-plugin-sonarjs',
    'globals',
    'prettier',
  ]);
  for (const key of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.equal(key in pkg, false, `package.json must not hold ${key}`);
  }

  assert.equal(readJson('mutation.workflow.json').addon, 'stryker-node-esm');

  for (const probe of ['node_modules/x', 'reports/x', '.stryker-tmp/x']) {
    const res = spawnSync('git', ['check-ignore', '-q', probe], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(res.status, 0, `${probe} must be git-ignored`);
  }

  const suite = readFileSync(join(repoRoot, UNIT_SUITE), 'utf8');
  const targets = [...suite.matchAll(/^\s*import\s+[^;]*?\bfrom\s+(['"])(\.{1,2}\/[^'"]+)\1/gm)].map((m) =>
    posix.normalize(posix.join('tests/unit', m[2])),
  );
  assert.ok(targets.includes(GLOSSARY), `${UNIT_SUITE} must statically import ${GLOSSARY}; found ${JSON.stringify(targets)}`);

  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/unit/**/*.test.mjs'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: childEnv,
  });
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  const pass = /^# pass (\d+)/m.exec(run.stdout ?? '');
  assert.ok(pass && Number(pass[1]) > 0, `expected passing unit tests:\n${run.stdout}`);

  const plansDir = join(repoRoot, '.workflow', 'plans');
  for (const slug of readdirSync(plansDir)) {
    const planPath = join(plansDir, slug, 'plan.md');
    if (!existsSync(planPath)) continue;
    const oracle = readFileSync(planPath, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith('- Oracle:'));
    if (!oracle) continue;
    for (const [, path] of oracle.matchAll(/`([^`]+)`/g)) {
      const p = path.replace(/\/+$/, '');
      const covers = p === 'tests/unit' || 'tests/unit'.startsWith(`${p}/`) || p.startsWith('tests/unit/');
      assert.equal(covers, false, `${slug} Oracle path ${path} must not include tests/unit`);
    }
  }
});

test('[R131-10] in the Home layout, mutation-check and the Launch Script report stryker-node-esm for Personal.Workflow', () => {
  const home = tempRepo();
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

    const check = spawnSync(process.execPath, [join(repoRoot, MUTATION_CHECK)], {
      cwd: repoRoot,
      env: { ...process.env, WORKFLOW_HOME: homeDir },
      encoding: 'utf8',
    });
    assert.equal(check.status, 0, `${check.stdout}${check.stderr}`);
    const checkLines = (check.stdout ?? '').split(/\r?\n/);
    assert.ok(checkLines.includes('mutation: stryker-node-esm (node-esm)'), check.stdout);
    assert.equal(checkLines.some((l) => l.startsWith('warning:')), false, check.stdout);

    const launch = spawnSync(process.execPath, [join(homeDir, 'launch.mjs'), 'claude'], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` },
    });
    assert.equal(launch.status, 0, `${launch.stdout}${launch.stderr}`);
    const launchLines = launch.stdout.split(/\r?\n/);
    assert.ok(launchLines.includes('Stack: node-esm'), launch.stdout);
    assert.ok(launchLines.includes('Language Add-on: node-esm (eslint-node-esm, stryker-node-esm)'), launch.stdout);
  } finally {
    rmSync(bin, { recursive: true, force: true });
    home.cleanup();
  }
});
