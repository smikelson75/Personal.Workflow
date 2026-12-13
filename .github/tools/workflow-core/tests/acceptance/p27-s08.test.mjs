import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function section(heading) {
  const all = lines(SKILL);
  const start = all.indexOf(heading);
  assert.notEqual(start, -1, `${heading} missing`);
  let end = all.findIndex((line, i) => i > start && /^## /.test(line));
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

test('[R149-13] /pull-work Review keeps each Audit trailer line within 100 characters and never wraps one', () => {
  const review = section('## Review (`Next: review PNN`)');
  const audit = review.filter((line) => line.startsWith('- Audit:'));
  assert.equal(audit.length, 1);
  for (const needle of [
    'at most 100 characters',
    'never wrap a trailer',
    'Audit-Review: <PNN> <sweep|refix|merge> contract=<c> trust=<t> sibling=<s> fix=<m> dropped=<d>',
    'Audit-Dropped: <PNN> <path>:<line> - <reason>',
    'Audit-Sibling: <PNN> <SNN>',
  ]) {
    assert.ok(audit[0].includes(needle), `missing ${needle}`);
  }
});
