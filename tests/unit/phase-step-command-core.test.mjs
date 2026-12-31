import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phaseStepCommand } from '../../core/skills/pull-work/scripts/phase-step-command-core.mjs';

const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const USAGE = 'usage: node phase-step.mjs <slug> <PNN>\n';
const REVIEW = { sha: 'r', subject: 'docs(calc): complete P04 review' };

const planText = ({ lane = 'standard', status = 'completed', rows = ['S01'] } = {}) =>
  [
    '# plan',
    '',
    ...(lane === null ? [] : [`- Lane: ${lane}`]),
    '- Oracle: `tests/calc`',
    '',
    '## Phases',
    '',
    '| P04 | work | in progress | R3 |',
    '',
    '## P04 slices',
    '',
    ...rows.map((id) => `| ${id} | work | ${status} |`),
    '',
  ].join('\n');

const card = (id, title = 'work', file = 'src/a.mjs') => [
  `## ${id} - ${title}`,
  '',
  '- **Kind:** build',
  `- **Files:** edit \`${file}\``,
  '',
];

const phaseText = (...cards) => ['# P04 - work', '', ...cards.flat()].join('\n');

// A port over plain objects. `past` holds the plan and phase texts at each sha.
function fakePort({ files = {}, commits = [REVIEW], past = {}, record, standing = null } = {}) {
  const all = { [PLAN]: planText(), [PHASE]: phaseText(card('S01')), ...files };
  return {
    read: (path) => all[path] ?? null,
    planSlugs: () => ['calc', 'empty'],
    commits: () => commits,
    atRev: (rev, path) => past[rev]?.[path] ?? null,
    ignoresCase: () => false,
    readRecord: () => record ?? { mutation: { head: 'm', state: 'ended' }, suite: null, late: null },
    standing: () => standing,
  };
}

// The port of a Phase whose Card S02 was completed since each sha in `since`.
const addedSince = (since, options = {}, added = card('S02')) => {
  const before = { [PLAN]: planText(), [PHASE]: phaseText(card('S01')) };
  return fakePort({
    ...options,
    files: { [PLAN]: planText({ rows: ['S01', 'S02'] }), [PHASE]: phaseText(card('S01'), added), ...options.files },
    past: Object.fromEntries(since.map((sha) => [sha, before])),
  });
};

// Every sha holds the same texts as the working tree, so that nothing was completed since it.
const unchanged = (options = {}) => {
  const texts = { [PLAN]: options.files?.[PLAN] ?? planText(), [PHASE]: phaseText(card('S01')) };
  return fakePort({ ...options, past: { r: texts, m: texts, x: texts } });
};

const step = (port) => phaseStepCommand(['calc', 'P04'], port);
const printed = (line) => ({ code: 0, stdout: `Step: ${line}\n`, stderr: '' });
const stopped = (reason) => ({ code: 3, stdout: `Phase step stopped: ${reason}\n`, stderr: '' });
const NO_RESULTS = { sha: null, reason: 'other' };

test('a wrong argument list gives the usage', () => {
  for (const args of [
    [],
    ['calc'],
    ['Calc', 'P04'],
    ['calc!', 'P04'],
    ['calc', 'P04x'],
    ['calc', 'xP04'],
    ['calc', 'P4'],
    ['calc', 'P04', 'more'],
  ]) {
    assert.deepEqual(phaseStepCommand(args, {}), { code: 2, stdout: '', stderr: USAGE });
  }
});

test('a missing plan or phase file stops', () => {
  assert.deepEqual(step({ read: () => null }), stopped(`no file ${PLAN}`));
  assert.deepEqual(step({ read: (path) => (path === PLAN ? planText() : null) }), stopped(`no file ${PHASE}`));
});

test('commits that cannot be listed stop', () => {
  assert.deepEqual(step(fakePort({ commits: null })), stopped('cannot read the commits since main from git'));
});

test('an error that is no stop passes through', () => {
  const port = {
    ...fakePort(),
    planSlugs: () => {
      throw new Error('no folder');
    },
  };
  assert.throws(() => step(port), /no folder/);
});

test('an unfinished Card gives the cards step', () => {
  assert.deepEqual(step(fakePort({ files: { [PLAN]: planText({ status: 'ready' }) } })), printed('cards'));
});

test('without the review commit the step is review', () => {
  assert.deepEqual(step(fakePort({ commits: [] })), printed('review'));
});

test('a Card completed since the review commit is reviewed again', () => {
  assert.deepEqual(step(addedSince(['r'])), printed('review refix r'));
});

test('a mutation commit after the review shows that the mutation step ended', () => {
  const record = { mutation: null, suite: null, late: null };
  for (const subject of ['test(calc): kill P04 mutation survivors', 'docs(calc): record P04 mutation round']) {
    assert.deepEqual(
      step(unchanged({ record, standing: NO_RESULTS, commits: [{ sha: 'x', subject }, REVIEW] })),
      printed('suite'),
    );
    assert.deepEqual(step(unchanged({ record, commits: [REVIEW, { sha: 'x', subject }] })), printed('mutation'));
  }
});

test('an earlier plan without the phase file counts every Card as completed since', () => {
  const record = { mutation: null, suite: null, late: null };
  const mutation = { sha: 'x', subject: 'docs(calc): record P04 mutation round' };
  const port = fakePort({
    record,
    commits: [mutation, REVIEW],
    past: { r: { [PLAN]: planText(), [PHASE]: phaseText(card('S01')) } },
  });
  assert.deepEqual(step(port), printed('mutation --again'));
});

test('the small lane has no mutation step and ends with complete', () => {
  const files = { [PLAN]: planText({ lane: 'small' }) };
  const record = { mutation: null, suite: { head: 'x', breaks: [] }, late: null };
  assert.deepEqual(step(unchanged({ files, record })), printed('complete'));
});

test('a plan without a lane is standard', () => {
  const files = { [PLAN]: planText({ lane: null }) };
  const record = { mutation: null, suite: null, late: null };
  assert.deepEqual(step(unchanged({ files, record })), printed('mutation'));
});

test('standing results give trace, open breaks give late-fix, and cancelled results give suite', () => {
  const suite = { head: 'x', breaks: [] };
  const record = { mutation: { head: 'm', state: 'ended' }, suite, late: null };
  assert.deepEqual(step(unchanged({ record })), printed('trace'));
  const open = { ...record, suite: { ...suite, unnamed: true } };
  assert.deepEqual(step(unchanged({ record: open })), printed('late-fix'));
  assert.deepEqual(step(unchanged({ record, standing: { sha: 'z', reason: 'other' } })), printed('suite'));
});

test('a Late Fix to a shared file is measured, then rerun', () => {
  const lateCard = card('S02', 'fix');
  lateCard.splice(3, 0, '- **Late Fix:** round 1', '- **Pre-fix:** `abc`');
  const suite = { head: 'x', breaks: [] };
  const standing = { sha: 'z', reason: 'shared' };
  const record = (late) => ({ mutation: { head: 'm', state: 'ended' }, suite, late });
  const port = (late) => addedSince(['x', 'n'], { record: record(late), standing, commits: [REVIEW] }, lateCard);
  const since = (late) => {
    const made = port(late);
    const texts = { [PLAN]: planText({ rows: ['S01', 'S02'] }), [PHASE]: phaseText(card('S01'), lateCard) };
    return { ...made, atRev: (rev, path) => (rev === 'r' || rev === 'm' ? texts[path] : made.atRev(rev, path)) };
  };
  assert.deepEqual(step(since(null)), printed('late mutation'));
  assert.deepEqual(step(since({ measured: 'm' })), printed('rerun'));
});

test('a changed Oracle file is no code change', () => {
  const added = card('S02', 'more tests', 'Tests/Calc/sum.test.mjs');
  const port = { ...addedSince(['m'], { standing: NO_RESULTS }, added), ignoresCase: () => true };
  const texts = { [PLAN]: planText({ rows: ['S01', 'S02'] }), [PHASE]: phaseText(card('S01'), added) };
  const atRev = (rev, path) => (rev === 'r' ? texts[path] : port.atRev(rev, path));
  assert.deepEqual(step({ ...port, atRev }), printed('suite'));
});
test('a completed Phase without a slice table has no mutation step left', () => {
  const plan = '- Lane: standard\n\n## Phases\n\n| P04 | work | completed | R3 |\n';
  const record = { mutation: null, suite: null, late: null };
  const port = unchanged({ files: { [PLAN]: plan }, record, standing: NO_RESULTS });
  assert.deepEqual(step(port), printed('suite'));
});

test('the lane is the value of the Lane line, however many spaces stand before it', () => {
  const record = { mutation: null, suite: { head: 'x', breaks: [] }, late: null };
  const withLane = (line) => unchanged({ files: { [PLAN]: planText({ lane: null }) + line }, record });
  assert.deepEqual(step(withLane('- Lane:  small\n')), printed('complete'));
  assert.deepEqual(step(withLane('- Note: not - Lane: small\n')), printed('mutation'));
});

test('results cancelled by more than a shared file run the suite before any Late Fix step', () => {
  const added = card('S02', 'fix');
  added.splice(3, 0, '- **Late Fix:** round 1');
  const record = { mutation: { head: 'm', state: 'ended' }, suite: { head: 'x', breaks: [] }, late: null };
  const port = addedSince(['x'], { record, standing: NO_RESULTS }, added);
  const now = { [PLAN]: planText({ rows: ['S01', 'S02'] }), [PHASE]: phaseText(card('S01'), added) };
  const atRev = (rev, path) => (rev === 'x' ? port.atRev(rev, path) : now[path]);
  assert.deepEqual(step({ ...port, atRev }), printed('suite'));
});
