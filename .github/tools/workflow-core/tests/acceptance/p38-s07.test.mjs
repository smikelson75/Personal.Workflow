import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, tempRepo } from '../../support/harness.mjs';

const PLANNER = '.github/skills/work-planner/SKILL.md';
const PULL = '.github/skills/pull-work/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

function section(file, heading) {
  const all = lines(file);
  const level = heading.match(/^#+/)[0].length;
  const start = all.findIndex((l) => l.startsWith(heading));
  assert.ok(start >= 0, `${file} has section ${heading}`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+) /);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return all.slice(start, end);
}

function includesAll(line, markers, where) {
  for (const m of markers) {
    assert.ok(line.includes(m), `${where} lacks marker: ${m}`);
  }
}

test('[R170-44] work-planner Commits has a Suite line check bullet with the check command and markers', () => {
  const matches = section(PLANNER, '## Commits').filter((l) => l.startsWith('- Suite line check:'));
  assert.equal(matches.length, 1, 'Commits has one bullet starting "- Suite line check:"');
  includesAll(matches[0], [
    'node .github/skills/pull-work/scripts/suite-line.mjs check <slug> <PNN>',
    'Suite line not splittable:',
    'Harness run line not usable:',
    'Corrected:',
    '2 rewrites',
    '    - deferral: off - <reason>',
  ], 'Suite line check bullet');
});

test('[R170-45] Phase Review step 2 and Gate step 1 each hold Sibling deferral off:', () => {
  const review = section(PLANNER, '### Phase Review').find((l) => l.startsWith('2. '));
  assert.ok(review, 'Phase Review has step 2');
  assert.ok(review.includes('Sibling deferral off:'), 'Phase Review step 2 lacks Sibling deferral off:');
  const gate = section(PULL, '## Gate').find((l) => l.startsWith('1. '));
  assert.ok(gate, 'Gate has step 1');
  assert.ok(gate.includes('Sibling deferral off:'), 'Gate step 1 lacks Sibling deferral off:');
});

test('[R170-46] the PHASE-FORMAT Skeleton passes suite-line.mjs check and Phase Header holds the deferral line', () => {
  const all = lines(FORMAT);
  const sk = all.findIndex((l) => l.startsWith('## Skeleton'));
  assert.ok(sk >= 0, 'PHASE-FORMAT has ## Skeleton');
  const open = all.findIndex((l, i) => i > sk && l.startsWith('```'));
  assert.ok(open >= 0, 'Skeleton has an opening fence');
  const close = all.findIndex((l, i) => i > open && l.startsWith('```'));
  assert.ok(close > open, 'Skeleton has a closing fence');
  const skeleton = `${all.slice(open + 1, close).join('\n')}\n`;

  const header = section(FORMAT, '## Phase Header');
  assert.ok(header.includes('    - deferral: off - <reason>'),
    'Phase Header lacks the line "    - deferral: off - <reason>"');

  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-02.md', skeleton);
    const res = repo.run('.github/skills/pull-work/scripts/suite-line.mjs', ['check', 'calc', 'P02']);
    assert.equal(res.status, 0, `suite-line.mjs check exits 0; stdout: ${res.stdout} stderr: ${res.stderr.slice(0, 300)}`);
  } finally {
    repo.cleanup();
  }
});

test('[R150-43] Dispatch step 2 and the Mutation Fix Rounds Exit 1 bullet hold done-when: no usable runner', () => {
  const step = section(PULL, '## Dispatch').find((l) => l.startsWith('2. '));
  assert.ok(step, 'Dispatch has step 2');
  includesAll(step, ['done-when: no usable runner', 'Next', 'unchanged'], 'Dispatch step 2');
  const exit1 = section(PULL, '## Mutation Fix Rounds').find((l) => l.startsWith('- Exit 1'));
  assert.ok(exit1, 'Mutation Fix Rounds has an Exit 1 bullet');
  assert.ok(exit1.includes('done-when: no usable runner'), 'Exit 1 bullet lacks done-when: no usable runner');
});
