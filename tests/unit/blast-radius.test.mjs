import { test } from 'node:test';
import assert from 'node:assert/strict';
import { namesProduct, oracleRefPattern } from '../../.github/skills/retire-product/scripts/blast-radius.mjs';

test('oracleRefPattern matches the Oracle only as a whole repo-root path', () => {
  const hits = (line) => oracleRefPattern('tests/acceptance').test(line);
  assert.equal(hits('- Oracle: `tests/acceptance`'), true);
  assert.equal(hits('node --test "tests/acceptance/*.test.mjs"'), true);
  assert.equal(hits('covered by tests/acceptance/p01-s01.test.mjs'), true);
  assert.equal(hits('see tests/acceptance.'), true);
  assert.equal(hits('".github/tools/workflow-core/tests/acceptance/*.test.mjs"'), false);
  assert.equal(hits('${root}/tests/acceptance/*.test.mjs'), false);
  assert.equal(hits('C:\\repo\\tests/acceptance'), false);
  assert.equal(hits('tests/acceptance-old/x.mjs'), false);
  assert.equal(hits('tests/acceptance_old'), false);
  assert.equal(hits('tests/acceptance.bak'), false);
  assert.equal(hits('mytests/acceptance'), false);
  assert.equal(hits('my.tests/acceptance'), false);
});

test('oracleRefPattern ignores a trailing slash on the Oracle and escapes regex characters', () => {
  assert.equal(oracleRefPattern('tests/acceptance/').test('tests/acceptance/a.mjs'), true);
  assert.equal(oracleRefPattern('tests/a.b').test('tests/axb'), false);
  assert.equal(oracleRefPattern('tests/a.b').test('tests/a.b'), true);
});

test('oracleRefPattern replaces every whole-path match and nothing else', () => {
  const line = 'tests/acceptance, .github/tools/x/tests/acceptance, tests/acceptance/a.mjs';
  assert.equal(
    line.replace(oracleRefPattern('tests/acceptance'), 'tests/t'),
    'tests/t, .github/tools/x/tests/acceptance, tests/t/a.mjs',
  );
});

test('namesProduct finds the slug, spec, and plan folder but not a bare Oracle path', () => {
  const slug = 'calc-repl-walkthroughs';
  assert.equal(namesProduct('Product calc-repl-walkthroughs is done', slug), true);
  assert.equal(namesProduct('[spec](calc-repl-walkthroughs-spec.md)', slug), true);
  assert.equal(namesProduct('.workflow/plans/calc-repl-walkthroughs/plan.md', slug), true);
  assert.equal(namesProduct('- Oracle: `tests/acceptance`', slug), false);
  assert.equal(namesProduct('', slug), false);
  assert.equal(namesProduct('anything', ''), false);
});
