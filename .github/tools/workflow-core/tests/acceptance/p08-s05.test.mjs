import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';
const PLAN_FORMAT = '.github/skills/work-planner/references/PLAN-FORMAT.md';

function section(rel, heading) {
  const all = lines(rel);
  const level = heading.match(/^#+/)[0].length;
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+)\s/);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end).join('\n');
}

test('[R119-01] work-planner Plan mode peeks at later-phase persisted shapes before finalizing Decisions', () => {
  const planSection = section(WORK_PLANNER, '### Plan');
  assert.match(planSection, /persisted[- ]shape|shared[- ]shape/i, 'Plan mode must describe the persisted-shape peek');
  assert.match(planSection, /later[- ]phase/i, 'Plan mode must inspect later-phase spec requirements');
  assert.match(planSection, /Decisions/, 'Plan mode must peek before finalizing shared-shape Decisions');
  assert.match(
    planSection,
    /\/behavior-spec\s+<slug>/,
    'Plan mode must redirect to /behavior-spec <slug> on an unresolved gap or conflict',
  );
});

test('[R119-02] work-planner Plan mode halts PNN on cross-plan baseline failures with carry-forward PNN', () => {
  const skillText = read(WORK_PLANNER);
  const planSection = section(WORK_PLANNER, '### Plan');
  const commitsSection = section(WORK_PLANNER, '## Commits');

  assert.match(planSection, /Known [Ff]ailures/, 'Plan mode must distinguish failures outside Known Failures');
  assert.match(planSection, /## Carry-forward/, 'Plan mode must record cross-plan holds in ## Carry-forward');
  assert.match(planSection, /carry-forward PNN/, 'Plan mode must set Next: carry-forward PNN on halt');
  assert.match(planSection, /P01[\s\S]*minimal `plan\.md`|minimal `plan\.md`[\s\S]*P01/i, 'Plan mode must specify minimal plan.md on a P01 halt');
  assert.match(
    `${planSection}\n${commitsSection}`,
    /docs\(<slug>\): hold PNN on cross-plan failure/,
    'work-planner must specify commit message docs(<slug>): hold PNN on cross-plan failure',
  );
  assert.match(planSection, /\/work-planner\s+<[^>]+>/, 'Plan mode must print a target prompt on halt');
  assert.match(
    planSection,
    /Continue: run \/work-planner <slug> in a fresh Conversation\./,
    'Plan mode must end a halt with Continue: run /work-planner <slug> in a fresh Conversation.',
  );
  assert.ok(skillText.includes('carry-forward PNN'), 'work-planner SKILL.md must document carry-forward PNN');
});

test('[R119-03] work-planner Carry-forward mode verifies carry-forward PNN holds once and resumes Plan or stays halted', () => {
  const cfSection = section(WORK_PLANNER, '### Carry-forward');
  const commitsSection = section(WORK_PLANNER, '## Commits');

  assert.match(cfSection, /carry-forward PNN/, 'Carry-forward mode must handle Next: carry-forward PNN');
  assert.match(cfSection, /once/i, 'Carry-forward mode must re-run each failing-suite command once');
  assert.match(cfSection, /Next:\s*plan PNN|plan PNN/, 'Carry-forward mode must set Next: plan PNN when all holds pass');
  assert.match(
    `${cfSection}\n${commitsSection}`,
    /docs\(<slug>\): clear carry-forward/,
    'Carry-forward mode must commit docs(<slug>): clear carry-forward',
  );
  assert.match(cfSection, /Plan`? mode|resume.*Plan/i, 'Carry-forward mode must resume Plan mode when holds clear');
  assert.match(
    cfSection,
    /keep.*carry-forward PNN|stays?.*carry-forward PNN/i,
    'Carry-forward mode must keep Next: carry-forward PNN when any hold still fails',
  );
  assert.match(cfSection, /reprint/i, 'Carry-forward mode must reprint prompts when any hold still fails');
});

test('[R120-01] work-planner and PLAN-FORMAT.md document ## Carry-forward entry kinds and sole clearing owner', () => {
  const skillText = read(WORK_PLANNER);
  const cfFormat = section(PLAN_FORMAT, '## Carry-forward');
  const nextFormat = section(PLAN_FORMAT, '## Next Line');

  assert.match(cfFormat, /P0N -> P0N\+k:\s*<note>/, 'PLAN-FORMAT.md ## Carry-forward must document P0N -> P0N+k: <note>');
  assert.match(cfFormat, /PNN:/, 'PLAN-FORMAT.md ## Carry-forward must document legacy PNN: acceptance');
  assert.match(cfFormat, /failing[- ]suite/i, 'PLAN-FORMAT.md ## Carry-forward must document failing-suite closing holds');
  assert.match(cfFormat, /spec[- ]gap/i, 'PLAN-FORMAT.md ## Carry-forward must document spec-gap closing holds');
  assert.match(cfFormat, /commit hash/i, 'PLAN-FORMAT.md ## Carry-forward must require spec commit hash on spec-gap holds');
  assert.match(cfFormat, /work-planner/, 'PLAN-FORMAT.md ## Carry-forward must name work-planner as the sole clearing owner');
  assert.match(nextFormat, /carry-forward PNN/, 'PLAN-FORMAT.md ## Next Line must list carry-forward PNN');
  assert.match(nextFormat, /`carry-forward`/, 'PLAN-FORMAT.md ## Next Line must list carry-forward');

  assert.match(
    skillText,
    /sole.*clear|only.*work-planner.*remov|work-planner.*sole.*owner/i,
    'work-planner SKILL.md must name work-planner as the sole clearing owner of ## Carry-forward',
  );
});

test('[R120-02] work-planner Carry-forward mode verifies closing holds at Next: carry-forward and closes or prompts in order', () => {
  const cfSection = section(WORK_PLANNER, '### Carry-forward');
  const commitsSection = section(WORK_PLANNER, '## Commits');

  assert.match(cfSection, /`?carry-forward`?/, 'Carry-forward mode must handle Next: carry-forward');
  assert.match(cfSection, /Reconcile/, 'Carry-forward mode must verify same-product spec-gap holds via Reconcile');
  assert.match(cfSection, /sibling|diff/i, 'Carry-forward mode must verify sibling spec-gap holds via commit/diff check');
  assert.match(cfSection, /PNN\+1/, 'Carry-forward mode must plan PNN+1 for uncovered intra-plan staging notes');
  assert.match(cfSection, /cite|covering/i, 'Carry-forward mode must cite covering work when clearing staging notes');
  assert.match(cfSection, /Next actions \(in order\):/, 'Carry-forward mode must print Next actions (in order): when holds remain');
  assert.match(
    `${cfSection}\n${commitsSection}`,
    /docs\(<slug>\): clear carry-forward/,
    'Carry-forward mode must commit partial clears as docs(<slug>): clear carry-forward',
  );
  assert.match(cfSection, /Next:\s*done|`done`/, 'Carry-forward mode must set Next: done when all entries clear');
  assert.match(
    `${cfSection}\n${commitsSection}`,
    /docs\(<slug>\): close plan/,
    'Carry-forward mode must commit docs(<slug>): close plan when closing the plan',
  );
});
