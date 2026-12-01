import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
// `<N>`: a sentence in the Conversation Log.
const N = 'The scheduler must keep every saved booking when the weekly import runs again.';
// Copies the 8 consecutive words "keep every saved booking when the weekly import" of <N>.
const COPIES_8 = 'The skill dropped this need: keep every saved booking when the weekly import.';
// Copies only the 7 consecutive words "keep every saved booking when the weekly" of <N>.
const COPIES_7 = 'The skill dropped this need: keep every saved booking when the weekly sync.';
const REWRITTEN = 'The skill dropped the rule about saved bookings.';
const LOG_ONLY = 'Xk29QmLp83Zt';
const MODEL = 'claude-sonnet-5-5';
const ARTIFACT = '.workflow/sessions/context-1.md';
const DRAFTS = ['summary-draft.md', 'review-draft.json', 'ledger-draft.md'];
const LOCKED = ['locked-report.md', 'locked-report.json'];
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
const NEW = { match: 'new', outcome: 'part change', ...FIX };
const TRACE = { part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' };

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// Every file under `dir` (git internals left out) as relative path -> base64 content.
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll('\\', '/')] = readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

// One valid What-went-wrong entry with a health kind, traced to one Cause.
function entry({ impact = 'High', cause = TRACE } = {}) {
  return {
    behavior: 'The skill rewrote the file.',
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [cause],
    area: [],
    change: 'Ask before rewriting.',
    kind: 'token cost',
  };
}

// A requirements miss: it has no Cause, so its Observation description shows in the Review Record view.
function miss(behavior) {
  const { kind, ...rest } = entry();
  return { ...rest, behavior, causes: [], area: ['5: inputs'], missLabel: 'requirements miss', handoff: ARTIFACT };
}

// `<F>`: <home> with a format 2 record, <proj> folder `Sched`, and an input folder locked by the real `lock`
// command for Copilot Conversation `conv-1`, with an empty Recheck and a matches.json.
function makeFixture({ wrong, matches = {}, record = {} }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s09-')));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');

  put(join(home, '.claude', 'skills', 'incubate', 'SKILL.md'), '# incubate\n');
  putJson(join(home, 'skill-review', 'review-record.json'), {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [],
    causes: [],
    installs: [],
    nextObservation: 1,
    nextCause: 1,
    ...record,
  });
  put(join(proj, 'README.md'), 'proj\n');
  for (const repo of [home, proj]) {
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'core.autocrlf', 'false');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  }
  mkdirSync(copilot, { recursive: true });
  mkdirSync(claude, { recursive: true });

  const log = join(root, 'log', 'events.jsonl');
  const rows = [
    ['session.start', { sessionId: 'conv-1', selectedModel: MODEL, context: { cwd: proj } }, '2026-11-29T09:14:00Z'],
    ['user.message', { content: USER_TEXT }, '2026-11-29T09:14:03Z'],
    ['skill.invoked', { name: 'incubate', content: '# incubate\n' }, '2026-11-29T09:14:05Z'],
    ['assistant.message', { content: ASSISTANT_TEXT }, '2026-11-29T09:15:10Z'],
    ['assistant.message', { content: N }, '2026-11-29T09:16:00Z'],
    ['assistant.message', { content: `The build key ${LOG_ONLY} failed today.` }, '2026-11-29T09:17:00Z'],
  ];
  put(
    log,
    `${rows.map(([type, data, timestamp], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp, parentId: null })).join('\n')}\n`,
  );
  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: '0123456789abcdef0123456789abcdef01234567' }],
  });
  put(join(dir, 'areas.md'), `## ${ARTIFACT}\n\n- 5: inputs\n`);
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(dir, 'report.json'), { wentWrong: wrong, wentWell: [], notChecked: [], verdict: 'The review is complete.' });

  const env = {
    ...process.env,
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
  };
  const cli = (command) => {
    const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: proj, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };

  const locked = cli('lock');
  assert.equal(locked.status, 0, `fixture lock failed: ${locked.output}`);
  putJson(join(dir, 'recheck-questions.json'), { asked: [], notAsked: [] });
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });

  const read = (name) => readFileSync(join(dir, name), 'utf8');
  return {
    home,
    dir,
    read,
    review: () => cli('observation-review'),
    draftRecord: () => JSON.parse(read('review-draft.json')).record,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function withFixture(options, body) {
  const f = makeFixture(options);
  try {
    body(f);
  } finally {
    f.cleanup();
  }
}

// Runs observation-review and asserts it fails with exit 1, writes no draft file, and changes neither the
// locked files nor <home>. Returns the stdout lines.
function failedReview(f) {
  const home = snapshot(f.home);
  const locked = LOCKED.map(f.read);
  const res = f.review();
  assert.equal(res.status, 1, res.output);
  for (const name of DRAFTS) assert.ok(!existsSync(join(f.dir, name)), `${name} must not exist\n${res.output}`);
  assert.deepEqual(LOCKED.map(f.read), locked);
  assert.deepEqual(snapshot(f.home), home);
  return res.lines;
}

function passedReview(f) {
  const res = f.review();
  assert.equal(res.status, 0, res.output);
  for (const name of DRAFTS) assert.ok(existsSync(join(f.dir, name)), `${name} must exist\n${res.output}`);
  return res;
}

test('[Q-privacy-01] a description copying 8 consecutive log words is review-invalid and writes no draft', () => {
  withFixture({ wrong: [miss(COPIES_8)] }, (f) => {
    assert.deepEqual(failedReview(f), [
      'skill-review: review-invalid: privacy O01 description: copies Conversation Log text',
    ]);
  });
});

test('[Q-privacy-02] a description copying only 7 consecutive log words passes', () => {
  withFixture({ wrong: [miss(COPIES_7)] }, (f) => {
    passedReview(f);
    assert.equal(f.draftRecord().observations[0].description, COPIES_7);
    assert.ok(f.read('ledger-draft.md').includes(COPIES_7), f.read('ledger-draft.md'));
  });
});

test('[Q-privacy-03] rewrites.json replaces the copied record text and leaves the locked sections unchanged', () => {
  withFixture({ wrong: [miss(COPIES_8)] }, (f) => {
    const locked = LOCKED.map(f.read);
    putJson(join(f.dir, 'rewrites.json'), { rewrites: [{ from: COPIES_8, to: REWRITTEN }] });
    passedReview(f);

    assert.equal(f.draftRecord().observations[0].description, REWRITTEN);
    assert.ok(!f.read('review-draft.json').includes(COPIES_8), f.read('review-draft.json'));
    const view = f.read('ledger-draft.md');
    assert.ok(view.includes(REWRITTEN), view);
    assert.ok(!view.includes(COPIES_8), view);

    assert.deepEqual(LOCKED.map(f.read), locked);
    const summary = f.read('summary-draft.md').split('\n').filter((l) => !/^\s*- Ran on: /.test(l)).join('\n');
    assert.ok(summary.includes(locked[0]), summary);
  });
});

test('[Q-privacy-04] a Cause sentence holding a secret-shaped string from the log is review-invalid', () => {
  const sentence = `The step repeats ${LOG_ONLY} in its notes.`;
  withFixture({ wrong: [entry({ cause: { ...TRACE, sentence } })], matches: { 'W1.1': NEW } }, (f) => {
    const lines = failedReview(f);
    assert.equal(lines.length, 1, lines.join('\n'));
    assert.match(lines[0], /^skill-review: review-invalid: privacy C01 description: \S/);
  });
});

test('[Q-privacy-05] a dismissal name that the log also holds passes', () => {
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
    const dismiss = { reason: 'model habit', name: MODEL };
    putJson(join(f.dir, 'changes.json'), { observations: { W1: { causes: [{ ...NEW, ...TRACE, dismiss }] } } });
    passedReview(f);

    const cause = f.draftRecord().causes.find((c) => c.id === 'C01');
    assert.equal(cause.state, 'dismissed');
    assert.deepEqual(cause.dismissed, dismiss);
    const view = f.read('ledger-draft.md');
    assert.ok(view.includes(`State: dismissed (model habit, ${MODEL})`), view);
  });
});

test('[Q-privacy-07] an untouched stored Cause that copies 8 consecutive log words passes', () => {
  const at = '2026-11-27T10:00:00.000Z';
  // Its Part is not the reviewed skill, so no Recheck asks it and this review leaves it untouched.
  const cause = {
    id: 'C01',
    part: 'user-interaction.md',
    step: 'Checkpoints',
    description: COPIES_8,
    state: 'watching',
    impact: 'Medium',
    observations: ['O01'],
    outcome: 'part change',
    outcomeReason: null,
    fixType: null,
    fixReason: null,
    dismissed: null,
    answers: [{ conversation: 'Copilot CLI:conv-0', answer: 'seen', at }],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
  const observation = {
    id: 'O01',
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-0',
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: 'The skill replaced the layout without a question.',
    outcomes: [{ impact: 'Medium', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
    impact: 'Medium',
    kind: 'token cost',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: ['C01'],
    recordedAt: at,
  };
  const record = {
    deep: { incubate: { 'Copilot CLI:conv-0': { date: '2026-11-27', path: null } } },
    observations: [observation],
    causes: [cause],
    nextObservation: 2,
    nextCause: 2,
  };
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW }, record }, (f) => {
    passedReview(f);
    assert.deepEqual(f.draftRecord().causes.find((c) => c.id === 'C01'), cause);
    const view = f.read('ledger-draft.md');
    assert.ok(view.includes(COPIES_8), view);
  });
});

test('[R64-22] a secret in a matches.json fixReason is masked in the draft record and the view', () => {
  const fixReason = 'The old note read token=abcd1234efgh5678 for the check.';
  const masked = 'The old note read token=[secret removed] for the check.';
  // Critical confirms the new Cause at once, so the view shows its Fix reason.
  withFixture({ wrong: [entry({ impact: 'Critical' })], matches: { 'W1.1': { ...NEW, fixReason } } }, (f) => {
    passedReview(f);
    assert.equal(f.draftRecord().causes[0].fixReason, masked);
    for (const name of ['review-draft.json', 'ledger-draft.md']) {
      const text = f.read(name);
      assert.ok(text.includes('token=[secret removed]'), `${name}\n${text}`);
      assert.ok(!text.includes('abcd1234efgh5678'), `${name}\n${text}`);
    }
  });
});

test('[R64-23] a secret in a changes.json reason is in no other file of the input folder', () => {
  const secret = 'ghp_abcdefgh12345678';
  const line = 'W1 outcome 1 Impact High -> Medium - Old key [secret removed] was shown.';
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
    putJson(join(f.dir, 'changes.json'), {
      observations: { W1: { outcomes: { 1: 'Medium' }, reason: `Old key ${secret} was shown.` } },
    });
    passedReview(f);

    const holding = Object.entries(snapshot(f.dir))
      .filter(([, content]) => Buffer.from(content, 'base64').toString('utf8').includes(secret))
      .map(([name]) => name);
    assert.deepEqual(holding, ['changes.json']);
    const draft = JSON.parse(f.read('review-draft.json'));
    assert.ok(draft.changes.includes(line), draft.changes.join('\n'));
    const summary = f.read('summary-draft.md');
    assert.ok(summary.split(/\r?\n/).includes(`- Developer: ${line}`), summary);
  });
});

test('[R64-24] a rewrites.json that is not JSON or not a list of from and to strings is review-invalid', () => {
  const bad = [
    'not json {',
    JSON.stringify({ rewrites: 'none' }),
    JSON.stringify({ rewrites: { from: 'a', to: 'b' } }),
    JSON.stringify({ rewrites: ['a'] }),
    JSON.stringify({ rewrites: [{ from: 'The skill rewrote the file.' }] }),
    JSON.stringify({ rewrites: [{ to: 'The skill changed the file.' }] }),
    JSON.stringify({ rewrites: [{ from: 'The skill rewrote the file.', to: 7 }] }),
  ];
  for (const text of bad) {
    withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
      put(join(f.dir, 'rewrites.json'), `${text}\n`);
      const lines = failedReview(f);
      assert.equal(lines.length, 1, `${text}\n${lines.join('\n')}`);
      assert.match(lines[0], /^skill-review: review-invalid: rewrites\.json: \S/, text);
    });
  }
});
