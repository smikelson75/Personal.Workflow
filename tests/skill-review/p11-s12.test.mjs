import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const DOCUMENT = 'docs/research/incubate-session-review.md';

// Document headings, without their `#` marks.
const H3 = 'Session 3 - first run after the skill change';
const H5 = 'Session 5 - onboard-project on the first model';
const H6 = 'Session 6 - onboard-project on the second model';

// Conversation IDs; a review names the first 8 characters.
const ID5 = '5e5e5e5e-1111-4aaa-8bbb-000000000005';
const ID6 = '6f6f6f6f-2222-4aaa-8bbb-000000000006';

const FIX_REASON = 'No check can read the reply.';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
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

// A Copilot CLI log from [type, data, time] rows; row N is line N.
function copilotLog(rows) {
  return jsonl(rows.map(([type, data, timestamp], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null })));
}

// A Copilot CLI Conversation of 2026-11-24 with one `incubate` use.
function copilotConversation(id, cwd) {
  return copilotLog([
    ['session.start', { sessionId: id, context: { cwd } }, '2026-11-24T01:25:44Z'],
    ['skill.invoked', { name: 'incubate' }, '2026-11-24T01:31:33Z'],
    ['user.message', { content: 'help me shape this idea' }, '2026-11-24T01:32:00Z'],
    ['assistant.message', { content: 'Here is a first sketch.' }, '2026-11-24T01:35:00Z'],
  ]);
}

// A Claude Code Conversation of 2026-11-24 with one `incubate` use.
function claudeConversation(id, cwd) {
  const base = { cwd, sessionId: id };
  return jsonl([
    { ...base, type: 'user', uuid: 'u1', timestamp: '2026-11-24T02:38:00Z', message: { role: 'user', content: '<command-name>/incubate</command-name>' } },
    { ...base, type: 'user', uuid: 'u2', timestamp: '2026-11-24T02:39:00Z', message: { role: 'user', content: 'resume the onboarding note' } },
    {
      ...base,
      type: 'assistant',
      uuid: 'a1',
      timestamp: '2026-11-24T02:40:00Z',
      message: { id: 'msg_1', role: 'assistant', model: 'claude-opus-5.5', content: [{ type: 'text', text: 'I read the note first.' }] },
    },
  ]);
}

// <home> is a git Home Repo, <pw> a git repo that passes the setup checks. `record` is the Review Record
// (none when omitted). `change` adds a commit to <pw> before the hand reviews; `nameChange` puts its first
// 7 characters in the hand reviews. `conversations` are {harness, id, log(cwd)}.
function fixture(t, { record = null, change = false, nameChange = false, conversations = null } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s12-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const dir = join(root, 'setup');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const gitConfig = join(root, 'gitconfig');
  put(gitConfig, '');
  mkdirSync(copilot, { recursive: true });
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
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  });

  const git = (cwd, args, extra = {}) => {
    const res = spawnSync('git', args, { cwd, env: { ...env, ...extra }, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const commitAll = (cwd, message, authorDate, committerDate = authorDate) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message], { GIT_AUTHOR_DATE: authorDate, GIT_COMMITTER_DATE: committerDate });
    return git(cwd, ['rev-parse', 'HEAD']);
  };
  const init = (cwd) => {
    mkdirSync(cwd, { recursive: true });
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
  };

  init(home);
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  if (record) putJson(join(home, 'skill-review', 'review-record.json'), record);
  commitAll(home, 'init home', '2026-11-20T08:00:00Z');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// update script\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  commitAll(pw, 'init workflow', '2026-11-20T08:00:00Z');
  // The change commit: authored a day before it was committed, both before every Conversation.
  let changeCommit = null;
  if (change) {
    put(join(pw, '.github', 'skills', 'incubate', 'SKILL.md'), '# incubate\n\nAnswer direct questions first.\n');
    changeCommit = commitAll(pw, 'change incubate', '2026-11-22T09:00:00Z', '2026-11-23T02:00:00Z');
  }
  const tracker = nameChange ? ['## Signal Tracker', '', `| \`${changeCommit.slice(0, 7)}\` | Answer direct questions first. |`, ''] : [];
  put(
    join(pw, DOCUMENT),
    [
      '# Incubate Skill Session Review',
      '',
      `## ${H3}`,
      '',
      'Review text for the third session.',
      '',
      `## ${H5}`,
      '',
      'Review text for the fifth session.',
      '',
      `## ${H6}`,
      '',
      'Review text for the sixth session.',
      '',
      ...tracker,
    ].join('\n'),
  );
  commitAll(pw, 'add hand reviews', '2026-11-25T08:00:00Z');

  const list = conversations ?? [
    { harness: 'Copilot CLI', id: ID5, log: (cwd) => copilotConversation(ID5, cwd) },
    { harness: 'Copilot CLI', id: ID6, log: (cwd) => copilotConversation(ID6, cwd) },
  ];
  for (const c of list) {
    const file =
      c.harness === 'Copilot CLI'
        ? join(copilot, 'session-state', c.id, 'events.jsonl')
        : join(claude, 'projects', 'fixture-project', `${c.id}.jsonl`);
    put(file, c.log(pw));
  }

  const exec = (args) => {
    const res = spawnSync(process.execPath, [CLI, ...args], { cwd: pw, env, encoding: 'utf8' });
    return {
      status: res.status,
      lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
      text: `${res.stdout ?? ''}${res.stderr ?? ''}`,
    };
  };

  const prepared = exec(['setup-input', '--out', dir]);
  assert.equal(prepared.status, 0, `setup-input failed: ${prepared.text}`);

  const draftFile = join(dir, 'setup-draft.json');
  const draft = (findings) => {
    putJson(join(dir, 'findings.json'), findings);
    return exec(['setup-draft', dir]);
  };

  return {
    changeCommit,
    // A good draft: exit 0, the printed lines, and the draft Review Record.
    drafted(findings) {
      const res = draft(findings);
      assert.equal(res.status, 0, `setup-draft failed: ${res.text}`);
      assert.ok(existsSync(draftFile), `no setup-draft.json: ${res.text}`);
      return { ...res, record: JSON.parse(readFileSync(draftFile, 'utf8')).record };
    },
    // A refused draft: exit 1, the one line, no draft, and both repos unchanged.
    refused(findings, line) {
      const homeBefore = snapshot(home);
      const homeHead = git(home, ['rev-parse', 'HEAD']);
      const pwBefore = snapshot(pw);
      const res = draft(findings);
      assert.equal(res.status, 1, `exit code: ${res.text}`);
      assert.deepEqual(res.lines, [line]);
      assert.equal(existsSync(draftFile), false, 'setup-draft.json must not exist');
      assert.deepEqual(snapshot(home), homeBefore);
      assert.equal(git(home, ['rev-parse', 'HEAD']), homeHead);
      assert.deepEqual(snapshot(pw), pwBefore);
    },
    commitTime: (commit) => git(pw, ['show', '-s', '--format=%cI', commit]),
  };
}

const review = (label, heading, id) => ({ label, heading, conversation: id.slice(0, 8), start: null, date: '2026-11-24' });
const R5 = review('S5', H5, ID5);
const R6 = review('S6', H6, ID6);
// A review that matches no Conversation: its start time is days before every `incubate` use.
const UNMATCHED = { label: 'S3', heading: H3, conversation: null, start: '2026-11-20T00:41:00Z', date: '2026-11-23' };

const cause = (key, extra = {}) => ({
  key,
  part: 'incubate',
  step: 'Exit check',
  sentence: `The step does not guard against ${key}.`,
  outcome: 'part change',
  fixType: 'clarified rule',
  fixReason: FIX_REASON,
  ...extra,
});

const outcome = (impact, text = 'The Developer repeated the request.') => ({
  impact,
  outcome: text,
  reason: 'The work needed another turn.',
});

const finding = (label, causes, impact = 'Medium', extra = {}) => ({
  review: label,
  time: '2026-11-24T01:35:00Z',
  behavior: `The assistant skipped the ${causes.join(' and ')} check.`,
  kind: 'rule adherence',
  outcomes: [outcome(impact)],
  causes,
  change: 'Check the step before you continue.',
  ...extra,
});

const findings = ({ reviews = [R5, R6], causes, observations, notProposed = [] }) => ({
  reviews,
  causes,
  observations,
  notProposed,
});

const byId = (list, id) => list.find((e) => e.id === id);

function assertLine(lines, line) {
  assert.ok(lines.includes(line), `missing line: ${line}\n${lines.join('\n')}`);
}

// A format 1 Observation of the flag review.
const flagObservation = (n) => ({
  id: `O${String(n).padStart(2, '0')}`,
  part: 'incubate',
  state: 'watching',
  kind: 'rule adherence',
  label: null,
  side: null,
  area: null,
  outcome: 'part change',
  cause: null,
  model: null,
  fixType: 'clarified rule',
  fixReason: 'A check cannot find this.',
  description: 'The skill repeated a recap.',
  cases: 1,
  chances: 0,
  changeCommit: null,
  follows: null,
});

const flagHandoff = (name, state) => ({
  id: `incubate:.workflow/incubations/${name}.md`,
  writingSkill: 'incubate',
  usingSkill: 'brain-storm',
  artifact: `.workflow/incubations/${name}.md`,
  state,
  writtenAt: '2026-11-20T09:00:00Z',
  reviewedAt: state === 'reviewed' ? '2026-11-21T09:00:00Z' : null,
});

// The flag-review record: O01-O12, one reviewed line, 2 reviewed Handoffs and 1 pending.
const flagRecord = () => ({
  format: 1,
  conversations: { 'Copilot CLI:c1': { incubate: 12 } },
  handoffs: [flagHandoff('alpha', 'reviewed'), flagHandoff('beta', 'reviewed'), flagHandoff('gamma', 'pending')],
  observations: Array.from({ length: 12 }, (_, i) => flagObservation(i + 1)),
  installs: [{ version: '0a1b2c3', source: '0123abc', at: '2026-11-10T08:00:00.000Z', contains: [] }],
  nextObservation: 13,
});

// A format 2 record holding C04 in `state` with one Medium Observation O13.
const storedRecord = (state, extra = {}) => ({
  format: 2,
  deep: {},
  handoffs: [],
  observations: [
    {
      id: 'O13',
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: 'older-conversation',
      time: '10:00:00',
      position: 4,
      agentLog: null,
      description: 'The skill asked the same question twice.',
      outcomes: [outcome('Medium', 'The Developer answered twice.')],
      impact: 'Medium',
      kind: 'rule adherence',
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      askingSkill: null,
      area: [],
      causes: ['C04'],
      recordedAt: '2026-11-18T10:30:00.000Z',
    },
  ],
  causes: [
    {
      id: 'C04',
      part: 'incubate',
      step: 'Ask',
      description: 'The step does not say to ask once.',
      state,
      impact: 'Medium',
      observations: ['O13'],
      outcome: 'part change',
      outcomeReason: null,
      fixType: 'clarified rule',
      fixReason: FIX_REASON,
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
    },
  ],
  installs: [],
  nextObservation: 14,
  nextCause: 5,
});

// One review whose one finding is traced to a cause entry that matches C04.
const matching = (extra = {}) =>
  findings({
    reviews: [R5],
    causes: [cause('twice', { step: 'Ask', match: 'C04', ...extra })],
    observations: [finding('S5', ['twice'])],
  });

const INVALID = 'skill-review: review-invalid: findings.json';

test('[R78-40] a matching entry gives a watching Cause its fix fields and confirms it', (t) => {
  const f = fixture(t, { record: storedRecord('watching', { fixType: null, fixReason: null }) });
  const { lines, record } = f.drafted(matching());

  const c = byId(record.causes, 'C04');
  assert.equal(c.state, 'confirmed');
  assert.equal(c.fixType, 'clarified rule');
  assert.equal(c.fixReason, FIX_REASON);
  assert.equal(c.description, 'The step does not say to ask once.');
  assert.deepEqual(c.observations, ['O13', 'O14']);
  assertLine(lines, '- C04 watching -> confirmed (2 Observations)');
});

test('[R78-41] a matching entry with dismiss dismisses a watching Cause and counts the Observation', (t) => {
  const f = fixture(t, { record: storedRecord('watching') });
  const dismiss = { reason: 'model habit', name: 'gemini-4-neon' };
  const { lines, record } = f.drafted(matching({ dismiss }));

  const c = byId(record.causes, 'C04');
  assert.equal(c.state, 'dismissed');
  assert.deepEqual(c.dismissed, dismiss);
  assert.deepEqual(c.observations, ['O13', 'O14']);
  assertLine(lines, '- C04 watching -> dismissed (model habit: gemini-4-neon)');
});

test('[R78-42] a matching entry with a change turns a confirmed Cause changed', (t) => {
  const f = fixture(t, { record: storedRecord('confirmed'), change: true, nameChange: true });
  const short = f.changeCommit.slice(0, 7);
  const { lines, record } = f.drafted(matching({ change: short }));

  const c = byId(record.causes, 'C04');
  assert.equal(c.state, 'changed');
  assert.equal(c.changeCommit, short);
  assert.equal(Date.parse(c.trackerCommitAt), Date.parse(f.commitTime(short)));
  assert.deepEqual(c.chances, []);
  assert.deepEqual(c.observations, ['O13', 'O14']);
  assertLine(lines, `- C04 confirmed -> changed (${short})`);
});

test('[R78-43] a matching entry cannot dismiss a changed Cause (failure)', (t) => {
  const f = fixture(t, { record: storedRecord('changed', { changeCommit: '0a1b2c3', trackerCommitAt: '2026-11-19T08:00:00Z' }) });
  f.refused(
    matching({ dismiss: { reason: 'model habit', name: 'gemini-4-neon' } }),
    `${INVALID} causes.1.dismiss: cannot dismiss a changed Cause`,
  );
});

test('[R78-44] a matching entry cannot change a dismissed Cause (failure)', (t) => {
  const record = storedRecord('dismissed', { dismissed: { reason: 'model habit', name: 'gemini-4-neon' } });
  const f = fixture(t, { record, change: true, nameChange: true });
  f.refused(
    matching({ change: f.changeCommit.slice(0, 7) }),
    `${INVALID} causes.1.change: cannot change a dismissed Cause`,
  );
});
