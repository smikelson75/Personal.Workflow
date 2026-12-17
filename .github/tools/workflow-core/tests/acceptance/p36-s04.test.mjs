import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const PULL = '.github/skills/pull-work/SKILL.md';
const PLANNER = '.github/skills/work-planner/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';
const OWN = 'done-when.mjs own <slug> <PNN> <SNN>';
const BEFORE = 'done-when.mjs before <slug> <PNN> <SNN>';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing in ${path}`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(sectionLines, prefix) {
  const found = sectionLines.filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `expected exactly one line starting ${prefix}, found ${found.length}`);
  return found[0];
}

const plain = (text) => text.replace(/`/g, '').toLowerCase();
const hasWord = (text, marker) => plain(text).includes(plain(marker));

test('[R150-30] PHASE-FORMAT Done when schema line names done-when.mjs own and no Oracle folder or glob; skeleton holds no placeholder', () => {
  const doneLines = lines(FORMAT).filter((line) => line.startsWith('- **Done when:**'));
  assert.ok(doneLines.length >= 2, `expected schema and skeleton Done when lines, found ${doneLines.length}`);
  const schema = doneLines[0];
  const skeleton = doneLines[doneLines.length - 1];
  assert.ok(schema.includes(OWN), 'schema line lacks done-when.mjs own command');
  assert.ok(hasWord(schema, 'never an Oracle folder or a glob'), 'schema line lacks "never an Oracle folder or a glob"');
  assert.ok(!skeleton.includes('{regression-exclude}'), 'skeleton Done when line holds {regression-exclude}');
});

test('[R150-31] PHASE-FORMAT Materializing Done When has one line on new Cards holding no {regression-exclude} and earlier Cards materializing as before', () => {
  const sec = section(FORMAT, '## Materializing Done When');
  const found = sec.filter((line) => line.includes('{regression-exclude}') && hasWord(line, 'as before'));
  assert.equal(found.length, 1, `expected one line naming {regression-exclude} and "as before", found ${found.length}`);
  assert.ok(hasWord(found[0], 'newly written'), 'line lacks "newly written"');
  assert.ok(hasWord(found[0], 'written earlier'), 'line lacks "written earlier"');
});

test('[R150-32] work-planner Plan mode has one 4b. Done when: line naming done-when.mjs own and the by-hand rule for setup Cards', () => {
  const line = only(section(PLANNER, '### Plan'), '4b. Done when:');
  assert.ok(line.includes(OWN), '4b lacks done-when.mjs own command');
  assert.ok(hasWord(line, 'setup'), '4b lacks setup');
  assert.ok(hasWord(line, 'by hand'), '4b lacks the by-hand rule');
});

test('[R150-33] pull-work Dispatch step 5 runs the same Done when and nothing wider; one Older tests line routes a break to Triage', () => {
  const dispatch = section(PULL, '## Dispatch');
  const step5 = only(dispatch, '5. ');
  assert.ok(hasWord(step5, 'same Done when'), 'step 5 lacks "same Done when"');
  assert.ok(hasWord(step5, 'nothing wider'), 'step 5 lacks "nothing wider"');
  const older = only(dispatch, '- Older tests:');
  assert.ok(hasWord(older, 'does not stop'), 'Older tests line lacks "does not stop"');
  assert.ok(older.includes('Triage'), 'Older tests line lacks Triage');
});

test('[R150-34] Review Exit 0 line names done-when.mjs own and no skill file names done-when.mjs review', () => {
  const line = only(section(PULL, '## Review'), '  - Exit 0: write one ');
  assert.ok(line.includes(OWN), 'Review Exit 0 line lacks done-when.mjs own command');
  for (const path of [PULL, PLANNER, FORMAT]) {
    const hit = lines(path).find((l) => l.includes('done-when.mjs review'));
    assert.equal(hit, undefined, `${path} still names done-when.mjs review`);
  }
});

test('[R169-07] PHASE-FORMAT Pre-Dispatch Check names done-when.mjs before, has one bullet each for fails, passes, runs, none, and never runs the materialized Done when', () => {
  const sec = section(FORMAT, '## Pre-Dispatch Check');
  assert.ok(sec.some((line) => line.includes(BEFORE)), 'section lacks done-when.mjs before command');
  for (const word of ['fails', 'passes', 'runs', 'none']) {
    const bullets = sec.filter((line) => new RegExp(`^- \`?${word}\`?(:|\\b)`).test(line));
    assert.equal(bullets.length, 1, `expected one bullet for ${word}, found ${bullets.length}`);
  }
  assert.ok(!sec.some((line) => line.includes('materialized `Done when`')), 'a line still says the materialized `Done when` runs');
});

test('[R169-08] pull-work Dispatch step 2 names done-when.mjs before, at least one fails, and blocked', () => {
  const step2 = only(section(PULL, '## Dispatch'), '2. ');
  assert.ok(step2.includes(BEFORE), 'step 2 lacks done-when.mjs before command');
  assert.ok(hasWord(step2, 'at least one fails'), 'step 2 lacks "at least one fails"');
  assert.ok(hasWord(step2, 'blocked'), 'step 2 lacks blocked');
});

test('[R150-35] work-planner Phase Review step 1 names done-when.mjs own after it records the Acceptance tests paths', () => {
  const sec = section(PLANNER, '### Phase Review');
  const start = sec.findIndex((line) => line.startsWith('1. '));
  assert.notEqual(start, -1, 'Phase Review has no step 1');
  const next = sec.findIndex((line, i) => i > start && /^\d+[a-z]?\. /.test(line));
  const step1 = sec.slice(start, next === -1 ? sec.length : next);
  const recorded = step1.findIndex((line) => line.includes('`Acceptance tests`'));
  assert.notEqual(recorded, -1, 'step 1 does not record the `Acceptance tests` paths');
  assert.ok(
    step1.slice(recorded).some((line) => line.includes(OWN)),
    'step 1 names no done-when.mjs own command after it records the `Acceptance tests` paths',
  );
});

test('[R150-36] work-planner Phase Review step 1 line naming done-when.mjs own also names `fix` Cards', () => {
  const sec = section(PLANNER, '### Phase Review');
  const start = sec.findIndex((line) => line.startsWith('1. '));
  assert.notEqual(start, -1, 'Phase Review has no step 1');
  const next = sec.findIndex((line, i) => i > start && /^\d+[a-z]?\. /.test(line));
  const step1 = sec.slice(start, next === -1 ? sec.length : next);
  const named = step1.filter((line) => line.includes(OWN));
  assert.ok(named.length > 0, 'step 1 names no done-when.mjs own command');
  assert.ok(
    named.some((line) => line.includes('`fix`')),
    'the step 1 line naming done-when.mjs own does not hold the `fix` code span',
  );
});
