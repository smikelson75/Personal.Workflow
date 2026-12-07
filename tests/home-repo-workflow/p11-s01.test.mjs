import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const ADDON = 'language-addons/node-esm/stryker-node-esm';

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

// A source tree: the real script copied in, plus runtime content that satisfies every spec rule.
function makeSource(extra = {}) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  mkdirSync(join(src, 'scripts'), { recursive: true });
  copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
  const content = {
    '.github/skills/demo/SKILL.md': '# demo skill\n',
    '.github/agents/demo.agent.md': '---\nname: demo\n---\nDemo agent\n',
    '.github/agents/mutation-reviewer.agent.md': '---\nname: mutation-reviewer\n---\nMutation reviewer agent\n',
    '.github/agents/README.md': '# agents readme\n',
    '.github/hooks/h.mjs': 'export const h = 1;\n',
    '.github/tools/t/run.mjs': 'export const run = 1;\n',
    '.github/user-interaction.md': '# user interaction\n',
    'language-addons/stk/ad/SKILL.md': '# addon\n',
    [`${ADDON}/SKILL.md`]: '# node-esm stryker addon\n',
    'home/launch.mjs': 'export const launch = 1;\n',
    'tests/unit/glossary-model.test.mjs': "import 'node:test';\n",
    ...extra,
  };
  for (const [rel, text] of Object.entries(content)) put(src, rel, text);
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n');
  repo.commit('home');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function update(src, home) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
    cwd: home,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout ?? '' };
}

function outLines(res) {
  return res.stdout.split(/\r?\n/).filter((l) => l.length > 0);
}

function lineStarting(res, prefix) {
  return outLines(res).find((l) => l.startsWith(prefix));
}

// Every relative path (files and folders) in the Home Repo outside .git.
function homePaths(dir) {
  const out = [];
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (rel === '' && entry.name === '.git') continue;
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      out.push(childRel);
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
    }
  };
  walk(dir, '');
  return out;
}

function manifestPath(dir) {
  const gitPath = spawnSync('git', ['-C', dir, 'rev-parse', '--git-path', 'personal-workflow'], {
    encoding: 'utf8',
  }).stdout.trim();
  return join(dir, gitPath, 'manifest.json');
}

function assertNoPathNamed(dir, names) {
  for (const path of homePaths(dir)) {
    const segments = path.split('/');
    for (const name of names) {
      assert.equal(segments.includes(name), false, `${path} must not exist (passes through ${name})`);
    }
  }
}

test('[R132-01] root dev setup files and folders are never installed', () => {
  const src = makeSource({
    'package.json': '{"name":"x"}\n',
    'package-lock.json': '{"lockfileVersion":3}\n',
    'mutation.workflow.json': '{}\n',
    'node_modules/@stryker-mutator/core/package.json': '{"name":"@stryker-mutator/core"}\n',
    'reports/mutation/stryker.log': 'log\n',
  });
  const { repo, dir } = makeHome();
  try {
    const res = update(src, dir);
    assert.equal(res.status, 0, res.stdout);
    assertNoPathNamed(dir, ['package.json', 'package-lock.json', 'mutation.workflow.json', 'node_modules', 'reports']);
    assert.equal(existsSync(join(dir, 'tests')), false);
    assert.equal(existsSync(join(dir, '.claude/agents/mutation-reviewer.agent.md')), true);
    assert.equal(existsSync(join(dir, '.github/agents/mutation-reviewer.agent.md')), true);
    assert.equal(existsSync(join(dir, `.workflow-core/${ADDON}/SKILL.md`)), true);
  } finally {
    repo.cleanup();
  }
});

test('[R132-02] dev setup files inside walked folders are never installed or counted', () => {
  const dev = {
    [`${ADDON}/package.json`]: '{"name":"stryker-node-esm"}\n',
    '.github/tools/t/package-lock.json': '{"lockfileVersion":3}\n',
    '.github/tools/t/mutation.workflow.json': '{}\n',
    'language-addons/csharp/stryker-dotnet/stryker-config.json': '{}\n',
    [`${ADDON}/stryker.config.json`]: '{}\n',
    'language-addons/node-esm/node_modules/x/index.js': 'module.exports = 1;\n',
    '.github/skills/demo/reports/r.txt': 'report\n',
    '.github/hooks/.stryker-tmp/s.txt': 'tmp\n',
  };
  const withDev = makeSource(dev);
  const without = makeSource({ 'language-addons/csharp/stryker-dotnet/SKILL.md': '# dotnet addon\n' });
  const a = makeHome();
  const b = makeHome();
  try {
    const resA = update(withDev, a.dir);
    const resB = update(without, b.dir);
    assert.equal(resA.status, 0, resA.stdout);
    assert.equal(resB.status, 0, resB.stdout);
    for (const dir of [a.dir, b.dir]) {
      assertNoPathNamed(dir, [
        'package.json',
        'package-lock.json',
        'mutation.workflow.json',
        'stryker-config.json',
        'stryker.config.json',
        'node_modules',
        'reports',
        '.stryker-tmp',
      ]);
    }
    // The only difference is the csharp SKILL.md added so both sources hold the same install set.
    put(withDev, 'language-addons/csharp/stryker-dotnet/SKILL.md', '# dotnet addon\n');
    const a2 = makeHome();
    try {
      const resA2 = update(withDev, a2.dir);
      assert.equal(resA2.status, 0, resA2.stdout);
      assert.equal(lineStarting(resA2, 'Workflow version:'), lineStarting(resB, 'Workflow version:'));
      assert.equal(lineStarting(resA2, 'Files:'), lineStarting(resB, 'Files:'));
      assertNoPathNamed(a2.dir, ['package.json', 'stryker-config.json', 'stryker.config.json', 'node_modules', 'reports', '.stryker-tmp']);
    } finally {
      a2.repo.cleanup();
    }
  } finally {
    a.repo.cleanup();
    b.repo.cleanup();
  }
});

test('[R132-03] node_modules content does not change the workflow version', () => {
  const populated = makeSource({
    'node_modules/@stryker-mutator/core/package.json': '{"name":"@stryker-mutator/core"}\n',
    'language-addons/node-esm/node_modules/x/index.js': 'module.exports = 1;\n',
  });
  const plain = makeSource();
  const a = makeHome();
  const b = makeHome();
  try {
    const resA = update(populated, a.dir);
    const resB = update(plain, b.dir);
    assert.equal(resA.status, 0, resA.stdout);
    assert.equal(resB.status, 0, resB.stdout);
    const versionA = lineStarting(resA, 'Workflow version:');
    assert.ok(versionA, resA.stdout);
    assert.equal(versionA, lineStarting(resB, 'Workflow version:'));
  } finally {
    a.repo.cleanup();
    b.repo.cleanup();
  }
});

test('[R132-04] a dev setup file left by an older install is removed', () => {
  const src = makeSource({ [`${ADDON}/package.json`]: '{"name":"stryker-node-esm"}\n' });
  const { repo, dir } = makeHome();
  try {
    const first = update(src, dir);
    assert.equal(first.status, 0, first.stdout);
    const rel = `.workflow-core/${ADDON}/package.json`;
    put(dir, rel, '{"name":"stryker-node-esm"}\n');
    const mPath = manifestPath(dir);
    const manifest = JSON.parse(readFileSync(mPath, 'utf8'));
    manifest.files.push(rel);
    writeFileSync(mPath, JSON.stringify(manifest, null, 2) + '\n');

    const res = update(src, dir);
    assert.equal(res.status, 0, res.stdout);
    assert.equal(existsSync(join(dir, rel)), false);
    assert.ok(outLines(res).includes('Files: 0 installed, 0 replaced, 1 removed'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R132-05] an excluded .mjs file is never import-checked', () => {
  const src = makeSource({
    [`${ADDON}/stryker.config.mjs`]: "import { defineConfig } from '@stryker-mutator/core';\nexport default defineConfig({});\n",
  });
  const { repo, dir } = makeHome();
  try {
    const res = update(src, dir);
    assert.equal(res.status, 0, res.stdout);
    assert.equal(existsSync(join(dir, `.workflow-core/${ADDON}/stryker.config.mjs`)), false);
  } finally {
    repo.cleanup();
  }
});
