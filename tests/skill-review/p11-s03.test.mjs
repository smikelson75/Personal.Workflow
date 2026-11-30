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
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s03-')));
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

test('[R78-11] one cause key used by findings of two matched reviews gives 2 Observations and one confirmed Cause', (t) => {
  const f = fixture(t, {
    conversations: [
      { harness: 'Copilot CLI', id: ID5, log: (cwd) => copilotConversation(ID5, cwd) },
      { harness: 'Claude Code', id: ID6, log: (cwd) => claudeConversation(ID6, cwd) },
    ],
  });
  const first = finding('S5', ['recap'], 'Medium', { kind: 'token cost' });
  const second = finding('S6', ['recap'], 'Medium', { time: '2026-11-24T02:40:00Z', kind: 'growth without payoff' });
  const { lines, record } = f.drafted(findings({ causes: [cause('recap')], observations: [first, second] }));

  assert.deepEqual(
    record.observations.map((o) => o.id),
    ['O01', 'O02'],
  );
  const expected = [
    ['Copilot CLI', ID5, first],
    ['Claude Code', ID6, second],
  ];
  expected.forEach(([harness, id, source], i) => {
    const o = record.observations[i];
    assert.equal(o.skill, 'incubate');
    assert.equal(o.harness, harness);
    assert.equal(o.conversation, id);
    assert.equal(o.description, source.behavior);
    assert.deepEqual(o.outcomes, source.outcomes);
    assert.equal(o.impact, 'Medium');
    assert.equal(o.kind, source.kind);
    assert.equal(o.missLabel, null);
    assert.equal(o.handoff, null);
    assert.deepEqual(o.area, []);
    assert.deepEqual(o.causes, ['C01']);
  });

  assert.equal(record.causes.length, 1);
  const c = record.causes[0];
  assert.equal(c.id, 'C01');
  assert.equal(c.part, 'incubate');
  assert.equal(c.step, 'Exit check');
  assert.equal(c.description, 'The step does not guard against recap.');
  assert.equal(c.state, 'confirmed');
  assert.equal(c.impact, 'Medium');
  assert.deepEqual(c.observations, ['O01', 'O02']);
  assert.equal(c.outcome, 'part change');
  assert.equal(c.fixType, 'clarified rule');
  assert.equal(c.fixReason, FIX_REASON);
  assert.equal(c.dismissed, null);
  assert.equal(c.changeCommit, null);
  assert.deepEqual(c.answers, []);
  assert.deepEqual(c.chances, []);
  assert.equal(record.nextObservation, 3);
  assert.equal(record.nextCause, 2);

  assertLine(lines, 'Causes');
  assertLine(lines, '- C01 new -> confirmed (2 Observations)');
});

test('[R78-12] a cause with one High finding is watching and one with a Critical finding is confirmed', (t) => {
  const f = fixture(t);
  const { lines, record } = f.drafted(
    findings({
      causes: [cause('recap'), cause('leak')],
      observations: [finding('S5', ['recap'], 'High'), finding('S5', ['leak'], 'Critical')],
    }),
  );

  assert.equal(byId(record.causes, 'C01').state, 'watching');
  assert.equal(byId(record.causes, 'C01').impact, 'High');
  assert.equal(byId(record.causes, 'C02').state, 'confirmed');
  assert.equal(byId(record.causes, 'C02').impact, 'Critical');
  assertLine(lines, '- C01 new -> watching');
  assertLine(lines, '- C02 new -> confirmed (Critical)');
});

test('[R78-13] a cause with a committed change named in the hand reviews is changed at that commit time', (t) => {
  const f = fixture(t, { change: true, nameChange: true });
  const short = f.changeCommit.slice(0, 7);
  // The full hash is given; the record and the line hold its first 7 characters.
  const { lines, record } = f.drafted(
    findings({
      causes: [cause('recap', { change: f.changeCommit })],
      observations: [finding('S5', ['recap'], 'Critical')],
    }),
  );

  assert.equal(record.causes.length, 1);
  const c = record.causes[0];
  assert.equal(c.state, 'changed');
  assert.equal(c.changeCommit, short);
  assert.equal(typeof c.trackerCommitAt, 'string');
  // The committer time, not the author time a day earlier.
  assert.equal(Date.parse(c.trackerCommitAt), Date.parse('2026-11-23T02:00:00Z'));
  assert.equal(Date.parse(c.trackerCommitAt), Date.parse(f.commitTime(short)));
  assert.deepEqual(c.chances, []);
  assert.deepEqual(c.answers, []);
  assert.deepEqual(c.observations, ['O01']);
  assertLine(lines, `- C01 new -> changed (${short})`);
});

test('[R78-14] a cause with a model habit dismissal is dismissed with the reason and name', (t) => {
  const f = fixture(t);
  const { lines, record } = f.drafted(
    findings({
      causes: [cause('menu', { dismiss: { reason: 'model habit', name: 'gemini-4-neon' } })],
      observations: [finding('S5', ['menu'], 'Critical'), finding('S6', ['menu'], 'Medium')],
    }),
  );

  assert.equal(record.causes.length, 1);
  const c = record.causes[0];
  assert.equal(c.state, 'dismissed');
  assert.deepEqual(c.dismissed, { reason: 'model habit', name: 'gemini-4-neon' });
  assert.deepEqual(c.observations, ['O01', 'O02']);
  assertLine(lines, '- C01 new -> dismissed (model habit: gemini-4-neon)');
});

test('[R78-15] a notProposed entry prints a Developer side line and a Developer note cause is proposed', (t) => {
  const f = fixture(t);
  const summary = 'The Developer accepted most default options without comment.';
  const note = cause('defaults', { outcome: 'Developer note' });
  delete note.fixType;
  delete note.fixReason;
  const { lines, record } = f.drafted(
    findings({
      causes: [note],
      observations: [finding('S5', ['defaults'], 'Medium', { kind: 'Developer contribution' })],
      notProposed: [{ heading: H6, summary }],
    }),
  );

  const line = `not proposed: Developer side: ${H6}: ${summary}`;
  assertLine(lines, line);
  assert.ok(lines.indexOf(line) < lines.indexOf('W1 - Medium'), `not proposed lines print before proposals:\n${lines.join('\n')}`);
  assert.equal(record.observations.length, 1);
  assert.equal(record.causes.length, 1);
  assert.equal(record.causes[0].id, 'C01');
  assert.equal(record.causes[0].outcome, 'Developer note');
  assert.deepEqual(record.causes[0].observations, ['O01']);
});

test('[R78-16] a change hash that is not in the hand reviews is refused with no draft (failure)', (t) => {
  // The commit exists in the repo; only the hand reviews do not name it.
  const f = fixture(t, { change: true, nameChange: false });
  f.refused(
    findings({
      causes: [cause('recap', { change: f.changeCommit.slice(0, 7) })],
      observations: [finding('S5', ['recap'])],
    }),
    'skill-review: review-invalid: findings.json causes.1.change: not in the hand reviews',
  );
});

test('[R78-17] a part change cause that would be confirmed without fixType is refused (failure)', (t) => {
  const f = fixture(t);
  const bare = cause('leak');
  delete bare.fixType;
  f.refused(
    findings({ causes: [bare], observations: [finding('S5', ['leak'], 'Critical')] }),
    'skill-review: review-invalid: findings.json causes.1.fixType: part change needs Fix type and reason',
  );
});

test('[R78-18] two findings of one review sharing a cause key are refused (failure)', (t) => {
  const f = fixture(t);
  f.refused(
    findings({
      causes: [cause('recap')],
      observations: [finding('S5', ['recap']), finding('S5', ['recap'], 'Low', { time: '2026-11-24T01:32:00Z' })],
    }),
    'skill-review: review-invalid: findings.json observations.2.causes: recap already used by this review',
  );
});

test('[R78-19] findings of an unmatched review and the cause only they use are not proposed', (t) => {
  const f = fixture(t);
  const lost = finding('S3', ['orphan'], 'Critical');
  const kept = finding('S5', ['recap'], 'Medium');
  // The unmatched review's entries come first, so they would take the first IDs if they counted.
  const { lines, record } = f.drafted(
    findings({
      reviews: [UNMATCHED, R5],
      causes: [cause('orphan'), cause('recap')],
      observations: [lost, kept],
    }),
  );

  assertLine(lines, `unmatched: ${H3}: S3 no Conversation matches`);
  assert.equal(record.observations.length, 1);
  assert.equal(record.observations[0].id, 'O01');
  assert.equal(record.observations[0].conversation, ID5);
  assert.equal(record.observations[0].description, kept.behavior);
  assert.deepEqual(record.observations[0].causes, ['C01']);
  assert.equal(record.causes.length, 1);
  assert.equal(record.causes[0].id, 'C01');
  assert.equal(record.causes[0].description, 'The step does not guard against recap.');
  assert.equal(record.nextObservation, 2);
  assert.equal(record.nextCause, 2);
  assertLine(lines, 'W1 - Medium');
  assert.ok(!lines.some((l) => l.startsWith('W2 - ')), lines.join('\n'));
  assert.ok(!lines.join('\n').includes('orphan'), lines.join('\n'));
});

test('[R84-03] after the flag-review record the first Observation is O13 and the first Cause C01', (t) => {
  const f = fixture(t, { record: flagRecord() });
  const { lines, record } = f.drafted(
    findings({
      causes: [cause('recap')],
      observations: [finding('S5', ['recap']), finding('S6', ['recap'])],
    }),
  );

  assert.deepEqual(
    record.observations.map((o) => o.id),
    ['O13', 'O14'],
  );
  assert.equal(record.observations[0].conversation, ID5);
  assert.deepEqual(
    record.causes.map((c) => c.id),
    ['C01'],
  );
  assert.deepEqual(record.causes[0].observations, ['O13', 'O14']);
  assert.equal(record.nextObservation, 15);
  assert.equal(record.nextCause, 2);
  assertLine(lines, '- Cause 1: C01 (new:recap) incubate Exit check: The step does not guard against recap.');
  assertLine(lines, '- C01 new -> confirmed (2 Observations)');
});

test('[R78-20] the Observation holds the local time and the log line of the record at that time', (t) => {
  const log = (cwd) =>
    copilotLog([
      ['session.start', { sessionId: ID5, context: { cwd } }, '2026-11-24T01:25:44Z'],
      ['user.message', { content: 'help me shape this idea' }, '2026-11-24T01:31:00Z'],
      ['skill.invoked', { name: 'incubate' }, '2026-11-24T01:31:33Z'],
      ['assistant.message', { content: 'Here is a first sketch.' }, '2026-11-24T01:32:00Z'],
      ['user.message', { content: 'go on' }, '2026-11-24T01:39:00Z'],
      ['assistant.message', { content: 'Here is the next step.' }, '2026-11-24T01:40:30Z'],
      ['assistant.message', { content: 'You said yes to that.' }, '2026-11-24T01:41:04.512Z'],
      ['user.message', { content: 'no I did not' }, '2026-11-24T01:41:20Z'],
    ]);
  const f = fixture(t, { conversations: [{ harness: 'Copilot CLI', id: ID5, log }] });
  const { record } = f.drafted(
    findings({
      reviews: [R5],
      causes: [cause('invented')],
      observations: [finding('S5', ['invented'], 'Critical', { time: '2026-11-24T01:41:04Z' })],
    }),
  );

  assert.equal(record.observations.length, 1);
  assert.equal(record.observations[0].time, '01:41:04');
  assert.equal(record.observations[0].position, 7);
});

test('[R78-21] a cause entry matching a watching C04 adds the Observation to it and confirms it', (t) => {
  const sentence = 'The step does not say to ask once.';
  const older = 'Copilot CLI:older-conversation';
  const stored = {
    format: 2,
    deep: { incubate: { [older]: { date: '2026-11-18', path: 'skill-review/summaries/2026-11-18-0900-Sched-incubate.md' } } },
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
        description: sentence,
        state: 'watching',
        impact: 'Medium',
        observations: ['O13'],
        outcome: 'part change',
        outcomeReason: null,
        fixType: 'clarified rule',
        fixReason: FIX_REASON,
        dismissed: null,
        answers: [{ conversation: older, answer: 'seen', at: '2026-11-18T10:30:00.000Z' }],
        changeCommit: null,
        trackerCommitAt: null,
        confidence: null,
        chances: [],
        fixes: [],
        gapArea: null,
        follows: null,
      },
    ],
    installs: [],
    nextObservation: 14,
    nextCause: 5,
  };
  const f = fixture(t, { record: stored });
  const { lines, record } = f.drafted(
    findings({
      reviews: [R5],
      causes: [cause('twice', { step: 'Ask', sentence, match: 'C04' })],
      observations: [finding('S5', ['twice'])],
    }),
  );

  assert.deepEqual(
    record.causes.map((c) => c.id),
    ['C04'],
  );
  assert.equal(record.nextCause, 5);
  const c = record.causes[0];
  assert.equal(c.state, 'confirmed');
  assert.equal(c.description, sentence);
  assert.deepEqual(c.observations, ['O13', 'O14']);
  assert.deepEqual(c.answers, stored.causes[0].answers);
  assert.deepEqual(c.chances, []);
  assert.deepEqual(
    record.observations.map((o) => o.id),
    ['O13', 'O14'],
  );
  assert.equal(record.observations[1].conversation, ID5);
  assert.deepEqual(record.observations[1].causes, ['C04']);
  assert.ok(
    lines.some((l) => /^- C04 watching -> confirmed( \(2 Observations\))?$/.test(l)),
    `missing the C04 state line:\n${lines.join('\n')}`,
  );
});

test('[R78-22] each shown finding prints its label and Impact, behavior, bad outcomes, and Causes', (t) => {
  const f = fixture(t);
  // The first finding in file order belongs to the second review.
  const first = finding('S6', ['recap', 'dropped'], 'Medium', {
    behavior: 'The assistant printed the same table again.',
    time: '2026-11-24T01:32:00Z',
    outcomes: [outcome('Medium', 'The Developer read it twice.'), outcome('High', 'The Developer missed a question.')],
  });
  const second = finding('S5', ['dropped'], 'Low', { behavior: 'The assistant left one question open.' });
  const { lines, record } = f.drafted(
    findings({
      causes: [cause('recap'), cause('dropped', { part: 'user-interaction.md', step: 'Questions' })],
      observations: [first, second],
    }),
  );

  const recapLine = '- Cause 1: C01 (new:recap) incubate Exit check: The step does not guard against recap.';
  const droppedTail = 'C02 (new:dropped) user-interaction.md Questions: The step does not guard against dropped.';
  const blocks = [
    [
      'W1 - High',
      'The assistant printed the same table again.',
      '- Medium: The Developer read it twice. - The work needed another turn.',
      '- High: The Developer missed a question. - The work needed another turn.',
      recapLine,
      `- Cause 2: ${droppedTail}`,
    ],
    [
      'W2 - Low',
      'The assistant left one question open.',
      '- Low: The Developer repeated the request. - The work needed another turn.',
      `- Cause 1: ${droppedTail}`,
    ],
  ];
  const starts = blocks.map((block) => {
    const start = lines.indexOf(block[0]);
    assert.ok(start >= 0, `missing line: ${block[0]}\n${lines.join('\n')}`);
    assert.deepEqual(lines.slice(start, start + block.length), block);
    return start;
  });
  const causesAt = lines.indexOf('Causes');
  assert.ok(starts[0] < starts[1] && starts[1] < causesAt, `proposals print in W order before Causes:\n${lines.join('\n')}`);
  for (const id of ['C01', 'C02']) {
    const at = lines.findIndex((l) => l.startsWith(`- ${id} new -> `));
    assert.ok(at > causesAt, `missing the ${id} state line after Causes:\n${lines.join('\n')}`);
  }

  assert.deepEqual(
    record.observations.map((o) => [o.id, o.conversation, o.impact]),
    [
      ['O01', ID6, 'High'],
      ['O02', ID5, 'Low'],
    ],
  );
});
