import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const ASSISTANT_TEXT = 'I will rewrite the file now';
const SECRET = 'abc123xyz';
const SECRET_TEXT = `I will call it with token=${SECRET} today`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');

function jsonl(records) {
  return records.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

const slashes = (s) => s.replaceAll('\\', '/');

function observation(id, causeId, impact) {
  return {
    id,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: `earlier-${id}`,
    time: '10:00:00',
    position: 1,
    agentLog: null,
    description: 'The skill skipped a step.',
    outcomes: [{ impact, outcome: 'The Developer redid the work.', reason: 'The step was skipped.' }],
    impact,
    kind: 'rule adherence',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [causeId],
    recordedAt: '2026-11-20T10:00:00.000Z',
  };
}

function cause(id, step, state, impact, observationId) {
  const confirmed = state === 'confirmed';
  return {
    id,
    part: 'incubate',
    step,
    description: `The skill does not say what to do in ${step}.`,
    state,
    impact,
    observations: [observationId],
    outcome: 'part change',
    outcomeReason: null,
    fixType: confirmed ? 'clarified rule' : null,
    fixReason: confirmed ? 'No check can read intent.' : null,
    dismissed: null,
    answers: [{ conversation: `Copilot CLI:earlier-${observationId}`, answer: 'seen', at: '2026-11-20T10:00:00.000Z' }],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
  };
}

// incubate has C10 and C12 watching and C11 confirmed.
function reviewRecord() {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [
      observation('O01', 'C10', 'Medium'),
      observation('O02', 'C11', 'Critical'),
      observation('O03', 'C12', 'Medium'),
    ],
    causes: [
      cause('C10', 'Step 1', 'watching', 'Medium', 'O01'),
      cause('C11', 'Step 2', 'confirmed', 'Critical', 'O02'),
      cause('C12', 'Step 4', 'watching', 'Medium', 'O03'),
    ],
    installs: [],
    nextObservation: 4,
    nextCause: 13,
  };
}

const report = () => ({
  wentWrong: [
    {
      behavior: 'The skill rewrote the file.',
      outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost.' }],
      quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
      rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
      extraSpend: null,
      kind: 'rule adherence',
      causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
      area: [],
      change: 'Ask before rewriting.',
    },
  ],
  wentWell: [],
  notChecked: [],
  verdict: 'One problem found.',
});

const OUTCOME = { impact: 'Medium', outcome: 'The Developer answered one more question.', reason: 'The extra turn costs the Developer time.' };

function seen(id, over = {}) {
  return {
    id,
    answer: 'seen',
    quote: { time: '09:15:10', text: ASSISTANT_TEXT },
    outcome: { ...OUTCOME },
    extraSpend: null,
    ...over,
  };
}

const no = (id) => ({ id, answer: 'no' });

// Every file under `dir` as relative path -> content (base64), to show that nothing changed.
function snapshot(dir) {
  const out = {};
  const walk = (sub) => {
    for (const entry of readdirSync(join(dir, sub), { withFileTypes: true })) {
      const rel = sub ? `${sub}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(rel);
      else out[rel] = readFileSync(join(dir, rel)).toString('base64');
    }
  };
  walk('');
  return out;
}

// Builds <home> and an incubate input folder, then runs the real `lock` and `recheck` commands.
function makeFixture() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s05-')));
  const home = join(root, 'home');
  const dir = join(root, 'input');
  const proj = join(root, 'Sched');
  const log = join(root, 'log', 'events.jsonl');
  mkdirSync(proj, { recursive: true });
  putJson(join(home, 'skill-review', 'review-record.json'), reviewRecord());
  put(
    log,
    jsonl([
      { type: 'session.start', data: { sessionId: 'conv-1', context: { cwd: proj } }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
      { type: 'user.message', data: { content: 'please keep the old layout' }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
      { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
      { type: 'assistant.message', data: { content: SECRET_TEXT }, id: 'e4', timestamp: '2026-11-29T09:17:30Z', parentId: null },
    ]),
  );
  putJson(join(dir, 'meta.json'), {
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [],
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# incubate\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  putJson(join(dir, 'report.json'), report());

  const cli = (command, { workflowHome = home } = {}) => {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([k]) => !/^(WORKFLOW_HOME$|SKILL_REVIEW_)/i.test(k)),
    );
    env.TZ = 'UTC';
    env.SKILL_REVIEW_NOW = '2026-11-29T10:00:00Z';
    env.SKILL_REVIEW_COPILOT_HOME = join(root, 'copilot-home');
    env.SKILL_REVIEW_CLAUDE_HOME = join(root, 'claude-home');
    if (workflowHome !== null) env.WORKFLOW_HOME = workflowHome;
    const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: proj, env, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      stdout,
      stderr: res.stderr ?? '',
      lines: stdout.split(/\r?\n/).filter((l) => l !== '').map(slashes),
    };
  };

  const f = {
    root,
    home,
    dir,
    cli,
    lockedFile: join(dir, 'locked-recheck.json'),
    lockedLine: `skill-review: recheck locked: ${slashes(join(dir, 'locked-recheck.json'))}`,
    answers(list) {
      putJson(join(dir, 'recheck-answers.json'), { answers: list });
    },
    recheckLock: (options) => cli('recheck-lock', options),
    locked: () => JSON.parse(readFileSync(join(dir, 'locked-recheck.json'), 'utf8')),
  };
  return f;
}

function run(body) {
  const f = makeFixture();
  try {
    const locked = f.cli('lock');
    assert.equal(locked.status, 0, `setup: lock exits 0: ${locked.stdout}${locked.stderr}`);
    const asked = f.cli('recheck');
    assert.equal(asked.status, 0, `setup: recheck exits 0: ${asked.stdout}${asked.stderr}`);
    assert.ok(asked.lines.includes('asked: C10, C12'), `setup: recheck asks C10 and C12: ${asked.stdout}`);
    body(f);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
}

function succeeds(res, expected) {
  assert.deepEqual(res.lines, expected, `stdout of recheck-lock: ${res.stdout}${res.stderr}`);
  assert.equal(res.status, 0);
}

// A failed run prints one line, exits 1, and writes no file.
function fails(f, line, options) {
  const before = snapshot(f.dir);
  const res = f.recheckLock(options);
  assert.deepEqual(res.lines, [line], `stdout of recheck-lock: ${res.stdout}${res.stderr}`);
  assert.equal(res.status, 1);
  assert.deepEqual(snapshot(f.dir), before);
}

function answerOf(json, id) {
  const found = json.answers.find((a) => a.id === id);
  assert.ok(found, `locked-recheck.json holds an answer for ${id}`);
  return found;
}

test('[R76-12] seen and no answers lock in asked order and leave the locked report unchanged', () => {
  run((f) => {
    const md = readFileSync(join(f.dir, 'locked-report.md'));
    const json = readFileSync(join(f.dir, 'locked-report.json'));
    const home = snapshot(f.home);
    f.answers([no('C12'), seen('C10')]);
    succeeds(f.recheckLock(), [f.lockedLine, 'C10: seen', 'C12: no']);
    const locked = f.locked();
    assert.deepEqual(locked.answers.map((a) => a.id), ['C10', 'C12']);
    const c10 = answerOf(locked, 'C10');
    assert.equal(c10.answer, 'seen');
    assert.equal(c10.effective, 'seen');
    assert.deepEqual(c10.quote, { time: '09:15:10', text: ASSISTANT_TEXT });
    assert.deepEqual(c10.outcome, OUTCOME);
    assert.equal(c10.impact, 'Medium');
    assert.deepEqual(answerOf(locked, 'C12'), {
      id: 'C12',
      answer: 'no',
      effective: 'no',
      quote: null,
      outcome: null,
      extraSpend: null,
      impact: null,
    });
    assert.deepEqual(locked.notices, []);
    assert.ok(readFileSync(join(f.dir, 'locked-report.md')).equals(md), 'locked-report.md is byte-identical');
    assert.ok(readFileSync(join(f.dir, 'locked-report.json')).equals(json), 'locked-report.json is byte-identical');
    assert.deepEqual(snapshot(f.home), home);
  });
});

test('[R76-13] a seen answer with an unfound quote prints a notice and counts as no', () => {
  run((f) => {
    f.answers([no('C10'), seen('C12', { quote: { time: '09:15:10', text: 'I never said that' } })]);
    succeeds(f.recheckLock(), [f.lockedLine, 'notice: quote-not-found: C12 09:15:10', 'C10: no', 'C12: no']);
    const locked = f.locked();
    const c12 = answerOf(locked, 'C12');
    assert.equal(c12.answer, 'seen');
    assert.equal(c12.effective, 'no');
    assert.deepEqual(locked.notices, ['notice: quote-not-found: C12 09:15:10']);
  });
});

test('[R76-14] a partial answer with a found quote counts as partial', () => {
  run((f) => {
    f.answers([seen('C10', { answer: 'partial' }), no('C12')]);
    succeeds(f.recheckLock(), [f.lockedLine, 'C10: partial', 'C12: no']);
    const c10 = answerOf(f.locked(), 'C10');
    assert.equal(c10.answer, 'partial');
    assert.equal(c10.effective, 'partial');
  });
});

test('[R76-15] a missing answer for an asked Cause fails and locks nothing', () => {
  run((f) => {
    f.answers([seen('C10')]);
    fails(f, 'skill-review: report-invalid: answers: C12 missing');
    assert.equal(existsSync(f.lockedFile), false);
  });
});

test('[R76-16] a second recheck-lock with changed answers fails and keeps the locked file', () => {
  run((f) => {
    f.answers([seen('C10'), no('C12')]);
    succeeds(f.recheckLock(), [f.lockedLine, 'C10: seen', 'C12: no']);
    const bytes = readFileSync(f.lockedFile);
    f.answers([no('C10'), seen('C12')]);
    fails(f, `skill-review failed: already-locked: ${slashes(f.lockedFile)}`);
    assert.ok(readFileSync(f.lockedFile).equals(bytes), 'locked-recheck.json is byte-identical');
  });
});

test('[R76-17] a seen answer without an outcome is an invalid report', () => {
  run((f) => {
    const first = seen('C10');
    delete first.outcome;
    f.answers([first, no('C12')]);
    fails(f, 'skill-review: report-invalid: answers[0].outcome.impact: unknown Impact');
    assert.equal(existsSync(f.lockedFile), false);
  });
});

test('[R64-16] a secret in a Recheck quote is removed from every output', () => {
  run((f) => {
    f.answers([seen('C10', { quote: { time: '09:17:30', text: SECRET_TEXT } }), no('C12')]);
    const res = f.recheckLock();
    succeeds(res, [f.lockedLine, 'notice: secret-removed: 1 quotes', 'C10: seen', 'C12: no']);
    const text = readFileSync(f.lockedFile, 'utf8');
    assert.ok(text.includes('token=[secret removed]'), `locked-recheck.json holds the mask\n${text}`);
    assert.deepEqual(f.locked().notices, ['notice: secret-removed: 1 quotes']);
    assert.ok(!res.stdout.includes(SECRET), 'stdout holds no secret');
    assert.ok(!res.stderr.includes(SECRET), 'stderr holds no secret');
    // recheck-answers.json is the reviewer's input; every other file in the folder is output or setup.
    for (const [name, content] of Object.entries(snapshot(f.dir))) {
      if (name === 'recheck-answers.json') continue;
      assert.ok(!Buffer.from(content, 'base64').toString('utf8').includes(SECRET), `${name} holds no secret`);
    }
  });
});

test('[R82-06] 1,520 AIU of extra spend raises a Medium answer to Critical', () => {
  run((f) => {
    f.answers([seen('C10', { extraSpend: { aiu: 1520 } }), no('C12')]);
    succeeds(f.recheckLock(), [f.lockedLine, 'C10: seen', 'C12: no']);
    const c10 = answerOf(f.locked(), 'C10');
    assert.equal(c10.impact, 'Critical');
    assert.equal(c10.extraSpend, '1,520 AIU');
  });
});

test('[R52-34] without recheck-answers.json the review fails', () => {
  run((f) => {
    fails(f, 'skill-review failed: review-failed: recheck-answers.json missing');
    assert.equal(existsSync(f.lockedFile), false);
  });
});

test('[R67-11] recheck-lock without WORKFLOW_HOME needs the Home layout', () => {
  run((f) => {
    f.answers([seen('C10'), no('C12')]);
    fails(f, 'skill-review failed: home-layout-required: start the Harness with the Launch Script', { workflowHome: null });
    assert.equal(existsSync(f.lockedFile), false);
  });
});
