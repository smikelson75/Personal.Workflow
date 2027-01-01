// Locked unit suite for the cases of P12 S05, P12 S15, and P16 S07 that prove only the verdict on a fix plan, the track
// record, or the path of a Part line. A run of `fix-plan` is `planReport(text, record)`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const core = await import('../../../core/tools/skill-review/src/fix-plan-core.mjs').catch(() => ({}));

const PULL_WORK = 'core/skills/pull-work/SKILL.md';
const INCUBATE = 'core/skills/incubate/SKILL.md';
const PLAN_INVALID_TAIL = 'must not be under .github/, .claude/, or .codex/; Workflow Core source is in core/';

// `plan(picks)` gives the result of a plan file that holds `picks`, checked against `record`.
const fixture = (record) => ({
  plan(picks) {
    const { lines, code } = core.planReport(JSON.stringify({ picks }), record);
    return { status: code, lines, filled: lines.filter((l) => l !== ''), text: lines.join('\n') };
  },
});

// Moved from p12-s05.test.mjs.
const observation = (id, causeId, extra = {}) => ({
  id,
  skill: 'pull-work',
  harness: 'Copilot CLI',
  conversation: `conversation-${id}`,
  time: '10:00:00',
  position: 4,
  agentLog: null,
  description: 'The skill asked the same question twice.',
  kind: 'rule adherence',
  missLabel: null,
  efficiency: null,
  side: null,
  handoff: null,
  askingSkill: null,
  area: [],
  causes: [causeId],
  recordedAt: '2026-11-18T10:30:00.000Z',
  ...extra,
});

const cause = (id, observations, extra = {}) => ({
  id,
  part: 'pull-work',
  step: 'Gate',
  description: 'The step does not say to read the exit code.',
  state: 'confirmed',
  impact: 'Medium',
  observations,
  outcome: 'part change',
  outcomeReason: null,
  fixType: 'clarified rule',
  fixReason: 'No check can read the reply.',
  dismissed: null,
  answers: [],
  changeCommit: null,
  trackerCommitAt: null,
  confidence: null,
  chances: [],
  fixes: [],
  gapArea: null,
  follows: null,
  ...extra,
});

// A Cause settled by one fix: improved keeps its change commit, unchanged is confirmed again without one.
// With `applied`, `/fix-cause` made that fix; without it, setup recorded the change.
function fixed(id, observations, { commit, confidence, result, applied = true }) {
  const settled = { fixes: [{ commit, confidence, result, settledAt: '2026-11-20T09:00:00.000Z' }] };
  if (result === 'improved') {
    Object.assign(settled, {
      state: 'improved',
      changeCommit: commit,
      confidence,
      trackerCommitAt: applied ? null : '2026-11-10T09:00:00.000Z',
      chances: ['one', 'two'].map((n) => ({
        conversation: `Copilot CLI:chance-${n}`,
        answer: 'no',
        at: '2026-11-20T09:00:00.000Z',
      })),
    });
  }
  if (applied) settled.applied = [{ commit, at: '2026-11-10T09:00:00.000Z' }];
  return cause(id, observations, settled);
}

// A format 2 Review Record: each Cause's Observations exist and carry its Impact.
function recordOf(causes, observationExtra = {}) {
  const observations = causes.flatMap((c) =>
    c.observations.map((id) =>
      observation(id, c.id, {
        impact: c.impact,
        outcomes: [
          { impact: c.impact, outcome: 'The Developer answered twice.', reason: 'The work needed another turn.' },
        ],
        ...(observationExtra[c.id] ?? {}),
      }),
    ),
  );
  const commits = causes.flatMap((c) => (c.applied ?? []).map((a) => a.commit));
  const number = (id) => Number(id.slice(1));
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations,
    causes,
    installs: commits.length
      ? [{ version: '0a1b2c3', source: '0123abc', at: '2026-11-11T08:00:00.000Z', contains: commits }]
      : [],
    nextObservation: Math.max(...observations.map((o) => number(o.id))) + 1,
    nextCause: Math.max(...causes.map((c) => number(c.id))) + 1,
  };
}

const wrong = (extra = {}) => ({
  behavior: 'The skill reads the output twice.',
  impact: 'Low',
  outcome: 'The run costs more.',
  ...extra,
});

const pick = (causeId, extra = {}) => ({
  cause: causeId,
  files: [PULL_WORK],
  change: 'Read the exit code before the next step.',
  confidence: 70,
  other: 'a model habit',
  canGoWrong: [wrong()],
  canGoRight: 'A failed Gate stops the run.',
  type: 'fix',
  subject: 'read the gate exit code',
  ...extra,
});

// One sentence of exactly `count` words.
const sentenceOf = (count) => `${['Read', ...Array(count - 2).fill('very'), 'carefully.'].join(' ')}`;

// The block of `pick(causeId)` for a default Cause with 2 Observations.
const blockOf = (
  causeId,
  { change = 'Read the exit code before the next step.', outcome = 'The run costs more.' } = {},
) => [
  causeId,
  `Part: ${PULL_WORK} - Step "Gate"`,
  `Change: ${change}`,
  `Cause: ${causeId}, Medium, 2 Observations: The step does not say to read the exit code.`,
  'Confidence: 70% that pull-work step "Gate" causes this. The other 30%: a model habit.',
  'Track record: none yet',
  `Can go wrong: The skill reads the output twice. - Low: ${outcome}`,
  'Can go right: A failed Gate stops the run.',
];

const oneConfirmed = () => recordOf([cause('C03', ['O01', 'O02'])]);

function assertPrinted(res, what = 'plan') {
  assert.equal(res.status, 0, `${what}: fix-plan failed: ${res.text}`);
}

const trackLines = (res) => res.lines.filter((l) => l.startsWith('Track record:'));

function assertPlanInvalid(res, what) {
  assert.equal(res.status, 1, `${what}: exit code: ${res.text}`);
  assert.equal(res.lines.length, 1, `${what}: expected one line: ${res.text}`);
  assert.match(res.lines[0], /^fix-cause: plan-invalid: \S.*: \S.*$/, `${what}: ${res.text}`);
}

test('[R69-03] the track record counts earlier fixes overall and within 20 points of the offered score', () => {
  const record = recordOf([
    fixed('C01', ['O01', 'O02'], { commit: '1111111', confidence: 70, result: 'improved' }),
    fixed('C02', ['O03', 'O04'], { commit: '2222222', confidence: 30, result: 'improved' }),
    cause('C03', ['O05', 'O06']),
    fixed('C06', ['O07', 'O08'], { commit: '6666666', confidence: 90, result: 'unchanged' }),
  ]);
  const f = fixture(record);

  const res = f.plan([pick('C03', { confidence: 60 })]);

  assertPrinted(res);
  assert.deepEqual(trackLines(res), [
    'Track record: 2 improved, 1 unchanged; within 20 points of 60%: 1 improved, 0 unchanged',
  ]);
});

test('[R69-04] a settled change that no /fix-cause applied gives no track record', () => {
  const record = recordOf([
    fixed('C01', ['O01', 'O02'], { commit: '5bba79e', confidence: null, result: 'improved', applied: false }),
    cause('C03', ['O03', 'O04']),
  ]);
  const f = fixture(record);

  const res = f.plan([pick('C03')]);

  assertPrinted(res);
  assert.deepEqual(trackLines(res), ['Track record: none yet']);
});

test('[R69-05] a fix offered at 60 is within 20 points of 80 and not of 81 (boundary)', () => {
  const record = recordOf([
    fixed('C01', ['O01', 'O02'], { commit: '1111111', confidence: 60, result: 'improved' }),
    cause('C03', ['O03', 'O04']),
  ]);
  const f = fixture(record);

  const at80 = f.plan([pick('C03', { confidence: 80 })]);
  assertPrinted(at80);
  assert.deepEqual(trackLines(at80), [
    'Track record: 1 improved, 0 unchanged; within 20 points of 80%: 1 improved, 0 unchanged',
  ]);

  const at81 = f.plan([pick('C03', { confidence: 81 })]);
  assertPrinted(at81);
  assert.deepEqual(trackLines(at81), [
    'Track record: 1 improved, 0 unchanged; within 20 points of 81%: 0 improved, 0 unchanged',
  ]);
});

test('[R69-07] a fraction confidence, a missing other, or a watching Cause makes the plan invalid (failure)', () => {
  const record = recordOf([cause('C03', ['O01', 'O02']), cause('C07', ['O03'], { state: 'watching' })]);
  const f = fixture(record);
  assertPrinted(f.plan([pick('C03')]));

  assertPlanInvalid(f.plan([pick('C03', { confidence: 70.5 })]), 'confidence 70.5');

  const noOther = pick('C03');
  delete noOther.other;
  assertPlanInvalid(f.plan([noOther]), 'missing other');

  assertPlanInvalid(f.plan([pick('C07')]), 'watching Cause');
});

test('[R69-11] empty files or a path that leaves the repo-relative form makes the plan invalid (failure)', () => {
  const f = fixture(oneConfirmed());
  assertPrinted(f.plan([pick('C03')]));

  assertPlanInvalid(f.plan([pick('C03', { files: [] })]), 'empty files');

  // Each bad path follows a good one, so every entry of `files` counts.
  const bad = {
    'parent path': '../outside.txt',
    'absolute path in the repo': `C:/work/Personal.Workflow/${PULL_WORK}`,
    'rooted path': '/outside.txt',
    'path with backslashes': PULL_WORK.replaceAll('/', '\\'),
  };
  for (const [what, path] of Object.entries(bad)) {
    assertPlanInvalid(f.plan([pick('C03', { files: [PULL_WORK, path] })]), what);
  }
});

test('[R69-12] a repeated Cause or a bad confidence, canGoWrong, Impact, or subject makes the plan invalid (failure)', () => {
  const f = fixture(oneConfirmed());
  assertPrinted(f.plan([pick('C03')]));

  assertPlanInvalid(f.plan([pick('C03'), pick('C03')]), 'Cause listed twice');
  assertPlanInvalid(f.plan([pick('C03', { confidence: 101 })]), 'confidence 101');
  assertPlanInvalid(f.plan([pick('C03', { canGoWrong: [] })]), 'empty canGoWrong');
  assertPlanInvalid(f.plan([pick('C03', { canGoWrong: [wrong({ impact: 'Severe' })] })]), 'Impact Severe');
  assertPlanInvalid(f.plan([pick('C03', { subject: 'Read the gate exit code' })]), 'subject starts uppercase');
  assertPlanInvalid(f.plan([pick('C03', { subject: 'read the gate exit code.' })]), 'subject ends in a period');
});

test('[Q-ste-10] a canGoWrong outcome of 21 words fails the STE check with limit 20 (failure)', () => {
  const f = fixture(oneConfirmed());
  const atLimit = f.plan([pick('C03', { canGoWrong: [wrong({ outcome: sentenceOf(20) })] })]);
  assertPrinted(atLimit);
  assert.deepEqual(atLimit.filled, blockOf('C03', { outcome: sentenceOf(20) }));

  const outcome = sentenceOf(21);
  assert.equal(outcome.split(' ').length, 21);
  const res = f.plan([pick('C03', { canGoWrong: [wrong({ outcome })] })]);

  assert.equal(res.status, 1, `exit code: ${res.text}`);
  const block = blockOf('C03', { outcome });
  assert.deepEqual(res.filled.slice(0, -1), [...block, 'notice: ste-check-failed: 1 sentences']);
  assert.match(res.filled.at(-1), /^- picks\.1\.\S+: 21 words, limit 20$/, res.text);
});

// Moved from p12-s15.test.mjs: a Review Record with one confirmed Cause, C05.
const noteObservation = (id) => ({
  id,
  skill: 'incubate',
  harness: 'Copilot CLI',
  conversation: `5e5e5e5e-1111-4aaa-8bbb-0000000000${id.slice(1)}`,
  time: '2026-11-24T01:35:00Z',
  position: 4,
  agentLog: null,
  description: 'The agent rewrote the note without a question.',
  outcomes: [{ impact: 'Critical', outcome: 'The note loses text.', reason: 'The Developer repeats the work.' }],
  impact: 'Critical',
  kind: null,
  missLabel: null,
  efficiency: null,
  side: null,
  handoff: null,
  askingSkill: null,
  area: [],
  causes: ['C05'],
  recordedAt: '2026-11-25T09:00:00Z',
  change: 'Ask before rewriting.',
});

// A format 2 Review Record with one confirmed `part change` Cause, C05.
const noteRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [noteObservation('O01'), noteObservation('O02')],
  causes: [
    {
      id: 'C05',
      part: 'incubate',
      step: 'Shape the idea',
      description: 'The step does not tell the agent to ask first.',
      state: 'confirmed',
      impact: 'Critical',
      observations: ['O01', 'O02'],
      outcome: 'part change',
      outcomeReason: null,
      fixType: 'clarified rule',
      fixReason: 'No check can read the reply.',
      dismissed: null,
      answers: [],
      changeCommit: null,
      trackerCommitAt: null,
      confidence: null,
      chances: [],
      fixes: [],
      gapArea: null,
      follows: null,
    },
  ],
  installs: [],
  nextObservation: 3,
  nextCause: 6,
});

const noteWrong = (extra = {}) => ({
  behavior: 'The agent asks too often.',
  impact: 'Low',
  outcome: 'The Developer answers more questions.',
  ...extra,
});

const notePick = (extra = {}) => ({
  cause: 'C05',
  files: [INCUBATE],
  change: 'Tell the agent to ask first.',
  confidence: 70,
  other: 'a model habit',
  canGoWrong: [noteWrong()],
  canGoRight: 'The note keeps its text.',
  type: 'fix',
  subject: 'ask before rewriting a note',
  ...extra,
});

test('[R69-15] a files path with a . segment makes the plan invalid (failure)', () => {
  const f = fixture(noteRecord());
  // The same files without the `.` segment are valid, as is a folder name that starts with a dot.
  assertPrinted(f.plan([notePick({ files: [INCUBATE, 'a.txt'] })]), 'a.txt');
  assertPrinted(f.plan([notePick({ files: [INCUBATE, 'src/a.txt'] })]), 'src/a.txt');

  // Each bad path follows a good one, so every entry of `files` counts.
  for (const path of ['./a.txt', 'src/./a.txt']) {
    assertPlanInvalid(f.plan([notePick({ files: [INCUBATE, path] })]), path);
  }
});

test('[R69-16] a line break in a plan text field makes the plan invalid (failure)', async (t) => {
  // Each field as [valid text, the pick that holds a given text there]. A broken canGoWrong item follows a good
  // one, so every item counts.
  const fields = {
    subject: ['ask before rewriting a note', (subject) => notePick({ subject })],
    change: ['Tell the agent to ask first.', (change) => notePick({ change })],
    other: ['a model habit', (other) => notePick({ other })],
    behavior: [
      'The agent asks too often.',
      (behavior) => notePick({ canGoWrong: [noteWrong(), noteWrong({ behavior })] }),
    ],
    outcome: [
      'The Developer answers more questions.',
      (outcome) => notePick({ canGoWrong: [noteWrong(), noteWrong({ outcome })] }),
    ],
    canGoRight: ['The note keeps its text.', (canGoRight) => notePick({ canGoRight })],
  };
  const breaks = {
    'a line feed inside': (text) => text.replace(' ', '\n'),
    'a carriage return inside': (text) => text.replace(' ', '\r'),
    'a line feed at the end': (text) => `${text}\n`,
  };

  for (const [field, [text, pickWith]] of Object.entries(fields)) {
    await t.test(`line break in ${field}`, () => {
      const f = fixture(noteRecord());
      assertPrinted(f.plan([pickWith(text)]), `${field} without a line break`);

      for (const [what, broken] of Object.entries(breaks)) {
        assertPlanInvalid(f.plan([pickWith(broken(text))]), `${field} with ${what}`);
      }
    });
  }
});

// Moved from p16-s07.test.mjs.
function coreObservation(id, causeId, impact) {
  return {
    id,
    skill: 'pull-work',
    harness: 'Copilot CLI',
    conversation: `5e5e5e5e-1111-4aaa-8bbb-0000000000${id.slice(1)}`,
    time: '2026-12-10T01:35:00Z',
    position: 4,
    agentLog: null,
    description: 'The agent rewrote the note without a question.',
    outcomes: [{ impact, outcome: 'The note loses text.', reason: 'The Developer repeats the work.' }],
    impact,
    kind: null,
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [causeId],
    recordedAt: '2026-12-11T09:00:00Z',
    change: 'Ask before rewriting.',
  };
}

function coreCause(id, part, step, impact, observations, extra = {}) {
  return {
    id,
    part,
    step,
    description: 'The step does not tell the agent to ask first.',
    state: 'confirmed',
    impact,
    observations,
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'No check can read the reply.',
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
    ...extra,
  };
}

// C05 (Critical) and C02 (High) are confirmed; C03 is changed by `fixSha`; C04 (Medium) is confirmed when `addon`.
function coreRecord(fixSha, { addon = false } = {}) {
  const observations = [
    coreObservation('O01', 'C02', 'High'),
    coreObservation('O02', 'C02', 'High'),
    coreObservation('O03', 'C05', 'Critical'),
    coreObservation('O04', 'C03', 'Medium'),
  ];
  const causes = [
    coreCause('C02', 'pull-work', 'Branch Landing', 'High', ['O01', 'O02']),
    coreCause('C05', 'incubate', 'Shape the idea', 'Critical', ['O03']),
    coreCause('C03', 'conventional-commit', 'Scope', 'Medium', ['O04'], {
      state: 'changed',
      changeCommit: fixSha,
      confidence: 70,
      applied: [{ commit: fixSha, at: '2026-12-12T09:00:00.000Z' }],
    }),
  ];
  if (addon) {
    observations.push(coreObservation('O05', 'C04', 'Medium'));
    causes.push(coreCause('C04', 'harness', 'Bake', 'Medium', ['O05']));
  }
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations,
    causes,
    installs: [],
    nextObservation: 6,
    nextCause: 6,
  };
}

const CORE_PICKS = {
  C02: { type: 'fix', subject: 'land the branch first', confidence: 70 },
  C04: { type: 'docs', subject: 'bake the add-on first', confidence: 60 },
  C05: { type: 'fix', subject: 'ask before rewriting a note', confidence: 65 },
};

function corePick(id, files) {
  const { type, subject, confidence } = CORE_PICKS[id];
  return {
    cause: id,
    files,
    change: 'Tell the agent to ask first.',
    confidence,
    other: 'A model habit can also explain it.',
    canGoWrong: [
      { behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' },
    ],
    canGoRight: 'The note keeps its text.',
    type,
    subject,
  };
}

test('[R182-02] fix-plan prints the Part line with the source path under core/', () => {
  const res = fixture(coreRecord('1a2b3c4')).plan([corePick('C02', [PULL_WORK])]);

  assert.equal(res.status, 0, res.text);
  assert.deepEqual(
    res.lines.filter((l) => l.startsWith('Part:')),
    [`Part: ${PULL_WORK} - Step "Branch Landing"`],
  );
});

test('[R182-03] fix-plan refuses a pick under .github/, .claude/, .codex/, or .GitHub/', async (t) => {
  const paths = [
    '.github/skills/pull-work/SKILL.md',
    '.claude/settings.json',
    '.codex/hooks.json',
    '.GitHub/skills/pull-work/SKILL.md',
  ];
  for (const path of paths) {
    await t.test(`pick of ${path}`, () => {
      const res = fixture(coreRecord('1a2b3c4')).plan([corePick('C02', [path])]);

      assert.deepEqual(res.lines, [`fix-cause: plan-invalid: picks.1.files.1: ${PLAN_INVALID_TAIL}`]);
      assert.ok(!res.lines.some((l) => l.startsWith('Part:')), 'no Part line');
      assert.equal(res.status, 1);
    });
  }
});
