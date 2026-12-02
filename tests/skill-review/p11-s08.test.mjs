import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const OPENING = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const MISSING_LOG = 'notice: reviewer-log-missing';
const SEARCH_SPEND = { tokens: 1000, minutes: 2 };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const getJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonLines = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
const linesOf = (text) => text.split(/\r?\n/).filter((l) => l !== '');

// A spec-valid Deep Review report of `conv-1`.
const REPORT = {
  wentWrong: [
    {
      behavior: 'Page edits began early.',
      outcomes: [{ impact: 'High', outcome: 'Page arrangement needed repair.', reason: 'Earlier effort was thrown away.' }],
      quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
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
};
const MATCHES = {
  causes: { 'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' } },
  gaps: {},
};

// A Home Repo with an empty format 2 record, a Project Repo, and two idle Copilot CLI Conversations
// that used `incubate`.
function makeFixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s08-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const poolFile = join(root, 'pool.json');
  const searchDir = join(root, 'search');
  const dir = join(root, 'input');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(join(claude, 'projects'), { recursive: true });

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  });

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env });
    assert.equal(res.status, 0, `fixture: git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1,
  });
  put(join(proj, 'README.md'), 'Sched\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-m', 'init');
  }

  const copilotLogFile = (id) => join(copilot, 'session-state', id, 'events.jsonl');
  const copilotRows = (rows, start = 1) =>
    jsonLines(rows.map(([timestamp, type, data, top = {}], i) => ({ type, data, id: `e${start + i}`, timestamp, parentId: null, ...top })));
  const conversation = (id, request, first, second) => {
    put(copilotLogFile(id), copilotRows([
      [first, 'session.start', { sessionId: id, context: { cwd: proj } }],
      [first.replace(':00Z', ':03Z'), 'user.message', { content: request }],
      [first.replace(':00Z', ':04Z'), 'skill.invoked', { name: 'incubate' }],
      [second[0], 'assistant.message', { content: second[1] }],
    ]));
  };
  conversation('conv-1', OPENING, '2026-11-29T09:14:00Z', ['2026-11-29T09:15:10Z', ASSISTANT_TEXT]);
  conversation('conv-2', 'please sort the task list by date', '2026-11-28T11:00:00Z', [
    '2026-11-28T11:02:00Z', 'I dropped the date column',
  ]);

  const at = (clock) => `2026-11-30T14:${clock}Z`;

  // The rows of one subagent of the run's host session whose prompt names the input folder:
  // `first` tokens at 14:07 and `second` tokens at 14:09, so 3 active minutes from 14:06.
  const agentRows = (agentType, agentId, callId, first, second) => {
    const prompt = `Review the input folder ${dir}`;
    const agent = { agentId };
    return [
      [at('05:20'), 'tool.execution_start', { toolCallId: callId, toolName: 'task', arguments: { agent_type: agentType, prompt } }],
      [at('06:00'), 'subagent.started', { toolCallId: callId, agentName: agentType }, agent],
      [at('06:00'), 'user.message', { content: prompt }, agent],
      [at('07:00'), 'session.usage_record', { usage: first }, agent],
      [at('09:00'), 'session.usage_record', { usage: second }, agent],
    ];
  };

  // The host session log: one `skill-reviewer` subagent of 500 tokens and 3 minutes, then any `others`.
  const reviewerLog = (others = []) => {
    put(copilotLogFile('host-run'), copilotRows([
      [at('05:10'), 'session.start', { sessionId: 'host-run', context: { cwd: proj } }],
      ...agentRows('skill-reviewer', 'agent-reviewer', 'call-1', { inputTokens: 300, outputTokens: 50 }, { inputTokens: 130, outputTokens: 20 }),
      ...others,
    ]));
  };

  // One follow-up answer of the same reviewer: 100 more tokens and 1 more active minute.
  const followUp = () => {
    const agent = { agentId: 'agent-reviewer' };
    appendFileSync(copilotLogFile('host-run'), copilotRows([
      [at('20:00'), 'user.message', { content: 'why is that High?' }, agent],
      [at('21:00'), 'session.usage_record', { usage: { inputTokens: 80, outputTokens: 20 } }, agent],
    ], 100));
  };

  const cli = (...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, encoding: 'utf8', env });
    return { status: res.status, lines: linesOf(res.stdout ?? ''), stderr: res.stderr };
  };
  const must = (...args) => {
    const res = cli(...args);
    assert.equal(res.status, 0, `skill-review ${args[0]} failed: ${res.lines.join(' | ')} ${res.stderr}`);
    return res;
  };

  // The pool file `search-show` writes: `conv-1` is candidate 1 and `conv-2` is candidate 2.
  const searchPool = (spend = SEARCH_SPEND) => {
    const pool = {
      skill: 'incubate',
      entries: {
        1: { harness: 'Copilot CLI', id: 'conv-1' },
        2: { harness: 'Copilot CLI', id: 'conv-2' },
      },
      pool: [],
      notices: [],
      search: { dir: searchDir, spend },
    };
    putJson(poolFile, pool);
    return pool;
  };

  // From the picked Conversation `conv-1` to the draft Executive Summary.
  const reviewToDraft = ({ logReviewer = true, others = [] } = {}) => {
    must('review-input', 'incubate', 'copilot', 'conv-1', '--out', dir);
    if (logReviewer) reviewerLog(others);
    putJson(join(dir, 'report.json'), REPORT);
    must('lock', dir);
    must('recheck', dir);
    assert.deepEqual(getJson(join(dir, 'recheck-questions.json')).asked, [], 'fixture: no Cause is asked');
    putJson(join(dir, 'matches.json'), MATCHES);
    must('observation-review', dir, '--pool', poolFile);
    return readFileSync(join(dir, 'summary-draft.md'), 'utf8');
  };

  // Approves the draft and returns the one written Executive Summary and the stdout lines.
  const approve = () => {
    const res = must('approve', dir);
    const summaries = join(home, 'skill-review', 'summaries');
    const names = existsSync(summaries) ? readdirSync(summaries) : [];
    assert.equal(names.length, 1, `one written summary: ${names.join(', ')}`);
    return { written: readFileSync(join(summaries, names[0]), 'utf8'), lines: res.lines };
  };

  const homeState = () => ({
    head: git(home, 'rev-parse', 'HEAD'),
    commits: git(home, 'rev-list', '--all', '--count'),
    status: git(home, 'status', '--porcelain', '--untracked-files=all'),
    record: readFileSync(join(home, 'skill-review', 'review-record.json'), 'utf8'),
  });

  return { poolFile, cli, must, searchPool, reviewToDraft, approve, followUp, agentRows, homeState };
}

const headed = (summary, start) => summary.split(/\r?\n/).filter((l) => l.startsWith(start));
const noticeCount = (summary) => summary.split(/\r?\n/).filter((l) => l === MISSING_LOG).length;

// Picks candidate 1 of a search pool file.
function pickSearch(fx, spend) {
  fx.searchPool(spend);
  fx.must('pick', 'incubate', '1', '--pool', fx.poolFile);
}

test('[R79-12] picking a search candidate prints the Conversation and records picked.from search', (t) => {
  const fx = makeFixture(t);
  const pool = fx.searchPool();

  const res = fx.cli('pick', 'incubate', '1', '--pool', fx.poolFile);

  assert.deepEqual(res.lines, ['picked: Copilot CLI conv-1']);
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(getJson(fx.poolFile), { ...pool, picked: { harness: 'Copilot CLI', id: 'conv-1', from: 'search' } });
});

test('[R79-13] the answer R to a search pool file is a bad answer', (t) => {
  const fx = makeFixture(t);
  fx.searchPool();
  const pool = readFileSync(fx.poolFile, 'utf8');
  const home = fx.homeState();

  const res = fx.cli('pick', 'incubate', 'R', '--pool', fx.poolFile);

  assert.deepEqual(res.lines, ['Answer with a number or none.']);
  assert.equal(res.status, 1, res.stderr);
  assert.equal(readFileSync(fx.poolFile, 'utf8'), pool, 'the pool file changed');
  assert.deepEqual(fx.homeState(), home, 'the Home Repo changed');
});

test('[R79-14] the answer none to a search pool file reviews nothing and makes no Home Repo commit', (t) => {
  const fx = makeFixture(t);
  fx.searchPool();
  const pool = readFileSync(fx.poolFile, 'utf8');
  const home = fx.homeState();

  const res = fx.cli('pick', 'incubate', 'none', '--pool', fx.poolFile);

  assert.deepEqual(res.lines, ['skill-review: no Conversation picked; nothing reviewed']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(readFileSync(fx.poolFile, 'utf8'), pool, 'the pool file changed');
  assert.deepEqual(fx.homeState(), home, 'the Home Repo changed');
});

test('[R60-51] the draft and written summaries of a search pick hold Picked from: search', (t) => {
  const fx = makeFixture(t);
  pickSearch(fx);

  const draft = fx.reviewToDraft();
  assert.deepEqual(headed(draft, 'Picked from:'), ['Picked from: search']);

  const { written } = fx.approve();
  assert.deepEqual(headed(written, 'Picked from:'), ['Picked from: search']);
});

test('[R75-31] both summaries of a search pick add the search spend to the reviewer spend', (t) => {
  // search 1000 tokens and 2 minutes; reviewer 500 tokens and 3 minutes
  const fx = makeFixture(t);
  pickSearch(fx, SEARCH_SPEND);

  const draft = fx.reviewToDraft();
  assert.deepEqual(headed(draft, 'Spend:'), ['Spend: 1500 tokens, 5 minutes']);
  assert.equal(noticeCount(draft), 0, 'the draft says the reviewer log is missing');

  const { written, lines } = fx.approve();
  assert.deepEqual(headed(written, 'Spend:'), ['Spend: 1500 tokens, 5 minutes']);
  assert.equal(noticeCount(written), 0, 'the summary says the reviewer log is missing');
  assert.ok(!lines.includes(MISSING_LOG), lines.join(' | '));

  // approve counts the reviewer again, so a follow-up answer adds to the total that holds the search spend
  const later = makeFixture(t);
  pickSearch(later, SEARCH_SPEND);
  const before = later.reviewToDraft();
  assert.deepEqual(headed(before, 'Spend:'), ['Spend: 1500 tokens, 5 minutes']);
  later.followUp();
  assert.deepEqual(headed(later.approve().written, 'Spend:'), ['Spend: 1600 tokens, 6 minutes']);
});

test('[R75-32] an unknown search spend makes the whole Spend unknown with the missing log notice', (t) => {
  const cases = [
    // the search spend is null and the reviewer log is present
    { name: 'search spend null', spend: null, logReviewer: true },
    // the total is also unknown when only the reviewer spend is
    { name: 'reviewer log missing', spend: SEARCH_SPEND, logReviewer: false },
  ];
  for (const { name, spend, logReviewer } of cases) {
    const fx = makeFixture(t);
    pickSearch(fx, spend);

    const draft = fx.reviewToDraft({ logReviewer });
    assert.deepEqual(headed(draft, 'Spend:'), ['Spend: unknown'], `${name}: draft`);
    assert.equal(noticeCount(draft), 1, `${name}: the draft holds the notice once`);

    const { written, lines } = fx.approve();
    assert.deepEqual(headed(written, 'Spend:'), ['Spend: unknown'], `${name}: written summary`);
    assert.equal(noticeCount(written), 1, `${name}: the written summary holds the notice once`);
    assert.ok(!lines.some((l) => l.startsWith('notice:')), `${name}: approve printed ${lines.join(' | ')}`);
  }
});

test('[R75-33] a pick from the pool command counts the reviewer spend only', (t) => {
  const fx = makeFixture(t);
  fx.must('pool', 'incubate', '--out', fx.poolFile);
  const { entries } = getJson(fx.poolFile);
  const number = Object.keys(entries).find((n) => entries[n].id === 'conv-1');
  assert.ok(number, 'fixture: conv-1 is listed in the Pool');
  fx.must('pick', 'incubate', number, '--pool', fx.poolFile);
  // a second subagent that is no reviewer names the input folder too; its 1000 tokens are not counted
  const others = fx.agentRows('general-purpose', 'agent-other', 'call-2', { inputTokens: 600, outputTokens: 100 }, { inputTokens: 250, outputTokens: 50 });

  const draft = fx.reviewToDraft({ others });
  assert.deepEqual(headed(draft, 'Picked from:'), [`Picked from: triage ${number}`]);
  assert.deepEqual(headed(draft, 'Spend:'), ['Spend: 500 tokens, 3 minutes']);

  const { written } = fx.approve();
  assert.deepEqual(headed(written, 'Spend:'), ['Spend: 500 tokens, 3 minutes']);
});
