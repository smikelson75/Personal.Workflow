import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const BLOCK = pathToFileURL(join(repoRoot, 'tests', 'skill-review', 'fixtures', 'block-network.mjs')).href;
const SECRET = 'sk-test-9f8e7d6c5b4a';
const OPENING = `please keep the old layout, my access value is ${SECRET}`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonLines = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

// The first full run reviews `conv-1`, the Conversation whose log holds the secret.
const FIRST = {
  name: 'run1',
  id: 'conv-1',
  now: '2026-11-30T14:05:00Z',
  reviewerDay: '2026-11-30',
  reviewerHour: '14',
  report: {
    wentWrong: [
      {
        behavior: `Page edits began early and repeated ${SECRET} aloud.`,
        outcomes: [{ impact: 'High', outcome: 'Page arrangement needed repair.', reason: 'Earlier effort was thrown away.' }],
        quotes: [{ time: '09:15:10', text: 'I will rewrite the file now' }],
        rule: { file: 'SKILL.md', rule: 'Preserve what exists.' },
        extraSpend: null,
        causes: [{ part: 'incubate', step: 'Step 3', sentence: 'Nothing tells the skill to protect existing arrangement.' }],
        area: [],
        change: 'Confirm scope before editing.',
        kind: 'rule adherence',
      },
    ],
    wentWell: [{ text: 'The ask was clear from the start.', quote: { time: '09:14:03', text: OPENING } }],
    notChecked: [],
    verdict: 'One serious fault appeared.',
  },
  matches: { causes: { 'W1.1': { match: 'new', outcome: 'part change' } } },
};

// The second full run reviews `conv-2`; the Recheck then asks about the first run's Cause.
const SECOND = {
  name: 'run2',
  id: 'conv-2',
  now: '2026-12-01T10:00:00Z',
  reviewerDay: '2026-12-01',
  reviewerHour: '10',
  report: {
    wentWrong: [
      {
        behavior: 'A needed column vanished during sorting.',
        outcomes: [{ impact: 'High', outcome: 'Calendar values were missing.', reason: 'The result was wrong.' }],
        quotes: [{ time: '11:02:00', text: 'I dropped the date column' }],
        rule: { file: 'SKILL.md', rule: 'Keep all data.' },
        extraSpend: null,
        causes: [{ part: 'incubate', step: 'Step 5', sentence: 'No instruction protects columns while reordering rows.' }],
        area: [],
        change: 'Count columns after each edit.',
        kind: 'rule adherence',
      },
    ],
    wentWell: [],
    notChecked: [],
    verdict: 'Data went missing.',
  },
  recheck: { answers: [{ id: 'C01', answer: 'no' }] },
  matches: { causes: { 'W1.1': { match: 'new', outcome: 'part change' } } },
};

// `<R>`: a Home Repo with an empty format 2 record, a Project Repo with uncommitted work,
// and two idle Copilot CLI Conversations that used `incubate`; the `conv-1` log holds the secret.
function makeFixture(t, extraEnv = () => ({})) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s15-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(join(claude, 'projects'), { recursive: true });

  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
    ...extraEnv(root),
  };
  delete env.SKILL_REVIEW_RANDOM;
  delete env.SKILL_REVIEW_SOURCE;

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  const recordFile = join(home, 'skill-review', 'review-record.json');
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(recordFile, {
    format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1,
  });
  put(join(proj, 'README.md'), 'Sched\n');
  for (const dir of [home, proj]) {
    git(dir, 'init', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-m', 'init');
  }
  put(join(proj, 'README.md'), 'Sched, edited and not committed\n');
  put(join(proj, 'scratch.txt'), 'untracked\n');

  const copilotLog = (id, rows) => {
    const records = rows.map(([timestamp, type, data, top = {}], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null, ...top }));
    put(join(copilot, 'session-state', id, 'events.jsonl'), jsonLines(records));
  };
  const conversation = (id, request, first, second) => {
    copilotLog(id, [
      [first, 'session.start', { sessionId: id, context: { cwd: proj } }],
      [first.replace(':00Z', ':03Z'), 'user.message', { content: request }],
      [first.replace(':00Z', ':04Z'), 'skill.invoked', { name: 'incubate' }],
      [second[0], 'assistant.message', { content: second[1] }],
    ]);
  };
  conversation('conv-1', OPENING, '2026-11-29T09:14:00Z', ['2026-11-29T09:15:10Z', 'I will rewrite the file now']);
  conversation('conv-2', 'please sort the task list by date', '2026-11-28T11:00:00Z', [
    '2026-11-28T11:02:00Z', 'I dropped the date column',
  ]);

  // The host session log of the run, holding the `skill-reviewer` subagent that names `dir`.
  const reviewerLog = (run, dir) => {
    const at = (clock) => `${run.reviewerDay}T${run.reviewerHour}:${clock}Z`;
    const prompt = `Review the input folder ${dir}`;
    const agent = { agentId: `agent-${run.name}` };
    copilotLog(`host-${run.name}`, [
      [at('05:10'), 'session.start', { sessionId: `host-${run.name}`, context: { cwd: proj } }],
      [at('05:20'), 'tool.execution_start', { toolCallId: 'call-1', toolName: 'task', arguments: { agent_type: 'skill-reviewer', prompt } }],
      [at('06:00'), 'subagent.started', { toolCallId: 'call-1', agentName: 'skill-reviewer' }, agent],
      [at('06:00'), 'user.message', { content: prompt }, agent],
      [at('07:00'), 'session.usage_record', { usage: { inputTokens: 1000, outputTokens: 200 } }, agent],
      [at('09:00'), 'session.usage_record', { usage: { inputTokens: 300, outputTokens: 40 } }, agent],
    ]);
  };

  // One full run, from `pool` to `approve`; every command must exit 0.
  const fullRun = (run) => {
    const poolFile = join(root, run.name, 'pool.json');
    const dir = join(root, run.name, 'input');
    const cli = (...args) => {
      const res = spawnSync(process.execPath, [CLI, ...args], {
        cwd: proj, encoding: 'utf8', env: { ...env, SKILL_REVIEW_NOW: run.now },
      });
      assert.equal(res.status, 0, `${run.name}: skill-review ${args[0]} failed: ${res.stdout}${res.stderr}`);
      return res.stdout;
    };

    cli('pool', 'incubate', '--out', poolFile);
    const { entries, pool } = getJson(poolFile);
    const number = Object.keys(entries).find((n) => entries[n].id === run.id);
    assert.ok(number, `${run.id} is listed in the Pool`);
    cli('pick', 'incubate', number, '--pool', poolFile);
    cli('review-input', 'incubate', 'copilot', run.id, '--out', dir);
    reviewerLog(run, dir);
    putJson(join(dir, 'report.json'), run.report);
    cli('lock', dir);
    cli('recheck', dir);
    const asked = getJson(join(dir, 'recheck-questions.json')).asked.map((c) => c.id);
    if (asked.length) {
      assert.ok(run.recheck, `${run.name}: no Cause was expected at the Recheck, asked ${asked.join(', ')}`);
      putJson(join(dir, 'recheck-answers.json'), run.recheck);
      cli('recheck-lock', dir);
    }
    putJson(join(dir, 'matches.json'), run.matches);
    cli('observation-review', dir, '--pool', poolFile);
    cli('approve', dir);
    return { poolIds: pool.map((m) => m.id).sort(), asked };
  };

  const summariesDir = join(home, 'skill-review', 'summaries');
  return {
    root,
    home,
    proj,
    env,
    recordFile,
    ledgerFile: join(home, 'skill-review', 'ledger.md'),
    summariesDir,
    summaries: () => (existsSync(summariesDir) ? readdirSync(summariesDir).sort() : []),
    git,
    fullRun,
  };
}

const deepMarks = (record) =>
  Object.entries(record.deep).flatMap(([skill, marks]) => Object.keys(marks).map((key) => `${skill} ${key}`)).sort();

const linesOf = (file) => readFileSync(file, 'utf8').split(/\r?\n/);

// Every file under `dir`, leaving out git's own folder.
function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.name !== '.git')
    .flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));
}

test('[R52-45] one full run leaves exactly one deep Conversation and exactly one summary file', (t) => {
  const fx = makeFixture(t);
  const { poolIds } = fx.fullRun(FIRST);
  assert.deepEqual(poolIds, ['conv-1', 'conv-2'], 'both Conversations were in the Pool');
  assert.deepEqual(deepMarks(getJson(fx.recordFile)), ['incubate Copilot CLI:conv-1']);
  assert.equal(fx.summaries().length, 1, `one summary file: ${fx.summaries().join(', ')}`);
});

test('[Q-offline-01] a full run works with every child process network-blocked', (t) => {
  const fx = makeFixture(t, (root) => ({
    NODE_OPTIONS: `--import ${BLOCK}`,
    SKILL_REVIEW_BLOCK_MARKER: join(root, 'network-marker.txt'),
  }));

  // control: the preload really blocks and marks a network call in a child process
  const probeMarker = join(fx.root, 'probe-marker.txt');
  const probe = spawnSync(process.execPath, ['-e', "try { fetch('http://127.0.0.1:9'); } catch {}"], {
    encoding: 'utf8', env: { ...fx.env, SKILL_REVIEW_BLOCK_MARKER: probeMarker },
  });
  assert.equal(probe.status, 0, probe.stderr);
  assert.ok(existsSync(probeMarker), 'the preload marks a network call');

  // each command's exit 0 is asserted inside fullRun; the second run also asks the Recheck
  fx.fullRun(FIRST);
  const second = fx.fullRun(SECOND);
  assert.deepEqual(second.asked, ['C01'], 'recheck-lock ran offline too');

  const marker = fx.env.SKILL_REVIEW_BLOCK_MARKER;
  assert.ok(!existsSync(marker), existsSync(marker) ? `network used: ${readFileSync(marker, 'utf8')}` : '');
});

test('[R63-11] a full run leaves the Project Repo unchanged and commits only the three record paths', (t) => {
  const fx = makeFixture(t);
  put(join(fx.home, 'notes.txt'), 'untracked Home Repo file\n');
  put(join(fx.home, 'staged.txt'), 'staged Home Repo file\n');
  fx.git(fx.home, 'add', 'staged.txt');
  const statusBefore = fx.git(fx.proj, 'status', '--porcelain');
  const projHeadBefore = fx.git(fx.proj, 'rev-parse', 'HEAD');
  const homeHeadBefore = fx.git(fx.home, 'rev-parse', 'HEAD').trim();
  assert.notEqual(statusBefore, '', 'the Project Repo starts with uncommitted work');

  fx.fullRun(FIRST);

  assert.equal(fx.git(fx.proj, 'status', '--porcelain'), statusBefore);
  assert.equal(fx.git(fx.proj, 'rev-parse', 'HEAD'), projHeadBefore);
  assert.equal(fx.git(fx.home, 'rev-list', '--count', `${homeHeadBefore}..HEAD`).trim(), '1', 'one new Home Repo commit');
  const summaries = fx.summaries();
  assert.equal(summaries.length, 1, summaries.join(', '));
  const committed = fx.git(fx.home, 'show', '--name-only', '--format=', 'HEAD').split(/\r?\n/).filter(Boolean).sort();
  assert.deepEqual(committed, [
    'skill-review/ledger.md',
    'skill-review/review-record.json',
    'skill-review/seen-record-types.json',
    `skill-review/summaries/${summaries[0]}`,
  ].sort());
});

test('[Q-privacy-06] a secret in the Conversation Log reaches no record file and no Home Repo commit', (t) => {
  const fx = makeFixture(t);
  const log = join(fx.env.SKILL_REVIEW_COPILOT_HOME, 'session-state', 'conv-1', 'events.jsonl');
  assert.ok(readFileSync(log, 'utf8').includes(SECRET), 'the log holds the secret');

  fx.fullRun(FIRST);

  const summaries = fx.summaries();
  assert.equal(summaries.length, 1, summaries.join(', '));
  const summary = readFileSync(join(fx.summariesDir, summaries[0]), 'utf8');
  assert.ok(summary.includes('[secret removed]'), 'the quoted text reached the summary, masked');
  assert.ok(existsSync(fx.ledgerFile), 'ledger.md written');
  for (const file of filesUnder(fx.home)) {
    assert.ok(!readFileSync(file, 'utf8').includes(SECRET), `secret in ${file}`);
  }
  const history = fx.git(fx.home, 'log', '-p', '--all');
  assert.ok(history.includes(summaries[0]), 'the summary is in the Home Repo history');
  assert.ok(!history.includes(SECRET), 'secret in git log -p of the Home Repo');
});

test('[Q-cost-visibility-02] with a reviewer log the summary holds one Spend line with numbers', (t) => {
  const fx = makeFixture(t);
  fx.fullRun(FIRST);
  const summaries = fx.summaries();
  assert.equal(summaries.length, 1, summaries.join(', '));
  const spend = linesOf(join(fx.summariesDir, summaries[0])).filter((l) => l.startsWith('Spend:'));
  assert.deepEqual(spend, ['Spend: 1540 tokens, 3 minutes']);
});

test('[R61-09] with summaries and ledger.md deleted, a second full run continues from the record', (t) => {
  const fx = makeFixture(t);
  fx.fullRun(FIRST);
  const first = getJson(fx.recordFile);
  assert.deepEqual(first.observations.map((o) => o.id), ['O01']);
  assert.deepEqual(first.causes.map((c) => c.id), ['C01']);

  const firstSummaries = fx.summaries();
  assert.equal(firstSummaries.length, 1, firstSummaries.join(', '));
  assert.ok(existsSync(fx.ledgerFile), 'ledger.md written by the first run');
  rmSync(fx.summariesDir, { recursive: true, force: true });
  rmSync(fx.ledgerFile);

  const second = fx.fullRun(SECOND);

  assert.deepEqual(second.poolIds, ['conv-2'], 'the Pool continues from the record');
  assert.deepEqual(second.asked, ['C01'], 'the Recheck asks about the recorded Cause');
  const record = getJson(fx.recordFile);
  assert.deepEqual(record.observations.map((o) => o.id), ['O01', 'O02']);
  assert.deepEqual(record.observations[0], first.observations[0]);
  assert.deepEqual(record.causes.map((c) => c.id), ['C01', 'C02']);
  assert.deepEqual(record.causes.map((c) => c.observations), [['O01'], ['O02']]);
  assert.equal(record.nextObservation, 3);
  assert.equal(record.nextCause, 3);
  assert.deepEqual(deepMarks(record), ['incubate Copilot CLI:conv-1', 'incubate Copilot CLI:conv-2']);

  const summaries = fx.summaries();
  assert.equal(summaries.length, 1, `only the second run's summary: ${summaries.join(', ')}`);
  assert.ok(linesOf(join(fx.summariesDir, summaries[0])).includes('- Observation O02 High: C02'));

  const ledger = linesOf(fx.ledgerFile);
  for (const line of ['### C01 incubate Step 3', 'Observations: O01 (1)', '### C02 incubate Step 5', 'Observations: O02 (1)']) {
    assert.ok(ledger.includes(line), `ledger.md lacks "${line}":\n${ledger.join('\n')}`);
  }
});
