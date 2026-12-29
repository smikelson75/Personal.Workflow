import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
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
import { read, repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const ADDON = 'language-addons/node-esm/eslint-node-esm';
const SETUP = join(repoRoot, ADDON, 'scripts', 'lint-setup.mjs');
const LINT = `${ADDON}/scripts/lint-check.mjs`;
const AGENT_FILE = ['AGENTS', 'md'].join('.');
const LINT_PACKAGES = [
  'eslint',
  '@eslint/js',
  'eslint-plugin-sonarjs',
  'globals',
  'prettier',
  'eslint-config-prettier',
];
const PROJECT_FILES = [
  AGENT_FILE,
  'package.json',
  'package-lock.json',
  '.gitignore',
  '.gitattributes',
  '.editorconfig',
  '.prettierignore',
  '.prettierrc.json',
  'eslint.config.mjs',
  'lint.workflow.json',
];
const PRETTIER_IGNORE = [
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
const EDITOR_CONFIG = [
  'root = true',
  '[*]',
  'charset = utf-8',
  'end_of_line = lf',
  'insert_final_newline = true',
  'trim_trailing_whitespace = true',
  'indent_style = space',
  'indent_size = 2',
  '[*.md]',
  'trim_trailing_whitespace = false',
];

const nonEmptyLines = (text) => text.split(/\r?\n/).filter((line) => line !== '');
const output = (run) => `status: ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`;

function git(dir, ...args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout.trimEnd();
}

// Removes every link below a folder, so that a recursive delete can never reach the linked packages.
function removeLinks(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) unlinkSync(path);
    else if (entry.isDirectory()) removeLinks(path);
  }
}

// An npm that always fails, so that no case can install a package.
function failingNpm() {
  const dir = mkdtempSync(join(tmpdir(), 'wfnpm-p21s01-'));
  writeFileSync(join(dir, 'npm.cmd'), '@echo npm must not run 1>&2\r\n@exit /b 1\r\n');
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\necho "npm must not run" >&2\nexit 1\n');
  chmodSync(join(dir, 'npm'), 0o755);
  return dir;
}

// Runs `body` with a committed copy of the root project files of Personal.Workflow and its lint packages.
function withCopy({ without = [] }, body) {
  const repo = tempRepo();
  const npmDir = failingNpm();
  try {
    git(repo.dir, 'config', 'user.name', 't');
    git(repo.dir, 'config', 'user.email', 't@t');
    git(repo.dir, 'config', 'commit.gpgsign', 'false');
    for (const file of PROJECT_FILES.filter((name) => !without.includes(name))) repo.write(file, read(file));
    repo.commit('init');
    // npm puts espree, a dependency of ESLint, beside it.
    for (const name of [...LINT_PACKAGES, 'espree']) {
      const path = join(repo.dir, 'node_modules', name);
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(join(repoRoot, 'node_modules', name), path, 'junction');
    }
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
    env.PATH = `${npmDir}${delimiter}${process.env.PATH}`;
    const setup = () => spawnSync(process.execPath, [SETUP], { cwd: repo.dir, env, encoding: 'utf8' });
    body({ repo, setup });
  } finally {
    removeLinks(repo.dir);
    repo.cleanup();
    rmSync(npmDir, { recursive: true, force: true });
  }
}

// Runs the lint script's `check` on one new file and returns its JSON result line.
function checkNewFile(repo, path, text, status) {
  repo.write(path, text);
  const run = repo.run(LINT, ['check', '--', path]);
  assert.equal(run.status, status, output(run));
  const result = JSON.parse(run.stdout);
  assert.deepEqual(result.files, [path]);
  return result;
}

test('[R131-15] the root of Personal.Workflow holds the Lint Config, its Prettier options, and the format baseline', () => {
  assert.deepEqual(JSON.parse(read('lint.workflow.json')), { addon: 'eslint-node-esm' });
  assert.deepEqual(JSON.parse(read('.prettierrc.json')), { singleQuote: true, printWidth: 120 });
  assert.deepEqual(nonEmptyLines(read('.prettierignore')), PRETTIER_IGNORE);
  assert.deepEqual(nonEmptyLines(read('.editorconfig')), EDITOR_CONFIG);
  assert.ok(nonEmptyLines(read('.gitattributes')).includes('* text=auto eol=lf'), read('.gitattributes'));
});

test('[R131-16] setup finds the lint baseline complete, and repair finds the lint setup usable', () => {
  withCopy({ without: ['lint.workflow.json'] }, ({ repo, setup }) => {
    // Setup asks (exit 3) when eslint.config.mjs differs from the baseline in more than format.
    const run = setup();

    assert.equal(run.status, 0, output(run));
    assert.deepEqual(nonEmptyLines(git(repo.dir, 'show', '--name-only', '--format=', 'HEAD')), ['lint.workflow.json']);
    assert.deepEqual(JSON.parse(readFileSync(join(repo.dir, 'lint.workflow.json'), 'utf8')), {
      addon: 'eslint-node-esm',
    });
    assert.equal(git(repo.dir, 'status', '--porcelain'), '');
  });
  withCopy({}, ({ repo, setup }) => {
    const before = git(repo.dir, 'rev-parse', 'HEAD');

    const run = setup();

    assert.equal(run.status, 0, output(run));
    assert.deepEqual(nonEmptyLines(run.stdout), ['The lint setup is usable; nothing changed.']);
    assert.equal(git(repo.dir, 'rev-parse', 'HEAD'), before);
    assert.equal(git(repo.dir, 'status', '--porcelain'), '');
  });
});

test('[R131-17] the lint script judges a new file by the root settings of Personal.Workflow', () => {
  withCopy({}, ({ repo }) => {
    const bad = checkNewFile(repo, 'scripts/x.mjs', 'var x = 1', 2);
    assert.ok(
      bad.errors.some((error) => error.rule === 'no-var'),
      JSON.stringify(bad),
    );

    const good = checkNewFile(repo, 'scripts/y.mjs', "export const a = 'b';\n", 0);
    assert.deepEqual([good.errors, good.unformatted], [[], []]);

    // 118 characters: one line at a print width of 120, more than one at Prettier's own 80.
    const wide = `export const a = ['${'b'.repeat(47)}', '${'c'.repeat(47)}'];\n`;
    checkNewFile(repo, 'scripts/wide.mjs', wide, 0);

    const quotes = checkNewFile(repo, 'scripts/z.mjs', 'export const a = "b";\n', 2);
    assert.deepEqual([quotes.errors, quotes.unformatted], [[], ['scripts/z.mjs']]);
  });
});
