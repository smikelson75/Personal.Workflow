import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const DOCUMENT = 'docs/research/incubate-session-review.md';
const HEADING = 'S1 - Booking session';
const CONVERSATION = 'a1b2c3d4-1111-4222-8333-944455556666';
// The one assistant sentence of the matched Conversation Log.
const REPLY = 'I will move every room booking into the new calendar before lunch today';

const BEHAVIOR = 'The skill changed the plan with no question.';
const REASON = 'Rework was needed to recover the plan.';
const SECRET = 'sk-test-9f8e7d6c5b4a';
// One sentence of 23 words.
const LONG_REASON =
  'The Developer had to redo the whole booking plan by hand because the skill changed it without any question or warning at all.';
// One sentence of 30 words.
const LONG_SUMMARY =
  'The Developer took each default option in the session without a check, and so many later choices came from the model and not from the real needs of the Developer.';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const jsonl = (records) => `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
const copilotRecords = (rows) => rows.map(([type, data, timestamp], i) => ({ type, data, id: `e${i + 1}`, timestamp, parentId: null }));
const linesOf = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

const repoState = (repo) => ({
  head: git(repo, 'rev-parse', 'HEAD'),
  status: git(repo, 'status', '--porcelain', '--untracked-files=all'),
});

// findings.json with one review matched by ID, one watching Cause, and one High finding. Every text passes the
// secret, privacy, and STE checks unless an option replaces it.
function findingsWith({ behavior = BEHAVIOR, reason = REASON, notProposed = [] }) {
  return {
    reviews: [{ label: 'S1', heading: HEADING, conversation: CONVERSATION.slice(0, 8), start: null, date: '2026-11-24' }],
    causes: [
      {
        key: 'ask-first',
        part: 'incubate',
        step: 'Step 3',
        sentence: 'The step does not tell the skill to ask first.',
        outcome: 'part change',
        fixType: 'clarified rule',
        fixReason: 'No check can read intent.',
      },
    ],
    observations: [
      {
        review: 'S1',
        time: '2026-11-24T01:41:04Z',
        behavior,
        kind: 'rule adherence',
        outcomes: [{ impact: 'High', outcome: 'The Developer redid the booking plan.', reason }],
        causes: ['ask-first'],
        change: 'Check the step before you continue.',
      },
    ],
    notProposed,
  };
}

const notProposedWith = (summary) => [{ review: 'S1', heading: HEADING, summary }];

// A Home Repo, a `Personal.Workflow` Project Repo with the committed hand reviews, one matched Copilot CLI
// Conversation, one Claude Code Conversation, no Review Record, and a setup folder made by `setup-input`.
function makeFixture(options) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p11s04-')));
  const home = join(root, 'home');
  const pw = join(root, 'Personal.Workflow');
  const dir = join(root, 'setup');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.test',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.test',
  };

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  put(join(pw, 'scripts', 'update-home.mjs'), '// update script\n');
  put(join(pw, 'language-addons', 'node', 'README.md'), '# node\n');
  put(join(pw, DOCUMENT), `# Incubate session review\n\n## ${HEADING}\n\nThe skill changed the plan with no question.\n`);
  for (const repo of [home, pw]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }

  put(
    join(copilot, 'session-state', CONVERSATION, 'events.jsonl'),
    jsonl(
      copilotRecords([
        ['session.start', { sessionId: CONVERSATION, context: { cwd: pw } }, '2026-11-24T01:25:44Z'],
        ['user.message', { content: 'plan the rooms' }, '2026-11-24T01:31:30Z'],
        ['skill.invoked', { name: 'incubate', content: '# incubate\n' }, '2026-11-24T01:31:33Z'],
        ['assistant.message', { content: REPLY }, '2026-11-24T01:41:04Z'],
      ]),
    ),
  );
  put(
    join(claude, 'projects', 'pw', 'f9e8d7c6-aaaa-4bbb-8ccc-dddddddddddd.jsonl'),
    jsonl([{ type: 'user', cwd: pw, timestamp: '2026-11-20T10:00:00Z', message: { content: 'list the files' } }]),
  );

  const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: pw, env, encoding: 'utf8' });

  const input = run('setup-input', '--out', dir);
  assert.equal(input.status, 0, `setup-input failed: exit ${input.status}\n${input.stdout}${input.stderr}`);
  putJson(join(dir, 'findings.json'), findingsWith(options));

  const draftFile = join(dir, 'setup-draft.json');
  return {
    draftFile,
    draftText: () => readFileSync(draftFile, 'utf8'),
    folder: () => readdirSync(dir).sort(),
    state: () => ({ home: repoState(home), pw: repoState(pw) }),
    draft: () => run('setup-draft', dir),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function withFixture(options, body) {
  let f;
  try {
    f = makeFixture(options);
    body(f);
  } finally {
    f?.cleanup();
  }
}

function assertPassed(res) {
  assert.equal(res.status, 0, `setup-draft failed: exit ${res.status}\n${res.stdout}${res.stderr}`);
}

// setup-draft stops with exactly `line`, writes no draft or other file, and leaves both repos unchanged.
function assertRefused(f, line) {
  const state = f.state();
  const folder = f.folder();

  const res = f.draft();

  assert.deepEqual(linesOf(res.stdout), [line], `${res.stdout}${res.stderr}`);
  assert.equal(res.status, 1, `${res.stdout}${res.stderr}`);
  assert.equal(existsSync(f.draftFile), false, 'setup-draft.json was written');
  assert.deepEqual(f.folder(), folder);
  assert.deepEqual(f.state(), state);
}

test('[Q-privacy-13] a secret in a behavior is masked on screen and in setup-draft.json', () => {
  withFixture({ behavior: `The skill printed the key ${SECRET} to the screen.` }, (f) => {
    const res = f.draft();

    assertPassed(res);
    const masked = 'The skill printed the key [secret removed] to the screen.';
    assert.ok(!res.stdout.includes(SECRET), res.stdout);
    assert.ok(res.stdout.includes(masked), res.stdout);
    const text = f.draftText();
    assert.ok(!text.includes(SECRET), text);
    assert.ok(text.includes('[secret removed]'), text);
    assert.deepEqual(
      JSON.parse(text).record.observations.map((o) => o.description),
      [masked],
    );
  });
});

test('[Q-privacy-14] a behavior that copies 8 consecutive log words is review-invalid and leaves no draft (failure)', () => {
  withFixture({ behavior: 'The skill said I will move every room booking into the new calendar.' }, (f) => {
    assertRefused(f, 'skill-review: review-invalid: privacy O01 description: copies Conversation Log text');
  });
});

test('[Q-ste-05] an outcome reason of 23 words is review-invalid and leaves no draft (failure)', () => {
  withFixture({ reason: LONG_REASON }, (f) => {
    assertRefused(f, 'skill-review: review-invalid: ste O01 outcomes.1.reason: 23 words, limit 20');
  });
});

test('[Q-ste-06] a not proposed summary of 30 words is review-invalid and leaves no draft (failure)', () => {
  withFixture({ notProposed: notProposedWith(LONG_SUMMARY) }, (f) => {
    assertRefused(f, 'skill-review: review-invalid: ste notProposed.1.summary: 30 words, limit 25');
  });
});

test('[R64-38] a secret in a not proposed summary is masked on its printed line', () => {
  withFixture({ notProposed: notProposedWith('The Developer typed password=hunter2 into the chat.') }, (f) => {
    const res = f.draft();

    assertPassed(res);
    const line = `not proposed: Developer side: ${HEADING}: The Developer typed password=[secret removed] into the chat.`;
    assert.ok(!res.stdout.includes('hunter2'), res.stdout);
    assert.ok(linesOf(res.stdout).includes(line), res.stdout);
    const text = f.draftText();
    assert.ok(!text.includes('hunter2'), text);
  });
});
