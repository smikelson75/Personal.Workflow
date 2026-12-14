import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, read, repoRoot } from '../../support/harness.mjs';

const CODE_REVIEW_AGENT = '.github/agents/code-review.agent.md';
const PHASE_LEAD_AGENT = '.github/agents/phase-lead.agent.md';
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
  for (const marker of ['failing input:', 'proof:']) {
    assert.ok(agentText.includes(marker), `${CODE_REVIEW_AGENT} must contain "${marker}"`);
  }

  const reviewSection = section(PULL_WORK_SKILL, '## Review');
  for (const marker of ['failing input:', 'proof:', 'no failing input or proof']) {
    assert.ok(reviewSection.includes(marker), `${PULL_WORK_SKILL} ## Review must contain "${marker}"`);
  }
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

test('[R122-02] phase-lead.agent.md Step 1 runs temp probes in the OS temp folder, deletes them, and never claims holds when a probe cannot run', () => {
  assert.equal(existsSync(join(repoRoot, PHASE_LEAD_AGENT)), true, `${PHASE_LEAD_AGENT} must exist`);
  const text = read(PHASE_LEAD_AGENT);

  assert.match(text, /\bStep 1\b/, `${PHASE_LEAD_AGENT} must define Step 1`);
  assert.match(text, /OS\s+temp\s+folder/i, `${PHASE_LEAD_AGENT} Step 1 must place temporary probes in the OS temp folder`);
  assert.match(
    text,
    /delete\s+each\s+probe\s+before\s+it\s+returns/i,
    `${PHASE_LEAD_AGENT} Step 1 must delete each probe before it returns`,
  );
  assert.ok(
    text.includes('checked, holds (probe:'),
    `${PHASE_LEAD_AGENT} Step 1 must specify "checked, holds (probe: ...)"`,
  );
  assert.match(
    text,
    /never\s+(?:print\s+|write\s+|report\s+)?`?"?checked,\s*holds"?`?.{0,120}probe.{0,40}cannot\s+run|probe\s+cannot\s+run.{0,120}never\s+(?:print\s+|write\s+|report\s+)?`?"?checked,\s*holds/is,
    `${PHASE_LEAD_AGENT} Step 1 must never use "checked, holds" when a probe cannot run`,
  );
  assert.ok(text.includes('Stop:'), `${PHASE_LEAD_AGENT} must define a "Stop:" outcome`);
  assert.ok(text.includes('spec-gap'), `${PHASE_LEAD_AGENT} must name "spec-gap"`);
});

test('[R122-03] phase-lead.agent.md Step 2 measures real data against the failure limit with >100x headroom threshold', () => {
  assert.equal(existsSync(join(repoRoot, PHASE_LEAD_AGENT)), true, `${PHASE_LEAD_AGENT} must exist`);
  const text = read(PHASE_LEAD_AGENT);

  assert.match(text, /\bStep 2\b/, `${PHASE_LEAD_AGENT} must define Step 2`);
  assert.match(
    text,
    /real\s+(?:repository\s+or\s+product|repository\/product|product|repo\w*)\s+data/i,
    `${PHASE_LEAD_AGENT} Step 2 must measure real repository or product data`,
  );
  assert.match(text, />\s*100x\b/, `${PHASE_LEAD_AGENT} Step 2 must require strictly >100x headroom`);
  assert.ok(
    text.includes('checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)'),
    `${PHASE_LEAD_AGENT} Step 2 must specify "checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)"`,
  );
  assert.match(
    text,
    /(?:100x\s+or\s+less|no\s+real\s+data).*\bStep 3\b/is,
    `${PHASE_LEAD_AGENT} Step 2 must send 100x or less, or no real data, to Step 3`,
  );
});

test('[R122-04] pull-work/SKILL.md ## Review fix Card cites a merged finding, uses the done-when.mjs review line as Done when, and never parks findings in Carry-forward', () => {
  const reviewSection = section(PULL_WORK_SKILL, '## Review');

  assert.ok(reviewSection.includes('`fix`'), `${PULL_WORK_SKILL} ## Review must create a fix Card`);
  assert.ok(
    reviewSection.includes('Restores: review - <merged finding>'),
    `${PULL_WORK_SKILL} ## Review must set "Restores: review - <merged finding>"`,
  );
  assert.ok(
    reviewSection.includes('node .github/skills/pull-work/scripts/done-when.mjs review <slug> <PNN>'),
    `${PULL_WORK_SKILL} ## Review must use the done-when.mjs review line as Done when`,
  );
  assert.match(
    reviewSection,
    /never\s+park(?:s)?\s+(?:any\s+)?(?:`?code-review`?\s+)?finding.*##\s*Carry-forward/is,
    `${PULL_WORK_SKILL} ## Review must state /pull-work never parks any code-review finding in ## Carry-forward`,
  );
});
