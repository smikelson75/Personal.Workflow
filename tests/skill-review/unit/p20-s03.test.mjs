// Locked unit suite for the cases of P12 S08 and P16 S08 that prove only which commit an undo takes, how the Cause is
// set back, or which path conflicts. The commits are fixed texts in place of those of a temporary repository.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const core = await import('../../../core/tools/skill-review/src/fix-undo-core.mjs').catch(() => ({}));

const FIXED_AT = '2026-11-29T09:00:00.000Z';

// Moved from p12-s08.test.mjs.
function cause(id, fields = {}) {
  return {
    id,
    part: 'pull-work',
    step: 'Dispatch',
    description: 'The step does not name the Card to dispatch.',
    state: 'confirmed',
    impact: 'High',
    observations: [],
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'A check cannot find this.',
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
    ...fields,
  };
}

const changed = (sha) => ({
  state: 'changed',
  changeCommit: sha,
  confidence: 70,
  applied: [{ commit: sha, at: FIXED_AT }],
});

const settled = (commit, result) => ({ commit, confidence: 70, result, settledAt: FIXED_AT });

// Asserts the record fields an undone Cause holds.
function assertUndone(c, sha) {
  assert.equal(c.state, 'confirmed');
  assert.equal(c.changeCommit, null);
  assert.equal(c.trackerCommitAt, null);
  assert.equal(c.confidence, null);
  assert.equal(c.dismissed, null);
  assert.deepEqual(c.chances, []);
  assert.deepEqual(c.reverted, [sha]);
}

// The undo of `id`: the commit it takes, the subject of its revert commit, and the Cause it leaves.
function undo(record, id) {
  const target = core.undoTarget(record, id);
  assert.equal(target.problem, undefined);
  const subject = core.undoSubject(target.cause);
  const undone = core.undoneCause(target.cause, target.sha);
  return { id: target.cause.id, sha: target.sha, subject, undone };
}

test('[R72-09] an undo takes a commit that only fixes[] holds after an unchanged result', () => {
  const older = 'a1b2c3d';
  const newer = 'b2c3d4e';
  const fixes = [settled(older, 'unchanged'), settled(newer, 'unchanged')];
  const record = {
    causes: [
      cause('C03', {
        state: 'confirmed',
        fixes,
        applied: [
          { commit: older, at: FIXED_AT },
          { commit: newer, at: FIXED_AT },
        ],
      }),
    ],
  };
  const fixesBefore = structuredClone(fixes);

  const res = undo(record, 'C03');

  assert.equal(res.id, 'C03');
  assert.equal(res.sha, newer);
  assert.equal(res.subject, 'revert(pull-work): undo C03');
  assertUndone(res.undone, newer);
  assert.deepEqual(res.undone.fixes, fixesBefore);
});

test('[R72-10] an undo takes the commit of an improved Cause and confirms it', () => {
  const sha = 'a1b2c3d';
  const chance = (n) => ({ conversation: `Claude Code:clean-${n}`, answer: 'no', at: FIXED_AT });
  const fixes = [settled(sha, 'improved')];
  const record = {
    causes: [
      cause('C03', {
        ...changed(sha),
        part: 'code review',
        state: 'improved',
        chances: [chance(1), chance(2)],
        fixes,
      }),
    ],
  };
  const fixesBefore = structuredClone(fixes);

  const res = undo(record, 'C03');

  assert.equal(res.sha, sha);
  assert.equal(res.subject, 'revert(code-review): undo C03');
  assertUndone(res.undone, sha);
  assert.deepEqual(res.undone.fixes, fixesBefore);
});

test('[R72-19] a commit held only in fixes[] of a dismissed Cause is shared', () => {
  const sha = 'a1b2c3d';
  const record = {
    causes: [
      cause('C03', changed(sha)),
      cause('C05', {
        step: 'Report',
        state: 'dismissed',
        dismissed: { reason: 'model habit', name: 'one model' },
        fixes: [settled(sha, 'unchanged')],
      }),
    ],
  };
  const before = structuredClone(record);

  const target = core.undoTarget(record, 'C03');

  assert.deepEqual(target, { problem: { category: 'shared-commit', detail: `${sha} is shared with C05` } });
  assert.deepEqual(record, before);
});

test('[R72-21] an undo takes the latest own commit when an earlier one is shared', () => {
  const shared = 'a1b2c3d';
  const own = 'b2c3d4e';
  const record = {
    causes: [
      cause('C03', {
        ...changed(own),
        fixes: [settled(shared, 'unchanged')],
        applied: [
          { commit: shared, at: FIXED_AT },
          { commit: own, at: FIXED_AT },
        ],
      }),
      cause('C05', { step: 'Brief', fixes: [settled(shared, 'unchanged')] }),
    ],
  };
  const c05Before = structuredClone(record.causes[1]);

  const res = undo(record, 'C03');

  assert.equal(res.sha, own);
  assert.equal(res.subject, 'revert(pull-work): undo C03');
  assertUndone(res.undone, own);
  assert.deepEqual(record.causes[1], c05Before);
});

// Moved from p16-s08.test.mjs. The files at HEAD after the move to `core/`.
const HEAD_NAMES = [
  'core/skills/brain-storm/SKILL.md',
  'core/skills/pull-work/SKILL.md',
  'core/tools/workflow-check/bin/workflow-check.mjs',
  'core/tools/workflow-check/tests/stub.test.mjs',
  'core/tools/workflow-core/tests/stub.test.mjs',
  'language-addons/node/SKILL.md',
  'language-addons/node/harness/SKILL.md',
  'scripts/update-home.mjs',
  'tests/stub.test.mjs',
];

test('[R72-24] a file that the change commit added is a conflict at its path under core/', () => {
  const added = {
    status: 'A',
    path: '.github/skills/pull-work/references/WAIT.md',
    oldBlob: '0000000',
    newBlob: 'c3d4e5f',
  };
  const headNames = [...HEAD_NAMES, 'core/skills/pull-work/references/WAIT.md'];

  const res = core.movedPaths([added], headNames, false);

  assert.deepEqual(res, { merges: [], conflicts: ['core/skills/pull-work/references/WAIT.md'] });
});

test('[R72-29] a changed file that a later commit deleted is a conflict', () => {
  const modified = {
    status: 'M',
    path: '.github/skills/pull-work/SKILL.md',
    oldBlob: 'c3d4e5f',
    newBlob: 'd4e5f6a',
  };
  const headNames = HEAD_NAMES.filter((name) => name !== 'core/skills/pull-work/SKILL.md');

  const res = core.movedPaths([modified], headNames, false);

  assert.deepEqual(res, { merges: [], conflicts: ['core/skills/pull-work/SKILL.md'] });
});
