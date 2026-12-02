import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const DAY = '2026-11-29';
const START = `${DAY}T10:00:00Z`;
const CONVERSATION = 'conv-1';
const SKILL = 'incubate';
const COMMIT = 'aaaaaaa';
const STEP = 'Step 3';

const MAIN_20 = 'Reply at twenty past ten';
const DEV_14_50 = 'Please use the other model now';
const JUNIOR_TEXT = 'The junior wrote the helper';
const MAIN_38 = 'Main closes the work at ten thirty eight';
const MAIN_30 = 'First closing reply at half past';
const MAIN_35 = 'Second closing reply at twenty five to';
const TOOL_RESULT = 'build output: fourteen files written';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const jsonl = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';
const at = (time) => `${DAY}T${time}Z`;

// ---- Claude Code records ----
const prompt = (time, text) => ({ type: 'user', message: { role: 'user', content: text }, timestamp: at(time) });
const reply = (time, id, model, effort, text, extra = []) => ({
  type: 'assistant',
  effort,
  message: { id, role: 'assistant', model, content: [{ type: 'text', text }, ...extra] },
  timestamp: at(time),
});
const toolResult = (time, text) => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: text }] },
  timestamp: at(time),
});

// Main runs on sonnet-5-5 medium, then on opus-5-5 high from 10:15:00. The tool result is its last record.
function claudeMain() {
  return [
    prompt('10:00:03', 'please build the report'),
    reply('10:01:00', 'm1', 'claude-sonnet-5-5', 'medium', 'First reply before the switch'),
    prompt('10:14:50', DEV_14_50),
    reply('10:15:30', 'm2', 'claude-opus-5-5', 'high', 'Reply after the switch to opus'),
    reply('10:20:12', 'm3', 'claude-opus-5-5', 'high', MAIN_20),
    reply('10:30:10', 'm4', 'claude-opus-5-5', 'high', MAIN_30),
    reply('10:35:10', 'm5', 'claude-opus-5-5', 'high', MAIN_35),
    reply('10:38:10', 'm6', 'claude-opus-5-5', 'high', MAIN_38),
    reply('10:39:50', 'm7', 'claude-opus-5-5', 'high', 'Running the build now', [
      { type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'make' } },
    ]),
    toolResult('10:40:00', TOOL_RESULT),
  ];
}

const juniorRun = () => [
  { ...prompt('10:10:00', 'write the helper'), isSidechain: true, agentId: 'jr1' },
  { ...reply('10:10:30', 'j1', 'claude-haiku-5-5', 'low', JUNIOR_TEXT), isSidechain: true, agentId: 'jr1' },
];

// The Claude Code Conversation Log: main, then one `junior-engineer` subagent file with its `.meta.json`.
const claudeLogs = () => [
  { name: `${CONVERSATION}.jsonl`, text: jsonl(claudeMain()) },
  { name: `${CONVERSATION}/subagents/agent-jr1.jsonl`, text: jsonl(juniorRun()) },
  { name: `${CONVERSATION}/subagents/agent-jr1.meta.json`, text: json({ agentType: 'junior-engineer' }), notLog: true },
];

const wrongEntry = (impact, behavior, quotes, step) => ({
  behavior,
  outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost and needed rework.' }],
  quotes,
  rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
  extraSpend: null,
  kind: 'rule adherence',
  causes: [{ part: SKILL, step, sentence: `The ${step} does not say to keep the layout.` }],
  area: [],
  change: 'Ask before rewriting.',
});

// The seven What went wrong entries of R104-01 to R104-07, in `Impact` order.
function sevenEntries() {
  return [
    wrongEntry('Critical', 'The skill rewrote the file at once.', [{ time: '10:20:12', text: MAIN_20 }], 'Step 1'),
    wrongEntry('High', 'The skill ignored a request.', [{ time: '10:14:50', text: DEV_14_50 }], 'Step 2'),
    wrongEntry(
      'High',
      'The skill let a junior write the file.',
      [
        { time: '10:10:30', text: JUNIOR_TEXT },
        { time: '10:38:10', text: MAIN_38 },
      ],
      'Step 3',
    ),
    wrongEntry('Medium', 'The skill quoted a missing line.', [{ time: '10:12:00', text: 'this text was never said anywhere' }], 'Step 4'),
    wrongEntry(
      'Medium',
      'The skill repeated its change twice.',
      [
        { time: '10:30:10', text: MAIN_30 },
        { time: '10:35:10', text: MAIN_35 },
      ],
      'Step 5',
    ),
    wrongEntry('Low', 'The skill ran the build late.', [{ time: '10:40:00', text: TOOL_RESULT }], 'Step 6'),
    wrongEntry('Low', 'The skill left a gap with no quote.', [], 'Step 7'),
  ];
}

const newMatch = { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' };

function matchesFor(count) {
  const causes = {};
  for (let i = 1; i <= count; i++) causes[`W${i}.1`] = newMatch;
  return { causes, gaps: {} };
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

// ---- the input folder ----
// Builds a Home, a Project Repo, a pool file, and an input folder; returns a runner for the real CLI.
function makeFixture(t, { harness, logs, wrong, record = emptyRecord(), start = START }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s05-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const poolFile = join(root, 'pool.json');
  mkdirSync(project, { recursive: true });
  put(join(home, 'skill-review', 'review-record.json'), json(record));

  const logFiles = [];
  for (const l of logs) {
    const file = join(root, 'log', l.name);
    put(file, l.text);
    if (!l.notLog) logFiles.push(file);
  }
  put(
    join(dir, 'meta.json'),
    json({
      skill: SKILL,
      harness,
      conversation: CONVERSATION,
      projectRoot: project,
      start,
      skillVersion: 'c1c1c1c',
      logFiles,
      handoffs: [],
    }),
  );
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  put(join(dir, 'report.json'), json({ wentWrong: wrong, wentWell: [], notChecked: [], verdict: 'Review done.' }));
  put(
    poolFile,
    json({
      skill: SKILL,
      entries: { 2: { harness, id: CONVERSATION } },
      pool: [{ harness, id: CONVERSATION, text: '2026-11-29 10:00 conv-1' }],
      notices: [],
      picked: { harness, id: CONVERSATION, from: 'triage 2' },
    }),
  );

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
  const run = (command, ...args) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...args], { cwd: project, env, encoding: 'utf8' });
    const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
    assert.equal(res.status, 0, `${command} failed: ${lines.join(' | ')} ${res.stderr ?? ''}`);
    return lines;
  };
  return { dir, run, poolFile };
}

// Locks, runs the Recheck steps, and reviews; returns the draft summary and `locked-report.md`.
function review(t, options, { answers = null, matches = null } = {}) {
  const f = makeFixture(t, options);
  f.run('lock');
  f.run('recheck');
  if (answers) {
    put(join(f.dir, 'recheck-answers.json'), json({ answers }));
    f.run('recheck-lock');
  }
  put(join(f.dir, 'matches.json'), json(matches ?? matchesFor(options.wrong.length)));
  f.run('observation-review', '--pool', f.poolFile);
  const summaryFile = join(f.dir, 'summary-draft.md');
  assert.ok(existsSync(summaryFile), 'no summary-draft.md');
  return {
    summary: readFileSync(summaryFile, 'utf8').replaceAll('\r\n', '\n'),
    lockedMd: readFileSync(join(f.dir, 'locked-report.md'), 'utf8').replaceAll('\r\n', '\n'),
  };
}

const sevenReview = (t) => review(t, { harness: 'Claude Code', logs: claudeLogs(), wrong: sevenEntries() });

// The lines of one What went wrong entry, from its `W<n> - <Impact>` line to the next blank line.
function entry(summary, id) {
  const lines = summary.split('\n');
  const from = lines.findIndex((l) => l.startsWith(`${id} - `));
  assert.ok(from >= 0, `no entry ${id} in: ${summary}`);
  const out = [];
  for (let i = from; i < lines.length && lines[i] !== ''; i++) out.push(lines[i]);
  return out;
}

const ranOn = (lines) => lines.filter((l) => l.includes('Ran on:'));
const quoteLines = (lines) => lines.filter((l) => l.startsWith('- Quote '));

// The one Ran on line is the line right after the last quote line.
function assertAfterLastQuote(lines, expected) {
  const last = lines.map((l) => l.startsWith('- Quote ')).lastIndexOf(true);
  assert.ok(last >= 0, `no quote line: ${lines.join(' | ')}`);
  assert.equal(lines[last + 1], expected, lines.join(' | '));
  assert.deepEqual(ranOn(lines), [expected], 'the entry has other Ran on lines');
}

test('[R104-01] W1 quoting a main reply at 10:20:12 shows Ran on: main opus-5.5/high after its quote', (t) => {
  const { summary } = sevenReview(t);
  assertAfterLastQuote(entry(summary, 'W1'), '- Ran on: main opus-5.5/high');
});

test('[R104-02] W2 quoting a Developer message at 10:14:50 shows the next main reply setting', (t) => {
  const { summary } = sevenReview(t);
  assertAfterLastQuote(entry(summary, 'W2'), '- Ran on: main opus-5.5/high');
});

test('[R104-03] W3 quoting a junior-engineer reply and a later main reply shows both pairs in order', (t) => {
  const { summary } = sevenReview(t);
  assertAfterLastQuote(entry(summary, 'W3'), '- Ran on: junior-engineer haiku-5.5/low; main opus-5.5/high');
});

test('[R104-04] W4 whose only quote is not in the Conversation Log shows Ran on: unknown', (t) => {
  const { summary } = sevenReview(t);
  assertAfterLastQuote(entry(summary, 'W4'), '- Ran on: unknown');
});

test('[R104-05] W5 with two main replies after 10:15:00 shows Ran on: main opus-5.5/high once', (t) => {
  const { summary } = sevenReview(t);
  const lines = entry(summary, 'W5');
  assert.equal(quoteLines(lines).length, 2, lines.join(' | '));
  assertAfterLastQuote(lines, '- Ran on: main opus-5.5/high');
});

test("[R104-06] W6 quoting the last tool result shows the setting of main's last reply before it", (t) => {
  const { summary } = sevenReview(t);
  assertAfterLastQuote(entry(summary, 'W6'), '- Ran on: main opus-5.5/high');
});

test('[R104-07] W7 with no quote shows Ran on: unknown after its outcome lines', (t) => {
  const { summary } = sevenReview(t);
  const lines = entry(summary, 'W7');
  assert.deepEqual(quoteLines(lines), []);
  const lastOutcome = lines.map((l) => /^- (Critical|High|Medium|Low): /.test(l)).lastIndexOf(true);
  assert.ok(lastOutcome >= 0, lines.join(' | '));
  assert.equal(lines[lastOutcome + 1], '- Ran on: unknown', lines.join(' | '));
  assert.deepEqual(ranOn(lines), ['- Ran on: unknown']);
});

// ---- Recheck ----
const INSTALL = { version: '1a2b3c4', source: 'ddddddd', at: `${DAY}T09:00:00Z`, contains: [COMMIT] };

const storedObservation = (id, causeId) => ({
  id,
  skill: SKILL,
  harness: 'Claude Code',
  conversation: `conv-old-${id}`,
  time: '10:00:00',
  position: 3,
  agentLog: null,
  description: 'The skill rewrote the file.',
  outcomes: [{ impact: 'Medium', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
  impact: 'Medium',
  kind: 'token cost',
  missLabel: null,
  efficiency: null,
  side: null,
  handoff: null,
  askingSkill: null,
  area: [],
  causes: [causeId],
  recordedAt: '2026-11-20T10:00:00Z',
});

// A changed Cause, confirmed earlier by two Observations, that the Recheck asks.
const changedCause = (id, step, observations) => ({
  id,
  part: SKILL,
  step,
  description: `The ${step} does not say to keep the layout.`,
  state: 'changed',
  impact: 'Medium',
  observations,
  outcome: 'part change',
  outcomeReason: null,
  fixType: 'clarified rule',
  fixReason: 'No check can read intent.',
  dismissed: null,
  answers: observations.map((o, i) => ({ conversation: `Claude Code:conv-old-${o}`, answer: 'seen', at: `2026-11-2${i}T10:00:00Z` })),
  changeCommit: COMMIT,
  trackerCommitAt: null,
  confidence: 70,
  chances: [],
  fixes: [],
  gapArea: null,
  follows: null,
});

function recheckRecord() {
  const observations = [
    storedObservation('O01', 'C03'),
    storedObservation('O02', 'C03'),
    storedObservation('O03', 'C04'),
    storedObservation('O04', 'C04'),
  ];
  const deep = {};
  for (const o of observations) deep[`Claude Code:${o.conversation}`] = { date: '2026-11-21', path: null };
  return {
    format: 2,
    deep: { [SKILL]: deep },
    handoffs: [],
    observations,
    causes: [changedCause('C03', 'Step 3', ['O01', 'O02']), changedCause('C04', 'Step 4', ['O03', 'O04'])],
    installs: [INSTALL],
    nextObservation: 5,
    nextCause: 5,
  };
}

test('[R104-08] a Recheck seen answer gets a Ran on line after its Recheck line and a no answer gets none', (t) => {
  const answers = [
    {
      id: 'C03',
      answer: 'seen',
      quote: { time: '10:20:12', text: MAIN_20 },
      outcome: { impact: 'Medium', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' },
      extraSpend: null,
    },
    { id: 'C04', answer: 'no' },
  ];
  const { summary } = review(t, { harness: 'Claude Code', logs: claudeLogs(), wrong: [], record: recheckRecord() }, { answers, matches: { causes: {}, gaps: {} } });
  const lines = summary.split('\n');
  const seenAt = lines.findIndex((l) => l.startsWith('- C03 incubate Step 3: seen'));
  assert.ok(seenAt >= 0, `no seen Recheck line in: ${summary}`);
  assert.equal(lines[seenAt + 1], '  - Ran on: main opus-5.5/high', lines.slice(seenAt, seenAt + 3).join(' | '));
  const noAt = lines.findIndex((l) => l.startsWith('- C04 incubate Step 4: no'));
  assert.ok(noAt >= 0, `no no Recheck line in: ${summary}`);
  assert.ok(!(lines[noAt + 1] ?? '').includes('Ran on:'), 'a no answer has a Ran on line');
  assert.equal(lines.filter((l) => l.includes('Ran on:')).length, 1, 'the draft has other Ran on lines');
});

// ---- Copilot CLI ----
test('[R104-09] a Copilot CLI quote from a junior-engineer run shows junior-engineer haiku-5.5/low', (t) => {
  const rec = (type, data, time, extra = {}, i) => ({ type, data, id: `e${i}`, parentId: null, timestamp: at(time), ...extra });
  const records = [
    rec('session.start', { sessionId: CONVERSATION }, '10:00:00', {}, 1),
    rec('user.message', { content: 'please build the report' }, '10:00:03', {}, 2),
    rec('assistant.message', { content: 'The main reply comes first', model: 'claude-opus-5.5' }, '10:01:00', {}, 3),
    rec('subagent.started', { agentName: 'junior-engineer' }, '10:10:00', { agentId: 'jr1' }, 4),
    rec('subagent.configured', { model: 'claude-haiku-5.5', reasoningEffort: 'low' }, '10:10:05', { agentId: 'jr1' }, 5),
    rec('assistant.message', { content: JUNIOR_TEXT, model: 'claude-haiku-5.5' }, '10:10:30', { agentId: 'jr1' }, 6),
  ];
  const wrong = [wrongEntry('High', 'The skill let a junior write the file.', [{ time: '10:10:30', text: JUNIOR_TEXT }], STEP)];
  const { summary } = review(t, { harness: 'Copilot CLI', logs: [{ name: 'events.jsonl', text: jsonl(records) }], wrong });
  assertAfterLastQuote(entry(summary, 'W1'), '- Ran on: junior-engineer haiku-5.5/low (interactive)');
});

// ---- Locked text ----
test('[R105-07] without its Ran on lines the four blind sections equal locked-report.md, which has none', (t) => {
  const { summary, lockedMd } = sevenReview(t);
  assert.ok(summary.includes('- Ran on: junior-engineer haiku-5.5/low; main opus-5.5/high'), 'the draft has no Ran on line for W3');
  assert.ok(!lockedMd.includes('Ran on:'), 'locked-report.md holds a Ran on line');
  const stripped = summary
    .split('\n')
    .filter((l) => !/^\s*- Ran on: /.test(l))
    .join('\n');
  const from = stripped.indexOf('## What went wrong');
  const to = stripped.indexOf('\n## Recheck');
  assert.ok(from >= 0 && to > from, stripped);
  assert.equal(stripped.slice(from, to).trimEnd(), lockedMd.trimEnd());
});
