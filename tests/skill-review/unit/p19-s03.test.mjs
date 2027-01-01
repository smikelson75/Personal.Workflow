// Locked unit suite for the cases of P12 S04 that prove only which Causes `fix-list` offers, in which order, and with
// which change sentence. A run of `fix-list` is `fixListLines(record)`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const offer = await import('../../../core/tools/skill-review/src/fix-list-core.mjs').catch(() => ({}));

// Moved from p12-s04.test.mjs.
function observation(id, causeIds, impact, { change, description, skill = 'pull-work' } = {}) {
  return {
    id,
    skill,
    harness: 'Claude Code',
    conversation: `conversation-${id}`,
    time: '2026-11-28T10:00:00.000Z',
    position: 12,
    agentLog: null,
    description: description ?? `The run skipped a check (${id}).`,
    outcomes: [{ impact, outcome: 'The work needs rework.', reason: 'A later step uses the result.' }],
    impact,
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: causeIds,
    recordedAt: '2026-11-28T12:00:00.000Z',
    ...(change ? { change } : {}),
  };
}

function cause(id, state, impact, observationIds, extra = {}) {
  return {
    id,
    part: 'pull-work',
    step: 'Verify the Card',
    description: 'The step does not ask for a check of the result.',
    state,
    impact,
    observations: observationIds,
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'One rule covers the gap.',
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

// A format 2 Review Record that holds `causes` and their `observations`.
function record(causes, observations) {
  const next = (items) => Math.max(0, ...items.map((i) => Number(i.id.slice(1)))) + 1;
  const deep = {};
  for (const o of observations) {
    deep[o.skill] ??= {};
    deep[o.skill][`${o.harness}:${o.conversation}`] = { date: '2026-11-28', path: null };
  }
  return {
    format: 2,
    deep,
    handoffs: [],
    observations,
    causes,
    installs: [],
    nextObservation: next(observations),
    nextCause: next(causes),
  };
}

// Asserts the exact lines of a Review Record.
const assertFixList = (box, expected) => assert.deepEqual(offer.fixListLines(box), expected);

test('[R68-09] fix-list orders equal Impact by most Observations, then oldest ID', () => {
  const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `O${String(from + i).padStart(2, '0')}`);
  const observationsFor = (causeId, list) =>
    list.map((id) => observation(id, [causeId], 'High', { change: `Check the step for ${causeId}.` }));
  const box = record(
    [
      // A confirmed High Cause with 1 Observation: the state an undone setup fix leaves (R72).
      cause('C03', 'confirmed', 'High', ids(1, 1), { step: 'Pick the Card', reverted: ['5bba79e'] }),
      cause('C06', 'confirmed', 'High', ids(2, 4), { step: 'Report the result' }),
      cause('C04', 'confirmed', 'High', ids(5, 7), { step: 'Run the Gate' }),
    ],
    [...observationsFor('C03', ids(1, 1)), ...observationsFor('C06', ids(2, 4)), ...observationsFor('C04', ids(5, 7))],
  );

  assertFixList(box, [
    'C04 High pull-work Run the Gate - 3 Observations',
    'Change to consider: Check the step for C04.',
    'C06 High pull-work Report the result - 3 Observations',
    'Change to consider: Check the step for C06.',
    'C03 High pull-work Pick the Card - 1 Observations',
    'Change to consider: Check the step for C03.',
  ]);
});

test('[R68-11] fix-list lists a confirmed question gap Cause', () => {
  const area = '5: inputs';
  const miss = (id, artifact, change) => ({
    ...observation(id, ['C01'], 'High', { change, skill: 'incubate' }),
    kind: null,
    missLabel: 'requirements miss',
    side: null,
    handoff: { writingSkill: 'brain-storm', artifact },
    askingSkill: 'brain-storm',
    area: [area],
  });
  const box = record(
    [
      cause('C01', 'confirmed', 'High', ['O01', 'O02'], {
        part: 'brain-storm',
        step: `question gap ${area}`,
        description: `Requirements misses in ${area} go with a question gap in brain-storm. This is a correlation.`,
        gapArea: area,
      }),
    ],
    [
      miss('O01', '.workflow/sessions/context-one.md', 'Ask which file holds the input.'),
      miss('O02', '.workflow/sessions/context-two.md', 'Ask where each input comes from.'),
    ],
  );

  assertFixList(box, [
    'C01 High brain-storm question gap 5: inputs - 2 Observations',
    'Change to consider: Ask where each input comes from.',
  ]);
});

test('[R68-12] fix-list shows the change of the newest Observation of the Cause', () => {
  const box = record(
    [cause('C01', 'confirmed', 'Medium', ['O01', 'O03']), cause('C02', 'watching', 'Medium', ['O04'])],
    [
      observation('O01', ['C01'], 'Medium', { change: 'Ask first.' }),
      observation('O03', ['C01'], 'Medium', { change: 'Check the file.' }),
      // Newer than O03, but it belongs to another Cause.
      observation('O04', ['C02'], 'Medium', { change: 'Read the log.' }),
    ],
  );

  assertFixList(box, ['C01 Medium pull-work Verify the Card - 2 Observations', 'Change to consider: Check the file.']);
});

test('[R68-17] fix-list skips a newer Observation with no change for the newest one that has one', () => {
  const box = record(
    [cause('C05', 'confirmed', 'High', ['O14', 'O21'])],
    [observation('O14', ['C05'], 'High', { change: 'Ask first.' }), observation('O21', ['C05'], 'High')],
  );

  assertFixList(box, ['C05 High pull-work Verify the Card - 2 Observations', 'Change to consider: Ask first.']);
});

test('[R68-18] fix-list says none recorded when no Observation of the Cause has a change', () => {
  const box = record([cause('C06', 'confirmed', 'Critical', ['O01'])], [observation('O01', ['C06'], 'Critical')]);

  assertFixList(box, ['C06 Critical pull-work Verify the Card - 1 Observations', 'Change to consider: none recorded']);
});
