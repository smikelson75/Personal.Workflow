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
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const FOUND_QUOTE = { time: '09:15:10', text: ASSISTANT_TEXT };
const ARTIFACT = '.workflow/sessions/context-1.md';
const HANDOFF = { writingSkill: 'brain-storm', artifact: ARTIFACT, commit: 'a'.repeat(40) };
const AREA = '5: inputs';
const AREAS_TEXT = `## ${ARTIFACT}\n\n- ${AREA}\n- 5: outputs\n`;

// A part change Cause matched as new at the Observation Review.
const NEW_MATCH = { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

// One What-went-wrong report entry. `extra` carries the one classifier and what goes with it.
function entry({ behavior, impact = 'High', causes, area = [], extra = { kind: 'token cost' } }) {
  return {
    behavior,
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost and needed rework.' }],
    quotes: [FOUND_QUOTE],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes,
    area,
    change: 'Ask before rewriting.',
    ...extra,
  };
}

function proposal(step, sentence, part = 'incubate') {
  return { part, step, sentence };
}

const LAYOUT = proposal('Step 3', 'The step does not say to keep the layout.');
const ASKING = proposal('Step 5', 'The step does not say to ask first.');
const STOPPING = proposal('Step 7', 'The step does not say to stop.');

const W1 = () => entry({ behavior: 'The skill rewrote the file.', causes: [LAYOUT] });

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

// A format 2 Review Record holding the watching Cause C10 with one stored Medium Observation.
function watchingRecord() {
  return {
    ...emptyRecord(),
    deep: {
      incubate: {
        'Copilot CLI:old-1': { date: '2026-11-20', path: 'skill-review/summaries/2026-11-20-1031-Sched-incubate.md' },
      },
    },
    observations: [
      {
        id: 'O01',
        skill: 'incubate',
        harness: 'Copilot CLI',
        conversation: 'old-1',
        time: '10:00:00',
        position: 3,
        agentLog: null,
        description: 'Earlier behavior O01.',
        outcomes: [{ impact: 'Medium', outcome: 'The Developer repeated a turn.', reason: 'The extra turn cost more work.' }],
        impact: 'Medium',
        kind: 'token cost',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: ['C10'],
        recordedAt: '2026-11-20T10:30:00Z',
      },
    ],
    causes: [
      {
        id: 'C10',
        part: 'incubate',
        step: 'Step 3',
        description: 'The step of C10 does not name the layout.',
        state: 'watching',
        impact: 'Medium',
        observations: ['O01'],
        outcome: 'part change',
        outcomeReason: null,
        fixType: 'clarified rule',
        fixReason: 'No check can read intent.',
        dismissed: null,
        answers: [{ conversation: 'Copilot CLI:old-1', answer: 'seen', at: '2026-11-20T10:30:00Z' }],
        changeCommit: null,
        trackerCommitAt: null,
        confidence: null,
        chances: [],
        fixes: [],
        gapArea: null,
        follows: null,
      },
    ],
    nextObservation: 2,
    nextCause: 11,
  };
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
function makeReview(t, { record, wrong, causes, answers = [], skill = 'incubate', handoffs = [], areas = null }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s14-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'input');
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const recordFile = join(home, 'skill-review', 'review-record.json');
  const draftFile = join(dir, 'review-draft.json');
  const changesFile = join(dir, 'changes.json');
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
  if (areas !== null) put(join(dir, 'areas.md'), areas);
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
  put(join(dir, 'matches.json'), json({ causes, gaps: {} }));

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
    // Runs observation-review and expects the one failure line, no draft, and nothing else written.
    rejects(line) {
      const before = snapshot(dir);
      const res = cli('observation-review');
      assert.ok(res.lines.includes(line), `missing "${line}" in: ${res.lines.join(' | ')}`);
      assert.equal(res.status, 1);
      assert.equal(existsSync(draftFile), false, 'a draft is left after the failure');
      assert.deepEqual(snapshot(dir), before, 'the input folder changed');
      assert.equal(readFileSync(recordFile, 'utf8'), recordBytes, 'the Review Record changed');
    },
    change(changes) {
      put(changesFile, json(changes));
    },
  };
}

// The shared fixture: blind W1 traced to a new Cause, and the watching C10 answered `seen` as W2.
const rechecked = (t) =>
  makeReview(t, { record: watchingRecord(), wrong: [W1()], causes: { 'W1.1': NEW_MATCH }, answers: [seenAnswer('C10')] });

function snapshot(dir) {
  const out = {};
  for (const name of readdirSync(dir).sort()) {
    if (!['review-draft.json', 'summary-draft.md', 'ledger-draft.md'].includes(name)) out[name] = readFileSync(join(dir, name), 'utf8');
  }
  return out;
}

function has(lines, line) {
  assert.ok(lines.includes(line), `missing "${line}" in: ${lines.join(' | ')}`);
}

function lacks(lines, line) {
  assert.ok(!lines.includes(line), `unexpected "${line}" in: ${lines.join(' | ')}`);
}

// The `- ` lines that follow the `Developer changes` header.
function developerChanges(lines) {
  const at = lines.indexOf('Developer changes');
  assert.ok(at >= 0, `no Developer changes section in: ${lines.join(' | ')}`);
  const out = [];
  for (let i = at + 1; i < lines.length && lines[i].startsWith('- '); i++) out.push(lines[i]);
  return out;
}

// The change shows in the stdout section and, without `- `, in the draft.
function changed(result, text) {
  has(developerChanges(result.lines), `- ${text}`);
  has(result.draft.changes, text);
}

const causeOf = (draft, id) => draft.record.causes.find((c) => c.id === id);
const observationOf = (draft, id) => draft.record.observations.find((o) => o.id === id);
const idOf = (draft, label) => draft.observations.find((o) => o.label === label)?.id;
const causeIds = (draft) => draft.record.causes.map((c) => c.id);

test('[R77-12] a dismiss on the Cause of a Recheck Observation dismisses that Cause', (t) => {
  const f = rechecked(t);
  const first = f.review();
  has(first.lines, 'W2 - Medium');
  has(first.lines, '- C10 watching -> confirmed (2 Observations)');

  f.change({ observations: { W2: { causes: [{ match: 'C10', dismiss: { reason: 'model habit', name: 'm1' } }] } } });
  const res = f.review();

  has(res.lines, '- C10 watching -> dismissed (model habit: m1)');
  lacks(res.lines, '- C10 watching -> confirmed (2 Observations)');
  changed(res, 'W2 Cause 1 dismissed (model habit: m1)');
  assert.equal(idOf(res.draft, 'W2'), 'O03');
  assert.deepEqual(causeIds(res.draft), ['C10', 'C11']);
  const cause = causeOf(res.draft, 'C10');
  assert.equal(cause.state, 'dismissed');
  assert.deepEqual(cause.dismissed, { reason: 'model habit', name: 'm1' });
  assert.deepEqual(cause.observations, ['O01', 'O03']);
  assert.deepEqual(observationOf(res.draft, 'O03').causes, ['C10']);
});

test('[R77-13] the Cause of a Recheck Observation replaced by a new one puts the Observation on the new Cause', (t) => {
  const f = rechecked(t);
  const first = f.review();
  assert.deepEqual(observationOf(first.draft, idOf(first.draft, 'W2')).causes, ['C10']);

  f.change({ observations: { W2: { causes: [{ match: 'new', ...ASKING, outcome: 'part change' }] } } });
  const res = f.review();

  changed(res, 'W2 Cause 1 C10 -> new');
  has(res.lines, `- Cause 1: new incubate Step 5: ${ASKING.sentence}`);
  has(res.lines, '- W2.1 new -> watching');
  assert.equal(idOf(res.draft, 'W2'), 'O03');
  assert.deepEqual(causeIds(res.draft), ['C10', 'C11', 'C12']);
  const fresh = causeOf(res.draft, 'C12');
  assert.equal(fresh.state, 'watching');
  assert.equal(fresh.part, 'incubate');
  assert.equal(fresh.step, 'Step 5');
  assert.equal(fresh.description, ASKING.sentence);
  assert.equal(fresh.outcome, 'part change');
  assert.equal(fresh.impact, 'Medium');
  assert.deepEqual(fresh.observations, ['O03']);
  assert.equal(res.draft.record.nextCause, 13);
  const observation = observationOf(res.draft, 'O03');
  assert.deepEqual(observation.causes, ['C12']);
  assert.equal(observation.kind, null);
  assert.equal(observation.missLabel, null);
  assert.equal(observation.efficiency, null);
  assert.equal(observation.side, null);
  assert.equal(observation.handoff, null);
  assert.equal(causeOf(res.draft, 'C10').state, 'watching');
  assert.deepEqual(causeOf(res.draft, 'C10').observations, ['O01']);
});

test('[R77-14] a blind Observation and a Recheck Observation changed to one new key share one new Cause', (t) => {
  const f = rechecked(t);
  f.review();

  f.change({
    observations: {
      W1: { causes: [{ match: 'new:a', ...ASKING, outcome: 'part change' }] },
      W2: { causes: [{ match: 'new:a', ...STOPPING, outcome: 'part change' }] },
    },
  });
  const res = f.review();

  changed(res, 'W2 Cause 1 C10 -> new');
  assert.deepEqual(causeIds(res.draft), ['C10', 'C11']);
  assert.equal(res.draft.record.nextCause, 12);
  const fresh = causeOf(res.draft, 'C11');
  assert.equal(fresh.state, 'watching');
  assert.equal(fresh.part, 'incubate');
  assert.equal(fresh.step, 'Step 5');
  assert.equal(fresh.description, ASKING.sentence);
  // One review counts one Observation per Cause: the High W1.
  assert.deepEqual(fresh.observations, ['O02']);
  assert.equal(idOf(res.draft, 'W1'), 'O02');
  assert.equal(idOf(res.draft, 'W2'), 'O03');
  assert.deepEqual(observationOf(res.draft, 'O02').causes, ['C11']);
  assert.deepEqual(observationOf(res.draft, 'O03').causes, ['C11']);
  has(res.lines, '- W1.1 new -> watching');
  assert.deepEqual(
    [...new Set(res.lines.filter((l) => /^- W\d+\.\d+ new -> /.test(l)))],
    ['- W1.1 new -> watching'],
  );
  assert.deepEqual(causeOf(res.draft, 'C10').observations, ['O01']);
});

test('[R55-54] a kind Observation changed to a translation miss with its Handoff takes side using', (t) => {
  const f = makeReview(t, {
    skill: 'behavior-spec',
    handoffs: [HANDOFF],
    record: emptyRecord(),
    wrong: [entry({ behavior: 'The skill dropped a limit.', causes: [{ ...LAYOUT, part: 'behavior-spec' }] })],
    causes: { 'W1.1': NEW_MATCH },
  });
  const first = f.review();
  assert.equal(observationOf(first.draft, 'O01').kind, 'token cost');
  assert.equal(observationOf(first.draft, 'O01').handoff, null);

  const using = proposal('Step 5', 'The step does not say to carry each limit.', 'behavior-spec');
  f.change({
    observations: {
      W1: { missLabel: 'translation miss', handoff: ARTIFACT, causes: [{ match: 'new', ...using, outcome: 'part change' }] },
    },
  });
  const res = f.review();

  has(res.lines, '- Miss Label: translation miss');
  has(res.lines, '- Side: using');
  lacks(res.lines, '- Kind: token cost');
  const observation = observationOf(res.draft, idOf(res.draft, 'W1'));
  assert.equal(observation.side, 'using');
  assert.deepEqual(observation.handoff, { writingSkill: 'brain-storm', usingSkill: 'behavior-spec', artifact: ARTIFACT });
  assert.equal(observation.missLabel, 'translation miss');
  assert.equal(observation.kind, null);
  assert.equal(observation.efficiency, null);
  assert.equal(observation.askingSkill, 'brain-storm');
  assert.deepEqual(causeIds(res.draft), ['C01']);
  assert.equal(causeOf(res.draft, 'C01').part, 'behavior-spec');
  assert.equal(causeOf(res.draft, 'C01').description, using.sentence);
  assert.deepEqual(causeOf(res.draft, 'C01').observations, [observation.id]);
});

// A reviewed behavior-spec Conversation whose one Observation is a requirements miss in `5: inputs`.
function requirementsMiss(t) {
  const f = makeReview(t, {
    skill: 'behavior-spec',
    handoffs: [HANDOFF],
    areas: AREAS_TEXT,
    record: emptyRecord(),
    wrong: [
      entry({
        behavior: 'The Session never asked about the inputs.',
        causes: [],
        area: [AREA],
        extra: { missLabel: 'requirements miss', handoff: ARTIFACT },
      }),
    ],
    causes: {},
  });
  const first = f.review();
  assert.deepEqual(observationOf(first.draft, 'O01').area, [AREA]);
  return f;
}

test('[R83-19] a requirements miss changed to an empty Area list fails and leaves no draft', (t) => {
  const f = requirementsMiss(t);

  f.change({ observations: { W1: { area: [] } } });
  f.rejects('skill-review: review-invalid: changes W1: a requirements miss needs an Area');
});

test('[R83-20] a requirements miss changed to an Area that is not a list fails and leaves no draft', (t) => {
  const f = requirementsMiss(t);

  f.change({ observations: { W1: { area: AREA } } });
  f.rejects('skill-review: review-invalid: changes W1: a requirements miss needs an Area');
});
