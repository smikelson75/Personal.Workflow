import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movedPaths, undoneCause, undoSubject, undoTarget } from '../../core/tools/skill-review/src/fix-undo-core.mjs';

const cause = (id, over = {}) => ({ id, part: 'planner', ...over });
const problem = (category, detail) => ({ problem: { category, detail } });

test('undoTarget names an unknown Cause', () => {
  assert.deepEqual(undoTarget({ causes: [cause('C1')] }, 'C2'), problem('unknown-cause', 'C2'));
});

test('a record without causes holds no Cause', () => {
  assert.deepEqual(undoTarget({}, 'C1'), problem('unknown-cause', 'C1'));
});

test('undoTarget names a Cause that has no commit left to revert', () => {
  for (const over of [
    {},
    { changeCommit: null, fixes: [] },
    { changeCommit: 'a', fixes: [{ commit: 'b' }], reverted: ['a', 'b'] },
  ]) {
    assert.deepEqual(undoTarget({ causes: [cause('C1', over)] }, 'C1'), problem('not-applied', 'C1'));
  }
});

test('undoTarget takes the changeCommit before the fixes', () => {
  const own = cause('C1', { changeCommit: 'a', fixes: [{ commit: 'b' }] });
  assert.deepEqual(undoTarget({ causes: [own] }, 'C1'), { cause: own, sha: 'a' });
});

test('a reverted changeCommit gives way to an older commit in fixes', () => {
  const own = cause('C1', { changeCommit: 'b', fixes: [{ commit: 'a' }, { commit: 'b' }], reverted: ['b'] });
  assert.equal(undoTarget({ causes: [own] }, 'C1').sha, 'a');
});

test('undoTarget takes the newest of two fixes', () => {
  const own = cause('C1', { fixes: [{ commit: 'a' }, { commit: 'b' }] });
  assert.equal(undoTarget({ causes: [own] }, 'C1').sha, 'b');
});

test('undoTarget refuses a commit that another Cause holds in any of the three places', () => {
  for (const over of [{ changeCommit: 'a' }, { fixes: [{ commit: 'a' }] }, { applied: [{ commit: 'a' }] }]) {
    const record = { causes: [cause('C1', { changeCommit: 'a' }), cause('C2', over)] };
    assert.deepEqual(undoTarget(record, 'C1'), problem('shared-commit', 'a is shared with C2'));
  }
});

test('undoTarget lists the holders in number order, C100 after C99', () => {
  const record = {
    causes: ['C100', 'C1', 'C99'].map((id) => cause(id, { changeCommit: 'a' })),
  };
  assert.deepEqual(undoTarget(record, 'C1'), problem('shared-commit', 'a is shared with C99, C100'));
});

test('undoSubject replaces each space of the part', () => {
  assert.equal(undoSubject(cause('C7', { part: 'plan work now' })), 'revert(plan-work-now): undo C7');
});

test('undoneCause confirms the Cause and adds the commit to reverted, without changing the input', () => {
  const own = cause('C1', {
    state: 'fixed',
    changeCommit: 'b',
    trackerCommitAt: 'then',
    confidence: 'high',
    dismissed: 'yes',
    chances: ['one'],
    reverted: ['a'],
  });
  const before = structuredClone(own);
  assert.deepEqual(undoneCause(own, 'b'), {
    id: 'C1',
    part: 'planner',
    state: 'confirmed',
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    dismissed: null,
    chances: [],
    reverted: ['a', 'b'],
  });
  assert.deepEqual(own, before);
});

test('undoneCause starts reverted when the Cause has none', () => {
  assert.deepEqual(undoneCause(cause('C1'), 'a').reverted, ['a']);
});

const file = (path, status = 'M') => ({ status, path, oldBlob: 'o', newBlob: 'n' });

test('movedPaths merges a modified .github file at its path under core', () => {
  const changed = file('.github/skills/a.md');
  assert.deepEqual(movedPaths([changed], ['core/skills/a.md'], false), {
    merges: [{ file: changed, headPath: 'core/skills/a.md' }],
    conflicts: [],
  });
});

test('movedPaths keeps a path outside .github', () => {
  const changed = file('docs/.github/a.md');
  assert.deepEqual(movedPaths([changed], ['docs/.github/a.md'], false).merges, [
    { file: changed, headPath: 'docs/.github/a.md' },
  ]);
});

test('movedPaths names every file that is not modified, in the order of the files', () => {
  const files = [file('.github/z', 'A'), file('b', 'D'), file('a', 'T')];
  assert.deepEqual(movedPaths(files, ['core/z', 'a'], false), { merges: [], conflicts: ['core/z', 'b', 'a'] });
});

test('movedPaths names the present path of a file that is not at HEAD', () => {
  assert.deepEqual(movedPaths([file('.github/gone')], [], false), { merges: [], conflicts: ['core/gone'] });
});

test('movedPaths ignores letter case only when told to, and the first HEAD name wins', () => {
  const changed = file('.github/Skill.md');
  const headNames = ['core/skill.md', 'core/SKILL.md'];
  assert.deepEqual(movedPaths([changed], headNames, true), {
    merges: [{ file: changed, headPath: 'core/skill.md' }],
    conflicts: [],
  });
  assert.deepEqual(movedPaths([changed], headNames, false), { merges: [], conflicts: ['core/Skill.md'] });
});

test('a Cause that holds only other commits, or none, is no holder', () => {
  const own = cause('C1', { changeCommit: 'a' });
  const others = [
    cause('C2'),
    cause('C3', { changeCommit: 'b', fixes: [{ commit: 'c' }], applied: [{ commit: 'd' }] }),
  ];
  assert.deepEqual(undoTarget({ causes: [own, ...others] }, 'C1'), { cause: own, sha: 'a' });
});

test('one matching fix among several makes a Cause a holder', () => {
  const record = {
    causes: [cause('C1', { changeCommit: 'a' }), cause('C2', { fixes: [{ commit: 'b' }, { commit: 'a' }] })],
  };
  assert.deepEqual(undoTarget(record, 'C1'), problem('shared-commit', 'a is shared with C2'));
});

test('paths that differ in more than letter case stay different', () => {
  assert.deepEqual(movedPaths([file('.github/strasse.md')], ['core/straße.md'], true), {
    merges: [],
    conflicts: ['core/strasse.md'],
  });
});
