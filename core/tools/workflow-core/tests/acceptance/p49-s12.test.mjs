import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const PLAN_FORMAT = 'core/skills/work-planner/references/PLAN-FORMAT.md';

function section(name) {
  const all = lines(SKILL);
  const start = all.findIndex((l) => l === `## ${name}` || l.startsWith(`## ${name} (`));
  assert.ok(start >= 0, `SKILL.md has the section ## ${name}`);
  const next = all.findIndex((l, i) => i > start && l.startsWith('## '));
  return all.slice(start + 1, next < 0 ? all.length : next);
}

const startingWith = (list, start) => list.filter((l) => l.startsWith(start));

function onlyLine(list, start) {
  const hits = startingWith(list, start);
  assert.equal(hits.length, 1, `one line starts "${start}"`);
  return hits[0];
}

function assertHolds(text, markers, where) {
  for (const marker of markers) {
    assert.ok(text.includes(marker), `${where} lacks: ${marker}`);
  }
}

function assertLacks(text, markers, where) {
  for (const marker of markers) {
    assert.ok(!text.includes(marker), `${where} still holds: ${marker}`);
  }
}

function assertInOrder(text, patterns, where) {
  let rest = text;
  for (const pattern of patterns) {
    const hit = pattern.exec(rest);
    assert.ok(hit, `${where} lacks ${pattern} after the markers before it`);
    rest = rest.slice(hit.index + hit[0].length);
  }
}

test('[R170-63] Gate orders its steps through phase-step.mjs and Route sends gate and review to it', () => {
  const gate = section('Gate');
  const order = onlyLine(gate, '- Order:');
  assertHolds(order, ['phase-step.mjs <slug> <PNN>'], '- Order: line');

  const rows = section('Route')
    .filter((l) => l.startsWith('|'))
    .map((l) => l.split('|').map((cell) => cell.trim()));
  for (const mode of ['gate', 'review']) {
    const row = rows.find((cells) => cells[1].includes(`\`${mode}\``));
    assert.ok(row, `Route has a row for mode ${mode}`);
    assert.match(row[2], /Gate|phase-step\.mjs/, `Route sends mode ${mode} to Gate`);
  }

  const steps = gate.filter((l) => /^\d+\. /.test(l));
  const starts = ['1. mutation', '2. full suite', '3. traceability', '4. locked oracle files'];
  assert.deepEqual(
    steps.map((l, i) => (starts[i] && l.startsWith(starts[i]) ? starts[i] : l)),
    starts,
  );
});

test('[R122-15] Review commits its completion before mutation and suite, and Dispatch sets Next: review PNN', () => {
  const review = section('Review');
  assert.ok(
    review.some((l) => l.includes('docs(<slug>): complete PNN review') && l.includes('Next: gate PNN')),
    'Review has a line with "docs(<slug>): complete PNN review" and "Next: gate PNN"',
  );
  assertHolds(review.join('\n'), ['before the mutation step and the full suite'], '## Review');

  const last = section('Dispatch')
    .filter((l) => l.trim() !== '')
    .at(-1);
  assertHolds(last, ['Next: review PNN', '`completed`', '`Review`', '`Next`'], 'last paragraph of Dispatch');
});

test('[R128-35] Mutation Fix Rounds holds the six verbs and the take-back line, with no cap', () => {
  const rounds = section('Mutation Fix Rounds');
  const text = rounds.join('\n');
  for (const verb of ['open', 'check', 'fail', 'verdict', 'settle', 'late']) {
    assert.match(text, new RegExp(`mutation-round\\.mjs ${verb}\\b`), `lacks the ${verb} command`);
  }
  assert.doesNotMatch(text, /mutation-round\.mjs cap\b/);
  assert.deepEqual(startingWith(rounds, '- Exit 6:'), []);
  assertHolds(onlyLine(rounds, '- Take back:'), ['--took-back'], '- Take back: line');
  assertLacks(section('Escalate Only').join('\n'), ['waiver cap'], '## Escalate Only');
});

test('[R204-05] Mutation Fix Rounds has one Settle line that names phase-lead once, settle, and Review', () => {
  const line = onlyLine(section('Mutation Fix Rounds'), '- Settle:');
  assertHolds(line, ['phase-lead', 'once', 'settle', 'Review'], '- Settle: line');
});

test('[R201-06] Late Fix section has its seven labeled lines and their markers', () => {
  const late = section('Late Fix');
  const labels = ['- Applies:', '- Round:', '- Review:', '- Mutation:', '- Rerun:', '- Stop:', '- Limit:'];
  const labeled = labels.flatMap((label) => {
    const hits = startingWith(late, label);
    assert.ok(hits.length > 0, `Late Fix has a line starting "${label}"`);
    return hits;
  });
  assertHolds(
    labeled.join('\n'),
    [
      'late-fix.mjs open',
      '--finding',
      'Late-Fix: <PNN> <SNN>',
      '- **Late Fix:** round <r>',
      'mutation-round.mjs late',
      'gate-suites.mjs rerun',
      'sibling-test-setup',
      'Late Fix stopped: <reason>',
      'Next: blocked SNN',
    ],
    'the labeled Late Fix lines',
  );
  assertHolds(startingWith(late, '- Review:').join('\n'), ['--finding'], '- Review: line');
});

test('[R201-07] no deferred suite run is left, and Triage sends a failing test to Late Fix', () => {
  assertLacks(
    lines(SKILL).join('\n'),
    ['gate-suites.mjs deferred', 'Deferred suites', '--full', 'fix-commits.mjs'],
    'SKILL.md',
  );

  const triage = section('Triage');
  assert.ok(
    triage.some((l) => /failing test/i.test(l) && l.includes('Late Fix')),
    'Triage has a line that sends a failing test to Late Fix',
  );
  onlyLine(triage, '| owned scenario ID with no test');
  onlyLine(triage, '| oracle file changed since the lock');
});

test('[R146-08] the lines of the old order are gone and the Exit 5 line names Settle', () => {
  assertLacks(
    lines(SKILL).join('\n'),
    [
      'Reviews every code `Phase` after the gate passes',
      'Pass sets `Next: review PNN`',
      'Runs only when Gate step 4 exits 2',
      'Mutation fixes:',
      'leaves out the sibling suites',
    ],
    'SKILL.md',
  );
  const exit5 = onlyLine(section('Mutation Fix Rounds'), '- Exit 5:');
  assertHolds(exit5, ['Settle'], '- Exit 5: line');
  assertLacks(exit5, ['block SNN'], '- Exit 5: line');
});

test('[R207-08] Branch Landing runs landing-checks.mjs in step 2d and prints its lines after step 2c', () => {
  const landing = section('Branch Landing');
  assertHolds(onlyLine(landing, '2d. '), ['landing-checks.mjs'], 'step 2d');

  const print = onlyLine(
    landing.map((l) => l.trim()),
    'Then print',
  );
  assertInOrder(print, [/Landing Audit/, /Tracked Docs:/, /\b2c\b/, /\b2d\b/, /question/], 'Then print line');
});

test('[R201-08] the formats have the Late Fix field and the new meaning of review PNN and gate PNN', () => {
  const phase = lines(PHASE_FORMAT);
  const start = phase.indexOf('## Card Schema');
  assert.ok(start >= 0, 'PHASE-FORMAT has ## Card Schema');
  const end = phase.findIndex((l, i) => i > start && l.startsWith('## '));
  assert.ok(
    phase.slice(start, end).some((l) => /^- \*\*Late Fix:?\*\*/.test(l)),
    'Card Schema has a - **Late Fix** field',
  );
  assertLacks(phase.join('\n'), ['at most 3 fix rounds'], 'PHASE-FORMAT');

  const plan = lines(PLAN_FORMAT);
  const review = onlyLine(plan, '- `review PNN`');
  assertHolds(review, ['every slice is `completed`'], 'review PNN line');
  const gate = onlyLine(plan, '- `gate PNN`');
  assertHolds(gate, ['`Review`', 'completed'], 'gate PNN line');
  assertLacks(gate, ['every slice is `completed`'], 'gate PNN line');
});

test('[R201-11] the Late Fix, fix-round, and Brief lines name what the new order needs', () => {
  const round = startingWith(section('Late Fix'), '- Round:').join('\n');
  assertHolds(round, ['`main`', '`small`', 'suite.workflow.json'], '- Round: line');

  const rounds = section('Mutation Fix Rounds');
  assertHolds(onlyLine(rounds, '- Settle:'), ['Review round'], '- Settle: line');
  const exit4 = onlyLine(rounds, '- Exit 4:');
  assertHolds(exit4, ['--rejected', '--took-back'], '- Exit 4: line');
  assertLacks(exit4, ['approve|reject'], '- Exit 4: line');
  assertHolds(onlyLine(rounds, '- Exit 0:'), ['Commit:'], '- Exit 0: line');

  assertHolds(section('Brief').join('\n'), ['Passed by itself:', 'Late Fix rerun:'], '## Brief');
});

test('[R135-27] Branch Landing step 1 and the refresh-gate-failed line send a break to Late Fix', () => {
  const landing = section('Branch Landing');
  const exit3 = landing.filter((l) => l.trimStart().startsWith('- Exit 3') && l.includes('refresh-gate-failed'));
  assert.equal(exit3.length, 1, 'Branch Landing has one refresh-gate-failed Exit 3 line');
  for (const [line, where] of [
    [onlyLine(landing, '1. '), 'step 1'],
    [exit3[0], 'the Exit 3 line'],
  ]) {
    assertHolds(line, ['## Late Fix', '`standard`'], where);
    assertLacks(line, ['--full'], where);
  }
});
