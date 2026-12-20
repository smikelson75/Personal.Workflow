import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';

const SKILL_DIR = 'core/skills/incubate';
const SKILL = `${SKILL_DIR}/SKILL.md`;
// SKILL with only the letter case of its file name changed.
const SKILL_OTHER_CASE = `${SKILL_DIR}/skill.md`;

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

const observation = (id) => ({
  id,
  skill: 'incubate',
  harness: 'Copilot CLI',
  conversation: `5e5e5e5e-1111-4aaa-8bbb-0000000000${id.slice(1)}`,
  time: '2026-11-24T01:35:00Z',
  position: 4,
  agentLog: null,
  description: 'The agent rewrote the note without a question.',
  outcomes: [{ impact: 'Critical', outcome: 'The note loses text.', reason: 'The Developer repeats the work.' }],
  impact: 'Critical',
  kind: null,
  missLabel: null,
  efficiency: null,
  side: null,
  handoff: null,
  askingSkill: null,
  area: [],
  causes: ['C05'],
  recordedAt: '2026-11-25T09:00:00Z',
  change: 'Ask before rewriting.',
});

// A format 2 Review Record with one confirmed `part change` Cause, C05.
const reviewRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [observation('O01'), observation('O02')],
  causes: [
    {
      id: 'C05',
      part: 'incubate',
      step: 'Shape the idea',
      description: 'The step does not tell the agent to ask first.',
      state: 'confirmed',
      impact: 'Critical',
      observations: ['O01', 'O02'],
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
    },
  ],
  installs: [],
  nextObservation: 3,
  nextCause: 6,
});

const wrong = (extra = {}) => ({
  behavior: 'The agent asks too often.',
  impact: 'Low',
  outcome: 'The Developer answers more questions.',
  ...extra,
});

const pick = (extra = {}) => ({
  cause: 'C05',
  files: [SKILL],
  change: 'Tell the agent to ask first.',
  confidence: 70,
  other: 'a model habit',
  canGoWrong: [wrong()],
  canGoRight: 'The note keeps its text.',
  type: 'fix',
  subject: 'ask before rewriting a note',
  ...extra,
});

const workflowCheckStub = (log) => `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, 'workflow-check\\n');
`;

// Fails when the C05 skill file holds `BREAKS-SUITE`.
const suiteStub = (skillFile, log) => `import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('stub guard suite', () => {
  appendFileSync(${JSON.stringify(log)}, 'suite\\n');
  assert.equal(readFileSync(${JSON.stringify(skillFile)}, 'utf8').includes('BREAKS-SUITE'), false);
});
`;

// <home> is a git Home Repo holding the Review Record, <pw> a git fake Personal.Workflow. The plan file and the
// stub log lie outside both repos.
function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s15-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const plans = join(root, 'plans');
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
  const abs = (file) => join(pw, ...file.split('/'));
  const recordFile = join(home, 'skill-review', 'review-record.json');

  init(home);
  putJson(recordFile, reviewRecord());
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  init(pw);
  put(abs('scripts/update-home.mjs'), '// stub Update Script\n');
  put(abs('language-addons/README.md'), '# Language Add-ons\n');
  put(abs('core/tools/workflow-check/bin/workflow-check.mjs'), workflowCheckStub(log));
  put(abs('core/tools/workflow-check/tests/stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(abs('core/tools/workflow-core/tests/stub.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(abs('tests/guard.test.mjs'), suiteStub(abs(SKILL), log));
  put(abs(SKILL), '# incubate\n\nShape the work.\n');
  put(abs('a.txt'), 'a\n');
  put(abs('src/a.txt'), 'a\n');
  commitAll(pw, 'chore: init workflow');

  const state = () =>
    [home, pw].map((repo) => ({
      files: snapshot(repo),
      head: git(repo, ['rev-parse', 'HEAD']),
      status: git(repo, ['status', '--porcelain', '--untracked-files=all']),
    }));

  let planCount = 0;
  const writePlan = (picks) => {
    planCount += 1;
    const file = join(plans, `plan-${planCount}.json`);
    putJson(file, { picks });
    return file;
  };
  const cli = (args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: pw, env, encoding: 'utf8', timeout: 90000 });
    const stdout = (res.stdout ?? '').replace(/\r\n/g, '\n');
    return {
      status: res.status,
      stdout,
      lines: stdout.replace(/\n+$/, '').split('\n'),
      text: `${stdout}${res.stderr ?? ''}`,
    };
  };

  return {
    abs,
    git: (args) => git(pw, args),
    head: () => git(pw, ['rev-parse', 'HEAD']),
    homeHead: () => git(home, ['rev-parse', 'HEAD']),
    status: () => git(pw, ['status', '--porcelain', '--untracked-files=all']),
    record: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    ran: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    // Runs `fix-plan` on a plan file holding `picks`, and checks that neither repo changes.
    plan(picks) {
      const file = writePlan(picks);
      const before = state();
      const res = cli(['fix-plan', file]);
      assert.deepEqual(state(), before, 'fix-plan must change neither repo');
      return res;
    },
    commit: (picks, id) => cli(['fix-commit', writePlan(picks), id]),
  };
}

function assertPrinted(res, what) {
  assert.equal(res.status, 0, `${what}: fix-plan failed: ${res.text}`);
}

function assertPlanInvalid(res, what) {
  assert.equal(res.status, 1, `${what}: exit code: ${res.text}`);
  assert.equal(res.lines.length, 1, `${what}: expected one line: ${res.text}`);
  assert.match(res.lines[0], /^fix-cause: plan-invalid: \S.*: \S.*$/, `${what}: ${res.text}`);
}

test('[R69-15] a files path with a . segment makes the plan invalid (failure)', (t) => {
  const f = fixture(t);
  // The same files without the `.` segment are valid, as is a folder name that starts with a dot.
  assertPrinted(f.plan([pick({ files: [SKILL, 'a.txt'] })]), 'a.txt');
  assertPrinted(f.plan([pick({ files: [SKILL, 'src/a.txt'] })]), 'src/a.txt');

  // Each bad path follows a good one, so every entry of `files` counts.
  for (const path of ['./a.txt', 'src/./a.txt']) {
    assertPlanInvalid(f.plan([pick({ files: [SKILL, path] })]), path);
  }
});

test('[R69-16] a line break in a plan text field makes the plan invalid (failure)', async (t) => {
  // Each field as [valid text, the pick that holds a given text there]. A broken canGoWrong item follows a good
  // one, so every item counts.
  const fields = {
    subject: ['ask before rewriting a note', (subject) => pick({ subject })],
    change: ['Tell the agent to ask first.', (change) => pick({ change })],
    other: ['a model habit', (other) => pick({ other })],
    behavior: ['The agent asks too often.', (behavior) => pick({ canGoWrong: [wrong(), wrong({ behavior })] })],
    outcome: ['The Developer answers more questions.', (outcome) => pick({ canGoWrong: [wrong(), wrong({ outcome })] })],
    canGoRight: ['The note keeps its text.', (canGoRight) => pick({ canGoRight })],
  };
  const breaks = {
    'a line feed inside': (text) => text.replace(' ', '\n'),
    'a carriage return inside': (text) => text.replace(' ', '\r'),
    'a line feed at the end': (text) => `${text}\n`,
  };

  for (const [field, [text, pickWith]] of Object.entries(fields)) {
    await t.test(`line break in ${field}`, (s) => {
      const f = fixture(s);
      assertPrinted(f.plan([pickWith(text)]), `${field} without a line break`);

      for (const [what, broken] of Object.entries(breaks)) {
        assertPlanInvalid(f.plan([pickWith(broken(text))]), `${field} with ${what}`);
      }
    });
  }
});

test('[R70-17] with core.ignorecase true, a planned path in another letter case is restored after a failing suite', (t) => {
  const f = fixture(t);
  f.git(['config', 'core.ignorecase', 'true']);
  const base = f.head();
  const homeBase = f.homeHead();
  const record = f.record();
  const original = readFileSync(f.abs(SKILL));
  const edit = () => writeFileSync(f.abs(SKILL), `${original}BREAKS-SUITE\n`);

  // The same edit under the exact spelling fails the suite and is restored.
  edit();
  const exact = f.commit([pick()], 'C05');
  assert.equal(exact.stdout, 'check-failed: C05: test suite failed\n', exact.text);
  assert.deepEqual(readFileSync(f.abs(SKILL)), original);

  // The plan names `skill.md`; the edited file, as Git spells it, is `SKILL.md`.
  edit();
  assert.equal(f.status(), `M ${SKILL}`);
  const runsBefore = f.ran().filter((l) => l === 'suite').length;

  const res = f.commit([pick({ files: [SKILL_OTHER_CASE] })], 'C05');

  assert.equal(res.stdout, 'check-failed: C05: test suite failed\n', res.text);
  assert.equal(res.status, 1, res.text);
  assert.equal(f.ran().filter((l) => l === 'suite').length, runsBefore + 1, 'the test suite ran');
  assert.deepEqual(readdirSync(f.abs(SKILL_DIR)), ['SKILL.md'], 'the file keeps its name');
  assert.deepEqual(readFileSync(f.abs(SKILL)), original, 'the file is restored');
  assert.equal(f.status(), '', 'nothing stays staged or changed');
  assert.equal(f.head(), base, 'no commit in the fake repo');
  assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
  assert.deepEqual(f.record(), record, 'C05 stays confirmed');
});

test("[R70-21] with core.ignorecase true, a passing pick commits Git's spelling of a planned path (boundary)", (t) => {
  const f = fixture(t);
  f.git(['config', 'core.ignorecase', 'true']);
  const base = f.head();
  const homeBase = f.homeHead();
  const tracked = f.git(['ls-files']);
  const edited = Buffer.from(`${readFileSync(f.abs(SKILL), 'utf8')}Ask before you rewrite.\n`);

  // The plan names `skill.md`; the edited file, as Git spells it, is `SKILL.md`.
  writeFileSync(f.abs(SKILL), edited);
  assert.equal(f.status(), `M ${SKILL}`);

  const res = f.commit([pick({ files: [SKILL_OTHER_CASE] })], 'C05');

  const sha = f.head().slice(0, 7);
  assert.equal(res.stdout, `fix-cause: fixed C05 in ${sha}\n`, res.text);
  assert.equal(res.status, 0, res.text);
  assert.ok(f.ran().includes('workflow-check'), 'workflow-check ran');
  assert.ok(f.ran().includes('suite'), 'the test suite ran');
  assert.equal(f.git(['rev-list', `${base}..HEAD`]), f.head(), 'one new commit');
  assert.equal(f.git(['log', '-1', '--format=%s']), 'fix(incubate): ask before rewriting a note (C05)');
  assert.equal(f.git(['show', '--name-only', '--format=', 'HEAD']), SKILL, "the commit holds Git's spelling");
  assert.equal(f.git(['ls-files']), tracked, 'no path is added or renamed');
  assert.deepEqual(readdirSync(f.abs(SKILL_DIR)), ['SKILL.md'], 'the file keeps its name');
  assert.deepEqual(readFileSync(f.abs(SKILL)), edited, 'the edit stays');
  assert.equal(f.status(), '', 'nothing stays staged or changed');
  assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
  const cause = f.record().causes.find((c) => c.id === 'C05');
  assert.equal(cause.state, 'changed');
  assert.equal(cause.changeCommit, sha);
  assert.deepEqual(cause.applied.map((a) => a.commit), [sha]);
});
