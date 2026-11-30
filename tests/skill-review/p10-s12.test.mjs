import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CONVERSATION = 'conv-1';

// Written 3 days and 4 hours before NOW.
const EXPORT = '.workflow/incubations/calendar-export.md';
const EXPORT_AT = '2026-11-27T10:00:00.000Z';
// Written 5 days and 5 hours before NOW. Sorts after EXPORT.
const SEARCH = '.workflow/incubations/room-search.md';
const SEARCH_AT = '2026-11-25T09:00:00.000Z';

const idOf = (artifact) => `incubate:${artifact}`;

const pendingEntry = (artifact, writtenAt) => ({
  id: idOf(artifact),
  writingSkill: 'incubate',
  usingSkill: 'brain-storm',
  artifact,
  state: 'pending',
  writtenAt,
});

const pendingLine = (artifact, days) => `- ${artifact} (incubate -> brain-storm), ${days} days`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const jsonl = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';

// Fixture `<A>`: a Home Repo, the Project Repo `Sched`, and an input folder for Copilot Conversation
// `conv-1`. Handoff artifacts and the logs that wrote them are added before `approve()` runs.
function makeFixture(t, { handoffs = [], deep = {} } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s12-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const poolFile = join(root, 'pool.json');
  const gitConfig = join(root, 'gitconfig');
  const recordFile = join(home, 'skill-review', 'review-record.json');
  const viewFile = join(home, 'skill-review', 'ledger.md');

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_') && !upper.startsWith('GIT_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.invalid',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.invalid',
  });
  writeFileSync(gitConfig, '[core]\n\tautocrlf = false\n');
  mkdirSync(copilot, { recursive: true });
  mkdirSync(claude, { recursive: true });

  const git = (cwd, args, extra = {}) => {
    const res = spawnSync('git', args, { cwd, env: { ...env, ...extra }, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  put(recordFile, json({
    format: 2,
    deep,
    handoffs,
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
  }));
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  put(join(home, '.claude', 'skills', 'brain-storm', 'SKILL.md'), '# brain-storm\n');
  put(join(project, 'README.md'), 'Sched\n');
  for (const repo of [home, project]) {
    git(repo, ['init', '-b', 'main']);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'init'], {
      GIT_AUTHOR_DATE: '2026-11-19T08:00:00Z',
      GIT_COMMITTER_DATE: '2026-11-19T08:00:00Z',
    });
  }

  const copilotLogFile = (id) => join(copilot, 'session-state', id, 'events.jsonl');
  // `rest` items are [type, data, timestamp].
  const copilotLog = (id, start, rest) => {
    const records = [['session.start', { sessionId: id, context: { cwd: project } }, start], ...rest];
    put(
      copilotLogFile(id),
      jsonl(records.map(([type, data, timestamp], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null }))),
    );
  };

  // The reviewed Conversation: one `incubate` use that writes no artifact.
  copilotLog(CONVERSATION, '2026-11-29T09:14:00Z', [
    ['skill.invoked', { name: 'incubate' }, '2026-11-29T09:14:01Z'],
    ['user.message', { content: 'please keep the old layout' }, '2026-11-29T09:14:03Z'],
    ['assistant.message', { content: 'I will rewrite the file now' }, '2026-11-29T09:15:10Z'],
  ]);

  // Writes a graduated incubation into the Project Repo and commits it five minutes after the write.
  const incubation = (artifact, writtenAt) => {
    put(join(project, artifact), '# Incubation\n\nStatus: graduated\n\n## Idea\n\nRooms can be shared between teams.\n');
    const committed = new Date(Date.parse(writtenAt) + 5 * 60 * 1000).toISOString();
    git(project, ['add', '--', artifact]);
    git(project, ['commit', '-m', `docs: add ${artifact}`], { GIT_AUTHOR_DATE: committed, GIT_COMMITTER_DATE: committed });
  };

  const secondsFrom = (time, seconds) => new Date(Date.parse(time) + seconds * 1000).toISOString();

  return {
    // A Copilot Conversation that wrote the incubation; `skill: null` means no skill use at all.
    writeInCopilot(id, artifact, writtenAt, { skill = 'incubate' } = {}) {
      incubation(artifact, writtenAt);
      copilotLog(id, secondsFrom(writtenAt, -60), [
        ...(skill ? [['skill.invoked', { name: skill }, secondsFrom(writtenAt, -50)]] : []),
        ['user.message', { content: 'note the room idea' }, secondsFrom(writtenAt, -40)],
        ['tool.execution_start', { toolCallId: 'c1', toolName: 'create', arguments: { path: join(project, artifact) } }, writtenAt],
        ['tool.execution_complete', { toolCallId: 'c1', success: true, result: { content: 'created' } }, secondsFrom(writtenAt, 1)],
      ]);
    },
    // A Claude Code Conversation that wrote the incubation in an `incubate` use.
    writeInClaude(id, artifact, writtenAt) {
      incubation(artifact, writtenAt);
      const record = (type, content, timestamp) => ({
        type,
        cwd: project,
        sessionId: id,
        timestamp,
        message: { role: type, content },
      });
      put(
        join(claude, 'projects', 'folder', `${id}.jsonl`),
        jsonl([
          record('user', '<command-name>/incubate</command-name>', secondsFrom(writtenAt, -60)),
          record(
            'assistant',
            [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path: join(project, artifact), content: 'x' } }],
            writtenAt,
          ),
        ]),
      );
    },
    // Runs lock, recheck, observation-review, and approve; returns the written record and the view.
    approve() {
      put(
        join(dir, 'meta.json'),
        json({
          skill: 'incubate',
          harness: 'Copilot CLI',
          conversation: CONVERSATION,
          projectRoot: project,
          start: '2026-11-29T09:14:00Z',
          skillVersion: 'c1c1c1c',
          logFiles: [copilotLogFile(CONVERSATION)],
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
          entries: { 5: { harness: 'Copilot CLI', id: CONVERSATION } },
          pool: [{ harness: 'Copilot CLI', id: CONVERSATION, text: CONVERSATION }],
          notices: [],
          picked: { harness: 'Copilot CLI', id: CONVERSATION, from: 'tokens 5' },
        }),
      );

      const must = (...args) => {
        const res = spawnSync(process.execPath, [CLI, ...args], { cwd: project, env, encoding: 'utf8' });
        assert.equal(res.status, 0, `${args[0]} failed: ${res.stdout} ${res.stderr}`);
      };
      must('lock', dir);
      must('recheck', dir);
      put(join(dir, 'matches.json'), json({ causes: {}, gaps: {} }));
      must('observation-review', dir, '--pool', poolFile);
      must('approve', dir);

      const record = JSON.parse(readFileSync(recordFile, 'utf8'));
      return {
        handoffs: [...record.handoffs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
        view: readFileSync(viewFile, 'utf8'),
      };
    },
  };
}

// The non-blank lines under `## Pending Handoffs` in the view.
function pendingSection(view) {
  const lines = view.split(/\r?\n/);
  const start = lines.indexOf('## Pending Handoffs');
  assert.ok(start >= 0, `no Pending Handoffs section in:\n${view}`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end < 0 ? rest : rest.slice(0, end)).filter((l) => l.trim() !== '');
}

test('[R55-62] approve records an unread Handoff as pending and the view lists its age', (t) => {
  const f = makeFixture(t);
  f.writeInCopilot('conv-export', EXPORT, EXPORT_AT);

  const { handoffs, view } = f.approve();

  assert.deepEqual(handoffs, [pendingEntry(EXPORT, EXPORT_AT)]);
  assert.deepEqual(pendingSection(view), [pendingLine(EXPORT, 3)]);
});

test('[R55-63] a Handoff already pending keeps its older writtenAt', (t) => {
  const older = '2026-11-20T08:00:00.000Z';
  const f = makeFixture(t, { handoffs: [pendingEntry(EXPORT, older)] });
  f.writeInCopilot('conv-export', EXPORT, EXPORT_AT);
  // A second, unrecorded Handoff from the other Harness shows that this run did merge Handoffs.
  f.writeInClaude('conv-search', SEARCH, SEARCH_AT);

  const { handoffs, view } = f.approve();

  assert.deepEqual(handoffs, [pendingEntry(EXPORT, older), pendingEntry(SEARCH, SEARCH_AT)]);
  assert.deepEqual(pendingSection(view), [pendingLine(EXPORT, 10), pendingLine(SEARCH, 5)]);
});

test('[R55-64] a reviewed Handoff stays reviewed and the view does not list it', (t) => {
  const key = 'Copilot CLI:conv-old';
  const reviewed = {
    ...pendingEntry(EXPORT, EXPORT_AT),
    state: 'reviewed',
    reviewedAt: '2026-11-28T10:30:00Z',
    conversation: key,
  };
  const f = makeFixture(t, {
    handoffs: [reviewed],
    deep: { 'brain-storm': { [key]: { date: '2026-11-28', path: 'skill-review/summaries/2026-11-28-1030-Sched-brain-storm.md' } } },
  });
  f.writeInCopilot('conv-export', EXPORT, EXPORT_AT);
  // A second, unrecorded Handoff shows that this run did merge Handoffs.
  f.writeInCopilot('conv-search', SEARCH, SEARCH_AT);

  const { handoffs, view } = f.approve();

  assert.deepEqual(handoffs, [reviewed, pendingEntry(SEARCH, SEARCH_AT)]);
  assert.deepEqual(pendingSection(view), [pendingLine(SEARCH, 5)]);
  assert.ok(!view.includes(EXPORT), `the view lists the reviewed Handoff:\n${view}`);
});

test('[R55-65] an incubation written with no skill use records no Handoff', (t) => {
  const f = makeFixture(t);
  f.writeInCopilot('conv-export', EXPORT, EXPORT_AT, { skill: null });
  // A second incubation written in an `incubate` use shows that this run did merge Handoffs.
  f.writeInCopilot('conv-search', SEARCH, SEARCH_AT);

  const { handoffs, view } = f.approve();

  assert.deepEqual(handoffs, [pendingEntry(SEARCH, SEARCH_AT)]);
  assert.deepEqual(pendingSection(view), [pendingLine(SEARCH, 5)]);
  assert.ok(!view.includes(EXPORT), `the view lists an artifact with no Handoff:\n${view}`);
});
