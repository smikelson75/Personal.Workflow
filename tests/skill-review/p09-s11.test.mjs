import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const ASSISTANT_TEXT = 'I will rewrite the file now';
const ARTIFACT = '.workflow/sessions/context-1.md';
const FIX_TYPE = 'clarified rule';
const FIX_REASON = 'No check can read intent.';
const NEW_GAP_LINE = '- gap 5: inputs new -> confirmed (question gap)';
const GAP_STEP = 'question gap 5: inputs';
const GAP_DESCRIPTION = 'Requirements misses in 5: inputs go with a question gap in brain-storm. This is a correlation.';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

function lines(recs) {
  return recs.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

function outcomesOf(impact) {
  return [{ impact, outcome: 'The Developer added the missing text by hand.', reason: 'The spec was wrong and needed a hand fix.' }];
}

// A requirements miss that an earlier approved review recorded.
function storedMiss(id, area, { impact = 'Medium', askingSkill = 'brain-storm', skill = 'behavior-spec', causes = [] } = {}) {
  const artifact = askingSkill === 'brain-storm' ? `.workflow/sessions/context-${id}.md` : `.workflow/specs/${id}-spec.md`;
  return {
    id,
    skill,
    harness: 'Copilot CLI',
    conversation: `conv-${id}`,
    time: '09:15:10',
    position: 3,
    agentLog: null,
    description: 'The artifact did not state a needed answer.',
    outcomes: outcomesOf(impact),
    impact,
    kind: null,
    missLabel: 'requirements miss',
    efficiency: null,
    side: null,
    handoff: { writingSkill: askingSkill, usingSkill: skill, artifact },
    askingSkill,
    area,
    causes,
    recordedAt: '2026-11-20T10:00:00Z',
  };
}

// A `question gap` Cause for `brain-storm` in `5: inputs`.
function storedGap(fields) {
  return {
    id: 'C01',
    part: 'brain-storm',
    step: GAP_STEP,
    description: GAP_DESCRIPTION,
    state: 'confirmed',
    impact: 'Medium',
    observations: ['O13', 'O14'],
    outcome: 'part change',
    outcomeReason: null,
    fixType: FIX_TYPE,
    fixReason: FIX_REASON,
    dismissed: null,
    answers: [],
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    chances: [],
    fixes: [],
    gapArea: '5: inputs',
    follows: null,
    ...fields,
  };
}

// A format 2 Review Record holding the stored Observations, with their deep marks and reviewed Handoffs.
function recordOf({ observations = [], causes = [], installs = [], nextObservation = 15, nextCause = causes.length + 1 }) {
  const deep = {};
  const handoffs = [];
  for (const o of observations) {
    const key = `${o.harness}:${o.conversation}`;
    deep[o.skill] ??= {};
    deep[o.skill][key] = { date: '2026-11-20', path: null };
    handoffs.push({
      id: `${o.handoff.writingSkill}:${o.handoff.artifact}`,
      writingSkill: o.handoff.writingSkill,
      usingSkill: o.handoff.usingSkill,
      artifact: o.handoff.artifact,
      state: 'reviewed',
      writtenAt: null,
      reviewedAt: o.recordedAt,
      conversation: key,
    });
  }
  return { format: 2, deep, handoffs, observations, causes, installs, nextObservation, nextCause };
}

// Builds a <home> and a `behavior-spec` input folder with one `brain-storm` Handoff, holding one
// requirements miss (plus one per `moreAreas` item); locks it with the real `lock` command, then
// hand-writes the review inputs.
function makeFixture({ record, area, moreAreas = [], impact = 'Medium', gaps }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p09s11-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const dir = join(root, 'input');
  const recordFile = join(home, 'skill-review', 'review-record.json');
  const draftFile = join(dir, 'review-draft.json');
  mkdirSync(proj, { recursive: true });
  put(recordFile, json(record));

  const conversation = 'conv-1';
  const log = join(root, 'log', 'events.jsonl');
  put(
    log,
    lines([
      { type: 'session.start', data: { sessionId: conversation }, id: 'e1', timestamp: '2026-11-29T09:14:00Z', parentId: null },
      { type: 'user.message', data: { content: 'write the spec' }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
      { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
    ]),
  );
  const meta = {
    skill: 'behavior-spec',
    harness: 'Copilot CLI',
    conversation,
    projectRoot: proj,
    start: '2026-11-29T09:14:00Z',
    skillVersion: 'c1c1c1c',
    logFiles: [log],
    handoffs: [{ writingSkill: 'brain-storm', artifact: ARTIFACT, commit: 'a'.repeat(40) }],
  };
  put(join(dir, 'meta.json'), json(meta));
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(join(dir, 'skill.md'), '# behavior-spec\n');
  put(join(dir, 'user-interaction.md'), '');
  put(join(dir, 'impact-rules.md'), '- Critical: x\n');
  put(join(dir, 'handoffs', 'context-1.md'), '# Session\n\nStatus: final\n');
  put(join(dir, 'areas.md'), `## ${ARTIFACT}\n\n- 5: inputs\n- 5: outputs\n`);
  put(
    join(dir, 'report.json'),
    json({
      wentWrong: [area, ...moreAreas].map((values) => ({
        behavior: 'The Session did not state a needed answer.',
        outcomes: outcomesOf(impact),
        quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
        rule: { file: 'SKILL.md', rule: 'Cover every root branch.' },
        extraSpend: null,
        causes: [],
        area: values,
        change: 'Ask about the missing answer.',
        missLabel: 'requirements miss',
        handoff: ARTIFACT,
      })),
      wentWell: [],
      notChecked: [],
      verdict: 'One problem found.',
    }),
  );

  const cli = (command) =>
    spawnSync(process.execPath, [CLI, command, dir], {
      cwd: proj,
      env: {
        ...process.env,
        TZ: 'UTC',
        WORKFLOW_HOME: home,
        SKILL_REVIEW_NOW: '2026-11-29T12:00:00Z',
        SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot-home'),
        SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude-home'),
      },
      encoding: 'utf8',
    });

  return {
    draftFile,
    recordFile,
    run() {
      const lock = cli('lock');
      assert.equal(lock.status, 0, `lock failed: ${lock.stdout}${lock.stderr}`);
      put(join(dir, 'recheck-questions.json'), json({ skill: 'behavior-spec', asked: [], notAsked: [] }));
      put(join(dir, 'matches.json'), json({ causes: {}, gaps }));
      const before = readFileSync(recordFile, 'utf8');
      const res = cli('observation-review');
      return {
        status: res.status,
        lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''),
        recordUnchanged: readFileSync(recordFile, 'utf8') === before,
      };
    },
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

const gapsFor = (...areas) => Object.fromEntries(areas.map((a) => [a, { fixType: FIX_TYPE, fixReason: FIX_REASON }]));

// Runs a review that must succeed and returns its stdout lines and the draft record.
function review(f) {
  const res = f.run();
  assert.equal(res.status, 0, `observation-review failed: ${res.lines.join(' | ')}`);
  assert.ok(res.recordUnchanged, 'the Review Record changed');
  const { record } = JSON.parse(readFileSync(f.draftFile, 'utf8'));
  return { lines: res.lines, record };
}

const byId = (list, id) => list.find((x) => x.id === id);
const sorted = (list) => [...list].sort();
const gapLines = (lns) => lns.filter((l) => l.startsWith('- gap '));

test('[R83-09] a miss that shares one Area with a stored miss creates one confirmed question gap', () => {
  const o13 = storedMiss('O13', ['5: inputs', '4: non-goals']);
  const o14 = storedMiss('O14', ['4: must-haves', '2: user context', '2: constraints']);
  const f = makeFixture({
    record: recordOf({ observations: [o13, o14] }),
    area: ['5: inputs', '5: outputs'],
    gaps: gapsFor('5: inputs', '5: outputs'),
  });
  try {
    const { lines: out, record } = review(f);
    assert.equal(record.causes.length, 1);
    const gap = record.causes[0];
    assert.equal(gap.id, 'C01');
    assert.equal(gap.gapArea, '5: inputs');
    assert.equal(gap.part, 'brain-storm');
    assert.equal(gap.state, 'confirmed');
    assert.equal(gap.step, GAP_STEP);
    assert.equal(gap.description, GAP_DESCRIPTION);
    assert.equal(gap.outcome, 'part change');
    assert.equal(gap.fixType, FIX_TYPE);
    assert.equal(gap.fixReason, FIX_REASON);
    assert.deepEqual(sorted(gap.observations), ['O13', 'O15']);
    assert.deepEqual(byId(record.observations, 'O13').causes, ['C01']);
    assert.deepEqual(byId(record.observations, 'O14').causes, []);
    assert.deepEqual(byId(record.observations, 'O15').causes, ['C01']);
    assert.equal(record.nextCause, 2);
    assert.ok(out.includes(NEW_GAP_LINE), out.join(' | '));
    assert.deepEqual(gapLines(out).filter((l) => l !== NEW_GAP_LINE), []);
  } finally {
    f.cleanup();
  }
});

test('[R83-10] one Critical miss with no partner creates no Cause', () => {
  const f = makeFixture({
    record: recordOf({ nextObservation: 13 }),
    area: ['5: inputs'],
    impact: 'Critical',
    gaps: gapsFor('5: inputs'),
  });
  try {
    const { lines: out, record } = review(f);
    assert.deepEqual(record.causes, []);
    assert.equal(record.nextCause, 1);
    assert.equal(record.observations.length, 1);
    assert.equal(record.observations[0].id, 'O13');
    assert.equal(record.observations[0].impact, 'Critical');
    assert.deepEqual(record.observations[0].area, ['5: inputs']);
    assert.deepEqual(record.observations[0].causes, []);
    assert.deepEqual(gapLines(out), []);
  } finally {
    f.cleanup();
  }
});

test('[R83-11] two Area values on one miss never pair with each other', () => {
  const f = makeFixture({
    record: recordOf({ nextObservation: 13 }),
    area: ['5: inputs', '5: outputs'],
    gaps: gapsFor('5: inputs', '5: outputs'),
  });
  try {
    const { lines: out, record } = review(f);
    assert.deepEqual(record.causes, []);
    assert.equal(record.nextCause, 1);
    assert.equal(record.observations.length, 1);
    assert.deepEqual(record.observations[0].area, ['5: inputs', '5: outputs']);
    assert.deepEqual(record.observations[0].causes, []);
    assert.deepEqual(gapLines(out), []);
  } finally {
    f.cleanup();
  }
});

test('[R83-12] a stored miss from another asking skill is no partner', () => {
  const o13 = storedMiss('O13', ['5: inputs'], { askingSkill: 'behavior-spec', skill: 'work-planner' });
  const f = makeFixture({
    record: recordOf({ observations: [o13], nextObservation: 14 }),
    area: ['5: inputs'],
    gaps: gapsFor('5: inputs'),
  });
  try {
    const { lines: out, record } = review(f);
    assert.deepEqual(record.causes, []);
    assert.equal(record.nextCause, 1);
    assert.deepEqual(byId(record.observations, 'O13').causes, []);
    assert.equal(byId(record.observations, 'O14').askingSkill, 'brain-storm');
    assert.deepEqual(byId(record.observations, 'O14').causes, []);
    assert.deepEqual(gapLines(out), []);
  } finally {
    f.cleanup();
  }
});

test('[R83-13] a new miss counts for the existing question gap and creates no second gap', () => {
  const o13 = storedMiss('O13', ['5: inputs'], { causes: ['C01'] });
  const o14 = storedMiss('O14', ['5: inputs'], { causes: ['C01'] });
  const f = makeFixture({
    record: recordOf({ observations: [o13, o14], causes: [storedGap({})] }),
    area: ['5: inputs'],
    gaps: gapsFor('5: inputs'),
  });
  try {
    const { lines: out, record } = review(f);
    assert.equal(record.causes.length, 1);
    assert.equal(record.causes[0].id, 'C01');
    assert.equal(record.causes[0].state, 'confirmed');
    assert.equal(record.causes[0].gapArea, '5: inputs');
    assert.deepEqual(sorted(record.causes[0].observations), ['O13', 'O14', 'O15']);
    assert.deepEqual(byId(record.observations, 'O15').causes, ['C01']);
    assert.equal(record.nextCause, 2);
    assert.ok(!out.includes(NEW_GAP_LINE), out.join(' | '));
  } finally {
    f.cleanup();
  }
});

test('[R83-14] a new pair without a gaps entry fails and writes no draft', () => {
  const o13 = storedMiss('O13', ['5: inputs']);
  const f = makeFixture({
    record: recordOf({ observations: [o13], nextObservation: 14 }),
    area: ['5: inputs'],
    gaps: {},
  });
  try {
    const res = f.run();
    assert.ok(
      res.lines.includes('skill-review: review-invalid: gaps 5: inputs: part change needs Fix type and reason'),
      res.lines.join(' | '),
    );
    assert.equal(res.status, 1);
    assert.ok(!existsSync(f.draftFile), 'a draft was written');
    assert.ok(res.recordUnchanged, 'the Review Record changed');
  } finally {
    f.cleanup();
  }
});

test('[R83-15] a question gap carries the highest Impact of its misses', () => {
  const o13 = storedMiss('O13', ['5: inputs'], { impact: 'High' });
  const f = makeFixture({
    record: recordOf({ observations: [o13], nextObservation: 14 }),
    area: ['5: inputs'],
    impact: 'Low',
    gaps: gapsFor('5: inputs'),
  });
  try {
    const { record } = review(f);
    assert.equal(record.causes.length, 1);
    assert.equal(record.causes[0].gapArea, '5: inputs');
    assert.deepEqual(sorted(record.causes[0].observations), ['O13', 'O14']);
    assert.equal(byId(record.observations, 'O14').impact, 'Low');
    assert.equal(record.causes[0].impact, 'High');
  } finally {
    f.cleanup();
  }
});

test('[R83-16] a new miss in the Area of an improved gap starts a watching Cause that follows it', () => {
  const o13 = storedMiss('O13', ['5: inputs'], { causes: ['C01'] });
  const o14 = storedMiss('O14', ['5: inputs'], { causes: ['C01'] });
  const clean = [
    { conversation: 'Copilot CLI:conv-clean-1', answer: 'no', at: '2026-11-25T10:00:00Z' },
    { conversation: 'Copilot CLI:conv-clean-2', answer: 'no', at: '2026-11-26T10:00:00Z' },
  ];
  const improved = storedGap({
    state: 'improved',
    changeCommit: 'aaaaaaa',
    answers: clean,
    chances: clean,
    fixes: [{ commit: 'aaaaaaa', confidence: null, result: 'improved', settledAt: '2026-11-26T10:00:00Z' }],
  });
  const installs = [{ version: 'bbbbbbb', source: 'aaaaaaa', at: '2026-11-22T10:00:00Z', contains: ['aaaaaaa'] }];
  // Differs from the improved gap's Fix type, so the follow-up can only take it from `matches.gaps`.
  const fix = { fixType: 'new prose', fixReason: 'No existing rule asks for the inputs.' };
  const f = makeFixture({
    record: recordOf({ observations: [o13, o14], causes: [improved], installs }),
    area: ['5: inputs'],
    gaps: { '5: inputs': fix },
  });
  try {
    const { lines: out, record } = review(f);
    assert.equal(record.causes.length, 2);
    const next = byId(record.causes, 'C02');
    assert.ok(next, 'no C02');
    assert.equal(next.state, 'watching');
    assert.equal(next.part, 'brain-storm');
    assert.equal(next.step, GAP_STEP);
    assert.equal(next.gapArea, '5: inputs');
    assert.equal(next.follows, 'C01');
    assert.equal(next.description, GAP_DESCRIPTION);
    assert.equal(next.outcome, 'part change');
    assert.equal(next.fixType, fix.fixType);
    assert.equal(next.fixReason, fix.fixReason);
    assert.deepEqual(next.observations, ['O15']);
    assert.deepEqual(
      next.answers.map(({ conversation, answer }) => ({ conversation, answer })),
      [{ conversation: 'Copilot CLI:conv-1', answer: 'seen' }],
    );
    assert.deepEqual(byId(record.observations, 'O15').causes, ['C02']);
    assert.deepEqual(byId(record.causes, 'C01'), improved);
    assert.equal(record.nextCause, 3);
    assert.ok(out.includes('- gap 5: inputs new -> watching'), out.join(' | '));
    assert.ok(!out.includes(NEW_GAP_LINE), out.join(' | '));
  } finally {
    f.cleanup();
  }
});

test('[R83-18] two current misses sharing an Area create a gap that holds one Observation and both list it', () => {
  const f = makeFixture({
    record: recordOf({ nextObservation: 13 }),
    area: ['5: inputs'],
    moreAreas: [['5: inputs']],
    gaps: gapsFor('5: inputs'),
  });
  try {
    const { lines: out, record } = review(f);
    assert.equal(record.causes.length, 1);
    const gap = record.causes[0];
    assert.equal(gap.id, 'C01');
    assert.equal(gap.gapArea, '5: inputs');
    assert.equal(gap.part, 'brain-storm');
    assert.equal(gap.state, 'confirmed');
    assert.deepEqual(gap.observations, ['O13']);
    assert.equal(record.observations.length, 2);
    assert.deepEqual(byId(record.observations, 'O13').causes, ['C01']);
    assert.deepEqual(byId(record.observations, 'O14').causes, ['C01']);
    assert.equal(record.nextCause, 2);
    assert.ok(out.includes(NEW_GAP_LINE), out.join(' | '));
  } finally {
    f.cleanup();
  }
});
