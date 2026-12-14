import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/oracle-edit.mjs';
const PLAN_DIR = '.workflow/plans/demo';
const ASSERT = '  - assert: `^\\s*assert`';
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);
const CR = String.fromCharCode(0x000d);

const A = 'tests/acceptance/a.test.mjs';
const B = 'tests/acceptance/b.test.mjs';

const plan = (sha, oracle) => ['# Plan', '', '- Lane: standard', `- Tests locked: \`${sha}\``, oracle, ''].join('\n');
const phase = (cards) => ['# P04', '', ASSERT, '', ...cards].join('\n');

// A repo with `files` committed, then the plan and phase committed on top; returns the repo and its run helper.
function repoWith(files, oracle, phaseText) {
  const repo = tempRepo();
  for (const [rel, text] of Object.entries(files)) repo.write(rel, text);
  const sha = repo.commit('base');
  repo.write(`${PLAN_DIR}/plan.md`, plan(sha, oracle));
  repo.write(`${PLAN_DIR}/phase-04.md`, phaseText);
  repo.commit('plan');
  return repo;
}

const check = (repo) => repo.run(SCRIPT, ['check', 'demo', 'S02']);

test('[R147-21] an Acceptance tests field holding U+2028, U+2029, or a lone CR between two paths is read whole', () => {
  const cases = [
    ['U+2028', LS],
    ['U+2029', PS],
    ['lone CR', CR],
  ];
  for (const [name, sep] of cases) {
    const card = [
      '## S02 - Card',
      '',
      '- **Kind:** test-fix',
      '- **Scope:** regression',
      '- **Adds:** `R147-99`',
      `- **Acceptance tests:** \`${A}\`${sep}\`${B}\``,
      '',
    ].join('\n');
    const repo = repoWith(
      { 'README.md': 'demo\n', [A]: 'const x = 1;\nassert.ok(x);\n', [B]: 'const y = 1;\n' },
      '- Oracle: `tests/acceptance`',
      phase([card]),
    );
    try {
      repo.write(B, "const y = 1;\ntest('[R147-99] new case', () => {});\n");
      const res = check(repo);
      assert.deepEqual(
        { status: res.status, stdout: res.stdout, stderr: res.stderr },
        { status: 0, stdout: 'Oracle edit check: pass (regression)\n', stderr: '' },
        `separator ${name}`,
      );
    } finally {
      repo.cleanup();
    }
  }
});

test('[R147-22] a plan Oracle line holding U+2028 between two paths is read whole', () => {
  const one = 'tests/one/a.test.mjs';
  const two = 'tests/two/b.test.mjs';
  const card = [
    '## S02 - Card',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** fixture',
    `- **Acceptance tests:** \`${two}\``,
    '',
  ].join('\n');
  const repo = repoWith(
    { 'README.md': 'demo\n', [one]: 'const x = 1;\nassert.ok(x);\n', [two]: 'const y = 1;\nassert.ok(y);\n' },
    `- Oracle: ${LS}\`tests/one\`${LS}\`tests/two\``,
    phase([card]),
  );
  try {
    repo.write(two, 'const y = 2;\nassert.ok(y);\n');
    const res = check(repo);
    assert.deepEqual(
      { status: res.status, stdout: res.stdout, stderr: res.stderr },
      { status: 0, stdout: 'Oracle edit check: pass (fixture)\n', stderr: '' },
    );
  } finally {
    repo.cleanup();
  }
});

test('[R147-23] a ## S02 heading after U+2028 inside Card S01 prose does not start a Card', () => {
  const fake = [
    '## S01 - First',
    '',
    `- **Goal:** prose${LS}## S02 - fake`,
    '- **Kind:** build',
    '',
  ].join('\n');
  const real = [
    '## S02 - Real',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** fixture',
    `- **Acceptance tests:** \`${A}\``,
    '',
  ].join('\n');
  const repo = repoWith(
    { 'README.md': 'demo\n', [A]: 'const x = 1;\nassert.ok(x);\n', [B]: 'const y = 1;\n' },
    '- Oracle: `tests/acceptance`',
    phase([fake, real]),
  );
  try {
    repo.write(A, 'const x = 2;\nassert.ok(x);\n');
    repo.write(B, 'const y = 2;\n');
    const res = check(repo);
    assert.deepEqual(
      { status: res.status, stdout: res.stdout, stderr: res.stderr },
      { status: 1, stdout: `Oracle edit check: fail - ${B} outside the Card's Acceptance tests\n`, stderr: '' },
    );
  } finally {
    repo.cleanup();
  }
});
