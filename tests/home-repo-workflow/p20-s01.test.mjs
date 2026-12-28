import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import js from '@eslint/js';
import { ESLint } from 'eslint';
import prettierConfig from 'eslint-config-prettier/flat';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const ADDON = 'language-addons/node-esm/eslint-node-esm';
const SETUP = join(repoRoot, ADDON, 'scripts', 'lint-setup.mjs');
const LINT = `${ADDON}/scripts/lint-check.mjs`;
const AGENT_FILE = ['AGENTS', 'md'].join('.');
const SUBJECT = 'chore(lint): set up eslint-node-esm';
const STACK_LINE = `Stack: does not list node-esm - add it to ${AGENT_FILE}, then rerun /eslint-node-esm`;
const USAGE = 'usage: lint-setup.mjs [--prettier <name>=<value>]... [--replace <file>]... [--keep eslint.config.mjs]';
const VERSIONS = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};
const NPM_FLAGS = ['install', '--save-dev', '--save-exact', '--no-audit', '--no-fund'];
const IGNORED_FOLDERS = [
  'dist/',
  'coverage/',
  'reports/',
  '.stryker-tmp/',
  '.github/skills/',
  '.agents/',
  '.worktrees/',
  '.claude/',
];
const PRETTIER_IGNORE = `${[...IGNORED_FOLDERS, 'package-lock.json'].join('\n')}\n`;
const EDITOR_CONFIG = [
  'root = true',
  '',
  '[*]',
  'charset = utf-8',
  'end_of_line = lf',
  'insert_final_newline = true',
  'trim_trailing_whitespace = true',
  'indent_style = space',
  'indent_size = 2',
  '',
  '[*.md]',
  'trim_trailing_whitespace = false',
  '',
].join('\n');
const PACKAGE_JSON = '{ "name": "acme", "private": true }\n';

// A stand-in for npm: it logs its arguments and, for `install`, links the packages of this repository.
const FAKE_NPM = `import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packages = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);
appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'npm.log'), JSON.stringify(args) + '\\n');

function link(name) {
  const path = join(process.cwd(), 'node_modules', name);
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) symlinkSync(join(packages, name), path, 'junction');
}

if (args[0] === 'install') {
  const manifest = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
  const specs = args.slice(1).filter((arg) => !arg.startsWith('-'));
  for (const spec of specs) {
    const at = spec.lastIndexOf('@');
    manifest.devDependencies = { ...manifest.devDependencies, [spec.slice(0, at)]: spec.slice(at + 1) };
  }
  if (specs.length > 0) {
    writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
    writeFileSync('package-lock.json', '{ "lockfileVersion": 3, "packages": {} }\\n');
  }
  for (const name of Object.keys(manifest.devDependencies ?? {})) link(name);
}
`;

const nonEmptyLines = (text) => text.split(/\r?\n/).filter((line) => line !== '');

function git(dir, ...args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout.trimEnd();
}

const commitCount = (dir) => Number(git(dir, 'rev-list', '--count', 'HEAD'));
const porcelain = (dir) => git(dir, 'status', '--porcelain', '--untracked-files=all');

// Removes every link below a folder, so that a recursive delete can never reach the linked packages.
function removeLinks(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) unlinkSync(path);
    else if (entry.isDirectory()) removeLinks(path);
  }
}

// Every file outside .git and node_modules, with its bytes.
function snapshot(dir) {
  const found = {};
  const visit = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) visit(path);
      else found[relative(dir, path).replace(/\\/g, '/')] = readFileSync(path).toString('base64');
    }
  };
  visit(dir);
  return found;
}

function fakeNpm() {
  const dir = mkdtempSync(join(tmpdir(), 'wfnpm-p20s01-'));
  writeFileSync(join(dir, 'fake-npm.mjs'), FAKE_NPM);
  writeFileSync(join(dir, 'npm.cmd'), '@node "%~dp0fake-npm.mjs" %*\r\n');
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/fake-npm.mjs" "$@"\n');
  chmodSync(join(dir, 'npm'), 0o755);
  return dir;
}

// Runs `body` with a committed temp repository and a fake npm, then removes both.
// `linked` names packages that are already installed before the run.
async function withRepo({ files, linked = [] }, body) {
  const repo = tempRepo();
  const npmDir = fakeNpm();
  try {
    git(repo.dir, 'config', 'user.name', 't');
    git(repo.dir, 'config', 'user.email', 't@t');
    git(repo.dir, 'config', 'commit.gpgsign', 'false');
    // A global excludes file must not decide whether setup adds `.gitignore`.
    git(repo.dir, 'config', 'core.excludesFile', join(npmDir, 'no-excludes'));
    for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
    repo.commit('init');
    for (const name of linked) {
      const path = join(repo.dir, 'node_modules', name);
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(join(repoRoot, 'node_modules', name), path, 'junction');
    }

    // Without the second name, a Developer's own setting could hide a script that runs a program of the repository.
    const dropped = ['PATH', 'NODEFAULTCURRENTDIRECTORYINEXEPATH'];
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !dropped.includes(key.toUpperCase())));
    env.PATH = `${npmDir}${delimiter}${process.env.PATH}`;
    const setup = (...args) => {
      const res = spawnSync(process.execPath, [SETUP, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
      return { status: res.status, stdout: res.stdout, stderr: res.stderr };
    };
    const npmCalls = () => {
      const log = join(npmDir, 'npm.log');
      return existsSync(log) ? nonEmptyLines(readFileSync(log, 'utf8')).map((line) => JSON.parse(line)) : [];
    };
    const text = (rel) => {
      assert.ok(existsSync(join(repo.dir, rel)), `${rel} does not exist`);
      return readFileSync(join(repo.dir, rel), 'utf8');
    };
    await body({ repo, setup, npmCalls, text, json: (rel) => JSON.parse(text(rel)) });
  } finally {
    removeLinks(repo.dir);
    repo.cleanup();
    rmSync(npmDir, { recursive: true, force: true });
  }
}

const output = (run) => `status: ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`;
const succeeded = (run) => assert.equal(run.status, 0, output(run));

// A `node-esm` Project Repo without lint files.
const projectFiles = (extra = {}) => ({
  [AGENT_FILE]: '# Acme\n\nStack: node-esm\n',
  'package.json': PACKAGE_JSON,
  ...extra,
});

// Runs the lint script and returns its one JSON result line.
function lint(repo, args, status) {
  const res = repo.run(LINT, args);
  assert.equal(res.status, status, output(res));
  return JSON.parse(res.stdout);
}

test('[R192-43] setup writes the baseline files in one commit and leaves old code and "type" alone', async () => {
  const old = 'export   function  old( ){ var x=1\n  return x}\n';
  await withRepo({ files: projectFiles({ 'src/old.mjs': old }) }, ({ repo, setup, text, json }) => {
    const before = commitCount(repo.dir);

    const run = setup();

    succeeded(run);
    assert.deepEqual(json('lint.workflow.json'), { addon: 'eslint-node-esm' });
    assert.deepEqual(json('.prettierrc.json'), {});
    assert.equal(text('.prettierignore'), PRETTIER_IGNORE);
    assert.equal(text('.editorconfig'), EDITOR_CONFIG);
    assert.equal(text('.gitattributes'), '* text=auto eol=lf\n');
    assert.equal(Object.hasOwn(json('package.json'), 'type'), false);
    assert.equal(text('src/old.mjs'), old);
    assert.equal(commitCount(repo.dir), before + 1);
    assert.equal(git(repo.dir, 'log', '-1', '--format=%s'), SUBJECT);
    assert.equal(porcelain(repo.dir), '');

    const changed = [
      'package.json',
      'package-lock.json',
      '.gitignore',
      '.gitattributes',
      '.editorconfig',
      '.prettierignore',
      '.prettierrc.json',
      'eslint.config.mjs',
      'lint.workflow.json',
    ].sort();
    assert.deepEqual(nonEmptyLines(git(repo.dir, 'show', '--name-only', '--format=', 'HEAD')).sort(), changed);
    const out = nonEmptyLines(run.stdout);
    assert.equal(out.length, 2, output(run));
    assert.ok(out[0].startsWith('Set up: '), output(run));
    assert.deepEqual(out[0].slice('Set up: '.length).split(', ').sort(), changed);
    const committed = /^Committed ([0-9a-f]{4,40}): (.*)$/.exec(out[1]);
    assert.ok(committed, output(run));
    assert.ok(git(repo.dir, 'rev-parse', 'HEAD').startsWith(committed[1]), output(run));
    assert.equal(committed[2], SUBJECT);
  });
});

const STRUCTURE_RULES = ['max-depth', 'max-params', 'sonarjs/cognitive-complexity', 'sonarjs/no-identical-functions'];
const NAMED_RULES = [
  'eqeqeq',
  'no-var',
  'prefer-const',
  'object-shorthand',
  'no-shadow',
  'no-unused-vars',
  ...STRUCTURE_RULES,
  'sonarjs/no-duplicated-branches',
  'sonarjs/no-all-duplicated-branches',
  'sonarjs/no-collapsible-if',
  'sonarjs/no-nested-conditional',
  'sonarjs/no-redundant-boolean',
];

// The severity of a computed rule entry: 0 off, 1 warning, 2 error, undefined when the rule is not set.
const severity = (config, name) => config.rules[name]?.[0];

function assertSourceRules(config) {
  for (const name of NAMED_RULES) assert.equal(severity(config, name), 2, `${name} is not an error`);
  assert.equal(config.rules.eqeqeq[1], 'smart');
  assert.equal(config.rules['no-unused-vars'][1].argsIgnorePattern, '^_');
  assert.equal(config.rules['no-unused-vars'][1].caughtErrorsIgnorePattern, '^_');
  assert.equal(config.rules['max-depth'][1], 4);
  assert.equal(config.rules['max-params'][1], 4);
  assert.equal(config.rules['sonarjs/cognitive-complexity'][1], 15);
  // ESLint's recommended set is on, except for what eslint-config-prettier, the last entry, turns off.
  for (const name of Object.keys(js.configs.recommended.rules)) {
    const expected = Object.hasOwn(prettierConfig.rules, name) ? 0 : 2;
    assert.equal(severity(config, name), expected, `recommended rule ${name}`);
  }
  for (const name of Object.keys(prettierConfig.rules)) {
    assert.ok([0, undefined].includes(severity(config, name)), `format rule ${name} is on`);
  }
}

test('[R192-44] the written ESLint settings give every baseline rule its value', async () => {
  await withRepo({ files: projectFiles() }, async ({ repo, setup }) => {
    succeeded(setup());

    const dir = realpathSync.native(repo.dir);
    const eslint = new ESLint({ cwd: dir });
    const configs = [];
    for (const file of ['src/a.mjs', 'tests/a.mjs', 'src/a.test.mjs']) {
      configs.push(await eslint.calculateConfigForFile(join(dir, file)));
    }
    const [source, ...testConfigs] = configs;

    assertSourceRules(source);
    assert.equal(source.linterOptions.reportUnusedDisableDirectives, 2);
    assert.ok(Object.hasOwn(source.languageOptions.globals, 'process'), 'no Node.js globals');
    for (const config of testConfigs) {
      for (const name of STRUCTURE_RULES) assert.equal(severity(config, name), 0, `${name} is on in a test file`);
      for (const name of Object.keys(source.rules).filter((rule) => !STRUCTURE_RULES.includes(rule))) {
        assert.deepEqual(config.rules[name], source.rules[name], `${name} differs in a test file`);
      }
    }
    for (const config of configs) {
      for (const name of Object.keys(config.rules)) assert.notEqual(severity(config, name), 1, `${name} warns`);
    }
    for (const folder of IGNORED_FOLDERS) {
      assert.equal(await eslint.isPathIgnored(join(dir, folder, 'a.mjs')), true, `${folder} is not ignored`);
    }

    repo.write('src/bad.mjs', 'var x = 1\n');
    const result = lint(repo, ['check', '--', 'src/bad.mjs'], 2);
    assert.deepEqual(result.errors.map((error) => error.rule).sort(), ['no-unused-vars', 'no-var']);
  });
});

test('[R192-45] setup writes the named Prettier options and an eslint.config.mjs that passes the check', async () => {
  await withRepo({ files: projectFiles() }, ({ repo, setup, json }) => {
    const run = setup('--prettier', 'singleQuote=true', '--prettier', 'printWidth=60');

    succeeded(run);
    assert.deepEqual(json('.prettierrc.json'), { singleQuote: true, printWidth: 60 });
    const result = lint(repo, ['check', '--', 'eslint.config.mjs'], 0);
    assert.deepEqual(result.files, ['eslint.config.mjs']);
  });
});

test('[R192-46] setup creates a missing package.json with "private" and the six packages only', async () => {
  await withRepo({ files: { [AGENT_FILE]: 'Stack: node-esm\n' } }, ({ setup, json }) => {
    const run = setup();

    succeeded(run);
    assert.deepEqual(json('package.json'), { private: true, devDependencies: VERSIONS });
  });
});

test('[R192-47] setup stops with the Stack line when the agent instructions do not list node-esm', async () => {
  const cases = {
    'Stack: csharp': { [AGENT_FILE]: '# Acme\n\nStack: csharp\n' },
    'no Stack line': { [AGENT_FILE]: '# Acme\n\nA node-esm project.\n' },
    'no agent instructions': {},
  };
  for (const [label, agentFiles] of Object.entries(cases)) {
    const files = { 'package.json': PACKAGE_JSON, ...agentFiles };
    await withRepo({ files }, ({ repo, setup, npmCalls }) => {
      const before = snapshot(repo.dir);
      const commits = commitCount(repo.dir);

      const run = setup();

      assert.equal(run.status, 1, `${label}\n${output(run)}`);
      assert.deepEqual(nonEmptyLines(`${run.stdout}\n${run.stderr}`), [STACK_LINE], label);
      assert.deepEqual(npmCalls(), [], label);
      assert.deepEqual(snapshot(repo.dir), before, label);
      assert.equal(porcelain(repo.dir), '', label);
      assert.equal(commitCount(repo.dir), commits, label);
    });
  }
});

// A Project Repo whose package.json and node_modules already hold these lint packages.
function readyRepo(names) {
  const devDependencies = Object.fromEntries(names.map((name) => [name, VERSIONS[name]]));
  return {
    files: projectFiles({
      '.gitignore': '/node_modules/\n',
      'package.json': `${JSON.stringify({ private: true, devDependencies }, null, 2)}\n`,
    }),
    linked: names,
  };
}

test('[R192-48] setup installs only the packages that are not ready and starts no npm when all are', async () => {
  const four = ['eslint', '@eslint/js', 'eslint-plugin-sonarjs', 'prettier'];
  await withRepo(readyRepo(four), ({ setup, npmCalls }) => {
    const run = setup();

    succeeded(run);
    assert.deepEqual(npmCalls(), [[...NPM_FLAGS, 'globals@17.15.1', 'eslint-config-prettier@10.2.0']]);
  });
  await withRepo(readyRepo(Object.keys(VERSIONS)), ({ setup, npmCalls }) => {
    const run = setup();

    succeeded(run);
    assert.deepEqual(npmCalls(), []);
  });
});

test('[R192-49] a wrong argument exits 2 with the usage line and changes no file', async () => {
  await withRepo({ files: projectFiles() }, ({ repo, setup, npmCalls }) => {
    const before = snapshot(repo.dir);
    const commits = commitCount(repo.dir);
    for (const args of [['--acme'], ['--prettier'], ['--prettier', 'a=b;c']]) {
      const label = args.join(' ');

      const run = setup(...args);

      assert.equal(run.status, 2, `${label}\n${output(run)}`);
      assert.ok(nonEmptyLines(run.stderr).includes(USAGE), `${label}\n${output(run)}`);
      assert.deepEqual(npmCalls(), [], label);
      assert.deepEqual(snapshot(repo.dir), before, label);
      assert.equal(porcelain(repo.dir), '', label);
      assert.equal(commitCount(repo.dir), commits, label);
    }
  });
});

test('[R192-82] an npm program in the Project Repo is never run', async () => {
  const files = projectFiles({
    'npm.cmd': '@echo ran> own-npm-ran.txt\r\n@exit /b 1\r\n',
    npm: '#!/bin/sh\necho ran > own-npm-ran.txt\nexit 1\n',
  });
  await withRepo({ files }, ({ repo, setup, npmCalls }) => {
    const run = setup();

    succeeded(run);
    assert.equal(existsSync(join(repo.dir, 'own-npm-ran.txt')), false);
    assert.equal(npmCalls().length, 1);
  });
});

test('[R192-50] the Update Script installs the baseline reference and both setup scripts', () => {
  const home = tempRepo();
  try {
    home.write(AGENT_FILE, '# Home\n');
    home.commit('init');

    const res = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'update-home.mjs'), home.dir], {
      cwd: repoRoot,
      encoding: 'utf8',
    });

    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    for (const file of ['references/BASELINE.md', 'scripts/lint-setup.mjs', 'scripts/lint-setup-core.mjs']) {
      const installed = join(home.dir, '.workflow-core', ADDON, file);
      assert.ok(existsSync(installed), `${file} is not installed`);
      assert.deepEqual(readFileSync(installed), readFileSync(join(repoRoot, ADDON, file)), file);
    }
  } finally {
    home.cleanup();
  }
});
