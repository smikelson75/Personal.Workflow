import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T09:30:00.000Z';
const COMMITTED_AT = '2026-11-30T09:00:00.000Z';
const OLD_VERSION = '3f9a2c1';
const NEW_VERSION = '7e8d9f0';
const RECORD = 'skill-review/review-record.json';
const VIEW = 'skill-review/ledger.md';
const VERSION_LINE = `Workflow version: ${OLD_VERSION} -> ${NEW_VERSION}`;

const PARTS = {
  C03: { part: 'brain-storm', step: 'Recap', observation: 'O03' },
  C05: { part: 'pull-work', step: 'Ask', observation: 'O05' },
  C07: { part: 'conventional-commit', step: 'Subject', observation: 'O07' },
};

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.replace(/\r?\n$/, '');
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function initRepo(dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'user.email', 't@t');
}

function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-m', message);
  return git(dir, 'rev-parse', '--short=7', 'HEAD');
}

function observation(causeId) {
  const { observation: id } = PARTS[causeId];
  return {
    id,
    skill: PARTS[causeId].part,
    harness: 'Copilot CLI',
    conversation: `conv-${id}`,
    time: '10:00:00',
    position: Number(id.slice(1)),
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
    causes: [causeId],
    recordedAt: '2026-11-20T10:30:00.000Z',
    change: 'Ask only once.',
  };
}

// A confirmed Cause, or, when `commit` is given, the same Cause as fix-commit leaves it.
function cause(id, commit) {
  const confirmed = {
    id,
    part: PARTS[id].part,
    step: PARTS[id].step,
    description: 'The step does not say to ask once.',
    state: 'confirmed',
    impact: 'Critical',
    observations: [PARTS[id].observation],
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'A check cannot find this.',
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
  if (!commit) return confirmed;
  return {
    ...confirmed,
    state: 'changed',
    changeCommit: commit,
    confidence: 70,
    applied: [{ commit, at: COMMITTED_AT }],
  };
}

function reviewRecord(causes, base, source) {
  const observations = causes.map((c) => observation(c.id));
  const deep = Object.fromEntries(observations.map((o) => [
    o.skill,
    { [`${o.harness}:${o.conversation}`]: { date: '2026-11-20', path: 'skill-review/summaries/review.md' } },
  ]));
  return {
    format: 2,
    deep,
    handoffs: [],
    observations,
    causes,
    installs: [{ version: OLD_VERSION, source: base, at: '2026-11-10T08:00:00.000Z', contains: [] }],
    nextObservation: 8,
    nextCause: 8,
    ...(source ? { source } : {}),
  };
}

const recordText = (record) => `${JSON.stringify(record, null, 2)}\n`;

// A fake Personal.Workflow repo, a Home Repo, and a run log outside both.
// `ids` are the Causes of the Review Record. `fixed` are those with a fix commit in the fake repo, in commit order;
// the Home Repo holds them as confirmed in its last commit and as changed in its working tree, as fix-commit leaves it.
// `later` adds one more repo commit after the fixes. `script` is null for a repo without the Update Script.
function makeFixture({ ids, fixed = [], later = false, script = {} }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s07-')));
  const repo = join(root, 'Personal.Workflow');
  const home = join(root, 'home');
  const runLog = join(root, 'update-home-runs.log');
  initRepo(repo);
  initRepo(home);

  if (script) {
    const { out = [VERSION_LINE], err = [], exit = 0 } = script;
    put(join(repo, 'scripts', 'update-home.mjs'), [
      "import { appendFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(runLog)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
      ...out.map((line) => `process.stdout.write(${JSON.stringify(`${line}\n`)});`),
      ...err.map((line) => `process.stderr.write(${JSON.stringify(`${line}\n`)});`),
      `process.exitCode = ${exit};`,
      '',
    ].join('\n'));
  }
  put(join(repo, 'language-addons', 'node', 'SKILL.md'), '# node\n');
  put(join(repo, '.github', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exitCode = 0;\n');
  put(join(repo, 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  for (const id of ids) put(join(repo, '.github', 'skills', PARTS[id].part, 'SKILL.md'), `# ${PARTS[id].part}\n`);
  const base = commitAll(repo, 'chore: base');

  const commits = {};
  for (const id of fixed) {
    const { part } = PARTS[id];
    put(join(repo, '.github', 'skills', part, 'SKILL.md'), `# ${part}\n\nAsk only once.\n`);
    commits[id] = commitAll(repo, `docs(${part}): ask only once (${id})`);
  }
  if (later) {
    put(join(repo, 'README.md'), '# Personal.Workflow\n');
    commitAll(repo, 'docs: add readme');
  }
  const head = git(repo, 'rev-parse', '--short=7', 'HEAD');
  const top = git(repo, 'rev-parse', '--show-toplevel');

  put(join(home, RECORD), recordText(reviewRecord(ids.map((id) => cause(id)), base)));
  put(join(home, VIEW), '# Review Record\n\nThe view of the last approved run.\n');
  commitAll(home, 'docs(skill-review): review pull-work in Personal.Workflow');
  if (fixed.length) {
    const causes = ids.map((id) => cause(id, commits[id]));
    put(join(home, RECORD), recordText(reviewRecord(causes, base, top)));
  }
  // A Home Repo file that is not a record; no run may commit it.
  put(join(home, 'notes.md'), 'Developer notes.\n');

  const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);
  const repoState = (dir) => ({
    head: git(dir, 'rev-parse', 'HEAD'),
    status: git(dir, 'status', '--porcelain', '--untracked-files=all'),
  });

  return {
    repo, home, base, commits, head,
    exec(args) {
      const env = { ...process.env, WORKFLOW_HOME: home, SKILL_REVIEW_NOW: NOW, TZ: 'UTC' };
      delete env.NODE_TEST_CONTEXT;
      const res = spawnSync(process.execPath, [CLI, ...args], { cwd: repo, encoding: 'utf8', env });
      return { status: res.status, stdout: res.stdout, lines: res.stdout.split(/\r?\n/).filter((l) => l !== '') };
    },
    // The argument list of each Update Script run.
    runs: () => (read(runLog) ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
    record: () => JSON.parse(readFileSync(join(home, RECORD), 'utf8')),
    view: () => readFileSync(join(home, VIEW), 'utf8'),
    repoState: () => repoState(repo),
    homeState: () => repoState(home),
    snapshot: () => ({
      repo: repoState(repo),
      home: repoState(home),
      record: read(join(home, RECORD)),
      view: read(join(home, VIEW)),
    }),
    homeCommits: () => Number(git(home, 'rev-list', '--count', 'HEAD')),
    subject: () => git(home, 'log', '-1', '--format=%s'),
    committedPaths: () => git(home, 'show', '--name-only', '--format=', 'HEAD').split(/\r?\n/).filter(Boolean).sort(),
    committed: (path) => git(home, 'show', `HEAD:${path}`),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

// The lines of one Cause entry in the Review Record view.
function viewEntry(view, id) {
  const lines = view.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`### ${id} `));
  assert.notEqual(start, -1, `the view has no entry for ${id}:\n${view}`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('#'));
  return end === -1 ? rest : rest.slice(0, end);
}

function assertShows(res, expected) {
  for (const line of expected) {
    assert.ok(res.lines.includes(line), `output lacks the line "${line}":\n${res.stdout}`);
  }
}

// One run, with the Home Repo as its only argument.
function assertRanOnce(fx) {
  const runs = fx.runs();
  assert.equal(runs.length, 1, `the Update Script ran ${runs.length} times`);
  assert.equal(runs[0].length, 1, JSON.stringify(runs[0]));
  assert.equal(resolve(runs[0][0]), resolve(fx.home));
}

// One new Home Repo commit holding only the record and view, as they now are on disk.
function assertRecordsCommitted(fx, commitsBefore, subject) {
  assert.equal(fx.homeCommits(), commitsBefore + 1);
  assert.equal(fx.subject(), subject);
  assert.deepEqual(fx.committedPaths(), [VIEW, RECORD]);
  assert.equal(fx.homeState().status, '?? notes.md');
}

test('[R71-04] fix-finish shows the Update Script output, records the install, rewrites the view, and commits the records', () => {
  const out = [
    'copied .github/skills/brain-storm/SKILL.md',
    'copied language-addons/node/SKILL.md',
    VERSION_LINE,
  ];
  const err = ['warning: .github/hooks is empty'];
  const fx = makeFixture({ ids: ['C03'], fixed: ['C03'], later: true, script: { out, err } });
  try {
    assert.notEqual(fx.head, fx.commits.C03);
    const commitsBefore = fx.homeCommits();
    const repoBefore = fx.repoState();
    const installsBefore = fx.record().installs;

    const res = fx.exec(['fix-finish', 'C03']);

    assertShows(res, [...out, ...err, `skill-review: install recorded ${NEW_VERSION} (1 changes contained)`]);
    assert.equal(res.status, 0, res.stdout);
    assert.doesNotMatch(res.stdout, /fix-cause failed/);
    assertRanOnce(fx);
    const record = fx.record();
    assert.deepEqual(record.installs, [
      ...installsBefore,
      { version: NEW_VERSION, source: fx.head, at: NOW, contains: [fx.commits.C03] },
    ]);
    assert.equal(record.causes[0].state, 'changed');
    assert.equal(record.causes[0].changeCommit, fx.commits.C03);
    assert.ok(viewEntry(fx.view(), 'C03').includes(`State: changed, installed ${NEW_VERSION}`), fx.view());
    assertRecordsCommitted(fx, commitsBefore, 'docs(skill-review): fix C03');
    assert.deepEqual(JSON.parse(fx.committed(RECORD)), record);
    assert.deepEqual(fx.repoState(), repoBefore);
  } finally {
    fx.cleanup();
  }
});

test('[R70-14] fix-finish for two Causes runs the Update Script once and names both in the commit subject', () => {
  const fx = makeFixture({ ids: ['C03', 'C05'], fixed: ['C05', 'C03'] });
  try {
    const commitsBefore = fx.homeCommits();
    const repoBefore = fx.repoState();

    const res = fx.exec(['fix-finish', 'C05', 'C03']);

    assert.equal(res.status, 0, res.stdout);
    assertRanOnce(fx);
    assertRecordsCommitted(fx, commitsBefore, 'docs(skill-review): fix C05, C03');
    const installs = fx.record().installs;
    assert.equal(installs.length, 2);
    assert.equal(installs[1].version, NEW_VERSION);
    assert.equal(installs[1].source, fx.head);
    assert.deepEqual([...installs[1].contains].sort(), [fx.commits.C03, fx.commits.C05].sort());
    for (const id of ['C03', 'C05']) {
      assert.ok(viewEntry(fx.view(), id).includes(`State: changed, installed ${NEW_VERSION}`), fx.view());
    }
    assert.deepEqual(fx.repoState(), repoBefore);
  } finally {
    fx.cleanup();
  }
});

test('[R71-05] fix-finish with no Cause ID does not run the Update Script and makes no commit', () => {
  const fx = makeFixture({ ids: ['C03'] });
  try {
    const before = fx.snapshot();

    const res = fx.exec(['fix-finish']);

    assert.equal(res.stdout.trimEnd(), 'fix-cause: nothing committed; Update Script not run');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(fx.runs(), []);
    assert.deepEqual(fx.snapshot(), before);
  } finally {
    fx.cleanup();
  }
});

test('[R71-06] a failing Update Script adds no install, still commits the records, and ends with update-home-failed', () => {
  // The version line is printed before the failure: only the exit code decides whether an install is recorded.
  const out = ['copied .github/skills/brain-storm/SKILL.md', VERSION_LINE];
  const err = ['update-home: cannot write AGENTS.md'];
  const fx = makeFixture({ ids: ['C03'], fixed: ['C03'], script: { out, err, exit: 1 } });
  try {
    const commitsBefore = fx.homeCommits();
    const repoBefore = fx.repoState();
    const installsBefore = fx.record().installs;

    const res = fx.exec(['fix-finish', 'C03']);

    assertShows(res, [...out, ...err]);
    assert.equal(res.lines.at(-1), 'fix-cause failed: update-home-failed: exit 1');
    assert.equal(res.status, 1, res.stdout);
    assertRanOnce(fx);
    const record = fx.record();
    assert.deepEqual(record.installs, installsBefore);
    assert.equal(record.causes[0].state, 'changed');
    assert.equal(record.causes[0].changeCommit, fx.commits.C03);
    assert.ok(viewEntry(fx.view(), 'C03').includes('State: changed, not yet installed'), fx.view());
    assertRecordsCommitted(fx, commitsBefore, 'docs(skill-review): fix C03');
    assert.deepEqual(JSON.parse(fx.committed(RECORD)), record);
    assert.deepEqual(fx.repoState(), repoBefore);
  } finally {
    fx.cleanup();
  }
});

test('[R71-07] fix-finish naming a confirmed Cause fails with not-applied and does not run the Update Script', () => {
  const fx = makeFixture({ ids: ['C03', 'C07'], fixed: ['C03'] });
  try {
    const before = fx.snapshot();

    // C03 is validly fixed, so every ID must be checked, not only the first.
    const res = fx.exec(['fix-finish', 'C03', 'C07']);

    assert.equal(res.stdout.trimEnd(), 'fix-cause failed: not-applied: C07');
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(fx.runs(), []);
    assert.deepEqual(fx.snapshot(), before);
  } finally {
    fx.cleanup();
  }
});

test('[R73-04] fix-finish in a repo without the Update Script fails with not-personal-workflow and changes nothing', () => {
  const fx = makeFixture({ ids: ['C03'], fixed: ['C03'], script: null });
  try {
    const before = fx.snapshot();

    const res = fx.exec(['fix-finish', 'C03']);

    assert.equal(res.stdout.trimEnd(), 'fix-cause failed: not-personal-workflow: run it in Personal.Workflow');
    assert.equal(res.status, 1, res.stdout);
    assert.deepEqual(fx.runs(), []);
    assert.deepEqual(fx.snapshot(), before);
  } finally {
    fx.cleanup();
  }
});

test('[R71-09] an Update Script that prints no workflow version adds no install, commits the records, and fails', () => {
  const out = ['copied .github/skills/brain-storm/SKILL.md', 'copied language-addons/node/SKILL.md'];
  const fx = makeFixture({ ids: ['C03'], fixed: ['C03'], script: { out, exit: 0 } });
  try {
    const commitsBefore = fx.homeCommits();
    const repoBefore = fx.repoState();
    const installsBefore = fx.record().installs;

    const res = fx.exec(['fix-finish', 'C03']);

    assertShows(res, out);
    assert.equal(res.lines.at(-1), 'fix-cause failed: update-home-failed: no workflow version');
    assert.equal(res.status, 1, res.stdout);
    assertRanOnce(fx);
    const record = fx.record();
    assert.deepEqual(record.installs, installsBefore);
    assert.equal(record.causes[0].state, 'changed');
    assert.equal(record.causes[0].changeCommit, fx.commits.C03);
    assert.ok(viewEntry(fx.view(), 'C03').includes('State: changed, not yet installed'), fx.view());
    assertRecordsCommitted(fx, commitsBefore, 'docs(skill-review): fix C03');
    assert.deepEqual(JSON.parse(fx.committed(RECORD)), record);
    assert.deepEqual(fx.repoState(), repoBefore);
  } finally {
    fx.cleanup();
  }
});
