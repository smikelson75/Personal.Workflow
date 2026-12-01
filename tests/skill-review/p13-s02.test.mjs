// P13 S02: pool entries and search candidates show `models:`, the main session's Model Settings in order of
// first use over the whole Conversation. Black box: the CLI as a child process over temporary Harness homes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T14:05:00Z';
const CLAUDE_ID = 'b5503bfa-1111-4222-8333-444455556666';
const COPILOT_ID = 'a1b2c3d4-0000-4000-8000-000000000001';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJsonl = (file, rows) => put(file, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const at = (minutes) => new Date(Date.parse(START) + minutes * 60000).toISOString();

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
}

function makeFixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s02-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const poolFile = join(root, 'out', 'pool.json');
  const dir = join(root, 'search');
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  put(join(home, 'skill-review', 'review-record.json'), `${JSON.stringify({
    format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1,
  }, null, 2)}\n`);
  put(join(proj, 'README.md'), 'proj\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    SKILL_REVIEW_NOW: NOW,
  };
  delete env.SKILL_REVIEW_RANDOM;
  delete env.SKILL_REVIEW_SOURCE;
  const run = (args, extra = {}) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, encoding: 'utf8', env: { ...env, ...extra } });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      stdout,
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };

  const claudeRecord = (minutes, extra) => ({ cwd: proj, sessionId: CLAUDE_ID, timestamp: at(minutes), ...extra });
  const claudeReply = (minutes, n, { model, effort, top = {} }) =>
    claudeRecord(minutes, {
      type: 'assistant',
      ...(effort === undefined ? {} : { effort }),
      ...top,
      message: {
        id: `msg_${n}`,
        role: 'assistant',
        ...(model === undefined ? {} : { model }),
        content: [{ type: 'text', text: 'ok' }],
        usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 },
      },
    });

  return {
    root,
    proj,
    dir,
    poolFile,
    run,
    // A Claude Code Conversation of /incubate; `replies` are { model, effort } main-session replies, 3 minutes apart.
    // `subagent` is { model, effort } for one subagent log file with its .meta.json.
    claudeConv(replies, { subagent } = {}) {
      const rows = [
        claudeRecord(0, {
          type: 'user',
          message: {
            role: 'user',
            content: '<command-message>incubate</command-message>\n<command-name>/incubate</command-name>\n<command-args>explore an idea</command-args>',
          },
        }),
        ...replies.map((r, i) => claudeReply((i + 1) * 3, i + 1, r)),
      ];
      putJsonl(join(claude, 'projects', 'p', `${CLAUDE_ID}.jsonl`), rows);
      if (subagent) {
        const sub = join(claude, 'projects', 'p', CLAUDE_ID, 'subagents');
        put(join(sub, 'agent-sub1.meta.json'), `${JSON.stringify({ agentType: 'general-purpose' })}\n`);
        putJsonl(join(sub, 'agent-sub1.jsonl'), [
          claudeRecord(4, { type: 'user', isSidechain: true, agentId: 'sub1', message: { role: 'user', content: 'look around' } }),
          claudeReply(5, 90, { ...subagent, top: { isSidechain: true, agentId: 'sub1' } }),
        ]);
      }
    },
    // A Copilot CLI Conversation; `rows` are [minutes, type, data, top-level extras] after the session.start.
    copilotConv(rows, startData = {}) {
      const all = [
        [0, 'session.start', { sessionId: COPILOT_ID, context: { cwd: proj }, ...startData }],
        [0, 'user.message', { content: 'explore an idea' }],
        [0, 'skill.invoked', { name: 'incubate' }],
        ...rows,
      ];
      putJsonl(
        join(copilot, 'session-state', COPILOT_ID, 'events.jsonl'),
        all.map(([m, type, data, top = {}], i) => ({ type, data, id: `e${i + 1}`, timestamp: at(m), parentId: null, ...top })),
      );
    },
    pool() {
      const res = run(['pool', 'incubate', '--out', poolFile]);
      assert.equal(res.status, 0, `pool incubate must succeed: ${res.output}`);
      return res;
    },
  };
}

const ent = (n) => (lines) => lines.find((l) => l.startsWith(`${n}. `));
const triage = ent(1);
const tokens = ent(4);
const claudeReplies = (...pairs) => pairs.map(([model, effort]) => ({ model, effort }));

// Asserts the Triage entry ends with `models: <expected>`.
function assertEnds(res, expected) {
  const line = triage(res.lines);
  assert.ok(line, `no Triage entry 1: ${res.output}`);
  assert.ok(line.endsWith(`, models: ${expected}`), `entry 1 must end with ", models: ${expected}": ${line}`);
}

test('[R74-13] sonnet, then opus, then sonnet again shows two Model Settings in the Triage and Tokens entries', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(
    ['claude-sonnet-5-5', 'medium'],
    ['claude-opus-5-5', 'high'],
    ['claude-sonnet-5-5', 'medium'],
  ));
  const res = fx.pool();
  assertEnds(res, 'sonnet-5.5/medium, opus-5.5/high');
  const line = tokens(res.lines);
  assert.ok(line, `no Tokens entry 4: ${res.output}`);
  assert.match(line, /after: none, models: sonnet-5\.5\/medium, opus-5\.5\/high, \S+ tokens/, line);
});

test('[R74-14] a Copilot CLI reply with a dated model and no reasoningEffort shows models: gpt-5.4-nano/unknown', (t) => {
  const fx = makeFixture(t);
  fx.copilotConv([
    [3, 'assistant.message', { content: 'ok', model: 'gpt-5.4-nano-2026-03-17' }],
    [6, 'assistant.message', { content: 'done', model: 'gpt-5.4-nano-2026-03-17' }],
  ]);
  assertEnds(fx.pool(), 'gpt-5.4-nano/unknown');
});

test('[R74-15] Copilot CLI session.start and session.model_change efforts pair with the replies that follow them', (t) => {
  const fx = makeFixture(t);
  fx.copilotConv(
    [
      [3, 'assistant.message', { content: 'ok', model: 'claude-sonnet-5.5' }],
      [4, 'session.model_change', { newModel: 'claude-opus-5.5', reasoningEffort: 'xhigh' }],
      [6, 'assistant.message', { content: 'done', model: 'claude-opus-5.5' }],
    ],
    { reasoningEffort: 'medium' },
  );
  assertEnds(fx.pool(), 'sonnet-5.5/medium, opus-5.5/xhigh');
});

test('[R74-16] an effort change alone adds a second Model Setting', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['claude-opus-5-5', 'medium'], ['claude-opus-5-5', 'high']));
  assertEnds(fx.pool(), 'opus-5.5/medium, opus-5.5/high');
});

test('[R74-17] a <synthetic> reply between two identical replies adds nothing', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['claude-opus-5-5', 'high'], ['<synthetic>', 'low'], ['claude-opus-5-5', 'high']));
  assertEnds(fx.pool(), 'opus-5.5/high');
});

test('[R74-18] a dated Claude model ID loses its prefix and date: haiku-4.5/low', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['claude-haiku-4-5-20251001', 'low'], ['claude-haiku-4-5-20251001', 'low']));
  assertEnds(fx.pool(), 'haiku-4.5/low');
});

test('[R74-19] a Claude Code subagent on another model is not shown', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['claude-opus-5-5', 'high'], ['claude-opus-5-5', 'high']), {
    subagent: { model: 'claude-haiku-5-5', effort: 'low' },
  });
  const res = fx.pool();
  assertEnds(res, 'opus-5.5/high');
  assert.ok(!res.stdout.includes('haiku'), res.output);
});

test('[R74-20] Copilot CLI records with an agentId on another model are not shown', (t) => {
  const fx = makeFixture(t);
  const sub = { agentId: 'agent-1' };
  fx.copilotConv(
    [
      [2, 'subagent.started', { toolCallId: 'call-1', agentName: 'general-purpose' }, sub],
      [3, 'assistant.message', { content: 'ok', model: 'claude-opus-5.5' }],
      [4, 'subagent.configured', { reasoningEffort: 'low' }, sub],
      [5, 'assistant.message', { content: 'sub', model: 'gemini-4-neon' }, sub],
      [6, 'assistant.message', { content: 'done', model: 'claude-opus-5.5' }],
    ],
    { reasoningEffort: 'high' },
  );
  const res = fx.pool();
  assertEnds(res, 'opus-5.5/high');
  assert.ok(!res.stdout.includes('gemini'), res.output);
});

test('[R74-21] a Claude Code reply with no effort field shows opus-5.5/unknown', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['claude-opus-5-5', undefined], ['claude-opus-5-5', undefined]));
  assertEnds(fx.pool(), 'opus-5.5/unknown');
});

test('[R74-22] a main session with no model reply shows models: unknown', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['<synthetic>', 'low'], ['<synthetic>', 'low']));
  assertEnds(fx.pool(), 'unknown');
});

test('[R74-23] pick R prints the random entry holding the Model Settings of the Conversation', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(
    ['claude-sonnet-5-5', 'medium'],
    ['claude-opus-5-5', 'high'],
    ['claude-sonnet-5-5', 'medium'],
  ));
  fx.pool();
  const res = fx.run(['pick', 'incubate', 'R', '--pool', fx.poolFile], { SKILL_REVIEW_RANDOM: '0' });
  assert.equal(res.status, 0, res.output);
  assert.equal(res.lines.length, 2, res.output);
  assert.equal(res.lines[0], `picked: Claude Code ${CLAUDE_ID} (random)`);
  const entry = getJson(fx.poolFile).pool[0].text;
  assert.equal(res.lines[1], `R. ${entry}`);
  assert.match(res.lines[1], /, models: sonnet-5\.5\/medium, opus-5\.5\/high$/, res.lines[1]);
});

test('[R79-18] a search candidate shows models: opus-5.5/high on its numbered line', (t) => {
  const fx = makeFixture(t);
  fx.claudeConv(claudeReplies(['claude-opus-5-5', 'high'], ['claude-opus-5-5', 'high']));
  const input = fx.run(['search-input', 'incubate', 'the assistant rewrote a page', '--out', fx.dir]);
  assert.equal(input.status, 0, `search-input must succeed: ${input.output}`);
  put(join(fx.dir, 'search-result.json'), `${JSON.stringify({ candidates: [{ ref: 'K1', reason: 'It explores an idea.' }] }, null, 2)}\n`);
  const res = fx.run(['search-show', fx.dir, '--out', fx.poolFile]);
  assert.equal(res.status, 0, res.output);
  const line = res.lines.find((l) => l.startsWith('1. '));
  assert.ok(line, res.output);
  assert.ok(line.endsWith(', models: opus-5.5/high'), line);
});
