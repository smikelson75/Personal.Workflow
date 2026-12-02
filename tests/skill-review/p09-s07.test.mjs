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
const BLIND_TEXT = 'I will rewrite the file now';
const RECHECK_TEXT = 'I am done without the exit check';
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const slashes = (s) => s.replace(/\\/g, '/');

// A stored Observation of an earlier Deep Review.
function stored(id, causeId, impact, conversation) {
  return {
    id,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: 'The skill ended before the exit check.',
    outcomes: [{ impact, outcome: 'The Developer asked for the check.', reason: 'The check was skipped.' }],
    impact,
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [causeId],
    recordedAt: '2026-11-26T11:00:00.000Z',
  };
}

const past = (n, answer) => ({ conversation: `Copilot CLI:old-${n}`, answer, at: `2026-11-2${5 + n}T11:00:00.000Z` });

// A watching incubate Cause with one stored Observation, O01.
function watching(id, { impact = 'Medium', answers = [past(1, 'seen')] } = {}) {
  return {
    id,
    part: 'incubate',
    step: 'Exit check',
    description: 'The step lets the skill end before the check runs.',
    state: 'watching',
    impact,
    observations: ['O01'],
    outcome: 'part change',
    outcomeReason: null,
    fixType: null,
    fixReason: null,
    dismissed: null,
    answers,
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
}

// O01 comes from the Conversation of the Cause's `seen` answer.
function recordWith(cause) {
  const deep = {};
  for (const a of cause.answers) deep[a.conversation] = { date: a.at.slice(0, 10), path: null };
  const source = cause.answers.find((a) => a.answer === 'seen').conversation;
  return {
    format: 2,
    deep: { incubate: deep },
    handoffs: [],
    observations: [stored('O01', cause.id, cause.impact, source.slice('Copilot CLI:'.length))],
    causes: [cause],
    installs: [],
    nextObservation: 2,
    nextCause: Number(cause.id.slice(1)) + 1,
  };
}

// One valid blind What-went-wrong entry, High.
function blindEntry() {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes: [{ time: '09:15:10', text: BLIND_TEXT }],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
    area: [],
    change: 'Ask before rewriting.',
    kind: 'token cost',
  };
}

// A `seen` or `partial` Recheck answer whose quote is in the Conversation Log.
function found(id, answer, impact) {
  return {
    id,
    answer,
    quote: { time: '09:20:00', text: RECHECK_TEXT },
    outcome: { impact, outcome: 'The Developer ran the check by hand.', reason: 'The skill skipped the check.' },
    extraSpend: null,
  };
}

const no = (id) => ({ id, answer: 'no' });

// A Home Repo holding `cause`, and an input folder locked by the real `lock` and `recheck` commands.
// With `answers`, the Recheck is also locked by the real `recheck-lock` command.
function fixture(t, { cause, wrong = [], answers = null, matches = {} }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s07-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const dir = join(root, 'input');
  const project = join(root, 'Sched');
  mkdirSync(project, { recursive: true });

  const recordFile = join(home, 'skill-review', 'review-record.json');
  putJson(recordFile, recordWith(cause));

  const log = join(root, 'log', 'events.jsonl');
  const events = [
    { type: 'session.start', data: { sessionId: CONVERSATION }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
    { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
    { type: 'assistant.message', data: { content: BLIND_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
    { type: 'assistant.message', data: { content: RECHECK_TEXT }, id: 'e4', timestamp: '2026-11-29T09:20:00Z', parentId: null },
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
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };
  const setup = (command) => {
    const res = run(command);
    assert.equal(res.status, 0, `fixture command ${command} failed: ${res.text}`);
    return res;
  };

  setup('lock');
  setup('recheck');
  const questions = JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8'));
  assert.deepEqual(questions.asked.map((c) => c.id), [cause.id], 'fixture: the Recheck asks about the one Cause');
  if (answers) {
    putJson(join(dir, 'recheck-answers.json'), { answers });
    setup('recheck-lock');
  }
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });

  return { dir, recordFile, run };
}

// Runs `observation-review`, requires success, and returns its stdout lines and the draft.
function review(f) {
  const res = f.run('observation-review');
  assert.equal(res.status, 0, `observation-review failed: ${res.text}`);
  assert.ok(
    res.lines.some((l) => l.startsWith('skill-review: Observation Review draft: ')),
    `no draft line: ${res.text}`,
  );
  const draft = JSON.parse(readFileSync(join(f.dir, 'review-draft.json'), 'utf8'));
  return { lines: res.lines, draft };
}

function has(lines, line) {
  assert.ok(lines.includes(line), `missing line "${line}" in:\n${lines.join('\n')}`);
}

const headings = (lines) => lines.filter((l) => /^W\d+ - /.test(l));

// The lines of one W block: from its heading to the next W heading or section heading.
function block(lines, label) {
  const from = lines.findIndex((l) => l.startsWith(`${label} - `));
  assert.ok(from >= 0, `no ${label} block in:\n${lines.join('\n')}`);
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => /^(W\d+ - .*|Recheck|Causes)$/.test(l));
  return [lines[from], ...(to < 0 ? rest : rest.slice(0, to))];
}

const causeOf = (draft, id) => draft.record.causes.find((c) => c.id === id);
const observationOf = (draft, id) => draft.record.observations.find((o) => o.id === id);
const answersOf = (draft, id) => causeOf(draft, id).answers.map((a) => a.answer);

test('[R58-35] a Cause shown by the blind report and the Recheck gains 1 Observation with the higher Impact', (t) => {
  const f = fixture(t, {
    cause: watching('C04'),
    wrong: [blindEntry()],
    answers: [found('C04', 'seen', 'Critical')],
    matches: { 'W1.1': { match: 'C04', ...FIX } },
  });
  const { lines, draft } = review(f);

  assert.deepEqual(headings(lines), ['W1 - Critical']);
  const w1 = block(lines, 'W1');
  has(w1, '- High: The Developer redid the work. - The layout was lost.');
  has(w1, '- Critical: The Developer ran the check by hand. - The skill skipped the check.');
  has(lines, '- C04: seen -> counted with W1');

  assert.deepEqual(causeOf(draft, 'C04').observations, ['O01', 'O02']);
  assert.equal(causeOf(draft, 'C04').impact, 'Critical');
  assert.equal(causeOf(draft, 'C04').state, 'confirmed');
  assert.deepEqual(draft.record.observations.map((o) => o.id), ['O01', 'O02']);
  assert.equal(draft.record.nextObservation, 3);
  assert.equal(observationOf(draft, 'O02').impact, 'Critical');
  assert.deepEqual(observationOf(draft, 'O02').outcomes.map((o) => o.impact), ['High', 'Critical']);
  assert.deepEqual(observationOf(draft, 'O02').causes, ['C04']);
  assert.deepEqual(answersOf(draft, 'C04'), ['seen', 'seen']);
  assert.equal(causeOf(draft, 'C04').answers.at(-1).conversation, KEY);
  assert.deepEqual(draft.recheck.map((r) => [r.id, r.effective, r.mergedInto]), [['C04', 'seen', 'W1']]);
});

test('[R76-18] a seen answer for a Cause with no blind Observation is proposed as W2', (t) => {
  const cause = watching('C10');
  const f = fixture(t, {
    cause,
    wrong: [blindEntry()],
    answers: [found('C10', 'seen', 'Medium')],
    matches: { 'W1.1': { match: 'new', outcome: 'part change', ...FIX }, C10: { ...FIX } },
  });
  const { lines, draft } = review(f);

  assert.deepEqual(headings(lines), ['W1 - High', 'W2 - Medium']);
  const w2 = block(lines, 'W2');
  has(w2, cause.description);
  has(w2, '- Medium: The Developer ran the check by hand. - The skill skipped the check.');
  assert.ok(w2.some((l) => l.startsWith('- Cause 1: C10 incubate Exit check: ')), `W2 not traced to C10:\n${w2.join('\n')}`);
  assert.ok(!w2.some((l) => l.startsWith('- Cause 2')), `W2 has a second Cause:\n${w2.join('\n')}`);
  has(lines, '- C10: seen -> W2');
  assert.ok(lines.indexOf('Recheck') >= 0 && lines.indexOf('Recheck') < lines.indexOf('- C10: seen -> W2'), lines.join('\n'));
  assert.ok(lines.indexOf('- C10: seen -> W2') < lines.indexOf('Causes'), lines.join('\n'));

  assert.deepEqual(causeOf(draft, 'C10').observations, ['O01', 'O03']);
  const o = observationOf(draft, 'O03');
  assert.equal(o.description, cause.description);
  assert.equal(o.impact, 'Medium');
  assert.deepEqual(o.causes, ['C10']);
  assert.deepEqual(
    [o.kind, o.missLabel, o.efficiency, o.side, o.handoff, o.askingSkill],
    [null, null, null, null, null, null],
  );
  assert.deepEqual(o.area, []);
  assert.equal(o.position, 4);
  assert.deepEqual(draft.observations.map((x) => [x.label, x.id]), [['W1', 'O02'], ['W2', 'O03']]);
  assert.deepEqual(draft.recheck.map((r) => [r.id, r.answer, r.effective, r.label]), [['C10', 'seen', 'seen', 'W2']]);
});

test('[R58-36] a partial answer proposes an Observation that counts toward its Cause like seen', (t) => {
  const f = fixture(t, {
    cause: watching('C10', { impact: 'Low' }),
    answers: [found('C10', 'partial', 'Medium')],
    matches: { C10: { ...FIX } },
  });
  const { lines, draft } = review(f);

  assert.deepEqual(headings(lines), ['W1 - Medium']);
  assert.ok(block(lines, 'W1').some((l) => l.startsWith('- Cause 1: C10 incubate Exit check: ')), lines.join('\n'));
  has(lines, '- C10: partial -> W1');
  has(lines, '- C10 watching -> confirmed (2 Observations)');

  assert.deepEqual(causeOf(draft, 'C10').observations, ['O01', 'O02']);
  assert.equal(causeOf(draft, 'C10').state, 'confirmed');
  assert.equal(causeOf(draft, 'C10').impact, 'Medium');
  assert.deepEqual(observationOf(draft, 'O02').causes, ['C10']);
  assert.deepEqual(answersOf(draft, 'C10'), ['seen', 'partial']);
  assert.equal(causeOf(draft, 'C10').answers.at(-1).conversation, KEY);
});

test('[R76-19] an answer with an unfound quote shows as no with its notice and gains its Cause nothing', (t) => {
  const cause = watching('C12');
  const answer = found('C12', 'seen', 'Critical');
  answer.quote = { time: '09:15:10', text: 'I never said that' };
  const f = fixture(t, { cause, answers: [answer] });
  const before = readFileSync(f.recordFile);
  const { lines, draft } = review(f);

  const notice = 'notice: quote-not-found: C12 09:15:10';
  has(lines, '- C12: no');
  assert.ok(!lines.some((l) => l.startsWith('notice:')), lines.join('\n'));
  assert.ok(draft.notices.includes(notice), JSON.stringify(draft.notices));
  assert.ok(lines.indexOf('Recheck') >= 0 && lines.indexOf('Recheck') < lines.indexOf('- C12: no'), lines.join('\n'));
  assert.ok(lines.indexOf('- C12: no') < lines.indexOf('Causes'), lines.join('\n'));
  assert.deepEqual(headings(lines), []);

  assert.deepEqual(causeOf(draft, 'C12').observations, ['O01']);
  assert.equal(causeOf(draft, 'C12').state, 'watching');
  assert.equal(causeOf(draft, 'C12').impact, 'Medium');
  assert.deepEqual(draft.record.observations.map((o) => o.id), ['O01']);
  assert.equal(draft.record.nextObservation, 2);
  assert.deepEqual(answersOf(draft, 'C12'), ['seen', 'no']);
  assert.deepEqual(draft.recheck.map((r) => [r.id, r.answer, r.effective]), [['C12', 'seen', 'no']]);
  assert.deepEqual(readFileSync(f.recordFile), before);
});

test('[R58-37] a third no answer in a row dismisses a watching Cause as not recurring', (t) => {
  const f = fixture(t, {
    cause: watching('C04', { answers: [past(1, 'seen'), past(2, 'no'), past(3, 'no')] }),
    answers: [no('C04')],
  });
  const { lines, draft } = review(f);

  has(lines, '- C04: no');
  has(lines, '- C04 watching -> dismissed (not recurring)');

  const c = causeOf(draft, 'C04');
  assert.equal(c.state, 'dismissed');
  assert.deepEqual(c.dismissed, { reason: 'not recurring', name: null });
  assert.deepEqual(c.observations, ['O01']);
  assert.deepEqual(answersOf(draft, 'C04'), ['seen', 'no', 'no', 'no']);
  assert.equal(c.answers.at(-1).conversation, KEY);
});

test('[R58-38] no, seen, no leaves a Cause watching', (t) => {
  const f = fixture(t, {
    cause: watching('C04', { answers: [past(1, 'no'), past(2, 'seen')] }),
    answers: [no('C04')],
  });
  const { lines, draft } = review(f);

  has(lines, '- C04: no');
  assert.deepEqual(lines.filter((l) => l.includes('dismissed')), []);

  const c = causeOf(draft, 'C04');
  assert.equal(c.state, 'watching');
  assert.equal(c.dismissed, null);
  assert.deepEqual(c.observations, ['O01']);
  assert.deepEqual(answersOf(draft, 'C04'), ['no', 'seen', 'no']);
});

test('[R58-39] a blind Observation for a Cause answered no records seen and prevents dismissal', (t) => {
  const f = fixture(t, {
    cause: watching('C04', { answers: [past(1, 'seen'), past(2, 'no'), past(3, 'no')] }),
    wrong: [blindEntry()],
    answers: [no('C04')],
    matches: { 'W1.1': { match: 'C04', ...FIX } },
  });
  const { lines, draft } = review(f);

  has(lines, '- C04: no');
  has(lines, '- C04 watching -> confirmed (2 Observations)');
  assert.deepEqual(lines.filter((l) => l.includes('dismissed')), []);
  assert.deepEqual(headings(lines), ['W1 - High']);

  const c = causeOf(draft, 'C04');
  assert.equal(c.state, 'confirmed');
  assert.equal(c.dismissed, null);
  assert.deepEqual(c.observations, ['O01', 'O02']);
  assert.deepEqual(answersOf(draft, 'C04'), ['seen', 'no', 'no', 'seen']);
  assert.equal(c.answers.at(-1).conversation, KEY);
});

test('[R76-20] asked Causes with no locked-recheck.json fail as input-missing', (t) => {
  const f = fixture(t, { cause: watching('C10') });
  const before = readFileSync(f.recordFile);
  const files = readdirSync(f.dir).sort();
  const res = f.run('observation-review');

  const expected = `skill-review failed: input-missing: ${slashes(join(f.dir, 'locked-recheck.json'))}`;
  assert.deepEqual(res.lines.map(slashes), [expected]);
  assert.equal(res.status, 1);
  assert.equal(existsSync(join(f.dir, 'review-draft.json')), false);
  assert.deepEqual(readdirSync(f.dir).sort(), files);
  assert.deepEqual(readFileSync(f.recordFile), before);
});
