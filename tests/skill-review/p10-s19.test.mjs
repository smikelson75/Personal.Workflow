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
const COMMIT_PATHS = ['skill-review/ledger.md', 'skill-review/review-record.json'];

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
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s19-')));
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

const CHANGED_SINCE_LOCK = 'skill-review: review-invalid: locked-report.md: changed since lock';
const DRAFT_CHANGED = 'skill-review: review-invalid: review-draft.json: the draft record changed; rerun observation-review';
const DRAFT_FILES = ['summary-draft.md', 'review-draft.json', 'ledger-draft.md'];

// Runs observation-review again and requires the changed-since-lock line, no draft file, and an unchanged Home Repo.
function refusesLocked(f) {
  const home = snapshot(f.home);
  const res = f.exec(['observation-review', f.dir]);

  assert.deepEqual(res.lines, [CHANGED_SINCE_LOCK], res.text);
  assert.equal(res.status, 1);
  for (const name of DRAFT_FILES) assert.equal(existsSync(join(f.dir, name)), false, `${name} must not exist`);
  assert.deepEqual(snapshot(f.home), home);
}

test('[R76-28] observation-review refuses a locked-report.md edited after lock', (t) => {
  const f = fixture(t);
  const file = join(f.dir, 'locked-report.md');
  const text = readFileSync(file, 'utf8');
  assert.ok(text.includes('The skill rewrote the file.'), 'fixture: the behavior is in the locked report');
  put(file, text.replace('The skill rewrote the file.', 'The skill deleted the file.'));

  refusesLocked(f);
});

test('[R76-29] observation-review refuses a behavior edited in locked-report.json after lock', (t) => {
  const f = fixture(t);
  const file = join(f.dir, 'locked-report.json');
  const locked = readJson(file);
  locked.observations[0].behavior = 'The skill deleted the file.';
  putJson(file, locked);

  refusesLocked(f);
});

test('[R77-28] approve refuses a draft record edited after the draft', (t) => {
  const f = fixture(t);
  const file = join(f.dir, 'review-draft.json');
  const draft = readJson(file);
  draft.record.causes[0].description = 'The step says something else now.';
  putJson(file, draft);

  rejects(f, DRAFT_CHANGED);
});

test('[R77-29] approve refuses a draft whose deep key was edited', (t) => {
  const f = fixture(t);
  const file = join(f.dir, 'review-draft.json');
  const draft = readJson(file);
  draft.deep.key = 'Copilot CLI:conv-2';
  putJson(file, draft);

  rejects(f, DRAFT_CHANGED);
});
