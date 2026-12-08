import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/work-planner/scripts/mutation-check.mjs');
const INSTRUCTIONS_FILE = ['AGENTS', 'md'].join('.');

function copyEnv() {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  return env;
}

function homeEnv(homeDir) {
  return { ...process.env, WORKFLOW_HOME: homeDir };
}

function runCheck(cwd, env) {
  const res = spawnSync(process.execPath, [SCRIPT], {
    cwd,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function outLines(stdout) {
  return stdout.trimEnd().split(/\r?\n/).filter((l, i, arr) => !(arr.length === 1 && l === ''));
}

function writeFileAbs(absPath, content) {
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, content);
}

function installCopyAddon(repo, addon, stack, { includeSkill = true, includeStackLine = true, includeGate = true } = {}) {
  if (includeSkill) {
    const skillBody = includeStackLine
      ? `# ${addon}\n\n- **Mutation stack:** ${stack}\n`
      : `# ${addon}\n\nNo stack metadata.\n`;
    repo.write(`.github/skills/${addon}/SKILL.md`, skillBody);
  }
  if (includeGate) {
    repo.write(`.github/skills/${addon}/scripts/mutation-gate.mjs`, '// fake gate\n');
  }
}

test('[R17-15] copy layout reports not installed when add-on folder is absent', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
    repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');

    const res = runCheck(repo.dir, copyEnv());
    assert.equal(res.status, 3);
    assert.equal(res.stderr, '');
    assert.deepEqual(outLines(res.stdout), [
      "warning: mutation: add-on 'fake-mut' is not installed",
      "mutation: skipped - add-on 'fake-mut' is not installed",
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R17-16] reports stack mismatch when Stack statement names another stack', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
    repo.write(INSTRUCTIONS_FILE, 'Stack: other-stack\n');
    installCopyAddon(repo, 'fake-mut', 'fake-stack');

    const res = runCheck(repo.dir, copyEnv());
    assert.equal(res.status, 3);
    assert.equal(res.stderr, '');
    assert.deepEqual(outLines(res.stdout), [
      "warning: mutation: add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'other-stack'",
      "mutation: skipped - add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'other-stack'",
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R17-17] reports Stack is none when instructions file or Stack line is missing', () => {
  for (const hasFile of [false, true]) {
    const repo = tempRepo();
    try {
      repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
      if (hasFile) {
        repo.write(INSTRUCTIONS_FILE, '# Project\n\nNo stack line here.\n');
      }
      installCopyAddon(repo, 'fake-mut', 'fake-stack');

      const res = runCheck(repo.dir, copyEnv());
      assert.equal(res.status, 3);
      assert.equal(res.stderr, '');
      assert.deepEqual(outLines(res.stdout), [
        "warning: mutation: add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'none'",
        "mutation: skipped - add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'none'",
      ]);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R17-18] matches when Stack lists multiple stacks including the add-on stack', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
    repo.write(INSTRUCTIONS_FILE, 'Stack: other-stack, fake-stack\n');
    installCopyAddon(repo, 'fake-mut', 'fake-stack');

    const res = runCheck(repo.dir, copyEnv());
    assert.equal(res.status, 0);
    assert.equal(res.stderr, '');
    assert.deepEqual(outLines(res.stdout), ['mutation: fake-mut (fake-stack)']);
  } finally {
    repo.cleanup();
  }
});

test('[R126-03] Home layout resolves add-on under WORKFLOW_HOME language-addons', () => {
  const repo = tempRepo();
  const homeDir = mkdtempSync(join(tmpdir(), 'wfhome-'));
  try {
    repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
    repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');

    const addonBase = join(homeDir, '.workflow-core', 'language-addons', 'fake-stack', 'fake-mut');
    writeFileAbs(join(addonBase, 'SKILL.md'), '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    writeFileAbs(join(addonBase, 'scripts', 'mutation-gate.mjs'), '// fake gate\n');

    const res = runCheck(repo.dir, homeEnv(homeDir));
    assert.equal(res.status, 0);
    assert.equal(res.stderr, '');
    assert.deepEqual(outLines(res.stdout), ['mutation: fake-mut (fake-stack)']);
  } finally {
    repo.cleanup();
    rmSync(homeDir, { recursive: true, force: true });
  }
});

test('[R126-04] Home layout ignores add-on in Project Repo .github/skills', () => {
  const repo = tempRepo();
  const homeDir = mkdtempSync(join(tmpdir(), 'wfhome-'));
  try {
    mkdirSync(join(homeDir, '.workflow-core', 'language-addons'), { recursive: true });
    repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
    repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');
    installCopyAddon(repo, 'fake-mut', 'fake-stack');

    const res = runCheck(repo.dir, homeEnv(homeDir));
    assert.equal(res.status, 3);
    assert.equal(res.stderr, '');
    assert.deepEqual(outLines(res.stdout), [
      "warning: mutation: add-on 'fake-mut' is not installed",
      "mutation: skipped - add-on 'fake-mut' is not installed",
    ]);
  } finally {
    repo.cleanup();
    rmSync(homeDir, { recursive: true, force: true });
  }
});

test('[R126-05] add-on lacking Mutation stack line or scripts/mutation-gate.mjs does not resolve', () => {
  for (const variant of ['no-stack-line', 'no-gate-script']) {
    const repo = tempRepo();
    try {
      repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
      repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');
      installCopyAddon(repo, 'fake-mut', 'fake-stack', {
        includeStackLine: variant !== 'no-stack-line',
        includeGate: variant !== 'no-gate-script',
      });

      const res = runCheck(repo.dir, copyEnv());
      assert.equal(res.status, 3);
      assert.equal(res.stderr, '');
      assert.deepEqual(outLines(res.stdout), [
        "warning: mutation: add-on 'fake-mut' is not installed",
        "mutation: skipped - add-on 'fake-mut' is not installed",
      ]);
    } finally {
      repo.cleanup();
    }
  }
});
