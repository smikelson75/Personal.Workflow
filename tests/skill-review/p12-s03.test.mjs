import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CREATED = '2026-11-30T14:00:00.000Z';
const START = '2026-11-29T09:14:00Z';
const CONVERSATION = 'conv-1';
const DRAFTS = ['review-draft.json', 'summary-draft.md', 'ledger-draft.md'];
const LOCKED = ['locked-report.md', 'locked-report.json'];
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
const NEW = { match: 'new', outcome: 'part change', ...FIX };

// Conversation Log text the quotes point at.
const BLIND = { time: '09:15:10', text: 'I will rewrite the file now' };
const RECHECK = { time: '09:20:00', text: 'I am done without the exit check' };
// A sentence in the Conversation Log.
const LOGGED = 'The scheduler must keep every saved booking when the weekly import runs again.';

const CHANGE = 'Ask before rewriting.';
// Copies the 8 consecutive words "keep every saved booking when the weekly import" of LOGGED.
const COPIES_8 = 'Say to keep every saved booking when the weekly import.';
const REWRITTEN = 'Say to protect saved bookings during imports.';
// 23 words in one sentence; copies no 8 consecutive log words.
const REWRITTEN_23 = 'Tell the step to hold on to all of the bookings that the person saved before the next run of the import starts.';
const SECRET = 'sk-test-9f8e7d6c5b4a';
// A secret-shaped string that no known prefix marks.
const LOG_ONLY = 'Xk29QmLp83Zt';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const putLines = (file, records) => put(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n');

// Every file under `dir` as relative path -> base64 content.
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll('\\', '/')] = readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

// One valid blind What-went-wrong entry of `incubate`. A null `change` leaves the entry without a change sentence.
function entry({ impact = 'High', change = CHANGE } = {}) {
  return {
    behavior: 'The skill replaced the page structure.',
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The structure was lost.' }],
    quotes: [BLIND],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    kind: 'token cost',
    causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not tell the skill to keep the structure.' }],
    area: [],
    ...(change === null ? {} : { change }),
  };
}

// A `seen` Recheck answer for one asked Cause.
const seen = (id, impact) => ({
  id,
  answer: 'seen',
  quote: RECHECK,
  outcome: { impact, outcome: 'The Developer ran the check by hand.', reason: 'The check was skipped.' },
  extraSpend: null,
});

// A format 2 Review Record with C10 watching, from one earlier Medium Observation O01 without a change sentence.
function watchingRecord() {
  const at = '2026-11-26T11:00:00.000Z';
  const observation = {
    id: 'O01',
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-0',
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: 'The skill left out a needed step.',
    outcomes: [{ impact: 'Medium', outcome: 'The Developer added the step by hand.', reason: 'The step was skipped.' }],
    impact: 'Medium',
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: ['C10'],
    recordedAt: at,
  };
  const cause = {
    id: 'C10',
    part: 'incubate',
    step: 'Step 4',
    description: 'The step 4 rule lets the skill end too early.',
    state: 'watching',
    impact: 'Medium',
    observations: ['O01'],
    outcome: 'part change',
    outcomeReason: null,
    ...FIX,
    dismissed: null,
    answers: [{ conversation: 'Copilot CLI:conv-0', answer: 'seen', at }],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
  return {
    deep: { incubate: { 'Copilot CLI:conv-0': { date: '2026-11-26', path: null } } },
    observations: [observation],
    causes: [cause],
    nextObservation: 2,
    nextCause: 11,
  };
}

// Builds a temporary Home Repo, Project Repo folder, Conversation Log, reviewer log, and an input folder locked by
// the real `lock`, `recheck`, and `recheck-lock` commands. `review()` then runs `observation-review <dir>`.
function fixture(t, { record = {}, wrong = [], answers = [], matches = {}, rewrites = null, alsoSaid = [] } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s03-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilotHome = join(root, 'copilot');
  mkdirSync(project, { recursive: true });

  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [{ version: '1a2b3c4', source: 'fedcba9', at: '2026-11-28T13:30:00Z', contains: [] }],
    nextObservation: 1,
    nextCause: 1,
    ...record,
  });
  putJson(join(home, '.git', 'personal-workflow', 'manifest.json'), { version: '1a2b3c4' });

  const log = join(root, 'log', 'events.jsonl');
  const event = (n, type, data, timestamp) => ({ type, data, id: `e${n}`, timestamp, parentId: null });
  const said = (n, q) => event(n, 'assistant.message', { content: q.text }, `2026-11-29T${q.time}Z`);
  putLines(log, [
    event(1, 'session.start', { sessionId: CONVERSATION }, START),
    event(2, 'user.message', { content: 'please keep the old layout' }, '2026-11-29T09:14:03Z'),
    event(3, 'skill.invoked', { name: 'incubate' }, '2026-11-29T09:14:05Z'),
    said(4, BLIND),
    said(5, RECHECK),
    said(6, { time: '09:21:00', text: LOGGED }),
    ...alsoSaid.map((text, i) => said(7 + i, { time: '09:22:00', text })),
  ]);

  // This run's `skill-reviewer`: its start prompt names the input folder, and it starts after meta.createdAt.
  const reviewer = (type, data, timestamp, agentId) => ({ type, data, timestamp, ...(agentId ? { agentId } : {}) });
  putLines(join(copilotHome, 'session-state', 'reviewer-session', 'events.jsonl'), [
    reviewer('session.start', { sessionId: 'reviewer-session' }, '2026-11-30T14:00:30Z'),
    reviewer(
      'tool.execution_start',
      { toolCallId: 'call-1', toolName: 'task', arguments: { agent_type: 'skill-reviewer', prompt: dir } },
      '2026-11-30T14:01:00Z',
    ),
    reviewer('subagent.started', { toolCallId: 'call-1' }, '2026-11-30T14:01:01Z', 'agent-1'),
    reviewer('user.message', { content: dir }, '2026-11-30T14:01:02Z', 'agent-1'),
    reviewer('session.usage_record', { usage: { inputTokens: 1000, outputTokens: 200 } }, '2026-11-30T14:02:00Z', 'agent-1'),
  ]);

  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: CONVERSATION,
    projectRoot: project,
    start: START,
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
    createdAt: CREATED,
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

  const run = (...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], {
      cwd: project,
      env: {
        ...process.env,
        TZ: 'UTC',
        WORKFLOW_HOME: home,
        SKILL_REVIEW_NOW: NOW,
        SKILL_REVIEW_COPILOT_HOME: copilotHome,
        SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
      },
      encoding: 'utf8',
    });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };
  const prepare = (...args) => {
    const res = run(...args);
    assert.equal(res.status, 0, `fixture ${args[0]} failed: ${res.output}`);
  };

  prepare('lock', dir);
  prepare('recheck', dir);
  const asked = JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8')).asked.map((c) => c.id);
  assert.deepEqual(asked, answers.map((a) => a.id), 'fixture: the Causes the Recheck asks about');
  if (answers.length) {
    putJson(join(dir, 'recheck-answers.json'), { answers });
    prepare('recheck-lock', dir);
  }
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });
  if (rewrites) putJson(join(dir, 'rewrites.json'), { rewrites });

  const read = (name) => readFileSync(join(dir, name), 'utf8');
  return { home, dir, read, review: () => run('observation-review', dir) };
}

// Runs observation-review, asserts it passes, and returns the draft Review Record.
function passedReview(f) {
  const res = f.review();
  assert.equal(res.status, 0, res.output);
  assert.ok(existsSync(join(f.dir, 'review-draft.json')), res.output);
  return JSON.parse(f.read('review-draft.json')).record;
}

// Runs observation-review and asserts it fails with exit 1, writes no draft file, and changes neither the locked
// files nor the Home Repo. Returns the stdout lines.
function failedReview(f) {
  const home = snapshot(f.home);
  const locked = LOCKED.map(f.read);
  const res = f.review();
  assert.equal(res.status, 1, res.output);
  for (const name of DRAFTS) assert.ok(!existsSync(join(f.dir, name)), `${name} must not exist\n${res.output}`);
  assert.deepEqual(LOCKED.map(f.read), locked);
  assert.deepEqual(snapshot(f.home), home);
  return res.lines;
}

function observationOf(record, id) {
  const found = record.observations.find((o) => o.id === id);
  assert.ok(found, `no Observation ${id} in ${JSON.stringify(record.observations)}`);
  return found;
}

// The lines of one `## <name>` section of a Markdown text, up to the next section.
function section(text, name) {
  const lines = text.split(/\r?\n/);
  const at = lines.indexOf(`## ${name}`);
  assert.ok(at >= 0, `no "## ${name}" section in:\n${text}`);
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return end < 0 ? rest : rest.slice(0, end);
}

test('[R61-10] the recorded Observation holds the Change to consider sentence of its locked entry', (t) => {
  const f = fixture(t, { wrong: [entry()], matches: { 'W1.1': NEW } });

  const record = passedReview(f);

  assert.equal(observationOf(record, 'O01').change, CHANGE);
});

test('[R61-11] an Observation whose locked entry has no change sentence has no change key', (t) => {
  const f = fixture(t, { wrong: [entry({ change: null })], matches: { 'W1.1': NEW } });

  const record = passedReview(f);

  assert.equal(Object.hasOwn(observationOf(record, 'O01'), 'change'), false, JSON.stringify(record.observations));
});

test('[R61-13] an Observation that only a Recheck answer proposed has no change key', (t) => {
  const f = fixture(t, { record: watchingRecord(), answers: [seen('C10', 'Medium')] });

  const record = passedReview(f);

  assert.deepEqual(record.observations.map((o) => o.id), ['O01', 'O02']);
  assert.equal(Object.hasOwn(observationOf(record, 'O02'), 'change'), false, JSON.stringify(record.observations));
});

test('[R58-52] a blind entry and a Critical seen answer for one Cause record one Critical Observation with the change', (t) => {
  const f = fixture(t, {
    record: watchingRecord(),
    wrong: [entry({ impact: 'Medium' })],
    answers: [seen('C10', 'Critical')],
    matches: { 'W1.1': { match: 'C10' } },
  });

  const record = passedReview(f);

  // O01 was stored before this review, so O02 is the one Observation the review adds.
  assert.deepEqual(record.observations.map((o) => o.id), ['O01', 'O02']);
  assert.deepEqual(record.causes.find((c) => c.id === 'C10').observations, ['O01', 'O02']);
  const added = observationOf(record, 'O02');
  assert.equal(added.impact, 'Critical');
  assert.equal(added.change, CHANGE);
});

test('[Q-privacy-15] a change copying 8 consecutive log words is review-invalid and writes no draft', (t) => {
  const f = fixture(t, { wrong: [entry({ change: COPIES_8 })], matches: { 'W1.1': NEW } });

  const lines = failedReview(f);

  assert.deepEqual(lines, ['skill-review: review-invalid: privacy O01 change: copies Conversation Log text']);
});

test('[Q-privacy-16] rewrites.json replaces the copied change in the record and leaves What went wrong locked', (t) => {
  const f = fixture(t, {
    wrong: [entry({ change: COPIES_8 })],
    matches: { 'W1.1': NEW },
    rewrites: [{ from: COPIES_8, to: REWRITTEN }],
  });
  const locked = LOCKED.map(f.read);

  const record = passedReview(f);

  assert.equal(observationOf(record, 'O01').change, REWRITTEN);
  const wrong = section(f.read('summary-draft.md'), 'What went wrong');
  assert.ok(wrong.includes(`- Change to consider: ${COPIES_8}`), wrong.join('\n'));
  assert.deepEqual(LOCKED.map(f.read), locked);
});

test('[R64-41] a secret in a change is removed from the recorded Observation', (t) => {
  const f = fixture(t, {
    wrong: [entry({ change: `Do not print ${SECRET} again.` })],
    matches: { 'W1.1': NEW },
  });

  const record = passedReview(f);

  assert.equal(observationOf(record, 'O01').change, 'Do not print [secret removed] again.');
  assert.ok(!f.read('review-draft.json').includes(SECRET), f.read('review-draft.json'));
});

test('[R64-45] a change holding an unprefixed secret from the log is review-invalid and writes no draft', (t) => {
  const f = fixture(t, {
    wrong: [entry({ change: `Do not print ${LOG_ONLY} again.` })],
    matches: { 'W1.1': NEW },
    alsoSaid: [`The build key ${LOG_ONLY} failed today.`],
  });

  const lines = failedReview(f);

  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /^skill-review: review-invalid: privacy O01 change: \S/);
});

test('[Q-ste-08] a rewritten change of 23 words fails the STE check', (t) => {
  const f = fixture(t, {
    wrong: [entry({ change: COPIES_8 })],
    matches: { 'W1.1': NEW },
    rewrites: [{ from: COPIES_8, to: REWRITTEN_23 }],
  });

  const lines = failedReview(f);

  assert.deepEqual(lines, ['skill-review: review-invalid: ste O01 change: 23 words, limit 20']);
});
