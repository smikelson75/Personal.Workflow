import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const CARD_CHECK = '.github/skills/pull-work/scripts/card-check.mjs';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';

const outLines = (text) => {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
};

const phaseText = [
  '# P01 - Core',
  '',
  '- **Outcome:** Demo works',
  '- **Covers:** R1',
  '- **Invariants:** none',
  '- **Harness:**',
  '  - run: `node --test`',
  '  - tag: `[R1-01]`',
  '  - count: `pass`',
  '  - assert: `assert`',
  '- **Gate:**',
  '  - suite: `node --test "tests/unit/*.test.mjs"`',
  '  - traceability: `node trace.mjs R1`',
  '  - lock: `git diff --exit-code HEAD -- tests/acceptance`',
  '  - mutation: fake-mut (fake-stack)',
  '',
  '## S01 - First slice',
  '',
  '- **Kind:** build',
  '- **Goal:** Change src/a.mjs',
  '- **Depends on:** none',
  '- **Tier:** junior',
  '- **Review:** none',
  '- **Files:** edit `src/a.mjs`',
  '- **Done when:** `node --test "tests/unit/*.test.mjs"` exits 0',
  '',
].join('\n');

const planText = (baseSha) =>
  [
    '# Demo plan',
    '',
    '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
    '- Lane: standard',
    '- Next: gate P01',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P01 slices',
    '',
    '| Card | Title | Status |',
    '| --- | --- | --- |',
    '| S01 | First slice | in progress |',
    '',
  ].join('\n');

// A Waiver File valid under R157: 7 keys in order, repo-relative file, one occurrence, approved by the Developer.
const waiverText = (reason) =>
  `${JSON.stringify(
    {
      waivers: [
        {
          file: 'src/a.mjs',
          mutator: 'Arith',
          source: '  return a + b;',
          diff: 'a + b -> a - b',
          occurrences: [1],
          reason,
          approvedBy: 'developer',
        },
      ],
    },
    null,
    2,
  )}\n`;

function setup() {
  const repo = tempRepo();
  repo.write('src/a.mjs', 'export function add(a, b) {\n  return a + b;\n}\n');
  repo.write('tests/acceptance/demo.test.mjs', '// locked\n');
  repo.write(WAIVER_FILE, waiverText('same result for every input'));
  const baseSha = repo.commit('base');
  repo.write(PLAN_FILE, planText(baseSha));
  repo.write(PHASE_FILE, phaseText);
  repo.commit('phase setup');
  return repo;
}

test('[R157-07] card-check fails a Card that changed the Waiver File outside its Files and --revert restores it to HEAD', () => {
  const repo = setup();
  try {
    const waiverHead = readFileSync(join(repo.dir, WAIVER_FILE), 'utf8');
    repo.write('src/a.mjs', 'export function add(a, b) {\n  return b + a;\n}\n');
    repo.write(WAIVER_FILE, waiverText('changed by the Card'));

    const check = repo.run(CARD_CHECK, ['demo', 'S01']);
    assert.equal(check.status, 1, `check: exit ${check.status}, stdout: ${check.stdout}, stderr: ${check.stderr}`);
    assert.deepEqual(outLines(check.stdout), [`outside Files: ${WAIVER_FILE}`]);

    const revert = repo.run(CARD_CHECK, ['demo', 'S01', '--revert']);
    assert.equal(revert.status, 0, `revert: exit ${revert.status}, stderr: ${revert.stderr}`);
    assert.ok(outLines(revert.stdout).includes(`reverted: ${WAIVER_FILE}`), revert.stdout);
    assert.equal(readFileSync(join(repo.dir, WAIVER_FILE), 'utf8'), waiverHead);
  } finally {
    repo.cleanup();
  }
});
