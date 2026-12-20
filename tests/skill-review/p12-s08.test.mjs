import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T12:00:00.000Z';
const FIXED_AT = '2026-11-29T09:00:00.000Z';
const NOT_HERE = 'fix-cause failed: not-personal-workflow: run it in Personal.Workflow';

const PULL_WORK = 'core/skills/pull-work/SKILL.md';
const PULL_NOTES = 'core/skills/pull-work/notes.md';
const BRAIN_STORM = 'core/skills/brain-storm/SKILL.md';
const RECORD = 'skill-review/review-record.json';
const VIEW = 'skill-review/ledger.md';

const SCRIPT_VERSION = 'Workflow version: 3f9a2c1 -> 7e8d9f0';
const SCRIPT_FILES = 'Files: 0 installed, 1 replaced, 0 removed';
const SCRIPT_FAILURE = 'update failed: copy-failed: .claude/skills/pull-work/SKILL.md';

// The sections are far enough apart that reverting a change in one never conflicts with a change in another.
const skillText = (name) =>
  [
    `# ${name}`,
    '',
    '## Brief',
    'Write the brief.',
    '',
    'Keep the brief short.',
    'Name the Card.',
    '',
    '## Dispatch',
    'Dispatch the Card.',
    '',
    'Wait for the agent.',
    'Read the reply.',
    '',
    '## Report',
    'Report the result.',
    '',
  ].join('\n');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function initRepo(dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'user.email', 't@t');
  git(dir, 'config', 'commit.gpgsign', 'false');
}

function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-m', message);
  return git(dir, 'rev-parse', '--short=7', 'HEAD');
}

// Relative paths of every file under dir, without .git folders, sorted.
function filesUnder(dir, prefix = '') {
  const out = [];
  for (const e of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (e.name === '.git') continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...filesUnder(dir, rel));
    else out.push(rel);
  }
  return out.sort();
}

// Everything that must stay the same in one repo when a command changes nothing.
function repoState(dir) {
  return {
    head: git(dir, 'rev-parse', 'HEAD'),
    status: git(dir, 'status', '--porcelain', '--untracked-files=all'),
    revertInProgress: existsSync(join(dir, '.git', 'REVERT_HEAD')),
    files: filesUnder(dir).map((rel) => [rel, readFileSync(join(dir, rel), 'utf8')]),
  };
}

const commitCount = (dir) => Number(git(dir, 'rev-list', '--count', 'HEAD'));

const committedFiles = (dir) => git(dir, 'show', '--name-only', '--format=', 'HEAD').split(/\r?\n/).filter(Boolean).sort();

function samePath(a, b) {
  const norm = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  assert.equal(norm(a), norm(b));
}

// A fake `Personal.Workflow` repo with every stub of the plan Invariants, and a Home Repo. The Update Script
// stub logs its runs and takes its exit code from files outside both repos.
function makeFixture(t, { languageAddons = true } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s08-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const f = { root, repo: join(root, 'Personal.Workflow'), home: join(root, 'home') };
  const runsFile = join(root, 'control', 'runs.log');
  const exitFile = join(root, 'control', 'exit-code');
  put(runsFile, '');
  put(exitFile, '0');

  initRepo(f.repo);
  put(
    join(f.repo, 'scripts', 'update-home.mjs'),
    [
      "import { appendFileSync, readFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(runsFile)}, \`\${JSON.stringify(process.argv.slice(2))}\\n\`);`,
      `const code = Number(readFileSync(${JSON.stringify(exitFile)}, 'utf8'));`,
      'if (code !== 0) {',
      `  console.log(${JSON.stringify(SCRIPT_FAILURE)});`,
      '  process.exitCode = code;',
      '} else {',
      '  console.log(`Home Repo: ${process.argv[2]}`);',
      `  console.log(${JSON.stringify(SCRIPT_VERSION)});`,
      `  console.log(${JSON.stringify(SCRIPT_FILES)});`,
      '}',
      '',
    ].join('\n'),
  );
  if (languageAddons) put(join(f.repo, 'language-addons', 'node', 'SKILL.md'), '# node\n');
  put(join(f.repo, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exitCode = 0;\n');
  put(join(f.repo, 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(f.repo, 'core', 'tools', 'workflow-check', 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(f.repo, 'core', 'tools', 'workflow-core', 'tests', 'stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(f.repo, PULL_WORK), skillText('pull-work'));
  put(join(f.repo, PULL_NOTES), 'Notes for pull-work.\n');
  put(join(f.repo, BRAIN_STORM), skillText('brain-storm'));
  f.baseSha = commitAll(f.repo, 'chore: base');

  initRepo(f.home);

  f.read = (rel) => readFileSync(join(f.repo, rel), 'utf8');

  // One commit in the fake repo that replaces one line in each named file; returns its 7-character sha.
  f.change = (subject, edits) => {
    for (const [rel, from, to] of edits) {
      const text = f.read(rel);
      assert.ok(text.includes(from), `fixture: ${rel} holds ${from}`);
      put(join(f.repo, rel), text.replace(from, to));
    }
    return commitAll(f.repo, subject);
  };

  // Writes and commits the Review Record and its view in the Home Repo.
  f.seed = (causes) => {
    put(join(f.home, RECORD), `${JSON.stringify(buildRecord(f, causes), null, 2)}\n`);
    put(join(f.home, VIEW), '# Review Record\n');
    commitAll(f.home, 'chore: records');
  };

  f.record = () => JSON.parse(readFileSync(join(f.home, RECORD), 'utf8'));
  f.cause = (id) => f.record().causes.find((c) => c.id === id);
  f.runs = () =>
    readFileSync(runsFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  f.failScript = (code) => put(exitFile, String(code));
  f.state = () => ({ repo: repoState(f.repo), home: repoState(f.home), runs: f.runs() });

  f.run = (...args) => {
    const env = { ...process.env, TZ: 'UTC', WORKFLOW_HOME: f.home, SKILL_REVIEW_NOW: NOW };
    delete env.NODE_TEST_CONTEXT;
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: f.repo, env, encoding: 'utf8' });
    return {
      code: res.status,
      stdout: res.stdout,
      stderr: res.stderr,
      lines: res.stdout.split('\n').filter((l) => l !== ''),
    };
  };

  return f;
}

function cause(id, fields = {}) {
  return {
    id,
    part: 'pull-work',
    step: 'Dispatch',
    description: 'The step does not name the Card to dispatch.',
    state: 'confirmed',
    impact: 'High',
    observations: [],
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
    ...fields,
  };
}

// The fields `fix-commit` leaves on a Cause it fixed.
const changed = (sha) => ({
  state: 'changed',
  changeCommit: sha,
  confidence: 70,
  applied: [{ commit: sha, at: FIXED_AT }],
});

const settled = (commit, result) => ({ commit, confidence: 70, result, settledAt: FIXED_AT });

// A format 2 Review Record in which every Cause has 2 High Observations, and one earlier install.
function buildRecord(f, causes) {
  const observations = [];
  let next = 1;
  const withObservations = causes.map((c) => {
    const ids = [0, 1].map(() => {
      const id = `O${String(next).padStart(2, '0')}`;
      next += 1;
      observations.push({
        id,
        skill: c.part,
        harness: 'Claude Code',
        conversation: `conv-${id}`,
        time: '2026-11-25T10:00:00.000Z',
        position: 3,
        agentLog: null,
        description: 'The skill dispatched the wrong Card.',
        outcomes: [{ outcome: 'The work needs rework.', impact: 'High', reason: 'The Card is lost.' }],
        impact: 'High',
        kind: 'rule adherence',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: [c.id],
        recordedAt: '2026-11-26T10:00:00.000Z',
      });
      return id;
    });
    return { ...c, observations: ids };
  });
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations,
    causes: withObservations,
    installs: [{ version: '3f9a2c1', source: f.baseSha, at: '2026-11-24T08:00:00.000Z', contains: [] }],
    nextObservation: next,
    nextCause: Math.max(...causes.map((c) => Number(c.id.slice(1)))) + 1,
  };
}

// The one fix of `C03` in pull-work Dispatch.
const fixC03 = (f) =>
  f.change('fix(pull-work): name the Card (C03)', [[PULL_WORK, 'Dispatch the Card.', 'Dispatch the named Card.']]);

const fixC05 = (f) =>
  f.change('fix(brain-storm): ask first (C05)', [[BRAIN_STORM, 'Dispatch the Card.', 'Ask before you dispatch.']]);

// Asserts the one failure line, exit 1, and that neither repo changed and the script did not run again.
function assertRefused(f, args, line) {
  const before = f.state();
  const res = f.run(...args);
  assert.equal(res.stdout, `${line}\n`, `${args.join(' ')}: ${res.stderr}`);
  assert.equal(res.code, 1, `${args.join(' ')} exit code`);
  assert.deepEqual(f.state(), before, `${args.join(' ')} changed something`);
}

// Asserts that `fix-undo-check` prints these three lines, exits 0, and changes nothing.
function assertCheck(f, id, { part = 'pull-work', step = 'Dispatch', sha, subject, impact = 'High', description }) {
  const before = f.state();
  const res = f.run('fix-undo-check', id);
  assert.deepEqual(
    res.lines,
    [
      `Part: ${part} - Step "${step}"`,
      `Commit to revert: ${sha} ${subject}`,
      `Cause: ${id}, ${impact}: ${description ?? 'The step does not name the Card to dispatch.'}`,
    ],
    res.stderr,
  );
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(f.state(), before, 'fix-undo-check changed something');
}

// Asserts that HEAD of the fake repo is the one new revert commit of `sha`, on a clean tree.
function assertRevertCommit(f, countBefore, { id, part = 'pull-work', sha }) {
  assert.equal(commitCount(f.repo), countBefore + 1, 'one new commit in the fake repo');
  assert.equal(git(f.repo, 'log', '-1', '--format=%s'), `revert(${part}): undo ${id}`);
  assert.equal(git(f.repo, 'log', '-1', '--format=%b'), `Refs: ${sha}`);
  assert.equal(git(f.repo, 'status', '--porcelain', '--untracked-files=all'), '');
}

// Asserts the record fields an undone Cause holds.
function assertUndone(record, id, sha) {
  const c = record.causes.find((x) => x.id === id);
  assert.equal(c.state, 'confirmed');
  assert.equal(c.changeCommit, null);
  assert.equal(c.trackerCommitAt, null);
  assert.equal(c.confidence, null);
  assert.equal(c.dismissed, null);
  assert.deepEqual(c.chances, []);
  assert.deepEqual(c.reverted, [sha]);
}

// Asserts the one new Home Repo commit of an undo, holding only the record and its view.
function assertHomeCommit(f, countBefore, id) {
  assert.equal(commitCount(f.home), countBefore + 1, 'one new commit in the Home Repo');
  assert.equal(git(f.home, 'log', '-1', '--format=%s'), `docs(skill-review): undo ${id}`);
  assert.deepEqual(committedFiles(f.home), [VIEW, RECORD].sort());
  assert.equal(git(f.home, 'status', '--porcelain', '--untracked-files=all'), '');
}

test('[R72-07] fix-undo-check states the Part, the commit, and the Cause and changes nothing', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.seed([cause('C03', changed(sha))]);

  assertCheck(f, 'C03', { sha, subject: 'fix(pull-work): name the Card (C03)' });
  assert.deepEqual(f.runs(), []);
});

test('[R72-08] fix-undo reverts one fixed Cause, installs once, and commits the records', (t) => {
  const f = makeFixture(t);
  const original = f.read(PULL_WORK);
  const sha03 = fixC03(f);
  const sha05 = fixC05(f);
  const brainAfterFix = f.read(BRAIN_STORM);
  f.seed([cause('C03', changed(sha03)), cause('C05', { part: 'brain-storm', ...changed(sha05) })]);
  const c05Before = f.cause('C05');
  const installsBefore = f.record().installs;
  const repoCount = commitCount(f.repo);
  const homeCount = commitCount(f.home);

  const res = f.run('fix-undo', 'C03');

  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assert.ok(res.lines.includes(SCRIPT_VERSION), res.stdout);
  assert.ok(res.lines.includes(SCRIPT_FILES), res.stdout);
  assert.ok(!res.lines.some((l) => l.startsWith('fix-cause failed:')), res.stdout);
  assertRevertCommit(f, repoCount, { id: 'C03', sha: sha03 });
  assert.deepEqual(committedFiles(f.repo), [PULL_WORK]);
  assert.equal(f.read(PULL_WORK), original);
  assert.equal(f.read(BRAIN_STORM), brainAfterFix);

  assert.equal(f.runs().length, 1, 'the Update Script ran once');
  assert.equal(f.runs()[0].length, 1);
  samePath(f.runs()[0][0], f.home);

  const record = f.record();
  assertUndone(record, 'C03', sha03);
  assert.deepEqual(f.cause('C05'), c05Before);
  assert.deepEqual(record.installs, [
    ...installsBefore,
    { version: '7e8d9f0', source: git(f.repo, 'rev-parse', '--short=7', 'HEAD'), at: NOW, contains: [sha05] },
  ]);
  const view = readFileSync(join(f.home, VIEW), 'utf8');
  assert.ok(view.includes('### C03 pull-work Dispatch\nState: confirmed\n'), view);
  assert.ok(view.includes('### C05 brain-storm Dispatch\nState: changed, installed 7e8d9f0\n'), view);
  assertHomeCommit(f, homeCount, 'C03');
});

test('[R72-09] fix-undo reverts a commit that only fixes[] holds after an unchanged result', (t) => {
  const f = makeFixture(t);
  const older = f.change('fix(pull-work): shorten the brief (C03)', [[PULL_WORK, 'Write the brief.', 'Write a short brief.']]);
  const afterOlder = f.read(PULL_WORK);
  const newer = fixC03(f);
  f.seed([
    cause('C03', {
      state: 'confirmed',
      fixes: [settled(older, 'unchanged'), settled(newer, 'unchanged')],
      applied: [
        { commit: older, at: FIXED_AT },
        { commit: newer, at: FIXED_AT },
      ],
    }),
  ]);
  const fixesBefore = f.cause('C03').fixes;

  assertCheck(f, 'C03', { sha: newer, subject: 'fix(pull-work): name the Card (C03)' });
  const repoCount = commitCount(f.repo);
  const homeCount = commitCount(f.home);
  const res = f.run('fix-undo', 'C03');

  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assertRevertCommit(f, repoCount, { id: 'C03', sha: newer });
  assert.equal(f.read(PULL_WORK), afterOlder);
  assert.equal(f.runs().length, 1);
  assertUndone(f.record(), 'C03', newer);
  assert.deepEqual(f.cause('C03').fixes, fixesBefore);
  assertHomeCommit(f, homeCount, 'C03');
});

test('[R72-10] fix-undo reverts the commit of an improved Cause and confirms it', (t) => {
  const f = makeFixture(t);
  const original = f.read(PULL_WORK);
  const sha = f.change('fix(code-review): name the Card (C03)', [[PULL_WORK, 'Dispatch the Card.', 'Dispatch the named Card.']]);
  const chance = (n) => ({ conversation: `Claude Code:clean-${n}`, answer: 'no', at: FIXED_AT });
  f.seed([
    cause('C03', {
      ...changed(sha),
      part: 'code review',
      state: 'improved',
      chances: [chance(1), chance(2)],
      fixes: [settled(sha, 'improved')],
    }),
  ]);
  const fixesBefore = f.cause('C03').fixes;
  const repoCount = commitCount(f.repo);
  const homeCount = commitCount(f.home);

  const res = f.run('fix-undo', 'C03');

  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assertRevertCommit(f, repoCount, { id: 'C03', part: 'code-review', sha });
  assert.equal(f.read(PULL_WORK), original);
  assert.equal(f.runs().length, 1);
  assertUndone(f.record(), 'C03', sha);
  assert.deepEqual(f.cause('C03').fixes, fixesBefore);
  assertHomeCommit(f, homeCount, 'C03');
});

test('[R72-11] an unknown Cause ID fails with unknown-cause and changes nothing', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.seed([cause('C03', changed(sha))]);

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C99'], 'fix-cause failed: unknown-cause: C99');
  }
  assert.deepEqual(f.runs(), []);
});

test('[R72-12] a never-fixed Cause and an already undone Cause fail with not-applied', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.seed([
    cause('C03', { state: 'confirmed', fixes: [settled(sha, 'unchanged')], applied: [{ commit: sha, at: FIXED_AT }] }),
    cause('C07', { step: 'Report' }),
  ]);

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C07'], 'fix-cause failed: not-applied: C07');
  }
  assert.deepEqual(f.runs(), []);

  const first = f.run('fix-undo', 'C03');
  assert.equal(first.code, 0, `${first.stdout}${first.stderr}`);
  assert.equal(git(f.repo, 'log', '-1', '--format=%s'), 'revert(pull-work): undo C03');

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C03'], 'fix-cause failed: not-applied: C03');
  }
  assert.equal(f.runs().length, 1);
});

test('[R72-13] a later commit on the same lines fails with revert-conflict and both repos are unchanged', (t) => {
  const f = makeFixture(t);
  const sha = f.change('fix(pull-work): name the Card (C03)', [
    [PULL_WORK, 'Dispatch the Card.', 'Dispatch the named Card.'],
    [PULL_NOTES, 'Notes for pull-work.', 'Notes: name the Card.'],
  ]);
  f.change('feat(pull-work): dispatch in order', [[PULL_WORK, 'Dispatch the named Card.', 'Dispatch each named Card in order.']]);
  f.seed([cause('C03', changed(sha))]);

  assertRefused(f, ['fix-undo', 'C03'], `fix-cause failed: revert-conflict: ${PULL_WORK}`);
  assert.deepEqual(f.runs(), []);
});

test('[R72-14] a dirty tree fails with dirty-tree and nothing changes', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.seed([cause('C03', changed(sha))]);
  put(join(f.repo, BRAIN_STORM), `${f.read(BRAIN_STORM)}Unsaved work.\n`);
  put(join(f.repo, 'notes.txt'), 'notes\n');

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C03'], `fix-cause failed: dirty-tree: ${BRAIN_STORM}, notes.txt`);
  }
  assert.deepEqual(f.runs(), []);
});

test('[R72-15] a failing Update Script keeps the revert commit and the confirmed Cause and adds no install', (t) => {
  const f = makeFixture(t);
  const original = f.read(PULL_WORK);
  const sha = fixC03(f);
  f.seed([cause('C03', changed(sha))]);
  f.failScript(1);
  const installsBefore = f.record().installs;
  const repoCount = commitCount(f.repo);
  const homeCount = commitCount(f.home);

  const res = f.run('fix-undo', 'C03');

  assert.equal(res.lines.at(-1), 'fix-cause failed: update-home-failed: exit 1', `${res.stdout}${res.stderr}`);
  assert.equal(res.code, 1);
  assert.ok(res.lines.includes(SCRIPT_FAILURE), res.stdout);
  assertRevertCommit(f, repoCount, { id: 'C03', sha });
  assert.equal(f.read(PULL_WORK), original);
  assert.equal(f.runs().length, 1);
  assertUndone(f.record(), 'C03', sha);
  assert.deepEqual(f.record().installs, installsBefore);
  assertHomeCommit(f, homeCount, 'C03');
});

// `C01`, `C02`, and `C04` each record one commit: two as their change commit and `C04` only in `applied[]`.
// They are stored out of ID order.
function sharedFixture(t) {
  const f = makeFixture(t);
  const sha = f.change('fix(pull-work): one change for three Causes', [
    [PULL_WORK, 'Dispatch the Card.', 'Dispatch the named Card.'],
  ]);
  const setup = { state: 'changed', changeCommit: sha, trackerCommitAt: FIXED_AT };
  f.seed([
    cause('C04', { step: 'Report', applied: [{ commit: sha, at: FIXED_AT }] }),
    cause('C02', setup),
    cause('C01', { ...setup, step: 'Brief' }),
  ]);
  return { f, sha };
}

test('[R72-17] fix-undo-check on a shared commit names every other Cause and changes nothing', (t) => {
  const { f, sha } = sharedFixture(t);

  assertRefused(f, ['fix-undo-check', 'C02'], `fix-cause failed: shared-commit: ${sha} is shared with C01, C04`);
  assert.deepEqual(f.runs(), []);
});

test('[R72-18] fix-undo on a shared commit reverts nothing, runs no script, and changes nothing', (t) => {
  const { f, sha } = sharedFixture(t);

  assertRefused(f, ['fix-undo', 'C02'], `fix-cause failed: shared-commit: ${sha} is shared with C01, C04`);
  assert.deepEqual(f.runs(), []);
});

test('[R72-19] a commit held only in fixes[] of a dismissed Cause is shared', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.seed([
    cause('C03', changed(sha)),
    cause('C05', {
      step: 'Report',
      state: 'dismissed',
      dismissed: { reason: 'model habit', name: 'one model' },
      fixes: [settled(sha, 'unchanged')],
    }),
  ]);

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C03'], `fix-cause failed: shared-commit: ${sha} is shared with C05`);
  }
  assert.deepEqual(f.runs(), []);
});

test('[R72-20] a shared commit with a later commit on the same lines fails with shared-commit', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.change('feat(pull-work): dispatch in order', [[PULL_WORK, 'Dispatch the named Card.', 'Dispatch each named Card in order.']]);
  f.seed([cause('C03', changed(sha)), cause('C05', { ...changed(sha), step: 'Report' })]);

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C03'], `fix-cause failed: shared-commit: ${sha} is shared with C05`);
  }
  assert.deepEqual(f.runs(), []);
});

test('[R72-21] fix-undo reverts the latest own commit when an earlier one is shared', (t) => {
  const f = makeFixture(t);
  const shared = f.change('fix(pull-work): shorten the brief', [[PULL_WORK, 'Write the brief.', 'Write a short brief.']]);
  const afterShared = f.read(PULL_WORK);
  const own = fixC03(f);
  f.seed([
    cause('C03', {
      ...changed(own),
      fixes: [settled(shared, 'unchanged')],
      applied: [
        { commit: shared, at: FIXED_AT },
        { commit: own, at: FIXED_AT },
      ],
    }),
    cause('C05', { step: 'Brief', fixes: [settled(shared, 'unchanged')] }),
  ]);
  const c05Before = f.cause('C05');
  const repoCount = commitCount(f.repo);
  const homeCount = commitCount(f.home);

  const res = f.run('fix-undo', 'C03');

  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assertRevertCommit(f, repoCount, { id: 'C03', sha: own });
  assert.equal(f.read(PULL_WORK), afterShared);
  assert.equal(f.runs().length, 1);
  assertUndone(f.record(), 'C03', own);
  assert.deepEqual(f.cause('C05'), c05Before);
  assertHomeCommit(f, homeCount, 'C03');
});

test('[R72-22] a Git hook that rejects the revert commit fails with commit-failed and both repos are unchanged', (t) => {
  const f = makeFixture(t);
  const sha = fixC03(f);
  f.seed([cause('C03', changed(sha))]);
  const problem = 'hook rejects the revert commit';
  const hooks = join(f.repo, '.git', 'hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, 'pre-commit'), `#!/bin/sh\necho "${problem}" >&2\nexit 1\n`, { mode: 0o755 });
  git(f.repo, 'config', 'core.hooksPath', hooks);
  const probe = spawnSync('git', ['commit', '--allow-empty', '-m', 'probe'], { cwd: f.repo, encoding: 'utf8' });
  assert.equal(probe.status, 1, 'fixture: the hook rejects a commit');
  assert.equal(`${probe.stdout}${probe.stderr}`.trim(), problem, 'fixture: the hook line is all git prints');

  assertRefused(f, ['fix-undo', 'C03'], `fix-cause failed: commit-failed: ${problem}`);
  assert.equal(git(f.repo, 'status', '--porcelain', '--untracked-files=all'), '');
  assert.equal(git(f.home, 'status', '--porcelain', '--untracked-files=all'), '');
  for (const leftover of ['REVERT_HEAD', 'MERGE_MSG', 'sequencer']) {
    assert.equal(existsSync(join(f.repo, '.git', leftover)), false, `leftover revert state: ${leftover}`);
  }
  assert.deepEqual(f.runs(), []);
});

test('[R73-05] a repo without language-addons/ fails with not-personal-workflow and nothing changes', (t) => {
  const f = makeFixture(t, { languageAddons: false });
  const sha = fixC03(f);
  f.seed([cause('C03', changed(sha))]);

  for (const command of ['fix-undo-check', 'fix-undo']) {
    assertRefused(f, [command, 'C03'], NOT_HERE);
  }
  assert.deepEqual(f.runs(), []);
});
