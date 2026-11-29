import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00.000Z';
const LATER = '2026-11-30T09:30:00.000Z';
const VERSION = '1a2b3c4';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// A format 2 Review Record holding a deep mark, legacy format 1 values, and C05 `changed`.
function reviewRecord(changeCommit) {
  return {
    format: 2,
    deep: {
      'pull-work': { 'Copilot CLI:conv-1': { date: '2026-11-20', path: 'summary.md' } },
    },
    handoffs: [],
    observations: [
      {
        id: 'O13',
        skill: 'pull-work',
        harness: 'Copilot CLI',
        conversation: 'conv-1',
        time: '10:00:00',
        position: 4,
        agentLog: null,
        description: 'The skill asked the same question twice.',
        outcomes: [{ impact: 'Critical', outcome: 'The Developer answered twice.', reason: 'The work stopped.' }],
        impact: 'Critical',
        kind: 'rule adherence',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: ['C05'],
        recordedAt: '2026-11-20T10:30:00.000Z',
      },
    ],
    causes: [
      {
        id: 'C05',
        part: 'pull-work',
        step: 'Ask',
        description: 'The step does not say to ask once.',
        state: 'changed',
        impact: 'Critical',
        observations: ['O13'],
        outcome: 'part change',
        outcomeReason: null,
        fixType: 'clarified rule',
        fixReason: 'A check cannot find this.',
        dismissed: null,
        answers: [],
        changeCommit,
        trackerCommitAt: null,
        confidence: null,
        chances: [],
        fixes: [],
        gapArea: null,
        follows: null,
      },
    ],
    installs: [{ version: '0a1b2c3', source: '0123abc', at: '2026-11-10T08:00:00.000Z', contains: [] }],
    nextObservation: 14,
    nextCause: 6,
    legacy: {
      observations: [
        {
          id: 'O03',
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
          description: 'The skill repeated a recap.',
          cases: 1,
          chances: 0,
          changeCommit: null,
          follows: null,
        },
      ],
      conversations: { 'Copilot CLI:old-1': { incubate: 5 } },
    },
  };
}

// <proj> is a git repo with commits c1 then c2; <home> holds the Review Record.
// build(c1, c2) returns the record object, or a string to write as the raw record file.
function makeFixture(build) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s09-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  for (const dir of [home, proj]) {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
  }
  for (const skill of ['pull-work', 'incubate', 'skill-review']) {
    put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  }
  const commit = (file, text) => {
    put(join(proj, file), text);
    git(proj, 'add', '-A');
    git(proj, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', file);
    return git(proj, 'rev-parse', '--short=7', 'HEAD');
  };
  const c1 = commit('one.txt', 'one\n');
  const c2 = commit('two.txt', 'two\n');
  assert.notEqual(c1, c2);

  const recordFile = resolve(join(home, 'skill-review', 'review-record.json'));
  const record = build(c1, c2);
  put(recordFile, typeof record === 'string' ? record : JSON.stringify(record, null, 2) + '\n');
  git(home, 'add', '-A');
  git(home, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');

  return {
    home, proj, c1, c2, recordFile, record,
    bytes: () => readFileSync(recordFile),
    read: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    exec(args, now = NOW) {
      const env = { ...process.env, WORKFLOW_HOME: home, SKILL_REVIEW_NOW: now, TZ: 'UTC' };
      const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, encoding: 'utf8', env });
      return { status: res.status, stdout: res.stdout, all: `${res.stdout}${res.stderr}` };
    },
    // Nothing but the Review Record may change, and nothing writes the Project Repo.
    assertOnlyRecordWritten() {
      assert.equal(git(home, 'status', '--porcelain', '--untracked-files=all'), 'M skill-review/review-record.json');
      assert.deepEqual(readdirSync(dirname(recordFile)), ['review-record.json']);
      assert.equal(git(proj, 'status', '--porcelain', '--untracked-files=all'), '');
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

// The recorded file equals the fixture record with exactly one install appended.
function assertInstallAppended(fx, install) {
  const after = fx.read();
  assert.equal(after.format, 2);
  assert.deepEqual(after.deep, fx.record.deep);
  assert.deepEqual(after.causes, fx.record.causes);
  assert.deepEqual(after.legacy, fx.record.legacy);
  assert.deepEqual(after.installs, [...fx.record.installs, install]);
  assert.deepEqual(after, { ...fx.record, installs: [...fx.record.installs, install] });
}

test('[R59-18] record-install on a format 2 record records the contained Cause commit and keeps every other value', () => {
  const fx = makeFixture((c1, c2) => {
    const record = reviewRecord(c1);
    record.observations.push({ ...record.observations[0], id: 'O14', conversation: 'conv-2', causes: ['C06'] });
    record.causes.push({
      ...record.causes[0],
      id: 'C06',
      step: 'Recap',
      description: 'The step does not say to recap once.',
      state: 'improved',
      observations: ['O14'],
      changeCommit: c2,
      trackerCommitAt: '2026-11-21T09:00:00.000Z',
      chances: [
        { conversation: 'Copilot CLI:conv-3', answer: 'no', at: '2026-11-22T10:00:00.000Z' },
        { conversation: 'Copilot CLI:conv-4', answer: 'no', at: '2026-11-23T10:00:00.000Z' },
      ],
      fixes: [{ commit: c2, confidence: null, result: 'improved', settledAt: '2026-11-23T10:00:00.000Z' }],
    });
    record.nextObservation = 15;
    record.nextCause = 7;
    return record;
  });
  try {
    const res = fx.exec(['record-install', VERSION, fx.c2]);
    assert.equal(res.stdout.trimEnd(), `skill-review: install recorded ${VERSION} (1 changes contained)`, res.all);
    assert.equal(res.status, 0, res.all);
    assertInstallAppended(fx, { version: VERSION, source: fx.c2, at: NOW, contains: [fx.c1] });
    fx.assertOnlyRecordWritten();
  } finally {
    fx.cleanup();
  }
});

test('[R59-19] a Cause change commit newer than the install source is not contained', () => {
  const fx = makeFixture((c1, c2) => reviewRecord(c2));
  try {
    const res = fx.exec(['record-install', VERSION, fx.c1]);
    assert.equal(res.stdout.trimEnd(), `skill-review: install recorded ${VERSION} (0 changes contained)`, res.all);
    assert.equal(res.status, 0, res.all);
    assertInstallAppended(fx, { version: VERSION, source: fx.c1, at: NOW, contains: [] });
    fx.assertOnlyRecordWritten();
  } finally {
    fx.cleanup();
  }
});

test('[R59-20] recording the same install on a format 2 record again changes no byte', () => {
  const fx = makeFixture((c1) => reviewRecord(c1));
  try {
    const first = fx.exec(['record-install', VERSION, fx.c2], NOW);
    assert.equal(first.stdout.trimEnd(), `skill-review: install recorded ${VERSION} (1 changes contained)`, first.all);
    assert.equal(first.status, 0, first.all);
    const before = fx.bytes();
    const second = fx.exec(['record-install', VERSION, fx.c2], LATER);
    assert.equal(second.stdout.trimEnd(), `skill-review: install already recorded ${VERSION}`, second.all);
    assert.equal(second.status, 0, second.all);
    assert.ok(fx.bytes().equals(before), 'record bytes changed on the second run');
    assertInstallAppended(fx, { version: VERSION, source: fx.c2, at: NOW, contains: [fx.c1] });
    fx.assertOnlyRecordWritten();
  } finally {
    fx.cleanup();
  }
});

test('[R59-21] record-install on a record that is not JSON fails as records-unreadable and changes nothing', () => {
  const fx = makeFixture(() => '{ not json\n');
  try {
    const before = fx.bytes();
    const res = fx.exec(['record-install', VERSION, fx.c2]);
    assert.equal(res.stdout.trimEnd(), `skill-review failed: records-unreadable: ${fx.recordFile}`, res.all);
    assert.equal(res.status, 1, res.all);
    assert.ok(fx.bytes().equals(before), 'record bytes changed');
    assert.equal(git(fx.home, 'status', '--porcelain', '--untracked-files=all'), '');
    assert.equal(git(fx.proj, 'status', '--porcelain', '--untracked-files=all'), '');
  } finally {
    fx.cleanup();
  }
});

test('[R59-22] a change commit of HEAD is not contained and the install is recorded', () => {
  const fx = makeFixture(() => reviewRecord('HEAD'));
  try {
    const res = fx.exec(['record-install', VERSION, fx.c2]);
    assert.equal(res.stdout.trimEnd(), `skill-review: install recorded ${VERSION} (0 changes contained)`, res.all);
    assert.equal(res.status, 0, res.all);
    assertInstallAppended(fx, { version: VERSION, source: fx.c2, at: NOW, contains: [] });
    fx.assertOnlyRecordWritten();
  } finally {
    fx.cleanup();
  }
});
