import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/pull-work/scripts/review-round.mjs');
const USAGE = 'usage: node review-round.mjs <status <slug> <PNN>|open <slug> <PNN> <findings>>';

const baseCards = [
  '## S01 - Totals',
  '## S02 - Tax',
  '## S03 - Format',
  '## S04 - Discounts',
  '## S05 - Rounding',
  '## S06 - Report',
]
  .map((t) => `${t}\n\n- **Kind:** build\n- **Goal:** do the thing\n`)
  .join('\n');

const fix = (id, round, cls, sha = 'abc1234') =>
  `## ${id} - Review round ${round} fix: ${cls}\n\n- **Kind:** fix\n` + (sha ? `- **Pre-fix:** ${sha}\n` : '');

const phase = (...extra) => `# P04 - phase\n\n- **Outcome:** calc works\n\n${baseCards}\n${extra.join('\n')}`;

function withRepo(phaseText, fn) {
  const repo = tempRepo();
  try {
    if (phaseText !== null) repo.write('.workflow/plans/calc/phase-04.md', phaseText);
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function run(repo, args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, encoding: 'utf8', env });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

const outLines = (res) => res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
const all = (res) => `${res.stdout}\n${res.stderr}`;

test('[R146-01] status with no Review round Card prints exactly Review: sweep', () => {
  withRepo(phase(), (repo) => {
    const res = run(repo, ['status', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.equal(res.stdout.trim(), 'Review: sweep');
  });
});

test('[R146-02] status with one round 1 fix Card prints refix with its Pre-fix and round 1 of 5', () => {
  withRepo(phase(fix('S07', 1, 'unquoted spawn path', '1a2b3c4')), (repo) => {
    const res = run(repo, ['status', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(outLines(res), ['Review: refix 1a2b3c4', 'Review round: 1 of 5']);
  });
});

test('[R146-03] open after round 3 fix Cards prints Review round: 4 of 5', () => {
  const text = phase(fix('S07', 1, 'a', 'aaa1111'), fix('S08', 2, 'b', 'bbb2222'), fix('S09', 3, 'c', 'ccc3333'));
  withRepo(text, (repo) => {
    const res = run(repo, ['open', 'calc', 'P04', '2']);
    assert.equal(res.status, 0, all(res));
    assert.equal(res.stdout.trim(), 'Review round: 4 of 5');
  });
});

test('[R146-04] a Review stopped Card resets the window: status is sweep and open starts round 1', () => {
  const text = phase(
    fix('S07', 1, 'a', 'aaa1111'),
    fix('S08', 2, 'b', 'bbb2222'),
    '## S09 - Review stopped: weakened-assertion\n\n- **Kind:** stop\n',
  );
  withRepo(text, (repo) => {
    const status = run(repo, ['status', 'calc', 'P04']);
    assert.equal(status.status, 0, all(status));
    assert.equal(status.stdout.trim(), 'Review: sweep');
    const open = run(repo, ['open', 'calc', 'P04', '1']);
    assert.equal(open.status, 0, all(open));
    assert.equal(open.stdout.trim(), 'Review round: 1 of 5');
  });
});

test('[R146-05] a round Card with no Pre-fix line exits 3 with Review round stopped: round 1 has no Pre-fix', () => {
  withRepo(phase(fix('S07', 1, 'a', null)), (repo) => {
    const res = run(repo, ['status', 'calc', 'P04']);
    assert.equal(res.status, 3, all(res));
    assert.equal(res.stdout.trim(), 'Review round stopped: round 1 has no Pre-fix');
  });
});

test('[R146-06] open without a findings count or with 0 exits 2 with usage; a missing phase file exits 3', () => {
  withRepo(phase(), (repo) => {
    for (const args of [
      ['open', 'calc', 'P04'],
      ['open', 'calc', 'P04', '0'],
    ]) {
      const res = run(repo, args);
      assert.equal(res.status, 2, all(res));
      assert.ok(res.stderr.includes(USAGE), res.stderr);
    }
    const missing = run(repo, ['status', 'calc', 'P09']);
    assert.equal(missing.status, 3, all(missing));
    assert.equal(missing.stdout.trim(), 'Review round stopped: missing .workflow/plans/calc/phase-09.md');
  });
});

test('[Q-bounded-autonomy] open after 5 fix rounds exits 5 with a Stall line and 2 findings remaining', () => {
  const text = phase(
    fix('S07', 1, 'a', 'aaa1111'),
    fix('S08', 2, 'b', 'bbb2222'),
    fix('S09', 3, 'c', 'ccc3333'),
    fix('S10', 4, 'd', 'ddd4444'),
    fix('S11', 5, 'e', 'eee5555'),
  );
  withRepo(text, (repo) => {
    const res = run(repo, ['open', 'calc', 'P04', '2']);
    assert.equal(res.status, 5, all(res));
    assert.equal(res.stdout.trim(), 'Stall: review did not converge after 5 fix rounds - 2 findings remain');
  });
});
