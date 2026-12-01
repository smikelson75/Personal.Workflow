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
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p07s03-')));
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
const entryLines = (lines) => lines.filter((l) => /^(\d+|R)\. /.test(l));
const entryFor = (lines, id) => lines.find((l) => /^\d+\. /.test(l) && l.includes(id8(id)));
const textOf = (line) => line.replace(/^\d+\. /, '');

const CORRECTION_ROWS = [[4, 'user.message', { content: 'no, that is wrong' }]];
const FAILED_TOOLS = [
  [4, 'tool.execution_complete', { success: false, result: { content: 'boom' } }],
  [5, 'tool.execution_complete', { success: false, result: { content: 'boom' } }],
];

// 4 Copilot + 3 Claude eligible, plus one deep and one running Conversation.
function poolOfSeven() {
  const fx = makeFixture(
    reviewRecord({ deep: { incubate: { 'Copilot CLI:dee0dee0-0000-4000-8000-000000000009': { date: '2026-11-28', path: 'summary.md' } } } }),
  );
  const ids = {
    c1: 'c1000001-0000-4000-8000-000000000001',
    c2: 'c2000002-0000-4000-8000-000000000002',
    c3: 'c3000003-0000-4000-8000-000000000003',
    c4: 'c4000004-0000-4000-8000-000000000004',
    b1: 'b1000001-0000-4000-8000-000000000011',
    b2: 'b2000002-0000-4000-8000-000000000012',
    b3: 'b3000003-0000-4000-8000-000000000013',
    deep: 'dee0dee0-0000-4000-8000-000000000009',
    running: '7a77ed00-0000-4000-8000-000000000008',
  };
  stdCopilot(fx, ids.c1, '2026-11-20T10:00:00Z', { request: 'first request', tokens: [9000, 1000], extra: CORRECTION_ROWS });
  stdCopilot(fx, ids.c2, '2026-11-21T10:00:00Z', { request: 'second request', tokens: [8000, 1000] });
  stdCopilot(fx, ids.c3, '2026-11-22T10:00:00Z', { request: 'third request', tokens: [7000, 1000] });
  stdCopilot(fx, ids.c4, '2026-11-23T10:00:00Z', { request: 'fourth request', tokens: [6000, 1000] });
  stdClaude(fx, ids.b1, '2026-11-24T10:00:00Z', { args: 'fifth request', usage: claudeUsage(1000, 1000, 1000, 1000) });
  stdClaude(fx, ids.b2, '2026-11-25T10:00:00Z', { args: 'sixth request', usage: claudeUsage(2000, 1000, 1000, 1000) });
  stdClaude(fx, ids.b3, '2026-11-26T10:00:00Z', { args: 'seventh request', usage: claudeUsage(3000, 1000, 1000, 1000) });
  stdCopilot(fx, ids.deep, '2026-11-27T10:00:00Z', { request: 'deep request' });
  // last record 5 minutes before NOW: running
  stdClaude(fx, ids.running, '2026-11-29T11:49:00Z', { args: 'running request' });
  return { fx, ids };
}

test('[R74-02] pool lists Triage entries 1-3 with a Why line, Tokens entries 4-6, the random line, and the pool file', () => {
  const { fx, ids } = poolOfSeven();
  try {
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    assert.equal(res.lines.length, 13, res.stdout);
    assert.equal(res.lines[0], 'Triage');
    for (const [i, n] of [[1, 1], [3, 2], [5, 3]]) {
      assert.match(res.lines[i], new RegExp(`^${n}\\. \\S`), res.stdout);
      assert.match(res.lines[i + 1], /^ {3}Why: \S/, res.stdout);
    }
    assert.equal(res.lines[7], 'Tokens');
    for (const [i, n] of [[8, 4], [9, 5], [10, 6]]) {
      assert.match(res.lines[i], new RegExp(`^${n}\\. \\S`), res.stdout);
    }
    assert.equal(res.lines[11], 'R. Random: one Conversation from the Pool of 7');
    assert.equal(res.lines[12], `skill-review: pool file: ${fx.outFile}`);
    assert.ok(!res.stdout.includes(id8(ids.deep)), 'deep Conversation is not shown');
    assert.ok(!res.stdout.includes(id8(ids.running)), 'running Conversation is not shown');
    assert.ok(existsSync(fx.outFile), 'pool file written');
    const poolFile = JSON.parse(readFileSync(fx.outFile, 'utf8'));
    assert.equal(poolFile.skill, 'incubate');
    assert.deepEqual(Object.keys(poolFile.entries).sort(), ['1', '2', '3', '4', '5', '6']);
    assert.equal(poolFile.pool.length, 7);
  } finally {
    fx.cleanup();
  }
});

test('[R74-03] a Copilot entry shows time, Harness, short ID, quoted opening request, active minutes, and after: none', () => {
  const fx = makeFixture();
  try {
    const id = 'a1b2c3d4-0000-4000-8000-000000000001';
    // 6 active minutes; 2,400 tokens
    stdCopilot(fx, id, '2026-11-26T14:05:00Z', { request: 'explore an idea about pools', tokens: [2000, 400] });
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const entry = '2026-11-26 14:05 Copilot CLI a1b2c3d4 "explore an idea about pools" - 6 min, after: none, models: unknown/unknown';
    assert.ok(res.body.includes(`1. ${entry}`), res.stdout);
    assert.ok(res.body.includes(`4. ${entry}, 2K tokens (also 1)`), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R74-04] a Claude Code Tokens entry counts a message once, adds subagent tokens, and shows (also n)', () => {
  const fx = makeFixture();
  try {
    const A = 'aaaa0001-0000-4000-8000-00000000000a';
    const B = 'bbbb0002-0000-4000-8000-00000000000b';
    const D = 'dddd0004-0000-4000-8000-00000000000d';
    const E = 'eeee0005-0000-4000-8000-00000000000e';
    const big = 'b5503bfa-0000-4000-8000-0000000000b5';
    // Triage: A (2 signals), B (1 signal, newer), b5503bfa (1 signal, older); D and E have none
    stdCopilot(fx, A, '2026-11-27T10:00:00Z', { tokens: [3000, 2000], extra: [...CORRECTION_ROWS, [5, 'tool.execution_complete', { success: false, result: { content: 'x' } }], [5, 'tool.execution_complete', { success: false, result: { content: 'x' } }]] });
    stdCopilot(fx, B, '2026-11-26T10:00:00Z', { tokens: [2500, 1500], extra: CORRECTION_ROWS });
    stdCopilot(fx, D, '2026-11-25T10:00:00Z', { tokens: [2000, 1000] });
    stdCopilot(fx, E, '2026-11-24T10:00:00Z', { tokens: [1000, 1000] });
    const start = '2026-11-23T10:00:00Z';
    const msg = (usage) => ({ type: 'assistant', message: { id: 'msg_same', role: 'assistant', content: [{ type: 'text', text: 'ok' }], usage } });
    const once = claudeUsage(100000, 200000, 4000000, 100000); // 4,400,000
    fx.claudeLog(big, start, [
      [0, { type: 'user', message: { role: 'user', content: '<command-name>/incubate</command-name>\n<command-args>big work</command-args>' } }],
      [2, msg(once)],
      [3, msg(once)],
      [4, { type: 'user', message: { role: 'user', content: 'no, stop that' } }],
      [6, { type: 'assistant', message: { id: 'msg_end', role: 'assistant', content: [{ type: 'text', text: 'done' }], usage: claudeUsage(0, 0, 0, 0) } }],
    ]);
    fx.claudeSubagent(big, 'agent-1', at(start, 3), [
      [0, { type: 'assistant', message: { id: 'msg_sub', role: 'assistant', content: [{ type: 'text', text: 'sub' }], usage: claudeUsage(400000, 1000000, 5800000, 200000) } }], // 7,400,000
    ]);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const third = res.body.find((l) => /^3\. /.test(l));
    const fourth = res.body.find((l) => /^4\. /.test(l));
    assert.ok(third && third.includes('b5503bfa'), `entry 3 is b5503bfa: ${res.stdout}`);
    assert.ok(fourth, res.stdout);
    assert.equal(fourth, `4. ${textOf(third)}, 11.8M tokens (also 3)`);
  } finally {
    fx.cleanup();
  }
});

test('[R74-05] active time sums gaps of at most 15 minutes and skips the idle gap', () => {
  const fx = makeFixture();
  try {
    const id = '05050505-0000-4000-8000-000000000005';
    fx.copilotLog(id, '2026-11-27T09:00:00Z', [
      [0, 'user.message', { content: 'long day' }],
      [0, 'skill.invoked', { name: 'incubate' }],
      [5, 'assistant.message', { content: 'a' }],
      [10, 'assistant.message', { content: 'b' }],
      [120, 'assistant.message', { content: 'c' }],
      [125, 'assistant.message', { content: 'd' }],
    ]);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const entry = entryFor(res.body, id);
    assert.ok(entry, res.stdout);
    assert.ok(entry.includes(' - 15 min, after: none'), entry);
  } finally {
    fx.cleanup();
  }
});

test('[R74-06] an entry whose Copilot log holds session.resume shows resumed; another does not', () => {
  const fx = makeFixture();
  try {
    const resumed = '06060606-0000-4000-8000-000000000006';
    const plain = '07070707-0000-4000-8000-000000000007';
    stdCopilot(fx, resumed, '2026-11-26T10:00:00Z', { extra: [[4, 'session.resume', {}]] });
    stdCopilot(fx, plain, '2026-11-25T10:00:00Z');
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const a = entryFor(res.body, resumed);
    const b = entryFor(res.body, plain);
    assert.ok(a && b, res.stdout);
    assert.match(a, / - \d+ min, resumed, after: none/);
    assert.ok(!b.includes('resumed'), b);
    assert.match(b, / - \d+ min, after: none/);
  } finally {
    fx.cleanup();
  }
});

test('[R74-07] after: lists Causes of the skill whose change an earlier install contained', () => {
  const record = reviewRecord({
    causes: [
      {
        id: 'C03', part: 'incubate', step: 'Ask', state: 'changed', impact: 'Medium', observations: [],
        changeCommit: 'abc1234', description: 'The skill asked twice.',
      },
    ],
    installs: [{ version: '1a2b3c4', source: 'abc1234', at: '2026-11-20T10:00:00.000Z', contains: ['abc1234'] }],
  });
  const fx = makeFixture(record);
  try {
    const later = '0a0a0a0a-0000-4000-8000-00000000000a';
    const earlier = '0b0b0b0b-0000-4000-8000-00000000000b';
    stdCopilot(fx, later, '2026-11-21T10:00:00Z');
    stdCopilot(fx, earlier, '2026-11-19T10:00:00Z');
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const a = entryFor(res.body, later);
    const b = entryFor(res.body, earlier);
    assert.ok(a && b, res.stdout);
    assert.ok(a.endsWith(', after: C03, models: unknown/unknown'), a);
    assert.ok(b.endsWith(', after: none, models: unknown/unknown'), b);
  } finally {
    fx.cleanup();
  }
});

test('[R74-08] a Pool of 2 fills Triage with 1-2 and Tokens with 4-5', () => {
  const fx = makeFixture();
  try {
    stdCopilot(fx, '08080801-0000-4000-8000-000000000001', '2026-11-26T10:00:00Z');
    stdCopilot(fx, '08080802-0000-4000-8000-000000000002', '2026-11-25T10:00:00Z');
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(entryLines(res.body).map((l) => l.split('.')[0]), ['1', '2', '4', '5', 'R']);
    const triage = res.body.indexOf('Triage');
    const tokens = res.body.indexOf('Tokens');
    assert.ok(triage >= 0 && tokens > triage, res.stdout);
    assert.ok(res.body.some((l) => l === 'R. Random: one Conversation from the Pool of 2'), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R74-09] a corrected Conversation is Triage entry 1 and every Why line is plain and short', () => {
  const fx = makeFixture();
  try {
    const target = '09090909-0000-4000-8000-000000000001';
    // oldest start, so only its signals can put it first
    stdCopilot(fx, target, '2026-11-20T10:00:00Z', { extra: [...CORRECTION_ROWS, ...FAILED_TOOLS] });
    stdCopilot(fx, '09090902-0000-4000-8000-000000000002', '2026-11-26T10:00:00Z');
    stdCopilot(fx, '09090903-0000-4000-8000-000000000003', '2026-11-25T10:00:00Z');
    stdCopilot(fx, '09090904-0000-4000-8000-000000000004', '2026-11-24T10:00:00Z');
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const first = res.body.findIndex((l) => /^1\. /.test(l));
    assert.ok(first >= 0 && res.body[first].includes('09090909'), res.stdout);
    assert.equal(res.body[first + 1], '   Why: The Developer corrected the assistant during this work.');
    const whys = res.body.filter((l) => l.startsWith('   Why: '));
    assert.equal(whys.length, 3, res.stdout);
    for (const why of whys) {
      const words = why.slice('   Why: '.length).trim().split(/\s+/);
      assert.ok(words.length <= 20, why);
      for (const banned of ['token', 'min', 'active', 'resumed']) {
        assert.ok(!why.toLowerCase().includes(banned), `${banned} in ${why}`);
      }
    }
  } finally {
    fx.cleanup();
  }
});

test('[R64-05] a secret in the opening request is masked on screen', () => {
  const fx = makeFixture();
  try {
    stdCopilot(fx, '64640501-0000-4000-8000-000000000001', '2026-11-26T10:00:00Z', {
      request: 'export OPENAI_KEY=sk-test-9f8e7d6c5b4a then rerun',
    });
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.body.some((l) => /^1\. /.test(l) && l.includes('"export OPENAI_KEY=[secret removed] then rerun"')), res.stdout);
    assert.ok(!res.stdout.includes('sk-test-9f8e7d6c5b4a'), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R64-06] a 40-word opening request is cut to its first 25 words and "..."', () => {
  const fx = makeFixture();
  try {
    const words = Array.from({ length: 40 }, (_, i) => `word${String(i + 1).padStart(2, '0')}`);
    stdCopilot(fx, '64640601-0000-4000-8000-000000000001', '2026-11-26T10:00:00Z', { request: words.join(' ') });
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const expected = `"${words.slice(0, 25).join(' ')}..."`;
    const entry = res.body.find((l) => /^1\. /.test(l));
    assert.ok(entry && entry.includes(expected), res.stdout);
    assert.ok(!res.stdout.includes('word26'), res.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[Q-recognition-pool] every numbered entry shows a time, a Harness, and a quoted opening request', () => {
  const { fx } = poolOfSeven();
  try {
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const numbered = res.body.filter((l) => /^\d+\. /.test(l));
    assert.equal(numbered.length, 6, res.stdout);
    for (const line of numbered) {
      assert.match(line, /^\d\. \d{4}-\d{2}-\d{2} \d{2}:\d{2} (Copilot CLI|Claude Code) .*"[^"]+"/, line);
    }
  } finally {
    fx.cleanup();
  }
});
