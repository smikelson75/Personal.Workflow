import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CONVERSATION = 'conv-1';
const SECTIONS = [
  '## confirmed',
  '## changed',
  '## watching',
  '## improved',
  '## dismissed',
  '## Requirements misses',
  '## Pending Handoffs',
];
const FIX_REASON = 'No check can read intent.';
const gapText = (area) => `Requirements misses in ${area} go with a question gap in brain-storm. This is a correlation.`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');

const deepKey = (o) => `${o.harness}:${o.conversation}`;

// A health Observation of an earlier Deep Review of `skill`, in its own Conversation.
function observation(id, skill, impact, causes, extra = {}) {
  return {
    id,
    skill,
    harness: 'Copilot CLI',
    conversation: `old-${id}`,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: `Earlier behavior ${id}.`,
    outcomes: [{ impact, outcome: 'Work was done twice.', reason: 'A step was missed.' }],
    impact,
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes,
    recordedAt: '2026-11-20T11:00:00.000Z',
    ...extra,
  };
}

// A requirements miss that a `behavior-spec` Deep Review found in a Handoff from `brain-storm`.
function miss(id, impact, area, causes = []) {
  const artifact = `.workflow/sessions/context-${id}.md`;
  return observation(id, 'behavior-spec', impact, causes, {
    kind: null,
    missLabel: 'requirements miss',
    handoff: { writingSkill: 'brain-storm', usingSkill: 'behavior-spec', artifact },
    askingSkill: 'brain-storm',
    area,
  });
}

// A Cause in format 2 shape. The caller gives what its state needs.
function cause(id, part, step, fields) {
  return {
    id,
    part,
    step,
    description: `Cause text for ${id}.`,
    state: 'watching',
    impact: 'Medium',
    observations: [],
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: FIX_REASON,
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

const install = (version, at, contains) => ({ version, source: 'fedcba9', at, contains });

const handoffKey = (h) => `${h.writingSkill}:${h.artifact}`;

// A format 2 Review Record: the given Causes and Observations, with the deep marks, Cause answers, and
// reviewed Handoffs they imply.
function recordOf({ causes = [], observations = [], installs = [], handoffs = [] } = {}) {
  const deep = {};
  const mark = (skill, key, at) => {
    const date = at.slice(0, 10);
    deep[skill] ??= {};
    deep[skill][key] = { date, path: `skill-review/summaries/${date}-1100-Sched-${skill}.md` };
  };
  const reviewed = [];
  for (const o of observations) {
    mark(o.skill, deepKey(o), o.recordedAt);
    if (!o.handoff) continue;
    reviewed.push({
      id: handoffKey(o.handoff),
      ...o.handoff,
      state: 'reviewed',
      writtenAt: null,
      reviewedAt: o.recordedAt,
      conversation: deepKey(o),
    });
  }
  const filled = causes.map((c) => {
    const seen = observations
      .filter((o) => c.observations.includes(o.id))
      .map((o) => ({ conversation: deepKey(o), answer: 'seen', at: o.recordedAt }));
    for (const chance of c.chances) mark(c.part, chance.conversation, chance.at);
    return { ...c, answers: [...seen, ...c.chances] };
  });
  for (const h of handoffs.filter((x) => x.state === 'reviewed')) mark(h.usingSkill, h.conversation, h.reviewedAt);
  const next = (list) => 1 + Math.max(0, ...list.map((x) => Number(x.id.slice(1))));
  return {
    format: 2,
    deep,
    handoffs: [...reviewed, ...handoffs],
    observations,
    causes: filled,
    installs,
    nextObservation: next(observations),
    nextCause: next(causes),
  };
}

// A Home Repo holding `stored`, and a locked `incubate` input folder whose report is empty unless `wrong`
// gives its What-went-wrong entries. Runs `observation-review` and returns the lines of ledger-draft.md.
function draftView(t, stored, { wrong = [], matches = {} } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s08-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const dir = join(root, 'input');
  const project = join(root, 'Sched');
  mkdirSync(project, { recursive: true });

  const recordFile = join(home, 'skill-review', 'review-record.json');
  putJson(recordFile, stored);

  const log = join(root, 'log', 'events.jsonl');
  const events = [
    { type: 'session.start', data: { sessionId: CONVERSATION }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
    { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
    { type: 'skill.invoked', data: { name: 'incubate' }, id: 'e3', timestamp: '2026-11-29T09:14:05Z', parentId: null },
    { type: 'assistant.message', data: { content: 'Done.' }, id: 'e4', timestamp: '2026-11-29T09:15:10Z', parentId: null },
  ];
  put(log, events.map((r) => JSON.stringify(r)).join('\n') + '\n');

  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: CONVERSATION,
    projectRoot: project,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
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
    return { status: res.status, text: `${res.stdout ?? ''}${res.stderr ?? ''}` };
  };
  const succeed = (command) => {
    const res = run(command);
    assert.equal(res.status, 0, `${command} failed: ${res.text}`);
  };

  succeed('lock');
  succeed('recheck');
  const questions = JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8'));
  assert.deepEqual(questions.asked, [], 'fixture: the Recheck asks about no Cause');
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });

  const before = readFileSync(recordFile);
  succeed('observation-review');
  assert.deepEqual(readFileSync(recordFile), before, 'the Review Record changed');
  assert.equal(existsSync(join(home, 'skill-review', 'ledger.md')), false, 'ledger.md was written to the Home Repo');

  const viewFile = join(dir, 'ledger-draft.md');
  assert.ok(existsSync(viewFile), 'ledger-draft.md was not written');
  return readFileSync(viewFile, 'utf8').split(/\r?\n/);
}

const nonBlank = (lines) => lines.filter((l) => l.trim() !== '');

// The lines under one `## <name>` heading, up to the next `## ` heading.
function sectionLines(view, heading) {
  const from = view.indexOf(heading);
  assert.notEqual(from, -1, `missing heading "${heading}" in:\n${view.join('\n')}`);
  const rest = view.slice(from + 1);
  const to = rest.findIndex((l) => l.startsWith('## '));
  return nonBlank(to === -1 ? rest : rest.slice(0, to));
}

// One Cause entry: from its `### <C>` line to the next heading, without trailing blank lines.
function entryOf(view, id) {
  const from = view.findIndex((l) => l.startsWith(`### ${id} `));
  assert.notEqual(from, -1, `missing entry ${id} in:\n${view.join('\n')}`);
  const rest = view.slice(from + 1);
  const to = rest.findIndex((l) => l.startsWith('## ') || l.startsWith('### '));
  const lines = [view[from], ...(to === -1 ? rest : rest.slice(0, to))];
  while (lines.at(-1) === '') lines.pop();
  return lines;
}

// The Cause IDs of the entries in one section, in order.
const idsIn = (view, heading) =>
  sectionLines(view, heading)
    .filter((l) => l.startsWith('### '))
    .map((l) => l.split(' ')[1]);

test('[R57-17] a confirmed part change Cause shows its Fix type and Fix reason', (t) => {
  const view = draftView(
    t,
    recordOf({
      observations: [
        observation('O01', 'pull-work', 'Medium', ['C01']),
        observation('O02', 'pull-work', 'Low', ['C01']),
        observation('O03', 'pull-work', 'Low', ['C02']),
      ],
      causes: [
        cause('C01', 'pull-work', 'Step 2', {
          state: 'confirmed',
          observations: ['O01', 'O02'],
          fixType: 'check or script',
          fixReason: 'A script can find the gap.',
        }),
        cause('C02', 'pull-work', 'Step 4', { impact: 'Low', observations: ['O03'] }),
      ],
    }),
  );

  assert.deepEqual(entryOf(view, 'C01'), [
    '### C01 pull-work Step 2',
    'State: confirmed',
    'Impact: Medium',
    'Observations: O01, O02 (2)',
    'Chances to recur: 0',
    'Outcome: part change',
    'Fix type: check or script',
    'Fix reason: A script can find the gap.',
    '',
    'Cause text for C01.',
  ]);
  // A Cause that is not confirmed shows no Fix type, even when one is stored.
  assert.deepEqual(entryOf(view, 'C02'), [
    '### C02 pull-work Step 4',
    'State: watching',
    'Impact: Low',
    'Observations: O03 (1)',
    'Chances to recur: 0',
    'Outcome: part change',
    '',
    'Cause text for C02.',
  ]);
});

// A changed C01 with two stored Observations, and the given change fields and installs.
function changedRecord(fields, installs) {
  return recordOf({
    observations: [
      observation('O01', 'pull-work', 'Medium', ['C01']),
      observation('O02', 'pull-work', 'Low', ['C01']),
    ],
    causes: [
      cause('C01', 'pull-work', 'Step 2', {
        state: 'changed',
        observations: ['O01', 'O02'],
        changeCommit: 'd4d4d4d',
        ...fields,
      }),
    ],
    installs,
  });
}

const changedEntry = (state, chances) => [
  '### C01 pull-work Step 2',
  `State: ${state}`,
  'Impact: Medium',
  'Observations: O01, O02 (2)',
  `Chances to recur: ${chances}`,
  'Outcome: part change',
  'Change commit: d4d4d4d',
  '',
  'Cause text for C01.',
];

test('[R59-24] a changed Cause with no install shows changed, not yet installed', (t) => {
  // The one install record does not contain the change commit.
  const view = draftView(t, changedRecord({}, [install('9f9f9f9', '2026-11-27T08:00:00Z', [])]));

  assert.deepEqual(entryOf(view, 'C01'), changedEntry('changed, not yet installed', 0));
});

test('[R59-25] a changed Cause shows the version of the earliest install that holds its commit', (t) => {
  const chance = { conversation: 'Copilot CLI:later-1', answer: 'no', at: '2026-11-29T08:00:00.000Z' };
  const view = draftView(
    t,
    changedRecord({ chances: [chance] }, [
      install('5e5e5e5', '2026-11-28T08:00:00Z', ['d4d4d4d']),
      install('0b0b0b0', '2026-11-25T08:00:00Z', []),
      install('1a2b3c4', '2026-11-27T08:00:00Z', ['d4d4d4d']),
    ]),
  );

  assert.deepEqual(entryOf(view, 'C01'), changedEntry('changed, installed 1a2b3c4', 1));
});

test('[R59-26] a tracker commit with no install shows changed, installed at commit time', (t) => {
  const view = draftView(
    t,
    changedRecord({ trackerCommitAt: '2026-11-27T08:00:00Z' }, [install('9f9f9f9', '2026-11-28T08:00:00Z', [])]),
  );

  assert.deepEqual(entryOf(view, 'C01'), changedEntry('changed, installed at commit time', 0));
});

test('[R60-38] sections follow the state order and entries follow Impact, count, then ID', (t) => {
  const one = (id, causeId, impact) => observation(id, 'pull-work', impact, [causeId]);
  const watching = (id, impact, observations) =>
    cause(id, 'pull-work', `Step ${id}`, { impact, observations });
  const chance = (n) => ({ conversation: `Copilot CLI:later-${n}`, answer: 'no', at: `2026-11-2${n}T08:00:00.000Z` });

  const view = draftView(
    t,
    recordOf({
      observations: [
        one('O01', 'C100', 'High'),
        one('O02', 'C99', 'High'),
        one('O03', 'C05', 'Critical'),
        one('O04', 'C06', 'High'),
        one('O05', 'C06', 'Medium'),
        one('O13', 'C06', 'Low'),
        one('O06', 'C01', 'High'),
        one('O07', 'C01', 'Low'),
        one('O08', 'C02', 'Medium'),
        one('O09', 'C02', 'Low'),
        one('O10', 'C03', 'Medium'),
        one('O11', 'C03', 'Low'),
        one('O12', 'C04', 'Medium'),
      ],
      // Stored in an order that matches neither the section order nor the entry order.
      causes: [
        watching('C100', 'High', ['O01']),
        cause('C04', 'pull-work', 'Step 4', {
          state: 'dismissed',
          observations: ['O12'],
          dismissed: { reason: 'model habit', name: 'claude-sonnet-5-5' },
        }),
        watching('C99', 'High', ['O02']),
        cause('C03', 'pull-work', 'Step 3', {
          state: 'improved',
          observations: ['O10', 'O11'],
          changeCommit: 'e5e5e5e',
          chances: [chance(7), chance(8)],
          fixes: [{ commit: 'e5e5e5e', confidence: null, result: 'improved', settledAt: '2026-11-28T08:00:00.000Z' }],
        }),
        cause('C05', 'pull-work', 'Step 5', { state: 'confirmed', impact: 'Critical', observations: ['O03'] }),
        cause('C02', 'pull-work', 'Step 2', { state: 'changed', observations: ['O08', 'O09'], changeCommit: 'd4d4d4d' }),
        cause('C01', 'pull-work', 'Step 1', { state: 'confirmed', impact: 'High', observations: ['O06', 'O07'] }),
        cause('C06', 'pull-work', 'Step 6', { state: 'confirmed', impact: 'High', observations: ['O04', 'O05', 'O13'] }),
      ],
      installs: [install('1a2b3c4', '2026-11-26T08:00:00Z', ['e5e5e5e'])],
    }),
  );

  assert.equal(view[0], '# Review Record');
  assert.deepEqual(view.filter((l) => l.startsWith('## ')), SECTIONS);
  assert.deepEqual(idsIn(view, '## confirmed'), ['C05', 'C06', 'C01']);
  assert.deepEqual(idsIn(view, '## changed'), ['C02']);
  assert.deepEqual(idsIn(view, '## watching'), ['C99', 'C100']);
  assert.deepEqual(idsIn(view, '## improved'), ['C03']);
  assert.deepEqual(idsIn(view, '## dismissed'), ['C04']);
  view.forEach((line, i) => {
    if (/^##+ /.test(line)) assert.equal(view[i - 1], '', `no blank line before "${line}"`);
  });
});

test('[R60-39] entries show the question gap, dismissal, offered confidence, and followed Cause', (t) => {
  const chance = (n) => ({ conversation: `Copilot CLI:later-${n}`, answer: 'no', at: `2026-11-2${n}T08:00:00.000Z` });
  const stored = recordOf({
    observations: [
      observation('O01', 'pull-work', 'Medium', ['C03']),
      observation('O02', 'pull-work', 'Low', ['C03']),
      miss('O03', 'High', ['5: inputs'], ['C04']),
      miss('O04', 'Low', ['5: inputs'], ['C04']),
      observation('O05', 'pull-work', 'Low', ['C05']),
      observation('O06', 'conventional-commit', 'Medium', ['C06']),
      observation('O07', 'conventional-commit', 'Low', ['C06']),
      observation('O08', 'pull-work', 'Low', ['C07'], { recordedAt: '2026-11-29T11:00:00.000Z' }),
      observation('O09', 'pull-work', 'Low', ['C08']),
    ],
    causes: [
      cause('C03', 'pull-work', 'Step 2', {
        state: 'improved',
        observations: ['O01', 'O02'],
        changeCommit: 'e5e5e5e',
        chances: [chance(7), chance(8)],
        fixes: [{ commit: 'e5e5e5e', confidence: null, result: 'improved', settledAt: '2026-11-28T08:00:00.000Z' }],
      }),
      cause('C04', 'brain-storm', 'question gap 5: inputs', {
        state: 'confirmed',
        impact: 'High',
        observations: ['O03', 'O04'],
        gapArea: '5: inputs',
        description: gapText('5: inputs'),
        fixType: 'new prose',
        fixReason: 'No rule asks about inputs.',
      }),
      cause('C05', 'pull-work', 'Step 5', {
        state: 'dismissed',
        impact: 'Low',
        observations: ['O05'],
        dismissed: { reason: 'model habit', name: 'claude-sonnet-5-5' },
      }),
      cause('C06', 'conventional-commit', 'Step 1', {
        state: 'changed',
        observations: ['O06', 'O07'],
        changeCommit: 'd4d4d4d',
        confidence: 60,
      }),
      cause('C07', 'pull-work', 'Step 2', { impact: 'Low', observations: ['O08'], follows: 'C03' }),
      cause('C08', 'pull-work', 'Step 8', {
        state: 'dismissed',
        impact: 'Low',
        observations: ['O09'],
        dismissed: { reason: 'not recurring', name: null },
      }),
    ],
    installs: [install('1a2b3c4', '2026-11-26T08:00:00Z', ['e5e5e5e'])],
  });
  // C08 was dismissed after its last 3 Recheck answers were `no`.
  for (const day of ['21', '22', '23']) {
    const conversation = `Copilot CLI:clean-${day}`;
    const at = `2026-11-${day}T08:00:00.000Z`;
    stored.causes.find((c) => c.id === 'C08').answers.push({ conversation, answer: 'no', at });
    stored.deep['pull-work'][conversation] = {
      date: `2026-11-${day}`,
      path: `skill-review/summaries/2026-11-${day}-1100-Sched-pull-work.md`,
    };
  }
  const view = draftView(t, stored);

  assert.deepEqual(entryOf(view, 'C04'), [
    '### C04 brain-storm question gap 5: inputs',
    'State: confirmed',
    'Impact: High',
    'Question gap: 5: inputs',
    'Observations: O03, O04 (2)',
    'Chances to recur: 0',
    'Outcome: part change',
    'Fix type: new prose',
    'Fix reason: No rule asks about inputs.',
    '',
    gapText('5: inputs'),
  ]);
  assert.deepEqual(entryOf(view, 'C05'), [
    '### C05 pull-work Step 5',
    'State: dismissed (model habit, claude-sonnet-5-5)',
    'Impact: Low',
    'Observations: O05 (1)',
    'Chances to recur: 0',
    'Outcome: part change',
    '',
    'Cause text for C05.',
  ]);
  assert.deepEqual(entryOf(view, 'C08'), [
    '### C08 pull-work Step 8',
    'State: dismissed (not recurring)',
    'Impact: Low',
    'Observations: O09 (1)',
    'Chances to recur: 0',
    'Outcome: part change',
    '',
    'Cause text for C08.',
  ]);
  assert.deepEqual(entryOf(view, 'C06'), [
    '### C06 conventional-commit Step 1',
    'State: changed, not yet installed',
    'Impact: Medium',
    'Observations: O06, O07 (2)',
    'Chances to recur: 0',
    'Outcome: part change',
    'Change commit: d4d4d4d',
    'Offered confidence: 60%',
    '',
    'Cause text for C06.',
  ]);
  assert.deepEqual(entryOf(view, 'C07'), [
    '### C07 pull-work Step 2',
    'State: watching',
    'Impact: Low',
    'Observations: O08 (1)',
    'Chances to recur: 0',
    'Outcome: part change',
    'Follows: C03',
    '',
    'Cause text for C07.',
  ]);
  assert.deepEqual(entryOf(view, 'C03'), [
    '### C03 pull-work Step 2',
    'State: improved',
    'Impact: Medium',
    'Observations: O01, O02 (2)',
    'Chances to recur: 2',
    'Outcome: part change',
    '',
    'Cause text for C03.',
  ]);
});

test('[R60-46] the view shows the Cause and Observation of the reviewed report', (t) => {
  const view = draftView(t, recordOf(), {
    wrong: [
      {
        behavior: 'The skill rewrote the file.',
        outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
        quotes: [{ time: '09:15:10', text: 'Done.' }],
        rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
        extraSpend: null,
        causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
        area: [],
        change: 'Ask before rewriting.',
        kind: 'rule adherence',
      },
    ],
    matches: { 'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: FIX_REASON } },
  });

  const watching = sectionLines(view, '## watching');
  assert.ok(watching.includes('### C01 incubate Step 3'), `missing C01 under watching:\n${view.join('\n')}`);
  assert.ok(watching.includes('Observations: O01 (1)'), `missing O01 under watching:\n${view.join('\n')}`);
});

test('[R60-40] the view of an empty record holds None. in every section', (t) => {
  const view = draftView(t, recordOf());

  assert.deepEqual(nonBlank(view), ['# Review Record', ...SECTIONS.flatMap((heading) => [heading, 'None.'])]);
  for (const heading of SECTIONS) {
    assert.equal(view[view.indexOf(heading) - 1], '', `no blank line before "${heading}"`);
  }
});

test('[R83-22] requirements misses with no Cause are listed under each of their Areas', (t) => {
  const view = draftView(
    t,
    recordOf({
      observations: [
        miss('O01', 'High', ['5: inputs']),
        miss('O02', 'Low', ['4: non-goals', '2: user context']),
        // Traced to a question gap, so these two are not listed.
        miss('O03', 'Medium', ['3: failures'], ['C01']),
        miss('O04', 'Low', ['3: failures'], ['C01']),
        // Not a requirements miss.
        observation('O05', 'pull-work', 'Low', ['C02']),
      ],
      causes: [
        cause('C01', 'brain-storm', 'question gap 3: failures', {
          state: 'confirmed',
          observations: ['O03', 'O04'],
          gapArea: '3: failures',
          description: gapText('3: failures'),
        }),
        cause('C02', 'pull-work', 'Step 2', { impact: 'Low', observations: ['O05'] }),
      ],
    }),
  );

  assert.deepEqual(sectionLines(view, '## Requirements misses'), [
    '### 2: user context',
    '- O02 Low: Earlier behavior O02.',
    '### 4: non-goals',
    '- O02 Low: Earlier behavior O02.',
    '### 5: inputs',
    '- O01 High: Earlier behavior O01.',
  ]);
});

test('[R55-61] pending Handoffs are listed by artifact with their age in whole days', (t) => {
  const pending = (writingSkill, usingSkill, artifact, writtenAt) => ({
    id: `${writingSkill}:${artifact}`,
    writingSkill,
    usingSkill,
    artifact,
    state: 'pending',
    writtenAt,
  });
  const view = draftView(
    t,
    recordOf({
      handoffs: [
        // 2 days and 23 hours before the run.
        pending('brain-storm', 'behavior-spec', '.workflow/sessions/context-9.md', '2026-11-27T15:05:00Z'),
        {
          ...pending('behavior-spec', 'work-planner', '.workflow/specs/app-spec.md', '2026-11-10T14:05:00Z'),
          state: 'reviewed',
          reviewedAt: '2026-11-12T14:05:00.000Z',
          conversation: 'Copilot CLI:old-plan',
        },
        pending('incubate', 'brain-storm', '.workflow/incubations/idea.md', '2026-11-20T14:05:00Z'),
      ],
    }),
  );

  assert.deepEqual(sectionLines(view, '## Pending Handoffs'), [
    '- .workflow/incubations/idea.md (incubate -> brain-storm), 10 days',
    '- .workflow/sessions/context-9.md (brain-storm -> behavior-spec), 2 days',
  ]);
});
