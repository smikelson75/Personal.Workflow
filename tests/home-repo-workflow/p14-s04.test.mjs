import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const ADDON_DIR = 'language-addons/node-esm/stryker-node-esm';
const HELPER = `${ADDON_DIR}/scripts/mutation-config.mjs`;
const SKILL_PATH = `${ADDON_DIR}/SKILL.md`;
const FILE = 'mutation.workflow.json';
const DEFAULT_ARGS = ['--config', 'stryker.config.json'];

function setup(text) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules/\n');
  if (text !== null) repo.write(FILE, text);
  repo.commit('fixture');
  const path = join(repo.dir, FILE);
  const porcelain = () => spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' }).stdout;
  return { repo, path, porcelain };
}

function readParsed(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const NON_OBJECTS = [
  '{"addon": "stryker-node-esm", "waiverCap": 5,}',
  '[1, 2]',
  'null',
  '"x"',
];

test('[R167-01] adds addon and args, keeping waiverCap', () => {
  const { repo, path } = setup('{"addon": "none", "waiverCap": 5}');
  try {
    const res = repo.run(HELPER);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(readParsed(path), { addon: 'stryker-node-esm', args: DEFAULT_ARGS, waiverCap: 5 });
  } finally {
    repo.cleanup();
  }
});

test('[R167-02] replaces args in place, keeps other values and key order', () => {
  const { repo, path } = setup(
    '{"note": "x", "addon": "stryker-node-esm", "args": ["--config", "old.json"], "waiverCap": 0, "futureKey": {"a": 1}}',
  );
  try {
    const res = repo.run(HELPER);
    assert.equal(res.status, 0, res.stderr);
    const parsed = readParsed(path);
    assert.deepEqual(parsed.args, DEFAULT_ARGS);
    assert.equal(parsed.note, 'x');
    assert.equal(parsed.addon, 'stryker-node-esm');
    assert.equal(parsed.waiverCap, 0);
    assert.deepEqual(parsed.futureKey, { a: 1 });
    assert.deepEqual(Object.keys(parsed), ['note', 'addon', 'args', 'waiverCap', 'futureKey']);
  } finally {
    repo.cleanup();
  }
});

test('[R167-03] keeps a string waiverCap and leaves an already-right file byte-identical', () => {
  const first = setup('{"addon": "stryker-node-esm", "args": [], "waiverCap": "5"}');
  try {
    const res = first.repo.run(HELPER);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(readParsed(first.path).waiverCap, '5');
  } finally {
    first.repo.cleanup();
  }

  const odd = '{\t"addon":"stryker-node-esm",\n\n   "args" :["--config","stryker.config.json"],"waiverCap":   5 }';
  const second = setup(odd);
  try {
    const before = readFileSync(second.path);
    const res = second.repo.run(HELPER);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(Buffer.compare(before, readFileSync(second.path)) === 0, 'file must be byte-identical');
    assert.equal(second.porcelain(), '');
  } finally {
    second.repo.cleanup();
  }
});

test('[R167-04] creates the file from --config when absent', () => {
  const { repo, path } = setup(null);
  try {
    const res = repo.run(HELPER, ['--config', 'custom.json']);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(existsSync(path), 'file must be created');
    assert.deepEqual(readParsed(path), { addon: 'stryker-node-esm', args: ['--config', 'custom.json'] });
  } finally {
    repo.cleanup();
  }
});

test('[R167-05] a non-object file exits 3 with its text and one parse problem line, unchanged', () => {
  for (const text of NON_OBJECTS) {
    const { repo, path, porcelain } = setup(text);
    try {
      const before = readFileSync(path);
      assert.equal(porcelain(), '');
      const res = repo.run(HELPER);
      assert.equal(res.status, 3, `${text}: ${res.stderr}`);
      assert.ok(res.stdout.includes(text), `${text}: stdout must hold the file's text`);
      const problems = res.stdout.split(/\r?\n/).filter((l) => l.startsWith('parse problem: '));
      assert.equal(problems.length, 1, `${text}: exactly one parse problem line`);
      assert.ok(Buffer.compare(before, readFileSync(path)) === 0, `${text}: file must be unchanged`);
      assert.equal(porcelain(), '', `${text}: git status must be unchanged`);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R167-06] --replace writes a fresh object over a non-object file and still merges a valid one', () => {
  for (const text of NON_OBJECTS) {
    const { repo, path } = setup(text);
    try {
      const res = repo.run(HELPER, ['--replace']);
      assert.equal(res.status, 0, `${text}: ${res.stderr}`);
      assert.deepEqual(readParsed(path), { addon: 'stryker-node-esm', args: DEFAULT_ARGS }, text);
    } finally {
      repo.cleanup();
    }
  }
  const valid = setup('{"addon": "none", "waiverCap": 5}');
  try {
    const res = valid.repo.run(HELPER, ['--replace']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(readParsed(valid.path).waiverCap, 5);
  } finally {
    valid.repo.cleanup();
  }
});

test('[R167-07] SKILL.md names the helper, the replace-or-stop question, and the stop causes', () => {
  const skill = readFileSync(join(repoRoot, SKILL_PATH), 'utf8');
  const needles = [
    'scripts/mutation-config.mjs',
    '--replace',
    'replace mutation.workflow.json with {"addon": "stryker-node-esm", "args": [...]}',
    'keep it and stop',
    'mutation.workflow.json is not a JSON object - fix or delete it by hand, then rerun /stryker-node-esm',
    'is Developer-owned - edit mutation.workflow.json by hand',
  ];
  for (const needle of needles) {
    assert.ok(skill.includes(needle), `SKILL.md must contain: ${needle}`);
  }
});
