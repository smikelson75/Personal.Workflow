import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function section(heading) {
  const all = lines(SKILL);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${SKILL} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

function hasLine(body, needles) {
  return body.some((l) => needles.every((n) => l.includes(n)));
}

test('[R128-14] pull-work has a Mutation Fix Rounds section naming each mutation-fix.mjs command, commit subject, and the once-dispatch rule', () => {
  const body = section('## Mutation Fix Rounds');
  const needles = [
    'mutation-fix.mjs card <slug> <PNN>',
    'mutation-fix.mjs fail <slug> <PNN> <cause>',
    'mutation-fix.mjs rerun <slug> <PNN>',
    'mutation-fix.mjs verdict <slug> <PNN>',
    'mutation-fix.mjs decide <slug> <PNN>',
    'test(<slug>): kill PNN mutation survivors',
    'docs(<slug>): block SNN',
  ];
  for (const n of needles) {
    assert.ok(hasLine(body, [n]), `## Mutation Fix Rounds must have a line containing ${n}`);
  }
  assert.ok(
    hasLine(body, ['senior-engineer', 'once', 'Equivalent claims']),
    '## Mutation Fix Rounds must have a line containing senior-engineer, once, and Equivalent claims',
  );
});

test('[R128-15] pull-work Commits has the mutation fix row, Triage drops surviving mutant, Escalation has the Mutation fix line', () => {
  const commits = section('## Commits');
  assert.ok(
    hasLine(commits, ['test(<slug>): kill PNN mutation survivors']),
    '## Commits must have a row containing test(<slug>): kill PNN mutation survivors',
  );
  const triage = section('## Triage');
  assert.deepEqual(
    triage.filter((l) => l.includes('surviving mutant')),
    [],
    '## Triage must have no line containing "surviving mutant"',
  );
  const escalation = section('## Escalation');
  assert.ok(
    escalation.some((l) => l.trimStart().startsWith('- Mutation fix:')),
    '## Escalation must have a line starting "- Mutation fix:"',
  );
});

test('[R129-11] pull-work dispatches mutation-reviewer only after a passing round, escalates on exit 5, and declines non-interactively', () => {
  const body = section('## Mutation Fix Rounds');
  assert.ok(
    hasLine(body, ['mutation-reviewer', 'Mutation review packet:']),
    '## Mutation Fix Rounds must have a line containing mutation-reviewer and "Mutation review packet:"',
  );
  assert.ok(
    hasLine(body, ['mutation-reviewer', 'never', 'exit 0', 'exit 1', 'failed round']),
    '## Mutation Fix Rounds must have a line containing mutation-reviewer, never, exit 0, exit 1, and failed round',
  );
  const escalate = section('## Escalate Only');
  assert.ok(
    hasLine(escalate, ['mutation-fix.mjs', 'exit 5']),
    '## Escalate Only must have a line containing mutation-fix.mjs and exit 5',
  );
  assert.ok(
    lines(SKILL).some((l) => l.includes('non-interactive') && l.includes('decline')),
    `${SKILL} must have a line containing non-interactive and decline`,
  );
});
