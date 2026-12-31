import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landingCommand } from '../../core/skills/pull-work/scripts/landing-command-core.mjs';

const record = (parts = {}) => ({ mutation: null, suite: null, late: null, ...parts });
const phaseText = (gate) =>
  [
    '# P04 - work',
    '',
    '- **Gate:**',
    `  - mutation: ${gate}`,
    '',
    '## S01 - fix',
    '',
    '- **Late Fix:** round 1',
    '',
  ].join('\n');

function fakePort({ products, records = {}, files = {}, chain = ['c3', 'c2', 'c1'] } = {}) {
  return {
    products: () => products ?? [{ slug: 'calc', completed: ['P4'] }],
    chain: () => chain,
    read: (path) => files[path] ?? null,
    readRecord: (slug, phase) => records[`${slug}-${phase}`] ?? record(),
  };
}

const run = (port) => landingCommand([], port);
const printed = (...lines) => ({ code: 0, stdout: lines.map((line) => `${line}\n`).join(''), stderr: '' });
const files = {
  '.workflow/plans/calc/plan.md': '- Lane: standard\n',
  '.workflow/plans/calc/phase-04.md': phaseText('`node gate.mjs`'),
};

test('an argument gives the usage', () => {
  assert.deepEqual(landingCommand(['now'], {}), {
    code: 2,
    stdout: '',
    stderr: 'usage: node landing-checks.mjs\n',
  });
});

test('a branch with no completed Phase prints nothing and reads no chain', () => {
  const port = {
    products: () => [{ slug: 'calc', completed: [] }],
    chain: () => assert.fail('chain was read'),
  };
  assert.deepEqual(run(port), printed());
});

test('the lines of one Product come from its plan, phase file, and record', () => {
  assert.deepEqual(
    run(fakePort({ files })),
    printed('Mutation: not available - no saved result', 'Late Fixes: 1 (S01)'),
  );
});

test('files that cannot be read give no lines', () => {
  assert.deepEqual(run(fakePort()), printed());
});

test('two Products put the slug before each Card', () => {
  const port = fakePort({
    files,
    products: [
      { slug: 'calc', completed: ['P4'] },
      { slug: 'ledger', completed: ['P4'] },
    ],
  });
  assert.ok(run(port).stdout.includes('Late Fixes: 1 (calc S01)\n'));
});

test('the step head and the late measurement are placed in the chain', () => {
  const mutation = { head: 'c2', state: 'ended', addon: 'a', score: null };
  const late = { measured: 'c3', survivors: [1], notMeasured: [] };
  const port = fakePort({ records: { 'calc-P4': record({ mutation, late }) } });
  assert.deepEqual(run(port), printed('Mutation: no score on changed lines; 1 unproven, 1 of them from Late Fixes'));
});

test('a port method that throws gives one not-available line', () => {
  for (const name of ['products', 'chain', 'read', 'readRecord']) {
    const port = {
      ...fakePort(),
      [name]: () => {
        throw new Error('git failed:\n  no repository\n');
      },
    };
    assert.deepEqual(run(port), printed('Final checks: not available - git failed: no repository'));
  }
});

test('a record that is not valid gives its line', () => {
  const port = fakePort({ records: { 'calc-P4': record({ late: 'x' }) } });
  assert.deepEqual(run(port), printed('Final checks: not available - late record is not valid'));
});

test('a record that makes finalLines throw gives one not-available line', () => {
  const mutation = { head: 'c3', state: 'ended', addon: 'a', score: null, questions: [null] };
  const result = run(fakePort({ records: { 'calc-P4': record({ mutation }) } }));
  assert.equal(result.code, 0);
  assert.match(result.stdout, /^Final checks: not available - [^\n]+\n$/);
});
test('a Late Fix with no measured commit does not follow the last step', () => {
  const mutation = { head: 'c1', state: 'ended', addon: 'a', score: null };
  const late = { survivors: [1], notMeasured: [] };
  const port = fakePort({ records: { 'calc-P4': record({ mutation, late }) } });
  assert.deepEqual(run(port), printed());
});

test('the lane and the mutation step are read from their own lines, with any spacing', () => {
  const check = (lane, gate) =>
    run(
      fakePort({
        files: {
          '.workflow/plans/calc/plan.md': `${lane}\n`,
          '.workflow/plans/calc/phase-04.md': `# P04 - work\n\n- **Gate:**\n${gate}\n`,
        },
      }),
    );
  const missing = printed('Mutation: not available - no saved result');
  const lane = '- Lane: standard';
  const gate = '  - mutation: node gate.mjs';
  assert.deepEqual(check('- Lane:  standard', gate), missing);
  assert.deepEqual(check('- Note: old - Lane: standard', gate), printed());
  assert.deepEqual(check(lane, '  - mutation:gate.mjs'), missing);
  assert.deepEqual(check(lane, 'see  - mutation: gate.mjs'), printed());
  assert.deepEqual(check(lane, '  - suite: `npm test`'), printed());
});
