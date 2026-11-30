import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const CLI = resolve(import.meta.dirname, '..', '..', '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const HAND_REVIEWS = 'docs/research/incubate-session-review.md';
const HOME_LAYOUT = 'skill-review failed: home-layout-required: start the Harness with the Launch Script';
const NOW = '2026-11-29T12:00:00Z';

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `fixture: git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function repo(dir, files) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'user.email', 'fixture@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'config', 'core.hooksPath', '.git/hooks');
  for (const [rel, text] of Object.entries(files)) write(join(dir, rel), text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'chore: fixture');
  return dir;
}

// <pw>, <home>, and empty log homes in one temporary folder. `omit` leaves one <pw> file out.
function sandbox(t, { omit = null, homeFiles = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'p11-s01-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pwFiles = {
    'README.md': '# Personal.Workflow\n',
    'scripts/update-home.mjs': 'process.exit(0);\n',
    'language-addons/node/harness/SKILL.md': '---\nname: harness\ndescription: Node harness.\n---\n\n# Harness\n',
    [HAND_REVIEWS]: '# Incubate session review\n\n## S1 - First session\n\nThe assistant repeated one question.\n',
  };
  if (omit) delete pwFiles[omit];
  const pw = repo(join(root, 'Personal.Workflow'), pwFiles);
  const home = repo(join(root, 'home'), {
    '.claude/skills/incubate/SKILL.md': '---\nname: incubate\ndescription: Incubate an idea.\n---\n\n# Incubate\n',
    ...homeFiles,
  });
  const copilotHome = join(root, 'copilot');
  const claudeHome = join(root, 'claude');
  mkdirSync(copilotHome);
  mkdirSync(claudeHome);
  return { root, pw, home, copilotHome, claudeHome, out: join(root, 'setup') };
}

// `withHome: false` leaves WORKFLOW_HOME unset in the child.
function setupInput(box, { withHome = true } = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  if (withHome) env.WORKFLOW_HOME = box.home;
  env.TZ = 'UTC';
  env.SKILL_REVIEW_NOW = NOW;
  env.SKILL_REVIEW_COPILOT_HOME = box.copilotHome;
  env.SKILL_REVIEW_CLAUDE_HOME = box.claudeHome;
  const res = spawnSync(process.execPath, [CLI, 'setup-input', '--out', box.out], { cwd: box.pw, env, encoding: 'utf8' });
  const lines = res.stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l !== '');
  return { code: res.status, lines, stdout: res.stdout, stderr: res.stderr };
}

// Every folder and file under `root` (git internals left out) with file contents, plus both repos' HEAD.
function snapshot(box) {
  const entries = {};
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const path = join(dir, e.name);
      const key = relative(box.root, path).replaceAll('\\', '/');
      if (e.isDirectory()) {
        entries[`${key}/`] = null;
        walk(path);
      } else entries[key] = readFileSync(path, 'base64');
    }
  };
  walk(box.root);
  return { entries, pwHead: git(box.pw, 'rev-parse', 'HEAD'), homeHead: git(box.home, 'rev-parse', 'HEAD') };
}

// One failure line, exit 1, <dir> not made, and nothing else changed.
function assertRefused(box, before, res, line) {
  assert.deepEqual(res.lines, [line], res.stderr);
  assert.equal(res.code, 1, res.stdout);
  assert.equal(existsSync(box.out), false, `${box.out} exists after a failed setup-input`);
  assert.deepEqual(snapshot(box), before);
}

test('[R78-01] setup-input makes the setup folder and names the one file to read', (t) => {
  const box = sandbox(t);
  const pwBefore = git(box.pw, 'status', '--porcelain');

  const res = setupInput(box);

  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assert.ok(res.lines.includes(`skill-review: setup folder: ${box.out}`), res.stdout);
  assert.ok(res.lines.includes(`skill-review: read: ${HAND_REVIEWS}`), res.stdout);
  const meta = JSON.parse(readFileSync(join(box.out, 'meta.json'), 'utf8'));
  assert.equal(meta.kind, 'setup');
  assert.equal(git(box.pw, 'status', '--porcelain'), pwBefore);
  assert.equal(git(box.home, 'status', '--porcelain'), '');
});

test('[R78-02] setup-input outside Personal.Workflow stops with not-personal-workflow', (t) => {
  const box = sandbox(t, { omit: 'scripts/update-home.mjs' });
  const before = snapshot(box);

  const res = setupInput(box);

  assertRefused(box, before, res, 'skill-review failed: not-personal-workflow: run setup in Personal.Workflow');
});

test('[R78-03] setup-input without the hand-review file stops with hand-reviews-missing', (t) => {
  const box = sandbox(t, { omit: HAND_REVIEWS });
  const before = snapshot(box);

  const res = setupInput(box);

  assertRefused(box, before, res, `skill-review failed: hand-reviews-missing: ${HAND_REVIEWS}`);
});

test('[R78-04] setup-input after a completed setup says it is already done and changes no file', (t) => {
  const record = {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 13,
    nextCause: 1,
    setup: { at: '2026-11-28T10:00:00.000Z', file: HAND_REVIEWS },
  };
  const box = sandbox(t, {
    homeFiles: { 'skill-review/review-record.json': `${JSON.stringify(record, null, 2)}\n` },
  });
  const before = snapshot(box);

  const res = setupInput(box);

  assert.deepEqual(res.lines, ['skill-review: setup already done'], res.stderr);
  assert.equal(res.code, 0, res.stdout);
  assert.equal(existsSync(box.out), false, `${box.out} exists after setup was already done`);
  assert.deepEqual(snapshot(box), before);
});

test('[R67-15] setup-input without WORKFLOW_HOME stops with home-layout-required', (t) => {
  const box = sandbox(t);
  const before = snapshot(box);

  const res = setupInput(box, { withHome: false });

  assertRefused(box, before, res, HOME_LAYOUT);
});

test('[R78-05] setup-input keeps a folder it did not make and stops with out-not-empty', (t) => {
  const box = sandbox(t);
  write(join(box.out, 'keep.txt'), 'keep me\n');
  const before = snapshot(box);

  const res = setupInput(box);

  assert.deepEqual(res.lines, [`skill-review failed: out-not-empty: ${box.out}`], res.stderr);
  assert.equal(res.code, 1, res.stdout);
  assert.deepEqual(readdirSync(box.out), ['keep.txt']);
  assert.equal(readFileSync(join(box.out, 'keep.txt'), 'utf8'), 'keep me\n');
  assert.deepEqual(snapshot(box), before);
});
