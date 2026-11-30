import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';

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

function reviewRecord({ deep = {} } = {}) {
  return { format: 2, deep, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
}

function makeFixture(record = reviewRecord()) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s26t-')));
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
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(record, null, 2) + '\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  const outDir = join(root, 'out', 'input');
  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
  };
  return {
    root, home, proj, claude, outDir, env,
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
    reviewInput(skill, harness, id, { envOverride = {}, dropEnv = [] } = {}) {
      const e = { ...env, ...envOverride };
      for (const k of dropEnv) delete e[k];
      const res = spawnSync(process.execPath, [CLI, 'review-input', skill, harness, id, '--out', outDir], { cwd: proj, encoding: 'utf8', env: e });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      return { status: res.status, lines, stdout: res.stdout ?? '' };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const idOf = (n) => `${n}0000000-0000-4000-8000-000000000001`;

// A small Copilot incubate Conversation plus extra rows.
function copilotConv(fx, id, rows = []) {
  fx.copilotLog(id, START, [
    [0, 'user.message', { content: 'explore an idea' }],
    [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
    ...rows,
    [3, 'assistant.message', { content: 'all done' }],
  ]);
}

test('[R75-28] a record that ends with a label and a quote keeps the later records (failure)', () => {
  const fx = makeFixture();
  try {
    const id = idOf('b1');
    copilotConv(fx, id, [
      [1, 'user.message', { content: 'export API_KEY="' }],
      [2, 'user.message', { content: 'KEEP-THIS-RECORD' }],
    ]);
    const res = fx.reviewInput('incubate', 'copilot', id);
    assert.equal(res.status, 0, res.stdout);
    const text = readFileSync(join(fx.outDir, 'transcript.md'), 'utf8');
    const lines = text.split(/\r?\n/);
    assert.ok(lines.some((l) => /^\[\d+\] 10:02:00 .*KEEP-THIS-RECORD/.test(l)), text);
    assert.ok(text.includes('export API_KEY="'), text);
  } finally {
    fx.cleanup();
  }
});
