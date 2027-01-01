import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, planReport, subjectOf } from '../../core/tools/skill-review/src/fix-plan-core.mjs';

const cause = (id, over = {}) => ({
  id,
  state: 'confirmed',
  outcome: 'part change',
  impact: 'High',
  part: 'work planner',
  step: 'Plan',
  description: 'The step is vague.',
  observations: ['O1'],
  ...over,
});

const pick = (id, over = {}) => ({
  cause: id,
  files: ['core/a.md'],
  change: 'Name the step.',
  confidence: 60,
  other: 'the input was unclear',
  canGoWrong: [{ behavior: 'Text grows.', impact: 'Low', outcome: 'More tokens.' }],
  canGoRight: 'Fewer misses.',
  type: 'fix',
  subject: 'name the step',
  ...over,
});

const gapPick = (id, over = {}) => pick(id, { confidence: undefined, other: undefined, ...over });

const recordOf = (causes = [cause('C1'), cause('C2', { impact: 'Critical' })], observations = []) => ({
  causes,
  observations,
});

const textOf = (...picks) => JSON.stringify({ picks });
const problemOf = (over, record = recordOf()) => checkPlan(textOf(pick('C1', over)), record).problem;
const words = (n) => `${Array.from({ length: n }, () => 'word').join(' ')}.`;

test('checkPlan refuses a text that is null or no JSON', () => {
  const problem = 'plan: not a readable JSON file';
  assert.deepEqual(checkPlan(null, recordOf()), { problem });
  assert.deepEqual(checkPlan('{', recordOf()), { problem });
});

test('checkPlan needs a non-empty list of object picks', () => {
  for (const text of ['null', '{}', '{"picks":[]}', '{"picks":{}}']) {
    assert.deepEqual(checkPlan(text, recordOf()), { problem: 'plan: picks must be a non-empty list' });
  }
  for (const entry of [null, 'C1', []]) {
    assert.equal(checkPlan(textOf(entry), recordOf()).problem, 'picks.1: must be an object');
  }
});

test('checkPlan returns the checked picks', () => {
  assert.deepEqual(checkPlan(textOf(pick('C1')), recordOf()), { picks: [pick('C1')] });
});

test('checkPlan refuses a Cause that is not offered or is listed twice', () => {
  assert.equal(problemOf({ cause: 'C9' }), 'picks.1.cause: not an offered Cause');
  assert.equal(checkPlan(textOf(pick('C1'), pick('C1')), recordOf()).problem, 'picks.2.cause: C1 is listed twice');
});

test('checkPlan names the failing field', () => {
  const wrong = { behavior: 'a', impact: 'Low', outcome: 'b' };
  const cases = [
    [{ files: [] }, 'files: needs at least one path'],
    [{ files: 'a' }, 'files: needs at least one path'],
    [{ files: ['a', ' '] }, 'files.2: must be a path'],
    [{ files: ['a\nb'] }, 'files.1: must be one line'],
    [{ files: ['a\\b'] }, 'files.1: use / between folders, not \\'],
    [{ files: ['/a'] }, 'files.1: must be relative to the repo'],
    [{ files: ['C:/a'] }, 'files.1: must be relative to the repo'],
    [{ files: ['a/../b'] }, 'files.1: must not contain an empty, ., or .. folder name'],
    [
      { files: ['.Claude/a'] },
      'files.1: must not be under .github/, .claude/, or .codex/; Workflow Core source is in core/',
    ],
    [{ change: '' }, 'change: must be text'],
    [{ change: 'a\nb' }, 'change: must be one line'],
    [{ confidence: 101 }, 'confidence: must be a whole number from 0 to 100'],
    [{ confidence: -1 }, 'confidence: must be a whole number from 0 to 100'],
    [{ confidence: 1.5 }, 'confidence: must be a whole number from 0 to 100'],
    [{ other: ' ' }, 'other: must be text'],
    [{ other: 'a\rb' }, 'other: must be one line'],
    [{ canGoWrong: [] }, 'canGoWrong: needs at least one outcome'],
    [{ canGoWrong: ['a'] }, 'canGoWrong.1: must be an object'],
    [{ canGoWrong: [{ ...wrong, behavior: '' }] }, 'canGoWrong.1.behavior: must be text'],
    [{ canGoWrong: [{ ...wrong, impact: 'Big' }] }, 'canGoWrong.1.impact: must be one of Critical, High, Medium, Low'],
    [{ canGoWrong: [{ ...wrong, outcome: '' }] }, 'canGoWrong.1.outcome: must be text'],
    [{ canGoWrong: [{ ...wrong, behavior: 'a\nb' }] }, 'canGoWrong.1.behavior: must be one line'],
    [{ canGoWrong: [{ ...wrong, outcome: 'a\nb' }] }, 'canGoWrong.1.outcome: must be one line'],
    [{ canGoRight: '' }, 'canGoRight: must be text'],
    [{ canGoRight: 'a\nb' }, 'canGoRight: must be one line'],
    [{ type: 'wip' }, 'type: must be one of build, chore, ci, docs, feat, fix, perf, refactor, revert, style, test'],
    [{ subject: 'Name it' }, 'subject: must start lowercase and must not end in a period'],
    [{ subject: 'name it.' }, 'subject: must start lowercase and must not end in a period'],
    [{ subject: 'name\nit' }, 'subject: must be one line'],
  ];
  for (const [over, problem] of cases) assert.equal(problemOf(over), `picks.1.${problem}`);
});

test('checkPlan allows no confidence and no other on a question gap pick', () => {
  const record = recordOf([cause('C1', { gapArea: 'scope' })]);
  const problem = 'picks.1.confidence: a question gap pick has no confidence or other';
  assert.deepEqual(checkPlan(textOf(gapPick('C1')), record).problem, undefined);
  assert.equal(problemOf({ other: undefined }, record), problem);
  assert.equal(problemOf({ confidence: undefined }, record), problem);
});

test('checkPlan with only skips the broken entries of other Causes', () => {
  const text = textOf(null, pick('C2', { change: '' }), pick('C1'));
  assert.deepEqual(checkPlan(text, recordOf(), 'C1'), { picks: [pick('C1')] });
  assert.equal(checkPlan(text, recordOf(), 'C2').problem, 'picks.2.change: must be text');
});

test('subjectOf joins the words of the part and names the Cause', () => {
  assert.equal(subjectOf(pick('C1'), cause('C1')), 'fix(work-planner): name the step (C1)');
});

test('checkPlan limits the commit header to 100 characters', () => {
  const room = 100 - subjectOf(pick('C1', { subject: '' }), cause('C1')).length;
  assert.equal(problemOf({ subject: 'a'.repeat(room) }), undefined);
  assert.equal(
    problemOf({ subject: 'a'.repeat(room + 1) }),
    'picks.1.subject: the header is 101 characters, limit 100',
  );
});

test('planReport gives one line and code 1 for a problem', () => {
  assert.deepEqual(planReport(null, recordOf()), {
    lines: ['fix-cause: plan-invalid: plan: not a readable JSON file'],
    code: 1,
  });
});

test('planReport prints the blocks in the order the Causes are offered, one empty line between', () => {
  const { lines, code } = planReport(textOf(pick('C1'), pick('C2')), recordOf());
  assert.equal(code, 0);
  assert.deepEqual(
    lines.filter((l) => l === '' || /^C\d$/.test(l)),
    ['C2', '', 'C1'],
  );
  assert.deepEqual(lines.slice(lines.indexOf('') + 1), [
    'C1',
    'Part: core/a.md - Step "Plan"',
    'Change: Name the step.',
    'Cause: C1, High, 1 Observations: The step is vague.',
    'Confidence: 60% that work planner step "Plan" causes this. The other 40%: the input was unclear.',
    'Track record: none yet',
    'Can go wrong: Text grows. - Low: More tokens.',
    'Can go right: Fewer misses.',
  ]);
});

const trackLine = (causes, over) =>
  planReport(textOf(pick('C1', over)), recordOf(causes)).lines.find((l) => l.startsWith('Track record'));

test('the track record ignores a fix outside applied', () => {
  const fixes = [{ commit: 'a', result: 'improved', confidence: 60 }];
  assert.equal(trackLine([cause('C1', { fixes })]), 'Track record: none yet');
});

test('the track record counts within 20 points and not at 21', () => {
  const fixes = [
    { commit: 'a', result: 'improved', confidence: 40 },
    { commit: 'b', result: 'unchanged', confidence: 80 },
    { commit: 'c', result: 'improved', confidence: 39 },
    { commit: 'd', result: 'unchanged', confidence: 81 },
  ];
  const applied = fixes.map(({ commit }) => ({ commit }));
  assert.equal(
    trackLine([cause('C1', { fixes, applied })]),
    'Track record: 2 improved, 2 unchanged; within 20 points of 60%: 1 improved, 1 unchanged',
  );
});

test('the Correlation line names the asking skill, or an unknown skill', () => {
  const causes = [cause('C1', { gapArea: 'scope' })];
  const line = (observations) =>
    planReport(textOf(gapPick('C1')), recordOf(causes, observations)).lines.find((l) => l.startsWith('Correlation'));
  const start = 'Correlation: 1 requirements misses in Area scope followed questions from';
  assert.equal(line([{ id: 'O1', askingSkill: 'grill' }]), `${start} grill; the questions may not cause them.`);
  assert.equal(
    line([{ id: 'O2', askingSkill: 'grill' }]),
    `${start} an unknown skill; the questions may not cause them.`,
  );
});

const steOf = (over, description) => {
  const record = recordOf([cause('C1', description === undefined ? {} : { description })]);
  const { lines, code } = planReport(textOf(pick('C1', over)), record);
  return { details: lines.filter((l) => l.startsWith('- ')), code, lines };
};

test('each STE word limit passes at its value and fails one over', () => {
  const wrong = (behavior, outcome) => [{ behavior, impact: 'Low', outcome }];
  // The `other` sentence gets three words in front: "The other 40%:".
  const fields = [
    ['change', 25, (n) => steOf({ change: words(n) })],
    ['cause description', 25, (n) => steOf({}, words(n))],
    ['other', 25, (n) => steOf({ other: words(n - 3) })],
    ['canGoWrong.1.behavior', 25, (n) => steOf({ canGoWrong: wrong(words(n), 'b') })],
    ['canGoWrong.1.outcome', 20, (n) => steOf({ canGoWrong: wrong('a', words(n)) })],
    ['canGoRight', 25, (n) => steOf({ canGoRight: words(n) })],
  ];
  for (const [name, limit, run] of fields) {
    assert.equal(run(limit).code, 0, name);
    const over = run(limit + 1);
    assert.equal(over.code, 1, name);
    assert.deepEqual(over.details, [`- picks.1.${name}: ${limit + 1} words, limit ${limit}`]);
  }
});

test('the STE sentence limit passes at 6 and fails at 7, with the notice after an empty line', () => {
  const sentences = (n) => Array.from({ length: n }, (_, i) => `Step ${i}.`).join(' ');
  assert.equal(steOf({ change: sentences(6) }).code, 0);
  const over = steOf({ change: sentences(7) });
  assert.equal(over.code, 1);
  assert.deepEqual(over.lines.slice(-3), [
    '',
    'notice: ste-check-failed: 1 sentences',
    '- picks.1.change: 7 sentences, limit 6',
  ]);
});

test('checkPlan accepts a relative path with a colon after a folder', () => {
  assert.equal(problemOf({ files: ['core/a:b.md'] }), undefined);
});

test('checkPlan refuses every empty or dot folder name', () => {
  const problem = 'picks.1.files.1: must not contain an empty, ., or .. folder name';
  for (const file of ['a//b', 'a/', './a', 'a/./b', '../a']) assert.equal(problemOf({ files: [file] }), problem, file);
});

test('checkPlan accepts the confidence limits 0 and 100', () => {
  assert.equal(problemOf({ confidence: 0 }), undefined);
  assert.equal(problemOf({ confidence: 100 }), undefined);
});

test('checkPlan throws an error that is no plan problem', () => {
  assert.throws(() => checkPlan(textOf(pick('C1')), { causes: [null] }), TypeError);
});

test('a fix of a Cause with nothing applied is not in the track record', () => {
  assert.equal(trackLine([cause('C1', { fixes: [{ result: 'improved' }] })]), 'Track record: none yet');
});

test('a question gap pick gets a track record without the near-confidence part', () => {
  const fixes = [{ commit: 'a', result: 'improved', confidence: 60 }];
  const causes = [cause('C1', { gapArea: 'scope', fixes, applied: [{ commit: 'a' }] })];
  const { lines } = planReport(textOf(gapPick('C1')), recordOf(causes));
  assert.ok(lines.includes('Track record: 1 improved, 0 unchanged'));
});

test('a fix with no numeric confidence is never within 20 points', () => {
  const fixes = [{ commit: 'a', result: 'improved', confidence: null }];
  assert.equal(
    trackLine([cause('C1', { fixes, applied: [{ commit: 'a' }] })], { confidence: 10 }),
    'Track record: 1 improved, 0 unchanged; within 20 points of 10%: 0 improved, 0 unchanged',
  );
});

test('the other sentence is trimmed, keeps inner periods, and ends in one period', () => {
  const { lines } = planReport(textOf(pick('C1', { other: ' core/a.md was unclear.. ' })), recordOf());
  const line = lines.find((l) => l.startsWith('Confidence'));
  assert.ok(line.endsWith('The other 40%: core/a.md was unclear.'), line);
});

test('a Cause without Observations or description prints zero and no description', () => {
  const causes = [cause('C1', { observations: undefined, description: undefined })];
  const { lines, code } = planReport(textOf(pick('C1')), recordOf(causes));
  assert.equal(code, 0);
  assert.ok(lines.includes('Cause: C1, High, 0 Observations: '));
});

test('a question gap Cause without Observations, in a record without them, names an unknown skill', () => {
  const causes = [cause('C1', { gapArea: 'scope', observations: undefined })];
  const { lines } = planReport(textOf(gapPick('C1')), { causes });
  assert.ok(
    lines.includes(
      'Correlation: 0 requirements misses in Area scope followed questions from an unknown skill; the questions may not cause them.',
    ),
  );
});
