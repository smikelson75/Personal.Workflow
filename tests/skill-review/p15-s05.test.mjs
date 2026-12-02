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
const REREAD_LINE = 'Handoff re-read: .workflow/sessions/context-1.md was read 4 times in use';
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
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p15s05-')));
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

  put(join(dir, 'handoff-rereads.md'), `${REREAD_LINE}
`);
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


test('[R112-19] an approved run holds neither artifact-reread nor a Handoff re-read line', (t) => {
  const f = fixture(t);
  assert.ok(readFileSync(join(f.dir, 'handoff-rereads.md'), 'utf8').includes('Handoff re-read:'), 'fixture: the hint file is in the input folder');

  const res = f.exec(['approve', f.dir]);
  assert.equal(res.status, 0, `approve must succeed: ${res.text}`);

  const files = {
    'Executive Summary': join(f.summaries, SUMMARY_NAME),
    'review-record.json': f.recordFile,
    'Review Record view': f.ledgerFile,
  };
  for (const [name, file] of Object.entries(files)) {
    assert.ok(existsSync(file), `${name} exists`);
    const text = readFileSync(file, 'utf8');
    assert.ok(!text.includes('artifact-reread'), `${name} holds artifact-reread`);
    assert.ok(!text.includes('Handoff re-read:'), `${name} holds a Handoff re-read line`);
  }
});

const CLAUDE_ID = 'b5503bfa-1111-4222-8333-444455556666';
const CORRECTED = 'The Developer corrected the assistant during this work.';

test('[R105-17] a /effort command with args stop, its reply, and continue please set no correction signal', (t) => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p15s05-pool-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const claude = join(root, 'claude');
  const copilot = join(root, 'copilot');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), emptyRecord());
  put(join(proj, 'README.md'), 'proj\n');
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
    SKILL_REVIEW_NOW: '2026-11-29T12:00:00Z',
  });
  for (const repo of [home, proj]) {
    for (const args of [['init', '-b', 'main'], ['config', 'core.autocrlf', 'false'], ['add', '-A'], ['commit', '-m', 'init']]) {
      const g = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
      assert.equal(g.status, 0, g.stderr);
    }
  }

  const start = Date.parse('2026-11-26T14:05:00Z');
  const at = (m) => new Date(start + m * 60000).toISOString();
  const rec = (m, extra) => ({ cwd: proj, sessionId: CLAUDE_ID, timestamp: at(m), ...extra });
  const user = (m, content) => rec(m, { type: 'user', message: { role: 'user', content } });
  put(
    join(claude, 'projects', 'p', `${CLAUDE_ID}.jsonl`),
    jsonl([
      user(0, '<command-message>incubate</command-message>\n<command-name>/incubate</command-name>\n<command-args>explore an idea</command-args>'),
      rec(1, {
        type: 'assistant',
        message: { id: 'msg_1', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 } },
      }),
      user(2, '<command-name>/effort</command-name>\n<command-message>effort</command-message>\n<command-args>stop</command-args>'),
      user(2, '<local-command-stdout>Set effort level to stop</local-command-stdout>'),
      user(3, 'continue please'),
      rec(4, {
        type: 'assistant',
        message: { id: 'msg_2', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: 'done' }], usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 } },
      }),
    ]),
  );

  const res = spawnSync(process.execPath, [CLI, 'pool', 'incubate', '--out', join(root, 'out', 'pool.json')], { cwd: proj, env, encoding: 'utf8' });
  const out = `exit ${res.status}\n${res.stdout ?? ''}${res.stderr ?? ''}`;
  assert.equal(res.status, 0, out);
  const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
  const entry = lines.findIndex((l) => l.startsWith('1. ') && l.includes(CLAUDE_ID.slice(0, 8)));
  assert.ok(entry >= 0, `no entry for the Conversation: ${out}`);
  assert.ok(!out.includes(CORRECTED), `the entry shows a correction signal: ${out}`);
});
