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

const SCRIPTS = 'language-addons/node-esm/eslint-node-esm/scripts';
const SETUP = join(repoRoot, SCRIPTS, 'lint-setup.mjs');
const LINT = `${SCRIPTS}/lint-check.mjs`;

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
const OWN_CONFIG = BASELINE.replace(
  "      'no-var': 'error',\n",
  "      'no-var': 'error',\n      'no-console': 'error',\n",
);

const PACKAGES = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};

const ADDON_ONLY = { addon: 'eslint-node-esm' };
const LINT_CONFIG = '{"addon": "eslint-node-esm"}\n';
const SUBJECT = 'fix(lint): repair eslint-node-esm setup';
const NO_COMMIT = 'No commit: no tracked file changed';
const REPLACE_OR_STOP = 'Choices: replace it with the baseline | stop';
const STACK_LINE = 'Stack: does not list node-esm - add it to AGENTS.md, then rerun /eslint-node-esm';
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

// A committed repository in the state that setup leaves, with one fault at most that the caller gives in `files`.
// `null` as a text leaves that file out. `install` false gives a repository without node_modules/.
function withRepo({ files = {}, install = true }, body) {
  const repo = tempRepo();
  const npm = fakeNpm();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    const all = {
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
      'lint.workflow.json': LINT_CONFIG,
      'src/old.mjs': 'export const   old="1"\n',
      ...files,
    };
    for (const [rel, text] of Object.entries(all)) if (text !== null) repo.write(rel, text);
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

function npmCalls(npm) {
  const log = join(npm, 'calls.log');
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

const text = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');
const commits = (repo) => Number(git(repo, 'rev-list', '--count', 'HEAD'));
const status = (repo) => git(repo, 'status', '--porcelain');
const committedFiles = (repo) => git(repo, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort();

// Every file outside .git/ and node_modules/ with its bytes, the commit, the status, and whether packages are there.
function snapshot(repo) {
  const found = {};
  for (const entry of readdirSync(repo.dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const rel = path.slice(repo.dir.length + 1).replace(/\\/g, '/');
    if (!rel.startsWith('.git/') && !rel.startsWith('node_modules/')) found[rel] = readFileSync(path, 'base64');
  }
  return { files: found, head: git(repo, 'rev-parse', 'HEAD'), status: status(repo) };
}

// Exit 0 with the repaired path and one new repair commit that holds only that path.
function repairedInCommit(repo, run, path, before) {
  exits(run, 0);
  assert.ok(run.out.includes(`Repaired: ${path}`), run.stdout);
  assert.equal(commits(repo), before + 1);
  assert.equal(git(repo, 'log', '-1', '--format=%s'), SUBJECT);
  assert.ok(run.out.includes(`Committed ${git(repo, 'rev-parse', '--short', 'HEAD')}: ${SUBJECT}`), run.stdout);
  assert.deepEqual(committedFiles(repo), [path]);
  assert.equal(status(repo), '');
}

// The same program text, whatever its quotes, line breaks, and trailing commas.
const content = (source) =>
  source
    .replace(/"/g, "'")
    .replace(/\s+/g, '')
    .replace(/,(?=[\]})])/g, '');

test('[R192-73] a wrong key or argument in lint.workflow.json is rewritten in one repair commit', () => {
  for (const wrong of [
    '{"addon": "eslint-node-esm", "warn": true}\n',
    '{"addon": "eslint-node-esm", "args": ["--quiet"]}\n',
  ]) {
    withRepo({ files: { 'lint.workflow.json': wrong } }, (repo, npm) => {
      const before = snapshot(repo);
      const count = commits(repo);
      const run = setup(repo, npm);
      repairedInCommit(repo, run, 'lint.workflow.json', count);
      assert.deepEqual(JSON.parse(text(repo, 'lint.workflow.json')), ADDON_ONLY);
      const after = snapshot(repo);
      delete before.files['lint.workflow.json'];
      delete after.files['lint.workflow.json'];
      assert.deepEqual(after.files, before.files, wrong);
      assert.deepEqual(npmCalls(npm), []);
    });
  }
});

test('[R192-74] a fresh clone without node_modules gets one plain npm install and no commit', () => {
  withRepo({ install: false }, (repo, npm) => {
    const before = snapshot(repo);
    const run = setup(repo, npm);
    exits(run, 0);
    assert.deepEqual(run.out, ['Repaired: node_modules', NO_COMMIT]);
    assert.deepEqual(npmCalls(npm), [['install', '--no-audit', '--no-fund']]);
    assert.deepEqual(snapshot(repo), before);
    const check = repo.run(LINT, ['check', '--']);
    assert.equal(check.status, 0, `${check.stdout}${check.stderr}`);
  });
});

test('[R192-75] a deleted eslint.config.mjs comes back with its last committed content', () => {
  for (const committedDeletion of [true, false]) {
    withRepo({}, (repo, npm) => {
      repo.write('eslint.config.mjs', OWN_CONFIG);
      repo.commit('own rule');
      unlinkSync(join(repo.dir, 'eslint.config.mjs'));
      if (committedDeletion) repo.commit('delete the config');
      const count = commits(repo);
      const run = setup(repo, npm);
      if (committedDeletion) {
        repairedInCommit(repo, run, 'eslint.config.mjs', count);
      } else {
        exits(run, 0);
        assert.deepEqual(run.out, ['Repaired: eslint.config.mjs', NO_COMMIT]);
        assert.equal(commits(repo), count);
        assert.equal(status(repo), '');
      }
      assert.equal(text(repo, 'eslint.config.mjs'), OWN_CONFIG);
      assert.deepEqual(npmCalls(npm), []);
    });
  }
});

test('[R192-76] a missing .prettierrc.json that was never committed is written as {} and committed', () => {
  withRepo({ files: { '.prettierrc.json': null } }, (repo, npm) => {
    const count = commits(repo);
    const run = setup(repo, npm);
    repairedInCommit(repo, run, '.prettierrc.json', count);
    assert.equal(text(repo, '.prettierrc.json').trim(), '{}');
  });
});

test('[R192-77] a settings file that cannot be loaded is replaced only with --replace', () => {
  const cases = [
    {
      file: 'eslint.config.mjs',
      broken: 'export default [\n',
      replaced: (source) => assert.equal(content(source), content(BASELINE)),
    },
    {
      file: '.prettierrc.json',
      broken: '{ "semi": \n',
      replaced: (source) => assert.equal(source.trim(), '{}'),
    },
  ];
  for (const { file, broken, replaced } of cases) {
    withRepo({ files: { [file]: broken } }, (repo, npm) => {
      const before = snapshot(repo);
      const count = commits(repo);
      const asked = setup(repo, npm);
      exits(asked, 3);
      assert.ok(asked.stdout.startsWith(`${file} cannot be loaded - `), asked.stdout);
      assert.equal(asked.out.at(-1), REPLACE_OR_STOP);
      assert.deepEqual(snapshot(repo), before);

      const run = setup(repo, npm, ['--replace', file]);
      repairedInCommit(repo, run, file, count);
      replaced(text(repo, file));
    });
  }
});

test('[R192-78] a usable lint setup with an own rule is left as it is', () => {
  withRepo({ files: { 'eslint.config.mjs': OWN_CONFIG } }, (repo, npm) => {
    const before = snapshot(repo);
    const run = setup(repo, npm);
    exits(run, 0);
    assert.deepEqual(run.all, ['The lint setup is usable; nothing changed.']);
    assert.deepEqual(npmCalls(npm), []);
    assert.deepEqual(snapshot(repo), before);
  });
});

test('[R192-79] repair stops with one line on a failed npm or a missing stack and changes nothing', () => {
  const wrong = '{"addon": "eslint-node-esm", "warn": true}\n';
  withRepo({ files: { 'lint.workflow.json': wrong }, install: false }, (repo, npm) => {
    const before = snapshot(repo);
    const run = setup(repo, npm, [], { FAKE_NPM_FAIL: '1' });
    exits(run, 1);
    assert.deepEqual(run.all, [NPM_ERROR]);
    assert.ok(npmCalls(npm).length > 0, 'npm was not started');
    assert.equal(text(repo, 'lint.workflow.json'), wrong);
    assert.deepEqual(snapshot(repo), before);
  });
  withRepo({ files: { 'AGENTS.md': 'Stack: csharp\n' } }, (repo, npm) => {
    const before = snapshot(repo);
    const run = setup(repo, npm);
    exits(run, 1);
    assert.deepEqual(run.all, [STACK_LINE]);
    assert.deepEqual(npmCalls(npm), []);
    assert.deepEqual(snapshot(repo), before);
  });
});
