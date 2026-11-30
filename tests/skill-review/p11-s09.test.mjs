import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const INIT_DATE = '2026-11-01T09:00:00Z';
const WRITER_START = '2026-11-12T08:30:00Z';
// T: the committer time of the commit that holds the graduated incubation.
const T = '2026-11-12T09:00:00Z';
// The author time differs from T, so only the committer time lies near the shell call.
const AUTHOR_DATE = '2026-11-11T09:00:00Z';
const READER_START = '2026-11-20T10:00:00Z';
const WRITER_ID = 'b2000002-0000-4000-8000-000000000002';
const READER_ID = 'a1000001-0000-4000-8000-000000000001';
const ARTIFACT = '.workflow/incubations/idea.md';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// An ISO time `seconds` after `iso` (negative: before it).
function shift(iso, seconds) {
  return new Date(Date.parse(iso) + seconds * 1000).toISOString();
}

// A project holding a graduated incubation committed at time T, with empty log homes.
function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s09-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const outDir = join(root, 'out', 'input');
  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    TZ: 'UTC',
  };
  const git = (cwd, args, extraEnv = {}) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...env, ...extraEnv } });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}${res.stdout}`);
    return res.stdout;
  };
  const commit = (cwd, committerDate, authorDate, message) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message], {
      GIT_AUTHOR_DATE: authorDate,
      GIT_COMMITTER_DATE: committerDate,
    });
    return git(cwd, ['rev-parse', 'HEAD']).trim();
  };

  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, ['init', '-b', 'main']);
    git(dir, ['config', 'core.autocrlf', 'false']);
  }
  for (const skill of ['incubate', 'brain-storm', 'behavior-spec', 'work-planner', 'pull-work']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) commit(dir, INIT_DATE, INIT_DATE, 'init');
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });

  put(join(proj, ...ARTIFACT.split('/')), '# Idea\n\nStatus: graduated\n');
  const sha = commit(proj, T, AUTHOR_DATE, 'incubation');

  // rows: [timestamp, type, data]; session.start is line 1
  const copilotLog = (id, start, rows) => {
    const all = [[start, 'session.start', { sessionId: id, context: { cwd: proj } }], ...rows];
    const text = all
      .map(([timestamp, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: shift(timestamp, 0), parentId: null }))
      .join('\n');
    put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
  };
  // rows: [timestamp, type, content]
  const claudeLog = (id, rows) => {
    const text = rows
      .map(([timestamp, type, content], i) =>
        JSON.stringify({ type, uuid: `u${i + 1}`, sessionId: id, cwd: proj, timestamp: shift(timestamp, 0), message: { role: type, content } }),
      )
      .join('\n');
    put(join(claude, 'projects', 'p', `${id}.jsonl`), `${text}\n`);
  };

  // The later brain-storm Conversation that reads the incubation.
  copilotLog(READER_ID, READER_START, [
    [shift(READER_START, 10), 'user.message', { content: 'go' }],
    [shift(READER_START, 20), 'skill.invoked', { name: 'brain-storm' }],
    [shift(READER_START, 30), 'tool.execution_start', { toolCallId: 'c1', toolName: 'view', arguments: { path: join(proj, ...ARTIFACT.split('/')) } }],
    [shift(READER_START, 60), 'assistant.message', { content: 'done' }],
  ]);

  return {
    outDir,
    sha,
    copilotLog,
    claudeLog,
    reviewInput() {
      const res = spawnSync(process.execPath, [CLI, 'review-input', 'brain-storm', 'copilot', READER_ID, '--out', outDir], {
        cwd: proj, encoding: 'utf8', env,
      });
      return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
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

// The two records of one Copilot `powershell` call made at `time`.
function powershellRows(time, command) {
  return [
    [time, 'tool.execution_start', { toolCallId: 's1', toolName: 'powershell', arguments: { command } }],
    [shift(time, 1), 'tool.execution_complete', { toolCallId: 's1', success: true, result: { content: 'ok' } }],
  ];
}

// A Copilot writer Conversation: one `incubate` use holding one `powershell` call at `time`.
function copilotWriter(fx, time, command) {
  fx.copilotLog(WRITER_ID, WRITER_START, [
    [shift(WRITER_START, 10), 'skill.invoked', { name: 'incubate' }],
    ...powershellRows(time, command),
    [shift(time, 30), 'assistant.message', { content: 'done' }],
  ]);
}

test('[R55-68] a Copilot incubate use that only committed the incubation, 1 second before the commit time, is its writing end', () => {
  const fx = makeFixture();
  try {
    copilotWriter(fx, shift(T, -1), 'git commit -m x');
    const res = fx.reviewInput();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(fx.meta().handoffs, [{ writingSkill: 'incubate', artifact: ARTIFACT, commit: fx.sha }]);
  } finally {
    fx.cleanup();
  }
});

test('[R55-69] a Claude Code incubate use with a Bash add-and-commit call before the commit time is a writing end', () => {
  const fx = makeFixture();
  try {
    fx.claudeLog(WRITER_ID, [
      [shift(WRITER_START, 10), 'user', '<command-name>/incubate</command-name>'],
      [shift(T, -1), 'assistant', [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'git add f && git commit -m x' } }]],
      [shift(T, 1), 'user', [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'ok' }]],
      [shift(T, 30), 'assistant', [{ type: 'text', text: 'done' }]],
    ]);
    const res = fx.reviewInput();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(fx.meta().handoffs, [{ writingSkill: 'incubate', artifact: ARTIFACT, commit: fx.sha }]);
  } finally {
    fx.cleanup();
  }
});

test('[R55-70] a commit call 10 minutes before the commit time is no writing end', () => {
  const fx = makeFixture();
  try {
    copilotWriter(fx, shift(T, -600), 'git commit -m x');
    const res = fx.reviewInput();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(fx.meta().handoffs, []);
    assert.equal(existsSync(join(fx.outDir, 'handoffs')), false);
  } finally {
    fx.cleanup();
  }
});

test('[R55-71] a commit call inside a pull-work use is no writing end of the incubation', () => {
  const fx = makeFixture();
  try {
    // The same Conversation used `incubate` first; the commit call falls in the later `pull-work` use.
    fx.copilotLog(WRITER_ID, WRITER_START, [
      [shift(WRITER_START, 10), 'skill.invoked', { name: 'incubate' }],
      [shift(WRITER_START, 20), 'assistant.message', { content: 'explored' }],
      [shift(T, -30), 'skill.invoked', { name: 'pull-work' }],
      ...powershellRows(shift(T, -1), 'git commit -m x'),
      [shift(T, 30), 'assistant.message', { content: 'done' }],
    ]);
    const res = fx.reviewInput();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(fx.meta().handoffs, []);
    assert.equal(existsSync(join(fx.outDir, 'handoffs')), false);
  } finally {
    fx.cleanup();
  }
});

test('[R55-72] a git status call at the commit time with no commit call is no writing end', () => {
  const fx = makeFixture();
  try {
    copilotWriter(fx, T, 'git status');
    const res = fx.reviewInput();
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(fx.meta().handoffs, []);
    assert.equal(existsSync(join(fx.outDir, 'handoffs')), false);
  } finally {
    fx.cleanup();
  }
});
