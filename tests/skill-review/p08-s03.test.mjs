import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const WRITER_START = '2026-11-10T09:00:00Z';
const V1_DATE = '2026-11-12T09:00:00Z';
const CONV_START = '2026-11-20T10:00:00Z';
const V2_DATE = '2026-11-25T09:00:00Z';
const READER_ID = 'a1000001-0000-4000-8000-000000000001';
const WRITER_ID = 'b2000002-0000-4000-8000-000000000002';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s03-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  for (const skill of ['incubate', 'brain-storm', 'behavior-spec', 'work-planner', 'pull-work']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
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
    root, home, proj, outDir,
    abs: (rel) => join(proj, ...rel.split('/')),
    commit(date, message) {
      git(proj, 'add', '-A');
      const res = spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message],
        { cwd: proj, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } },
      );
      assert.equal(res.status, 0, `commit failed: ${res.stderr}${res.stdout}`);
      return git(proj, 'rev-parse', 'HEAD').trim();
    },
    // rows: [minutes after start, type, data]; session.start is line 1
    copilotLog(id, start, rows) {
      const all = [[0, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
      const text = all
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    reviewInput(skill, id = READER_ID) {
      const res = spawnSync(process.execPath, [CLI, 'review-input', skill, 'copilot', id, '--out', outDir], {
        cwd: proj, encoding: 'utf8', env,
      });
      return { status: res.status, stdout: res.stdout ?? '' };
    },
    meta() {
      const file = join(outDir, 'meta.json');
      assert.ok(existsSync(file), 'meta.json written');
      return JSON.parse(readFileSync(file, 'utf8'));
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const skillRow = (name) => [1, 'skill.invoked', { name }];
const touchRow = (min, toolName, path) => [min, 'tool.execution_start', { toolName, arguments: { path } }];

// A Copilot Conversation of `skill` that writes each of `paths`.
function writerConv(fx, skill, paths) {
  fx.copilotLog(WRITER_ID, WRITER_START, [
    skillRow(skill),
    ...paths.map((p, i) => touchRow(2 + i, 'create', fx.abs(p))),
    [10, 'assistant.message', { content: 'done' }],
  ]);
}

// A Copilot Conversation of `skill` that reads each of `paths`.
function readerConv(fx, skill, paths) {
  fx.copilotLog(READER_ID, CONV_START, [
    [0, 'user.message', { content: 'go' }],
    skillRow(skill),
    ...paths.map((p, i) => touchRow(2 + i, 'view', fx.abs(p))),
    [10, 'assistant.message', { content: 'done' }],
  ]);
}

test('[R55-39] a Handoff artifact is given as committed before the Conversation started, with its commit in meta.json', () => {
  const fx = makeFixture();
  try {
    const rel = '.workflow/sessions/context-1.md';
    put(fx.abs(rel), '# Session\n\nStatus: final\n\nVERSION-ONE text\n');
    const v1 = fx.commit(V1_DATE, 'v1');
    put(fx.abs(rel), '# Session\n\nStatus: final\n\nVERSION-TWO text\n');
    fx.commit(V2_DATE, 'v2');
    writerConv(fx, 'brain-storm', [rel]);
    readerConv(fx, 'behavior-spec', [rel]);
    const res = fx.reviewInput('behavior-spec');
    assert.equal(res.status, 0, res.stdout);
    const file = join(fx.outDir, 'handoffs', 'brain-storm--.workflow__sessions__context-1.md');
    assert.ok(existsSync(file), `handoff file written: ${res.stdout}`);
    assert.equal(readFileSync(file, 'utf8'), '# Session\n\nStatus: final\n\nVERSION-ONE text\n');
    assert.deepEqual(fx.meta().handoffs, [{ writingSkill: 'brain-storm', artifact: rel, commit: v1 }]);
  } finally {
    fx.cleanup();
  }
});

test('[R55-40] a plan folder Handoff is given as a folder holding each .md file as committed', () => {
  const fx = makeFixture();
  try {
    const plan = '.workflow/plans/x/plan.md';
    const phase = '.workflow/plans/x/phase-01.md';
    put(fx.abs(plan), '# Plan X\n\nPLAN-BODY\n');
    put(fx.abs(phase), '# Phase 1\n\nPHASE-BODY\n');
    fx.commit(V1_DATE, 'plan');
    writerConv(fx, 'work-planner', [plan, phase]);
    readerConv(fx, 'pull-work', [plan]);
    const res = fx.reviewInput('pull-work');
    assert.equal(res.status, 0, res.stdout);
    const dir = join(fx.outDir, 'handoffs', 'work-planner--.workflow__plans__x');
    assert.ok(existsSync(dir), `handoff folder written: ${res.stdout}`);
    assert.deepEqual(readdirSync(dir).sort(), ['phase-01.md', 'plan.md']);
    assert.equal(readFileSync(join(dir, 'plan.md'), 'utf8'), '# Plan X\n\nPLAN-BODY\n');
    assert.equal(readFileSync(join(dir, 'phase-01.md'), 'utf8'), '# Phase 1\n\nPHASE-BODY\n');
  } finally {
    fx.cleanup();
  }
});

test('[R55-41] an incubate Conversation gets no Handoff artifacts', () => {
  const fx = makeFixture();
  try {
    const rel = '.workflow/incubations/idea.md';
    put(fx.abs(rel), '# Idea\n\nStatus: graduated\n');
    fx.commit(V1_DATE, 'idea');
    writerConv(fx, 'incubate', [rel]);
    readerConv(fx, 'incubate', [rel]);
    const res = fx.reviewInput('incubate');
    assert.equal(res.status, 0, res.stdout);
    assert.equal(existsSync(join(fx.outDir, 'handoffs')), false);
    assert.deepEqual(fx.meta().handoffs, []);
  } finally {
    fx.cleanup();
  }
});

test('[R55-42] a final Session that no skill use wrote is not a Handoff artifact', () => {
  const fx = makeFixture();
  try {
    const rel = '.workflow/sessions/context-1.md';
    put(fx.abs(rel), '# Session\n\nStatus: final\n');
    fx.commit(V1_DATE, 'session');
    readerConv(fx, 'behavior-spec', [rel]);
    const res = fx.reviewInput('behavior-spec');
    assert.equal(res.status, 0, res.stdout);
    assert.equal(existsSync(join(fx.outDir, 'handoffs')), false);
    assert.deepEqual(fx.meta().handoffs, []);
  } finally {
    fx.cleanup();
  }
});

test('[R55-43] a Handoff artifact the Conversation never read is not given', () => {
  const fx = makeFixture();
  try {
    const rel = '.workflow/sessions/context-1.md';
    put(fx.abs(rel), '# Session\n\nStatus: final\n');
    fx.commit(V1_DATE, 'session');
    writerConv(fx, 'brain-storm', [rel]);
    readerConv(fx, 'behavior-spec', []);
    const res = fx.reviewInput('behavior-spec');
    assert.equal(res.status, 0, res.stdout);
    assert.equal(existsSync(join(fx.outDir, 'handoffs')), false);
    assert.deepEqual(fx.meta().handoffs, []);
  } finally {
    fx.cleanup();
  }
});
