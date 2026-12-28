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
const CONFIG = 'eslint.config.mjs';
const WORKFLOW = 'lint.workflow.json';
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

const EXTRA_RULE = BASELINE.replace("      'no-var': 'error',\n", (line) => `${line}      'no-console': 'error',\n`);

const PACKAGES = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};

// Stands for npm: it records the named packages and links them from this repository.
// espree is linked with eslint because npm hoists that dependency of ESLint into node_modules/.
const FAKE_NPM = `import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SOURCE = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const named = args.slice(1).filter((arg) => !arg.startsWith('-'));
if (named.length > 0) {
  manifest.devDependencies ??= {};
  for (const spec of named) {
    const at = spec.lastIndexOf('@');
    manifest.devDependencies[spec.slice(0, at)] = spec.slice(at + 1);
  }
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{\\n  "lockfileVersion": 3\\n}\\n');
}

const link = (name) => {
  const target = join('node_modules', name);
  if (existsSync(target)) return;
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(join(SOURCE, name), target, 'junction');
};
for (const name of Object.keys(manifest.devDependencies ?? {})) {
  link(name);
  if (name === 'eslint') link('espree');
}
`;

// A shell script in `dir`, and the Git setting value that runs it.
function script(dir, name, body) {
  const path = join(dir, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return `"${path.replace(/\\/g, '/')}"`;
}

function fakeNpm(dir) {
  writeFileSync(join(dir, 'fake-npm.mjs'), FAKE_NPM);
  writeFileSync(join(dir, 'npm.cmd'), '@node "%~dp0fake-npm.mjs" %*\r\n');
  script(dir, 'npm', 'exec node "$(dirname "$0")/fake-npm.mjs" "$@"');
}

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout.trim();
}

function linkPackages(dir) {
  for (const name of Object.keys(PACKAGES)) {
    const link = join(dir, 'node_modules', name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(join(repoRoot, 'node_modules', name), link, 'junction');
  }
}

// Removes every link below node_modules/ first, so a cleanup can never reach the linked packages.
function unlinkPackages(folder) {
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
    else if (name.startsWith('@')) unlinkPackages(path);
  }
}

// Runs `body` with a committed node-esm repository that also holds `files`, and a folder outside it for the tools
// and attribute files. `setup` runs the setup script there with a fake npm first on PATH.
function withRepo({ files = {}, install = false }, body) {
  const repo = tempRepo();
  const tools = mkdtempSync(join(tmpdir(), 'acme-tools-'));
  try {
    fakeNpm(tools);
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    const all = {
      'AGENTS.md': '# Acme\n\nStack: node-esm\n',
      'package.json': '{\n  "name": "acme",\n  "private": true\n}\n',
      '.gitignore': '/node_modules/\n',
      ...files,
    };
    for (const [rel, content] of Object.entries(all)) repo.write(rel, content);
    if (install) linkPackages(repo.dir);
    repo.commit('init');

    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !['PATH', 'GIT_EXTERNAL_DIFF'].includes(key.toUpperCase())),
    );
    env.PATH = `${tools}${delimiter}${process.env.PATH ?? process.env.Path}`;
    const setup = (extraEnv = {}) =>
      spawnSync(process.execPath, [SETUP], { cwd: repo.dir, env: { ...env, ...extraEnv }, encoding: 'utf8' });
    body({ repo, tools, setup });
  } finally {
    unlinkPackages(join(repo.dir, 'node_modules'));
    repo.cleanup();
    rmSync(tools, { recursive: true, force: true });
  }
}

// The bytes of every file of the repository outside .git/ and node_modules/.
function snapshot(folder, prefix = '') {
  const found = {};
  for (const entry of readdirSync(join(folder, prefix), { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const rel = `${prefix}${entry.name}`;
    if (entry.isDirectory()) Object.assign(found, snapshot(folder, `${rel}/`));
    else found[rel] = readFileSync(join(folder, rel)).toString('base64');
  }
  return found;
}

const commitCount = (repo) => Number(git(repo, 'rev-list', '--count', 'HEAD'));
const status = (repo) => git(repo, 'status', '--porcelain');
const shown = (run) => `stdout: ${run.stdout}\nstderr: ${run.stderr}`;

// The run stopped with exit 3, shows the removed rule, and changed nothing.
function showsRemovedRule({ repo, setup }, label, extraEnv) {
  const before = { files: snapshot(repo.dir), commits: commitCount(repo), status: status(repo) };
  const run = setup(extraEnv);
  assert.equal(run.status, 3, `${label}\n${shown(run)}`);
  assert.ok(
    run.stdout.split(/\r?\n/).some((line) => line.startsWith('-') && line.includes('no-console')),
    `${label}\n${shown(run)}`,
  );
  assert.deepEqual({ files: snapshot(repo.dir), commits: commitCount(repo), status: status(repo) }, before, label);
}

// Git takes the exit code of an external diff tool that exits 0 as "no difference".
function trustExternalDiff(repo, tools) {
  git(repo, 'config', 'diff.external', script(tools, 'acme-diff', 'exit 0'));
  git(repo, 'config', 'diff.trustExitCode', 'true');
}

// The run exits 0 with exactly one new commit and a clean work tree.
function commitsOnce({ repo, setup }) {
  const before = commitCount(repo);
  const run = setup();
  assert.equal(run.status, 0, shown(run));
  assert.equal(commitCount(repo), before + 1, shown(run));
  assert.equal(status(repo), '', shown(run));
}

test('[R192-83] the config question shows the removed rule whatever external diff tool is set', () => {
  const cases = [
    { label: 'diff.external exits 0', exit: 0, inEnv: false },
    { label: 'GIT_EXTERNAL_DIFF exits 0', exit: 0, inEnv: true },
    { label: 'diff.external exits 3', exit: 3, inEnv: false },
  ];
  for (const { label, exit, inEnv } of cases) {
    withRepo({ files: { [CONFIG]: EXTRA_RULE } }, (context) => {
      const tool = script(context.tools, 'acme-diff', `exit ${exit}`);
      if (!inEnv) git(context.repo, 'config', 'diff.external', tool);
      showsRemovedRule(context, label, inEnv ? { GIT_EXTERNAL_DIFF: tool } : {});
    });
  }
});

test('[R192-84] the config question shows the removed rule whatever diff attribute *.mjs has', () => {
  const cases = [
    { label: 'diff driver with a command', attribute: 'diff=acme', key: 'diff.acme.command', body: 'exit 0' },
    { label: 'diff driver with a textconv', attribute: 'diff=acme', key: 'diff.acme.textconv', body: 'echo acme' },
    { label: '-diff', attribute: '-diff' },
  ];
  for (const { label, attribute, key, body } of cases) {
    withRepo({ files: { [CONFIG]: EXTRA_RULE } }, (context) => {
      const attributes = join(context.tools, 'attributes');
      writeFileSync(attributes, `*.mjs ${attribute}\n`);
      git(context.repo, 'config', 'core.attributesFile', attributes.replace(/\\/g, '/'));
      if (key) git(context.repo, 'config', key, script(context.tools, 'acme-driver', body));
      showsRemovedRule(context, label);
    });
  }
});

test('[R192-85] setup commits when diff.trustExitCode trusts an external diff tool', () => {
  withRepo({}, (context) => {
    trustExternalDiff(context.repo, context.tools);
    commitsOnce(context);
  });
});

test('[R192-86] repair commits when diff.trustExitCode trusts an external diff tool', () => {
  const files = {
    'package.json': `${JSON.stringify({ name: 'acme', private: true, devDependencies: PACKAGES }, null, 2)}\n`,
    'package-lock.json': '{ "lockfileVersion": 3 }\n',
    '.gitattributes': '* text=auto eol=lf\n',
    '.editorconfig': 'root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\ninsert_final_newline = true\n',
    '.prettierignore':
      'dist/\ncoverage/\nreports/\n.stryker-tmp/\n.github/skills/\n.agents/\n.worktrees/\n.claude/\n' +
      'package-lock.json\n',
    '.prettierrc.json': '{ "singleQuote": true, "printWidth": 120 }\n',
    [CONFIG]: BASELINE,
    [WORKFLOW]: '{"addon": "eslint-node-esm", "warn": true}\n',
  };
  withRepo({ files, install: true }, (context) => {
    trustExternalDiff(context.repo, context.tools);
    commitsOnce(context);
  });
});
