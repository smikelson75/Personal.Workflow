import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CONVERSATION = 'conv-1';
const KEY = `Claude Code:${CONVERSATION}`;
const START = '2026-11-29T10:00:00Z';
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
const NEW = { match: 'new', outcome: 'part change', ...FIX };

// Conversation Log text the quotes point at. Main runs on sonnet-5.5/medium, then opus-5.5/high from 10:15:00.
const MAIN_TEXT = 'Main final reply about the page layout';
const JUNIOR_TEXT = 'Junior engineer reply about the page layout';
const MAIN_QUOTE = { time: '10:20:12', text: MAIN_TEXT };
const JUNIOR_QUOTE = { time: '10:05:00', text: JUNIOR_TEXT };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonl = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';

// A format 2 Review Record observation of `incubate` without any Model Setting.
function observation(id, causeIds, { impact = 'Medium', change } = {}) {
  return {
    id,
    skill: 'incubate',
    harness: 'Claude Code',
    conversation: `conv-${id}`,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: `The skill left out a needed step (${id}).`,
    outcomes: [{ impact, outcome: 'The Developer added the step by hand.', reason: 'The step was skipped.' }],
    impact,
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: causeIds,
    recordedAt: '2026-11-26T11:00:00.000Z',
    ...(change ? { change } : {}),
  };
}

function cause(id, state, observationIds, extra = {}) {
  return {
    id,
    part: 'incubate',
    step: 'Step 4',
    description: 'The step 4 rule lets the skill end too early.',
    state,
    impact: 'Medium',
    observations: observationIds,
    outcome: 'part change',
    outcomeReason: null,
    ...FIX,
    dismissed: null,
    answers: [{ conversation: 'Claude Code:conv-0', answer: 'seen', at: '2026-11-26T11:00:00.000Z' }],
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

const emptyRecord = () => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [],
  causes: [],
  installs: [],
  nextObservation: 1,
  nextCause: 1,
});

// C10 watching, from one earlier Medium Observation O01.
const watchingRecord = () => ({
  ...emptyRecord(),
  deep: { incubate: { 'Claude Code:conv-0': { date: '2026-11-26', path: null } } },
  observations: [observation('O01', ['C10'])],
  causes: [cause('C10', 'watching', ['O01'])],
  nextObservation: 2,
  nextCause: 11,
});

// A blind What-went-wrong entry. `quotes` default to none.
function entry({ behavior, impact = 'High', quotes = [] }) {
  return {
    behavior,
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The structure was lost.' }],
    quotes,
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    kind: 'token cost',
    causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not tell the skill to keep the structure.' }],
    area: [],
    change: 'Ask before rewriting.',
  };
}
const W1 = 'The skill replaced the page structure.';
const W2 = 'The skill dropped a saved booking.';

const seen = (id, impact, quote) => ({
  id,
  answer: 'seen',
  quote,
  outcome: { impact, outcome: 'The Developer ran the check by hand.', reason: 'The check was skipped.' },
  extraSpend: null,
});

// Every file under `dir` (git internals left out) as relative path -> base64 content.
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll('\\', '/')] = readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

// A Home Repo and Project Repo (git), a Claude Code Conversation (main, and a `junior-engineer` subagent on
// haiku-5.5/low when `subagent`), and an input folder locked by the real `lock`, `recheck`, and `recheck-lock`.
function fixture(t, { record = emptyRecord(), wrong = [], answers = [], matches = {}, subagent = false } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s06-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const claude = join(root, 'claude');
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
    SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot'),
    SKILL_REVIEW_CLAUDE_HOME: claude,
  });
  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  for (const repo of [home, project]) {
    mkdirSync(repo, { recursive: true });
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
  }
  putJson(join(home, 'skill-review', 'review-record.json'), record);
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  git(home, 'add', '-A');
  git(home, 'commit', '-m', 'init home');
  put(join(project, 'README.md'), '# Sched\n');
  git(project, 'add', '-A');
  git(project, 'commit', '-m', 'init project');

  const folder = join(claude, 'projects', 'folder');
  const log = join(folder, `${CONVERSATION}.jsonl`);
  const at = (time) => `2026-11-29T${time}Z`;
  const base = { cwd: project, sessionId: CONVERSATION };
  const reply = (n, time, model, effort, text) => ({
    ...base,
    type: 'assistant',
    timestamp: at(time),
    effort,
    message: { id: `msg-${n}`, role: 'assistant', model, content: [{ type: 'text', text }] },
  });
  put(
    log,
    jsonl([
      { ...base, type: 'user', timestamp: at('10:00:00'), message: { role: 'user', content: 'please keep the old layout' } },
      reply(1, '10:10:00', 'claude-sonnet-5-5', 'medium', 'Main early reply about the plan'),
      reply(2, '10:15:30', 'claude-opus-5-5', 'high', 'Main switched reply about the plan'),
      reply(3, '10:20:12', 'claude-opus-5-5', 'high', MAIN_TEXT),
    ]),
  );
  const logFiles = [log];
  if (subagent) {
    const agent = join(folder, CONVERSATION, 'subagents', 'agent-1.jsonl');
    put(agent, jsonl([{ ...reply(9, '10:05:00', 'claude-haiku-5-5', 'low', JUNIOR_TEXT), isSidechain: true }]));
    putJson(join(folder, CONVERSATION, 'subagents', 'agent-1.meta.json'), { agentType: 'junior-engineer' });
    logFiles.push(agent);
  }

  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Claude Code',
    conversation: CONVERSATION,
    projectRoot: project,
    start: START,
    skillVersion: 'c1c1c1c',
    logFiles,
    handoffs: [],
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(dir, 'report.json'), {
    wentWrong: wrong,
    wentWell: [],
    notChecked: [],
    verdict: wrong.length ? 'One problem found.' : 'No problem found.',
  });

  const run = (...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: project, env, encoding: 'utf8' });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };
  const prepare = (...args) => {
    const res = run(...args);
    assert.equal(res.status, 0, `fixture ${args[0]} failed: ${res.output}`);
  };

  prepare('lock', dir);
  prepare('recheck', dir);
  const asked = readJson(join(dir, 'recheck-questions.json')).asked.map((c) => c.id);
  assert.deepEqual(asked, answers.map((a) => a.id), 'fixture: the Causes the Recheck asks about');
  if (answers.length) {
    putJson(join(dir, 'recheck-answers.json'), { answers });
    prepare('recheck-lock', dir);
  }
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });
  const poolFile = join(root, 'pool.json');
  putJson(poolFile, {
    skill: 'incubate',
    entries: { 1: { harness: 'Claude Code', id: CONVERSATION } },
    pool: [{ harness: 'Claude Code', id: CONVERSATION, text: '2026-11-29 10:00 Claude Code conv-1' }],
    notices: [],
    picked: { harness: 'Claude Code', id: CONVERSATION, from: 'tokens 5' },
  });

  const recordFile = join(home, 'skill-review', 'review-record.json');
  return {
    home,
    dir,
    recordFile,
    ledgerFile: join(home, 'skill-review', 'ledger.md'),
    review() {
      const res = run('observation-review', dir, '--pool', poolFile);
      assert.equal(res.status, 0, res.output);
      return res;
    },
    approve() {
      this.review();
      const res = run('approve', dir);
      assert.equal(res.status, 0, res.output);
      return readJson(recordFile);
    },
    head: () => git(home, 'rev-parse', 'HEAD').trim(),
  };
}

function byDescription(record, text) {
  const found = record.observations.find((o) => o.description === text);
  assert.ok(found, `no Observation described "${text}" in ${JSON.stringify(record.observations)}`);
  return found;
}

const twoEntries = () => [
  entry({ behavior: W1, impact: 'High', quotes: [MAIN_QUOTE] }),
  entry({ behavior: W2, impact: 'Medium' }),
];
const twoMatches = () => ({ 'W1.1': NEW, 'W2.1': NEW });

test('[R106-01] an approved run stores the Ran on pairs of W1 and the Conversation Models in the deep mark', (t) => {
  const f = fixture(t, { wrong: twoEntries(), matches: twoMatches() });

  const record = f.approve();

  assert.deepEqual(byDescription(record, W1).ranOn, ['main opus-5.5/high']);
  assert.deepEqual(record.deep.incubate[KEY].models, [
    { agent: 'main', runs: 1, settings: ['sonnet-5.5/medium', 'opus-5.5/high'] },
  ]);
});

test('[R106-02] an Observation of an entry that shows Ran on: unknown holds ranOn unknown', (t) => {
  const f = fixture(t, { wrong: twoEntries(), matches: twoMatches() });

  const record = f.approve();

  assert.deepEqual(byDescription(record, W2).ranOn, ['unknown']);
});

test('[R106-03] a blind entry merged with a Recheck seen answer keeps both pairs in time order', (t) => {
  const f = fixture(t, {
    record: watchingRecord(),
    subagent: true,
    wrong: [entry({ behavior: W1, impact: 'Medium', quotes: [MAIN_QUOTE] })],
    answers: [seen('C10', 'Low', JUNIOR_QUOTE)],
    matches: { 'W1.1': { match: 'C10' } },
  });

  const record = f.approve();

  assert.deepEqual(record.observations.map((o) => o.id), ['O01', 'O02']);
  assert.deepEqual(byDescription(record, W1).ranOn, ['junior-engineer haiku-5.5/low', 'main opus-5.5/high']);
});

test('[R106-04] an Observation that only a Recheck seen answer proposed holds the pair of its quote', (t) => {
  const f = fixture(t, {
    record: watchingRecord(),
    answers: [seen('C10', 'Medium', MAIN_QUOTE)],
  });

  const record = f.approve();

  assert.deepEqual(record.observations.map((o) => o.id), ['O01', 'O02']);
  assert.deepEqual(record.observations.find((o) => o.id === 'O02').ranOn, ['main opus-5.5/high']);
});

test('[R106-05] Observations O01 to O12 without ranOn stay byte-identical and get no ranOn after approval', (t) => {
  const ids = Array.from({ length: 12 }, (_, i) => `O${String(i + 1).padStart(2, '0')}`);
  const before = ids.map((id) => observation(id, ['C10']));
  const f = fixture(t, {
    record: {
      ...emptyRecord(),
      observations: before,
      causes: [cause('C10', 'confirmed', ids)],
      nextObservation: 13,
      nextCause: 11,
    },
    wrong: [entry({ behavior: W1, quotes: [MAIN_QUOTE] })],
    matches: { 'W1.1': NEW },
  });
  const textBefore = before.map((o) => JSON.stringify(o));

  const record = f.approve();

  assert.deepEqual(record.observations.slice(0, 12).map((o) => JSON.stringify(o)), textBefore);
  for (const o of record.observations.slice(0, 12)) assert.equal(Object.hasOwn(o, 'ranOn'), false, o.id);
  assert.deepEqual(byDescription(record, W1).ranOn, ['main opus-5.5/high']);
});

// fix-list runs in a fake Personal.Workflow repo with a Home Repo beside it.
function fixListLines(t, recordValue) {
  const root = mkdtempSync(join(tmpdir(), 'sr-p13s06-fl-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sh = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };
  const repo = (path, files) => {
    mkdirSync(path, { recursive: true });
    sh(path, 'init', '-q');
    sh(path, 'config', 'user.name', 'Fixture');
    sh(path, 'config', 'user.email', 'fixture@example.invalid');
    sh(path, 'config', 'commit.gpgsign', 'false');
    sh(path, 'config', 'core.autocrlf', 'false');
    sh(path, 'config', 'core.hooksPath', '.git/hooks');
    for (const [rel, text] of Object.entries(files)) put(join(path, rel), text);
    sh(path, 'add', '-A');
    sh(path, 'commit', '-q', '-m', 'chore: fixture');
    return path;
  };
  const pw = repo(join(root, 'Personal.Workflow'), {
    'README.md': '# Personal.Workflow\n',
    'scripts/update-home.mjs': 'process.exit(0);\n',
    'language-addons/node/harness/SKILL.md': '---\nname: harness\ndescription: Node harness.\n---\n\n# Harness\n',
    'core/tools/workflow-check/bin/workflow-check.mjs': 'process.exit(0);\n',
    'core/tools/workflow-check/tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
    'core/tools/workflow-core/tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
    'tests/stub.test.mjs': "import test from 'node:test';\n\ntest('stub', () => {});\n",
  });
  const home = repo(join(root, 'home'), { 'skill-review/review-record.json': JSON.stringify(recordValue, null, 2) + '\n' });
  const env = { ...process.env, WORKFLOW_HOME: home, TZ: 'UTC', SKILL_REVIEW_NOW: NOW };
  const res = spawnSync(process.execPath, [CLI, 'fix-list'], { cwd: pw, env, encoding: 'utf8' });
  assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
  return res.stdout.replace(/\r\n/g, '\n').split('\n').filter((l) => l !== '');
}

test('[R106-06] fix-list lines and ledger.md are identical with and without ranOn and models', (t) => {
  const withModels = () => ({
    ...emptyRecord(),
    deep: {
      incubate: {
        'Claude Code:conv-O01': {
          date: '2026-11-26',
          path: null,
          models: [{ agent: 'main', runs: 1, settings: ['sonnet-5.5/medium', 'opus-5.5/high'] }],
        },
      },
    },
    observations: [
      { ...observation('O01', ['C01'], { impact: 'High', change: 'Ask first.' }), ranOn: ['main opus-5.5/high'] },
      { ...observation('O02', ['C01'], { impact: 'High', change: 'Check the exit.' }), ranOn: ['unknown'] },
    ],
    causes: [cause('C01', 'confirmed', ['O01', 'O02'], { impact: 'High' })],
    nextObservation: 3,
    nextCause: 2,
  });
  const strip = (record) => {
    const copy = structuredClone(record);
    for (const o of copy.observations) delete o.ranOn;
    for (const marks of Object.values(copy.deep)) for (const m of Object.values(marks)) delete m.models;
    return copy;
  };
  const plain = strip(withModels());
  assert.ok(JSON.stringify(withModels()).includes('ranOn') && !JSON.stringify(plain).includes('ranOn'), 'fixture');

  const listWith = fixListLines(t, withModels());
  const listWithout = fixListLines(t, plain);
  assert.ok(listWith.length >= 2 && listWith[0].startsWith('C01 High incubate'), listWith.join('\n'));
  assert.deepEqual(listWith, listWithout);

  const entries = () => [entry({ behavior: W1, quotes: [MAIN_QUOTE] })];
  const a = fixture(t, { record: withModels(), wrong: entries(), matches: { 'W1.1': NEW } });
  const b = fixture(t, { record: plain, wrong: entries(), matches: { 'W1.1': NEW } });
  a.approve();
  b.approve();
  assert.equal(readFileSync(a.ledgerFile, 'utf8'), readFileSync(b.ledgerFile, 'utf8'));
});

test('[R106-07] a run stopped after observation-review leaves review-record.json in the Home Repo unchanged', (t) => {
  const f = fixture(t, { wrong: twoEntries(), matches: twoMatches() });
  const before = snapshot(f.home);
  const head = f.head();

  f.review();

  assert.ok(existsSync(join(f.dir, 'review-draft.json')), 'fixture: the review wrote its draft');
  assert.deepEqual(snapshot(f.home), before);
  assert.equal(f.head(), head);
});
