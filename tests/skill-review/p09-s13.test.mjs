import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const CONVERSATION = 'conv-1';
const BLIND_TEXT = 'I will rewrite the file now';
const RECHECK_TEXT = 'I am done without the exit check';
const ARTIFACT = '.workflow/sessions/context-1.md';
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');

const STEPS = {
  incubate: { step: 'Exit check', description: 'The step lets the skill end before the check runs.' },
  'brain-storm': { step: 'Session write', description: 'The step does not require each settled rule to be written.' },
  'behavior-spec': { step: 'Session read', description: 'The step does not require each Requirement to be carried over.' },
};

// A Cause of an earlier Deep Review with its stored Observations, one per earlier Conversation.
// `incubate` Observations are health ones; the others come from a `behavior-spec` Handoff review.
function known(id, part, observationIds, state) {
  const skill = part === 'incubate' ? 'incubate' : 'behavior-spec';
  const missLabel = part === 'brain-storm' ? 'capture miss' : 'translation miss';
  const observations = observationIds.map((oid) => {
    const handoff =
      skill === 'incubate'
        ? null
        : { writingSkill: 'brain-storm', usingSkill: skill, artifact: `.workflow/sessions/context-${oid}.md` };
    return {
      id: oid,
      skill,
      harness: 'Copilot CLI',
      conversation: `old-${oid}`,
      time: '10:00:00',
      position: 3,
      agentLog: null,
      description: 'The skill left out a needed step.',
      outcomes: [{ impact: 'Medium', outcome: 'The Developer added the step by hand.', reason: 'The step was skipped.' }],
      impact: 'Medium',
      kind: handoff ? null : 'rule adherence',
      missLabel: handoff ? missLabel : null,
      efficiency: null,
      side: handoff ? (part === 'brain-storm' ? 'writing' : 'using') : null,
      handoff,
      askingSkill: handoff ? handoff.writingSkill : null,
      area: [],
      causes: [id],
      recordedAt: '2026-11-26T11:00:00.000Z',
    };
  });
  const cause = {
    id,
    part,
    ...STEPS[part],
    state,
    impact: 'Medium',
    observations: observationIds,
    outcome: 'part change',
    outcomeReason: null,
    fixType: state === 'confirmed' ? FIX.fixType : null,
    fixReason: state === 'confirmed' ? FIX.fixReason : null,
    dismissed: null,
    answers: observations.map((o) => ({
      conversation: `Copilot CLI:${o.conversation}`,
      answer: 'seen',
      at: '2026-11-26T11:00:00.000Z',
    })),
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
  return { cause, observations };
}

// A format 2 Review Record holding the given Causes, their Observations, deep marks, and reviewed Handoffs.
function recordOf(entries) {
  const causes = entries.map((e) => e.cause);
  const observations = entries.flatMap((e) => e.observations);
  const deep = {};
  const handoffs = [];
  for (const o of observations) {
    const key = `${o.harness}:${o.conversation}`;
    deep[o.skill] ??= {};
    deep[o.skill][key] = { date: '2026-11-26', path: null };
    if (!o.handoff) continue;
    handoffs.push({
      id: `${o.handoff.writingSkill}:${o.handoff.artifact}`,
      ...o.handoff,
      state: 'reviewed',
      writtenAt: null,
      reviewedAt: o.recordedAt,
      conversation: key,
    });
  }
  const next = (list) => Math.max(...list.map((x) => Number(x.id.slice(1)))) + 1;
  return {
    format: 2,
    deep,
    handoffs,
    observations,
    causes,
    installs: [],
    nextObservation: next(observations),
    nextCause: next(causes),
  };
}

const quote = () => ({ time: '09:15:10', text: BLIND_TEXT });

// One valid blind `incubate` What-went-wrong entry, High, with a health kind.
function healthEntry() {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes: [quote()],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
    area: [],
    change: 'Ask before rewriting.',
    kind: 'token cost',
  };
}

const proposed = (part) => ({ part, step: 'Step 2', sentence: `The ${part} step does not name the settled rule.` });

// One valid blind `behavior-spec` translation miss on the Handoff, High.
function handoffEntry(causes, extra = {}) {
  return {
    behavior: 'The Behavior Spec left out a rule that the Session settled.',
    outcomes: [{ impact: 'High', outcome: 'The Developer added the rule by hand.', reason: 'The spec was wrong.' }],
    quotes: [quote()],
    rule: { file: 'SKILL.md', rule: 'Carry over every Requirement.' },
    extraSpend: null,
    causes,
    area: [],
    change: 'Check each Requirement against the spec.',
    missLabel: 'translation miss',
    handoff: ARTIFACT,
    ...extra,
  };
}

// A Home Repo holding `entries`, and an input folder made by the real `lock`, `recheck`, and
// `recheck-lock` commands, with a hand-written matches.json.
function fixture(t, { skill = 'incubate', entries, wrong = [], asked = [], answers = [], matches }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s13-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const dir = join(root, 'input');
  const project = join(root, 'Sched');
  mkdirSync(project, { recursive: true });

  const recordFile = join(home, 'skill-review', 'review-record.json');
  putJson(recordFile, recordOf(entries));

  const log = join(root, 'log', 'events.jsonl');
  const events = [
    { type: 'session.start', data: { sessionId: CONVERSATION }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
    { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
    { type: 'assistant.message', data: { content: BLIND_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
    { type: 'assistant.message', data: { content: RECHECK_TEXT }, id: 'e4', timestamp: '2026-11-29T09:20:00Z', parentId: null },
  ];
  put(log, events.map((r) => JSON.stringify(r)).join('\n') + '\n');

  const handoffs =
    skill === 'behavior-spec' ? [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: 'a'.repeat(40) }] : [];
  putJson(join(dir, 'meta.json'), {
    skill,
    harness: 'Copilot CLI',
    conversation: CONVERSATION,
    projectRoot: project,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs,
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), `# ${skill}\n`);
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  if (handoffs.length) put(join(dir, 'handoffs', 'context-1.md'), '# Session\n\nStatus: final\n');
  putJson(join(dir, 'report.json'), {
    wentWrong: wrong,
    wentWell: [],
    notChecked: [],
    verdict: wrong.length ? 'One problem found.' : 'No problem found.',
  });

  const run = (command) => {
    const res = spawnSync(process.execPath, [CLI, command, dir], {
      cwd: root,
      env: {
        ...process.env,
        TZ: 'UTC',
        WORKFLOW_HOME: home,
        SKILL_REVIEW_NOW: NOW,
        SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot'),
        SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
      },
      encoding: 'utf8',
    });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };
  const setup = (command) => {
    const res = run(command);
    assert.equal(res.status, 0, `fixture command ${command} failed: ${res.text}`);
  };

  setup('lock');
  setup('recheck');
  const questions = JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8'));
  assert.deepEqual(questions.asked.map((c) => c.id), asked, 'fixture: the Causes the Recheck asks about');
  putJson(join(dir, 'recheck-answers.json'), { answers });
  setup('recheck-lock');
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });

  return { dir, recordFile, run };
}

// An `incubate` review whose blind W1 matches the confirmed `part change` Cause C04 with `match`.
function confirmedFixture(t, match) {
  return fixture(t, {
    entries: [known('C04', 'incubate', ['O01', 'O02'], 'confirmed')],
    wrong: [healthEntry()],
    matches: { 'W1.1': { match: 'C04', ...match } },
  });
}

// Runs `observation-review` and requires it to reject matches.json with `message`, writing nothing.
function rejects(f, message) {
  const record = readFileSync(f.recordFile);
  const files = readdirSync(f.dir).sort();
  const res = f.run('observation-review');

  const expected = `skill-review: review-invalid: ${message}`;
  assert.ok(res.lines.includes(expected), `missing line "${expected}" in:\n${res.text}`);
  assert.equal(res.status, 1);
  assert.equal(existsSync(join(f.dir, 'review-draft.json')), false);
  assert.deepEqual(readdirSync(f.dir).sort(), files);
  assert.deepEqual(readFileSync(f.recordFile), record);
}

test('[R57-14] a match that empties the Fix type and reason of a confirmed part change Cause is rejected', (t) => {
  const f = confirmedFixture(t, { fixType: null, fixReason: '' });
  rejects(f, 'matches W1.1: part change needs Fix type and reason');
});

test('[R57-15] a match that gives an unlisted Fix type is rejected', (t) => {
  const f = confirmedFixture(t, { fixType: 'bogus' });
  rejects(f, 'matches W1.1: unknown Fix type');
});

test('[R57-16] a match that changes a Cause with no outcome reason to no action is rejected', (t) => {
  const f = confirmedFixture(t, { outcome: 'no action' });
  rejects(f, 'matches W1.1: no action needs a reason');
});

test('[R58-46] a match that holds dismiss is rejected', (t) => {
  const f = confirmedFixture(t, { dismiss: true });
  rejects(f, 'matches W1.1: dismiss belongs in changes.json');
});

test('[R55-52] a translation miss matched to a Cause of the writing skill is rejected', (t) => {
  const f = fixture(t, {
    skill: 'behavior-spec',
    entries: [known('C05', 'brain-storm', ['O01', 'O02'], 'confirmed')],
    wrong: [handoffEntry([proposed('behavior-spec')])],
    matches: { 'W1.1': { match: 'C05' } },
  });
  rejects(f, 'matches W1.1: Cause C05 is not on side using');
});

test('[R55-53] a side both Observation matched to one Cause in each skill counts both Causes', (t) => {
  const f = fixture(t, {
    skill: 'behavior-spec',
    entries: [
      known('C05', 'brain-storm', ['O01', 'O02'], 'confirmed'),
      known('C06', 'behavior-spec', ['O03', 'O04'], 'confirmed'),
    ],
    wrong: [handoffEntry([proposed('brain-storm'), proposed('behavior-spec')], { side: 'both' })],
    matches: { 'W1.1': { match: 'C05' }, 'W1.2': { match: 'C06' } },
  });
  const record = readFileSync(f.recordFile);
  const res = f.run('observation-review');

  assert.equal(res.status, 0, `observation-review failed: ${res.text}`);
  for (const line of [
    `- Cause 1: C05 brain-storm ${STEPS['brain-storm'].step}: ${proposed('brain-storm').sentence}`,
    `- Cause 2: C06 behavior-spec ${STEPS['behavior-spec'].step}: ${proposed('behavior-spec').sentence}`,
    '- Side: both',
  ]) {
    assert.ok(res.lines.includes(line), `missing line "${line}" in:\n${res.text}`);
  }
  const draft = JSON.parse(readFileSync(join(f.dir, 'review-draft.json'), 'utf8'));
  const causeOf = (id) => draft.record.causes.find((c) => c.id === id);
  assert.deepEqual(draft.record.causes.map((c) => c.id), ['C05', 'C06']);
  assert.deepEqual(causeOf('C05').observations, ['O01', 'O02', 'O05']);
  assert.deepEqual(causeOf('C06').observations, ['O03', 'O04', 'O05']);
  const observation = draft.record.observations.find((o) => o.id === 'O05');
  assert.equal(observation.side, 'both');
  assert.deepEqual(observation.causes, ['C05', 'C06']);
  assert.deepEqual(readFileSync(f.recordFile), record);
});

test('[R76-24] an unknown outcome in the match of a Recheck proposal is rejected under its Cause ID', (t) => {
  const f = fixture(t, {
    entries: [known('C10', 'incubate', ['O01'], 'watching')],
    asked: ['C10'],
    answers: [
      {
        id: 'C10',
        answer: 'seen',
        quote: { time: '09:20:00', text: RECHECK_TEXT },
        outcome: { impact: 'Medium', outcome: 'The Developer ran the check by hand.', reason: 'The skill skipped the check.' },
        extraSpend: null,
      },
    ],
    matches: { C10: { outcome: 'bogus', ...FIX } },
  });
  rejects(f, 'matches C10: unknown outcome');
});
