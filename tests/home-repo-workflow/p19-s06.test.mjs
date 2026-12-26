import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const LINT = 'language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs';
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
  // EXTRA
  prettier,
]);
`;

// A committed repository with the baseline settings and a link to this repository's packages.
// `extra` is config text placed before the last entry of eslint.config.mjs.
function setUpRepo({ files = {}, extra = '', link = true } = {}) {
  const repo = tempRepo();
  repo.write('package.json', '{ "name": "acme", "private": true }\n');
  repo.write('.gitignore', '/node_modules\n');
  repo.write('eslint.config.mjs', BASELINE.replace('  // EXTRA\n', () => extra));
  repo.write('.prettierrc.json', '{}\n');
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  if (link) symlinkSync(join(repoRoot, 'node_modules'), join(repo.dir, 'node_modules'), 'junction');
  repo.commit('init');
  return repo;
}

// Removes the link itself first, so the cleanup can never reach the linked packages.
function dropRepo(repo) {
  const link = join(repo.dir, 'node_modules');
  if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link);
  repo.cleanup();
}

// Runs the lint script; `json` is its one standard output line, or null when that is not one JSON line.
function lint(repo, args) {
  const res = repo.run(LINT, args);
  const out = res.stdout.split(/\r?\n/).filter((l) => l !== '');
  let json = null;
  try {
    json = out.length === 1 ? JSON.parse(out[0]) : null;
  } catch {
    json = null;
  }
  return { ...res, json };
}

const onDisk = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');
const entries = (json) => json?.errors.map((e) => [e.file, e.line, e.rule]);

test('[R192-30] check --at lints the content of the commit under the settings on disk', () => {
  const disk = 'export const a = 1;\n';
  const repo = setUpRepo({ files: { 'src/a.mjs': 'export var a = 1;\n' } });
  try {
    repo.write('src/a.mjs', disk);
    const args = ['check', '--at', 'HEAD', '--', 'src/a.mjs'];

    const before = lint(repo, args);
    assert.equal(before.status, 2, before.stdout + before.stderr);
    assert.deepEqual(before.json?.files, ['src/a.mjs']);
    assert.deepEqual(entries(before.json), [['src/a.mjs', 1, 'no-var']]);
    assert.equal(before.json.cause, null);

    repo.write('eslint.config.mjs', BASELINE.replace('  // EXTRA\n', () => "  { rules: { 'no-var': 'off' } },\n"));
    const after = lint(repo, args);
    assert.equal(after.status, 0, after.stdout + after.stderr);
    assert.deepEqual(after.json?.files, ['src/a.mjs']);
    assert.deepEqual(after.json.errors, []);

    assert.equal(onDisk(repo, 'src/a.mjs'), disk);
  } finally {
    dropRepo(repo);
  }
});

test('[R192-31] check --at covers only the paths that have content at the commit', () => {
  const repo = setUpRepo({ files: { 'src/old.mjs': 'export const old = 1;\n' } });
  try {
    rmSync(join(repo.dir, 'src/old.mjs'));
    repo.write('src/new.mjs', 'export const fresh = 1;\n');

    const res = lint(repo, ['check', '--at', 'HEAD', '--', 'src/new.mjs', 'src/old.mjs']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(res.json?.files, ['src/old.mjs']);
    assert.deepEqual(res.json.errors, []);
    assert.deepEqual(res.json.unformatted, []);
    assert.equal(res.json.cause, null);

    assert.equal(existsSync(join(repo.dir, 'src/old.mjs')), false);
  } finally {
    dropRepo(repo);
  }
});

test('[R192-32] check --at with an unknown ref is an unusable run', () => {
  const text = 'export const a = 1;\n';
  const repo = setUpRepo({ files: { 'src/a.mjs': text } });
  try {
    const res = lint(repo, ['check', '--at', 'no-such-ref', '--', 'src/a.mjs']);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.deepEqual(res.json, {
      files: [],
      errors: [],
      unformatted: [],
      exceptions: [],
      settings: [],
      cause: 'unknown ref: no-such-ref',
    });
    assert.equal(onDisk(repo, 'src/a.mjs'), text);
  } finally {
    dropRepo(repo);
  }
});
