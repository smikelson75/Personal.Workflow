import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T15:00:00Z';
const DOCUMENT = 'docs/research/incubate-session-review.md';

// The document heading of the one hand review, without its `#` marks.
const H5 = 'Session 5 - onboard-project on the first model';
// Its Conversation ID; the review names the first 8 characters.
const ID5 = '5e5e5e5e-1111-4aaa-8bbb-000000000005';

// The earlier Deep Reviews of C04: one that saw it, then 3 in a row that answered `no`.
const EARLIER = [
  { id: '1a1a1a1a-1111-4aaa-8bbb-000000000001', date: '2026-11-17', at: '2026-11-17T10:30:00.000Z', answer: 'seen' },
  { id: '2b2b2b2b-1111-4aaa-8bbb-000000000002', date: '2026-11-18', at: '2026-11-18T10:30:00.000Z', answer: 'no' },
  { id: '3c3c3c3c-1111-4aaa-8bbb-000000000003', date: '2026-11-19', at: '2026-11-19T10:30:00.000Z', answer: 'no' },
  { id: '4d4d4d4d-1111-4aaa-8bbb-000000000004', date: '2026-11-19', at: '2026-11-19T16:30:00.000Z', answer: 'no' },
];

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

// A Copilot CLI Conversation of 2026-11-24 with one `incubate` use.
function copilotConversation(id, cwd) {
  const rows = [
    ['session.start', { sessionId: id, context: { cwd } }, '2026-11-24T01:25:44Z'],
    ['skill.invoked', { name: 'incubate' }, '2026-11-24T01:31:33Z'],
    ['user.message', { content: 'help me shape this idea' }, '2026-11-24T01:32:00Z'],
    ['assistant.message', { content: 'Here is a first sketch.' }, '2026-11-24T01:35:00Z'],
  ];
  return jsonl(rows.map(([type, data, timestamp], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null })));
}

// <home> is a git Home Repo holding `record` as its Review Record; <pw> is a git repo that passes the setup checks,
// with one hand review whose Conversation is in the Copilot CLI logs.
function fixture(t, record) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p12s09-')));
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
  const commitAll = (cwd, message, date) => {
    git(cwd, ['add', '-A']);
    git(cwd, ['commit', '-m', message], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
  };
  const init = (cwd) => {
    mkdirSync(cwd, { recursive: true });
    git(cwd, ['init', '-b', 'main']);
    git(cwd, ['config', 'core.autocrlf', 'false']);
  };

  init(home);
  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), record);
  commitAll(home, 'init home', '2026-11-20T08:00:00Z');

  init(pw);
  put(join(pw, 'scripts', 'update-home.mjs'), '// update script\n');
  put(join(pw, 'language-addons', 'README.md'), '# Language Add-ons\n');
  commitAll(pw, 'init workflow', '2026-11-20T08:00:00Z');
  put(
    join(pw, DOCUMENT),
    [
      '# Incubate Skill Session Review',
      '',
      `## ${H5}`,
      '',
      `Conversation \`${ID5.slice(0, 8)}\`. The skill asked the same question twice.`,
      '',
    ].join('\n'),
  );
  commitAll(pw, 'add hand reviews', '2026-11-25T08:00:00Z');

  put(join(copilot, 'session-state', ID5, 'events.jsonl'), copilotConversation(ID5, pw));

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

  return {
    // Runs `setup-draft` on `findings`; returns the run and the path of the draft it writes.
    setupDraft(findings) {
      putJson(join(dir, 'findings.json'), findings);
      return { ...exec(['setup-draft', dir]), draftFile: join(dir, 'setup-draft.json') };
    },
  };
}

// A format 2 record holding C04 `dismissed (not recurring)` with one Medium Observation O13.
const notRecurringRecord = () => ({
  format: 2,
  deep: {
    incubate: Object.fromEntries(
      EARLIER.map((e) => [`Copilot CLI:${e.id}`, { date: e.date, path: `skill-review/summaries/${e.date}-${e.id.slice(0, 8)}.md` }]),
    ),
  },
  handoffs: [],
  observations: [
    {
      id: 'O13',
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: EARLIER[0].id,
      time: '10:00:00',
      position: 4,
      agentLog: null,
      description: 'The skill asked the same question twice.',
      outcomes: [{ impact: 'Medium', outcome: 'The Developer answered twice.', reason: 'The work needed another turn.' }],
      impact: 'Medium',
      kind: 'rule adherence',
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      askingSkill: null,
      area: [],
      causes: ['C04'],
      recordedAt: EARLIER[0].at,
      change: 'Ask each question once.',
    },
  ],
  causes: [
    {
      id: 'C04',
      part: 'incubate',
      step: 'Ask',
      description: 'The step does not say to ask once.',
      state: 'dismissed',
      impact: 'Medium',
      observations: ['O13'],
      outcome: 'part change',
      outcomeReason: null,
      fixType: 'clarified rule',
      fixReason: 'No check can read the reply.',
      dismissed: { reason: 'not recurring', name: null },
      answers: EARLIER.map((e) => ({ conversation: `Copilot CLI:${e.id}`, answer: e.answer, at: e.at })),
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
});

// One review whose one Medium finding is traced to a cause entry that matches C04, with no `dismiss` or `change` on
// the cause entry. The observation's `change` is its `Change to consider:` sentence.
const matchingFindings = () => ({
  reviews: [{ label: 'S5', heading: H5, conversation: ID5.slice(0, 8), start: null, date: '2026-11-24' }],
  causes: [
    {
      key: 'twice',
      part: 'incubate',
      step: 'Ask',
      sentence: 'The step does not say to ask once.',
      outcome: 'part change',
      fixType: 'clarified rule',
      fixReason: 'No check can read the reply.',
      match: 'C04',
    },
  ],
  observations: [
    {
      review: 'S5',
      time: '2026-11-24T01:35:00Z',
      behavior: 'The assistant asked one question again.',
      kind: 'rule adherence',
      outcomes: [{ impact: 'Medium', outcome: 'The Developer repeated the answer.', reason: 'The work needed another turn.' }],
      causes: ['twice'],
      change: 'Check the step before you continue.',
    },
  ],
  notProposed: [],
});

test('[R58-51] a matching setup entry returns a not-recurring Cause to watching and confirms it at 2 Observations', (t) => {
  const f = fixture(t, notRecurringRecord());
  const res = f.setupDraft(matchingFindings());

  assert.equal(res.status, 0, `setup-draft failed: ${res.text}`);
  assert.ok(existsSync(res.draftFile), `no setup-draft.json: ${res.text}`);
  assert.ok(
    res.lines.includes('- C04 dismissed -> confirmed (2 Observations)'),
    `missing line: - C04 dismissed -> confirmed (2 Observations)\n${res.lines.join('\n')}`,
  );
  const c = JSON.parse(readFileSync(res.draftFile, 'utf8')).record.causes.find((x) => x.id === 'C04');
  assert.equal(c.state, 'confirmed');
  assert.equal(c.dismissed, null);
  assert.deepEqual(c.observations, ['O13', 'O14']);
});
