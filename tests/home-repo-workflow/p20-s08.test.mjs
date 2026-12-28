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
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
// Written in front of a text, it gives the bytes EF BB BF at the start of the file.
const BOM = '\uFEFF';
const PACKAGES = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};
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

// Acts as npm for the calls of setup: it logs the arguments, reads package.json without a byte order mark as npm
// does, records the named packages, and links them from this repository's packages.
const FAKE_NPM = `import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGES_DIR = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);
appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'calls.log'), JSON.stringify(args) + '\\n');

if (args[0] !== 'install' && args[0] !== 'i') process.exit(1);
const specs = args.slice(1).filter((arg) => !arg.startsWith('-'));
const manifest = existsSync('package.json')
  ? JSON.parse(readFileSync('package.json', 'utf8').replace(/^\\uFEFF/, ''))
  : {};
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
  return res.stdout.trim();
}

function linkPackages(dir) {
  for (const name of Object.keys(PACKAGES)) {
    const link = join(dir, 'node_modules', name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(join(repoRoot, 'node_modules', name), link, 'junction');
  }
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
    // The machine's own exclude and attributes files must not decide what Git does here.
    git(repo, 'config', 'core.excludesFile', join(npmDir, 'no-excludes'));
    git(repo, 'config', 'core.attributesFile', join(npmDir, 'no-attributes'));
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

function setup(repo, npmDir) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
  env.PATH = `${npmDir}${delimiter}${process.env.PATH ?? process.env.Path}`;
  return spawnSync(process.execPath, [SETUP], { cwd: repo.dir, env, encoding: 'utf8' });
}

const shown = (run) => `stdout: ${run.stdout}\nstderr: ${run.stderr}`;

function finished(repo, npmDir) {
  const run = setup(repo, npmDir);
  assert.equal(run.status, 0, shown(run));
  return run;
}

const npmStarted = (npmDir) => existsSync(join(npmDir, 'calls.log'));
const bytes = (repo, rel) => readFileSync(join(repo.dir, rel));
const json = (repo, rel) =>
  JSON.parse(
    bytes(repo, rel)
      .toString('utf8')
      .replace(/^\uFEFF/, ''),
  );
const outputLines = (value) => value.split(/\r?\n/).filter((line) => line !== '');

// Every file outside .git/ and node_modules/ with its bytes, the commit, and the status.
function snapshot(repo) {
  const found = {};
  for (const entry of readdirSync(repo.dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const rel = path.slice(repo.dir.length + 1).replace(/\\/g, '/');
    if (!rel.startsWith('.git/') && !rel.startsWith('node_modules/')) found[rel] = readFileSync(path, 'base64');
  }
  return { files: found, head: git(repo, 'rev-parse', 'HEAD'), status: git(repo, 'status', '--porcelain') };
}

test('[R192-87] setup keeps the first rule of a .gitattributes with a BOM and adds no line that is there', () => {
  withRepo({ '.gitattributes': `${BOM}*.dat binary\n` }, (repo, npmDir) => {
    const attribute = () => git(repo, 'check-attr', 'text', 'a.dat');
    assert.equal(attribute(), 'a.dat: text: unset');
    finished(repo, npmDir);
    assert.equal(attribute(), 'a.dat: text: unset');
    // The mark stays the first bytes of the file, and the added line stands directly after it.
    assert.deepEqual(bytes(repo, '.gitattributes'), Buffer.from(`${BOM}${EOL_LINE}\n*.dat binary\n`));
  });

  const withLine = `${BOM}${EOL_LINE}\n*.dat binary\n`;
  withRepo({ '.gitattributes': withLine }, (repo, npmDir) => {
    finished(repo, npmDir);
    assert.deepEqual(bytes(repo, '.gitattributes'), Buffer.from(withLine));
  });
});

test('[R192-88] setup does not add the first line of a .prettierignore with a BOM a second time', () => {
  const old = `${BOM}dist/\nbuild/\n`;
  withRepo({ '.prettierignore': old }, (repo, npmDir) => {
    finished(repo, npmDir);
    const now = bytes(repo, '.prettierignore');
    const oldBytes = Buffer.from(old);
    assert.deepEqual(now.subarray(0, oldBytes.length), oldBytes);
    const added = outputLines(now.subarray(oldBytes.length).toString('utf8'));
    assert.deepEqual(
      added,
      IGNORE_BASELINE.filter((line) => line !== 'dist/'),
    );
  });
});

test('[R192-89] setup reads a package.json with a BOM, and leaves it byte-identical when no package is missing', () => {
  const manifest = { name: 'acme-app', private: true, acmeOwnKey: { keep: [1, 'two'] } };

  withRepo({ 'package.json': `${BOM}${JSON.stringify(manifest, null, 2)}\n` }, (repo, npmDir) => {
    finished(repo, npmDir);
    const { devDependencies, ...rest } = json(repo, 'package.json');
    assert.deepEqual(rest, manifest);
    assert.deepEqual(Object.keys(devDependencies).sort(), Object.keys(PACKAGES).sort());
  });

  const ready = `${BOM}${JSON.stringify({ ...manifest, devDependencies: PACKAGES }, null, 2)}\n`;
  withRepo({ 'package.json': ready, '.gitignore': '/node_modules/\n' }, (repo, npmDir) => {
    linkPackages(repo.dir);
    finished(repo, npmDir);
    assert.equal(npmStarted(npmDir), false, 'npm was started');
    assert.deepEqual(bytes(repo, 'package.json'), Buffer.from(ready));
  });
});

test('[R192-90] repair leaves a usable lint setup whose package.json has a BOM as it is', () => {
  const manifest = { name: 'acme-app', private: true, devDependencies: PACKAGES };
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  withRepo({ 'package.json': text, '.gitignore': '/node_modules/\n' }, (repo, npmDir) => {
    linkPackages(repo.dir);
    // Setup gives the usable lint setup; the commit after it adds only the mark to package.json.
    finished(repo, npmDir);
    repo.write('package.json', `${BOM}${text}`);
    repo.commit('package.json with a BOM');
    const before = snapshot(repo);
    const run = setup(repo, npmDir);
    assert.equal(run.status, 0, shown(run));
    assert.deepEqual(outputLines(`${run.stdout}\n${run.stderr}`), ['The lint setup is usable; nothing changed.']);
    assert.equal(npmStarted(npmDir), false, 'npm was started');
    assert.deepEqual(snapshot(repo), before);
  });
});
