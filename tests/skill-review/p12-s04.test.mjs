import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const CLI = resolve(import.meta.dirname, '..', '..', '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T12:00:00Z';
const SECRET = 'sk-test-9f8e7d6c5b4a';

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `fixture: git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function repo(dir, files) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'user.email', 'fixture@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'config', 'core.hooksPath', '.git/hooks');
  for (const [rel, text] of Object.entries(files)) write(join(dir, rel), text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'chore: fixture');
  return dir;
}

// One Observation, each from its own Conversation. `change` is left out when not given.
function observation(id, causeIds, impact, { change, description, skill = 'pull-work' } = {}) {
  return {
    id,
    skill,
    harness: 'Claude Code',
    conversation: `conversation-${id}`,
    time: '2026-11-28T10:00:00.000Z',
    position: 12,
    agentLog: null,
    description: description ?? `The run skipped a check (${id}).`,
    outcomes: [{ impact, outcome: 'The work needs rework.', reason: 'A later step uses the result.' }],
    impact,
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: causeIds,
    recordedAt: '2026-11-28T12:00:00.000Z',
    ...(change ? { change } : {}),
  };
}

function cause(id, state, impact, observationIds, extra = {}) {
  return {
    id,
    part: 'pull-work',
    step: 'Verify the Card',
    description: 'The step does not ask for a check of the result.',
    state,
    impact,
    observations: observationIds,
    outcome: 'part change',
    outcomeReason: null,
    fixType: 'clarified rule',
    fixReason: 'One rule covers the gap.',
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

// A format 2 Review Record that holds `causes` and their `observations`.
function record(causes, observations) {
  const next = (items) => Math.max(0, ...items.map((i) => Number(i.id.slice(1)))) + 1;
  const deep = {};
  for (const o of observations) {
    deep[o.skill] ??= {};
    deep[o.skill][`${o.harness}:${o.conversation}`] = { date: '2026-11-28', path: null };
  }
  return {
    format: 2,
    deep,
    handoffs: [],
    observations,
    causes,
    installs: [],
    nextObservation: next(observations),
    nextCause: next(causes),
  };
}

// A fake Personal.Workflow repo and a Home Repo in one temporary folder.
// `recordText` is the Review Record file text; `omit` leaves one fake repo file out.
function sandbox(t, { recordText, omit = null }) {
  const root = mkdtempSync(join(tmpdir(), 'p12-s04-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pwFiles = {
    'README.md': '# Personal.Workflow\n',
    'scripts/update-home.mjs': 'process.exit(0);\n',
    'language-addons/node/harness/SKILL.md': '---\nname: harness\ndescription: Node harness.\n---\n\n# Harness\n',
    'core/tools/workflow-check/bin/workflow-check.mjs': 'process.exit(0);\n',
    'core/tools/workflow-check/tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
    'core/tools/workflow-core/tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
    'tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
  };
  if (omit) delete pwFiles[omit];
  const pw = repo(join(root, 'Personal.Workflow'), pwFiles);
  const home = repo(join(root, 'home'), { 'skill-review/review-record.json': recordText });
  return { root, pw, home };
}

const withRecord = (t, causes, observations, options = {}) =>
  sandbox(t, { recordText: `${JSON.stringify(record(causes, observations), null, 2)}\n`, ...options });

// `withHome: false` leaves WORKFLOW_HOME unset in the child.
function fixList(box, { withHome = true } = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'WORKFLOW_HOME') delete env[key];
  }
  if (withHome) env.WORKFLOW_HOME = box.home;
  env.TZ = 'UTC';
  env.SKILL_REVIEW_NOW = NOW;
  const res = spawnSync(process.execPath, [CLI, 'fix-list'], { cwd: box.pw, env, encoding: 'utf8' });
  const lines = res.stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l !== '');
  return { code: res.status, lines, stdout: res.stdout, stderr: res.stderr };
}

// Every folder and file under the sandbox (git internals left out) with file contents, plus both repos' HEAD.
function snapshot(box) {
  const entries = {};
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const path = join(dir, e.name);
      const key = relative(box.root, path).replaceAll('\\', '/');
      if (e.isDirectory()) {
        entries[`${key}/`] = null;
        walk(path);
      } else entries[key] = readFileSync(path, 'base64');
    }
  };
  walk(box.root);
  return { entries, pwHead: git(box.pw, 'rev-parse', 'HEAD'), homeHead: git(box.home, 'rev-parse', 'HEAD') };
}

// Runs fix-list and asserts its exact lines, its exit code, and that neither repo changed.
function assertFixList(box, expected, code, options) {
  const before = snapshot(box);
  const res = fixList(box, options);
  assert.deepEqual(res.lines, expected, res.stderr);
  assert.equal(res.code, code, `${res.stdout}${res.stderr}`);
  assert.deepEqual(snapshot(box), before);
  return res;
}

// One offered Cause, for the failure cases: without the fault, fix-list would list it.
const offered = () => ({
  causes: [cause('C01', 'confirmed', 'Critical', ['O01'])],
  observations: [observation('O01', ['C01'], 'Critical', { change: 'Ask first.' })],
});

test('[R68-08] fix-list prints confirmed Causes highest Impact first and leaves out a watching Cause', (t) => {
  const box = withRecord(
    t,
    [
      cause('C02', 'confirmed', 'Low', ['O01', 'O02'], { part: 'incubate', step: 'Exit check' }),
      cause('C05', 'confirmed', 'Critical', ['O03'], { part: 'brain-storm', step: 'Root branches' }),
      cause('C07', 'watching', 'High', ['O04']),
    ],
    [
      observation('O01', ['C02'], 'Low', { change: 'Name the exit rule.' }),
      observation('O02', ['C02'], 'Low', { change: 'Run the exit check.' }),
      observation('O03', ['C05'], 'Critical', { change: 'Ask about every branch.' }),
      observation('O04', ['C07'], 'High', { change: 'Read the log.' }),
    ],
  );

  const res = assertFixList(
    box,
    [
      'C05 Critical brain-storm Root branches - 1 Observations',
      'Change to consider: Ask about every branch.',
      'C02 Low incubate Exit check - 2 Observations',
      'Change to consider: Run the exit check.',
    ],
    0,
  );
  assert.ok(!res.lines.some((l) => l.includes('C07')), res.stdout);
});

test('[R68-09] fix-list orders equal Impact by most Observations, then oldest ID', (t) => {
  const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `O${String(from + i).padStart(2, '0')}`);
  const observationsFor = (causeId, list) =>
    list.map((id) => observation(id, [causeId], 'High', { change: `Check the step for ${causeId}.` }));
  const box = withRecord(
    t,
    [
      // A confirmed High Cause with 1 Observation: the state an undone setup fix leaves (R72).
      cause('C03', 'confirmed', 'High', ids(1, 1), { step: 'Pick the Card', reverted: ['5bba79e'] }),
      cause('C06', 'confirmed', 'High', ids(2, 4), { step: 'Report the result' }),
      cause('C04', 'confirmed', 'High', ids(5, 7), { step: 'Run the Gate' }),
    ],
    [...observationsFor('C03', ids(1, 1)), ...observationsFor('C06', ids(2, 4)), ...observationsFor('C04', ids(5, 7))],
  );

  assertFixList(
    box,
    [
      'C04 High pull-work Run the Gate - 3 Observations',
      'Change to consider: Check the step for C04.',
      'C06 High pull-work Report the result - 3 Observations',
      'Change to consider: Check the step for C06.',
      'C03 High pull-work Pick the Card - 1 Observations',
      'Change to consider: Check the step for C03.',
    ],
    0,
  );
});

test('[R68-10] fix-list with nothing to offer says nothing to fix and writes nothing', (t) => {
  const settled = (result) => ({ commit: '1a2b3c4', confidence: 70, result, settledAt: '2026-11-29T09:00:00.000Z' });
  const box = withRecord(
    t,
    [
      cause('C01', 'changed', 'Critical', ['O01'], { changeCommit: '9f8e7d6', confidence: 60 }),
      cause('C02', 'improved', 'Critical', ['O02'], {
        changeCommit: '1a2b3c4',
        confidence: 70,
        chances: [
          { conversation: 'Claude Code:chance-1', answer: 'no', at: '2026-11-28T14:00:00.000Z' },
          { conversation: 'Claude Code:chance-2', answer: 'no', at: '2026-11-29T09:00:00.000Z' },
        ],
        fixes: [settled('improved')],
      }),
      cause('C03', 'dismissed', 'High', ['O03'], { dismissed: { reason: 'model habit', name: 'fixture-model' } }),
      cause('C04', 'confirmed', 'Critical', ['O04'], { outcome: 'Developer note', fixType: null, fixReason: null }),
      cause('C05', 'confirmed', 'Critical', ['O05'], {
        outcome: 'no action',
        outcomeReason: 'The cost of a change is too high.',
        fixType: null,
        fixReason: null,
      }),
    ],
    [
      observation('O01', ['C01'], 'Critical', { change: 'Ask first.' }),
      observation('O02', ['C02'], 'Critical', { change: 'Check the file.' }),
      observation('O03', ['C03'], 'High', { change: 'Read the log.' }),
      observation('O04', ['C04'], 'Critical', { change: 'Tell the Developer.' }),
      observation('O05', ['C05'], 'Critical', { change: 'Keep the step.' }),
    ],
  );

  assertFixList(box, ['fix-cause: nothing to fix'], 0);
});

test('[R68-11] fix-list lists a confirmed question gap Cause', (t) => {
  const area = '5: inputs';
  const miss = (id, artifact, change) => ({
    ...observation(id, ['C01'], 'High', { change, skill: 'incubate' }),
    kind: null,
    missLabel: 'requirements miss',
    side: null,
    handoff: { writingSkill: 'brain-storm', artifact },
    askingSkill: 'brain-storm',
    area: [area],
  });
  const box = withRecord(
    t,
    [
      cause('C01', 'confirmed', 'High', ['O01', 'O02'], {
        part: 'brain-storm',
        step: `question gap ${area}`,
        description: `Requirements misses in ${area} go with a question gap in brain-storm. This is a correlation.`,
        gapArea: area,
      }),
    ],
    [
      miss('O01', '.workflow/sessions/context-one.md', 'Ask which file holds the input.'),
      miss('O02', '.workflow/sessions/context-two.md', 'Ask where each input comes from.'),
    ],
  );

  assertFixList(
    box,
    ['C01 High brain-storm question gap 5: inputs - 2 Observations', 'Change to consider: Ask where each input comes from.'],
    0,
  );
});

test('[R68-12] fix-list shows the change of the newest Observation of the Cause', (t) => {
  const box = withRecord(
    t,
    [
      cause('C01', 'confirmed', 'Medium', ['O01', 'O03']),
      cause('C02', 'watching', 'Medium', ['O04']),
    ],
    [
      observation('O01', ['C01'], 'Medium', { change: 'Ask first.' }),
      observation('O03', ['C01'], 'Medium', { change: 'Check the file.' }),
      // Newer than O03, but it belongs to another Cause.
      observation('O04', ['C02'], 'Medium', { change: 'Read the log.' }),
    ],
  );

  assertFixList(
    box,
    ['C01 Medium pull-work Verify the Card - 2 Observations', 'Change to consider: Check the file.'],
    0,
  );
});

test('[R68-17] fix-list skips a newer Observation with no change for the newest one that has one', (t) => {
  const box = withRecord(
    t,
    [cause('C05', 'confirmed', 'High', ['O14', 'O21'])],
    [
      observation('O14', ['C05'], 'High', { change: 'Ask first.' }),
      observation('O21', ['C05'], 'High'),
    ],
  );

  assertFixList(box, ['C05 High pull-work Verify the Card - 2 Observations', 'Change to consider: Ask first.'], 0);
});

test('[R68-18] fix-list says none recorded when no Observation of the Cause has a change', (t) => {
  const box = withRecord(t, [cause('C06', 'confirmed', 'Critical', ['O01'])], [observation('O01', ['C06'], 'Critical')]);

  assertFixList(box, ['C06 Critical pull-work Verify the Card - 1 Observations', 'Change to consider: none recorded'], 0);
});

test('[R68-13] fix-list stops on a dirty tree and names the path', (t) => {
  const { causes, observations } = offered();
  const box = withRecord(t, causes, observations);
  write(join(box.pw, 'notes.txt'), 'my notes\n');

  assertFixList(box, ['fix-cause failed: dirty-tree: notes.txt'], 1);
});

test('[R68-14] fix-list stops on a Review Record that is not JSON and names the file', (t) => {
  const box = sandbox(t, { recordText: 'this is not JSON\n' });
  const file = join(box.home, 'skill-review', 'review-record.json');

  assertFixList(box, [`fix-cause failed: records-unreadable: ${file}`], 1);
});

test('[R67-17] fix-list without WORKFLOW_HOME stops with home-layout-required', (t) => {
  const { causes, observations } = offered();
  const box = withRecord(t, causes, observations);

  assertFixList(box, ['fix-cause failed: home-layout-required: start the Harness with the Launch Script'], 1, {
    withHome: false,
  });
});

test('[R73-02] fix-list in a repo without the Update Script stops with not-personal-workflow', (t) => {
  const { causes, observations } = offered();
  const box = withRecord(t, causes, observations, { omit: 'scripts/update-home.mjs' });

  assertFixList(box, ['fix-cause failed: not-personal-workflow: run it in Personal.Workflow'], 1);
});

test('[R64-42] fix-list masks a secret in its output', (t) => {
  const description = `The step copies ${SECRET} into the example.`;
  const box = withRecord(
    t,
    [cause('C01', 'confirmed', 'Critical', ['O01'], { description })],
    [observation('O01', ['C01'], 'Critical', { description, change: `Remove ${SECRET} from the example.` })],
  );

  const res = assertFixList(
    box,
    ['C01 Critical pull-work Verify the Card - 1 Observations', 'Change to consider: Remove [secret removed] from the example.'],
    0,
  );
  assert.ok(!`${res.stdout}${res.stderr}`.includes(SECRET), 'the secret is in the output');
});
