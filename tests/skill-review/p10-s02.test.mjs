import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const OLD = '2026-11-29T09:00:00.000Z';
const USAGE_LINE = 'skill-review failed: usage: skill-review <command>\n';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function commitAll(repo) {
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
}

// Fixture: Home Repo and Project Repo `Sched`, both clean git repos, and one finished Copilot CLI
// Conversation in the Project Repo that used `incubate`, so only the command itself is at fault.
function makeFixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s02-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const f = {
    root,
    home: join(root, 'home'),
    proj: join(root, 'Sched'),
    copilot: join(root, 'copilot'),
    claude: join(root, 'claude'),
  };
  for (const d of [f.home, f.proj]) {
    mkdirSync(d, { recursive: true });
    git(d, 'init', '-b', 'main');
    git(d, 'config', 'core.autocrlf', 'false');
  }
  mkdirSync(f.claude, { recursive: true });
  put(join(f.home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  put(join(f.proj, 'README.md'), 'Sched\n');
  commitAll(f.home);
  commitAll(f.proj);

  const records = [
    { type: 'session.start', data: { sessionId: 'conv-1', context: { cwd: f.proj } } },
    { type: 'skill.invoked', data: { name: 'incubate' } },
    { type: 'user.message', data: { content: 'Incubate this idea.' } },
    { type: 'assistant.message', data: { content: 'Done.' } },
  ];
  put(
    join(f.copilot, 'session-state', 'conv-1', 'events.jsonl'),
    records.map((r, i) => JSON.stringify({ ...r, id: `e${i + 1}`, timestamp: OLD, parentId: null })).join('\n') + '\n',
  );

  f.status = () => ({ home: git(f.home, 'status', '--porcelain'), proj: git(f.proj, 'status', '--porcelain') });

  f.run = (args) => {
    const env = {
      ...process.env,
      WORKFLOW_HOME: f.home,
      SKILL_REVIEW_COPILOT_HOME: f.copilot,
      SKILL_REVIEW_CLAUDE_HOME: f.claude,
      SKILL_REVIEW_NOW: NOW,
      TZ: 'UTC',
    };
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: f.proj, env, encoding: 'utf8' });
    return { code: res.status, stdout: res.stdout, stderr: res.stderr };
  };

  return f;
}

function assertUsageFailure(f, args) {
  const label = `skill-review ${args.join(' ')}`.trim();
  const res = f.run(args);
  assert.equal(res.stdout, USAGE_LINE, `${label}: stdout\n${res.stderr}`);
  assert.equal(res.code, 1, `${label}: exit code`);
}

const CLEAN = { home: '', proj: '' };

test('[R52-36] prepare --out <file> fails with the usage line and writes nothing', (t) => {
  const f = makeFixture(t);
  const outFile = join(f.root, 'compact-record.json');
  assert.deepEqual(f.status(), CLEAN);

  assertUsageFailure(f, ['prepare', '--out', outFile]);

  assert.equal(existsSync(outFile), false, '<file> must not exist');
  assert.deepEqual(f.status(), CLEAN);
});

test('[R52-37] slice, finish, and commit each fail with the usage line', (t) => {
  const f = makeFixture(t);

  assertUsageFailure(f, ['slice', 'a', 'b', '1']);
  assertUsageFailure(f, ['finish', 'a', 'b']);
  assertUsageFailure(f, ['commit', 'a']);

  assert.deepEqual(f.status(), CLEAN);
});

test('[R52-38] no command and an unknown command each fail with the usage line', (t) => {
  const f = makeFixture(t);

  assertUsageFailure(f, []);
  assertUsageFailure(f, ['frobnicate']);

  assert.deepEqual(f.status(), CLEAN);
});
