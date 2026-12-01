import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
// A later day than the Conversation start, so a date taken from `now` is distinct from the start date.
const NOW = '2026-12-01T12:00:00Z';
const STORED_AT = '2026-11-27T10:00:00.000Z';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const USER_TEXT = 'please keep the old layout';
const BEHAVIOR = 'The skill rewrote the file.';
const HOME_REQUIRED = 'skill-review failed: home-layout-required: start the Harness with the Launch Script';
const FIX = { fixType: 'clarified rule', fixReason: 'No check can read intent.' };
const NEW = { match: 'new', outcome: 'part change', ...FIX };
// The reviewed skill is never `user-interaction.md`, so a stored Cause in this Part is not asked at a Recheck.
const TRACE = { part: 'user-interaction.md', step: 'Checkpoints', sentence: 'The step does not say to keep the layout.' };
const NEW_TRACE = { part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' };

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

const outcome = (impact) => ({ impact, outcome: 'The Developer redid the work.', reason: 'The layout was lost.' });

// One valid What-went-wrong entry with a health kind.
function entry({ impact = 'High', behavior = BEHAVIOR, cause = NEW_TRACE } = {}) {
  return {
    behavior,
    outcomes: [outcome(impact)],
    quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
    rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
    extraSpend: null,
    causes: [cause],
    area: [],
    change: 'Ask before rewriting.',
    kind: 'token cost',
  };
}

function storedObservation(id, causeId, { impact = 'Medium', conversation = 'conv-0' } = {}) {
  return {
    id,
    skill: 'incubate',
    harness: 'Copilot CLI',
    conversation,
    time: '10:00:00',
    position: 3,
    agentLog: null,
    description: 'The skill replaced the layout without a question.',
    outcomes: [outcome(impact)],
    impact,
    kind: 'token cost',
    missLabel: null,
    efficiency: null,
    side: null,
    handoff: null,
    askingSkill: null,
    area: [],
    causes: [causeId],
    recordedAt: STORED_AT,
  };
}

function storedCause(fields = {}) {
  return {
    id: 'C04',
    part: TRACE.part,
    step: TRACE.step,
    description: TRACE.sentence,
    state: 'watching',
    impact: null,
    observations: [],
    outcome: 'part change',
    outcomeReason: null,
    fixType: null,
    fixReason: null,
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: null,
    follows: null,
    ...fields,
  };
}

const answered = (conversation, answer) => ({ conversation: `Copilot CLI:${conversation}`, answer, at: STORED_AT });

function reviewRecord(fields = {}) {
  return { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs: [], nextObservation: 1, nextCause: 1, ...fields };
}

// A record holding C04 with one stored Observation O01.
function recordWithC04(causeFields = {}) {
  return reviewRecord({
    deep: { incubate: { 'Copilot CLI:conv-0': { date: '2026-11-27', path: null } } },
    observations: [storedObservation('O01', 'C04')],
    causes: [storedCause({ impact: 'Medium', observations: ['O01'], answers: [answered('conv-0', 'seen')], ...causeFields })],
    nextObservation: 2,
    nextCause: 5,
  });
}

// Builds <home>, <proj>, and an input folder, locks it with the real `lock` command, and hand-writes
// recheck-questions.json and matches.json.
function makeFixture({ record = reviewRecord(), wrong = [], matches = {}, skill = 'incubate', handoffs = [] } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s06-')));
  const home = join(root, 'home');
  const proj = join(root, 'Sched');
  const dir = join(root, 'input');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');
  const recordFile = join(home, 'skill-review', 'review-record.json');
  const draftFile = join(dir, 'review-draft.json');

  put(join(home, '.claude', 'skills', skill, 'SKILL.md'), `# ${skill}\n`);
  putJson(recordFile, record);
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
  put(
    log,
    [
      { type: 'session.start', data: { sessionId: 'conv-1' }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
      { type: 'user.message', data: { content: USER_TEXT }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
      { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
    ]
      .map((r) => JSON.stringify(r))
      .join('\n') + '\n',
  );
  putJson(join(dir, 'meta.json'), {
    skill,
    harness: 'Copilot CLI',
    conversation: 'conv-1',
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs,
  });
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), `# ${skill}\n`);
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
  const cli = (command, childEnv) => {
    const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: proj, env: childEnv, encoding: 'utf8' });
    const stdout = res.stdout ?? '';
    return {
      status: res.status,
      lines: stdout.split(/\r?\n/).filter((l) => l !== ''),
      output: `exit ${res.status}\n${stdout}${res.stderr ?? ''}`,
    };
  };

  const locked = cli('lock', env);
  assert.equal(locked.status, 0, `fixture lock failed: ${locked.output}`);
  putJson(join(dir, 'recheck-questions.json'), { asked: [], notAsked: [] });
  putJson(join(dir, 'matches.json'), { causes: matches, gaps: {} });

  return {
    root,
    home,
    proj,
    dir,
    recordFile,
    draftFile,
    review({ dropHome = false } = {}) {
      const childEnv = { ...env };
      if (dropHome) delete childEnv.WORKFLOW_HOME;
      return cli('observation-review', childEnv);
    },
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

// Runs the command, requires success, and returns {res, draft}.
function succeed(f) {
  const res = f.review();
  assert.equal(res.status, 0, res.output);
  assert.ok(existsSync(f.draftFile), `no review-draft.json: ${res.output}`);
  return { res, draft: JSON.parse(readFileSync(f.draftFile, 'utf8')) };
}

// Runs the command and requires the failure line, exit 1, no draft, and no other change to any file.
function fails(f, line, options) {
  const input = snapshot(f.dir);
  const home = snapshot(f.home);
  delete input['review-draft.json'];
  const res = f.review(options);
  const norm = (s) => s.replaceAll('\\', '/');
  assert.ok(res.lines.map(norm).includes(norm(line)), `missing "${line}": ${res.output}`);
  assert.equal(res.status, 1, res.output);
  assert.equal(existsSync(f.draftFile), false, 'a failed run must leave no review-draft.json');
  assert.deepEqual(snapshot(f.dir), input);
  assert.deepEqual(snapshot(f.home), home);
}

function hasLine(res, line) {
  assert.ok(res.lines.includes(line), `missing "${line}": ${res.output}`);
}

function causeOf(draft, id) {
  const cause = draft.record.causes.find((c) => c.id === id);
  assert.ok(cause, `no Cause ${id} in the draft record`);
  return cause;
}

function observationOf(draft, id) {
  const observation = draft.record.observations.find((o) => o.id === id);
  assert.ok(observation, `no Observation ${id} in the draft record`);
  return observation;
}

function assertFields(actual, expected) {
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(actual[key], value, `field ${key}`);
}

// `value` is an ISO date-time naming the SKILL_REVIEW_NOW instant.
function assertIsoNow(value) {
  assert.match(String(value), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);
  assert.equal(Date.parse(value), Date.parse(NOW));
}

// The `Causes` section, which ends before `Handoffs reviewed`, holds the state line.
function hasCauseState(res, line) {
  const from = res.lines.indexOf('Causes');
  const to = res.lines.indexOf('Handoffs reviewed');
  assert.ok(from >= 0 && to > from, `no Causes section before Handoffs reviewed: ${res.output}`);
  assert.ok(res.lines.slice(from + 1, to).includes(line), `Causes lacks "${line}": ${res.output}`);
}

test('[R58-28] a Critical Observation matched new makes a confirmed Cause', () => {
  withFixture({ wrong: [entry({ impact: 'Critical' })], matches: { 'W1.1': NEW } }, (f) => {
    const { res, draft } = succeed(f);
    hasLine(res, '- W1.1 new -> confirmed (Critical)');
    assert.equal(draft.record.causes.length, 1);
    assertFields(causeOf(draft, 'C01'), {
      part: NEW_TRACE.part,
      step: NEW_TRACE.step,
      description: NEW_TRACE.sentence,
      state: 'confirmed',
      impact: 'Critical',
      observations: ['O01'],
      outcome: 'part change',
      outcomeReason: null,
      fixType: FIX.fixType,
      fixReason: FIX.fixReason,
      dismissed: null,
      changeCommit: null,
      trackerCommitAt: null,
      confidence: null,
      chances: [],
      fixes: [],
      gapArea: null,
      follows: null,
    });
    assert.ok(Array.isArray(causeOf(draft, 'C01').answers), 'answers must be a list');
    assertFields(observationOf(draft, 'O01'), {
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: 'conv-1',
      time: '09:15:10',
      description: BEHAVIOR,
      outcomes: [outcome('Critical')],
      impact: 'Critical',
      kind: 'token cost',
      missLabel: null,
      efficiency: null,
      side: null,
      handoff: null,
      askingSkill: null,
      area: [],
      causes: ['C01'],
    });
    assertIsoNow(observationOf(draft, 'O01').recordedAt);
    hasCauseState(res, '- W1.1 new -> confirmed (Critical)');
    assert.equal(draft.record.format, 2);
    assert.equal(draft.record.nextObservation, 2);
    assert.equal(draft.record.nextCause, 2);
    const shown = draft.causes.find((c) => c.id === 'C01');
    assert.ok(shown, 'draft causes must list C01');
    assertFields(shown, { ref: 'W1.1', before: 'new', after: 'confirmed', impact: 'Critical', count: 1 });
  });
});

test('[R58-29] a second Observation confirms a watching Cause, which keeps the highest Impact', () => {
  const options = {
    record: recordWithC04(),
    wrong: [entry({ impact: 'Low', cause: TRACE })],
    matches: { 'W1.1': { match: 'C04', ...FIX } },
  };
  withFixture(options, (f) => {
    const { res, draft } = succeed(f);
    hasLine(res, '- C04 watching -> confirmed (2 Observations)');
    assertFields(causeOf(draft, 'C04'), {
      state: 'confirmed',
      impact: 'Medium',
      observations: ['O01', 'O02'],
      fixType: FIX.fixType,
      fixReason: FIX.fixReason,
    });
    assert.equal(draft.record.causes.length, 1);
    assert.deepEqual(observationOf(draft, 'O02').causes, ['C04']);
    assert.equal(draft.record.nextObservation, 3);
    assert.equal(draft.record.nextCause, 5);
    const shown = draft.causes.find((c) => c.id === 'C04');
    assert.ok(shown, 'draft causes must list C04');
    assertFields(shown, { ref: 'C04', before: 'watching', after: 'confirmed', impact: 'Medium', count: 2 });
  });
});

test('[R58-30] one High Observation leaves a new Cause watching (boundary)', () => {
  withFixture({ wrong: [entry({ impact: 'High' })], matches: { 'W1.1': NEW } }, (f) => {
    const { res, draft } = succeed(f);
    hasLine(res, '- W1.1 new -> watching');
    assertFields(causeOf(draft, 'C01'), { state: 'watching', impact: 'High', observations: ['O01'] });
  });
});

test('[R58-31] one review counts only the first Observation in W order for a Cause', () => {
  const options = {
    record: recordWithC04(),
    // The High entry comes second in the report, so it is W1.
    wrong: [
      entry({ impact: 'Medium', behavior: 'The skill repeated the recap.', cause: TRACE }),
      entry({ impact: 'High', behavior: BEHAVIOR, cause: TRACE }),
    ],
    matches: { 'W1.1': { match: 'C04', ...FIX }, 'W2.1': { match: 'C04', ...FIX } },
  };
  withFixture(options, (f) => {
    const { res, draft } = succeed(f);
    assertFields(causeOf(draft, 'C04'), { state: 'confirmed', impact: 'High', observations: ['O01', 'O02'] });
    hasCauseState(res, '- C04 watching -> confirmed (2 Observations)');
    assert.deepEqual(draft.observations, [
      { label: 'W1', id: 'O02' },
      { label: 'W2', id: 'O03' },
    ]);
    assert.deepEqual(draft.record.observations.map((o) => o.id), ['O01', 'O02', 'O03']);
    assertFields(observationOf(draft, 'O02'), { description: BEHAVIOR, impact: 'High', causes: ['C04'] });
    assertFields(observationOf(draft, 'O03'), { description: 'The skill repeated the recap.', impact: 'Medium', causes: ['C04'] });
    assert.equal(draft.record.nextObservation, 4);
  });
});

test('[R58-32] a Cause dismissed for model habit stays dismissed and its count grows by 1', () => {
  const dismissed = { reason: 'model habit', name: 'gemini-3' };
  const options = {
    record: recordWithC04({ state: 'dismissed', dismissed }),
    wrong: [entry({ impact: 'High', cause: TRACE })],
    matches: { 'W1.1': { match: 'C04' } },
  };
  withFixture(options, (f) => {
    const { res, draft } = succeed(f);
    assertFields(causeOf(draft, 'C04'), { state: 'dismissed', dismissed, observations: ['O01', 'O02'], impact: 'High' });
    hasCauseState(res, '- C04 dismissed -> dismissed');
    assert.ok(!res.lines.some((l) => /^- C04 .*-> (watching|confirmed)/.test(l)), res.output);
  });
});

test('[R58-33] a Cause dismissed as not recurring is confirmed by its second Observation', () => {
  const options = {
    record: recordWithC04({
      state: 'dismissed',
      dismissed: { reason: 'not recurring', name: null },
      answers: [answered('conv-0', 'seen'), answered('conv-a', 'no'), answered('conv-b', 'no'), answered('conv-c', 'no')],
    }),
    wrong: [entry({ impact: 'High', cause: TRACE })],
    matches: { 'W1.1': { match: 'C04', ...FIX } },
  };
  withFixture(options, (f) => {
    const { res, draft } = succeed(f);
    hasLine(res, '- C04 dismissed -> confirmed (2 Observations)');
    assertFields(causeOf(draft, 'C04'), {
      state: 'confirmed',
      dismissed: null,
      observations: ['O01', 'O02'],
      impact: 'High',
      fixType: FIX.fixType,
      fixReason: FIX.fixReason,
    });
  });
});

test('[R58-34] two Observations matched to one new key make one new Cause with 1 Observation', () => {
  const second = { part: 'user-interaction.md', step: 'Recaps', sentence: 'The step does not limit the recap.' };
  const options = {
    // The High entry comes second in the report, so it is W1 and supplies the new Cause.
    wrong: [
      entry({ impact: 'Medium', behavior: 'The skill repeated the recap.', cause: second }),
      entry({ impact: 'High' }),
    ],
    matches: { 'W1.1': { ...NEW, match: 'new:a' }, 'W2.1': { match: 'new:a', outcome: 'Developer note' } },
  };
  withFixture(options, (f) => {
    const { draft } = succeed(f);
    assert.equal(draft.record.causes.length, 1);
    assertFields(causeOf(draft, 'C01'), {
      part: NEW_TRACE.part,
      step: NEW_TRACE.step,
      description: NEW_TRACE.sentence,
      outcome: 'part change',
      fixType: FIX.fixType,
      fixReason: FIX.fixReason,
      state: 'watching',
      impact: 'High',
      observations: ['O01'],
    });
    assert.equal(draft.record.observations.length, 2);
    assert.deepEqual(observationOf(draft, 'O01').causes, ['C01']);
    assert.deepEqual(observationOf(draft, 'O02').causes, ['C01']);
    assert.equal(draft.record.nextObservation, 3);
    assert.equal(draft.record.nextCause, 2);
  });
});

test('[R57-10] a part change Cause turning confirmed without a Fix type is rejected (failure)', () => {
  const matches = { 'W1.1': { match: 'new', outcome: 'part change', fixReason: FIX.fixReason } };
  withFixture({ wrong: [entry({ impact: 'Critical' })], matches }, (f) => {
    // A draft from an earlier run must not survive the failed run.
    putJson(f.draftFile, { stale: true });
    fails(f, 'skill-review: review-invalid: W1.1: part change needs Fix type and reason');
  });
});

test('[R57-11] a new Cause without an outcome is rejected (failure)', () => {
  const matches = { 'W1.1': { match: 'new', ...FIX } };
  withFixture({ wrong: [entry({ impact: 'High' })], matches }, (f) => {
    fails(f, 'skill-review: review-invalid: matches W1.1: new Cause needs outcome');
  });
});

test('[R57-12] a Critical Developer note Cause is confirmed without a Fix type', () => {
  const matches = { 'W1.1': { match: 'new', outcome: 'Developer note' } };
  withFixture({ wrong: [entry({ impact: 'Critical' })], matches }, (f) => {
    const { res, draft } = succeed(f);
    hasLine(res, '- W1.1 new -> confirmed (Critical)');
    assertFields(causeOf(draft, 'C01'), { state: 'confirmed', outcome: 'Developer note' });
  });
});

test('[R61-04] IDs continue from the next counters with no summaries or view', () => {
  const options = { record: reviewRecord({ nextObservation: 13 }), wrong: [entry()], matches: { 'W1.1': NEW } };
  withFixture(options, (f) => {
    const { draft } = succeed(f);
    assert.deepEqual(draft.observations, [{ label: 'W1', id: 'O13' }]);
    assert.deepEqual(draft.record.observations.map((o) => o.id), ['O13']);
    assert.deepEqual(draft.record.causes.map((c) => c.id), ['C01']);
    assert.deepEqual(causeOf(draft, 'C01').observations, ['O13']);
    assert.equal(draft.record.nextObservation, 14);
    assert.equal(draft.record.nextCause, 2);
  });
});

test('[R61-05] the draft marks only the Handoff in meta.json reviewed and marks the Conversation deep', () => {
  const artifact = '.workflow/sessions/context-1.md';
  const other = '.workflow/sessions/context-2.md';
  const pending = (path) => ({
    id: `brain-storm:${path}`,
    writingSkill: 'brain-storm',
    usingSkill: 'behavior-spec',
    artifact: path,
    state: 'pending',
    writtenAt: STORED_AT,
    reviewedAt: null,
    conversation: null,
  });
  const miss = entry({ cause: { part: 'behavior-spec', step: 'Step 2', sentence: 'The step does not carry each Requirement.' } });
  delete miss.kind;
  miss.missLabel = 'translation miss';
  miss.handoff = artifact;
  const options = {
    skill: 'behavior-spec',
    handoffs: [{ writingSkill: 'brain-storm', artifact, commit: 'a'.repeat(40) }],
    record: reviewRecord({ handoffs: [pending(artifact), pending(other)] }),
    wrong: [miss],
    matches: { 'W1.1': NEW },
  };
  withFixture(options, (f) => {
    const { res, draft } = succeed(f);
    assert.equal(draft.record.handoffs.length, 2);
    const first = draft.record.handoffs.find((h) => h.id === `brain-storm:${artifact}`);
    assert.ok(first, 'the reviewed Handoff must stay in the draft record');
    assertFields(first, {
      writingSkill: 'brain-storm',
      usingSkill: 'behavior-spec',
      artifact,
      state: 'reviewed',
      writtenAt: STORED_AT,
    });
    assertIsoNow(first.reviewedAt);
    assert.equal(first.conversation, 'Copilot CLI:conv-1');
    const second = draft.record.handoffs.find((h) => h.id === `brain-storm:${other}`);
    assert.ok(second, 'the other Handoff must stay in the draft record');
    assertFields(second, { state: 'pending', writtenAt: STORED_AT, reviewedAt: null });
    assert.deepEqual(draft.handoffs, [`brain-storm:${artifact}`]);
    assert.deepEqual(draft.record.deep['behavior-spec']['Copilot CLI:conv-1'], {
      date: '2026-12-01',
      path: null,
      models: [{ agent: 'main', runs: 1, settings: ['unknown/unknown'] }],
    });
    assertFields(draft.deep, { skill: 'behavior-spec', key: 'Copilot CLI:conv-1' });
    assertFields(observationOf(draft, 'O01'), {
      skill: 'behavior-spec',
      kind: null,
      missLabel: 'translation miss',
      efficiency: null,
      side: 'using',
      handoff: { writingSkill: 'brain-storm', usingSkill: 'behavior-spec', artifact },
      askingSkill: 'brain-storm',
    });
    hasLine(res, '- Miss Label: translation miss');
    hasLine(res, '- Side: using');
    hasLine(res, 'Handoffs reviewed');
    assert.equal(res.lines[res.lines.indexOf('Handoffs reviewed') + 1], `- brain-storm:${artifact}`, res.output);
    assert.ok(!res.lines.includes(`- brain-storm:${other}`), res.output);
    hasLine(res, '- Copilot CLI:conv-1 deep for behavior-spec');
  });
});

test('[R61-06] the draft Observation holds the quote position and time and no quote text', () => {
  // The first quote is stated 30 seconds after its record, so its time differs from the record time.
  const quotes = [
    { time: '09:15:40', text: ASSISTANT_TEXT },
    { time: '09:14:03', text: USER_TEXT },
  ];
  withFixture({ wrong: [{ ...entry(), quotes }], matches: { 'W1.1': NEW } }, (f) => {
    const { draft } = succeed(f);
    const observation = observationOf(draft, 'O01');
    assert.equal(observation.position, 3);
    assert.equal(observation.time, '09:15:40');
    assert.equal(observation.agentLog ?? null, null);
    const record = JSON.stringify(draft.record);
    assert.ok(!record.includes(ASSISTANT_TEXT), 'the draft record must hold no quote text');
    assert.ok(!record.includes(USER_TEXT), 'the draft record must hold no quote text');
  });
});

test('[R77-01] the review shows the Observation, its traced Cause, the Handoffs, and the draft path', () => {
  // The proposal differs from C04: the Cause line takes Part and Step from C04 and the sentence from here.
  const proposed = { ...NEW_TRACE, sentence: 'The step lets the skill rewrite without a question.' };
  const options = {
    record: recordWithC04(),
    wrong: [entry({ impact: 'High', cause: proposed })],
    matches: { 'W1.1': { match: 'C04', ...FIX } },
  };
  withFixture(options, (f) => {
    const { res } = succeed(f);
    const norm = (s) => s.replaceAll('\\', '/');
    const draftLine = `skill-review: Observation Review draft: ${f.dir}/review-draft.json`;
    assert.ok(res.lines.map(norm).includes(norm(draftLine)), `missing "${draftLine}": ${res.output}`);
    hasLine(res, 'W1 - High');
    const at = res.lines.indexOf('W1 - High');
    assert.deepEqual(res.lines.slice(at, at + 6), [
      'W1 - High',
      BEHAVIOR,
      '- High: The Developer redid the work. - The layout was lost.',
      `- Cause 1: C04 ${TRACE.part} ${TRACE.step}: ${proposed.sentence}`,
      '- Kind: token cost',
      '- C04 watching -> confirmed (2 Observations)',
    ]);
    hasCauseState(res, '- C04 watching -> confirmed (2 Observations)');
    hasLine(res, 'Handoffs reviewed');
    assert.equal(res.lines[res.lines.indexOf('Handoffs reviewed') + 1], '- None.', res.output);
    hasLine(res, 'Deep mark');
    assert.equal(res.lines[res.lines.indexOf('Deep mark') + 1], '- Copilot CLI:conv-1 deep for incubate', res.output);
  });
});

test('[R77-02] a draft run that is not approved changes nothing outside the input folder (failure)', () => {
  withFixture({ wrong: [entry({ impact: 'Critical' })], matches: { 'W1.1': NEW } }, (f) => {
    put(join(f.proj, 'notes.txt'), 'untracked\n');
    const recordBytes = readFileSync(f.recordFile);
    const home = snapshot(f.home);
    const proj = snapshot(f.proj);
    const status = git(f.proj, 'status', '--porcelain');
    const { draft } = succeed(f);
    assert.deepEqual(draft.record.observations.map((o) => o.id), ['O01']);
    assert.ok(readFileSync(f.recordFile).equals(recordBytes), 'the Review Record bytes must not change');
    assert.deepEqual(snapshot(f.home), home);
    assert.deepEqual(snapshot(f.proj), proj);
    assert.equal(git(f.proj, 'status', '--porcelain'), status);
  });
});

test('[R77-03] a traced Cause with no match is rejected (failure)', () => {
  withFixture({ wrong: [entry()], matches: {} }, (f) => {
    fails(f, 'skill-review: review-invalid: matches W1.1: missing');
  });
});

test('[R77-04] a match to an unknown Cause is rejected (failure)', () => {
  withFixture({ wrong: [entry()], matches: { 'W1.1': { match: 'C09' } } }, (f) => {
    fails(f, 'skill-review: review-invalid: matches W1.1: unknown Cause C09');
  });
});

test('[R52-35] a Review Record that is not JSON stops the review (failure)', () => {
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
    // Broken only after the lock, which reads the record too.
    writeFileSync(f.recordFile, 'not json\n');
    fails(f, `skill-review failed: records-unreadable: ${f.recordFile}`);
  });
});

test('[R67-12] observation-review without WORKFLOW_HOME fails with home-layout-required (failure)', () => {
  withFixture({ wrong: [entry()], matches: { 'W1.1': NEW } }, (f) => {
    fails(f, HOME_REQUIRED, { dropHome: true });
  });
});
