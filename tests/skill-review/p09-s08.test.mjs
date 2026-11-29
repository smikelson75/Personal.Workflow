import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const ASSISTANT_TEXT = 'I will rewrite the file now';
const SKILL = 'incubate';
const KEY = 'Copilot CLI:conv-1';
const COMMIT = 'aaaaaaa';
const STEP = 'Step 3';
// The reviewed Conversation starts one hour after the install, and the review runs later that day.
const START = '2026-11-29T14:30:00Z';
const INSTALLED = '2026-11-29T13:30:00Z';
const NOW = '2026-11-29T16:00:00Z';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

const install = (at, contains) => ({ version: '1a2b3c4', source: 'ddddddd', at, contains });

// A stored Observation from an earlier approved Deep Review.
function storedObservation(id, causeId, impact) {
  return {
    id,
    skill: SKILL,
    harness: 'Copilot CLI',
    conversation: `conv-old-${id}`,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: 'The skill rewrote the file.',
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    impact,
    kind: 'token cost',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [causeId],
    recordedAt: '2026-11-20T10:00:00Z',
  };
}

const answer = (conversation, value, at) => ({ conversation, answer: value, at });

// A changed Cause of the reviewed skill, confirmed earlier by two Observations.
function changedCause(overrides = {}) {
  const id = overrides.id ?? 'C03';
  return {
    id,
    part: SKILL,
    step: STEP,
    description: 'The step does not say to keep the layout.',
    state: 'changed',
    impact: 'Medium',
    observations: ['O01', 'O02'],
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'No check can read intent.',
    dismissed: null,
    answers: [
      answer('Copilot CLI:conv-old-O01', 'seen', '2026-11-20T10:00:00Z'),
      answer('Copilot CLI:conv-old-O02', 'seen', '2026-11-21T10:00:00Z'),
    ],
    changeCommit: COMMIT,
    trackerCommitAt: null,
    confidence: 70,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
    ...overrides,
  };
}

// A format 2 Review Record. Every Conversation an Observation or chance names carries its `deep` mark.
function reviewRecord({ causes, observations, installs }) {
  const deep = {};
  const keys = [
    ...observations.map((o) => `${o.harness}:${o.conversation}`),
    ...causes.flatMap((c) => c.chances.map((ch) => ch.conversation)),
  ];
  for (const key of keys) deep[key] = { date: '2026-11-21', path: null };
  const next = (list) => Math.max(0, ...list.map((x) => Number(x.id.slice(1)))) + 1;
  return {
    format: 2,
    deep: { [SKILL]: deep },
    handoffs: [],
    observations,
    causes,
    installs,
    nextObservation: next(observations),
    nextCause: next(causes),
  };
}

// C03 with its two stored Observations; `overrides` changes the Cause.
function c03Record({ overrides = {}, installs = [install(INSTALLED, [COMMIT])] } = {}) {
  const cause = changedCause(overrides);
  return reviewRecord({
    causes: [cause],
    observations: cause.observations.map((id) => storedObservation(id, cause.id, 'Medium')),
    installs,
  });
}

const timeAfter = (start) => new Date(Date.parse(start) + 70_000).toISOString().slice(11, 19);

function blindEntry(start, { impact = 'Medium', step = STEP, sentence = 'The step does not say to keep the layout.' } = {}) {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes: [{ time: timeAfter(start), text: ASSISTANT_TEXT }],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    kind: 'token cost',
    causes: [{ part: SKILL, step, sentence }],
    area: [],
    change: 'Ask before rewriting.',
  };
}

const seen = (id, start = START) => ({
  id,
  answer: 'seen',
  quote: { time: timeAfter(start), text: ASSISTANT_TEXT },
  outcome: { impact: 'Medium', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' },
  extraSpend: null,
});

const no = (id) => ({ id, answer: 'no' });

// Runs lock, recheck, recheck-lock (when a Cause is asked), and observation-review on fresh fixtures.
function review({ record, start = START, wrong = [], answers = [], matches = {} }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s08-')));
  try {
    const home = join(root, 'home');
    const proj = join(root, 'Sched');
    const dir = join(root, 'input');
    const log = join(root, 'log', 'events.jsonl');
    mkdirSync(proj, { recursive: true });
    put(join(home, 'skill-review', 'review-record.json'), json(record));
    const at = (seconds) => new Date(Date.parse(start) + seconds * 1000).toISOString();
    put(
      log,
      [
        { type: 'session.start', data: { sessionId: 'conv-1' }, id: 'e1', timestamp: at(0), parentId: null },
        { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: at(3), parentId: null },
        { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: at(70), parentId: null },
      ]
        .map((r) => JSON.stringify(r))
        .join('\n') + '\n',
    );
    put(
      join(dir, 'meta.json'),
      json({
        skill: SKILL,
        harness: 'Copilot CLI',
        conversation: 'conv-1',
        projectRoot: proj,
        start,
        skillVersion: 'c1c1c1c',
        logFiles: [log],
        handoffs: [],
      }),
    );
    put(join(dir, 'transcript.md'), '# Conversation\n');
    put(join(dir, 'skill.md'), '# incubate\n');
    put(join(dir, 'user-interaction.md'), '');
    put(join(dir, 'impact-rules.md'), '- Critical: x\n');
    put(join(dir, 'report.json'), json({ wentWrong: wrong, wentWell: [], notChecked: [], verdict: 'Review done.' }));

    const env = {
      ...process.env,
      TZ: 'UTC',
      WORKFLOW_HOME: home,
      SKILL_REVIEW_NOW: NOW,
      SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot'),
      SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
    };
    const run = (command) => {
      const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: proj, env, encoding: 'utf8' });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      assert.equal(res.status, 0, `${command} failed: ${lines.join(' | ')} ${res.stderr ?? ''}`);
      return lines;
    };
    const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));

    run('lock');
    run('recheck');
    const asked = read('recheck-questions.json').asked.map((c) => c.id);
    assert.deepEqual([...asked].sort(), answers.map((a) => a.id).sort(), 'the Recheck asks other Causes than the fixture answers');
    if (answers.length) {
      put(join(dir, 'recheck-answers.json'), json({ answers }));
      const locked = run('recheck-lock');
      for (const a of answers) assert.ok(locked.includes(`${a.id}: ${a.answer}`), locked.join(' | '));
    }
    put(join(dir, 'matches.json'), json({ causes: matches, gaps: {} }));
    const lines = run('observation-review');
    const draft = read('review-draft.json');
    return {
      lines,
      draft,
      cause: (id) => draft.record.causes.find((c) => c.id === id),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function assertLine(lines, line) {
  assert.ok(lines.includes(line), `missing line "${line}": ${lines.join(' | ')}`);
}

function assertOneCleanChance(cause) {
  assert.equal(cause.state, 'changed');
  assert.equal(cause.chances.length, 1);
  assert.equal(cause.chances[0].conversation, KEY);
  assert.equal(cause.chances[0].answer, 'no');
  assert.equal(Date.parse(cause.chances[0].at), Date.parse(NOW));
  assert.equal(cause.changeCommit, COMMIT);
  assert.deepEqual(cause.fixes, []);
  assert.deepEqual(cause.observations, ['O01', 'O02']);
}

// The state a changed Cause is left in when an Observation in a chance makes it unchanged.
function assertUnchangedThenConfirmed(res, confidence) {
  assertLine(res.lines, '- C03 changed -> unchanged -> confirmed');
  const c03 = res.cause('C03');
  assert.equal(c03.state, 'confirmed');
  assert.equal(c03.fixes.length, 1);
  assert.equal(c03.fixes[0].commit, COMMIT);
  assert.equal(c03.fixes[0].result, 'unchanged');
  assert.equal(c03.fixes[0].confidence, confidence);
  assert.equal(Date.parse(c03.fixes[0].settledAt), Date.parse(NOW));
  assert.equal(c03.changeCommit, null);
  assert.equal(c03.trackerCommitAt, null);
  assert.equal(c03.confidence, null);
  assert.deepEqual(c03.chances, []);
}

test('[R59-12] an asked changed Cause answered no stays changed with 1 chance', () => {
  const res = review({ record: c03Record(), answers: [no('C03')] });
  assertOneCleanChance(res.cause('C03'));
});

test('[R58-40] a second clean chance makes a changed Cause improved', () => {
  const earlier = answer('Copilot CLI:conv-c', 'no', '2026-11-29T14:00:00Z');
  const base = changedCause();
  const record = c03Record({ overrides: { chances: [earlier], answers: [...base.answers, earlier] } });
  const res = review({ record, answers: [no('C03')] });
  assertLine(res.lines, '- C03 changed -> improved (2 clean chances)');
  const c03 = res.cause('C03');
  assert.equal(c03.state, 'improved');
  assert.equal(c03.chances.length, 2);
  assert.deepEqual(c03.chances[0], earlier);
  assert.equal(c03.chances[1].conversation, KEY);
  assert.equal(c03.chances[1].answer, 'no');
  assert.equal(c03.fixes.length, 1);
  assert.equal(c03.fixes[0].result, 'improved');
  assert.equal(c03.fixes[0].commit, COMMIT);
  assert.equal(c03.changeCommit, COMMIT);
  assert.deepEqual(c03.observations, ['O01', 'O02']);
});

test('[R58-41] an Observation in a chance makes a changed Cause unchanged and then confirmed', () => {
  const earlier = answer('Copilot CLI:conv-c', 'no', '2026-11-29T14:00:00Z');
  const base = changedCause();
  const record = c03Record({ overrides: { chances: [earlier], answers: [...base.answers, earlier] } });
  const res = review({ record, answers: [seen('C03')] });
  assertUnchangedThenConfirmed(res, 70);
  assert.deepEqual(res.cause('C03').observations, ['O01', 'O02', 'O03']);
  const added = res.draft.record.observations.find((o) => o.id === 'O03');
  assert.ok(added, 'the draft lacks O03');
  assert.ok(added.causes.includes('C03'));
});

test('[R59-13] an Observation from a Conversation started before the install counts but is no chance', () => {
  const start = '2026-11-29T13:30:00Z';
  const earlier = answer('Copilot CLI:conv-c', 'no', '2026-11-29T15:00:00Z');
  const base = changedCause();
  const cause = changedCause({ id: 'C05', chances: [earlier], answers: [...base.answers, earlier] });
  const record = reviewRecord({
    causes: [cause],
    observations: [storedObservation('O01', 'C05', 'Medium'), storedObservation('O02', 'C05', 'Medium')],
    installs: [install('2026-11-29T14:00:00Z', [COMMIT])],
  });
  const res = review({
    record,
    start,
    wrong: [blindEntry(start)],
    answers: [seen('C05', start)],
    matches: { 'W1.1': { match: 'C05' } },
  });
  const c05 = res.cause('C05');
  assert.equal(c05.state, 'changed');
  assert.deepEqual(c05.observations, ['O01', 'O02', 'O03']);
  assert.deepEqual(c05.chances, [earlier]);
  assert.deepEqual(c05.fixes, []);
  assert.equal(c05.changeCommit, COMMIT);
});

test('[R59-14] a change commit in no install record gives no chance', () => {
  // An earlier install exists, but it contains another commit only.
  const record = c03Record({ installs: [install(INSTALLED, ['bbbbbbb'])] });
  const res = review({ record, answers: [no('C03')] });
  assertLine(res.lines, '- C03 changed -> changed');
  const c03 = res.cause('C03');
  assert.equal(c03.state, 'changed');
  assert.deepEqual(c03.chances, []);
  assert.deepEqual(c03.fixes, []);
  assert.equal(c03.changeCommit, COMMIT);
});

test('[R59-15] a tracker commit before the start with no install record gives a chance', () => {
  const record = c03Record({ overrides: { trackerCommitAt: INSTALLED, confidence: null }, installs: [] });
  const res = review({ record, answers: [no('C03')] });
  assertOneCleanChance(res.cause('C03'));
});

test('[R59-16] a changed Cause not asked but matched by a blind Observation is unchanged then confirmed', () => {
  // Ten changed Critical Causes rank above C03, so the Recheck does not ask C03.
  const others = Array.from({ length: 10 }, (_, i) => {
    const n = i + 11;
    return changedCause({
      id: `C${n}`,
      step: `Step ${n}`,
      description: `Step ${n} is unclear.`,
      impact: 'Critical',
      observations: [`O${n}`],
      answers: [answer(`Copilot CLI:conv-old-O${n}`, 'seen', '2026-11-20T10:00:00Z')],
      changeCommit: `bbbbb${n}`,
    });
  });
  const record = reviewRecord({
    causes: [changedCause(), ...others],
    observations: [
      storedObservation('O01', 'C03', 'Medium'),
      storedObservation('O02', 'C03', 'Medium'),
      ...others.map((c) => storedObservation(c.observations[0], c.id, 'Critical')),
    ],
    installs: [install(INSTALLED, [COMMIT, ...others.map((c) => c.changeCommit)])],
  });
  const res = review({
    record,
    wrong: [blindEntry(START)],
    answers: others.map((c) => no(c.id)),
    matches: { 'W1.1': { match: 'C03' } },
  });
  assertUnchangedThenConfirmed(res, 70);
  assert.deepEqual(res.cause('C03').observations, ['O01', 'O02', 'O21']);
});

test('[R58-42] a trace to an improved Cause starts a new watching Cause that follows it', () => {
  const chances = [
    answer('Copilot CLI:conv-c', 'no', '2026-11-29T14:00:00Z'),
    answer('Copilot CLI:conv-d', 'no', '2026-11-29T14:10:00Z'),
  ];
  const improved = changedCause({
    state: 'improved',
    chances,
    answers: [...changedCause().answers, ...chances],
    fixes: [{ commit: COMMIT, confidence: 70, result: 'improved', settledAt: '2026-11-29T14:10:00Z' }],
  });
  const record = reviewRecord({
    causes: [improved],
    observations: [storedObservation('O01', 'C03', 'Medium'), storedObservation('O02', 'C03', 'Medium')],
    installs: [install(INSTALLED, [COMMIT])],
  });
  const sentence = 'The next step drops the layout again.';
  const res = review({
    record,
    // The proposal names another step, so the new Cause must take its step from C03.
    wrong: [blindEntry(START, { impact: 'High', step: 'Step 4', sentence })],
    matches: { 'W1.1': { match: 'C03' } },
  });
  assertLine(res.lines, '- W1.1 new -> watching');
  assert.deepEqual(res.cause('C03'), improved);
  const followers = res.draft.record.causes.filter((c) => c.follows === 'C03');
  assert.equal(followers.length, 1);
  const [next] = followers;
  assert.equal(next.id, 'C04');
  assert.equal(next.state, 'watching');
  assert.equal(next.part, SKILL);
  assert.equal(next.step, STEP);
  assert.equal(next.description, sentence);
  assert.equal(next.outcome, 'part change');
  assert.equal(next.fixType, null);
  assert.equal(next.fixReason, null);
  assert.equal(next.impact, 'High');
  assert.deepEqual(next.observations, ['O03']);
  const added = res.draft.record.observations.find((o) => o.id === 'O03');
  assert.ok(added, 'the draft lacks O03');
  assert.ok(added.causes.includes('C04'));
});
