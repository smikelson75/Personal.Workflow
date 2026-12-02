import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const OLD = '2026-11-29T09:00:00.000Z';
const SKILLS = ['brain-storm', 'conventional-commit', 'incubate', 'pull-work'];

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function v2Record(extra = {}) {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
    ...extra,
  };
}

// Fixture: Home Repo, Project Repo `Sched`, Copilot and Claude Code homes, one old skill-free
// filler Conversation per Harness so neither Harness reports a missing log.
function makeFixture({ record = v2Record(), claudeFiller = true } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p07s02-')));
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
  mkdirSync(f.copilot, { recursive: true });
  mkdirSync(f.claude, { recursive: true });
  for (const s of SKILLS) put(join(f.home, '.claude', 'skills', s, 'SKILL.md'), `# ${s}\n`);
  put(join(f.proj, 'README.md'), 'Sched\n');
  f.recordFile = join(f.home, 'skill-review', 'review-record.json');
  put(f.recordFile, typeof record === 'string' ? record : JSON.stringify(record, null, 2) + '\n');
  git(f.proj, 'add', '-A');
  git(f.proj, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');

  // skills: skill names, one per line starting at line 2.
  // types: {line: recordType} replaces that line's type. last: timestamp of the final record.
  f.copilotLog = (id, { cwd = f.proj, skills = [], total = 0, when = OLD, last = null, types = {} } = {}) => {
    const count = Math.max(total, 2 + skills.length);
    const out = [];
    for (let i = 1; i <= count; i++) {
      let type = i % 2 ? 'user.message' : 'assistant.message';
      let data = { content: 'x' };
      if (i === 1) {
        type = 'session.start';
        data = { sessionId: id, context: { cwd } };
      } else if (i - 2 < skills.length) {
        type = 'skill.invoked';
        data = { name: skills[i - 2] };
      }
      if (types[i]) type = types[i];
      out.push(JSON.stringify({ type, data, id: `e${i}`, timestamp: i === count && last ? last : when, parentId: null }));
    }
    put(join(f.copilot, 'session-state', id, 'events.jsonl'), out.join('\n') + '\n');
  };

  f.claudeLog = (id, { cwd = f.proj, skills = [], total = 0, when = OLD, last = null, types = {} } = {}) => {
    const count = Math.max(total, 2 + skills.length);
    const out = [];
    for (let i = 1; i <= count; i++) {
      let type = i === 1 ? 'system' : i % 2 ? 'user' : 'assistant';
      let message;
      if (i >= 2 && i - 2 < skills.length) {
        type = 'user';
        message = { role: 'user', content: `<command-name>/${skills[i - 2]}</command-name>` };
      } else if (type === 'user') message = { role: 'user', content: 'ok' };
      else if (type === 'assistant') message = { role: 'assistant', content: [{ type: 'text', text: 'done' }] };
      if (types[i]) type = types[i];
      const rec = { type, cwd, sessionId: id, timestamp: i === count && last ? last : when };
      if (message && !types[i]) rec.message = message;
      out.push(JSON.stringify(rec));
    }
    put(join(f.claude, 'projects', 'folder', `${id}.jsonl`), out.join('\n') + '\n');
  };

  f.copilotLog('filler-copilot');
  if (claudeFiller) f.claudeLog('filler-claude');

  f.status = () => ({ home: git(f.home, 'status', '--porcelain'), proj: git(f.proj, 'status', '--porcelain') });

  f.run = (args = [], { unsetHome = false } = {}) => {
    const env = {
      ...process.env,
      WORKFLOW_HOME: f.home,
      SKILL_REVIEW_COPILOT_HOME: f.copilot,
      SKILL_REVIEW_CLAUDE_HOME: f.claude,
      SKILL_REVIEW_NOW: NOW,
      TZ: 'UTC',
    };
    if (unsetHome) delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [CLI, 'pool', ...args], { cwd: f.proj, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return { status: res.status, stdout, lines: stdout.split(/\r?\n/).filter((l) => l !== '') };
  };

  f.cleanup = () => rmSync(root, { recursive: true, force: true });
  return f;
}

function recordBytes(f) {
  return readFileSync(f.recordFile);
}

test('[R52-23] pool lists each skill with a non-empty Pool in name order', () => {
  const f = makeFixture();
  try {
    f.copilotLog('b1', { skills: ['brain-storm'] });
    f.claudeLog('b2', { skills: ['brain-storm'] });
    f.copilotLog('i1', { skills: ['incubate'] });
    f.copilotLog('i2', { skills: ['incubate'] });
    f.claudeLog('i3', { skills: ['incubate'] });
    const res = f.run();
    assert.deepEqual(res.lines, ['brain-storm (2 in Pool)', 'incubate (3 in Pool)']);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R52-24] pool says nothing to review when no Conversation used a known skill', () => {
  const f = makeFixture();
  try {
    f.copilotLog('plain', { skills: ['not-a-known-skill'] });
    const res = f.run();
    assert.deepEqual(res.lines, ['skill-review: nothing to review']);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R52-25] pool <skill> says nothing to review for a known skill with no Conversation', () => {
  const f = makeFixture();
  try {
    f.copilotLog('p1', { skills: ['pull-work'] });
    const res = f.run(['incubate']);
    assert.deepEqual(res.lines, ['skill-review: nothing to review for incubate']);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R52-26] pool with a misspelled skill fails with unknown-skill and the known skills', () => {
  const f = makeFixture();
  try {
    f.copilotLog('p1', { skills: ['pull-work'] });
    const before = recordBytes(f);
    const res = f.run(['pul-work']);
    assert.equal(res.lines[0], 'skill-review failed: unknown-skill: pul-work');
    assert.equal(res.lines[1], 'known skills: brain-storm, conventional-commit, incubate, pull-work');
    assert.equal(res.lines.length, 2);
    assert.equal(res.status, 1);
    assert.ok(recordBytes(f).equals(before));
  } finally {
    f.cleanup();
  }
});

test('[R52-27] pool counts only Conversations whose cwd is inside the Project Repo', () => {
  const f = makeFixture();
  try {
    f.copilotLog('sibling', { cwd: join(f.root, 'Scheduler'), skills: ['pull-work'] });
    f.copilotLog('inside', { cwd: join(f.proj, 'src'), skills: ['pull-work'] });
    const res = f.run();
    assert.deepEqual(res.lines, ['pull-work (1 in Pool)']);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R52-28] pool lists a Language Add-on skill used in a Conversation', () => {
  const f = makeFixture();
  try {
    put(join(f.home, '.workflow-core', 'language-addons', 'node-javascript', 'vitest-javascript', 'SKILL.md'), '# vitest-javascript\n');
    f.copilotLog('v1', { skills: ['vitest-javascript'] });
    const res = f.run();
    assert.ok(res.lines.includes('vitest-javascript (1 in Pool)'), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R52-29] pool fails with records-unreadable for an unknown Review Record format', () => {
  const f = makeFixture({ record: '{"format":3}' });
  try {
    f.copilotLog('i1', { skills: ['incubate'] });
    const res = f.run(['incubate']);
    assert.deepEqual(res.lines, [`skill-review failed: records-unreadable: ${f.recordFile}`]);
    assert.equal(res.status, 1);
    assert.equal(readFileSync(f.recordFile, 'utf8'), '{"format":3}');
  } finally {
    f.cleanup();
  }
});

test('[R54-12] pool leaves a deep-marked Conversation out of the skill Pool', () => {
  const f = makeFixture({
    record: v2Record({ deep: { incubate: { 'Copilot CLI:i2': { date: '2026-11-10', path: 'summary.md' } } } }),
  });
  try {
    f.copilotLog('i1', { skills: ['incubate'] });
    f.copilotLog('i2', { skills: ['incubate'] });
    f.claudeLog('i3', { skills: ['incubate'] });
    const res = f.run();
    assert.ok(res.lines.includes('incubate (2 in Pool)'), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R54-13] a deep mark excludes only the marked skill, not other skills in the Conversation', () => {
  const f = makeFixture({
    record: v2Record({ deep: { 'pull-work': { 'Copilot CLI:m1': { date: '2026-11-10', path: 'summary.md' } } } }),
  });
  try {
    f.copilotLog('m1', { skills: ['pull-work', 'conventional-commit'] });
    const res = f.run();
    assert.ok(res.lines.includes('conventional-commit (1 in Pool)'), res.stdout);
    assert.ok(!res.lines.some((l) => l.startsWith('pull-work')), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R54-14] a deep-marked Conversation stays out of the Pool after its log grows', () => {
  const f = makeFixture({
    record: v2Record({ deep: { incubate: { 'Copilot CLI:d1': { date: '2026-11-01', path: 'summary.md' } } } }),
  });
  try {
    f.copilotLog('d1', { skills: ['incubate'], total: 50, when: '2026-11-20T08:00:00.000Z' });
    f.copilotLog('i2', { skills: ['incubate'] });
    const res = f.run();
    assert.ok(res.lines.includes('incubate (1 in Pool)'), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R54-15] a format 1 Review Record reads as an empty-deep record and stays byte-identical', () => {
  const observations = Array.from({ length: 12 }, (_, i) => ({
    id: `O${String(i + 1).padStart(2, '0')}`,
    part: 'incubate',
    state: 'watching',
    kind: 'rule adherence',
    label: null,
    side: null,
    area: null,
    outcome: 'part change',
    cause: null,
    model: null,
    fixType: 'clarified rule',
    fixReason: 'A check cannot find this.',
    description: `Observation ${i + 1}.`,
    cases: 1,
    chances: 0,
    changeCommit: null,
    follows: null,
  }));
  const f = makeFixture({
    record: {
      format: 1,
      conversations: { 'Copilot CLI:i1': { incubate: 5 }, 'Copilot CLI:i2': { incubate: 4 } },
      handoffs: [],
      observations,
      installs: [],
      nextObservation: 13,
    },
  });
  try {
    f.copilotLog('i1', { skills: ['incubate'] });
    f.copilotLog('i2', { skills: ['incubate'] });
    const before = recordBytes(f);
    const res = f.run();
    assert.ok(res.lines.includes('incubate (2 in Pool)'), res.stdout);
    assert.equal(res.status, 0);
    assert.ok(recordBytes(f).equals(before));
  } finally {
    f.cleanup();
  }
});

test('[R74-01] a Conversation idle 16 minutes is in the Pool and one idle 5 minutes is not', () => {
  const f = makeFixture();
  try {
    f.copilotLog('recent', { skills: ['incubate'], last: '2026-11-29T11:55:00.000Z' });
    f.copilotLog('idle', { skills: ['incubate'], last: '2026-11-29T11:44:00.000Z' });
    const res = f.run();
    assert.ok(res.lines.includes('incubate (1 in Pool)'), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R65-07] pool reports an unknown Claude Code record type before the skill lines', () => {
  const f = makeFixture();
  try {
    f.claudeLog('cc1', { skills: ['incubate'], total: 14, types: { 12: 'thinking_v9' } });
    const res = f.run();
    assert.deepEqual(res.lines, ['incubate (1 in Pool)']);
    assert.ok(!res.stdout.includes('unknown-record'), res.stdout);
    assert.ok(!res.stdout.includes('line 12'), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R65-08] pool notices a missing Claude Code log when only Copilot logs exist', () => {
  const f = makeFixture({ claudeFiller: false });
  try {
    f.copilotLog('i1', { skills: ['incubate'] });
    const poolFile = join(f.root, 'pool.json');
    const res = f.run(['incubate', '--out', poolFile]);
    assert.equal(res.lines[0], 'No Claude Code Conversation Log for this Project Repo.', res.stdout);
    assert.ok(!res.lines.some((l) => l.startsWith('notice:')), res.stdout);
    assert.ok(JSON.parse(readFileSync(poolFile, 'utf8')).notices.includes('notice: no-conversation-log: Claude Code'));
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R65-09] pool does not report record types added to the known lists', () => {
  const f = makeFixture();
  try {
    f.claudeLog('cc1', {
      skills: ['incubate'],
      total: 8,
      types: { 4: 'agent-setting', 5: 'api-request', 6: 'ai-title' },
    });
    f.copilotLog('cp1', {
      skills: ['incubate'],
      total: 8,
      types: { 4: 'session.resume', 5: 'model.response', 6: 'permission.requested' },
    });
    const res = f.run();
    assert.ok(res.lines.includes('incubate (2 in Pool)'), res.stdout);
    assert.ok(!res.lines.some((l) => l.includes('unknown-record')), res.stdout);
    assert.equal(res.status, 0);
  } finally {
    f.cleanup();
  }
});

test('[R59-11] pool notices an install version with no install record', () => {
  const manifest = JSON.stringify({ version: '7e8d9f0' });
  const without = makeFixture();
  const withRecord = makeFixture({
    record: v2Record({
      installs: [{ version: '7e8d9f0', source: 'local', at: '2026-11-20T10:00:00Z', contains: [] }],
    }),
  });
  try {
    for (const f of [without, withRecord]) {
      put(join(f.home, '.git', 'personal-workflow', 'manifest.json'), manifest);
      f.copilotLog('i1', { skills: ['incubate'] });
    }
    const a = without.run();
    assert.ok(!a.lines.some((l) => l.startsWith('notice:')), a.stdout);
    assert.ok(a.lines.includes('incubate (1 in Pool)'), a.stdout);
    assert.equal(a.status, 0);
    const poolFile = join(without.root, 'pool.json');
    without.run(['incubate', '--out', poolFile]);
    assert.ok(JSON.parse(readFileSync(poolFile, 'utf8')).notices.includes('notice: unrecorded-install: 7e8d9f0'));
    const b = withRecord.run();
    assert.ok(b.lines.includes('incubate (1 in Pool)'), b.stdout);
    assert.ok(!b.lines.some((l) => l.includes('unrecorded-install')), b.stdout);
    assert.equal(b.status, 0);
  } finally {
    without.cleanup();
    withRecord.cleanup();
  }
});

test('[R67-08] pool fails with home-layout-required when WORKFLOW_HOME is unset', () => {
  const f = makeFixture();
  try {
    f.copilotLog('i1', { skills: ['incubate'] });
    const before = f.status();
    const recordBefore = recordBytes(f);
    const res = f.run([], { unsetHome: true });
    assert.deepEqual(res.lines, ['skill-review failed: home-layout-required: start the Harness with the Launch Script']);
    assert.equal(res.status, 1);
    assert.deepEqual(f.status(), before);
    assert.ok(recordBytes(f).equals(recordBefore));
    assert.ok(!existsSync(join(f.home, 'skill-review', 'pool')));
  } finally {
    f.cleanup();
  }
});
