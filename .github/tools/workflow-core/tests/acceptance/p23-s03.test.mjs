import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const script = join(repoRoot, '.github/skills/pull-work/scripts/fixture-leak.mjs');

const SPEC = '# Spec\n\n- The calculator adds numbers and prints the result.\n';
const ALICE = 'Alice Example total';

function put(dir, rel, text) {
  const p = join(dir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
}

function quoted(lits) {
  return lits.map((l, i) => `export const v${i} = ${JSON.stringify(l)};\n`).join('');
}

function run(dir, args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [script, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { code: r.status, lines: r.stdout.split(/\r?\n/).filter(Boolean) };
}

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'p23-s03-'));
  try {
    put(dir, 'spec.md', SPEC);
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const BASE = ['--spec', 'spec.md', '--tests', 'card/check.mjs'];

test('[R148-01] contract strings in the test and product code are not hits', () => {
  withDir((dir) => {
    const lits = ['--diff-filter=AMR', 'NODE_TEST_CONTEXT', 'reports/mutation.log', 'update failed: invalid-agent'];
    put(dir, 'card/check.mjs', quoted(lits));
    put(dir, 'src/gate.mjs', quoted(lits));
    const r = run(dir, [...BASE, '--src', 'src/gate.mjs']);
    assert.deepEqual(r.lines, ['fixture-leak: 0 hits']);
    assert.equal(r.code, 0);
  });
});

test('[R148-02] a non-contract synthetic literal in product code is a hit', () => {
  withDir((dir) => {
    put(dir, 'card/check.mjs', quoted([ALICE]));
    put(dir, 'src/total.mjs', `// total\nexport const label = ${JSON.stringify(ALICE)};\n`);
    const r = run(dir, [...BASE, '--src', 'src/total.mjs']);
    assert.deepEqual(r.lines, [`src/total.mjs:2: test literal "${ALICE}"`, 'fixture-leak: 1 hits']);
    assert.equal(r.code, 1);
  });
});

test('[R148-03] a literal in the named Card section is excluded, one in another section is not', () => {
  withDir((dir) => {
    put(dir, 'card/check.mjs', quoted([ALICE]));
    put(dir, 'src/total.mjs', `export const label = ${JSON.stringify(ALICE)};\n`);
    put(dir, 'phase-a.md', `# P1\n\n## S02 - first\n\n- Goal: print ${ALICE} on screen.\n\n## S03 - second\n\n- Goal: nothing here.\n`);
    put(dir, 'phase-b.md', `# P1\n\n## S02 - first\n\n- Goal: nothing here.\n\n## S03 - second\n\n- Goal: print ${ALICE} on screen.\n`);
    const inSection = run(dir, [...BASE, '--phase', 'phase-a.md', '--card', 'S02', '--src', 'src/total.mjs']);
    assert.deepEqual(inSection.lines, ['fixture-leak: 0 hits']);
    assert.equal(inSection.code, 0);
    const elsewhere = run(dir, [...BASE, '--phase', 'phase-b.md', '--card', 'S02', '--src', 'src/total.mjs']);
    assert.deepEqual(elsewhere.lines, [`src/total.mjs:1: test literal "${ALICE}"`, 'fixture-leak: 1 hits']);
    assert.equal(elsewhere.code, 1);
  });
});

test('[R148-04] test files in --src are skipped', () => {
  withDir((dir) => {
    put(dir, 'card/check.mjs', quoted([ALICE]));
    const body = quoted([ALICE]);
    put(dir, 'src/total.test.mjs', body);
    put(dir, 'tests/x.mjs', body);
    put(dir, 'src/__tests__/y.mjs', body);
    const r = run(dir, [...BASE, '--src', 'src/total.test.mjs', 'tests/x.mjs', 'src/__tests__/y.mjs']);
    assert.deepEqual(r.lines, ['fixture-leak: 0 hits']);
    assert.equal(r.code, 0);
  });
});

test('[R148-05] a literal that appears in the spec is not a hit', () => {
  withDir((dir) => {
    put(dir, 'spec.md', `${SPEC}\nThe label reads ${ALICE} for the sample.\n`);
    put(dir, 'card/check.mjs', quoted([ALICE]));
    put(dir, 'src/total.mjs', `export const label = ${JSON.stringify(ALICE)};\n`);
    const r = run(dir, [...BASE, '--src', 'src/total.mjs']);
    assert.deepEqual(r.lines, ['fixture-leak: 0 hits']);
    assert.equal(r.code, 0);
  });
});

test('[Q-contract-string-precision] one literal from each contract class is not a hit', () => {
  withDir((dir) => {
    const lits = ['git diff --name-only', 'a/b/c-path', 'stry' + 'ker.config.json', 'MUTATION_CONFIG_KEY', 'stop reason: missing card'];
    put(dir, 'card/check.mjs', quoted(lits));
    put(dir, 'src/shared.mjs', quoted(lits));
    const r = run(dir, [...BASE, '--src', 'src/shared.mjs']);
    assert.deepEqual(r.lines, ['fixture-leak: 0 hits']);
    assert.equal(r.code, 0);
  });
});
