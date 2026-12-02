import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const DAY = '2026-11-29';
const START = `${DAY}T09:00:00Z`;
const CONVERSATION = 'conv-1';
const SKILL = 'incubate';
const BEHAVIOR = 'The skill replaced the page structure.';

const REPLY_0931 = 'Main reply at nine thirty one about the layout';
const REPLY_0920 = 'Main reply at nine twenty about the layout';
const REPLY_1045 = 'Main reply at ten forty five about the layout';
const REPLY_1015 = 'Main reply at ten fifteen about the layout';
const REPLY_1100 = 'Main reply at eleven about the layout';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const jsonl = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';
const at = (time) => `${DAY}T${time}Z`;

// ---- Copilot CLI records: main runs on opus-5.5/high ----
let seq = 0;
const rec = (type, data, time) => ({ type, data, id: `e${++seq}`, parentId: null, timestamp: at(time) });
const copilotStart = () => rec('session.start', { sessionId: CONVERSATION, reasoningEffort: 'high' }, '09:00:00');
const copilotReply = (time, text) => rec('assistant.message', { content: text, model: 'claude-opus-5.5' }, time);
const modeChanged = (time, previousMode, newMode) => rec('session.mode_changed', { previousMode, newMode }, time);

// ---- Claude Code records: main runs on opus-5-5 high ----
const claudeRecords = () => [
  { type: 'user', message: { role: 'user', content: 'please keep the old layout' }, timestamp: at('09:00:03') },
  {
    type: 'assistant',
    effort: 'high',
    message: { id: 'm1', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: REPLY_0931 }] },
    timestamp: at('09:31:10'),
  },
];

const wrongEntry = (quotes) => ({
  behavior: BEHAVIOR,
  outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The structure was lost.' }],
  quotes,
  rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
  extraSpend: null,
  kind: 'token cost',
  causes: [{ part: SKILL, step: 'Step 3', sentence: 'The step does not tell the skill to keep the structure.' }],
  area: [],
  change: 'Ask before rewriting.',
});

const NEW = { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason: 'No check can read intent.' };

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

// A Home Repo and Project Repo (git), a Conversation Log, and an input folder locked by the real `lock` and
// `recheck`, with one What went wrong entry W1.
function fixture(t, { harness, records, quotes }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p14s10-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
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
    SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
  });
  const git = (cwd, ...args) => {
    const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };
  for (const repo of [home, project]) {
    mkdirSync(repo, { recursive: true });
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
  }
  put(join(home, 'skill-review', 'review-record.json'), json(emptyRecord()));
  put(join(home, '.claude', 'skills', SKILL, 'SKILL.md'), '# incubate\n');
  git(home, 'add', '-A');
  git(home, 'commit', '-m', 'init home');
  put(join(project, 'README.md'), '# Sched\n');
  git(project, 'add', '-A');
  git(project, 'commit', '-m', 'init project');

  const logFile = join(root, 'log', harness === 'Claude Code' ? `${CONVERSATION}.jsonl` : 'events.jsonl');
  put(logFile, jsonl(records));
  put(
    join(dir, 'meta.json'),
    json({
      skill: SKILL,
      harness,
      conversation: CONVERSATION,
      projectRoot: project,
      start: START,
      skillVersion: 'c1c1c1c',
      logFiles: [logFile],
      handoffs: [],
    }),
  );
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  put(join(dir, 'report.json'), json({ wentWrong: [wrongEntry(quotes)], wentWell: [], notChecked: [], verdict: 'One problem found.' }));
  put(join(dir, 'matches.json'), json({ causes: { 'W1.1': NEW }, gaps: {} }));
  const poolFile = join(root, 'pool.json');
  put(
    poolFile,
    json({
      skill: SKILL,
      entries: { 1: { harness, id: CONVERSATION } },
      pool: [{ harness, id: CONVERSATION, text: `${DAY} 09:00 ${harness} ${CONVERSATION}` }],
      notices: [],
      picked: { harness, id: CONVERSATION, from: 'tokens 5' },
    }),
  );

  const run = (...args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: project, env, encoding: 'utf8' });
    assert.equal(res.status, 0, `${args[0]} failed: ${res.stdout ?? ''}${res.stderr ?? ''}`);
  };
  run('lock', dir);
  run('recheck', dir);

  const review = () => {
    run('observation-review', dir, '--pool', poolFile);
    const file = join(dir, 'summary-draft.md');
    assert.ok(existsSync(file), 'no summary-draft.md');
    return readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  };
  const recordFile = join(home, 'skill-review', 'review-record.json');
  return {
    review,
    approve() {
      const summary = review();
      run('approve', dir);
      return { summary, record: JSON.parse(readFileSync(recordFile, 'utf8')), ledger: join(home, 'skill-review', 'ledger.md') };
    },
  };
}

// The `Ran on:` lines of the What went wrong entry W1.
function w1RanOn(summary) {
  const lines = summary.split('\n');
  const from = lines.findIndex((l) => l.startsWith('W1 - '));
  assert.ok(from >= 0, `no entry W1 in: ${summary}`);
  const out = [];
  for (let i = from; i < lines.length && lines[i] !== ''; i++) if (lines[i].includes('Ran on:')) out.push(lines[i]);
  return out;
}

const q = (time, text) => ({ time, text });

test('[R113-02] a main reply after interactive -> autopilot shows (autopilot) and the approved ranOn holds it', (t) => {
  const f = fixture(t, {
    harness: 'Copilot CLI',
    records: [
      copilotStart(),
      copilotReply('09:20:00', REPLY_0920),
      modeChanged('09:30:00', 'interactive', 'autopilot'),
      copilotReply('09:31:10', REPLY_0931),
    ],
    quotes: [q('09:31:10', REPLY_0931)],
  });

  const { summary, record } = f.approve();

  assert.deepEqual(w1RanOn(summary), ['- Ran on: main opus-5.5/high (autopilot)']);
  const o = record.observations.find((x) => x.description === BEHAVIOR);
  assert.ok(o, JSON.stringify(record.observations));
  assert.deepEqual(o.ranOn, ['main opus-5.5/high (autopilot)']);
});

test('[R113-03] a Copilot CLI Conversation with no mode change shows (interactive)', (t) => {
  const f = fixture(t, {
    harness: 'Copilot CLI',
    records: [copilotStart(), copilotReply('09:31:10', REPLY_0931)],
    quotes: [q('09:31:10', REPLY_0931)],
  });

  assert.deepEqual(w1RanOn(f.review()), ['- Ran on: main opus-5.5/high (interactive)']);
});

test('[R113-04] only autopilot -> interactive at 11:00:00 gives a quote at 10:45:00 the mode (autopilot)', (t) => {
  const f = fixture(t, {
    harness: 'Copilot CLI',
    records: [
      copilotStart(),
      copilotReply('10:45:00', REPLY_1045),
      modeChanged('11:00:00', 'autopilot', 'interactive'),
      copilotReply('11:05:00', REPLY_1100),
    ],
    quotes: [q('10:45:00', REPLY_1045)],
  });

  assert.deepEqual(w1RanOn(f.review()), ['- Ran on: main opus-5.5/high (autopilot)']);
});

test('[R113-05] a Claude Code Conversation shows no mode on its Ran on line', (t) => {
  const f = fixture(t, {
    harness: 'Claude Code',
    records: claudeRecords(),
    quotes: [q('09:31:10', REPLY_0931)],
  });

  const lines = w1RanOn(f.review());
  assert.deepEqual(lines, ['- Ran on: main opus-5.5/high']);
  assert.ok(!lines[0].includes('('), lines[0]);
});

test('[R104-10] two main replies before and after a change to autopilot show both pairs with their modes', (t) => {
  const f = fixture(t, {
    harness: 'Copilot CLI',
    records: [
      copilotStart(),
      copilotReply('10:15:00', REPLY_1015),
      modeChanged('10:30:00', 'interactive', 'autopilot'),
      copilotReply('10:45:00', REPLY_1045),
    ],
    quotes: [q('10:15:00', REPLY_1015), q('10:45:00', REPLY_1045)],
  });

  assert.deepEqual(w1RanOn(f.review()), ['- Ran on: main opus-5.5/high (interactive); main opus-5.5/high (autopilot)']);
});

test('[R104-11] a Copilot CLI quote not found gives unknown for its pair, without a mode', (t) => {
  const f = fixture(t, {
    harness: 'Copilot CLI',
    records: [
      copilotStart(),
      modeChanged('09:30:00', 'interactive', 'autopilot'),
      copilotReply('09:31:10', REPLY_0931),
    ],
    quotes: [q('09:40:00', 'this text was never said anywhere')],
  });

  assert.deepEqual(w1RanOn(f.review()), ['- Ran on: unknown']);
});

test('[R106-08] the approved record of R113-02 leaves ledger.md with no (autopilot) and no (interactive)', (t) => {
  const f = fixture(t, {
    harness: 'Copilot CLI',
    records: [
      copilotStart(),
      copilotReply('09:20:00', REPLY_0920),
      modeChanged('09:30:00', 'interactive', 'autopilot'),
      copilotReply('09:31:10', REPLY_0931),
    ],
    quotes: [q('09:31:10', REPLY_0931)],
  });

  const { record, ledger } = f.approve();

  assert.deepEqual(record.observations.find((x) => x.description === BEHAVIOR)?.ranOn, ['main opus-5.5/high (autopilot)']);
  assert.ok(existsSync(ledger), 'no ledger.md');
  const text = readFileSync(ledger, 'utf8');
  assert.ok(!text.includes('(autopilot)'), 'ledger.md holds (autopilot)');
  assert.ok(!text.includes('(interactive)'), 'ledger.md holds (interactive)');
});
