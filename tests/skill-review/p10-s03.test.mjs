import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const SECRET = 'abcd1234efgh5678';
const K = `token=${SECRET}`;
const MASK = 'token=[secret removed]';
const REQUEST = 'please keep the old layout';
const ASSISTANT_TEXT = 'I will rewrite the file now';

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const jsonl = (records) => `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
const slashes = (s) => s.replaceAll('\\', '/');

// One watching incubate Cause, C10, so that `recheck` asks about it.
function reviewRecord() {
  return {
    format: 2,
    deep: {},
    handoffs: [],
    observations: [
      {
        id: 'O01',
        skill: 'incubate',
        harness: 'Copilot CLI',
        conversation: 'earlier-O01',
        time: '10:00:00',
        position: 1,
        agentLog: null,
        description: 'The skill skipped a step.',
        outcomes: [{ impact: 'Medium', outcome: 'The Developer redid the work.', reason: 'The step was skipped.' }],
        impact: 'Medium',
        kind: 'rule adherence',
        missLabel: null,
        efficiency: null,
        side: null,
        handoff: null,
        askingSkill: null,
        area: [],
        causes: ['C10'],
        recordedAt: '2026-11-20T10:00:00.000Z',
      },
    ],
    causes: [
      {
        id: 'C10',
        part: 'incubate',
        step: 'Step 1',
        description: 'The skill does not say what to do in Step 1.',
        state: 'watching',
        impact: 'Medium',
        observations: ['O01'],
        outcome: 'part change',
        outcomeReason: null,
        fixType: null,
        fixReason: null,
        dismissed: null,
        answers: [{ conversation: 'Copilot CLI:earlier-O01', answer: 'seen', at: '2026-11-20T10:00:00.000Z' }],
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
    nextObservation: 2,
    nextCause: 11,
  };
}

// A secret-free report. `entry` overrides fields of the one What-went-wrong entry.
function makeReport({ entry = {}, ...over } = {}) {
  return {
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
        ...entry,
      },
    ],
    wentWell: [{ text: 'The request was read.', quote: { time: '09:14:03', text: REQUEST } }],
    notChecked: ['The tests were not run.'],
    verdict: 'One problem found.',
    ...over,
  };
}

// Builds <home> and an incubate input folder for Copilot Conversation conv-1, with report.json written.
function run(report, body) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p10s03-')));
  try {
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
        { type: 'user.message', data: { content: REQUEST }, id: 'e2', timestamp: '2026-11-29T09:14:03Z', parentId: null },
        { type: 'assistant.message', data: { content: ASSISTANT_TEXT }, id: 'e3', timestamp: '2026-11-29T09:15:10Z', parentId: null },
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
    putJson(join(dir, 'report.json'), report);

    const cli = (command) => {
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !/^(WORKFLOW_HOME$|SKILL_REVIEW_)/i.test(k)),
      );
      env.TZ = 'UTC';
      env.WORKFLOW_HOME = home;
      env.SKILL_REVIEW_NOW = '2026-11-29T10:00:00Z';
      env.SKILL_REVIEW_COPILOT_HOME = join(root, 'copilot-home');
      env.SKILL_REVIEW_CLAUDE_HOME = join(root, 'claude-home');
      const res = spawnSync(process.execPath, [CLI, command, dir], { cwd: proj, env, encoding: 'utf8' });
      const stdout = res.stdout ?? '';
      return {
        status: res.status,
        stdout,
        stderr: res.stderr ?? '',
        lines: stdout.split(/\r?\n/).filter((l) => l !== '').map(slashes),
      };
    };

    body({
      dir,
      cli,
      text: (name) => readFileSync(join(dir, name), 'utf8'),
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Runs `lock` and returns its result with both locked files.
function lock(f) {
  const res = f.cli('lock');
  assert.equal(res.status, 0, `lock exits 0: ${res.stdout}${res.stderr}`);
  const md = f.text('locked-report.md');
  const jsonText = f.text('locked-report.json');
  return { res, md, jsonText, json: JSON.parse(jsonText) };
}

test('[R64-17] lock masks a secret in every free-text field of the locked report', () => {
  const report = makeReport({
    entry: {
      behavior: `The skill printed ${K} on screen.`,
      outcomes: [{ impact: 'High', outcome: `The Developer saw ${K} there.`, reason: `The line held ${K} in full.` }],
      rule: { file: 'SKILL.md', rule: `Never print ${K} on screen.` },
      causes: [{ part: 'incubate', step: `Step ${K} output`, sentence: `The step prints ${K} unchanged.` }],
      change: `Do not print ${K} again.`,
    },
    wentWell: [{ text: `The skill stored ${K} only once.`, quote: { time: '09:14:03', text: REQUEST } }],
    notChecked: [`The use of ${K} was not checked.`],
    verdict: `The run exposed ${K} once.`,
  });
  run(report, (f) => {
    const { res, md, jsonText, json } = lock(f);
    for (const [name, text] of [['locked-report.md', md], ['locked-report.json', jsonText], ['stdout', res.stdout], ['stderr', res.stderr]]) {
      assert.ok(!text.includes(SECRET), `${name} holds no secret\n${text}`);
    }
    assert.ok(md.includes(MASK), `locked-report.md holds the mask\n${md}`);
    assert.ok(jsonText.includes(MASK), `locked-report.json holds the mask\n${jsonText}`);

    const [o] = json.observations;
    assert.equal(o.behavior, `The skill printed ${MASK} on screen.`);
    assert.equal(o.outcomes[0].outcome, `The Developer saw ${MASK} there.`);
    assert.equal(o.outcomes[0].reason, `The line held ${MASK} in full.`);
    assert.equal(o.rule.rule, `Never print ${MASK} on screen.`);
    assert.equal(o.causes[0].step, `Step ${MASK} output`);
    assert.equal(o.causes[0].sentence, `The step prints ${MASK} unchanged.`);
    assert.equal(o.change, `Do not print ${MASK} again.`);
    assert.equal(json.wentWell[0].text, `The skill stored ${MASK} only once.`);
    assert.equal(json.notChecked[0], `The use of ${MASK} was not checked.`);
    assert.equal(json.verdict.text, `The run exposed ${MASK} once.`);

    const mdLines = md.split(/\r?\n/);
    for (const line of [
      `The skill printed ${MASK} on screen.`,
      `- High: The Developer saw ${MASK} there. - The line held ${MASK} in full.`,
      `- Rule: SKILL.md: Never print ${MASK} on screen.`,
      `- Cause: incubate Step ${MASK} output: The step prints ${MASK} unchanged.`,
      `- Change to consider: Do not print ${MASK} again.`,
      `- The skill stored ${MASK} only once. Quote 09:14:03: "${REQUEST}"`,
      `- The use of ${MASK} was not checked.`,
      `The run exposed ${MASK} once.`,
    ]) {
      assert.ok(mdLines.includes(line), `locked-report.md holds the line: ${line}\n${md}`);
    }

    // No quote held a secret, so no secret-removed notice counts these fields.
    assert.deepEqual(json.notices, []);
    assert.deepEqual(res.lines, [
      `skill-review: report locked: ${slashes(join(f.dir, 'locked-report.md'))}`,
      'verdict: High problems',
    ]);
  });
});

test('[R64-18] recheck-lock masks a secret in the outcome and reason of a seen answer', () => {
  run(makeReport(), (f) => {
    lock(f);
    const asked = f.cli('recheck');
    assert.equal(asked.status, 0, `setup: recheck exits 0: ${asked.stdout}${asked.stderr}`);
    assert.ok(asked.lines.includes('asked: C10'), `setup: recheck asks C10: ${asked.stdout}`);
    putJson(join(f.dir, 'recheck-answers.json'), {
      answers: [
        {
          id: 'C10',
          answer: 'seen',
          quote: { time: '09:15:10', text: ASSISTANT_TEXT },
          outcome: { impact: 'Medium', outcome: `The Developer saw ${K} there.`, reason: `The line held ${K} in full.` },
          extraSpend: null,
        },
      ],
    });

    const res = f.cli('recheck-lock');
    assert.equal(res.status, 0, `recheck-lock exits 0: ${res.stdout}${res.stderr}`);
    const text = f.text('locked-recheck.json');
    assert.ok(!text.includes(SECRET), `locked-recheck.json holds no secret\n${text}`);
    assert.ok(!res.stdout.includes(SECRET), 'stdout holds no secret');
    assert.ok(!res.stderr.includes(SECRET), 'stderr holds no secret');

    const locked = JSON.parse(text);
    assert.deepEqual(locked.answers[0].outcome, {
      impact: 'Medium',
      outcome: `The Developer saw ${MASK} there.`,
      reason: `The line held ${MASK} in full.`,
    });
    // The quote held no secret, so no secret-removed notice counts the outcome.
    assert.deepEqual(locked.notices, []);
    assert.deepEqual(res.lines, [
      `skill-review: recheck locked: ${slashes(join(f.dir, 'locked-recheck.json'))}`,
      'C10: seen',
    ]);
  });
});

test('[R64-19] lock leaves an already masked behavior unchanged (boundary)', () => {
  const sentence = `Set ${MASK} first.`;
  run(makeReport({ entry: { behavior: sentence } }), (f) => {
    const { md, json } = lock(f);
    assert.equal(json.observations[0].behavior, sentence);
    const mdLines = md.split(/\r?\n/);
    assert.ok(mdLines.includes(sentence), `locked-report.md holds exactly the sentence\n${md}`);
  });
});

test('[R64-25] lock masks text appended to the mark together with the mark (failure)', () => {
  const appended = 'zzz999secret';
  run(makeReport({ entry: { behavior: `Set ${MASK}${appended} first.` } }), (f) => {
    const { res, md, jsonText, json } = lock(f);
    for (const [name, text] of [['locked-report.md', md], ['locked-report.json', jsonText], ['stdout', res.stdout], ['stderr', res.stderr]]) {
      assert.ok(!text.includes(appended), `${name} holds no secret\n${text}`);
    }
    assert.equal(json.observations[0].behavior, `Set ${MASK} first.`);
    assert.ok(md.split(/\r?\n/).includes(`Set ${MASK} first.`), `locked-report.md holds the masked sentence\n${md}`);
  });
});
