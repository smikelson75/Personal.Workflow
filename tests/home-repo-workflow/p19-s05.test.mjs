// P19 S05: `fix` and `format` change only the covered files (R192).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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

const BROKEN = 'export const = ;\n';
const SPACED = 'export const a   =   1\n';
const FORMATTED = 'export const a = 1;\n';
const VAR_X = 'var x = 1\nexport { x }\n';

const bytes = (repo, rel) => readFileSync(join(repo.dir, rel));
const assertBytes = (repo, rel, text) => assert.deepStrictEqual(bytes(repo, rel), Buffer.from(text), `bytes of ${rel}`);

// The exit code and the one JSON line; a missing line fails here as an assertion.
function result(res, status) {
  assert.ok(res.json, `expected one JSON line on stdout, got ${JSON.stringify(res.stdout)}; stderr: ${res.stderr}`);
  assert.equal(res.status, status, res.stdout);
  return res.json;
}

function assertEmptyLists(json) {
  assert.deepStrictEqual(json.files, []);
  assert.deepStrictEqual(json.errors, []);
  assert.deepStrictEqual(json.unformatted, []);
  assert.deepStrictEqual(json.exceptions, []);
}

const places = (json) => json.errors.map((e) => [e.file, e.line, e.rule]);

test('[R192-24] format formats the other files and leaves a file that cannot be parsed byte-identical', () => {
  const repo = setUpRepo({ files: { 'src/broken.mjs': BROKEN, 'src/a.mjs': SPACED } });
  try {
    const json = result(lint(repo, ['format', '--', 'src/broken.mjs', 'src/a.mjs']), 2);
    assertBytes(repo, 'src/a.mjs', FORMATTED);
    assertBytes(repo, 'src/broken.mjs', BROKEN);
    assert.equal(json.cause, null);
    assert.deepStrictEqual(json.files, ['src/broken.mjs', 'src/a.mjs']);
    assert.deepStrictEqual(places(json), [['src/broken.mjs', 1, 'parse-error']]);
    assert.deepStrictEqual(json.unformatted, []);
  } finally {
    dropRepo(repo);
  }
});

test('[R192-25] fix applies the lint fixes and the format to the given file only', () => {
  const repo = setUpRepo({ files: { 'src/x.mjs': VAR_X, 'src/other.mjs': SPACED } });
  try {
    const json = result(lint(repo, ['fix', '--', 'src/x.mjs']), 0);
    assertBytes(repo, 'src/x.mjs', 'const x = 1;\nexport { x };\n');
    assertBytes(repo, 'src/other.mjs', SPACED);
    const status = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(status.status, 0, status.stderr);
    assert.equal(status.stdout, ' M src/x.mjs\n');
    assert.equal(json.cause, null);
    assert.deepStrictEqual(json.files, ['src/x.mjs']);
    assert.deepStrictEqual(json.errors, []);
    assert.deepStrictEqual(json.unformatted, []);
  } finally {
    dropRepo(repo);
  }
});

test('[R192-26] format changes the format only and still reports the lint error', () => {
  const repo = setUpRepo({ files: { 'src/x.mjs': VAR_X } });
  try {
    const json = result(lint(repo, ['format', '--', 'src/x.mjs']), 2);
    assertBytes(repo, 'src/x.mjs', 'var x = 1;\nexport { x };\n');
    assert.equal(json.cause, null);
    assert.deepStrictEqual(json.files, ['src/x.mjs']);
    assert.deepStrictEqual(places(json), [['src/x.mjs', 1, 'no-var']]);
    assert.deepStrictEqual(json.unformatted, []);
  } finally {
    dropRepo(repo);
  }
});

// The Project Repo is made inside `base`, so `../other` is a folder that belongs to this test alone.
function setUpRepoIn(base, options) {
  const names = ['TMPDIR', 'TEMP', 'TMP'];
  const saved = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = base;
  try {
    return setUpRepo(options);
  } finally {
    names.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  }
}

test('[R192-27] fix of a path outside the repository is unusable and leaves that file unchanged', () => {
  const base = mkdtempSync(join(tmpdir(), 'acme-outside-'));
  let repo;
  try {
    const outside = 'var d=1\nexport { d }\n';
    mkdirSync(join(base, 'other'));
    writeFileSync(join(base, 'other', 'a.mjs'), outside);
    repo = setUpRepoIn(base);
    const json = result(lint(repo, ['fix', '--', '../other/a.mjs']), 1);
    assert.equal(json.cause, 'path is outside the repository: ../other/a.mjs');
    assertEmptyLists(json);
    assert.deepStrictEqual(readFileSync(join(base, 'other', 'a.mjs')), Buffer.from(outside));
  } finally {
    if (repo) dropRepo(repo);
    rmSync(base, { recursive: true, force: true });
  }
});

test('[R192-28] fix changes no file when ESLint does not finish on one of them', () => {
  const extra = `  {
    files: ['src/z.mjs'],
    plugins: { acme: { rules: { boom: { create() { return { Program() { throw new Error('boom'); } }; } } } } },
    rules: { 'acme/boom': 'error' },
  },
`;
  const repo = setUpRepo({ files: { 'src/a.mjs': SPACED, 'src/z.mjs': SPACED }, extra });
  try {
    const json = result(lint(repo, ['fix', '--', 'src/a.mjs', 'src/z.mjs']), 1);
    assert.ok(json.cause?.startsWith('eslint did not finish: '), `cause: ${json.cause}`);
    assertEmptyLists(json);
    assertBytes(repo, 'src/a.mjs', SPACED);
    assertBytes(repo, 'src/z.mjs', SPACED);
  } finally {
    dropRepo(repo);
  }
});

test('[R192-29] a failed write restores every file, and fix does not format a file that Prettier ignores', () => {
  const locked = setUpRepo({ files: { 'src/a.mjs': SPACED, 'src/z.mjs': SPACED } });
  const target = join(locked.dir, 'src/z.mjs');
  try {
    chmodSync(target, 0o444);
    const json = result(lint(locked, ['format', '--', 'src/a.mjs', 'src/z.mjs']), 1);
    assert.ok(json.cause?.startsWith('prettier did not finish: '), `cause: ${json.cause}`);
    assertEmptyLists(json);
    assertBytes(locked, 'src/a.mjs', SPACED);
    assertBytes(locked, 'src/z.mjs', SPACED);
  } finally {
    chmodSync(target, 0o666);
    dropRepo(locked);
  }

  const ignoring = setUpRepo({ files: { '.prettierignore': 'vend/\n', 'vend/d.mjs': 'var d=1\nexport { d }\n' } });
  try {
    const json = result(lint(ignoring, ['fix', '--', 'vend/d.mjs']), 0);
    assertBytes(ignoring, 'vend/d.mjs', 'const d=1\nexport { d }\n');
    assert.equal(json.cause, null);
    assert.deepStrictEqual(json.files, ['vend/d.mjs']);
    assert.deepStrictEqual(json.errors, []);
    assert.deepStrictEqual(json.unformatted, []);
  } finally {
    dropRepo(ignoring);
  }
});

// ESLint parses src/x.mjs, but this override makes Prettier read it as JSON, which fails.
const JSON_PARSER = '{"overrides":[{"files":"src/x.mjs","options":{"parser":"json"}}]}';
const PRETTIER_UNPARSABLE = 'var x = 1;\nexport { x };\n';

test('[R192-33] fix leaves a file that Prettier cannot parse byte-identical and formats the other file', () => {
  const files = { '.prettierrc.json': JSON_PARSER, 'src/x.mjs': PRETTIER_UNPARSABLE, 'src/a.mjs': SPACED };
  const repo = setUpRepo({ files });
  try {
    const json = result(lint(repo, ['fix', '--', 'src/x.mjs', 'src/a.mjs']), 2);
    assertBytes(repo, 'src/x.mjs', PRETTIER_UNPARSABLE);
    assertBytes(repo, 'src/a.mjs', FORMATTED);
    assert.equal(json.cause, null);
    assert.deepStrictEqual(json.files, ['src/x.mjs', 'src/a.mjs']);
    const parseErrors = json.errors.filter((e) => e.rule === 'parse-error').map((e) => e.file);
    assert.deepStrictEqual(parseErrors, ['src/x.mjs']);
    assert.deepStrictEqual(json.unformatted, []);
  } finally {
    dropRepo(repo);
  }
});

// One byte for each character, so that bytes that are not valid UTF-8 can be written down.
const rawBytes = (text) => Buffer.from(text, 'latin1');

test('[R192-37] format keeps every byte that is not valid UTF-8 and changes the format only', () => {
  const source = rawBytes('// caf\xE9\nexport const a="\xE9\xFF";\n');
  const repo = setUpRepo({ files: { 'src/n.mjs': source } });
  try {
    const json = result(lint(repo, ['format', '--', 'src/n.mjs']), 0);
    assertBytes(repo, 'src/n.mjs', rawBytes('// caf\xE9\nexport const a = "\xE9\xFF";\n'));
    assert.equal(json.cause, null);
  } finally {
    dropRepo(repo);
  }
});

test('[R192-38] fix keeps the byte order mark and every byte that is not valid UTF-8', () => {
  const source = rawBytes('\xEF\xBB\xBF// \xC3\xA9 ok \xE9\nvar a=1;\nexport { a };\n');
  const repo = setUpRepo({ files: { 'src/m.mjs': source } });
  try {
    const json = result(lint(repo, ['fix', '--', 'src/m.mjs']), 0);
    assertBytes(repo, 'src/m.mjs', rawBytes('\xEF\xBB\xBF// \xC3\xA9 ok \xE9\nconst a = 1;\nexport { a };\n'));
    assert.equal(json.cause, null);
  } finally {
    dropRepo(repo);
  }
});

// A sequence that is cut off counts as one column, as `check` counts it, so each written line is 80 columns wide.
const CUT_C = `export const v = ["${'a'.repeat(54)}\xE2\x82", 1];\n`;
const CUT_D = `v = ["${'a'.repeat(61)}\xF0\x9F\x98", 1];\nexport { v };\n`;
const CUT_E = `export const v = [/* ${'a'.repeat(46)}\xE2\x82 */ "b", 1];\n`;
const CUT_G = `${'a'.repeat(54)}\xF0\x9F`;

// Exit 0 with nothing left to report, and the written file holds exactly `expected`.
function assertCleanRun({ command, rel, source, expected }) {
  const repo = setUpRepo({ files: { [rel]: rawBytes(source) } });
  try {
    const json = result(lint(repo, [command, '--', rel]), 0);
    assertBytes(repo, rel, rawBytes(expected));
    assert.equal(json.cause, null);
    assert.deepStrictEqual(json.files, [rel]);
    assert.deepStrictEqual(json.errors, []);
    assert.deepStrictEqual(json.unformatted, []);
  } finally {
    dropRepo(repo);
  }
}

test('[R192-39] format leaves a full-width line with a cut-off sequence in a string byte-identical', () => {
  assertCleanRun({ command: 'format', rel: 'src/c.mjs', source: CUT_C, expected: CUT_C });
});

test('[R192-40] fix keeps a line that is full width with a cut-off sequence on one line', () => {
  assertCleanRun({ command: 'fix', rel: 'src/d.mjs', source: `var ${CUT_D}`, expected: `const ${CUT_D}` });
});

test('[R192-41] format leaves a full-width line with a cut-off sequence in a comment byte-identical', () => {
  assertCleanRun({ command: 'format', rel: 'src/e.mjs', source: CUT_E, expected: CUT_E });
});

test('[R192-42] format joins a broken array that fits the width with a cut-off sequence', () => {
  const source = `export const v = [\n  "${CUT_G}",\n  1,\n];\n`;
  assertCleanRun({ command: 'format', rel: 'src/g.mjs', source, expected: `export const v = ["${CUT_G}", 1];\n` });
});
