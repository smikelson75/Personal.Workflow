import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const CLAUDE_ID = 'b5503bfa-1111-4222-8333-444455556666';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// Home Repo with a format 2 record, Project Repo, and a Pool of 5 incubate Conversations in both Harnesses.
function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s04-')));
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
  put(join(home, 'skill-review', 'review-record.json'), `${JSON.stringify({
    format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1,
  }, null, 2)}\n`);
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  };
  delete env.SKILL_REVIEW_RANDOM;

  // A Copilot CLI incubate Conversation; `extra` records follow the skill start.
  const copilotConv = (id, { day, request, tokens, extra = [] }) => {
    const ts = (t) => `${day}T${t}Z`;
    const rows = [
      ['session.start', { sessionId: id, context: { cwd: proj } }, ts('10:00:00')],
      ['user.message', { content: request }, ts('10:00:30')],
      ['skill.invoked', { name: 'incubate' }, ts('10:01:00')],
      ...extra.map((type) => [type, {}, ts('10:01:30')]),
      ['session.usage_record', { usage: { inputTokens: tokens, outputTokens: 0 } }, ts('10:02:00')],
      ['assistant.message', { content: 'ok' }, ts('10:30:00')],
    ];
    const text = rows
      .map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null }))
      .join('\n');
    put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
  };

  const claudeConv = (id, { day, request, tokens }) => {
    const rec = (r) => ({ cwd: proj, sessionId: id, ...r });
    const rows = [
      rec({ type: 'user', timestamp: `${day}T09:00:00.000Z`, message: { role: 'user', content: '<command-name>/incubate</command-name>' } }),
      rec({ type: 'user', timestamp: `${day}T09:00:30.000Z`, message: { role: 'user', content: request } }),
      rec({
        type: 'assistant',
        timestamp: `${day}T09:01:00.000Z`,
        message: {
          id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'ok' }],
          usage: { input_tokens: tokens, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 },
        },
      }),
    ];
    put(join(claude, 'projects', 'p', `${id}.jsonl`), `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
  };

  claudeConv(CLAUDE_ID, { day: '2026-11-22', request: 'explore an idea about pools', tokens: 9000 });
  copilotConv('cop00001-aaaa', { day: '2026-11-23', request: 'think about caches', tokens: 7000 });
  copilotConv('cop00002-bbbb', { day: '2026-11-24', request: 'think about queues', tokens: 5000 });
  copilotConv('cop00003-cccc', { day: '2026-11-25', request: 'think about locks', tokens: 3000 });
  copilotConv('cop00004-dddd', { day: '2026-11-26', request: 'think about trees', tokens: 1000 });

  const poolFile = join(root, 'out', 'pool.json');
  const exec = (args, extraEnv = {}) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, encoding: 'utf8', env: { ...env, ...extraEnv } });
    const stdout = res.stdout ?? '';
    return { status: res.status, stdout, lines: stdout.split(/\r?\n/).filter((l) => l !== '') };
  };
  return {
    poolFile,
    exec,
    copilotConv,
    runPool() {
      const res = exec(['pool', 'incubate', '--out', poolFile]);
      assert.equal(res.status, 0, `pool incubate must succeed: ${res.stdout}`);
      return res;
    },
    readText: () => readFileSync(poolFile, 'utf8'),
    readBytes: () => readFileSync(poolFile),
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

// Runs `pool`, then `pick <answer>`; returns the pool file before the pick and the pick result.
function poolThenPick(fx, answer, extraEnv) {
  fx.runPool();
  const before = JSON.parse(fx.readText());
  assert.equal(before.pool.length, 5, 'the Pool holds all 5 Conversations');
  const res = fx.exec(['pick', 'incubate', answer, '--pool', fx.poolFile], extraEnv);
  assert.equal(res.status, 0, res.stdout);
  return { before, res };
}

function assertPickedWritten(fx, before, picked) {
  const text = fx.readText();
  const after = JSON.parse(text);
  assert.deepEqual(after.picked, picked);
  assert.equal(after.skill, before.skill);
  assert.deepEqual(after.entries, before.entries);
  assert.deepEqual(after.pool, before.pool);
  assert.deepEqual(after.notices, before.notices);
  assert.equal(text, `${JSON.stringify(after, null, 2)}\n`, 'pool file is 2-space JSON with a trailing newline');
}

test('[R60-27] picking entry 2 records that Conversation in the pool file as picked from triage 2', () => {
  const fx = makeFixture();
  try {
    const { before, res } = poolThenPick(fx, '2');
    const { harness, id } = before.entries['2'];
    assert.deepEqual(res.lines, [`picked: ${harness} ${id}`]);
    assertPickedWritten(fx, before, { harness, id, from: 'triage 2' });
  } finally {
    fx.cleanup();
  }
});

test('[R60-28] picking entry 5 records that Conversation in the pool file as picked from tokens 5', () => {
  const fx = makeFixture();
  try {
    const { before, res } = poolThenPick(fx, '5');
    const { harness, id } = before.entries['5'];
    assert.deepEqual(res.lines, [`picked: ${harness} ${id}`]);
    assertPickedWritten(fx, before, { harness, id, from: 'tokens 5' });
  } finally {
    fx.cleanup();
  }
});

test('[R60-29] a random pick records the printed Conversation in the pool file as picked from random', () => {
  const fx = makeFixture();
  try {
    const { before, res } = poolThenPick(fx, 'r', { SKILL_REVIEW_RANDOM: '0' });
    const printed = /^picked: (Copilot CLI|Claude Code) (\S+) \(random\)$/.exec(res.lines[0] ?? '');
    assert.ok(printed, res.stdout);
    const [, harness, id] = printed;
    assert.deepEqual(res.lines, [`picked: ${harness} ${id} (random)`, `R. ${before.pool[0].text}`]);
    assertPickedWritten(fx, before, { harness, id, from: 'random' });
  } finally {
    fx.cleanup();
  }
});

test('[R52-39] answering none leaves the pool file bytes unchanged', () => {
  const fx = makeFixture();
  try {
    fx.runPool();
    const before = fx.readBytes();
    const res = fx.exec(['pick', 'incubate', 'none', '--pool', fx.poolFile]);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(res.lines, ['skill-review: no Conversation picked; nothing reviewed']);
    assert.ok(fx.readBytes().equals(before), 'pool file byte-identical');
  } finally {
    fx.cleanup();
  }
});

test('[R65-10] the pool file notices are exactly the notice lines that pool prints', () => {
  const fx = makeFixture();
  try {
    const id = 'cop00005-eeee';
    // The unknown record is line 4 of this Conversation Log.
    fx.copilotConv(id, { day: '2026-11-27', request: 'think about graphs', tokens: 500, extra: ['thinking_v9'] });
    const res = fx.runPool();
    assert.deepEqual(res.lines.filter((l) => l.startsWith('notice:')), [], res.stdout);
    assert.ok(!res.stdout.includes('unknown-record') && !res.stdout.includes('line 4'), res.stdout);
    const fileNotices = JSON.parse(fx.readText()).notices;
    assert.ok(!fileNotices.some((n) => n.includes('unknown-record') || n.includes('line 4')), JSON.stringify(fileNotices));
  } finally {
    fx.cleanup();
  }
});
