import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const USER_TEXT = 'please keep the old layout';
// `<K>`: a label with no value after it.
const K = 'export API_KEY=';
const ARTIFACT = '.workflow/specs/sk-learn-spec.md';
// `<H>`: the Handoff of that artifact.
const H = `behavior-spec:${ARTIFACT}`;
const TRACE = { part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' };
const NEW = { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const jsonl = (records) => `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
const copilotRecords = (rows) => rows.map(([type, data, timestamp], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null }));

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// One valid What-went-wrong entry quoting `text`, traced to one new Cause.
const entry = (text) => ({
  behavior: 'The skill rewrote the file.',
  outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
  quotes: [{ time: '09:15:10', text }],
  rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
  extraSpend: null,
  causes: [TRACE],
  area: [],
  change: 'Ask before rewriting.',
  kind: 'token cost',
});

// <home> with a format 2 record, <proj> folder `Sched`, and an input folder for Copilot Conversation `conv-1`.
// `handoff` adds a `behavior-spec` Conversation that wrote the artifact, found from the Harness logs.
function makeFixture({ opening = USER_TEXT, reply = 'I will rewrite the file now', wrong = [], handoffs = [], handoff = false }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s22-')));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.test',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.test',
  };

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2,
    deep: {},
    handoffs,
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
  });
  put(join(proj, 'README.md'), 'proj\n');
  if (handoff) put(join(proj, ARTIFACT), '# Behavior Spec\n\n## R1\n\nRooms can be shared between teams.\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(copilot, { recursive: true });
  mkdirSync(claude, { recursive: true });

  if (handoff) {
    put(
      join(copilot, 'session-state', 'conv-w', 'events.jsonl'),
      jsonl(
        copilotRecords([
          ['session.start', { sessionId: 'conv-w', context: { cwd: proj } }, '2026-11-28T09:00:00Z'],
          ['skill.invoked', { name: 'behavior-spec' }, '2026-11-28T09:00:10Z'],
          ['user.message', { content: 'write the spec' }, '2026-11-28T09:00:20Z'],
          ['tool.execution_start', { toolCallId: 'c1', toolName: 'create', arguments: { path: join(proj, ARTIFACT) } }, '2026-11-28T09:01:00Z'],
          ['tool.execution_complete', { toolCallId: 'c1', success: true, result: { content: 'created' } }, '2026-11-28T09:01:01Z'],
        ]),
      ),
    );
  }

  const log = join(root, 'log', 'events.jsonl');
  put(
    log,
    jsonl(
      copilotRecords([
        ['session.start', { sessionId: 'conv-1', context: { cwd: proj } }, '2026-11-29T09:14:00Z'],
        ['user.message', { content: opening }, '2026-11-29T09:14:03Z'],
        ['skill.invoked', { name: 'incubate', content: '# incubate\n' }, '2026-11-29T09:14:05Z'],
        ['assistant.message', { content: reply }, '2026-11-29T09:15:10Z'],
      ]),
    ),
  );
  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(dir, 'report.json'), { wentWrong: wrong, wentWell: [], notChecked: [], verdict: 'The review is complete.' });
  const poolFile = join(root, 'pool.json');
  const pool = (notices = []) => {
    putJson(poolFile, {
      skill: 'incubate',
      entries: {},
      pool: [],
      notices,
      picked: { harness: 'Copilot CLI', id: 'conv-1', from: 'triage 2' },
    });
    return poolFile;
  };

  const run = (command, ...extra) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...extra], { cwd: proj, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `${command} failed: exit ${res.status}\n${res.stdout}${res.stderr}`);
  };
  run('lock');
  putJson(join(dir, 'recheck-questions.json'), { asked: [], notAsked: [] });
  putJson(join(dir, 'matches.json'), { causes: wrong.length ? { 'W1.1': NEW } : {}, gaps: {} });

  return {
    run,
    pool,
    read: (name) => readFileSync(join(dir, name), 'utf8'),
    record: () => JSON.parse(readFileSync(join(home, 'skill-review', 'review-record.json'), 'utf8')),
    view: () => readFileSync(join(home, 'skill-review', 'ledger.md'), 'utf8'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function withFixture(options, body) {
  const f = makeFixture(options);
  try {
    body(f);
  } finally {
    f.cleanup();
  }
}

test('[R60-47] a quote that ends with a label keeps the whole locked report in the draft summary', () => {
  withFixture({ reply: K, wrong: [entry(K)] }, (f) => {
    const locked = f.read('locked-report.md');
    assert.ok(locked.includes(`"${K}"`), locked);
    f.run('observation-review');

    const summary = f.read('summary-draft.md').split('\n').filter((l) => !/^\s*- Ran on: /.test(l)).join('\n');
    assert.ok(summary.includes(`${locked}\n## Recheck`), summary);
  });
});

test('[R60-48] an opening request that ends with a label keeps the header lines', () => {
  withFixture({ opening: K }, (f) => {
    f.run('observation-review');

    const lines = f.read('summary-draft.md').split('\n');
    const at = lines.findIndex((l) => l.startsWith('Conversation:'));
    assert.ok(at >= 0, lines.join('\n'));
    assert.ok(lines[at].endsWith(`opening request "${K}"`), lines.join('\n'));
    assert.ok(lines[at + 2].startsWith('Picked from:'), lines.join('\n'));
    assert.equal(lines[at + 3], 'Skill version: c1c1c1c', lines.join('\n'));
  });
});

test('[R55-66] a Handoff artifact whose name starts with a key prefix is recorded as written', () => {
  withFixture({ handoff: true }, (f) => {
    f.run('observation-review', '--pool', f.pool());
    f.run('approve');

    const entries = f.record().handoffs.map(({ id, artifact, state }) => ({ id, artifact, state }));
    assert.deepEqual(entries, [{ id: H, artifact: ARTIFACT, state: 'pending' }]);
    assert.ok(f.view().includes(ARTIFACT), f.view());
  });
});

test('[R55-67] a stored pending Handoff with such a name is not recorded again', () => {
  const stored = {
    id: H,
    writingSkill: 'behavior-spec',
    usingSkill: 'work-planner',
    artifact: ARTIFACT,
    state: 'pending',
    writtenAt: '2026-11-28T09:01:00Z',
  };
  withFixture({ handoff: true, handoffs: [stored] }, (f) => {
    f.run('observation-review', '--pool', f.pool());
    f.run('approve');

    const { handoffs } = f.record();
    assert.equal(handoffs.filter((h) => h.id === H).length, 1, JSON.stringify(handoffs));
    assert.equal(handoffs.length, 1, JSON.stringify(handoffs));
  });
});

test('[R64-31] a prefixed key in any other path is still masked (failure)', () => {
  withFixture({}, (f) => {
    f.run('observation-review', '--pool', f.pool(['see notes/sk-test-9f8e7d6c5b4a']));

    const summary = f.read('summary-draft.md');
    assert.ok(summary.includes('see notes/[secret removed]'), summary);
    assert.ok(!summary.includes('sk-test-9f8e7d6c5b4a'), summary);
  });
});
