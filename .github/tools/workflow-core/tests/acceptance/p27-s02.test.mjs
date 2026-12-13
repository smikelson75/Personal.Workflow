import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, lines, read } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function section(heading) {
  const all = lines(SKILL);
  const start = all.indexOf(heading);
  assert.notEqual(start, -1, `${heading} missing`);
  let end = all.findIndex((line, i) => i > start && /^## /.test(line));
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

test('[R149-08] /pull-work Review writes the audit trailers in each round-ending commit', () => {
  const review = section('## Review (`Next: review PNN`)');
  const audit = review.filter((line) => line.startsWith('- Audit:'));
  assert.equal(audit.length, 1);
  for (const template of [
    'Audit-Review: <PNN> <sweep|refix|merge> contract=<c> trust=<t> sibling=<s> fix=<m> dropped=<d>',
    'Audit-Dropped: <PNN> <path>:<line> - <reason>',
    'Audit-Sibling: <PNN> <SNN>',
  ]) {
    assert.ok(audit[0].includes(template), `missing ${template}`);
  }
  const commit = review.filter((line) => line.startsWith('- Audit commit:'));
  assert.equal(commit.length, 1);
  for (const marker of ['docs(<slug>): plan PNN review round <r>', 'docs(<slug>): block SNN', 'completion commit']) {
    assert.ok(commit[0].includes(marker), `missing ${marker}`);
  }
});

test('[R149-09] Branch Landing runs landing-audit.mjs and prints its lines before the landing lines', () => {
  const landing = section('## Branch Landing');
  const step = landing.findIndex((line) => line.startsWith('2b. Landing Audit:'));
  assert.notEqual(step, -1, 'no 2b. Landing Audit: step');
  assert.ok(landing[step].includes('node .github/skills/pull-work/scripts/landing-audit.mjs'));
  const refresh = landing.findIndex((line) => line.includes('doc-refresh.mjs list'));
  const print = landing.findIndex((line) => line.startsWith('   Then print'));
  assert.ok(refresh !== -1 && refresh < step, 'step 2b must follow the doc-refresh list step');
  assert.ok(print !== -1 && step < print, 'step 2b must precede the Then print line');
  const audit = landing[print].indexOf('Landing Audit');
  const docs = landing[print].indexOf('Tracked Docs:');
  assert.ok(audit !== -1 && docs !== -1 && audit < docs, 'Then print must name Landing Audit before Tracked Docs:');
});

test('[R149-10] /retire-product never runs the Landing Audit', () => {
  for (const path of files('.github/skills/retire-product')) {
    assert.ok(!read(path).includes('landing-audit'), `${path} names landing-audit`);
  }
});
