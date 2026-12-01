import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CONVERSATION = 'conv-1';
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const SECOND_ASSISTANT_TEXT = 'The old file is still there';
const SOURCE = 'fedcba9';
const VERSION = '1a2b3c4';
const INSTALL = { version: VERSION, source: SOURCE, at: '2026-11-28T10:00:00Z', contains: [] };

const TITLE = '# Skill Review - incubate - Sched - 2026-11-30 14:05';
const conversationLine = (request) =>
  `Conversation: Copilot CLI conv-1, started 2026-11-29 09:14, opening request "${request}"`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

// Every file under `root`, by relative path, with its bytes.
function snapshot(root, skip = []) {
  const out = {};
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      const name = relative(root, path).replaceAll('\\', '/');
      if (entry.isDirectory()) walk(path);
      else if (!skip.includes(name)) out[name] = readFileSync(path).toString('base64');
    }
  };
  walk(root);
  return out;
}

const pickedPool = (picked) => ({
  skill: 'incubate',
  entries: { 2: { harness: 'Copilot CLI', id: CONVERSATION } },
  pool: [{ harness: 'Copilot CLI', id: CONVERSATION, text: '2026-11-29 09:14 Copilot CLI conv-1' }],
  notices: [],
  ...(picked ? { picked } : {}),
});

// `<F>`: a format 2 Home Repo, the Project Repo `Sched`, and an input folder for the Copilot CLI
// Conversation `conv-1`, locked by the real `lock` command, with an empty Recheck and one new match.
// `manifest` is the installed workflow version, or null for no manifest file.
function makeFixture(t, { opening = USER_TEXT, skillVersion = 'c1c1c1c', manifest = VERSION, installs = [INSTALL] } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s05-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const log = join(root, 'log', 'events.jsonl');
  const poolFile = join(root, 'pool.json');
  const summaryFile = join(dir, 'summary-draft.md');
  const draftFile = join(dir, 'review-draft.json');
  for (const repo of [home, project]) {
    mkdirSync(repo, { recursive: true });
    const res = spawnSync('git', ['init', '-q'], { cwd: repo, encoding: 'utf8' });
    assert.equal(res.status, 0, `fixture: git init failed: ${res.stderr}`);
  }
  put(
    join(home, 'skill-review', 'review-record.json'),
    json({ format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs, nextObservation: 1, nextCause: 1 }),
  );
  if (manifest !== null) put(join(home, '.git', 'personal-workflow', 'manifest.json'), json({ version: manifest }));

  const record = (type, data, timestamp, i) => JSON.stringify({ type, data, id: `e${i}`, timestamp, parentId: null });
  put(
    log,
    [
      record('session.start', { sessionId: CONVERSATION, context: { cwd: project } }, '2026-11-29T09:14:00Z', 1),
      record('user.message', { content: opening }, '2026-11-29T09:14:03Z', 2),
      record('skill.invoked', { name: 'incubate', content: '# incubate' }, '2026-11-29T09:14:05Z', 3),
      record('assistant.message', { content: ASSISTANT_TEXT }, '2026-11-29T09:15:10Z', 4),
      record('user.message', { content: 'stop and show me the change first' }, '2026-11-29T09:16:00Z', 5),
      record('assistant.message', { content: SECOND_ASSISTANT_TEXT }, '2026-11-29T09:16:30Z', 6),
    ].join('\n') + '\n',
  );

  put(
    join(dir, 'meta.json'),
    json({
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: CONVERSATION,
      projectRoot: project,
      start: '2026-11-29T09:14:00Z',
      skillVersion,
      logFiles: [log],
      handoffs: [],
    }),
  );
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  put(
    join(dir, 'report.json'),
    json({
      wentWrong: [
        {
          behavior: 'The skill rewrote the file.',
          outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost and needed rework.' }],
          quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
          rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
          extraSpend: null,
          causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
          area: [],
          change: 'Ask before rewriting.',
          kind: 'rule adherence',
        },
      ],
      wentWell: [{ text: 'The old file was kept.', quote: { time: '09:16:30', text: SECOND_ASSISTANT_TEXT } }],
      notChecked: [],
      verdict: 'One problem was found.',
    }),
  );
  put(poolFile, json(pickedPool({ harness: 'Copilot CLI', id: CONVERSATION, from: 'triage 2' })));

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot'),
    SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
  });

  const cli = (command, ...args) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...args], { cwd: project, env, encoding: 'utf8' });
    return { status: res.status, lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''), stderr: res.stderr };
  };
  const must = (command, ...args) => {
    const res = cli(command, ...args);
    assert.equal(res.status, 0, `${command} failed: ${res.lines.join(' | ')} ${res.stderr}`);
    return res;
  };

  must('lock');
  must('recheck');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8')).asked, [], 'fixture: no Cause is asked');
  put(
    join(dir, 'matches.json'),
    json({
      causes: {
        'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' },
      },
      gaps: {},
    }),
  );

  const summary = () => {
    assert.ok(existsSync(summaryFile), 'no summary-draft.md');
    return readFileSync(summaryFile, 'utf8');
  };

  return {
    dir,
    home,
    project,
    log,
    poolFile,
    summaryFile,
    draftFile,
    cli,
    // Runs observation-review with the pool file, expects success, and returns the stdout lines.
    review: () => must('observation-review', '--pool', poolFile),
    must,
    summary,
    header: () => summary().split('\n').slice(0, 9),
    // Leaves drafts of an earlier run in the input folder.
    staleDrafts() {
      put(summaryFile, 'stale summary draft\n');
      put(draftFile, '{}\n');
    },
    // Runs observation-review and expects the one failure line, no draft file, and nothing else written.
    rejects(line) {
      const drafts = ['summary-draft.md', 'review-draft.json'];
      const before = { dir: snapshot(dir, drafts), home: snapshot(home), project: snapshot(project) };
      const res = cli('observation-review', '--pool', poolFile);
      assert.deepEqual(res.lines, [line]);
      assert.equal(res.status, 1);
      assert.equal(existsSync(summaryFile), false, 'summary-draft.md exists after the failure');
      assert.equal(existsSync(draftFile), false, 'review-draft.json exists after the failure');
      assert.deepEqual(snapshot(dir, drafts), before.dir, 'the input folder changed');
      assert.deepEqual(snapshot(home), before.home, 'the Home Repo changed');
      assert.deepEqual(snapshot(project), before.project, 'the Project Repo changed');
    },
  };
}

test('[R60-30] the draft Executive Summary starts with the eight header lines', (t) => {
  // The last install record of the manifest version names the source; a later one of another version does not.
  const f = makeFixture(t, {
    installs: [
      { version: VERSION, source: '0a0a0a0', at: '2026-11-27T10:00:00Z', contains: [] },
      INSTALL,
      { version: '9999999', source: '8888888', at: '2026-11-29T10:00:00Z', contains: [] },
    ],
  });
  f.review();

  const header = f.header();
  assert.deepEqual(header.slice(0, 7), [
    TITLE,
    '',
    conversationLine(USER_TEXT),
    'Models: main: unknown/unknown',
    'Picked from: triage 2',
    'Skill version: c1c1c1c',
    'Workflow version: 1a2b3c4 (source fedcba9)',
  ]);
  assert.ok(header[7].startsWith('Spend: '), `line 8 is: ${header[7]}`);
  assert.equal(header[8], '');
  assert.equal(f.summary().split('\n')[9], '## What went wrong');
});

test('[R60-31] a missing manifest or install record shows as unknown in the Workflow version line', (t) => {
  const noManifest = makeFixture(t, { manifest: null });
  noManifest.review();
  assert.equal(noManifest.header()[6], 'Workflow version: unknown (source unknown)');

  const noInstall = makeFixture(t, {
    installs: [{ version: '9999999', source: '8888888', at: '2026-11-28T10:00:00Z', contains: [] }],
  });
  noInstall.review();
  assert.equal(noInstall.header()[6], 'Workflow version: 1a2b3c4 (source unknown)');
});

test('[R60-32] a Conversation with no skill version shows Skill version: unknown', (t) => {
  const f = makeFixture(t, { skillVersion: null });
  f.review();

  assert.equal(f.header()[5], 'Skill version: unknown');
});

test('[R60-33] the draft holds the locked report word for word after a Developer raises an Impact', (t) => {
  const f = makeFixture(t);
  const lockedFile = join(f.dir, 'locked-report.md');
  const locked = readFileSync(lockedFile, 'utf8');
  assert.ok(locked.split('\n').includes('W1 - High'), 'fixture: W1 locks as High');
  put(join(f.dir, 'changes.json'), json({ observations: { W1: { outcomes: { 1: 'Critical' } } } }));

  const res = f.review();

  assert.ok(res.lines.includes('- W1 outcome 1 Impact High -> Critical'), `fixture: change not applied: ${res.lines.join(' | ')}`);
  const afterHeader = f.summary().split('\n').slice(9).filter((l) => !/^\s*- Ran on: /.test(l)).join('\n');
  assert.equal(afterHeader.slice(0, locked.length), locked);
  assert.ok(afterHeader.slice(0, locked.length).split('\n').includes('W1 - High'));
  assert.equal(readFileSync(lockedFile, 'utf8'), locked, 'locked-report.md changed');
});

test('[R64-20] the opening request in the header is masked and cut to 25 words', (t) => {
  const word = (n) => `w${String(n).padStart(2, '0')}`;
  const tail = Array.from({ length: 37 }, (_, i) => word(i + 4));
  const opening = ['please', 'keep', 'password=hunter2hunter2', ...tail].join(' ');
  assert.equal(opening.split(' ').length, 40, 'fixture: 40 words');
  const f = makeFixture(t, { opening });

  f.review();

  // `[secret removed]` adds one word, so the 25th word shown is w24.
  const shown = ['please', 'keep', 'password=[secret', 'removed]', ...tail.slice(0, 21)];
  assert.equal(shown.length, 25);
  assert.equal(shown.at(-1), 'w24');
  assert.equal(f.header()[2], conversationLine(`${shown.join(' ')}...`));
  assert.ok(!f.summary().includes('hunter2hunter2'), 'the secret is in the draft');
});

test('[R77-15] observation-review without --pool succeeds and shows Picked from: unknown', (t) => {
  const f = makeFixture(t);

  const res = f.cli('observation-review');

  assert.equal(res.status, 0, `${res.lines.join(' | ')} ${res.stderr}`);
  assert.equal(f.header()[4], 'Picked from: unknown');
});

test('[R77-16] a pool file that picked another Conversation is review-invalid and leaves no draft', (t) => {
  const others = [
    { harness: 'Copilot CLI', id: 'conv-2', from: 'triage 2' },
    { harness: 'Claude Code', id: CONVERSATION, from: 'triage 2' },
  ];
  for (const picked of others) {
    const f = makeFixture(t);
    put(f.poolFile, json(pickedPool(picked)));
    f.staleDrafts();

    f.rejects('skill-review: review-invalid: pool: no pick for this Conversation');
  }
});

test('[R52-40] a deleted Conversation Log fails with log-missing and leaves no draft', (t) => {
  const f = makeFixture(t);
  f.staleDrafts();
  rmSync(f.log);

  f.rejects('skill-review failed: log-missing: Copilot CLI conv-1');
});

test('[R77-17] the last line names the draft Executive Summary and the Home Repo is unchanged', (t) => {
  const f = makeFixture(t);
  const home = snapshot(f.home);
  const project = snapshot(f.project);

  const res = f.review();

  assert.equal(res.lines.at(-1), `skill-review: draft Executive Summary: ${f.summaryFile}`);
  assert.ok(existsSync(f.summaryFile), 'no summary-draft.md');
  assert.deepEqual(snapshot(f.home), home, 'the Home Repo changed');
  assert.deepEqual(snapshot(f.project), project, 'the Project Repo changed');
});
