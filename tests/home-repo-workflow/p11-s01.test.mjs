import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const MUTATION_REVIEWER = readFileSync(
  join(repoRoot, '.github', 'agents', 'mutation-reviewer.agent.md'),
  'utf8',
);

const BASE_SOURCE = {
  '.github/skills/demo/SKILL.md': '# demo\n',
  '.github/agents/mutation-reviewer.agent.md': MUTATION_REVIEWER,
  '.github/hooks/scripts/guard-locked-tests.mjs': 'export const guard = 1;\n',
  '.github/tools/t/run.mjs': 'export const run = 1;\n',
  '.github/user-interaction.md': '# user interaction\n',
  'language-addons/node-esm/stryker-node-esm/SKILL.md': '# stryker-node-esm\n',
  'core/claude-settings.json': '{"permissions":{"deny":["PowerShell"]}}\n',
  'home/launch.mjs': readFileSync(join(repoRoot, 'home', 'launch.mjs'), 'utf8'),
};

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeSource(extra = {}) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-p11-')));
  mkdirSync(join(src, 'scripts'), { recursive: true });
  copyFileSync(join(repoRoot, 'scripts', 'update-home.mjs'), join(src, 'scripts', 'update-home.mjs'));
  for (const [rel, text] of Object.entries({ ...BASE_SOURCE, ...extra })) put(src, rel, text);
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  repo.commit('init');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function runUpdate(src, home) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
    cwd: src,
    encoding: 'utf8',
  });
  const lines = (res.stdout ?? '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return { status: res.status, lines, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function makeStubBin() {
  const bin = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-p11-')));
  put(bin, 'stub.mjs', 'process.exit(0);\n');
  if (WIN) {
    put(bin, 'claude.cmd', `@echo off\r\n"${process.execPath}" "${join(bin, 'stub.mjs')}" %*\r\n`);
  } else {
    const sh = join(bin, 'claude');
    put(bin, 'claude', `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'stub.mjs')}" "$@"\n`);
    spawnSync('chmod', ['+x', sh]);
  }
  return bin;
}

test('[R132-01] skips dev-setup files and folders at any depth while installing mutation-reviewer and node-esm', () => {
  const excludedInSource = {
    'package.json': '{"private":true}\n',
    'package-lock.json': '{"lockfileVersion":3}\n',
    'mutation.workflow.json': '{"addon":"stryker-node-esm"}\n',
    'stryker.config.mjs': 'export default {};\n',
    'stryker-config.json': '{}\n',
    'node_modules/@stryker-mutator/core/index.js': 'export {};\n',
    'reports/mutation/stryker.log': 'log\n',
    '.stryker-tmp/run.js': 'tmp\n',
    'tests/unit/a.test.mjs': '// unit test\n',
    'language-addons/node-esm/package.json': '{"name":"nested"}\n',
    'language-addons/node-esm/package-lock.json': '{}',
    'language-addons/node-esm/mutation.workflow.json': '{"addon":"x"}\n',
    'language-addons/node-esm/stryker.config.json': '{}\n',
    'language-addons/node-esm/stryker-config.json': '{}\n',
    'language-addons/node-esm/node_modules/pkg/index.js': 'export {};\n',
    'language-addons/node-esm/reports/run.log': 'log\n',
    'language-addons/node-esm/.stryker-tmp/a.js': 'tmp\n',
    '.github/tools/t/stryker.config.mjs': 'export default {};\n',
    '.github/tools/t/reports/out.log': 'log\n',
    '.github/tools/t/.stryker-tmp/cache.json': '{}\n',
  };
  const src = makeSource(excludedInSource);
  const { repo, dir: home } = makeHome();
  const project = tempRepo();
  const bin = makeStubBin();
  try {
    const res = runUpdate(src, home);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);

    // Exactly 9 runtime files installed (8 BASE_SOURCE files, with mutation-reviewer in both agent folders)
    assert.equal(res.lines[2], 'Files: 9 installed, 0 replaced, 0 removed');

    const forbiddenInHome = [
      'package.json',
      'package-lock.json',
      'mutation.workflow.json',
      'stryker.config.mjs',
      'stryker-config.json',
      'node_modules/@stryker-mutator/core/index.js',
      'reports/mutation/stryker.log',
      '.stryker-tmp/run.js',
      'tests/unit/a.test.mjs',
      '.workflow-core/language-addons/node-esm/package.json',
      '.workflow-core/language-addons/node-esm/package-lock.json',
      '.workflow-core/language-addons/node-esm/mutation.workflow.json',
      '.workflow-core/language-addons/node-esm/stryker.config.json',
      '.workflow-core/language-addons/node-esm/stryker-config.json',
      '.workflow-core/language-addons/node-esm/node_modules/pkg/index.js',
      '.workflow-core/language-addons/node-esm/reports/run.log',
      '.workflow-core/language-addons/node-esm/.stryker-tmp/a.js',
      '.workflow-core/tools/t/stryker.config.mjs',
      '.workflow-core/tools/t/reports/out.log',
      '.workflow-core/tools/t/.stryker-tmp/cache.json',
    ];
    for (const rel of forbiddenInHome) {
      assert.equal(existsSync(join(home, rel)), false, `${rel} must not be installed`);
    }

    // mutation-reviewer installed in both locations with R48-R50 pins and no notices
    const claudeAgent = readFileSync(join(home, '.claude', 'agents', 'mutation-reviewer.agent.md'), 'utf8');
    const copilotAgent = readFileSync(join(home, '.github', 'agents', 'mutation-reviewer.agent.md'), 'utf8');
    assert.match(claudeAgent, /^model: sonnet$/m);
    assert.match(claudeAgent, /^effort: medium$/m);
    assert.equal(copilotAgent, MUTATION_REVIEWER);
    assert.equal(
      res.lines.some((l) => /Agent (?:default|pin): mutation-reviewer:/.test(l)),
      false,
      `unexpected notice for mutation-reviewer:\n${res.stdout}`,
    );

    // node-esm installed and listed in Launch Script's R39 available: warning
    assert.equal(
      existsSync(join(home, '.workflow-core', 'language-addons', 'node-esm', 'stryker-node-esm', 'SKILL.md')),
      true,
    );
    project.write('AGENTS.md', '# Project\n\n- Stack: powershell\n');
    const launch = spawnSync(process.execPath, [join(home, 'launch.mjs'), 'claude'], {
      cwd: project.dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` },
    });
    assert.equal(launch.status, 0, `${launch.stdout}${launch.stderr}`);
    assert.match(launch.stdout, /warning: no Language Add-on for stack 'powershell'; available: [^\r\n]*node-esm/);
  } finally {
    rmSync(src, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
    project.cleanup();
    repo.cleanup();
  }
});

test('[R132-02] excluded node_modules and reports do not change the workflow version', () => {
  const cleanSrc = makeSource();
  const devSrc = makeSource({
    'language-addons/node-esm/node_modules/@stryker-mutator/core/index.js': 'export const a = 1;\n',
    'language-addons/node-esm/reports/mutation/stryker.log': 'run log\n',
    'language-addons/node-esm/.stryker-tmp/sandbox.js': 'tmp\n',
    'language-addons/node-esm/package.json': '{"private":true}\n',
    'language-addons/node-esm/stryker.config.mjs': 'export default {};\n',
  });
  const homeA = makeHome();
  const homeB = makeHome();
  try {
    const a = runUpdate(cleanSrc, homeA.dir);
    const b = runUpdate(devSrc, homeB.dir);
    assert.equal(a.status, 0, `${a.stdout}${a.stderr}`);
    assert.equal(b.status, 0, `${b.stdout}${b.stderr}`);
    assert.equal(b.lines[1], a.lines[1], 'workflow version must be identical with or without dev setup');
  } finally {
    rmSync(cleanSrc, { recursive: true, force: true });
    rmSync(devSrc, { recursive: true, force: true });
    homeA.repo.cleanup();
    homeB.repo.cleanup();
  }
});

test('[R132-03] mirror removes a previously installed excluded file and counts it in removed', () => {
  const src = makeSource({
    'language-addons/node-esm/package.json': '{"private":true}\n',
  });
  const { repo, dir: home } = makeHome();
  try {
    const first = runUpdate(src, home);
    assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);

    // Simulate an older install that had placed package.json in the Home Repo and manifest.
    const legacyRel = '.workflow-core/language-addons/node-esm/package.json';
    put(home, legacyRel, '{"legacy":true}\n');
    const manifestPath = join(home, '.git', 'personal-workflow', 'manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!manifest.files.includes(legacyRel)) {
      manifest.files.push(legacyRel);
      manifest.files.sort();
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    }

    const second = runUpdate(src, home);
    assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
    assert.equal(existsSync(join(home, legacyRel)), false, 'legacy excluded file must be removed');
    assert.match(second.lines[2], /^Files: 0 installed, \d+ replaced, 1 removed$/);
  } finally {
    rmSync(src, { recursive: true, force: true });
    repo.cleanup();
  }
});
