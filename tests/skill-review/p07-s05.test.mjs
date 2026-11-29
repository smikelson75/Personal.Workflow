import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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

function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

// Fixture as S03: Home Repo with four skills and a format 2 record, Project Repo, Copilot home.
function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p07s05-')));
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
  const record = { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 };
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(record, null, 2) + '\n');
  put(join(proj, 'README.md'), 'proj\n');
  for (const dir of [home, proj]) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(join(claude, 'projects'), { recursive: true });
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
    outFile,
    // A Copilot incubate Conversation whose opening request is `request`.
    conversation(id, start, request) {
      const rows = [
        [0, 'session.start', { sessionId: id, context: { cwd: proj } }],
        [0, 'user.message', { content: request }],
        [0, 'skill.invoked', { name: 'incubate' }],
        [3, 'assistant.message', { content: 'ok' }],
        [3, 'session.usage_record', { usage: { inputTokens: 1000, outputTokens: 500 } }],
        [6, 'assistant.message', { content: 'done' }],
      ];
      const text = rows
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(start, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', id, 'events.jsonl'), `${text}\n`);
    },
    pool() {
      const res = spawnSync(process.execPath, [CLI, 'pool', 'incubate', '--out', outFile], { cwd: proj, encoding: 'utf8', env });
      const stdout = res.stdout ?? '';
      return { status: res.status, stdout, lines: stdout.split(/\r?\n/).filter((l) => l !== '') };
    },
    poolFileText() {
      return readFileSync(outFile, 'utf8');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const entryFor = (lines, id) => lines.find((l) => /^\d+\. /.test(l) && l.includes(id.slice(0, 8)));

test('[R64-07] a quoted value after a secret label is masked whole, quotes included', () => {
  const fx = makeFixture();
  try {
    const dq = '64070001-0000-4000-8000-000000000001';
    const sq = '64070002-0000-4000-8000-000000000002';
    fx.conversation(dq, '2026-11-26T10:00:00Z', 'set password="hunter2 now" and go');
    fx.conversation(sq, '2026-11-25T10:00:00Z', "export TOKEN='abc123xyz' then");
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const a = entryFor(res.lines, dq);
    const b = entryFor(res.lines, sq);
    assert.ok(a && b, res.stdout);
    assert.ok(a.includes('"set password=[secret removed] and go"'), a);
    assert.ok(b.includes('"export TOKEN=[secret removed] then"'), b);
    const poolFile = fx.poolFileText();
    for (const secret of ['hunter2', 'abc123xyz']) {
      assert.ok(!res.stdout.includes(secret), `${secret} on screen: ${res.stdout}`);
      assert.ok(!poolFile.includes(secret), `${secret} in pool file`);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R64-08] an unquoted value after a secret label is masked up to the next whitespace', () => {
  const fx = makeFixture();
  try {
    const id = '64080001-0000-4000-8000-000000000001';
    fx.conversation(id, '2026-11-26T10:00:00Z', 'password=ab;cd,ef&gh"ij rest');
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const entry = entryFor(res.lines, id);
    assert.ok(entry, res.stdout);
    assert.ok(entry.includes('"password=[secret removed] rest"'), entry);
    const poolFile = fx.poolFileText();
    for (const tail of ['cd,ef', 'gh"ij', 'gh\\"ij']) {
      assert.ok(!res.stdout.includes(tail), `${tail} on screen: ${res.stdout}`);
      assert.ok(!poolFile.includes(tail), `${tail} in pool file`);
    }
  } finally {
    fx.cleanup();
  }
});
