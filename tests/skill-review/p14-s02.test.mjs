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
const OLD = '2026-11-20T10:00:00Z';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const jsonl = (records) => records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';

// ---- record builders ----
const claudeUser = (cwd, timestamp = OLD) => ({ type: 'user', cwd, message: { role: 'user', content: 'please build the report' }, timestamp });
const claudeReply = (timestamp = OLD) => ({
  type: 'assistant',
  message: { id: 'm1', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Done.' }] },
  timestamp,
});
const claudeOdd = (type, extra = {}) => ({ type, timestamp: OLD, ...extra });
const copilotRec = (n, type, data = {}, timestamp = OLD) => ({ type, data, id: `e${n}`, parentId: null, timestamp });
const copilotStart = (cwd, timestamp = OLD) => copilotRec(1, 'session.start', { sessionId: 'x', context: { cwd } }, timestamp);

const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// A Claude Code `skill-reviewer` subagent log of this run: 215 tokens over 1 minute. It has no main log beside it.
function putReviewer(claudeHome, project, dir) {
  const folder = join(claudeHome, 'projects', 'proj-review', 'review-claude', 'subagents');
  put(join(folder, 'agent-good.meta.json'), json({ agentType: 'skill-reviewer', description: 'Deep Review' }));
  const usage = (input, cacheCreation, cacheRead, output) => ({
    input_tokens: input,
    cache_creation_input_tokens: cacheCreation,
    cache_read_input_tokens: cacheRead,
    output_tokens: output,
  });
  const rec = (time, rest) => ({ ...rest, isSidechain: true, agentId: 'good', sessionId: 'review-claude', cwd: project, timestamp: time });
  const msg = (id, tokens) => ({ type: 'assistant', message: { id, role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }], usage: tokens } });
  put(
    join(folder, 'agent-good.jsonl'),
    jsonl([
      rec('2026-11-30T13:31:00.000Z', { type: 'user', message: { role: 'user', content: `Review this input folder: ${dir}` } }),
      rec('2026-11-30T13:31:30.000Z', msg('msg_a', usage(100, 20, 30, 50))),
      rec('2026-11-30T13:32:00.000Z', msg('msg_b', usage(10, 0, 0, 5))),
    ]),
  );
}

// ---- the input folder ----
// Builds a Home, a Project Repo, Harness homes holding the Conversation Logs `build` returns, a pool file and an input
// folder for one reviewed Claude Code Conversation; runs the real lock, recheck, and observation-review.
// build(project, other) returns {claude: [{id, records, noEol?, subagents?: {fileName: records}}], copilot: [{id, records}]}.
function review(t, build, { deep = [], reviewer = false } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s02-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const other = join(root, 'Other');
  const dir = join(root, 'input');
  const poolFile = join(root, 'pool.json');
  const claudeHome = join(root, 'claude');
  const copilotHome = join(root, 'copilot');
  mkdirSync(project, { recursive: true });
  mkdirSync(other, { recursive: true });
  const { claude = [], copilot = [] } = build(project, other);

  const markedDeep = {};
  for (const key of deep) markedDeep[key] = { date: '2026-11-26', path: null };
  put(
    join(home, 'skill-review', 'review-record.json'),
    json({
      format: 2,
      deep: deep.length ? { [SKILL]: markedDeep } : {},
      handoffs: [],
      observations: [],
      causes: [],
      installs: [],
      nextObservation: 1,
      nextCause: 1,
    }),
  );

  for (const c of claude) {
    const text = jsonl(c.records);
    put(join(claudeHome, 'projects', 'proj-a', `${c.id}.jsonl`), c.noEol ? text.slice(0, -1) : text);
    for (const [name, records] of Object.entries(c.subagents ?? {})) {
      put(join(claudeHome, 'projects', 'proj-a', c.id, 'subagents', name), jsonl(records));
    }
  }
  for (const c of copilot) put(join(copilotHome, 'session-state', c.id, 'events.jsonl'), jsonl(c.records));

  // The reviewed Conversation: its log is outside the Harness homes.
  const log = join(root, 'log', `${CONVERSATION}.jsonl`);
  put(
    log,
    jsonl([
      { type: 'user', message: { role: 'user', content: 'please build the report' }, timestamp: `${DAY}T10:00:03Z` },
      claudeReply(`${DAY}T10:01:00Z`),
    ]),
  );
  put(
    join(dir, 'meta.json'),
    json({
      skill: SKILL,
      harness: 'Claude Code',
      conversation: CONVERSATION,
      projectRoot: project,
      start: START,
      skillVersion: 'c1c1c1c',
      logFiles: [log],
      handoffs: [],
      ...(reviewer ? { createdAt: '2026-11-30T13:30:00.000Z' } : {}),
    }),
  );
  if (reviewer) putReviewer(claudeHome, project, dir);
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  put(join(dir, 'report.json'), json({ wentWrong: [], wentWell: [], notChecked: [], verdict: 'No problem found.' }));
  put(
    poolFile,
    json({
      skill: SKILL,
      entries: { 2: { harness: 'Claude Code', id: CONVERSATION } },
      pool: [{ harness: 'Claude Code', id: CONVERSATION, text: '2026-11-29 10:00 conv-1' }],
      notices: [],
      picked: { harness: 'Claude Code', id: CONVERSATION, from: 'triage 2' },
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
    SKILL_REVIEW_COPILOT_HOME: copilotHome,
    SKILL_REVIEW_CLAUDE_HOME: claudeHome,
  });
  const run = (command, ...args) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...args], { cwd: project, env, encoding: 'utf8' });
    const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
    assert.equal(res.status, 0, `${command} failed: ${lines.join(' | ')} ${res.stderr ?? ''}`);
    return lines;
  };
  run('lock');
  run('recheck');
  put(join(dir, 'matches.json'), json({ causes: {}, gaps: {} }));
  const stdout = run('observation-review', '--pool', poolFile);
  const draftFile = join(dir, 'summary-draft.md');
  assert.ok(existsSync(draftFile), `no summary-draft.md:\n${stdout.join('\n')}`);
  const draft = readFileSync(draftFile, 'utf8').replaceAll('\r\n', '\n').split('\n');
  return { stdout, draft, dir };
}

// The body of the last section, `## Unknown Record Types`, without trailing blank lines.
function table(draft) {
  const at = draft.indexOf('## Unknown Record Types');
  assert.ok(at >= 0, `the draft has no "## Unknown Record Types" section:\n${draft.join('\n')}`);
  assert.equal(draft[at + 1], '', 'no blank line after the heading');
  const rest = draft.slice(at + 2);
  assert.equal(
    rest.findIndex((l) => l.startsWith('## ')),
    -1,
    'a section follows ## Unknown Record Types',
  );
  while (rest.length && rest[rest.length - 1] === '') rest.pop();
  return rest;
}

const HEADER = ['| Harness | Record Type | Records | Logs | New |', '|---|---|---|---|---|'];

function rowsOf(draft) {
  const body = table(draft);
  assert.deepEqual(body.slice(0, 2), HEADER, body.join('\n'));
  return body.slice(2);
}

const row = (harness, type, records, logs, isNew = 'yes') =>
  `| ${harness} | ${type === '(unreadable)' ? type : `\`${type}\``} | ${records} | ${logs} | ${isNew} |`;

// A Claude Code log of the Project Repo holding `extra` after one user and one assistant record.
const claudeLog = (id, project, extra = [], more = {}) => ({ id, records: [claudeUser(project), claudeReply(), ...extra], ...more });
const copilotLog = (id, project, extra = []) => ({ id, records: [copilotStart(project), ...extra] });

test('[R107-01] 3 bridge-session records in 2 Claude Code logs, one marked deep, make one row with 3 records and 2 logs', (t) => {
  const { draft } = review(
    t,
    (p) => ({
      claude: [
        claudeLog('conv-a', p, [claudeOdd('bridge-session'), claudeOdd('bridge-session')]),
        claudeLog('conv-b', p, [claudeOdd('bridge-session')]),
      ],
    }),
    { deep: ['Claude Code:conv-b'] },
  );
  assert.deepEqual(rowsOf(draft), ['| Claude Code | `bridge-session` | 3 | 2 | yes |']);
});

test('[R107-03] bridge-session in one Copilot CLI log and one Claude Code log gives a Copilot CLI row, then a Claude Code row', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [claudeLog('conv-a', p, [claudeOdd('bridge-session')])],
    copilot: [copilotLog('cop-a', p, [copilotRec(2, 'bridge-session')])],
  }));
  assert.deepEqual(rowsOf(draft), [row('Copilot CLI', 'bridge-session', 1, 1), row('Claude Code', 'bridge-session', 1, 1)]);
});

test('[R107-04] with no unknown record the last section is Unknown Record Types holding None.', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [claudeLog('conv-a', p)],
    copilot: [copilotLog('cop-a', p, [copilotRec(2, 'user.message', { content: 'hi' })])],
  }));
  assert.deepEqual(table(draft), ['None.']);
  const headings = draft.filter((l) => l.startsWith('## '));
  assert.equal(headings[headings.length - 1], '## Unknown Record Types');
});

test('[R107-05] rows order by Harness, then most records, then type A-Z', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [
      claudeLog('conv-a', p, [
        ...times(5, () => claudeOdd('zeta')),
        ...times(5, () => claudeOdd('alpha')),
        ...times(9, () => claudeOdd('beta')),
      ]),
    ],
    copilot: [copilotLog('cop-a', p, [copilotRec(2, 'gamma')])],
  }));
  assert.deepEqual(rowsOf(draft), [
    row('Copilot CLI', 'gamma', 1, 1),
    row('Claude Code', 'beta', 9, 1),
    row('Claude Code', 'alpha', 5, 1),
    row('Claude Code', 'zeta', 5, 1),
  ]);
});

test('[R107-06] a record in a Claude Code main log and one in its subagent log make 2 records in 2 logs', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [claudeLog('conv-a', p, [claudeOdd('bridge-session')], { subagents: { 'agent-a1.jsonl': [claudeOdd('bridge-session')] } })],
  }));
  assert.deepEqual(rowsOf(draft), [row('Claude Code', 'bridge-session', 2, 2)]);
});

test('[R107-07] bridge-session only in a log of another Project Repo leaves None.', (t) => {
  const { draft } = review(t, (p, other) => ({
    claude: [claudeLog('conv-a', p), claudeLog('conv-other', other, [claudeOdd('bridge-session')])],
  }));
  assert.deepEqual(table(draft), ['None.']);
});

test('[R107-08] bridge-session only in a Conversation whose last record is 2 minutes old is counted', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [
      {
        id: 'conv-live',
        records: [claudeUser(p, '2026-11-30T14:02:00Z'), claudeOdd('bridge-session', { timestamp: '2026-11-30T14:03:00Z' })],
      },
    ],
  }));
  assert.deepEqual(rowsOf(draft), [row('Claude Code', 'bridge-session', 1, 1)]);
});

test('[R65-14] a Claude Code thinking_v9 record at line 12 gives a row and no line number anywhere', (t) => {
  const filler = times(9, () => claudeReply());
  const { stdout, draft } = review(t, (p) => ({ claude: [claudeLog('conv-a', p, [...filler, claudeOdd('thinking_v9')])] }));
  assert.deepEqual(rowsOf(draft), [row('Claude Code', 'thinking_v9', 1, 1)]);
  assert.ok(!stdout.some((l) => l.includes('line 12')), stdout.join(' | '));
  assert.ok(!draft.some((l) => l.includes('line 12')), 'the draft names line 12');
});

test('[R65-15] a Copilot CLI line {not json with a line end gives an (unreadable) row counting 1', (t) => {
  const { draft } = review(t, (p) => ({
    copilot: [copilotLog('cop-a', p, ['{not json', copilotRec(3, 'user.message', { content: 'hi' })])],
  }));
  assert.deepEqual(rowsOf(draft), [row('Copilot CLI', '(unreadable)', 1, 1)]);
});

test('[R65-16] a running Conversation whose last line has no line end is not counted', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [{ id: 'conv-live', noEol: true, records: [claudeUser(p, '2026-11-30T14:03:00Z'), '{"type":"assi'] }],
  }));
  assert.deepEqual(table(draft), ['None.']);
});

test('[R65-17] a Claude Code system record with subtype brand_new_subtype leaves None.', (t) => {
  const { draft } = review(t, (p) => ({
    claude: [claudeLog('conv-a', p, [claudeOdd('system', { subtype: 'brand_new_subtype' })])],
  }));
  assert.deepEqual(table(draft), ['None.']);
});

test('[R108-01] system.notification, session.binary_asset, session.warning, session.mode_notice_delivered, session.task_complete are not rows', (t) => {
  const types = ['system.notification', 'session.binary_asset', 'session.warning', 'session.mode_notice_delivered', 'session.task_complete'];
  const { draft } = review(t, (p) => ({ copilot: [copilotLog('cop-a', p, types.map((type, i) => copilotRec(i + 2, type)))] }));
  assert.deepEqual(table(draft), ['None.']);
});

test('[R108-02] an instruction.update_delivery record gives a Copilot CLI row', (t) => {
  const { draft } = review(t, (p) => ({ copilot: [copilotLog('cop-a', p, [copilotRec(2, 'instruction.update_delivery')])] }));
  assert.deepEqual(rowsOf(draft), [row('Copilot CLI', 'instruction.update_delivery', 1, 1)]);
});

test('[R108-03] a continued-in record gives a Claude Code row', (t) => {
  const { draft } = review(t, (p) => ({ claude: [claudeLog('conv-a', p, [claudeOdd('continued-in')])] }));
  assert.deepEqual(rowsOf(draft), [row('Claude Code', 'continued-in', 1, 1)]);
});

test('[R108-04] abort, human_response.recorded, compaction and mode records are used types and leave None.', (t) => {
  const types = ['abort', 'human_response.recorded', 'session.compaction_start', 'session.compaction_complete', 'session.mode_changed'];
  const { draft } = review(t, (p) => ({ copilot: [copilotLog('cop-a', p, types.map((type, i) => copilotRec(i + 2, type)))] }));
  assert.deepEqual(table(draft), ['None.']);
});

test('[R60-52] 8 unknown Record Types pass the STE check and leave no ste-check-failed notice', (t) => {
  const names = ['bridge-session', 'memory-sync', 'x_trace', 'Compact.Boundary', 'tool-gate-v2', 'queue-op', 'fork-point', 'lineage-ref'];
  const { stdout, draft } = review(t, (p) => ({ claude: [claudeLog('conv-a', p, names.map((n) => claudeOdd(n)))] }));
  assert.equal(rowsOf(draft).length, 8);
  assert.ok(!draft.some((l) => l.includes('ste-check-failed')), 'the draft holds an ste-check-failed notice');
  assert.ok(!stdout.some((l) => /ste-check-failed|STE check failed/.test(l)), stdout.join(' | '));
});

test('[Q-unknown-types-01] 20 bridge-session records leave the Spend line unchanged', (t) => {
  const without = review(t, (p) => ({ claude: [claudeLog('conv-a', p)] }), { reviewer: true });
  const withTwenty = review(t, (p) => ({ claude: [claudeLog('conv-a', p, times(20, () => claudeOdd('bridge-session')))] }), { reviewer: true });
  assert.deepEqual(rowsOf(withTwenty.draft), [row('Claude Code', 'bridge-session', 20, 1)]);
  const spend = (draft) => draft.filter((l) => l.startsWith('Spend: '));
  assert.equal(spend(without.draft).length, 1);
  assert.notEqual(spend(without.draft)[0], 'Spend: unknown');
  assert.deepEqual(spend(withTwenty.draft), spend(without.draft));
});
