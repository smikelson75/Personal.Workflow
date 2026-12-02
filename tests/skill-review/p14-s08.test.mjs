import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// ISO time `minutes` after `startIso`
function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

function reviewRecord({ deep = {}, causes = [], installs = [] } = {}) {
  return { format: 2, deep, handoffs: [], observations: [], causes, installs, nextObservation: 1, nextCause: 1 };
}

function makeFixture(record = reviewRecord()) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s08-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  for (const skill of ['brain-storm', 'conventional-commit', 'incubate', 'pull-work']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(record, null, 2) + '\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const outFile = join(root, 'out', 'pool.json');
  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
  };
  return {
    root, home, proj, claude, outFile,
    // rows: [minutes after start, type, data]; session.start is line 1
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    // rows: [minutes after start, record fields]; cwd and sessionId are added
    claudeLog(id, start, rows) {
      const text = rows
        .map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, min), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    claudeSubagent(id, name, start, rows) {
      const text = rows
        .map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(start, min), ...rec }))
        .join('\n');
      put(join(claude, 'projects', 'p', id, 'subagents', `${name}.jsonl`), `${text}\n`);
    },
    pool(skill = 'incubate') {
      const res = spawnSync(process.execPath, [CLI, 'pool', skill, '--out', outFile], { cwd: proj, encoding: 'utf8', env });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      return { status: res.status, lines, stdout: res.stdout ?? '', body: lines.filter((l) => !l.startsWith('notice:')) };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

// A Copilot Conversation of the skill, 6 active minutes unless extra rows change that.
function stdCopilot(fx, id, start, { request = 'explore an idea', tokens = [1000, 500], extra = [], skill = 'incubate' } = {}) {
  fx.copilotLog(id, start, [
    [0, 'user.message', { content: request }],
    [0, 'skill.invoked', { name: skill }],
    [3, 'assistant.message', { content: 'ok' }],
    [3, 'session.usage_record', { usage: { inputTokens: tokens[0], outputTokens: tokens[1] } }],
    ...extra,
    [6, 'assistant.message', { content: 'done' }],
  ]);
}

function claudeUsage(input, creation, read, output) {
  return { input_tokens: input, cache_creation_input_tokens: creation, cache_read_input_tokens: read, output_tokens: output };
}

// A Claude Code Conversation of the skill; the use starts at its first record.
function stdClaude(fx, id, start, { args = 'explore an idea', usage = claudeUsage(100, 200, 300, 400), extra = [], skill = 'incubate' } = {}) {
  fx.claudeLog(id, start, [
    [0, { type: 'user', message: { role: 'user', content: `<command-message>${skill}</command-message>\n<command-name>/${skill}</command-name>\n<command-args>${args}</command-args>` } }],
    [3, { type: 'assistant', message: { id: `msg_${id.slice(0, 8)}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }], usage } }],
    ...extra,
    [6, { type: 'assistant', message: { id: `msg_${id.slice(0, 8)}_b`, role: 'assistant', content: [{ type: 'text', text: 'done' }], usage: claudeUsage(0, 0, 0, 0) } }],
  ]);
}

const id8 = (id) => id.slice(0, 8);
const CORRECTED = 'The Developer corrected the assistant during this work.';

const INTERRUPT = '[Request interrupted by user]';
const interruptRow = (min, text = INTERRUPT) => [min, { type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }];
const typedRow = (min, text) => [min, { type: 'user', message: { role: 'user', content: text } }];
const assistantRow = (min, key) => [min, { type: 'assistant', message: { id: `msg_${key}`, role: 'assistant', content: [{ type: 'text', text: 'ok' }], usage: claudeUsage(0, 0, 0, 0) } }];
const skillStartRow = (min) => [min, { type: 'assistant', message: { id: 'msg_skill', role: 'assistant', content: [{ type: 'tool_use', id: 'tu1', name: 'Skill', input: { skill: 'incubate' } }], usage: claudeUsage(0, 0, 0, 0) } }];

// Triage section lines of the pool output (before the Tokens heading).
function triageOf(res, id) {
  const end = res.body.indexOf('Tokens');
  const triage = res.body.slice(0, end < 0 ? res.body.length : end);
  const i = triage.findIndex((l) => /^\d+\. /.test(l) && l.includes(id8(id)));
  return { entry: i < 0 ? undefined : triage[i], why: i < 0 ? undefined : triage[i + 1], rank: i < 0 ? undefined : triage[i].split('.')[0] };
}

// A newer plain Copilot Conversation so the Pool holds two.
function addPlain(fx) {
  stdCopilot(fx, '99999999-0000-4000-8000-000000000099', '2026-11-27T10:00:00Z', { request: 'plain request' });
}

test('[R111-04] a Copilot CLI abort with reason user_initiated gives the correction reason', () => {
  const fx = makeFixture();
  try {
    const id = '11100004-0000-4000-8000-000000000001';
    stdCopilot(fx, id, '2026-11-20T10:00:00Z', { extra: [[4, 'abort', { reason: 'user_initiated' }]] });
    addPlain(fx);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const t = triageOf(res, id);
    assert.equal(t.rank, '1', res.stdout);
    assert.equal(t.why, `   Why: ${CORRECTED}`, res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R111-05] a Claude Code interrupt user record gives the correction reason', () => {
  const fx = makeFixture();
  try {
    const id = '11100005-0000-4000-8000-000000000001';
    stdClaude(fx, id, '2026-11-20T10:00:00Z', { extra: [interruptRow(4)] });
    addPlain(fx);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const t = triageOf(res, id);
    assert.equal(t.rank, '1', res.stdout);
    assert.equal(t.why, `   Why: ${CORRECTED}`, res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R111-06] a Copilot CLI abort with reason timeout and no other signal is not the correction reason', () => {
  const fx = makeFixture();
  try {
    const id = '11100006-0000-4000-8000-000000000001';
    stdCopilot(fx, id, '2026-11-20T10:00:00Z', { extra: [[4, 'abort', { reason: 'timeout' }]] });
    addPlain(fx);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const t = triageOf(res, id);
    assert.ok(t.entry, res.stdout);
    assert.ok(t.why && t.why.startsWith('   Why: '), res.stdout);
    assert.notEqual(t.why, `   Why: ${CORRECTED}`, res.stdout);
    assert.ok(!res.stdout.includes(CORRECTED), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R111-07] a first interrupt user record is not the opening request; the next typed message is', () => {
  const fx = makeFixture();
  try {
    const id = '11100007-0000-4000-8000-000000000001';
    fx.claudeLog(id, '2026-11-20T10:00:00Z', [
      skillStartRow(0),
      interruptRow(1),
      typedRow(2, 'Add the timer'),
      assistantRow(3, 'a'),
      assistantRow(6, 'b'),
    ]);
    addPlain(fx);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const entry = res.body.find((l) => /^\d+\. /.test(l) && l.includes(id8(id)));
    assert.ok(entry, res.stdout);
    assert.ok(entry.includes('"Add the timer"'), entry);
    assert.ok(!res.stdout.includes('Request interrupted'), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R112-04] a first compaction summary record is not the opening request and sets no correction signal', () => {
  const fx = makeFixture();
  try {
    const id = '11200004-0000-4000-8000-000000000001';
    fx.claudeLog(id, '2026-11-20T10:00:00Z', [
      skillStartRow(0),
      [1, { type: 'user', isCompactSummary: true, message: { role: 'user', content: 'No changes were made to the files; this session is being continued from an earlier one.' } }],
      typedRow(2, 'Add the timer'),
      assistantRow(3, 'a'),
      assistantRow(6, 'b'),
    ]);
    addPlain(fx);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const t = triageOf(res, id);
    assert.ok(t.entry, res.stdout);
    assert.ok(t.entry.includes('"Add the timer"'), t.entry);
    assert.ok(!res.stdout.includes('No changes were made'), res.stdout);
    assert.ok(t.why && t.why.startsWith('   Why: '), res.stdout);
    assert.notEqual(t.why, `   Why: ${CORRECTED}`, res.stdout);
  } finally {
    fx.cleanup();
  }
});
