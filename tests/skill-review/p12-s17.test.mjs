import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const PARTS = {
  C05: 'core/skills/incubate/SKILL.md',
  C03: 'core/skills/pull-work/SKILL.md',
  C07: 'core/skills/brain-storm/SKILL.md',
};

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);

function observation(id, skill, causeId, impact) {
  return {
    id,
    skill,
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
  };
}

function cause(id, part, step, impact, observations) {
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
  };
}

// The Review Record when the run starts: C05 confirmed Critical, C03 confirmed High, C07 confirmed Medium.
function reviewRecord() {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [
      observation('O01', 'incubate', 'C05', 'Critical'),
      observation('O02', 'pull-work', 'C03', 'High'),
      observation('O03', 'brain-storm', 'C07', 'Medium'),
    ],
    causes: [
      cause('C03', 'pull-work', 'Pick the Card', 'High', ['O02']),
      cause('C05', 'incubate', 'Shape the idea', 'Critical', ['O01']),
      cause('C07', 'brain-storm', 'Ask the question', 'Medium', ['O03']),
    ],
    installs: [],
    nextObservation: 4,
    nextCause: 8,
  };
}

const pickOf = (id, subject) => ({
  cause: id,
  files: [PARTS[id]],
  change: 'Tell the agent to ask first.',
  confidence: 70,
  other: 'A model habit can also explain it.',
  canGoWrong: [{ behavior: 'The agent asks too often.', impact: 'Low', outcome: 'The Developer answers more questions.' }],
  canGoRight: 'The note keeps its text.',
  type: 'fix',
  subject,
});

// One plan file serves every pick of the run, in the order the Causes are offered.
const PICKS = [
  pickOf('C05', 'ask before rewriting a note'),
  pickOf('C03', 'ask before picking a card'),
  pickOf('C07', 'ask before closing a question'),
];

// The one suite of the fake repo. The first time the checks run, it replaces the Review Record with the file
// `source` and removes that file, so later checks leave the record alone. It always passes.
// The paths are written into the stub because the checks run without WORKFLOW_HOME.
const recordWriterStub = (source, recordFile) => `import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import test from 'node:test';

test('stub suite that writes the Review Record once', () => {
  const source = ${JSON.stringify(source)};
  if (!existsSync(source)) return;
  writeFileSync(${JSON.stringify(recordFile)}, readFileSync(source));
  rmSync(source);
});
`;

// <home> is a git Home Repo holding `reviewRecord()`; <pw> is a git fake Personal.Workflow whose suite writes
// `during` into the Review Record the first time it runs. The plan file lies outside both repos.
function fixture(t, during) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s17-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const plan = join(root, 'plan', 'fix-plan.json');
  const source = join(root, 'during.json');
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
  init(home);
  putJson(recordFile, reviewRecord());
  put(join(home, 'skill-review', 'ledger.md'), '# Review Record\n');
  commitAll(home, 'init home');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// The Update Script stub: fix-commit does not run it.\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  put(join(pw, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), 'process.exit(0);\n');
  put(join(pw, 'tests', 'record-writer.test.mjs'), recordWriterStub(source, recordFile));
  put(join(pw, 'core', 'tools', 'workflow-check', 'tests', 'passing.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  put(join(pw, 'core', 'tools', 'workflow-core', 'tests', 'passing.test.mjs'), "import test from 'node:test';\ntest('stub', () => {});\n");
  for (const [id, file] of Object.entries(PARTS)) put(join(pw, file), `# ${id} part\n\nShape the work.\n`);
  commitAll(pw, 'chore: init workflow');

  putJson(source, during);
  putJson(plan, { picks: PICKS });

  const part = (id) => join(pw, ...PARTS[id].split('/'));
  return {
    head: () => git(pw, ['rev-parse', 'HEAD']),
    homeHead: () => git(home, ['rev-parse', 'HEAD']),
    status: () => git(pw, ['status', '--porcelain', '--untracked-files=all']),
    commitsSince: (base) => git(pw, ['rev-list', '--reverse', `${base}..HEAD`]).split('\n').filter(Boolean),
    subject: (sha) => git(pw, ['log', '-1', '--format=%s', sha]),
    pathsOf: (sha) => git(pw, ['show', '--name-only', '--format=', sha]).split('\n').filter(Boolean),
    bytes: (id) => readFileSync(part(id)),
    // The edit a pick makes before `fix-commit`: one added line.
    edit: (id) => put(part(id), `${readFileSync(part(id), 'utf8')}Ask before you go on.\n`),
    record: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    suiteWroteRecord: () => !existsSync(source),
    run(id) {
      const res = spawnSync(process.execPath, [CLI, 'fix-commit', plan, id], { cwd: pw, env, encoding: 'utf8', timeout: 90000 });
      return { code: res.status, stdout: (res.stdout ?? '').replace(/\r/g, ''), stderr: res.stderr ?? '' };
    },
  };
}

const causeOf = (record, id) => record.causes.find((c) => c.id === id);

// Runs the C05 pick, whose checks change the record, so C05 is refused and its edit restored.
function refuseC05(f) {
  const original = f.bytes('C05');
  f.edit('C05');
  const res = f.run('C05');
  assert.ok(f.suiteWroteRecord(), `the suite wrote the record during the checks; stderr: ${res.stderr}`);
  assert.equal(res.stdout, 'check-failed: C05: record changed\n', `stderr: ${res.stderr}`);
  assert.equal(res.code, 1, res.stderr);
  assert.deepEqual(f.bytes('C05'), original, 'the C05 edit is restored');
  assert.equal(f.status(), '');
}

// Runs one later pick and checks that it is committed alone and the Cause is changed.
function commitPick(f, id, subject) {
  const base = f.head();
  f.edit(id);
  const edited = f.bytes(id);

  const res = f.run(id);

  const sha = f.head().slice(0, 7);
  assert.equal(res.stdout, `fix-cause: fixed ${id} in ${sha}\n`, `stderr: ${res.stderr}`);
  assert.equal(res.code, 0, res.stderr);
  assert.deepEqual(f.commitsSince(base), [f.head()]);
  assert.equal(f.subject('HEAD'), subject);
  assert.deepEqual(f.pathsOf('HEAD'), [PARTS[id]]);
  assert.deepEqual(f.bytes(id), edited);
  assert.equal(f.status(), '');
  assert.equal(causeOf(f.record(), id).state, 'changed');
  assert.equal(causeOf(f.record(), id).changeCommit, sha);
}

test('[R70-22] a Cause dismissed during its checks leaves the other picks of the plan working (failure)', (t) => {
  const during = reviewRecord();
  Object.assign(causeOf(during, 'C05'), {
    state: 'dismissed',
    dismissed: { reason: 'model habit', name: 'rewrites without a question' },
  });
  const f = fixture(t, during);
  const homeBase = f.homeHead();

  refuseC05(f);
  commitPick(f, 'C03', 'fix(pull-work): ask before picking a card (C03)');
  commitPick(f, 'C07', 'fix(brain-storm): ask before closing a question (C07)');

  assert.deepEqual(causeOf(f.record(), 'C05'), causeOf(during, 'C05'), 'C05 stays dismissed');
  assert.equal(causeOf(f.record(), 'C03').state, 'changed', 'C03 stays changed after C07');
  assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
});

test('[R70-23] a Cause gone from the record after its checks leaves the next pick working (boundary)', (t) => {
  const during = reviewRecord();
  during.causes = during.causes.filter((c) => c.id !== 'C05');
  during.observations = during.observations.filter((o) => o.id !== 'O01');
  const f = fixture(t, during);
  const homeBase = f.homeHead();

  refuseC05(f);
  commitPick(f, 'C03', 'fix(pull-work): ask before picking a card (C03)');

  assert.equal(causeOf(f.record(), 'C05'), undefined, 'C05 is not brought back');
  assert.equal(f.homeHead(), homeBase, 'no commit in the Home Repo');
});
