import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/work-planner/SKILL.md';
const PLAN_FORMAT = '.github/skills/work-planner/references/PLAN-FORMAT.md';
const PHASE_FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

const MUTATION_FORMS = ['<A> (<stack>)', 'none', 'skipped - <cause>'];

test('[R17-21] work-planner Plan mode runs mutation-check.mjs, names the three choices, and drops legacy markers', () => {
  const all = lines(SKILL);
  const cmd = 'node .github/skills/work-planner/scripts/mutation-check.mjs';
  const cmdIndices = [];
  for (let i = 0; i < all.length; i += 1) {
    if (all[i].includes(cmd)) cmdIndices.push(i);
  }
  assert.equal(
    cmdIndices.length,
    1,
    `${SKILL} must have exactly one line holding "${cmd}"`,
  );

  const start = cmdIndices[0];
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^(?:\d+[a-z]?\.\s|#{1,3}\s)/.test(all[i])) {
      end = i;
      break;
    }
  }
  const stepText = all.slice(start, end).join('\n');

  for (const choice of [
    'continue without mutation (default)',
    'exit to set up mutation',
    'record none',
  ]) {
    assert.ok(
      stepText.includes(choice),
      `Plan mode mutation step must name "${choice}"`,
    );
  }
  assert.ok(
    stepText.includes('--record-none'),
    'Plan mode mutation step must reference --record-none',
  );

  for (const forbidden of ['mutation-addon.mjs', 'Mutation command']) {
    const offending = all.filter((l) => l.includes(forbidden));
    assert.deepEqual(
      offending,
      [],
      `${SKILL} must have no line holding "${forbidden}"`,
    );
  }
});

test('[R17-22] PLAN-FORMAT.md and PHASE-FORMAT.md document the three mutation line forms and legacy skipped handling', () => {
  const planMutationLines = lines(PLAN_FORMAT).filter((l) =>
    l.trimStart().startsWith('- mutation:'),
  );
  assert.ok(
    planMutationLines.length >= 1,
    `${PLAN_FORMAT} must have at least one "- mutation:" line`,
  );
  for (const line of planMutationLines) {
    for (const form of MUTATION_FORMS) {
      assert.ok(
        line.includes(form),
        `${PLAN_FORMAT} mutation line must name "${form}": ${line}`,
      );
    }
  }

  const phaseLines = lines(PHASE_FORMAT);
  const phaseMutationLines = phaseLines.filter((l) =>
    l.trimStart().startsWith('- mutation:'),
  );
  assert.ok(
    phaseMutationLines.length >= 2,
    `${PHASE_FORMAT} must have Gate and Skeleton "- mutation:" lines`,
  );
  for (const line of phaseMutationLines) {
    for (const form of MUTATION_FORMS) {
      assert.ok(
        line.includes(form),
        `${PHASE_FORMAT} mutation line must name "${form}": ${line}`,
      );
    }
  }

  const legacyLine = phaseLines.find(
    (l) => l.includes('unsupported for') && /skipped/i.test(l),
  );
  assert.ok(
    legacyLine !== undefined,
    `${PHASE_FORMAT} must state that a legacy "unsupported for" line runs as skipped`,
  );
});
