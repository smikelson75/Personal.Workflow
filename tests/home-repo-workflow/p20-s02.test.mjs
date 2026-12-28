import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const SETUP = join(repoRoot, 'language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const LINT_CONFIG = '{"addon": "eslint-node-esm"}';
const PACKAGES = ['eslint', '@eslint/js', 'eslint-plugin-sonarjs', 'globals', 'prettier', 'eslint-config-prettier'];
const IGNORE_BASELINE = [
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
const EOL_LINE = '* text=auto eol=lf';

// Acts as npm for the calls of setup: it logs the arguments, records the named packages, and links them
// from this repository's packages.
const FAKE_NPM = `import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGES_DIR = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);
appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'calls.log'), JSON.stringify(args) + '\\n');

if (args[0] !== 'install' && args[0] !== 'i') process.exit(1);
const specs = args.slice(1).filter((arg) => !arg.startsWith('-'));
const manifest = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
let names = Object.keys(manifest.devDependencies ?? {});
if (specs.length > 0) {
  names = specs.map((spec) => spec.slice(0, spec.lastIndexOf('@')));
  manifest.devDependencies ??= {};
  for (const spec of specs) {
    const at = spec.lastIndexOf('@');
    manifest.devDependencies[spec.slice(0, at)] = spec.slice(at + 1);
  }
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{\\n  "lockfileVersion": 3,\\n  "packages": {}\\n}\\n');
}
for (const name of names) {
  const target = join(PACKAGES_DIR, name);
  const link = join('node_modules', name);
  if (!existsSync(target) || existsSync(link)) continue;
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(target, link, 'junction');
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
  return res.stdout;
}

// Removes every link first, so the cleanup can never reach this repository's packages.
function unlinkPackages(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
    else if (name.startsWith('@')) unlinkPackages(path);
  }
}

// Runs `body` with a committed `node-esm` repository that holds `files`, and always removes it.
function withRepo(files, body) {
  const repo = tempRepo();
  const npmDir = fakeNpm();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    git(repo, 'config', 'commit.gpgsign', 'false');
    // The machine's own exclude file must not decide what Git ignores here.
    git(repo, 'config', 'core.excludesFile', join(npmDir, 'no-excludes'));
    repo.write(AGENT_INSTRUCTIONS, 'Stack: node-esm\n');
    for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
    repo.commit('init');
    body(repo, npmDir);
  } finally {
    unlinkPackages(join(repo.dir, 'node_modules'));
    repo.cleanup();
    rmSync(npmDir, { recursive: true, force: true });
  }
}

function setup(repo, npmDir, args = []) {
  const env = { ...process.env };
  const pathKeys = Object.keys(env).filter((key) => key.toUpperCase() === 'PATH');
  const oldPath = env[pathKeys[0]] ?? '';
  for (const key of pathKeys) delete env[key];
  env.PATH = `${npmDir}${delimiter}${oldPath}`;
  return spawnSync(process.execPath, [SETUP, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
}

const shown = (run) => `stdout: ${run.stdout}\nstderr: ${run.stderr}`;

function finished(repo, npmDir, args) {
  const run = setup(repo, npmDir, args);
  assert.equal(run.status, 0, shown(run));
  return run;
}

const bytes = (repo, rel) => readFileSync(join(repo.dir, rel));
const text = (repo, rel) => bytes(repo, rel).toString('utf8');
const json = (repo, rel) => JSON.parse(text(repo, rel));
const outputLines = (value) => value.split(/\r?\n/).filter((line) => line !== '');
const status = (repo) => git(repo, 'status', '--porcelain');
const commitCount = (repo) => Number(git(repo, 'rev-list', '--count', 'HEAD').trim());

test('[R192-51] setup keeps an existing .prettierrc.json and .editorconfig byte-identical', () => {
  const files = {
    '.prettierrc.json': '{"semi": false}\n',
    '.editorconfig': 'root = true\n\n[*]\nindent_size = 4\n',
  };
  withRepo(files, (repo, npmDir) => {
    const run = finished(repo, npmDir, ['--prettier', 'printWidth=100']);
    for (const [rel, old] of Object.entries(files)) assert.equal(text(repo, rel), old, rel);
    assert.ok(outputLines(run.stdout).includes('Kept .prettierrc.json; --prettier was not used'), shown(run));
  });
});

test('[R192-52] setup adds only the missing baseline lines at the end of .prettierignore', () => {
  withRepo({ '.prettierignore': 'build/\ndist/' }, (repo, npmDir) => {
    finished(repo, npmDir);
    const lines = text(repo, '.prettierignore').split('\n');
    if (lines.at(-1) === '') lines.pop();
    assert.deepEqual(lines, ['build/', 'dist/', ...IGNORE_BASELINE.filter((line) => line !== 'dist/')]);
  });
});

test('[R192-53] setup adds the end-of-line rule as the first line of .gitattributes only when it is missing', () => {
  const without = '*.png binary\n*.sh text eol=lf\n';
  withRepo({ '.gitattributes': without }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.equal(text(repo, '.gitattributes'), `${EOL_LINE}\n${without}`);
  });

  const withLine = `*.png binary\n${EOL_LINE}\n`;
  withRepo({ '.gitattributes': withLine }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.equal(text(repo, '.gitattributes'), withLine);
  });
});

test('[R192-54] setup adds /node_modules/ to .gitignore only when Git does not ignore that folder', () => {
  withRepo({ '.gitignore': '*.log\n' }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.equal(text(repo, '.gitignore'), '*.log\n/node_modules/\n');
  });

  withRepo({ '.gitignore': 'node_modules\n' }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.equal(text(repo, '.gitignore'), 'node_modules\n');
  });
});

test('[R192-55] setup keeps every package.json key other than devDependencies', () => {
  const manifest = {
    name: 'acme-app',
    type: 'module',
    scripts: { start: 'acme-serve --port 1' },
    dependencies: { 'acme-lib': '1.0.0' },
    acmeOwnKey: { keep: [1, 'two'] },
  };
  withRepo({ 'package.json': `${JSON.stringify(manifest, null, 2)}\n` }, (repo, npmDir) => {
    finished(repo, npmDir);
    const { devDependencies, ...rest } = json(repo, 'package.json');
    assert.deepEqual(rest, manifest);
    assert.deepEqual(Object.keys(devDependencies).sort(), [...PACKAGES].sort());
  });
});

test('[R192-56] setup after /stryker-node-esm keeps its packages, ignore lines, and settings files', () => {
  const stryker = { '@stryker-mutator/core': '10.1.1', '@stryker-mutator/tap-runner': '10.1.1' };
  const strykerConfig = `{
  "testRunner": "tap",
  "concurrency": "50%",
  "tap": { "testFiles": ["tests/unit/**/*.test.mjs"] },
  "tempDirName": ".stryker-tmp",
  "reporters": ["json", "html"],
  "jsonReporter": { "fileName": "reports/mutation/mutation.json" },
  "htmlReporter": { "fileName": "reports/mutation/mutation.html" }
}
`;
  const mutationConfig = { addon: 'stryker-node-esm', args: ['--config', 'stryker.config.json'] };
  const kept = {
    '.gitignore': '/node_modules/\n/reports/\n/.stryker-tmp/\n',
    'stryker.config.json': strykerConfig,
    'mutation.workflow.json': `${JSON.stringify(mutationConfig, null, 2)}\n`,
  };
  const files = {
    ...kept,
    'package.json': `${JSON.stringify({ private: true, devDependencies: stryker }, null, 2)}\n`,
    'tests/unit/one.test.mjs': [
      'import assert from "node:assert/strict";',
      'import { test } from "node:test";',
      '',
      'test("one", () => {',
      '  assert.equal(1, 1);',
      '});',
      '',
    ].join('\n'),
  };
  withRepo(files, (repo, npmDir) => {
    finished(repo, npmDir);
    const { devDependencies } = json(repo, 'package.json');
    for (const [name, version] of Object.entries(stryker)) assert.equal(devDependencies[name], version, name);
    assert.deepEqual(Object.keys(devDependencies).sort(), [...PACKAGES, ...Object.keys(stryker)].sort());
    for (const [rel, old] of Object.entries(kept)) assert.equal(text(repo, rel), old, rel);
  });
});

test('[R192-57] setup stops at another ESLint or Prettier settings file and changes nothing', () => {
  const manifest = (extra) => `${JSON.stringify({ private: true, ...extra })}\n`;
  const cases = [
    ['.eslintrc.json', '{}\n'],
    ['eslint.config.js', 'export default [];\n'],
    ['eslint.config.old.mjs', 'export default [];\n'],
    ['.prettierrc', '{}\n'],
    ['.prettierrc.yaml', 'semi: true\n'],
    ['prettier.config.mjs', 'export default {};\n'],
    ['package.json', manifest({ eslintConfig: {} })],
    ['package.json', manifest({ prettier: {} })],
  ];
  for (const [file, content] of cases) {
    const files = { '.gitignore': '/node_modules/\n', 'package.json': manifest({}), [file]: content };
    withRepo(files, (repo, npmDir) => {
      const before = { status: status(repo), commits: commitCount(repo) };
      const run = setup(repo, npmDir);
      assert.deepEqual(
        outputLines(`${run.stdout}\n${run.stderr}`),
        [
          `${file} is another ESLint or Prettier settings file - move its settings to eslint.config.mjs or ` +
            '.prettierrc.json, or delete it, then rerun /eslint-node-esm',
        ],
        `${file}: ${content}`,
      );
      assert.equal(run.status, 1, shown(run));
      assert.equal(existsSync(join(npmDir, 'calls.log')), false, `npm was started for ${file}`);
      assert.deepEqual({ status: status(repo), commits: commitCount(repo) }, before, file);
      for (const [rel, old] of Object.entries(files)) assert.equal(text(repo, rel), old, rel);
    });
  }
});

test('[R192-58] setup replaces a lint.workflow.json of another add-on or without JSON and shows the old text', () => {
  const oldTexts = ['{"addon": "acme-lint", "args": ["--strict"]}\n', 'acme-lint {\n  not JSON\n'];
  for (const old of oldTexts) {
    withRepo({ 'lint.workflow.json': old }, (repo, npmDir) => {
      const run = finished(repo, npmDir);
      assert.equal(text(repo, 'lint.workflow.json').replace(/\n$/, ''), LINT_CONFIG);
      const output = run.stdout.replace(/\r\n/g, '\n');
      assert.ok(output.includes(`Replaced lint.workflow.json; it held:\n${old.trimEnd()}`), shown(run));
    });
  }
});

test('[R192-59] setup leaves a committed CRLF file byte-identical and the working tree clean', () => {
  const crlf = 'export const a = 1;\r\nexport const b = 2;\r\n';
  withRepo({ 'src/old.mjs': crlf }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.equal(status(repo), '');
    assert.equal(text(repo, 'src/old.mjs'), crlf);
  });
});

test('[R192-60] setup commits without a package-lock.json that Git ignores', () => {
  withRepo({ '.gitignore': '/node_modules/\npackage-lock.json\n' }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.equal(commitCount(repo), 2);
    const committed = outputLines(git(repo, 'show', '--name-only', '--format=', 'HEAD'));
    assert.ok(committed.includes('package.json'), committed.join(', '));
    assert.ok(!committed.includes('package-lock.json'), committed.join(', '));
    assert.equal(existsSync(join(repo.dir, 'package-lock.json')), true);
    assert.equal(status(repo), '');
  });
});
