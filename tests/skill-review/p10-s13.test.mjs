import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';
const ID = 'a1300000-0000-4000-8000-000000000001';
const KEEP = 'keep this file\n';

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

// A Home Repo, a Project Repo, one Copilot incubate Conversation, and an existing
// --out folder <D> that holds keep.txt and the given meta.json text.
function makeFixture(metaText) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s13-')));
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
  const record = { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
  put(join(home, 'skill-review', 'review-record.json'), `${JSON.stringify(record, null, 2)}\n`);
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });

  const rows = [
    [0, 'session.start', { sessionId: ID, context: { cwd: proj } }],
    [0, 'user.message', { content: 'explore an idea' }],
    [0, 'skill.invoked', { name: 'incubate', content: '# incubate\n\nSkill body.' }],
    [3, 'assistant.message', { content: 'all done' }],
  ];
  const log = rows
    .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(START, min), parentId: null }))
    .join('\n');
  put(join(copilot, 'session-state', ID, 'events.jsonl'), `${log}\n`);

  const outDir = join(root, 'out', 'input');
  put(join(outDir, 'keep.txt'), KEEP);
  put(join(outDir, 'meta.json'), metaText);

  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
  };
  return {
    outDir,
    reviewInput() {
      const res = spawnSync(process.execPath, [CLI, 'review-input', 'incubate', 'copilot', ID, '--out', outDir], { cwd: proj, encoding: 'utf8', env });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      return { status: res.status, lines, stdout: res.stdout ?? '' };
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

// The command is refused and <D> holds exactly the two files it held, unchanged.
function assertRefused(metaText) {
  const fx = makeFixture(metaText);
  try {
    const res = fx.reviewInput();
    assert.deepEqual(res.lines, [`skill-review failed: out-not-empty: ${fx.outDir}`], res.stdout);
    assert.equal(res.status, 1, res.stdout);
    assert.ok(existsSync(join(fx.outDir, 'keep.txt')), 'keep.txt stays');
    assert.equal(readFileSync(join(fx.outDir, 'keep.txt'), 'utf8'), KEEP);
    assert.deepEqual(readdirSync(fx.outDir).sort(), ['keep.txt', 'meta.json']);
    assert.equal(readFileSync(join(fx.outDir, 'meta.json'), 'utf8'), metaText);
  } finally {
    fx.cleanup();
  }
}

test('[R63-07] a non-empty --out folder whose meta.json is {"name": "app"} is refused and keep.txt stays (failure)', () => {
  assertRefused('{"name": "app"}\n');
});

test('[R63-08] a non-empty --out folder whose meta.json is not JSON is refused and keep.txt stays (failure)', () => {
  assertRefused('name: app\n');
});

test('[R63-09] a folder whose meta.json holds string conversation and skill is replaced and keep.txt is gone', () => {
  const fx = makeFixture(`${JSON.stringify({ conversation: 'earlier-conversation', skill: 'brain-storm' })}\n`);
  try {
    const res = fx.reviewInput();
    assert.equal(res.status, 0, res.stdout);
    assert.ok(res.lines.includes(`skill-review: review input: ${fx.outDir}`), res.stdout);
    assert.ok(!existsSync(join(fx.outDir, 'keep.txt')), 'keep.txt is gone');
    const meta = JSON.parse(readFileSync(join(fx.outDir, 'meta.json'), 'utf8'));
    assert.equal(meta.conversation, ID);
    assert.equal(meta.skill, 'incubate');
    assert.ok(existsSync(join(fx.outDir, 'transcript.md')), 'a new input folder is written');
  } finally {
    fx.cleanup();
  }
});

test('[R63-12] a meta.json that is null, lacks conversation or skill, or holds a number for either is refused and keep.txt stays (failure)', () => {
  for (const meta of [
    null,
    { conversation: 'earlier-conversation' },
    { skill: 'brain-storm' },
    { conversation: 7, skill: 'brain-storm' },
    { conversation: 'earlier-conversation', skill: 7 },
  ]) {
    assertRefused(`${JSON.stringify(meta)}\n`);
  }
});
