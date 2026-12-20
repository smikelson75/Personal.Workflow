import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const PART_FILE = 'core/skills/incubate/SKILL.md';
const SUBJECT = 'fix(incubate): ask before rewriting a note (C05)';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);

function observation(id, causeId, impact, extra = {}) {
  return {
    id,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: `5e5e5e5e-1111-4aaa-8bbb-0000000000${id.slice(1)}`,
    time: '2026-11-24T01:35:00Z',
    position: 4,
    agentLog: null,
    description: 'The agent rewrote the note without a question.',
    outcomes: [{ impact, outcome: 'The note loses text.', reason: 'The Developer repeats the work.' }],
    impact,
    kind: null,
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [causeId],
    recordedAt: '2026-11-25T09:00:00Z',
    change: 'Ask before rewriting.',
    ...extra,
  };
}

function cause(id, part, step, impact, observations, extra = {}) {
  return {
    id,
    part,
    step,
    description: 'The step does not tell the agent to ask first.',
    state: 'confirmed',
    impact,
    observations,
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'No check can read the reply.',
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
    ...extra,
  };
}

// The Review Record when `fix-commit` starts: C05 confirmed Critical, C03 confirmed High.
function reviewRecord() {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [
      observation('O01', 'C05', 'Critical'),
      observation('O02', 'C03', 'High'),
      observation('O03', 'C03', 'High'),
    ],
    causes: [
      cause('C03', 'pull-work', 'Pick the Card', 'High', ['O02', 'O03']),
      cause('C05', 'incubate', 'Shape the idea', 'Critical', ['O01']),
    ],
    installs: [],
    nextObservation: 4,
    nextCause: 6,
  };
}

const PICK = {
  cause: 'C05',
  files: [PART_FILE],
  change: 'Tell the agent to ask first.',
  confidence: 70,
  other: 'A model habit can also explain it.',
  canGoWrong: [{ behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' }],
  canGoRight: 'The note keeps its text.',
  type: 'fix',
  subject: 'ask before rewriting a note',
};

// The one suite of the fake repo. While the checks run, it replaces the Review Record with `text` and passes.
// The record path is written into the stub because the checks run without WORKFLOW_HOME.
const recordWriterStub = (recordFile, text, log) => `import assert from 'node:assert/strict';
import { appendFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';

test('stub suite that writes the Review Record', () => {
  assert.equal(process.env.WORKFLOW_HOME, undefined);
  writeFileSync(${JSON.stringify(recordFile)}, ${JSON.stringify(text)});
  appendFileSync(${JSON.stringify(log)}, 'record written\\n');
});
`;

const PASSING_STUB = `import test from 'node:test';
test('stub passing suite', () => {});
`;

// A path as Git's `sh` reads it, quoted.
const shPath = (file) => `'${file.replaceAll('\\', '/')}'`;

// A pre-commit hook that replaces the Review Record with the file `source` and lets the commit go on.
const recordWriterHook = (source, recordFile, log) => `#!/bin/sh
cp ${shPath(source)} ${shPath(recordFile)} || exit 1
echo 'record written' >> ${shPath(log)}
`;

// <home> is a git Home Repo holding `reviewRecord()`; <pw> is a git fake Personal.Workflow that writes `during`
// into the Review Record: from its suite while the checks run, or with `by: 'hook'` from a Git hook during the
// commit. An object is written as one line of JSON, unlike the product's own layout, so any later write of the
// record changes its bytes; a string is written as it is. The plan file lies outside both repos.
function fixture(t, during, { by = 'suite' } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s16-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const plan = join(root, 'plan', 'fix-plan.json');
  const log = join(root, 'stubs.log');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');

  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(GIT_|SKILL_REVIEW_)/i.test(name) || /^WORKFLOW_HOME$/i.test(name)) delete env[name];
  }
  Object.assign(env, {
    TZ: 'UTC',
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    // A child `node --test` that inherits this runs no file and exits 0, so the product must remove it.
    NODE_TEST_CONTEXT: 'child-v8',
  });

  const git = (cwd, args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.replace(/\r/g, '').trimEnd();
  };
  const init = (cwd) => {
    mkdirSync(cwd, { recursive: true });
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
  };
  const commitAll = (cwd, message) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message]);
  };

  const recordFile = join(home, 'skill-review', 'review-record.json');
  const written = typeof during === 'string' ? during : `${JSON.stringify(during)}\n`;
  const hookLog = join(root, 'hook.log');

  init(home);
  putJson(recordFile, reviewRecord());
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// The Update Script stub: fix-commit does not run it.\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  put(join(pw, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exit(0);\n');
  put(join(pw, 'tests', 'record-writer.test.mjs'), by === 'suite' ? recordWriterStub(recordFile, written, log) : PASSING_STUB);
  put(join(pw, 'core', 'tools', 'workflow-check', 'tests', 'passing.test.mjs'), PASSING_STUB);
  put(join(pw, 'core', 'tools', 'workflow-core', 'tests', 'passing.test.mjs'), PASSING_STUB);
  put(join(pw, PART_FILE), '# C05 part\n\nShape the work.\n');
  commitAll(pw, 'chore: init workflow');
  if (by === 'hook') {
    // Added after the fixture's own commit. Git for Windows runs it with `sh`; elsewhere it must be executable.
    const source = join(root, 'during.json');
    put(source, written);
    const hook = join(pw, '.git', 'hooks', 'pre-commit');
    mkdirSync(dirname(hook), { recursive: true });
    writeFileSync(hook, recordWriterHook(source, recordFile, hookLog), { mode: 0o755 });
  }

  putJson(plan, { picks: [PICK] });

  const part = join(pw, ...PART_FILE.split('/'));
  return {
    pw,
    written,
    head: () => git(pw, ['rev-parse', 'HEAD']),
    homeHead: () => git(home, ['rev-parse', 'HEAD']),
    status: () => git(pw, ['status', '--porcelain', '--untracked-files=all']),
    homeStatus: () => git(home, ['status', '--porcelain', '--untracked-files=all']),
    commitsSince: (base) => git(pw, ['rev-list', '--reverse', `${base}..HEAD`]).split('\n').filter(Boolean),
    subject: (sha) => git(pw, ['log', '-1', '--format=%s', sha]),
    pathsOf: (sha) => git(pw, ['show', '--name-only', '--format=', sha]).split('\n').filter(Boolean),
    bytes: () => readFileSync(part),
    // The edit the pick makes before `fix-commit`: one added line.
    edit: () => put(part, `${readFileSync(part, 'utf8')}Ask before you rewrite.\n`),
    recordText: () => readFileSync(recordFile, 'utf8'),
    suiteWroteRecord: () => existsSync(log),
    hookWroteRecord: () => existsSync(hookLog),
    run() {
      const res = spawnSync(process.execPath, [CLI, 'fix-commit', plan, 'C05'], { cwd: pw, env, encoding: 'utf8', timeout: 90000 });
      return { code: res.status, stdout: (res.stdout ?? '').replace(/\r/g, ''), stderr: res.stderr ?? '' };
    },
  };
}

const causeOf = (record, id) => record.causes.find((c) => c.id === id);

test('[R61-14] an Observation recorded while the checks run stays in the record when C05 is committed', (t) => {
  // An approved review records O06 for C05 while the suite runs.
  const during = reviewRecord();
  const added = observation('O06', 'C05', 'High', {
    conversation: '6f6f6f6f-2222-4bbb-9ccc-000000000006',
    time: '2026-11-30T14:20:00Z',
    description: 'The agent dropped a list from the note.',
    recordedAt: '2026-11-30T14:59:00Z',
  });
  during.observations.push(added);
  causeOf(during, 'C05').observations.push('O06');
  during.nextObservation = 7;

  const f = fixture(t, during);
  const base = f.head();
  const homeBase = f.homeHead();
  f.edit();
  const edited = f.bytes();

  const res = f.run();

  assert.ok(f.suiteWroteRecord(), `the suite wrote the record during the checks; stderr: ${res.stderr}`);
  const sha = f.head().slice(0, 7);
  assert.equal(res.stdout, `fix-cause: fixed C05 in ${sha}\n`, `stderr: ${res.stderr}`);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.equal(f.subject('HEAD'), SUBJECT);
  assert.deepEqual(f.pathsOf('HEAD'), [PART_FILE]);
  assert.deepEqual(f.bytes(), edited);
  assert.equal(f.status(), '');
  assert.equal(f.homeHead(), homeBase, 'no new commit in the Home Repo');

  const after = JSON.parse(f.recordText());
  assert.deepEqual(after.observations.find((o) => o.id === 'O06'), added, 'the record still holds O06');
  assert.deepEqual(causeOf(after, 'C05').observations, ['O01', 'O06']);
  assert.equal(after.nextObservation, 7);

  assert.equal(causeOf(after, 'C05').state, 'changed');
  assert.equal(causeOf(after, 'C05').changeCommit, sha);
  assert.equal(causeOf(after, 'C05').applied?.length, 1);
  const { at } = causeOf(after, 'C05').applied[0];
  assert.equal(Date.parse(at), Date.parse(NOW));
  assert.equal(typeof after.source, 'string');
  assert.equal(realpathSync.native(after.source), f.pw);

  // Everything else is exactly what was written during the checks.
  const expected = structuredClone(during);
  Object.assign(causeOf(expected, 'C05'), {
    state: 'changed',
    changeCommit: sha,
    confidence: 70,
    trackerCommitAt: null,
    chances: [],
    applied: [{ commit: sha, at }],
  });
  expected.source = after.source;
  assert.deepEqual(after, expected);
});

test('[R70-19] C05 no longer confirmed when the checks end refuses the pick and leaves the record unwritten', async (t) => {
  const others = {
    dismissed: { state: 'dismissed', dismissed: { reason: 'model habit', name: 'rewrites without a question' } },
    changed: {
      state: 'changed',
      changeCommit: '9f8e7d6',
      confidence: 60,
      applied: [{ commit: '9f8e7d6', at: '2026-11-30T14:59:00Z' }],
    },
  };

  for (const [state, fields] of Object.entries(others)) {
    await t.test(`C05 becomes ${state} while the checks run`, (s) => {
      const during = reviewRecord();
      Object.assign(causeOf(during, 'C05'), fields);
      const f = fixture(s, during);
      const base = f.head();
      const homeBase = f.homeHead();
      const original = f.bytes();
      f.edit();

      const res = f.run();

      assert.ok(f.suiteWroteRecord(), `the suite wrote the record during the checks; stderr: ${res.stderr}`);
      assert.equal(res.stdout, 'check-failed: C05: record changed\n', `stderr: ${res.stderr}`);
      assert.equal(res.code, 1, res.stderr);
      assert.deepEqual(f.bytes(), original, 'the edit is restored');
      assert.equal(f.status(), '');
      assert.equal(f.head(), base, 'no commit in the fake repo');
      assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
      assert.equal(f.recordText(), f.written, 'the record is not written');
      assert.equal(f.homeStatus(), ' M skill-review/review-record.json', 'nothing else in the Home Repo changed');
    });
  }
});

test('[R70-20] a record that cannot be read when the checks end refuses the pick and leaves it unwritten', async (t) => {
  const unreadable = {
    'cut off in the middle': JSON.stringify(reviewRecord()).slice(0, 200),
    'in an unknown format': `${JSON.stringify({ ...reviewRecord(), format: 3 })}\n`,
  };

  for (const [name, text] of Object.entries(unreadable)) {
    await t.test(`the record is ${name} after the checks`, (s) => {
      const f = fixture(s, text);
      const base = f.head();
      const homeBase = f.homeHead();
      const original = f.bytes();
      f.edit();

      const res = f.run();

      assert.ok(f.suiteWroteRecord(), `the suite wrote the record during the checks; stderr: ${res.stderr}`);
      assert.equal(res.stdout, 'check-failed: C05: record changed\n', `stderr: ${res.stderr}`);
      assert.equal(res.code, 1, res.stderr);
      assert.deepEqual(f.bytes(), original, 'the edit is restored');
      assert.equal(f.status(), '');
      assert.equal(f.head(), base, 'no commit in the fake repo');
      assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
      assert.equal(f.recordText(), f.written, 'the record is not written');
      assert.equal(f.homeStatus(), ' M skill-review/review-record.json', 'nothing else in the Home Repo changed');
    });
  }
});

test('[R61-15] an Observation recorded by a Git hook during the commit stays in the record', (t) => {
  // An approved review records O06 for C05 while `git commit` runs.
  const during = reviewRecord();
  const added = observation('O06', 'C05', 'High', {
    conversation: '6f6f6f6f-2222-4bbb-9ccc-000000000006',
    time: '2026-11-30T14:20:00Z',
    description: 'The agent dropped a list from the note.',
    recordedAt: '2026-11-30T14:59:00Z',
  });
  during.observations.push(added);
  causeOf(during, 'C05').observations.push('O06');
  during.nextObservation = 7;

  const f = fixture(t, during, { by: 'hook' });
  const base = f.head();
  const homeBase = f.homeHead();
  f.edit();
  const edited = f.bytes();

  const res = f.run();

  assert.ok(f.hookWroteRecord(), `the hook wrote the record during the commit; stderr: ${res.stderr}`);
  const sha = f.head().slice(0, 7);
  assert.equal(res.stdout, `fix-cause: fixed C05 in ${sha}\n`, `stderr: ${res.stderr}`);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.equal(f.subject('HEAD'), SUBJECT);
  assert.deepEqual(f.pathsOf('HEAD'), [PART_FILE]);
  assert.deepEqual(f.bytes(), edited);
  assert.equal(f.status(), '');
  assert.equal(f.homeHead(), homeBase, 'no new commit in the Home Repo');

  const after = JSON.parse(f.recordText());
  assert.deepEqual(after.observations.find((o) => o.id === 'O06'), added, 'the record still holds O06');
  assert.deepEqual(causeOf(after, 'C05').observations, ['O01', 'O06']);
  assert.equal(after.nextObservation, 7);

  assert.equal(causeOf(after, 'C05').state, 'changed');
  assert.equal(causeOf(after, 'C05').changeCommit, sha);
  assert.equal(causeOf(after, 'C05').applied?.length, 1);
  const { at } = causeOf(after, 'C05').applied[0];
  assert.equal(Date.parse(at), Date.parse(NOW));
  assert.equal(typeof after.source, 'string');
  assert.equal(realpathSync.native(after.source), f.pw);

  // Everything else is exactly what the hook wrote.
  const expected = structuredClone(during);
  Object.assign(causeOf(expected, 'C05'), {
    state: 'changed',
    changeCommit: sha,
    confidence: 70,
    trackerCommitAt: null,
    chances: [],
    applied: [{ commit: sha, at }],
  });
  expected.source = after.source;
  assert.deepEqual(after, expected);
});
