import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';

function section(prefix) {
  const all = lines(SKILL);
  const start = all.findIndex((l) => l.startsWith(`## ${prefix}`));
  assert.ok(start >= 0, `section ## ${prefix} exists`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) { end = i; break; }
  }
  return all.slice(start, end);
}

const lineStarting = (sec, start) => sec.find((l) => l.startsWith(start));

function includesAll(line, markers, where) {
  for (const m of markers) {
    assert.ok(line.includes(m), `${where} lacks marker: ${m}`);
  }
}

test('[R170-22] Gate step 2 runs gate-suites.mjs run and names Known failures and Gate suites stopped:', () => {
  const line = lineStarting(section('Gate'), '2. full suite');
  assert.ok(line, 'Gate has the line starting "2. full suite"');
  includesAll(line, [
    'node .github/skills/pull-work/scripts/gate-suites.mjs run <slug> <PNN>',
    'Known failures',
    'Gate suites stopped:',
  ], 'Gate step 2');
});

test('[R170-23] pull-work has no deferred suite run', () => {
  for (const line of lines(SKILL)) {
    assert.ok(!line.includes('gate-suites.mjs deferred'), `a line names gate-suites.mjs deferred: ${line}`);
    assert.ok(!line.includes('Deferred suites'), `a line names Deferred suites: ${line}`);
  }
});

test('[R170-24] Brief has a line naming Gate suites: and none naming Deferred suites:', () => {
  const brief = section('Brief');
  assert.ok(brief.some((l) => l.includes('Gate suites:')), 'Brief has a line containing "Gate suites:"');
  assert.ok(!brief.some((l) => l.includes('Deferred suites:')), 'Brief still names "Deferred suites:"');
});

test('[R171-09] Gate step 3 runs gate-suites.mjs trace and names Traceability stopped: and Next: gate PNN', () => {
  const line = lineStarting(section('Gate'), '3. traceability');
  assert.ok(line, 'Gate has the line starting "3. traceability"');
  includesAll(line, [
    'node .github/skills/pull-work/scripts/gate-suites.mjs trace <slug> <PNN>',
    'Traceability stopped:',
    'Next: gate PNN',
  ], 'Gate step 3');
});

test('[R171-10] PHASE-FORMAT traceability lines use gate-suites.mjs trace and the suite line says TAP', () => {
  const all = lines(FORMAT);
  const trace = all.filter((l) => l.startsWith('  - traceability:'));
  assert.equal(trace.length, 2, 'header and Skeleton each have one "  - traceability:" line');
  for (const l of trace) {
    assert.ok(l.includes('gate-suites.mjs trace'), `traceability line lacks gate-suites.mjs trace: ${l}`);
  }
  const suite = all.find((l) => l.startsWith('  - suite:'));
  assert.ok(suite, 'header has a "  - suite:" line');
  assert.ok(suite.includes('TAP'), 'header suite line lacks TAP');
});

test('[R92-13] Review completion paragraph names plan-check.mjs and no deferred suite run', () => {
  const para = section('Review').find((l) => l.includes('plan-check.mjs'));
  assert.ok(para, 'Review has a line containing plan-check.mjs');
  assert.ok(!para.includes('gate-suites.mjs deferred'), 'completion paragraph still names gate-suites.mjs deferred');
});

test('[R135-22] Branch Landing step 1 runs gate-suites.mjs landing with Re-verify: and Merge:', () => {
  const line = lineStarting(section('Branch Landing'), '1. ');
  assert.ok(line, 'Branch Landing has step 1');
  includesAll(line, ['gate-suites.mjs landing', 'Re-verify:', 'Merge:'], 'Branch Landing step 1');
});

test('[R140-10] Branch Landing refresh-gate-failed Exit 3 line reruns the Gate with gate-suites.mjs run and no --full', () => {
  const line = section('Branch Landing').find((l) => l.trimStart().startsWith('- Exit 3')
    && l.includes('refresh-gate-failed'));
  assert.ok(line, 'Branch Landing has the refresh-gate-failed Exit 3 line');
  assert.ok(line.includes('gate-suites.mjs run <slug> <PNN>'),
    'Exit 3 line lacks gate-suites.mjs run <slug> <PNN>');
  assert.ok(!line.includes('--full'), 'Exit 3 line still names --full');
});
