import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oldLint } from '../../core/skills/pull-work/scripts/old-lint-step-core.mjs';

const SUM = 'src/sum.mjs';
const TOTAL = 'src/total.mjs';
const ERROR = { file: SUM, line: 3, rule: 'max-lines', message: 'too long' };
const result = (errors) => ({ result: { files: [SUM], errors, unformatted: [], exceptions: [] } });

// A port over plain values that logs every lint start and every kept file.
function fakePort({ plans = {}, outcomes = {}, ...overrides } = {}) {
  const log = [];
  const port = {
    planSlugs: () => Object.keys(plans),
    read: (path) => plans[path.split('/')[2]] ?? null,
    setup: () => ({ addon: 'node-style' }),
    ignoresCase: () => false,
    expand: (entries) => entries,
    today: () => '2030-01-01',
    keeping: (paths, run) => {
      log.push(['keeping', paths]);
      return run();
    },
    lint: (operation, paths) => {
      log.push([operation, paths]);
      return outcomes[operation] ?? result(operation === 'check' ? [ERROR] : []);
    },
    ...overrides,
  };
  return { port, log };
}

test('without a Lint Config or with a stopped setup no lint script starts', () => {
  const none = fakePort({ setup: () => null });
  assert.equal(oldLint(none.port, [SUM]), null);
  const stopped = { stopped: 'no add-on', addon: 'node-style' };
  const broken = fakePort({ setup: () => stopped });
  assert.equal(oldLint(broken.port, [SUM]), stopped);
  assert.deepEqual([...none.log, ...broken.log], []);
});

test('without a path there is no entry and no lint start', () => {
  const { port, log } = fakePort({ plans: { other: `- Oracle: \`${TOTAL}\`\n` } });
  assert.deepEqual(oldLint(port, [`./${TOTAL}`]), { entries: [] });
  assert.deepEqual(log, []);
});

test('an Oracle path of another Plan is not linted', () => {
  const { port, log } = fakePort({ plans: { other: `- Oracle: \`${TOTAL}\`\n` } });
  const { entries } = oldLint(port, [`./${SUM}`, TOTAL]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].path, SUM);
  assert.deepEqual(log, [['check', [SUM]]]);
});

test('a stopped run is returned', () => {
  const stopped = { stopped: 'crash', addon: 'node-style' };
  const { port } = fakePort({ outcomes: { check: stopped } });
  assert.equal(oldLint(port, [SUM], { automatic: true }), stopped);
});

test('automatic runs fix on the files with an error, keeping their bytes', () => {
  const { port, log } = fakePort();
  const { entries } = oldLint(port, [SUM, TOTAL], { automatic: true });
  assert.equal(entries[0].automatic, true);
  assert.deepEqual(log, [
    ['check', [SUM, TOTAL]],
    ['keeping', [SUM]],
    ['fix', [SUM]],
  ]);
});

test('automatic without an entry starts no fix', () => {
  const { port, log } = fakePort({ outcomes: { check: result([]) } });
  assert.deepEqual(oldLint(port, [SUM], { automatic: true }), { entries: [] });
  assert.deepEqual(log, [['check', [SUM]]]);
});

test('a stopped fix is returned', () => {
  const stopped = { stopped: 'fix crashed', addon: 'node-style' };
  const { port } = fakePort({ outcomes: { fix: stopped } });
  assert.equal(oldLint(port, [SUM], { automatic: true }), stopped);
});

test('automatic runs fix on no file that holds only a faulty Lint Exception', () => {
  const exception = { file: TOTAL, line: 2, scope: 'line', rules: ['x'], reason: null, until: null };
  const check = { result: { files: [SUM, TOTAL], errors: [ERROR], unformatted: [], exceptions: [exception] } };
  const { port, log } = fakePort({ outcomes: { check } });
  const { entries } = oldLint(port, [SUM, TOTAL], { automatic: true });
  assert.equal(entries.length, 2);
  assert.deepEqual(log.at(-1), ['fix', [SUM]]);
});
