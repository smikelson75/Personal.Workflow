import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const CONVERSATION = 'conv-1';
const KEY = `Copilot CLI:${CONVERSATION}`;
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const FOUND_QUOTE = { time: '09:15:10', text: ASSISTANT_TEXT };
const ARTIFACT = '.workflow/sessions/context-1.md';

const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
// A part change Cause matched as new at the Observation Review.
const NEW_MATCH = { match: 'new', outcome: 'part change', ...FIX };
// Two traces with this match share one new Cause.
const SHARED_MATCH = { ...NEW_MATCH, match: 'new:a' };

const FIRST_BEHAVIOR = 'The skill rewrote the file.';
const SECOND_BEHAVIOR = 'The skill skipped the question.';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

// One What-went-wrong report entry with one bad outcome. `extra` carries the one classifier.
function entry({ behavior, impact, causes, extra = { kind: 'token cost' } }) {
  return {
    behavior,
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost and needed rework.' }],
    quotes: [FOUND_QUOTE],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes,
    area: [],
    change: 'Ask before rewriting.',
    ...extra,
  };
}

const proposal = (step, sentence) => ({ part: 'incubate', step, sentence });

const LAYOUT = proposal('Step 3', 'The step does not say to keep the layout.');
const ASKING = proposal('Step 5', 'The step does not say to ask first.');

const first = (impact) => entry({ behavior: FIRST_BEHAVIOR, impact, causes: [LAYOUT] });
const second = (impact) => entry({ behavior: SECOND_BEHAVIOR, impact, causes: [ASKING] });

// A requirements miss of the `brain-storm` Handoff in Area `5: inputs`.
const miss = (behavior, impact) =>
  entry({ behavior, impact, causes: [], extra: { missLabel: 'requirements miss', handoff: ARTIFACT, area: ['5: inputs'] } });

// A stored Observation from an earlier approved Deep Review.
function storedObservation(id, cause, conversation) {
  return {
    id,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: `Earlier behavior ${id}.`,
    outcomes: [{ impact: 'Medium', outcome: 'The Developer repeated a turn.', reason: 'The extra turn cost more work.' }],
    impact: 'Medium',
    kind: 'token cost',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [cause],
    recordedAt: '2026-11-20T10:30:00Z',
  };
}

function storedCause(id, state, extra = {}) {
  return {
    id,
    part: 'incubate',
    step: 'Step 3',
    description: `The step of ${id} does not name the layout.`,
    state,
    impact: 'Medium',
    observations: [],
    outcome: 'part change',
    outcomeReason: null,
    ...FIX,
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

const emptyRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [],
  causes: [],
  installs: [],
  nextObservation: 1,
  nextCause: 1,
});

// A format 2 Review Record built from earlier reviews. Each history item is [conversation number, answer]; a
// `seen` one also stored an Observation (`oid`) for the Cause.
function recordOf(causes) {
  const record = emptyRecord();
  for (const { id, state, history } of causes) {
    const observations = [];
    const answers = [];
    for (const [number, answer, oid] of history) {
      const conversation = `old-${number}`;
      const key = `Copilot CLI:${conversation}`;
      answers.push({ conversation: key, answer, at: `2026-11-2${number}T10:30:00Z` });
      if (oid) {
        observations.push(oid);
        record.observations.push(storedObservation(oid, id, conversation));
      }
      record.deep.incubate ??= {};
      record.deep.incubate[key] = {
        date: `2026-11-2${number}`,
        path: `skill-review/summaries/2026-11-2${number}-1030-Sched-incubate.md`,
      };
    }
    record.causes.push(storedCause(id, state, { observations, answers }));
    record.nextCause = Math.max(record.nextCause, Number(id.slice(1)) + 1);
  }
  record.nextObservation = record.observations.length + 1;
  return record;
}

const seenAnswer = (id) => ({
  id,
  answer: 'seen',
  quote: FOUND_QUOTE,
  outcome: { impact: 'Medium', outcome: 'The Developer answered an extra question.', reason: 'The extra question cost one more turn.' },
  extraSpend: null,
});

// Builds a home and an input folder, then runs the real lock, recheck, and recheck-lock commands.
// `answers` lists one Recheck answer per Cause the Recheck must ask, in asked order.
function makeReview(t, { record, wrong, causes = {}, gaps = {}, answers = [], skill = 'incubate', handoffs = [] }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s15-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'input');
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const recordFile = join(home, 'skill-review', 'review-record.json');
  const draftFile = join(dir, 'review-draft.json');
  mkdirSync(project, { recursive: true });
  put(recordFile, json(record));

  const log = join(root, 'log', 'events.jsonl');
  put(
    log,
    [
      { type: 'session.start', data: { sessionId: CONVERSATION }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
      { type: 'user.message', data: { content: USER_TEXT }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
      { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
    ]
      .map((r) => JSON.stringify(r))
      .join('\n') + '\n',
  );
  put(
    join(dir, 'meta.json'),
    json({
      skill,
      harness: 'Copilot CLI',
      conversation: CONVERSATION,
      projectRoot: project,
      start: '2026-11-29T09:14:00Z',
      skillVersion: 'c1c1c1c',
      logFiles: [log],
      handoffs,
    }),
  );
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), `# ${skill}\n`);
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  if (handoffs.length) put(join(dir, 'areas.md'), `## ${ARTIFACT}\n\n- 5: inputs\n- 5: outputs\n`);
  put(join(dir, 'report.json'), json({ wentWrong: wrong, wentWell: [], notChecked: [], verdict: 'Problems found.' }));

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot'),
    SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
  });

  const cli = (command) => {
    const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: project, env, encoding: 'utf8' });
    return { status: res.status, lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''), stderr: res.stderr };
  };
  const must = (command) => {
    const res = cli(command);
    assert.equal(res.status, 0, `${command} failed: ${res.lines.join(' | ')} ${res.stderr}`);
    return res;
  };
  const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

  must('lock');
  must('recheck');
  assert.deepEqual(
    readJson(join(dir, 'recheck-questions.json')).asked.map((a) => a.id),
    answers.map((a) => a.id),
    'fixture: the Recheck asks other Causes',
  );
  if (answers.length) {
    put(join(dir, 'recheck-answers.json'), json({ answers }));
    must('recheck-lock');
  }
  put(join(dir, 'matches.json'), json({ causes, gaps }));

  const recordBytes = readFileSync(recordFile, 'utf8');

  return {
    // Runs observation-review, expects success, and returns stdout lines and the draft.
    review() {
      const res = must('observation-review');
      assert.ok(
        res.lines.some((l) => l.startsWith('skill-review: Observation Review draft: ') && l.endsWith('review-draft.json')),
        `no draft line: ${res.lines.join(' | ')}`,
      );
      assert.equal(readFileSync(recordFile, 'utf8'), recordBytes, 'the Review Record changed');
      return { lines: res.lines, draft: readJson(draftFile) };
    },
    change(changes) {
      put(join(dir, 'changes.json'), json(changes));
    },
  };
}

function has(lines, line) {
  assert.ok(lines.includes(line), `missing "${line}" in: ${lines.join(' | ')}`);
}

function lacks(lines, line) {
  assert.ok(!lines.includes(line), `unexpected "${line}" in: ${lines.join(' | ')}`);
}

const causeOf = (draft, id) => draft.record.causes.find((c) => c.id === id);
const observationOf = (draft, id) => draft.record.observations.find((o) => o.id === id);
const idOf = (draft, label) => draft.observations.find((o) => o.label === label)?.id;
const causeIds = (draft) => draft.record.causes.map((c) => c.id);

test('[R58-47] a shared new Cause counts only the Observation the Developer raised to Critical', (t) => {
  const f = makeReview(t, {
    record: emptyRecord(),
    wrong: [first('High'), second('Medium')],
    causes: { 'W1.1': SHARED_MATCH, 'W2.1': SHARED_MATCH },
  });
  const before = f.review();
  has(before.lines, '- W1.1 new -> watching');
  assert.deepEqual(causeIds(before.draft), ['C01']);
  assert.deepEqual(causeOf(before.draft, 'C01').observations, ['O01']);

  f.change({ observations: { W2: { outcomes: { 1: 'Critical' } } } });
  const res = f.review();

  has(res.lines, '- W2 Impact Medium -> Critical');
  // The O<nn> IDs still follow W order.
  assert.equal(idOf(res.draft, 'W1'), 'O01');
  assert.equal(idOf(res.draft, 'W2'), 'O02');
  assert.equal(observationOf(res.draft, 'O02').description, SECOND_BEHAVIOR);
  assert.equal(observationOf(res.draft, 'O02').impact, 'Critical');
  assert.deepEqual(causeIds(res.draft), ['C01']);
  const cause = causeOf(res.draft, 'C01');
  assert.deepEqual(cause.observations, ['O02']);
  assert.equal(cause.state, 'confirmed');
  assert.equal(cause.impact, 'Critical');
  assert.equal(res.draft.causes.find((c) => c.id === 'C01').count, 1);
  assert.deepEqual(observationOf(res.draft, 'O01').causes, ['C01']);
  assert.deepEqual(observationOf(res.draft, 'O02').causes, ['C01']);
  has(res.lines, '- W1.1 new -> confirmed (Critical)');
  lacks(res.lines, '- W1.1 new -> watching');
});

test('[R58-48] of two traces to one Cause with equal Impact, the Observation of W1 is counted', (t) => {
  const record = recordOf([{ id: 'C04', state: 'watching', history: [[1, 'seen', 'O01']] }]);
  const f = makeReview(t, {
    record,
    wrong: [first('High'), second('High')],
    causes: { 'W1.1': { match: 'C04' }, 'W2.1': { match: 'C04' } },
    answers: [{ id: 'C04', answer: 'no' }],
  });
  const res = f.review();

  assert.equal(idOf(res.draft, 'W1'), 'O02');
  assert.equal(idOf(res.draft, 'W2'), 'O03');
  assert.equal(observationOf(res.draft, 'O02').description, FIRST_BEHAVIOR);
  assert.deepEqual(causeOf(res.draft, 'C04').observations, ['O01', 'O02']);
  assert.deepEqual(observationOf(res.draft, 'O02').causes, ['C04']);
  assert.deepEqual(observationOf(res.draft, 'O03').causes, ['C04']);
  has(res.lines, '- C04 watching -> confirmed (2 Observations)');
});

test('[R58-49] a seen answer whose Observation moves to another Cause adds no answer to the asked Cause', (t) => {
  const record = recordOf([
    {
      id: 'C10',
      state: 'watching',
      history: [
        [1, 'seen', 'O01'],
        [2, 'no'],
        [3, 'no'],
      ],
    },
    {
      id: 'C11',
      state: 'confirmed',
      history: [
        [4, 'seen', 'O02'],
        [5, 'seen', 'O03'],
      ],
    },
  ]);
  const f = makeReview(t, {
    record,
    wrong: [first('High')],
    causes: { 'W1.1': NEW_MATCH },
    answers: [seenAnswer('C10')],
  });
  const before = f.review();
  has(before.lines, '- C10: seen -> W2');
  has(before.lines, '- C10 watching -> confirmed (2 Observations)');

  f.change({ observations: { W2: { causes: [{ match: 'C11' }] } } });
  const res = f.review();

  has(res.lines, '- W2 Cause 1 C10 -> C11');
  const moved = idOf(res.draft, 'W2');
  assert.equal(moved, 'O05');
  assert.deepEqual(observationOf(res.draft, moved).causes, ['C11']);
  assert.deepEqual(causeOf(res.draft, 'C11').observations, ['O02', 'O03', moved]);
  assert.equal(causeOf(res.draft, 'C11').answers.at(-1).conversation, KEY);
  assert.equal(causeOf(res.draft, 'C11').answers.at(-1).answer, 'seen');
  const asked = causeOf(res.draft, 'C10');
  assert.deepEqual(asked.answers, record.causes[0].answers);
  assert.equal(asked.state, 'watching');
  assert.equal(asked.dismissed, null);
  assert.deepEqual(asked.observations, ['O01']);
  has(res.lines, '- C10 watching -> watching');
  lacks(res.lines, '- C10 watching -> dismissed (not recurring)');
});

test('[R83-21] a new question gap counts the second miss when the Developer raises it to Critical', (t) => {
  const f = makeReview(t, {
    skill: 'behavior-spec',
    handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: 'a'.repeat(40) }],
    record: emptyRecord(),
    wrong: [miss('The Session did not state the input limit.', 'High'), miss('The Session did not state the input format.', 'Medium')],
    gaps: { '5: inputs': FIX },
  });
  const before = f.review();
  has(before.lines, '- gap 5: inputs new -> confirmed (question gap)');
  assert.deepEqual(causeOf(before.draft, 'C01').observations, ['O01']);
  assert.equal(causeOf(before.draft, 'C01').impact, 'High');

  f.change({ observations: { W2: { outcomes: { 1: 'Critical' } } } });
  const res = f.review();

  has(res.lines, '- W2 Impact Medium -> Critical');
  assert.equal(idOf(res.draft, 'W1'), 'O01');
  assert.equal(idOf(res.draft, 'W2'), 'O02');
  assert.equal(observationOf(res.draft, 'O02').description, 'The Session did not state the input format.');
  assert.equal(observationOf(res.draft, 'O02').impact, 'Critical');
  assert.deepEqual(causeIds(res.draft), ['C01']);
  const gap = causeOf(res.draft, 'C01');
  assert.equal(gap.gapArea, '5: inputs');
  assert.equal(gap.part, 'brain-storm');
  assert.equal(gap.state, 'confirmed');
  assert.deepEqual(gap.observations, ['O02']);
  assert.equal(gap.impact, 'Critical');
  assert.equal(res.draft.causes.find((c) => c.id === 'C01').count, 1);
  assert.deepEqual(observationOf(res.draft, 'O01').causes, ['C01']);
  assert.deepEqual(observationOf(res.draft, 'O02').causes, ['C01']);
  has(res.lines, '- gap 5: inputs new -> confirmed (question gap)');
});
