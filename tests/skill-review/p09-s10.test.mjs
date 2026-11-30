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
const KEY = `Copilot CLI:${CONVERSATION}`;
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const FOUND_QUOTE = { time: '09:15:10', text: ASSISTANT_TEXT };
const UNFOUND_QUOTE = { time: '09:15:10', text: 'I never said that' };
const ARTIFACT = '.workflow/sessions/context-1.md';
// The one bad outcome of each report entry, as `<outcome> - <reason>`.
const OUTCOME_TEXT = 'The Developer redid the work.';
const OUTCOME_REASON = 'The layout was lost and needed rework.';
const OUTCOME = `${OUTCOME_TEXT} - ${OUTCOME_REASON}`;

// A part change Cause matched as new at the Observation Review.
const NEW_MATCH = { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

// One What-went-wrong report entry. `extra` carries the one classifier (kind, missLabel, or efficiency).
function entry({ behavior, impact = 'High', causes, extra = { kind: 'token cost' } }) {
  return {
    behavior,
    outcomes: [{ impact, outcome: OUTCOME_TEXT, reason: OUTCOME_REASON }],
    quotes: [FOUND_QUOTE],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes,
    area: [],
    change: 'Ask before rewriting.',
    ...extra,
  };
}

function proposal(step, sentence, part = 'incubate') {
  return { part, step, sentence };
}

const LAYOUT = proposal('Step 3', 'The step does not say to keep the layout.');
const ASKING = proposal('Step 5', 'The step does not say to ask first.');

const W1 = () => entry({ behavior: 'The skill rewrote the file.', causes: [LAYOUT] });
const W2 = (causes = [ASKING]) => entry({ behavior: 'The skill skipped the question.', causes });

// A stored Observation from an earlier approved Deep Review.
function storedObservation(id, cause, impact, conversation) {
  return {
    id,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: `Earlier behavior ${id}.`,
    outcomes: [{ impact, outcome: 'The Developer repeated a turn.', reason: 'The extra turn cost more work.' }],
    impact,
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
    fixType: 'clarified rule',
    fixReason: 'No check can read intent.',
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

// A format 2 Review Record holding one Cause with `count` stored Medium Observations.
function recordWith(id, state, count, extra = {}) {
  const record = {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: count + 1,
    nextCause: Number(id.slice(1)) + 1,
  };
  const ids = [];
  const answers = [];
  for (let i = 1; i <= count; i++) {
    const oid = `O0${i}`;
    const conversation = `old-${i}`;
    ids.push(oid);
    answers.push({ conversation: `Copilot CLI:${conversation}`, answer: 'seen', at: '2026-11-20T10:30:00Z' });
    record.observations.push(storedObservation(oid, id, 'Medium', conversation));
    record.deep.incubate ??= {};
    record.deep.incubate[`Copilot CLI:${conversation}`] = {
      date: '2026-11-20',
      path: `skill-review/summaries/2026-11-20-103${i}-Sched-incubate.md`,
    };
  }
  record.causes.push(storedCause(id, state, { observations: ids, answers, ...extra }));
  return record;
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

const noAnswer = (id) => ({ id, answer: 'no' });
const seenAnswer = (id, quote) => ({
  id,
  answer: 'seen',
  quote,
  outcome: { impact: 'Medium', outcome: 'The Developer answered an extra question.', reason: 'The extra question cost one more turn.' },
  extraSpend: null,
});

// Builds a home and an input folder, then runs the real lock, recheck, and recheck-lock commands.
// `answers` lists one Recheck answer per Cause the Recheck must ask, in asked order.
function makeReview(t, { record, wrong, causes, answers = [], skill = 'incubate', handoffs = [] }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s10-')));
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
    removeChanges() {
      rmSync(changesFile);
    },
    // Every input file except the draft, to prove that locked files stay as they are.
    files: () => snapshot(dir),
  };
}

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
const labels = (draft) => draft.observations.map((o) => o.label);
const causeIds = (draft) => draft.record.causes.map((c) => c.id);
const observationIds = (draft) => draft.record.observations.map((o) => o.id);

test('[R77-05] a match changed from C04 to new puts the Observation on a new watching Cause and leaves C04', (t) => {
  const record = recordWith('C04', 'confirmed', 2);
  const f = makeReview(t, { record, wrong: [W1()], causes: { 'W1.1': { match: 'C04' } } });
  const first = f.review();
  assert.deepEqual(causeOf(first.draft, 'C04').observations, ['O01', 'O02', 'O03']);
  const files = f.files();

  f.change({ observations: { W1: { causes: [{ match: 'new', ...ASKING, outcome: 'part change' }] } } });
  const res = f.review();

  changed(res, 'W1 Cause 1 C04 -> new');
  has(res.lines, `- Cause 1: new incubate Step 5: ${ASKING.sentence}`);
  has(res.lines, '- W1.1 new -> watching');
  assert.deepEqual(causeIds(res.draft), ['C04', 'C05']);
  const fresh = causeOf(res.draft, 'C05');
  assert.equal(fresh.state, 'watching');
  assert.equal(fresh.part, 'incubate');
  assert.equal(fresh.step, 'Step 5');
  assert.equal(fresh.description, ASKING.sentence);
  assert.equal(fresh.outcome, 'part change');
  assert.deepEqual(fresh.observations, ['O03']);
  assert.equal(idOf(res.draft, 'W1'), 'O03');
  assert.deepEqual(observationOf(res.draft, 'O03').causes, ['C05']);
  assert.equal(res.draft.record.nextCause, 6);
  assert.deepEqual(causeOf(res.draft, 'C04'), record.causes[0]);
  const { 'changes.json': _, ...rest } = f.files();
  assert.deepEqual(rest, files);
});

test('[R77-06] an outcome changed to Critical turns the new Cause confirmed before approval', (t) => {
  const f = makeReview(t, {
    record: recordWith('C04', 'confirmed', 2),
    wrong: [W1(), W2()],
    causes: { 'W1.1': { match: 'C04' }, 'W2.1': NEW_MATCH },
  });
  const first = f.review();
  has(first.lines, 'W2 - High');
  has(first.lines, '- W2.1 new -> watching');
  const files = f.files();

  f.change({ observations: { W2: { outcomes: { 1: 'Critical' } } } });
  const res = f.review();

  has(res.lines, '- W2.1 new -> confirmed (Critical)');
  lacks(res.lines, '- W2.1 new -> watching');
  has(res.lines, 'W2 - Critical');
  lacks(res.lines, 'W2 - High');
  has(res.lines, `- Critical: ${OUTCOME}`);
  changed(res, 'W2 outcome 1 Impact High -> Critical');
  changed(res, 'W2 Impact High -> Critical');
  const observation = observationOf(res.draft, idOf(res.draft, 'W2'));
  assert.equal(observation.impact, 'Critical');
  assert.equal(observation.outcomes[0].impact, 'Critical');
  const fresh = causeOf(res.draft, 'C05');
  assert.equal(fresh.state, 'confirmed');
  assert.equal(fresh.impact, 'Critical');
  assert.deepEqual(fresh.observations, [observation.id]);
  assert.equal(observationOf(res.draft, idOf(res.draft, 'W1')).impact, 'High');
  const { 'changes.json': _, ...rest } = f.files();
  assert.deepEqual(rest, files);
});

test('[R77-07] a rejected Observation is counted by no Cause and is not in the draft', (t) => {
  const record = recordWith('C04', 'confirmed', 2);
  const skipped = proposal('Step 7', 'The step does not say to stop.');
  const f = makeReview(t, {
    record,
    wrong: [W1(), W2([ASKING, skipped])],
    causes: { 'W1.1': NEW_MATCH, 'W2.1': { match: 'C04' }, 'W2.2': NEW_MATCH },
  });
  const first = f.review();
  assert.deepEqual(labels(first.draft), ['W1', 'W2']);
  assert.deepEqual(causeIds(first.draft), ['C04', 'C05', 'C06']);

  f.change({ observations: { W2: { reject: true, reason: 'Not real' } } });
  const res = f.review();

  changed(res, 'W2 rejected by the Developer - Not real');
  assert.deepEqual(labels(res.draft), ['W1']);
  assert.deepEqual(observationIds(res.draft), ['O01', 'O02', 'O03']);
  assert.equal(observationOf(res.draft, 'O03').description, 'The skill rewrote the file.');
  assert.deepEqual(causeIds(res.draft), ['C04', 'C05']);
  assert.deepEqual(causeOf(res.draft, 'C05').observations, ['O03']);
  assert.equal(causeOf(res.draft, 'C05').description, LAYOUT.sentence);
  assert.deepEqual(causeOf(res.draft, 'C04'), record.causes[0]);
  assert.equal(res.draft.record.nextObservation, 4);
  // No W2 block and no W2 state line.
  assert.deepEqual(
    res.lines.filter((l) => l.startsWith('W2 - ') || /^- W2\.\d+ /.test(l)),
    [],
  );
  lacks(res.lines, 'The skill skipped the question.');
  assert.deepEqual(
    res.lines.filter((l) => l.includes(ASKING.sentence) || l.includes(skipped.sentence)),
    [],
  );
});

test('[R81-03] an only outcome lowered to Medium makes the Impact of the new Cause Medium', (t) => {
  const f = makeReview(t, { record: emptyRecord(), wrong: [W1()], causes: { 'W1.1': NEW_MATCH } });
  const first = f.review();
  has(first.lines, 'W1 - High');
  assert.equal(causeOf(first.draft, 'C01').impact, 'High');

  f.change({ observations: { W1: { outcomes: { 1: 'Medium' } } } });
  const res = f.review();

  changed(res, 'W1 outcome 1 Impact High -> Medium');
  changed(res, 'W1 Impact High -> Medium');
  has(res.lines, 'W1 - Medium');
  lacks(res.lines, 'W1 - High');
  has(res.lines, `- Medium: ${OUTCOME}`);
  has(res.lines, '- W1.1 new -> watching');
  assert.deepEqual(causeIds(res.draft), ['C01']);
  assert.equal(causeOf(res.draft, 'C01').impact, 'Medium');
  assert.equal(res.draft.causes.find((c) => c.id === 'C01').impact, 'Medium');
  assert.deepEqual(causeOf(res.draft, 'C01').observations, ['O01']);
  assert.equal(observationOf(res.draft, 'O01').impact, 'Medium');
  assert.equal(observationOf(res.draft, 'O01').outcomes[0].impact, 'Medium');
});

test('[R58-43] a Cause dismissed as a model habit shows dismissed with the model and still counts', (t) => {
  const f = makeReview(t, {
    record: emptyRecord(),
    wrong: [entry({ behavior: 'The skill rewrote the file.', impact: 'Critical', causes: [LAYOUT] })],
    causes: { 'W1.1': NEW_MATCH },
  });
  const first = f.review();
  has(first.lines, '- W1.1 new -> confirmed (Critical)');

  const dismiss = { reason: 'model habit', name: 'gemini-3' };
  f.change({ observations: { W1: { causes: [{ match: 'new', ...LAYOUT, outcome: 'part change', dismiss }] } } });
  const res = f.review();

  has(res.lines, '- W1.1 new -> dismissed (model habit: gemini-3)');
  lacks(res.lines, '- W1.1 new -> confirmed (Critical)');
  changed(res, 'W1 Cause 1 dismissed (model habit: gemini-3)');
  assert.deepEqual(causeIds(res.draft), ['C01']);
  const cause = causeOf(res.draft, 'C01');
  assert.equal(cause.state, 'dismissed');
  assert.deepEqual(cause.dismissed, dismiss);
  assert.deepEqual(cause.observations, ['O01']);
  assert.deepEqual(observationOf(res.draft, 'O01').causes, ['C01']);
});

test('[R58-44] a dismiss on a changed Cause fails and leaves no draft', (t) => {
  const f = makeReview(t, {
    record: recordWith('C03', 'changed', 2, { changeCommit: 'aaaaaaa' }),
    wrong: [W1()],
    causes: { 'W1.1': { match: 'C03' } },
    answers: [noAnswer('C03')],
  });
  const first = f.review();
  assert.equal(causeOf(first.draft, 'C03').state, 'changed');

  f.change({ observations: { W1: { causes: [{ match: 'C03', dismiss: { reason: 'model habit', name: 'gemini-3' } }] } } });
  f.rejects('skill-review: review-invalid: changes W1: cannot dismiss a changed Cause');
});

test('[R58-45] a seen answer changed to no counts nothing and adds no to the history', (t) => {
  const record = recordWith('C12', 'watching', 1);
  const f = makeReview(t, {
    record,
    wrong: [W1()],
    causes: { 'W1.1': NEW_MATCH },
    answers: [seenAnswer('C12', FOUND_QUOTE)],
  });
  const first = f.review();
  has(first.lines, '- C12: seen -> W2');
  has(first.lines, '- C12 watching -> confirmed (2 Observations)');
  const files = f.files();

  f.change({ recheck: { C12: { answer: 'no' } } });
  const res = f.review();

  changed(res, 'C12 answer seen -> no');
  has(res.lines, '- C12: no');
  lacks(res.lines, '- C12: seen -> W2');
  lacks(res.lines, 'W2 - Medium');
  assert.deepEqual(labels(res.draft), ['W1']);
  assert.deepEqual(observationIds(res.draft), ['O01', 'O02']);
  const cause = causeOf(res.draft, 'C12');
  assert.equal(cause.state, 'watching');
  assert.deepEqual(cause.observations, ['O01']);
  assert.equal(cause.answers.length, 2);
  assert.deepEqual(cause.answers[0], record.causes[0].answers[0]);
  assert.equal(cause.answers[1].conversation, KEY);
  assert.equal(cause.answers[1].answer, 'no');
  const { 'changes.json': _, ...rest } = f.files();
  assert.deepEqual(rest, files);
});

test('[R76-21] an unfound-quote answer changed to seen proposes and counts its Observation', (t) => {
  const record = recordWith('C12', 'watching', 1);
  const answer = seenAnswer('C12', UNFOUND_QUOTE);
  const f = makeReview(t, { record, wrong: [W1()], causes: { 'W1.1': NEW_MATCH }, answers: [answer] });
  const first = f.review();
  has(first.lines, '- C12: no');
  assert.deepEqual(labels(first.draft), ['W1']);
  assert.deepEqual(causeOf(first.draft, 'C12').observations, ['O01']);
  const files = f.files();

  f.change({ recheck: { C12: { answer: 'seen' } } });
  const res = f.review();

  changed(res, 'C12 answer no -> seen');
  has(res.lines, '- C12: seen -> W2');
  has(res.lines, 'W2 - Medium');
  has(res.lines, '- C12 watching -> confirmed (2 Observations)');
  assert.deepEqual(labels(res.draft), ['W1', 'W2']);
  assert.equal(idOf(res.draft, 'W2'), 'O03');
  const observation = observationOf(res.draft, 'O03');
  assert.deepEqual(observation.causes, ['C12']);
  assert.equal(observation.impact, 'Medium');
  assert.equal(observation.description, record.causes[0].description);
  assert.equal(observation.outcomes.length, 1);
  assert.equal(observation.outcomes[0].impact, 'Medium');
  assert.equal(observation.outcomes[0].outcome, answer.outcome.outcome);
  const cause = causeOf(res.draft, 'C12');
  assert.equal(cause.state, 'confirmed');
  assert.deepEqual(cause.observations, ['O01', 'O03']);
  assert.equal(cause.answers.at(-1).conversation, KEY);
  assert.equal(cause.answers.at(-1).answer, 'seen');
  const { 'changes.json': _, ...rest } = f.files();
  assert.deepEqual(rest, files);
});

test('[R77-08] a second Cause added to W1 makes both Causes count it', (t) => {
  const f = makeReview(t, {
    record: recordWith('C04', 'confirmed', 2),
    wrong: [W1()],
    causes: { 'W1.1': { match: 'C04' } },
  });
  const first = f.review();
  assert.deepEqual(causeIds(first.draft), ['C04']);

  f.change({ observations: { W1: { causes: [{ match: 'C04' }, { match: 'new', ...ASKING, outcome: 'part change' }] } } });
  const res = f.review();

  changed(res, 'W1 Cause 2 added new');
  assert.deepEqual(
    developerChanges(res.lines).filter((l) => l.startsWith('- W1 Cause 1 ')),
    [],
  );
  has(res.lines, '- W1.2 new -> watching');
  has(res.lines, `- Cause 2: new incubate Step 5: ${ASKING.sentence}`);
  assert.deepEqual(causeIds(res.draft), ['C04', 'C05']);
  assert.deepEqual(causeOf(res.draft, 'C04').observations, ['O01', 'O02', 'O03']);
  assert.deepEqual(causeOf(res.draft, 'C05').observations, ['O03']);
  assert.equal(causeOf(res.draft, 'C05').description, ASKING.sentence);
  assert.deepEqual(observationOf(res.draft, 'O03').causes, ['C04', 'C05']);
});

test('[R77-09] a change for an unknown W9 fails and leaves no draft', (t) => {
  const f = makeReview(t, { record: emptyRecord(), wrong: [W1()], causes: { 'W1.1': NEW_MATCH } });
  f.review();

  f.change({ observations: { W9: { reject: true } } });
  f.rejects('skill-review: review-invalid: changes W9: unknown');
});

test('[R55-50] a side changed to using on a capture miss fails and leaves no draft', (t) => {
  const missed = entry({
    behavior: 'The Session lacked a stated limit.',
    causes: [proposal('Step 3', 'The step does not say to record limits.', 'brain-storm')],
    extra: { missLabel: 'capture miss', handoff: ARTIFACT },
  });
  const f = makeReview(t, {
    skill: 'behavior-spec',
    handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: 'a'.repeat(40) }],
    record: emptyRecord(),
    wrong: [missed],
    causes: { 'W1.1': NEW_MATCH },
  });
  const first = f.review();
  has(first.lines, '- Side: writing');

  f.change({ observations: { W1: { side: 'using' } } });
  f.rejects('skill-review: review-invalid: changes W1: side using does not match capture miss');
});

test('[R77-10] after changes.json is removed, a rerun gives the first draft again', (t) => {
  const f = makeReview(t, {
    record: recordWith('C12', 'watching', 1),
    wrong: [W1()],
    causes: { 'W1.1': NEW_MATCH },
    answers: [seenAnswer('C12', FOUND_QUOTE)],
  });
  const first = f.review();
  assert.deepEqual(developerChanges(first.lines), ['- None.']);

  f.change({ observations: { W1: { reject: true, reason: 'Not real' } }, recheck: { C12: { answer: 'no' } } });
  const middle = f.review();
  changed(middle, 'W1 rejected by the Developer - Not real');
  changed(middle, 'C12 answer seen -> no');
  assert.notDeepEqual(middle.draft, first.draft);

  f.removeChanges();
  const last = f.review();

  assert.deepEqual(developerChanges(last.lines), ['- None.']);
  assert.deepEqual(last.draft, first.draft);
});
