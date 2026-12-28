import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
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
const SETUP_SUBJECT = 'chore(lint): set up eslint-node-esm';
const REPAIR_SUBJECT = 'fix(lint): repair eslint-node-esm setup';

// The ends of a Stack line, each with the line break that follows it. The lone CR stands before the CRLF of its line.
const ENDS = [
  { name: 'U+2028', end: '\u2028\n' },
  { name: 'U+2029', end: '\u2029\n' },
  { name: 'lone CR', end: '\r\r\n' },
];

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

// A stand-in for npm: records the named packages in devDependencies and links every package of devDependencies.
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
if (specs.length > 0) {
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{\\n  "lockfileVersion": 3\\n}\\n');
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

function linkPackages(dir) {
  for (const name of Object.keys(PACKAGES)) {
    const link = join(dir, 'node_modules', name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(join(repoRoot, 'node_modules', name), link, 'junction');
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

// A committed `node-esm` repository without lint files, as setup finds it.
function withoutLintFiles(repo, agents) {
  repo.write('AGENTS.md', agents);
  repo.write('.gitignore', '/node_modules/\n');
  repo.write('package.json', `${JSON.stringify({ name: 'acme-app', private: true }, null, 2)}\n`);
  repo.commit('init');
}

// A committed repository in the state that setup leaves, except for the wrong key in lint.workflow.json.
function withWrongLintConfig(repo, agents) {
  const all = {
    'AGENTS.md': agents,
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
  for (const [rel, text] of Object.entries(all)) repo.write(rel, text);
  linkPackages(repo.dir);
  repo.commit('init');
}

// Runs lint-setup.mjs with the fake npm first on the one path variable. Returns what the run left behind:
// its exit code, the lines of a stopped run, the number of new commits, and the subject of the last commit.
function setupOutcome(repo, npm) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'));
  env.PATH = `${npm}${delimiter}${process.env.PATH}`;
  const before = Number(git(repo, 'rev-list', '--count', 'HEAD'));
  const res = spawnSync(process.execPath, [SETUP], { cwd: repo.dir, env, encoding: 'utf8' });
  const lines = `${res.stdout}\n${res.stderr}`.split(/\r?\n/).filter((line) => line !== '');
  return {
    status: res.status,
    stopLines: res.status === 0 ? [] : lines,
    newCommits: Number(git(repo, 'rev-list', '--count', 'HEAD')) - before,
    subject: git(repo, 'log', '-1', '--format=%s'),
  };
}

test('[R192-116] setup and repair accept a Stack line that ends in U+2028, U+2029, or a lone CR', () => {
  const runs = [
    { run: 'setup', prepare: withoutLintFiles, subject: SETUP_SUBJECT },
    { run: 'repair', prepare: withWrongLintConfig, subject: REPAIR_SUBJECT },
  ];
  const actual = [];
  const expected = [];
  for (const { name, end } of ENDS) {
    for (const { run, prepare, subject } of runs) {
      withRepo((repo, npm) => {
        prepare(repo, `Stack: node-esm${end}`);
        actual.push({ input: `${run}, ${name}`, ...setupOutcome(repo, npm) });
      });
      expected.push({ input: `${run}, ${name}`, status: 0, stopLines: [], newCommits: 1, subject });
    }
  }
  assert.deepEqual(actual, expected);
});

const SKIP = process.platform === 'win32' ? false : 'needs Windows .cmd stubs';
const VERSION = '3f9a2c1';

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

const SETTINGS = '{"permissions":{"deny":["PowerShell"]}}\n';
const SETTINGS_SHA = createHash('sha256').update(SETTINGS).digest('hex');

function makeHome() {
  const repo = tempRepo();
  const dir = realpathSync.native(repo.dir);
  for (const f of ['launch.mjs', 'launch.cmd']) {
    const from = join(repoRoot, 'home', f);
    if (existsSync(from)) copyFileSync(from, join(dir, f));
  }
  put(
    dir,
    '.git/personal-workflow/manifest.json',
    JSON.stringify({ version: VERSION, status: 'complete', files: [], claudeSettings: SETTINGS_SHA }),
  );
  for (const skill of ['dotnet-editorconfig', 'stryker-dotnet']) {
    put(dir, `.workflow-core/language-addons/csharp/${skill}/SKILL.md`, `# ${skill}\n`);
  }
  put(dir, '.workflow-core/claude-settings.json', SETTINGS);
  const guard = join(repoRoot, 'core/hooks/scripts/guard-locked-tests.mjs');
  if (existsSync(guard)) {
    mkdirSync(join(dir, '.workflow-core/hooks/scripts'), { recursive: true });
    copyFileSync(guard, join(dir, '.workflow-core/hooks/scripts/guard-locked-tests.mjs'));
  }
  return { repo, dir };
}

function makeBin() {
  const bin = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbin-')));
  put(
    bin,
    'stub.mjs',
    [
      "import { writeFileSync } from 'node:fs';",
      'writeFileSync(process.env.WF_STUB_OUT, JSON.stringify({ name: process.env.WF_STUB_NAME, argv: process.argv.slice(2), cwd: process.cwd(), plugin: null }));',
      'process.exit(Number(process.env.WF_STUB_EXIT ?? 0));',
      '',
    ].join('\n'),
  );
  put(bin, 'claude.cmd', '@set "WF_STUB_NAME=claude"\r\n@node "%~dp0stub.mjs" %*\r\n');
  put(bin, 'copilot.cmd', '@set "WF_STUB_NAME=copilot"\r\n@node "%~dp0stub.mjs" %*\r\n');
  return bin;
}

function launch(home, project, bin, outFile, args) {
  const env = { ...process.env, WF_STUB_OUT: outFile };
  const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
  env[key] = `${bin};${env[key] ?? ''}`;
  const res = spawnSync(process.execPath, [join(home, 'launch.mjs'), ...args], {
    cwd: project,
    env,
    encoding: 'utf8',
  });
  const lines = (res.stdout ?? '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return { status: res.status, lines, stdout: res.stdout ?? '', ran: existsSync(outFile) };
}

// Runs the Launch Script once in a new Project Repo folder whose AGENTS.md is `agents`.
function launched(agents, harness) {
  const { repo, dir } = makeHome();
  const bin = makeBin();
  const project = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfproj-')));
  try {
    put(project, 'AGENTS.md', agents);
    return launch(dir, project, bin, join(bin, 'out.json'), [harness]);
  } finally {
    repo.cleanup();
    rmSync(bin, { recursive: true, force: true });
    rmSync(project, { recursive: true, force: true });
  }
}

test('[R38-19] a Stack line that ends in U+2028, U+2029, or a lone CR loads its add-on', { skip: SKIP }, () => {
  const actual = [];
  const expected = [];
  for (const { name, end } of ENDS) {
    for (const harness of ['claude', 'copilot']) {
      const res = launched(`# Project\n\nStack: csharp${end}`, harness);
      actual.push({
        input: `${harness}, ${name}`,
        status: res.status,
        stackLines: res.lines.filter((line) => /^(Stack|Language Add-on):/.test(line)),
        noStackWarnings: res.lines.filter((line) => line.includes('names no stack')),
        harnessRan: res.ran,
      });
      expected.push({
        input: `${harness}, ${name}`,
        status: 0,
        stackLines: ['Stack: csharp', 'Language Add-on: csharp (dotnet-editorconfig, stryker-dotnet)'],
        noStackWarnings: [],
        harnessRan: true,
      });
    }
  }
  assert.deepEqual(actual, expected);
});
