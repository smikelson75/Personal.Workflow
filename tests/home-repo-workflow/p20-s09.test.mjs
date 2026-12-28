import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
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

const PACKAGES = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};

// A stand-in for npm: it records the named packages and links every package of devDependencies.
const FAKE_NPM = `import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
const manifest = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
const specs = args.slice(1).filter((arg) => !arg.startsWith('-'));
for (const spec of specs) {
  const at = spec.lastIndexOf('@');
  manifest.devDependencies = { ...manifest.devDependencies, [spec.slice(0, at)]: spec.slice(at + 1) };
}
if (specs.length > 0) {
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
function withoutLintFiles(repo) {
  repo.write('AGENTS.md', 'Stack: node-esm\n');
  repo.write('.gitignore', '/node_modules/\n');
  repo.write('package.json', `${JSON.stringify({ name: 'acme-app', private: true }, null, 2)}\n`);
  repo.commit('init');
}

// A committed repository in the state that setup leaves, except for one wrong key in lint.workflow.json.
function wrongWorkflowKey(repo) {
  const files = {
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
    'lint.workflow.json': '{"addon": "eslint-node-esm", "warn": true}\n',
  };
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  linkPackages(repo.dir);
  repo.commit('init');
}

// A hook that passes after it prints 2 MB to standard error.
function loudHook(repo, name) {
  repo.write(`.git/hooks/${name}`, "#!/bin/sh\nhead -c 2000000 /dev/zero | tr '\\0' 'x' >&2\nexit 0\n");
  chmodSync(join(repo.dir, '.git', 'hooks', name), 0o755);
}

// Runs lint-setup.mjs with the fake npm first on the one path variable. The output limit is far above what the
// hook prints, so a script that passes the hook output on is not stopped by the test.
function setup(repo, npm) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
  env.PATH = `${npm}${delimiter}${process.env.PATH ?? process.env.Path}`;
  return spawnSync(process.execPath, [SETUP], { cwd: repo.dir, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// For each hook, a new repository from `fixture`: exit 0, exactly 1 new commit, and a clean work tree.
function passesWithLoudHooks(fixture) {
  for (const hook of ['pre-commit', 'post-commit']) {
    withRepo((repo, npm) => {
      fixture(repo);
      loudHook(repo, hook);
      const commits = Number(git(repo, 'rev-list', '--count', 'HEAD'));

      const run = setup(repo, npm);

      const report = `${hook}: status ${run.status}\nstdout: ${run.stdout.slice(0, 500)}\nstderr: ${run.stderr.slice(0, 500)}`;
      assert.equal(run.status, 0, report);
      assert.equal(Number(git(repo, 'rev-list', '--count', 'HEAD')), commits + 1, report);
      assert.equal(git(repo, 'status', '--porcelain'), '', report);
    });
  }
}

test('[R192-91] a passing commit hook that prints 2 MB does not stop the setup', () => {
  passesWithLoudHooks(withoutLintFiles);
});

test('[R192-92] a passing commit hook that prints 2 MB does not stop the repair', () => {
  passesWithLoudHooks(wrongWorkflowKey);
});
