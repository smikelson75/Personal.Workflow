import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo } from '../../support/harness.mjs';

const TRACKED_DOCS = '.github/skills/pull-work/scripts/tracked-docs.mjs';
const PLAN_CHECK = '.github/skills/pull-work/scripts/plan-check.mjs';

// Built from code points so this file never holds the raw characters.
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);
const CARRIAGE_RETURN = String.fromCharCode(0x000d);

const DOC_SPEC = `# Behavior Spec - calc

## Requirements

### R1 - sample
- Rules:
  - sample rule
`;

test('[R139-11] tracked-docs.mjs check reports a second tag line that holds U+2028, U+2029, or a lone CR', () => {
  for (const [label, separator] of [
    ['U+2028', LINE_SEPARATOR],
    ['U+2029', PARAGRAPH_SEPARATOR],
    ['lone CR', CARRIAGE_RETURN],
  ]) {
    const repo = tempRepo();
    try {
      repo.write('.workflow/specs/calc-spec.md', DOC_SPEC);
      repo.write(
        'README.md',
        `# Project\n\n<!-- tracked-doc: calc -->\n\n<!-- tracked-doc: calc -->${separator}note\n`,
      );
      repo.commit('init');

      const res = repo.run(TRACKED_DOCS, ['check']);

      assert.equal(res.stdout, 'README.md:5: more than one tag line\n', `${label}: stdout`);
      assert.equal(res.status, 1, `${label}: exit code, stderr: ${res.stderr}`);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R15-12] plan-check.mjs reports an uncovered quality threshold whose name holds U+2028 at Next: done', () => {
  const spec = `# Behavior Spec - demo

## Requirements

### R1 - a
- Rules:
  - a

## Quality Thresholds
- Latency -> x
- Cold${LINE_SEPARATOR}start -> y
`;
  const plan = `# Plan - demo

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | first | completed | R1, Q-latency |

## Current state

- harness: something
- suite baseline: something
- in place: something

- gap to spec: none
- Next: done
`;
  const repo = tempRepo();
  try {
    repo.write('.workflow/specs/demo-spec.md', spec);
    repo.write('.workflow/plans/demo/plan.md', plan);
    repo.commit('docs(demo): fixture');

    const res = repo.run(PLAN_CHECK, ['demo', 'P01']);
    const errLines = res.stderr.split(/\r?\n/).filter((line) => line.trim() !== '');

    assert.deepEqual(errLines, [
      'gap mismatch: expected Q-cold-start but found none',
      'Next is done with uncovered IDs: Q-cold-start',
    ]);
    assert.equal(res.status, 1);
  } finally {
    repo.cleanup();
  }
});
