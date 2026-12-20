import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const NOT_PERSONAL = 'fix-cause failed: not-personal-workflow: run it in Personal.Workflow';

// The file each pick edits.
const FILE = {
  C03: 'core/skills/pull-work/SKILL.md',
  C05: 'core/skills/incubate/SKILL.md',
  C06: 'core/skills/brain-storm/SKILL.md',
  C07: 'core/user-interaction.md',
};

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);

// Every file under `dir` outside `.git`, as relative path -> bytes.
function snapshot(dir) {
  const out = {};
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
      else out[childRel] = readFileSync(join(abs, entry.name)).toString('base64');
    }
  };
  walk(dir, '');
  return out;
}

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

// Confirmed C05 (Critical), C03 (High), C07 (Medium): the R68 order is C05, C03, C07.
function reviewRecord() {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [
      observation('O01', 'C05', 'Critical'),
      observation('O02', 'C03', 'High'),
      observation('O03', 'C03', 'High'),
      observation('O04', 'C07', 'Medium'),
      observation('O05', 'C07', 'Medium'),
    ],
    causes: [
      cause('C03', 'pull-work', 'Pick the Card', 'High', ['O02', 'O03']),
      cause('C05', 'incubate', 'Shape the idea', 'Critical', ['O01']),
      cause('C07', 'user interaction', 'Ask the Developer', 'Medium', ['O04', 'O05']),
    ],
    installs: [],
    nextObservation: 6,
    nextCause: 8,
  };
}

// One confirmed question gap Cause for Area `5: inputs` with 2 requirements misses.
function gapRecord() {
  const miss = { skill: 'work-planner', missLabel: 'requirements miss', askingSkill: 'brain-storm', area: ['5: inputs'] };
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [observation('O01', 'C06', 'High', miss), observation('O02', 'C06', 'High', miss)],
    causes: [cause('C06', 'brain-storm', 'Ask the root branches', 'High', ['O01', 'O02'], { gapArea: '5: inputs' })],
    installs: [],
    nextObservation: 3,
    nextCause: 7,
  };
}

const PICKS = {
  C03: { type: 'refactor', subject: 'name the card before work starts', confidence: 60 },
  C05: { type: 'fix', subject: 'ask before rewriting a note', confidence: 70 },
  C06: { type: 'feat', subject: 'ask for the inputs' },
  C07: { type: 'docs', subject: 'ask one question at a time', confidence: 80 },
};

const SUBJECT = {
  C03: 'refactor(pull-work): name the card before work starts (C03)',
  C05: 'fix(incubate): ask before rewriting a note (C05)',
  C06: 'feat(brain-storm): ask for the inputs (C06)',
  C07: 'docs(user-interaction): ask one question at a time (C07)',
};

function pick(id, files = [FILE[id]]) {
  const { type, subject, confidence } = PICKS[id];
  return {
    cause: id,
    files,
    change: 'Tell the agent to ask first.',
    ...(confidence === undefined ? {} : { confidence, other: 'A model habit can also explain it.' }),
    canGoWrong: [{ behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' }],
    canGoRight: 'The note keeps its text.',
    type,
    subject,
  };
}

// A stub body: true when any Markdown file under the fake repo's `core/` holds `marker`.
const markedSource = (pw) => `
const ROOT = ${JSON.stringify(pw)};
function marked(marker, dir = join(ROOT, 'core')) {
  return readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory()
    ? marked(marker, join(dir, e.name))
    : e.name.endsWith('.md') && readFileSync(join(dir, e.name), 'utf8').includes(marker)));
}
`;

// Fails on `BREAKS-WORKFLOW-CHECK`, or when the child still has WORKFLOW_HOME or NODE_TEST_CONTEXT.
const workflowCheckStub = (pw, log) => `import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
${markedSource(pw)}
appendFileSync(${JSON.stringify(log)}, 'workflow-check\\n');
console.log('workflow-check stub output');
const leaked = process.env.WORKFLOW_HOME !== undefined || process.env.NODE_TEST_CONTEXT !== undefined;
process.exit(leaked || marked('BREAKS-WORKFLOW-CHECK') ? 1 : 0);
`;

// Fails on `BREAKS-SUITE`; on `WRITES-NOTES` it also leaves an unplanned notes.txt behind and passes.
const guardStub = (pw, log) => `import assert from 'node:assert/strict';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
${markedSource(pw)}
test('stub guard suite', () => {
  appendFileSync(${JSON.stringify(log)}, 'suite\\n');
  assert.equal(process.env.WORKFLOW_HOME, undefined);
  if (marked('WRITES-NOTES')) writeFileSync(join(ROOT, 'notes.txt'), 'written by the suite\\n');
  assert.equal(marked('BREAKS-SUITE'), false);
});
`;

const PASSING_STUB = `import test from 'node:test';
test('stub passing suite', () => {});
`;

// <home> is a git Home Repo holding `record`; <pw> is a git fake Personal.Workflow. `guardDir` is the folder
// of the one suite that can fail; `tests/` always holds a suite. The plan file lies outside both repos.
function fixture(t, { record = reviewRecord(), picks = [pick('C05')], guardDir = 'tests', addons = true } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s06-')));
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
    return res.stdout.trim();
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

  init(home);
  putJson(join(home, 'skill-review', 'review-record.json'), record);
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, 'update-home\\n');\n`);
  if (addons) put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  put(join(pw, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), workflowCheckStub(pw, log));
  for (const dir of ['tests', 'core/tools/workflow-check/tests', 'core/tools/workflow-core/tests']) {
    if (!(guardDir === dir || guardDir.startsWith(`${dir}/`))) put(join(pw, ...dir.split('/'), 'passing.test.mjs'), PASSING_STUB);
  }
  put(join(pw, ...guardDir.split('/'), 'guard.test.mjs'), guardStub(pw, log));
  for (const [id, file] of Object.entries(FILE)) put(join(pw, file), `# ${id} part\n\nShape the work.\n`);
  commitAll(pw, 'chore: init workflow');

  putJson(plan, { picks });

  const abs = (repo, file) => join(repo, ...file.split('/'));
  const recordFile = join(home, 'skill-review', 'review-record.json');
  return {
    home,
    pw,
    abs: (file) => abs(pw, file),
    git: (args) => git(pw, args),
    head: () => git(pw, ['rev-parse', 'HEAD']),
    homeHead: () => git(home, ['rev-parse', 'HEAD']),
    status: () => git(pw, ['status', '--porcelain', '--untracked-files=all']),
    bytes: (file) => readFileSync(abs(pw, file)),
    // The edit a pick makes before `fix-commit`: one added line.
    edit(file, line = 'Ask before you rewrite.') {
      const target = abs(pw, file);
      const before = existsSync(target) ? readFileSync(target, 'utf8') : '';
      put(target, `${before}${line}\n`);
    },
    record: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    ran: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    commitsSince: (base) => git(pw, ['rev-list', '--reverse', `${base}..HEAD`]).split('\n').filter(Boolean),
    subject: (sha) => git(pw, ['log', '-1', '--format=%s', sha]),
    pathsOf: (sha) => git(pw, ['show', '--name-only', '--format=', sha]).split('\n').filter(Boolean),
    run(id, cwd = pw) {
      const res = spawnSync(process.execPath, [CLI, 'fix-commit', plan, id], { cwd, env, encoding: 'utf8', timeout: 90000 });
      return { code: res.status, stdout: (res.stdout ?? '').replace(/\r/g, ''), stderr: res.stderr ?? '' };
    },
  };
}

const causeOf = (record, id) => record.causes.find((c) => c.id === id);

function assertLine(res, line) {
  assert.equal(res.stdout, `${line}\n`, `stderr: ${res.stderr}`);
}

// A successful pick: exit 0 and the one `fixed` line naming the 7-character HEAD commit, which it returns.
function assertFixed(f, res, id) {
  const sha = f.head().slice(0, 7);
  assertLine(res, `fix-cause: fixed ${id} in ${sha}`);
  assert.equal(res.code, 0, res.stderr);
  return sha;
}

// A `check-failed` pick: exit 1 and that one line.
function assertCheckFailed(res, line) {
  assertLine(res, line);
  assert.equal(res.code, 1, res.stderr);
}

// A refused pick: one `check-failed` line, no commit in either repo, the Review Record as it was (so the Cause
// stays confirmed), and the pick's file byte-identical to before the edit.
function assertRefused(f, res, { line, base, homeBase, record, file, original }) {
  assertCheckFailed(res, line);
  assert.equal(f.head(), base, 'no commit in the fake repo');
  assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
  assert.deepEqual(f.record(), record);
  assert.equal(causeOf(f.record(), 'C05').state, 'confirmed');
  assert.deepEqual(f.bytes(file), original);
}

// The state to compare against after a refused C05 pick; read it before the edit.
const before = (f) => ({
  base: f.head(),
  homeBase: f.homeHead(),
  record: f.record(),
  file: FILE.C05,
  original: f.bytes(FILE.C05),
});

test('[R70-06] a passing pick makes one commit of the edited path and marks C05 changed', (t) => {
  const f = fixture(t);
  const base = f.head();
  const homeBase = f.homeHead();
  const record = f.record();
  f.edit(FILE.C05);
  const edited = f.bytes(FILE.C05);

  const res = f.run('C05');

  const sha = assertFixed(f, res, 'C05');
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.equal(f.subject('HEAD'), SUBJECT.C05);
  assert.deepEqual(f.pathsOf('HEAD'), [FILE.C05]);
  assert.deepEqual(f.bytes(FILE.C05), edited);
  assert.equal(f.status(), '');
  const after = f.record();
  assert.equal(causeOf(after, 'C05').state, 'changed');
  assert.equal(causeOf(after, 'C05').changeCommit, sha);
  assert.equal(causeOf(after, 'C05').confidence, 70);
  assert.equal(causeOf(after, 'C05').trackerCommitAt, null);
  assert.deepEqual(causeOf(after, 'C05').chances, []);
  assert.deepEqual(causeOf(after, 'C03'), causeOf(record, 'C03'));
  assert.deepEqual(causeOf(after, 'C07'), causeOf(record, 'C07'));
  assert.deepEqual(after.observations, record.observations);
  assert.deepEqual(after.installs, []);
  assert.equal(f.homeHead(), homeBase, 'no new commit in the Home Repo');
  assert.ok(f.ran().includes('workflow-check'), 'workflow-check ran');
  assert.ok(f.ran().includes('suite'), 'the test suite ran');
  assert.ok(!f.ran().includes('update-home'), 'the Update Script did not run');
});

test('[R70-07] picks C05, C03, C07 run in turn from one plan make three commits', (t) => {
  const order = ['C05', 'C03', 'C07'];
  const f = fixture(t, { picks: order.map((id) => pick(id)) });
  const base = f.head();
  const homeBase = f.homeHead();

  const shas = order.map((id) => {
    f.edit(FILE[id]);
    return assertFixed(f, f.run(id), id);
  });

  const commits = f.commitsSince(base);
  assert.deepEqual(commits.map((c) => c.slice(0, 7)), shas);
  assert.deepEqual(commits.map((c) => f.subject(c)), order.map((id) => SUBJECT[id]));
  assert.deepEqual(commits.map((c) => f.pathsOf(c)), order.map((id) => [FILE[id]]));
  assert.equal(f.status(), '');
  const record = f.record();
  assert.deepEqual(order.map((id) => causeOf(record, id).state), ['changed', 'changed', 'changed']);
  assert.deepEqual(order.map((id) => causeOf(record, id).changeCommit), shas);
  assert.deepEqual(order.map((id) => causeOf(record, id).confidence), [70, 60, 80]);
  assert.equal(f.homeHead(), homeBase, 'no new commit in the Home Repo');
});

test('[R70-08] a failing test suite restores the edit and C05 stays confirmed', async (t) => {
  const folders = ['tests/skill-review', 'core/tools/workflow-check/tests/acceptance', 'core/tools/workflow-core/tests/acceptance'];
  for (const guardDir of folders) {
    await t.test(`failing suite in ${guardDir}`, (s) => {
      const f = fixture(s, { guardDir });
      const state = before(f);
      f.edit(FILE.C05, 'BREAKS-SUITE');

      const res = f.run('C05');

      assertRefused(f, res, { ...state, line: 'check-failed: C05: test suite failed' });
      assert.equal(f.status(), '');
    });
  }
});

test('[R70-09] a failing workflow-check restores the edit and C05 stays confirmed', (t) => {
  const f = fixture(t);
  const state = before(f);
  f.edit(FILE.C05, 'BREAKS-WORKFLOW-CHECK');

  const res = f.run('C05');

  assertRefused(f, res, { ...state, line: 'check-failed: C05: workflow-check failed' });
  assert.equal(f.status(), '');
});

test('[R70-10] a failing check removes a new planned file', async (t) => {
  const added = 'core/skills/incubate/references/questions.md';
  for (const staged of [false, true]) {
    await t.test(staged ? 'the new file is staged' : 'the new file is untracked', (s) => {
      const f = fixture(s, { picks: [pick('C05', [added])] });
      const state = before(f);
      f.edit(added, 'BREAKS-SUITE');
      if (staged) f.git(['add', '--', added]);

      const res = f.run('C05');

      assertRefused(f, res, { ...state, line: 'check-failed: C05: test suite failed' });
      assert.equal(existsSync(f.abs(added)), false, 'the new file is removed');
      assert.equal(f.status(), '');
    });
  }
});

test('[R70-11] an unplanned notes.txt refuses the pick, restores the edit, and keeps notes.txt', async (t) => {
  const line = 'check-failed: C05: unplanned change: notes.txt';

  await t.test('notes.txt lies beside the edit', (s) => {
    const f = fixture(s);
    const state = before(f);
    f.edit(FILE.C05);
    put(f.abs('notes.txt'), 'my own notes\n');

    const res = f.run('C05');

    assertRefused(f, res, { ...state, line });
    assert.equal(readFileSync(f.abs('notes.txt'), 'utf8'), 'my own notes\n');
    assert.equal(f.status(), '?? notes.txt');
  });

  await t.test('notes.txt appears while the checks run', (s) => {
    const f = fixture(s);
    const state = before(f);
    f.edit(FILE.C05, 'WRITES-NOTES');

    const res = f.run('C05');

    assertRefused(f, res, { ...state, line });
    assert.equal(readFileSync(f.abs('notes.txt'), 'utf8'), 'written by the suite\n');
    assert.equal(f.status(), '?? notes.txt');
  });
});

test('[R70-12] a pick with no edit is refused', (t) => {
  const f = fixture(t);
  const state = before(f);

  const res = f.run('C05');

  assertRefused(f, res, { ...state, line: 'check-failed: C05: no edit' });
  assert.equal(f.status(), '');
});

test('[R70-13] when C03 fails and C07 then passes, only C07 is committed', (t) => {
  const f = fixture(t, { picks: [pick('C03'), pick('C07')] });
  const base = f.head();
  const homeBase = f.homeHead();
  const record = f.record();
  const original = f.bytes(FILE.C03);

  f.edit(FILE.C03, 'BREAKS-SUITE');
  const failed = f.run('C03');

  assertCheckFailed(failed, 'check-failed: C03: test suite failed');
  assert.equal(f.head(), base);
  assert.deepEqual(f.bytes(FILE.C03), original);

  f.edit(FILE.C07);
  const passed = f.run('C07');

  const sha = assertFixed(f, passed, 'C07');
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.equal(f.subject('HEAD'), SUBJECT.C07);
  assert.deepEqual(f.pathsOf('HEAD'), [FILE.C07]);
  assert.deepEqual(f.bytes(FILE.C03), original);
  assert.equal(f.status(), '');
  const after = f.record();
  assert.deepEqual(causeOf(after, 'C03'), causeOf(record, 'C03'));
  assert.equal(causeOf(after, 'C03').state, 'confirmed');
  assert.equal(causeOf(after, 'C07').state, 'changed');
  assert.equal(causeOf(after, 'C07').changeCommit, sha);
  assert.equal(f.homeHead(), homeBase, 'no new commit in the Home Repo');
});

test('[R70-16] a Git hook that rejects the commit restores the edit and C05 stays confirmed', (t) => {
  const f = fixture(t);
  // Added after the fixture's own commit. Git for Windows runs it with `sh`; elsewhere it must be executable.
  const hook = f.abs('.git/hooks/pre-commit');
  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\necho 'hook rejects this commit' >&2\nexit 1\n", { mode: 0o755 });
  const state = before(f);
  f.edit(FILE.C05);

  const res = f.run('C05');

  // `<problem>` is the first output line of the failed `git commit`, as `commitPaths` returns it.
  assertRefused(f, res, { ...state, line: 'check-failed: C05: commit failed: hook rejects this commit' });
  assert.equal(f.status(), '', 'nothing stays staged or changed');
  assert.ok(f.ran().includes('workflow-check'), 'workflow-check ran before the commit');
  assert.ok(f.ran().includes('suite'), 'the test suite ran before the commit');
});

test('[R69-09] a question gap pick marks the Cause changed with confidence null', (t) => {
  const f = fixture(t, { record: gapRecord(), picks: [pick('C06')] });
  f.edit(FILE.C06);

  const res = f.run('C06');

  const sha = assertFixed(f, res, 'C06');
  assert.equal(f.subject('HEAD'), SUBJECT.C06);
  const changed = causeOf(f.record(), 'C06');
  assert.equal(changed.state, 'changed');
  assert.equal(changed.changeCommit, sha);
  assert.strictEqual(changed.confidence, null);
  assert.equal(changed.gapArea, '5: inputs');
});

test('[R61-12] a passing pick records the source repo root and the applied commit and time', (t) => {
  // C05 was fixed once before, came back unchanged, and is confirmed again.
  const earlier = { commit: '1a2b3c4', at: '2026-11-25T10:00:00Z' };
  const settled = { commit: '1a2b3c4', confidence: 60, result: 'unchanged', settledAt: '2026-11-27T10:00:00Z' };
  const record = reviewRecord();
  Object.assign(causeOf(record, 'C05'), { applied: [earlier], fixes: [settled] });
  const f = fixture(t, { record });
  f.edit(FILE.C05);

  // Run from a subfolder: the source is the repository root, not the current folder.
  const res = f.run('C05', f.abs('core/skills'));

  const sha = assertFixed(f, res, 'C05');
  assert.deepEqual(f.pathsOf('HEAD'), [FILE.C05]);
  const after = f.record();
  assert.equal(typeof after.source, 'string');
  assert.equal(realpathSync.native(after.source), f.pw);
  const { applied, fixes } = causeOf(after, 'C05');
  assert.equal(applied.length, 2);
  assert.deepEqual(applied[0], earlier);
  assert.equal(applied[1].commit, sha);
  assert.equal(Date.parse(applied[1].at), Date.parse(NOW));
  assert.deepEqual(fixes, [settled]);
});

test('[R73-03] a repo without language-addons/ is refused and nothing changes', (t) => {
  const f = fixture(t, { addons: false });
  f.edit(FILE.C05);
  const state = { pw: snapshot(f.pw), home: snapshot(f.home), head: f.head(), homeHead: f.homeHead(), status: f.status() };

  const res = f.run('C05');

  assertLine(res, NOT_PERSONAL);
  assert.equal(res.code, 1, res.stderr);
  assert.deepEqual(snapshot(f.pw), state.pw);
  assert.deepEqual(snapshot(f.home), state.home);
  assert.equal(f.head(), state.head);
  assert.equal(f.homeHead(), state.homeHead);
  assert.equal(f.status(), state.status);
  assert.deepEqual(f.ran(), [], 'no check and no Update Script ran');
});
