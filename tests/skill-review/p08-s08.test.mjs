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

// Fixture as P07 S05: Home Repo with four skills and a format 2 record, Project Repo, Copilot home.
function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p08s08-')));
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

function check(request, id, quoted, leak) {
  const fx = makeFixture();
  try {
    fx.conversation(id, '2026-11-26T10:00:00Z', request);
    const res = fx.pool();
    assert.equal(res.status, 0, res.stdout);
    const entry = entryFor(res.lines, id);
    assert.ok(entry, res.stdout);
    assert.ok(entry.includes(quoted), entry);
    const poolFile = fx.poolFileText();
    // Check the raw fragment and its JSON-escaped form (the pool file is JSON).
    for (const form of [leak, JSON.stringify(leak).slice(1, -1)]) {
      assert.ok(!res.stdout.includes(form), `${form} on screen: ${res.stdout}`);
      assert.ok(!poolFile.includes(form), `${form} in pool file`);
    }
  } finally {
    fx.cleanup();
  }
}

test('[R64-13] a secret label followed by spaces masks the value after them', () => {
  check('use password=  hunter2 now', '64130001-0000-4000-8000-000000000001', '"use password=[secret removed] now"', 'hunter2');
});

test('[R64-14] a private-key block with no END line is masked to the end of the text', () => {
  check('key -----BEGIN RSA PRIVATE KEY----- MIIEabc more', '64140001-0000-4000-8000-000000000001', '"key [secret removed]"', 'MIIEabc');
});

test('[R64-15] an escaped-quote value holding a space is masked whole', () => {
  // The opening request holds a literal backslash before each double quote.
  check('set password=\\"a b\\" then', '64150001-0000-4000-8000-000000000001', '"set password=[secret removed] then"', 'b\\"');
});
