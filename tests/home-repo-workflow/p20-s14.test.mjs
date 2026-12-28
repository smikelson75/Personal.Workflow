import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const SETUP = join(repoRoot, 'language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs');

const BASELINE = `import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['dist/', 'coverage/', 'reports/', '.stryker-tmp/', '.github/skills/', '.agents/', '.worktrees/', '.claude/']),
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    plugins: { sonarjs },
    languageOptions: { globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'no-shadow': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      'sonarjs/cognitive-complexity': ['error', 15],
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicated-branches': 'error',
      'sonarjs/no-all-duplicated-branches': 'error',
      'sonarjs/no-collapsible-if': 'error',
      'sonarjs/no-nested-conditional': 'error',
      'sonarjs/no-redundant-boolean': 'error',
    },
  },
  {
    files: ['**/tests/**/*.{js,mjs,cjs}', '**/*.test.{js,mjs,cjs}'],
    rules: {
      'max-depth': 'off',
      'max-params': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-identical-functions': 'off',
    },
  },
  prettier,
]);
`;

// The baseline with one rule of the Developer's own.
const ownConfig = (rule) =>
  BASELINE.replace("      'no-var': 'error',\n", `      'no-var': 'error',\n      '${rule}': 'error',\n`);

// An own text of each settings file, and another own text of it.
const OWN = {
  'eslint.config.mjs': ownConfig('no-console'),
  '.prettierrc.json': '{ "singleQuote": true, "printWidth": 100 }\n',
};
const OTHER = {
  'eslint.config.mjs': ownConfig('no-eval'),
  '.prettierrc.json': '{ "singleQuote": true, "printWidth": 80 }\n',
};
// The text that a merge commit holds and that no branch holds.
const RESOLVED = {
  'eslint.config.mjs': ownConfig('no-alert'),
  '.prettierrc.json': '{ "singleQuote": true, "printWidth": 90 }\n',
};

const PACKAGES = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};

const NPM_ERROR = 'npm error code E404';

// Logs each call. `install <name>@<version>...` records and links the packages; `install` without a name links
// every package of devDependencies and changes no tracked file.
const FAKE_NPM = `import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'calls.log'), JSON.stringify(args) + '\\n');
if (process.env.FAKE_NPM_FAIL) {
  process.stderr.write('npm warn using --force\\n${NPM_ERROR}\\nnpm error 404 Not Found\\n');
  process.exit(1);
}
if (args[0] !== 'install') process.exit(1);
const specs = args.slice(1).filter((arg) => !arg.startsWith('-'));
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
if (specs.length > 0) {
  manifest.devDependencies = { ...manifest.devDependencies };
  for (const spec of specs) {
    const at = spec.lastIndexOf('@');
    manifest.devDependencies[spec.slice(0, at)] = spec.slice(at + 1);
  }
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{ "lockfileVersion": 3 }\\n');
}
for (const name of Object.keys(manifest.devDependencies ?? {})) {
  const link = join('node_modules', name);
  if (existsSync(link)) continue;
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(join(${JSON.stringify(join(repoRoot, 'node_modules'))}, name), link, 'junction');
}
`;

function fakeNpm() {
  const dir = mkdtempSync(join(tmpdir(), 'fakenpm-'));
  writeFileSync(join(dir, 'fake-npm.mjs'), FAKE_NPM);
  writeFileSync(join(dir, 'npm.cmd'), '@node "%~dp0fake-npm.mjs" %*\r\n');
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/fake-npm.mjs" "$@"\n');
  chmodSync(join(dir, 'npm'), 0o755);
  return dir;
}

function linkPackages(dir) {
  for (const name of Object.keys(PACKAGES)) {
    const link = join(dir, 'node_modules', name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(join(repoRoot, 'node_modules', name), link, 'junction');
  }
}

// Removes every junction below node_modules, so a recursive delete can never reach the linked packages.
function unlinkPackages(dir) {
  for (const rel of ['node_modules', 'node_modules/@eslint']) {
    const folder = join(dir, rel);
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder)) {
      const entry = join(folder, name);
      if (lstatSync(entry).isSymbolicLink()) unlinkSync(entry);
    }
  }
}

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout.trim();
}

// The files of a committed `node-esm` repository without lint files.
const unsetFiles = () => ({
  'AGENTS.md': 'Stack: node-esm\n',
  '.gitignore': '/node_modules/\n',
  'package.json': `${JSON.stringify({ name: 'acme-app', private: true }, null, 2)}\n`,
});

// The files of a committed repository in the state that setup leaves.
const setUpFiles = () => ({
  'AGENTS.md': 'Stack: node-esm\n',
  'package.json': `${JSON.stringify({ name: 'acme', private: true, devDependencies: PACKAGES }, null, 2)}\n`,
  'package-lock.json': '{ "lockfileVersion": 3 }\n',
  '.gitignore': '/node_modules/\n',
  '.gitattributes': '* text=auto eol=lf\n',
  '.editorconfig': 'root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\ninsert_final_newline = true\n',
  '.prettierignore':
    'dist/\ncoverage/\nreports/\n.stryker-tmp/\n.github/skills/\n.agents/\n.worktrees/\n.claude/\n' +
    'package-lock.json\n',
  '.prettierrc.json': '{ "singleQuote": true, "printWidth": 120 }\n',
  'eslint.config.mjs': BASELINE,
  'lint.workflow.json': '{"addon": "eslint-node-esm"}\n',
  'src/old.mjs': 'export const   old="1"\n',
});

// Runs `body` with a committed repository that has its own Git identity and a fake npm, and removes both.
// A file whose text is `null` is left out. `install` false gives a repository without node_modules/.
function withRepo({ files, install = true }, body) {
  const repo = tempRepo();
  const npm = fakeNpm();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    git(repo, 'config', 'core.hooksPath', '.git/hooks');
    for (const [rel, text] of Object.entries(files)) if (text !== null) repo.write(rel, text);
    if (install) linkPackages(repo.dir);
    repo.commit('init');
    body(repo, npm);
  } finally {
    unlinkPackages(repo.dir);
    repo.cleanup();
    rmSync(npm, { recursive: true, force: true });
  }
}

// Runs lint-setup.mjs with the fake npm first on the one path variable.
function setup(repo, npm, args = [], extraEnv = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
  env.PATH = `${npm}${delimiter}${process.env.PATH ?? process.env.Path}`;
  const res = spawnSync(process.execPath, [SETUP, ...args], {
    cwd: repo.dir,
    env: { ...env, ...extraEnv },
    encoding: 'utf8',
  });
  const lines = (text) => text.split(/\r?\n/).filter((line) => line !== '');
  return { ...res, out: lines(res.stdout), all: [...lines(res.stdout), ...lines(res.stderr)] };
}

function exits(run, status) {
  assert.equal(run.status, status, `stdout: ${run.stdout}\nstderr: ${run.stderr}`);
}

const text = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');
const commits = (repo) => Number(git(repo, 'rev-list', '--count', 'HEAD'));

// The run stops with only the line of an uncommitted change, makes no commit, and leaves the file byte-identical.
function stopsAsUncommitted(repo, npm, file, args) {
  const bytes = readFileSync(join(repo.dir, file));
  const head = git(repo, 'rev-parse', 'HEAD');

  const run = setup(repo, npm, args);

  assert.deepEqual(
    run.all,
    [`${file} has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`],
    run.stderr,
  );
  exits(run, 1);
  assert.equal(git(repo, 'rev-parse', 'HEAD'), head);
  assert.deepEqual(readFileSync(join(repo.dir, file)), bytes);
}

// Repair gives the deleted file the expected content and adds `added` commits.
function restores(repo, npm, file, expected, added) {
  const count = commits(repo);

  const run = setup(repo, npm);

  exits(run, 0);
  assert.equal(text(repo, file), expected, run.stdout);
  assert.equal(commits(repo), count + added, run.stdout);
}

// Deletes the file on disk; with `committedDeletion`, a later commit holds the deletion.
function remove(repo, file, committedDeletion) {
  unlinkSync(join(repo.dir, file));
  if (committedDeletion) repo.commit(`delete ${file}`);
}

// Commits the text of the file with a committer date that is later than every other commit of the repository. With
// equal dates, Git can list the first commit before this one.
function commitLater(repo, file, content) {
  repo.write(file, content);
  git(repo, 'add', '--', file);
  const env = { ...process.env, GIT_COMMITTER_DATE: '2090-01-01T00:00:00Z' };
  const res = spawnSync('git', ['commit', '-q', '-m', 'other text'], { cwd: repo.dir, env, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
}

// Two branches commit different texts of the file, and the merge commit holds a third one.
function mergeWithThirdText(repo, file) {
  git(repo, 'checkout', '-q', '-b', 'side');
  repo.write(file, OTHER[file]);
  repo.commit('text of the side branch');
  git(repo, 'checkout', '-q', 'main');
  repo.write(file, OWN[file]);
  repo.commit('text of main');
  git(repo, 'merge', '-q', '--no-ff', '--no-commit', '-s', 'ours', 'side');
  repo.write(file, RESOLVED[file]);
  git(repo, 'add', '--', file);
  git(repo, 'commit', '-q', '-m', 'merge with a third text');
  assert.equal(git(repo, 'rev-list', '--parents', '-1', 'HEAD').split(' ').length, 3);
}

// Signs one new commit that holds the own text of the file, with a new SSH key that only this repository names.
function commitSigned(repo, keys, file) {
  const key = join(keys, 'id_ed25519');
  const made = spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key], { encoding: 'utf8' });
  assert.equal(made.status, 0, `ssh-keygen: ${made.error ?? made.stderr}`);
  git(repo, 'config', 'gpg.format', 'ssh');
  git(repo, 'config', 'gpg.ssh.program', 'ssh-keygen');
  git(repo, 'config', 'user.signingkey', key);
  repo.write(file, OWN[file]);
  git(repo, 'add', '--', file);
  git(repo, 'commit', '-S', '-m', 'own settings');
  assert.match(git(repo, 'cat-file', 'commit', 'HEAD'), /^gpgsig /m);
}

// Repair of a file that a signed commit holds, with `log.showSignature=true`.
function restoresSigned(file, committedDeletion) {
  const keys = mkdtempSync(join(tmpdir(), 'p20-key-'));
  try {
    withRepo({ files: setUpFiles() }, (repo, npm) => {
      commitSigned(repo, keys, file);
      remove(repo, file, committedDeletion);
      git(repo, 'config', 'log.showSignature', 'true');
      restores(repo, npm, file, OWN[file], committedDeletion ? 1 : 0);
    });
  } finally {
    rmSync(keys, { recursive: true, force: true });
  }
}

test('[R192-93] an untracked .prettierignore stops setup when Git hides untracked files', () => {
  withRepo({ files: unsetFiles(), install: false }, (repo, npm) => {
    git(repo, 'config', 'status.showUntrackedFiles', 'no');
    repo.write('.prettierignore', 'docs/\n');
    stopsAsUncommitted(repo, npm, '.prettierignore');
  });
});

test('[R192-94] an untracked eslint.config.mjs stops --replace when Git hides untracked files', () => {
  withRepo({ files: unsetFiles(), install: false }, (repo, npm) => {
    git(repo, 'config', 'status.showUntrackedFiles', 'no');
    repo.write('eslint.config.mjs', OWN['eslint.config.mjs']);
    stopsAsUncommitted(repo, npm, 'eslint.config.mjs', ['--replace', 'eslint.config.mjs']);
  });
});

test('[R192-95] an untracked broken .prettierrc.json stops repair when Git hides untracked files', () => {
  withRepo({ files: { ...setUpFiles(), '.prettierrc.json': null } }, (repo, npm) => {
    git(repo, 'config', 'status.showUntrackedFiles', 'no');
    repo.write('.prettierrc.json', '{ "semi": \n');
    stopsAsUncommitted(repo, npm, '.prettierrc.json', ['--replace', '.prettierrc.json']);
  });
});

test('[R192-96] a settings file of a signed commit, deleted on disk, comes back with log.showSignature', () => {
  for (const file of Object.keys(OWN)) restoresSigned(file, false);
});

test('[R192-97] a settings file of a signed commit, deleted by a commit, comes back with log.showSignature', () => {
  for (const file of Object.keys(OWN)) restoresSigned(file, true);
});

test('[R192-98] a settings file that only the root commit holds comes back with log.showRoot=false', () => {
  for (const file of Object.keys(OWN)) {
    for (const committedDeletion of [false, true]) {
      withRepo({ files: { ...setUpFiles(), [file]: OWN[file] } }, (repo, npm) => {
        remove(repo, file, committedDeletion);
        git(repo, 'config', 'log.showRoot', 'false');
        restores(repo, npm, file, OWN[file], committedDeletion ? 1 : 0);
      });
    }
  }
});

test('[R192-99] repair takes the content of HEAD, not of a discarded side branch, with log.follow', () => {
  for (const file of Object.keys(OWN)) {
    withRepo({ files: { ...setUpFiles(), [file]: OWN[file] } }, (repo, npm) => {
      git(repo, 'checkout', '-q', '-b', 'side');
      commitLater(repo, file, OTHER[file]);
      git(repo, 'checkout', '-q', 'main');
      git(repo, 'merge', '-q', '--no-ff', '-s', 'ours', '-m', 'discard the side branch', 'side');
      assert.equal(text(repo, file), OWN[file]);
      remove(repo, file, false);
      git(repo, 'config', 'log.follow', 'true');
      restores(repo, npm, file, OWN[file], 0);
    });
  }
});

test('[R192-100] a settings file whose last text only a merge commit holds comes back with that text', () => {
  for (const file of Object.keys(OWN)) {
    for (const committedDeletion of [false, true]) {
      withRepo({ files: setUpFiles() }, (repo, npm) => {
        mergeWithThirdText(repo, file);
        remove(repo, file, committedDeletion);
        restores(repo, npm, file, RESOLVED[file], committedDeletion ? 1 : 0);
      });
    }
  }
});
