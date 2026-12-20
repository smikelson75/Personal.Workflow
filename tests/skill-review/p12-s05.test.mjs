import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const SECRET = 'sk-test-9f8e7d6c5b4a';

const PULL_WORK = 'core/skills/pull-work/SKILL.md';
const COMMIT_SKILL = 'core/skills/conventional-commit/SKILL.md';
const BRAIN_STORM = 'core/skills/brain-storm/SKILL.md';
const INTERACTION = 'core/user-interaction.md';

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

// <home> is a git Home Repo holding `record`, <pw> a git fake Personal.Workflow. Plan files go to <plans>,
// outside both repos.
function fixture(t, record) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s05-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const plans = join(root, 'plans');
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

  init(home);
  putJson(join(home, 'skill-review', 'review-record.json'), record);
  commitAll(home, 'init home');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// stub Update Script\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  put(join(pw, 'core', 'tools', 'workflow-check', 'bin', 'workflow-check.mjs'), '// stub workflow-check\n');
  put(join(pw, 'core', 'tools', 'workflow-check', 'tests', 'stub.test.mjs'), "import test from 'node:test';\n\ntest('stub', () => {});\n");
  put(join(pw, 'core', 'tools', 'workflow-core', 'tests', 'stub.test.mjs'), "import test from 'node:test';\n\ntest('stub', () => {});\n");
  put(join(pw, 'tests', 'stub.test.mjs'), "import test from 'node:test';\n\ntest('stub', () => {});\n");
  for (const file of [PULL_WORK, COMMIT_SKILL, BRAIN_STORM, INTERACTION]) put(join(pw, file), `# ${file}\n`);
  commitAll(pw, 'init workflow');

  const state = () =>
    [home, pw].map((repo) => ({
      files: snapshot(repo),
      head: git(repo, ['rev-parse', 'HEAD']),
      status: git(repo, ['status', '--porcelain', '--untracked-files=all']),
    }));

  let planCount = 0;
  return {
    pw,
    // Runs `fix-plan` on a plan file holding `picks`, and checks that neither repo changes.
    plan(picks) {
      planCount += 1;
      const file = join(plans, `plan-${planCount}.json`);
      putJson(file, { picks });
      const before = state();
      const res = spawnSync(process.execPath, [CLI, 'fix-plan', file], { cwd: pw, env, encoding: 'utf8' });
      assert.deepEqual(state(), before, 'fix-plan must change neither repo');
      const stdout = (res.stdout ?? '').replace(/\r\n/g, '\n');
      const lines = stdout.replace(/\n+$/, '').split('\n');
      return {
        status: res.status,
        lines,
        filled: lines.filter((l) => l !== ''),
        stdout,
        text: `${stdout}${res.stderr ?? ''}`,
      };
    },
  };
}

const observation = (id, causeId, extra = {}) => ({
  id,
  skill: 'pull-work',
  harness: 'Copilot CLI',
  conversation: `conversation-${id}`,
  time: '10:00:00',
  position: 4,
  agentLog: null,
  description: 'The skill asked the same question twice.',
  kind: 'rule adherence',
  missLabel: null,
  efficiency: null,
  side: null,
  handoff: null,
  askingSkill: null,
  area: [],
  causes: [causeId],
  recordedAt: '2026-11-18T10:30:00.000Z',
  ...extra,
});

const cause = (id, observations, extra = {}) => ({
  id,
  part: 'pull-work',
  step: 'Gate',
  description: 'The step does not say to read the exit code.',
  state: 'confirmed',
  impact: 'Medium',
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
});

// A Cause settled by one fix: improved keeps its change commit, unchanged is confirmed again without one.
// With `applied`, `/fix-cause` made that fix; without it, setup recorded the change.
function fixed(id, observations, { commit, confidence, result, applied = true }) {
  const settled = { fixes: [{ commit, confidence, result, settledAt: '2026-11-20T09:00:00.000Z' }] };
  if (result === 'improved') {
    Object.assign(settled, {
      state: 'improved',
      changeCommit: commit,
      confidence,
      trackerCommitAt: applied ? null : '2026-11-10T09:00:00.000Z',
      chances: ['one', 'two'].map((n) => ({ conversation: `Copilot CLI:chance-${n}`, answer: 'no', at: '2026-11-20T09:00:00.000Z' })),
    });
  }
  if (applied) settled.applied = [{ commit, at: '2026-11-10T09:00:00.000Z' }];
  return cause(id, observations, settled);
}

// A format 2 Review Record: each Cause's Observations exist and carry its Impact.
function recordOf(causes, observationExtra = {}) {
  const observations = causes.flatMap((c) =>
    c.observations.map((id) =>
      observation(id, c.id, {
        impact: c.impact,
        outcomes: [{ impact: c.impact, outcome: 'The Developer answered twice.', reason: 'The work needed another turn.' }],
        ...(observationExtra[c.id] ?? {}),
      }),
    ),
  );
  const commits = causes.flatMap((c) => (c.applied ?? []).map((a) => a.commit));
  const number = (id) => Number(id.slice(1));
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations,
    causes,
    installs: commits.length ? [{ version: '0a1b2c3', source: '0123abc', at: '2026-11-11T08:00:00.000Z', contains: commits }] : [],
    nextObservation: Math.max(...observations.map((o) => number(o.id))) + 1,
    nextCause: Math.max(...causes.map((c) => number(c.id))) + 1,
  };
}

const wrong = (extra = {}) => ({
  behavior: 'The skill reads the output twice.',
  impact: 'Low',
  outcome: 'The run costs more.',
  ...extra,
});

const pick = (causeId, extra = {}) => ({
  cause: causeId,
  files: [PULL_WORK],
  change: 'Read the exit code before the next step.',
  confidence: 70,
  other: 'a model habit',
  canGoWrong: [wrong()],
  canGoRight: 'A failed Gate stops the run.',
  type: 'fix',
  subject: 'read the gate exit code',
  ...extra,
});

// One sentence of exactly `count` words.
const sentenceOf = (count) => `${['Read', ...Array(count - 2).fill('very'), 'carefully.'].join(' ')}`;

// The block of `pick(causeId)` for a default Cause with 2 Observations.
const blockOf = (causeId, { change = 'Read the exit code before the next step.', outcome = 'The run costs more.' } = {}) => [
  causeId,
  `Part: ${PULL_WORK} - Step "Gate"`,
  `Change: ${change}`,
  `Cause: ${causeId}, Medium, 2 Observations: The step does not say to read the exit code.`,
  'Confidence: 70% that pull-work step "Gate" causes this. The other 30%: a model habit.',
  'Track record: none yet',
  `Can go wrong: The skill reads the output twice. - Low: ${outcome}`,
  'Can go right: A failed Gate stops the run.',
];

const oneConfirmed = () => recordOf([cause('C03', ['O01', 'O02'])]);

function assertPrinted(res) {
  assert.equal(res.status, 0, `fix-plan failed: ${res.text}`);
}

function assertLine(res, line) {
  assert.ok(res.lines.includes(line), `missing line: ${line}\n${res.text}`);
}

const trackLines = (res) => res.lines.filter((l) => l.startsWith('Track record:'));

function assertPlanInvalid(res, what) {
  assert.equal(res.status, 1, `${what}: exit code: ${res.text}`);
  assert.equal(res.lines.length, 1, `${what}: expected one line: ${res.text}`);
  assert.match(res.lines[0], /^fix-cause: plan-invalid: \S.*: \S.*$/, `${what}: ${res.text}`);
}

test('[R69-02] fix-plan prints each pick as a block of R69 lines and changes neither repo', (t) => {
  const record = recordOf([
    cause('C03', ['O01', 'O02']),
    cause('C05', ['O06', 'O07'], { impact: 'Critical', step: 'Tier' }),
    cause('C07', ['O03', 'O04', 'O05'], {
      part: 'conventional-commit',
      step: 'Scope',
      impact: 'High',
      description: 'The step does not name the scope source.',
    }),
  ]);
  const f = fixture(t, record);

  const res = f.plan([
    pick('C03'),
    pick('C07', {
      files: [COMMIT_SKILL, INTERACTION],
      change: 'Take the scope from the Part name.',
      confidence: 55,
      other: 'a Harness limit.',
      canGoWrong: [
        wrong({ behavior: 'The skill picks a wide scope.', impact: 'Medium', outcome: 'The Developer edits the message.' }),
        wrong({ behavior: 'The skill asks for the scope.', impact: 'High', outcome: 'The run stops for an answer.' }),
      ],
      canGoRight: 'Each commit names its Part.',
      type: 'docs',
      subject: 'name the scope source',
    }),
  ]);

  assertPrinted(res);
  assert.deepEqual(res.lines, [
    'C07',
    `Part: ${COMMIT_SKILL}, ${INTERACTION} - Step "Scope"`,
    'Change: Take the scope from the Part name.',
    'Cause: C07, High, 3 Observations: The step does not name the scope source.',
    'Confidence: 55% that conventional-commit step "Scope" causes this. The other 45%: a Harness limit.',
    'Track record: none yet',
    'Can go wrong: The skill picks a wide scope. - Medium: The Developer edits the message.',
    'Can go wrong: The skill asks for the scope. - High: The run stops for an answer.',
    'Can go right: Each commit names its Part.',
    '',
    ...blockOf('C03'),
  ]);
});

test('[R69-03] the track record counts earlier fixes overall and within 20 points of the offered score', (t) => {
  const record = recordOf([
    fixed('C01', ['O01', 'O02'], { commit: '1111111', confidence: 70, result: 'improved' }),
    fixed('C02', ['O03', 'O04'], { commit: '2222222', confidence: 30, result: 'improved' }),
    cause('C03', ['O05', 'O06']),
    fixed('C06', ['O07', 'O08'], { commit: '6666666', confidence: 90, result: 'unchanged' }),
  ]);
  const f = fixture(t, record);

  const res = f.plan([pick('C03', { confidence: 60 })]);

  assertPrinted(res);
  assert.deepEqual(trackLines(res), [
    'Track record: 2 improved, 1 unchanged; within 20 points of 60%: 1 improved, 0 unchanged',
  ]);
});

test('[R69-04] a settled change that no /fix-cause applied gives no track record', (t) => {
  const record = recordOf([
    fixed('C01', ['O01', 'O02'], { commit: '5bba79e', confidence: null, result: 'improved', applied: false }),
    cause('C03', ['O03', 'O04']),
  ]);
  const f = fixture(t, record);

  const res = f.plan([pick('C03')]);

  assertPrinted(res);
  assert.deepEqual(trackLines(res), ['Track record: none yet']);
});

test('[R69-05] a fix offered at 60 is within 20 points of 80 and not of 81 (boundary)', (t) => {
  const record = recordOf([
    fixed('C01', ['O01', 'O02'], { commit: '1111111', confidence: 60, result: 'improved' }),
    cause('C03', ['O03', 'O04']),
  ]);
  const f = fixture(t, record);

  const at80 = f.plan([pick('C03', { confidence: 80 })]);
  assertPrinted(at80);
  assert.deepEqual(trackLines(at80), [
    'Track record: 1 improved, 0 unchanged; within 20 points of 80%: 1 improved, 0 unchanged',
  ]);

  const at81 = f.plan([pick('C03', { confidence: 81 })]);
  assertPrinted(at81);
  assert.deepEqual(trackLines(at81), [
    'Track record: 1 improved, 0 unchanged; within 20 points of 81%: 0 improved, 0 unchanged',
  ]);
});

test('[R69-06] a question gap pick states a Correlation line in place of Confidence', (t) => {
  const description = 'Requirements misses in 5: inputs go with a question gap in brain-storm. This is a correlation.';
  const miss = {
    skill: 'behavior-spec',
    kind: null,
    missLabel: 'requirements miss',
    askingSkill: 'brain-storm',
    handoff: { writingSkill: 'brain-storm', artifact: '.workflow/sessions/context-2026-11-17-1000.md' },
    area: ['5: inputs'],
  };
  const record = recordOf(
    [
      fixed('C01', ['O01', 'O02'], { commit: '1111111', confidence: 70, result: 'improved' }),
      cause('C09', ['O03', 'O04'], {
        part: 'brain-storm',
        step: 'question gap 5: inputs',
        description,
        gapArea: '5: inputs',
      }),
    ],
    { C09: miss },
  );
  const f = fixture(t, record);
  const gapPick = pick('C09', {
    files: [BRAIN_STORM],
    change: 'Ask which inputs the product takes.',
    canGoRight: 'The Session names each input.',
    subject: 'ask about inputs',
  });
  delete gapPick.confidence;
  delete gapPick.other;

  const res = f.plan([gapPick]);

  assertPrinted(res);
  assert.deepEqual(res.lines, [
    'C09',
    `Part: ${BRAIN_STORM} - Step "question gap 5: inputs"`,
    'Change: Ask which inputs the product takes.',
    `Cause: C09, Medium, 2 Observations: ${description}`,
    'Correlation: 2 requirements misses in Area 5: inputs followed questions from brain-storm; the questions may not cause them.',
    'Track record: 1 improved, 0 unchanged',
    'Can go wrong: The skill reads the output twice. - Low: The run costs more.',
    'Can go right: The Session names each input.',
  ]);
});

test('[R69-07] a fraction confidence, a missing other, or a watching Cause makes the plan invalid (failure)', (t) => {
  const record = recordOf([cause('C03', ['O01', 'O02']), cause('C07', ['O03'], { state: 'watching' })]);
  const f = fixture(t, record);
  assertPrinted(f.plan([pick('C03')]));

  assertPlanInvalid(f.plan([pick('C03', { confidence: 70.5 })]), 'confidence 70.5');

  const noOther = pick('C03');
  delete noOther.other;
  assertPlanInvalid(f.plan([noOther]), 'missing other');

  assertPlanInvalid(f.plan([pick('C07')]), 'watching Cause');
});

test('[R69-08] type wip or a 101-character header makes the plan invalid (failure)', (t) => {
  const f = fixture(t, oneConfirmed());
  // The header is `fix(pull-work): <subject> (C03)`.
  const subjectFor = (length) => 'r'.repeat(length - 'fix(pull-work):  (C03)'.length);
  assert.equal(`fix(pull-work): ${subjectFor(101)} (C03)`.length, 101);
  assertPrinted(f.plan([pick('C03', { subject: subjectFor(100) })]));

  assertPlanInvalid(f.plan([pick('C03', { type: 'wip' })]), 'type wip');
  assertPlanInvalid(f.plan([pick('C03', { subject: subjectFor(101) })]), 'header of 101 characters');
});

test('[R69-11] empty files or a path that leaves the repo-relative form makes the plan invalid (failure)', (t) => {
  const f = fixture(t, oneConfirmed());
  assertPrinted(f.plan([pick('C03')]));

  assertPlanInvalid(f.plan([pick('C03', { files: [] })]), 'empty files');

  // Each bad path follows a good one, so every entry of `files` counts.
  const bad = {
    'parent path': '../outside.txt',
    'absolute path in the repo': join(f.pw, PULL_WORK).replaceAll('\\', '/'),
    'rooted path': '/outside.txt',
    'path with backslashes': PULL_WORK.replaceAll('/', '\\'),
  };
  for (const [what, path] of Object.entries(bad)) {
    assertPlanInvalid(f.plan([pick('C03', { files: [PULL_WORK, path] })]), what);
  }
});

test('[R69-12] a repeated Cause or a bad confidence, canGoWrong, Impact, or subject makes the plan invalid (failure)', (t) => {
  const f = fixture(t, oneConfirmed());
  assertPrinted(f.plan([pick('C03')]));

  assertPlanInvalid(f.plan([pick('C03'), pick('C03')]), 'Cause listed twice');
  assertPlanInvalid(f.plan([pick('C03', { confidence: 101 })]), 'confidence 101');
  assertPlanInvalid(f.plan([pick('C03', { canGoWrong: [] })]), 'empty canGoWrong');
  assertPlanInvalid(f.plan([pick('C03', { canGoWrong: [wrong({ impact: 'Severe' })] })]), 'Impact Severe');
  assertPlanInvalid(f.plan([pick('C03', { subject: 'Read the gate exit code' })]), 'subject starts uppercase');
  assertPlanInvalid(f.plan([pick('C03', { subject: 'read the gate exit code.' })]), 'subject ends in a period');
});

test('[Q-ste-09] a 26-word change prints in full, then fails the STE check (failure)', (t) => {
  const f = fixture(t, oneConfirmed());
  const atLimit = f.plan([pick('C03', { change: sentenceOf(25) })]);
  assertPrinted(atLimit);
  assert.deepEqual(atLimit.filled, blockOf('C03', { change: sentenceOf(25) }));

  const change = sentenceOf(26);
  assert.equal(change.split(' ').length, 26);
  const res = f.plan([pick('C03', { change })]);

  assert.equal(res.status, 1, `exit code: ${res.text}`);
  assert.deepEqual(res.filled, [
    ...blockOf('C03', { change }),
    'notice: ste-check-failed: 1 sentences',
    '- picks.1.change: 26 words, limit 25',
  ]);
});

test('[Q-ste-10] a canGoWrong outcome of 21 words fails the STE check with limit 20 (failure)', (t) => {
  const f = fixture(t, oneConfirmed());
  const atLimit = f.plan([pick('C03', { canGoWrong: [wrong({ outcome: sentenceOf(20) })] })]);
  assertPrinted(atLimit);
  assert.deepEqual(atLimit.filled, blockOf('C03', { outcome: sentenceOf(20) }));

  const outcome = sentenceOf(21);
  assert.equal(outcome.split(' ').length, 21);
  const res = f.plan([pick('C03', { canGoWrong: [wrong({ outcome })] })]);

  assert.equal(res.status, 1, `exit code: ${res.text}`);
  const block = blockOf('C03', { outcome });
  assert.deepEqual(res.filled.slice(0, -1), [...block, 'notice: ste-check-failed: 1 sentences']);
  assert.match(res.filled.at(-1), /^- picks\.1\.\S+: 21 words, limit 20$/, res.text);
});

test('[R64-43] a secret in a change shows as [secret removed]', (t) => {
  const f = fixture(t, oneConfirmed());

  const res = f.plan([pick('C03', { change: `Never print ${SECRET} in the log.` })]);

  assertPrinted(res);
  assertLine(res, 'Change: Never print [secret removed] in the log.');
  assert.equal(res.text.includes(SECRET), false, `the secret shows: ${res.text}`);
});

test('[R68-15] fix-plan on a dirty tree names the paths and stops (failure)', (t) => {
  const f = fixture(t, oneConfirmed());
  put(join(f.pw, 'notes.txt'), 'notes\n');
  put(join(f.pw, 'todo.txt'), 'todo\n');

  const res = f.plan([pick('C03')]);

  assert.equal(res.status, 1, `exit code: ${res.text}`);
  assert.deepEqual(res.lines, ['fix-cause failed: dirty-tree: notes.txt, todo.txt']);
});
