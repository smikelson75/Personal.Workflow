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
// npm puts espree, a dependency of ESLint, beside it.
for (const name of [...Object.keys(manifest.devDependencies ?? {}), 'espree']) {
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
  return res.stdout.trimEnd();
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

const head = (repo) => git(repo, 'rev-parse', 'HEAD');
const status = (repo) => git(repo, 'status', '--porcelain');
const heldByHead = (repo) => git(repo, 'show', '--name-only', '--format=', 'HEAD').split('\n');
const has = (repo, rel) => existsSync(join(repo.dir, rel));

const CONFIG = 'eslint.config.mjs';
const IGNORE = '.prettierignore';
const SETTINGS = '.prettierrc.json';
const IGNORE_LINES = [
  'dist/',
  'coverage/',
  'reports/',
  '.stryker-tmp/',
  '.github/skills/',
  '.agents/',
  '.worktrees/',
  '.claude/',
  'package-lock.json',
];
const BASELINE_IGNORE = `${IGNORE_LINES.join('\n')}\n`;
const WITHOUT_COVERAGE = BASELINE_IGNORE.replace('coverage/\n', '');
const uncommittedLine = (file) => `${file} has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`;

// The Git status without node_modules/, which may differ after a stop.
const statusOfFiles = (repo) =>
  status(repo)
    .split('\n')
    .filter((line) => line !== '?? node_modules/');

// The run stops with only the line that names `file`; that file, HEAD, and the Git status are as before.
function stopsNaming(repo, npm, file, args) {
  const state = () => ({ bytes: text(repo, file), head: head(repo), status: statusOfFiles(repo) });
  const before = state();

  const run = setup(repo, npm, args);

  assert.deepEqual(run.all, [uncommittedLine(file)]);
  exits(run, 1);
  assert.deepEqual(state(), before);
}

// The run finishes with exactly 1 new commit.
function finishes(repo, npm, args) {
  const count = commits(repo);

  const run = setup(repo, npm, args);

  exits(run, 0);
  assert.equal(commits(repo), count + 1, run.stdout);
  return run;
}

test('[R192-101] a .prettierignore with an uncommitted line, staged or not, stops setup', () => {
  for (const staged of [false, true]) {
    withRepo({ files: { ...unsetFiles(), [IGNORE]: WITHOUT_COVERAGE }, install: false }, (repo, npm) => {
      repo.write(IGNORE, `${WITHOUT_COVERAGE}docs/\n`);
      if (staged) git(repo, 'add', '--', IGNORE);
      stopsNaming(repo, npm, IGNORE);
      assert.equal(text(repo, IGNORE), `${WITHOUT_COVERAGE}docs/\n`);
      assert.equal(has(repo, 'lint.workflow.json'), false);
    });
  }
});

test('[R192-102] an untracked .prettierignore that lacks baseline lines stops setup and stays untracked', () => {
  withRepo({ files: unsetFiles(), install: false }, (repo, npm) => {
    repo.write(IGNORE, 'docs/\n');
    stopsNaming(repo, npm, IGNORE);
    assert.equal(status(repo), `?? ${IGNORE}`);
  });
});

test('[R192-103] uncommitted files that need no change stay out of the setup commit', () => {
  const editorConfig = 'root = true\n\n[*]\nindent_size = 4\n';
  withRepo({ files: { ...unsetFiles(), '.editorconfig': 'root = true\n' }, install: false }, (repo, npm) => {
    repo.write('.editorconfig', editorConfig);
    repo.write(IGNORE, BASELINE_IGNORE);
    const before = status(repo);
    assert.equal(before, ` M .editorconfig\n?? ${IGNORE}`);

    finishes(repo, npm);

    const held = heldByHead(repo);
    assert.ok(held.includes('lint.workflow.json'));
    assert.ok(!held.includes('.editorconfig') && !held.includes(IGNORE), held.join(', '));
    assert.equal(text(repo, '.editorconfig'), editorConfig);
    assert.equal(text(repo, IGNORE), BASELINE_IGNORE);
    assert.equal(status(repo), before);
  });
});

test('[R192-104] the question about eslint.config.mjs comes before the stop for an uncommitted file', () => {
  withRepo({ files: { ...unsetFiles(), [CONFIG]: BASELINE }, install: false }, (repo, npm) => {
    repo.write(CONFIG, ownConfig('no-console'));
    repo.write(IGNORE, 'docs/\n');

    const run = setup(repo, npm);

    exits(run, 3);
    assert.ok(run.out[0].startsWith('eslint.config.mjs differs from the baseline'), run.stdout);
    assert.ok(!`${run.stdout}${run.stderr}`.includes(IGNORE), run.stdout);
  });
});

test('[R192-105] an uncommitted eslint.config.mjs stops --replace and stays as it is with --keep', () => {
  const files = { ...unsetFiles(), [CONFIG]: BASELINE };
  const own = ownConfig('no-console');
  withRepo({ files, install: false }, (repo, npm) => {
    repo.write(CONFIG, own);
    stopsNaming(repo, npm, CONFIG, ['--replace', CONFIG]);
    assert.equal(text(repo, CONFIG), own);
  });
  withRepo({ files, install: false }, (repo, npm) => {
    repo.write(CONFIG, own);

    finishes(repo, npm, ['--keep', CONFIG]);

    assert.ok(!heldByHead(repo).includes(CONFIG));
    assert.equal(text(repo, CONFIG), own);
    assert.equal(status(repo), ` M ${CONFIG}`);
  });
});

test('[R192-106] with more than one uncommitted file, the stop names the first in the order of R192', () => {
  const committed = { '.gitignore': 'tmp/\n', '.gitattributes': '*.dat binary\n', [IGNORE]: WITHOUT_COVERAGE };
  for (const first of ['.gitignore', 'package.json']) {
    withRepo({ files: { ...unsetFiles(), ...committed }, install: false }, (repo, npm) => {
      repo.write('.gitignore', 'tmp/\nlogs/\n');
      repo.write('.gitattributes', '*.dat binary\n*.png binary\n');
      repo.write(IGNORE, `${WITHOUT_COVERAGE}docs/\n`);
      if (first === 'package.json') {
        const manifest = { ...JSON.parse(text(repo, 'package.json')), description: 'draft' };
        repo.write('package.json', `${JSON.stringify(manifest, null, 2)}\n`);
      }
      stopsNaming(repo, npm, first);
    });
  }
});

test('[R192-107] an uncommitted lint.workflow.json of another add-on is replaced, shown, and committed', () => {
  const old = '{"addon": "acme-lint", "warn": true}';
  for (const committed of [null, '{"addon": "acme-lint"}\n']) {
    const files = { ...unsetFiles(), 'lint.workflow.json': committed };
    withRepo({ files, install: false }, (repo, npm) => {
      repo.write('lint.workflow.json', `${old}\n`);

      const run = finishes(repo, npm);

      assert.ok(run.out.includes(old), run.stdout);
      assert.equal(git(repo, 'show', 'HEAD:lint.workflow.json'), '{"addon": "eslint-node-esm"}');
      assert.equal(status(repo), '');
    });
  }
});

test('[R192-108] a .prettierignore that Git ignores gets the baseline lines and stays out of the commit', () => {
  const files = { ...unsetFiles(), '.gitignore': `/node_modules/\n/${IGNORE}\n` };
  withRepo({ files, install: false }, (repo, npm) => {
    repo.write(IGNORE, 'docs/\n');

    finishes(repo, npm);

    assert.equal(text(repo, IGNORE), `docs/\n${BASELINE_IGNORE}`);
    assert.ok(!heldByHead(repo).includes(IGNORE));
  });
});

test('[R192-109] a .prettierignore whose deletion is not committed comes back from the baseline', () => {
  for (const staged of [false, true]) {
    withRepo({ files: { ...unsetFiles(), [IGNORE]: 'docs/\n' }, install: false }, (repo, npm) => {
      if (staged) git(repo, 'rm', '-q', '--', IGNORE);
      else unlinkSync(join(repo.dir, IGNORE));

      finishes(repo, npm);

      assert.equal(text(repo, IGNORE), BASELINE_IGNORE);
      assert.ok(heldByHead(repo).includes(IGNORE));
      assert.equal(status(repo), '');
    });
  }
});

test('[R192-110] repair stops for an uncommitted settings file only when it must change it', () => {
  withRepo({ files: setUpFiles() }, (repo, npm) => {
    repo.write(SETTINGS, '{ "semi": \n');
    stopsNaming(repo, npm, SETTINGS, ['--replace', SETTINGS]);
  });
  const files = { ...setUpFiles(), 'lint.workflow.json': '{"addon": "eslint-node-esm", "warn": true}\n' };
  withRepo({ files }, (repo, npm) => {
    const edited = '{ "singleQuote": true, "printWidth": 90 }\n';
    repo.write(SETTINGS, edited);

    finishes(repo, npm);

    assert.deepEqual(heldByHead(repo), ['lint.workflow.json']);
    assert.equal(text(repo, SETTINGS), edited);
    assert.equal(status(repo), ` M ${SETTINGS}`);
  });
});
