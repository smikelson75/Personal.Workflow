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

const ADDON = 'language-addons/node-esm/eslint-node-esm';
const SKILL_PATH = `${ADDON}/SKILL.md`;
const BASELINE_PATH = `${ADDON}/references/BASELINE.md`;
const SETUP = `${ADDON}/scripts/lint-setup.mjs`;
const BASELINE_FILES = ['eslint.config.mjs', '.prettierrc.json', '.prettierignore', '.editorconfig', '.gitattributes'];

// Stands in for npm: adds the named packages to devDependencies and links this repository's copies.
const FAKE_NPM = `
import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const packages = ${JSON.stringify(join(repoRoot, 'node_modules'))};
const args = process.argv.slice(2);
appendFileSync(join(import.meta.dirname, 'npm.log'), JSON.stringify(args) + '\\n');

const manifest = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
const named = args.slice(1).filter((arg) => !arg.startsWith('-'));
for (const spec of named) {
  const at = spec.lastIndexOf('@');
  manifest.devDependencies = { ...manifest.devDependencies, [spec.slice(0, at)]: spec.slice(at + 1) };
}
if (named.length > 0) {
  writeFileSync('package.json', JSON.stringify(manifest, null, 2) + '\\n');
  writeFileSync('package-lock.json', '{ "lockfileVersion": 3 }\\n');
}
for (const name of Object.keys(manifest.devDependencies ?? {})) {
  const link = join('node_modules', name);
  if (existsSync(link)) continue;
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(join(packages, name), link, 'junction');
}
`;

const readRepo = (rel) => readFileSync(join(repoRoot, rel), 'utf8').replace(/\r\n/g, '\n');

// The lines of one `## <title>` section, or null when the text has no such heading.
function section(text, title) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trimEnd() === `## ${title}`);
  if (start === -1) return null;
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines.slice(start, end === -1 ? lines.length : end).join('\n');
}

// The text of the one fenced block below `## <file name>`, with a final newline.
function baselineBlock(baseline, file) {
  const body = section(baseline, file) ?? section(baseline, `\`${file}\``);
  assert.ok(body, `BASELINE.md must have the heading: ## ${file}`);
  const lines = body.split('\n');
  const fences = lines.flatMap((line, index) => (line.startsWith('```') ? [index] : []));
  assert.equal(fences.length, 2, `BASELINE.md must have exactly one fenced block for ${file}`);
  return `${lines.slice(fences[0] + 1, fences[1]).join('\n')}\n`;
}

function fakeNpmFolder() {
  const dir = mkdtempSync(join(tmpdir(), 'fake-npm-'));
  writeFileSync(join(dir, 'fake-npm.mjs'), FAKE_NPM);
  writeFileSync(join(dir, 'npm.cmd'), '@node "%~dp0fake-npm.mjs" %*\r\n');
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/fake-npm.mjs" "$@"\n');
  chmodSync(join(dir, 'npm'), 0o755);
  return dir;
}

// This process's environment with the fake npm first on the one path variable.
function envWith(folder) {
  const entries = Object.entries(process.env);
  const path = entries.find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
  const others = entries.filter(([name]) => name.toUpperCase() !== 'PATH');
  return { ...Object.fromEntries(others), PATH: `${folder}${delimiter}${path}` };
}

// Removes every link below `dir` itself, so that no cleanup can reach the linked packages.
function unlinkAll(dir) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) unlinkSync(dir);
  else if (stat?.isDirectory()) for (const name of readdirSync(dir)) unlinkAll(join(dir, name));
}

// A committed `node-esm` Project Repo without lint files.
function projectRepo() {
  const repo = tempRepo();
  for (const [key, value] of [
    ['user.name', 't'],
    ['user.email', 't@t'],
    ['commit.gpgsign', 'false'],
  ]) {
    const res = spawnSync('git', ['config', key, value], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
  }
  repo.write('AGENTS.md', 'Stack: node-esm\n');
  repo.write('package.json', '{ "name": "acme", "private": true }\n');
  repo.commit('init');
  return repo;
}

test('[R192-80] SKILL.md leads through setup and repair with the script, one question, and the stop line', () => {
  const skill = readRepo(SKILL_PATH);
  for (const title of ['Setup', 'Repair']) {
    const body = section(skill, title);
    assert.ok(body, `SKILL.md must have the heading: ## ${title}`);
    assert.ok(body.includes('scripts/lint-setup.mjs'), `## ${title} must name scripts/lint-setup.mjs`);
  }
  for (const needle of [
    'replace it with the baseline',
    'keep it',
    '--replace',
    '--keep eslint.config.mjs',
    '--prettier',
    '<file> needs a decision - rerun /eslint-node-esm',
  ]) {
    assert.ok(skill.includes(needle), `SKILL.md must contain: ${needle}`);
  }
  assert.match(skill, /\bstop\b/, 'SKILL.md must name the choice: stop');
  // `## Lint script` has exit codes of its own, so those of the setup script must stand outside it.
  const lintScript = section(skill, 'Lint script');
  assert.ok(lintScript, 'SKILL.md must keep the heading: ## Lint script');
  const rest = skill.replace(lintScript, '');
  for (const code of ['0', '1', '2', '3']) {
    assert.ok(rest.includes(`\`${code}\``), `SKILL.md must name the exit code \`${code}\` outside ## Lint script`);
  }
  assert.doesNotMatch(skill, /no guided setup/i);
});

test('[R192-81] SKILL.md links BASELINE.md, whose blocks are the texts that setup writes', () => {
  const skill = readRepo(SKILL_PATH);
  const stackLines = skill.split('\n').filter((line) => line.trimEnd() === '- **Lint stack:** node-esm');
  assert.equal(stackLines.length, 1, 'SKILL.md must have exactly one Lint stack line');
  assert.ok(!skill.includes('.github/skills/'), 'SKILL.md must not hold .github/skills/');
  assert.match(skill, /\]\((?:\.\/)?references\/BASELINE\.md\)/, 'SKILL.md must link references/BASELINE.md');
  assert.ok(existsSync(join(repoRoot, BASELINE_PATH)), `${BASELINE_PATH} must exist`);
  const baseline = readRepo(BASELINE_PATH);
  const blocks = BASELINE_FILES.map((file) => [file, baselineBlock(baseline, file)]);

  const repo = projectRepo();
  const npm = fakeNpmFolder();
  try {
    const res = spawnSync(process.execPath, [join(repoRoot, SETUP)], {
      cwd: repo.dir,
      env: envWith(npm),
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    for (const [file, block] of blocks) {
      const written = readFileSync(join(repo.dir, file), 'utf8').replace(/\r\n/g, '\n');
      assert.equal(written, block, `${file} must be its block in BASELINE.md`);
    }
  } finally {
    unlinkAll(join(repo.dir, 'node_modules'));
    repo.cleanup();
    rmSync(npm, { recursive: true, force: true });
  }
});
