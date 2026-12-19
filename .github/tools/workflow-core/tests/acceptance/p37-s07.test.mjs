import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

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

test('[R170-22] Gate step 1 runs gate-suites.mjs run and names Known failures and Gate suites stopped:', () => {
  const line = lineStarting(section('Gate'), '1. full suite passes');
  assert.ok(line, 'Gate has the line starting "1. full suite passes"');
  includesAll(line, [
    'node .github/skills/pull-work/scripts/gate-suites.mjs run <slug> <PNN>',
    'Known failures',
    'Gate suites stopped:',
  ], 'Gate step 1');
});

test('[R170-23] Review has a Deferred suites line with the deferred run, second pass, and stall markers', () => {
  const matches = section('Review').filter((l) => l.startsWith('- Deferred suites:'));
  assert.equal(matches.length, 1, 'Review has one line starting "- Deferred suites:"');
  includesAll(matches[0], [
    'gate-suites.mjs deferred <slug> <PNN>',
    '--second',
    'docs(<slug>): triage PNN',
    'Next: triage PNN',
    'Audit-',
    'Stall: deferred suites failed twice',
  ], 'Deferred suites line');
});

test('[R170-24] Brief has a line naming Gate suites: and Deferred suites:', () => {
  const line = section('Brief').find((l) => l.includes('Gate suites:') && l.includes('Deferred suites:'));
  assert.ok(line, 'Brief has one line containing both "Gate suites:" and "Deferred suites:"');
});

test('[R171-09] Gate step 2 runs gate-suites.mjs trace and names Traceability stopped: and Next: gate PNN', () => {
  const line = lineStarting(section('Gate'), '2. traceability');
  assert.ok(line, 'Gate has the line starting "2. traceability"');
  includesAll(line, [
    'node .github/skills/pull-work/scripts/gate-suites.mjs trace <slug> <PNN>',
    'Traceability stopped:',
    'Next: gate PNN',
  ], 'Gate step 2');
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

test('[R92-13] Review completion paragraph names gate-suites.mjs deferred before plan-check.mjs', () => {
  const para = section('Review').find((l) => l.includes('plan-check.mjs'));
  assert.ok(para, 'Review has a line containing plan-check.mjs');
  const deferred = para.indexOf('gate-suites.mjs deferred');
  const check = para.indexOf('plan-check.mjs');
  assert.ok(deferred >= 0, 'completion paragraph lacks gate-suites.mjs deferred');
  assert.ok(deferred < check, 'gate-suites.mjs deferred must come before plan-check.mjs');
});

test('[R135-22] Branch Landing step 1 runs gate-suites.mjs landing with Re-verify: and Merge:', () => {
  const line = lineStarting(section('Branch Landing'), '1. ');
  assert.ok(line, 'Branch Landing has step 1');
  includesAll(line, ['gate-suites.mjs landing', 'Re-verify:', 'Merge:'], 'Branch Landing step 1');
});

test('[R140-10] Branch Landing refresh-gate-failed Exit 3 line reruns the Gate with gate-suites.mjs run --full', () => {
  const line = section('Branch Landing').find((l) => l.trimStart().startsWith('- Exit 3')
    && l.includes('refresh-gate-failed'));
  assert.ok(line, 'Branch Landing has the refresh-gate-failed Exit 3 line');
  assert.ok(line.includes('gate-suites.mjs run <slug> <PNN> --full'),
    'Exit 3 line lacks gate-suites.mjs run <slug> <PNN> --full');
});
