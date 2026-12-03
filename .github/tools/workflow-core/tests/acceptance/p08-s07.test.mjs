import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, read, repoRoot } from '../../support/harness.mjs';

const CODE_REVIEW_AGENT = '.github/agents/code-review.agent.md';
const PULL_WORK_SKILL = '.github/skills/pull-work/SKILL.md';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end).join('\n');
}

test('[R122-01] code-review.agent.md and pull-work/SKILL.md require concrete failing input and drop input-less notes', () => {
  assert.equal(existsSync(join(repoRoot, CODE_REVIEW_AGENT)), true, `${CODE_REVIEW_AGENT} must exist`);
  assert.equal(existsSync(join(repoRoot, PULL_WORK_SKILL)), true, `${PULL_WORK_SKILL} must exist`);

  const agentText = read(CODE_REVIEW_AGENT);
  assert.ok(
    agentText.includes('- failing input: <concrete input>'),
    `${CODE_REVIEW_AGENT} must require "- failing input: <concrete input>" on every finding line`,
  );
  assert.match(
    agentText,
    /(?:omit|leave\s+out|skip|drop).*(?:speculative|without\s+a?\s*concrete\s+failing\s+input|lacking\s+a?\s*concrete\s+failing\s+input)|(?:speculative|without\s+a?\s*concrete\s+failing\s+input|lacking\s+a?\s*concrete\s+failing\s+input).*(?:omit|leave\s+out|skip|drop)/is,
    `${CODE_REVIEW_AGENT} must instruct omitting speculative concerns without a concrete failing input`,
  );

  const reviewSection = section(PULL_WORK_SKILL, '## Review');
  assert.ok(
    reviewSection.includes('- failing input: <concrete input>'),
    `${PULL_WORK_SKILL} ## Review must require "- failing input: <concrete input>"`,
  );
  assert.match(
    reviewSection,
    /drop.*(?:input-less|without\s+a?\s*(?:concrete\s+)?failing\s+input|lacking\s+a?\s*(?:concrete\s+)?failing\s+input)/is,
    `${PULL_WORK_SKILL} ## Review must drop any input-less note`,
  );
  assert.ok(
    reviewSection.includes('## Carry-forward'),
    `${PULL_WORK_SKILL} ## Review must name "## Carry-forward" as untouched by input-less notes`,
  );
  assert.ok(
    reviewSection.includes('plan.md'),
    `${PULL_WORK_SKILL} ## Review must name "plan.md" as untouched by input-less notes`,
  );
  assert.ok(
    reviewSection.includes('phase-NN.md'),
    `${PULL_WORK_SKILL} ## Review must name "phase-NN.md" as untouched by input-less notes`,
  );
});

test('[R122-02] pull-work/SKILL.md ## Review Step 1 runs temp probes outside Oracle, cleans up, and handles pass/fail/error', () => {
  const reviewSection = section(PULL_WORK_SKILL, '## Review');

  assert.match(reviewSection, /\bStep 1\b/, `${PULL_WORK_SKILL} ## Review must define Step 1`);
  assert.match(
    reviewSection,
    /outside\s+(?:every\s+)?`?Oracle`?/i,
    `${PULL_WORK_SKILL} ## Review Step 1 must run temporary probes strictly outside Oracle`,
  );
  assert.match(
    reviewSection,
    /\b(?:OS\s+temp|temp\s+dir|tmpdir)\b/i,
    `${PULL_WORK_SKILL} ## Review Step 1 must place temporary probes in the OS temp dir`,
  );
  assert.match(
    reviewSection,
    /(?:delete|deletes|remove|clean\s*up).*before\s+(?:any\s+)?commit\s+or\s+stop/is,
    `${PULL_WORK_SKILL} ## Review Step 1 must delete temporary probe files before any commit or stop`,
  );
  assert.ok(
    reviewSection.includes('- <path>:<line> — checked, holds (probe:'),
    `${PULL_WORK_SKILL} ## Review Step 1 must specify "- <path>:<line> — checked, holds (probe: ...)"`,
  );
  assert.match(
    reviewSection,
    /brief\s+only/i,
    `${PULL_WORK_SKILL} ## Review Step 1 must print the "checked, holds" line in the brief only`,
  );
  assert.ok(
    reviewSection.includes('`build`') && reviewSection.includes('`fix`') && reviewSection.includes('behavior-spec'),
    `${PULL_WORK_SKILL} ## Review must route reproduced defects to build, fix, or behavior-spec`,
  );
  assert.match(
    reviewSection,
    /(?:never|not).*"?checked,\s*holds"?.*(?:error|fail(?:s)?\s+to\s+run|unexecutable)|(?:error|fail(?:s)?\s+to\s+run|unexecutable).*(?:never|not).*"?checked,\s*holds"?/is,
    `${PULL_WORK_SKILL} ## Review Step 1 must never print "checked, holds" on probe execution error`,
  );
});

test('[R122-03] pull-work/SKILL.md ## Review Step 2 measures real data against failure limit with >100x headroom threshold', () => {
  const reviewSection = section(PULL_WORK_SKILL, '## Review');

  assert.match(reviewSection, /\bStep 2\b/, `${PULL_WORK_SKILL} ## Review must define Step 2`);
  assert.match(
    reviewSection,
    /real\s+(?:repository\/product\s+|product\s+|repo\w*\s+)?data/i,
    `${PULL_WORK_SKILL} ## Review Step 2 must measure real repository/product data`,
  );
  assert.match(
    reviewSection,
    />\s*100x\b/,
    `${PULL_WORK_SKILL} ## Review Step 2 must require strictly >100x headroom`,
  );
  assert.ok(
    reviewSection.includes('- <path>:<line> — checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)'),
    `${PULL_WORK_SKILL} ## Review Step 2 must specify "- <path>:<line> — checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)"`,
  );
  assert.match(
    reviewSection,
    /(?:<=|100x\s+or\s+less|unmeasurable|no\s+real\s+data|no\s+measurable).*\bStep 3\b/is,
    `${PULL_WORK_SKILL} ## Review Step 2 must proceed to Step 3 when <=100x or unmeasurable`,
  );
});

test('[R122-04] pull-work/SKILL.md ## Review Step 3 creates a fix Card and never parks findings in Carry-forward', () => {
  const reviewSection = section(PULL_WORK_SKILL, '## Review');

  assert.match(reviewSection, /\bStep 3\b/, `${PULL_WORK_SKILL} ## Review must define Step 3`);
  assert.ok(
    reviewSection.includes('`fix`'),
    `${PULL_WORK_SKILL} ## Review Step 3 must create a fix Card`,
  );
  assert.ok(
    reviewSection.includes('Restores: review - <finding>'),
    `${PULL_WORK_SKILL} ## Review Step 3 must set "Restores: review - <finding>"`,
  );
  assert.match(
    reviewSection,
    /full\s+suite.*Done when|Done when.*full\s+suite/is,
    `${PULL_WORK_SKILL} ## Review Step 3 must use the full suite as Done when`,
  );
  assert.match(
    reviewSection,
    /never\s+park(?:s)?\s+(?:any\s+)?(?:`?code-review`?\s+)?finding.*##\s*Carry-forward/is,
    `${PULL_WORK_SKILL} ## Review must state /pull-work never parks any code-review finding in ## Carry-forward`,
  );
});
