import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const AGENT = join(repoRoot, '.github', 'agents', 'skill-reviewer.agent.md');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';
const RULE = 'In `autopilot` mode, not stopping to ask the Developer is not a rule break by itself.';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const at = (startIso, minutes) => new Date(Date.parse(startIso) + minutes * 60000).toISOString();

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s11-')));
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
  put(join(home, '.workflow-core', 'user-interaction.md'), '# User interaction\n\nAsk one question at a time.\n');
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify({ format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 }, null, 2) + '\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const outDir = join(root, 'out', 'input');
  const env = { ...process.env, WORKFLOW_HOME: home, SKILL_REVIEW_NOW: NOW, SKILL_REVIEW_COPILOT_HOME: copilot, SKILL_REVIEW_CLAUDE_HOME: claude, TZ: 'UTC' };
  return {
    root, outDir,
    copilotLog(id, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all.map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(START, min), parentId: null })).join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    claudeLog(id, rows) {
      const text = rows.map(([min, rec]) => JSON.stringify({ cwd: proj, sessionId: id, timestamp: at(START, min), ...rec })).join('\n');
      put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
    },
    reviewInput(harness, id) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', 'incubate', harness, id, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      return { status: res.status, stdout: res.stdout ?? '' };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const rows = (extra) => [
  [0, 'user.message', { content: 'explore an idea' }],
  [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
  ...extra,
  [5, 'assistant.message', { content: 'all done' }],
];
const modeChange = (min, previousMode, newMode) => [min, 'session.mode_changed', { previousMode, newMode }];
const rulesFile = (fx) => join(fx.outDir, 'mode-rules.md');

test('[R113-06] a change to autopilot puts mode-rules.md in the input folder with the one rule line', () => {
  const fx = makeFixture();
  try {
    const id = 'c1000000-0000-4000-8000-000000000001';
    fx.copilotLog(id, rows([modeChange(1, 'interactive', 'autopilot')]));
    const res = fx.reviewInput('copilot', id);
    assert.equal(res.status, 0, res.stdout);
    assert.ok(existsSync(rulesFile(fx)), 'mode-rules.md exists');
    const lines = readFileSync(rulesFile(fx), 'utf8').split(/\r?\n/).filter((l) => l !== '');
    assert.deepEqual(lines, [RULE]);
  } finally {
    fx.cleanup();
  }
});

test('[R113-07] a Conversation with no mode change has no mode-rules.md', () => {
  const fx = makeFixture();
  try {
    const id = 'c2000000-0000-4000-8000-000000000001';
    fx.copilotLog(id, rows([]));
    const res = fx.reviewInput('copilot', id);
    assert.equal(res.status, 0, res.stdout);
    assert.ok(existsSync(join(fx.outDir, 'transcript.md')), 'input folder was written');
    assert.ok(!existsSync(rulesFile(fx)), 'mode-rules.md must not exist');
  } finally {
    fx.cleanup();
  }
});

test('[R113-08] only an autopilot -> interactive change still gives mode-rules.md', () => {
  const fx = makeFixture();
  try {
    const id = 'c3000000-0000-4000-8000-000000000001';
    fx.copilotLog(id, rows([modeChange(3, 'autopilot', 'interactive')]));
    const res = fx.reviewInput('copilot', id);
    assert.equal(res.status, 0, res.stdout);
    assert.ok(existsSync(rulesFile(fx)), 'mode-rules.md exists');
    const lines = readFileSync(rulesFile(fx), 'utf8').split(/\r?\n/).filter((l) => l !== '');
    assert.deepEqual(lines, [RULE]);
  } finally {
    fx.cleanup();
  }
});

test('[R113-09] a Claude Code Conversation has no mode-rules.md', () => {
  const fx = makeFixture();
  try {
    const id = 'c4000000-0000-4000-8000-000000000001';
    fx.claudeLog(id, [
      [0, { type: 'user', message: { role: 'user', content: '<command-name>/incubate</command-name>\n<command-args>explore an idea</command-args>' } }],
      [1, { type: 'assistant', message: { id: 'msg_1', role: 'assistant', model: 'claude-sonnet-5.5', content: [{ type: 'text', text: 'all done' }], usage: { input_tokens: 1, output_tokens: 1 } } }],
    ]);
    const res = fx.reviewInput('claude', id);
    assert.equal(res.status, 0, res.stdout);
    assert.ok(existsSync(join(fx.outDir, 'transcript.md')), 'input folder was written');
    assert.ok(!existsSync(rulesFile(fx)), 'mode-rules.md must not exist');
  } finally {
    fx.cleanup();
  }
});

test('[R113-10] the reviewer agent reads and applies mode-rules.md when the input folder holds it', () => {
  const lines = readFileSync(AGENT, 'utf8').split(/\r?\n/);
  assert.ok(lines.some((l) => l.includes('When the input folder holds `mode-rules.md`, read it and apply it.')), 'agent text holds the sentence');
});
