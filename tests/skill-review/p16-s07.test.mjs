import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-12-19T15:00:00Z';

const PULL_WORK = 'core/skills/pull-work/SKILL.md';
const INCUBATE = 'core/skills/incubate/SKILL.md';
const COMMIT_SKILL = 'core/skills/conventional-commit/SKILL.md';
const ADDON = 'language-addons/node/harness/SKILL.md';

const WC_TESTS = 'core/tools/workflow-check/tests/';
const CORE_TESTS = 'core/tools/workflow-core/tests/';
const ALL_THREE = `tests/, ${WC_TESTS}, ${CORE_TESTS}`;
const BOTH_CORE = `${WC_TESTS}, ${CORE_TESTS}`;
const missing = (detail) => `fix-cause failed: missing-test-folder: ${detail}`;
const NOT_PERSONAL = 'fix-cause failed: not-personal-workflow: run it in Personal.Workflow';

const WC_ONLY_SUITE = 'core/tools/workflow-check/tests/acceptance/check.test.mjs';
const CORE_SUITE = 'core/tools/workflow-core/tests/acceptance/core.test.mjs';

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

function observation(id, causeId, impact) {
  return {
    id,
    skill: 'pull-work',
    harness: 'Copilot CLI',
    conversation: `5e5e5e5e-1111-4aaa-8bbb-0000000000${id.slice(1)}`,
    time: '2026-12-10T01:35:00Z',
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
    recordedAt: '2026-12-11T09:00:00Z',
    change: 'Ask before rewriting.',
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

// C05 (Critical) and C02 (High) are confirmed; C03 is changed by `fixSha`; C04 (Medium) is confirmed when `addon`.
function reviewRecord(fixSha, { addon = false } = {}) {
  const observations = [
    observation('O01', 'C02', 'High'),
    observation('O02', 'C02', 'High'),
    observation('O03', 'C05', 'Critical'),
    observation('O04', 'C03', 'Medium'),
  ];
  const causes = [
    cause('C02', 'pull-work', 'Branch Landing', 'High', ['O01', 'O02']),
    cause('C05', 'incubate', 'Shape the idea', 'Critical', ['O03']),
    cause('C03', 'conventional-commit', 'Scope', 'Medium', ['O04'], {
      state: 'changed',
      changeCommit: fixSha,
      confidence: 70,
      applied: [{ commit: fixSha, at: '2026-12-12T09:00:00.000Z' }],
    }),
  ];
  if (addon) {
    observations.push(observation('O05', 'C04', 'Medium'));
    causes.push(cause('C04', 'harness', 'Bake', 'Medium', ['O05']));
  }
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations,
    causes,
    installs: [],
    nextObservation: 6,
    nextCause: 6,
  };
}

const PICKS = {
  C02: { type: 'fix', subject: 'land the branch first', confidence: 70 },
  C04: { type: 'docs', subject: 'bake the add-on first', confidence: 60 },
  C05: { type: 'fix', subject: 'ask before rewriting a note', confidence: 65 },
};

function pick(id, files) {
  const { type, subject, confidence } = PICKS[id];
  return {
    cause: id,
    files,
    change: 'Tell the agent to ask first.',
    confidence,
    other: 'A model habit can also explain it.',
    canGoWrong: [{ behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' }],
    canGoRight: 'The note keeps its text.',
    type,
    subject,
  };
}

const PASSING_STUB = (log) => `import { appendFileSync } from 'node:fs';
import test from 'node:test';
test('stub passing suite', () => {
  appendFileSync(${JSON.stringify(log)}, 'suite\\n');
});
`;

// Fails when a Markdown file under the fake repo's `core/skills/` holds `BREAKS-SUITE`.
const GUARD_STUB = (pw, log) => `import assert from 'node:assert/strict';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
function marked(dir) {
  return readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory()
    ? marked(join(dir, e.name))
    : e.name.endsWith('.md') && readFileSync(join(dir, e.name), 'utf8').includes('BREAKS-SUITE')));
}
test('stub guard suite', () => {
  appendFileSync(${JSON.stringify(log)}, 'suite\\n');
  assert.equal(marked(join(${JSON.stringify(pw)}, 'core', 'skills')), false);
});
`;

const WORKFLOW_CHECK_STUB = (log) => `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, 'workflow-check\\n');
`;

// <home> is a git Home Repo holding the Review Record; <pw> is a git fake Personal.Workflow, by default as it is
// after the move: source under `core/`, and a passing suite in each of the three expected test folders.
//   preMove: the source and the tool suites are under `.github/`, with no `core/`.
//   files: path -> text, or null to leave a default file out. guard: a suite path that fails on `BREAKS-SUITE`.
//   later: files committed after the first commit and before the fix commit of C03.
// The plan files and the stub log lie outside both repos.
function fixture(t, { preMove = false, files = {}, guard = null, later = null, addons = true, addon = false, rawRecord = null } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p16s07-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const log = join(root, 'stubs.log');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');

  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(GIT_|SKILL_REVIEW_)/i.test(name) || /^(WORKFLOW_HOME|NODE_TEST_CONTEXT)$/i.test(name)) delete env[name];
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

  const src = preMove ? '.github' : 'core';
  const tree = {
    'scripts/update-home.mjs': '// stub Update Script\n',
    [`${src}/tools/workflow-check/bin/workflow-check.mjs`]: WORKFLOW_CHECK_STUB(log),
    'tests/base.test.mjs': PASSING_STUB(log),
    [`${src}/tools/workflow-check/tests/acceptance/check.test.mjs`]: PASSING_STUB(log),
    [`${src}/tools/workflow-core/tests/acceptance/core.test.mjs`]: PASSING_STUB(log),
    [`${src}/skills/pull-work/SKILL.md`]: '# pull-work\n\nBranch Landing.\n',
    [`${src}/skills/incubate/SKILL.md`]: '# incubate\n\nShape the idea.\n',
    [`${src}/skills/conventional-commit/SKILL.md`]: '# conventional-commit\n\nScope.\n',
  };
  if (addons) tree[ADDON] = '# harness\n\nBake.\n';
  if (guard) tree[guard] = GUARD_STUB(pw, log);
  for (const [path, text] of Object.entries(files)) {
    if (text === null) delete tree[path];
    else tree[path] = text;
  }

  init(pw);
  for (const [path, text] of Object.entries(tree)) put(join(pw, ...path.split('/')), text);
  commitAll(pw, 'chore: init workflow');
  if (later) {
    for (const [path, text] of Object.entries(later)) {
      if (text === null) rmSync(join(pw, ...path.split('/')), { force: true });
      else put(join(pw, ...path.split('/')), text);
    }
    commitAll(pw, 'chore: rename suites');
  }
  put(join(pw, ...`${src}/skills/conventional-commit/SKILL.md`.split('/')), '# conventional-commit\n\nScope, named.\n');
  commitAll(pw, 'fix(conventional-commit): name the scope (C03)');
  const fixSha = git(pw, ['rev-parse', '--short=7', 'HEAD']);

  init(home);
  const recordFile = join(home, 'skill-review', 'review-record.json');
  if (rawRecord === null) putJson(recordFile, reviewRecord(fixSha, { addon }));
  else put(recordFile, rawRecord);
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  const abs = (file) => join(pw, ...file.split('/'));
  let planCount = 0;
  const state = () =>
    [home, pw].map((repo) => ({
      files: snapshot(repo),
      head: git(repo, ['rev-parse', 'HEAD']),
      status: git(repo, ['status', '--porcelain', '--untracked-files=all']),
    }));
  const exec = (args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: pw, env, encoding: 'utf8', timeout: 90000 });
    const stdout = (res.stdout ?? '').replace(/\r/g, '');
    return { code: res.status, stdout, lines: stdout.split('\n').filter((l) => l !== ''), stderr: res.stderr ?? '' };
  };
  return {
    home,
    pw,
    abs,
    state,
    head: () => git(pw, ['rev-parse', 'HEAD']),
    homeHead: () => git(home, ['rev-parse', 'HEAD']),
    status: () => git(pw, ['status', '--porcelain', '--untracked-files=all']),
    bytes: (file) => readFileSync(abs(file)),
    record: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    ran: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    commitsSince: (base) => git(pw, ['rev-list', '--reverse', `${base}..HEAD`]).split('\n').filter(Boolean),
    subject: (sha) => git(pw, ['log', '-1', '--format=%s', sha]),
    pathsOf: (sha) => git(pw, ['show', '--name-only', '--format=', sha]).split('\n').filter(Boolean),
    edit(file, line = 'Ask before you rewrite.') {
      const before = readFileSync(abs(file), 'utf8');
      put(abs(file), `${before}${line}\n`);
    },
    remove: (file) => rmSync(abs(file), { force: true }),
    writePlan(picks) {
      planCount += 1;
      const file = join(root, 'plans', `plan-${planCount}.json`);
      putJson(file, { picks });
      return file;
    },
    run: (...args) => exec(args),
  };
}

const causeOf = (record, id) => record.causes.find((c) => c.id === id);

// One output line, exit 1, and both repos exactly as before.
function assertStops(f, args, line) {
  const before = f.state();
  const res = f.run(...args);
  assert.equal(res.stdout, `${line}\n`, `${args.join(' ')}: ${res.stderr}`);
  assert.equal(res.code, 1, `${args.join(' ')}: exit code`);
  assert.deepEqual(f.state(), before, `${args.join(' ')} changed a repo`);
}

function assertFixed(f, res, id) {
  const sha = f.head().slice(0, 7);
  assert.equal(res.stdout, `fix-cause: fixed ${id} in ${sha}\n`, `stderr: ${res.stderr}`);
  assert.equal(res.code, 0, res.stderr);
  return sha;
}

// A refused pick: its one `check-failed` line, exit 1, no commit in either repo, the Review Record as it was, and
// the planned files as before the edit.
function assertRefused(f, res, { line, base, homeBase, record, originals }) {
  assert.equal(res.stdout, `${line}\n`, `stderr: ${res.stderr}`);
  assert.equal(res.code, 1, res.stderr);
  assert.equal(f.head(), base, 'no commit in the fake repo');
  assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
  assert.deepEqual(f.record(), record);
  for (const [file, bytes] of Object.entries(originals)) assert.deepEqual(f.bytes(file), bytes, `${file} is as before`);
  assert.equal(f.status(), '');
}

const beforeRun = (f, ...files) => ({
  base: f.head(),
  homeBase: f.homeHead(),
  record: f.record(),
  originals: Object.fromEntries(files.map((file) => [file, f.bytes(file)])),
});

const PLAN_INVALID_TAIL = 'must not be under .github/, .claude/, or .codex/; Workflow Core source is in core/';

test('[R182-01] fix-commit commits only the edited file under core/ and marks C02 changed', (t) => {
  const f = fixture(t);
  const base = f.head();
  const homeBase = f.homeHead();
  const planFile = f.writePlan([pick('C02', [PULL_WORK])]);
  f.edit(PULL_WORK);
  const edited = f.bytes(PULL_WORK);

  const res = f.run('fix-commit', planFile, 'C02');

  const sha = assertFixed(f, res, 'C02');
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.deepEqual(f.pathsOf('HEAD'), [PULL_WORK]);
  assert.match(f.subject('HEAD'), /\(C02\)$/);
  assert.deepEqual(f.bytes(PULL_WORK), edited);
  assert.equal(f.status(), '');
  assert.equal(causeOf(f.record(), 'C02').state, 'changed');
  assert.equal(causeOf(f.record(), 'C02').changeCommit, sha);
  assert.equal(f.homeHead(), homeBase, 'no new commit in the Home Repo');
});

test('[R182-02] fix-plan prints the Part line with the source path under core/', (t) => {
  const f = fixture(t);
  const planFile = f.writePlan([pick('C02', [PULL_WORK])]);
  const before = f.state();

  const res = f.run('fix-plan', planFile);

  assert.equal(res.code, 0, `${res.stdout}${res.stderr}`);
  assert.deepEqual(res.lines.filter((l) => l.startsWith('Part:')), [`Part: ${PULL_WORK} - Step "Branch Landing"`]);
  assert.deepEqual(f.state(), before);
});

test('[R182-03] fix-plan refuses a pick under .github/, .claude/, .codex/, or .GitHub/', async (t) => {
  const paths = [
    '.github/skills/pull-work/SKILL.md',
    '.claude/settings.json',
    '.codex/hooks.json',
    '.GitHub/skills/pull-work/SKILL.md',
  ];
  for (const path of paths) {
    await t.test(`pick of ${path}`, (s) => {
      const f = fixture(s);
      const planFile = f.writePlan([pick('C02', [path])]);
      const before = f.state();

      const res = f.run('fix-plan', planFile);

      assert.deepEqual(res.lines, [`fix-cause: plan-invalid: picks.1.files.1: ${PLAN_INVALID_TAIL}`], res.stderr);
      assert.ok(!res.lines.some((l) => l.startsWith('Part:')), 'no Part line');
      assert.equal(res.code, 1);
      assert.deepEqual(f.state(), before);
    });
  }
});

test('[R182-04] a failing suite in core/tools/workflow-core/tests/ refuses the pick and restores the edit', (t) => {
  const f = fixture(t, { guard: CORE_SUITE });
  const state = beforeRun(f, PULL_WORK);
  const planFile = f.writePlan([pick('C02', [PULL_WORK])]);
  f.edit(PULL_WORK, 'BREAKS-SUITE');

  const res = f.run('fix-commit', planFile, 'C02');

  assertRefused(f, res, { ...state, line: 'check-failed: C02: test suite failed' });
});

test('[R182-05] a failing suite in core/tools/acme-tool/tests/ refuses the pick', (t) => {
  const f = fixture(t, { guard: 'core/tools/acme-tool/tests/guard.test.mjs' });
  const state = beforeRun(f, PULL_WORK);
  const planFile = f.writePlan([pick('C02', [PULL_WORK])]);
  f.edit(PULL_WORK, 'BREAKS-SUITE');

  const res = f.run('fix-commit', planFile, 'C02');

  assertRefused(f, res, { ...state, line: 'check-failed: C02: test suite failed' });
});

test('[R182-06] fix-list stops when core/tools/workflow-core/tests/ was renamed', (t) => {
  const f = fixture(t, {
    later: { [CORE_SUITE]: null, 'core/tools/workflow-core/spec/acceptance/core.test.mjs': PASSING_STUB('/dev/null') },
  });

  assertStops(f, ['fix-list'], missing(CORE_TESTS));
});

test('[R182-07] a test folder that holds only support/helper.mjs is missing', (t) => {
  const f = fixture(t, {
    files: { [WC_ONLY_SUITE]: null, 'core/tools/workflow-check/tests/support/helper.mjs': 'export const x = 1;\n' },
  });

  assertStops(f, ['fix-list'], missing(WC_TESTS));
});

test('[R182-08] a checkout from before the move stops fix-list, fix-undo-check, and fix-undo', async (t) => {
  for (const args of [['fix-list'], ['fix-undo-check', 'C03'], ['fix-undo', 'C03']]) {
    await t.test(args.join(' '), (s) => {
      const f = fixture(s, { preMove: true });

      assertStops(f, args, missing(BOTH_CORE));
    });
  }
});

test('[R182-09] a pick whose edit deletes the only suite of a folder is refused before any check; the next pick commits', (t) => {
  const f = fixture(t);
  const base = f.head();
  const homeBase = f.homeHead();
  const record = f.record();
  const originals = { [PULL_WORK]: f.bytes(PULL_WORK), [WC_ONLY_SUITE]: f.bytes(WC_ONLY_SUITE) };
  const planFile = f.writePlan([pick('C02', [PULL_WORK, WC_ONLY_SUITE]), pick('C05', [INCUBATE])]);

  f.edit(PULL_WORK);
  f.remove(WC_ONLY_SUITE);
  const first = f.run('fix-commit', planFile, 'C02');

  assert.equal(first.stdout, `check-failed: C02: missing-test-folder: ${WC_TESTS}\n`, first.stderr);
  assert.equal(first.code, 1, first.stderr);
  assert.deepEqual(f.ran(), [], 'no check started');
  assert.equal(f.head(), base);
  assert.equal(f.homeHead(), homeBase);
  assert.deepEqual(f.record(), record);
  assert.equal(causeOf(f.record(), 'C02').state, 'confirmed');
  assert.deepEqual(f.bytes(PULL_WORK), originals[PULL_WORK]);
  assert.deepEqual(f.bytes(WC_ONLY_SUITE), originals[WC_ONLY_SUITE], 'the deleted suite is back');
  assert.equal(f.status(), '');

  f.edit(INCUBATE);
  const second = f.run('fix-commit', planFile, 'C05');

  const sha = assertFixed(f, second, 'C05');
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.deepEqual(f.pathsOf('HEAD'), [INCUBATE]);
  assert.equal(causeOf(f.record(), 'C05').state, 'changed');
  assert.equal(causeOf(f.record(), 'C05').changeCommit, sha);
  assert.equal(causeOf(f.record(), 'C02').state, 'confirmed');
});

test('[R182-10] with none of the three folders fix-list names all three in order', (t) => {
  const f = fixture(t, { files: { 'tests/base.test.mjs': null, [WC_ONLY_SUITE]: null, [CORE_SUITE]: null } });

  assertStops(f, ['fix-list'], missing(ALL_THREE));
});

test('[R182-11] a suite of tests/ at any depth counts, so fix-list lists the confirmed Cause', (t) => {
  const f = fixture(t, { files: { 'tests/base.test.mjs': null, 'tests/a/b/deep.test.mjs': PASSING_STUB('/dev/null') } });
  const before = f.state();

  const res = f.run('fix-list');

  assert.deepEqual(
    res.lines,
    [
      'C05 Critical incubate Shape the idea - 1 Observations',
      'Change to consider: Ask before rewriting.',
      'C02 High pull-work Branch Landing - 2 Observations',
      'Change to consider: Ask before rewriting.',
    ],
    res.stderr,
  );
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(f.state(), before);
});

test('[R182-12] a Language Add-on pick names its path in the Part line and commits only that file', (t) => {
  const f = fixture(t, { addon: true });
  const base = f.head();
  const planFile = f.writePlan([pick('C04', [ADDON])]);

  const plan = f.run('fix-plan', planFile);

  assert.equal(plan.code, 0, `${plan.stdout}${plan.stderr}`);
  assert.deepEqual(plan.lines.filter((l) => l.startsWith('Part:')), [`Part: ${ADDON} - Step "Bake"`]);

  f.edit(ADDON);
  const res = f.run('fix-commit', planFile, 'C04');

  assertFixed(f, res, 'C04');
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.deepEqual(f.pathsOf('HEAD'), [ADDON]);
  assert.match(f.subject('HEAD'), /\(C04\)$/);
  assert.equal(causeOf(f.record(), 'C04').state, 'changed');
});

test('[R68-20] a missing test folder stops fix-list after the Review Record check and before the tree check', async (t) => {
  const gone = { files: { [CORE_SUITE]: null } };

  await t.test('an uncommitted change gives missing-test-folder', (s) => {
    const f = fixture(s, gone);
    put(f.abs('notes.txt'), 'my own notes\n');

    assertStops(f, ['fix-list'], missing(CORE_TESTS));
    assert.equal(f.status(), '?? notes.txt');
  });

  await t.test('a Review Record that is not JSON gives records-unreadable', (s) => {
    const f = fixture(s, { ...gone, rawRecord: 'this is not json' });
    const before = f.state();

    const res = f.run('fix-list');

    assert.equal(res.lines.length, 1, res.stdout);
    assert.match(res.lines[0], /^fix-cause failed: records-unreadable: .*review-record\.json$/);
    assert.equal(res.code, 1);
    assert.deepEqual(f.state(), before);
  });

  await t.test('a repository without language-addons/ gives not-personal-workflow', (s) => {
    const f = fixture(s, { ...gone, addons: false });

    assertStops(f, ['fix-list'], NOT_PERSONAL);
  });
});

test('[R73-07] fix-undo-check and fix-undo stop on a missing folder, then on a dirty tree', async (t) => {
  for (const args of [['fix-undo-check', 'C99'], ['fix-undo', 'C99']]) {
    await t.test(`${args[0]}: a missing test folder`, (s) => {
      const f = fixture(s, { files: { [CORE_SUITE]: null } });

      assertStops(f, args, missing(CORE_TESTS));
    });

    await t.test(`${args[0]}: all folders and an uncommitted change`, (s) => {
      const f = fixture(s);
      put(f.abs('notes.txt'), 'my own notes\n');

      assertStops(f, args, 'fix-cause failed: dirty-tree: notes.txt');
      assert.equal(f.status(), '?? notes.txt');
    });
  }
});
