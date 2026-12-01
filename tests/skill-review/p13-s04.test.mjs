import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CONVERSATION = 'conv-1';
const SESSION_START = '2026-11-29T09:14:00Z';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const jsonl = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';
const time = (hhmmss) => `2026-11-29T${hhmmss}Z`;

// Claude Code records. `effort` is the record's top-level effort.
const claudeUser = (at, text) => ({ type: 'user', timestamp: time(at), message: { role: 'user', content: text } });
const claudeReply = (at, id, model, effort, text) => ({
  type: 'assistant',
  timestamp: time(at),
  effort,
  message: { id, role: 'assistant', model, content: [{ type: 'text', text }] },
});

// Copilot CLI records; `extra` adds top-level fields such as `agentId`.
const copilotRecord = (n, type, data, at, extra = {}) => ({ type, data, id: `e${n}`, timestamp: time(at), parentId: null, ...extra });

// A Harness fixture: a Home Repo, the Project Repo `Sched`, and an input folder for `conv-1` whose
// report holds no problem, so only the header is under test. Claude Code: `main` records plus `subs`
// `{ file, agentType, records }` subagent files. Copilot CLI: `records` after the user message.
function makeFixture(t, { claude = null, copilot = null, reviewer = false }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p13s04-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilotHome = join(root, 'copilot');
  const claudeHome = join(root, 'claude');
  const poolFile = join(root, 'pool.json');
  const gitConfig = join(root, 'gitconfig');
  const summaryDraft = join(dir, 'summary-draft.md');

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_') && !upper.startsWith('GIT_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilotHome,
    SKILL_REVIEW_CLAUDE_HOME: claudeHome,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.invalid',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.invalid',
  });
  writeFileSync(gitConfig, '[core]\n\tautocrlf = false\n');
  mkdirSync(copilotHome, { recursive: true });
  mkdirSync(claudeHome, { recursive: true });

  put(
    join(home, 'skill-review', 'review-record.json'),
    json({ format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1 }),
  );
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  put(join(project, 'README.md'), 'Sched\n');
  for (const repo of [home, project]) {
    for (const args of [['init', '-b', 'main'], ['add', '-A'], ['commit', '-m', 'init']]) {
      const res = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
      assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    }
  }

  let harness;
  let logFiles;
  if (claude) {
    harness = 'Claude Code';
    const main = join(claudeHome, 'projects', 'folder', `${CONVERSATION}.jsonl`);
    const base = { cwd: project, sessionId: CONVERSATION };
    put(
      main,
      jsonl([
        { ...base, ...claudeUser('09:14:03', '<command-name>/incubate</command-name>\nexplore the idea') },
        ...claude.main.map((r) => ({ ...base, ...r })),
      ]),
    );
    logFiles = [main];
    for (const sub of claude.subs ?? []) {
      const file = join(claudeHome, 'projects', 'folder', CONVERSATION, 'subagents', `${sub.file}.jsonl`);
      put(file, jsonl(sub.records.map((r) => ({ ...base, isSidechain: true, agentId: sub.file, ...r }))));
      if (sub.agentType) put(join(dirname(file), `${sub.file}.meta.json`), json({ agentType: sub.agentType }));
      logFiles.push(file);
    }
    if (reviewer) {
      // The /skill-review run's own reviewer: another session in the same Claude home.
      const folder = join(claudeHome, 'projects', 'folder', 'review-session', 'subagents');
      put(join(folder, 'agent-rev.meta.json'), json({ agentType: 'skill-reviewer', description: 'Deep Review' }));
      put(
        join(folder, 'agent-rev.jsonl'),
        jsonl([
          { ...base, sessionId: 'review-session', isSidechain: true, agentId: 'rev', ...claudeUser('14:00:00', `Review this input folder: ${dir}`) },
          { ...base, sessionId: 'review-session', isSidechain: true, agentId: 'rev', ...claudeReply('14:01:00', 'msg_rev', 'claude-opus-5-5', 'max', 'report written') },
        ]),
      );
    }
  } else {
    harness = 'Copilot CLI';
    const log = join(copilotHome, 'session-state', CONVERSATION, 'events.jsonl');
    const rows = [
      copilotRecord(1, 'session.start', { sessionId: CONVERSATION, context: { cwd: project } }, '09:14:00'),
      copilotRecord(2, 'user.message', { content: 'explore the idea' }, '09:14:03'),
      copilotRecord(3, 'skill.invoked', { name: 'incubate', content: '# incubate' }, '09:14:05'),
      ...copilot.records.map((r, i) => copilotRecord(i + 4, r.type, r.data, r.at, r.extra ?? {})),
    ];
    put(log, jsonl(rows));
    logFiles = [log];
  }

  put(
    join(dir, 'meta.json'),
    json({
      skill: 'incubate',
      harness,
      conversation: CONVERSATION,
      projectRoot: project,
      start: SESSION_START,
      skillVersion: 'c1c1c1c',
      logFiles,
      handoffs: [],
    }),
  );
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  put(join(dir, 'report.json'), json({ wentWrong: [], wentWell: [], notChecked: [], verdict: 'No problem was found.' }));
  put(
    poolFile,
    json({
      skill: 'incubate',
      entries: { 2: { harness, id: CONVERSATION } },
      pool: [{ harness, id: CONVERSATION, text: `${harness} ${CONVERSATION}` }],
      notices: [],
      picked: { harness, id: CONVERSATION, from: 'triage 2' },
    }),
  );

  const must = (...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: project, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `${args[0]} failed: ${res.stdout} ${res.stderr}`);
    return res;
  };
  must('lock', dir);
  must('recheck', dir);
  put(join(dir, 'matches.json'), json({ causes: {}, gaps: {} }));

  return {
    // Runs observation-review and returns the lines of summary-draft.md.
    review() {
      must('observation-review', dir, '--pool', poolFile);
      return readFileSync(summaryDraft, 'utf8').split('\n');
    },
    // Runs approve and returns the lines of the one written Executive Summary.
    approve() {
      must('approve', dir);
      const folder = join(home, 'skill-review', 'summaries');
      const files = readdirSync(folder);
      assert.equal(files.length, 1, `summaries: ${files.join(', ')}`);
      return readFileSync(join(folder, files[0]), 'utf8').split('\n');
    },
  };
}

// The main session of the R103-01 Conversation: sonnet-5.5/medium, then opus-5.5/high.
const MAIN_REPLIES = [
  claudeReply('09:15:10', 'msg_m1', 'claude-sonnet-5-5', 'medium', 'I will start now'),
  claudeReply('09:16:30', 'msg_m2', 'claude-opus-5-5', 'high', 'I will continue now'),
];

test('[R103-01] line 4 of the draft lists main and each subagent with its Model Settings', (t) => {
  const f = makeFixture(t, {
    claude: {
      main: MAIN_REPLIES,
      subs: [
        { file: 'agent-b', agentType: 'test-author', records: [claudeReply('09:15:40', 'msg_t1', 'claude-sonnet-5-5', 'high', 'tests written')] },
        { file: 'agent-a', agentType: 'junior-engineer', records: [claudeReply('09:15:20', 'msg_j1', 'claude-haiku-5-5', 'low', 'code written')] },
      ],
    },
  });

  const lines = f.review();

  assert.equal(
    lines[3],
    'Models: main: sonnet-5.5/medium, opus-5.5/high; junior-engineer: haiku-5.5/low; test-author: sonnet-5.5/high',
  );
  assert.ok(lines[2].startsWith('Conversation: '), `line 3 is: ${lines[2]}`);
});

test('[R103-02] three runs of one subagent name show once with (3 runs)', (t) => {
  const run = (file, at, id) => ({ file, agentType: 'junior-engineer', records: [claudeReply(at, id, 'claude-haiku-5-5', 'low', 'code written')] });
  const f = makeFixture(t, {
    claude: {
      main: MAIN_REPLIES,
      subs: [run('agent-1', '09:15:20', 'msg_j1'), run('agent-2', '09:15:30', 'msg_j2'), run('agent-3', '09:15:40', 'msg_j3')],
    },
  });

  const lines = f.review();

  assert.equal(lines[3], 'Models: main: sonnet-5.5/medium, opus-5.5/high; junior-engineer (3 runs): haiku-5.5/low');
  assert.equal(lines.join('\n').split('junior-engineer (3 runs): haiku-5.5/low').length - 1, 1);
});

test('[R103-03] a Copilot CLI main session shows its model and reasoning effort', (t) => {
  const f = makeFixture(t, {
    copilot: {
      records: [
        { type: 'session.model_change', data: { newModel: 'claude-opus-5.5', reasoningEffort: 'xhigh' }, at: '09:14:06' },
        { type: 'assistant.message', data: { content: 'I will start now', model: 'claude-opus-5.5' }, at: '09:15:10' },
      ],
    },
  });

  const lines = f.review();

  assert.equal(lines[3], 'Models: main: opus-5.5/xhigh');
});

test('[R103-04] a Copilot CLI subagent shows its name and configured effort after main', (t) => {
  const f = makeFixture(t, {
    copilot: {
      records: [
        { type: 'session.model_change', data: { newModel: 'claude-opus-5.5', reasoningEffort: 'high' }, at: '09:14:06' },
        { type: 'assistant.message', data: { content: 'I will start now', model: 'claude-opus-5.5' }, at: '09:15:10' },
        { type: 'subagent.started', data: { agentName: 'junior-engineer' }, at: '09:15:20', extra: { agentId: 'sub-1' } },
        { type: 'subagent.configured', data: { model: 'claude-haiku-5.5', reasoningEffort: 'low' }, at: '09:15:21', extra: { agentId: 'sub-1' } },
        { type: 'assistant.message', data: { content: 'code written', model: 'claude-haiku-5.5' }, at: '09:15:30', extra: { agentId: 'sub-1' } },
        { type: 'assistant.message', data: { content: 'I will continue now', model: 'claude-opus-5.5' }, at: '09:16:30' },
      ],
    },
  });

  const lines = f.review();

  assert.equal(lines[3], 'Models: main: opus-5.5/high; junior-engineer: haiku-5.5/low');
});

test('[R103-05] a Claude Code subagent file with no .meta.json shows as subagent', (t) => {
  const f = makeFixture(t, {
    claude: {
      main: MAIN_REPLIES,
      subs: [{ file: 'agent-x', agentType: null, records: [claudeReply('09:15:20', 'msg_x1', 'claude-haiku-5-5', 'low', 'code written')] }],
    },
  });

  const lines = f.review();

  assert.equal(lines[3], 'Models: main: sonnet-5.5/medium, opus-5.5/high; subagent: haiku-5.5/low');
});

test('[R103-06] the skill-reviewer subagent of this review run is not listed (boundary)', (t) => {
  const f = makeFixture(t, {
    claude: {
      main: MAIN_REPLIES,
      subs: [{ file: 'agent-a', agentType: 'junior-engineer', records: [claudeReply('09:15:20', 'msg_j1', 'claude-haiku-5-5', 'low', 'code written')] }],
    },
    reviewer: true,
  });

  const lines = f.review();

  assert.equal(lines[3], 'Models: main: sonnet-5.5/medium, opus-5.5/high; junior-engineer: haiku-5.5/low');
  assert.ok(!lines.slice(0, 8).join('\n').includes('skill-reviewer'), lines.slice(0, 8).join('\n'));
});

test('[R103-07] approve writes the same Models line into the Executive Summary', (t) => {
  const f = makeFixture(t, {
    claude: {
      main: MAIN_REPLIES,
      subs: [
        { file: 'agent-b', agentType: 'test-author', records: [claudeReply('09:15:40', 'msg_t1', 'claude-sonnet-5-5', 'high', 'tests written')] },
        { file: 'agent-a', agentType: 'junior-engineer', records: [claudeReply('09:15:20', 'msg_j1', 'claude-haiku-5-5', 'low', 'code written')] },
      ],
    },
  });
  const line = 'Models: main: sonnet-5.5/medium, opus-5.5/high; junior-engineer: haiku-5.5/low; test-author: sonnet-5.5/high';
  assert.equal(f.review()[3], line);

  const written = f.approve();

  assert.equal(written[3], line);
  assert.equal(written.filter((l) => l.startsWith('Models: ')).length, 1);
});
