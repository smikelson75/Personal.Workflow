import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const DRAFT_NOW = '2026-11-30T14:05:00Z';
const APPROVE_NOW = '2026-11-30T14:20:00Z';
const POOL_NOW = '2026-11-30T14:30:00Z';
const ID = 'conv-1';
const OTHER_ID = 'conv-2';
const KEY = `Copilot CLI:${ID}`;
const BLIND_TEXT = 'I will rewrite the file now';
const SUMMARY_NAME = '2026-11-30-1405-Sched-incubate.md';
const SECOND_NAME = '2026-11-30-1405-Sched-incubate-2.md';
const SUMMARY_PATH = `skill-review/summaries/${SUMMARY_NAME}`;
const HEADER = '# Skill Review - incubate - Sched - 2026-11-30 14:05';
const COMMIT_PATHS = ['skill-review/ledger.md', 'skill-review/review-record.json', 'skill-review/seen-record-types.json'];

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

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

function conversationLog(project, id, hour) {
  const at = (clock) => `2026-11-29T${hour}:${clock}Z`;
  return jsonl([
    { type: 'session.start', data: { sessionId: id, context: { cwd: project } }, id: 'e1', timestamp: at('14:00'), parentId: null },
    { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: at('14:03'), parentId: null },
    { type: 'skill.invoked', data: { name: 'incubate' }, id: 'e3', timestamp: at('14:05'), parentId: null },
    { type: 'assistant.message', data: { content: BLIND_TEXT }, id: 'e4', timestamp: at('15:10'), parentId: null },
  ]);
}

// Fixture <A>: temp Home Repo and Project Repo, an input folder made by the real `lock` and `recheck`
// commands, and a successful `observation-review` with a pool file picked `tokens 5`.
function fixture(t, { record = emptyRecord(), withPool = true } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s11-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(claude, { recursive: true });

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
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  });

  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  for (const repo of [home, proj]) {
    mkdirSync(repo, { recursive: true });
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
  }
  const recordFile = join(home, 'skill-review', 'review-record.json');
  putJson(recordFile, record);
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  git(home, 'add', '-A');
  git(home, 'commit', '-m', 'init home');
  put(join(proj, 'README.md'), '# Sched\n');
  git(proj, 'add', '-A');
  git(proj, 'commit', '-m', 'init project');
  put(join(proj, 'scratch.txt'), 'Local scratch file.\n');

  const log = join(copilot, 'session-state', ID, 'events.jsonl');
  put(log, conversationLog(proj, ID, '09'));
  put(join(copilot, 'session-state', OTHER_ID, 'events.jsonl'), conversationLog(proj, OTHER_ID, '08'));

  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: ID,
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    createdAt: '2026-11-29T10:00:00.000Z',
    logFiles: [log],
    handoffs: [],
  });
  putJson(join(dir, 'report.json'), {
    wentWrong: [
      {
        behavior: 'The skill rewrote the file.',
        outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
        quotes: [{ time: '09:15:10', text: BLIND_TEXT }],
        rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
        extraSpend: null,
        causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
        area: [],
        change: 'Ask before rewriting.',
        kind: 'token cost',
      },
    ],
    wentWell: [],
    notChecked: [],
    verdict: 'One problem found.',
  });

  const exec = (args, { now = APPROVE_NOW, unset = [] } = {}) => {
    const runEnv = { ...env, SKILL_REVIEW_NOW: now };
    for (const name of unset) delete runEnv[name];
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: proj, env: runEnv, encoding: 'utf8' });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };
  const setup = (args, options) => {
    const res = exec(args, options);
    assert.equal(res.status, 0, `fixture command ${args[0]} failed: ${res.text}`);
  };

  setup(['lock', dir], { now: '2026-11-30T14:00:00Z' });
  setup(['recheck', dir], { now: '2026-11-30T14:00:00Z' });
  assert.deepEqual(readJson(join(dir, 'recheck-questions.json')).asked, [], 'fixture: no Cause is asked');
  putJson(join(dir, 'matches.json'), {
    causes: {
      'W1.1': { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' },
    },
    gaps: {},
  });

  const poolFile = join(root, 'pool.json');
  const member = (id) => ({ harness: 'Copilot CLI', id });
  putJson(poolFile, {
    skill: 'incubate',
    entries: { 1: member(OTHER_ID), 2: member(ID), 4: member(OTHER_ID), 5: member(ID) },
    pool: [
      { ...member(ID), text: 'first entry' },
      { ...member(OTHER_ID), text: 'second entry' },
    ],
    notices: ['notice: no-conversation-log: Claude Code'],
    picked: { ...member(ID), from: 'tokens 5' },
  });
  setup(['observation-review', dir, ...(withPool ? ['--pool', poolFile] : [])], { now: DRAFT_NOW });

  const summaries = join(home, 'skill-review', 'summaries');
  return {
    root,
    home,
    proj,
    dir,
    copilot,
    recordFile,
    summaries,
    ledgerFile: join(home, 'skill-review', 'ledger.md'),
    git,
    exec,
    head: () => git(home, 'rev-parse', 'HEAD').trim(),
    porcelain: (repo) => git(repo, 'status', '--porcelain', '--untracked-files=all'),
    committed: () => git(home, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD').split(/\r?\n/).filter(Boolean).sort(),
  };
}

function approve(f, options) {
  return f.exec(['approve', f.dir], options);
}

function approved(f) {
  const res = approve(f);
  assert.equal(res.status, 0, `approve must succeed: ${res.text}`);
  return res;
}

// The printed path may be absolute or relative to the Home Repo; it must name `file`.
function assertSummaryLine(f, res, file) {
  const prefix = 'skill-review: Executive Summary: ';
  const line = res.lines.find((l) => l.startsWith(prefix));
  assert.ok(line, `missing "${prefix}<path>" in:\n${res.text}`);
  assert.equal(resolve(f.home, line.slice(prefix.length)), resolve(file));
}

// Runs `approve`, requires exactly the failure `line`, and requires that nothing at all changed.
function rejects(f, line, options) {
  const before = {
    home: snapshot(f.home),
    head: f.head(),
    status: f.porcelain(f.home),
    input: snapshot(f.dir),
    project: f.porcelain(f.proj),
  };
  const res = approve(f, options);

  assert.deepEqual(res.lines, [line], res.text);
  assert.equal(res.status, 1);
  assert.deepEqual(snapshot(f.home), before.home);
  assert.equal(f.head(), before.head);
  assert.equal(f.porcelain(f.home), before.status);
  assert.deepEqual(snapshot(f.dir), before.input);
  assert.equal(f.porcelain(f.proj), before.project);
}

test('[R52-41] approve writes one Executive Summary, marks the Conversation deep with its path, and commits', (t) => {
  const f = fixture(t);
  const before = f.head();

  const res = approved(f);

  assert.deepEqual(readdirSync(f.summaries), [SUMMARY_NAME]);
  assert.equal(readJson(f.recordFile).deep.incubate[KEY].path, SUMMARY_PATH);
  assertSummaryLine(f, res, join(f.summaries, SUMMARY_NAME));
  assert.notEqual(f.head(), before);
  const sha7 = f.git(f.home, 'rev-parse', '--short=7', 'HEAD').trim();
  assert.ok(res.lines.includes(`skill-review: committed ${sha7}`), `missing committed ${sha7} in:\n${res.text}`);
});

test('[R77-20] approve counts a reviewer log added after the draft and drops the reviewer-log-missing notice', (t) => {
  const f = fixture(t);
  const draftFile = join(f.dir, 'summary-draft.md');
  const draft = existsSync(draftFile) ? readFileSync(draftFile, 'utf8') : null;
  const at = (clock) => `2026-11-30T14:${clock}Z`;
  put(
    join(f.copilot, 'session-state', 'review-run', 'events.jsonl'),
    jsonl([
      { type: 'session.start', data: { sessionId: 'review-run', context: { cwd: f.proj } }, id: 'r1', timestamp: at('05:00'), parentId: null },
      {
        type: 'tool.execution_start',
        data: {
          toolCallId: 'call-1',
          toolName: 'task',
          arguments: { agent_type: 'skill-reviewer', prompt: `Review the input folder ${f.dir}` },
        },
        id: 'r2',
        timestamp: at('05:30'),
        parentId: null,
      },
      { type: 'subagent.started', data: { toolCallId: 'call-1' }, agentId: 'rev-1', id: 'r3', timestamp: at('06:00'), parentId: null },
      {
        type: 'session.usage_record',
        data: { usage: { inputTokens: 1000, outputTokens: 200 } },
        agentId: 'rev-1',
        id: 'r4',
        timestamp: at('07:30'),
        parentId: null,
      },
      {
        type: 'session.usage_record',
        data: { usage: { inputTokens: 300, outputTokens: 40 } },
        agentId: 'rev-1',
        id: 'r5',
        timestamp: at('09:00'),
        parentId: null,
      },
    ]),
  );

  approved(f);

  assert.notEqual(draft, null, 'observation-review wrote summary-draft.md');
  const draftLines = draft.split('\n');
  assert.ok(draftLines.includes('Spend: unknown'), `the draft Spend is unknown:\n${draft}`);
  assert.ok(draft.includes('notice: reviewer-log-missing'), `the draft holds the notice:\n${draft}`);
  const expected = draftLines
    .filter((l) => !l.includes('notice: reviewer-log-missing'))
    .map((l) => (l === 'Spend: unknown' ? 'Spend: 1540 tokens, 3 minutes' : l))
    .join('\n');
  assert.equal(readFileSync(join(f.summaries, SUMMARY_NAME), 'utf8'), expected);
});

test('[R61-07] approve writes the draft record with the deep path, and the view shows C01', (t) => {
  const f = fixture(t);
  const draft = readJson(join(f.dir, 'review-draft.json')).record;

  approved(f);

  const text = readFileSync(f.recordFile, 'utf8');
  const written = JSON.parse(text);
  assert.equal(written.format, 2);
  const expected = structuredClone(draft);
  expected.deep.incubate[KEY].path = SUMMARY_PATH;
  assert.deepEqual(written, expected);
  assert.equal(text, `${JSON.stringify(written, null, 2)}\n`);
  assert.ok(existsSync(f.ledgerFile), 'ledger.md written');
  const view = readFileSync(f.ledgerFile, 'utf8').split(/\r?\n/);
  assert.equal(view[0], '# Review Record');
  assert.ok(view.includes('### C01 incubate Step 3'), `ledger.md shows C01:\n${view.join('\n')}`);
});

test('[R61-08] approve writes a format 1 record as format 2 and keeps legacy', (t) => {
  const oldObservation = {
    id: 'O01',
    part: 'incubate',
    state: 'watching',
    side: null,
    kind: 'token cost',
    cases: 1,
    chances: 0,
    description: 'An earlier run found a long reply.',
  };
  const oldConversations = { 'Copilot CLI:old-1': { incubate: 12 } };
  const f = fixture(t, {
    record: {
      format: 1,
      conversations: oldConversations,
      handoffs: [],
      observations: [oldObservation],
      installs: [],
      nextObservation: 2,
    },
  });

  approved(f);

  const written = readJson(f.recordFile);
  assert.equal(written.format, 2);
  assert.deepEqual(written.legacy, { observations: [oldObservation], conversations: oldConversations });
  assert.equal(written.deep.incubate[KEY].path, SUMMARY_PATH);
});

test('[R63-06] the commit holds only the three record paths and leaves other files and the Project Repo alone', (t) => {
  const f = fixture(t);
  const notes = join(f.home, 'notes.txt');
  put(notes, 'Keep this note.\n');
  const before = f.head();
  const projectHead = f.git(f.proj, 'rev-parse', 'HEAD');
  const projectStatus = f.porcelain(f.proj);

  approved(f);

  assert.equal(f.git(f.home, 'rev-parse', 'HEAD~1').trim(), before, 'exactly one new commit');
  assert.equal(f.git(f.home, 'log', '-1', '--format=%s').trim(), 'docs(skill-review): review incubate in Sched');
  assert.deepEqual(f.committed(), [...COMMIT_PATHS, SUMMARY_PATH].sort());
  assert.equal(f.porcelain(f.home), '?? notes.txt\n');
  assert.equal(readFileSync(notes, 'utf8'), 'Keep this note.\n');
  assert.equal(f.porcelain(f.proj), projectStatus);
  assert.equal(f.git(f.proj, 'rev-parse', 'HEAD'), projectHead);
});

test('[R60-45] an earlier summary of the same name stays and the new one ends -2.md', (t) => {
  const f = fixture(t);
  const earlier = join(f.summaries, SUMMARY_NAME);
  put(earlier, 'Earlier summary.\n');
  f.git(f.home, 'add', '-A');
  f.git(f.home, 'commit', '-m', 'earlier summary');

  const res = approved(f);

  assert.deepEqual(readdirSync(f.summaries).sort(), [SECOND_NAME, SUMMARY_NAME]);
  assert.equal(readFileSync(earlier, 'utf8'), 'Earlier summary.\n');
  assert.equal(readFileSync(join(f.summaries, SECOND_NAME), 'utf8').split(/\r?\n/)[0], HEADER);
  assert.equal(readJson(f.recordFile).deep.incubate[KEY].path, `skill-review/summaries/${SECOND_NAME}`);
  assertSummaryLine(f, res, join(f.summaries, SECOND_NAME));
  assert.deepEqual(f.committed(), [...COMMIT_PATHS, `skill-review/summaries/${SECOND_NAME}`].sort());
});

test('[R54-16] after an approved run the reviewed Conversation is in no Pool list', (t) => {
  const f = fixture(t);
  const poolIds = (name) => {
    const file = join(f.root, name);
    const res = f.exec(['pool', 'incubate', '--out', file], { now: POOL_NOW });
    assert.equal(res.status, 0, `pool incubate failed: ${res.text}`);
    const pool = readJson(file);
    return {
      res,
      members: pool.pool.map((m) => m.id).sort(),
      listed: Object.values(pool.entries).map((e) => e.id),
    };
  };
  assert.deepEqual(poolIds('pool-before.json').members, [ID, OTHER_ID], 'fixture: both Conversations start in the Pool');

  approved(f);
  const after = poolIds('pool-after.json');

  assert.deepEqual(after.members, [OTHER_ID]);
  assert.ok(!after.listed.includes(ID), `listed: ${after.listed.join(', ')}`);
  assert.ok(!after.res.lines.some((l) => l.includes(ID)), `conv-1 is printed:\n${after.res.text}`);
});

test('[R52-42] a failing pre-commit hook prints commit-failed and the record paths, and keeps the files', (t) => {
  const f = fixture(t);
  const hook = join(f.home, '.git', 'hooks', 'pre-commit');
  put(hook, '#!/bin/sh\necho "pre-commit refused the records" >&2\nexit 1\n');
  chmodSync(hook, 0o755);
  const before = f.head();

  const res = approve(f);

  assert.equal(res.lines[0], 'skill-review failed: commit-failed: pre-commit refused the records', res.text);
  assert.equal(res.status, 1);
  assert.equal(res.lines.length, 5, res.text);
  const summary = join(f.summaries, SUMMARY_NAME);
  const records = [f.recordFile, f.ledgerFile, summary, join(f.home, 'skill-review', 'seen-record-types.json')].map((file) => resolve(file)).sort();
  const named = res.lines.slice(1).map((line) => {
    assert.ok(line.startsWith('record: '), `expected a record line, got "${line}"`);
    return resolve(f.home, line.slice('record: '.length));
  });
  assert.deepEqual(named.sort(), records);
  assert.equal(f.head(), before, 'no new commit');
  for (const file of records) assert.ok(existsSync(file), `${file} stays on disk`);
  assert.equal(readJson(f.recordFile).deep.incubate[KEY].path, SUMMARY_PATH);
  assert.equal(readFileSync(summary, 'utf8').split(/\r?\n/)[0], HEADER);
  assert.equal(readFileSync(f.ledgerFile, 'utf8').split(/\r?\n/)[0], '# Review Record');
});

test('[R77-21] approve refuses when the Review Record changed after the draft', (t) => {
  const f = fixture(t);
  const record = readJson(f.recordFile);
  record.installs.push({ version: '1a2b3c4', source: 'fedcba9', at: '2026-11-30T14:10:00Z', contains: [] });
  putJson(f.recordFile, record);

  rejects(f, 'skill-review: review-invalid: review-draft.json: the Review Record changed; rerun observation-review');
});

test('[R77-22] approve refuses when changes.json was added after the draft', (t) => {
  const f = fixture(t);
  putJson(join(f.dir, 'changes.json'), { observations: { W1: { reject: true } } });

  rejects(f, 'skill-review: review-invalid: review-draft.json: changes.json changed; rerun observation-review');
});

test('[R77-23] approve refuses a draft made without a pick', (t) => {
  const f = fixture(t, { withPool: false });

  rejects(f, 'skill-review: review-invalid: pool: no pick recorded; rerun observation-review with --pool');
});

test('[R77-24] a second approve reports the deep mark and makes no commit', (t) => {
  const f = fixture(t);
  approved(f);

  rejects(f, 'skill-review: review-invalid: meta.json: already marked deep');
});

test('[R67-13] approve without WORKFLOW_HOME reports home-layout-required and writes nothing', (t) => {
  const f = fixture(t);

  rejects(f, 'skill-review failed: home-layout-required: start the Harness with the Launch Script', {
    unset: ['WORKFLOW_HOME'],
  });
});
