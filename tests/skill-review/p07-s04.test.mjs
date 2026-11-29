import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const OLD = '2026-11-26';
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

function makeFixture({ deep = {} } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p07s04-')));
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
  mkdirSync(copilot, { recursive: true });
  mkdirSync(claude, { recursive: true });
  const recordFile = join(home, 'skill-review', 'review-record.json');
  put(recordFile, `${JSON.stringify({
    format: 2, deep, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1,
  }, null, 2)}\n`);
  git(home, 'add', '-A');
  git(home, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  };
  delete env.SKILL_REVIEW_RANDOM;
  const poolFile = join(root, 'out', 'pool.json');
  const exec = (args, extraEnv = {}) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, encoding: 'utf8', env: { ...env, ...extraEnv } });
    return { status: res.status, lines: res.stdout.split(/\r?\n/).filter((l) => l !== ''), stdout: res.stdout };
  };
  return {
    root, home, proj, poolFile, recordFile, exec,
    // a Copilot CLI incubate Conversation; `day` is the date of every record, `time` the clock of the last record
    copilotConv(id, { request, tokens, day = OLD, time = '10:30:00' }) {
      const ts = (t) => `${day}T${t}Z`;
      const rows = [
        ['session.start', { sessionId: id, context: { cwd: proj } }, ts('10:00:00')],
        ['user.message', { content: request }, ts('10:00:30')],
        ['skill.invoked', { name: 'incubate' }, ts('10:01:00')],
        ['session.usage_record', { usage: { inputTokens: tokens, outputTokens: 0 } }, ts('10:02:00')],
        ['assistant.message', { content: 'ok' }, ts(time)],
      ];
      const text = rows
        .map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    claudeConv(id, { request, tokens }) {
      const rec = (r) => ({ cwd: proj, sessionId: id, ...r });
      const rows = [
        rec({ type: 'user', timestamp: `${OLD}T09:00:00.000Z`, message: { role: 'user', content: '<command-name>/incubate</command-name>' } }),
        rec({ type: 'user', timestamp: `${OLD}T09:00:30.000Z`, message: { role: 'user', content: request } }),
        rec({
          type: 'assistant',
          timestamp: `${OLD}T09:01:00.000Z`,
          message: {
            id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'ok' }],
            usage: { input_tokens: tokens, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 },
          },
        }),
      ];
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
    },
    runPool() {
      const res = exec(['pool', 'incubate', '--out', poolFile]);
      assert.equal(res.status, 0, `pool incubate must succeed first: ${res.stdout}`);
      assert.ok(existsSync(poolFile), `pool file written: ${res.stdout}`);
      return res;
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function threeConversations(fx) {
  fx.claudeConv(CLAUDE_ID, { request: 'explore an idea about pools', tokens: 11800000 });
  fx.copilotConv('cop00001-aaaa', { request: 'think about caches', tokens: 2000 });
  fx.copilotConv('cop00002-bbbb', { request: 'think about queues', tokens: 1000 });
}

test('[R74-10] picking Tokens entry 4 names that Conversation with its Harness and full ID', () => {
  const fx = makeFixture();
  try {
    threeConversations(fx);
    fx.runPool();
    const res = fx.exec(['pick', 'incubate', '4', '--pool', fx.poolFile]);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(res.lines, [`picked: Claude Code ${CLAUDE_ID}`]);
  } finally {
    fx.cleanup();
  }
});

test('[R74-11] R picks the one eligible Conversation at any random value and repeats its entry text', () => {
  const fx = makeFixture({ deep: { incubate: { 'Copilot CLI:deep0001-dddd': { date: '2026-11-27', path: 'x.md' } } } });
  try {
    fx.copilotConv('elig0001-eeee', { request: 'explore an idea about pools', tokens: 5000 });
    fx.copilotConv('deep0001-dddd', { request: 'a deep one', tokens: 5000 });
    fx.copilotConv('runn0001-rrrr', { request: 'still running', tokens: 5000, day: '2026-11-29', time: '11:50:00' });
    fx.runPool();
    const pool = JSON.parse(readFileSync(fx.poolFile, 'utf8')).pool;
    assert.equal(pool.length, 1, 'pool holds only the eligible Conversation');
    assert.equal(pool[0].id, 'elig0001-eeee');
    for (const random of ['0', '0.5', '0.99']) {
      const res = fx.exec(['pick', 'incubate', 'R', '--pool', fx.poolFile], { SKILL_REVIEW_RANDOM: random });
      assert.equal(res.status, 0, res.stdout);
      assert.deepEqual(res.lines, ['picked: Copilot CLI elig0001-eeee (random)', `R. ${pool[0].text}`], `random ${random}`);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R52-30] answering none names no Conversation and changes nothing', () => {
  const fx = makeFixture();
  try {
    threeConversations(fx);
    fx.runPool();
    const recordBefore = readFileSync(fx.recordFile);
    const logBefore = git(fx.home, 'log', '--format=%H');
    const res = fx.exec(['pick', 'incubate', 'none', '--pool', fx.poolFile]);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(res.lines, ['skill-review: no Conversation picked; nothing reviewed']);
    assert.ok(readFileSync(fx.recordFile).equals(recordBefore), 'record file byte-identical');
    assert.equal(git(fx.home, 'log', '--format=%H'), logBefore, 'no new commit in the Home Repo');
    assert.equal(git(fx.home, 'status', '--porcelain'), '');
  } finally {
    fx.cleanup();
  }
});

test('[R74-12] an answer that is not a listed entry, R, or none is a bad-answer failure', () => {
  const fx = makeFixture();
  try {
    threeConversations(fx);
    fx.runPool();
    const res = fx.exec(['pick', 'incubate', '9', '--pool', fx.poolFile]);
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(res.lines, ['skill-review failed: bad-answer: 9']);
  } finally {
    fx.cleanup();
  }
});

test('[R52-31] a pool file for another skill, or none at the path, is a pool-missing failure', () => {
  const fx = makeFixture();
  try {
    threeConversations(fx);
    const other = join(fx.root, 'out', 'other-pool.json');
    put(other, JSON.stringify({
      skill: 'brain-storm',
      entries: { 1: { harness: 'Claude Code', id: CLAUDE_ID } },
      pool: [{ harness: 'Claude Code', id: CLAUDE_ID, text: 'x' }],
    }));
    const expected = ['skill-review failed: pool-missing: run pool incubate first'];
    const wrongSkill = fx.exec(['pick', 'incubate', '1', '--pool', other]);
    assert.equal(wrongSkill.status, 1, wrongSkill.stdout);
    assert.deepEqual(wrongSkill.lines, expected);
    const absent = fx.exec(['pick', 'incubate', '1', '--pool', join(fx.root, 'out', 'absent.json')]);
    assert.equal(absent.status, 1, absent.stdout);
    assert.deepEqual(absent.lines, expected);
  } finally {
    fx.cleanup();
  }
});
