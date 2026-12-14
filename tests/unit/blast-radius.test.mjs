import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  UsageError,
  USAGE,
  backticked,
  normalizeOraclePath,
  parseArgs,
  namesProduct,
  oracleRefPattern,
  parseOverrideExpr,
  parseRequirements,
} from '../../.github/skills/retire-product/scripts/blast-radius-core.mjs';

const SEPARATORS = [' ', ' ', '\r'];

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
  const slug = 'demo-product';
  assert.equal(namesProduct('Product demo-product is done', slug), true);
  assert.equal(namesProduct('[spec](demo-product-spec.md)', slug), true);
  assert.equal(namesProduct('.workflow/plans/demo-product/plan.md', slug), true);
  assert.equal(namesProduct('- Oracle: `tests/acceptance`', slug), false);
  assert.equal(namesProduct('', slug), false);
  assert.equal(namesProduct('anything', ''), false);
});

test('parseOverrideExpr keeps U+2028, U+2029, and a lone CR inside the item path', () => {
  for (const sep of SEPARATORS) {
    const item = `tests/a${sep}b`;
    assert.deepEqual(parseOverrideExpr(`${item} -> drop`, []), { item, action: 'drop', target: null });
    assert.deepEqual(parseOverrideExpr(`${item} -> keep`, []), { item, action: 'keep', target: null });
    assert.deepEqual(parseOverrideExpr(`${item} -> move demo`, ['demo']), {
      item,
      action: 'move',
      target: 'demo',
    });
  }
});

test('parseRequirements reads a heading whose title holds U+2028, U+2029, or a lone CR', () => {
  for (const sep of SEPARATORS) {
    const [req] = parseRequirements(`## Spec\n### R7 - First${sep}Second\nBody line\n`);
    assert.equal(req.id, 'R7');
    assert.equal(req.title, `First${sep}Second`);
    assert.equal(req.body.trim(), 'Body line');
  }
});

const usage = (run, note) => assert.throws(run, UsageError, note);

test('a UsageError carries exit code 2 and the usage text', () => {
  const error = new UsageError();
  assert.equal(error.code, 2);
  assert.equal(error.message, USAGE);
  assert.match(USAGE, /\/retire-product <slug> \[into <target>/);
});

test('backticked returns the text of each code span', () => {
  assert.deepEqual(backticked('use `one` and `two words` here'), ['one', 'two words']);
  assert.deepEqual(backticked('none'), []);
});

test('normalizeOraclePath drops every trailing slash', () => {
  assert.equal(normalizeOraclePath('tests/a//'), 'tests/a');
  assert.equal(normalizeOraclePath('tests/a'), 'tests/a');
});

test('parseOverrideExpr accepts any spacing around the arrow', () => {
  const drop = { item: 'tests/a', action: 'drop', target: null };
  assert.deepEqual(parseOverrideExpr('tests/a->drop', []), drop);
  assert.deepEqual(parseOverrideExpr('  tests/a  ->  drop  ', []), drop);
  assert.deepEqual(parseOverrideExpr('R1 -> move   demo ', ['demo']), { item: 'R1', action: 'move', target: 'demo' });
});

test('parseOverrideExpr rejects an expression with no item, no arrow, or an unknown action', () => {
  for (const expr of ['  -> drop', '-> keep', 'tests/a drop', 'tests/a -> remove', 'tests/a -> drop now']) {
    usage(() => parseOverrideExpr(expr, []), expr);
  }
});

test('parseOverrideExpr moves only into a listed target', () => {
  usage(() => parseOverrideExpr('R1 -> move other', ['demo']));
  usage(() => parseOverrideExpr('R1 -> move demo', []));
});

const parsed = (changes = {}) => ({ slug: 'calc', targets: [], overrides: [], json: false, approve: false, ...changes });

test('parseArgs reads a slug with no options', () => {
  assert.deepEqual(parseArgs(['plan', 'calc']), parsed());
  assert.equal(parseArgs(['plan', 'a-bc-2d']).slug, 'a-bc-2d');
});

test('parseArgs reads the flags and both override forms', () => {
  const argv = ['plan', '--json', 'calc', '--approve', '--override', 'a -> drop', '--override=b -> keep'];
  assert.deepEqual(
    parseArgs(argv),
    parsed({
      json: true,
      approve: true,
      overrides: [
        { item: 'a', action: 'drop', target: null },
        { item: 'b', action: 'keep', target: null },
      ],
    }),
  );
});

test('parseArgs reads comma-separated targets, and lets overrides move into them', () => {
  const argv = ['plan', 'calc', 'into', 'ledger,', 'tally-2', '--override', 'R1 -> move tally-2'];
  assert.deepEqual(
    parseArgs(argv),
    parsed({ targets: ['ledger', 'tally-2'], overrides: [{ item: 'R1', action: 'move', target: 'tally-2' }] }),
  );
});

test('parseArgs rejects anything but a plan command with a slug', () => {
  for (const argv of [null, [], ['plan'], ['apply', 'calc'], ['plan', '--json']]) {
    usage(() => parseArgs(argv), JSON.stringify(argv));
  }
});

test('parseArgs rejects a slug that is not lowercase words joined by single hyphens', () => {
  for (const slug of ['Calc', 'calc-', 'calc_two', '1.calc', 'calc--two', 'calc two']) {
    usage(() => parseArgs(['plan', slug]), slug);
  }
});

test('parseArgs rejects an unknown option or a trailing --override', () => {
  usage(() => parseArgs(['plan', 'calc', '--nope']));
  usage(() => parseArgs(['plan', 'calc', '--override']));
});

test('parseArgs rejects a malformed into clause', () => {
  const clauses = [['onto', 'ledger'], ['ledger'], ['into'], ['into', 'ledger', 'tally'], ['into', 'ledger,Tally'], ['into', 'ledger,']];
  for (const clause of clauses) usage(() => parseArgs(['plan', 'calc', ...clause]), clause.join(' '));
});

test('parseRequirements splits requirements and collects each one\'s distinct tokens', () => {
  const spec = 'Intro\n## Spec\n### R1 - First\n`a` then\n`a` and `b`\n### R12-Second  \nlast';
  assert.deepEqual(parseRequirements(spec), [
    { id: 'R1', title: 'First', body: '`a` then\n`a` and `b`', tokens: ['a', 'b'] },
    { id: 'R12', title: 'Second', body: 'last', tokens: [] },
  ]);
});

test('parseRequirements ends a requirement only at a second-level heading', () => {
  const spec = '### R1 - First\n#### Detail\nsee ## Notes and ### R9 - not one\n## Notes\nlost';
  const reqs = parseRequirements(spec);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].body, '#### Detail\nsee ## Notes and ### R9 - not one');
});

test('parseRequirements returns nothing for a missing spec or one with no requirements', () => {
  for (const spec of [undefined, null, '', '# Title\n## Spec\ntext']) assert.deepEqual(parseRequirements(spec), []);
});
