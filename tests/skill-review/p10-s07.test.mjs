import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
// When the input folder was made; every counted reviewer starts after it and ends before NOW.
const CREATED_AT = '2026-11-30T13:30:00.000Z';
const USER_TEXT = 'please keep the old layout';
const MISSING = 'notice: reviewer-log-missing';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const putJsonl = (file, records) => put(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// A time on the review day: `at(31)` is 13:31:00 UTC; `at(31, 20)` is 13:31:20 UTC.
const at = (minute, second = 0) =>
  `2026-11-30T13:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.000Z`;

// <home>, <proj> `Sched`, an empty input folder path, both Harness homes, and Conversation conv-1.
function makeRoot() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s07-')));
  const f = {
    root,
    home: join(root, 'home'),
    proj: join(root, 'Sched'),
    dir: join(root, 'input'),
    poolFile: join(root, 'pool.json'),
    copilot: join(root, 'copilot'),
    claude: join(root, 'claude'),
  };
  put(join(f.home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(f.home, 'skill-review', 'review-record.json'), {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
  });
  put(join(f.proj, 'README.md'), 'Sched\n');
  for (const repo of [f.home, f.proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(f.copilot, 'session-state'), { recursive: true });
  mkdirSync(join(f.claude, 'projects'), { recursive: true });

  f.log = join(f.copilot, 'session-state', 'conv-1', 'events.jsonl');
  putJsonl(f.log, [
    { type: 'session.start', data: { sessionId: 'conv-1', context: { cwd: f.proj } }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
    { type: 'user.message', data: { content: USER_TEXT }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
    { type: 'skill.invoked', data: { name: 'incubate' }, id: 'e3', timestamp: '2026-11-29T09:14:05Z', parentId: null },
    { type: 'assistant.message', data: { content: 'I will rewrite the file now' }, id: 'e4', timestamp: '2026-11-29T09:15:10Z', parentId: null },
  ]);

  f.env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: f.home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: f.copilot,
    SKILL_REVIEW_CLAUDE_HOME: f.claude,
  };
  delete f.env.SKILL_REVIEW_SOURCE;

  f.cli = (args, env = f.env) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: f.proj, env, encoding: 'utf8' });
    return { status: res.status, output: `exit ${res.status}\n${res.stdout ?? ''}${res.stderr ?? ''}` };
  };
  f.cleanup = () => rmSync(root, { recursive: true, force: true });
  return f;
}

// Fixture <F>: the input folder of conv-1, locked by the real `lock` command, with a picked pool file.
function makeFixture() {
  const f = makeRoot();
  putJson(join(f.dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: f.proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [f.log],
    handoffs: [],
    createdAt: CREATED_AT,
  });
  put(join(f.dir, 'transcript.md'), '# Conversation\n');
  put(join(f.dir, 'skill.md'), '# incubate\n');
  put(join(f.dir, 'user-interaction.md'), '');
  put(join(f.dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(f.dir, 'report.json'), { wentWrong: [], wentWell: [], notChecked: [], verdict: 'The review is complete.' });
  const locked = f.cli(['lock', f.dir]);
  assert.equal(locked.status, 0, `fixture lock failed: ${locked.output}`);
  putJson(join(f.dir, 'recheck-questions.json'), { asked: [], notAsked: [] });
  putJson(join(f.dir, 'matches.json'), { causes: {}, gaps: {} });
  putJson(f.poolFile, {
    skill: 'incubate',
    entries: { 2: { harness: 'Copilot CLI', id: 'conv-1' } },
    pool: [{ harness: 'Copilot CLI', id: 'conv-1', text: 'conv-1' }],
    notices: [],
    picked: { harness: 'Copilot CLI', id: 'conv-1', from: 'triage 2' },
  });
  return f;
}

function withFixture(make, body) {
  const f = make();
  try {
    body(f);
  } finally {
    f.cleanup();
  }
}

// Runs `observation-review` and returns the lines of summary-draft.md.
function draftOf(f) {
  const res = f.cli(['observation-review', f.dir, '--pool', f.poolFile]);
  assert.equal(res.status, 0, res.output);
  const file = join(f.dir, 'summary-draft.md');
  assert.ok(existsSync(file), `no summary-draft.md: ${res.output}`);
  return readFileSync(file, 'utf8').split(/\r?\n/);
}

const spendLines = (lines) => lines.filter((l) => l.startsWith('Spend: '));

// The non-empty lines of `## Notices`; empty when the draft has no such section.
function notices(lines) {
  const from = lines.indexOf('## Notices');
  if (from < 0) return [];
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => l.startsWith('## '));
  return (to < 0 ? rest : rest.slice(0, to)).filter((l) => l !== '');
}

// The draft holds this one Spend line and does not report a missing reviewer log.
function assertSpend(lines, expected) {
  assert.deepEqual(spendLines(lines), [expected]);
  assert.ok(!lines.some((l) => l.includes('reviewer-log-missing')), lines.join('\n'));
}

// ---- Claude Code reviewer logs ----

const usage = (input, cacheCreation, cacheRead, output) => ({
  input_tokens: input,
  cache_creation_input_tokens: cacheCreation,
  cache_read_input_tokens: cacheRead,
  output_tokens: output,
});

const prompt = (time, text) => ({ type: 'user', time, message: { role: 'user', content: text } });

const reply = (time, id, tokens, content = [{ type: 'text', text: 'report written' }]) => ({
  type: 'assistant',
  time,
  message: { id, role: 'assistant', model: 'claude-opus-5-5', content, usage: tokens },
});

// A subagent log and its sibling meta file under <claude home>/projects/<folder>/<Conversation>/subagents/.
function claudeAgent(f, name, records, { agentType = 'skill-reviewer', session = 'review-claude' } = {}) {
  const folder = join(f.claude, 'projects', 'Sched-folder', session, 'subagents');
  putJson(join(folder, `agent-${name}.meta.json`), { agentType, description: 'Deep Review' });
  putJsonl(
    join(folder, `agent-${name}.jsonl`),
    records.map(({ time, ...rec }) => ({
      ...rec,
      isSidechain: true,
      agentId: name,
      sessionId: session,
      cwd: f.proj,
      timestamp: time,
    })),
  );
}

// The R75-18 log: two records of msg_a (200 tokens once) and one of msg_b (15 tokens), over 1 minute.
function claudeReviewerOneMinute(f, folder = f.dir) {
  const first = usage(100, 20, 30, 50);
  claudeAgent(f, 'good', [
    prompt(at(31), `Review this input folder: ${folder}`),
    reply(at(31, 20), 'msg_a', first, [{ type: 'text', text: 'I read the transcript.' }]),
    reply(at(31, 40), 'msg_a', first, [{ type: 'tool_use', id: 'toolu_1', name: 'Write', input: {} }]),
    reply(at(32), 'msg_b', usage(10, 0, 0, 5)),
  ]);
}

// ---- Copilot CLI reviewer logs ----

// The `task` call and the `subagent.started` record that open one subagent.
function launch(time, { call, agent, folder, agentType = 'skill-reviewer' }) {
  const text = `Review this input folder: ${folder}`;
  return [
    { type: 'tool.execution_start', time, data: { toolCallId: call, toolName: 'task', arguments: { agent_type: agentType, description: 'Deep Review', prompt: text } } },
    { type: 'subagent.started', time, agentId: agent, data: { toolCallId: call, agentName: agentType } },
    { type: 'user.message', time, agentId: agent, data: { content: text } },
  ];
}

const spent = (time, agentId, inputTokens, outputTokens) => ({
  type: 'session.usage_record',
  time,
  ...(agentId ? { agentId } : {}),
  data: { usage: { inputTokens, outputTokens } },
});

// The events.jsonl of one skill-review run; records are written in time order.
function copilotRun(f, session, records) {
  const ordered = [...records].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const all = [{ type: 'session.start', time: ordered[0].time, data: { sessionId: session, context: { cwd: f.proj } } }, ...ordered];
  putJsonl(
    join(f.copilot, 'session-state', session, 'events.jsonl'),
    all.map(({ time, ...rec }, i) => ({ ...rec, id: `r${i + 1}`, timestamp: time, parentId: null })),
  );
}

// The R75-20 records: 1000+200 and 300+40 tokens over 3 minutes.
function copilotReviewerThreeMinutes(folder) {
  return [
    ...launch(at(31), { call: 'call-good', agent: 'agent-good', folder }),
    spent(at(32), 'agent-good', 1000, 200),
    spent(at(34), 'agent-good', 300, 40),
    { type: 'subagent.completed', time: at(34), agentId: 'agent-good', data: { toolCallId: 'call-good', agentName: 'skill-reviewer' } },
  ];
}

// ---- Scenarios ----

test('[R75-18] a Claude Code reviewer log sums each message.id once and its minutes', () => {
  withFixture(makeFixture, (f) => {
    // The prompt names the folder with forward slashes.
    claudeReviewerOneMinute(f, f.dir.replaceAll('\\', '/'));
    assertSpend(draftOf(f), 'Spend: 215 tokens, 1 minutes');
  });
});

test('[R75-19] a later turn adds its tokens and the wait before its prompt adds no minutes', () => {
  // Claude Code: turn 1 runs 13:31-13:34 with a tool result inside it; the next prompt comes at 13:44.
  withFixture(makeFixture, (f) => {
    claudeAgent(f, 'good', [
      prompt(at(31), `Review this input folder: ${f.dir}`),
      reply(at(32), 'msg_a', usage(100, 20, 30, 50), [{ type: 'tool_use', id: 'toolu_1', name: 'Read', input: {} }]),
      prompt(at(33), [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'the transcript' }]),
      reply(at(34), 'msg_b', usage(10, 0, 0, 5)),
      prompt(at(44), 'Why is that a problem?'),
      reply(at(45), 'msg_c', usage(1000, 0, 0, 300)),
    ]);
    // 200 + 15 + 1300 tokens; 3 + 1 minutes.
    assertSpend(draftOf(f), 'Spend: 1515 tokens, 4 minutes');
  });
  // Copilot CLI: the same two turns of one agent.
  withFixture(makeFixture, (f) => {
    copilotRun(f, 'review-copilot', [
      ...launch(at(31), { call: 'call-good', agent: 'agent-good', folder: f.dir }),
      { type: 'tool.execution_start', time: at(32), agentId: 'agent-good', data: { toolCallId: 'call-read', toolName: 'view', arguments: {} } },
      { type: 'tool.execution_complete', time: at(33), agentId: 'agent-good', data: { toolCallId: 'call-read', success: true, result: { content: 'the transcript' } } },
      spent(at(34), 'agent-good', 1000, 200),
      { type: 'user.message', time: at(44), agentId: 'agent-good', data: { content: 'Why is that a problem?' } },
      spent(at(45), 'agent-good', 300, 40),
    ]);
    assertSpend(draftOf(f), 'Spend: 1540 tokens, 4 minutes');
  });
});

test('[R75-20] a Copilot CLI skill-reviewer task sums its usage records and its minutes', () => {
  withFixture(makeFixture, (f) => {
    copilotRun(f, 'review-copilot', [
      // The prompt names the folder in another letter case.
      ...copilotReviewerThreeMinutes(f.dir.toUpperCase()),
      // The main agent's own usage has no agentId.
      spent(at(40), null, 50000, 5000),
    ]);
    assertSpend(draftOf(f), 'Spend: 1540 tokens, 3 minutes');
  });
});

test('[R75-21] other agents, other folders, and reviewers older than the input folder are not counted', () => {
  withFixture(makeFixture, (f) => {
    const other = join(f.root, 'other', 'input');
    const named = (folder) => `Review this input folder: ${folder}`;
    // Counted: 215 tokens over 1 minute.
    claudeReviewerOneMinute(f);
    claudeAgent(f, 'coder', [prompt(at(35), named(f.dir)), reply(at(40), 'msg_coder', usage(7000, 0, 0, 0))], { agentType: 'coder' });
    claudeAgent(f, 'elsewhere', [prompt(at(35), named(other)), reply(at(42), 'msg_else', usage(80000, 0, 0, 0))]);
    // Starts 2 minutes before the input folder was made and goes on after it.
    claudeAgent(f, 'older', [prompt(at(28), named(f.dir)), reply(at(36), 'msg_old', usage(900000, 0, 0, 0))], { session: 'review-older' });

    // Counted: 1540 tokens over 3 minutes.
    copilotRun(f, 'review-copilot', [
      ...copilotReviewerThreeMinutes(f.dir),
      ...launch(at(35), { call: 'call-coder', agent: 'agent-coder', folder: f.dir, agentType: 'coder' }),
      spent(at(40), 'agent-coder', 3000000, 0),
      ...launch(at(35), { call: 'call-else', agent: 'agent-else', folder: other }),
      spent(at(42), 'agent-else', 40000000, 0),
    ]);
    copilotRun(f, 'review-copilot-older', [
      ...launch(at(28), { call: 'call-old', agent: 'agent-old', folder: f.dir }),
      spent(at(36), 'agent-old', 500000000, 0),
    ]);

    assertSpend(draftOf(f), 'Spend: 1755 tokens, 4 minutes');
  });
});

test('[R75-22] with no reviewer log the spend is unknown and a notice says why (failure)', () => {
  withFixture(makeFixture, (f) => {
    const lines = draftOf(f);
    assert.deepEqual(spendLines(lines), ['Spend: unknown']);
    assert.ok(notices(lines).includes(MISSING), lines.join('\n'));
  });
});

test('[R75-23] review-input records when it made the input folder', () => {
  withFixture(makeRoot, (f) => {
    const res = f.cli(['review-input', 'incubate', 'copilot', 'conv-1', '--out', f.dir], {
      ...f.env,
      SKILL_REVIEW_NOW: '2026-11-30T14:00:00Z',
    });
    assert.equal(res.status, 0, res.output);
    const meta = JSON.parse(readFileSync(join(f.dir, 'meta.json'), 'utf8'));
    assert.equal(meta.createdAt, '2026-11-30T14:00:00.000Z');
  });
});

test('[R75-26] a line that is not JSON is skipped and a 20-minute gap adds no minutes', () => {
  withFixture(makeFixture, (f) => {
    // One turn: 13:31-13:32, then nothing until 13:52.
    claudeAgent(f, 'good', [
      prompt(at(31), `Review this input folder: ${f.dir}`),
      reply(at(32), 'msg_a', usage(100, 20, 30, 50), [{ type: 'text', text: 'I read the transcript.' }]),
      reply(at(52), 'msg_b', usage(10, 0, 0, 5)),
    ]);
    const log = join(f.claude, 'projects', 'Sched-folder', 'review-claude', 'subagents', 'agent-good.jsonl');
    const records = readFileSync(log, 'utf8').split('\n');
    // A cut-off line before the last record.
    records.splice(2, 0, '{"type":"assistant","message":{');
    writeFileSync(log, records.join('\n'));
    assertSpend(draftOf(f), 'Spend: 215 tokens, 1 minutes');
  });
});

test('[R75-27] a reviewer naming the folder with a "-2" suffix is not counted (boundary)', () => {
  // Claude Code.
  withFixture(makeFixture, (f) => {
    claudeReviewerOneMinute(f, `${f.dir}-2`);
    assert.deepEqual(spendLines(draftOf(f)), ['Spend: unknown']);
  });
  // Copilot CLI.
  withFixture(makeFixture, (f) => {
    copilotRun(f, 'review-copilot', copilotReviewerThreeMinutes(`${f.dir}-2`));
    assert.deepEqual(spendLines(draftOf(f)), ['Spend: unknown']);
  });
});

test('[Q-cost-visibility-01] the draft shows exactly one Spend line with tokens and minutes', () => {
  withFixture(makeFixture, (f) => {
    claudeAgent(f, 'good', [
      prompt(at(31), `Review this input folder: ${f.dir}`),
      reply(at(38), 'msg_a', usage(1200, 40000, 250000, 3800)),
    ]);
    const lines = draftOf(f);
    assert.equal(spendLines(lines).length, 1, lines.join('\n'));
    assert.match(spendLines(lines)[0], /^Spend: \d+ tokens, \d+ minutes$/);
  });
});
