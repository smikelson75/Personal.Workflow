import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CREATED = '2026-11-30T14:00:00.000Z';
const START = '2026-11-29T09:14:00Z';
const INSTALLED = '2026-11-28T13:30:00Z';
const COMMIT = 'aaaaaaa';
const CONVERSATION = 'conv-1';
const KEY = 'Copilot CLI:conv-1';
const ARTIFACT = '.workflow/sessions/context-1.md';
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };

// Conversation Log text the quotes point at.
const BLIND = { time: '09:15:10', text: 'I will rewrite the file now' };
const RECHECK = { time: '09:20:00', text: 'I am done without the exit check' };
const BLIND_SECRET = { time: '09:21:00', text: 'Set token=abcd1234efgh5678 first' };
const RECHECK_SECRET = { time: '09:22:00', text: 'Then key=zyxw9876vuts5432 again' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const putLines = (file, records) => put(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n');

const install = (contains = []) => ({ version: '1a2b3c4', source: 'fedcba9', at: INSTALLED, contains });

// A Cause of an earlier Deep Review of `incubate`, with its stored Observations, one per earlier Conversation.
function known(id, step, observationIds, overrides = {}) {
  const observations = observationIds.map((oid) => ({
    id: oid,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: `old-${oid}`,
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
    causes: [id],
    recordedAt: '2026-11-26T11:00:00.000Z',
  }));
  const cause = {
    id,
    part: 'incubate',
    step,
    description: `The ${step.toLowerCase()} rule lets the skill end too early.`,
    state: 'watching',
    impact: 'Medium',
    observations: observationIds,
    outcome: 'part change',
    outcomeReason: null,
    ...FIX,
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
    ...overrides,
  };
  return { cause, observations };
}

// A format 2 Review Record holding the given Causes, their Observations, and every `deep` mark they need.
function recordOf(entries, installs) {
  const causes = entries.map((e) => e.cause);
  const observations = entries.flatMap((e) => e.observations);
  const deep = {};
  const keys = [
    ...observations.map((o) => [o.skill, `${o.harness}:${o.conversation}`]),
    ...causes.flatMap((c) => c.chances.map((ch) => [c.part, ch.conversation])),
  ];
  for (const [skill, key] of keys) {
    deep[skill] ??= {};
    deep[skill][key] = { date: '2026-11-26', path: null };
  }
  const next = (list) => Math.max(0, ...list.map((x) => Number(x.id.slice(1)))) + 1;
  return {
    format: 2,
    deep,
    handoffs: [],
    observations,
    causes,
    installs,
    nextObservation: next(observations),
    nextCause: next(causes),
  };
}

// One valid blind What-went-wrong entry of `incubate`, High, traced to one proposed Cause.
function healthEntry(quote = BLIND) {
  return {
    behavior: 'The skill replaced the page structure.',
    outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The structure was lost.' }],
    quotes: [quote],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    kind: 'token cost',
    causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not tell the skill to keep the structure.' }],
    area: [],
    change: 'Ask before rewriting.',
  };
}

const NEW = { match: 'new', outcome: 'part change', ...FIX };

const seen = (id, quote = RECHECK) => ({
  id,
  answer: 'seen',
  quote,
  outcome: { impact: 'Medium', outcome: 'The Developer ran the check by hand.', reason: 'The check was skipped.' },
  extraSpend: null,
});

const no = (id) => ({ id, answer: 'no' });

// Builds the Home Repo, the Project Repo folder, the Conversation Log, a reviewer log, and an input folder made by
// the real `lock`, `recheck`, and `recheck-lock` commands, then runs `observation-review <dir> --pool <file>`.
function review(
  t,
  {
    skill = 'incubate',
    entries = [],
    installs = [install()],
    wrong = [],
    answers = [],
    matches = {},
    changes = null,
    poolNotices = [],
    extraEvents = [],
    handoffs = [],
  } = {},
) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s06-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const poolFile = join(root, 'pool.json');
  const copilotHome = join(root, 'copilot');
  mkdirSync(project, { recursive: true });

  putJson(join(home, 'skill-review', 'review-record.json'), recordOf(entries, installs));
  putJson(join(home, '.git', 'personal-workflow', 'manifest.json'), { version: '1a2b3c4' });

  const log = join(root, 'log', 'events.jsonl');
  const event = (n, type, data, timestamp) => ({ type, data, id: `e${n}`, timestamp, parentId: null });
  const said = (n, q) => event(n, 'assistant.message', { content: q.text }, `2026-11-29T${q.time}Z`);
  putLines(log, [
    event(1, 'session.start', { sessionId: CONVERSATION }, START),
    event(2, 'user.message', { content: 'please keep the old layout' }, '2026-11-29T09:14:03Z'),
    event(3, 'skill.invoked', { name: skill }, '2026-11-29T09:14:05Z'),
    said(4, BLIND),
    said(5, RECHECK),
    said(6, BLIND_SECRET),
    said(7, RECHECK_SECRET),
    ...extraEvents,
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
    skill,
    harness: 'Copilot CLI',
    conversation: CONVERSATION,
    projectRoot: project,
    start: START,
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs,
    createdAt: CREATED,
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), `# ${skill}\n`);
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  for (const h of handoffs) put(join(dir, 'handoffs', h.artifact.split('/').pop()), '# Session\n\nStatus: final\n');
  putJson(join(dir, 'report.json'), {
    wentWrong: wrong,
    wentWell: [],
    notChecked: [],
    verdict: wrong.length ? 'One problem found.' : 'No problem found.',
  });
  const member = { harness: 'Copilot CLI', id: CONVERSATION };
  putJson(poolFile, {
    skill,
    entries: { 1: member },
    pool: [{ ...member, text: '2026-11-29 09:14 Copilot CLI conv-1' }],
    notices: poolNotices,
    picked: { ...member, from: 'triage 1' },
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
    const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
    assert.equal(res.status, 0, `${args[0]} failed: ${res.stdout ?? ''}${res.stderr ?? ''}`);
    return lines;
  };

  const lockLines = run('lock', dir);
  run('recheck', dir);
  const asked = JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8')).asked.map((c) => c.id);
  assert.deepEqual(asked, answers.map((a) => a.id), 'fixture: the Causes the Recheck asks about');
  let recheckLines = [];
  if (answers.length) {
    putJson(join(dir, 'recheck-answers.json'), { answers });
    recheckLines = run('recheck-lock', dir);
    for (const a of answers) assert.ok(recheckLines.includes(`${a.id}: ${a.answer}`), recheckLines.join(' | '));
  }
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });
  if (changes) putJson(join(dir, 'changes.json'), changes);
  const lines = run('observation-review', dir, '--pool', poolFile);

  const draftFile = join(dir, 'summary-draft.md');
  const draft = () => {
    assert.ok(existsSync(draftFile), `summary-draft.md was not written:\n${lines.join('\n')}`);
    return readFileSync(draftFile, 'utf8').split(/\r?\n/);
  };
  return { lines, lockLines, recheckLines, draft };
}

const headings = (draft) => draft.filter((l) => l.startsWith('## '));

// The body of one `## <name>` section: the heading, a blank line, then the body up to the next section.
function section(draft, name) {
  const at = draft.indexOf(`## ${name}`);
  assert.ok(at >= 0, `the draft has no "## ${name}" section:\n${draft.join('\n')}`);
  assert.equal(draft[at + 1], '', `no blank line after "## ${name}"`);
  const rest = draft.slice(at + 2);
  const end = rest.findIndex((l) => l.startsWith('## '));
  const body = end < 0 ? rest : rest.slice(0, end);
  while (body.length && body[body.length - 1] === '') body.pop();
  return body;
}

function assertLine(lines, line) {
  assert.ok(lines.includes(line), `missing line "${line}" in:\n${lines.join('\n')}`);
}

// C10 and C12 watching; C10 is asked first.
const c10AndC12 = () => [known('C10', 'Step 4', ['O01']), known('C12', 'Step 5', ['O02'])];

// A High blind W1 matched new, so C10's Recheck Observation is W2.
const movable = (changes) => ({
  entries: c10AndC12(),
  wrong: [healthEntry()],
  answers: [seen('C10'), no('C12')],
  matches: { 'W1.1': NEW },
  changes,
});

const quoted = `Quote ${RECHECK.time}: "${RECHECK.text}"`;

test('[R76-25] the Recheck section shows each asked Cause with its answer and the quote of a seen one', (t) => {
  const res = review(t, { entries: c10AndC12(), answers: [seen('C10'), no('C12')] });

  assert.deepEqual(section(res.draft(), 'Recheck'), [
    `- C10 incubate Step 4: seen. ${quoted}`,
    '  - Ran on: main unknown/unknown (interactive)',
    '- C12 incubate Step 5: no',
  ]);
});

test('[R76-26] the Recheck section holds None. when no Cause was asked', (t) => {
  const res = review(t);

  assert.deepEqual(section(res.draft(), 'Recheck'), ['None.']);
});

test('[R60-34] Recheck and Review Record changes follow the Verdict and list what one new High Observation records', (t) => {
  const res = review(t, { wrong: [healthEntry()], matches: { 'W1.1': NEW } });

  const draft = res.draft();
  const all = headings(draft);
  const verdict = all.indexOf('## Verdict');
  assert.ok(verdict >= 0, `no Verdict section: ${all.join(' | ')}`);
  assert.deepEqual(all.slice(verdict, verdict + 3), ['## Verdict', '## Recheck', '## Review Record changes']);
  assert.deepEqual(section(draft, 'Review Record changes'), [
    '- Observation O01 High: C01',
    '- Cause C01 new -> watching, High, 1 Observations, 0 chances',
    `- Deep mark: ${KEY} deep for incubate`,
  ]);
});

test('[R58-50] a changed Cause seen in a chance shows every state step in its record change line', (t) => {
  // C03's change is installed at its commit time, before the Conversation started, so it has no confidence score.
  const c03 = known('C03', 'Step 3', ['O01', 'O02'], {
    state: 'changed',
    changeCommit: COMMIT,
    trackerCommitAt: INSTALLED,
  });
  const res = review(t, { entries: [c03], answers: [seen('C03')] });

  assertLine(
    section(res.draft(), 'Review Record changes'),
    '- Cause C03 changed -> unchanged -> confirmed, Medium, 3 Observations, 0 chances',
  );
});

test('[R60-35] an improved Cause line shows its chances and the confidence its change was offered at', (t) => {
  const chance = { conversation: 'Copilot CLI:conv-c', answer: 'no', at: '2026-11-28T15:00:00Z' };
  const base = known('C04', 'Step 4', ['O01', 'O02']);
  const c04 = known('C04', 'Step 4', ['O01', 'O02'], {
    state: 'changed',
    changeCommit: COMMIT,
    confidence: 70,
    chances: [chance],
    answers: [...base.cause.answers, chance],
  });
  const res = review(t, { entries: [c04], installs: [install([COMMIT])], answers: [no('C04')] });

  assertLine(
    section(res.draft(), 'Review Record changes'),
    '- Cause C04 changed -> improved, Medium, 2 Observations, 2 chances (offered at 70%)',
  );
});

test('[R60-36] a Developer Impact change is listed under Review Record changes', (t) => {
  const res = review(t, {
    wrong: [healthEntry()],
    matches: { 'W1.1': NEW },
    changes: { observations: { W1: { outcomes: { 1: 'Medium' } } } },
  });

  const draft = res.draft();
  assertLine(section(draft, 'Review Record changes'), '- Developer: W1 outcome 1 Impact High -> Medium');
  assertLine(section(draft, 'What went wrong'), 'W1 - High');
});

test('[R77-18] a moved Recheck Observation shows the Cause it moved to on screen and in the draft', (t) => {
  const res = review(t, movable({ observations: { W2: { causes: [{ match: 'C12' }] } } }));

  assertLine(res.lines, '- C10: seen -> W2, moved to C12');
  assert.deepEqual(section(res.draft(), 'Recheck'), [
    `- C10 incubate Step 4: seen, moved to C12. ${quoted}`,
    '  - Ran on: main unknown/unknown (interactive)',
    '- C12 incubate Step 5: no',
  ]);
});

test('[R77-19] a rejected Recheck Observation shows as rejected on screen and in the draft', (t) => {
  const res = review(t, movable({ observations: { W2: { reject: true } } }));

  assertLine(res.lines, '- C10: seen -> W2, rejected');
  const draft = res.draft();
  assertLine(section(draft, 'Recheck'), `- C10 incubate Step 4: seen, rejected. ${quoted}`);
  assertLine(section(draft, 'Review Record changes'), '- Developer: W2 rejected by the Developer');
});

test('[R55-60] a reviewed Handoff is listed under Review Record changes', (t) => {
  // Only a skill that reads a Handoff has one, so this Conversation used `behavior-spec`.
  const res = review(t, {
    skill: 'behavior-spec',
    handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: 'a'.repeat(40) }],
  });

  assert.deepEqual(section(res.draft(), 'Review Record changes'), [
    `- Handoff reviewed: brain-storm:${ARTIFACT}`,
    `- Deep mark: ${KEY} deep for behavior-spec`,
  ]);
});

test('[R59-23] a pool unrecorded-install notice is listed under Notices, the last section', (t) => {
  const notice = 'notice: unrecorded-install: 1a2b3c4';
  const res = review(t, { installs: [], poolNotices: [notice] });

  const draft = res.draft();
  assert.equal(headings(draft).at(-1), '## Unknown Record Types', headings(draft).join(' | '));
  assert.equal(headings(draft).at(-2), '## Notices', headings(draft).join(' | '));
  assertLine(section(draft, 'Notices'), notice);
});

test('[R65-11] a pool unknown-record notice is listed under Notices', (t) => {
  const notice = 'notice: unknown-record: Copilot CLI conv-1 line 8: type "mystery.event"';
  const res = review(t, {
    poolNotices: [notice],
    extraEvents: [{ type: 'mystery.event', data: {}, id: 'e8', timestamp: '2026-11-29T09:23:00Z', parentId: null }],
  });

  assert.ok(!res.lines.some((l) => l.includes('unknown-record') || l.includes('line 8')), res.lines.join(' | '));
});

test('[R64-21] secret-removed notices of the lock and the Recheck lock merge into one summed notice', (t) => {
  const res = review(t, {
    entries: [known('C10', 'Step 4', ['O01'])],
    wrong: [healthEntry(BLIND_SECRET)],
    answers: [seen('C10', RECHECK_SECRET)],
    matches: { 'W1.1': NEW },
  });
  assert.ok(!res.lockLines.some((l) => l.startsWith('notice:')), res.lockLines.join(' | '));
  assert.ok(!res.recheckLines.some((l) => l.startsWith('notice:')), res.recheckLines.join(' | '));

  const notices = section(res.draft(), 'Notices');
  assert.deepEqual(
    notices.filter((l) => l.includes('secret-removed')),
    ['notice: secret-removed: 2 quotes'],
  );
});

test('[R60-37] a draft with no notice has no Notices section', (t) => {
  const res = review(t);

  const all = headings(res.draft());
  assert.ok(all.includes('## Review Record changes'), `no Review Record changes section: ${all.join(' | ')}`);
  assert.equal(all.includes('## Notices'), false, all.join(' | '));
});
