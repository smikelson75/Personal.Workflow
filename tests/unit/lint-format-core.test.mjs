import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCard, planOracles } from '../../core/skills/pull-work/scripts/lint-format-core.mjs';

const SUM = 'src/sum.mjs';
const TOTAL = 'src/total.mjs';
const CARD = { slug: 'calc', id: 'S01', files: [TOTAL, SUM], command: 'pull-work' };

// A port over plain values that logs every effect.
function fakePort({ plans = {}, ...overrides } = {}) {
  const log = [];
  const port = {
    planSlugs: () => Object.keys(plans),
    read: (path) => plans[path.split('/')[2]] ?? null,
    setup: () => ({ addon: 'node-style' }),
    ignoresCase: () => false,
    changedPaths: () => [],
    trackedFiles: () => [TOTAL, 'README.md', SUM],
    lint: (operation, paths) => {
      log.push([operation, paths]);
      return { result: {}, addon: 'node-style' };
    },
    differing: () => [SUM, TOTAL, 'README.md'],
    restore: (paths) => log.push(['restore', paths]),
    commit: (subject, paths) => {
      log.push(['commit', subject, paths]);
      return { status: 0, stdout: '', stderr: '' };
    },
    head: () => '1234567890abcdef',
    ...overrides,
  };
  return { port, log };
}

test('the changed files of the Card are committed', () => {
  const { port, log } = fakePort();
  assert.deepEqual(formatCard(port, CARD), { code: 0, lines: ['Formatted: S01 - 2 files in 1234567'] });
  assert.deepEqual(log, [
    ['format', [SUM, TOTAL]],
    ['commit', 'style(calc): format files for S01', [SUM, TOTAL]],
  ]);
});

test('nothing happens without a Lint Config, a file entry, a tracked file, or a change', () => {
  const quiet = { code: 0, lines: [] };
  assert.deepEqual(formatCard(fakePort({ setup: () => null }).port, CARD), quiet);
  assert.deepEqual(formatCard(fakePort().port, { ...CARD, files: [] }), quiet);
  assert.deepEqual(formatCard(fakePort({ trackedFiles: () => [] }).port, CARD), quiet);
  const unchanged = fakePort({ differing: () => ['README.md'] });
  assert.deepEqual(formatCard(unchanged.port, CARD), quiet);
  assert.deepEqual(unchanged.log, [['format', [SUM, TOTAL]]]);
});

test('uncommitted changes skip the formatting', () => {
  const { port, log } = fakePort({ changedPaths: () => [TOTAL, SUM, 'README.md'] });
  const line = `Formatting skipped: S01 has uncommitted changes in ${SUM}`;
  assert.deepEqual(formatCard(port, CARD), { code: 0, lines: [line] });
  assert.deepEqual(log, []);
});

test('a stopped lint run restores the files', () => {
  const { port, log } = fakePort({ lint: () => ({ stopped: 'no linter', addon: 'node-style' }) });
  assert.deepEqual(formatCard(port, CARD), {
    code: 3,
    lines: ['Lint stopped: no linter', 'Continue: run /node-style in a fresh Conversation.'],
  });
  assert.deepEqual(log, [['restore', [SUM, TOTAL]]]);
});

test('a rejected commit restores the files and shows the output', () => {
  const { port, log } = fakePort({ commit: () => ({ status: 1, stdout: 'hook\r\n', stderr: '\nrejected\n' }) });
  assert.deepEqual(formatCard(port, CARD), {
    code: 1,
    lines: [
      'Formatting commit failed: S01',
      'hook',
      'rejected',
      'Correct the cause above, then rerun /pull-work calc.',
    ],
  });
  assert.deepEqual(log.at(-1), ['restore', [SUM, TOTAL]]);
});

test('an Oracle path of another Plan is not formatted', () => {
  const plans = { other: `- Oracle: \`${TOTAL}\`\n` };
  const { port, log } = fakePort({ plans });
  formatCard(port, CARD);
  assert.deepEqual(log[0], ['format', [SUM]]);
});

test('a Plan without a plan file holds no Oracle', () => {
  const { port } = fakePort({ plans: { empty: null, other: '- Oracle: a.mjs, b.mjs\n' } });
  assert.deepEqual(planOracles(port), ['a.mjs', 'b.mjs']);
});

test('a Card without a Files entry reads nothing of the repository', () => {
  const fail = () => assert.fail('the repository was read');
  const { port } = fakePort({ changedPaths: fail, trackedFiles: fail });
  assert.deepEqual(formatCard(port, { ...CARD, files: [] }), { code: 0, lines: [] });
});

test('without a tracked file no lint script starts', () => {
  const { port, log } = fakePort({ trackedFiles: () => [] });
  assert.deepEqual(formatCard(port, CARD), { code: 0, lines: [] });
  assert.deepEqual(log, []);
});

test('a blank line of the commit output is not shown', () => {
  const { port } = fakePort({ commit: () => ({ status: 1, stdout: 'hook\n   \n', stderr: '\t' }) });
  assert.deepEqual(formatCard(port, CARD).lines.slice(1, -1), ['hook']);
});
