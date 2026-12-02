// P15 S03: a Claude Code left-out command (/model, /effort, /fast) and its reply is never a Pool entry's opening
// request. Black box: `skill-review pool incubate` as a child process over temporary Harness homes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T14:05:00Z';
const CLAUDE_ID = 'b5503bfa-1111-4222-8333-444455556666';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJsonl = (file, rows) => put(file, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const at = (minutes) => new Date(Date.parse(START) + minutes * 60000).toISOString();

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
}

const command = (name, args) =>
  `<command-name>/${name}</command-name>\n<command-message>${name}</command-message>${args === undefined ? '' : `\n<command-args>${args}</command-args>`}`;

// A Claude Code Conversation whose incubate use starts with a Skill tool call; `typed` are the user records
// (string contents) that follow, one minute apart, each followed by nothing else.
function makeFixture(t, typed) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p15s03-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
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
  const rec = (minutes, extra) => ({ cwd: proj, sessionId: CLAUDE_ID, timestamp: at(minutes), ...extra });
  const rows = [
    rec(0, {
      type: 'assistant',
      message: {
        id: 'msg_0',
        role: 'assistant',
        model: 'claude-sonnet-5-5',
        content: [{ type: 'tool_use', id: 'toolu_1', name: 'Skill', input: { skill: 'incubate' } }],
        usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 },
      },
    }),
    ...typed.map((content, i) => rec(i + 1, { type: 'user', message: { role: 'user', content } })),
    rec(typed.length + 1, {
      type: 'assistant',
      message: {
        id: 'msg_1',
        role: 'assistant',
        model: 'claude-sonnet-5-5',
        content: [{ type: 'text', text: 'ok' }],
        usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 },
      },
    }),
  ];
  putJsonl(join(claude, 'projects', 'p', `${CLAUDE_ID}.jsonl`), rows);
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
  const res = spawnSync(process.execPath, [CLI, 'pool', 'incubate', '--out', join(root, 'out', 'pool.json')], {
    cwd: proj, encoding: 'utf8', env,
  });
  const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
  const output = `exit ${res.status}\n${res.stdout ?? ''}${res.stderr ?? ''}`;
  assert.equal(res.status, 0, `pool incubate must succeed: ${output}`);
  const entry = lines.find((l) => /^1\. /.test(l));
  assert.ok(entry, `no Triage entry 1: ${output}`);
  return { entry, output };
}

test('[R105-15] a /model command with its reply is skipped and the next typed message is the opening request', (t) => {
  const { entry, output } = makeFixture(t, [
    command('model', 'haiku'),
    '<local-command-stdout>Set model to haiku</local-command-stdout>',
    'review the plan',
  ]);
  assert.ok(entry.includes('"review the plan"'), `opening request must be "review the plan": ${output}`);
  assert.ok(!entry.includes('/model'), `entry must not show the command: ${output}`);
});

test('[R105-16] an /effort command and its reply are skipped; the opening request is the next typed message', (t) => {
  const { entry, output } = makeFixture(t, [
    command('effort', 'high'),
    '<local-command-stdout>Set effort level to high</local-command-stdout>',
    'explore an idea',
  ]);
  assert.ok(entry.includes('"explore an idea"'), `opening request must be "explore an idea": ${output}`);
  assert.ok(!entry.includes('Set effort level'), `entry must not quote the reply: ${output}`);
  assert.ok(!entry.includes('/effort'), `entry must not show the command: ${output}`);
});

test('[R74-24] a /help command that is not left out stays the opening request (failure)', (t) => {
  const { entry, output } = makeFixture(t, [command('help'), 'explore an idea']);
  assert.ok(entry.includes('"/help"'), `opening request must be "/help": ${output}`);
});
