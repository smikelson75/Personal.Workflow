import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-30T14:05:00Z';
const CONVERSATION = 'conv-1';
const USER_TEXT = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';
const DRAFTS = ['review-draft.json', 'summary-draft.md', 'ledger-draft.md'];

// The Cause the STE proposal is traced to.
const STE_SENTENCE = 'The run does not keep its text within the STE limits.';
const STE_BEHAVIOR = 'The run wrote text that failed the STE check.';
const STE_OUTCOME = {
  impact: 'Low',
  outcome: 'Some review text is hard to read.',
  reason: 'A wording rule was broken with no other effect.',
};
const STE_FIX_REASON = 'A check already finds the failure.';
const STE_NOTICE = 'notice: ste-check-failed: 1 sentences';

// One sentence each, at and past the limits.
const FIX_26 =
  'A script cannot find this fault because a person must compare every saved choice with each later reply and judge whether both still share one purpose.';
const FIX_25 =
  'A script cannot find this fault because a person must compare every saved choice with each later reply and judge whether both share one purpose.';
const CHANGE_20 =
  'Add one short step that asks the Developer to confirm the saved layout before the skill rewrites any existing file.';
const CHANGE_23 =
  'Add one short step that asks the Developer to confirm the saved layout before the skill rewrites or moves any existing project file.';
// Seven short sentences: one more than a paragraph may hold.
const FIX_SEVEN =
  'No script reads intent. A person must judge it. The rule is unclear. The step omits it. A hook cannot help. A test cannot help. Clear words will help.';
// Thirty words inside quotes, ten words outside them.
const QUOTED_30 =
  'red orange yellow green blue indigo violet black white grey brown pink teal navy olive maroon coral amber ivory beige cyan lime plum rose sand snow wine jade ruby gold';
const FIX_QUOTED = `A script cannot judge the label "${QUOTED_30}" in context.`;
const SHORT_FIX = 'No script can judge the saved choice.';

const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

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

// A format 2 record holding one watching `skill-review` `STE check` Cause with one Observation.
function storedSteRecord() {
  return {
    ...emptyRecord(),
    deep: {
      incubate: {
        'Copilot CLI:old-1': { date: '2026-11-20', path: 'skill-review/summaries/2026-11-20-1030-Sched-incubate.md' },
      },
    },
    observations: [
      {
        id: 'O01',
        skill: 'skill-review',
        harness: 'Copilot CLI',
        conversation: 'old-1',
        time: null,
        position: null,
        agentLog: null,
        description: STE_BEHAVIOR,
        outcomes: [STE_OUTCOME],
        impact: 'Low',
        kind: 'rule adherence',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: ['C01'],
        recordedAt: '2026-11-20T10:30:00Z',
      },
    ],
    causes: [
      {
        id: 'C01',
        part: 'skill-review',
        step: 'STE check',
        description: STE_SENTENCE,
        state: 'watching',
        impact: 'Low',
        observations: ['O01'],
        outcome: 'part change',
        outcomeReason: null,
        fixType: 'clarified rule',
        fixReason: STE_FIX_REASON,
        dismissed: null,
        answers: [{ conversation: 'Copilot CLI:old-1', answer: 'seen', at: '2026-11-20T10:30:00Z' }],
        changeCommit: null,
        trackerCommitAt: null,
        confidence: null,
        chances: [],
        fixes: [],
        gapArea: null,
        follows: null,
      },
    ],
    nextObservation: 2,
    nextCause: 2,
  };
}

// Every file under a folder, by relative name.
function snapshot(dir, prefix = '', out = {}) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory()) snapshot(join(dir, entry.name), `${name}/`, out);
    else out[name] = readFileSync(join(dir, entry.name), 'utf8');
  }
  return out;
}

// A home with a format 2 record, a Project Repo folder, and an input folder locked by the real `lock` and `recheck`
// commands, holding one High W1 whose Cause matches.json matches as new.
function makeFixture(t, { fixReason = SHORT_FIX, change = CHANGE_20, record = emptyRecord() } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s10-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const project = join(root, 'Sched');
  const dir = join(root, 'input');
  mkdirSync(project, { recursive: true });
  put(join(home, 'skill-review', 'review-record.json'), json(record));

  const log = join(root, 'log', 'events.jsonl');
  put(
    log,
    [
      { type: 'session.start', data: { sessionId: CONVERSATION, context: { cwd: project } }, timestamp: '2026-11-29T09:14:00Z' },
      { type: 'user.message', data: { content: USER_TEXT }, timestamp: '2026-11-29T09:14:03Z' },
      { type: 'skill.invoked', data: { name: 'incubate', content: '# incubate' }, timestamp: '2026-11-29T09:14:05Z' },
      { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, timestamp: '2026-11-29T09:15:10Z' },
    ]
      .map((r, i) => JSON.stringify({ ...r, id: `e${i + 1}`, parentId: null }))
      .join('\n') + '\n',
  );
  put(
    join(dir, 'meta.json'),
    json({
      skill: 'incubate',
      harness: 'Copilot CLI',
      conversation: CONVERSATION,
      projectRoot: project,
      start: '2026-11-29T09:14:00Z',
      skillVersion: 'c1c1c1c',
      logFiles: [log],
      handoffs: [],
    }),
  );
  put(join(dir, 'transcript.md'), '# Conversation\n');
  put(
    join(dir, 'report.json'),
    json({
      wentWrong: [
        {
          behavior: 'The skill replaced the saved layout.',
          outcomes: [{ impact: 'High', outcome: 'The Developer redid the work.', reason: 'The layout was lost and needed rework.' }],
          quotes: [{ time: '09:15:10', text: ASSISTANT_TEXT }],
          rule: { file: 'SKILL.md', rule: 'Keep the layout.' },
          extraSpend: null,
          kind: 'rule adherence',
          causes: [{ part: 'incubate', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }],
          area: [],
          change,
        },
      ],
      wentWell: [{ text: 'The Developer stated the goal early.', quote: { time: '09:14:03', text: USER_TEXT } }],
      notChecked: ['The reviewer did not run any command.'],
      verdict: 'One problem was found.',
    }),
  );

  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    const upper = name.toUpperCase();
    if (upper !== 'WORKFLOW_HOME' && !upper.startsWith('SKILL_REVIEW_')) env[name] = value;
  }
  Object.assign(env, {
    TZ: 'UTC',
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: join(root, 'copilot'),
    SKILL_REVIEW_CLAUDE_HOME: join(root, 'claude'),
  });

  const cli = (command, ...args) => {
    const res = spawnSync(process.execPath, [CLI, command, dir, ...args], { cwd: project, env, encoding: 'utf8' });
    return { status: res.status, lines: (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== ''), all: `${res.stdout}${res.stderr}` };
  };
  for (const command of ['lock', 'recheck']) {
    const res = cli(command);
    assert.equal(res.status, 0, `fixture: ${command} failed: ${res.all}`);
  }
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'recheck-questions.json'), 'utf8')).asked, [], 'fixture: no Cause asked');

  const match = { match: 'new', outcome: 'part change', fixType: 'clarified rule', fixReason };
  put(join(dir, 'matches.json'), json({ causes: { 'W1.1': match }, gaps: {} }));

  const homeBefore = snapshot(home);
  const lockedMd = readFileSync(join(dir, 'locked-report.md'), 'utf8');
  const lockedJson = readFileSync(join(dir, 'locked-report.json'), 'utf8');
  assert.deepEqual(JSON.parse(lockedJson).notices, [], 'fixture: the lock has a notice');
  const assertOutsideUnchanged = () => {
    assert.deepEqual(snapshot(home), homeBefore, 'the Home Repo changed');
    assert.deepEqual(readdirSync(project), [], 'the Project Repo changed');
    assert.equal(readFileSync(join(dir, 'locked-report.md'), 'utf8'), lockedMd, 'locked-report.md changed');
    assert.equal(readFileSync(join(dir, 'locked-report.json'), 'utf8'), lockedJson, 'locked-report.json changed');
  };

  return {
    dir,
    lockedMd,
    write(name, value) {
      put(join(dir, name), json(value));
    },
    // Runs observation-review and expects exactly the given lines, exit 1, and no file written.
    rejects(expected, ...args) {
      const before = snapshot(dir);
      const res = cli('observation-review', ...args);
      assert.deepEqual(res.lines, expected, res.all);
      assert.equal(res.status, 1, res.all);
      for (const name of DRAFTS) assert.equal(existsSync(join(dir, name)), false, `${name} exists after the failure`);
      assert.deepEqual(snapshot(dir), before, 'the input folder changed');
      assertOutsideUnchanged();
    },
    // Runs observation-review, expects success, and returns stdout lines, the draft record, and the draft summary.
    review(...args) {
      const res = cli('observation-review', ...args);
      assert.equal(res.status, 0, res.all);
      assert.deepEqual(res.lines.filter((l) => l.includes('review-invalid')), [], res.all);
      assertOutsideUnchanged();
      const summaryFile = join(dir, 'summary-draft.md');
      assert.ok(existsSync(summaryFile), `no summary-draft.md: ${res.all}`);
      return {
        lines: res.lines,
        record: JSON.parse(readFileSync(join(dir, 'review-draft.json'), 'utf8')).record,
        summary: readFileSync(summaryFile, 'utf8').replaceAll('\r\n', '\n'),
      };
    },
  };
}

function has(lines, line) {
  assert.ok(lines.includes(line), `missing "${line}" in: ${lines.join(' | ')}`);
}

// The lines under `## Notices`, without a list marker; empty when there is no such section.
function notices(summary) {
  const lines = summary.split('\n');
  const at = lines.indexOf('## Notices');
  if (at < 0) return [];
  const out = [];
  for (let i = at + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    if (lines[i] !== '') out.push(lines[i].replace(/^- /, ''));
  }
  return out;
}

const causeIds = (record) => record.causes.map((c) => c.id);
const causeOf = (record, id) => record.causes.find((c) => c.id === id);

// No STE notice, no added proposal, and no `skill-review` entry.
function assertNoSteFailure(result) {
  assert.deepEqual(result.lines.filter((l) => /STE check|^W2 - /.test(l)), []);
  assert.ok(!result.summary.includes('STE check'), result.summary);
  assert.deepEqual(causeIds(result.record), ['C01']);
  assert.deepEqual(result.record.observations.map((o) => o.id), ['O01']);
}

// The four locked sections stand in the draft Executive Summary word for word.
function assertLockedSections(summary, lockedMd) {
  const from = summary.indexOf('## What went wrong');
  const to = summary.indexOf('\n## Recheck');
  assert.ok(from >= 0 && to > from, summary);
  const shown = summary.slice(from, to).split('\n').filter((l) => !/^\s*- Ran on: /.test(l)).join('\n');
  assert.equal(shown.trimEnd(), lockedMd.trimEnd());
}

// The notice, and the Low proposal `W2` on a new `skill-review` Cause.
function assertNoticeAndProposal(result) {
  assert.deepEqual(notices(result.summary).filter((l) => l.includes('ste-check-failed')), [STE_NOTICE], result.summary);
  has(result.lines, 'W1 - High');
  has(result.lines, 'W2 - Low');
  has(result.lines, STE_BEHAVIOR);
  has(result.lines, `- Low: ${STE_OUTCOME.outcome} - ${STE_OUTCOME.reason}`);
  has(result.lines, `- Cause 1: new skill-review STE check: ${STE_SENTENCE}`);
  has(result.lines, '- Kind: rule adherence');
  has(result.lines, '- W2.1 new -> watching');

  assert.deepEqual(causeIds(result.record), ['C01', 'C02']);
  const cause = causeOf(result.record, 'C02');
  assert.equal(cause.part, 'skill-review');
  assert.equal(cause.step, 'STE check');
  assert.equal(cause.description, STE_SENTENCE);
  assert.equal(cause.state, 'watching');
  assert.equal(cause.impact, 'Low');
  assert.equal(cause.outcome, 'part change');
  assert.equal(cause.fixType, 'clarified rule');
  assert.equal(cause.fixReason, STE_FIX_REASON);
  assert.deepEqual(cause.observations, ['O02']);

  assert.deepEqual(result.record.observations.map((o) => o.id), ['O01', 'O02']);
  const observation = result.record.observations[1];
  assert.equal(observation.skill, 'skill-review');
  assert.equal(observation.impact, 'Low');
  assert.equal(observation.description, STE_BEHAVIOR);
  assert.deepEqual(observation.outcomes, [STE_OUTCOME]);
  assert.equal(observation.kind, 'rule adherence');
  assert.equal(observation.time, null);
  assert.equal(observation.position, null);
  assert.deepEqual(observation.causes, ['C02']);
}

test('[Q-ste-01] a matches fixReason sentence of 26 words is review-invalid and leaves no draft', (t) => {
  assert.equal(wordCount(FIX_26), 26, 'fixture');
  const f = makeFixture(t, { fixReason: FIX_26 });
  f.rejects(['skill-review: review-invalid: ste C01 fixReason: 26 words, limit 25']);
});

test('[Q-ste-02] a fixReason of 25 words and a locked change of 20 words pass with no STE notice', (t) => {
  assert.equal(wordCount(FIX_25), 25, 'fixture');
  assert.equal(wordCount(CHANGE_20), 20, 'fixture');
  const f = makeFixture(t, { fixReason: FIX_25, change: CHANGE_20 });
  const result = f.review();
  assertNoSteFailure(result);
  assert.equal(causeOf(result.record, 'C01').fixReason, FIX_25);
  assertLockedSections(result.summary, f.lockedMd);
});

test('[Q-ste-03] a fixReason of 7 short sentences is review-invalid for its sentence count', (t) => {
  assert.equal(FIX_SEVEN.split(/(?<=\.)\s+/).length, 7, 'fixture');
  const f = makeFixture(t, { fixReason: FIX_SEVEN });
  f.rejects(['skill-review: review-invalid: ste C01 fixReason: 7 sentences, limit 6']);
});

test('[Q-ste-04] 30 extra words inside quotes do not count toward the fixReason limit', (t) => {
  assert.equal(wordCount(QUOTED_30), 30, 'fixture');
  assert.ok(wordCount(FIX_QUOTED) > 25, 'fixture: over the limit when quotes count');
  const f = makeFixture(t, { fixReason: FIX_QUOTED });
  const result = f.review();
  assertNoSteFailure(result);
  assert.equal(causeOf(result.record, 'C01').fixReason, FIX_QUOTED);
});

test('[R60-41] a locked change of 23 words adds the STE notice and a Low skill-review proposal', (t) => {
  assert.equal(wordCount(CHANGE_23), 23, 'fixture');
  const f = makeFixture(t, { change: CHANGE_23 });
  const result = f.review();
  assertNoticeAndProposal(result);
  assertLockedSections(result.summary, f.lockedMd);
  assert.ok(result.summary.includes(`- Change to consider: ${CHANGE_23}`), result.summary);
});

test('[R60-42] a failing fixReason after 3 rewrites exits 0 with the notice and the Low proposal', (t) => {
  assert.equal(wordCount(FIX_26), 26, 'fixture');
  const f = makeFixture(t, { fixReason: FIX_26 });
  const result = f.review('--rewrites', '3');
  assertNoticeAndProposal(result);
  assert.equal(causeOf(result.record, 'C01').fixReason, FIX_26);
  assertLockedSections(result.summary, f.lockedMd);
});

test('[R60-43] a failing fixReason fixed through rewrites.json passes at rewrite 1 with no notice', (t) => {
  assert.equal(wordCount(FIX_26), 26, 'fixture');
  const f = makeFixture(t, { fixReason: FIX_26 });
  f.rejects(['skill-review: review-invalid: ste C01 fixReason: 26 words, limit 25'], '--rewrites', '0');
  f.write('rewrites.json', { rewrites: [{ from: FIX_26, to: SHORT_FIX }] });
  const result = f.review('--rewrites', '1');
  assertNoSteFailure(result);
  assert.equal(causeOf(result.record, 'C01').fixReason, SHORT_FIX);
  assertLockedSections(result.summary, f.lockedMd);
});

test('[R60-44] the STE proposal can be rejected, and it confirms a stored watching STE check Cause', (t) => {
  assert.equal(wordCount(CHANGE_23), 23, 'fixture');

  // Rejected W2: no `skill-review` Cause is in the draft record.
  {
    const f = makeFixture(t, { change: CHANGE_23 });
    f.write('changes.json', { observations: { W2: { reject: true } } });
    const result = f.review();
    has(result.lines, '- W2 rejected by the Developer');
    assert.deepEqual(result.lines.filter((l) => /^W2 - |^- W2\.\d+ |skill-review STE check/.test(l)), []);
    assert.deepEqual(causeIds(result.record), ['C01']);
    assert.deepEqual(result.record.causes.filter((c) => c.part === 'skill-review'), []);
    assert.deepEqual(result.record.observations.map((o) => o.id), ['O01']);
    assert.deepEqual(result.record.observations.filter((o) => o.skill === 'skill-review'), []);
    assert.equal(result.record.nextObservation, 2);
    assert.equal(result.record.nextCause, 2);
    assert.deepEqual(notices(result.summary).filter((l) => l.includes('ste-check-failed')), [STE_NOTICE], result.summary);
    assert.ok(result.summary.split('\n').includes('- Developer: W2 rejected by the Developer'), result.summary);
  }

  // Instead, a stored watching `STE check` Cause gains the Observation and becomes confirmed.
  {
    const f = makeFixture(t, { change: CHANGE_23, record: storedSteRecord() });
    const result = f.review();
    has(result.lines, 'W2 - Low');
    has(result.lines, `- Cause 1: C01 skill-review STE check: ${STE_SENTENCE}`);
    has(result.lines, '- C01 watching -> confirmed (2 Observations)');
    // C02 is W1's new Cause; the STE proposal starts no other one.
    assert.deepEqual(causeIds(result.record), ['C01', 'C02']);
    assert.equal(causeOf(result.record, 'C02').part, 'incubate');
    assert.equal(result.record.nextCause, 3);
    const cause = causeOf(result.record, 'C01');
    assert.equal(cause.state, 'confirmed');
    assert.equal(cause.impact, 'Low');
    assert.deepEqual(cause.observations, ['O01', 'O03']);
    const added = result.record.observations.find((o) => o.id === 'O03');
    assert.equal(added.skill, 'skill-review');
    assert.equal(added.impact, 'Low');
    assert.equal(added.description, STE_BEHAVIOR);
    assert.deepEqual(added.causes, ['C01']);
    assert.deepEqual(notices(result.summary).filter((l) => l.includes('ste-check-failed')), [STE_NOTICE], result.summary);
  }
});
