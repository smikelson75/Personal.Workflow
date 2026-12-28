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

// Every commit of a fixture gets a committer date that is one second later than the one before it.
let seconds = 0;
const dated = () => ({
  ...process.env,
  GIT_COMMITTER_DATE: new Date(Date.UTC(2030, 0, 1, 0, 0, seconds++)).toISOString(),
});

// Runs a Git command that writes a commit, with the next committer date.
function datedGit(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, env: dated(), encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stdout}${res.stderr}`);
}

function commitAll(repo, message) {
  git(repo, 'add', '-A');
  datedGit(repo, 'commit', '-q', '-m', message);
}

function commitText(repo, file, content) {
  repo.write(file, content);
  commitAll(repo, `text of ${file}`);
}

function commitDeletion(repo, file) {
  git(repo, 'rm', '-q', '--', file);
  datedGit(repo, 'commit', '-q', '-m', `delete ${file}`);
}

// Merges the branch without a commit, removes the file, and commits the merge. A merge with a modify/delete conflict
// exits 1, so the started merge is checked instead of the exit code.
function mergeAndRemove(repo, branch, file) {
  spawnSync('git', ['merge', '-q', '--no-ff', '--no-commit', branch], { cwd: repo.dir, encoding: 'utf8' });
  git(repo, 'rev-parse', '--verify', 'MERGE_HEAD');
  git(repo, 'rm', '-q', '-f', '--', file);
  datedGit(repo, 'commit', '-q', '-m', `merge ${branch}`);
}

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

// Runs `body` with a committed repository that holds no file of the name `file`, and removes it. The repository has
// its own Git identity, linked packages, and a fake npm.
function withRepo(file, body) {
  const repo = tempRepo();
  const npm = fakeNpm();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    git(repo, 'config', 'core.hooksPath', '.git/hooks');
    for (const [rel, content] of Object.entries(setUpFiles())) if (rel !== file) repo.write(rel, content);
    linkPackages(repo.dir);
    commitAll(repo, 'init');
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

// For each settings file: `history` deletes the file in commits, and repair then gives it the expected text in exactly
// one new commit.
function repairAfter(history, expected) {
  for (const file of Object.keys(OWN)) {
    withRepo(file, (repo, npm) => {
      history(repo, file);
      assert.equal(existsSync(join(repo.dir, file)), false, `the fixture still holds ${file}`);
      assert.equal(git(repo, 'status', '--porcelain'), '');
      const count = commits(repo);

      const run = setup(repo, npm);

      exits(run, 0);
      assert.equal(text(repo, file), expected[file], run.stdout);
      assert.equal(commits(repo), count + 1, run.stdout);
    });
  }
}

test('[R192-111] repair takes the text of main when a merge joins it with a later deletion on a side branch', () => {
  repairAfter((repo, file) => {
    commitText(repo, file, OWN[file]);
    git(repo, 'checkout', '-q', '-b', 'side');
    git(repo, 'checkout', '-q', 'main');
    commitText(repo, file, OTHER[file]);
    git(repo, 'checkout', '-q', 'side');
    commitText(repo, 'notes.txt', 'unrelated\n');
    commitDeletion(repo, file);
    git(repo, 'checkout', '-q', 'main');
    mergeAndRemove(repo, 'side', file);
  }, OTHER);
});

test('[R192-112] repair takes the text of a side branch that was merged into a deletion on main', () => {
  repairAfter((repo, file) => {
    commitText(repo, file, OWN[file]);
    git(repo, 'checkout', '-q', '-b', 'side');
    commitText(repo, file, OTHER[file]);
    git(repo, 'checkout', '-q', 'main');
    commitDeletion(repo, file);
    mergeAndRemove(repo, 'side', file);
  }, OTHER);
});

test('[R192-113] repair restores a file that a merge of an older branch removed', () => {
  repairAfter((repo, file) => {
    git(repo, 'checkout', '-q', '-b', 'old');
    commitText(repo, 'notes.txt', 'unrelated\n');
    git(repo, 'checkout', '-q', 'main');
    commitText(repo, file, OWN[file]);
    mergeAndRemove(repo, 'old', file);
  }, OWN);
});

test('[R192-114] repair restores a file of a side branch that the merge itself removed', () => {
  repairAfter((repo, file) => {
    git(repo, 'checkout', '-q', '-b', 'side');
    commitText(repo, file, OWN[file]);
    git(repo, 'checkout', '-q', 'main');
    commitText(repo, 'notes.txt', 'unrelated\n');
    mergeAndRemove(repo, 'side', file);
  }, OWN);
});

test('[R192-115] repair restores a file that only a merged side branch committed and deleted', () => {
  repairAfter((repo, file) => {
    git(repo, 'checkout', '-q', '-b', 'side');
    commitText(repo, file, OWN[file]);
    commitDeletion(repo, file);
    git(repo, 'checkout', '-q', 'main');
    datedGit(repo, 'merge', '-q', '--no-ff', '-m', 'merge side', 'side');
  }, OWN);
});
