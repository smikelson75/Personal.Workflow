import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const SETUP = join(repoRoot, 'language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const SUBJECT = 'chore(lint): set up eslint-node-esm';
// The files that a run may touch.
const TOUCHED = [
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
  '.gitignore',
  '.gitattributes',
  '.editorconfig',
  '.prettierignore',
  '.prettierrc.json',
  'eslint.config.mjs',
  'lint.workflow.json',
];
const PACKAGE_JSON = `${JSON.stringify({ name: 'acme-app', private: true }, null, 2)}\n`;

// A stand-in for npm. FAKE_NPM=fail: changes package.json, writes a lock file, and fails.
// FAKE_NPM=dependencies: installs, and also changes `dependencies`.
const FAKE_NPM = `import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGES = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);
appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'calls.log'), JSON.stringify(args) + '\\n');

const manifest = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
const specs = args.slice(1).filter((arg) => !arg.startsWith('-'));
for (const spec of specs) {
  const at = spec.lastIndexOf('@');
  manifest.devDependencies = { ...manifest.devDependencies, [spec.slice(0, at)]: spec.slice(at + 1) };
}
if (process.env.FAKE_NPM === 'dependencies') {
  manifest.dependencies = { ...manifest.dependencies, 'acme-runtime': '2.0.0' };
}
if (specs.length > 0) {
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{\\n  "lockfileVersion": 3\\n}\\n');
}
if (process.env.FAKE_NPM === 'fail') {
  process.stderr.write('npm warn acme-noise\\nnpm error code E404\\nnpm error 404 Not Found\\n');
  process.exit(1);
}
mkdirSync(join('node_modules', '@eslint'), { recursive: true });
for (const name of Object.keys(manifest.devDependencies ?? {})) {
  const link = join('node_modules', name);
  if (!existsSync(link)) symlinkSync(join(PACKAGES, name), link, 'junction');
}
`;

function fakeNpm() {
  const dir = mkdtempSync(join(tmpdir(), 'p20-npm-'));
  writeFileSync(join(dir, 'fake-npm.mjs'), FAKE_NPM);
  writeFileSync(join(dir, 'npm.cmd'), '@node "%~dp0fake-npm.mjs" %*\r\n');
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/fake-npm.mjs" "$@"\n');
  chmodSync(join(dir, 'npm'), 0o755);
  return dir;
}

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout.trimEnd();
}

// Removes every link itself, without entering it, so the cleanup can never reach the linked packages.
function unlinkLinks(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) unlinkSync(path);
    else if (entry.isDirectory()) unlinkLinks(path);
  }
}

// Runs `body` with a repository that has its own Git identity and a fake npm, and removes both.
function withRepo(body) {
  const repo = tempRepo();
  const npm = fakeNpm();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    git(repo, 'config', 'core.hooksPath', '.git/hooks');
    body(repo, npm);
  } finally {
    unlinkLinks(join(repo.dir, 'node_modules'));
    repo.cleanup();
    rmSync(npm, { recursive: true, force: true });
  }
}

// A committed `node-esm` repository without lint files.
function committed(repo, files = {}) {
  const all = {
    [AGENT_INSTRUCTIONS]: 'Stack: node-esm\n',
    '.gitignore': '/node_modules/\n',
    'package.json': PACKAGE_JSON,
    ...files,
  };
  for (const [rel, text] of Object.entries(all)) repo.write(rel, text);
  repo.commit('init');
}

// Runs setup; `lines` holds the non-empty lines of standard output and then of standard error.
function setup(repo, npm, mode = '') {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'));
  env.PATH = `${npm}${delimiter}${process.env.PATH}`;
  env.FAKE_NPM = mode;
  const res = spawnSync(process.execPath, [SETUP], { cwd: repo.dir, env, encoding: 'utf8' });
  const lines = `${res.stdout}\n${res.stderr}`.split(/\r?\n/).filter((line) => line !== '');
  const report = `status ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`;
  return { status: res.status, lines, report };
}

const npmCalls = (npm) =>
  existsSync(join(npm, 'calls.log')) ? readFileSync(join(npm, 'calls.log'), 'utf8').trim().split('\n') : [];

const commitCount = (repo) => git(repo, 'rev-list', '--count', 'HEAD');

// The bytes, or the absence, of every file that a run may touch, with the Git state.
function snapshot(repo) {
  const bytes = TOUCHED.map((rel) => {
    const path = join(repo.dir, rel);
    return [rel, existsSync(path) ? readFileSync(path).toString('base64') : null];
  });
  return {
    files: Object.fromEntries(bytes),
    status: git(repo, 'status', '--porcelain'),
    index: git(repo, 'ls-files', '--stage'),
    commits: commitCount(repo),
  };
}

// The run stopped with exactly this one line.
function stopped(run, line) {
  assert.deepEqual(run.lines, [line], run.report);
  assert.equal(run.status, 1, run.report);
}

test('[R192-61] a failed install stops with npm first error line and restores every file', () => {
  withRepo((repo, npm) => {
    committed(repo);
    const before = snapshot(repo);

    const run = setup(repo, npm, 'fail');

    stopped(run, 'npm error code E404');
    assert.equal(npmCalls(npm).length, 1, run.report);
    assert.deepEqual(snapshot(repo), before);
  });
});

test('[R192-62] a .prettierrc.json that is not valid JSON stops with the cause of the closing check', () => {
  withRepo((repo, npm) => {
    committed(repo, { '.prettierrc.json': '{ "semi": }\n' });
    const before = snapshot(repo);

    const run = setup(repo, npm);

    assert.equal(run.lines.length, 1, run.report);
    assert.ok(run.lines[0].startsWith('.prettierrc.json cannot be loaded - '), run.report);
    assert.equal(run.status, 1, run.report);
    assert.deepEqual(snapshot(repo), before);
  });
});

test('[R192-63] a failing pre-commit hook stops with its line and keeps only the other file staged', () => {
  withRepo((repo, npm) => {
    committed(repo);
    const hook = join(repo.dir, '.git', 'hooks', 'pre-commit');
    repo.write('.git/hooks/pre-commit', "#!/bin/sh\necho 'no commits today' >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    repo.write('notes.txt', 'keep me staged\n');
    git(repo, 'add', 'notes.txt');
    const before = snapshot(repo);

    const run = setup(repo, npm);

    stopped(run, 'no commits today');
    assert.deepEqual(snapshot(repo), before);
    assert.equal(git(repo, 'diff', '--cached', '--name-only'), 'notes.txt');
  });
});

test('[R192-64] an uncommitted change in package.json stops the setup and stays', () => {
  withRepo((repo, npm) => {
    committed(repo);
    repo.write('package.json', `${JSON.stringify({ name: 'acme-app', private: true, description: 'draft' })}\n`);
    const before = snapshot(repo);

    const run = setup(repo, npm);

    stopped(run, 'package.json has uncommitted changes - commit or undo them, then rerun /eslint-node-esm');
    assert.deepEqual(snapshot(repo), before);
  });
});

test('[R192-65] unrelated staged, changed, and untracked files stay out of the setup commit', () => {
  withRepo((repo, npm) => {
    committed(repo, { 'changed.txt': 'old\n' });
    repo.write('staged.txt', 'staged\n');
    git(repo, 'add', 'staged.txt');
    repo.write('changed.txt', 'new\n');
    repo.write('untracked.txt', 'untracked\n');
    const status = git(repo, 'status', '--porcelain');
    const commits = Number(commitCount(repo));

    const run = setup(repo, npm);

    assert.equal(run.status, 0, run.report);
    assert.equal(Number(commitCount(repo)), commits + 1, run.report);
    assert.equal(git(repo, 'log', '-1', '--format=%s'), SUBJECT);
    const held = git(repo, 'show', '--name-only', '--format=', 'HEAD').split('\n');
    const unrelated = ['staged.txt', 'changed.txt', 'untracked.txt'];
    assert.deepEqual(
      held.filter((file) => unrelated.includes(file)),
      [],
    );
    assert.equal(git(repo, 'status', '--porcelain'), status);
  });
});

test('[R192-66] a change of npm to dependencies stops the setup and restores every file', () => {
  withRepo((repo, npm) => {
    const manifest = { name: 'acme-app', private: true, dependencies: { 'acme-runtime': '1.0.0' } };
    committed(repo, { 'package.json': `${JSON.stringify(manifest, null, 2)}\n` });
    const before = snapshot(repo);

    const run = setup(repo, npm, 'dependencies');

    stopped(
      run,
      'package.json: npm changed dependencies - move the lint packages to devDependencies by hand, ' +
        'then rerun /eslint-node-esm',
    );
    assert.equal(npmCalls(npm).length, 1, run.report);
    assert.deepEqual(snapshot(repo), before);
  });
});

test('[R192-67] a repository with no commit gets one commit and AGENTS.md stays untracked', () => {
  withRepo((repo, npm) => {
    repo.write(AGENT_INSTRUCTIONS, 'Stack: node-esm\n');

    const run = setup(repo, npm);

    assert.equal(run.status, 0, run.report);
    assert.equal(commitCount(repo), '1');
    assert.equal(git(repo, 'status', '--porcelain'), `?? ${AGENT_INSTRUCTIONS}`);
  });
});
